import React, { useState } from 'react';

export type StoryFaceRegion =
  | 'head'
  | 'eyebrows'
  | 'eyelids'
  | 'eyes'
  | 'nostrils'
  | 'cheeks'
  | 'upperLip'
  | 'lowerLip'
  | 'upperTeeth'
  | 'lowerTeeth'
  | 'tongue';

export const FACE_REGION_META: Record<
  StoryFaceRegion,
  { label: string; hint: string }
> = {
  head: { label: 'Head', hint: 'Tilt L/R, Tilt Fwd/Back, Turn, Upright Shift' },
  eyebrows: { label: 'Eyebrows', hint: 'Raise, Tilt, Inner, Mid, Outer' },
  eyelids: { label: 'Eyelids', hint: 'Upper Lid, Lower Lid, Angle, Squint' },
  eyes: { label: 'Eyes (Eyeballs)', hint: 'Eye Open, Gaze L/R, Gaze Up/Down' },
  nostrils: { label: 'Nostrils', hint: 'Nostril Flare' },
  cheeks: { label: 'Cheeks', hint: 'Cheek Puff / Hollow' },
  upperLip: { label: 'Upper Lip', hint: 'Upper Lip Lift, Smile, Width' },
  lowerLip: { label: 'Lower Lip', hint: 'Lower Lip Drop, Corners, Seal' },
  upperTeeth: { label: 'Upper Teeth', hint: 'Slide, Depth, Height' },
  lowerTeeth: { label: 'Lower Teeth', hint: 'Slide, Depth, Height' },
  tongue: { label: 'Tongue', hint: 'Tongue Out & Tongue Up (Viseme)' },
};

const ALL_REGIONS: StoryFaceRegion[] = [
  'head',
  'eyebrows',
  'eyelids',
  'eyes',
  'nostrils',
  'cheeks',
  'upperLip',
  'lowerLip',
  'upperTeeth',
  'lowerTeeth',
  'tongue',
];

interface StoryFaceMannequinPickerProps {
  selectedRegion: StoryFaceRegion | null;
  onSelectRegion: (region: StoryFaceRegion) => void;
}

export const StoryFaceMannequinPicker: React.FC<StoryFaceMannequinPickerProps> = ({
  selectedRegion,
  onSelectRegion,
}) => {
  const [hoveredRegion, setHoveredRegion] = useState<StoryFaceRegion | null>(null);
  const activeRegion = hoveredRegion ?? selectedRegion;

  const regionStyle = (region: StoryFaceRegion, baseFill: string, baseStroke: string) => {
    const isSel = selectedRegion === region;
    const isHov = hoveredRegion === region;
    if (isSel) {
      return {
        fill: '#F3C454',
        fillOpacity: 0.45,
        stroke: '#F3C454',
        strokeWidth: 2.2,
      };
    }
    if (isHov) {
      return {
        fill: '#4ADE80',
        fillOpacity: 0.35,
        stroke: '#4ADE80',
        strokeWidth: 1.8,
      };
    }
    return {
      fill: baseFill,
      fillOpacity: 0.72,
      stroke: baseStroke,
      strokeWidth: 1.2,
    };
  };

  const interactiveProps = (region: StoryFaceRegion) => ({
    onClick: () => onSelectRegion(region),
    onMouseEnter: () => setHoveredRegion(region),
    onMouseLeave: () => setHoveredRegion(null),
    style: { cursor: 'pointer' },
  });

  return (
    <div className="p-2 rounded-xl bg-[#E6F0E4]/85 dark:bg-[#0B1710] border-2 border-[#365B43] space-y-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          Face Mannequin Picker
        </span>
        <span className="text-[10px] font-bold text-[#129A45] dark:text-[#4ADE80] truncate">
          {activeRegion ? FACE_REGION_META[activeRegion].label : 'Touch any part'}
        </span>
      </div>

      <div className="flex justify-center">
        <svg
          viewBox="0 0 200 220"
          className="w-44 h-48 select-none drop-shadow-sm"
          role="img"
          aria-label="Interactive face mannequin"
        >
          {/* Head silhouette (clickable for Head Tilt/Turn/Shift) */}
          <path
            d="M 42 82 C 42 30, 158 30, 158 82 L 155 135 C 152 178, 126 204, 100 206 C 74 204, 48 178, 45 135 Z"
            {...interactiveProps('head')}
            {...regionStyle('head', '#1A2E22', '#365B43')}
            fillOpacity={selectedRegion === 'head' ? 0.35 : hoveredRegion === 'head' ? 0.28 : 0.95}
          />

          {/* Ears (non-interactive context) */}
          <ellipse cx="38" cy="108" rx="6" ry="14" fill="#15251B" stroke="#365B43" strokeWidth="1.5" />
          <ellipse cx="162" cy="108" rx="6" ry="14" fill="#15251B" stroke="#365B43" strokeWidth="1.5" />

          {/* Cheeks */}
          <g {...interactiveProps('cheeks')}>
            <ellipse
              cx="63"
              cy="128"
              rx="16"
              ry="12"
              {...regionStyle('cheeks', '#2A4A37', '#4B7B5D')}
            />
            <ellipse
              cx="137"
              cy="128"
              rx="16"
              ry="12"
              {...regionStyle('cheeks', '#2A4A37', '#4B7B5D')}
            />
          </g>

          {/* Eyebrows */}
          <g {...interactiveProps('eyebrows')}>
            <path
              d="M 55 72 Q 71 62 87 69 Q 71 68 55 75 Z"
              {...regionStyle('eyebrows', '#3E6B50', '#6BA382')}
            />
            <path
              d="M 145 72 Q 129 62 113 69 Q 129 68 145 75 Z"
              {...regionStyle('eyebrows', '#3E6B50', '#6BA382')}
            />
          </g>

          {/* Eyelids (upper & lower crescents around eyes) */}
          <g {...interactiveProps('eyelids')}>
            <path
              d="M 56 91 Q 72 78 88 91 Q 72 84 56 91 Z"
              {...regionStyle('eyelids', '#2F553F', '#5E9172')}
            />
            <path
              d="M 56 95 Q 72 104 88 95 Q 72 100 56 95 Z"
              {...regionStyle('eyelids', '#2F553F', '#5E9172')}
            />
            <path
              d="M 112 91 Q 128 78 144 91 Q 128 84 112 91 Z"
              {...regionStyle('eyelids', '#2F553F', '#5E9172')}
            />
            <path
              d="M 112 95 Q 128 104 144 95 Q 128 100 112 95 Z"
              {...regionStyle('eyelids', '#2F553F', '#5E9172')}
            />
          </g>

          {/* Eyes (Eyeballs) */}
          <g {...interactiveProps('eyes')}>
            <ellipse
              cx="72"
              cy="93"
              rx="12"
              ry="7"
              {...regionStyle('eyes', '#DCE8DC', '#7FB695')}
            />
            <circle cx="72" cy="93" r="4.2" fill="#1E3527" pointerEvents="none" />
            <circle cx="73.3" cy="91.7" r="1.3" fill="#FFFFFF" pointerEvents="none" />
            <ellipse
              cx="128"
              cy="93"
              rx="12"
              ry="7"
              {...regionStyle('eyes', '#DCE8DC', '#7FB695')}
            />
            <circle cx="128" cy="93" r="4.2" fill="#1E3527" pointerEvents="none" />
            <circle cx="129.3" cy="91.7" r="1.3" fill="#FFFFFF" pointerEvents="none" />
          </g>

          {/* Nose bridge (context) */}
          <path
            d="M 100 84 L 96 118 Q 100 123 104 118 L 100 84"
            fill="none"
            stroke="#4B7B5D"
            strokeWidth="1.4"
            pointerEvents="none"
          />

          {/* Nostrils */}
          <g {...interactiveProps('nostrils')}>
            <ellipse
              cx="92"
              cy="122"
              rx="5.5"
              ry="4"
              {...regionStyle('nostrils', '#244230', '#6BA382')}
            />
            <ellipse
              cx="108"
              cy="122"
              rx="5.5"
              ry="4"
              {...regionStyle('nostrils', '#244230', '#6BA382')}
            />
          </g>

          {/* Mouth interior cavity */}
          <path
            d="M 74 152 Q 100 144 126 152 Q 124 176 100 178 Q 76 176 74 152 Z"
            fill="#0D1912"
            stroke="#2B4937"
            strokeWidth="1"
            pointerEvents="none"
          />

          {/* Upper Teeth */}
          <g {...interactiveProps('upperTeeth')}>
            <path
              d="M 80 152 Q 100 149 120 152 L 118 159 Q 100 160 82 159 Z"
              {...regionStyle('upperTeeth', '#E5EFE8', '#9CB0A3')}
            />
          </g>

          {/* Lower Teeth */}
          <g {...interactiveProps('lowerTeeth')}>
            <path
              d="M 82 168 Q 100 170 118 168 L 117 174 Q 100 176 83 174 Z"
              {...regionStyle('lowerTeeth', '#D8E6DD', '#8FA697')}
            />
          </g>

          {/* Tongue */}
          <g {...interactiveProps('tongue')}>
            <path
              d="M 86 164 Q 100 159 114 164 Q 112 172 100 172 Q 88 172 86 164 Z"
              {...regionStyle('tongue', '#B95463', '#E07A88')}
            />
          </g>

          {/* Upper Lip */}
          <g {...interactiveProps('upperLip')}>
            <path
              d="M 71 151 Q 87 141 100 146 Q 113 141 129 151 Q 113 152 100 150 Q 87 152 71 151 Z"
              {...regionStyle('upperLip', '#3E6B50', '#7FB695')}
            />
          </g>

          {/* Lower Lip */}
          <g {...interactiveProps('lowerLip')}>
            <path
              d="M 72 153 Q 86 177 100 178 Q 114 177 128 153 Q 114 184 100 185 Q 86 184 72 153 Z"
              {...regionStyle('lowerLip', '#365E46', '#7FB695')}
            />
          </g>
        </svg>
      </div>

      {activeRegion && (
        <div className="px-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[10px] text-[#DCE8DC] flex items-center justify-between gap-2">
          <span className="font-extrabold text-[#F3C454]">{FACE_REGION_META[activeRegion].label}</span>
          <span className="text-[9px] text-[#9CB0A3] truncate">{FACE_REGION_META[activeRegion].hint}</span>
        </div>
      )}

      {/* Quick Part Pills for fast 1-tap selection */}
      <div className="flex flex-wrap gap-1">
        {ALL_REGIONS.map((reg) => {
          const active = selectedRegion === reg;
          return (
            <button
              key={reg}
              type="button"
              onClick={() => onSelectRegion(reg)}
              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border transition-colors ${
                active
                  ? 'bg-[#F3C454] text-[#0B1710] border-[#D99B26]'
                  : 'bg-[#15251B] text-[#C4D6CA] border-[#365B43] hover:border-[#4ADE80]'
              }`}
            >
              {FACE_REGION_META[reg].label}
            </button>
          );
        })}
      </div>
    </div>
  );
};
