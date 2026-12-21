import React from 'react';
import type { CustomClipSlot, StoryMaterialFinish } from '../../../types/maker';
import { clampNum } from '../storyHelpers';

export const MOTION_SLOTS: { slot: CustomClipSlot; label: string }[] = [
  { slot: 'idle', label: 'Idle' },
  { slot: 'walk', label: 'Walk' },
  { slot: 'run', label: 'Run' },
  { slot: 'jump', label: 'Jump' },
  { slot: 'wave', label: 'Wave' },
  { slot: 'talk', label: 'Talk' },
  { slot: 'attack', label: 'Action' },
  { slot: 'dance', label: 'Dance' },
  { slot: 'sit', label: 'Sit' },
];

export const TEXTURE_FINISHES: { id: StoryMaterialFinish; label: string }[] = [
  { id: 'default', label: 'Original Surface' },
  { id: 'matteClay', label: 'Matte Clay' },
  { id: 'brushedMetal', label: 'Brushed Metal' },
  { id: 'warmWood', label: 'Warm Wood' },
  { id: 'stone', label: 'Carved Stone' },
];

export const SliderNumericPair: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (next: number) => void;
}> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
      <span className="text-slate-700 dark:text-[#DCE8DC] truncate">{label}</span>
      <div className="flex items-center gap-0.5 shrink-0">
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={Number(value.toFixed(2))}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (Number.isFinite(parsed)) onChange(clampNum(parsed, min, max));
          }}
          className="w-16 px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-right font-mono tabular-nums text-[11px] text-[#8B5E00] dark:text-[#F3C454] focus:outline-none focus:border-[#F3C454]"
        />
        {unit && <span className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">{unit}</span>}
      </div>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={clampNum(value, min, max)}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#F3C454] cursor-pointer"
    />
  </div>
);

export const Vec3Inputs: React.FC<{
  label: string;
  value: [number, number, number];
  step?: number;
  min?: number;
  max?: number;
  onSnapToGround?: () => void;
  onPlaceAtCenter?: () => void;
  onChange: (next: [number, number, number]) => void;
}> = ({ label, value, step = 0.1, min, max, onSnapToGround, onPlaceAtCenter, onChange }) => {
  const axes = ['X', 'Y', 'Z'] as const;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          {label}
        </span>
        {(onPlaceAtCenter || onSnapToGround) && (
          <div className="flex items-center gap-1 shrink-0">
            {onPlaceAtCenter && (
              <button
                type="button"
                onClick={onPlaceAtCenter}
                title="Place at Center (0, 0, 0)"
                className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#15251B] text-[#DCE8DC] border border-[#365B43] hover:bg-[#1E3527] hover:text-[#F3C454]"
              >
                Center
              </button>
            )}
            {onSnapToGround && (
              <button
                type="button"
                onClick={onSnapToGround}
                className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#15251B] text-[#F3C454] border border-[#365B43] hover:bg-[#1E3527]"
              >
                Snap to Ground
              </button>
            )}
          </div>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        {axes.map((axis, idx) => (
          <label
            key={axis}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43]"
          >
            <span className="text-[10px] font-black text-[#D99B26] dark:text-[#F3C454]">
              {axis}
            </span>
            <input
              type="number"
              step={step}
              min={min}
              max={max}
              value={Number(value[idx].toFixed(2))}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                const next: [number, number, number] = [value[0], value[1], value[2]];
                const clamped =
                  min !== undefined && max !== undefined
                    ? clampNum(parsed, min, max)
                    : parsed;
                next[idx] = clamped;
                onChange(next);
              }}
              className="w-full min-w-0 bg-transparent text-[11px] font-mono tabular-nums font-bold focus:outline-none text-right"
            />
          </label>
        ))}
      </div>
    </div>
  );
};
