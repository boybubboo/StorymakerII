import * as THREE from 'three';
import { recomputeSmoothSculptNormals, type SculptMeshEntry } from './sculptEngine';

export type VertexSelectTool = 'marquee' | 'lasso';

export interface SelectionShape2D {
  kind: VertexSelectTool;
  /** For marquee: [minX, minY, maxX, maxY] in CSS canvas px */
  rect?: { x0: number; y0: number; x1: number; y1: number };
  /** For lasso: closed polygon vertices in CSS canvas px */
  polygon?: { x: number; y: number }[];
}

export type CoreSelectionMap = Map<string, Set<number>>;
export type SoftWeightMap = Map<string, Float32Array>;

const _tmpV = new THREE.Vector3();
const _tmpCore = new THREE.Vector3();

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function pointInPolygon2D(
  px: number,
  py: number,
  poly: { x: number; y: number }[]
): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Projects all vertices of visible sculptable meshes into 2D screen space and tests them
 * against a Marquee rectangle or Lasso polygon.
 */
export function selectVerticesInScreenShape(
  entries: SculptMeshEntry[],
  camera: THREE.Camera,
  width: number,
  height: number,
  shape: SelectionShape2D,
  mode: 'replace' | 'add' | 'subtract',
  existing: CoreSelectionMap
): CoreSelectionMap {
  const next: CoreSelectionMap = new Map();
  if (mode !== 'replace') {
    for (const [k, s] of existing.entries()) {
      next.set(k, new Set(s));
    }
  }

  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  if (shape.kind === 'marquee' && shape.rect) {
    minX = Math.min(shape.rect.x0, shape.rect.x1);
    maxX = Math.max(shape.rect.x0, shape.rect.x1);
    minY = Math.min(shape.rect.y0, shape.rect.y1);
    maxY = Math.max(shape.rect.y0, shape.rect.y1);
  } else if (shape.kind === 'lasso' && shape.polygon && shape.polygon.length >= 3) {
    minX = Infinity;
    minY = Infinity;
    maxX = -Infinity;
    maxY = -Infinity;
    for (const pt of shape.polygon) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  } else {
    return next;
  }

  camera.updateMatrixWorld();

  for (const entry of entries) {
    if (!entry.mesh.visible) continue;
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const vCount = pos.count;
    const hitSet = next.get(entry.key) ?? new Set<number>();
    entry.mesh.updateMatrixWorld();

    for (let i = 0; i < vCount; i++) {
      _tmpV.fromBufferAttribute(pos, i);
      _tmpV.applyMatrix4(entry.mesh.matrixWorld);
      _tmpV.project(camera);
      if (_tmpV.z < -1 || _tmpV.z > 1) continue;

      const sx = (_tmpV.x * 0.5 + 0.5) * width;
      const sy = (-_tmpV.y * 0.5 + 0.5) * height;
      if (sx < minX || sx > maxX || sy < minY || sy > maxY) continue;

      const inside =
        shape.kind === 'marquee'
          ? true
          : shape.polygon
          ? pointInPolygon2D(sx, sy, shape.polygon)
          : false;
      if (!inside) continue;

      if (mode === 'subtract') {
        hitSet.delete(i);
      } else {
        hitSet.add(i);
      }
    }

    if (hitSet.size > 0) {
      next.set(entry.key, hitSet);
    } else {
      next.delete(entry.key);
    }
  }

  return next;
}

/**
 * Computes smooth proportional-editing influence weights (0..1) radiating out from
 * core selected vertices by `falloffRadius` in world units.
 */
export function computeSoftSelectionWeights(
  entries: SculptMeshEntry[],
  core: CoreSelectionMap,
  falloffRadius: number
): SoftWeightMap {
  const out: SoftWeightMap = new Map();
  if (core.size === 0) return out;

  // Gather world-space positions of core vertices across selected meshes (capped for speed)
  const coreWorldPts: number[] = [];
  for (const entry of entries) {
    const sel = core.get(entry.key);
    if (!sel || sel.size === 0) continue;
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    entry.mesh.updateMatrixWorld();

    const step = sel.size > 260 ? Math.ceil(sel.size / 260) : 1;
    let idx = 0;
    for (const vi of sel) {
      if (idx % step === 0 && vi < pos.count) {
        _tmpCore.fromBufferAttribute(pos, vi).applyMatrix4(entry.mesh.matrixWorld);
        coreWorldPts.push(_tmpCore.x, _tmpCore.y, _tmpCore.z);
      }
      idx++;
    }
  }

  const hasFalloff = falloffRadius > 0.002 && coreWorldPts.length > 0;
  const r2 = falloffRadius * falloffRadius;

  for (const entry of entries) {
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const vCount = pos.count;
    const weights = new Float32Array(vCount);
    const sel = core.get(entry.key);

    if (sel) {
      for (const vi of sel) {
        if (vi < vCount) weights[vi] = 1;
      }
    }

    if (hasFalloff) {
      entry.mesh.updateMatrixWorld();
      // Precompute core AABB expanded by falloffRadius for fast rejection
      let minX = Infinity;
      let minY = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      let maxZ = -Infinity;
      for (let c = 0; c < coreWorldPts.length; c += 3) {
        const cx = coreWorldPts[c];
        const cy = coreWorldPts[c + 1];
        const cz = coreWorldPts[c + 2];
        if (cx < minX) minX = cx;
        if (cy < minY) minY = cy;
        if (cz < minZ) minZ = cz;
        if (cx > maxX) maxX = cx;
        if (cy > maxY) maxY = cy;
        if (cz > maxZ) maxZ = cz;
      }
      minX -= falloffRadius;
      minY -= falloffRadius;
      minZ -= falloffRadius;
      maxX += falloffRadius;
      maxY += falloffRadius;
      maxZ += falloffRadius;

      for (let i = 0; i < vCount; i++) {
        if (weights[i] >= 0.999) continue;
        _tmpV.fromBufferAttribute(pos, i).applyMatrix4(entry.mesh.matrixWorld);
        if (
          _tmpV.x < minX ||
          _tmpV.x > maxX ||
          _tmpV.y < minY ||
          _tmpV.y > maxY ||
          _tmpV.z < minZ ||
          _tmpV.z > maxZ
        ) {
          continue;
        }
        let bestD2 = r2;
        for (let c = 0; c < coreWorldPts.length; c += 3) {
          const dx = _tmpV.x - coreWorldPts[c];
          const dy = _tmpV.y - coreWorldPts[c + 1];
          const dz = _tmpV.z - coreWorldPts[c + 2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bestD2) bestD2 = d2;
        }
        if (bestD2 < r2) {
          const w = smoothstep01(1 - Math.sqrt(bestD2) / falloffRadius);
          if (w > weights[i]) weights[i] = w;
        }
      }
    }

    let any = false;
    for (let i = 0; i < vCount; i++) {
      if (weights[i] > 0.004) {
        any = true;
        break;
      }
    }
    if (any) out.set(entry.key, weights);
  }

  return out;
}

/**
 * Counts core selected vertices across all meshes.
 */
export function countCoreSelection(core: CoreSelectionMap): number {
  let total = 0;
  for (const s of core.values()) total += s.size;
  return total;
}

/**
 * Returns inverted core selection across visible sculptable meshes.
 */
export function invertCoreSelection(
  entries: SculptMeshEntry[],
  core: CoreSelectionMap
): CoreSelectionMap {
  const next: CoreSelectionMap = new Map();
  for (const entry of entries) {
    if (!entry.mesh.visible) continue;
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    const cur = core.get(entry.key);
    const inv = new Set<number>();
    for (let i = 0; i < pos.count; i++) {
      if (!cur || !cur.has(i)) inv.add(i);
    }
    if (inv.size > 0) next.set(entry.key, inv);
  }
  return next;
}

/**
 * Mirrors selected core vertices symmetrically across the vertical X plane (default x = 0).
 * Matches partner vertices across both the same mesh (e.g. head/torso) AND separate
 * left/right sibling meshes (e.g. ears, boots, arms).
 */
export function mirrorCoreSelectionAcrossX(
  entries: SculptMeshEntry[],
  core: CoreSelectionMap,
  centerX = 0,
  tolerance = 0.07
): CoreSelectionMap {
  const next: CoreSelectionMap = new Map();
  if (core.size === 0) return next;

  // Gather mirrored world targets from existing core selection
  const targetPts: number[] = [];
  for (const entry of entries) {
    const sel = core.get(entry.key);
    if (!sel || sel.size === 0) continue;
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    entry.mesh.updateMatrixWorld();

    const copy = new Set<number>(sel);
    next.set(entry.key, copy);

    for (const vi of sel) {
      if (vi >= pos.count) continue;
      _tmpCore.fromBufferAttribute(pos, vi).applyMatrix4(entry.mesh.matrixWorld);
      const mx = centerX - (_tmpCore.x - centerX);
      targetPts.push(mx, _tmpCore.y, _tmpCore.z);
    }
  }

  if (targetPts.length === 0) return next;

  // Quantized spatial hash of mirrored targets for fast O(N) partner lookup
  const cellSize = Math.max(0.025, tolerance);
  const invCell = 1 / cellSize;
  const grid = new Map<string, number[]>();
  for (let t = 0; t < targetPts.length; t += 3) {
    const gx = Math.floor(targetPts[t] * invCell);
    const gy = Math.floor(targetPts[t + 1] * invCell);
    const gz = Math.floor(targetPts[t + 2] * invCell);
    const key = `${gx},${gy},${gz}`;
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(t);
  }

  const tol2 = tolerance * tolerance;
  for (const entry of entries) {
    if (!entry.mesh.visible) continue;
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    entry.mesh.updateMatrixWorld();
    const outSet = next.get(entry.key) ?? new Set<number>();
    const prevSize = outSet.size;

    for (let i = 0; i < pos.count; i++) {
      if (outSet.has(i)) continue;
      _tmpV.fromBufferAttribute(pos, i).applyMatrix4(entry.mesh.matrixWorld);
      const gx = Math.floor(_tmpV.x * invCell);
      const gy = Math.floor(_tmpV.y * invCell);
      const gz = Math.floor(_tmpV.z * invCell);

      let matched = false;
      for (let ox = -1; ox <= 1 && !matched; ox++) {
        for (let oy = -1; oy <= 1 && !matched; oy++) {
          for (let oz = -1; oz <= 1 && !matched; oz++) {
            const bucket = grid.get(`${gx + ox},${gy + oy},${gz + oz}`);
            if (!bucket) continue;
            for (let b = 0; b < bucket.length; b++) {
              const t = bucket[b];
              const dx = _tmpV.x - targetPts[t];
              const dy = _tmpV.y - targetPts[t + 1];
              const dz = _tmpV.z - targetPts[t + 2];
              if (dx * dx + dy * dy + dz * dz <= tol2) {
                matched = true;
                break;
              }
            }
          }
        }
      }
      if (matched) outSet.add(i);
    }

    if (outSet.size > 0 && (outSet.size !== prevSize || next.has(entry.key))) {
      next.set(entry.key, outSet);
    }
  }

  return next;
}

/**
 * Moves weighted vertices cleanly by `worldDelta` across all meshes with active soft selection.
 * When `mirrorX` is enabled, vertices on the opposite side of X = `centerX` from `anchorWorldX`
 * mirror their horizontal X displacement so cheeks, ears, and brows move symmetrically.
 * Returns array of modified mesh keys.
 */
export function translateWeightedSelection(
  entries: SculptMeshEntry[],
  softWeights: SoftWeightMap,
  worldDelta: THREE.Vector3,
  strength: number,
  mirrorX: boolean,
  anchorWorldX = 0,
  centerX = 0
): string[] {
  if (worldDelta.lengthSq() < 1e-10) return [];
  const modified: string[] = [];
  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();

  for (const entry of entries) {
    const weights = softWeights.get(entry.key);
    if (!weights) continue;
    const pos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    entry.mesh.updateMatrixWorld();

    // Transform world drag delta into mesh-local delta
    p0.set(0, 0, 0).applyMatrix4(entry.mesh.matrixWorld);
    p1.copy(p0).add(worldDelta);
    const localDelta = entry.mesh.worldToLocal(p1).sub(entry.mesh.worldToLocal(p0));

    let touched = false;
    const eff = Math.max(0.25, strength);
    const anchorOffset = anchorWorldX - centerX;
    const anchorSide = Math.abs(anchorOffset) < 0.015 ? 0 : Math.sign(anchorOffset);
    const wPt = new THREE.Vector3();
    for (let i = 0; i < weights.length; i++) {
      const w = weights[i];
      if (w <= 0.002) continue;
      const i3 = i * 3;
      const amt = w * eff;
      if (mirrorX) {
        wPt.set(arr[i3], arr[i3 + 1], arr[i3 + 2]).applyMatrix4(entry.mesh.matrixWorld);
        const relX = wPt.x - centerX;
        if (Math.abs(relX) < 0.012 || anchorSide === 0) {
          arr[i3 + 1] += localDelta.y * amt;
          arr[i3 + 2] += localDelta.z * amt;
        } else {
          const xSign = Math.sign(relX) === anchorSide ? 1 : -1;
          arr[i3] += localDelta.x * amt * xSign;
          arr[i3 + 1] += localDelta.y * amt;
          arr[i3 + 2] += localDelta.z * amt;
        }
      } else {
        arr[i3] += localDelta.x * amt;
        arr[i3 + 1] += localDelta.y * amt;
        arr[i3 + 2] += localDelta.z * amt;
      }
      touched = true;
    }

    if (touched) {
      pos.needsUpdate = true;
      recomputeSmoothSculptNormals(entry.mesh.geometry);
      entry.mesh.geometry.computeBoundingBox();
      entry.mesh.geometry.computeBoundingSphere();
      modified.push(entry.key);
    }
  }

  return modified;
}

/**
 * Updates per-vertex color buffer on the live `THREE.Points` vertex dot visualizer.
 * Core selected = warm gold, soft falloff neighbor = amber->cyan, unselected = soft white-blue.
 */
export function updateVertexPointColors(
  entryKey: string,
  colorAttr: THREE.BufferAttribute,
  core: CoreSelectionMap,
  soft: SoftWeightMap
): void {
  const arr = colorAttr.array as Float32Array;
  const sel = core.get(entryKey);
  const wArr = soft.get(entryKey);
  const count = colorAttr.count;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    if (sel?.has(i)) {
      // Crisp bright gold (#f3c454)
      arr[i3] = 0.96;
      arr[i3 + 1] = 0.78;
      arr[i3 + 2] = 0.3;
    } else if (wArr && wArr[i] > 0.01) {
      const w = wArr[i];
      // Smooth cyan (#38bdf8) -> warm orange (#fb923c) falloff
      arr[i3] = 0.22 + (0.98 - 0.22) * w;
      arr[i3 + 1] = 0.74 + (0.57 - 0.74) * w;
      arr[i3 + 2] = 0.97 + (0.24 - 0.97) * w;
    } else {
      // Subtle calm unselected dot (#b8cdd9)
      arr[i3] = 0.72;
      arr[i3 + 1] = 0.8;
      arr[i3 + 2] = 0.85;
    }
  }
  colorAttr.needsUpdate = true;
}
