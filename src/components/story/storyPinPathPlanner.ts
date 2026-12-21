import type {
  CustomClipSlot,
  StoryMotionChainStep,
  StoryPinAnchorPart,
  StoryPinEndAction,
  StoryPinLocomotionStyle,
  StoryPinPathPlan,
  StorySceneItem,
  StorySceneKeyframe,
  StoryWalkGaitSettings,
} from '../../types/maker';
import { uid } from '../../utils/terrain';
import { clampNum, resolveMotionChainSpans } from './storyHelpers';
import {
  computeFootLockedStepMetrics,
  getWalkGaitPresetById,
  normalizeWalkGait,
} from './storyWalkGait';

export interface CharacterPinMetrics {
  /** Height of hips/pelvis above character root when standing */
  standingHipsY: number;
  /** Default butt/pelvis visual anchor local pos in standing pose */
  standingButtLocal: [number, number, number];
  /** Default butt/pelvis contact point in character root space when seated (`sit` slot) */
  sittingButtLocal: [number, number, number];
  /** Measured character leg length in meters (used for foot-locked walk timing) */
  legLengthMeters: number;
  /** Character Y scale */
  scaleY: number;
}

export const DEFAULT_CHARACTER_PIN_METRICS: CharacterPinMetrics = {
  standingHipsY: 0.84,
  standingButtLocal: [0, 0.77, -0.09],
  sittingButtLocal: [0, 0.115, -0.025],
  legLengthMeters: 0.78,
  scaleY: 1,
};

export interface PinLocomotionOption {
  id: StoryPinLocomotionStyle;
  label: string;
  slot: CustomClipSlot;
  gaitId?: string;
  baseSpeed: number;
  description: string;
}

export const PIN_LOCOMOTION_OPTIONS: PinLocomotionOption[] = [
  {
    id: 'natural',
    label: 'Natural Walk',
    slot: 'walk',
    gaitId: 'casual',
    baseSpeed: 1.0,
    description: 'Relaxed everyday stride with foot-locked timing',
  },
  {
    id: 'optimistic',
    label: 'Optimistic / Jaunty',
    slot: 'walk',
    gaitId: 'optimistic',
    baseSpeed: 1.05,
    description: 'Upright shoulders back with cheerful bounce & sway',
  },
  {
    id: 'happy',
    label: 'Happy / Skip-Bounce',
    slot: 'walk',
    gaitId: 'happy',
    baseSpeed: 1.18,
    description: 'Springy joyful stride with lively arm swing',
  },
  {
    id: 'sad',
    label: 'Sad / Slumped',
    slot: 'walk',
    gaitId: 'sad',
    baseSpeed: 0.65,
    description: 'Slow heavy steps with hunched shoulders',
  },
  {
    id: 'babySteps',
    label: 'Baby Steps',
    slot: 'walk',
    gaitId: 'babySteps',
    baseSpeed: 1.32,
    description: 'Tiny quick pitter-patter steps',
  },
  {
    id: 'slow',
    label: 'Slow Stroll',
    slot: 'walk',
    gaitId: 'slow',
    baseSpeed: 0.7,
    description: 'Unhurried calm wander',
  },
  {
    id: 'strut',
    label: 'Confident Strut',
    slot: 'walk',
    gaitId: 'strut',
    baseSpeed: 0.98,
    description: 'Bold swagger sway and long stride',
  },
  {
    id: 'sneaky',
    label: 'Sneaky Tiptoe',
    slot: 'walk',
    gaitId: 'sneaky',
    baseSpeed: 0.8,
    description: 'Careful crouched steps with high knees',
  },
  {
    id: 'crouchSneak',
    label: 'Low Crouch Sneak',
    slot: 'sneak',
    baseSpeed: 0.95,
    description: 'Low-profile stealth creep',
  },
  {
    id: 'run',
    label: 'Steady Run',
    slot: 'run',
    baseSpeed: 1.0,
    description: 'Balanced athletic jog',
  },
  {
    id: 'sprint',
    label: 'Fast Sprint',
    slot: 'run',
    baseSpeed: 1.42,
    description: 'High-tempo sprint to target',
  },
];

export function getPinLocomotionOption(style: StoryPinLocomotionStyle): PinLocomotionOption {
  return PIN_LOCOMOTION_OPTIONS.find((o) => o.id === style) ?? PIN_LOCOMOTION_OPTIONS[0];
}

export function normalizeSignedDeg(deg: number): number {
  let d = ((deg % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return d;
}

/**
 * Unwraps `nextDeg` relative to `prevDeg` so yaw rotation always takes the shortest angular path
 * without ever spinning 360 degrees the wrong way during keyframe interpolation.
 */
export function unwrapAngleDeg(prevDeg: number, nextDeg: number): number {
  const delta = normalizeSignedDeg(nextDeg - prevDeg);
  return prevDeg + delta;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Computes the local contact anchor offset in character root space for both standing visualization
 * and final seated/standing root alignment.
 */
export function resolvePinAnchorLocals(
  plan: Pick<StoryPinPathPlan, 'anchorPart' | 'greenLocalOffset' | 'seatHeightFineTune'>,
  metrics: CharacterPinMetrics = DEFAULT_CHARACTER_PIN_METRICS
): {
  visualStandingLocal: [number, number, number];
  finalPoseContactLocal: [number, number, number];
} {
  const [ox, oy, oz] = plan.greenLocalOffset;
  if (plan.anchorPart === 'feet') {
    return {
      visualStandingLocal: [ox, Math.max(0.02, 0.03 + oy), oz],
      finalPoseContactLocal: [ox, oy + plan.seatHeightFineTune, oz],
    };
  }
  if (plan.anchorPart === 'hips') {
    const sitHipsY = Math.max(0.05, metrics.sittingButtLocal[1] + 0.05);
    return {
      visualStandingLocal: [ox, metrics.standingHipsY + oy, oz],
      finalPoseContactLocal: [
        ox,
        sitHipsY + oy + plan.seatHeightFineTune,
        oz * 0.5,
      ],
    };
  }
  // 'butt' (default): sits slightly below/behind hips joint for exact mesh seat contact
  return {
    visualStandingLocal: [
      metrics.standingButtLocal[0] + ox,
      metrics.standingButtLocal[1] + oy,
      metrics.standingButtLocal[2] + oz,
    ],
    finalPoseContactLocal: [
      metrics.sittingButtLocal[0] + ox,
      Math.max(0.02, metrics.sittingButtLocal[1] + oy + plan.seatHeightFineTune),
      metrics.sittingButtLocal[2] + oz * 0.45,
    ],
  };
}

/**
 * Rotates a local offset [lx, ly, lz] around world Y by `yawDeg` (Three.js Euler(0, yaw, 0)).
 */
export function rotateLocalOffsetByYaw(
  local: [number, number, number],
  yawDeg: number
): [number, number, number] {
  const rad = (yawDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    local[0] * c + local[2] * s,
    local[1],
    -local[0] * s + local[2] * c,
  ];
}

export interface TargetPropBounds {
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
  size: [number, number, number];
}

/**
 * Evaluates a smooth Catmull-Rom spline through 2D XZ points.
 */
export function sampleCatmullRomXZ(
  points: [number, number][],
  samplesPerSegment = 12
): [number, number][] {
  if (points.length === 0) return [];
  if (points.length === 1) return [[points[0][0], points[0][1]]];
  if (points.length === 2) {
    const out: [number, number][] = [];
    const n = Math.max(4, samplesPerSegment);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      out.push([
        points[0][0] + (points[1][0] - points[0][0]) * t,
        points[0][1] + (points[1][1] - points[0][1]) * t,
      ]);
    }
    return out;
  }

  const out: [number, number][] = [];
  for (let seg = 0; seg < points.length - 1; seg++) {
    const p0 = points[Math.max(0, seg - 1)];
    const p1 = points[seg];
    const p2 = points[seg + 1];
    const p3 = points[Math.min(points.length - 1, seg + 2)];
    const steps = Math.max(6, samplesPerSegment);
    const startStep = seg === 0 ? 0 : 1;
    for (let s = startStep; s <= steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const z =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, z]);
    }
  }
  return out;
}

function distPointToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { dist: number; t: number; cx: number; cz: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - ax, pz - az), t: 0, cx: ax, cz: az };
  }
  const t = clampNum(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1);
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return { dist: Math.hypot(px - cx, pz - cz), t, cx, cz };
}

/**
 * If the direct line from start to approach passes across the target log/prop (for example,
 * when starting behind the log), automatically suggests a smooth side-detour waypoint so the
 * character walks cleanly around the log rather than stepping straight through the mesh.
 */
export function suggestObstacleDetourWaypoint(params: {
  startXZ: [number, number];
  approachXZ: [number, number];
  redXZ: [number, number];
  targetBounds?: TargetPropBounds | null;
}): [number, number] | null {
  const { startXZ, approachXZ, redXZ, targetBounds } = params;
  const directDist = Math.hypot(approachXZ[0] - startXZ[0], approachXZ[1] - startXZ[1]);
  if (directDist < 0.35) return null;

  const obsCenterX = targetBounds ? targetBounds.center[0] : redXZ[0];
  const obsCenterZ = targetBounds ? targetBounds.center[2] : redXZ[1];
  const clearance = targetBounds
    ? Math.max(0.45, Math.min(1.6, Math.hypot(targetBounds.size[0], targetBounds.size[2]) * 0.45 + 0.35))
    : 0.65;

  const hit = distPointToSegment2D(
    obsCenterX,
    obsCenterZ,
    startXZ[0],
    startXZ[1],
    approachXZ[0],
    approachXZ[1]
  );

  // Only detour if the straight path actually slices through the obstacle zone between endpoints
  if (hit.t > 0.08 && hit.t < 0.92 && hit.dist < clearance) {
    const dirX = (approachXZ[0] - startXZ[0]) / directDist;
    const dirZ = (approachXZ[1] - startXZ[1]) / directDist;
    // Perpendicular vectors
    const perpLX = -dirZ;
    const perpLZ = dirX;
    // Pick whichever side puts the detour closer to the side of the obstacle the start already favors
    const toStartX = startXZ[0] - obsCenterX;
    const toStartZ = startXZ[1] - obsCenterZ;
    const sideSign = toStartX * perpLX + toStartZ * perpLZ >= 0 ? 1 : -1;
    const pushDist = clearance + 0.35;
    return [
      round3(obsCenterX + perpLX * sideSign * pushDist),
      round3(obsCenterZ + perpLZ * sideSign * pushDist),
    ];
  }
  return null;
}

export interface PinPathComputedPlan {
  finalYawDeg: number;
  finalRootPos: [number, number, number];
  approachPos: [number, number, number];
  autoDetourWaypoint: [number, number] | null;
  virtualJointsXZ: [number, number][];
  controlPointsXZ: [number, number][];
  walkPathPoints: [number, number, number][];
  backupSegment: { from: [number, number, number]; to: [number, number, number] } | null;
  walkLengthMeters: number;
  walkDurationSec: number;
  pivotBackupSec: number;
  totalActionSec: number;
  recommendedSceneDurationSec: number;
  startTimeNorm: number;
  walkEndNorm: number;
  settleStartNorm: number;
  settleEndNorm: number;
  metersPerSecond: number;
  slot: CustomClipSlot;
  walkGait?: StoryWalkGaitSettings;
  locomotionSpeed: number;
}

export function computePinPathPlanPreview(params: {
  plan: StoryPinPathPlan;
  startPos: [number, number, number];
  startYawDeg: number;
  sceneDurationSec: number;
  metrics?: CharacterPinMetrics;
  targetBounds?: TargetPropBounds | null;
  stepOverObstacles?: TargetPropBounds[];
  sampleGroundY?: (x: number, z: number) => number;
}): PinPathComputedPlan {
  const {
    plan,
    startPos,
    sceneDurationSec,
    metrics = DEFAULT_CHARACTER_PIN_METRICS,
    targetBounds,
    stepOverObstacles = [],
    sampleGroundY,
  } = params;

  const safeSceneDur = Math.max(1, sceneDurationSec);
  const groundAt = (x: number, z: number) =>
    sampleGroundY ? Math.max(0, sampleGroundY(x, z)) : 0;

  // Match Green Cross 'F' to Red Cross 'F':
  // world(Green F) = finalYawDeg + greenYawOffsetDeg === redTargetYawDeg
  const finalYawDeg = normalizeSignedDeg(plan.redTargetYawDeg - plan.greenYawOffsetDeg);
  const finalYawRad = (finalYawDeg * Math.PI) / 180;

  const { finalPoseContactLocal } = resolvePinAnchorLocals(plan, metrics);
  const effectiveContactLocal: [number, number, number] =
    plan.endAction === 'sit'
      ? finalPoseContactLocal
      : [plan.greenLocalOffset[0], plan.greenLocalOffset[1] + plan.seatHeightFineTune, plan.greenLocalOffset[2]];

  const rotatedContact = rotateLocalOffsetByYaw(effectiveContactLocal, finalYawDeg);
  const finalRootPos: [number, number, number] = [
    round3(plan.redTargetPos[0] - rotatedContact[0]),
    round3(plan.redTargetPos[1] - rotatedContact[1]),
    round3(plan.redTargetPos[2] - rotatedContact[2]),
  ];

  // Approach spot stands directly in front of the seat (+finalFwd) so character walks up, turns, & backs onto seat
  const useBackup = plan.endAction === 'sit' && plan.backupBeforeSit;
  const approachDist = useBackup ? clampNum(plan.approachDistance, 0.25, 1.5) : 0;
  const approachX = round3(finalRootPos[0] + Math.sin(finalYawRad) * approachDist);
  const approachZ = round3(finalRootPos[2] + Math.cos(finalYawRad) * approachDist);
  const approachY = round3(groundAt(approachX, approachZ));
  const approachPos: [number, number, number] = [approachX, approachY, approachZ];

  const startXZ: [number, number] = [startPos[0], startPos[2]];
  const approachXZ: [number, number] = [approachX, approachZ];

  const autoDetourWaypoint =
    plan.waypoints.length === 0
      ? suggestObstacleDetourWaypoint({
          startXZ,
          approachXZ,
          redXZ: [plan.redTargetPos[0], plan.redTargetPos[2]],
          targetBounds,
        })
      : null;

  const activeWaypoints: [number, number][] =
    plan.waypoints.length > 0
      ? plan.waypoints
      : autoDetourWaypoint
      ? [autoDetourWaypoint]
      : [];

  const controlPointsXZ: [number, number][] = [startXZ, ...activeWaypoints, approachXZ];
  const samplesPerSeg = stepOverObstacles.length > 0 ? 22 : 14;
  const sampledXZ = sampleCatmullRomXZ(controlPointsXZ, samplesPerSeg);

  const sampleObstacleOverlayY = (px: number, pz: number, baseY: number): number => {
    let bestY = baseY;
    for (const obs of stepOverObstacles) {
      const pad = 0.22;
      if (
        px >= obs.min[0] - pad &&
        px <= obs.max[0] + pad &&
        pz >= obs.min[2] - pad &&
        pz <= obs.max[2] + pad
      ) {
        const dx = Math.max(obs.min[0] - px, 0, px - obs.max[0]);
        const dz = Math.max(obs.min[2] - pz, 0, pz - obs.max[2]);
        const edgeDist = Math.hypot(dx, dz);
        const blend = edgeDist <= 0.001 ? 1 : clampNum(1 - edgeDist / pad, 0, 1);
        const smoothBlend = blend * blend * (3 - 2 * blend);
        const topY = obs.max[1] + 0.04;
        bestY = Math.max(bestY, baseY + (topY - baseY) * smoothBlend);
      }
    }
    return bestY;
  };

  let walkLengthMeters = 0;
  const walkPathPoints: [number, number, number][] = [];
  for (let i = 0; i < sampledXZ.length; i++) {
    const [px, pz] = sampledXZ[i];
    const baseY = i === 0 ? startPos[1] : groundAt(px, pz);
    const py = i === 0 ? startPos[1] : round3(sampleObstacleOverlayY(px, pz, baseY));
    walkPathPoints.push([round3(px), py, round3(pz)]);
    if (i > 0) {
      walkLengthMeters += Math.hypot(
        px - sampledXZ[i - 1][0],
        pz - sampledXZ[i - 1][1]
      );
    }
  }

  const virtualJointsXZ: [number, number][] = [];
  if (plan.waypoints.length === 0 && walkPathPoints.length >= 6 && walkLengthMeters > 0.75) {
    if (autoDetourWaypoint) {
      virtualJointsXZ.push(autoDetourWaypoint);
    } else {
      const idx1 = Math.floor(walkPathPoints.length * 0.33);
      const idx2 = Math.floor(walkPathPoints.length * 0.67);
      virtualJointsXZ.push([walkPathPoints[idx1][0], walkPathPoints[idx1][2]]);
      if (walkLengthMeters > 1.8 && idx2 > idx1 + 2) {
        virtualJointsXZ.push([walkPathPoints[idx2][0], walkPathPoints[idx2][2]]);
      }
    }
  }

  const locoOpt = getPinLocomotionOption(plan.locomotionStyle);
  const gaitPreset = locoOpt.gaitId ? getWalkGaitPresetById(locoOpt.gaitId) : undefined;
  const walkGait = gaitPreset ? normalizeWalkGait(gaitPreset.gait) : undefined;
  const locoSpeed = clampNum(
    locoOpt.baseSpeed * clampNum(plan.speedMultiplier, 0.4, 2.0),
    0.35,
    2.4
  );

  let metersPerSecond = 1.25;
  if (locoOpt.slot === 'walk' || locoOpt.slot === 'run') {
    metersPerSecond = computeFootLockedStepMetrics({
      slot: locoOpt.slot,
      speed: locoSpeed,
      stepLengthScale: walkGait?.stepLength ?? 1.0,
      legLengthMeters: metrics.legLengthMeters * Math.max(0.25, metrics.scaleY),
    }).metersPerSecond;
  } else {
    // Low crouch sneak moves at ~0.72 m/s * speed
    metersPerSecond = 0.72 * locoSpeed;
  }
  metersPerSecond = Math.max(0.28, metersPerSecond);

  const walkDurationSec =
    walkLengthMeters > 0.08
      ? clampNum(walkLengthMeters / metersPerSecond, 0.4, 30)
      : 0;

  // Compute arrival yaw to estimate pivot turn angle before backing onto log
  let arrivalYawDeg = finalYawDeg;
  if (walkPathPoints.length >= 2) {
    const prevPt = walkPathPoints[Math.max(0, walkPathPoints.length - 3)];
    const lastPt = walkPathPoints[walkPathPoints.length - 1];
    const adx = lastPt[0] - prevPt[0];
    const adz = lastPt[2] - prevPt[2];
    if (Math.hypot(adx, adz) > 0.03) {
      arrivalYawDeg = (Math.atan2(adx, adz) * 180) / Math.PI;
    }
  }
  const turnAngleAbs = Math.abs(normalizeSignedDeg(finalYawDeg - arrivalYawDeg));
  const pivotBackupSec = useBackup
    ? clampNum(0.48 + (turnAngleAbs / 180) * 0.45 + (approachDist / 1.2) * 0.35, 0.52, 1.35)
    : plan.endAction === 'sit'
    ? 0.55
    : turnAngleAbs > 15
    ? clampNum(0.25 + (turnAngleAbs / 180) * 0.35, 0.25, 0.65)
    : 0.2;

  const totalActionSec = walkDurationSec + pivotBackupSec;
  const startTimeNorm = clampNum(plan.startTimeNorm, 0, 0.85);
  const startSec = startTimeNorm * safeSceneDur;
  const recommendedSceneDurationSec = Math.max(
    safeSceneDur,
    Math.ceil((startSec + totalActionSec + 1.2) * 2) / 2
  );

  // Normalized spans relative to `recommendedSceneDurationSec` (so baking never compresses strides into skating)
  const targetDur = recommendedSceneDurationSec;
  const walkEndSec = startSec + walkDurationSec;
  const settleEndSec = startSec + totalActionSec;
  // Blend into sit during the final ~55% of the pivot/backup window so knees bend cleanly onto the log
  const sitBlendLeadSec =
    plan.endAction === 'sit'
      ? Math.min(pivotBackupSec * 0.65, 0.58)
      : 0;
  const settleStartSec = Math.max(startSec, settleEndSec - sitBlendLeadSec);

  const walkEndNorm = clampNum(walkEndSec / targetDur, startTimeNorm, 0.96);
  const settleStartNorm = clampNum(settleStartSec / targetDur, startTimeNorm, 0.96);
  const settleEndNorm = clampNum(settleEndSec / targetDur, Math.max(walkEndNorm, settleStartNorm) + 0.02, 0.98);

  const backupSegment = useBackup
    ? { from: approachPos, to: finalRootPos }
    : null;

  return {
    finalYawDeg,
    finalRootPos,
    approachPos,
    autoDetourWaypoint,
    virtualJointsXZ,
    controlPointsXZ,
    walkPathPoints,
    backupSegment,
    walkLengthMeters: round3(walkLengthMeters),
    walkDurationSec: round3(walkDurationSec),
    pivotBackupSec: round3(pivotBackupSec),
    totalActionSec: round3(totalActionSec),
    recommendedSceneDurationSec,
    startTimeNorm,
    walkEndNorm,
    settleStartNorm,
    settleEndNorm,
    metersPerSecond: round3(metersPerSecond),
    slot: locoOpt.slot,
    walkGait,
    locomotionSpeed: locoSpeed,
  };
}

/**
 * Generates explicit, smooth transform keyframes (with unwrapped yaw) and foot-synced motionChain
 * steps for the character to walk/run/sneak along the pinned path, pivot, back up, and settle onto
 * the Red Target Marker with exact height and F/B/L/R alignment.
 */
export function synthesizePinPathAnimation(params: {
  item: StorySceneItem;
  plan: StoryPinPathPlan;
  startPos: [number, number, number];
  startYawDeg: number;
  sceneDurationSec: number;
  metrics?: CharacterPinMetrics;
  targetBounds?: TargetPropBounds | null;
  stepOverObstacles?: TargetPropBounds[];
  sampleGroundY?: (x: number, z: number) => number;
}): {
  computed: PinPathComputedPlan;
  keyframes: StorySceneKeyframe[];
  motionChain: StoryMotionChainStep[];
  keepFeetPlanted: boolean;
  rotationDeg: [number, number, number];
  position: [number, number, number];
} {
  const { item, plan, startPos, startYawDeg } = params;
  const computed = computePinPathPlanPreview(params);
  const targetDur = computed.recommendedSceneDurationSec;
  const oldDur = Math.max(0.5, params.sceneDurationSec);
  const timeScale = oldDur / targetDur;

  // Preserve any transform keyframes strictly before `startTimeNorm` (rescaled if duration expanded)
  const priorKfs: StorySceneKeyframe[] = [...(item.keyframes ?? [])]
    .filter((k) => (!k.kind || k.kind === 'transform') && k.time * timeScale < computed.startTimeNorm - 0.015)
    .map((k) => ({
      ...k,
      time: clampNum(k.time * timeScale, 0, computed.startTimeNorm - 0.015),
    }));
  const nonTransformKfs = [...(item.keyframes ?? [])]
    .filter((k) => k.kind && k.kind !== 'transform')
    .map((k) => ({
      ...k,
      time: clampNum(k.time * timeScale, 0, 1),
    }));

  const generatedKfs: StorySceneKeyframe[] = [];
  let lastYaw = startYawDeg;

  // Compute initial tangent yaw
  const pts = computed.walkPathPoints;
  let initialTangentYaw = computed.finalYawDeg;
  if (pts.length >= 2) {
    const p1 = pts[Math.min(2, pts.length - 1)];
    const dx = p1[0] - pts[0][0];
    const dz = p1[2] - pts[0][2];
    if (Math.hypot(dx, dz) > 0.03) {
      initialTangentYaw = (Math.atan2(dx, dz) * 180) / Math.PI;
    }
  }

  // Start keyframe at t = startTimeNorm
  generatedKfs.push({
    id: `kf_${uid()}`,
    time: round3(computed.startTimeNorm),
    kind: 'transform',
    curvePreset: 'smooth',
    position: [round3(startPos[0]), round3(startPos[1]), round3(startPos[2])],
    rotationDeg: [0, round1(lastYaw), 0],
    scale: [...item.scale] as [number, number, number],
  });

  // Sample walk spline keyframes
  const walkSpanNorm = computed.walkEndNorm - computed.startTimeNorm;
  if (walkSpanNorm > 0.01 && pts.length >= 2) {
    // Cumulative distances along pts for arc-length parameterization (constant ground speed!)
    const cumDist: number[] = [0];
    for (let i = 1; i < pts.length; i++) {
      const segLen = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
      cumDist.push(cumDist[i - 1] + segLen);
    }
    const totalLen = Math.max(1e-4, cumDist[cumDist.length - 1]);

    const maxSamples = (plan.stepOverItemIds?.length ?? 0) > 0 ? 28 : 18;
    const numSamples = clampNum(Math.round(computed.walkDurationSec * 3.8), 3, maxSamples);
    for (let s = 1; s <= numSamples; s++) {
      const u = s / numSamples;
      const targetDist = u * totalLen;
      let idx = 1;
      while (idx < cumDist.length - 1 && cumDist[idx] < targetDist) idx++;
      const d0 = cumDist[idx - 1];
      const d1 = cumDist[idx];
      const localAlpha = d1 > d0 + 1e-5 ? (targetDist - d0) / (d1 - d0) : 1;
      const px = pts[idx - 1][0] + (pts[idx][0] - pts[idx - 1][0]) * localAlpha;
      const py = pts[idx - 1][1] + (pts[idx][1] - pts[idx - 1][1]) * localAlpha;
      const pz = pts[idx - 1][2] + (pts[idx][2] - pts[idx - 1][2]) * localAlpha;

      // Tangent direction along spline (or initial turn blend on first sample)
      const aheadIdx = Math.min(pts.length - 1, idx + 1);
      const backIdx = Math.max(0, idx - 2);
      const tdx = pts[aheadIdx][0] - pts[backIdx][0];
      const tdz = pts[aheadIdx][2] - pts[backIdx][2];
      let sampleYawRaw = initialTangentYaw;
      if (Math.hypot(tdx, tdz) > 0.02) {
        sampleYawRaw = (Math.atan2(tdx, tdz) * 180) / Math.PI;
      }
      lastYaw = unwrapAngleDeg(lastYaw, sampleYawRaw);

      generatedKfs.push({
        id: `kf_${uid()}`,
        time: round3(computed.startTimeNorm + walkSpanNorm * u),
        kind: 'transform',
        curvePreset: 'smooth',
        position: [round3(px), round3(py), round3(pz)],
        rotationDeg: [0, round1(lastYaw), 0],
        scale: [...item.scale] as [number, number, number],
      });
    }
  }

  // Pivot & Back-Up / Sit Settle keyframes
  const unwrappedFinalYaw = unwrapAngleDeg(lastYaw, computed.finalYawDeg);
  if (plan.endAction === 'sit' && plan.backupBeforeSit) {
    // Mid-pivot keyframe: turn toward final facing & take first step back while standing at ground height
    const pivotMidTime = round3(
      computed.walkEndNorm + (computed.settleEndNorm - computed.walkEndNorm) * 0.42
    );
    if (pivotMidTime > computed.walkEndNorm + 0.008 && pivotMidTime < computed.settleEndNorm - 0.008) {
      const midX =
        computed.approachPos[0] + (computed.finalRootPos[0] - computed.approachPos[0]) * 0.35;
      const midZ =
        computed.approachPos[2] + (computed.finalRootPos[2] - computed.approachPos[2]) * 0.35;
      const midY = computed.approachPos[1];
      const midYaw = lastYaw + (unwrappedFinalYaw - lastYaw) * 0.88;
      generatedKfs.push({
        id: `kf_${uid()}`,
        time: pivotMidTime,
        kind: 'transform',
        curvePreset: 'smooth',
        position: [round3(midX), round3(midY), round3(midZ)],
        rotationDeg: [0, round1(midYaw), 0],
        scale: [...item.scale] as [number, number, number],
      });
    }
  }

  // Final contact-pinned keyframe (butt lands directly on Red Marker!)
  generatedKfs.push({
    id: `kf_${uid()}`,
    time: round3(computed.settleEndNorm),
    kind: 'transform',
    curvePreset: 'smooth',
    position: [...computed.finalRootPos],
    rotationDeg: [0, round1(unwrappedFinalYaw), 0],
    scale: [...item.scale] as [number, number, number],
  });

  // Merge and sort keyframes cleanly
  const allKfs = [...priorKfs, ...generatedKfs, ...nonTransformKfs].sort((a, b) => a.time - b.time);

  // Build Motion Chain steps (with autoTravel: false so explicit spline keyframes drive exact XZ)
  const existingChain = item.motionChain ?? [];
  const overlays = existingChain
    .filter((s) => s.bodyMask && s.bodyMask !== 'fullBody')
    .map((s) => ({
      ...s,
      startTime: typeof s.startTime === 'number' ? clampNum(s.startTime * timeScale, 0, 0.96) : s.startTime,
      durationNorm:
        typeof s.durationNorm === 'number' ? clampNum(s.durationNorm * timeScale, 0.04, 1) : s.durationNorm,
    }));

  const priorFull = resolveMotionChainSpans(
    existingChain.filter((s) => !s.bodyMask || s.bodyMask === 'fullBody')
  )
    .filter((sp) => sp.startTime * timeScale < computed.startTimeNorm - 0.015)
    .map((sp) => {
      const st = clampNum(sp.startTime * timeScale, 0, 0.95);
      const dur = clampNum(
        Math.min(sp.durationNorm * timeScale, computed.startTimeNorm - st),
        0.04,
        1 - st
      );
      return {
        ...sp.step,
        startTime: st,
        durationNorm: dur,
      };
    });

  const walkDurNorm = clampNum(
    computed.settleStartNorm - computed.startTimeNorm,
    0.04,
    1 - computed.startTimeNorm
  );
  const locoOpt = getPinLocomotionOption(plan.locomotionStyle);

  const nextFullSteps: StoryMotionChainStep[] = [...priorFull];

  if (walkDurNorm >= 0.04) {
    nextFullSteps.push({
      id: `chain_${uid()}`,
      presetId: locoOpt.slot === 'run' ? 'mot_run' : 'mot_walk',
      label: `${locoOpt.label} (Pinned Path)`,
      slot: locoOpt.slot,
      bodyMask: 'fullBody',
      speed: Number(computed.locomotionSpeed.toFixed(2)),
      blendIn: 0.24,
      blendOut: 0.34,
      mirror: false,
      loop: true,
      autoTravel: false,
      walkGait: computed.walkGait,
      startTime: round3(computed.startTimeNorm),
      durationNorm: round3(walkDurNorm),
    });
  }

  const endClipStart = round3(Math.min(0.96, computed.settleStartNorm));
  const endClipDur = clampNum(1 - endClipStart, 0.04, 1 - endClipStart);
  if (plan.endAction === 'sit') {
    nextFullSteps.push({
      id: `chain_${uid()}`,
      presetId: 'mot_sit',
      label: 'Seated on Target',
      slot: 'sit',
      bodyMask: 'fullBody',
      speed: 0.85,
      blendIn: 0.36,
      blendOut: 0.25,
      mirror: false,
      loop: true,
      startTime: endClipStart,
      durationNorm: round3(endClipDur),
    });
  } else {
    nextFullSteps.push({
      id: `chain_${uid()}`,
      presetId: 'mot_idle',
      label: 'Balanced Idle',
      slot: 'idle',
      bodyMask: 'fullBody',
      speed: 1.0,
      blendIn: 0.28,
      blendOut: 0.2,
      mirror: false,
      loop: true,
      startTime: endClipStart,
      durationNorm: round3(endClipDur),
    });
  }

  return {
    computed,
    keyframes: allKfs,
    motionChain: [...nextFullSteps, ...overlays],
    keepFeetPlanted: plan.endAction === 'sit' ? computed.finalRootPos[1] >= 0 : true,
    position: computed.startTimeNorm <= 0.02 ? [...startPos] : item.position,
    rotationDeg: computed.startTimeNorm <= 0.02 ? [0, round1(startYawDeg), 0] : item.rotationDeg,
  };
}

export function createDefaultPinPathPlan(params: {
  charItem: StorySceneItem;
  redTargetPos?: [number, number, number];
  redTargetYawDeg?: number;
  redTargetItemId?: string | null;
  startTimeNorm?: number;
}): StoryPinPathPlan {
  const {
    charItem,
    redTargetPos,
    redTargetYawDeg = 0,
    redTargetItemId = null,
    startTimeNorm = 0.02,
  } = params;

  return {
    id: `pin_${uid()}`,
    charId: charItem.id,
    enabled: true,
    showInViewport: true,
    anchorPart: 'butt' as StoryPinAnchorPart,
    greenLocalOffset: [0, 0, 0],
    greenYawOffsetDeg: 0,
    redTargetPos: redTargetPos ?? [
      round3(charItem.position[0] + 1.8),
      0.42,
      round3(charItem.position[2] - 1.4),
    ],
    redTargetYawDeg: round1(redTargetYawDeg),
    redTargetItemId,
    locomotionStyle: 'natural',
    endAction: 'sit' as StoryPinEndAction,
    waypoints: [],
    startTimeNorm: clampNum(startTimeNorm, 0, 0.8),
    approachDistance: 0.56,
    backupBeforeSit: true,
    speedMultiplier: 1.0,
    seatHeightFineTune: 0,
  };
}
