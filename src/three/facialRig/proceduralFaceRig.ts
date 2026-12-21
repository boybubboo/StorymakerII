import * as THREE from 'three';
import type {
  EyeSocketFillTransform,
  FaceAnchorId,
  FaceExpressionLandmarkId,
  FacePinOffsets,
  FaceRigTestPose,
  MouthCavityAnchor,
  ProceduralFaceRigSettings,
  ProceduralTeethStyle,
  ProceduralTongueStyle,
  RigBoneRole,
  SavedClosedMouthPose,
} from '../../types/motion';
import type { SpeechVisemeFrame } from '../../utils/audio/gibberishSpeech';
import {
  DEFAULT_FACE,
  cloneFacePinOffsets,
  normalizeFaceParams,
  type FaceParams,
} from '../animation/voiceDirector';
import {
  EXPRESSION_LANDMARK_IDS,
  EXPRESSION_LANDMARK_META,
  PROC_MORPH_NAMES,
  bakeProceduralExpressionMorphsOnMesh,
  cloneExpressionLandmarks,
  deriveLandmarksFromCoreAnchors,
  ensureExpressionLandmarks,
  resolveExpressionMorphTargets,
  sampleLipCurve,
  snapLandmarksToHeadVertices,
  type BakedExpressionMorphBinding,
  type PinDeformMeshBinding,
  type ProcMorphName,
} from './proceduralExpressionMorphs';

export type FacePinSculptGroup = 'mouth' | 'brow' | 'noseCheek' | 'mouthAndCheek';

const MOUTH_LANDMARK_ID_SET = new Set<FaceExpressionLandmarkId>(
  EXPRESSION_LANDMARK_META.filter((m) => m.group === 'mouth').map((m) => m.id)
);

const EXPRESSION_LANDMARK_ID_SET = new Set<FaceAnchorId>(EXPRESSION_LANDMARK_IDS);

export function isExpressionLandmarkId(id: FaceAnchorId): id is FaceExpressionLandmarkId {
  return EXPRESSION_LANDMARK_ID_SET.has(id);
}

export function isLandmarkInSculptGroup(
  id: FaceAnchorId,
  group: FacePinSculptGroup
): boolean {
  const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === id);
  if (!meta) return false;
  if (group === 'mouthAndCheek') {
    return meta.group === 'mouth' || meta.group === 'noseCheek';
  }
  return meta.group === group;
}

export interface ProceduralFaceRigStats {
  headBoneName: string | null;
  upperJawBoneInjected: boolean;
  lowerJawBoneInjected: boolean;
  upperJawVertexCount: number;
  lowerJawVertexCount: number;
  totalHeadVertexCount: number;
  skinnedMeshCount: number;
  eyesSpawned: boolean;
  mouthInternalsSpawned: boolean;
  bakedMorphCount: number;
  expressionVertexCount: number;
}

export interface FaceAnchorVisualMeta {
  id: FaceAnchorId;
  label: string;
  shortLabel: string;
  color: string;
  hint: string;
  isScalableRadius: boolean;
}

export const PROCEDURAL_TEETH_STYLE_OPTIONS: { id: ProceduralTeethStyle; label: string }[] = [
  { id: 'rounded', label: 'Rounded Arch' },
  { id: 'buck', label: 'Buck Teeth' },
  { id: 'fangs', label: 'Fangs' },
  { id: 'canine', label: 'Canine Fangs' },
  { id: 'stripsAndCanine', label: 'Strips + Fangs' },
  { id: 'strips', label: 'Flat Strips' },
  { id: 'none', label: 'None' },
];

export const PROCEDURAL_TONGUE_STYLE_OPTIONS: { id: ProceduralTongueStyle; label: string }[] = [
  { id: 'curved', label: 'Curved (Full)' },
  { id: 'pointed', label: 'Pointed' },
  { id: 'forked', label: 'Forked' },
];

export const FACE_ANCHOR_META: FaceAnchorVisualMeta[] = [
  {
    id: 'eyeL',
    label: 'Left Eye Socket (Eye_L)',
    shortLabel: 'Eye_L',
    color: '#22D3EE',
    hint: 'Position & radius of left procedural eyeball + eyelids',
    isScalableRadius: true,
  },
  {
    id: 'eyeR',
    label: 'Right Eye Socket (Eye_R)',
    shortLabel: 'Eye_R',
    color: '#38BDF8',
    hint: 'Position & radius of right procedural eyeball + eyelids',
    isScalableRadius: true,
  },
  {
    id: 'upperJawPivot',
    label: 'Upper Jaw Pivot',
    shortLabel: 'Upper Jaw',
    color: '#F59E0B',
    hint: 'Hinge under nose/cheekbones + vertex influence sphere for subtle upper lift',
    isScalableRadius: true,
  },
  {
    id: 'lowerJawPivot',
    label: 'Lower Jaw Pivot',
    shortLabel: 'Lower Jaw',
    color: '#FB7185',
    hint: 'Hinge near ear/jawline + vertex influence sphere for primary jaw open/close',
    isScalableRadius: true,
  },
  {
    id: 'mouthCavity',
    label: 'Inner Mouth Cavity Dome',
    shortLabel: 'Mouth Cavity',
    color: '#34D399',
    hint: 'Mouth center/split line & optional dark backdrop dome behind teeth (turn off Mouth Dome if your model already has a hollow mouth)',
    isScalableRadius: false,
  },
  {
    id: 'upperTeeth',
    label: 'Top Teeth Arch',
    shortLabel: 'Top Teeth',
    color: '#FDE68A',
    hint: 'Move or scale top teeth independently (rides with Upper Jaw)',
    isScalableRadius: false,
  },
  {
    id: 'lowerTeeth',
    label: 'Bottom Teeth Arch',
    shortLabel: 'Bottom Teeth',
    color: '#93C5FD',
    hint: 'Move or scale bottom teeth independently (rides with Lower Jaw)',
    isScalableRadius: false,
  },
  {
    id: 'tongue',
    label: '3D Tongue',
    shortLabel: 'Tongue',
    color: '#F472B6',
    hint: 'Move or scale the animated 3D tongue independently (rides with Lower Jaw)',
    isScalableRadius: false,
  },
];

export function deriveMouthPartAnchors(
  cfg: Pick<ProceduralFaceRigSettings, 'mouthCavity'>
): {
  upperTeeth: MouthCavityAnchor;
  lowerTeeth: MouthCavityAnchor;
  tongue: MouthCavityAnchor;
} {
  const [mx, my, mz] = cfg.mouthCavity.position;
  const [sx, sy, sz] = cfg.mouthCavity.scale;
  const rotCopy = (): [number, number, number] | undefined =>
    cfg.mouthCavity.rotationDeg
      ? [cfg.mouthCavity.rotationDeg[0], cfg.mouthCavity.rotationDeg[1], cfg.mouthCavity.rotationDeg[2]]
      : undefined;
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  return {
    upperTeeth: {
      position: [r3(mx), r3(my + sy * 0.16), r3(mz + sz * 0.08)],
      scale: [r3(sx), r3(sy), r3(sz)],
      ...(rotCopy() ? { rotationDeg: rotCopy() } : {}),
    },
    lowerTeeth: {
      position: [r3(mx), r3(my - sy * 0.18), r3(mz + sz * 0.05)],
      scale: [r3(sx), r3(sy), r3(sz)],
      ...(rotCopy() ? { rotationDeg: rotCopy() } : {}),
    },
    tongue: {
      position: [r3(mx), r3(my - sy * 0.18), r3(mz - sz * 0.02)],
      scale: [r3(sx), r3(sy), r3(sz)],
      ...(rotCopy() ? { rotationDeg: rotCopy() } : {}),
    },
  };
}

export function ensureMouthPartAnchors(
  cfg: Pick<ProceduralFaceRigSettings, 'mouthCavity' | 'upperTeeth' | 'lowerTeeth' | 'tongue'>
): {
  upperTeeth: MouthCavityAnchor;
  lowerTeeth: MouthCavityAnchor;
  tongue: MouthCavityAnchor;
} {
  const fallback = deriveMouthPartAnchors(cfg);
  const cloneAnchor = (a: MouthCavityAnchor): MouthCavityAnchor => ({
    position: [a.position[0], a.position[1], a.position[2]],
    scale: [a.scale[0], a.scale[1], a.scale[2]],
    ...(a.rotationDeg
      ? { rotationDeg: [a.rotationDeg[0], a.rotationDeg[1], a.rotationDeg[2]] as [number, number, number] }
      : {}),
  });
  return {
    upperTeeth: cfg.upperTeeth ? cloneAnchor(cfg.upperTeeth) : fallback.upperTeeth,
    lowerTeeth: cfg.lowerTeeth ? cloneAnchor(cfg.lowerTeeth) : fallback.lowerTeeth,
    tongue: cfg.tongue ? cloneAnchor(cfg.tongue) : fallback.tongue,
  };
}

export const DEFAULT_FACE_RIG_TEST_POSE: FaceRigTestPose = {
  active: false,
  lowerJawOpen: 0,
  upperJawLift: 0,
  eyeOpen: 1,
  eyeSquint: 0,
  upperLidOpen: 1,
  lowerLidOpen: 1,
  eyeYaw: 0,
  eyePitch: 0,
  tongueTip: 0,
  tongueLift: 0,
  tongueOut: 0,
  browInner: 0,
  browMid: 0,
  browOuter: 0,
  mouthCornerY: 0,
  mouthWidth: 0,
  upperLipLift: 0,
  lowerLipDrop: 0,
  mouthClose: 0,
  cheekPuff: 0,
  nostrilFlare: 0,
  attachMouth: true,
  talkWave: false,
  blinkNonce: 0,
};

function computeUpperLidAngle(openVal: number): number {
  const v = THREE.MathUtils.clamp(openVal, 0, 1.5);
  return v <= 1
    ? THREE.MathUtils.lerp(0.06, -0.92, v)
    : THREE.MathUtils.lerp(-0.92, -1.35, (v - 1) * 2);
}

function computeLowerLidAngle(openVal: number): number {
  const v = THREE.MathUtils.clamp(openVal, 0, 1.5);
  return v <= 1
    ? THREE.MathUtils.lerp(-0.05, 0.74, v)
    : THREE.MathUtils.lerp(0.74, 1.08, (v - 1) * 2);
}

export function createDefaultProceduralFaceRigSettings(): ProceduralFaceRigSettings {
  const core = {
    eyeL: { position: [0.055, 0.085, 0.09] as [number, number, number], radius: 0.026 },
    eyeR: { position: [-0.055, 0.085, 0.09] as [number, number, number], radius: 0.026 },
    upperJawPivot: { position: [0, 0.02, 0.045] as [number, number, number], radius: 0.09 },
    lowerJawPivot: { position: [0, -0.01, 0.015] as [number, number, number], radius: 0.115 },
    mouthCavity: {
      position: [0, -0.012, 0.082] as [number, number, number],
      scale: [0.075, 0.048, 0.068] as [number, number, number],
    },
  };
  const mouthParts = deriveMouthPartAnchors(core);
  return {
    enabled: false,
    symmetryX: true,
    snapToMesh: false,
    liveSnapToMesh: false,
    ...core,
    ...mouthParts,
    upperTeethStyle: 'rounded',
    lowerTeethStyle: 'rounded',
    upperTeethGap: 1.0,
    lowerTeethGap: 1.0,
    buckTeethSize: 1.15,
    buckTeethTopWidth: 0.9,
    buckTeethBottomWidth: 1.08,
    buckTeethFlatness: 0,
    fangSharpness: 0.7,
    fangSize: 1.0,
    toothColor: '#F7F3E9',
    tongueStyle: 'curved',
    tongueTipThickness: 1.0,
    tongueWidth: 1.0,
    tongueColor: '#D86776',
    landmarks: deriveLandmarksFromCoreAnchors(core),
    showEyes: true,
    showMouthInternals: true,
    showMouthCavity: true,
    showWireframe: false,
    isolateSelectedGuide: false,
    enableJawSkinning: true,
    enableExpressionMorphs: true,
    showEyeballs: true,
    showIris: true,
    irisColor: '#4A7BD0',
    irisSize: 1.0,
    showPupil: true,
    pupilColor: '#090A0F',
    pupilSize: 0.42,
  showUpperLid: true,
  showLowerLid: true,
  upperLidRest: 1.0,
  lowerLidRest: 1.0,
  eyelidColor: '#C58B65',
  showEyeSocketFill: true,
  eyeSocketSize: 1.32,
  gazeMode: 'camera',
  autoBlink: true,
  lowerJawMaxDeg: 28,
  upperJawMaxDeg: 8,
  jawCloseMaxDeg: 20,
  jawCloseLift: 0.35,
  restMouthClose: 0,
  mouthCloseFront: 1.0,
  mouthCloseSides: 1.25,
  mouthCloseTuck: 0.4,
  mouthCloseReach: 1.45,
  mouthCloseBalance: 0.15,
  upperTeethCloseSlide: 0.25,
  upperTeethCloseDepth: 0.15,
  expressionStrength: 1.0,
};
}

export function captureClosedMouthPose(
  cfg: ProceduralFaceRigSettings,
  overrideRestClose?: number
): SavedClosedMouthPose {
  const restVal =
    overrideRestClose !== undefined
      ? THREE.MathUtils.clamp(overrideRestClose, 0, 1)
      : THREE.MathUtils.clamp(cfg.restMouthClose ?? 1, 0, 1);
  return {
    restMouthClose: Math.round(restVal * 100) / 100,
    jawCloseMaxDeg: cfg.jawCloseMaxDeg ?? 20,
    jawCloseLift: cfg.jawCloseLift ?? 0.35,
    mouthCloseFront: cfg.mouthCloseFront ?? 1.0,
    mouthCloseSides: cfg.mouthCloseSides ?? 1.25,
    mouthCloseTuck: cfg.mouthCloseTuck ?? 0.4,
    mouthCloseReach: cfg.mouthCloseReach ?? 1.45,
    mouthCloseBalance: cfg.mouthCloseBalance ?? 0.15,
    upperTeethCloseSlide: cfg.upperTeethCloseSlide ?? 0.25,
    upperTeethCloseDepth: cfg.upperTeethCloseDepth ?? 0.15,
  };
}

export function applySavedClosedMouthPose(
  cfg: ProceduralFaceRigSettings,
  pose: SavedClosedMouthPose,
  applyRestClose = true
): ProceduralFaceRigSettings {
  return {
    ...cfg,
    ...(applyRestClose ? { restMouthClose: pose.restMouthClose } : {}),
    jawCloseMaxDeg: pose.jawCloseMaxDeg,
    jawCloseLift: pose.jawCloseLift,
    mouthCloseFront: pose.mouthCloseFront,
    mouthCloseSides: pose.mouthCloseSides,
    mouthCloseTuck: pose.mouthCloseTuck,
    mouthCloseReach: pose.mouthCloseReach,
    mouthCloseBalance: pose.mouthCloseBalance,
    upperTeethCloseSlide: pose.upperTeethCloseSlide,
    upperTeethCloseDepth: pose.upperTeethCloseDepth,
  };
}

export const DEFAULT_EYE_SOCKET_FILL_TRANSFORM: EyeSocketFillTransform = {
  offset: [0, 0, -0.06],
  scale: [1.0, 1.0, 0.32],
  rotationDeg: [0, 0, 0],
};

export function normalizeEyeSocketFillTransform(
  t?: Partial<EyeSocketFillTransform> | null
): EyeSocketFillTransform {
  return {
    offset: t?.offset
      ? [
          THREE.MathUtils.clamp(t.offset[0] ?? 0, -1.5, 1.5),
          THREE.MathUtils.clamp(t.offset[1] ?? 0, -1.5, 1.5),
          THREE.MathUtils.clamp(t.offset[2] ?? -0.06, -1.5, 1.2),
        ]
      : [...DEFAULT_EYE_SOCKET_FILL_TRANSFORM.offset] as [number, number, number],
    scale: t?.scale
      ? [
          THREE.MathUtils.clamp(t.scale[0] ?? 1.0, 0.3, 2.5),
          THREE.MathUtils.clamp(t.scale[1] ?? 1.0, 0.3, 2.5),
          THREE.MathUtils.clamp(t.scale[2] ?? 0.32, 0.08, 1.8),
        ]
      : [...DEFAULT_EYE_SOCKET_FILL_TRANSFORM.scale] as [number, number, number],
    rotationDeg: t?.rotationDeg
      ? [
          THREE.MathUtils.clamp(t.rotationDeg[0] ?? 0, -85, 85),
          THREE.MathUtils.clamp(t.rotationDeg[1] ?? 0, -85, 85),
          THREE.MathUtils.clamp(t.rotationDeg[2] ?? 0, -85, 85),
        ]
      : [...DEFAULT_EYE_SOCKET_FILL_TRANSFORM.rotationDeg] as [number, number, number],
  };
}

export function mirrorEyeSocketFillTransformX(
  t: EyeSocketFillTransform
): EyeSocketFillTransform {
  return {
    offset: [-t.offset[0], t.offset[1], t.offset[2]],
    scale: [t.scale[0], t.scale[1], t.scale[2]],
    rotationDeg: [t.rotationDeg[0], -t.rotationDeg[1], -t.rotationDeg[2]],
  };
}

export function cloneProceduralFaceRigSettings(
  src?: ProceduralFaceRigSettings | null
): ProceduralFaceRigSettings | undefined {
  if (!src) return undefined;
  const cloneRot = (r?: [number, number, number]): [number, number, number] | undefined =>
    r ? [r[0], r[1], r[2]] : undefined;
  return {
    ...src,
    ...(src.savedClosedMouthPose
      ? { savedClosedMouthPose: { ...src.savedClosedMouthPose } }
      : {}),
    ...(src.eyeSocketFillL
      ? { eyeSocketFillL: normalizeEyeSocketFillTransform(src.eyeSocketFillL) }
      : {}),
    ...(src.eyeSocketFillR
      ? { eyeSocketFillR: normalizeEyeSocketFillTransform(src.eyeSocketFillR) }
      : {}),
    eyeL: {
      position: [...src.eyeL.position] as [number, number, number],
      radius: src.eyeL.radius,
      ...(src.eyeL.rotationDeg ? { rotationDeg: cloneRot(src.eyeL.rotationDeg) } : {}),
    },
    eyeR: {
      position: [...src.eyeR.position] as [number, number, number],
      radius: src.eyeR.radius,
      ...(src.eyeR.rotationDeg ? { rotationDeg: cloneRot(src.eyeR.rotationDeg) } : {}),
    },
    upperJawPivot: {
      position: [...src.upperJawPivot.position] as [number, number, number],
      radius: src.upperJawPivot.radius,
      ...(src.upperJawPivot.rotationDeg ? { rotationDeg: cloneRot(src.upperJawPivot.rotationDeg) } : {}),
    },
    lowerJawPivot: {
      position: [...src.lowerJawPivot.position] as [number, number, number],
      radius: src.lowerJawPivot.radius,
      ...(src.lowerJawPivot.rotationDeg ? { rotationDeg: cloneRot(src.lowerJawPivot.rotationDeg) } : {}),
    },
    mouthCavity: {
      position: [...src.mouthCavity.position] as [number, number, number],
      scale: [...src.mouthCavity.scale] as [number, number, number],
      ...(src.mouthCavity.rotationDeg ? { rotationDeg: cloneRot(src.mouthCavity.rotationDeg) } : {}),
    },
    upperTeeth: src.upperTeeth
      ? {
          position: [...src.upperTeeth.position] as [number, number, number],
          scale: [...src.upperTeeth.scale] as [number, number, number],
          ...(src.upperTeeth.rotationDeg ? { rotationDeg: cloneRot(src.upperTeeth.rotationDeg) } : {}),
        }
      : undefined,
    lowerTeeth: src.lowerTeeth
      ? {
          position: [...src.lowerTeeth.position] as [number, number, number],
          scale: [...src.lowerTeeth.scale] as [number, number, number],
          ...(src.lowerTeeth.rotationDeg ? { rotationDeg: cloneRot(src.lowerTeeth.rotationDeg) } : {}),
        }
      : undefined,
    tongue: src.tongue
      ? {
          position: [...src.tongue.position] as [number, number, number],
          scale: [...src.tongue.scale] as [number, number, number],
          ...(src.tongue.rotationDeg ? { rotationDeg: cloneRot(src.tongue.rotationDeg) } : {}),
        }
      : undefined,
    landmarks: cloneExpressionLandmarks(src.landmarks),
  };
}

interface OriginalSkinnedBackup {
  geometry: THREE.BufferGeometry;
  skeleton: THREE.Skeleton;
  bindMatrix: THREE.Matrix4;
}

interface EyeAssemblyHandle {
  side: 'L' | 'R';
  anchorGroup: THREE.Group;
  eyeball: THREE.Mesh;
  socketFill: THREE.Mesh;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
}

interface TongueMeshHandle {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  restPositions: Float32Array;
  uCoords: Float32Array;
  vCoords: Float32Array;
  lengthSpan: number;
  widthSpan: number;
  heightSpan: number;
  lastSig: string;
}

interface AnchorGizmoHandle {
  id: FaceAnchorId;
  root: THREE.Group;
  coreMesh: THREE.Mesh;
  wireMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

// Reusable scratch math objects (zero allocations in per-frame update)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vHeadPos = new THREE.Vector3();
const _vHeadScale = new THREE.Vector3();
const _vCharScale = new THREE.Vector3();
const _qHeadWorld = new THREE.Quaternion();
const _qHeadWorldInv = new THREE.Quaternion();
const _qCharWorld = new THREE.Quaternion();
const _qAnchorWorld = new THREE.Quaternion();
const _qAnchorWorldInv = new THREE.Quaternion();
const _qTmp = new THREE.Quaternion();
const _mAnchorWorldInv = new THREE.Matrix4();
const _mMeshToAnchor = new THREE.Matrix4();
const _mHeadWorldInv = new THREE.Matrix4();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');
const _vPinRest = new THREE.Vector3();
const _vPinMorph = new THREE.Vector3();
const _vPinBind = new THREE.Vector3();
const _vPinSkinned = new THREE.Vector3();
const _vPinAccum = new THREE.Vector3();
const _vPinDeltaLocal = new THREE.Vector3();
const _mPinBoneSkin = new THREE.Matrix4();
const _mPinBindInv = new THREE.Matrix4();
const _triObj = new THREE.Triangle();
const _triPt = new THREE.Vector3();
const _triClosest = new THREE.Vector3();
const _multiRel = new THREE.Vector3();
const _multiDelta = new THREE.Vector3();
const _multiQuat = new THREE.Quaternion();
const _multiScale = new THREE.Vector3();
const _ribbonTangent = new THREE.Vector3();
const _ribbonSide = new THREE.Vector3();
const _ribbonUp = new THREE.Vector3(0, 1, 0);
const _ribbonFwd = new THREE.Vector3(0, 0, 1);

function createEmptyPinOffsets(): Record<FaceExpressionLandmarkId, [number, number, number]> {
  const out = {} as Record<FaceExpressionLandmarkId, [number, number, number]>;
  for (let i = 0; i < EXPRESSION_LANDMARK_IDS.length; i++) {
    out[EXPRESSION_LANDMARK_IDS[i]] = [0, 0, 0];
  }
  return out;
}

function applyAnchorRotation(obj: THREE.Object3D, rotDeg?: [number, number, number]) {
  if (rotDeg && (rotDeg[0] !== 0 || rotDeg[1] !== 0 || rotDeg[2] !== 0)) {
    obj.rotation.set(
      THREE.MathUtils.degToRad(rotDeg[0]),
      THREE.MathUtils.degToRad(rotDeg[1]),
      THREE.MathUtils.degToRad(rotDeg[2]),
      'XYZ'
    );
  } else {
    obj.rotation.set(0, 0, 0, 'XYZ');
  }
}

export function mirrorAnchorRotationX(
  rotDeg?: [number, number, number]
): [number, number, number] | undefined {
  if (!rotDeg) return undefined;
  return [rotDeg[0], -rotDeg[1], -rotDeg[2]];
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (Math.abs(edge1 - edge0) < 1e-6) return x < edge0 ? 0 : 1;
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (abLenSq > 1e-8) {
    t = THREE.MathUtils.clamp(
      ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq,
      0,
      1
    );
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

export function findHeadBoneNode(
  modelRoot: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
): THREE.Bone | null {
  let mapped: THREE.Bone | null = null;
  let fallback: THREE.Bone | null = null;
  let secondary: THREE.Bone | null = null;
  const wanted = boneMap?.head?.toLowerCase();

  modelRoot.traverse((obj) => {
    const b = obj as THREE.Bone;
    if (!b.isBone) return;
    const low = b.name.toLowerCase();
    if (wanted && low === wanted) {
      mapped = b;
      return;
    }
    if (
      !fallback &&
      /(?:^|[_\s.:-])head(?:$|[_\s.:-]|\d)/.test(low) &&
      !/(end|top|nub|tip|eye|jaw|ear|hair|hat|helmet|brow|mouth|neck)/.test(low)
    ) {
      fallback = b;
    } else if (
      !secondary &&
      low.includes('head') &&
      !/(end|top|nub|tip|eye|jaw|ear|hair|hat|helmet)/.test(low)
    ) {
      secondary = b;
    }
  });
  return mapped ?? fallback ?? secondary;
}

function collectHeadSkinnedMeshes(
  modelRoot: THREE.Object3D,
  headBone: THREE.Bone
): THREE.SkinnedMesh[] {
  const meshes: THREE.SkinnedMesh[] = [];
  modelRoot.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.skeleton || !sm.geometry) return;
    if (sm.userData._isProceduralFaceMesh) return;
    const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup | undefined;
    const bones = orig ? orig.skeleton.bones : sm.skeleton.bones;
    if (bones.includes(headBone)) {
      meshes.push(sm);
    }
  });
  return meshes;
}

function isDescendantOf(node: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

function computeAnchorRootTransform(
  headBone: THREE.Bone,
  charRoot: THREE.Object3D
): {
  localQuat: THREE.Quaternion;
  localScale: number;
  worldMatrix: THREE.Matrix4;
  worldMatrixInv: THREE.Matrix4;
} {
  charRoot.updateWorldMatrix(true, true);
  headBone.getWorldPosition(_vHeadPos);
  headBone.getWorldQuaternion(_qHeadWorld);
  headBone.getWorldScale(_vHeadScale);
  charRoot.getWorldQuaternion(_qCharWorld);
  charRoot.getWorldScale(_vCharScale);

  _qHeadWorldInv.copy(_qHeadWorld).invert();
  const localQuat = _qHeadWorldInv.clone().multiply(_qCharWorld);
  const headAvgScale = Math.max(1e-5, (Math.abs(_vHeadScale.x) + Math.abs(_vHeadScale.y) + Math.abs(_vHeadScale.z)) / 3);
  const charAvgScale = Math.max(1e-5, (Math.abs(_vCharScale.x) + Math.abs(_vCharScale.y) + Math.abs(_vCharScale.z)) / 3);
  const localScale = charAvgScale / headAvgScale;

  const worldMatrix = new THREE.Matrix4().compose(
    _vHeadPos.clone(),
    _qCharWorld.clone(),
    new THREE.Vector3(charAvgScale, charAvgScale, charAvgScale)
  );
  const worldMatrixInv = worldMatrix.clone().invert();
  return { localQuat, localScale, worldMatrix, worldMatrixInv };
}

function collectHeadSurfaceData(
  modelRoot: THREE.Object3D,
  charRoot: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
): {
  headBone: THREE.Bone;
  worldMatrix: THREE.Matrix4;
  worldMatrixInv: THREE.Matrix4;
  verts: THREE.Vector3[];
  normals: THREE.Vector3[];
  hasNormals: boolean;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
    w: number;
    h: number;
    d: number;
  };
} | null {
  const headBone = findHeadBoneNode(modelRoot, boneMap);
  if (!headBone) return null;

  const { worldMatrix, worldMatrixInv } = computeAnchorRootTransform(headBone, charRoot);
  const skinnedMeshes = collectHeadSkinnedMeshes(modelRoot, headBone);
  const skinnedSet = new Set<THREE.Object3D>(skinnedMeshes);

  const verts: THREE.Vector3[] = [];
  const normals: THREE.Vector3[] = [];
  const normalMat = new THREE.Matrix3();
  const nTmp = new THREE.Vector3();
  let hasAnyNormal = false;

  const pushSampleFromGeometry = (
    geom: THREE.BufferGeometry,
    meshWorld: THREE.Matrix4,
    acceptVertex?: (idx: number) => boolean
  ) => {
    const pos = geom.attributes.position;
    if (!pos || pos.count === 0) return;
    const normAttr = geom.attributes.normal;
    _mMeshToAnchor.copy(worldMatrixInv).multiply(meshWorld);
    normalMat.getNormalMatrix(_mMeshToAnchor);

    const stride = pos.count > 12000 && !acceptVertex ? Math.ceil(pos.count / 12000) : 1;
    const matched: number[] = [];
    for (let i = 0; i < pos.count; i += stride) {
      if (acceptVertex && !acceptVertex(i)) continue;
      matched.push(i);
    }
    const postStride = matched.length > 9000 ? Math.ceil(matched.length / 9000) : 1;
    for (let m = 0; m < matched.length; m += postStride) {
      const i = matched[m];
      _vA.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(_mMeshToAnchor);
      verts.push(_vA.clone());
      if (normAttr) {
        nTmp.set(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i)).applyMatrix3(normalMat).normalize();
        normals.push(nTmp.clone());
        hasAnyNormal = true;
      } else {
        normals.push(new THREE.Vector3(0, 0, 1));
      }
    }
  };

  for (const sm of skinnedMeshes) {
    const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup | undefined;
    const geom = orig ? orig.geometry : sm.geometry;
    const bones = orig ? orig.skeleton.bones : sm.skeleton.bones;
    const headIndices = new Set<number>();
    bones.forEach((b, idx) => {
      if (
        b === headBone ||
        (isDescendantOf(b, headBone) && b.name !== 'Upper_Jaw' && b.name !== 'Lower_Jaw')
      ) {
        headIndices.add(idx);
      }
    });
    const sIdx = geom.attributes.skinIndex;
    const sWt = geom.attributes.skinWeight;
    if (!sIdx || !sWt) continue;

    sm.updateWorldMatrix(true, false);
    pushSampleFromGeometry(geom, sm.matrixWorld, (i) => {
      let hw = 0;
      if (headIndices.has(sIdx.getX(i))) hw += sWt.getX(i);
      if (headIndices.has(sIdx.getY(i))) hw += sWt.getY(i);
      if (headIndices.has(sIdx.getZ(i))) hw += sWt.getZ(i);
      if (headIndices.has(sIdx.getW(i))) hw += sWt.getW(i);
      return hw >= 0.3;
    });
  }

  // Also include static sub-meshes parented directly to the head bone (e.g., separate heads/accessories)
  modelRoot.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || skinnedSet.has(m)) return;
    if (m.userData._isProceduralFaceMesh) return;
    if (!isDescendantOf(m, headBone)) return;
    m.updateWorldMatrix(true, false);
    pushSampleFromGeometry(m.geometry, m.matrixWorld);
  });

  if (verts.length < 8) return null;

  // Use robust 2%-98% quantile bounds when dense enough so tall hats/horns don't distort core head size
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  if (verts.length >= 60) {
    const xs = verts.map((v) => v.x).sort((a, b) => a - b);
    const ys = verts.map((v) => v.y).sort((a, b) => a - b);
    const zs = verts.map((v) => v.z).sort((a, b) => a - b);
    const lo = Math.floor(verts.length * 0.02);
    const hi = Math.min(verts.length - 1, Math.ceil(verts.length * 0.98));
    minX = xs[lo];
    maxX = xs[hi];
    minY = ys[lo];
    maxY = ys[hi];
    minZ = zs[lo];
    maxZ = zs[hi];
  } else {
    for (const v of verts) {
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }
  }

  const w = Math.max(0.06, maxX - minX);
  const h = Math.max(0.06, maxY - minY);
  const d = Math.max(0.06, maxZ - minZ);

  return {
    headBone,
    worldMatrix,
    worldMatrixInv,
    verts,
    normals,
    hasNormals: hasAnyNormal,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ, w, h, d },
  };
}

/**
 * Analyzes vertices weighted to the Head bone and estimates natural starting
 * placements for Eye_L, Eye_R, Upper_Jaw_Pivot, Lower_Jaw_Pivot, and Mouth_Cavity_Center.
 */
export function estimateDefaultProceduralFaceRig(
  modelRoot: THREE.Object3D,
  charRoot: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
): ProceduralFaceRigSettings {
  const base = createDefaultProceduralFaceRigSettings();
  const data = collectHeadSurfaceData(modelRoot, charRoot, boneMap);
  if (!data) return base;

  const { verts: sampledHeadVerts, bounds } = data;
  const { minY, maxZ, minZ, w, h, d } = bounds;
  // Detect protruding snout / muzzle (e.g. horse, donkey, wolf, dragon) vs flatter humanoid face
  const snoutRatio = maxZ / Math.max(0.05, w);
  const hasSnout = snoutRatio > 0.68;

  const round3 = (n: number) => Math.round(n * 1000) / 1000;

  const eyeX = round3(THREE.MathUtils.clamp(w * (hasSnout ? 0.22 : 0.23), 0.015, 0.14));
  const eyeY = round3(minY + h * (hasSnout ? 0.54 : 0.56));
  const eyeZ = round3(minZ + d * (hasSnout ? 0.55 : 0.84));
  const eyeR = round3(THREE.MathUtils.clamp(w * 0.125, 0.012, 0.085));

  const mouthY = round3(minY + h * (hasSnout ? 0.27 : 0.25));
  const mouthZ = round3(maxZ - d * (hasSnout ? 0.16 : 0.13));

  const upperJawY = round3(mouthY + h * 0.10);
  const upperJawZ = round3(mouthZ - d * (hasSnout ? 0.24 : 0.18));
  const upperJawR = round3(THREE.MathUtils.clamp(Math.max(w * 0.42, d * 0.30), 0.04, 0.30));

  const lowerJawY = round3(mouthY - h * 0.02);
  const lowerJawZ = round3(mouthZ - d * (hasSnout ? 0.36 : 0.30));
  const lowerJawR = round3(THREE.MathUtils.clamp(Math.max(w * 0.48, d * 0.38), 0.05, 0.36));

  const cavScaleX = round3(THREE.MathUtils.clamp(w * 0.36, 0.025, 0.22));
  const cavScaleY = round3(THREE.MathUtils.clamp(h * 0.21, 0.018, 0.16));
  const cavScaleZ = round3(THREE.MathUtils.clamp(d * (hasSnout ? 0.28 : 0.24), 0.025, 0.22));

  const fittedCore = {
    eyeL: { position: [eyeX, eyeY, eyeZ] as [number, number, number], radius: eyeR },
    eyeR: { position: [-eyeX, eyeY, eyeZ] as [number, number, number], radius: eyeR },
    upperJawPivot: { position: [0, upperJawY, upperJawZ] as [number, number, number], radius: upperJawR },
    lowerJawPivot: { position: [0, lowerJawY, lowerJawZ] as [number, number, number], radius: lowerJawR },
    mouthCavity: {
      position: [0, mouthY, round3(mouthZ - cavScaleZ * 0.25)] as [number, number, number],
      scale: [cavScaleX, cavScaleY, cavScaleZ] as [number, number, number],
    },
  };

  const mouthParts = deriveMouthPartAnchors(fittedCore);
  const derivedLandmarks = deriveLandmarksFromCoreAnchors(fittedCore);
  const snappedLandmarks = snapLandmarksToHeadVertices(derivedLandmarks, sampledHeadVerts);

  return {
    ...base,
    ...fittedCore,
    ...mouthParts,
    landmarks: snappedLandmarks,
  };
}

export interface GuidedEyeSocketPickRay {
  origin: [number, number, number];
  dir: [number, number, number];
}

export interface GuidedEyeSocketPickInput {
  eyeLWorld?: [number, number, number] | null;
  eyeLRay?: GuidedEyeSocketPickRay | null;
  eyeRWorld?: [number, number, number] | null;
  eyeRRay?: GuidedEyeSocketPickRay | null;
  symmetryX?: boolean;
  current?: ProceduralFaceRigSettings | null;
}

/**
 * Fits Eye_L and Eye_R directly from 1 or 2 user-placed socket center dots/rays in world space,
 * inspecting surrounding orbital-rim vertices to estimate natural eyeball radius, socket recess depth,
 * and outward gaze orientation — supporting both solid sockets and open cutout socket holes.
 */
export function fitEyeAnchorsFromSocketPicks(
  modelRoot: THREE.Object3D,
  charRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>> | undefined,
  input: GuidedEyeSocketPickInput
): ProceduralFaceRigSettings {
  const base =
    cloneProceduralFaceRigSettings(input.current) ??
    estimateDefaultProceduralFaceRig(modelRoot, charRoot, boneMap);
  const data = collectHeadSurfaceData(modelRoot, charRoot, boneMap);
  if (!data) return base;

  const { worldMatrixInv, verts, normals, hasNormals, bounds } = data;
  const w = bounds.w;
  const round3 = (n: number) => Math.round(n * 1000) / 1000;
  const symmetryX = input.symmetryX ?? base.symmetryX;

  const toAnchorPoint = (wp: [number, number, number]) =>
    new THREE.Vector3(wp[0], wp[1], wp[2]).applyMatrix4(worldMatrixInv);

  const toAnchorRay = (ray: GuidedEyeSocketPickRay) => {
    const origin = new THREE.Vector3(ray.origin[0], ray.origin[1], ray.origin[2]).applyMatrix4(worldMatrixInv);
    const farWorld = new THREE.Vector3(
      ray.origin[0] + ray.dir[0],
      ray.origin[1] + ray.dir[1],
      ray.origin[2] + ray.dir[2]
    ).applyMatrix4(worldMatrixInv);
    const dir = farWorld.sub(origin);
    if (dir.lengthSq() < 1e-10) dir.set(0, 0, -1);
    else dir.normalize();
    return { origin, dir };
  };

  interface AnchorEyePick {
    point: THREE.Vector3 | null;
    ray: { origin: THREE.Vector3; dir: THREE.Vector3 } | null;
    approxX: number;
  }

  const makeEntry = (
    worldPt: [number, number, number] | null | undefined,
    worldRay: GuidedEyeSocketPickRay | null | undefined,
    fallbackSign: 1 | -1
  ): AnchorEyePick | null => {
    const point = worldPt ? toAnchorPoint(worldPt) : null;
    const ray = worldRay ? toAnchorRay(worldRay) : null;
    if (!point && !ray) return null;
    let approxX = fallbackSign * w * 0.2;
    if (point) {
      approxX = point.x;
    } else if (ray) {
      const zPlane = bounds.minZ + bounds.d * 0.72;
      const tPlane = Math.abs(ray.dir.z) > 1e-4 ? (zPlane - ray.origin.z) / ray.dir.z : bounds.d;
      approxX = ray.origin.x + ray.dir.x * Math.max(0, tPlane);
    }
    return { point, ray, approxX };
  };

  let entryL = makeEntry(input.eyeLWorld, input.eyeLRay, 1);
  let entryR = makeEntry(input.eyeRWorld, input.eyeRRay, -1);
  if (entryL && entryR && entryL.approxX < entryR.approxX) {
    // Character-left sits on +X; auto-swap if user clicked in opposite order
    const tmp = entryL;
    entryL = entryR;
    entryR = tmp;
  }

  const median = (arr: number[], fallback = 0) => {
    if (arr.length === 0) return fallback;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  const quantile = (arr: number[], q: number, fallback = 0) => {
    if (arr.length === 0) return fallback;
    const sorted = [...arr].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)));
    return sorted[idx];
  };

  const fitOneSocket = (entry: AnchorEyePick, sideSign: 1 | -1) => {
    const rayDir = entry.ray
      ? entry.ray.dir.clone().normalize()
      : new THREE.Vector3(-sideSign * 0.08, 0, -1).normalize();
    const toCam = rayDir.clone().negate();
    const rayOrigin = entry.ray
      ? entry.ray.origin.clone()
      : entry.point!.clone().addScaledVector(toCam, Math.max(0.4, w * 2.2));

    const worldUp = new THREE.Vector3(0, 1, 0);
    const rayU = new THREE.Vector3().crossVectors(worldUp, toCam);
    if (rayU.lengthSq() < 1e-5) rayU.set(1, 0, 0);
    else rayU.normalize();
    const rayV = new THREE.Vector3().crossVectors(toCam, rayU).normalize();

    const searchR = THREE.MathUtils.clamp(w * 0.34, 0.045, 0.24);
    const rel = new THREE.Vector3();

    interface RayCylSample {
      idx: number;
      t: number;
      u: number;
      v: number;
      perpR: number;
      angle: number;
    }

    const cylSamples: RayCylSample[] = [];
    const ringTs: number[] = [];

    for (let i = 0; i < verts.length; i++) {
      if (hasNormals && normals[i].dot(toCam) < -0.22) continue;
      rel.subVectors(verts[i], rayOrigin);
      const t = rel.dot(rayDir);
      const u = rel.dot(rayU);
      const v = rel.dot(rayV);
      const perpR = Math.hypot(u, v);
      if (perpR > searchR) continue;
      cylSamples.push({ idx: i, t, u, v, perpR, angle: Math.atan2(v, u) });
      if (perpR >= w * 0.035 && perpR <= searchR * 0.85) {
        ringTs.push(t);
      }
    }

    const tPick = entry.point ? entry.point.clone().sub(rayOrigin).dot(rayDir) : Infinity;
    const tRimFront = ringTs.length > 0 ? quantile(ringTs, 0.18, Number.isFinite(tPick) ? tPick : 0) : (Number.isFinite(tPick) ? tPick : 0);
    const frontBandHalf = Math.max(0.045, w * 0.32);

    const innerFrontTs: number[] = [];
    for (const s of cylSamples) {
      if (s.perpR < w * 0.032 && Math.abs(s.t - tRimFront) <= frontBandHalf) {
        innerFrontTs.push(s.t);
      }
    }
    const minInnerFrontT = innerFrontTs.length > 0 ? Math.min(...innerFrontTs) : Infinity;

    const holeDepthGap = Math.max(0.01, w * 0.05);
    const pickMissedToBack = !entry.point || (ringTs.length > 0 && tPick > tRimFront + holeDepthGap);
    const hasCenterHole =
      ringTs.length >= 6 &&
      (innerFrontTs.length === 0 || minInnerFrontT > tRimFront + holeDepthGap);
    const isOpenCutoutSocket = pickMissedToBack || hasCenterHole;

    const minEyeR = Math.max(0.012, w * 0.072);
    const maxEyeR = Math.min(Math.max(0.18, w * 0.32), w * 0.32);

    if (isOpenCutoutSocket && ringTs.length >= 4) {
      // Open cutout eye socket (empty hole in front of mane/back skull):
      // Measure the exact hole boundary radius across 12 angular sectors at the front rim depth plane.
      const rimThickness = Math.max(0.03, w * 0.18);
      const frontRimSamples = cylSamples.filter(
        (s) => s.perpR >= w * 0.024 && s.t >= tRimFront - rimThickness * 0.45 && s.t <= tRimFront + rimThickness
      );

      const sectorMinsH: number[] = [];
      const sectorMinsV: number[] = [];
      const sectorEdgeTs: number[] = [];

      for (let sec = 0; sec < 12; sec++) {
        const a0 = -Math.PI + (sec / 12) * Math.PI * 2;
        const a1 = a0 + (Math.PI * 2) / 12;
        let minR = Infinity;
        let minSample: RayCylSample | null = null;
        for (const s of frontRimSamples) {
          if (s.angle >= a0 && s.angle < a1 && s.perpR < minR) {
            minR = s.perpR;
            minSample = s;
          }
        }
        if (minSample) {
          sectorEdgeTs.push(minSample.t);
          const midA = (a0 + a1) * 0.5;
          if (Math.abs(Math.cos(midA)) >= Math.abs(Math.sin(midA))) {
            sectorMinsH.push(minR);
          } else {
            sectorMinsV.push(minR);
          }
        }
      }

      const rH = sectorMinsH.length > 0 ? median(sectorMinsH, w * 0.14) : w * 0.14;
      const rV = sectorMinsV.length > 0 ? median(sectorMinsV, rH) : rH;
      const holeR =
        sectorMinsH.length > 0 || sectorMinsV.length > 0
          ? Math.max(Math.min(rH, rV) * 1.12, (rH + rV) * 0.5 * 1.06)
          : w * 0.14;

      const radius = round3(THREE.MathUtils.clamp(holeR, minEyeR, maxEyeR));
      const seatT = sectorEdgeTs.length > 0 ? median(sectorEdgeTs, tRimFront) : tRimFront;
      const socketPlaneCenter = rayOrigin.clone().addScaledVector(rayDir, seatT);

      // Estimate outward eye direction strictly from the surrounding front orbital rim vertices
      const outNormal = new THREE.Vector3();
      if (hasNormals) {
        let weightSum = 0;
        const rimLo = holeR * 0.65;
        const rimHi = Math.max(holeR * 1.75, w * 0.14);
        for (const s of frontRimSamples) {
          if (s.perpR < rimLo || s.perpR > rimHi) continue;
          const wt = 1 / Math.max(0.01, s.perpR);
          outNormal.addScaledVector(normals[s.idx], wt);
          weightSum += wt;
        }
        if (weightSum > 1e-4 && outNormal.lengthSq() > 1e-6) {
          outNormal.normalize();
        } else {
          outNormal.copy(toCam);
        }
      } else {
        outNormal.copy(toCam);
      }

      if (outNormal.z < 0.32) {
        outNormal.z = 0.32;
        outNormal.normalize();
      }

      // Recess sphere center 0.38 * R behind the cutout rim plane so:
      // - Cross-section right at the rim plane is ~0.925 * R (> R_hole, sealing any gap!)
      // - Front iris dome sits ~0.62 * R forward cleanly inside the socket opening.
      const eyeCenter = socketPlaneCenter.clone().addScaledVector(outNormal, -radius * 0.38);
      const yawDeg = round3(
        THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.atan2(outNormal.x, outNormal.z)), -34, 34)
      );
      const pitchDeg = round3(
        THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(-outNormal.y, -0.5, 0.5))), -20, 20)
      );
      const hasCustomRot = Math.abs(yawDeg) >= 2.5 || Math.abs(pitchDeg) >= 2.5;

      return {
        position: [round3(eyeCenter.x), round3(eyeCenter.y), round3(eyeCenter.z)] as [number, number, number],
        radius,
        ...(hasCustomRot ? { rotationDeg: [pitchDeg, yawDeg, 0] as [number, number, number] } : {}),
      };
    }

    // Solid surface or concave dented eye socket
    const surfaceAnchor = entry.point
      ? entry.point.clone()
      : rayOrigin.clone().addScaledVector(rayDir, tRimFront);

    const normR = THREE.MathUtils.clamp(w * 0.08, 0.012, 0.06);
    const outNormal = new THREE.Vector3();

    if (hasNormals) {
      let weightSum = 0;
      for (let i = 0; i < verts.length; i++) {
        if (normals[i].dot(toCam) < -0.22) continue;
        const dSq = verts[i].distanceToSquared(surfaceAnchor);
        if (dSq > normR * normR) continue;
        const wt = 1 - Math.sqrt(dSq) / normR;
        outNormal.addScaledVector(normals[i], wt);
        weightSum += wt;
      }
      if (weightSum > 1e-4 && outNormal.lengthSq() > 1e-6) {
        outNormal.normalize();
      } else {
        outNormal.set(sideSign * 0.1, 0, 1).normalize();
      }
    } else {
      outNormal.set(sideSign * 0.08, 0, 1).normalize();
    }

    if (outNormal.z < 0.25) {
      outNormal.z = 0.25;
      outNormal.normalize();
    }

    const tangent = new THREE.Vector3().crossVectors(worldUp, outNormal);
    if (tangent.lengthSq() < 1e-5) tangent.set(1, 0, 0);
    else tangent.normalize();
    const bitangent = new THREE.Vector3().crossVectors(outNormal, tangent).normalize();

    const localSamples: { r: number; angle: number; depth: number }[] = [];
    const innerDepths: number[] = [];
    const ringDepths: number[] = [];
    for (let i = 0; i < verts.length; i++) {
      if (hasNormals && normals[i].dot(toCam) < -0.22) continue;
      rel.subVectors(verts[i], surfaceAnchor);
      const depth = rel.dot(outNormal);
      if (Math.abs(depth) > searchR) continue;
      const u = rel.dot(tangent);
      const v = rel.dot(bitangent);
      const r = Math.hypot(u, v);
      if (r > searchR) continue;
      localSamples.push({ r, angle: Math.atan2(v, u), depth });
      if (r < w * 0.035) innerDepths.push(depth);
      else if (r >= w * 0.055 && r <= w * 0.16) ringDepths.push(depth);
    }

    const centerDepth = median(innerDepths, 0);
    const surroundingDepth = median(ringDepths, centerDepth);
    const rimRise = surroundingDepth - centerDepth;
    const isConcaveSocket = rimRise > Math.max(0.002, w * 0.012);

    // Measure radial distance to socket rim across 12 angular sectors
    const sectorRadiiH: number[] = [];
    const sectorRadiiV: number[] = [];
    const rimThreshold = Math.max(0.002, w * 0.014);
    for (let s = 0; s < 12; s++) {
      const a0 = -Math.PI + (s / 12) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / 12;
      let sectorHit = -1;
      const sectorPts = localSamples
        .filter((p) => p.angle >= a0 && p.angle < a1 && p.r >= w * 0.025)
        .sort((a, b) => a.r - b.r);

      for (const p of sectorPts) {
        if (isConcaveSocket && p.depth > centerDepth + rimThreshold) {
          sectorHit = p.r;
          break;
        }
      }
      if (sectorHit > 0) {
        const midA = (a0 + a1) * 0.5;
        if (Math.abs(Math.cos(midA)) >= Math.abs(Math.sin(midA))) {
          sectorRadiiH.push(sectorHit);
        } else {
          sectorRadiiV.push(sectorHit);
        }
      }
    }

    const rawEstR =
      sectorRadiiH.length > 0 || sectorRadiiV.length > 0
        ? Math.min(
            sectorRadiiH.length > 0 ? median(sectorRadiiH) : w * 0.16,
            (sectorRadiiV.length > 0 ? median(sectorRadiiV) : w * 0.16) * 1.15
          ) * 0.96
        : w * 0.125;

    const radius = round3(THREE.MathUtils.clamp(rawEstR, minEyeR, maxEyeR));

    const depthShift = isConcaveSocket
      ? Math.min(radius * 0.42, Math.max(radius * 0.18, rimRise * 0.72))
      : -radius * 0.42;

    const eyeCenter = surfaceAnchor.clone().addScaledVector(outNormal, depthShift);
    const yawDeg = round3(
      THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.atan2(outNormal.x, outNormal.z)), -34, 34)
    );
    const pitchDeg = round3(
      THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(-outNormal.y, -0.5, 0.5))), -20, 20)
    );
    const hasCustomRot = Math.abs(yawDeg) >= 2.5 || Math.abs(pitchDeg) >= 2.5;

    return {
      position: [round3(eyeCenter.x), round3(eyeCenter.y), round3(eyeCenter.z)] as [number, number, number],
      radius,
      ...(hasCustomRot ? { rotationDeg: [pitchDeg, yawDeg, 0] as [number, number, number] } : {}),
    };
  };

  if (entryL && !entryR) {
    const fittedL = fitOneSocket(entryL, 1);
    const absX = Math.max(0.008, Math.abs(fittedL.position[0]));
    base.eyeL = { ...fittedL, position: [round3(absX), fittedL.position[1], fittedL.position[2]] };
    base.eyeR = {
      position: [round3(-absX), fittedL.position[1], fittedL.position[2]],
      radius: fittedL.radius,
      ...(fittedL.rotationDeg ? { rotationDeg: mirrorAnchorRotationX(fittedL.rotationDeg) } : {}),
    };
  } else if (entryR && !entryL) {
    const fittedR = fitOneSocket(entryR, -1);
    const absX = Math.max(0.008, Math.abs(fittedR.position[0]));
    base.eyeR = { ...fittedR, position: [round3(-absX), fittedR.position[1], fittedR.position[2]] };
    base.eyeL = {
      position: [round3(absX), fittedR.position[1], fittedR.position[2]],
      radius: fittedR.radius,
      ...(fittedR.rotationDeg ? { rotationDeg: mirrorAnchorRotationX(fittedR.rotationDeg) } : {}),
    };
  } else if (entryL && entryR) {
    const fittedL = fitOneSocket(entryL, 1);
    const fittedR = fitOneSocket(entryR, -1);
    if (symmetryX) {
      const symX = round3(Math.max(0.008, (Math.abs(fittedL.position[0]) + Math.abs(fittedR.position[0])) * 0.5));
      const symY = round3((fittedL.position[1] + fittedR.position[1]) * 0.5);
      const symZ = round3((fittedL.position[2] + fittedR.position[2]) * 0.5);
      const symR = round3((fittedL.radius + fittedR.radius) * 0.5);
      const rotL = fittedL.rotationDeg ?? (fittedR.rotationDeg ? mirrorAnchorRotationX(fittedR.rotationDeg) : undefined);
      base.eyeL = {
        position: [symX, symY, symZ],
        radius: symR,
        ...(rotL ? { rotationDeg: rotL } : {}),
      };
      base.eyeR = {
        position: [-symX, symY, symZ],
        radius: symR,
        ...(rotL ? { rotationDeg: mirrorAnchorRotationX(rotL) } : {}),
      };
    } else {
      base.eyeL = fittedL;
      base.eyeR = fittedR;
    }
  }

  // Refresh brow, nostril & cheek landmarks relative to fitted eyes while keeping existing lip curve pins
  const derivedAll = deriveLandmarksFromCoreAnchors(base);
  const existing = ensureExpressionLandmarks(base);
  const updated = {
    ...existing,
    browInnerL: derivedAll.browInnerL,
    browMidL: derivedAll.browMidL,
    browOuterL: derivedAll.browOuterL,
    browInnerR: derivedAll.browInnerR,
    browMidR: derivedAll.browMidR,
    browOuterR: derivedAll.browOuterR,
    nostrilL: derivedAll.nostrilL,
    nostrilR: derivedAll.nostrilR,
    cheekL: derivedAll.cheekL,
    cheekR: derivedAll.cheekR,
  };
  base.landmarks = snapLandmarksToHeadVertices(updated, verts);
  base.enabled = true;
  return base;
}

export interface GuidedMouthArchPickInput {
  upperArchWorld?: [number, number, number][];
  lowerArchWorld?: [number, number, number][];
  symmetryX?: boolean;
  current?: ProceduralFaceRigSettings | null;
}

/**
 * Fits Upper Teeth, Lower Teeth, Tongue (seated just behind lower teeth), Mouth Cavity,
 * Jaw Pivots, and Lip Curve Expression Pins from user-placed upper & lower mouth arch points/strokes.
 */
export function fitMouthAndTeethFromArchPicks(
  modelRoot: THREE.Object3D,
  charRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>> | undefined,
  input: GuidedMouthArchPickInput
): ProceduralFaceRigSettings {
  const base =
    cloneProceduralFaceRigSettings(input.current) ??
    estimateDefaultProceduralFaceRig(modelRoot, charRoot, boneMap);
  const data = collectHeadSurfaceData(modelRoot, charRoot, boneMap);
  if (!data) return base;

  const { worldMatrixInv, verts, bounds } = data;
  const w = bounds.w;
  const symmetryX = input.symmetryX ?? base.symmetryX;
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  const r4 = (n: number) => Math.round(n * 10000) / 10000;

  const toAnchorList = (pts?: [number, number, number][]) =>
    (pts ?? []).map((p) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(worldMatrixInv));

  let upperPts = toAnchorList(input.upperArchWorld);
  let lowerPts = toAnchorList(input.lowerArchWorld);
  if (upperPts.length === 0 && lowerPts.length === 0) {
    return base;
  }
  if (upperPts.length === 0 && lowerPts.length > 0) {
    const lift = Math.max(0.014, w * 0.08);
    upperPts = lowerPts.map((p) => new THREE.Vector3(p.x, p.y + lift, p.z + lift * 0.12));
  } else if (lowerPts.length === 0 && upperPts.length > 0) {
    const drop = Math.max(0.014, w * 0.08);
    lowerPts = upperPts.map((p) => new THREE.Vector3(p.x, p.y - drop, p.z - drop * 0.12));
  }

  const analyzeArch = (pts: THREE.Vector3[]) => {
    const sorted = [...pts].sort((a, b) => a.x - b.x);
    const rightPt = sorted[0];
    const leftPt = sorted[sorted.length - 1];
    // Pick point nearest center X (or highest Z among central candidates) as front center
    let midPt = sorted[Math.floor(sorted.length / 2)];
    let bestScore = Infinity;
    const rawCenterX = (leftPt.x + rightPt.x) * 0.5;
    for (const p of sorted) {
      const score = Math.abs(p.x - rawCenterX) - p.z * 0.08;
      if (score < bestScore) {
        bestScore = score;
        midPt = p;
      }
    }

    const halfW = symmetryX
      ? Math.max(0.012, (Math.abs(leftPt.x) + Math.abs(rightPt.x)) * 0.5)
      : Math.max(0.012, Math.abs(leftPt.x - rightPt.x) * 0.5);
    const centerX = symmetryX ? 0 : (leftPt.x + rightPt.x) * 0.5;
    const cornerY = symmetryX ? (leftPt.y + rightPt.y) * 0.5 : (leftPt.y + rightPt.y) * 0.5;
    const cornerZ = symmetryX ? (leftPt.z + rightPt.z) * 0.5 : (leftPt.z + rightPt.z) * 0.5;
    const frontY = midPt.y;
    const frontZ = Math.max(midPt.z, cornerZ + halfW * 0.16);
    const dz = Math.max(0.008, frontZ - cornerZ);
    const dy = frontY - cornerY;

    // Sample arch at normalized t along [-1 .. +1] using user stroke or quadratic curve through (right -> mid -> left)
    const sampleAt = (uSide: number): THREE.Vector3 => {
      // uSide: -1 = right, 0 = mid, +1 = left
      const targetX = centerX + uSide * halfW;
      if (sorted.length >= 4) {
        for (let i = 0; i < sorted.length - 1; i++) {
          const a = sorted[i];
          const b = sorted[i + 1];
          if ((targetX >= a.x && targetX <= b.x) || i === sorted.length - 2) {
            const span = Math.abs(b.x - a.x) > 1e-5 ? (targetX - a.x) / (b.x - a.x) : 0.5;
            const tt = THREE.MathUtils.clamp(span, 0, 1);
            return new THREE.Vector3().lerpVectors(a, b, tt);
          }
        }
      }
      // Quadratic Bézier through rightCorner -> midPt -> leftCorner at t = (uSide + 1)/2
      const t = THREE.MathUtils.clamp((uSide + 1) * 0.5, 0, 1);
      const ctrlX = 2 * midPt.x - 0.5 * (rightPt.x + leftPt.x);
      const ctrlY = 2 * midPt.y - 0.5 * (rightPt.y + leftPt.y);
      const ctrlZ = 2 * midPt.z - 0.5 * (rightPt.z + leftPt.z);
      const omt = 1 - t;
      return new THREE.Vector3(
        omt * omt * rightPt.x + 2 * omt * t * ctrlX + t * t * leftPt.x,
        omt * omt * rightPt.y + 2 * omt * t * ctrlY + t * t * leftPt.y,
        omt * omt * rightPt.z + 2 * omt * t * ctrlZ + t * t * leftPt.z
      );
    };

    return {
      leftPt,
      rightPt,
      midPt,
      centerX,
      halfW,
      cornerY,
      cornerZ,
      frontY,
      frontZ,
      dz,
      dy,
      sampleAt,
    };
  };

  const uArch = analyzeArch(upperPts);
  const lArch = analyzeArch(lowerPts);

  const avgHalfW = Math.max(uArch.halfW, lArch.halfW);
  const verticalGap = Math.max(0.014, Math.abs(uArch.frontY - lArch.frontY));
  const midX = symmetryX ? 0 : (uArch.centerX + lArch.centerX) * 0.5;
  const midY = (uArch.frontY + lArch.frontY) * 0.5;
  const midFrontZ = (uArch.frontZ + lArch.frontZ) * 0.5;

  // Build Upper Teeth scale/position from buildStylizedTeethArchGroup geometry extents
  const insetZ = THREE.MathUtils.clamp(avgHalfW * 0.14, 0.004, 0.018);
  const uSx = r3(THREE.MathUtils.clamp((uArch.halfW * 2) / 0.87, 0.022, 0.30));
  const uSz = r3(THREE.MathUtils.clamp(uArch.dz / 0.30, 0.024, 0.28));
  const uSy = r3(THREE.MathUtils.clamp(verticalGap * 1.12, 0.018, 0.20));
  const uDesiredFrontZ = uArch.frontZ - insetZ;
  const uPosZ = r3(uDesiredFrontZ - 0.29 * uSz);
  const uPosY = r3(uArch.frontY + uSy * 0.04);
  const uPitch = r3(
    THREE.MathUtils.clamp(-THREE.MathUtils.radToDeg(Math.atan2(uArch.dy, uArch.dz)) * 0.65, -26, 26)
  );

  // Build Lower Teeth scale/position slightly inset behind upper teeth for natural bite
  const lSx = r3(THREE.MathUtils.clamp((lArch.halfW * 2) / 0.79, 0.02, 0.28));
  const lSz = r3(THREE.MathUtils.clamp(lArch.dz / 0.28, 0.022, 0.26));
  const lSy = r3(THREE.MathUtils.clamp(verticalGap * 1.05, 0.016, 0.18));
  const lDesiredFrontZ = Math.min(uDesiredFrontZ - 0.003, lArch.frontZ - insetZ * 1.15);
  const lPosZ = r3(lDesiredFrontZ - 0.27 * lSz);
  const lPosY = r3(lArch.frontY - lSy * 0.04);
  const lPitch = r3(
    THREE.MathUtils.clamp(-THREE.MathUtils.radToDeg(Math.atan2(lArch.dy, lArch.dz)) * 0.65, -26, 26)
  );

  // Seat Tongue automatically just beyond/behind Bottom Teeth inside the lower dental arch
  const tongueSx = r3(THREE.MathUtils.clamp(lSx * 0.92, 0.018, 0.26));
  const tongueSy = r3(THREE.MathUtils.clamp(lSy * 0.95, 0.014, 0.18));
  const tongueSz = r3(THREE.MathUtils.clamp(lSz * 0.96, 0.02, 0.25));
  const tonguePosY = r3(lPosY + tongueSy * 0.06);
  const tonguePosZ = r3(lPosZ - lSz * 0.14);

  // Fit Mouth Cavity & Jaw Pivots cleanly around the arches
  const cavSx = r3(THREE.MathUtils.clamp(avgHalfW * 2.1, 0.025, 0.28));
  const cavSy = r3(THREE.MathUtils.clamp(verticalGap * 1.38, 0.018, 0.20));
  const cavSz = r3(THREE.MathUtils.clamp(Math.max(uSz, lSz) * 0.96, 0.025, 0.26));
  const cavPosZ = r3(midFrontZ - cavSz * 0.42);

  const jawSpan = Math.max(avgHalfW * 2, cavSz);
  const upperJawPivot = {
    position: [0, r3(midY + cavSy * 0.85), r3(cavPosZ - cavSz * 0.55)] as [number, number, number],
    radius: r3(THREE.MathUtils.clamp(jawSpan * 1.15, 0.045, 0.34)),
  };
  const lowerJawPivot = {
    position: [0, r3(midY - cavSy * 0.18), r3(cavPosZ - cavSz * 0.92)] as [number, number, number],
    radius: r3(THREE.MathUtils.clamp(jawSpan * 1.35, 0.055, 0.40)),
  };

  base.mouthCavity = {
    position: [r3(midX), r3(midY), cavPosZ],
    scale: [cavSx, cavSy, cavSz],
  };
  base.upperJawPivot = upperJawPivot;
  base.lowerJawPivot = lowerJawPivot;
  base.upperTeeth = {
    position: [r3(uArch.centerX), uPosY, uPosZ],
    scale: [uSx, uSy, uSz],
    ...(Math.abs(uPitch) >= 2 ? { rotationDeg: [uPitch, 0, 0] } : {}),
  };
  base.lowerTeeth = {
    position: [r3(lArch.centerX), lPosY, lPosZ],
    scale: [lSx, lSy, lSz],
    ...(Math.abs(lPitch) >= 2 ? { rotationDeg: [lPitch, 0, 0] } : {}),
  };
  base.tongue = {
    position: [r3(lArch.centerX), tonguePosY, tonguePosZ],
    scale: [tongueSx, tongueSy, tongueSz],
    ...(Math.abs(lPitch) >= 2 ? { rotationDeg: [lPitch, 0, 0] } : {}),
  };

  // Snap the 12 mouth curve landmarks onto the traced upper & lower arch curves
  const existing = ensureExpressionLandmarks(base);
  const lipRad = r4(THREE.MathUtils.clamp(avgHalfW * 0.65, 0.022, 0.14));
  const pt = (
    v: THREE.Vector3,
    rScale = 1
  ): { position: [number, number, number]; radius: number } => ({
    position: [r4(v.x), r4(v.y), r4(v.z)],
    radius: r4(lipRad * rScale),
  });

  const cL = new THREE.Vector3().lerpVectors(uArch.sampleAt(1), lArch.sampleAt(1), 0.5);
  const cR = symmetryX
    ? new THREE.Vector3(-cL.x, cL.y, cL.z)
    : new THREE.Vector3().lerpVectors(uArch.sampleAt(-1), lArch.sampleAt(-1), 0.5);
  const uMid = uArch.sampleAt(0);
  if (symmetryX) uMid.x = 0;
  const lMid = lArch.sampleAt(0);
  if (symmetryX) lMid.x = 0;

  const uSideL = uArch.sampleAt(0.5);
  const uBackL = uArch.sampleAt(0.78);
  const lSideL = lArch.sampleAt(0.5);
  const lBackL = lArch.sampleAt(0.78);

  const uSideR = symmetryX ? new THREE.Vector3(-uSideL.x, uSideL.y, uSideL.z) : uArch.sampleAt(-0.5);
  const uBackR = symmetryX ? new THREE.Vector3(-uBackL.x, uBackL.y, uBackL.z) : uArch.sampleAt(-0.78);
  const lSideR = symmetryX ? new THREE.Vector3(-lSideL.x, lSideL.y, lSideL.z) : lArch.sampleAt(-0.5);
  const lBackR = symmetryX ? new THREE.Vector3(-lBackL.x, lBackL.y, lBackL.z) : lArch.sampleAt(-0.78);

  const mergedLandmarks = {
    ...existing,
    mouthCornerL: pt(cL),
    mouthCornerR: pt(cR),
    upperLipBackL: pt(uBackL, 0.9),
    upperLipBackR: pt(uBackR, 0.9),
    upperLipSideL: pt(uSideL, 0.92),
    upperLipSideR: pt(uSideR, 0.92),
    upperLipMid: pt(uMid),
    lowerLipBackL: pt(lBackL, 0.9),
    lowerLipBackR: pt(lBackR, 0.9),
    lowerLipSideL: pt(lSideL, 0.92),
    lowerLipSideR: pt(lSideR, 0.92),
    lowerLipMid: pt(lMid),
  };

  base.landmarks = snapLandmarksToHeadVertices(mergedLandmarks, verts);
  base.enabled = true;
  return base;
}

/**
 * Creates a crisp procedural iris + pupil + sclera equirectangular texture.
 * Centered at (u=0.5, v=0.5), which sits directly on +Z after rotateY(-PI/2) on SphereGeometry.
 */
function createProceduralEyeTexture(opts: {
  irisColor: string;
  irisSize?: number;
  showIris?: boolean;
  pupilColor?: string;
  pupilSize: number;
  showPupil?: boolean;
}): THREE.Texture {
  const showIris = opts.showIris !== false;
  const showPupil = opts.showPupil !== false;
  const irisScale = THREE.MathUtils.clamp(opts.irisSize ?? 1.0, 0.45, 1.65);
  const clampedPupil = THREE.MathUtils.clamp(opts.pupilSize, 0.15, 0.85);
  const pupilColorHex = opts.pupilColor ?? '#090A0F';

  if (typeof document === 'undefined') {
    // Headless Node test environment fallback (DataTexture)
    const size = 16;
    const data = new Uint8Array(size * size * 4);
    const iris = new THREE.Color(opts.irisColor);
    const pupil = new THREE.Color(pupilColorHex);
    const irisNormR = 0.16 * irisScale;
    const pupilNormR = irisNormR * clampedPupil;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const dist = Math.hypot(dx * 2, dy);
        const idx = (y * size + x) * 4;
        if (showPupil && dist < pupilNormR) {
          data[idx] = Math.round(pupil.r * 255);
          data[idx + 1] = Math.round(pupil.g * 255);
          data[idx + 2] = Math.round(pupil.b * 255);
          data[idx + 3] = 255;
        } else if (showIris && dist < irisNormR) {
          data[idx] = Math.round(iris.r * 255);
          data[idx + 1] = Math.round(iris.g * 255);
          data[idx + 2] = Math.round(iris.b * 255);
          data[idx + 3] = 255;
        } else {
          data[idx] = 247;
          data[idx + 1] = 245;
          data[idx + 2] = 240;
          data[idx + 3] = 255;
        }
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.Texture();
    return fallback;
  }

  // Sclera base with soft organic warmth
  ctx.fillStyle = '#F7F4EE';
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;
  const cy = height * 0.5;
  // Equirectangular aspect is 2:1 so radius in px on equator is equal in X and Y!
  const irisR = height * 0.245 * irisScale;
  const pupilR = irisR * clampedPupil;

  // Soft warm ambient shading around back of sclera
  const scleraGrad = ctx.createRadialGradient(cx, cy, irisR * 0.9, cx, cy, width * 0.45);
  scleraGrad.addColorStop(0, 'rgba(255, 253, 250, 0)');
  scleraGrad.addColorStop(0.65, 'rgba(232, 214, 206, 0.18)');
  scleraGrad.addColorStop(1, 'rgba(196, 152, 148, 0.42)');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, width, height);

  if (showIris) {
    // Dark limbal ring
    const baseColor = new THREE.Color(opts.irisColor);
    const darkLimbal = baseColor.clone().multiplyScalar(0.28);
    const brightMid = baseColor.clone().lerp(new THREE.Color('#FFFFFF'), 0.26);
    const innerRing = baseColor.clone().lerp(new THREE.Color('#FFE8B0'), 0.22);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, irisR * 1.06, 0, Math.PI * 2);
    ctx.fillStyle = `#${darkLimbal.getHexString()}`;
    ctx.fill();

    // Main iris radial gradient
    const irisGrad = ctx.createRadialGradient(cx, cy, Math.max(1, pupilR * 0.85), cx, cy, irisR);
    irisGrad.addColorStop(0, `#${innerRing.getHexString()}`);
    irisGrad.addColorStop(0.35, `#${brightMid.getHexString()}`);
    irisGrad.addColorStop(0.78, `#${baseColor.getHexString()}`);
    irisGrad.addColorStop(1, `#${darkLimbal.getHexString()}`);
    ctx.beginPath();
    ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
    ctx.fillStyle = irisGrad;
    ctx.fill();

    // Radial iris fibers for rich stylized depth
    ctx.clip();
    const fiberInner = showPupil ? pupilR * 0.95 : irisR * 0.12;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const alpha = 0.08 + (i % 3) * 0.045;
      ctx.strokeStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 0.85})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * fiberInner, cy + Math.sin(a) * fiberInner);
      ctx.lineTo(cx + Math.cos(a) * irisR * 0.98, cy + Math.sin(a) * irisR * 0.98);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (showPupil) {
    ctx.beginPath();
    ctx.arc(cx, cy, pupilR, 0, Math.PI * 2);
    ctx.fillStyle = pupilColorHex;
    ctx.fill();
  }

  if (showIris || showPupil) {
    // Crisp dual specular catchlights
    const specRefR = showIris ? irisR : Math.max(pupilR * 1.35, height * 0.14);
    ctx.beginPath();
    ctx.arc(cx - specRefR * 0.30, cy - specRefR * 0.28, specRefR * 0.17, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx + specRefR * 0.24, cy + specRefR * 0.26, specRefR * 0.075, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
/**
 * Builds an anatomical 3D fang geometry whose tip smoothly morphs from a dull, blunt rounded
 * dome (sharpness = 0) to a razor-sharp pointed fang (sharpness = 1).
 */
function buildFangGeometry(
  fangR: number,
  fangH: number,
  sharpness: number,
  isUpper: boolean
): THREE.BufferGeometry {
  const s = THREE.MathUtils.clamp(sharpness, 0, 1);
  const halfH = fangH * 0.5;
  // Where the shaft ends and the rounded tip dome begins (dull = larger rounded dome, sharp = needle tip)
  const capStartT = THREE.MathUtils.lerp(0.68, 0.96, s);
  const capStartR = fangR * THREE.MathUtils.lerp(0.62, 0.06, s);

  const pts: THREE.Vector2[] = [];
  // Closed root cap center
  pts.push(new THREE.Vector2(0, -halfH));

  // Tapered organic tooth shaft from root (t=0) to capStartT
  const shaftSteps = 6;
  for (let i = 0; i <= shaftSteps; i++) {
    const f = i / shaftSteps;
    const t = f * capStartT;
    const y = -halfH + t * fangH;
    // Slight organic convex curve along the fang shaft
    const r = THREE.MathUtils.lerp(fangR, capStartR, Math.pow(f, 0.88));
    pts.push(new THREE.Vector2(Math.max(1e-5, r), y));
  }

  // Smooth rounded tip dome (hemisphere-like when dull, crisp cone apex when sharp)
  const capSteps = 5;
  const capHeight = (1 - capStartT) * fangH;
  for (let i = 1; i <= capSteps; i++) {
    const theta = (i / capSteps) * (Math.PI * 0.5);
    const r = i === capSteps ? 0 : Math.max(1e-5, Math.cos(theta) * capStartR);
    const y = -halfH + capStartT * fangH + Math.sin(theta) * capHeight;
    pts.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(pts, 12);
  if (isUpper) {
    geo.rotateX(Math.PI);
  }
  geo.scale(0.95, 1, 0.72);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a stylized curved horseshoe dental arch (gums + teeth) supporting Rounded, Buck, Fangs,
 * Canine, Strips, Strips+Canine, and None styles so imported GLBs get the full Character Maker teeth suite.
 */
function buildStylizedTeethArchGroup(
  isUpper: boolean,
  scale: [number, number, number],
  toothMat: THREE.Material,
  gumMat: THREE.Material,
  style: ProceduralTeethStyle = 'rounded',
  buckOpts?: { size: number; topWidth: number; bottomWidth: number; tipFlatness?: number },
  gapScale = 1.0,
  fangOpts?: { sharpness?: number; size?: number }
): THREE.Group {
  const group = new THREE.Group();
  group.name = isUpper ? 'Procedural_Upper_Teeth' : 'Procedural_Lower_Teeth';
  group.userData._isProceduralFaceMesh = true;

  if (style === 'none') {
    return group;
  }

  const gScale = THREE.MathUtils.clamp(gapScale ?? 1.0, 0, 2.5);
  const [sx, sy, sz] = scale;
  const archW = sx * (isUpper ? 0.84 : 0.76);
  const archD = sz * (isUpper ? 0.68 : 0.62);
  const toothCount = 6;
  const toothH = sy * (isUpper ? 0.30 : 0.26);
  const toothW = (archW * 1.45) / toothCount;
  const toothThick = Math.max(0.004, sz * 0.14);
  const ySign = isUpper ? 1 : -1;

  // Curved gum strip behind tooth roots
  const gumPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = (i / 12) * Math.PI - Math.PI * 0.5; // -PI/2 .. +PI/2
    const x = Math.sin(t) * (archW * 0.52);
    const z = Math.cos(t) * (archD * 0.55) - archD * 0.12;
    gumPts.push(new THREE.Vector3(x, ySign * toothH * 0.65, z));
  }
  const gumCurve = new THREE.CatmullRomCurve3(gumPts);
  const gumGeo = new THREE.TubeGeometry(gumCurve, 18, Math.max(0.003, sy * 0.13), 8, false);
  const gumMesh = new THREE.Mesh(gumGeo, gumMat);
  gumMesh.name = isUpper ? 'UpperGumArch' : 'LowerGumArch';
  gumMesh.userData._isProceduralFaceMesh = true;
  group.add(gumMesh);

  if (style === 'strips' || style === 'stripsAndCanine') {
    // Smooth continuous cartoon tooth strip along the front horseshoe arc
    const stripPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * Math.PI * 0.86 - Math.PI * 0.43;
      const x = Math.sin(t) * (archW * 0.5);
      const z = Math.cos(t) * (archD * 0.54) - archD * 0.1;
      stripPts.push(new THREE.Vector3(x, ySign * (toothH * 0.12), z));
    }
    const stripCurve = new THREE.CatmullRomCurve3(stripPts);
    const stripGeo = new THREE.TubeGeometry(
      stripCurve,
      18,
      Math.max(0.0035, Math.min(toothH, toothThick) * 0.45),
      8,
      false
    );
    const stripMesh = new THREE.Mesh(stripGeo, toothMat);
    stripMesh.scale.set(1, 1.15, 0.72);
    stripMesh.userData._isProceduralFaceMesh = true;
    group.add(stripMesh);
  } else if (style === 'buck') {
    // Prominent tapered Character Maker buck incisors at front center + small side molars
    const bSize = THREE.MathUtils.clamp(buckOpts?.size ?? 1.15, 0.45, 2.0);
    const bTopW = THREE.MathUtils.clamp(buckOpts?.topWidth ?? 0.9, 0.35, 1.6);
    const bBotW = THREE.MathUtils.clamp(buckOpts?.bottomWidth ?? 1.08, 0.35, 1.6);
    const flat = THREE.MathUtils.clamp(buckOpts?.tipFlatness ?? 0, 0, 1);

    const bLen = Math.max(0.005, sy * 0.38 * bSize);
    const topHalf = archW * 0.135 * bTopW;
    const botHalf = archW * 0.135 * bBotW;
    const centerGap = archW * 0.038 * gScale;
    const frontZ = archD * 0.44;
    const rootY = ySign * (toothH * 0.52);

    ([-1, 1] as const).forEach((side) => {
      const cx = side * (centerGap + Math.max(topHalf, botHalf) * 0.94);
      const shape = new THREE.Shape();
      const tipY = isUpper ? -bLen : bLen;
      if (flat >= 0.99) {
        shape.moveTo(-topHalf, 0);
        shape.lineTo(topHalf, 0);
        shape.lineTo(botHalf, tipY);
        shape.lineTo(-botHalf, tipY);
      } else {
        const cornerY = tipY * THREE.MathUtils.lerp(0.85, 0.985, flat);
        shape.moveTo(-topHalf, 0);
        shape.lineTo(topHalf, 0);
        shape.lineTo(botHalf, cornerY);
        shape.quadraticCurveTo(botHalf * 0.55, tipY, 0, tipY);
        shape.quadraticCurveTo(-botHalf * 0.55, tipY, -botHalf, cornerY);
      }
      shape.closePath();

      const baseBevel = Math.min(topHalf * 0.25, toothThick * 0.22);
      const flatBevelScale = THREE.MathUtils.lerp(1, 0.28, flat);
      const bevelSz = baseBevel * flatBevelScale;
      const bGeo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.0025, toothThick * 0.68),
        bevelEnabled: true,
        bevelThickness: bevelSz,
        bevelSize: bevelSz * 0.85,
        bevelSegments: flat >= 0.85 ? 1 : 2,
      });
      bGeo.translate(0, 0, -toothThick * 0.34);
      const buckMesh = new THREE.Mesh(bGeo, toothMat);
      buckMesh.position.set(cx, rootY, frontZ);
      buckMesh.rotation.y = side * 0.1;
      buckMesh.userData._isProceduralFaceMesh = true;
      group.add(buckMesh);
    });

    // Subtle smaller flanking side teeth so gum corners don't look bare on wide snouts
    const sideGeo = new THREE.SphereGeometry(0.5, 8, 6);
    sideGeo.scale(1.0, 1.0, 0.7);
    for (const frac of [0.1, 0.9]) {
      const angle = (frac - 0.5) * Math.PI * 0.88;
      const x = Math.sin(angle) * (archW * 0.5);
      const z = Math.cos(angle) * (archD * 0.54) - archD * 0.1;
      const sideTooth = new THREE.Mesh(sideGeo, toothMat);
      sideTooth.position.set(x, ySign * (toothH * 0.16), z);
      sideTooth.rotation.y = angle;
      sideTooth.scale.set(toothW * 0.72, toothH * 0.72, toothThick * 0.85);
      sideTooth.userData._isProceduralFaceMesh = true;
      group.add(sideTooth);
    }
  } else if (style === 'fangs') {
    // Dedicated prominent Fangs layout: 4 subtle shorter front incisors nestled cleanly between 2 bold fangs
    const incisorGeo = new THREE.SphereGeometry(0.5, 10, 8);
    incisorGeo.scale(1.0, 1.0, 0.72);
    const incisorCount = 4;
    const angleSpan = Math.PI * THREE.MathUtils.clamp(0.46 + gScale * 0.06, 0.4, 0.62);
    const toothWidthFactor = THREE.MathUtils.clamp(1.08 - gScale * 0.2, 0.42, 1.24);
    for (let i = 0; i < incisorCount; i++) {
      const frac = (i + 0.5) / incisorCount;
      const angle = (frac - 0.5) * angleSpan;
      const x = Math.sin(angle) * (archW * 0.49);
      const z = Math.cos(angle) * (archD * 0.54) - archD * 0.1;
      const tooth = new THREE.Mesh(incisorGeo, toothMat);
      tooth.position.set(x, ySign * (toothH * 0.22), z);
      tooth.rotation.y = angle;
      tooth.scale.set(toothW * 0.78 * toothWidthFactor, toothH * 0.72, toothThick * 0.88);
      tooth.userData._isProceduralFaceMesh = true;
      group.add(tooth);
    }
  } else {
    // 'rounded' or 'canine': stylized rounded teeth along the front horseshoe arc
    const baseToothGeo = new THREE.SphereGeometry(0.5, 10, 8);
    baseToothGeo.scale(1.0, 1.0, 0.72);
    const angleSpan = Math.PI * THREE.MathUtils.clamp(0.76 + gScale * 0.12, 0.72, 1.06);
    const toothWidthFactor = THREE.MathUtils.clamp(1.18 - gScale * 0.22, 0.42, 1.32);
    for (let i = 0; i < toothCount; i++) {
      const frac = (i + 0.5) / toothCount;
      const sideSign = frac < 0.5 ? -1 : 1;
      const angle = (frac - 0.5) * angleSpan + sideSign * Math.max(0, gScale - 1) * 0.045;
      const isCenter = Math.abs(frac - 0.5) < 0.22;
      const x = Math.sin(angle) * (archW * 0.5);
      const z = Math.cos(angle) * (archD * 0.54) - archD * 0.1;
      const hScale = isCenter ? toothH * 1.12 : toothH * 0.92;
      const wScale = (isCenter ? toothW * 0.96 : toothW * 0.84) * toothWidthFactor;

      const tooth = new THREE.Mesh(baseToothGeo, toothMat);
      tooth.position.set(x, ySign * (toothH * 0.12), z);
      tooth.rotation.y = angle;
      tooth.scale.set(wScale, hScale, toothThick);
      tooth.userData._isProceduralFaceMesh = true;
      group.add(tooth);
    }
  }

  // Corner canine fangs for 'fangs', 'canine', and 'stripsAndCanine' with dullness/sharpness + length
  if (style === 'fangs' || style === 'canine' || style === 'stripsAndCanine') {
    const fSharpness = THREE.MathUtils.clamp(fangOpts?.sharpness ?? 0.7, 0, 1);
    const fSize = THREE.MathUtils.clamp(fangOpts?.size ?? 1.0, 0.5, 2.0);
    const baseHeightMult = style === 'fangs' ? 0.54 : 0.42;
    const baseRadiusMult = style === 'fangs' ? 0.102 : 0.085;
    const fangH = Math.max(0.006, sy * baseHeightMult * fSize);
    const fangR = Math.max(0.003, archW * baseRadiusMult * Math.sqrt(fSize));
    const fangGeo = buildFangGeometry(fangR, fangH, fSharpness, isUpper);

    // Anchor fang roots inside the gum line so longer fangs extend cleanly out into the bite
    const fangCenterY = isUpper
      ? toothH * 0.52 - fangH * 0.48
      : -toothH * 0.52 + fangH * 0.48;
    const fangAngle = style === 'fangs' ? 0.5 : 0.56;

    for (const side of [-1, 1] as const) {
      const angle = side * fangAngle;
      const x = Math.sin(angle) * (archW * 0.49);
      const z = Math.cos(angle) * (archD * 0.54) - archD * 0.08;
      const fang = new THREE.Mesh(fangGeo, toothMat);
      fang.name = `${isUpper ? 'Upper' : 'Lower'}Fang_${side < 0 ? 'R' : 'L'}`;
      fang.position.set(x, fangCenterY, z);
      fang.rotation.y = angle;
      fang.userData._isProceduralFaceMesh = true;
      fang.userData._isProceduralFang = true;
      group.add(fang);
    }
  }

  return group;
}

/**
 * Builds a subdivided 3D tongue geometry supporting 'curved' (plump, rounded human/horse-like default),
 * 'pointed' (tapered tip), and 'forked' (twin-prong split tip), with independent vertical tip
 * thickness and horizontal width controls, plus stored rest positions & (u, v) coordinates for
 * zero-allocation procedural vertex-wave animation.
 */
function buildProceduralTongue(
  scale: [number, number, number],
  tongueMat: THREE.Material,
  opts?: {
    style?: ProceduralTongueStyle;
    tipThickness?: number;
    width?: number;
  }
): TongueMeshHandle {
  const [sx, sy, sz] = scale;
  const style: ProceduralTongueStyle = opts?.style ?? 'curved';
  const tipThickness = THREE.MathUtils.clamp(opts?.tipThickness ?? 1.0, 0.35, 2.2);
  const widthScale = THREE.MathUtils.clamp(opts?.width ?? 1.0, 0.45, 1.8);

  const lengthSpan = Math.max(0.02, sz * 0.76);
  const widthSpan = Math.max(0.015, sx * 0.68 * widthScale);
  const heightSpan = Math.max(0.008, sy * 0.30);

  const posList: number[] = [];
  const uvList: number[] = [];
  const uList: number[] = [];
  const vList: number[] = [];
  const indices: number[] = [];

  const appendClosedLoftPatch = (
    segU: number,
    segV: number,
    sampleVertex: (uNorm: number, vNorm: number, isTop: boolean) => {
      x: number;
      y: number;
      z: number;
      uGlobal: number;
      vGlobal: number;
    }
  ) => {
    const rings = segU + 1;
    const cols = segV + 1;
    for (let side = 0; side < 2; side++) {
      const isTop = side === 0;
      const baseOffset = posList.length / 3;
      for (let iu = 0; iu < rings; iu++) {
        const uNorm = iu / segU;
        for (let iv = 0; iv < cols; iv++) {
          const vNorm = iv / segV;
          const pt = sampleVertex(uNorm, vNorm, isTop);
          posList.push(pt.x, pt.y, pt.z);
          uvList.push(vNorm, pt.uGlobal);
          uList.push(pt.uGlobal);
          vList.push(pt.vGlobal);
        }
      }
      for (let iu = 0; iu < segU; iu++) {
        for (let iv = 0; iv < segV; iv++) {
          const a = baseOffset + iu * cols + iv;
          const b = a + 1;
          const c = a + cols;
          const d = c + 1;
          if (isTop) {
            indices.push(a, c, b, b, c, d);
          } else {
            indices.push(a, b, c, b, d, c);
          }
        }
      }
    }
  };

  if (style === 'forked') {
    // 1. Main fleshy tongue base body (u = 0.0 -> 0.65)
    appendClosedLoftPatch(10, 10, (uNorm, vNorm, isTop) => {
      const u = uNorm * 0.65;
      const v = vNorm * 2 - 1;
      const rootRamp = u < 0.18 ? 0.78 + 0.22 * Math.sin((u / 0.18) * Math.PI * 0.5) : 1.0;
      const bodyTaper = u > 0.4 ? THREE.MathUtils.lerp(1.0, 0.74, (u - 0.4) / 0.25) : 1.0;
      const widthEnv = rootRamp * bodyTaper;

      const archY = Math.sin(u * Math.PI * 0.9) * heightSpan * 0.34;
      const frontCleftSeal = uNorm > 0.85 ? Math.sqrt(Math.max(0, 1 - ((uNorm - 0.85) / 0.15) ** 2)) : 1.0;
      const thickEnv = THREE.MathUtils.lerp(0.86, 0.72, uNorm) * frontCleftSeal;
      const tipWeight = smoothstep(0.28, 0.92, u);
      const tipThickMult = THREE.MathUtils.lerp(1.0, tipThickness, tipWeight);

      const x = v * (widthSpan * 0.5) * widthEnv;
      const dome = Math.sqrt(Math.max(0, 1 - v * v));
      const groove = isTop ? -Math.exp(-v * v * 12) * heightSpan * 0.14 * Math.sin(u * Math.PI) : 0;
      const y = archY + (isTop ? 1 : -0.6) * dome * heightSpan * 0.58 * thickEnv * tipThickMult + groove;
      const z = (u - 0.52) * lengthSpan;
      return { x, y, z, uGlobal: u, vGlobal: v };
    });

    // 2. Twin tapered curved prongs (left & right, u = 0.54 -> 1.0) with clean open V-cleft
    for (const sideSign of [-1, 1] as const) {
      appendClosedLoftPatch(10, 8, (p, vNorm, isTop) => {
        const u = 0.54 + p * 0.46;
        const vLocal = vNorm * 2 - 1;
        // Spread each prong smoothly outward from inside the body crotch so there's zero seam gap
        const prongCenterX =
          sideSign * (widthSpan * 0.17 + Math.pow(p, 1.18) * widthSpan * 0.31);
        const prongHalfW =
          widthSpan * 0.21 * Math.pow(Math.max(0.001, 1 - p), 0.88);
        const x = prongCenterX + vLocal * prongHalfW;

        const archY =
          Math.sin(u * Math.PI * 0.9) * heightSpan * 0.34 -
          Math.pow(p, 1.8) * heightSpan * 0.08;
        const tipCap = p > 0.86 ? Math.sqrt(Math.max(0, 1 - ((p - 0.86) / 0.14) ** 2)) : 1.0;
        const thickEnv = THREE.MathUtils.lerp(0.72, 0.26, p) * tipCap;
        const tipWeight = smoothstep(0.28, 0.92, u);
        const tipThickMult = THREE.MathUtils.lerp(1.0, tipThickness, tipWeight);

        const dome = Math.sqrt(Math.max(0, 1 - vLocal * vLocal));
        const y = archY + (isTop ? 1 : -0.58) * dome * heightSpan * 0.56 * thickEnv * tipThickMult;
        const z = (u - 0.52) * lengthSpan;
        const vGlobal = THREE.MathUtils.clamp(x / Math.max(1e-4, widthSpan * 0.5), -1, 1);
        return { x, y, z, uGlobal: u, vGlobal };
      });
    }
  } else {
    // 'curved' (fat, rounded human/horse-like default) or 'pointed' (tapered tip)
    appendClosedLoftPatch(18, 12, (u, vNorm, isTop) => {
      const v = vNorm * 2 - 1;
      let widthEnv: number;
      let thickEnv: number;
      let archY: number;
      let groove: number;

      if (style === 'pointed') {
        if (u < 0.22) {
          widthEnv = 0.72 + 0.24 * Math.sin((u / 0.22) * Math.PI * 0.5);
        } else {
          const t = (u - 0.22) / 0.78;
          widthEnv = 0.96 * Math.pow(Math.max(0, 1 - t), 1.38);
        }
        if (u <= 0.86) {
          thickEnv = THREE.MathUtils.lerp(0.88, 0.26, Math.pow(u / 0.86, 1.12));
        } else {
          const t = (u - 0.86) / 0.14;
          thickEnv = 0.26 * Math.sqrt(Math.max(0, 1 - t * t));
        }
        archY = Math.sin(u * Math.PI) * heightSpan * 0.36;
        groove = isTop ? -Math.exp(-v * v * 14) * heightSpan * 0.13 * Math.sin(u * Math.PI) : 0;
      } else {
        // 'curved': broad fleshy body that stays full up to u=0.72 and rounds off in a lush U-curve
        if (u < 0.18) {
          widthEnv = 0.78 + 0.22 * Math.sin((u / 0.18) * Math.PI * 0.5);
        } else if (u <= 0.72) {
          widthEnv = 1.0 - 0.03 * Math.sin(((u - 0.18) / 0.54) * Math.PI);
        } else {
          const t = (u - 0.72) / 0.28;
          widthEnv = Math.sqrt(Math.max(0.0004, 1 - t * t));
        }
        // Stay thick & plump vertically all the way into the rounded front nose before smoothly closing
        if (u <= 0.80) {
          thickEnv = THREE.MathUtils.lerp(0.92, 0.86, u / 0.80);
        } else {
          const t = (u - 0.80) / 0.20;
          thickEnv = 0.86 * Math.sqrt(Math.max(0, 1 - t * t));
        }
        archY =
          Math.sin(u * Math.PI * 0.86) * heightSpan * 0.30 -
          Math.pow(Math.max(0, u - 0.62) / 0.38, 2) * heightSpan * 0.10;
        groove = isTop
          ? -Math.exp(-v * v * 10) * heightSpan * 0.14 * Math.sin(u * Math.PI * 0.92)
          : 0;
      }

      const tipWeight = smoothstep(0.28, 0.92, u);
      const tipThickMult = THREE.MathUtils.lerp(1.0, tipThickness, tipWeight);

      const x = v * (widthSpan * 0.5) * widthEnv;
      const dome = Math.sqrt(Math.max(0, 1 - v * v));
      const y = archY + (isTop ? 1 : -0.62) * dome * heightSpan * 0.58 * thickEnv * tipThickMult + groove;
      const z = (u - 0.52) * lengthSpan;
      return { x, y, z, uGlobal: u, vGlobal: v };
    });
  }

  const positions = new Float32Array(posList);
  const uvs = new Float32Array(uvList);
  const uCoords = new Float32Array(uList);
  const vCoords = new Float32Array(vList);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, tongueMat);
  mesh.name = 'Procedural_Tongue';
  mesh.userData._isProceduralFaceMesh = true;

  return {
    mesh,
    geometry,
    restPositions: new Float32Array(positions),
    uCoords,
    vCoords,
    lengthSpan,
    widthSpan,
    heightSpan,
    lastSig: '',
  };
}

function createEmptySmoothMorphWeights(): Record<ProcMorphName, number> {
  const out = {} as Record<ProcMorphName, number>;
  for (let i = 0; i < PROC_MORPH_NAMES.length; i++) {
    out[PROC_MORPH_NAMES[i]] = 0;
  }
  return out;
}

function disposeGroupTree(group: THREE.Object3D | null) {
  if (!group) return;
  group.parent?.remove(group);
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const m = obj as THREE.Mesh;
    const l = obj as THREE.Line;
    if (m.isMesh || l.isLine) {
      if (m.geometry) geos.add(m.geometry);
      if (Array.isArray(m.material)) m.material.forEach((mm) => mats.add(mm));
      else if (m.material) mats.add(m.material);
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

export class ProceduralFaceRigController {
  private readonly modelRoot: THREE.Object3D;
  private readonly charRoot: THREE.Object3D;
  private headBone: THREE.Bone | null = null;
  private anchorRoot: THREE.Group | null = null;
  private upperJawBone: THREE.Bone | null = null;
  private lowerJawBone: THREE.Bone | null = null;
  private upperJawRestQuat = new THREE.Quaternion();
  private lowerJawRestQuat = new THREE.Quaternion();
  private lowerJawRestPos = new THREE.Vector3();
  private anchorLocalQuat = new THREE.Quaternion();
  private anchorLocalScale = 1;

  private eyesGroup: THREE.Group | null = null;
  private eyeAssemblies: EyeAssemblyHandle[] = [];
  private eyeTexture: THREE.Texture | null = null;
  private eyeMaterial: THREE.MeshStandardMaterial | null = null;
  private eyelidMaterial: THREE.MeshStandardMaterial | null = null;
  private socketFillMaterial: THREE.MeshStandardMaterial | null = null;

  private mouthCavityGroup: THREE.Group | null = null;
  private upperTeethGroup: THREE.Group | null = null;
  private lowerTeethGroup: THREE.Group | null = null;
  private upperTeethRestPos = new THREE.Vector3();
  private upperTeethRestScale = new THREE.Vector3(1, 1, 1);
  private upperTeethRestQuat = new THREE.Quaternion();
  private lowerTeethRestPos = new THREE.Vector3();
  private lowerTeethRestScale = new THREE.Vector3(1, 1, 1);
  private lowerTeethRestQuat = new THREE.Quaternion();
  private tongueHandle: TongueMeshHandle | null = null;
  private tongueRestScale = new THREE.Vector3(1, 1, 1);
  private mouthMaterials: THREE.Material[] = [];
  private builtMouthScales: {
    cavity: [number, number, number];
    upperTeeth: [number, number, number];
    lowerTeeth: [number, number, number];
    tongue: [number, number, number];
  } | null = null;

  private gizmosGroup: THREE.Group | null = null;
  private gizmos = new Map<FaceAnchorId, AnchorGizmoHandle>();
  private guideCurveLines: {
    browL: THREE.Line;
    browR: THREE.Line;
    mouthUpper: THREE.Line;
    mouthLower: THREE.Line;
    mouthUpperRibbon: THREE.Mesh;
    mouthLowerRibbon: THREE.Mesh;
  } | null = null;
  private guidesVisible = false;
  private selectedGizmoId: FaceAnchorId | null = null;
  private selectedGizmoIds = new Set<FaceAnchorId>();
  private multiSelectPivot: THREE.Group | null = null;
  private headSurfaceVerts: THREE.Vector3[] = [];
  private headSurfaceTris: Int32Array | null = null;
  private headWidthEstimate = 0.24;
  private headSurfaceReady = false;

  private modifiedMeshes = new Set<THREE.SkinnedMesh>();
  private expressionMorphBindings: BakedExpressionMorphBinding[] = [];
  private pinDeformBindings: PinDeformMeshBinding[] = [];
  private smoothMorphWeights: Record<ProcMorphName, number> = createEmptySmoothMorphWeights();
  private smoothPinOffsets: Record<FaceExpressionLandmarkId, [number, number, number]> =
    createEmptyPinOffsets();
  private lastAppliedPinSig = '';
  private pinSculptGroup: FacePinSculptGroup | null = null;
  private pinSculptPreviewLayer: 'viseme' | 'face' | null = null;
  private pinSculptPreviewOffsets: FacePinOffsets | null = null;
  private pinSculptDraggingId: FaceExpressionLandmarkId | null = null;
  private lastOtherLayerPinOffsets: FacePinOffsets = {};
  private lastPosedPinPositions: Partial<Record<FaceExpressionLandmarkId, [number, number, number]>> = {};
  private settings: ProceduralFaceRigSettings | null = null;
  private boneMap: Partial<Record<RigBoneRole, string>> | undefined;
  private lastFullBakeSig = '';
  private lastEyeSig = '';
  private lastMouthSig = '';
  private stats: ProceduralFaceRigStats = {
    headBoneName: null,
    upperJawBoneInjected: false,
    lowerJawBoneInjected: false,
    upperJawVertexCount: 0,
    lowerJawVertexCount: 0,
    totalHeadVertexCount: 0,
    skinnedMeshCount: 0,
    eyesSpawned: false,
    mouthInternalsSpawned: false,
    bakedMorphCount: 0,
    expressionVertexCount: 0,
  };

  // Runtime smooth animation states
  private elapsed = 0;
  private nextBlinkAt = 2.6;
  private blinkTimer = -1;
  private lastBlinkNonce = 0;
  private smoothLowerJawRad = 0;
  private smoothUpperJawRad = 0;
  private smoothJawCloseLift = 0;
  private smoothJawForward = 0;
  private smoothEyeYaw = 0;
  private smoothEyePitch = 0;
  private smoothUpperLidRad = -0.92;
  private smoothLowerLidRad = 0.72;
  private smoothEyelidAngleRad = 0;
  private smoothTongueTip = 0;
  private smoothTongueLift = 0;
  private smoothTongueOut = 0;
  private smoothTongueFlatten = 0;
  private smoothTongueWidth = 0;
  private smoothTongueRootWidth = 0;
  private smoothTongueTipWidth = 0;
  private smoothTongueSize = 0;
  private smoothSpeechEnergy = 0;
  private smoothUpperTeethSlide = 0;
  private smoothUpperTeethDepth = 0;
  private smoothUpperTeethHeight = 0;
  private smoothUpperTeethWidth = 0;
  private smoothUpperTeethSize = 0;
  private smoothUpperTeethPitch = 0;
  private smoothLowerTeethSlide = 0;
  private smoothLowerTeethDepth = 0;
  private smoothLowerTeethHeight = 0;
  private smoothLowerTeethWidth = 0;
  private smoothLowerTeethSize = 0;
  private smoothLowerTeethPitch = 0;

  private cameraWorldPos = new THREE.Vector3(0, 1.5, 2.2);
  private hasCameraWorldPos = false;
  private explicitGazeTargetWorld: THREE.Vector3 | null = null;
  private testPose: FaceRigTestPose | null = null;
  private meshRebuildVersion = 0;

  constructor(modelRoot: THREE.Object3D, charRoot: THREE.Object3D) {
    this.modelRoot = modelRoot;
    this.charRoot = charRoot;
  }

  public getMeshRebuildVersion(): number {
    return this.meshRebuildVersion;
  }

  public willRebuildMeshes(
    next: ProceduralFaceRigSettings | undefined,
    boneMap?: Partial<Record<RigBoneRole, string>>
  ): boolean {
    if (!next || !next.enabled) {
      return this.modifiedMeshes.size > 0;
    }
    const headBone = findHeadBoneNode(this.modelRoot, boneMap);
    if (!headBone) {
      return this.modifiedMeshes.size > 0;
    }
    const wasActive = Boolean(this.settings?.enabled && this.headBone === headBone);
    if (!wasActive || !this.anchorRoot || !this.upperJawBone || !this.lowerJawBone) {
      return true;
    }
    const sigs = this.computeBakeSignatures(next, headBone, boneMap);
    return sigs.fullBakeSig !== this.lastFullBakeSig;
  }

  public isEnabled(): boolean {
    return Boolean(this.settings?.enabled && this.headBone);
  }

  public getSettings(): ProceduralFaceRigSettings | null {
    return this.settings;
  }

  public getStats(): ProceduralFaceRigStats {
    return { ...this.stats };
  }

  public getHeadBone(): THREE.Bone | null {
    return this.headBone;
  }

  public getUpperJawBone(): THREE.Bone | null {
    return this.upperJawBone;
  }

  public getLowerJawBone(): THREE.Bone | null {
    return this.lowerJawBone;
  }

  public setCameraWorldPosition(pos: THREE.Vector3) {
    this.cameraWorldPos.copy(pos);
    this.hasCameraWorldPos = true;
  }

  public setGazeTargetWorld(pos: THREE.Vector3 | null) {
    if (!pos) {
      this.explicitGazeTargetWorld = null;
    } else {
      if (!this.explicitGazeTargetWorld) this.explicitGazeTargetWorld = new THREE.Vector3();
      this.explicitGazeTargetWorld.copy(pos);
    }
  }

  public setTestPose(pose: FaceRigTestPose | null) {
    this.testPose = pose ? { ...pose } : null;
    if (pose?.blinkNonce && pose.blinkNonce !== this.lastBlinkNonce) {
      this.lastBlinkNonce = pose.blinkNonce;
      this.blinkTimer = 0;
    }
  }

  public triggerBlink() {
    this.blinkTimer = 0;
  }

  private computeBakeSignatures(
    cfg: ProceduralFaceRigSettings,
    headBone: THREE.Bone,
    boneMap?: Partial<Record<RigBoneRole, string>>
  ): { fullBakeSig: string; eyeSig: string; mouthSig: string } {
    const lm = ensureExpressionLandmarks(cfg);
    const fullBakeSig = JSON.stringify([
      headBone.uuid,
      boneMap?.head ?? '',
      Boolean(cfg.enableJawSkinning),
      cfg.enableExpressionMorphs !== false,
      cfg.mouthCloseReach ?? 1.45,
      cfg.mouthCloseBalance ?? 0.15,
      cfg.eyeL,
      cfg.eyeR,
      cfg.upperJawPivot,
      cfg.lowerJawPivot,
      cfg.mouthCavity,
      lm,
    ]);
    const eyeSig = JSON.stringify([
      Boolean(cfg.showEyes),
      cfg.showEyeballs !== false,
      cfg.showIris !== false,
      cfg.irisColor,
      cfg.irisSize ?? 1.0,
      cfg.showPupil !== false,
      cfg.pupilColor ?? '#090A0F',
      cfg.pupilSize,
      cfg.showUpperLid !== false,
      cfg.showLowerLid !== false,
      cfg.upperLidRest ?? 1.0,
      cfg.lowerLidRest ?? 1.0,
      cfg.eyelidColor,
      cfg.showEyeSocketFill !== false,
      cfg.eyeSocketSize ?? 1.32,
      cfg.eyeSocketClampToSkin !== false,
      cfg.eyeSocketFillL ?? null,
      cfg.eyeSocketFillR ?? null,
      cfg.eyeL,
      cfg.eyeR,
    ]);
    const mouthParts = ensureMouthPartAnchors(cfg);
    const mouthSig = JSON.stringify([
      Boolean(cfg.showMouthInternals),
      cfg.showMouthCavity !== false,
      cfg.upperTeethStyle ?? 'rounded',
      cfg.lowerTeethStyle ?? 'rounded',
      cfg.upperTeethGap ?? 1.0,
      cfg.lowerTeethGap ?? 1.0,
      cfg.buckTeethSize ?? 1.15,
      cfg.buckTeethTopWidth ?? 0.9,
      cfg.buckTeethBottomWidth ?? 1.08,
      cfg.buckTeethFlatness ?? 0,
      cfg.fangSharpness ?? 0.7,
      cfg.fangSize ?? 1.0,
      cfg.lowerBuckTeethSize ?? null,
      cfg.lowerBuckTeethTopWidth ?? null,
      cfg.lowerBuckTeethBottomWidth ?? null,
      cfg.lowerBuckTeethFlatness ?? null,
      cfg.lowerFangSharpness ?? null,
      cfg.lowerFangSize ?? null,
      cfg.toothColor ?? '#F7F3E9',
      cfg.tongueStyle ?? 'curved',
      cfg.tongueTipThickness ?? 1.0,
      cfg.tongueWidth ?? 1.0,
      cfg.tongueColor ?? '#D86776',
      cfg.mouthCavity,
      cfg.upperJawPivot.position,
      cfg.lowerJawPivot.position,
      mouthParts.upperTeeth,
      mouthParts.lowerTeeth,
      mouthParts.tongue,
    ]);
    return { fullBakeSig, eyeSig, mouthSig };
  }

  private disposeEyes() {
    disposeGroupTree(this.eyesGroup);
    this.eyesGroup = null;
    this.eyeAssemblies = [];
    this.eyeTexture?.dispose();
    this.eyeTexture = null;
    this.eyeMaterial?.dispose();
    this.eyeMaterial = null;
    this.eyelidMaterial?.dispose();
    this.eyelidMaterial = null;
    this.socketFillMaterial?.dispose();
    this.socketFillMaterial = null;
    this.stats.eyesSpawned = false;
  }

  private disposeMouthInternals() {
    disposeGroupTree(this.upperTeethGroup);
    disposeGroupTree(this.lowerTeethGroup);
    if (this.tongueHandle) {
      this.tongueHandle.mesh.parent?.remove(this.tongueHandle.mesh);
      this.tongueHandle.geometry.dispose();
      this.tongueHandle = null;
    }
    disposeGroupTree(this.mouthCavityGroup);
    this.mouthMaterials.forEach((m) => m.dispose());
    this.mouthMaterials = [];
    this.mouthCavityGroup = null;
    this.upperTeethGroup = null;
    this.lowerTeethGroup = null;
    this.upperTeethRestPos.set(0, 0, 0);
    this.upperTeethRestScale.set(1, 1, 1);
    this.upperTeethRestQuat.identity();
    this.lowerTeethRestPos.set(0, 0, 0);
    this.lowerTeethRestScale.set(1, 1, 1);
    this.lowerTeethRestQuat.identity();
    this.tongueRestScale.set(1, 1, 1);
    this.builtMouthScales = null;
    this.stats.mouthInternalsSpawned = false;
  }

  /**
   * Rebuilds/updates procedural bones, vertex skinning, eyes, eyelids, mouth cavity,
   * teeth, tongue, and interactive Face Setup gizmos cleanly at rest pose.
   */
  public applySettings(
    next: ProceduralFaceRigSettings | undefined,
    boneMap?: Partial<Record<RigBoneRole, string>>
  ) {
    this.boneMap = boneMap;
    if (!next || !next.enabled) {
      this.teardown();
      this.settings = next ? cloneProceduralFaceRigSettings(next) ?? null : null;
      return;
    }

    const headBone = findHeadBoneNode(this.modelRoot, boneMap);
    if (!headBone) {
      this.teardown();
      this.settings = cloneProceduralFaceRigSettings(next) ?? null;
      return;
    }

    const prevGuides = this.guidesVisible;
    const prevSelected = this.selectedGizmoId;
    const prevSelectedIds = Array.from(this.selectedGizmoIds);
    const wasActive = Boolean(this.settings?.enabled && this.headBone === headBone);
    const sigs = this.computeBakeSignatures(next, headBone, boneMap);

    // Fast path: when jaw skinning & baked expression morph geometry didn't change,
    // update eyes / mouth internals / runtime parameters without tearing down SkinnedMeshes.
    if (
      wasActive &&
      sigs.fullBakeSig === this.lastFullBakeSig &&
      this.anchorRoot &&
      this.upperJawBone &&
      this.lowerJawBone
    ) {
      this.settings = cloneProceduralFaceRigSettings(next) ?? null;
      if (!this.settings) return;
      this.settings.landmarks = ensureExpressionLandmarks(this.settings);
      if (sigs.eyeSig !== this.lastEyeSig) {
        this.disposeEyes();
        if (this.settings.showEyes) {
          this.buildProceduralEyes(this.anchorRoot, this.settings);
        }
        this.lastEyeSig = sigs.eyeSig;
      }
      if (sigs.mouthSig !== this.lastMouthSig) {
        this.disposeMouthInternals();
        if (this.settings.showMouthInternals) {
          this.buildMouthInternals(this.anchorRoot, this.upperJawBone, this.lowerJawBone, this.settings);
        }
        this.lastMouthSig = sigs.mouthSig;
      }
      this.setGuidesVisible(prevGuides, prevSelected, prevSelectedIds);
      this.syncGizmoVisualsOnly(this.settings);
      return;
    }

    const prevSmoothMorphs = wasActive ? { ...this.smoothMorphWeights } : null;
    const prevLowerJawRad = this.smoothLowerJawRad;
    const prevUpperJawRad = this.smoothUpperJawRad;
    const prevJawCloseLift = this.smoothJawCloseLift;
    const prevJawForward = this.smoothJawForward;
    const prevUpperLidRad = this.smoothUpperLidRad;
    const prevLowerLidRad = this.smoothLowerLidRad;
    const prevEyelidAngleRad = this.smoothEyelidAngleRad;
    const prevEyeYaw = this.smoothEyeYaw;
    const prevEyePitch = this.smoothEyePitch;
    const prevElapsed = this.elapsed;
    const prevNextBlinkAt = this.nextBlinkAt;
    const prevBlinkTimer = this.blinkTimer;

    this.teardown();

    this.settings = cloneProceduralFaceRigSettings(next) ?? null;
    if (!this.settings) return;
    this.settings.landmarks = ensureExpressionLandmarks(this.settings);
    this.headBone = headBone;
    this.stats.headBoneName = headBone.name;
    this.lastFullBakeSig = sigs.fullBakeSig;
    this.lastEyeSig = sigs.eyeSig;
    this.lastMouthSig = sigs.mouthSig;

    // Build character-aligned anchor root parented directly to Head bone
    const { localQuat, localScale, worldMatrix, worldMatrixInv } = computeAnchorRootTransform(
      headBone,
      this.charRoot
    );
    this.anchorLocalQuat.copy(localQuat);
    this.anchorLocalScale = localScale;
    const anchorRoot = new THREE.Group();
    anchorRoot.name = 'ProceduralFaceAnchorRoot';
    anchorRoot.userData._isProceduralFaceMesh = true;
    anchorRoot.position.set(0, 0, 0);
    anchorRoot.quaternion.copy(localQuat);
    anchorRoot.scale.setScalar(localScale);
    headBone.add(anchorRoot);
    this.anchorRoot = anchorRoot;

    // 1. Dynamically create Upper_Jaw & Lower_Jaw THREE.Bone nodes parented directly to Head
    const makeJawBone = (name: string, anchorPos: [number, number, number]): THREE.Bone => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.userData._isProceduralFaceBone = true;
      // Convert character-aligned anchorRoot local offset into Head-bone local space
      _vA.set(anchorPos[0], anchorPos[1], anchorPos[2]).multiplyScalar(localScale).applyQuaternion(localQuat);
      bone.position.copy(_vA);
      bone.quaternion.copy(localQuat);
      bone.scale.setScalar(localScale);
      headBone.add(bone);
      return bone;
    };

    const upperJaw = makeJawBone('Upper_Jaw', this.settings.upperJawPivot.position);
    const lowerJaw = makeJawBone('Lower_Jaw', this.settings.lowerJawPivot.position);
    this.upperJawBone = upperJaw;
    this.lowerJawBone = lowerJaw;
    this.upperJawRestQuat.copy(upperJaw.quaternion);
    this.lowerJawRestQuat.copy(lowerJaw.quaternion);
    this.lowerJawRestPos.copy(lowerJaw.position);

    // 2. Inject Upper_Jaw & Lower_Jaw into SkinnedMesh skeletons + bake smooth curve-coupled expression morphs
    const bakeMorphs = this.settings.enableExpressionMorphs !== false;
    if (this.settings.enableJawSkinning || bakeMorphs) {
      this.injectJawBonesAndSkinWeights(
        headBone,
        upperJaw,
        lowerJaw,
        worldMatrix,
        worldMatrixInv,
        this.settings,
        this.settings.enableJawSkinning,
        bakeMorphs
      );
    }

    // 3. Spawn procedural Eye_L and Eye_R spheres + upper & lower eyelid hemispheres
    if (this.settings.showEyes) {
      this.buildProceduralEyes(anchorRoot, this.settings);
    }

    // 4. Spawn dark mouth cavity dome, upper teeth (on Upper_Jaw), lower teeth & tongue (on Lower_Jaw)
    if (this.settings.showMouthInternals) {
      this.buildMouthInternals(anchorRoot, upperJaw, lowerJaw, this.settings);
    }

    // 5. Build interactive Face Setup visual gizmo markers + brow/mouth spline curves inside anchorRoot
    this.buildAnchorGizmos(anchorRoot, this.settings);
    this.setGuidesVisible(prevGuides, prevSelected, prevSelectedIds);

    // Restore live pose smoothing seamlessly when tuning sliders while active
    if (prevSmoothMorphs) {
      for (const name of PROC_MORPH_NAMES) {
        this.smoothMorphWeights[name] = prevSmoothMorphs[name] ?? 0;
      }
      this.smoothLowerJawRad = prevLowerJawRad;
      this.smoothUpperJawRad = prevUpperJawRad;
      this.smoothJawCloseLift = prevJawCloseLift;
      this.smoothJawForward = prevJawForward;
      this.smoothUpperLidRad = prevUpperLidRad;
      this.smoothLowerLidRad = prevLowerLidRad;
      this.smoothEyelidAngleRad = prevEyelidAngleRad;
      this.smoothEyeYaw = prevEyeYaw;
      this.smoothEyePitch = prevEyePitch;
      this.elapsed = prevElapsed;
      this.nextBlinkAt = prevNextBlinkAt;
      this.blinkTimer = prevBlinkTimer;

      for (let b = 0; b < this.expressionMorphBindings.length; b++) {
        const bind = this.expressionMorphBindings[b];
        const inf = bind.mesh.morphTargetInfluences;
        if (!inf) continue;
        for (let m = 0; m < PROC_MORPH_NAMES.length; m++) {
          const name = PROC_MORPH_NAMES[m];
          const idx = bind.indices[name];
          if (idx !== undefined && idx < inf.length) {
            inf[idx] = this.smoothMorphWeights[name];
          }
        }
      }
    }
  }

  private injectJawBonesAndSkinWeights(
    headBone: THREE.Bone,
    upperJawBone: THREE.Bone,
    lowerJawBone: THREE.Bone,
    anchorWorldMatrix: THREE.Matrix4,
    anchorWorldInv: THREE.Matrix4,
    cfg: ProceduralFaceRigSettings,
    doJawSkinning: boolean,
    doExpressionMorphs: boolean
  ) {
    this.charRoot.updateWorldMatrix(true, true);
    const meshes = collectHeadSkinnedMeshes(this.modelRoot, headBone);
    let upperCount = 0;
    let lowerCount = 0;
    let headVertTotal = 0;
    let injectedMeshes = 0;
    let totalExpressionVerts = 0;
    let bakedMorphCount = 0;

    const pU = cfg.upperJawPivot.position;
    const rU = Math.max(0.015, cfg.upperJawPivot.radius);
    const pL = cfg.lowerJawPivot.position;
    const rL = Math.max(0.015, cfg.lowerJawPivot.radius);
    const pM = cfg.mouthCavity.position;
    const sM = cfg.mouthCavity.scale;

    const mouthY = pM[1];
    const mouthZ = pM[2] + sM[2] * 0.45;
    const featherY = Math.max(0.01, sM[1] * 0.28);

    // Sample curved 7-point mouth midpoint seam when landmarks are aligned with mouthCavity
    // so Jaw skinning cleanly follows angled/long snouts without spilling onto upper lip edge vertices
    const lm = ensureExpressionLandmarks(cfg);
    const lmMidY = (lm.upperLipMid.position[1] + lm.lowerLipMid.position[1]) * 0.5;
    const useCurvedSeam = Math.abs(lmMidY - mouthY) <= Math.max(0.03, sM[1] * 1.1);
    const seamSamples = useCurvedSeam
      ? (() => {
          const upLipS = sampleLipCurve(
            [
              lm.mouthCornerL,
              lm.upperLipBackL!,
              lm.upperLipSideL!,
              lm.upperLipMid,
              lm.upperLipSideR!,
              lm.upperLipBackR!,
              lm.mouthCornerR,
            ],
            18
          );
          const loLipS = sampleLipCurve(
            [
              lm.mouthCornerL,
              lm.lowerLipBackL!,
              lm.lowerLipSideL!,
              lm.lowerLipMid,
              lm.lowerLipSideR!,
              lm.lowerLipBackR!,
              lm.mouthCornerR,
            ],
            18
          );
          return upLipS.map((uPt, idx) => {
            const lPt = loLipS[idx];
            const midY = THREE.MathUtils.clamp((uPt.y + lPt.y) * 0.5, mouthY - sM[1] * 1.1, mouthY + sM[1] * 1.1);
            return {
              x: (uPt.x + lPt.x) * 0.5,
              y: midY,
              z: (uPt.z + lPt.z) * 0.5,
              ux: uPt.x,
              uy: uPt.y,
              uz: uPt.z,
              lx: lPt.x,
              ly: lPt.y,
              lz: lPt.z,
              gap: Math.max(0.004, Math.abs(uPt.y - lPt.y)),
              r: Math.max(0.015, (uPt.r + lPt.r) * 0.5),
            };
          });
        })()
      : [];

    // Upper & lower active segments (from hinge pivot forward to lip/muzzle front)
    const upperFrontX = pU[0];
    const upperFrontY = Math.max(mouthY + sM[1] * 0.28, pU[1]);
    const upperFrontZ = Math.max(pU[2] + 0.01, mouthZ);

    const lowerFrontX = pL[0];
    const lowerFrontY = Math.min(mouthY - sM[1] * 0.28, pL[1]);
    const lowerFrontZ = Math.max(pL[2] + 0.01, mouthZ);

    const eyeBottomY = Math.min(
      cfg.eyeL.position[1] - cfg.eyeL.radius * 0.55,
      cfg.eyeR.position[1] - cfg.eyeR.radius * 0.55
    );

    const slotIndices = [0, 0, 0, 0, 0, 0];
    const slotWeights = [0, 0, 0, 0, 0, 0];

    for (const sm of meshes) {
      if (!sm.userData._procFaceOriginal) {
        sm.userData._procFaceOriginal = {
          geometry: sm.geometry,
          skeleton: sm.skeleton,
          bindMatrix: sm.bindMatrix.clone(),
        } as OriginalSkinnedBackup;
      }
      const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup;
      const origBones = orig.skeleton.bones;
      const headIdx = origBones.indexOf(headBone);
      if (headIdx < 0) continue;

      const headRegionIndices = new Set<number>([headIdx]);
      origBones.forEach((b, idx) => {
        if (b !== upperJawBone && b !== lowerJawBone && isDescendantOf(b, headBone)) {
          headRegionIndices.add(idx);
        }
      });

      const clonedGeo = orig.geometry.clone();
      const posAttr = clonedGeo.attributes.position;
      const srcIdx = clonedGeo.attributes.skinIndex;
      const srcWt = clonedGeo.attributes.skinWeight;
      if (!posAttr || !srcIdx || !srcWt) {
        clonedGeo.dispose();
        continue;
      }

      const vCount = posAttr.count;
      const newSkinIdx = new Uint16Array(vCount * 4);
      const newSkinWt = new Float32Array(vCount * 4);

      const nextBones = [...origBones, upperJawBone, lowerJawBone];
      const upperIdx = nextBones.length - 2;
      const lowerIdx = nextBones.length - 1;

      sm.updateWorldMatrix(true, false);
      _mMeshToAnchor.copy(anchorWorldInv).multiply(sm.matrixWorld);

      for (let i = 0; i < vCount; i++) {
        const i0 = srcIdx.getX(i);
        const i1 = srcIdx.getY(i);
        const i2 = srcIdx.getZ(i);
        const i3 = srcIdx.getW(i);
        const w0 = srcWt.getX(i);
        const w1 = srcWt.getY(i);
        const w2 = srcWt.getZ(i);
        const w3 = srcWt.getW(i);

        let wHeadTotal = 0;
        if (headRegionIndices.has(i0)) wHeadTotal += w0;
        if (headRegionIndices.has(i1)) wHeadTotal += w1;
        if (headRegionIndices.has(i2)) wHeadTotal += w2;
        if (headRegionIndices.has(i3)) wHeadTotal += w3;

        if (wHeadTotal < 0.05) {
          newSkinIdx[i * 4] = i0;
          newSkinIdx[i * 4 + 1] = i1;
          newSkinIdx[i * 4 + 2] = i2;
          newSkinIdx[i * 4 + 3] = i3;
          newSkinWt[i * 4] = w0;
          newSkinWt[i * 4 + 1] = w1;
          newSkinWt[i * 4 + 2] = w2;
          newSkinWt[i * 4 + 3] = w3;
          continue;
        }

        headVertTotal++;

        // Rest vertex position in character-aligned Head space
        _vA.set(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i)).applyMatrix4(_mMeshToAnchor);
        const vx = _vA.x;
        const vy = _vA.y;
        const vz = _vA.z;

        // Compute continuous local curved mouth-split height along the 5-point arch + strict upper-lip isolation
        let bestSeamY = mouthY;
        let bestSeamXZSq = Infinity;
        let bestSeamR = 0.04;
        let bestGap = sM[1] * 0.5;
        let minUpDistSq = Infinity;
        let minLoDistSq = Infinity;
        if (seamSamples.length >= 2) {
          for (let sIdx = 0; sIdx < seamSamples.length - 1; sIdx++) {
            const a = seamSamples[sIdx];
            const b = seamSamples[sIdx + 1];

            // Continuous XZ projection onto midpoint seam segment
            const sx = b.x - a.x;
            const sz = b.z - a.z;
            const sLenSq = sx * sx + sz * sz;
            const st =
              sLenSq > 1e-10
                ? THREE.MathUtils.clamp(((vx - a.x) * sx + (vz - a.z) * sz) / sLenSq, 0, 1)
                : 0;
            const px = a.x + sx * st;
            const pz = a.z + sz * st;
            const dSq = (vx - px) * (vx - px) + (vz - pz) * (vz - pz);
            if (dSq < bestSeamXZSq) {
              bestSeamXZSq = dSq;
              bestSeamY = a.y + (b.y - a.y) * st;
              bestSeamR = a.r + (b.r - a.r) * st;
              bestGap = a.gap + (b.gap - a.gap) * st;
            }

            // Continuous 3D segment distances to upper and lower lip curves
            const dUpSq = pointToSegmentDistSq(vx, vy, vz, a.ux, a.uy, a.uz, b.ux, b.uy, b.uz);
            if (dUpSq < minUpDistSq) minUpDistSq = dUpSq;
            const dLoSq = pointToSegmentDistSq(vx, vy, vz, a.lx, a.ly, a.lz, b.lx, b.ly, b.lz);
            if (dLoSq < minLoDistSq) minLoDistSq = dLoSq;
          }
        }
        const seamBlend =
          seamSamples.length > 0
            ? smoothstep(bestSeamR * 2.6, bestSeamR * 0.75, Math.sqrt(bestSeamXZSq))
            : 0;
        const localSplitY = mouthY + (bestSeamY - mouthY) * seamBlend;
        // Clamp feather height inside the local mouth gap so Lower_Jaw NEVER creeps onto upper lip vertices!
        const localFeather =
          seamBlend > 0.05
            ? THREE.MathUtils.lerp(featherY, Math.min(featherY, Math.max(0.004, bestGap * 0.42)), seamBlend)
            : featherY;
        const dUp = Math.sqrt(minUpDistSq);
        const dLo = Math.sqrt(minLoDistSq);
        const lipZoneBlend =
          seamSamples.length > 0 ? smoothstep(bestSeamR * 2.1, bestSeamR * 0.6, Math.min(dUp, dLo)) : 0;
        const lipSepBand = Math.max(0.004, bestGap * 0.28);
        const lowerLipVoronoi =
          lipZoneBlend > 0.02
            ? THREE.MathUtils.lerp(1, smoothstep(-lipSepBand, lipSepBand, dUp - dLo), lipZoneBlend)
            : 1;
        const upperLipVoronoi =
          lipZoneBlend > 0.02
            ? THREE.MathUtils.lerp(1, smoothstep(-lipSepBand, lipSepBand, dLo - dUp), lipZoneBlend)
            : 1;

        // Smooth distance-based falloff for Lower_Jaw (strictly at/below curved mouth split)
        const distLower = Math.sqrt(
          pointToSegmentDistSq(vx, vy, vz, pL[0], pL[1], pL[2], lowerFrontX, lowerFrontY, lowerFrontZ)
        );
        const radialL = 1 - smoothstep(rL * 0.34, rL * 1.1, distLower);
        const belowSplit = smoothstep(localSplitY + localFeather * 0.12, localSplitY - localFeather * 0.95, vy);
        const fwdL = smoothstep(pL[2] - rL * 0.36, pL[2] + rL * 0.12, vz);
        let fLower = radialL * belowSplit * lowerLipVoronoi * fwdL;

        // Smooth distance-based falloff for Upper_Jaw (strictly above curved mouth split, below eyes)
        const distUpper = Math.sqrt(
          pointToSegmentDistSq(vx, vy, vz, pU[0], pU[1], pU[2], upperFrontX, upperFrontY, upperFrontZ)
        );
        const radialU = 1 - smoothstep(rU * 0.20, rU, distUpper);
        const aboveSplit = smoothstep(localSplitY - localFeather * 0.95, localSplitY + localFeather * 0.12, vy);
        const belowEyes = smoothstep(eyeBottomY + featherY * 1.4, eyeBottomY - featherY * 0.6, vy);
        const fwdU = smoothstep(pU[2] - rU * 0.24, pU[2] + rU * 0.16, vz);
        let fUpper = radialU * aboveSplit * upperLipVoronoi * belowEyes * fwdU * 0.90;

        // Ensure combined jaw share never exceeds 1.0 of the vertex's head weight
        const sumF = fLower + fUpper;
        if (sumF > 0.98) {
          const s = 0.98 / sumF;
          fLower *= s;
          fUpper *= s;
        }

        if (fLower < 0.002 && fUpper < 0.002) {
          newSkinIdx[i * 4] = i0;
          newSkinIdx[i * 4 + 1] = i1;
          newSkinIdx[i * 4 + 2] = i2;
          newSkinIdx[i * 4 + 3] = i3;
          newSkinWt[i * 4] = w0;
          newSkinWt[i * 4 + 1] = w1;
          newSkinWt[i * 4 + 2] = w2;
          newSkinWt[i * 4 + 3] = w3;
          continue;
        }

        if (fLower >= 0.05) lowerCount++;
        if (fUpper >= 0.05) upperCount++;

        const jawShare = Math.min(1, fLower + fUpper);
        const headKeepRatio = Math.max(0, 1 - jawShare);
        const wLowerAdd = wHeadTotal * fLower;
        const wUpperAdd = wHeadTotal * fUpper;

        // Build candidate list: existing 4 slots (with head-region weights scaled by headKeepRatio) + 2 jaw slots
        let countSlots = 0;
        const pushSlot = (bIdx: number, wt: number) => {
          if (wt <= 1e-5) return;
          for (let k = 0; k < countSlots; k++) {
            if (slotIndices[k] === bIdx) {
              slotWeights[k] += wt;
              return;
            }
          }
          slotIndices[countSlots] = bIdx;
          slotWeights[countSlots] = wt;
          countSlots++;
        };

        pushSlot(i0, headRegionIndices.has(i0) ? w0 * headKeepRatio : w0);
        pushSlot(i1, headRegionIndices.has(i1) ? w1 * headKeepRatio : w1);
        pushSlot(i2, headRegionIndices.has(i2) ? w2 * headKeepRatio : w2);
        pushSlot(i3, headRegionIndices.has(i3) ? w3 * headKeepRatio : w3);
        if (wLowerAdd > 1e-5) pushSlot(lowerIdx, wLowerAdd);
        if (wUpperAdd > 1e-5) pushSlot(upperIdx, wUpperAdd);

        // Sort descending by weight so the top 4 strongest influences are kept
        for (let a = 0; a < countSlots - 1; a++) {
          for (let b = a + 1; b < countSlots; b++) {
            if (slotWeights[b] > slotWeights[a]) {
              const ti = slotIndices[a];
              slotIndices[a] = slotIndices[b];
              slotIndices[b] = ti;
              const tw = slotWeights[a];
              slotWeights[a] = slotWeights[b];
              slotWeights[b] = tw;
            }
          }
        }

        const keep = Math.min(4, countSlots);
        let normSum = 0;
        for (let k = 0; k < keep; k++) normSum += slotWeights[k];
        const invSum = normSum > 1e-6 ? 1 / normSum : 1;

        for (let k = 0; k < 4; k++) {
          if (k < keep) {
            newSkinIdx[i * 4 + k] = slotIndices[k];
            newSkinWt[i * 4 + k] = slotWeights[k] * invSum;
          } else {
            newSkinIdx[i * 4 + k] = headIdx;
            newSkinWt[i * 4 + k] = 0;
          }
        }
      }

      if (doJawSkinning) {
        clonedGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(newSkinIdx, 4));
        clonedGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(newSkinWt, 4));
        clonedGeo.attributes.skinIndex.needsUpdate = true;
        clonedGeo.attributes.skinWeight.needsUpdate = true;
      }

      // Replace geometry & rebuild Skeleton with fresh boneInverses via calculateInverses()
      if (sm.geometry !== orig.geometry) {
        sm.geometry.dispose();
      }
      sm.geometry = clonedGeo;

      if (doExpressionMorphs) {
        // Include newly injected Upper_Jaw & Lower_Jaw indices in head region set so baked expression morphs cover lips cleanly
        const morphHeadSet = new Set<number>(headRegionIndices);
        if (doJawSkinning) {
          morphHeadSet.add(upperIdx);
          morphHeadSet.add(lowerIdx);
        }
        const { binding, pinBinding, activeVertexCount } = bakeProceduralExpressionMorphsOnMesh(
          sm,
          clonedGeo,
          morphHeadSet,
          anchorWorldMatrix,
          anchorWorldInv,
          cfg
        );
        if (binding) {
          this.expressionMorphBindings.push(binding);
          totalExpressionVerts += activeVertexCount;
          bakedMorphCount = PROC_MORPH_NAMES.length;
        }
        if (pinBinding) {
          this.pinDeformBindings.push(pinBinding);
        }
      }

      if (doJawSkinning) {
        this.charRoot.updateWorldMatrix(true, true);
        const nextSkeleton = new THREE.Skeleton(nextBones);
        nextSkeleton.calculateInverses();
        if (sm.skeleton !== orig.skeleton) {
          sm.skeleton.dispose();
        }
        sm.bind(nextSkeleton, sm.matrixWorld.clone());
        injectedMeshes++;
      }

      this.modifiedMeshes.add(sm);
    }
    if (injectedMeshes > 0 || this.modifiedMeshes.size > 0) {
      this.meshRebuildVersion++;
    }

    this.stats.upperJawBoneInjected = doJawSkinning && injectedMeshes > 0;
    this.stats.lowerJawBoneInjected = doJawSkinning && injectedMeshes > 0;
    this.stats.upperJawVertexCount = doJawSkinning ? upperCount : 0;
    this.stats.lowerJawVertexCount = doJawSkinning ? lowerCount : 0;
    this.stats.totalHeadVertexCount = headVertTotal;
    this.stats.skinnedMeshCount = doJawSkinning ? injectedMeshes : this.modifiedMeshes.size;
    this.stats.bakedMorphCount = bakedMorphCount;
    this.stats.expressionVertexCount = totalExpressionVerts;
  }

  private buildProceduralEyes(anchorRoot: THREE.Group, cfg: ProceduralFaceRigSettings) {
    const eyesGroup = new THREE.Group();
    eyesGroup.name = 'ProceduralFaceEyes';
    eyesGroup.userData._isProceduralFaceMesh = true;
    anchorRoot.add(eyesGroup);
    this.eyesGroup = eyesGroup;

    this.eyeTexture = createProceduralEyeTexture({
      irisColor: cfg.irisColor,
      irisSize: cfg.irisSize ?? 1.0,
      showIris: cfg.showIris !== false,
      pupilColor: cfg.pupilColor ?? '#090A0F',
      pupilSize: cfg.pupilSize,
      showPupil: cfg.showPupil !== false,
    });
    this.eyeMaterial = new THREE.MeshStandardMaterial({
      map: this.eyeTexture,
      roughness: 0.1,
      metalness: 0.04,
    });
    this.eyelidMaterial = new THREE.MeshStandardMaterial({
      name: 'eyelid_mat',
      color: new THREE.Color(cfg.eyelidColor),
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.socketFillMaterial = new THREE.MeshStandardMaterial({
      name: 'eye_socket_fill_mat',
      color: new THREE.Color(cfg.eyelidColor),
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    // Shared unit sphere rotated -PI/2 on Y so equirectangular iris center (u=0.5, v=0.5) faces +Z
    const eyeSphereGeo = new THREE.SphereGeometry(1, 28, 20);
    eyeSphereGeo.rotateY(-Math.PI / 2);

    // Convex skin-toned polar backing dome seated snugly behind the eyeball equator.
    // Inside open socket holes (e.g. an exposed corner gap), the inner plateau stays right
    // behind the eyeball equator (z ≈ -0.06) and reaches wide enough to seal parallax leaks.
    // Outside the inner plateau, it curves BACKWARD (-Z) like a real skull instead of
    // poking forward, and when Auto-Tuck Behind Skin is active (default), every ring is
    // evaluated against the live skinned head triangles and monotonically tucked behind
    // outer skin (including steep nose bridges and cheek curves) with zero crinkling.
    const SOCKET_RADIAL_RINGS = 20;
    const SOCKET_ANGULAR_SEGS = 48;
    const socketSize = THREE.MathUtils.clamp(cfg.eyeSocketSize ?? 1.32, 0.6, 1.85);
    const showSocketFill = cfg.showEyeSocketFill !== false;
    const clampSocketToSkin = cfg.eyeSocketClampToSkin !== false;
    const polarOuterReach = clampSocketToSkin ? 1.25 : 1.0;

    const buildBaseConvexSocketFillGeo = (): THREE.BufferGeometry => {
      const vertCount = 1 + SOCKET_RADIAL_RINGS * SOCKET_ANGULAR_SEGS;
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const indices: number[] = [];

      // Center vertex (index 0) sits right behind the eyeball center at z = 0 (offset.z = -0.06)
      positions[0] = 0;
      positions[1] = 0;
      positions[2] = 0;
      uvs[0] = 0.5;
      uvs[1] = 0.5;

      for (let ri = 1; ri <= SOCKET_RADIAL_RINGS; ri++) {
        const frac = ri / SOCKET_RADIAL_RINGS;
        const r = frac * polarOuterReach;
        // Flat plateau across inner seal zone (frac <= 0.65) to seal wide socket gaps without
        // parallax leaks, then smooth CONVEX curve BACKWARD (-Z) down to -1.0 at the outer rim.
        const z = frac <= 0.65 ? 0 : -Math.pow((frac - 0.65) / 0.35, 1.8);
        for (let si = 0; si < SOCKET_ANGULAR_SEGS; si++) {
          const theta = (si / SOCKET_ANGULAR_SEGS) * Math.PI * 2;
          const cosT = Math.cos(theta);
          const sinT = Math.sin(theta);
          const idx = 1 + (ri - 1) * SOCKET_ANGULAR_SEGS + si;
          positions[idx * 3] = r * cosT;
          positions[idx * 3 + 1] = r * sinT;
          positions[idx * 3 + 2] = z;
          uvs[idx * 2] = 0.5 + 0.5 * frac * cosT;
          uvs[idx * 2 + 1] = 0.5 + 0.5 * frac * sinT;
        }
      }

      // Inner fan around center vertex (facing +Z)
      for (let si = 0; si < SOCKET_ANGULAR_SEGS; si++) {
        const nextSi = (si + 1) % SOCKET_ANGULAR_SEGS;
        indices.push(0, 1 + si, 1 + nextSi);
      }
      // Concentric quad rings
      for (let ri = 1; ri < SOCKET_RADIAL_RINGS; ri++) {
        const innerStart = 1 + (ri - 1) * SOCKET_ANGULAR_SEGS;
        const outerStart = 1 + ri * SOCKET_ANGULAR_SEGS;
        for (let si = 0; si < SOCKET_ANGULAR_SEGS; si++) {
          const nextSi = (si + 1) % SOCKET_ANGULAR_SEGS;
          const a = innerStart + si;
          const b = outerStart + si;
          const c = outerStart + nextSi;
          const d = innerStart + nextSi;
          indices.push(a, b, c, a, c, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const baseSocketFillGeo = buildBaseConvexSocketFillGeo();

    // Collect live head mesh triangles in anchorRoot's actual world space once so both eye
    // socket fills conform pixel-accurately even when the character's head is posed/animated.
    const collectHeadTrianglesInAnchorSpace = (): {
      tris: Float32Array;
      triCount: number;
    } | null => {
      if (!clampSocketToSkin || !showSocketFill || !this.headBone) return null;
      this.charRoot.updateWorldMatrix(true, true);
      anchorRoot.updateWorldMatrix(true, false);
      const anchorWorldInv = new THREE.Matrix4().copy(anchorRoot.matrixWorld).invert();
      const skinnedMeshes = collectHeadSkinnedMeshes(this.modelRoot, this.headBone);
      const skinnedSet = new Set<THREE.Object3D>(skinnedMeshes);
      const out: number[] = [];
      const matToAnchor = new THREE.Matrix4();
      const vTmp = new THREE.Vector3();

      const pushMeshTris = (
        geom: THREE.BufferGeometry,
        meshWorld: THREE.Matrix4,
        skinnedMesh?: THREE.SkinnedMesh
      ) => {
        const pos = geom.attributes.position;
        if (!pos || pos.count < 3) return;
        matToAnchor.copy(anchorWorldInv).multiply(meshWorld);

        const canApplySkin = Boolean(
          skinnedMesh &&
            skinnedMesh.isSkinnedMesh &&
            skinnedMesh.skeleton &&
            skinnedMesh.skeleton.bones.length > 0 &&
            skinnedMesh.skeleton.boneInverses.length === skinnedMesh.skeleton.bones.length &&
            geom.attributes.skinIndex &&
            geom.attributes.skinWeight
        );
        if (canApplySkin && skinnedMesh) {
          skinnedMesh.skeleton.update();
        }

        // Pre-transform unique vertices once (much faster than skinning per-triangle corner)
        const transformed = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) {
          vTmp.fromBufferAttribute(pos, i);
          if (canApplySkin && skinnedMesh) {
            skinnedMesh.applyBoneTransform(i, vTmp);
          }
          vTmp.applyMatrix4(matToAnchor);
          transformed[i * 3] = vTmp.x;
          transformed[i * 3 + 1] = vTmp.y;
          transformed[i * 3 + 2] = vTmp.z;
        }

        const index = geom.index;
        const triTotal = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
        for (let t = 0; t < triTotal; t++) {
          const i0 = (index ? index.getX(t * 3) : t * 3) * 3;
          const i1 = (index ? index.getX(t * 3 + 1) : t * 3 + 1) * 3;
          const i2 = (index ? index.getX(t * 3 + 2) : t * 3 + 2) * 3;
          out.push(
            transformed[i0],
            transformed[i0 + 1],
            transformed[i0 + 2],
            transformed[i1],
            transformed[i1 + 1],
            transformed[i1 + 2],
            transformed[i2],
            transformed[i2 + 1],
            transformed[i2 + 2]
          );
        }
      };

      for (const sm of skinnedMeshes) {
        sm.updateWorldMatrix(true, false);
        pushMeshTris(sm.geometry, sm.matrixWorld, sm);
      }
      this.modelRoot.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || skinnedSet.has(m)) return;
        if (m.userData._isProceduralFaceMesh) return;
        if (!isDescendantOf(m, this.headBone!)) return;
        m.updateWorldMatrix(true, false);
        pushMeshTris(m.geometry, m.matrixWorld);
      });
      if (out.length < 9) return null;
      return { tris: new Float32Array(out), triCount: out.length / 9 };
    };

    const headTriData = collectHeadTrianglesInAnchorSpace();

    const buildConformedSocketFillGeo = (
      eyeGroup: THREE.Group,
      socketFillMesh: THREE.Mesh
    ): THREE.BufferGeometry => {
      const geo = baseSocketFillGeo.clone();
      if (!headTriData) return geo;

      eyeGroup.updateMatrix();
      socketFillMesh.updateMatrix();
      const invEyeMat = new THREE.Matrix4().copy(eyeGroup.matrix).invert();
      const cupToEye = new THREE.Matrix4().copy(socketFillMesh.matrix);
      const eyeToCup = new THREE.Matrix4().copy(cupToEye).invert();

      // Pre-filter head triangles into eye-local unit space (eyeball radius = 1, +Z = out of socket)
      const localTris: {
        ax: number;
        ay: number;
        az: number;
        bx: number;
        by: number;
        bz: number;
        cx: number;
        cy: number;
        cz: number;
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
      }[] = [];
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      const ab = new THREE.Vector3();
      const ac = new THREE.Vector3();
      const triN = new THREE.Vector3();
      const tris = headTriData.tris;
      const xyBound = Math.max(2.6, socketSize * polarOuterReach * 1.65);

      for (let t = 0; t < headTriData.triCount; t++) {
        const o = t * 9;
        a.set(tris[o], tris[o + 1], tris[o + 2]).applyMatrix4(invEyeMat);
        b.set(tris[o + 3], tris[o + 4], tris[o + 5]).applyMatrix4(invEyeMat);
        c.set(tris[o + 6], tris[o + 7], tris[o + 8]).applyMatrix4(invEyeMat);
        const minX = Math.min(a.x, b.x, c.x);
        const maxX = Math.max(a.x, b.x, c.x);
        if (maxX < -xyBound || minX > xyBound) continue;
        const minY = Math.min(a.y, b.y, c.y);
        const maxY = Math.max(a.y, b.y, c.y);
        if (maxY < -xyBound || minY > xyBound) continue;
        const maxZ = Math.max(a.z, b.z, c.z);
        const minZ = Math.min(a.z, b.z, c.z);
        // Catch steeply curving nose bridges & temples all the way back to -2.4 eye radii
        if (maxZ < -2.4 || minZ > 2.2) continue;

        ab.subVectors(b, a);
        ac.subVectors(c, a);
        triN.crossVectors(ab, ac);
        const lenSq = triN.lengthSq();
        if (lenSq < 1e-12) continue;
        // Skip only purely degenerate edge-on triangles so steep nose slopes are never missed
        if (Math.abs(triN.z) / Math.sqrt(lenSq) <= 0.015) continue;

        localTris.push({
          ax: a.x,
          ay: a.y,
          az: a.z,
          bx: b.x,
          by: b.y,
          bz: b.z,
          cx: c.x,
          cy: c.y,
          cz: c.z,
          minX,
          maxX,
          minY,
          maxY,
        });
      }

      if (localTris.length === 0) return geo;

      const sampleFrontSkinZ = (px: number, py: number): number => {
        let bestZ = -Infinity;
        for (let t = 0; t < localTris.length; t++) {
          const tri = localTris[t];
          if (px < tri.minX - 1e-3 || px > tri.maxX + 1e-3 || py < tri.minY - 1e-3 || py > tri.maxY + 1e-3) {
            continue;
          }
          const v0x = tri.cx - tri.ax;
          const v0y = tri.cy - tri.ay;
          const v1x = tri.bx - tri.ax;
          const v1y = tri.by - tri.ay;
          const v2x = px - tri.ax;
          const v2y = py - tri.ay;
          const denom = v0x * v1y - v1x * v0y;
          if (Math.abs(denom) < 1e-10) continue;
          const invDenom = 1 / denom;
          const u = (v2x * v1y - v1x * v2y) * invDenom;
          if (u < -1e-3 || u > 1.001) continue;
          const v = (v0x * v2y - v2x * v0y) * invDenom;
          if (v < -1e-3 || u + v > 1.001) continue;
          const zHit = tri.az + u * (tri.cz - tri.az) + v * (tri.bz - tri.az);
          // Front half of head spans -2.2..+2.0 eye radii (ignores far back-of-skull wall)
          if (zHit > -2.2 && zHit < 2.0 && zHit > bestZ) {
            bestZ = zHit;
          }
        }
        return bestZ;
      };

      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const pEye = new THREE.Vector3();
      const pCup = new THREE.Vector3();
      const skinMargin = 0.22;
      let clampedAny = false;

      // Track per-vertex eye-space coordinates & clamp flags for smooth monotonic tucking
      const eyeX = new Float32Array(posAttr.count);
      const eyeY = new Float32Array(posAttr.count);
      const eyeZ = new Float32Array(posAttr.count);
      const wasClamped = new Uint8Array(posAttr.count);

      // Initialize center vertex (index 0)
      pEye.fromBufferAttribute(posAttr, 0).applyMatrix4(cupToEye);
      eyeX[0] = pEye.x;
      eyeY[0] = pEye.y;
      eyeZ[0] = pEye.z;

      // Sweep radially outward along every angular spoke so once the dome passes behind
      // outer face skin, EVERY subsequent outer ring stays monotonically tucked behind it
      // (zero crinkling, zero silhouette bounce-back, zero nose/cheek breakthrough).
      for (let si = 0; si < SOCKET_ANGULAR_SEGS; si++) {
        const theta = (si / SOCKET_ANGULAR_SEGS) * Math.PI * 2;
        const dirX = Math.cos(theta);
        const dirY = Math.sin(theta);
        const perpX = -dirY;
        const perpY = dirX;

        let hitSkinOnRay = false;
        let prevClampedZ = Infinity;
        let lastSkinX = 0;
        let lastSkinY = 0;

        for (let ri = 1; ri <= SOCKET_RADIAL_RINGS; ri++) {
          const idx = 1 + (ri - 1) * SOCKET_ANGULAR_SEGS + si;
          pEye.fromBufferAttribute(posAttr, idx).applyMatrix4(cupToEye);
          let px = pEye.x;
          let py = pEye.y;
          let pz = pEye.z;

          let skinZ = sampleFrontSkinZ(px, py);

          if (skinZ > -Infinity) {
            // Conservative neighborhood sampling along convex nose/cheek slopes prevents
            // flat triangle chords from poking through steeply curving face skin.
            const outHit = sampleFrontSkinZ(px + dirX * 0.08, py + dirY * 0.08);
            if (outHit > -Infinity && outHit < skinZ) skinZ = outHit;
            const sideA = sampleFrontSkinZ(px + perpX * 0.06, py + perpY * 0.06);
            if (sideA > -Infinity && sideA < skinZ) skinZ = sideA;
            const sideB = sampleFrontSkinZ(px - perpX * 0.06, py - perpY * 0.06);
            if (sideB > -Infinity && sideB < skinZ) skinZ = sideB;

            hitSkinOnRay = true;
            lastSkinX = px;
            lastSkinY = py;
            const tuckedZ = Math.min(pz, skinZ - skinMargin);
            const monoZ = prevClampedZ < Infinity ? Math.min(tuckedZ, prevClampedZ) : tuckedZ;
            if (monoZ < pz - 1e-5) {
              pz = monoZ;
              wasClamped[idx] = 1;
              clampedAny = true;
            }
            prevClampedZ = Math.min(prevClampedZ, pz);
          } else if (hitSkinOnRay) {
            // Vertex exited past the head's outer silhouette after crossing skin:
            // keep it tucked strictly behind the last skin ring and pulled inward so
            // it never flaps out beside the temple or nose bridge.
            const tuckedZ = Math.min(pz, prevClampedZ - 0.08);
            px = THREE.MathUtils.lerp(px, lastSkinX, 0.72);
            py = THREE.MathUtils.lerp(py, lastSkinY, 0.72);
            pz = tuckedZ;
            prevClampedZ = tuckedZ;
            wasClamped[idx] = 1;
            clampedAny = true;
          }

          eyeX[idx] = px;
          eyeY[idx] = py;
          eyeZ[idx] = pz;
        }
      }

      if (clampedAny) {
        // One-way circumferential smoothing on clamped vertices (only moves backward, never forward)
        // to eliminate micro-stepping where the head mesh triangulation meets the socket rim.
        const smoothedZ = new Float32Array(eyeZ);
        for (let ri = 1; ri <= SOCKET_RADIAL_RINGS; ri++) {
          const ringStart = 1 + (ri - 1) * SOCKET_ANGULAR_SEGS;
          for (let si = 0; si < SOCKET_ANGULAR_SEGS; si++) {
            const idx = ringStart + si;
            if (!wasClamped[idx]) continue;
            const prevIdx = ringStart + ((si - 1 + SOCKET_ANGULAR_SEGS) % SOCKET_ANGULAR_SEGS);
            const nextIdx = ringStart + ((si + 1) % SOCKET_ANGULAR_SEGS);
            const avgNeighborZ = 0.5 * (eyeZ[prevIdx] + eyeZ[nextIdx]);
            if (avgNeighborZ < smoothedZ[idx]) {
              smoothedZ[idx] = THREE.MathUtils.lerp(smoothedZ[idx], avgNeighborZ, 0.5);
            }
          }
        }

        for (let i = 1; i < posAttr.count; i++) {
          if (!wasClamped[i]) continue;
          pCup.set(eyeX[i], eyeY[i], smoothedZ[i]).applyMatrix4(eyeToCup);
          posAttr.setXYZ(i, pCup.x, pCup.y, pCup.z);
        }
        posAttr.needsUpdate = true;
        geo.computeVertexNormals();
      }
      return geo;
    };

    // Upper eyelid hemisphere (theta 0..PI*0.52 covers upper half; rotation.x = 0 is closed, negative lifts open)
    const upperLidGeo = new THREE.SphereGeometry(1.075, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    // Lower eyelid hemisphere (theta PI*0.48..PI covers lower half; rotation.x = 0 is closed, positive drops open)
    const lowerLidGeo = new THREE.SphereGeometry(
      1.068,
      24,
      14,
      0,
      Math.PI * 2,
      Math.PI * 0.48,
      Math.PI * 0.52
    );

    const restUpperAngle = computeUpperLidAngle(cfg.upperLidRest ?? 1.0);
    const restLowerAngle = computeLowerLidAngle(cfg.lowerLidRest ?? 1.0);
    this.smoothUpperLidRad = restUpperAngle;
    this.smoothLowerLidRad = restLowerAngle;
    this.smoothEyelidAngleRad = 0;

    const spawnOne = (
      side: 'L' | 'R',
      pos: [number, number, number],
      radius: number,
      rotDeg?: [number, number, number],
      socketFillTransform?: EyeSocketFillTransform | null
    ) => {
      const r = Math.max(0.005, radius);
      const group = new THREE.Group();
      group.name = side === 'L' ? 'Procedural_Eye_L' : 'Procedural_Eye_R';
      group.userData._isProceduralFaceMesh = true;
      group.position.set(pos[0], pos[1], pos[2]);
      applyAnchorRotation(group, rotDeg);
      group.scale.setScalar(r);

      const sf = normalizeEyeSocketFillTransform(socketFillTransform);
      const socketFill = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(
        baseSocketFillGeo,
        this.socketFillMaterial!
      );
      socketFill.name = side === 'L' ? 'Eye_L_SocketFill' : 'Eye_R_SocketFill';
      socketFill.visible = showSocketFill;
      socketFill.position.set(sf.offset[0], sf.offset[1], sf.offset[2]);
      applyAnchorRotation(socketFill, sf.rotationDeg);
      socketFill.scale.set(
        socketSize * sf.scale[0],
        socketSize * sf.scale[1],
        sf.scale[2]
      );
      socketFill.geometry = buildConformedSocketFillGeo(group, socketFill);
      socketFill.userData._isProceduralFaceMesh = true;
      group.add(socketFill);

      const eyeball = new THREE.Mesh(eyeSphereGeo, this.eyeMaterial!);
      eyeball.name = side === 'L' ? 'Eye_L_Sphere' : 'Eye_R_Sphere';
      eyeball.visible = cfg.showEyeballs !== false;
      eyeball.userData._isProceduralFaceMesh = true;
      group.add(eyeball);

      const upperLid = new THREE.Mesh(upperLidGeo, this.eyelidMaterial!);
      upperLid.name = side === 'L' ? 'Eye_L_UpperLid' : 'Eye_R_UpperLid';
      upperLid.visible = cfg.showUpperLid !== false;
      upperLid.rotation.order = 'ZXY';
      upperLid.rotation.x = restUpperAngle;
      upperLid.userData._isProceduralFaceMesh = true;
      group.add(upperLid);

      const lowerLid = new THREE.Mesh(lowerLidGeo, this.eyelidMaterial!);
      lowerLid.name = side === 'L' ? 'Eye_L_LowerLid' : 'Eye_R_LowerLid';
      lowerLid.visible = cfg.showLowerLid !== false;
      lowerLid.rotation.order = 'ZXY';
      lowerLid.rotation.x = restLowerAngle;
      lowerLid.userData._isProceduralFaceMesh = true;
      group.add(lowerLid);

      eyesGroup.add(group);
      this.eyeAssemblies.push({ side, anchorGroup: group, eyeball, socketFill, upperLid, lowerLid });
    };

    const sfL = cfg.eyeSocketFillL ? normalizeEyeSocketFillTransform(cfg.eyeSocketFillL) : null;
    const sfR = cfg.eyeSocketFillR
      ? normalizeEyeSocketFillTransform(cfg.eyeSocketFillR)
      : sfL
      ? mirrorEyeSocketFillTransformX(sfL)
      : null;

    spawnOne('L', cfg.eyeL.position, cfg.eyeL.radius, cfg.eyeL.rotationDeg, sfL);
    spawnOne('R', cfg.eyeR.position, cfg.eyeR.radius, cfg.eyeR.rotationDeg, sfR);
    baseSocketFillGeo.dispose();
    this.stats.eyesSpawned = true;
  }

  private buildMouthInternals(
    anchorRoot: THREE.Group,
    upperJawBone: THREE.Bone,
    lowerJawBone: THREE.Bone,
    cfg: ProceduralFaceRigSettings
  ) {
    const [mx, my, mz] = cfg.mouthCavity.position;
    const cavScale = cfg.mouthCavity.scale;
    const [sx, sy, sz] = cavScale;
    const parts = ensureMouthPartAnchors(cfg);
    const [utx, uty, utz] = parts.upperTeeth.position;
    const [ltx, lty, ltz] = parts.lowerTeeth.position;
    const [tgx, tgy, tgz] = parts.tongue.position;

    const cavityMat = new THREE.MeshStandardMaterial({
      color: '#1E080D',
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.BackSide,
    });
    const toothMat = new THREE.MeshStandardMaterial({
      color: cfg.toothColor ?? '#F7F3E9',
      roughness: 0.24,
      metalness: 0.02,
    });
    const gumMat = new THREE.MeshStandardMaterial({
      color: '#C96D75',
      roughness: 0.48,
      metalness: 0.0,
    });
    const tongueMat = new THREE.MeshStandardMaterial({
      color: cfg.tongueColor ?? '#D86776',
      roughness: 0.34,
      metalness: 0.02,
    });
    this.mouthMaterials = [cavityMat, toothMat, gumMat, tongueMat];

    // 1. Dark Inner Mouth Cavity Dome (optional backdrop behind teeth & tongue; recessed so it stays inside thin muzzles)
    if (cfg.showMouthCavity !== false) {
      const cavityGroup = new THREE.Group();
      cavityGroup.name = 'Procedural_Mouth_Cavity';
      cavityGroup.userData._isProceduralFaceMesh = true;
      cavityGroup.position.set(mx, my, mz);
      applyAnchorRotation(cavityGroup, cfg.mouthCavity.rotationDeg);

      const domeGeo = new THREE.SphereGeometry(0.5, 22, 16, Math.PI * 0.22, Math.PI * 1.56, 0.16, Math.PI - 0.32);
      domeGeo.rotateY(Math.PI * 0.5);
      domeGeo.scale(sx * 0.88, sy * 0.86, sz * 0.92);
      domeGeo.translate(0, 0, -sz * 0.06);
      const domeMesh = new THREE.Mesh(domeGeo, cavityMat);
      domeMesh.name = 'MouthCavityDome';
      domeMesh.userData._isProceduralFaceMesh = true;
      cavityGroup.add(domeMesh);

      anchorRoot.add(cavityGroup);
      this.mouthCavityGroup = cavityGroup;
    } else {
      this.mouthCavityGroup = null;
    }

    const buckOpts = {
      size: cfg.buckTeethSize ?? 1.15,
      topWidth: cfg.buckTeethTopWidth ?? 0.9,
      bottomWidth: cfg.buckTeethBottomWidth ?? 1.08,
      tipFlatness: cfg.buckTeethFlatness ?? 0,
    };
    const fangOpts = {
      sharpness: cfg.fangSharpness ?? 0.7,
      size: cfg.fangSize ?? 1.0,
    };

    // 2. Stylized Upper Teeth parented directly to Upper_Jaw bone at its independent anchor
    const [ux, uy, uz] = cfg.upperJawPivot.position;
    const upperTeeth = buildStylizedTeethArchGroup(
      true,
      parts.upperTeeth.scale,
      toothMat,
      gumMat,
      cfg.upperTeethStyle ?? 'rounded',
      buckOpts,
      cfg.upperTeethGap ?? 1.0,
      fangOpts
    );
    upperTeeth.position.set(utx - ux, uty - uy, utz - uz);
    applyAnchorRotation(upperTeeth, parts.upperTeeth.rotationDeg);
    upperJawBone.add(upperTeeth);
    this.upperTeethGroup = upperTeeth;
    this.upperTeethRestPos.copy(upperTeeth.position);
    this.upperTeethRestScale.copy(upperTeeth.scale);
    this.upperTeethRestQuat.copy(upperTeeth.quaternion);

    // 3. Stylized Lower Teeth parented directly to Lower_Jaw bone at its independent anchor
    const [lx, ly, lz] = cfg.lowerJawPivot.position;
    const lowerBuckOpts = {
      size: cfg.lowerBuckTeethSize ?? cfg.buckTeethSize ?? 1.15,
      topWidth: cfg.lowerBuckTeethTopWidth ?? cfg.buckTeethTopWidth ?? 0.9,
      bottomWidth: cfg.lowerBuckTeethBottomWidth ?? cfg.buckTeethBottomWidth ?? 1.08,
      tipFlatness: cfg.lowerBuckTeethFlatness ?? cfg.buckTeethFlatness ?? 0,
    };
    const lowerFangOpts = {
      sharpness: cfg.lowerFangSharpness ?? cfg.fangSharpness ?? 0.7,
      size: cfg.lowerFangSize ?? cfg.fangSize ?? 1.0,
    };
    const lowerTeeth = buildStylizedTeethArchGroup(
      false,
      parts.lowerTeeth.scale,
      toothMat,
      gumMat,
      cfg.lowerTeethStyle ?? 'rounded',
      lowerBuckOpts,
      cfg.lowerTeethGap ?? 1.0,
      lowerFangOpts
    );
    lowerTeeth.position.set(ltx - lx, lty - ly, ltz - lz);
    applyAnchorRotation(lowerTeeth, parts.lowerTeeth.rotationDeg);
    lowerJawBone.add(lowerTeeth);
    this.lowerTeethGroup = lowerTeeth;
    this.lowerTeethRestPos.copy(lowerTeeth.position);
    this.lowerTeethRestScale.copy(lowerTeeth.scale);
    this.lowerTeethRestQuat.copy(lowerTeeth.quaternion);

    // 4. Curved / Pointed / Forked 3D Tongue parented directly to Lower_Jaw bone at its independent anchor
    const tongue = buildProceduralTongue(parts.tongue.scale, tongueMat, {
      style: cfg.tongueStyle ?? 'curved',
      tipThickness: cfg.tongueTipThickness ?? 1.0,
      width: cfg.tongueWidth ?? 1.0,
    });
    tongue.mesh.position.set(tgx - lx, tgy - ly, tgz - lz);
    applyAnchorRotation(tongue.mesh, parts.tongue.rotationDeg);
    lowerJawBone.add(tongue.mesh);
    this.tongueHandle = tongue;
    this.tongueRestScale.copy(tongue.mesh.scale);

    this.builtMouthScales = {
      cavity: [...cavScale] as [number, number, number],
      upperTeeth: [...parts.upperTeeth.scale] as [number, number, number],
      lowerTeeth: [...parts.lowerTeeth.scale] as [number, number, number],
      tongue: [...parts.tongue.scale] as [number, number, number],
    };

    this.stats.mouthInternalsSpawned = true;
  }

  private buildAnchorGizmos(anchorRoot: THREE.Group, cfg: ProceduralFaceRigSettings) {
    const group = new THREE.Group();
    group.name = 'ProceduralFaceAnchorGizmos';
    group.userData._isProceduralFaceMesh = true;
    group.visible = this.guidesVisible;
    anchorRoot.add(group);
    this.gizmosGroup = group;

    const unitCoreGeo = new THREE.SphereGeometry(0.011, 14, 12);
    const unitPinGeo = new THREE.SphereGeometry(0.0068, 12, 10);
    const unitWireGeo = new THREE.SphereGeometry(1, 16, 10);
    const unitRingGeo = new THREE.RingGeometry(0.015, 0.02, 24);
    const unitPinRingGeo = new THREE.RingGeometry(0.01, 0.014, 20);

    const makeOne = (
      id: FaceAnchorId,
      color: string,
      pos: [number, number, number],
      wireScale: [number, number, number],
      isExpressionPin = false,
      rotDeg?: [number, number, number]
    ) => {
      const root = new THREE.Group();
      root.name = `FaceGizmo_${id}`;
      root.position.set(pos[0], pos[1], pos[2]);
      applyAnchorRotation(root, rotDeg);
      root.scale.set(wireScale[0], wireScale[1], wireScale[2]);
      root.userData.faceAnchorId = id;

      const coreMat = new THREE.MeshBasicMaterial({
        color,
        depthTest: false,
        transparent: true,
        opacity: isExpressionPin ? 0.92 : 0.95,
      });
      const coreMesh = new THREE.Mesh(isExpressionPin ? unitPinGeo : unitCoreGeo, coreMat);
      coreMesh.renderOrder = isExpressionPin ? 997 : 995;
      coreMesh.userData.faceAnchorId = id;
      coreMesh.scale.set(
        1 / Math.max(0.004, wireScale[0]),
        1 / Math.max(0.004, wireScale[1]),
        1 / Math.max(0.004, wireScale[2])
      );
      root.add(coreMesh);

      const wireMat = new THREE.MeshBasicMaterial({
        color,
        wireframe: true,
        transparent: true,
        opacity: isExpressionPin ? 0.14 : 0.32,
        depthTest: false,
      });
      const wireMesh = new THREE.Mesh(unitWireGeo, wireMat);
      wireMesh.renderOrder = 994;
      wireMesh.userData.faceAnchorId = id;
      if (id === 'mouthCavity') {
        wireMesh.scale.setScalar(0.5);
      } else if (id === 'upperTeeth' || id === 'lowerTeeth' || id === 'tongue') {
        wireMesh.scale.set(0.44, 0.22, 0.40);
      }
      root.add(wireMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        side: THREE.DoubleSide,
        depthTest: false,
        transparent: true,
        opacity: 0.95,
      });
      const ringMesh = new THREE.Mesh(isExpressionPin ? unitPinRingGeo : unitRingGeo, ringMat);
      ringMesh.renderOrder = 998;
      ringMesh.visible = false;
      ringMesh.scale.copy(coreMesh.scale);
      root.add(ringMesh);

      group.add(root);
      this.gizmos.set(id, { id, root, coreMesh, wireMesh, ringMesh });
    };

    // 8 Core Rig Anchors
    const mouthParts = ensureMouthPartAnchors(cfg);
    makeOne('eyeL', FACE_ANCHOR_META[0].color, cfg.eyeL.position, [cfg.eyeL.radius, cfg.eyeL.radius, cfg.eyeL.radius], false, cfg.eyeL.rotationDeg);
    makeOne('eyeR', FACE_ANCHOR_META[1].color, cfg.eyeR.position, [cfg.eyeR.radius, cfg.eyeR.radius, cfg.eyeR.radius], false, cfg.eyeR.rotationDeg);
    makeOne('upperJawPivot', FACE_ANCHOR_META[2].color, cfg.upperJawPivot.position, [
      cfg.upperJawPivot.radius,
      cfg.upperJawPivot.radius,
      cfg.upperJawPivot.radius,
    ], false, cfg.upperJawPivot.rotationDeg);
    makeOne('lowerJawPivot', FACE_ANCHOR_META[3].color, cfg.lowerJawPivot.position, [
      cfg.lowerJawPivot.radius,
      cfg.lowerJawPivot.radius,
      cfg.lowerJawPivot.radius,
    ], false, cfg.lowerJawPivot.rotationDeg);
    makeOne('mouthCavity', FACE_ANCHOR_META[4].color, cfg.mouthCavity.position, cfg.mouthCavity.scale, false, cfg.mouthCavity.rotationDeg);
    makeOne('upperTeeth', FACE_ANCHOR_META[5].color, mouthParts.upperTeeth.position, mouthParts.upperTeeth.scale, false, mouthParts.upperTeeth.rotationDeg);
    makeOne('lowerTeeth', FACE_ANCHOR_META[6].color, mouthParts.lowerTeeth.position, mouthParts.lowerTeeth.scale, false, mouthParts.lowerTeeth.rotationDeg);
    makeOne('tongue', FACE_ANCHOR_META[7].color, mouthParts.tongue.position, mouthParts.tongue.scale, false, mouthParts.tongue.rotationDeg);

    // 14 Surface Expression Landmarks
    const lm = ensureExpressionLandmarks(cfg);
    for (const meta of EXPRESSION_LANDMARK_META) {
      const pt = lm[meta.id];
      makeOne(meta.id, meta.colorHex, pt.position, [pt.radius, pt.radius, pt.radius], true);
    }

    // Multi-selection transform pivot (stays in anchorRoot local space)
    const multiPivot = new THREE.Group();
    multiPivot.name = 'FaceGizmo_MultiPivot';
    group.add(multiPivot);
    this.multiSelectPivot = multiPivot;

    // Smooth 3D spline guide curves connecting brow triplets and 7-point lip arches
    const makeCurveLine = (color: string, pointCount: number, opacity = 0.78) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pointCount * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthTest: false,
      });
      const line = new THREE.Line(geo, mat);
      line.renderOrder = 996;
      group.add(line);
      return line;
    };

    // Thin dark double-sided ribbon companions so mouth/lip curves stay visibly darker and crisp on WebGL (where Line width is capped at 1px)
    const makeCurveRibbon = (color: string, pointCount: number, opacity = 0.92) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pointCount * 2 * 3), 3));
      const indices: number[] = [];
      for (let i = 0; i < pointCount - 1; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
      geo.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthTest: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = 995;
      mesh.userData._isProceduralFaceMesh = true;
      group.add(mesh);
      return mesh;
    };

    this.guideCurveLines = {
      browL: makeCurveLine('#C084FC', 17, 0.8),
      browR: makeCurveLine('#93C5FD', 17, 0.8),
      mouthUpper: makeCurveLine('#2E0B09', 25, 0.98),
      mouthLower: makeCurveLine('#1F0618', 25, 0.98),
      mouthUpperRibbon: makeCurveRibbon('#2E0B09', 25, 0.9),
      mouthLowerRibbon: makeCurveRibbon('#1F0618', 25, 0.9),
    };
    this.updateGuideCurveLines(cfg);
  }

  private updateGuideCurveLines(
    cfg: ProceduralFaceRigSettings,
    posedPositions?: Partial<Record<FaceExpressionLandmarkId, [number, number, number]>>
  ) {
    if (!this.guideCurveLines) return;
    const lm = ensureExpressionLandmarks(cfg);
    const getPos = (id: FaceExpressionLandmarkId): [number, number, number] =>
      posedPositions?.[id] ?? lm[id].position;
    const getPt = (id: FaceExpressionLandmarkId) => {
      const base = lm[id];
      const overridePos = posedPositions?.[id];
      return overridePos ? { position: overridePos, radius: base.radius } : base;
    };

    const writeQuad = (
      line: THREE.Line,
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number]
    ) => {
      const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const cx = 2 * p1[0] - 0.5 * (p0[0] + p2[0]);
      const cy = 2 * p1[1] - 0.5 * (p0[1] + p2[1]);
      const cz = 2 * p1[2] - 0.5 * (p0[2] + p2[2]);
      const steps = posAttr.count - 1;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const inv = 1 - u;
        posAttr.setXYZ(
          i,
          inv * inv * p0[0] + 2 * inv * u * cx + u * u * p2[0],
          inv * inv * p0[1] + 2 * inv * u * cy + u * u * p2[1],
          inv * inv * p0[2] + 2 * inv * u * cz + u * u * p2[2]
        );
      }
      posAttr.needsUpdate = true;
    };

    const writeLip = (
      line: THREE.Line,
      ribbon: THREE.Mesh,
      pts: { position: [number, number, number]; radius: number }[]
    ) => {
      const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const ribAttr = ribbon.geometry.getAttribute('position') as THREE.BufferAttribute;
      const steps = posAttr.count - 1;
      const sampled = sampleLipCurve(pts, steps);
      const count = Math.min(posAttr.count, sampled.length);
      const halfWidth = 0.00145;
      for (let i = 0; i < count; i++) {
        const cur = sampled[i];
        posAttr.setXYZ(i, cur.x, cur.y, cur.z);

        const prev = sampled[Math.max(0, i - 1)];
        const next = sampled[Math.min(count - 1, i + 1)];
        _ribbonTangent.set(next.x - prev.x, next.y - prev.y, next.z - prev.z);
        if (_ribbonTangent.lengthSq() < 1e-10) {
          _ribbonTangent.set(1, 0, 0);
        } else {
          _ribbonTangent.normalize();
        }
        _ribbonSide.crossVectors(_ribbonTangent, _ribbonFwd);
        if (_ribbonSide.lengthSq() < 1e-6) {
          _ribbonSide.crossVectors(_ribbonTangent, _ribbonUp);
        }
        _ribbonSide.normalize().multiplyScalar(halfWidth);

        const vIdx = i * 2;
        ribAttr.setXYZ(vIdx, cur.x + _ribbonSide.x, cur.y + _ribbonSide.y, cur.z + _ribbonSide.z);
        ribAttr.setXYZ(vIdx + 1, cur.x - _ribbonSide.x, cur.y - _ribbonSide.y, cur.z - _ribbonSide.z);
      }
      posAttr.needsUpdate = true;
      ribAttr.needsUpdate = true;
      ribbon.geometry.computeBoundingSphere();
    };

    writeQuad(
      this.guideCurveLines.browL,
      getPos('browInnerL'),
      getPos('browMidL'),
      getPos('browOuterL')
    );
    writeQuad(
      this.guideCurveLines.browR,
      getPos('browInnerR'),
      getPos('browMidR'),
      getPos('browOuterR')
    );
    writeLip(this.guideCurveLines.mouthUpper, this.guideCurveLines.mouthUpperRibbon, [
      getPt('mouthCornerL'),
      getPt('upperLipBackL'),
      getPt('upperLipSideL'),
      getPt('upperLipMid'),
      getPt('upperLipSideR'),
      getPt('upperLipBackR'),
      getPt('mouthCornerR'),
    ]);
    writeLip(this.guideCurveLines.mouthLower, this.guideCurveLines.mouthLowerRibbon, [
      getPt('mouthCornerL'),
      getPt('lowerLipBackL'),
      getPt('lowerLipSideL'),
      getPt('lowerLipMid'),
      getPt('lowerLipSideR'),
      getPt('lowerLipBackR'),
      getPt('mouthCornerR'),
    ]);
  }

  public setPinSculptConfig(opts: {
    group: FacePinSculptGroup | null;
    previewLayer?: 'viseme' | 'face' | null;
    previewOffsets?: FacePinOffsets | null;
    draggingId?: FaceExpressionLandmarkId | null;
  }) {
    const prevGroup = this.pinSculptGroup;
    this.pinSculptGroup = opts.group;
    this.pinSculptPreviewLayer = opts.previewLayer ?? null;
    this.pinSculptPreviewOffsets = opts.previewOffsets ?? null;
    this.pinSculptDraggingId = opts.draggingId ?? null;
    if (prevGroup !== opts.group && !opts.group && this.settings) {
      // Restore rest gizmo positions & curves when leaving Voice Pin Sculpt mode
      this.syncGizmoVisualsOnly(this.settings);
    }
    this.setGuidesVisible(this.guidesVisible, this.selectedGizmoId, Array.from(this.selectedGizmoIds));
  }

  public setPinSculptPreview(
    layer: 'viseme' | 'face' | null,
    offsets: FacePinOffsets | null,
    draggingId: FaceExpressionLandmarkId | null
  ) {
    this.pinSculptPreviewLayer = layer;
    this.pinSculptPreviewOffsets = offsets;
    this.pinSculptDraggingId = draggingId;
  }

  public setGuidesVisible(
    visible: boolean,
    selectedId: FaceAnchorId | null,
    selectedIds?: readonly FaceAnchorId[] | null
  ) {
    this.guidesVisible = visible;
    this.selectedGizmoId = selectedId;
    this.selectedGizmoIds.clear();
    if (selectedIds && selectedIds.length > 0) {
      for (let i = 0; i < selectedIds.length; i++) {
        this.selectedGizmoIds.add(selectedIds[i]);
      }
    } else if (selectedId) {
      this.selectedGizmoIds.add(selectedId);
    }

    if (this.gizmosGroup) {
      this.gizmosGroup.visible = visible;
    }
    const showWire = Boolean(this.settings?.showWireframe);
    const isolateSelected =
      Boolean(this.settings?.isolateSelectedGuide) && this.selectedGizmoIds.size > 0;
    const sculptGroup = this.pinSculptGroup;
    this.gizmos.forEach((h, id) => {
      const isPrimary = id === selectedId;
      const isSel = this.selectedGizmoIds.has(id);
      const inSculptGroup = !sculptGroup || isLandmarkInSculptGroup(id, sculptGroup);
      h.root.visible = visible && inSculptGroup && (sculptGroup ? true : !isolateSelected || isSel);
      const wireMat = h.wireMesh.material as THREE.MeshBasicMaterial;
      wireMat.opacity = isSel ? 0.44 : 0.12;
      h.wireMesh.visible = visible && inSculptGroup && isSel && showWire && !sculptGroup;
      const ringMat = h.ringMesh.material as THREE.MeshBasicMaterial;
      ringMat.color.set(isPrimary || this.selectedGizmoIds.size <= 1 ? '#FFFFFF' : '#FBBF24');
      h.ringMesh.visible = visible && inSculptGroup && isSel;
    });

    if (this.guideCurveLines) {
      if (sculptGroup) {
        this.guideCurveLines.browL.visible = visible && sculptGroup === 'brow';
        this.guideCurveLines.browR.visible = visible && sculptGroup === 'brow';
        const showMouthCurves = sculptGroup === 'mouth' || sculptGroup === 'mouthAndCheek';
        this.guideCurveLines.mouthUpper.visible = visible && showMouthCurves;
        this.guideCurveLines.mouthLower.visible = visible && showMouthCurves;
      } else {
        let hasLeftBrow = false;
        let hasRightBrow = false;
        let hasUpperLip = false;
        let hasLowerLip = false;
        this.selectedGizmoIds.forEach((sel) => {
          if (sel === 'browInnerL' || sel === 'browMidL' || sel === 'browOuterL') hasLeftBrow = true;
          if (sel === 'browInnerR' || sel === 'browMidR' || sel === 'browOuterR') hasRightBrow = true;
          const isCorner = sel === 'mouthCornerL' || sel === 'mouthCornerR';
          if (
            isCorner ||
            sel === 'upperLipBackL' ||
            sel === 'upperLipBackR' ||
            sel === 'upperLipSideL' ||
            sel === 'upperLipSideR' ||
            sel === 'upperLipMid'
          ) {
            hasUpperLip = true;
          }
          if (
            isCorner ||
            sel === 'lowerLipBackL' ||
            sel === 'lowerLipBackR' ||
            sel === 'lowerLipSideL' ||
            sel === 'lowerLipSideR' ||
            sel === 'lowerLipMid'
          ) {
            hasLowerLip = true;
          }
        });

        this.guideCurveLines.browL.visible = visible && (!isolateSelected || hasLeftBrow);
        this.guideCurveLines.browR.visible = visible && (!isolateSelected || hasRightBrow);
        this.guideCurveLines.mouthUpper.visible = visible && (!isolateSelected || hasUpperLip);
        this.guideCurveLines.mouthLower.visible = visible && (!isolateSelected || hasLowerLip);
      }
      this.guideCurveLines.mouthUpperRibbon.visible = this.guideCurveLines.mouthUpper.visible;
      this.guideCurveLines.mouthLowerRibbon.visible = this.guideCurveLines.mouthLower.visible;
    }
  }

  public getGizmoObject(id: FaceAnchorId): THREE.Object3D | null {
    return this.gizmos.get(id)?.root ?? null;
  }

  /**
   * Returns a shared pivot positioned at the centroid of `ids` in anchorRoot local space
   * for multi-pin TransformControls dragging/scaling/rotating.
   */
  public getMultiSelectGizmoObject(
    ids: readonly FaceAnchorId[],
    updatePosition = true
  ): THREE.Object3D | null {
    if (!this.multiSelectPivot || ids.length === 0) return null;
    if (updatePosition) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let count = 0;
      for (let i = 0; i < ids.length; i++) {
        const h = this.gizmos.get(ids[i]);
        if (!h) continue;
        sx += h.root.position.x;
        sy += h.root.position.y;
        sz += h.root.position.z;
        count++;
      }
      if (count === 0) return null;
      this.multiSelectPivot.position.set(sx / count, sy / count, sz / count);
      this.multiSelectPivot.quaternion.identity();
      this.multiSelectPivot.scale.set(1, 1, 1);
    }
    return this.multiSelectPivot;
  }

  public getPickableGizmoMeshes(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const isolateSelected =
      Boolean(this.settings?.isolateSelectedGuide) && this.selectedGizmoIds.size > 0;
    const sculptGroup = this.pinSculptGroup;
    this.gizmos.forEach((h, id) => {
      if (sculptGroup) {
        if (isLandmarkInSculptGroup(id, sculptGroup)) {
          out.push(h.coreMesh);
        }
      } else if (!isolateSelected || this.selectedGizmoIds.has(id) || id === this.selectedGizmoId) {
        out.push(h.coreMesh);
      }
    });
    return out;
  }

  /**
   * Lazily caches head mesh vertices and triangle index triplets in anchorRoot local space
   * so dragged expression pins can snap continuously onto the nearest point on the head surface.
   */
  private ensureHeadSurfaceCache() {
    if (this.headSurfaceReady || !this.headBone) return;
    this.headSurfaceReady = true;
    this.headSurfaceVerts = [];
    this.headSurfaceTris = null;

    const headBone = this.headBone;
    const { worldMatrixInv } = computeAnchorRootTransform(headBone, this.charRoot);
    const skinnedMeshes = collectHeadSkinnedMeshes(this.modelRoot, headBone);
    const skinnedSet = new Set<THREE.Object3D>(skinnedMeshes);

    const verts: THREE.Vector3[] = [];
    const triIndices: number[] = [];
    let minX = Infinity;
    let maxX = -Infinity;

    const ingestGeometry = (
      geom: THREE.BufferGeometry,
      meshWorld: THREE.Matrix4,
      vertexAccepted?: Uint8Array | null
    ) => {
      const pos = geom.attributes.position;
      if (!pos || pos.count === 0) return;
      _mMeshToAnchor.copy(worldMatrixInv).multiply(meshWorld);

      // Map original vertex index -> compact index inside `verts`
      const remap = new Int32Array(pos.count);
      remap.fill(-1);
      const getCompactIndex = (vi: number): number => {
        const existing = remap[vi];
        if (existing !== -1) return existing;
        _vA.set(pos.getX(vi), pos.getY(vi), pos.getZ(vi)).applyMatrix4(_mMeshToAnchor);
        const idx = verts.length;
        verts.push(_vA.clone());
        if (_vA.x < minX) minX = _vA.x;
        if (_vA.x > maxX) maxX = _vA.x;
        remap[vi] = idx;
        return idx;
      };

      const indexAttr = geom.index;
      if (indexAttr) {
        const triCount = Math.floor(indexAttr.count / 3);
        const stride = triCount > 16000 ? Math.ceil(triCount / 16000) : 1;
        for (let t = 0; t < triCount; t += stride) {
          const i0 = indexAttr.getX(t * 3);
          const i1 = indexAttr.getX(t * 3 + 1);
          const i2 = indexAttr.getX(t * 3 + 2);
          if (
            vertexAccepted &&
            !vertexAccepted[i0] &&
            !vertexAccepted[i1] &&
            !vertexAccepted[i2]
          ) {
            continue;
          }
          triIndices.push(getCompactIndex(i0), getCompactIndex(i1), getCompactIndex(i2));
        }
      } else {
        const triCount = Math.floor(pos.count / 3);
        const stride = triCount > 16000 ? Math.ceil(triCount / 16000) : 1;
        for (let t = 0; t < triCount; t += stride) {
          const i0 = t * 3;
          const i1 = i0 + 1;
          const i2 = i0 + 2;
          if (
            vertexAccepted &&
            !vertexAccepted[i0] &&
            !vertexAccepted[i1] &&
            !vertexAccepted[i2]
          ) {
            continue;
          }
          triIndices.push(getCompactIndex(i0), getCompactIndex(i1), getCompactIndex(i2));
        }
      }
    };

    for (const sm of skinnedMeshes) {
      const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup | undefined;
      const geom = orig ? orig.geometry : sm.geometry;
      const bones = orig ? orig.skeleton.bones : sm.skeleton.bones;
      const pos = geom.attributes.position;
      const sIdx = geom.attributes.skinIndex;
      const sWt = geom.attributes.skinWeight;
      if (!pos || !sIdx || !sWt) continue;

      const headIndices = new Set<number>();
      bones.forEach((b, idx) => {
        if (
          b === headBone ||
          (isDescendantOf(b, headBone) && b.name !== 'Upper_Jaw' && b.name !== 'Lower_Jaw')
        ) {
          headIndices.add(idx);
        }
      });

      const accepted = new Uint8Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        let hw = 0;
        if (headIndices.has(sIdx.getX(i))) hw += sWt.getX(i);
        if (headIndices.has(sIdx.getY(i))) hw += sWt.getY(i);
        if (headIndices.has(sIdx.getZ(i))) hw += sWt.getZ(i);
        if (headIndices.has(sIdx.getW(i))) hw += sWt.getW(i);
        if (hw >= 0.25) accepted[i] = 1;
      }

      sm.updateWorldMatrix(true, false);
      ingestGeometry(geom, sm.matrixWorld, accepted);
    }

    // Also include static sub-meshes parented directly under the head bone (strictly excluding procedural rig eyes/teeth/gizmos)
    this.modelRoot.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || skinnedSet.has(m)) return;
      if (m.userData._isProceduralFaceMesh || m.userData.faceAnchorId) return;
      if (this.anchorRoot && (obj === this.anchorRoot || isDescendantOf(obj, this.anchorRoot))) return;
      if (this.gizmosGroup && (obj === this.gizmosGroup || isDescendantOf(obj, this.gizmosGroup))) return;
      if (this.upperJawBone && (obj === this.upperJawBone || isDescendantOf(obj, this.upperJawBone))) return;
      if (this.lowerJawBone && (obj === this.lowerJawBone || isDescendantOf(obj, this.lowerJawBone))) return;
      if (!isDescendantOf(m, headBone)) return;
      m.updateWorldMatrix(true, false);
      ingestGeometry(m.geometry, m.matrixWorld, null);
    });

    this.headSurfaceVerts = verts;
    this.headSurfaceTris = triIndices.length >= 3 ? new Int32Array(triIndices) : null;
    if (verts.length >= 4 && maxX > minX) {
      this.headWidthEstimate = Math.max(0.08, maxX - minX);
    }
  }

  /**
   * Projects an anchor-space 3D point onto the nearest triangle on the character's head mesh
   * if within `maxDist`, preventing dragged expression pins from accidentally floating in air.
   */
  public snapPointToHeadSurface(
    pos: [number, number, number],
    maxDist?: number
  ): [number, number, number] {
    this.ensureHeadSurfaceCache();
    const verts = this.headSurfaceVerts;
    if (verts.length === 0) return pos;

    const px = pos[0];
    const py = pos[1];
    const pz = pos[2];
    const limit = maxDist ?? Math.max(0.12, this.headWidthEstimate * 0.85);
    const limitSq = limit * limit;

    let bestDistSq = Infinity;
    let bestX = px;
    let bestY = py;
    let bestZ = pz;

    // Pass 1: fast nearest-vertex scan to establish a tight search radius
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      const dx = v.x - px;
      const dy = v.y - py;
      const dz = v.z - pz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = v.x;
        bestY = v.y;
        bestZ = v.z;
      }
    }

    // Pass 2: exact nearest point on mesh triangles within the tight AABB bound
    const tris = this.headSurfaceTris;
    if (tris && tris.length >= 3) {
      const searchR = Math.min(limit, Math.sqrt(bestDistSq)) + 0.025;
      _triPt.set(px, py, pz);
      for (let t = 0; t < tris.length; t += 3) {
        const a = verts[tris[t]];
        const b = verts[tris[t + 1]];
        const c = verts[tris[t + 2]];

        // Quick AABB reject against current best radius
        if (
          (a.x > px + searchR && b.x > px + searchR && c.x > px + searchR) ||
          (a.x < px - searchR && b.x < px - searchR && c.x < px - searchR) ||
          (a.y > py + searchR && b.y > py + searchR && c.y > py + searchR) ||
          (a.y < py - searchR && b.y < py - searchR && c.y < py - searchR) ||
          (a.z > pz + searchR && b.z > pz + searchR && c.z > pz + searchR) ||
          (a.z < pz - searchR && b.z < pz - searchR && c.z < pz - searchR)
        ) {
          continue;
        }

        _triObj.set(a, b, c);
        _triObj.closestPointToPoint(_triPt, _triClosest);
        const dx = _triClosest.x - px;
        const dy = _triClosest.y - py;
        const dz = _triClosest.z - pz;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestX = _triClosest.x;
          bestY = _triClosest.y;
          bestZ = _triClosest.z;
        }
      }
    }

    if (bestDistSq > limitSq) return pos;
    const round4 = (n: number) => Math.round(n * 10000) / 10000;
    return [
      round4(THREE.MathUtils.clamp(bestX, -0.6, 0.6)),
      round4(THREE.MathUtils.clamp(bestY, -0.6, 0.6)),
      round4(THREE.MathUtils.clamp(bestZ, -0.6, 0.6)),
    ];
  }

  /**
   * Immediately snaps the specified surface expression pins (or all expression pins if none of `ids`
   * are expression landmarks) onto the nearest point on the character's head mesh.
   */
  public snapAnchorsToHeadMesh(
    ids: readonly FaceAnchorId[],
    symmetryX: boolean
  ): ProceduralFaceRigSettings | null {
    if (!this.settings) return null;
    const next = cloneProceduralFaceRigSettings(this.settings)!;
    const lm = ensureExpressionLandmarks(next);
    next.landmarks = lm;

    const requestedExpr = ids.filter((id): id is FaceExpressionLandmarkId =>
      isExpressionLandmarkId(id)
    );
    const targets: FaceExpressionLandmarkId[] =
      requestedExpr.length > 0 ? requestedExpr : [...EXPRESSION_LANDMARK_IDS];
    const targetSet = new Set<FaceExpressionLandmarkId>(targets);
    const handled = new Set<FaceExpressionLandmarkId>();

    for (let i = 0; i < targets.length; i++) {
      const lmId = targets[i];
      if (handled.has(lmId)) continue;
      const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === lmId);
      const cur = lm[lmId];
      const snapped = this.snapPointToHeadSurface(cur.position);

      if (symmetryX && meta?.midline) {
        snapped[0] = 0;
        lm[lmId] = { position: snapped, radius: cur.radius };
        handled.add(lmId);
      } else if (symmetryX && meta?.mirrorPair) {
        const pairId = meta.mirrorPair;
        const isLeft = lmId.endsWith('L');
        if (isLeft && snapped[0] < 0.002) snapped[0] = 0.002;
        if (!isLeft && snapped[0] > -0.002) snapped[0] = -0.002;
        lm[lmId] = { position: snapped, radius: cur.radius };
        lm[pairId] = {
          position: [-snapped[0], snapped[1], snapped[2]],
          radius: cur.radius,
        };
        handled.add(lmId);
        if (targetSet.has(pairId)) handled.add(pairId);
      } else {
        lm[lmId] = { position: snapped, radius: cur.radius };
        handled.add(lmId);
      }
    }

    this.syncGizmoVisualsOnly(next);
    return next;
  }

  /**
   * Computes the current posed anchor-space position of a surface pin (affected by active morph targets & jaw skinning,
   * strictly excluding CPU pin offsets) so 3D pin handles track open jaws & expressions without drifting.
   */
  public computePosedLandmarkBaseAnchor(id: FaceExpressionLandmarkId): [number, number, number] {
    if (!this.settings) return [0, 0, 0];
    const lm = ensureExpressionLandmarks(this.settings);
    const fallback = lm[id].position;
    let chosenBind: PinDeformMeshBinding | null = null;
    let chosenEntry: PinDeformMeshBinding['pins'][FaceExpressionLandmarkId] | undefined;
    for (let b = 0; b < this.pinDeformBindings.length; b++) {
      const bind = this.pinDeformBindings[b];
      const entry = bind.pins[id];
      if (entry && entry.refVertIdx >= 0) {
        chosenBind = bind;
        chosenEntry = entry;
        break;
      }
    }
    if (!chosenBind || !chosenEntry || chosenEntry.refVertIdx < 0) {
      return [fallback[0], fallback[1], fallback[2]];
    }

    const refIdx = chosenEntry.refVertIdx;
    const sm = chosenBind.mesh;
    const geo = sm.geometry;
    const rest = chosenBind.restPositions;
    _vPinRest.set(rest[refIdx * 3], rest[refIdx * 3 + 1], rest[refIdx * 3 + 2]);
    _vPinMorph.copy(_vPinRest);

    const morphPositions = geo.morphAttributes.position;
    const inf = sm.morphTargetInfluences;
    if (morphPositions && inf) {
      const isRel = geo.morphTargetsRelative;
      for (let m = 0; m < morphPositions.length; m++) {
        const w = inf[m];
        if (!w || Math.abs(w) < 1e-5) continue;
        const attr = morphPositions[m];
        if (isRel) {
          _vPinMorph.x += attr.getX(refIdx) * w;
          _vPinMorph.y += attr.getY(refIdx) * w;
          _vPinMorph.z += attr.getZ(refIdx) * w;
        } else {
          _vPinMorph.x += (attr.getX(refIdx) - _vPinRest.x) * w;
          _vPinMorph.y += (attr.getY(refIdx) - _vPinRest.y) * w;
          _vPinMorph.z += (attr.getZ(refIdx) - _vPinRest.z) * w;
        }
      }
    }

    const idxAttr = geo.attributes.skinIndex as THREE.BufferAttribute | undefined;
    const wtAttr = geo.attributes.skinWeight as THREE.BufferAttribute | undefined;
    const skel = sm.skeleton;
    if (idxAttr && wtAttr && skel && skel.bones.length > 0 && skel.boneInverses.length > 0) {
      _vPinBind.copy(_vPinMorph).applyMatrix4(sm.bindMatrix);
      _vPinAccum.set(0, 0, 0);
      const bIdx = [idxAttr.getX(refIdx), idxAttr.getY(refIdx), idxAttr.getZ(refIdx), idxAttr.getW(refIdx)];
      const bWt = [wtAttr.getX(refIdx), wtAttr.getY(refIdx), wtAttr.getZ(refIdx), wtAttr.getW(refIdx)];
      let totalW = 0;
      for (let k = 0; k < 4; k++) {
        const w = bWt[k];
        if (w <= 1e-6) continue;
        const bi = bIdx[k];
        const bone = skel.bones[bi];
        const inv = skel.boneInverses[bi];
        if (!bone || !inv) continue;
        _mPinBoneSkin.multiplyMatrices(bone.matrixWorld, inv);
        _vPinSkinned.copy(_vPinBind).applyMatrix4(_mPinBoneSkin);
        _vPinAccum.addScaledVector(_vPinSkinned, w);
        totalW += w;
      }
      if (totalW > 1e-5) {
        _mPinBindInv.copy(sm.bindMatrix).invert();
        _vPinSkinned.copy(_vPinAccum).applyMatrix4(_mPinBindInv);
      } else {
        _vPinSkinned.copy(_vPinMorph);
      }
    } else {
      _vPinSkinned.copy(_vPinMorph);
    }

    _vPinSkinned.applyMatrix4(chosenBind.meshToAnchor);
    return [
      _vPinSkinned.x + chosenEntry.refOffsetAnchor[0],
      _vPinSkinned.y + chosenEntry.refOffsetAnchor[1],
      _vPinSkinned.z + chosenEntry.refOffsetAnchor[2],
    ];
  }

  /**
   * Reads a dragged pin handle's live position during Voice Pin Sculpting relative to the current posed surface
   * and returns the updated FacePinOffsets map (preserving offsets for other pins and mirroring across X if symmetryX).
   */
  public readPinOffsetsFromGizmoDrag(
    id: FaceExpressionLandmarkId,
    symmetryX: boolean,
    currentOffsets?: FacePinOffsets | null
  ): FacePinOffsets | undefined {
    const handle = this.gizmos.get(id);
    if (!handle || !this.settings) return cloneFacePinOffsets(currentOffsets);

    this.headBone?.updateMatrixWorld(true);
    const base = this.computePosedLandmarkBaseAnchor(id);
    const other = this.lastOtherLayerPinOffsets[id];
    const ox = other ? other[0] : 0;
    const oy = other ? other[1] : 0;
    const oz = other ? other[2] : 0;

    const round4 = (n: number) => Math.round(n * 10000) / 10000;
    let dx = round4(THREE.MathUtils.clamp(handle.root.position.x - base[0] - ox, -0.35, 0.35));
    const dy = round4(THREE.MathUtils.clamp(handle.root.position.y - base[1] - oy, -0.35, 0.35));
    const dz = round4(THREE.MathUtils.clamp(handle.root.position.z - base[2] - oz, -0.35, 0.35));

    const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === id);
    if (symmetryX && meta?.midline) {
      dx = 0;
    }

    const next: FacePinOffsets = { ...(currentOffsets ?? {}) };
    next[id] = [dx, dy, dz];
    if (symmetryX && meta?.mirrorPair) {
      next[meta.mirrorPair] = [-dx, dy, dz];
    }
    return cloneFacePinOffsets(next);
  }

  /**
   * Reads back the dragged/scaled gizmo root transform into a new ProceduralFaceRigSettings,
   * automatically applying nearest-surface mesh snap (for expression pins) and X-axis mirroring when enabled.
   */
  public readSettingsFromGizmoDrag(
    id: FaceAnchorId,
    symmetryX: boolean,
    snapToMesh = false
  ): ProceduralFaceRigSettings | null {
    if (!this.settings) return null;
    const handle = this.gizmos.get(id);
    if (!handle) return null;

    const next = cloneProceduralFaceRigSettings(this.settings)!;
    next.landmarks = ensureExpressionLandmarks(next);
    const p = handle.root.position;
    const s = handle.root.scale;
    const round4 = (n: number) => Math.round(n * 10000) / 10000;
    const normDeg = (rad: number): number => {
      let d = THREE.MathUtils.radToDeg(rad);
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      const r = Math.round(d * 10) / 10;
      return Math.abs(r) < 0.05 ? 0 : r;
    };
    _eTmp.setFromQuaternion(handle.root.quaternion, 'XYZ');
    const rotDeg: [number, number, number] = [
      normDeg(_eTmp.x),
      normDeg(_eTmp.y),
      normDeg(_eTmp.z),
    ];
    const hasRot = rotDeg[0] !== 0 || rotDeg[1] !== 0 || rotDeg[2] !== 0;
    let pos: [number, number, number] = [
      round4(THREE.MathUtils.clamp(p.x, -0.6, 0.6)),
      round4(THREE.MathUtils.clamp(p.y, -0.6, 0.6)),
      round4(THREE.MathUtils.clamp(p.z, -0.6, 0.6)),
    ];

    if (id === 'eyeL' || id === 'eyeR') {
      const avgR = round4(
        THREE.MathUtils.clamp((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, 0.008, 0.16)
      );
      if (id === 'eyeL') {
        if (symmetryX && pos[0] < 0.004) pos[0] = 0.004;
        next.eyeL = { position: pos, radius: avgR, ...(hasRot ? { rotationDeg: rotDeg } : {}) };
        if (symmetryX) {
          next.eyeR = {
            position: [-pos[0], pos[1], pos[2]],
            radius: avgR,
            ...(hasRot ? { rotationDeg: mirrorAnchorRotationX(rotDeg) } : {}),
          };
        }
      } else {
        if (symmetryX && pos[0] > -0.004) pos[0] = -0.004;
        next.eyeR = { position: pos, radius: avgR, ...(hasRot ? { rotationDeg: rotDeg } : {}) };
        if (symmetryX) {
          next.eyeL = {
            position: [-pos[0], pos[1], pos[2]],
            radius: avgR,
            ...(hasRot ? { rotationDeg: mirrorAnchorRotationX(rotDeg) } : {}),
          };
        }
      }
    } else if (id === 'upperJawPivot') {
      const avgR = round4(
        THREE.MathUtils.clamp((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, 0.02, 0.45)
      );
      if (symmetryX) pos[0] = 0;
      next.upperJawPivot = { position: pos, radius: avgR, ...(hasRot ? { rotationDeg: rotDeg } : {}) };
    } else if (id === 'lowerJawPivot') {
      const avgR = round4(
        THREE.MathUtils.clamp((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, 0.02, 0.5)
      );
      if (symmetryX) pos[0] = 0;
      next.lowerJawPivot = { position: pos, radius: avgR, ...(hasRot ? { rotationDeg: rotDeg } : {}) };
    } else if (id === 'mouthCavity' || id === 'upperTeeth' || id === 'lowerTeeth' || id === 'tongue') {
      if (symmetryX && id === 'mouthCavity') pos[0] = 0;
      const boxAnchor: MouthCavityAnchor = {
        position: pos,
        scale: [
          round4(THREE.MathUtils.clamp(Math.abs(s.x), 0.012, 0.35)),
          round4(THREE.MathUtils.clamp(Math.abs(s.y), 0.01, 0.28)),
          round4(THREE.MathUtils.clamp(Math.abs(s.z), 0.012, 0.35)),
        ],
        ...(hasRot ? { rotationDeg: rotDeg } : {}),
      };
      if (id === 'mouthCavity') next.mouthCavity = boxAnchor;
      else if (id === 'upperTeeth') next.upperTeeth = boxAnchor;
      else if (id === 'lowerTeeth') next.lowerTeeth = boxAnchor;
      else next.tongue = boxAnchor;
    } else {
      // Expression surface landmark (brows, mouth curve, nostrils, cheeks)
      const lmId = id as FaceExpressionLandmarkId;
      const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === lmId);
      const avgR = round4(
        THREE.MathUtils.clamp((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3, 0.012, 0.22)
      );
      if (snapToMesh) {
        pos = this.snapPointToHeadSurface(pos);
      }
      if (meta?.midline && symmetryX) {
        pos[0] = 0;
      } else if (symmetryX && meta?.mirrorPair) {
        const isLeft = lmId.endsWith('L');
        if (isLeft && pos[0] < 0.002) pos[0] = 0.002;
        if (!isLeft && pos[0] > -0.002) pos[0] = -0.002;
      }
      next.landmarks[lmId] = { position: pos, radius: avgR };
      if (symmetryX && meta?.mirrorPair) {
        next.landmarks[meta.mirrorPair] = {
          position: [-pos[0], pos[1], pos[2]],
          radius: avgR,
        };
      }
    }

    // Do not overwrite the actively dragged handle's root transform during free drag so TransformControls stays silky-smooth
    this.syncGizmoVisualsOnly(next, snapToMesh ? null : id);
    return next;
  }

  /**
   * Applies the multi-selection pivot transform (translate / rotate / scale around `pivotStartPos`)
   * to all selected facial anchors cleanly, honoring X Mirror and nearest-surface mesh snap.
   */
  public readSettingsFromMultiGizmoDrag(
    selectedIds: readonly FaceAnchorId[],
    baseSettings: ProceduralFaceRigSettings,
    pivotStartPos: THREE.Vector3,
    symmetryX: boolean,
    snapToMesh = false
  ): ProceduralFaceRigSettings | null {
    if (!this.multiSelectPivot || selectedIds.length === 0) return null;

    const next = cloneProceduralFaceRigSettings(baseSettings)!;
    next.landmarks = ensureExpressionLandmarks(next);
    const baseLandmarks = ensureExpressionLandmarks(baseSettings);
    const baseMouthParts = ensureMouthPartAnchors(baseSettings);
    const nextMouthParts = ensureMouthPartAnchors(next);
    next.upperTeeth = nextMouthParts.upperTeeth;
    next.lowerTeeth = nextMouthParts.lowerTeeth;
    next.tongue = nextMouthParts.tongue;

    _multiDelta.copy(this.multiSelectPivot.position).sub(pivotStartPos);
    _multiQuat.copy(this.multiSelectPivot.quaternion);
    _multiScale.copy(this.multiSelectPivot.scale);
    const avgScale = THREE.MathUtils.clamp(
      (Math.abs(_multiScale.x) + Math.abs(_multiScale.y) + Math.abs(_multiScale.z)) / 3,
      0.25,
      4.0
    );

    const round4 = (n: number) => Math.round(n * 10000) / 10000;
    const transformPos = (basePos: [number, number, number]): [number, number, number] => {
      _multiRel.set(
        (basePos[0] - pivotStartPos.x) * _multiScale.x,
        (basePos[1] - pivotStartPos.y) * _multiScale.y,
        (basePos[2] - pivotStartPos.z) * _multiScale.z
      );
      _multiRel.applyQuaternion(_multiQuat);
      return [
        round4(THREE.MathUtils.clamp(pivotStartPos.x + _multiRel.x + _multiDelta.x, -0.6, 0.6)),
        round4(THREE.MathUtils.clamp(pivotStartPos.y + _multiRel.y + _multiDelta.y, -0.6, 0.6)),
        round4(THREE.MathUtils.clamp(pivotStartPos.z + _multiRel.z + _multiDelta.z, -0.6, 0.6)),
      ];
    };

    const selSet = new Set<FaceAnchorId>(selectedIds);
    const handled = new Set<FaceAnchorId>();

    for (let i = 0; i < selectedIds.length; i++) {
      const id = selectedIds[i];
      if (handled.has(id)) continue;

      if (id === 'eyeL' || id === 'eyeR') {
        const bothSelected = selSet.has('eyeL') && selSet.has('eyeR');
        if (symmetryX && bothSelected) {
          const pL = transformPos(baseSettings.eyeL.position);
          const pR = transformPos(baseSettings.eyeR.position);
          const absX = Math.max(0.004, round4((Math.abs(pL[0]) + Math.abs(pR[0])) * 0.5));
          const avgY = round4((pL[1] + pR[1]) * 0.5);
          const avgZ = round4((pL[2] + pR[2]) * 0.5);
          const baseR = (baseSettings.eyeL.radius + baseSettings.eyeR.radius) * 0.5;
          const r = round4(THREE.MathUtils.clamp(baseR * avgScale, 0.008, 0.16));
          next.eyeL = { ...next.eyeL, position: [absX, avgY, avgZ], radius: r };
          next.eyeR = { ...next.eyeR, position: [-absX, avgY, avgZ], radius: r };
          handled.add('eyeL');
          handled.add('eyeR');
        } else if (id === 'eyeL') {
          const p = transformPos(baseSettings.eyeL.position);
          if (symmetryX && p[0] < 0.004) p[0] = 0.004;
          const r = round4(THREE.MathUtils.clamp(baseSettings.eyeL.radius * avgScale, 0.008, 0.16));
          next.eyeL = { ...next.eyeL, position: p, radius: r };
          if (symmetryX) {
            next.eyeR = { ...next.eyeR, position: [-p[0], p[1], p[2]], radius: r };
            handled.add('eyeR');
          }
          handled.add('eyeL');
        } else {
          const p = transformPos(baseSettings.eyeR.position);
          if (symmetryX && p[0] > -0.004) p[0] = -0.004;
          const r = round4(THREE.MathUtils.clamp(baseSettings.eyeR.radius * avgScale, 0.008, 0.16));
          next.eyeR = { ...next.eyeR, position: p, radius: r };
          if (symmetryX) {
            next.eyeL = { ...next.eyeL, position: [-p[0], p[1], p[2]], radius: r };
            handled.add('eyeL');
          }
          handled.add('eyeR');
        }
      } else if (id === 'upperJawPivot') {
        const p = transformPos(baseSettings.upperJawPivot.position);
        if (symmetryX) p[0] = 0;
        const r = round4(THREE.MathUtils.clamp(baseSettings.upperJawPivot.radius * avgScale, 0.02, 0.45));
        next.upperJawPivot = { ...next.upperJawPivot, position: p, radius: r };
        handled.add(id);
      } else if (id === 'lowerJawPivot') {
        const p = transformPos(baseSettings.lowerJawPivot.position);
        if (symmetryX) p[0] = 0;
        const r = round4(THREE.MathUtils.clamp(baseSettings.lowerJawPivot.radius * avgScale, 0.02, 0.5));
        next.lowerJawPivot = { ...next.lowerJawPivot, position: p, radius: r };
        handled.add(id);
      } else if (id === 'mouthCavity' || id === 'upperTeeth' || id === 'lowerTeeth' || id === 'tongue') {
        const src =
          id === 'mouthCavity'
            ? baseSettings.mouthCavity
            : id === 'upperTeeth'
              ? baseMouthParts.upperTeeth
              : id === 'lowerTeeth'
                ? baseMouthParts.lowerTeeth
                : baseMouthParts.tongue;
        const p = transformPos(src.position);
        if (symmetryX && id === 'mouthCavity') p[0] = 0;
        const boxAnchor: MouthCavityAnchor = {
          ...src,
          position: p,
          scale: [
            round4(THREE.MathUtils.clamp(src.scale[0] * Math.abs(_multiScale.x), 0.012, 0.35)),
            round4(THREE.MathUtils.clamp(src.scale[1] * Math.abs(_multiScale.y), 0.01, 0.28)),
            round4(THREE.MathUtils.clamp(src.scale[2] * Math.abs(_multiScale.z), 0.012, 0.35)),
          ],
        };
        if (id === 'mouthCavity') next.mouthCavity = boxAnchor;
        else if (id === 'upperTeeth') next.upperTeeth = boxAnchor;
        else if (id === 'lowerTeeth') next.lowerTeeth = boxAnchor;
        else next.tongue = boxAnchor;
        handled.add(id);
      } else {
        const lmId = id as FaceExpressionLandmarkId;
        const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === lmId);
        const pairId = meta?.mirrorPair;
        const bothSelected = Boolean(pairId && selSet.has(pairId));

        if (symmetryX && pairId && bothSelected) {
          const leftId: FaceExpressionLandmarkId = lmId.endsWith('L') ? lmId : pairId;
          const rightId: FaceExpressionLandmarkId = lmId.endsWith('L') ? pairId : lmId;
          const pL = transformPos(baseLandmarks[leftId].position);
          const pR = transformPos(baseLandmarks[rightId].position);
          let avgPos: [number, number, number] = [
            Math.max(0.002, round4((Math.abs(pL[0]) + Math.abs(pR[0])) * 0.5)),
            round4((pL[1] + pR[1]) * 0.5),
            round4((pL[2] + pR[2]) * 0.5),
          ];
          if (snapToMesh) {
            avgPos = this.snapPointToHeadSurface(avgPos);
            if (avgPos[0] < 0.002) avgPos[0] = 0.002;
          }
          const baseR = (baseLandmarks[leftId].radius + baseLandmarks[rightId].radius) * 0.5;
          const r = round4(THREE.MathUtils.clamp(baseR * avgScale, 0.012, 0.22));
          next.landmarks[leftId] = { position: avgPos, radius: r };
          next.landmarks[rightId] = { position: [-avgPos[0], avgPos[1], avgPos[2]], radius: r };
          handled.add(leftId);
          handled.add(rightId);
        } else {
          let p = transformPos(baseLandmarks[lmId].position);
          if (snapToMesh) {
            p = this.snapPointToHeadSurface(p);
          }
          if (symmetryX && meta?.midline) {
            p[0] = 0;
          } else if (symmetryX && pairId) {
            const isLeft = lmId.endsWith('L');
            if (isLeft && p[0] < 0.002) p[0] = 0.002;
            if (!isLeft && p[0] > -0.002) p[0] = -0.002;
          }
          const r = round4(THREE.MathUtils.clamp(baseLandmarks[lmId].radius * avgScale, 0.012, 0.22));
          next.landmarks[lmId] = { position: p, radius: r };
          handled.add(lmId);
          if (symmetryX && pairId) {
            next.landmarks[pairId] = { position: [-p[0], p[1], p[2]], radius: r };
            handled.add(pairId);
          }
        }
      }
    }

    this.syncGizmoVisualsOnly(next);
    return next;
  }

  /**
   * Lightweight live visual sync while dragging (moves/rotates/scales eyes, teeth, tongue, mouth cavity
   * & spline curves immediately without rebuilding SkinnedMesh buffers on every pixel of pointer drag).
   */
  public syncGizmoVisualsOnly(cfg: ProceduralFaceRigSettings, skipMoveId?: FaceAnchorId | null) {
    const syncOne = (
      id: FaceAnchorId,
      pos: [number, number, number],
      sc: [number, number, number],
      rotDeg?: [number, number, number]
    ) => {
      const h = this.gizmos.get(id);
      if (!h) return;
      if (id !== skipMoveId) {
        h.root.position.set(pos[0], pos[1], pos[2]);
        applyAnchorRotation(h.root, rotDeg);
        h.root.scale.set(sc[0], sc[1], sc[2]);
      }
      h.coreMesh.scale.set(
        1 / Math.max(0.004, sc[0]),
        1 / Math.max(0.004, sc[1]),
        1 / Math.max(0.004, sc[2])
      );
      h.ringMesh.scale.copy(h.coreMesh.scale);
    };
    syncOne('eyeL', cfg.eyeL.position, [cfg.eyeL.radius, cfg.eyeL.radius, cfg.eyeL.radius], cfg.eyeL.rotationDeg);
    syncOne('eyeR', cfg.eyeR.position, [cfg.eyeR.radius, cfg.eyeR.radius, cfg.eyeR.radius], cfg.eyeR.rotationDeg);
    syncOne(
      'upperJawPivot',
      cfg.upperJawPivot.position,
      [cfg.upperJawPivot.radius, cfg.upperJawPivot.radius, cfg.upperJawPivot.radius],
      cfg.upperJawPivot.rotationDeg
    );
    syncOne(
      'lowerJawPivot',
      cfg.lowerJawPivot.position,
      [cfg.lowerJawPivot.radius, cfg.lowerJawPivot.radius, cfg.lowerJawPivot.radius],
      cfg.lowerJawPivot.rotationDeg
    );
    const mouthParts = ensureMouthPartAnchors(cfg);
    syncOne('mouthCavity', cfg.mouthCavity.position, cfg.mouthCavity.scale, cfg.mouthCavity.rotationDeg);
    syncOne('upperTeeth', mouthParts.upperTeeth.position, mouthParts.upperTeeth.scale, mouthParts.upperTeeth.rotationDeg);
    syncOne('lowerTeeth', mouthParts.lowerTeeth.position, mouthParts.lowerTeeth.scale, mouthParts.lowerTeeth.rotationDeg);
    syncOne('tongue', mouthParts.tongue.position, mouthParts.tongue.scale, mouthParts.tongue.rotationDeg);

    if (!this.pinSculptGroup) {
      const lm = ensureExpressionLandmarks(cfg);
      for (const meta of EXPRESSION_LANDMARK_META) {
        const pt = lm[meta.id];
        syncOne(meta.id, pt.position, [pt.radius, pt.radius, pt.radius]);
      }
      this.updateGuideCurveLines(cfg);
    }

    for (const eye of this.eyeAssemblies) {
      const src = eye.side === 'L' ? cfg.eyeL : cfg.eyeR;
      eye.anchorGroup.position.set(src.position[0], src.position[1], src.position[2]);
      applyAnchorRotation(eye.anchorGroup, src.rotationDeg);
      eye.anchorGroup.scale.setScalar(Math.max(0.005, src.radius));
    }

    const built = this.builtMouthScales;
    if (this.mouthCavityGroup) {
      this.mouthCavityGroup.position.set(
        cfg.mouthCavity.position[0],
        cfg.mouthCavity.position[1],
        cfg.mouthCavity.position[2]
      );
      applyAnchorRotation(this.mouthCavityGroup, cfg.mouthCavity.rotationDeg);
      if (built) {
        this.mouthCavityGroup.scale.set(
          cfg.mouthCavity.scale[0] / Math.max(0.005, built.cavity[0]),
          cfg.mouthCavity.scale[1] / Math.max(0.005, built.cavity[1]),
          cfg.mouthCavity.scale[2] / Math.max(0.005, built.cavity[2])
        );
      }
    }
    const [ux, uy, uz] = cfg.upperJawPivot.position;
    if (this.upperTeethGroup) {
      this.upperTeethGroup.position.set(
        mouthParts.upperTeeth.position[0] - ux,
        mouthParts.upperTeeth.position[1] - uy,
        mouthParts.upperTeeth.position[2] - uz
      );
      applyAnchorRotation(this.upperTeethGroup, mouthParts.upperTeeth.rotationDeg);
      if (built) {
        this.upperTeethGroup.scale.set(
          mouthParts.upperTeeth.scale[0] / Math.max(0.005, built.upperTeeth[0]),
          mouthParts.upperTeeth.scale[1] / Math.max(0.005, built.upperTeeth[1]),
          mouthParts.upperTeeth.scale[2] / Math.max(0.005, built.upperTeeth[2])
        );
      }
      this.upperTeethRestPos.copy(this.upperTeethGroup.position);
      this.upperTeethRestScale.copy(this.upperTeethGroup.scale);
      this.upperTeethRestQuat.copy(this.upperTeethGroup.quaternion);
    }
    const [lx, ly, lz] = cfg.lowerJawPivot.position;
    if (this.lowerTeethGroup) {
      this.lowerTeethGroup.position.set(
        mouthParts.lowerTeeth.position[0] - lx,
        mouthParts.lowerTeeth.position[1] - ly,
        mouthParts.lowerTeeth.position[2] - lz
      );
      applyAnchorRotation(this.lowerTeethGroup, mouthParts.lowerTeeth.rotationDeg);
      if (built) {
        this.lowerTeethGroup.scale.set(
          mouthParts.lowerTeeth.scale[0] / Math.max(0.005, built.lowerTeeth[0]),
          mouthParts.lowerTeeth.scale[1] / Math.max(0.005, built.lowerTeeth[1]),
          mouthParts.lowerTeeth.scale[2] / Math.max(0.005, built.lowerTeeth[2])
        );
      }
      this.lowerTeethRestPos.copy(this.lowerTeethGroup.position);
      this.lowerTeethRestScale.copy(this.lowerTeethGroup.scale);
      this.lowerTeethRestQuat.copy(this.lowerTeethGroup.quaternion);
    }
    if (this.tongueHandle) {
      this.tongueHandle.mesh.position.set(
        mouthParts.tongue.position[0] - lx,
        mouthParts.tongue.position[1] - ly,
        mouthParts.tongue.position[2] - lz
      );
      applyAnchorRotation(this.tongueHandle.mesh, mouthParts.tongue.rotationDeg);
      if (built) {
        this.tongueHandle.mesh.scale.set(
          mouthParts.tongue.scale[0] / Math.max(0.005, built.tongue[0]),
          mouthParts.tongue.scale[1] / Math.max(0.005, built.tongue[1]),
          mouthParts.tongue.scale[2] / Math.max(0.005, built.tongue[2])
        );
      }
      this.tongueRestScale.copy(this.tongueHandle.mesh.scale);
    }
  }

  /**
   * Runtime per-frame update:
   * - Drives Lower_Jaw (primary open/close) & Upper_Jaw (subtle emphatic lift)
   * - Drives procedural Eye_L/Eye_R gaze tracking (camera/target/manual with clamped yaw/pitch)
   * - Drives automatic periodic 2–5s blinking & eyelid squint/wide
   * - Drives lightweight vertex-wave tongue deformation synced to phonemes/visemes
   */
  public update(
    dt: number,
    viseme: SpeechVisemeFrame | null,
    face: FaceParams | null,
    extra?: {
      lookYaw?: number;
      lookPitch?: number;
      externalBlinkT?: number;
      autoBlinkOverride?: boolean;
      cameraWorldPos?: THREE.Vector3 | null;
    }
  ) {
    if (!this.settings || !this.settings.enabled || !this.anchorRoot) return;
    const safeDt = Math.min(Math.max(dt, 0.001), 0.1);
    this.elapsed += safeDt;

    if (extra?.cameraWorldPos) {
      this.cameraWorldPos.copy(extra.cameraWorldPos);
      this.hasCameraWorldPos = true;
    }

    // Billboard selected gizmo halo rings toward camera
    if (this.guidesVisible && this.hasCameraWorldPos && this.selectedGizmoIds.size > 0) {
      this.selectedGizmoIds.forEach((id) => {
        const sel = this.gizmos.get(id);
        if (sel) sel.ringMesh.lookAt(this.cameraWorldPos);
      });
    }

    const cfg = this.settings;
    const tp = this.testPose;
    const useTestPose = Boolean(tp && (tp.active || tp.talkWave));

    // 1. Periodic 2–5s Blink Controller
    let blinkClose = 0;
    const autoBlinkEnabled =
      extra?.autoBlinkOverride !== undefined ? extra.autoBlinkOverride : cfg.autoBlink;
    if (autoBlinkEnabled) {
      if (this.blinkTimer < 0 && this.elapsed >= this.nextBlinkAt) {
        this.blinkTimer = 0;
        // Randomized natural interval between 2.0 and 5.0 seconds
        const pseudoRand = Math.abs(Math.sin(this.elapsed * 12.9898 + 4.1414) * 43758.5453) % 1;
        this.nextBlinkAt = this.elapsed + 2.0 + pseudoRand * 3.0;
      }
    }
    if (this.blinkTimer >= 0) {
      this.blinkTimer += safeDt;
      const closeDur = 0.068;
      const holdDur = 0.024;
      const openDur = 0.11;
      if (this.blinkTimer < closeDur) {
        blinkClose = smoothstep(0, closeDur, this.blinkTimer);
      } else if (this.blinkTimer < closeDur + holdDur) {
        blinkClose = 1;
      } else if (this.blinkTimer < closeDur + holdDur + openDur) {
        blinkClose = 1 - smoothstep(0, openDur, this.blinkTimer - closeDur - holdDur);
      } else {
        this.blinkTimer = -1;
        blinkClose = 0;
      }
    }
    if (extra?.externalBlinkT && extra.externalBlinkT > blinkClose) {
      blinkClose = THREE.MathUtils.clamp(extra.externalBlinkT, 0, 1);
    }

    // 2. Resolve Jaw Open, Jaw Close (M/B/P & Rest Close), Upper Jaw Lift, Tongue Targets, Eye Open & Gaze
    const maxLowerRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(cfg.lowerJawMaxDeg ?? 28, 6, 55));
    const maxUpperRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(cfg.upperJawMaxDeg ?? 8, 0, 24));
    const maxCloseRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(cfg.jawCloseMaxDeg ?? 20, 0, 45));
    const closeLiftNorm = THREE.MathUtils.clamp(cfg.jawCloseLift ?? 0.35, 0, 1.8);
    const closeRest = THREE.MathUtils.clamp(cfg.restMouthClose ?? 0, 0, 1);

    const normalizedFace = face ? normalizeFaceParams(face) : null;
    let targetLowerNorm = 0;
    let targetUpperNorm = 0;
    let targetMouthClose = closeRest;
    let targetJawForward = 0;
    let targetUpperOpen = normalizedFace ? normalizedFace.upperLidOpen : 1;
    let targetLowerOpen = normalizedFace ? normalizedFace.lowerLidOpen : 1;
    let targetEyelidAngle = normalizedFace ? normalizedFace.eyelidAngle : 0;
    let targetTongueTip = 0;
    let targetTongueLift = 0;
    let targetTongueOut = 0;
    let targetTongueFlatten = 0;
    let targetTongueWidth = 0;
    let targetTongueRootWidth = 0;
    let targetTongueTipWidth = 0;
    let targetTongueSize = 0;
    let speechEnergy = 0;

    let manualYaw = THREE.MathUtils.clamp((extra?.lookYaw ?? 0) + (face?.eyeYaw ?? 0), -1, 1);
    let manualPitch = THREE.MathUtils.clamp((extra?.lookPitch ?? 0) + (face?.eyePitch ?? 0), -1, 1);
    let forceManualGaze = false;

    let activeExpressionFace: FaceParams | null = face;

    if (useTestPose && tp) {
      const fallbackTest = normalizeFaceParams({
        ...DEFAULT_FACE,
        eyeOpen: tp.eyeOpen,
        eyeSquint: tp.eyeSquint ?? 0,
      });
      targetUpperOpen =
        tp.upperLidOpen !== undefined
          ? THREE.MathUtils.clamp(tp.upperLidOpen, 0, 1.5)
          : fallbackTest.upperLidOpen;
      targetLowerOpen =
        tp.lowerLidOpen !== undefined
          ? THREE.MathUtils.clamp(tp.lowerLidOpen, 0, 1.5)
          : fallbackTest.lowerLidOpen;
      targetEyelidAngle =
        tp.eyelidAngle !== undefined
          ? THREE.MathUtils.clamp(tp.eyelidAngle, -1, 1)
          : 0;

      activeExpressionFace = {
        ...DEFAULT_FACE,
        eyeOpen: (targetUpperOpen + targetLowerOpen) * 0.5,
        eyeSquint: tp.eyeSquint ?? 0,
        upperLidOpen: targetUpperOpen,
        lowerLidOpen: targetLowerOpen,
        eyelidAngle: targetEyelidAngle,
        eyeYaw: tp.eyeYaw,
        eyePitch: tp.eyePitch,
        browInner: tp.browInner ?? 0,
        browMid: tp.browMid ?? 0,
        browOuter: tp.browOuter ?? 0,
        mouthCornerY: tp.mouthCornerY ?? 0,
        mouthWidth: tp.mouthWidth ?? 0,
        upperLipLift: tp.upperLipLift ?? 0,
        lowerLipDrop: tp.lowerLipDrop ?? 0,
        mouthClose: tp.mouthClose ?? 0,
        cheekPuff: tp.cheekPuff ?? 0,
        nostrilFlare: tp.nostrilFlare ?? 0,
        attachMouth: tp.attachMouth !== false,
      };
      if (tp.talkWave) {
        const t = this.elapsed;
        const syll = Math.max(0, Math.sin(t * 7.2) * 0.55 + Math.sin(t * 11.4 + 0.9) * 0.45);
        targetLowerNorm = syll < 0.12 ? 0 : THREE.MathUtils.clamp(syll * 0.96, 0, 1);
        targetUpperNorm = THREE.MathUtils.clamp(Math.max(0, syll - 0.35) * 1.1, 0, 1);
        const waveClose = syll < 0.14 ? (1 - syll / 0.14) * 0.92 : 0;
        const restYield = 1 - THREE.MathUtils.clamp(targetLowerNorm * 3.5, 0, 1);
        targetMouthClose = Math.max(waveClose, closeRest * restYield);
        targetTongueTip = 0;
        targetTongueOut = 0;
        targetTongueFlatten = 0;
        speechEnergy = targetLowerNorm;
      } else {
        targetLowerNorm = THREE.MathUtils.clamp(tp.lowerJawOpen, 0, 1.3);
        targetUpperNorm = THREE.MathUtils.clamp(tp.upperJawLift, 0, 1.3);
        const explicitClose = THREE.MathUtils.clamp(tp.mouthClose ?? 0, 0, 1);
        const restYield = 1 - THREE.MathUtils.clamp(targetLowerNorm * 3.5, 0, 1);
        targetMouthClose = Math.max(explicitClose, closeRest * restYield);
        targetTongueTip = THREE.MathUtils.clamp(tp.tongueTip, -1, 1);
        targetTongueLift = THREE.MathUtils.clamp(tp.tongueLift, -1, 1);
        targetTongueOut = THREE.MathUtils.clamp(tp.tongueOut, -1, 1);
        targetTongueFlatten = Math.max(0, -targetTongueLift) * 0.8;
        manualYaw = THREE.MathUtils.clamp(tp.eyeYaw, -1, 1);
        manualPitch = THREE.MathUtils.clamp(tp.eyePitch, -1, 1);
        forceManualGaze = Math.abs(manualYaw) > 0.02 || Math.abs(manualPitch) > 0.02;
      }
    } else if (viseme) {
      const intensity = THREE.MathUtils.clamp(viseme.mouthIntensity ?? 1, 0.15, 1.5);
      const visClose = THREE.MathUtils.clamp(viseme.close ?? 0, 0, 1);
      const closeFade = Math.max(0, 1 - visClose * 0.85);
      const openAh = THREE.MathUtils.clamp(viseme.openAh ?? 0, 0, 1.4);
      const roundOo = THREE.MathUtils.clamp(viseme.roundOo ?? 0, 0, 1.4);
      const wideEe = THREE.MathUtils.clamp(viseme.wideEe ?? 0, 0, 1.4);
      const smile = THREE.MathUtils.clamp(viseme.smile ?? 0, 0, 1.4);
      const snarl = THREE.MathUtils.clamp(viseme.snarl ?? 0, -1, 1);
      const teeth = THREE.MathUtils.clamp(viseme.teeth ?? 0, 0, 1.4);
      const upperCurve = THREE.MathUtils.clamp(viseme.upperMouthCurve ?? 0, -1, 1.3);
      const mouthFunnelO = THREE.MathUtils.clamp(viseme.mouthFunnelO ?? 0, 0, 1.2);
      const energy = THREE.MathUtils.clamp(viseme.energy ?? 0, 0, 1);

      const directJaw =
        typeof viseme.jawBoneAmount === 'number' && viseme.useDirectMorphs
          ? viseme.jawBoneAmount
          : null;

      // Explicit open/funnel/teeth channels still move the jaw even if visClose is non-zero (e.g. tuning MBP preset).
      // Pure closed visemes (mbp default) keep openAh/roundOo/teeth at 0, so targetLowerNorm stays 0.
      const openDrive =
        openAh * 0.9 + roundOo * 0.42 + mouthFunnelO * 0.48 + wideEe * 0.25 + teeth * 0.24;
      targetLowerNorm =
        directJaw !== null
          ? THREE.MathUtils.clamp(directJaw, 0, 1.25)
          : THREE.MathUtils.clamp(
              (openDrive + energy * 0.12 * closeFade) * intensity,
              0,
              1.25
            );

      // Subtle upper jaw lift for emphatic open vowels, upper arch, snarl, or energetic peaks
      targetUpperNorm = THREE.MathUtils.clamp(
        (Math.max(0, openAh - 0.35) * 0.72 +
          Math.max(0, upperCurve) * 0.48 +
          Math.max(0, snarl) * 0.55 +
          smile * 0.22 +
          Math.max(0, energy - 0.55) * 0.3 * closeFade) *
          intensity,
        0,
        1.15
      );

      targetJawForward = THREE.MathUtils.clamp(viseme.jawForward ?? 0, -1, 1);

      const restYield = 1 - THREE.MathUtils.clamp(targetLowerNorm * 3.5, 0, 1);
      const idleClose = !viseme.isSpeaking ? closeRest : closeRest * restYield;
      const faceClose =
        normalizedFace?.attachMouth !== false
          ? THREE.MathUtils.clamp(normalizedFace?.mouthClose ?? 0, 0, 1) * restYield
          : 0;
      targetMouthClose = Math.max(visClose, idleClose, faceClose);

      // Keep tongue still during automatic speech; only apply explicit manual pose/shape sliders
      targetTongueTip = THREE.MathUtils.clamp(viseme.tongueTip ?? 0, -1, 1);
      targetTongueOut = THREE.MathUtils.clamp(viseme.tongueOut ?? 0, -1, 1);
      targetTongueLift = THREE.MathUtils.clamp(viseme.tongueLift ?? 0, -1, 1);
      targetTongueFlatten = 0;
      targetTongueWidth = THREE.MathUtils.clamp(viseme.tongueWidth ?? 0, -1, 1);
      targetTongueRootWidth = THREE.MathUtils.clamp(viseme.tongueRootWidth ?? 0, -1, 1);
      targetTongueTipWidth = THREE.MathUtils.clamp(viseme.tongueTipWidth ?? 0, -1, 1);
      targetTongueSize = THREE.MathUtils.clamp(viseme.tongueSize ?? 0, -1, 1);
      speechEnergy = viseme.isSpeaking ? Math.max(energy, targetLowerNorm) : 0;
    } else {
      const faceClose =
        normalizedFace?.attachMouth !== false
          ? THREE.MathUtils.clamp(normalizedFace?.mouthClose ?? 0, 0, 1)
          : 0;
      targetMouthClose = Math.max(closeRest, faceClose);
    }

    // Smooth exponential damping on jaws (positive X lowers jaw open; negative X closes/seals upward)
    const jawCloseYield = 1 - THREE.MathUtils.clamp(targetLowerNorm * 3.6, 0, 1);
    const effectiveMouthClose = targetMouthClose * jawCloseYield;
    const desiredLowerJawRad =
      targetLowerNorm * maxLowerRad - effectiveMouthClose * maxCloseRad;
    this.smoothLowerJawRad = THREE.MathUtils.damp(
      this.smoothLowerJawRad,
      desiredLowerJawRad,
      18,
      safeDt
    );
    const maxCloseLiftMeters = Math.max(0.012, cfg.mouthCavity.scale[1]) * 0.68 * closeLiftNorm;
    const desiredJawCloseLift = effectiveMouthClose * maxCloseLiftMeters;
    this.smoothJawCloseLift = THREE.MathUtils.damp(
      this.smoothJawCloseLift,
      desiredJawCloseLift,
      18,
      safeDt
    );
    this.smoothJawForward = THREE.MathUtils.damp(
      this.smoothJawForward,
      targetJawForward,
      18,
      safeDt
    );
    this.smoothUpperJawRad = THREE.MathUtils.damp(
      this.smoothUpperJawRad,
      -targetUpperNorm * maxUpperRad, // negative X rotation lifts upper jaw/muzzle upward
      14,
      safeDt
    );

    if (this.lowerJawBone) {
      const lRot = cfg.lowerJawPivot.rotationDeg;
      if (lRot && (lRot[0] !== 0 || lRot[1] !== 0 || lRot[2] !== 0)) {
        _eTmp.set(
          THREE.MathUtils.degToRad(lRot[0]),
          THREE.MathUtils.degToRad(lRot[1]),
          THREE.MathUtils.degToRad(lRot[2]),
          'XYZ'
        );
        _vA.copy(_axisX).applyEuler(_eTmp).normalize();
      } else {
        _vA.copy(_axisX);
      }
      _qTmp.setFromAxisAngle(_vA, this.smoothLowerJawRad);
      this.lowerJawBone.quaternion.copy(this.lowerJawRestQuat).multiply(_qTmp);
      const maxJawFwdMeters = Math.max(0.01, cfg.mouthCavity.scale[2] * 0.28);
      _vB
        .set(
          0,
          this.smoothJawCloseLift * this.anchorLocalScale,
          this.smoothJawForward * maxJawFwdMeters * this.anchorLocalScale
        )
        .applyQuaternion(this.anchorLocalQuat);
      this.lowerJawBone.position.copy(this.lowerJawRestPos).add(_vB);
    }
    if (this.upperJawBone) {
      const uRot = cfg.upperJawPivot.rotationDeg;
      if (uRot && (uRot[0] !== 0 || uRot[1] !== 0 || uRot[2] !== 0)) {
        _eTmp.set(
          THREE.MathUtils.degToRad(uRot[0]),
          THREE.MathUtils.degToRad(uRot[1]),
          THREE.MathUtils.degToRad(uRot[2]),
          'XYZ'
        );
        _vA.copy(_axisX).applyEuler(_eTmp).normalize();
      } else {
        _vA.copy(_axisX);
      }
      _qTmp.setFromAxisAngle(_vA, this.smoothUpperJawRad);
      this.upperJawBone.quaternion.copy(this.upperJawRestQuat).multiply(_qTmp);
    }

    // 2b. Procedural Upper & Lower Teeth Slide, Depth, Height & Pitch (combines viseme, expression & auto mouth-close tuck)
    const mouthAttachedToExpr = useTestPose
      ? tp?.attachMouth !== false
      : normalizedFace?.attachMouth !== false;
    const autoTeethCloseSlide = THREE.MathUtils.clamp(cfg.upperTeethCloseSlide ?? 0.25, 0, 1.5);
    const autoTeethCloseDepth = THREE.MathUtils.clamp(cfg.upperTeethCloseDepth ?? 0.15, 0, 1.5);
    const closeTuckFactor = effectiveMouthClose;

    const visUpperTeeth = !useTestPose && viseme ? (viseme.upperTeeth ?? 0) : 0;
    const visUpperDepth = !useTestPose && viseme ? (viseme.upperTeethDepth ?? 0) : 0;
    const visUpperHeight = !useTestPose && viseme ? (viseme.upperTeethThickness ?? 0) : 0;
    const visUpperWidth = !useTestPose && viseme ? (viseme.upperTeethWidth ?? 0) : 0;
    const visUpperSize = !useTestPose && viseme ? (viseme.upperTeethSize ?? 0) : 0;
    const visUpperPitch = !useTestPose && viseme ? (viseme.upperTeethPitch ?? 0) : 0;
    const visLowerTeeth = !useTestPose && viseme ? (viseme.lowerTeeth ?? 0) : 0;
    const visLowerDepth = !useTestPose && viseme ? (viseme.lowerTeethDepth ?? 0) : 0;
    const visLowerHeight = !useTestPose && viseme ? (viseme.lowerTeethThickness ?? 0) : 0;
    const visLowerWidth = !useTestPose && viseme ? (viseme.lowerTeethWidth ?? 0) : 0;
    const visLowerSize = !useTestPose && viseme ? (viseme.lowerTeethSize ?? 0) : 0;
    const visLowerPitch = !useTestPose && viseme ? (viseme.lowerTeethPitch ?? 0) : 0;

    const exprUpperTeeth = useTestPose
      ? (tp?.upperTeethSlide ?? 0)
      : mouthAttachedToExpr
      ? (normalizedFace?.upperTeethSlide ?? 0)
      : 0;
    const exprUpperDepth = useTestPose
      ? (tp?.upperTeethDepth ?? 0)
      : mouthAttachedToExpr
      ? (normalizedFace?.upperTeethDepth ?? 0)
      : 0;
    const exprUpperHeight = !useTestPose && mouthAttachedToExpr ? (normalizedFace?.upperTeethHeight ?? 0) : 0;
    const exprLowerTeeth = useTestPose
      ? (tp?.lowerTeethSlide ?? 0)
      : mouthAttachedToExpr
      ? (normalizedFace?.lowerTeethSlide ?? 0)
      : 0;
    const exprLowerDepth = !useTestPose && mouthAttachedToExpr ? (normalizedFace?.lowerTeethDepth ?? 0) : 0;
    const exprLowerHeight = !useTestPose && mouthAttachedToExpr ? (normalizedFace?.lowerTeethHeight ?? 0) : 0;

    const tgtUpperTeethSlide = THREE.MathUtils.clamp(
      visUpperTeeth + exprUpperTeeth - closeTuckFactor * autoTeethCloseSlide,
      -1.5,
      1.25
    );
    const tgtUpperTeethDepth = THREE.MathUtils.clamp(
      visUpperDepth + exprUpperDepth - closeTuckFactor * autoTeethCloseDepth,
      -1.4,
      1.2
    );
    const tgtUpperTeethHeight = THREE.MathUtils.clamp(visUpperHeight + exprUpperHeight, -1, 1);
    const tgtUpperTeethWidth = THREE.MathUtils.clamp(visUpperWidth, -1, 1);
    const tgtUpperTeethSize = THREE.MathUtils.clamp(visUpperSize, -1, 1);
    const tgtUpperTeethPitch = THREE.MathUtils.clamp(visUpperPitch, -1, 1);

    const tgtLowerTeethSlide = THREE.MathUtils.clamp(visLowerTeeth + exprLowerTeeth, -1.25, 1.25);
    const tgtLowerTeethDepth = THREE.MathUtils.clamp(visLowerDepth + exprLowerDepth, -1.2, 1.2);
    const tgtLowerTeethHeight = THREE.MathUtils.clamp(visLowerHeight + exprLowerHeight, -1, 1);
    const tgtLowerTeethWidth = THREE.MathUtils.clamp(visLowerWidth, -1, 1);
    const tgtLowerTeethSize = THREE.MathUtils.clamp(visLowerSize, -1, 1);
    const tgtLowerTeethPitch = THREE.MathUtils.clamp(visLowerPitch, -1, 1);

    this.smoothUpperTeethSlide = THREE.MathUtils.damp(this.smoothUpperTeethSlide, tgtUpperTeethSlide, 18, safeDt);
    this.smoothUpperTeethDepth = THREE.MathUtils.damp(this.smoothUpperTeethDepth, tgtUpperTeethDepth, 18, safeDt);
    this.smoothUpperTeethHeight = THREE.MathUtils.damp(this.smoothUpperTeethHeight, tgtUpperTeethHeight, 18, safeDt);
    this.smoothUpperTeethWidth = THREE.MathUtils.damp(this.smoothUpperTeethWidth, tgtUpperTeethWidth, 18, safeDt);
    this.smoothUpperTeethSize = THREE.MathUtils.damp(this.smoothUpperTeethSize, tgtUpperTeethSize, 18, safeDt);
    this.smoothUpperTeethPitch = THREE.MathUtils.damp(this.smoothUpperTeethPitch, tgtUpperTeethPitch, 18, safeDt);
    this.smoothLowerTeethSlide = THREE.MathUtils.damp(this.smoothLowerTeethSlide, tgtLowerTeethSlide, 18, safeDt);
    this.smoothLowerTeethDepth = THREE.MathUtils.damp(this.smoothLowerTeethDepth, tgtLowerTeethDepth, 18, safeDt);
    this.smoothLowerTeethHeight = THREE.MathUtils.damp(this.smoothLowerTeethHeight, tgtLowerTeethHeight, 18, safeDt);
    this.smoothLowerTeethWidth = THREE.MathUtils.damp(this.smoothLowerTeethWidth, tgtLowerTeethWidth, 18, safeDt);
    this.smoothLowerTeethSize = THREE.MathUtils.damp(this.smoothLowerTeethSize, tgtLowerTeethSize, 18, safeDt);
    this.smoothLowerTeethPitch = THREE.MathUtils.damp(this.smoothLowerTeethPitch, tgtLowerTeethPitch, 18, safeDt);

    if (this.upperTeethGroup || this.lowerTeethGroup) {
      const toothAnchors = ensureMouthPartAnchors(cfg);
      const maxTeethPitchRad = THREE.MathUtils.degToRad(26);
      if (this.upperTeethGroup) {
        const uSpanY = Math.max(0.014, toothAnchors.upperTeeth.scale[1] * 0.56);
        const uSpanZ = Math.max(0.012, toothAnchors.upperTeeth.scale[2] * 0.36);
        // Negative upperTeethSlide slides upper teeth UP (+Y) behind the upper lip
        this.upperTeethGroup.position.set(
          this.upperTeethRestPos.x,
          this.upperTeethRestPos.y - this.smoothUpperTeethSlide * uSpanY,
          this.upperTeethRestPos.z + this.smoothUpperTeethDepth * uSpanZ
        );
        const uSizeScale = Math.max(0.25, 1 + this.smoothUpperTeethSize * 0.6);
        const uWidthScale = Math.max(0.25, 1 + this.smoothUpperTeethWidth * 0.6);
        const uHeightScale = Math.max(0.25, 1 + this.smoothUpperTeethHeight * 0.55);
        this.upperTeethGroup.scale.set(
          this.upperTeethRestScale.x * uSizeScale * uWidthScale,
          this.upperTeethRestScale.y * uSizeScale * uHeightScale,
          this.upperTeethRestScale.z * uSizeScale
        );
        _qTmp.setFromAxisAngle(_axisX, -this.smoothUpperTeethPitch * maxTeethPitchRad);
        this.upperTeethGroup.quaternion.copy(this.upperTeethRestQuat).multiply(_qTmp);
      }
      if (this.lowerTeethGroup) {
        const lSpanY = Math.max(0.014, toothAnchors.lowerTeeth.scale[1] * 0.5);
        const lSpanZ = Math.max(0.012, toothAnchors.lowerTeeth.scale[2] * 0.36);
        // Negative lowerTeethSlide lowers bottom teeth DOWN (-Y), positive raises them UP (+Y)
        this.lowerTeethGroup.position.set(
          this.lowerTeethRestPos.x,
          this.lowerTeethRestPos.y + this.smoothLowerTeethSlide * lSpanY,
          this.lowerTeethRestPos.z + this.smoothLowerTeethDepth * lSpanZ
        );
        const lSizeScale = Math.max(0.25, 1 + this.smoothLowerTeethSize * 0.6);
        const lWidthScale = Math.max(0.25, 1 + this.smoothLowerTeethWidth * 0.6);
        const lHeightScale = Math.max(0.25, 1 + this.smoothLowerTeethHeight * 0.55);
        this.lowerTeethGroup.scale.set(
          this.lowerTeethRestScale.x * lSizeScale * lWidthScale,
          this.lowerTeethRestScale.y * lSizeScale * lHeightScale,
          this.lowerTeethRestScale.z * lSizeScale
        );
        _qTmp.setFromAxisAngle(_axisX, this.smoothLowerTeethPitch * maxTeethPitchRad);
        this.lowerTeethGroup.quaternion.copy(this.lowerTeethRestQuat).multiply(_qTmp);
      }
    }

    // 3. Eye Gaze Tracking (camera / explicit target / manual) with clamped yaw & pitch
    const maxEyeYawRad = THREE.MathUtils.degToRad(28);
    const maxEyePitchRad = THREE.MathUtils.degToRad(18);
    let targetYawRad = manualYaw * maxEyeYawRad;
    let targetPitchRad = -manualPitch * maxEyePitchRad;

    const effectiveGazeMode = forceManualGaze ? 'manual' : cfg.gazeMode;
    if (
      (effectiveGazeMode === 'camera' && this.hasCameraWorldPos) ||
      (effectiveGazeMode === 'target' && (this.explicitGazeTargetWorld || this.hasCameraWorldPos))
    ) {
      const worldTarget =
        effectiveGazeMode === 'target' && this.explicitGazeTargetWorld
          ? this.explicitGazeTargetWorld
          : this.cameraWorldPos;

      // Transform world target into anchorRoot local space (character-aligned Head frame)
      this.anchorRoot.updateWorldMatrix(true, false);
      _mAnchorWorldInv.copy(this.anchorRoot.matrixWorld).invert();
      _vB.copy(worldTarget).applyMatrix4(_mAnchorWorldInv);

      // Compute direction from midpoint between the two eyes to target
      const midX = (cfg.eyeL.position[0] + cfg.eyeR.position[0]) * 0.5;
      const midY = (cfg.eyeL.position[1] + cfg.eyeR.position[1]) * 0.5;
      const midZ = (cfg.eyeL.position[2] + cfg.eyeR.position[2]) * 0.5;
      _vC.set(_vB.x - midX, _vB.y - midY, _vB.z - midZ);
      const horiz = Math.hypot(_vC.x, _vC.z);
      if (horiz > 1e-4 && _vC.z > -0.15) {
        const rawYaw = Math.atan2(_vC.x, Math.max(0.05, _vC.z));
        const rawPitch = -Math.atan2(_vC.y, Math.max(0.05, horiz));
        // Add subtle manual offset on top of tracked gaze so editor sliders still nudge gaze
        targetYawRad = THREE.MathUtils.clamp(
          rawYaw + manualYaw * maxEyeYawRad * 0.5,
          -maxEyeYawRad,
          maxEyeYawRad
        );
        targetPitchRad = THREE.MathUtils.clamp(
          rawPitch - manualPitch * maxEyePitchRad * 0.5,
          -maxEyePitchRad,
          maxEyePitchRad
        );
      }
    }

    this.smoothEyeYaw = THREE.MathUtils.damp(this.smoothEyeYaw, targetYawRad, 12, safeDt);
    this.smoothEyePitch = THREE.MathUtils.damp(this.smoothEyePitch, targetPitchRad, 12, safeDt);

    // Independent Upper & Lower Eyelid channels with persistent per-lid rest calibration:
    // - Upper Lid: 0 = closed (+0.06), 1 = normal (-0.92), 1.5 = wide (-1.35)
    // - Lower Lid: 0 = raised/closed (-0.05), 1 = normal (+0.74), 1.5 = dropped (+1.08)
    const upperRest = THREE.MathUtils.clamp(cfg.upperLidRest ?? 1.0, 0, 1.5);
    const lowerRest = THREE.MathUtils.clamp(cfg.lowerLidRest ?? 1.0, 0, 1.5);
    const calUpperOpen =
      targetUpperOpen <= 0.01
        ? 0
        : THREE.MathUtils.clamp(targetUpperOpen + (upperRest - 1.0), 0, 1.5);
    const calLowerOpen =
      targetLowerOpen <= 0.01
        ? 0
        : THREE.MathUtils.clamp(targetLowerOpen + (lowerRest - 1.0), 0, 1.5);

    const effUpperOpen =
      calUpperOpen > 0.2
        ? calUpperOpen * (1 - blinkClose * 0.98)
        : calUpperOpen * (1 - blinkClose);
    const effLowerOpen =
      calLowerOpen > 0.2
        ? calLowerOpen * (1 - blinkClose * 0.98)
        : calLowerOpen * (1 - blinkClose);

    const targetUpperLid = computeUpperLidAngle(effUpperOpen);
    const targetLowerLid = computeLowerLidAngle(effLowerOpen);
    const targetEyelidAngleRad =
      THREE.MathUtils.degToRad(42) * THREE.MathUtils.clamp(targetEyelidAngle, -1, 1);

    this.smoothUpperLidRad = THREE.MathUtils.damp(this.smoothUpperLidRad, targetUpperLid, 26, safeDt);
    this.smoothLowerLidRad = THREE.MathUtils.damp(this.smoothLowerLidRad, targetLowerLid, 24, safeDt);
    this.smoothEyelidAngleRad = THREE.MathUtils.damp(
      this.smoothEyelidAngleRad,
      targetEyelidAngleRad,
      20,
      safeDt
    );

    for (let i = 0; i < this.eyeAssemblies.length; i++) {
      const eye = this.eyeAssemblies[i];
      const lidSideSign = eye.side === 'L' ? 1 : -1;
      const lidTiltZ = lidSideSign * this.smoothEyelidAngleRad;
      _qTmp.setFromAxisAngle(_axisY, this.smoothEyeYaw);
      _qAnchorWorld.setFromAxisAngle(_axisX, this.smoothEyePitch);
      eye.eyeball.quaternion.copy(_qTmp).multiply(_qAnchorWorld);
      eye.upperLid.rotation.x = this.smoothUpperLidRad;
      eye.upperLid.rotation.z = lidTiltZ;
      eye.lowerLid.rotation.x = this.smoothLowerLidRad;
      eye.lowerLid.rotation.z = lidTiltZ;
    }

    // 4. Procedural Tongue Vertex-Wave Deformation & Overall Size
    this.smoothTongueTip = THREE.MathUtils.damp(this.smoothTongueTip, targetTongueTip, 16, safeDt);
    this.smoothTongueLift = THREE.MathUtils.damp(this.smoothTongueLift, targetTongueLift, 14, safeDt);
    this.smoothTongueOut = THREE.MathUtils.damp(this.smoothTongueOut, targetTongueOut, 14, safeDt);
    this.smoothTongueFlatten = THREE.MathUtils.damp(
      this.smoothTongueFlatten,
      targetTongueFlatten,
      14,
      safeDt
    );
    this.smoothTongueWidth = THREE.MathUtils.damp(this.smoothTongueWidth, targetTongueWidth, 16, safeDt);
    this.smoothTongueRootWidth = THREE.MathUtils.damp(this.smoothTongueRootWidth, targetTongueRootWidth, 16, safeDt);
    this.smoothTongueTipWidth = THREE.MathUtils.damp(this.smoothTongueTipWidth, targetTongueTipWidth, 16, safeDt);
    this.smoothTongueSize = THREE.MathUtils.damp(this.smoothTongueSize, targetTongueSize, 16, safeDt);
    this.smoothSpeechEnergy = THREE.MathUtils.damp(this.smoothSpeechEnergy, speechEnergy, 12, safeDt);

    if (this.tongueHandle) {
      const tSizeScale = Math.max(0.25, 1 + this.smoothTongueSize * 0.6);
      this.tongueHandle.mesh.scale.copy(this.tongueRestScale).multiplyScalar(tSizeScale);
      this.updateTongueVertices(this.tongueHandle);
    }

    // 5. Smooth Baked Procedural Expression Blendshapes (brows, mouth curves, cheeks, nostrils)
    if (this.expressionMorphBindings.length > 0) {
      const targetMorphs = resolveExpressionMorphTargets(activeExpressionFace, {
        strength: cfg.expressionStrength ?? 1.0,
        speechOpenEnergy: speechEnergy,
      });

      const closeStr = THREE.MathUtils.clamp(cfg.expressionStrength ?? 1.0, 0.35, 1.35);
      const baseClose = Math.max(
        effectiveMouthClose * closeStr,
        targetMorphs.proc_mouthClose * jawCloseYield
      );
      const frontScale = THREE.MathUtils.clamp(cfg.mouthCloseFront ?? 1.0, 0, 2.5);
      const sidesScale = THREE.MathUtils.clamp(cfg.mouthCloseSides ?? 1.25, 0, 2.8);
      const tuckScale = THREE.MathUtils.clamp(cfg.mouthCloseTuck ?? 0.4, -0.5, 1.8);
      targetMorphs.proc_mouthClose = baseClose * frontScale;
      targetMorphs.proc_mouthCloseSides = baseClose * sidesScale;
      targetMorphs.proc_mouthCloseTuck = baseClose * tuckScale;

      // Attenuate background facial expression lip separation ONLY before applying explicit viseme sliders
      if (effectiveMouthClose > 0.02) {
        const sealAtten = 1 - Math.min(1, effectiveMouthClose);
        targetMorphs.proc_upperLipLift *= sealAtten;
        targetMorphs.proc_lowerLipDrop *= sealAtten;
      }

      // Apply all live speech viseme mouth/lip controls (works seamlessly even when close === 1 on MBP)
      if (!useTestPose && viseme) {
        const vSmile = THREE.MathUtils.clamp(viseme.smile ?? 0, 0, 1.4) * 0.72;
        const vWide = THREE.MathUtils.clamp(viseme.wideEe ?? 0, 0, 1.4) * 0.75;
        const vRound = THREE.MathUtils.clamp(viseme.roundOo ?? 0, 0, 1.4) * 0.72;
        const vPursed = THREE.MathUtils.clamp(viseme.pursed ?? 0, 0, 1.2) * 0.85;
        const vSnarl = THREE.MathUtils.clamp(viseme.snarl ?? 0, -1, 1);
        const vTeeth = THREE.MathUtils.clamp(viseme.teeth ?? 0, 0, 1.4);
        const vUpperCurve = THREE.MathUtils.clamp(viseme.upperMouthCurve ?? 0, -1, 1.3);
        const vMouthSize = THREE.MathUtils.clamp(viseme.mouthSize ?? 0, -1, 1);

        const vUpperLipPurse = THREE.MathUtils.clamp(viseme.upperLipPurse ?? 0, 0, 1.2);
        const vLowerLipPurse = THREE.MathUtils.clamp(viseme.lowerLipPurse ?? 0, 0, 1.2);
        const vMouthFunnelO = THREE.MathUtils.clamp(viseme.mouthFunnelO ?? 0, 0, 1.2);
        const vLipFlatten = THREE.MathUtils.clamp(viseme.lipFlatten ?? 0, 0, 1.2);
        const vUpperLipRoll = THREE.MathUtils.clamp(viseme.upperLipRoll ?? 0, -1, 1);
        const vLowerLipRoll = THREE.MathUtils.clamp(viseme.lowerLipRoll ?? 0, -1, 1);
        const vUpperLipRaise = THREE.MathUtils.clamp(viseme.upperLipRaise ?? 0, -1, 1);
        const vLowerLipRaise = THREE.MathUtils.clamp(viseme.lowerLipRaise ?? 0, -1, 1);
        const vCheekPuff = THREE.MathUtils.clamp(viseme.cheekPuff ?? 0, -0.35, 1);

        if (vSmile > targetMorphs.proc_mouthSmile) targetMorphs.proc_mouthSmile = vSmile;
        if (vWide > targetMorphs.proc_mouthWide) targetMorphs.proc_mouthWide = vWide;
        const vPucker = Math.max(vRound, vPursed);
        if (vPucker > targetMorphs.proc_mouthPucker) targetMorphs.proc_mouthPucker = vPucker;

        // Snarl (+ raises upper lip & nostrils, - deepens frown) + Teeth exposure lift/drop
        const vUpperReveal = Math.max(0, vSnarl) * 0.72 + vTeeth * 0.32;
        if (vUpperReveal > targetMorphs.proc_upperLipLift) targetMorphs.proc_upperLipLift = vUpperReveal;
        if (vSnarl < 0) {
          targetMorphs.proc_mouthFrown = Math.max(targetMorphs.proc_mouthFrown, -vSnarl * 0.72);
        }
        if (vSnarl > 0) {
          targetMorphs.proc_nostrilFlare = Math.max(targetMorphs.proc_nostrilFlare, vSnarl * 0.55);
        }
        if (vTeeth > 0) {
          targetMorphs.proc_lowerLipDrop = Math.max(targetMorphs.proc_lowerLipDrop, vTeeth * 0.35);
        }

        // Independent per-lip controls
        targetMorphs.proc_upperLipPurse = vUpperLipPurse;
        targetMorphs.proc_lowerLipPurse = vLowerLipPurse;
        targetMorphs.proc_mouthFunnelO = vMouthFunnelO;
        targetMorphs.proc_lipFlatten = vLipFlatten;

        if (vUpperLipRoll >= 0) targetMorphs.proc_upperLipRollIn = vUpperLipRoll;
        else targetMorphs.proc_upperLipFlareOut = -vUpperLipRoll;

        if (vLowerLipRoll >= 0) targetMorphs.proc_lowerLipRollIn = vLowerLipRoll;
        else targetMorphs.proc_lowerLipFlareOut = -vLowerLipRoll;

        if (vUpperLipRaise >= 0) {
          targetMorphs.proc_upperLipLift = Math.max(targetMorphs.proc_upperLipLift, vUpperLipRaise * 0.95);
        } else {
          targetMorphs.proc_upperLipDrop = -vUpperLipRaise * 0.95;
        }

        if (vLowerLipRaise >= 0) {
          targetMorphs.proc_lowerLipRaise = vLowerLipRaise * 0.95;
        } else {
          targetMorphs.proc_lowerLipDrop = Math.max(targetMorphs.proc_lowerLipDrop, -vLowerLipRaise * 0.95);
        }

        if (vUpperCurve >= 0) targetMorphs.proc_upperLipCurveUp = vUpperCurve * 0.9;
        else targetMorphs.proc_upperLipCurveDown = -vUpperCurve * 0.9;

        if (vMouthSize >= 0) targetMorphs.proc_mouthGrow = vMouthSize;
        else targetMorphs.proc_mouthShrink = -vMouthSize;

        if (Math.abs(vCheekPuff) > 0.01) {
          targetMorphs.proc_cheekPuff = Math.max(-0.35, Math.min(1, targetMorphs.proc_cheekPuff + vCheekPuff));
        }

        // Flattening lips also damps active smile/frown U-curvature
        if (vLipFlatten > 0.01) {
          const curveDamp = Math.max(0.15, 1 - vLipFlatten * 0.78);
          targetMorphs.proc_mouthSmile *= curveDamp;
          targetMorphs.proc_mouthFrown *= curveDamp;
        }
      }

      for (let m = 0; m < PROC_MORPH_NAMES.length; m++) {
        const name = PROC_MORPH_NAMES[m];
        const nextW = THREE.MathUtils.damp(
          this.smoothMorphWeights[name],
          targetMorphs[name],
          15,
          safeDt
        );
        this.smoothMorphWeights[name] = Math.abs(nextW) < 1e-4 ? 0 : nextW;
      }

      for (let b = 0; b < this.expressionMorphBindings.length; b++) {
        const bind = this.expressionMorphBindings[b];
        const inf = bind.mesh.morphTargetInfluences;
        if (!inf) continue;
        for (let m = 0; m < PROC_MORPH_NAMES.length; m++) {
          const name = PROC_MORPH_NAMES[m];
          const idx = bind.indices[name];
          if (idx !== undefined && idx < inf.length) {
            inf[idx] = this.smoothMorphWeights[name];
          }
        }
      }
    }

    // 6. Live Zero-Rebake Pin Offset Mesh Deformation + Posed Pin Handle Tracking
    this.applyPinOffsetsLive(safeDt, viseme, normalizedFace, useTestPose, mouthAttachedToExpr, cfg);
  }

  private applyPinOffsetsLive(
    safeDt: number,
    viseme: SpeechVisemeFrame | null,
    normalizedFace: Required<FaceParams> | null,
    useTestPose: boolean,
    mouthAttachedToExpr: boolean,
    cfg: ProceduralFaceRigSettings
  ) {
    const usePreviewViseme = this.pinSculptPreviewLayer === 'viseme' && this.pinSculptPreviewOffsets !== null;
    const usePreviewFace = this.pinSculptPreviewLayer === 'face' && this.pinSculptPreviewOffsets !== null;
    const visPins = usePreviewViseme
      ? this.pinSculptPreviewOffsets
      : !useTestPose && viseme
      ? viseme.pinOffsets
      : undefined;
    const facePins = usePreviewFace ? this.pinSculptPreviewOffsets : normalizedFace?.pinOffsets;

    const dampRate = this.pinSculptDraggingId ? 120 : this.pinSculptGroup ? 40 : 18;
    const snapImmediate = Boolean(this.pinSculptDraggingId);
    let sig = '';
    let hasNonZero = false;

    for (let i = 0; i < EXPRESSION_LANDMARK_IDS.length; i++) {
      const id = EXPRESSION_LANDMARK_IDS[i];
      const vo = visPins?.[id];
      const fo = facePins && (!MOUTH_LANDMARK_ID_SET.has(id) || mouthAttachedToExpr) ? facePins[id] : undefined;

      // Remember the non-edited layer's offset so drag readouts isolate only the sculpted layer
      if (this.pinSculptPreviewLayer === 'viseme') {
        if (fo) this.lastOtherLayerPinOffsets[id] = [fo[0], fo[1], fo[2]];
        else delete this.lastOtherLayerPinOffsets[id];
      } else if (this.pinSculptPreviewLayer === 'face') {
        if (vo) this.lastOtherLayerPinOffsets[id] = [vo[0], vo[1], vo[2]];
        else delete this.lastOtherLayerPinOffsets[id];
      }

      const tx = THREE.MathUtils.clamp((vo?.[0] ?? 0) + (fo?.[0] ?? 0), -0.35, 0.35);
      const ty = THREE.MathUtils.clamp((vo?.[1] ?? 0) + (fo?.[1] ?? 0), -0.35, 0.35);
      const tz = THREE.MathUtils.clamp((vo?.[2] ?? 0) + (fo?.[2] ?? 0), -0.35, 0.35);

      const cur = this.smoothPinOffsets[id];
      if (snapImmediate) {
        cur[0] = tx;
        cur[1] = ty;
        cur[2] = tz;
      } else {
        cur[0] = THREE.MathUtils.damp(cur[0], tx, dampRate, safeDt);
        cur[1] = THREE.MathUtils.damp(cur[1], ty, dampRate, safeDt);
        cur[2] = THREE.MathUtils.damp(cur[2], tz, dampRate, safeDt);
      }
      if (Math.abs(cur[0]) < 1e-5) cur[0] = 0;
      if (Math.abs(cur[1]) < 1e-5) cur[1] = 0;
      if (Math.abs(cur[2]) < 1e-5) cur[2] = 0;

      const qx = Math.round(cur[0] * 100000);
      const qy = Math.round(cur[1] * 100000);
      const qz = Math.round(cur[2] * 100000);
      if (qx !== 0 || qy !== 0 || qz !== 0) {
        hasNonZero = true;
        sig += `${i}:${qx},${qy},${qz};`;
      }
    }

    if (this.pinDeformBindings.length > 0 && (sig !== this.lastAppliedPinSig && (hasNonZero || this.lastAppliedPinSig !== ''))) {
      this.lastAppliedPinSig = sig;
      for (let b = 0; b < this.pinDeformBindings.length; b++) {
        const bind = this.pinDeformBindings[b];
        const posAttr = bind.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        arr.set(bind.restPositions);

        if (hasNonZero) {
          for (let p = 0; p < EXPRESSION_LANDMARK_IDS.length; p++) {
            const id = EXPRESSION_LANDMARK_IDS[p];
            const off = this.smoothPinOffsets[id];
            if (off[0] === 0 && off[1] === 0 && off[2] === 0) continue;
            const entry = bind.pins[id];
            if (!entry || entry.vertIndices.length === 0) continue;

            _vPinDeltaLocal.set(off[0], off[1], off[2]).applyMatrix3(bind.deltaAnchorToMesh);
            const dx = _vPinDeltaLocal.x;
            const dy = _vPinDeltaLocal.y;
            const dz = _vPinDeltaLocal.z;
            const vIdxArr = entry.vertIndices;
            const wArr = entry.weights;
            for (let k = 0; k < vIdxArr.length; k++) {
              const vi3 = vIdxArr[k] * 3;
              const w = wArr[k];
              arr[vi3] += dx * w;
              arr[vi3 + 1] += dy * w;
              arr[vi3 + 2] += dz * w;
            }
          }
        }
        posAttr.needsUpdate = true;
      }
    }

    // Keep visible pin gizmos & guide splines locked onto the live posed surface while sculpting in Voice
    if (this.pinSculptGroup && this.guidesVisible) {
      this.headBone?.updateMatrixWorld(true);
      for (let i = 0; i < EXPRESSION_LANDMARK_IDS.length; i++) {
        const id = EXPRESSION_LANDMARK_IDS[i];
        if (!isLandmarkInSculptGroup(id, this.pinSculptGroup)) continue;
        const h = this.gizmos.get(id);
        if (!h) continue;
        if (id === this.pinSculptDraggingId) {
          this.lastPosedPinPositions[id] = [
            h.root.position.x,
            h.root.position.y,
            h.root.position.z,
          ];
          continue;
        }
        const base = this.computePosedLandmarkBaseAnchor(id);
        const off = this.smoothPinOffsets[id];
        const px = base[0] + off[0];
        const py = base[1] + off[1];
        const pz = base[2] + off[2];
        h.root.position.set(px, py, pz);
        this.lastPosedPinPositions[id] = [px, py, pz];
      }
      this.updateGuideCurveLines(cfg, this.lastPosedPinPositions);
    }
  }

  private updateTongueVertices(handle: TongueMeshHandle) {
    const sig = `${Math.round(this.smoothTongueTip * 100)}|${Math.round(this.smoothTongueLift * 100)}|${Math.round(this.smoothTongueOut * 100)}|${Math.round(this.smoothTongueFlatten * 100)}|${Math.round(this.smoothTongueWidth * 100)}|${Math.round(this.smoothTongueRootWidth * 100)}|${Math.round(this.smoothTongueTipWidth * 100)}`;
    if (sig === handle.lastSig) return;
    handle.lastSig = sig;

    const posAttr = handle.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const rest = handle.restPositions;
    const uArr = handle.uCoords;
    const vArr = handle.vCoords;
    const len = handle.lengthSpan;
    const wid = handle.widthSpan;
    const hgt = handle.heightSpan;

    const tip = this.smoothTongueTip;
    const lift = this.smoothTongueLift;
    const out = this.smoothTongueOut;
    const flat = this.smoothTongueFlatten;
    const tWidth = this.smoothTongueWidth;
    const rootW = this.smoothTongueRootWidth;
    const tipW = this.smoothTongueTipWidth;

    const count = posAttr.count;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const rx = rest[i3];
      const ry = rest[i3 + 1];
      const rz = rest[i3 + 2];
      const u = uArr[i];
      const v = vArr[i];

      // Tip curl (only when explicitly set via manual sliders)
      const tipMask = smoothstep(0.32, 1.0, u);
      const tipDy = tip * tipMask * tipMask * hgt * 1.85;
      const tipDz = -Math.max(0, tip) * tipMask * tipMask * len * 0.14;

      // Body lift / flatten
      const bodyMask = Math.sin(u * Math.PI);
      const liftDy = lift * bodyMask * hgt * 0.85 - flat * bodyMask * hgt * 0.65;
      const flatDx = v * flat * bodyMask * wid * 0.12;

      // Viseme tongue width + independent root/back width + tip/front width
      const rootWMask = 1 - smoothstep(0.05, 0.85, u);
      const tipWMask = smoothstep(0.20, 0.95, u);
      const rootMult = Math.max(0.2, 1 + rootW * 0.65 * rootWMask);
      const tipMult = Math.max(0.15, 1 + tipW * 0.75 * tipWMask);
      const bodyWMult = Math.max(0.25, 1 + tWidth * 0.45);
      const bodyYMult = Math.max(0.35, 1 + tWidth * 0.25);

      // Protrude / pull back (only when explicitly set via manual sliders)
      const outDz = out * u * len * 0.36;
      const backBunchDy = Math.max(0, -out) * Math.sin(Math.min(1, u * 1.4) * Math.PI) * hgt * 0.65;

      arr[i3] = rx * rootMult * tipMult * bodyWMult + flatDx;
      arr[i3 + 1] = ry * bodyYMult + tipDy + liftDy + backBunchDy;
      arr[i3 + 2] = rz + outDz + tipDz;
    }

    posAttr.needsUpdate = true;
    handle.geometry.computeVertexNormals();
  }

  public teardown() {
    // Restore original SkinnedMesh geometries, morph targets & skeletons cleanly
    this.modifiedMeshes.forEach((sm) => {
      const orig = sm.userData._procFaceOriginal as OriginalSkinnedBackup | undefined;
      if (orig) {
        if (sm.geometry && sm.geometry !== orig.geometry) {
          sm.geometry.dispose();
        }
        sm.geometry = orig.geometry;
        sm.updateMorphTargets();
        if (sm.skeleton && sm.skeleton !== orig.skeleton) {
          sm.skeleton.dispose();
        }
        sm.bind(orig.skeleton, orig.bindMatrix.clone());
      }
    });
    const hadModifiedMeshes = this.modifiedMeshes.size > 0;
    this.modifiedMeshes.clear();
    if (hadModifiedMeshes) {
      this.meshRebuildVersion++;
    }
    this.expressionMorphBindings = [];
    this.pinDeformBindings = [];
    this.lastAppliedPinSig = '';
    this.lastOtherLayerPinOffsets = {};
    this.lastPosedPinPositions = {};
    for (const name of PROC_MORPH_NAMES) {
      this.smoothMorphWeights[name] = 0;
    }
    this.smoothPinOffsets = createEmptyPinOffsets();

    this.disposeMouthInternals();
    this.disposeEyes();
    disposeGroupTree(this.gizmosGroup);

    if (this.upperJawBone) {
      this.upperJawBone.parent?.remove(this.upperJawBone);
      this.upperJawBone = null;
    }
    if (this.lowerJawBone) {
      this.lowerJawBone.parent?.remove(this.lowerJawBone);
      this.lowerJawBone = null;
    }
    if (this.anchorRoot) {
      this.anchorRoot.parent?.remove(this.anchorRoot);
      this.anchorRoot = null;
    }

    this.smoothLowerJawRad = 0;
    this.smoothUpperJawRad = 0;
    this.smoothJawCloseLift = 0;
    this.smoothJawForward = 0;
    this.smoothUpperTeethSlide = 0;
    this.smoothUpperTeethDepth = 0;
    this.smoothUpperTeethHeight = 0;
    this.smoothUpperTeethWidth = 0;
    this.smoothUpperTeethSize = 0;
    this.smoothUpperTeethPitch = 0;
    this.smoothLowerTeethSlide = 0;
    this.smoothLowerTeethDepth = 0;
    this.smoothLowerTeethHeight = 0;
    this.smoothLowerTeethWidth = 0;
    this.smoothLowerTeethSize = 0;
    this.smoothLowerTeethPitch = 0;
    this.smoothTongueTip = 0;
    this.smoothTongueLift = 0;
    this.smoothTongueOut = 0;
    this.smoothTongueFlatten = 0;
    this.smoothTongueWidth = 0;
    this.smoothTongueRootWidth = 0;
    this.smoothTongueTipWidth = 0;
    this.smoothTongueSize = 0;

    this.gizmosGroup = null;
    this.guideCurveLines = null;
    this.multiSelectPivot = null;
    this.gizmos.clear();
    this.headSurfaceVerts = [];
    this.headSurfaceTris = null;
    this.headSurfaceReady = false;
    this.headBone = null;
    this.lastFullBakeSig = '';
    this.lastEyeSig = '';
    this.lastMouthSig = '';

    this.stats = {
      headBoneName: null,
      upperJawBoneInjected: false,
      lowerJawBoneInjected: false,
      upperJawVertexCount: 0,
      lowerJawVertexCount: 0,
      totalHeadVertexCount: 0,
      skinnedMeshCount: 0,
      eyesSpawned: false,
      mouthInternalsSpawned: false,
      bakedMorphCount: 0,
      expressionVertexCount: 0,
    };
  }

  public dispose() {
    this.teardown();
  }
}

export function getUnusedVectorRef(): THREE.Vector3 {
  // Keeps lint clean for shared scratch helpers if extended later
  return _vD.set(0, 0, 0);
}
export function getUnusedMatrixRef(): THREE.Matrix4 {
  return _mHeadWorldInv.identity();
}
export function getUnusedQuatRef(): THREE.Quaternion {
  return _qAnchorWorldInv.identity();
}
