import type {
  CustomClipSlot,
  StoryMotionChainStep,
  StorySceneItem,
  StoryWalkGaitPresetId,
  StoryWalkGaitSettings,
} from '../../types/maker';

export interface StoryWalkGaitPresetDef {
  id: StoryWalkGaitPresetId;
  label: string;
  shortLabel: string;
  description: string;
  recommendedSpeed: number;
  gait: StoryWalkGaitSettings;
}

export const DEFAULT_STORY_WALK_GAIT: StoryWalkGaitSettings = {
  styleId: 'casual',
  stepLength: 1.0,
  bob: 1.0,
  sway: 0.45,
  posture: 0,
  shouldersBack: 0.15,
  armSwing: 1.0,
  kneeLift: 1.0,
  feetSpreadDeg: -2,
  headTilt: 0,
};

export const STORY_WALK_GAIT_PRESETS: StoryWalkGaitPresetDef[] = [
  {
    id: 'casual',
    label: 'Natural Walk',
    shortLabel: 'Natural',
    description: 'Relaxed everyday stride',
    recommendedSpeed: 1.0,
    gait: { ...DEFAULT_STORY_WALK_GAIT },
  },
  {
    id: 'optimistic',
    label: 'Optimistic / Cute',
    shortLabel: 'Optimistic',
    description: 'Shoulders back, jaunty bob & cute side-to-side sway',
    recommendedSpeed: 1.06,
    gait: {
      styleId: 'optimistic',
      stepLength: 0.96,
      bob: 1.48,
      sway: 1.2,
      posture: -0.52,
      shouldersBack: 0.82,
      armSwing: 1.26,
      kneeLift: 1.12,
      feetSpreadDeg: -4,
      headTilt: 0.48,
    },
  },
  {
    id: 'happy',
    label: 'Happy / Bouncy',
    shortLabel: 'Happy',
    description: 'High springy bounce, lively arms & chin up',
    recommendedSpeed: 1.18,
    gait: {
      styleId: 'happy',
      stepLength: 1.08,
      bob: 1.78,
      sway: 0.92,
      posture: -0.35,
      shouldersBack: 0.62,
      armSwing: 1.48,
      kneeLift: 1.28,
      feetSpreadDeg: -2,
      headTilt: 0.58,
    },
  },
  {
    id: 'sad',
    label: 'Sad / Slumped',
    shortLabel: 'Sad',
    description: 'Slow heavy steps, hunched shoulders & head down',
    recommendedSpeed: 0.62,
    gait: {
      styleId: 'sad',
      stepLength: 0.66,
      bob: 0.34,
      sway: 0.28,
      posture: 0.86,
      shouldersBack: -0.68,
      armSwing: 0.28,
      kneeLift: 0.68,
      feetSpreadDeg: 2,
      headTilt: -0.78,
    },
  },
  {
    id: 'babySteps',
    label: 'Baby Steps',
    shortLabel: 'Baby Steps',
    description: 'Tiny quick pitter-patter steps with playful wobble',
    recommendedSpeed: 1.35,
    gait: {
      styleId: 'babySteps',
      stepLength: 0.42,
      bob: 1.18,
      sway: 1.12,
      posture: -0.15,
      shouldersBack: 0.36,
      armSwing: 0.72,
      kneeLift: 1.14,
      feetSpreadDeg: 4,
      headTilt: 0.28,
    },
  },
  {
    id: 'slow',
    label: 'Slow Stroll',
    shortLabel: 'Slow',
    description: 'Unhurried calm wander',
    recommendedSpeed: 0.68,
    gait: {
      styleId: 'slow',
      stepLength: 0.84,
      bob: 0.65,
      sway: 0.55,
      posture: -0.08,
      shouldersBack: 0.24,
      armSwing: 0.62,
      kneeLift: 0.84,
      feetSpreadDeg: -1,
      headTilt: 0.1,
    },
  },
  {
    id: 'strut',
    label: 'Confident Strut',
    shortLabel: 'Strut',
    description: 'Proud chest out, bold swagger sway & long stride',
    recommendedSpeed: 0.96,
    gait: {
      styleId: 'strut',
      stepLength: 1.18,
      bob: 1.1,
      sway: 1.48,
      posture: -0.66,
      shouldersBack: 0.9,
      armSwing: 1.34,
      kneeLift: 1.08,
      feetSpreadDeg: -6,
      headTilt: 0.38,
    },
  },
  {
    id: 'sneaky',
    label: 'Sneaky Tiptoe',
    shortLabel: 'Sneaky',
    description: 'Crouched careful steps with high quiet knees',
    recommendedSpeed: 0.78,
    gait: {
      styleId: 'sneaky',
      stepLength: 0.72,
      bob: 0.44,
      sway: 0.68,
      posture: 0.74,
      shouldersBack: -0.32,
      armSwing: 0.52,
      kneeLift: 1.56,
      feetSpreadDeg: -4,
      headTilt: -0.22,
    },
  },
];

export function isLocomotionSlot(slot: CustomClipSlot | string | undefined): boolean {
  return slot === 'walk' || slot === 'run';
}

function clampVal(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function normalizeWalkGait(
  raw?: Partial<StoryWalkGaitSettings> | null
): StoryWalkGaitSettings {
  if (!raw) return { ...DEFAULT_STORY_WALK_GAIT };
  return {
    styleId: raw.styleId ?? DEFAULT_STORY_WALK_GAIT.styleId,
    stepLength: clampVal(raw.stepLength ?? DEFAULT_STORY_WALK_GAIT.stepLength, 0.35, 1.65),
    bob: clampVal(raw.bob ?? DEFAULT_STORY_WALK_GAIT.bob, 0, 2.0),
    sway: clampVal(raw.sway ?? DEFAULT_STORY_WALK_GAIT.sway, 0, 2.0),
    posture: clampVal(raw.posture ?? DEFAULT_STORY_WALK_GAIT.posture, -1, 1),
    shouldersBack: clampVal(raw.shouldersBack ?? DEFAULT_STORY_WALK_GAIT.shouldersBack, -1, 1),
    armSwing: clampVal(raw.armSwing ?? DEFAULT_STORY_WALK_GAIT.armSwing, 0, 1.85),
    kneeLift: clampVal(raw.kneeLift ?? DEFAULT_STORY_WALK_GAIT.kneeLift, 0.4, 1.7),
    feetSpreadDeg: clampVal(raw.feetSpreadDeg ?? DEFAULT_STORY_WALK_GAIT.feetSpreadDeg, -16, 16),
    headTilt: clampVal(raw.headTilt ?? DEFAULT_STORY_WALK_GAIT.headTilt, -1, 1),
  };
}

export function getWalkGaitPresetById(id?: string | null): StoryWalkGaitPresetDef | undefined {
  if (!id) return undefined;
  const q = id.trim().toLowerCase();
  return STORY_WALK_GAIT_PRESETS.find(
    (p) => p.id.toLowerCase() === q || p.label.toLowerCase() === q || p.shortLabel.toLowerCase() === q
  );
}

/**
 * Computes foot-locked forward displacement (meters) per second and per step for a procedural
 * walk/run cycle, matching the exact thigh swing amplitude (`legAmp`) and cycle angular
 * frequency (`freq = 4.8` walk / `7.8` run rad/s) in ProceduralRigController so feet stay
 * planted on the ground with zero skating or floating at any pace, step length, or character height.
 */
export function computeFootLockedStepMetrics(params: {
  slot: CustomClipSlot;
  speed: number;
  stepLengthScale: number;
  legLengthMeters: number;
  motionStrength?: number;
  slotSpeedMultiplier?: number;
  slotStrideLength?: number;
}): {
  freqRadPerSec: number;
  legAmpRad: number;
  metersPerStep: number;
  metersPerSecond: number;
} {
  const isRun = params.slot === 'run';
  const freqBase = isRun ? 7.8 : 4.8;
  const speedMult = clampVal(params.slotSpeedMultiplier ?? 1, 0.25, 2.4);
  const safeSpeed = clampVal(params.speed * speedMult, 0.2, 2.5);
  const strength = clampVal(params.motionStrength ?? 1, 0.2, 2.2);
  const strideScale =
    clampVal(params.stepLengthScale, 0.35, 1.65) *
    clampVal(params.slotStrideLength ?? 1, 0.25, 1.85);
  const legAmpRad = Math.min(1.18, (isRun ? 0.65 : 0.45) * strength * strideScale);
  const safeLegLen = clampVal(params.legLengthMeters, 0.22, 2.2);

  // One single step covers half a cycle (deltaPhi = PI): thigh sweeps from -legAmp to +legAmp.
  // Stance chord = 2 * L_leg * sin(legAmp) * stanceFactor (~0.92 for walk knee flexion, ~1.06 for run flight phase).
  const stanceFactor = isRun ? 1.06 : 0.92;
  const metersPerStep = 2 * safeLegLen * Math.sin(legAmpRad) * stanceFactor;
  const stepsPerSec = (freqBase * safeSpeed) / Math.PI;
  const metersPerSecond = metersPerStep * stepsPerSec;

  return {
    freqRadPerSec: freqBase * safeSpeed,
    legAmpRad,
    metersPerStep,
    metersPerSecond,
  };
}

/**
 * Checks whether a character already has explicit horizontal keyframe translation during a given
 * normalized timeline span (e.g. user-keyframed path or AI pathPoints), so auto-travel yields
 * cleanly and never double-moves the character.
 */
export function hasExplicitHorizontalKeyframeMotionInSpan(
  item: StorySceneItem,
  startNorm: number,
  endNorm: number
): boolean {
  const kfs = [...(item.keyframes ?? [])]
    .filter((k) => !k.kind || k.kind === 'transform')
    .sort((a, b) => a.time - b.time);
  if (kfs.length < 2) return false;
  for (let i = 0; i < kfs.length - 1; i++) {
    const k0 = kfs[i];
    const k1 = kfs[i + 1];
    if (k0.holdPose) continue;
    const overlapStart = Math.max(startNorm, k0.time);
    const overlapEnd = Math.min(endNorm, k1.time);
    if (overlapEnd <= overlapStart + 0.005) continue;
    const dx = k1.position[0] - k0.position[0];
    const dz = k1.position[2] - k0.position[2];
    if (Math.hypot(dx, dz) > 0.08) {
      return true;
    }
  }
  return false;
}

/**
 * Computes the cumulative world XZ offset produced by all auto-travel walk/run clips in
 * `item.motionChain` up to `timeNorm`, integrating along the character's facing yaw at each clip.
 * Automatically stays at the final reached position after a walk clip ends (e.g. during a follow-up wave).
 */
export function computeAutoTravelOffsetAtTime(params: {
  item: StorySceneItem;
  timeNorm: number;
  durationSec: number;
  legLengthMeters: number;
  evaluateYawDegAtTime: (tNorm: number) => number;
  motionStrength?: number;
  slotTuningBySlot?: Partial<
    Record<'walk' | 'run', { speedMultiplier?: number; strideLength?: number }>
  >;
}): [number, number] {
  const {
    item,
    timeNorm,
    durationSec,
    legLengthMeters,
    evaluateYawDegAtTime,
    motionStrength = 1,
    slotTuningBySlot,
  } = params;

  const chain = item.motionChain ?? [];
  if (chain.length === 0) return [0, 0];

  const safeDur = Math.max(0.5, durationSec);
  const clampedTime = clampVal(timeNorm, 0, 1);

  // Resolve sequential spans (matching resolveMotionChainSpans semantics)
  const baseSteps = chain.filter((s) => !s.bodyMask || s.bodyMask === 'fullBody' || s.bodyMask === 'legsOnly');
  if (baseSteps.length === 0) return [0, 0];

  const defaultSpan = 1 / baseSteps.length;
  let cursor = 0;
  const resolvedBaseSteps = baseSteps
    .map((step) => {
      const startNorm =
        typeof step.startTime === 'number'
          ? clampVal(step.startTime, 0, 0.96)
          : clampVal(cursor, 0, 0.96);
      const durNorm =
        typeof step.durationNorm === 'number'
          ? clampVal(step.durationNorm, 0.04, 1 - startNorm)
          : clampVal(defaultSpan, 0.04, 1 - startNorm);
      const endNorm = clampVal(startNorm + durNorm, startNorm + 0.01, 1);
      cursor = endNorm;
      return { step, startNorm, durNorm, endNorm };
    })
    .sort((a, b) => a.startNorm - b.startNorm);

  let totalX = 0;
  let totalZ = 0;

  for (let i = 0; i < resolvedBaseSteps.length; i++) {
    const { step, startNorm, endNorm } = resolvedBaseSteps[i];

    if (!isLocomotionSlot(step.slot)) continue;
    if (step.holdPose) continue;
    // Default ON for walk/run clips unless explicitly turned off (`autoTravel: false` or `mixControl.lockRootXZ`)
    if (step.autoTravel === false || step.mixControl?.lockRootXZ) continue;
    if (clampedTime <= startNorm) continue;
    // Yield cleanly if explicit horizontal transform keyframes already move the character across this clip
    if (hasExplicitHorizontalKeyframeMotionInSpan(item, startNorm, endNorm)) continue;

    const gait = normalizeWalkGait(step.walkGait);
    const slotKey = step.slot === 'run' ? 'run' : 'walk';
    const rigSlotTuning = slotTuningBySlot?.[slotKey];
    const metrics = computeFootLockedStepMetrics({
      slot: step.slot,
      speed: step.speed,
      stepLengthScale: gait.stepLength,
      legLengthMeters: legLengthMeters * Math.max(0.25, item.scale[1] || 1),
      motionStrength,
      slotSpeedMultiplier: rigSlotTuning?.speedMultiplier,
      slotStrideLength: rigSlotTuning?.strideLength,
    });

    const elapsedClipSec = Math.max(0, (Math.min(clampedTime, endNorm) - startNorm) * safeDur);
    // Respect non-looping clip source duration cap
    const maxPlaySec =
      !step.loop && step.sourceDurationSec && step.sourceDurationSec > 0.05
        ? Math.max(0, (step.sourceDurationSec - (step.trimStartSec ?? 0)) / Math.max(0.2, step.speed))
        : (endNorm - startNorm) * safeDur;
    const effectiveSec = Math.min(elapsedClipSec, maxPlaySec);
    if (effectiveSec <= 1e-4) continue;

    // Integrate in sub-steps along live yaw so curved turns follow facing direction smoothly
    const totalClipSec = Math.max(0.05, (endNorm - startNorm) * safeDur);
    const rampInSec = Math.min(0.16, Math.max(0.04, step.blendIn * 0.5), totalClipSec * 0.25);
    const rampOutSec = Math.min(0.16, Math.max(0.04, step.blendOut * 0.5), totalClipSec * 0.25);
    const subSteps = Math.max(4, Math.min(32, Math.ceil(effectiveSec * 12)));
    const dtSub = effectiveSec / subSteps;

    for (let s = 0; s < subSteps; s++) {
      const localMidSec = (s + 0.5) * dtSub;
      let ramp = 1;
      if (localMidSec < rampInSec) {
        const u = localMidSec / rampInSec;
        ramp = u * u * (3 - 2 * u);
      } else if (totalClipSec - localMidSec < rampOutSec) {
        const u = Math.max(0, (totalClipSec - localMidSec) / rampOutSec);
        ramp = u * u * (3 - 2 * u);
      }
      const midNorm = clampVal(startNorm + localMidSec / safeDur, 0, 1);
      const yawRad = (evaluateYawDegAtTime(midNorm) * Math.PI) / 180;
      const dist = metrics.metersPerSecond * dtSub * ramp;
      // Story character forward at yaw = 0 is +Z: [sin(yaw), 0, cos(yaw)]
      totalX += Math.sin(yawRad) * dist;
      totalZ += Math.cos(yawRad) * dist;
    }
  }

  return [totalX, totalZ];
}
