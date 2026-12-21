import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Eraser,
  FlipHorizontal2,
  Layers,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { MakerStore } from '../../../store/useMakerStore';
import {
  MOTION_LIBRARY_CATEGORIES,
  type CustomMotionPreset,
  type MotionLibraryCategory,
  type MotionMixConfig,
  type MotionMixPartId,
  type MotionMixSlotSettings,
  type StoryAnimationFormatBadge,
  type StorySceneItem,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { getFormatBadgeStyle } from '../storyHelpers';
import { SliderNumericPair } from './StoryRightShared';

export interface StoryMixPreviewState {
  active: boolean;
  characterId: string;
  mixConfig: MotionMixConfig;
  playing: boolean;
  timeNorm: number;
  loop: boolean;
}

export interface StoryMotionMixerCatalogItem {
  preset: CustomMotionPreset;
  formatBadge: StoryAnimationFormatBadge;
  category: MotionLibraryCategory;
  sourceAssetId?: string;
}

export interface StoryMotionMixerPanelProps {
  store: MakerStore;
  initialSlotA: {
    preset: CustomMotionPreset;
    formatBadge: StoryAnimationFormatBadge;
    sourceAssetId?: string;
  };
  externalSlotB?: {
    preset: CustomMotionPreset;
    formatBadge: StoryAnimationFormatBadge;
    sourceAssetId?: string;
    nonce: number;
  } | null;
  catalog: StoryMotionMixerCatalogItem[];
  characters: StorySceneItem[];
  activeCharacter?: StorySceneItem | null;
  mixPreview: StoryMixPreviewState | null;
  onChangeMixPreview: (next: StoryMixPreviewState | null) => void;
  isPickingSlotB: boolean;
  onTogglePickSlotB: (picking: boolean) => void;
  onBakeMixedMotion: (
    characterId: string,
    mixConfig: MotionMixConfig,
    opts: { id: string; name: string; category: MotionLibraryCategory; loop: boolean }
  ) => CustomMotionPreset;
  onSavedMixedMotion: (preset: CustomMotionPreset) => void;
  onAddMixedToTimeline: (characterId: string, preset: CustomMotionPreset) => void;
  onClose: () => void;
}

interface MixHotspot {
  id: MotionMixPartId;
  label: string;
  x: number;
  y: number;
  r: number;
  oppositeId?: MotionMixPartId;
}

const MIX_MANNEQUIN_HOTSPOTS: MixHotspot[] = [
  { id: 'head', label: 'Head', x: 100, y: 26, r: 12 },
  { id: 'neck', label: 'Neck', x: 100, y: 48, r: 6 },
  { id: 'chest', label: 'Chest', x: 100, y: 72, r: 8 },
  { id: 'torso', label: 'Spine / Torso', x: 100, y: 98, r: 7 },
  { id: 'hips', label: 'Hips / Pelvis', x: 100, y: 124, r: 9 },
  { id: 'rightShoulder', label: 'R Shoulder', x: 74, y: 58, r: 6.5, oppositeId: 'leftShoulder' },
  { id: 'leftShoulder', label: 'L Shoulder', x: 126, y: 58, r: 6.5, oppositeId: 'rightShoulder' },
  { id: 'rightArm', label: 'R Upper Arm', x: 58, y: 88, r: 7.5, oppositeId: 'leftArm' },
  { id: 'leftArm', label: 'L Upper Arm', x: 142, y: 88, r: 7.5, oppositeId: 'rightArm' },
  { id: 'rightLowerArm', label: 'R Forearm', x: 46, y: 122, r: 7, oppositeId: 'leftLowerArm' },
  { id: 'leftLowerArm', label: 'L Forearm', x: 154, y: 122, r: 7, oppositeId: 'rightLowerArm' },
  { id: 'rightHand', label: 'R Hand', x: 36, y: 154, r: 8, oppositeId: 'leftHand' },
  { id: 'leftHand', label: 'L Hand', x: 164, y: 154, r: 8, oppositeId: 'rightHand' },
  { id: 'rightLeg', label: 'R Thigh', x: 82, y: 156, r: 8, oppositeId: 'leftLeg' },
  { id: 'leftLeg', label: 'L Thigh', x: 118, y: 156, r: 8, oppositeId: 'rightLeg' },
  { id: 'rightLowerLeg', label: 'R Shin / Knee', x: 78, y: 196, r: 7.5, oppositeId: 'leftLowerLeg' },
  { id: 'leftLowerLeg', label: 'L Shin / Knee', x: 122, y: 196, r: 7.5, oppositeId: 'rightLowerLeg' },
  { id: 'rightFoot', label: 'R Foot', x: 72, y: 232, r: 7.5, oppositeId: 'leftFoot' },
  { id: 'leftFoot', label: 'L Foot', x: 128, y: 232, r: 7.5, oppositeId: 'rightFoot' },
];

const HOTSPOT_BY_ID = MIX_MANNEQUIN_HOTSPOTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<MotionMixPartId, MixHotspot>
);

const ALL_MIX_PARTS: MotionMixPartId[] = MIX_MANNEQUIN_HOTSPOTS.map((h) => h.id);
const UPPER_PARTS: MotionMixPartId[] = [
  'torso',
  'chest',
  'neck',
  'head',
  'leftShoulder',
  'rightShoulder',
  'leftArm',
  'rightArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftHand',
  'rightHand',
];
const LOWER_PARTS: MotionMixPartId[] = [
  'hips',
  'leftLeg',
  'rightLeg',
  'leftLowerLeg',
  'rightLowerLeg',
  'leftFoot',
  'rightFoot',
];

const SLOT_A_COLOR = '#38BDF8';
const SLOT_B_COLOR = '#F59E0B';
const STILL_COLOR = '#24392C';

function defaultSlotSettings(preset: CustomMotionPreset): MotionMixSlotSettings {
  return {
    preset,
    speed: preset.calibration?.speed ?? 1,
    phaseOffset: 0,
    weight: 1,
    mirror: Boolean(preset.calibration?.mirror),
  };
}

function buildDefaultAssignments(hasSlotB: boolean): Partial<Record<MotionMixPartId, 'A' | 'B'>> {
  const out: Partial<Record<MotionMixPartId, 'A' | 'B'>> = {};
  for (const p of LOWER_PARTS) out[p] = 'A';
  for (const p of UPPER_PARTS) out[p] = hasSlotB ? 'B' : 'A';
  return out;
}

export const StoryMotionMixerPanel: React.FC<StoryMotionMixerPanelProps> = ({
  store,
  initialSlotA,
  externalSlotB,
  catalog,
  characters,
  activeCharacter,
  mixPreview,
  onChangeMixPreview,
  isPickingSlotB,
  onTogglePickSlotB,
  onBakeMixedMotion,
  onSavedMixedMotion,
  onAddMixedToTimeline,
  onClose,
}) => {
  const [slotA, setSlotA] = useState<MotionMixSlotSettings>(() =>
    defaultSlotSettings(initialSlotA.preset)
  );
  const [slotABadge, setSlotABadge] = useState<StoryAnimationFormatBadge>(initialSlotA.formatBadge);
  const [slotB, setSlotB] = useState<MotionMixSlotSettings | null>(null);
  const [slotBBadge, setSlotBBadge] = useState<StoryAnimationFormatBadge | null>(null);
  const [partAssignments, setPartAssignments] = useState<
    Partial<Record<MotionMixPartId, 'A' | 'B'>>
  >(() => buildDefaultAssignments(false));

  const [brush, setBrush] = useState<'A' | 'B' | 'erase'>('A');
  const [mirrorPaint, setMirrorPaint] = useState(false);
  const [rootMotionSource, setRootMotionSource] = useState<'A' | 'B' | 'blend' | 'static'>('A');
  const [durationMode, setDurationMode] = useState<'slotA' | 'slotB' | 'longest' | 'shortest'>(
    'slotA'
  );
  const [seamFeather, setSeamFeather] = useState(0.35);

  const [targetCharId, setTargetCharId] = useState<string>(
    activeCharacter?.id ?? characters[0]?.id ?? ''
  );
  const resolvedCharId =
    characters.some((c) => c.id === targetCharId)
      ? targetCharId
      : activeCharacter?.id ?? characters[0]?.id ?? '';

  const [pickerTarget, setPickerTarget] = useState<'A' | 'B' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerCat, setPickerCat] = useState<'all' | MotionLibraryCategory>('all');
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const [isPaintingDrag, setIsPaintingDrag] = useState(false);
  const paintedInStrokeRef = useRef<Set<MotionMixPartId>>(new Set());

  const [saveName, setSaveName] = useState(() => `${initialSlotA.preset.name} Mix`);
  const [saveCategory, setSaveCategory] = useState<MotionLibraryCategory>(
    initialSlotA.preset.category ?? 'custom'
  );
  const [saveLoop, setSaveLoop] = useState<boolean>(initialSlotA.preset.loop);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [nameEditedManually, setNameEditedManually] = useState(false);

  // Sync external Slot B loaded from left Asset Browser
  const lastExternalNonceRef = useRef<number>(-1);
  useEffect(() => {
    if (!externalSlotB || externalSlotB.nonce === lastExternalNonceRef.current) return;
    lastExternalNonceRef.current = externalSlotB.nonce;
    const hadNoB = slotB === null;
    setSlotB(defaultSlotSettings(externalSlotB.preset));
    setSlotBBadge(externalSlotB.formatBadge);
    setBrush('B');
    setPickerTarget(null);
    if (hadNoB) {
      setPartAssignments((prev) => {
        const next = { ...prev };
        for (const p of UPPER_PARTS) next[p] = 'B';
        return next;
      });
    }
    if (!nameEditedManually) {
      setSaveName(`${slotA.preset.name} + ${externalSlotB.preset.name}`);
    }
    setStatusMsg(`Loaded "${externalSlotB.preset.name}" into Slot B.`);
  }, [externalSlotB, slotB, slotA.preset.name, nameEditedManually]);

  const currentMixConfig = useMemo<MotionMixConfig>(
    () => ({
      slotA,
      slotB,
      partAssignments,
      rootMotionSource,
      durationMode,
      seamFeather,
    }),
    [slotA, slotB, partAssignments, rootMotionSource, durationMode, seamFeather]
  );

  // Compute display duration
  const totalMixDuration = useMemo(() => {
    const durA = Math.max(0.2, slotA.preset.duration || 1) / Math.max(0.1, slotA.speed || 1);
    const durB = slotB
      ? Math.max(0.2, slotB.preset.duration || 1) / Math.max(0.1, slotB.speed || 1)
      : durA;
    if (!slotB || durationMode === 'slotA') return durA;
    if (durationMode === 'slotB') return durB;
    if (durationMode === 'longest') return Math.max(durA, durB);
    return Math.min(durA, durB);
  }, [slotA, slotB, durationMode]);

  // Auto-enable live preview when opening or updating mix config if a target character exists
  const isPreviewing = Boolean(mixPreview?.active && resolvedCharId);
  useEffect(() => {
    if (!resolvedCharId) return;
    onChangeMixPreview({
      active: true,
      characterId: resolvedCharId,
      mixConfig: currentMixConfig,
      playing: mixPreview?.active ? mixPreview.playing : true,
      timeNorm: mixPreview?.active ? mixPreview.timeNorm : 0,
      loop: saveLoop,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentMixConfig, resolvedCharId, saveLoop]);

  const counts = useMemo(() => {
    let a = 0;
    let b = 0;
    for (const part of ALL_MIX_PARTS) {
      if (partAssignments[part] === 'A') a++;
      else if (partAssignments[part] === 'B') b++;
    }
    return { a, b, still: ALL_MIX_PARTS.length - a - b };
  }, [partAssignments]);

  const applyPaintToPart = (partId: MotionMixPartId, toggleIfSame: boolean) => {
    const paintVal: 'A' | 'B' | undefined =
      brush === 'erase' ? undefined : brush === 'B' && !slotB ? 'A' : brush;
    setPartAssignments((prev) => {
      const cur = prev[partId];
      const nextVal = toggleIfSame && cur === paintVal ? undefined : paintVal;
      const next = { ...prev };
      if (nextVal === undefined) delete next[partId];
      else next[partId] = nextVal;
      if (mirrorPaint) {
        const opp = HOTSPOT_BY_ID[partId]?.oppositeId;
        if (opp) {
          if (nextVal === undefined) delete next[opp];
          else next[opp] = nextVal;
        }
      }
      return next;
    });
  };

  const handleLoadCatalogPreset = (target: 'A' | 'B', item: StoryMotionMixerCatalogItem) => {
    if (target === 'A') {
      setSlotA(defaultSlotSettings(item.preset));
      setSlotABadge(item.formatBadge);
      setBrush('A');
      if (!nameEditedManually) {
        setSaveName(
          slotB ? `${item.preset.name} + ${slotB.preset.name}` : `${item.preset.name} Mix`
        );
      }
    } else {
      const hadNoB = slotB === null;
      setSlotB(defaultSlotSettings(item.preset));
      setSlotBBadge(item.formatBadge);
      setBrush('B');
      if (hadNoB) {
        setPartAssignments((prev) => {
          const next = { ...prev };
          for (const p of UPPER_PARTS) next[p] = 'B';
          return next;
        });
      }
      if (!nameEditedManually) {
        setSaveName(`${slotA.preset.name} + ${item.preset.name}`);
      }
    }
    setPickerTarget(null);
    onTogglePickSlotB(false);
  };

  const filteredCatalog = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (pickerCat !== 'all' && item.category !== pickerCat) return false;
      if (!q) return true;
      return (
        item.preset.name.toLowerCase().includes(q) ||
        item.preset.slot.toLowerCase().includes(q) ||
        item.formatBadge.toLowerCase().includes(q)
      );
    });
  }, [catalog, pickerQuery, pickerCat]);

  const activeSlotBeingEdited: 'A' | 'B' = brush === 'B' && slotB ? 'B' : 'A';
  const editedSlot = activeSlotBeingEdited === 'B' && slotB ? slotB : slotA;
  const updateEditedSlot = (patch: Partial<MotionMixSlotSettings>) => {
    if (activeSlotBeingEdited === 'B') {
      setSlotB((prev) => (prev ? { ...prev, ...patch } : prev));
    } else {
      setSlotA((prev) => ({ ...prev, ...patch }));
    }
  };

  const ownerColor = (owner: 'A' | 'B' | undefined): string => {
    if (owner === 'A') return SLOT_A_COLOR;
    if (owner === 'B') return SLOT_B_COLOR;
    return '#4A6857';
  };

  const lineSegmentColor = (p1: MotionMixPartId, p2: MotionMixPartId): string => {
    const o1 = partAssignments[p1];
    const o2 = partAssignments[p2];
    if (o1 && o1 === o2) return ownerColor(o1);
    if (o1 && o2) return '#A3E635';
    return '#365B43';
  };

  const saveBakedPreset = async (): Promise<CustomMotionPreset | null> => {
    if (!resolvedCharId && !characters[0]) {
      setStatusMsg('Add a character to the scene to save the mixed animation.');
      return null;
    }
    const charId = resolvedCharId || characters[0].id;
    const baked = onBakeMixedMotion(charId, currentMixConfig, {
      id: `mix_${uid()}`,
      name: saveName.trim() || `${slotA.preset.name} Mix`,
      category: saveCategory,
      loop: saveLoop,
    });
    const charItem = characters.find((c) => c.id === charId);
    const charTarget = charItem?.actorTarget ?? {
      kind: 'standardHumanoid' as const,
      category: 'hero' as const,
      label: 'Standard Humanoid',
    };
    const assetMeta =
      charTarget.kind === 'customAsset'
        ? store.customAssets.find((a) => a.id === charTarget.assetId)
        : undefined;
    await store.saveUniversalMotionPreset(baked, charTarget, assetMeta);
    onSavedMixedMotion(baked);
    setStatusMsg(`Saved mixed animation "${baked.name}" to Assets → Animations.`);
    return baked;
  };

  return (
    <div
      className="absolute inset-0 z-20 flex flex-col bg-[#E8F2E6] dark:bg-[#0D1A12] overflow-hidden"
      onPointerUp={() => {
        setIsPaintingDrag(false);
        paintedInStrokeRef.current.clear();
      }}
    >
      {/* Top Mixer Header */}
      <div className="px-3.5 py-2.5 border-b-2 border-[#365B43] bg-[#C8DEC4]/90 dark:bg-[#0A150E] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-[#0284C7] dark:text-[#38BDF8]">
            <Layers size={12} />
            <span>BODY-PART MOTION MIXER</span>
          </div>
          <div className="text-[11px] font-extrabold truncate text-slate-900 dark:text-white mt-0.5">
            Paint joints to blend two animations
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close Motion Mixer"
          className="px-2 py-1 rounded-lg bg-[#15251B] text-[#DCE8DC] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-black inline-flex items-center gap-1 shrink-0"
        >
          <X size={12} />
          <span>Close</span>
        </button>
      </div>

      {/* Scrollable Mixer Controls */}
      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-2.5 space-y-2.5">
        {/* Two Motion Slot Cards + Still Brush */}
        <div className="grid grid-cols-2 gap-1.5">
          {/* Slot A (Cyan) */}
          <div
            onClick={() => setBrush('A')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && setBrush('A')}
            className={`p-2 rounded-xl border-2 cursor-pointer transition-colors space-y-1 ${
              brush === 'A'
                ? 'bg-[#0C2D3D]/80 border-[#38BDF8] shadow-sm'
                : 'bg-[#0F1C14]/85 border-[#365B43] hover:border-[#38BDF8]/60'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-[#38BDF8]">
                <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
                <span>Slot A · {counts.a}</span>
              </span>
              <span
                className={`px-1 py-0.2 rounded text-[8px] font-black border ${getFormatBadgeStyle(
                  slotABadge
                )}`}
              >
                {slotABadge}
              </span>
            </div>
            <div className="text-[11px] font-extrabold text-white truncate">
              {slotA.preset.name}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPickerTarget((p) => (p === 'A' ? null : 'A'));
              }}
              className="w-full py-0.5 px-1.5 rounded bg-[#162C20] border border-[#365B43] hover:border-[#38BDF8] text-[9px] font-bold text-[#DCE8DC]"
            >
              {pickerTarget === 'A' ? 'Close Picker' : 'Swap Motion A'}
            </button>
          </div>

          {/* Slot B (Amber) */}
          <div
            onClick={() => {
              if (slotB) setBrush('B');
              else setPickerTarget('B');
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                if (slotB) setBrush('B');
                else setPickerTarget('B');
              }
            }}
            className={`p-2 rounded-xl border-2 cursor-pointer transition-colors space-y-1 ${
              brush === 'B'
                ? 'bg-[#3A250A]/80 border-[#F59E0B] shadow-sm'
                : 'bg-[#0F1C14]/85 border-[#365B43] hover:border-[#F59E0B]/60'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase text-[#F59E0B]">
                <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                <span>Slot B · {counts.b}</span>
              </span>
              {slotBBadge && (
                <span
                  className={`px-1 py-0.2 rounded text-[8px] font-black border ${getFormatBadgeStyle(
                    slotBBadge
                  )}`}
                >
                  {slotBBadge}
                </span>
              )}
            </div>
            <div className="text-[11px] font-extrabold text-white truncate">
              {slotB ? slotB.preset.name : 'Select Motion B...'}
            </div>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePickSlotB(false);
                  setPickerTarget((p) => (p === 'B' ? null : 'B'));
                }}
                className="py-0.5 px-1 rounded bg-[#162C20] border border-[#365B43] hover:border-[#F59E0B] text-[9px] font-bold text-[#DCE8DC]"
              >
                {slotB ? 'Change' : 'Choose'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPickerTarget(null);
                  onTogglePickSlotB(!isPickingSlotB);
                }}
                title="Pick any animation directly from the Left Assets panel"
                className={`py-0.5 px-1 rounded border text-[9px] font-black inline-flex items-center justify-center gap-0.5 ${
                  isPickingSlotB
                    ? 'bg-[#F59E0B] text-[#171C18] border-[#171C18]'
                    : 'bg-[#162C20] border-[#365B43] text-[#F59E0B] hover:border-[#F59E0B]'
                }`}
              >
                <MousePointerClick size={9} />
                <span>Left</span>
              </button>
            </div>
          </div>
        </div>

        {/* Inline Catalog Browser Drawer when picking Slot A or Slot B */}
        {pickerTarget && (
          <div className="p-2 rounded-xl bg-[#0B1710] border-2 border-[#38BDF8] space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-black text-[#38BDF8]">
              <span>Pick Motion for Slot {pickerTarget}</span>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="text-[#9CB0A3] hover:text-white"
              >
                <X size={12} />
              </button>
            </div>
            <div className="relative">
              <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-[#9CB0A3]" />
              <input
                type="text"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                placeholder="Filter by name, slot, FBX/MIXAMO/NATIVE..."
                className="w-full pl-6 pr-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[10px] font-semibold text-white focus:outline-none focus:border-[#F3C454]"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setPickerCat('all')}
                className={`px-1.5 py-0.5 rounded text-[8px] font-black border ${
                  pickerCat === 'all'
                    ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                    : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                }`}
              >
                All
              </button>
              {MOTION_LIBRARY_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setPickerCat(c.id)}
                  className={`px-1.5 py-0.5 rounded text-[8px] font-extrabold border ${
                    pickerCat === c.id
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                      : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="max-h-36 overflow-y-auto maker-scroll space-y-1 pr-0.5">
              {filteredCatalog.map((item) => (
                <button
                  key={`${item.formatBadge}_${item.preset.id}`}
                  type="button"
                  onClick={() => handleLoadCatalogPreset(pickerTarget, item)}
                  className="w-full px-2 py-1 rounded-lg bg-[#13241A] hover:bg-[#1E3929] border border-[#365B43] flex items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold text-white truncate">
                      {item.preset.name}
                    </div>
                    <div className="text-[8px] text-[#9CB0A3] truncate">
                      {item.preset.duration.toFixed(1)}s · {item.preset.slot}
                    </div>
                  </div>
                  <span
                    className={`px-1 py-0.2 rounded text-[8px] font-black border shrink-0 ${getFormatBadgeStyle(
                      item.formatBadge
                    )}`}
                  >
                    {item.formatBadge}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Paint Brush & Still / Mirror Bar */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setBrush('A')}
            className={`flex-1 py-1 px-1.5 rounded-lg text-[9px] font-black border inline-flex items-center justify-center gap-1 ${
              brush === 'A'
                ? 'bg-[#38BDF8] text-[#082032] border-[#082032]'
                : 'bg-[#13241A] text-[#38BDF8] border-[#365B43]'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-current" />
            <span>Paint A</span>
          </button>
          <button
            type="button"
            disabled={!slotB}
            onClick={() => slotB && setBrush('B')}
            className={`flex-1 py-1 px-1.5 rounded-lg text-[9px] font-black border inline-flex items-center justify-center gap-1 ${
              brush === 'B'
                ? 'bg-[#F59E0B] text-[#1C1202] border-[#1C1202]'
                : 'bg-[#13241A] text-[#F59E0B] border-[#365B43]'
            } ${!slotB ? 'opacity-45 cursor-not-allowed' : ''}`}
          >
            <span className="w-2 h-2 rounded-full bg-current" />
            <span>Paint B</span>
          </button>
          <button
            type="button"
            onClick={() => setBrush('erase')}
            className={`py-1 px-2 rounded-lg text-[9px] font-black border inline-flex items-center gap-1 ${
              brush === 'erase'
                ? 'bg-[#E2E8F0] text-[#0F172A] border-[#0F172A]'
                : 'bg-[#13241A] text-[#9CB0A3] border-[#365B43]'
            }`}
            title="Unassign joint so it stays stationary (follows only root motion)"
          >
            <Eraser size={10} />
            <span>Still ({counts.still})</span>
          </button>
          <button
            type="button"
            onClick={() => setMirrorPaint((m) => !m)}
            title="Mirror left/right paint strokes"
            className={`py-1 px-1.5 rounded-lg text-[9px] font-black border inline-flex items-center gap-1 ${
              mirrorPaint
                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                : 'bg-[#13241A] text-[#9CB0A3] border-[#365B43]'
            }`}
          >
            <FlipHorizontal2 size={10} />
          </button>
        </div>

        {/* Color-Coded Interactive Mannequin */}
        <div className="rounded-2xl bg-[#102117] border-2 border-[#365B43] p-2 flex flex-col items-center select-none">
          <div className="w-full flex items-center justify-between text-[9px] font-bold text-[#9CB0A3] mb-1 px-1">
            <span>Touch or drag joints to assign</span>
            <span className="text-[#F3C454] font-extrabold truncate max-w-[140px]">
              {hoveredPart ??
                (brush === 'A'
                  ? `Brush: A (${slotA.preset.name})`
                  : brush === 'B' && slotB
                  ? `Brush: B (${slotB.preset.name})`
                  : 'Brush: Still (No Motion)')}
            </span>
          </div>

          <svg
            viewBox="0 0 200 252"
            className="w-full max-w-[195px] h-[205px] drop-shadow cursor-crosshair touch-none"
          >
            <ellipse
              cx="100"
              cy="26"
              rx="14"
              ry="17"
              fill={
                partAssignments.head === 'A'
                  ? 'rgba(56,189,248,0.18)'
                  : partAssignments.head === 'B'
                  ? 'rgba(245,158,11,0.18)'
                  : 'rgba(19,36,26,0.55)'
              }
              stroke={ownerColor(partAssignments.head)}
              strokeWidth="1.5"
            />
            <path
              d="M 72 58 Q 100 54 128 58 L 122 126 Q 100 130 78 126 Z"
              fill="rgba(19,36,26,0.6)"
              stroke="#365B43"
              strokeWidth="1.4"
            />

            {/* Color-coded bone chains */}
            <line x1="100" y1="26" x2="100" y2="48" stroke={lineSegmentColor('head', 'neck')} strokeWidth="3" strokeLinecap="round" />
            <line x1="100" y1="48" x2="100" y2="72" stroke={lineSegmentColor('neck', 'chest')} strokeWidth="3.2" strokeLinecap="round" />
            <line x1="100" y1="72" x2="100" y2="98" stroke={lineSegmentColor('chest', 'torso')} strokeWidth="3.5" strokeLinecap="round" />
            <line x1="100" y1="98" x2="100" y2="124" stroke={lineSegmentColor('torso', 'hips')} strokeWidth="3.8" strokeLinecap="round" />

            <line x1="100" y1="52" x2="74" y2="58" stroke={lineSegmentColor('chest', 'rightShoulder')} strokeWidth="2.8" strokeLinecap="round" />
            <line x1="100" y1="52" x2="126" y2="58" stroke={lineSegmentColor('chest', 'leftShoulder')} strokeWidth="2.8" strokeLinecap="round" />

            <line x1="74" y1="58" x2="58" y2="88" stroke={lineSegmentColor('rightShoulder', 'rightArm')} strokeWidth="3" strokeLinecap="round" />
            <line x1="58" y1="88" x2="46" y2="122" stroke={lineSegmentColor('rightArm', 'rightLowerArm')} strokeWidth="2.8" strokeLinecap="round" />
            <line x1="46" y1="122" x2="36" y2="154" stroke={lineSegmentColor('rightLowerArm', 'rightHand')} strokeWidth="2.5" strokeLinecap="round" />

            <line x1="126" y1="58" x2="142" y2="88" stroke={lineSegmentColor('leftShoulder', 'leftArm')} strokeWidth="3" strokeLinecap="round" />
            <line x1="142" y1="88" x2="154" y2="122" stroke={lineSegmentColor('leftArm', 'leftLowerArm')} strokeWidth="2.8" strokeLinecap="round" />
            <line x1="154" y1="122" x2="164" y2="154" stroke={lineSegmentColor('leftLowerArm', 'leftHand')} strokeWidth="2.5" strokeLinecap="round" />

            <line x1="100" y1="124" x2="82" y2="156" stroke={lineSegmentColor('hips', 'rightLeg')} strokeWidth="3.2" strokeLinecap="round" />
            <line x1="100" y1="124" x2="118" y2="156" stroke={lineSegmentColor('hips', 'leftLeg')} strokeWidth="3.2" strokeLinecap="round" />

            <line x1="82" y1="156" x2="78" y2="196" stroke={lineSegmentColor('rightLeg', 'rightLowerLeg')} strokeWidth="3" strokeLinecap="round" />
            <line x1="78" y1="196" x2="72" y2="232" stroke={lineSegmentColor('rightLowerLeg', 'rightFoot')} strokeWidth="2.6" strokeLinecap="round" />

            <line x1="118" y1="156" x2="122" y2="196" stroke={lineSegmentColor('leftLeg', 'leftLowerLeg')} strokeWidth="3" strokeLinecap="round" />
            <line x1="122" y1="196" x2="128" y2="232" stroke={lineSegmentColor('leftLowerLeg', 'leftFoot')} strokeWidth="2.6" strokeLinecap="round" />

            {MIX_MANNEQUIN_HOTSPOTS.map((hs) => {
              const owner = partAssignments[hs.id];
              const fill =
                owner === 'A' ? SLOT_A_COLOR : owner === 'B' ? SLOT_B_COLOR : STILL_COLOR;
              const stroke =
                owner === 'A' ? '#E0F2FE' : owner === 'B' ? '#FEF3C7' : '#4E7A5C';
              return (
                <g
                  key={hs.id}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsPaintingDrag(true);
                    paintedInStrokeRef.current.clear();
                    paintedInStrokeRef.current.add(hs.id);
                    applyPaintToPart(hs.id, true);
                  }}
                  onPointerEnter={() => {
                    const tag = owner === 'A' ? 'Slot A' : owner === 'B' ? 'Slot B' : 'Still';
                    setHoveredPart(`${hs.label} (${tag})`);
                    if (isPaintingDrag && !paintedInStrokeRef.current.has(hs.id)) {
                      paintedInStrokeRef.current.add(hs.id);
                      applyPaintToPart(hs.id, false);
                    }
                  }}
                  onMouseLeave={() => setHoveredPart(null)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={hs.x}
                    cy={hs.y}
                    r={hs.r}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={owner ? 2 : 1.3}
                  />
                  {owner && (
                    <text
                      x={hs.x}
                      y={hs.y + 3}
                      textAnchor="middle"
                      fontSize="8.5"
                      fontWeight="900"
                      fill="#0A131A"
                      style={{ pointerEvents: 'none' }}
                    >
                      {owner}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Quick Region Presets */}
          <div className="w-full flex flex-wrap gap-1 pt-1.5 mt-1 border-t border-[#365B43]/60 justify-center">
            <button
              type="button"
              onClick={() => {
                const next: Partial<Record<MotionMixPartId, 'A' | 'B'>> = {};
                for (const p of LOWER_PARTS) next[p] = 'A';
                for (const p of UPPER_PARTS) next[p] = slotB ? 'B' : 'A';
                setPartAssignments(next);
              }}
              className="px-1.5 py-0.5 rounded bg-[#162C20] border border-[#365B43] hover:border-[#F3C454] text-[9px] font-bold text-[#DCE8DC]"
            >
              A Legs / B Upper
            </button>
            <button
              type="button"
              onClick={() => {
                const next: Partial<Record<MotionMixPartId, 'A' | 'B'>> = {};
                for (const p of ALL_MIX_PARTS) next[p] = 'A';
                if (slotB) {
                  next.rightShoulder = 'B';
                  next.rightArm = 'B';
                  next.rightLowerArm = 'B';
                  next.rightHand = 'B';
                }
                setPartAssignments(next);
              }}
              className="px-1.5 py-0.5 rounded bg-[#162C20] border border-[#365B43] hover:border-[#F3C454] text-[9px] font-bold text-[#DCE8DC]"
            >
              A Base / B R-Arm
            </button>
            <button
              type="button"
              onClick={() => {
                const next: Partial<Record<MotionMixPartId, 'A' | 'B'>> = {};
                for (const p of ALL_MIX_PARTS) next[p] = 'A';
                setPartAssignments(next);
              }}
              className="px-1.5 py-0.5 rounded bg-[#162C20] border border-[#365B43] hover:border-[#38BDF8] text-[9px] font-bold text-[#38BDF8]"
            >
              All A
            </button>
            {slotB && (
              <button
                type="button"
                onClick={() => {
                  const prevA = slotA;
                  const prevABadge = slotABadge;
                  setSlotA(slotB);
                  setSlotABadge(slotBBadge ?? 'NATIVE');
                  setSlotB(prevA);
                  setSlotBBadge(prevABadge);
                  setPartAssignments((prev) => {
                    const swapped: Partial<Record<MotionMixPartId, 'A' | 'B'>> = {};
                    for (const p of ALL_MIX_PARTS) {
                      if (prev[p] === 'A') swapped[p] = 'B';
                      else if (prev[p] === 'B') swapped[p] = 'A';
                    }
                    return swapped;
                  });
                }}
                className="px-1.5 py-0.5 rounded bg-[#162C20] border border-[#365B43] hover:border-[#F3C454] text-[9px] font-bold text-[#DCE8DC] inline-flex items-center gap-0.5"
              >
                <ArrowLeftRight size={9} />
                <span>Swap</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPartAssignments({})}
              className="px-1.5 py-0.5 rounded bg-[#162C20] border border-[#365B43] hover:border-[#FF9B9B] text-[9px] font-bold text-[#9CB0A3] inline-flex items-center gap-0.5"
            >
              <RotateCcw size={9} />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {/* Selected Slot Timing & Strength Controls */}
        <div className="p-2 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-1.5">
          <div className="flex items-center justify-between">
            <span
              className="text-[10px] font-black uppercase tracking-wider"
              style={{ color: activeSlotBeingEdited === 'B' ? SLOT_B_COLOR : SLOT_A_COLOR }}
            >
              Slot {activeSlotBeingEdited} Controls · {editedSlot.preset.name}
            </span>
            <button
              type="button"
              onClick={() => updateEditedSlot({ mirror: !editedSlot.mirror })}
              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border inline-flex items-center gap-1 ${
                editedSlot.mirror
                  ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                  : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
              }`}
            >
              <FlipHorizontal2 size={9} />
              <span>Mirror</span>
            </button>
          </div>
          <SliderNumericPair
            label="Speed"
            value={editedSlot.speed}
            min={0.25}
            max={2.5}
            step={0.05}
            unit="x"
            onChange={(speed) => updateEditedSlot({ speed })}
          />
          <SliderNumericPair
            label="Phase Offset"
            value={Math.round(editedSlot.phaseOffset * 100)}
            min={0}
            max={100}
            step={2}
            unit="%"
            onChange={(pct) => updateEditedSlot({ phaseOffset: pct / 100 })}
          />
          <SliderNumericPair
            label="Pose Strength"
            value={Math.round(editedSlot.weight * 100)}
            min={0}
            max={150}
            step={5}
            unit="%"
            onChange={(pct) => updateEditedSlot({ weight: pct / 100 })}
          />
        </div>

        {/* Seam Feather, Root Motion & Duration Sync */}
        <div className="p-2 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] flex items-center gap-1">
            <Sparkles size={10} />
            <span>Root Motion &amp; Seam Blending</span>
          </div>

          <div className="space-y-1">
            <div className="text-[9px] font-bold text-slate-600 dark:text-[#9CB0A3]">
              Root Motion Source (carries unassigned limbs)
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'A', label: 'Slot A' },
                  { id: 'B', label: 'Slot B' },
                  { id: 'blend', label: 'Blend' },
                  { id: 'static', label: 'Static' },
                ] as const
              ).map((rm) => (
                <button
                  key={rm.id}
                  type="button"
                  disabled={rm.id === 'B' && !slotB}
                  onClick={() => setRootMotionSource(rm.id)}
                  className={`py-1 rounded text-[9px] font-extrabold border ${
                    rootMotionSource === rm.id
                      ? 'bg-[#2BB673] text-[#07150D] border-[#07150D] font-black'
                      : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                  } ${rm.id === 'B' && !slotB ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  {rm.label}
                </button>
              ))}
            </div>
          </div>

          <SliderNumericPair
            label="Seam Feather"
            value={Math.round(seamFeather * 100)}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(pct) => setSeamFeather(pct / 100)}
          />

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[9px] font-bold text-slate-600 dark:text-[#9CB0A3]">
              <span>Mix Duration Sync</span>
              <span className="font-mono text-[#F3C454]">{totalMixDuration.toFixed(2)}s</span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'slotA', label: 'Follow A' },
                  { id: 'slotB', label: 'Follow B' },
                  { id: 'longest', label: 'Longest' },
                  { id: 'shortest', label: 'Shortest' },
                ] as const
              ).map((dm) => (
                <button
                  key={dm.id}
                  type="button"
                  disabled={dm.id === 'slotB' && !slotB}
                  onClick={() => setDurationMode(dm.id)}
                  className={`py-1 rounded text-[9px] font-extrabold border ${
                    durationMode === dm.id
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                      : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                  } ${dm.id === 'slotB' && !slotB ? 'opacity-40 cursor-not-allowed' : ''}`}
                >
                  {dm.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live 3D Viewport Preview Transport */}
        <div className="p-2 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
          {characters.length > 0 && (
            <select
              value={resolvedCharId}
              onChange={(e) => setTargetCharId(e.target.value)}
              className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  Preview on: {c.name}
                </option>
              ))}
            </select>
          )}
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              disabled={!resolvedCharId}
              onClick={() => {
                if (!resolvedCharId) return;
                if (isPreviewing) {
                  onChangeMixPreview(null);
                } else {
                  onChangeMixPreview({
                    active: true,
                    characterId: resolvedCharId,
                    mixConfig: currentMixConfig,
                    playing: true,
                    timeNorm: 0,
                    loop: saveLoop,
                  });
                }
              }}
              className={`py-1.5 px-1.5 rounded-lg text-[9px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                isPreviewing ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
              } ${!resolvedCharId ? 'opacity-50' : ''}`}
            >
              {isPreviewing ? <Pause size={10} /> : <Play size={10} />}
              <span>{isPreviewing ? 'Stop' : 'Preview'}</span>
            </button>
            <button
              type="button"
              disabled={!isPreviewing}
              onClick={() =>
                mixPreview &&
                onChangeMixPreview({ ...mixPreview, playing: !mixPreview.playing })
              }
              className={`py-1.5 px-1.5 rounded-lg text-[9px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} ${
                !isPreviewing ? 'opacity-50' : ''
              }`}
            >
              {mixPreview?.playing ? <Pause size={10} /> : <Play size={10} />}
              <span>{mixPreview?.playing ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSaveLoop((v) => !v)}
              className={`py-1.5 px-1.5 rounded-lg text-[9px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                saveLoop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              <Repeat size={10} />
              <span>{saveLoop ? 'Loop' : '1x'}</span>
            </button>
          </div>
          {isPreviewing && mixPreview && (
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={mixPreview.timeNorm}
              onChange={(e) =>
                onChangeMixPreview({
                  ...mixPreview,
                  playing: false,
                  timeNorm: Number(e.target.value),
                })
              }
              className="w-full accent-[#F3C454] h-1.5"
            />
          )}
        </div>

        {/* Save New Mixed Animation & Category */}
        <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            Save As New Motion
          </div>
          <input
            type="text"
            value={saveName}
            onChange={(e) => {
              setNameEditedManually(true);
              setSaveName(e.target.value);
            }}
            placeholder="Name your mixed animation..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
          />
          <div className="grid grid-cols-3 gap-1">
            {MOTION_LIBRARY_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSaveCategory(c.id)}
                className={`py-1 px-1 rounded text-[9px] font-extrabold border inline-flex items-center justify-center gap-1 ${
                  saveCategory === c.id
                    ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                    : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c.accent }} />
                <span>{c.label}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => void saveBakedPreset()}
              className={`py-2 px-2 rounded-xl text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <Save size={12} />
              <span>Save Motion</span>
            </button>
            <button
              type="button"
              disabled={!resolvedCharId}
              onClick={() => {
                void (async () => {
                  const saved = await saveBakedPreset();
                  if (saved && resolvedCharId) {
                    onAddMixedToTimeline(resolvedCharId, saved);
                  }
                })();
              }}
              className={`py-2 px-2 rounded-xl text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN} ${
                !resolvedCharId ? 'opacity-50' : ''
              }`}
            >
              <Plus size={12} />
              <span>Save &amp; Add</span>
            </button>
          </div>
          {statusMsg && (
            <div className="text-[10px] font-semibold text-emerald-900 dark:text-[#F3C454] text-center">
              {statusMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
