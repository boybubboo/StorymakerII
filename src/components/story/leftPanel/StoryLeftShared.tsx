import React from 'react';

export const CompactSliderRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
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
            if (Number.isFinite(parsed)) onChange(Math.min(max, Math.max(min, parsed)));
          }}
          className="w-14 px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-right font-mono tabular-nums text-[11px] text-[#8B5E00] dark:text-[#F3C454] focus:outline-none focus:border-[#F3C454]"
        />
        {unit && <span className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">{unit}</span>}
      </div>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#F3C454]"
    />
  </div>
);

export const VisemeMouthGlyph: React.FC<{
  width: number;
  height: number;
  roundness: number;
}> = ({ width, height, roundness }) => {
  const rx = 14 * width;
  const ry = Math.max(1.2, 9 * height);
  const cornerR = ry * roundness;
  return (
    <svg width="36" height="22" viewBox="0 0 36 22" fill="none" aria-hidden="true">
      <rect
        x="1"
        y="1"
        width="34"
        height="20"
        rx="6"
        fill="#0B1710"
        stroke="#365B43"
        strokeWidth="1.2"
      />
      <rect
        x={18 - rx}
        y={11 - ry}
        width={rx * 2}
        height={ry * 2}
        rx={Math.max(1.2, cornerR)}
        fill="#8E2936"
        stroke="#F3C454"
        strokeWidth="1.2"
      />
      {height > 0.25 && (
        <line
          x1={18 - rx * 0.65}
          y1={11 - ry * 0.55}
          x2={18 + rx * 0.65}
          y2={11 - ry * 0.55}
          stroke="#F4EFE4"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};

export const PlantedFeetIcon: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5.5 16.5v-4.5a2 2 0 0 1 2-2h.8a2 2 0 0 1 1.9 1.4l.7 2.6a1.6 1.6 0 0 1-1.5 2H5.5Z" />
    <path d="M18.5 16.5v-4.5a2 2 0 0 0-2-2h-.8a2 2 0 0 0-1.9 1.4l-.7 2.6a1.6 1.6 0 0 0 1.5 2h3.9Z" />
    <line x1="2.5" y1="20" x2="21.5" y2="20" strokeWidth="2.4" />
  </svg>
);

export type AssetCategoryTab = 'all' | 'character' | 'prop' | 'fx' | 'animation' | 'backdrop' | 'audio' | 'import';
