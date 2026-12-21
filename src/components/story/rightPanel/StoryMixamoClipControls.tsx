import React, { useState } from 'react';
import {
  Anchor,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import type {
  StoryAnimLayerMask,
  StoryJointGroupId,
  StoryMotionChainStep,
  StoryMotionClipControls,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { SliderNumericPair } from './StoryRightShared';

const JOINT_GROUPS: Array<{
  id: StoryJointGroupId;
  label: string;
  section: 'core' | 'arms' | 'legs';
}> = [
  { id: 'hips', label: 'Hips / Pelvis', section: 'core' },
  { id: 'spine', label: 'Spine', section: 'core' },
  { id: 'chest', label: 'Chest', section: 'core' },
  { id: 'neck', label: 'Neck', section: 'core' },
  { id: 'head', label: 'Head', section: 'core' },
  { id: 'rightShoulder', label: 'Right Shoulder', section: 'arms' },
  { id: 'rightArm', label: 'Right Arm', section: 'arms' },
  { id: 'rightHand', label: 'Right Hand', section: 'arms' },
  { id: 'leftShoulder', label: 'Left Shoulder', section: 'arms' },
  { id: 'leftArm', label: 'Left Arm', section: 'arms' },
  { id: 'leftHand', label: 'Left Hand', section: 'arms' },
  { id: 'rightLeg', label: 'Right Leg', section: 'legs' },
  { id: 'leftLeg', label: 'Left Leg', section: 'legs' },
];

const MASK_DEFAULT_ACTIVE: Record<StoryAnimLayerMask, Set<StoryJointGroupId>> = {
  fullBody: new Set(JOINT_GROUPS.map((g) => g.id)),
  upperBody: new Set([
    'spine',
    'chest',
    'neck',
    'head',
    'leftShoulder',
    'leftArm',
    'leftHand',
    'rightShoulder',
    'rightArm',
    'rightHand',
  ]),
  armsOnly: new Set([
    'leftShoulder',
    'leftArm',
    'leftHand',
    'rightShoulder',
    'rightArm',
    'rightHand',
  ]),
  headFace: new Set(['neck', 'head']),
  legsOnly: new Set(['hips', 'leftLeg', 'rightLeg']),
};

const ISOLATION_PRESETS: Array<{
  label: string;
  mask: StoryAnimLayerMask;
  weights?: Partial<Record<StoryJointGroupId, number>>;
  lockRoot?: boolean;
}> = [
  { label: 'Full Body', mask: 'fullBody' },
  { label: 'Upper Body', mask: 'upperBody', lockRoot: true },
  { label: 'Arms Only', mask: 'armsOnly', lockRoot: true },
  {
    label: 'R-Arm + Torso',
    mask: 'upperBody',
    lockRoot: true,
    weights: {
      hips: 0,
      spine: 0.65,
      chest: 0.85,
      neck: 0.35,
      head: 0.2,
      rightShoulder: 1,
      rightArm: 1,
      rightHand: 1,
      leftShoulder: 0,
      leftArm: 0,
      leftHand: 0,
      leftLeg: 0,
      rightLeg: 0,
    },
  },
  {
    label: 'L-Arm + Torso',
    mask: 'upperBody',
    lockRoot: true,
    weights: {
      hips: 0,
      spine: 0.65,
      chest: 0.85,
      neck: 0.35,
      head: 0.2,
      leftShoulder: 1,
      leftArm: 1,
      leftHand: 1,
      rightShoulder: 0,
      rightArm: 0,
      rightHand: 0,
      leftLeg: 0,
      rightLeg: 0,
    },
  },
  { label: 'Legs Only', mask: 'legsOnly' },
];

interface StoryMixamoClipControlsProps {
  step: StoryMotionChainStep;
  onChange: (patch: Partial<StoryMotionChainStep>) => void;
}

export const StoryMixamoClipControls: React.FC<StoryMixamoClipControlsProps> = ({
  step,
  onChange,
}) => {
  const [jointsOpen, setJointsOpen] = useState(false);
  const mc: StoryMotionClipControls = step.mixControl ?? {};
  const mask: StoryAnimLayerMask = step.bodyMask ?? 'fullBody';
  const defaultActive = MASK_DEFAULT_ACTIVE[mask];

  const getJointWeight = (id: StoryJointGroupId): number => {
    const explicit = mc.jointWeights?.[id];
    if (explicit !== undefined) return explicit;
    return defaultActive.has(id) ? 1 : 0;
  };

  const activeJointCount = JOINT_GROUPS.filter((g) => getJointWeight(g.id) > 0.01).length;
  const hasCustomOverrides = Boolean(
    (mc.jointWeights && Object.keys(mc.jointWeights).length > 0) ||
      mc.lockRootXZ ||
      mc.lockRootY ||
      (mc.hipRotationWeight !== undefined && mc.hipRotationWeight < 0.99) ||
      (mc.intensity !== undefined && Math.abs(mc.intensity - 1) > 0.01) ||
      (mc.torsoLeanOffsetDeg !== undefined && Math.abs(mc.torsoLeanOffsetDeg) > 0.1) ||
      (mc.shoulderSpreadOffsetDeg !== undefined && Math.abs(mc.shoulderSpreadOffsetDeg) > 0.1) ||
      mc.allowHeadLookAt === false ||
      mc.allowFaceOverrides === false ||
      mc.allowHandGripOverrides === false
  );

  const patchMix = (next: Partial<StoryMotionClipControls>) => {
    onChange({ mixControl: { ...mc, ...next } });
  };

  const setJointWeight = (id: StoryJointGroupId, weight: number) => {
    const clamped = Math.max(0, Math.min(1, weight));
    const nextWeights = { ...(mc.jointWeights ?? {}), [id]: clamped };
    patchMix({ jointWeights: nextWeights });
  };

  return (
    <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <Sliders size={11} />
          <span>Body Isolation &amp; Tuning</span>
        </div>
        {hasCustomOverrides && (
          <button
            type="button"
            onClick={() => onChange({ mixControl: undefined })}
            title="Reset isolation, root locks, intensity, and overrides"
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-[#1C3325] text-[#B7D0BE] border border-[#365B43] hover:text-white"
          >
            <RotateCcw size={9} />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Quick Isolation Presets */}
      <div className="grid grid-cols-3 gap-1">
        {ISOLATION_PRESETS.map((preset) => {
          const isMatch =
            mask === preset.mask &&
            (!preset.weights
              ? !mc.jointWeights || Object.keys(mc.jointWeights).length === 0
              : Object.entries(preset.weights).every(
                  ([k, v]) => Math.abs((mc.jointWeights?.[k as StoryJointGroupId] ?? -1) - v) < 0.02
                ));
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                onChange({
                  bodyMask: preset.mask,
                  mixControl: {
                    ...mc,
                    jointWeights: preset.weights ? { ...preset.weights } : undefined,
                    ...(preset.lockRoot !== undefined
                      ? { lockRootXZ: preset.lockRoot, lockRootY: preset.lockRoot }
                      : {}),
                  },
                })
              }
              className={`py-1 px-1 rounded text-[9px] font-extrabold leading-tight ${EMBOSSED_TAB_BASE} ${
                isMatch ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Root-Motion & Hip Locks */}
      <div className="p-2 rounded-lg bg-[#C4D9C1]/60 dark:bg-[#132319] border border-[#365B43]/80 space-y-2">
        <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          <Anchor size={10} />
          <span>Root &amp; Hip Locks (In-Place)</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => patchMix({ lockRootXZ: !mc.lockRootXZ })}
            className={`py-1 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              mc.lockRootXZ ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Lock Travel XZ: {mc.lockRootXZ ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => patchMix({ lockRootY: !mc.lockRootY })}
            className={`py-1 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              mc.lockRootY ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Lock Height Y: {mc.lockRootY ? 'On' : 'Off'}
          </button>
        </div>
        <SliderNumericPair
          label="Hip Rotation"
          value={Math.round((mc.hipRotationWeight ?? 1) * 100)}
          min={0}
          max={100}
          step={5}
          unit="%"
          onChange={(pct) => patchMix({ hipRotationWeight: pct / 100 })}
        />
      </div>

      {/* Exaggeration & Pose Offsets */}
      <div className="space-y-2">
        <SliderNumericPair
          label="Motion Strength"
          value={Math.round((mc.intensity ?? 1) * 100)}
          min={0}
          max={200}
          step={5}
          unit="%"
          onChange={(pct) => patchMix({ intensity: pct / 100 })}
        />
        <SliderNumericPair
          label="Torso Lean Offset"
          value={mc.torsoLeanOffsetDeg ?? 0}
          min={-30}
          max={35}
          step={1}
          unit="°"
          onChange={(torsoLeanOffsetDeg) => patchMix({ torsoLeanOffsetDeg })}
        />
        <SliderNumericPair
          label="Shoulder Spread"
          value={mc.shoulderSpreadOffsetDeg ?? 0}
          min={-25}
          max={35}
          step={1}
          unit="°"
          onChange={(shoulderSpreadOffsetDeg) => patchMix({ shoulderSpreadOffsetDeg })}
        />
      </div>

      {/* Collapsible Per-Joint Checkboxes & Blend Sliders */}
      <div className="rounded-lg bg-[#C4D9C1]/60 dark:bg-[#132319] border border-[#365B43]/80 overflow-hidden">
        <button
          type="button"
          onClick={() => setJointsOpen((v) => !v)}
          className="w-full px-2 py-1.5 flex items-center justify-between text-[10px] font-extrabold text-slate-800 dark:text-[#E2F0E2] hover:bg-black/5 dark:hover:bg-white/5"
        >
          <span>
            Per-Joint Isolation ({activeJointCount}/{JOINT_GROUPS.length} active)
          </span>
          {jointsOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>

        {jointsOpen && (
          <div className="px-2 pb-2 pt-1 border-t border-[#365B43]/50 space-y-1.5 max-h-60 overflow-y-auto">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => patchMix({ jointWeights: undefined })}
                className="text-[9px] font-bold text-emerald-800 dark:text-[#86EFAC] hover:underline"
              >
                Match Layer Mask
              </button>
            </div>
            {JOINT_GROUPS.map((g) => {
              const val = getJointWeight(g.id);
              const enabled = val > 0.01;
              return (
                <div key={g.id} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={enabled}
                    aria-label={`Include ${g.label}`}
                    onChange={(e) => setJointWeight(g.id, e.target.checked ? 1 : 0)}
                    className="accent-[#37B86E] w-3.5 h-3.5 shrink-0 cursor-pointer"
                  />
                  <span
                    className={`text-[10px] font-bold w-24 truncate ${
                      enabled
                        ? 'text-slate-800 dark:text-[#E2F0E2]'
                        : 'text-slate-400 dark:text-[#667D6D]'
                    }`}
                  >
                    {g.label}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(val * 100)}
                    aria-label={`${g.label} blend percent`}
                    onChange={(e) => setJointWeight(g.id, Number(e.target.value) / 100)}
                    className="flex-1 min-w-0 accent-[#F3C454] h-1.5 cursor-pointer"
                  />
                  <span className="text-[9px] font-extrabold tabular-nums w-8 text-right text-slate-600 dark:text-[#9CB0A3]">
                    {Math.round(val * 100)}%
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Override Layer */}
      <div className="space-y-1">
        <div className="text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          Live Overrides On Top Of Clip
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() =>
              patchMix({ allowHeadLookAt: mc.allowHeadLookAt === false ? true : false })
            }
            className={`py-1 px-1 rounded text-[9px] font-extrabold leading-tight ${EMBOSSED_TAB_BASE} ${
              mc.allowHeadLookAt !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Look-At
            <div className="text-[8px] opacity-80">
              {mc.allowHeadLookAt !== false ? 'Live' : 'Clip'}
            </div>
          </button>
          <button
            type="button"
            onClick={() =>
              patchMix({ allowFaceOverrides: mc.allowFaceOverrides === false ? true : false })
            }
            className={`py-1 px-1 rounded text-[9px] font-extrabold leading-tight ${EMBOSSED_TAB_BASE} ${
              mc.allowFaceOverrides !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Face/Talk
            <div className="text-[8px] opacity-80">
              {mc.allowFaceOverrides !== false ? 'Live' : 'Clip'}
            </div>
          </button>
          <button
            type="button"
            onClick={() =>
              patchMix({
                allowHandGripOverrides: mc.allowHandGripOverrides === false ? true : false,
              })
            }
            className={`py-1 px-1 rounded text-[9px] font-extrabold leading-tight ${EMBOSSED_TAB_BASE} ${
              mc.allowHandGripOverrides !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Hand Grip
            <div className="text-[8px] opacity-80">
              {mc.allowHandGripOverrides !== false ? 'Live' : 'Clip'}
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
