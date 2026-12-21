import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Repeat, RotateCcw } from 'lucide-react';
import type {
  CustomMotionPreset,
  MotionImportCalibration,
} from '../../types/motion';

export interface SeamMetric {
  maxJointDeltaDeg: number;
  worstJoint: string;
  hipHeightDeltaM: number;
  status: 'clean' | 'blend' | 'jump';
}

export interface TransitionSeamReport {
  entry: SeamMetric | null;
  exit: SeamMetric | null;
}

interface InlineMotionRigPreviewProps {
  preset: CustomMotionPreset | null;
  calibration?: MotionImportCalibration;
  highlightBone?: string | null;
  label?: string;
  compact?: boolean;
  /** Optional transition test sequence: Prev -> Blend -> Current -> Blend -> Next */
  transitionMode?: boolean;
  transitionFromPreset?: CustomMotionPreset | null;
  transitionFromCalibration?: MotionImportCalibration;
  transitionFromLabel?: string;
  transitionToPreset?: CustomMotionPreset | null;
  transitionToCalibration?: MotionImportCalibration;
  transitionToLabel?: string;
  transitionBlendSec?: number;
  onSeamReport?: (report: TransitionSeamReport) => void;
}

type Vec3 = [number, number, number];
type Mat3 = [number, number, number, number, number, number, number, number, number];

const DEG2RAD = Math.PI / 180;

const BONE_LABELS: Record<string, string> = {
  hips: 'Hips',
  spine: 'Spine',
  chest: 'Chest',
  neck: 'Neck',
  head: 'Head',
  leftShoulder: 'Left shoulder',
  rightShoulder: 'Right shoulder',
  leftUpperArm: 'Left upper arm',
  rightUpperArm: 'Right upper arm',
  leftLowerArm: 'Left elbow',
  rightLowerArm: 'Right elbow',
  leftHand: 'Left wrist',
  rightHand: 'Right wrist',
  leftUpperLeg: 'Left thigh',
  rightUpperLeg: 'Right thigh',
  leftLowerLeg: 'Left knee',
  rightLowerLeg: 'Right knee',
  leftFoot: 'Left foot',
  rightFoot: 'Right foot',
};

const SEAM_CHECK_BONES = [
  'hips',
  'spine',
  'chest',
  'head',
  'leftUpperArm',
  'rightUpperArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftUpperLeg',
  'rightUpperLeg',
  'leftLowerLeg',
  'rightLowerLeg',
];

function mat3Identity(): Mat3 {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function mat3FromEulerXYZ(rxDeg: number, ryDeg: number, rzDeg: number): Mat3 {
  const cx = Math.cos(rxDeg * DEG2RAD);
  const sx = Math.sin(rxDeg * DEG2RAD);
  const cy = Math.cos(ryDeg * DEG2RAD);
  const sy = Math.sin(ryDeg * DEG2RAD);
  const cz = Math.cos(rzDeg * DEG2RAD);
  const sz = Math.sin(rzDeg * DEG2RAD);

  return [
    cy * cz,
    -cy * sz,
    sy,
    sx * sy * cz + cx * sz,
    -sx * sy * sz + cx * cz,
    -sx * cy,
    -cx * sy * cz + sx * sz,
    cx * sy * sz + sx * cz,
    cx * cy,
  ];
}

function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

function mat3Apply(m: Mat3, v: Vec3): Vec3 {
  return [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ];
}

function add3(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

const MIRROR_BONE_MAP: Record<string, string> = {
  leftShoulder: 'rightShoulder',
  rightShoulder: 'leftShoulder',
  leftUpperArm: 'rightUpperArm',
  rightUpperArm: 'leftUpperArm',
  leftLowerArm: 'rightLowerArm',
  rightLowerArm: 'leftLowerArm',
  leftHand: 'rightHand',
  rightHand: 'leftHand',
  leftUpperLeg: 'rightUpperLeg',
  rightUpperLeg: 'leftUpperLeg',
  leftLowerLeg: 'rightLowerLeg',
  rightLowerLeg: 'leftLowerLeg',
  leftFoot: 'rightFoot',
  rightFoot: 'leftFoot',
};

interface SampledPose {
  bones: Record<string, Vec3>;
  hipsOffsetY: number;
  facingYawDeg: number;
  groundOffsetY: number;
  hipWeight: number;
}

function sampleBonesAtTime(
  preset: CustomMotionPreset | null,
  tNorm: number,
  cal?: MotionImportCalibration
): SampledPose {
  const bones: Record<string, Vec3> = {};
  let hipsOffsetY = 0;

  if (preset && preset.keyframes.length > 0) {
    const kfs = [...preset.keyframes].sort((a, b) => a.time - b.time);
    const t = Math.max(0, Math.min(1, tNorm));
    let k0 = kfs[0];
    let k1 = kfs[kfs.length - 1];
    let alpha = 0;

    if (kfs.length === 1 || t <= kfs[0].time) {
      k0 = k1 = kfs[0];
    } else if (t >= kfs[kfs.length - 1].time) {
      k0 = k1 = kfs[kfs.length - 1];
    } else {
      for (let i = 0; i < kfs.length - 1; i++) {
        if (t >= kfs[i].time && t <= kfs[i + 1].time) {
          k0 = kfs[i];
          k1 = kfs[i + 1];
          const span = Math.max(0.0001, k1.time - k0.time);
          alpha = (t - k0.time) / span;
          break;
        }
      }
    }

    const intensity = cal?.intensity ?? 1;
    const mirror = Boolean(cal?.mirror);
    const allKeys = new Set([...Object.keys(k0.bones ?? {}), ...Object.keys(k1.bones ?? {})]);
    for (const key of allKeys) {
      const a = k0.bones?.[key] ?? [0, 0, 0];
      const b = k1.bones?.[key] ?? [0, 0, 0];
      const rx = (a[0] + (b[0] - a[0]) * alpha) * intensity;
      const ry = (a[1] + (b[1] - a[1]) * alpha) * intensity;
      const rz = (a[2] + (b[2] - a[2]) * alpha) * intensity;
      if (mirror) {
        const mapped = MIRROR_BONE_MAP[key] ?? key;
        bones[mapped] = [rx, -ry, -rz];
      } else {
        bones[key] = [rx, ry, rz];
      }
    }

    const hy0 = k0.hipsOffsetY ?? 0;
    const hy1 = k1.hipsOffsetY ?? 0;
    hipsOffsetY = cal?.lockRootY ? 0 : (hy0 + (hy1 - hy0) * alpha) * (cal?.bobScale ?? 1);
  }

  const addOff = (bone: string, dx: number, dy: number, dz: number) => {
    const cur = bones[bone] ?? [0, 0, 0];
    bones[bone] = [cur[0] + dx, cur[1] + dy, cur[2] + dz];
  };

  if (cal) {
    if (cal.torsoLeanDeg) addOff('spine', cal.torsoLeanDeg, 0, 0);
    if (cal.headTiltDeg) addOff('head', cal.headTiltDeg, 0, 0);
    if (cal.shoulderSpreadDeg) {
      addOff('leftShoulder', 0, 0, cal.shoulderSpreadDeg * 0.5);
      addOff('rightShoulder', 0, 0, -cal.shoulderSpreadDeg * 0.5);
    }
    if (cal.armSpreadDeg) {
      addOff('leftUpperArm', 0, 0, cal.armSpreadDeg);
      addOff('rightUpperArm', 0, 0, -cal.armSpreadDeg);
    }
    if (cal.leftArmOutDeg || cal.leftArmFwdDeg) {
      addOff('leftUpperArm', -(cal.leftArmFwdDeg ?? 0), 0, cal.leftArmOutDeg ?? 0);
    }
    if (cal.rightArmOutDeg || cal.rightArmFwdDeg) {
      addOff('rightUpperArm', -(cal.rightArmFwdDeg ?? 0), 0, -(cal.rightArmOutDeg ?? 0));
    }
    if (cal.leftWristBendDeg || cal.leftWristRotateDeg) {
      addOff('leftHand', cal.leftWristBendDeg ?? 0, cal.leftWristRotateDeg ?? 0, 0);
    }
    if (cal.rightWristBendDeg || cal.rightWristRotateDeg) {
      addOff('rightHand', cal.rightWristBendDeg ?? 0, -(cal.rightWristRotateDeg ?? 0), 0);
    }
    if (cal.jointOffsets) {
      for (const [bone, off] of Object.entries(cal.jointOffsets)) {
        if (off) addOff(bone, off[0], off[1], off[2]);
      }
    }
  }

  return {
    bones,
    hipsOffsetY,
    facingYawDeg: cal?.facingYawDeg ?? 0,
    groundOffsetY: cal?.groundOffsetY ?? 0,
    hipWeight: cal?.hipRotationWeight ?? 1,
  };
}

function blendAngleDeg(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  return a + diff * t;
}

function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(((b - a + 540) % 360) - 180);
  return Math.min(180, diff);
}

function blendPoses(a: SampledPose, b: SampledPose, alpha: number): SampledPose {
  const s = Math.max(0, Math.min(1, alpha));
  // Smoothstep for natural crossfade feel
  const t = s * s * (3 - 2 * s);
  const bones: Record<string, Vec3> = {};
  const keys = new Set([...Object.keys(a.bones), ...Object.keys(b.bones)]);
  for (const key of keys) {
    const va = a.bones[key] ?? [0, 0, 0];
    const vb = b.bones[key] ?? [0, 0, 0];
    bones[key] = [
      blendAngleDeg(va[0], vb[0], t),
      blendAngleDeg(va[1], vb[1], t),
      blendAngleDeg(va[2], vb[2], t),
    ];
  }
  return {
    bones,
    hipsOffsetY: a.hipsOffsetY + (b.hipsOffsetY - a.hipsOffsetY) * t,
    facingYawDeg: blendAngleDeg(a.facingYawDeg, b.facingYawDeg, t),
    groundOffsetY: a.groundOffsetY + (b.groundOffsetY - a.groundOffsetY) * t,
    hipWeight: a.hipWeight + (b.hipWeight - a.hipWeight) * t,
  };
}

export function measurePoseSeam(poseA: SampledPose, poseB: SampledPose): SeamMetric {
  let maxDelta = 0;
  let worstJoint = 'Hips';
  for (const bone of SEAM_CHECK_BONES) {
    const a = poseA.bones[bone] ?? [0, 0, 0];
    const b = poseB.bones[bone] ?? [0, 0, 0];
    const dx = angleDiffDeg(a[0], b[0]);
    const dy =
      bone === 'hips'
        ? angleDiffDeg(a[1] + poseA.facingYawDeg, b[1] + poseB.facingYawDeg)
        : angleDiffDeg(a[1], b[1]);
    const dz = angleDiffDeg(a[2], b[2]);
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > maxDelta) {
      maxDelta = d;
      worstJoint = BONE_LABELS[bone] ?? bone;
    }
  }
  const hipHeightDeltaM = Math.abs(
    poseA.hipsOffsetY + poseA.groundOffsetY - (poseB.hipsOffsetY + poseB.groundOffsetY)
  );
  const status: SeamMetric['status'] =
    maxDelta <= 28 && hipHeightDeltaM <= 0.08
      ? 'clean'
      : maxDelta <= 58 && hipHeightDeltaM <= 0.16
      ? 'blend'
      : 'jump';
  return {
    maxJointDeltaDeg: Math.round(maxDelta),
    worstJoint,
    hipHeightDeltaM: Number(hipHeightDeltaM.toFixed(2)),
    status,
  };
}

interface JointNode {
  pos: Vec3;
  rot: Mat3;
}

function solveRig(pose: SampledPose, upAxisMode?: MotionImportCalibration['upAxisMode']): Record<string, JointNode> {
  const nodes: Record<string, JointNode> = {};
  const b = (name: string): Vec3 => pose.bones[name] ?? [0, 0, 0];

  const upFix: Mat3 =
    upAxisMode === 'zUpNeg90'
      ? mat3FromEulerXYZ(-90, 0, 0)
      : upAxisMode === 'zUpPos90'
      ? mat3FromEulerXYZ(90, 0, 0)
      : upAxisMode === 'flip180'
      ? mat3FromEulerXYZ(0, 180, 0)
      : mat3Identity();

  const rootRot = mat3Mul(mat3FromEulerXYZ(0, pose.facingYawDeg, 0), upFix);
  const hipsRaw = b('hips');
  const hw = pose.hipWeight;
  const hipsLocal = mat3FromEulerXYZ(hipsRaw[0] * hw, hipsRaw[1] * hw, hipsRaw[2] * hw);
  const hipsPos: Vec3 = [0, 0.94 + pose.hipsOffsetY + pose.groundOffsetY, 0];
  nodes.hips = { pos: hipsPos, rot: mat3Mul(rootRot, hipsLocal) };

  const attach = (parent: string, name: string, offset: Vec3) => {
    const p = nodes[parent];
    const ang = b(name);
    const localRot = mat3FromEulerXYZ(ang[0], ang[1], ang[2]);
    const pos = add3(p.pos, mat3Apply(p.rot, offset));
    nodes[name] = { pos, rot: mat3Mul(p.rot, localRot) };
  };

  attach('hips', 'spine', [0, 0.12, 0]);
  attach('spine', 'chest', [0, 0.18, 0]);
  attach('chest', 'neck', [0, 0.19, 0]);
  attach('neck', 'head', [0, 0.11, 0]);
  attach('head', 'headTop', [0, 0.16, 0]);
  attach('head', 'nose', [0, 0.04, 0.13]);

  attach('chest', 'leftShoulder', [0.09, 0.16, 0]);
  attach('leftShoulder', 'leftUpperArm', [0.11, -0.02, 0]);
  attach('leftUpperArm', 'leftLowerArm', [0, -0.27, 0]);
  attach('leftLowerArm', 'leftHand', [0, -0.24, 0]);
  attach('leftHand', 'leftHandTip', [0, -0.1, 0.02]);
  attach('leftHand', 'leftPalmSide', [0.045, -0.04, 0]);

  attach('chest', 'rightShoulder', [-0.09, 0.16, 0]);
  attach('rightShoulder', 'rightUpperArm', [-0.11, -0.02, 0]);
  attach('rightUpperArm', 'rightLowerArm', [0, -0.27, 0]);
  attach('rightLowerArm', 'rightHand', [0, -0.24, 0]);
  attach('rightHand', 'rightHandTip', [0, -0.1, 0.02]);
  attach('rightHand', 'rightPalmSide', [-0.045, -0.04, 0]);

  attach('hips', 'leftUpperLeg', [0.1, -0.04, 0]);
  attach('leftUpperLeg', 'leftLowerLeg', [0, -0.43, 0]);
  attach('leftLowerLeg', 'leftFoot', [0, -0.41, 0]);
  attach('leftFoot', 'leftToe', [0, -0.02, 0.15]);

  attach('hips', 'rightUpperLeg', [-0.1, -0.04, 0]);
  attach('rightUpperLeg', 'rightLowerLeg', [0, -0.43, 0]);
  attach('rightLowerLeg', 'rightFoot', [0, -0.41, 0]);
  attach('rightFoot', 'rightToe', [0, -0.02, 0.15]);

  return nodes;
}

export const InlineMotionRigPreview: React.FC<InlineMotionRigPreviewProps> = ({
  preset,
  calibration,
  highlightBone,
  label,
  compact = false,
  transitionMode = false,
  transitionFromPreset = null,
  transitionFromCalibration,
  transitionFromLabel = 'Prev',
  transitionToPreset = null,
  transitionToCalibration,
  transitionToLabel = 'Next',
  transitionBlendSec = 0.25,
  onSeamReport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [loop, setLoop] = useState(preset?.loop ?? true);
  const [timeNorm, setTimeNorm] = useState(0);
  const [activePhaseLabel, setActivePhaseLabel] = useState<string>('');
  const [orbitYawDeg, setOrbitYawDeg] = useState(26);
  const [orbitPitchDeg, setOrbitPitchDeg] = useState(14);

  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number } | null>(null);
  const stateRef = useRef({
    preset,
    calibration,
    highlightBone,
    playing,
    loop,
    timeNorm,
    orbitYawDeg,
    orbitPitchDeg,
    transitionMode,
    transitionFromPreset,
    transitionFromCalibration,
    transitionFromLabel,
    transitionToPreset,
    transitionToCalibration,
    transitionToLabel,
    transitionBlendSec,
  });
  stateRef.current = {
    preset,
    calibration,
    highlightBone,
    playing,
    loop,
    timeNorm,
    orbitYawDeg,
    orbitPitchDeg,
    transitionMode,
    transitionFromPreset,
    transitionFromCalibration,
    transitionFromLabel,
    transitionToPreset,
    transitionToCalibration,
    transitionToLabel,
    transitionBlendSec,
  };
  const timeRef = useRef(timeNorm);
  timeRef.current = timeNorm;
  const phaseLabelRef = useRef('');

  useEffect(() => {
    setLoop(transitionMode ? true : (preset?.loop ?? true));
    setTimeNorm(0);
    timeRef.current = 0;
    setPlaying(true);
  }, [preset?.id, transitionMode, transitionFromPreset?.id, transitionToPreset?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Compute seam scores whenever clip, calibration, or transition partners change
  const seamReport = useMemo<TransitionSeamReport>(() => {
    if (!preset) return { entry: null, exit: null };
    const mainTrimIn = calibration?.trimStartNorm ?? 0;
    const mainTrimOut = Math.max(mainTrimIn + 0.05, calibration?.trimEndNorm ?? 1);
    const mainStart = sampleBonesAtTime(preset, mainTrimIn, calibration);
    const mainEnd = sampleBonesAtTime(preset, mainTrimOut, calibration);

    const entry = transitionFromPreset
      ? measurePoseSeam(
          sampleBonesAtTime(transitionFromPreset, transitionFromCalibration?.trimEndNorm ?? 1, transitionFromCalibration),
          mainStart
        )
      : null;

    const exit = transitionToPreset
      ? measurePoseSeam(
          mainEnd,
          sampleBonesAtTime(transitionToPreset, transitionToCalibration?.trimStartNorm ?? 0, transitionToCalibration)
        )
      : null;

    return { entry, exit };
  }, [preset, calibration, transitionFromPreset, transitionFromCalibration, transitionToPreset, transitionToCalibration]);

  useEffect(() => {
    onSeamReport?.(seamReport);
  }, [seamReport, onSeamReport]);

  const totalDurationSec = useMemo(() => {
    const speed = Math.max(0.25, Math.min(2.5, calibration?.speed ?? 1));
    const mainDur = preset && preset.duration > 0 ? Math.min(transitionMode ? 3.2 : 30, preset.duration / speed) : 1.6;
    if (!transitionMode) return mainDur;
    const blend = Math.max(0.08, Math.min(0.8, transitionBlendSec));
    const prevDur = transitionFromPreset ? 1.05 : 0;
    const nextDur = transitionToPreset ? 1.05 : 0;
    return prevDur + (prevDur > 0 ? blend : 0) + mainDur + (nextDur > 0 ? blend : 0) + nextDur;
  }, [preset, calibration?.speed, transitionMode, transitionFromPreset, transitionToPreset, transitionBlendSec]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const renderFrame = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      const s = stateRef.current;
      const curPreset = s.preset;
      const curCal = s.calibration;
      const trimStart = curCal?.trimStartNorm ?? 0;
      const trimEnd = Math.max(trimStart + 0.05, curCal?.trimEndNorm ?? 1);
      const speed = Math.max(0.25, Math.min(2.5, curCal?.speed ?? 1));
      const baseMainDur = curPreset && curPreset.duration > 0 ? curPreset.duration / speed : 1.8;
      const mainDur = s.transitionMode ? Math.min(3.2, baseMainDur) : baseMainDur;
      const blend = Math.max(0.08, Math.min(0.8, s.transitionBlendSec));
      const prevDur = s.transitionMode && s.transitionFromPreset ? 1.05 : 0;
      const nextDur = s.transitionMode && s.transitionToPreset ? 1.05 : 0;
      const totalDur = s.transitionMode
        ? prevDur + (prevDur > 0 ? blend : 0) + mainDur + (nextDur > 0 ? blend : 0) + nextDur
        : Math.max(0.15, mainDur);

      if (s.playing && curPreset) {
        let nextT = timeRef.current + dt / totalDur;
        if (nextT > 1) {
          nextT = s.loop ? nextT % 1 : 1;
          if (!s.loop) {
            stateRef.current.playing = false;
            setPlaying(false);
          }
        }
        timeRef.current = nextT;
        setTimeNorm(nextT);
      }

      const tSec = timeRef.current * totalDur;
      let finalPose: SampledPose;
      let nextPhase = '';

      if (s.transitionMode && curPreset && (prevDur > 0 || nextDur > 0)) {
        const b1Start = prevDur;
        const mainStart = b1Start + (prevDur > 0 ? blend : 0);
        const b2Start = mainStart + mainDur;
        const nextStart = b2Start + (nextDur > 0 ? blend : 0);

        const sampleFrom = (sec: number) => {
          const p = s.transitionFromPreset!;
          const dur = Math.max(0.2, p.duration);
          const norm = p.loop ? (sec / dur) % 1 : Math.min(1, sec / dur);
          return sampleBonesAtTime(p, norm, s.transitionFromCalibration);
        };
        const sampleMain = (sec: number) => {
          const rawNorm = sec / Math.max(0.2, mainDur);
          const clamped = curPreset.loop ? rawNorm % 1 : Math.min(1, Math.max(0, rawNorm));
          const mapped = trimStart + clamped * (trimEnd - trimStart);
          return sampleBonesAtTime(curPreset, mapped, curCal);
        };
        const sampleTo = (sec: number) => {
          const p = s.transitionToPreset!;
          const dur = Math.max(0.2, p.duration);
          const norm = p.loop ? (sec / dur) % 1 : Math.min(1, sec / dur);
          return sampleBonesAtTime(p, norm, s.transitionToCalibration);
        };

        if (prevDur > 0 && tSec < b1Start) {
          finalPose = sampleFrom(tSec);
          nextPhase = s.transitionFromLabel;
        } else if (prevDur > 0 && tSec < mainStart) {
          const alpha = (tSec - b1Start) / blend;
          finalPose = blendPoses(sampleFrom(b1Start), sampleMain(0), alpha);
          nextPhase = `Blend → ${curPreset.name}`;
        } else if (tSec < b2Start) {
          finalPose = sampleMain(tSec - mainStart);
          nextPhase = curPreset.name;
        } else if (nextDur > 0 && tSec < nextStart) {
          const alpha = (tSec - b2Start) / blend;
          finalPose = blendPoses(sampleMain(mainDur), sampleTo(0), alpha);
          nextPhase = `Blend → ${s.transitionToLabel}`;
        } else if (nextDur > 0) {
          finalPose = sampleTo(tSec - nextStart);
          nextPhase = s.transitionToLabel;
        } else {
          finalPose = sampleMain(mainDur);
          nextPhase = curPreset.name;
        }
      } else {
        const mapped = trimStart + timeRef.current * (trimEnd - trimStart);
        finalPose = sampleBonesAtTime(curPreset, mapped, curCal);
      }

      if (nextPhase !== phaseLabelRef.current) {
        phaseLabelRef.current = nextPhase;
        setActivePhaseLabel(nextPhase);
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 240;
      const h = canvas.clientHeight || 200;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isDark = document.documentElement.classList.contains('dark');
      ctx.fillStyle = isDark ? '#0D1017' : '#F1F5F9';
      ctx.fillRect(0, 0, w, h);

      const cy = Math.cos(s.orbitYawDeg * DEG2RAD);
      const sy = Math.sin(s.orbitYawDeg * DEG2RAD);
      const cp = Math.cos(s.orbitPitchDeg * DEG2RAD);
      const sp = Math.sin(s.orbitPitchDeg * DEG2RAD);
      const camDist = 3.2;
      const fovScale = Math.min(w, h) * 1.18;
      const centerTargetY = 0.92;

      const project = (p: Vec3): { x: number; y: number; z: number } => {
        const dx = p[0];
        const dy = p[1] - centerTargetY;
        const dz = p[2];
        const rx = dx * cy - dz * sy;
        const rz1 = dx * sy + dz * cy;
        const ry = dy * cp - rz1 * sp;
        const rz = dy * sp + rz1 * cp;
        const depth = Math.max(0.4, camDist - rz);
        const scale = fovScale / depth;
        return { x: w * 0.5 + rx * scale, y: h * 0.52 - ry * scale, z: rz };
      };

      // Ground grid
      ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(71,85,105,0.14)';
      ctx.lineWidth = 1;
      for (let g = -1; g <= 1; g += 0.5) {
        const a1 = project([g, 0, -1]);
        const a2 = project([g, 0, 1]);
        ctx.beginPath();
        ctx.moveTo(a1.x, a1.y);
        ctx.lineTo(a2.x, a2.y);
        ctx.stroke();

        const b1 = project([-1, 0, g]);
        const b2 = project([1, 0, g]);
        ctx.beginPath();
        ctx.moveTo(b1.x, b1.y);
        ctx.lineTo(b2.x, b2.y);
        ctx.stroke();
      }
      // Forward +Z axis cue on ground
      const z0 = project([0, 0, 0]);
      const z1 = project([0, 0, 0.85]);
      ctx.strokeStyle = isDark ? 'rgba(56,189,248,0.45)' : 'rgba(14,165,233,0.6)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(z0.x, z0.y);
      ctx.lineTo(z1.x, z1.y);
      ctx.stroke();

      const rig = solveRig(finalPose, curCal?.upAxisMode);
      const hl = s.highlightBone;

      const drawSeg = (a: string, b: string, width: number, color: string, isHighlighted = false) => {
        const pa = project(rig[a].pos);
        const pb = project(rig[b].pos);
        ctx.strokeStyle = isHighlighted ? '#A78BFA' : color;
        ctx.lineWidth = isHighlighted ? width + 2 : width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      };

      const limbMain = isDark ? '#CBD5E1' : '#334155';
      const limbLeft = isDark ? '#38BDF8' : '#0284C7';
      const limbRight = isDark ? '#F59E0B' : '#D97706';
      const torsoCol = isDark ? '#E2E8F0' : '#1E293B';

      drawSeg('hips', 'leftUpperLeg', 4, limbLeft, hl === 'hips');
      drawSeg('leftUpperLeg', 'leftLowerLeg', 6, limbLeft, hl === 'leftUpperLeg');
      drawSeg('leftLowerLeg', 'leftFoot', 5, limbLeft, hl === 'leftLowerLeg');
      drawSeg('leftFoot', 'leftToe', 4.5, limbLeft, hl === 'leftFoot');

      drawSeg('hips', 'rightUpperLeg', 4, limbRight, hl === 'hips');
      drawSeg('rightUpperLeg', 'rightLowerLeg', 6, limbRight, hl === 'rightUpperLeg');
      drawSeg('rightLowerLeg', 'rightFoot', 5, limbRight, hl === 'rightLowerLeg');
      drawSeg('rightFoot', 'rightToe', 4.5, limbRight, hl === 'rightFoot');

      drawSeg('hips', 'spine', 8, torsoCol, hl === 'spine' || hl === 'hips');
      drawSeg('spine', 'chest', 10, torsoCol, hl === 'chest' || hl === 'spine');
      drawSeg('chest', 'neck', 5, limbMain, hl === 'neck');

      drawSeg('chest', 'leftShoulder', 4.5, limbLeft, hl === 'leftShoulder');
      drawSeg('leftShoulder', 'leftUpperArm', 4.5, limbLeft, hl === 'leftShoulder');
      drawSeg('leftUpperArm', 'leftLowerArm', 5.5, limbLeft, hl === 'leftUpperArm');
      drawSeg('leftLowerArm', 'leftHand', 4.5, limbLeft, hl === 'leftLowerArm');
      const lhp = project(rig.leftHand.pos);
      const lht = project(rig.leftHandTip.pos);
      const lhs = project(rig.leftPalmSide.pos);
      ctx.fillStyle = hl === 'leftHand' ? '#A78BFA' : limbLeft;
      ctx.beginPath();
      ctx.moveTo(lhp.x, lhp.y);
      ctx.lineTo(lht.x, lht.y);
      ctx.lineTo(lhs.x, lhs.y);
      ctx.closePath();
      ctx.fill();
      drawSeg('leftHand', 'leftHandTip', 3.2, limbLeft, hl === 'leftHand');

      drawSeg('chest', 'rightShoulder', 4.5, limbRight, hl === 'rightShoulder');
      drawSeg('rightShoulder', 'rightUpperArm', 4.5, limbRight, hl === 'rightShoulder');
      drawSeg('rightUpperArm', 'rightLowerArm', 5.5, limbRight, hl === 'rightUpperArm');
      drawSeg('rightLowerArm', 'rightHand', 4.5, limbRight, hl === 'rightLowerArm');
      const rhp = project(rig.rightHand.pos);
      const rht = project(rig.rightHandTip.pos);
      const rhs = project(rig.rightPalmSide.pos);
      ctx.fillStyle = hl === 'rightHand' ? '#A78BFA' : limbRight;
      ctx.beginPath();
      ctx.moveTo(rhp.x, rhp.y);
      ctx.lineTo(rht.x, rht.y);
      ctx.lineTo(rhs.x, rhs.y);
      ctx.closePath();
      ctx.fill();
      drawSeg('rightHand', 'rightHandTip', 3.2, limbRight, hl === 'rightHand');

      const headCenter = project(rig.head.pos);
      const headTop = project(rig.headTop.pos);
      const headR = Math.max(8, Math.hypot(headTop.x - headCenter.x, headTop.y - headCenter.y) * 0.72);
      ctx.fillStyle = hl === 'head' ? '#A78BFA' : isDark ? '#E2E8F0' : '#334155';
      ctx.beginPath();
      ctx.arc(headCenter.x, headCenter.y, headR, 0, Math.PI * 2);
      ctx.fill();

      const noseP = project(rig.nose.pos);
      ctx.strokeStyle = isDark ? '#2BB673' : '#059669';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(headCenter.x, headCenter.y);
      ctx.lineTo(noseP.x, noseP.y);
      ctx.stroke();

      if (hl && rig[hl]) {
        const hp = project(rig[hl].pos);
        ctx.strokeStyle = '#A78BFA';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, 9, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = isDark ? 'rgba(148,163,184,0.65)' : 'rgba(71,85,105,0.7)';
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText('L', project(rig.leftHandTip.pos).x + 6, project(rig.leftHandTip.pos).y + 3);
      ctx.fillText('R', project(rig.rightHandTip.pos).x + 6, project(rig.rightHandTip.pos).y + 3);

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <div
        className={`relative w-full rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.08] select-none cursor-grab active:cursor-grabbing ${
          compact ? 'h-[176px]' : 'h-[212px]'
        }`}
        onPointerDown={(e) => {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          dragRef.current = {
            x: e.clientX,
            y: e.clientY,
            yaw: orbitYawDeg,
            pitch: orbitPitchDeg,
          };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return;
          const dx = e.clientX - dragRef.current.x;
          const dy = e.clientY - dragRef.current.y;
          setOrbitYawDeg(dragRef.current.yaw + dx * 0.65);
          setOrbitPitchDeg(Math.max(-25, Math.min(55, dragRef.current.pitch + dy * 0.45)));
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
        <div className="pointer-events-none absolute top-2 left-2 right-8 text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
          {transitionMode && activePhaseLabel
            ? activePhaseLabel
            : (label ?? (preset ? 'Drag to orbit' : 'No clip loaded'))}
        </div>
        <button
          type="button"
          title="Reset camera angle"
          onClick={(e) => {
            e.stopPropagation();
            setOrbitYawDeg(26);
            setOrbitPitchDeg(14);
          }}
          className="absolute top-1.5 right-1.5 p-1 rounded-md bg-white/75 dark:bg-black/45 hover:bg-white dark:hover:bg-black/70 text-slate-600 dark:text-slate-300"
        >
          <RotateCcw size={11} />
        </button>
      </div>

      {/* Compact Transport Strip */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!preset}
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Pause preview' : 'Play preview'}
          className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#262C3E] text-slate-700 dark:text-slate-200 disabled:opacity-40"
        >
          {playing ? <Pause size={12} /> : <Play size={12} fill="currentColor" />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={timeNorm}
          disabled={!preset}
          onChange={(e) => {
            const val = Number(e.target.value);
            setPlaying(false);
            setTimeNorm(val);
            timeRef.current = val;
          }}
          className="flex-1 accent-[#7C5CFF] h-1.5 disabled:opacity-40"
        />
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 w-[34px] text-right">
          {(timeNorm * totalDurationSec).toFixed(1)}s
        </span>
        <button
          type="button"
          title="Toggle loop"
          onClick={() => setLoop((l) => !l)}
          className={`p-1.5 rounded-md border text-xs transition-colors ${
            loop
              ? 'border-[#7C5CFF]/60 bg-[#7C5CFF]/15 text-[#7C5CFF]'
              : 'border-slate-200 dark:border-white/[0.1] text-slate-400'
          }`}
        >
          <Repeat size={12} />
        </button>
      </div>
    </div>
  );
};
