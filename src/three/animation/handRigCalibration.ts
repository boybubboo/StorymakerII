import * as THREE from 'three';
import type {
  FingerBoneKey,
  HandBoneTransformOverride,
  HandRigCalibration,
  HandSideKey,
  HandSideRigCalibration,
  RigBoneRole,
} from '../../types/motion';

export const FINGER_BONE_KEYS: readonly FingerBoneKey[] = [
  'thumb',
  'index',
  'middle',
  'ring',
  'pinky',
] as const;

export const FINGER_COLORS: Record<FingerBoneKey | 'wrist', string> = {
  wrist: '#F3C454',
  thumb: '#F59E0B',
  index: '#7C5CFF',
  middle: '#38BDF8',
  ring: '#2BB673',
  pinky: '#EC4899',
};

export interface DetectedFingerChain {
  finger: FingerBoneKey;
  /** Active phalanx bones (proximal -> intermediate -> distal), excluding trailing dummy end/tip nubs */
  bones: THREE.Object3D[];
  /** Optional terminal tip/end bone (e.g. Mixamo *4 bone) used for bone length & visualization */
  tipBone: THREE.Object3D | null;
}

export interface DetectedHandRig {
  side: HandSideKey;
  handBone: THREE.Object3D;
  chains: Record<FingerBoneKey, DetectedFingerChain>;
  /** All finger bones (including optional tip/end bones) belonging to this hand */
  allFingerBones: THREE.Object3D[];
  /** Finger bones mapped to their FingerBoneKey */
  boneToFinger: Map<string, FingerBoneKey>;
  totalDetectedFingers: number;
  totalActiveJoints: number;
}

export interface HandCalibrationSummary {
  side: HandSideKey;
  handBoneName: string | null;
  fingers: Record<
    FingerBoneKey,
    {
      boneNames: string[];
      tipBoneName: string | null;
      segmentCount: number;
    }
  >;
  detectedFingerCount: number;
  totalJointCount: number;
  hasHandVertices: boolean;
  handVertexCount: number;
}

export interface AutoAlignHandResult {
  side: HandSideKey;
  calibration: HandSideRigCalibration;
  alignedFingers: FingerBoneKey[];
  reweightedVertices: number;
  message: string;
}

export interface ReweightHandResult {
  side: HandSideKey;
  reweightedVertices: number;
  affectedMeshes: number;
  message: string;
}

interface OriginalBoneState {
  node: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Bone transform expressed relative to modelRoot (`origModelWorld^-1 * origBoneWorld`). */
  origInModel: THREE.Matrix4;
}

interface OriginalSkinnedMeshState {
  mesh: THREE.SkinnedMesh;
  skeleton: THREE.Skeleton;
  geometry: THREE.BufferGeometry;
  boneCount: number;
  origBoneInverses: THREE.Matrix4[];
  origSkinIndices: Float32Array | Uint16Array | Uint8Array | Uint32Array;
  origSkinWeights: Float32Array;
  origSkinIdxItemSize: number;
  origSkinWtItemSize: number;
  origSkinIdxNormalized: boolean;
  origBindMatrix: THREE.Matrix4;
}

function isSkinnedMeshSnapshotCompatible(smState: OriginalSkinnedMeshState): boolean {
  const sm = smState.mesh;
  const sk = sm.skeleton;
  const geo = sm.geometry;
  if (!sk || !geo) return false;
  if (sk !== smState.skeleton || geo !== smState.geometry) return false;
  if (sk.bones.length !== smState.boneCount) return false;
  if (sk.boneInverses.length !== smState.origBoneInverses.length) return false;
  const sIdx = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const sWgt = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  if (!sIdx || !sWgt) return false;
  if (sIdx.array.length !== smState.origSkinIndices.length) return false;
  if (sWgt.array.length !== smState.origSkinWeights.length) return false;
  if (!areMatricesClose(sm.bindMatrix, smState.origBindMatrix, 1e-5)) return false;
  return true;
}

function isSnapshotCompatibleWithModel(
  modelRoot: THREE.Object3D,
  snap: OriginalModelHandBindSnapshot
): boolean {
  let meshCount = 0;
  let allFound = true;
  const expectedMeshes = new Set<THREE.SkinnedMesh>(snap.skinnedMeshes.map((s) => s.mesh));
  modelRoot.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.skeleton || !sm.geometry) return;
    const sIdx = sm.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sWgt = sm.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!sIdx || !sWgt) return;
    meshCount++;
    if (!expectedMeshes.has(sm)) {
      allFound = false;
    }
  });
  if (!allFound || meshCount !== snap.skinnedMeshes.length) return false;
  for (const smState of snap.skinnedMeshes) {
    if (!isSkinnedMeshSnapshotCompatible(smState)) return false;
  }
  return true;
}

function updateHierarchyWorld(obj: THREE.Object3D) {
  let root: THREE.Object3D = obj;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
}

function isFiniteMatrix(m: THREE.Matrix4): boolean {
  const e = m.elements;
  for (let i = 0; i < 16; i++) {
    if (!Number.isFinite(e[i])) return false;
  }
  return true;
}

function areMatricesClose(a: THREE.Matrix4, b: THREE.Matrix4, eps = 1e-5): boolean {
  const ea = a.elements;
  const eb = b.elements;
  for (let i = 0; i < 16; i++) {
    if (Math.abs(ea[i] - eb[i]) > eps) return false;
  }
  return true;
}

function isFiniteVec3(v: THREE.Vector3): boolean {
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

interface OriginalModelHandBindSnapshot {
  bones: Map<string, OriginalBoneState>;
  skinnedMeshes: OriginalSkinnedMeshState[];
}

const modelSnapshots = new WeakMap<THREE.Object3D, OriginalModelHandBindSnapshot>();

export function cloneHandRigCalibration(
  cal?: HandRigCalibration
): HandRigCalibration | undefined {
  if (!cal) return undefined;
  const cloneSide = (s?: HandSideRigCalibration): HandSideRigCalibration | undefined => {
    if (!s) return undefined;
    const offsets: Record<string, HandBoneTransformOverride> = {};
    if (s.boneOffsets) {
      for (const [k, v] of Object.entries(s.boneOffsets)) {
        if (!v) continue;
        offsets[k] = {
          ...(v.posDelta ? { posDelta: [v.posDelta[0], v.posDelta[1], v.posDelta[2]] } : {}),
          ...(v.quatDelta ? { quatDelta: [v.quatDelta[0], v.quatDelta[1], v.quatDelta[2], v.quatDelta[3]] } : {}),
        };
      }
    }
    return {
      ...(Object.keys(offsets).length > 0 ? { boneOffsets: offsets } : {}),
      ...(typeof s.reweightFingers === 'boolean' ? { reweightFingers: s.reweightFingers } : {}),
      ...(typeof s.weightSharpness === 'number' ? { weightSharpness: s.weightSharpness } : {}),
      ...(typeof s.palmBlendRadius === 'number' ? { palmBlendRadius: s.palmBlendRadius } : {}),
      ...(s.excludedFingers && s.excludedFingers.length > 0
        ? { excludedFingers: [...new Set(s.excludedFingers)] }
        : {}),
      ...(s.updatedAt ? { updatedAt: s.updatedAt } : {}),
    };
  };
  const left = cloneSide(cal.left);
  const right = cloneSide(cal.right);
  if (!left && !right) return undefined;
  return { ...(left ? { left } : {}), ...(right ? { right } : {}) };
}

function getNormalizedBoneName(name: string): string {
  return name
    .replace(/^mixamorig\d*[:_]/i, '')
    .replace(/^cc_base_/i, '')
    .replace(/^def[._-]/i, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

function isInsideSculptedHand(node: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = node;
  while (cur) {
    if (/SculptedHand/i.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

function isBridgePalmName(name: string): boolean {
  const norm = getNormalizedBoneName(name);
  const lower = name.toLowerCase();
  return (
    /(in_?hand|inhand|metacarpal|carpal|carpo|palm_?\d*$|(^|_)palm($|_|\d)|hand_?palm)/.test(norm) ||
    /(in_?hand|inhand|metacarpal|carpal)/.test(lower)
  );
}

function isNonDigitHelperName(name: string): boolean {
  const norm = getNormalizedBoneName(name);
  return /(twist|roll|ik|pole|target|weapon|prop|attach|socket|sleeve|cuff|spine|toe|foot|leg|hair|ear|tail|wing|eye|brow|lip|jaw|cheek|nose|teeth|tongue|head|neck|chest|clavicle|shoulder|forearm|elbow|upper_?arm|hip|pelvis|knee|thigh|shin|ankle)/.test(
    norm
  );
}

function classifyFingerName(name: string): FingerBoneKey | null {
  const norm = getNormalizedBoneName(name);
  const lower = name.toLowerCase();
  if (isBridgePalmName(name) || isNonDigitHelperName(name)) return null;
  if (/(^|_)wrist($|_|\d)/.test(norm)) return null;
  if (/thumb|pollex/.test(norm) || /thumb|pollex/.test(lower)) return 'thumb';
  if (/index|pointer|forefinger/.test(norm) || /index|pointer|forefinger/.test(lower)) return 'index';
  if (/(^|_)mid(dle)?($|_|\d)|mid_?finger|middle/.test(norm) || /middle|mid_?finger|mid\d/.test(lower)) {
    return 'middle';
  }
  if (/(^|_)ring($|_|\d)|ring_?finger/.test(norm) || /(^|[^a-z])ring(\d|_|[^a-z]|$)/.test(lower)) {
    return 'ring';
  }
  if (/pinky|little|small_?finger/.test(norm) || /pinky|little|small_?finger/.test(lower)) return 'pinky';
  return null;
}

function isDummyTipBone(node: THREE.Object3D): boolean {
  return node.children.length === 0 && /(end|tip|nub|leaf|4)$/i.test(node.name);
}

function collectNodesByName(modelRoot: THREE.Object3D): Map<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>();
  modelRoot.traverse((obj) => {
    if (obj.name && !map.has(obj.name)) {
      map.set(obj.name, obj);
    }
  });
  return map;
}

function collectRiggedBoneSet(modelRoot: THREE.Object3D): Set<THREE.Object3D> {
  const bones = new Set<THREE.Object3D>();
  modelRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) bones.add(obj);
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      for (const b of sm.skeleton.bones) {
        if (b) bones.add(b);
      }
    }
  });
  return bones;
}

function getDepth(node: THREE.Object3D): number {
  let d = 0;
  let p = node.parent;
  while (p) {
    d++;
    p = p.parent;
  }
  return d;
}

function resolveHandNode(
  modelRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>>,
  side: HandSideKey
): THREE.Object3D | null {
  const role: RigBoneRole = side === 'left' ? 'leftHand' : 'rightHand';
  const mappedName = boneMap[role];
  const nodes = collectNodesByName(modelRoot);
  if (mappedName && nodes.has(mappedName)) {
    return nodes.get(mappedName)!;
  }
  // Name fallback for unmapped rigs
  let fallback: THREE.Object3D | null = null;
  modelRoot.traverse((obj) => {
    if (fallback || !obj.name || isInsideSculptedHand(obj)) return;
    if (!(obj as THREE.Bone).isBone) return;
    const norm = getNormalizedBoneName(obj.name);
    if (isBridgePalmName(obj.name) || classifyFingerName(obj.name)) return;
    const isHand = /hand|wrist/.test(norm);
    if (!isHand) return;
    const isLeft = /left|^l_|_l$|\.l$/.test(norm) && !/right/.test(norm);
    const isRight = /right|^r_|_r$|\.r$/.test(norm) && !/left/.test(norm);
    if ((side === 'left' && isLeft) || (side === 'right' && isRight)) {
      fallback = obj;
    }
  });
  return fallback;
}

/**
 * Detects the 5 finger bone chains under the given character's left or right hand bone.
 * Works with Mixamo (`mixamorig:LeftHandThumb1..4`), Tripo, Blender Rigify, CC4/5, and unnamed digit chains.
 */
export function detectHandRig(
  modelRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>>,
  side: HandSideKey
): DetectedHandRig | null {
  const handBone = resolveHandNode(modelRoot, boneMap, side);
  if (!handBone) return null;

  const boneSet = collectRiggedBoneSet(modelRoot);
  const rawBuckets: Record<FingerBoneKey, THREE.Object3D[]> = {
    thumb: [],
    index: [],
    middle: [],
    ring: [],
    pinky: [],
  };

  const traverseDescendants = (node: THREE.Object3D) => {
    for (const ch of node.children) {
      if (isInsideSculptedHand(ch)) continue;
      if (boneSet.size === 0 || boneSet.has(ch) || (ch as THREE.Bone).isBone) {
        const finger = classifyFingerName(ch.name);
        if (finger) {
          rawBuckets[finger].push(ch);
        }
      }
      traverseDescendants(ch);
    }
  };
  traverseDescendants(handBone);

  const finalizeChain = (finger: FingerBoneKey, list: THREE.Object3D[]): DetectedFingerChain => {
    const sorted = [...list].sort((a, b) => getDepth(a) - getDepth(b));
    let tipBone: THREE.Object3D | null = null;
    const active: THREE.Object3D[] = [];
    for (const node of sorted) {
      if (!active.includes(node)) active.push(node);
    }
    while (active.length >= 2 && isDummyTipBone(active[active.length - 1])) {
      tipBone = active.pop() ?? tipBone;
    }
    if (!tipBone && active.length >= 1) {
      const last = active[active.length - 1];
      const dummyChild = last.children.find(
        (c) => !isInsideSculptedHand(c) && (isDummyTipBone(c) || c.children.length === 0)
      );
      if (dummyChild && (boneSet.has(dummyChild) || (dummyChild as THREE.Bone).isBone)) {
        tipBone = dummyChild;
      }
    }
    const trimmed = active.length > 3 ? active.slice(-3) : active;
    return { finger, bones: trimmed, tipBone };
  };

  const chains: Record<FingerBoneKey, DetectedFingerChain> = {
    thumb: finalizeChain('thumb', rawBuckets.thumb),
    index: finalizeChain('index', rawBuckets.index),
    middle: finalizeChain('middle', rawBuckets.middle),
    ring: finalizeChain('ring', rawBuckets.ring),
    pinky: finalizeChain('pinky', rawBuckets.pinky),
  };

  // Topological fallback for unnamed/numbered chains
  let populated = FINGER_BONE_KEYS.filter((k) => chains[k].bones.length > 0).length;
  if (populated < 5) {
    const assigned = new Set<THREE.Object3D>();
    for (const k of FINGER_BONE_KEYS) {
      chains[k].bones.forEach((b) => assigned.add(b));
      if (chains[k].tipBone) assigned.add(chains[k].tipBone!);
    }

    const discovered: THREE.Object3D[][] = [];
    const walk = (node: THREE.Object3D, prefix: THREE.Object3D[]) => {
      if (isInsideSculptedHand(node) || isNonDigitHelperName(node.name)) return;
      const validChildren = node.children.filter(
        (c) =>
          !isInsideSculptedHand(c) &&
          !isNonDigitHelperName(c.name) &&
          (boneSet.has(c) || (c as THREE.Bone).isBone)
      );
      if (isBridgePalmName(node.name)) {
        if (prefix.length >= 2) discovered.push(prefix);
        for (const ch of validChildren) walk(ch, []);
        return;
      }
      const next = [...prefix, node];
      if (validChildren.length === 0) {
        if (next.length >= 2) discovered.push(next);
        return;
      }
      if (validChildren.length === 1) {
        walk(validChildren[0], next);
        return;
      }
      if (prefix.length === 0) {
        for (const ch of validChildren) walk(ch, []);
        return;
      }
      walk(validChildren[0], next);
    };

    for (const ch of handBone.children) {
      if (!isInsideSculptedHand(ch) && (boneSet.has(ch) || (ch as THREE.Bone).isBone)) {
        walk(ch, []);
      }
    }

    const unassigned = discovered.filter((c) => c.every((b) => !assigned.has(b)));
    const emptyKeys = FINGER_BONE_KEYS.filter((k) => chains[k].bones.length === 0);
    if (unassigned.length > 0 && emptyKeys.length > 0) {
      const wp = new THREE.Vector3();
      modelRoot.updateMatrixWorld(true);
      const rootInv = new THREE.Matrix4().copy(modelRoot.matrixWorld).invert();
      unassigned.sort((a, b) => {
        const pa = a[0].getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInv);
        const pb = b[0].getWorldPosition(wp).applyMatrix4(rootInv);
        return pb.z - pa.z;
      });
      for (let i = 0; i < Math.min(unassigned.length, emptyKeys.length); i++) {
        chains[emptyKeys[i]] = finalizeChain(emptyKeys[i], unassigned[i]);
      }
    }
  }

  const allFingerBones: THREE.Object3D[] = [];
  const boneToFinger = new Map<string, FingerBoneKey>();
  let totalActiveJoints = 0;
  populated = 0;

  for (const fk of FINGER_BONE_KEYS) {
    const ch = chains[fk];
    if (ch.bones.length > 0) populated++;
    totalActiveJoints += ch.bones.length;
    for (const b of ch.bones) {
      allFingerBones.push(b);
      boneToFinger.set(b.name, fk);
    }
    if (ch.tipBone) {
      allFingerBones.push(ch.tipBone);
      boneToFinger.set(ch.tipBone.name, fk);
    }
  }

  return {
    side,
    handBone,
    chains,
    allFingerBones,
    boneToFinger,
    totalDetectedFingers: populated,
    totalActiveJoints,
  };
}

/**
 * Clears the cached bind-pose snapshot for a modelRoot so the next calibration call
 * re-captures fresh skeleton, boneInverses, bindMatrix, and skin weights
 * (e.g., after ProceduralFaceRig rebuilds SkinnedMeshes).
 */
export function invalidateHandBindSnapshot(modelRoot: THREE.Object3D) {
  modelSnapshots.delete(modelRoot);
}

/**
 * Captures the original bind-pose transforms, boneInverses, and skin weights for modelRoot.
 * Automatically re-captures if a SkinnedMesh's skeleton, geometry, bindMatrix, or bone layout changed
 * (for example, after ProceduralFaceRig injects jaw bones or restores original meshes).
 */
export function ensureOriginalHandBindSnapshot(modelRoot: THREE.Object3D): OriginalModelHandBindSnapshot {
  const existing = modelSnapshots.get(modelRoot);
  if (existing && isSnapshotCompatibleWithModel(modelRoot, existing)) {
    return existing;
  }

  // Always update from the top ancestor (holder/scaledRoot/scene) so matrixWorld is never stale
  updateHierarchyWorld(modelRoot);
  const modelWorldInv = new THREE.Matrix4().copy(modelRoot.matrixWorld);
  const det = modelWorldInv.determinant();
  if (Number.isFinite(det) && Math.abs(det) > 1e-12) {
    modelWorldInv.invert();
  } else {
    modelWorldInv.identity();
  }

  const captureBone = (obj: THREE.Object3D): OriginalBoneState => ({
    node: obj,
    position: obj.position.clone(),
    quaternion: obj.quaternion.clone(),
    origInModel: new THREE.Matrix4().multiplyMatrices(modelWorldInv, obj.matrixWorld),
  });

  const bones = new Map<string, OriginalBoneState>();
  const skinnedMeshes: OriginalSkinnedMeshState[] = [];

  modelRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && obj.name && !bones.has(obj.name)) {
      bones.set(obj.name, captureBone(obj));
    }
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton && sm.geometry) {
      // Ensure every bone referenced by this skeleton is captured
      for (const b of sm.skeleton.bones) {
        if (b && b.name && !bones.has(b.name)) {
          bones.set(b.name, captureBone(b));
        }
      }
      const sIdx = sm.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
      const sWgt = sm.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
      if (sIdx && sWgt) {
        const clonedIdx =
          sIdx.array instanceof Uint16Array
            ? new Uint16Array(sIdx.array)
            : sIdx.array instanceof Uint8Array
            ? new Uint8Array(sIdx.array)
            : sIdx.array instanceof Uint32Array
            ? new Uint32Array(sIdx.array)
            : new Float32Array(sIdx.array);
        skinnedMeshes.push({
          mesh: sm,
          skeleton: sm.skeleton,
          geometry: sm.geometry,
          boneCount: sm.skeleton.bones.length,
          origBoneInverses: sm.skeleton.boneInverses.map((m) => m.clone()),
          origSkinIndices: clonedIdx,
          origSkinWeights: new Float32Array(sWgt.array),
          origSkinIdxItemSize: sIdx.itemSize,
          origSkinWtItemSize: sWgt.itemSize,
          origSkinIdxNormalized: sIdx.normalized,
          origBindMatrix: sm.bindMatrix.clone(),
        });
      }
    }
  });

  const snap: OriginalModelHandBindSnapshot = { bones, skinnedMeshes };
  modelSnapshots.set(modelRoot, snap);
  return snap;
}

/**
 * Restores a hand bone and all of its descendants back to their exact original GLB bind pose,
 * and restores original skin weights & boneInverses on all SkinnedMeshes.
 */
function restoreOriginalHandState(snap: OriginalModelHandBindSnapshot) {
  snap.bones.forEach((orig) => {
    orig.node.position.copy(orig.position);
    orig.node.quaternion.copy(orig.quaternion);
  });
  for (const smState of snap.skinnedMeshes) {
    if (!isSkinnedMeshSnapshotCompatible(smState)) continue;
    const sk = smState.mesh.skeleton;
    for (let i = 0; i < Math.min(sk.boneInverses.length, smState.origBoneInverses.length); i++) {
      sk.boneInverses[i].copy(smState.origBoneInverses[i]);
    }
    const sIdx = smState.mesh.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sWgt = smState.mesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (sIdx && sIdx.array.length === smState.origSkinIndices.length) {
      (sIdx.array as Uint16Array).set(smState.origSkinIndices as Uint16Array);
      sIdx.needsUpdate = true;
    }
    if (sWgt && sWgt.array.length === smState.origSkinWeights.length) {
      (sWgt.array as Float32Array).set(smState.origSkinWeights);
      sWgt.needsUpdate = true;
    }
  }
}

/**
 * Computes each affected SkinnedMesh's vertex world positions in the original GLB rest pose
 * using linear-blend skinning math so edits never compound or depend on current animation pose.
 */
function getVertexRestWorldPositions(
  smState: OriginalSkinnedMeshState,
  snap: OriginalModelHandBindSnapshot,
  modelRoot: THREE.Object3D
): Float32Array {
  updateHierarchyWorld(modelRoot);
  const geo = smState.mesh.geometry;
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const out = new Float32Array(count * 3);

  const curModelWorld = modelRoot.matrixWorld;
  const bones = smState.mesh.skeleton.bones;
  const numBones = bones.length;
  const skinMats: THREE.Matrix4[] = new Array(numBones);
  const bindMat = smState.origBindMatrix;
  const tmpInModel = new THREE.Matrix4();
  for (let i = 0; i < numBones; i++) {
    const b = bones[i];
    const origBone = b ? snap.bones.get(b.name) : undefined;
    const m = new THREE.Matrix4();
    if (origBone && smState.origBoneInverses[i]) {
      tmpInModel.multiplyMatrices(origBone.origInModel, smState.origBoneInverses[i]);
      m.multiplyMatrices(curModelWorld, tmpInModel);
      m.multiply(bindMat);
    } else {
      m.multiplyMatrices(curModelWorld, bindMat);
    }
    skinMats[i] = m;
  }

  const v = new THREE.Vector3();
  const acc = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const idxArr = smState.origSkinIndices;
  const wgtArr = smState.origSkinWeights;
  const iSize = smState.origSkinIdxItemSize;
  const wSize = smState.origSkinWtItemSize;

  for (let vi = 0; vi < count; vi++) {
    v.fromBufferAttribute(posAttr, vi);
    acc.set(0, 0, 0);
    let wSum = 0;
    for (let k = 0; k < Math.min(4, iSize, wSize); k++) {
      const w = wgtArr[vi * wSize + k];
      if (w <= 1e-6) continue;
      const bi = idxArr[vi * iSize + k];
      if (bi < numBones && skinMats[bi]) {
        tmp.copy(v).applyMatrix4(skinMats[bi]);
        acc.addScaledVector(tmp, w);
        wSum += w;
      }
    }
    if (wSum > 1e-5) {
      acc.divideScalar(wSum);
    } else {
      acc.copy(v).applyMatrix4(smState.mesh.matrixWorld);
    }
    out[vi * 3] = acc.x;
    out[vi * 3 + 1] = acc.y;
    out[vi * 3 + 2] = acc.z;
  }
  return out;
}

/**
 * Closest point distance from point P to segment AB, plus parameter t in [0, 1].
 */
function distToSegment(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): { dist: number; t: number } {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const apx = px - ax;
  const apy = py - ay;
  const apz = pz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-10 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq)) : 0;
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return { dist: Math.sqrt(dx * dx + dy * dy + dz * dz), t };
}

interface FingerBoneSegment {
  bone: THREE.Object3D;
  finger: FingerBoneKey;
  segIdx: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  length: number;
}

function buildWorldFingerSegments(
  handRig: DetectedHandRig,
  excludedFingers?: readonly FingerBoneKey[]
): FingerBoneSegment[] {
  const excludedSet = new Set<FingerBoneKey>(excludedFingers ?? []);
  const segments: FingerBoneSegment[] = [];
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (const fk of FINGER_BONE_KEYS) {
    if (excludedSet.has(fk)) continue;
    const ch = handRig.chains[fk];
    if (ch.bones.length === 0) continue;
    for (let i = 0; i < ch.bones.length; i++) {
      const b = ch.bones[i];
      b.getWorldPosition(pA);
      if (i + 1 < ch.bones.length) {
        ch.bones[i + 1].getWorldPosition(pB);
      } else if (ch.tipBone) {
        ch.tipBone.getWorldPosition(pB);
      } else if (i > 0) {
        const prev = new THREE.Vector3();
        ch.bones[i - 1].getWorldPosition(prev);
        dir.subVectors(pA, prev);
        if (dir.lengthSq() > 1e-8) {
          pB.copy(pA).addScaledVector(dir, 0.85);
        } else {
          pB.copy(pA);
        }
      } else {
        handRig.handBone.getWorldPosition(pB);
        dir.subVectors(pA, pB);
        if (dir.lengthSq() > 1e-8) {
          pB.copy(pA).addScaledVector(dir, 0.5);
        } else {
          pB.copy(pA);
        }
      }
      segments.push({
        bone: b,
        finger: fk,
        segIdx: i,
        start: pA.clone(),
        end: pB.clone(),
        length: pA.distanceTo(pB),
      });
    }
  }
  return segments;
}

/**
 * Re-computes clean, smooth capsule-distance skin weights for every vertex belonging to a hand,
 * locking each finger mesh strictly onto the finger bone running through it and healing
 * detached/floating finger nubs caused by Mixamo auto-rigging mismatches on Tripo meshes.
 */
function reweightHandSideInternal(
  modelRoot: THREE.Object3D,
  snap: OriginalModelHandBindSnapshot,
  handRig: DetectedHandRig,
  sharpness = 1.0,
  palmBlendRadius = 1.0,
  excludedFingers?: readonly FingerBoneKey[]
): { reweightedVertices: number; affectedMeshes: number } {
  updateHierarchyWorld(modelRoot);
  const segments = buildWorldFingerSegments(handRig, excludedFingers);
  if (segments.length === 0) return { reweightedVertices: 0, affectedMeshes: 0 };

  const wristPos = new THREE.Vector3();
  handRig.handBone.getWorldPosition(wristPos);

  // Average knuckle distance from wrist & average finger direction to define wrist/palm blend frame
  const avgDir = new THREE.Vector3();
  let knuckleDistSum = 0;
  let knuckleCount = 0;
  let avgSegLen = 0;
  for (const seg of segments) {
    avgSegLen += seg.length;
    if (seg.segIdx === 0) {
      const kDist = seg.start.distanceTo(wristPos);
      if (seg.finger !== 'thumb') {
        knuckleDistSum += kDist;
        knuckleCount++;
        avgDir.add(seg.start.clone().sub(wristPos));
      }
    }
  }
  if (knuckleCount === 0) {
    for (const seg of segments) {
      if (seg.segIdx === 0) {
        knuckleDistSum += seg.start.distanceTo(wristPos);
        knuckleCount++;
        avgDir.add(seg.start.clone().sub(wristPos));
      }
    }
  }
  const palmLen = knuckleCount > 0 ? knuckleDistSum / knuckleCount : 0.08;
  avgSegLen = segments.length > 0 ? avgSegLen / segments.length : 0.025;
  if (avgDir.lengthSq() > 1e-8) avgDir.normalize();
  else avgDir.set(1, 0, 0);

  const eps = Math.max(0.0015, avgSegLen * 0.28);
  const falloffPow = THREE.MathUtils.clamp(4.4 * sharpness, 2.2, 9.0);
  const palmStart = palmLen * THREE.MathUtils.clamp(0.45 * palmBlendRadius, 0.2, 0.9);
  const palmEnd = palmLen * THREE.MathUtils.clamp(1.02 * palmBlendRadius, 0.55, 1.5);
  const thumbStart = palmLen * 0.2;

  const handBoneNames = new Set<string>([handRig.handBone.name]);
  const fingerBoneNames = new Set<string>();
  for (const b of handRig.allFingerBones) {
    fingerBoneNames.add(b.name);
    handBoneNames.add(b.name);
  }

  let totalReweighted = 0;
  let affectedMeshes = 0;

  for (const smState of snap.skinnedMeshes) {
    if (!isSkinnedMeshSnapshotCompatible(smState)) continue;
    const sk = smState.mesh.skeleton;
    const boneIdxMap = new Map<string, number>();
    sk.bones.forEach((b, i) => {
      if (b?.name) boneIdxMap.set(b.name, i);
    });

    const handBoneIdx = boneIdxMap.get(handRig.handBone.name);
    if (handBoneIdx === undefined) continue;

    // Collect skeleton bone indices for every finger segment
    const segBoneIndices = segments.map((s) => boneIdxMap.get(s.bone.name) ?? -1);
    if (segBoneIndices.every((idx) => idx < 0)) continue;

    const sIdx = smState.mesh.geometry.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
    const sWgt = smState.mesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
    if (!sIdx || !sWgt) continue;

    const restVerts = getVertexRestWorldPositions(smState, snap, modelRoot);
    const vCount = sWgt.count;
    const iSize = smState.origSkinIdxItemSize;
    const wSize = smState.origSkinWtItemSize;
    const origIdx = smState.origSkinIndices;
    const origWgt = smState.origSkinWeights;

    let meshChanged = false;
    // Candidate weight array per vertex
    const candIdx: number[] = [];
    const candWgt: number[] = [];

    for (let vi = 0; vi < vCount; vi++) {
      // Check how much of this vertex originally belonged to this hand / its fingers
      let handOwnership = 0;
      let nonHandSum = 0;
      for (let k = 0; k < Math.min(4, iSize, wSize); k++) {
        const w = origWgt[vi * wSize + k];
        if (w <= 1e-5) continue;
        const bi = origIdx[vi * iSize + k];
        const bName = sk.bones[bi]?.name;
        if (bName && handBoneNames.has(bName)) {
          handOwnership += w;
        } else {
          nonHandSum += w;
        }
      }
      // Only touch vertices that genuinely belong to this hand (skip forearm/torso/opposite hand!)
      if (handOwnership < 0.25) continue;

      const px = restVerts[vi * 3];
      const py = restVerts[vi * 3 + 1];
      const pz = restVerts[vi * 3 + 2];

      // Distance along palm axis from wrist
      const relX = px - wristPos.x;
      const relY = py - wristPos.y;
      const relZ = pz - wristPos.z;
      const palmProj = relX * avgDir.x + relY * avgDir.y + relZ * avgDir.z;

      // Measure distance to every finger segment
      let bestDist = Infinity;
      let bestFinger: FingerBoneKey = 'middle';
      const segDists = new Float32Array(segments.length);
      for (let si = 0; si < segments.length; si++) {
        const seg = segments[si];
        const dRes = distToSegment(
          px,
          py,
          pz,
          seg.start.x,
          seg.start.y,
          seg.start.z,
          seg.end.x,
          seg.end.y,
          seg.end.z
        );
        segDists[si] = dRes.dist;
        if (dRes.dist < bestDist) {
          bestDist = dRes.dist;
          bestFinger = seg.finger;
        }
      }

      // Smoothly ramp finger influence in past the wrist plane (closer threshold for thumb!)
      const startThreshold = bestFinger === 'thumb' ? thumbStart : palmStart;
      const endThreshold = bestFinger === 'thumb' ? palmLen * 0.78 : palmEnd;
      const rawBlend =
        endThreshold > startThreshold
          ? THREE.MathUtils.clamp((palmProj - startThreshold) / (endThreshold - startThreshold), 0, 1)
          : palmProj >= startThreshold
          ? 1
          : 0;
      let fingerBlend = rawBlend * rawBlend * (3 - 2 * rawBlend); // smoothstep

      // If vertex is very close to the thumb bone, keep thumb influence strong even if proximal
      if (bestFinger === 'thumb' && bestDist < avgSegLen * 1.15 && palmProj > palmLen * 0.12) {
        fingerBlend = Math.max(fingerBlend, 0.72);
      }

      // Preserve forearm/wrist seam if vertex was partially weighted to forearm
      if (nonHandSum > 0.08 && palmProj < palmLen * 0.65) {
        continue;
      }

      // Compute raw inverse-power weights for all finger segments
      candIdx.length = 0;
      candWgt.length = 0;

      // Group strength per finger first so adjacent fingers never bleed across air gaps
      const fingerMinDist: Record<FingerBoneKey, number> = {
        thumb: Infinity,
        index: Infinity,
        middle: Infinity,
        ring: Infinity,
        pinky: Infinity,
      };
      for (let si = 0; si < segments.length; si++) {
        const fk = segments[si].finger;
        if (segDists[si] < fingerMinDist[fk]) {
          fingerMinDist[fk] = segDists[si];
        }
      }

      let totalSegW = 0;
      const tempW = new Float32Array(segments.length);
      for (let si = 0; si < segments.length; si++) {
        const bi = segBoneIndices[si];
        if (bi < 0) continue;
        const seg = segments[si];
        // Penalize non-winning fingers steeply when past the knuckle so 5 fingers stay crisp & separate
        const isWinningFinger = seg.finger === bestFinger;
        const fingerGapPenalty =
          !isWinningFinger && palmProj > endThreshold * 0.85
            ? Math.pow(
                THREE.MathUtils.clamp(
                  (bestDist + eps * 0.5) / (fingerMinDist[seg.finger] + eps * 0.5),
                  0,
                  1
                ),
                2.8
              )
            : 1.0;
        const w =
          (1.0 / Math.pow(segDists[si] + eps, falloffPow)) * fingerGapPenalty;
        tempW[si] = w;
        totalSegW += w;
      }

      if (totalSegW <= 1e-12) continue;

      // Accumulate palm weight + finger segment weights
      const wristWeight = (1.0 - fingerBlend) * handOwnership;
      const fingerPool = fingerBlend * handOwnership;

      if (wristWeight > 0.002) {
        candIdx.push(handBoneIdx);
        candWgt.push(wristWeight);
      }

      for (let si = 0; si < segments.length; si++) {
        const bi = segBoneIndices[si];
        if (bi < 0) continue;
        const nw = (tempW[si] / totalSegW) * fingerPool;
        if (nw <= 0.002) continue;
        const existingPos = candIdx.indexOf(bi);
        if (existingPos >= 0) {
          candWgt[existingPos] += nw;
        } else {
          candIdx.push(bi);
          candWgt.push(nw);
        }
      }

      // Preserve any minor non-hand weights (wrist seam)
      if (nonHandSum > 0.002) {
        for (let k = 0; k < Math.min(4, iSize, wSize); k++) {
          const w = origWgt[vi * wSize + k];
          if (w <= 0.002) continue;
          const bi = origIdx[vi * iSize + k];
          const bName = sk.bones[bi]?.name;
          if (bName && !handBoneNames.has(bName)) {
            candIdx.push(bi);
            candWgt.push(w);
          }
        }
      }

      // Pick top 4 influences and renormalize to sum = 1
      const pairs = candIdx.map((idx, p) => ({ idx, w: candWgt[p] }));
      pairs.sort((a, b) => b.w - a.w);
      const top = pairs.slice(0, 4);
      let topSum = 0;
      for (const p of top) topSum += p.w;
      if (topSum <= 1e-6) continue;

      for (let k = 0; k < 4; k++) {
        const idx = top[k]?.idx ?? 0;
        const w = top[k] ? top[k].w / topSum : 0;
        sIdx.setComponent(vi, k, idx);
        sWgt.setComponent(vi, k, w);
      }

      meshChanged = true;
      totalReweighted++;
    }

    if (meshChanged) {
      sIdx.needsUpdate = true;
      sWgt.needsUpdate = true;
      affectedMeshes++;
    }
  }

  return { reweightedVertices: totalReweighted, affectedMeshes };
}

/**
 * Recomputes skeleton.boneInverses for every bone whose world matrix shifted from its original GLB bind pose,
 * using the exact invariant:
 *   newBoneInverse = newBoneWorld^-1 * origBoneWorld * origBoneInverse
 * Guarantees ZERO mesh shift or distortion when moving finger bones inside the rest mesh!
 */
export function recomputeBoneInversesFromOriginalBind(
  modelRoot: THREE.Object3D,
  snap: OriginalModelHandBindSnapshot
) {
  updateHierarchyWorld(modelRoot);
  const modelWorldDet = modelRoot.matrixWorld.determinant();
  if (!Number.isFinite(modelWorldDet) || Math.abs(modelWorldDet) < 1e-12) {
    return;
  }
  const curModelWorldInv = new THREE.Matrix4().copy(modelRoot.matrixWorld).invert();
  const newInModel = new THREE.Matrix4();
  const invNewInModel = new THREE.Matrix4();
  const temp = new THREE.Matrix4();
  const candidate = new THREE.Matrix4();

  for (const smState of snap.skinnedMeshes) {
    if (!isSkinnedMeshSnapshotCompatible(smState)) continue;
    const sk = smState.mesh.skeleton;
    for (let i = 0; i < sk.bones.length; i++) {
      const b = sk.bones[i];
      if (!b) continue;
      const origBone = snap.bones.get(b.name);
      const origInv = smState.origBoneInverses[i];
      if (!origBone || !origInv) continue;
      if (!isFiniteMatrix(b.matrixWorld)) {
        sk.boneInverses[i].copy(origInv);
        continue;
      }

      newInModel.multiplyMatrices(curModelWorldInv, b.matrixWorld);
      // Fast-path: leave every unmoved body bone's original boneInverse completely untouched
      if (areMatricesClose(newInModel, origBone.origInModel, 1e-5)) {
        sk.boneInverses[i].copy(origInv);
        continue;
      }
      const det = newInModel.determinant();
      if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
        sk.boneInverses[i].copy(origInv);
        continue;
      }
      invNewInModel.copy(newInModel).invert();
      temp.multiplyMatrices(invNewInModel, origBone.origInModel);
      candidate.multiplyMatrices(temp, origInv);
      if (isFiniteMatrix(candidate)) {
        sk.boneInverses[i].copy(candidate);
      } else {
        sk.boneInverses[i].copy(origInv);
      }
    }
  }
}

/**
 * Applies saved HandRigCalibration (both left & right hands) non-destructively onto modelRoot:
 * 1. Restores original GLB rest transforms, boneInverses, and skin weights
 * 2. Applies boneOffsets (posDelta / quatDelta) in bone-local space
 * 3. Recomputes exact boneInverses so the mesh remains frozen in place while bones slide inside the fingers
 * 4. Optionally runs capsule auto-reweighting for either or both hands
 */
export function applyHandRigCalibration(
  modelRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>>,
  calibration?: HandRigCalibration
): { leftReweighted: number; rightReweighted: number } {
  const snap = ensureOriginalHandBindSnapshot(modelRoot);
  restoreOriginalHandState(snap);

  if (!calibration || (!calibration.left && !calibration.right)) {
    modelRoot.updateMatrixWorld(true);
    return { leftReweighted: 0, rightReweighted: 0 };
  }

  const applyOffsetsForSide = (sideCal?: HandSideRigCalibration) => {
    if (!sideCal?.boneOffsets) return;
    const entries = Object.entries(sideCal.boneOffsets);
    for (const [boneName, offset] of entries) {
      const orig = snap.bones.get(boneName);
      if (!orig || !offset) continue;
      if (offset.posDelta) {
        orig.node.position.set(
          orig.position.x + offset.posDelta[0],
          orig.position.y + offset.posDelta[1],
          orig.position.z + offset.posDelta[2]
        );
      }
      if (offset.quatDelta) {
        const qDelta = new THREE.Quaternion(
          offset.quatDelta[0],
          offset.quatDelta[1],
          offset.quatDelta[2],
          offset.quatDelta[3]
        );
        if (qDelta.lengthSq() > 1e-8) {
          qDelta.normalize();
          orig.node.quaternion.copy(orig.quaternion).multiply(qDelta);
        }
      }
    }
  };

  applyOffsetsForSide(calibration.left);
  applyOffsetsForSide(calibration.right);

  // Freeze mesh vertices in exact original rest shape while bones move into their aligned positions!
  recomputeBoneInversesFromOriginalBind(modelRoot, snap);

  let leftReweighted = 0;
  let rightReweighted = 0;

  if (calibration.left?.reweightFingers) {
    const leftRig = detectHandRig(modelRoot, boneMap, 'left');
    if (leftRig) {
      leftReweighted = reweightHandSideInternal(
        modelRoot,
        snap,
        leftRig,
        calibration.left.weightSharpness ?? 1.0,
        calibration.left.palmBlendRadius ?? 1.0,
        calibration.left.excludedFingers
      ).reweightedVertices;
    }
  }
  if (calibration.right?.reweightFingers) {
    const rightRig = detectHandRig(modelRoot, boneMap, 'right');
    if (rightRig) {
      rightReweighted = reweightHandSideInternal(
        modelRoot,
        snap,
        rightRig,
        calibration.right.weightSharpness ?? 1.0,
        calibration.right.palmBlendRadius ?? 1.0,
        calibration.right.excludedFingers
      ).reweightedVertices;
    }
  }

  modelRoot.updateMatrixWorld(true);
  return { leftReweighted, rightReweighted };
}

/**
 * Re-weights the hand vertices for one side immediately using the current bone alignment (after optional offsets).
 */
export function runHandReweight(
  modelRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>>,
  side: HandSideKey,
  sharpness = 1.0,
  palmBlendRadius = 1.0,
  excludedFingers?: readonly FingerBoneKey[]
): ReweightHandResult {
  const snap = ensureOriginalHandBindSnapshot(modelRoot);
  const handRig = detectHandRig(modelRoot, boneMap, side);
  if (!handRig || handRig.totalActiveJoints === 0) {
    return {
      side,
      reweightedVertices: 0,
      affectedMeshes: 0,
      message: `No ${side} finger bones detected.`,
    };
  }
  const excludedSet = new Set<FingerBoneKey>(excludedFingers ?? []);
  const activeCount = FINGER_BONE_KEYS.filter(
    (fk) => !excludedSet.has(fk) && handRig.chains[fk].bones.length > 0
  ).length;
  const res = reweightHandSideInternal(
    modelRoot,
    snap,
    handRig,
    sharpness,
    palmBlendRadius,
    excludedFingers
  );
  const exclNote =
    excludedSet.size > 0
      ? ` (ignored ${[...excludedSet].join(', ')})`
      : '';
  return {
    side,
    reweightedVertices: res.reweightedVertices,
    affectedMeshes: res.affectedMeshes,
    message:
      res.reweightedVertices > 0
        ? `Re-skinned ${res.reweightedVertices.toLocaleString()} ${side} hand vertices across ${activeCount} fingers${exclNote}.`
        : `No ${side} hand vertices found weighted to this hand.`,
  };
}

/**
 * Computes the HandBoneTransformOverride (relative to original GLB bind pose) for a single bone
 * after the user moves/rotates that bone in Re-Bind X-Ray mode.
 */
export function readHandBoneOffsetFromCurrent(
  modelRoot: THREE.Object3D,
  boneNode: THREE.Object3D
): HandBoneTransformOverride {
  const snap = ensureOriginalHandBindSnapshot(modelRoot);
  const orig = snap.bones.get(boneNode.name);
  if (!orig) return {};
  const dx = boneNode.position.x - orig.position.x;
  const dy = boneNode.position.y - orig.position.y;
  const dz = boneNode.position.z - orig.position.z;
  const qDelta = orig.quaternion.clone().invert().multiply(boneNode.quaternion).normalize();
  const posFinite = Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz);
  const quatFinite =
    Number.isFinite(qDelta.x) &&
    Number.isFinite(qDelta.y) &&
    Number.isFinite(qDelta.z) &&
    Number.isFinite(qDelta.w);
  const hasPos = posFinite && (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6 || Math.abs(dz) > 1e-6);
  const hasRot = quatFinite && Math.abs(1 - Math.abs(qDelta.w)) > 1e-6;
  const out: HandBoneTransformOverride = {};
  if (hasPos) {
    out.posDelta = [
      Number(dx.toFixed(6)),
      Number(dy.toFixed(6)),
      Number(dz.toFixed(6)),
    ];
  }
  if (hasRot) {
    out.quatDelta = [
      Number(qDelta.x.toFixed(6)),
      Number(qDelta.y.toFixed(6)),
      Number(qDelta.z.toFixed(6)),
      Number(qDelta.w.toFixed(6)),
    ];
  }
  return out;
}

/**
 * Applies a live single-bone Re-Bind drag without distorting the rest mesh by updating boneInverses immediately.
 */
export function refreshHandRebindInversesLive(modelRoot: THREE.Object3D) {
  const snap = ensureOriginalHandBindSnapshot(modelRoot);
  recomputeBoneInversesFromOriginalBind(modelRoot, snap);
}

/**
 * Collects a diagnostic summary of detected finger bones and hand vertex count for UI display.
 */
export function inspectHandCalibrationSummary(
  modelRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>>,
  side: HandSideKey
): HandCalibrationSummary {
  const snap = ensureOriginalHandBindSnapshot(modelRoot);
  const handRig = detectHandRig(modelRoot, boneMap, side);
  const emptyFingers: HandCalibrationSummary['fingers'] = {
    thumb: { boneNames: [], tipBoneName: null, segmentCount: 0 },
    index: { boneNames: [], tipBoneName: null, segmentCount: 0 },
    middle: { boneNames: [], tipBoneName: null, segmentCount: 0 },
    ring: { boneNames: [], tipBoneName: null, segmentCount: 0 },
    pinky: { boneNames: [], tipBoneName: null, segmentCount: 0 },
  };
  if (!handRig) {
    return {
      side,
      handBoneName: null,
      fingers: emptyFingers,
      detectedFingerCount: 0,
      totalJointCount: 0,
      hasHandVertices: false,
      handVertexCount: 0,
    };
  }

  for (const fk of FINGER_BONE_KEYS) {
    const ch = handRig.chains[fk];
    emptyFingers[fk] = {
      boneNames: ch.bones.map((b) => b.name),
      tipBoneName: ch.tipBone?.name ?? null,
      segmentCount: ch.bones.length,
    };
  }

  const handNames = new Set<string>([handRig.handBone.name]);
  for (const b of handRig.allFingerBones) handNames.add(b.name);
  let handVertexCount = 0;
  for (const smState of snap.skinnedMeshes) {
    const sk = smState.mesh.skeleton;
    const wSize = smState.origSkinWtItemSize;
    const iSize = smState.origSkinIdxItemSize;
    const count = smState.origSkinWeights.length / wSize;
    for (let vi = 0; vi < count; vi++) {
      let own = 0;
      for (let k = 0; k < Math.min(4, wSize, iSize); k++) {
        const w = smState.origSkinWeights[vi * wSize + k];
        if (w <= 1e-4) continue;
        const bName = sk.bones[smState.origSkinIndices[vi * iSize + k]]?.name;
        if (bName && handNames.has(bName)) own += w;
      }
      if (own >= 0.25) handVertexCount++;
    }
  }

  return {
    side,
    handBoneName: handRig.handBone.name,
    fingers: emptyFingers,
    detectedFingerCount: handRig.totalDetectedFingers,
    totalJointCount: handRig.totalActiveJoints,
    hasHandVertices: handVertexCount > 0,
    handVertexCount,
  };
}

/**
 * Sets a bone's world position cleanly by converting into its parent's local space.
 */
function setBoneWorldPosition(bone: THREE.Object3D, worldPos: THREE.Vector3) {
  if (!isFiniteVec3(worldPos)) return;
  if (bone.parent) {
    updateHierarchyWorld(bone.parent);
    const localPos = bone.parent.worldToLocal(worldPos.clone());
    if (isFiniteVec3(localPos)) {
      bone.position.copy(localPos);
    }
  } else {
    bone.position.copy(worldPos);
  }
  bone.updateMatrixWorld(true);
}

/**
 * Collects all original rest-pose world positions for vertices owned by the given hand.
 */
function collectHandRestWorldVertices(
  modelRoot: THREE.Object3D,
  snap: OriginalModelHandBindSnapshot,
  handRig: DetectedHandRig
): THREE.Vector3[] {
  const handNames = new Set<string>([handRig.handBone.name]);
  for (const b of handRig.allFingerBones) handNames.add(b.name);

  const verts: THREE.Vector3[] = [];
  for (const smState of snap.skinnedMeshes) {
    const sk = smState.mesh.skeleton;
    const hasAny = sk.bones.some((b) => b?.name && handNames.has(b.name));
    if (!hasAny) continue;
    const restVerts = getVertexRestWorldPositions(smState, snap, modelRoot);
    const iSize = smState.origSkinIdxItemSize;
    const wSize = smState.origSkinWtItemSize;
    const count = smState.origSkinWeights.length / wSize;
    for (let vi = 0; vi < count; vi++) {
      let own = 0;
      for (let k = 0; k < Math.min(4, iSize, wSize); k++) {
        const w = smState.origSkinWeights[vi * wSize + k];
        if (w <= 1e-4) continue;
        const bName = sk.bones[smState.origSkinIndices[vi * iSize + k]]?.name;
        if (bName && handNames.has(bName)) own += w;
      }
      if (own >= 0.2) {
        verts.push(
          new THREE.Vector3(
            restVerts[vi * 3],
            restVerts[vi * 3 + 1],
            restVerts[vi * 3 + 2]
          )
        );
      }
    }
  }
  return verts;
}

/**
 * Automatically snaps the 5 finger bone chains (Thumb, Index, Middle, Ring, Pinky) directly inside
 * the 5 finger mesh lobes of an imported Tripo / Mixamo hand, recomputes exact boneInverses,
 * and re-skins hand vertices cleanly so detached/collapsed finger nubs are healed in one click.
 */
export function autoAlignFingersToMesh(
  modelRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>>,
  side: HandSideKey,
  existingCal?: HandSideRigCalibration,
  otherSideCal?: HandSideRigCalibration
): AutoAlignHandResult | null {
  const snap = ensureOriginalHandBindSnapshot(modelRoot);
  // Start from clean original GLB bind pose before fitting so repeated auto-aligns stay stable
  restoreOriginalHandState(snap);
  updateHierarchyWorld(modelRoot);

  const handRig = detectHandRig(modelRoot, boneMap, side);
  if (!handRig || handRig.totalDetectedFingers === 0) return null;

  const verts = collectHandRestWorldVertices(modelRoot, snap, handRig);
  if (verts.length < 24) {
    return {
      side,
      calibration: {
        ...(existingCal ?? {}),
        reweightFingers: true,
        updatedAt: new Date().toISOString(),
      },
      alignedFingers: [],
      reweightedVertices: 0,
      message: `Not enough ${side} hand vertices detected to auto-align fingers.`,
    };
  }

  const wristPos = new THREE.Vector3();
  handRig.handBone.getWorldPosition(wristPos);

  // Build hand coordinate frame (d = wrist -> fingers, u = across pinky->index, n = palm normal)
  const excludedFingers = existingCal?.excludedFingers
    ? [...new Set(existingCal.excludedFingers)]
    : [];
  const excludedSet = new Set<FingerBoneKey>(excludedFingers);
  const activeFingers = FINGER_BONE_KEYS.filter(
    (k) => !excludedSet.has(k) && handRig.chains[k].bones.length > 0
  );
  const nonThumbFingers = activeFingers.filter((k) => k !== 'thumb');

  const dAxis = new THREE.Vector3();
  const knuckleWorld = new Map<FingerBoneKey, THREE.Vector3>();
  for (const fk of activeFingers) {
    const kPos = new THREE.Vector3();
    handRig.chains[fk].bones[0].getWorldPosition(kPos);
    knuckleWorld.set(fk, kPos);
    if (fk !== 'thumb') {
      dAxis.add(kPos.clone().sub(wristPos));
    }
  }
  if (dAxis.lengthSq() < 1e-8) {
    for (const v of verts) dAxis.add(v.clone().sub(wristPos));
  }
  dAxis.normalize();

  // Transverse uAxis across the 4 finger knuckles (index -> pinky)
  const uAxis = new THREE.Vector3();
  const kIdx = knuckleWorld.get('index');
  const kPnk = knuckleWorld.get('pinky');
  if (kIdx && kPnk) {
    uAxis.subVectors(kIdx, kPnk);
  } else if (nonThumbFingers.length >= 2) {
    const a = knuckleWorld.get(nonThumbFingers[0])!;
    const b = knuckleWorld.get(nonThumbFingers[nonThumbFingers.length - 1])!;
    uAxis.subVectors(a, b);
  } else {
    uAxis.set(0, 0, 1);
  }
  uAxis.addScaledVector(dAxis, -uAxis.dot(dAxis));
  if (uAxis.lengthSq() < 1e-8) {
    uAxis.set(0, 0, 1).addScaledVector(dAxis, -dAxis.z);
    if (uAxis.lengthSq() < 1e-8) uAxis.set(0, 1, 0);
  }
  uAxis.normalize();

  const nAxis = new THREE.Vector3().crossVectors(dAxis, uAxis).normalize();

  // Project hand vertices into (d, u, n) relative to wrist
  interface HandVertProj {
    w: THREE.Vector3;
    d: number;
    u: number;
    n: number;
  }
  const projected: HandVertProj[] = verts.map((w) => {
    const rel = w.clone().sub(wristPos);
    return {
      w,
      d: rel.dot(dAxis),
      u: rel.dot(uAxis),
      n: rel.dot(nAxis),
    };
  });

  // Measure overall hand extent along dAxis
  const dVals = projected.map((p) => p.d).sort((a, b) => a - b);
  const maxD = dVals[Math.min(dVals.length - 1, Math.floor(dVals.length * 0.99))] || 0.14;

  // Build world-space polylines for each active bone chain from the clean original GLB bind pose
  const buildChainPoly = (fk: FingerBoneKey): THREE.Vector3[] => {
    const ch = handRig.chains[fk];
    const pts = ch.bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
    if (ch.tipBone) {
      pts.push(ch.tipBone.getWorldPosition(new THREE.Vector3()));
    } else if (pts.length >= 2) {
      pts.push(
        pts[pts.length - 1]
          .clone()
          .add(pts[pts.length - 1].clone().sub(pts[pts.length - 2]).multiplyScalar(0.85))
      );
    }
    return pts;
  };

  const tmpSegClosest = new THREE.Vector3();
  const tmpSeg = new THREE.Vector3();
  const distPointToPolyline = (pt: THREE.Vector3, poly: THREE.Vector3[]): number => {
    if (poly.length === 0) return Infinity;
    if (poly.length === 1) return pt.distanceTo(poly[0]);
    let bestSq = Infinity;
    for (let i = 0; i < poly.length - 1; i++) {
      const a = poly[i];
      const b = poly[i + 1];
      tmpSeg.subVectors(b, a);
      const lenSq = tmpSeg.lengthSq();
      let t = 0;
      if (lenSq > 1e-10) {
        t =
          ((pt.x - a.x) * tmpSeg.x +
            (pt.y - a.y) * tmpSeg.y +
            (pt.z - a.z) * tmpSeg.z) /
          lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      tmpSegClosest.copy(a).addScaledVector(tmpSeg, t);
      const dSq = pt.distanceToSquared(tmpSegClosest);
      if (dSq < bestSq) bestSq = dSq;
    }
    return Math.sqrt(bestSq);
  };

  const hasThumb = !excludedSet.has('thumb') && handRig.chains.thumb.bones.length > 0;
  const thumbPoly = hasThumb ? buildChainPoly('thumb') : [];
  const nonThumbPolys = nonThumbFingers.map((fk) => buildChainPoly(fk));

  // Determine whether the thumb bone chain is clearly separated from non-thumb fingers
  let thumbIsSeparated = false;
  if (thumbPoly.length > 0 && nonThumbPolys.length > 0) {
    const thumbProbe = thumbPoly[Math.min(thumbPoly.length - 1, Math.floor(thumbPoly.length * 0.5))];
    let minGap = Infinity;
    for (const poly of nonThumbPolys) {
      minGap = Math.min(minGap, distPointToPolyline(thumbProbe, poly));
    }
    thumbIsSeparated = minGap >= maxD * 0.08;
  }

  // Compute distal cutoff starting near the knuckles so palm/webbing doesn't blur finger lobes
  const knuckleDs = nonThumbFingers
    .map((fk) => knuckleWorld.get(fk)!.clone().sub(wristPos).dot(dAxis))
    .sort((a, b) => a - b);
  const medianKnuckleD =
    knuckleDs.length > 0 ? knuckleDs[Math.floor(knuckleDs.length / 2)] : maxD * 0.42;
  const fingerStartD =
    knuckleDs.length > 0
      ? Math.max(maxD * 0.42, Math.min(medianKnuckleD * 0.96, maxD * 0.62))
      : maxD * 0.42;

  // Separate thumb vertices FIRST so an extending thumb never steals a non-thumb finger cluster
  const preThumbVerts: HandVertProj[] = [];
  const thumbVertSet = new Set<HandVertProj>();
  if (thumbIsSeparated) {
    const thumbTubeMaxDist = maxD * 0.26;
    for (const p of projected) {
      if (p.d < maxD * 0.14) continue;
      const dThumb = distPointToPolyline(p.w, thumbPoly);
      if (dThumb > thumbTubeMaxDist) continue;
      let dNonThumb = Infinity;
      for (const poly of nonThumbPolys) {
        dNonThumb = Math.min(dNonThumb, distPointToPolyline(p.w, poly));
      }
      if (dThumb < dNonThumb * 0.88) {
        preThumbVerts.push(p);
        thumbVertSet.add(p);
      }
    }
  }

  // Gather distal non-thumb finger vertices (thumb cleanly excluded)
  const distalVerts = projected.filter((p) => p.d >= fingerStartD && !thumbVertSet.has(p));

  // Compute active non-thumb bone centers in (u, n) using the full bone chains
  const boneChainCenters: THREE.Vector2[] = nonThumbFingers.map((_, idx) => {
    const poly = nonThumbPolys[idx];
    let sumU = 0;
    let sumN = 0;
    for (const pt of poly) {
      const rel = pt.clone().sub(wristPos);
      sumU += rel.dot(uAxis);
      sumN += rel.dot(nAxis);
    }
    const denom = Math.max(1, poly.length);
    return new THREE.Vector2(sumU / denom, sumN / denom);
  });

  const fourCenters: THREE.Vector2[] = boneChainCenters.map((c) => c.clone());

  // Check whether the existing non-thumb bones are already distinct along u (Index -> Pinky)
  let bonesAreWellSeparated = nonThumbFingers.length >= 2;
  const minSepThreshold = Math.max(0.004, maxD * 0.055);
  for (let i = 0; i < boneChainCenters.length - 1; i++) {
    if (boneChainCenters[i].x - boneChainCenters[i + 1].x < minSepThreshold) {
      bonesAreWellSeparated = false;
      break;
    }
  }

  // Only fall back to uniform lateral seeding if bones are collapsed/overlapping
  if (distalVerts.length >= nonThumbFingers.length * 4 && nonThumbFingers.length >= 2) {
    if (!bonesAreWellSeparated) {
      const uDist = distalVerts.map((p) => p.u).sort((a, b) => a - b);
      const uMin = uDist[Math.floor(uDist.length * 0.04)];
      const uMax = uDist[Math.floor(uDist.length * 0.96)];
      const meanN =
        distalVerts.reduce((s, p) => s + p.n, 0) / Math.max(1, distalVerts.length);
      const uSpan = uMax - uMin;
      if (uSpan > 0.01) {
        for (let i = 0; i < nonThumbFingers.length; i++) {
          const frac = nonThumbFingers.length > 1 ? 1 - i / (nonThumbFingers.length - 1) : 0.5;
          fourCenters[i].set(uMin + frac * uSpan * 0.88 + uSpan * 0.06, meanN);
        }
      }
    }

    // Compute initial neighbor spacing for outlier rejection during k-means
    const computeMedianSpacing = (centers: THREE.Vector2[]): number => {
      if (centers.length < 2) return maxD * 0.16;
      const gaps: number[] = [];
      const sorted = [...centers].sort((a, b) => b.x - a.x);
      for (let i = 0; i < sorted.length - 1; i++) {
        gaps.push(Math.max(0.002, sorted[i].x - sorted[i + 1].x));
      }
      gaps.sort((a, b) => a - b);
      return gaps[Math.floor(gaps.length / 2)] || maxD * 0.15;
    };

    // 8 iterations of outlier-resistant k-means in (u, n) on thumb-free distal vertices
    for (let iter = 0; iter < 8; iter++) {
      const seedSpacing = computeMedianSpacing(fourCenters);
      const maxKmeansDistSq = Math.pow(
        Math.max(0.005, bonesAreWellSeparated ? seedSpacing * 0.62 : seedSpacing * 0.85),
        2
      );
      const sumU = new Float64Array(nonThumbFingers.length);
      const sumN = new Float64Array(nonThumbFingers.length);
      const cnt = new Int32Array(nonThumbFingers.length);
      for (const p of distalVerts) {
        let bestI = 0;
        let bestDist = Infinity;
        for (let i = 0; i < fourCenters.length; i++) {
          const du = p.u - fourCenters[i].x;
          const dn = (p.n - fourCenters[i].y) * 0.65;
          const dd = du * du + dn * dn;
          if (dd < bestDist) {
            bestDist = dd;
            bestI = i;
          }
        }
        if (bestDist <= maxKmeansDistSq) {
          sumU[bestI] += p.u;
          sumN[bestI] += p.n;
          cnt[bestI]++;
        }
      }
      for (let i = 0; i < fourCenters.length; i++) {
        if (cnt[i] >= 3) {
          fourCenters[i].set(sumU[i] / cnt[i], sumN[i] / cnt[i]);
        }
      }
    }
    // Keep ordering strictly Index (highest u) -> Pinky (lowest u)
    fourCenters.sort((a, b) => b.x - a.x);
  }

  // Assign each vertex to its nearest finger lobe and fit medial centerline points for each bone joint
  const boneOffsets: Record<string, HandBoneTransformOverride> = {};
  const alignedFingers: FingerBoneKey[] = [];

  // Helper: robust cross-sectional tube center in a plane perpendicular to `axis` around `origin`.
  // Uses 10th–90th percentile bounding-box mid-range blended with the mean so uneven Tripo triangulation
  // on knuckles/nails never pushes bones toward the outer skin surface.
  const tmpOrthoU = new THREE.Vector3();
  const tmpOrthoV = new THREE.Vector3();
  const tmpRel = new THREE.Vector3();
  const computeCrossSectionCenter = (
    pts: HandVertProj[],
    origin: THREE.Vector3,
    axis: THREE.Vector3
  ): THREE.Vector3 | null => {
    if (pts.length < 2) return null;
    if (Math.abs(axis.y) < 0.9) tmpOrthoU.set(0, 1, 0);
    else tmpOrthoU.set(1, 0, 0);
    tmpOrthoU.crossVectors(axis, tmpOrthoU).normalize();
    tmpOrthoV.crossVectors(axis, tmpOrthoU).normalize();

    const us: number[] = [];
    const vs: number[] = [];
    let sumU = 0;
    let sumV = 0;
    for (const p of pts) {
      tmpRel.subVectors(p.w, origin);
      const u = tmpRel.dot(tmpOrthoU);
      const v = tmpRel.dot(tmpOrthoV);
      us.push(u);
      vs.push(v);
      sumU += u;
      sumV += v;
    }
    us.sort((a, b) => a - b);
    vs.sort((a, b) => a - b);
    const n = us.length;
    const lo = Math.floor(n * 0.05);
    const hi = Math.min(n - 1, Math.floor(n * 0.95));
    const midU = 0.5 * (us[lo] + us[hi]);
    const midV = 0.5 * (vs[lo] + vs[hi]);
    const meanU = sumU / n;
    const meanV = sumV / n;
    // Geometric cylinder midpoint resists uneven Tripo triangulation on nails/knuckles
    const cU = n >= 6 ? midU * 0.9 + meanU * 0.1 : meanU;
    const cV = n >= 6 ? midV * 0.9 + meanV * 0.1 : meanV;
    return origin.clone().addScaledVector(tmpOrthoU, cU).addScaledVector(tmpOrthoV, cV);
  };

  // Helper: fit a single bone chain using 2-pass local tangent-perpendicular tube centering.
  // Preserves each bone's natural 3D segment spacing so curled fingers (like a curled pinky)
  // can NEVER collapse or bunch joints together at the fingertip.
  const fitChainByLocalCrossSection = (
    fk: FingerBoneKey,
    chainVerts: HandVertProj[],
    maxShiftCap: number
  ): boolean => {
    const ch = handRig.chains[fk];
    if (ch.bones.length === 0 || chainVerts.length < 4) return false;
    const origPositions = ch.bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
    const origTip = ch.tipBone
      ? ch.tipBone.getWorldPosition(new THREE.Vector3())
      : origPositions.length >= 2
      ? origPositions[origPositions.length - 1]
          .clone()
          .add(
            origPositions[origPositions.length - 1]
              .clone()
              .sub(origPositions[origPositions.length - 2])
              .multiplyScalar(0.85)
          )
      : origPositions[0].clone().addScaledVector(dAxis, maxD * 0.16);

    const origAllPts = [...origPositions, origTip];
    let origSegLenSum = 0;
    const segLens: number[] = [];
    for (let i = 0; i < origAllPts.length - 1; i++) {
      const len = origAllPts[i].distanceTo(origAllPts[i + 1]);
      segLens.push(len);
      origSegLenSum += len;
    }
    if (origSegLenSum < maxD * 0.14) return false;

    const avgSegLen = origSegLenSum / Math.max(1, segLens.length);
    const computeJointTangent = (pts: THREE.Vector3[], i: number): THREE.Vector3 => {
      const tan = new THREE.Vector3();
      if (i === 0) {
        tan.subVectors(pts[Math.min(1, pts.length - 1)], pts[0]);
      } else if (i >= pts.length - 1) {
        tan.subVectors(pts[pts.length - 1], pts[Math.max(0, pts.length - 2)]);
      } else {
        const a = pts[i].clone().sub(pts[i - 1]);
        const b = pts[i + 1].clone().sub(pts[i]);
        if (a.lengthSq() > 1e-10) a.normalize();
        if (b.lengthSq() > 1e-10) b.normalize();
        tan.addVectors(a, b);
      }
      if (tan.lengthSq() < 1e-10) tan.copy(dAxis);
      return tan.normalize();
    };

    const currentPts = origAllPts.map((p) => p.clone());
    // 2 passes: Pass 1 pulls shifted bones squarely into the tube; Pass 2 tightens to dead-center
    for (let pass = 0; pass < 2; pass++) {
      const bandScale = pass === 0 ? 0.45 : 0.30;
      const nextPts = currentPts.map((p) => p.clone());
      for (let i = 0; i < currentPts.length; i++) {
        const origin = currentPts[i];
        const tan = computeJointTangent(currentPts, i);
        const localSeg =
          i === 0
            ? segLens[0] ?? avgSegLen
            : i >= currentPts.length - 1
            ? segLens[segLens.length - 1] ?? avgSegLen
            : 0.5 * ((segLens[i - 1] ?? avgSegLen) + (segLens[i] ?? avgSegLen));
        const halfBand = Math.max(localSeg * bandScale, 0.006);
        const isKnuckle = i === 0;
        const isTip = i === currentPts.length - 1;

        const slice = chainVerts.filter((p) => {
          const t =
            (p.w.x - origin.x) * tan.x +
            (p.w.y - origin.y) * tan.y +
            (p.w.z - origin.z) * tan.z;
          // At the knuckle, sample forward into the finger cylinder so the wide palm slab never drags it sideways
          if (isKnuckle) return t >= Math.min(0.004, localSeg * 0.12) && t <= halfBand * 1.45;
          // At the tip, look slightly inward along the fingertip cylinder rather than past it
          if (isTip) return t >= -halfBand * 1.35 && t <= 0.004;
          return Math.abs(t) <= halfBand;
        });

        const center = computeCrossSectionCenter(slice, origin, tan);
        if (!center) continue;

        // Clamp total displacement from original bind position so joints cannot jump erratically
        const totalShift = center.clone().sub(origAllPts[i]);
        if (totalShift.length() > maxShiftCap) {
          totalShift.setLength(maxShiftCap);
          center.copy(origAllPts[i]).add(totalShift);
        }
        nextPts[i].copy(center);
      }
      for (let i = 0; i < currentPts.length; i++) {
        currentPts[i].copy(nextPts[i]);
      }
    }

    // Apply fitted world positions from parent -> child and record bone offsets
    for (let i = 0; i < ch.bones.length; i++) {
      setBoneWorldPosition(ch.bones[i], currentPts[i]);
      boneOffsets[ch.bones[i].name] = readHandBoneOffsetFromCurrent(modelRoot, ch.bones[i]);
    }
    if (ch.tipBone) {
      setBoneWorldPosition(ch.tipBone, currentPts[currentPts.length - 1]);
      boneOffsets[ch.tipBone.name] = readHandBoneOffsetFromCurrent(modelRoot, ch.tipBone);
    }
    alignedFingers.push(fk);
    return true;
  };

  // Fallback helper for collapsed/stubby Mixamo bone chains: stretches bones evenly down the finger lobe
  const fitChainAlongVerts = (
    fk: FingerBoneKey,
    chainVerts: HandVertProj[],
    centerUN?: THREE.Vector2
  ) => {
    const ch = handRig.chains[fk];
    if (ch.bones.length === 0 || chainVerts.length < 4) return;

    const origPositions = ch.bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
    const origTip = ch.tipBone
      ? ch.tipBone.getWorldPosition(new THREE.Vector3())
      : origPositions.length >= 2
      ? origPositions[origPositions.length - 1]
          .clone()
          .add(
            origPositions[origPositions.length - 1]
              .clone()
              .sub(origPositions[origPositions.length - 2])
              .multiplyScalar(0.85)
          )
      : origPositions[0].clone().addScaledVector(dAxis, maxD * 0.16);

    const ds = chainVerts.map((p) => p.d).sort((a, b) => a - b);
    const lobeMinD = ds[Math.floor(ds.length * 0.06)];
    const lobeMaxD = ds[Math.floor(ds.length * 0.96)];
    const lobeSpan = Math.max(0.015, lobeMaxD - lobeMinD);

    const refU =
      centerUN?.x ??
      chainVerts.reduce((s, p) => s + p.u, 0) / Math.max(1, chainVerts.length);
    const refN =
      centerUN?.y ??
      chainVerts.reduce((s, p) => s + p.n, 0) / Math.max(1, chainVerts.length);

    const desiredWorldPoints: THREE.Vector3[] = [];
    const totalPts = ch.bones.length + 1;
    for (let i = 0; i < totalPts; i++) {
      const frac = i / Math.max(1, totalPts - 1);
      const targetD = lobeMinD + frac * lobeSpan;
      const band = Math.max(lobeSpan * 0.22, 0.006);
      const slice = chainVerts.filter((p) => Math.abs(p.d - targetD) <= band);
      const origin = wristPos
        .clone()
        .addScaledVector(dAxis, targetD)
        .addScaledVector(uAxis, refU)
        .addScaledVector(nAxis, refN);
      const center = computeCrossSectionCenter(slice, origin, dAxis);
      if (center) {
        desiredWorldPoints.push(center);
      } else {
        desiredWorldPoints.push(origin);
      }
    }

    const maxShift = maxD * 0.42;
    for (let i = 0; i < ch.bones.length; i++) {
      const b = ch.bones[i];
      const target = desiredWorldPoints[i];
      const origP = origPositions[i];
      const shift = target.clone().sub(origP);
      if (shift.length() > maxShift) {
        shift.setLength(maxShift);
        target.copy(origP).add(shift);
      }
      setBoneWorldPosition(b, target);
      boneOffsets[b.name] = readHandBoneOffsetFromCurrent(modelRoot, b);
    }

    if (ch.tipBone) {
      const tipTarget = desiredWorldPoints[desiredWorldPoints.length - 1];
      const shift = tipTarget.clone().sub(origTip);
      if (shift.length() > maxShift) {
        shift.setLength(maxShift);
        tipTarget.copy(origTip).add(shift);
      }
      setBoneWorldPosition(ch.tipBone, tipTarget);
      boneOffsets[ch.tipBone.name] = readHandBoneOffsetFromCurrent(modelRoot, ch.tipBone);
    }

    alignedFingers.push(fk);
  };

  // Fit non-thumb fingers
  if (nonThumbFingers.length > 0 && distalVerts.length >= nonThumbFingers.length * 4) {
    if (bonesAreWellSeparated) {
      // Full 3D polyline assignment handles curled, tilted, and splayed fingers cleanly!
      const sortedUs = boneChainCenters.map((c) => c.x).sort((a, b) => b - a);
      const gaps: number[] = [];
      for (let i = 0; i < sortedUs.length - 1; i++) {
        gaps.push(Math.max(0.004, sortedUs[i] - sortedUs[i + 1]));
      }
      gaps.sort((a, b) => a - b);
      const medianGap = gaps[Math.floor(gaps.length / 2)] || maxD * 0.16;
      const maxTubeDist = Math.min(maxD * 0.22, Math.max(0.012, medianGap * 0.85));

      // Capture vertices starting slightly before the knuckles so angled/curled fingers (like pinky) retain their full tube
      const candidateVerts = projected.filter(
        (p) => p.d >= fingerStartD * 0.82 && !thumbVertSet.has(p)
      );
      const buckets: HandVertProj[][] = nonThumbFingers.map(() => []);
      for (const p of candidateVerts) {
        let bestI = 0;
        let bestDist = Infinity;
        let secondDist = Infinity;
        for (let i = 0; i < nonThumbPolys.length; i++) {
          const dd = distPointToPolyline(p.w, nonThumbPolys[i]);
          if (dd < bestDist) {
            secondDist = bestDist;
            bestDist = dd;
            bestI = i;
          } else if (dd < secondDist) {
            secondDist = dd;
          }
        }
        if (bestDist <= maxTubeDist && bestDist < secondDist * 0.99) {
          buckets[bestI].push(p);
        }
      }

      const maxShiftCap = maxD * 0.25;
      for (let i = 0; i < nonThumbFingers.length; i++) {
        const ok = fitChainByLocalCrossSection(nonThumbFingers[i], buckets[i], maxShiftCap);
        if (!ok) {
          fitChainAlongVerts(nonThumbFingers[i], buckets[i], fourCenters[i]);
        }
      }
    } else {
      // Collapsed/overlapping Mixamo nubs: cluster thumb-free distal vertices in (u, n) and stretch along lobes
      let medianSpacing = maxD * 0.16;
      if (fourCenters.length >= 2) {
        const gaps: number[] = [];
        for (let i = 0; i < fourCenters.length - 1; i++) {
          gaps.push(Math.max(0.002, fourCenters[i].x - fourCenters[i + 1].x));
        }
        gaps.sort((a, b) => a - b);
        medianSpacing = gaps[Math.floor(gaps.length / 2)] || medianSpacing;
      }
      const bucketMaxRadius = Math.max(0.004, medianSpacing * 0.56);

      const buckets: HandVertProj[][] = nonThumbFingers.map(() => []);
      for (const p of distalVerts) {
        let bestI = 0;
        let bestDist = Infinity;
        for (let i = 0; i < fourCenters.length; i++) {
          const du = p.u - fourCenters[i].x;
          const dn = (p.n - fourCenters[i].y) * 0.65;
          const dd = du * du + dn * dn;
          if (dd < bestDist) {
            bestDist = dd;
            bestI = i;
          }
        }
        if (nonThumbFingers.length >= 2) {
          const lateralDist = Math.abs(p.u - fourCenters[bestI].x);
          if (lateralDist > bucketMaxRadius) continue;
          if (bestI > 0) {
            const upperMid = 0.5 * (fourCenters[bestI - 1].x + fourCenters[bestI].x);
            if (p.u > upperMid) continue;
          }
          if (bestI < fourCenters.length - 1) {
            const lowerMid = 0.5 * (fourCenters[bestI].x + fourCenters[bestI + 1].x);
            if (p.u < lowerMid) continue;
          }
        }
        buckets[bestI].push(p);
      }
      for (let i = 0; i < nonThumbFingers.length; i++) {
        fitChainAlongVerts(nonThumbFingers[i], buckets[i], fourCenters[i]);
      }
    }
  }

  // Fit thumb using the exact same 3D tangent-perpendicular tube centering
  if (hasThumb) {
    const ch = handRig.chains.thumb;
    const origPositions = ch.bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
    const origTipP = ch.tipBone
      ? ch.tipBone.getWorldPosition(new THREE.Vector3())
      : origPositions[origPositions.length - 1].clone();
    const thumbK = origPositions[0];
    const thumbAxis = origTipP.clone().sub(thumbK);
    if (thumbAxis.lengthSq() < 1e-8) thumbAxis.copy(uAxis);
    thumbAxis.normalize();

    const uThreshold =
      fourCenters.length > 0
        ? fourCenters[0].x + maxD * 0.04
        : thumbK.clone().sub(wristPos).dot(uAxis) * 0.65;

    const thumbVerts =
      preThumbVerts.length >= 6
        ? preThumbVerts
        : projected.filter(
            (p) => p.d >= maxD * 0.14 && p.d <= maxD * 0.82 && p.u >= uThreshold - maxD * 0.08
          );

    if (thumbVerts.length >= 6) {
      const ok = fitChainByLocalCrossSection('thumb', thumbVerts, maxD * 0.25);
      if (!ok) {
        const projTs = thumbVerts
          .map((p) => ({
            p,
            t: p.w.clone().sub(thumbK).dot(thumbAxis),
          }))
          .sort((a, b) => a.t - b.t);
        const tMin = projTs[Math.floor(projTs.length * 0.06)].t;
        const tMax = projTs[Math.floor(projTs.length * 0.94)].t;
        const tSpan = Math.max(0.015, tMax - tMin);
        const maxShift = maxD * 0.35;
        for (let i = 0; i < ch.bones.length; i++) {
          const targetT = tMin + (i / Math.max(1, ch.bones.length)) * tSpan;
          const band = Math.max(tSpan * 0.22, 0.006);
          const slice = projTs.filter((x) => Math.abs(x.t - targetT) <= band).map((x) => x.p);
          const origin = thumbK.clone().addScaledVector(thumbAxis, targetT);
          const center = computeCrossSectionCenter(slice, origin, thumbAxis);
          if (center) {
            const shift = center.clone().sub(origPositions[i]);
            if (shift.length() > maxShift) {
              shift.setLength(maxShift);
              center.copy(origPositions[i]).add(shift);
            }
            setBoneWorldPosition(ch.bones[i], center);
            boneOffsets[ch.bones[i].name] = readHandBoneOffsetFromCurrent(modelRoot, ch.bones[i]);
          }
        }
        if (ch.tipBone) {
          const slice = projTs
            .filter((x) => Math.abs(x.t - tMax) <= Math.max(tSpan * 0.22, 0.006))
            .map((x) => x.p);
          const origin = thumbK.clone().addScaledVector(thumbAxis, tMax);
          const center = computeCrossSectionCenter(slice, origin, thumbAxis);
          if (center) {
            const shift = center.clone().sub(origTipP);
            if (shift.length() > maxShift) {
              shift.setLength(maxShift);
              center.copy(origTipP).add(shift);
            }
            setBoneWorldPosition(ch.tipBone, center);
            boneOffsets[ch.tipBone.name] = readHandBoneOffsetFromCurrent(modelRoot, ch.tipBone);
          }
        }
        alignedFingers.push('thumb');
      }
    }
  }

  // Preserve the opposite hand's bone offsets if provided so aligning one hand doesn't disturb the other
  if (otherSideCal?.boneOffsets) {
    for (const [bName, off] of Object.entries(otherSideCal.boneOffsets)) {
      const orig = snap.bones.get(bName);
      if (!orig || !off) continue;
      if (off.posDelta) {
        orig.node.position.set(
          orig.position.x + off.posDelta[0],
          orig.position.y + off.posDelta[1],
          orig.position.z + off.posDelta[2]
        );
      }
      if (off.quatDelta) {
        const qD = new THREE.Quaternion(
          off.quatDelta[0],
          off.quatDelta[1],
          off.quatDelta[2],
          off.quatDelta[3]
        );
        if (qD.lengthSq() > 1e-8) {
          qD.normalize();
          orig.node.quaternion.copy(orig.quaternion).multiply(qD);
        }
      }
    }
  }

  // Recompute exact boneInverses so mesh vertices stay 100% frozen during alignment
  recomputeBoneInversesFromOriginalBind(modelRoot, snap);

  const sharpness = existingCal?.weightSharpness ?? 1.0;
  const palmBlend = existingCal?.palmBlendRadius ?? 1.0;
  const rw = reweightHandSideInternal(
    modelRoot,
    snap,
    handRig,
    sharpness,
    palmBlend,
    excludedFingers
  );

  const nextCalibration: HandSideRigCalibration = {
    boneOffsets,
    reweightFingers: true,
    weightSharpness: sharpness,
    palmBlendRadius: palmBlend,
    ...(excludedFingers.length > 0 ? { excludedFingers } : {}),
    updatedAt: new Date().toISOString(),
  };

  const exclSuffix =
    excludedFingers.length > 0
      ? ` (ignored ${excludedFingers.join(', ')})`
      : '';

  return {
    side,
    calibration: nextCalibration,
    alignedFingers,
    reweightedVertices: rw.reweightedVertices,
    message: `Aligned ${alignedFingers.length}/${activeFingers.length} ${side} fingers & re-skinned ${rw.reweightedVertices.toLocaleString()} vertices${exclSuffix}.`,
  };
}

/**
 * Mirrors hand bone alignment offsets from sourceSide to targetSide using X-mirrored character-space deltas.
 */
export function mirrorHandBoneCalibration(
  modelRoot: THREE.Object3D,
  boneMap: Partial<Record<RigBoneRole, string>>,
  sourceSide: HandSideKey,
  sourceCal: HandSideRigCalibration | undefined
): HandSideRigCalibration | null {
  if (!sourceCal) return null;
  const targetSide: HandSideKey = sourceSide === 'left' ? 'right' : 'left';
  const srcRig = detectHandRig(modelRoot, boneMap, sourceSide);
  const dstRig = detectHandRig(modelRoot, boneMap, targetSide);
  if (!srcRig || !dstRig) return null;

  const snap = ensureOriginalHandBindSnapshot(modelRoot);
  updateHierarchyWorld(modelRoot);
  const rootInv = new THREE.Matrix4().copy(modelRoot.matrixWorld).invert();
  const rootMat = modelRoot.matrixWorld.clone();

  const mirroredOffsets: Record<string, HandBoneTransformOverride> = {};

  for (const fk of FINGER_BONE_KEYS) {
    const srcChain = srcRig.chains[fk];
    const dstChain = dstRig.chains[fk];
    const pairs: [THREE.Object3D, THREE.Object3D][] = [];
    for (let i = 0; i < Math.min(srcChain.bones.length, dstChain.bones.length); i++) {
      pairs.push([srcChain.bones[i], dstChain.bones[i]]);
    }
    if (srcChain.tipBone && dstChain.tipBone) {
      pairs.push([srcChain.tipBone, dstChain.tipBone]);
    }
    for (const [sBone, dBone] of pairs) {
      const sOff = sourceCal.boneOffsets?.[sBone.name];
      if (!sOff?.posDelta) continue;
      const origS = snap.bones.get(sBone.name);
      const origD = snap.bones.get(dBone.name);
      if (!origS || !origD) continue;

      // Convert source local delta into character space, mirror X, convert into target parent local space
      const pMatS = sBone.parent ? sBone.parent.matrixWorld : new THREE.Matrix4();
      const sWorldShift = new THREE.Vector3(...sOff.posDelta)
        .transformDirection(pMatS)
        .multiplyScalar(new THREE.Vector3().setFromMatrixScale(pMatS).x || 1);
      const charShift = sWorldShift.clone().transformDirection(rootInv);
      charShift.x = -charShift.x;
      const dWorldShift = charShift.clone().transformDirection(rootMat);
      const pMatD = dBone.parent ? dBone.parent.matrixWorld : new THREE.Matrix4();
      const pMatDInv = pMatD.clone().invert();
      const dLocalShift = dWorldShift.clone().transformDirection(pMatDInv);

      const scaleFactor =
        (new THREE.Vector3(...sOff.posDelta).length()) /
        Math.max(1e-6, dLocalShift.length());
      dLocalShift.multiplyScalar(scaleFactor);

      mirroredOffsets[dBone.name] = {
        posDelta: [
          Number(dLocalShift.x.toFixed(6)),
          Number(dLocalShift.y.toFixed(6)),
          Number(dLocalShift.z.toFixed(6)),
        ],
      };
    }
  }

  return {
    boneOffsets: mirroredOffsets,
    reweightFingers: sourceCal.reweightFingers ?? true,
    weightSharpness: sourceCal.weightSharpness ?? 1.0,
    palmBlendRadius: sourceCal.palmBlendRadius ?? 1.0,
    ...(sourceCal.excludedFingers && sourceCal.excludedFingers.length > 0
      ? { excludedFingers: [...new Set(sourceCal.excludedFingers)] }
      : {}),
    updatedAt: new Date().toISOString(),
  };
}
