import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Footprints, RotateCcw, Sparkles } from 'lucide-react';
import type { StoryWalkGaitSettings } from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  DEFAULT_STORY_WALK_GAIT,
  normalizeWalkGait,
  STORY_WALK_GAIT_PRESETS,
} from '../storyWalkGait';
import { SliderNumericPair } from './StoryRightShared';

interface StoryWalkGaitControlsProps {
  autoTravel: boolean;
  gait?: StoryWalkGaitSettings | null;
  onChangeAutoTravel: (next: boolean) => void;
  onChangeGait: (next: StoryWalkGaitSettings, recommendedSpeed?: number) => void;
}

export const StoryWalkGaitControls: React.FC<StoryWalkGaitControlsProps> = ({
  autoTravel,
  gait,
  onChangeAutoTravel,
  onChangeGait,
}) => {
  const [showFineSliders, setShowFineSliders] = useState(true);
  const current = normalizeWalkGait(gait);
  const activePreset = STORY_WALK_GAIT_PRESETS.find((p) => p.id === current.styleId);

  const patchGait = (patch: Partial<StoryWalkGaitSettings>) => {
    onChangeGait(
      normalizeWalkGait({
        ...current,
        ...patch,
      })
    );
  };

  return (
    <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
      {/* Auto-Forward Foot-Locked Travel Toggle */}
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => onChangeAutoTravel(!autoTravel)}
          className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-between gap-1.5 ${EMBOSSED_TAB_BASE} ${
            autoTravel ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Footprints size={12} />
            <span>Move Forward Automatically</span>
          </span>
          <span className="font-mono text-[10px] uppercase">
            {autoTravel ? 'On' : 'In-Place'}
          </span>
        </button>
        <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-tight">
          {autoTravel
            ? 'Travel speed auto-locks to pace, leg length & step length so feet never slide.'
            : 'Walks in place (treadmill) unless you add transform keyframes.'}
        </div>
      </div>

      {/* Expressive Walk Style / Mood Presets */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] inline-flex items-center gap-1">
            <Sparkles size={10} />
            <span>Walk Style & Mood</span>
          </div>
          <button
            type="button"
            onClick={() => onChangeGait({ ...DEFAULT_STORY_WALK_GAIT }, 1.0)}
            title="Reset walk feel to Natural"
            className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3] hover:text-[#F3C454] inline-flex items-center gap-0.5"
          >
            <RotateCcw size={10} />
            <span>Reset</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1">
          {STORY_WALK_GAIT_PRESETS.map((preset) => {
            const selected = current.styleId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() =>
                  onChangeGait(
                    normalizeWalkGait({ ...preset.gait }),
                    preset.recommendedSpeed
                  )
                }
                className={`py-1 px-2 rounded-lg text-[10px] font-extrabold text-left truncate ${EMBOSSED_TAB_BASE} ${
                  selected ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                {preset.shortLabel}
              </button>
            );
          })}
        </div>

        {activePreset && (
          <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-tight">
            {activePreset.description}
          </div>
        )}
      </div>

      {/* Fine Gait & Posture Tailoring Sliders */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setShowFineSliders((s) => !s)}
          className="w-full flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC] hover:text-[#F3C454]"
        >
          <span>Tailor Gait & Posture</span>
          {showFineSliders ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        </button>

        {showFineSliders && (
          <div className="space-y-2">
            <SliderNumericPair
              label="Step Length"
              value={current.stepLength}
              min={0.35}
              max={1.65}
              step={0.05}
              unit="x"
              onChange={(stepLength) => patchGait({ stepLength })}
            />
            <SliderNumericPair
              label="Bounce / Bob"
              value={current.bob}
              min={0}
              max={2.0}
              step={0.05}
              unit="x"
              onChange={(bob) => patchGait({ bob })}
            />
            <SliderNumericPair
              label="Side-to-Side Sway"
              value={current.sway}
              min={0}
              max={2.0}
              step={0.05}
              unit="x"
              onChange={(sway) => patchGait({ sway })}
            />
            <SliderNumericPair
              label="Posture (Proud ↔ Hunched)"
              value={current.posture}
              min={-1}
              max={1}
              step={0.05}
              onChange={(posture) => patchGait({ posture })}
            />
            <SliderNumericPair
              label="Shoulders Back"
              value={current.shouldersBack}
              min={-1}
              max={1}
              step={0.05}
              onChange={(shouldersBack) => patchGait({ shouldersBack })}
            />
            <SliderNumericPair
              label="Head Tilt (Down ↔ Up)"
              value={current.headTilt}
              min={-1}
              max={1}
              step={0.05}
              onChange={(headTilt) => patchGait({ headTilt })}
            />
            <SliderNumericPair
              label="Arm Swing"
              value={current.armSwing}
              min={0}
              max={1.85}
              step={0.05}
              unit="x"
              onChange={(armSwing) => patchGait({ armSwing })}
            />
            <SliderNumericPair
              label="Knee Lift"
              value={current.kneeLift}
              min={0.4}
              max={1.7}
              step={0.05}
              unit="x"
              onChange={(kneeLift) => patchGait({ kneeLift })}
            />
            <SliderNumericPair
              label="Feet Track (In ↔ Out)"
              value={current.feetSpreadDeg}
              min={-16}
              max={16}
              step={1}
              unit="°"
              onChange={(feetSpreadDeg) => patchGait({ feetSpreadDeg })}
            />
          </div>
        )}
      </div>
    </div>
  );
};
