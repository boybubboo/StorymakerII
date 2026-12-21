import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type {
  SculptAssetData,
  SculptBrushId,
  SculptExtrudeOp,
  SculptMeshDelta,
} from '../../types/sculpt';

export interface SculptMeshEntry {
  key: string;
  mesh: THREE.Mesh;
  isSkinned: boolean;
  /** Immutable original vertex positions before any sculpt deltas */
  restPositions: Float32Array;
  /** Immutable original normals before any sculpt deltas */
  restNormals: Float32Array;
  /** Adjacency lists for fast Laplacian smoothing (keyed by vertex index) */
  adjacency: number[][];
  /** Current working vertex offset deltas (same length as restPositions) */
  offsets: Float32Array;
}

export interface SculptStrokeParams {
  brush: SculptBrushId;
  /** Hit point in mesh local space */
  localPoint: THREE.Vector3;
  /** Hit surface normal in mesh local space (unit vector) */
  localNormal: THREE.Vector3;
  /** Drag delta in mesh local space (used by `grab`) */
  localDragDelta?: THREE.Vector3;
  /** Brush radius in mesh local units */
  radius: number;
  /** Brush strength (0..1) */
  strength: number;
  /** Invert direction (e.g. carve inward instead of push outward) */
  invert?: boolean;
  /** Mirror stroke across local X = 0 plane */
  mirrorX?: boolean;
  /** Fixed vertex weight map captured on pointer-down for silky `grab` dragging */
  grabWeights?: { index: number; weight: number }[];
}

export interface SubdividedDetailSession {
  meshKey: string;
  level: 1 | 2;
  basePositions: Float32Array;
  baseGeo: THREE.BufferGeometry;
  detailMesh: THREE.Mesh;
  detailRestPositions: Float32Array;
  detailAdjacency: number[][];
  originalMeshVisibility: boolean;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _nTmp = new THREE.Vector3();
const _mirrorPt = new THREE.Vector3();
const _mirrorN = new THREE.Vector3();

function safeMeshKey(mesh: THREE.Mesh, index: number): string {
  const raw = (mesh.name || mesh.parent?.name || 'mesh').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `m${index}_${raw.slice(0, 28)}`;
}

function shouldSkipMeshForSculpt(mesh: THREE.Mesh): boolean {
  if (!mesh.geometry || !mesh.geometry.attributes.position) return true;
  if (mesh.userData?.isEditorGuide || mesh.userData?.excludeFromSculpt) return true;
  const n = (mesh.name || '').toLowerCase();
  if (
    n.includes('helper') ||
    n.includes('guide') ||
    n.includes('collider') ||
    n.includes('shadowplane') ||
    n.includes('contactshadow') ||
    n.includes('pupil') ||
    n.includes('cornea') ||
    n.includes('teeth') ||
    n.includes('tooth') ||
    n.includes('tongue') ||
    n.includes('eyelash')
  ) {
    return true;
  }
  const posCount = mesh.geometry.attributes.position.count;
  return posCount < 12;
}

/**
 * Builds welded spatial vertex adjacency lists so `Smooth` works smoothly even
 * across non-indexed triangles and UV-split seam vertices without cracking UV seams open.
 */
export function buildVertexAdjacency(geo: THREE.BufferGeometry): number[][] {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const vCount = pos.count;
  const sets: Set<number>[] = Array.from({ length: vCount }, () => new Set<number>());

  const index = geo.index;
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(vCount / 3);
  const getIdx = (i: number) => (index ? index.getX(i) : i);

  for (let t = 0; t < triCount; t++) {
    const a = getIdx(t * 3);
    const b = getIdx(t * 3 + 1);
    const c = getIdx(t * 3 + 2);
    if (a < vCount && b < vCount && c < vCount) {
      sets[a].add(b).add(c);
      sets[b].add(a).add(c);
      sets[c].add(a).add(b);
    }
  }

  // Merge neighbor sets across coincident spatial vertices (UV seams & non-indexed GLB meshes)
  const arr = pos.array as Float32Array;
  const result: number[][] = sets.map((s) => Array.from(s));
  if (arr.length >= vCount * 3) {
    const coincident = buildCoincidentGroups(arr);
    coincident.forEach((group) => {
      if (group.length < 2 || group.length > 64) return;
      const groupSet = new Set<number>(group);
      const merged = new Set<number>();
      for (let g = 0; g < group.length; g++) {
        const s = sets[group[g]];
        s.forEach((nb) => {
          if (!groupSet.has(nb)) merged.add(nb);
        });
      }
      const shared = Array.from(merged);
      for (let g = 0; g < group.length; g++) {
        result[group[g]] = shared;
      }
    });
  }

  return result;
}

/**
 * Builds a spatial seam-group lookup so displaced vertices sharing identical rest positions
 * move together as one watertight shell (prevents UV seam tearing during sculpting).
 */
function buildCoincidentGroups(positions: Float32Array): Map<string, number[]> {
  const map = new Map<string, number[]>();
  const q = 10000;
  for (let i = 0; i < positions.length / 3; i++) {
    const kx = Math.round(positions[i * 3] * q);
    const ky = Math.round(positions[i * 3 + 1] * q);
    const kz = Math.round(positions[i * 3 + 2] * q);
    const key = `${kx},${ky},${kz}`;
    const arr = map.get(key);
    if (arr) arr.push(i);
    else map.set(key, [i]);
  }
  return map;
}

/**
 * Builds smoothing weld groups from coincident rest vertices whose normals agree within
 * `minDot`. Preserves intentional hard creases while welding smooth organic surfaces
 * across UV seams and non-indexed GLB triangles so sculpting never looks blocky/faceted.
 */
function buildSmoothWeldGroups(
  positions: Float32Array,
  normals: Float32Array,
  minDot = 0.65
): number[][] {
  const coincident = buildCoincidentGroups(positions);
  const groups: number[][] = [];

  coincident.forEach((bucket) => {
    if (bucket.length < 2 || bucket.length > 128) return;
    const clusters: { indices: number[]; nx: number; ny: number; nz: number }[] = [];

    for (let b = 0; b < bucket.length; b++) {
      const vi = bucket[b];
      const i3 = vi * 3;
      const nx = normals[i3];
      const ny = normals[i3 + 1];
      const nz = normals[i3 + 2];
      const nl = Math.hypot(nx, ny, nz) || 1;
      const ux = nx / nl;
      const uy = ny / nl;
      const uz = nz / nl;

      let matched = false;
      for (let c = 0; c < clusters.length; c++) {
        const cl = clusters[c];
        const clLen = Math.hypot(cl.nx, cl.ny, cl.nz) || 1;
        const dot = (ux * cl.nx + uy * cl.ny + uz * cl.nz) / clLen;
        if (dot >= minDot) {
          cl.indices.push(vi);
          cl.nx += ux;
          cl.ny += uy;
          cl.nz += uz;
          matched = true;
          break;
        }
      }
      if (!matched) {
        clusters.push({ indices: [vi], nx: ux, ny: uy, nz: uz });
      }
    }

    for (let c = 0; c < clusters.length; c++) {
      if (clusters[c].indices.length >= 2) {
        groups.push(clusters[c].indices);
      }
    }
  });

  return groups;
}

/**
 * Recomputes smooth vertex normals and averages them across welded smoothing groups
 * (UV seams and non-indexed triangles) so sculpted GLB characters stay buttery smooth
 * instead of turning flat-shaded/blocky.
 */
export function recomputeSmoothSculptNormals(geo: THREE.BufferGeometry): void {
  geo.computeVertexNormals();

  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (!pos || !norm) return;

  let groups = geo.userData.__sculptSmoothWeldGroups as number[][] | undefined;
  if (!groups) {
    const posArr = pos.array as Float32Array;
    const normArr = norm.array as Float32Array;
    if (posArr.length >= pos.count * 3 && normArr.length >= norm.count * 3) {
      groups = buildSmoothWeldGroups(posArr, normArr, 0.45);
      geo.userData.__sculptSmoothWeldGroups = groups;
    } else {
      return;
    }
  }

  if (groups.length === 0) return;

  const arr = norm.array as Float32Array;
  for (let g = 0; g < groups.length; g++) {
    const grp = groups[g];
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (let k = 0; k < grp.length; k++) {
      const i3 = grp[k] * 3;
      sx += arr[i3];
      sy += arr[i3 + 1];
      sz += arr[i3 + 2];
    }
    const len = Math.hypot(sx, sy, sz);
    if (len > 1e-8) {
      const inv = 1 / len;
      const ux = sx * inv;
      const uy = sy * inv;
      const uz = sz * inv;
      for (let k = 0; k < grp.length; k++) {
        const i3 = grp[k] * 3;
        arr[i3] = ux;
        arr[i3 + 1] = uy;
        arr[i3 + 2] = uz;
      }
    }
  }
  norm.needsUpdate = true;
}

function ensureFloat32Vec3Attribute(
  geo: THREE.BufferGeometry,
  name: 'position' | 'normal'
): THREE.BufferAttribute {
  const attr = geo.attributes[name] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  if (
    attr instanceof THREE.BufferAttribute &&
    attr.array instanceof Float32Array &&
    attr.itemSize === 3
  ) {
    return attr;
  }
  const out = new Float32Array(attr.count * 3);
  for (let i = 0; i < attr.count; i++) {
    out[i * 3] = attr.getX(i);
    out[i * 3 + 1] = attr.getY(i);
    out[i * 3 + 2] = attr.getZ(i);
  }
  const next = new THREE.BufferAttribute(out, 3);
  geo.setAttribute(name, next);
  return next;
}

/**
 * Collects sculptable meshes under a 3D root and clones their geometry ONLY inside
 * Sculpt Studio so edits never mutate shared cached geometries in place.
 */
export function collectSculptableMeshes(
  root: THREE.Object3D,
  cloneGeometries = true
): SculptMeshEntry[] {
  const entries: SculptMeshEntry[] = [];
  let idx = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (shouldSkipMeshForSculpt(obj)) return;
    if (cloneGeometries && !obj.userData.__sculptClonedGeo) {
      const cloned = obj.geometry.clone();
      // Preserve morph target attribute references safely while isolating position/normal buffers
      obj.geometry = cloned;
      obj.userData.__sculptClonedGeo = true;
    }
    const geo = obj.geometry;
    const pos = ensureFloat32Vec3Attribute(geo, 'position');
    if (!geo.attributes.normal) {
      recomputeSmoothSculptNormals(geo);
    }
    const norm = ensureFloat32Vec3Attribute(geo, 'normal');
    const restPositions = new Float32Array(pos.array as ArrayLike<number>);
    const restNormals = new Float32Array(norm.array as ArrayLike<number>);
    if (!geo.userData.__sculptSmoothWeldGroups) {
      geo.userData.__sculptSmoothWeldGroups = buildSmoothWeldGroups(
        restPositions,
        restNormals,
        0.65
      );
    }
    const key = obj.userData.__sculptMeshKey || safeMeshKey(obj, idx);
    obj.userData.__sculptMeshKey = key;
    entries.push({
      key,
      mesh: obj,
      isSkinned: obj instanceof THREE.SkinnedMesh,
      restPositions,
      restNormals,
      adjacency: buildVertexAdjacency(geo),
      offsets: new Float32Array(restPositions.length),
    });
    idx++;
  });
  return entries;
}

function smoothFalloff(dist: number, radius: number): number {
  if (dist >= radius || radius <= 1e-6) return 0;
  const t = 1 - dist / radius;
  return t * t * (3 - 2 * t);
}

/**
 * Captures vertex weights around the hit point at the start of a `Grab` stroke so
 * vertices slide cohesively like clay without lagging or drifting off the brush.
 */
export function captureGrabWeights(
  geo: THREE.BufferGeometry,
  localPoint: THREE.Vector3,
  radius: number,
  mirrorX: boolean
): { index: number; weight: number }[] {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const out: { index: number; weight: number }[] = [];
  const vCount = pos.count;
  const r2 = radius * radius;
  for (let i = 0; i < vCount; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const dx = px - localPoint.x;
    const dy = py - localPoint.y;
    const dz = pz - localPoint.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    let w = d2 < r2 ? smoothFalloff(Math.sqrt(d2), radius) : 0;
    if (mirrorX) {
      const mx = px + localPoint.x;
      const md2 = mx * mx + dy * dy + dz * dz;
      if (md2 < r2) {
        w = Math.max(w, smoothFalloff(Math.sqrt(md2), radius));
      }
    }
    if (w > 0.002) {
      out.push({ index: i, weight: w });
    }
  }
  return out;
}

function applySinglePointBrush(
  geo: THREE.BufferGeometry,
  adjacency: number[][],
  brush: SculptBrushId,
  center: THREE.Vector3,
  normal: THREE.Vector3,
  radius: number,
  strength: number,
  invert: boolean
): number {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const vCount = pos.count;
  const r2 = radius * radius;
  const dir = invert ? -1 : 1;
  let touched = 0;

  // Snapshot only when smoothing so neighbors read consistent positions
  const snap = brush === 'smooth' ? new Float32Array(arr) : null;

  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    const px = snap ? snap[i3] : arr[i3];
    const py = snap ? snap[i3 + 1] : arr[i3 + 1];
    const pz = snap ? snap[i3 + 2] : arr[i3 + 2];
    const dx = px - center.x;
    const dy = py - center.y;
    const dz = pz - center.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r2) continue;
    const dist = Math.sqrt(d2);
    const fall = smoothFalloff(dist, radius);
    if (fall <= 0.0005) continue;

    touched++;
    const step = radius * 0.14 * strength * fall;

    if (brush === 'pushPull') {
      arr[i3] += normal.x * step * dir;
      arr[i3 + 1] += normal.y * step * dir;
      arr[i3 + 2] += normal.z * step * dir;
    } else if (brush === 'inflate') {
      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      arr[i3] += nx * step * dir * 0.9;
      arr[i3 + 1] += ny * step * dir * 0.9;
      arr[i3 + 2] += nz * step * dir * 0.9;
    } else if (brush === 'smooth' && snap) {
      const nbs = adjacency[i];
      if (nbs && nbs.length > 0) {
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (let k = 0; k < nbs.length; k++) {
          const ni3 = nbs[k] * 3;
          sx += snap[ni3];
          sy += snap[ni3 + 1];
          sz += snap[ni3 + 2];
        }
        const invN = 1 / nbs.length;
        const blend = Math.min(0.68, strength * fall * 0.52);
        arr[i3] = px + (sx * invN - px) * blend;
        arr[i3 + 1] = py + (sy * invN - py) * blend;
        arr[i3 + 2] = pz + (sz * invN - pz) * blend;
      }
    } else if (brush === 'pinch') {
      const pull = Math.min(0.45, strength * fall * 0.24) * dir;
      arr[i3] -= dx * pull;
      arr[i3 + 1] -= dy * pull;
      arr[i3 + 2] -= dz * pull;
    } else if (brush === 'crease') {
      // Sharp ridge/groove: pinch toward center + push along normal
      const pinch = Math.min(0.32, strength * fall * 0.16);
      const groove = step * 0.72 * -dir; // Default carves inward crease; invert raises sharp ridge
      const sharpFall = Math.pow(fall, 1.5);
      arr[i3] += -dx * pinch * sharpFall + normal.x * groove * sharpFall;
      arr[i3 + 1] += -dy * pinch * sharpFall + normal.y * groove * sharpFall;
      arr[i3 + 2] += -dz * pinch * sharpFall + normal.z * groove * sharpFall;
    }
  }

  return touched;
}

/**
 * Applies one live sculpt stroke increment to a geometry (non-destructive: vertex count untouched!).
 * Supports Grab, Push/Pull, Inflate, Smooth, Pinch, and Crease with optional X-symmetry.
 */
export function applySculptBrushStroke(
  geo: THREE.BufferGeometry,
  adjacency: number[][],
  params: SculptStrokeParams
): number {
  const {
    brush,
    localPoint,
    localNormal,
    localDragDelta,
    radius,
    strength,
    invert = false,
    mirrorX = true,
    grabWeights,
  } = params;

  if (brush === 'extrude') return 0; // Handled exclusively by applyStaticMeshExtrude on static props

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  let touched = 0;

  if (brush === 'grab') {
    if (!localDragDelta || localDragDelta.lengthSq() < 1e-10) return 0;
    const weights =
      grabWeights ?? captureGrabWeights(geo, localPoint, radius, mirrorX);
    for (let k = 0; k < weights.length; k++) {
      const { index, weight } = weights[k];
      const i3 = index * 3;
      const amt = weight * Math.max(0.2, strength);
      if (mirrorX) {
        const vx = arr[i3];
        // Blend symmetry smoothly across X=0 centerline so vertices on the spine never tear
        const sideSign =
          Math.abs(vx) < radius * 0.08
            ? 0
            : Math.sign(vx) === Math.sign(localPoint.x) || Math.abs(localPoint.x) < 0.005
            ? 1
            : -1;
        if (sideSign === 0) {
          arr[i3] += localDragDelta.x * amt * 0.0; // keep centerline locked during symmetric grab
        } else {
          arr[i3] += localDragDelta.x * amt * sideSign;
        }
      } else {
        arr[i3] += localDragDelta.x * amt;
      }
      arr[i3 + 1] += localDragDelta.y * amt;
      arr[i3 + 2] += localDragDelta.z * amt;
      touched++;
    }
  } else {
    touched += applySinglePointBrush(
      geo,
      adjacency,
      brush,
      localPoint,
      localNormal,
      radius,
      strength,
      invert
    );
    if (mirrorX && Math.abs(localPoint.x) > radius * 0.15) {
      _mirrorPt.set(-localPoint.x, localPoint.y, localPoint.z);
      _mirrorN.set(-localNormal.x, localNormal.y, localNormal.z).normalize();
      touched += applySinglePointBrush(
        geo,
        adjacency,
        brush,
        _mirrorPt,
        _mirrorN,
        radius,
        strength,
        invert
      );
    }
  }

  // Keep coincident UV-seam vertices glued together with smooth welded shading
  if (touched > 0) {
    pos.needsUpdate = true;
    recomputeSmoothSculptNormals(geo);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }

  return touched;
}

/**
 * Computes a sparse, JSON-friendly delta layer comparing current geometry against restPositions.
 */
export function extractSculptMeshDelta(
  restPositions: Float32Array,
  currentPositions: Float32Array
): SculptMeshDelta | null {
  const vCount = Math.floor(restPositions.length / 3);
  if (currentPositions.length !== restPositions.length) return null;

  const indices: number[] = [];
  const offsets: number[] = [];
  const eps = 0.00018;

  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    const dx = currentPositions[i3] - restPositions[i3];
    const dy = currentPositions[i3 + 1] - restPositions[i3 + 1];
    const dz = currentPositions[i3 + 2] - restPositions[i3 + 2];
    if (Math.abs(dx) > eps || Math.abs(dy) > eps || Math.abs(dz) > eps) {
      indices.push(i);
      offsets.push(
        Number(dx.toFixed(4)),
        Number(dy.toFixed(4)),
        Number(dz.toFixed(4))
      );
    }
  }

  if (indices.length === 0) return null;
  return { vertexCount: vCount, indices, offsets };
}

/**
 * Applies a sparse delta layer non-destructively onto a mesh entry scaled by `layerStrength`.
 */
export function applyDeltaToMeshEntry(
  entry: SculptMeshEntry,
  delta: SculptMeshDelta | undefined,
  strength: number
): void {
  const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  arr.set(entry.restPositions);
  entry.offsets.fill(0);

  let hasAppliedDelta = false;
  if (delta && delta.vertexCount === Math.floor(entry.restPositions.length / 3) && strength > 0.0001) {
    for (let k = 0; k < delta.indices.length; k++) {
      const vi = delta.indices[k];
      if (vi < 0 || vi * 3 + 2 >= arr.length) continue;
      const ox = delta.offsets[k * 3] * strength;
      const oy = delta.offsets[k * 3 + 1] * strength;
      const oz = delta.offsets[k * 3 + 2] * strength;
      if (Math.abs(ox) > 1e-6 || Math.abs(oy) > 1e-6 || Math.abs(oz) > 1e-6) {
        hasAppliedDelta = true;
      }
      arr[vi * 3] += ox;
      arr[vi * 3 + 1] += oy;
      arr[vi * 3 + 2] += oz;
      entry.offsets[vi * 3] = ox;
      entry.offsets[vi * 3 + 1] = oy;
      entry.offsets[vi * 3 + 2] = oz;
    }
  }

  pos.needsUpdate = true;
  const normAttr = entry.mesh.geometry.attributes.normal as THREE.BufferAttribute | undefined;
  if (
    !hasAppliedDelta &&
    normAttr &&
    normAttr.array instanceof Float32Array &&
    normAttr.array.length === entry.restNormals.length
  ) {
    // Preserve exact original authored smooth normals when no sculpt deltas are active
    normAttr.array.set(entry.restNormals);
    normAttr.needsUpdate = true;
  } else {
    recomputeSmoothSculptNormals(entry.mesh.geometry);
  }
  entry.mesh.geometry.computeBoundingBox();
  entry.mesh.geometry.computeBoundingSphere();
}

/**
 * Cleanly extrudes triangles inside `radius` around `localPoint` outward along `localNormal`
 * with stitched side-wall skirts (zero holes!).
 * STRICTLY FOR STATIC NON-RIGGED OBJECTS (e.g. hero trees, rocks, props).
 */
export function applyStaticMeshExtrude(
  mesh: THREE.Mesh,
  op: Omit<SculptExtrudeOp, 'id' | 'meshKey'>
): boolean {
  if (mesh instanceof THREE.SkinnedMesh) return false;
  const srcGeo = mesh.geometry;
  if (!srcGeo.attributes.position) return false;

  // Work on a clean non-indexed copy so face extrusion & side-wall stitching never corrupt shared UVs
  const nonIdx = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const srcPos = nonIdx.attributes.position as THREE.BufferAttribute;
  const srcUv = nonIdx.attributes.uv as THREE.BufferAttribute | undefined;
  const srcCol = nonIdx.attributes.color as THREE.BufferAttribute | undefined;
  const triCount = Math.floor(srcPos.count / 3);
  if (triCount === 0) return false;

  const center = new THREE.Vector3(...op.center);
  const extDir = new THREE.Vector3(...op.normal).normalize();
  const r2 = op.radius * op.radius;

  const selected = new Uint8Array(triCount);
  let selectedCount = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const cx = (srcPos.getX(i0) + srcPos.getX(i0 + 1) + srcPos.getX(i0 + 2)) / 3;
    const cy = (srcPos.getY(i0) + srcPos.getY(i0 + 1) + srcPos.getY(i0 + 2)) / 3;
    const cz = (srcPos.getZ(i0) + srcPos.getZ(i0 + 1) + srcPos.getZ(i0 + 2)) / 3;
    const d2 = (cx - center.x) ** 2 + (cy - center.y) ** 2 + (cz - center.z) ** 2;
    let hit = d2 <= r2;
    if (!hit && op.mirrorX) {
      const md2 = (cx + center.x) ** 2 + (cy - center.y) ** 2 + (cz - center.z) ** 2;
      hit = md2 <= r2;
    }
    if (hit) {
      selected[t] = 1;
      selectedCount++;
    }
  }

  if (selectedCount === 0) {
    nonIdx.dispose();
    return false;
  }

  // Track directed edges of selected triangles to detect the boundary loop for side walls
  const qKey = (x: number, y: number, z: number) =>
    `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
  const edgeMap = new Map<
    string,
    {
      count: number;
      ax: number;
      ay: number;
      az: number;
      bx: number;
      by: number;
      bz: number;
      au: number;
      av: number;
      bu: number;
      bv: number;
      ar: number;
      ag: number;
      ab: number;
      br: number;
      bg: number;
      bb: number;
    }
  >();

  const outPos: number[] = [];
  const outUv: number[] = [];
  const outCol: number[] = [];

  const pushVert = (
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    r: number,
    g: number,
    b: number
  ) => {
    outPos.push(x, y, z);
    if (srcUv) outUv.push(u, v);
    if (srcCol) outCol.push(r, g, b);
  };

  const getVert = (idx: number) => ({
    x: srcPos.getX(idx),
    y: srcPos.getY(idx),
    z: srcPos.getZ(idx),
    u: srcUv ? srcUv.getX(idx) : 0,
    v: srcUv ? srcUv.getY(idx) : 0,
    r: srcCol ? srcCol.getX(idx) : 1,
    g: srcCol ? srcCol.getY(idx) : 1,
    b: srcCol ? srcCol.getZ(idx) : 1,
  });

  const shiftForPoint = (vx: number, amt: number, mirrorDir?: boolean) => {
    if (op.mirrorX && mirrorDir && vx * center.x < 0) {
      return { dx: -extDir.x * amt, dy: extDir.y * amt, dz: extDir.z * amt };
    }
    return { dx: extDir.x * amt, dy: extDir.y * amt, dz: extDir.z * amt };
  };

  for (let t = 0; t < triCount; t++) {
    const v0 = getVert(t * 3);
    const v1 = getVert(t * 3 + 1);
    const v2 = getVert(t * 3 + 2);
    if (!selected[t]) {
      pushVert(v0.x, v0.y, v0.z, v0.u, v0.v, v0.r, v0.g, v0.b);
      pushVert(v1.x, v1.y, v1.z, v1.u, v1.v, v1.r, v1.g, v1.b);
      pushVert(v2.x, v2.y, v2.z, v2.u, v2.v, v2.r, v2.g, v2.b);
      continue;
    }

    const triVerts = [v0, v1, v2];
    const shifted = triVerts.map((v) => {
      const sh = shiftForPoint(v.x, op.amount, true);
      return { ...v, x: v.x + sh.dx, y: v.y + sh.dy, z: v.z + sh.dz };
    });

    // Extruded cap triangle
    for (const sv of shifted) {
      pushVert(sv.x, sv.y, sv.z, sv.u, sv.v, sv.r, sv.g, sv.b);
    }

    // Record undirected edges to identify the outer perimeter skirt
    for (let e = 0; e < 3; e++) {
      const a = triVerts[e];
      const b = triVerts[(e + 1) % 3];
      const ka = qKey(a.x, a.y, a.z);
      const kb = qKey(b.x, b.y, b.z);
      const uKey = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const existing = edgeMap.get(uKey);
      if (existing) {
        existing.count++;
      } else {
        edgeMap.set(uKey, {
          count: 1,
          ax: a.x,
          ay: a.y,
          az: a.z,
          bx: b.x,
          by: b.y,
          bz: b.z,
          au: a.u,
          av: a.v,
          bu: b.u,
          bv: b.v,
          ar: a.r,
          ag: a.g,
          ab: a.b,
          br: b.r,
          bg: b.g,
          bb: b.b,
        });
      }
    }
  }

  // Stitch clean closed side walls on every boundary edge
  edgeMap.forEach((ed) => {
    if (ed.count !== 1) return;
    const sha = shiftForPoint(ed.ax, op.amount, true);
    const shb = shiftForPoint(ed.bx, op.amount, true);
    const a2x = ed.ax + sha.dx;
    const a2y = ed.ay + sha.dy;
    const a2z = ed.az + sha.dz;
    const b2x = ed.bx + shb.dx;
    const b2y = ed.by + shb.dy;
    const b2z = ed.bz + shb.dz;

    // Quad split into 2 triangles: (a, b, b2) & (a, b2, a2)
    pushVert(ed.ax, ed.ay, ed.az, ed.au, ed.av, ed.ar, ed.ag, ed.ab);
    pushVert(ed.bx, ed.by, ed.bz, ed.bu, ed.bv, ed.br, ed.bg, ed.bb);
    pushVert(b2x, b2y, b2z, ed.bu, ed.bv, ed.br, ed.bg, ed.bb);

    pushVert(ed.ax, ed.ay, ed.az, ed.au, ed.av, ed.ar, ed.ag, ed.ab);
    pushVert(b2x, b2y, b2z, ed.bu, ed.bv, ed.br, ed.bg, ed.bb);
    pushVert(a2x, a2y, a2z, ed.au, ed.av, ed.ar, ed.ag, ed.ab);
  });

  const nextGeo = new THREE.BufferGeometry();
  nextGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (srcUv && outUv.length === (outPos.length / 3) * 2) {
    nextGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  }
  if (srcCol && outCol.length === outPos.length) {
    nextGeo.setAttribute('color', new THREE.Float32BufferAttribute(outCol, 3));
  }
  recomputeSmoothSculptNormals(nextGeo);
  nextGeo.computeBoundingBox();
  nextGeo.computeBoundingSphere();

  nonIdx.dispose();
  mesh.geometry.dispose();
  mesh.geometry = nextGeo;
  return true;
}

/**
 * Clean 1→4 triangle midpoint subdivision (interpolates position, normal, and uv).
 * Used ONLY for the separate Fine Detail working copy before baking to a Normal Map.
 * Includes a safe vertex budget so browser memory stays responsive.
 */
export function subdivideGeometryMidpoint(
  source: THREE.BufferGeometry,
  levels: 1 | 2,
  maxTriangles = 48000
): THREE.BufferGeometry {
  let cur = source.index ? source.toNonIndexed() : source.clone();
  if (!cur.attributes.normal) cur.computeVertexNormals();

  for (let lv = 0; lv < levels; lv++) {
    const pos = cur.attributes.position as THREE.BufferAttribute;
    const norm = cur.attributes.normal as THREE.BufferAttribute;
    const uv = cur.attributes.uv as THREE.BufferAttribute | undefined;
    const triCount = Math.floor(pos.count / 3);
    if (triCount * 4 > maxTriangles) break;

    const nextPos = new Float32Array(triCount * 4 * 9);
    const nextNorm = new Float32Array(triCount * 4 * 9);
    const nextUv = uv ? new Float32Array(triCount * 4 * 6) : null;

    let wp = 0;
    let wuv = 0;

    const emit = (
      px: number,
      py: number,
      pz: number,
      nx: number,
      ny: number,
      nz: number,
      u: number,
      v: number
    ) => {
      nextPos[wp] = px;
      nextPos[wp + 1] = py;
      nextPos[wp + 2] = pz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nextNorm[wp] = nx / nl;
      nextNorm[wp + 1] = ny / nl;
      nextNorm[wp + 2] = nz / nl;
      wp += 3;
      if (nextUv) {
        nextUv[wuv] = u;
        nextUv[wuv + 1] = v;
        wuv += 2;
      }
    };

    const readV = (i: number) => ({
      px: pos.getX(i),
      py: pos.getY(i),
      pz: pos.getZ(i),
      nx: norm.getX(i),
      ny: norm.getY(i),
      nz: norm.getZ(i),
      u: uv ? uv.getX(i) : 0,
      v: uv ? uv.getY(i) : 0,
    });

    const mid = (
      a: ReturnType<typeof readV>,
      b: ReturnType<typeof readV>
    ) => ({
      px: (a.px + b.px) * 0.5,
      py: (a.py + b.py) * 0.5,
      pz: (a.pz + b.pz) * 0.5,
      nx: (a.nx + b.nx) * 0.5,
      ny: (a.ny + b.ny) * 0.5,
      nz: (a.nz + b.nz) * 0.5,
      u: (a.u + b.u) * 0.5,
      v: (a.v + b.v) * 0.5,
    });

    for (let t = 0; t < triCount; t++) {
      const a = readV(t * 3);
      const b = readV(t * 3 + 1);
      const c = readV(t * 3 + 2);
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);

      const tris = [
        [a, ab, ca],
        [ab, b, bc],
        [ca, bc, c],
        [ab, bc, ca],
      ];
      for (const tri of tris) {
        for (const v of tri) {
          emit(v.px, v.py, v.pz, v.nx, v.ny, v.nz, v.u, v.v);
        }
      }
    }

    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.BufferAttribute(nextPos, 3));
    next.setAttribute('normal', new THREE.BufferAttribute(nextNorm, 3));
    if (nextUv) {
      next.setAttribute('uv', new THREE.BufferAttribute(nextUv, 2));
    }
    next.computeBoundingBox();
    next.computeBoundingSphere();

    cur.dispose();
    cur = next;
  }

  const finalPos = cur.attributes.position as THREE.BufferAttribute | undefined;
  const finalNorm = cur.attributes.normal as THREE.BufferAttribute | undefined;
  if (
    finalPos &&
    finalNorm &&
    finalPos.array instanceof Float32Array &&
    finalNorm.array instanceof Float32Array
  ) {
    cur.userData.__sculptSmoothWeldGroups = buildSmoothWeldGroups(
      finalPos.array,
      finalNorm.array,
      0.65
    );
  }

  return cur;
}

/**
 * Generates clean planar/spherical fallback UVs if a mesh has none so Normal Map baking
 * always succeeds cleanly.
 */
function ensureUvAttribute(geo: THREE.BufferGeometry): void {
  if (geo.attributes.uv) return;
  geo.computeBoundingBox();
  const bb = geo.boundingBox ?? new THREE.Box3();
  const size = new THREE.Vector3();
  bb.getSize(size);
  const center = new THREE.Vector3();
  bb.getCenter(center);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - center.x;
    const y = pos.getY(i) - center.y;
    const z = pos.getZ(i) - center.z;
    const u = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
    const v = (y + size.y * 0.5) / Math.max(0.001, size.y);
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = THREE.MathUtils.clamp(v, 0, 1);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Bakes high-resolution Fine Detail sculpted normals onto a lighter base mesh's UV space
 * as a true tangent-space normal map PNG data URL.
 * Includes UV-gutter dilation so edges never show dark seams.
 */
export function bakeDetailNormalMap(
  baseGeo: THREE.BufferGeometry,
  detailGeo: THREE.BufferGeometry,
  size = 512
): string {
  ensureUvAttribute(baseGeo);
  if (!baseGeo.attributes.normal) baseGeo.computeVertexNormals();
  if (!detailGeo.attributes.normal) detailGeo.computeVertexNormals();

  // Build fast spatial hash of detail surface vertices & normals
  const dPos = detailGeo.attributes.position as THREE.BufferAttribute;
  const dNorm = detailGeo.attributes.normal as THREE.BufferAttribute;
  detailGeo.computeBoundingBox();
  const bb = detailGeo.boundingBox ?? new THREE.Box3();
  const diag = bb.getSize(new THREE.Vector3()).length() || 1;
  const cellSize = Math.max(0.015, diag / 28);
  const invCell = 1 / cellSize;

  const grid = new Map<string, number[]>();
  const dCount = dPos.count;
  const dStep = dCount > 90000 ? 2 : 1; // guard giant meshes gracefully
  for (let i = 0; i < dCount; i += dStep) {
    const cx = Math.floor(dPos.getX(i) * invCell);
    const cy = Math.floor(dPos.getY(i) * invCell);
    const cz = Math.floor(dPos.getZ(i) * invCell);
    const k = `${cx},${cy},${cz}`;
    const arr = grid.get(k);
    if (arr) arr.push(i);
    else grid.set(k, [i]);
  }

  const sampleNearestDetailNormal = (
    px: number,
    py: number,
    pz: number,
    outN: THREE.Vector3,
    fallbackN: THREE.Vector3
  ) => {
    const cx = Math.floor(px * invCell);
    const cy = Math.floor(py * invCell);
    const cz = Math.floor(pz * invCell);
    let bestD2 = Infinity;
    let bestIdx = -1;
    let wx = 0;
    let wy = 0;
    let wz = 0;
    let wSum = 0;
    const rad2 = cellSize * cellSize * 2.25;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!bucket) continue;
          for (let b = 0; b < bucket.length; b++) {
            const vi = bucket[b];
            const ex = dPos.getX(vi) - px;
            const ey = dPos.getY(vi) - py;
            const ez = dPos.getZ(vi) - pz;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestIdx = vi;
            }
            if (d2 < rad2) {
              const w = 1 / (d2 + 0.00008);
              wx += dNorm.getX(vi) * w;
              wy += dNorm.getY(vi) * w;
              wz += dNorm.getZ(vi) * w;
              wSum += w;
            }
          }
        }
      }
    }

    if (wSum > 0) {
      outN.set(wx / wSum, wy / wSum, wz / wSum).normalize();
    } else if (bestIdx >= 0) {
      outN.set(dNorm.getX(bestIdx), dNorm.getY(bestIdx), dNorm.getZ(bestIdx)).normalize();
    } else {
      outN.copy(fallbackN);
    }
  };

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const mask = new Uint8Array(size * size);

  // Fill neutral tangent-space blue (#8080FF) as background
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 128;
    data[i * 4 + 1] = 128;
    data[i * 4 + 2] = 255;
    data[i * 4 + 3] = 255;
  }

  const bPos = baseGeo.attributes.position as THREE.BufferAttribute;
  const bNorm = baseGeo.attributes.normal as THREE.BufferAttribute;
  const bUv = baseGeo.attributes.uv as THREE.BufferAttribute;
  const bIdx = baseGeo.index;
  const triCount = bIdx ? Math.floor(bIdx.count / 3) : Math.floor(bPos.count / 3);
  const gI = (i: number) => (bIdx ? bIdx.getX(i) : i);

  const nA = new THREE.Vector3();
  const nB = new THREE.Vector3();
  const nC = new THREE.Vector3();
  const interpP = new THREE.Vector3();
  const interpN = new THREE.Vector3();
  const detailN = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = gI(t * 3);
    const i1 = gI(t * 3 + 1);
    const i2 = gI(t * 3 + 2);

    _vA.fromBufferAttribute(bPos, i0);
    _vB.fromBufferAttribute(bPos, i1);
    _vC.fromBufferAttribute(bPos, i2);
    nA.fromBufferAttribute(bNorm, i0);
    nB.fromBufferAttribute(bNorm, i1);
    nC.fromBufferAttribute(bNorm, i2);

    const u0 = bUv.getX(i0);
    const v0 = bUv.getY(i0);
    const u1 = bUv.getX(i1);
    const v1 = bUv.getY(i1);
    const u2 = bUv.getX(i2);
    const v2 = bUv.getY(i2);

    // Compute triangle tangent basis from UV derivatives
    _e1.subVectors(_vB, _vA);
    _e2.subVectors(_vC, _vA);
    const du1 = u1 - u0;
    const dv1 = v1 - v0;
    const du2 = u2 - u0;
    const dv2 = v2 - v0;
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-8) {
      tangent.set(1, 0, 0);
      bitangent.set(0, 1, 0);
    } else {
      const invDet = 1 / det;
      tangent
        .set(
          (dv2 * _e1.x - dv1 * _e2.x) * invDet,
          (dv2 * _e1.y - dv1 * _e2.y) * invDet,
          (dv2 * _e1.z - dv1 * _e2.z) * invDet
        )
        .normalize();
      bitangent
        .set(
          (-du2 * _e1.x + du1 * _e2.x) * invDet,
          (-du2 * _e1.y + du1 * _e2.y) * invDet,
          (-du2 * _e1.z + du1 * _e2.z) * invDet
        )
        .normalize();
    }

    const px0 = u0 * (size - 1);
    const py0 = (1 - v0) * (size - 1);
    const px1 = u1 * (size - 1);
    const py1 = (1 - v1) * (size - 1);
    const px2 = u2 * (size - 1);
    const py2 = (1 - v2) * (size - 1);

    const minX = Math.max(0, Math.floor(Math.min(px0, px1, px2)));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(px0, px1, px2)));
    const minY = Math.max(0, Math.floor(Math.min(py0, py1, py2)));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(py0, py1, py2)));

    const denom = (py1 - py2) * (px0 - px2) + (px2 - px1) * (py0 - py2);
    if (Math.abs(denom) < 1e-6) continue;
    const invDenom = 1 / denom;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w0 = ((py1 - py2) * (x - px2) + (px2 - px1) * (y - py2)) * invDenom;
        const w1 = ((py2 - py0) * (x - px2) + (px0 - px2) * (y - py2)) * invDenom;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

        interpP.set(
          _vA.x * w0 + _vB.x * w1 + _vC.x * w2,
          _vA.y * w0 + _vB.y * w1 + _vC.y * w2,
          _vA.z * w0 + _vB.z * w1 + _vC.z * w2
        );
        interpN
          .set(
            nA.x * w0 + nB.x * w1 + nC.x * w2,
            nA.y * w0 + nB.y * w1 + nC.y * w2,
            nA.z * w0 + nB.z * w1 + nC.z * w2
          )
          .normalize();

        // Gram-Schmidt orthonormalize T against interpolated vertex normal
        const tDotN = tangent.dot(interpN);
        _nTmp.copy(tangent).addScaledVector(interpN, -tDotN).normalize();
        const bSign = interpN.clone().cross(_nTmp).dot(bitangent) < 0 ? -1 : 1;
        const orthoB = interpN.clone().cross(_nTmp).multiplyScalar(bSign).normalize();

        sampleNearestDetailNormal(interpP.x, interpP.y, interpP.z, detailN, interpN);

        const tx = detailN.dot(_nTmp);
        const ty = detailN.dot(orthoB);
        const tz = Math.max(0.05, detailN.dot(interpN));
        const tl = Math.hypot(tx, ty, tz) || 1;

        const pidx = y * size + x;
        mask[pidx] = 1;
        data[pidx * 4] = THREE.MathUtils.clamp(Math.round(((tx / tl) * 0.5 + 0.5) * 255), 0, 255);
        data[pidx * 4 + 1] = THREE.MathUtils.clamp(Math.round(((ty / tl) * 0.5 + 0.5) * 255), 0, 255);
        data[pidx * 4 + 2] = THREE.MathUtils.clamp(Math.round(((tz / tl) * 0.5 + 0.5) * 255), 0, 255);
        data[pidx * 4 + 3] = 255;
      }
    }
  }

  // 2-pass UV gutter dilation so seams never bleed neutral blue edges
  for (let pass = 0; pass < 2; pass++) {
    const nextMask = new Uint8Array(mask);
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const pidx = y * size + x;
        if (mask[pidx]) continue;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        const nbs = [pidx - 1, pidx + 1, pidx - size, pidx + size];
        for (const nb of nbs) {
          if (mask[nb]) {
            sr += data[nb * 4];
            sg += data[nb * 4 + 1];
            sb += data[nb * 4 + 2];
            cnt++;
          }
        }
        if (cnt > 0) {
          data[pidx * 4] = Math.round(sr / cnt);
          data[pidx * 4 + 1] = Math.round(sg / cnt);
          data[pidx * 4 + 2] = Math.round(sb / cnt);
          nextMask[pidx] = 1;
        }
      }
    }
    mask.set(nextMask);
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Applies a baked normal map data URL non-destructively onto a mesh material.
 */
export function applyNormalMapDataUrlToMesh(
  mesh: THREE.Mesh,
  dataUrl: string | undefined,
  renderer?: THREE.WebGLRenderer
): void {
  const mat = mesh.material;
  if (!(mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial)) {
    return;
  }
  if (!dataUrl) {
    if (mat.userData.__sculptNormalTex) {
      (mat.userData.__sculptNormalTex as THREE.Texture).dispose();
      delete mat.userData.__sculptNormalTex;
      mat.normalMap = mat.userData.__origNormalMap ?? null;
      mat.needsUpdate = true;
    }
    return;
  }
  if (mat.userData.__origNormalMap === undefined) {
    mat.userData.__origNormalMap = mat.normalMap ?? null;
  }
  const loader = new THREE.TextureLoader();
  loader.load(dataUrl, (tex) => {
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = true;
    const cap = (renderer as { capabilities?: { getMaxAnisotropy?: () => number } } | undefined)?.capabilities;
    if (cap && typeof cap.getMaxAnisotropy === 'function') {
      tex.anisotropy = cap.getMaxAnisotropy();
    }
    if (mat.userData.__sculptNormalTex) {
      (mat.userData.__sculptNormalTex as THREE.Texture).dispose();
    }
    mat.userData.__sculptNormalTex = tex;
    mat.normalMap = tex;
    mat.normalScale.set(1.15, 1.15);
    mat.needsUpdate = true;
  });
}

/**
 * Deep-clones a `SculptAssetData` object safely for undo/redo snapshots and state isolation.
 */
export function cloneSculptAssetData(
  data: SculptAssetData | null | undefined
): SculptAssetData | null {
  if (!data) return null;
  const deltas: Record<string, SculptMeshDelta> = {};
  for (const [k, d] of Object.entries(data.deltas ?? {})) {
    deltas[k] = {
      vertexCount: d.vertexCount,
      indices: d.indices.slice(),
      offsets: d.offsets.slice(),
    };
  }
  return {
    version: 1,
    targetKind: data.targetKind,
    layerVisible: data.layerVisible ?? true,
    layerStrength: data.layerStrength ?? 1,
    deltas,
    normalMaps: { ...(data.normalMaps ?? {}) },
    extrudeOps: data.extrudeOps ? data.extrudeOps.map((o) => ({ ...o })) : undefined,
    bakedSubdivLevel: data.bakedSubdivLevel,
    updatedAt: data.updatedAt,
  };
}

/**
 * Applies a saved `SculptAssetData` non-destructively to any loaded 3D character or prop group
 * (used inside Sculpt Studio, Character Maker, Object Maker, and Story Mode).
 */
export function applySculptDataToObject(
  root: THREE.Object3D,
  sculptData: SculptAssetData | undefined | null,
  renderer?: THREE.WebGLRenderer
): void {
  if (!sculptData) return;
  const entries = collectSculptableMeshes(root, true);
  const strength = sculptData.layerVisible ? THREE.MathUtils.clamp(sculptData.layerStrength, 0, 1) : 0;

  for (const entry of entries) {
    const delta = sculptData.deltas?.[entry.key];
    if (delta) {
      applyDeltaToMeshEntry(entry, delta, strength);
    }
    const nm = sculptData.normalMaps?.[entry.key];
    if (nm && sculptData.layerVisible) {
      applyNormalMapDataUrlToMesh(entry.mesh, nm, renderer);
    }
  }
  if (sculptData.targetKind === 'static' && sculptData.extrudeOps?.length) {
    for (const op of sculptData.extrudeOps) {
      const target = entries.find((e) => e.key === op.meshKey);
      if (target && !target.isSkinned) {
        applyStaticMeshExtrude(target.mesh, op);
      }
    }
  }
}

/**
 * Exports the sculpted 3D object/character as a binary `.glb` download.
 */
export function exportSculptedGroupToGlb(
  group: THREE.Object3D,
  baseName: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          const blob = new Blob([result], { type: 'model/gltf-binary' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${baseName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'sculpted_model'}.glb`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1200);
        }
        resolve();
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

export { buildCoincidentGroups };
