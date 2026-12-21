import * as THREE from 'three';
import {
  resampleSpringPolyline,
  resolveAnchorBoneBinding,
  type AnchorBoneBinding,
} from './SpringBoneManager';

export interface VolumeSampleResult {
  point: THREE.Vector3;
  hitMesh: boolean;
  dominantBoneName: string | null;
}

export interface CompletedSpringDraw {
  charId: string;
  jointsLocal: [number, number, number][];
  anchorBinding: AnchorBoneBinding;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _camDir = new THREE.Vector3();
const _worldNormal = new THREE.Vector3();
const _normalMat = new THREE.Matrix3();
const _invMat = new THREE.Matrix4();
const _box = new THREE.Box3();
const _center = new THREE.Vector3();

function extractDominantSkinnedBoneName(hit: THREE.Intersection): string | null {
  const obj = hit.object;
  if (!(obj instanceof THREE.SkinnedMesh) || !obj.skeleton || !hit.face) return null;
  const geom = obj.geometry;
  const skinIndex = geom.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const skinWeight = geom.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  if (!skinIndex || !skinWeight) return null;

  const boneTotals = new Map<number, number>();
  const vertIndices = [hit.face.a, hit.face.b, hit.face.c];
  for (const vi of vertIndices) {
    if (vi < 0 || vi >= skinIndex.count) continue;
    const idxs = [skinIndex.getX(vi), skinIndex.getY(vi), skinIndex.getZ(vi), skinIndex.getW(vi)];
    const wts = [skinWeight.getX(vi), skinWeight.getY(vi), skinWeight.getZ(vi), skinWeight.getW(vi)];
    for (let k = 0; k < 4; k++) {
      if (wts[k] > 1e-4) {
        const bi = Math.round(idxs[k]);
        boneTotals.set(bi, (boneTotals.get(bi) ?? 0) + wts[k]);
      }
    }
  }

  let bestBoneIdx = -1;
  let bestWeight = 0;
  boneTotals.forEach((w, bi) => {
    if (w > bestWeight) {
      bestWeight = w;
      bestBoneIdx = bi;
    }
  });

  if (bestBoneIdx >= 0 && bestBoneIdx < obj.skeleton.bones.length) {
    return obj.skeleton.bones[bestBoneIdx]?.name || null;
  }
  return null;
}

/**
 * Volume-Aware Raycast: casts a ray through `targetMeshes` with DoubleSide intersection
 * to capture entry & exit (backface) hits and returns the 3D midpoint inside the mesh volume.
 * If the ray misses (e.g. extending past the tip), projects onto `fallbackPlane` (camera-facing
 * plane passing through the last valid midpoint).
 */
export function sampleVolumeMidpointOnMesh(
  raycaster: THREE.Raycaster,
  targetMeshes: THREE.Mesh[],
  fallbackPlane: THREE.Plane | null
): VolumeSampleResult | null {
  if (targetMeshes.length > 0) {
    const savedSides: { mat: THREE.Material; side: THREE.Side }[] = [];
    for (const mesh of targetMeshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat && mat.side !== THREE.DoubleSide) {
          savedSides.push({ mat, side: mat.side });
          mat.side = THREE.DoubleSide;
        }
      }
    }

    let hits: THREE.Intersection[] = [];
    try {
      hits = raycaster.intersectObjects(targetMeshes, false);
    } finally {
      for (const entry of savedSides) {
        entry.mat.side = entry.side;
      }
    }

    if (hits.length > 0) {
      const entryHit = hits[0];
      const entryPt = entryHit.point;
      const dominantBoneName = extractDominantSkinnedBoneName(entryHit);
      const rayDir = raycaster.ray.direction;

      // Prefer the first true backface/exit hit closely following the entry hit
      let exitHit: THREE.Intersection | null = null;
      let fallbackDistinctHit: THREE.Intersection | null = null;
      const maxVolumeThickness = 1.25;

      for (let i = 1; i < hits.length; i++) {
        const h = hits[i];
        const deltaDist = h.distance - entryHit.distance;
        if (deltaDist <= 0.0025) continue;
        if (deltaDist > maxVolumeThickness) break;

        if (!fallbackDistinctHit) {
          fallbackDistinctHit = h;
        }

        if (h.face) {
          _normalMat.getNormalMatrix(h.object.matrixWorld);
          _worldNormal.copy(h.face.normal).applyMatrix3(_normalMat).normalize();
          // Backface relative to ray means face normal points roughly along ray direction
          if (_worldNormal.dot(rayDir) > 0.02) {
            exitHit = h;
            break;
          }
        }
      }

      const pairedExit = exitHit ?? fallbackDistinctHit;
      if (pairedExit) {
        return {
          point: new THREE.Vector3().addVectors(entryPt, pairedExit.point).multiplyScalar(0.5),
          hitMesh: true,
          dominantBoneName,
        };
      }

      return {
        point: entryPt.clone(),
        hitMesh: true,
        dominantBoneName,
      };
    }
  }

  if (fallbackPlane) {
    const out = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(fallbackPlane, out)) {
      return {
        point: out,
        hitMesh: false,
        dominantBoneName: null,
      };
    }
  }
  return null;
}

/**
 * Interactive 2D-to-3D volume-aware spline drawer for Spring Bones.
 * Samples entry/exit midpoints along the user's screen stroke, interpolates fast pointer moves,
 * falls back smoothly to a camera-facing plane past mesh silhouettes, and resamples into N+1 joints.
 */
export class SpringBoneDrawer {
  private active: {
    charId: string;
    charGroup: THREE.Object3D;
    meshes: THREE.Mesh[];
    worldPoints: THREE.Vector3[];
    fallbackPlane: THREE.Plane;
    lastClientX: number;
    lastClientY: number;
    rootBoneHint: string | null;
  } | null = null;

  public get isDrawing(): boolean {
    return this.active !== null;
  }

  public get worldPoints(): THREE.Vector3[] {
    return this.active?.worldPoints ?? [];
  }

  /**
   * Begins a root-to-tip volume-aware draw stroke on `charGroup`.
   * Returns true if a valid starting point was captured.
   */
  public beginStroke(
    charId: string,
    charGroup: THREE.Object3D,
    clientX: number,
    clientY: number,
    domRect: DOMRect,
    camera: THREE.Camera
  ): boolean {
    const targetMeshes: THREE.Mesh[] = [];
    charGroup.updateMatrixWorld(true);
    charGroup.traverse((o) => {
      if (
        o instanceof THREE.Mesh &&
        o.visible &&
        !o.userData?.isSpringOverlay &&
        !o.userData?.isHelper
      ) {
        targetMeshes.push(o);
      }
    });

    _ndc.x = ((clientX - domRect.left) / Math.max(1, domRect.width)) * 2 - 1;
    _ndc.y = -((clientY - domRect.top) / Math.max(1, domRect.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, camera);

    camera.getWorldDirection(_camDir);
    _box.setFromObject(charGroup);
    if (!_box.isEmpty()) {
      _box.getCenter(_center);
    } else {
      charGroup.getWorldPosition(_center);
    }
    const initPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(_camDir, _center);
    const first = sampleVolumeMidpointOnMesh(_raycaster, targetMeshes, initPlane);
    if (!first) return false;

    const planeAtPt = new THREE.Plane().setFromNormalAndCoplanarPoint(_camDir, first.point);
    this.active = {
      charId,
      charGroup,
      meshes: targetMeshes,
      worldPoints: [first.point],
      fallbackPlane: planeAtPt,
      lastClientX: clientX,
      lastClientY: clientY,
      rootBoneHint: first.dominantBoneName,
    };
    return true;
  }

  /**
   * Continues sampling along the screen-space stroke, interpolating intermediate rays
   * when the pointer moves quickly so curved tails/ears stay centered inside the volume.
   */
  public updateStroke(
    clientX: number,
    clientY: number,
    domRect: DOMRect,
    camera: THREE.Camera
  ): boolean {
    const st = this.active;
    if (!st) return false;

    const dx = clientX - st.lastClientX;
    const dy = clientY - st.lastClientY;
    const pxDist = Math.hypot(dx, dy);
    if (pxDist < 3) return false;

    const steps = Math.max(1, Math.min(8, Math.ceil(pxDist / 12)));
    let added = false;
    camera.getWorldDirection(_camDir);

    for (let s = 1; s <= steps; s++) {
      const f = s / steps;
      const sx = st.lastClientX + dx * f;
      const sy = st.lastClientY + dy * f;
      _ndc.x = ((sx - domRect.left) / Math.max(1, domRect.width)) * 2 - 1;
      _ndc.y = -((sy - domRect.top) / Math.max(1, domRect.height)) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);

      const sample = sampleVolumeMidpointOnMesh(_raycaster, st.meshes, st.fallbackPlane);
      if (!sample) continue;

      const prev = st.worldPoints[st.worldPoints.length - 1];
      if (!prev || prev.distanceTo(sample.point) >= 0.022) {
        st.worldPoints.push(sample.point);
        if (!st.rootBoneHint && sample.dominantBoneName && st.worldPoints.length <= 3) {
          st.rootBoneHint = sample.dominantBoneName;
        }
        // Keep fallback plane anchored to the last valid volume midpoint
        if (sample.hitMesh) {
          st.fallbackPlane.setFromNormalAndCoplanarPoint(_camDir, sample.point);
        }
        added = true;
      }
    }

    st.lastClientX = clientX;
    st.lastClientY = clientY;
    return added;
  }

  /**
   * Returns live subdivided preview joint positions in world space for the viewport overlay.
   */
  public getPreviewJointsWorld(segments: number): THREE.Vector3[] {
    const st = this.active;
    if (!st || st.worldPoints.length < 2) return st ? [...st.worldPoints] : [];
    const tuples: [number, number, number][] = st.worldPoints.map((p) => [p.x, p.y, p.z]);
    const resampled = resampleSpringPolyline(tuples, segments);
    return resampled.map((j) => new THREE.Vector3(j[0], j[1], j[2]));
  }

  /**
   * Finalizes the stroke, converting into evenly spaced `segments + 1` local-space joints
   * plus the detected anchor bone binding.
   */
  public finishStroke(segments: number): CompletedSpringDraw | null {
    const st = this.active;
    this.active = null;
    if (!st || st.worldPoints.length < 2) return null;

    // Require minimum physical length (~3cm) so accidental clicks don't spawn zero-length chains
    const startPt = st.worldPoints[0];
    const endPt = st.worldPoints[st.worldPoints.length - 1];
    let totalLen = 0;
    for (let i = 1; i < st.worldPoints.length; i++) {
      totalLen += st.worldPoints[i].distanceTo(st.worldPoints[i - 1]);
    }
    if (totalLen < 0.035 && startPt.distanceTo(endPt) < 0.035) {
      return null;
    }

    st.charGroup.updateMatrixWorld(true);
    _invMat.copy(st.charGroup.matrixWorld).invert();
    const localPts: [number, number, number][] = st.worldPoints.map((wp) => {
      const lp = wp.clone().applyMatrix4(_invMat);
      return [lp.x, lp.y, lp.z];
    });

    const resampled = resampleSpringPolyline(localPts, segments);
    if (resampled.length < 2) return null;

    const anchorBinding = resolveAnchorBoneBinding(st.charGroup, startPt, st.rootBoneHint);
    return {
      charId: st.charId,
      jointsLocal: resampled,
      anchorBinding,
    };
  }

  public cancel(): void {
    this.active = null;
  }
}
