import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bird,
  Box,
  Bug,
  CloudRain,
  CloudSnow,
  Coffee,
  Droplets,
  Feather,
  Flame,
  Flower2,
  Footprints,
  Heart,
  Layers,
  Leaf,
  Lightbulb,
  Maximize2,
  MoonStar,
  Mountain,
  Music,
  Plus,
  Search,
  Sparkles,
  Star,
  Upload,
  User,
  Waves,
  Wind,
} from 'lucide-react';
import {
  STORY_FX_CATALOG,
  STORY_FX_CATEGORIES,
  type StoryFxCatalogItem,
  type StoryFxCategoryId,
} from '../../../data/storyFxCatalog';
import { CORE_MOTION_CATEGORIES } from '../../../data/coreMotionManifest';
import { buildNativeStoryAnimationLibrary } from '../../../data/motionLibrary';
import {
  convertClipToMotionPreset,
  parseMotionAssetFile,
  suggestSlotForMotionClip,
} from '../../../three/animation/mixamoMotionImporter';
import {
  getCachedMotionThumbnailSprite,
  requestMotionThumbnailSprite,
  THUMB_FRAME_COUNT,
  type MotionSpriteThumb,
} from '../../../three/animation/motionThumbnailBaker';
import { listStudioActors } from '../../../three/animation/universalMotionAdapter';
import type { MakerStore } from '../../../store/useMakerStore';
import type {
  AudioClipMeta,
  CoreMotionCategoryId,
  CustomMotionPreset,
  StoryAnimationFormatBadge,
  StorySceneItem,
} from '../../../types/maker';
import {
  classifyMotionPresetDeterministically,
  detectMotionOrigin,
  inferUnifiedCoreCategory,
  mapCoreCategoryToLegacyCategory,
} from '../../project/motionAiClassifier';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  buildQuickSceneObjectDefaults,
  resolveAnimationFormatBadge,
  STORY_BACKDROPS,
  type StoryAssetPreviewTarget,
  type StoryModifyContext,
} from '../storyHelpers';
import type { AssetCategoryTab } from './StoryLeftShared';

type AnimCreatorFilter = 'all' | 'native' | 'mixamo' | 'actorcore' | 'imported' | 'mixed';

function renderStoryFxIcon(iconKey: StoryFxCatalogItem['iconKey'], size = 24): React.ReactNode {
  switch (iconKey) {
    case 'firefly':
    case 'spore':
    case 'sparkle':
      return <Sparkles size={size} />;
    case 'butterfly':
    case 'dragonfly':
    case 'bee':
      return <Bug size={size} />;
    case 'bird':
    case 'flock':
      return <Bird size={size} />;
    case 'hawk':
      return <Feather size={size} />;
    case 'campfire':
    case 'hearth':
    case 'lantern':
      return <Flame size={size} />;
    case 'chimney':
    case 'mist':
    case 'breath':
    case 'stink':
      return <Wind size={size} />;
    case 'steam':
      return <Coffee size={size} />;
    case 'dandelion':
    case 'petal':
      return <Flower2 size={size} />;
    case 'leaf':
      return <Leaf size={size} />;
    case 'waterfall':
      return <Waves size={size} />;
    case 'splash':
      return <Droplets size={size} />;
    case 'dust':
      return <Footprints size={size} />;
    case 'rain':
      return <CloudRain size={size} />;
    case 'snow':
      return <CloudSnow size={size} />;
    case 'stars':
    case 'shootingStar':
      return <MoonStar size={size} />;
    case 'music':
      return <Music size={size} />;
    case 'zzz':
      return <MoonStar size={size} />;
    case 'heart':
      return <Heart size={size} />;
    case 'idea':
      return <Lightbulb size={size} />;
    default:
      return <Sparkles size={size} />;
  }
}

const CORE_CATEGORY_SHORT_LABELS: Record<CoreMotionCategoryId, string> =
  CORE_MOTION_CATEGORIES.reduce(
    (acc, item) => {
      acc[item.id] = item.shortLabel;
      return acc;
    },
    {} as Record<CoreMotionCategoryId, string>
  );

const StoryAssetAnimatedThumb: React.FC<{ preset: CustomMotionPreset }> = React.memo(
  ({ preset }) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const [visible, setVisible] = useState(false);
    const [hovered, setHovered] = useState(false);
    const [sprite, setSprite] = useState<MotionSpriteThumb | null>(() =>
      getCachedMotionThumbnailSprite(preset)
    );
    const [frameIdx, setFrameIdx] = useState(0);

    useEffectRef(hostRef, setVisible);

    React.useEffect(() => {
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

    React.useEffect(() => {
      if (!visible || !sprite) return;
      const totalFrames = sprite.frameCount || THUMB_FRAME_COUNT;
      const durMs = Math.max(600, Math.min(3200, (preset.duration || 1.2) * 1000));
      const intervalMs = Math.max(65, Math.round((durMs / totalFrames) * (hovered ? 0.85 : 1.15)));
      const t = window.setInterval(() => {
        setFrameIdx((prev) => (prev + 1) % totalFrames);
      }, intervalMs);
      return () => window.clearInterval(t);
    }, [visible, hovered, sprite, preset.duration]);

    const totalFrames = sprite?.frameCount || THUMB_FRAME_COUNT;
    const pctStep = totalFrames > 1 ? (frameIdx / (totalFrames - 1)) * 100 : 0;

    return (
      <div
        ref={hostRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className="w-full h-full bg-gradient-to-br from-[#102819] via-[#0B1E13] to-[#192F22] flex items-center justify-center"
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
          <div className="w-10 h-10 rounded-xl bg-[#1A3524] border border-[#3F6B4E] flex items-center justify-center text-[#F3C454]">
            <Activity size={19} />
          </div>
        )}
      </div>
    );
  }
);

StoryAssetAnimatedThumb.displayName = 'StoryAssetAnimatedThumb';

function useEffectRef(
  ref: React.RefObject<HTMLDivElement | null>,
  setVisible: (v: boolean) => void
) {
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => setVisible(Boolean(entries[0]?.isIntersecting)),
      { rootMargin: '80px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref, setVisible]);
}

export interface StoryLeftAssetsTabProps {
  store: MakerStore;
  audioClips: AudioClipMeta[];
  activeCharacter?: StorySceneItem | null;
  assetTab: AssetCategoryTab;
  onChangeAssetTab: (tab: AssetCategoryTab) => void;
  modifyContext: StoryModifyContext;
  importStatus: string | null;
  onImportFiles: (files: FileList | null, tieToSpeech?: boolean) => Promise<void>;
  onSelectAsset: (asset: StoryAssetPreviewTarget) => void;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget, position?: [number, number, number]) => void;
  onStartDragAsset: (asset: StoryAssetPreviewTarget) => void;
  isPickingMixSlotB?: boolean;
  onPickAnimForMixSlotB?: (
    preset: CustomMotionPreset,
    formatBadge: StoryAnimationFormatBadge,
    sourceAssetId?: string
  ) => void;
  onOpenFullVisualBrowser?: () => void;
}

export const StoryLeftAssetsTab: React.FC<StoryLeftAssetsTabProps> = ({
  store,
  audioClips,
  activeCharacter,
  assetTab,
  onChangeAssetTab,
  modifyContext,
  importStatus,
  onImportFiles,
  onSelectAsset,
  onAddAssetToScene,
  onStartDragAsset,
  isPickingMixSlotB = false,
  onPickAnimForMixSlotB,
  onOpenFullVisualBrowser,
}) => {
  const { currentProject, currentLevel, customAssets } = store;
  const [assetQuery, setAssetQuery] = useState('');
  const [animCategoryFilter, setAnimCategoryFilter] = useState<'all' | CoreMotionCategoryId>('all');
  const [animMoodFilter, setAnimMoodFilter] = useState<string>('all');
  const [animCreatorFilter, setAnimCreatorFilter] = useState<AnimCreatorFilter>('all');
  const [animStarredOnly, setAnimStarredOnly] = useState<boolean>(false);
  const [generalSourceFilter, setGeneralSourceFilter] = useState<'all' | 'native' | 'imported'>('all');
  const [fxSubFilter, setFxSubFilter] = useState<'all' | StoryFxCategoryId>('all');
  const [audioSubFilter, setAudioSubFilter] = useState<'all' | 'voice' | 'sfx' | 'ambience' | 'music'>('all');
  const [animImportStatus, setAnimImportStatus] = useState<string | null>(null);
  const [isImportingAnim, setIsImportingAnim] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const animImportInputRef = useRef<HTMLInputElement | null>(null);

  const studioActors = useMemo(
    () => listStudioActors(currentProject, currentLevel, customAssets),
    [currentProject, currentLevel, customAssets]
  );

  const characterAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      studioActors.map((actor) => ({
        kind: 'character',
        id: `char_${actor.id}`,
        name: actor.label,
        subtitle: actor.subtitle,
        actorTarget: actor.target,
        imported: actor.target.kind === 'customAsset',
      })),
    [studioActors]
  );

  const propAssets = useMemo<StoryAssetPreviewTarget[]>(() => {
    const customObjs: StoryAssetPreviewTarget[] = customAssets
      .filter((a) => a.category !== 'character')
      .map((a) => ({
        kind: 'object',
        id: `custom_obj_${a.id}`,
        name: a.name,
        subtitle: `Custom ${a.category}`,
        customAssetId: a.id,
        assetMeta: a,
        thumbnail: a.thumbnailDataUrl,
        imported:
          !a.objectRecipe &&
          !a.characterRecipe &&
          !a.treeRecipe &&
          !a.buildingBlock &&
          a.byteSize > 0,
      }));
    const builtinObjs: StoryAssetPreviewTarget[] = buildQuickSceneObjectDefaults().map((o) => ({
      kind: 'object',
      id: o.id,
      name: o.name,
      subtitle: o.subtitle,
      entityKind: o.entityKind,
      styleTint: o.styleTint,
    }));
    return [...customObjs, ...builtinObjs];
  }, [customAssets]);

  const nativeLibrary = useMemo(() => buildNativeStoryAnimationLibrary(), []);

  const animationAssets = useMemo<StoryAssetPreviewTarget[]>(() => {
    const seen = new Set<string>();
    const items: StoryAssetPreviewTarget[] = [];

    const pushPreset = (preset: CustomMotionPreset, sourceAssetId?: string) => {
      if (preset.isArchived) return;
      if (seen.has(preset.id)) return;
      seen.add(preset.id);
      const formatBadge = resolveAnimationFormatBadge(preset);
      const coreCat = inferUnifiedCoreCategory(preset);
      const legacyCat = preset.category ?? mapCoreCategoryToLegacyCategory(coreCat);
      const enrichedPreset: CustomMotionPreset =
        preset.coreCategory === coreCat && preset.category === legacyCat
          ? preset
          : { ...preset, coreCategory: coreCat, category: legacyCat };
      const imported = formatBadge !== 'NATIVE';
      const mood = enrichedPreset.aiMood && enrichedPreset.aiMood !== 'neutral'
        ? enrichedPreset.aiMood
        : null;
      items.push({
        kind: 'animation',
        id: `anim_${preset.id}`,
        name: preset.name,
        subtitle: `${preset.duration.toFixed(1)}s · ${CORE_CATEGORY_SHORT_LABELS[coreCat]}${
          mood ? ` · ${mood}` : ''
        } · ${formatBadge}`,
        preset: enrichedPreset,
        formatBadge,
        sourceAssetId,
        imported,
      });
    };

    // Active character animations first so customized character defaults are front and center
    const activeTarget = activeCharacter?.actorTarget;
    if (activeTarget?.kind === 'customAsset') {
      const charMeta = customAssets.find((a) => a.id === activeTarget.assetId);
      for (const p of charMeta?.customAnimations ?? []) {
        pushPreset(p, charMeta?.id);
      }
    }
    // Other custom character animations
    for (const asset of customAssets) {
      for (const p of asset.customAnimations ?? []) {
        pushPreset(p, asset.id);
      }
    }
    // Project-wide universal motion library (imported, mixed, or edited native clips)
    for (const p of currentProject?.customMotionLibrary ?? []) {
      pushPreset(p);
    }
    // Full native studio library (all humanoid built-in motions)
    for (const p of nativeLibrary) {
      pushPreset(p);
    }

    // Custom / Imported / Mixamo / Mixed animations first (starred first, then recently updated), then Native catalog
    return items.sort((a, b) => {
      if (a.kind !== 'animation' || b.kind !== 'animation') return 0;
      const aImp = a.formatBadge !== 'NATIVE' ? 0 : 1;
      const bImp = b.formatBadge !== 'NATIVE' ? 0 : 1;
      if (aImp !== bImp) return aImp - bImp;
      if (aImp === 0) {
        const favDiff = Number(Boolean(b.preset.isFavorite)) - Number(Boolean(a.preset.isFavorite));
        if (favDiff !== 0) return favDiff;
        return (b.preset.updatedAt ?? '').localeCompare(a.preset.updatedAt ?? '');
      }
      return 0;
    });
  }, [activeCharacter, customAssets, currentProject?.customMotionLibrary, nativeLibrary]);

  const backdropAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      STORY_BACKDROPS.map((b) => ({
        kind: 'backdrop',
        id: `backdrop_${b.id}`,
        name: b.name,
        subtitle: b.subtitle,
        backdropId: b.id,
        swatchTop: b.swatchTop,
        swatchBottom: b.swatchBottom,
      })),
    []
  );

  const audioAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      audioClips.map((clip: AudioClipMeta) => {
        const kindLabel =
          clip.kind === 'voice'
            ? 'Voice'
            : clip.kind === 'ambience'
            ? 'Ambience'
            : clip.kind === 'music'
            ? 'Music'
            : 'SFX';
        const speakerLabel = clip.kind === 'voice' && clip.speaker ? ` · ${clip.speaker}` : '';
        return {
          kind: 'audio',
          id: `audio_${clip.id}`,
          name: clip.name,
          subtitle: `${kindLabel}${speakerLabel} · ${clip.durationSec.toFixed(1)}s`,
          audioClip: clip,
          imported: clip.source === 'uploaded' || clip.source === 'recorded',
        };
      }),
    [audioClips]
  );

  const fxAssets = useMemo<StoryAssetPreviewTarget[]>(
    () =>
      STORY_FX_CATALOG.map((fxItem) => ({
        kind: 'fx',
        id: fxItem.id,
        name: fxItem.name,
        subtitle: fxItem.subtitle,
        fxItem,
      })),
    []
  );

  const importAssets = useMemo<StoryAssetPreviewTarget[]>(() => {
    const isImported = (x: StoryAssetPreviewTarget) => 'imported' in x && Boolean(x.imported);
    return [
      ...animationAssets.filter(isImported),
      ...characterAssets.filter(isImported),
      ...propAssets.filter(isImported),
      ...audioAssets.filter(isImported),
    ];
  }, [animationAssets, characterAssets, propAssets, audioAssets]);

  const filteredAssets = useMemo(() => {
    let pool =
      assetTab === 'character'
        ? characterAssets
        : assetTab === 'prop'
        ? propAssets
        : assetTab === 'fx'
        ? fxAssets
        : assetTab === 'animation'
        ? animationAssets
        : assetTab === 'backdrop'
        ? backdropAssets
        : assetTab === 'audio'
        ? audioAssets
        : assetTab === 'import'
        ? importAssets
        : [
            ...animationAssets,
            ...characterAssets,
            ...propAssets,
            ...fxAssets,
            ...backdropAssets,
            ...audioAssets,
          ];

    if (assetTab === 'fx' && fxSubFilter !== 'all') {
      pool = pool.filter((item) => item.kind === 'fx' && item.fxItem.category === fxSubFilter);
    }

    if (assetTab === 'audio' && audioSubFilter !== 'all') {
      pool = pool.filter((item) => item.kind === 'audio' && item.audioClip.kind === audioSubFilter);
    }

    if (assetTab === 'animation' || (assetTab === 'all' && animCategoryFilter !== 'all')) {
      if (animCategoryFilter !== 'all') {
        pool = pool.filter((item) => {
          if (item.kind !== 'animation') return assetTab !== 'animation';
          return inferUnifiedCoreCategory(item.preset) === animCategoryFilter;
        });
      }
    }

    if (assetTab === 'animation') {
      if (animStarredOnly) {
        pool = pool.filter(
          (item) => item.kind === 'animation' && Boolean(item.preset.isFavorite)
        );
      }
      if (animMoodFilter !== 'all') {
        pool = pool.filter(
          (item) =>
            item.kind === 'animation' &&
            (item.preset.aiMood ?? 'neutral').toLowerCase() === animMoodFilter
        );
      }
      if (animCreatorFilter !== 'all') {
        pool = pool.filter((item) => {
          if (item.kind !== 'animation') return false;
          const origin = detectMotionOrigin(item.preset);
          if (animCreatorFilter === 'native') return item.formatBadge === 'NATIVE';
          if (animCreatorFilter === 'mixamo') return origin === 'mixamo';
          if (animCreatorFilter === 'actorcore') return origin === 'actorcore';
          if (animCreatorFilter === 'mixed') return item.formatBadge === 'MIXED';
          if (animCreatorFilter === 'imported') {
            return (
              item.formatBadge === 'FBX' ||
              item.formatBadge === 'GLB' ||
              item.formatBadge === 'GLTF'
            );
          }
          return true;
        });
      }
    } else if (
      (assetTab === 'character' || assetTab === 'prop' || assetTab === 'all') &&
      generalSourceFilter !== 'all'
    ) {
      pool = pool.filter((item) => {
        const isImp = 'imported' in item && Boolean(item.imported);
        return generalSourceFilter === 'imported' ? isImp : !isImp;
      });
    }

    const q = assetQuery.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter((a) => {
      if (a.name.toLowerCase().includes(q) || a.subtitle.toLowerCase().includes(q)) {
        return true;
      }
      if (a.kind === 'animation') {
        const coreCat = inferUnifiedCoreCategory(a.preset);
        const catShort = CORE_CATEGORY_SHORT_LABELS[coreCat] ?? '';
        const extra = `${a.preset.aiMood ?? ''} ${a.preset.aiSummary ?? ''} ${(a.preset.tags ?? []).join(' ')}`.toLowerCase();
        return (
          a.formatBadge.toLowerCase().includes(q) ||
          catShort.toLowerCase().includes(q) ||
          extra.includes(q)
        );
      }
      if (a.kind === 'fx') {
        const extra = `${a.fxItem.summary} ${a.fxItem.category} ${a.fxItem.tags.join(' ')}`.toLowerCase();
        return extra.includes(q);
      }
      return false;
    });
  }, [
    assetTab,
    assetQuery,
    animCategoryFilter,
    animStarredOnly,
    animMoodFilter,
    animCreatorFilter,
    generalSourceFilter,
    fxSubFilter,
    audioSubFilter,
    characterAssets,
    propAssets,
    fxAssets,
    animationAssets,
    backdropAssets,
    audioAssets,
    importAssets,
  ]);

  const starredAnimCount = useMemo(
    () =>
      animationAssets.filter((item) => item.kind === 'animation' && Boolean(item.preset.isFavorite))
        .length,
    [animationAssets]
  );

  const availableAnimMoods = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of animationAssets) {
      if (item.kind !== 'animation') continue;
      const m = (item.preset.aiMood ?? 'neutral').toLowerCase();
      if (m && m !== 'neutral') counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [animationAssets]);

  const handleImportAnimationFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsImportingAnim(true);
    setAnimImportStatus('Parsing animation file...');
    try {
      const activeTarget = activeCharacter?.actorTarget;
      const targetMeta =
        activeTarget?.kind === 'customAsset'
          ? customAssets.find((a) => a.id === activeTarget.assetId)
          : undefined;
      const actorTarget =
        activeTarget ??
        studioActors[0]?.target ?? {
          kind: 'standardHumanoid' as const,
          category: 'hero' as const,
          label: 'Standard Humanoid',
        };

      let importedCount = 0;
      let lastAsset: StoryAssetPreviewTarget | null = null;
      let lastWarning: string | undefined;

      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        if (!/\.(fbx|glb|gltf)$/i.test(lower)) {
          lastWarning = 'Use .fbx, .glb, or .gltf animation files.';
          continue;
        }
        const parsed = await parseMotionAssetFile(file);
        if (parsed.clips.length === 0) {
          lastWarning = `${file.name} has no animation clips inside.`;
          continue;
        }
        for (let ci = 0; ci < parsed.clips.length; ci++) {
          const rawClipName = parsed.clips[ci].name || '';
          const fileTitle = file.name
            .replace(/\.(fbx|glb|gltf)$/i, '')
            .replace(/[_-]+/g, ' ')
            .trim();
          const cleanName =
            !rawClipName || /^mixamo\.com$/i.test(rawClipName.trim()) || /^take\s*\d+/i.test(rawClipName)
              ? parsed.clips.length > 1
                ? `${fileTitle} ${ci + 1}`
                : fileTitle
              : rawClipName;
          const slot = suggestSlotForMotionClip(cleanName);
          const result = convertClipToMotionPreset({
            source: parsed,
            clipIndex: ci,
            name: cleanName,
            slot,
            universalLibrary: true,
            autoCategorize: true,
            fitArmRestPose: true,
            clampComfortBounds: true,
            lockForwardFacing: false,
            targetRig: targetMeta?.rigSettings ?? null,
            targetHipsHeightRef: targetMeta?.rigSettings ? undefined : 0.92,
          });
          if (result.warning) lastWarning = result.warning;
          const classifiedPreset = classifyMotionPresetDeterministically(result.preset);
          await store.saveUniversalMotionPreset(classifiedPreset, actorTarget, targetMeta);
          const badge = resolveAnimationFormatBadge(classifiedPreset);
          lastAsset = {
            kind: 'animation',
            id: `anim_${classifiedPreset.id}`,
            name: classifiedPreset.name,
            subtitle: `${classifiedPreset.duration.toFixed(1)}s · ${classifiedPreset.slot}`,
            preset: classifiedPreset,
            formatBadge: badge,
            sourceAssetId: targetMeta?.id,
            imported: true,
          };
          importedCount++;
        }
      }

      if (importedCount > 0 && lastAsset) {
        onChangeAssetTab('animation');
        onSelectAsset(lastAsset);
        setAnimImportStatus(
          `Imported ${importedCount} animation${importedCount > 1 ? 's' : ''}${
            lastWarning ? ` · ${lastWarning}` : ' — ready to preview & calibrate on right!'
          }`
        );
      } else {
        setAnimImportStatus(lastWarning ?? 'No animation clips found.');
      }
    } catch (err) {
      setAnimImportStatus(err instanceof Error ? err.message : 'Animation import failed.');
    } finally {
      setIsImportingAnim(false);
      if (animImportInputRef.current) animImportInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2.5">
      {isPickingMixSlotB && (
        <div className="p-2 rounded-xl bg-[#0C2D3D] border-2 border-[#38BDF8] text-[#E0F2FE] flex items-center gap-2">
          <Layers size={14} className="text-[#F59E0B] shrink-0" />
          <div className="text-[10px] font-bold leading-snug">
            <span className="font-black text-[#F59E0B]">Mixer Slot B Picker:</span> Click any animation below to load it into Slot B.
          </div>
        </div>
      )}

      <div className="relative">
        <Search
          size={14}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-[#9CB0A3]"
        />
        <input
          type="text"
          value={assetQuery}
          onChange={(e) => setAssetQuery(e.target.value)}
          placeholder="Search characters, props, particle FX, clips..."
          className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold focus:outline-none focus:border-[#F3C454]"
        />
      </div>

      {/* Primary Type Tabs */}
      <div className="flex flex-wrap gap-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'character', label: 'Characters' },
            { id: 'animation', label: `Animations (${animationAssets.length})` },
            { id: 'prop', label: 'Props' },
            { id: 'fx', label: `Particle FX (${fxAssets.length})` },
            { id: 'backdrop', label: 'Backdrops' },
            { id: 'audio', label: 'Audio' },
            { id: 'import', label: 'Imports' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChangeAssetTab(tab.id)}
            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
              assetTab === tab.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Curated Forest-Glade Particle FX Sub-Category Filter Bar */}
      {assetTab === 'fx' && (
        <div className="p-2 rounded-xl bg-[#C6DAC2]/70 dark:bg-[#0E1B13] border border-[#365B43]/80 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setFxSubFilter('all')}
              className={`px-2 py-0.5 rounded text-[9px] font-black border whitespace-nowrap transition-colors ${
                fxSubFilter === 'all'
                  ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                  : 'bg-[#13241A]/80 text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
              }`}
            >
              All FX ({fxAssets.length})
            </button>
            {STORY_FX_CATEGORIES.map((cat) => {
              const active = fxSubFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFxSubFilter(cat.id)}
                  className={`px-2 py-0.5 rounded text-[9px] font-extrabold border whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                      : 'bg-[#13241A]/80 text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <div className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3] leading-snug">
            Drag any FX straight onto the forest floor or click + to place. Attach to characters or props on the right.
          </div>
        </div>
      )}

      {/* Animation Sound Buckets Filter Bar */}
      {assetTab === 'audio' && (
        <div className="p-2 rounded-xl bg-[#C6DAC2]/70 dark:bg-[#0E1B13] border border-[#365B43]/80 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: `All (${audioAssets.length})` },
                { id: 'voice', label: 'Voice' },
                { id: 'sfx', label: 'SFX' },
                { id: 'ambience', label: 'Ambience' },
                { id: 'music', label: 'Music' },
              ] as const
            ).map((cat) => {
              const active = audioSubFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setAudioSubFilter(cat.id)}
                  className={`px-2 py-0.5 rounded text-[9px] font-extrabold border whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                      : 'bg-[#13241A]/80 text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
          <div className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3] leading-snug">
            Edit, trim, record voice lines, or build loops in the top <strong>Sound</strong> tab.
          </div>
        </div>
      )}

      {/* Unified 9-Category + Mood + Source Filter Bar */}
      {(assetTab === 'animation' || assetTab === 'all') && (
        <div className="p-2 rounded-xl bg-[#C6DAC2]/70 dark:bg-[#0E1B13] border border-[#365B43]/80 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setAnimCategoryFilter('all')}
              className={`px-1.5 py-0.5 rounded text-[9px] font-black border whitespace-nowrap transition-colors ${
                animCategoryFilter === 'all'
                  ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                  : 'bg-[#13241A]/80 text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
              }`}
            >
              All Types
            </button>
            {CORE_MOTION_CATEGORIES.map((cat) => {
              const active = animCategoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setAnimCategoryFilter(cat.id)}
                  title={cat.description}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                      : 'bg-[#13241A]/80 text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                  }`}
                >
                  {cat.shortLabel}
                </button>
              );
            })}
          </div>

          {assetTab === 'animation' ? (
            <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-[#365B43]/50">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'native', label: 'Native' },
                    { id: 'mixamo', label: 'Mixamo' },
                    { id: 'actorcore', label: 'ActorCore' },
                    { id: 'imported', label: 'FBX/GLB' },
                    { id: 'mixed', label: 'Mixed' },
                  ] as const
                ).map((cf) => (
                  <button
                    key={cf.id}
                    type="button"
                    onClick={() => setAnimCreatorFilter(cf.id)}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border whitespace-nowrap transition-colors ${
                      animCreatorFilter === cf.id
                        ? 'bg-[#2BB673] text-[#07150D] border-[#07150D] font-black'
                        : 'bg-[#102017] text-[#9CB0A3] border-[#365B43]/80 hover:text-white'
                    }`}
                  >
                    {cf.label}
                  </button>
                ))}
                {(starredAnimCount > 0 || animStarredOnly) && (
                  <button
                    type="button"
                    onClick={() => setAnimStarredOnly((v) => !v)}
                    aria-pressed={animStarredOnly}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border inline-flex items-center gap-1 whitespace-nowrap tabular-nums transition-colors ${
                      animStarredOnly
                        ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                        : 'bg-[#102017] text-[#F3C454] border-[#365B43]/80 hover:border-[#F3C454]'
                    }`}
                  >
                    <Star size={9} className="fill-current" />
                    <span>Starred ({starredAnimCount})</span>
                  </button>
                )}
              </div>
              {availableAnimMoods.length > 0 && (
                <select
                  value={animMoodFilter}
                  onChange={(e) => setAnimMoodFilter(e.target.value)}
                  aria-label="Filter animations by mood"
                  className="px-1.5 py-0.5 rounded bg-[#102017] border border-[#365B43] text-[9px] font-bold text-[#DCE8DC] capitalize"
                >
                  <option value="all">All Moods</option>
                  {availableAnimMoods.map(([m, c]) => (
                    <option key={m} value={m}>
                      {m} ({c})
                    </option>
                  ))}
                </select>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-[#365B43]/50">
              {(
                [
                  { id: 'all', label: 'All Creators' },
                  { id: 'native', label: 'Native Studio' },
                  { id: 'imported', label: 'Imported / Custom' },
                ] as const
              ).map((sf) => (
                <button
                  key={sf.id}
                  type="button"
                  onClick={() => setGeneralSourceFilter(sf.id)}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border transition-colors ${
                    generalSourceFilter === sf.id
                      ? 'bg-[#2BB673] text-[#07150D] border-[#07150D] font-black'
                      : 'bg-[#102017] text-[#9CB0A3] border-[#365B43]/80 hover:text-white'
                  }`}
                >
                  {sf.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {(assetTab === 'character' || assetTab === 'prop') && (
        <div className="flex flex-wrap items-center gap-1 px-1">
          {(
            [
              { id: 'all', label: 'All Sources' },
              { id: 'native', label: 'Native' },
              { id: 'imported', label: 'Imported / Custom' },
            ] as const
          ).map((sf) => (
            <button
              key={sf.id}
              type="button"
              onClick={() => setGeneralSourceFilter(sf.id)}
              className={`px-2 py-0.5 rounded text-[9px] font-extrabold border transition-colors ${
                generalSourceFilter === sf.id
                  ? 'bg-[#2BB673] text-[#07150D] border-[#07150D] font-black'
                  : 'bg-[#102017] text-[#9CB0A3] border-[#365B43]/80 hover:text-white'
              }`}
            >
              {sf.label}
            </button>
          ))}
        </div>
      )}

      {/* Dedicated Animation Importer + Full Visual Library Launcher */}
      {(assetTab === 'animation' || assetTab === 'import') && (
        <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-dashed border-[#365B43] space-y-2 text-center">
          <input
            ref={animImportInputRef}
            type="file"
            multiple
            accept=".fbx,.glb,.gltf"
            className="hidden"
            onChange={(e) => void handleImportAnimationFiles(e.target.files)}
          />
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={isImportingAnim}
              onClick={() => animImportInputRef.current?.click()}
              className={`flex-1 py-2 px-2.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW} ${
                isImportingAnim ? 'opacity-60 cursor-wait' : ''
              }`}
            >
              <Activity size={13} />
              <span>{isImportingAnim ? 'Importing…' : 'Import Clips'}</span>
            </button>
            {onOpenFullVisualBrowser && (
              <button
                type="button"
                onClick={onOpenFullVisualBrowser}
                title="Open full-page animated thumbnail grid & category sorter"
                className={`flex-1 py-2 px-2.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                <Maximize2 size={12} />
                <span>Full Visual Library</span>
              </button>
            )}
          </div>
          <div className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3]">
            Select any clip below to preview or drop onto timeline, or sort in Full Visual Library.
          </div>
          {animImportStatus && (
            <div className="text-[11px] font-semibold text-emerald-900 dark:text-[#F3C454]">
              {animImportStatus}
            </div>
          )}
        </div>
      )}

      {assetTab === 'import' && (
        <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-dashed border-[#365B43] space-y-2 text-center">
          <input
            ref={importInputRef}
            type="file"
            multiple
            accept=".glb,.gltf,.zip,.mp3,.wav,.ogg,.m4a"
            className="hidden"
            onChange={(e) => void onImportFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className={`w-full py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Upload size={14} />
            <span>Upload .character.zip / .GLB / Audio</span>
          </button>
          {importStatus && (
            <div className="text-[11px] font-semibold text-emerald-900 dark:text-[#F3C454]">
              {importStatus}
            </div>
          )}
        </div>
      )}

      {filteredAssets.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/60 border border-dashed border-[#365B43] text-center text-xs text-slate-600 dark:text-[#9CB0A3]">
          {assetTab === 'animation'
            ? 'No animations match this filter. Try Resetting filters or importing a clip above.'
            : assetTab === 'import'
            ? 'No uploaded imports yet. Use the upload buttons above.'
            : 'No matching assets found.'}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {filteredAssets.map((asset) => {
            const isSelected =
              modifyContext?.kind === 'asset' && modifyContext.asset.id === asset.id;
            const handleCardClick = () => {
              if (isPickingMixSlotB && asset.kind === 'animation' && onPickAnimForMixSlotB) {
                onPickAnimForMixSlotB(asset.preset, asset.formatBadge, asset.sourceAssetId);
                return;
              }
              onSelectAsset(asset);
            };
            const catLabel =
              asset.kind === 'animation'
                ? CORE_CATEGORY_SHORT_LABELS[inferUnifiedCoreCategory(asset.preset)]
                : null;
            return (
              <div
                key={asset.id}
                draggable
                onDragStart={(e) => {
                  onStartDragAsset(asset);
                  e.dataTransfer.setData('application/x-story-asset-id', asset.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={handleCardClick}
                onDoubleClick={() => {
                  if (!isPickingMixSlotB) onAddAssetToScene(asset);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') handleCardClick();
                }}
                title={
                  isPickingMixSlotB && asset.kind === 'animation'
                    ? `Click to load "${asset.name}" into Mixer Slot B`
                    : asset.kind === 'animation'
                    ? `${asset.name} (${asset.formatBadge} · ${catLabel ?? 'Motion'}) — Click to inspect, calibrate, or Mix`
                    : `${asset.name} — Click to preview, drag onto viewport or + to add`
                }
                className={`group rounded-xl border-2 overflow-hidden flex flex-col cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-[#F3C454]/20 border-[#F3C454]'
                    : isPickingMixSlotB && asset.kind === 'animation'
                    ? 'bg-[#0C2D3D]/40 border-[#38BDF8]/70 hover:border-[#F59E0B]'
                    : 'bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/70'
                }`}
              >
                {/* Clean Thumbnail */}
                <div className="relative aspect-square w-full bg-[#0A1F13] flex items-center justify-center overflow-hidden">
                  {asset.kind === 'backdrop' ? (
                    <div
                      className="w-full h-full flex items-center justify-center"
                      style={{
                        background: `linear-gradient(180deg, ${asset.swatchTop}, ${asset.swatchBottom})`,
                      }}
                    >
                      <Mountain size={26} className="text-[#F4EFE4]/85" />
                    </div>
                  ) : asset.kind === 'animation' ? (
                    <StoryAssetAnimatedThumb preset={asset.preset} />
                  ) : 'thumbnail' in asset && asset.thumbnail ? (
                    <img
                      src={asset.thumbnail}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : asset.kind === 'character' ? (
                    <div className="w-12 h-12 rounded-2xl bg-[#152D1E] border border-[#365B43] flex items-center justify-center text-[#F3C454]">
                      <User size={24} />
                    </div>
                  ) : asset.kind === 'fx' ? (
                    <div
                      className="relative w-full h-full flex flex-col items-center justify-center p-2"
                      style={{
                        background: `radial-gradient(circle at 50% 42%, ${asset.fxItem.accentHex}38 0%, #0D2015 68%, #07130C 100%)`,
                      }}
                    >
                      <div
                        className="w-12 h-12 rounded-2xl border-2 flex items-center justify-center shadow-lg"
                        style={{
                          backgroundColor: `${asset.fxItem.accentHex}22`,
                          borderColor: `${asset.fxItem.accentHex}AA`,
                          color: asset.fxItem.accentHex,
                        }}
                      >
                        {renderStoryFxIcon(asset.fxItem.iconKey, 24)}
                      </div>
                      {asset.fxItem.layers.length > 1 && (
                        <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#07130C]/85 border border-[#365B43] text-[9px] font-black text-[#F3C454]">
                          {asset.fxItem.layers.length} layers
                        </span>
                      )}
                      {asset.fxItem.recommendedAttachJoint && (
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[#07130C]/85 border border-[#365B43] text-[8px] font-bold text-[#9CB0A3] uppercase">
                          Attachable
                        </span>
                      )}
                    </div>
                  ) : asset.kind === 'audio' ? (
                    <div className="w-12 h-12 rounded-2xl bg-[#152D1E] border border-[#365B43] flex items-center justify-center text-[#2BB673]">
                      <Music size={24} />
                    </div>
                  ) : (
                    <div
                      className="w-12 h-12 rounded-2xl bg-[#152D1E] border border-[#365B43] flex items-center justify-center"
                      style={{ color: asset.styleTint ?? '#F3C454' }}
                    >
                      <Box size={24} />
                    </div>
                  )}

                  {asset.kind === 'animation' && asset.formatBadge !== 'NATIVE' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        store.updateMotionPresetMeta(asset.preset.id, {
                          isFavorite: !asset.preset.isFavorite,
                        });
                      }}
                      aria-label={
                        asset.preset.isFavorite ? `Unstar ${asset.name}` : `Star ${asset.name}`
                      }
                      aria-pressed={Boolean(asset.preset.isFavorite)}
                      title={
                        asset.preset.isFavorite
                          ? 'Starred take — click to unstar'
                          : 'Star as go-to take'
                      }
                      className={`absolute top-1.5 left-1.5 w-6 h-6 rounded-lg border flex items-center justify-center shadow transition-opacity ${
                        asset.preset.isFavorite
                          ? 'opacity-100 bg-[#F3C454] border-[#171C18] text-[#171C18]'
                          : 'opacity-0 group-hover:opacity-100 focus:opacity-100 bg-[#0A1F13]/85 border-[#365B43] text-[#F3C454]'
                      }`}
                    >
                      <Star size={11} className={asset.preset.isFavorite ? 'fill-current' : undefined} />
                    </button>
                  )}

                  {!isPickingMixSlotB && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAsset(asset);
                        onAddAssetToScene(asset);
                      }}
                      title={
                        asset.kind === 'animation'
                          ? `Add ${asset.name} to timeline`
                          : `Add ${asset.name}`
                      }
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-[#2BB673] border border-[#171C18] text-white flex items-center justify-center shadow"
                    >
                      <Plus size={13} strokeWidth={3} />
                    </button>
                  )}
                </div>

                <div className="p-2 space-y-0.5">
                  <div className="text-xs font-extrabold truncate leading-tight">
                    {asset.name}
                  </div>
                  <div className="text-[10px] font-medium text-slate-600 dark:text-[#9CB0A3] truncate leading-tight">
                    {asset.subtitle}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
