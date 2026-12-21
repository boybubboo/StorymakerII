import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import {
  LIVE_FACE_CALIBRATION_STEPS,
  type LiveFaceCalibrationProfile,
  type LiveFaceCaptureFrame,
} from '../../../three/facialRig/gnmFaceTracker';

interface StoryFaceCalibrationWizardProps {
  liveFaceCaptureRef: React.MutableRefObject<LiveFaceCaptureFrame | null>;
  existingCalibration: LiveFaceCalibrationProfile | null;
  onRecenterHeadPose?: () => void;
  onCommitCalibration: (profile: LiveFaceCalibrationProfile) => void;
  onClose: () => void;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * p)));
  return sorted[idx];
}

export const StoryFaceCalibrationWizard: React.FC<StoryFaceCalibrationWizardProps> = ({
  liveFaceCaptureRef,
  existingCalibration,
  onRecenterHeadPose,
  onCommitCalibration,
  onClose,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [stepCapturedFlash, setStepCapturedFlash] = useState(false);
  const [hasFaceNow, setHasFaceNow] = useState(true);

  const [draftBaselines, setDraftBaselines] = useState<Record<string, number>>(
    () => ({ ...(existingCalibration?.baselines ?? {}) })
  );
  const [draftPeaks, setDraftPeaks] = useState<Record<string, number>>(
    () => ({ ...(existingCalibration?.peaks ?? {}) })
  );
  const [completedSteps, setCompletedSteps] = useState<string[]>(
    () => [...(existingCalibration?.completedSteps ?? [])]
  );

  const liveMeterFillRef = useRef<HTMLDivElement | null>(null);
  const liveMeterTextRef = useRef<HTMLSpanElement | null>(null);
  const step = LIVE_FACE_CALIBRATION_STEPS[stepIdx];
  const stepRef = useRef(step);
  stepRef.current = step;

  // Lightweight live signal readout for the current calibration pose
  useEffect(() => {
    let rafId = 0;
    let lastFace = true;
    const tick = () => {
      const frame = liveFaceCaptureRef.current;
      const detected = Boolean(frame?.hasFace);
      if (detected !== lastFace) {
        lastFace = detected;
        setHasFaceNow(detected);
      }

      const activeStep = stepRef.current;
      let level = 0;
      if (frame?.hasFace && frame.rawBlendshapes) {
        if (activeStep.mode === 'baseline') {
          // For neutral step, show calm stability (inverse of stray jaw/brow/smile activity)
          const activity = Math.max(
            frame.rawBlendshapes.jawOpen ?? 0,
            frame.rawBlendshapes.browInnerUp ?? 0,
            frame.rawBlendshapes.mouthSmileLeft ?? 0,
            frame.rawBlendshapes.mouthSmileRight ?? 0
          );
          level = Math.max(0.08, Math.min(1, 1 - activity));
        } else {
          for (const ch of activeStep.channels) {
            const v = frame.rawBlendshapes[ch] ?? 0;
            if (v > level) level = v;
          }
        }
      }

      if (liveMeterFillRef.current) {
        liveMeterFillRef.current.style.width = `${Math.round(Math.min(1, level) * 100)}%`;
      }
      if (liveMeterTextRef.current) {
        liveMeterTextRef.current.textContent = `${Math.round(Math.min(1, level) * 100)}%`;
      }

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [liveFaceCaptureRef]);

  const commitDraftProfile = (
    nextBaselines: Record<string, number>,
    nextPeaks: Record<string, number>,
    nextCompleted: string[]
  ) => {
    onCommitCalibration({
      baselines: nextBaselines,
      peaks: nextPeaks,
      completedSteps: nextCompleted,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCaptureStep = () => {
    if (capturing) return;
    setCapturing(true);
    setCaptureProgress(0);
    setStepCapturedFlash(false);

    if (step.mode === 'baseline') {
      onRecenterHeadPose?.();
    }

    const durationMs = 820;
    const startMs = performance.now();
    const samples: Record<string, number[]> = {};
    for (const ch of step.channels) {
      samples[ch] = [];
    }

    let rafId = 0;
    const collect = (now: number) => {
      const elapsed = now - startMs;
      const pct = Math.min(1, elapsed / durationMs);
      setCaptureProgress(pct);

      const frame = liveFaceCaptureRef.current;
      if (frame?.hasFace && frame.rawBlendshapes) {
        for (const ch of step.channels) {
          const val = frame.rawBlendshapes[ch];
          if (typeof val === 'number' && Number.isFinite(val)) {
            samples[ch].push(val);
          }
        }
      }

      if (pct < 1) {
        rafId = requestAnimationFrame(collect);
        return;
      }

      // Compute robust median (baseline) or 90th-percentile peak (extreme expression)
      const nextBaselines = { ...draftBaselines };
      const nextPeaks = { ...draftPeaks };
      let capturedAny = false;

      for (const ch of step.channels) {
        const arr = samples[ch];
        if (!arr || arr.length === 0) continue;
        capturedAny = true;
        if (step.mode === 'baseline') {
          nextBaselines[ch] = Math.round(percentile(arr, 0.5) * 1000) / 1000;
        } else {
          const peakVal = percentile(arr, 0.9);
          const base = nextBaselines[ch] ?? 0;
          // Only record meaningful peaks above baseline
          if (peakVal - base >= 0.045) {
            nextPeaks[ch] = Math.round(peakVal * 1000) / 1000;
          }
        }
      }

      const nextCompleted = capturedAny
        ? Array.from(new Set([...completedSteps, step.id]))
        : completedSteps;

      setDraftBaselines(nextBaselines);
      setDraftPeaks(nextPeaks);
      setCompletedSteps(nextCompleted);
      commitDraftProfile(nextBaselines, nextPeaks, nextCompleted);

      setCapturing(false);
      setStepCapturedFlash(true);

      window.setTimeout(() => {
        setStepCapturedFlash(false);
        if (stepIdx < LIVE_FACE_CALIBRATION_STEPS.length - 1) {
          setStepIdx((i) => Math.min(LIVE_FACE_CALIBRATION_STEPS.length - 1, i + 1));
        } else {
          onClose();
        }
      }, 420);
    };

    rafId = requestAnimationFrame(collect);
    return () => cancelAnimationFrame(rafId);
  };

  const isStepDone = completedSteps.includes(step.id);

  return (
    <div className="p-2.5 rounded-xl bg-[#0A1811] border border-[#F3C454]/70 shadow-[0_8px_22px_rgba(0,0,0,0.35)] space-y-2.5 text-[#EAF6EE]">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles size={12} className="text-[#F3C454] shrink-0" />
          <span className="text-[10px] font-black uppercase tracking-wider text-[#F3C454] truncate">
            Face Calibration · {stepIdx + 1}/{LIVE_FACE_CALIBRATION_STEPS.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close calibration"
          aria-label="Close calibration"
          className="p-0.5 rounded-md text-[#95B8A1] hover:text-white hover:bg-[#193324] transition-colors"
        >
          <X size={12} />
        </button>
      </div>

      {/* Clickable step progress dots */}
      <div className="grid grid-cols-9 gap-1">
        {LIVE_FACE_CALIBRATION_STEPS.map((s, idx) => {
          const done = completedSteps.includes(s.id);
          const current = idx === stepIdx;
          return (
            <button
              key={s.id}
              type="button"
              disabled={capturing}
              onClick={() => setStepIdx(idx)}
              title={`${idx + 1}. ${s.shortLabel}${done ? ' (Calibrated)' : ''}`}
              className={`h-1.5 rounded-full transition-all ${
                current
                  ? 'bg-[#F3C454] shadow-[0_0_6px_rgba(243,196,84,0.7)]'
                  : done
                  ? 'bg-[#22C55E]'
                  : 'bg-[#1D3928] hover:bg-[#2F5940]'
              }`}
            />
          );
        })}
      </div>

      {/* Active pose prompt */}
      <div className="p-2 rounded-lg bg-[#0F2318] border border-[#284A36] space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-xs font-black text-white">{step.title}</span>
          {isStepDone && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#143622] border border-[#2C6B45] text-[9px] font-bold text-[#86EFAC]">
              <Check size={9} />
              Saved
            </span>
          )}
        </div>
        <p className="text-[11px] leading-snug text-[#C4DEC9]">{step.instruction}</p>

        {/* Live pose signal bar */}
        <div className="pt-1 space-y-1">
          <div className="flex items-center justify-between text-[9px] font-bold text-[#8FB39C]">
            <span>{step.mode === 'baseline' ? 'Relaxed Steadiness' : 'Live Pose Signal'}</span>
            <span ref={liveMeterTextRef} className="tabular-nums text-[#86EFAC]">
              0%
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#07110C] overflow-hidden border border-[#203C2B]">
            <div
              ref={liveMeterFillRef}
              className="h-full rounded-full bg-gradient-to-r from-[#22C55E] to-[#F3C454] transition-[width] duration-75"
              style={{ width: '0%' }}
            />
          </div>
        </div>
      </div>

      {!hasFaceNow && (
        <div className="px-2 py-1 rounded-lg bg-[#2A1D0A] border border-[#F3C454]/50 text-[10px] font-semibold text-[#FDE68A]">
          No face detected — turn on Low-Light Boost or face the camera.
        </div>
      )}

      {/* Primary Capture Button with live sampling fill */}
      <button
        type="button"
        disabled={capturing || !hasFaceNow}
        onClick={handleCaptureStep}
        className={`relative w-full h-8 rounded-lg overflow-hidden text-[11px] font-black border transition-colors disabled:opacity-45 ${
          stepCapturedFlash
            ? 'bg-[#22C55E] text-[#052010] border-[#86EFAC]'
            : 'bg-[#F3C454] hover:bg-[#EAB308] text-[#0A1710] border-[#FDE68A]'
        }`}
      >
        {capturing && (
          <div
            className="absolute inset-y-0 left-0 bg-[#22C55E]/40 transition-[width] duration-75"
            style={{ width: `${Math.round(captureProgress * 100)}%` }}
          />
        )}
        <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
          {stepCapturedFlash ? (
            <>
              <Check size={13} />
              <span>Captured!</span>
            </>
          ) : capturing ? (
            <span>Hold pose… {Math.round(captureProgress * 100)}%</span>
          ) : (
            <span>Hold &amp; Capture {step.shortLabel}</span>
          )}
        </span>
      </button>

      {/* Navigation row */}
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          disabled={capturing || stepIdx === 0}
          onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          className="h-6 px-2 rounded-md bg-[#12261A] hover:bg-[#1B3726] disabled:opacity-35 border border-[#2A4A36] text-[10px] font-bold text-[#C6DFCD] inline-flex items-center gap-0.5"
        >
          <ChevronLeft size={11} />
          <span>Back</span>
        </button>

        <button
          type="button"
          disabled={capturing}
          onClick={() => {
            if (stepIdx < LIVE_FACE_CALIBRATION_STEPS.length - 1) {
              setStepIdx((i) => i + 1);
            } else {
              onClose();
            }
          }}
          className="h-6 px-2 rounded-md bg-[#12261A] hover:bg-[#1B3726] disabled:opacity-35 border border-[#2A4A36] text-[10px] font-bold text-[#C6DFCD] inline-flex items-center gap-0.5"
        >
          <span>{stepIdx < LIVE_FACE_CALIBRATION_STEPS.length - 1 ? 'Skip' : 'Finish'}</span>
          <ChevronRight size={11} />
        </button>
      </div>
    </div>
  );
};
