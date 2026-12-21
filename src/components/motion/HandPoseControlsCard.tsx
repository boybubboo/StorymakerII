import React, { useState } from 'react';
import { Hand, KeyRound, LockOpen, RotateCcw, Save } from 'lucide-react';
import type { HandGesturePresetId, HandPoseState, KeyframeHandPoses } from '../../types/maker';
import {
  HAND_BEND_MAX,
  HAND_BEND_MIN,
  HAND_GESTURE_PRESETS,
  detectHandGesturePreset,
  getHandGesturePresetPose,
  normalizeHandPoseState,
} from '../../three/characterMaker/handBuilder';

export type HandEditTarget = 'right' | 'left' | 'both';

export interface HandPoseControlsCardProps {
  handPoses: KeyframeHandPoses;
  presetOverrides?: Partial<Record<HandGesturePresetId, HandPoseState>>;
  hasHeldProp?: boolean;
  hasActiveKeyframe?: boolean;
  playheadPct?: number;
  keyedHandCount?: number;
  /** 'animate' shows timeline keyframe actions; 'rigTest' is live Rig Setup grip & finger testing */
  mode?: 'animate' | 'rigTest';
  onChangeHandPoses: (next: KeyframeHandPoses) => void;
  onSavePreset?: (presetId: HandGesturePresetId, pose: HandPoseState) => void;
  onResetPreset?: (presetId: HandGesturePresetId) => void;
  onKeyHandAtPlayhead?: (target: HandEditTarget, nextPoses?: KeyframeHandPoses) => void;
  onApplyHandToWholeMove?: (target: HandEditTarget) => void;
  onClearHandKeysInMove?: (target: HandEditTarget) => void;
}

const BIND_TEST_DEFAULT_POSE: HandPoseState = {
  fingerBend: 0,
  thumbBend: 0,
  indexBend: 0,
  middleBend: 0,
  ringBend: 0,
  pinkyBend: 0,
  preset: 'open',
};

type IndividualFingerField = 'thumbBend' | 'indexBend' | 'middleBend' | 'ringBend' | 'pinkyBend';

const INDIVIDUAL_FINGER_SLIDERS: ReadonlyArray<{
  field: IndividualFingerField;
  label: string;
  accentClass: string;
}> = [
  { field: 'thumbBend', label: 'Thumb', accentClass: 'accent-[#F59E0B]' },
  { field: 'indexBend', label: 'Index', accentClass: 'accent-[#7C5CFF]' },
  { field: 'middleBend', label: 'Middle', accentClass: 'accent-[#38BDF8]' },
  { field: 'ringBend', label: 'Ring', accentClass: 'accent-[#2BB673]' },
  { field: 'pinkyBend', label: 'Pinky', accentClass: 'accent-[#EC4899]' },
];

const clampRoundBend = (v: number): number =>
  Math.round(
    Math.max(HAND_BEND_MIN, Math.min(HAND_BEND_MAX, Number.isFinite(v) ? v : 0)) * 100
  ) / 100;

export const HandPoseControlsCard: React.FC<HandPoseControlsCardProps> = ({
  handPoses,
  presetOverrides,
  hasHeldProp = false,
  hasActiveKeyframe = false,
  playheadPct = 0,
  keyedHandCount = 0,
  mode = 'animate',
  onChangeHandPoses,
  onSavePreset,
  onResetPreset,
  onKeyHandAtPlayhead,
  onApplyHandToWholeMove,
  onClearHandKeysInMove,
}) => {
  const [target, setTarget] = useState<HandEditTarget>('right');
  const [selectedPresetId, setSelectedPresetId] = useState<HandGesturePresetId>('grip');

  const activeRawPose: HandPoseState | undefined =
    target === 'left'
      ? handPoses.left
      : target === 'right'
      ? handPoses.right
      : handPoses.right ?? handPoses.left;

  const isOverridden =
    target === 'both'
      ? Boolean(handPoses.right || handPoses.left)
      : Boolean(handPoses[target]);

  const defaultAutoPose: HandPoseState =
    mode === 'rigTest'
      ? BIND_TEST_DEFAULT_POSE
      : hasHeldProp
      ? getHandGesturePresetPose('grip', presetOverrides)
      : getHandGesturePresetPose('relaxed', presetOverrides);

  const displayPose = normalizeHandPoseState(activeRawPose ?? defaultAutoPose);
  const activePresetId: HandGesturePresetId | undefined = isOverridden
    ? activeRawPose?.preset ?? detectHandGesturePreset(displayPose, presetOverrides)
    : undefined;

  const saveTargetId: HandGesturePresetId = activePresetId ?? selectedPresetId;
  const saveTargetDef = HAND_GESTURE_PRESETS.find((p) => p.id === saveTargetId);
  const isTargetCustomized = Boolean(presetOverrides?.[saveTargetId]);

  const entireHandAvg = clampRoundBend(
    (displayPose.thumbBend +
      displayPose.indexBend +
      displayPose.middleBend +
      displayPose.ringBend +
      displayPose.pinkyBend) /
      5
  );

  const applyPoseToTarget = (nextPose: HandPoseState): KeyframeHandPoses => {
    const fb = clampRoundBend(nextPose.fingerBend);
    const clean: HandPoseState = {
      fingerBend: fb,
      thumbBend: clampRoundBend(nextPose.thumbBend),
      indexBend: clampRoundBend(nextPose.indexBend ?? fb),
      middleBend: clampRoundBend(nextPose.middleBend ?? fb),
      ringBend: clampRoundBend(nextPose.ringBend ?? fb),
      pinkyBend: clampRoundBend(nextPose.pinkyBend ?? fb),
    };
    const matched = nextPose.preset ?? detectHandGesturePreset(clean, presetOverrides);
    if (matched) clean.preset = matched;

    const next: KeyframeHandPoses = { ...handPoses };
    if (target === 'right' || target === 'both') {
      next.right = { ...clean };
    }
    if (target === 'left' || target === 'both') {
      next.left = { ...clean };
    }
    onChangeHandPoses(next);
    return next;
  };

  const handleSelectPreset = (presetId: HandGesturePresetId) => {
    setSelectedPresetId(presetId);
    applyPoseToTarget(getHandGesturePresetPose(presetId, presetOverrides));
  };

  const handleEntireHandChange = (val: number) => {
    const v = clampRoundBend(val);
    applyPoseToTarget({
      fingerBend: v,
      thumbBend: v,
      indexBend: v,
      middleBend: v,
      ringBend: v,
      pinkyBend: v,
    });
  };

  const handleIndividualFingerChange = (field: IndividualFingerField, val: number) => {
    const v = clampRoundBend(val);
    const updated: HandPoseState = {
      fingerBend: displayPose.fingerBend,
      thumbBend: displayPose.thumbBend,
      indexBend: displayPose.indexBend,
      middleBend: displayPose.middleBend,
      ringBend: displayPose.ringBend,
      pinkyBend: displayPose.pinkyBend,
      [field]: v,
    };
    if (field !== 'thumbBend') {
      updated.fingerBend = clampRoundBend(
        ((updated.indexBend ?? v) +
          (updated.middleBend ?? v) +
          (updated.ringBend ?? v) +
          (updated.pinkyBend ?? v)) /
          4
      );
    }
    applyPoseToTarget(updated);
  };

  const handleSavePresetClick = () => {
    if (!onSavePreset) return;
    const savedPose: HandPoseState = {
      fingerBend: clampRoundBend(displayPose.fingerBend),
      thumbBend: clampRoundBend(displayPose.thumbBend),
      indexBend: clampRoundBend(displayPose.indexBend),
      middleBend: clampRoundBend(displayPose.middleBend),
      ringBend: clampRoundBend(displayPose.ringBend),
      pinkyBend: clampRoundBend(displayPose.pinkyBend),
      preset: saveTargetId,
    };
    onSavePreset(saveTargetId, savedPose);
    applyPoseToTarget(savedPose);
  };

  const handleResetPresetClick = () => {
    if (!onResetPreset) return;
    onResetPreset(saveTargetId);
    applyPoseToTarget(getHandGesturePresetPose(saveTargetId));
  };

  const handleReleaseClick = () => {
    setSelectedPresetId('open');
    const next = applyPoseToTarget(getHandGesturePresetPose('open', presetOverrides));
    onKeyHandAtPlayhead?.(target, next);
  };

  const handleResetTarget = () => {
    if (mode === 'rigTest') {
      const next: KeyframeHandPoses = { ...handPoses };
      if (target === 'right' || target === 'both') delete next.right;
      if (target === 'left' || target === 'both') delete next.left;
      onChangeHandPoses(next);
      return;
    }
    onClearHandKeysInMove?.(target);
  };

  const targetLabel =
    target === 'right' ? 'Right Hand' : target === 'left' ? 'Left Hand' : 'Both Hands';

  const activePresetLabel = activePresetId
    ? HAND_GESTURE_PRESETS.find((p) => p.id === activePresetId)?.label ?? 'Custom'
    : isOverridden
    ? 'Custom'
    : mode === 'rigTest'
    ? 'Rest'
    : 'Auto';

  return (
    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#12151E] border border-slate-200/70 dark:border-white/[0.08] space-y-2.5">
      {/* Header + Hand Side Selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-[#D5DCEB] whitespace-nowrap">
          <Hand size={13} className="text-[#F59E0B] shrink-0" />
          <span>{mode === 'rigTest' ? 'Hand & Finger Grip Test' : 'Hand Grip & Gestures'}</span>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 dark:bg-[#1C2130] border border-slate-300/60 dark:border-white/[0.08]">
          {(
            [
              ['right', 'R'],
              ['left', 'L'],
              ['both', 'Both'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTarget(id)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition-colors whitespace-nowrap ${
                target === id
                  ? 'bg-[#F59E0B] text-slate-950 shadow-xs'
                  : 'text-slate-600 dark:text-[#9FA8BF] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Inline status line + Reset */}
      <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-[#8E96AB]">
        <span className="truncate tabular-nums">
          {targetLabel} · {activePresetLabel}
          {mode === 'animate' && keyedHandCount > 0 ? ` · ${keyedHandCount} keyed` : ''}
        </span>
        {(isOverridden || (mode === 'animate' && keyedHandCount > 0)) && (
          <button
            type="button"
            onClick={handleResetTarget}
            title={
              mode === 'rigTest'
                ? 'Reset hand grip test back to neutral pose'
                : 'Clear manual hand keyframes for this hand and return to automatic grip'
            }
            className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-[#A5AEC4] hover:text-[#F2545B] whitespace-nowrap shrink-0"
          >
            <RotateCcw size={10} />
            <span>{mode === 'rigTest' ? 'Reset' : 'Auto'}</span>
          </button>
        )}
      </div>

      {/* 6 One-Click Hand Gesture Presets */}
      <div className="grid grid-cols-3 gap-1.5">
        {HAND_GESTURE_PRESETS.map((preset) => {
          const isActive = activePresetId === preset.id;
          const isCustomized = Boolean(presetOverrides?.[preset.id]);
          return (
            <button
              key={preset.id}
              type="button"
              title={
                isCustomized
                  ? `${preset.description} (Saved custom preset)`
                  : preset.description
              }
              onClick={() => handleSelectPreset(preset.id)}
              className={`relative px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap truncate inline-flex items-center justify-center gap-1 ${
                isActive
                  ? 'bg-[#F59E0B] text-slate-950 shadow-xs'
                  : 'bg-white dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-slate-800 dark:text-[#D9E0F2] hover:border-[#F59E0B]/70 hover:text-[#D97706] dark:hover:text-[#FBBF24]'
              }`}
            >
              <span className="truncate">{preset.label}</span>
              {isCustomized && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isActive ? 'bg-slate-950' : 'bg-[#20B46A]'
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Master Entire Hand Slider */}
      <div className="space-y-2 pt-1.5 border-t border-slate-200/60 dark:border-white/[0.06]">
        <div className="space-y-0.5">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-800 dark:text-white">
            <span>Entire Hand Grip</span>
            <span
              className={`font-mono text-[10px] tabular-nums ${
                entireHandAvg < -0.005
                  ? 'text-[#059669] dark:text-[#34D399]'
                  : 'text-[#D97706] dark:text-[#FBBF24]'
              }`}
            >
              {entireHandAvg < -0.005
                ? `${Math.round(entireHandAvg * 100)}% Open`
                : `${Math.round(entireHandAvg * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={HAND_BEND_MIN}
            max={HAND_BEND_MAX}
            step={0.01}
            value={entireHandAvg}
            onChange={(e) => handleEntireHandChange(Number(e.target.value))}
            aria-label="Entire Hand Grip"
            className="w-full accent-[#F59E0B]"
          />
          <div className="flex items-center justify-between text-[9px] font-semibold text-slate-400 dark:text-[#6F7891]">
            <span>-50% Wide Open</span>
            <span>0% Bind</span>
            <span>100% Fist</span>
          </div>
        </div>
      </div>

      {/* Individual Finger Sliders */}
      <div className="space-y-1.5 pt-1.5 border-t border-slate-200/60 dark:border-white/[0.06]">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-[#8E96AB]">
          Individual Fingers
        </div>
        {INDIVIDUAL_FINGER_SLIDERS.map(({ field, label, accentClass }) => {
          const val = displayPose[field];
          return (
            <div key={field} className="space-y-0.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#D5DCEB]">
                <span>{label}</span>
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    val < -0.005
                      ? 'text-[#059669] dark:text-[#34D399]'
                      : 'text-slate-500 dark:text-[#A5AEC4]'
                  }`}
                >
                  {Math.round(val * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={HAND_BEND_MIN}
                max={HAND_BEND_MAX}
                step={0.01}
                value={val}
                onChange={(e) => handleIndividualFingerChange(field, Number(e.target.value))}
                aria-label={`${label} Finger Bend`}
                className={`w-full ${accentClass}`}
              />
            </div>
          );
        })}
      </div>

      {/* Save / Overwrite Existing Preset Bar */}
      {onSavePreset && (
        <div className="pt-1.5 border-t border-slate-200/60 dark:border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between gap-1.5 text-[10px] text-slate-500 dark:text-[#8E96AB]">
            <span className="font-bold uppercase tracking-wider">Save Over Preset</span>
            {isTargetCustomized && (
              <span className="font-bold text-[#20B46A]">Custom saved</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <select
              value={saveTargetId}
              onChange={(e) => setSelectedPresetId(e.target.value as HandGesturePresetId)}
              aria-label="Preset to overwrite"
              className="min-w-0 flex-1 rounded-lg bg-white dark:bg-[#1A1F2B] border border-slate-200 dark:border-white/[0.1] px-2 py-1.5 text-[11px] font-bold text-slate-800 dark:text-[#E2E8F5]"
            >
              {HAND_GESTURE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                  {presetOverrides?.[p.id] ? ' (Custom)' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleSavePresetClick}
              title={`Save current finger grip over the "${saveTargetDef?.label ?? saveTargetId}" preset for this character`}
              className="px-2.5 py-1.5 rounded-lg bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
            >
              <Save size={11} />
              <span>Save Preset</span>
            </button>

            {isTargetCustomized && onResetPreset && (
              <button
                type="button"
                onClick={handleResetPresetClick}
                title={`Restore default "${saveTargetDef?.label ?? saveTargetId}" preset`}
                className="p-1.5 rounded-lg bg-slate-200/80 dark:bg-[#1F2430] hover:bg-slate-300 dark:hover:bg-[#2A3142] text-slate-700 dark:text-[#CBD5E1] shrink-0 transition-colors"
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Timeline Keyframe Actions (Animate mode only) */}
      {mode === 'animate' && onKeyHandAtPlayhead && onApplyHandToWholeMove && (
        <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200/60 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => onKeyHandAtPlayhead(target)}
            title={
              hasActiveKeyframe
                ? `Save ${targetLabel.toLowerCase()} grip into keyframe at ${playheadPct}%`
                : `Create a keyframe at ${playheadPct}% with this ${targetLabel.toLowerCase()} grip`
            }
            className="px-2 py-1.5 rounded-lg bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[10px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
          >
            <KeyRound size={11} />
            <span>Key @{playheadPct}%</span>
          </button>

          <button
            type="button"
            onClick={() => onApplyHandToWholeMove(target)}
            title={`Hold this ${targetLabel.toLowerCase()} pose across the entire move`}
            className="px-2 py-1.5 rounded-lg bg-[#7C5CFF]/15 hover:bg-[#7C5CFF]/25 text-[#6A48F5] dark:text-[#C4B5FD] text-[10px] font-extrabold inline-flex items-center justify-center whitespace-nowrap transition-colors"
          >
            <span>Hold Move</span>
          </button>

          <button
            type="button"
            onClick={handleReleaseClick}
            title={`Open ${targetLabel.toLowerCase()} to release held object and key at ${playheadPct}%`}
            className="px-2 py-1.5 rounded-lg bg-slate-200/80 dark:bg-[#1F2430] hover:bg-slate-300 dark:hover:bg-[#2A3142] text-slate-800 dark:text-[#E2E8F5] text-[10px] font-extrabold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
          >
            <LockOpen size={10} />
            <span>Release</span>
          </button>
        </div>
      )}
    </div>
  );
};
