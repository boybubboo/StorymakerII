import React, { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ChevronDown,
  Eye,
  EyeOff,
  Hand,
  KeyRound,
  Link2,
  Lock,
  Move,
  Palette,
  Plus,
  RotateCcw,
  RotateCw,
  Scale3d,
  Send,
  Sparkles,
  Trash2,
  Unlink,
  Unlock,
  Wind,
  Zap,
} from 'lucide-react';
import type {
  AudioClipMeta,
  CustomClipSlot,
  StoryAttachJoint,
  StoryCollisionTriggerRule,
  StoryHandPose,
  StoryMaterialFinish,
  StoryPropPhysicsSettings,
  StorySceneItem,
  StorySceneState,
  StorySecondaryMotionSettings,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  clampNum,
  evaluateItemAttachmentAtTime,
  STORY_ATTACH_JOINTS,
  STORY_EXPRESSION_PRESETS,
} from '../storyHelpers';
import { getActiveTargetLayer } from '../storyLayerCurveHelpers';
import { normalizeStoryHandGripValue } from './StoryHandGripControllerCard';
import { MOTION_SLOTS, SliderNumericPair, TEXTURE_FINISHES } from './StoryRightShared';

export interface StoryRightObjectSectionProps {
  sceneState: StorySceneState;
  sceneItem: StorySceneItem;
  playhead: number;
  characters: StorySceneItem[];
  nonAudioTargets: StorySceneItem[];
  audioClips: AudioClipMeta[];
  smoothStrength: number;
  onChangeSmoothStrength: (next: number) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onKeyAttachObject?: (
    itemId: string,
    parentItemId: string,
    attachJoint: StoryAttachJoint,
    fitOverride?: {
      localPosition?: [number, number, number];
      localRotationDeg?: [number, number, number];
      scale?: [number, number, number];
    }
  ) => void;
  onDetachObjectAtPlayhead?: (itemId: string, opts?: { withPhysicsThrow?: boolean }) => void;
  onUpdateAttachmentOffset?: (
    itemId: string,
    patch: {
      localPosition?: [number, number, number];
      localRotationDeg?: [number, number, number];
      scale?: [number, number, number];
    }
  ) => void;
  onDeleteAttachmentKey?: (itemId: string, attachKeyId: string) => void;
  onKeyItemTransform?: (itemId: string) => void;
  onJumpToTime?: (tNorm: number) => void;
  onUpdateHandPose?: (
    charId: string,
    side: 'left' | 'right',
    pose: Partial<StoryHandPose>,
    mirrorOpposite?: boolean,
    options?: { forceKey?: boolean; ignoreSymmetry?: boolean }
  ) => void;
  onBakePropPhysics: (itemId: string) => void;
  onSmoothItemPath: (itemId: string, strength: number) => void;
  onDropItemToSurface?: (itemId: string) => void;
}

type TransformSubTab = 'move' | 'rotate' | 'scale';

const PHYSICS_PRESETS: {
  id: string;
  label: string;
  patch: Partial<StoryPropPhysicsSettings>;
}[] = [
  {
    id: 'drop',
    label: 'Drop',
    patch: { gravityScale: 1.0, bounciness: 0.3, friction: 0.6, throwSpeed: 0, throwAngleDeg: 0, spinRate: 45 },
  },
  {
    id: 'toss',
    label: 'Toss',
    patch: { gravityScale: 1.0, bounciness: 0.42, friction: 0.5, throwSpeed: 4.8, throwAngleDeg: 34, spinRate: 180 },
  },
  {
    id: 'bouncy',
    label: 'Bouncy',
    patch: { gravityScale: 1.0, bounciness: 0.82, friction: 0.2, throwSpeed: 3.6, throwAngleDeg: 28, spinRate: 220 },
  },
  {
    id: 'heavy',
    label: 'Heavy',
    patch: { gravityScale: 1.8, bounciness: 0.08, friction: 0.88, throwSpeed: 2.0, throwAngleDeg: 14, spinRate: 30 },
  },
  {
    id: 'float',
    label: 'Float',
    patch: { gravityScale: 0.08, bounciness: 0.25, friction: 0.2, throwSpeed: 1.4, throwAngleDeg: 12, spinRate: 40 },
  },
];

export const StoryRightObjectSection: React.FC<StoryRightObjectSectionProps> = ({
  sceneState,
  sceneItem,
  playhead,
  characters,
  nonAudioTargets,
  audioClips,
  smoothStrength,
  onChangeSmoothStrength,
  onUpdateSceneItem,
  onKeyAttachObject,
  onDetachObjectAtPlayhead,
  onUpdateAttachmentOffset,
  onDeleteAttachmentKey,
  onKeyItemTransform,
  onJumpToTime,
  onUpdateHandPose,
  onBakePropPhysics,
  onSmoothItemPath,
  onDropItemToSurface,
}) => {
  const durationSec = Math.max(0.5, sceneState.duration || 5);
  const attachState = useMemo(
    () => evaluateItemAttachmentAtTime(sceneItem, playhead),
    [sceneItem, playhead]
  );
  const isAttachedNow = Boolean(attachState.parentItemId);

  const [selectedCharId, setSelectedCharId] = useState<string>(
    () => attachState.parentItemId ?? characters[0]?.id ?? ''
  );
  const [selectedJoint, setSelectedJoint] = useState<StoryAttachJoint>(
    () => attachState.attachJoint ?? 'rightHand'
  );

  // Sync draft dropdowns when item's active attachment changes
  const effectiveCharId =
    attachState.parentItemId ??
    (characters.some((c) => c.id === selectedCharId) ? selectedCharId : characters[0]?.id ?? '');
  const effectiveJoint: StoryAttachJoint = attachState.parentItemId
    ? attachState.attachJoint
    : selectedJoint;

  const [fitTab, setFitTab] = useState<TransformSubTab>('move');
  const [worldTab, setWorldTab] = useState<TransformSubTab>('move');
  const [uniformScale, setUniformScale] = useState(true);

  const phys: StoryPropPhysicsSettings = sceneItem.propPhysics ?? {
    mode: 'static',
    gravityScale: 1.0,
    bounciness: 0.42,
    friction: 0.55,
    throwSpeed: 4.2,
    throwAngleDeg: 30,
    throwYawDeg: 0,
    spinRate: 140,
  };
  const isDynamic = phys.mode === 'dynamic';

  // Progressive disclosure — keep the panel calm and uncluttered
  const [openTransform, setOpenTransform] = useState(!isAttachedNow);
  const [openPhysics, setOpenPhysics] = useState(isDynamic);
  const [openAppearance, setOpenAppearance] = useState(false);
  const [openMotionTriggers, setOpenMotionTriggers] = useState(false);

  const [newRuleTargetId, setNewRuleTargetId] = useState('');
  const [newRuleActionKind, setNewRuleActionKind] = useState<'motion' | 'expression' | 'sound'>('expression');
  const [newRuleMotionSlot, setNewRuleMotionSlot] = useState<CustomClipSlot>('jump');
  const [newRuleExpressionId, setNewRuleExpressionId] = useState('surprised');
  const [newRuleAudioId, setNewRuleAudioId] = useState('');

  const activeFitPos: [number, number, number] =
    attachState.localPosition ?? sceneItem.position;
  const activeFitRot: [number, number, number] =
    attachState.localRotationDeg ?? sceneItem.rotationDeg;
  const activeFitScale: [number, number, number] =
    attachState.scale ?? sceneItem.scale;

  const updateFit = (patch: {
    localPosition?: [number, number, number];
    localRotationDeg?: [number, number, number];
    scale?: [number, number, number];
  }) => {
    if (onUpdateAttachmentOffset) {
      onUpdateAttachmentOffset(sceneItem.id, patch);
    } else {
      onUpdateSceneItem(sceneItem.id, {
        ...(patch.localPosition ? { position: patch.localPosition } : {}),
        ...(patch.localRotationDeg ? { rotationDeg: patch.localRotationDeg } : {}),
        ...(patch.scale ? { scale: patch.scale } : {}),
      });
    }
  };

  const updatePhys = (patch: Partial<StoryPropPhysicsSettings>) =>
    onUpdateSceneItem(sceneItem.id, { propPhysics: { ...phys, ...patch } });

  const sortedAttachKeys = useMemo(
    () => [...(sceneItem.attachmentKeys ?? [])].sort((a, b) => a.time - b.time),
    [sceneItem.attachmentKeys]
  );

  const attachedCharName = useMemo(() => {
    if (!attachState.parentItemId) return null;
    return characters.find((c) => c.id === attachState.parentItemId)?.name ?? 'Character';
  }, [attachState.parentItemId, characters]);

  const attachedJointMeta = useMemo(
    () => STORY_ATTACH_JOINTS.find((j) => j.id === effectiveJoint),
    [effectiveJoint]
  );

  const handleAttachNow = (targetCharId: string, targetJoint: StoryAttachJoint) => {
    if (!targetCharId) return;
    const spec = STORY_ATTACH_JOINTS.find((j) => j.id === targetJoint);
    const defaultOff: [number, number, number] = spec?.defaultOffset
      ? [...spec.defaultOffset]
      : [0, 0, 0];
    if (onKeyAttachObject) {
      onKeyAttachObject(sceneItem.id, targetCharId, targetJoint, {
        localPosition: isAttachedNow && targetJoint === attachState.attachJoint ? activeFitPos : defaultOff,
        localRotationDeg: isAttachedNow && targetJoint === attachState.attachJoint ? activeFitRot : [0, 0, 0],
        scale: activeFitScale,
      });
    } else {
      onUpdateSceneItem(sceneItem.id, {
        parentItemId: targetCharId,
        attachJoint: targetJoint,
        position: defaultOff,
        rotationDeg: [0, 0, 0],
      });
    }
  };

  const renderAxisSliders = (
    tab: TransformSubTab,
    pos: [number, number, number],
    rot: [number, number, number],
    scl: [number, number, number],
    isLocalFit: boolean,
    onCommit: (next: {
      pos?: [number, number, number];
      rot?: [number, number, number];
      scl?: [number, number, number];
    }) => void
  ) => {
    if (tab === 'move') {
      const span = isLocalFit ? 0.9 : 8;
      const step = isLocalFit ? 0.01 : 0.05;
      const labels = isLocalFit
        ? (['Left / Right (X)', 'Up / Down (Y)', 'Fwd / Back (Z)'] as const)
        : (['Position X', 'Position Y', 'Position Z'] as const);
      return (
        <div className="space-y-2">
          {([0, 1, 2] as const).map((idx) => {
            const center = isLocalFit ? 0 : Math.round(pos[idx] / 4) * 4;
            const min = isLocalFit ? -span : center - span;
            const max = isLocalFit ? span : center + span;
            return (
              <SliderNumericPair
                key={idx}
                label={labels[idx]}
                value={pos[idx]}
                min={min}
                max={max}
                step={step}
                unit="m"
                onChange={(val) => {
                  const next: [number, number, number] = [pos[0], pos[1], pos[2]];
                  next[idx] = Number(val.toFixed(isLocalFit ? 3 : 2));
                  onCommit({ pos: next });
                }}
              />
            );
          })}
        </div>
      );
    }

    if (tab === 'rotate') {
      const labels = ['Tilt X (Pitch)', 'Turn Y (Yaw)', 'Roll Z'] as const;
      return (
        <div className="space-y-2">
          {([0, 1, 2] as const).map((idx) => (
            <SliderNumericPair
              key={idx}
              label={labels[idx]}
              value={clampNum(rot[idx], -180, 180)}
              min={-180}
              max={180}
              step={1}
              unit="°"
              onChange={(val) => {
                const next: [number, number, number] = [rot[0], rot[1], rot[2]];
                next[idx] = Number(val.toFixed(1));
                onCommit({ rot: next });
              }}
            />
          ))}
        </div>
      );
    }

    const avgScale = Number(((scl[0] + scl[1] + scl[2]) / 3).toFixed(2));
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
            Proportional Scale
          </span>
          <button
            type="button"
            onClick={() => setUniformScale((v) => !v)}
            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition-colors ${
              uniformScale
                ? 'bg-[#2BB673]/25 border-[#2BB673] text-[#14653E] dark:text-[#4ADE80]'
                : 'bg-[#15251B] border-[#365B43] text-[#9CB0A3]'
            }`}
          >
            {uniformScale ? 'Locked (Uniform)' : 'Free X / Y / Z'}
          </button>
        </div>
        {uniformScale ? (
          <SliderNumericPair
            label="Uniform Size"
            value={avgScale}
            min={0.05}
            max={4}
            step={0.02}
            unit="×"
            onChange={(val) => {
              const s = Number(clampNum(val, 0.05, 10).toFixed(2));
              onCommit({ scl: [s, s, s] });
            }}
          />
        ) : (
          (['Width (X)', 'Height (Y)', 'Depth (Z)'] as const).map((lbl, idx) => (
            <SliderNumericPair
              key={lbl}
              label={lbl}
              value={scl[idx]}
              min={0.05}
              max={4}
              step={0.02}
              unit="×"
              onChange={(val) => {
                const next: [number, number, number] = [scl[0], scl[1], scl[2]];
                next[idx] = Number(clampNum(val, 0.05, 10).toFixed(2));
                onCommit({ scl: next });
              }}
            />
          ))
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* 1. OBJECT IDENTITY BAR */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={sceneItem.name}
            onChange={(e) => onUpdateSceneItem(sceneItem.id, { name: e.target.value })}
            aria-label="Object name"
            className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none py-0.5"
          />
          {onKeyItemTransform && (
            <button
              type="button"
              onClick={() => onKeyItemTransform(sceneItem.id)}
              title={`Key object transform at ${(playhead * durationSec).toFixed(2)}s`}
              className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <KeyRound size={10} />
              <span>+ Key</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onUpdateSceneItem(sceneItem.id, { visible: !sceneItem.visible })}
            title={sceneItem.visible ? 'Hide object' : 'Show object'}
            className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454]"
          >
            {sceneItem.visible ? <Eye size={12} /> : <EyeOff size={12} />}
          </button>
          <button
            type="button"
            onClick={() => onUpdateSceneItem(sceneItem.id, { locked: !sceneItem.locked })}
            title={sceneItem.locked ? 'Unlock object' : 'Lock object'}
            className={`p-1.5 rounded-lg border border-[#365B43] ${
              sceneItem.locked
                ? 'bg-[#3C2C0E] text-[#F3C454]'
                : 'bg-[#15251B] text-[#9CB0A3]'
            }`}
          >
            {sceneItem.locked ? <Lock size={12} /> : <Unlock size={12} />}
          </button>
        </div>

        {/* Quick Ground & Center Strip */}
        {!isAttachedNow && (
          <div className="flex items-center gap-1.5">
            {onDropItemToSurface && (
              <button
                type="button"
                onClick={() => onDropItemToSurface(sceneItem.id)}
                className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                title="Drop vertically to rest flush on terrain or prop below"
              >
                <ArrowDownToLine size={11} className="text-[#F3C454]" />
                <span>Drop to Surface</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onUpdateSceneItem(sceneItem.id, { position: [0, 0, 0] })}
              className={`py-1 px-2.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              title="Move object to stage center (0, 0, 0)"
            >
              Center
            </button>
          </div>
        )}
      </div>

      {/* 2. ATTACH OBJECT TO CHARACTER (TIMELINE-KEYED) */}
      <div
        className={`p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 space-y-2.5 transition-colors ${
          isAttachedNow ? 'border-[#2BB673]' : 'border-[#365B43]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Link2 size={12} />
            <span>Attach Object</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold truncate max-w-[165px] ${
              isAttachedNow
                ? 'bg-[#2BB673]/25 text-[#14653E] dark:text-[#4ADE80] border border-[#2BB673]/60'
                : 'bg-[#15251B] text-[#9CB0A3] border border-[#365B43]'
            }`}
          >
            {isAttachedNow
              ? `${attachedCharName} · ${attachedJointMeta?.shortLabel ?? effectiveJoint}`
              : 'Free in World'}
          </span>
        </div>

        {characters.length === 0 ? (
          <p className="text-[11px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
            Add a character to the scene to attach this object to their hand, head, back, waist, or legs.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="space-y-1 text-[10px] font-bold">
                <span className="text-slate-600 dark:text-[#9CB0A3]">Character</span>
                <select
                  value={effectiveCharId}
                  onChange={(e) => {
                    const nextChar = e.target.value;
                    setSelectedCharId(nextChar);
                    if (isAttachedNow && nextChar) {
                      handleAttachNow(nextChar, effectiveJoint);
                    }
                  }}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
                >
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-[10px] font-bold">
                <span className="text-slate-600 dark:text-[#9CB0A3]">Body Part</span>
                <select
                  value={effectiveJoint}
                  onChange={(e) => {
                    const nextJoint = e.target.value as StoryAttachJoint;
                    setSelectedJoint(nextJoint);
                    if (isAttachedNow && effectiveCharId) {
                      handleAttachNow(effectiveCharId, nextJoint);
                    }
                  }}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
                >
                  {STORY_ATTACH_JOINTS.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Keyed Attach / Detach / Throw Action Buttons */}
            {!isAttachedNow ? (
              <button
                type="button"
                disabled={!effectiveCharId}
                onClick={() => handleAttachNow(effectiveCharId, effectiveJoint)}
                className={`w-full py-1.5 px-2.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                <Link2 size={12} />
                <span>Attach &amp; Key at {(playhead * durationSec).toFixed(1)}s</span>
              </button>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => handleAttachNow(effectiveCharId, effectiveJoint)}
                  title={`Key attachment state at ${(playhead * durationSec).toFixed(2)}s`}
                  className={`py-1.5 px-1.5 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <KeyRound size={10} />
                  <span>Key Here</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDetachObjectAtPlayhead?.(sceneItem.id, { withPhysicsThrow: false })}
                  title="Detach into world space at this exact moment (no pop)"
                  className={`py-1.5 px-1.5 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  <Unlink size={10} />
                  <span>Detach</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpenPhysics(true);
                    onDetachObjectAtPlayhead?.(sceneItem.id, { withPhysicsThrow: true });
                  }}
                  title="Detach right here and launch out of character's hand with gravity & throw physics"
                  className={`py-1.5 px-1.5 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} text-[#F3C454]`}
                >
                  <Send size={10} />
                  <span>Throw</span>
                </button>
              </div>
            )}

            {/* Contextual One-Click Hand Grip Strip (only when attached to Left or Right Hand) */}
            {isAttachedNow &&
              onUpdateHandPose &&
              (effectiveJoint === 'leftHand' || effectiveJoint === 'rightHand') &&
              (() => {
                const targetChar = characters.find((c) => c.id === effectiveCharId);
                if (!targetChar) return null;
                const handSide: 'left' | 'right' =
                  effectiveJoint === 'leftHand' ? 'left' : 'right';
                const activeLayer = getActiveTargetLayer(targetChar);
                const handSource = activeLayer.handPoses ?? targetChar.handPoses;
                const handVal = normalizeStoryHandGripValue(handSource?.[handSide]);
                const curGrip = clampNum(handVal.fingerBend, 0, 1);
                const isWrapped = curGrip > 0.25;

                const applyGripAmount = (amount: number, forceKey: boolean) => {
                  const v = clampNum(amount, 0, 1);
                  if (v <= 0.02) {
                    onUpdateHandPose(
                      targetChar.id,
                      handSide,
                      {
                        fingerBend: 0,
                        thumbBend: 0,
                        indexBend: 0,
                        middleBend: 0,
                        ringBend: 0,
                        pinkyBend: 0,
                        splay: 0,
                        preset: 'open',
                      },
                      false,
                      { forceKey, ignoreSymmetry: true }
                    );
                    return;
                  }
                  // Natural sculpted grip: thumb slightly softer, pinky slightly tighter
                  onUpdateHandPose(
                    targetChar.id,
                    handSide,
                    {
                      fingerBend: Number(v.toFixed(2)),
                      thumbBend: Number(clampNum(v * 0.78, 0, 1).toFixed(2)),
                      indexBend: Number(clampNum(v * 0.96, 0, 1).toFixed(2)),
                      middleBend: Number(clampNum(v * 1.02, 0, 1).toFixed(2)),
                      ringBend: Number(clampNum(v * 1.05, 0, 1).toFixed(2)),
                      pinkyBend: Number(clampNum(v * 1.08, 0, 1).toFixed(2)),
                      splay: -0.05,
                      preset: 'grip',
                    },
                    false,
                    { forceKey, ignoreSymmetry: true }
                  );
                };

                return (
                  <div className="p-2 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#0B1710] border border-[#365B43]/80 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                        <Hand size={11} />
                        <span>{handSide === 'left' ? 'Left' : 'Right'} Hand Grip</span>
                      </span>
                      <span className="text-[10px] font-mono tabular-nums font-extrabold text-slate-600 dark:text-[#9CB0A3]">
                        {isWrapped ? `${Math.round(curGrip * 100)}% Curled` : 'Open'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => applyGripAmount(0.78, true)}
                        title={`Curl ${targetChar.name}'s ${handSide} fingers around this object and key the grip at ${(
                          playhead * durationSec
                        ).toFixed(1)}s`}
                        className={`py-1 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                          isWrapped ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_YELLOW
                        }`}
                      >
                        <Hand size={11} />
                        <span>Wrap Fingers</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => applyGripAmount(0, true)}
                        title={`Relax ${targetChar.name}'s ${handSide} hand back to open and key at ${(
                          playhead * durationSec
                        ).toFixed(1)}s`}
                        className={`py-1 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                      >
                        <RotateCcw size={10} />
                        <span>Open Hand</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="text-[9.5px] font-bold text-slate-600 dark:text-[#9CB0A3] shrink-0">
                        Tightness
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={Math.round(curGrip * 100)}
                        onChange={(e) => applyGripAmount(Number(e.target.value) / 100, false)}
                        className="flex-1 accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                      />
                    </div>
                  </div>
                );
              })()}

            {/* Fine Placement Fit Sliders (Contextual: shown while attached so user places it just right!) */}
            {isAttachedNow && (
              <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#9CB0A3]">
                    Place on {attachedJointMeta?.shortLabel ?? 'Body'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const spec = STORY_ATTACH_JOINTS.find((j) => j.id === effectiveJoint);
                      updateFit({
                        localPosition: spec?.defaultOffset ? [...spec.defaultOffset] : [0, 0, 0],
                        localRotationDeg: [0, 0, 0],
                      });
                    }}
                    title="Reset placement offset & rotation for this body part"
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-[#9CB0A3] hover:text-[#F3C454]"
                  >
                    <RotateCcw size={10} />
                    <span>Reset Fit</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0B1710] border border-[#365B43]">
                  {(
                    [
                      { id: 'move', label: 'Move', Icon: Move },
                      { id: 'rotate', label: 'Rotate', Icon: RotateCw },
                      { id: 'scale', label: 'Scale', Icon: Scale3d },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFitTab(id)}
                      className={`py-1 rounded-md text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors ${
                        fitTab === id
                          ? 'bg-[#F3C454] text-[#171C18]'
                          : 'text-[#9CB0A3] hover:text-white'
                      }`}
                    >
                      <Icon size={10} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {renderAxisSliders(fitTab, activeFitPos, activeFitRot, activeFitScale, true, ({ pos, rot, scl }) => {
                  updateFit({
                    ...(pos ? { localPosition: pos } : {}),
                    ...(rot ? { localRotationDeg: rot } : {}),
                    ...(scl ? { scale: scl } : {}),
                  });
                })}
              </div>
            )}

            {/* Timeline Attachment Keys List */}
            {sortedAttachKeys.length > 0 && (
              <div className="pt-2 border-t border-[#365B43]/60 space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
                  Timeline Attach Keys ({sortedAttachKeys.length})
                </div>
                <div className="space-y-1 max-h-28 overflow-y-auto pr-0.5">
                  {sortedAttachKeys.map((k) => {
                    const isCurrent = attachState.activeKey?.id === k.id;
                    const cName = k.parentItemId
                      ? characters.find((c) => c.id === k.parentItemId)?.name ?? 'Char'
                      : null;
                    const jShort =
                      STORY_ATTACH_JOINTS.find((j) => j.id === k.attachJoint)?.shortLabel ??
                      k.attachJoint ??
                      '';
                    return (
                      <div
                        key={k.id}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10.5px] font-bold transition-colors ${
                          isCurrent
                            ? 'bg-[#1A3324] border-[#2BB673] text-white'
                            : 'bg-[#0B1710]/80 border-[#365B43]/70 text-[#CBE0D2]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onJumpToTime?.(k.time)}
                          className="flex-1 min-w-0 flex items-center gap-1.5 text-left truncate"
                          title="Click to jump playhead to this attachment key"
                        >
                          <span className="font-mono tabular-nums text-[#F3C454] shrink-0">
                            {(k.time * durationSec).toFixed(1)}s
                          </span>
                          {k.parentItemId ? (
                            <span className="inline-flex items-center gap-1 truncate text-[#4ADE80]">
                              <Link2 size={10} className="shrink-0" />
                              <span className="truncate">
                                {cName} · {jShort}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 truncate text-amber-300">
                              <Unlink size={10} className="shrink-0" />
                              <span>Detached</span>
                            </span>
                          )}
                        </button>
                        {onDeleteAttachmentKey && (
                          <button
                            type="button"
                            onClick={() => onDeleteAttachmentKey(sceneItem.id, k.id)}
                            title="Delete attachment key"
                            className="p-0.5 text-slate-400 hover:text-rose-400 shrink-0"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 3. WORLD TRANSFORM SLIDERS (MOVE / ROTATE / SCALE) */}
      <div className="rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenTransform((v) => !v)}
          className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#15251B]/50 transition-colors"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Move size={12} />
            <span>{isAttachedNow ? 'Base Transform' : 'Transform (Move · Rotate · Scale)'}</span>
          </span>
          <ChevronDown
            size={13}
            className={`text-[#9CB0A3] transition-transform ${openTransform ? 'rotate-180' : ''}`}
          />
        </button>

        {openTransform && (
          <div className="px-2.5 pb-2.5 pt-1 border-t border-[#365B43]/50 space-y-2.5">
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0B1710] border border-[#365B43]">
              {(
                [
                  { id: 'move', label: 'Move', Icon: Move },
                  { id: 'rotate', label: 'Rotate', Icon: RotateCw },
                  { id: 'scale', label: 'Scale', Icon: Scale3d },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setWorldTab(id)}
                  className={`py-1 rounded-md text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors ${
                    worldTab === id
                      ? 'bg-[#2BB673] text-[#052010]'
                      : 'text-[#9CB0A3] hover:text-white'
                  }`}
                >
                  <Icon size={10} />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {renderAxisSliders(
              worldTab,
              sceneItem.position,
              sceneItem.rotationDeg,
              sceneItem.scale,
              false,
              ({ pos, rot, scl }) => {
                onUpdateSceneItem(sceneItem.id, {
                  ...(pos ? { position: pos } : {}),
                  ...(rot ? { rotationDeg: rot } : {}),
                  ...(scl ? { scale: scl } : {}),
                });
              }
            )}

            <div className="flex items-center justify-end gap-1.5 pt-0.5">
              {worldTab === 'rotate' && (
                <button
                  type="button"
                  onClick={() => onUpdateSceneItem(sceneItem.id, { rotationDeg: [0, 0, 0] })}
                  className="text-[10px] font-bold text-[#9CB0A3] hover:text-[#F3C454] inline-flex items-center gap-1"
                >
                  <RotateCcw size={10} />
                  <span>Reset Rotation</span>
                </button>
              )}
              {worldTab === 'scale' && (
                <button
                  type="button"
                  onClick={() => onUpdateSceneItem(sceneItem.id, { scale: [1, 1, 1] })}
                  className="text-[10px] font-bold text-[#9CB0A3] hover:text-[#F3C454] inline-flex items-center gap-1"
                >
                  <RotateCcw size={10} />
                  <span>Reset 1×</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 4. PHYSICS & GRAVITY */}
      <div className="rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
        <div className="px-2.5 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setOpenPhysics((v) => !v)}
            className="flex-1 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] text-left"
          >
            <Zap size={12} />
            <span>Physics &amp; Gravity</span>
            <ChevronDown
              size={12}
              className={`text-[#9CB0A3] transition-transform ${openPhysics ? 'rotate-180' : ''}`}
            />
          </button>
          <div className="grid grid-cols-2 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => updatePhys({ mode: 'static' })}
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                !isDynamic ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
            >
              Static
            </button>
            <button
              type="button"
              onClick={() => {
                updatePhys({ mode: 'dynamic' });
                setOpenPhysics(true);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                isDynamic ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
            >
              Dynamic
            </button>
          </div>
        </div>

        {openPhysics && (
          <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#365B43]/50 space-y-2.5">
            {!isDynamic ? (
              <p className="text-[11px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
                Switch to <strong className="text-[#F3C454]">Dynamic</strong> to simulate gravity drops, hand throws, bounces, and rolling friction onto your timeline.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-5 gap-1">
                  {PHYSICS_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => updatePhys(p.patch)}
                      className="py-1 px-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-extrabold text-slate-900 dark:text-[#DCE8DC] transition-colors whitespace-nowrap"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <SliderNumericPair
                  label="Gravity"
                  value={phys.gravityScale}
                  min={0}
                  max={3}
                  step={0.05}
                  unit="×"
                  onChange={(gravityScale) => updatePhys({ gravityScale })}
                />
                <SliderNumericPair
                  label="Bounciness"
                  value={phys.bounciness}
                  min={0}
                  max={0.92}
                  step={0.02}
                  onChange={(bounciness) => updatePhys({ bounciness })}
                />
                <SliderNumericPair
                  label="Friction"
                  value={phys.friction}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(friction) => updatePhys({ friction })}
                />

                <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
                  <SliderNumericPair
                    label="Throw Speed"
                    value={phys.throwSpeed ?? 0}
                    min={0}
                    max={12}
                    step={0.2}
                    unit="m/s"
                    onChange={(throwSpeed) => updatePhys({ throwSpeed })}
                  />
                  {(phys.throwSpeed ?? 0) > 0.05 && (
                    <>
                      <SliderNumericPair
                        label="Launch Arc"
                        value={phys.throwAngleDeg ?? 28}
                        min={-30}
                        max={75}
                        step={1}
                        unit="°"
                        onChange={(throwAngleDeg) => updatePhys({ throwAngleDeg })}
                      />
                      <SliderNumericPair
                        label="Throw Direction"
                        value={phys.throwYawDeg ?? 0}
                        min={-180}
                        max={180}
                        step={5}
                        unit="°"
                        onChange={(throwYawDeg) => updatePhys({ throwYawDeg })}
                      />
                    </>
                  )}
                  <SliderNumericPair
                    label="Tumble Spin"
                    value={phys.spinRate ?? 90}
                    min={0}
                    max={360}
                    step={10}
                    unit="°/s"
                    onChange={(spinRate) => updatePhys({ spinRate })}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (isAttachedNow && onDetachObjectAtPlayhead) {
                      onDetachObjectAtPlayhead(sceneItem.id, { withPhysicsThrow: true });
                    } else {
                      onBakePropPhysics(sceneItem.id);
                    }
                  }}
                  className={`w-full py-1.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  {isAttachedNow ? <Send size={12} /> : <Sparkles size={12} />}
                  <span>
                    {isAttachedNow
                      ? `Detach & Throw at ${(playhead * durationSec).toFixed(1)}s`
                      : `Simulate & Bake from ${(playhead * durationSec).toFixed(1)}s`}
                  </span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* 5. APPEARANCE & MATERIAL (OPACITY, TINT, ROUGHNESS, FINISH) */}
      <div className="rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenAppearance((v) => !v)}
          className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#15251B]/50 transition-colors"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Palette size={12} />
            <span>Surface &amp; Opacity</span>
          </span>
          <ChevronDown
            size={13}
            className={`text-[#9CB0A3] transition-transform ${openAppearance ? 'rotate-180' : ''}`}
          />
        </button>

        {openAppearance && (
          <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#365B43]/50 space-y-2.5">
            <SliderNumericPair
              label="Opacity / Fade"
              value={Math.round((sceneItem.opacity ?? 1) * 100)}
              min={0}
              max={100}
              step={2}
              unit="%"
              onChange={(pct) =>
                onUpdateSceneItem(sceneItem.id, { opacity: clampNum(pct / 100, 0, 1) })
              }
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                Tint Color
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={sceneItem.styleTint ?? '#F3C454'}
                  onChange={(e) =>
                    onUpdateSceneItem(sceneItem.id, { styleTint: e.target.value })
                  }
                  className="w-7 h-7 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                />
                <span className="text-[10px] font-mono tabular-nums text-slate-600 dark:text-[#9CB0A3]">
                  {(sceneItem.styleTint ?? 'Default').toUpperCase()}
                </span>
                {sceneItem.styleTint && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSceneItem(sceneItem.id, { styleTint: undefined })
                    }
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[#9CB0A3] hover:text-white"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <SliderNumericPair
              label="Roughness / Matte"
              value={sceneItem.roughness ?? 0.65}
              min={0.05}
              max={1}
              step={0.05}
              onChange={(roughness) => onUpdateSceneItem(sceneItem.id, { roughness })}
            />

            <label className="block space-y-1 text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Texture Finish</span>
              <select
                value={sceneItem.textureStyle ?? 'default'}
                onChange={(e) =>
                  onUpdateSceneItem(sceneItem.id, {
                    textureStyle: e.target.value as StoryMaterialFinish,
                  })
                }
                className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
              >
                {TEXTURE_FINISHES.map((tex) => (
                  <option key={tex.id} value={tex.id}>
                    {tex.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </div>

      {/* 6. FOLLOW-THROUGH, PATH SMOOTH & COLLISION TRIGGERS (COLLAPSIBLE) */}
      <div className="rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
        <button
          type="button"
          onClick={() => setOpenMotionTriggers((v) => !v)}
          className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#15251B]/50 transition-colors"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Wind size={12} />
            <span>Sway &amp; Collision Triggers</span>
          </span>
          <ChevronDown
            size={13}
            className={`text-[#9CB0A3] transition-transform ${openMotionTriggers ? 'rotate-180' : ''}`}
          />
        </button>

        {openMotionTriggers && (
          <div className="px-2.5 pb-2.5 pt-1.5 border-t border-[#365B43]/50 space-y-3">
            {/* Follow-Through */}
            {(() => {
              const sec: StorySecondaryMotionSettings = sceneItem.secondaryMotion ?? {
                enabled: false,
                bounciness: 0.45,
                damping: 0.55,
                drag: 0.35,
              };
              const updateSec = (patch: Partial<StorySecondaryMotionSettings>) =>
                onUpdateSceneItem(sceneItem.id, { secondaryMotion: { ...sec, ...patch } });
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-black uppercase tracking-wider text-[#9CB0A3]">
                      Follow-Through Sway
                    </span>
                    <button
                      type="button"
                      onClick={() => updateSec({ enabled: !sec.enabled })}
                      className={`px-2 py-0.5 rounded text-[10px] font-black ${EMBOSSED_TAB_BASE} ${
                        sec.enabled ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      {sec.enabled ? 'On' : 'Off'}
                    </button>
                  </div>
                  {sec.enabled && (
                    <div className="space-y-2">
                      <SliderNumericPair
                        label="Bounciness"
                        value={sec.bounciness}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(bounciness) => updateSec({ bounciness })}
                      />
                      <SliderNumericPair
                        label="Damping"
                        value={sec.damping}
                        min={0.05}
                        max={1}
                        step={0.05}
                        onChange={(damping) => updateSec({ damping })}
                      />
                      <SliderNumericPair
                        label="Drag"
                        value={sec.drag}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(drag) => updateSec({ drag })}
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Path Smoothing */}
            {sceneItem.keyframes.length >= 3 && (
              <div className="pt-2 border-t border-[#365B43]/50 space-y-2">
                <SliderNumericPair
                  label="Smooth Path Strength"
                  value={smoothStrength}
                  min={0.05}
                  max={1}
                  step={0.05}
                  onChange={onChangeSmoothStrength}
                />
                <button
                  type="button"
                  onClick={() => onSmoothItemPath(sceneItem.id, smoothStrength)}
                  className={`w-full py-1.5 rounded-lg text-[10.5px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Sparkles size={11} className="text-[#F3C454]" />
                  <span>Smooth Keyframes ({sceneItem.keyframes.length})</span>
                </button>
              </div>
            )}

            {/* Collision Trigger Builder */}
            {nonAudioTargets.length > 1 && (() => {
              const otherTargets = nonAudioTargets.filter((t) => t.id !== sceneItem.id);
              const resolvedTargetId =
                newRuleTargetId && otherTargets.some((t) => t.id === newRuleTargetId)
                  ? newRuleTargetId
                  : otherTargets[0]?.id ?? '';
              const existingRules = sceneItem.collisionRules ?? [];
              return (
                <div className="pt-2 border-t border-[#365B43]/50 space-y-2">
                  <div className="text-[10.5px] font-black uppercase tracking-wider text-[#9CB0A3]">
                    Collision Trigger
                  </div>
                  <div className="space-y-1.5 text-[10px] font-bold">
                    <div className="flex items-center gap-1">
                      <span className="text-slate-600 dark:text-[#9CB0A3] shrink-0">When touches</span>
                      <select
                        value={resolvedTargetId}
                        onChange={(e) => setNewRuleTargetId(e.target.value)}
                        className="flex-1 min-w-0 px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                      >
                        {otherTargets.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={newRuleActionKind}
                        onChange={(e) =>
                          setNewRuleActionKind(e.target.value as 'motion' | 'expression' | 'sound')
                        }
                        className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                      >
                        <option value="expression">Expression</option>
                        <option value="motion">Motion Clip</option>
                        <option value="sound">Sound FX</option>
                      </select>
                      {newRuleActionKind === 'motion' && (
                        <select
                          value={newRuleMotionSlot}
                          onChange={(e) => setNewRuleMotionSlot(e.target.value as CustomClipSlot)}
                          className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                        >
                          {MOTION_SLOTS.map((m) => (
                            <option key={m.slot} value={m.slot}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {newRuleActionKind === 'expression' && (
                        <select
                          value={newRuleExpressionId}
                          onChange={(e) => setNewRuleExpressionId(e.target.value)}
                          className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                        >
                          {STORY_EXPRESSION_PRESETS.map((exp) => (
                            <option key={exp.id} value={exp.id}>
                              {exp.label}
                            </option>
                          ))}
                        </select>
                      )}
                      {newRuleActionKind === 'sound' && (
                        <select
                          value={newRuleAudioId || audioClips[0]?.id || ''}
                          onChange={(e) => setNewRuleAudioId(e.target.value)}
                          className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                        >
                          {audioClips.length === 0 ? (
                            <option value="">No Sound Clips</option>
                          ) : (
                            audioClips.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))
                          )}
                        </select>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!resolvedTargetId || (newRuleActionKind === 'sound' && audioClips.length === 0)}
                      onClick={() => {
                        const rule: StoryCollisionTriggerRule = {
                          id: `col_${uid()}`,
                          sourceItemId: sceneItem.id,
                          targetItemId: resolvedTargetId,
                          actionKind: newRuleActionKind,
                          motionSlot: newRuleActionKind === 'motion' ? newRuleMotionSlot : undefined,
                          expressionId: newRuleActionKind === 'expression' ? newRuleExpressionId : undefined,
                          audioClipId:
                            newRuleActionKind === 'sound'
                              ? newRuleAudioId || audioClips[0]?.id
                              : undefined,
                        };
                        onUpdateSceneItem(sceneItem.id, {
                          collisionRules: [...existingRules, rule],
                        });
                      }}
                      className={`w-full py-1 rounded-lg text-[10.5px] font-black inline-flex items-center justify-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                    >
                      <Plus size={11} />
                      <span>Add Trigger Rule</span>
                    </button>
                  </div>

                  {existingRules.length > 0 && (
                    <div className="space-y-1">
                      {existingRules.map((rule) => {
                        const targetName =
                          nonAudioTargets.find((t) => t.id === rule.targetItemId)?.name ?? 'Target';
                        return (
                          <div
                            key={rule.id}
                            className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-[#0B1710] border border-[#365B43] text-[10px]"
                          >
                            <span className="truncate text-[#CBE0D2]">
                              Hits <strong>{targetName}</strong> →{' '}
                              {rule.actionKind === 'motion'
                                ? rule.motionSlot
                                : rule.actionKind === 'expression'
                                ? rule.expressionId
                                : 'Sound FX'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSceneItem(sceneItem.id, {
                                  collisionRules: existingRules.filter((r) => r.id !== rule.id),
                                })
                              }
                              className="text-slate-400 hover:text-rose-400 shrink-0"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
};
