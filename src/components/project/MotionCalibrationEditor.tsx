import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { MotionImportCalibration } from '../../types/motion';

interface MotionCalibrationEditorProps {
  value: MotionImportCalibration;
  onChange: (next: MotionImportCalibration) => void;
  onHighlightBone?: (bone: string | null) => void;
  onReset?: () => void;
  compact?: boolean;
}

const JOINT_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'leftHand', label: 'Left Wrist / Hand' },
  { id: 'rightHand', label: 'Right Wrist / Hand' },
  { id: 'leftLowerArm', label: 'Left Forearm' },
  { id: 'rightLowerArm', label: 'Right Forearm' },
  { id: 'leftUpperArm', label: 'Left Upper Arm' },
  { id: 'rightUpperArm', label: 'Right Upper Arm' },
  { id: 'leftShoulder', label: 'Left Shoulder' },
  { id: 'rightShoulder', label: 'Right Shoulder' },
  { id: 'spine', label: 'Spine' },
  { id: 'chest', label: 'Chest' },
  { id: 'neck', label: 'Neck' },
  { id: 'head', label: 'Head' },
  { id: 'hips', label: 'Hips / Pelvis' },
  { id: 'leftUpperLeg', label: 'Left Thigh' },
  { id: 'rightUpperLeg', label: 'Right Thigh' },
  { id: 'leftLowerLeg', label: 'Left Shin' },
  { id: 'rightLowerLeg', label: 'Right Shin' },
  { id: 'leftFoot', label: 'Left Foot' },
  { id: 'rightFoot', label: 'Right Foot' },
];

interface MiniSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
  onFocusBone?: () => void;
}

const MiniSlider: React.FC<MiniSliderProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = '°',
  onChange,
  onFocusBone,
}) => (
  <label
    className="flex flex-col gap-1"
    onPointerEnter={onFocusBone}
    onFocus={onFocusBone}
  >
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="text-slate-600 dark:text-slate-400 truncate">{label}</span>
      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
        {value > 0 ? `+${value}` : value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-1.5 accent-[#7C5CFF] cursor-pointer"
    />
  </label>
);

export const MotionCalibrationEditor: React.FC<MotionCalibrationEditorProps> = ({
  value,
  onChange,
  onHighlightBone,
  onReset,
}) => {
  const [selectedJoint, setSelectedJoint] = useState<string>('leftHand');

  const patch = (partial: Partial<MotionImportCalibration>) => {
    onChange({ ...value, ...partial });
  };

  const jointRot = value.jointOffsets?.[selectedJoint] ?? [0, 0, 0];
  const setJointAxis = (axis: 0 | 1 | 2, deg: number) => {
    const nextVec: [number, number, number] = [...jointRot];
    nextVec[axis] = deg;
    const nextOffsets = { ...(value.jointOffsets ?? {}) };
    if (Math.abs(nextVec[0]) < 0.05 && Math.abs(nextVec[1]) < 0.05 && Math.abs(nextVec[2]) < 0.05) {
      delete nextOffsets[selectedJoint];
    } else {
      nextOffsets[selectedJoint] = nextVec;
    }
    patch({ jointOffsets: Object.keys(nextOffsets).length > 0 ? nextOffsets : undefined });
  };

  const editedJointKeys = Object.keys(value.jointOffsets ?? {});

  return (
    <div className="space-y-3">
      {/* Quick Common Offsets */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
        <MiniSlider
          label="Left wrist twist"
          value={value.leftWristRotateDeg ?? 0}
          min={-120}
          max={120}
          onFocusBone={() => onHighlightBone?.('leftHand')}
          onChange={(v) => patch({ leftWristRotateDeg: v })}
        />
        <MiniSlider
          label="Right wrist twist"
          value={value.rightWristRotateDeg ?? 0}
          min={-120}
          max={120}
          onFocusBone={() => onHighlightBone?.('rightHand')}
          onChange={(v) => patch({ rightWristRotateDeg: v })}
        />
        <MiniSlider
          label="Left wrist bend"
          value={value.leftWristBendDeg ?? 0}
          min={-90}
          max={90}
          onFocusBone={() => onHighlightBone?.('leftHand')}
          onChange={(v) => patch({ leftWristBendDeg: v })}
        />
        <MiniSlider
          label="Right wrist bend"
          value={value.rightWristBendDeg ?? 0}
          min={-90}
          max={90}
          onFocusBone={() => onHighlightBone?.('rightHand')}
          onChange={(v) => patch({ rightWristBendDeg: v })}
        />
        <MiniSlider
          label="Arm spread"
          value={value.armSpreadDeg ?? 0}
          min={-25}
          max={45}
          onFocusBone={() => onHighlightBone?.('leftUpperArm')}
          onChange={(v) => patch({ armSpreadDeg: v })}
        />
        <MiniSlider
          label="Shoulder spread"
          value={value.shoulderSpreadDeg ?? 0}
          min={-25}
          max={35}
          onFocusBone={() => onHighlightBone?.('leftShoulder')}
          onChange={(v) => patch({ shoulderSpreadDeg: v })}
        />
        <MiniSlider
          label="Facing yaw"
          value={value.facingYawDeg ?? 0}
          min={-180}
          max={180}
          step={5}
          onFocusBone={() => onHighlightBone?.('hips')}
          onChange={(v) => patch({ facingYawDeg: v })}
        />
        <MiniSlider
          label="Ground height"
          value={Number((value.groundOffsetY ?? 0).toFixed(2))}
          min={-0.6}
          max={0.6}
          step={0.02}
          unit="m"
          onFocusBone={() => onHighlightBone?.('hips')}
          onChange={(v) => patch({ groundOffsetY: v })}
        />
        <MiniSlider
          label="Torso lean"
          value={value.torsoLeanDeg ?? 0}
          min={-30}
          max={35}
          onFocusBone={() => onHighlightBone?.('spine')}
          onChange={(v) => patch({ torsoLeanDeg: v })}
        />
        <MiniSlider
          label="Head tilt"
          value={value.headTiltDeg ?? 0}
          min={-30}
          max={30}
          onFocusBone={() => onHighlightBone?.('head')}
          onChange={(v) => patch({ headTiltDeg: v })}
        />
      </div>

      {/* Mirror & Symmetric Wrist Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 dark:border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(value.mirror)}
              onChange={(e) => patch({ mirror: e.target.checked })}
              className="accent-[#7C5CFF] w-3.5 h-3.5"
            />
            <span>Mirror pose</span>
          </label>
          <button
            type="button"
            onClick={() => {
              const twist = value.leftWristRotateDeg ?? 0;
              patch({ rightWristRotateDeg: twist });
            }}
            className="text-slate-500 hover:text-slate-900 dark:hover:text-white underline underline-offset-2"
          >
            Match R wrist to L
          </button>
        </div>

        {onReset && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <RotateCcw size={11} />
            <span>Reset offsets</span>
          </button>
        )}
      </div>

      {/* Fine Per-Joint Rotation Offset Picker */}
      <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.06] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
            <span>Any body part</span>
            <select
              value={selectedJoint}
              onChange={(e) => {
                setSelectedJoint(e.target.value);
                onHighlightBone?.(e.target.value);
              }}
              className="px-2 py-1 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-800 dark:text-slate-100"
            >
              {JOINT_OPTIONS.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.label}
                </option>
              ))}
            </select>
          </label>
          {editedJointKeys.length > 0 && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {editedJointKeys.length} joint{editedJointKeys.length === 1 ? '' : 's'} tuned
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <MiniSlider
            label="Pitch (X)"
            value={jointRot[0]}
            min={-120}
            max={120}
            onFocusBone={() => onHighlightBone?.(selectedJoint)}
            onChange={(v) => setJointAxis(0, v)}
          />
          <MiniSlider
            label="Yaw (Y)"
            value={jointRot[1]}
            min={-120}
            max={120}
            onFocusBone={() => onHighlightBone?.(selectedJoint)}
            onChange={(v) => setJointAxis(1, v)}
          />
          <MiniSlider
            label="Roll (Z)"
            value={jointRot[2]}
            min={-120}
            max={120}
            onFocusBone={() => onHighlightBone?.(selectedJoint)}
            onChange={(v) => setJointAxis(2, v)}
          />
        </div>
      </div>
    </div>
  );
};
