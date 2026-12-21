import * as THREE from 'three';
import type {
  StorySpringBoneChain,
  StorySpringFalloffCurve,
  StorySpringJointOverride,
  StorySpringPresetId,
} from '../../../types/maker';

export interface SpringBonePresetDef {
  id: StorySpringPresetId;
  label: string;
  stiffness: number;
  damping: number;
  gravity: number;
  windDrag: number;
  falloffCurve: StorySpringFalloffCurve;
  influenceRadius: number;
}

export const SPRING_BONE_PRESETS: SpringBonePresetDef[] = [
  {
    id: 'bouncyEars',
    label: 'Bouncy / Ears',
    stiffness: 0.62,
    damping: 0.24,
    gravity: 0.18,
    windDrag: 0.12,
    falloffCurve: 'easeIn',
    influenceRadius: 0.22,
  },
  {
    id: 'flowingTail',
    label: 'Flowing / Tail',
    stiffness: 0.36,
    damping: 0.32,
    gravity: 0.38,
    windDrag: 0.22,
    falloffCurve: 'tipWhip',
    influenceRadius: 0.28,
  },
  {
    id: 'softHair',
    label: 'Soft / Hair',
    stiffness: 0.28,
    damping: 0.42,
    gravity: 0.52,
    windDrag: 0.35,
    falloffCurve: 'linear',
    influenceRadius: 0.24,
  },
  {
    id: 'heavyCape',
    label: 'Heavy / Cape',
    stiffness: 0.18,
    damping: 0.55,
    gravity: 0.78,
    windDrag: 0.45,
    falloffCurve: 'easeIn',
    influenceRadius: 0.42,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round3(v: number): number {
  return Number(v.toFixed(3));
}

/**
 * Root-to-tip stiffness falloff multiplier (u = 0 at root, u = 1 at tip).
 * Root is always firm (1.0); tip flows freely with lower restorative stiffness.
 */
export function evaluateSpringFalloff(u: number, curve: StorySpringFalloffCurve): number {
  const t = clamp(u, 0, 1);
  if (curve === 'linear') {
    return 1 - 0.8 * t;
  }
  if (curve === 'tipWhip') {
    // Stays relatively firm through base/mid, then drops sharply at the tip for whip lag
    return 1 - 0.9 * Math.pow(t, 2.25);
  }
  // 'easeIn' (Firm Base): smooth S-curve keeping the base solid and softening toward tip
  const smooth = t * t * (3 - 2 * t);
  return 1 - 0.84 * smooth;
}

/**
 * Root-to-tip damping multiplier: base settles quickly while tip retains livelier momentum.
 */
export function evaluateSpringDampingFalloff(u: number, curve: StorySpringFalloffCurve): number {
  const stiffFactor = evaluateSpringFalloff(u, curve);
  return clamp(0.55 + 0.45 * stiffFactor, 0.35, 1.0);
}

/**
 * Smooths and resamples a 3D polyline into `segments + 1` evenly spaced joints (root 0 .. tip N).
 * Uses centripetal Catmull-Rom curve interpolation for 3+ points so increasing or decreasing
 * segments later in the MODIFY panel cleanly preserves curved anatomy without kinks.
 */
export function resampleSpringPolyline(
  points: [number, number, number][],
  segments: number
): [number, number, number][] {
  const segCount = Math.max(2, Math.min(12, Math.round(segments)));
  if (points.length === 0) return [];
  if (points.length === 1) {
    return Array.from({ length: segCount + 1 }, () => [...points[0]] as [number, number, number]);
  }

  // Deduplicate near-identical consecutive samples before smoothing
  const deduped: [number, number, number][] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1];
    const p = points[i];
    if (Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) > 1e-4) {
      deduped.push(p);
    }
  }
  if (deduped.length < 2) {
    return Array.from({ length: segCount + 1 }, () => [...points[0]] as [number, number, number]);
  }

  // Light Laplacian smoothing on raw dense hand-drawn strokes (preserves exact root & tip)
  let pts = deduped.map((p) => [...p] as [number, number, number]);
  if (pts.length > 5) {
    for (let pass = 0; pass < 2; pass++) {
      const smoothed: [number, number, number][] = [pts[0]];
      for (let i = 1; i < pts.length - 1; i++) {
        smoothed.push([
          (pts[i - 1][0] + pts[i][0] * 2 + pts[i + 1][0]) * 0.25,
          (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]) * 0.25,
          (pts[i - 1][2] + pts[i][2] * 2 + pts[i + 1][2]) * 0.25,
        ]);
      }
      smoothed.push(pts[pts.length - 1]);
      pts = smoothed;
    }
  }

  // Use smooth centripetal Catmull-Rom resampling when we have >= 3 distinct points
  if (pts.length >= 3) {
    const vecs = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    const curve = new THREE.CatmullRomCurve3(vecs, false, 'centripetal', 0.5);
    const totalLen = curve.getLength();
    if (totalLen > 1e-5) {
      const spaced = curve.getSpacedPoints(segCount);
      return spaced.map((v) => [round3(v.x), round3(v.y), round3(v.z)]);
    }
  }

  // Linear arc-length resampling fallback for 2-point segments
  const cumDist: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    const dz = pts[i][2] - pts[i - 1][2];
    cumDist.push(cumDist[i - 1] + Math.hypot(dx, dy, dz));
  }
  const totalLen = cumDist[cumDist.length - 1];
  if (totalLen < 1e-5) {
    return Array.from({ length: segCount + 1 }, () => [...pts[0]] as [number, number, number]);
  }

  const result: [number, number, number][] = [];
  for (let s = 0; s <= segCount; s++) {
    const targetD = (s / segCount) * totalLen;
    let idx = 1;
    while (idx < cumDist.length - 1 && cumDist[idx] < targetD) idx++;
    const d0 = cumDist[idx - 1];
    const d1 = cumDist[idx];
    const alpha = d1 > d0 + 1e-6 ? (targetD - d0) / (d1 - d0) : 1;
    const p0 = pts[idx - 1];
    const p1 = pts[idx];
    result.push([
      round3(p0[0] + (p1[0] - p0[0]) * alpha),
      round3(p0[1] + (p1[1] - p0[1]) * alpha),
      round3(p0[2] + (p1[2] - p0[2]) * alpha),
    ]);
  }
  return result;
}

export interface AnchorBoneBinding {
  anchorBoneName: string | null;
  anchorRestLocalMat: number[] | null;
}

const _anchorCharInv = new THREE.Matrix4();
const _anchorLocalMat = new THREE.Matrix4();
const _anchorBoneWorldPos = new THREE.Vector3();

/**
 * Finds the best skeleton Bone or rig Object3D inside `characterGroup` to anchor a spring chain's root joint.
 * Prefers `preferredBoneName` (e.g. dominant skin bone from the raycast hit face) when found,
 * otherwise selects the nearest Bone/rig joint to `rootWorldPos`.
 */
export function resolveAnchorBoneBinding(
  characterGroup: THREE.Object3D,
  rootWorldPos: THREE.Vector3,
  preferredBoneName?: string | null
): AnchorBoneBinding {
  characterGroup.updateMatrixWorld(true);

  let chosenNode: THREE.Object3D | null = null;
  if (preferredBoneName) {
    characterGroup.traverse((obj) => {
      if (chosenNode) return;
      if (obj.name === preferredBoneName && !obj.userData?.isSpringOverlay) {
        chosenNode = obj;
      }
    });
  }

  if (!chosenNode) {
    let bestDistSq = Infinity;
    const rigPartPattern =
      /head|neck|chest|spine|hips|pelvis|tail|ear|mane|hair|cape|cloak|wing|shoulder|torso|snout|jaw/i;
    characterGroup.traverse((obj) => {
      if (obj === characterGroup || obj.userData?.isSpringOverlay || obj.userData?.isHelper) return;
      const isBone = (obj as THREE.Bone).isBone === true;
      const isNamedRigJoint =
        !isBone && !(obj instanceof THREE.Mesh) && Boolean(obj.name) && rigPartPattern.test(obj.name);
      if (!isBone && !isNamedRigJoint) return;

      obj.getWorldPosition(_anchorBoneWorldPos);
      const dSq = _anchorBoneWorldPos.distanceToSquared(rootWorldPos);
      // Slight preference for actual THREE.Bone nodes
      const score = isBone ? dSq : dSq * 1.15;
      if (score < bestDistSq) {
        bestDistSq = score;
        chosenNode = obj;
      }
    });
  }

  if (!chosenNode || !(chosenNode as THREE.Object3D).name) {
    return { anchorBoneName: null, anchorRestLocalMat: null };
  }

  const node = chosenNode as THREE.Object3D;
  _anchorCharInv.copy(characterGroup.matrixWorld).invert();
  _anchorLocalMat.multiplyMatrices(_anchorCharInv, node.matrixWorld);
  return {
    anchorBoneName: node.name,
    anchorRestLocalMat: Array.from(_anchorLocalMat.elements, (n) => Number(n.toFixed(5))),
  };
}

/**
 * Generates a friendly anatomical default chain name based on anchor bone or index.
 */
export function suggestSpringChainName(
  anchorBoneName: string | null | undefined,
  existingNames: string[]
): string {
  const lower = (anchorBoneName ?? '').toLowerCase();
  let base = 'Spring_Chain';
  if (/tail/.test(lower)) base = 'Tail_Chain';
  else if (/ear/.test(lower))
    base = /left|[_.-]l(?:$|[_.-])/.test(lower)
      ? 'Ear_L'
      : /right|[_.-]r(?:$|[_.-])/.test(lower)
      ? 'Ear_R'
      : 'Ear_Chain';
  else if (/mane|hair|ponytail|braid/.test(lower)) base = 'Mane_Chain';
  else if (/cape|cloak|coat/.test(lower)) base = 'Cape_Chain';
  else if (/head|neck/.test(lower)) base = 'Head_Spring';
  else if (/hips|pelvis/.test(lower)) base = 'Tail_Chain';

  if (!existingNames.includes(base)) return base;
  let n = 2;
  while (existingNames.includes(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/**
 * Deep-clones a list of spring bone chains so scene items receive an independent copy
 * without mutating the source Asset Vault character definition.
 */
export function cloneSpringBoneChains(
  chains: StorySpringBoneChain[] | undefined | null
): StorySpringBoneChain[] {
  if (!chains || chains.length === 0) return [];
  return chains.map((c) => ({
    ...c,
    jointsLocal: c.jointsLocal.map((pt) => [pt[0], pt[1], pt[2]] as [number, number, number]),
    ...(c.initialJointsLocal
      ? {
          initialJointsLocal: c.initialJointsLocal.map(
            (pt) => [pt[0], pt[1], pt[2]] as [number, number, number]
          ),
        }
      : {}),
    ...(c.anchorRestLocalMat ? { anchorRestLocalMat: [...c.anchorRestLocalMat] } : {}),
    ...(c.jointOverrides
      ? {
          jointOverrides: Object.fromEntries(
            Object.entries(c.jointOverrides).map(([k, ov]) => [Number(k), { ...ov }])
          ),
        }
      : {}),
  }));
}

/**
 * Builds a new `StorySpringBoneChain` from a drawn root-to-tip spline and optional anchor bone binding.
 */
export function createSpringBoneChainFromStroke(
  existingChains: StorySpringBoneChain[],
  jointsLocal: [number, number, number][],
  anchorBinding?: AnchorBoneBinding,
  idFactory?: () => string
): StorySpringBoneChain {
  const segCount = Math.max(2, Math.min(12, jointsLocal.length - 1));
  const chainId = idFactory
    ? idFactory()
    : `spring_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const initialCopy = jointsLocal.map((p) => [p[0], p[1], p[2]] as [number, number, number]);
  return {
    id: chainId,
    name: suggestSpringChainName(
      anchorBinding?.anchorBoneName,
      existingChains.map((c) => c.name)
    ),
    visible: true,
    segments: segCount,
    jointsLocal: initialCopy,
    initialJointsLocal: initialCopy.map((p) => [p[0], p[1], p[2]] as [number, number, number]),
    anchorBoneName: anchorBinding?.anchorBoneName ?? null,
    anchorRestLocalMat: anchorBinding?.anchorRestLocalMat
      ? [...anchorBinding.anchorRestLocalMat]
      : null,
    influenceRadius: 0.28,
    presetId: 'flowingTail',
    stiffness: 0.36,
    damping: 0.32,
    gravity: 0.38,
    windDrag: 0.22,
    falloffCurve: 'tipWhip',
  };
}

export interface EffectiveJointPhysics {
  stiffness: number;
  damping: number;
  gravity: number;
  windDrag: number;
  influenceRadius: number;
  hasOverride: boolean;
  overriddenFields: {
    stiffness: boolean;
    damping: boolean;
    gravity: boolean;
    windDrag: boolean;
    influenceRadius: boolean;
  };
}

/**
 * Computes the effective physics values for a single joint along a spring chain,
 * combining the chain's base sliders + falloff curve with any per-joint override.
 */
export function resolveEffectiveJointPhysics(
  chain: StorySpringBoneChain,
  jointIndex: number
): EffectiveJointPhysics {
  const maxIdx = Math.max(1, chain.jointsLocal.length - 1);
  const clampedIdx = clamp(Math.round(jointIndex), 0, maxIdx);
  const u = clampedIdx / maxIdx;
  const stiffFalloff = evaluateSpringFalloff(u, chain.falloffCurve);
  const dampFalloff = evaluateSpringDampingFalloff(u, chain.falloffCurve);
  const ov = chain.jointOverrides?.[clampedIdx];

  const hasStiff = typeof ov?.stiffness === 'number' && Number.isFinite(ov.stiffness);
  const hasDamp = typeof ov?.damping === 'number' && Number.isFinite(ov.damping);
  const hasGrav = typeof ov?.gravity === 'number' && Number.isFinite(ov.gravity);
  const hasWind = typeof ov?.windDrag === 'number' && Number.isFinite(ov.windDrag);
  const hasRad = typeof ov?.influenceRadius === 'number' && Number.isFinite(ov.influenceRadius);

  return {
    stiffness: Number(clamp(hasStiff ? ov!.stiffness! : chain.stiffness * stiffFalloff, 0, 1).toFixed(2)),
    damping: Number(clamp(hasDamp ? ov!.damping! : chain.damping * dampFalloff, 0, 1).toFixed(2)),
    gravity: Number(clamp(hasGrav ? ov!.gravity! : chain.gravity, -1, 1).toFixed(2)),
    windDrag: Number(clamp(hasWind ? ov!.windDrag! : chain.windDrag, 0, 1).toFixed(2)),
    influenceRadius: Number(
      clamp(hasRad ? ov!.influenceRadius! : chain.influenceRadius, 0.04, 1.2).toFixed(2)
    ),
    hasOverride: hasStiff || hasDamp || hasGrav || hasWind || hasRad,
    overriddenFields: {
      stiffness: hasStiff,
      damping: hasDamp,
      gravity: hasGrav,
      windDrag: hasWind,
      influenceRadius: hasRad,
    },
  };
}

/**
 * Returns a new `jointOverrides` map with the given partial override applied to `jointIndex`.
 */
export function buildUpdatedJointOverrides(
  chain: StorySpringBoneChain,
  jointIndex: number,
  patch: Partial<StorySpringJointOverride>
): Record<number, StorySpringJointOverride> | undefined {
  const next: Record<number, StorySpringJointOverride> = {};
  if (chain.jointOverrides) {
    for (const [k, v] of Object.entries(chain.jointOverrides)) {
      if (v && Object.keys(v).length > 0) {
        next[Number(k)] = { ...v };
      }
    }
  }
  const merged: StorySpringJointOverride = { ...(next[jointIndex] ?? {}), ...patch };
  // Strip undefined keys so sparse map stays clean
  for (const key of Object.keys(merged) as (keyof StorySpringJointOverride)[]) {
    if (merged[key] === undefined) {
      delete merged[key];
    }
  }
  if (Object.keys(merged).length === 0) {
    delete next[jointIndex];
  } else {
    next[jointIndex] = merged;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * Applies a partial update to a spring bone chain, resampling its spline curve smoothly
 * whenever `segments` changes (and remapping any per-joint overrides to matching indices).
 */
export function applySpringBoneChainPatch(
  chain: StorySpringBoneChain,
  patch: Partial<StorySpringBoneChain>
): StorySpringBoneChain {
  if (
    typeof patch.segments === 'number' &&
    patch.segments !== chain.segments &&
    chain.jointsLocal.length >= 2
  ) {
    const oldSegs = Math.max(1, chain.jointsLocal.length - 1);
    const segs = Math.max(2, Math.min(12, Math.round(patch.segments)));
    let remappedOverrides = patch.jointOverrides !== undefined ? patch.jointOverrides : chain.jointOverrides;
    if (remappedOverrides && patch.jointOverrides === undefined) {
      const nextOv: Record<number, StorySpringJointOverride> = {};
      for (const [k, v] of Object.entries(remappedOverrides)) {
        const oldIdx = Number(k);
        if (!Number.isFinite(oldIdx) || !v) continue;
        const newIdx = Math.round((clamp(oldIdx, 0, oldSegs) / oldSegs) * segs);
        nextOv[newIdx] = { ...v };
      }
      remappedOverrides = Object.keys(nextOv).length > 0 ? nextOv : undefined;
    }
    return {
      ...chain,
      ...patch,
      segments: segs,
      jointsLocal: resampleSpringPolyline(chain.jointsLocal, segs),
      jointOverrides: remappedOverrides,
    };
  }
  return { ...chain, ...patch };
}

/**
 * Updates a single joint's character-local coordinates (and anchor bone binding if joint 0 moved).
 */
export function updateSpringBoneChainJoint(
  chain: StorySpringBoneChain,
  jointIndex: number,
  nextLocalPos: [number, number, number],
  anchorBinding?: AnchorBoneBinding
): StorySpringBoneChain {
  if (jointIndex < 0 || jointIndex >= chain.jointsLocal.length) return chain;
  const nextJoints = chain.jointsLocal.map((pt, idx) =>
    idx === jointIndex
      ? ([
          Number(nextLocalPos[0].toFixed(3)),
          Number(nextLocalPos[1].toFixed(3)),
          Number(nextLocalPos[2].toFixed(3)),
        ] as [number, number, number])
      : pt
  );
  return {
    ...chain,
    jointsLocal: nextJoints,
    ...(jointIndex === 0 && anchorBinding
      ? {
          anchorBoneName: anchorBinding.anchorBoneName,
          anchorRestLocalMat: anchorBinding.anchorRestLocalMat,
        }
      : {}),
  };
}

/**
 * Resets a spring bone chain back to its originally drawn rest spline (preserving current segment count).
 */
export function resetSpringBoneChainPose(chain: StorySpringBoneChain): StorySpringBoneChain {
  if (chain.initialJointsLocal && chain.initialJointsLocal.length >= 2) {
    return {
      ...chain,
      jointsLocal: resampleSpringPolyline(chain.initialJointsLocal, chain.segments),
    };
  }
  return chain;
}

// ======================= VERLET / SPRING SOLVER RUNTIME =======================

interface ChainSimState {
  sig: string;
  simWorld: THREE.Vector3[];
  prevWorld: THREE.Vector3[];
  restWorld: THREE.Vector3[];
  restLengths: number[];
  totalRestLength: number;
  initialized: boolean;
}

interface MeshVertexBinding {
  vertexIndex: number;
  chainId: string;
  jointA: number;
  jointB: number;
  segT: number;
  weight: number;
  /** Dominant skeleton bone indices & weights for SkinnedMesh inverse-skinning */
  boneIdx0: number;
  boneIdx1: number;
  boneW0: number;
  boneW1: number;
}

interface CachedMeshSkin {
  mesh: THREE.Mesh;
  isSkinned: boolean;
  restPositions: Float32Array;
  bindingsSig: string;
  bindings: MeshVertexBinding[];
  isDeformed: boolean;
}

const _tmpV0 = new THREE.Vector3();
const _tmpV1 = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpDeltaWorld = new THREE.Vector3();
const _tmpInvMat = new THREE.Matrix4();
const _tmpMat3 = new THREE.Matrix3();
const _tmpMat3B = new THREE.Matrix3();
const _tmpWorldToLocalDelta = new THREE.Vector3();
const _tmpWorldToLocalDeltaB = new THREE.Vector3();
const _tmpCharInvWorld = new THREE.Matrix4();
const _tmpAnchorRestMat = new THREE.Matrix4();
const _tmpAnchorRestInv = new THREE.Matrix4();
const _tmpAnchorLiveChar = new THREE.Matrix4();
const _tmpAnchorDeltaChar = new THREE.Matrix4();
const _tmpEffectiveMat = new THREE.Matrix4();
const _tmpMeshToCharMat = new THREE.Matrix4();
const _tmpSkinBoneMat = new THREE.Matrix4();
const _tmpSkinWorldMat = new THREE.Matrix4();

function closestPointTOnSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): { t: number; distSq: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (abLenSq > 1e-8) {
    t = clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq, 0, 1);
  }
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return { t, distSq: dx * dx + dy * dy + dz * dz };
}

/**
 * Per-character Spring Bone physics runtime & automatic radial-falloff mesh deformer.
 * - Frame-rate independent (clamped dt <= 33ms) Verlet + exponential rest-pose spring solver.
 * - Tracks live anchor skeleton bones so secondary motion reacts to in-place skeletal animations.
 * - Supports both standard procedural meshes and GPU-skinned `THREE.SkinnedMesh` characters.
 * - Non-destructive to mesh rest geometry; cleanly restores vertices & zeroes velocities on pause/reset.
 */
export class SpringBoneRuntime {
  private chainStates = new Map<string, ChainSimState>();
  private meshSkins = new Map<string, CachedMeshSkin>();
  private boneNodeCache = new Map<string, THREE.Object3D | null>();
  private boneInv3Pool: THREE.Matrix3[] = [];
  private elapsedTime = 0;

  public resetAll(): void {
    this.chainStates.forEach((st) => {
      st.initialized = false;
    });
    this.restoreAllMeshes();
  }

  public resetChain(chainId: string): void {
    const st = this.chainStates.get(chainId);
    if (st) st.initialized = false;
  }

  public clearBoneCache(): void {
    this.boneNodeCache.clear();
  }

  public restoreAllMeshes(): void {
    this.meshSkins.forEach((skin) => {
      if (!skin.isDeformed) return;
      const posAttr = skin.mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (posAttr && posAttr.array.length === skin.restPositions.length) {
        (posAttr.array as Float32Array).set(skin.restPositions);
        posAttr.needsUpdate = true;
      }
      skin.isDeformed = false;
    });
  }

  public getSimulatedWorldPositions(chainId: string): THREE.Vector3[] | null {
    return this.chainStates.get(chainId)?.simWorld ?? null;
  }

  public getRestWorldPositions(chainId: string): THREE.Vector3[] | null {
    return this.chainStates.get(chainId)?.restWorld ?? null;
  }

  /**
   * Computes the character-root local-space world-to-joint transform matrix for a chain,
   * accounting for its live anchor bone delta (so editing handles tracks the character's current pose).
   */
  public computeChainToWorldMatrix(
    chain: StorySpringBoneChain,
    characterGroup: THREE.Object3D,
    target: THREE.Matrix4
  ): THREE.Matrix4 {
    const charWorldMat = characterGroup.matrixWorld;
    if (
      chain.anchorBoneName &&
      Array.isArray(chain.anchorRestLocalMat) &&
      chain.anchorRestLocalMat.length === 16
    ) {
      const boneNode = this.findBoneNode(characterGroup, chain.anchorBoneName);
      if (boneNode) {
        _tmpCharInvWorld.copy(charWorldMat).invert();
        _tmpAnchorLiveChar.multiplyMatrices(_tmpCharInvWorld, boneNode.matrixWorld);
        _tmpAnchorRestMat.fromArray(chain.anchorRestLocalMat);
        _tmpAnchorRestInv.copy(_tmpAnchorRestMat).invert();
        _tmpAnchorDeltaChar.multiplyMatrices(_tmpAnchorLiveChar, _tmpAnchorRestInv);
        return target.multiplyMatrices(charWorldMat, _tmpAnchorDeltaChar);
      }
    }
    return target.copy(charWorldMat);
  }

  private findBoneNode(characterGroup: THREE.Object3D, boneName: string): THREE.Object3D | null {
    const cached = this.boneNodeCache.get(boneName);
    if (cached !== undefined) {
      // Verify still descendant of characterGroup
      if (cached === null) return null;
      let p: THREE.Object3D | null = cached;
      while (p) {
        if (p === characterGroup) return cached;
        p = p.parent;
      }
    }
    let found: THREE.Object3D | null = null;
    characterGroup.traverse((obj) => {
      if (found) return;
      if (obj.name === boneName && !obj.userData?.isSpringOverlay) {
        found = obj;
      }
    });
    this.boneNodeCache.set(boneName, found);
    return found;
  }

  /**
   * Advances spring bone physics for all chains on `characterGroup` and applies smooth
   * radial-falloff vertex deformation to nearby character meshes.
   */
  public step(
    chains: StorySpringBoneChain[],
    characterGroup: THREE.Object3D,
    dtSec: number,
    isSimulating: boolean,
    resolveAnchorNode?: (boneRole: string) => THREE.Object3D | null
  ): void {
    const activeIds = new Set(chains.map((c) => c.id));
    for (const existingId of Array.from(this.chainStates.keys())) {
      if (!activeIds.has(existingId)) this.chainStates.delete(existingId);
    }

    if (chains.length === 0) {
      this.restoreAllMeshes();
      return;
    }

    // Clamp dt so lag spikes or tab switches never destabilize Verlet integration
    const dt = clamp(dtSec, 0.001, 0.033);
    if (isSimulating) this.elapsedTime += dt;

    characterGroup.updateMatrixWorld(true);
    const charWorldMat = characterGroup.matrixWorld;
    const scaleVec = _tmpV0.setFromMatrixScale(charWorldMat);
    const avgScale = Math.max(0.05, (scaleVec.x + scaleVec.y + scaleVec.z) / 3);
    const dtSq = dt * dt;
    const frameScale = dt * 60;

    for (const chain of chains) {
      const joints = chain.jointsLocal;
      if (!joints || joints.length < 2) continue;

      const sig = `${joints.length}|${joints.map((j) => j.join(',')).join(';')}`;
      let st = this.chainStates.get(chain.id);
      if (!st || st.sig !== sig) {
        const restLengths: number[] = [];
        let totalRestLength = 0;
        for (let i = 1; i < joints.length; i++) {
          const d = Math.max(
            0.01,
            Math.hypot(
              joints[i][0] - joints[i - 1][0],
              joints[i][1] - joints[i - 1][1],
              joints[i][2] - joints[i - 1][2]
            )
          );
          restLengths.push(d);
          totalRestLength += d;
        }
        st = {
          sig,
          simWorld: joints.map(() => new THREE.Vector3()),
          prevWorld: joints.map(() => new THREE.Vector3()),
          restWorld: joints.map(() => new THREE.Vector3()),
          restLengths,
          totalRestLength: Math.max(0.05, totalRestLength),
          initialized: false,
        };
        this.chainStates.set(chain.id, st);
      }

      // Compute current animated rest-pose world positions for every joint,
      // riding the chain's bound anchor skeleton bone if present.
      if (
        chain.anchorBoneName &&
        Array.isArray(chain.anchorRestLocalMat) &&
        chain.anchorRestLocalMat.length === 16
      ) {
        this.computeChainToWorldMatrix(chain, characterGroup, _tmpEffectiveMat);
      } else if (
        chain.anchorBoneRole &&
        resolveAnchorNode &&
        Array.isArray(chain.anchorRestLocalMat) &&
        chain.anchorRestLocalMat.length === 16
      ) {
        const roleNode = resolveAnchorNode(chain.anchorBoneRole);
        if (roleNode) {
          _tmpCharInvWorld.copy(charWorldMat).invert();
          _tmpAnchorLiveChar.multiplyMatrices(_tmpCharInvWorld, roleNode.matrixWorld);
          _tmpAnchorRestMat.fromArray(chain.anchorRestLocalMat);
          _tmpAnchorRestInv.copy(_tmpAnchorRestMat).invert();
          _tmpAnchorDeltaChar.multiplyMatrices(_tmpAnchorLiveChar, _tmpAnchorRestInv);
          _tmpEffectiveMat.multiplyMatrices(charWorldMat, _tmpAnchorDeltaChar);
        } else {
          _tmpEffectiveMat.copy(charWorldMat);
        }
      } else {
        _tmpEffectiveMat.copy(charWorldMat);
      }

      for (let i = 0; i < joints.length; i++) {
        st.restWorld[i].set(joints[i][0], joints[i][1], joints[i][2]).applyMatrix4(_tmpEffectiveMat);
      }

      // When paused, reset, or uninitialized: snap cleanly to rest pose and zero velocities
      if (!st.initialized || !isSimulating) {
        for (let i = 0; i < joints.length; i++) {
          st.simWorld[i].copy(st.restWorld[i]);
          st.prevWorld[i].copy(st.restWorld[i]);
        }
        st.initialized = true;
        continue;
      }

      // Detect huge teleport/scrub jumps (> 2.5x chain length in one frame) and re-initialize cleanly
      const rootJumpSq = st.simWorld[0].distanceToSquared(st.restWorld[0]);
      const maxJump = Math.max(1.2, st.totalRestLength * avgScale * 2.5);
      if (rootJumpSq > maxJump * maxJump) {
        for (let i = 0; i < joints.length; i++) {
          st.simWorld[i].copy(st.restWorld[i]);
          st.prevWorld[i].copy(st.restWorld[i]);
        }
        continue;
      }

      // Pin root joint (index 0) solidly to its animated rest world position
      st.simWorld[0].copy(st.restWorld[0]);
      st.prevWorld[0].copy(st.restWorld[0]);

      const chainPhase = chain.id.charCodeAt(chain.id.length - 1) * 0.37;
      const maxDisp = Math.max(0.25, st.totalRestLength * avgScale * 1.45);
      const jointOverrides = chain.jointOverrides;

      // Verlet integration + frame-rate-independent restorative spring force (Root -> Tip falloff + per-joint overrides)
      for (let i = 1; i < joints.length; i++) {
        const u = i / Math.max(1, joints.length - 1);
        const stiffFalloff = evaluateSpringFalloff(u, chain.falloffCurve);
        const dampFalloff = evaluateSpringDampingFalloff(u, chain.falloffCurve);
        const jOv = jointOverrides ? jointOverrides[i] : undefined;

        const rawStiffness =
          typeof jOv?.stiffness === 'number' && Number.isFinite(jOv.stiffness)
            ? jOv.stiffness
            : chain.stiffness * stiffFalloff;
        const rawDamping =
          typeof jOv?.damping === 'number' && Number.isFinite(jOv.damping)
            ? jOv.damping
            : chain.damping * dampFalloff;
        const rawGravity =
          typeof jOv?.gravity === 'number' && Number.isFinite(jOv.gravity)
            ? clamp(jOv.gravity, -1, 1)
            : chain.gravity;
        const rawWind =
          typeof jOv?.windDrag === 'number' && Number.isFinite(jOv.windDrag)
            ? clamp(jOv.windDrag, 0, 1)
            : chain.windDrag;

        const effStiffness = clamp(rawStiffness, 0.015, 0.99);
        const effDamping = clamp(rawDamping, 0.02, 0.98);
        const dragRetention = Math.pow(clamp(1 - effDamping * 0.42, 0.45, 0.992), frameScale);
        const gravAccel = -rawGravity * 7.2;
        const windAmp = rawWind * 2.2;

        const cur = st.simWorld[i];
        const prev = st.prevWorld[i];
        const rest = st.restWorld[i];

        const vx = (cur.x - prev.x) * dragRetention;
        const vy = (cur.y - prev.y) * dragRetention;
        const vz = (cur.z - prev.z) * dragRetention;

        prev.copy(cur);

        // Travelling wave wind so hair/tails/capes ripple smoothly toward tip
        const wave = this.elapsedTime * 3.2 - u * 1.65 + chainPhase;
        const windX = Math.sin(wave) * windAmp;
        const windZ = Math.cos(wave * 0.77 + 0.8) * windAmp * 0.65;
        const windY = Math.sin(wave * 1.35) * windAmp * 0.18;

        const tipWeight = 0.25 + 0.75 * u;
        cur.x += vx + windX * dtSq * tipWeight;
        cur.y += vy + (gravAccel + windY) * dtSq * tipWeight;
        cur.z += vz + windZ * dtSq * tipWeight;

        // Frame-rate-independent exponential restorative pull toward animated rest pose
        const restoreRate = 2.0 + effStiffness * 34.0;
        const pull = 1 - Math.exp(-restoreRate * dt);
        cur.lerp(rest, pull);

        // Safety displacement clamp so extreme spikes can never explode
        _tmpDir.subVectors(cur, rest);
        const dispLen = _tmpDir.length();
        if (dispLen > maxDisp) {
          _tmpDir.multiplyScalar(maxDisp / dispLen);
          cur.copy(rest).add(_tmpDir);
        }
      }

      // Distance constraint projection (3 passes) so bone lengths never stretch or collapse
      for (let pass = 0; pass < 3; pass++) {
        st.simWorld[0].copy(st.restWorld[0]);
        for (let i = 1; i < joints.length; i++) {
          const parent = st.simWorld[i - 1];
          const child = st.simWorld[i];
          const targetLen = st.restLengths[i - 1] * avgScale;
          _tmpDir.subVectors(child, parent);
          const dist = _tmpDir.length();
          if (dist > 1e-5) {
            _tmpDir.multiplyScalar(targetLen / dist);
            child.copy(parent).add(_tmpDir);
          } else {
            child.copy(st.restWorld[i]);
          }
        }
      }
    }

    if (!isSimulating) {
      this.restoreAllMeshes();
      return;
    }

    this.applyVertexDeformation(chains, characterGroup);
  }

  private ensureBoneInv3Pool(count: number): void {
    while (this.boneInv3Pool.length < count) {
      this.boneInv3Pool.push(new THREE.Matrix3());
    }
  }

  private applyVertexDeformation(
    chains: StorySpringBoneChain[],
    characterGroup: THREE.Object3D
  ): void {
    const bindingSig = chains
      .map((c) => {
        const radOverrides = c.jointOverrides
          ? Object.entries(c.jointOverrides)
              .filter(([, ov]) => typeof ov?.influenceRadius === 'number')
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([k, ov]) => `${k}=${ov.influenceRadius!.toFixed(3)}`)
              .join(',')
          : '';
        return `${c.id}:${c.influenceRadius.toFixed(3)}:${radOverrides}:${c.jointsLocal.map((j) => j.join(',')).join(';')}`;
      })
      .join('|');

    characterGroup.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData?.isSpringOverlay || obj.userData?.isHelper) return;
      const geom = obj.geometry;
      if (!geom) return;
      const posAttr = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (!posAttr || posAttr.itemSize !== 3 || posAttr.count === 0) return;

      const isSkinned =
        (obj as THREE.SkinnedMesh).isSkinnedMesh === true &&
        Boolean((obj as THREE.SkinnedMesh).skeleton?.bones?.length);

      let skin = this.meshSkins.get(obj.uuid);
      if (!skin || skin.restPositions.length !== posAttr.array.length) {
        skin = {
          mesh: obj,
          isSkinned,
          restPositions: new Float32Array(posAttr.array as Float32Array),
          bindingsSig: '',
          bindings: [],
          isDeformed: false,
        };
        this.meshSkins.set(obj.uuid, skin);
      }

      // Rebuild automatic radial-falloff vertex bindings when chain geometry/radius changes
      if (skin.bindingsSig !== bindingSig) {
        // Ensure rest positions are clean before computing bindings
        if (skin.isDeformed) {
          (posAttr.array as Float32Array).set(skin.restPositions);
          posAttr.needsUpdate = true;
          skin.isDeformed = false;
        }
        skin.bindingsSig = bindingSig;
        skin.bindings = [];
        obj.updateMatrixWorld(true);

        _tmpInvMat.copy(characterGroup.matrixWorld).invert();
        _tmpMeshToCharMat.multiplyMatrices(_tmpInvMat, obj.matrixWorld);

        const skinnedMesh = isSkinned ? (obj as THREE.SkinnedMesh) : null;
        if (skinnedMesh) {
          skinnedMesh.skeleton.update();
        }
        const skinIndexAttr = skinnedMesh
          ? (geom.getAttribute('skinIndex') as THREE.BufferAttribute | undefined)
          : undefined;
        const skinWeightAttr = skinnedMesh
          ? (geom.getAttribute('skinWeight') as THREE.BufferAttribute | undefined)
          : undefined;
        const restArr = skin.restPositions;

        // Pre-compute live character-local positions of every chain's joints so binding matches current pose
        const chainJointsChar = chains.map((chain) => {
          const st = this.chainStates.get(chain.id);
          if (st && st.restWorld.length === chain.jointsLocal.length) {
            return st.restWorld.map((rw) => {
              const v = rw.clone().applyMatrix4(_tmpInvMat);
              return [v.x, v.y, v.z] as [number, number, number];
            });
          }
          return chain.jointsLocal;
        });

        for (let vi = 0; vi < posAttr.count; vi++) {
          if (skinnedMesh && typeof skinnedMesh.getVertexPosition === 'function') {
            skinnedMesh.getVertexPosition(vi, _tmpV1);
            _tmpV1.applyMatrix4(_tmpMeshToCharMat);
          } else {
            _tmpV1
              .set(restArr[vi * 3], restArr[vi * 3 + 1], restArr[vi * 3 + 2])
              .applyMatrix4(_tmpMeshToCharMat);
          }

          let bestBinding: MeshVertexBinding | null = null;
          let bestWeight = 0;

          for (let ci = 0; ci < chains.length; ci++) {
            const chain = chains[ci];
            const baseR = Math.max(0.04, chain.influenceRadius);
            const pts = chainJointsChar[ci];
            const jOvs = chain.jointOverrides;
            for (let s = 0; s < pts.length - 1; s++) {
              const ovA = jOvs ? jOvs[s] : undefined;
              const ovB = jOvs ? jOvs[s + 1] : undefined;
              const rA =
                typeof ovA?.influenceRadius === 'number' && Number.isFinite(ovA.influenceRadius)
                  ? Math.max(0.04, ovA.influenceRadius)
                  : baseR;
              const rB =
                typeof ovB?.influenceRadius === 'number' && Number.isFinite(ovB.influenceRadius)
                  ? Math.max(0.04, ovB.influenceRadius)
                  : baseR;
              const { t, distSq } = closestPointTOnSegment(
                _tmpV1.x,
                _tmpV1.y,
                _tmpV1.z,
                pts[s][0],
                pts[s][1],
                pts[s][2],
                pts[s + 1][0],
                pts[s + 1][1],
                pts[s + 1][2]
              );
              const R = rA + (rB - rA) * t;
              const rSq = R * R;
              if (distSq < rSq) {
                const dNorm = Math.sqrt(distSq) / R;
                // Smooth cubic Hermite radial falloff (1 at bone center -> 0 at influenceRadius)
                const w = (1 - dNorm) * (1 - dNorm) * (1 + 2 * dNorm);
                // Fade smoothly near root joint (s === 0, t === 0) so base stays welded to body
                const rootFade = s === 0 ? clamp(t * 1.5, 0, 1) : 1;
                const finalW = w * rootFade;
                if (finalW > bestWeight) {
                  bestWeight = finalW;

                  let boneIdx0 = -1;
                  let boneIdx1 = -1;
                  let boneW0 = 1;
                  let boneW1 = 0;
                  if (skinIndexAttr && skinWeightAttr) {
                    const ix0 = skinIndexAttr.getX(vi);
                    const ix1 = skinIndexAttr.getY(vi);
                    const ix2 = skinIndexAttr.getZ(vi);
                    const ix3 = skinIndexAttr.getW(vi);
                    const w0 = skinWeightAttr.getX(vi);
                    const w1 = skinWeightAttr.getY(vi);
                    const w2 = skinWeightAttr.getZ(vi);
                    const w3 = skinWeightAttr.getW(vi);
                    const pairs: [number, number][] = [
                      [ix0, w0],
                      [ix1, w1],
                      [ix2, w2],
                      [ix3, w3],
                    ];
                    pairs.sort((a, b) => b[1] - a[1]);
                    if (pairs[0][1] > 1e-4) {
                      boneIdx0 = Math.round(pairs[0][0]);
                      boneW0 = pairs[0][1];
                      if (pairs[1][1] > 0.05) {
                        boneIdx1 = Math.round(pairs[1][0]);
                        boneW1 = pairs[1][1];
                        const sum = boneW0 + boneW1;
                        boneW0 /= sum;
                        boneW1 /= sum;
                      } else {
                        boneW0 = 1;
                        boneW1 = 0;
                      }
                    }
                  }

                  bestBinding = {
                    vertexIndex: vi,
                    chainId: chain.id,
                    jointA: s,
                    jointB: s + 1,
                    segT: t,
                    weight: finalW,
                    boneIdx0,
                    boneIdx1,
                    boneW0,
                    boneW1,
                  };
                }
              }
            }
          }
          if (bestBinding && bestWeight > 0.01) {
            skin.bindings.push(bestBinding);
          }
        }
      }

      if (skin.bindings.length === 0) {
        if (skin.isDeformed) {
          (posAttr.array as Float32Array).set(skin.restPositions);
          posAttr.needsUpdate = true;
          skin.isDeformed = false;
        }
        return;
      }

      // Apply live simulated delta to bound vertices (transformed into mesh bind/local space)
      const arr = posAttr.array as Float32Array;
      arr.set(skin.restPositions);

      obj.updateMatrixWorld(true);
      _tmpInvMat.copy(obj.matrixWorld).invert();
      _tmpMat3.setFromMatrix4(_tmpInvMat);

      let hasSkinBoneMats = false;
      let boneCount = 0;
      if (skin.isSkinned) {
        const skinnedMesh = obj as THREE.SkinnedMesh;
        const skeleton = skinnedMesh.skeleton;
        if (skeleton && skeleton.bones.length > 0 && skeleton.boneInverses.length === skeleton.bones.length) {
          boneCount = skeleton.bones.length;
          this.ensureBoneInv3Pool(boneCount);
          const bindMat = skinnedMesh.bindMatrix;
          const bindMatInv = skinnedMesh.bindMatrixInverse;
          for (let bi = 0; bi < boneCount; bi++) {
            const bone = skeleton.bones[bi];
            // Full world transform of a bind-space vertex weighted to bone bi:
            // world = mesh.matrixWorld * bindMatrixInverse * bone.matrixWorld * boneInverses[bi] * bindMatrix
            _tmpSkinBoneMat
              .multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[bi])
              .multiply(bindMat)
              .premultiply(bindMatInv);
            _tmpSkinWorldMat.multiplyMatrices(obj.matrixWorld, _tmpSkinBoneMat);
            // Invert upper 3x3 so world displacement maps back to exact bind-space offset
            _tmpMat3B.setFromMatrix4(_tmpSkinWorldMat);
            const det = _tmpMat3B.determinant();
            if (Math.abs(det) > 1e-8) {
              this.boneInv3Pool[bi].copy(_tmpMat3B).invert();
            } else {
              this.boneInv3Pool[bi].copy(_tmpMat3);
            }
          }
          hasSkinBoneMats = true;
        }
      }

      for (let bi = 0; bi < skin.bindings.length; bi++) {
        const b = skin.bindings[bi];
        const st = this.chainStates.get(b.chainId);
        if (!st || b.jointB >= st.simWorld.length) continue;

        const dAx = st.simWorld[b.jointA].x - st.restWorld[b.jointA].x;
        const dAy = st.simWorld[b.jointA].y - st.restWorld[b.jointA].y;
        const dAz = st.simWorld[b.jointA].z - st.restWorld[b.jointA].z;

        const dBx = st.simWorld[b.jointB].x - st.restWorld[b.jointB].x;
        const dBy = st.simWorld[b.jointB].y - st.restWorld[b.jointB].y;
        const dBz = st.simWorld[b.jointB].z - st.restWorld[b.jointB].z;

        _tmpDeltaWorld.set(
          (dAx + (dBx - dAx) * b.segT) * b.weight,
          (dAy + (dBy - dAy) * b.segT) * b.weight,
          (dAz + (dBz - dAz) * b.segT) * b.weight
        );

        if (hasSkinBoneMats && b.boneIdx0 >= 0 && b.boneIdx0 < boneCount) {
          _tmpWorldToLocalDelta.copy(_tmpDeltaWorld).applyMatrix3(this.boneInv3Pool[b.boneIdx0]);
          if (b.boneW1 > 0.05 && b.boneIdx1 >= 0 && b.boneIdx1 < boneCount) {
            _tmpWorldToLocalDeltaB.copy(_tmpDeltaWorld).applyMatrix3(this.boneInv3Pool[b.boneIdx1]);
            _tmpWorldToLocalDelta
              .multiplyScalar(b.boneW0)
              .addScaledVector(_tmpWorldToLocalDeltaB, b.boneW1);
          }
        } else {
          _tmpWorldToLocalDelta.copy(_tmpDeltaWorld).applyMatrix3(_tmpMat3);
        }

        const idx3 = b.vertexIndex * 3;
        arr[idx3] += _tmpWorldToLocalDelta.x;
        arr[idx3 + 1] += _tmpWorldToLocalDelta.y;
        arr[idx3 + 2] += _tmpWorldToLocalDelta.z;
      }

      posAttr.needsUpdate = true;
      skin.isDeformed = true;
    });
  }
}
