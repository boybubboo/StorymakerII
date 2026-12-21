import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderUp,
  Link2,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CORE_MOTION_CATEGORIES } from '../../data/coreMotionManifest';
import {
  buildStandardMotionPresetTemplate,
  MOTION_SLOT_METADATA,
} from '../../data/motionLibrary';
import {
  MOTION_LIBRARY_CATEGORIES,
  type CoreMotionCategoryId,
  type CustomClipSlot,
  type CustomMotionPreset,
  type LogicChainStep,
  type MotionLibraryCategory,
  type MotionSequencePreset,
} from '../../types/maker';
import {
  getNeutralSlotForCategory,
  isMixamoPreset,
  parseMotionPackJson,
  serializeMotionPack,
} from '../../three/animation/mixamoMotionImporter';
import {
  getCachedMotionThumbnailSprite,
  requestMotionThumbnailSprite,
  THUMB_FRAME_COUNT,
  type MotionSpriteThumb,
} from '../../three/animation/motionThumbnailBaker';
import {
  COMMON_MOTION_MOODS,
  CORE_CATEGORY_ACCENTS,
  detectMotionOrigin,
  inferUnifiedCoreCategory,
  mapCoreCategoryToLegacyCategory,
  sortMotionLibraryWithAi,
} from '../project/motionAiClassifier';

export interface BuiltInChainDescriptor {
  id: string;
  name: string;
  description: string;
  steps: LogicChainStep[];
}

export type MotionPresetMetaPatch = Partial<
  Pick<
    CustomMotionPreset,
    | 'name'
    | 'category'
    | 'slot'
    | 'tags'
    | 'coreCategory'
    | 'aiActionRole'
    | 'aiMood'
    | 'aiSummary'
    | 'aiStance'
    | 'aiEnergy'
    | 'aiCatalogedAt'
    | 'upperBodyFriendly'
    | 'isFavorite'
    | 'isArchived'
  >
>;

interface MotionBrowserPanelProps {
  projectName: string;
  customLibrary: CustomMotionPreset[];
  savedSequences: MotionSequencePreset[];
  builtInChains: BuiltInChainDescriptor[];
  activePresetId: string | null;
  activeSlot: CustomClipSlot;
  onPreviewPreset: (preset: CustomMotionPreset) => void;
  onAssignPreset: (preset: CustomMotionPreset) => void;
  onAddPresetToChain?: (preset: CustomMotionPreset) => void;
  onDeletePreset: (presetId: string) => void;
  onUpdatePresetMeta: (presetId: string, patch: MotionPresetMetaPatch) => void;
  onAiSortAll?: () => Promise<void> | void;
  onDecategorizeAllMixamo?: () => void;
  onLoadSequence: (seq: { id: string; name: string; description?: string; steps: LogicChainStep[] }) => void;
  onDeleteSequence: (seqId: string) => void;
  onOpenBulkImport: () => void;
  onImportMotionPack: (
    presets: CustomMotionPreset[],
    sequences: MotionSequencePreset[],
    summary: string
  ) => void;
  onClose: () => void;
  title?: string;
  assignLabel?: string;
  chainLabel?: string;
  importLabel?: string;
  showChainsTab?: boolean;
  builtInPresetsOverride?: CustomMotionPreset[];
}

type BrowserTab = 'all' | CoreMotionCategoryId | 'chains';
type OriginFilter = 'all' | 'mixamo' | 'actorcore' | 'custom' | 'native';
type VisibilityFilter = 'active' | 'favorites' | 'archived' | 'all';

const LEGACY_CATEGORY_LABELS: Record<MotionLibraryCategory, string> = {
  travel: 'Travel',
  combat: 'Combat',
  working: 'Working',
  pleasure: 'Pleasure',
  social: 'Social',
  custom: 'Custom',
};

const CORE_CATEGORY_SHORT: Record<CoreMotionCategoryId, string> = CORE_MOTION_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item.shortLabel;
    return acc;
  },
  {} as Record<CoreMotionCategoryId, string>
);

function formatOriginLabel(origin: ReturnType<typeof detectMotionOrigin>): string {
  switch (origin) {
    case 'native':
      return 'Native';
    case 'mixamo':
      return 'Mixamo';
    case 'actorcore':
      return 'ActorCore';
    case 'custom':
      return 'Custom';
  }
}

function normalizeTagList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0)
    )
  ).slice(0, 14);
}

/**
 * Animated curved-corner thumbnail card powered by a shared offscreen WebGL sprite baker.
 * Shows clean bird's-eye motion preview + 1-click unified category, mood, and expandable tag/note refinement.
 */
const AnimatedMotionThumbCard: React.FC<{
  preset: CustomMotionPreset;
  isBuiltIn: boolean;
  isActive: boolean;
  coreCategory: CoreMotionCategoryId;
  origin: ReturnType<typeof detectMotionOrigin>;
  selectMode?: boolean;
  isSelected?: boolean;
  assignLabel: string;
  chainLabel: string;
  showChainButton: boolean;
  onToggleSelect?: () => void;
  onPreview: () => void;
  onAssign: () => void;
  onAddToChain?: () => void;
  onDelete?: () => void;
  onChangeMeta?: (patch: MotionPresetMetaPatch) => void;
}> = React.memo(
  ({
    preset,
    isBuiltIn,
    isActive,
    coreCategory,
    origin,
    selectMode = false,
    isSelected = false,
    assignLabel,
    chainLabel,
    showChainButton,
    onToggleSelect,
    onPreview,
    onAssign,
    onAddToChain,
    onDelete,
    onChangeMeta,
  }) => {
    const cardRef = useRef<HTMLDivElement | null>(null);
    const [visible, setVisible] = useState<boolean>(false);
    const [hovered, setHovered] = useState<boolean>(false);
    const [sprite, setSprite] = useState<MotionSpriteThumb | null>(() =>
      getCachedMotionThumbnailSprite(preset)
    );
    const [frameIdx, setFrameIdx] = useState<number>(0);
    const [editingDetails, setEditingDetails] = useState<boolean>(false);
    const [draftName, setDraftName] = useState<string>(preset.name);
    const [draftTags, setDraftTags] = useState<string>((preset.tags ?? []).join(', '));
    const [draftSummary, setDraftSummary] = useState<string>(preset.aiSummary ?? '');

    useEffect(() => {
      setDraftName(preset.name);
      setDraftTags((preset.tags ?? []).join(', '));
      setDraftSummary(preset.aiSummary ?? '');
    }, [preset.name, preset.tags, preset.aiSummary]);

    // Lazy visibility observer so offscreen cards do zero rendering work
    useEffect(() => {
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setVisible(true);
        return;
      }
      const obs = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          setVisible(Boolean(entry?.isIntersecting));
        },
        { rootMargin: '140px' }
      );
      obs.observe(el);
      return () => obs.disconnect();
    }, []);

    // Request baked sprite once card approaches viewport
    useEffect(() => {
      if (!visible) return;
      const cached = getCachedMotionThumbnailSprite(preset);
      if (cached) {
        setSprite(cached);
        return;
      }
      let alive = true;
      void requestMotionThumbnailSprite(preset).then((res) => {
        if (alive && res) setSprite(res);
      });
      return () => {
        alive = false;
      };
    }, [visible, preset]);

    // Step frames smoothly while visible (faster on hover; static if reduced motion preferred)
    useEffect(() => {
      if (!visible || !sprite) return;
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced && !hovered) return;

      const totalFrames = sprite.frameCount || THUMB_FRAME_COUNT;
      const durationMs = Math.max(550, Math.min(3400, (preset.duration || 1.2) * 1000));
      const intervalMs = Math.max(
        55,
        Math.round((durationMs / totalFrames) * (hovered ? 0.85 : 1.15))
      );

      const timer = window.setInterval(() => {
        setFrameIdx((prev) => (prev + 1) % totalFrames);
      }, intervalMs);

      return () => window.clearInterval(timer);
    }, [visible, hovered, sprite, preset.duration]);

    const totalFrames = sprite?.frameCount || THUMB_FRAME_COUNT;
    const pctStep = totalFrames > 1 ? (frameIdx / (totalFrames - 1)) * 100 : 0;
    const currentMood = (preset.aiMood ?? 'neutral').toLowerCase();
    const moodOptions = useMemo(() => {
      const list = [...COMMON_MOTION_MOODS] as string[];
      if (currentMood && !list.includes(currentMood)) list.push(currentMood);
      return list;
    }, [currentMood]);
    const customTagsCount = (preset.tags ?? []).filter((t) => !t.startsWith('folder:')).length;

    const commitDetails = () => {
      if (!onChangeMeta) return;
      const patch: MotionPresetMetaPatch = {};
      const cleanName = draftName.trim();
      if (cleanName && cleanName !== preset.name) patch.name = cleanName;
      const nextTags = normalizeTagList(draftTags);
      if (nextTags.join(',') !== (preset.tags ?? []).join(',')) patch.tags = nextTags;
      const cleanSummary = draftSummary.trim();
      if (cleanSummary !== (preset.aiSummary ?? '')) patch.aiSummary = cleanSummary || undefined;
      if (Object.keys(patch).length > 0) {
        onChangeMeta(patch);
      }
    };

    return (
      <div
        ref={cardRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={`group flex flex-col rounded-2xl border overflow-hidden transition-all ${
          preset.isArchived ? 'opacity-80 hover:opacity-100' : ''
        } ${
          isSelected
            ? 'border-[#06B6D4] ring-2 ring-[#06B6D4]/40 bg-white dark:bg-[#1B2230]'
            : isActive
            ? 'border-[#7C5CFF] ring-2 ring-[#7C5CFF]/30 bg-white dark:bg-[#1B1F2B]'
            : 'border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#171A23] hover:border-slate-300 dark:hover:border-white/20'
        }`}
      >
        {/* Animated Sprite Viewport */}
        <button
          type="button"
          onClick={selectMode && !isBuiltIn && onToggleSelect ? onToggleSelect : onPreview}
          title={
            selectMode && !isBuiltIn
              ? `Select "${preset.name}" for batch categorization`
              : `Preview "${preset.name}" on active character`
          }
          className="relative aspect-[5/4] w-full overflow-hidden rounded-t-2xl bg-gradient-to-b from-[#1E2436] via-[#171C2A] to-[#111520] flex items-center justify-center focus:outline-none"
        >
          {sprite ? (
            <div
              className="w-full h-full bg-no-repeat"
              style={{
                backgroundImage: `url(${sprite.dataUrl})`,
                backgroundSize: `${totalFrames * 100}% 100%`,
                backgroundPosition: `${pctStep}% 0%`,
              }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-1.5 text-slate-400">
              <Film size={18} className="opacity-50" />
              <span className="text-[10px] font-semibold opacity-65">Rendering…</span>
            </div>
          )}

          {/* Subtle hover preview affordance */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between px-2.5 pb-1.5">
            <span className="text-[10px] font-bold text-white inline-flex items-center gap-1">
              <Play size={10} className="fill-current" />
              <span>Preview</span>
            </span>
          </div>

          {selectMode && !isBuiltIn && (
            <span
              className={`pointer-events-none absolute top-2 left-2 w-5 h-5 rounded-md flex items-center justify-center border ${
                isSelected
                  ? 'bg-[#06B6D4] border-[#06B6D4] text-slate-950'
                  : 'bg-black/60 border-white/40 text-white/80'
              }`}
            >
              {isSelected ? <CheckSquare size={12} /> : <Square size={12} />}
            </span>
          )}

          {onDelete && !isBuiltIn && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  e.stopPropagation();
                  onDelete();
                }
              }}
              title="Delete motion from library"
              className="absolute top-2 right-2 p-1 rounded-lg bg-black/55 text-white/75 hover:text-[#F2545B] hover:bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <Trash2 size={11} />
            </span>
          )}
        </button>

        {/* Clean Unboxed Card Body + Interactive Classification */}
        <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="flex items-start justify-between gap-1.5">
              <div
                className="text-xs font-extrabold text-slate-900 dark:text-white truncate leading-snug"
                title={preset.name}
              >
                {preset.name}
              </div>
              {onChangeMeta && !isBuiltIn && (
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeMeta({ isFavorite: !preset.isFavorite })}
                    aria-label={preset.isFavorite ? `Unstar ${preset.name}` : `Star ${preset.name}`}
                    aria-pressed={Boolean(preset.isFavorite)}
                    title={
                      preset.isFavorite
                        ? 'Starred take — click to remove star'
                        : 'Star as go-to take (pins near top of library & Shot dropdowns)'
                    }
                    className={`p-1 rounded-md transition-colors ${
                      preset.isFavorite
                        ? 'text-amber-500 hover:bg-amber-500/15'
                        : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <Star size={11} className={preset.isFavorite ? 'fill-current' : undefined} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeMeta({ isArchived: !preset.isArchived })}
                    aria-label={preset.isArchived ? `Restore ${preset.name}` : `Hide ${preset.name}`}
                    aria-pressed={Boolean(preset.isArchived)}
                    title={
                      preset.isArchived
                        ? 'Restore clip back to active library & Shot dropdowns'
                        : 'Hide clip from Shot dropdowns, Story Assets & AI Storyboarder (keep in library)'
                    }
                    className={`p-1 rounded-md transition-colors ${
                      preset.isArchived
                        ? 'bg-slate-200/80 dark:bg-white/[0.1] text-slate-700 dark:text-slate-200 hover:text-[#20B46A]'
                        : 'text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {preset.isArchived ? <Eye size={11} /> : <EyeOff size={11} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDetails((v) => !v)}
                    title="Edit name, tags, AI director note & runtime slot"
                    className={`p-1 rounded-md transition-colors ${
                      editingDetails
                        ? 'bg-[#7C5CFF]/15 text-[#7C5CFF]'
                        : 'text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <Tag size={11} />
                  </button>
                </div>
              )}
            </div>

            {/* Strictly unboxed typographic metadata per design guidelines */}
            <div className="text-[10px] text-slate-500 dark:text-[#949BB0] truncate tabular-nums">
              {preset.duration.toFixed(1)}s · {preset.loop ? 'Loop' : '1x'} · {formatOriginLabel(origin)}
              {isBuiltIn ? ` · ${CORE_CATEGORY_SHORT[coreCategory]}` : ''}
              {!isBuiltIn && customTagsCount > 0 ? ` · ${customTagsCount} tags` : ''}
              {preset.isArchived ? ' · Hidden' : ''}
            </div>

            {preset.aiSummary && !editingDetails && (
              <p
                className="text-[10px] text-slate-600 dark:text-[#A5AEC4] line-clamp-2 leading-snug"
                title={preset.aiSummary}
              >
                {preset.aiSummary}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            {onChangeMeta && !isBuiltIn && (
              <div className="grid grid-cols-[1.35fr_1fr] gap-1">
                <select
                  value={coreCategory}
                  onChange={(e) => {
                    const nextCore = e.target.value as CoreMotionCategoryId;
                    const nextLegacy = mapCoreCategoryToLegacyCategory(nextCore);
                    const nextSlot =
                      preset.slot === 'attack' || preset.slot === 'bowPull'
                        ? getNeutralSlotForCategory(nextLegacy, preset.slot)
                        : undefined;
                    onChangeMeta(
                      nextSlot
                        ? { coreCategory: nextCore, category: nextLegacy, slot: nextSlot }
                        : { coreCategory: nextCore, category: nextLegacy }
                    );
                  }}
                  aria-label={`Category for ${preset.name}`}
                  className="w-full px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-[#12151E] border border-slate-200/70 dark:border-white/[0.08] text-[10px] font-bold text-slate-700 dark:text-[#C8D0E4] truncate"
                >
                  {CORE_MOTION_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.shortLabel}
                    </option>
                  ))}
                </select>
                <select
                  value={currentMood}
                  onChange={(e) => onChangeMeta({ aiMood: e.target.value })}
                  aria-label={`Mood for ${preset.name}`}
                  className="w-full px-1.5 py-1 rounded-lg bg-slate-100 dark:bg-[#12151E] border border-slate-200/70 dark:border-white/[0.08] text-[10px] font-semibold text-slate-700 dark:text-[#C8D0E4] capitalize truncate"
                >
                  {moodOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Expandable Inline Tag / Director Note / Slot Editor */}
            {editingDetails && onChangeMeta && !isBuiltIn && (
              <div className="p-2 rounded-xl bg-slate-50 dark:bg-[#11141D] border border-slate-200/80 dark:border-white/[0.08] space-y-1.5">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitDetails}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitDetails();
                  }}
                  placeholder="Clip name"
                  aria-label={`Rename ${preset.name}`}
                  className="w-full px-2 py-1 rounded-md bg-white dark:bg-[#181C28] border border-slate-200 dark:border-white/[0.08] text-[10px] font-semibold"
                />
                <input
                  type="text"
                  value={draftTags}
                  onChange={(e) => setDraftTags(e.target.value)}
                  onBlur={commitDetails}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitDetails();
                  }}
                  placeholder="Tags (happy, turn, strut)…"
                  aria-label={`Tags for ${preset.name}`}
                  className="w-full px-2 py-1 rounded-md bg-white dark:bg-[#181C28] border border-slate-200 dark:border-white/[0.08] text-[10px]"
                />
                <textarea
                  rows={2}
                  value={draftSummary}
                  onChange={(e) => setDraftSummary(e.target.value)}
                  onBlur={commitDetails}
                  placeholder="AI director note (when to use this clip)…"
                  aria-label={`Director note for ${preset.name}`}
                  className="w-full px-2 py-1 rounded-md bg-white dark:bg-[#181C28] border border-slate-200 dark:border-white/[0.08] text-[10px] resize-none"
                />
                <div className="flex items-center justify-between gap-1.5">
                  <select
                    value={preset.slot}
                    onChange={(e) => onChangeMeta({ slot: e.target.value as CustomClipSlot })}
                    aria-label={`Behavior slot for ${preset.name}`}
                    className="flex-1 px-1.5 py-1 rounded-md bg-white dark:bg-[#181C28] border border-slate-200 dark:border-white/[0.08] text-[10px] font-semibold"
                  >
                    {MOTION_SLOT_METADATA.map((m) => (
                      <option key={m.slot} value={m.slot}>
                        Slot: {m.label.replace(/\s*\([^)]*\)\s*/g, '').trim() || m.slot}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      commitDetails();
                      setEditingDetails(false);
                    }}
                    className="px-2 py-1 rounded-md bg-[#7C5CFF] text-white text-[10px] font-bold whitespace-nowrap"
                  >
                    Save
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1 pt-0.5">
              <button
                type="button"
                onClick={onAssign}
                className="flex-1 px-2 py-1.5 rounded-xl bg-[#20B46A]/12 hover:bg-[#20B46A] text-[#15803D] dark:text-[#4ADE80] hover:text-white text-[10px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
              >
                <Check size={10} />
                <span>{assignLabel}</span>
              </button>
              {showChainButton && onAddToChain && (
                <button
                  type="button"
                  onClick={onAddToChain}
                  title="Append this motion to the active sequence"
                  className="flex-1 px-2 py-1.5 rounded-xl bg-[#06B6D4]/12 hover:bg-[#06B6D4] text-[#0891B2] dark:text-[#22D3EE] hover:text-slate-950 text-[10px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                >
                  <Plus size={10} />
                  <span>{chainLabel}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

AnimatedMotionThumbCard.displayName = 'AnimatedMotionThumbCard';

export const MotionBrowserPanel: React.FC<MotionBrowserPanelProps> = ({
  projectName,
  customLibrary,
  savedSequences,
  builtInChains,
  activePresetId,
  activeSlot,
  onPreviewPreset,
  onAssignPreset,
  onAddPresetToChain,
  onDeletePreset,
  onUpdatePresetMeta,
  onAiSortAll,
  onDecategorizeAllMixamo,
  onLoadSequence,
  onDeleteSequence,
  onOpenBulkImport,
  onImportMotionPack,
  onClose,
  title = 'Visual Motion Library & Sorter',
  assignLabel = 'Assign',
  chainLabel = 'Chain',
  importLabel = 'Bulk Import Mixamo',
  showChainsTab = true,
  builtInPresetsOverride,
}) => {
  const [activeTab, setActiveTab] = useState<BrowserTab>('all');
  const [search, setSearch] = useState<string>('');
  const [visibilityFilter, setVisibilityFilter] = useState<VisibilityFilter>('active');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [moodFilter, setMoodFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [selectMode, setSelectMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [batchCoreCategory, setBatchCoreCategory] = useState<CoreMotionCategoryId>('travel_cycles');
  const [batchMood, setBatchMood] = useState<string>('keep');
  const [batchAddTag, setBatchAddTag] = useState<string>('');
  const [batchSlot, setBatchSlot] = useState<CustomClipSlot | 'keep'>('keep');
  const [isAiSorting, setIsAiSorting] = useState<boolean>(false);
  const [sortStatus, setSortStatus] = useState<string | null>(null);
  const [packError, setPackError] = useState<string | null>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);

  const mixamoCount = useMemo(
    () => customLibrary.filter((p) => isMixamoPreset(p)).length,
    [customLibrary]
  );

  // Build stable built-in catalog presets (or use Story override)
  const builtInPresets = useMemo<CustomMotionPreset[]>(() => {
    if (builtInPresetsOverride && builtInPresetsOverride.length > 0) {
      return builtInPresetsOverride;
    }
    const dragonOnlySlots = new Set<string>([
      'fly',
      'wingFlap',
      'tailWhip',
      'bite',
      'fireBreath',
      'roar',
      'groundPound',
      'chargeGore',
      'clawSlash',
      'wingGust',
      'windup_roar',
      'windup_wingFlare',
      'windup_crouch',
      'windup_rear',
      'windup_tailCoil',
      'windup_inhale',
    ]);
    const humanoidSlots = MOTION_SLOT_METADATA.filter(
      (m) => !dragonOnlySlots.has(m.slot)
    );
    return humanoidSlots.map((meta) => {
      const tpl = buildStandardMotionPresetTemplate(meta.slot, {}, {
        rigArchetype: 'humanoid',
        actorCategory: 'hero',
      });
      return {
        ...tpl,
        id: `builtin_browser_${meta.slot}`,
        name: meta.label.replace(/\s*\([^)]*\)\s*/g, '').trim() || meta.label,
        sourceType: 'builtin',
        updatedAt: 'builtin-v1',
      };
    });
  }, [builtInPresetsOverride]);

  // Merge user/Mixamo library first, then built-in catalog, enriched with unified 9-category & origin
  const allEntries = useMemo(() => {
    const mapEntry = (preset: CustomMotionPreset, isBuiltIn: boolean) => ({
      preset,
      isBuiltIn,
      coreCategory: inferUnifiedCoreCategory(preset),
      origin: detectMotionOrigin(preset),
      mood: (preset.aiMood ?? 'neutral').toLowerCase(),
    });
    return [
      ...customLibrary.map((p) => mapEntry(p, false)),
      ...builtInPresets.map((p) => mapEntry(p, true)),
    ];
  }, [customLibrary, builtInPresets]);

  const starredCount = useMemo(
    () => customLibrary.filter((p) => Boolean(p.isFavorite) && !p.isArchived).length,
    [customLibrary]
  );

  const archivedCount = useMemo(
    () => customLibrary.filter((p) => Boolean(p.isArchived)).length,
    [customLibrary]
  );

  const visibilityScopedEntries = useMemo(() => {
    return allEntries.filter((entry) => {
      if (visibilityFilter === 'active') return !entry.preset.isArchived;
      if (visibilityFilter === 'favorites') {
        return !entry.isBuiltIn && Boolean(entry.preset.isFavorite) && !entry.preset.isArchived;
      }
      if (visibilityFilter === 'archived') {
        return !entry.isBuiltIn && Boolean(entry.preset.isArchived);
      }
      return true;
    });
  }, [allEntries, visibilityFilter]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: visibilityScopedEntries.length,
      chains: savedSequences.length + builtInChains.length,
    };
    for (const c of CORE_MOTION_CATEGORIES) counts[c.id] = 0;
    for (const item of visibilityScopedEntries) {
      counts[item.coreCategory] = (counts[item.coreCategory] ?? 0) + 1;
    }
    return counts;
  }, [visibilityScopedEntries, savedSequences.length, builtInChains.length]);

  const originCounts = useMemo(() => {
    const counts: Record<OriginFilter, number> = {
      all: visibilityScopedEntries.length,
      mixamo: 0,
      actorcore: 0,
      custom: 0,
      native: 0,
    };
    for (const item of visibilityScopedEntries) {
      counts[item.origin] += 1;
    }
    return counts;
  }, [visibilityScopedEntries]);

  const availableMoods = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of visibilityScopedEntries) {
      if (item.mood && item.mood !== 'neutral') {
        counts.set(item.mood, (counts.get(item.mood) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [visibilityScopedEntries]);

  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of visibilityScopedEntries) {
      if (item.isBuiltIn) continue;
      for (const t of item.preset.tags ?? []) {
        const clean = t.trim().toLowerCase();
        if (!clean || clean.startsWith('folder:') || clean === 'mixamo') continue;
        counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 36);
  }, [visibilityScopedEntries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = visibilityScopedEntries.filter((entry) => {
      if (activeTab !== 'all' && activeTab !== 'chains' && entry.coreCategory !== activeTab) {
        return false;
      }
      if (originFilter !== 'all' && entry.origin !== originFilter) {
        return false;
      }
      if (moodFilter !== 'all' && entry.mood !== moodFilter) {
        return false;
      }
      if (tagFilter !== 'all') {
        const hasTag = (entry.preset.tags ?? []).some((t) => t.toLowerCase() === tagFilter);
        if (!hasTag) return false;
      }
      if (q) {
        const catShort = CORE_CATEGORY_SHORT[entry.coreCategory] ?? '';
        const hay = `${entry.preset.name} ${entry.preset.slot} ${entry.mood} ${catShort} ${
          entry.preset.aiSummary ?? ''
        } ${(entry.preset.tags ?? []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Keep custom clips first with starred clips pinned ahead of regular custom clips, then built-ins
    return matches.sort((a, b) => {
      if (a.isBuiltIn !== b.isBuiltIn) return Number(a.isBuiltIn) - Number(b.isBuiltIn);
      if (!a.isBuiltIn) {
        const favDiff = Number(Boolean(b.preset.isFavorite)) - Number(Boolean(a.preset.isFavorite));
        if (favDiff !== 0) return favDiff;
      }
      return 0;
    });
  }, [visibilityScopedEntries, activeTab, originFilter, moodFilter, tagFilter, search]);

  const handleAiSort = async () => {
    if (customLibrary.length === 0 || isAiSorting) return;
    setIsAiSorting(true);
    setSortStatus(null);
    try {
      if (onAiSortAll) {
        await onAiSortAll();
        setSortStatus(`Sorted ${customLibrary.length} clips across unified categories.`);
      } else {
        const { presets: sorted, usedAi, aiUpdatedCount } = await sortMotionLibraryWithAi(
          customLibrary
        );
        for (const p of sorted) {
          onUpdatePresetMeta(p.id, {
            slot: p.slot,
            category: mapCoreCategoryToLegacyCategory(p.coreCategory ?? 'reactions_drama'),
            coreCategory: p.coreCategory,
            aiActionRole: p.aiActionRole,
            aiMood: p.aiMood,
            aiSummary: p.aiSummary,
            aiStance: p.aiStance,
            aiEnergy: p.aiEnergy,
            tags: p.tags,
            upperBodyFriendly: p.upperBodyFriendly,
            aiCatalogedAt: p.aiCatalogedAt,
          });
        }
        setSortStatus(
          usedAi
            ? `AI categorized ${aiUpdatedCount} clip${aiUpdatedCount === 1 ? '' : 's'} with moods & notes.`
            : `Auto-sorted ${sorted.length} clip${sorted.length === 1 ? '' : 's'} by title & tags.`
        );
      }
    } finally {
      setIsAiSorting(false);
    }
  };

  const handleExportPack = () => {
    setPackError(null);
    const json = serializeMotionPack(
      `${projectName || 'World'} Motion Pack`,
      customLibrary,
      savedSequences
    );
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(projectName || 'motion-library').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-pack.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportPackFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPackError(null);
    try {
      const text = await files[0].text();
      const pack = parseMotionPackJson(text);
      onImportMotionPack(
        pack.presets,
        pack.sequences,
        `Imported "${pack.packName}" (${pack.presets.length} motions${
          pack.sequences.length > 0 ? `, ${pack.sequences.length} chains` : ''
        })`
      );
    } catch (err) {
      setPackError(err instanceof Error ? err.message : 'Failed to load Motion Pack JSON.');
    }
  };

  const filteredSavedSequences = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return savedSequences;
    return savedSequences.filter((s) =>
      `${s.name} ${s.description} ${s.steps.map((st) => st.label).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [savedSequences, search]);

  const filteredBuiltInChains = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return builtInChains;
    return builtInChains.filter((s) =>
      `${s.name} ${s.description} ${s.steps.map((st) => st.label).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }, [builtInChains, search]);

  const chainsVisible =
    showChainsTab && (builtInChains.length > 0 || savedSequences.length > 0);

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-2 sm:p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1800px] h-[95dvh] flex flex-col rounded-2xl bg-[#F4F5F8] dark:bg-[#12151E] border border-slate-200 dark:border-white/[0.1] shadow-2xl overflow-hidden text-slate-900 dark:text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-white dark:bg-[#171A23] border-b border-slate-200/80 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#7C5CFF]/15 text-[#7C5CFF] flex items-center justify-center shrink-0">
              <SlidersHorizontal size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black tracking-tight truncate">{title}</h2>
              <p className="text-[11px] text-slate-500 dark:text-[#949BB0] truncate tabular-nums">
                {customLibrary.length} imported &amp; custom · {builtInPresets.length} native ·{' '}
                {availableMoods.length} moods
                {chainsVisible ? ` · ${savedSequences.length + builtInChains.length} chains` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={packInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                void handleImportPackFile(e.target.files);
                e.target.value = '';
              }}
            />
            {customLibrary.length > 0 && (
              <button
                type="button"
                disabled={isAiSorting}
                onClick={() => void handleAiSort()}
                title="Automatically categorize clips, detect moods, and summarize actions for the AI Storyboarder"
                className="px-3 py-1.5 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
              >
                {isAiSorting ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Sparkles size={13} />
                )}
                <span>{isAiSorting ? 'Sorting Library…' : 'AI Sort All'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenBulkImport}
              className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:opacity-90 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FolderUp size={13} />
              <span>{importLabel}</span>
            </button>
            {customLibrary.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds(new Set());
                }}
                title="Select multiple motions to batch assign category, mood, or tags"
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  selectMode
                    ? 'bg-[#06B6D4] text-slate-950'
                    : 'bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142]'
                }`}
              >
                <CheckSquare size={12} />
                <span>{selectMode ? 'Done Batching' : 'Batch Categorize'}</span>
              </button>
            )}
            {onDecategorizeAllMixamo && mixamoCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onDecategorizeAllMixamo();
                  setActiveTab('anchors_idles');
                }}
                title="Reset Mixamo clips back to Idles & strip mistaken combat slots"
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-[#F59E0B]/20 hover:text-[#D97706] dark:hover:text-[#FBBF24] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RotateCcw size={12} />
                <span>Reset Mixamo ({mixamoCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => packInputRef.current?.click()}
              title="Import a saved Motion Pack (.json)"
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload size={12} className="text-[#06B6D4]" />
              <span>Import Pack</span>
            </button>
            <button
              type="button"
              disabled={customLibrary.length === 0 && savedSequences.length === 0}
              onClick={handleExportPack}
              title="Export imported motions and chains as a .json pack"
              className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142] disabled:opacity-40 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download size={12} className="text-[#20B46A]" />
              <span>Export Pack</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Motion Browser"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1F2430] shrink-0"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Unified 9-Category Bar + Mood/Tag/Source/Search Controls */}
        <div className="shrink-0 px-5 py-2.5 bg-white/85 dark:bg-[#171A23]/85 border-b border-slate-200/70 dark:border-white/[0.06] space-y-2">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 maker-scroll">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                activeTab === 'all'
                  ? 'bg-[#7C5CFF] text-white'
                  : 'text-slate-600 dark:text-[#A5AEC4] hover:bg-slate-100 dark:hover:bg-[#1F2430]'
              }`}
            >
              All ({categoryCounts.all})
            </button>
            {CORE_MOTION_CATEGORIES.map((cat) => {
              const active = activeTab === cat.id;
              const accent = CORE_CATEGORY_ACCENTS[cat.id];
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveTab(cat.id)}
                  title={cat.description}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                    active
                      ? 'text-white shadow-sm'
                      : 'text-slate-600 dark:text-[#A5AEC4] hover:bg-slate-100 dark:hover:bg-[#1F2430]'
                  }`}
                  style={active ? { backgroundColor: accent } : undefined}
                >
                  {cat.shortLabel} ({categoryCounts[cat.id] ?? 0})
                </button>
              );
            })}
            {chainsVisible && (
              <button
                type="button"
                onClick={() => setActiveTab('chains')}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                  activeTab === 'chains'
                    ? 'bg-[#06B6D4] text-slate-950'
                    : 'text-slate-600 dark:text-[#A5AEC4] hover:bg-slate-100 dark:hover:bg-[#1F2430]'
                }`}
              >
                <Link2 size={12} />
                <span>Chains ({categoryCounts.chains})</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {activeTab !== 'chains' && (
                <>
                  <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-[#1F2430] p-0.5 border border-slate-200/80 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setVisibilityFilter('active')}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                        visibilityFilter === 'active'
                          ? 'bg-white dark:bg-[#12151E] text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-[#949BB0] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Active
                    </button>
                    {(starredCount > 0 || visibilityFilter === 'favorites') && (
                      <button
                        type="button"
                        onClick={() =>
                          setVisibilityFilter((v) => (v === 'favorites' ? 'active' : 'favorites'))
                        }
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                          visibilityFilter === 'favorites'
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'text-slate-600 dark:text-[#949BB0] hover:text-amber-600 dark:hover:text-amber-300'
                        }`}
                      >
                        <Star size={11} className={starredCount > 0 ? 'fill-current' : undefined} />
                        <span>Starred ({starredCount})</span>
                      </button>
                    )}
                    {(archivedCount > 0 || visibilityFilter === 'archived') && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setVisibilityFilter((v) => (v === 'archived' ? 'active' : 'archived'))
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                            visibilityFilter === 'archived'
                              ? 'bg-white dark:bg-[#12151E] text-slate-900 dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-[#949BB0] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <EyeOff size={11} />
                          <span>Hidden ({archivedCount})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVisibilityFilter('all')}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                            visibilityFilter === 'all'
                              ? 'bg-white dark:bg-[#12151E] text-slate-900 dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-[#949BB0] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          All
                        </button>
                      </>
                    )}
                  </div>

                  <select
                    value={originFilter}
                    onChange={(e) => setOriginFilter(e.target.value as OriginFilter)}
                    aria-label="Filter by source"
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold tabular-nums"
                  >
                    <option value="all">All Sources ({originCounts.all})</option>
                    <option value="mixamo">Mixamo ({originCounts.mixamo})</option>
                    <option value="actorcore">ActorCore ({originCounts.actorcore})</option>
                    <option value="custom">Custom / Other ({originCounts.custom})</option>
                    <option value="native">Native ({originCounts.native})</option>
                  </select>

                  <select
                    value={moodFilter}
                    onChange={(e) => setMoodFilter(e.target.value)}
                    aria-label="Filter by mood"
                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold capitalize tabular-nums"
                  >
                    <option value="all">All Moods</option>
                    {availableMoods.map(([m, count]) => (
                      <option key={m} value={m}>
                        Mood: {m} ({count})
                      </option>
                    ))}
                  </select>

                  {availableTags.length > 0 && (
                    <select
                      value={tagFilter}
                      onChange={(e) => setTagFilter(e.target.value)}
                      aria-label="Filter by tag"
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold tabular-nums"
                    >
                      <option value="all">All Tags</option>
                      {availableTags.map(([t, count]) => (
                        <option key={t} value={t}>
                          #{t} ({count})
                        </option>
                      ))}
                    </select>
                  )}

                  {(visibilityFilter !== 'active' ||
                    originFilter !== 'all' ||
                    moodFilter !== 'all' ||
                    tagFilter !== 'all' ||
                    search) && (
                    <button
                      type="button"
                      onClick={() => {
                        setVisibilityFilter('active');
                        setOriginFilter('all');
                        setMoodFilter('all');
                        setTagFilter('all');
                        setSearch('');
                      }}
                      className="px-2 py-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white underline underline-offset-2 whitespace-nowrap"
                    >
                      Reset filters
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="relative">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, mood, tag, or director note…"
                className="w-56 sm:w-72 pl-8 pr-7 py-1.5 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold focus:outline-none focus:border-[#7C5CFF]"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {sortStatus && (
          <div className="shrink-0 mx-5 mt-2.5 flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            <span>{sortStatus}</span>
            <button
              type="button"
              onClick={() => setSortStatus(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {packError && (
          <div className="shrink-0 mx-5 mt-2.5 rounded-xl border border-[#F2545B]/40 bg-[#F2545B]/10 px-3.5 py-2 text-xs font-semibold text-[#DC2626] dark:text-[#FCA5A5]">
            {packError}
          </div>
        )}

        {selectMode && activeTab !== 'chains' && (
          <div className="shrink-0 px-5 py-2.5 bg-[#06B6D4]/10 border-b border-[#06B6D4]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-[#0E7490] dark:text-[#22D3EE] tabular-nums">
                {selectedIds.size} selected
              </span>
              <button
                type="button"
                onClick={() => {
                  const visibleCustomIds = filteredEntries
                    .filter((e) => !e.isBuiltIn)
                    .map((e) => e.preset.id);
                  setSelectedIds(new Set(visibleCustomIds));
                }}
                className="px-2 py-1 rounded-lg bg-white/80 dark:bg-[#1F2430] font-bold hover:bg-white dark:hover:bg-[#2A3142]"
              >
                Select All Shown
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-2 py-1 rounded-lg bg-white/80 dark:bg-[#1F2430] font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={batchCoreCategory}
                onChange={(e) => setBatchCoreCategory(e.target.value as CoreMotionCategoryId)}
                aria-label="Batch target category"
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] text-xs font-bold"
              >
                {CORE_MOTION_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    Category: {c.shortLabel}
                  </option>
                ))}
              </select>
              <select
                value={batchMood}
                onChange={(e) => setBatchMood(e.target.value)}
                aria-label="Batch mood"
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] text-xs font-semibold capitalize"
              >
                <option value="keep">Keep Mood</option>
                {COMMON_MOTION_MOODS.map((m) => (
                  <option key={m} value={m}>
                    Mood: {m}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={batchAddTag}
                onChange={(e) => setBatchAddTag(e.target.value)}
                placeholder="+ Add tag (optional)"
                aria-label="Batch tag to append"
                className="w-36 px-2.5 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] text-xs"
              />
              <select
                value={batchSlot}
                onChange={(e) => setBatchSlot(e.target.value as CustomClipSlot | 'keep')}
                aria-label="Batch target slot"
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] text-xs font-semibold"
              >
                <option value="keep">Keep Slot</option>
                {MOTION_SLOT_METADATA.map((m) => (
                  <option key={m.slot} value={m.slot}>
                    Slot: {m.label.replace(/\s*\([^)]*\)\s*/g, '').trim()}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => {
                  const byId = new Map(customLibrary.map((p) => [p.id, p]));
                  const legacyCat = mapCoreCategoryToLegacyCategory(batchCoreCategory);
                  const extraTags = batchAddTag.trim() ? normalizeTagList(batchAddTag) : [];
                  selectedIds.forEach((id) => {
                    const p = byId.get(id);
                    if (!p) return;
                    const resolvedSlot =
                      batchSlot !== 'keep'
                        ? batchSlot
                        : p.slot === 'attack' || p.slot === 'bowPull'
                        ? getNeutralSlotForCategory(legacyCat, p.slot)
                        : undefined;
                    const patch: MotionPresetMetaPatch = {
                      coreCategory: batchCoreCategory,
                      category: legacyCat,
                      ...(resolvedSlot ? { slot: resolvedSlot } : {}),
                      ...(batchMood !== 'keep' ? { aiMood: batchMood } : {}),
                      ...(extraTags.length > 0
                        ? { tags: Array.from(new Set([...(p.tags ?? []), ...extraTags])).slice(0, 14) }
                        : {}),
                    };
                    onUpdatePresetMeta(id, patch);
                  });
                  setSelectedIds(new Set());
                  setBatchAddTag('');
                }}
                className="px-3 py-1 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-40 text-slate-950 font-extrabold whitespace-nowrap"
              >
                Apply to {selectedIds.size}
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => {
                  const byId = new Map(customLibrary.map((p) => [p.id, p]));
                  const allStarred = Array.from(selectedIds).every((id) => Boolean(byId.get(id)?.isFavorite));
                  selectedIds.forEach((id) => {
                    onUpdatePresetMeta(id, { isFavorite: !allStarred });
                  });
                }}
                title="Star or unstar selected motions"
                className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 text-amber-800 dark:text-amber-300 font-bold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Star size={11} className="fill-current" />
                <span>Star</span>
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => {
                  const archiveNext = visibilityFilter !== 'archived';
                  selectedIds.forEach((id) => {
                    onUpdatePresetMeta(id, { isArchived: archiveNext });
                  });
                  setSelectedIds(new Set());
                }}
                title={
                  visibilityFilter === 'archived'
                    ? 'Restore selected hidden motions'
                    : 'Hide selected motions from dropdowns, Story Assets & AI Storyboarder'
                }
                className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#1F2430] hover:bg-white dark:hover:bg-[#2A3142] disabled:opacity-40 font-bold inline-flex items-center gap-1 whitespace-nowrap"
              >
                {visibilityFilter === 'archived' ? <Eye size={11} /> : <EyeOff size={11} />}
                <span>{visibilityFilter === 'archived' ? 'Restore' : 'Hide'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Scrollable Bird's-Eye Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {activeTab === 'chains' ? (
            <div className="space-y-6">
              {/* Saved Custom Motion Sequences */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-[#949BB0]">
                    Your Saved Sequences ({filteredSavedSequences.length})
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                    Use any sequence name inside Character Logic &rarr; play an action
                  </span>
                </div>

                {filteredSavedSequences.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] bg-white/60 dark:bg-[#171A23]/60 p-6 text-center space-y-1.5">
                    <div className="text-xs font-bold">No saved motion sequences yet</div>
                    <p className="text-[11px] text-slate-500 dark:text-[#949BB0] max-w-md mx-auto">
                      Click &ldquo;+ {chainLabel}&rdquo; on any motion card to assemble motions, smooth transitions, and save sequences.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredSavedSequences.map((seq) => {
                      const totalSec = seq.steps.reduce((acc, s) => acc + s.durationSec, 0);
                      return (
                        <div
                          key={seq.id}
                          className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#171A23] p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-extrabold truncate">{seq.name}</div>
                                <div className="text-[10px] text-slate-500 dark:text-[#949BB0] tabular-nums">
                                  {seq.steps.length} steps · {totalSec.toFixed(1)}s ·{' '}
                                  {LEGACY_CATEGORY_LABELS[seq.category]}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => onDeleteSequence(seq.id)}
                                title="Delete saved sequence"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#F2545B] hover:bg-slate-100 dark:hover:bg-[#1F2430]"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                            {seq.description && (
                              <p className="text-[11px] text-slate-500 dark:text-[#949BB0] line-clamp-2">
                                {seq.description}
                              </p>
                            )}
                            <div className="text-[11px] font-semibold text-slate-700 dark:text-[#C8D0E4] pt-1 leading-relaxed">
                              {seq.steps.map((st) => st.label).join(' → ')}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              onLoadSequence(seq);
                              onClose();
                            }}
                            className="w-full py-2 rounded-xl bg-[#06B6D4] hover:bg-[#0891B2] text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Play size={12} className="fill-current" />
                            <span>Load in Chain Studio</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Built-In Chained Logic Presets */}
              {filteredBuiltInChains.length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-[#949BB0]">
                    Built-In Seamless Chains ({filteredBuiltInChains.length})
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredBuiltInChains.map((chain) => {
                      const totalSec = chain.steps.reduce((acc, s) => acc + s.durationSec, 0);
                      return (
                        <div
                          key={chain.id}
                          className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#171A23] p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="text-sm font-extrabold truncate">{chain.name}</div>
                            <div className="text-[10px] text-slate-500 dark:text-[#949BB0] tabular-nums">
                              {chain.steps.length} steps · {totalSec.toFixed(1)}s · Built-in Template
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-[#949BB0] line-clamp-2">
                              {chain.description}
                            </p>
                            <div className="text-[11px] font-semibold text-slate-700 dark:text-[#C8D0E4] pt-1 leading-relaxed">
                              {chain.steps.map((st) => st.label).join(' → ')}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onLoadSequence(chain);
                              onClose();
                            }}
                            className="w-full py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-[#06B6D4] hover:text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Play size={12} className="fill-current" />
                            <span>Open &amp; Customize Chain</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="h-64 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-200/70 dark:bg-[#1F2430] text-slate-400 flex items-center justify-center">
                <Film size={22} />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-extrabold">No motions match this filter</div>
                <p className="text-xs text-slate-500 dark:text-[#949BB0] max-w-sm">
                  Reset filters above or import Mixamo / ActorCore .FBX or .GLB folders to populate your library.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenBulkImport}
                className="px-4 py-2 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <FolderUp size={13} />
                <span>{importLabel}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6 gap-3">
              {filteredEntries.map((entry) => {
                const isActive =
                  activePresetId === entry.preset.id ||
                  (entry.isBuiltIn && !activePresetId && entry.preset.slot === activeSlot);
                return (
                  <AnimatedMotionThumbCard
                    key={entry.preset.id}
                    preset={entry.preset}
                    isBuiltIn={entry.isBuiltIn}
                    isActive={isActive}
                    coreCategory={entry.coreCategory}
                    origin={entry.origin}
                    selectMode={selectMode}
                    isSelected={selectedIds.has(entry.preset.id)}
                    assignLabel={assignLabel}
                    chainLabel={chainLabel}
                    showChainButton={Boolean(onAddPresetToChain)}
                    onToggleSelect={() => {
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(entry.preset.id)) next.delete(entry.preset.id);
                        else next.add(entry.preset.id);
                        return next;
                      });
                    }}
                    onPreview={() => {
                      onPreviewPreset(entry.preset);
                      onClose();
                    }}
                    onAssign={() => {
                      onAssignPreset(entry.preset);
                      onClose();
                    }}
                    onAddToChain={
                      onAddPresetToChain ? () => onAddPresetToChain(entry.preset) : undefined
                    }
                    onDelete={
                      entry.isBuiltIn ? undefined : () => onDeletePreset(entry.preset.id)
                    }
                    onChangeMeta={
                      entry.isBuiltIn
                        ? undefined
                        : (patch) => onUpdatePresetMeta(entry.preset.id, patch)
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
