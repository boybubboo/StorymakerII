import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Maximize2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Upload,
  X,
} from 'lucide-react';
import {
  CORE_MOTION_BY_ID,
  CORE_MOTION_CATEGORIES,
  CORE_MOTION_MANIFEST,
  countCalibrationAdjustments,
  getCoreMotionCoverageStats,
  mergeMotionCalibrations,
  resolveCoreMotionSlot,
} from '../../data/coreMotionManifest';
import { buildNativeStoryAnimationLibrary } from '../../data/motionLibrary';
import type { MakerStore } from '../../store/useMakerStore';
import {
  convertClipToMotionPreset,
  parseMotionAssetFile,
  suggestSlotForMotionClip,
} from '../../three/animation/mixamoMotionImporter';
import type {
  CoreMotionCategoryId,
  CoreMotionManifestEntry,
  CoreMotionRootMode,
  CoreMotionSlotBinding,
  CoreMotionSourceKind,
  CustomMotionPreset,
  MotionImportCalibration,
} from '../../types/motion';
import { saveBlobToDesktop } from '../../utils/storage/makerArchive';
import {
  InlineMotionRigPreview,
  type SeamMetric,
  type TransitionSeamReport,
} from './InlineMotionRigPreview';
import { MotionCalibrationEditor } from './MotionCalibrationEditor';
import {
  buildSmartSortPlan,
  collectMotionFilesFromInput,
  extractMotionFilesFromDataTransfer,
  type CollectedMotionFile,
  type SmartSortItem,
} from './motionBulkSort';
import {
  SmartMotionSortModal,
  type SmartSortProgress,
} from './SmartMotionSortModal';
import {
  classifyMotionPresetDeterministically,
  sortMotionLibraryWithAi,
} from './motionAiClassifier';

interface CoreMotionChartLoaderProps {
  store: MakerStore;
  onCloseHost?: () => void;
  onOpenFullVisualBrowser?: () => void;
}

type CategoryFilter = 'all' | CoreMotionCategoryId | 'extra';
type SourceFilter = 'all' | 'custom' | 'native' | 'empty';
type CalibratableSource = 'mixamo' | 'actorcore' | 'custom';

function detectSourceKind(
  fileName: string,
  clipName: string
): Exclude<CoreMotionSourceKind, 'empty' | 'native'> {
  const hay = `${fileName} ${clipName}`.toLowerCase();
  if (/actorcore|reallusion|iclone|\brl_|\bcc_/.test(hay)) return 'actorcore';
  if (/mixamo|\.fbx$/i.test(fileName) || /mixamo/.test(hay)) return 'mixamo';
  return 'custom';
}

function formatSourceLabel(kind: CoreMotionSourceKind): string {
  switch (kind) {
    case 'mixamo':
      return 'Mixamo';
    case 'actorcore':
      return 'ActorCore';
    case 'custom':
      return 'Custom';
    case 'native':
      return 'Native';
    case 'empty':
      return 'Empty';
  }
}

function formatSourceColor(kind: CoreMotionSourceKind): string {
  switch (kind) {
    case 'mixamo':
      return 'text-sky-600 dark:text-sky-400';
    case 'actorcore':
      return 'text-violet-600 dark:text-violet-400';
    case 'custom':
      return 'text-amber-600 dark:text-amber-400';
    case 'native':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'empty':
      return 'text-slate-400 dark:text-slate-500';
  }
}

function formatMaskLabel(mask: CoreMotionManifestEntry['maskCompatibility']): string {
  switch (mask) {
    case 'full_body':
      return 'Full body';
    case 'upper_only':
      return 'Upper body only';
    case 'additive_head_arms':
      return 'Additive head & arms';
  }
}

function formatStance(stance: string): string {
  return stance.replace(/_/g, ' ');
}

function cleanBaseName(fileName: string): string {
  return fileName
    .replace(/\.(fbx|glb|gltf)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function findNativePresetForEntry(
  entry: CoreMotionManifestEntry,
  nativeLib: CustomMotionPreset[]
): CustomMotionPreset | null {
  if (entry.nativeFallbackSlot) {
    const bySlot = nativeLib.find((p) => p.slot === entry.nativeFallbackSlot);
    if (bySlot) return bySlot;
  }
  if (entry.nativeFallbackPresetId) {
    const guessedSlot = entry.nativeFallbackPresetId.replace(/^mot_/, '').toLowerCase();
    const byId = nativeLib.find((p) => p.slot.toLowerCase() === guessedSlot);
    if (byId) return byId;
  }
  return null;
}

function defaultTransitionPartnerIds(
  entry: CoreMotionManifestEntry
): { fromId: string; toId: string } {
  const fromId = entry.stanceIn.startsWith('sit')
    ? 'native:sit'
    : entry.stanceIn.startsWith('moving')
    ? 'native:walk'
    : entry.stanceIn === 'crouch'
    ? 'native:crouch'
    : 'native:idle';

  const toId = entry.stanceOut.startsWith('sit')
    ? 'native:sit'
    : entry.stanceOut.startsWith('moving')
    ? entry.nativeFallbackSlot === 'walk'
      ? 'native:idle'
      : 'native:walk'
    : 'native:idle';

  return { fromId, toId };
}

function formatSeamBadgeClass(status: SeamMetric['status']): string {
  if (status === 'clean') {
    return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
  if (status === 'blend') {
    return 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30';
  }
  return 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30';
}

function formatSeamLabel(status: SeamMetric['status']): string {
  if (status === 'clean') return 'Clean';
  if (status === 'blend') return 'Blendable';
  return 'Big jump';
}

export const CoreMotionChartLoader: React.FC<CoreMotionChartLoaderProps> = ({
  store,
  onCloseHost,
  onOpenFullVisualBrowser,
}) => {
  const project = store.currentProject;
  const bindings = project?.coreMotionBindings ?? {};
  const customLibrary = project?.customMotionLibrary ?? [];
  const sourceCalibrations = project?.sourceMotionCalibrations ?? {};

  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [query, setQuery] = useState('');
  const [expandedSlotId, setExpandedSlotId] = useState<string | null>(null);
  const [showSourceCalDrawer, setShowSourceCalDrawer] = useState(false);
  const [activeCalSource, setActiveCalSource] = useState<CalibratableSource>('mixamo');
  const [draftSourceCal, setDraftSourceCal] = useState<MotionImportCalibration>({});
  const [showRowBodyTune, setShowRowBodyTune] = useState<Record<string, boolean>>({});
  const [rowCalDrafts, setRowCalDrafts] = useState<Record<string, MotionImportCalibration>>({});
  const [transitionTestOpen, setTransitionTestOpen] = useState<Record<string, boolean>>({});
  const [transitionConfig, setTransitionConfig] = useState<
    Record<string, { fromId?: string; toId?: string; blendSec?: number }>
  >({});
  const [seamReports, setSeamReports] = useState<Record<string, TransitionSeamReport>>({});
  const [highlightBone, setHighlightBone] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'ok' | 'error';
    text: string;
    filledSlotIds?: string[];
    extrasAddedCount?: number;
  } | null>(null);
  const [newlyFilledSlotIds, setNewlyFilledSlotIds] = useState<string[]>([]);
  const [reviewNewOnly, setReviewNewOnly] = useState(false);
  const [extraCategoryFilter, setExtraCategoryFilter] = useState<'all' | CoreMotionCategoryId>('all');
  const [showArchivedExtras, setShowArchivedExtras] = useState(false);
  const [previewExtraId, setPreviewExtraId] = useState<string | null>(null);
  const [aiSortProgress, setAiSortProgress] = useState<{ done: number; total: number } | null>(null);

  const nativeLibrary = useMemo(() => buildNativeStoryAnimationLibrary(), []);

  const transitionPartnerOptions = useMemo(() => {
    const coreNativeSlots = ['idle', 'walk', 'run', 'sit', 'crouch', 'lookAround', 'jump'];
    const nativeOpts: Array<{ id: string; label: string; preset: CustomMotionPreset }> = [];
    const seen = new Set<string>();
    for (const slot of coreNativeSlots) {
      const p = nativeLibrary.find((n) => n.slot === slot);
      if (p) {
        const id = `native:${p.slot}`;
        if (!seen.has(id)) {
          seen.add(id);
          nativeOpts.push({ id, label: `Native · ${p.name}`, preset: p });
        }
      }
    }
    const customOpts = customLibrary.map((p) => ({
      id: `custom:${p.id}`,
      label: `Loaded · ${p.name}`,
      preset: p,
    }));
    return [...nativeOpts, ...customOpts];
  }, [customLibrary, nativeLibrary]);

  const calibratedSourceCount = useMemo(() => {
    let n = 0;
    for (const key of ['mixamo', 'actorcore', 'custom'] as const) {
      if (countCalibrationAdjustments(sourceCalibrations[key]) > 0) n += 1;
    }
    return n;
  }, [sourceCalibrations]);

  const samplePresetForSource = useMemo(() => {
    for (const [slotId, b] of Object.entries(bindings)) {
      if (b.sourceKind === activeCalSource && b.presetId) {
        const found = customLibrary.find((p) => p.id === b.presetId);
        if (found) return { preset: found, slotId };
      }
    }
    if (customLibrary[0]) return { preset: customLibrary[0], slotId: '' };
    const nativeIdle = nativeLibrary.find((n) => n.slot === 'idle') ?? nativeLibrary[0];
    return nativeIdle ? { preset: nativeIdle, slotId: '' } : null;
  }, [activeCalSource, bindings, customLibrary, nativeLibrary]);

  const bulkInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const slotInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSlotIdRef = useRef<string | null>(null);
  const cancelBatchRef = useRef(false);

  const [sortItems, setSortItems] = useState<SmartSortItem[] | null>(null);
  const [sortProgress, setSortProgress] = useState<SmartSortProgress | null>(null);

  const stats = useMemo(
    () => getCoreMotionCoverageStats(bindings, customLibrary),
    [bindings, customLibrary]
  );

  const boundPresetIds = useMemo(() => {
    const ids = new Set<string>();
    for (const b of Object.values(bindings)) {
      if (b.presetId) ids.add(b.presetId);
    }
    return ids;
  }, [bindings]);

  const extraMotions = useMemo(
    () => customLibrary.filter((p) => !boundPresetIds.has(p.id)),
    [customLibrary, boundPresetIds]
  );

  const filteredEntries = useMemo(() => {
    if (category === 'extra') return [];
    const q = query.trim().toLowerCase();
    const newSet = reviewNewOnly && newlyFilledSlotIds.length > 0 ? new Set(newlyFilledSlotIds) : null;
    return CORE_MOTION_MANIFEST.filter((entry) => {
      if (newSet && !newSet.has(entry.id)) return false;
      if (category !== 'all' && entry.category !== category) return false;
      const resolved = resolveCoreMotionSlot(entry.id, bindings, customLibrary);
      const src = resolved?.sourceKind ?? 'empty';
      if (sourceFilter === 'custom' && (src === 'native' || src === 'empty')) return false;
      if (sourceFilter === 'native' && src !== 'native') return false;
      if (sourceFilter === 'empty' && src !== 'empty') return false;
      if (q) {
        const hay = `${entry.label} ${entry.id} ${entry.sourceHint} ${entry.scriptTags.join(' ')} ${
          resolved?.sourceLabel ?? ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bindings, category, customLibrary, newlyFilledSlotIds, query, reviewNewOnly, sourceFilter]);

  const archivedExtrasCount = useMemo(
    () => extraMotions.filter((p) => Boolean(p.isArchived)).length,
    [extraMotions]
  );

  const categorizedExtras = useMemo(
    () =>
      extraMotions
        .filter((p) => showArchivedExtras || !p.isArchived)
        .map((p) =>
          p.aiCatalogedAt && p.coreCategory && p.aiActionRole
            ? p
            : classifyMotionPresetDeterministically(p)
        )
        .sort((a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))),
    [extraMotions, showArchivedExtras]
  );

  const extraCategoryCounts = useMemo(() => {
    const counts: Record<CoreMotionCategoryId, number> = {
      anchors_idles: 0,
      locomotion_transitions: 0,
      travel_cycles: 0,
      elevation_obstacles: 0,
      rest_sleep_floor: 0,
      seated_props: 0,
      dialogue_beats: 0,
      reactions_drama: 0,
      social_two_person: 0,
    };
    for (const p of categorizedExtras) {
      const catId = p.coreCategory ?? 'reactions_drama';
      counts[catId] = (counts[catId] ?? 0) + 1;
    }
    return counts;
  }, [categorizedExtras]);

  const filteredExtras = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categorizedExtras.filter((p) => {
      if (extraCategoryFilter !== 'all' && (p.coreCategory ?? 'reactions_drama') !== extraCategoryFilter) {
        return false;
      }
      if (!q) return true;
      const hay = `${p.name} ${p.slot} ${p.category ?? ''} ${p.aiActionRole ?? ''} ${
        p.aiMood ?? ''
      } ${p.aiSummary ?? ''} ${(p.tags ?? []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [categorizedExtras, extraCategoryFilter, query]);

  const updateBindings = useCallback(
    (label: string, mutator: (prev: Record<string, CoreMotionSlotBinding>) => Record<string, CoreMotionSlotBinding>) => {
      if (!project) return;
      store.updateProject(label, (proj) => ({
        ...proj,
        coreMotionBindings: mutator(proj.coreMotionBindings ?? {}),
      }));
    },
    [project, store]
  );

  const importSingleFileForSlot = useCallback(
    async (file: File, slotId: string) => {
      const entry = CORE_MOTION_BY_ID[slotId];
      if (!entry || !project) return;
      setBusyKey(slotId);
      setNotice(null);
      try {
        const source = await parseMotionAssetFile(file);
        if (!source.clips || source.clips.length === 0) {
          throw new Error(`No animation clips found inside "${file.name}".`);
        }
        const rawClip = source.clips[0];
        const fallbackName = cleanBaseName(file.name) || entry.label;
        const clipName = rawClip.name && !/^mixamo\.com$/i.test(rawClip.name)
          ? rawClip.name.replace(/[_-]+/g, ' ').trim()
          : fallbackName;
        const slot = entry.nativeFallbackSlot ?? suggestSlotForMotionClip(clipName);
        const converted = convertClipToMotionPreset({
          source,
          clipIndex: 0,
          name: clipName,
          slot,
          loop: entry.isLoop,
          upperBodyFriendly:
            entry.maskCompatibility === 'upper_only' ||
            entry.maskCompatibility === 'additive_head_arms',
          universalLibrary: true,
        });
        const detectedSource = detectSourceKind(file.name, rawClip.name || clipName);
        const sourceDefaultCal = sourceCalibrations[detectedSource];
        const calibratedPreset: CustomMotionPreset = sourceDefaultCal
          ? {
              ...converted.preset,
              calibration: mergeMotionCalibrations(converted.preset.calibration, sourceDefaultCal),
            }
          : converted.preset;
        const presetToSave = classifyMotionPresetDeterministically(calibratedPreset);
        const durationSec = Number(
          (presetToSave.duration > 0 ? presetToSave.duration : entry.durationSec).toFixed(2)
        );
        store.importMotionPresetsBulk([presetToSave], [], { scope: 'none' });
        updateBindings(`bind ${entry.label}`, (prev) => ({
          ...prev,
          [slotId]: {
            sourceKind: detectedSource,
            presetId: presetToSave.id,
            sourceLabel: clipName,
            durationSec,
            isLoop: entry.isLoop,
            rootMode: entry.rootMode,
            trimFrames: { ...entry.trimFrames },
            updatedAt: new Date().toISOString(),
          },
        }));
        setExpandedSlotId(slotId);
        setNotice({
          kind: 'ok',
          text: `Loaded "${clipName}" (${formatSourceLabel(detectedSource)}) into ${entry.label}${
            sourceDefaultCal ? ` · ${formatSourceLabel(detectedSource)} calibration auto-applied` : ''
          }.`,
        });
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : `Could not import "${file.name}".`,
        });
      } finally {
        setBusyKey(null);
      }
    },
    [project, sourceCalibrations, store, updateBindings]
  );

  const openSmartSortForFiles = useCallback(
    (collected: CollectedMotionFile[]) => {
      if (!project) return;
      if (collected.length === 0) {
        setNotice({
          kind: 'error',
          text: 'No .fbx, .glb, or .gltf motion files found.',
        });
        return;
      }
      const plan = buildSmartSortPlan(collected, bindings, customLibrary);
      if (plan.length === 0) {
        setNotice({
          kind: 'error',
          text: 'No .fbx, .glb, or .gltf motion files found.',
        });
        return;
      }
      setNotice(null);
      setSortProgress(null);
      setSortItems(plan);
    },
    [bindings, customLibrary, project]
  );

  const commitSmartSortImport = useCallback(
    async (selected: SmartSortItem[]) => {
      if (!project || selected.length === 0) return;
      cancelBatchRef.current = false;
      setBusyKey('bulk');
      setNotice(null);
      setSortProgress({ done: 0, total: selected.length, currentFile: '', failed: 0 });

      const newPresets: CustomMotionPreset[] = [];
      const newBindings: Record<string, CoreMotionSlotBinding> = {};
      let failed = 0;
      let matchedSlots = 0;

      try {
        for (let i = 0; i < selected.length; i++) {
          if (cancelBatchRef.current) break;
          const item = selected[i];
          setSortProgress({
            done: i,
            total: selected.length,
            currentFile: item.cleanName,
            failed,
          });
          try {
            const source = await parseMotionAssetFile(item.file);
            if (!source.clips || source.clips.length === 0) {
              failed += 1;
              continue;
            }
            const rawClip = source.clips[0];
            const clipName =
              rawClip.name && !/^mixamo\.com$/i.test(rawClip.name)
                ? rawClip.name.replace(/[_-]+/g, ' ').trim()
                : item.cleanName;
            const matchedEntry = item.assignedSlotId ? CORE_MOTION_BY_ID[item.assignedSlotId] : undefined;
            const targetSlot = matchedEntry?.nativeFallbackSlot ?? suggestSlotForMotionClip(clipName);
            const converted = convertClipToMotionPreset({
              source,
              clipIndex: 0,
              name: item.cleanName || clipName,
              slot: targetSlot,
              loop: matchedEntry ? matchedEntry.isLoop : /idle|walk|run|jog|sprint|loop/i.test(item.cleanName),
              upperBodyFriendly: matchedEntry
                ? matchedEntry.maskCompatibility !== 'full_body'
                : false,
              universalLibrary: true,
            });
            const sourceDefaultCal = sourceCalibrations[item.detectedSource];
            const calibratedPreset: CustomMotionPreset = sourceDefaultCal
              ? {
                  ...converted.preset,
                  calibration: mergeMotionCalibrations(converted.preset.calibration, sourceDefaultCal),
                }
              : converted.preset;
            const finalPreset: CustomMotionPreset = classifyMotionPresetDeterministically({
              ...calibratedPreset,
              coreCategory: matchedEntry?.category ?? calibratedPreset.coreCategory,
            });
            newPresets.push(finalPreset);

            if (matchedEntry) {
              newBindings[matchedEntry.id] = {
                sourceKind: item.detectedSource,
                presetId: finalPreset.id,
                sourceLabel: finalPreset.name,
                durationSec: Number(
                  (finalPreset.duration > 0 ? finalPreset.duration : matchedEntry.durationSec).toFixed(2)
                ),
                isLoop: matchedEntry.isLoop,
                rootMode: matchedEntry.rootMode,
                trimFrames: { ...matchedEntry.trimFrames },
                updatedAt: new Date().toISOString(),
              };
              matchedSlots += 1;
            }
          } catch {
            failed += 1;
          }

          // Yield briefly every few files so the progress bar stays smooth
          if ((i + 1) % 3 === 0) {
            await new Promise((r) => setTimeout(r, 0));
          }
        }

        if (newPresets.length > 0) {
          store.importMotionPresetsBulk(newPresets, [], { scope: 'none' });
          if (Object.keys(newBindings).length > 0) {
            updateBindings(`smart sort bind ${matchedSlots} core motions`, (prev) => ({
              ...prev,
              ...newBindings,
            }));
          }
        }

        const extrasAdded = newPresets.length - matchedSlots;
        const filledIds = Object.keys(newBindings);
        setNewlyFilledSlotIds(filledIds);
        setReviewNewOnly(false);
        setSortItems(null);
        setSortProgress(null);
        setNotice({
          kind: newPresets.length > 0 ? 'ok' : 'error',
          text:
            newPresets.length > 0
              ? `Imported ${newPresets.length} clip${newPresets.length === 1 ? '' : 's'}: ${matchedSlots} mapped to Core Chart${
                  extrasAdded > 0 ? `, ${extrasAdded} saved to Extra Motions` : ''
                }${failed > 0 ? ` (${failed} unreadable skipped)` : ''}${
                  cancelBatchRef.current ? ' · stopped early' : ''
                }.`
              : 'Could not read any valid clips from the selected files.',
          filledSlotIds: filledIds.length > 0 ? filledIds : undefined,
          extrasAddedCount: extrasAdded > 0 ? extrasAdded : undefined,
        });
      } finally {
        setBusyKey(null);
        setSortProgress(null);
        cancelBatchRef.current = false;
      }
    },
    [project, sourceCalibrations, store, updateBindings]
  );

  const handleAiSortLibrary = useCallback(async () => {
    if (!project || customLibrary.length === 0) return;
    setBusyKey('ai-sort');
    setAiSortProgress({ done: 0, total: customLibrary.length });
    setNotice(null);
    try {
      const result = await sortMotionLibraryWithAi(customLibrary, (done, total) => {
        setAiSortProgress({ done, total });
      });
      const sortedMap = new Map(result.presets.map((p) => [p.id, p]));
      store.updateProject('ai sort & categorize imported motions', (proj) => ({
        ...proj,
        customMotionLibrary: (proj.customMotionLibrary ?? []).map(
          (p) => sortedMap.get(p.id) ?? p
        ),
      }));
      setCategory('extra');
      setExtraCategoryFilter('all');
      setNotice({
        kind: 'ok',
        text: result.usedAi
          ? `AI organized ${result.presets.length} clips (${result.aiUpdatedCount} enriched with semantic roles, moods & director summaries).`
          : `Sorted ${result.presets.length} clips into categories by title, mood & timing (add a Gemini/OpenAI key in AI Preferences anytime for deeper AI descriptions).`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not sort imported clips.',
      });
    } finally {
      setBusyKey(null);
      setAiSortProgress(null);
    }
  }, [customLibrary, project, store]);

  const handlePatchExtraCategory = useCallback(
    (presetId: string, nextCoreCat: CoreMotionCategoryId) => {
      if (!project) return;
      store.updateProject('recategorize motion clip', (proj) => ({
        ...proj,
        customMotionLibrary: (proj.customMotionLibrary ?? []).map((p) =>
          p.id === presetId
            ? {
                ...p,
                coreCategory: nextCoreCat,
                updatedAt: new Date().toISOString(),
              }
            : p
        ),
      }));
    },
    [project, store]
  );

  const handleBindExistingPreset = (slotId: string, presetId: string) => {
    const entry = CORE_MOTION_BY_ID[slotId];
    if (!entry) return;
    if (!presetId) {
      updateBindings(`clear ${entry.label}`, (prev) => {
        const next = { ...prev };
        delete next[slotId];
        return next;
      });
      return;
    }
    const preset = customLibrary.find((p) => p.id === presetId);
    if (!preset) return;
    updateBindings(`bind ${preset.name} to ${entry.label}`, (prev) => ({
      ...prev,
      [slotId]: {
        sourceKind: detectSourceKind(preset.name, preset.name),
        presetId: preset.id,
        sourceLabel: preset.name,
        durationSec: Number((preset.duration > 0 ? preset.duration : entry.durationSec).toFixed(2)),
        isLoop: preset.loop ?? entry.isLoop,
        rootMode: entry.rootMode,
        trimFrames: { ...entry.trimFrames },
        updatedAt: new Date().toISOString(),
      },
    }));
  };

  const handlePatchBinding = (
    slotId: string,
    patch: Partial<CoreMotionSlotBinding>
  ) => {
    const entry = CORE_MOTION_BY_ID[slotId];
    if (!entry) return;
    updateBindings(`update ${entry.label}`, (prev) => {
      const existing = prev[slotId];
      const base: CoreMotionSlotBinding = existing ?? {
        sourceKind: 'native',
        sourceLabel: entry.label,
        durationSec: entry.durationSec,
        isLoop: entry.isLoop,
        rootMode: entry.rootMode,
        trimFrames: { ...entry.trimFrames },
        updatedAt: new Date().toISOString(),
      };
      return {
        ...prev,
        [slotId]: {
          ...base,
          ...patch,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  };

  const handleClearBinding = (slotId: string) => {
    const entry = CORE_MOTION_BY_ID[slotId];
    if (!entry) return;
    updateBindings(`revert ${entry.label}`, (prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
  };

  const handleOpenSourceCalDrawer = (source?: CalibratableSource) => {
    const nextSrc = source ?? activeCalSource;
    setActiveCalSource(nextSrc);
    setDraftSourceCal({ ...(sourceCalibrations[nextSrc] ?? {}) });
    setShowSourceCalDrawer((prev) => (source ? true : !prev));
  };

  const handleSaveSourceDefault = (
    source: CalibratableSource,
    cal: MotionImportCalibration,
    applyToExisting: boolean
  ) => {
    if (!project) return;
    const cleaned = countCalibrationAdjustments(cal) > 0 ? cal : undefined;
    store.updateProject(`save ${formatSourceLabel(source)} calibration default`, (proj) => {
      const nextDefaults = { ...(proj.sourceMotionCalibrations ?? {}) };
      if (cleaned) nextDefaults[source] = cleaned;
      else delete nextDefaults[source];
      return {
        ...proj,
        sourceMotionCalibrations: nextDefaults,
      };
    });

    if (applyToExisting && cleaned) {
      const updatedPresets: CustomMotionPreset[] = [];
      for (const b of Object.values(bindings)) {
        if (b.sourceKind !== source || !b.presetId) continue;
        const found = customLibrary.find((p) => p.id === b.presetId);
        if (found) {
          updatedPresets.push({
            ...found,
            calibration: mergeMotionCalibrations(cleaned, undefined),
            updatedAt: new Date().toISOString(),
          });
        }
      }
      if (updatedPresets.length > 0) {
        store.importMotionPresetsBulk(updatedPresets, [], { scope: 'none' });
      }
      setNotice({
        kind: 'ok',
        text: `Saved ${formatSourceLabel(source)} default and applied to ${updatedPresets.length} loaded clip${
          updatedPresets.length === 1 ? '' : 's'
        }. Future ${formatSourceLabel(source)} imports will use this automatically.`,
      });
    } else {
      setNotice({
        kind: 'ok',
        text: cleaned
          ? `Saved ${formatSourceLabel(source)} calibration default. All future ${formatSourceLabel(
              source
            )} imports will apply these adjustments automatically.`
          : `Cleared ${formatSourceLabel(source)} calibration default.`,
      });
    }
  };

  const handleSaveClipCalibration = (slotId: string, preset: CustomMotionPreset, cal: MotionImportCalibration) => {
    const cleaned = countCalibrationAdjustments(cal) > 0 ? cal : undefined;
    store.importMotionPresetsBulk(
      [
        {
          ...preset,
          calibration: cleaned,
          updatedAt: new Date().toISOString(),
        },
      ],
      [],
      { scope: 'none' }
    );
    setRowCalDrafts((prev) => {
      const next = { ...prev };
      delete next[slotId];
      return next;
    });
    setNotice({
      kind: 'ok',
      text: `Saved body-part calibration to "${preset.name}".`,
    });
  };

  const handleExportChartJson = async () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      coverage: stats,
      manifest: CORE_MOTION_MANIFEST,
      bindings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const outcome = await saveBlobToDesktop(blob, 'core-motion-chart.json', {
      description: 'Core Performance Motion Chart (.json)',
      accept: { 'application/json': ['.json'] },
    });
    if (outcome !== 'cancelled') {
      setNotice({ kind: 'ok', text: 'Exported core-motion-chart.json.' });
    }
  };

  const handleOpenMotionStudio = (presetId?: string) => {
    const heroId =
      project?.heroCustomAssetId ??
      store.customAssets.find((a) => a.category === 'character')?.id;
    onCloseHost?.();
    store.openMotionStudio(heroId, 'pose');
    if (presetId) {
      setNotice({ kind: 'ok', text: 'Opened Motion Maker to preview clip.' });
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    void (async () => {
      const collected = await extractMotionFilesFromDataTransfer(e.dataTransfer);
      openSmartSortForFiles(collected);
    })();
  };

  const customPct = stats.total > 0 ? Math.round((stats.customFilled / stats.total) * 100) : 0;
  const nativePct = stats.total > 0 ? Math.round((stats.nativeCovered / stats.total) * 100) : 0;

  return (
    <div
      className={`flex flex-col h-full min-h-[460px] transition-colors ${
        isDragging ? 'ring-2 ring-inset ring-sky-500 bg-sky-500/[0.04]' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragging(false);
      }}
      onDrop={onDrop}
    >
      {/* Hidden File Inputs */}
      <input
        ref={bulkInputRef}
        type="file"
        multiple
        accept=".fbx,.glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const collected = e.target.files ? collectMotionFilesFromInput(e.target.files) : [];
          e.target.value = '';
          openSmartSortForFiles(collected);
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
        onChange={(e) => {
          const collected = e.target.files ? collectMotionFilesFromInput(e.target.files) : [];
          e.target.value = '';
          openSmartSortForFiles(collected);
        }}
      />
      <input
        ref={slotInputRef}
        type="file"
        accept=".fbx,.glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const slotId = pendingSlotIdRef.current;
          e.target.value = '';
          pendingSlotIdRef.current = null;
          if (file && slotId) void importSingleFileForSlot(file, slotId);
        }}
      />

      {/* Top Coverage & Toolbar Strip */}
      <div className="pb-4 border-b border-slate-200 dark:border-white/[0.08] space-y-3 shrink-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Core Performance Motion Chart
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{stats.customFilled} custom</span>
              <span aria-hidden="true">·</span>
              <span>{stats.nativeCovered} native ready</span>
              <span aria-hidden="true">·</span>
              <span>{stats.emptyCount} optional bridges empty</span>
              <span aria-hidden="true">·</span>
              <span>{stats.total} total slots</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenSourceCalDrawer()}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                showSourceCalDrawer
                  ? 'border-[#7C5CFF] bg-[#7C5CFF]/12 text-[#7C5CFF]'
                  : 'border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#252B3D] text-slate-700 dark:text-slate-200'
              }`}
            >
              <SlidersHorizontal size={13} />
              <span>
                Source Calibration{calibratedSourceCount > 0 ? ` (${calibratedSourceCount})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleExportChartJson()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#252B3D] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download size={13} />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              disabled={!project || busyKey === 'bulk'}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#252B3D] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
            >
              <FolderOpen size={13} />
              <span>Import Folder</span>
            </button>
            <button
              type="button"
              disabled={!project || busyKey === 'bulk'}
              onClick={() => bulkInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
            >
              <Upload size={13} />
              <span>{busyKey === 'bulk' ? 'Importing…' : 'Import Clips'}</span>
            </button>
          </div>
        </div>

        {/* Single-line Coverage Bar */}
        <div
          className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-white/[0.08] overflow-hidden flex"
          aria-label={`${stats.usablePct}% of core slots usable`}
        >
          {customPct > 0 && (
            <div
              className="h-full bg-[#7C5CFF] transition-all duration-200"
              style={{ width: `${customPct}%` }}
            />
          )}
          {nativePct > 0 && (
            <div
              className="h-full bg-[#20B46A]/80 transition-all duration-200"
              style={{ width: `${nativePct}%` }}
            />
          )}
        </div>

        {/* Search & Source Filter Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search action, verb tag, or Mixamo / ActorCore clip…"
              className="w-full pl-9 pr-8 py-1.5 rounded-lg bg-slate-50 dark:bg-[#12151E] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#7C5CFF]"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {category !== 'extra' && (
            <div
              role="tablist"
              aria-label="Filter by source"
              className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#12151E] border border-slate-200/80 dark:border-white/[0.06]"
            >
              {(
                [
                  ['all', 'All'],
                  ['custom', 'Custom'],
                  ['native', 'Native'],
                  ['empty', 'Empty'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={sourceFilter === id}
                  onClick={() => setSourceFilter(id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    sourceFilter === id
                      ? 'bg-white dark:bg-[#232838] text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {showSourceCalDrawer && (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#12151E] border border-slate-200 dark:border-white/[0.08] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Source Calibration Defaults
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Fix source-wide quirks once (e.g., Mixamo wrist twist or ActorCore arm spread). Every future import from that source inherits it automatically.
                </p>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-[#1C202C]">
                {(['mixamo', 'actorcore', 'custom'] as const).map((src) => {
                  const active = activeCalSource === src;
                  const count = countCalibrationAdjustments(sourceCalibrations[src]);
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => {
                        setActiveCalSource(src);
                        setDraftSourceCal({ ...(sourceCalibrations[src] ?? {}) });
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        active
                          ? 'bg-white dark:bg-[#2A3042] text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {formatSourceLabel(src)}
                      {count > 0 ? ` · ${count}` : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[260px_1fr] gap-4 items-start">
              <InlineMotionRigPreview
                preset={samplePresetForSource?.preset ?? null}
                calibration={draftSourceCal}
                highlightBone={highlightBone}
                label={
                  samplePresetForSource
                    ? `Previewing: ${samplePresetForSource.preset.name}`
                    : 'No loaded clip yet — import one to preview'
                }
                compact
              />
              <div className="space-y-3">
                <MotionCalibrationEditor
                  value={draftSourceCal}
                  onChange={setDraftSourceCal}
                  onHighlightBone={setHighlightBone}
                  onReset={() => setDraftSourceCal({})}
                />
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => handleSaveSourceDefault(activeCalSource, draftSourceCal, false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#262C3E] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    Save as {formatSourceLabel(activeCalSource)} default
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSourceDefault(activeCalSource, draftSourceCal, true)}
                    className="px-3 py-1.5 rounded-lg bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-medium whitespace-nowrap"
                  >
                    Save &amp; apply to all loaded {formatSourceLabel(activeCalSource)} clips
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {notice && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs ${
              notice.kind === 'ok'
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <span>{notice.text}</span>
              {notice.filledSlotIds && notice.filledSlotIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const ids = notice.filledSlotIds!;
                    setCategory('all');
                    setSourceFilter('custom');
                    setQuery('');
                    setNewlyFilledSlotIds(ids);
                    setReviewNewOnly(true);
                    setExpandedSlotId(ids[0] ?? null);
                  }}
                  className="font-semibold underline underline-offset-2 hover:opacity-80 whitespace-nowrap"
                >
                  Review newly filled slots ({notice.filledSlotIds.length})
                </button>
              )}
              {(notice.extrasAddedCount ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={busyKey === 'ai-sort'}
                  onClick={handleAiSortLibrary}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#7C5CFF] hover:bg-[#6A48F5] text-white font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  <Sparkles size={11} />
                  <span>
                    {busyKey === 'ai-sort'
                      ? 'Sorting…'
                      : `AI Sort Extras (${notice.extrasAddedCount})`}
                  </span>
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => setNotice(null)}
              className="opacity-70 hover:opacity-100 shrink-0"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {reviewNewOnly && newlyFilledSlotIds.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#7C5CFF]/10 border border-[#7C5CFF]/25 text-xs text-[#6A48F5] dark:text-[#B49DFF]">
            <span>
              Reviewing <strong>{newlyFilledSlotIds.length}</strong> newly filled Core slot
              {newlyFilledSlotIds.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => {
                setReviewNewOnly(false);
                setSourceFilter('all');
              }}
              className="font-medium underline underline-offset-2 hover:opacity-80 whitespace-nowrap"
            >
              Show all slots
            </button>
          </div>
        )}
      </div>

      {/* Main Two-Zone Workspace */}
      <div className="flex flex-col md:flex-row gap-0 flex-1 min-h-0 pt-3">
        {/* Category Rail (240px desktop) */}
        <nav
          aria-label="Motion categories"
          className="md:w-[228px] shrink-0 md:pr-4 md:border-r border-slate-200 dark:border-white/[0.08] flex md:flex-col gap-0.5 overflow-x-auto md:overflow-y-auto maker-scroll pb-3 md:pb-0"
        >
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left whitespace-nowrap shrink-0 transition-colors ${
              category === 'all'
                ? 'bg-slate-100 dark:bg-white/[0.08] font-semibold text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
            }`}
          >
            <span>All Core</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {stats.customFilled}/{stats.total}
            </span>
          </button>

          {CORE_MOTION_CATEGORIES.map((cat) => {
            const cStats = stats.byCategory[cat.id];
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-slate-100 dark:bg-white/[0.08] font-semibold text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                }`}
              >
                <span className="truncate">{cat.shortLabel}</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {cStats.customFilled}/{cStats.total}
                </span>
              </button>
            );
          })}

          <div className="hidden md:block my-2 border-t border-slate-200 dark:border-white/[0.08]" />

          <button
            type="button"
            onClick={() => setCategory('extra')}
            className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-left whitespace-nowrap shrink-0 transition-colors ${
              category === 'extra'
                ? 'bg-slate-100 dark:bg-white/[0.08] font-semibold text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
            }`}
          >
            <span>Extra Motions</span>
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
              {extraMotions.length}
            </span>
          </button>
        </nav>

        {/* Right Scannable Table */}
        <div className="flex-1 min-w-0 md:pl-4 overflow-y-auto maker-scroll">
          {category === 'extra' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Categorized clips available to the AI Storyboard Director (happy/sad walks, turns, gestures, reactions).
                </p>
                <div className="flex items-center gap-2">
                  {onOpenFullVisualBrowser && (
                    <button
                      type="button"
                      onClick={onOpenFullVisualBrowser}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:bg-slate-50 dark:hover:bg-white/[0.04] text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      <Maximize2 size={12} />
                      <span>Full Visual Grid</span>
                    </button>
                  )}
                  {customLibrary.length > 0 && (
                    <button
                      type="button"
                      disabled={busyKey === 'ai-sort'}
                      onClick={handleAiSortLibrary}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      <Sparkles size={12} />
                      <span>
                        {busyKey === 'ai-sort' && aiSortProgress
                          ? `AI Sorting (${aiSortProgress.done}/${aiSortProgress.total})…`
                          : 'AI Sort & Categorize'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => bulkInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/[0.04] whitespace-nowrap shrink-0"
                  >
                    <Upload size={12} />
                    <span>Import Clip</span>
                  </button>
                </div>
              </div>

              {(categorizedExtras.length > 0 || archivedExtrasCount > 0) && (
                <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 maker-scroll">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExtraCategoryFilter('all')}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                        extraCategoryFilter === 'all'
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-[#1C202C] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#252B3B]'
                      }`}
                    >
                      All ({categorizedExtras.length})
                    </button>
                    {CORE_MOTION_CATEGORIES.filter((c) => extraCategoryCounts[c.id] > 0).map(
                      (catMeta) => {
                        const active = extraCategoryFilter === catMeta.id;
                        return (
                          <button
                            key={catMeta.id}
                            type="button"
                            onClick={() => setExtraCategoryFilter(catMeta.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                                : 'bg-slate-100 dark:bg-[#1C202C] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#252B3B]'
                            }`}
                          >
                            {catMeta.shortLabel} ({extraCategoryCounts[catMeta.id]})
                          </button>
                        );
                      }
                    )}
                  </div>
                  {archivedExtrasCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowArchivedExtras((v) => !v)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                        showArchivedExtras
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-[#1C202C] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#252B3B]'
                      }`}
                    >
                      {showArchivedExtras ? <Eye size={11} /> : <EyeOff size={11} />}
                      <span>Hidden ({archivedExtrasCount})</span>
                    </button>
                  )}
                </div>
              )}

              {filteredExtras.length === 0 ? (
                <div className="py-12 text-center space-y-2 border-t border-slate-200 dark:border-white/[0.08]">
                  <FolderOpen size={20} className="mx-auto text-slate-400" />
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {extraMotions.length === 0
                      ? 'No extra clips yet'
                      : 'No extra clips in this category'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Import any .fbx or .glb folder—extra variants (Happy Walk, Sad Walk, Turns) land here and the AI Storyboarder uses them automatically.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-medium">Clip &amp; AI Understanding</th>
                      <th className="py-2 pr-3 font-medium">Category</th>
                      <th className="py-2 pr-3 font-medium">Timing</th>
                      <th className="py-2 text-right font-medium">Assign to core slot</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExtras.map((preset) => {
                      const isPreviewOpen = previewExtraId === preset.id;
                      const roleLabel = preset.aiActionRole ?? preset.slot;
                      const moodLabel =
                        preset.aiMood && preset.aiMood !== 'neutral' ? preset.aiMood : null;
                      return (
                        <React.Fragment key={preset.id}>
                          <tr
                            onClick={() =>
                              setPreviewExtraId((prev) => (prev === preset.id ? null : preset.id))
                            }
                            className="border-b border-slate-100 dark:border-white/[0.05] hover:bg-slate-50/70 dark:hover:bg-white/[0.03] cursor-pointer"
                          >
                            <td className="py-2.5 pr-3 align-top">
                              <div className="flex items-center gap-2">
                                {isPreviewOpen ? (
                                  <ChevronDown size={13} className="text-slate-400 shrink-0" />
                                ) : (
                                  <ChevronRight size={13} className="text-slate-400 shrink-0" />
                                )}
                                <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                                  {preset.name}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-[10px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                  {roleLabel}
                                  {moodLabel ? ` · ${moodLabel}` : ''}
                                </span>
                              </div>
                              {preset.aiSummary && (
                                <p className="mt-0.5 pl-5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                                  {preset.aiSummary}
                                </p>
                              )}
                            </td>
                            <td
                              className="py-2.5 pr-3 align-top"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                value={preset.coreCategory ?? 'reactions_drama'}
                                onChange={(e) =>
                                  handlePatchExtraCategory(
                                    preset.id,
                                    e.target.value as CoreMotionCategoryId
                                  )
                                }
                                className="px-2 py-1 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-[11px] text-slate-700 dark:text-slate-200 max-w-[140px]"
                              >
                                {CORE_MOTION_CATEGORIES.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.shortLabel}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 pr-3 align-top text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {(preset.duration > 0 ? preset.duration : 0).toFixed(1)}s ·{' '}
                              {preset.loop ? 'Loop' : 'One-shot'}
                              {preset.isArchived ? ' · Hidden' : ''}
                            </td>
                            <td
                              className="py-2.5 text-right align-top"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    store.updateMotionPresetMeta(preset.id, {
                                      isFavorite: !preset.isFavorite,
                                    })
                                  }
                                  aria-label={
                                    preset.isFavorite ? `Unstar ${preset.name}` : `Star ${preset.name}`
                                  }
                                  aria-pressed={Boolean(preset.isFavorite)}
                                  title={preset.isFavorite ? 'Unstar clip' : 'Star go-to clip'}
                                  className={`p-1 rounded-md transition-colors ${
                                    preset.isFavorite
                                      ? 'text-amber-500 hover:bg-amber-500/15'
                                      : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                                  }`}
                                >
                                  <Star
                                    size={12}
                                    className={preset.isFavorite ? 'fill-current' : undefined}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    store.updateMotionPresetMeta(preset.id, {
                                      isArchived: !preset.isArchived,
                                    })
                                  }
                                  aria-label={
                                    preset.isArchived ? `Restore ${preset.name}` : `Hide ${preset.name}`
                                  }
                                  aria-pressed={Boolean(preset.isArchived)}
                                  title={
                                    preset.isArchived
                                      ? 'Restore clip to active library'
                                      : 'Hide clip from dropdowns & AI Storyboarder'
                                  }
                                  className={`p-1 rounded-md transition-colors ${
                                    preset.isArchived
                                      ? 'text-slate-700 dark:text-slate-200 bg-slate-200/70 dark:bg-white/[0.1] hover:text-emerald-600'
                                      : 'text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                                  }`}
                                >
                                  {preset.isArchived ? <Eye size={12} /> : <EyeOff size={12} />}
                                </button>
                                <select
                                  defaultValue=""
                                  onChange={(e) => {
                                    const nextSlot = e.target.value;
                                    if (nextSlot) handleBindExistingPreset(nextSlot, preset.id);
                                  }}
                                  className="px-2 py-1 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-slate-200 max-w-[165px]"
                                >
                                  <option value="">Bind to slot…</option>
                                  {CORE_MOTION_MANIFEST.map((entry) => (
                                    <option key={entry.id} value={entry.id}>
                                      {entry.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </td>
                          </tr>
                          {isPreviewOpen && (
                            <tr className="bg-slate-50/60 dark:bg-[#12151E] border-b border-slate-200 dark:border-white/[0.08]">
                              <td colSpan={4} className="p-3">
                                <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-3 items-center">
                                  <InlineMotionRigPreview
                                    preset={preset}
                                    calibration={preset.calibration}
                                    label={preset.name}
                                    compact
                                  />
                                  <div className="space-y-1.5 text-xs">
                                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                                      {preset.name}
                                    </div>
                                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                      {preset.aiSummary ?? 'Ready for Storyboard AI selection.'}
                                    </p>
                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                      {(preset.tags ?? []).slice(0, 8).map((tag) => (
                                        <span
                                          key={tag}
                                          className="px-1.5 py-0.5 rounded bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.08] text-[10px] text-slate-500 dark:text-slate-400"
                                        >
                                          #{tag}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                No motions match your filter
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSourceFilter('all');
                  setCategory('all');
                  setReviewNewOnly(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/[0.04]"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium w-[108px]">Source</th>
                  <th className="py-2 pr-3 font-medium text-right w-[72px]">Length</th>
                  <th className="py-2 pr-3 font-medium w-[80px] hidden sm:table-cell">Playback</th>
                  <th className="py-2 text-right font-medium w-[112px]">Clip</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry) => {
                  const resolved = resolveCoreMotionSlot(entry.id, bindings, customLibrary);
                  const srcKind = resolved?.sourceKind ?? 'empty';
                  const binding = bindings[entry.id];
                  const isExpanded = expandedSlotId === entry.id;
                  const isBusy = busyKey === entry.id;

                  return (
                    <React.Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedSlotId(isExpanded ? null : entry.id)}
                        className={`border-b border-slate-100 dark:border-white/[0.05] cursor-pointer transition-colors ${
                          isExpanded
                            ? 'bg-slate-50 dark:bg-white/[0.04]'
                            : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.025]'
                        }`}
                      >
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-slate-400 shrink-0">
                              {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                {entry.label}
                              </div>
                              {entry.isOptionalBridge && (
                                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                  Optional bridge
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 pr-3">
                          <span className={`text-xs font-medium ${formatSourceColor(srcKind)}`}>
                            {formatSourceLabel(srcKind)}
                          </span>
                        </td>

                        <td
                          className="py-2.5 pr-3 text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300"
                          title={
                            binding?.presetId
                              ? 'Measured from imported clip'
                              : 'Estimated duration until a custom clip is imported'
                          }
                        >
                          {!binding?.presetId && (
                            <span className="text-slate-400 dark:text-slate-500 mr-0.5">~</span>
                          )}
                          {(resolved?.durationSec ?? entry.durationSec).toFixed(1)}s
                        </td>

                        <td className="py-2.5 pr-3 text-xs text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                          {(resolved?.isLoop ?? entry.isLoop) ? 'Loop' : 'One-shot'}
                        </td>

                        <td
                          className="py-2.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={!project || isBusy}
                            onClick={() => {
                              pendingSlotIdRef.current = entry.id;
                              slotInputRef.current?.click();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#262C3E] text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
                          >
                            <Upload size={11} />
                            <span>
                              {isBusy ? 'Loading…' : binding ? 'Replace' : 'Upload'}
                            </span>
                          </button>
                        </td>
                      </tr>

                      {isExpanded && (() => {
                        const customPreset = resolved?.customPreset ?? null;
                        const nativePreset = findNativePresetForEntry(entry, nativeLibrary);
                        const activePreset = customPreset ?? nativePreset;
                        const isUsingNativePreview = !customPreset && Boolean(nativePreset);
                        const activeRowCal: MotionImportCalibration =
                          customPreset ? (rowCalDrafts[entry.id] ?? customPreset.calibration ?? {}) : {};
                        const bodyTuneOpen = Boolean(showRowBodyTune[entry.id]);
                        const calSource: CalibratableSource =
                          binding?.sourceKind === 'actorcore'
                            ? 'actorcore'
                            : binding?.sourceKind === 'custom'
                            ? 'custom'
                            : 'mixamo';
                        const rowCalCount = countCalibrationAdjustments(activeRowCal);

                        const isTransitionMode = Boolean(transitionTestOpen[entry.id]);
                        const defaults = defaultTransitionPartnerIds(entry);
                        const tCfg = transitionConfig[entry.id] ?? {};
                        const fromId = tCfg.fromId ?? defaults.fromId;
                        const toId = tCfg.toId ?? defaults.toId;
                        const blendSec = tCfg.blendSec ?? 0.25;
                        const fromOpt =
                          transitionPartnerOptions.find((o) => o.id === fromId) ??
                          transitionPartnerOptions[0] ??
                          null;
                        const toOpt =
                          transitionPartnerOptions.find((o) => o.id === toId) ??
                          transitionPartnerOptions[0] ??
                          null;
                        const seam = seamReports[entry.id];

                        return (
                        <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#12151E]">
                          <td colSpan={5} className="px-4 py-4">
                            <div className="grid grid-cols-1 lg:grid-cols-[276px_1fr] gap-4 items-start">
                              {/* Left: Live Inline 3D Motion Preview + Transition Seam Tester */}
                              <div className="space-y-2.5">
                                <InlineMotionRigPreview
                                  preset={activePreset}
                                  calibration={activeRowCal}
                                  highlightBone={highlightBone}
                                  transitionMode={isTransitionMode}
                                  transitionFromPreset={fromOpt?.preset ?? null}
                                  transitionFromCalibration={fromOpt?.preset.calibration}
                                  transitionFromLabel={fromOpt?.label ?? 'Prev'}
                                  transitionToPreset={toOpt?.preset ?? null}
                                  transitionToCalibration={toOpt?.preset.calibration}
                                  transitionToLabel={toOpt?.label ?? 'Next'}
                                  transitionBlendSec={blendSec}
                                  onSeamReport={(report) => {
                                    setSeamReports((prev) => {
                                      const cur = prev[entry.id];
                                      if (
                                        cur?.entry?.maxJointDeltaDeg === report.entry?.maxJointDeltaDeg &&
                                        cur?.entry?.hipHeightDeltaM === report.entry?.hipHeightDeltaM &&
                                        cur?.exit?.maxJointDeltaDeg === report.exit?.maxJointDeltaDeg &&
                                        cur?.exit?.hipHeightDeltaM === report.exit?.hipHeightDeltaM
                                      ) {
                                        return prev;
                                      }
                                      return { ...prev, [entry.id]: report };
                                    });
                                  }}
                                  label={
                                    customPreset
                                      ? `${customPreset.name} · drag to orbit`
                                      : nativePreset
                                      ? `Built-in native: ${nativePreset.name}`
                                      : 'No built-in preview — upload clip'
                                  }
                                />

                                {/* Mode switcher: single clip vs transition blend tester */}
                                {activePreset && (
                                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] text-[11px]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setTransitionTestOpen((prev) => ({ ...prev, [entry.id]: false }))
                                      }
                                      className={`flex-1 py-1 rounded-md font-medium transition-colors ${
                                        !isTransitionMode
                                          ? 'bg-white dark:bg-[#1E2332] text-slate-900 dark:text-slate-100 shadow-xs'
                                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                      }`}
                                    >
                                      Clip
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setTransitionTestOpen((prev) => ({ ...prev, [entry.id]: true }))
                                      }
                                      className={`flex-1 py-1 rounded-md font-medium transition-colors ${
                                        isTransitionMode
                                          ? 'bg-white dark:bg-[#1E2332] text-[#7C5CFF] shadow-xs'
                                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                      }`}
                                    >
                                      Test transition
                                    </button>
                                  </div>
                                )}

                                {/* Transition Partner Controls + Live Seam Check */}
                                {activePreset && isTransitionMode && (
                                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white/70 dark:bg-[#171B26] space-y-2 text-[11px]">
                                    <div className="grid grid-cols-[36px_1fr] items-center gap-1.5">
                                      <span className="text-slate-500 dark:text-slate-400">From</span>
                                      <select
                                        value={fromOpt?.id ?? ''}
                                        onChange={(e) =>
                                          setTransitionConfig((prev) => ({
                                            ...prev,
                                            [entry.id]: { ...prev[entry.id], fromId: e.target.value },
                                          }))
                                        }
                                        className="w-full px-1.5 py-1 rounded bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-[11px] truncate"
                                      >
                                        {transitionPartnerOptions.map((o) => (
                                          <option key={o.id} value={o.id}>
                                            {o.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="grid grid-cols-[36px_1fr] items-center gap-1.5">
                                      <span className="text-slate-500 dark:text-slate-400">To</span>
                                      <select
                                        value={toOpt?.id ?? ''}
                                        onChange={(e) =>
                                          setTransitionConfig((prev) => ({
                                            ...prev,
                                            [entry.id]: { ...prev[entry.id], toId: e.target.value },
                                          }))
                                        }
                                        className="w-full px-1.5 py-1 rounded bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-[11px] truncate"
                                      >
                                        {transitionPartnerOptions.map((o) => (
                                          <option key={o.id} value={o.id}>
                                            {o.label}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-slate-500 dark:text-slate-400 shrink-0">Blend</span>
                                      <input
                                        type="range"
                                        min={0.1}
                                        max={0.6}
                                        step={0.05}
                                        value={blendSec}
                                        onChange={(e) =>
                                          setTransitionConfig((prev) => ({
                                            ...prev,
                                            [entry.id]: { ...prev[entry.id], blendSec: Number(e.target.value) },
                                          }))
                                        }
                                        className="flex-1 accent-[#7C5CFF] h-1"
                                      />
                                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 w-[30px] text-right">
                                        {blendSec.toFixed(2)}s
                                      </span>
                                    </div>

                                    {/* Seam Check Summary */}
                                    {seam && (seam.entry || seam.exit) && (
                                      <div className="pt-1.5 border-t border-slate-200/70 dark:border-white/[0.06] space-y-1.5">
                                        {seam.entry && (
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-slate-500 dark:text-slate-400 truncate">
                                              Entry: {seam.entry.worstJoint} {seam.entry.maxJointDeltaDeg}°
                                              {seam.entry.hipHeightDeltaM >= 0.04
                                                ? ` · ${seam.entry.hipHeightDeltaM}m`
                                                : ''}
                                            </span>
                                            <span
                                              className={`px-1.5 py-0.5 rounded border text-[10px] font-medium shrink-0 ${formatSeamBadgeClass(
                                                seam.entry.status
                                              )}`}
                                            >
                                              {formatSeamLabel(seam.entry.status)}
                                            </span>
                                          </div>
                                        )}
                                        {seam.exit && (
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-slate-500 dark:text-slate-400 truncate">
                                              Exit: {seam.exit.worstJoint} {seam.exit.maxJointDeltaDeg}°
                                              {seam.exit.hipHeightDeltaM >= 0.04
                                                ? ` · ${seam.exit.hipHeightDeltaM}m`
                                                : ''}
                                            </span>
                                            <span
                                              className={`px-1.5 py-0.5 rounded border text-[10px] font-medium shrink-0 ${formatSeamBadgeClass(
                                                seam.exit.status
                                              )}`}
                                            >
                                              {formatSeamLabel(seam.exit.status)}
                                            </span>
                                          </div>
                                        )}
                                        {((seam.entry?.status === 'jump') || (seam.exit?.status === 'jump')) && (
                                          <div className="text-[10px] text-rose-600 dark:text-rose-400 leading-snug">
                                            Tip: adjust Facing yaw, Trim in/out, or Ground height to smooth the seam.
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {isUsingNativePreview && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      pendingSlotIdRef.current = entry.id;
                                      slotInputRef.current?.click();
                                    }}
                                    className="w-full py-1.5 rounded-md border border-dashed border-slate-300 dark:border-white/[0.14] text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#7C5CFF] hover:text-[#7C5CFF] transition-colors"
                                  >
                                    Upload Mixamo / ActorCore to replace
                                  </button>
                                )}
                                {!activePreset && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      pendingSlotIdRef.current = entry.id;
                                      slotInputRef.current?.click();
                                    }}
                                    className="w-full py-1.5 rounded-md border border-dashed border-slate-300 dark:border-white/[0.14] text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#7C5CFF] hover:text-[#7C5CFF] transition-colors"
                                  >
                                    Upload .fbx / .glb to preview
                                  </button>
                                )}
                              </div>

                              {/* Right: Metadata, Binding & Body-Part Adjustment */}
                              <div className="space-y-3 min-w-0">
                                {/* Metadata Readout */}
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                                  <span>
                                    Mask: <strong className="font-medium text-slate-800 dark:text-slate-200">{formatMaskLabel(entry.maskCompatibility)}</strong>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    Stance: <strong className="font-medium text-slate-800 dark:text-slate-200">{formatStance(entry.stanceIn)} → {formatStance(entry.stanceOut)}</strong>
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    Energy: <strong className="font-medium text-slate-800 dark:text-slate-200">{entry.energyBand.toFixed(2)}</strong>
                                  </span>
                                </div>

                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  Recommended clip: <span className="text-slate-700 dark:text-slate-200">{entry.sourceHint}</span>
                                </div>

                                <div className="text-xs text-slate-500 dark:text-slate-400">
                                  Script triggers: <span className="text-slate-700 dark:text-slate-300">{entry.scriptTags.join(', ')}</span>
                                </div>

                                {/* Editable Binding Controls */}
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
                                  <label className="space-y-1">
                                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">Source tag</span>
                                    <select
                                      value={binding?.sourceKind ?? srcKind}
                                      disabled={!binding}
                                      onChange={(e) =>
                                        handlePatchBinding(entry.id, {
                                          sourceKind: e.target.value as Exclude<CoreMotionSourceKind, 'empty'>,
                                        })
                                      }
                                      className="w-full px-2 py-1.5 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs disabled:opacity-50"
                                    >
                                      <option value="mixamo">Mixamo</option>
                                      <option value="actorcore">ActorCore</option>
                                      <option value="custom">Custom</option>
                                      <option value="native">Native</option>
                                    </select>
                                  </label>

                                  <label className="space-y-1">
                                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">Root mode</span>
                                    <select
                                      value={resolved?.rootMode ?? entry.rootMode}
                                      onChange={(e) =>
                                        handlePatchBinding(entry.id, {
                                          rootMode: e.target.value as CoreMotionRootMode,
                                        })
                                      }
                                      className="w-full px-2 py-1.5 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs"
                                    >
                                      <option value="in_place">In place</option>
                                      <option value="root_motion">Root motion</option>
                                    </select>
                                  </label>

                                  <label className="space-y-1">
                                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                      {binding?.presetId ? 'Duration (s)' : 'Est. length (s)'}
                                    </span>
                                    <input
                                      type="number"
                                      min={0.2}
                                      max={30}
                                      step={0.1}
                                      value={resolved?.durationSec ?? entry.durationSec}
                                      onChange={(e) => {
                                        const val = Number(e.target.value);
                                        if (Number.isFinite(val) && val > 0) {
                                          handlePatchBinding(entry.id, { durationSec: val });
                                        }
                                      }}
                                      className="w-full px-2 py-1.5 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs font-mono tabular-nums"
                                    />
                                  </label>

                                  <label className="space-y-1">
                                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">Trim in (f)</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={600}
                                      step={1}
                                      value={resolved?.trimFrames.in ?? 0}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                        handlePatchBinding(entry.id, {
                                          trimFrames: {
                                            in: val,
                                            out: resolved?.trimFrames.out ?? 0,
                                          },
                                        });
                                      }}
                                      className="w-full px-2 py-1.5 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs font-mono tabular-nums"
                                    />
                                  </label>

                                  <label className="space-y-1">
                                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">Trim out (f)</span>
                                    <input
                                      type="number"
                                      min={0}
                                      max={600}
                                      step={1}
                                      value={resolved?.trimFrames.out ?? 0}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                        handlePatchBinding(entry.id, {
                                          trimFrames: {
                                            in: resolved?.trimFrames.in ?? 0,
                                            out: val,
                                          },
                                        });
                                      }}
                                      className="w-full px-2 py-1.5 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs font-mono tabular-nums"
                                    />
                                  </label>
                                </div>

                                {/* Row Action Strip */}
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <div className="flex flex-wrap items-center gap-2.5">
                                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={resolved?.isLoop ?? entry.isLoop}
                                        onChange={(e) =>
                                          handlePatchBinding(entry.id, { isLoop: e.target.checked })
                                        }
                                        className="accent-[#7C5CFF] w-3.5 h-3.5"
                                      />
                                      <span>Loop clip</span>
                                    </label>

                                    {customLibrary.length > 0 && (
                                      <select
                                        value={binding?.presetId ?? ''}
                                        onChange={(e) =>
                                          handleBindExistingPreset(entry.id, e.target.value)
                                        }
                                        className="px-2 py-1 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-slate-200 max-w-[210px]"
                                      >
                                        <option value="">Bind from library…</option>
                                        {customLibrary.map((p) => (
                                          <option key={p.id} value={p.id}>
                                            {p.name}
                                          </option>
                                        ))}
                                      </select>
                                    )}

                                    {customPreset && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setShowRowBodyTune((prev) => ({
                                            ...prev,
                                            [entry.id]: !prev[entry.id],
                                          }))
                                        }
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                                          bodyTuneOpen
                                            ? 'border-[#7C5CFF] bg-[#7C5CFF]/12 text-[#7C5CFF]'
                                            : 'border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                                        }`}
                                      >
                                        <SlidersHorizontal size={11} />
                                        <span>
                                          Adjust body parts{rowCalCount > 0 ? ` (${rowCalCount})` : ''}
                                        </span>
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2">
                                    {binding?.presetId && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenMotionStudio(binding.presetId)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] whitespace-nowrap shrink-0"
                                      >
                                        <ExternalLink size={12} />
                                        <span>Motion Maker</span>
                                      </button>
                                    )}
                                    {binding && (
                                      <button
                                        type="button"
                                        onClick={() => handleClearBinding(entry.id)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                                      >
                                        <RotateCcw size={12} />
                                        <span>
                                          {entry.nativeFallbackSlot || entry.nativeFallbackPresetId
                                            ? 'Revert to native'
                                            : 'Clear slot'}
                                        </span>
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {/* Inline Body-Part Adjustment Drawer */}
                                {customPreset && bodyTuneOpen && (
                                  <div className="pt-3 mt-1 border-t border-slate-200 dark:border-white/[0.08] space-y-3">
                                    <MotionCalibrationEditor
                                      value={activeRowCal}
                                      onChange={(nextCal) =>
                                        setRowCalDrafts((prev) => ({
                                          ...prev,
                                          [entry.id]: nextCal,
                                        }))
                                      }
                                      onHighlightBone={setHighlightBone}
                                      onReset={() =>
                                        setRowCalDrafts((prev) => ({
                                          ...prev,
                                          [entry.id]: {},
                                        }))
                                      }
                                      compact
                                    />
                                    <div className="flex flex-wrap items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSaveSourceDefault(calSource, activeRowCal, true)
                                        }
                                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#262C3E] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                                      >
                                        Save as {formatSourceLabel(calSource)} default (all future)
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSaveClipCalibration(
                                            entry.id,
                                            customPreset,
                                            activeRowCal
                                          )
                                        }
                                        className="px-3 py-1.5 rounded-lg bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-medium whitespace-nowrap"
                                      >
                                        Save to this clip
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                        );
                      })()}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {sortItems && (
        <SmartMotionSortModal
          items={sortItems}
          onChangeItems={setSortItems}
          onConfirmImport={(selected) => void commitSmartSortImport(selected)}
          onCancelImport={() => {
            cancelBatchRef.current = true;
          }}
          onClose={() => {
            setSortItems(null);
            setSortProgress(null);
          }}
          progress={sortProgress}
        />
      )}
    </div>
  );
};
