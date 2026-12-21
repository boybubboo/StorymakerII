import * as THREE from 'three';
import type { CharacterMuzzleConfig } from '../../types/maker';

/**
 * Analytic 3D nose-tip pad descriptor for equine/horse muzzles.
 * Uses a tilted, gently arched snout-cap SDF (rather than a pinched ellipsoid)
 * so the beige patch wraps the entire bulbous nose-tip dome behind the nostrils
 * and sweeps gracefully backward along the overhanging upper lip to the smile corner,
 * with user-adjustable depth and height. Evaluated identically on CPU and GPU.
 */
export interface HorseMuzzlePadParams {
  /** Bind-pose reference origin anchored on the front nose-tip cushion */
  center: THREE.Vector3;
  /** Snout-local upward unit vector (orthogonal to +X and axisZ) */
  axisY: THREE.Vector3;
  /** Snout-local forward unit vector pointing toward the nose tip */
  axisZ: THREE.Vector3;
  /** How far back (-lz, meters) the mid-height border reaches behind center */
  depthBack: number;
  /** Diagonal tilt of the back border along ly (+ => top stops more forward, upper lip sweeps back to mouth corner) */
  topSlope: number;
  /** Gentle quadratic side rounding (meters / m^2) for a natural convex dome across the bridge & cheeks */
  sideCurve: number;
  /** 1 / sqrt(1 + topSlope^2) so dBack is true Euclidean distance in meters */
  invBackGradLen: number;
  /** Vertical top-dome limit (pad-local ly, meters) at lz = 0 */
  topBaseY: number;
  /** Subtle backward slope of the top cap along min(lz, 0) */
  topBackSlope: number;
  /** Subtle lateral arch curvature of the top dome */
  topArchCurve: number;
  /** Smooth-max rounding radius (meters) joining back wall and top dome */
  kTopRound: number;
  /** Lower-lip/chin smooth clip floor Y (pad-local meters) at lz = 0 */
  clipFloorY: number;
  /** Z-slope of clipFloorY (negative => rises slightly toward cheek corners, stays along lip in front) */
  clipFloorSlopeZ: number;
  /** Smooth-max rounding radius (meters) where the pad meets the lower-lip floor */
  clipSmoothK: number;
  /** Half-width (meters) of the soft color/fur transition band (full band = 2 * halfFeather) */
  halfFeather: number;
  /** Approximate bounding radii [rx, ry, rz] for SDF colorOnly paint volume */
  sdfPaintRadii: THREE.Vector3;
  /** Hex color of the beige nose-tip pad */
  padColorHex: string;
  /** Hex color of the surrounding coat / nasal bridge */
  bridgeColorHex: string;
  /** True when muzzle fur is disabled (suppresses fur undercoat per-pixel inside the pad) */
  suppressFurInsidePad: boolean;
}

function smaxPolyLocal(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / Math.max(k, 1e-5);
  return Math.max(a, b) + h * h * k * 0.25;
}

/**
 * Computes the analytic horse nose-tip pad parameters directly from the
 * sculpted muzzle spline, nostril placement, mouth anchor, and user patchDepth / patchHeight sliders.
 */
export function computeHorseMuzzlePadParams(args: {
  muzzlePts: readonly THREE.Vector3[];
  muzzleDir: THREE.Vector3;
  muzzleUp: THREE.Vector3;
  muzzleTiltRad: number;
  muzzleCfg: CharacterMuzzleConfig;
  bridgeColorHex: string;
  mouthAnchorY: number;
  nostrilHeightOffset: number;
  nostrilForwardOffset: number;
  muzzleFurEnabled: boolean;
}): HorseMuzzlePadParams {
  const {
    muzzlePts,
    muzzleDir,
    muzzleUp,
    muzzleTiltRad,
    muzzleCfg,
    bridgeColorHex,
    mouthAnchorY,
    nostrilHeightOffset,
    nostrilForwardOffset,
    muzzleFurEnabled,
  } = args;

  const padSeg = muzzleCfg.segments[3];
  const endSeg = muzzleCfg.segments[4];
  const maxTipRx = Math.max(padSeg.rx, endSeg.rx);
  const padSegRyEff = Math.min(0.084, Math.max(padSeg.ry, Math.min(0.086, endSeg.ry) * 0.92));
  const endSegRyEff = Math.min(0.068, endSeg.ry);

  const patchDepth = THREE.MathUtils.clamp(muzzleCfg.patchDepth ?? 1.0, 0.15, 3.0);
  const patchHeight = THREE.MathUtils.clamp(muzzleCfg.patchHeight ?? 1.0, 0.2, 3.0);
  const patchOffsetY = THREE.MathUtils.clamp(muzzleCfg.patchOffsetY ?? 0.0, -0.12, 0.12);
  const patchOffsetZ = THREE.MathUtils.clamp(muzzleCfg.patchOffsetZ ?? 0.0, -0.14, 0.1);

  // Align pad frame directly to the snout axis so depth/front-back run cleanly along the snout
  // and height/high-low run cleanly perpendicular to the bridge (from chin/lip up over the nose dome).
  const frameTiltRad = THREE.MathUtils.clamp(muzzleTiltRad * 0.85, -0.35, 0.72);
  const sinT = Math.sin(frameTiltRad);
  const cosT = Math.cos(frameTiltRad);
  const axisY = new THREE.Vector3(0, cosT, sinT).normalize();
  const axisZ = new THREE.Vector3(0, -sinT, cosT).normalize();

  // Base anchor near the front nose-tip cushion (before user high/low & front/back placement offsets)
  const nostrilFwdBias = THREE.MathUtils.clamp(nostrilForwardOffset * 0.4, -0.012, 0.014);
  const nostrilUpBias = THREE.MathUtils.clamp(nostrilHeightOffset * 0.25, -0.008, 0.012);
  const customTipFwdBias = Math.max(0, endSeg.rx - 0.076) * 0.55;
  const baseCenter = muzzlePts[3]
    .clone()
    .lerp(muzzlePts[4], 0.84)
    .addScaledVector(muzzleDir, 0.008 + customTipFwdBias + nostrilFwdBias)
    .addScaledVector(muzzleUp, 0.005 + nostrilUpBias);

  // Depth back along the snout: scales cleanly from tight tip sliver (0.15x) to full snout (3.0x)
  const baseDepth = THREE.MathUtils.clamp(
    Math.max(muzzleCfg.length * 0.175, maxTipRx * 0.49),
    0.036,
    0.047
  );
  const depthBack = baseDepth * patchDepth;

  // Side-view border angle: default 0 deg sweeps gracefully backward toward the smile corner;
  // negative degrees straighten the border vertically (or tilt backward on top), positive angles sweep further back toward the jaw.
  const baseLineAngleRad = Math.atan(
    THREE.MathUtils.clamp(0.42 - (patchHeight - 1.0) * 0.12, 0.12, 0.68)
  );
  const userTiltRad = THREE.MathUtils.degToRad(
    THREE.MathUtils.clamp(muzzleCfg.patchTiltDeg ?? 0, -45, 45)
  );
  const finalLineAngleRad = THREE.MathUtils.clamp(baseLineAngleRad + userTiltRad, -1.05, 1.15);
  const topSlope = Math.tan(finalLineAngleRad);
  const invBackGradLen = Math.cos(finalLineAngleRad);
  // Gentle quadratic side rounding (~7mm at snout cheeks) so front view has a soft dome without pinching sides
  const sideCurve = 1.35;

  // Compute default top dome & smile-line floor relative to baseCenter, then grow/shrink symmetrically
  // around the patch vertical midpoint so growing patchHeight easily extends all the way down over the chin.
  const mouthRefPt = muzzlePts[4]
    .clone()
    .setY(mouthAnchorY)
    .sub(baseCenter);
  const mouthLocalY = mouthRefPt.dot(axisY);
  const defaultTopY = Math.max(0.052, padSegRyEff * 0.96);
  const defaultFloorY = Math.min(-endSegRyEff * 0.42, mouthLocalY - 0.0115);
  const midY = (defaultTopY + defaultFloorY) * 0.5;
  const baseHalfH = Math.max(0.028, (defaultTopY - defaultFloorY) * 0.5);
  const scaledHalfH = baseHalfH * patchHeight;

  const topBaseY = midY + scaledHalfH;
  const topBackSlope = -0.14;
  const topArchCurve = 1.35;
  const kTopRound = 0.020;

  const clipFloorY = midY - scaledHalfH;
  const clipFloorSlopeZ = -0.28;
  const clipSmoothK = 0.013;

  // Apply user High/Low and Front/Back placement cleanly along the snout frame
  const center = baseCenter
    .clone()
    .addScaledVector(axisY, patchOffsetY)
    .addScaledVector(axisZ, patchOffsetZ);

  // Small, smooth velvety transition (~10mm 10%->90% visible band): clearly defined nose-tip area without a harsh sticker seam
  const halfFeather = 0.0082;

  const sdfPaintRadii = new THREE.Vector3(
    Math.max(0.072, maxTipRx * 1.05),
    Math.max(0.036, Math.min(scaledHalfH * 0.78, padSegRyEff * 0.85)),
    Math.max(0.028, Math.min(depthBack * 0.65, 0.044))
  );

  return {
    center,
    axisY,
    axisZ,
    depthBack,
    topSlope,
    sideCurve,
    invBackGradLen,
    topBaseY,
    topBackSlope,
    topArchCurve,
    kTopRound,
    clipFloorY,
    clipFloorSlopeZ,
    clipSmoothK,
    halfFeather,
    sdfPaintRadii,
    padColorHex: muzzleCfg.color,
    bridgeColorHex,
    suppressFurInsidePad: !muzzleFurEnabled,
  };
}

/**
 * Evaluates approximate Euclidean signed distance (in meters) to the horse nose-tip pad.
 * Negative = inside beige nose-tip pad; 0 = border; Positive = outside (chestnut coat).
 */
export function evalHorseMuzzlePadSignedDist(
  params: HorseMuzzlePadParams,
  x: number,
  y: number,
  z: number
): number {
  const dx = x - params.center.x;
  const dy = y - params.center.y;
  const dz = z - params.center.z;

  const lx = dx;
  const ly = dy * params.axisY.y + dz * params.axisY.z;
  const lz = dy * params.axisZ.y + dz * params.axisZ.z;

  // 1. Curved diagonal back border wrapping behind nostrils & sweeping back to smile corners
  const backWallZ = -params.depthBack + params.topSlope * ly + params.sideCurve * lx * lx;
  const dBack = (backWallZ - lz) * params.invBackGradLen;

  // 2. Gently arched top dome cap (scales with patchHeight)
  const topLimitY =
    params.topBaseY + params.topBackSlope * Math.min(lz, 0.0) - params.topArchCurve * lx * lx;
  const dTop = ly - topLimitY;

  const dDome = smaxPolyLocal(dBack, dTop, params.kTopRound);

  // 3. Smooth lower-lip / chin boundary so the underside of the chin & lower jaw remain coat-colored
  const lzFloor = Math.min(lz, 0.016);
  const floorY = params.clipFloorY + lzFloor * params.clipFloorSlopeZ;
  const dFloor = floorY - ly;

  return smaxPolyLocal(dDome, dFloor, params.clipSmoothK);
}

/**
 * Evaluates smooth 0..1 beige pad coverage alpha at a bind-pose 3D point.
 */
export function evalHorseMuzzlePadAlpha(
  params: HorseMuzzlePadParams,
  x: number,
  y: number,
  z: number
): number {
  const d = evalHorseMuzzlePadSignedDist(params, x, y, z);
  const h = Math.max(0.001, params.halfFeather);
  return 1.0 - THREE.MathUtils.smoothstep(d, -h, h);
}

/**
 * Bit-for-bit matching GLSL fragment helper for per-pixel smooth horse muzzle pad rendering.
 */
export const HORSE_MUZZLE_PAD_GLSL_HELPERS = /* glsl */ `
uniform float uMuzzlePadEnabled;
uniform vec3 uMuzzlePadCenter;
uniform vec3 uMuzzlePadAxisY;
uniform vec3 uMuzzlePadAxisZ;
uniform vec4 uMuzzlePadBack; // x=depthBack, y=topSlope, z=sideCurve, w=invBackGradLen
uniform vec4 uMuzzlePadTop;  // x=topBaseY, y=topBackSlope, z=topArchCurve, w=kTopRound
uniform vec4 uMuzzlePadClip; // x=clipFloorY, y=clipFloorSlopeZ, z=clipSmoothK, w=halfFeather
uniform vec3 uMuzzlePadColor;
uniform vec3 uMuzzleBridgeColor;
uniform vec2 uMuzzlePadFurRange; // x = bridge fur cover, y = pad fur cover

float makerMuzzleSmax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 1e-5);
  return max(a, b) + h * h * k * 0.25;
}

float makerEvalHorseMuzzlePadDist(vec3 bindPos) {
  vec3 d = bindPos - uMuzzlePadCenter;
  float lx = d.x;
  float ly = dot(d, uMuzzlePadAxisY);
  float lz = dot(d, uMuzzlePadAxisZ);

  float backWallZ = -uMuzzlePadBack.x + uMuzzlePadBack.y * ly + uMuzzlePadBack.z * lx * lx;
  float dBack = (backWallZ - lz) * uMuzzlePadBack.w;

  float topLimitY = uMuzzlePadTop.x + uMuzzlePadTop.y * min(lz, 0.0) - uMuzzlePadTop.z * lx * lx;
  float dTop = ly - topLimitY;

  float dDome = makerMuzzleSmax(dBack, dTop, uMuzzlePadTop.w);

  float floorY = uMuzzlePadClip.x + min(lz, 0.016) * uMuzzlePadClip.y;
  float dFloor = floorY - ly;

  return makerMuzzleSmax(dDome, dFloor, uMuzzlePadClip.z);
}
`;
