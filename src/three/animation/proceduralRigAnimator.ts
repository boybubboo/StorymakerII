import * as THREE from 'three';
import { buildStandardMotionPresetTemplate } from '../../data/motionLibrary';
import { AUTO_ASSIGN_DEFAULT_SLOTS } from '../../data/storybookAnimalSkills';
import type {
  BonePoseAngles,
  CustomClipSlot,
  CustomMotionPreset,
  CustomPoseKeyframe,
  CustomRigSettings,
  FaceRigTestPose,
  HandGesturePresetId,
  HandPoseState,
  HeldHandKind,
  KeyframeHandPoses,
  LogicChainStep,
  MotionEasing,
  MotionImportCalibration,
  MotionLibraryCategory,
  MotionMixConfig,
  MotionMixPartId,
  ProceduralFaceRigSettings,
  RigBoneRole,
  RigSwingAxis,
  SlotMotionTuning,
  StoryAnimLayerMask,
  StoryJointGroupId,
  StoryMotionClipControls,
  StoryWalkGaitSettings,
} from '../../types/maker';
import {
  HAND_BEND_MIN,
  applySculptedHandGripPose,
  cloneHandGesturePresets,
  collectSculptedHandTargets,
  detectHandGesturePreset,
  normalizeHandPoseState,
  type NormalizedHandPoseState,
  type SculptedHandRigTargets,
} from '../characterMaker/handBuilder';
import {
  applyHandRigCalibration,
  cloneHandRigCalibration,
  ensureOriginalHandBindSnapshot,
  invalidateHandBindSnapshot,
} from './handRigCalibration';
import {
  applySpeechVisemeToMouth,
  collectMouthAnimTargets,
  isBrowBoneName,
  isEyeballBoneName,
  isEyelidBoneName,
  isTeethBoneName,
  isTongueBoneName,
  scoreJawBoneName,
  type MouthAnimTargets,
} from '../characterMaker/mouthAnimator';
import {
  createNeutralSpeechVisemeFrame,
  SpeechVisemeBus,
  type SpeechVisemeFrame,
} from '../../utils/audio/gibberishSpeech';
import {
  applyAutoBlinkToExternalFace,
  applyVoiceFace,
  invalidateFacePartsCache,
  resetVoiceFace,
  type VoiceOverrideFrame,
} from './voiceDirector';
import {
  cloneProceduralFaceRigSettings,
  estimateDefaultProceduralFaceRig,
  fitEyeAnchorsFromSocketPicks,
  fitMouthAndTeethFromArchPicks,
  type GuidedEyeSocketPickInput,
  type GuidedMouthArchPickInput,
  ProceduralFaceRigController,
} from '../facialRig/proceduralFaceRig';

export const DEFAULT_SLOT_MOTION_TUNING: SlotMotionTuning = {
  speedMultiplier: 1.0,
  strideLength: 1.0,
  kneeBend: 1.0,
  feetSpreadDeg: 0,
  armSwing: 1.0,
  armSideOffsetDeg: 0,
  bounce: 1.0,
  torsoLean: 0,
};

export function resolveSlotMotionTuning(
  settings: CustomRigSettings | undefined,
  slot: CustomClipSlot
): SlotMotionTuning {
  const raw = settings?.slotTuning?.[slot];
  if (!raw) return DEFAULT_SLOT_MOTION_TUNING;
  return {
    speedMultiplier: THREE.MathUtils.clamp(raw.speedMultiplier ?? 1, 0.25, 2.4),
    strideLength: THREE.MathUtils.clamp(raw.strideLength ?? 1, 0.25, 1.85),
    kneeBend: THREE.MathUtils.clamp(raw.kneeBend ?? 1, 0.15, 1.85),
    feetSpreadDeg: THREE.MathUtils.clamp(raw.feetSpreadDeg ?? 0, -25, 25),
    armSwing: THREE.MathUtils.clamp(raw.armSwing ?? 1, 0, 1.85),
    armSideOffsetDeg: THREE.MathUtils.clamp(raw.armSideOffsetDeg ?? 0, -25, 45),
    bounce: THREE.MathUtils.clamp(raw.bounce ?? 1, 0, 1.85),
    torsoLean: THREE.MathUtils.clamp(raw.torsoLean ?? 0, -18, 28),
  };
}

export interface RigRoleMeta {
  role: RigBoneRole;
  label: string;
  group: 'core' | 'arms' | 'legs' | 'face';
}

export const RIG_BONE_ROLES: RigRoleMeta[] = [
  { role: 'head', label: 'Head', group: 'core' },
  { role: 'neck', label: 'Neck', group: 'core' },
  { role: 'chest', label: 'Chest / Upper Spine', group: 'core' },
  { role: 'spine', label: 'Spine / Torso', group: 'core' },
  { role: 'hips', label: 'Hips / Pelvis', group: 'core' },
  { role: 'leftShoulder', label: 'Left Clavicle / Shoulder', group: 'arms' },
  { role: 'leftUpperArm', label: 'Left Upper Arm', group: 'arms' },
  { role: 'leftLowerArm', label: 'Left Forearm', group: 'arms' },
  { role: 'leftHand', label: 'Left Hand / Wrist', group: 'arms' },
  { role: 'rightShoulder', label: 'Right Clavicle / Shoulder', group: 'arms' },
  { role: 'rightUpperArm', label: 'Right Upper Arm', group: 'arms' },
  { role: 'rightLowerArm', label: 'Right Forearm', group: 'arms' },
  { role: 'rightHand', label: 'Right Hand / Wrist', group: 'arms' },
  { role: 'leftUpperLeg', label: 'Left Thigh', group: 'legs' },
  { role: 'leftLowerLeg', label: 'Left Shin / Knee', group: 'legs' },
  { role: 'leftFoot', label: 'Left Foot / Ankle', group: 'legs' },
  { role: 'rightUpperLeg', label: 'Right Thigh', group: 'legs' },
  { role: 'rightLowerLeg', label: 'Right Shin / Knee', group: 'legs' },
  { role: 'rightFoot', label: 'Right Foot / Ankle', group: 'legs' },
  { role: 'jaw', label: 'Jaw / Mouth', group: 'face' },
  { role: 'leftEye', label: 'Left Eye', group: 'face' },
  { role: 'rightEye', label: 'Right Eye', group: 'face' },
  { role: 'leftUpperEyelid', label: 'Left Upper Eyelid', group: 'face' },
  { role: 'rightUpperEyelid', label: 'Right Upper Eyelid', group: 'face' },
  { role: 'leftLowerEyelid', label: 'Left Lower Eyelid', group: 'face' },
  { role: 'rightLowerEyelid', label: 'Right Lower Eyelid', group: 'face' },
  { role: 'leftBrow', label: 'Left Eyebrow', group: 'face' },
  { role: 'rightBrow', label: 'Right Eyebrow', group: 'face' },
  { role: 'upperTeeth', label: 'Upper Teeth', group: 'face' },
  { role: 'lowerTeeth', label: 'Lower Teeth', group: 'face' },
  { role: 'tongue', label: 'Tongue', group: 'face' },
];

export interface SkeletonInspection {
  hasSkeleton: boolean;
  isSkinned: boolean;
  skinnedMeshCount: number;
  boneNames: string[];
  autoBoneMap: Partial<Record<RigBoneRole, string>>;
  suggestedArmRelaxAngle: number;
  suggestedFacingOffsetDeg: number;
}

export interface ClipDiagnostics {
  name: string;
  duration: number;
  trackCount: number;
  hasMotion: boolean;
}

export type RigTestOverride =
  | null
  | { kind: 'limbCycle' }
  | { kind: 'role'; role: RigBoneRole }
  | { kind: 'manualBone'; boneName: string; rxDeg: number; ryDeg: number; rzDeg: number }
  | {
      kind: 'poseSnapshot';
      bones: Record<string, BonePoseAngles>;
      hipsOffsetY?: number;
      hipsHeightRef?: number;
      canonicalArmRestDeg?: number;
      isMixamoSource?: boolean;
      armFrameVersion?: number;
      handPoses?: KeyframeHandPoses;
    }
  | { kind: 'presetPreview'; preset: CustomMotionPreset; timeNorm: number; playing: boolean; playbackSpeed?: number }
  | {
      kind: 'logicChainPreview';
      steps: LogicChainStep[];
      activeIndex: number;
      stepElapsedSec: number;
      playing: boolean;
      playbackSpeed?: number;
      drinkEpisodeDuration?: number;
      libraryPresets?: CustomMotionPreset[];
    }
  | { kind: 'glide'; sway?: number; steerBank?: number }
  | { kind: 'block'; speedNorm?: number }
  | { kind: 'warmHearth'; elapsed: number }
  | { kind: 'rideHorse'; speedNorm: number; gallop: boolean; steer?: number; pitch?: number }
  | {
      kind: 'holdDog';
      elapsed: number;
      phase: 'jumping' | 'held' | 'dropping';
      progress?: number;
    };

// Reusable scratch math objects (zero allocations inside per-frame animation update)
const _qDeltaChar = new THREE.Quaternion();
const _qDeltaLocal = new THREE.Quaternion();
const _qStep = new THREE.Quaternion();
const _qArmConj = new THREE.Quaternion();
const _qArmConjInv = new THREE.Quaternion();
const _qSplay = new THREE.Quaternion();
const _qPoseA = new THREE.Quaternion();
const _qPoseB = new THREE.Quaternion();
const _qSavedArmA = new THREE.Quaternion();
const _qSavedArmB = new THREE.Quaternion();
const _qRootWorld = new THREE.Quaternion();
const _qRootInv = new THREE.Quaternion();
const _qParentLive = new THREE.Quaternion();
const _qParentLiveInv = new THREE.Quaternion();
const _axisVec = new THREE.Vector3();
const _bonePosA = new THREE.Vector3();
const _bonePosB = new THREE.Vector3();
const _euler = new THREE.Euler();
const _eulerA = new THREE.Euler();
const _eulerB = new THREE.Euler();
const _matRootInv = new THREE.Matrix4();
const _footProbe = new THREE.Vector3();
const _tmpScale = new THREE.Vector3();
const _tmpRootScale = new THREE.Vector3();
const _aimRestDir = new THREE.Vector3();
const _aimTargetDir = new THREE.Vector3();
const _aimDown = new THREE.Vector3(0, -1, 0);
const _qAimDrop = new THREE.Quaternion();
const _qAimFromDown = new THREE.Quaternion();
const _qAimTotal = new THREE.Quaternion();
const _qAimTwist = new THREE.Quaternion();
const _hipsShiftVec = new THREE.Vector3();
const _hipsOriginWorld = new THREE.Vector3();
const _hipsPosWorldA = new THREE.Vector3();
const _hipsPosWorldB = new THREE.Vector3();
const _matParentInv = new THREE.Matrix4();

const CHAR_X = new THREE.Vector3(1, 0, 0);
const CHAR_Y = new THREE.Vector3(0, 1, 0);
const CHAR_Z = new THREE.Vector3(0, 0, 1);

function smooth01(x: number): number {
  const c = THREE.MathUtils.clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

function roundHalfDeg(deg: number): number {
  return Math.round(deg * 2) / 2;
}

/**
 * Evaluates a MotionEasing curve for normalized segment progress t in [0, 1].
 * Note: 'elastic' intentionally overshoots past 1.0 and springs back to 1.0.
 */
export function evaluateMotionEasing(easing: MotionEasing | undefined, tRaw: number): number {
  const t = THREE.MathUtils.clamp(tRaw, 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  switch (easing) {
    case 'linear':
      return t;
    case 'easeIn':
      return t * t * t;
    case 'easeOut':
      return 1 - Math.pow(1 - t, 3);
    case 'elastic': {
      const c4 = (2 * Math.PI) / 3;
      return Math.pow(2, -8 * t) * Math.sin((t * 8 - 0.75) * c4) + 1;
    }
    case 'smooth':
    default:
      return t * t * (3 - 2 * t);
  }
}

/**
 * Shortest-path quaternion SLERP that smoothly extrapolates when alpha > 1 or alpha < 0
 * (used by elastic spring easing so joints bounce naturally along the exact rotation arc).
 */
function slerpWithOvershoot(
  out: THREE.Quaternion,
  qA: THREE.Quaternion,
  qB: THREE.Quaternion,
  alpha: number
): THREE.Quaternion {
  if (Math.abs(alpha) < 1e-6) return out.copy(qA);
  if (Math.abs(alpha - 1) < 1e-6) return out.copy(qB);

  let bx = qB.x;
  let by = qB.y;
  let bz = qB.z;
  let bw = qB.w;

  let cosHalfTheta = qA.x * bx + qA.y * by + qA.z * bz + qA.w * bw;
  if (cosHalfTheta < 0) {
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
    cosHalfTheta = -cosHalfTheta;
  }

  if (cosHalfTheta >= 0.99995) {
    out.set(
      qA.x + (bx - qA.x) * alpha,
      qA.y + (by - qA.y) * alpha,
      qA.z + (bz - qA.z) * alpha,
      qA.w + (bw - qA.w) * alpha
    );
    return out.normalize();
  }

  const halfTheta = Math.acos(Math.min(1, cosHalfTheta));
  const sinHalfTheta = Math.sqrt(Math.max(1e-10, 1 - cosHalfTheta * cosHalfTheta));
  const ratioA = Math.sin((1 - alpha) * halfTheta) / sinHalfTheta;
  const ratioB = Math.sin(alpha * halfTheta) / sinHalfTheta;

  out.set(
    qA.x * ratioA + bx * ratioB,
    qA.y * ratioA + by * ratioB,
    qA.z * ratioA + bz * ratioB,
    qA.w * ratioA + bw * ratioB
  );
  return out.normalize();
}

/**
 * Resolves the two bracketing keyframes and eased interpolation factor for a CustomMotionPreset
 * at normalized time rawTimeNorm. Supports linear/smooth/easeIn/easeOut/elastic easing and seamless auto-close looping.
 */
export function resolveKeyframeSegment(
  preset: CustomMotionPreset,
  rawTimeNorm: number
): {
  keyA: CustomPoseKeyframe;
  keyB: CustomPoseKeyframe;
  alpha: number;
} | null {
  const keys = preset.keyframes;
  if (!keys || keys.length === 0) return null;
  const sorted = [...keys].sort((a, b) => a.time - b.time);
  if (sorted.length === 1) {
    return { keyA: sorted[0], keyB: sorted[0], alpha: 0 };
  }

  let t = rawTimeNorm;
  if (preset.loop) {
    t = ((t % 1) + 1) % 1;
  } else {
    t = THREE.MathUtils.clamp(t, 0, 1);
  }

  const autoClose = preset.loop && preset.autoCloseLoop !== false;
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  let keyA = first;
  let keyB = last;
  let segAlpha = 0;

  if (t <= first.time) {
    if (autoClose && (first.time > 0.0005 || last.time < 0.9995)) {
      const span = 1 - last.time + first.time;
      const dist = t + (1 - last.time);
      keyA = last;
      keyB = first;
      segAlpha = span > 0.0001 ? THREE.MathUtils.clamp(dist / span, 0, 1) : 0;
    } else {
      keyA = first;
      keyB = first;
      segAlpha = 0;
    }
  } else if (t >= last.time) {
    if (autoClose && (last.time < 0.9995 || first.time > 0.0005)) {
      const span = 1 - last.time + first.time;
      const dist = t - last.time;
      keyA = last;
      keyB = first;
      segAlpha = span > 0.0001 ? THREE.MathUtils.clamp(dist / span, 0, 1) : 0;
    } else {
      keyA = last;
      keyB = last;
      segAlpha = 0;
    }
  } else {
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (t >= a.time && t <= b.time) {
        keyA = a;
        keyB = b;
        const span = b.time - a.time;
        segAlpha = span > 0.0001 ? THREE.MathUtils.clamp((t - a.time) / span, 0, 1) : 0;
        break;
      }
    }
  }

  const easing = keyA.easing ?? preset.easing;
  const eased = evaluateMotionEasing(easing, segAlpha);

  return { keyA, keyB, alpha: eased };
}

function sampleHandChannelAtTime(
  preset: CustomMotionPreset,
  side: 'right' | 'left',
  rawTimeNorm: number
): HandPoseState | undefined {
  if (!preset.keyframes || preset.keyframes.length === 0) return undefined;
  const keyed = preset.keyframes
    .filter((kf) => Boolean(kf.handPoses?.[side]))
    .sort((a, b) => a.time - b.time);
  if (keyed.length === 0) return undefined;
  if (keyed.length === 1) {
    const p = normalizeHandPoseState(keyed[0].handPoses![side]!);
    return {
      fingerBend: p.fingerBend,
      thumbBend: p.thumbBend,
      indexBend: p.indexBend,
      middleBend: p.middleBend,
      ringBend: p.ringBend,
      pinkyBend: p.pinkyBend,
      preset: p.preset ?? detectHandGesturePreset(p),
    };
  }

  const t = preset.loop ? ((rawTimeNorm % 1) + 1) % 1 : THREE.MathUtils.clamp(rawTimeNorm, 0, 1);
  const autoClose = preset.loop && preset.autoCloseLoop !== false;
  const first = keyed[0];
  const last = keyed[keyed.length - 1];

  let keyA = first;
  let keyB = last;
  let segAlpha = 0;

  if (t <= first.time) {
    if (autoClose && (first.time > 0.0005 || last.time < 0.9995)) {
      const span = 1 - last.time + first.time;
      const dist = t + (1 - last.time);
      keyA = last;
      keyB = first;
      segAlpha = span > 0.0001 ? THREE.MathUtils.clamp(dist / span, 0, 1) : 0;
    } else {
      keyA = first;
      keyB = first;
      segAlpha = 0;
    }
  } else if (t >= last.time) {
    if (autoClose && (last.time < 0.9995 || first.time > 0.0005)) {
      const span = 1 - last.time + first.time;
      const dist = t - last.time;
      keyA = last;
      keyB = first;
      segAlpha = span > 0.0001 ? THREE.MathUtils.clamp(dist / span, 0, 1) : 0;
    } else {
      keyA = last;
      keyB = last;
      segAlpha = 0;
    }
  } else {
    for (let i = 0; i < keyed.length - 1; i++) {
      const a = keyed[i];
      const b = keyed[i + 1];
      if (t >= a.time && t <= b.time) {
        keyA = a;
        keyB = b;
        const span = b.time - a.time;
        segAlpha = span > 0.0001 ? THREE.MathUtils.clamp((t - a.time) / span, 0, 1) : 0;
        break;
      }
    }
  }

  const easing = keyA.easing ?? preset.easing;
  const eased = THREE.MathUtils.clamp(evaluateMotionEasing(easing, segAlpha), 0, 1);
  const pA = normalizeHandPoseState(keyA.handPoses![side]!);
  const pB = normalizeHandPoseState(keyB.handPoses![side]!);
  const fingerBend = Math.round(THREE.MathUtils.lerp(pA.fingerBend, pB.fingerBend, eased) * 1000) / 1000;
  const thumbBend = Math.round(THREE.MathUtils.lerp(pA.thumbBend, pB.thumbBend, eased) * 1000) / 1000;
  const indexBend = Math.round(THREE.MathUtils.lerp(pA.indexBend, pB.indexBend, eased) * 1000) / 1000;
  const middleBend = Math.round(THREE.MathUtils.lerp(pA.middleBend, pB.middleBend, eased) * 1000) / 1000;
  const ringBend = Math.round(THREE.MathUtils.lerp(pA.ringBend, pB.ringBend, eased) * 1000) / 1000;
  const pinkyBend = Math.round(THREE.MathUtils.lerp(pA.pinkyBend, pB.pinkyBend, eased) * 1000) / 1000;
  const out: HandPoseState = {
    fingerBend,
    thumbBend,
    indexBend,
    middleBend,
    ringBend,
    pinkyBend,
  };
  const inferred = detectHandGesturePreset(out);
  if (inferred) out.preset = inferred;
  return out;
}

/**
 * Samples sparse per-hand grip & gesture keyframes across a CustomMotionPreset (including Mixamo clips).
 * Returns undefined when no keyframes override sculpted hand poses so automatic prop/slot grip runs unchanged.
 */
export function sampleMotionHandPosesAtTime(
  preset: CustomMotionPreset,
  rawTimeNorm: number
): KeyframeHandPoses | undefined {
  const right = sampleHandChannelAtTime(preset, 'right', rawTimeNorm);
  const left = sampleHandChannelAtTime(preset, 'left', rawTimeNorm);
  if (!right && !left) return undefined;
  const out: KeyframeHandPoses = {};
  if (right) out.right = right;
  if (left) out.left = left;
  return out;
}

/**
 * Samples a CustomMotionPreset at a normalized time [0..1] into a plain BonePoseAngles map
 * using quaternion SLERP per bone (so timeline scrubbing and editing start from exact tweened poses).
 */
export function sampleMotionPresetToPose(
  preset: CustomMotionPreset,
  timeNorm: number
): { bones: Record<string, BonePoseAngles>; hipsOffsetY: number; handPoses?: KeyframeHandPoses } {
  const seg = resolveKeyframeSegment(preset, timeNorm);
  if (!seg) return { bones: {}, hipsOffsetY: 0 };

  const { keyA, keyB, alpha } = seg;
  const boneSet = new Set<string>([
    ...Object.keys(keyA.bones),
    ...Object.keys(keyB.bones),
  ]);
  const bones: Record<string, BonePoseAngles> = {};
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const qOut = new THREE.Quaternion();
  const eA = new THREE.Euler();
  const eB = new THREE.Euler();

  for (const name of boneSet) {
    const a = keyA.bones[name] ?? [0, 0, 0];
    const b = keyB.bones[name] ?? [0, 0, 0];
    eA.set(
      THREE.MathUtils.degToRad(a[0]),
      THREE.MathUtils.degToRad(a[1]),
      THREE.MathUtils.degToRad(a[2]),
      'XYZ'
    );
    eB.set(
      THREE.MathUtils.degToRad(b[0]),
      THREE.MathUtils.degToRad(b[1]),
      THREE.MathUtils.degToRad(b[2]),
      'XYZ'
    );
    qA.setFromEuler(eA);
    qB.setFromEuler(eB);
    slerpWithOvershoot(qOut, qA, qB, alpha);
    eA.setFromQuaternion(qOut, 'XYZ');
    const rx = roundHalfDeg(THREE.MathUtils.radToDeg(eA.x));
    const ry = roundHalfDeg(THREE.MathUtils.radToDeg(eA.y));
    const rz = roundHalfDeg(THREE.MathUtils.radToDeg(eA.z));
    if (Math.abs(rx) >= 0.5 || Math.abs(ry) >= 0.5 || Math.abs(rz) >= 0.5) {
      bones[name] = [rx, ry, rz];
    }
  }

  const hA = keyA.hipsOffsetY ?? 0;
  const hB = keyB.hipsOffsetY ?? 0;
  const hipsOffsetY = Math.round(THREE.MathUtils.lerp(hA, hB, alpha) * 1000) / 1000;
  const handPoses = sampleMotionHandPosesAtTime(preset, timeNorm);
  return handPoses ? { bones, hipsOffsetY, handPoses } : { bones, hipsOffsetY };
}

/**
 * Inspects an AnimationClip to see whether its keyframes actually vary over time
 * (catches static T-pose / rest-pose exports that look like clips but never move limbs).
 */
export function inspectAnimationClip(clip: THREE.AnimationClip, fallbackName: string): ClipDiagnostics {
  const name = clip.name || fallbackName;
  let hasMotion = false;
  for (const track of clip.tracks) {
    const stride = track.getValueSize();
    const vals = track.values;
    if (vals.length <= stride) continue;
    for (let i = stride; i < vals.length; i++) {
      if (Math.abs(vals[i] - vals[i % stride]) > 0.0025) {
        hasMotion = true;
        break;
      }
    }
    if (hasMotion) break;
  }
  return {
    name,
    duration: Number(clip.duration.toFixed(2)),
    trackCount: clip.tracks.length,
    hasMotion,
  };
}

/**
 * Collects all riggable bones (from SkinnedMesh skeletons + Bone nodes; if none exist,
 * also checks for named articulated part groups so rigid-part character GLBs can animate).
 */
export function collectRiggableNodes(root: THREE.Object3D): {
  nodes: THREE.Object3D[];
  isSkinned: boolean;
  skinnedMeshCount: number;
} {
  const boneSet = new Set<THREE.Object3D>();
  const ordered: THREE.Object3D[] = [];
  let skinnedMeshCount = 0;

  const pushUnique = (obj: THREE.Object3D) => {
    if (!obj.name || boneSet.has(obj)) return;
    if (obj.userData?._isProceduralFaceBone || obj.userData?._isProceduralFaceMesh) return;
    boneSet.add(obj);
    ordered.push(obj);
  };

  root.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh) {
      skinnedMeshCount++;
      if (sm.skeleton) {
        for (const b of sm.skeleton.bones) {
          pushUnique(b);
        }
      }
    }
  });

  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      pushUnique(obj);
    }
  });

  if (ordered.length > 0) {
    return { nodes: ordered, isSkinned: skinnedMeshCount > 0, skinnedMeshCount };
  }

  // Fallback for non-skinned articulated character hierarchies (e.g. HeroRig, NPC, Buddy, Baddie nodes)
  const partPattern =
    /(head|neck|spine|chest|torso|hips|pelvis|arm|forearm|hand|leg|thigh|shin|calf|foot|shoulder|tail|wing|jaw|body_?pivot|knee|paw)/i;
  root.traverse((obj) => {
    if (obj !== root && obj.name && partPattern.test(obj.name)) {
      pushUnique(obj);
    }
  });

  return { nodes: ordered, isSkinned: false, skinnedMeshCount: 0 };
}

function normalizeBoneName(raw: string): string {
  // Split camelCase / PascalCase BEFORE lowercasing so LeftArm -> left_arm, UpperArm_L -> upper_arm_l
  // while leaving words like Pelvis/Clavicle/Lower intact.
  const spaced = raw
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();

  return spaced
    .replace(/^mixamorig\d*[:_.-]?/, '')
    .replace(/^armature[:_.-]?/, '')
    .replace(/^(tripo(?:_rig)?|def|org|mch|j_bip|bip\d+|valve_?biped|cc_base|character\d*)[:_.-]?/, '')
    .replace(/[:.\-\s]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getSide(norm: string): 'left' | 'right' | null {
  const tokens = norm.split('_').filter(Boolean);
  if (tokens.includes('left') || tokens.includes('l')) return 'left';
  if (tokens.includes('right') || tokens.includes('r')) return 'right';
  const joined = tokens.join('_');
  if (/^(left|l)(arm|up_?arm|upper_?arm|fore_?arm|lower_?arm|hand|wrist|leg|up_?leg|upper_?leg|lower_?leg|thigh|shin|calf|foot|toe|shoulder|clavicle)/.test(joined)) {
    return 'left';
  }
  if (/^(right|r)(arm|up_?arm|upper_?arm|fore_?arm|lower_?arm|hand|wrist|leg|up_?leg|upper_?leg|lower_?leg|thigh|shin|calf|foot|toe|shoulder|clavicle)/.test(joined)) {
    return 'right';
  }
  return null;
}

function matchBoneMapByName(nodes: THREE.Object3D[]): Partial<Record<RigBoneRole, string>> {
  const map: Partial<Record<RigBoneRole, string>> = {};
  const entries = nodes.map((node) => {
    const norm = normalizeBoneName(node.name);
    return {
      node,
      name: node.name,
      norm,
      side: getSide(norm),
    };
  });

  const pick = (pred: (e: (typeof entries)[number]) => number): string | undefined => {
    let bestScore = 0;
    let bestName: string | undefined;
    for (const e of entries) {
      const s = pred(e);
      if (s > bestScore) {
        bestScore = s;
        bestName = e.name;
      }
    }
    return bestName;
  };

  map.hips = pick((e) => {
    if (/twist|end|leaf|nub|ik/.test(e.norm)) return 0;
    if (/^(hips|pelvis|hip|root_hip|cog|mixamorig_hips|monster_?body_?pivot|monster_?hips)$/.test(e.norm)) return 10;
    if (/(hips|pelvis|body_?pivot)/.test(e.norm) && !e.side) return 8;
    return 0;
  });

  map.head = pick((e) => {
    if (/head_?end|headtop|hair|hat|eye|jaw|ear|brow|teeth|tongue|anchor|nub/.test(e.norm)) return 0;
    if (/^(head|skull|cranium|monster_?head_?0)$/.test(e.norm)) return 10;
    if (/head/.test(e.norm) && !e.side) return 7;
    return 0;
  });

  map.neck = pick((e) => {
    if (/end|nub|twist/.test(e.norm)) return 0;
    if (/^(neck|neck_?0?1|monster_?neck_?0_?0)$/.test(e.norm)) return 10;
    if (/neck/.test(e.norm) && !e.side) return 7;
    return 0;
  });

  map.chest = pick((e) => {
    if (/anchor|twist|end|nub/.test(e.norm)) return 0;
    if (/^(chest|upper_?chest|spine_?0?2|spine_?0?3|thorax|monster_?chest)$/.test(e.norm)) return 10;
    if (/(chest|upper_?chest|spine_?2)/.test(e.norm) && !e.side) return 8;
    return 0;
  });

  map.spine = pick((e) => {
    if (e.name === map.chest || /twist|end|nub/.test(e.norm)) return 0;
    if (/^(spine|spine_?0?1|waist|torso|abdomen|monster_?torso)$/.test(e.norm)) return 10;
    if (/(spine|waist|torso)/.test(e.norm) && !e.side) return 7;
    return 0;
  });

  const matchLimb = (
    side: 'left' | 'right',
    kind:
      | 'shoulder'
      | 'upperArm'
      | 'lowerArm'
      | 'hand'
      | 'upperLeg'
      | 'lowerLeg'
      | 'foot'
  ): string | undefined => {
    return pick((e) => {
      if (e.side !== side) return 0;
      const n = e.norm;
      if (/twist|roll|ik|pole|target|end|nub/.test(n)) return 0;
      if (kind === 'shoulder') {
        if (/upper_?arm|forearm|elbow|hand|wrist|finger|thumb|index|middle|ring|pinky|digit|in_?hand|metacarpal|carpal/.test(n)) return 0;
        if (/(clavicle|collar)/.test(n)) return 10;
        if (/(^|_)shoulder($|_|\d)/.test(n)) return 9;
        return 0;
      }
      if (kind === 'upperArm') {
        if (/fore_?arm|lower_?arm|elbow|hand|wrist|finger|thumb|index|middle|ring|pinky|digit|in_?hand|metacarpal|carpal|clavicle|collar/.test(n)) return 0;
        if (/(upper_?arm|up_?arm|u_?arm|humerus)/.test(n)) return 10;
        if (/(^|_)arm($|_|\d)|arm_/.test(n)) return 8;
        if (/wing_?(l|r)_?inner/.test(n)) return 6;
        if (/leg_?0_?(l|r)_?hip/.test(n)) return 4;
        return 0;
      }
      if (kind === 'lowerArm') {
        if (/hand|wrist|finger|thumb|index|middle|ring|pinky|digit|in_?hand|metacarpal|carpal/.test(n)) return 0;
        if (/(fore_?arm|lower_?arm|low_?arm|elbow|radius|ulna)/.test(n)) return 10;
        if (/wing_?(l|r)_?outer/.test(n)) return 6;
        if (/leg_?0_?(l|r)_?knee/.test(n)) return 4;
        return 0;
      }
      if (kind === 'hand') {
        if (/finger|thumb|index|middle|ring|pinky|digit|in_?hand|inhand|metacarpal|carpal|phalanx|(^|_)mid($|_|\d)/.test(n)) return 0;
        if (/(^|_)(hand|wrist|palm)($|_|\d)/.test(n)) return 10;
        if (/(hand|wrist)/.test(n)) return 7;
        return 0;
      }
      if (kind === 'upperLeg') {
        if (/lower|shin|calf|knee|foot|ankle|toe/.test(n)) return 0;
        if (/(up_?leg|upper_?leg|thigh|femur|hip_?leg)/.test(n)) return 10;
        if (/(^|_)leg($|_|\d)/.test(n)) return 5;
        if (/leg_?[123]_?(l|r)_?hip/.test(n)) return 6;
        return 0;
      }
      if (kind === 'lowerLeg') {
        if (/foot|ankle|toe|heel|thigh|up_?leg|upper_?leg/.test(n)) return 0;
        if (/(lower_?leg|low_?leg|shin|calf|knee|tibia)/.test(n)) return 10;
        // Mixamo uses LeftUpLeg + LeftLeg for thigh + shin
        if (/(^|_)leg($|_|\d)/.test(n)) return 8;
        if (/leg_?[123]_?(l|r)_?knee/.test(n)) return 6;
        return 0;
      }
      if (kind === 'foot') {
        if (/toe|ball/.test(n)) return 3;
        if (/(^|_)(foot|ankle|paw)($|_|\d)/.test(n)) return 10;
        if (/(foot|ankle)/.test(n)) return 8;
        return 0;
      }
      return 0;
    });
  };

  map.leftShoulder = matchLimb('left', 'shoulder');
  map.leftUpperArm = matchLimb('left', 'upperArm');
  map.leftLowerArm = matchLimb('left', 'lowerArm');
  map.leftHand = matchLimb('left', 'hand');
  map.rightShoulder = matchLimb('right', 'shoulder');
  map.rightUpperArm = matchLimb('right', 'upperArm');
  map.rightLowerArm = matchLimb('right', 'lowerArm');
  map.rightHand = matchLimb('right', 'hand');
  map.leftUpperLeg = matchLimb('left', 'upperLeg');
  map.leftLowerLeg = matchLimb('left', 'lowerLeg');
  map.leftFoot = matchLimb('left', 'foot');
  map.rightUpperLeg = matchLimb('right', 'upperLeg');
  map.rightLowerLeg = matchLimb('right', 'lowerLeg');
  map.rightFoot = matchLimb('right', 'foot');

  // Avoid assigning the exact same bone to both upper & lower leg when only "LeftLeg" exists
  if (map.leftUpperLeg && map.leftUpperLeg === map.leftLowerLeg) {
    map.leftLowerLeg = undefined;
  }
  if (map.rightUpperLeg && map.rightUpperLeg === map.rightLowerLeg) {
    map.rightLowerLeg = undefined;
  }

  // Facial / Lip-Sync bones (ActorCore / Tripo / AccuRIG / CC_Base / RL_ / Mixamo / Blender)
  map.jaw = pick((e) => scoreJawBoneName(e.name));

  map.leftEye = pick((e) => {
    if (!isEyeballBoneName(e.name)) return 0;
    if (e.side !== 'left') return 0;
    return /cc_base|eyeball|^l_eye$|^lefteye$|^eye_l$/i.test(e.name) ? 10 : 8;
  });
  map.rightEye = pick((e) => {
    if (!isEyeballBoneName(e.name)) return 0;
    if (e.side !== 'right') return 0;
    return /cc_base|eyeball|^r_eye$|^righteye$|^eye_r$/i.test(e.name) ? 10 : 8;
  });

  const matchEyelid = (side: 'left' | 'right', upper: boolean): string | undefined =>
    pick((e) => {
      if (!isEyelidBoneName(e.name) || e.side !== side) return 0;
      const isLower = /lower|bottom|bot|down|lo_?lid|lid_?lo|lid_?b|lid_?d|eyelid_?d/i.test(e.norm);
      const isUpper = /upper|top|up|hi_?lid|lid_?up|lid_?t|lid_?u|eyelid_?u/i.test(e.norm);
      if (upper) {
        if (isLower) return 0;
        return isUpper ? 10 : 6;
      }
      if (!isLower) return 0;
      return 10;
    });

  map.leftUpperEyelid = matchEyelid('left', true);
  map.rightUpperEyelid = matchEyelid('right', true);
  map.leftLowerEyelid = matchEyelid('left', false);
  map.rightLowerEyelid = matchEyelid('right', false);

  map.leftBrow = pick((e) => {
    if (!isBrowBoneName(e.name) || e.side !== 'left') return 0;
    return /mid|inner|main|^l_brow$|^brow_l$|cc_base/i.test(e.norm) ? 10 : 8;
  });
  map.rightBrow = pick((e) => {
    if (!isBrowBoneName(e.name) || e.side !== 'right') return 0;
    return /mid|inner|main|^r_brow$|^brow_r$|cc_base/i.test(e.norm) ? 10 : 8;
  });

  map.upperTeeth = pick((e) => {
    if (!isTeethBoneName(e.name)) return 0;
    if (/lower|bottom|bot|02|2$/i.test(e.norm)) return 0;
    return /upper|top|01|1$/i.test(e.norm) ? 10 : 6;
  });
  map.lowerTeeth = pick((e) => {
    if (!isTeethBoneName(e.name)) return 0;
    if (/upper|top|01|1$/i.test(e.norm)) return 0;
    return /lower|bottom|bot|02|2$/i.test(e.norm) ? 10 : 5;
  });
  if (map.upperTeeth && map.upperTeeth === map.lowerTeeth) {
    map.lowerTeeth = undefined;
  }

  map.tongue = pick((e) => {
    if (!isTongueBoneName(e.name)) return 0;
    if (/0?1$|root|base|^tongue$/i.test(e.norm)) return 10;
    if (/tip|end|0?[345]/i.test(e.norm)) return 4;
    return 7;
  });

  return map;
}

/**
 * Estimates whether a humanoid GLB (such as Tripo 3D exports) was authored facing -Z, +X, or -X
 * relative to Maker's +Z forward axis, returning a clean 90° increment (0 | 90 | -90 | 180).
 */
export function detectModelFacingOffsetDeg(
  root: THREE.Object3D,
  nodes: THREE.Object3D[],
  map: Partial<Record<RigBoneRole, string>>
): number {
  if (nodes.length < 3) return 0;
  root.updateMatrixWorld(true);
  const byName = new Map<string, THREE.Object3D>();
  nodes.forEach((n) => byName.set(n.name, n));

  const getPos = (role: RigBoneRole): THREE.Vector3 | null => {
    const name = map[role];
    if (!name) return null;
    const node = byName.get(name);
    if (!node) return null;
    return node.getWorldPosition(new THREE.Vector3());
  };

  // Signal 1: (CharacterLeft - CharacterRight) × Up(+Y) = CharacterForward
  const leftPt = getPos('leftUpperArm') ?? getPos('leftLowerArm') ?? getPos('leftUpperLeg');
  const rightPt = getPos('rightUpperArm') ?? getPos('rightLowerArm') ?? getPos('rightUpperLeg');
  const fwdVec = new THREE.Vector3();
  let hasLeftRightCross = false;
  if (leftPt && rightPt) {
    const lr = leftPt.clone().sub(rightPt);
    lr.y = 0;
    if (lr.lengthSq() > 0.002) {
      // In Three.js right-handed coords (+Y up), Left(+X) × Up(+Y) = Forward(+Z)
      fwdVec.crossVectors(lr, CHAR_Y);
      fwdVec.y = 0;
      if (fwdVec.lengthSq() > 0.002) {
        fwdVec.normalize();
        hasLeftRightCross = true;
      }
    }
  }

  // Signal 2: Foot/toe extension forward from ankle/shin, OR lowest mesh vertices vs lowerLeg bone XZ
  const footFwd = new THREE.Vector3();
  let hasFootSignal = false;
  const ankleL = getPos('leftLowerLeg') ?? getPos('leftFoot');
  const ankleR = getPos('rightLowerLeg') ?? getPos('rightFoot');
  const toeNodes = nodes.filter((n) => /toe|ball|foot/i.test(n.name) && n.name !== map.leftLowerLeg && n.name !== map.rightLowerLeg);
  if (toeNodes.length > 0 && (ankleL || ankleR)) {
    const avgAnkle = new THREE.Vector3();
    let ac = 0;
    if (ankleL) { avgAnkle.add(ankleL); ac++; }
    if (ankleR) { avgAnkle.add(ankleR); ac++; }
    avgAnkle.divideScalar(ac);

    const avgToe = new THREE.Vector3();
    toeNodes.forEach((t) => avgToe.add(t.getWorldPosition(new THREE.Vector3())));
    avgToe.divideScalar(toeNodes.length);

    footFwd.subVectors(avgToe, avgAnkle);
    footFwd.y = 0;
    if (footFwd.lengthSq() > 0.0004) {
      footFwd.normalize();
      hasFootSignal = true;
    }
  }

  // Fallback mesh-sole check (only if no named foot/LR cross yet): feet stick out toward character's forward facing
  if (!hasFootSignal) {
    const box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) {
      const h = Math.max(0.05, box.max.y - box.min.y);
      const footCutoffY = box.min.y + h * 0.12;
      const soleSum = new THREE.Vector3();
      let soleCount = 0;
      const vTmp = new THREE.Vector3();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.geometry) return;
        const pos = mesh.geometry.getAttribute('position');
        if (!pos) return;
        const step = Math.max(1, Math.floor(pos.count / 900));
        for (let i = 0; i < pos.count; i += step) {
          vTmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          if (vTmp.y <= footCutoffY) {
            soleSum.add(vTmp);
            soleCount++;
          }
        }
      });
      if (soleCount >= 8) {
        soleSum.divideScalar(soleCount);
        const refCenter = getPos('hips') ?? box.getCenter(new THREE.Vector3());
        footFwd.set(soleSum.x - refCenter.x, 0, soleSum.z - refCenter.z);
        if (footFwd.lengthSq() > h * h * 0.001) {
          footFwd.normalize();
          hasFootSignal = true;
        }
      }
    }
  }

  let bestFwd: THREE.Vector3 | null = null;
  if (hasLeftRightCross) {
    bestFwd = fwdVec;
  } else if (hasFootSignal) {
    bestFwd = footFwd;
  }
  if (!bestFwd) return 0;

  // Angle of model's current forward vector around +Y relative to +Z
  // Rotation needed on scaledRoot.rotation.y to align bestFwd -> +Z: -atan2(bestFwd.x, bestFwd.z)
  const rawDeg = THREE.MathUtils.radToDeg(Math.atan2(-bestFwd.x, bestFwd.z));
  const snapped = Math.round(rawDeg / 90) * 90;
  if (snapped === -180) return 180;
  if (snapped === 0 || snapped === 90 || snapped === -90 || snapped === 180) {
    return snapped;
  }
  return 0;
}

const HELPER_BONE_RE = /twist|roll|ik|pole|target|end|nub|leaf|eye|jaw|ear|hair|hat|finger|thumb|index|middle|ring|pinky|digit|in_?hand|metacarpal|carpal|toe/i;

function computeObjectOrBoneBox(root: THREE.Object3D, nodes: THREE.Object3D[]): THREE.Box3 {
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) return box;
  const wp = new THREE.Vector3();
  for (const n of nodes) {
    n.getWorldPosition(wp);
    box.expandByPoint(wp);
  }
  return box;
}

/**
 * Topology + Spatial recognition for rigs with non-standard or generic bone names (Tripo generic joints, Bone.001, Joint_3).
 * Traces the parent/child skeleton tree from pelvis outward to legs, spine/chest/head, and clavicle/arms/hands.
 */
function fillMissingBonesSpatially(
  root: THREE.Object3D,
  nodes: THREE.Object3D[],
  map: Partial<Record<RigBoneRole, string>>,
  facingOffsetDeg = 0
): void {
  if (nodes.length < 3) return;

  root.updateMatrixWorld(true);
  const box = computeObjectOrBoneBox(root, nodes);
  if (box.isEmpty()) return;

  const facingQuat = new THREE.Quaternion().setFromAxisAngle(
    CHAR_Y,
    THREE.MathUtils.degToRad(facingOffsetDeg)
  );

  const boxCenter = new THREE.Vector3();
  box.getCenter(boxCenter);
  const rotBox = new THREE.Box3();
  const cornerTmp = new THREE.Vector3();
  for (const cx of [box.min.x, box.max.x]) {
    for (const cy of [box.min.y, box.max.y]) {
      for (const cz of [box.min.z, box.max.z]) {
        cornerTmp.set(cx - boxCenter.x, cy - box.min.y, cz - boxCenter.z).applyQuaternion(facingQuat);
        rotBox.expandByPoint(cornerTmp);
      }
    }
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  rotBox.getSize(size);
  rotBox.getCenter(center);
  const height = Math.max(0.01, size.y);
  const halfWidth = Math.max(0.01, size.x * 0.5);

  const nodeSet = new Set(nodes);
  const used = new Set(Object.values(map).filter(Boolean) as string[]);

  interface SpatialBoneInfo {
    node: THREE.Object3D;
    name: string;
    pos: THREE.Vector3;
    normY: number;
    normX: number;
    childBones: THREE.Object3D[];
  }

  const infoMap = new Map<string, SpatialBoneInfo>();

  const infos: SpatialBoneInfo[] = nodes.map((node) => {
    const rawPos = new THREE.Vector3();
    node.getWorldPosition(rawPos);
    const pos = rawPos
      .sub(new THREE.Vector3(boxCenter.x, box.min.y, boxCenter.z))
      .applyQuaternion(facingQuat);
    const childBones = node.children.filter((c) => nodeSet.has(c));
    const entry: SpatialBoneInfo = {
      node,
      name: node.name,
      pos,
      normY: (pos.y - rotBox.min.y) / height,
      normX: (pos.x - center.x) / halfWidth,
      childBones,
    };
    infoMap.set(node.name, entry);
    return entry;
  });

  const isMajorBone = (name: string) => !HELPER_BONE_RE.test(name);
  const countDescendants = (node: THREE.Object3D): number => {
    let count = 0;
    const stack = [...node.children];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (nodeSet.has(cur)) count++;
      cur.children.forEach((c) => stack.push(c));
    }
    return count;
  };

  // --- Phase A: Skeleton Graph Topology Traversal ---
  // 1. Hips / Pelvis: central bone with downward leg branch(es) or >=3 child branches
  if (!map.hips) {
    const pelvisCand = infos
      .filter((b) => !used.has(b.name) && isMajorBone(b.name) && Math.abs(b.pos.x - center.x) < height * 0.14 && b.normY > 0.25 && b.normY < 0.68)
      .sort((a, b) => {
        const aDown = a.childBones.filter((c) => {
          const ci = infoMap.get(c.name);
          return ci && ci.pos.y < a.pos.y - height * 0.03;
        }).length;
        const bDown = b.childBones.filter((c) => {
          const ci = infoMap.get(c.name);
          return ci && ci.pos.y < b.pos.y - height * 0.03;
        }).length;
        if (aDown !== bDown) return bDown - aDown;
        if (a.childBones.length !== b.childBones.length) return b.childBones.length - a.childBones.length;
        return Math.abs(a.normY - 0.5) - Math.abs(b.normY - 0.5);
      })[0];
    if (pelvisCand) {
      map.hips = pelvisCand.name;
      used.add(pelvisCand.name);
    }
  }

  // 2. Walk Spine -> Chest -> Arm Fork -> Neck -> Head from Hips
  const hipsInfo = map.hips ? infoMap.get(map.hips) : undefined;
  if (hipsInfo) {
    const spinePath: SpatialBoneInfo[] = [];
    let cur: SpatialBoneInfo | undefined = hipsInfo;
    let armFork: SpatialBoneInfo | null = null;
    for (let step = 0; step < 8 && cur; step++) {
      const curNode: SpatialBoneInfo = cur;
      const upChildren: SpatialBoneInfo[] = curNode.childBones
        .map((c) => infoMap.get(c.name))
        .filter((ci): ci is SpatialBoneInfo => Boolean(ci && ci.pos.y >= curNode.pos.y - height * 0.015));
      if (upChildren.length === 0) break;

      // Check if current node already forks into lateral left/right arm branches (supports narrow clavicles too)
      const lateralThreshold = Math.max(0.015, height * 0.018);
      const lateralChildren = upChildren.filter((c) => Math.abs(c.pos.x - curNode.pos.x) > lateralThreshold);
      const hasLeftBranch = lateralChildren.some((c) => c.pos.x > curNode.pos.x + lateralThreshold);
      const hasRightBranch = lateralChildren.some((c) => c.pos.x < curNode.pos.x - lateralThreshold);
      if (hasLeftBranch && hasRightBranch && curNode !== hipsInfo) {
        armFork = curNode;
        break;
      }

      // Advance up central trunk child with largest subtree (strictly near sagittal midline, no lateral clavicles)
      const centralNext: SpatialBoneInfo | undefined = upChildren
        .filter(
          (c) =>
            Math.abs(c.pos.x - center.x) < height * 0.045 &&
            c.pos.y > curNode.pos.y + height * 0.015 &&
            isMajorBone(c.name)
        )
        .sort((a, b) => countDescendants(b.node) - countDescendants(a.node))[0];
      if (!centralNext) break;
      spinePath.push(centralNext);
      cur = centralNext;
    }

    if (spinePath.length >= 2) {
      if (!map.spine && !used.has(spinePath[0].name)) {
        map.spine = spinePath[0].name;
        used.add(map.spine);
      }
      const chestCand = spinePath[spinePath.length - 1];
      if (!map.chest && !used.has(chestCand.name)) {
        map.chest = chestCand.name;
        used.add(map.chest);
      }
    } else if (spinePath.length === 1 && !map.spine && !used.has(spinePath[0].name)) {
      map.spine = spinePath[0].name;
      used.add(map.spine);
    }

    if (armFork) {
      const forkNode = armFork;
      const upFromFork: SpatialBoneInfo[] = forkNode.childBones
        .map((c) => infoMap.get(c.name))
        .filter((ci): ci is SpatialBoneInfo => Boolean(ci));

      // Central neck -> head chain above arm fork (strictly closest to sagittal midline)
      const neckStart = upFromFork
        .filter((c) => Math.abs(c.pos.x - center.x) < height * 0.05 && c.pos.y > forkNode.pos.y && isMajorBone(c.name))
        .sort((a, b) => Math.abs(a.pos.x - center.x) - Math.abs(b.pos.x - center.x) || a.pos.y - b.pos.y)[0];
      if (neckStart) {
        const headChain: SpatialBoneInfo[] = [neckStart];
        let hc: SpatialBoneInfo | undefined = neckStart;
        for (let k = 0; k < 4 && hc; k++) {
          const curHc: SpatialBoneInfo = hc;
          const next: SpatialBoneInfo | undefined = curHc.childBones
            .map((c) => infoMap.get(c.name))
            .filter((ci): ci is SpatialBoneInfo => Boolean(ci && isMajorBone(ci.name) && ci.pos.y >= curHc.pos.y))
            .sort((a, b) => b.pos.y - a.pos.y)[0];
          if (!next) break;
          headChain.push(next);
          hc = next;
        }
        if (headChain.length >= 2) {
          if (!map.neck && !used.has(headChain[0].name)) {
            map.neck = headChain[0].name;
            used.add(map.neck);
          }
          const headNode = headChain[headChain.length - 1];
          if (!map.head && !used.has(headNode.name)) {
            map.head = headNode.name;
            used.add(map.head);
          }
        } else if (headChain.length === 1 && !map.head && !used.has(headChain[0].name)) {
          map.head = headChain[0].name;
          used.add(map.head);
        }
      }

      // Left & Right arm chains from fork
      const traceArmSide = (isLeft: boolean) => {
        const armThreshold = Math.max(0.015, height * 0.018);
        const branchStart = upFromFork
          .filter((c) => c.name !== neckStart?.name && (isLeft ? c.pos.x > forkNode.pos.x + armThreshold : c.pos.x < forkNode.pos.x - armThreshold))
          .sort((a, b) => countDescendants(b.node) - countDescendants(a.node))[0];
        if (!branchStart) return;
        const chain: SpatialBoneInfo[] = [branchStart];
        let ac: SpatialBoneInfo | undefined = branchStart;
        for (let k = 0; k < 5 && ac; k++) {
          const curAc: SpatialBoneInfo = ac;
          const next: SpatialBoneInfo | undefined = curAc.childBones
            .map((c) => infoMap.get(c.name))
            .filter((ci): ci is SpatialBoneInfo => Boolean(ci && !/finger|thumb|index|middle|ring|pinky|digit|in_?hand|metacarpal|carpal|twist|roll|end|nub/i.test(ci.name)))
            .sort((a, b) => countDescendants(b.node) - countDescendants(a.node))[0];
          if (!next) break;
          chain.push(next);
          ac = next;
        }
        // Distinguish [clavicle, upperArm, lowerArm, hand] vs [upperArm, lowerArm, hand]
        let idxOffset = 0;
        if (
          chain.length >= 3 &&
          Math.abs(chain[0].pos.x - center.x) < height * 0.11 &&
          Math.abs(chain[1].pos.x - chain[0].pos.x) > height * 0.06
        ) {
          const shRole: RigBoneRole = isLeft ? 'leftShoulder' : 'rightShoulder';
          if (!map[shRole] && !used.has(chain[0].name)) {
            map[shRole] = chain[0].name;
            used.add(chain[0].name);
          }
          idxOffset = 1;
        }
        const uaRole: RigBoneRole = isLeft ? 'leftUpperArm' : 'rightUpperArm';
        const laRole: RigBoneRole = isLeft ? 'leftLowerArm' : 'rightLowerArm';
        const hRole: RigBoneRole = isLeft ? 'leftHand' : 'rightHand';
        if (chain[idxOffset] && !map[uaRole] && !used.has(chain[idxOffset].name)) {
          map[uaRole] = chain[idxOffset].name;
          used.add(chain[idxOffset].name);
        }
        if (chain[idxOffset + 1] && !map[laRole] && !used.has(chain[idxOffset + 1].name)) {
          map[laRole] = chain[idxOffset + 1].name;
          used.add(chain[idxOffset + 1].name);
        }
        if (chain[idxOffset + 2] && !map[hRole] && !used.has(chain[idxOffset + 2].name)) {
          map[hRole] = chain[idxOffset + 2].name;
          used.add(chain[idxOffset + 2].name);
        }
      };
      traceArmSide(true);
      traceArmSide(false);
    }
  }

  // --- Phase B: Spatial Bounding-Box Fallbacks (handles disconnected rigs & missed slots) ---
  // Head fallback: highest major bone near center X
  if (!map.head) {
    const cand = infos
      .filter((b) => !used.has(b.name) && isMajorBone(b.name) && b.normY > 0.72 && Math.abs(b.normX) < 0.25)
      .sort((a, b) => b.normY - a.normY)[0];
    if (cand) {
      map.head = cand.name;
      used.add(cand.name);
    }
  }

  // Hips fallback
  if (!map.hips) {
    const cand = infos
      .filter((b) => !used.has(b.name) && b.normY > 0.34 && b.normY < 0.62 && Math.abs(b.normX) < 0.18)
      .sort((a, b) => b.childBones.length - a.childBones.length)[0];
    if (cand) {
      map.hips = cand.name;
      used.add(cand.name);
    }
  }

  // Spine fallback
  if (!map.spine) {
    const cand = infos
      .filter((b) => !used.has(b.name) && b.normY > 0.48 && b.normY < 0.78 && Math.abs(b.normX) < 0.18)
      .sort((a, b) => Math.abs(a.normY - 0.6) - Math.abs(b.normY - 0.6))[0];
    if (cand) {
      map.spine = cand.name;
      used.add(cand.name);
    }
  }

  // Arms fallback: symmetric lateral bones in upper torso
  if (!map.leftUpperArm || !map.rightUpperArm) {
    const upperCandidates = infos.filter(
      (b) => !used.has(b.name) && isMajorBone(b.name) && b.normY > 0.56 && b.normY < 0.88 && Math.abs(b.normX) > 0.12 && b.childBones.length > 0
    );
    const posX = upperCandidates
      .filter((b) => b.normX > 0)
      .sort((a, b) => Math.abs(a.normX - 0.32) - Math.abs(b.normX - 0.32))[0];
    const negX = upperCandidates
      .filter((b) => b.normX < 0)
      .sort((a, b) => Math.abs(a.normX + 0.32) - Math.abs(b.normX + 0.32))[0];
    if (!map.leftUpperArm && posX) {
      map.leftUpperArm = posX.name;
      used.add(posX.name);
      const lowerChild = posX.childBones.find((c) => !used.has(c.name));
      if (!map.leftLowerArm && lowerChild) {
        map.leftLowerArm = lowerChild.name;
        used.add(lowerChild.name);
        const handChild = lowerChild.children.find((c) => nodeSet.has(c) && !used.has(c.name) && isMajorBone(c.name));
        if (!map.leftHand && handChild) {
          map.leftHand = handChild.name;
          used.add(handChild.name);
        }
      }
    }
    if (!map.rightUpperArm && negX) {
      map.rightUpperArm = negX.name;
      used.add(negX.name);
      const lowerChild = negX.childBones.find((c) => !used.has(c.name));
      if (!map.rightLowerArm && lowerChild) {
        map.rightLowerArm = lowerChild.name;
        used.add(lowerChild.name);
        const handChild = lowerChild.children.find((c) => nodeSet.has(c) && !used.has(c.name) && isMajorBone(c.name));
        if (!map.rightHand && handChild) {
          map.rightHand = handChild.name;
          used.add(handChild.name);
        }
      }
    }
  }

  // Legs fallback: symmetric bones descending downward near pelvis
  if (!map.leftUpperLeg || !map.rightUpperLeg || !map.leftFoot || !map.rightFoot) {
    const legCandidates = infos.filter((b) => {
      if (used.has(b.name) || b.normY < 0.24 || b.normY > 0.62 || Math.abs(b.normX) < 0.04) return false;
      return b.childBones.some((cb) => {
        const ci = infoMap.get(cb.name);
        return ci && ci.pos.y < b.pos.y - height * 0.05;
      });
    });
    const pickLegChain = (cand: (typeof infos)[number] | undefined, isLeft: boolean) => {
      if (!cand) return;
      const ul: RigBoneRole = isLeft ? 'leftUpperLeg' : 'rightUpperLeg';
      const ll: RigBoneRole = isLeft ? 'leftLowerLeg' : 'rightLowerLeg';
      const ft: RigBoneRole = isLeft ? 'leftFoot' : 'rightFoot';
      if (!map[ul]) {
        map[ul] = cand.name;
        used.add(cand.name);
      }
      const shin = cand.childBones.find((c) => !used.has(c.name) && isMajorBone(c.name)) ?? cand.childBones[0];
      if (!map[ll] && shin && !used.has(shin.name)) {
        map[ll] = shin.name;
        used.add(shin.name);
        const foot = shin.children.find((c) => nodeSet.has(c) && !used.has(c.name) && !/twist|roll|end|nub/i.test(c.name));
        if (!map[ft] && foot) {
          map[ft] = foot.name;
          used.add(foot.name);
        }
      }
    };
    if (!map.leftUpperLeg) {
      pickLegChain(legCandidates.filter((b) => b.normX > 0).sort((a, b) => b.normY - a.normY)[0], true);
    }
    if (!map.rightUpperLeg) {
      pickLegChain(legCandidates.filter((b) => b.normX < 0).sort((a, b) => b.normY - a.normY)[0], false);
    }
  }
}

export function measureArmAngleFromDownDeg(
  root: THREE.Object3D,
  nodes: THREE.Object3D[],
  map: Partial<Record<RigBoneRole, string>>
): number | null {
  const byName = new Map<string, THREE.Object3D>();
  nodes.forEach((n) => byName.set(n.name, n));

  const pairs: [string | undefined, string | undefined][] = [
    [map.leftUpperArm, map.leftLowerArm],
    [map.rightUpperArm, map.rightLowerArm],
  ];

  root.updateMatrixWorld(true);
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();

  let angleSum = 0;
  let angleCount = 0;

  for (const [uName, lName] of pairs) {
    if (!uName) continue;
    const upper = byName.get(uName);
    if (!upper) continue;
    const lower = (lName ? byName.get(lName) : undefined) ?? upper.children[0];
    if (!lower) continue;
    upper.getWorldPosition(pA);
    lower.getWorldPosition(pB);
    const dir = pB.sub(pA);
    const len = dir.length();
    if (len < 0.001) continue;
    dir.divideScalar(len);
    const horiz = Math.hypot(dir.x, dir.z);
    const angleFromDownDeg = THREE.MathUtils.radToDeg(Math.atan2(horiz, -dir.y));
    angleSum += angleFromDownDeg;
    angleCount++;
  }

  if (angleCount === 0) return null;
  return angleSum / angleCount;
}

export function estimateArmRelaxAngle(
  root: THREE.Object3D,
  nodes: THREE.Object3D[],
  map: Partial<Record<RigBoneRole, string>>
): number {
  const avgAngleFromDown = measureArmAngleFromDownDeg(root, nodes, map);
  if (avgAngleFromDown === null) return 0;
  // Already hanging cleanly near body sides
  if (avgAngleFromDown <= 13) return 0;
  // Leave ~8 deg natural side clearance so arms rest by sides without clipping hips
  return THREE.MathUtils.clamp(Math.round(avgAngleFromDown - 8), 0, 82);
}

export function inspectModelSkeleton(root: THREE.Object3D): SkeletonInspection {
  const { nodes, isSkinned, skinnedMeshCount } = collectRiggableNodes(root);
  const boneNames = nodes.map((n) => n.name);
  const nameBoneMap = matchBoneMapByName(nodes);
  let autoBoneMap: Partial<Record<RigBoneRole, string>> = { ...nameBoneMap };
  let suggestedFacingOffsetDeg = detectModelFacingOffsetDeg(root, nodes, autoBoneMap);
  fillMissingBonesSpatially(root, nodes, autoBoneMap, suggestedFacingOffsetDeg);

  // If named L/R bones were absent on the initial pass (generic Bone_001 rigs), re-check foot forward
  // vector using topology-discovered ankle->foot bones; if facing flips, re-run spatial L/R assignment.
  const hasNamedLR = Boolean(
    nameBoneMap.leftUpperArm || nameBoneMap.rightUpperArm || nameBoneMap.leftUpperLeg || nameBoneMap.rightUpperLeg
  );
  if (!hasNamedLR && suggestedFacingOffsetDeg === 0) {
    const byName = new Map<string, THREE.Object3D>();
    nodes.forEach((n) => byName.set(n.name, n));
    const ankleL = autoBoneMap.leftLowerLeg ? byName.get(autoBoneMap.leftLowerLeg) : undefined;
    const footL = autoBoneMap.leftFoot ? byName.get(autoBoneMap.leftFoot) : undefined;
    const ankleR = autoBoneMap.rightLowerLeg ? byName.get(autoBoneMap.rightLowerLeg) : undefined;
    const footR = autoBoneMap.rightFoot ? byName.get(autoBoneMap.rightFoot) : undefined;
    const pairs: [THREE.Object3D, THREE.Object3D][] = [];
    if (ankleL && footL) pairs.push([ankleL, footL]);
    if (ankleR && footR) pairs.push([ankleR, footR]);
    if (pairs.length > 0) {
      root.updateMatrixWorld(true);
      const fFwd = new THREE.Vector3();
      const pa = new THREE.Vector3();
      const pf = new THREE.Vector3();
      for (const [a, f] of pairs) {
        a.getWorldPosition(pa);
        f.getWorldPosition(pf);
        fFwd.x += pf.x - pa.x;
        fFwd.z += pf.z - pa.z;
      }
      if (fFwd.lengthSq() > 0.0004) {
        fFwd.normalize();
        const rawDeg = THREE.MathUtils.radToDeg(Math.atan2(-fFwd.x, fFwd.z));
        const snapped = Math.round(rawDeg / 90) * 90;
        const normalized = snapped === -180 ? 180 : snapped;
        if (normalized !== 0 && (normalized === 90 || normalized === -90 || normalized === 180)) {
          suggestedFacingOffsetDeg = normalized;
          autoBoneMap = { ...nameBoneMap };
          fillMissingBonesSpatially(root, nodes, autoBoneMap, suggestedFacingOffsetDeg);
        }
      }
    }
  }

  const suggestedArmRelaxAngle = estimateArmRelaxAngle(root, nodes, autoBoneMap);

  return {
    hasSkeleton: isSkinned || Object.keys(autoBoneMap).length >= 2,
    isSkinned,
    skinnedMeshCount,
    boneNames,
    autoBoneMap,
    suggestedArmRelaxAngle,
    suggestedFacingOffsetDeg,
  };
}

export function createDefaultRigSettings(
  inspection: SkeletonInspection,
  hasMovingClips: boolean
): CustomRigSettings {
  return {
    mode: hasMovingClips ? 'auto' : 'procedural',
    boneMap: { ...inspection.autoBoneMap },
    limbSwingAxis: 'auto',
    armRelaxAngle: inspection.suggestedArmRelaxAngle,
    armRelaxAutoVersion: 2,
    facialAutoMapVersion: 1,
    armSpreadAngle: 0,
    idleArmSpreadAngle: 0,
    mirrorArmRelax: true,
    mirrorLimbSwing: false,
    motionStrength: 1.0,
    headMotion: 1.0,
    facingOffsetDeg: inspection.suggestedFacingOffsetDeg ?? 0,
  };
}

interface CapturedBone {
  node: THREE.Object3D;
  restQuat: THREE.Quaternion;
  restQuatInv: THREE.Quaternion;
  restPos: THREE.Vector3;
  parentCharQuat: THREE.Quaternion;
  parentCharQuatInv: THREE.Quaternion;
  charPosX: number;
  charRestY: number;
  charRestPos: THREE.Vector3;
  hasPostClipQuat: boolean;
  prePostClipQuat: THREE.Quaternion;
  postClipQuat: THREE.Quaternion;
  smoothQuat: THREE.Quaternion;
  hasSmoothQuat: boolean;
}

function axisFromSetting(axis: Exclude<RigSwingAxis, 'auto'>, out: THREE.Vector3): THREE.Vector3 {
  switch (axis) {
    case 'x':
      return out.set(1, 0, 0);
    case '-x':
      return out.set(-1, 0, 0);
    case 'y':
      return out.set(0, 1, 0);
    case '-y':
      return out.set(0, -1, 0);
    case 'z':
      return out.set(0, 0, 1);
    case '-z':
      return out.set(0, 0, -1);
  }
}

interface CapturedEyelid {
  node: THREE.Object3D;
  role: 'top' | 'bottom';
  restClosedFrac: number;
  minOpenRad: number;
  maxCloseRad: number;
  restAngleRad: number;
}

interface CapturedFootAnchor {
  node: THREE.Object3D;
  localAnchor: THREE.Vector3;
  restCharY: number;
}

export interface AnatomicalHandPose {
  /** Forearm pronation/supination around distal hand axis (+ = supinate palm forward/up, - = pronate palm down/back). */
  twist?: number;
  /** Wrist flexion/extension (+ = dorsiflex/bend toward back-of-hand, - = flex inward toward palm). */
  extend?: number;
  /** Radial/ulnar deviation (+ = radial tilt toward thumb side, - = ulnar tilt toward pinky/weapon-forward). */
  radial?: number;
}

interface CapturedHandBasis {
  boneName: string;
  sideSign: 1 | -1;
  /** Maps anatomical hand space (X=distal, Y=transverse, Z=palmOut) into handBone local space. */
  basisQuat: THREE.Quaternion;
  basisQuatInv: THREE.Quaternion;
}

const _handBasisEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _qHandAnat = new THREE.Quaternion();
const _qHandLocalDelta = new THREE.Quaternion();
const _qSavedHand = new THREE.Quaternion();
const _vHandDistal = new THREE.Vector3();
const _vHandThumb = new THREE.Vector3();
const _vHandPalm = new THREE.Vector3();
const _vHandTrans = new THREE.Vector3();
const _vHandWrist = new THREE.Vector3();
const _vHandElbow = new THREE.Vector3();
const _mHandBasis = new THREE.Matrix4();
const _qHandCharBind = new THREE.Quaternion();

/**
 * Identifies built-in / storybook humanoid motion presets that were authored in canonical
 * arms-down neutral space even if saved before `canonicalArmRestDeg` existed.
 * Legacy hand-keyframed `custom` presets without `canonicalArmRestDeg` are intentionally
 * excluded so existing custom user animations remain untouched.
 */
export function isLegacyBuiltinCanonicalPreset(preset: {
  id?: string;
  sourceType?: string;
  sourcePresetId?: string;
  rigArchetype?: string;
}): boolean {
  if (preset.rigArchetype && preset.rigArchetype !== 'humanoid') return false;
  if (preset.sourceType === 'custom') return false;
  return Boolean(
    preset.sourceType === 'builtin' ||
      preset.sourcePresetId?.startsWith('builtin_') ||
      preset.id?.startsWith('builtin_') ||
      preset.id?.startsWith('sb_skill_')
  );
}

export class ProceduralRigController {
  private readonly charRoot: THREE.Object3D;
  private readonly modelRoot: THREE.Object3D;
  private readonly allBones = new Map<string, CapturedBone>();
  private readonly allBonesLower = new Map<string, CapturedBone>();
  private readonly footAnchors: CapturedFootAnchor[] = [];
  private readonly eyelids: CapturedEyelid[] = [];
  private settings: CustomRigSettings;
  private customAnimations: CustomMotionPreset[] = [];
  private defaultSlotPresets: Partial<Record<CustomClipSlot, string>> = {};
  private readonly fallbackSlotPresets = new Map<CustomClipSlot, CustomMotionPreset>();
  private elapsed = 0;
  private slotElapsed = 0;
  private attackElapsed = 0;
  private locoPhase = 0;
  private runBlend = 0;
  private lastSlot: CustomClipSlot = 'idle';
  private testOverride: RigTestOverride = null;
  private previewTimeNorm = 0;
  private previewHoldElapsed = 0;
  private blinkTimer = 1.6 + Math.random() * 2.4;
  private blinkActiveElapsed = -1;
  private currentBlinkT = 0;
  private headLookTargetYaw = 0;
  private headLookTargetPitch = 0;
  private headLookTargetWeight = 0;
  private headLookYaw = 0;
  private headLookPitch = 0;
  private headLookWeight = 0;
  private waveOverlayActive = false;
  private waveOverlayBlend = 0;
  private waveOverlayPhase = 0;
  private heldHand: HeldHandKind = 'none';
  private drinkEpisodeDuration = 12.0;
  private drinkPropVisible = false;
  private drinkSipWeight = 0;
  private smoothHipsPos = new THREE.Vector3();
  private hasSmoothHipsPos = false;
  private runtimeLogicPreset: { preset: CustomMotionPreset; elapsed: number; fadeSec?: number } | null = null;
  private readonly chainBlendQuatsA = new Map<string, THREE.Quaternion>();
  private readonly chainBlendQuatsB = new Map<string, THREE.Quaternion>();
  private readonly maskBaseQuats = new Map<string, THREE.Quaternion>();
  private readonly maskBasePos = new Map<string, THREE.Vector3>();
  private readonly scrubCrossfadeQuats = new Map<string, THREE.Quaternion>();
  private readonly scrubCrossfadePos = new Map<string, THREE.Vector3>();
  private readonly overlayMaskNodes = new Set<THREE.Object3D>();
  private activeWalkGaitOverride: StoryWalkGaitSettings | null = null;
  private readonly breathSpineAngles: BonePoseAngles = [0, 0, 0];
  private readonly breathChestAngles: BonePoseAngles = [0, 0, 0];
  private readonly breathHeadAngles: BonePoseAngles = [0, 0, 0];
  private readonly transitionFromQuats = new Map<string, THREE.Quaternion>();
  private transitionFromHipsPos = new THREE.Vector3();
  private hasTransitionFromHipsPos = false;
  private transitionElapsed = 0;
  private transitionDuration = 0;
  private lastMotionDriverKey = '';
  private lastMotionBlendOutSec = 0.22;
  private hasLivePoseForTransition = false;
  private measuredBindArmAngleDeg = 0;
  private sculptedHands: SculptedHandRigTargets = { left: null, right: null };
  private skeletalHands: {
    left: Record<'thumb' | 'index' | 'middle' | 'ring' | 'pinky', { capture: CapturedBone; localCurlAxis: THREE.Vector3; localSplayAxis: THREE.Vector3; splayRadMax: number; segIndex: number }[]> | null;
    right: Record<'thumb' | 'index' | 'middle' | 'ring' | 'pinky', { capture: CapturedBone; localCurlAxis: THREE.Vector3; localSplayAxis: THREE.Vector3; splayRadMax: number; segIndex: number }[]> | null;
  } = { left: null, right: null };
  private handBases: { left: CapturedHandBasis | null; right: CapturedHandBasis | null } = {
    left: null,
    right: null,
  };
  private baseHandGrip = 0.18;
  private liveRightHandPose: HandPoseState = {
    fingerBend: 0.18,
    thumbBend: 0.18,
    indexBend: 0.18,
    middleBend: 0.18,
    ringBend: 0.18,
    pinkyBend: 0.18,
  };
  private liveLeftHandPose: HandPoseState = {
    fingerBend: 0.18,
    thumbBend: 0.18,
    indexBend: 0.18,
    middleBend: 0.18,
    ringBend: 0.18,
    pinkyBend: 0.18,
  };
  private activePresetHandPoses: KeyframeHandPoses | null = null;
  private handTestOverride: KeyframeHandPoses | null = null;
  private explicitRightHandObjectRadius = 0;
  private explicitLeftHandObjectRadius = 0;
  private mouthTargets: MouthAnimTargets | null = null;
  private proceduralFaceRig: ProceduralFaceRigController;
  private speechOwnerKey: string | null = null;
  private readonly speechVisemeFrame: SpeechVisemeFrame = createNeutralSpeechVisemeFrame();
  private speechHeadBobSmooth = 0;
  private speechHeadTiltSmooth = 0;
  private voiceHeadPitchSmooth = 0;
  private voiceHeadYawSmooth = 0;
  private voiceHeadRollSmooth = 0;
  private voiceOverride: VoiceOverrideFrame | null = null;
  private hadVoiceOverride = false;

  constructor(
    charRoot: THREE.Object3D,
    modelClone: THREE.Object3D,
    settings: CustomRigSettings,
    customAnimations?: CustomMotionPreset[],
    defaultSlotPresets?: Partial<Record<CustomClipSlot, string>>
  ) {
    this.charRoot = charRoot;
    this.modelRoot = modelClone;
    this.proceduralFaceRig = new ProceduralFaceRigController(modelClone, charRoot);
    this.settings = {
      ...settings,
      boneMap: { ...settings.boneMap },
      invertedRoles: settings.invertedRoles ? { ...settings.invertedRoles } : undefined,
      meshJawRig: settings.meshJawRig ? { ...settings.meshJawRig } : undefined,
      proceduralFaceRig: cloneProceduralFaceRigSettings(settings.proceduralFaceRig),
      handRigCalibration: cloneHandRigCalibration(settings.handRigCalibration),
    };
    this.customAnimations = customAnimations ? [...customAnimations] : [];
    this.defaultSlotPresets = defaultSlotPresets ? { ...defaultSlotPresets } : {};
    this.captureRestPose(modelClone);
  }

  private captureRestPose(modelClone: THREE.Object3D) {
    // Apply ProceduralFaceRig first (on clean GLB rest transforms) so hand calibration
    // always snapshots and calibrates the final active SkinnedMesh skeletons/bindMatrices.
    this.proceduralFaceRig.applySettings(this.settings.proceduralFaceRig, this.settings.boneMap);
    invalidateHandBindSnapshot(modelClone);
    ensureOriginalHandBindSnapshot(modelClone);
    if (this.settings.handRigCalibration) {
      applyHandRigCalibration(
        modelClone,
        this.settings.boneMap,
        this.settings.handRigCalibration
      );
    }
    const { nodes } = collectRiggableNodes(modelClone);
    this.charRoot.updateMatrixWorld(true);

    const rootWorldQuat = new THREE.Quaternion();
    const rootWorldQuatInv = new THREE.Quaternion();
    const rootWorldMatInv = new THREE.Matrix4();
    this.charRoot.getWorldQuaternion(rootWorldQuat);
    rootWorldQuatInv.copy(rootWorldQuat).invert();
    rootWorldMatInv.copy(this.charRoot.matrixWorld).invert();

    const wp = new THREE.Vector3();
    const pq = new THREE.Quaternion();

    for (const node of nodes) {
      if (node.parent) {
        node.parent.getWorldQuaternion(pq);
        pq.premultiply(rootWorldQuatInv);
      } else {
        pq.identity();
      }
      node.getWorldPosition(wp);
      wp.applyMatrix4(rootWorldMatInv);

      const cap: CapturedBone = {
        node,
        restQuat: node.quaternion.clone(),
        restQuatInv: node.quaternion.clone().invert(),
        restPos: node.position.clone(),
        parentCharQuat: pq.clone(),
        parentCharQuatInv: pq.clone().invert(),
        charPosX: wp.x,
        charRestY: wp.y,
        charRestPos: wp.clone(),
        hasPostClipQuat: false,
        prePostClipQuat: node.quaternion.clone(),
        postClipQuat: node.quaternion.clone(),
        smoothQuat: node.quaternion.clone(),
        hasSmoothQuat: false,
      };
      this.allBones.set(node.name, cap);
      this.allBonesLower.set(node.name.toLowerCase(), cap);
    }
    this.measuredBindArmAngleDeg = this.measureBindArmAngleFromDownDeg();
    this.captureFootAnchors();

    // Collect procedural Character Maker eyelid shells (or any node tagged with eyelidRole)
    this.eyelids.length = 0;
    modelClone.traverse((obj) => {
      const ud = obj.userData as {
        eyelidRole?: 'top' | 'bottom';
        restClosedFrac?: number;
        minOpenRad?: number;
        maxCloseRad?: number;
        autoBlink?: boolean;
      } | undefined;
      if (ud?.eyelidRole === 'top' || ud?.eyelidRole === 'bottom') {
        if (ud.autoBlink === false) return;
        this.eyelids.push({
          node: obj,
          role: ud.eyelidRole,
          restClosedFrac: THREE.MathUtils.clamp(ud.restClosedFrac ?? 0.08, 0, 1),
          minOpenRad: ud.minOpenRad ?? (ud.eyelidRole === 'top' ? -Math.PI * 0.5 : Math.PI * 0.52),
          maxCloseRad: ud.maxCloseRad ?? (ud.eyelidRole === 'top' ? Math.PI * 0.48 : 0),
          restAngleRad: obj.rotation.x,
        });
      }
    });

    this.sculptedHands = collectSculptedHandTargets(modelClone);
    this.mouthTargets = collectMouthAnimTargets(
      modelClone,
      this.charRoot,
      this.settings.boneMap,
      this.proceduralFaceRig.isEnabled() ? { mode: 'off' } : this.settings.meshJawRig
    );
    invalidateFacePartsCache(this.charRoot);
    this.skeletalHands = {
      left: this.collectSkeletalHandSide('left', modelClone),
      right: this.collectSkeletalHandSide('right', modelClone),
    };
    this.handBases = {
      left: this.captureHandBasis('left'),
      right: this.captureHandBasis('right'),
    };
    const udGrip =
      typeof (modelClone.userData as { defaultHandGrip?: unknown } | undefined)?.defaultHandGrip ===
      'number'
        ? (modelClone.userData as { defaultHandGrip: number }).defaultHandGrip
        : undefined;
    this.baseHandGrip = THREE.MathUtils.clamp(
      this.settings.defaultHandGrip ?? udGrip ?? 0.18,
      0,
      1
    );
    this.liveRightHandPose = {
      fingerBend: this.baseHandGrip,
      thumbBend: this.baseHandGrip,
      indexBend: this.baseHandGrip,
      middleBend: this.baseHandGrip,
      ringBend: this.baseHandGrip,
      pinkyBend: this.baseHandGrip,
    };
    this.liveLeftHandPose = {
      fingerBend: this.baseHandGrip,
      thumbBend: this.baseHandGrip,
      indexBend: this.baseHandGrip,
      middleBend: this.baseHandGrip,
      ringBend: this.baseHandGrip,
      pinkyBend: this.baseHandGrip,
    };
    const { rightRadius, leftRadius } = this.resolveActiveHandObjectRadii();
    applySculptedHandGripPose(
      this.sculptedHands,
      this.liveRightHandPose,
      this.liveLeftHandPose,
      rightRadius,
      leftRadius
    );
  }

  private collectSkeletalHandSide(
    side: 'left' | 'right',
    modelClone: THREE.Object3D
  ): Record<'thumb' | 'index' | 'middle' | 'ring' | 'pinky', { capture: CapturedBone; localCurlAxis: THREE.Vector3; localSplayAxis: THREE.Vector3; splayRadMax: number; segIndex: number }[]> | null {
    type FingerKey = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
    const handBoneName = this.settings.boneMap[side === 'right' ? 'rightHand' : 'leftHand'];
    const lowerArmName = this.settings.boneMap[side === 'right' ? 'rightLowerArm' : 'leftLowerArm'];
    const oppHandName = this.settings.boneMap[side === 'right' ? 'leftHand' : 'rightHand'];
    const oppLowerArmName = this.settings.boneMap[side === 'right' ? 'leftLowerArm' : 'rightLowerArm'];
    const handNode = handBoneName ? this.allBones.get(handBoneName)?.node ?? null : null;
    const lowerArmNode = lowerArmName ? this.allBones.get(lowerArmName)?.node ?? null : null;
    const oppHandNode = oppHandName ? this.allBones.get(oppHandName)?.node ?? null : null;
    const oppLowerArmNode = oppLowerArmName ? this.allBones.get(oppLowerArmName)?.node ?? null : null;

    const isDescendantOf = (node: THREE.Object3D, ancestor: THREE.Object3D | null): boolean => {
      if (!ancestor) return false;
      let p = node.parent;
      while (p) {
        if (p === ancestor) return true;
        p = p.parent;
      }
      return false;
    };

    const isInsideSculptedHand = (node: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = node;
      while (cur) {
        if (/SculptedHand/i.test(cur.name)) return true;
        cur = cur.parent;
      }
      return false;
    };

    const getDepth = (node: THREE.Object3D): number => {
      let d = 0;
      let p = node.parent;
      while (p) {
        d++;
        p = p.parent;
      }
      return d;
    };

    const matchesSideByName = (name: string): 'left' | 'right' | null => {
      const fromNorm = getSide(normalizeBoneName(name));
      if (fromNorm) return fromNorm;
      const lower = name.toLowerCase();
      if (/(left|lefthand|leftfinger|^l_|_l$|\.l$|[^a-z]l[^a-z])/.test(lower) && !/right/.test(lower)) {
        return 'left';
      }
      if (/(right|righthand|rightfinger|^r_|_r$|\.r$|[^a-z]r[^a-z])/.test(lower) && !/left/.test(lower)) {
        return 'right';
      }
      return null;
    };

    const isBridgePalmName = (name: string): boolean => {
      const norm = normalizeBoneName(name);
      const lower = name.toLowerCase();
      return (
        /(in_?hand|inhand|metacarpal|carpal|carpo|palm_?\d*$|(^|_)palm($|_|\d)|hand_?palm)/.test(norm) ||
        /(in_?hand|inhand|metacarpal|carpal)/.test(lower)
      );
    };

    const isNonDigitHelperName = (name: string): boolean => {
      const norm = normalizeBoneName(name);
      return /(twist|roll|ik|pole|target|weapon|prop|attach|socket|sleeve|cuff|spine|toe|foot|leg|hair|ear|tail|wing|eye|brow|lip|jaw|cheek|nose|teeth|tongue|head|neck|chest|clavicle|shoulder|forearm|elbow|upper_?arm|hip|pelvis|knee|thigh|shin|ankle)/.test(
        norm
      );
    };

    const classifyFinger = (name: string, underHand: boolean): FingerKey | null => {
      const norm = normalizeBoneName(name);
      const lower = name.toLowerCase();
      if (isBridgePalmName(name) || isNonDigitHelperName(name)) {
        return null;
      }
      if (/(^|_)wrist($|_|\d)/.test(norm)) return null;
      if (/thumb|pollex/.test(norm) || /thumb|pollex/.test(lower)) return 'thumb';
      if (/index|pointer|forefinger/.test(norm) || /index|pointer|forefinger/.test(lower)) return 'index';
      const sideByName = matchesSideByName(name);
      const hasHandContext =
        underHand ||
        sideByName !== null ||
        /(hand|finger|cc_base|rl_|mixamo|bip)/.test(lower);
      if (/(^|_)mid(dle)?($|_|\d)|mid_?finger|middle/.test(norm) || /middle|mid_?finger|mid\d/.test(lower)) {
        return hasHandContext ? 'middle' : null;
      }
      if (/(^|_)ring($|_|\d)|ring_?finger/.test(norm) || /(^|[^a-z])ring(\d|_|[^a-z]|$)/.test(lower)) {
        return hasHandContext ? 'ring' : null;
      }
      if (/pinky|little|small_?finger/.test(norm) || /pinky|little|small_?finger/.test(lower)) return 'pinky';
      return null;
    };

    const rawBuckets: Record<FingerKey, CapturedBone[]> = {
      thumb: [],
      index: [],
      middle: [],
      ring: [],
      pinky: [],
    };

    this.allBones.forEach((cap) => {
      if (isInsideSculptedHand(cap.node)) return;
      const underThisHand = isDescendantOf(cap.node, handNode) || isDescendantOf(cap.node, lowerArmNode);
      const underOppHand = isDescendantOf(cap.node, oppHandNode) || isDescendantOf(cap.node, oppLowerArmNode);
      if (underOppHand) return;

      const finger = classifyFinger(cap.node.name, underThisHand);
      if (!finger) return;

      let resolvedSide: 'left' | 'right' | null = underThisHand ? side : matchesSideByName(cap.node.name);
      if (!resolvedSide) {
        if (Math.abs(cap.charPosX) > 0.02) {
          resolvedSide = cap.charPosX >= 0 ? 'left' : 'right';
        }
      }
      if (resolvedSide !== side) return;
      rawBuckets[finger].push(cap);
    });

    const trimDigitChain = (chain: CapturedBone[]): CapturedBone[] => {
      const unique: CapturedBone[] = [];
      const seen = new Set<THREE.Object3D>();
      for (const c of chain) {
        if (!seen.has(c.node)) {
          seen.add(c.node);
          unique.push(c);
        }
      }
      // Strip trailing dummy end/tip/nub/leaf/4 bones while keeping active phalanges
      while (unique.length >= 2) {
        const last = unique[unique.length - 1];
        if (last.node.children.length === 0 && /(end|tip|nub|leaf|4)$/i.test(last.node.name)) {
          unique.pop();
        } else {
          break;
        }
      }
      // If more than 3 bones remain (e.g. a leading metacarpal/basal bone slipped in), keep the outer 3 phalanges
      return unique.length > 3 ? unique.slice(-3) : unique;
    };

    const fingerKeys: FingerKey[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    let totalFound = 0;
    let populatedFingerCount = 0;
    const sortedBuckets: Record<FingerKey, CapturedBone[]> = {
      thumb: [],
      index: [],
      middle: [],
      ring: [],
      pinky: [],
    };
    const assignedNodes = new Set<THREE.Object3D>();
    for (const fk of fingerKeys) {
      const sorted = rawBuckets[fk].sort((a, b) => getDepth(a.node) - getDepth(b.node));
      const trimmed = trimDigitChain(sorted);
      sortedBuckets[fk] = trimmed;
      totalFound += trimmed.length;
      if (trimmed.length > 0) populatedFingerCount++;
      for (const c of trimmed) assignedNodes.add(c.node);
    }

    // Topological fallback under handNode: discover unnamed / numbered / partially named digit chains
    // (e.g. Finger_1..5, Digit_01..05, Bone.012.. or CC_Base rigs with missed Mid/Ring)
    if (handNode && populatedFingerCount < 5) {
      const discoveredChains: CapturedBone[][] = [];
      const countBoneSubtreeDepth = (node: THREE.Object3D): number => {
        let best = 0;
        for (const ch of node.children) {
          if (isInsideSculptedHand(ch) || isNonDigitHelperName(ch.name)) continue;
          if (!this.allBones.has(ch.name) && !(ch as THREE.Bone).isBone) continue;
          best = Math.max(best, 1 + countBoneSubtreeDepth(ch));
        }
        return best;
      };

      const walkChains = (node: THREE.Object3D, prefix: CapturedBone[]) => {
        if (isInsideSculptedHand(node) || isNonDigitHelperName(node.name)) return;
        const cap = this.allBones.get(node.name);
        const validChildren = node.children.filter(
          (c) =>
            !isInsideSculptedHand(c) &&
            !isNonDigitHelperName(c.name) &&
            (this.allBones.has(c.name) || (c as THREE.Bone).isBone)
        );
        if (!cap || isBridgePalmName(node.name)) {
          // Bridge/palm node: finish any accumulated prefix if long enough, and descend into children cleanly
          if (prefix.length >= 2) {
            discoveredChains.push(prefix);
          }
          for (const ch of validChildren) {
            walkChains(ch, []);
          }
          return;
        }
        const nextPrefix = [...prefix, cap];
        if (validChildren.length === 0) {
          if (nextPrefix.length >= 2) discoveredChains.push(nextPrefix);
          return;
        }
        if (validChildren.length === 1) {
          walkChains(validChildren[0], nextPrefix);
          return;
        }
        // Multiple children at root of an unnamed palm fork vs distal branching
        const branchingDigits = validChildren.filter((ch) => countBoneSubtreeDepth(ch) >= 1);
        if (prefix.length === 0 && branchingDigits.length >= 2) {
          for (const ch of validChildren) {
            walkChains(ch, []);
          }
          return;
        }
        // Follow deepest single digit continuation
        const primaryChild = [...validChildren].sort(
          (a, b) => countBoneSubtreeDepth(b) - countBoneSubtreeDepth(a)
        )[0];
        walkChains(primaryChild, nextPrefix);
      };

      for (const ch of handNode.children) {
        walkChains(ch, []);
      }

      const unassignedChains = discoveredChains
        .map((c) => trimDigitChain(c))
        .filter(
          (c) =>
            c.length >= 2 &&
            c.every((seg) => !assignedNodes.has(seg.node))
        );

      if (unassignedChains.length > 0) {
        const wristPos = this.allBones.get(handBoneName ?? '')?.charRestPos;
        const getSimpleDir = (c: CapturedBone[]): THREE.Vector3 => {
          const d = c[c.length - 1].charRestPos.clone().sub(c[0].charRestPos);
          return d.lengthSq() > 1e-6
            ? d.normalize()
            : new THREE.Vector3(side === 'left' ? 1 : -1, 0, 0);
        };

        // Pick thumb geometrically if thumb is still missing and >= 3 total chains exist
        if (sortedBuckets.thumb.length === 0 && populatedFingerCount + unassignedChains.length >= 3) {
          const allChainsForThumb = [
            ...fingerKeys.map((k) => sortedBuckets[k]).filter((c) => c.length > 0),
            ...unassignedChains,
          ];
          const avgAllDir = new THREE.Vector3();
          for (const c of allChainsForThumb) avgAllDir.add(getSimpleDir(c));
          if (avgAllDir.lengthSq() > 1e-6) avgAllDir.normalize();

          const wristDists = unassignedChains.map((c) =>
            wristPos ? c[0].charRestPos.distanceTo(wristPos) : 0
          );
          const sortedDists = [...wristDists].sort((a, b) => a - b);
          const medianDist = sortedDists[Math.floor(sortedDists.length / 2)] || 1;

          let bestThumbIdx = -1;
          let bestThumbScore = -Infinity;
          for (let i = 0; i < unassignedChains.length; i++) {
            const c = unassignedChains[i];
            const dir = getSimpleDir(c);
            const diverge = avgAllDir.lengthSq() > 1e-6 ? 1 - dir.dot(avgAllDir) : 0;
            const proxBonus = wristPos && medianDist > 1e-4 ? (medianDist - wristDists[i]) / medianDist : 0;
            const score = diverge * 1.4 + proxBonus * 1.8;
            if (score > bestThumbScore) {
              bestThumbScore = score;
              bestThumbIdx = i;
            }
          }
          if (bestThumbIdx >= 0 && bestThumbScore > 0.15) {
            const [pickedThumb] = unassignedChains.splice(bestThumbIdx, 1);
            sortedBuckets.thumb = pickedThumb;
            totalFound += pickedThumb.length;
            populatedFingerCount++;
            for (const s of pickedThumb) assignedNodes.add(s.node);
          }
        }

        const missingFingerSlots = (['index', 'middle', 'ring', 'pinky'] as FingerKey[]).filter(
          (k) => sortedBuckets[k].length === 0
        );
        if (unassignedChains.length > 0 && missingFingerSlots.length > 0) {
          const allNonThumb = [
            ...(['index', 'middle', 'ring', 'pinky'] as FingerKey[])
              .map((k) => sortedBuckets[k])
              .filter((c) => c.length > 0),
            ...unassignedChains,
          ];
          const avgAllDir = new THREE.Vector3();
          const meanKnuckle = new THREE.Vector3();
          for (const c of allNonThumb) {
            avgAllDir.add(getSimpleDir(c));
            meanKnuckle.add(c[0].charRestPos);
          }
          if (avgAllDir.lengthSq() > 1e-6) avgAllDir.normalize();
          meanKnuckle.divideScalar(Math.max(1, allNonThumb.length));

          // Establish radial (+u, thumb/index -> pinky) direction orthogonal to avgAllDir
          const uHint = new THREE.Vector3();
          if (sortedBuckets.thumb.length > 0) {
            uHint.copy(sortedBuckets.thumb[0].charRestPos).sub(meanKnuckle);
            uHint.addScaledVector(avgAllDir, -uHint.dot(avgAllDir));
          } else if (sortedBuckets.index.length > 0 && sortedBuckets.pinky.length > 0) {
            uHint.copy(sortedBuckets.index[0].charRestPos).sub(sortedBuckets.pinky[0].charRestPos);
            uHint.addScaledVector(avgAllDir, -uHint.dot(avgAllDir));
          } else if (allNonThumb.length >= 2) {
            // Pick widest spread chord among knuckles and orient toward +Z (anterior/thumb side) fallback
            let bestSq = 0;
            const dTmp = new THREE.Vector3();
            for (let i = 0; i < allNonThumb.length; i++) {
              for (let j = i + 1; j < allNonThumb.length; j++) {
                dTmp.copy(allNonThumb[i][0].charRestPos).sub(allNonThumb[j][0].charRestPos);
                dTmp.addScaledVector(avgAllDir, -dTmp.dot(avgAllDir));
                if (dTmp.lengthSq() > bestSq) {
                  bestSq = dTmp.lengthSq();
                  uHint.copy(dTmp);
                }
              }
            }
            if (uHint.z < -1e-4 || (Math.abs(uHint.z) <= 1e-4 && (side === 'left' ? uHint.x < 0 : uHint.x > 0))) {
              uHint.negate();
            }
          }
          if (uHint.lengthSq() < 1e-6) {
            uHint.set(0, 0, 1).addScaledVector(avgAllDir, -avgAllDir.z);
          }
          if (uHint.lengthSq() > 1e-6) uHint.normalize();

          // Sort radial (highest dot with uHint = index side) -> ulnar (lowest = pinky side)
          unassignedChains.sort(
            (a, b) => b[0].charRestPos.dot(uHint) - a[0].charRestPos.dot(uHint)
          );
          const count = Math.min(unassignedChains.length, missingFingerSlots.length);
          for (let i = 0; i < count; i++) {
            const fk = missingFingerSlots[i];
            const ch = unassignedChains[i];
            sortedBuckets[fk] = ch;
            totalFound += ch.length;
            populatedFingerCount++;
          }
        }
      }
    }

    if (totalFound === 0) return null;

    // Compute world->char matrix to estimate child tip directions in rest pose
    this.charRoot.updateMatrixWorld(true);
    const rootMatInv = new THREE.Matrix4().copy(this.charRoot.matrixWorld).invert();
    const handCharPos = handBoneName ? this.allBones.get(handBoneName)?.charRestPos : undefined;

    const getChainDir = (chain: CapturedBone[]): THREE.Vector3 => {
      if (chain.length >= 2) {
        const v = chain[chain.length - 1].charRestPos.clone().sub(chain[0].charRestPos);
        if (v.lengthSq() > 1e-6) return v.normalize();
      }
      if (chain.length === 1) {
        const firstChild = chain[0].node.children[0];
        if (firstChild) {
          const wp = new THREE.Vector3();
          firstChild.getWorldPosition(wp);
          wp.applyMatrix4(rootMatInv);
          const v = wp.sub(chain[0].charRestPos);
          if (v.lengthSq() > 1e-6) return v.normalize();
        }
        if (handCharPos) {
          const v = chain[0].charRestPos.clone().sub(handCharPos);
          if (v.lengthSq() > 1e-6) return v.normalize();
        }
      }
      return new THREE.Vector3(side === 'left' ? 1 : -1, 0, 0);
    };

    // Average non-thumb finger direction
    const avgFingerDir = new THREE.Vector3();
    for (const fk of ['index', 'middle', 'ring', 'pinky'] as FingerKey[]) {
      if (sortedBuckets[fk].length > 0) {
        avgFingerDir.add(getChainDir(sortedBuckets[fk]));
      }
    }
    if (avgFingerDir.lengthSq() < 1e-6 && sortedBuckets.thumb.length > 0) {
      avgFingerDir.copy(getChainDir(sortedBuckets.thumb));
    }
    if (avgFingerDir.lengthSq() < 1e-6) {
      avgFingerDir.set(side === 'left' ? 1 : -1, 0, 0);
    } else {
      avgFingerDir.normalize();
    }

    // Transverse vector across knuckles from pinky toward index/thumb (+u = radial / thumb side).
    // Fit across all available non-thumb knuckles via weighted regression so arched/cupped poses cannot skew palmNormal.
    const acrossVec = new THREE.Vector3();
    const uWeights: Record<FingerKey, number> = {
      thumb: 0,
      index: 1.5,
      middle: 0.5,
      ring: -0.5,
      pinky: -1.5,
    };
    const knuckleSamples: { w: number; pos: THREE.Vector3 }[] = [];
    for (const fk of ['index', 'middle', 'ring', 'pinky'] as FingerKey[]) {
      const k = sortedBuckets[fk][0];
      if (k) knuckleSamples.push({ w: uWeights[fk], pos: k.charRestPos });
    }
    if (knuckleSamples.length >= 2) {
      const meanPos = new THREE.Vector3();
      let meanW = 0;
      for (const s of knuckleSamples) {
        meanPos.add(s.pos);
        meanW += s.w;
      }
      meanPos.divideScalar(knuckleSamples.length);
      meanW /= knuckleSamples.length;
      for (const s of knuckleSamples) {
        acrossVec.addScaledVector(s.pos.clone().sub(meanPos), s.w - meanW);
      }
      acrossVec.addScaledVector(avgFingerDir, -acrossVec.dot(avgFingerDir));
      if (acrossVec.lengthSq() > 1e-6) {
        acrossVec.normalize();
      } else {
        acrossVec.set(0, 0, 0);
      }
    }

    if (acrossVec.lengthSq() < 1e-6) {
      const radialPairs: [FingerKey, FingerKey][] = [
        ['index', 'pinky'],
        ['index', 'ring'],
        ['index', 'middle'],
        ['thumb', 'pinky'],
        ['thumb', 'ring'],
        ['thumb', 'middle'],
        ['middle', 'pinky'],
        ['thumb', 'index'],
      ];
      for (const [radialKey, ulnarKey] of radialPairs) {
        const a = sortedBuckets[radialKey][0];
        const b = sortedBuckets[ulnarKey][0];
        if (a && b) {
          acrossVec.copy(a.charRestPos).sub(b.charRestPos);
          acrossVec.addScaledVector(avgFingerDir, -acrossVec.dot(avgFingerDir));
          if (acrossVec.lengthSq() > 1e-6) {
            acrossVec.normalize();
            break;
          }
        }
      }
    }
    if (acrossVec.lengthSq() < 1e-6) {
      acrossVec.set(0, 0, 1).addScaledVector(avgFingerDir, -avgFingerDir.z);
      if (acrossVec.lengthSq() < 1e-6) acrossVec.set(0, 1, 0);
      acrossVec.normalize();
    }

    // Inward palm normal: Left hand = d x u, Right hand = u x d
    const palmNormal = new THREE.Vector3();
    if (side === 'left') {
      palmNormal.crossVectors(avgFingerDir, acrossVec);
    } else {
      palmNormal.crossVectors(acrossVec, avgFingerDir);
    }
    if (palmNormal.lengthSq() < 1e-6) {
      palmNormal.set(0, -1, 0);
    } else {
      palmNormal.normalize();
    }

    // Shared planar curl axis for the 4 fingers so sibling fingers never diverge/split sideways on cupped rest poses
    const refFingerCurlAxis = new THREE.Vector3().crossVectors(avgFingerDir, palmNormal);
    if (refFingerCurlAxis.lengthSq() < 1e-6) {
      refFingerCurlAxis.copy(acrossVec).multiplyScalar(side === 'left' ? -1 : 1);
    } else {
      refFingerCurlAxis.normalize();
    }

    const result: Record<FingerKey, { capture: CapturedBone; localCurlAxis: THREE.Vector3; localSplayAxis: THREE.Vector3; splayRadMax: number; segIndex: number }[]> = {
      thumb: [],
      index: [],
      middle: [],
      ring: [],
      pinky: [],
    };
    const radialSign = side === 'left' ? 1 : -1;
    const splayByFinger: Record<FingerKey, number> = {
      thumb: radialSign * 0.24,
      index: radialSign * 0.18,
      middle: radialSign * 0.05,
      ring: radialSign * -0.07,
      pinky: radialSign * -0.2,
    };

    const boneCharMat = new THREE.Matrix4();
    const mapCharAxisToBoneLocal = (cap: CapturedBone, axisChar: THREE.Vector3): THREE.Vector3 => {
      boneCharMat.multiplyMatrices(rootMatInv, cap.node.matrixWorld);
      const det = boneCharMat.determinant();
      if (Math.abs(det) > 1e-10) {
        const e = boneCharMat.elements;
        // Local pseudovector axis for positive right-handed rotation in bone space = sign(det) * M^T * axisChar
        const sgn = det < 0 ? -1 : 1;
        const local = new THREE.Vector3(
          (e[0] * axisChar.x + e[1] * axisChar.y + e[2] * axisChar.z) * sgn,
          (e[4] * axisChar.x + e[5] * axisChar.y + e[6] * axisChar.z) * sgn,
          (e[8] * axisChar.x + e[9] * axisChar.y + e[10] * axisChar.z) * sgn
        );
        if (local.lengthSq() > 1e-10) {
          return local.normalize();
        }
      }
      const invBoneCharQuat = cap.parentCharQuat.clone().multiply(cap.restQuat).invert();
      return axisChar.clone().applyQuaternion(invBoneCharQuat).normalize();
    };

    for (const fk of fingerKeys) {
      const chain = sortedBuckets[fk];
      const chainDir = getChainDir(chain);
      for (let seg = 0; seg < chain.length; seg++) {
        const cap = chain[seg];
        let segDir = chainDir.clone();
        if (seg + 1 < chain.length) {
          const d = chain[seg + 1].charRestPos.clone().sub(cap.charRestPos);
          if (d.lengthSq() > 1e-6) segDir = d.normalize();
        }
        const curlToward = new THREE.Vector3();
        let axisChar: THREE.Vector3;
        if (fk === 'thumb') {
          if (seg === 0) {
            curlToward.copy(palmNormal).multiplyScalar(0.58).addScaledVector(acrossVec, -0.81);
          } else {
            curlToward.copy(palmNormal).multiplyScalar(0.82).addScaledVector(acrossVec, -0.57);
          }
          if (curlToward.lengthSq() < 1e-6) curlToward.copy(palmNormal);
          curlToward.normalize();
          axisChar = new THREE.Vector3().crossVectors(segDir, curlToward);
          if (axisChar.lengthSq() < 1e-6) {
            axisChar.crossVectors(chainDir, curlToward);
          }
          if (axisChar.lengthSq() < 1e-6) {
            axisChar.copy(refFingerCurlAxis);
          } else {
            axisChar.normalize();
          }
        } else {
          curlToward.copy(palmNormal).normalize();
          // Project segDir onto the palm plane so pre-curled bind poses keep a consistent inward flexion axis
          const segFlat = segDir.clone().addScaledVector(palmNormal, -segDir.dot(palmNormal));
          if (segFlat.lengthSq() < 0.08) {
            segFlat.copy(chainDir).addScaledVector(palmNormal, -chainDir.dot(palmNormal));
          }
          if (segFlat.lengthSq() < 0.08) {
            segFlat.copy(avgFingerDir);
          } else {
            segFlat.normalize();
          }
          axisChar = new THREE.Vector3().crossVectors(segFlat, curlToward);
          if (axisChar.lengthSq() < 1e-6) {
            axisChar.copy(refFingerCurlAxis);
          } else {
            axisChar.normalize();
            const align = axisChar.dot(refFingerCurlAxis);
            if (align < 0.1) {
              axisChar.copy(refFingerCurlAxis);
            } else if (align < 0.5) {
              axisChar.lerp(refFingerCurlAxis, 0.65).normalize();
            }
          }
        }

        const localCurlAxis = mapCharAxisToBoneLocal(cap, axisChar);
        const localSplayAxis = mapCharAxisToBoneLocal(cap, palmNormal);
        result[fk].push({
          capture: cap,
          localCurlAxis,
          localSplayAxis,
          splayRadMax: seg === 0 ? splayByFinger[fk] : 0,
          segIndex: seg,
        });
      }
    }

    void modelClone;
    return result;
  }

  private captureHandBasis(side: 'left' | 'right'): CapturedHandBasis | null {
    const role: RigBoneRole = side === 'right' ? 'rightHand' : 'leftHand';
    const boneName = this.settings.boneMap[role];
    if (!boneName) return null;
    const cap = this.allBones.get(boneName);
    if (!cap) return null;

    const sideSign: 1 | -1 = side === 'right' ? 1 : -1;
    const sculpted = side === 'right' ? this.sculptedHands.right : this.sculptedHands.left;
    if (sculpted && sculpted.handRoot.parent === cap.node) {
      const basisQuat = sculpted.handRoot.quaternion.clone().normalize();
      return {
        boneName,
        sideSign,
        basisQuat,
        basisQuatInv: basisQuat.clone().invert(),
      };
    }

    // Generic GLB / Mixamo / custom humanoid: derive exact bind-space anatomical frame
    this.charRoot.updateWorldMatrix(true, true);
    _matRootInv.copy(this.charRoot.matrixWorld).invert();
    const skelHand = this.skeletalHands?.[side];
    const hasFingerFrame = Boolean(
      skelHand &&
        (skelHand.index.length > 0 ||
          skelHand.middle.length > 0 ||
          skelHand.ring.length > 0 ||
          skelHand.pinky.length > 0)
    );

    let usedFingerBasis = false;
    if (hasFingerFrame && skelHand) {
      cap.node.getWorldPosition(_vHandWrist).applyMatrix4(_matRootInv);
      _vHandDistal.set(0, 0, 0);
      let fSamples = 0;
      const dBuckets = ['index', 'middle', 'ring', 'pinky'] as const;
      for (let i = 0; i < dBuckets.length; i++) {
        const entry = skelHand[dBuckets[i]][0];
        if (!entry) continue;
        _vHandDistal.add(entry.capture.charRestPos).sub(_vHandWrist);
        fSamples++;
      }
      if (fSamples > 0 && _vHandDistal.lengthSq() > 1e-6) {
        _vHandDistal.normalize();
        const uWeights = { index: 1.5, middle: 0.5, ring: -0.5, pinky: -1.5 } as const;
        const kSamples: { w: number; pos: THREE.Vector3 }[] = [];
        for (let i = 0; i < dBuckets.length; i++) {
          const fk = dBuckets[i];
          const entry = skelHand[fk][0];
          if (entry) kSamples.push({ w: uWeights[fk], pos: entry.capture.charRestPos });
        }
        _vHandThumb.set(0, 0, 0);
        if (kSamples.length >= 2) {
          const meanP = new THREE.Vector3();
          let meanW = 0;
          for (const s of kSamples) {
            meanP.add(s.pos);
            meanW += s.w;
          }
          meanP.divideScalar(kSamples.length);
          meanW /= kSamples.length;
          for (const s of kSamples) {
            _vHandThumb.addScaledVector(s.pos.clone().sub(meanP), s.w - meanW);
          }
          _vHandThumb.addScaledVector(_vHandDistal, -_vHandThumb.dot(_vHandDistal));
        }

        if (_vHandThumb.lengthSq() > 1e-6) {
          _vHandThumb.normalize();
          if (side === 'left') {
            _vHandPalm.crossVectors(_vHandDistal, _vHandThumb);
          } else {
            _vHandPalm.crossVectors(_vHandThumb, _vHandDistal);
          }
          if (_vHandPalm.lengthSq() > 1e-6) {
            _vHandPalm.normalize();
            _vHandTrans.crossVectors(_vHandPalm, _vHandDistal).normalize();
            usedFingerBasis = true;
          }
        }

        if (!usedFingerBasis) {
          const radialPairs: ['thumb' | 'index' | 'middle' | 'ring' | 'pinky', 'thumb' | 'index' | 'middle' | 'ring' | 'pinky'][] = [
            ['index', 'pinky'],
            ['index', 'ring'],
            ['index', 'middle'],
            ['thumb', 'pinky'],
            ['thumb', 'ring'],
            ['thumb', 'middle'],
            ['middle', 'pinky'],
            ['thumb', 'index'],
          ];
          for (const [rKey, uKey] of radialPairs) {
            const rEntry = skelHand[rKey][0];
            const uEntry = skelHand[uKey][0];
            if (!rEntry || !uEntry) continue;
            _vHandThumb.copy(rEntry.capture.charRestPos).sub(uEntry.capture.charRestPos);
            _vHandThumb.addScaledVector(_vHandDistal, -_vHandThumb.dot(_vHandDistal));
            if (_vHandThumb.lengthSq() > 1e-6) {
              _vHandThumb.normalize();
              if (side === 'left') {
                _vHandPalm.crossVectors(_vHandDistal, _vHandThumb);
              } else {
                _vHandPalm.crossVectors(_vHandThumb, _vHandDistal);
              }
              if (_vHandPalm.lengthSq() > 1e-6) {
                _vHandPalm.normalize();
                _vHandTrans.crossVectors(_vHandPalm, _vHandDistal).normalize();
                usedFingerBasis = true;
              }
              break;
            }
          }
        }
      }
    }

    if (!usedFingerBasis) {
      const lowerRole: RigBoneRole = side === 'right' ? 'rightLowerArm' : 'leftLowerArm';
      const lowerName = this.settings.boneMap[lowerRole];
      const lowerCap = lowerName ? this.allBones.get(lowerName) : undefined;
      if (lowerCap) {
        cap.node.getWorldPosition(_vHandWrist).applyMatrix4(_matRootInv);
        lowerCap.node.getWorldPosition(_vHandElbow).applyMatrix4(_matRootInv);
        _vHandDistal.copy(_vHandWrist).sub(_vHandElbow);
        if (_vHandDistal.lengthSq() > 1e-6) {
          _vHandDistal.normalize();
        } else {
          _vHandDistal.set(0, -1, 0);
        }
      } else {
        _vHandDistal.set(0, -1, 0);
      }

      _vHandThumb.set(0, 0, 1).addScaledVector(_vHandDistal, -_vHandDistal.z);
      if (_vHandThumb.lengthSq() < 1e-4) {
        _vHandThumb.set(0, 1, 0).addScaledVector(_vHandDistal, -_vHandDistal.y);
      }
      _vHandThumb.normalize();

      if (side === 'left') {
        _vHandPalm.crossVectors(_vHandDistal, _vHandThumb).normalize();
      } else {
        _vHandPalm.crossVectors(_vHandThumb, _vHandDistal).normalize();
      }
      _vHandTrans.crossVectors(_vHandPalm, _vHandDistal).normalize();
    }
    _mHandBasis.makeBasis(_vHandDistal, _vHandTrans, _vHandPalm);

    const basisChar = new THREE.Quaternion().setFromRotationMatrix(_mHandBasis);
    _qHandCharBind.copy(cap.parentCharQuat).multiply(cap.restQuat).invert();
    const basisQuat = _qHandCharBind.clone().multiply(basisChar).normalize();
    return {
      boneName,
      sideSign,
      basisQuat,
      basisQuatInv: basisQuat.clone().invert(),
    };
  }

  private hasRightHeldItem(): boolean {
    return (
      this.heldHand === 'right' ||
      this.heldHand === 'both' ||
      this.explicitRightHandObjectRadius > 0
    );
  }

  private hasLeftHeldItem(): boolean {
    return (
      this.heldHand === 'left' ||
      this.heldHand === 'both' ||
      this.explicitLeftHandObjectRadius > 0
    );
  }

  /**
   * Applies an anatomically grounded 3-DoF wrist/forearm-twist pose directly in the hand's bind basis:
   *  - twist  (+ = supination / palm forward-up, - = pronation / palm down-back)
   *  - extend (+ = dorsiflexion / back-of-hand bend, - = palmar flexion)
   *  - radial (+ = radial tilt toward thumb / upward wave, - = ulnar tilt toward pinky / sword-forward)
   */
  private applyAnatomicalHandPose(
    side: 'left' | 'right',
    pose: AnatomicalHandPose,
    weight = 1
  ): void {
    const hb = this.handBases[side];
    if (!hb) return;
    const cap = this.allBones.get(hb.boneName);
    if (!cap) return;

    const w = THREE.MathUtils.clamp(weight, 0, 1.5);
    const twist = THREE.MathUtils.clamp(pose.twist ?? 0, -1.65, 1.65) * w;
    const extend = THREE.MathUtils.clamp(pose.extend ?? 0, -1.25, 1.35) * w;
    const radial = THREE.MathUtils.clamp(pose.radial ?? 0, -0.85, 0.85) * w;

    _handBasisEuler.set(hb.sideSign * twist, extend, -hb.sideSign * radial, 'XYZ');
    _qHandAnat.setFromEuler(_handBasisEuler);
    _qHandLocalDelta.copy(hb.basisQuat).multiply(_qHandAnat).multiply(hb.basisQuatInv);
    cap.node.quaternion.copy(cap.restQuat).multiply(_qHandLocalDelta);
  }

  /**
   * Additively bends the hand forward (+) or backward (-) around the wrist's knuckle hinge
   * and then rotates it axially (`rotateDeg`) around the forearm/hand centerline.
   */
  public applyAdditiveAnatomicalWristPose(
    side: 'left' | 'right',
    bendDeg: number,
    rotateDeg: number
  ): void {
    const bRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(bendDeg, -110, 110));
    const rRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(rotateDeg, -150, 150));
    if (Math.abs(bRad) < 1e-4 && Math.abs(rRad) < 1e-4) return;

    const hb = this.handBases[side];
    if (!hb) {
      const role = side === 'left' ? 'leftHand' : 'rightHand';
      this.applyCharSpaceAdditiveBoneAngles(role, [
        -bendDeg,
        side === 'left' ? rotateDeg : -rotateDeg,
        0,
      ]);
      return;
    }
    const cap = this.allBones.get(hb.boneName);
    if (!cap) return;

    // Euler 'XYZ' applies Y (-bRad = palmar forward bend) first, then X (axial wrist rotation).
    _handBasisEuler.set(hb.sideSign * rRad, -bRad, 0, 'XYZ');
    _qHandAnat.setFromEuler(_handBasisEuler);
    _qHandLocalDelta.copy(hb.basisQuat).multiply(_qHandAnat).multiply(hb.basisQuatInv);
    cap.node.quaternion.multiply(_qHandLocalDelta);
  }

  /**
   * Applies slot-appropriate anatomical wrist posing on keyframe presets that didn't explicitly key hands.
   */
  private applySlotDefaultHandOrientation(
    slot: CustomClipSlot,
    timeNorm: number,
    mirroredWaveLeft: boolean,
    appliedTargets: Set<string>,
    neutralOnly = false
  ): void {
    const rightHandName = this.settings.boneMap.rightHand;
    const leftHandName = this.settings.boneMap.leftHand;
    const canPoseR = Boolean(rightHandName && !appliedTargets.has(rightHandName));
    const canPoseL = Boolean(leftHandName && !appliedTargets.has(leftHandName));
    if (!canPoseR && !canPoseL) return;

    if (neutralOnly) {
      if (canPoseR && this.hasRightHeldItem()) {
        this.applyAnatomicalHandPose('right', { twist: 0.18, extend: 0.06, radial: -0.36 });
      }
      if (canPoseL && this.hasLeftHeldItem()) {
        this.applyAnatomicalHandPose('left', { twist: 0.18, extend: 0.06, radial: -0.34 });
      }
      return;
    }

    const phase = timeNorm * Math.PI * 2;
    const wag = Math.sin(phase);
    const wagLag = Math.sin(phase - 0.45);

    if (slot === 'wave' || slot === 'interact') {
      if (mirroredWaveLeft) {
        if (canPoseL) {
          this.applyAnatomicalHandPose('left', {
            twist: 1.54 + wagLag * 0.14,
            extend: 0.08 + wag * 0.08,
            radial: wagLag * 0.52,
          });
        }
        if (canPoseR) {
          this.applyAnatomicalHandPose('right', { twist: 0.16, extend: 0.06, radial: -0.32 });
        }
      } else {
        if (canPoseR) {
          this.applyAnatomicalHandPose('right', {
            twist: 1.54 + wagLag * 0.14,
            extend: 0.08 + wag * 0.08,
            radial: wagLag * 0.52,
          });
        }
        if (canPoseL) {
          this.applyAnatomicalHandPose('left', { twist: -0.14, extend: -0.05, radial: -0.08 });
        }
      }
      return;
    }

    if (slot === 'throw') {
      // Palm faces forward (+Z, same twist basis as wave) with slight wrist layback during recoil
      // and crisp forward wrist snap through release (timeNorm ~0.48..0.64)
      let twist = 1.54;
      let extend = 0.16;
      let radial = 0.04;
      if (timeNorm < 0.36) {
        const w = timeNorm / 0.36;
        extend = THREE.MathUtils.lerp(0.08, 0.28, w);
        radial = THREE.MathUtils.lerp(0.02, 0.08, w);
      } else if (timeNorm < 0.64) {
        const s = (timeNorm - 0.36) / 0.28;
        twist = THREE.MathUtils.lerp(1.54, 1.42, s);
        extend = THREE.MathUtils.lerp(0.28, -0.34, s);
        radial = THREE.MathUtils.lerp(0.08, -0.14, s);
      } else {
        const r = Math.min(1, (timeNorm - 0.64) / 0.36);
        twist = THREE.MathUtils.lerp(1.42, 0.2, r);
        extend = THREE.MathUtils.lerp(-0.34, -0.05, r);
        radial = THREE.MathUtils.lerp(-0.14, -0.08, r);
      }
      if (canPoseR) this.applyAnatomicalHandPose('right', { twist, extend, radial });
      if (canPoseL) this.applyAnatomicalHandPose('left', { twist: -0.22, extend: 0.08, radial: -0.06 });
      return;
    }

    if (slot === 'chopWood' || slot === 'attack' || slot === 'swing') {
      // Wind-up cock -> strike pronation & ulnar whip -> recover
      const isStrike = timeNorm >= 0.28 && timeNorm <= 0.68;
      const s = isStrike ? (timeNorm - 0.28) / 0.4 : 0;
      const twist = isStrike ? THREE.MathUtils.lerp(0.52, -0.48, s) : 0.24;
      const extend = isStrike ? THREE.MathUtils.lerp(0.3, -0.1, s) : 0.12;
      const radial = isStrike ? THREE.MathUtils.lerp(0.22, -0.6, s) : -0.32;
      if (canPoseR) this.applyAnatomicalHandPose('right', { twist, extend, radial });
      if (canPoseL) this.applyAnatomicalHandPose('left', { twist: -0.25, extend: 0.08, radial: -0.2 });
      return;
    }

    if (slot === 'rake' || slot === 'hoe' || slot === 'sweep' || slot === 'dig') {
      // Staggered two-handed diagonal pole grip: upper right hand high at chest, lower left hand lower down shaft
      if (canPoseR) {
        this.applyAnatomicalHandPose('right', {
          twist: -0.32 + wag * 0.08,
          extend: 0.06,
          radial: -0.22 + wag * 0.08,
        });
      }
      if (canPoseL) {
        this.applyAnatomicalHandPose('left', {
          twist: 0.34 - wag * 0.08,
          extend: 0.06,
          radial: -0.22 - wag * 0.06,
        });
      }
      return;
    }

    if (slot === 'waterGarden' || slot === 'tinker') {
      if (canPoseR) {
        this.applyAnatomicalHandPose('right', {
          twist: -0.45 + wag * 0.18,
          extend: 0.08,
          radial: -0.36 + wag * 0.16,
        });
      }
      if (canPoseL) {
        this.applyAnatomicalHandPose('left', {
          twist: 0.42,
          extend: 0.06,
          radial: -0.22 - wag * 0.12,
        });
      }
      return;
    }

    if (slot === 'rideHorse') {
      if (canPoseR) {
        this.applyAnatomicalHandPose('right', {
          twist: 0.32,
          extend: 0.08,
          radial: -0.22,
        });
      }
      if (canPoseL) {
        this.applyAnatomicalHandPose('left', {
          twist: 0.32,
          extend: 0.08,
          radial: -0.22,
        });
      }
      return;
    }

    if (slot === 'celebrate' || slot === 'cheer') {
      if (canPoseR) this.applyAnatomicalHandPose('right', { twist: 0.72, extend: 0.16, radial: 0.14 });
      if (canPoseL) this.applyAnatomicalHandPose('left', { twist: 0.72, extend: 0.16, radial: 0.14 });
      return;
    }

    if (slot === 'talk' || slot === 'laugh' || slot === 'greetBow') {
      if (canPoseR) {
        this.applyAnatomicalHandPose('right', {
          twist: this.hasRightHeldItem() ? 0.18 : 0.62 + wag * 0.22,
          extend: 0.12,
          radial: this.hasRightHeldItem() ? -0.34 : 0.06,
        });
      }
      if (canPoseL) {
        this.applyAnatomicalHandPose('left', {
          twist: 0.52 - wag * 0.18,
          extend: 0.1,
          radial: 0.04,
        });
      }
      return;
    }

    if (slot === 'eat') {
      if (canPoseR) this.applyAnatomicalHandPose('right', { twist: 0.78, extend: 0.18, radial: 0.24 });
      if (canPoseL) this.applyAnatomicalHandPose('left', { twist: -0.22, extend: -0.06, radial: -0.08 });
      return;
    }

    if (slot === 'pickFruit' || slot === 'forage') {
      if (canPoseR) this.applyAnatomicalHandPose('right', { twist: 0.48, extend: 0.24, radial: 0.1 });
      if (canPoseL) this.applyAnatomicalHandPose('left', { twist: 0.35, extend: 0.14, radial: 0.06 });
      return;
    }

    if (slot === 'bowPull') {
      if (canPoseL) this.applyAnatomicalHandPose('left', { twist: 0.04, extend: 0.12, radial: 0.36 });
      if (canPoseR) this.applyAnatomicalHandPose('right', { twist: -0.36, extend: 0.08, radial: 0.1 });
      return;
    }

    // Default natural anatomical hand carriage for any remaining preset
    if (canPoseR) {
      this.applyAnatomicalHandPose(
        'right',
        this.hasRightHeldItem()
          ? { twist: 0.18, extend: 0.06, radial: -0.36 }
          : { twist: -0.14, extend: -0.05, radial: -0.08 }
      );
    }
    if (canPoseL) {
      this.applyAnatomicalHandPose(
        'left',
        this.hasLeftHeldItem()
          ? { twist: 0.18, extend: 0.06, radial: -0.34 }
          : { twist: -0.14, extend: -0.05, radial: -0.08 }
      );
    }
  }

  private updateEyelidBlinks(dt: number) {
    const blinkDuration = 0.17;
    let blinkT = 0;

    if (this.blinkActiveElapsed >= 0) {
      this.blinkActiveElapsed += dt;
      if (this.blinkActiveElapsed >= blinkDuration) {
        this.blinkActiveElapsed = -1;
        this.blinkTimer = 2.4 + Math.random() * 3.1;
        blinkT = 0;
      } else {
        const u = this.blinkActiveElapsed / blinkDuration;
        if (u < 0.38) {
          const k = u / 0.38;
          blinkT = k * k;
        } else if (u < 0.52) {
          blinkT = 1;
        } else {
          const k = 1 - (u - 0.52) / 0.48;
          blinkT = k * (2 - k);
        }
      }
    } else {
      this.blinkTimer -= dt;
      if (this.blinkTimer <= 0) {
        this.blinkActiveElapsed = 0;
      }
    }
    this.currentBlinkT = blinkT;

    if (this.voiceOverride !== null) {
      const autoOn = this.voiceOverride.autoBlink !== false;
      const pulse = THREE.MathUtils.clamp(this.voiceOverride.blinkPulse ?? 0, 0, 1);
      const effectiveBlink = Math.max(autoOn ? blinkT : 0, pulse);
      const baseOpen = THREE.MathUtils.clamp(this.voiceOverride.face.eyeOpen, 0, 1.5);
      const open = baseOpen > 0.25 ? baseOpen * (1 - effectiveBlink * 0.96) : baseOpen;
      for (let i = 0; i < this.eyelids.length; i++) {
        const lid = this.eyelids[i];
        const frac =
          open <= 1
            ? THREE.MathUtils.lerp(1, lid.restClosedFrac, open)
            : THREE.MathUtils.lerp(lid.restClosedFrac, 0, Math.min(1, (open - 1) * 2));
        lid.node.rotation.x = THREE.MathUtils.lerp(lid.minOpenRad, lid.maxCloseRad, frac);
      }
      return;
    }

    for (let i = 0; i < this.eyelids.length; i++) {
      const lid = this.eyelids[i];
      const frac = THREE.MathUtils.lerp(lid.restClosedFrac, 1, blinkT);
      lid.node.rotation.x = THREE.MathUtils.lerp(lid.minOpenRad, lid.maxCloseRad, frac);
    }

    // Also drive natural Eye_Blink_L/R morph targets & mapped eyelid bones on external GLBs
    const skipExternalBlink =
      this.testOverride?.kind === 'role' ||
      this.testOverride?.kind === 'manualBone' ||
      this.testOverride?.kind === 'poseSnapshot';
    if (!skipExternalBlink) {
      applyAutoBlinkToExternalFace(this.charRoot, blinkT, this.settings.boneMap);
    }
  }

  public getBoneCount(): number {
    return this.allBones.size;
  }

  public getAllBoneNames(): string[] {
    return Array.from(this.allBones.keys());
  }

  private measureBindArmAngleFromDownDeg(): number {
    this.charRoot.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(this.charRoot.matrixWorld).invert();
    const down = new THREE.Vector3(0, -1, 0);
    const pUp = new THREE.Vector3();
    const pLo = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const angles: number[] = [];

    const pairs: [RigBoneRole, RigBoneRole][] = [
      ['leftUpperArm', 'leftLowerArm'],
      ['rightUpperArm', 'rightLowerArm'],
    ];
    for (const [upRole, loRole] of pairs) {
      const upName = this.settings.boneMap[upRole];
      const loName = this.settings.boneMap[loRole];
      const upCap = upName ? this.allBones.get(upName) : this.resolvePresetBoneTarget(upRole);
      const loCap = loName ? this.allBones.get(loName) : this.resolvePresetBoneTarget(loRole);
      if (!upCap || !loCap) continue;
      upCap.node.getWorldPosition(pUp).applyMatrix4(rootInv);
      loCap.node.getWorldPosition(pLo).applyMatrix4(rootInv);
      dir.subVectors(pLo, pUp);
      if (dir.lengthSq() > 0.0001) {
        dir.normalize();
        const deg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(dir.dot(down), -1, 1)));
        if (Number.isFinite(deg)) angles.push(deg);
      }
    }
    if (angles.length > 0) {
      return angles.reduce((a, b) => a + b, 0) / angles.length;
    }
    return this.settings.armRelaxAngle > 2 ? Math.min(90, this.settings.armRelaxAngle + 8) : 0;
  }

  public setCustomAnimations(
    presets: CustomMotionPreset[] | undefined,
    defaults: Partial<Record<CustomClipSlot, string>> | undefined
  ) {
    this.customAnimations = presets ? [...presets] : [];
    this.defaultSlotPresets = defaults ? { ...defaults } : {};
  }

  public hasExplicitDefaultForSlot(slot: CustomClipSlot): boolean {
    const presetId = this.defaultSlotPresets[slot];
    if (!presetId) return false;
    const found = this.customAnimations.find((p) => p.id === presetId);
    if (!found || found.keyframes.length === 0) return false;
    const isUneditedBuiltinDrink =
      slot === 'drink' &&
      found.id === 'sb_skill_drink' &&
      found.sourceType !== 'custom';
    return !isUneditedBuiltinDrink;
  }

  public getDefaultPresetForSlot(slot: CustomClipSlot): CustomMotionPreset | null {
    const presetId = this.defaultSlotPresets[slot];
    if (presetId) {
      const found = this.customAnimations.find((p) => p.id === presetId);
      if (found && found.keyframes.length > 0) {
        // Keep unedited built-in 'drink' routed to the dynamic phased backpack drink state machine
        const isUneditedBuiltinDrink =
          slot === 'drink' &&
          found.id === 'sb_skill_drink' &&
          found.sourceType !== 'custom';
        if (!isUneditedBuiltinDrink) return found;
      }
    }
    const directSlotMatch = this.customAnimations.find((p) => p.slot === slot && p.keyframes.length > 0);
    if (directSlotMatch && AUTO_ASSIGN_DEFAULT_SLOTS.has(slot)) {
      return directSlotMatch;
    }
    if (AUTO_ASSIGN_DEFAULT_SLOTS.has(slot)) {
      let cached = this.fallbackSlotPresets.get(slot);
      if (!cached) {
        cached = buildStandardMotionPresetTemplate(slot, this.settings.boneMap, {
          rigArchetype: 'humanoid',
          actorCategory: 'hero',
        });
        this.fallbackSlotPresets.set(slot, cached);
      }
      return cached;
    }
    return null;
  }

  public getPreviewTimeNorm(): number {
    return this.previewTimeNorm;
  }

  public getBoneNode(name: string | undefined): THREE.Object3D | null {
    if (!name) return null;
    return this.allBones.get(name)?.node ?? null;
  }

  public getRoleBoneNode(role: RigBoneRole): THREE.Object3D | null {
    return this.getBoneNode(this.settings.boneMap[role]);
  }

  public getProceduralFaceRig(): ProceduralFaceRigController {
    return this.proceduralFaceRig;
  }

  public estimateProceduralFaceRigDefaults(): ProceduralFaceRigSettings {
    return estimateDefaultProceduralFaceRig(this.modelRoot, this.charRoot, this.settings.boneMap);
  }

  public fitProceduralFaceEyesFromWorldPicks(
    input: GuidedEyeSocketPickInput
  ): ProceduralFaceRigSettings {
    return fitEyeAnchorsFromSocketPicks(
      this.modelRoot,
      this.charRoot,
      this.settings.boneMap,
      input
    );
  }

  public fitProceduralFaceMouthFromWorldPicks(
    input: GuidedMouthArchPickInput
  ): ProceduralFaceRigSettings {
    return fitMouthAndTeethFromArchPicks(
      this.modelRoot,
      this.charRoot,
      this.settings.boneMap,
      input
    );
  }

  public setFaceCameraWorldPosition(pos: THREE.Vector3) {
    this.proceduralFaceRig.setCameraWorldPosition(pos);
  }

  public setFaceGazeTargetWorld(pos: THREE.Vector3 | null) {
    this.proceduralFaceRig.setGazeTargetWorld(pos);
  }

  public setFaceTestPose(pose: FaceRigTestPose | null) {
    this.proceduralFaceRig.setTestPose(pose);
  }

  private refreshFacialTargets(skipReset = false) {
    if (!skipReset) {
      this.resetToRestPose();
    }
    this.proceduralFaceRig.applySettings(this.settings.proceduralFaceRig, this.settings.boneMap);
    this.mouthTargets = collectMouthAnimTargets(
      this.modelRoot,
      this.charRoot,
      this.settings.boneMap,
      this.proceduralFaceRig.isEnabled() ? { mode: 'off' } : this.settings.meshJawRig
    );
    invalidateFacePartsCache(this.charRoot);
  }

  public updateSettings(next: CustomRigSettings) {
    const prevHasHandCal = Boolean(
      this.settings.handRigCalibration?.left || this.settings.handRigCalibration?.right
    );
    const prevHandCalSig = JSON.stringify(this.settings.handRigCalibration ?? null);
    const nextHandCalSig = JSON.stringify(next.handRigCalibration ?? null);
    const handCalChanged = prevHandCalSig !== nextHandCalSig;
    this.settings = {
      ...next,
      boneMap: { ...next.boneMap },
      invertedRoles: next.invertedRoles ? { ...next.invertedRoles } : undefined,
      meshJawRig: next.meshJawRig ? { ...next.meshJawRig } : undefined,
      proceduralFaceRig: cloneProceduralFaceRigSettings(next.proceduralFaceRig),
      handGesturePresets: cloneHandGesturePresets(next.handGesturePresets),
      handRigCalibration: cloneHandRigCalibration(next.handRigCalibration),
      visemeLibrary: next.visemeLibrary,
      visemeMouthIntensity: next.visemeMouthIntensity,
      voiceMoodPresets: next.voiceMoodPresets,
    };
    if (typeof next.defaultHandGrip === 'number' && Number.isFinite(next.defaultHandGrip)) {
      this.baseHandGrip = THREE.MathUtils.clamp(next.defaultHandGrip, 0, 1);
    }
    this.fallbackSlotPresets.clear();
    // Always return to neutral rest pose before measuring foot anchors and hand bases
    // so live edits while animating (e.g. during jump/walk or Spring Bones tuning)
    // never capture raised/tucked limbs as the permanent rest floor reference.
    this.resetToRestPose();
    const faceWillRebuild = this.proceduralFaceRig.willRebuildMeshes(
      this.settings.proceduralFaceRig,
      this.settings.boneMap
    );
    if (faceWillRebuild && prevHasHandCal) {
      applyHandRigCalibration(this.modelRoot, this.settings.boneMap, undefined);
    }
    const prevFaceVer = this.proceduralFaceRig.getMeshRebuildVersion();
    this.refreshFacialTargets(true);
    const faceRebuilt = this.proceduralFaceRig.getMeshRebuildVersion() !== prevFaceVer;
    if (faceRebuilt) {
      invalidateHandBindSnapshot(this.modelRoot);
    }
    if (faceRebuilt || handCalChanged) {
      this.applyAndRecaptureHandCalibration();
    }
    this.charRoot.updateWorldMatrix(true, true);
    this.captureFootAnchors();
    this.handBases = {
      left: this.captureHandBasis('left'),
      right: this.captureHandBasis('right'),
    };
  }

  public applyAndRecaptureHandCalibration() {
    applyHandRigCalibration(
      this.modelRoot,
      this.settings.boneMap,
      this.settings.handRigCalibration
    );
    this.charRoot.updateMatrixWorld(true);
    const rootWorldMatInv = new THREE.Matrix4().copy(this.charRoot.matrixWorld).invert();
    const rootWorldQuat = new THREE.Quaternion();
    const rootWorldQuatInv = new THREE.Quaternion();
    this.charRoot.getWorldQuaternion(rootWorldQuat);
    rootWorldQuatInv.copy(rootWorldQuat).invert();
    const wp = new THREE.Vector3();
    const pq = new THREE.Quaternion();
    this.allBones.forEach((cap) => {
      cap.restPos.copy(cap.node.position);
      cap.restQuat.copy(cap.node.quaternion);
      cap.restQuatInv.copy(cap.node.quaternion).invert();
      if (cap.node.parent) {
        cap.node.parent.getWorldQuaternion(pq);
        pq.premultiply(rootWorldQuatInv);
      } else {
        pq.identity();
      }
      cap.parentCharQuat.copy(pq);
      cap.parentCharQuatInv.copy(pq).invert();
      cap.node.getWorldPosition(wp);
      wp.applyMatrix4(rootWorldMatInv);
      cap.charPosX = wp.x;
      cap.charRestY = wp.y;
      cap.charRestPos.copy(wp);
      cap.hasSmoothQuat = false;
    });
    this.skeletalHands = {
      left: this.collectSkeletalHandSide('left', this.modelRoot),
      right: this.collectSkeletalHandSide('right', this.modelRoot),
    };
    this.handBases = {
      left: this.captureHandBasis('left'),
      right: this.captureHandBasis('right'),
    };
  }

  private captureFootAnchors() {
    this.footAnchors.length = 0;
    if (this.allBones.size === 0) return;
    this.charRoot.updateWorldMatrix(true, true);
    _matRootInv.copy(this.charRoot.matrixWorld).invert();

    const candidateNames = new Set<string>();
    const footL = this.settings.boneMap.leftFoot;
    const footR = this.settings.boneMap.rightFoot;
    const lowerLegL = this.settings.boneMap.leftLowerLeg;
    const lowerLegR = this.settings.boneMap.rightLowerLeg;
    const upperLegL = this.settings.boneMap.leftUpperLeg;
    const upperLegR = this.settings.boneMap.rightUpperLeg;
    if (footL) candidateNames.add(footL);
    else if (lowerLegL) candidateNames.add(lowerLegL);
    else if (upperLegL) candidateNames.add(upperLegL);
    if (footR) candidateNames.add(footR);
    else if (lowerLegR) candidateNames.add(lowerLegR);
    else if (upperLegR) candidateNames.add(upperLegR);

    if (candidateNames.size === 0) {
      this.allBones.forEach((_cap, name) => {
        if (/^(left|right)?(lower|upper)?leg$|^leg_\d+_[lr]_(lower|foot|hip)$/i.test(name) || /foot|ankle|toe|paw/i.test(name)) {
          candidateNames.add(name);
        }
      });
    }

    const pickDeepestFootNode = (startNode: THREE.Object3D): THREE.Object3D => {
      let bestNode = startNode;
      let bestCharY = Infinity;
      const wp = new THREE.Vector3();
      startNode.traverse((child) => {
        if (child === startNode || /foot|toe|ankle|ball|paw/i.test(child.name)) {
          if ((child as THREE.Bone).isBone || child === startNode) {
            child.getWorldPosition(wp).applyMatrix4(_matRootInv);
            if (wp.y < bestCharY - 0.005 || (Math.abs(wp.y - bestCharY) <= 0.005 && /toe|foot|paw/i.test(child.name))) {
              bestCharY = wp.y;
              bestNode = child;
            }
          }
        }
      });
      return bestNode;
    };

    const usedNodes = new Set<THREE.Object3D>();
    const nodeMatInv = new THREE.Matrix4();
    const corner = new THREE.Vector3();
    for (const cName of candidateNames) {
      const cap = this.allBones.get(cName);
      if (!cap) continue;
      const anchorNode = pickDeepestFootNode(cap.node);
      if (usedNodes.has(anchorNode)) continue;
      usedNodes.add(anchorNode);

      const localAnchor = new THREE.Vector3(0, 0, 0);
      // For non-skinned procedural legs (boots/shoes attached directly to leg group), find lowest mesh point in node space
      let hasChildSkinned = false;
      anchorNode.traverse((obj) => {
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh) hasChildSkinned = true;
      });
      if (!hasChildSkinned) {
        const box = new THREE.Box3();
        let foundMesh = false;
        anchorNode.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh || !m.visible || /shadow/i.test(m.name)) return;
          box.expandByObject(m);
          foundMesh = true;
        });
        if (foundMesh && !box.isEmpty()) {
          nodeMatInv.copy(anchorNode.matrixWorld).invert();
          const cx = (box.min.x + box.max.x) * 0.5;
          const cz = (box.min.z + box.max.z) * 0.5;
          corner.set(cx, box.min.y, cz).applyMatrix4(nodeMatInv);
          localAnchor.copy(corner);
        }
      }

      const restPosChar = localAnchor.clone().applyMatrix4(anchorNode.matrixWorld).applyMatrix4(_matRootInv);
      this.footAnchors.push({
        node: anchorNode,
        localAnchor,
        restCharY: restPosChar.y,
      });
    }
  }

  private pinFeetToGround() {
    if (this.footAnchors.length === 0) return;
    const hipsName =
      this.settings.boneMap.hips ??
      this.resolvePresetBoneTarget('hips')?.node.name;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (!hipsCap) return;

    this.charRoot.updateWorldMatrix(true, true);
    _matRootInv.copy(this.charRoot.matrixWorld).invert();

    let maxNeededShift = -Infinity;
    for (let i = 0; i < this.footAnchors.length; i++) {
      const anchor = this.footAnchors[i];
      _footProbe.copy(anchor.localAnchor).applyMatrix4(anchor.node.matrixWorld).applyMatrix4(_matRootInv);
      const neededShift = anchor.restCharY - _footProbe.y;
      if (neededShift > maxNeededShift) {
        maxNeededShift = neededShift;
      }
    }
    if (!Number.isFinite(maxNeededShift) || Math.abs(maxNeededShift) < 0.0002) return;

    const clampedShift = THREE.MathUtils.clamp(maxNeededShift, -0.45, 0.45);
    this.addHipsCharOffset(hipsCap, 0, clampedShift, 0);
  }

  private preventFootPenetration() {
    if (this.footAnchors.length === 0) return;
    const hipsName =
      this.settings.boneMap.hips ??
      this.resolvePresetBoneTarget('hips')?.node.name;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (!hipsCap) return;

    this.charRoot.updateWorldMatrix(true, true);
    _matRootInv.copy(this.charRoot.matrixWorld).invert();

    let maxNeededLift = 0;
    for (let i = 0; i < this.footAnchors.length; i++) {
      const anchor = this.footAnchors[i];
      _footProbe.copy(anchor.localAnchor).applyMatrix4(anchor.node.matrixWorld).applyMatrix4(_matRootInv);
      const neededLift = anchor.restCharY - _footProbe.y;
      if (neededLift > maxNeededLift) {
        maxNeededLift = neededLift;
      }
    }
    if (maxNeededLift <= 0.0005) return;

    const clampedShift = Math.min(0.42, maxNeededLift);
    this.addHipsCharOffset(hipsCap, 0, clampedShift, 0);
  }

  public recaptureAfterFacingChange() {
    this.resetToRestPose();
    this.charRoot.updateMatrixWorld(true);
    const rootWorldQuat = new THREE.Quaternion();
    const rootWorldQuatInv = new THREE.Quaternion();
    const rootWorldMatInv = new THREE.Matrix4();
    this.charRoot.getWorldQuaternion(rootWorldQuat);
    rootWorldQuatInv.copy(rootWorldQuat).invert();
    rootWorldMatInv.copy(this.charRoot.matrixWorld).invert();

    const wp = new THREE.Vector3();
    const pq = new THREE.Quaternion();
    this.allBones.forEach((cap) => {
      if (cap.node.parent) {
        cap.node.parent.getWorldQuaternion(pq);
        pq.premultiply(rootWorldQuatInv);
      } else {
        pq.identity();
      }
      cap.node.getWorldPosition(wp);
      wp.applyMatrix4(rootWorldMatInv);
      cap.parentCharQuat.copy(pq);
      cap.parentCharQuatInv.copy(pq).invert();
      cap.charPosX = wp.x;
      cap.charRestY = wp.y;
    });
    this.captureFootAnchors();
    this.refreshFacialTargets();
  }

  /**
   * Resets all bones to neutral rest pose, clears pose/hips smoothers, and recaptures
   * clean foot-to-floor anchors so any prior mid-air drift or corrupted anchor height is cured.
   */
  public recaptureGroundAnchors() {
    this.resetToRestPose();
    this.clearPoseSmoothing();
    this.charRoot.updateWorldMatrix(true, true);
    this.captureFootAnchors();
  }

  public hasMappedBones(): boolean {
    return Object.values(this.settings.boneMap).some((name) => Boolean(name && this.allBones.has(name)));
  }

  public setTestOverride(override: RigTestOverride) {
    if (!override && !this.testOverride) return;
    const prev = this.testOverride;
    this.testOverride = override;
    if (override?.kind === 'presetPreview') {
      if (
        prev?.kind !== 'presetPreview' ||
        prev.preset.id !== override.preset.id ||
        !override.playing
      ) {
        this.previewTimeNorm = THREE.MathUtils.clamp(override.timeNorm, 0, 1);
        this.previewHoldElapsed = 0;
      }
    }
    if (!override) {
      this.previewHoldElapsed = 0;
      this.resetToRestPose();
    }
  }

  public getTestLabel(): string | null {
    const override = this.testOverride;
    if (!override) return null;
    if (override.kind === 'role') {
      const meta = RIG_BONE_ROLES.find((r) => r.role === override.role);
      return meta ? `Testing ${meta.label}` : null;
    }
    if (override.kind === 'manualBone') {
      return `Posing ${override.boneName}`;
    }
    if (override.kind === 'poseSnapshot') {
      return 'Motion Editor · Posing Keyframe';
    }
    if (override.kind === 'presetPreview') {
      return `Motion Editor · ${override.preset.name}`;
    }
    if (override.kind === 'logicChainPreview') {
      const step = override.steps[override.activeIndex];
      return `Logic Chain · ${step?.label ?? 'Sequence'}`;
    }
    // limbCycle
    const phase = Math.floor(this.elapsed / 1.4) % 5;
    const labels = [
      'Testing Head (nod & turn)',
      'Testing Left Arm',
      'Testing Right Arm',
      'Testing Left Leg',
      'Testing Right Leg',
    ];
    return labels[phase];
  }

  public resetToRestPose() {
    this.allBones.forEach((b) => {
      b.node.quaternion.copy(b.restQuat);
      b.node.position.copy(b.restPos);
      b.hasPostClipQuat = false;
    });
    applySculptedHandGripPose(this.sculptedHands, this.baseHandGrip, this.baseHandGrip);
  }

  /**
   * Captures current live bone quaternions & hips height into the smoother and arms a
   * smooth time-based crossfade so driver switches (clip <-> procedural <-> custom) never snap.
   */
  public syncSmoothFromLivePose(fadeSec = 0.24) {
    const safeFade = THREE.MathUtils.clamp(fadeSec, 0.06, 0.65);
    this.allBones.forEach((b) => {
      b.smoothQuat.copy(b.node.quaternion);
      b.hasSmoothQuat = true;
    });
    const hipsName = this.settings.boneMap.hips ?? this.resolvePresetBoneTarget('hips')?.node.name;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (hipsCap) {
      this.smoothHipsPos.copy(hipsCap.node.position);
      this.hasSmoothHipsPos = true;
    }
    this.beginPoseTransition(safeFade);
    this.lastMotionDriverKey = '__clip__';
    this.lastMotionBlendOutSec = safeFade;
    this.hasLivePoseForTransition = true;
  }

  public enforceFootPlanting() {
    this.pinFeetToGround();
  }

  public applySubtleBreathing(timeSec: number, intensity = 1) {
    if (this.allBones.size === 0 || intensity <= 0.01) return;
    const clamped = THREE.MathUtils.clamp(intensity, 0, 1.5);
    const waveA = Math.sin(timeSec * 1.85);
    const waveB = Math.sin(timeSec * 1.85 - 0.55);
    const sway = Math.sin(timeSec * 0.72);
    this.breathSpineAngles[0] = waveA * 0.85 * clamped;
    this.breathSpineAngles[1] = 0;
    this.breathSpineAngles[2] = sway * 0.35 * clamped;
    this.breathChestAngles[0] = waveB * 1.35 * clamped;
    this.breathChestAngles[1] = 0;
    this.breathChestAngles[2] = -sway * 0.22 * clamped;
    this.breathHeadAngles[0] = -waveB * 0.6 * clamped;
    this.breathHeadAngles[1] = sway * 0.55 * clamped;
    this.breathHeadAngles[2] = 0;

    const spineName = this.settings.boneMap.spine ?? 'spine';
    const chestName = this.settings.boneMap.chest ?? 'chest';
    const headName = this.settings.boneMap.head ?? 'head';
    this.applyCharSpaceAdditiveBoneAngles(spineName, this.breathSpineAngles);
    this.applyCharSpaceAdditiveBoneAngles(chestName, this.breathChestAngles);
    this.applyCharSpaceAdditiveBoneAngles(headName, this.breathHeadAngles);
  }

  private collectMaskedBoneNodes(mask: StoryAnimLayerMask, outSet: Set<THREE.Object3D>) {
    outSet.clear();
    if (mask === 'fullBody') {
      this.allBones.forEach((b) => outSet.add(b.node));
      return;
    }
    const addRole = (role: RigBoneRole) => {
      const cap = this.resolvePresetBoneTarget(role);
      if (cap) outSet.add(cap.node);
    };
    const addSkeletalHand = (side: 'left' | 'right') => {
      const hand = this.skeletalHands[side];
      if (!hand) return;
      (['thumb', 'index', 'middle', 'ring', 'pinky'] as const).forEach((finger) => {
        const segs = hand[finger];
        for (let i = 0; i < segs.length; i++) {
          outSet.add(segs[i].capture.node);
        }
      });
    };

    if (mask === 'legsOnly') {
      addRole('hips');
      addRole('leftUpperLeg');
      addRole('leftLowerLeg');
      addRole('leftFoot');
      addRole('rightUpperLeg');
      addRole('rightLowerLeg');
      addRole('rightFoot');
      return;
    }
    if (mask === 'headFace') {
      addRole('neck');
      addRole('head');
      addRole('jaw');
      addRole('leftEye');
      addRole('rightEye');
      addRole('leftUpperEyelid');
      addRole('rightUpperEyelid');
      addRole('leftLowerEyelid');
      addRole('rightLowerEyelid');
      addRole('leftBrow');
      addRole('rightBrow');
      addRole('upperTeeth');
      addRole('lowerTeeth');
      addRole('tongue');
      return;
    }
    if (mask === 'upperBody') {
      addRole('spine');
      addRole('chest');
      addRole('neck');
      addRole('head');
    }
    // upperBody & armsOnly both include shoulders, arms, hands, and skeletal fingers
    addRole('leftShoulder');
    addRole('leftUpperArm');
    addRole('leftLowerArm');
    addRole('leftHand');
    addRole('rightShoulder');
    addRole('rightUpperArm');
    addRole('rightLowerArm');
    addRole('rightHand');
    addSkeletalHand('left');
    addSkeletalHand('right');
  }

  private mirrorPoseAcrossX() {
    const mirrorPairs: [RigBoneRole, RigBoneRole][] = [
      ['leftShoulder', 'rightShoulder'],
      ['leftUpperArm', 'rightUpperArm'],
      ['leftLowerArm', 'rightLowerArm'],
      ['leftHand', 'rightHand'],
      ['leftUpperLeg', 'rightUpperLeg'],
      ['leftLowerLeg', 'rightLowerLeg'],
      ['leftFoot', 'rightFoot'],
    ];
    const centerRoles: RigBoneRole[] = ['hips', 'spine', 'chest', 'neck', 'head'];

    const readCharDelta = (cap: CapturedBone, out: THREE.Quaternion) => {
      _qStep.copy(cap.restQuat).invert();
      _qPoseA.copy(cap.node.quaternion).multiply(_qStep);
      out.copy(cap.parentCharQuat).multiply(_qPoseA).multiply(cap.parentCharQuatInv);
    };
    const writeCharDelta = (cap: CapturedBone, qChar: THREE.Quaternion) => {
      _qPoseB.copy(cap.parentCharQuatInv).multiply(qChar).multiply(cap.parentCharQuat);
      cap.node.quaternion.copy(_qPoseB).multiply(cap.restQuat);
    };

    for (let i = 0; i < centerRoles.length; i++) {
      const cap = this.resolvePresetBoneTarget(centerRoles[i]);
      if (!cap) continue;
      readCharDelta(cap, _qDeltaChar);
      _qDeltaChar.set(_qDeltaChar.x, -_qDeltaChar.y, -_qDeltaChar.z, _qDeltaChar.w);
      writeCharDelta(cap, _qDeltaChar);
    }

    for (let i = 0; i < mirrorPairs.length; i++) {
      const capL = this.resolvePresetBoneTarget(mirrorPairs[i][0]);
      const capR = this.resolvePresetBoneTarget(mirrorPairs[i][1]);
      if (!capL && !capR) continue;
      if (capL && capR) {
        readCharDelta(capL, _qSavedArmA);
        readCharDelta(capR, _qSavedArmB);
        _qSavedArmA.set(_qSavedArmA.x, -_qSavedArmA.y, -_qSavedArmA.z, _qSavedArmA.w);
        _qSavedArmB.set(_qSavedArmB.x, -_qSavedArmB.y, -_qSavedArmB.z, _qSavedArmB.w);
        writeCharDelta(capR, _qSavedArmA);
        writeCharDelta(capL, _qSavedArmB);
      } else {
        const single = capL ?? capR;
        if (single) {
          readCharDelta(single, _qDeltaChar);
          _qDeltaChar.set(_qDeltaChar.x, -_qDeltaChar.y, -_qDeltaChar.z, _qDeltaChar.w);
          writeCharDelta(single, _qDeltaChar);
        }
      }
    }
  }

  public setWalkGaitOverride(gait: StoryWalkGaitSettings | null) {
    this.activeWalkGaitOverride = gait ? { ...gait } : null;
  }

  public getRigSettings(): CustomRigSettings {
    return this.settings;
  }

  /**
   * Measures this rig's true hip-to-sole leg length in meters (character local units)
   * so Story Studio auto-travel matches stride length with zero foot skating or floating.
   */
  public getMeasuredLegLengthMeters(): number {
    const lLegCap = this.settings.boneMap.leftUpperLeg
      ? this.allBones.get(this.settings.boneMap.leftUpperLeg)
      : undefined;
    const rLegCap = this.settings.boneMap.rightUpperLeg
      ? this.allBones.get(this.settings.boneMap.rightUpperLeg)
      : undefined;
    const minFootY =
      this.footAnchors.length > 0
        ? Math.min(...this.footAnchors.map((a) => a.restCharY))
        : 0;
    let sum = 0;
    let count = 0;
    if (lLegCap) {
      sum += Math.max(0.18, lLegCap.charRestY - minFootY);
      count++;
    }
    if (rLegCap) {
      sum += Math.max(0.18, rLegCap.charRestY - minFootY);
      count++;
    }
    if (count > 0) {
      return THREE.MathUtils.clamp(sum / count, 0.22, 1.85);
    }
    return THREE.MathUtils.clamp(this.getHipsHeightRef() * 0.92, 0.25, 1.65);
  }

  private evaluateSlotRawAtLocalTime(
    slot: CustomClipSlot,
    timeSec: number,
    speed: number,
    holdPose: boolean,
    mirror: boolean,
    timeAlreadyScaled = false,
    walkGaitOverride?: StoryWalkGaitSettings | null,
    loopOverride?: boolean,
    presetIdOverride?: string | null
  ) {
    const prevElapsed = this.elapsed;
    const prevSlotElapsed = this.slotElapsed;
    const prevAttackElapsed = this.attackElapsed;
    const prevLocoPhase = this.locoPhase;
    const prevRunBlend = this.runBlend;
    const prevDrinkVis = this.drinkPropVisible;
    const prevDrinkSip = this.drinkSipWeight;
    const prevGaitOverride = this.activeWalkGaitOverride;

    const safeSpeed = Math.max(0.15, speed);
    const effTime = timeAlreadyScaled
      ? Math.max(0, timeSec)
      : Math.max(0, timeSec) * safeSpeed;
    this.elapsed = effTime;
    this.slotElapsed = effTime;
    this.attackElapsed = effTime;
    if (walkGaitOverride !== undefined) {
      this.activeWalkGaitOverride = walkGaitOverride ? { ...walkGaitOverride } : null;
    }

    this.resetToRestPose();
    const isLoco = slot === 'walk' || slot === 'run';
    const customPreset =
      (presetIdOverride
        ? this.customAnimations.find((p) => p.id === presetIdOverride)
        : undefined) ?? this.getDefaultPresetForSlot(slot);
    if (customPreset) {
      const dur = Math.max(0.15, customPreset.duration);
      const rawNorm = effTime / dur;
      const shouldLoop = loopOverride !== undefined ? loopOverride : customPreset.loop;
      const tNorm = holdPose
        ? 1
        : shouldLoop
        ? ((rawNorm % 1) + 1) % 1
        : Math.min(1, Math.max(0, rawNorm));
      this.applyCustomPresetAtTime(customPreset, tNorm);
      if (customPreset.calibration) {
        this.applyMotionImportCalibration(customPreset.calibration);
      }
      if (isLoco && this.activeWalkGaitOverride) {
        this.applyAdditiveWalkGait(this.activeWalkGaitOverride, effTime, slot);
      }
    } else {
      if (isLoco) {
        const rb = slot === 'run' ? 1 : 0;
        this.runBlend = rb;
        const slotTuning = resolveSlotMotionTuning(this.settings, slot);
        const freq = rb > 0.5 ? 7.8 : 4.8;
        this.locoPhase = (effTime * freq * slotTuning.speedMultiplier) % (Math.PI * 200);
        this.evaluateProceduralSlotRaw(slot, effTime, 0, safeSpeed);
      } else {
        this.evaluateProceduralSlotRaw(slot, effTime, 0, safeSpeed);
      }
    }

    if (mirror) {
      this.mirrorPoseAcrossX();
      if (this.activePresetHandPoses) {
        this.activePresetHandPoses = {
          left: this.activePresetHandPoses.right,
          right: this.activePresetHandPoses.left,
        };
      }
    }

    this.elapsed = prevElapsed;
    this.slotElapsed = prevSlotElapsed;
    this.attackElapsed = prevAttackElapsed;
    this.locoPhase = prevLocoPhase;
    this.runBlend = prevRunBlend;
    this.drinkPropVisible = prevDrinkVis;
    this.drinkSipWeight = prevDrinkSip;
    this.activeWalkGaitOverride = prevGaitOverride;
  }

  /**
   * Applies non-destructive import calibration tweaks (up-axis swap, facing yaw, grounding offset,
   * root locks, bob scale, arm clearance, torso/head posture, intensity, and per-joint offsets).
   */
  public applyMotionImportCalibration(cal: MotionImportCalibration | null | undefined) {
    if (!cal) return;

    const intensity = THREE.MathUtils.clamp(cal.intensity ?? 1, 0, 2);
    if (Math.abs(intensity - 1) > 0.005) {
      this.allBones.forEach((b) => {
        this.scaleBoneQuatFromRest(b.restQuat, b.node.quaternion, intensity, _qPoseA);
        b.node.quaternion.copy(_qPoseA);
      });
    }

    const hipsCap = this.resolvePresetBoneTarget('hips');
    if (hipsCap) {
      const upMode = cal.upAxisMode ?? 'yUp';
      if (upMode === 'zUpNeg90') {
        this.applyCharSpaceAdditiveBoneAngles('hips', [-90, 0, 0]);
      } else if (upMode === 'zUpPos90') {
        this.applyCharSpaceAdditiveBoneAngles('hips', [90, 0, 0]);
      } else if (upMode === 'flip180') {
        this.applyCharSpaceAdditiveBoneAngles('hips', [180, 0, 0]);
      }

      const yaw = THREE.MathUtils.clamp(cal.facingYawDeg ?? 0, -180, 180);
      if (Math.abs(yaw) > 0.05) {
        this.applyCharSpaceAdditiveBoneAngles('hips', [0, yaw, 0]);
      }

      if (cal.lockRootXZ) {
        hipsCap.node.position.x = hipsCap.restPos.x;
        hipsCap.node.position.z = hipsCap.restPos.z;
      }

      if (cal.lockRootY) {
        hipsCap.node.position.y = hipsCap.restPos.y;
      } else if (cal.bobScale !== undefined && Math.abs(cal.bobScale - 1) > 0.01) {
        const dy = hipsCap.node.position.y - hipsCap.restPos.y;
        hipsCap.node.position.y = hipsCap.restPos.y + dy * THREE.MathUtils.clamp(cal.bobScale, 0, 2);
      }

      if (cal.groundOffsetY !== undefined && Math.abs(cal.groundOffsetY) > 0.0005) {
        hipsCap.node.position.y += THREE.MathUtils.clamp(cal.groundOffsetY, -1.5, 1.5);
      }

      if (cal.hipRotationWeight !== undefined && cal.hipRotationWeight < 0.999) {
        const hw = THREE.MathUtils.clamp(cal.hipRotationWeight, 0, 1);
        _qPoseA.copy(hipsCap.restQuat).slerp(hipsCap.node.quaternion, hw);
        hipsCap.node.quaternion.copy(_qPoseA);
      }
    }

    const symSpread = THREE.MathUtils.clamp(cal.armSpreadDeg ?? 0, -25, 45);
    const lOut = symSpread + THREE.MathUtils.clamp(cal.leftArmOutDeg ?? 0, -35, 65);
    const rOut = symSpread + THREE.MathUtils.clamp(cal.rightArmOutDeg ?? 0, -35, 65);
    const lFwd = THREE.MathUtils.clamp(cal.leftArmFwdDeg ?? 0, -45, 45);
    const rFwd = THREE.MathUtils.clamp(cal.rightArmFwdDeg ?? 0, -45, 45);
    if (Math.abs(lOut) > 0.05 || Math.abs(lFwd) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('leftUpperArm', [lFwd, 0, -lOut]);
    }
    if (Math.abs(rOut) > 0.05 || Math.abs(rFwd) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('rightUpperArm', [rFwd, 0, rOut]);
    }

    const shoulderSpread = THREE.MathUtils.clamp(cal.shoulderSpreadDeg ?? 0, -25, 35);
    if (Math.abs(shoulderSpread) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('leftShoulder', [0, 0, -shoulderSpread]);
      this.applyCharSpaceAdditiveBoneAngles('rightShoulder', [0, 0, shoulderSpread]);
    }

    const lean = THREE.MathUtils.clamp(cal.torsoLeanDeg ?? 0, -35, 35);
    if (Math.abs(lean) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('spine', [lean * 0.55, 0, 0]);
      this.applyCharSpaceAdditiveBoneAngles('chest', [lean * 0.45, 0, 0]);
    }

    const headTilt = THREE.MathUtils.clamp(cal.headTiltDeg ?? 0, -35, 35);
    if (Math.abs(headTilt) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('head', [headTilt, 0, 0]);
    }

    if (cal.jointOffsets) {
      for (const [role, rot] of Object.entries(cal.jointOffsets)) {
        if (!rot) continue;
        const [rx, ry, rz] = rot;
        if (Math.abs(rx) > 0.05 || Math.abs(ry) > 0.05 || Math.abs(rz) > 0.05) {
          this.applyCharSpaceAdditiveBoneAngles(role, [rx, ry, rz]);
        }
      }
    }

    if (cal.jointPosOffsets) {
      for (const [role, off] of Object.entries(cal.jointPosOffsets)) {
        if (!off) continue;
        const [dx, dy, dz] = off;
        if (Math.abs(dx) < 0.0005 && Math.abs(dy) < 0.0005 && Math.abs(dz) < 0.0005) continue;
        const cap = this.resolvePresetBoneTarget(role);
        if (cap) {
          cap.node.position.x += dx;
          cap.node.position.y += dy;
          cap.node.position.z += dz;
        }
      }
    }

    if (
      (cal.leftWristBendDeg !== undefined && Math.abs(cal.leftWristBendDeg) > 0.05) ||
      (cal.leftWristRotateDeg !== undefined && Math.abs(cal.leftWristRotateDeg) > 0.05)
    ) {
      this.applyAdditiveAnatomicalWristPose(
        'left',
        cal.leftWristBendDeg ?? 0,
        cal.leftWristRotateDeg ?? 0
      );
    }
    if (
      (cal.rightWristBendDeg !== undefined && Math.abs(cal.rightWristBendDeg) > 0.05) ||
      (cal.rightWristRotateDeg !== undefined && Math.abs(cal.rightWristRotateDeg) > 0.05)
    ) {
      this.applyAdditiveAnatomicalWristPose(
        'right',
        cal.rightWristBendDeg ?? 0,
        cal.rightWristRotateDeg ?? 0
      );
    }

    if (cal.handPoses && (cal.handPoses.left || cal.handPoses.right)) {
      this.activePresetHandPoses = {
        left: cal.handPoses.left ? { ...cal.handPoses.left } : this.activePresetHandPoses?.left,
        right: cal.handPoses.right ? { ...cal.handPoses.right } : this.activePresetHandPoses?.right,
      };
    }
  }

  /**
   * Layers expressive Story Mode Walk Gait settings additively on top of any imported
   * Mixamo / ActorCore / custom locomotion clip so users retain full gait control
   * without losing mocap quality.
   * All deltas are zero-centered on DEFAULT_STORY_WALK_GAIT.
   */
  public applyAdditiveWalkGait(
    gait: StoryWalkGaitSettings | null | undefined,
    effTime: number,
    slot: CustomClipSlot
  ) {
    if (!gait) return;

    const bob = THREE.MathUtils.clamp(gait.bob ?? 1.0, 0, 2.0);
    const sway = THREE.MathUtils.clamp(gait.sway ?? 0.45, 0, 2.0);
    const posture = THREE.MathUtils.clamp(gait.posture ?? 0, -1, 1);
    const shouldersBack = THREE.MathUtils.clamp(gait.shouldersBack ?? 0.15, -1, 1);
    const armSwing = THREE.MathUtils.clamp(gait.armSwing ?? 1.0, 0, 1.85);
    const kneeLift = THREE.MathUtils.clamp(gait.kneeLift ?? 1.0, 0.4, 1.7);
    const feetSpreadDeg = THREE.MathUtils.clamp(gait.feetSpreadDeg ?? -2, -16, 16);
    const headTilt = THREE.MathUtils.clamp(gait.headTilt ?? 0, -1, 1);

    const dShoulders = shouldersBack - 0.15;
    const dSway = sway - 0.45;
    const dSpreadDeg = feetSpreadDeg - -2;

    const hipsCap = this.resolvePresetBoneTarget('hips');
    if (hipsCap && Math.abs(bob - 1.0) > 0.01) {
      const dy = hipsCap.node.position.y - hipsCap.restPos.y;
      hipsCap.node.position.y = hipsCap.restPos.y + dy * bob;
    }

    // Posture slump/upright + open chest from shouldersBack
    const leanDeg = posture * 12.6;
    const chestOpenDeg = -dShoulders * 6.9;
    if (Math.abs(leanDeg) > 0.05 || Math.abs(chestOpenDeg) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('spine', [
        leanDeg * 0.58 + chestOpenDeg * 0.35,
        0,
        0,
      ]);
      this.applyCharSpaceAdditiveBoneAngles('chest', [
        leanDeg * 0.42 + chestOpenDeg * 0.65,
        0,
        0,
      ]);
    }

    // Clavicles pulled back (optimistic/proud) or rolled forward (slumped)
    if (Math.abs(dShoulders) > 0.01) {
      this.applyCharSpaceAdditiveBoneAngles('leftShoulder', [
        -dShoulders * 4.0,
        dShoulders * 9.0,
        -dShoulders * 2.8,
      ]);
      this.applyCharSpaceAdditiveBoneAngles('rightShoulder', [
        -dShoulders * 4.0,
        -dShoulders * 9.0,
        dShoulders * 2.8,
      ]);
    }

    // Head mood tilt (positive = chin up/optimistic, negative = chin down/sad)
    const headPitchDeg = -headTilt * 13.75;
    if (Math.abs(headPitchDeg) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('neck', [headPitchDeg * 0.35, 0, 0]);
      this.applyCharSpaceAdditiveBoneAngles('head', [headPitchDeg * 0.65, 0, 0]);
    }

    // Subtle sinusoidal hip & shoulder sway delta synced to walk/run cadence
    if (Math.abs(dSway) > 0.02) {
      const freq = slot === 'run' ? 7.8 : 4.8;
      const swingSin = Math.cos(effTime * freq);
      const hipsRollDeg = swingSin * 2.4 * dSway;
      const shoulderCounterDeg = -swingSin * 2.1 * dSway;
      this.applyCharSpaceAdditiveBoneAngles('hips', [0, 0, hipsRollDeg]);
      this.applyCharSpaceAdditiveBoneAngles('spine', [0, 0, shoulderCounterDeg * 0.5]);
      this.applyCharSpaceAdditiveBoneAngles('chest', [0, 0, shoulderCounterDeg * 0.7]);
    }

    // Scale arm swing deviation around rest pose softly
    if (Math.abs(armSwing - 1.0) > 0.02) {
      for (const armRole of ['leftUpperArm', 'rightUpperArm'] as const) {
        const cap = this.resolvePresetBoneTarget(armRole);
        if (!cap) continue;
        this.scaleBoneQuatFromRest(cap.restQuat, cap.node.quaternion, armSwing, _qPoseA);
        cap.node.quaternion.copy(_qPoseA);
      }
    }

    // Scale knee flexion around rest pose softly for higher step / flatter shuffle
    if (Math.abs(kneeLift - 1.0) > 0.02) {
      for (const kneeRole of ['leftLowerLeg', 'rightLowerLeg'] as const) {
        const cap = this.resolvePresetBoneTarget(kneeRole);
        if (!cap) continue;
        this.scaleBoneQuatFromRest(cap.restQuat, cap.node.quaternion, kneeLift, _qPoseA);
        cap.node.quaternion.copy(_qPoseA);
      }
    }

    // Foot track spread offset respecting rig bone polarity
    if (Math.abs(dSpreadDeg) > 0.1) {
      const lLegCap = this.settings.boneMap.leftUpperLeg
        ? this.allBones.get(this.settings.boneMap.leftUpperLeg)
        : undefined;
      const rLegCap = this.settings.boneMap.rightUpperLeg
        ? this.allBones.get(this.settings.boneMap.rightUpperLeg)
        : undefined;
      const lSign = lLegCap && Math.abs(lLegCap.charPosX) > 0.01 ? Math.sign(lLegCap.charPosX) : 1;
      const rSign = rLegCap && Math.abs(rLegCap.charPosX) > 0.01 ? Math.sign(rLegCap.charPosX) : -1;
      this.applyCharSpaceAdditiveBoneAngles('leftUpperLeg', [0, 0, lSign * dSpreadDeg]);
      this.applyCharSpaceAdditiveBoneAngles('rightUpperLeg', [0, 0, rSign * dSpreadDeg]);
    }
  }

  /**
   * Evaluates any motion preset directly on this character with live calibration overrides
   * for non-destructive Asset Browser preview before committing to the timeline.
   */
  public evaluatePresetPreviewAtTime(
    preset: CustomMotionPreset,
    timeNorm: number,
    calibration?: MotionImportCalibration | null,
    mirrorOverride?: boolean
  ) {
    if (this.allBones.size === 0) return;
    const effCal = calibration ?? preset.calibration ?? null;
    const trimStart = THREE.MathUtils.clamp(effCal?.trimStartNorm ?? 0, 0, 0.94);
    const trimEnd = THREE.MathUtils.clamp(effCal?.trimEndNorm ?? 1, trimStart + 0.04, 1);
    const clampedNorm = THREE.MathUtils.lerp(trimStart, trimEnd, THREE.MathUtils.clamp(timeNorm, 0, 1));

    this.resetToRestPose();
    this.applyCustomPresetAtTime(preset, clampedNorm);
    if (effCal) {
      this.applyMotionImportCalibration(effCal);
    }
    if (mirrorOverride ?? effCal?.mirror) {
      this.mirrorPoseAcrossX();
      if (this.activePresetHandPoses) {
        this.activePresetHandPoses = {
          left: this.activePresetHandPoses.right,
          right: this.activePresetHandPoses.left,
        };
      }
    }
    this.updateSculptedHandGrips(0, preset.slot);
    this.allBones.forEach((b) => {
      b.smoothQuat.copy(b.node.quaternion);
      b.hasSmoothQuat = true;
    });
  }

  /**
   * Samples 9 frames across the motion clip and returns the exact groundOffsetY (meters)
   * needed so the lowest foot bone rests flush on the character's floor plane.
   */
  public computeAutoGroundOffsetY(
    preset: CustomMotionPreset,
    calibration?: MotionImportCalibration | null
  ): number {
    const leftFoot = this.resolvePresetBoneTarget('leftFoot');
    const rightFoot = this.resolvePresetBoneTarget('rightFoot');
    const hipsCap = this.resolvePresetBoneTarget('hips');
    if (!hipsCap || (!leftFoot && !rightFoot)) return calibration?.groundOffsetY ?? 0;

    // Measure rest foot height relative to charRoot as baseline floor contact height
    const rootWorldPos = new THREE.Vector3();
    const boneWorldPos = new THREE.Vector3();
    this.resetToRestPose();
    this.charRoot.updateWorldMatrix(true, true);
    this.charRoot.getWorldPosition(rootWorldPos);
    let restMinFootY = Infinity;
    if (leftFoot) {
      leftFoot.node.getWorldPosition(boneWorldPos);
      restMinFootY = Math.min(restMinFootY, boneWorldPos.y - rootWorldPos.y);
    }
    if (rightFoot) {
      rightFoot.node.getWorldPosition(boneWorldPos);
      restMinFootY = Math.min(restMinFootY, boneWorldPos.y - rootWorldPos.y);
    }
    if (!Number.isFinite(restMinFootY)) return 0;

    // Strip existing groundOffsetY when sampling so repeatedly clicking Auto-Ground stays stable
    const baseCal: MotionImportCalibration = {
      ...(calibration ?? preset.calibration ?? {}),
      groundOffsetY: 0,
    };

    let clipMinFootY = Infinity;
    const samples = 9;
    for (let i = 0; i < samples; i++) {
      const t = i / (samples - 1);
      this.evaluatePresetPreviewAtTime(preset, t, baseCal);
      this.charRoot.updateWorldMatrix(true, true);
      if (leftFoot) {
        leftFoot.node.getWorldPosition(boneWorldPos);
        clipMinFootY = Math.min(clipMinFootY, boneWorldPos.y - rootWorldPos.y);
      }
      if (rightFoot) {
        rightFoot.node.getWorldPosition(boneWorldPos);
        clipMinFootY = Math.min(clipMinFootY, boneWorldPos.y - rootWorldPos.y);
      }
    }
    if (!Number.isFinite(clipMinFootY)) return 0;
    const delta = restMinFootY - clipMinFootY;
    return Number(THREE.MathUtils.clamp(delta, -1.5, 1.5).toFixed(3));
  }

  private resolveMixTotalDurationSec(mixConfig: MotionMixConfig): number {
    const durA = Math.max(
      0.2,
      (mixConfig.slotA.preset.duration || 1) / Math.max(0.1, mixConfig.slotA.speed || 1)
    );
    const durB = mixConfig.slotB
      ? Math.max(
          0.2,
          (mixConfig.slotB.preset.duration || 1) / Math.max(0.1, mixConfig.slotB.speed || 1)
        )
      : durA;
    switch (mixConfig.durationMode) {
      case 'slotB':
        return durB;
      case 'longest':
        return Math.max(durA, durB);
      case 'shortest':
        return Math.min(durA, durB);
      default:
        return durA;
    }
  }

  private buildMixPartAndRoleMaps(
    outPartMap: Map<THREE.Object3D, MotionMixPartId>,
    outRoleMap?: Map<string, RigBoneRole>
  ) {
    outPartMap.clear();
    outRoleMap?.clear();
    const bindRole = (role: RigBoneRole, part: MotionMixPartId) => {
      const cap = this.resolvePresetBoneTarget(role);
      if (cap) {
        outPartMap.set(cap.node, part);
        outRoleMap?.set(cap.node.name, role);
      }
    };
    const bindSkeletalHand = (side: 'left' | 'right', part: MotionMixPartId) => {
      const hand = this.skeletalHands[side];
      if (!hand) return;
      (['thumb', 'index', 'middle', 'ring', 'pinky'] as const).forEach((finger) => {
        const segs = hand[finger];
        for (let i = 0; i < segs.length; i++) {
          outPartMap.set(segs[i].capture.node, part);
        }
      });
    };
    bindRole('hips', 'hips');
    bindRole('spine', 'torso');
    bindRole('chest', 'chest');
    bindRole('neck', 'neck');
    bindRole('head', 'head');
    bindRole('jaw', 'head');
    bindRole('leftEye', 'head');
    bindRole('rightEye', 'head');
    bindRole('leftUpperEyelid', 'head');
    bindRole('rightUpperEyelid', 'head');
    bindRole('leftLowerEyelid', 'head');
    bindRole('rightLowerEyelid', 'head');
    bindRole('leftBrow', 'head');
    bindRole('rightBrow', 'head');
    bindRole('upperTeeth', 'head');
    bindRole('lowerTeeth', 'head');
    bindRole('tongue', 'head');
    bindRole('leftShoulder', 'leftShoulder');
    bindRole('rightShoulder', 'rightShoulder');
    bindRole('leftUpperArm', 'leftArm');
    bindRole('rightUpperArm', 'rightArm');
    bindRole('leftLowerArm', 'leftLowerArm');
    bindRole('rightLowerArm', 'rightLowerArm');
    bindRole('leftHand', 'leftHand');
    bindRole('rightHand', 'rightHand');
    bindSkeletalHand('left', 'leftHand');
    bindSkeletalHand('right', 'rightHand');
    bindRole('leftUpperLeg', 'leftLeg');
    bindRole('rightUpperLeg', 'rightLeg');
    bindRole('leftLowerLeg', 'leftLowerLeg');
    bindRole('rightLowerLeg', 'rightLowerLeg');
    bindRole('leftFoot', 'leftFoot');
    bindRole('rightFoot', 'rightFoot');
  }

  /**
   * Live evaluates a two-slot color-coded Motion Mixer setup at normalized time [0..1].
   * Joints assigned to 'A' take Slot A's pose; 'B' take Slot B's pose; unassigned joints
   * remain stationary at rest except for the selected root motion.
   */
  public evaluateMixedPresetsPreviewAtTime(
    mixConfig: MotionMixConfig,
    timeNorm: number
  ) {
    if (this.allBones.size === 0) return;

    const totalDur = this.resolveMixTotalDurationSec(mixConfig);
    const sampleSec = THREE.MathUtils.clamp(timeNorm, 0, 1) * totalDur;

    const computeSlotNorm = (
      slot: NonNullable<MotionMixConfig['slotA']>
    ): number => {
      const spd = Math.max(0.1, slot.speed || 1);
      const dur = Math.max(0.2, slot.preset.duration || 1);
      const raw = (sampleSec * spd) / dur + (slot.phaseOffset || 0);
      return slot.preset.loop ? ((raw % 1) + 1) % 1 : THREE.MathUtils.clamp(raw, 0, 1);
    };

    const hipsCap = this.resolvePresetBoneTarget('hips');

    // 1. Evaluate Slot A
    const tA = computeSlotNorm(mixConfig.slotA);
    this.evaluatePresetPreviewAtTime(
      mixConfig.slotA.preset,
      tA,
      mixConfig.slotA.preset.calibration ?? null,
      mixConfig.slotA.mirror
    );
    const wA = THREE.MathUtils.clamp(mixConfig.slotA.weight ?? 1, 0, 1.5);
    const quatsA = new Map<string, THREE.Quaternion>();
    this.allBones.forEach((b, name) => {
      if (Math.abs(wA - 1) > 0.005) {
        this.scaleBoneQuatFromRest(b.restQuat, b.node.quaternion, wA, _qPoseA);
        quatsA.set(name, _qPoseA.clone());
      } else {
        quatsA.set(name, b.node.quaternion.clone());
      }
    });
    const rootDeltaA = hipsCap
      ? hipsCap.node.position.clone().sub(hipsCap.restPos)
      : new THREE.Vector3();
    const handsA = this.activePresetHandPoses
      ? { ...this.activePresetHandPoses }
      : null;

    // 2. Evaluate Slot B (if loaded)
    const quatsB = new Map<string, THREE.Quaternion>();
    const rootDeltaB = new THREE.Vector3();
    let handsB: KeyframeHandPoses | null = null;
    if (mixConfig.slotB) {
      const tB = computeSlotNorm(mixConfig.slotB);
      this.evaluatePresetPreviewAtTime(
        mixConfig.slotB.preset,
        tB,
        mixConfig.slotB.preset.calibration ?? null,
        mixConfig.slotB.mirror
      );
      const wB = THREE.MathUtils.clamp(mixConfig.slotB.weight ?? 1, 0, 1.5);
      this.allBones.forEach((b, name) => {
        if (Math.abs(wB - 1) > 0.005) {
          this.scaleBoneQuatFromRest(b.restQuat, b.node.quaternion, wB, _qPoseB);
          quatsB.set(name, _qPoseB.clone());
        } else {
          quatsB.set(name, b.node.quaternion.clone());
        }
      });
      if (hipsCap) {
        rootDeltaB.copy(hipsCap.node.position).sub(hipsCap.restPos);
      }
      handsB = this.activePresetHandPoses ? { ...this.activePresetHandPoses } : null;
    }

    // 3. Compose per-part pose + optional seam feather + root motion
    const partMap = new Map<THREE.Object3D, MotionMixPartId>();
    this.buildMixPartAndRoleMaps(partMap);
    const assigns = mixConfig.partAssignments;
    const feather = THREE.MathUtils.clamp(mixConfig.seamFeather ?? 0, 0, 1);

    const resolveNeighborBlend = (part: MotionMixPartId, owner: 'A' | 'B'): number => {
      if (feather <= 0.01 || !mixConfig.slotB) return owner === 'A' ? 0 : 1;
      const other: 'A' | 'B' = owner === 'A' ? 'B' : 'A';
      let hasOppositeNeighbor = false;
      if (part === 'torso') {
        hasOppositeNeighbor = assigns.hips === other || assigns.chest === other;
      } else if (part === 'chest') {
        hasOppositeNeighbor =
          assigns.torso === other ||
          assigns.neck === other ||
          assigns.leftShoulder === other ||
          assigns.rightShoulder === other;
      } else if (part === 'neck') {
        hasOppositeNeighbor = assigns.chest === other || assigns.head === other;
      } else if (part === 'leftShoulder') {
        hasOppositeNeighbor = assigns.chest === other || assigns.leftArm === other;
      } else if (part === 'rightShoulder') {
        hasOppositeNeighbor = assigns.chest === other || assigns.rightArm === other;
      }
      if (!hasOppositeNeighbor) return owner === 'A' ? 0 : 1;
      const blendOff = feather * 0.34;
      return owner === 'A' ? blendOff : 1 - blendOff;
    };

    this.resetToRestPose();
    this.allBones.forEach((b, name) => {
      const part = partMap.get(b.node);
      const owner = part ? assigns[part] : undefined;
      if (!owner) {
        // Unassigned joint stays still at rest pose (carries only root motion)
        b.node.quaternion.copy(b.restQuat);
        return;
      }
      if (owner === 'B' && !mixConfig.slotB) {
        b.node.quaternion.copy(b.restQuat);
        return;
      }
      const qA = quatsA.get(name) ?? b.restQuat;
      const qB = mixConfig.slotB ? quatsB.get(name) ?? b.restQuat : b.restQuat;
      const tMix = part ? resolveNeighborBlend(part, owner) : owner === 'A' ? 0 : 1;
      if (tMix <= 0.001) {
        b.node.quaternion.copy(qA);
      } else if (tMix >= 0.999) {
        b.node.quaternion.copy(qB);
      } else {
        b.node.quaternion.copy(qA).slerp(qB, tMix);
      }
    });

    if (hipsCap) {
      hipsCap.node.position.copy(hipsCap.restPos);
      if (mixConfig.rootMotionSource === 'A') {
        hipsCap.node.position.add(rootDeltaA);
      } else if (mixConfig.rootMotionSource === 'B' && mixConfig.slotB) {
        hipsCap.node.position.add(rootDeltaB);
      } else if (mixConfig.rootMotionSource === 'blend') {
        if (mixConfig.slotB) {
          hipsCap.node.position.addScaledVector(rootDeltaA, 0.5).addScaledVector(rootDeltaB, 0.5);
        } else {
          hipsCap.node.position.add(rootDeltaA);
        }
      }
    }

    const leftHandOwner = assigns.leftHand;
    const rightHandOwner = assigns.rightHand;
    const outHands: KeyframeHandPoses = {};
    if (leftHandOwner === 'A' && handsA?.left) outHands.left = handsA.left;
    else if (leftHandOwner === 'B' && handsB?.left) outHands.left = handsB.left;
    if (rightHandOwner === 'A' && handsA?.right) outHands.right = handsA.right;
    else if (rightHandOwner === 'B' && handsB?.right) outHands.right = handsB.right;
    this.activePresetHandPoses = Object.keys(outHands).length > 0 ? outHands : null;
    this.updateSculptedHandGrips(0, mixConfig.slotA.preset.slot);

    this.allBones.forEach((b) => {
      b.smoothQuat.copy(b.node.quaternion);
      b.hasSmoothQuat = true;
    });
  }

  /**
   * Samples & bakes the current two-slot Motion Mixer into a standalone portable
   * CustomMotionPreset with canonical RigBoneRole keys and 'MIXED' format provenance.
   */
  public bakeMixedMotionPreset(
    mixConfig: MotionMixConfig,
    opts: {
      id: string;
      name: string;
      category: MotionLibraryCategory;
      loop: boolean;
      sampleCount?: number;
    }
  ): CustomMotionPreset {
    const duration = Number(this.resolveMixTotalDurationSec(mixConfig).toFixed(2));
    const count = Math.max(8, Math.min(36, opts.sampleCount ?? 20));
    const partMap = new Map<THREE.Object3D, MotionMixPartId>();
    const roleMap = new Map<string, RigBoneRole>();
    this.buildMixPartAndRoleMaps(partMap, roleMap);

    const assigns = mixConfig.partAssignments;
    const leftArmName = this.settings.boneMap.leftUpperArm;
    const rightArmName = this.settings.boneMap.rightUpperArm;
    const leftLowerName = this.settings.boneMap.leftLowerArm;
    const rightLowerName = this.settings.boneMap.rightLowerArm;
    const leftHandName = this.settings.boneMap.leftHand;
    const rightHandName = this.settings.boneMap.rightHand;
    const hipsName = this.settings.boneMap.hips;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    const keyframes: CustomPoseKeyframe[] = [];

    for (let i = 0; i < count; i++) {
      const timeNorm = opts.loop
        ? i / count
        : count === 1
        ? 0
        : i / (count - 1);
      this.evaluateMixedPresetsPreviewAtTime(mixConfig, timeNorm);

      const bones: Record<string, BonePoseAngles> = {};
      this.allBones.forEach((cap, boneName) => {
        const part = partMap.get(cap.node);
        const owner = part ? assigns[part] : undefined;
        if (!owner || (owner === 'B' && !mixConfig.slotB)) {
          return;
        }
        _qDeltaLocal.copy(cap.node.quaternion).multiply(cap.restQuatInv);
        _qDeltaChar
          .copy(cap.parentCharQuat)
          .multiply(_qDeltaLocal)
          .multiply(cap.parentCharQuatInv);

        if (boneName === leftArmName || boneName === rightArmName) {
          const armRole: 'leftUpperArm' | 'rightUpperArm' =
            boneName === leftArmName ? 'leftUpperArm' : 'rightUpperArm';
          const adaptRad = this.computeCanonicalArmAdaptRad(armRole, 0, false);
          if (Math.abs(adaptRad) > 0.002) {
            _qStep.setFromAxisAngle(CHAR_Z, -adaptRad);
            _qDeltaChar.multiply(_qStep);
          }
        } else if (
          boneName === leftLowerName ||
          boneName === leftHandName ||
          boneName === rightLowerName ||
          boneName === rightHandName
        ) {
          const armRole: 'leftUpperArm' | 'rightUpperArm' =
            boneName === leftLowerName || boneName === leftHandName
              ? 'leftUpperArm'
              : 'rightUpperArm';
          const adaptRad = this.computeCanonicalArmAdaptRad(armRole, 0, false);
          if (Math.abs(adaptRad) > 0.002) {
            _qArmConj.setFromAxisAngle(CHAR_Z, adaptRad);
            _qArmConjInv.setFromAxisAngle(CHAR_Z, -adaptRad);
            _qDeltaChar.premultiply(_qArmConj).multiply(_qArmConjInv);
          }
        }
        _euler.setFromQuaternion(_qDeltaChar, 'XYZ');
        const rx = roundHalfDeg(THREE.MathUtils.radToDeg(_euler.x));
        const ry = roundHalfDeg(THREE.MathUtils.radToDeg(_euler.y));
        const rz = roundHalfDeg(THREE.MathUtils.radToDeg(_euler.z));
        if (Math.abs(rx) >= 0.3 || Math.abs(ry) >= 0.3 || Math.abs(rz) >= 0.3) {
          const roleKey = roleMap.get(boneName) ?? boneName;
          bones[roleKey] = [rx, ry, rz];
        }
      });

      let hipsOffsetY = 0;
      if (hipsCap && mixConfig.rootMotionSource !== 'static') {
        this.charRoot.updateWorldMatrix(true, true);
        _matRootInv.copy(this.charRoot.matrixWorld).invert();
        hipsCap.node.getWorldPosition(_footProbe).applyMatrix4(_matRootInv);
        hipsOffsetY = Math.round((_footProbe.y - hipsCap.charRestY) * 1000) / 1000;
      }

      const handPoses = this.activePresetHandPoses
        ? { ...this.activePresetHandPoses }
        : undefined;

      keyframes.push({
        id: `mkf_${i}_${Math.round(timeNorm * 1000)}`,
        time: Number(timeNorm.toFixed(4)),
        bones,
        hipsOffsetY,
        easing: 'linear',
        ...(handPoses ? { handPoses } : {}),
      });
    }

    const upperOnly =
      assigns.leftLeg === undefined &&
      assigns.rightLeg === undefined &&
      assigns.leftLowerLeg === undefined &&
      assigns.rightLowerLeg === undefined &&
      assigns.leftFoot === undefined &&
      assigns.rightFoot === undefined &&
      assigns.hips === undefined;

    return {
      id: opts.id,
      name: opts.name.trim() || `${mixConfig.slotA.preset.name} Mix`,
      slot: mixConfig.slotA.preset.slot,
      category: opts.category,
      duration,
      loop: opts.loop,
      autoCloseLoop: opts.loop,
      easing: 'smooth',
      keyframes,
      updatedAt: new Date().toISOString(),
      actorCategory: 'hero',
      rigArchetype: 'humanoid',
      hipsHeightRef: this.getHipsHeightRef(),
      canonicalArmRestDeg: 0,
      armFrameVersion: 2,
      upperBodyFriendly: upperOnly || mixConfig.slotA.preset.upperBodyFriendly,
      defaultBodyMask: upperOnly ? 'upperBody' : 'fullBody',
      sourceType: 'custom',
      sourceFormat: 'mixed',
      tags: ['mixed', mixConfig.slotA.preset.slot, mixConfig.slotB?.preset.slot ?? ''].filter(
        Boolean
      ),
    };
  }

  private buildBoneJointGroupMap(outMap: Map<THREE.Object3D, StoryJointGroupId>) {
    outMap.clear();
    const bindRole = (role: RigBoneRole, group: StoryJointGroupId) => {
      const cap = this.resolvePresetBoneTarget(role);
      if (cap) outMap.set(cap.node, group);
    };
    const bindSkeletalHand = (side: 'left' | 'right', group: StoryJointGroupId) => {
      const hand = this.skeletalHands[side];
      if (!hand) return;
      (['thumb', 'index', 'middle', 'ring', 'pinky'] as const).forEach((finger) => {
        const segs = hand[finger];
        for (let i = 0; i < segs.length; i++) {
          outMap.set(segs[i].capture.node, group);
        }
      });
    };
    bindRole('hips', 'hips');
    bindRole('spine', 'spine');
    bindRole('chest', 'chest');
    bindRole('neck', 'neck');
    bindRole('head', 'head');
    bindRole('jaw', 'head');
    bindRole('leftEye', 'head');
    bindRole('rightEye', 'head');
    bindRole('leftUpperEyelid', 'head');
    bindRole('rightUpperEyelid', 'head');
    bindRole('leftLowerEyelid', 'head');
    bindRole('rightLowerEyelid', 'head');
    bindRole('leftBrow', 'head');
    bindRole('rightBrow', 'head');
    bindRole('upperTeeth', 'head');
    bindRole('lowerTeeth', 'head');
    bindRole('tongue', 'head');
    bindRole('leftShoulder', 'leftShoulder');
    bindRole('leftUpperArm', 'leftArm');
    bindRole('leftLowerArm', 'leftArm');
    bindRole('leftHand', 'leftHand');
    bindSkeletalHand('left', 'leftHand');
    bindRole('rightShoulder', 'rightShoulder');
    bindRole('rightUpperArm', 'rightArm');
    bindRole('rightLowerArm', 'rightArm');
    bindRole('rightHand', 'rightHand');
    bindSkeletalHand('right', 'rightHand');
    bindRole('leftUpperLeg', 'leftLeg');
    bindRole('leftLowerLeg', 'leftLeg');
    bindRole('leftFoot', 'leftLeg');
    bindRole('rightUpperLeg', 'rightLeg');
    bindRole('rightLowerLeg', 'rightLeg');
    bindRole('rightFoot', 'rightLeg');
  }

  private scaleBoneQuatFromRest(
    rest: THREE.Quaternion,
    target: THREE.Quaternion,
    intensity: number,
    out: THREE.Quaternion
  ) {
    if (Math.abs(intensity - 1) < 0.005) {
      out.copy(target);
      return;
    }
    if (intensity <= 0.001) {
      out.copy(rest);
      return;
    }
    _qStep.copy(rest).invert().multiply(target);
    if (_qStep.w < 0) {
      _qStep.set(-_qStep.x, -_qStep.y, -_qStep.z, -_qStep.w);
    }
    const clampedW = THREE.MathUtils.clamp(_qStep.w, -1, 1);
    const halfAngle = Math.acos(clampedW);
    if (halfAngle < 1e-4) {
      out.copy(target);
      return;
    }
    const sinH = Math.sin(halfAngle);
    const newHalf = Math.min(Math.PI * 0.48, halfAngle * intensity);
    const newSin = Math.sin(newHalf);
    _qStep.set(
      (_qStep.x / sinH) * newSin,
      (_qStep.y / sinH) * newSin,
      (_qStep.z / sinH) * newSin,
      Math.cos(newHalf)
    );
    out.copy(rest).multiply(_qStep);
  }

  private applyMixControlModifiersToCurrentPose(
    mixControl: StoryMotionClipControls | null | undefined,
    applyJointWeightsToRest: boolean
  ) {
    if (!mixControl) return;

    const intensity = THREE.MathUtils.clamp(mixControl.intensity ?? 1, 0, 2);
    if (Math.abs(intensity - 1) > 0.005) {
      this.allBones.forEach((b) => {
        this.scaleBoneQuatFromRest(b.restQuat, b.node.quaternion, intensity, _qPoseA);
        b.node.quaternion.copy(_qPoseA);
      });
    }

    const lean = THREE.MathUtils.clamp(mixControl.torsoLeanOffsetDeg ?? 0, -35, 35);
    if (Math.abs(lean) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('spine', [lean * 0.55, 0, 0]);
      this.applyCharSpaceAdditiveBoneAngles('chest', [lean * 0.45, 0, 0]);
    }

    const spread = THREE.MathUtils.clamp(mixControl.shoulderSpreadOffsetDeg ?? 0, -30, 40);
    if (Math.abs(spread) > 0.05) {
      this.applyCharSpaceAdditiveBoneAngles('leftUpperArm', [0, 0, -spread]);
      this.applyCharSpaceAdditiveBoneAngles('rightUpperArm', [0, 0, spread]);
    }

    const hipsCap = this.resolvePresetBoneTarget('hips');
    if (hipsCap) {
      if (mixControl.lockRootXZ) {
        hipsCap.node.position.x = hipsCap.restPos.x;
        hipsCap.node.position.z = hipsCap.restPos.z;
      }
      if (mixControl.lockRootY) {
        hipsCap.node.position.y = hipsCap.restPos.y;
      }
      if (mixControl.hipRotationWeight !== undefined && mixControl.hipRotationWeight < 0.999) {
        const hw = THREE.MathUtils.clamp(mixControl.hipRotationWeight, 0, 1);
        _qPoseA.copy(hipsCap.restQuat).slerp(hipsCap.node.quaternion, hw);
        hipsCap.node.quaternion.copy(_qPoseA);
      }
    }

    if (mixControl.allowHandGripOverrides !== false && mixControl.handPoses) {
      const l = mixControl.handPoses.left;
      const r = mixControl.handPoses.right;
      if (l && ((l.wristBendDeg && Math.abs(l.wristBendDeg) > 0.05) || (l.wristRotateDeg && Math.abs(l.wristRotateDeg) > 0.05))) {
        this.applyAdditiveAnatomicalWristPose('left', l.wristBendDeg ?? 0, l.wristRotateDeg ?? 0);
      }
      if (r && ((r.wristBendDeg && Math.abs(r.wristBendDeg) > 0.05) || (r.wristRotateDeg && Math.abs(r.wristRotateDeg) > 0.05))) {
        this.applyAdditiveAnatomicalWristPose('right', r.wristBendDeg ?? 0, r.wristRotateDeg ?? 0);
      }
      this.activePresetHandPoses = {
        left: l ? { ...l } : this.activePresetHandPoses?.left,
        right: r ? { ...r } : this.activePresetHandPoses?.right,
      };
    }

    if (applyJointWeightsToRest && mixControl.jointWeights) {
      const weights = mixControl.jointWeights;
      const groupMap = new Map<THREE.Object3D, StoryJointGroupId>();
      this.buildBoneJointGroupMap(groupMap);
      this.allBones.forEach((b) => {
        const g = groupMap.get(b.node);
        if (!g) return;
        const explicit = weights[g];
        if (explicit === undefined || explicit >= 0.999) return;
        const jw = THREE.MathUtils.clamp(explicit, 0, 1);
        _qPoseA.copy(b.restQuat).slerp(b.node.quaternion, jw);
        b.node.quaternion.copy(_qPoseA);
      });
    }
  }

  /**
   * Deterministically evaluates a Story timeline motion clip at scaled local time `scaledTimeSec`
   * (supporting both procedural locomotion with custom gait overrides and authored presets)
   * without corrupting pose smoothing or suppressing head look-at.
   */
  public evaluateSlotDeterministicAtTime(
    slot: CustomClipSlot,
    scaledTimeSec: number,
    speed: number,
    holdPose: boolean,
    mirror: boolean,
    loop: boolean,
    realDt: number,
    walkGaitOverride?: StoryWalkGaitSettings | null,
    mixControl?: StoryMotionClipControls | null,
    presetIdOverride?: string | null
  ) {
    if (this.allBones.size === 0) return;
    const safeDt = Math.min(0.08, Math.max(0, realDt));
    this.lastSlot = slot;
    this.evaluateSlotRawAtLocalTime(
      slot,
      scaledTimeSec,
      speed,
      holdPose,
      mirror,
      true,
      walkGaitOverride,
      loop,
      presetIdOverride
    );
    if (mixControl) {
      this.applyMixControlModifiersToCurrentPose(mixControl, true);
    }
    if (mixControl?.allowHandGripOverrides !== false) {
      this.updateSculptedHandGrips(safeDt, slot);
    }
    this.allBones.forEach((b) => {
      b.smoothQuat.copy(b.node.quaternion);
      b.hasSmoothQuat = true;
    });
    const hipsName = this.settings.boneMap.hips ?? this.resolvePresetBoneTarget('hips')?.node.name;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (hipsCap) {
      this.smoothHipsPos.copy(hipsCap.node.position);
      this.hasSmoothHipsPos = true;
    }
    this.hasLivePoseForTransition = true;
  }

  /**
   * Applies eyelid blinks, damped eye-line head look-at, and voice/expression face + head
   * emphasis AFTER clip crossfades and body-mask overlays so transitions never snap the head.
   */
  public applyStoryPostPoseFaceAndLook(
    realDt: number,
    opts?: { allowHeadLookAt?: boolean; allowFaceOverrides?: boolean }
  ) {
    const safeDt = Math.min(0.08, Math.max(0, realDt));
    if (opts?.allowFaceOverrides !== false) {
      this.updateEyelidBlinks(safeDt);
    }
    if (opts?.allowHeadLookAt !== false) {
      this.applyHeadLookOverlay(safeDt, true);
    }
    if (opts?.allowFaceOverrides !== false) {
      this.updateSpeechAnimation(safeDt, true);
    }
  }

  public evaluateSlotAtTimeForMask(
    slot: CustomClipSlot,
    timeSec: number,
    speed: number,
    mask: StoryAnimLayerMask,
    weight: number,
    mirror = false,
    holdPose = false,
    walkGaitOverride?: StoryWalkGaitSettings | null,
    mixControl?: StoryMotionClipControls | null,
    presetIdOverride?: string | null
  ) {
    const w = THREE.MathUtils.clamp(weight, 0, 1);
    if (w <= 0.001 || this.allBones.size === 0) return;

    this.allBones.forEach((b, name) => {
      let q = this.maskBaseQuats.get(name);
      if (!q) {
        q = b.node.quaternion.clone();
        this.maskBaseQuats.set(name, q);
      } else {
        q.copy(b.node.quaternion);
      }
      let p = this.maskBasePos.get(name);
      if (!p) {
        p = b.node.position.clone();
        this.maskBasePos.set(name, p);
      } else {
        p.copy(b.node.position);
      }
    });

    this.evaluateSlotRawAtLocalTime(
      slot,
      timeSec,
      speed,
      holdPose,
      mirror,
      true,
      walkGaitOverride,
      undefined,
      presetIdOverride
    );
    if (mixControl) {
      // Scale intensity, offsets, and root locks before blending with base pose
      this.applyMixControlModifiersToCurrentPose(mixControl, false);
    }
    this.collectMaskedBoneNodes(mask, this.overlayMaskNodes);
    const hasExplicitJoints = Boolean(
      mixControl?.jointWeights && Object.keys(mixControl.jointWeights).length > 0
    );
    const groupMap = hasExplicitJoints ? new Map<THREE.Object3D, StoryJointGroupId>() : null;
    if (groupMap) this.buildBoneJointGroupMap(groupMap);
    const allowHipsPosBase =
      mask === 'fullBody' ||
      mask === 'legsOnly' ||
      ((mixControl?.jointWeights?.hips ?? 0) > 0.05 &&
        !(mixControl?.lockRootXZ && mixControl?.lockRootY));
    const hipsCap = this.resolvePresetBoneTarget('hips');

    this.allBones.forEach((b, name) => {
      const qBase = this.maskBaseQuats.get(name);
      const pBase = this.maskBasePos.get(name);
      if (!qBase || !pBase) return;

      let boneWeight = this.overlayMaskNodes.has(b.node) ? 1 : 0;
      if (groupMap && mixControl?.jointWeights) {
        const g = groupMap.get(b.node);
        if (g && mixControl.jointWeights[g] !== undefined) {
          boneWeight = THREE.MathUtils.clamp(mixControl.jointWeights[g]!, 0, 1);
        }
      }
      const effW = w * boneWeight;
      if (effW <= 0.001) {
        b.node.quaternion.copy(qBase);
        b.node.position.copy(pBase);
        return;
      }

      if (effW < 0.999) {
        _qPoseA.copy(qBase).slerp(b.node.quaternion, effW);
        b.node.quaternion.copy(_qPoseA);
      }

      const isHips = hipsCap && b.node === hipsCap.node;
      if (!allowHipsPosBase || !isHips) {
        b.node.position.copy(pBase);
      } else {
        const targetX = mixControl?.lockRootXZ ? pBase.x : b.node.position.x;
        const targetY = mixControl?.lockRootY ? pBase.y : b.node.position.y;
        const targetZ = mixControl?.lockRootXZ ? pBase.z : b.node.position.z;
        b.node.position.set(
          THREE.MathUtils.lerp(pBase.x, targetX, effW),
          THREE.MathUtils.lerp(pBase.y, targetY, effW),
          THREE.MathUtils.lerp(pBase.z, targetZ, effW)
        );
      }

      b.smoothQuat.copy(b.node.quaternion);
      b.hasSmoothQuat = true;
    });
  }

  public crossfadeScrubPoseFrom(
    fromSlot: CustomClipSlot,
    fromTimeSec: number,
    fromSpeed: number,
    fromHoldPose: boolean,
    fromMirror: boolean,
    blendAlpha: number,
    fromWalkGait?: StoryWalkGaitSettings | null,
    fromLoop?: boolean,
    fromMixControl?: StoryMotionClipControls | null,
    fromPresetId?: string | null
  ) {
    const a = THREE.MathUtils.clamp(blendAlpha, 0, 1);
    if (a >= 0.999 || this.allBones.size === 0) return;

    this.allBones.forEach((b, name) => {
      let q = this.scrubCrossfadeQuats.get(name);
      if (!q) {
        q = b.node.quaternion.clone();
        this.scrubCrossfadeQuats.set(name, q);
      } else {
        q.copy(b.node.quaternion);
      }
      let p = this.scrubCrossfadePos.get(name);
      if (!p) {
        p = b.node.position.clone();
        this.scrubCrossfadePos.set(name, p);
      } else {
        p.copy(b.node.position);
      }
    });

    this.evaluateSlotRawAtLocalTime(
      fromSlot,
      fromTimeSec,
      fromSpeed,
      fromHoldPose,
      fromMirror,
      true,
      fromWalkGait,
      fromLoop,
      fromPresetId
    );
    if (fromMixControl) {
      this.applyMixControlModifiersToCurrentPose(fromMixControl, true);
    }

    this.allBones.forEach((b, name) => {
      const qTarget = this.scrubCrossfadeQuats.get(name);
      const pTarget = this.scrubCrossfadePos.get(name);
      if (qTarget) {
        b.node.quaternion.slerp(qTarget, a);
        b.smoothQuat.copy(b.node.quaternion);
        b.hasSmoothQuat = true;
      }
      if (pTarget) {
        b.node.position.lerp(pTarget, a);
      }
    });
  }

  /**
   * Clears damped pose history & active transitions so one-shot pose sampling (e.g. Grab Live Pose
   * or Snap 0% to Idle) reads the exact crisp target pose.
   */
  public clearPoseSmoothing() {
    this.allBones.forEach((b) => {
      b.hasSmoothQuat = false;
    });
    this.hasSmoothHipsPos = false;
    this.transitionDuration = 0;
    this.transitionElapsed = 0;
    this.hasLivePoseForTransition = false;
    this.lastMotionDriverKey = '';
  }

  /**
   * Resolves the active upper-arm outward spread (degrees) for the given animation slot.
   * Non-idle slots (walk, run, actions) automatically inherit the character's rest arm clearance
   * (`idleArmSpreadAngle`) whenever no separate Walk/Action override (`armSpreadAngle`) is set.
   */
  private resolveActiveArmSpreadDeg(slot: CustomClipSlot): number {
    const idleSpread = this.settings.idleArmSpreadAngle ?? 0;
    if (slot === 'idle') return idleSpread;
    const actionSpread = this.settings.armSpreadAngle ?? 0;
    return Math.abs(actionSpread) < 0.25 ? idleSpread : actionSpread;
  }

  /**
   * Returns the natural relaxed arm-hang angle (degrees from straight down -Y) for this rig.
   * Already arms-down rigs (bind < 12°) return any explicit user spread; A-pose / T-pose rigs
   * return their torso-clearance rest angle so arms hang naturally without clipping into the hips.
   */
  private getDesiredRestArmAngleDeg(fallbackDeg = 0, slot: CustomClipSlot = 'idle'): number {
    const slotTuning = resolveSlotMotionTuning(this.settings, slot);
    const totalSpreadDeg = this.resolveActiveArmSpreadDeg(slot) + slotTuning.armSideOffsetDeg;
    if (this.measuredBindArmAngleDeg < 12) {
      return Math.abs(totalSpreadDeg) >= 0.25
        ? THREE.MathUtils.clamp(this.measuredBindArmAngleDeg + totalSpreadDeg, 0, 82)
        : 0;
    }
    if (this.settings.armRelaxAngle > 2) {
      const clearanceDeg =
        this.measuredBindArmAngleDeg - (this.settings.armRelaxAngle - totalSpreadDeg);
      return THREE.MathUtils.clamp(clearanceDeg, 3, 82);
    }
    const baseFallback = fallbackDeg > 0 ? fallbackDeg : 12;
    return THREE.MathUtils.clamp(baseFallback + totalSpreadDeg, 3, 82);
  }

  /**
   * Computes the fixed character-space Z coordinate-frame delta (radians) needed to convert
   * an upper arm from this rig's bind pose (e.g. 58° SDF A-pose or 88° T-pose) into the
   * animation's canonical neutral arm-hang frame (with ZERO taper so every action works uniformly).
   */
  private computeCanonicalArmAdaptRad(
    role: 'leftUpperArm' | 'rightUpperArm',
    canonicalArmRestDeg: number,
    isMixamoSource = false,
    slot: CustomClipSlot = 'idle'
  ): number {
    const slotTuning = resolveSlotMotionTuning(this.settings, slot);
    const totalSpreadDeg = this.resolveActiveArmSpreadDeg(slot) + slotTuning.armSideOffsetDeg;
    if (!isMixamoSource && this.measuredBindArmAngleDeg < 12 && Math.abs(totalSpreadDeg) < 0.25) {
      return 0;
    }
    const targetRestDeg = isMixamoSource
      ? THREE.MathUtils.clamp(canonicalArmRestDeg + totalSpreadDeg, 0, 85)
      : this.getDesiredRestArmAngleDeg(canonicalArmRestDeg, slot);
    const adaptDeg = targetRestDeg - this.measuredBindArmAngleDeg;
    if (Math.abs(adaptDeg) < 0.75) return 0;
    const boneName = this.settings.boneMap[role];
    const cap = boneName ? this.allBones.get(boneName) : undefined;
    // +X side (left arm) raises with +Z and lowers with -Z; -X side (right arm) is mirrored
    const outwardSign =
      cap && Math.abs(cap.charPosX) > 0.01
        ? Math.sign(cap.charPosX)
        : role === 'leftUpperArm'
        ? 1
        : -1;
    const roleInvert = this.settings.invertedRoles?.[role] ? -1 : 1;
    const mirrorFactor = !this.settings.mirrorArmRelax && role === 'rightUpperArm' ? -1 : 1;
    return THREE.MathUtils.degToRad(adaptDeg) * outwardSign * roleInvert * mirrorFactor;
  }

  /**
   * Computes the character-space Z conjugation angle (radians) to transform child arm
   * bones (`leftLowerArm`, `leftHand`, `rightLowerArm`, `rightHand`) from the preset's
   * canonical parent arm frame into this target rig's bind parent arm frame.
   * For older v1 Mixamo imports lacking `armFrameVersion >= 2`, also strips the ~88°
   * Mixamo T-pose bind offset that was left inside child arm keyframes.
   */
  private computeCanonicalChildArmConjRad(
    side: 'left' | 'right',
    canonicalArmRestDeg: number,
    isMixamoSource = false,
    armFrameVersion?: number,
    slot: CustomClipSlot = 'idle'
  ): number {
    const armRole: 'leftUpperArm' | 'rightUpperArm' =
      side === 'left' ? 'leftUpperArm' : 'rightUpperArm';
    const adaptRad = this.computeCanonicalArmAdaptRad(
      armRole,
      canonicalArmRestDeg,
      isMixamoSource,
      slot
    );
    const isV2OrNewer = (armFrameVersion ?? 0) >= 2;
    if (isMixamoSource && !isV2OrNewer) {
      const boneName = this.settings.boneMap[armRole];
      const cap = boneName ? this.allBones.get(boneName) : undefined;
      const outwardSign =
        cap && Math.abs(cap.charPosX) > 0.01
          ? Math.sign(cap.charPosX)
          : side === 'left'
          ? 1
          : -1;
      const roleInvert = this.settings.invertedRoles?.[armRole] ? -1 : 1;
      const mirrorFactor = !this.settings.mirrorArmRelax && side === 'right' ? -1 : 1;
      const legacySrcShiftDeg = 88 - canonicalArmRestDeg;
      return (
        adaptRad +
        THREE.MathUtils.degToRad(legacySrcShiftDeg) * outwardSign * roleInvert * mirrorFactor
      );
    }
    return adaptRad;
  }

  private beginPoseTransition(durationSec: number) {
    const dur = THREE.MathUtils.clamp(durationSec, 0.06, 0.65);
    this.allBones.forEach((b, name) => {
      const srcQuat = b.hasSmoothQuat ? b.smoothQuat : b.node.quaternion;
      let q = this.transitionFromQuats.get(name);
      if (!q) {
        q = srcQuat.clone();
        this.transitionFromQuats.set(name, q);
      } else {
        q.copy(srcQuat);
      }
    });
    const hipsName = this.settings.boneMap.hips ?? this.resolvePresetBoneTarget('hips')?.node.name;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (hipsCap) {
      if (this.hasSmoothHipsPos) {
        this.transitionFromHipsPos.copy(this.smoothHipsPos);
      } else {
        this.transitionFromHipsPos.copy(hipsCap.node.position);
      }
      this.hasTransitionFromHipsPos = true;
    } else {
      this.hasTransitionFromHipsPos = false;
    }
    this.transitionElapsed = 0;
    this.transitionDuration = dur;
  }

  private prepareRuntimeTransition(
    driverKey: string,
    blendInSec: number,
    blendOutSec: number,
    exactBlendIn = false
  ) {
    if (
      this.hasLivePoseForTransition &&
      this.lastMotionDriverKey &&
      driverKey !== this.lastMotionDriverKey
    ) {
      const dur = exactBlendIn
        ? blendInSec
        : Math.max(blendInSec, this.lastMotionBlendOutSec * 0.85);
      this.beginPoseTransition(dur);
    }
    this.lastMotionDriverKey = driverKey;
    this.lastMotionBlendOutSec = blendOutSec;
  }

  private applyActivePoseTransition(dt: number) {
    if (this.transitionDuration <= 0.001) return;
    this.transitionElapsed += Math.max(0, dt);
    const rawT = this.transitionElapsed / this.transitionDuration;
    if (rawT >= 1) {
      this.transitionDuration = 0;
      this.transitionElapsed = 0;
      return;
    }
    const alpha = smooth01(rawT);
    this.allBones.forEach((b, name) => {
      const qFrom = this.transitionFromQuats.get(name);
      if (qFrom) {
        _qPoseA.copy(qFrom).slerp(b.node.quaternion, alpha);
        b.node.quaternion.copy(_qPoseA);
      }
    });
    if (this.hasTransitionFromHipsPos) {
      const hipsName = this.settings.boneMap.hips ?? this.resolvePresetBoneTarget('hips')?.node.name;
      const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
      if (hipsCap) {
        hipsCap.node.position.lerpVectors(
          this.transitionFromHipsPos,
          hipsCap.node.position,
          alpha
        );
      }
    }
  }

  public setHeadLookTarget(yawRad: number, pitchRad: number, weight: number) {
    this.headLookTargetYaw = THREE.MathUtils.clamp(yawRad, -1.08, 1.08);
    this.headLookTargetPitch = THREE.MathUtils.clamp(pitchRad, -0.5, 0.56);
    this.headLookTargetWeight = THREE.MathUtils.clamp(weight, 0, 1);
  }

  public setSpeechOwnerKey(ownerKey: string | null) {
    this.speechOwnerKey = ownerKey;
  }

  public getSpeechOwnerKey(): string | null {
    return this.speechOwnerKey;
  }

  public setVoiceOverride(frame: VoiceOverrideFrame | null) {
    this.voiceOverride = frame;
  }

  public getFaceRigSettings(): ProceduralFaceRigSettings | null {
    return this.proceduralFaceRig.getSettings();
  }

  public updateFaceRigSettings(patch: Partial<ProceduralFaceRigSettings>) {
    const cur = this.proceduralFaceRig.getSettings();
    if (!cur) return;
    const next = { ...cur, ...patch };
    this.settings.proceduralFaceRig = next;
    const hasHandCal = Boolean(
      this.settings.handRigCalibration?.left || this.settings.handRigCalibration?.right
    );
    const faceWillRebuild = this.proceduralFaceRig.willRebuildMeshes(next, this.settings.boneMap);
    if (faceWillRebuild && hasHandCal) {
      applyHandRigCalibration(this.modelRoot, this.settings.boneMap, undefined);
    }
    const prevFaceVer = this.proceduralFaceRig.getMeshRebuildVersion();
    this.proceduralFaceRig.applySettings(next, this.settings.boneMap);
    if (this.proceduralFaceRig.getMeshRebuildVersion() !== prevFaceVer) {
      invalidateHandBindSnapshot(this.modelRoot);
      if (hasHandCal) {
        this.applyAndRecaptureHandCalibration();
      }
    }
  }

  public updateSpeechAnimation(dt: number, applyHeadBob = true) {
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    const vf = this.voiceOverride;
    let pitchRad = 0;
    let yawRad = 0;
    let rollRad = 0;
    let applyHeadRotation = false;

    if (vf) {
      const m = vf.mouth;
      this.speechVisemeFrame.isSpeaking = vf.speaking || vf.face.smile > 0.01;
      this.speechVisemeFrame.openAh = m.openAh;
      this.speechVisemeFrame.roundOo = m.roundOo;
      this.speechVisemeFrame.wideEe = m.wideEe;
      this.speechVisemeFrame.close = m.close;
      this.speechVisemeFrame.smile = Math.max(m.smile, vf.face.smile);
      this.speechVisemeFrame.snarl = m.snarl;
      this.speechVisemeFrame.upperMouthCurve = m.upperMouthCurve ?? 0;
      this.speechVisemeFrame.upperTeethCurve = m.upperTeethCurve ?? 0;
      this.speechVisemeFrame.lowerTeethCurve = m.lowerTeethCurve ?? 0;
      this.speechVisemeFrame.mouthSize = m.mouthSize ?? 0;
      this.speechVisemeFrame.jawForward = m.jawForward ?? 0;
      this.speechVisemeFrame.lipFlatten = m.lipFlatten ?? 0;
      this.speechVisemeFrame.upperLipPurse = m.upperLipPurse ?? 0;
      this.speechVisemeFrame.lowerLipPurse = m.lowerLipPurse ?? 0;
      this.speechVisemeFrame.mouthFunnelO = m.mouthFunnelO ?? 0;
      this.speechVisemeFrame.upperLipRoll = m.upperLipRoll ?? 0;
      this.speechVisemeFrame.lowerLipRoll = m.lowerLipRoll ?? 0;
      this.speechVisemeFrame.upperLipRaise = m.upperLipRaise ?? 0;
      this.speechVisemeFrame.lowerLipRaise = m.lowerLipRaise ?? 0;
      this.speechVisemeFrame.cheekPuff = m.cheekPuff ?? 0;
      this.speechVisemeFrame.teeth = m.teeth ?? 0;
      this.speechVisemeFrame.pursed = m.pursed ?? 0;
      this.speechVisemeFrame.upperTeeth = m.upperTeeth ?? 0;
      this.speechVisemeFrame.lowerTeeth = m.lowerTeeth ?? 0;
      this.speechVisemeFrame.upperTeethDepth = m.upperTeethDepth ?? 0;
      this.speechVisemeFrame.lowerTeethDepth = m.lowerTeethDepth ?? 0;
      this.speechVisemeFrame.upperTeethPitch = m.upperTeethPitch ?? 0;
      this.speechVisemeFrame.lowerTeethPitch = m.lowerTeethPitch ?? 0;
      this.speechVisemeFrame.upperTeethThickness = m.upperTeethThickness ?? 0;
      this.speechVisemeFrame.lowerTeethThickness = m.lowerTeethThickness ?? 0;
      this.speechVisemeFrame.upperTeethWidth = m.upperTeethWidth ?? 0;
      this.speechVisemeFrame.lowerTeethWidth = m.lowerTeethWidth ?? 0;
      this.speechVisemeFrame.upperTeethSize = m.upperTeethSize ?? 0;
      this.speechVisemeFrame.lowerTeethSize = m.lowerTeethSize ?? 0;
      this.speechVisemeFrame.tongueWidth = m.tongueWidth ?? 0;
      this.speechVisemeFrame.tongueRootWidth = m.tongueRootWidth ?? 0;
      this.speechVisemeFrame.tongueTipWidth = m.tongueTipWidth ?? 0;
      this.speechVisemeFrame.tongueSize = m.tongueSize ?? 0;
      this.speechVisemeFrame.tongueOut = m.tongueOut ?? 0;
      this.speechVisemeFrame.tongueLift = m.tongueLift ?? 0;
      this.speechVisemeFrame.tongueTip = m.tongueTip ?? 0;
      this.speechVisemeFrame.morphOverrides = m.morphOverrides;
      this.speechVisemeFrame.jawBoneAmount = m.jawBoneAmount;
      this.speechVisemeFrame.useDirectMorphs = Boolean(m.useDirectMorphs);
      this.speechVisemeFrame.pinOffsets = m.pinOffsets;
      this.speechVisemeFrame.mouthIntensity = vf.mouthIntensity ?? 1;
      this.speechVisemeFrame.energy = vf.speaking ? 1 : 0;
      this.speechVisemeFrame.headBob = 0;
      this.speechVisemeFrame.headTilt = 0;

      if (this.mouthTargets) {
        this.mouthTargets.forceDriveJawBone = vf.forceDriveJawBone ?? null;
        this.mouthTargets.flipJawAxis =
          Boolean(vf.flipJawAxis) !== Boolean(this.settings.invertedRoles?.jaw);
        this.mouthTargets.jawHingeAxis =
          vf.jawHingeAxis ?? this.settings.jawHingeAxis ?? 'auto';
        applySpeechVisemeToMouth(this.mouthTargets, this.speechVisemeFrame, safeDt);
      }
      const autoOn = vf.autoBlink !== false;
      const effectiveBlink = Math.max(
        autoOn ? this.currentBlinkT : 0,
        THREE.MathUtils.clamp(vf.blinkPulse ?? 0, 0, 1)
      );
      applyVoiceFace(this.charRoot, vf.face, {
        autoBlinkT: effectiveBlink,
        lookYaw: vf.lookYaw,
        lookPitch: vf.lookPitch,
        boneMap: this.settings.boneMap,
      });
      if (this.proceduralFaceRig.isEnabled()) {
        this.proceduralFaceRig.update(safeDt, this.speechVisemeFrame, vf.face, {
          lookYaw: vf.lookYaw,
          lookPitch: vf.lookPitch,
          externalBlinkT: vf.blinkPulse,
          autoBlinkOverride: autoOn,
        });
      }
      this.hadVoiceOverride = true;

      const tgtPitch = applyHeadBob ? vf.headPitch : 0;
      const tgtYaw = applyHeadBob ? vf.headYaw : 0;
      const tgtRoll = applyHeadBob ? vf.headRoll : 0;
      this.voiceHeadPitchSmooth = THREE.MathUtils.damp(this.voiceHeadPitchSmooth, tgtPitch, 14, safeDt);
      this.voiceHeadYawSmooth = THREE.MathUtils.damp(this.voiceHeadYawSmooth, tgtYaw, 12, safeDt);
      this.voiceHeadRollSmooth = THREE.MathUtils.damp(this.voiceHeadRollSmooth, tgtRoll, 12, safeDt);

      pitchRad = this.voiceHeadPitchSmooth;
      yawRad = this.voiceHeadYawSmooth;
      rollRad = this.voiceHeadRollSmooth;
      applyHeadRotation =
        applyHeadBob &&
        (Math.abs(pitchRad) > 0.0005 || Math.abs(yawRad) > 0.0005 || Math.abs(rollRad) > 0.0005);
    } else {
      this.voiceHeadPitchSmooth = 0;
      this.voiceHeadYawSmooth = 0;
      this.voiceHeadRollSmooth = 0;
      if (this.hadVoiceOverride) {
        resetVoiceFace(this.charRoot, this.settings.boneMap);
        this.hadVoiceOverride = false;
        this.speechVisemeFrame.upperMouthCurve = 0;
        this.speechVisemeFrame.upperTeethCurve = 0;
        this.speechVisemeFrame.lowerTeethCurve = 0;
        this.speechVisemeFrame.mouthSize = 0;
        this.speechVisemeFrame.jawForward = 0;
        this.speechVisemeFrame.lipFlatten = 0;
        this.speechVisemeFrame.upperLipPurse = 0;
        this.speechVisemeFrame.lowerLipPurse = 0;
        this.speechVisemeFrame.mouthFunnelO = 0;
        this.speechVisemeFrame.upperLipRoll = 0;
        this.speechVisemeFrame.lowerLipRoll = 0;
        this.speechVisemeFrame.upperLipRaise = 0;
        this.speechVisemeFrame.lowerLipRaise = 0;
        this.speechVisemeFrame.cheekPuff = 0;
        this.speechVisemeFrame.teeth = 0;
        this.speechVisemeFrame.pursed = 0;
        this.speechVisemeFrame.upperTeeth = 0;
        this.speechVisemeFrame.lowerTeeth = 0;
        this.speechVisemeFrame.upperTeethDepth = 0;
        this.speechVisemeFrame.lowerTeethDepth = 0;
        this.speechVisemeFrame.upperTeethPitch = 0;
        this.speechVisemeFrame.lowerTeethPitch = 0;
        this.speechVisemeFrame.upperTeethThickness = 0;
        this.speechVisemeFrame.lowerTeethThickness = 0;
        this.speechVisemeFrame.upperTeethWidth = 0;
        this.speechVisemeFrame.lowerTeethWidth = 0;
        this.speechVisemeFrame.upperTeethSize = 0;
        this.speechVisemeFrame.lowerTeethSize = 0;
        this.speechVisemeFrame.tongueWidth = 0;
        this.speechVisemeFrame.tongueRootWidth = 0;
        this.speechVisemeFrame.tongueTipWidth = 0;
        this.speechVisemeFrame.tongueSize = 0;
        this.speechVisemeFrame.tongueOut = 0;
        this.speechVisemeFrame.tongueLift = 0;
        this.speechVisemeFrame.tongueTip = 0;
        this.speechVisemeFrame.morphOverrides = undefined;
        this.speechVisemeFrame.jawBoneAmount = undefined;
        this.speechVisemeFrame.useDirectMorphs = false;
        this.speechVisemeFrame.pinOffsets = undefined;
        this.speechVisemeFrame.mouthIntensity = 1;
      }

      const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000;
      if (this.speechOwnerKey) {
        SpeechVisemeBus.sample(this.speechOwnerKey, nowSec, this.speechVisemeFrame);
      } else {
        this.speechVisemeFrame.isSpeaking = false;
        this.speechVisemeFrame.openAh = 0;
        this.speechVisemeFrame.roundOo = 0;
        this.speechVisemeFrame.wideEe = 0;
        this.speechVisemeFrame.close = 0;
        this.speechVisemeFrame.smile = 0;
        this.speechVisemeFrame.snarl = 0;
        this.speechVisemeFrame.jawForward = 0;
        this.speechVisemeFrame.lipFlatten = 0;
        this.speechVisemeFrame.upperLipPurse = 0;
        this.speechVisemeFrame.lowerLipPurse = 0;
        this.speechVisemeFrame.mouthFunnelO = 0;
        this.speechVisemeFrame.upperLipRoll = 0;
        this.speechVisemeFrame.lowerLipRoll = 0;
        this.speechVisemeFrame.upperLipRaise = 0;
        this.speechVisemeFrame.lowerLipRaise = 0;
        this.speechVisemeFrame.cheekPuff = 0;
        this.speechVisemeFrame.upperTeethPitch = 0;
        this.speechVisemeFrame.lowerTeethPitch = 0;
        this.speechVisemeFrame.upperTeethWidth = 0;
        this.speechVisemeFrame.lowerTeethWidth = 0;
        this.speechVisemeFrame.upperTeethSize = 0;
        this.speechVisemeFrame.lowerTeethSize = 0;
        this.speechVisemeFrame.tongueWidth = 0;
        this.speechVisemeFrame.tongueRootWidth = 0;
        this.speechVisemeFrame.tongueTipWidth = 0;
        this.speechVisemeFrame.tongueSize = 0;
        this.speechVisemeFrame.pinOffsets = undefined;
        this.speechVisemeFrame.energy = 0;
        this.speechVisemeFrame.headBob = 0;
        this.speechVisemeFrame.headTilt = 0;
      }

      if (this.mouthTargets) {
        this.mouthTargets.flipJawAxis = Boolean(this.settings.invertedRoles?.jaw);
        this.mouthTargets.jawHingeAxis = this.settings.jawHingeAxis ?? 'auto';
        applySpeechVisemeToMouth(this.mouthTargets, this.speechVisemeFrame, safeDt);
      }
      if (this.proceduralFaceRig.isEnabled()) {
        this.proceduralFaceRig.update(safeDt, this.speechVisemeFrame, null);
      }

      const tgtBob = this.speechVisemeFrame.isSpeaking ? this.speechVisemeFrame.headBob : 0;
      const tgtTilt = this.speechVisemeFrame.isSpeaking ? this.speechVisemeFrame.headTilt : 0;
      this.speechHeadBobSmooth = THREE.MathUtils.damp(this.speechHeadBobSmooth, tgtBob, 16, safeDt);
      this.speechHeadTiltSmooth = THREE.MathUtils.damp(this.speechHeadTiltSmooth, tgtTilt, 11, safeDt);
      if (!this.speechVisemeFrame.isSpeaking) {
        if (Math.abs(this.speechHeadBobSmooth) < 1e-4) this.speechHeadBobSmooth = 0;
        if (Math.abs(this.speechHeadTiltSmooth) < 1e-4) this.speechHeadTiltSmooth = 0;
      }

      if (
        applyHeadBob &&
        (Math.abs(this.speechHeadBobSmooth) >= 0.002 || Math.abs(this.speechHeadTiltSmooth) >= 0.002)
      ) {
        const headScale = THREE.MathUtils.clamp(this.settings.headMotion ?? 1, 0.2, 1.5);
        pitchRad = this.speechHeadBobSmooth * 0.085 * headScale;
        rollRad = this.speechHeadTiltSmooth * 0.072 * headScale;
        yawRad = this.speechHeadTiltSmooth * 0.045 * headScale;
        applyHeadRotation = true;
      }
    }

    if (!applyHeadRotation) return;

    const neckName = this.settings.boneMap.neck;
    const headName = this.settings.boneMap.head;
    const neckCap = neckName ? this.allBones.get(neckName) : undefined;
    const headCap = headName ? this.allBones.get(headName) : undefined;
    if (!neckCap && !headCap) return;

    this.charRoot.updateWorldMatrix(true, false);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _qRootInv.copy(_qRootWorld).invert();

    const applyAdditiveSpeechHead = (cap: CapturedBone, role: 'neck' | 'head', frac: number) => {
      if (cap.node.parent) {
        cap.node.parent.updateWorldMatrix(true, false);
        cap.node.parent.getWorldQuaternion(_qParentLive);
        _qParentLive.premultiply(_qRootInv);
      } else {
        _qParentLive.identity();
      }
      _qParentLiveInv.copy(_qParentLive).invert();

      const roleInvert = this.settings.invertedRoles?.[role] ? -1 : 1;
      _qDeltaChar.identity();
      if (Math.abs(pitchRad * frac) > 0.0002) {
        _qStep.setFromAxisAngle(CHAR_X, pitchRad * frac * roleInvert);
        _qDeltaChar.premultiply(_qStep);
      }
      if (Math.abs(yawRad * frac) > 0.0002) {
        _qStep.setFromAxisAngle(CHAR_Y, yawRad * frac);
        _qDeltaChar.premultiply(_qStep);
      }
      if (Math.abs(rollRad * frac) > 0.0002) {
        _qStep.setFromAxisAngle(CHAR_Z, rollRad * frac);
        _qDeltaChar.premultiply(_qStep);
      }
      _qDeltaLocal
        .copy(_qParentLiveInv)
        .multiply(_qDeltaChar)
        .multiply(_qParentLive);
      cap.node.quaternion.premultiply(_qDeltaLocal);
    };

    if (neckCap && headCap && neckCap !== headCap) {
      applyAdditiveSpeechHead(neckCap, 'neck', 0.28);
      applyAdditiveSpeechHead(headCap, 'head', 0.72);
    } else if (headCap) {
      applyAdditiveSpeechHead(headCap, 'head', 1.0);
    } else if (neckCap) {
      applyAdditiveSpeechHead(neckCap, 'neck', 1.0);
    }
  }

  public setHeldHand(hand: HeldHandKind) {
    this.heldHand = hand;
  }

  public setBaseHandGrip(grip: number) {
    this.baseHandGrip = THREE.MathUtils.clamp(grip, 0, 1);
    this.liveRightHandPose = {
      fingerBend: this.baseHandGrip,
      thumbBend: this.baseHandGrip,
      indexBend: this.baseHandGrip,
      middleBend: this.baseHandGrip,
      ringBend: this.baseHandGrip,
      pinkyBend: this.baseHandGrip,
    };
    this.liveLeftHandPose = {
      fingerBend: this.baseHandGrip,
      thumbBend: this.baseHandGrip,
      indexBend: this.baseHandGrip,
      middleBend: this.baseHandGrip,
      ringBend: this.baseHandGrip,
      pinkyBend: this.baseHandGrip,
    };
    const { rightRadius, leftRadius } = this.resolveActiveHandObjectRadii();
    applySculptedHandGripPose(
      this.sculptedHands,
      this.liveRightHandPose,
      this.liveLeftHandPose,
      rightRadius,
      leftRadius
    );
  }

  public setHandTestOverride(poses: KeyframeHandPoses | null) {
    if (!poses || (!poses.right && !poses.left)) {
      this.handTestOverride = null;
      return;
    }
    this.handTestOverride = {
      ...(poses.right ? { right: { ...poses.right } } : {}),
      ...(poses.left ? { left: { ...poses.left } } : {}),
    };
  }

  /**
   * Applies active Rig Setup hand/finger test overrides right on top of raw bind pose
   * (without disturbing any other body bones).
   */
  public applyBindPoseHandTest() {
    if (!this.handTestOverride) return;
    const rightPose = this.handTestOverride.right
      ? normalizeHandPoseState(this.handTestOverride.right)
      : normalizeHandPoseState(this.baseHandGrip);
    const leftPose = this.handTestOverride.left
      ? normalizeHandPoseState(this.handTestOverride.left)
      : normalizeHandPoseState(this.baseHandGrip);
    this.liveRightHandPose = { ...rightPose };
    this.liveLeftHandPose = { ...leftPose };
    if (this.sculptedHands.right || this.sculptedHands.left) {
      const { rightRadius, leftRadius } = this.resolveActiveHandObjectRadii();
      applySculptedHandGripPose(
        this.sculptedHands,
        rightPose,
        leftPose,
        rightRadius,
        leftRadius
      );
    }
    if (this.handTestOverride.right) {
      this.applySkeletalHandPose('right', rightPose);
    }
    if (this.handTestOverride.left) {
      this.applySkeletalHandPose('left', leftPose);
    }
  }

  public setHandObjectRadius(side: 'left' | 'right' | 'both', radius: number) {
    const r = Math.max(0, Number.isFinite(radius) ? radius : 0);
    if (side === 'right' || side === 'both') {
      this.explicitRightHandObjectRadius = r;
    }
    if (side === 'left' || side === 'both') {
      this.explicitLeftHandObjectRadius = r;
    }
    const { rightRadius, leftRadius } = this.resolveActiveHandObjectRadii();
    applySculptedHandGripPose(
      this.sculptedHands,
      this.liveRightHandPose,
      this.liveLeftHandPose,
      rightRadius,
      leftRadius
    );
  }

  public getBaseHandGrip(): number {
    return this.baseHandGrip;
  }

  private resolveActiveHandObjectRadii(slot?: CustomClipSlot): {
    rightRadius: number;
    leftRadius: number;
  } {
    const heldR = this.heldHand === 'right' || this.heldHand === 'both';
    const heldL = this.heldHand === 'left' || this.heldHand === 'both';
    const rightSlotHoldsObject =
      slot === 'hold' ||
      slot === 'attack' ||
      slot === 'swing' ||
      slot === 'stab' ||
      slot === 'dig' ||
      slot === 'chopWood' ||
      slot === 'rake' ||
      slot === 'hoe' ||
      slot === 'sweep' ||
      slot === 'waterGarden' ||
      slot === 'tinker' ||
      slot === 'fishing' ||
      slot === 'fishingCast' ||
      slot === 'fishingBite' ||
      slot === 'fishingReel' ||
      slot === 'bowPull';
    const leftSlotHoldsObject =
      slot === 'fishing' ||
      slot === 'fishingCast' ||
      slot === 'fishingBite' ||
      slot === 'fishingReel' ||
      slot === 'bowPull' ||
      slot === 'rake' ||
      slot === 'hoe' ||
      slot === 'sweep' ||
      slot === 'dig';

    const autoRight =
      heldR || this.drinkPropVisible || this.testOverride?.kind === 'glide' || rightSlotHoldsObject
        ? this.sculptedHands.right?.gripMeta?.defaultHandleRadius ?? 0
        : 0;
    const autoLeft =
      heldL ||
      this.testOverride?.kind === 'glide' ||
      this.testOverride?.kind === 'block' ||
      leftSlotHoldsObject
        ? this.sculptedHands.left?.gripMeta?.defaultHandleRadius ?? 0
        : 0;

    return {
      rightRadius: Math.max(this.explicitRightHandObjectRadius, autoRight),
      leftRadius: Math.max(this.explicitLeftHandObjectRadius, autoLeft),
    };
  }

  private lerpNormalizedHandPose(
    a: NormalizedHandPoseState,
    b: NormalizedHandPoseState,
    t: number
  ): NormalizedHandPoseState {
    const k = THREE.MathUtils.clamp(t, 0, 1);
    return {
      fingerBend: THREE.MathUtils.lerp(a.fingerBend, b.fingerBend, k),
      thumbBend: THREE.MathUtils.lerp(a.thumbBend, b.thumbBend, k),
      indexBend: THREE.MathUtils.lerp(a.indexBend, b.indexBend, k),
      middleBend: THREE.MathUtils.lerp(a.middleBend, b.middleBend, k),
      ringBend: THREE.MathUtils.lerp(a.ringBend, b.ringBend, k),
      pinkyBend: THREE.MathUtils.lerp(a.pinkyBend, b.pinkyBend, k),
    };
  }

  private resolveSavedOrFallbackHandPose(
    presetId: HandGesturePresetId,
    fallbackScalar: number
  ): NormalizedHandPoseState {
    const saved = this.settings.handGesturePresets?.[presetId];
    if (saved) return normalizeHandPoseState(saved);
    return normalizeHandPoseState(fallbackScalar);
  }

  private resolveTargetHandPoses(slot: CustomClipSlot): {
    right: NormalizedHandPoseState;
    left: NormalizedHandPoseState;
    autoRightScalar: number;
    autoLeftScalar: number;
  } {
    const base = this.baseHandGrip;
    const saved = this.settings.handGesturePresets;
    let right = this.resolveSavedOrFallbackHandPose('relaxed', base);
    let left = this.resolveSavedOrFallbackHandPose('relaxed', base);
    let autoRightScalar = base;
    let autoLeftScalar = base;

    const heldR = this.heldHand === 'right' || this.heldHand === 'both';
    const heldL = this.heldHand === 'left' || this.heldHand === 'both';

    if (
      heldR ||
      this.drinkPropVisible ||
      this.testOverride?.kind === 'glide' ||
      this.testOverride?.kind === 'rideHorse'
    ) {
      autoRightScalar = Math.max(autoRightScalar, 0.78);
      right = this.resolveSavedOrFallbackHandPose('grip', autoRightScalar);
    }
    if (
      heldL ||
      this.testOverride?.kind === 'glide' ||
      this.testOverride?.kind === 'block' ||
      this.testOverride?.kind === 'rideHorse'
    ) {
      autoLeftScalar = Math.max(autoLeftScalar, 0.78);
      left = this.resolveSavedOrFallbackHandPose('grip', autoLeftScalar);
    }

    if (slot === 'punch') {
      autoRightScalar = Math.max(autoRightScalar, 0.98);
      autoLeftScalar = Math.max(autoLeftScalar, 0.92);
      right = this.resolveSavedOrFallbackHandPose('fist', autoRightScalar);
      left = this.resolveSavedOrFallbackHandPose('fist', autoLeftScalar);
    } else if (
      slot === 'hold' ||
      slot === 'attack' ||
      slot === 'swing' ||
      slot === 'stab' ||
      slot === 'chopWood' ||
      slot === 'waterGarden' ||
      slot === 'tinker'
    ) {
      autoRightScalar = Math.max(autoRightScalar, 0.76);
      right = this.resolveSavedOrFallbackHandPose('grip', autoRightScalar);
    } else if (slot === 'throw') {
      const p =
        this.testOverride?.kind === 'presetPreview'
          ? this.getPreviewTimeNorm()
          : (this.slotElapsed % 0.74) / 0.74;
      if (p < 0.5) {
        autoRightScalar = Math.max(autoRightScalar, 0.78);
        right = this.resolveSavedOrFallbackHandPose('grip', autoRightScalar);
      } else if (p < 0.88) {
        // Actively open fingers to release the rock even while prop is mounted
        autoRightScalar = 0.02;
        right = this.resolveSavedOrFallbackHandPose('open', autoRightScalar);
      } else {
        autoRightScalar = 0.24;
        right = saved?.relaxed
          ? normalizeHandPoseState(saved.relaxed)
          : normalizeHandPoseState(autoRightScalar);
      }
    } else if (
      slot === 'rideHorse' ||
      slot === 'rake' ||
      slot === 'hoe' ||
      slot === 'sweep' ||
      slot === 'dig' ||
      slot === 'fishing' ||
      slot === 'fishingCast' ||
      slot === 'fishingBite' ||
      slot === 'fishingReel' ||
      slot === 'pull' ||
      slot === 'lift' ||
      slot === 'bowPull' ||
      slot === 'climbVertical'
    ) {
      autoRightScalar = Math.max(autoRightScalar, 0.78);
      autoLeftScalar = Math.max(autoLeftScalar, 0.78);
      right = this.resolveSavedOrFallbackHandPose('grip', autoRightScalar);
      left = this.resolveSavedOrFallbackHandPose('grip', autoLeftScalar);
    } else if (slot === 'push') {
      if (!heldR) {
        autoRightScalar = 0.05;
        right = this.resolveSavedOrFallbackHandPose('open', autoRightScalar);
      }
      if (!heldL) {
        autoLeftScalar = 0.05;
        left = this.resolveSavedOrFallbackHandPose('open', autoLeftScalar);
      }
    } else if (slot === 'wave' || slot === 'interact') {
      const waveLeft = this.hasRightHeldItem() && !this.hasLeftHeldItem();
      if (waveLeft) {
        autoLeftScalar = 0.04;
        left = this.resolveSavedOrFallbackHandPose('open', autoLeftScalar);
      } else if (!heldR) {
        autoRightScalar = 0.04;
        right = this.resolveSavedOrFallbackHandPose('open', autoRightScalar);
      }
    } else if (slot === 'run') {
      if (!heldR) {
        autoRightScalar = Math.max(autoRightScalar, 0.42);
        right = saved?.relaxed
          ? normalizeHandPoseState(saved.relaxed)
          : normalizeHandPoseState(autoRightScalar);
      }
      if (!heldL) {
        autoLeftScalar = Math.max(autoLeftScalar, 0.42);
        left = saved?.relaxed
          ? normalizeHandPoseState(saved.relaxed)
          : normalizeHandPoseState(autoLeftScalar);
      }
    }

    // Active wave overlay opens the waving free hand cleanly
    if (this.waveOverlayBlend > 0.35) {
      const openWave = this.resolveSavedOrFallbackHandPose('open', 0.04);
      const armChoice = this.getEffectiveWaveArm();
      if (armChoice === 'left' && !heldL) {
        autoLeftScalar = THREE.MathUtils.lerp(autoLeftScalar, 0.04, this.waveOverlayBlend);
        left = this.lerpNormalizedHandPose(left, openWave, this.waveOverlayBlend);
      } else if (armChoice === 'right' && !heldR) {
        autoRightScalar = THREE.MathUtils.lerp(autoRightScalar, 0.04, this.waveOverlayBlend);
        right = this.lerpNormalizedHandPose(right, openWave, this.waveOverlayBlend);
      }
    }

    return { right, left, autoRightScalar, autoLeftScalar };
  }

  private resolveTargetHandGrips(slot: CustomClipSlot): { right: number; left: number } {
    const resolved = this.resolveTargetHandPoses(slot);
    return { right: resolved.autoRightScalar, left: resolved.autoLeftScalar };
  }

  private evalFingerCurveRad(
    bend: number,
    v0: number,
    v1: number,
    v2: number,
    v3: number,
    hyperNegMax = 0.34
  ): number {
    if (bend < 0) {
      const ext = THREE.MathUtils.clamp(-bend / Math.abs(HAND_BEND_MIN), 0, 1);
      return v0 - ext * hyperNegMax;
    }
    const b = THREE.MathUtils.clamp(bend, 0, 1);
    if (b <= 0.2) return THREE.MathUtils.lerp(v0, v1, b / 0.2);
    if (b <= 0.78) return THREE.MathUtils.lerp(v1, v2, (b - 0.2) / 0.58);
    return THREE.MathUtils.lerp(v2, v3, (b - 0.78) / 0.22);
  }

  private applySkeletalHandPose(side: 'left' | 'right', pose: HandPoseState) {
    const skelSide = side === 'right' ? this.skeletalHands.right : this.skeletalHands.left;
    if (!skelSide) return;
    const norm = normalizeHandPoseState(pose);
    const manualBoneName =
      this.testOverride?.kind === 'manualBone' ? this.testOverride.boneName : null;

    const fingerMap: Array<['thumb' | 'index' | 'middle' | 'ring' | 'pinky', number]> = [
      ['thumb', norm.thumbBend],
      ['index', norm.indexBend],
      ['middle', norm.middleBend],
      ['ring', norm.ringBend],
      ['pinky', norm.pinkyBend],
    ];

    const excludedSet = new Set(this.settings.handRigCalibration?.[side]?.excludedFingers ?? []);
    for (const [fk, bend] of fingerMap) {
      if (excludedSet.has(fk)) continue;
      const chain = skelSide[fk];
      if (!chain || chain.length === 0) continue;
      const ext = bend < 0 ? THREE.MathUtils.clamp(-bend / Math.abs(HAND_BEND_MIN), 0, 1) : 0;
      for (let i = 0; i < chain.length; i++) {
        const entry = chain[i];
        if (manualBoneName && entry.capture.node.name === manualBoneName) continue;
        let rad: number;
        if (fk === 'thumb') {
          if (entry.segIndex === 0) {
            rad = this.evalFingerCurveRad(bend, -0.08, 0.14, 0.58, 0.82, 0.34);
          } else if (entry.segIndex === 1) {
            rad = this.evalFingerCurveRad(bend, 0.0, 0.18, 0.72, 1.02, 0.26);
          } else {
            rad = this.evalFingerCurveRad(bend, 0.0, 0.15, 0.64, 0.92, 0.2);
          }
        } else {
          if (entry.segIndex === 0) {
            rad = this.evalFingerCurveRad(bend, 0.0, 0.2, 1.02, 1.38, 0.38);
          } else if (entry.segIndex === 1) {
            rad = this.evalFingerCurveRad(bend, 0.0, 0.26, 1.2, 1.54, 0.24);
          } else {
            rad = this.evalFingerCurveRad(bend, 0.0, 0.18, 0.86, 1.12, 0.16);
          }
        }
        _qStep.setFromAxisAngle(entry.localCurlAxis, rad);
        if (ext > 0.001 && Math.abs(entry.splayRadMax) > 1e-4) {
          _qSplay.setFromAxisAngle(entry.localSplayAxis, entry.splayRadMax * ext);
          entry.capture.node.quaternion
            .copy(entry.capture.restQuat)
            .multiply(_qSplay)
            .multiply(_qStep);
        } else {
          entry.capture.node.quaternion.copy(entry.capture.restQuat).multiply(_qStep);
        }
      }
    }
  }

  private updateSculptedHandGrips(dt: number, slot: CustomClipSlot) {
    const hasSculpted = Boolean(this.sculptedHands.left || this.sculptedHands.right);
    const hasSkeletal = Boolean(this.skeletalHands.left || this.skeletalHands.right);
    if (!hasSculpted && !hasSkeletal) return;

    const {
      right: autoRightPose,
      left: autoLeftPose,
      autoRightScalar,
      autoLeftScalar,
    } = this.resolveTargetHandPoses(slot);
    const rightExplicit = this.handTestOverride?.right ?? this.activePresetHandPoses?.right;
    const leftExplicit = this.handTestOverride?.left ?? this.activePresetHandPoses?.left;

    const targetRight = rightExplicit
      ? normalizeHandPoseState(rightExplicit)
      : autoRightPose;
    const targetLeft = leftExplicit
      ? normalizeHandPoseState(leftExplicit)
      : autoLeftPose;

    const snapImmediate =
      dt <= 0.0005 ||
      Boolean(this.handTestOverride) ||
      this.testOverride?.kind === 'poseSnapshot' ||
      (this.testOverride?.kind === 'presetPreview' && !this.testOverride.playing);
    const alpha = snapImmediate ? 1 : 1 - Math.exp(-18 * Math.max(0.001, dt));

    const curR = normalizeHandPoseState(this.liveRightHandPose);
    const curL = normalizeHandPoseState(this.liveLeftHandPose);
    this.liveRightHandPose = {
      fingerBend: THREE.MathUtils.lerp(curR.fingerBend, targetRight.fingerBend, alpha),
      thumbBend: THREE.MathUtils.lerp(curR.thumbBend, targetRight.thumbBend, alpha),
      indexBend: THREE.MathUtils.lerp(curR.indexBend, targetRight.indexBend, alpha),
      middleBend: THREE.MathUtils.lerp(curR.middleBend, targetRight.middleBend, alpha),
      ringBend: THREE.MathUtils.lerp(curR.ringBend, targetRight.ringBend, alpha),
      pinkyBend: THREE.MathUtils.lerp(curR.pinkyBend, targetRight.pinkyBend, alpha),
    };
    this.liveLeftHandPose = {
      fingerBend: THREE.MathUtils.lerp(curL.fingerBend, targetLeft.fingerBend, alpha),
      thumbBend: THREE.MathUtils.lerp(curL.thumbBend, targetLeft.thumbBend, alpha),
      indexBend: THREE.MathUtils.lerp(curL.indexBend, targetLeft.indexBend, alpha),
      middleBend: THREE.MathUtils.lerp(curL.middleBend, targetLeft.middleBend, alpha),
      ringBend: THREE.MathUtils.lerp(curL.ringBend, targetLeft.ringBend, alpha),
      pinkyBend: THREE.MathUtils.lerp(curL.pinkyBend, targetLeft.pinkyBend, alpha),
    };

    if (hasSculpted) {
      const { rightRadius, leftRadius } = this.resolveActiveHandObjectRadii(slot);
      applySculptedHandGripPose(
        this.sculptedHands,
        this.liveRightHandPose,
        this.liveLeftHandPose,
        rightRadius,
        leftRadius
      );
    }

    if (hasSkeletal) {
      const heldR = this.heldHand === 'right' || this.heldHand === 'both';
      const heldL = this.heldHand === 'left' || this.heldHand === 'both';
      const hasSavedPresets = Boolean(
        this.settings.handGesturePresets &&
          Object.keys(this.settings.handGesturePresets).length > 0
      );
      const hasNegativeR =
        autoRightScalar < -0.005 ||
        Math.min(
          this.liveRightHandPose.fingerBend,
          this.liveRightHandPose.thumbBend,
          this.liveRightHandPose.indexBend ?? 0,
          this.liveRightHandPose.middleBend ?? 0,
          this.liveRightHandPose.ringBend ?? 0,
          this.liveRightHandPose.pinkyBend ?? 0
        ) < -0.005;
      const hasNegativeL =
        autoLeftScalar < -0.005 ||
        Math.min(
          this.liveLeftHandPose.fingerBend,
          this.liveLeftHandPose.thumbBend,
          this.liveLeftHandPose.indexBend ?? 0,
          this.liveLeftHandPose.middleBend ?? 0,
          this.liveLeftHandPose.ringBend ?? 0,
          this.liveLeftHandPose.pinkyBend ?? 0
        ) < -0.005;
      if (rightExplicit || heldR || autoRightScalar > 0.35 || hasSavedPresets || hasNegativeR) {
        this.applySkeletalHandPose('right', this.liveRightHandPose);
      }
      if (leftExplicit || heldL || autoLeftScalar > 0.35 || hasSavedPresets || hasNegativeL) {
        this.applySkeletalHandPose('left', this.liveLeftHandPose);
      }
    }
  }

  public setWaveOverlay(active: boolean) {
    this.waveOverlayActive = active;
  }

  public setSeatedWave(active: boolean) {
    this.waveOverlayActive = active;
  }

  public setDrinkEpisodeDuration(seconds: number) {
    this.drinkEpisodeDuration = THREE.MathUtils.clamp(seconds, 5.5, 24.0);
  }

  public isDrinkPropVisible(): boolean {
    return this.drinkPropVisible;
  }

  public getDrinkSipWeight(): number {
    return this.drinkSipWeight;
  }

  public setRuntimeLogicPreset(
    cfg: { preset: CustomMotionPreset; elapsed: number; fadeSec?: number } | null
  ) {
    this.runtimeLogicPreset = cfg;
  }

  private getEffectiveWaveArm(): 'right' | 'left' | 'nod' {
    if (this.heldHand === 'both' || (this.hasRightHeldItem() && this.hasLeftHeldItem())) return 'nod';
    if (this.hasRightHeldItem() || this.lastSlot === 'drink') return 'left';
    return 'right';
  }

  private applyWaveOverlay(dt: number, forceActive = false) {
    const canOverlay =
      forceActive ||
      (this.waveOverlayActive &&
        !this.testOverride &&
        this.lastSlot !== 'sleep' &&
        this.lastSlot !== 'sitNodOff' &&
        this.lastSlot !== 'die' &&
        this.lastSlot !== 'dying');
    const target = canOverlay ? 1 : 0;
    const rate = target > this.waveOverlayBlend ? 7.5 : 5.5;
    this.waveOverlayBlend +=
      (target - this.waveOverlayBlend) * (1 - Math.exp(-rate * Math.max(0.001, dt)));
    if (this.waveOverlayBlend < 0.01) {
      this.waveOverlayBlend = 0;
      return;
    }

    this.waveOverlayPhase += Math.max(0.001, dt) * 7.4;
    const wave = Math.sin(this.waveOverlayPhase);
    const waveLag = Math.sin(this.waveOverlayPhase - 0.45);
    const b = this.waveOverlayBlend;
    const armChoice = this.getEffectiveWaveArm();

    if (armChoice === 'nod') {
      const headName = this.settings.boneMap.head;
      const headCap = headName ? this.allBones.get(headName) : undefined;
      if (headCap) {
        _qSavedArmA.copy(headCap.node.quaternion);
        this.applyCharSpacePose('head', -0.06 + wave * 0.12, 0.14, 0.08);
        headCap.node.quaternion.slerp(_qSavedArmA, 1 - b);
      }
      return;
    }

    const useLeft = armChoice === 'left';
    const upperRole: RigBoneRole = useLeft ? 'leftUpperArm' : 'rightUpperArm';
    const lowerRole: RigBoneRole = useLeft ? 'leftLowerArm' : 'rightLowerArm';
    const handRole: RigBoneRole = useLeft ? 'leftHand' : 'rightHand';
    const upperName = this.settings.boneMap[upperRole];
    const upperCap = upperName ? this.allBones.get(upperName) : undefined;
    const fallbackOut = useLeft ? 1 : -1;
    const outwardSign =
      upperCap && Math.abs(upperCap.charPosX) > 0.01 ? Math.sign(upperCap.charPosX) : fallbackOut;
    const relax = this.getArmRelaxRoll(upperRole, 'wave');

    if (upperCap) {
      _qSavedArmA.copy(upperCap.node.quaternion);
      // Raised outward/slightly-forward upper arm with warm shoulder wave rock
      this.applyCharSpacePose(
        upperRole,
        -0.14 + wave * 0.05,
        useLeft ? -0.22 : 0.22,
        relax + outwardSign * (1.24 + wave * 0.15),
        !useLeft
      );
      upperCap.node.quaternion.slerp(_qSavedArmA, 1 - b);
    }

    const lowerName = this.settings.boneMap[lowerRole];
    const lowerCap = lowerName ? this.allBones.get(lowerName) : undefined;
    if (lowerCap) {
      _qSavedArmB.copy(lowerCap.node.quaternion);
      // Upward elbow bend with bold, lively side-to-side forearm wave sweep (±27 deg)
      const waveCos = Math.cos(this.waveOverlayPhase);
      this.applyCharSpacePoseLiveParent(
        lowerRole,
        waveCos * 0.07,
        0,
        outwardSign * (Math.PI * 0.5 + wave * 0.46),
        !useLeft
      );
      lowerCap.node.quaternion.slerp(_qSavedArmB, 1 - b);
    }

    // Palm squarely outward/forward toward viewer, fingers pointing up, trailing wrist wag
    const handName = this.settings.boneMap[handRole];
    const handCap = handName ? this.allBones.get(handName) : undefined;
    if (handCap) {
      _qSavedHand.copy(handCap.node.quaternion);
      this.applyAnatomicalHandPose(useLeft ? 'left' : 'right', {
        twist: 1.54 + waveLag * 0.14,
        extend: 0.08 + wave * 0.08,
        radial: waveLag * 0.54,
      });
      handCap.node.quaternion.slerp(_qSavedHand, 1 - b);
    }
  }

  private applyHeadLookOverlay(dt: number, allowDuringOverride = false) {
    const safeDt = Math.max(0.001, dt);
    const isTestSuppress = Boolean(
      !allowDuringOverride && this.testOverride && this.testOverride.kind !== 'logicChainPreview'
    );
    const sipDamp = 1 - 0.82 * THREE.MathUtils.clamp(this.drinkSipWeight, 0, 1);
    const targetWeight = isTestSuppress ? 0 : this.headLookTargetWeight * sipDamp;
    const wAlpha = 1 - Math.exp(-5.5 * safeDt);
    const aAlpha = 1 - Math.exp(-6.5 * safeDt);
    this.headLookWeight += (targetWeight - this.headLookWeight) * wAlpha;
    this.headLookYaw += (this.headLookTargetYaw - this.headLookYaw) * aAlpha;
    this.headLookPitch += (this.headLookTargetPitch - this.headLookPitch) * aAlpha;

    if (this.headLookWeight < 0.006) return;
    const yaw = this.headLookYaw * this.headLookWeight;
    const pitch = this.headLookPitch * this.headLookWeight;
    if (Math.abs(yaw) < 0.002 && Math.abs(pitch) < 0.002) return;

    const neckName = this.settings.boneMap.neck;
    const headName = this.settings.boneMap.head;
    const neckCap = neckName ? this.allBones.get(neckName) : undefined;
    const headCap = headName ? this.allBones.get(headName) : undefined;
    if (!neckCap && !headCap) return;

    this.charRoot.updateWorldMatrix(true, false);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _qRootInv.copy(_qRootWorld).invert();

    const applyAdditiveLook = (cap: CapturedBone, role: 'neck' | 'head', frac: number) => {
      if (cap.node.parent) {
        cap.node.parent.updateWorldMatrix(true, false);
        cap.node.parent.getWorldQuaternion(_qParentLive);
        _qParentLive.premultiply(_qRootInv);
      } else {
        _qParentLive.identity();
      }
      _qParentLiveInv.copy(_qParentLive).invert();

      const roleInvert = this.settings.invertedRoles?.[role] ? -1 : 1;
      _qDeltaChar.identity();
      if (Math.abs(pitch * frac) > 0.0002) {
        _qStep.setFromAxisAngle(CHAR_X, pitch * frac * roleInvert);
        _qDeltaChar.premultiply(_qStep);
      }
      if (Math.abs(yaw * frac) > 0.0002) {
        _qStep.setFromAxisAngle(CHAR_Y, yaw * frac);
        _qDeltaChar.premultiply(_qStep);
      }
      _qDeltaLocal
        .copy(_qParentLiveInv)
        .multiply(_qDeltaChar)
        .multiply(_qParentLive);
      cap.node.quaternion.premultiply(_qDeltaLocal);
    };

    if (neckCap && headCap && neckCap !== headCap) {
      applyAdditiveLook(neckCap, 'neck', 0.32);
      applyAdditiveLook(headCap, 'head', 0.68);
    } else if (headCap) {
      applyAdditiveLook(headCap, 'head', 1.0);
    } else if (neckCap) {
      applyAdditiveLook(neckCap, 'neck', 1.0);
    }
  }

  private smoothLiveBoneQuaternions(dt: number, lambda = 16, forceWaveOverlay = false) {
    this.applyWaveOverlay(dt, forceWaveOverlay);
    this.applyHeadLookOverlay(dt);
    const safeDt = Math.max(0.001, dt);
    const alpha = 1 - Math.exp(-lambda * safeDt);
    this.allBones.forEach((b) => {
      if (!b.hasSmoothQuat) {
        b.smoothQuat.copy(b.node.quaternion);
        b.hasSmoothQuat = true;
      } else {
        b.smoothQuat.slerp(b.node.quaternion, alpha);
        b.node.quaternion.copy(b.smoothQuat);
      }
    });

    const hipsName = this.settings.boneMap.hips ?? this.resolvePresetBoneTarget('hips')?.node.name;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (hipsCap) {
      if (!this.hasSmoothHipsPos) {
        this.smoothHipsPos.copy(hipsCap.node.position);
        this.hasSmoothHipsPos = true;
      } else {
        const yAlpha = 1 - Math.exp(-Math.min(18, Math.max(10, lambda)) * safeDt);
        this.smoothHipsPos.lerp(hipsCap.node.position, yAlpha);
        hipsCap.node.position.copy(this.smoothHipsPos);
      }
    }
  }

  /**
   * Applies a character-space Euler delta [rxDeg, ryDeg, rzDeg] to any riggable bone by name.
   * When canonicalArmRestDeg is provided, upper arms automatically apply the rig's neutral
   * arm-hang coordinate-frame transform before the Euler rotation (zero A-pose pop during drag).
   */
  public applyCharSpaceBoneAngles(
    boneName: string,
    angles: BonePoseAngles,
    canonicalArmRestDeg?: number,
    isMixamoSource = false,
    slot: CustomClipSlot = 'idle',
    armFrameVersion?: number
  ) {
    const cap = this.allBones.get(boneName);
    if (!cap) return;
    const leftArmName = this.settings.boneMap.leftUpperArm;
    const rightArmName = this.settings.boneMap.rightUpperArm;
    const leftLowerName = this.settings.boneMap.leftLowerArm;
    const rightLowerName = this.settings.boneMap.rightLowerArm;
    const leftHandName = this.settings.boneMap.leftHand;
    const rightHandName = this.settings.boneMap.rightHand;
    const armRole: 'leftUpperArm' | 'rightUpperArm' | null =
      typeof canonicalArmRestDeg === 'number'
        ? cap.node.name === leftArmName
          ? 'leftUpperArm'
          : cap.node.name === rightArmName
          ? 'rightUpperArm'
          : null
        : null;
    const childArmSide: 'left' | 'right' | null =
      typeof canonicalArmRestDeg === 'number' &&
      (isMixamoSource || (armFrameVersion ?? 0) >= 2)
        ? cap.node.name === leftLowerName || cap.node.name === leftHandName
          ? 'left'
          : cap.node.name === rightLowerName || cap.node.name === rightHandName
          ? 'right'
          : null
        : null;
    const adaptRad = armRole
      ? this.computeCanonicalArmAdaptRad(armRole, canonicalArmRestDeg!, isMixamoSource, slot)
      : 0;
    const childConjRad = childArmSide
      ? this.computeCanonicalChildArmConjRad(
          childArmSide,
          canonicalArmRestDeg!,
          isMixamoSource,
          armFrameVersion,
          slot
        )
      : 0;

    const [rxDeg, ryDeg, rzDeg] = angles;
    if (
      Math.abs(rxDeg) < 0.05 &&
      Math.abs(ryDeg) < 0.05 &&
      Math.abs(rzDeg) < 0.05 &&
      Math.abs(adaptRad) < 0.002
    ) {
      cap.node.quaternion.copy(cap.restQuat);
      return;
    }
    _euler.set(
      THREE.MathUtils.degToRad(rxDeg),
      THREE.MathUtils.degToRad(ryDeg),
      THREE.MathUtils.degToRad(rzDeg),
      'XYZ'
    );
    _qDeltaChar.setFromEuler(_euler);
    if (Math.abs(adaptRad) > 0.002) {
      _qStep.setFromAxisAngle(CHAR_Z, adaptRad);
      _qDeltaChar.multiply(_qStep);
    } else if (childArmSide && Math.abs(childConjRad) > 0.002) {
      _qArmConj.setFromAxisAngle(CHAR_Z, childConjRad);
      _qArmConjInv.setFromAxisAngle(CHAR_Z, -childConjRad);
      _qDeltaChar.premultiply(_qArmConjInv).multiply(_qArmConj);
    }
    _qDeltaLocal
      .copy(cap.parentCharQuatInv)
      .multiply(_qDeltaChar)
      .multiply(cap.parentCharQuat);
    cap.node.quaternion.copy(_qDeltaLocal).multiply(cap.restQuat);
  }

  /**
   * Layers a character-space Euler delta [rxDeg, ryDeg, rzDeg] additively on top of
   * a bone's current live animated pose without resetting the rest of the skeleton.
   */
  public applyCharSpaceAdditiveBoneAngles(boneName: string, angles: BonePoseAngles) {
    const cap = this.resolvePresetBoneTarget(boneName);
    if (!cap) return;
    const [rxDeg, ryDeg, rzDeg] = angles;
    if (Math.abs(rxDeg) < 0.05 && Math.abs(ryDeg) < 0.05 && Math.abs(rzDeg) < 0.05) {
      return;
    }
    _euler.set(
      THREE.MathUtils.degToRad(rxDeg),
      THREE.MathUtils.degToRad(ryDeg),
      THREE.MathUtils.degToRad(rzDeg),
      'XYZ'
    );
    _qDeltaChar.setFromEuler(_euler);
    _qDeltaLocal
      .copy(cap.parentCharQuatInv)
      .multiply(_qDeltaChar)
      .multiply(cap.parentCharQuat);
    cap.node.quaternion.premultiply(_qDeltaLocal);
  }

  private resolvePresetBoneTarget(presetBoneName: string): CapturedBone | undefined {
    const direct = this.allBones.get(presetBoneName);
    if (direct) return direct;

    const lower = presetBoneName.toLowerCase();
    const lowerDirect = this.allBonesLower.get(lower);
    if (lowerDirect) return lowerDirect;

    // Role-based fallback if the preset was saved with canonical role keys or another rig's bone names
    const mappedByRole = this.settings.boneMap[presetBoneName as RigBoneRole];
    if (mappedByRole) {
      const cap = this.allBones.get(mappedByRole);
      if (cap) return cap;
    }

    const roleAlias: Record<string, RigBoneRole> = {
      hips: 'hips',
      pelvis: 'hips',
      monsterbodypivot: 'hips',
      monsterhips: 'hips',
      spine: 'spine',
      monstertorso: 'spine',
      chest: 'chest',
      monsterchest: 'chest',
      neck: 'neck',
      monsterneck_0_0: 'neck',
      head: 'head',
      monsterhead_0: 'head',
      leftshoulder: 'leftShoulder',
      leftclavicle: 'leftShoulder',
      leftupperarm: 'leftUpperArm',
      leftlowerarm: 'leftLowerArm',
      lefthand: 'leftHand',
      rightshoulder: 'rightShoulder',
      rightclavicle: 'rightShoulder',
      rightupperarm: 'rightUpperArm',
      rightlowerarm: 'rightLowerArm',
      righthand: 'rightHand',
      leftupperleg: 'leftUpperLeg',
      leftlowerleg: 'leftLowerLeg',
      leftfoot: 'leftFoot',
      rightupperleg: 'rightUpperLeg',
      rightlowerleg: 'rightLowerLeg',
      rightfoot: 'rightFoot',
    };
    const role = roleAlias[lower];
    if (role) {
      const mapped = this.settings.boneMap[role];
      if (mapped) {
        const cap = this.allBones.get(mapped);
        if (cap) return cap;
      }
      const canonicalCap = this.allBonesLower.get(role.toLowerCase());
      if (canonicalCap) return canonicalCap;
    }
    return undefined;
  }

  public getHipsHeightRef(): number {
    const hipsName = this.settings.boneMap.hips;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (hipsCap && Math.abs(hipsCap.charRestY) > 0.05) {
      return Math.abs(hipsCap.charRestY);
    }
    if (hipsCap && Math.abs(hipsCap.restPos.y) > 0.05) {
      return Math.abs(hipsCap.restPos.y);
    }
    return 0.72;
  }

  /**
   * Applies a complete pose snapshot map + optional hips vertical offset cleanly from bind pose.
   */
  public applyPoseSnapshot(
    bones: Record<string, BonePoseAngles>,
    hipsOffsetY = 0,
    hipsHeightRef?: number,
    canonicalArmRestDeg?: number,
    isMixamoSource = false,
    previewSlot?: CustomClipSlot,
    armFrameVersion?: number
  ) {
    this.resetToRestPose();
    const hasCanonical = typeof canonicalArmRestDeg === 'number';
    const leftArmName = this.settings.boneMap.leftUpperArm;
    const rightArmName = this.settings.boneMap.rightUpperArm;
    const appliedNames = new Set<string>();

    const snapshotSlot: CustomClipSlot = previewSlot ?? 'idle';
    for (const [boneName, angles] of Object.entries(bones)) {
      const cap = this.resolvePresetBoneTarget(boneName);
      if (!cap) continue;
      appliedNames.add(cap.node.name);
      this.applyCharSpaceBoneAngles(
        cap.node.name,
        angles,
        hasCanonical ? canonicalArmRestDeg : undefined,
        isMixamoSource,
        snapshotSlot,
        armFrameVersion
      );
    }

    if (hasCanonical) {
      if (leftArmName && !appliedNames.has(leftArmName)) {
        const lAdapt = this.computeCanonicalArmAdaptRad(
          'leftUpperArm',
          canonicalArmRestDeg!,
          isMixamoSource,
          snapshotSlot
        );
        if (Math.abs(lAdapt) > 0.002) {
          this.applyCharSpacePose('leftUpperArm', 0, 0, lAdapt, false);
        }
      }
      if (rightArmName && !appliedNames.has(rightArmName)) {
        const rAdapt = this.computeCanonicalArmAdaptRad(
          'rightUpperArm',
          canonicalArmRestDeg!,
          isMixamoSource,
          snapshotSlot
        );
        if (Math.abs(rAdapt) > 0.002) {
          this.applyCharSpacePose('rightUpperArm', 0, 0, rAdapt, true);
        }
      }
    }

    if (previewSlot) {
      this.applySlotDefaultHandOrientation(
        previewSlot,
        0,
        false,
        appliedNames,
        isMixamoSource || (armFrameVersion ?? 0) >= 2
      );
      if (previewSlot === 'rideHorse') {
        this.applyRideHorseHipSpread();
      }
    }

    if (Math.abs(hipsOffsetY) > 0.0005) {
      const hipsName = this.settings.boneMap.hips;
      const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
      if (hipsCap) {
        const targetRef = this.getHipsHeightRef();
        const scaleRatio =
          hipsHeightRef && hipsHeightRef > 0.05
            ? THREE.MathUtils.clamp(targetRef / hipsHeightRef, 0.35, 2.8)
            : 1;
        const scaledOffset = hipsOffsetY * scaleRatio;
        const clampedDeltaY = Math.max(-(targetRef - 0.05), scaledOffset);
        this.setHipsCharOffset(hipsCap, 0, clampedDeltaY, 0);
      }
    }
  }

  private applyRideHorseHipSpread() {
    const lLegName = this.settings.boneMap.leftUpperLeg;
    const rLegName = this.settings.boneMap.rightUpperLeg;
    const lLegCap = lLegName ? this.allBones.get(lLegName) : undefined;
    const rLegCap = rLegName ? this.allBones.get(rLegName) : undefined;
    if (lLegCap && rLegCap) {
      const spread = 0.11;
      lLegCap.node.position.x = lLegCap.restPos.x + spread;
      rLegCap.node.position.x = rLegCap.restPos.x - spread;
      lLegCap.node.position.z = lLegCap.restPos.z + 0.05;
      rLegCap.node.position.z = rLegCap.restPos.z + 0.05;
    }
  }

  /**
   * Evaluates a CustomMotionPreset at normalized time [0..1] directly onto the skeleton using SLERP,
   * automatically folding natural arm-hang clearance into uncustomized built-in / storybook presets
   * and respecting the free-hand wave rule when holding an object in the right hand.
   */
  public applyCustomPresetAtTime(
    preset: CustomMotionPreset,
    timeNorm: number,
    preserveRawKeyframes = false
  ) {
    this.resetToRestPose();
    const seg = resolveKeyframeSegment(preset, timeNorm);
    if (!seg) return;
    const { keyA, keyB, alpha } = seg;
    const appliedTargets = new Set<string>();
    const leftUpperNode = this.resolvePresetBoneTarget('leftUpperArm')?.node ?? null;
    const rightUpperNode = this.resolvePresetBoneTarget('rightUpperArm')?.node ?? null;
    const leftLowerNode = this.resolvePresetBoneTarget('leftLowerArm')?.node ?? null;
    const rightLowerNode = this.resolvePresetBoneTarget('rightLowerArm')?.node ?? null;
    const leftHandNode = this.resolvePresetBoneTarget('leftHand')?.node ?? null;
    const rightHandNode = this.resolvePresetBoneTarget('rightHand')?.node ?? null;
    const leftArmName = leftUpperNode?.name ?? this.settings.boneMap.leftUpperArm;
    const rightArmName = rightUpperNode?.name ?? this.settings.boneMap.rightUpperArm;
    const isMixamoSource =
      preset.sourceType === 'mixamo' ||
      Boolean(preset.tags?.some((t) => t.toLowerCase() === 'mixamo'));
    const isLegacyBuiltin = isLegacyBuiltinCanonicalPreset(preset);
    const shouldMirrorWaveLeft =
      preset.slot === 'wave' && this.heldHand === 'right';

    // All canonical presets (Mixamo imports, built-in/storybook skills, and newly created
    // humanoid presets) operate in one shared natural arms-down coordinate space in BOTH
    // Play Mode and Motion Maker preview — with zero heuristic tapering.
    // Legacy hand-keyframed `custom` presets without `canonicalArmRestDeg` stay untouched.
    const effectiveCanonicalArmRestDeg =
      typeof preset.canonicalArmRestDeg === 'number'
        ? preset.canonicalArmRestDeg
        : isLegacyBuiltin
        ? 0
        : undefined;
    const hasCanonicalArmRest = typeof effectiveCanonicalArmRestDeg === 'number';
    const conjugateChildArmFrames =
      hasCanonicalArmRest && (isMixamoSource || (preset.armFrameVersion ?? 0) >= 2);
    const useNeutralDefaultHands =
      isMixamoSource ||
      (preset.armFrameVersion ?? 0) >= 2 ||
      preset.sourceFormat === 'fbx' ||
      preset.sourceFormat === 'glb';

    const applyFoldedArmRelaxIfNeeded = (
      cap: CapturedBone,
      qDeltaChar: THREE.Quaternion
    ) => {
      if (!hasCanonicalArmRest) return;
      const isLeftUpper = cap.node === leftUpperNode || cap.node.name === leftArmName;
      const isRightUpper = cap.node === rightUpperNode || cap.node.name === rightArmName;
      if (isLeftUpper || isRightUpper) {
        const role: 'leftUpperArm' | 'rightUpperArm' = isLeftUpper
          ? 'leftUpperArm'
          : 'rightUpperArm';

        const adaptRad = this.computeCanonicalArmAdaptRad(
          role,
          effectiveCanonicalArmRestDeg!,
          isMixamoSource,
          preset.slot
        );
        if (Math.abs(adaptRad) > 0.002) {
          // Right-multiply CHAR_Z bind-to-neutral frame conversion BEFORE the keyframe rotation
          // so forward/back swing and overhead raises never collapse into axial twist or A-pose.
          _qStep.setFromAxisAngle(CHAR_Z, adaptRad);
          qDeltaChar.multiply(_qStep);
        }
        return;
      }

      if (!conjugateChildArmFrames) return;
      const isLeftChild = cap.node === leftLowerNode || cap.node === leftHandNode;
      const isRightChild = cap.node === rightLowerNode || cap.node === rightHandNode;
      if (!isLeftChild && !isRightChild) return;
      const conjRad = this.computeCanonicalChildArmConjRad(
        isLeftChild ? 'left' : 'right',
        effectiveCanonicalArmRestDeg!,
        isMixamoSource,
        preset.armFrameVersion,
        preset.slot
      );
      if (Math.abs(conjRad) > 0.002) {
        _qArmConj.setFromAxisAngle(CHAR_Z, conjRad);
        _qArmConjInv.setFromAxisAngle(CHAR_Z, -conjRad);
        qDeltaChar.premultiply(_qArmConjInv).multiply(_qArmConj);
      }
    };

    const resolveBoneKeyWithHandRule = (name: string): string => {
      if (!shouldMirrorWaveLeft) return name;
      if (name === rightArmName || /right.*upper.*arm|rightarm/i.test(name)) {
        return leftArmName ?? 'leftUpperArm';
      }
      if (name === this.settings.boneMap.rightLowerArm || /right.*(lower.*arm|forearm)/i.test(name)) {
        return this.settings.boneMap.leftLowerArm ?? 'leftLowerArm';
      }
      if (name === leftArmName || /left.*upper.*arm|leftarm/i.test(name)) {
        return rightArmName ?? 'rightUpperArm';
      }
      if (name === this.settings.boneMap.leftLowerArm || /left.*(lower.*arm|forearm)/i.test(name)) {
        return this.settings.boneMap.rightLowerArm ?? 'rightLowerArm';
      }
      return name;
    };

    const adjustAnglesForMirror = (name: string, ang: BonePoseAngles): BonePoseAngles => {
      if (!shouldMirrorWaveLeft) return ang;
      if (/left|right/i.test(name)) {
        return [ang[0], -ang[1], -ang[2]];
      }
      return ang;
    };

    // Collect union of bones present in either bracketing keyframe
    for (const [rawName, rawAnglesA] of Object.entries(keyA.bones)) {
      const targetName = resolveBoneKeyWithHandRule(rawName);
      const cap = this.resolvePresetBoneTarget(targetName);
      if (!cap) continue;
      appliedTargets.add(cap.node.name);
      const anglesA = adjustAnglesForMirror(rawName, rawAnglesA);
      const rawAnglesB = keyB.bones[rawName];
      const anglesB = rawAnglesB ? adjustAnglesForMirror(rawName, rawAnglesB) : undefined;
      _eulerA.set(
        THREE.MathUtils.degToRad(anglesA[0]),
        THREE.MathUtils.degToRad(anglesA[1]),
        THREE.MathUtils.degToRad(anglesA[2]),
        'XYZ'
      );
      _qPoseA.setFromEuler(_eulerA);
      if (anglesB) {
        _eulerB.set(
          THREE.MathUtils.degToRad(anglesB[0]),
          THREE.MathUtils.degToRad(anglesB[1]),
          THREE.MathUtils.degToRad(anglesB[2]),
          'XYZ'
        );
        _qPoseB.setFromEuler(_eulerB);
      } else {
        _qPoseB.identity();
      }
      slerpWithOvershoot(_qDeltaChar, _qPoseA, _qPoseB, alpha);
      applyFoldedArmRelaxIfNeeded(cap, _qDeltaChar);
      _qDeltaLocal
        .copy(cap.parentCharQuatInv)
        .multiply(_qDeltaChar)
        .multiply(cap.parentCharQuat);
      cap.node.quaternion.copy(_qDeltaLocal).multiply(cap.restQuat);
    }

    for (const [rawName, rawAnglesB] of Object.entries(keyB.bones)) {
      if (rawName in keyA.bones) continue;
      const targetName = resolveBoneKeyWithHandRule(rawName);
      const cap = this.resolvePresetBoneTarget(targetName);
      if (!cap || appliedTargets.has(cap.node.name)) continue;
      appliedTargets.add(cap.node.name);
      const anglesB = adjustAnglesForMirror(rawName, rawAnglesB);
      _qPoseA.identity();
      _eulerB.set(
        THREE.MathUtils.degToRad(anglesB[0]),
        THREE.MathUtils.degToRad(anglesB[1]),
        THREE.MathUtils.degToRad(anglesB[2]),
        'XYZ'
      );
      _qPoseB.setFromEuler(_eulerB);
      slerpWithOvershoot(_qDeltaChar, _qPoseA, _qPoseB, alpha);
      applyFoldedArmRelaxIfNeeded(cap, _qDeltaChar);
      _qDeltaLocal
        .copy(cap.parentCharQuatInv)
        .multiply(_qDeltaChar)
        .multiply(cap.parentCharQuat);
      cap.node.quaternion.copy(_qDeltaLocal).multiply(cap.restQuat);
    }

    // Ensure canonical neutral arm hang on unkeyed upper arms
    if (hasCanonicalArmRest) {
      if (leftArmName && !appliedTargets.has(leftArmName)) {
        const lAdapt = this.computeCanonicalArmAdaptRad(
          'leftUpperArm',
          effectiveCanonicalArmRestDeg!,
          isMixamoSource,
          preset.slot
        );
        if (Math.abs(lAdapt) > 0.002) {
          this.applyCharSpacePose('leftUpperArm', 0, 0, lAdapt, false);
        }
      }
      if (rightArmName && !appliedTargets.has(rightArmName)) {
        const rAdapt = this.computeCanonicalArmAdaptRad(
          'rightUpperArm',
          effectiveCanonicalArmRestDeg!,
          isMixamoSource,
          preset.slot
        );
        if (Math.abs(rAdapt) > 0.002) {
          this.applyCharSpacePose('rightUpperArm', 0, 0, rAdapt, true);
        }
      }
    }

    // If waving left because right hand is holding a prop/tool, keep right arm in chest carry pose
    if (shouldMirrorWaveLeft) {
      const rRelax = this.getArmRelaxRoll('rightUpperArm', preset.slot);
      this.applyCharSpacePose('rightUpperArm', -0.28, 0.18, rRelax * 0.85, true);
      this.applyCharSpacePose('rightLowerArm', -1.28, 0.22, 0.06, true);
    }
    // Always apply anatomical default hand orientation for any unkeyed hand bones (never overrides keyed hands)
    this.applySlotDefaultHandOrientation(
      preset.slot,
      timeNorm,
      shouldMirrorWaveLeft,
      appliedTargets,
      useNeutralDefaultHands
    );

    // Sample optional sparse keyframe sculpted hand poses (works for custom & Mixamo-imported motions)
    const sampledHandPoses = sampleMotionHandPosesAtTime(preset, timeNorm);
    if (sampledHandPoses) {
      this.activePresetHandPoses = shouldMirrorWaveLeft
        ? { right: sampledHandPoses.left, left: sampledHandPoses.right }
        : sampledHandPoses;
    } else {
      this.activePresetHandPoses = null;
    }

    if (preset.slot === 'rideHorse') {
      this.applyRideHorseHipSpread();
    }
    const hipsY = THREE.MathUtils.lerp(keyA.hipsOffsetY ?? 0, keyB.hipsOffsetY ?? 0, alpha);
    if (Math.abs(hipsY) > 0.0005) {
      const hipsName =
        this.settings.boneMap.hips ??
        this.resolvePresetBoneTarget('hips')?.node.name;
      const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
      if (hipsCap) {
        const targetRef = this.getHipsHeightRef();
        const scaleRatio =
          preset.hipsHeightRef && preset.hipsHeightRef > 0.05
            ? THREE.MathUtils.clamp(targetRef / preset.hipsHeightRef, 0.35, 2.8)
            : 1;
        const scaledY = hipsY * scaleRatio;
        const minAllowCharY = preset.slot === 'dying' || preset.slot === 'sleep' || preset.slot === 'knockdown'
          ? 0.04
          : Math.max(0.06, targetRef * 0.12);
        const clampedDeltaY = Math.max(minAllowCharY - targetRef, scaledY);
        this.setHipsCharOffset(hipsCap, 0, clampedDeltaY, 0);
      }
    }
    const isGroundedStandingSlot =
      preset.slot === 'idle' ||
      preset.slot === 'wave' ||
      preset.slot === 'talk' ||
      preset.slot === 'dance' ||
      preset.slot === 'sweep' ||
      preset.slot === 'rake' ||
      preset.slot === 'hoe' ||
      preset.slot === 'waterGarden' ||
      preset.slot === 'tinker' ||
      preset.slot === 'eat' ||
      preset.slot === 'drink' ||
      preset.slot === 'lookAround' ||
      preset.slot === 'warmUp' ||
      preset.slot === 'listenNod' ||
      preset.slot === 'greetBow' ||
      preset.slot === 'chopWood' ||
      preset.slot === 'pickFruit';
    if (!preserveRawKeyframes && isGroundedStandingSlot && (preset.slot === 'dance' || Math.abs(hipsY) < 0.05)) {
      this.pinFeetToGround();
    }
  }

  /**
   * Captures the character's current live bone rotations back into a serializable BonePoseAngles map.
   * When `canonicalArmRestDeg` is provided, strips off the rig's neutral arm-hang frame adaptation
   * on upper arms so re-applying the captured keyframe never double-rotates the shoulders.
   */
  public captureCurrentCharSpacePose(
    canonicalArmRestDeg?: number,
    isMixamoSource = false,
    armFrameVersion?: number
  ): {
    bones: Record<string, BonePoseAngles>;
    hipsOffsetY: number;
  } {
    const bones: Record<string, BonePoseAngles> = {};
    const leftArmName = this.settings.boneMap.leftUpperArm;
    const rightArmName = this.settings.boneMap.rightUpperArm;
    const leftLowerName = this.settings.boneMap.leftLowerArm;
    const rightLowerName = this.settings.boneMap.rightLowerArm;
    const leftHandName = this.settings.boneMap.leftHand;
    const rightHandName = this.settings.boneMap.rightHand;
    const hasCanonical = typeof canonicalArmRestDeg === 'number';
    const conjugateChildArm = hasCanonical && (isMixamoSource || (armFrameVersion ?? 0) >= 2);

    this.allBones.forEach((cap, name) => {
      _qDeltaLocal.copy(cap.node.quaternion).multiply(cap.restQuatInv);
      _qDeltaChar
        .copy(cap.parentCharQuat)
        .multiply(_qDeltaLocal)
        .multiply(cap.parentCharQuatInv);
      if (hasCanonical && (name === leftArmName || name === rightArmName)) {
        const role: 'leftUpperArm' | 'rightUpperArm' =
          name === leftArmName ? 'leftUpperArm' : 'rightUpperArm';
        const adaptRad = this.computeCanonicalArmAdaptRad(
          role,
          canonicalArmRestDeg!,
          isMixamoSource
        );
        if (Math.abs(adaptRad) > 0.002) {
          // Since playback computes qDeltaChar_live = qKey * qAdapt, recover qKey = qDeltaChar_live * qAdapt^-1
          _qStep.setFromAxisAngle(CHAR_Z, -adaptRad);
          _qDeltaChar.multiply(_qStep);
        }
      } else if (
        conjugateChildArm &&
        (name === leftLowerName ||
          name === leftHandName ||
          name === rightLowerName ||
          name === rightHandName)
      ) {
        const role: 'leftUpperArm' | 'rightUpperArm' =
          name === leftLowerName || name === leftHandName ? 'leftUpperArm' : 'rightUpperArm';
        const adaptRad = this.computeCanonicalArmAdaptRad(
          role,
          canonicalArmRestDeg!,
          isMixamoSource
        );
        if (Math.abs(adaptRad) > 0.002) {
          _qArmConj.setFromAxisAngle(CHAR_Z, adaptRad);
          _qArmConjInv.setFromAxisAngle(CHAR_Z, -adaptRad);
          _qDeltaChar.premultiply(_qArmConj).multiply(_qArmConjInv);
        }
      }
      _euler.setFromQuaternion(_qDeltaChar, 'XYZ');
      const rx = roundHalfDeg(THREE.MathUtils.radToDeg(_euler.x));
      const ry = roundHalfDeg(THREE.MathUtils.radToDeg(_euler.y));
      const rz = roundHalfDeg(THREE.MathUtils.radToDeg(_euler.z));
      if (Math.abs(rx) >= 0.5 || Math.abs(ry) >= 0.5 || Math.abs(rz) >= 0.5) {
        bones[name] = [rx, ry, rz];
      }
    });

    let hipsOffsetY = 0;
    const hipsName = this.settings.boneMap.hips;
    const hipsCap = hipsName ? this.allBones.get(hipsName) : undefined;
    if (hipsCap) {
      this.charRoot.updateWorldMatrix(true, true);
      _matRootInv.copy(this.charRoot.matrixWorld).invert();
      hipsCap.node.getWorldPosition(_footProbe).applyMatrix4(_matRootInv);
      hipsOffsetY = Math.round((_footProbe.y - hipsCap.charRestY) * 1000) / 1000;
    }
    return { bones, hipsOffsetY };
  }

  /**
   * Computes world-space position & orientation for a 3D rotation gizmo attached to a bone.
   */
  public getBoneGizmoWorldTransform(
    boneName: string,
    angles: BonePoseAngles,
    outPos: THREE.Vector3,
    outQuat: THREE.Quaternion
  ): boolean {
    const cap = this.allBones.get(boneName);
    if (!cap) return false;
    this.charRoot.updateWorldMatrix(true, true);
    cap.node.getWorldPosition(outPos);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _euler.set(
      THREE.MathUtils.degToRad(angles[0]),
      THREE.MathUtils.degToRad(angles[1]),
      THREE.MathUtils.degToRad(angles[2]),
      'XYZ'
    );
    _qDeltaChar.setFromEuler(_euler);
    outQuat.copy(_qRootWorld).multiply(_qDeltaChar);
    return true;
  }

  /**
   * Converts a 3D rotation gizmo's world quaternion back into character-space [rxDeg, ryDeg, rzDeg].
   */
  public computeAnglesFromGizmoWorldQuat(gizmoWorldQuat: THREE.Quaternion): BonePoseAngles {
    this.charRoot.updateWorldMatrix(true, false);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _qRootInv.copy(_qRootWorld).invert();
    _qDeltaChar.copy(_qRootInv).multiply(gizmoWorldQuat);
    _euler.setFromQuaternion(_qDeltaChar, 'XYZ');
    return [
      THREE.MathUtils.clamp(roundHalfDeg(THREE.MathUtils.radToDeg(_euler.x)), -175, 175),
      THREE.MathUtils.clamp(roundHalfDeg(THREE.MathUtils.radToDeg(_euler.y)), -175, 175),
      THREE.MathUtils.clamp(roundHalfDeg(THREE.MathUtils.radToDeg(_euler.z)), -175, 175),
    ];
  }

  /**
   * Finds the nearest riggable bone to a 3D world-space hit point (e.g. clicking directly on the mesh).
   */
  public findNearestBoneToWorldPoint(worldPoint: THREE.Vector3, maxDistance = 0.55): string | null {
    this.charRoot.updateWorldMatrix(true, true);
    let bestName: string | null = null;
    let bestDistSq = maxDistance * maxDistance;

    // Prefer major body bones over tiny finger/end-tip bones if nearly equidistant
    this.allBones.forEach((cap, name) => {
      if (/end|tip|leaf|thumb|index|middle|ring|pinky|toe|eye|jaw|hair/i.test(name)) return;
      cap.node.getWorldPosition(_bonePosA);
      const dSq = _bonePosA.distanceToSquared(worldPoint);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestName = name;
      }
    });

    if (bestName) return bestName;

    // Fallback: include all bones
    this.allBones.forEach((cap, name) => {
      cap.node.getWorldPosition(_bonePosA);
      const dSq = _bonePosA.distanceToSquared(worldPoint);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestName = name;
      }
    });
    return bestName;
  }

  /**
   * Computes world-space bone segment pairs and joint coordinates for an arbitrary pose snapshot
   * (used to render the 3D Start-Pose Ghost Skeleton loop guide without disturbing the live pose).
   */
  public computePoseSkeletonSegments(
    bones: Record<string, BonePoseAngles>,
    hipsOffsetY = 0,
    canonicalArmRestDeg?: number,
    isMixamoSource = false
  ): { linePositions: number[]; jointPositions: number[] } {
    // Save live transforms
    const saved = new Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>();
    this.allBones.forEach((cap, name) => {
      saved.set(name, {
        q: cap.node.quaternion.clone(),
        p: cap.node.position.clone(),
      });
    });

    // Apply reference pose and compute world positions
    this.applyPoseSnapshot(bones, hipsOffsetY, undefined, canonicalArmRestDeg, isMixamoSource);
    this.charRoot.updateWorldMatrix(true, true);

    const linePositions: number[] = [];
    const jointPositions: number[] = [];

    this.allBones.forEach((cap, name) => {
      if (/thumb|index|middle|ring|pinky|eye|hair|jaw/i.test(name)) return;
      cap.node.getWorldPosition(_bonePosA);
      jointPositions.push(_bonePosA.x, _bonePosA.y, _bonePosA.z);
      if (cap.node.parent && this.allBones.has(cap.node.parent.name)) {
        cap.node.parent.getWorldPosition(_bonePosB);
        linePositions.push(
          _bonePosB.x,
          _bonePosB.y,
          _bonePosB.z,
          _bonePosA.x,
          _bonePosA.y,
          _bonePosA.z
        );
      }
    });

    // Restore live transforms immediately
    this.allBones.forEach((cap, name) => {
      const s = saved.get(name);
      if (s) {
        cap.node.quaternion.copy(s.q);
        cap.node.position.copy(s.p);
      }
    });
    this.charRoot.updateWorldMatrix(true, true);

    return { linePositions, jointPositions };
  }

  private computeHipsParentLocalDelta(
    hipsCap: CapturedBone,
    dxChar: number,
    dyChar: number,
    dzChar: number,
    out: THREE.Vector3
  ): THREE.Vector3 {
    this.charRoot.updateWorldMatrix(true, false);
    _hipsOriginWorld.set(0, 0, 0).applyMatrix4(this.charRoot.matrixWorld);
    out.set(dxChar, dyChar, dzChar).applyMatrix4(this.charRoot.matrixWorld);
    if (hipsCap.node.parent) {
      hipsCap.node.parent.updateWorldMatrix(true, false);
      _matParentInv.copy(hipsCap.node.parent.matrixWorld).invert();
      _hipsOriginWorld.applyMatrix4(_matParentInv);
      out.applyMatrix4(_matParentInv);
    }
    return out.sub(_hipsOriginWorld);
  }

  private setHipsCharOffset(
    hipsCap: CapturedBone,
    dxChar: number,
    dyChar: number,
    dzChar: number
  ) {
    this.computeHipsParentLocalDelta(hipsCap, dxChar, dyChar, dzChar, _hipsShiftVec);
    hipsCap.node.position.copy(hipsCap.restPos).add(_hipsShiftVec);
  }

  private addHipsCharOffset(
    hipsCap: CapturedBone,
    dxChar: number,
    dyChar: number,
    dzChar: number
  ) {
    this.computeHipsParentLocalDelta(hipsCap, dxChar, dyChar, dzChar, _hipsShiftVec);
    hipsCap.node.position.add(_hipsShiftVec);
  }

  private shiftHipsCharY(hipsCap: CapturedBone, deltaCharY: number) {
    this.setHipsCharOffset(hipsCap, 0, deltaCharY, 0);
  }

  /**
   * Applies a character-space delta rotation (pitchX = forward/back, yawY = turn, rollZ = side raise/lower)
   * onto a captured bone's bind pose in a way that works regardless of Blender/Mixamo/Tripo bone roll!
   */
  private applyCharSpacePose(
    role: RigBoneRole,
    pitchX: number,
    yawY: number,
    rollZ: number,
    isRightSide = false
  ) {
    const boneName = this.settings.boneMap[role];
    if (!boneName) return;
    const cap = this.allBones.get(boneName);
    if (!cap) return;

    const swingAxis = this.settings.limbSwingAxis;
    const roleInvert = this.settings.invertedRoles?.[role] ? -1 : 1;
    const mirrorSwing = (this.settings.mirrorLimbSwing && isRightSide ? -1 : 1) * roleInvert;

    if (swingAxis === 'auto') {
      // Build character-space delta quaternion: pitch around +X, yaw around +Y, roll around +Z
      _qDeltaChar.identity();
      if (Math.abs(rollZ) > 0.0001) {
        _qStep.setFromAxisAngle(CHAR_Z, rollZ * roleInvert);
        _qDeltaChar.premultiply(_qStep);
      }
      if (Math.abs(pitchX) > 0.0001) {
        _qStep.setFromAxisAngle(CHAR_X, pitchX * mirrorSwing);
        _qDeltaChar.premultiply(_qStep);
      }
      if (Math.abs(yawY) > 0.0001) {
        _qStep.setFromAxisAngle(CHAR_Y, yawY);
        _qDeltaChar.premultiply(_qStep);
      }

      // Convert character-space delta into parent-local delta: parentInv * Q_char * parent
      _qDeltaLocal
        .copy(cap.parentCharQuatInv)
        .multiply(_qDeltaChar)
        .multiply(cap.parentCharQuat);

      cap.node.quaternion.copy(_qDeltaLocal).multiply(cap.restQuat);
    } else {
      // Explicit local-axis override mode for exotic rigs
      axisFromSetting(swingAxis, _axisVec);
      _qDeltaLocal.setFromAxisAngle(_axisVec, pitchX * mirrorSwing);
      if (Math.abs(rollZ) > 0.0001) {
        // Orthogonal roll axis relative to chosen swing axis
        const alt = swingAxis.includes('z') ? CHAR_X : CHAR_Z;
        _qStep.setFromAxisAngle(alt, rollZ);
        _qDeltaLocal.multiply(_qStep);
      }
      if (Math.abs(yawY) > 0.0001) {
        _qStep.setFromAxisAngle(CHAR_Y, yawY);
        _qDeltaLocal.multiply(_qStep);
      }
      cap.node.quaternion.copy(cap.restQuat).multiply(_qDeltaLocal);
    }
  }

  /**
   * Applies a character-space delta onto a child bone (such as lower arm) using its parent's
   * LIVE animated orientation so elbow bends work cleanly regardless of upper-arm twist/relaxation.
   */
  private applyCharSpacePoseLiveParent(
    role: RigBoneRole,
    pitchX: number,
    yawY: number,
    rollZ: number,
    isRightSide = false
  ) {
    if (this.settings.limbSwingAxis !== 'auto') {
      this.applyCharSpacePose(role, pitchX, yawY, rollZ, isRightSide);
      return;
    }
    const boneName = this.settings.boneMap[role];
    if (!boneName) return;
    const cap = this.allBones.get(boneName);
    if (!cap) return;

    this.charRoot.updateWorldMatrix(true, false);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _qRootInv.copy(_qRootWorld).invert();

    if (cap.node.parent) {
      cap.node.parent.updateWorldMatrix(true, false);
      cap.node.parent.getWorldQuaternion(_qParentLive);
      _qParentLive.premultiply(_qRootInv);
    } else {
      _qParentLive.identity();
    }
    _qParentLiveInv.copy(_qParentLive).invert();

    const roleInvert = this.settings.invertedRoles?.[role] ? -1 : 1;
    _qDeltaChar.identity();
    if (Math.abs(rollZ) > 0.0001) {
      _qStep.setFromAxisAngle(CHAR_Z, rollZ * roleInvert);
      _qDeltaChar.premultiply(_qStep);
    }
    if (Math.abs(pitchX) > 0.0001) {
      _qStep.setFromAxisAngle(CHAR_X, pitchX * roleInvert);
      _qDeltaChar.premultiply(_qStep);
    }
    if (Math.abs(yawY) > 0.0001) {
      _qStep.setFromAxisAngle(CHAR_Y, yawY);
      _qDeltaChar.premultiply(_qStep);
    }

    _qDeltaLocal
      .copy(_qParentLiveInv)
      .multiply(_qDeltaChar)
      .multiply(_qParentLive);

    cap.node.quaternion.copy(_qDeltaLocal).multiply(cap.restQuat);
  }

  /**
   * Applies a character-space orientation delta directly onto a bone's REST character orientation,
   * decoupling it from its parent's live rotation (so legs track straight forward without inheriting
   * pelvis yaw/roll side-to-side foot slide, and planted feet remain flat on the ground).
   */
  private applyCharSpacePoseDecoupled(
    role: RigBoneRole,
    pitchX: number,
    yawY: number,
    rollZ: number,
    isRightSide = false
  ) {
    if (this.settings.limbSwingAxis !== 'auto') {
      this.applyCharSpacePose(role, pitchX, yawY, rollZ, isRightSide);
      return;
    }
    const boneName = this.settings.boneMap[role];
    if (!boneName) return;
    const cap = this.allBones.get(boneName);
    if (!cap) return;

    this.charRoot.updateWorldMatrix(true, false);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _qRootInv.copy(_qRootWorld).invert();

    if (cap.node.parent) {
      cap.node.parent.updateWorldMatrix(true, false);
      cap.node.parent.getWorldQuaternion(_qParentLive);
      _qParentLive.premultiply(_qRootInv);
    } else {
      _qParentLive.identity();
    }
    _qParentLiveInv.copy(_qParentLive).invert();

    const roleInvert = this.settings.invertedRoles?.[role] ? -1 : 1;
    const mirrorSwing = (this.settings.mirrorLimbSwing && isRightSide ? -1 : 1) * roleInvert;
    _qDeltaChar.identity();
    if (Math.abs(rollZ) > 0.0001) {
      _qStep.setFromAxisAngle(CHAR_Z, rollZ * roleInvert);
      _qDeltaChar.premultiply(_qStep);
    }
    if (Math.abs(pitchX) > 0.0001) {
      _qStep.setFromAxisAngle(CHAR_X, pitchX * mirrorSwing);
      _qDeltaChar.premultiply(_qStep);
    }
    if (Math.abs(yawY) > 0.0001) {
      _qStep.setFromAxisAngle(CHAR_Y, yawY);
      _qDeltaChar.premultiply(_qStep);
    }

    _qDeltaLocal
      .copy(_qParentLiveInv)
      .multiply(_qDeltaChar)
      .multiply(cap.parentCharQuat);

    cap.node.quaternion.copy(_qDeltaLocal).multiply(cap.restQuat);
  }

  /**
   * Aligns a limb segment (from `role` to `childRole`) to point along an exact character-space
   * direction vector regardless of A-pose / T-pose bind spread or bone roll.
   */
  private aimLimbSegmentCharDir(
    role: RigBoneRole,
    childRole: RigBoneRole,
    targetDirX: number,
    targetDirY: number,
    targetDirZ: number,
    axialTwistRad = 0
  ) {
    const boneName = this.settings.boneMap[role];
    const childName = this.settings.boneMap[childRole];
    if (!boneName || !childName) return;
    const cap = this.allBones.get(boneName);
    const childCap = this.allBones.get(childName);
    if (!cap || !childCap) return;

    _aimRestDir.copy(childCap.charRestPos).sub(cap.charRestPos);
    if (_aimRestDir.lengthSq() < 1e-6) return;
    _aimRestDir.normalize();

    _aimTargetDir.set(targetDirX, targetDirY, targetDirZ);
    if (_aimTargetDir.lengthSq() < 1e-6) return;
    _aimTargetDir.normalize();

    // First drop from A/T-pose bind direction straight down (0, -1, 0) without axial twist,
    // then pitch forward from -Y and yaw around +Y so elbow creases and thumbs stay anatomically aligned.
    if (_aimRestDir.y < 0.92) {
      _qAimDrop.setFromUnitVectors(_aimRestDir, _aimDown);
      const horizLen = Math.hypot(_aimTargetDir.x, _aimTargetDir.z);
      if (horizLen > 1e-4) {
        const pitchFromDown = Math.atan2(horizLen, -_aimTargetDir.y);
        const yawFromFwd = Math.atan2(_aimTargetDir.x, _aimTargetDir.z);
        _qAimFromDown.setFromAxisAngle(CHAR_X, -pitchFromDown);
        _qStep.setFromAxisAngle(CHAR_Y, yawFromFwd);
        _qAimFromDown.premultiply(_qStep);
      } else {
        _qAimFromDown.setFromUnitVectors(_aimDown, _aimTargetDir);
      }
      _qAimTotal.copy(_qAimFromDown).multiply(_qAimDrop);
    } else {
      _qAimTotal.setFromUnitVectors(_aimRestDir, _aimTargetDir);
    }

    if (Math.abs(axialTwistRad) > 1e-4) {
      _qAimTwist.setFromAxisAngle(_aimTargetDir, axialTwistRad);
      _qAimTotal.premultiply(_qAimTwist);
    }

    this.charRoot.updateWorldMatrix(true, false);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _qRootInv.copy(_qRootWorld).invert();

    if (cap.node.parent) {
      cap.node.parent.updateWorldMatrix(true, false);
      cap.node.parent.getWorldQuaternion(_qParentLive);
      _qParentLive.premultiply(_qRootInv);
    } else {
      _qParentLive.identity();
    }
    _qParentLiveInv.copy(_qParentLive).invert();

    _qDeltaLocal
      .copy(_qParentLiveInv)
      .multiply(_qAimTotal)
      .multiply(cap.parentCharQuat);

    cap.node.quaternion.copy(_qDeltaLocal).multiply(cap.restQuat);
  }

  private getArmRelaxRoll(
    role: 'leftUpperArm' | 'rightUpperArm',
    slot: CustomClipSlot,
    extraSpreadDeg = 0
  ): number {
    const activeSpreadDeg = this.resolveActiveArmSpreadDeg(slot);
    const effectiveSpread =
      extraSpreadDeg > 0 && this.settings.armRelaxAngle > 0
        ? Math.max(activeSpreadDeg, Math.min(this.settings.armRelaxAngle + 24, activeSpreadDeg + extraSpreadDeg))
        : activeSpreadDeg + extraSpreadDeg;
    const netLowerDeg = this.settings.armRelaxAngle - effectiveSpread;
    if (Math.abs(netLowerDeg) < 0.25) return 0;
    const rad = THREE.MathUtils.degToRad(netLowerDeg);
    const boneName = this.settings.boneMap[role];
    const cap = boneName ? this.allBones.get(boneName) : undefined;
    // Lower arm toward hips based on its character-space X side (+X lowers via -Z, -X lowers via +Z)
    const naturalSign = cap && Math.abs(cap.charPosX) > 0.01 ? -Math.sign(cap.charPosX) : role === 'leftUpperArm' ? -1 : 1;
    if (!this.settings.mirrorArmRelax && role === 'rightUpperArm') {
      return -naturalSign * rad;
    }
    return naturalSign * rad;
  }

  /**
   * Applies additive upper-arm clearance on top of embedded AnimationMixer clips,
   * inheriting rest arm clearance when no separate walk/action spread is set and layering
   * any per-slot Motion Maker armSideOffsetDeg cleanly on top.
   */
  public applyPostClipAdjustments(slot: CustomClipSlot = 'walk', dt = 0.016) {
    const slotTuning = resolveSlotMotionTuning(this.settings, slot);
    const spreadDeg = this.resolveActiveArmSpreadDeg(slot) + slotTuning.armSideOffsetDeg;
    const roles: ('leftUpperArm' | 'rightUpperArm')[] = ['leftUpperArm', 'rightUpperArm'];

    // Restore prior base quaternion first if mixer did not overwrite the bone (e.g. paused or no arm track)
    const restoreIfUnchanged = (cap: CapturedBone) => {
      if (cap.hasPostClipQuat) {
        const dot = Math.abs(cap.node.quaternion.dot(cap.postClipQuat));
        if (dot > 0.999995) {
          cap.node.quaternion.copy(cap.prePostClipQuat);
        }
        cap.hasPostClipQuat = false;
      }
    };

    const safeDt = Math.min(0.08, Math.max(0, dt));
    if (Math.abs(spreadDeg) < 0.25) {
      for (const role of roles) {
        const boneName = this.settings.boneMap[role];
        const cap = boneName ? this.allBones.get(boneName) : undefined;
        if (cap) restoreIfUnchanged(cap);
      }
      this.applyActivePoseTransition(safeDt);
      this.applyHeadLookOverlay(safeDt);
      this.updateSculptedHandGrips(dt, slot);
      this.updateEyelidBlinks(safeDt);
      this.updateSpeechAnimation(dt, this.voiceOverride !== null);
      return;
    }

    const spreadRad = THREE.MathUtils.degToRad(spreadDeg);
    this.charRoot.updateWorldMatrix(true, false);
    this.charRoot.getWorldQuaternion(_qRootWorld);
    _qRootInv.copy(_qRootWorld).invert();

    for (const role of roles) {
      const boneName = this.settings.boneMap[role];
      if (!boneName) continue;
      const cap = this.allBones.get(boneName);
      if (!cap) continue;

      restoreIfUnchanged(cap);
      cap.prePostClipQuat.copy(cap.node.quaternion);

      if (cap.node.parent) {
        cap.node.parent.updateWorldMatrix(true, false);
        cap.node.parent.getWorldQuaternion(_qParentLive);
        _qParentLive.premultiply(_qRootInv);
      } else {
        _qParentLive.identity();
      }
      _qParentLiveInv.copy(_qParentLive).invert();

      // Outward away from torso: +X side rotates +Z, -X side rotates -Z
      let outwardSign =
        Math.abs(cap.charPosX) > 0.01
          ? Math.sign(cap.charPosX)
          : role === 'leftUpperArm'
          ? 1
          : -1;
      if (!this.settings.mirrorArmRelax && role === 'rightUpperArm') {
        outwardSign = -outwardSign;
      }

      _qDeltaChar.setFromAxisAngle(CHAR_Z, outwardSign * spreadRad);
      _qDeltaLocal
        .copy(_qParentLiveInv)
        .multiply(_qDeltaChar)
        .multiply(_qParentLive);

      cap.node.quaternion.premultiply(_qDeltaLocal);
      cap.postClipQuat.copy(cap.node.quaternion);
      cap.hasPostClipQuat = true;
    }
    this.applyActivePoseTransition(safeDt);
    this.applyHeadLookOverlay(safeDt);
    this.updateSculptedHandGrips(dt, slot);
    this.updateEyelidBlinks(safeDt);
    this.updateSpeechAnimation(dt, this.voiceOverride !== null);
  }

  private evaluateLogicChainStepRaw(
    targetStep: LogicChainStep,
    tSec: number,
    stepDt: number,
    speed: number,
    allowOverlayWave: boolean,
    drinkEpisodeOverride?: number
  ) {
    const prevHeld = this.heldHand;
    const prevWave = this.waveOverlayActive;
    const prevDrinkDur = this.drinkEpisodeDuration;
    if (targetStep.heldHand) this.heldHand = targetStep.heldHand;
    else if (targetStep.slot === 'drink') this.heldHand = 'right';
    this.drinkEpisodeDuration = Math.max(5.5, drinkEpisodeOverride ?? targetStep.durationSec);
    this.waveOverlayActive = Boolean(allowOverlayWave && targetStep.waveOverlay);

    this.resetToRestPose();
    let customPreset: CustomMotionPreset | null = null;
    if (targetStep.presetId) {
      const overrideLib =
        this.testOverride?.kind === 'logicChainPreview'
          ? this.testOverride.libraryPresets
          : undefined;
      customPreset =
        this.customAnimations.find((p) => p.id === targetStep.presetId) ??
        overrideLib?.find((p) => p.id === targetStep.presetId) ??
        null;
    }
    if (!customPreset) {
      customPreset = this.getDefaultPresetForSlot(targetStep.slot);
    }
    if (customPreset) {
      const dur = Math.max(0.15, customPreset.duration);
      const rawNorm = tSec / dur;
      const tNorm = customPreset.loop ? rawNorm % 1 : Math.min(1, rawNorm);
      this.applyCustomPresetAtTime(customPreset, tNorm);
      if (
        (targetStep.slot === 'walk' || targetStep.slot === 'run') &&
        this.activeWalkGaitOverride
      ) {
        this.applyAdditiveWalkGait(this.activeWalkGaitOverride, tSec, targetStep.slot);
      }
      if (targetStep.slot === 'drink') this.drinkPropVisible = true;
    } else {
      this.evaluateProceduralSlotRaw(targetStep.slot, tSec, stepDt, speed);
    }

    if (allowOverlayWave && targetStep.waveOverlay) {
      this.waveOverlayBlend = 1;
      this.applyWaveOverlay(stepDt, true);
    }

    this.heldHand = prevHeld;
    this.waveOverlayActive = prevWave;
    this.drinkEpisodeDuration = prevDrinkDur;
  }

  /**
   * Evaluates the real 3D end pose of `stepA` and start pose of `stepB` on this rig,
   * returning the maximum bone rotation delta (in degrees) across the seam,
   * then restores all live bone transforms cleanly.
   */
  public measureChainTransitionSeamDeg(stepA: LogicChainStep, stepB: LogicChainStep): number {
    if (this.allBones.size === 0) return 0;
    const savedQuats = new Map<string, THREE.Quaternion>();
    const savedPositions = new Map<string, THREE.Vector3>();
    this.allBones.forEach((b, name) => {
      savedQuats.set(name, b.node.quaternion.clone());
      savedPositions.set(name, b.node.position.clone());
    });
    const prevPropVis = this.drinkPropVisible;
    const prevSipW = this.drinkSipWeight;
    const prevWaveBlend = this.waveOverlayBlend;

    try {
      this.evaluateLogicChainStepRaw(
        stepA,
        Math.max(0, stepA.durationSec - 0.01),
        0.016,
        1,
        Boolean(stepA.waveOverlay),
        stepA.slot === 'drink' ? stepA.durationSec : undefined
      );
      const endQuats = new Map<string, THREE.Quaternion>();
      this.allBones.forEach((b, name) => {
        endQuats.set(name, b.node.quaternion.clone());
      });

      this.evaluateLogicChainStepRaw(
        stepB,
        0,
        0.016,
        1,
        Boolean(stepB.waveOverlay),
        stepB.slot === 'drink' ? stepB.durationSec : undefined
      );

      let maxDeg = 0;
      this.allBones.forEach((b, name) => {
        const qA = endQuats.get(name);
        if (!qA) return;
        const rad = qA.angleTo(b.node.quaternion);
        const deg = THREE.MathUtils.radToDeg(rad);
        if (deg > maxDeg) maxDeg = deg;
      });
      return Math.round(maxDeg);
    } finally {
      this.allBones.forEach((b, name) => {
        const q = savedQuats.get(name);
        const p = savedPositions.get(name);
        if (q) b.node.quaternion.copy(q);
        if (p) b.node.position.copy(p);
      });
      this.drinkPropVisible = prevPropVis;
      this.drinkSipWeight = prevSipW;
      this.waveOverlayBlend = prevWaveBlend;
    }
  }

  public resetActionTime() {
    this.slotElapsed = 0;
    this.attackElapsed = 0;
  }

  /**
   * Holds the character's body calmly in rest pose while still animating Voice lip-sync,
   * jaw/tongue bones, blinking, eyebrows, eye gaze, and Voice head nod/turn/tilt.
   */
  public updateVoiceOnly(dt: number) {
    const rawClampedDt = Math.min(0.08, Math.max(0, dt));
    this.resetToRestPose();
    this.updateEyelidBlinks(rawClampedDt);
    this.updateSpeechAnimation(rawClampedDt, true);
  }

  public update(dt: number, slot: CustomClipSlot, speed = 1) {
    const rawClampedDt = Math.min(0.08, Math.max(0, dt));
    this.updateEyelidBlinks(rawClampedDt);
    if (this.allBones.size === 0) {
      this.updateSpeechAnimation(rawClampedDt, false);
      return;
    }

    const clampedDt = rawClampedDt;
    const slotTuning = resolveSlotMotionTuning(this.settings, slot);
    const effectiveSpeed = Math.max(0.15, speed * slotTuning.speedMultiplier);
    this.elapsed += clampedDt * effectiveSpeed;

    if (slot !== this.lastSlot) {
      this.slotElapsed = 0;
      if (slot === 'attack' || slot === 'swing') {
        this.attackElapsed = 0;
      }
    }
    this.lastSlot = slot;
    this.slotElapsed += clampedDt * effectiveSpeed;
    if (slot === 'attack' || slot === 'swing') {
      this.attackElapsed += clampedDt * Math.max(0.25, speed * slotTuning.speedMultiplier);
    }

    this.evaluateUpdatePose(clampedDt, slot, speed);
    const effectiveGripSlot: CustomClipSlot =
      this.testOverride?.kind === 'presetPreview'
        ? this.testOverride.preset.slot
        : this.testOverride?.kind === 'logicChainPreview'
        ? this.testOverride.steps[this.testOverride.activeIndex]?.slot ?? slot
        : slot;
    this.updateSculptedHandGrips(rawClampedDt, effectiveGripSlot);
    const allowHeadBob =
      !this.testOverride ||
      this.testOverride.kind === 'logicChainPreview' ||
      this.testOverride.kind === 'presetPreview';
    const isDirectRigPosing =
      this.voiceOverride === null &&
      !this.speechOwnerKey &&
      !this.hadVoiceOverride &&
      (this.testOverride?.kind === 'role' ||
        this.testOverride?.kind === 'manualBone' ||
        this.testOverride?.kind === 'poseSnapshot' ||
        this.testOverride?.kind === 'presetPreview');
    if (!isDirectRigPosing) {
      this.updateSpeechAnimation(rawClampedDt, allowHeadBob);
    }
  }

  private evaluateUpdatePose(clampedDt: number, slot: CustomClipSlot, speed: number) {
    const slotTuning = resolveSlotMotionTuning(this.settings, slot);
    this.activePresetHandPoses = null;
    // 0. Motion Editor Pose Snapshot (direct interactive joint posing)
    if (this.testOverride && this.testOverride.kind === 'poseSnapshot') {
      this.hasLivePoseForTransition = false;
      this.transitionDuration = 0;
      this.activePresetHandPoses = this.testOverride.handPoses ?? null;
      this.applyPoseSnapshot(
        this.testOverride.bones,
        this.testOverride.hipsOffsetY ?? 0,
        this.testOverride.hipsHeightRef,
        this.testOverride.canonicalArmRestDeg,
        this.testOverride.isMixamoSource ?? false,
        slot,
        this.testOverride.armFrameVersion
      );
      return;
    }

    // 0b. Motion Editor Keyframe Preset Preview (play or scrub timeline)
    if (this.testOverride && this.testOverride.kind === 'presetPreview') {
      const { preset, playing, playbackSpeed = 1 } = this.testOverride;
      const dur = Math.max(0.15, preset.duration);
      if (playing) {
        const safePlaybackSpeed = THREE.MathUtils.clamp(playbackSpeed, 0.25, 2.0);
        const deltaNorm = (clampedDt * Math.max(0.15, speed * safePlaybackSpeed)) / dur;
        if (preset.loop) {
          this.previewHoldElapsed = 0;
          this.previewTimeNorm = (this.previewTimeNorm + deltaNorm) % 1;
        } else if (this.previewTimeNorm >= 1) {
          // Brief beat on the end keyframe so one-shot moves (Jump, Attack, Dying) replay cleanly
          this.previewHoldElapsed += clampedDt;
          if (this.previewHoldElapsed >= 0.28) {
            this.previewHoldElapsed = 0;
            this.previewTimeNorm = 0;
          }
        } else {
          const nextNorm = this.previewTimeNorm + deltaNorm;
          if (nextNorm >= 1) {
            this.previewTimeNorm = 1;
            this.previewHoldElapsed = 0;
          } else {
            this.previewTimeNorm = nextNorm;
          }
        }
      } else {
        this.previewHoldElapsed = 0;
        this.previewTimeNorm = THREE.MathUtils.clamp(this.testOverride.timeNorm, 0, 1);
      }
      this.hasLivePoseForTransition = false;
      this.transitionDuration = 0;
      this.applyCustomPresetAtTime(preset, this.previewTimeNorm, true);
      this.drinkPropVisible = preset.slot === 'drink';
      this.drinkSipWeight = 0;
      return;
    }

    // 0c. Motion Editor Chained Logic Transition Preview (evaluates consecutive steps & SLERP crossfades seam)
    if (this.testOverride && this.testOverride.kind === 'logicChainPreview') {
      const { steps, activeIndex, stepElapsedSec, drinkEpisodeDuration } = this.testOverride;
      const step = steps[activeIndex];
      if (!step) {
        this.resetToRestPose();
        this.drinkPropVisible = false;
        this.drinkSipWeight = 0;
        return;
      }

      const prevStep =
        steps.length > 1
          ? steps[(activeIndex - 1 + steps.length) % steps.length]
          : null;
      const blendWindow =
        prevStep && prevStep.transitionBlendSec > 0.02
          ? Math.min(prevStep.transitionBlendSec, Math.max(0.05, step.durationSec * 0.7))
          : 0;

      // Clear per-frame flags then evaluate current step (and blend from outgoing pose if within crossfade window)
      this.drinkPropVisible = false;
      this.drinkSipWeight = 0;

      if (prevStep && blendWindow > 0.02 && stepElapsedSec < blendWindow) {
        const blendAlpha = smooth01(stepElapsedSec / blendWindow);
        // Evaluate outgoing step at end of its duration
        this.evaluateLogicChainStepRaw(
          prevStep,
          Math.max(0, prevStep.durationSec - 0.01),
          clampedDt,
          speed,
          false,
          prevStep.slot === 'drink' ? prevStep.durationSec : drinkEpisodeDuration
        );
        const prevVisible = this.drinkPropVisible;
        const prevHipsName = this.settings.boneMap.hips ?? this.resolvePresetBoneTarget('hips')?.node.name;
        const prevHipsCap = prevHipsName ? this.allBones.get(prevHipsName) : undefined;
        if (prevHipsCap) _hipsPosWorldA.copy(prevHipsCap.node.position);
        this.allBones.forEach((b, name) => {
          let q = this.chainBlendQuatsA.get(name);
          if (!q) {
            q = b.node.quaternion.clone();
            this.chainBlendQuatsA.set(name, q);
          } else {
            q.copy(b.node.quaternion);
          }
        });

        // Evaluate incoming step at stepElapsedSec
        this.drinkPropVisible = false;
        this.drinkSipWeight = 0;
        this.evaluateLogicChainStepRaw(
          step,
          stepElapsedSec,
          clampedDt,
          speed,
          true,
          drinkEpisodeDuration
        );
        const nextVisible = this.drinkPropVisible;
        this.drinkPropVisible = nextVisible || (prevVisible && blendAlpha < 0.45);
        if (prevHipsCap) _hipsPosWorldB.copy(prevHipsCap.node.position);

        this.allBones.forEach((b, name) => {
          const qA = this.chainBlendQuatsA.get(name);
          if (qA) {
            let qB = this.chainBlendQuatsB.get(name);
            if (!qB) {
              qB = b.node.quaternion.clone();
              this.chainBlendQuatsB.set(name, qB);
            } else {
              qB.copy(b.node.quaternion);
            }
            b.node.quaternion.copy(qA).slerp(qB, blendAlpha);
          }
        });
        if (prevHipsCap) {
          prevHipsCap.node.position.lerpVectors(_hipsPosWorldA, _hipsPosWorldB, blendAlpha);
        }
      } else {
        this.evaluateLogicChainStepRaw(
          step,
          stepElapsedSec,
          clampedDt,
          speed,
          true,
          drinkEpisodeDuration
        );
      }

      this.applyHeadLookOverlay(clampedDt);
      return;
    }

    // Start from clean bind pose each frame so transitions & test switches never drift
    this.resetToRestPose();
    if (slot !== 'drink') {
      this.drinkPropVisible = false;
      this.drinkSipWeight = 0;
    }

    // 1. Direct manual bone posing in the Rig Inspector
    if (this.testOverride && this.testOverride.kind === 'manualBone') {
      const cap = this.allBones.get(this.testOverride.boneName);
      if (cap) {
        _euler.set(
          THREE.MathUtils.degToRad(this.testOverride.rxDeg),
          THREE.MathUtils.degToRad(this.testOverride.ryDeg),
          THREE.MathUtils.degToRad(this.testOverride.rzDeg),
          'XYZ'
        );
        _qDeltaLocal.setFromEuler(_euler);
        cap.node.quaternion.copy(cap.restQuat).multiply(_qDeltaLocal);
      }
      return;
    }

    // 1a. Runtime Logic Custom Keyframe Animation (with smoothstep SLERP crossfade, head tracking, and overlays)
    if (!this.testOverride && this.runtimeLogicPreset) {
      const { preset, elapsed, fadeSec } = this.runtimeLogicPreset;
      const defaultIn = preset.sourceType === 'mixamo' ? 0.28 : 0.22;
      const defaultOut = preset.sourceType === 'mixamo' ? 0.3 : 0.24;
      this.prepareRuntimeTransition(
        `logic:${preset.id}`,
        fadeSec ?? preset.blendInSec ?? defaultIn,
        preset.blendOutSec ?? defaultOut
      );
      const dur = Math.max(0.15, preset.duration);
      const rawNorm = elapsed / dur;
      const tNorm = preset.loop ? rawNorm % 1 : Math.min(1, rawNorm);
      this.applyCustomPresetAtTime(preset, tNorm);
      this.drinkPropVisible = preset.slot === 'drink';
      this.drinkSipWeight = 0;
      this.applyActivePoseTransition(clampedDt);
      this.smoothLiveBoneQuaternions(clampedDt, this.transitionDuration > 0 ? 28 : 18);
      this.hasLivePoseForTransition = true;
      return;
    }

    // 1b. If no test override is active and this action slot has a saved Custom Default Preset, play it!
    if (!this.testOverride) {
      const customPreset = this.getDefaultPresetForSlot(slot);
      if (customPreset) {
        const isCombatAttackSlot =
          slot === 'attack' ||
          slot === 'swing' ||
          slot === 'chopWood' ||
          slot === 'stab' ||
          slot === 'punch' ||
          slot === 'kick' ||
          slot === 'dig' ||
          slot === 'fishingCast' ||
          slot === 'fishingReel';
        const isSnappySlot = isCombatAttackSlot || slot === 'jump' || slot === 'hurt';
        const defaultIn =
          customPreset.sourceType === 'mixamo'
            ? isCombatAttackSlot
              ? 0.06
              : isSnappySlot
              ? 0.1
              : 0.26
            : isCombatAttackSlot
            ? 0.06
            : isSnappySlot
            ? 0.1
            : 0.22;
        const effectiveBlendIn = isCombatAttackSlot
          ? Math.min(customPreset.blendInSec ?? defaultIn, 0.07)
          : (customPreset.blendInSec ?? defaultIn);
        const defaultOut = customPreset.sourceType === 'mixamo' ? 0.24 : 0.22;
        this.prepareRuntimeTransition(
          `preset:${slot}:${customPreset.id}`,
          effectiveBlendIn,
          customPreset.blendOutSec ?? defaultOut,
          isCombatAttackSlot
        );
        const dur = Math.max(0.15, customPreset.duration);
        const rawNorm = this.slotElapsed / dur;
        const tNorm = customPreset.loop ? rawNorm % 1 : Math.min(1, rawNorm);
        this.applyCustomPresetAtTime(customPreset, tNorm);
        if (
          (slot === 'walk' || slot === 'run') &&
          this.activeWalkGaitOverride
        ) {
          this.applyAdditiveWalkGait(this.activeWalkGaitOverride, this.slotElapsed, slot);
        }
        this.applyActivePoseTransition(clampedDt);
        const smoothLambda = isCombatAttackSlot
          ? (this.transitionDuration > 0 ? 44 : 36)
          : (this.transitionDuration > 0 ? 28 : 18);
        this.smoothLiveBoneQuaternions(clampedDt, smoothLambda);
        this.hasLivePoseForTransition = true;
        return;
      }
    }

    const strength = THREE.MathUtils.clamp(this.settings.motionStrength, 0.2, 2.2);
    const headMult = THREE.MathUtils.clamp(this.settings.headMotion, 0, 2.2);
    const leftRelax = this.getArmRelaxRoll('leftUpperArm', slot, slotTuning.armSideOffsetDeg);
    const rightRelax = this.getArmRelaxRoll('rightUpperArm', slot, slotTuning.armSideOffsetDeg);

    // 2. Single-role Wiggle Test in the Rig Inspector
    if (this.testOverride && this.testOverride.kind === 'role') {
      const role = this.testOverride.role;
      const w = Math.sin(this.elapsed * 4.5);
      // Keep arms relaxed while testing other limbs
      if (role !== 'leftUpperArm') this.applyCharSpacePose('leftUpperArm', 0, 0, leftRelax, false);
      if (role !== 'rightUpperArm') this.applyCharSpacePose('rightUpperArm', 0, 0, rightRelax, true);

      if (role === 'head' || role === 'neck') {
        this.applyCharSpacePose(role, Math.sin(this.elapsed * 3.6) * 0.28, w * 0.52, Math.cos(this.elapsed * 2.5) * 0.14);
      } else if (role === 'leftShoulder' || role === 'rightShoulder') {
        const isR = role === 'rightShoulder';
        this.applyCharSpacePose(role, -w * 0.14, 0, (isR ? -1 : 1) * (0.14 + w * 0.22), isR);
      } else if (role === 'leftUpperArm' || role === 'rightUpperArm') {
        const isR = role === 'rightUpperArm';
        const relax = isR ? rightRelax : leftRelax;
        this.applyCharSpacePose(role, -w * 0.85, 0, relax * 0.75 + (isR ? 0.15 : -0.15) * Math.abs(w), isR);
      } else if (role === 'leftLowerArm' || role === 'rightLowerArm') {
        const isR = role === 'rightLowerArm';
        this.applyCharSpacePose(role, -Math.max(0, w) * 1.15 - 0.15, 0, 0, isR);
      } else if (role === 'leftHand' || role === 'rightHand') {
        const isR = role === 'rightHand';
        this.applyCharSpacePose(role, w * 0.45, 0, w * 0.22, isR);
      } else if (role === 'leftUpperLeg' || role === 'rightUpperLeg') {
        const isR = role === 'rightUpperLeg';
        this.applyCharSpacePose(role, -w * 0.72, 0, 0, isR);
      } else if (role === 'leftLowerLeg' || role === 'rightLowerLeg') {
        const isR = role === 'rightLowerLeg';
        this.applyCharSpacePose(role, Math.max(0, w) * 1.05, 0, 0, isR);
      } else if (role === 'leftFoot' || role === 'rightFoot') {
        const isR = role === 'rightFoot';
        this.applyCharSpacePose(role, w * 0.55, 0, 0, isR);
      } else if (role === 'jaw') {
        this.applyCharSpacePose(role, Math.max(0, w) * 0.42, 0, 0);
      } else if (role === 'leftEye' || role === 'rightEye') {
        this.applyCharSpacePose(role, Math.cos(this.elapsed * 3.1) * 0.22, w * 0.34, 0);
      } else if (
        role === 'leftUpperEyelid' ||
        role === 'rightUpperEyelid' ||
        role === 'leftLowerEyelid' ||
        role === 'rightLowerEyelid'
      ) {
        const isLower = role === 'leftLowerEyelid' || role === 'rightLowerEyelid';
        this.applyCharSpacePose(role, (isLower ? -1 : 1) * Math.max(0, w) * 0.48, 0, 0);
      } else if (role === 'leftBrow' || role === 'rightBrow') {
        const isR = role === 'rightBrow';
        this.applyCharSpacePose(role, -w * 0.24, 0, (isR ? -1 : 1) * w * 0.16);
      } else if (role === 'upperTeeth' || role === 'lowerTeeth' || role === 'tongue') {
        this.applyCharSpacePose(role, Math.max(0, w) * 0.28, 0, 0);
      } else {
        this.applyCharSpacePose(role, w * 0.22, Math.cos(this.elapsed * 3.2) * 0.28, w * 0.12);
      }
      return;
    }

    // 2b. Parachute Blanket Aerial Glide Pose (both arms reaching high overhead gripping corners)
    if (this.testOverride && this.testOverride.kind === 'glide') {
      const sway = this.testOverride.sway ?? 0;
      const bank = this.testOverride.steerBank ?? 0;
      const hover = Math.sin(this.elapsed * 3.4);
      this.applyCharSpacePose('hips', 0.08, 0, bank * 0.45);
      this.applyCharSpacePose('spine', 0.14 * strength, 0, bank * 0.3);
      this.applyCharSpacePose('chest', 0.1 * strength, 0, bank * 0.2);
      this.applyCharSpacePose('head', -0.22 * headMult, -bank * 0.35 * headMult, 0);

      // Reach both arms high above head and angled out to hold the two sail corners
      this.applyCharSpacePose(
        'leftUpperArm',
        -2.55 + hover * 0.04,
        0,
        leftRelax * 0.25 + 0.52,
        false
      );
      this.applyCharSpacePose(
        'rightUpperArm',
        -2.55 - hover * 0.04,
        0,
        rightRelax * 0.25 - 0.52,
        true
      );
      this.applyCharSpacePose('leftLowerArm', -0.24, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', -0.24, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.42, extend: 0.18, radial: -0.18 });
      this.applyAnatomicalHandPose('right', { twist: -0.42, extend: 0.18, radial: -0.18 });

      // Legs trail relaxed beneath the sail with gentle breeze sway
      this.applyCharSpacePose('leftUpperLeg', 0.22 + sway * 0.16, 0, -0.06, false);
      this.applyCharSpacePose('rightUpperLeg', 0.3 - sway * 0.16, 0, 0.06, true);
      this.applyCharSpacePose('leftLowerLeg', 0.38, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.48, 0, 0, true);
      this.prepareRuntimeTransition('override:glide', 0.2, 0.22);
      this.applyActivePoseTransition(clampedDt);
      this.smoothLiveBoneQuaternions(clampedDt, this.transitionDuration > 0 ? 24 : 14);
      this.hasLivePoseForTransition = true;
      return;
    }

    // 2c. Shield Guard Pose (left arm & forearm raised across chest holding off-hand shield forward)
    if (this.testOverride && this.testOverride.kind === 'block') {
      const spdN = THREE.MathUtils.clamp(this.testOverride.speedNorm ?? 0, 0, 1.2);
      const isLocomoting = spdN > 0.08;
      if (isLocomoting) {
        this.locoPhase = (this.locoPhase + clampedDt * 5.2 * Math.max(0.35, spdN)) % (Math.PI * 200);
      }
      const stride = isLocomoting ? Math.cos(this.locoPhase) * 0.44 * Math.min(1, spdN) : 0;
      const kneeL = isLocomoting ? Math.max(0.08, Math.sin(this.locoPhase) * 0.65) : 0.14;
      const kneeR = isLocomoting ? Math.max(0.08, -Math.sin(this.locoPhase) * 0.65) : 0.12;

      this.applyCharSpacePose('hips', 0.08, 0.2, 0);
      this.applyCharSpacePose('spine', 0.1, 0.18, 0);
      this.applyCharSpacePose('chest', 0.08, 0.16, 0);
      this.applyCharSpacePose('head', -0.05, -0.22 * headMult, 0);

      // Left arm raises forward & across chest with live-parent elbow bend so shield faces +Z in front
      this.applyCharSpacePose('leftUpperArm', -0.62, -0.65, leftRelax - 0.16, false);
      this.applyCharSpacePoseLiveParent('leftLowerArm', -0.96, -0.12, 0, false);
      this.applyAnatomicalHandPose('left', { twist: 0.3, extend: 0.12, radial: -0.18 });
      // Right sword arm holds ready at hip with ulnar-tilted weapon wrist
      this.applyCharSpacePose('rightUpperArm', -0.28 - stride * 0.25, -0.15, rightRelax - 0.1, true);
      this.applyCharSpacePose('rightLowerArm', -0.52, 0, 0, true);
      this.applyAnatomicalHandPose('right', { twist: 0.18, extend: 0.06, radial: -0.36 });

      this.applyCharSpacePose('leftUpperLeg', -stride - 0.08, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', stride + 0.06, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', kneeL, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', kneeR, 0, 0, true);
      this.prepareRuntimeTransition('override:block', 0.14, 0.18);
      this.applyActivePoseTransition(clampedDt);
      this.smoothLiveBoneQuaternions(clampedDt, this.transitionDuration > 0 ? 26 : 18);
      this.hasLivePoseForTransition = true;
      return;
    }

    // 2d. Fireplace / Hearth Warming: briskly rub hands together, then extend palms out toward fire
    if (this.testOverride && this.testOverride.kind === 'warmHearth') {
      const t = Math.max(0, this.testOverride.elapsed);
      const cycleT = t % 12.0;
      const toPalms = THREE.MathUtils.smoothstep(cycleT, 2.55, 3.2) * (1 - THREE.MathUtils.smoothstep(cycleT, 11.45, 11.95));
      const rubIntensity = 1 - toPalms;
      const rubA = Math.sin(t * 14.5) * rubIntensity;
      const rubB = Math.cos(t * 14.5) * rubIntensity;
      const sway = Math.sin(t * 1.9);

      this.applyCharSpacePose('hips', 0.04, 0, sway * 0.018);
      this.applyCharSpacePose('spine', THREE.MathUtils.lerp(0.16, 0.08, toPalms) * strength, 0, sway * 0.02);
      this.applyCharSpacePose('chest', THREE.MathUtils.lerp(0.14, 0.07, toPalms) * strength, rubA * 0.035, 0);
      this.applyCharSpacePose('head', THREE.MathUtils.lerp(0.12, -0.04, toPalms) * headMult, Math.sin(t * 1.1) * 0.08 * headMult, 0);

      // Left & right arms blend smoothly from inward hand-rubbing to palms-out warmth toward fire
      const lUpperX = THREE.MathUtils.lerp(-0.78 + rubA * 0.11, -1.06 + sway * 0.04, toPalms);
      const rUpperX = THREE.MathUtils.lerp(-0.78 - rubA * 0.11, -1.06 - sway * 0.04, toPalms);
      const lUpperY = THREE.MathUtils.lerp(-0.44 + rubB * 0.09, -0.14, toPalms);
      const rUpperY = THREE.MathUtils.lerp(0.44 + rubB * 0.09, 0.14, toPalms);
      const lUpperZ = THREE.MathUtils.lerp(leftRelax * 0.25, leftRelax * 0.42, toPalms);
      const rUpperZ = THREE.MathUtils.lerp(rightRelax * 0.25, rightRelax * 0.42, toPalms);

      this.applyCharSpacePose('leftUpperArm', lUpperX, lUpperY, lUpperZ, false);
      this.applyCharSpacePose('rightUpperArm', rUpperX, rUpperY, rUpperZ, true);

      const lLowerX = THREE.MathUtils.lerp(-1.18 + rubB * 0.18, -0.42, toPalms);
      const rLowerX = THREE.MathUtils.lerp(-1.18 - rubB * 0.18, -0.42, toPalms);
      this.applyCharSpacePoseLiveParent('leftLowerArm', lLowerX, THREE.MathUtils.lerp(-0.32, 0.05, toPalms), 0, false);
      this.applyCharSpacePoseLiveParent('rightLowerArm', rLowerX, THREE.MathUtils.lerp(0.32, -0.05, toPalms), 0, true);

      const palmPitch = THREE.MathUtils.lerp(0.12 * rubA, -0.62, toPalms);
      this.applyCharSpacePose('leftHand', palmPitch, THREE.MathUtils.lerp(0.25, -0.18, toPalms), 0, false);
      this.applyCharSpacePose('rightHand', -palmPitch * rubIntensity + (-0.62 * toPalms), THREE.MathUtils.lerp(-0.25, 0.18, toPalms), 0, true);

      this.applyCharSpacePose('leftUpperLeg', -0.06, 0, -0.04, false);
      this.applyCharSpacePose('rightUpperLeg', -0.04, 0, 0.04, true);
      this.applyCharSpacePose('leftLowerLeg', 0.12, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.1, 0, 0, true);

      this.prepareRuntimeTransition('override:warmHearth', 0.22, 0.22);
      this.applyActivePoseTransition(clampedDt);
      this.smoothLiveBoneQuaternions(clampedDt, this.transitionDuration > 0 ? 24 : 18);
      this.hasLivePoseForTransition = true;
      return;
    }

    // 2e. Horseback Riding Posture: straddle the horse barrel comfortably with bent knees & hands holding reins
    if (this.testOverride && this.testOverride.kind === 'rideHorse') {
      const spdN = THREE.MathUtils.clamp(this.testOverride.speedNorm ?? 0, 0, 1.4);
      const isGallop = Boolean(this.testOverride.gallop);
      const steer = THREE.MathUtils.clamp(this.testOverride.steer ?? 0, -1, 1);
      const terrainPitch = THREE.MathUtils.clamp(this.testOverride.pitch ?? 0, -0.45, 0.45);
      if (spdN > 0.06) {
        this.locoPhase =
          (this.locoPhase + clampedDt * (isGallop ? 10.6 : 6.4) * Math.max(0.35, spdN)) %
          (Math.PI * 200);
      }
      const cycle = spdN > 0.06 ? Math.sin(this.locoPhase) : Math.sin(this.elapsed * 1.9) * 0.25;
      const bounce = spdN > 0.06 ? Math.cos(this.locoPhase) : 0;

      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const refLen = Math.max(0.05, Math.abs(hipsCap.charRestY) || 0.8);
        this.shiftHipsCharY(
          hipsCap,
          -(0.05 + (isGallop ? Math.max(0, bounce) * 0.025 : 0)) * refLen
        );
      }

      // Spread hip sockets outward across the saddle so thighs wrap around either side of the barrel
      this.applyRideHorseHipSpread();

      // Rider posture: slight forward bend at waist & spine, head raised looking ahead
      const leanFwd = (isGallop ? 0.36 : 0.22 + spdN * 0.08) + terrainPitch * 0.35 + bounce * (isGallop ? 0.05 : 0.02);
      this.applyCharSpacePose('hips', leanFwd * 0.22, 0, steer * 0.14);
      this.applyCharSpacePose('spine', leanFwd * 0.58 * strength, 0, steer * 0.1);
      this.applyCharSpacePose('chest', leanFwd * 0.46 * strength, 0, steer * 0.08);
      this.applyCharSpacePose('head', -leanFwd * 0.65 * headMult + 0.08, -steer * 0.22 * headMult, 0);

      // Thighs angled forward and abducted OUTWARD around either side of the horse barrel
      const kneeSqueeze = isGallop ? 0.04 * cycle : 0;
      this.applyCharSpacePose('leftUpperLeg', -0.74 + kneeSqueeze, 0.18, 0.56, false);
      this.applyCharSpacePose('rightUpperLeg', -0.74 + kneeSqueeze, -0.18, -0.56, true);
      // Calves wrap inward around lower ribs to rest in stirrups
      this.applyCharSpacePose('leftLowerLeg', 1.32 - kneeSqueeze * 0.4, -0.1, -0.3, false);
      this.applyCharSpacePose('rightLowerLeg', 1.32 - kneeSqueeze * 0.4, 0.1, 0.3, true);
      this.applyCharSpacePose('leftFoot', -0.28, 0.1, 0.1, false);
      this.applyCharSpacePose('rightFoot', -0.28, -0.1, -0.1, true);

      // Both hands brought inward & forward over the withers/pommel gripping the horse's reins
      const reinPumpDeg = spdN > 0.06 ? cycle * (isGallop ? 5.0 : 2.5) : 0;
      const steerReinDeg = steer * 4.5;
      const lUpperArmName = this.settings.boneMap.leftUpperArm;
      const rUpperArmName = this.settings.boneMap.rightUpperArm;
      const lLowerArmName = this.settings.boneMap.leftLowerArm;
      const rLowerArmName = this.settings.boneMap.rightLowerArm;
      if (lUpperArmName) {
        this.applyCharSpaceBoneAngles(
          lUpperArmName,
          [-34 - reinPumpDeg + steerReinDeg, 16, -14],
          0,
          false
        );
      }
      if (rUpperArmName) {
        this.applyCharSpaceBoneAngles(
          rUpperArmName,
          [-34 - reinPumpDeg - steerReinDeg, -16, 14],
          0,
          false
        );
      }
      if (lLowerArmName) {
        this.applyCharSpaceBoneAngles(
          lLowerArmName,
          [-48 + reinPumpDeg * 0.6, 30, -44],
          0,
          false
        );
      }
      if (rLowerArmName) {
        this.applyCharSpaceBoneAngles(
          rLowerArmName,
          [-48 + reinPumpDeg * 0.6, -30, 44],
          0,
          false
        );
      }
      this.applyAnatomicalHandPose('left', { twist: 0.32, extend: 0.08, radial: -0.22 });
      this.applyAnatomicalHandPose('right', { twist: 0.32, extend: 0.08, radial: -0.22 });

      this.prepareRuntimeTransition('override:rideHorse', 0.18, 0.2);
      this.applyActivePoseTransition(clampedDt);
      this.smoothLiveBoneQuaternions(clampedDt, this.transitionDuration > 0 ? 24 : 18);
      this.hasLivePoseForTransition = true;
      return;
    }

    // 2f. Holding Small Dog (arms wrapped tightly around Pugglewuggle in front, head lifted & tilted sideways for head licks)
    if (this.testOverride && this.testOverride.kind === 'holdDog') {
      const t = Math.max(0, this.testOverride.elapsed);
      const phase = this.testOverride.phase;
      const p = THREE.MathUtils.clamp(this.testOverride.progress ?? 1, 0, 1);
      const armW =
        phase === 'jumping'
          ? THREE.MathUtils.smoothstep(p, 0.0, 0.72)
          : phase === 'dropping'
          ? 1 - THREE.MathUtils.smoothstep(p, 0.15, 1.0)
          : 1;
      const headW =
        phase === 'jumping'
          ? THREE.MathUtils.smoothstep(p, 0.48, 1.0)
          : phase === 'dropping'
          ? 1 - THREE.MathUtils.smoothstep(p, 0.0, 0.55)
          : 1;

      const lickCycle = Math.sin(t * 7.2);
      const sway = Math.sin(t * 2.4) * 0.025 * armW;

      this.applyCharSpacePose('hips', -0.02 * headW, 0, sway * 0.5);
      this.applyCharSpacePose('spine', -0.05 * headW * strength, 0, sway);
      this.applyCharSpacePose('chest', -0.06 * headW * strength, 0, -sway * 0.4);
      // Hero lifts head up and turns/tilts it to the side to let Pugglewuggle lick him
      this.applyCharSpacePose(
        'neck',
        -0.14 * headW * headMult,
        -0.11 * headW * headMult,
        0.09 * headW * headMult
      );
      this.applyCharSpacePose(
        'head',
        (-0.34 + lickCycle * 0.04) * headW * headMult,
        (-0.27 + Math.sin(t * 3.6) * 0.03) * headW * headMult,
        (0.22 + lickCycle * 0.03) * headW * headMult
      );

      // Aim upper arms & forearms directly in character space so A-pose/T-pose spread never splays them apart:
      // Smoothly transition from reaching low-forward to wrapping snugly around Pugglewuggle's chest & tummy
      const reachLerp = armW;
      const cradleBob = Math.sin(t * 3.6) * 0.04 * armW;
      const upX = THREE.MathUtils.lerp(-0.02, -0.10, reachLerp);
      const upY = THREE.MathUtils.lerp(-0.84, -0.60 + cradleBob, reachLerp);
      const upZ = THREE.MathUtils.lerp(0.54, 0.79, reachLerp);
      this.aimLimbSegmentCharDir('leftUpperArm', 'leftLowerArm', upX, upY, upZ, 0);
      this.aimLimbSegmentCharDir('rightUpperArm', 'rightLowerArm', -upX, upY, upZ, 0);

      const loX = THREE.MathUtils.lerp(-0.24, -0.62, reachLerp);
      const loY = THREE.MathUtils.lerp(-0.38, 0.14 + cradleBob * 0.6, reachLerp);
      const loZ = THREE.MathUtils.lerp(0.89, 0.77, reachLerp);
      this.aimLimbSegmentCharDir('leftLowerArm', 'leftHand', loX, loY, loZ, 0);
      this.aimLimbSegmentCharDir('rightLowerArm', 'rightHand', -loX, loY, loZ, 0);

      this.applyAnatomicalHandPose('left', { twist: 0.05, extend: -0.18, radial: -0.04 });
      this.applyAnatomicalHandPose('right', { twist: 0.05, extend: -0.18, radial: -0.04 });

      this.applyCharSpacePose('leftUpperLeg', -0.03 * armW, 0, -0.02, false);
      this.applyCharSpacePose('rightUpperLeg', -0.02 * armW, 0, 0.02, true);
      this.applyCharSpacePose('leftLowerLeg', 0.06 * armW, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.05 * armW, 0, 0, true);

      this.prepareRuntimeTransition('override:holdDog', 0.18, 0.22);
      this.applyActivePoseTransition(clampedDt);
      this.smoothLiveBoneQuaternions(clampedDt, this.transitionDuration > 0 ? 24 : 18);
      this.hasLivePoseForTransition = true;
      return;
    }

    // 3. Automated All-Limbs Cycle Test (Head -> Left Arm -> Right Arm -> Left Leg -> Right Leg)
    if (this.testOverride && this.testOverride.kind === 'limbCycle') {
      const stage = Math.floor(this.elapsed / 1.4) % 5;
      const localT = (this.elapsed % 1.4) / 1.4;
      const wave = Math.sin(localT * Math.PI * 2);

      this.applyCharSpacePose('leftUpperArm', 0, 0, leftRelax, false);
      this.applyCharSpacePose('rightUpperArm', 0, 0, rightRelax, true);

      if (stage === 0) {
        this.applyCharSpacePose('head', Math.sin(localT * Math.PI * 4) * 0.24, wave * 0.55, wave * 0.12);
        this.applyCharSpacePose('neck', 0, wave * 0.2, 0);
      } else if (stage === 1) {
        this.applyCharSpacePose('leftUpperArm', -wave * 0.85, 0, leftRelax * 0.55, false);
        this.applyCharSpacePose('leftLowerArm', -Math.abs(wave) * 0.8, 0, 0, false);
      } else if (stage === 2) {
        this.applyCharSpacePose('rightUpperArm', -wave * 0.85, 0, rightRelax * 0.55, true);
        this.applyCharSpacePose('rightLowerArm', -Math.abs(wave) * 0.8, 0, 0, true);
      } else if (stage === 3) {
        this.applyCharSpacePose('leftUpperLeg', -Math.max(-0.35, wave) * 0.72, 0, 0, false);
        this.applyCharSpacePose('leftLowerLeg', Math.max(0, wave) * 0.95, 0, 0, false);
      } else {
        this.applyCharSpacePose('rightUpperLeg', -Math.max(-0.35, wave) * 0.72, 0, 0, true);
        this.applyCharSpacePose('rightLowerLeg', Math.max(0, wave) * 0.95, 0, 0, true);
      }
      return;
    }

    // 4. Full Procedural Humanoid Animations for Gameplay & Preview
    // Share one driver key for walk/run so stride phase & runBlend remain seamless while
    // Idle <-> Mixamo <-> Actions crossfade smoothly with zero snap.
    const procDriverKey = slot === 'walk' || slot === 'run' ? 'proc:loco' : `proc:${slot}`;
    const isSnappyProc =
      slot === 'attack' ||
      slot === 'swing' ||
      slot === 'jump' ||
      slot === 'hurt' ||
      slot === 'stagger' ||
      slot === 'knockdown' ||
      slot === 'getUp' ||
      slot === 'dying' ||
      slot === 'die';
    this.prepareRuntimeTransition(
      procDriverKey,
      isSnappyProc ? 0.1 : 0.2,
      isSnappyProc ? 0.16 : 0.22
    );
    const lambda = this.evaluateProceduralSlotRaw(slot, this.elapsed, clampedDt, speed);
    this.applyActivePoseTransition(clampedDt);
    this.smoothLiveBoneQuaternions(clampedDt, this.transitionDuration > 0 ? Math.max(lambda, 26) : lambda);
    this.hasLivePoseForTransition = true;
  }

  /**
   * Evaluates a procedural animation slot directly onto the character's bones (without running
   * smoothLiveBoneQuaternions yet), returning the recommended damping lambda.
   */
  private evaluateProceduralSlotRaw(
    slot: CustomClipSlot,
    t: number,
    clampedDt: number,
    speed: number
  ): number {
    const slotTuning = resolveSlotMotionTuning(this.settings, slot);
    const strength = THREE.MathUtils.clamp(this.settings.motionStrength, 0.2, 2.2);
    const headMult = THREE.MathUtils.clamp(this.settings.headMotion, 0, 2.2);
    const leftRelax = this.getArmRelaxRoll('leftUpperArm', slot, slotTuning.armSideOffsetDeg);
    const rightRelax = this.getArmRelaxRoll('rightUpperArm', slot, slotTuning.armSideOffsetDeg);

    if (slot === 'drink') {
      // Phased "Imaginary Backpack" Warm-Drink Sequence:
      // 1) Reach arm up & forearm back behind head/back -> cup appears
      // 2) Retrieve forward to cozy chest hold (opposite arm relaxed at side)
      // 3) Look around casually with only sparse, non-repetitive sips
      // 4) Stow behind head/back (upper arm up first, forearm back) -> cup vanishes -> lower empty arm cleanly to hip
      const cycleDur = THREE.MathUtils.clamp(this.drinkEpisodeDuration || 12.0, 5.5, 24.0);
      const localT = (this.testOverride?.kind === 'logicChainPreview'
        ? t
        : this.slotElapsed % (cycleDur + 0.85));
      const tSec = Math.min(cycleDur, Math.max(0, localT));

      const reachEnd = 0.85;
      const retrieveEnd = 1.62;
      const stowStart = Math.max(retrieveEnd + 0.8, cycleDur - 1.62);
      const holdDur = Math.max(0.8, stowStart - retrieveEnd);

      const breath = Math.sin(t * 1.9);
      let rUpperPitch = 0;
      let rUpperYaw = 0;
      let rUpperRoll = rightRelax;
      let rLowerPitch = -0.15;
      let rLowerYaw = 0;
      let rLowerRoll = 0;
      let spinePitch = 0.02 + breath * 0.02;
      let spineYaw = 0;
      let chestPitch = 0.02 + breath * 0.025;
      let headPitch = 0.02;
      let headYaw = 0;
      let headRoll = 0;
      let cupVis = false;
      let sipW = 0;

      // Chest hold baseline (matching cozy coffee-cup-at-chest reference pose)
      const holdUpperPitch = -0.26;
      const holdUpperYaw = 0.2;
      const holdUpperRoll = rightRelax * 0.88;
      const holdLowerPitch = -1.3;
      const holdLowerYaw = 0.26;
      const holdLowerRoll = 0.08;

      // Backpack behind-head reach target
      const backUpperPitch = -2.52;
      const backUpperYaw = -0.18;
      const backUpperRoll = rightRelax * 0.25 - 0.38;
      const backLowerPitch = -1.96;

      if (tSec < reachEnd) {
        // Phase 1: Reach behind (upper arm rotates UP first, then forearm bends back)
        const armUpP = smooth01(tSec / 0.46);
        const foreBackP = smooth01((tSec - 0.36) / (reachEnd - 0.36));
        rUpperPitch = THREE.MathUtils.lerp(0, backUpperPitch, armUpP);
        rUpperYaw = THREE.MathUtils.lerp(0, backUpperYaw, armUpP);
        rUpperRoll = THREE.MathUtils.lerp(rightRelax, backUpperRoll, armUpP);
        rLowerPitch = THREE.MathUtils.lerp(-0.15, -0.58, armUpP) + (-1.96 + 0.58) * foreBackP;
        spineYaw = -0.1 * armUpP;
        headPitch = 0.06 * armUpP;
        headYaw = -0.16 * armUpP;
        cupVis = tSec >= 0.68;
      } else if (tSec < retrieveEnd) {
        // Phase 2: Bring cup smoothly from behind back down-forward to chest hold
        const p = smooth01((tSec - reachEnd) / (retrieveEnd - reachEnd));
        cupVis = true;
        rUpperPitch = THREE.MathUtils.lerp(backUpperPitch, holdUpperPitch, p);
        rUpperYaw = THREE.MathUtils.lerp(backUpperYaw, holdUpperYaw, p);
        rUpperRoll = THREE.MathUtils.lerp(backUpperRoll, holdUpperRoll, p);
        rLowerPitch = THREE.MathUtils.lerp(backLowerPitch, holdLowerPitch, p);
        rLowerYaw = THREE.MathUtils.lerp(0, holdLowerYaw, p);
        rLowerRoll = THREE.MathUtils.lerp(0, holdLowerRoll, p);
        spineYaw = THREE.MathUtils.lerp(-0.1, 0.04, p);
        headYaw = THREE.MathUtils.lerp(-0.16, 0.08, p);
      } else if (tSec < stowStart) {
        // Phase 3: Natural chest hold, casual look-around, and sparse non-repetitive sips
        cupVis = true;
        const holdElapsed = tSec - retrieveEnd;
        const sipWinHalf = 0.78;
        const evalSipAt = (centerOffset: number) => {
          const dist = Math.abs(holdElapsed - centerOffset);
          if (dist >= sipWinHalf) return 0;
          const u = 1 - dist / sipWinHalf;
          // Gentle rise, calm linger at lips, unhurried lower
          return Math.pow(smooth01(u * 1.15), 1.15);
        };
        if (holdDur >= 2.2) {
          sipW = Math.max(sipW, evalSipAt(holdDur * 0.42));
        }
        if (holdDur >= 7.8) {
          sipW = Math.max(sipW, evalSipAt(holdDur * 0.82));
        }

        const sway = Math.sin(holdElapsed * 1.35) * 0.03;
        rUpperPitch = THREE.MathUtils.lerp(holdUpperPitch + sway, -0.82, sipW);
        rUpperYaw = THREE.MathUtils.lerp(holdUpperYaw, 0.24, sipW);
        rUpperRoll = THREE.MathUtils.lerp(holdUpperRoll, rightRelax * 0.72, sipW);
        rLowerPitch = THREE.MathUtils.lerp(holdLowerPitch, -1.52, sipW);
        rLowerYaw = THREE.MathUtils.lerp(holdLowerYaw, 0.22, sipW);
        rLowerRoll = THREE.MathUtils.lerp(holdLowerRoll, 0.05, sipW);

        // Gentle unhurried ambient look-around damped smoothly during active sip
        const lookScale = 1 - 0.78 * sipW;
        const ambientYaw = (Math.sin(holdElapsed * 0.72) * 0.34 + Math.sin(holdElapsed * 0.31 + 0.8) * 0.14) * headMult * lookScale;
        const ambientPitch = Math.sin(holdElapsed * 0.55 + 0.4) * 0.08 * headMult * lookScale;
        const ambientRoll = Math.sin(holdElapsed * 0.48) * 0.05 * headMult * lookScale;

        spinePitch = THREE.MathUtils.lerp(0.02 + breath * 0.02, -0.05, sipW);
        spineYaw = ambientYaw * 0.16;
        chestPitch = THREE.MathUtils.lerp(0.02 + breath * 0.025, -0.04, sipW);
        headPitch = ambientPitch - 0.16 * sipW * headMult;
        headYaw = ambientYaw;
        headRoll = ambientRoll;
      } else {
        // Phase 4: Upper arm rotates UP first, forearm folds back behind head -> cup hides -> empty arm lowers beside hip
        const stowDur = Math.max(0.9, cycleDur - stowStart);
        const stowP = THREE.MathUtils.clamp((tSec - stowStart) / stowDur, 0, 1);

        if (stowP < 0.44) {
          // 4a: Upper arm lifts up (0..0.28), then forearm rotates back behind head (0.18..0.44)
          const upP = smooth01(stowP / 0.28);
          const backP = smooth01((stowP - 0.16) / 0.28);
          cupVis = true;
          rUpperPitch = THREE.MathUtils.lerp(holdUpperPitch, backUpperPitch, upP);
          rUpperYaw = THREE.MathUtils.lerp(holdUpperYaw, backUpperYaw, upP);
          rUpperRoll = THREE.MathUtils.lerp(holdUpperRoll, backUpperRoll, upP);
          rLowerPitch = THREE.MathUtils.lerp(holdLowerPitch, backLowerPitch, backP);
          rLowerYaw = THREE.MathUtils.lerp(holdLowerYaw, 0, backP);
          rLowerRoll = THREE.MathUtils.lerp(holdLowerRoll, 0, backP);
          spineYaw = -0.1 * upP;
          headYaw = -0.14 * upP;
        } else {
          // 4b: Drink disappears behind back; lower empty arm smoothly down beside hip
          const lowerP = smooth01((stowP - 0.44) / 0.56);
          cupVis = false;
          rUpperPitch = THREE.MathUtils.lerp(backUpperPitch, 0, lowerP);
          rUpperYaw = THREE.MathUtils.lerp(backUpperYaw, 0, lowerP);
          rUpperRoll = THREE.MathUtils.lerp(backUpperRoll, rightRelax, lowerP);
          rLowerPitch = THREE.MathUtils.lerp(backLowerPitch, -0.15, lowerP);
          spineYaw = THREE.MathUtils.lerp(-0.1, 0, lowerP);
          headYaw = THREE.MathUtils.lerp(-0.14, 0, lowerP);
        }
      }

      this.drinkPropVisible = cupVis;
      this.drinkSipWeight = sipW;

      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        hipsCap.node.position.copy(hipsCap.restPos);
      }

      this.applyCharSpacePose('hips', 0.01, spineYaw * 0.25, 0);
      this.applyCharSpacePose('spine', spinePitch * strength, spineYaw * strength, 0);
      this.applyCharSpacePose('chest', chestPitch * strength, spineYaw * 0.65 * strength, 0);
      this.applyCharSpacePose('neck', headPitch * 0.35 * headMult, headYaw * 0.35, 0);
      this.applyCharSpacePose('head', headPitch * 0.65 * headMult, headYaw * 0.65, headRoll);

      // Right arm holds/retrieves/stows drink; Left arm rests cleanly by side
      this.applyCharSpacePose('rightUpperArm', rUpperPitch * strength, rUpperYaw, rUpperRoll, true);
      this.applyCharSpacePoseLiveParent('rightLowerArm', rLowerPitch * strength, rLowerYaw, rLowerRoll, true);
      this.applyAnatomicalHandPose(
        'right',
        cupVis
          ? {
              twist: THREE.MathUtils.lerp(0.06, 0.34, sipW),
              extend: 0.04,
              radial: THREE.MathUtils.lerp(-0.18, 0.32, sipW),
            }
          : { twist: -0.14, extend: -0.06, radial: -0.08 }
      );

      this.applyCharSpacePose('leftUpperArm', Math.sin(t * 1.65) * 0.025 * strength, 0, leftRelax + breath * 0.015, false);
      this.applyCharSpacePose('leftLowerArm', -0.15 * strength, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: -0.14, extend: -0.06, radial: -0.08 });

      // Grounded comfortable stance
      this.applyCharSpacePose('leftUpperLeg', -0.03 * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', -0.02 * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', 0.07 * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.05 * strength, 0, 0, true);
      this.pinFeetToGround();
      return 14;
    }

    if (slot === 'wave') {
      const wavePhase = t * 7.4;
      const wave = Math.sin(wavePhase);
      const waveCos = Math.cos(wavePhase);
      const waveLag = Math.sin(wavePhase - 0.5);
      const armScale = THREE.MathUtils.clamp(slotTuning.armSwing, 0.7, 1.35);
      const leanBias = THREE.MathUtils.degToRad(slotTuning.torsoLean);
      const useLeft = this.hasRightHeldItem() && !this.hasLeftHeldItem();
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        hipsCap.node.position.copy(hipsCap.restPos);
      }
      this.applyCharSpacePose('hips', leanBias * 0.15, (useLeft ? 0.03 : -0.03) * strength, 0);
      this.applyCharSpacePose(
        'spine',
        -0.03 * strength + leanBias * 0.4,
        (useLeft ? 0.08 : -0.08) * strength,
        wave * 0.045 * strength
      );
      this.applyCharSpacePose('chest', -0.02 * strength + leanBias * 0.2, (useLeft ? 0.04 : -0.04) * strength, wave * 0.025 * strength);
      this.applyCharSpacePose('neck', -0.02 * headMult, Math.sin(t * 2.2) * 0.04 * headMult, (useLeft ? -0.03 : 0.03) * headMult);
      this.applyCharSpacePose('head', -0.04 * headMult, Math.sin(t * 2.2) * 0.1 * headMult, (useLeft ? -0.09 : 0.09) * headMult + wave * 0.03 * headMult);
      this.applyCharSpacePose('leftShoulder', 0, 0, useLeft ? 0.06 + wave * 0.06 : 0, false);
      this.applyCharSpacePose('rightShoulder', 0, 0, useLeft ? 0 : -0.06 - wave * 0.06, true);
      if (useLeft) {
        this.applyCharSpacePose(
          'leftUpperArm',
          -0.14 + wave * 0.05,
          -0.22,
          leftRelax + 1.24 + wave * 0.16 * armScale,
          false
        );
        this.applyCharSpacePoseLiveParent(
          'leftLowerArm',
          waveCos * 0.07,
          0,
          (Math.PI * 0.5 + wave * 0.48 * armScale) * THREE.MathUtils.clamp(armScale, 0.85, 1.15),
          false
        );
        this.applyAnatomicalHandPose('left', {
          twist: 1.54 + waveLag * 0.14,
          extend: 0.08 + wave * 0.08,
          radial: waveLag * 0.54,
        });
        this.applyCharSpacePose('rightUpperArm', -0.22 * strength, 0.12, rightRelax * 0.88 - 0.1, true);
        this.applyCharSpacePoseLiveParent('rightLowerArm', -0.88 * strength, 0.12, 0.04, true);
        this.applyAnatomicalHandPose('right', { twist: 0.16, extend: 0.08, radial: -0.32 });
      } else {
        this.applyCharSpacePose(
          'rightUpperArm',
          -0.14 + wave * 0.05,
          0.22,
          rightRelax - 1.24 - wave * 0.16 * armScale,
          true
        );
        this.applyCharSpacePoseLiveParent(
          'rightLowerArm',
          waveCos * 0.07,
          0,
          -(Math.PI * 0.5 + wave * 0.48 * armScale) * THREE.MathUtils.clamp(armScale, 0.85, 1.15),
          true
        );
        this.applyAnatomicalHandPose('right', {
          twist: 1.54 + waveLag * 0.14,
          extend: 0.08 + wave * 0.08,
          radial: waveLag * 0.54,
        });
        this.applyCharSpacePose('leftUpperArm', 0.04 * strength, 0, leftRelax, false);
        this.applyCharSpacePose('leftLowerArm', -0.16 * strength, 0, 0, false);
        this.applyAnatomicalHandPose('left', { twist: -0.14, extend: -0.06, radial: -0.08 });
      }
      // Clean grounded standing legs so transitioning from walk -> wave never leaves bent knees
      this.applyCharSpacePoseDecoupled('leftUpperLeg', -0.02 * strength, 0, 0, false);
      this.applyCharSpacePoseDecoupled('rightUpperLeg', -0.015 * strength, 0, 0, true);
      this.applyCharSpacePoseLiveParent('leftLowerLeg', 0.05 * strength, 0, 0, false);
      this.applyCharSpacePoseLiveParent('rightLowerLeg', 0.04 * strength, 0, 0, true);
      this.applyCharSpacePoseDecoupled('leftFoot', 0, 0, 0, false);
      this.applyCharSpacePoseDecoupled('rightFoot', 0, 0, 0, true);
      this.pinFeetToGround();
      return 16;
    }

    if (slot === 'idle') {
      const breath = Math.sin(t * 2.0);
      const lookYaw = Math.sin(t * 0.85) * 0.12 * headMult;
      const lookPitch = Math.sin(t * 1.15) * 0.022 * headMult;
      const lookRoll = Math.sin(t * 0.65) * 0.03 * headMult;
      const leanBias = THREE.MathUtils.degToRad(slotTuning.torsoLean);
      const kneeSoft = THREE.MathUtils.clamp(slotTuning.kneeBend, 0.15, 1.85);
      const armSway = 0.032 * strength * slotTuning.armSwing;
      const hasRightItem = this.hasRightHeldItem();
      const hasLeftItem = this.hasLeftHeldItem();

      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        hipsCap.node.position.copy(hipsCap.restPos);
      }

      this.applyCharSpacePose('hips', leanBias * 0.25, Math.sin(t * 0.95) * 0.03 * strength, 0);
      this.applyCharSpacePose(
        'spine',
        leanBias * 0.45 + breath * 0.028 * strength,
        0,
        Math.sin(t * 0.95) * 0.02 * strength
      );
      this.applyCharSpacePose('chest', leanBias * 0.3 + breath * 0.035 * strength, 0, 0);
      this.applyCharSpacePose('neck', (-leanBias * 0.35 + lookPitch * 0.35) * headMult, lookYaw * 0.35, 0);
      this.applyCharSpacePose('head', -leanBias * 0.45 * headMult + lookPitch, lookYaw, lookRoll);

      // Left arm: relaxed natural side hang, or balanced off-hand ready carry if holding an item
      if (hasLeftItem) {
        this.applyCharSpacePose('leftUpperArm', -0.16 + breath * 0.025, 0.08, leftRelax + 0.14 + breath * 0.015, false);
        this.applyCharSpacePoseLiveParent('leftLowerArm', (-0.68 - breath * 0.03) * strength, -0.08, 0, false);
        this.applyAnatomicalHandPose('left', {
          twist: 0.14,
          extend: 0.06,
          radial: -0.34 + breath * 0.02,
        });
      } else {
        this.applyCharSpacePose('leftUpperArm', Math.sin(t * 1.85) * armSway, 0, leftRelax + breath * 0.02, false);
        this.applyCharSpacePose('leftLowerArm', -0.15 * strength, 0, 0, false);
        this.applyAnatomicalHandPose('left', {
          twist: -0.14,
          extend: -0.06 + breath * 0.025,
          radial: -0.08,
        });
      }

      // Right arm: combat/tool ready hold when holding an item, or relaxed natural hang when empty
      if (hasRightItem) {
        this.applyCharSpacePose('rightUpperArm', -0.16 + breath * 0.025, -0.08, rightRelax - 0.14 - breath * 0.015, true);
        this.applyCharSpacePoseLiveParent('rightLowerArm', (-0.68 - breath * 0.03) * strength, 0.08, 0, true);
        this.applyAnatomicalHandPose('right', {
          twist: 0.14,
          extend: 0.06,
          radial: -0.36 + breath * 0.02,
        });
      } else {
        this.applyCharSpacePose('rightUpperArm', -Math.sin(t * 1.85) * armSway, 0, rightRelax - breath * 0.02, true);
        this.applyCharSpacePose('rightLowerArm', -0.15 * strength, 0, 0, true);
        this.applyAnatomicalHandPose('right', {
          twist: -0.14,
          extend: -0.06 + breath * 0.025,
          radial: -0.08,
        });
      }

      this.runBlend = THREE.MathUtils.damp(this.runBlend, 0, 8, clampedDt);
      const strideBias = 0.03 * strength * slotTuning.strideLength;
      const idleFeetSpreadRad = THREE.MathUtils.degToRad(slotTuning.feetSpreadDeg);
      const lIdleLegCap = this.settings.boneMap.leftUpperLeg
        ? this.allBones.get(this.settings.boneMap.leftUpperLeg)
        : undefined;
      const rIdleLegCap = this.settings.boneMap.rightUpperLeg
        ? this.allBones.get(this.settings.boneMap.rightUpperLeg)
        : undefined;
      const lIdleOutSign =
        lIdleLegCap && Math.abs(lIdleLegCap.charPosX) > 0.01 ? Math.sign(lIdleLegCap.charPosX) : 1;
      const rIdleOutSign =
        rIdleLegCap && Math.abs(rIdleLegCap.charPosX) > 0.01 ? Math.sign(rIdleLegCap.charPosX) : -1;
      this.applyCharSpacePoseDecoupled(
        'leftUpperLeg',
        -0.04 * kneeSoft * strength - strideBias,
        0,
        lIdleOutSign * idleFeetSpreadRad,
        false
      );
      this.applyCharSpacePoseDecoupled(
        'rightUpperLeg',
        -0.02 * kneeSoft * strength + strideBias,
        0,
        rIdleOutSign * idleFeetSpreadRad,
        true
      );
      this.applyCharSpacePoseLiveParent('leftLowerLeg', 0.09 * kneeSoft * strength, 0, 0, false);
      this.applyCharSpacePoseLiveParent('rightLowerLeg', 0.06 * kneeSoft * strength, 0, 0, true);
      this.applyCharSpacePoseDecoupled('leftFoot', 0, 0, 0, false);
      this.applyCharSpacePoseDecoupled('rightFoot', 0, 0, 0, true);
      this.pinFeetToGround();
      return 16;
    }

    if (slot === 'walk' || slot === 'run') {
      const targetRun = slot === 'run' ? 1 : 0;
      if (clampedDt > 0.0001) {
        this.runBlend = THREE.MathUtils.damp(this.runBlend, targetRun, 7.5, clampedDt);
      } else {
        this.runBlend = targetRun;
      }
      const rb = this.runBlend;

      const walkTuning = resolveSlotMotionTuning(this.settings, 'walk');
      const runTuning = resolveSlotMotionTuning(this.settings, 'run');
      const gaitOv = this.activeWalkGaitOverride;
      const speedMult = THREE.MathUtils.lerp(walkTuning.speedMultiplier, runTuning.speedMultiplier, rb);
      const strideScale =
        THREE.MathUtils.lerp(walkTuning.strideLength, runTuning.strideLength, rb) *
        THREE.MathUtils.clamp(gaitOv?.stepLength ?? 1.0, 0.35, 1.65);
      const kneeScale =
        THREE.MathUtils.lerp(walkTuning.kneeBend, runTuning.kneeBend, rb) *
        THREE.MathUtils.clamp(gaitOv?.kneeLift ?? 1.0, 0.4, 1.7);
      const feetSpreadDeg =
        THREE.MathUtils.lerp(walkTuning.feetSpreadDeg, runTuning.feetSpreadDeg, rb) +
        THREE.MathUtils.clamp(gaitOv?.feetSpreadDeg ?? 0, -16, 16);
      const armSwingScale =
        THREE.MathUtils.lerp(walkTuning.armSwing, runTuning.armSwing, rb) *
        THREE.MathUtils.clamp(gaitOv?.armSwing ?? 1.0, 0, 1.85);
      const armSideOffset = THREE.MathUtils.lerp(walkTuning.armSideOffsetDeg, runTuning.armSideOffsetDeg, rb);
      const bounceScale =
        THREE.MathUtils.lerp(walkTuning.bounce, runTuning.bounce, rb) *
        THREE.MathUtils.clamp(gaitOv?.bob ?? 1.0, 0, 2.0);
      const swayScale = THREE.MathUtils.clamp(gaitOv?.sway ?? 0.45, 0, 2.0);
      const postureBias = THREE.MathUtils.clamp(gaitOv?.posture ?? 0, -1, 1);
      const shouldersBack = THREE.MathUtils.clamp(gaitOv?.shouldersBack ?? 0.12, -1, 1);
      const headMoodTilt = THREE.MathUtils.clamp(gaitOv?.headTilt ?? 0, -1, 1);
      const leanBiasDeg = THREE.MathUtils.lerp(walkTuning.torsoLean, runTuning.torsoLean, rb);

      const walkArmRelaxL = this.getArmRelaxRoll('leftUpperArm', slot, armSideOffset);
      const walkArmRelaxR = this.getArmRelaxRoll('rightUpperArm', slot, armSideOffset);

      // Grounded, calm natural walk frequency (4.8 rad/s -> ~1.53 steps/s) blending smoothly into run (7.8 rad/s)
      const freq = THREE.MathUtils.lerp(4.8, 7.8, rb);
      const safeSpeed = THREE.MathUtils.clamp(speed * speedMult, 0.2, 2.5);
      if (clampedDt > 0.0001) {
        this.locoPhase = (this.locoPhase + clampedDt * freq * safeSpeed) % (Math.PI * 200);
      }

      // Phase aligned to Reference Cycle:
      // phi = 0 -> CONTACT | 0.28*PI -> DOWN | 0.55*PI -> PASSING (stance) | 0.80*PI -> UP | 1.44*PI -> PASSING (swing knee peak)
      const phiL = this.locoPhase;
      const phiR = this.locoPhase + Math.PI;
      const swingSin = Math.cos(phiL); // +1 when Left leg is forward (Contact), -1 when Right leg is forward

      const legAmp = Math.min(1.18, THREE.MathUtils.lerp(0.45, 0.65, rb) * strength * strideScale);
      const armAmp = THREE.MathUtils.lerp(0.24, 0.56, rb) * strength * armSwingScale;
      const kneeAmp = THREE.MathUtils.lerp(0.95, 1.22, rb) * strength * kneeScale;
      const lean =
        THREE.MathUtils.lerp(0.045, 0.13, rb) * strength +
        THREE.MathUtils.degToRad(leanBiasDeg) +
        postureBias * 0.22;

      // Double-frequency hip bob + charming side-to-side hip sway (compensated cleanly in socket roll so planted feet stay locked in X!)
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      let lateralHipShiftX = 0;
      if (hipsCap) {
        const refLen = Math.max(0.05, Math.min(1.5, Math.abs(hipsCap.charRestY) || 0.8));
        const bobWave = -Math.sin(2 * phiL);
        const dipRatio = THREE.MathUtils.lerp(0.042, 0.06, rb);
        const riseRatio = THREE.MathUtils.lerp(0.022, 0.044, rb);
        const bounce = (bobWave < 0 ? bobWave * dipRatio : bobWave * riseRatio) * refLen * bounceScale * strength;
        lateralHipShiftX = swingSin * 0.024 * refLen * Math.max(0, swayScale - 0.25) * strength;
        this.setHipsCharOffset(hipsCap, lateralHipShiftX, bounce, 0);
      }

      const swayRollFactor = 0.65 + swayScale * 0.95;
      const hipsYawY = -swingSin * THREE.MathUtils.lerp(0.065, 0.1, rb) * (0.8 + swayScale * 0.35) * strength;
      const hipsRollZ = swingSin * THREE.MathUtils.lerp(0.032, 0.042, rb) * swayRollFactor * strength;
      const chestOpenPitch = -shouldersBack * 0.12;
      const shoulderSwayRoll = -swingSin * 0.042 * swayScale * strength;

      this.applyCharSpacePose('hips', lean * 0.25, hipsYawY, hipsRollZ);
      this.applyCharSpacePose(
        'spine',
        lean * 0.48 + chestOpenPitch * 0.35,
        swingSin * THREE.MathUtils.lerp(0.07, 0.11, rb) * (0.8 + swayScale * 0.3) * strength,
        shoulderSwayRoll * 0.55
      );
      this.applyCharSpacePose(
        'chest',
        lean * 0.32 + chestOpenPitch * 0.65 - Math.sin(phiL * 2) * 0.018 * bounceScale,
        swingSin * THREE.MathUtils.lerp(0.055, 0.09, rb) * (0.8 + swayScale * 0.35) * strength,
        shoulderSwayRoll * 0.75
      );
      // Pull clavicles gently back for proud/optimistic posture, or roll forward when sad/slumped
      this.applyCharSpacePose(
        'leftShoulder',
        -shouldersBack * 0.07,
        shouldersBack * 0.16,
        -shouldersBack * 0.05 + shoulderSwayRoll * 0.45,
        false
      );
      this.applyCharSpacePose(
        'rightShoulder',
        -shouldersBack * 0.07,
        -shouldersBack * 0.16,
        shouldersBack * 0.05 + shoulderSwayRoll * 0.45,
        true
      );

      const headMoodPitch = -headMoodTilt * 0.24;
      const headSwayRoll = -swingSin * 0.052 * Math.max(0, swayScale - 0.15) * headMult;
      const headJauntyBob = -Math.sin(phiL * 2) * (0.022 + Math.max(0, headMoodTilt) * 0.025) * bounceScale;
      this.applyCharSpacePose(
        'neck',
        (-lean * 0.35 + headMoodPitch * 0.35) * headMult,
        -swingSin * 0.045 * headMult,
        headSwayRoll * 0.35
      );
      this.applyCharSpacePose(
        'head',
        (-lean * 0.42 + headMoodPitch * 0.65 + headJauntyBob) * headMult,
        -swingSin * 0.055 * headMult,
        headSwayRoll * 0.65
      );

      // Compute symmetric Contact -> Down -> Passing -> Up thigh, knee, and foot pitch angles
      const evalLeg = (phi: number) => {
        const thigh = -Math.cos(phi) * legAmp - 0.025 * legAmp;
        // Stance weight-absorption bend around Down (~0.28*PI)
        const stanceDown = Math.pow(Math.max(0, Math.cos(phi - 0.28 * Math.PI)), 2.6);
        // Swing knee flexion peaking cleanly at Passing (~1.44*PI) as leg bends to clear the floor
        const swingPass = Math.pow(Math.max(0, Math.cos(phi - 1.44 * Math.PI)), 1.65);
        const baseKnee = THREE.MathUtils.lerp(0.05, 0.14, rb);
        const stanceAmp = THREE.MathUtils.lerp(0.42, 0.52, rb);
        const swingPassAmp = THREE.MathUtils.lerp(0.95, 1.24, rb);
        const knee = (baseKnee + stanceDown * stanceAmp + swingPass * swingPassAmp) * kneeAmp;

        // Ankle pitch in character space: gentle heel-strike, flat planted sole through stance, smooth toe-off
        const heelStrike = Math.pow(Math.max(0, Math.cos(phi - 0.02 * Math.PI)), 5.0);
        const toeOff = Math.pow(Math.max(0, Math.cos(phi - 1.08 * Math.PI)), 3.2);
        const swingLift = Math.pow(Math.max(0, Math.cos(phi - 1.55 * Math.PI)), 2.2);
        const footPitch =
          (-heelStrike * THREE.MathUtils.lerp(0.12, 0.16, rb) +
            toeOff * THREE.MathUtils.lerp(0.22, 0.34, rb) -
            swingLift * THREE.MathUtils.lerp(0.07, 0.11, rb)) *
          strength;
        return { thigh, knee, footPitch };
      };

      const leftLeg = evalLeg(phiL);
      const rightLeg = evalLeg(phiR);

      // Keep feet tracking cleanly straight ahead (no side-to-side slide from pelvis roll/yaw/sway)
      // with subtle natural biped inward track bias (-2°) plus the user's Walk Feel Feet Spread slider.
      const lLegCap = this.settings.boneMap.leftUpperLeg
        ? this.allBones.get(this.settings.boneMap.leftUpperLeg)
        : undefined;
      const rLegCap = this.settings.boneMap.rightUpperLeg
        ? this.allBones.get(this.settings.boneMap.rightUpperLeg)
        : undefined;
      const lLegOutSign = lLegCap && Math.abs(lLegCap.charPosX) > 0.01 ? Math.sign(lLegCap.charPosX) : 1;
      const rLegOutSign = rLegCap && Math.abs(rLegCap.charPosX) > 0.01 ? Math.sign(rLegCap.charPosX) : -1;
      const effectiveLegSpreadRad = THREE.MathUtils.degToRad(feetSpreadDeg - 2.0);

      // Analytically cancel lateral hip-socket shift caused by pelvis roll/yaw/sway so planted feet stay locked in X
      const minFootY =
        this.footAnchors.length > 0
          ? Math.min(...this.footAnchors.map((a) => a.restCharY))
          : 0;
      const computeSocketCompRoll = (legCap: CapturedBone | undefined): number => {
        if (!hipsCap || !legCap) return 0;
        const hipsDropY = hipsCap.charRestY - legCap.charRestY;
        const legLen = Math.max(0.25, legCap.charRestY - minFootY);
        const deltaSocketX =
          lateralHipShiftX +
          hipsDropY * Math.sin(hipsRollZ) +
          legCap.charPosX * (Math.cos(hipsYawY) - 1);
        return THREE.MathUtils.clamp(-deltaSocketX / legLen, -0.22, 0.22);
      };
      const leftSocketComp = computeSocketCompRoll(lLegCap);
      const rightSocketComp = computeSocketCompRoll(rLegCap);

      this.applyCharSpacePoseDecoupled(
        'leftUpperLeg',
        leftLeg.thigh,
        0,
        lLegOutSign * effectiveLegSpreadRad + leftSocketComp,
        false
      );
      this.applyCharSpacePoseDecoupled(
        'rightUpperLeg',
        rightLeg.thigh,
        0,
        rLegOutSign * effectiveLegSpreadRad + rightSocketComp,
        true
      );
      this.applyCharSpacePoseLiveParent('leftLowerLeg', leftLeg.knee, 0, 0, false);
      this.applyCharSpacePoseLiveParent('rightLowerLeg', rightLeg.knee, 0, 0, true);
      this.applyCharSpacePoseDecoupled('leftFoot', leftLeg.footPitch, 0, 0, false);
      this.applyCharSpacePoseDecoupled('rightFoot', rightLeg.footPitch, 0, 0, true);

      // Arms counter-swing naturally when empty, or carry weapons/tools steadily clear of thighs when held
      const hasRightItem = this.hasRightHeldItem();
      const hasLeftItem = this.hasLeftHeldItem();
      const elbowBase = THREE.MathUtils.lerp(0.18, 0.58, rb) * strength;
      const elbowSwing = THREE.MathUtils.lerp(0.16, 0.34, rb) * strength * THREE.MathUtils.clamp(armSwingScale, 0.2, 1.6);
      const leftElbow = -elbowBase - Math.max(0, -swingSin) * elbowSwing;
      const rightElbow = -elbowBase - Math.max(0, swingSin) * elbowSwing;
      const stepBob = Math.sin(phiL * 2);
      const armPostureBias = shouldersBack * 0.11;

      if (hasLeftItem) {
        const carrySwing = swingSin * armAmp * 0.36;
        this.applyCharSpacePose('leftUpperArm', -0.16 + carrySwing, 0.08, walkArmRelaxL + 0.14, false);
        this.applyCharSpacePoseLiveParent('leftLowerArm', THREE.MathUtils.lerp(-0.66, -0.92, rb) * strength - stepBob * 0.04, -0.08, 0, false);
        this.applyAnatomicalHandPose('left', {
          twist: 0.14,
          extend: 0.06,
          radial: THREE.MathUtils.lerp(-0.34, -0.42, rb) + stepBob * 0.03,
        });
      } else {
        this.applyCharSpacePose('leftUpperArm', swingSin * armAmp + armPostureBias, 0, walkArmRelaxL, false);
        this.applyCharSpacePose('leftLowerArm', leftElbow, 0, 0, false);
        this.applyAnatomicalHandPose('left', {
          twist: THREE.MathUtils.lerp(-0.14, -0.26, rb) - swingSin * 0.1,
          extend: -0.04 - swingSin * 0.12 + rb * 0.08,
          radial: -0.07,
        });
      }

      if (hasRightItem) {
        const carrySwing = -swingSin * armAmp * 0.36;
        this.applyCharSpacePose('rightUpperArm', -0.16 + carrySwing, -0.08, walkArmRelaxR - 0.14, true);
        this.applyCharSpacePoseLiveParent('rightLowerArm', THREE.MathUtils.lerp(-0.66, -0.92, rb) * strength - stepBob * 0.04, 0.08, 0, true);
        this.applyAnatomicalHandPose('right', {
          twist: 0.14,
          extend: 0.06,
          radial: THREE.MathUtils.lerp(-0.36, -0.44, rb) + stepBob * 0.03,
        });
      } else {
        this.applyCharSpacePose('rightUpperArm', -swingSin * armAmp + armPostureBias, 0, walkArmRelaxR, true);
        this.applyCharSpacePose('rightLowerArm', rightElbow, 0, 0, true);
        this.applyAnatomicalHandPose('right', {
          twist: THREE.MathUtils.lerp(-0.14, -0.26, rb) + swingSin * 0.1,
          extend: -0.04 + swingSin * 0.12 + rb * 0.08,
          radial: -0.07,
        });
      }
      if (rb < 0.15) {
        this.pinFeetToGround();
      } else {
        this.preventFootPenetration();
      }

      return 16;
    }

    // Smoothly decay runBlend when not walking/running
    this.runBlend = THREE.MathUtils.damp(this.runBlend, 0, 8, clampedDt);

    if (slot === 'jump') {
      const hover = Math.sin(t * 4.5);
      const kneeScale = slotTuning.kneeBend;
      const armScale = slotTuning.armSwing;
      const leanBias = THREE.MathUtils.degToRad(slotTuning.torsoLean);
      this.applyCharSpacePose('spine', (-0.08 * strength) + leanBias * 0.5, 0, 0);
      this.applyCharSpacePose('chest', (-0.06 * strength) + leanBias * 0.4, 0, 0);
      this.applyCharSpacePose('head', -0.14 * headMult, 0, 0);

      // Arms raised slightly outward/upward for balance
      this.applyCharSpacePose('leftUpperArm', -0.48 * strength * armScale, 0, leftRelax * 0.45 + hover * 0.08, false);
      this.applyCharSpacePose('rightUpperArm', -0.48 * strength * armScale, 0, rightRelax * 0.45 - hover * 0.08, true);
      this.applyCharSpacePose('leftLowerArm', -0.45 * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', -0.45 * strength, 0, 0, true);
      this.applyAnatomicalHandPose(
        'left',
        this.hasLeftHeldItem()
          ? { twist: 0.16, extend: 0.08, radial: -0.36 }
          : { twist: -0.35, extend: 0.28, radial: 0.06 }
      );
      this.applyAnatomicalHandPose(
        'right',
        this.hasRightHeldItem()
          ? { twist: 0.16, extend: 0.08, radial: -0.36 }
          : { twist: -0.35, extend: 0.28, radial: 0.06 }
      );

      // Knees tucked mid-air
      this.applyCharSpacePose('leftUpperLeg', -0.48 * strength * slotTuning.strideLength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', -0.26 * strength * slotTuning.strideLength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', 0.85 * strength * kneeScale, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.55 * strength * kneeScale, 0, 0, true);
      return 16;
    }

    if (slot === 'swim') {
      const stroke = Math.sin(t * 5.2);
      const strokeCos = Math.cos(t * 5.2);
      const kick = Math.sin(t * 10.4);
      const armScale = slotTuning.armSwing;
      const kneeScale = slotTuning.kneeBend;
      const leanBias = THREE.MathUtils.degToRad(slotTuning.torsoLean);

      this.applyCharSpacePose('spine', 0.22 * strength + leanBias * 0.5, stroke * 0.16 * strength, 0);
      this.applyCharSpacePose('chest', 0.15 * strength + leanBias * 0.4, stroke * 0.14 * strength, 0);
      this.applyCharSpacePose('head', -0.34 * headMult, stroke * 0.12 * headMult, 0);

      // Alternating sweeping swim strokes with cupped pronated paddle hands
      this.applyCharSpacePose('leftUpperArm', (-0.85 + stroke * 0.72 * armScale) * strength, 0, leftRelax * 0.4 + strokeCos * 0.28, false);
      this.applyCharSpacePose('rightUpperArm', (-0.85 - stroke * 0.72 * armScale) * strength, 0, rightRelax * 0.4 - strokeCos * 0.28, true);
      this.applyCharSpacePose('leftLowerArm', (-0.38 - Math.max(0, stroke) * 0.42) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.38 - Math.max(0, -stroke) * 0.42) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -1.02, extend: stroke * 0.22, radial: -0.06 });
      this.applyAnatomicalHandPose('right', { twist: -1.02, extend: -stroke * 0.22, radial: -0.06 });

      // Flutter kick
      this.applyCharSpacePose('leftUpperLeg', (0.2 + kick * 0.38 * slotTuning.strideLength) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', (0.2 - kick * 0.38 * slotTuning.strideLength) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', (0.24 + Math.max(0, kick) * 0.32) * strength * kneeScale, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', (0.24 + Math.max(0, -kick) * 0.32) * strength * kneeScale, 0, 0, true);
      return 16;
    }

    if (slot === 'attack' || slot === 'swing') {
      // Forehand sword/axe swing: wind back with wrist cock -> pronating ulnar whip through strike -> recover
      const cycle = (this.attackElapsed % 0.48) / 0.48;
      const armScale = slotTuning.armSwing;
      const kneeScale = slotTuning.kneeBend;
      const leanBias = THREE.MathUtils.degToRad(slotTuning.torsoLean);

      let torsoYaw = 0;
      let torsoPitch = 0;
      let rArmPitch = 0;
      let rArmYaw = 0;
      let rArmRollOffset = 0;
      let rElbowPitch = -0.18;
      let rElbowRoll = 0;
      let rWristTwist = 0.18;
      let rWristExtend = 0.06;
      let rWristRadial = -0.36;
      let lArmPitch = 0;
      let lArmRollOffset = 0;

      if (cycle < 0.30) {
        // Phase 1: Wind-up outward — forearm supinates & wrist cocks back radially to load the strike
        const w = Math.sin((cycle / 0.30) * Math.PI * 0.5);
        torsoYaw = -0.44 * w;
        torsoPitch = -0.08 * w;
        rArmPitch = 0.34 * w;
        rArmYaw = -0.74 * w;
        rArmRollOffset = -1.16 * w;
        rElbowPitch = THREE.MathUtils.lerp(-0.18, 0.94, w);
        rElbowRoll = -0.36 * w;
        rWristTwist = THREE.MathUtils.lerp(0.18, 0.58, w);
        rWristExtend = THREE.MathUtils.lerp(0.06, 0.34, w);
        rWristRadial = THREE.MathUtils.lerp(-0.34, 0.26, w);
        lArmPitch = -0.22 * w;
        lArmRollOffset = 0.22 * w;
      } else if (cycle < 0.68) {
        // Phase 2: Drive torso & arm through slash — forearm pronates & wrist whips into strong ulnar snap
        const s = (cycle - 0.30) / 0.38;
        const ease = 1 - Math.pow(1 - s, 2.8);
        torsoYaw = THREE.MathUtils.lerp(-0.44, 0.56, ease);
        torsoPitch = THREE.MathUtils.lerp(-0.08, 0.22, ease);
        rArmPitch = THREE.MathUtils.lerp(0.34, -1.08, ease);
        rArmYaw = THREE.MathUtils.lerp(-0.74, 1.18, ease);
        rArmRollOffset = THREE.MathUtils.lerp(-1.16, -0.46, ease);
        rElbowPitch =
          s < 0.45
            ? THREE.MathUtils.lerp(0.94, -0.24, s / 0.45)
            : THREE.MathUtils.lerp(-0.24, -0.68, (s - 0.45) / 0.55);
        rElbowRoll = THREE.MathUtils.lerp(-0.36, 0.28, ease);
        rWristTwist = THREE.MathUtils.lerp(0.58, -0.52, ease);
        rWristExtend = THREE.MathUtils.lerp(0.34, -0.12, ease);
        rWristRadial = THREE.MathUtils.lerp(0.26, -0.64, ease);
        lArmPitch = THREE.MathUtils.lerp(-0.22, 0.38, ease);
        lArmRollOffset = THREE.MathUtils.lerp(0.22, 0.14, ease);
      } else {
        // Phase 3: Smooth recovery back to combat-ready ulnar-tilted stance
        const r = (cycle - 0.68) / 0.32;
        const ease = r * r * (3 - 2 * r);
        torsoYaw = THREE.MathUtils.lerp(0.56, 0, ease);
        torsoPitch = THREE.MathUtils.lerp(0.22, 0, ease);
        rArmPitch = THREE.MathUtils.lerp(-1.08, -0.16, ease);
        rArmYaw = THREE.MathUtils.lerp(1.18, -0.06, ease);
        rArmRollOffset = THREE.MathUtils.lerp(-0.46, -0.12, ease);
        rElbowPitch = THREE.MathUtils.lerp(-0.68, -0.48, ease);
        rElbowRoll = THREE.MathUtils.lerp(0.28, 0, ease);
        rWristTwist = THREE.MathUtils.lerp(-0.52, 0.18, ease);
        rWristExtend = THREE.MathUtils.lerp(-0.12, 0.06, ease);
        rWristRadial = THREE.MathUtils.lerp(-0.64, -0.36, ease);
        lArmPitch = THREE.MathUtils.lerp(0.38, 0, ease);
        lArmRollOffset = THREE.MathUtils.lerp(0.14, 0, ease);
      }

      this.applyCharSpacePose('spine', torsoPitch * 0.6 * strength + leanBias * 0.5, torsoYaw * 0.55 * strength, 0);
      this.applyCharSpacePose('chest', torsoPitch * 0.45 * strength + leanBias * 0.4, torsoYaw * 0.45 * strength, 0);
      this.applyCharSpacePose('head', -torsoPitch * 0.25 * headMult, -torsoYaw * 0.65 * headMult, 0);

      this.applyCharSpacePose(
        'rightUpperArm',
        rArmPitch * strength * armScale,
        rArmYaw * strength,
        rightRelax + rArmRollOffset * strength * armScale,
        true
      );
      this.applyCharSpacePose(
        'rightLowerArm',
        rElbowPitch * strength,
        0,
        rElbowRoll * strength * armScale,
        true
      );
      this.applyAnatomicalHandPose('right', {
        twist: rWristTwist,
        extend: rWristExtend,
        radial: rWristRadial,
      });

      // Left arm braces outward/back for balance
      this.applyCharSpacePose(
        'leftUpperArm',
        lArmPitch * strength * armScale,
        0,
        leftRelax + lArmRollOffset * strength,
        false
      );
      this.applyCharSpacePose('leftLowerArm', -0.45 * strength, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: -0.22, extend: 0.12, radial: -0.1 });

      // Athletic split stance
      this.applyCharSpacePose('leftUpperLeg', -0.24 * strength * slotTuning.strideLength, 0, 0, false);
      this.applyCharSpacePose('leftLowerLeg', 0.28 * strength * kneeScale, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', 0.22 * strength * slotTuning.strideLength, 0, 0, true);
      this.applyCharSpacePose('rightLowerLeg', 0.24 * strength * kneeScale, 0, 0, true);
      return 24;
    }

    if (slot === 'sit') {
      const breath = Math.sin(t * 1.8);
      const lookYaw = Math.sin(t * 0.65) * 0.14 * headMult;
      const kneeScale = THREE.MathUtils.clamp(slotTuning.kneeBend, 0.4, 1.5);
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const refLen = Math.max(0.05, Math.abs(hipsCap.charRestY) || 0.8);
        this.shiftHipsCharY(hipsCap, -0.8 * refLen);
      }
      this.applyCharSpacePose('hips', -0.06, 0, 0);
      this.applyCharSpacePose('spine', 0.08 + breath * 0.02, 0, 0);
      this.applyCharSpacePose('chest', 0.06 + breath * 0.025, 0, 0);
      this.applyCharSpacePose('head', -0.04 * headMult, lookYaw, 0);
      this.applyCharSpacePose('leftUpperLeg', -1.32 * strength, 0, -0.09, false);
      this.applyCharSpacePose('rightUpperLeg', -1.32 * strength, 0, 0.09, true);
      this.applyCharSpacePose('leftLowerLeg', 1.44 * kneeScale * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 1.44 * kneeScale * strength, 0, 0, true);
      this.applyCharSpacePose('leftUpperArm', -0.42 * strength, 0, leftRelax * 0.85, false);
      this.applyCharSpacePose('rightUpperArm', -0.42 * strength, 0, rightRelax * 0.85, true);
      this.applyCharSpacePose('leftLowerArm', -0.62 * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', -0.62 * strength, 0, 0, true);
      // Palms rest naturally downward on thighs/lap unless holding an object
      this.applyAnatomicalHandPose(
        'left',
        this.hasLeftHeldItem()
          ? { twist: 0.16, extend: 0.06, radial: -0.28 }
          : { twist: -0.82, extend: -0.12, radial: -0.06 }
      );
      this.applyAnatomicalHandPose(
        'right',
        this.hasRightHeldItem()
          ? { twist: 0.16, extend: 0.06, radial: -0.28 }
          : { twist: -0.82, extend: -0.12, radial: -0.06 }
      );
      return 16;
    }

    if (slot === 'rideHorse') {
      const bounce = Math.sin(t * 6.8) * 0.5 + 0.5;
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const refLen = Math.max(0.05, Math.abs(hipsCap.charRestY) || 0.8);
        this.shiftHipsCharY(hipsCap, -(0.05 + bounce * 0.015) * refLen);
      }
      this.applyRideHorseHipSpread();
      this.applyCharSpacePose('hips', 0.07 + bounce * 0.03, 0, 0);
      this.applyCharSpacePose('spine', (0.19 + bounce * 0.03) * strength, 0, 0);
      this.applyCharSpacePose('chest', (0.14 + bounce * 0.02) * strength, 0, 0);
      this.applyCharSpacePose('head', (-0.1 - bounce * 0.02) * headMult, 0, 0);
      this.applyCharSpacePose('leftUpperLeg', -0.74, 0.18, 0.56, false);
      this.applyCharSpacePose('rightUpperLeg', -0.74, -0.18, -0.56, true);
      this.applyCharSpacePose('leftLowerLeg', 1.32, -0.1, -0.3, false);
      this.applyCharSpacePose('rightLowerLeg', 1.32, 0.1, 0.3, true);
      this.applyCharSpacePose('leftFoot', -0.28, 0.1, 0.1, false);
      this.applyCharSpacePose('rightFoot', -0.28, -0.1, -0.1, true);
      const lUpperArmName = this.settings.boneMap.leftUpperArm;
      const rUpperArmName = this.settings.boneMap.rightUpperArm;
      const lLowerArmName = this.settings.boneMap.leftLowerArm;
      const rLowerArmName = this.settings.boneMap.rightLowerArm;
      if (lUpperArmName) this.applyCharSpaceBoneAngles(lUpperArmName, [-34 - bounce * 3, 16, -14], 0, false);
      if (rUpperArmName) this.applyCharSpaceBoneAngles(rUpperArmName, [-34 - bounce * 3, -16, 14], 0, false);
      if (lLowerArmName) this.applyCharSpaceBoneAngles(lLowerArmName, [-48 + bounce * 3, 30, -44], 0, false);
      if (rLowerArmName) this.applyCharSpaceBoneAngles(rLowerArmName, [-48 + bounce * 3, -30, 44], 0, false);
      this.applyAnatomicalHandPose('left', { twist: 0.32, extend: 0.08, radial: -0.22 });
      this.applyAnatomicalHandPose('right', { twist: 0.32, extend: 0.08, radial: -0.22 });
      return 18;
    }

    if (slot === 'sleep') {
      const breath = Math.sin(t * 1.3);
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const restCharH = Math.max(0.35, Math.abs(hipsCap.charRestY) || 0.85);
        this.shiftHipsCharY(hipsCap, -0.78 * restCharH);
      }
      this.applyCharSpacePose('hips', -Math.PI * 0.48, 0, 0);
      this.applyCharSpacePose('spine', breath * 0.02, 0, 0);
      this.applyCharSpacePose('chest', breath * 0.03, 0, 0);
      this.applyCharSpacePose('head', 0.08 * headMult, 0.14 * headMult, 0.08 * headMult);
      this.applyCharSpacePose('leftUpperArm', -0.15, 0, leftRelax * 0.45, false);
      this.applyCharSpacePose('rightUpperArm', -0.15, 0, rightRelax * 0.45, true);
      this.applyCharSpacePose('leftLowerArm', -0.35, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', -0.35, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.35, extend: -0.18, radial: -0.06 });
      this.applyAnatomicalHandPose('right', { twist: -0.35, extend: -0.18, radial: -0.06 });
      this.applyCharSpacePose('leftUpperLeg', -0.08, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', -0.12, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', 0.12, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.16, 0, 0, true);
      return 14;
    }

    if (slot === 'climbVertical') {
      const cyc = t * 5.4;
      const reach = Math.sin(cyc);
      const reachCos = Math.cos(cyc);
      const armScale = slotTuning.armSwing;
      const kneeScale = slotTuning.kneeBend;
      this.applyCharSpacePose('hips', 0.06, reach * 0.09 * strength, 0);
      this.applyCharSpacePose('spine', 0.14 * strength, reach * 0.1 * strength, 0);
      this.applyCharSpacePose('chest', 0.1 * strength, reach * 0.08 * strength, 0);
      this.applyCharSpacePose('head', -0.36 * headMult, 0, 0);
      this.applyCharSpacePose('leftUpperArm', (-1.82 - reach * 0.62 * armScale) * strength, 0, leftRelax * 0.45, false);
      this.applyCharSpacePose('rightUpperArm', (-1.82 + reach * 0.62 * armScale) * strength, 0, rightRelax * 0.45, true);
      this.applyCharSpacePose('leftLowerArm', (-0.75 + reachCos * 0.35) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.75 - reachCos * 0.35) * strength, 0, 0, true);
      // Pronated overhand ledge/rung grip
      this.applyAnatomicalHandPose('left', { twist: -0.95, extend: 0.32, radial: -0.1 });
      this.applyAnatomicalHandPose('right', { twist: -0.95, extend: 0.32, radial: -0.1 });
      this.applyCharSpacePose('leftUpperLeg', (-0.78 + reach * 0.45) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', (-0.78 - reach * 0.45) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', (1.12 - reach * 0.52) * strength * kneeScale, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', (1.12 + reach * 0.52) * strength * kneeScale, 0, 0, true);
      return 18;
    }

    if (slot === 'climbStairs') {
      const cyc = t * 6.4;
      const s = Math.sin(cyc);
      const c = Math.cos(cyc);
      const armScale = slotTuning.armSwing;
      const kneeScale = slotTuning.kneeBend;
      this.applyCharSpacePose('spine', 0.18 * strength, s * 0.07 * strength, 0);
      this.applyCharSpacePose('chest', 0.12 * strength, s * 0.06 * strength, 0);
      this.applyCharSpacePose('head', -0.14 * headMult, 0, 0);
      this.applyCharSpacePose('leftUpperLeg', (-0.52 + s * 0.54) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', (-0.52 - s * 0.54) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', (0.78 + Math.max(0, -s) * 0.65) * strength * kneeScale, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', (0.78 + Math.max(0, s) * 0.65) * strength * kneeScale, 0, 0, true);
      this.applyCharSpacePose('leftUpperArm', -s * 0.42 * armScale * strength, 0, leftRelax, false);
      this.applyCharSpacePose('rightUpperArm', s * 0.42 * armScale * strength, 0, rightRelax, true);
      this.applyCharSpacePose('leftLowerArm', (-0.36 - Math.max(0, c) * 0.25) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.36 - Math.max(0, -c) * 0.25) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.18, extend: s * 0.12, radial: -0.08 });
      this.applyAnatomicalHandPose(
        'right',
        this.hasRightHeldItem()
          ? { twist: 0.16, extend: 0.06, radial: -0.38 }
          : { twist: -0.18, extend: -s * 0.12, radial: -0.08 }
      );
      return 18;
    }

    if (slot === 'crouch' || slot === 'sneak') {
      const isSneak = slot === 'sneak';
      const step = isSneak ? Math.sin(t * 4.2) : 0;
      const breath = Math.sin(t * 2.2) * 0.03;
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const refLen = Math.max(0.05, Math.min(1.5, Math.abs(hipsCap.charRestY) || 0.8));
        this.shiftHipsCharY(hipsCap, -(isSneak ? 0.24 : 0.28) * refLen);
      }
      this.applyCharSpacePose('spine', (isSneak ? 0.28 : 0.24) * strength + breath, step * 0.08, 0);
      this.applyCharSpacePose('chest', 0.16 * strength, step * 0.06, 0);
      this.applyCharSpacePose('head', -0.34 * headMult, Math.sin(t * 1.4) * 0.12 * headMult, 0);
      this.applyCharSpacePose('leftUpperLeg', (-0.82 + step * 0.36) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', (-0.82 - step * 0.36) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', (1.28 + Math.max(0, step) * 0.28) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', (1.28 + Math.max(0, -step) * 0.28) * strength, 0, 0, true);
      this.applyCharSpacePose('leftUpperArm', (-0.28 - step * 0.25) * strength, 0, leftRelax * 1.1, false);
      this.applyCharSpacePose('rightUpperArm', (-0.28 + step * 0.25) * strength, 0, rightRelax * 1.1, true);
      this.applyCharSpacePose('leftLowerArm', -0.68 * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', -0.68 * strength, 0, 0, true);
      this.applyAnatomicalHandPose(
        'left',
        this.hasLeftHeldItem()
          ? { twist: 0.18, extend: 0.06, radial: -0.36 }
          : { twist: -0.38, extend: 0.14, radial: -0.06 }
      );
      this.applyAnatomicalHandPose(
        'right',
        this.hasRightHeldItem()
          ? { twist: 0.18, extend: 0.06, radial: -0.38 }
          : { twist: -0.38, extend: 0.14, radial: -0.06 }
      );
      return 16;
    }

    if (slot === 'hold') {
      // Heroic vertical weapon/torch/tool ready hold with balanced elbow bend & upright ulnar wrist
      const sway = Math.sin(t * 2.1) * 0.035;
      this.applyCharSpacePose('spine', 0.04 * strength, -0.04 * strength, 0);
      this.applyCharSpacePose('chest', 0.03 * strength, -0.03 * strength, 0);
      this.applyCharSpacePose('rightUpperArm', (-0.32 + sway) * strength, 0.12, rightRelax * 0.82 - 0.1, true);
      this.applyCharSpacePoseLiveParent('rightLowerArm', (-1.08 - sway * 0.5) * strength, 0.12, 0, true);
      this.applyAnatomicalHandPose('right', {
        twist: 0.18,
        extend: 0.08,
        radial: -0.26 + sway * 0.6,
      });
      this.applyCharSpacePose('leftUpperArm', sway * 0.5, 0, leftRelax, false);
      this.applyCharSpacePose('leftLowerArm', -0.22 * strength, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: -0.18, extend: -0.05, radial: -0.08 });
      return 16;
    }

    if (slot === 'throw') {
      const p = (this.slotElapsed % 0.74) / 0.74;
      const armOutRoll = rightRelax - 1.26; // Horizontal 90-deg outward upper arm (same basis as wave)
      let spinePitch = 0;
      let spineYaw = 0;
      let upperX = 0;
      let upperY = -0.08;
      let upperZ = armOutRoll;
      let elbowBend = Math.PI * 0.5;
      let handTwist = 1.54;
      let handExtend = 0.12;
      let handRadial = 0.04;
      let leftArmX = -0.45;
      let leftArmY = 0.34;
      let leftElbow = -0.78;

      if (p < 0.34) {
        // Set -> Recoil back: upper arm stays out at 90 deg and rotates backward (-0.94 rad)
        const w = p / 0.34;
        const e = w * w * (3 - 2 * w);
        spinePitch = THREE.MathUtils.lerp(-0.04, -0.11, e);
        spineYaw = THREE.MathUtils.lerp(-0.18, -0.42, e);
        upperX = THREE.MathUtils.lerp(0, -0.94, e);
        upperY = THREE.MathUtils.lerp(-0.07, -0.22, e);
        upperZ = armOutRoll;
        elbowBend = Math.PI * 0.5;
        handExtend = THREE.MathUtils.lerp(0.08, 0.28, e);
        handRadial = THREE.MathUtils.lerp(0.02, 0.08, e);
        leftArmX = THREE.MathUtils.lerp(-0.48, -0.88, e);
        leftArmY = THREE.MathUtils.lerp(0.34, 0.42, e);
        leftElbow = THREE.MathUtils.lerp(-0.74, -0.98, e);
      } else if (p < 0.6) {
        // Explosive forward snap through release
        const s = (p - 0.34) / 0.26;
        const e = 1 - Math.pow(1 - s, 2.2);
        spinePitch = THREE.MathUtils.lerp(-0.11, 0.22, e);
        spineYaw = THREE.MathUtils.lerp(-0.42, 0.38, e);
        upperX = THREE.MathUtils.lerp(-0.94, 1.16, e);
        upperY = THREE.MathUtils.lerp(-0.22, 0.38, e);
        upperZ = THREE.MathUtils.lerp(armOutRoll, armOutRoll + 0.12, e);
        elbowBend = THREE.MathUtils.lerp(Math.PI * 0.5, 1.12, e);
        handTwist = THREE.MathUtils.lerp(1.54, 1.42, e);
        handExtend = THREE.MathUtils.lerp(0.28, -0.34, e);
        handRadial = THREE.MathUtils.lerp(0.08, -0.14, e);
        leftArmX = THREE.MathUtils.lerp(-0.88, 0.28, e);
        leftArmY = THREE.MathUtils.lerp(0.42, -0.28, e);
        leftElbow = THREE.MathUtils.lerp(-0.98, -1.12, e);
      } else if (p < 0.8) {
        // Follow-through forward & across
        const f = (p - 0.6) / 0.2;
        const e = 1 - Math.pow(1 - f, 2);
        spinePitch = THREE.MathUtils.lerp(0.22, 0.25, e);
        spineYaw = THREE.MathUtils.lerp(0.38, 0.48, e);
        upperX = THREE.MathUtils.lerp(1.16, 1.82, e);
        upperY = THREE.MathUtils.lerp(0.38, 0.58, e);
        upperZ = THREE.MathUtils.lerp(armOutRoll + 0.12, armOutRoll + 0.32, e);
        elbowBend = THREE.MathUtils.lerp(1.12, 0.56, e);
        handTwist = THREE.MathUtils.lerp(1.42, 1.05, e);
        handExtend = -0.32;
        handRadial = -0.12;
        leftArmX = 0.3;
        leftArmY = -0.28;
        leftElbow = -0.88;
      } else {
        // Recover smoothly back to ready L-pose
        const r = (p - 0.8) / 0.2;
        const e = r * r * (3 - 2 * r);
        spinePitch = THREE.MathUtils.lerp(0.25, -0.04, e);
        spineYaw = THREE.MathUtils.lerp(0.48, -0.18, e);
        upperX = THREE.MathUtils.lerp(1.82, 0, e);
        upperY = THREE.MathUtils.lerp(0.58, -0.07, e);
        upperZ = THREE.MathUtils.lerp(armOutRoll + 0.32, armOutRoll, e);
        elbowBend = THREE.MathUtils.lerp(0.56, Math.PI * 0.5, e);
        handTwist = THREE.MathUtils.lerp(1.05, 1.54, e);
        handExtend = THREE.MathUtils.lerp(-0.32, 0.08, e);
        handRadial = THREE.MathUtils.lerp(-0.12, 0.02, e);
        leftArmX = THREE.MathUtils.lerp(0.3, -0.48, e);
        leftArmY = THREE.MathUtils.lerp(-0.28, 0.34, e);
        leftElbow = THREE.MathUtils.lerp(-0.88, -0.74, e);
      }

      this.applyCharSpacePose('spine', spinePitch * strength, spineYaw * strength, 0);
      this.applyCharSpacePose('head', -0.03 * headMult, -spineYaw * 0.85 * headMult, 0);
      this.applyCharSpacePose('rightUpperArm', upperX, upperY, upperZ, true);
      this.applyCharSpacePose('rightLowerArm', 0, 0, -elbowBend, true);
      this.applyAnatomicalHandPose('right', {
        twist: handTwist,
        extend: handExtend,
        radial: handRadial,
      });
      this.applyCharSpacePose('leftUpperArm', leftArmX, leftArmY, leftRelax * 0.75, false);
      this.applyCharSpacePose('leftLowerArm', leftElbow, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: -0.22, extend: 0.08, radial: -0.06 });
      this.applyCharSpacePose('leftUpperLeg', -0.28 * strength, 0, 0, false);
      this.applyCharSpacePose('leftLowerLeg', 0.32 * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', 0.24 * strength, 0, 0, true);
      this.applyCharSpacePose('rightLowerLeg', 0.28 * strength, 0, 0, true);
      this.pinFeetToGround();
      return 22;
    }

    if (slot === 'fishing') {
      const gentle = Math.sin(t * 2.0) * 0.05;
      this.applyCharSpacePose('spine', 0.06 * strength, 0.14 * strength, 0);
      this.applyCharSpacePose('chest', 0.04 * strength, 0.1 * strength, 0);
      this.applyCharSpacePose('head', -0.08 * headMult, 0.1 * headMult, 0);
      this.applyCharSpacePose('rightUpperArm', (-0.75 + gentle) * strength, 0.12, rightRelax * 0.5, true);
      this.applyCharSpacePose('rightLowerArm', -0.45 * strength, 0, 0, true);
      this.applyAnatomicalHandPose('right', { twist: 0.22, extend: 0.12, radial: -0.28 + gentle * 0.8 });
      this.applyCharSpacePose('leftUpperArm', (-0.42 - gentle * 0.5) * strength, -0.2, leftRelax * 0.65, false);
      this.applyCharSpacePose('leftLowerArm', -0.58 * strength, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: -0.35, extend: 0.14, radial: -0.12 });
      this.applyCharSpacePose('leftUpperLeg', -0.15 * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', 0.15 * strength, 0, 0, true);
      return 16;
    }

    if (slot === 'lift') {
      const p = 0.5 + 0.5 * Math.sin(t * 2.6);
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const refLen = Math.max(0.05, Math.min(1.5, Math.abs(hipsCap.charRestY) || 0.8));
        this.shiftHipsCharY(hipsCap, -(1 - p) * 0.24 * refLen);
      }
      this.applyCharSpacePose('spine', THREE.MathUtils.lerp(0.36, -0.05, p) * strength, 0, 0);
      this.applyCharSpacePose('leftUpperArm', THREE.MathUtils.lerp(-0.95, -2.05, p) * strength, 0, leftRelax * 0.55, false);
      this.applyCharSpacePose('rightUpperArm', THREE.MathUtils.lerp(-0.95, -2.05, p) * strength, 0, rightRelax * 0.55, true);
      this.applyCharSpacePose('leftLowerArm', THREE.MathUtils.lerp(-0.4, -0.85, p) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', THREE.MathUtils.lerp(-0.4, -0.85, p) * strength, 0, 0, true);
      // Palms supinated upward underneath the lifted object, flexing up into overhead press
      const liftWrist: AnatomicalHandPose = {
        twist: THREE.MathUtils.lerp(1.15, 0.82, p),
        extend: THREE.MathUtils.lerp(0.52, 0.85, p),
        radial: -0.08,
      };
      this.applyAnatomicalHandPose('left', liftWrist);
      this.applyAnatomicalHandPose('right', liftWrist);
      this.applyCharSpacePose('leftUpperLeg', THREE.MathUtils.lerp(-0.72, -0.12, p) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', THREE.MathUtils.lerp(-0.72, -0.12, p) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', THREE.MathUtils.lerp(1.05, 0.16, p) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', THREE.MathUtils.lerp(1.05, 0.16, p) * strength, 0, 0, true);
      return 16;
    }

    if (slot === 'pull') {
      const tug = Math.sin(t * 3.8);
      this.applyCharSpacePose('spine', (-0.22 - tug * 0.14) * strength, 0, 0);
      this.applyCharSpacePose('chest', (-0.12 - tug * 0.08) * strength, 0, 0);
      this.applyCharSpacePose('leftUpperArm', (-1.05 + tug * 0.24) * strength, 0.15, leftRelax * 0.5, false);
      this.applyCharSpacePose('rightUpperArm', (-1.05 + tug * 0.24) * strength, -0.15, rightRelax * 0.5, true);
      this.applyCharSpacePose('leftLowerArm', (-0.82 - tug * 0.26) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.82 - tug * 0.26) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.68, extend: -0.16, radial: -0.14 });
      this.applyAnatomicalHandPose('right', { twist: -0.68, extend: -0.16, radial: -0.14 });
      this.applyCharSpacePose('leftUpperLeg', -0.45 * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', 0.26 * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', 0.55 * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.32 * strength, 0, 0, true);
      return 16;
    }

    if (slot === 'push') {
      const shove = Math.sin(t * 4.4);
      this.applyCharSpacePose('spine', (0.34 + shove * 0.06) * strength, 0, 0);
      this.applyCharSpacePose('chest', (0.18 + shove * 0.04) * strength, 0, 0);
      this.applyCharSpacePose('head', -0.22 * headMult, 0, 0);
      this.applyCharSpacePose('leftUpperArm', (-1.42 - shove * 0.12) * strength, 0, leftRelax * 0.85, false);
      this.applyCharSpacePose('rightUpperArm', (-1.42 - shove * 0.12) * strength, 0, rightRelax * 0.85, true);
      this.applyCharSpacePoseLiveParent('leftLowerArm', -0.22 * strength, 0, 0, false);
      this.applyCharSpacePoseLiveParent('rightLowerArm', -0.22 * strength, 0, 0, true);
      // Pronated + deeply extended wrists so flat open palms press forward with fingers pointing skyward
      this.applyAnatomicalHandPose('left', { twist: -1.18, extend: 1.24, radial: 0.04 });
      this.applyAnatomicalHandPose('right', { twist: -1.18, extend: 1.24, radial: 0.04 });
      this.applyCharSpacePose('leftUpperLeg', (-0.32 + shove * 0.28) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', (0.38 - shove * 0.28) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', 0.42 * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.28 * strength, 0, 0, true);
      return 16;
    }

    if (slot === 'dig' || slot === 'rake' || slot === 'hoe' || slot === 'sweep') {
      // Two-handed diagonal pole motion: bend forward & reach out -> pull arms back in & straighten upright -> lift slightly on return
      const speedMul = slot === 'dig' ? 0.74 : slot === 'sweep' ? 0.67 : 0.62;
      const cyc = (t * speedMul) % 1;
      // pull = 0 at full forward reach (cyc=0), 1 at full pull-back upright (cyc=0.5)
      const pull = 0.5 - 0.5 * Math.cos(cyc * Math.PI * 2);
      // returnLift peaks gently during return stroke (cyc=0.75) so tines/blade clear the ground
      const returnLift = cyc > 0.5 ? Math.sin((cyc - 0.5) * Math.PI * 2) : 0;
      const yawSweep = slot === 'sweep' ? 0.2 : 0.12;
      const d2r = THREE.MathUtils.degToRad;

      this.applyCharSpacePose(
        'spine',
        THREE.MathUtils.lerp(d2r(24), d2r(4), pull) * strength,
        THREE.MathUtils.lerp(-yawSweep, yawSweep, pull) * strength,
        0
      );
      this.applyCharSpacePose(
        'chest',
        THREE.MathUtils.lerp(d2r(10), d2r(2), pull) * strength,
        THREE.MathUtils.lerp(-yawSweep * 0.7, yawSweep * 0.7, pull) * strength,
        0
      );
      this.applyCharSpacePose(
        'head',
        THREE.MathUtils.lerp(d2r(-16), d2r(6), pull) * headMult,
        THREE.MathUtils.lerp(d2r(4), d2r(-6), pull) * headMult,
        0
      );

      // Upper Right Hand: high at chest with anatomical 1-DOF elbow bend
      this.applyCharSpacePose(
        'rightUpperArm',
        THREE.MathUtils.lerp(d2r(-10), d2r(29), pull) * strength,
        THREE.MathUtils.lerp(d2r(34), d2r(32), pull) * strength,
        rightRelax + THREE.MathUtils.lerp(d2r(-3), d2r(-5), pull) * strength,
        true
      );
      this.applyCharSpacePose(
        'rightLowerArm',
        THREE.MathUtils.lerp(d2r(-127), d2r(-134), pull) * strength,
        THREE.MathUtils.lerp(d2r(39), d2r(36), pull) * strength,
        THREE.MathUtils.lerp(d2r(70), d2r(74), pull) * strength,
        true
      );

      // Lower Left Hand: lower & farther forward down shaft -> pulls back toward hip/thigh, lifts gently on return
      this.applyCharSpacePose(
        'leftUpperArm',
        THREE.MathUtils.lerp(d2r(-67), d2r(-36), pull) * strength,
        THREE.MathUtils.lerp(d2r(-41), d2r(-45), pull) * strength,
        leftRelax + THREE.MathUtils.lerp(d2r(-16), d2r(-22), pull) * strength,
        false
      );
      this.applyCharSpacePose(
        'leftLowerArm',
        (THREE.MathUtils.lerp(d2r(-9), d2r(-13), pull) - d2r(18) * returnLift) * strength,
        (THREE.MathUtils.lerp(d2r(-8), d2r(-13), pull) - d2r(16) * returnLift) * strength,
        (d2r(-1) - d2r(6) * returnLift) * strength,
        false
      );

      this.applyAnatomicalHandPose('right', { twist: -0.32, extend: 0.06, radial: -0.22 });
      this.applyAnatomicalHandPose('left', { twist: 0.34, extend: 0.06, radial: -0.22 });
      this.applyCharSpacePose('leftUpperLeg', THREE.MathUtils.lerp(d2r(-20), d2r(-8), pull) * strength, 0, 0, false);
      this.applyCharSpacePose('leftLowerLeg', THREE.MathUtils.lerp(d2r(26), d2r(10), pull) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', THREE.MathUtils.lerp(d2r(12), d2r(-10), pull) * strength, 0, 0, true);
      this.applyCharSpacePose('rightLowerLeg', d2r(14) * strength, 0, 0, true);
      this.pinFeetToGround();
      return 18;
    }

    if (slot === 'stab') {
      const p = (this.slotElapsed % 0.62) / 0.62;
      const thrust = p < 0.28 ? -p / 0.28 : p < 0.6 ? (p - 0.28) / 0.32 : 1 - (p - 0.6) / 0.4;
      this.applyCharSpacePose('spine', 0.16 * thrust * strength, -0.32 * thrust * strength, 0);
      this.applyCharSpacePose('chest', 0.12 * thrust * strength, -0.22 * thrust * strength, 0);
      this.applyCharSpacePose('rightUpperArm', (-0.5 - thrust * 1.05) * strength, 0.1 * thrust, rightRelax * 0.45, true);
      this.applyCharSpacePose('rightLowerArm', (-0.95 + thrust * 0.85) * strength, 0, 0, true);
      // Strong ulnar deviation locks blade straight along thrust axis
      this.applyAnatomicalHandPose('right', {
        twist: -0.22,
        extend: 0.04,
        radial: THREE.MathUtils.lerp(-0.34, -0.68, Math.max(0, thrust)),
      });
      this.applyCharSpacePose('leftUpperArm', -0.45 * strength, 0, leftRelax * 0.75, false);
      this.applyAnatomicalHandPose('left', { twist: -0.2, extend: 0.1, radial: -0.1 });
      this.applyCharSpacePose('leftUpperLeg', (-0.22 - thrust * 0.34) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', (0.22 + thrust * 0.32) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', (0.3 + Math.max(0, thrust) * 0.42) * strength, 0, 0, false);
      return 24;
    }

    if (slot === 'bowPull') {
      const draw = 0.75 + Math.sin(t * 2.2) * 0.25;
      this.applyCharSpacePose('spine', 0.04 * strength, -0.42 * strength, 0);
      this.applyCharSpacePose('chest', 0.03 * strength, -0.28 * strength, 0);
      this.applyCharSpacePose('head', -0.04 * headMult, 0.56 * headMult, 0);
      this.applyCharSpacePose('leftUpperArm', -1.48 * strength, 0.55, leftRelax * 0.25, false);
      this.applyCharSpacePose('leftLowerArm', -0.12 * strength, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: 0.08, extend: 0.14, radial: -0.22 });
      this.applyCharSpacePose('rightUpperArm', -1.18 * strength, -0.42 * draw, rightRelax * 0.35 - 0.45, true);
      this.applyCharSpacePose('rightLowerArm', (-1.15 - 0.48 * draw) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('right', { twist: -0.38, extend: 0.08, radial: 0.1 });
      this.applyCharSpacePose('leftUpperLeg', -0.22 * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', 0.22 * strength, 0, 0, true);
      return 18;
    }

    if (slot === 'hug') {
      const squeeze = 0.5 + 0.5 * Math.sin(t * 2.8);
      this.applyCharSpacePose('spine', (0.16 + squeeze * 0.08) * strength, 0, 0);
      this.applyCharSpacePose('chest', (0.1 + squeeze * 0.05) * strength, 0, 0);
      this.applyCharSpacePose('head', 0.08 * headMult, 0.16 * headMult, 0.14 * headMult);
      this.applyCharSpacePose('leftUpperArm', (-1.18 - squeeze * 0.16) * strength, 0.45 + squeeze * 0.32, leftRelax * 0.45, false);
      this.applyCharSpacePose('rightUpperArm', (-1.18 - squeeze * 0.16) * strength, -0.45 - squeeze * 0.32, rightRelax * 0.45, true);
      this.applyCharSpacePose('leftLowerArm', (-0.88 - squeeze * 0.34) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.88 - squeeze * 0.34) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: 0.25, extend: -0.14, radial: 0.04 });
      this.applyAnatomicalHandPose('right', { twist: 0.25, extend: -0.14, radial: 0.04 });
      return 16;
    }

    if (slot === 'punch') {
      const p = (this.slotElapsed % 0.68) / 0.68;
      let yaw = -0.35;
      let ext = 0;
      if (p < 0.25) {
        const w = p / 0.25;
        yaw = -0.42 * w;
        ext = -0.25 * w;
      } else if (p < 0.58) {
        const s = (p - 0.25) / 0.33;
        const ease = 1 - Math.pow(1 - s, 3);
        yaw = THREE.MathUtils.lerp(-0.42, 0.62, ease);
        ext = ease;
      } else {
        const r = (p - 0.58) / 0.42;
        yaw = THREE.MathUtils.lerp(0.62, 0, r);
        ext = 1 - r;
      }
      this.applyCharSpacePose('spine', 0.14 * ext * strength, yaw * 0.6 * strength, 0);
      this.applyCharSpacePose('chest', 0.08 * ext * strength, yaw * 0.45 * strength, 0);
      this.applyCharSpacePose('head', 0, -yaw * 0.55 * headMult, 0);
      this.applyCharSpacePose('rightUpperArm', (-0.42 - Math.max(0, ext) * 1.15) * strength, 0.18 * ext, rightRelax * 0.45, true);
      this.applyCharSpacePose('rightLowerArm', THREE.MathUtils.lerp(-1.42, -0.1, Math.max(0, ext)) * strength, 0, 0, true);
      // Authentic corkscrew punch: chambered supinated at hip -> pronated horizontal knuckles on impact
      const punchExt = THREE.MathUtils.clamp(ext, 0, 1);
      this.applyAnatomicalHandPose('right', {
        twist: THREE.MathUtils.lerp(0.75, -0.92, punchExt),
        extend: 0.04,
        radial: -0.06,
      });
      this.applyCharSpacePose('leftUpperArm', -0.92 * strength, 0.25, leftRelax * 0.65, false);
      this.applyCharSpacePose('leftLowerArm', -1.25 * strength, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: 0.35, extend: 0.04, radial: -0.06 });
      this.applyCharSpacePose('leftUpperLeg', -0.26 * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', 0.26 * strength, 0, 0, true);
      return 26;
    }

    if (slot === 'kick') {
      const p = (this.slotElapsed % 0.78) / 0.78;
      let lift = 0;
      let kneeBend = 0;
      if (p < 0.28) {
        const w = p / 0.28;
        lift = 0.55 * w;
        kneeBend = 1.45 * w;
      } else if (p < 0.6) {
        const s = (p - 0.28) / 0.32;
        const ease = 1 - Math.pow(1 - s, 3);
        lift = THREE.MathUtils.lerp(0.55, 1.52, ease);
        kneeBend = THREE.MathUtils.lerp(1.45, 0.12, ease);
      } else {
        const r = (p - 0.6) / 0.4;
        lift = THREE.MathUtils.lerp(1.52, 0, r);
        kneeBend = THREE.MathUtils.lerp(0.12, 0.08, r);
      }
      this.applyCharSpacePose('spine', -0.22 * (lift / 1.52) * strength, -0.24 * (lift / 1.52) * strength, 0);
      this.applyCharSpacePose('chest', -0.14 * (lift / 1.52) * strength, 0, 0);
      this.applyCharSpacePose('leftUpperArm', -0.78 * strength, 0, leftRelax * 1.4, false);
      this.applyCharSpacePose('rightUpperArm', -0.45 * strength, 0, rightRelax * 1.4, true);
      this.applyAnatomicalHandPose('left', { twist: -0.22, extend: 0.14, radial: -0.06 });
      this.applyAnatomicalHandPose(
        'right',
        this.hasRightHeldItem()
          ? { twist: 0.18, extend: 0.06, radial: -0.36 }
          : { twist: -0.22, extend: 0.14, radial: -0.06 }
      );
      this.applyCharSpacePose('rightUpperLeg', -lift * strength, 0, 0, true);
      this.applyCharSpacePose('rightLowerLeg', kneeBend * strength, 0, 0, true);
      this.applyCharSpacePose('leftUpperLeg', 0.18 * (lift / 1.52) * strength, 0, 0, false);
      this.applyCharSpacePose('leftLowerLeg', 0.16 * strength, 0, 0, false);
      return 24;
    }

    if (slot === 'hurt' || slot === 'stagger') {
      // Snappy brief upper-body battle flinch without falling down or flying back
      const p = THREE.MathUtils.clamp(this.slotElapsed / 0.3, 0, 1);
      const recoil = p < 0.28 ? smooth01(p / 0.28) : 1 - smooth01((p - 0.28) / 0.72);
      this.applyCharSpacePose('hips', -0.08 * recoil * strength, -0.08 * recoil * strength, 0);
      this.applyCharSpacePose('spine', -0.24 * recoil * strength, 0.16 * recoil * strength, -0.06 * recoil * strength);
      this.applyCharSpacePose('chest', -0.18 * recoil * strength, 0.12 * recoil * strength, 0);
      this.applyCharSpacePose('head', -0.26 * recoil * headMult, -0.14 * recoil * headMult, 0.08 * recoil * headMult);
      this.applyCharSpacePose('leftUpperArm', (-0.36 - 0.34 * recoil) * strength, -0.18 * recoil, leftRelax * 0.9, false);
      this.applyCharSpacePose('rightUpperArm', (-0.36 - 0.38 * recoil) * strength, 0.18 * recoil, rightRelax * 0.9, true);
      this.applyCharSpacePose('leftLowerArm', (-0.52 - 0.45 * recoil) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.52 - 0.45 * recoil) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.25, extend: 0.12, radial: -0.08 });
      this.applyAnatomicalHandPose('right', { twist: -0.25, extend: 0.12, radial: -0.08 });
      this.applyCharSpacePose('leftUpperLeg', -0.18 * recoil * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', 0.14 * recoil * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', 0.24 * recoil * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.18 * recoil * strength, 0, 0, true);
      this.pinFeetToGround();
      return 28;
    }

    if (slot === 'knockdown') {
      // One-shot heavy knockdown onto the ground, holding sprawled on back/side until getUp
      const p = THREE.MathUtils.clamp(this.slotElapsed / 0.4, 0, 1);
      const fallEase = smooth01(p);
      const bounce = p > 0.72 ? Math.sin(((p - 0.72) / 0.28) * Math.PI) * 0.08 : 0;
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const restCharH = Math.max(0.35, Math.abs(hipsCap.charRestY) || 0.85);
        this.shiftHipsCharY(hipsCap, (-0.88 * fallEase + bounce * 0.16) * restCharH);
      }
      this.applyCharSpacePose('hips', (-Math.PI * 0.49) * fallEase + bounce, 0.12 * fallEase, 0.14 * fallEase);
      this.applyCharSpacePose('spine', (0.14 - 0.22 * fallEase) * strength, 0, 0);
      this.applyCharSpacePose('chest', -0.08 * fallEase * strength, 0, 0);
      this.applyCharSpacePose('head', 0.24 * fallEase * headMult, -0.22 * fallEase * headMult, 0.12 * fallEase * headMult);
      this.applyCharSpacePose('leftUpperArm', (-0.32 - 0.55 * fallEase) * strength, -0.35 * fallEase, leftRelax * 0.55 + 0.35 * fallEase, false);
      this.applyCharSpacePose('rightUpperArm', (-0.28 - 0.48 * fallEase) * strength, 0.35 * fallEase, rightRelax * 0.55 - 0.35 * fallEase, true);
      this.applyCharSpacePose('leftLowerArm', (-0.45 + 0.15 * fallEase) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.48 + 0.15 * fallEase) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.45, extend: -0.1, radial: -0.06 });
      this.applyAnatomicalHandPose('right', { twist: -0.45, extend: -0.1, radial: -0.06 });
      this.applyCharSpacePose('leftUpperLeg', (-0.24 * fallEase) * strength, 0, -0.08 * fallEase, false);
      this.applyCharSpacePose('rightUpperLeg', (-0.16 * fallEase) * strength, 0, 0.1 * fallEase, true);
      this.applyCharSpacePose('leftLowerLeg', (0.34 * fallEase) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', (0.24 * fallEase) * strength, 0, 0, true);
      return 24;
    }

    if (slot === 'getUp') {
      // Smooth push-up from knocked-down pose back to combat stance over 0.75s
      const p = THREE.MathUtils.clamp(this.slotElapsed / 0.75, 0, 1);
      const riseEase = smooth01(p);
      const midPush = Math.sin(p * Math.PI);
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const restCharH = Math.max(0.35, Math.abs(hipsCap.charRestY) || 0.85);
        this.shiftHipsCharY(hipsCap, -0.88 * (1 - riseEase) * restCharH);
      }
      this.applyCharSpacePose('hips', -Math.PI * 0.49 * (1 - riseEase) + 0.16 * midPush, 0.12 * (1 - riseEase), 0.14 * (1 - riseEase));
      this.applyCharSpacePose('spine', (0.34 * midPush - 0.08 * (1 - riseEase)) * strength, 0, 0);
      this.applyCharSpacePose('chest', (0.18 * midPush - 0.08 * (1 - riseEase)) * strength, 0, 0);
      this.applyCharSpacePose('head', (-0.18 * midPush + 0.22 * (1 - riseEase)) * headMult, 0, 0);
      this.applyCharSpacePose('leftUpperArm', (-0.85 * (1 - riseEase) - 0.55 * midPush) * strength, 0, leftRelax * (0.55 + 0.45 * riseEase), false);
      this.applyCharSpacePose('rightUpperArm', (-0.75 * (1 - riseEase) - 0.55 * midPush) * strength, 0, rightRelax * (0.55 + 0.45 * riseEase), true);
      this.applyCharSpacePose('leftLowerArm', (-0.35 - 0.45 * midPush) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.35 - 0.45 * midPush) * strength, 0, 0, true);
      this.applyCharSpacePose('leftUpperLeg', (-0.24 * (1 - riseEase) - 0.52 * midPush) * strength, 0, 0, false);
      this.applyCharSpacePose('rightUpperLeg', (-0.16 * (1 - riseEase) + 0.18 * midPush) * strength, 0, 0, true);
      this.applyCharSpacePose('leftLowerLeg', (0.34 * (1 - riseEase) + 0.72 * midPush) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', (0.24 * (1 - riseEase) + 0.22 * midPush) * strength, 0, 0, true);
      return 22;
    }

    if (slot === 'dying' || slot === 'die') {
      // One-shot fall-to-death collapse: stagger beat -> knees buckle -> collapse flat & rest on ground
      const p = THREE.MathUtils.clamp(this.slotElapsed / 0.88, 0, 1);
      const hitBeat = p < 0.24 ? smooth01(p / 0.24) : 1 - smooth01((p - 0.24) / 0.34);
      const dropP = smooth01((p - 0.14) / 0.62);
      const settleP = smooth01((p - 0.68) / 0.32);
      const hipsCap = this.settings.boneMap.hips ? this.allBones.get(this.settings.boneMap.hips) : undefined;
      if (hipsCap) {
        const restCharH = Math.max(0.35, Math.abs(hipsCap.charRestY) || 0.85);
        this.shiftHipsCharY(hipsCap, -0.895 * dropP * restCharH);
      }
      this.applyCharSpacePose(
        'hips',
        (-0.18 * hitBeat - Math.PI * 0.50 * dropP),
        0.14 * dropP,
        0.18 * dropP
      );
      this.applyCharSpacePose(
        'spine',
        (-0.22 * hitBeat + 0.05 * dropP) * strength,
        0.12 * hitBeat * strength,
        0.06 * settleP * strength
      );
      this.applyCharSpacePose('chest', (-0.14 * hitBeat + 0.04 * dropP) * strength, 0, 0);
      this.applyCharSpacePose(
        'head',
        (-0.22 * hitBeat + 0.14 * dropP) * headMult,
        0.34 * dropP * headMult,
        0.2 * settleP * headMult
      );
      this.applyCharSpacePose(
        'leftUpperArm',
        (-0.42 * hitBeat - 0.22 * dropP) * strength,
        -0.25 * dropP,
        leftRelax * 0.55 + 0.42 * dropP,
        false
      );
      this.applyCharSpacePose(
        'rightUpperArm',
        (-0.36 * hitBeat - 0.16 * dropP) * strength,
        0.28 * dropP,
        rightRelax * 0.55 - 0.48 * dropP,
        true
      );
      this.applyCharSpacePose('leftLowerArm', (-0.45 * hitBeat - 0.22 * dropP) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerArm', (-0.4 * hitBeat - 0.18 * dropP) * strength, 0, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.35, extend: -0.18, radial: -0.06 });
      this.applyAnatomicalHandPose('right', { twist: -0.35, extend: -0.18, radial: -0.06 });
      this.applyCharSpacePose(
        'leftUpperLeg',
        (-0.38 * hitBeat - 0.08 * dropP) * strength,
        0,
        -0.1 * dropP,
        false
      );
      this.applyCharSpacePose(
        'rightUpperLeg',
        (0.18 * hitBeat - 0.04 * dropP) * strength,
        0,
        0.14 * dropP,
        true
      );
      this.applyCharSpacePose('leftLowerLeg', (0.65 * hitBeat + 0.12 * dropP) * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', (0.28 * hitBeat + 0.08 * dropP) * strength, 0, 0, true);
      return 20;
    }

    if (slot === 'grumpy') {
      // Stern/hostile guard stance with folded/tense arms instead of friendly waving
      const breathe = Math.sin(t * 2.2);
      this.applyCharSpacePose('spine', (0.08 + breathe * 0.02) * strength, -0.06 * strength, 0);
      this.applyCharSpacePose('chest', (0.05 + breathe * 0.02) * strength, 0, 0);
      this.applyCharSpacePose('head', (0.09 + breathe * 0.02) * headMult, Math.sin(t * 0.9) * 0.08 * headMult, -0.04 * headMult);
      this.applyCharSpacePose('leftUpperArm', -0.48 * strength, -0.34, leftRelax * 0.72, false);
      this.applyCharSpacePose('rightUpperArm', -0.48 * strength, 0.34, rightRelax * 0.72, true);
      this.applyCharSpacePoseLiveParent('leftLowerArm', -1.25 * strength, -0.22, 0, false);
      this.applyCharSpacePoseLiveParent('rightLowerArm', -1.25 * strength, 0.22, 0, true);
      this.applyAnatomicalHandPose('left', { twist: -0.45, extend: -0.1, radial: -0.12 });
      this.applyAnatomicalHandPose('right', { twist: -0.45, extend: -0.1, radial: -0.12 });
      this.applyCharSpacePose('leftUpperLeg', -0.08 * strength, 0, -0.06, false);
      this.applyCharSpacePose('rightUpperLeg', 0.06 * strength, 0, 0.06, true);
      this.applyCharSpacePose('leftLowerLeg', 0.12 * strength, 0, 0, false);
      this.applyCharSpacePose('rightLowerLeg', 0.08 * strength, 0, 0, true);
      this.pinFeetToGround();
      return 16;
    }

    // 'interact' (friendly wave + head tilt: elbow raised upward, forearm & hand waving briskly!)
    const wavePhase = t * 7.4;
    const wave = Math.sin(wavePhase);
    const waveCos = Math.cos(wavePhase);
    const waveLag = Math.sin(wavePhase - 0.5);
    const armScale = THREE.MathUtils.clamp(slotTuning.armSwing, 0.7, 1.35);
    const leanBias = THREE.MathUtils.degToRad(slotTuning.torsoLean);
    const useLeft = this.hasRightHeldItem() && !this.hasLeftHeldItem();
    this.applyCharSpacePose('spine', -0.04 * strength + leanBias * 0.5, (useLeft ? 0.08 : -0.08) * strength, wave * 0.045 * strength);
    this.applyCharSpacePose('head', -0.05 * headMult, Math.sin(t * 2.2) * 0.12 * headMult, (useLeft ? -0.1 : 0.1) * headMult + wave * 0.03 * headMult);

    if (useLeft) {
      this.applyCharSpacePose('leftUpperArm', -0.14 + wave * 0.05, -0.22, leftRelax + 1.24 + wave * 0.16 * armScale, false);
      this.applyCharSpacePoseLiveParent('leftLowerArm', waveCos * 0.07, 0, (Math.PI * 0.5 + wave * 0.48 * armScale) * THREE.MathUtils.clamp(armScale, 0.85, 1.15), false);
      this.applyAnatomicalHandPose('left', {
        twist: 1.54 + waveLag * 0.14,
        extend: 0.08 + wave * 0.08,
        radial: waveLag * 0.54,
      });
      this.applyCharSpacePose('rightUpperArm', -0.22 * strength, 0.12, rightRelax * 0.88 - 0.1, true);
      this.applyCharSpacePoseLiveParent('rightLowerArm', -0.88 * strength, 0.12, 0.04, true);
      this.applyAnatomicalHandPose('right', { twist: 0.16, extend: 0.08, radial: -0.32 });
    } else {
      this.applyCharSpacePose('rightUpperArm', -0.14 + wave * 0.05, 0.22, rightRelax - 1.24 - wave * 0.16 * armScale, true);
      this.applyCharSpacePoseLiveParent('rightLowerArm', waveCos * 0.07, 0, -(Math.PI * 0.5 + wave * 0.48 * armScale) * THREE.MathUtils.clamp(armScale, 0.85, 1.15), true);
      this.applyAnatomicalHandPose('right', {
        twist: 1.54 + waveLag * 0.14,
        extend: 0.08 + wave * 0.08,
        radial: waveLag * 0.54,
      });
      this.applyCharSpacePose('leftUpperArm', 0.06 * strength, 0, leftRelax, false);
      this.applyCharSpacePose('leftLowerArm', -0.18 * strength, 0, 0, false);
      this.applyAnatomicalHandPose('left', { twist: -0.14, extend: -0.06, radial: -0.08 });
    }
    return 16;
  }
}

export function getBoneWorldPosition(node: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  node.updateWorldMatrix(true, false);
  return node.getWorldPosition(out);
}
