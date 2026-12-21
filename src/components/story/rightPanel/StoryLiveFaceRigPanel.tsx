import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  createDefaultLiveFaceRigTuning,
  LIVE_FACE_CALIBRATION_STEPS,
  LIVE_FACE_PART_ORDER,
  type LiveFaceCalibrationProfile,
  type LiveFaceCaptureFrame,
  type LiveFacePartId,
  type LiveFacePartTuning,
  type LiveFaceRigTuning,
} from '../../../three/facialRig/gnmFaceTracker';
import { StoryFaceCalibrationWizard } from './StoryFaceCalibrationWizard';

interface PartMeta {
  id: LiveFacePartId;
  label: string;
  restLabel: string;
  restNegLabel: string;
  restPosLabel: string;
}

const FACE_PART_META: PartMeta[] = [
  {
    id: 'brows',
    label: 'Eyebrows',
    restLabel: 'Resting Brow Height',
    restNegLabel: 'Lowered',
    restPosLabel: 'Raised',
  },
  {
    id: 'eyes',
    label: 'Eyes & Blink',
    restLabel: 'Resting Eyelid Open',
    restNegLabel: 'Sleepy',
    restPosLabel: 'Wide',
  },
  {
    id: 'jaw',
    label: 'Jaw & Open Mouth',
    restLabel: 'Resting Jaw Open',
    restNegLabel: 'Tight',
    restPosLabel: 'Open',
  },
  {
    id: 'lips',
    label: 'Smile, Frown & Lips',
    restLabel: 'Resting Mouth Mood',
    restNegLabel: 'Frown',
    restPosLabel: 'Smile',
  },
  {
    id: 'cheeks',
    label: 'Cheeks & Nose',
    restLabel: 'Resting Cheek Puff',
    restNegLabel: 'Hollow',
    restPosLabel: 'Puffed',
  },
  {
    id: 'tongue',
    label: 'Tongue',
    restLabel: 'Resting Tongue Out',
    restNegLabel: 'Tucked',
    restPosLabel: 'Out',
  },
  {
    id: 'head',
    label: 'Head Motion',
    restLabel: 'Resting Head Pitch',
    restNegLabel: 'Chin Up',
    restPosLabel: 'Chin Down',
  },
];

interface StoryLiveFaceRigPanelProps {
  liveFaceCamOpen: boolean;
  liveFaceCaptureRef: React.MutableRefObject<LiveFaceCaptureFrame | null>;
  tuning: LiveFaceRigTuning;
  calibration: LiveFaceCalibrationProfile | null;
  onChangeTuning: (next: LiveFaceRigTuning) => void;
  onChangeCalibration: (next: LiveFaceCalibrationProfile | null) => void;
  onOpenLiveFaceCam: () => void;
  onRecenterHeadPose?: () => void;
}

export const StoryLiveFaceRigPanel: React.FC<StoryLiveFaceRigPanelProps> = ({
  liveFaceCamOpen,
  liveFaceCaptureRef,
  tuning,
  calibration,
  onChangeTuning,
  onChangeCalibration,
  onOpenLiveFaceCam,
  onRecenterHeadPose,
}) => {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [expandedParts, setExpandedParts] = useState<Record<string, boolean>>({});
  const [tunerExpandedWhenClosed, setTunerExpandedWhenClosed] = useState(false);

  // Direct DOM refs for 30fps VU signal bars (zero React re-renders during webcam capture)
  const meterBarRefs = useRef<Partial<Record<LiveFacePartId, HTMLDivElement | null>>>({});
  const meterPctRefs = useRef<Partial<Record<LiveFacePartId, HTMLSpanElement | null>>>({});

  const showFullPanel = liveFaceCamOpen || tunerExpandedWhenClosed || wizardOpen;

  useEffect(() => {
    if (!liveFaceCamOpen || !showFullPanel) return;
    let rafId = 0;
    let lastDraw = 0;
    const loop = (now: number) => {
      if (now - lastDraw >= 33) {
        lastDraw = now;
        const frame = liveFaceCaptureRef.current;
        for (const partId of LIVE_FACE_PART_ORDER) {
          const level = frame?.hasFace ? frame.partLevels?.[partId] ?? 0 : 0;
          const pct = Math.round(Math.min(1, Math.max(0, level)) * 100);
          const bar = meterBarRefs.current[partId];
          if (bar) {
            bar.style.width = `${pct}%`;
            bar.style.backgroundColor =
              pct >= 85 ? '#F59E0B' : pct >= 45 ? '#22C55E' : '#4ADE80';
          }
          const lbl = meterPctRefs.current[partId];
          if (lbl) {
            lbl.textContent = `${pct}%`;
          }
        }
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [liveFaceCamOpen, showFullPanel, liveFaceCaptureRef]);

  const updatePart = (partId: LiveFacePartId, patch: Partial<LiveFacePartTuning>) => {
    onChangeTuning({
      ...tuning,
      parts: {
        ...tuning.parts,
        [partId]: {
          ...tuning.parts[partId],
          ...patch,
        },
      },
    });
  };

  const applyPerformancePreset = (gainValue: number, sensitivityValue: number) => {
    const nextParts = { ...tuning.parts };
    for (const id of LIVE_FACE_PART_ORDER) {
      nextParts[id] = {
        ...nextParts[id],
        gain: id === 'head' ? Math.min(1.5, gainValue) : gainValue,
        sensitivity: sensitivityValue,
      };
    }
    onChangeTuning({
      ...tuning,
      parts: nextParts,
    });
  };

  const allExpanded = LIVE_FACE_PART_ORDER.every((id) => expandedParts[id]);
  const toggleExpandAll = () => {
    const nextVal = !allExpanded;
    const next: Record<string, boolean> = {};
    for (const id of LIVE_FACE_PART_ORDER) {
      next[id] = nextVal;
    }
    setExpandedParts(next);
  };

  const calCount = calibration?.completedSteps?.length ?? 0;
  const calTotal = LIVE_FACE_CALIBRATION_STEPS.length;

  // Contextual compact bar when Live Face Cam is closed
  if (!showFullPanel) {
    return (
      <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#E6F0E4]/70 dark:bg-[#0B1710] border border-[#365B43]/60 text-[10px]">
        <div className="flex items-center gap-1.5 min-w-0 text-slate-700 dark:text-[#A9C9B3] font-semibold">
          <Activity size={11} className="text-[#22C55E] shrink-0" />
          <span className="truncate">
            {calCount > 0
              ? `Face Calibrated (${calCount}/${calTotal})`
              : 'Face Rig Tuner & Calibration'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setTunerExpandedWhenClosed(true)}
          className="px-2 py-0.5 rounded-md bg-[#14291D] hover:bg-[#1D3929] border border-[#2E543D] text-[#86EFAC] font-bold shrink-0"
        >
          Tune
        </button>
      </div>
    );
  }

  return (
    <div className="p-2.5 rounded-xl bg-[#E6F0E4]/85 dark:bg-[#0B1710] border border-[#365B43] space-y-2.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#86EFAC]">
          <Activity size={12} />
          <span>Face Rig Signal &amp; Tuner</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleExpandAll}
            title={allExpanded ? 'Collapse part sliders' : 'Expand all part sensitivity & rest sliders'}
            className="px-1.5 py-0.5 rounded-md bg-[#13261B] hover:bg-[#1C3828] border border-[#2C4F3A] text-[9px] font-bold text-[#BFE0CA]"
          >
            {allExpanded ? 'Compact' : 'All Sliders'}
          </button>
          <button
            type="button"
            onClick={() => onChangeTuning(createDefaultLiveFaceRigTuning())}
            title="Reset all Face Rig tuner sliders to defaults"
            className="p-1 rounded-md bg-[#13261B] hover:bg-[#1C3828] border border-[#2C4F3A] text-[#BFE0CA] hover:text-[#F3C454]"
          >
            <RotateCcw size={10} />
          </button>
          {!liveFaceCamOpen && (
            <button
              type="button"
              onClick={() => setTunerExpandedWhenClosed(false)}
              className="px-1.5 py-0.5 rounded-md bg-[#13261B] border border-[#2C4F3A] text-[9px] font-bold text-[#9CB0A3] hover:text-white"
            >
              Hide
            </button>
          )}
        </div>
      </div>

      {/* Guided Face Calibration Trigger or Inline Wizard */}
      {wizardOpen ? (
        <StoryFaceCalibrationWizard
          liveFaceCaptureRef={liveFaceCaptureRef}
          existingCalibration={calibration}
          onRecenterHeadPose={onRecenterHeadPose}
          onCommitCalibration={onChangeCalibration}
          onClose={() => setWizardOpen(false)}
        />
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (!liveFaceCamOpen) {
                onOpenLiveFaceCam();
              }
              setWizardOpen(true);
            }}
            title="Walk through 9 quick expressions (brows, eyes, jaw, smile, frown, tongue) to map your face's exact range"
            className={`flex-1 h-7 px-2.5 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1.5 border transition-colors ${
              calCount > 0
                ? 'bg-[#122D1D] hover:bg-[#193D28] border-[#387551] text-[#86EFAC]'
                : 'bg-[#F3C454] hover:bg-[#EAB308] border-[#FDE68A] text-[#0A1710]'
            }`}
          >
            <Sparkles size={11} />
            <span>
              {calCount > 0
                ? `Calibrated (${calCount}/${calTotal}) · Recalibrate`
                : 'Calibrate My Face (9 Poses)'}
            </span>
          </button>
          {calCount > 0 && (
            <button
              type="button"
              onClick={() => onChangeCalibration(null)}
              title="Clear personal face calibration"
              className="h-7 px-2 rounded-lg bg-[#13241A] hover:bg-[#2A1818] border border-[#2D4F3B] hover:border-rose-500/60 text-rose-400 transition-colors"
            >
              <Trash2 size={11} />
            </button>
          )}
        </div>
      )}

      {/* Low-Light Boost, Blink Stabilizer, Smoothing & Performance Presets */}
      <div className="p-2 rounded-lg bg-[#08130D] border border-[#244330] space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() =>
              onChangeTuning({ ...tuning, lowLightBoost: !tuning.lowLightBoost })
            }
            title="Brightens contrast before tracking and stabilizes jitter for dim rooms"
            className={`h-6 px-2 rounded-md text-[10px] font-bold inline-flex items-center justify-center gap-1 border transition-colors ${
              tuning.lowLightBoost
                ? 'bg-[#F3C454] text-[#0A1710] border-[#FDE68A]'
                : 'bg-[#112318] text-[#B8D7C3] border-[#294935] hover:border-[#F3C454]/60'
            }`}
          >
            <Sun size={11} />
            <span>Low-Light Boost</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeTuning({ ...tuning, blinkStabilizer: !tuning.blinkStabilizer })
            }
            title="Prevents uneven eyelid flutter in poor lighting while keeping intentional winks"
            className={`h-6 px-2 rounded-md text-[10px] font-bold inline-flex items-center justify-center gap-1 border transition-colors ${
              tuning.blinkStabilizer
                ? 'bg-[#153522] text-[#86EFAC] border-[#35734E]'
                : 'bg-[#112318] text-[#8EA998] border-[#294935]'
            }`}
          >
            <Sliders size={10} />
            <span>Blink Stabilizer</span>
          </button>
        </div>

        {/* Performance Style Quick Presets */}
        <div className="flex items-center justify-between gap-1">
          <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#8FB39C]">
            Style
          </span>
          <div className="inline-flex items-center gap-1">
            {(
              [
                { label: 'Subtle', gain: 0.65, sens: 0.38 },
                { label: 'Natural', gain: 1.0, sens: 0.5 },
                { label: 'Cartoon', gain: 1.65, sens: 0.68 },
              ] as const
            ).map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPerformancePreset(preset.gain, preset.sens)}
                className="px-2 py-0.5 rounded-md bg-[#12261A] hover:bg-[#1D3B29] border border-[#2C503A] hover:border-[#F3C454]/70 text-[9px] font-bold text-[#D5ECDC]"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Global Smoothing Slider */}
        <div className="space-y-0.5">
          <div className="flex items-center justify-between text-[9px] font-bold text-[#9ABAA5]">
            <span>Motion Smoothing (Jitter Filter)</span>
            <span className="tabular-nums text-[#D7EDE0]">
              {Math.round(tuning.smoothing * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.05}
            max={0.85}
            step={0.01}
            value={tuning.smoothing}
            onChange={(e) =>
              onChangeTuning({ ...tuning, smoothing: Number(e.target.value) })
            }
            className="w-full h-1.5 accent-[#22C55E] cursor-pointer"
          />
        </div>
      </div>

      {/* Per-Part Live Signal Meters + Gain / Sensitivity / Resting Offset */}
      <div className="space-y-1.5">
        {FACE_PART_META.map((part) => {
          const pt = tuning.parts[part.id];
          const isOpen = Boolean(expandedParts[part.id]);
          const hasCustomTuning =
            Math.abs(pt.gain - 1) > 0.02 ||
            Math.abs(pt.sensitivity - 0.5) > 0.02 ||
            Math.abs(pt.restOffset) > 0.01;

          return (
            <div
              key={part.id}
              className="rounded-lg bg-[#08130D] border border-[#244330] overflow-hidden"
            >
              {/* Compact row: Part name + Live VU level meter + Expand toggle */}
              <div className="px-2 py-1.5 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedParts((prev) => ({ ...prev, [part.id]: !prev[part.id] }))
                    }
                    className="flex items-center gap-1 min-w-0 text-left text-[10px] font-extrabold text-[#E4F3E9] hover:text-[#F3C454] transition-colors"
                  >
                    {isOpen ? (
                      <ChevronDown size={11} className="text-[#86EFAC] shrink-0" />
                    ) : (
                      <ChevronRight size={11} className="text-[#7EA38B] shrink-0" />
                    )}
                    <span className="truncate">{part.label}</span>
                    {hasCustomTuning && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#F3C454] shrink-0" />
                    )}
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[9px] font-bold text-[#95B8A1] tabular-nums">
                      {Math.round(pt.gain * 100)}%
                    </span>
                    <span
                      ref={(el) => {
                        meterPctRefs.current[part.id] = el;
                      }}
                      className="w-7 text-right text-[9px] font-mono font-bold text-[#86EFAC] tabular-nums"
                    >
                      0%
                    </span>
                  </div>
                </div>

                {/* Live VU signal bar */}
                <div className="h-1.5 rounded-full bg-[#040A06] border border-[#1B3525] overflow-hidden">
                  <div
                    ref={(el) => {
                      meterBarRefs.current[part.id] = el;
                    }}
                    className="h-full rounded-full bg-[#4ADE80] transition-[width] duration-75"
                    style={{ width: '0%' }}
                  />
                </div>

                {/* Always-handy compact Exaggeration / Gain slider */}
                {!isOpen && (
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <span className="text-[8px] font-bold uppercase tracking-wide text-[#739880] w-8 shrink-0">
                      Gain
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={2.4}
                      step={0.05}
                      value={pt.gain}
                      onChange={(e) =>
                        updatePart(part.id, { gain: Number(e.target.value) })
                      }
                      title={`${part.label} exaggeration / gain (${Math.round(pt.gain * 100)}%)`}
                      className="flex-1 h-1 accent-[#F3C454] cursor-pointer"
                    />
                  </div>
                )}
              </div>

              {/* Expanded full controls: Gain + Sensitivity + Resting Bias */}
              {isOpen && (
                <div className="px-2 pb-2 pt-1.5 border-t border-[#1D3828] bg-[#0B1A12] space-y-2">
                  {/* 1. Exaggeration / Gain */}
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[9px] font-bold text-[#A5C4B0]">
                      <span>Exaggeration (Gain)</span>
                      <span className="tabular-nums text-[#F3C454]">
                        {Math.round(pt.gain * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.4}
                      step={0.05}
                      value={pt.gain}
                      onChange={(e) =>
                        updatePart(part.id, { gain: Number(e.target.value) })
                      }
                      className="w-full h-1.5 accent-[#F3C454] cursor-pointer"
                    />
                  </div>

                  {/* 2. Sensitivity (Deadzone & Response Curve) */}
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[9px] font-bold text-[#A5C4B0]">
                      <span>Sensitivity</span>
                      <span className="tabular-nums text-[#86EFAC]">
                        {pt.sensitivity < 0.35
                          ? 'Low · Anti-Jitter'
                          : pt.sensitivity > 0.65
                          ? 'High · Subtle'
                          : 'Balanced'}{' '}
                        ({Math.round(pt.sensitivity * 100)}%)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={pt.sensitivity}
                      onChange={(e) =>
                        updatePart(part.id, { sensitivity: Number(e.target.value) })
                      }
                      className="w-full h-1.5 accent-[#22C55E] cursor-pointer"
                    />
                  </div>

                  {/* 3. Resting Pose / Bias Offset */}
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[9px] font-bold text-[#A5C4B0]">
                      <span>{part.restLabel}</span>
                      <span className="tabular-nums text-[#D7EDE0]">
                        {pt.restOffset > 0.01
                          ? `+${Math.round(pt.restOffset * 100)}% ${part.restPosLabel}`
                          : pt.restOffset < -0.01
                          ? `${Math.round(pt.restOffset * 100)}% ${part.restNegLabel}`
                          : 'Neutral'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.5}
                      max={0.5}
                      step={0.02}
                      value={pt.restOffset}
                      onChange={(e) =>
                        updatePart(part.id, { restOffset: Number(e.target.value) })
                      }
                      className="w-full h-1.5 accent-[#60A5FA] cursor-pointer"
                    />
                  </div>

                  {hasCustomTuning && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          updatePart(part.id, { gain: 1.0, sensitivity: 0.5, restOffset: 0 })
                        }
                        className="text-[9px] font-bold text-[#F3C454] hover:underline"
                      >
                        Reset {part.label}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
