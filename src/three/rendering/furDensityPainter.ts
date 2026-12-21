import * as THREE from 'three';
import type { CharacterFurDensityStamp } from '../../types/maker';

export type FurGroomBrushMode =
  | 'add'
  | 'remove'
  | 'comb'
  | 'lengthen'
  | 'trim'
  | 'color';

export interface FurDensityBrushSettings {
  mode: FurGroomBrushMode;
  radius: number;
  strength: number;
  mirrorX: boolean;
  /** Hex tint used when mode === 'color' (markings / hair lock streaks) */
  color?: string;
}

export interface FurGroomEvalResult {
  densityDelta: number;
  densityMultiplier: number;
  lengthDelta: number;
  lengthMultiplier: number;
  combDirX: number;
  combDirY: number;
  combDirZ: number;
  combWeight: number;
  colorR: number;
  colorG: number;
  colorB: number;
  colorWeight: number;
}

const _groomHexCache = new Map<string, [number, number, number]>();
const _groomTmpColor = new THREE.Color();

function hexToLinearRgb(hex: string | undefined): [number, number, number] {
  const key = (hex || '#F3C454').toLowerCase();
  const cached = _groomHexCache.get(key);
  if (cached) return cached;
  _groomTmpColor.set(key);
  const rgb: [number, number, number] = [_groomTmpColor.r, _groomTmpColor.g, _groomTmpColor.b];
  if (_groomHexCache.size > 128) _groomHexCache.clear();
  _groomHexCache.set(key, rgb);
  return rgb;
}

/**
 * Evaluates painted Fur Density Map delta and final multiplier at a rest-space position.
 * Only accumulates density strokes (legacy strokes with undefined kind or kind === 'density').
 */
export function evaluateFurDensityMultiplierAt(
  x: number,
  y: number,
  z: number,
  strokes: readonly CharacterFurDensityStamp[] | undefined
): { netDelta: number; multiplier: number } {
  if (!strokes || strokes.length === 0) {
    return { netDelta: 0, multiplier: 1 };
  }
  let netDelta = 0;

  for (let si = 0; si < strokes.length; si++) {
    const stroke = strokes[si];
    if (stroke.kind && stroke.kind !== 'density') continue;
    const pts = stroke.points;
    if (!pts || pts.length === 0) continue;
    const r = Math.max(0.015, stroke.radius);
    const rSq = r * r;
    const mirror = stroke.mirrorX !== false;
    let bestFalloff = 0;

    for (let pi = 0; pi < pts.length; pi++) {
      const p = pts[pi];
      const dy = y - p[1];
      const dz = z - p[2];
      const dyzSq = dy * dy + dz * dz;
      if (dyzSq >= rSq) continue;

      const dx = x - p[0];
      const dSq = dx * dx + dyzSq;
      if (dSq < rSq) {
        const t = 1 - dSq / rSq;
        const falloff = t * t;
        if (falloff > bestFalloff) bestFalloff = falloff;
      }

      if (mirror) {
        const dxM = x + p[0];
        const dSqM = dxM * dxM + dyzSq;
        if (dSqM < rSq) {
          const tM = 1 - dSqM / rSq;
          const falloffM = tM * tM;
          if (falloffM > bestFalloff) bestFalloff = falloffM;
        }
      }
    }

    if (bestFalloff > 0) {
      netDelta += stroke.delta * bestFalloff;
    }
  }

  const multiplier =
    netDelta >= 0
      ? 1.0 + Math.min(3.5, netDelta * 1.9)
      : Math.max(0.0, 1.0 + netDelta);

  return { netDelta, multiplier };
}

/**
 * Evaluates all painted 3D Fur & Hair Grooming channels at a rest-space position:
 * - Density (+ add / - thin)
 * - Length (+ puff/lengthen / - trim)
 * - Comb flow direction (tangent-space vector field, mirrored cleanly across X=0)
 * - Color markings / streaks (layered paint strokes in order)
 */
export function evaluateFurGroomAt(
  x: number,
  y: number,
  z: number,
  strokes: readonly CharacterFurDensityStamp[] | undefined,
  out?: FurGroomEvalResult
): FurGroomEvalResult {
  const res: FurGroomEvalResult = out ?? {
    densityDelta: 0,
    densityMultiplier: 1,
    lengthDelta: 0,
    lengthMultiplier: 1,
    combDirX: 0,
    combDirY: 0,
    combDirZ: 0,
    combWeight: 0,
    colorR: 1,
    colorG: 1,
    colorB: 1,
    colorWeight: 0,
  };

  res.densityDelta = 0;
  res.densityMultiplier = 1;
  res.lengthDelta = 0;
  res.lengthMultiplier = 1;
  res.combDirX = 0;
  res.combDirY = 0;
  res.combDirZ = 0;
  res.combWeight = 0;
  res.colorR = 1;
  res.colorG = 1;
  res.colorB = 1;
  res.colorWeight = 0;

  if (!strokes || strokes.length === 0) return res;

  let densityDelta = 0;
  let lengthDelta = 0;
  let combX = 0;
  let combY = 0;
  let combZ = 0;
  let combTotalW = 0;
  let colR = 0;
  let colG = 0;
  let colB = 0;
  let colW = 0;

  for (let si = 0; si < strokes.length; si++) {
    const stroke = strokes[si];
    const pts = stroke.points;
    if (!pts || pts.length === 0) continue;
    const kind = stroke.kind ?? 'density';
    const r = Math.max(0.015, stroke.radius);
    const rSq = r * r;
    const mirror = stroke.mirrorX !== false;

    let bestFalloff = 0;
    let bestDirX = 0;
    let bestDirY = 0;
    let bestDirZ = 0;
    const dirs = kind === 'comb' ? stroke.dirs : undefined;

    for (let pi = 0; pi < pts.length; pi++) {
      const p = pts[pi];
      const dy = y - p[1];
      const dz = z - p[2];
      const dyzSq = dy * dy + dz * dz;
      if (dyzSq >= rSq) continue;

      const dx = x - p[0];
      const dSq = dx * dx + dyzSq;
      if (dSq < rSq) {
        const t = 1 - dSq / rSq;
        const falloff = t * t;
        if (falloff > bestFalloff) {
          bestFalloff = falloff;
          if (dirs && dirs[pi]) {
            bestDirX = dirs[pi][0];
            bestDirY = dirs[pi][1];
            bestDirZ = dirs[pi][2];
          }
        }
      }

      if (mirror) {
        const dxM = x + p[0];
        const dSqM = dxM * dxM + dyzSq;
        if (dSqM < rSq) {
          const tM = 1 - dSqM / rSq;
          const falloffM = tM * tM;
          if (falloffM > bestFalloff) {
            bestFalloff = falloffM;
            if (dirs && dirs[pi]) {
              bestDirX = -dirs[pi][0];
              bestDirY = dirs[pi][1];
              bestDirZ = dirs[pi][2];
            }
          }
        }
      }
    }

    if (bestFalloff <= 0) continue;

    if (kind === 'density') {
      densityDelta += stroke.delta * bestFalloff;
    } else if (kind === 'length') {
      lengthDelta += stroke.delta * bestFalloff;
    } else if (kind === 'comb') {
      const w = Math.max(0.05, Math.abs(stroke.delta)) * bestFalloff;
      // Later strokes dominate earlier comb strokes so re-combing feels crisp
      const carry = Math.max(0, 1 - w * 0.85);
      combX = combX * carry + bestDirX * w;
      combY = combY * carry + bestDirY * w;
      combZ = combZ * carry + bestDirZ * w;
      combTotalW = Math.min(1, combTotalW * carry + w);
    } else if (kind === 'color') {
      const [sr, sg, sb] = hexToLinearRgb(stroke.color);
      const alpha = Math.min(0.98, Math.max(0.05, Math.abs(stroke.delta)) * bestFalloff);
      if (colW <= 0.001) {
        colR = sr;
        colG = sg;
        colB = sb;
        colW = alpha;
      } else {
        colR = colR * (1 - alpha) + sr * alpha;
        colG = colG * (1 - alpha) + sg * alpha;
        colB = colB * (1 - alpha) + sb * alpha;
        colW = Math.min(1, colW + alpha * (1 - colW));
      }
    }
  }

  res.densityDelta = densityDelta;
  res.densityMultiplier =
    densityDelta >= 0
      ? 1.0 + Math.min(3.5, densityDelta * 1.9)
      : Math.max(0.0, 1.0 + densityDelta);

  res.lengthDelta = lengthDelta;
  res.lengthMultiplier =
    lengthDelta >= 0
      ? 1.0 + Math.min(1.85, lengthDelta * 1.35)
      : Math.max(0.16, 1.0 + lengthDelta * 0.82);

  const combLen = Math.hypot(combX, combY, combZ);
  if (combLen > 1e-4 && combTotalW > 0.01) {
    res.combDirX = combX / combLen;
    res.combDirY = combY / combLen;
    res.combDirZ = combZ / combLen;
    res.combWeight = Math.min(1, combTotalW);
  }

  if (colW > 0.01) {
    res.colorR = colR;
    res.colorG = colG;
    res.colorB = colB;
    res.colorWeight = Math.min(1, colW);
  }

  return res;
}

/**
 * Evaluates painted color marking tint specifically for sculpted head hair locks & fur tips.
 */
export function evaluateFurColorMarkingAt(
  x: number,
  y: number,
  z: number,
  strokes: readonly CharacterFurDensityStamp[] | undefined
): { r: number; g: number; b: number; weight: number } | null {
  if (!strokes || strokes.length === 0) return null;
  let hasColor = false;
  for (let i = 0; i < strokes.length; i++) {
    if (strokes[i].kind === 'color') {
      hasColor = true;
      break;
    }
  }
  if (!hasColor) return null;
  const g = evaluateFurGroomAt(x, y, z, strokes);
  if (g.colorWeight <= 0.01) return null;
  return { r: g.colorR, g: g.colorG, b: g.colorB, weight: g.colorWeight };
}

/**
 * Applies a live non-destructive Grooming Heatmap / Markings preview on skin/ear meshes
 * so users immediately see painted density, length, comb flow, and color markings at 60fps.
 */
export function applyFurDensityHeatmapPreview(
  meshes: THREE.Mesh[],
  strokes: readonly CharacterFurDensityStamp[],
  activeStroke?: CharacterFurDensityStamp | null,
  activeMode?: FurGroomBrushMode
): void {
  const combined =
    activeStroke && activeStroke.points.length > 0 ? [...strokes, activeStroke] : strokes;
  const addTint = new THREE.Color('#10B981');
  const thinTint = new THREE.Color('#F59E0B');
  const bareTint = new THREE.Color('#EF4444');
  const longTint = new THREE.Color('#8B5CF6');
  const trimTint = new THREE.Color('#FB7185');
  const combTint = new THREE.Color('#38BDF8');
  const tmpCol = new THREE.Color();
  const paintCol = new THREE.Color();
  const worldPos = new THREE.Vector3();
  const evalOut: FurGroomEvalResult = {
    densityDelta: 0,
    densityMultiplier: 1,
    lengthDelta: 0,
    lengthMultiplier: 1,
    combDirX: 0,
    combDirY: 0,
    combDirZ: 0,
    combWeight: 0,
    colorR: 1,
    colorG: 1,
    colorB: 1,
    colorWeight: 0,
  };

  const previewChannel =
    activeMode === 'comb'
      ? 'comb'
      : activeMode === 'lengthen' || activeMode === 'trim'
        ? 'length'
        : activeMode === 'color'
          ? 'color'
          : 'density';

  for (const mesh of meshes) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
    const col = geo.attributes.color as THREE.BufferAttribute | undefined;
    if (!pos || !col) continue;

    if (!mesh.userData.__furDensityOrigColors) {
      mesh.userData.__furDensityOrigColors = new Float32Array(col.array as Float32Array);
    }
    const orig = mesh.userData.__furDensityOrigColors as Float32Array;
    const useWorldMatrix = !(mesh as THREE.SkinnedMesh).isSkinnedMesh;
    if (useWorldMatrix) mesh.updateWorldMatrix(true, false);

    for (let i = 0; i < pos.count; i++) {
      const r0 = orig[i * 3];
      const g0 = orig[i * 3 + 1];
      const b0 = orig[i * 3 + 2];
      tmpCol.setRGB(r0, g0, b0);

      worldPos.fromBufferAttribute(pos, i);
      if (useWorldMatrix) {
        worldPos.applyMatrix4(mesh.matrixWorld);
      }

      evaluateFurGroomAt(worldPos.x, worldPos.y, worldPos.z, combined, evalOut);

      if (previewChannel === 'color') {
        if (evalOut.colorWeight > 0.01) {
          paintCol.setRGB(evalOut.colorR, evalOut.colorG, evalOut.colorB);
          tmpCol.lerp(paintCol, evalOut.colorWeight);
        }
      } else if (previewChannel === 'length') {
        if (evalOut.lengthDelta > 0.02) {
          tmpCol.lerp(longTint, Math.min(0.84, evalOut.lengthDelta * 0.68));
        } else if (evalOut.lengthDelta < -0.02) {
          tmpCol.lerp(trimTint, Math.min(0.86, Math.abs(evalOut.lengthDelta) * 0.78));
        } else {
          tmpCol.multiplyScalar(0.88);
        }
      } else if (previewChannel === 'comb') {
        if (evalOut.combWeight > 0.02) {
          tmpCol.lerp(combTint, Math.min(0.75, evalOut.combWeight * 0.65));
        } else {
          tmpCol.multiplyScalar(0.9);
        }
      } else {
        if (evalOut.densityDelta > 0.02) {
          const t = Math.min(0.86, evalOut.densityDelta * 0.62);
          tmpCol.lerp(addTint, t);
        } else if (evalOut.densityDelta < -0.02) {
          const mag = Math.min(1.0, Math.abs(evalOut.densityDelta));
          const target = mag > 0.6 ? bareTint : thinTint;
          tmpCol.lerp(target, Math.min(0.88, mag * 0.78));
        } else {
          tmpCol.multiplyScalar(0.86);
        }
      }

      col.setXYZ(i, tmpCol.r, tmpCol.g, tmpCol.b);
    }
    col.needsUpdate = true;
  }
}

export function clearFurDensityHeatmapPreview(meshes: THREE.Mesh[]): boolean {
  let restoredAny = false;
  for (const mesh of meshes) {
    const orig = mesh.userData.__furDensityOrigColors as Float32Array | undefined;
    const col = mesh.geometry?.attributes?.color as THREE.BufferAttribute | undefined;
    if (orig && col && orig.length === col.array.length) {
      (col.array as Float32Array).set(orig);
      col.needsUpdate = true;
      delete mesh.userData.__furDensityOrigColors;
      restoredAny = true;
    }
  }
  return restoredAny;
}

interface DualDensityCursor {
  primaryGroup: THREE.Group;
  primarySphere: THREE.Mesh;
  primaryRing: THREE.Mesh;
  mirrorGroup: THREE.Group;
  mirrorSphere: THREE.Mesh;
  mirrorRing: THREE.Mesh;
}

function createCursorPair(): DualDensityCursor {
  const makeOne = (opacitySphere: number, opacityRing: number) => {
    const group = new THREE.Group();
    group.visible = false;
    group.renderOrder = 955;
    group.userData.noVertexPaint = true;

    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshBasicMaterial({
        color: '#10B981',
        transparent: true,
        opacity: opacitySphere,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    sphere.userData.noVertexPaint = true;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.0, 32),
      new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        transparent: true,
        opacity: opacityRing,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    ring.userData.noVertexPaint = true;

    group.add(sphere, ring);
    return { group, sphere, ring };
  };

  const p = makeOne(0.18, 0.85);
  const m = makeOne(0.11, 0.52);
  return {
    primaryGroup: p.group,
    primarySphere: p.sphere,
    primaryRing: p.ring,
    mirrorGroup: m.group,
    mirrorSphere: m.sphere,
    mirrorRing: m.ring,
  };
}

function getCursorPalette(brush: FurDensityBrushSettings): { fill: string; ring: string } {
  switch (brush.mode) {
    case 'add':
      return { fill: '#10B981', ring: '#A7F3D0' };
    case 'remove':
      return { fill: '#F59E0B', ring: '#FDE68A' };
    case 'comb':
      return { fill: '#38BDF8', ring: '#BAE6FD' };
    case 'lengthen':
      return { fill: '#8B5CF6', ring: '#DDD6FE' };
    case 'trim':
      return { fill: '#FB7185', ring: '#FECDD3' };
    case 'color':
      return { fill: brush.color || '#F3C454', ring: '#FFFFFF' };
  }
}

export class MakerFurDensityPaintSession {
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private worldHit = new THREE.Vector3();
  private localHit = new THREE.Vector3();
  private worldNormal = new THREE.Vector3();
  private normalMat = new THREE.Matrix3();
  private upVec = new THREE.Vector3(0, 0, 1);
  private strokeDeltaVec = new THREE.Vector3();

  private activeStroke: CharacterFurDensityStamp | null = null;
  private isBrushing = false;
  private lastDabPoint = new THREE.Vector3();
  private cursor: DualDensityCursor;

  constructor(scene: THREE.Scene) {
    this.cursor = createCursorPair();
    scene.add(this.cursor.primaryGroup, this.cursor.mirrorGroup);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.cursor.primaryGroup, this.cursor.mirrorGroup);
    this.cursor.primarySphere.geometry.dispose();
    (this.cursor.primarySphere.material as THREE.Material).dispose();
    this.cursor.primaryRing.geometry.dispose();
    (this.cursor.primaryRing.material as THREE.Material).dispose();
    this.cursor.mirrorSphere.geometry.dispose();
    (this.cursor.mirrorSphere.material as THREE.Material).dispose();
    this.cursor.mirrorRing.geometry.dispose();
    (this.cursor.mirrorRing.material as THREE.Material).dispose();
  }

  hideCursor(): void {
    this.cursor.primaryGroup.visible = false;
    this.cursor.mirrorGroup.visible = false;
  }

  private raycastHit(
    clientX: number,
    clientY: number,
    domEl: HTMLElement,
    camera: THREE.Camera,
    targetMeshes: THREE.Mesh[]
  ): THREE.Intersection<THREE.Object3D> | null {
    if (targetMeshes.length === 0) return null;
    const rect = domEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, camera);
    const hits = this.raycaster.intersectObjects(targetMeshes, false);
    for (let i = 0; i < hits.length; i++) {
      if (hits[i].object.visible) {
        return hits[i];
      }
    }
    return null;
  }

  private positionCursorAtHit(
    hit: THREE.Intersection<THREE.Object3D>,
    paintRoot: THREE.Object3D,
    brush: FurDensityBrushSettings
  ): void {
    const { fill: col, ring: ringCol } = getCursorPalette(brush);
    const radius = Math.max(0.03, brush.radius);

    this.cursor.primaryGroup.scale.setScalar(radius);
    this.cursor.mirrorGroup.scale.setScalar(radius);
    (this.cursor.primarySphere.material as THREE.MeshBasicMaterial).color.set(col);
    (this.cursor.primaryRing.material as THREE.MeshBasicMaterial).color.set(ringCol);
    (this.cursor.mirrorSphere.material as THREE.MeshBasicMaterial).color.set(col);
    (this.cursor.mirrorRing.material as THREE.MeshBasicMaterial).color.set(ringCol);

    this.cursor.primaryGroup.position.copy(hit.point);
    if (hit.face) {
      this.normalMat.getNormalMatrix(hit.object.matrixWorld);
      this.worldNormal.copy(hit.face.normal).applyMatrix3(this.normalMat).normalize();
      this.cursor.primaryRing.quaternion.setFromUnitVectors(this.upVec, this.worldNormal);
    }
    this.cursor.primaryGroup.visible = true;

    if (brush.mirrorX) {
      paintRoot.updateMatrixWorld(true);
      this.localHit.copy(hit.point);
      paintRoot.worldToLocal(this.localHit);
      if (Math.abs(this.localHit.x) > 0.015) {
        this.localHit.x = -this.localHit.x;
        paintRoot.localToWorld(this.localHit);
        this.cursor.mirrorGroup.position.copy(this.localHit);
        const mirroredNorm = this.worldNormal.clone();
        mirroredNorm.x = -mirroredNorm.x;
        this.cursor.mirrorRing.quaternion.setFromUnitVectors(this.upVec, mirroredNorm);
        this.cursor.mirrorGroup.visible = true;
      } else {
        this.cursor.mirrorGroup.visible = false;
      }
    } else {
      this.cursor.mirrorGroup.visible = false;
    }
  }

  handlePointerDown(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    paintRoot: THREE.Object3D;
    targetMeshes: THREE.Mesh[];
    existingStrokes: readonly CharacterFurDensityStamp[];
    brush: FurDensityBrushSettings;
    showPreview: boolean;
  }): boolean {
    if (params.event.button !== 0) return false;
    const hit = this.raycastHit(
      params.event.clientX,
      params.event.clientY,
      params.domEl,
      params.camera,
      params.targetMeshes
    );
    if (!hit) {
      this.hideCursor();
      return false;
    }

    this.positionCursorAtHit(hit, params.paintRoot, params.brush);
    params.paintRoot.updateMatrixWorld(true);
    this.worldHit.copy(hit.point);
    this.localHit.copy(this.worldHit);
    params.paintRoot.worldToLocal(this.localHit);

    const pt: [number, number, number] = [
      Number(this.localHit.x.toFixed(4)),
      Number(this.localHit.y.toFixed(4)),
      Number(this.localHit.z.toFixed(4)),
    ];

    const mode = params.brush.mode;
    const kind =
      mode === 'comb'
        ? 'comb'
        : mode === 'lengthen' || mode === 'trim'
          ? 'length'
          : mode === 'color'
            ? 'color'
            : 'density';

    const signedDelta =
      mode === 'add'
        ? Math.max(0.15, params.brush.strength * 1.15)
        : mode === 'remove'
          ? -Math.max(0.15, params.brush.strength * 1.05)
          : mode === 'lengthen'
            ? Math.max(0.15, params.brush.strength * 0.95)
            : mode === 'trim'
              ? -Math.max(0.15, params.brush.strength * 0.92)
              : Math.max(0.2, params.brush.strength);

    this.activeStroke = {
      id: `fg_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
      kind,
      points: [pt],
      ...(kind === 'comb' ? { dirs: [[0, -1, 0]] } : {}),
      ...(kind === 'color' ? { color: params.brush.color || '#F3C454' } : {}),
      radius: params.brush.radius,
      delta: Number(signedDelta.toFixed(3)),
      mirrorX: params.brush.mirrorX,
    };

    if (params.showPreview || kind === 'color') {
      applyFurDensityHeatmapPreview(
        params.targetMeshes,
        params.existingStrokes,
        this.activeStroke,
        mode
      );
    }

    this.lastDabPoint.copy(this.localHit);
    this.isBrushing = true;
    try {
      params.domEl.setPointerCapture(params.event.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    return true;
  }

  handlePointerMove(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    paintRoot: THREE.Object3D;
    targetMeshes: THREE.Mesh[];
    existingStrokes: readonly CharacterFurDensityStamp[];
    brush: FurDensityBrushSettings;
    showPreview: boolean;
  }): void {
    const hit = this.raycastHit(
      params.event.clientX,
      params.event.clientY,
      params.domEl,
      params.camera,
      params.targetMeshes
    );
    if (!hit) {
      if (!this.isBrushing) this.hideCursor();
      return;
    }

    this.positionCursorAtHit(hit, params.paintRoot, params.brush);
    if (!this.isBrushing || !this.activeStroke) return;

    params.paintRoot.updateMatrixWorld(true);
    this.worldHit.copy(hit.point);
    this.localHit.copy(this.worldHit);
    params.paintRoot.worldToLocal(this.localHit);

    const minSpacing = Math.max(0.012, params.brush.radius * 0.22);
    if (this.localHit.distanceTo(this.lastDabPoint) < minSpacing) return;

    this.strokeDeltaVec.subVectors(this.localHit, this.lastDabPoint);
    const segLen = this.strokeDeltaVec.length();
    if (segLen > 1e-4) {
      this.strokeDeltaVec.divideScalar(segLen);
    } else {
      this.strokeDeltaVec.set(0, -1, 0);
    }

    this.lastDabPoint.copy(this.localHit);
    this.activeStroke.points.push([
      Number(this.localHit.x.toFixed(4)),
      Number(this.localHit.y.toFixed(4)),
      Number(this.localHit.z.toFixed(4)),
    ]);

    if (this.activeStroke.kind === 'comb') {
      const dVec: [number, number, number] = [
        Number(this.strokeDeltaVec.x.toFixed(4)),
        Number(this.strokeDeltaVec.y.toFixed(4)),
        Number(this.strokeDeltaVec.z.toFixed(4)),
      ];
      if (!this.activeStroke.dirs) {
        this.activeStroke.dirs = [dVec];
      }
      // Update first point's placeholder direction once user starts dragging
      if (this.activeStroke.points.length === 2 && this.activeStroke.dirs.length === 1) {
        this.activeStroke.dirs[0] = dVec;
      }
      this.activeStroke.dirs.push(dVec);
    }

    if (params.showPreview || this.activeStroke.kind === 'color') {
      applyFurDensityHeatmapPreview(
        params.targetMeshes,
        params.existingStrokes,
        this.activeStroke,
        params.brush.mode
      );
    }
  }

  updateHoverCursor(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    paintRoot: THREE.Object3D;
    targetMeshes: THREE.Mesh[];
    brush: FurDensityBrushSettings;
  }): void {
    const hit = this.raycastHit(
      params.event.clientX,
      params.event.clientY,
      params.domEl,
      params.camera,
      params.targetMeshes
    );
    if (!hit) {
      this.hideCursor();
      return;
    }
    this.positionCursorAtHit(hit, params.paintRoot, params.brush);
  }

  finishStroke(domEl?: HTMLElement, pointerId?: number): CharacterFurDensityStamp | null {
    if (domEl && pointerId !== undefined) {
      try {
        if (domEl.hasPointerCapture(pointerId)) {
          domEl.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (!this.isBrushing || !this.activeStroke) {
      this.isBrushing = false;
      this.activeStroke = null;
      return null;
    }
    // Discard 1-point comb clicks that had no drag direction
    const validStroke =
      this.activeStroke.kind === 'comb'
        ? this.activeStroke.points.length >= 2
        : this.activeStroke.points.length > 0;
    const completed = validStroke ? this.activeStroke : null;
    this.isBrushing = false;
    this.activeStroke = null;
    return completed;
  }

  get brushing(): boolean {
    return this.isBrushing;
  }
}
