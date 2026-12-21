import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Box,
  CheckCircle2,
  Clapperboard,
  CloudSun,
  Download,
  FileArchive,
  FolderOpen,
  HardDrive,
  Layers,
  Map as MapIcon,
  RefreshCw,
  Save,
  Star,
  Trash2,
  Trees,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  AssetCategory,
  CustomAssetMeta,
  SavePresetEntry,
  SavePresetScope,
} from '../../types/maker';
import type {
  CustomMotionPreset,
  MotionAssignmentScope,
  MotionPackExport,
  MotionSequencePreset,
} from '../../types/motion';
import type { StorySceneState } from '../../types/story';
import { formatBytes, getAssetBlob } from '../../utils/vaults/assetVault';
import {
  buildCharacterArchive,
  characterToGlbFilename,
  characterToZipFilename,
  projectToZipFilename,
  readMakerFileAsText,
  saveBlobToDesktop,
} from '../../utils/storage/makerArchive';
import { serializeSavePresetsFile } from '../../utils/vaults/presetVault';
import { enrichCustomAssetVoiceMeta } from '../../three/animation/voiceDirector';
import { formatRelativeTime } from '../ui/MakerUI';
import { CoreMotionChartLoader } from './CoreMotionChartLoader';

export type LoadSaveHubCategory =
  | 'character'
  | 'world'
  | 'animation'
  | 'project'
  | 'props';

interface LoadSaveHubModalProps {
  store: MakerStore;
  onClose: () => void;
  initialCategory?: LoadSaveHubCategory;
}

const CATEGORY_TABS: {
  id: LoadSaveHubCategory;
  label: string;
  blurb: string;
  accent: string;
  Icon: React.FC<{ size?: number; className?: string }>;
}[] = [
  {
    id: 'character',
    label: 'Character',
    blurb: 'Face rig, eyes, teeth, tongue & GLB',
    accent: '#20B46A',
    Icon: UserCheck,
  },
  {
    id: 'world',
    label: 'World Build',
    blurb: 'Level terrain, trees, sky & entities',
    accent: '#F59E0B',
    Icon: MapIcon,
  },
  {
    id: 'animation',
    label: 'Animation',
    blurb: 'Motion clips, facial clips & chains',
    accent: '#7C5CFF',
    Icon: Activity,
  },
  {
    id: 'project',
    label: 'Full Project',
    blurb: 'Entire game, all levels & assets',
    accent: '#38BDF8',
    Icon: FileArchive,
  },
  {
    id: 'props',
    label: '3D Props',
    blurb: 'Props, buildings, plants & trees',
    accent: '#EC4899',
    Icon: Box,
  },
];

const WORLD_SCOPES: {
  id: Exclude<SavePresetScope, 'fullGame'>;
  label: string;
  blurb: string;
  Icon: React.FC<{ size?: number }>;
}[] = [
  {
    id: 'worldLevel',
    label: 'Level & World',
    blurb: 'Terrain, biome, trees, props, lighting & entities',
    Icon: MapIcon,
  },
  {
    id: 'treeStudio',
    label: 'Tree Design',
    blurb: 'Bark, branches, canopy, leaves, fruit & species',
    Icon: Trees,
  },
  {
    id: 'atmosphere',
    label: 'Atmosphere & Sky',
    blurb: 'Sky, weather, wind, vista, bloom & color grading',
    Icon: CloudSun,
  },
];

const PROP_CATEGORIES: { id: AssetCategory; label: string }[] = [
  { id: 'prop', label: 'Prop / Object' },
  { id: 'building', label: 'Building' },
  { id: 'scenery', label: 'Scenery' },
  { id: 'plant', label: 'Plant / Flower' },
  { id: 'tree', label: 'Tree' },
];

function slugifyName(name: string, fallback: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function parseMotionPackJson(rawText: string): {
  presets: CustomMotionPreset[];
  sequences: MotionSequencePreset[];
} {
  const parsed = JSON.parse(rawText) as unknown;
  if (Array.isArray(parsed)) {
    const presets = parsed.filter(
      (item): item is CustomMotionPreset =>
        Boolean(item && typeof item === 'object' && 'id' in item && 'name' in item && 'slot' in item)
    );
    return { presets, sequences: [] };
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Partial<MotionPackExport> & Partial<CustomMotionPreset>;
    if (Array.isArray(obj.presets) || Array.isArray(obj.sequences)) {
      const presets = Array.isArray(obj.presets)
        ? obj.presets.filter(
            (item): item is CustomMotionPreset =>
              Boolean(item && typeof item === 'object' && 'id' in item && 'name' in item && 'slot' in item)
          )
        : [];
      const sequences = Array.isArray(obj.sequences)
        ? obj.sequences.filter(
            (item): item is MotionSequencePreset =>
              Boolean(item && typeof item === 'object' && 'id' in item && 'steps' in item)
          )
        : [];
      return { presets, sequences };
    }
    if (typeof obj.id === 'string' && typeof obj.name === 'string' && typeof obj.slot === 'string') {
      return { presets: [obj as CustomMotionPreset], sequences: [] };
    }
  }
  return { presets: [], sequences: [] };
}

export const LoadSaveHubModal: React.FC<LoadSaveHubModalProps> = ({
  store,
  onClose,
  initialCategory,
}) => {
  const { customAssets, currentProject, currentLevel } = store;

  const defaultCategory: LoadSaveHubCategory = useMemo(() => {
    if (initialCategory) return initialCategory;
    if (store.selectedTab === 'story') return 'animation';
    if (store.selectedTab === 'world') return 'world';
    return 'project';
  }, [initialCategory, store.selectedTab]);

  const [category, setCategory] = useState<LoadSaveHubCategory>(defaultCategory);
  const [animSubView, setAnimSubView] = useState<'packs' | 'chart'>('packs');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: 'ok' | 'error';
    text: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  // ---------------- CHARACTER STATE ----------------
  const [showAllCharAssets, setShowAllCharAssets] = useState(false);
  const characterAssets = useMemo(
    () => customAssets.filter((a) => a.category === 'character'),
    [customAssets]
  );
  const visibleCharAssets = useMemo(() => {
    if (showAllCharAssets) return customAssets;
    return characterAssets.length > 0 ? characterAssets : customAssets;
  }, [characterAssets, customAssets, showAllCharAssets]);

  const initialCharId = useMemo(() => {
    if (store.motionAssetId && visibleCharAssets.some((a) => a.id === store.motionAssetId)) {
      return store.motionAssetId;
    }
    const heroId = currentProject?.heroCustomAssetId;
    if (heroId && visibleCharAssets.some((a) => a.id === heroId)) return heroId;
    return visibleCharAssets[0]?.id ?? '';
  }, [store.motionAssetId, currentProject?.heroCustomAssetId, visibleCharAssets]);

  const [selectedCharId, setSelectedCharId] = useState<string>(initialCharId);
  const selectedChar = useMemo(
    () => visibleCharAssets.find((a) => a.id === selectedCharId) ?? visibleCharAssets[0] ?? null,
    [selectedCharId, visibleCharAssets]
  );
  const [charFilename, setCharFilename] = useState<string>(selectedChar?.name ?? '');
  const [assignLoadedCharAsHero, setAssignLoadedCharAsHero] = useState(false);
  const [replaceMatchingChar, setReplaceMatchingChar] = useState(true);
  const charLoadInputRef = useRef<HTMLInputElement | null>(null);
  const [repoDefaultStatus, setRepoDefaultStatus] = useState<{
    writable: boolean;
    filename: string | null;
    exists: boolean;
    bytes: number;
    repoPath: string | null;
  } | null>(null);

  useEffect(() => {
    if (selectedChar) setCharFilename(selectedChar.name);
  }, [selectedChar?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (category !== 'character') return;
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/defaults/status', { cache: 'no-cache' });
        if (!res.ok) {
          if (active) {
            setRepoDefaultStatus({
              writable: false,
              filename: null,
              exists: false,
              bytes: 0,
              repoPath: null,
            });
          }
          return;
        }
        const data = (await res.json()) as {
          writable?: boolean;
          filename?: string | null;
          exists?: boolean;
          bytes?: number;
          repoPath?: string | null;
        };
        if (!active) return;
        setRepoDefaultStatus({
          writable: Boolean(data.writable),
          filename: typeof data.filename === 'string' ? data.filename : null,
          exists: Boolean(data.exists),
          bytes: typeof data.bytes === 'number' ? data.bytes : 0,
          repoPath: typeof data.repoPath === 'string' ? data.repoPath : null,
        });
      } catch {
        if (active) {
          setRepoDefaultStatus({
            writable: false,
            filename: null,
            exists: false,
            bytes: 0,
            repoPath: null,
          });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [category]);

  // ---------------- WORLD BUILD STATE ----------------
  const [worldScope, setWorldScope] = useState<Exclude<SavePresetScope, 'fullGame'>>('worldLevel');
  const [worldSaveName, setWorldSaveName] = useState<string>(
    `${currentLevel?.name ?? 'Level 1'} World`
  );
  const [worldSaveNotes, setWorldSaveNotes] = useState('');
  const [worldIncludeAssets, setWorldIncludeAssets] = useState(true);
  const worldLoadInputRef = useRef<HTMLInputElement | null>(null);

  const worldPresets = useMemo(
    () => store.savedPresets.filter((p) => p.scope !== 'fullGame'),
    [store.savedPresets]
  );

  // ---------------- ANIMATION STATE ----------------
  const [animCharId, setAnimCharId] = useState<string>(initialCharId);
  const animChar = useMemo(
    () => characterAssets.find((a) => a.id === animCharId) ?? characterAssets[0] ?? null,
    [animCharId, characterAssets]
  );
  const [animSaveSource, setAnimSaveSource] = useState<'all' | 'character' | 'single'>('all');
  const [animPackName, setAnimPackName] = useState<string>(
    `${currentProject?.name ?? 'Maker'} Animations`
  );
  const [animLoadTarget, setAnimLoadTarget] = useState<'library' | 'character' | 'allCharacters'>(
    'character'
  );
  const animLoadInputRef = useRef<HTMLInputElement | null>(null);
  const storyAnimLoadInputRef = useRef<HTMLInputElement | null>(null);
  const [storyAnimName, setStoryAnimName] = useState<string>(
    `${currentProject?.name ?? 'Story'} Animation`
  );

  const storySummary = useMemo(() => {
    const scene = currentProject?.storyScene;
    if (!scene) return null;
    const items = Array.isArray(scene.items) ? scene.items : [];
    const characters = items.filter((it) => it.kind === 'character').length;
    const props = items.filter((it) => it.kind === 'object').length;
    const audio = items.filter((it) => it.kind === 'audio').length;
    const cameras = Array.isArray(scene.cameras) ? scene.cameras.length : 0;
    const duration = typeof scene.duration === 'number' && Number.isFinite(scene.duration) ? scene.duration : 0;
    return { characters, props, audio, cameras, duration, itemCount: items.length };
  }, [currentProject?.storyScene]);

  const allAvailableMotions = useMemo(() => {
    const map = new Map<string, CustomMotionPreset>();
    for (const p of currentProject?.customMotionLibrary ?? []) map.set(p.id, p);
    for (const a of characterAssets) {
      for (const p of a.customAnimations ?? []) {
        if (!map.has(p.id)) map.set(p.id, p);
      }
    }
    return Array.from(map.values());
  }, [currentProject?.customMotionLibrary, characterAssets]);

  const selectedCharMotions = useMemo(() => animChar?.customAnimations ?? [], [animChar]);
  const [selectedSingleMotionId, setSelectedSingleMotionId] = useState<string>('');

  useEffect(() => {
    if (!selectedSingleMotionId && allAvailableMotions.length > 0) {
      setSelectedSingleMotionId(allAvailableMotions[0].id);
    }
  }, [allAvailableMotions, selectedSingleMotionId]);

  // ---------------- FULL PROJECT STATE ----------------
  const [projectAuthor, setProjectAuthor] = useState<string>(currentProject?.sharedBy ?? '');
  const [projectIncludeAssets, setProjectIncludeAssets] = useState(true);
  const [projectSnapshotName, setProjectSnapshotName] = useState<string>(
    `${currentProject?.name ?? 'Adventure'} Backup`
  );
  const projectLoadInputRef = useRef<HTMLInputElement | null>(null);

  const fullGamePresets = useMemo(
    () => store.savedPresets.filter((p) => p.scope === 'fullGame'),
    [store.savedPresets]
  );

  // ---------------- 3D PROPS STATE ----------------
  const propAssets = useMemo(
    () => customAssets.filter((a) => a.category !== 'character'),
    [customAssets]
  );
  const [selectedPropId, setSelectedPropId] = useState<string>(propAssets[0]?.id ?? '');
  const selectedProp = useMemo(
    () => propAssets.find((a) => a.id === selectedPropId) ?? propAssets[0] ?? null,
    [selectedPropId, propAssets]
  );
  const [propFilename, setPropFilename] = useState<string>(selectedProp?.name ?? '');
  const [propImportCat, setPropImportCat] = useState<AssetCategory>('prop');
  const propLoadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedProp) setPropFilename(selectedProp.name);
  }, [selectedProp?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearFeedbackAndSwitch = (next: LoadSaveHubCategory) => {
    setCategory(next);
    setFeedback(null);
  };

  // =========================================================================
  // CHARACTER HANDLERS
  // =========================================================================
  const handleSaveCharacterZip = async () => {
    if (!selectedChar) return;
    setBusy('char-zip');
    setFeedback(null);
    try {
      const buffer = await getAssetBlob(selectedChar.id);
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('Could not find the 3D model binary for this character in storage.');
      }
      const exportMeta = enrichCustomAssetVoiceMeta(selectedChar);
      const archive = await buildCharacterArchive(exportMeta, buffer, charFilename);
      const outcome = await saveBlobToDesktop(archive.blob, archive.filename, {
        description: 'Maker Character Package (.character.zip)',
        accept: { 'application/zip': ['.zip'] },
      });
      if (outcome !== 'cancelled') {
        const hasFace = Boolean(exportMeta.rigSettings?.proceduralFaceRig?.enabled);
        const visemeCount = exportMeta.rigSettings?.visemeLibrary?.length ?? 0;
        const moodCount = exportMeta.rigSettings?.voiceMoodPresets?.length ?? 0;
        setFeedback({
          kind: 'ok',
          text: `Saved ${archive.filename} (${formatBytes(archive.zipBytes)}) with ${
            hasFace ? 'eyeballs, eyelids, socket fill, teeth, tongue, face pins, ' : ''
          }rig${visemeCount > 0 ? `, ${visemeCount} visemes` : ''}${
            moodCount > 0 ? ` & ${moodCount} expressions` : ''
          } intact.`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save character package.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveCharacterAsRepoDefault = async () => {
    if (!selectedChar) return;
    setBusy('char-repo-default');
    setFeedback(null);
    try {
      const buffer = await getAssetBlob(selectedChar.id);
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('Could not find the 3D model binary for this character in storage.');
      }
      const exportMeta = enrichCustomAssetVoiceMeta(selectedChar);
      const archive = await buildCharacterArchive(exportMeta, buffer, charFilename);
      const res = await fetch('/api/defaults/character', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/zip',
          'X-Requested-With': 'MakerStudio',
          'X-Character-Filename': archive.filename,
        },
        body: archive.blob,
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        filename?: string;
        characterName?: string;
        bytes?: number;
        repoPath?: string;
        error?: string;
      };
      if (!res.ok || !payload.ok || !payload.filename) {
        throw new Error(
          payload.error || 'Could not save default character into the project workspace.'
        );
      }
      const savedBytes = payload.bytes ?? archive.zipBytes;
      store.markBundledDefaultCharacter(selectedChar.id, `${payload.filename}:${savedBytes}`);
      setRepoDefaultStatus({
        writable: true,
        filename: payload.filename,
        exists: true,
        bytes: savedBytes,
        repoPath: payload.repoPath ?? `public/defaults/${payload.filename}`,
      });
      setFeedback({
        kind: 'ok',
        text: `"${selectedChar.name}" is now permanently saved in the project (${payload.repoPath ?? `public/defaults/${payload.filename}`}, ${formatBytes(savedBytes)}). Push/sync to GitHub and ${selectedChar.name} will load automatically as the default Story character everywhere!`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to save character as permanent app default.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveCharacterGlb = async () => {
    if (!selectedChar) return;
    setBusy('char-glb');
    setFeedback(null);
    try {
      const buffer = await getAssetBlob(selectedChar.id);
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('Could not find the .glb binary for this character in storage.');
      }
      const blob = new Blob([buffer], { type: 'model/gltf-binary' });
      const targetName = characterToGlbFilename(charFilename || selectedChar.name);
      const outcome = await saveBlobToDesktop(blob, targetName, {
        description: '3D GLB Model (.glb)',
        accept: { 'model/gltf-binary': ['.glb'] },
      });
      if (outcome !== 'cancelled') {
        setFeedback({
          kind: 'ok',
          text: `Saved standalone 3D model ${targetName} (${formatBytes(blob.size)}).`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save .glb file.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadCharacterFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('char-load');
    setFeedback(null);
    try {
      const isRawGlb = /\.(glb|gltf)$/i.test(file.name);
      const imported = await store.importSavedCharacterZip(file, {
        replaceExisting: replaceMatchingChar,
      });
      setSelectedCharId(imported.id);
      setCharFilename(imported.name);
      store.setMotionAssetId(imported.id);
      store.setMotionActorTarget({
        kind: 'customAsset',
        category: 'hero',
        assetId: imported.id,
        label: imported.name,
      });
      if (assignLoadedCharAsHero && currentProject) {
        store.updateProject(`assign ${imported.name} as hero`, (proj) => ({
          ...proj,
          heroCustomAssetId: imported.id,
        }));
      }
      const faceOn = Boolean(imported.rigSettings?.proceduralFaceRig?.enabled);
      const visemes = imported.rigSettings?.visemeLibrary?.length ?? 0;
      const moods = imported.rigSettings?.voiceMoodPresets?.length ?? 0;
      setFeedback({
        kind: 'ok',
        text: isRawGlb
          ? `Imported raw 3D model "${imported.name}" (.glb mesh only — no Maker face rig or visemes). To restore eyes, teeth, tongue, pins & visemes, load its .character.zip file.`
          : `Loaded "${imported.name}"${
              faceOn
                ? ' with eyes, eyelids, socket fill, teeth, tongue, face pins'
                : ' with rig settings'
            }${visemes > 0 ? `, ${visemes} visemes` : ''}${
              moods > 0 ? `, ${moods} expressions` : ''
            } restored${assignLoadedCharAsHero && currentProject ? ' and assigned as Active Hero' : ''}.`,
        actionLabel: 'Open in Motion Maker',
        onAction: () => {
          onClose();
          store.openMotionStudio(imported.id, 'rig');
        },
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load character file.',
      });
    } finally {
      setBusy(null);
    }
  };

  // =========================================================================
  // WORLD BUILD HANDLERS
  // =========================================================================
  const handleSelectWorldScope = (nextScope: Exclude<SavePresetScope, 'fullGame'>) => {
    setWorldScope(nextScope);
    if (nextScope === 'worldLevel') {
      setWorldSaveName(`${currentLevel?.name ?? 'Level 1'} World`);
    } else if (nextScope === 'treeStudio') {
      const sp = currentLevel?.canopyEngine?.treeType ?? 'oak';
      setWorldSaveName(`${sp.charAt(0).toUpperCase() + sp.slice(1)} Tree Design`);
    } else {
      const sky = currentLevel?.sky ?? 'golden';
      setWorldSaveName(`${sky.charAt(0).toUpperCase() + sky.slice(1)} Atmosphere`);
    }
  };

  const handleSaveWorld = async (toDesktop: boolean) => {
    if (!currentProject) {
      setFeedback({ kind: 'error', text: 'Open a project first to save a world build.' });
      return;
    }
    setBusy(toDesktop ? 'world-desktop' : 'world-local');
    setFeedback(null);
    try {
      const saved = await store.saveDesignPreset({
        name: worldSaveName.trim() || `${currentLevel?.name ?? 'Level'} World`,
        notes: worldSaveNotes.trim(),
        scope: worldScope,
        includeAssets: worldIncludeAssets,
      });
      if (!saved) {
        throw new Error('Could not snapshot the current world build.');
      }
      setWorldSaveNotes('');
      if (toDesktop) {
        const jsonText = serializeSavePresetsFile([saved]);
        const blob = new Blob([jsonText], { type: 'application/json' });
        const filename = `${slugifyName(saved.name, 'world-build')}.savepresets.json`;
        const outcome = await saveBlobToDesktop(blob, filename, {
          description: 'Maker World Build Preset (.savepresets.json)',
          accept: { 'application/json': ['.json'] },
        });
        if (outcome !== 'cancelled') {
          setFeedback({
            kind: 'ok',
            text: `Saved "${saved.name}" to your library and exported ${filename} (${formatBytes(blob.size)}) to Desktop.`,
          });
        }
      } else {
        setFeedback({
          kind: 'ok',
          text: `Saved "${saved.name}" to your local World Builds library.`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save world build.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadWorldFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('world-load');
    setFeedback(null);
    try {
      const raw = await readMakerFileAsText(file);
      const res = await store.importSavePresetsFile(raw, 'merge');
      if (!res.ok) {
        throw new Error(res.error ?? 'Could not read that world build file.');
      }
      setFeedback({
        kind: 'ok',
        text: `Imported ${res.count ?? 1} saved build${res.count === 1 ? '' : 's'} from ${file.name}. Click Load on any item below to apply it to your level.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not load that world build file.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleApplyPreset = async (
    preset: SavePresetEntry,
    loadMode?: 'replaceCurrent' | 'asNewGame'
  ) => {
    setBusy(`apply-${preset.id}`);
    setFeedback(null);
    try {
      const res = await store.loadDesignPreset(preset, { loadMode });
      setFeedback({
        kind: res.ok ? 'ok' : 'error',
        text: res.message,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadSinglePreset = async (preset: SavePresetEntry) => {
    const jsonText = serializeSavePresetsFile([preset]);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const filename = `${slugifyName(preset.name, 'preset')}.savepresets.json`;
    const outcome = await saveBlobToDesktop(blob, filename, {
      description: 'Maker Preset File (.savepresets.json)',
      accept: { 'application/json': ['.json'] },
    });
    if (outcome !== 'cancelled') {
      setFeedback({ kind: 'ok', text: `Saved ${filename} to Desktop.` });
    }
  };

  // =========================================================================
  // ANIMATION HANDLERS
  // =========================================================================
  const handleSaveCurrentStoryAnimation = async () => {
    const scene = currentProject?.storyScene;
    if (!scene) {
      setFeedback({
        kind: 'error',
        text: 'No active Story animation found in this project yet. Open the Story tab to create or edit your animation first.',
      });
      return;
    }
    setBusy('story-anim-save');
    setFeedback(null);
    try {
      const label = storyAnimName.trim() || `${currentProject?.name ?? 'Story'} Animation`;
      const payload = {
        version: 1,
        kind: 'maker-story-animation' as const,
        name: label,
        projectName: currentProject?.name,
        exportedAt: new Date().toISOString(),
        storyScene: scene,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const filename = `${slugifyName(label, 'story-animation')}.story.json`;
      const outcome = await saveBlobToDesktop(blob, filename, {
        description: 'Maker Story Animation (.story.json)',
        accept: { 'application/json': ['.json'] },
      });
      if (outcome !== 'cancelled') {
        setFeedback({
          kind: 'ok',
          text: `Saved current animation "${filename}" to Desktop.`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save current animation.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadStoryAnimation = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('story-anim-load');
    setFeedback(null);
    try {
      const text = await readMakerFileAsText(file);
      const parsed = JSON.parse(text) as unknown;
      let incomingScene: StorySceneState | null = null;
      let label = file.name.replace(/\.story\.json$/i, '').replace(/\.json$/i, '');
      if (parsed && typeof parsed === 'object') {
        const obj = parsed as {
          kind?: unknown;
          name?: unknown;
          storyScene?: unknown;
          items?: unknown;
          duration?: unknown;
        };
        if (
          obj.storyScene &&
          typeof obj.storyScene === 'object' &&
          Array.isArray((obj.storyScene as StorySceneState).items)
        ) {
          incomingScene = obj.storyScene as StorySceneState;
          if (typeof obj.name === 'string' && obj.name.trim()) label = obj.name.trim();
        } else if (Array.isArray(obj.items) && typeof obj.duration === 'number') {
          incomingScene = parsed as StorySceneState;
        }
      }
      if (!incomingScene) {
        throw new Error('That file does not contain a valid Story animation (.story.json).');
      }
      store.updateProject(`load story animation "${label}"`, (proj) => ({
        ...proj,
        storyScene: incomingScene,
      }));
      setStoryAnimName(label);
      setFeedback({
        kind: 'ok',
        text: `Loaded Story animation "${label}" (${incomingScene.items.length} item${
          incomingScene.items.length === 1 ? '' : 's'
        }, ${incomingScene.duration.toFixed(1)}s).`,
        actionLabel: 'Open Story',
        onAction: () => {
          onClose();
          store.setSelectedTab('story');
        },
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not load that Story animation file.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveAnimationPack = async (overridePresets?: CustomMotionPreset[], overrideLabel?: string) => {
    setBusy('anim-save');
    setFeedback(null);
    try {
      let presetsToSave: CustomMotionPreset[] = [];
      let sequencesToSave: MotionSequencePreset[] = [];
      let packLabel = overrideLabel || animPackName.trim() || 'Maker Animations';

      if (overridePresets) {
        presetsToSave = overridePresets;
      } else if (animSaveSource === 'all') {
        presetsToSave = allAvailableMotions;
        sequencesToSave = currentProject?.motionSequences ?? [];
      } else if (animSaveSource === 'character') {
        presetsToSave = selectedCharMotions;
        packLabel = animPackName.trim() || `${animChar?.name ?? 'Character'} Animations`;
      } else {
        const single = allAvailableMotions.find((p) => p.id === selectedSingleMotionId);
        if (single) {
          presetsToSave = [single];
          packLabel = single.name;
        }
      }

      if (presetsToSave.length === 0 && sequencesToSave.length === 0) {
        throw new Error('No custom animations found for that selection yet. Create or record a clip in Motion Maker first.');
      }

      const payload: MotionPackExport = {
        version: 1,
        packName: packLabel,
        exportedAt: new Date().toISOString(),
        presets: presetsToSave,
        ...(sequencesToSave.length > 0 ? { sequences: sequencesToSave } : {}),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const filename = `${slugifyName(packLabel, 'animations')}.motions.json`;
      const outcome = await saveBlobToDesktop(blob, filename, {
        description: 'Maker Animation Pack (.motions.json)',
        accept: { 'application/json': ['.json'] },
      });
      if (outcome !== 'cancelled') {
        setFeedback({
          kind: 'ok',
          text: `Saved ${filename} (${presetsToSave.length} clip${presetsToSave.length === 1 ? '' : 's'}${
            sequencesToSave.length > 0
              ? `, ${sequencesToSave.length} sequence${sequencesToSave.length === 1 ? '' : 's'}`
              : ''
          }) to Desktop.`,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save animation pack.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadAnimationPack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('anim-load');
    setFeedback(null);
    try {
      const text = await readMakerFileAsText(file);
      const { presets, sequences } = parseMotionPackJson(text);
      if (presets.length === 0 && sequences.length === 0) {
        throw new Error('No valid animation clips or sequences found inside that JSON file.');
      }
      const assignScope: MotionAssignmentScope | 'none' =
        animLoadTarget === 'library'
          ? 'none'
          : animLoadTarget === 'allCharacters'
          ? 'allCharacters'
          : animChar
          ? 'customAsset'
          : 'none';

      store.importMotionPresetsBulk(presets, sequences, {
        scope: assignScope,
        customAssetMeta: assignScope === 'customAsset' ? animChar ?? undefined : undefined,
      });

      const destLabel =
        assignScope === 'customAsset' && animChar
          ? `assigned to ${animChar.name}`
          : assignScope === 'allCharacters'
          ? 'assigned to all characters'
          : 'added to Project Motion Library';

      setFeedback({
        kind: 'ok',
        text: `Loaded ${presets.length} animation${presets.length === 1 ? '' : 's'}${
          sequences.length > 0 ? ` and ${sequences.length} sequence${sequences.length === 1 ? '' : 's'}` : ''
        } (${destLabel}).`,
        actionLabel: 'Open Motion Maker',
        onAction: () => {
          onClose();
          store.openMotionStudio(animChar?.id, 'pose');
        },
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not load that animation file.',
      });
    } finally {
      setBusy(null);
    }
  };

  // =========================================================================
  // FULL PROJECT HANDLERS
  // =========================================================================
  const handleExportFullZip = async () => {
    if (!currentProject) return;
    setBusy('proj-zip');
    setFeedback(null);
    try {
      const result = await store.exportProjectZip(currentProject, {
        includeAssets: projectIncludeAssets,
        sharedBy: projectAuthor.trim() || undefined,
      });
      setFeedback({
        kind: 'ok',
        text: `Exported ${result.filename} (${formatBytes(result.zipBytes)}) with ${result.assetCount} 3D model${result.assetCount === 1 ? '' : 's'}, ${result.textureCount} texture${result.textureCount === 1 ? '' : 's'} & all levels.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to export project ZIP.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleExportMakerBackup = async () => {
    if (!currentProject) return;
    setBusy('proj-maker');
    setFeedback(null);
    try {
      const result = await store.exportCompressedMakerFile(currentProject, {
        includeAssets: projectIncludeAssets,
        sharedBy: projectAuthor.trim() || undefined,
      });
      setFeedback({
        kind: 'ok',
        text: `Exported compressed backup ${result.filename} (${formatBytes(result.compressedBytes)}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to export .maker backup.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveFullProjectSnapshot = async () => {
    if (!currentProject) return;
    setBusy('proj-snap');
    setFeedback(null);
    try {
      const saved = await store.saveDesignPreset({
        name: projectSnapshotName.trim() || `${currentProject.name} Backup`,
        scope: 'fullGame',
        includeAssets: projectIncludeAssets,
      });
      if (!saved) throw new Error('Could not save full project snapshot.');
      setFeedback({
        kind: 'ok',
        text: `Saved local restore point "${saved.name}" (${currentProject.levels.length} level${currentProject.levels.length === 1 ? '' : 's'}).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save snapshot.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadProjectFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('proj-load');
    setFeedback(null);
    try {
      const res = await store.importProjectFile(file);
      if (!res.ok) {
        throw new Error(res.error ?? 'Could not load that project file.');
      }
      setFeedback({
        kind: 'ok',
        text: `Loaded project from ${file.name} with all levels, characters, face rigs & assets restored.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load project file.',
      });
    } finally {
      setBusy(null);
    }
  };

  // =========================================================================
  // 3D PROPS HANDLERS
  // =========================================================================
  const handleSavePropAsset = async (format: 'zip' | 'glb') => {
    if (!selectedProp) return;
    setBusy(`prop-${format}`);
    setFeedback(null);
    try {
      const buffer = await getAssetBlob(selectedProp.id);
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('Could not find the 3D binary for that asset in storage.');
      }
      if (format === 'zip') {
        const archive = await buildCharacterArchive(selectedProp, buffer, propFilename);
        const assetZipName = `${slugifyName(propFilename || selectedProp.name, 'asset')}.asset.zip`;
        const outcome = await saveBlobToDesktop(archive.blob, assetZipName, {
          description: 'Maker 3D Asset Package (.asset.zip)',
          accept: { 'application/zip': ['.zip'] },
        });
        if (outcome !== 'cancelled') {
          setFeedback({
            kind: 'ok',
            text: `Saved ${assetZipName} (${formatBytes(archive.zipBytes)}) with model, recipe & interaction data.`,
          });
        }
      } else {
        const blob = new Blob([buffer], { type: 'model/gltf-binary' });
        const glbName = characterToGlbFilename(propFilename || selectedProp.name);
        const outcome = await saveBlobToDesktop(blob, glbName, {
          description: '3D GLB Model (.glb)',
          accept: { 'model/gltf-binary': ['.glb'] },
        });
        if (outcome !== 'cancelled') {
          setFeedback({
            kind: 'ok',
            text: `Saved raw 3D model ${glbName} (${formatBytes(blob.size)}).`,
          });
        }
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to save 3D asset.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleLoadPropFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('prop-load');
    setFeedback(null);
    try {
      let imported: CustomAssetMeta;
      if (/\.zip$/i.test(file.name)) {
        imported = await store.importSavedCharacterZip(file);
      } else {
        imported = await store.uploadCustomGlb(file, propImportCat);
      }
      setSelectedPropId(imported.id);
      setPropFilename(imported.name);
      setFeedback({
        kind: 'ok',
        text: `Loaded "${imported.name}" into your 3D Asset Vault (${imported.category}).`,
        actionLabel: 'Open 3D Asset Vault',
        onAction: () => {
          onClose();
          store.setShowingAssetVault(true);
        },
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load 3D asset file.',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${
          category === 'animation' && animSubView === 'chart' ? 'max-w-6xl h-[88dvh]' : 'max-w-3xl max-h-[90dvh]'
        } rounded-2xl bg-white dark:bg-[#171A23] border border-slate-200/80 dark:border-white/[0.1] shadow-2xl overflow-hidden flex flex-col transition-[max-width] duration-150`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <header className="px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#20B46A]/15 text-[#20B46A] flex items-center justify-center shrink-0">
              <HardDrive size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">Load &amp; Save</h2>
              <p className="text-[11px] text-slate-500 dark:text-[#949BB0] truncate">
                Pick what to save or load — contextual options appear below
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Load and Save panel"
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-500"
          >
            <X size={16} />
          </button>
        </header>

        {/* Contextual Category Menu */}
        <div className="px-5 py-3 bg-slate-50 dark:bg-[#12151E] border-b border-slate-200/80 dark:border-white/[0.08] shrink-0">
          <div
            role="tablist"
            aria-label="What to Save or Load"
            className="grid grid-cols-2 sm:grid-cols-5 gap-2"
          >
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              const Icon = tab.Icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => clearFeedbackAndSwitch(tab.id)}
                  className={`flex flex-col items-start gap-1 p-2.5 rounded-xl border text-left transition-all ${
                    active
                      ? 'bg-white dark:bg-[#1E2332] border-slate-300 dark:border-white/25 shadow-sm ring-2'
                      : 'bg-white/60 dark:bg-[#171A23]/60 border-slate-200/80 dark:border-white/[0.06] hover:bg-white dark:hover:bg-[#1C202D]'
                  }`}
                  style={
                    active
                      ? ({
                          borderColor: tab.accent,
                          boxShadow: `0 0 0 1px ${tab.accent}`,
                        } as React.CSSProperties)
                      : undefined
                  }
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${tab.accent}20`,
                        color: tab.accent,
                      }}
                    >
                      <Icon size={13} />
                    </span>
                    <span className="text-xs font-extrabold leading-tight">{tab.label}</span>
                  </div>
                  <span className="text-[10px] leading-snug text-slate-500 dark:text-[#949BB0] line-clamp-2">
                    {tab.blurb}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Contextual Workspace Body */}
        <div className="p-5 overflow-y-auto maker-scroll space-y-4 flex-1">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
                feedback.kind === 'ok'
                  ? 'bg-[#20B46A]/12 border-[#20B46A]/30 text-[#20B46A]'
                  : 'bg-[#F2545B]/12 border-[#F2545B]/30 text-[#F2545B]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{feedback.text}</span>
              </div>
              {feedback.actionLabel && feedback.onAction && (
                <button
                  type="button"
                  onClick={feedback.onAction}
                  className="px-2.5 py-1 rounded-lg bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[11px] font-extrabold shrink-0"
                >
                  {feedback.actionLabel}
                </button>
              )}
            </div>
          )}

          {/* ===================== 1. CHARACTER ===================== */}
          {category === 'character' && (
            <div className="space-y-4">
              {/* Save Character Section */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Save size={15} className="text-[#20B46A]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Save Character
                    </h3>
                  </div>
                  {customAssets.length > characterAssets.length && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-[#949BB0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showAllCharAssets}
                        onChange={(e) => setShowAllCharAssets(e.target.checked)}
                        className="accent-[#20B46A] w-3.5 h-3.5"
                      />
                      <span>Include all 3D models ({customAssets.length})</span>
                    </label>
                  )}
                </div>

                {visibleCharAssets.length === 0 ? (
                  <div className="rounded-xl bg-white dark:bg-[#171A23] border border-slate-200/70 dark:border-white/[0.06] p-4 text-center space-y-2">
                    <div className="text-xs font-bold">No 3D characters in your vault yet</div>
                    <p className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                      Load a saved `.character.zip` or `.glb` below, or build one in Character Maker.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                          Character to Save
                        </label>
                        <select
                          value={selectedChar?.id ?? ''}
                          onChange={(e) => setSelectedCharId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                        >
                          {visibleCharAssets.map((asset) => {
                            const isHero = currentProject?.heroCustomAssetId === asset.id;
                            const isEditing = store.motionAssetId === asset.id;
                            return (
                              <option key={asset.id} value={asset.id}>
                                {asset.name}
                                {isEditing ? ' (Active in Motion Maker)' : isHero ? ' (Hero)' : ''} —{' '}
                                {asset.boneNames?.length ?? 0} bones
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                          File Name
                        </label>
                        <input
                          type="text"
                          value={charFilename}
                          onChange={(e) => setCharFilename(e.target.value)}
                          placeholder="my-character"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                        />
                      </div>
                    </div>

                    {selectedChar && (
                      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white dark:bg-[#1A1F2B] border border-slate-200/70 dark:border-white/[0.06]">
                        {selectedChar.thumbnailDataUrl ? (
                          <img
                            src={selectedChar.thumbnailDataUrl}
                            alt={selectedChar.name}
                            className="size-12 rounded-lg object-cover bg-slate-200 dark:bg-[#12151D] shrink-0"
                          />
                        ) : (
                          <div className="size-12 rounded-lg bg-[#20B46A]/15 text-[#20B46A] flex items-center justify-center shrink-0">
                            <UserCheck size={18} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-xs font-extrabold truncate">{selectedChar.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                            {selectedChar.boneNames?.length ?? 0} bones ·{' '}
                            {selectedChar.animationClips.length} embedded clip
                            {selectedChar.animationClips.length === 1 ? '' : 's'} ·{' '}
                            {(selectedChar.customAnimations ?? []).length} custom motion
                            {(selectedChar.customAnimations ?? []).length === 1 ? '' : 's'}
                            {(() => {
                              const enriched = enrichCustomAssetVoiceMeta(selectedChar);
                              const vCount = enriched.rigSettings?.visemeLibrary?.length ?? 0;
                              const mCount = enriched.rigSettings?.voiceMoodPresets?.length ?? 0;
                              if (!vCount && !mCount) return '';
                              return ` · ${vCount} visemes · ${mCount} expressions`;
                            })()}
                          </div>
                          {selectedChar.rigSettings?.proceduralFaceRig?.enabled && (
                            <div className="text-[11px] font-semibold text-[#20B46A]">
                              Includes eyeballs, eyelids, eye socket fill, teeth/fangs, tongue,
                              expression pins, visemes &amp; saved closed mouth (requires .character.zip)
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {selectedChar?.rigSettings?.proceduralFaceRig?.showEyeballs === false && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/30 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        <span>Eyeballs are currently hidden from socket editing.</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (!selectedChar.rigSettings?.proceduralFaceRig) return;
                            void store.updateCustomAssetMeta({
                              ...selectedChar,
                              rigSettings: {
                                ...selectedChar.rigSettings,
                                proceduralFaceRig: {
                                  ...selectedChar.rigSettings.proceduralFaceRig,
                                  showEyeballs: true,
                                },
                              },
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold"
                        >
                          Unhide Eyeballs Before Saving
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={!selectedChar || busy !== null}
                        onClick={() => void handleSaveCharacterZip()}
                        className="flex flex-col items-start gap-1 p-3 rounded-xl bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-left disabled:opacity-50"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold">
                          <FileArchive size={14} />
                          <span>
                            {busy === 'char-zip'
                              ? 'Packing Character…'
                              : 'Save Complete Character (.character.zip)'}
                          </span>
                        </div>
                        <span className="text-[11px] text-white/85">
                          Desktop file — keeps 3D model + all facial setup, eyes, teeth &amp; rig
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!selectedChar || busy !== null}
                        onClick={() => void handleSaveCharacterGlb()}
                        className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left disabled:opacity-50"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold">
                          <Download size={14} className="text-[#38BDF8]" />
                          <span>
                            {busy === 'char-glb' ? 'Saving GLB…' : 'Save Raw 3D Model (.glb)'}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                          Raw GLB mesh only (Blender/Tripo) — does NOT keep Maker eyes, teeth, tongue, pins or visemes
                        </span>
                      </button>
                    </div>

                    {repoDefaultStatus?.writable !== false && (
                      <div className="pt-1 space-y-2">
                        <button
                          type="button"
                          disabled={!selectedChar || busy !== null}
                          onClick={() => void handleSaveCharacterAsRepoDefault()}
                          className="w-full flex flex-col items-start gap-1 p-3 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-left disabled:opacity-50 transition-colors"
                        >
                          <div className="flex items-center gap-1.5 text-xs font-extrabold">
                            <Star size={14} />
                            <span>
                              {busy === 'char-repo-default'
                                ? 'Saving Directly Into Project…'
                                : `Save "${selectedChar?.name ?? 'Character'}" as Permanent App Default (For GitHub)`}
                            </span>
                          </div>
                          <span className="text-[11px] text-white/85">
                            One-click save straight into the project folder — no manual file copying needed. Once saved, sync to GitHub and this character opens automatically in Story mode everywhere.
                          </span>
                        </button>

                        {repoDefaultStatus?.exists && repoDefaultStatus.filename && (
                          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#20B46A]/10 border border-[#20B46A]/30 text-[11px] font-semibold text-[#15804A] dark:text-[#4ADE80]">
                            <CheckCircle2 size={14} className="shrink-0" />
                            <span className="truncate">
                              Currently bundled in project: {repoDefaultStatus.filename} (
                              {formatBytes(repoDefaultStatus.bytes)}) — ready to sync to GitHub
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Load Character Section */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderOpen size={15} className="text-[#F59E0B]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Load Character
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-[#A3ACBF] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={replaceMatchingChar}
                        onChange={(e) => setReplaceMatchingChar(e.target.checked)}
                        className="accent-[#20B46A] w-3.5 h-3.5"
                      />
                      <span>Update matching character in project</span>
                    </label>
                    {currentProject && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-[#A3ACBF] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={assignLoadedCharAsHero}
                          onChange={(e) => setAssignLoadedCharAsHero(e.target.checked)}
                          className="accent-[#20B46A] w-3.5 h-3.5"
                        />
                        <span>Set as Active Hero on load</span>
                      </label>
                    )}
                  </div>
                </div>

                <input
                  ref={charLoadInputRef}
                  type="file"
                  accept=".zip,.glb,.gltf"
                  onChange={(e) => void handleLoadCharacterFile(e)}
                  className="hidden"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => charLoadInputRef.current?.click()}
                    className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left disabled:opacity-50"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Upload size={14} className="text-[#F59E0B]" />
                      <span>
                        {busy === 'char-load'
                          ? 'Loading Character…'
                          : 'Load from Desktop (.character.zip / .glb)'}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                      Restores full character package with eyes, teeth &amp; rig, or imports a new GLB
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      store.setShowingAssetVault(true);
                    }}
                    className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Box size={14} className="text-[#7C5CFF]" />
                      <span>Browse 3D Asset Vault ({characterAssets.length})</span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                      Pick from characters already saved in your local browser vault
                    </span>
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* ===================== 2. WORLD BUILD ===================== */}
          {category === 'world' && (
            <div className="space-y-4">
              {/* Save World Section */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Save size={15} className="text-[#F59E0B]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Save World Build
                    </h3>
                  </div>
                  {currentLevel && (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-[#949BB0]">
                      Active: {currentLevel.name} · {currentLevel.entities.length} objects
                    </span>
                  )}
                </div>

                {/* World Sub-Scope Selector */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {WORLD_SCOPES.map((sc) => {
                    const Icon = sc.Icon;
                    const active = worldScope === sc.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => handleSelectWorldScope(sc.id)}
                        className={`p-2.5 rounded-xl border text-left transition-colors ${
                          active
                            ? 'bg-[#F59E0B]/15 border-[#F59E0B] text-slate-900 dark:text-white'
                            : 'bg-white dark:bg-[#1A1F2B] border-slate-200/80 dark:border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold">
                          <Icon size={13} />
                          <span>{sc.label}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-[#949BB0] mt-0.5">
                          {sc.blurb}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={worldSaveName}
                    onChange={(e) => setWorldSaveName(e.target.value)}
                    placeholder="World build name…"
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                  />
                  <input
                    type="text"
                    value={worldSaveNotes}
                    onChange={(e) => setWorldSaveNotes(e.target.value)}
                    placeholder="Optional notes (e.g. 'golden forest before castle')"
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-[#A3ACBF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={worldIncludeAssets}
                    onChange={(e) => setWorldIncludeAssets(e.target.checked)}
                    className="accent-[#F59E0B] w-3.5 h-3.5"
                  />
                  <span>Bundle custom 3D models &amp; textures placed in this world</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={!currentProject || busy !== null}
                    onClick={() => void handleSaveWorld(true)}
                    className="flex flex-col items-start gap-1 p-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-white text-left disabled:opacity-50"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Download size={14} />
                      <span>
                        {busy === 'world-desktop'
                          ? 'Saving to Desktop…'
                          : 'Save World Build to Desktop'}
                      </span>
                    </div>
                    <span className="text-[11px] text-white/85">
                      Saves to local library + exports `.savepresets.json` file to Desktop
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!currentProject || busy !== null}
                    onClick={() => void handleSaveWorld(false)}
                    className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left disabled:opacity-50"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Save size={14} className="text-[#20B46A]" />
                      <span>
                        {busy === 'world-local' ? 'Saving…' : 'Save Quick Snapshot (In-App)'}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                      Instant local restore point you can reload with one click below
                    </span>
                  </button>
                </div>
              </section>

              {/* Load World Section */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderOpen size={15} className="text-[#20B46A]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Load World Build
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      ref={worldLoadInputRef}
                      type="file"
                      accept=".json,.savepresets.json"
                      onChange={(e) => void handleLoadWorldFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => worldLoadInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-bold"
                    >
                      <Upload size={13} className="text-[#F59E0B]" />
                      <span>Load from Desktop (.json)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        store.setShowingPresets(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-[11px] font-bold"
                    >
                      <Layers size={12} />
                      <span>Full Presets Manager</span>
                    </button>
                  </div>
                </div>

                {worldPresets.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                    No saved world, tree, or atmosphere snapshots yet. Save one above or load a `.savepresets.json` file from Desktop.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto maker-scroll pr-1">
                    {worldPresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1A1F2B] border border-slate-200/70 dark:border-white/[0.06]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-extrabold truncate">{preset.name}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-[10px] font-bold text-slate-500 dark:text-[#949BB0]">
                              {preset.scope === 'worldLevel'
                                ? 'Level'
                                : preset.scope === 'treeStudio'
                                ? 'Trees'
                                : 'Atmosphere'}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-[#949BB0]">
                            Saved {formatRelativeTime(preset.updatedAt)}
                            {preset.notes ? ` · ${preset.notes}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleApplyPreset(preset)}
                            className="px-2.5 py-1 rounded-lg bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[11px] font-bold disabled:opacity-50"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            title="Save this snapshot to Desktop"
                            onClick={() => void handleDownloadSinglePreset(preset)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#242A3A] hover:bg-slate-200 dark:hover:bg-[#2E354A]"
                          >
                            <Download size={12} />
                          </button>
                          <button
                            type="button"
                            title="Overwrite with current world"
                            onClick={() =>
                              void store.saveDesignPreset({
                                name: preset.name,
                                notes: preset.notes,
                                scope: preset.scope,
                                includeAssets: worldIncludeAssets,
                                overwriteId: preset.id,
                              })
                            }
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#242A3A] hover:bg-slate-200 dark:hover:bg-[#2E354A]"
                          >
                            <RefreshCw size={12} />
                          </button>
                          <button
                            type="button"
                            title="Delete snapshot"
                            onClick={() => void store.deleteDesignPreset(preset.id)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#242A3A] hover:bg-[#F2545B]/20 text-slate-500 hover:text-[#F2545B]"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ===================== 3. ANIMATION ===================== */}
          {category === 'animation' && (
            <div className={animSubView === 'chart' ? 'flex flex-col h-full min-h-0 space-y-4' : 'space-y-4'}>
              {/* Clean Sub-View Switch: Story & Packs | Core Motion Chart */}
              <div className="flex items-center justify-between gap-3 shrink-0">
                <div
                  role="tablist"
                  aria-label="Animation library view"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-[#12151E] border border-slate-200/80 dark:border-white/[0.06]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={animSubView === 'packs'}
                    onClick={() => setAnimSubView('packs')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      animSubView === 'packs'
                        ? 'bg-white dark:bg-[#232838] text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Story &amp; Packs
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={animSubView === 'chart'}
                    onClick={() => setAnimSubView('chart')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      animSubView === 'chart'
                        ? 'bg-white dark:bg-[#232838] text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    Core Motion Chart
                  </button>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                  {animSubView === 'chart'
                    ? 'Bind Mixamo, ActorCore, or GLB clips directly to the AI Board Builder'
                    : 'Save or load full story scenes and reusable motion packs'}
                </span>
              </div>

              {animSubView === 'chart' ? (
                <div className="flex-1 min-h-0">
                  <CoreMotionChartLoader store={store} onCloseHost={onClose} />
                </div>
              ) : (
              <>
              {/* Save Current Story Animation Section */}
              <section className="rounded-xl border border-[#20B46A]/35 bg-[#20B46A]/[0.06] dark:bg-[#101C18] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Clapperboard size={15} className="text-[#20B46A]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Save Current Animation
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-[#9FD6B9]">
                    {storySummary
                      ? `${storySummary.characters} char${storySummary.characters === 1 ? '' : 's'} · ${
                          storySummary.cameras
                        } cam${storySummary.cameras === 1 ? '' : 's'} · ${storySummary.duration.toFixed(1)}s`
                      : 'No active story animation yet'}
                  </span>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                    Animation Name
                  </label>
                  <input
                    type="text"
                    value={storyAnimName}
                    onChange={(e) => setStoryAnimName(e.target.value)}
                    placeholder="my-story-animation"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                  />
                </div>

                <input
                  ref={storyAnimLoadInputRef}
                  type="file"
                  accept=".json,.story.json"
                  onChange={(e) => void handleLoadStoryAnimation(e)}
                  className="hidden"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busy !== null || !storySummary}
                    onClick={() => void handleSaveCurrentStoryAnimation()}
                    className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-[#20B46A] hover:bg-[#1B9E5C] text-white text-xs font-extrabold disabled:opacity-50"
                  >
                    <Download size={14} />
                    <span>
                      {busy === 'story-anim-save'
                        ? 'Saving Animation…'
                        : 'Save Current Animation to Desktop'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => storyAnimLoadInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-xs font-extrabold disabled:opacity-50"
                  >
                    <Upload size={14} className="text-[#20B46A]" />
                    <span>
                      {busy === 'story-anim-load'
                        ? 'Loading Animation…'
                        : 'Load Story Animation (.story.json)'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Save Animation Section */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Save size={15} className="text-[#7C5CFF]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Save Motion Library Packs
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-[#949BB0]">
                    {allAvailableMotions.length} clip{allAvailableMotions.length === 1 ? '' : 's'} ·{' '}
                    {(currentProject?.motionSequences ?? []).length} sequence
                    {(currentProject?.motionSequences ?? []).length === 1 ? '' : 's'}
                  </span>
                </div>

                {/* What to Save */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      [
                        'all',
                        'Full Animation Library',
                        `${allAvailableMotions.length} clips + ${(currentProject?.motionSequences ?? []).length} chains`,
                      ],
                      [
                        'character',
                        'Selected Character Only',
                        `${selectedCharMotions.length} custom clip${selectedCharMotions.length === 1 ? '' : 's'}`,
                      ],
                      [
                        'single',
                        'Single Animation Clip',
                        'Export one clip to reuse anywhere',
                      ],
                    ] as const
                  ).map(([id, title, sub]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setAnimSaveSource(id)}
                      className={`p-2.5 rounded-xl border text-left transition-colors ${
                        animSaveSource === id
                          ? 'bg-[#7C5CFF]/15 border-[#7C5CFF]'
                          : 'bg-white dark:bg-[#1A1F2B] border-slate-200/80 dark:border-white/[0.08]'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{title}</div>
                      <div className="text-[10px] text-slate-500 dark:text-[#949BB0] mt-0.5">
                        {sub}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {animSaveSource === 'character' && characterAssets.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                        Source Character
                      </label>
                      <select
                        value={animChar?.id ?? ''}
                        onChange={(e) => setAnimCharId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                      >
                        {characterAssets.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({(c.customAnimations ?? []).length} clips)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {animSaveSource === 'single' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                        Choose Clip
                      </label>
                      <select
                        value={selectedSingleMotionId}
                        onChange={(e) => setSelectedSingleMotionId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                      >
                        {allAvailableMotions.length === 0 ? (
                          <option value="">No custom clips saved yet</option>
                        ) : (
                          allAvailableMotions.map((clip) => (
                            <option key={clip.id} value={clip.id}>
                              {clip.name} ({clip.slot})
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                      Animation Pack Name
                    </label>
                    <input
                      type="text"
                      value={animPackName}
                      onChange={(e) => setAnimPackName(e.target.value)}
                      placeholder="my-animations"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy !== null || allAvailableMotions.length === 0}
                  onClick={() => void handleSaveAnimationPack()}
                  className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-extrabold disabled:opacity-50"
                >
                  <Download size={14} />
                  <span>
                    {busy === 'anim-save'
                      ? 'Saving Animation Pack…'
                      : 'Save Animation Pack to Desktop (.motions.json)'}
                  </span>
                </button>
              </section>

              {/* Load Animation Section */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FolderOpen size={15} className="text-[#20B46A]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider">
                    Load Animations from Desktop
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                      Where to Load Animations To
                    </label>
                    <select
                      value={animLoadTarget}
                      onChange={(e) =>
                        setAnimLoadTarget(
                          e.target.value as 'library' | 'character' | 'allCharacters'
                        )
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                    >
                      <option value="character">Selected Character + Motion Library</option>
                      <option value="allCharacters">All Characters + Motion Library</option>
                      <option value="library">Project Motion Library Only</option>
                    </select>
                  </div>

                  {animLoadTarget === 'character' && characterAssets.length > 0 && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                        Target Character
                      </label>
                      <select
                        value={animChar?.id ?? ''}
                        onChange={(e) => setAnimCharId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                      >
                        {characterAssets.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <input
                  ref={animLoadInputRef}
                  type="file"
                  accept=".json,.motions.json"
                  onChange={(e) => void handleLoadAnimationPack(e)}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => animLoadInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-xs font-extrabold disabled:opacity-50"
                >
                  <Upload size={14} className="text-[#7C5CFF]" />
                  <span>
                    {busy === 'anim-load'
                      ? 'Loading Animations…'
                      : 'Choose Animation Pack from Desktop (.motions.json)'}
                  </span>
                </button>
              </section>
              </>
              )}
            </div>
          )}

          {/* ===================== 4. FULL PROJECT ===================== */}
          {category === 'project' && (
            <div className="space-y-4">
              {/* Save Full Project */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Save size={15} className="text-[#38BDF8]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Save Full Project
                    </h3>
                  </div>
                  {currentProject && (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-[#949BB0]">
                      {currentProject.name} · {currentProject.levels.length} level
                      {currentProject.levels.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                      Creator / Author Tag (optional)
                    </label>
                    <input
                      type="text"
                      value={projectAuthor}
                      onChange={(e) => setProjectAuthor(e.target.value)}
                      placeholder="Your name"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                      Local Restore Point Name
                    </label>
                    <input
                      type="text"
                      value={projectSnapshotName}
                      onChange={(e) => setProjectSnapshotName(e.target.value)}
                      placeholder="My Adventure Backup"
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-[#A3ACBF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={projectIncludeAssets}
                    onChange={(e) => setProjectIncludeAssets(e.target.checked)}
                    className="accent-[#38BDF8] w-3.5 h-3.5"
                  />
                  <span>
                    Include all custom 3D models, face rigs, textures, voice-overs &amp; audio clips
                  </span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    disabled={!currentProject || busy !== null}
                    onClick={() => void handleExportFullZip()}
                    className="flex flex-col items-start gap-1 p-3 rounded-xl bg-[#38BDF8] hover:bg-[#0EA5E9] text-slate-950 text-left disabled:opacity-50"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <FileArchive size={14} />
                      <span>
                        {busy === 'proj-zip' ? 'Packing ZIP…' : 'Save Adventure ZIP'}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-900/80">
                      {currentProject ? projectToZipFilename(currentProject.name) : '.zip'} — full portable backup
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!currentProject || busy !== null}
                    onClick={() => void handleExportMakerBackup()}
                    className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left disabled:opacity-50"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Download size={14} className="text-[#7C5CFF]" />
                      <span>
                        {busy === 'proj-maker' ? 'Compressing…' : 'Save .maker File'}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-[#949BB0]">
                      Single compressed backup file for Desktop
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!currentProject || busy !== null}
                    onClick={() => void handleSaveFullProjectSnapshot()}
                    className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left disabled:opacity-50"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Save size={14} className="text-[#20B46A]" />
                      <span>
                        {busy === 'proj-snap' ? 'Saving…' : 'Save In-App Restore'}
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-[#949BB0]">
                      Instant local restore point below
                    </span>
                  </button>
                </div>
              </section>

              {/* Load Full Project */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderOpen size={15} className="text-[#20B46A]" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider">
                      Load Full Project
                    </h3>
                  </div>
                  <input
                    ref={projectLoadInputRef}
                    type="file"
                    accept=".zip,.maker,.json"
                    onChange={(e) => void handleLoadProjectFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => projectLoadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[11px] font-extrabold disabled:opacity-50"
                  >
                    <Upload size={13} />
                    <span>
                      {busy === 'proj-load'
                        ? 'Loading Project…'
                        : 'Load from Desktop (.zip / .maker / .json)'}
                    </span>
                  </button>
                </div>

                {fullGamePresets.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                    No local full-game restore points yet. Click "Save In-App Restore" above or load any `.zip` / `.maker` file from Desktop.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto maker-scroll pr-1">
                    {fullGamePresets.map((preset) => (
                      <div
                        key={preset.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1A1F2B] border border-slate-200/70 dark:border-white/[0.06]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold truncate">{preset.name}</div>
                          <div className="text-[10px] text-slate-500 dark:text-[#949BB0]">
                            Saved {formatRelativeTime(preset.updatedAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleApplyPreset(preset, 'replaceCurrent')}
                            className="px-2.5 py-1 rounded-lg bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[10px] font-bold"
                          >
                            Replace Current
                          </button>
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void handleApplyPreset(preset, 'asNewGame')}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#242A3A] hover:bg-slate-200 dark:hover:bg-[#2E354A] text-[10px] font-bold"
                          >
                            Load as New
                          </button>
                          <button
                            type="button"
                            title="Delete restore point"
                            onClick={() => void store.deleteDesignPreset(preset.id)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-[#242A3A] hover:bg-[#F2545B]/20 text-slate-500 hover:text-[#F2545B]"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ===================== 5. 3D PROPS & OBJECTS ===================== */}
          {category === 'props' && (
            <div className="space-y-4">
              {/* Save Prop */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Save size={15} className="text-[#EC4899]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider">
                    Save 3D Prop / Object / Building / Plant
                  </h3>
                </div>

                {propAssets.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                    No custom 3D props, buildings, plants, or trees saved in your vault yet. Create one in Object/Tree/Plant Maker or load one below.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                          Choose 3D Asset
                        </label>
                        <select
                          value={selectedProp?.id ?? ''}
                          onChange={(e) => setSelectedPropId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                        >
                          {propAssets.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name} ({a.category})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                          File Name
                        </label>
                        <input
                          type="text"
                          value={propFilename}
                          onChange={(e) => setPropFilename(e.target.value)}
                          placeholder="my-prop"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={!selectedProp || busy !== null}
                        onClick={() => void handleSavePropAsset('zip')}
                        className="flex flex-col items-start gap-1 p-3 rounded-xl bg-[#EC4899] hover:bg-[#DB2777] text-white text-left disabled:opacity-50"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold">
                          <FileArchive size={14} />
                          <span>
                            {busy === 'prop-zip'
                              ? 'Packing Asset…'
                              : 'Save Full Asset Package (.asset.zip)'}
                          </span>
                        </div>
                        <span className="text-[11px] text-white/85">
                          Includes GLB + Maker recipe, mechanisms &amp; interaction settings
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!selectedProp || busy !== null}
                        onClick={() => void handleSavePropAsset('glb')}
                        className="flex flex-col items-start gap-1 p-3 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left disabled:opacity-50"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-extrabold">
                          <Download size={14} className="text-[#38BDF8]" />
                          <span>
                            {busy === 'prop-glb' ? 'Saving GLB…' : 'Save Raw 3D Model (.glb)'}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                          Standalone mesh for external 3D tools
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </section>

              {/* Load Prop */}
              <section className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#12151E] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FolderOpen size={15} className="text-[#F59E0B]" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider">
                    Load 3D Prop / Model from Desktop
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-[#A3ACBF]">
                      Import Category (for raw .glb / .gltf)
                    </label>
                    <select
                      value={propImportCat}
                      onChange={(e) => setPropImportCat(e.target.value as AssetCategory)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold"
                    >
                      {PROP_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <input
                      ref={propLoadInputRef}
                      type="file"
                      accept=".glb,.gltf,.zip"
                      onChange={(e) => void handleLoadPropFile(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => propLoadInputRef.current?.click()}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1F2430] hover:bg-slate-100 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-xs font-extrabold disabled:opacity-50"
                    >
                      <Upload size={14} className="text-[#EC4899]" />
                      <span>
                        {busy === 'prop-load'
                          ? 'Loading Model…'
                          : 'Choose File (.asset.zip / .glb)'}
                      </span>
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <footer className="px-5 py-3 border-t border-slate-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0 bg-slate-50/70 dark:bg-[#12151E]">
          <div className="text-[11px] text-slate-500 dark:text-[#949BB0] flex items-center gap-2">
            <CloudSun size={13} className="text-[#38BDF8] shrink-0" />
            <span>Changes auto-save locally; use Desktop exports for portable backups.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 dark:bg-[#242A3A] hover:bg-slate-300 dark:hover:bg-[#2E354A] text-xs font-extrabold"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
};
