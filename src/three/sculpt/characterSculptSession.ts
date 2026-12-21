import * as THREE from 'three';
import {
  applyDeltaToMeshEntry,
  applyNormalMapDataUrlToMesh,
  applySculptBrushStroke,
  bakeDetailNormalMap,
  buildVertexAdjacency,
  captureGrabWeights,
  cloneSculptAssetData,
  collectSculptableMeshes,
  extractSculptMeshDelta,
  subdivideGeometryMidpoint,
  type SculptMeshEntry,
  type SubdividedDetailSession,
} from './sculptEngine';
import {
  computeSoftSelectionWeights,
  countCoreSelection,
  invertCoreSelection,
  mirrorCoreSelectionAcrossX,
  selectVerticesInScreenShape,
  translateWeightedSelection,
  updateVertexPointColors,
  type CoreSelectionMap,
  type SoftWeightMap,
  type VertexSelectTool,
} from './sculptSelection';
import {
  createEmptySculptAssetData,
  type SculptAssetData,
  type SculptBrushId,
  type SculptMeshDelta,
} from '../../types/sculpt';

export type CharacterSculptToolId = SculptBrushId | VertexSelectTool;
export type CharacterSculptShadingMode = 'shaded' | 'shadedWire' | 'wireframe';

export interface CharacterSculptPartInfo {
  key: string;
  label: string;
  tris: number;
  verts: number;
}

interface SculptHoverHit {
  entry: SculptMeshEntry;
  targetMesh: THREE.Mesh;
  worldPoint: THREE.Vector3;
  worldNormal: THREE.Vector3;
  localPoint: THREE.Vector3;
  localNormal: THREE.Vector3;
}

interface VertexPointNode {
  entryKey: string;
  points: THREE.Points;
  colorAttr: THREE.BufferAttribute;
}

function makeRoundPointTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.58, 'rgba(255,255,255,0.92)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/**
 * Self-contained non-destructive 3D Mesh Sculptor session mounted inside Character Maker's
 * Three.js viewport. Supports Silhouette deformation (Grab, Push/Pull, Inflate, Smooth, Pinch,
 * Crease), Marquee/Lasso soft selection, Vertex dots, Wireframe shading, and Fine Detail
 * subdivision + tangent-space Normal Map baking while keeping skeletons & morphs intact.
 */
export class CharacterSculptSession {
  private scene: THREE.Scene;
  private boundRoot: THREE.Object3D | null = null;
  private entries: SculptMeshEntry[] = [];
  private detailSession: SubdividedDetailSession | null = null;

  private coreSelection: CoreSelectionMap = new Map();
  private softWeights: SoftWeightMap = new Map();
  private showVertices = false;
  private shadingMode: CharacterSculptShadingMode = 'shaded';
  private clayPreview = false;
  private clayMaterial: THREE.MeshStandardMaterial | null = null;
  private clayMaterialDouble: THREE.MeshStandardMaterial | null = null;
  private clayNormalClones = new Map<THREE.Mesh, THREE.MeshStandardMaterial>();
  private savedMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();

  private cursorGroup: THREE.Group;
  private cursorRing: THREE.Mesh;
  private mirrorRing: THREE.Mesh;
  private wireOverlayMat: THREE.MeshBasicMaterial | null = null;
  private wireOverlays: THREE.Mesh[] = [];
  private vertexDotTex: THREE.CanvasTexture | null = null;
  private vertexPointMat: THREE.PointsMaterial | null = null;
  private vertexPointNodes: VertexPointNode[] = [];

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  private selectDrag = {
    active: false,
    tool: 'marquee' as VertexSelectTool,
    mode: 'replace' as 'replace' | 'add' | 'subtract',
    startX: 0,
    startY: 0,
    curX: 0,
    curY: 0,
    poly: [] as { x: number; y: number }[],
  };

  private stroke = {
    active: false,
    isSelectionMove: false,
    anchorWorldX: 0,
    entry: null as SculptMeshEntry | null,
    targetMesh: null as THREE.Mesh | null,
    grabPlane: new THREE.Plane(),
    grabWeights: undefined as { index: number; weight: number }[] | undefined,
    lastWorldPoint: new THREE.Vector3(),
    lastLocalPoint: new THREE.Vector3(),
    lastLocalNormal: new THREE.Vector3(),
    lastTime: 0,
    modified: false,
    modifiedKeys: new Set<string>(),
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.cursorRing = new THREE.Mesh(ringGeo, ringMat);
    this.cursorRing.renderOrder = 999;

    this.cursorGroup = new THREE.Group();
    this.cursorGroup.visible = false;
    this.cursorGroup.add(this.cursorRing);

    this.mirrorRing = new THREE.Mesh(ringGeo.clone(), ringMat.clone());
    (this.mirrorRing.material as THREE.MeshBasicMaterial).opacity = 0.45;
    this.mirrorRing.renderOrder = 998;
    this.mirrorRing.visible = false;

    this.scene.add(this.cursorGroup, this.mirrorRing);
  }

  get isDragging(): boolean {
    return this.stroke.active || this.selectDrag.active;
  }

  get hasActiveDetailSession(): boolean {
    return Boolean(this.detailSession);
  }

  get selectionCount(): number {
    return countCoreSelection(this.coreSelection);
  }

  getPartList(): CharacterSculptPartInfo[] {
    return this.entries.map((e) => {
      const idx = e.mesh.geometry.index;
      const posAttr = e.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
      const verts = posAttr?.count ?? 0;
      const tris = idx ? Math.floor(idx.count / 3) : Math.floor(verts / 3);
      return {
        key: e.key,
        label: e.mesh.name || e.key,
        tris,
        verts,
      };
    });
  }

  rebindRoot(
    root: THREE.Object3D | null,
    sculptData: SculptAssetData | null | undefined,
    renderer?: unknown
  ): CharacterSculptPartInfo[] {
    this.restoreOriginalMaterials();
    this.discardDetailSession(true);
    this.clearWireOverlays();
    this.clearVertexPoints();
    this.coreSelection = new Map();
    this.softWeights = new Map();
    this.boundRoot = root;

    if (!root) {
      this.entries = [];
      return [];
    }

    this.entries = collectSculptableMeshes(root, true);
    this.syncSculptData(sculptData, renderer);
    if (this.clayPreview) {
      this.applyClayPreview(true);
    }
    this.applyShadingMode(this.shadingMode);
    this.rebuildVertexPoints();
    return this.getPartList();
  }

  syncSculptData(
    sculptData: SculptAssetData | null | undefined,
    renderer?: unknown
  ): void {
    if (this.entries.length === 0) return;
    const wasClay = this.clayPreview;
    if (wasClay) this.restoreOriginalMaterials();

    const eff =
      sculptData && sculptData.layerVisible
        ? THREE.MathUtils.clamp(sculptData.layerStrength ?? 1, 0, 1)
        : 0;

    for (const entry of this.entries) {
      applyDeltaToMeshEntry(entry, sculptData?.deltas?.[entry.key], eff);
      const nm = sculptData?.layerVisible ? sculptData.normalMaps?.[entry.key] : undefined;
      applyNormalMapDataUrlToMesh(
        entry.mesh,
        nm,
        renderer as THREE.WebGLRenderer | undefined
      );
    }

    if (wasClay) {
      this.applyClayPreview(true);
      this.applyShadingMode(this.shadingMode);
    }
  }

  setShowVertices(visible: boolean): void {
    if (this.showVertices === visible) return;
    this.showVertices = visible;
    this.rebuildVertexPoints();
  }

  setShadingMode(mode: CharacterSculptShadingMode): void {
    this.shadingMode = mode;
    this.applyShadingMode(mode);
  }

  setClayPreview(enabled: boolean): void {
    if (this.clayPreview === enabled && (enabled ? this.savedMaterials.size > 0 : this.savedMaterials.size === 0)) {
      return;
    }
    this.clayPreview = enabled;
    this.applyClayPreview(enabled);
    this.applyShadingMode(this.shadingMode);
  }

  setSoftFalloff(radius: number): number {
    this.softWeights = computeSoftSelectionWeights(
      this.entries,
      this.coreSelection,
      radius
    );
    this.refreshVertexPointColors();
    return countCoreSelection(this.coreSelection);
  }

  mirrorSelection(softFalloff: number): number {
    if (this.coreSelection.size === 0) return 0;
    this.coreSelection = mirrorCoreSelectionAcrossX(this.entries, this.coreSelection);
    return this.setSoftFalloff(softFalloff);
  }

  invertSelection(softFalloff: number): number {
    if (this.entries.length === 0) return 0;
    this.coreSelection = invertCoreSelection(this.entries, this.coreSelection);
    return this.setSoftFalloff(softFalloff);
  }

  clearSelection(): void {
    this.coreSelection = new Map();
    this.softWeights = new Map();
    this.refreshVertexPointColors();
  }

  startDetailSubdiv(
    partKey: string,
    level: 1 | 2
  ): { ok: boolean; triCount: number; vertCount: number; partLabel: string } {
    const entry = this.entries.find((e) => e.key === partKey) ?? this.entries[0];
    if (!entry || !entry.mesh.parent) {
      return { ok: false, triCount: 0, vertCount: 0, partLabel: '' };
    }
    this.discardDetailSession(true);

    const baseGeo = entry.mesh.geometry.clone();
    const basePositions = new Float32Array(
      (baseGeo.attributes.position as THREE.BufferAttribute).array
    );
    const subGeo = subdivideGeometryMidpoint(baseGeo, level, 48000);
    const vCount = (subGeo.attributes.position as THREE.BufferAttribute).count;
    const triCount = Math.floor(vCount / 3);

    const origMat = entry.mesh.material;
    let detailMat: THREE.Material;
    if (origMat instanceof THREE.MeshStandardMaterial) {
      detailMat = origMat.clone();
      (detailMat as THREE.MeshStandardMaterial).normalMap = null;
      (detailMat as THREE.MeshStandardMaterial).roughness = Math.min(0.72, origMat.roughness);
    } else {
      detailMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5d9,
        roughness: 0.65,
        metalness: 0.04,
      });
    }

    const detailMesh = new THREE.Mesh(subGeo, detailMat);
    detailMesh.name = `${entry.mesh.name || 'Part'}_FineDetail`;
    detailMesh.position.copy(entry.mesh.position);
    detailMesh.quaternion.copy(entry.mesh.quaternion);
    detailMesh.scale.copy(entry.mesh.scale);
    detailMesh.castShadow = true;
    detailMesh.receiveShadow = true;

    entry.mesh.parent.add(detailMesh);
    const prevVis = entry.mesh.visible;
    entry.mesh.visible = false;

    this.detailSession = {
      meshKey: entry.key,
      level,
      basePositions,
      baseGeo,
      detailMesh,
      detailRestPositions: new Float32Array(
        (subGeo.attributes.position as THREE.BufferAttribute).array
      ),
      detailAdjacency: buildVertexAdjacency(subGeo),
      originalMeshVisibility: prevVis,
    };

    if (this.clayPreview) {
      this.applyClayPreview(true);
    }
    this.applyShadingMode(this.shadingMode);
    this.rebuildVertexPoints();

    return {
      ok: true,
      triCount,
      vertCount: vCount,
      partLabel: entry.mesh.name || entry.key,
    };
  }

  discardDetailSession(restoreVisibility = true): void {
    const ds = this.detailSession;
    if (!ds) return;
    const orig = this.entries.find((e) => e.key === ds.meshKey)?.mesh;
    if (orig && restoreVisibility) {
      orig.visible = ds.originalMeshVisibility;
    }
    ds.detailMesh.parent?.remove(ds.detailMesh);
    ds.detailMesh.geometry.dispose();
    const mat = ds.detailMesh.material;
    if (mat instanceof THREE.Material) mat.dispose();
    ds.baseGeo.dispose();
    this.detailSession = null;
    this.applyShadingMode(this.shadingMode);
    this.rebuildVertexPoints();
  }

  bakeDetailNormal(
    currentData: SculptAssetData | null | undefined,
    renderer?: unknown
  ): SculptAssetData | null {
    const ds = this.detailSession;
    if (!ds) return null;
    const entry = this.entries.find((e) => e.key === ds.meshKey);
    if (!entry) return null;

    const dataUrl = bakeDetailNormalMap(ds.baseGeo, ds.detailMesh.geometry, 512);
    const nextData = cloneSculptAssetData(currentData) ?? createEmptySculptAssetData('character');
    nextData.targetKind = 'character';
    nextData.layerVisible = true;
    nextData.normalMaps[entry.key] = dataUrl;
    nextData.bakedSubdivLevel = ds.level;
    nextData.updatedAt = new Date().toISOString();

    const wasClay = this.clayPreview;
    if (wasClay) this.restoreOriginalMaterials();
    this.discardDetailSession(true);
    applyNormalMapDataUrlToMesh(
      entry.mesh,
      nextData.layerVisible ? dataUrl : undefined,
      renderer as THREE.WebGLRenderer | undefined
    );
    if (wasClay) {
      this.applyClayPreview(true);
      this.applyShadingMode(this.shadingMode);
    }
    return nextData;
  }

  hideCursor(): void {
    this.cursorGroup.visible = false;
    this.mirrorRing.visible = false;
  }

  updateHoverCursor(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    active: boolean;
    tool: CharacterSculptToolId;
    brushSize: number;
    invertBrush: boolean;
    mirrorX: boolean;
  }): void {
    if (!params.active || this.entries.length === 0) {
      this.hideCursor();
      return;
    }
    if (params.tool === 'marquee' || params.tool === 'lasso') {
      this.hideCursor();
      return;
    }
    this.updatePointerNdc(params.event, params.domEl);
    const hit = this.raycastTarget(params.camera);
    this.updateCursorVisual(hit, params.tool, params.brushSize, params.invertBrush, params.mirrorX);
  }

  handlePointerDown(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    overlayCanvas: HTMLCanvasElement | null;
    camera: THREE.Camera;
    tool: CharacterSculptToolId;
    brushSize: number;
    brushStrength: number;
    invertBrush: boolean;
    mirrorX: boolean;
  }): { captured: boolean; toast?: string } {
    if (params.event.button !== 0 || this.entries.length === 0) {
      return { captured: false };
    }
    const pt = this.updatePointerNdc(params.event, params.domEl);

    if (params.tool === 'marquee' || params.tool === 'lasso') {
      if (this.detailSession) {
        return {
          captured: false,
          toast: 'Bake or discard Fine Detail copy before selecting base vertices',
        };
      }
      params.domEl.setPointerCapture(params.event.pointerId);
      this.selectDrag = {
        active: true,
        tool: params.tool,
        mode: params.event.altKey ? 'subtract' : params.event.shiftKey ? 'add' : 'replace',
        startX: pt.x,
        startY: pt.y,
        curX: pt.x,
        curY: pt.y,
        poly: [{ x: pt.x, y: pt.y }],
      };
      this.drawSelectionOverlay2D(params.overlayCanvas, params.domEl);
      return { captured: true };
    }

    const hit = this.raycastTarget(params.camera);

    // Move soft-selected region cleanly when Grab is active and selection exists
    if (params.tool === 'grab' && !this.detailSession && this.coreSelection.size > 0) {
      if (!hit && this.selectionCount === 0) return { captured: false };
      if (!hit) {
        // Only hijack left drag on empty canvas if clicking near selection/subject? Wait:
        // Requiring a mesh hit keeps empty-space left-drag free for camera rotation!
        return { captured: false };
      }
      params.domEl.setPointerCapture(params.event.pointerId);
      const anchor = hit.worldPoint.clone();
      const camDir = new THREE.Vector3();
      params.camera.getWorldDirection(camDir);
      const s = this.stroke;
      s.active = true;
      s.isSelectionMove = true;
      s.anchorWorldX = anchor.x;
      s.entry = null;
      s.targetMesh = null;
      s.grabPlane.setFromNormalAndCoplanarPoint(camDir.negate(), anchor);
      s.lastWorldPoint.copy(anchor);
      s.modified = false;
      s.modifiedKeys.clear();
      return { captured: true };
    }

    if (!hit) return { captured: false };

    params.domEl.setPointerCapture(params.event.pointerId);
    const s = this.stroke;
    s.active = true;
    s.isSelectionMove = false;
    s.entry = hit.entry;
    s.targetMesh = hit.targetMesh;
    s.lastWorldPoint.copy(hit.worldPoint);
    s.lastLocalPoint.copy(hit.localPoint);
    s.lastLocalNormal.copy(hit.localNormal);
    s.lastTime = 0;
    s.modified = false;
    s.modifiedKeys.clear();

    if (params.tool === 'grab') {
      const camDir = new THREE.Vector3();
      params.camera.getWorldDirection(camDir);
      s.grabPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hit.worldPoint);
      s.grabWeights = captureGrabWeights(
        hit.targetMesh.geometry,
        hit.localPoint,
        params.brushSize,
        params.mirrorX
      );
    } else {
      s.grabWeights = undefined;
      const adj = this.detailSession
        ? this.detailSession.detailAdjacency
        : hit.entry.adjacency;
      const touched = applySculptBrushStroke(hit.targetMesh.geometry, adj, {
        brush: params.tool,
        localPoint: hit.localPoint,
        localNormal: hit.localNormal,
        radius: params.brushSize,
        strength: params.brushStrength,
        invert: params.event.altKey ? !params.invertBrush : params.invertBrush,
        mirrorX: params.mirrorX,
      });
      if (touched > 0) {
        s.modified = true;
        s.modifiedKeys.add(hit.entry.key);
      }
    }

    return { captured: true };
  }

  handlePointerMove(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    overlayCanvas: HTMLCanvasElement | null;
    camera: THREE.Camera;
    tool: CharacterSculptToolId;
    brushSize: number;
    brushStrength: number;
    invertBrush: boolean;
    mirrorX: boolean;
  }): void {
    const pt = this.updatePointerNdc(params.event, params.domEl);
    const sd = this.selectDrag;
    if (sd.active) {
      sd.curX = pt.x;
      sd.curY = pt.y;
      if (sd.tool === 'lasso') {
        const prev = sd.poly[sd.poly.length - 1];
        if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 4) {
          sd.poly.push({ x: pt.x, y: pt.y });
        }
      }
      this.drawSelectionOverlay2D(params.overlayCanvas, params.domEl);
      return;
    }

    const s = this.stroke;
    if (!s.active) return;

    if (s.isSelectionMove) {
      this.raycaster.setFromCamera(this.pointerNdc, params.camera);
      const curWorld = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(s.grabPlane, curWorld)) {
        const worldDelta = curWorld.clone().sub(s.lastWorldPoint);
        if (worldDelta.lengthSq() > 1e-8) {
          const keys = translateWeightedSelection(
            this.entries,
            this.softWeights,
            worldDelta,
            params.brushStrength,
            params.mirrorX,
            s.anchorWorldX
          );
          for (const k of keys) {
            s.modified = true;
            s.modifiedKeys.add(k);
          }
          s.lastWorldPoint.copy(curWorld);
        }
      }
      return;
    }

    if (!s.entry || !s.targetMesh) return;

    if (params.tool === 'grab') {
      this.raycaster.setFromCamera(this.pointerNdc, params.camera);
      const curWorld = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(s.grabPlane, curWorld)) {
        const worldDelta = curWorld.clone().sub(s.lastWorldPoint);
        if (worldDelta.lengthSq() > 1e-7) {
          const p0 = s.targetMesh.worldToLocal(s.lastWorldPoint.clone());
          const p1 = s.targetMesh.worldToLocal(curWorld.clone());
          const localDragDelta = p1.sub(p0);
          const adj = this.detailSession
            ? this.detailSession.detailAdjacency
            : s.entry.adjacency;
          const touched = applySculptBrushStroke(s.targetMesh.geometry, adj, {
            brush: 'grab',
            localPoint: s.lastLocalPoint,
            localNormal: s.lastLocalNormal,
            localDragDelta,
            radius: params.brushSize,
            strength: params.brushStrength,
            mirrorX: params.mirrorX,
            grabWeights: s.grabWeights,
          });
          if (touched > 0) {
            s.modified = true;
            s.modifiedKeys.add(s.entry.key);
          }
          s.lastWorldPoint.copy(curWorld);
        }
      }
      return;
    }

    const now = performance.now();
    if (now - s.lastTime < 16) return;
    s.lastTime = now;

    const hit = this.raycastTarget(params.camera);
    if (hit && hit.targetMesh === s.targetMesh && params.tool !== 'marquee' && params.tool !== 'lasso') {
      const adj = this.detailSession
        ? this.detailSession.detailAdjacency
        : s.entry.adjacency;
      const touched = applySculptBrushStroke(s.targetMesh.geometry, adj, {
        brush: params.tool,
        localPoint: hit.localPoint,
        localNormal: hit.localNormal,
        radius: params.brushSize,
        strength: params.brushStrength,
        invert: params.event.altKey ? !params.invertBrush : params.invertBrush,
        mirrorX: params.mirrorX,
      });
      if (touched > 0) {
        s.modified = true;
        s.modifiedKeys.add(s.entry.key);
      }
      this.updateCursorVisual(
        hit,
        params.tool,
        params.brushSize,
        params.event.altKey ? !params.invertBrush : params.invertBrush,
        params.mirrorX
      );
    }
  }

  finishPointer(params: {
    domEl: HTMLElement;
    pointerId?: number;
    overlayCanvas: HTMLCanvasElement | null;
    camera: THREE.Camera;
    mirrorX: boolean;
    softFalloff: number;
    currentData: SculptAssetData | null | undefined;
  }): { committedData?: SculptAssetData; selectionCount?: number; toast?: string } {
    if (typeof params.pointerId === 'number') {
      try {
        if (params.domEl.hasPointerCapture(params.pointerId)) {
          params.domEl.releasePointerCapture(params.pointerId);
        }
      } catch {
        // ignore
      }
    }

    const sd = this.selectDrag;
    if (sd.active) {
      sd.active = false;
      this.drawSelectionOverlay2D(params.overlayCanvas, params.domEl);
      const rect = params.domEl.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      let nextCore = selectVerticesInScreenShape(
        this.entries,
        params.camera,
        w,
        h,
        sd.tool === 'marquee'
          ? {
              kind: 'marquee',
              rect: { x0: sd.startX, y0: sd.startY, x1: sd.curX, y1: sd.curY },
            }
          : { kind: 'lasso', polygon: sd.poly },
        sd.mode,
        this.coreSelection
      );
      if (params.mirrorX && countCoreSelection(nextCore) > 0) {
        nextCore = mirrorCoreSelectionAcrossX(this.entries, nextCore);
      }
      this.coreSelection = nextCore;
      const total = this.setSoftFalloff(params.softFalloff);
      return {
        selectionCount: total,
        toast:
          total > 0
            ? `Selected ${total.toLocaleString()} vertices${params.mirrorX ? ' (mirrored)' : ''} — switch to Grab to move`
            : 'Vertex selection cleared',
      };
    }

    const s = this.stroke;
    if (!s.active) return {};
    s.active = false;

    let committedData: SculptAssetData | undefined;
    if (s.modified && s.modifiedKeys.size > 0 && !this.detailSession) {
      const nextData =
        cloneSculptAssetData(params.currentData) ?? createEmptySculptAssetData('character');
      nextData.targetKind = 'character';
      const eff = nextData.layerVisible
        ? Math.max(0.05, THREE.MathUtils.clamp(nextData.layerStrength ?? 1, 0, 1))
        : 1;

      for (const key of s.modifiedKeys) {
        const entry = this.entries.find((e) => e.key === key);
        if (!entry) continue;
        const curPos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = curPos.array as Float32Array;
        let nextDelta: SculptMeshDelta | null = null;
        if (Math.abs(eff - 1) < 0.001) {
          nextDelta = extractSculptMeshDelta(entry.restPositions, arr);
        } else {
          const normalized = new Float32Array(entry.restPositions.length);
          for (let i = 0; i < normalized.length; i++) {
            normalized[i] = entry.restPositions[i] + (arr[i] - entry.restPositions[i]) / eff;
          }
          nextDelta = extractSculptMeshDelta(entry.restPositions, normalized);
        }
        if (nextDelta) nextData.deltas[key] = nextDelta;
        else delete nextData.deltas[key];
      }
      nextData.updatedAt = new Date().toISOString();
      committedData = nextData;
    }

    s.entry = null;
    s.targetMesh = null;
    s.grabWeights = undefined;
    s.isSelectionMove = false;
    s.modified = false;
    s.modifiedKeys.clear();

    return { committedData };
  }

  dispose(scene: THREE.Scene): void {
    this.restoreOriginalMaterials();
    this.discardDetailSession(false);
    this.clearWireOverlays();
    this.clearVertexPoints();
    this.clayMaterial?.dispose();
    this.clayMaterial = null;
    this.clayMaterialDouble?.dispose();
    this.clayMaterialDouble = null;
    this.wireOverlayMat?.dispose();
    this.wireOverlayMat = null;
    this.vertexPointMat?.dispose();
    this.vertexPointMat = null;
    this.vertexDotTex?.dispose();
    this.vertexDotTex = null;
    scene.remove(this.cursorGroup, this.mirrorRing);
    this.cursorRing.geometry.dispose();
    (this.cursorRing.material as THREE.Material).dispose();
    this.mirrorRing.geometry.dispose();
    (this.mirrorRing.material as THREE.Material).dispose();
    this.entries = [];
    this.boundRoot = null;
  }

  private updatePointerNdc(ev: PointerEvent, domEl: HTMLElement) {
    const rect = domEl.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    this.pointerNdc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    return { x, y, w, h };
  }

  private raycastTarget(camera: THREE.Camera): SculptHoverHit | null {
    this.raycaster.setFromCamera(this.pointerNdc, camera);
    const ds = this.detailSession;
    const candidates: THREE.Object3D[] = ds
      ? [ds.detailMesh]
      : this.entries.filter((e) => e.mesh.visible).map((e) => e.mesh);
    if (candidates.length === 0) return null;
    const hits = this.raycaster.intersectObjects(candidates, false);
    if (hits.length === 0) return null;
    const h = hits[0];
    const hitMesh = h.object as THREE.Mesh;
    const entry = ds
      ? this.entries.find((e) => e.key === ds.meshKey) ?? null
      : this.entries.find((e) => e.mesh === hitMesh) ?? null;
    if (!entry) return null;
    const worldPoint = h.point.clone();
    const nMat = new THREE.Matrix3().getNormalMatrix(hitMesh.matrixWorld);
    const worldNormal = (h.face?.normal ?? new THREE.Vector3(0, 1, 0))
      .clone()
      .applyMatrix3(nMat)
      .normalize();
    const localPoint = hitMesh.worldToLocal(worldPoint.clone());
    const localNormal = (h.face?.normal ?? new THREE.Vector3(0, 1, 0))
      .clone()
      .normalize();
    return {
      entry,
      targetMesh: hitMesh,
      worldPoint,
      worldNormal,
      localPoint,
      localNormal,
    };
  }

  private updateCursorVisual(
    hit: SculptHoverHit | null,
    tool: CharacterSculptToolId,
    brushSize: number,
    invertBrush: boolean,
    mirrorX: boolean
  ): void {
    const color =
      invertBrush ? 0xfb923c : tool === 'smooth' ? 0x93c5fd : 0x38bdf8;
    (this.cursorRing.material as THREE.MeshBasicMaterial).color.setHex(color);
    (this.mirrorRing.material as THREE.MeshBasicMaterial).color.setHex(color);

    if (!hit || tool === 'marquee' || tool === 'lasso') {
      this.hideCursor();
      return;
    }

    this.cursorGroup.visible = true;
    this.cursorGroup.position.copy(hit.worldPoint).addScaledVector(hit.worldNormal, 0.005);
    this.cursorGroup.lookAt(hit.worldPoint.clone().add(hit.worldNormal));
    this.cursorRing.scale.set(brushSize, brushSize, brushSize);

    if (mirrorX) {
      const mLocalPt = new THREE.Vector3(
        -hit.localPoint.x,
        hit.localPoint.y,
        hit.localPoint.z
      );
      const mLocalN = new THREE.Vector3(
        -hit.localNormal.x,
        hit.localNormal.y,
        hit.localNormal.z
      ).normalize();
      const mWorldPt = hit.targetMesh.localToWorld(mLocalPt);
      const nMat = new THREE.Matrix3().getNormalMatrix(hit.targetMesh.matrixWorld);
      const mWorldN = mLocalN.applyMatrix3(nMat).normalize();
      this.mirrorRing.visible = Math.abs(hit.localPoint.x) > brushSize * 0.15;
      this.mirrorRing.position.copy(mWorldPt).addScaledVector(mWorldN, 0.005);
      this.mirrorRing.lookAt(mWorldPt.clone().add(mWorldN));
      this.mirrorRing.scale.set(brushSize, brushSize, brushSize);
    } else {
      this.mirrorRing.visible = false;
    }
  }

  private drawSelectionOverlay2D(
    overlayCanvas: HTMLCanvasElement | null,
    domEl: HTMLElement
  ): void {
    if (!overlayCanvas) return;
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.floor(domEl.clientWidth * dpr));
    const targetH = Math.max(1, Math.floor(domEl.clientHeight * dpr));
    if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
      overlayCanvas.width = targetW;
      overlayCanvas.height = targetH;
    }
    const ctx = overlayCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
    const sd = this.selectDrag;
    if (!sd.active) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    const isSub = sd.mode === 'subtract';
    ctx.lineWidth = 1.75;
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = isSub ? '#fb923c' : '#f3c454';
    ctx.fillStyle = isSub ? 'rgba(251, 146, 60, 0.14)' : 'rgba(243, 196, 84, 0.14)';

    if (sd.tool === 'marquee') {
      const x = Math.min(sd.startX, sd.curX);
      const y = Math.min(sd.startY, sd.curY);
      const w = Math.abs(sd.curX - sd.startX);
      const h = Math.abs(sd.curY - sd.startY);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    } else if (sd.tool === 'lasso' && sd.poly.length > 1) {
      ctx.beginPath();
      ctx.moveTo(sd.poly[0].x, sd.poly[0].y);
      for (let i = 1; i < sd.poly.length; i++) {
        ctx.lineTo(sd.poly[i].x, sd.poly[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private restoreOriginalMaterials(): void {
    this.savedMaterials.forEach((origMat, mesh) => {
      mesh.material = origMat;
    });
    this.savedMaterials.clear();
    this.clayNormalClones.forEach((mat) => mat.dispose());
    this.clayNormalClones.clear();
  }

  private applyClayPreview(enabled: boolean): void {
    this.restoreOriginalMaterials();
    if (!enabled || !this.boundRoot) return;

    if (!this.clayMaterial) {
      this.clayMaterial = new THREE.MeshStandardMaterial({
        color: 0xd9cfc1,
        roughness: 0.76,
        metalness: 0.04,
      });
    }
    if (!this.clayMaterialDouble) {
      this.clayMaterialDouble = new THREE.MeshStandardMaterial({
        color: 0xd9cfc1,
        roughness: 0.76,
        metalness: 0.04,
        side: THREE.DoubleSide,
      });
    }

    this.boundRoot.traverse((obj) => {
      if (
        !(obj instanceof THREE.Mesh) ||
        obj.userData?.__isWireOverlay ||
        obj.userData?.__isVertexOverlay ||
        obj.userData?.isEditorGuide
      ) {
        return;
      }
      const n = (obj.name || '').toLowerCase();
      if (
        n.includes('shadowplane') ||
        n.includes('contactshadow') ||
        n.includes('helper') ||
        n.includes('collider')
      ) {
        return;
      }

      const orig = obj.material;
      if (!orig) return;
      const firstMat = Array.isArray(orig) ? orig[0] : orig;
      if (
        firstMat &&
        'transparent' in firstMat &&
        (firstMat as THREE.MeshStandardMaterial).transparent &&
        (firstMat as THREE.MeshStandardMaterial).opacity < 0.5
      ) {
        return;
      }

      this.savedMaterials.set(obj, orig);

      const isDouble =
        firstMat instanceof THREE.Material && firstMat.side === THREE.DoubleSide;
      const bakedNormalTex =
        firstMat instanceof THREE.Material
          ? (firstMat.userData?.__sculptNormalTex as THREE.Texture | undefined)
          : undefined;

      if (bakedNormalTex) {
        const clone = (isDouble ? this.clayMaterialDouble! : this.clayMaterial!).clone();
        clone.normalMap = bakedNormalTex;
        clone.normalScale.set(1.15, 1.15);
        this.clayNormalClones.set(obj, clone);
        obj.material = clone;
      } else {
        obj.material = isDouble ? this.clayMaterialDouble! : this.clayMaterial!;
      }
    });
  }

  private clearWireOverlays(): void {
    for (const ov of this.wireOverlays) {
      ov.parent?.remove(ov);
    }
    this.wireOverlays = [];
  }

  private applyShadingMode(mode: CharacterSculptShadingMode): void {
    this.clearWireOverlays();
    if (!this.boundRoot) return;

    const seenMats = new Set<THREE.Material>();
    const updateMat = (mat: THREE.Material) => {
      if (seenMats.has(mat)) return;
      seenMats.add(mat);
      if ('wireframe' in mat && typeof (mat as THREE.MeshStandardMaterial).wireframe === 'boolean') {
        const m = mat as THREE.MeshStandardMaterial;
        if (m.userData.__origWireframe === undefined) {
          m.userData.__origWireframe = m.wireframe;
        }
        if (m.userData.__origPolyOffset === undefined) {
          m.userData.__origPolyOffset = m.polygonOffset;
          m.userData.__origPolyOffsetFactor = m.polygonOffsetFactor;
          m.userData.__origPolyOffsetUnits = m.polygonOffsetUnits;
        }
        m.wireframe = mode === 'wireframe' ? true : Boolean(m.userData.__origWireframe);
        if (mode === 'shadedWire') {
          m.polygonOffset = true;
          m.polygonOffsetFactor = 1;
          m.polygonOffsetUnits = 1;
        } else {
          m.polygonOffset = Boolean(m.userData.__origPolyOffset);
          m.polygonOffsetFactor = Number(m.userData.__origPolyOffsetFactor ?? 0);
          m.polygonOffsetUnits = Number(m.userData.__origPolyOffsetUnits ?? 0);
        }
        m.needsUpdate = true;
      }
    };

    const targets: THREE.Mesh[] = [];
    this.boundRoot.traverse((obj) => {
      if (
        obj instanceof THREE.Mesh &&
        !obj.userData?.__isWireOverlay &&
        !obj.userData?.__isVertexOverlay
      ) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (mat) updateMat(mat);
        }
        if (obj.visible) targets.push(obj);
      }
    });

    if (mode === 'shadedWire') {
      if (!this.wireOverlayMat) {
        this.wireOverlayMat = new THREE.MeshBasicMaterial({
          color: 0xd8eefc,
          wireframe: true,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
          depthTest: true,
        });
      }
      const ovMat = this.wireOverlayMat;
      for (const m of targets) {
        const parent = m.parent;
        if (!parent || !m.geometry?.attributes?.position) continue;
        let ov: THREE.Mesh;
        if (m instanceof THREE.SkinnedMesh) {
          const skinnedOv = new THREE.SkinnedMesh(m.geometry, ovMat);
          skinnedOv.bind(m.skeleton, m.bindMatrix);
          ov = skinnedOv;
        } else {
          ov = new THREE.Mesh(m.geometry, ovMat);
        }
        ov.name = '__SculptWireOverlay';
        ov.userData.__isWireOverlay = true;
        ov.position.copy(m.position);
        ov.quaternion.copy(m.quaternion);
        ov.scale.copy(m.scale);
        ov.castShadow = false;
        ov.receiveShadow = false;
        ov.renderOrder = 10;
        ov.raycast = () => undefined;
        parent.add(ov);
        this.wireOverlays.push(ov);
      }
    }
  }

  private clearVertexPoints(): void {
    for (const node of this.vertexPointNodes) {
      node.points.parent?.remove(node.points);
      node.points.geometry.dispose();
    }
    this.vertexPointNodes = [];
  }

  private refreshVertexPointColors(): void {
    for (const node of this.vertexPointNodes) {
      updateVertexPointColors(
        node.entryKey,
        node.colorAttr,
        this.coreSelection,
        this.softWeights
      );
    }
  }

  private rebuildVertexPoints(): void {
    this.clearVertexPoints();
    if (!this.showVertices || this.entries.length === 0) return;

    if (!this.vertexDotTex) {
      this.vertexDotTex = makeRoundPointTexture();
    }
    if (!this.vertexPointMat) {
      this.vertexPointMat = new THREE.PointsMaterial({
        size: 6,
        sizeAttenuation: false,
        map: this.vertexDotTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        depthTest: true,
        alphaTest: 0.08,
      });
    }

    for (const entry of this.entries) {
      if (!entry.mesh.visible || !entry.mesh.parent) continue;
      const posAttr = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
      if (!posAttr) continue;

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', posAttr);
      const colors = new Float32Array(posAttr.count * 3);
      const colorAttr = new THREE.BufferAttribute(colors, 3);
      pGeo.setAttribute('color', colorAttr);

      const pts = new THREE.Points(pGeo, this.vertexPointMat);
      pts.name = '__SculptVertexDots';
      pts.userData.__isVertexOverlay = true;
      pts.position.copy(entry.mesh.position);
      pts.quaternion.copy(entry.mesh.quaternion);
      pts.scale.copy(entry.mesh.scale);
      pts.renderOrder = 25;
      pts.raycast = () => undefined;
      entry.mesh.parent.add(pts);

      updateVertexPointColors(entry.key, colorAttr, this.coreSelection, this.softWeights);
      this.vertexPointNodes.push({ entryKey: entry.key, points: pts, colorAttr });
    }
  }
}
