import * as THREE from 'three';
import type {
  FaceAnchorPoint,
  FaceExpressionLandmarkId,
  FaceExpressionLandmarks,
  ProceduralFaceRigSettings,
} from '../../types/motion';
import { normalizeFaceParams, type FaceParams } from '../animation/voiceDirector';

export const PROC_MORPH_NAMES = [
  'proc_browInnerUp',
  'proc_browInnerDown',
  'proc_browMidUp',
  'proc_browMidDown',
  'proc_browOuterUp',
  'proc_browOuterDown',
  'proc_mouthSmile',
  'proc_mouthFrown',
  'proc_mouthWide',
  'proc_mouthPucker',
  'proc_upperLipLift',
  'proc_upperLipDrop',
  'proc_lowerLipDrop',
  'proc_lowerLipRaise',
  'proc_mouthClose',
  'proc_mouthCloseSides',
  'proc_mouthCloseTuck',
  'proc_upperLipPurse',
  'proc_lowerLipPurse',
  'proc_mouthFunnelO',
  'proc_lipFlatten',
  'proc_upperLipRollIn',
  'proc_upperLipFlareOut',
  'proc_lowerLipRollIn',
  'proc_lowerLipFlareOut',
  'proc_upperLipCurveUp',
  'proc_upperLipCurveDown',
  'proc_mouthGrow',
  'proc_mouthShrink',
  'proc_cheekPuff',
  'proc_nostrilFlare',
] as const;

export type ProcMorphName = (typeof PROC_MORPH_NAMES)[number];

export interface ExpressionLandmarkVisualMeta {
  id: FaceExpressionLandmarkId;
  label: string;
  shortLabel: string;
  group: 'brow' | 'mouth' | 'noseCheek';
  colorHex: string;
  mirrorPair?: FaceExpressionLandmarkId;
  midline?: boolean;
}

export const EXPRESSION_LANDMARK_META: ExpressionLandmarkVisualMeta[] = [
  {
    id: 'browInnerL',
    label: 'Brow Inner L',
    shortLabel: 'Brow In L',
    group: 'brow',
    colorHex: '#A78BFA',
    mirrorPair: 'browInnerR',
  },
  {
    id: 'browMidL',
    label: 'Brow Arch L',
    shortLabel: 'Brow Mid L',
    group: 'brow',
    colorHex: '#C084FC',
    mirrorPair: 'browMidR',
  },
  {
    id: 'browOuterL',
    label: 'Brow Outer L',
    shortLabel: 'Brow Out L',
    group: 'brow',
    colorHex: '#E879F9',
    mirrorPair: 'browOuterR',
  },
  {
    id: 'browInnerR',
    label: 'Brow Inner R',
    shortLabel: 'Brow In R',
    group: 'brow',
    colorHex: '#818CF8',
    mirrorPair: 'browInnerL',
  },
  {
    id: 'browMidR',
    label: 'Brow Arch R',
    shortLabel: 'Brow Mid R',
    group: 'brow',
    colorHex: '#93C5FD',
    mirrorPair: 'browMidL',
  },
  {
    id: 'browOuterR',
    label: 'Brow Outer R',
    shortLabel: 'Brow Out R',
    group: 'brow',
    colorHex: '#60A5FA',
    mirrorPair: 'browOuterL',
  },
  {
    id: 'mouthCornerL',
    label: 'Mouth Corner L',
    shortLabel: 'Corner L',
    group: 'mouth',
    colorHex: '#FB7185',
    mirrorPair: 'mouthCornerR',
  },
  {
    id: 'mouthCornerR',
    label: 'Mouth Corner R',
    shortLabel: 'Corner R',
    group: 'mouth',
    colorHex: '#F472B6',
    mirrorPair: 'mouthCornerL',
  },
  {
    id: 'upperLipBackL',
    label: 'Top Lip Left',
    shortLabel: 'Top Left',
    group: 'mouth',
    colorHex: '#F97316',
    mirrorPair: 'upperLipBackR',
  },
  {
    id: 'upperLipBackR',
    label: 'Top Lip Right',
    shortLabel: 'Top Right',
    group: 'mouth',
    colorHex: '#EA580C',
    mirrorPair: 'upperLipBackL',
  },
  {
    id: 'upperLipSideL',
    label: 'Top Lip Center Left',
    shortLabel: 'Top Ctr L',
    group: 'mouth',
    colorHex: '#F59E0B',
    mirrorPair: 'upperLipSideR',
  },
  {
    id: 'upperLipSideR',
    label: 'Top Lip Center Right',
    shortLabel: 'Top Ctr R',
    group: 'mouth',
    colorHex: '#D97706',
    mirrorPair: 'upperLipSideL',
  },
  {
    id: 'upperLipMid',
    label: 'Top Lip Middle',
    shortLabel: 'Top Middle',
    group: 'mouth',
    colorHex: '#FBBF24',
    midline: true,
  },
  {
    id: 'lowerLipBackL',
    label: 'Bottom Lip Left',
    shortLabel: 'Bot Left',
    group: 'mouth',
    colorHex: '#F43F5E',
    mirrorPair: 'lowerLipBackR',
  },
  {
    id: 'lowerLipBackR',
    label: 'Bottom Lip Right',
    shortLabel: 'Bot Right',
    group: 'mouth',
    colorHex: '#E11D48',
    mirrorPair: 'lowerLipBackL',
  },
  {
    id: 'lowerLipSideL',
    label: 'Bottom Lip Center Left',
    shortLabel: 'Bot Ctr L',
    group: 'mouth',
    colorHex: '#FB923C',
    mirrorPair: 'lowerLipSideR',
  },
  {
    id: 'lowerLipSideR',
    label: 'Bottom Lip Center Right',
    shortLabel: 'Bot Ctr R',
    group: 'mouth',
    colorHex: '#C2410C',
    mirrorPair: 'lowerLipSideL',
  },
  {
    id: 'lowerLipMid',
    label: 'Bottom Lip Center',
    shortLabel: 'Bot Center',
    group: 'mouth',
    colorHex: '#F97316',
    midline: true,
  },
  {
    id: 'nostrilL',
    label: 'Nostril L',
    shortLabel: 'Nostril L',
    group: 'noseCheek',
    colorHex: '#2DD4BF',
    mirrorPair: 'nostrilR',
  },
  {
    id: 'nostrilR',
    label: 'Nostril R',
    shortLabel: 'Nostril R',
    group: 'noseCheek',
    colorHex: '#34D399',
    mirrorPair: 'nostrilL',
  },
  {
    id: 'cheekL',
    label: 'Cheek L',
    shortLabel: 'Cheek L',
    group: 'noseCheek',
    colorHex: '#FDBA74',
    mirrorPair: 'cheekR',
  },
  {
    id: 'cheekR',
    label: 'Cheek R',
    shortLabel: 'Cheek R',
    group: 'noseCheek',
    colorHex: '#FDE047',
    mirrorPair: 'cheekL',
  },
];

export const EXPRESSION_LANDMARK_IDS: FaceExpressionLandmarkId[] = EXPRESSION_LANDMARK_META.map(
  (m) => m.id
);

const round4 = (n: number) => Math.round(n * 10000) / 10000;

function cloneAnchor(a: FaceAnchorPoint): FaceAnchorPoint {
  return {
    position: [a.position[0], a.position[1], a.position[2]],
    radius: a.radius,
  };
}

export function cloneExpressionLandmarks(
  src?: FaceExpressionLandmarks
): FaceExpressionLandmarks | undefined {
  if (!src) return undefined;
  return {
    browInnerL: cloneAnchor(src.browInnerL),
    browMidL: cloneAnchor(src.browMidL),
    browOuterL: cloneAnchor(src.browOuterL),
    browInnerR: cloneAnchor(src.browInnerR),
    browMidR: cloneAnchor(src.browMidR),
    browOuterR: cloneAnchor(src.browOuterR),
    mouthCornerL: cloneAnchor(src.mouthCornerL),
    mouthCornerR: cloneAnchor(src.mouthCornerR),
    ...(src.upperLipBackL ? { upperLipBackL: cloneAnchor(src.upperLipBackL) } : {}),
    ...(src.upperLipBackR ? { upperLipBackR: cloneAnchor(src.upperLipBackR) } : {}),
    ...(src.upperLipSideL ? { upperLipSideL: cloneAnchor(src.upperLipSideL) } : {}),
    ...(src.upperLipSideR ? { upperLipSideR: cloneAnchor(src.upperLipSideR) } : {}),
    upperLipMid: cloneAnchor(src.upperLipMid),
    ...(src.lowerLipBackL ? { lowerLipBackL: cloneAnchor(src.lowerLipBackL) } : {}),
    ...(src.lowerLipBackR ? { lowerLipBackR: cloneAnchor(src.lowerLipBackR) } : {}),
    ...(src.lowerLipSideL ? { lowerLipSideL: cloneAnchor(src.lowerLipSideL) } : {}),
    ...(src.lowerLipSideR ? { lowerLipSideR: cloneAnchor(src.lowerLipSideR) } : {}),
    lowerLipMid: cloneAnchor(src.lowerLipMid),
    nostrilL: cloneAnchor(src.nostrilL),
    nostrilR: cloneAnchor(src.nostrilR),
    cheekL: cloneAnchor(src.cheekL),
    cheekR: cloneAnchor(src.cheekR),
  };
}

/**
 * Derive well-proportioned default expression landmarks from the 5 core rig anchors
 * (Eye_L, Eye_R, Upper/Lower Jaw Pivots, Mouth Cavity).
 */
export function deriveLandmarksFromCoreAnchors(
  cfg: Pick<ProceduralFaceRigSettings, 'eyeL' | 'eyeR' | 'mouthCavity'>
): Required<FaceExpressionLandmarks> {
  const eyeX = Math.max(0.02, Math.abs(cfg.eyeL.position[0]));
  const eyeY = cfg.eyeL.position[1];
  const eyeZ = cfg.eyeL.position[2];
  const eyeR = Math.max(0.012, cfg.eyeL.radius);

  const mX = cfg.mouthCavity.position[0];
  const mY = cfg.mouthCavity.position[1];
  const mZ = cfg.mouthCavity.position[2];
  const mW = Math.max(0.025, cfg.mouthCavity.scale[0]);
  const mH = Math.max(0.015, cfg.mouthCavity.scale[1]);
  const mD = Math.max(0.025, cfg.mouthCavity.scale[2]);

  const browY = eyeY + eyeR * 1.38;
  const browZ = eyeZ + eyeR * 0.45;
  const browRad = round4(Math.max(0.028, eyeR * 1.65));

  const cornerX = round4(Math.max(eyeX * 0.85, mW * 0.92));
  const cornerY = round4(mY + mH * 0.04);
  const cornerZ = round4(mZ + mD * 0.34);
  const lipFrontZ = round4(mZ + mD * 0.62);
  const lipSideX = round4(cornerX * 0.56);
  const lipSideZ = round4((cornerZ + lipFrontZ * 1.35) / 2.35);
  const lipBackX = round4(cornerX * 0.78);
  const lipBackZ = round4((cornerZ + lipSideZ) * 0.52);
  const lipRad = round4(Math.max(0.028, mW * 0.72));

  // Nostril sits between eyes and upper lip (forward on snout if snouted)
  const noseX = round4(Math.max(0.014, eyeX * 0.38));
  const noseY = round4(mY + (eyeY - mY) * 0.36);
  const noseZ = round4(Math.max(eyeZ, lipFrontZ) + eyeR * 0.18);
  const noseRad = round4(Math.max(0.022, eyeR * 1.15));

  // Cheeks sit below/outside the eyes and beside the mouth corners
  const cheekX = round4(Math.max(eyeX * 1.28, cornerX * 1.18));
  const cheekY = round4(mY + (eyeY - mY) * 0.46);
  const cheekZ = round4((eyeZ + cornerZ) * 0.52);
  const cheekRad = round4(Math.max(0.045, eyeR * 2.4));

  const makeL = (x: number, y: number, z: number, radius: number): FaceAnchorPoint => ({
    position: [round4(x), round4(y), round4(z)],
    radius,
  });
  const makeR = (a: FaceAnchorPoint): FaceAnchorPoint => ({
    position: [round4(-a.position[0]), a.position[1], a.position[2]],
    radius: a.radius,
  });

  const browInnerL = makeL(eyeX * 0.42, browY - eyeR * 0.08, browZ + eyeR * 0.14, browRad);
  const browMidL = makeL(eyeX * 1.0, browY + eyeR * 0.16, browZ + eyeR * 0.06, browRad);
  const browOuterL = makeL(eyeX * 1.52, browY - eyeR * 0.06, browZ - eyeR * 0.22, browRad);

  const mouthCornerL = makeL(cornerX, cornerY, cornerZ, lipRad);
  const upperLipBackL = makeL(lipBackX, mY + mH * 0.22, lipBackZ, round4(lipRad * 0.9));
  const upperLipSideL = makeL(lipSideX, mY + mH * 0.36, lipSideZ, round4(lipRad * 0.92));
  const upperLipMid = makeL(mX, mY + mH * 0.48, lipFrontZ, lipRad);
  const lowerLipBackL = makeL(lipBackX, mY - mH * 0.22, lipBackZ - mD * 0.02, round4(lipRad * 0.9));
  const lowerLipSideL = makeL(lipSideX, mY - mH * 0.36, lipSideZ - mD * 0.04, round4(lipRad * 0.92));
  const lowerLipMid = makeL(mX, mY - mH * 0.48, lipFrontZ - mD * 0.06, lipRad);
  const nostrilL = makeL(noseX, noseY, noseZ, noseRad);
  const cheekL = makeL(cheekX, cheekY, cheekZ, cheekRad);

  return {
    browInnerL,
    browMidL,
    browOuterL,
    browInnerR: makeR(browInnerL),
    browMidR: makeR(browMidL),
    browOuterR: makeR(browOuterL),
    mouthCornerL,
    mouthCornerR: makeR(mouthCornerL),
    upperLipBackL,
    upperLipBackR: makeR(upperLipBackL),
    upperLipSideL,
    upperLipSideR: makeR(upperLipSideL),
    upperLipMid,
    lowerLipBackL,
    lowerLipBackR: makeR(lowerLipBackL),
    lowerLipSideL,
    lowerLipSideR: makeR(lowerLipSideL),
    lowerLipMid,
    nostrilL,
    nostrilR: makeR(nostrilL),
    cheekL,
    cheekR: makeR(cheekL),
  };
}

function interpLipSideFromArch(
  corner: FaceAnchorPoint,
  mid: FaceAnchorPoint,
  oppositeCorner: FaceAnchorPoint,
  uFromCorner: number
): FaceAnchorPoint {
  const out: [number, number, number] = [0, 0, 0];
  evalQuadCurveThroughMid(corner.position, mid.position, oppositeCorner.position, uFromCorner, out);
  return {
    position: [round4(out[0]), round4(out[1]), round4(out[2])],
    radius: round4((corner.radius + mid.radius) * 0.5),
  };
}

function interpAnchorMid(a: FaceAnchorPoint, b: FaceAnchorPoint): FaceAnchorPoint {
  return {
    position: [
      round4((a.position[0] + b.position[0]) * 0.5),
      round4((a.position[1] + b.position[1]) * 0.5),
      round4((a.position[2] + b.position[2]) * 0.5),
    ],
    radius: round4((a.radius + b.radius) * 0.5),
  };
}

export function ensureExpressionLandmarks(
  cfg: Pick<ProceduralFaceRigSettings, 'eyeL' | 'eyeR' | 'mouthCavity' | 'landmarks'>
): Required<FaceExpressionLandmarks> {
  const fallback = deriveLandmarksFromCoreAnchors(cfg);
  if (!cfg.landmarks) return fallback;
  const mouthCornerL = cfg.landmarks.mouthCornerL
    ? cloneAnchor(cfg.landmarks.mouthCornerL)
    : fallback.mouthCornerL;
  const mouthCornerR = cfg.landmarks.mouthCornerR
    ? cloneAnchor(cfg.landmarks.mouthCornerR)
    : fallback.mouthCornerR;
  const upperLipMid = cfg.landmarks.upperLipMid
    ? cloneAnchor(cfg.landmarks.upperLipMid)
    : fallback.upperLipMid;
  const lowerLipMid = cfg.landmarks.lowerLipMid
    ? cloneAnchor(cfg.landmarks.lowerLipMid)
    : fallback.lowerLipMid;
  const upperLipSideL = cfg.landmarks.upperLipSideL
    ? cloneAnchor(cfg.landmarks.upperLipSideL)
    : interpLipSideFromArch(mouthCornerL, upperLipMid, mouthCornerR, 0.25);
  const upperLipSideR = cfg.landmarks.upperLipSideR
    ? cloneAnchor(cfg.landmarks.upperLipSideR)
    : interpLipSideFromArch(mouthCornerR, upperLipMid, mouthCornerL, 0.25);
  const lowerLipSideL = cfg.landmarks.lowerLipSideL
    ? cloneAnchor(cfg.landmarks.lowerLipSideL)
    : interpLipSideFromArch(mouthCornerL, lowerLipMid, mouthCornerR, 0.25);
  const lowerLipSideR = cfg.landmarks.lowerLipSideR
    ? cloneAnchor(cfg.landmarks.lowerLipSideR)
    : interpLipSideFromArch(mouthCornerR, lowerLipMid, mouthCornerL, 0.25);

  return {
    browInnerL: cfg.landmarks.browInnerL ? cloneAnchor(cfg.landmarks.browInnerL) : fallback.browInnerL,
    browMidL: cfg.landmarks.browMidL ? cloneAnchor(cfg.landmarks.browMidL) : fallback.browMidL,
    browOuterL: cfg.landmarks.browOuterL ? cloneAnchor(cfg.landmarks.browOuterL) : fallback.browOuterL,
    browInnerR: cfg.landmarks.browInnerR ? cloneAnchor(cfg.landmarks.browInnerR) : fallback.browInnerR,
    browMidR: cfg.landmarks.browMidR ? cloneAnchor(cfg.landmarks.browMidR) : fallback.browMidR,
    browOuterR: cfg.landmarks.browOuterR ? cloneAnchor(cfg.landmarks.browOuterR) : fallback.browOuterR,
    mouthCornerL,
    mouthCornerR,
    upperLipBackL: cfg.landmarks.upperLipBackL
      ? cloneAnchor(cfg.landmarks.upperLipBackL)
      : interpAnchorMid(mouthCornerL, upperLipSideL),
    upperLipBackR: cfg.landmarks.upperLipBackR
      ? cloneAnchor(cfg.landmarks.upperLipBackR)
      : interpAnchorMid(mouthCornerR, upperLipSideR),
    upperLipSideL,
    upperLipSideR,
    upperLipMid,
    lowerLipBackL: cfg.landmarks.lowerLipBackL
      ? cloneAnchor(cfg.landmarks.lowerLipBackL)
      : interpAnchorMid(mouthCornerL, lowerLipSideL),
    lowerLipBackR: cfg.landmarks.lowerLipBackR
      ? cloneAnchor(cfg.landmarks.lowerLipBackR)
      : interpAnchorMid(mouthCornerR, lowerLipSideR),
    lowerLipSideL,
    lowerLipSideR,
    lowerLipMid,
    nostrilL: cfg.landmarks.nostrilL ? cloneAnchor(cfg.landmarks.nostrilL) : fallback.nostrilL,
    nostrilR: cfg.landmarks.nostrilR ? cloneAnchor(cfg.landmarks.nostrilR) : fallback.nostrilR,
    cheekL: cfg.landmarks.cheekL ? cloneAnchor(cfg.landmarks.cheekL) : fallback.cheekL,
    cheekR: cfg.landmarks.cheekR ? cloneAnchor(cfg.landmarks.cheekR) : fallback.cheekR,
  };
}

/**
 * Snap derived landmarks onto the actual front head vertex cloud (in character-aligned Head-origin space)
 * so every auto-fitted brow, lip, nostril, and cheek marker rests right on the character's skin surface.
 */
export function snapLandmarksToHeadVertices(
  landmarks: FaceExpressionLandmarks,
  headVertsAnchorSpace: THREE.Vector3[]
): FaceExpressionLandmarks {
  if (headVertsAnchorSpace.length < 16) return landmarks;

  const snapSingle = (pt: FaceAnchorPoint, preferFrontZ = true): FaceAnchorPoint => {
    const [tx, ty, tz] = pt.position;
    const searchRad = Math.max(0.03, pt.radius * 1.15);
    let bestV: THREE.Vector3 | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < headVertsAnchorSpace.length; i++) {
      const v = headVertsAnchorSpace[i];
      const dx = v.x - tx;
      const dy = v.y - ty;
      const dz = v.z - tz;
      const xyDistSq = dx * dx + dy * dy;
      if (xyDistSq > searchRad * searchRad * 2.2) continue;
      // Prefer points close in X/Y and near or on the frontmost Z surface
      const zBias = preferFrontZ ? (v.z < tz - searchRad ? 3.5 : 0.45) : 0.9;
      const score = xyDistSq + dz * dz * zBias - (preferFrontZ ? v.z * 0.008 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestV = v;
      }
    }

    if (!bestV) return pt;
    // Blend Z strongly to surface while keeping clean symmetrical X/Y alignment
    return {
      position: [
        round4(tx * 0.65 + bestV.x * 0.35),
        round4(ty * 0.65 + bestV.y * 0.35),
        round4(bestV.z),
      ],
      radius: pt.radius,
    };
  };

  const mirrorR = (a: FaceAnchorPoint): FaceAnchorPoint => ({
    position: [round4(-a.position[0]), a.position[1], a.position[2]],
    radius: a.radius,
  });

  const browInnerL = snapSingle(landmarks.browInnerL);
  const browMidL = snapSingle(landmarks.browMidL);
  const browOuterL = snapSingle(landmarks.browOuterL);
  const mouthCornerL = snapSingle(landmarks.mouthCornerL);
  const upperLipSideL = snapSingle(
    landmarks.upperLipSideL ??
      interpLipSideFromArch(landmarks.mouthCornerL, landmarks.upperLipMid, landmarks.mouthCornerR, 0.25)
  );
  const upperLipBackL = snapSingle(
    landmarks.upperLipBackL ?? interpAnchorMid(mouthCornerL, upperLipSideL)
  );
  const upperLipMid = snapSingle(landmarks.upperLipMid);
  upperLipMid.position[0] = 0;
  const lowerLipSideL = snapSingle(
    landmarks.lowerLipSideL ??
      interpLipSideFromArch(landmarks.mouthCornerL, landmarks.lowerLipMid, landmarks.mouthCornerR, 0.25)
  );
  const lowerLipBackL = snapSingle(
    landmarks.lowerLipBackL ?? interpAnchorMid(mouthCornerL, lowerLipSideL)
  );
  const lowerLipMid = snapSingle(landmarks.lowerLipMid);
  lowerLipMid.position[0] = 0;
  const nostrilL = snapSingle(landmarks.nostrilL);
  const cheekL = snapSingle(landmarks.cheekL);

  return {
    browInnerL,
    browMidL,
    browOuterL,
    browInnerR: mirrorR(browInnerL),
    browMidR: mirrorR(browMidL),
    browOuterR: mirrorR(browOuterL),
    mouthCornerL,
    mouthCornerR: mirrorR(mouthCornerL),
    upperLipBackL,
    upperLipBackR: mirrorR(upperLipBackL),
    upperLipSideL,
    upperLipSideR: mirrorR(upperLipSideL),
    upperLipMid,
    lowerLipBackL,
    lowerLipBackR: mirrorR(lowerLipBackL),
    lowerLipSideL,
    lowerLipSideR: mirrorR(lowerLipSideL),
    lowerLipMid,
    nostrilL,
    nostrilR: mirrorR(nostrilL),
    cheekL,
    cheekR: mirrorR(cheekL),
  };
}

/** Smooth C2 quintic falloff: 1 at d=0, smoothly 0 at d>=1 with zero first/second derivative at edges */
function smoothFalloff(dNorm: number): number {
  if (dNorm <= 0) return 1;
  if (dNorm >= 1) return 0;
  const t = 1 - dNorm;
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Quadratic Bezier interpolation across 3 control points: p0 (u=0), p1 (u=0.5), p2 (u=1). */
function evalQuadCurveThroughMid(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  u: number,
  out: [number, number, number]
) {
  // Control point C chosen so Bezier passes strictly through p1 at u=0.5: C = 2*p1 - 0.5*(p0 + p2)
  const cx = 2 * p1[0] - 0.5 * (p0[0] + p2[0]);
  const cy = 2 * p1[1] - 0.5 * (p0[1] + p2[1]);
  const cz = 2 * p1[2] - 0.5 * (p0[2] + p2[2]);
  const inv = 1 - u;
  out[0] = inv * inv * p0[0] + 2 * inv * u * cx + u * u * p2[0];
  out[1] = inv * inv * p0[1] + 2 * inv * u * cy + u * u * p2[1];
  out[2] = inv * inv * p0[2] + 2 * inv * u * cz + u * u * p2[2];
}

export interface CurveSample {
  x: number;
  y: number;
  z: number;
  u: number;
  r: number;
}

function sampleCurve3(
  a: FaceAnchorPoint,
  b: FaceAnchorPoint,
  c: FaceAnchorPoint,
  steps = 12
): CurveSample[] {
  const out: CurveSample[] = [];
  const tmp: [number, number, number] = [0, 0, 0];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    evalQuadCurveThroughMid(a.position, b.position, c.position, u, tmp);
    const r =
      u < 0.5
        ? a.radius + (b.radius - a.radius) * (u * 2)
        : b.radius + (c.radius - b.radius) * ((u - 0.5) * 2);
    out.push({ x: tmp[0], y: tmp[1], z: tmp[2], u, r: Math.max(0.015, r) });
  }
  return out;
}

/**
 * Samples a smooth N-point Catmull-Rom lip contour (e.g. 5-point or 7-point with mid-back pins)
 * so long/U-shaped muzzles trace accurately from back corners all the way to front teeth.
 */
export function sampleLipCurve(pts: FaceAnchorPoint[], steps = 24): CurveSample[] {
  if (pts.length < 2) return [];
  const curve = new THREE.CatmullRomCurve3(
    pts.map((p) => new THREE.Vector3(p.position[0], p.position[1], p.position[2])),
    false,
    'centripetal',
    0.5
  );
  const segCount = pts.length - 1;
  const out: CurveSample[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const pos = curve.getPoint(u);
    const segF = u * segCount;
    const idx0 = Math.min(segCount - 1, Math.floor(segF));
    const frac = segF - idx0;
    const r = pts[idx0].radius + (pts[idx0 + 1].radius - pts[idx0].radius) * frac;
    out.push({ x: pos.x, y: pos.y, z: pos.z, u, r: Math.max(0.015, r) });
  }
  return out;
}

export function sampleLipCurve5(
  pts: [FaceAnchorPoint, FaceAnchorPoint, FaceAnchorPoint, FaceAnchorPoint, FaceAnchorPoint],
  steps = 24
): CurveSample[] {
  return sampleLipCurve(pts, steps);
}

function evalCurveAtU(samples: CurveSample[], u: number): CurveSample {
  const clamped = Math.max(0, Math.min(1, u));
  const fIdx = clamped * (samples.length - 1);
  const i0 = Math.min(samples.length - 2, Math.floor(fIdx));
  const f = fIdx - i0;
  const a = samples[i0];
  const b = samples[i0 + 1];
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    z: a.z + (b.z - a.z) * f,
    u: clamped,
    r: a.r + (b.r - a.r) * f,
  };
}

function closestOnCurve(
  vx: number,
  vy: number,
  vz: number,
  samples: CurveSample[]
): { dist: number; u: number; r: number } {
  if (samples.length === 1) {
    const s = samples[0];
    return { dist: Math.hypot(vx - s.x, vy - s.y, vz - s.z), u: s.u, r: s.r };
  }
  let bestDistSq = Infinity;
  let bestU = 0;
  let bestR = samples[0].r;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const abz = b.z - a.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    const t =
      lenSq > 1e-10
        ? THREE.MathUtils.clamp(
            ((vx - a.x) * abx + (vy - a.y) * aby + (vz - a.z) * abz) / lenSq,
            0,
            1
          )
        : 0;
    const cx = a.x + abx * t;
    const cy = a.y + aby * t;
    const cz = a.z + abz * t;
    const dx = vx - cx;
    const dy = vy - cy;
    const dz = vz - cz;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestU = a.u + (b.u - a.u) * t;
      bestR = a.r + (b.r - a.r) * t;
    }
  }
  return { dist: Math.sqrt(bestDistSq), u: bestU, r: bestR };
}

function closestOnCurveXZ(
  vx: number,
  vz: number,
  samples: CurveSample[]
): { u: number; r: number } {
  if (samples.length === 1) {
    return { u: samples[0].u, r: samples[0].r };
  }
  let bestDistSq = Infinity;
  let bestU = 0;
  let bestR = samples[0].r;
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const lenSq = abx * abx + abz * abz;
    const t =
      lenSq > 1e-10
        ? THREE.MathUtils.clamp(((vx - a.x) * abx + (vz - a.z) * abz) / lenSq, 0, 1)
        : 0;
    const cx = a.x + abx * t;
    const cz = a.z + abz * t;
    const dSq = (vx - cx) * (vx - cx) + (vz - cz) * (vz - cz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestU = a.u + (b.u - a.u) * t;
      bestR = a.r + (b.r - a.r) * t;
    }
  }
  return { u: bestU, r: bestR };
}

export interface BakedExpressionMorphBinding {
  mesh: THREE.SkinnedMesh;
  indices: Partial<Record<ProcMorphName, number>>;
}

export interface PinInfluenceEntry {
  vertIndices: Uint32Array;
  weights: Float32Array;
  /** Closest head vertex index in this mesh for posed gizmo tracking (-1 if none) */
  refVertIdx: number;
  /** Constant rest offset from refVert anchor position to landmark rest position */
  refOffsetAnchor: [number, number, number];
}

export interface PinDeformMeshBinding {
  mesh: THREE.SkinnedMesh;
  restPositions: Float32Array;
  deltaAnchorToMesh: THREE.Matrix3;
  meshToAnchor: THREE.Matrix4;
  pins: Partial<Record<FaceExpressionLandmarkId, PinInfluenceEntry>>;
}

const UPPER_LIP_PIN_SET = new Set<FaceExpressionLandmarkId>([
  'upperLipBackL',
  'upperLipBackR',
  'upperLipSideL',
  'upperLipSideR',
  'upperLipMid',
]);

const LOWER_LIP_PIN_SET = new Set<FaceExpressionLandmarkId>([
  'lowerLipBackL',
  'lowerLipBackR',
  'lowerLipSideL',
  'lowerLipSideR',
  'lowerLipMid',
]);

const BROW_PIN_SET = new Set<FaceExpressionLandmarkId>([
  'browInnerL',
  'browMidL',
  'browOuterL',
  'browInnerR',
  'browMidR',
  'browOuterR',
]);

/**
 * Bakes smooth, curve-coupled procedural expression blendshapes onto a head SkinnedMesh's cloned geometry
 * and precomputes sparse Voronoi-isolated pin weight bindings for zero-rebake live pin sculpting.
 */
export function bakeProceduralExpressionMorphsOnMesh(
  sm: THREE.SkinnedMesh,
  clonedGeo: THREE.BufferGeometry,
  headRegionBoneIndices: Set<number>,
  anchorWorldMatrix: THREE.Matrix4,
  anchorWorldInv: THREE.Matrix4,
  cfg: ProceduralFaceRigSettings
): {
  binding: BakedExpressionMorphBinding | null;
  pinBinding: PinDeformMeshBinding | null;
  activeVertexCount: number;
} {
  const posAttr = clonedGeo.attributes.position;
  const idxAttr = clonedGeo.attributes.skinIndex;
  const wtAttr = clonedGeo.attributes.skinWeight;
  if (!posAttr || !idxAttr || !wtAttr) {
    return { binding: null, pinBinding: null, activeVertexCount: 0 };
  }

  // Ensure vertex normals exist for normal-aware cheek puff & nostril flare
  if (!clonedGeo.attributes.normal) {
    clonedGeo.computeVertexNormals();
  }
  const normAttr = clonedGeo.attributes.normal;

  const landmarks = ensureExpressionLandmarks(cfg);
  const vertCount = posAttr.count;
  const restPositions = new Float32Array((posAttr.array as Float32Array).length);
  restPositions.set(posAttr.array as Float32Array);

  // Matrices to move between mesh-local space and character-aligned Head-origin (anchor) space
  const meshToAnchor = anchorWorldInv.clone().multiply(sm.matrixWorld);
  const anchorToMesh = meshToAnchor.clone().invert();
  // Pure linear (rotation + scale, no translation) matrix for transforming displacement deltas back to mesh local space
  const deltaAnchorToMesh = new THREE.Matrix3().setFromMatrix4(anchorToMesh);
  const normalMeshToAnchor = new THREE.Matrix3().getNormalMatrix(meshToAnchor);

  // Sample smooth 3-point brow curves and 7-point Catmull-Rom upper/lower lip contours
  const browCurveL = sampleCurve3(landmarks.browInnerL, landmarks.browMidL, landmarks.browOuterL, 12);
  const browCurveR = sampleCurve3(landmarks.browInnerR, landmarks.browMidR, landmarks.browOuterR, 12);
  const upperLipCurve = sampleLipCurve(
    [
      landmarks.mouthCornerL,
      landmarks.upperLipBackL!,
      landmarks.upperLipSideL!,
      landmarks.upperLipMid,
      landmarks.upperLipSideR!,
      landmarks.upperLipBackR!,
      landmarks.mouthCornerR,
    ],
    26
  );
  const lowerLipCurve = sampleLipCurve(
    [
      landmarks.mouthCornerL,
      landmarks.lowerLipBackL!,
      landmarks.lowerLipSideL!,
      landmarks.lowerLipMid,
      landmarks.lowerLipSideR!,
      landmarks.lowerLipBackR!,
      landmarks.mouthCornerR,
    ],
    26
  );

  // Proportional displacement amplitudes derived from character head dimensions (scales automatically to any GLB!)
  const eyeScale = Math.max(0.015, (cfg.eyeL.radius + cfg.eyeR.radius) * 0.5);
  const mouthHalfW = Math.max(
    0.02,
    Math.abs(landmarks.mouthCornerL.position[0] - landmarks.mouthCornerR.position[0]) * 0.5
  );
  const browAmpY = eyeScale * 0.72;
  const browFurrowX = eyeScale * 0.28;
  const browBulgeZ = eyeScale * 0.16;
  const mouthCornerAmpY = mouthHalfW * 0.36;
  const mouthWideAmpX = mouthHalfW * 0.26;
  const mouthPuckerAmpZ = mouthHalfW * 0.28;
  const lipMidAmpY = mouthHalfW * 0.26;
  const cheekPuffAmp = eyeScale * 0.72;
  const nostrilFlareAmp = eyeScale * 0.62;

  // Eye protection guard so brow morphs never drag the lower eye socket or eyeball region
  const eyeMinY = Math.min(cfg.eyeL.position[1], cfg.eyeR.position[1]);
  const eyeCenterZ = Math.min(cfg.eyeL.position[2], cfg.eyeR.position[2]) - eyeScale * 1.4;
  const mouthCenterY = (landmarks.upperLipMid.position[1] + landmarks.lowerLipMid.position[1]) * 0.5;
  const mouthCenterZ = (landmarks.upperLipMid.position[2] + landmarks.lowerLipMid.position[2]) * 0.5;
  const cornerRefY = (landmarks.mouthCornerL.position[1] + landmarks.mouthCornerR.position[1]) * 0.5;
  const upFlatTargetY = landmarks.upperLipMid.position[1] * 0.72 + mouthCenterY * 0.28;
  const loFlatTargetY = landmarks.lowerLipMid.position[1] * 0.72 + mouthCenterY * 0.28;

  const isRelative =
    clonedGeo.morphAttributes.position && clonedGeo.morphAttributes.position.length > 0
      ? clonedGeo.morphTargetsRelative
      : true;
  if (!clonedGeo.morphAttributes.position || clonedGeo.morphAttributes.position.length === 0) {
    clonedGeo.morphTargetsRelative = true;
  }

  // Allocate 14 delta arrays in mesh-local space
  const deltaArrays: Record<ProcMorphName, Float32Array> = {} as Record<ProcMorphName, Float32Array>;
  for (const name of PROC_MORPH_NAMES) {
    const arr = new Float32Array(vertCount * 3);
    if (!isRelative) {
      for (let v = 0; v < vertCount; v++) {
        arr[v * 3] = posAttr.getX(v);
        arr[v * 3 + 1] = posAttr.getY(v);
        arr[v * 3 + 2] = posAttr.getZ(v);
      }
    }
    deltaArrays[name] = arr;
  }

  const vLocal = new THREE.Vector3();
  const vAnchor = new THREE.Vector3();
  const nAnchor = new THREE.Vector3();
  const dAnchor = new THREE.Vector3();
  const dLocal = new THREE.Vector3();

  const addDelta = (name: ProcMorphName, vIdx: number, dx: number, dy: number, dz: number) => {
    if (Math.abs(dx) < 1e-7 && Math.abs(dy) < 1e-7 && Math.abs(dz) < 1e-7) return;
    dAnchor.set(dx, dy, dz);
    dLocal.copy(dAnchor).applyMatrix3(deltaAnchorToMesh);
    const arr = deltaArrays[name];
    arr[vIdx * 3] += dLocal.x;
    arr[vIdx * 3 + 1] += dLocal.y;
    arr[vIdx * 3 + 2] += dLocal.z;
  };

  let activeVertexCount = 0;

  const cheekLPos = landmarks.cheekL.position;
  const cheekRPos = landmarks.cheekR.position;
  const cheekRad = Math.max(0.03, (landmarks.cheekL.radius + landmarks.cheekR.radius) * 0.5);

  const nostrilLPos = landmarks.nostrilL.position;
  const nostrilRPos = landmarks.nostrilR.position;
  const nostrilRad = Math.max(0.018, (landmarks.nostrilL.radius + landmarks.nostrilR.radius) * 0.5);

  // Sparse collectors & closest reference vertex trackers for live posed pin sculpting
  const pinVertLists: Record<FaceExpressionLandmarkId, number[]> = {} as Record<
    FaceExpressionLandmarkId,
    number[]
  >;
  const pinWeightLists: Record<FaceExpressionLandmarkId, number[]> = {} as Record<
    FaceExpressionLandmarkId,
    number[]
  >;
  const pinRefBestIdx: Record<FaceExpressionLandmarkId, number> = {} as Record<
    FaceExpressionLandmarkId,
    number
  >;
  const pinRefBestScore: Record<FaceExpressionLandmarkId, number> = {} as Record<
    FaceExpressionLandmarkId,
    number
  >;
  const pinRefBestAnchor: Record<FaceExpressionLandmarkId, [number, number, number]> = {} as Record<
    FaceExpressionLandmarkId,
    [number, number, number]
  >;
  for (const id of EXPRESSION_LANDMARK_IDS) {
    pinVertLists[id] = [];
    pinWeightLists[id] = [];
    pinRefBestIdx[id] = -1;
    pinRefBestScore[id] = Infinity;
    pinRefBestAnchor[id] = [0, 0, 0];
  }

  for (let v = 0; v < vertCount; v++) {
    // Only deform vertices weighted to the Head region (never torso/neck/arms!)
    let headWeight = 0;
    const i0 = idxAttr.getX(v);
    const i1 = idxAttr.getY(v);
    const i2 = idxAttr.getZ(v);
    const i3 = idxAttr.getW(v);
    if (headRegionBoneIndices.has(i0)) headWeight += wtAttr.getX(v);
    if (headRegionBoneIndices.has(i1)) headWeight += wtAttr.getY(v);
    if (headRegionBoneIndices.has(i2)) headWeight += wtAttr.getZ(v);
    if (headRegionBoneIndices.has(i3)) headWeight += wtAttr.getW(v);
    if (headWeight < 0.25) continue;

    vLocal.set(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v));
    vAnchor.copy(vLocal).applyMatrix4(meshToAnchor);
    const vx = vAnchor.x;
    const vy = vAnchor.y;
    const vz = vAnchor.z;

    if (normAttr) {
      nAnchor
        .set(normAttr.getX(v), normAttr.getY(v), normAttr.getZ(v))
        .applyMatrix3(normalMeshToAnchor)
        .normalize();
    } else {
      nAnchor.set(0, 0, 1);
    }

    let touched = false;
    const hw = Math.min(1, headWeight);

    // ---------------------------------------------------------
    // 1. CONNECTED 3-POINT EYEBROW CURVES (Inner / Mid / Outer)
    // ---------------------------------------------------------
    const eyeGuardBrow =
      vy > eyeMinY - eyeScale * 0.15 && vz > eyeCenterZ
        ? THREE.MathUtils.smoothstep(vy, eyeMinY - eyeScale * 0.1, eyeMinY + eyeScale * 0.65)
        : 0;
    if (eyeGuardBrow > 0) {
      const sideSign = vx >= 0 ? 1 : -1;
      const curve = vx >= 0 ? browCurveL : browCurveR;
      const hit = closestOnCurve(vx, vy, vz, curve);
      // Soft radial envelope + guard against pulling below eye center
      const env = smoothFalloff(hit.dist / (hit.r * 1.35)) * eyeGuardBrow * hw;

      if (env > 1e-4) {
        touched = true;
        const u = hit.u; // 0 = inner, 0.5 = mid arch, 1 = outer tail
        // Smooth overlapping curve basis so neighboring brow points cooperate naturally:
        const wInner = Math.pow(Math.max(0, 1 - u), 1.35);
        const wMid = Math.pow(Math.sin(u * Math.PI), 1.15);
        const wOuter = Math.pow(Math.max(0, u), 1.35);

        // Inner brow up (sad/worried lift) & down (mad furrow + slight glabella pinch inward)
        addDelta(
          'proc_browInnerUp',
          v,
          -sideSign * browFurrowX * 0.22 * env * wInner,
          browAmpY * env * wInner,
          browBulgeZ * 0.35 * env * wInner
        );
        addDelta(
          'proc_browInnerDown',
          v,
          -sideSign * browFurrowX * 0.85 * env * wInner,
          -browAmpY * 0.88 * env * wInner,
          browBulgeZ * 0.7 * env * wInner
        );

        // Mid brow arch up & down (carries inner & outer smoothly via sin-bell)
        addDelta(
          'proc_browMidUp',
          v,
          0,
          browAmpY * 1.05 * env * wMid,
          browBulgeZ * 0.45 * env * wMid
        );
        addDelta(
          'proc_browMidDown',
          v,
          0,
          -browAmpY * 0.82 * env * wMid,
          browBulgeZ * 0.4 * env * wMid
        );

        // Outer brow lift & droop
        addDelta(
          'proc_browOuterUp',
          v,
          sideSign * browFurrowX * 0.2 * env * wOuter,
          browAmpY * 0.96 * env * wOuter,
          browBulgeZ * 0.25 * env * wOuter
        );
        addDelta(
          'proc_browOuterDown',
          v,
          -sideSign * browFurrowX * 0.15 * env * wOuter,
          -browAmpY * 0.8 * env * wOuter,
          0
        );
      }
    }

    // ---------------------------------------------------------
    // 2. CONNECTED MOUTH ARCH CURVES + CHEEK COUPLING
    // ---------------------------------------------------------
    const hitUp = closestOnCurve(vx, vy, vz, upperLipCurve);
    const hitLo = closestOnCurve(vx, vy, vz, lowerLipCurve);
    const bestLip = hitUp.dist <= hitLo.dist ? hitUp : hitLo;
    const lipEnv = smoothFalloff(bestLip.dist / (bestLip.r * 1.45)) * hw;

    // Normalized distance from midline (0 at center lip, 1 at left/right corner)
    const cornerT = Math.abs(bestLip.u * 2 - 1);
    const sideSign = vx >= 0 ? 1 : -1;

    // Cheek distance for Duchenne smile coupling + Cheek Puff
    const dCheekL = Math.hypot(vx - cheekLPos[0], vy - cheekLPos[1], vz - cheekLPos[2]);
    const dCheekR = Math.hypot(vx - cheekRPos[0], vy - cheekRPos[1], vz - cheekRPos[2]);
    const cheekDist = Math.min(dCheekL, dCheekR);
    const cheekSide = dCheekL <= dCheekR ? 1 : -1;
    const cheekEnv = smoothFalloff(cheekDist / (cheekRad * 1.25)) * hw;

    let vertexUpPinMask = 0;
    let vertexLoPinMask = 0;
    let vertexUpVoronoi = 0;
    let vertexLoVoronoi = 0;

    if (lipEnv > 1e-4) {
      touched = true;
      // Smooth curve coupling: corners lead (100%) while neighboring lip segments curve smoothly along (~24% at mid)
      const cornerCurveW = 0.22 + 0.78 * Math.pow(cornerT, 1.25);
      // Mid-lip bell: peaks at center (100%), cleanly drops to 0 at corners
      const midBellW = Math.pow(Math.max(0, 1 - cornerT), 1.35);

      // Smile: curved upward corner lift + subtle outward stretch + wrap back along cheek contour
      addDelta(
        'proc_mouthSmile',
        v,
        sideSign * mouthWideAmpX * 0.52 * lipEnv * cornerCurveW,
        mouthCornerAmpY * 1.05 * lipEnv * cornerCurveW,
        -mouthPuckerAmpZ * 0.32 * lipEnv * Math.pow(cornerT, 1.4)
      );

      // Frown: curved downward corner pull + slight inward contraction
      addDelta(
        'proc_mouthFrown',
        v,
        -sideSign * mouthWideAmpX * 0.25 * lipEnv * cornerCurveW,
        -mouthCornerAmpY * 0.95 * lipEnv * cornerCurveW,
        -mouthPuckerAmpZ * 0.12 * lipEnv * cornerCurveW
      );

      // Wide stretch: lateral grin stretch along mouth curve
      addDelta(
        'proc_mouthWide',
        v,
        sideSign * mouthWideAmpX * 1.05 * lipEnv * (0.15 + 0.85 * cornerT),
        mouthCornerAmpY * 0.14 * lipEnv * cornerT,
        -mouthPuckerAmpZ * 0.22 * lipEnv * cornerT
      );

      // Pucker / Narrow: draw corners toward midline X=0 and project mid-lips gently forward
      addDelta(
        'proc_mouthPucker',
        v,
        -vx * 0.34 * lipEnv * (0.35 + 0.65 * cornerT),
        0,
        mouthPuckerAmpZ * 0.95 * lipEnv * (0.45 + 0.55 * midBellW)
      );

      // Mouth overall grow / shrink radially around mouth center
      const radX = vx;
      const radY = vy - mouthCenterY;
      const radZ = vz - mouthCenterZ;
      const radLen = Math.hypot(radX, radY, radZ);
      if (radLen > 1e-5) {
        const sizeMag = mouthHalfW * 0.28 * lipEnv;
        const invR = 1 / radLen;
        addDelta(
          'proc_mouthGrow',
          v,
          radX * invR * sizeMag,
          radY * invR * sizeMag * 0.75,
          radZ * invR * sizeMag * 0.65
        );
        addDelta(
          'proc_mouthShrink',
          v,
          -radX * invR * sizeMag * 0.85,
          -radY * invR * sizeMag * 0.65,
          -radZ * invR * sizeMag * 0.55
        );
      }

      // Upper & lower lip morph channels with disjoint Voronoi ownership + synced XZ lip-station lookup
      const closeReach = THREE.MathUtils.clamp(cfg.mouthCloseReach ?? 1.45, 0.8, 2.4);
      const closeBalance = THREE.MathUtils.clamp(cfg.mouthCloseBalance ?? 0.15, -1, 1);
      const upperShare = THREE.MathUtils.clamp(0.5 - closeBalance * 0.42, 0.08, 0.92);
      const lowerShare = THREE.MathUtils.clamp(0.5 + closeBalance * 0.42, 0.08, 0.92);

      // Evaluate curve station u along the horizontal (X, Z) mouth contour so outer ridge & inner bevel
      // vertices at the same muzzle slice move synchronously instead of sliding back toward the corners
      const hitUpStation = closestOnCurveXZ(vx, vz, upperLipCurve);
      const hitLoStation = closestOnCurveXZ(vx, vz, lowerLipCurve);

      const seamAtUp = evalCurveAtU(lowerLipCurve, hitUpStation.u);
      const upAtUp = evalCurveAtU(upperLipCurve, hitUpStation.u);
      const localMidYUp = (upAtUp.y + seamAtUp.y) * 0.5;
      const gapUp = Math.max(0.004, upAtUp.y - seamAtUp.y);

      const seamAtLo = evalCurveAtU(upperLipCurve, hitLoStation.u);
      const loAtLo = evalCurveAtU(lowerLipCurve, hitLoStation.u);
      const localMidYLo = (seamAtLo.y + loAtLo.y) * 0.5;
      const gapLo = Math.max(0.004, seamAtLo.y - loAtLo.y);

      // Strict disjoint Voronoi separation + local seam guard: an upper-lip vertex NEVER pulls up,
      // and a lower-lip vertex NEVER pulls down (eliminates opposite-direction zig-zagging!)
      const localGap = hitUp.dist <= hitLo.dist ? gapUp : gapLo;
      const localMidY = hitUp.dist <= hitLo.dist ? localMidYUp : localMidYLo;
      const voronoiDiff = hitLo.dist - hitUp.dist;
      const sepBand = Math.max(0.003, Math.min(bestLip.r * 0.16, localGap * 0.24));

      const upVoronoiClear = THREE.MathUtils.smoothstep(voronoiDiff, sepBand * 0.05, sepBand);
      const loVoronoiClear = THREE.MathUtils.smoothstep(-voronoiDiff, sepBand * 0.05, sepBand);

      const upEnvRegion = THREE.MathUtils.smoothstep(
        vy,
        localMidY - sepBand * 0.25,
        localMidY + sepBand * 0.85
      );
      const loEnvRegion =
        1 -
        THREE.MathUtils.smoothstep(
          vy,
          localMidY - sepBand * 0.85,
          localMidY + sepBand * 0.25
        );

      // Inside the lip flange thickness (between localMidY and lip ridge), clamp vertical distance
      // so the outer lip ridge & inner bevel translate coherently as one soft edge instead of folding!
      const upRadialDist =
        vy < upAtUp.y && vy >= localMidYUp
          ? Math.hypot(vx - upAtUp.x, vz - upAtUp.z)
          : hitUp.dist;
      const loRadialDist =
        vy > loAtLo.y && vy <= localMidYLo
          ? Math.hypot(vx - loAtLo.x, vz - loAtLo.z)
          : hitLo.dist;

      const upEnv = smoothFalloff(hitUp.dist / (hitUp.r * 1.38)) * upEnvRegion * hw;
      const upCloseEnv =
        smoothFalloff(upRadialDist / (hitUp.r * closeReach)) * upVoronoiClear * hw;

      // Record per-pin Voronoi separation masks for live pin sculpting below
      vertexUpPinMask = upVoronoiClear * upEnvRegion;
      vertexLoPinMask = loVoronoiClear * loEnvRegion;
      vertexUpVoronoi = upVoronoiClear;
      vertexLoVoronoi = loVoronoiClear;

      if (upEnv > 1e-4) {
        const upCornerT = Math.abs(hitUp.u * 2 - 1);
        const upMidBell = Math.pow(Math.max(0, 1 - upCornerT), 1.2);
        const upSideDip = Math.pow(Math.sin(upCornerT * Math.PI), 1.4);
        const upArchBell = Math.pow(Math.max(0, 1 - upCornerT), 1.4);

        addDelta(
          'proc_upperLipLift',
          v,
          0,
          lipMidAmpY * 1.05 * upEnv * (0.2 + 0.8 * upMidBell),
          mouthPuckerAmpZ * 0.28 * upEnv * upMidBell
        );
        addDelta(
          'proc_upperLipDrop',
          v,
          0,
          -lipMidAmpY * 0.95 * upEnv * (0.2 + 0.8 * upMidBell),
          -mouthPuckerAmpZ * 0.14 * upEnv * upMidBell
        );
        addDelta(
          'proc_upperLipCurveUp',
          v,
          0,
          lipMidAmpY * 0.92 * upEnv * upArchBell,
          mouthPuckerAmpZ * 0.18 * upEnv * upArchBell
        );
        addDelta(
          'proc_upperLipCurveDown',
          v,
          0,
          -lipMidAmpY * 0.88 * upEnv * upArchBell,
          -mouthPuckerAmpZ * 0.14 * upEnv * upArchBell
        );
        // Upper lip purse: shrink very small toward center X and arch upper lip upward into top of W
        addDelta(
          'proc_upperLipPurse',
          v,
          -vx * 0.62 * upEnv * (0.25 + 0.75 * upCornerT),
          lipMidAmpY * (0.72 * upMidBell - 0.34 * upSideDip) * upEnv,
          mouthPuckerAmpZ * 0.75 * upEnv * (0.4 + 0.6 * upMidBell)
        );
        // Oval O funnel (upper half): sides inward, upper lip center lifted high
        addDelta(
          'proc_mouthFunnelO',
          v,
          -vx * 0.36 * upEnv * upCornerT,
          lipMidAmpY * 1.15 * upEnv * (0.35 + 0.65 * upMidBell),
          mouthPuckerAmpZ * 0.52 * upEnv * (0.45 + 0.55 * upMidBell)
        );
        // Flatten upper lip U/smile curvature toward a level horizontal seam
        const upFlatDy = THREE.MathUtils.clamp(
          upFlatTargetY - upAtUp.y,
          -lipMidAmpY * 1.45,
          lipMidAmpY * 1.45
        );
        addDelta(
          'proc_lipFlatten',
          v,
          0,
          upFlatDy * 0.9 * upEnv,
          (seamAtUp.z - upAtUp.z) * 0.18 * upEnv
        );
        // Upper lip roll inward over teeth / flare outward
        addDelta(
          'proc_upperLipRollIn',
          v,
          -vx * 0.08 * upEnv,
          -lipMidAmpY * 0.48 * upEnv * (0.25 + 0.75 * upMidBell),
          -mouthPuckerAmpZ * 0.92 * upEnv * (0.3 + 0.7 * upMidBell)
        );
        addDelta(
          'proc_upperLipFlareOut',
          v,
          0,
          lipMidAmpY * 0.36 * upEnv * (0.25 + 0.75 * upMidBell),
          mouthPuckerAmpZ * 0.94 * upEnv * (0.3 + 0.7 * upMidBell)
        );
      }
      if (upCloseEnv > 1e-4) {
        const u = hitUpStation.u;
        const upGapY = Math.max(eyeScale * 0.06, upAtUp.y - seamAtUp.y);
        const cornerEase = Math.sin(u * Math.PI);
        const frontArchW =
          (0.24 + 0.76 * Math.pow(cornerEase, 2.2)) * THREE.MathUtils.smoothstep(cornerEase, 0, 0.35);
        const closePullY = -upGapY * upperShare * 0.98 * upCloseEnv * frontArchW;
        const closeShiftZ =
          ((seamAtUp.z - upAtUp.z) * 0.22 + mouthPuckerAmpZ * 0.04) * upCloseEnv * cornerEase;
        addDelta('proc_mouthClose', v, 0, closePullY, closeShiftZ);

        // Mid-side lip seal bell (peaks near u=0.25 & 0.75, 0 at front midline u=0.5 & corners u=0,1)
        const s2 = Math.sin(u * Math.PI * 2);
        const sideBell = Math.min(1, s2 * s2 * (0.45 + 0.85 * cornerEase)) * 0.76;
        if (sideBell > 1e-4) {
          addDelta(
            'proc_mouthCloseSides',
            v,
            0,
            -upGapY * upperShare * 0.98 * upCloseEnv * sideBell,
            (seamAtUp.z - upAtUp.z) * 0.16 * upCloseEnv * sideBell
          );
        }

        // Inward lateral/depth lip tuck along arch
        const tuckMag = Math.max(eyeScale * 0.12, mouthHalfW * 0.085);
        addDelta(
          'proc_mouthCloseTuck',
          v,
          -sideSign * tuckMag * upCloseEnv * (0.25 + 0.75 * cornerEase),
          0,
          (seamAtUp.z - upAtUp.z) * 0.35 * upCloseEnv * cornerEase
        );
      }

      const loEnv = smoothFalloff(hitLo.dist / (hitLo.r * 1.38)) * loEnvRegion * hw;
      const loCloseEnv =
        smoothFalloff(loRadialDist / (hitLo.r * closeReach)) * loVoronoiClear * hw;

      if (loEnv > 1e-4) {
        const loCornerT = Math.abs(hitLo.u * 2 - 1);
        const loMidBell = Math.pow(Math.max(0, 1 - loCornerT), 1.2);
        const loSideLift = Math.pow(Math.sin(loCornerT * Math.PI), 1.4);

        addDelta(
          'proc_lowerLipDrop',
          v,
          0,
          -lipMidAmpY * 1.15 * loEnv * (0.18 + 0.82 * loMidBell),
          mouthPuckerAmpZ * 0.22 * loEnv * loMidBell
        );
        addDelta(
          'proc_lowerLipRaise',
          v,
          0,
          lipMidAmpY * 1.05 * loEnv * (0.18 + 0.82 * loMidBell),
          -mouthPuckerAmpZ * 0.12 * loEnv * loMidBell
        );
        // Lower lip purse: shrink very small toward center X while keeping downward cup for W shape
        addDelta(
          'proc_lowerLipPurse',
          v,
          -vx * 0.62 * loEnv * (0.25 + 0.75 * loCornerT),
          lipMidAmpY * (-0.36 * loMidBell + 0.28 * loSideLift) * loEnv,
          mouthPuckerAmpZ * 0.68 * loEnv * (0.4 + 0.6 * loMidBell)
        );
        // Oval O funnel (lower half): sides inward, lower lip bottom pushed lower
        addDelta(
          'proc_mouthFunnelO',
          v,
          -vx * 0.36 * loEnv * loCornerT,
          -lipMidAmpY * 1.25 * loEnv * (0.35 + 0.65 * loMidBell),
          mouthPuckerAmpZ * 0.52 * loEnv * (0.45 + 0.55 * loMidBell)
        );
        // Flatten lower lip U/smile curvature toward a level horizontal seam
        const loFlatDy = THREE.MathUtils.clamp(
          loFlatTargetY - loAtLo.y,
          -lipMidAmpY * 1.45,
          lipMidAmpY * 1.45
        );
        addDelta(
          'proc_lipFlatten',
          v,
          0,
          loFlatDy * 0.9 * loEnv,
          (seamAtLo.z - loAtLo.z) * 0.18 * loEnv
        );
        // Lower lip roll inward under upper teeth / flare outward
        addDelta(
          'proc_lowerLipRollIn',
          v,
          -vx * 0.08 * loEnv,
          lipMidAmpY * 0.52 * loEnv * (0.25 + 0.75 * loMidBell),
          -mouthPuckerAmpZ * 0.95 * loEnv * (0.3 + 0.7 * loMidBell)
        );
        addDelta(
          'proc_lowerLipFlareOut',
          v,
          0,
          -lipMidAmpY * 0.44 * loEnv * (0.25 + 0.75 * loMidBell),
          mouthPuckerAmpZ * 0.95 * loEnv * (0.3 + 0.7 * loMidBell)
        );
      }
      if (loCloseEnv > 1e-4) {
        const u = hitLoStation.u;
        const loGapY = Math.max(eyeScale * 0.06, seamAtLo.y - loAtLo.y);
        const cornerEase = Math.sin(u * Math.PI);
        const frontArchW =
          (0.24 + 0.76 * Math.pow(cornerEase, 2.2)) * THREE.MathUtils.smoothstep(cornerEase, 0, 0.35);
        const closePullY = loGapY * lowerShare * 0.98 * loCloseEnv * frontArchW;
        const closeShiftZ =
          ((seamAtLo.z - loAtLo.z) * 0.22 + mouthPuckerAmpZ * 0.04) * loCloseEnv * cornerEase;
        addDelta('proc_mouthClose', v, 0, closePullY, closeShiftZ);

        // Mid-side lip seal bell (peaks near u=0.25 & 0.75, 0 at front midline u=0.5 & corners u=0,1)
        const s2 = Math.sin(u * Math.PI * 2);
        const sideBell = Math.min(1, s2 * s2 * (0.45 + 0.85 * cornerEase)) * 0.76;
        if (sideBell > 1e-4) {
          addDelta(
            'proc_mouthCloseSides',
            v,
            0,
            loGapY * lowerShare * 0.98 * loCloseEnv * sideBell,
            (seamAtLo.z - loAtLo.z) * 0.16 * loCloseEnv * sideBell
          );
        }

        // Inward lateral/depth lip tuck along arch
        const tuckMag = Math.max(eyeScale * 0.12, mouthHalfW * 0.085);
        addDelta(
          'proc_mouthCloseTuck',
          v,
          -sideSign * tuckMag * loCloseEnv * (0.25 + 0.75 * cornerEase),
          0,
          (seamAtLo.z - loAtLo.z) * 0.35 * loCloseEnv * cornerEase
        );
      }
    }

    // ---------------------------------------------------------
    // 3. CHEEK PUFF & SMILE CHEEK-APPLE COUPLING
    // ---------------------------------------------------------
    if (cheekEnv > 1e-4) {
      touched = true;
      // Soft outward normal + lateral/forward balloon inflation
      const outX = nAnchor.x * 0.55 + cheekSide * 0.45;
      const outY = nAnchor.y * 0.3;
      const outZ = Math.max(0.2, nAnchor.z) * 0.65;
      addDelta(
        'proc_cheekPuff',
        v,
        outX * cheekPuffAmp * cheekEnv,
        outY * cheekPuffAmp * 0.4 * cheekEnv,
        outZ * cheekPuffAmp * 0.85 * cheekEnv
      );

      // Coupled zygomatic cheek raise during smiles so smiling looks genuinely alive
      addDelta(
        'proc_mouthSmile',
        v,
        cheekSide * cheekPuffAmp * 0.14 * cheekEnv,
        cheekPuffAmp * 0.42 * cheekEnv,
        cheekPuffAmp * 0.22 * cheekEnv
      );
    }

    // ---------------------------------------------------------
    // 4. NOSTRIL FLARE
    // ---------------------------------------------------------
    const dNosL = Math.hypot(vx - nostrilLPos[0], vy - nostrilLPos[1], vz - nostrilLPos[2]);
    const dNosR = Math.hypot(vx - nostrilRPos[0], vy - nostrilRPos[1], vz - nostrilRPos[2]);
    const nosDist = Math.min(dNosL, dNosR);
    const nosSide = dNosL <= dNosR ? 1 : -1;
    const nosEnv = smoothFalloff(nosDist / (nostrilRad * 1.35)) * hw;
    if (nosEnv > 1e-4) {
      touched = true;
      addDelta(
        'proc_nostrilFlare',
        v,
        nosSide * nostrilFlareAmp * 1.0 * nosEnv,
        nostrilFlareAmp * 0.45 * nosEnv,
        nostrilFlareAmp * 0.35 * nosEnv
      );
    }

    // ---------------------------------------------------------
    // 5. SPARSE PER-PIN LIVE SCULPT WEIGHTS & REFERENCE VERTEX
    // ---------------------------------------------------------
    const upPinMask = lipEnv > 1e-4 ? vertexUpPinMask : 0;
    const loPinMask = lipEnv > 1e-4 ? vertexLoPinMask : 0;
    const upVoronoiRef = lipEnv > 1e-4 ? vertexUpVoronoi : 0;
    const loVoronoiRef = lipEnv > 1e-4 ? vertexLoVoronoi : 0;

    for (let p = 0; p < EXPRESSION_LANDMARK_IDS.length; p++) {
      const pid = EXPRESSION_LANDMARK_IDS[p];
      const lmPt = landmarks[pid];
      const dPin = Math.hypot(
        vx - lmPt.position[0],
        vy - lmPt.position[1],
        vz - lmPt.position[2]
      );
      const isUpperLipPin = UPPER_LIP_PIN_SET.has(pid);
      const isLowerLipPin = LOWER_LIP_PIN_SET.has(pid);

      // Track closest head vertex (preferring upper-side vertices for upper lip pins & lower-side for lower lip pins)
      let refScore = dPin;
      if (isUpperLipPin && upVoronoiRef <= 0.2) refScore += 10;
      else if (isLowerLipPin && loVoronoiRef <= 0.2) refScore += 10;
      if (refScore < pinRefBestScore[pid]) {
        pinRefBestScore[pid] = refScore;
        pinRefBestIdx[pid] = v;
        pinRefBestAnchor[pid][0] = vx;
        pinRefBestAnchor[pid][1] = vy;
        pinRefBestAnchor[pid][2] = vz;
      }

      const pinRad = Math.max(0.014, lmPt.radius * 1.15);
      if (dPin < pinRad) {
        let w = smoothFalloff(dPin / pinRad) * hw;
        if (BROW_PIN_SET.has(pid)) {
          w *= eyeGuardBrow;
        } else if (isUpperLipPin) {
          w *= upPinMask;
        } else if (isLowerLipPin) {
          w *= loPinMask;
        }
        if (w > 1e-4) {
          pinVertLists[pid].push(v);
          pinWeightLists[pid].push(w);
        }
      }
    }

    if (touched) activeVertexCount++;
  }

  // Package sparse PinDeformMeshBinding
  const pinMap: Partial<Record<FaceExpressionLandmarkId, PinInfluenceEntry>> = {};
  for (const id of EXPRESSION_LANDMARK_IDS) {
    const vList = pinVertLists[id];
    const wList = pinWeightLists[id];
    const refIdx = pinRefBestIdx[id];
    const refAnc = pinRefBestAnchor[id];
    const lmPos = landmarks[id].position;
    if (vList.length > 0 || refIdx >= 0) {
      pinMap[id] = {
        vertIndices: new Uint32Array(vList),
        weights: new Float32Array(wList),
        refVertIdx: refIdx,
        refOffsetAnchor:
          refIdx >= 0
            ? [lmPos[0] - refAnc[0], lmPos[1] - refAnc[1], lmPos[2] - refAnc[2]]
            : [0, 0, 0],
      };
    }
  }
  const pinBinding: PinDeformMeshBinding = {
    mesh: sm,
    restPositions,
    deltaAnchorToMesh,
    meshToAnchor,
    pins: pinMap,
  };

  // Attach baked morph buffers onto clonedGeo (preserving any existing native morphs!)
  if (!clonedGeo.morphAttributes.position) {
    clonedGeo.morphAttributes.position = [];
  }
  // Remove any stale proc_ attributes before appending
  clonedGeo.morphAttributes.position = clonedGeo.morphAttributes.position.filter(
    (attr) => !attr.name || !attr.name.startsWith('proc_')
  );

  const indices: Partial<Record<ProcMorphName, number>> = {};
  for (const name of PROC_MORPH_NAMES) {
    const attr = new THREE.Float32BufferAttribute(deltaArrays[name], 3);
    attr.name = name;
    const morphIdx = clonedGeo.morphAttributes.position.length;
    clonedGeo.morphAttributes.position.push(attr);
    indices[name] = morphIdx;
  }

  // Refresh mesh morphTargetDictionary & morphTargetInfluences cleanly for WebGPU SkinningNode/MorphTargetNode
  sm.updateMorphTargets();
  if (sm.morphTargetDictionary) {
    for (const name of PROC_MORPH_NAMES) {
      const idx = indices[name];
      if (idx !== undefined) {
        sm.morphTargetDictionary[name] = idx;
      }
    }
  }

  return {
    binding: { mesh: sm, indices },
    pinBinding,
    activeVertexCount,
  };
}

/**
 * Evaluates target weights for all 14 procedural expression blendshapes from FaceParams,
 * respecting the `attachMouth` toggle and gracefully attenuating mouth expression during active speech.
 */
export function resolveExpressionMorphTargets(
  rawFace: FaceParams | null | undefined,
  options?: {
    strength?: number;
    speechOpenEnergy?: number;
  }
): Record<ProcMorphName, number> {
  const out: Record<ProcMorphName, number> = {
    proc_browInnerUp: 0,
    proc_browInnerDown: 0,
    proc_browMidUp: 0,
    proc_browMidDown: 0,
    proc_browOuterUp: 0,
    proc_browOuterDown: 0,
    proc_mouthSmile: 0,
    proc_mouthFrown: 0,
    proc_mouthWide: 0,
    proc_mouthPucker: 0,
    proc_upperLipLift: 0,
    proc_upperLipDrop: 0,
    proc_lowerLipDrop: 0,
    proc_lowerLipRaise: 0,
    proc_mouthClose: 0,
    proc_mouthCloseSides: 0,
    proc_mouthCloseTuck: 0,
    proc_upperLipPurse: 0,
    proc_lowerLipPurse: 0,
    proc_mouthFunnelO: 0,
    proc_lipFlatten: 0,
    proc_upperLipRollIn: 0,
    proc_upperLipFlareOut: 0,
    proc_lowerLipRollIn: 0,
    proc_lowerLipFlareOut: 0,
    proc_upperLipCurveUp: 0,
    proc_upperLipCurveDown: 0,
    proc_mouthGrow: 0,
    proc_mouthShrink: 0,
    proc_cheekPuff: 0,
    proc_nostrilFlare: 0,
  };
  if (!rawFace) return out;

  const f = normalizeFaceParams(rawFace);
  const strength = THREE.MathUtils.clamp(options?.strength ?? 1.0, 0.35, 1.85);
  const attachMouth = f.attachMouth !== false;
  // Slightly soften static expression mouth morphs while the character is actively articulating wide vowels
  const speechFade = 1 - THREE.MathUtils.clamp(options?.speechOpenEnergy ?? 0, 0, 1) * 0.42;
  const mouthScale = attachMouth ? strength * speechFade : 0;

  const bIn = THREE.MathUtils.clamp(f.browInner ?? 0, -1, 1);
  const bMid = THREE.MathUtils.clamp(f.browMid ?? 0, -1, 1);
  const bOut = THREE.MathUtils.clamp(f.browOuter ?? 0, -1, 1);

  out.proc_browInnerUp = Math.max(0, bIn) * strength;
  out.proc_browInnerDown = Math.max(0, -bIn) * strength;
  out.proc_browMidUp = Math.max(0, bMid) * strength;
  out.proc_browMidDown = Math.max(0, -bMid) * strength;
  out.proc_browOuterUp = Math.max(0, bOut) * strength;
  out.proc_browOuterDown = Math.max(0, -bOut) * strength;

  const mCorner = THREE.MathUtils.clamp(f.mouthCornerY ?? f.smile ?? 0, -1, 1);
  const mWidth = THREE.MathUtils.clamp(f.mouthWidth ?? 0, -1, 1);
  const uLip = THREE.MathUtils.clamp(f.upperLipLift ?? 0, -1, 1);
  const lLip = THREE.MathUtils.clamp(f.lowerLipDrop ?? 0, -1, 1);

  out.proc_mouthSmile = Math.max(0, mCorner) * mouthScale;
  out.proc_mouthFrown = Math.max(0, -mCorner) * mouthScale;
  out.proc_mouthWide = Math.max(0, mWidth) * mouthScale;
  out.proc_mouthPucker = Math.max(0, -mWidth) * mouthScale;
  out.proc_upperLipLift = THREE.MathUtils.clamp(uLip, -0.5, 1) * mouthScale;
  out.proc_lowerLipDrop = THREE.MathUtils.clamp(lLip, -0.5, 1) * mouthScale;
  const baseClose = attachMouth
    ? THREE.MathUtils.clamp(f.mouthClose ?? 0, 0, 1) * Math.min(1.35, strength) * speechFade
    : 0;
  out.proc_mouthClose = baseClose;
  out.proc_mouthCloseSides = baseClose;
  out.proc_mouthCloseTuck = baseClose * 0.4;

  out.proc_cheekPuff = THREE.MathUtils.clamp(f.cheekPuff ?? 0, -0.5, 1) * strength;
  out.proc_nostrilFlare = THREE.MathUtils.clamp(f.nostrilFlare ?? 0, 0, 1.5) * strength;

  return out;
}
