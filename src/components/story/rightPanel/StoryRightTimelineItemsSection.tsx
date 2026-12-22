import React, { useState } from 'react';
import {
  BookmarkCheck,
  Camera,
  Copy,
  Eye,
  EyeOff,
  Flag,
  FlipHorizontal2,
  KeyRound,
  Layers,
  Pin,
  Repeat,
  Scissors,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  CustomMotionPreset,
  StoryAnimationLayer,
  StoryAnimLayerMask,
  StoryBeatMarker,
  StoryCameraLookCue,
  StoryCurveInterpolation,
  StoryMotionChainStep,
  StorySceneKeyframe,
  StorySceneState,
} from '../../../types/maker';
import type { MakerStore } from '../../../store/useMakerStore';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  clampNum,
  formatFrameTimecode,
  getStoryMotionPresetDefault,
  loadStoryMotionPresetDefaults,
  resolveMotionChainSpans,
  saveStoryMotionPresetDefaults,
  STORY_LOOK_PRESETS,
} from '../storyHelpers';
import {
  getActiveTargetLayer,
  getNormalizedItemLayers,
  LAYER_MASK_OPTIONS,
} from '../storyLayerCurveHelpers';
import { isLocomotionSlot } from '../storyWalkGait';
import {
  normalizeStoryHandGripValue,
  StoryHandGripControllerCard,
} from './StoryHandGripControllerCard';
import { StoryMixamoClipControls } from './StoryMixamoClipControls';
import { SliderNumericPair } from './StoryRightShared';
import { StoryWalkGaitControls } from './StoryWalkGaitControls';

interface StoryRightMotionClipSectionProps {
  sceneState: StorySceneState;
  itemId: string;
  stepId: string;
  playhead: number;
  store?: MakerStore;
  onUpdateMotionStep: (
    itemId: string,
    stepId: string,
    patch: Partial<StoryMotionChainStep>
  ) => void;
  onSplitMotionStep: (itemId: string, stepId: string, splitTimeNorm: number) => void;
  onDuplicateMotionStep: (itemId: string, stepId: string) => void;
  onDeleteMotionStep: (itemId: string, stepId: string) => void;
}

export const StoryRightMotionClipSection: React.FC<StoryRightMotionClipSectionProps> = ({
  sceneState,
  itemId,
  stepId,
  playhead,
  store,
  onUpdateMotionStep,
  onSplitMotionStep,
  onDuplicateMotionStep,
  onDeleteMotionStep,
}) => {
  const item = sceneState.items.find((i) => i.id === itemId);
  const step = item?.motionChain?.find((s) => s.id === stepId);
  const [saveStatusMsg, setSaveStatusMsg] = useState<string | null>(null);
  const [showSaveNewModal, setShowSaveNewModal] = useState(false);
  const [newMotionName, setNewMotionName] = useState('');

  if (!item || !step) return null;
  const dur = Math.max(1, sceneState.duration);
  const spans = resolveMotionChainSpans(item.motionChain ?? []);
  const curSpan = spans.find((s) => s.step.id === step.id);
  const startNorm = curSpan?.startTime ?? step.startTime ?? 0;
  const spanNorm = curSpan?.durationNorm ?? step.durationNorm ?? 0.25;
  const isOverlay =
    step.bodyMask === 'upperBody' ||
    step.bodyMask === 'armsOnly' ||
    step.bodyMask === 'headFace';
  const prevBaseSpan = !isOverlay
    ? spans
        .filter((s) => {
          const m = s.step.bodyMask ?? 'fullBody';
          return (
            s.step.id !== step.id &&
            (m === 'fullBody' || m === 'legsOnly') &&
            s.startTime < startNorm
          );
        })
        .sort((a, b) => a.startTime - b.startTime)
        .pop()
    : undefined;

  const handleSaveAsDefault = () => {
    const activeLayer = item ? getActiveTargetLayer(item) : null;
    const defaults = loadStoryMotionPresetDefaults();
    const effectivePuppetPose = step.puppetPose ?? activeLayer?.puppetPose ?? item.puppetPose;
    const effectiveHandPoses =
      step.mixControl?.handPoses ?? activeLayer?.handPoses ?? item.handPoses;

    const presetKey = step.presetId || step.slot;
    defaults[presetKey] = {
      speed: step.speed,
      blendIn: step.blendIn,
      blendOut: step.blendOut,
      mirror: step.mirror,
      loop: step.loop,
      holdPose: step.holdPose,
      walkGait: step.walkGait,
      puppetPose: effectivePuppetPose ? { ...effectivePuppetPose } : undefined,
      handPoses: effectiveHandPoses ? { ...effectiveHandPoses } : undefined,
    };
    if (step.slot && step.slot !== presetKey) {
      defaults[step.slot] = defaults[presetKey];
    }
    saveStoryMotionPresetDefaults(defaults);

    onUpdateMotionStep(item.id, step.id, {
      puppetPose: effectivePuppetPose ? { ...effectivePuppetPose } : undefined,
      mixControl: {
        ...(step.mixControl ?? {}),
        handPoses: effectiveHandPoses ? { ...effectiveHandPoses } : undefined,
      },
    });

    setSaveStatusMsg(`✓ Saved as default for ${step.label}`);
    setTimeout(() => setSaveStatusMsg(null), 3500);
  };

  const handleConfirmSaveNewMotion = () => {
    const activeLayer = item ? getActiveTargetLayer(item) : null;
    const effectivePuppetPose = step.puppetPose ?? activeLayer?.puppetPose ?? item.puppetPose;
    const effectiveHandPoses =
      step.mixControl?.handPoses ?? activeLayer?.handPoses ?? item.handPoses;
    const newId = `mot_custom_${uid()}`;
    const name = newMotionName.trim() || `${step.label} (Custom)`;

    if (store?.updateProject) {
      const newPreset: CustomMotionPreset = {
        id: newId,
        name,
        slot: step.slot,
        category: 'custom',
        duration: (step.sourceDurationSec ?? 2.0) / Math.max(0.2, step.speed),
        loop: Boolean(step.loop),
        easing: 'easeOut',
        keyframes: [],
        updatedAt: new Date().toISOString(),
        blendInSec: step.blendIn,
        blendOutSec: step.blendOut,
        sourcePresetId: step.presetId,
        sourceType: 'custom',
      };
      store.updateProject(`Save custom motion "${name}"`, (proj) => {
        const lib = proj.customMotionLibrary ?? [];
        return {
          ...proj,
          customMotionLibrary: [...lib.filter((p) => p.id !== newId), newPreset],
        };
      });
    }

    const defaults = loadStoryMotionPresetDefaults();
    defaults[newId] = {
      speed: step.speed,
      blendIn: step.blendIn,
      blendOut: step.blendOut,
      mirror: step.mirror,
      loop: step.loop,
      holdPose: step.holdPose,
      walkGait: step.walkGait,
      puppetPose: effectivePuppetPose ? { ...effectivePuppetPose } : undefined,
      handPoses: effectiveHandPoses ? { ...effectiveHandPoses } : undefined,
    };
    saveStoryMotionPresetDefaults(defaults);

    onUpdateMotionStep(item.id, step.id, {
      presetId: newId,
      label: name,
      puppetPose: effectivePuppetPose ? { ...effectivePuppetPose } : undefined,
      mixControl: {
        ...(step.mixControl ?? {}),
        handPoses: effectiveHandPoses ? { ...effectiveHandPoses } : undefined,
      },
    });

    setShowSaveNewModal(false);
    setNewMotionName('');
    setSaveStatusMsg(`✓ Saved new motion "${name}" to library`);
    setTimeout(() => setSaveStatusMsg(null), 4000);
  };

  const clipHasPuppetOverrides = Boolean(
    (step.puppetPose && Object.keys(step.puppetPose).length > 0) ||
    (step.handPoses && Object.keys(step.handPoses).length > 0) ||
    (step.mixControl?.handPoses && Object.keys(step.mixControl.handPoses).length > 0)
  );
  const presetDefault =
    (step.presetId ? getStoryMotionPresetDefault(step.presetId) : null) ??
    (step.slot ? getStoryMotionPresetDefault(step.slot) : null);
  const hasCustomOverrides = clipHasPuppetOverrides || Boolean(presetDefault);

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center justify-between">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="truncate">{step.label}</span>
          {hasCustomOverrides && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-black bg-[#F3C454]/15 border border-[#F3C454]/60 text-[#B45309] dark:text-[#F3C454] shrink-0"
              title="Personalized animation: custom body/hand pose overrides or saved defaults applied"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#F3C454] shadow-[0_0_5px_rgba(243,196,84,0.85)]" />
              Customized
            </span>
          )}
        </div>
        <span className="text-[10px] text-slate-500 font-mono shrink-0">Slot: {step.slot}</span>
      </div>

      {/* Preset Library & Defaults Section */}
      <div className="p-2 rounded-xl bg-[#E6F0E4]/80 dark:bg-[#15251B]/90 border border-[#365B43] space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC]">
          <span>Motion Customization</span>
          <span className="text-[9px] font-normal text-slate-500">Reusable Adjustments</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={handleSaveAsDefault}
            className={`py-2 px-1.5 rounded-lg text-[10.5px] font-black inline-flex items-center justify-center gap-1 shadow-sm ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            title={`Save current adjustments (speed, pose, and hand grip) as the permanent default for ${step.label}`}
          >
            <BookmarkCheck size={12} />
            <span>Save as Default</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setNewMotionName(`${step.label} (Custom)`);
              setShowSaveNewModal(true);
            }}
            className={`py-2 px-1.5 rounded-lg text-[10.5px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:border-[#F3C454]`}
            title="Save these adjustments as a new named motion preset in your project library"
          >
            <Sparkles size={12} className="text-[#F3C454]" />
            <span>Save as New Motion</span>
          </button>
        </div>
        {saveStatusMsg && (
          <div className="text-[10px] font-bold text-emerald-900 dark:text-[#F3C454] bg-emerald-500/15 dark:bg-emerald-950/50 px-2 py-1 rounded border border-emerald-500/40 text-center animate-fade-in">
            {saveStatusMsg}
          </div>
        )}
        {showSaveNewModal && (
          <div className="p-2 rounded-lg bg-[#D1E2CE]/80 dark:bg-[#0F1C14] border border-[#365B43] space-y-1.5 pt-2">
            <div className="text-[10px] font-bold text-slate-800 dark:text-white">
              Name for New Motion Preset:
            </div>
            <input
              type="text"
              value={newMotionName}
              onChange={(e) => setNewMotionName(e.target.value)}
              placeholder="e.g. Seated Idle (Hands on Lap)"
              className="w-full px-2 py-1 rounded text-xs bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] font-bold focus:outline-none"
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowSaveNewModal(false)}
                className="px-2 py-1 rounded text-[10px] font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSaveNewMotion}
                className={`px-3 py-1 rounded text-[10px] font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                Save to Library
              </button>
            </div>
          </div>
        )}
      </div>
      <SliderNumericPair
        label="Speed (Time-Stretch)"
        value={step.speed}
        min={0.25}
        max={2.5}
        step={0.05}
        unit="x"
        onChange={(speed) => onUpdateMotionStep(item.id, step.id, { speed })}
      />
      <SliderNumericPair
        label="Clip Start"
        value={startNorm * dur}
        min={0}
        max={dur * (1 - spanNorm)}
        step={0.05}
        unit="s"
        onChange={(sec) =>
          onUpdateMotionStep(item.id, step.id, {
            startTime: clampNum(sec / dur, 0, 1 - spanNorm),
          })
        }
      />
      <SliderNumericPair
        label="Clip Duration"
        value={spanNorm * dur}
        min={0.2}
        max={dur * (1 - startNorm)}
        step={0.05}
        unit="s"
        onChange={(sec) =>
          onUpdateMotionStep(item.id, step.id, {
            durationNorm: clampNum(sec / dur, 0.04, 1 - startNorm),
          })
        }
      />
      <div className="pt-1 border-t border-[#365B43]/40 space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          <span>Transition Blend Pace</span>
          <span className="font-mono tabular-nums text-emerald-900 dark:text-[#F3C454]">
            {step.blendIn.toFixed(2)}s
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {[
            { label: 'Quick', sec: 0.15 },
            { label: 'Natural', sec: 0.35 },
            { label: 'Slow', sec: 0.8 },
            { label: 'Dreamy', sec: 1.5 },
          ].map((p) => {
            const active = Math.abs(step.blendIn - p.sec) < 0.03;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => onUpdateMotionStep(item.id, step.id, { blendIn: p.sec })}
                title={`Set Blend In transition to ${p.sec.toFixed(2)}s`}
                className={`py-1 px-1 rounded text-[9px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                  active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        {prevBaseSpan && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                const touchStart = clampNum(
                  prevBaseSpan.startTime + prevBaseSpan.durationNorm,
                  0,
                  1 - spanNorm
                );
                onUpdateMotionStep(item.id, step.id, {
                  startTime: touchStart,
                  blendIn: Math.max(0.35, step.blendIn),
                });
              }}
              title="Align clip start cleanly against previous clip's end"
              className={`py-1 px-1.5 rounded-lg text-[9px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              Touch Previous
            </button>
            <button
              type="button"
              onClick={() => {
                const overlapDurSec = clampNum(
                  Math.max(0.35, step.blendIn),
                  0.2,
                  Math.min(
                    2.5,
                    spanNorm * dur * 0.75,
                    prevBaseSpan.durationNorm * dur * 0.75
                  )
                );
                const overlapStart = clampNum(
                  prevBaseSpan.startTime + prevBaseSpan.durationNorm - overlapDurSec / dur,
                  0,
                  1 - spanNorm
                );
                onUpdateMotionStep(item.id, step.id, {
                  startTime: overlapStart,
                  blendIn: Math.round(overlapDurSec * 20) / 20,
                });
              }}
              title="Overlap onto previous clip's tail and crossfade smoothly across the overlap"
              className={`py-1 px-1.5 rounded-lg text-[9px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              Crossfade Overlap
            </button>
          </div>
        )}
      </div>
      <SliderNumericPair
        label="Blend In"
        value={step.blendIn}
        min={0}
        max={2.5}
        step={0.05}
        unit="s"
        onChange={(blendIn) => onUpdateMotionStep(item.id, step.id, { blendIn })}
      />
      <SliderNumericPair
        label="Blend Out"
        value={step.blendOut}
        min={0}
        max={2.5}
        step={0.05}
        unit="s"
        onChange={(blendOut) => onUpdateMotionStep(item.id, step.id, { blendOut })}
      />
      <label className="space-y-1 text-[10px] font-bold block">
        <span className="text-slate-600 dark:text-[#9CB0A3]">Body Layer Mask</span>
        <select
          value={step.bodyMask ?? 'fullBody'}
          onChange={(e) =>
            onUpdateMotionStep(item.id, step.id, {
              bodyMask: e.target.value as StoryAnimLayerMask,
            })
          }
          className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
        >
          {LAYER_MASK_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onUpdateMotionStep(item.id, step.id, { mirror: !step.mirror })}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
            step.mirror ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
          }`}
        >
          <FlipHorizontal2 size={11} />
          <span>Mirror L/R</span>
        </button>
        <button
          type="button"
          onClick={() => onUpdateMotionStep(item.id, step.id, { loop: !step.loop })}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
            step.loop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          <Repeat size={11} />
          <span>Loop: {step.loop ? 'On' : 'Off'}</span>
        </button>
      </div>
      <button
        type="button"
        onClick={() =>
          onUpdateMotionStep(item.id, step.id, { holdPose: !step.holdPose })
        }
        className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
          step.holdPose ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
        }`}
      >
        <Pin size={11} />
        <span>Hold Pose Across Span: {step.holdPose ? 'On' : 'Off'}</span>
      </button>
      {isLocomotionSlot(step.slot) && (
        <StoryWalkGaitControls
          autoTravel={step.autoTravel !== false}
          gait={step.walkGait}
          onChangeAutoTravel={(autoTravel) =>
            onUpdateMotionStep(item.id, step.id, { autoTravel })
          }
          onChangeGait={(walkGait, recommendedSpeed) =>
            onUpdateMotionStep(item.id, step.id, {
              walkGait,
              ...(recommendedSpeed !== undefined ? { speed: recommendedSpeed } : {}),
            })
          }
        />
      )}
      <StoryMixamoClipControls
        step={step}
        onChange={(patch) => onUpdateMotionStep(item.id, step.id, patch)}
      />
      {(() => {
        const curHands = step.mixControl?.handPoses;
        const lVal = normalizeStoryHandGripValue(curHands?.left);
        const rVal = normalizeStoryHandGripValue(curHands?.right);
        return (
          <StoryHandGripControllerCard
            left={lVal}
            right={rVal}
            collapsible
            defaultOpen={false}
            subtitle="Per-clip wrist & finger pose"
            onUpdateSide={(targetSide, patch) => {
              const nextHands = { ...(curHands ?? {}) };
              if (targetSide === 'left' || targetSide === 'both') {
                nextHands.left = { ...lVal, ...patch };
              }
              if (targetSide === 'right' || targetSide === 'both') {
                nextHands.right = { ...rVal, ...patch };
              }
              onUpdateMotionStep(item.id, step.id, {
                mixControl: {
                  ...(step.mixControl ?? {}),
                  handPoses: nextHands,
                },
              });
            }}
            onCopyToOpposite={(fromSide) => {
              const src = fromSide === 'left' ? lVal : rVal;
              const opp = fromSide === 'left' ? 'right' : 'left';
              onUpdateMotionStep(item.id, step.id, {
                mixControl: {
                  ...(step.mixControl ?? {}),
                  handPoses: { ...(curHands ?? {}), [opp]: { ...src } },
                },
              });
            }}
            onResetSide={(targetSide) => {
              const nextHands = { ...(curHands ?? {}) };
              if (targetSide === 'left' || targetSide === 'both') delete nextHands.left;
              if (targetSide === 'right' || targetSide === 'both') delete nextHands.right;
              onUpdateMotionStep(item.id, step.id, {
                mixControl: {
                  ...(step.mixControl ?? {}),
                  handPoses: Object.keys(nextHands).length > 0 ? nextHands : undefined,
                },
              });
            }}
          />
        );
      })()}
      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#365B43]/60">
        <button
          type="button"
          onClick={() => onSplitMotionStep(item.id, step.id, playhead)}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
        >
          <Scissors size={11} />
          <span>Split</span>
        </button>
        <button
          type="button"
          onClick={() => onDuplicateMotionStep(item.id, step.id)}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
        >
          <Copy size={11} />
          <span>Copy</span>
        </button>
        <button
          type="button"
          onClick={() => onDeleteMotionStep(item.id, step.id)}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
        >
          <Trash2 size={11} />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
};

interface StoryRightKeyframeSectionProps {
  sceneState: StorySceneState;
  itemId: string;
  keyframeId: string;
  onUpdateKeyframe: (
    itemId: string,
    kfId: string,
    patch: Partial<StorySceneKeyframe>
  ) => void;
  onJumpToTime: (t: number) => void;
  onDuplicateKeyframe: (itemId: string, kfId: string) => void;
  onDeleteKeyframe: (itemId: string, kfId: string) => void;
}

export const StoryRightKeyframeSection: React.FC<StoryRightKeyframeSectionProps> = ({
  sceneState,
  itemId,
  keyframeId,
  onUpdateKeyframe,
  onJumpToTime,
  onDuplicateKeyframe,
  onDeleteKeyframe,
}) => {
  const item = sceneState.items.find((i) => i.id === itemId);
  const activeLayer = item ? getActiveTargetLayer(item) : null;
  const kf =
    activeLayer?.keyframes.find((k) => k.id === keyframeId) ??
    item?.keyframes.find((k) => k.id === keyframeId);
  if (!item || !kf) return null;
  const dur = Math.max(1, sceneState.duration);
  const fps = sceneState.fps ?? 30;
  const curPreset: StoryCurveInterpolation = kf.holdPose
    ? 'stepped'
    : kf.curvePreset ?? 'linear';
  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold">
          <KeyRound size={13} className="text-[#F3C454]" />
          <span>{formatFrameTimecode(kf.time, dur, fps)}</span>
        </div>
        <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-[#9CB0A3]">
          {kf.kind ?? 'transform'}
        </span>
      </div>
      <SliderNumericPair
        label="Time Position"
        value={kf.time * dur}
        min={0}
        max={dur}
        step={0.02}
        unit="s"
        onChange={(sec) =>
          onUpdateKeyframe(item.id, kf.id, {
            time: clampNum(sec / dur, 0, 1),
          })
        }
      />
      <div className="space-y-1">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          Curve Interpolation
        </span>
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'linear', label: 'Linear' },
              { id: 'smooth', label: 'Smooth' },
              { id: 'snappy', label: 'Snappy' },
              { id: 'stepped', label: 'Step' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() =>
                onUpdateKeyframe(item.id, kf.id, {
                  curvePreset: p.id,
                  holdPose: p.id === 'stepped',
                })
              }
              className={`py-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                curPreset === p.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onUpdateKeyframe(item.id, kf.id, { holdPose: !kf.holdPose })}
        className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
          kf.holdPose ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
        }`}
      >
        <Pin size={11} />
        <span>Hold Pose Until Next Key: {kf.holdPose ? 'On' : 'Off'}</span>
      </button>
      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[#365B43]/60">
        <button
          type="button"
          onClick={() => onJumpToTime(kf.time)}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
        >
          Jump
        </button>
        <button
          type="button"
          onClick={() => onDuplicateKeyframe(item.id, kf.id)}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
        >
          <Copy size={11} />
          <span>Copy</span>
        </button>
        <button
          type="button"
          onClick={() => onDeleteKeyframe(item.id, kf.id)}
          className={`py-1.5 rounded-lg text-[10px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
        >
          <Trash2 size={11} />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
};

interface StoryRightCameraLookCueSectionProps {
  sceneState: StorySceneState;
  cueId: string;
  onUpdateCameraLookCue: (cueId: string, patch: Partial<StoryCameraLookCue>) => void;
  onUpdateCameraCueFromLive?: (cueId: string) => void;
  onDeleteCameraLookCue: (cueId: string) => void;
}

export const StoryRightCameraLookCueSection: React.FC<StoryRightCameraLookCueSectionProps> = ({
  sceneState,
  cueId,
  onUpdateCameraLookCue,
  onUpdateCameraCueFromLive,
  onDeleteCameraLookCue,
}) => {
  const cue = (sceneState.cameraLookCues ?? []).find((c) => c.id === cueId);
  if (!cue) return null;
  const dur = Math.max(1, sceneState.duration);
  const currentEase = cue.ease ?? 'smooth';
  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5">
        {cue.kind === 'camera' ? (
          <Camera size={13} className="text-[#38BDF8]" />
        ) : (
          <Sun size={13} className="text-[#F3C454]" />
        )}
        <input
          type="text"
          value={cue.label}
          onChange={(e) => onUpdateCameraLookCue(cue.id, { label: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
        />
      </div>
      <SliderNumericPair
        label="Cue Time"
        value={cue.time * dur}
        min={0}
        max={dur}
        step={0.05}
        unit="s"
        onChange={(sec) =>
          onUpdateCameraLookCue(cue.id, { time: clampNum(sec / dur, 0, 1) })
        }
      />
      {cue.kind === 'camera' ? (
        <>
          <label className="block space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Cut / Key Camera</span>
            <select
              value={cue.cameraId ?? 'studio'}
              onChange={(e) => {
                const camId = e.target.value;
                const cam = sceneState.cameras.find((c) => c.id === camId);
                const camName =
                  camId === 'studio' ? 'Studio Orbit' : cam?.name ?? 'Camera';
                onUpdateCameraLookCue(cue.id, {
                  cameraId: camId,
                  label: camName,
                  ...(cam
                    ? { position: cam.position, target: cam.target, fov: cam.fov }
                    : {}),
                });
              }}
              className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
            >
              <option value="studio">Studio Orbit</option>
              {sceneState.cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-1">
            <div className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
              Motion to Next Key (Same Camera)
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'smooth', label: 'Smooth' },
                  { id: 'linear', label: 'Linear' },
                  { id: 'hold', label: 'Hold' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateCameraLookCue(cue.id, { ease: opt.id })}
                  className={`py-1 rounded-lg text-[10px] font-black border-2 transition-colors ${
                    currentEase === opt.id
                      ? 'bg-[#38BDF8] text-[#082032] border-[#0C4A6E]'
                      : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#38BDF8]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {cue.position && (
            <div className="px-2 py-1.5 rounded-lg bg-[#0C2636]/75 border border-[#38BDF8]/40 text-[10px] text-[#BAE6FD] font-mono tabular-nums space-y-0.5">
              <div>
                Pos: {cue.position[0].toFixed(1)}, {cue.position[1].toFixed(1)},{' '}
                {cue.position[2].toFixed(1)}
              </div>
              <div>FOV: {Math.round(cue.fov ?? 45)}°</div>
            </div>
          )}

          {onUpdateCameraCueFromLive && (
            <button
              type="button"
              onClick={() => onUpdateCameraCueFromLive(cue.id)}
              className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              Update Key from Live View
            </button>
          )}
        </>
      ) : (
        <label className="block space-y-1 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Switch Look Preset</span>
          <select
            value={cue.lookPresetId ?? sceneState.look.presetId}
            onChange={(e) => {
              const pid = e.target.value;
              const lp = STORY_LOOK_PRESETS.find((p) => p.id === pid);
              onUpdateCameraLookCue(cue.id, {
                lookPresetId: pid,
                label: lp?.label ?? pid,
              });
            }}
            className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
          >
            {STORY_LOOK_PRESETS.map((lp) => (
              <option key={lp.id} value={lp.id}>
                {lp.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        onClick={() => onDeleteCameraLookCue(cue.id)}
        className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
      >
        <Trash2 size={11} />
        <span>Delete Cue Marker</span>
      </button>
    </div>
  );
};

interface StoryRightBeatSectionProps {
  sceneState: StorySceneState;
  beatId: string;
  onUpdateBeat: (beatId: string, patch: Partial<StoryBeatMarker>) => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onDeleteBeat: (beatId: string) => void;
}

export const StoryRightBeatSection: React.FC<StoryRightBeatSectionProps> = ({
  sceneState,
  beatId,
  onUpdateBeat,
  onJumpToBeat,
  onDeleteBeat,
}) => {
  const beat = (sceneState.beats ?? []).find((b) => b.id === beatId);
  if (!beat) return null;
  const dur = Math.max(1, sceneState.duration);
  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5">
        <Flag size={13} className="text-[#2BB673]" />
        <input
          type="text"
          value={beat.name}
          onChange={(e) => onUpdateBeat(beat.id, { name: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
        />
      </div>
      <SliderNumericPair
        label="Beat Time"
        value={beat.time * dur}
        min={0}
        max={dur}
        step={0.05}
        unit="s"
        onChange={(sec) => onUpdateBeat(beat.id, { time: clampNum(sec / dur, 0, 1) })}
      />
      <label className="block space-y-1 text-[10px] font-bold">
        <span className="text-slate-600 dark:text-[#9CB0A3]">Assigned Camera</span>
        <select
          value={beat.cameraId ?? ''}
          onChange={(e) =>
            onUpdateBeat(beat.id, { cameraId: e.target.value || null })
          }
          className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
        >
          <option value="">Keep Current Camera</option>
          <option value="studio">Studio Orbit</option>
          {sceneState.cameras.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onJumpToBeat(beat)}
          className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
        >
          Jump to Beat
        </button>
        <button
          type="button"
          onClick={() => onDeleteBeat(beat.id)}
          className={`py-1.5 rounded-lg text-[11px] font-extrabold text-[#FDA4AF] inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
        >
          <Trash2 size={11} />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
};

interface StoryRightAnimLayerSectionProps {
  sceneState: StorySceneState;
  itemId: string;
  layerId: string;
  onUpdateAnimLayer: (
    itemId: string,
    layerId: string,
    patch: Partial<StoryAnimationLayer>
  ) => void;
  onSelectAnimLayer: (itemId: string, layerId: string) => void;
}

export const StoryRightAnimLayerSection: React.FC<StoryRightAnimLayerSectionProps> = ({
  sceneState,
  itemId,
  layerId,
  onUpdateAnimLayer,
  onSelectAnimLayer,
}) => {
  const item = sceneState.items.find((i) => i.id === itemId);
  if (!item) return null;
  const layers = getNormalizedItemLayers(item);
  const layer = layers.find((l) => l.id === layerId) ?? layers[0];
  if (!layer) return null;
  const activeTarget = getActiveTargetLayer(item);
  const isTarget = activeTarget.id === layer.id;
  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <Layers size={13} className="text-[#F3C454] shrink-0" />
          {layer.isBase ? (
            <span className="text-xs font-extrabold truncate">{layer.name}</span>
          ) : (
            <input
              type="text"
              value={layer.name}
              onChange={(e) =>
                onUpdateAnimLayer(item.id, layer.id, { name: e.target.value })
              }
              className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
            />
          )}
        </div>
        {!isTarget && (
          <button
            type="button"
            onClick={() => onSelectAnimLayer(item.id, layer.id)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-black shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            Set Target
          </button>
        )}
      </div>

      <SliderNumericPair
        label="Layer Weight / Strength"
        value={Math.round(layer.weight * 100)}
        min={0}
        max={100}
        step={1}
        unit="%"
        onChange={(pct) =>
          onUpdateAnimLayer(item.id, layer.id, {
            weight: clampNum(pct / 100, 0, 1),
          })
        }
      />

      {/* Blend Mode */}
      <div className="space-y-1">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          Blend Mode
        </span>
        {layer.isBase ? (
          <div className="px-2.5 py-1.5 rounded-lg bg-[#E6F0E4]/60 dark:bg-[#15251B] border border-[#365B43]/70 text-[11px] font-bold text-slate-600 dark:text-[#9CB0A3]">
            Base Layer (Core Override)
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateAnimLayer(item.id, layer.id, { blendMode: 'override' })
              }
              className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                layer.blendMode === 'override'
                  ? EMBOSSED_TAB_YELLOW
                  : EMBOSSED_TAB_DARK
              }`}
            >
              Override
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateAnimLayer(item.id, layer.id, { blendMode: 'additive' })
              }
              className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                layer.blendMode === 'additive'
                  ? EMBOSSED_TAB_GREEN
                  : EMBOSSED_TAB_DARK
              }`}
            >
              Additive
            </button>
          </div>
        )}
      </div>

      {/* Body-Part Mask */}
      <label className="block space-y-1 text-[10px] font-bold">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          Body-Part Mask
        </span>
        <select
          value={layer.mask}
          onChange={(e) =>
            onUpdateAnimLayer(item.id, layer.id, {
              mask: e.target.value as StoryAnimationLayer['mask'],
            })
          }
          className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold"
        >
          {LAYER_MASK_OPTIONS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      {/* Fade In / Fade Out */}
      <div className="space-y-2 pt-1 border-t border-[#365B43]/60">
        <SliderNumericPair
          label="Fade In"
          value={layer.fadeIn}
          min={0}
          max={Math.min(5, Math.max(1, sceneState.duration * 0.5))}
          step={0.05}
          unit="s"
          onChange={(fadeIn) => onUpdateAnimLayer(item.id, layer.id, { fadeIn })}
        />
        <SliderNumericPair
          label="Fade Out"
          value={layer.fadeOut}
          min={0}
          max={Math.min(5, Math.max(1, sceneState.duration * 0.5))}
          step={0.05}
          unit="s"
          onChange={(fadeOut) => onUpdateAnimLayer(item.id, layer.id, { fadeOut })}
        />
      </div>

      {/* Visibility & Solo Sync */}
      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#365B43]/60">
        <button
          type="button"
          onClick={() =>
            onUpdateAnimLayer(item.id, layer.id, { visible: !layer.visible })
          }
          className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
            layer.visible ? EMBOSSED_TAB_DARK : EMBOSSED_TAB_YELLOW
          }`}
        >
          {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
          <span>{layer.visible ? 'Active' : 'Muted'}</span>
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateAnimLayer(item.id, layer.id, { solo: !layer.solo })
          }
          className={`py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            layer.solo ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
          }`}
        >
          Solo: {layer.solo ? 'On' : 'Off'}
        </button>
      </div>
    </div>
  );
};
