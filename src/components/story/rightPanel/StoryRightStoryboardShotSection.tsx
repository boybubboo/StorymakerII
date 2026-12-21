import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Film,
  KeyRound,
  Loader2,
  Maximize2,
  Move,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Sparkles,
  Square,
  Trash2,
  User,
} from 'lucide-react';
import type {
  StorySceneItem,
  StorySceneState,
  StoryShotActionCapsule,
  StoryShotCameraMode,
  StoryShotKeyCategory,
  StoryStoryboardShot,
  StoryStoryboardShotKey,
  StoryTransformTool,
  StoryWalkGaitSettings,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  STORY_EXPRESSION_PRESETS,
  STORY_MOTION_PRESETS,
} from '../storyHelpers';
import { PIN_LOCOMOTION_OPTIONS } from '../storyPinPathPlanner';
import { refineStoryboardShot } from '../storyStoryboarder';
import { DEFAULT_STORY_WALK_GAIT, getWalkGaitPresetById } from '../storyWalkGait';
import { SliderNumericPair } from './StoryRightShared';

interface StoryRightStoryboardShotSectionProps {
  sceneState: StorySceneState;
  shot: StoryStoryboardShot;
  allShots?: StoryStoryboardShot[];
  characters: StorySceneItem[];
  isPreviewingShot: boolean;
  loopPreviewShot?: boolean;
  onToggleLoopPreviewShot?: (loop: boolean) => void;
  onTogglePreviewShot: () => void;
  onCaptureShotThumb: (shotId: string) => void;
  onUpdateShot: (shotId: string, patch: Partial<StoryStoryboardShot>) => void;
  onClearShot?: (shotId: string) => void;
  onAddShotToTimeline?: (shotId: string) => void;
  previewShotProgress?: number;
  onPreviewShotProgressChange?: (t: number) => void;
  transformTool?: StoryTransformTool;
  onChangeTransformTool?: (tool: StoryTransformTool) => void;
  onOpenPinPathPlanner?: (charId: string, targetPropId?: string | null) => void;
  coreMotionBindings?: Record<string, import('../../../types/motion').CoreMotionSlotBinding>;
  customMotionLibrary?: import('../../../types/motion').CustomMotionPreset[];
  onOpenFullVisualBrowser?: () => void;
}

const KEY_COLOR_MAP: Record<StoryShotKeyCategory, { dot: string; badge: string; label: string }> = {
  camera: {
    dot: 'bg-[#38BDF8] border-[#0369A1]',
    badge: 'bg-[#0C2D42] text-[#38BDF8] border-[#38BDF8]/60',
    label: 'Camera',
  },
  movement: {
    dot: 'bg-[#4ADE80] border-[#15803D]',
    badge: 'bg-[#0F2E1D] text-[#4ADE80] border-[#4ADE80]/60',
    label: 'Move',
  },
  body: {
    dot: 'bg-[#F3C454] border-[#A16207]',
    badge: 'bg-[#32260B] text-[#F3C454] border-[#F3C454]/60',
    label: 'Body',
  },
};

function isLocoPreset(id: string): boolean {
  return (
    id === 'mot_walk' ||
    id === 'mot_walk_brisk' ||
    id === 'mot_run' ||
    id === 'mot_sprint'
  );
}

export const StoryRightStoryboardShotSection: React.FC<
  StoryRightStoryboardShotSectionProps
> = ({
  sceneState,
  shot,
  allShots,
  characters,
  isPreviewingShot,
  loopPreviewShot = false,
  onToggleLoopPreviewShot,
  onTogglePreviewShot,
  onCaptureShotThumb,
  onUpdateShot,
  onClearShot,
  onAddShotToTimeline,
  previewShotProgress = 0,
  onPreviewShotProgressChange,
  transformTool = 'move',
  onChangeTransformTool,
  onOpenPinPathPlanner,
  coreMotionBindings,
  customMotionLibrary,
  onOpenFullVisualBrowser,
}) => {
  const [refineText, setRefineText] = useState('');
  const [isRefining, setIsRefining] = useState(false);
  const [localScrubT, setLocalScrubT] = useState(0);
  const [expandedCapIds, setExpandedCapIds] = useState<Record<string, boolean>>({});
  const [bakedFlash, setBakedFlash] = useState(false);

  const fps = Math.max(12, Math.min(60, sceneState.fps ?? 24));
  const totalFrames = Math.max(1, Math.round(shot.durationSec * fps));
  const scrubT = onPreviewShotProgressChange ? previewShotProgress : localScrubT;
  const setScrubT = (t: number) => {
    const clamped = Math.max(0, Math.min(1, Number(t.toFixed(3))));
    if (onPreviewShotProgressChange) onPreviewShotProgressChange(clamped);
    else setLocalScrubT(clamped);
  };

  const activeChar =
    characters.find((c) => c.id === shot.characterId) ?? characters[0] ?? null;

  // Ensure action capsules list is easy to edit (auto-wraps legacy single motionPresetId when adding)
  const actions: StoryShotActionCapsule[] =
    shot.actions && shot.actions.length > 0
      ? shot.actions
      : [
          {
            id: `cap_default_${shot.id}`,
            motionPresetId: shot.motionPresetId,
            durationSec: shot.durationSec,
            speed: shot.motionSpeed,
            walkDirection: shot.walkDirection ?? 'forward',
            walkStyle: shot.walkStyle ?? 'casual',
            walkGait: shot.walkGait,
            stepOverLeft: shot.stepOverLeft ?? 0,
            stepOverRight: shot.stepOverRight ?? 0,
            autoSyncWalkPace: shot.autoSyncWalkPace !== false,
            sitBlendStart: shot.sitBlendStart,
            sitBlendEnd: shot.sitBlendEnd,
            headTurnLRDeg: shot.headTurnLRDeg ?? 0,
            headTiltLRDeg: shot.headTiltLRDeg ?? 0,
            expressionId: shot.expressionId,
          },
        ];

  const commitActions = (nextActions: StoryShotActionCapsule[], syncDuration = false) => {
    const first = nextActions[0];
    const sumDur = Number(
      nextActions.reduce((acc, a) => acc + Math.max(0.3, a.durationSec), 0).toFixed(2)
    );
    onUpdateShot(shot.id, {
      actions: nextActions,
      ...(first
        ? {
            motionPresetId: first.motionPresetId,
            customMotionPresetId: first.customMotionPresetId,
            motionSpeed: first.speed,
            walkDirection: first.walkDirection,
            walkStyle: first.walkStyle,
            walkGait: first.walkGait,
            stepOverLeft: first.stepOverLeft,
            stepOverRight: first.stepOverRight,
            autoSyncWalkPace: first.autoSyncWalkPace,
            sitBlendStart: first.sitBlendStart,
            sitBlendEnd: first.sitBlendEnd,
            headTurnLRDeg: first.headTurnLRDeg,
            headTiltLRDeg: first.headTiltLRDeg,
          }
        : {}),
      ...(syncDuration && sumDur >= 0.8 ? { durationSec: Math.min(20, sumDur) } : {}),
    });
  };

  const updateCapsule = (capId: string, patch: Partial<StoryShotActionCapsule>, syncDur = false) => {
    const next = actions.map((a) => (a.id === capId ? { ...a, ...patch } : a));
    commitActions(next, syncDur);
  };

  const addCapsule = (presetId = 'mot_walk', direction: 'forward' | 'backward' = 'forward') => {
    const newCap: StoryShotActionCapsule = {
      id: `cap_${uid()}`,
      motionPresetId: presetId,
      durationSec: presetId === 'mot_sit' ? 1.8 : 2.0,
      speed: 1.0,
      walkDirection: direction,
      walkStyle: 'casual',
      autoSyncWalkPace: true,
      sitBlendStart: presetId === 'mot_sit' ? 0 : undefined,
      sitBlendEnd: presetId === 'mot_sit' ? 1 : undefined,
      headTurnLRDeg: 0,
      headTiltLRDeg: 0,
    };
    setExpandedCapIds((prev) => ({ ...prev, [newCap.id]: true }));
    commitActions([...actions, newCap], true);
  };

  const removeCapsule = (capId: string) => {
    if (actions.length <= 1) return;
    commitActions(
      actions.filter((a) => a.id !== capId),
      true
    );
  };

  const moveCapsule = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= actions.length) return;
    const next = [...actions];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    commitActions(next);
  };

  const handleClearShot = () => {
    if (onClearShot) {
      onClearShot(shot.id);
      return;
    }
    const cleanCap: StoryShotActionCapsule = {
      id: `cap_${uid()}`,
      motionPresetId: 'mot_idle',
      durationSec: shot.durationSec,
      speed: 1.0,
      walkDirection: 'forward',
      autoSyncWalkPace: true,
      sitBlendStart: 0,
      sitBlendEnd: 0,
      headTurnLRDeg: 0,
      headTiltLRDeg: 0,
    };
    onUpdateShot(shot.id, {
      actions: [cleanCap],
      motionPresetId: 'mot_idle',
      motionSpeed: 1.0,
      walkDirection: 'forward',
      walkGait: undefined,
      stepOverLeft: 0,
      stepOverRight: 0,
      sitBlendStart: 0,
      sitBlendEnd: 0,
      headTurnLRDeg: 0,
      headTiltLRDeg: 0,
      shotKeys: [],
    });
    setScrubT(0);
  };

  const handleAddKey = (category: StoryShotKeyCategory) => {
    const existing = shot.shotKeys ?? [];
    const filtered = existing.filter(
      (k) => !(Math.abs(k.t - scrubT) < 0.025 && (k.category ?? 'body') === category)
    );
    const activeCam =
      sceneState.cameras.find((c) => c.id === (shot.cameraId ?? sceneState.activeCameraId)) ??
      sceneState.cameras[0];

    const keyObj: StoryStoryboardShotKey = {
      id: `skey_${uid()}`,
      t: scrubT,
      category,
    };
    if (category === 'camera' && activeCam) {
      keyObj.cameraPos = [...activeCam.position];
      keyObj.cameraTarget = [...activeCam.target];
    } else if (category === 'movement' && activeChar) {
      keyObj.position = [...activeChar.position];
      keyObj.rotationDeg = [...activeChar.rotationDeg];
    } else {
      const cap = actions[0];
      keyObj.sitBlend =
        scrubT < 0.5
          ? cap?.sitBlendStart ?? shot.sitBlendStart ?? (shot.motionPresetId === 'mot_sit' ? 1 : 0)
          : cap?.sitBlendEnd ?? shot.sitBlendEnd ?? (shot.motionPresetId === 'mot_sit' ? 1 : 0);
      keyObj.headTurnLRDeg = cap?.headTurnLRDeg ?? shot.headTurnLRDeg ?? 0;
      keyObj.headTiltLRDeg = cap?.headTiltLRDeg ?? shot.headTiltLRDeg ?? 0;
      keyObj.stepOverLeft = cap?.stepOverLeft ?? shot.stepOverLeft ?? 0;
      keyObj.stepOverRight = cap?.stepOverRight ?? shot.stepOverRight ?? 0;
    }

    onUpdateShot(shot.id, {
      shotKeys: [...filtered, keyObj].sort((a, b) => a.t - b.t),
    });
  };

  const handleRefine = async () => {
    const instr = refineText.trim();
    if (!instr) return;
    setIsRefining(true);
    try {
      const updated = await refineStoryboardShot(shot, instr, sceneState, allShots, {
        coreMotionBindings,
        customMotionLibrary,
      });
      onUpdateShot(shot.id, updated);
      setRefineText('');
    } finally {
      setIsRefining(false);
    }
  };

  const adjustDuration = (deltaSec: number) => {
    const next = Math.max(0.5, Math.min(20, Number((shot.durationSec + deltaSec).toFixed(2))));
    onUpdateShot(shot.id, { durationSec: next });
  };

  return (
    <div className="space-y-3">
      {/* 1. Header + Clear Shot + Preview + Add to Timeline */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Film size={13} className="text-[#F3C454] shrink-0" />
            <span className="text-xs font-black truncate text-slate-900 dark:text-white">
              {shot.title}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearShot}
            className="px-2 py-0.5 rounded-md bg-[#2A1B1B] border border-[#F2545B]/50 text-[#FCA5A5] text-[9px] font-black inline-flex items-center gap-1 hover:bg-[#3F2020] shrink-0"
            title="Clear this shot's actions & keys while keeping its slot and timeline window"
          >
            <RotateCcw size={9} />
            <span>Clear Shot</span>
          </button>
        </div>

        <input
          type="text"
          value={shot.title}
          onChange={(e) => onUpdateShot(shot.id, { title: e.target.value })}
          className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
        />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onTogglePreviewShot}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              isPreviewingShot ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            {isPreviewingShot ? <Square size={11} /> : <Play size={11} />}
            <span>{isPreviewingShot ? 'Stop Preview' : 'Preview Shot'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onAddShotToTimeline?.(shot.id);
              setBakedFlash(true);
              setTimeout(() => setBakedFlash(false), 1400);
            }}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            title="Bake this shot's actions, keys, and camera into its timeline window"
          >
            <CheckCircle2 size={11} />
            <span>{bakedFlash ? 'Added!' : 'Add to Timeline'}</span>
          </button>
        </div>

        {/* Universal Transform Tools Bar */}
        {onChangeTransformTool && (
          <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#365B43]/40">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
              Viewport Tool
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  ['move', Move, 'Move selected (character, prop, pin, or camera)'],
                  ['rotate', RotateCw, 'Rotate selected'],
                  ['scale', Maximize2, 'Scale selected'],
                ] as const
              ).map(([toolId, Icon, tip]) => (
                <button
                  key={toolId}
                  type="button"
                  onClick={() => onChangeTransformTool(toolId)}
                  title={tip}
                  className={`px-2 py-1 rounded text-[9px] font-black inline-flex items-center gap-1 border ${
                    transformTool === toolId
                      ? 'bg-[#F3C454] text-[#07140C] border-[#B48A22]'
                      : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#9CB0A3] border-[#365B43]'
                  }`}
                >
                  <Icon size={10} />
                  <span className="capitalize">{toolId}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => onCaptureShotThumb(shot.id)}
                title="Capture shot thumbnail"
                className="px-1.5 py-1 rounded text-[9px] font-black bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#9CB0A3] border border-[#365B43] hover:text-white"
              >
                <Camera size={10} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 2. Exact Shot Length + Color-Coded Mini Shot Timeline Scrubber */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Shot Timeline
            </span>
            {onToggleLoopPreviewShot && (
              <label className="flex items-center gap-1 text-[9px] font-bold text-slate-600 dark:text-[#9CB0A3] cursor-pointer">
                <input
                  type="checkbox"
                  checked={loopPreviewShot}
                  onChange={(e) => onToggleLoopPreviewShot(e.target.checked)}
                  className="accent-[#F3C454]"
                />
                <span>Loop</span>
              </label>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => adjustDuration(-0.5)}
              className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-bold text-[#9CB0A3] hover:text-white"
            >
              -0.5s
            </button>
            <input
              type="number"
              min={0.5}
              max={20}
              step={0.1}
              value={shot.durationSec}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0.5 && v <= 20) {
                  onUpdateShot(shot.id, { durationSec: Number(v.toFixed(2)) });
                }
              }}
              className="w-14 px-1.5 py-0.5 rounded bg-[#0B1710] border border-[#365B43] text-[10px] font-mono font-bold text-[#4ADE80] text-center"
            />
            <button
              type="button"
              onClick={() => adjustDuration(0.5)}
              className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-bold text-[#9CB0A3] hover:text-white"
            >
              +0.5s
            </button>
            <button
              type="button"
              onClick={() => adjustDuration(5 / fps)}
              className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-bold text-[#9CB0A3] hover:text-white"
              title="Add 5 frames"
            >
              +5f
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-[9px] font-mono text-slate-600 dark:text-[#9CB0A3]">
          <span>
            {(scrubT * shot.durationSec).toFixed(2)}s / {shot.durationSec.toFixed(1)}s
          </span>
          <span>
            {Math.round(scrubT * totalFrames)}f / {totalFrames}f ({fps}fps)
          </span>
        </div>

        {/* Scrubber Track + Color-Coded Key Diamonds */}
        <div className="relative">
          <input
            type="range"
            min={0}
            max={1}
            step={0.005}
            value={scrubT}
            onChange={(e) => setScrubT(Number(e.target.value))}
            className="w-full accent-[#F3C454] h-1.5 cursor-pointer"
          />
          {(shot.shotKeys ?? []).length > 0 && (
            <div className="relative h-3 mt-0.5">
              {(shot.shotKeys ?? []).map((sk) => {
                const cat: StoryShotKeyCategory = sk.category ?? 'body';
                const col = KEY_COLOR_MAP[cat];
                return (
                  <button
                    key={sk.id}
                    type="button"
                    onClick={() => setScrubT(sk.t)}
                    style={{ left: `${Math.round(sk.t * 100)}%` }}
                    className={`absolute -translate-x-1/2 w-2.5 h-2.5 rotate-45 border hover:scale-125 transition ${col.dot}`}
                    title={`${col.label} Key @ ${(sk.t * shot.durationSec).toFixed(2)}s`}
                  />
                );
              })}
            </div>
          )}
        </div>

        {/* Color-Coded Key Capture Buttons */}
        <div className="flex items-center justify-between gap-1 pt-0.5">
          <div className="flex items-center gap-1">
            {(['camera', 'movement', 'body'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleAddKey(cat)}
                className={`px-1.5 py-0.5 rounded border text-[9px] font-black inline-flex items-center gap-0.5 hover:opacity-90 ${KEY_COLOR_MAP[cat].badge}`}
              >
                <KeyRound size={8} />
                <span>+ {KEY_COLOR_MAP[cat].label}</span>
              </button>
            ))}
          </div>
          {(shot.shotKeys?.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => onUpdateShot(shot.id, { shotKeys: [] })}
              className="text-[9px] font-bold text-[#9CB0A3] hover:text-[#F2545B]"
            >
              Clear ({shot.shotKeys!.length})
            </button>
          )}
        </div>
      </div>

      {/* 3. Cast & Target Prop */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          {characters.length > 0 && (
            <label className="block space-y-1 text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3] inline-flex items-center gap-1">
                <User size={10} /> Character
              </span>
              <select
                value={shot.characterId ?? ''}
                onChange={(e) => {
                  const c = characters.find((ch) => ch.id === e.target.value);
                  onUpdateShot(shot.id, {
                    characterId: c?.id ?? null,
                    characterName: c?.name ?? 'Character',
                  });
                }}
                className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {sceneState.items.some((i) => i.kind === 'object' && i.visible) && (
            <label className="block space-y-1 text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Target Prop</span>
              <select
                value={shot.targetPropId ?? ''}
                onChange={(e) => {
                  const p = sceneState.items.find((it) => it.id === e.target.value);
                  onUpdateShot(shot.id, {
                    targetPropId: p?.id ?? null,
                    targetPropName: p?.name ?? null,
                    propSide: p ? shot.propSide ?? 'front' : undefined,
                  });
                }}
                className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
              >
                <option value="">None</option>
                {sceneState.items
                  .filter((i) => i.kind === 'object' && i.visible)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>

        {shot.targetPropId && (
          <div className="p-2 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#15251B]/70 border border-[#365B43]/60 space-y-1.5">
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  ['onTop', 'On Top'],
                  ['front', 'Front'],
                  ['behind', 'Behind'],
                  ['left', 'Left'],
                  ['right', 'Right'],
                ] as const
              ).map(([side, label]) => {
                const active = (shot.propSide ?? 'front') === side;
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => onUpdateShot(shot.id, { propSide: side })}
                    className={`px-1 py-0.5 rounded text-[9px] font-bold border ${
                      active
                        ? 'bg-[#2E7D52] text-white border-[#1E5638]'
                        : 'bg-[#F3F8F1] dark:bg-[#0F1B14] text-slate-700 dark:text-[#9CB0A3] border-[#365B43]/50'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <SliderNumericPair
                label="Y"
                value={shot.propOffset?.[1] ?? 0}
                min={-1}
                max={1}
                step={0.02}
                onChange={(y) => {
                  const prev = shot.propOffset ?? [0, 0, 0];
                  onUpdateShot(shot.id, { propOffset: [prev[0], y, prev[2]] });
                }}
              />
              <SliderNumericPair
                label="Z"
                value={shot.propOffset?.[2] ?? 0}
                min={-1}
                max={1}
                step={0.02}
                onChange={(z) => {
                  const prev = shot.propOffset ?? [0, 0, 0];
                  onUpdateShot(shot.id, { propOffset: [prev[0], prev[1], z] });
                }}
              />
              <SliderNumericPair
                label="X"
                value={shot.propOffset?.[0] ?? 0}
                min={-1}
                max={1}
                step={0.02}
                onChange={(x) => {
                  const prev = shot.propOffset ?? [0, 0, 0];
                  onUpdateShot(shot.id, { propOffset: [x, prev[1], prev[2]] });
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 4. Compartmentalized Action Capsules Stack */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            Action Capsules ({actions.length})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => addCapsule('mot_walk', 'forward')}
              className="px-1.5 py-0.5 rounded bg-[#1E3527] border border-[#4ADE80]/50 text-[#4ADE80] text-[9px] font-black inline-flex items-center gap-0.5 hover:opacity-90"
            >
              <Plus size={9} /> Walk
            </button>
            <button
              type="button"
              onClick={() => addCapsule('mot_walk', 'backward')}
              className="px-1.5 py-0.5 rounded bg-[#1E3527] border border-[#4ADE80]/50 text-[#4ADE80] text-[9px] font-black inline-flex items-center gap-0.5 hover:opacity-90"
            >
              <Plus size={9} /> Back
            </button>
            <button
              type="button"
              onClick={() => addCapsule('mot_sit', 'forward')}
              className="px-1.5 py-0.5 rounded bg-[#32260B] border border-[#F3C454]/50 text-[#F3C454] text-[9px] font-black inline-flex items-center gap-0.5 hover:opacity-90"
            >
              <Plus size={9} /> Sit
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {actions.map((cap, idx) => {
            const expanded = expandedCapIds[cap.id] ?? idx === 0;
            const capLoco = isLocoPreset(cap.motionPresetId);
            const selectedCustomClip = cap.customMotionPresetId
              ? customMotionLibrary?.find((m) => m.id === cap.customMotionPresetId)
              : undefined;
            const capPresetLabel =
              selectedCustomClip?.name ??
              STORY_MOTION_PRESETS.find((m) => m.id === cap.motionPresetId)?.label ??
              cap.motionPresetId;
            const capGait: StoryWalkGaitSettings = {
              ...DEFAULT_STORY_WALK_GAIT,
              ...(cap.walkStyle ? getWalkGaitPresetById(cap.walkStyle)?.gait ?? {} : {}),
              ...(cap.walkGait ?? {}),
            };
            const updateCapGait = (patch: Partial<StoryWalkGaitSettings>) =>
              updateCapsule(cap.id, { walkGait: { ...(cap.walkGait ?? {}), ...patch } });

            return (
              <div
                key={cap.id}
                className="rounded-lg bg-[#E6F0E4]/80 dark:bg-[#15251B] border border-[#365B43] overflow-hidden"
              >
                {/* Capsule Header */}
                <div
                  onClick={() =>
                    setExpandedCapIds((prev) => ({ ...prev, [cap.id]: !expanded }))
                  }
                  className="px-2 py-1.5 flex items-center justify-between gap-1 cursor-pointer hover:bg-[#1E3527]/40"
                >
                  <div className="flex items-center gap-1 min-w-0">
                    {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    <span className="px-1 py-0.5 rounded bg-[#0B1710] text-[9px] font-black text-[#F3C454]">
                      #{idx + 1}
                    </span>
                    <span className="text-[11px] font-extrabold truncate text-slate-900 dark:text-white">
                      {capPresetLabel}
                      {capLoco && cap.walkDirection === 'backward' ? ' (Back)' : ''}
                    </span>
                  </div>
                  <div
                    className="flex items-center gap-0.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="text-[9px] font-mono font-bold text-[#4ADE80] mr-1">
                      {cap.durationSec.toFixed(1)}s
                    </span>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveCapsule(idx, -1)}
                      className="p-0.5 text-[#9CB0A3] hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp size={10} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === actions.length - 1}
                      onClick={() => moveCapsule(idx, 1)}
                      className="p-0.5 text-[#9CB0A3] hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown size={10} />
                    </button>
                    {actions.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeCapsule(cap.id)}
                        className="p-0.5 text-[#9CB0A3] hover:text-[#F2545B]"
                      >
                        <Trash2 size={10} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Capsule Body */}
                {expanded && (
                  <div className="px-2 pb-2 pt-1.5 border-t border-[#365B43]/50 space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="space-y-0.5 text-[9px] font-bold">
                        <span className="text-slate-600 dark:text-[#9CB0A3]">Motion</span>
                        <select
                          value={cap.motionPresetId}
                          onChange={(e) =>
                            updateCapsule(cap.id, { motionPresetId: e.target.value })
                          }
                          className="w-full px-1.5 py-1 rounded bg-[#F3F8F1] dark:bg-[#0B1710] border border-[#365B43] text-[11px] font-bold"
                        >
                          {STORY_MOTION_PRESETS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <SliderNumericPair
                        label="Length (s)"
                        value={cap.durationSec}
                        min={0.4}
                        max={12}
                        step={0.1}
                        unit="s"
                        onChange={(durationSec) => updateCapsule(cap.id, { durationSec }, true)}
                      />
                    </div>

                    {(() => {
                      const selectableClips = (customMotionLibrary ?? [])
                        .filter((clip) => !clip.isArchived || clip.id === cap.customMotionPresetId)
                        .sort(
                          (a, b) => Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))
                        );
                      if (selectableClips.length === 0 && !onOpenFullVisualBrowser) return null;
                      return (
                        <div className="flex items-end gap-1.5">
                          {selectableClips.length > 0 && (
                            <label className="flex-1 min-w-0 space-y-0.5 text-[9px] font-bold">
                              <span className="text-slate-600 dark:text-[#9CB0A3]">
                                Library Clip Variant ({selectableClips.length})
                              </span>
                              <select
                                value={cap.customMotionPresetId ?? ''}
                                onChange={(e) => {
                                  const clipId = e.target.value || undefined;
                                  const picked = clipId
                                    ? selectableClips.find((m) => m.id === clipId)
                                    : undefined;
                                  updateCapsule(cap.id, {
                                    customMotionPresetId: clipId,
                                    ...(picked && picked.duration > 0.25
                                      ? { durationSec: Number(Math.min(12, Math.max(0.4, picked.duration)).toFixed(2)) }
                                      : {}),
                                  }, Boolean(picked));
                                }}
                                className="w-full px-1.5 py-1 rounded bg-[#F3F8F1] dark:bg-[#0B1710] border border-[#365B43] text-[10px] font-bold truncate"
                              >
                                <option value="">
                                  Auto / Procedural ({STORY_MOTION_PRESETS.find((m) => m.id === cap.motionPresetId)?.label ?? cap.motionPresetId})
                                </option>
                                {selectableClips.map((clip) => {
                                  const moodStr =
                                    clip.aiMood && clip.aiMood !== 'neutral'
                                      ? ` · ${clip.aiMood}`
                                      : '';
                                  const roleStr = clip.aiActionRole ?? clip.slot;
                                  return (
                                    <option key={clip.id} value={clip.id}>
                                      {clip.isFavorite ? '★ ' : ''}
                                      {clip.name} ({roleStr}{moodStr} · {clip.duration.toFixed(1)}s)
                                    </option>
                                  );
                                })}
                              </select>
                            </label>
                          )}
                          {onOpenFullVisualBrowser && (
                            <button
                              type="button"
                              onClick={onOpenFullVisualBrowser}
                              title="Open Full Visual Motion Library & Sorter"
                              className="px-2 py-1 rounded bg-[#0B1710] border border-[#365B43] text-[10px] font-bold text-[#9CB0A3] hover:text-white whitespace-nowrap shrink-0"
                            >
                              Browse
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {capLoco ? (
                      <div className="space-y-2">
                        {/* Direction + Foot-Sync + Pin Path A->B */}
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            {(['forward', 'backward'] as const).map((dir) => (
                              <button
                                key={dir}
                                type="button"
                                onClick={() => updateCapsule(cap.id, { walkDirection: dir })}
                                className={`px-2 py-0.5 rounded text-[9px] font-black capitalize border ${
                                  (cap.walkDirection ?? 'forward') === dir
                                    ? 'bg-[#2E7D52] text-white border-[#1E5638]'
                                    : 'bg-[#0B1710] text-[#9CB0A3] border-[#365B43]'
                                }`}
                              >
                                {dir}
                              </button>
                            ))}
                          </div>
                          <label className="flex items-center gap-1 text-[9px] font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={cap.autoSyncWalkPace !== false}
                              onChange={(e) =>
                                updateCapsule(cap.id, { autoSyncWalkPace: e.target.checked })
                              }
                              className="accent-[#4ADE80]"
                            />
                            <span>Foot-Sync</span>
                          </label>
                        </div>

                        {/* Pin Path A -> B Wiring */}
                        <div className="flex items-center justify-between gap-1 p-1.5 rounded bg-[#0F1C14] border border-[#F3C454]/40">
                          <label className="flex items-center gap-1.5 text-[10px] font-bold text-[#F3C454] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(cap.usePinPath)}
                              onChange={(e) => {
                                const on = e.target.checked;
                                updateCapsule(cap.id, { usePinPath: on });
                                if (on && activeChar && onOpenPinPathPlanner) {
                                  onOpenPinPathPlanner(activeChar.id, shot.targetPropId ?? null);
                                }
                              }}
                              className="accent-[#F3C454]"
                            />
                            <Route size={11} />
                            <span>Path A → B (Yellow Line &amp; Pins)</span>
                          </label>
                          {activeChar && onOpenPinPathPlanner && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenPinPathPlanner(activeChar.id, shot.targetPropId ?? null)
                              }
                              className="px-1.5 py-0.5 rounded bg-[#F3C454] text-[#07140C] text-[9px] font-black"
                            >
                              Edit Pins
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="space-y-0.5 text-[9px] font-bold">
                            <span className="text-slate-600 dark:text-[#9CB0A3]">Walk Style</span>
                            <select
                              value={cap.walkStyle ?? 'casual'}
                              onChange={(e) =>
                                updateCapsule(cap.id, { walkStyle: e.target.value })
                              }
                              className="w-full px-1.5 py-1 rounded bg-[#0B1710] border border-[#365B43] text-[10px] font-bold"
                            >
                              {PIN_LOCOMOTION_OPTIONS.filter((o) => o.slot === 'walk').map((g) => (
                                <option key={g.id} value={g.gaitId ?? g.id}>
                                  {g.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <SliderNumericPair
                            label="Speed"
                            value={cap.speed}
                            min={0.4}
                            max={1.8}
                            step={0.05}
                            unit="x"
                            onChange={(speed) => updateCapsule(cap.id, { speed })}
                          />
                          <SliderNumericPair
                            label="Step Length"
                            value={capGait.stepLength}
                            min={0.4}
                            max={1.6}
                            step={0.05}
                            onChange={(stepLength) => updateCapGait({ stepLength })}
                          />
                          <SliderNumericPair
                            label="Bounce (Bob)"
                            value={capGait.bob}
                            min={0}
                            max={2.0}
                            step={0.05}
                            onChange={(bob) => updateCapGait({ bob })}
                          />
                          <SliderNumericPair
                            label="Slump ↔ Proud"
                            value={capGait.posture}
                            min={-1}
                            max={1}
                            step={0.05}
                            onChange={(posture) => updateCapGait({ posture })}
                          />
                          <SliderNumericPair
                            label="Knee Lift"
                            value={capGait.kneeLift}
                            min={0.4}
                            max={2.2}
                            step={0.05}
                            onChange={(kneeLift) => updateCapGait({ kneeLift })}
                          />
                          <SliderNumericPair
                            label="Step-Over L"
                            value={cap.stepOverLeft ?? 0}
                            min={0}
                            max={1}
                            step={0.05}
                            onChange={(stepOverLeft) => updateCapsule(cap.id, { stepOverLeft })}
                          />
                          <SliderNumericPair
                            label="Step-Over R"
                            value={cap.stepOverRight ?? 0}
                            min={0}
                            max={1}
                            step={0.05}
                            onChange={(stepOverRight) => updateCapsule(cap.id, { stepOverRight })}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-bold text-[#9CB0A3]">
                            Stand ↔ Sit Blend
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateCapsule(cap.id, { sitBlendStart: 0, sitBlendEnd: 1 })
                              }
                              className="px-1.5 py-0.5 rounded bg-[#0B1710] border border-[#365B43] text-[9px] font-bold text-[#9CB0A3] hover:text-white"
                            >
                              Stand→Sit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateCapsule(cap.id, { sitBlendStart: 1, sitBlendEnd: 0 })
                              }
                              className="px-1.5 py-0.5 rounded bg-[#0B1710] border border-[#365B43] text-[9px] font-bold text-[#9CB0A3] hover:text-white"
                            >
                              Sit→Stand
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <SliderNumericPair
                            label="Start Sit %"
                            value={Math.round(
                              (cap.sitBlendStart ?? (cap.motionPresetId === 'mot_sit' ? 1 : 0)) *
                                100
                            )}
                            min={0}
                            max={100}
                            step={5}
                            unit="%"
                            onChange={(pct) => updateCapsule(cap.id, { sitBlendStart: pct / 100 })}
                          />
                          <SliderNumericPair
                            label="End Sit %"
                            value={Math.round(
                              (cap.sitBlendEnd ?? (cap.motionPresetId === 'mot_sit' ? 1 : 0)) * 100
                            )}
                            min={0}
                            max={100}
                            step={5}
                            unit="%"
                            onChange={(pct) => updateCapsule(cap.id, { sitBlendEnd: pct / 100 })}
                          />
                        </div>
                      </div>
                    )}

                    {/* Head Turn / Tilt + Emotion inside capsule */}
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#365B43]/40">
                      <SliderNumericPair
                        label="Head Turn L/R"
                        value={cap.headTurnLRDeg ?? 0}
                        min={-65}
                        max={65}
                        step={1}
                        unit="°"
                        onChange={(headTurnLRDeg) => updateCapsule(cap.id, { headTurnLRDeg })}
                      />
                      <SliderNumericPair
                        label="Head Tilt L/R"
                        value={cap.headTiltLRDeg ?? 0}
                        min={-40}
                        max={40}
                        step={1}
                        unit="°"
                        onChange={(headTiltLRDeg) => updateCapsule(cap.id, { headTiltLRDeg })}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Emotion + Dialogue */}
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <label className="space-y-0.5 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Emotion</span>
            <select
              value={shot.expressionId}
              onChange={(e) => onUpdateShot(shot.id, { expressionId: e.target.value })}
              className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
            >
              {STORY_EXPRESSION_PRESETS.map((exp) => (
                <option key={exp.id} value={exp.id}>
                  {exp.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-0.5 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Dialogue</span>
            <input
              type="text"
              value={shot.dialogueText ?? ''}
              onChange={(e) => onUpdateShot(shot.id, { dialogueText: e.target.value })}
              placeholder="Optional line..."
              className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-[11px] font-medium"
            />
          </label>
        </div>
      </div>

      {/* 5. Single Camera Per Shot (Static | Manual | Auto Keep-Framing) */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-sky-900 dark:text-[#38BDF8] inline-flex items-center gap-1">
            <Camera size={11} /> Shot Camera (1 per Shot)
          </span>
        </div>

        <label className="block space-y-0.5 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Assigned Camera</span>
          <select
            value={shot.cameraId ?? ''}
            onChange={(e) =>
              onUpdateShot(shot.id, { cameraId: e.target.value || null })
            }
            className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
          >
            <option value="">Auto Stage Camera ({shot.cameraFraming})</option>
            {sceneState.cameras.map((cam) => (
              <option key={cam.id} value={cam.id}>
                {cam.name}
              </option>
            ))}
          </select>
        </label>

        {/* Camera Mode: Static | Manual | Auto Keep-Framing */}
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ['static', 'Static'],
              ['manual', 'Manual Key'],
              ['autoFollow', 'Auto Frame'],
            ] as [StoryShotCameraMode, string][]
          ).map(([mode, label]) => {
            const active = (shot.cameraMode ?? (shot.cameraFollow ? 'autoFollow' : 'static')) === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() =>
                  onUpdateShot(shot.id, {
                    cameraMode: mode,
                    cameraFollow: mode === 'autoFollow',
                  })
                }
                className={`py-1 px-1.5 rounded-lg text-[9px] font-black border ${
                  active
                    ? 'bg-[#0C4A6E] text-[#7DD3FC] border-[#38BDF8]'
                    : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#9CB0A3] border-[#365B43]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {!shot.cameraId && (
          <div className="grid grid-cols-3 gap-1.5">
            <label className="space-y-0.5 text-[9px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Framing</span>
              <select
                value={shot.cameraFraming}
                onChange={(e) =>
                  onUpdateShot(shot.id, {
                    cameraFraming: e.target.value as StoryStoryboardShot['cameraFraming'],
                    explicitCameraCut: true,
                  })
                }
                className="w-full px-1 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[10px] font-bold"
              >
                <option value="establishing">Establishing</option>
                <option value="wide">Wide</option>
                <option value="medium">Medium</option>
                <option value="mcu">Head &amp; Shoulders</option>
                <option value="closeup">Close-Up</option>
                <option value="extremeCloseup">Extreme CU</option>
                <option value="lowAngle">Low Angle</option>
              </select>
            </label>
            <label className="space-y-0.5 text-[9px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Angle</span>
              <select
                value={shot.cameraSide}
                onChange={(e) =>
                  onUpdateShot(shot.id, {
                    cameraSide: e.target.value as StoryStoryboardShot['cameraSide'],
                    explicitCameraCut: true,
                  })
                }
                className="w-full px-1 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[10px] font-bold"
              >
                <option value="front">Front</option>
                <option value="threeQuarter">3/4 View</option>
                <option value="side">Side</option>
                <option value="behind">Behind</option>
              </select>
            </label>
            <label className="space-y-0.5 text-[9px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Move</span>
              <select
                value={shot.cameraMove ?? (shot.cameraFollow ? 'follow' : 'static')}
                onChange={(e) => {
                  const move = e.target.value as NonNullable<StoryStoryboardShot['cameraMove']>;
                  onUpdateShot(shot.id, {
                    cameraMove: move,
                    cameraFollow: move === 'follow',
                    cameraMode: move === 'follow' ? 'autoFollow' : shot.cameraMode === 'manual' ? 'manual' : 'static',
                    explicitCameraCut: true,
                  });
                }}
                className="w-full px-1 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[10px] font-bold"
              >
                <option value="static">Static</option>
                <option value="follow">Follow</option>
                <option value="pushIn">Push In</option>
                <option value="pullOut">Pull Out</option>
              </select>
            </label>
          </div>
        )}

        {shot.cameraMode === 'manual' && (
          <button
            type="button"
            onClick={() => handleAddKey('camera')}
            className="w-full py-1.5 px-2 rounded-lg bg-[#0C2D42] border border-[#38BDF8]/60 text-[#38BDF8] text-[10px] font-black inline-flex items-center justify-center gap-1 hover:opacity-90"
          >
            <KeyRound size={10} />
            <span>Key Current Camera Position @ {(scrubT * shot.durationSec).toFixed(2)}s</span>
          </button>
        )}
      </div>

      {/* 6. Per-Shot AI Refine */}
      <div className="p-2 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border border-[#365B43] space-y-1.5">
        <div className="flex gap-1.5">
          <input
            type="text"
            value={refineText}
            onChange={(e) => setRefineText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleRefine();
            }}
            placeholder="AI refine note (e.g. 'close-up, smirk')..."
            className="flex-1 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-[11px] font-medium focus:outline-none focus:border-[#F3C454]"
          />
          <button
            type="button"
            disabled={isRefining || !refineText.trim()}
            onClick={() => void handleRefine()}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            {isRefining ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
            <span>Go</span>
          </button>
        </div>
      </div>
    </div>
  );
};
