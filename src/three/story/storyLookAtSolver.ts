import * as THREE from 'three';

export interface HumanLookAtInput {
  /** Target position minus head position in character local space (+Z forward, +X left, +Y up). */
  localDirX: number;
  localDirY: number;
  localDirZ: number;
  /** When true, head, neck, and upper torso twist to track the target. When false, only eyes move. */
  headFollow: boolean;
  /** 0..1 fraction of human upper-torso twist used when looking sideways/over the shoulder. */
  torsoStrength: number;
  /** True when tracking the active camera (adds near-camera downward pitch guard). */
  isCamera: boolean;
}

export interface HumanLookAtSolution {
  /** Target yaw/pitch in radians for the combined spine + chest twist (applied in character space). */
  torsoYawRad: number;
  torsoPitchRad: number;
  /** Natural subtle shoulder roll in radians paired with heavy over-the-shoulder yaw. */
  torsoRollRad: number;
  /** Target residual yaw/pitch in radians for neck + head (passed to rig.setHeadLookTarget). */
  headYawRad: number;
  headPitchRad: number;
  /** Weight 0..1 for rig.setHeadLookTarget (smoothly fades to 0 in the behind-the-back blind spot). */
  headWeight: number;
  /** Normalized eye yaw/pitch (-1..1) for eye rigs. */
  eyeYawNorm: number;
  eyePitchNorm: number;
  /** Smoothly faded envelope (1 = comfortable gaze cone, 0 = dead behind spine). */
  cutoffWeight: number;
  /** Signed azimuth angle from character forward in radians (-PI..+PI). */
  azimuthRad: number;
}

const MAX_TORSO_YAW_RAD = THREE.MathUtils.degToRad(42);
const MAX_TORSO_PITCH_UP_RAD = THREE.MathUtils.degToRad(10);
const MAX_TORSO_PITCH_DOWN_RAD = THREE.MathUtils.degToRad(12);
// Matches proceduralRigAnimator.setHeadLookTarget clamp (1.08 rad ≈ 62 deg)
const MAX_HEAD_YAW_RAD = 1.08;
const MAX_HEAD_PITCH_UP_RAD = THREE.MathUtils.degToRad(30);
const MAX_HEAD_PITCH_DOWN_RAD = THREE.MathUtils.degToRad(24);
// Exact match to proceduralFaceRig.ts (maxEyeYawRad = 28 deg, maxEyePitchRad = 18 deg)
const MAX_EYE_YAW_RAD = THREE.MathUtils.degToRad(28);
const MAX_EYE_PITCH_RAD = THREE.MathUtils.degToRad(18);

function smooth01(x: number, edge0: number, edge1: number): number {
  return THREE.MathUtils.smoothstep(x, edge0, edge1);
}

/**
 * Solves a realistic human look-at chain (upper torso → neck/head → eyes) with
 * full over-the-shoulder twist (~114° body+head, ~140° total gaze reach) and a
 * smooth blind-spot cutoff past ~130° so the character relaxes cleanly back to
 * forward posture instead of contorting or snapping across 180°.
 */
export function solveHumanLookAtChain(input: HumanLookAtInput): HumanLookAtSolution {
  const { localDirX, localDirY, localDirZ, headFollow, isCamera } = input;
  const distSq = localDirX * localDirX + localDirY * localDirY + localDirZ * localDirZ;
  if (distSq < 0.01) {
    return {
      torsoYawRad: 0,
      torsoPitchRad: 0,
      torsoRollRad: 0,
      headYawRad: 0,
      headPitchRad: 0,
      headWeight: 0,
      eyeYawNorm: 0,
      eyePitchNorm: 0,
      cutoffWeight: 0,
      azimuthRad: 0,
    };
  }

  const azim = Math.atan2(localDirX, localDirZ);
  const absAzim = Math.abs(azim);
  const sign = azim < 0 ? -1 : 1;

  const horizDist = Math.max(0.42, Math.hypot(localDirX, localDirZ));
  const effY = isCamera && horizDist < 3.0 ? Math.max(localDirY, -0.04) : localDirY;
  // Negative pitch looks up, positive pitch looks down (matches proceduralRigAnimator)
  const rawPitch = THREE.MathUtils.clamp(
    -Math.atan2(effY, horizDist),
    -THREE.MathUtils.degToRad(40),
    THREE.MathUtils.degToRad(34),
  );

  // Eye-only mode: keep head & torso neutral, smoothly fade eyes out before target goes behind.
  if (!headFollow) {
    const dotFwd = localDirZ / Math.sqrt(distSq);
    const eyeCut = smooth01(dotFwd, 0.08, 0.45);
    const safeZ = Math.max(0.45, localDirZ);
    const clampedYaw = THREE.MathUtils.clamp(Math.atan2(localDirX, safeZ), -0.78, 0.78);
    const clampedPitch = THREE.MathUtils.clamp(rawPitch, -0.38, 0.32);
    return {
      torsoYawRad: 0,
      torsoPitchRad: 0,
      torsoRollRad: 0,
      headYawRad: 0,
      headPitchRad: 0,
      headWeight: 0,
      eyeYawNorm: THREE.MathUtils.clamp((clampedYaw / MAX_EYE_YAW_RAD) * eyeCut, -0.92, 0.92),
      // Positive eyePitchNorm looks UP in both proceduralFaceRig & applyVoiceFace
      eyePitchNorm: THREE.MathUtils.clamp((-clampedPitch / MAX_EYE_PITCH_RAD) * eyeCut, -0.85, 0.85),
      cutoffWeight: eyeCut,
      azimuthRad: azim,
    };
  }

  // Smooth over-the-shoulder blind-spot cutoff:
  // Full reach up to ~130° (2.27 rad), smoothly unwinding back to neutral by ~168° (2.93 rad)
  // so crossing behind the spine never contorts or flips the torso from left to right.
  const cutoffWeight = 1.0 - smooth01(absAzim, THREE.MathUtils.degToRad(130), THREE.MathUtils.degToRad(168));

  const torsoStr = THREE.MathUtils.clamp(input.torsoStrength, 0, 1);

  // Torso ramps in smoothly as the target moves past a casual ~16° front glance,
  // peaking near ~115° with realistic human thoracic/lumbar twist (~42° max).
  const torsoEngage = smooth01(absAzim, THREE.MathUtils.degToRad(16), THREE.MathUtils.degToRad(105));
  const rawTorsoShare = Math.min(absAzim * 0.42, MAX_TORSO_YAW_RAD) * torsoEngage * torsoStr;
  const torsoYawRad = sign * rawTorsoShare * cutoffWeight;

  // Residual angle still left for neck/head + eyes after torso rotates toward target.
  const residualAzim = azim - torsoYawRad;
  const maxReachHead = MAX_HEAD_YAW_RAD;
  // Distribute naturally: head leads ~82% of residual angle (eyes lead the quick last slice)
  const desiredHeadYaw = THREE.MathUtils.clamp(residualAzim * 0.9, -maxReachHead, maxReachHead);
  const headYawRad = desiredHeadYaw * cutoffWeight;

  // Subtle thoracic bow/arch assists steep upward or downward camera angles
  const torsoPitchScale = 0.22 * torsoStr * cutoffWeight;
  const torsoPitchRad = THREE.MathUtils.clamp(
    rawPitch * torsoPitchScale,
    -MAX_TORSO_PITCH_UP_RAD,
    MAX_TORSO_PITCH_DOWN_RAD,
  );
  const residualPitch = rawPitch - torsoPitchRad;
  const headPitchRad = THREE.MathUtils.clamp(
    residualPitch * 0.85,
    -MAX_HEAD_PITCH_UP_RAD,
    MAX_HEAD_PITCH_DOWN_RAD,
  ) * cutoffWeight;

  // Very subtle natural shoulder tilt when twisting hard over the shoulder
  const torsoRollRad = -torsoYawRad * 0.085;

  // Eyes aim strictly at the remaining residual angle left after torso + head rotation
  // (no extra head-lead bias so pupils never overshoot past the camera).
  const eyeResidualYaw = (azim - torsoYawRad - headYawRad) * cutoffWeight;
  const eyeResidualPitch = (rawPitch - torsoPitchRad - headPitchRad) * cutoffWeight;

  return {
    torsoYawRad,
    torsoPitchRad,
    torsoRollRad,
    headYawRad: desiredHeadYaw,
    headPitchRad: THREE.MathUtils.clamp(
      residualPitch * 0.85,
      -MAX_HEAD_PITCH_UP_RAD,
      MAX_HEAD_PITCH_DOWN_RAD,
    ),
    headWeight: cutoffWeight,
    eyeYawNorm: THREE.MathUtils.clamp(eyeResidualYaw / MAX_EYE_YAW_RAD, -0.92, 0.92),
    // Positive eyePitchNorm looks UP in both proceduralFaceRig & applyVoiceFace
    eyePitchNorm: THREE.MathUtils.clamp(-eyeResidualPitch / MAX_EYE_PITCH_RAD, -0.85, 0.85),
    cutoffWeight,
    azimuthRad: azim,
  };
}
