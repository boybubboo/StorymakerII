import type {
  StoryAnimationLayer,
  StoryAnimLayerBlendMode,
  StoryAnimLayerMask,
  StoryCurveInterpolation,
  StoryFaceHeadPose,
  StoryHandPose,
  StoryKeyframeChannelCurve,
  StoryMotionChainStep,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
  StorySceneKeyframe,
  StoryWalkGaitSettings,
} from '../../types/maker';
import {
  DEFAULT_FACE,
  MOOD_PRESETS,
  type FaceParams,
  type MouthShape,
} from '../../three/animation/voiceDirector';
import {
  clampNum,
  EMPTY_PUPPET_JOINT_POSE,
  lerpVec3,
  resolveMotionChainSpans,
  STORY_EXPRESSION_PRESETS,
  STORY_PUPPET_PARTS,
  STORY_VISEME_CHART,
} from './storyHelpers';

export const BASE_LAYER_ID = 'layer_base';

export const LAYER_MASK_OPTIONS: { id: StoryAnimLayerMask; label: string }[] = [
  { id: 'fullBody', label: 'Full Body' },
  { id: 'upperBody', label: 'Upper Body Only' },
  { id: 'headFace', label: 'Head / Face Only' },
  { id: 'armsOnly', label: 'Arms Only' },
  { id: 'legsOnly', label: 'Legs Only' },
];

const UPPER_BODY_PARTS = new Set<StoryPuppetPartId>([
  'torso',
  'chest',
  'neck',
  'head',
  'leftShoulder',
  'rightShoulder',
  'leftArm',
  'rightArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftHand',
  'rightHand',
]);

const HEAD_FACE_PARTS = new Set<StoryPuppetPartId>(['neck', 'head']);

const ARMS_ONLY_PARTS = new Set<StoryPuppetPartId>([
  'leftShoulder',
  'rightShoulder',
  'leftArm',
  'rightArm',
  'leftLowerArm',
  'rightLowerArm',
  'leftHand',
  'rightHand',
]);

const LEGS_ONLY_PARTS = new Set<StoryPuppetPartId>([
  'hips',
  'leftLeg',
  'rightLeg',
  'leftLowerLeg',
  'rightLowerLeg',
  'leftFoot',
  'rightFoot',
]);

export function isPartInLayerMask(partId: StoryPuppetPartId, mask: StoryAnimLayerMask): boolean {
  switch (mask) {
    case 'fullBody':
      return true;
    case 'upperBody':
      return UPPER_BODY_PARTS.has(partId);
    case 'headFace':
      return HEAD_FACE_PARTS.has(partId);
    case 'armsOnly':
      return ARMS_ONLY_PARTS.has(partId);
    case 'legsOnly':
      return LEGS_ONLY_PARTS.has(partId);
  }
}

export function isTransformInLayerMask(mask: StoryAnimLayerMask): boolean {
  return mask === 'fullBody';
}

export function isFaceInLayerMask(mask: StoryAnimLayerMask): boolean {
  return mask === 'fullBody' || mask === 'upperBody' || mask === 'headFace';
}

export function isHandsInLayerMask(mask: StoryAnimLayerMask): boolean {
  return mask === 'fullBody' || mask === 'upperBody' || mask === 'armsOnly';
}

export function createDefaultBaseLayerMeta(): Omit<
  StoryAnimationLayer,
  'keyframes' | 'puppetPose' | 'handPoses' | 'expressionId' | 'visemeId' | 'faceParams' | 'faceHeadPose'
> {
  return {
    id: BASE_LAYER_ID,
    name: 'Base',
    isBase: true,
    visible: true,
    solo: false,
    weight: 1,
    blendMode: 'override',
    mask: 'fullBody',
    fadeIn: 0,
    fadeOut: 0,
  };
}

/**
 * Returns the ordered layer stack from bottom (Base at index 0) to top (last index).
 * Base always reflects root item.keyframes / puppetPose / handPoses / expressionId / visemeId.
 */
export function getNormalizedItemLayers(item: StorySceneItem): StoryAnimationLayer[] {
  const stored = item.animationLayers ?? [];
  const storedBase = stored.find((l) => l.isBase || l.id === BASE_LAYER_ID);
  const baseMeta = createDefaultBaseLayerMeta();

  const baseLayer: StoryAnimationLayer = {
    ...baseMeta,
    ...(storedBase ?? {}),
    id: BASE_LAYER_ID,
    isBase: true,
    name: storedBase?.name || 'Base',
    blendMode: 'override',
    keyframes: item.keyframes ?? [],
    puppetPose: item.puppetPose,
    handPoses: item.handPoses,
    expressionId: item.expressionId ?? 'neutral',
    visemeId: item.visemeId ?? 'rest',
    faceParams: item.faceParams,
    faceHeadPose: item.faceHeadPose,
  };

  const upperLayers: StoryAnimationLayer[] = stored
    .filter((l) => !l.isBase && l.id !== BASE_LAYER_ID)
    .map((l) => ({
      ...l,
      isBase: false,
      visible: l.visible !== false,
      weight: clampNum(l.weight ?? 1, 0, 1),
      blendMode: l.blendMode ?? 'override',
      mask: l.mask ?? 'fullBody',
      fadeIn: clampNum(l.fadeIn ?? 0, 0, 5),
      fadeOut: clampNum(l.fadeOut ?? 0, 0, 5),
      keyframes: l.keyframes ?? [],
    }));

  return [baseLayer, ...upperLayers];
}

export function getActiveTargetLayer(item: StorySceneItem): StoryAnimationLayer {
  const layers = getNormalizedItemLayers(item);
  const targetId = item.activeLayerId ?? BASE_LAYER_ID;
  return layers.find((l) => l.id === targetId) ?? layers[0];
}

/**
 * Commits an update to either Base (writing back onto root item fields + Base metadata)
 * or an upper layer inside `item.animationLayers`.
 */
export function commitLayerPatchToItem(
  item: StorySceneItem,
  layerId: string,
  updater: (layer: StoryAnimationLayer) => StoryAnimationLayer
): StorySceneItem {
  const layers = getNormalizedItemLayers(item);
  const idx = layers.findIndex((l) => l.id === layerId);
  const targetIdx = idx >= 0 ? idx : 0;
  const current = layers[targetIdx];
  const updated = updater(current);

  const nextLayers = layers.map((l, i) => (i === targetIdx ? updated : l));
  const nextBase = nextLayers[0];
  const serializedLayers: StoryAnimationLayer[] = [
    {
      ...nextBase,
      keyframes: [],
      puppetPose: undefined,
      handPoses: undefined,
      expressionId: undefined,
      visemeId: undefined,
      faceParams: undefined,
      faceHeadPose: undefined,
    },
    ...nextLayers.slice(1),
  ];

  if (targetIdx === 0 || updated.isBase) {
    return {
      ...item,
      keyframes: updated.keyframes,
      puppetPose: updated.puppetPose,
      handPoses: updated.handPoses,
      expressionId: updated.expressionId,
      visemeId: updated.visemeId,
      faceParams: updated.faceParams,
      faceHeadPose: updated.faceHeadPose,
      animationLayers: serializedLayers,
    };
  }

  return {
    ...item,
    animationLayers: serializedLayers,
  };
}

export function getEffectiveLayerWeight(
  layer: StoryAnimationLayer,
  timeNorm: number,
  durationSec: number
): number {
  const dur = Math.max(0.2, durationSec);
  const tSec = clampNum(timeNorm, 0, 1) * dur;
  const fadeInFactor = layer.fadeIn > 0.005 ? clampNum(tSec / layer.fadeIn, 0, 1) : 1;
  const fadeOutFactor =
    layer.fadeOut > 0.005 ? clampNum((dur - tSec) / layer.fadeOut, 0, 1) : 1;
  return clampNum(layer.weight, 0, 1) * Math.min(fadeInFactor, fadeOutFactor);
}

export function resolveActiveRenderLayers(layers: StoryAnimationLayer[]): StoryAnimationLayer[] {
  const anySolo = layers.some((l) => Boolean(l.solo) && l.visible);
  return anySolo ? layers.filter((l) => Boolean(l.solo) && l.visible) : layers.filter((l) => l.visible);
}

// ======================= CUBIC BEZIER CURVE EVALUATION =======================

function evalCubicBezier1D(p0: number, p1: number, p2: number, p3: number, tau: number): number {
  const u = 1 - tau;
  return (
    u * u * u * p0 +
    3 * u * u * tau * p1 +
    3 * u * tau * tau * p2 +
    tau * tau * tau * p3
  );
}

export function getSegmentBezierHandles(
  k0: StorySceneKeyframe,
  k1: StorySceneKeyframe,
  channelKey: string,
  v0: number,
  v1: number
): {
  interp: StoryCurveInterpolation;
  outDt: number;
  outDv: number;
  inDt: number;
  inDv: number;
} {
  const span = Math.max(1e-4, k1.time - k0.time);
  const c0 = k0.channelCurves?.[channelKey];
  const c1 = k1.channelCurves?.[channelKey];
  const interp: StoryCurveInterpolation = k0.holdPose
    ? 'stepped'
    : c0?.interp ?? k0.curvePreset ?? 'linear';

  if (interp === 'stepped') {
    return { interp, outDt: 0, outDv: 0, inDt: 0, inDv: 0 };
  }

  let outDt = span * 0.33;
  let outDv = (v1 - v0) * 0.33;
  let inDt = -span * 0.33;
  let inDv = -(v1 - v0) * 0.33;

  if (interp === 'smooth') {
    outDt = span * 0.36;
    outDv = 0;
    inDt = -span * 0.36;
    inDv = 0;
  } else if (interp === 'snappy') {
    outDt = span * 0.14;
    outDv = (v1 - v0) * 0.72;
    inDt = -span * 0.22;
    inDv = 0;
  }

  if (c0?.outHandle) {
    outDt = clampNum(c0.outHandle[0], 0, span);
    outDv = c0.outHandle[1];
  }
  if (c1?.inHandle) {
    inDt = clampNum(c1.inHandle[0], -span, 0);
    inDv = c1.inHandle[1];
  }

  return { interp, outDt, outDv, inDt, inDv };
}

export function evaluateSegmentScalar(
  k0: StorySceneKeyframe,
  k1: StorySceneKeyframe,
  channelKey: string,
  v0: number,
  v1: number,
  timeNorm: number
): number {
  const span = Math.max(1e-5, k1.time - k0.time);
  const { interp, outDt, outDv, inDt, inDv } = getSegmentBezierHandles(
    k0,
    k1,
    channelKey,
    v0,
    v1
  );

  if (interp === 'stepped') return v0;
  if (
    interp === 'linear' &&
    !k0.channelCurves?.[channelKey]?.outHandle &&
    !k1.channelCurves?.[channelKey]?.inHandle
  ) {
    const u = clampNum((timeNorm - k0.time) / span, 0, 1);
    return v0 + (v1 - v0) * u;
  }

  const t0 = k0.time;
  const t1 = k0.time + outDt;
  const t2 = k1.time + inDt;
  const t3 = k1.time;

  // Solve t(tau) = timeNorm via binary search (monotonic since handles clamped to [0, span])
  let lo = 0;
  let hi = 1;
  for (let iter = 0; iter < 14; iter++) {
    const mid = (lo + hi) * 0.5;
    const tMid = evalCubicBezier1D(t0, t1, t2, t3, mid);
    if (tMid < timeNorm) lo = mid;
    else hi = mid;
  }
  const tau = (lo + hi) * 0.5;
  return evalCubicBezier1D(v0, v0 + outDv, v1 + inDv, v1, tau);
}

export function evaluateKeyframesScalarAtTime(
  sortedKfs: StorySceneKeyframe[],
  channelKey: string,
  read: (kf: StorySceneKeyframe) => number,
  timeNorm: number,
  fallback: number
): number {
  if (sortedKfs.length === 0) return fallback;
  if (sortedKfs.length === 1 || timeNorm <= sortedKfs[0].time) {
    return read(sortedKfs[0]);
  }
  const last = sortedKfs[sortedKfs.length - 1];
  if (timeNorm >= last.time) return read(last);

  for (let i = 0; i < sortedKfs.length - 1; i++) {
    const k0 = sortedKfs[i];
    const k1 = sortedKfs[i + 1];
    if (timeNorm >= k0.time && timeNorm <= k1.time) {
      return evaluateSegmentScalar(k0, k1, channelKey, read(k0), read(k1), timeNorm);
    }
  }
  return fallback;
}

// ======================= LAYERED TRANSFORM & POSE EVALUATION =======================

function evaluateSingleLayerTransform(
  layer: StoryAnimationLayer,
  timeNorm: number,
  fallbackPos: [number, number, number],
  fallbackRot: [number, number, number],
  fallbackScale: [number, number, number]
): {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
} {
  const kfs = (layer.keyframes ?? []).filter((k) => !k.kind || k.kind === 'transform');
  if (kfs.length === 0) {
    return {
      position: fallbackPos,
      rotationDeg: fallbackRot,
      scale: fallbackScale,
    };
  }
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  return {
    position: [
      evaluateKeyframesScalarAtTime(sorted, 'pos.x', (k) => k.position[0], timeNorm, fallbackPos[0]),
      evaluateKeyframesScalarAtTime(sorted, 'pos.y', (k) => k.position[1], timeNorm, fallbackPos[1]),
      evaluateKeyframesScalarAtTime(sorted, 'pos.z', (k) => k.position[2], timeNorm, fallbackPos[2]),
    ],
    rotationDeg: [
      evaluateKeyframesScalarAtTime(sorted, 'rot.x', (k) => k.rotationDeg[0], timeNorm, fallbackRot[0]),
      evaluateKeyframesScalarAtTime(sorted, 'rot.y', (k) => k.rotationDeg[1], timeNorm, fallbackRot[1]),
      evaluateKeyframesScalarAtTime(sorted, 'rot.z', (k) => k.rotationDeg[2], timeNorm, fallbackRot[2]),
    ],
    scale: [
      evaluateKeyframesScalarAtTime(sorted, 'scale.x', (k) => k.scale[0], timeNorm, fallbackScale[0]),
      evaluateKeyframesScalarAtTime(sorted, 'scale.y', (k) => k.scale[1], timeNorm, fallbackScale[1]),
      evaluateKeyframesScalarAtTime(sorted, 'scale.z', (k) => k.scale[2], timeNorm, fallbackScale[2]),
    ],
  };
}

export function evaluateLayeredItemTransform(
  item: StorySceneItem,
  timeNorm: number,
  durationSec = 8
): {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
} {
  const allLayers = getNormalizedItemLayers(item);
  const active = resolveActiveRenderLayers(allLayers);
  if (active.length === 0) {
    return { position: [0, 0, 0], rotationDeg: [0, 0, 0], scale: [1, 1, 1] };
  }

  let pos: [number, number, number] = [...item.position];
  let rot: [number, number, number] = [...item.rotationDeg];
  let scl: [number, number, number] = [...item.scale];
  let hasBase = false;

  for (const layer of active) {
    if (!isTransformInLayerMask(layer.mask)) continue;
    const w = getEffectiveLayerWeight(layer, timeNorm, durationSec);
    if (w <= 0.001) continue;

    if (layer.isBase) {
      const baseEval = evaluateSingleLayerTransform(
        layer,
        timeNorm,
        item.position,
        item.rotationDeg,
        item.scale
      );
      pos = lerpVec3([0, 0, 0], baseEval.position, w);
      rot = lerpVec3([0, 0, 0], baseEval.rotationDeg, w);
      scl = lerpVec3([1, 1, 1], baseEval.scale, w);
      hasBase = true;
    } else {
      if (!hasBase) {
        pos = [0, 0, 0];
        rot = [0, 0, 0];
        scl = [1, 1, 1];
        hasBase = true;
      }
      if (layer.keyframes.length === 0) continue;
      const layerEval = evaluateSingleLayerTransform(
        layer,
        timeNorm,
        [0, 0, 0],
        [0, 0, 0],
        [1, 1, 1]
      );
      if (layer.blendMode === 'additive') {
        pos = [
          pos[0] + layerEval.position[0] * w,
          pos[1] + layerEval.position[1] * w,
          pos[2] + layerEval.position[2] * w,
        ];
        rot = [
          rot[0] + layerEval.rotationDeg[0] * w,
          rot[1] + layerEval.rotationDeg[1] * w,
          rot[2] + layerEval.rotationDeg[2] * w,
        ];
        scl = [
          scl[0] + (layerEval.scale[0] - 1) * w,
          scl[1] + (layerEval.scale[1] - 1) * w,
          scl[2] + (layerEval.scale[2] - 1) * w,
        ];
      } else {
        pos = lerpVec3(pos, layerEval.position, w);
        rot = lerpVec3(rot, layerEval.rotationDeg, w);
        scl = lerpVec3(scl, layerEval.scale, w);
      }
    }
  }

  return { position: pos, rotationDeg: rot, scale: scl };
}

function evaluateSingleLayerPuppetPose(
  layer: StoryAnimationLayer,
  timeNorm: number
): Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> | undefined {
  const sortedKfs = [...(layer.keyframes ?? [])].sort((a, b) => a.time - b.time);
  const poseKfs = sortedKfs.filter((k) => Boolean(k.puppetPose));
  if (poseKfs.length === 0) return layer.puppetPose;
  if (poseKfs.length === 1) return poseKfs[0].puppetPose;
  if (timeNorm <= poseKfs[0].time) return poseKfs[0].puppetPose;
  const last = poseKfs[poseKfs.length - 1];
  if (timeNorm >= last.time) return last.puppetPose;

  for (let i = 0; i < poseKfs.length - 1; i++) {
    const k0 = poseKfs[i];
    const k1 = poseKfs[i + 1];
    if (timeNorm >= k0.time && timeNorm <= k1.time) {
      if (k0.holdPose) return k0.puppetPose;
      const blended: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> = {};
      for (const p of STORY_PUPPET_PARTS) {
        const a = k0.puppetPose?.[p.id];
        const b = k1.puppetPose?.[p.id];
        if (!a && !b) continue;
        const pa = a ?? EMPTY_PUPPET_JOINT_POSE;
        const pb = b ?? EMPTY_PUPPET_JOINT_POSE;
        blended[p.id] = {
          rxDeg: evaluateSegmentScalar(k0, k1, `part:${p.id}.rxDeg`, pa.rxDeg, pb.rxDeg, timeNorm),
          ryDeg: evaluateSegmentScalar(k0, k1, `part:${p.id}.ryDeg`, pa.ryDeg, pb.ryDeg, timeNorm),
          rzDeg: evaluateSegmentScalar(k0, k1, `part:${p.id}.rzDeg`, pa.rzDeg, pb.rzDeg, timeNorm),
          offsetX: evaluateSegmentScalar(k0, k1, `part:${p.id}.offsetX`, pa.offsetX, pb.offsetX, timeNorm),
          offsetY: evaluateSegmentScalar(k0, k1, `part:${p.id}.offsetY`, pa.offsetY, pb.offsetY, timeNorm),
          offsetZ: evaluateSegmentScalar(k0, k1, `part:${p.id}.offsetZ`, pa.offsetZ, pb.offsetZ, timeNorm),
        };
      }
      return blended;
    }
  }
  return layer.puppetPose;
}

function resolveFaceParamsForExpression(
  expressionId: string | undefined,
  overrides: Partial<FaceParams> | undefined
): FaceParams {
  const expPreset = STORY_EXPRESSION_PRESETS.find((e) => e.id === (expressionId ?? 'neutral'));
  const moodDef = MOOD_PRESETS.find((m) => m.id === (expPreset?.moodId ?? 'neutral'));
  return {
    ...DEFAULT_FACE,
    ...(moodDef?.face ?? {}),
    ...(overrides ?? {}),
  };
}

const NUMERIC_FACE_KEYS: (keyof FaceParams)[] = [
  'browRaise',
  'browAngle',
  'eyeOpen',
  'smile',
  'eyeYaw',
  'eyePitch',
  'eyeSquint',
  'upperLidOpen',
  'lowerLidOpen',
  'eyelidAngle',
  'browInner',
  'browMid',
  'browOuter',
  'mouthCornerY',
  'mouthWidth',
  'upperLipLift',
  'lowerLipDrop',
  'cheekPuff',
  'nostrilFlare',
  'mouthClose',
  'upperTeethSlide',
  'upperTeethDepth',
  'upperTeethHeight',
  'lowerTeethSlide',
  'lowerTeethDepth',
  'lowerTeethHeight',
];

function interpolateFaceParams(a: FaceParams, b: FaceParams, alpha: number): FaceParams {
  const out: FaceParams = { ...a };
  const record = out as unknown as Record<string, unknown>;
  const aRec = a as unknown as Record<string, unknown>;
  const bRec = b as unknown as Record<string, unknown>;
  for (const key of NUMERIC_FACE_KEYS) {
    const va = typeof aRec[key] === 'number' ? (aRec[key] as number) : 0;
    const vb = typeof bRec[key] === 'number' ? (bRec[key] as number) : 0;
    record[key] = va + (vb - va) * alpha;
  }
  out.attachMouth = alpha < 0.5 ? a.attachMouth : b.attachMouth;
  if (a.pinOffsets || b.pinOffsets) {
    const mergedPins: Record<string, [number, number, number]> = {};
    const keys = new Set([
      ...Object.keys(a.pinOffsets ?? {}),
      ...Object.keys(b.pinOffsets ?? {}),
    ]);
    const aPins = (a.pinOffsets ?? {}) as Record<string, [number, number, number] | undefined>;
    const bPins = (b.pinOffsets ?? {}) as Record<string, [number, number, number] | undefined>;
    for (const k of keys) {
      const pa = aPins[k] ?? [0, 0, 0];
      const pb = bPins[k] ?? [0, 0, 0];
      mergedPins[k] = [
        pa[0] + (pb[0] - pa[0]) * alpha,
        pa[1] + (pb[1] - pa[1]) * alpha,
        pa[2] + (pb[2] - pa[2]) * alpha,
      ];
    }
    out.pinOffsets = mergedPins as FaceParams['pinOffsets'];
  }
  return out;
}

function interpolateFaceHeadPose(
  a: StoryFaceHeadPose | undefined,
  b: StoryFaceHeadPose | undefined,
  alpha: number
): StoryFaceHeadPose | undefined {
  if (!a && !b) return undefined;
  const lerp = (va = 0, vb = 0) => va + (vb - va) * alpha;
  return {
    tiltLRDeg: lerp(a?.tiltLRDeg, b?.tiltLRDeg),
    tiltFBDeg: lerp(a?.tiltFBDeg, b?.tiltFBDeg),
    turnLRDeg: lerp(a?.turnLRDeg, b?.turnLRDeg),
    shiftFB: lerp(a?.shiftFB, b?.shiftFB),
    shiftLR: lerp(a?.shiftLR, b?.shiftLR),
  };
}

function interpolateMouthShape(
  a: Partial<MouthShape> | undefined,
  b: Partial<MouthShape> | undefined,
  alpha: number
): Partial<MouthShape> | undefined {
  if (!a && !b) return undefined;
  const out: Partial<MouthShape> = {};
  const keys = new Set<string>([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  for (const key of keys) {
    if (key === 'morphOverrides') {
      const ma = a?.morphOverrides;
      const mb = b?.morphOverrides;
      if (ma || mb) {
        const mOut: Record<string, number> = {};
        const mKeys = new Set<string>([...Object.keys(ma ?? {}), ...Object.keys(mb ?? {})]);
        for (const mk of mKeys) {
          const va = ma?.[mk] ?? 0;
          const vb = mb?.[mk] ?? 0;
          const v = va + (vb - va) * alpha;
          if (v > 0.004) mOut[mk] = v;
        }
        out.morphOverrides = mOut;
      }
      continue;
    }
    const va = (a as Record<string, unknown> | undefined)?.[key];
    const vb = (b as Record<string, unknown> | undefined)?.[key];
    if (key === 'useDirectMorphs') {
      if (va || vb) out.useDirectMorphs = true;
      continue;
    }
    if (typeof va === 'number' || typeof vb === 'number') {
      (out as Record<string, number>)[key] =
        (typeof va === 'number' ? va : 0) +
        ((typeof vb === 'number' ? vb : 0) - (typeof va === 'number' ? va : 0)) * alpha;
    }
  }
  return out;
}

function interpolateHandSidePose(
  a: StoryHandPose | undefined,
  b: StoryHandPose | undefined,
  alpha: number
): StoryHandPose | undefined {
  if (!a && !b) return undefined;
  const pa = a ?? b!;
  const pb = b ?? a!;
  const lerp = (va: number, vb: number) => va + (vb - va) * alpha;
  return {
    preset: alpha < 0.5 ? pa.preset : pb.preset,
    wristBendDeg: lerp(pa.wristBendDeg ?? 0, pb.wristBendDeg ?? 0),
    wristRotateDeg: lerp(pa.wristRotateDeg ?? 0, pb.wristRotateDeg ?? 0),
    fingerBend: lerp(pa.fingerBend, pb.fingerBend),
    thumbBend: lerp(pa.thumbBend, pb.thumbBend),
    indexBend: lerp(pa.indexBend, pb.indexBend),
    middleBend: lerp(pa.middleBend, pb.middleBend),
    ringBend: lerp(pa.ringBend, pb.ringBend),
    pinkyBend: lerp(pa.pinkyBend, pb.pinkyBend),
    splay: lerp(pa.splay ?? 0, pb.splay ?? 0),
  };
}

function evaluateSingleLayerFaceAndHands(
  layer: StoryAnimationLayer,
  timeNorm: number
): {
  expressionId?: string;
  visemeId?: string;
  faceParams?: Partial<FaceParams>;
  mouthShape?: Partial<MouthShape>;
  faceHeadPose?: StoryFaceHeadPose;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
} {
  const sortedKfs = [...(layer.keyframes ?? [])].sort((a, b) => a.time - b.time);
  let expressionId = layer.expressionId;
  let visemeId = layer.visemeId;
  let faceParams = layer.faceParams;
  let mouthShape: Partial<MouthShape> | undefined = undefined;
  let faceHeadPose = layer.faceHeadPose;
  let handPoses = layer.handPoses;

  const faceKfs = sortedKfs.filter(
    (k) =>
      k.kind === 'face' ||
      Boolean(k.expressionId) ||
      Boolean(k.faceParams) ||
      Boolean(k.mouthShape) ||
      Boolean(k.faceHeadPose)
  );
  const handKfs = sortedKfs.filter((k) => Boolean(k.handPoses));

  for (const fk of sortedKfs) {
    if (fk.time <= timeNorm + 1e-4) {
      if (fk.expressionId) expressionId = fk.expressionId;
      if (fk.visemeId) visemeId = fk.visemeId;
      if (fk.handPoses) handPoses = fk.handPoses;
    }
  }

  if (handKfs.length === 1) {
    handPoses = handKfs[0].handPoses ?? layer.handPoses;
  } else if (handKfs.length >= 2) {
    let prevIdx = -1;
    for (let i = 0; i < handKfs.length; i++) {
      if (handKfs[i].time <= timeNorm + 1e-4) prevIdx = i;
    }
    if (prevIdx < 0) {
      handPoses = handKfs[0].handPoses;
    } else if (prevIdx >= handKfs.length - 1) {
      handPoses = handKfs[handKfs.length - 1].handPoses;
    } else {
      const prev = handKfs[prevIdx];
      const next = handKfs[prevIdx + 1];
      const span = Math.max(1e-5, next.time - prev.time);
      const u = clampNum((timeNorm - prev.time) / span, 0, 1);
      const alpha = u * u * (3 - 2 * u);
      const left = interpolateHandSidePose(prev.handPoses?.left, next.handPoses?.left, alpha);
      const right = interpolateHandSidePose(prev.handPoses?.right, next.handPoses?.right, alpha);
      handPoses = left || right ? { left, right } : handPoses;
    }
  }

  if (faceKfs.length === 1) {
    faceParams = faceKfs[0].faceParams ?? layer.faceParams;
    mouthShape = faceKfs[0].mouthShape;
    faceHeadPose = faceKfs[0].faceHeadPose ?? layer.faceHeadPose;
    if (faceKfs[0].expressionId) expressionId = faceKfs[0].expressionId;
  } else if (faceKfs.length >= 2) {
    let prevIdx = -1;
    for (let i = 0; i < faceKfs.length; i++) {
      if (faceKfs[i].time <= timeNorm + 1e-4) prevIdx = i;
    }
    if (prevIdx < 0) {
      faceParams = faceKfs[0].faceParams;
      mouthShape = faceKfs[0].mouthShape;
      faceHeadPose = faceKfs[0].faceHeadPose;
      if (faceKfs[0].expressionId) expressionId = faceKfs[0].expressionId;
    } else if (prevIdx >= faceKfs.length - 1) {
      const last = faceKfs[faceKfs.length - 1];
      faceParams = last.faceParams;
      mouthShape = last.mouthShape;
      faceHeadPose = last.faceHeadPose;
      if (last.expressionId) expressionId = last.expressionId;
    } else {
      const prev = faceKfs[prevIdx];
      const next = faceKfs[prevIdx + 1];
      const span = Math.max(1e-5, next.time - prev.time);
      const u = clampNum((timeNorm - prev.time) / span, 0, 1);
      const alpha = u * u * (3 - 2 * u);
      const prevResolved = resolveFaceParamsForExpression(prev.expressionId, prev.faceParams);
      const nextResolved = resolveFaceParamsForExpression(next.expressionId, next.faceParams);
      faceParams = interpolateFaceParams(prevResolved, nextResolved, alpha);
      mouthShape = interpolateMouthShape(prev.mouthShape, next.mouthShape, alpha);
      faceHeadPose = interpolateFaceHeadPose(prev.faceHeadPose, next.faceHeadPose, alpha);
      expressionId = alpha < 0.5 ? prev.expressionId ?? expressionId : next.expressionId ?? expressionId;
    }
  }

  return { expressionId, visemeId, faceParams, mouthShape, faceHeadPose, handPoses };
}

function poseHasNonZeroEdits(
  pose: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> | undefined
): boolean {
  if (!pose) return false;
  return Object.values(pose).some((j) => {
    if (!j) return false;
    return (
      Math.abs(j.rxDeg) > 0.01 ||
      Math.abs(j.ryDeg) > 0.01 ||
      Math.abs(j.rzDeg) > 0.01 ||
      Math.abs(j.offsetX) > 0.001 ||
      Math.abs(j.offsetY) > 0.001 ||
      Math.abs(j.offsetZ) > 0.001
    );
  });
}

export interface LayeredPoseEvaluationResult {
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  baseHasPoseEdits: boolean;
  upperLayerContributions: {
    blendMode: StoryAnimLayerBlendMode;
    weight: number;
    mask: StoryAnimLayerMask;
    pose: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  }[];
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
  expressionId: string;
  visemeId: string;
  faceParams?: Partial<FaceParams>;
  mouthShape?: Partial<MouthShape>;
  faceHeadPose?: StoryFaceHeadPose;
}

export function evaluateLayeredCharacterPoseAndFace(
  item: StorySceneItem,
  timeNorm: number,
  durationSec = 8
): LayeredPoseEvaluationResult {
  const allLayers = getNormalizedItemLayers(item);
  const active = resolveActiveRenderLayers(allLayers);

  const accumulated: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> = {};
  let hasAnyAccPose = false;
  let baseHasPoseEdits = false;
  const upperLayerContributions: LayeredPoseEvaluationResult['upperLayerContributions'] = [];

  let expressionId = 'neutral';
  let visemeId = 'rest';
  let faceParams: Partial<FaceParams> | undefined = undefined;
  let mouthShape: Partial<MouthShape> | undefined = undefined;
  let faceHeadPose: StoryFaceHeadPose | undefined = undefined;
  let handPoses: { left?: StoryHandPose; right?: StoryHandPose } | undefined = undefined;

  for (const layer of active) {
    const w = getEffectiveLayerWeight(layer, timeNorm, durationSec);
    if (w <= 0.001) continue;

    const layerPose = evaluateSingleLayerPuppetPose(layer, timeNorm);
    const layerHasPose = poseHasNonZeroEdits(layerPose);
    const {
      expressionId: lExp,
      visemeId: lVis,
      faceParams: lFace,
      mouthShape: lMouth,
      faceHeadPose: lHead,
      handPoses: lHands,
    } = evaluateSingleLayerFaceAndHands(layer, timeNorm);

    if (isFaceInLayerMask(layer.mask) && w >= 0.25) {
      if (lExp && (layer.isBase || lExp !== 'neutral')) expressionId = lExp;
      if (lVis && (layer.isBase || lVis !== 'rest')) visemeId = lVis;
      if (lFace) faceParams = lFace;
      if (lMouth) mouthShape = lMouth;
      if (lHead) faceHeadPose = lHead;
    }
    if (isHandsInLayerMask(layer.mask) && w >= 0.25 && lHands) {
      handPoses = lHands;
    }

    if (!layerHasPose || !layerPose) continue;
    if (layer.isBase) baseHasPoseEdits = true;

    // Collect masked layer pose for upper-layer-over-clip blending
    const maskedPose: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> = {};
    for (const partDef of STORY_PUPPET_PARTS) {
      if (!isPartInLayerMask(partDef.id, layer.mask)) continue;
      const src = layerPose[partDef.id];
      if (!src) continue;
      maskedPose[partDef.id] = src;
      hasAnyAccPose = true;

      const cur = accumulated[partDef.id] ?? EMPTY_PUPPET_JOINT_POSE;
      if (layer.isBase) {
        accumulated[partDef.id] = {
          rxDeg: src.rxDeg * w,
          ryDeg: src.ryDeg * w,
          rzDeg: src.rzDeg * w,
          offsetX: src.offsetX * w,
          offsetY: src.offsetY * w,
          offsetZ: src.offsetZ * w,
        };
      } else if (layer.blendMode === 'additive') {
        accumulated[partDef.id] = {
          rxDeg: cur.rxDeg + src.rxDeg * w,
          ryDeg: cur.ryDeg + src.ryDeg * w,
          rzDeg: cur.rzDeg + src.rzDeg * w,
          offsetX: cur.offsetX + src.offsetX * w,
          offsetY: cur.offsetY + src.offsetY * w,
          offsetZ: cur.offsetZ + src.offsetZ * w,
        };
      } else {
        accumulated[partDef.id] = {
          rxDeg: cur.rxDeg + (src.rxDeg - cur.rxDeg) * w,
          ryDeg: cur.ryDeg + (src.ryDeg - cur.ryDeg) * w,
          rzDeg: cur.rzDeg + (src.rzDeg - cur.rzDeg) * w,
          offsetX: cur.offsetX + (src.offsetX - cur.offsetX) * w,
          offsetY: cur.offsetY + (src.offsetY - cur.offsetY) * w,
          offsetZ: cur.offsetZ + (src.offsetZ - cur.offsetZ) * w,
        };
      }
    }

    if (!layer.isBase && Object.keys(maskedPose).length > 0) {
      upperLayerContributions.push({
        blendMode: layer.blendMode,
        weight: w,
        mask: layer.mask,
        pose: maskedPose,
      });
    }
  }

  return {
    puppetPose: hasAnyAccPose ? accumulated : undefined,
    baseHasPoseEdits,
    upperLayerContributions,
    handPoses,
    expressionId,
    visemeId,
    faceParams,
    mouthShape,
    faceHeadPose,
  };
}

function smoothstep01(u: number): number {
  const c = clampNum(u, 0, 1);
  return c * c * (3 - 2 * c);
}

function calcSpanFadeWeight(
  startTime: number,
  durationNorm: number,
  blendInSec: number,
  blendOutSec: number,
  timeNorm: number,
  durationSec: number
): number {
  const dur = Math.max(0.5, durationSec);
  const inNorm = Math.min(durationNorm * 0.45, Math.max(0.01, blendInSec) / dur);
  const outNorm = Math.min(durationNorm * 0.45, Math.max(0.01, blendOutSec) / dur);
  const relIn = inNorm > 0.0005 ? smoothstep01((timeNorm - startTime) / inNorm) : 1;
  const relOut =
    outNorm > 0.0005 ? smoothstep01((startTime + durationNorm - timeNorm) / outNorm) : 1;
  return clampNum(Math.min(relIn, relOut), 0, 1);
}

export interface EvaluatedMotionOverlayClip {
  step: StoryMotionChainStep;
  mask: StoryAnimLayerMask;
  weight: number;
  localTimeSec: number;
  localTimeNorm: number;
}

export interface EvaluatedOutgoingBaseClip {
  slot: StorySceneItem['animSlot'];
  presetId?: string | null;
  speed: number;
  mirror: boolean;
  holdPose: boolean;
  loop: boolean;
  walkGait?: StoryWalkGaitSettings | null;
  mixControl?: StoryMotionChainStep['mixControl'] | null;
  localTimeSec: number;
  blendAlpha: number;
}

export function evaluateLayeredCharacterMotionAndFace(
  item: StorySceneItem,
  timeNorm: number,
  durationSec = 8
) {
  const safeDur = Math.max(0.5, durationSec);
  const spans = resolveMotionChainSpans(item.motionChain ?? []);

  const baseSpans = spans
    .filter((s) => {
      const mask = s.step.bodyMask ?? 'fullBody';
      return mask === 'fullBody' || mask === 'legsOnly';
    })
    .sort((a, b) => a.startTime - b.startTime);
  const overlaySpans = spans
    .filter((s) => {
      const mask = s.step.bodyMask ?? 'fullBody';
      return mask === 'upperBody' || mask === 'armsOnly' || mask === 'headFace';
    })
    .sort((a, b) => a.startTime - b.startTime);

  // Pick the latest-starting active base span at timeNorm
  let activeBaseIdx = -1;
  let lastEndedBaseIdx = -1;
  for (let i = 0; i < baseSpans.length; i++) {
    const s = baseSpans[i];
    if (timeNorm >= s.startTime && timeNorm <= s.startTime + s.durationNorm) {
      activeBaseIdx = i;
    } else if (timeNorm > s.startTime + s.durationNorm) {
      lastEndedBaseIdx = i;
    }
  }
  const activeSpan = activeBaseIdx >= 0 ? baseSpans[activeBaseIdx] : undefined;

  // Compute smooth base crossfade info (used during BOTH Play and Scrub)
  let outgoingBase: EvaluatedOutgoingBaseClip | null = null;
  if (activeSpan && activeSpan.step.blendIn > 0.02) {
    const inNorm = Math.min(
      activeSpan.durationNorm * 0.75,
      activeSpan.step.blendIn / safeDur
    );
    const intoSpan = timeNorm - activeSpan.startTime;
    if (inNorm > 0.001 && intoSpan >= 0 && intoSpan < inNorm) {
      const blendAlpha = smoothstep01(intoSpan / inNorm);
      const prevSpan = activeBaseIdx > 0 ? baseSpans[activeBaseIdx - 1] : null;
      if (prevSpan && activeSpan.startTime - (prevSpan.startTime + prevSpan.durationNorm) <= 0.35) {
        const prevTrimStart = Math.max(0, prevSpan.step.trimStartSec ?? 0);
        const prevEndNorm = prevSpan.startTime + prevSpan.durationNorm;
        const sampledPrevNorm = Math.min(timeNorm, prevEndNorm);
        const prevLocalSec =
          prevTrimStart +
          Math.max(0, (sampledPrevNorm - prevSpan.startTime) * safeDur * Math.max(0.1, prevSpan.step.speed));
        outgoingBase = {
          slot: prevSpan.step.slot,
          presetId: prevSpan.step.presetId ?? null,
          speed: prevSpan.step.speed,
          mirror: prevSpan.step.mirror,
          holdPose: Boolean(prevSpan.step.holdPose),
          loop: Boolean(prevSpan.step.loop),
          walkGait: prevSpan.step.walkGait ?? null,
          mixControl: prevSpan.step.mixControl ?? null,
          localTimeSec: prevLocalSec,
          blendAlpha,
        };
      } else if (activeSpan.startTime > 0.005) {
        outgoingBase = {
          slot: item.animSlot,
          speed: item.animSpeed,
          mirror: Boolean(item.animMirror),
          holdPose: false,
          loop: true,
          walkGait: null,
          localTimeSec: timeNorm * safeDur * Math.max(0.1, item.animSpeed),
          blendAlpha,
        };
      }
    }
  } else if (!activeSpan && lastEndedBaseIdx >= 0) {
    // Smoothly blend out from the just-ended base clip into idle/default stance instead of snapping
    const prevSpan = baseSpans[lastEndedBaseIdx];
    const outSec = Math.max(0.18, prevSpan.step.blendOut || 0.25);
    const outNorm = Math.min(0.25, outSec / safeDur);
    const pastEnd = timeNorm - (prevSpan.startTime + prevSpan.durationNorm);
    if (outNorm > 0.001 && pastEnd >= 0 && pastEnd < outNorm) {
      const prevTrimStart = Math.max(0, prevSpan.step.trimStartSec ?? 0);
      const prevLocalSec =
        prevTrimStart +
        Math.max(0, prevSpan.durationNorm * safeDur * Math.max(0.1, prevSpan.step.speed));
      outgoingBase = {
        slot: prevSpan.step.slot,
        presetId: prevSpan.step.presetId ?? null,
        speed: prevSpan.step.speed,
        mirror: prevSpan.step.mirror,
        holdPose: Boolean(prevSpan.step.holdPose),
        loop: Boolean(prevSpan.step.loop),
        walkGait: prevSpan.step.walkGait ?? null,
        mixControl: prevSpan.step.mixControl ?? null,
        localTimeSec: prevLocalSec,
        blendAlpha: smoothstep01(pastEnd / outNorm),
      };
    }
  }

  // Evaluate all overlapping upper-body / arms-only / head-only masked clips
  const overlayClips: EvaluatedMotionOverlayClip[] = [];
  for (const ov of overlaySpans) {
    if (timeNorm < ov.startTime || timeNorm > ov.startTime + ov.durationNorm) continue;
    const w = calcSpanFadeWeight(
      ov.startTime,
      ov.durationNorm,
      ov.step.blendIn,
      ov.step.blendOut,
      timeNorm,
      safeDur
    );
    if (w <= 0.005) continue;
    const ovTrimStart = Math.max(0, ov.step.trimStartSec ?? 0);
    const localTimeSec =
      ovTrimStart +
      Math.max(0, (timeNorm - ov.startTime) * safeDur * Math.max(0.1, ov.step.speed));
    const localTimeNorm = clampNum(
      (timeNorm - ov.startTime) / Math.max(0.01, ov.durationNorm),
      0,
      1
    );
    overlayClips.push({
      step: ov.step,
      mask: ov.step.bodyMask ?? 'upperBody',
      weight: w,
      localTimeSec,
      localTimeNorm,
    });
  }

  const activeTrimStartSec = Math.max(0, activeSpan?.step.trimStartSec ?? 0);
  const activeLocalTimeNorm = activeSpan
    ? clampNum((timeNorm - activeSpan.startTime) / Math.max(0.01, activeSpan.durationNorm), 0, 1)
    : timeNorm;
  const activeLocalTimeSec = activeSpan
    ? activeTrimStartSec +
      Math.max(0, (timeNorm - activeSpan.startTime) * safeDur * Math.max(0.1, activeSpan.step.speed))
    : timeNorm * safeDur * Math.max(0.1, item.animSpeed);

  const layered = evaluateLayeredCharacterPoseAndFace(item, timeNorm, safeDur);
  return {
    slot: activeSpan ? activeSpan.step.slot : item.animSlot,
    speed: activeSpan ? activeSpan.step.speed : item.animSpeed,
    mirror: activeSpan ? activeSpan.step.mirror : Boolean(item.animMirror),
    loop: activeSpan ? Boolean(activeSpan.step.loop) : true,
    holdPose: Boolean(activeSpan?.step.holdPose),
    walkGait: activeSpan?.step.walkGait ?? null,
    mixControl: activeSpan?.step.mixControl ?? null,
    sourceDurationSec: activeSpan?.step.sourceDurationSec,
    trimStartSec: activeTrimStartSec,
    activeStep: activeSpan?.step ?? null,
    activeLocalTimeNorm,
    activeLocalTimeSec,
    outgoingBase,
    overlayClips,
    expressionId: layered.expressionId,
    visemeId: layered.visemeId,
    faceParams: layered.faceParams,
    mouthShape: layered.mouthShape,
    faceHeadPose: layered.faceHeadPose,
    puppetPose: layered.puppetPose,
    handPoses: layered.handPoses,
    baseHasPoseEdits: layered.baseHasPoseEdits,
    upperLayerContributions: layered.upperLayerContributions,
  };
}

// ======================= LAYER MERGE & FLATTEN =======================

function collectSampleTimesForLayers(layers: StoryAnimationLayer[]): number[] {
  const times = new Set<number>();
  let hasFade = false;
  for (const l of layers) {
    if (!l.visible) continue;
    if (l.fadeIn > 0.01 || l.fadeOut > 0.01) hasFade = true;
    for (const k of l.keyframes) {
      times.add(Number(clampNum(k.time, 0, 1).toFixed(3)));
    }
  }
  if (times.size === 0) return [];
  if (hasFade) {
    for (let i = 0; i <= 12; i++) {
      times.add(Number((i / 12).toFixed(3)));
    }
  }
  return Array.from(times).sort((a, b) => a - b);
}

export function bakeAllLayersToBase(
  item: StorySceneItem,
  durationSec: number,
  makeId: () => string
): StorySceneItem {
  const layers = getNormalizedItemLayers(item);
  if (layers.length <= 1) return item;

  const sampleTimes = collectSampleTimesForLayers(layers);
  const bakedKeyframes: StorySceneKeyframe[] = sampleTimes.map((t) => {
    const tr = evaluateLayeredItemTransform(item, t, durationSec);
    const poseRes = evaluateLayeredCharacterPoseAndFace(item, t, durationSec);
    const hasPose = poseHasNonZeroEdits(poseRes.puppetPose);
    return {
      id: makeId(),
      time: t,
      kind: hasPose ? 'pose' : 'transform',
      position: tr.position.map((n) => Number(n.toFixed(2))) as [number, number, number],
      rotationDeg: tr.rotationDeg.map((n) => Number(n.toFixed(1))) as [number, number, number],
      scale: tr.scale.map((n) => Number(n.toFixed(2))) as [number, number, number],
      puppetPose: poseRes.puppetPose,
      handPoses: poseRes.handPoses,
      expressionId: poseRes.expressionId,
      visemeId: poseRes.visemeId,
    };
  });

  const staticPoseRes = evaluateLayeredCharacterPoseAndFace(item, 0, durationSec);

  return {
    ...item,
    keyframes: bakedKeyframes,
    puppetPose: staticPoseRes.puppetPose,
    handPoses: staticPoseRes.handPoses ?? item.handPoses,
    expressionId: staticPoseRes.expressionId ?? item.expressionId,
    visemeId: staticPoseRes.visemeId ?? item.visemeId,
    activeLayerId: BASE_LAYER_ID,
    animationLayers: [
      {
        ...createDefaultBaseLayerMeta(),
        keyframes: [],
      },
    ],
  };
}

export function mergeLayerDown(
  item: StorySceneItem,
  layerId: string,
  durationSec: number,
  makeId: () => string
): StorySceneItem {
  const layers = getNormalizedItemLayers(item);
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx <= 0) return item;

  const upper = layers[idx];
  const lower = layers[idx - 1];
  const tempItem: StorySceneItem = {
    ...item,
    keyframes: lower.isBase ? item.keyframes : lower.keyframes,
    puppetPose: lower.isBase ? item.puppetPose : lower.puppetPose,
    handPoses: lower.isBase ? item.handPoses : lower.handPoses,
    expressionId: lower.isBase ? item.expressionId : lower.expressionId,
    visemeId: lower.isBase ? item.visemeId : lower.visemeId,
    animationLayers: [
      { ...lower, id: BASE_LAYER_ID, isBase: true, keyframes: [] },
      upper,
    ],
  };

  const sampleTimes = collectSampleTimesForLayers([
    { ...lower, keyframes: tempItem.keyframes },
    upper,
  ]);
  const mergedKfs: StorySceneKeyframe[] = sampleTimes.map((t) => {
    const tr = evaluateLayeredItemTransform(tempItem, t, durationSec);
    const poseRes = evaluateLayeredCharacterPoseAndFace(tempItem, t, durationSec);
    const hasPose = poseHasNonZeroEdits(poseRes.puppetPose);
    return {
      id: makeId(),
      time: t,
      kind: hasPose ? 'pose' : 'transform',
      position: tr.position.map((n) => Number(n.toFixed(2))) as [number, number, number],
      rotationDeg: tr.rotationDeg.map((n) => Number(n.toFixed(1))) as [number, number, number],
      scale: tr.scale.map((n) => Number(n.toFixed(2))) as [number, number, number],
      puppetPose: poseRes.puppetPose,
      handPoses: poseRes.handPoses,
      expressionId: poseRes.expressionId,
      visemeId: poseRes.visemeId,
    };
  });

  const mergedPoseRes = evaluateLayeredCharacterPoseAndFace(tempItem, 0, durationSec);
  const nextLower: StoryAnimationLayer = {
    ...lower,
    keyframes: mergedKfs,
    puppetPose: mergedPoseRes.puppetPose,
    handPoses: mergedPoseRes.handPoses ?? lower.handPoses,
    expressionId: mergedPoseRes.expressionId ?? lower.expressionId,
    visemeId: mergedPoseRes.visemeId ?? lower.visemeId,
  };

  const remaining = [...layers.slice(0, idx - 1), nextLower, ...layers.slice(idx + 1)];
  const baseOut = remaining[0];
  return {
    ...item,
    keyframes: baseOut.keyframes,
    puppetPose: baseOut.puppetPose,
    handPoses: baseOut.handPoses,
    expressionId: baseOut.expressionId,
    visemeId: baseOut.visemeId,
    faceParams: baseOut.faceParams,
    faceHeadPose: baseOut.faceHeadPose,
    activeLayerId: nextLower.id,
    animationLayers: [
      { ...baseOut, keyframes: [], puppetPose: undefined, handPoses: undefined, expressionId: undefined, visemeId: undefined, faceParams: undefined, faceHeadPose: undefined },
      ...remaining.slice(1),
    ],
  };
}

// ======================= CURVE CHANNELS & CLEANUP TOOLS =======================

export type CurveChannelGroup = 'pos' | 'rot' | 'scale' | 'face';

export interface AnimatedBoneChannelEntry {
  id: string; // 'root' | StoryPuppetPartId | 'face'
  label: string;
  kind: 'root' | 'part' | 'face';
  partId?: StoryPuppetPartId;
  keyCount: number;
}

export interface CurveSeriesDef {
  key: string;
  boneId: string;
  boneLabel: string;
  group: CurveChannelGroup;
  axisLabel: string;
  color: string;
  read: (kf: StorySceneKeyframe) => number;
  write: (kf: StorySceneKeyframe, nextVal: number) => StorySceneKeyframe;
}

export function extractAnimatedBonesForLayer(layer: StoryAnimationLayer): AnimatedBoneChannelEntry[] {
  const kfs = layer.keyframes ?? [];
  if (kfs.length === 0) return [];

  const entries: AnimatedBoneChannelEntry[] = [];

  // Root Transform: shown if any transform keyframes exist or position/rotation/scale vary
  const transformKfs = kfs.filter((k) => !k.kind || k.kind === 'transform');
  if (transformKfs.length > 0) {
    entries.push({
      id: 'root',
      label: 'Root Transform',
      kind: 'root',
      keyCount: transformKfs.length,
    });
  }

  // Animated Puppet Bones: only bones present in keyframe puppetPoses
  for (const part of STORY_PUPPET_PARTS) {
    const count = kfs.filter((k) => Boolean(k.puppetPose?.[part.id])).length;
    if (count > 0) {
      entries.push({
        id: part.id,
        label: part.shortLabel,
        kind: 'part',
        partId: part.id,
        keyCount: count,
      });
    }
  }

  // Face / Viseme channel if any face/viseme keys exist
  const faceCount = kfs.filter(
    (k) => k.kind === 'face' || Boolean(k.expressionId) || Boolean(k.visemeId)
  ).length;
  if (faceCount > 0) {
    entries.push({
      id: 'face',
      label: 'Face / Viseme',
      kind: 'face',
      keyCount: faceCount,
    });
  }

  // Fallback if all keyframes have kind='pose' with empty puppetPose: expose Root Transform
  if (entries.length === 0) {
    entries.push({
      id: 'root',
      label: 'Root Transform',
      kind: 'root',
      keyCount: kfs.length,
    });
  }

  return entries;
}

const AXIS_COLORS = {
  x: '#F43F5E',
  y: '#2BB673',
  z: '#38BDF8',
  scale: '#A855F7',
  faceExp: '#F3C454',
  faceVis: '#EC4899',
};

export function buildCurveSeriesForSelection(
  boneIds: string[],
  enabledGroups: Record<CurveChannelGroup, boolean>
): CurveSeriesDef[] {
  const series: CurveSeriesDef[] = [];

  for (const boneId of boneIds) {
    if (boneId === 'root') {
      if (enabledGroups.pos) {
        (['x', 'y', 'z'] as const).forEach((ax, idx) => {
          series.push({
            key: `pos.${ax}`,
            boneId: 'root',
            boneLabel: 'Root',
            group: 'pos',
            axisLabel: `Pos ${ax.toUpperCase()}`,
            color: AXIS_COLORS[ax],
            read: (kf) => kf.position[idx],
            write: (kf, v) => {
              const next: [number, number, number] = [...kf.position] as [number, number, number];
              next[idx] = Number(v.toFixed(3));
              return { ...kf, position: next };
            },
          });
        });
      }
      if (enabledGroups.rot) {
        (['x', 'y', 'z'] as const).forEach((ax, idx) => {
          series.push({
            key: `rot.${ax}`,
            boneId: 'root',
            boneLabel: 'Root',
            group: 'rot',
            axisLabel: `Rot ${ax.toUpperCase()}`,
            color: AXIS_COLORS[ax],
            read: (kf) => kf.rotationDeg[idx],
            write: (kf, v) => {
              const next: [number, number, number] = [...kf.rotationDeg] as [number, number, number];
              next[idx] = Number(v.toFixed(1));
              return { ...kf, rotationDeg: next };
            },
          });
        });
      }
      if (enabledGroups.scale) {
        (['x', 'y', 'z'] as const).forEach((ax, idx) => {
          series.push({
            key: `scale.${ax}`,
            boneId: 'root',
            boneLabel: 'Root',
            group: 'scale',
            axisLabel: `Scale ${ax.toUpperCase()}`,
            color: AXIS_COLORS.scale,
            read: (kf) => kf.scale[idx],
            write: (kf, v) => {
              const next: [number, number, number] = [...kf.scale] as [number, number, number];
              next[idx] = Math.max(0.05, Number(v.toFixed(3)));
              return { ...kf, scale: next };
            },
          });
        });
      }
    } else if (boneId === 'face') {
      if (enabledGroups.face) {
        series.push({
          key: 'face.expression',
          boneId: 'face',
          boneLabel: 'Face',
          group: 'face',
          axisLabel: 'Expression',
          color: AXIS_COLORS.faceExp,
          read: (kf) => {
            const idx = STORY_EXPRESSION_PRESETS.findIndex((e) => e.id === (kf.expressionId ?? 'neutral'));
            return idx >= 0 ? idx : 0;
          },
          write: (kf, v) => {
            const idx = clampNum(Math.round(v), 0, STORY_EXPRESSION_PRESETS.length - 1);
            return { ...kf, kind: kf.kind ?? 'face', expressionId: STORY_EXPRESSION_PRESETS[idx].id };
          },
        });
        series.push({
          key: 'face.viseme',
          boneId: 'face',
          boneLabel: 'Face',
          group: 'face',
          axisLabel: 'Viseme',
          color: AXIS_COLORS.faceVis,
          read: (kf) => {
            const idx = STORY_VISEME_CHART.findIndex((e) => e.id === (kf.visemeId ?? 'rest'));
            return idx >= 0 ? idx : 0;
          },
          write: (kf, v) => {
            const idx = clampNum(Math.round(v), 0, STORY_VISEME_CHART.length - 1);
            return { ...kf, kind: kf.kind ?? 'face', visemeId: STORY_VISEME_CHART[idx].id };
          },
        });
      }
    } else {
      const partDef = STORY_PUPPET_PARTS.find((p) => p.id === boneId);
      if (!partDef) continue;
      if (enabledGroups.rot) {
        (
          [
            { prop: 'rxDeg', label: 'Rot X', color: AXIS_COLORS.x },
            { prop: 'ryDeg', label: 'Rot Y', color: AXIS_COLORS.y },
            { prop: 'rzDeg', label: 'Rot Z', color: AXIS_COLORS.z },
          ] as const
        ).forEach(({ prop, label, color }) => {
          series.push({
            key: `part:${partDef.id}.${prop}`,
            boneId: partDef.id,
            boneLabel: partDef.shortLabel,
            group: 'rot',
            axisLabel: `${partDef.shortLabel} ${label}`,
            color,
            read: (kf) => kf.puppetPose?.[partDef.id]?.[prop] ?? 0,
            write: (kf, v) => {
              const prevPose = kf.puppetPose ?? {};
              const cur = prevPose[partDef.id] ?? { ...EMPTY_PUPPET_JOINT_POSE };
              return {
                ...kf,
                puppetPose: {
                  ...prevPose,
                  [partDef.id]: { ...cur, [prop]: Number(v.toFixed(1)) },
                },
              };
            },
          });
        });
      }
      if (enabledGroups.pos) {
        (
          [
            { prop: 'offsetX', label: 'Pos X', color: AXIS_COLORS.x },
            { prop: 'offsetY', label: 'Pos Y', color: AXIS_COLORS.y },
            { prop: 'offsetZ', label: 'Pos Z', color: AXIS_COLORS.z },
          ] as const
        ).forEach(({ prop, label, color }) => {
          series.push({
            key: `part:${partDef.id}.${prop}`,
            boneId: partDef.id,
            boneLabel: partDef.shortLabel,
            group: 'pos',
            axisLabel: `${partDef.shortLabel} ${label}`,
            color,
            read: (kf) => kf.puppetPose?.[partDef.id]?.[prop] ?? 0,
            write: (kf, v) => {
              const prevPose = kf.puppetPose ?? {};
              const cur = prevPose[partDef.id] ?? { ...EMPTY_PUPPET_JOINT_POSE };
              return {
                ...kf,
                puppetPose: {
                  ...prevPose,
                  [partDef.id]: {
                    ...cur,
                    [prop]: clampNum(Number(v.toFixed(3)), -0.35, 0.35),
                  },
                },
              };
            },
          });
        });
      }
    }
  }

  return series;
}

export function applyCurvePresetToKeyframes(
  keyframes: StorySceneKeyframe[],
  targetKfIds: string[] | null,
  channelKeys: string[],
  preset: StoryCurveInterpolation
): StorySceneKeyframe[] {
  const idSet = targetKfIds && targetKfIds.length > 0 ? new Set(targetKfIds) : null;
  return keyframes.map((kf) => {
    if (idSet && !idSet.has(kf.id)) return kf;
    const nextChannelCurves: Record<string, StoryKeyframeChannelCurve> = {
      ...(kf.channelCurves ?? {}),
    };
    for (const cKey of channelKeys) {
      nextChannelCurves[cKey] = { interp: preset };
    }
    return {
      ...kf,
      curvePreset: preset,
      holdPose: preset === 'stepped',
      channelCurves: nextChannelCurves,
    };
  });
}

export function smoothCurveSeriesKeyframes(
  keyframes: StorySceneKeyframe[],
  seriesList: CurveSeriesDef[],
  strength01: number,
  targetKfIds?: string[] | null
): StorySceneKeyframe[] {
  const s = clampNum(strength01, 0, 1);
  if (keyframes.length < 3 || seriesList.length === 0 || s <= 0.01) return keyframes;
  const idSet = targetKfIds && targetKfIds.length > 0 ? new Set(targetKfIds) : null;
  let working = [...keyframes].sort((a, b) => a.time - b.time);
  const passes = s > 0.65 ? 3 : s > 0.35 ? 2 : 1;
  const blend = clampNum(s * 0.75, 0.1, 0.75);

  for (let pass = 0; pass < passes; pass++) {
    working = working.map((kf, i) => {
      if (i === 0 || i === working.length - 1) return kf;
      if (idSet && !idSet.has(kf.id)) return kf;
      const prev = working[i - 1];
      const next = working[i + 1];
      let updated = kf;
      for (const ser of seriesList) {
        const v0 = ser.read(prev);
        const v1 = ser.read(kf);
        const v2 = ser.read(next);
        const avg = v0 * 0.25 + v1 * 0.5 + v2 * 0.25;
        updated = ser.write(updated, v1 + (avg - v1) * blend);
      }
      return updated;
    });
  }
  return working;
}

export function optimizeCurveSeriesKeyframes(
  keyframes: StorySceneKeyframe[],
  seriesList: CurveSeriesDef[],
  tolerance01: number
): StorySceneKeyframe[] {
  const tol = clampNum(tolerance01, 0.02, 1);
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (sorted.length <= 2 || seriesList.length === 0) return sorted;

  // Normalize each channel's amplitude range so tolerance treats meters & degrees fairly
  const ranges = seriesList.map((ser) => {
    let min = Infinity;
    let max = -Infinity;
    for (const kf of sorted) {
      const v = ser.read(kf);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return Math.max(1e-3, max - min);
  });

  const keep = new Array<boolean>(sorted.length).fill(false);
  keep[0] = true;
  keep[sorted.length - 1] = true;

  const rdp = (start: number, end: number) => {
    if (end - start <= 1) return;
    const t0 = sorted[start].time;
    const t1 = sorted[end].time;
    const dt = Math.max(1e-5, t1 - t0);
    let maxErr = -1;
    let splitIdx = -1;

    for (let i = start + 1; i < end; i++) {
      const u = (sorted[i].time - t0) / dt;
      let err = 0;
      for (let sIdx = 0; sIdx < seriesList.length; sIdx++) {
        const ser = seriesList[sIdx];
        const expected = ser.read(sorted[start]) + (ser.read(sorted[end]) - ser.read(sorted[start])) * u;
        const diff = Math.abs(ser.read(sorted[i]) - expected) / ranges[sIdx];
        if (diff > err) err = diff;
      }
      if (err > maxErr) {
        maxErr = err;
        splitIdx = i;
      }
    }

    const threshold = 0.01 + tol * 0.2;
    if (splitIdx >= 0 && maxErr > threshold) {
      keep[splitIdx] = true;
      rdp(start, splitIdx);
      rdp(splitIdx, end);
    }
  };

  rdp(0, sorted.length - 1);
  return sorted.filter((_, idx) => keep[idx]);
}

export function removePeaksCurveSeriesKeyframes(
  keyframes: StorySceneKeyframe[],
  seriesList: CurveSeriesDef[],
  strength01: number,
  targetKfIds?: string[] | null
): StorySceneKeyframe[] {
  const s = clampNum(strength01, 0.05, 1);
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  if (sorted.length < 3 || seriesList.length === 0) return sorted;
  const idSet = targetKfIds && targetKfIds.length > 0 ? new Set(targetKfIds) : null;

  return sorted.map((kf, i) => {
    if (i === 0 || i === sorted.length - 1) return kf;
    if (idSet && !idSet.has(kf.id)) return kf;
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const span = Math.max(1e-5, next.time - prev.time);
    const u = (kf.time - prev.time) / span;

    let updated = kf;
    for (const ser of seriesList) {
      const vPrev = ser.read(prev);
      const vCur = ser.read(kf);
      const vNext = ser.read(next);
      const chordVal = vPrev + (vNext - vPrev) * u;
      const dev = vCur - chordVal;

      // Detect spikes where current key overshoots both neighbors sharply
      const isSpike =
        (vCur > vPrev && vCur > vNext) || (vCur < vPrev && vCur < vNext);
      const neighborSpan = Math.max(0.05, Math.abs(vNext - vPrev));
      const spikeRatio = Math.abs(dev) / neighborSpan;
      const triggerThresh = Math.max(0.15, (1.05 - s) * 1.2);
      if (isSpike && spikeRatio > triggerThresh) {
        const pull = clampNum(s * 0.92, 0.2, 0.95);
        updated = ser.write(updated, vCur - dev * pull);
      }
    }
    return updated;
  });
}
