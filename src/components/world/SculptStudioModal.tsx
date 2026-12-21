import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowUpFromLine,
  BoxSelect,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Grid3x3,
  Hand,
  Import,
  Lasso,
  Layers,
  Lock,
  Maximize2,
  Minus,
  Minimize2,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  Unlock,
  Waves,
  X,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type { CustomAssetMeta } from '../../types/maker/assets';
import type { StorySceneItem } from '../../types/story';
import {
  createEmptySculptAssetData,
  hasSculptEdits,
  type SculptAssetData,
  type SculptBrushId,
  type SculptExtrudeOp,
  type SculptMeshDelta,
  type SculptWorkMode,
} from '../../types/sculpt';
import {
  applyDeltaToMeshEntry,
  applyNormalMapDataUrlToMesh,
  applySculptBrushStroke,
  applySculptDataToObject,
  applyStaticMeshExtrude,
  bakeDetailNormalMap,
  buildVertexAdjacency,
  captureGrabWeights,
  collectSculptableMeshes,
  exportSculptedGroupToGlb,
  extractSculptMeshDelta,
  subdivideGeometryMidpoint,
  type SculptMeshEntry,
  type SubdividedDetailSession,
} from '../../three/sculpt/sculptEngine';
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
} from '../../three/sculpt/sculptSelection';
import { SCULPT_TOOL_HELP, type SculptHelpId } from '../../three/sculpt/sculptToolHelp';
import {
  ShowTipsToggleButton,
  ToolHoverHelpCard,
  useShowTipsPreference,
} from '../ui/ToolHoverHelpCard';
import {
  buildSculptStarterBoulder,
  buildSculptStarterHeroTree,
} from '../../three/sculpt/sculptStarters';
import {
  buildCharacterRigAndMesh,
  createDefaultCharacterDoc,
} from '../../three/characterMakerBuilder';
import { buildObjectMakerSceneGroup } from '../../three/rendering/objectMakerBuilder';
import {
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
} from '../../three/rendering/gltfAssetManager';
import { instantiateStudioActor } from '../../three/animation/universalMotionAdapter';
import { buildEntityMesh } from '../../three/proceduralModels';
import { makeStoryPreviewLevelEntity } from '../story/storyHelpers';

interface SculptStudioModalProps {
  store: MakerStore;
  initialAssetId?: string | null;
  onClose: () => void;
}

type ActiveToolId = SculptBrushId | VertexSelectTool;
type LockedViewId = 'front' | 'back' | 'left' | 'right' | 'top';
type ShadingMode = 'shaded' | 'shadedWire' | 'wireframe';

type TargetOption = {
  id: string;
  label: string;
  group: 'Story Scene' | 'Characters' | 'Objects & Props' | 'Built-in Starters';
  kind: 'character' | 'static';
  assetId?: string;
  storyItemId?: string;
  starterKey?: 'hero' | 'tree' | 'boulder';
};

interface UndoSnapshot {
  deltas: Record<string, SculptMeshDelta>;
  normalMaps: Record<string, string>;
  extrudeOps: SculptExtrudeOp[];
  bakedSubdivLevel?: number;
  staticGeos?: Record<string, THREE.BufferGeometry>;
}

interface BrushMeta {
  id: SculptBrushId;
  label: string;
  tip: string;
  staticOnly?: boolean;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}

const BRUSHES: BrushMeta[] = [
  { id: 'grab', label: 'Grab', tip: 'Pull silhouettes like clay (G)', Icon: Hand },
  { id: 'pushPull', label: 'Push / Pull', tip: 'Raise or carve along normal (Alt inverts)', Icon: Plus },
  { id: 'inflate', label: 'Inflate', tip: 'Fatten or slim volume evenly', Icon: Maximize2 },
  { id: 'smooth', label: 'Smooth', tip: 'Relax rough bumps & creases', Icon: Waves },
  { id: 'pinch', label: 'Pinch', tip: 'Sharpen ridges & edges inward', Icon: Minimize2 },
  { id: 'crease', label: 'Crease', tip: 'Cut crisp folds, wrinkles & bark lines', Icon: Minus },
  {
    id: 'extrude',
    label: 'Extrude',
    tip: 'Pull out closed ledges & branches (Static objects only)',
    staticOnly: true,
    Icon: ArrowUpFromLine,
  },
];

const LOCKED_VIEWS: { id: LockedViewId; label: string; dir: [number, number, number] }[] = [
  { id: 'front', label: 'Front', dir: [0, 0, 1] },
  { id: 'back', label: 'Back', dir: [0, 0, -1] },
  { id: 'left', label: 'Left', dir: [-1, 0, 0] },
  { id: 'right', label: 'Right', dir: [1, 0, 0] },
  { id: 'top', label: 'Top', dir: [0, 1, 0.001] },
];

function toolDisplayLabel(tool: ActiveToolId): string {
  switch (tool) {
    case 'grab':
      return 'Grab';
    case 'pushPull':
      return 'Push / Pull';
    case 'inflate':
      return 'Inflate';
    case 'smooth':
      return 'Smooth';
    case 'pinch':
      return 'Pinch';
    case 'crease':
      return 'Crease';
    case 'extrude':
      return 'Extrude';
    case 'marquee':
      return 'Marquee Select';
    case 'lasso':
      return 'Lasso Select';
  }
}

function resolveStoryItemAssetId(
  item: StorySceneItem,
  store: MakerStore
): string | undefined {
  if (item.kind === 'character' && item.actorTarget) {
    if (item.actorTarget.kind === 'customAsset') return item.actorTarget.assetId;
    if (item.actorTarget.kind === 'builtInHero') return store.currentProject?.heroCustomAssetId;
    if ('entityId' in item.actorTarget && item.actorTarget.entityId) {
      return store.currentLevel?.entities.find(
        (e) => e.id === (item.actorTarget as { entityId?: string }).entityId
      )?.customAssetId;
    }
  }
  return item.customAssetId;
}

function cloneDeltas(deltas: Record<string, SculptMeshDelta>): Record<string, SculptMeshDelta> {
  const out: Record<string, SculptMeshDelta> = {};
  for (const [k, d] of Object.entries(deltas)) {
    out[k] = {
      vertexCount: d.vertexCount,
      indices: d.indices.slice(),
      offsets: d.offsets.slice(),
    };
  }
  return out;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(10, 14, 18, 0.48)');
  grad.addColorStop(0.55, 'rgba(10, 14, 18, 0.16)');
  grad.addColorStop(1, 'rgba(10, 14, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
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

function disposeGroupResources(root: THREE.Object3D): void {
  const seenMats = new Set<THREE.Material>();
  const seenTex = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seenMats.has(m)) continue;
        seenMats.add(m);
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && !seenTex.has(std.map)) {
          seenTex.add(std.map);
          std.map.dispose();
        }
        if (std.normalMap && !seenTex.has(std.normalMap)) {
          seenTex.add(std.normalMap);
          std.normalMap.dispose();
        }
        if (std.userData?.__sculptNormalTex) {
          const st = std.userData.__sculptNormalTex as THREE.Texture;
          if (!seenTex.has(st)) {
            seenTex.add(st);
            st.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function disposeUndoSnapshotGeos(snap: UndoSnapshot): void {
  if (!snap.staticGeos) return;
  for (const g of Object.values(snap.staticGeos)) {
    g.dispose();
  }
}

export const SculptStudioModal: React.FC<SculptStudioModalProps> = ({
  store,
  initialAssetId,
  onClose,
}) => {
  const storyItems = useMemo(
    () =>
      (store.currentProject?.storyScene?.items ?? []).filter(
        (it) => it.kind === 'character' || it.kind === 'object'
      ),
    [store.currentProject?.storyScene?.items]
  );

  // Locate the currently selected character in Story Mode
  const activeStoryCharacter = useMemo<StorySceneItem | null>(() => {
    const chars = storyItems.filter((it) => it.kind === 'character');
    if (chars.length === 0) return null;
    const t = store.activeStoryActorTarget;
    if (t) {
      const targetJson = JSON.stringify(t);
      const exact = chars.find((c) => JSON.stringify(c.actorTarget ?? null) === targetJson);
      if (exact) return exact;
    }
    return chars[0];
  }, [storyItems, store.activeStoryActorTarget]);

  // Build dropdown options: Story Scene first, then Characters (recipes + GLBs), Objects, Starters
  const targetOptions = useMemo<TargetOption[]>(() => {
    const opts: TargetOption[] = [];
    for (const it of storyItems) {
      opts.push({
        id: `story:${it.id}`,
        label: it.name,
        group: 'Story Scene',
        kind: it.kind === 'character' ? 'character' : 'static',
        storyItemId: it.id,
        assetId: resolveStoryItemAssetId(it, store),
      });
    }
    for (const a of store.customAssets) {
      if (a.characterRecipe || a.category === 'character') {
        opts.push({
          id: `asset:${a.id}`,
          label: a.name,
          group: 'Characters',
          kind: 'character',
          assetId: a.id,
        });
      }
    }
    for (const a of store.customAssets) {
      if (a.objectRecipe || (a.category === 'prop' && !a.characterRecipe)) {
        opts.push({
          id: `asset:${a.id}`,
          label: a.name,
          group: 'Objects & Props',
          kind: 'static',
          assetId: a.id,
        });
      }
    }
    opts.push(
      {
        id: 'starter:hero',
        label: 'Built-in Hero Character',
        group: 'Built-in Starters',
        kind: 'character',
        starterKey: 'hero',
      },
      {
        id: 'starter:tree',
        label: 'Hero Oak Tree (Static)',
        group: 'Built-in Starters',
        kind: 'static',
        starterKey: 'tree',
      },
      {
        id: 'starter:boulder',
        label: 'Mossy Boulder (Static)',
        group: 'Built-in Starters',
        kind: 'static',
        starterKey: 'boulder',
      }
    );
    return opts;
  }, [storyItems, store.customAssets, store.currentProject?.heroCustomAssetId, store.currentLevel?.entities]);

  const [selectedTargetId, setSelectedTargetId] = useState<string>(() => {
    if (initialAssetId) {
      const match = targetOptions.find((o) => o.group !== 'Story Scene' && o.assetId === initialAssetId);
      if (match) return match.id;
    }
    if (activeStoryCharacter) {
      return `story:${activeStoryCharacter.id}`;
    }
    return targetOptions[0]?.id ?? 'starter:hero';
  });

  const activeTarget = useMemo(
    () => targetOptions.find((o) => o.id === selectedTargetId) ?? targetOptions[0],
    [selectedTargetId, targetOptions]
  );

  const activeStoryItem = useMemo(
    () =>
      activeTarget?.storyItemId
        ? storyItems.find((s) => s.id === activeTarget.storyItemId) ?? null
        : null,
    [activeTarget, storyItems]
  );

  const activeAsset: CustomAssetMeta | undefined = useMemo(
    () =>
      activeTarget?.assetId
        ? store.customAssets.find((a) => a.id === activeTarget.assetId)
        : undefined,
    [activeTarget, store.customAssets]
  );

  const isStatic = activeTarget?.kind === 'static';
  const canSyncOrSave = Boolean(activeAsset || activeStoryItem);

  // Sculpt & selection state
  const [workMode, setWorkMode] = useState<SculptWorkMode>('silhouette');
  const [activeTool, setActiveTool] = useState<ActiveToolId>('grab');
  const [brushSize, setBrushSize] = useState<number>(0.16);
  const [brushStrength, setBrushStrength] = useState<number>(0.55);
  const [invertBrush, setInvertBrush] = useState<boolean>(false);
  const [mirrorX, setMirrorX] = useState<boolean>(true);
  const [layerVisible, setLayerVisible] = useState<boolean>(true);
  const [layerStrength, setLayerStrength] = useState<number>(1);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [subdivLevel, setSubdivLevel] = useState<1 | 2>(1);
  const [detailPartKey, setDetailPartKey] = useState<string>('');
  const [meshList, setMeshList] = useState<{ key: string; label: string; tris: number; verts: number }[]>([]);
  const [detailActive, setDetailActive] = useState<boolean>(false);
  const [detailTriCount, setDetailTriCount] = useState<number>(0);
  const [detailVertCount, setDetailVertCount] = useState<number>(0);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [extrudeAmount, setExtrudeAmount] = useState<number>(0.12);
  const [hasBakedMap, setHasBakedMap] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [shadingMode, setShadingMode] = useState<ShadingMode>('shaded');
  const [lockedView, setLockedView] = useState<LockedViewId | null>(null);
  const [showVertices, setShowVertices] = useState<boolean>(false);
  const [softFalloff, setSoftFalloff] = useState<number>(0.16);
  const [selectionCount, setSelectionCount] = useState<number>(0);
  const { showTips, toggleShowTips } = useShowTipsPreference('sculpt_studio_show_tips', true);
  const [hoveredHelpId, setHoveredHelpId] = useState<SculptHelpId | null>(null);

  const hoverBind = useCallback(
    (id: SculptHelpId) => ({
      onMouseEnter: () => setHoveredHelpId(id),
      onMouseLeave: () => setHoveredHelpId((cur) => (cur === id ? null : cur)),
    }),
    []
  );
  const activeHelp = showTips && hoveredHelpId ? SCULPT_TOOL_HELP[hoveredHelpId] : null;

  const shadingModeRef = useRef<ShadingMode>('shaded');
  shadingModeRef.current = shadingMode;

  // Automatically unlock Extrude if user picks a rigged character
  useEffect(() => {
    if (!isStatic && activeTool === 'extrude') {
      setActiveTool('grab');
    }
    setMirrorX(!isStatic ? true : activeTarget?.starterKey !== 'tree');
  }, [isStatic, activeTarget?.starterKey, activeTool]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Isolated Three.js + 2D selection canvas refs
  const mountRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef<{
    renderer: THREE.WebGLRenderer | null;
    scene: THREE.Scene | null;
    camera: THREE.PerspectiveCamera | null;
    controls: OrbitControls | null;
    pmrem: THREE.PMREMGenerator | null;
    envRT: THREE.WebGLRenderTarget | null;
    subjectHolder: THREE.Group | null;
    cursorGroup: THREE.Group | null;
    cursorRing: THREE.Mesh | null;
    mirrorRing: THREE.Mesh | null;
    wireOverlayMat: THREE.MeshBasicMaterial | null;
    wireOverlays: THREE.Mesh[];
    vertexDotTex: THREE.CanvasTexture | null;
    vertexPointMat: THREE.PointsMaterial | null;
    vertexPointNodes: { entryKey: string; points: THREE.Points; colorAttr: THREE.BufferAttribute }[];
    coreSelection: CoreSelectionMap;
    softWeights: SoftWeightMap;
    isSoftwareGl: boolean;
    rafId: number;
    renderQueued: boolean;
    entries: SculptMeshEntry[];
    sculptData: SculptAssetData;
    detailSession: SubdividedDetailSession | null;
    undoStack: UndoSnapshot[];
    redoStack: UndoSnapshot[];
    raycaster: THREE.Raycaster;
    pointerNdc: THREE.Vector2;
    hoverHit: {
      entry: SculptMeshEntry;
      targetMesh: THREE.Mesh;
      worldPoint: THREE.Vector3;
      worldNormal: THREE.Vector3;
      localPoint: THREE.Vector3;
      localNormal: THREE.Vector3;
    } | null;
    selectDrag: {
      active: boolean;
      tool: VertexSelectTool;
      mode: 'replace' | 'add' | 'subtract';
      startX: number;
      startY: number;
      curX: number;
      curY: number;
      poly: { x: number; y: number }[];
    };
    stroke: {
      active: boolean;
      isSelectionMove: boolean;
      anchorWorldX: number;
      entry: SculptMeshEntry | null;
      targetMesh: THREE.Mesh | null;
      grabWeights: { index: number; weight: number }[] | undefined;
      grabPlane: THREE.Plane;
      lastWorldPoint: THREE.Vector3;
      lastLocalPoint: THREE.Vector3;
      lastLocalNormal: THREE.Vector3;
      lastTime: number;
      modified: boolean;
      modifiedKeys: Set<string>;
      pendingSnapshot: UndoSnapshot | null;
    };
    loadToken: number;
  }>({
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    pmrem: null,
    envRT: null,
    subjectHolder: null,
    cursorGroup: null,
    cursorRing: null,
    mirrorRing: null,
    wireOverlayMat: null,
    wireOverlays: [],
    vertexDotTex: null,
    vertexPointMat: null,
    vertexPointNodes: [],
    coreSelection: new Map(),
    softWeights: new Map(),
    isSoftwareGl: false,
    rafId: 0,
    renderQueued: false,
    entries: [],
    sculptData: createEmptySculptAssetData('character'),
    detailSession: null,
    undoStack: [],
    redoStack: [],
    raycaster: new THREE.Raycaster(),
    pointerNdc: new THREE.Vector2(),
    hoverHit: null,
    selectDrag: {
      active: false,
      tool: 'marquee',
      mode: 'replace',
      startX: 0,
      startY: 0,
      curX: 0,
      curY: 0,
      poly: [],
    },
    stroke: {
      active: false,
      isSelectionMove: false,
      anchorWorldX: 0,
      entry: null,
      targetMesh: null,
      grabWeights: undefined,
      grabPlane: new THREE.Plane(),
      lastWorldPoint: new THREE.Vector3(),
      lastLocalPoint: new THREE.Vector3(),
      lastLocalNormal: new THREE.Vector3(),
      lastTime: 0,
      modified: false,
      modifiedKeys: new Set(),
      pendingSnapshot: null,
    },
    loadToken: 0,
  });

  const cfgRef = useRef({
    activeTool,
    brushSize,
    brushStrength,
    invertBrush,
    mirrorX,
    layerVisible,
    layerStrength,
    workMode,
    isStatic,
    extrudeAmount,
    showVertices,
    softFalloff,
  });
  cfgRef.current = {
    activeTool,
    brushSize,
    brushStrength,
    invertBrush,
    mirrorX,
    layerVisible,
    layerStrength,
    workMode,
    isStatic,
    extrudeAmount,
    showVertices,
    softFalloff,
  };

  const requestRender = useCallback(() => {
    const st = stateRef.current;
    if (st.renderQueued || !st.renderer || !st.scene || !st.camera) return;
    st.renderQueued = true;
    const draw = () => {
      st.renderQueued = false;
      if (!st.renderer || !st.scene || !st.camera) return;
      st.controls?.update();
      st.renderer.render(st.scene, st.camera);
    };
    if (st.isSoftwareGl) {
      st.rafId = window.setTimeout(draw, 0) as unknown as number;
    } else {
      st.rafId = requestAnimationFrame(draw);
    }
  }, []);

  const drawSelectionOverlay2D = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const sd = stateRef.current.selectDrag;
    if (!sd.active) return;

    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    const isSub = sd.mode === 'subtract';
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
  }, []);

  const clearWireOverlays = useCallback(() => {
    const st = stateRef.current;
    for (const ov of st.wireOverlays) {
      ov.parent?.remove(ov);
    }
    st.wireOverlays = [];
  }, []);

  const clearVertexPoints = useCallback(() => {
    const st = stateRef.current;
    for (const node of st.vertexPointNodes) {
      node.points.parent?.remove(node.points);
      node.points.geometry.dispose();
    }
    st.vertexPointNodes = [];
  }, []);

  const refreshVertexPointColors = useCallback(() => {
    const st = stateRef.current;
    for (const node of st.vertexPointNodes) {
      updateVertexPointColors(
        node.entryKey,
        node.colorAttr,
        st.coreSelection,
        st.softWeights
      );
    }
    requestRender();
  }, [requestRender]);

  const rebuildVertexPoints = useCallback(() => {
    const st = stateRef.current;
    clearVertexPoints();
    if (!cfgRef.current.showVertices || st.entries.length === 0) {
      requestRender();
      return;
    }

    if (!st.vertexDotTex) {
      st.vertexDotTex = makeRoundPointTexture();
    }
    if (!st.vertexPointMat) {
      st.vertexPointMat = new THREE.PointsMaterial({
        size: 6.5,
        sizeAttenuation: false,
        map: st.vertexDotTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        depthTest: true,
        alphaTest: 0.08,
      });
    }

    for (const entry of st.entries) {
      if (!entry.mesh.visible || !entry.mesh.parent) continue;
      const posAttr = entry.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
      if (!posAttr) continue;

      // Shares the live position attribute reference so dots move in lockstep while sculpting!
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', posAttr);
      const colors = new Float32Array(posAttr.count * 3);
      const colorAttr = new THREE.BufferAttribute(colors, 3);
      pGeo.setAttribute('color', colorAttr);

      const pts = new THREE.Points(pGeo, st.vertexPointMat);
      pts.name = '__SculptVertexDots';
      pts.userData.__isVertexOverlay = true;
      pts.position.copy(entry.mesh.position);
      pts.quaternion.copy(entry.mesh.quaternion);
      pts.scale.copy(entry.mesh.scale);
      pts.renderOrder = 25;
      pts.raycast = () => undefined;
      entry.mesh.parent.add(pts);

      updateVertexPointColors(entry.key, colorAttr, st.coreSelection, st.softWeights);
      st.vertexPointNodes.push({ entryKey: entry.key, points: pts, colorAttr });
    }
    requestRender();
  }, [clearVertexPoints, requestRender]);

  const recomputeSoftWeights = useCallback(
    (radius: number) => {
      const st = stateRef.current;
      st.softWeights = computeSoftSelectionWeights(
        st.entries,
        st.coreSelection,
        radius
      );
      setSelectionCount(countCoreSelection(st.coreSelection));
      refreshVertexPointColors();
    },
    [refreshVertexPointColors]
  );

  // Apply Shaded / Shaded + Wire / Wireframe Only across subject + Fine Detail copy
  const applyShadingModeToSubject = useCallback(
    (mode: ShadingMode) => {
      const st = stateRef.current;
      clearWireOverlays();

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
      st.subjectHolder?.traverse((obj) => {
        if (
          obj instanceof THREE.Mesh &&
          !obj.userData?.__isWireOverlay &&
          !obj.userData?.__isVertexOverlay
        ) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) updateMat(mat);
          if (obj.visible) targets.push(obj);
        }
      });

      if (mode === 'shadedWire') {
        if (!st.wireOverlayMat) {
          st.wireOverlayMat = new THREE.MeshBasicMaterial({
            color: 0xd8eefc,
            wireframe: true,
            transparent: true,
            opacity: 0.22,
            depthWrite: false,
            depthTest: true,
          });
        }
        const ovMat = st.wireOverlayMat;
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
          st.wireOverlays.push(ov);
        }
      }
      requestRender();
    },
    [clearWireOverlays, requestRender]
  );

  const applyShadingModeRef = useRef(applyShadingModeToSubject);
  applyShadingModeRef.current = applyShadingModeToSubject;

  const rebuildVertexPointsRef = useRef(rebuildVertexPoints);
  rebuildVertexPointsRef.current = rebuildVertexPoints;

  useEffect(() => {
    applyShadingModeToSubject(shadingMode);
  }, [shadingMode, applyShadingModeToSubject]);

  useEffect(() => {
    rebuildVertexPoints();
  }, [showVertices, rebuildVertexPoints]);

  useEffect(() => {
    if (stateRef.current.coreSelection.size > 0) {
      recomputeSoftWeights(softFalloff);
    }
  }, [softFalloff, recomputeSoftWeights]);

  // Auto-reveal vertex dots when picking Marquee or Lasso
  useEffect(() => {
    if ((activeTool === 'marquee' || activeTool === 'lasso') && !showVertices) {
      setShowVertices(true);
    }
  }, [activeTool, showVertices]);

  const syncUndoFlags = useCallback(() => {
    const st = stateRef.current;
    setCanUndo(st.undoStack.length > 0);
    setCanRedo(st.redoStack.length > 0);
  }, []);

  const refreshMeshCounts = useCallback(() => {
    const st = stateRef.current;
    setMeshList(
      st.entries.map((e) => {
        const idx = e.mesh.geometry.index;
        const posAttr = e.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
        const verts = posAttr?.count ?? 0;
        const tris = idx ? Math.floor(idx.count / 3) : Math.floor(verts / 3);
        return { key: e.key, label: e.mesh.name || e.key, tris, verts };
      })
    );
  }, []);

  const clearDetailSession = useCallback(
    (restoreVisibility = true) => {
      const st = stateRef.current;
      const ds = st.detailSession;
      if (!ds) return;
      const orig = st.entries.find((e) => e.key === ds.meshKey)?.mesh;
      if (orig && restoreVisibility) {
        orig.visible = ds.originalMeshVisibility;
      }
      ds.detailMesh.parent?.remove(ds.detailMesh);
      ds.detailMesh.geometry.dispose();
      const mat = ds.detailMesh.material;
      if (mat instanceof THREE.Material) mat.dispose();
      ds.baseGeo.dispose();
      st.detailSession = null;
      setDetailActive(false);
      setDetailTriCount(0);
      setDetailVertCount(0);
      applyShadingModeRef.current(shadingModeRef.current);
      rebuildVertexPointsRef.current();
      requestRender();
    },
    [requestRender]
  );

  const captureSnapshot = useCallback((includeStaticGeos: boolean): UndoSnapshot => {
    const st = stateRef.current;
    const snap: UndoSnapshot = {
      deltas: cloneDeltas(st.sculptData.deltas),
      normalMaps: { ...st.sculptData.normalMaps },
      extrudeOps: (st.sculptData.extrudeOps ?? []).map((op) => ({ ...op })),
      bakedSubdivLevel: st.sculptData.bakedSubdivLevel,
    };
    if (includeStaticGeos) {
      const geos: Record<string, THREE.BufferGeometry> = {};
      for (const e of st.entries) {
        if (!e.isSkinned) {
          geos[e.key] = e.mesh.geometry.clone();
        }
      }
      snap.staticGeos = geos;
    }
    return snap;
  }, []);

  const applySnapshot = useCallback(
    (snap: UndoSnapshot) => {
      const st = stateRef.current;
      const eff = st.sculptData.layerVisible
        ? THREE.MathUtils.clamp(st.sculptData.layerStrength, 0, 1)
        : 0;
      st.sculptData.deltas = cloneDeltas(snap.deltas);
      st.sculptData.normalMaps = { ...snap.normalMaps };
      st.sculptData.extrudeOps = snap.extrudeOps.map((op) => ({ ...op }));
      st.sculptData.bakedSubdivLevel = snap.bakedSubdivLevel;

      for (const e of st.entries) {
        if (snap.staticGeos?.[e.key]) {
          const restored = snap.staticGeos[e.key].clone();
          e.mesh.geometry.dispose();
          e.mesh.geometry = restored;
          e.restPositions = new Float32Array(
            (restored.attributes.position as THREE.BufferAttribute).array
          );
          e.restNormals = new Float32Array(
            (restored.attributes.normal as THREE.BufferAttribute).array
          );
          e.adjacency = buildVertexAdjacency(restored);
          e.offsets = new Float32Array(e.restPositions.length);
        }
        applyDeltaToMeshEntry(e, st.sculptData.deltas[e.key], eff);
        applyNormalMapDataUrlToMesh(
          e.mesh,
          st.sculptData.layerVisible ? st.sculptData.normalMaps[e.key] : undefined,
          st.renderer ?? undefined
        );
      }
      if (snap.staticGeos) {
        refreshMeshCounts();
        st.coreSelection = new Map();
        st.softWeights = new Map();
        setSelectionCount(0);
      }
      setHasBakedMap(Object.keys(st.sculptData.normalMaps).length > 0);
      setDirty(true);
      applyShadingModeRef.current(shadingModeRef.current);
      rebuildVertexPointsRef.current();
      requestRender();
    },
    [refreshMeshCounts, requestRender]
  );

  const handleUndo = useCallback(() => {
    const st = stateRef.current;
    if (st.undoStack.length === 0) return;
    clearDetailSession(true);
    const prev = st.undoStack.pop()!;
    st.redoStack.push(captureSnapshot(Boolean(prev.staticGeos)));
    applySnapshot(prev);
    disposeUndoSnapshotGeos(prev);
    syncUndoFlags();
    showToast('Undid last sculpt action');
  }, [applySnapshot, captureSnapshot, clearDetailSession, showToast, syncUndoFlags]);

  const handleRedo = useCallback(() => {
    const st = stateRef.current;
    if (st.redoStack.length === 0) return;
    clearDetailSession(true);
    const next = st.redoStack.pop()!;
    st.undoStack.push(captureSnapshot(Boolean(next.staticGeos)));
    applySnapshot(next);
    disposeUndoSnapshotGeos(next);
    syncUndoFlags();
    showToast('Redid sculpt action');
  }, [applySnapshot, captureSnapshot, clearDetailSession, showToast, syncUndoFlags]);

  const handleReset = useCallback(() => {
    const st = stateRef.current;
    if (st.entries.length === 0) return;
    clearDetailSession(true);
    st.undoStack.push(captureSnapshot(cfgRef.current.isStatic));
    for (const s of st.redoStack) disposeUndoSnapshotGeos(s);
    st.redoStack = [];
    st.sculptData.deltas = {};
    st.sculptData.normalMaps = {};
    st.sculptData.extrudeOps = cfgRef.current.isStatic ? [] : undefined;
    for (const e of st.entries) {
      applyDeltaToMeshEntry(e, undefined, 0);
      applyNormalMapDataUrlToMesh(e.mesh, undefined, st.renderer ?? undefined);
    }
    setHasBakedMap(false);
    setDirty(true);
    syncUndoFlags();
    requestRender();
    showToast('Cleared sculpt layer (press Undo to restore)');
  }, [captureSnapshot, clearDetailSession, requestRender, showToast, syncUndoFlags]);

  const handleClearSelection = useCallback(() => {
    const st = stateRef.current;
    st.coreSelection = new Map();
    st.softWeights = new Map();
    setSelectionCount(0);
    refreshVertexPointColors();
  }, [refreshVertexPointColors]);

  const handleInvertSelection = useCallback(() => {
    const st = stateRef.current;
    st.coreSelection = invertCoreSelection(st.entries, st.coreSelection);
    recomputeSoftWeights(softFalloff);
  }, [recomputeSoftWeights, softFalloff]);

  const handleMirrorSelection = useCallback(() => {
    const st = stateRef.current;
    if (st.coreSelection.size === 0) return;
    st.coreSelection = mirrorCoreSelectionAcrossX(st.entries, st.coreSelection);
    recomputeSoftWeights(softFalloff);
    showToast(`Mirrored selection (${countCoreSelection(st.coreSelection).toLocaleString()} verts)`);
  }, [recomputeSoftWeights, showToast, softFalloff]);

  // Locked orthogonal view snap (clicking active view again unlocks free orbiting!)
  const handleSelectLockedView = useCallback(
    (viewId: LockedViewId) => {
      const st = stateRef.current;
      if (!st.camera || !st.controls || !st.subjectHolder) return;

      if (lockedView === viewId) {
        st.controls.enableRotate = true;
        setLockedView(null);
        requestRender();
        return;
      }

      const spec = LOCKED_VIEWS.find((v) => v.id === viewId);
      if (!spec) return;

      const box = new THREE.Box3().setFromObject(st.subjectHolder);
      const center = box.isEmpty()
        ? new THREE.Vector3(0, 1, 0)
        : box.getCenter(new THREE.Vector3());
      const curDist = Math.max(0.8, st.camera.position.distanceTo(st.controls.target));
      const dir = new THREE.Vector3(spec.dir[0], spec.dir[1], spec.dir[2]).normalize();

      st.controls.target.copy(center);
      st.camera.position.copy(center).addScaledVector(dir, curDist);
      st.controls.enableRotate = false;
      st.controls.update();
      setLockedView(viewId);
      requestRender();
    },
    [lockedView, requestRender]
  );

  // Apply live visibility / layer strength slider without losing strokes
  useEffect(() => {
    const st = stateRef.current;
    st.sculptData.layerVisible = layerVisible;
    st.sculptData.layerStrength = layerStrength;
    const eff = layerVisible ? THREE.MathUtils.clamp(layerStrength, 0, 1) : 0;
    for (const e of st.entries) {
      applyDeltaToMeshEntry(e, st.sculptData.deltas[e.key], eff);
      applyNormalMapDataUrlToMesh(
        e.mesh,
        layerVisible ? st.sculptData.normalMaps[e.key] : undefined,
        st.renderer ?? undefined
      );
    }
    requestRender();
  }, [layerVisible, layerStrength, requestRender]);

  // Update 3D brush cursor color on tool/invert change
  useEffect(() => {
    const st = stateRef.current;
    if (!st.cursorRing || !st.mirrorRing) return;
    const color =
      activeTool === 'extrude'
        ? 0x34d399
        : invertBrush
        ? 0xfb923c
        : activeTool === 'smooth'
        ? 0x93c5fd
        : 0x38bdf8;
    (st.cursorRing.material as THREE.MeshBasicMaterial).color.setHex(color);
    (st.mirrorRing.material as THREE.MeshBasicMaterial).color.setHex(color);
    if (activeTool === 'marquee' || activeTool === 'lasso') {
      if (st.cursorGroup) st.cursorGroup.visible = false;
      st.mirrorRing.visible = false;
    }
    requestRender();
  }, [activeTool, invertBrush, brushSize, mirrorX, requestRender]);

  // Enter Fine Detail subdivision on the selected part
  const handleStartDetailSubdiv = useCallback(
    (level: 1 | 2) => {
      const st = stateRef.current;
      const entry =
        st.entries.find((e) => e.key === detailPartKey) ?? st.entries[0];
      if (!entry) return;
      setBusyMessage(`Subdividing ${entry.mesh.name || 'part'} ${level}×…`);
      window.setTimeout(() => {
        try {
          clearDetailSession(true);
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
            (detailMat as THREE.MeshStandardMaterial).roughness = Math.min(
              0.72,
              origMat.roughness
            );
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
          const parent = entry.mesh.parent;
          if (!parent) {
            baseGeo.dispose();
            subGeo.dispose();
            detailMat.dispose();
            return;
          }
          parent.add(detailMesh);
          const prevVis = entry.mesh.visible;
          entry.mesh.visible = false;

          st.detailSession = {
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
          setDetailActive(true);
          setDetailTriCount(triCount);
          setDetailVertCount(vCount);
          setSubdivLevel(level);
          if (
            activeTool === 'extrude' ||
            activeTool === 'grab' ||
            activeTool === 'marquee' ||
            activeTool === 'lasso'
          ) {
            setActiveTool('crease');
          }
          applyShadingModeRef.current(shadingModeRef.current);
          showToast(`Detail layer ready (${triCount.toLocaleString()} tris) — carve wrinkles, then Bake`);
          requestRender();
        } finally {
          setBusyMessage(null);
        }
      }, 24);
    },
    [activeTool, clearDetailSession, detailPartKey, requestRender, showToast]
  );

  const handleBakeDetailNormal = useCallback(() => {
    const st = stateRef.current;
    const ds = st.detailSession;
    if (!ds) return;
    setBusyMessage('Baking tangent-space normal map…');
    window.setTimeout(() => {
      try {
        const entry = st.entries.find((e) => e.key === ds.meshKey);
        if (!entry) return;
        st.undoStack.push(captureSnapshot(false));
        for (const s of st.redoStack) disposeUndoSnapshotGeos(s);
        st.redoStack = [];

        const dataUrl = bakeDetailNormalMap(ds.baseGeo, ds.detailMesh.geometry, 512);
        st.sculptData.normalMaps[entry.key] = dataUrl;
        st.sculptData.bakedSubdivLevel = ds.level;
        st.sculptData.updatedAt = new Date().toISOString();

        clearDetailSession(true);
        applyNormalMapDataUrlToMesh(
          entry.mesh,
          st.sculptData.layerVisible ? dataUrl : undefined,
          st.renderer ?? undefined
        );
        setHasBakedMap(true);
        setDirty(true);
        setWorkMode('silhouette');
        syncUndoFlags();
        showToast('Baked normal map onto lightweight mesh');
        requestRender();
      } catch (err) {
        console.error('Normal bake failed:', err);
        showToast('Could not bake normal map for this mesh');
      } finally {
        setBusyMessage(null);
      }
    }, 28);
  }, [captureSnapshot, clearDetailSession, requestRender, showToast, syncUndoFlags]);

  const buildCurrentSculptPayload = useCallback((): SculptAssetData => {
    const st = stateRef.current;
    return {
      version: 1,
      targetKind: isStatic ? 'static' : 'character',
      layerVisible,
      layerStrength,
      deltas: cloneDeltas(st.sculptData.deltas),
      normalMaps: { ...st.sculptData.normalMaps },
      extrudeOps: isStatic ? (st.sculptData.extrudeOps ?? []).map((o) => ({ ...o })) : undefined,
      bakedSubdivLevel: st.sculptData.bakedSubdivLevel,
      updatedAt: new Date().toISOString(),
    };
  }, [isStatic, layerStrength, layerVisible]);

  // Save + Sync directly back to Story Mode & Custom Asset Meta
  const handleSyncToStory = useCallback(() => {
    if (!canSyncOrSave) {
      showToast('Import a Story character or saved asset to sync');
      return;
    }
    setIsSyncing(true);
    const payload = buildCurrentSculptPayload();
    store.syncSculptToStory({
      assetId: activeAsset?.id ?? activeTarget?.assetId ?? null,
      storyItemId: activeStoryItem?.id ?? null,
      sculptData: hasSculptEdits(payload) ? payload : null,
    });
    setDirty(false);
    showToast(
      activeStoryItem
        ? `Synced "${activeStoryItem.name}" back to Story Mode`
        : `Saved & synced "${activeAsset?.name ?? 'asset'}"`
    );
    window.setTimeout(() => setIsSyncing(false), 450);
  }, [activeAsset, activeStoryItem, activeTarget?.assetId, buildCurrentSculptPayload, canSyncOrSave, showToast, store]);

  const handleImportFromStory = useCallback(() => {
    if (!activeStoryCharacter) {
      showToast('No characters in Story Scene yet');
      return;
    }
    const targetId = `story:${activeStoryCharacter.id}`;
    setSelectedTargetId(targetId);
    showToast(`Imported "${activeStoryCharacter.name}" from Story Mode`);
  }, [activeStoryCharacter, showToast]);

  const handleExportGlb = useCallback(async () => {
    const st = stateRef.current;
    if (!st.subjectHolder || st.subjectHolder.children.length === 0) return;
    clearDetailSession(true);
    clearWireOverlays();
    clearVertexPoints();
    setIsExporting(true);
    try {
      await exportSculptedGroupToGlb(
        st.subjectHolder.children[0],
        activeTarget?.label ?? 'sculpted_model'
      );
      showToast('Exported .glb model');
    } catch (err) {
      console.error('GLB export error:', err);
      showToast('GLB export failed');
    } finally {
      applyShadingModeRef.current(shadingModeRef.current);
      rebuildVertexPointsRef.current();
      setIsExporting(false);
    }
  }, [activeTarget?.label, clearDetailSession, clearVertexPoints, clearWireOverlays, showToast]);

  // Initialize Three.js viewport once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const st = stateRef.current;

    const probeCanvas = document.createElement('canvas');
    const glProbe =
      probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    let isSw = false;
    if (glProbe) {
      const dbg = glProbe.getExtension('WEBGL_debug_renderer_info');
      const rStr = dbg
        ? String(glProbe.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
        : String(glProbe.getParameter(glProbe.RENDERER));
      if (/swiftshader|llvmpipe|software|mesa offscreen/i.test(rStr)) {
        isSw = true;
      }
    }
    st.isSoftwareGl = isSw;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSw,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth || 1, mount.clientHeight || 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSw;
    if (!isSw) renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = 0x1d2428;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 9, 26);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.05,
      80
    );
    camera.position.set(1.65, 1.55, 3.15);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSw;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.minDistance = 0.45;
    controls.maxDistance = 12;
    controls.target.set(0, 1.0, 0);
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    controls.addEventListener('change', requestRender);

    const hemi = new THREE.HemisphereLight(0xdcebf7, 0x3b3530, 0.72);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1dc, 1.85);
    key.position.set(3.4, 5.2, 4.1);
    if (!isSw) {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 16;
      key.shadow.camera.left = -3.2;
      key.shadow.camera.right = 3.2;
      key.shadow.camera.top = 4.2;
      key.shadow.camera.bottom = -1.2;
      key.shadow.bias = -0.0005;
      key.shadow.normalBias = 0.025;
    }
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x8ec5ff, 0.85);
    rim.position.set(-3.2, 2.8, -3.5);
    scene.add(rim);

    const plinthGeo = new THREE.CylinderGeometry(2.15, 2.32, 0.12, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x262e33,
      roughness: 0.9,
      metalness: 0.08,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.06;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const floorShadowTex = makeContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({
        map: floorShadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    scene.add(shadowPlane);

    const subjectHolder = new THREE.Group();
    subjectHolder.name = 'SculptSubjectHolder';
    scene.add(subjectHolder);

    const cursorGroup = new THREE.Group();
    cursorGroup.visible = false;
    const ringGeo = new THREE.RingGeometry(0.92, 1.0, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    const cursorRing = new THREE.Mesh(ringGeo, ringMat);
    cursorRing.renderOrder = 999;
    cursorGroup.add(cursorRing);

    const mirrorRing = new THREE.Mesh(ringGeo.clone(), ringMat.clone());
    (mirrorRing.material as THREE.MeshBasicMaterial).opacity = 0.45;
    mirrorRing.renderOrder = 998;
    mirrorRing.visible = false;
    scene.add(mirrorRing);
    scene.add(cursorGroup);

    st.renderer = renderer;
    st.scene = scene;
    st.camera = camera;
    st.controls = controls;
    st.pmrem = pmrem;
    st.envRT = envRT;
    st.subjectHolder = subjectHolder;
    st.cursorGroup = cursorGroup;
    st.cursorRing = cursorRing;
    st.mirrorRing = mirrorRing;

    const syncOverlaySize = () => {
      const ov = overlayCanvasRef.current;
      if (!ov || !mount) return;
      const dpr = window.devicePixelRatio || 1;
      ov.width = Math.max(1, Math.floor(mount.clientWidth * dpr));
      ov.height = Math.max(1, Math.floor(mount.clientHeight * dpr));
    };
    syncOverlaySize();

    const ro = new ResizeObserver(() => {
      if (!mount || !st.renderer || !st.camera) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      st.camera.aspect = w / h;
      st.camera.updateProjectionMatrix();
      st.renderer.setSize(w, h);
      syncOverlaySize();
      requestRender();
    });
    ro.observe(mount);

    const updateNdc = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      st.pointerNdc.set(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1
      );
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top, w: rect.width, h: rect.height };
    };

    const raycastTarget = () => {
      if (!st.camera) return null;
      st.raycaster.setFromCamera(st.pointerNdc, st.camera);
      const ds = st.detailSession;
      const candidates: THREE.Object3D[] = ds
        ? [ds.detailMesh]
        : st.entries.map((e) => e.mesh);
      if (candidates.length === 0) return null;
      const hits = st.raycaster.intersectObjects(candidates, false);
      if (hits.length === 0) return null;
      const h = hits[0];
      const hitMesh = h.object as THREE.Mesh;
      const entry = ds
        ? st.entries.find((e) => e.key === ds.meshKey) ?? null
        : st.entries.find((e) => e.mesh === hitMesh) ?? null;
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
    };

    const updateCursorVisual = (hit: NonNullable<typeof st.hoverHit> | null) => {
      if (!st.cursorGroup || !st.cursorRing || !st.mirrorRing) return;
      const tool = cfgRef.current.activeTool;
      if (!hit || tool === 'marquee' || tool === 'lasso') {
        st.cursorGroup.visible = false;
        st.mirrorRing.visible = false;
        return;
      }
      const r = cfgRef.current.brushSize;
      st.cursorGroup.visible = true;
      st.cursorGroup.position.copy(hit.worldPoint).addScaledVector(hit.worldNormal, 0.005);
      st.cursorGroup.lookAt(hit.worldPoint.clone().add(hit.worldNormal));
      st.cursorRing.scale.set(r, r, r);

      if (cfgRef.current.mirrorX && tool !== 'extrude') {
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
        st.mirrorRing.visible = Math.abs(hit.localPoint.x) > r * 0.15;
        st.mirrorRing.position.copy(mWorldPt).addScaledVector(mWorldN, 0.005);
        st.mirrorRing.lookAt(mWorldPt.clone().add(mWorldN));
        st.mirrorRing.scale.set(r, r, r);
      } else {
        st.mirrorRing.visible = false;
      }
    };

    const onPointerMove = (ev: PointerEvent) => {
      const pt = updateNdc(ev);
      const sd = st.selectDrag;
      if (sd.active) {
        sd.curX = pt.x;
        sd.curY = pt.y;
        if (sd.tool === 'lasso') {
          const prev = sd.poly[sd.poly.length - 1];
          if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 4) {
            sd.poly.push({ x: pt.x, y: pt.y });
          }
        }
        drawSelectionOverlay2D();
        return;
      }

      const s = st.stroke;
      const cfg = cfgRef.current;

      if (s.active && st.camera) {
        if (s.isSelectionMove) {
          st.raycaster.setFromCamera(st.pointerNdc, st.camera);
          const curWorld = new THREE.Vector3();
          if (st.raycaster.ray.intersectPlane(s.grabPlane, curWorld)) {
            const worldDelta = curWorld.clone().sub(s.lastWorldPoint);
            if (worldDelta.lengthSq() > 1e-8) {
              const keys = translateWeightedSelection(
                st.entries,
                st.softWeights,
                worldDelta,
                cfg.brushStrength,
                cfg.mirrorX,
                s.anchorWorldX
              );
              for (const k of keys) {
                s.modified = true;
                s.modifiedKeys.add(k);
              }
              s.lastWorldPoint.copy(curWorld);
              requestRender();
            }
          }
          return;
        }

        if (s.entry && s.targetMesh) {
          const now = performance.now();
          if (cfg.activeTool === 'grab') {
            st.raycaster.setFromCamera(st.pointerNdc, st.camera);
            const curWorld = new THREE.Vector3();
            if (st.raycaster.ray.intersectPlane(s.grabPlane, curWorld)) {
              const worldDelta = curWorld.clone().sub(s.lastWorldPoint);
              if (worldDelta.lengthSq() > 1e-7) {
                const p0 = s.targetMesh.worldToLocal(s.lastWorldPoint.clone());
                const p1 = s.targetMesh.worldToLocal(curWorld.clone());
                const localDragDelta = p1.sub(p0);
                const adj = st.detailSession
                  ? st.detailSession.detailAdjacency
                  : s.entry.adjacency;
                const touched = applySculptBrushStroke(s.targetMesh.geometry, adj, {
                  brush: 'grab',
                  localPoint: s.lastLocalPoint,
                  localNormal: s.lastLocalNormal,
                  localDragDelta,
                  radius: cfg.brushSize,
                  strength: cfg.brushStrength,
                  mirrorX: cfg.mirrorX,
                  grabWeights: s.grabWeights,
                });
                if (touched > 0) {
                  s.modified = true;
                  s.modifiedKeys.add(s.entry.key);
                }
                s.lastWorldPoint.copy(curWorld);
                requestRender();
              }
            }
            return;
          }

          if (now - s.lastTime < 18) return;
          s.lastTime = now;
          const hit = raycastTarget();
          if (hit && hit.targetMesh === s.targetMesh && cfg.activeTool !== 'marquee' && cfg.activeTool !== 'lasso') {
            const adj = st.detailSession
              ? st.detailSession.detailAdjacency
              : s.entry.adjacency;
            const touched = applySculptBrushStroke(s.targetMesh.geometry, adj, {
              brush: cfg.activeTool,
              localPoint: hit.localPoint,
              localNormal: hit.localNormal,
              radius: cfg.brushSize,
              strength: cfg.brushStrength,
              invert: ev.altKey ? !cfg.invertBrush : cfg.invertBrush,
              mirrorX: cfg.mirrorX,
            });
            if (touched > 0) {
              s.modified = true;
              s.modifiedKeys.add(s.entry.key);
            }
            updateCursorVisual(hit);
            requestRender();
          }
          return;
        }
      }

      const hit = raycastTarget();
      st.hoverHit = hit;
      updateCursorVisual(hit);
      requestRender();
    };

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const pt = updateNdc(ev);
      const cfg = cfgRef.current;

      // Marquee / Lasso selection drag
      if (cfg.activeTool === 'marquee' || cfg.activeTool === 'lasso') {
        if (st.detailSession) {
          showToast('Exit Fine Detail mode to select base vertices');
          return;
        }
        ev.stopPropagation();
        controls.enabled = false;
        renderer.domElement.setPointerCapture(ev.pointerId);
        st.selectDrag = {
          active: true,
          tool: cfg.activeTool,
          mode: ev.altKey ? 'subtract' : ev.shiftKey ? 'add' : 'replace',
          startX: pt.x,
          startY: pt.y,
          curX: pt.x,
          curY: pt.y,
          poly: [{ x: pt.x, y: pt.y }],
        };
        drawSelectionOverlay2D();
        return;
      }

      // If Grab + soft selection active, drag smoothly moves the entire soft-selected region!
      if (cfg.activeTool === 'grab' && !st.detailSession && st.coreSelection.size > 0 && st.camera) {
        const hit = raycastTarget();
        ev.stopPropagation();
        controls.enabled = false;
        renderer.domElement.setPointerCapture(ev.pointerId);
        const anchor = hit?.worldPoint.clone() ?? controls.target.clone();
        const camDir = new THREE.Vector3();
        st.camera.getWorldDirection(camDir);
        const s = st.stroke;
        s.active = true;
        s.isSelectionMove = true;
        s.anchorWorldX = anchor.x;
        s.entry = null;
        s.targetMesh = null;
        s.grabPlane.setFromNormalAndCoplanarPoint(camDir.negate(), anchor);
        s.lastWorldPoint.copy(anchor);
        s.modified = false;
        s.modifiedKeys = new Set();
        s.pendingSnapshot = captureSnapshot(false);
        return;
      }

      const hit = raycastTarget();
      if (!hit) return;

      if (cfg.activeTool === 'extrude') {
        if (!cfg.isStatic || hit.entry.isSkinned || st.detailSession) {
          showToast(
            !cfg.isStatic
              ? 'Extrude is locked on rigged characters'
              : 'Exit Fine Detail mode to Extrude'
          );
          return;
        }
        const snap = captureSnapshot(true);
        const amt = (ev.altKey ? -1 : cfg.invertBrush ? -1 : 1) * cfg.extrudeAmount;
        const op: Omit<SculptExtrudeOp, 'id' | 'meshKey'> = {
          center: [hit.localPoint.x, hit.localPoint.y, hit.localPoint.z],
          normal: [hit.localNormal.x, hit.localNormal.y, hit.localNormal.z],
          radius: cfg.brushSize,
          amount: amt,
          mirrorX: cfg.mirrorX,
        };
        const ok = applyStaticMeshExtrude(hit.entry.mesh, op);
        if (ok) {
          st.undoStack.push(snap);
          for (const rs of st.redoStack) disposeUndoSnapshotGeos(rs);
          st.redoStack = [];
          const newGeo = hit.entry.mesh.geometry;
          hit.entry.restPositions = new Float32Array(
            (newGeo.attributes.position as THREE.BufferAttribute).array
          );
          hit.entry.restNormals = new Float32Array(
            (newGeo.attributes.normal as THREE.BufferAttribute).array
          );
          hit.entry.adjacency = buildVertexAdjacency(newGeo);
          hit.entry.offsets = new Float32Array(hit.entry.restPositions.length);
          delete st.sculptData.deltas[hit.entry.key];
          st.sculptData.extrudeOps = [
            ...(st.sculptData.extrudeOps ?? []),
            { ...op, id: `ex_${Date.now()}`, meshKey: hit.entry.key },
          ];
          setDirty(true);
          syncUndoFlags();
          refreshMeshCounts();
          applyShadingModeRef.current(shadingModeRef.current);
          rebuildVertexPointsRef.current();
          showToast('Extruded closed section');
          requestRender();
        } else {
          disposeUndoSnapshotGeos(snap);
        }
        return;
      }

      ev.stopPropagation();
      controls.enabled = false;
      renderer.domElement.setPointerCapture(ev.pointerId);

      const s = st.stroke;
      s.active = true;
      s.isSelectionMove = false;
      s.entry = hit.entry;
      s.targetMesh = hit.targetMesh;
      s.lastWorldPoint.copy(hit.worldPoint);
      s.lastLocalPoint.copy(hit.localPoint);
      s.lastLocalNormal.copy(hit.localNormal);
      s.lastTime = 0;
      s.modified = false;
      s.modifiedKeys = new Set();
      s.pendingSnapshot = st.detailSession ? null : captureSnapshot(false);

      if (cfg.activeTool === 'grab') {
        const camDir = new THREE.Vector3();
        camera.getWorldDirection(camDir);
        s.grabPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hit.worldPoint);
        s.grabWeights = captureGrabWeights(
          hit.targetMesh.geometry,
          hit.localPoint,
          cfg.brushSize,
          cfg.mirrorX
        );
      } else {
        s.grabWeights = undefined;
        const adj = st.detailSession
          ? st.detailSession.detailAdjacency
          : hit.entry.adjacency;
        const touched = applySculptBrushStroke(hit.targetMesh.geometry, adj, {
          brush: cfg.activeTool,
          localPoint: hit.localPoint,
          localNormal: hit.localNormal,
          radius: cfg.brushSize,
          strength: cfg.brushStrength,
          invert: ev.altKey ? !cfg.invertBrush : cfg.invertBrush,
          mirrorX: cfg.mirrorX,
        });
        if (touched > 0) {
          s.modified = true;
          s.modifiedKeys.add(hit.entry.key);
        }
        requestRender();
      }
    };

    const finishPointer = () => {
      // Finish marquee / lasso selection
      const sd = st.selectDrag;
      if (sd.active) {
        sd.active = false;
        controls.enabled = true;
        drawSelectionOverlay2D();
        if (st.camera && mount) {
          const w = Math.max(1, mount.clientWidth);
          const h = Math.max(1, mount.clientHeight);
          let nextCore = selectVerticesInScreenShape(
            st.entries,
            st.camera,
            w,
            h,
            sd.tool === 'marquee'
              ? { kind: 'marquee', rect: { x0: sd.startX, y0: sd.startY, x1: sd.curX, y1: sd.curY } }
              : { kind: 'lasso', polygon: sd.poly },
            sd.mode,
            st.coreSelection
          );
          if (cfgRef.current.mirrorX && countCoreSelection(nextCore) > 0) {
            nextCore = mirrorCoreSelectionAcrossX(st.entries, nextCore);
          }
          st.coreSelection = nextCore;
          recomputeSoftWeights(cfgRef.current.softFalloff);
          const total = countCoreSelection(nextCore);
          showToast(
            total > 0
              ? `Selected ${total.toLocaleString()} vertices${cfgRef.current.mirrorX ? ' (mirrored)' : ''} — adjust Soften or switch to Grab (G)`
              : 'Selection cleared'
          );
        }
        return;
      }

      // Finish sculpt stroke or soft-selection move
      const s = st.stroke;
      if (!s.active) return;
      s.active = false;
      controls.enabled = true;
      if (s.modified && s.modifiedKeys.size > 0 && !st.detailSession) {
        const eff = Math.max(0.05, cfgRef.current.layerStrength);
        if (s.pendingSnapshot) {
          st.undoStack.push(s.pendingSnapshot);
          for (const rs of st.redoStack) disposeUndoSnapshotGeos(rs);
          st.redoStack = [];
          syncUndoFlags();
        }
        for (const key of s.modifiedKeys) {
          const entry = st.entries.find((e) => e.key === key);
          if (!entry) continue;
          const curPos = entry.mesh.geometry.attributes.position as THREE.BufferAttribute;
          let nextDelta: SculptMeshDelta | null = null;
          if (Math.abs(eff - 1) < 0.001) {
            nextDelta = extractSculptMeshDelta(
              entry.restPositions,
              curPos.array as Float32Array
            );
          } else {
            const normalized = new Float32Array(entry.restPositions.length);
            const arr = curPos.array as Float32Array;
            for (let i = 0; i < normalized.length; i++) {
              normalized[i] =
                entry.restPositions[i] + (arr[i] - entry.restPositions[i]) / eff;
            }
            nextDelta = extractSculptMeshDelta(entry.restPositions, normalized);
          }
          if (nextDelta) st.sculptData.deltas[key] = nextDelta;
          else delete st.sculptData.deltas[key];
        }
        st.sculptData.updatedAt = new Date().toISOString();
        setDirty(true);
      } else if (s.pendingSnapshot) {
        disposeUndoSnapshotGeos(s.pendingSnapshot);
      }
      s.pendingSnapshot = null;
      s.entry = null;
      s.targetMesh = null;
      s.grabWeights = undefined;
      s.isSelectionMove = false;
      s.modifiedKeys.clear();
    };

    const dom = renderer.domElement;
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', finishPointer);
    const preventCtx = (e: MouseEvent) => e.preventDefault();
    dom.addEventListener('contextmenu', preventCtx);

    requestRender();

    return () => {
      ro.disconnect();
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', finishPointer);
      window.removeEventListener('pointercancel', finishPointer);
      dom.removeEventListener('contextmenu', preventCtx);
      if (st.isSoftwareGl) window.clearTimeout(st.rafId);
      else cancelAnimationFrame(st.rafId);
      clearDetailSession(false);
      clearWireOverlays();
      clearVertexPoints();
      st.wireOverlayMat?.dispose();
      st.wireOverlayMat = null;
      st.vertexPointMat?.dispose();
      st.vertexPointMat = null;
      st.vertexDotTex?.dispose();
      st.vertexDotTex = null;
      for (const s of st.undoStack) disposeUndoSnapshotGeos(s);
      for (const s of st.redoStack) disposeUndoSnapshotGeos(s);
      st.undoStack = [];
      st.redoStack = [];
      if (st.subjectHolder) disposeGroupResources(st.subjectHolder);
      plinthGeo.dispose();
      plinthMat.dispose();
      shadowPlane.geometry.dispose();
      (shadowPlane.material as THREE.Material).dispose();
      floorShadowTex.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      (mirrorRing.geometry as THREE.BufferGeometry).dispose();
      (mirrorRing.material as THREE.Material).dispose();
      controls.dispose();
      envRT.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (dom.parentNode) dom.parentNode.removeChild(dom);
      st.renderer = null;
      st.scene = null;
      st.camera = null;
      st.controls = null;
      st.subjectHolder = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load selected Story item / saved asset / GLB / built-in starter asynchronously
  useEffect(() => {
    const st = stateRef.current;
    if (!st.subjectHolder || !st.camera || !st.controls || !activeTarget) return;

    const token = ++st.loadToken;
    clearDetailSession(false);
    clearWireOverlays();
    clearVertexPoints();
    st.coreSelection = new Map();
    st.softWeights = new Map();
    setSelectionCount(0);
    for (const s of st.undoStack) disposeUndoSnapshotGeos(s);
    for (const s of st.redoStack) disposeUndoSnapshotGeos(s);
    st.undoStack = [];
    st.redoStack = [];
    syncUndoFlags();

    const load = async () => {
      setBusyMessage(`Loading ${activeTarget.label}…`);
      try {
        const assetMeta = activeTarget.assetId
          ? store.customAssets.find((a) => a.id === activeTarget.assetId)
          : undefined;
        const storyItem = activeTarget.storyItemId
          ? storyItems.find((s) => s.id === activeTarget.storyItemId)
          : undefined;

        // Preload cached GLB binary if this target references a custom asset
        if (assetMeta && !assetMeta.characterRecipe && !assetMeta.objectRecipe) {
          if (!getCachedAssetSync(assetMeta.id)) {
            await loadCustomAssetToCache(assetMeta.id, assetMeta.category).catch(() => null);
          }
        }
        if (token !== st.loadToken || !st.subjectHolder || !st.camera || !st.controls) return;

        let builtRoot: THREE.Object3D | null = null;
        if (storyItem?.kind === 'character' && storyItem.actorTarget) {
          const runtime = instantiateStudioActor(
            {
              id: storyItem.id,
              label: storyItem.name,
              subtitle: storyItem.subtitle ?? '',
              category: storyItem.actorTarget.category,
              archetype: 'humanoid',
              target: storyItem.actorTarget,
            },
            store.currentProject ?? null,
            store.currentLevel ?? null,
            store.customAssets
          );
          if (runtime) {
            runtime.instance.setAction('idle', 0);
            runtime.instance.group.updateMatrixWorld(true);
            builtRoot = runtime.instance.group;
          }
        } else if (storyItem?.kind === 'object') {
          if (assetMeta && getCachedAssetSync(assetMeta.id)) {
            builtRoot = instantiateCustomModel(assetMeta.id, assetMeta)?.group ?? null;
          }
          if (!builtRoot) {
            builtRoot = buildEntityMesh(
              makeStoryPreviewLevelEntity(
                `sculpt_${storyItem.id}`,
                storyItem.name,
                storyItem.entityKind ?? 'treasure',
                storyItem.styleTint
              )
            );
          }
        } else if (assetMeta?.characterRecipe) {
          builtRoot = buildCharacterRigAndMesh(assetMeta.characterRecipe, 48, false, true).root;
        } else if (assetMeta?.objectRecipe) {
          builtRoot = buildObjectMakerSceneGroup(assetMeta.objectRecipe, false).root;
        } else if (assetMeta && getCachedAssetSync(assetMeta.id)) {
          builtRoot = instantiateCustomModel(assetMeta.id, assetMeta)?.group ?? null;
        } else if (activeTarget.starterKey === 'tree') {
          builtRoot = buildSculptStarterHeroTree();
        } else if (activeTarget.starterKey === 'boulder') {
          builtRoot = buildSculptStarterBoulder();
        }

        if (!builtRoot) {
          builtRoot = buildCharacterRigAndMesh(createDefaultCharacterDoc(), 48, false, true).root;
        }

        disposeGroupResources(st.subjectHolder);
        st.subjectHolder.clear();

        builtRoot.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(builtRoot);
        if (!box.isEmpty()) {
          builtRoot.position.y -= box.min.y;
        }
        st.subjectHolder.add(builtRoot);
        st.subjectHolder.updateMatrixWorld(true);

        const saved = assetMeta?.sculptData ?? storyItem?.sculptData;
        st.sculptData = saved
          ? {
              version: 1,
              targetKind: activeTarget.kind,
              layerVisible: saved.layerVisible ?? true,
              layerStrength: saved.layerStrength ?? 1,
              deltas: cloneDeltas(saved.deltas ?? {}),
              normalMaps: { ...(saved.normalMaps ?? {}) },
              extrudeOps:
                saved.extrudeOps?.map((o) => ({ ...o })) ??
                (activeTarget.kind === 'static' ? [] : undefined),
              bakedSubdivLevel: saved.bakedSubdivLevel,
              updatedAt: saved.updatedAt,
            }
          : createEmptySculptAssetData(activeTarget.kind);

        if (saved) {
          applySculptDataToObject(builtRoot, st.sculptData, st.renderer ?? undefined);
        }

        const entries = collectSculptableMeshes(builtRoot, !saved);
        st.entries = entries;

        const list = entries.map((e) => {
          const idx = e.mesh.geometry.index;
          const posAttr = e.mesh.geometry.attributes.position as THREE.BufferAttribute | undefined;
          const verts = posAttr?.count ?? 0;
          const tris = idx ? Math.floor(idx.count / 3) : Math.floor(verts / 3);
          return { key: e.key, label: e.mesh.name || e.key, tris, verts };
        });
        setMeshList(list);
        const largest = [...list].sort((a, b) => b.tris - a.tris)[0];
        setDetailPartKey(largest?.key ?? '');
        setLayerVisible(st.sculptData.layerVisible);
        setLayerStrength(st.sculptData.layerStrength);
        setHasBakedMap(Object.keys(st.sculptData.normalMaps).length > 0);
        setWorkMode('silhouette');
        setDirty(false);

        const framedBox = new THREE.Box3().setFromObject(st.subjectHolder);
        if (!framedBox.isEmpty()) {
          const center = framedBox.getCenter(new THREE.Vector3());
          const size = framedBox.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z, 0.8);
          const fov = THREE.MathUtils.degToRad(st.camera.fov);
          const dist = Math.max(1.5, Math.min(8.5, (maxDim * 0.72) / Math.tan(fov / 2)));
          st.controls.enableRotate = true;
          setLockedView(null);
          st.controls.target.copy(center);
          st.camera.position.set(
            center.x + dist * 0.48,
            center.y + size.y * 0.14,
            center.z + dist * 0.88
          );
          st.controls.update();
          setBrushSize(Math.max(0.05, Math.min(0.42, Number((maxDim * 0.085).toFixed(2)))));
        }

        applyShadingModeToSubject(shadingModeRef.current);
        rebuildVertexPointsRef.current();
        requestRender();
      } finally {
        if (token === st.loadToken) setBusyMessage(null);
      }
    };

    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTargetId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (
        ev.target instanceof HTMLInputElement ||
        ev.target instanceof HTMLTextAreaElement ||
        ev.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (ev.key === 'Escape') {
        onClose();
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        if (ev.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        handleRedo();
        return;
      }
      const k = ev.key.toLowerCase();
      if (ev.key === '[') {
        setBrushSize((r) => Math.max(0.03, Number((r - 0.025).toFixed(3))));
      } else if (ev.key === ']') {
        setBrushSize((r) => Math.min(0.6, Number((r + 0.025).toFixed(3))));
      } else if (k === 'h') {
        setDockCollapsed((c) => !c);
      } else if (k === 'g') {
        setActiveTool('grab');
      } else if (k === 'v') {
        setShowVertices((v) => !v);
      } else if (k === 'm') {
        setActiveTool('marquee');
      } else if (k === 'l') {
        setActiveTool('lasso');
      } else if (k === 'w') {
        setShadingMode((m) =>
          m === 'shaded' ? 'shadedWire' : m === 'shadedWire' ? 'wireframe' : 'shaded'
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleRedo, handleUndo, onClose]);

  const totalTriCount = useMemo(
    () => meshList.reduce((sum, m) => sum + m.tris, 0),
    [meshList]
  );
  const totalVertCount = useMemo(
    () => meshList.reduce((sum, m) => sum + m.verts, 0),
    [meshList]
  );

  const groupedTargets = useMemo(() => {
    const order: TargetOption['group'][] = [
      'Story Scene',
      'Characters',
      'Objects & Props',
      'Built-in Starters',
    ];
    const map: Record<string, TargetOption[]> = {};
    for (const grp of order) map[grp] = [];
    for (const o of targetOptions) {
      map[o.group].push(o);
    }
    return order.filter((g) => map[g].length > 0).map((g) => [g, map[g]] as const);
  }, [targetOptions]);

  const activeTris = detailActive ? detailTriCount : totalTriCount;
  const activeVerts = detailActive ? detailVertCount : totalVertCount;

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-[#1d2428] text-[#edf2f4] select-none overflow-hidden"
      role="dialog"
      aria-label="Sculpt Studio"
    >
      {/* Full-bleed isolated 3D viewport */}
      <div
        ref={mountRef}
        className={`absolute inset-0 ${
          activeTool === 'marquee' || activeTool === 'lasso'
            ? 'cursor-crosshair'
            : 'cursor-crosshair'
        }`}
        style={{ touchAction: 'none' }}
      />

      {/* Crisp 2D Marquee / Lasso selection overlay (pointer-events-none) */}
      <canvas
        ref={overlayCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none z-[5]"
      />

      {/* Top minimal studio header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#161c20]/95 border-b border-[#2e3a42]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-2 shrink-0 mr-1">
            <Sparkles size={15} className="text-[#f3c454]" />
            <span className="text-sm font-extrabold tracking-tight text-white">
              Sculpt Studio
            </span>
          </div>

          <select
            value={selectedTargetId}
            onChange={(e) => setSelectedTargetId(e.target.value)}
            className="h-8 max-w-[220px] rounded-lg bg-[#222b30] border border-[#3a4952] px-2.5 text-xs font-semibold text-[#edf2f4] focus:outline-none focus:border-[#38bdf8]"
            aria-label="Choose model to sculpt"
          >
            {groupedTargets.map(([grp, list]) => (
              <optgroup key={grp} label={grp}>
                {list.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>

          {activeStoryCharacter && (
            <button
              type="button"
              onClick={handleImportFromStory}
              {...hoverBind('importStory')}
              className="h-8 px-2.5 rounded-lg bg-[#222b30] border border-[#3a4952] hover:bg-[#2c3840] text-[11px] font-bold text-[#d5e4ec] flex items-center gap-1.5 shrink-0"
            >
              <Import size={13} className="text-[#38bdf8]" />
              <span className="hidden lg:inline">Import from Story</span>
            </button>
          )}

          <span
            className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              isStatic
                ? 'bg-[#173028] border-[#2b6b53] text-[#6ee7b7]'
                : 'bg-[#2f2818] border-[#6e5624] text-[#f6d57a]'
            }`}
          >
            {isStatic ? <Sparkles size={11} /> : <Lock size={11} />}
            {isStatic ? 'Static · Extrude Ready' : 'Rigged · Protected'}
          </span>

          {/* Work mode toggle */}
          <div className="flex items-center p-0.5 rounded-lg bg-[#222b30] border border-[#36444d]">
            <button
              type="button"
              onClick={() => {
                clearDetailSession(true);
                setWorkMode('silhouette');
              }}
              {...hoverBind('silhouetteMode')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors ${
                workMode === 'silhouette'
                  ? 'bg-[#38bdf8] text-[#0c1a22]'
                  : 'text-[#a5b4bc] hover:text-white'
              }`}
            >
              Silhouette
            </button>
            <button
              type="button"
              onClick={() => setWorkMode('detail')}
              {...hoverBind('detailMode')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors flex items-center gap-1 ${
                workMode === 'detail'
                  ? 'bg-[#f3c454] text-[#1f1908]'
                  : 'text-[#a5b4bc] hover:text-white'
              }`}
            >
              <Layers size={11} />
              Fine Detail
              {hasBakedMap && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
            </button>
          </div>

          {/* Shading cycle: Shaded → Shaded + Wire → Wireframe Only */}
          <button
            type="button"
            onClick={() =>
              setShadingMode((m) =>
                m === 'shaded' ? 'shadedWire' : m === 'shadedWire' ? 'wireframe' : 'shaded'
              )
            }
            {...hoverBind('shadingMode')}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 transition-colors shrink-0 ${
              shadingMode === 'wireframe'
                ? 'bg-[#38bdf8]/25 border-[#38bdf8] text-[#dff4ff]'
                : shadingMode === 'shadedWire'
                ? 'bg-[#2a3b45] border-[#5aa9cf] text-[#bfe9ff]'
                : 'bg-[#222b30] border-[#36444d] text-[#b4c5cd] hover:text-white hover:bg-[#2b363d]'
            }`}
          >
            <Grid3x3 size={13} />
            <span className="hidden md:inline">
              {shadingMode === 'shaded'
                ? 'Shaded'
                : shadingMode === 'shadedWire'
                ? 'Shaded + Wire'
                : 'Wireframe'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canSyncOrSave && (
            <button
              type="button"
              onClick={handleSyncToStory}
              {...hoverBind('syncStory')}
              className={`h-8 px-3 rounded-lg text-xs font-extrabold flex items-center gap-1.5 border transition-colors ${
                dirty
                  ? 'bg-[#2bb673] border-[#38d388] text-[#082115] hover:bg-[#35c880]'
                  : 'bg-[#222b30] border-[#3a4952] text-[#d5e0e5] hover:bg-[#2c373e]'
              }`}
            >
              {activeStoryItem ? (
                <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
              ) : (
                <Save size={13} />
              )}
              <span>{activeStoryItem ? 'Sync' : dirty ? 'Save Layer' : 'Saved'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExportGlb}
            disabled={isExporting}
            {...hoverBind('exportGlb')}
            className="h-8 px-3 rounded-lg bg-[#222b30] border border-[#3a4952] hover:bg-[#2c373e] text-xs font-bold text-[#edf2f4] flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download size={13} />
            <span className="hidden md:inline">{isExporting ? 'Exporting…' : 'Export GLB'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-lg bg-[#222b30] border border-[#3a4952] hover:bg-[#35424a] flex items-center justify-center text-[#c9d6dc]"
            aria-label="Close Sculpt Studio"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Viewport overlay bar: compact Info readout (left) + Locked Views (right) */}
      <div className="pointer-events-none relative z-10 flex items-start justify-between gap-3 px-4 pt-3">
        {/* Small quiet contextual info readout */}
        <div className="px-3 py-1.5 rounded-lg bg-[#161c20]/90 border border-[#2d3940] text-[11px] font-semibold text-[#bfd0d8] flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
          <span className="text-white font-bold">{toolDisplayLabel(activeTool)}</span>
          <span className="text-[#455661]">·</span>
          <span>
            <span className="text-[#8ba0ac]">Verts </span>
            {activeVerts.toLocaleString()}
          </span>
          <span>
            <span className="text-[#8ba0ac]">Polys </span>
            {activeTris.toLocaleString()}
          </span>
          {selectionCount > 0 && (
            <>
              <span className="text-[#455661]">·</span>
              <span className="text-[#f3c454] font-bold">
                Sel {selectionCount.toLocaleString()}
              </span>
            </>
          )}
        </div>

        {/* Locked orthographic view buttons + Tips toggle */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div
            className="flex items-center p-0.5 rounded-lg bg-[#161c20]/95 border border-[#2e3b43] shadow-lg"
            {...hoverBind('viewLock')}
          >
            {LOCKED_VIEWS.map((v) => {
              const active = lockedView === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => handleSelectLockedView(v.id)}
                  title={
                    active
                      ? `${v.label} view locked — click again to unlock orbit`
                      : `Snap & lock ${v.label} view`
                  }
                  aria-pressed={active}
                  className={`h-7 px-2 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors ${
                    active
                      ? 'bg-[#38bdf8] text-[#081922]'
                      : 'text-[#aebfc8] hover:text-white hover:bg-[#232d33]'
                  }`}
                >
                  {active && <Lock size={10} />}
                  {v.label}
                </button>
              );
            })}
            {lockedView && (
              <button
                type="button"
                onClick={() => {
                  if (stateRef.current.controls) {
                    stateRef.current.controls.enableRotate = true;
                  }
                  setLockedView(null);
                }}
                title="Unlock free 3D orbit"
                className="h-7 w-7 rounded-md flex items-center justify-center text-[#f3c454] hover:bg-[#232d33]"
                aria-label="Unlock view"
              >
                <Unlock size={12} />
              </button>
            )}
          </div>

          <div className="p-0.5 rounded-lg bg-[#161c20]/95 border border-[#2e3b43] shadow-lg">
            <ShowTipsToggleButton
              active={showTips}
              onToggle={() => {
                toggleShowTips();
                setHoveredHelpId(null);
              }}
              variant="sculpt"
              {...hoverBind('showTips')}
            />
          </div>
        </div>
      </div>

      {/* Subtle floating toast / busy pill */}
      {(busyMessage || toast) && (
        <div className="pointer-events-none relative z-20 flex justify-center mt-2 px-4">
          <div className="px-3.5 py-1.5 rounded-full bg-[#161c20]/95 border border-[#3a4952] text-xs font-semibold text-[#edf2f4] shadow-lg">
            {busyMessage ?? toast}
          </div>
        </div>
      )}

      {/* Spacer pushes help card + unified dock to bottom */}
      <div className="flex-1 pointer-events-none" />

      {/* Generous, easy-to-read hover info card (appears only while hovering a tool & Tips enabled) */}
      {activeHelp && (
        <div className="pointer-events-none relative z-20 px-4 mb-2.5 flex justify-center">
          <ToolHoverHelpCard entry={activeHelp} />
        </div>
      )}

      {/* Quiet bottom-left control hint */}
      {!dockCollapsed && (
        <div className="pointer-events-none relative z-10 px-4 pb-1.5 flex items-center justify-between text-[11px] font-medium text-[#9fb0b9]">
          <span>
            {showTips ? 'Hover any tool for details · ' : ''}Drag mesh to sculpt · M marquee · L lasso · V vertices · W shading · H hides UI
          </span>
          {detailActive && (
            <span className="text-[#f3c454] font-bold tabular-nums">
              Detail copy · {detailTriCount.toLocaleString()} tris
            </span>
          )}
        </div>
      )}

      {/* Unified collapsible bottom studio dock */}
      <div className="relative z-10 px-3 pb-3 flex justify-center">
        {dockCollapsed ? (
          <button
            type="button"
            onClick={() => setDockCollapsed(false)}
            className="h-9 px-4 rounded-full bg-[#161c20]/95 border border-[#3a4952] hover:bg-[#222b30] text-xs font-bold text-[#edf2f4] flex items-center gap-2 shadow-lg"
          >
            <ChevronUp size={14} />
            Show Sculpt Controls (H)
          </button>
        ) : (
          <div className="w-full max-w-[1120px] rounded-2xl bg-[#161c20]/95 border border-[#313f47] shadow-2xl px-3.5 py-2.5 flex flex-col gap-2">
            {/* Contextual Soft Selection bar (appears ONLY when vertices are selected) */}
            {selectionCount > 0 && !detailActive && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#29353c]">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[11px] font-extrabold text-[#f3c454] tabular-nums">
                    {selectionCount.toLocaleString()} verts selected
                  </span>
                  <label
                    className="flex items-center gap-2 text-[11px] font-semibold text-[#bfd0d8]"
                    {...hoverBind('softFalloff')}
                  >
                    <span className="text-[#91a4ae]">Soften / Grow</span>
                    <input
                      type="range"
                      min={0}
                      max={0.6}
                      step={0.01}
                      value={softFalloff}
                      onChange={(e) => setSoftFalloff(Number(e.target.value))}
                      className="w-28 accent-[#f3c454]"
                    />
                    <span className="w-10 tabular-nums text-right text-white">
                      {softFalloff.toFixed(2)}m
                    </span>
                  </label>
                  <span className="hidden lg:inline text-[11px] text-[#8fa3ae]">
                    Switch to Grab (G) to pull softly
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleMirrorSelection}
                    {...hoverBind('mirrorSel')}
                    className="h-6 px-2.5 rounded-md bg-[#222b30] hover:bg-[#2a3b45] border border-[#3a4952] text-[11px] font-bold text-[#7dd3fc] flex items-center gap-1"
                  >
                    <FlipHorizontal2 size={11} />
                    Mirror
                  </button>
                  <button
                    type="button"
                    onClick={handleInvertSelection}
                    {...hoverBind('invertSel')}
                    className="h-6 px-2.5 rounded-md bg-[#222b30] hover:bg-[#2d3940] border border-[#3a4952] text-[11px] font-bold text-[#d2dfe5]"
                  >
                    Invert
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    {...hoverBind('clearSel')}
                    className="h-6 px-2.5 rounded-md bg-[#222b30] hover:bg-[#3a2828] border border-[#3a4952] text-[11px] font-bold text-[#d2dfe5]"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {/* Contextual Fine Detail bar */}
            {workMode === 'detail' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#29353c]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#f3c454]">
                    Detail Part
                  </span>
                  <select
                    value={detailPartKey}
                    onChange={(e) => {
                      clearDetailSession(true);
                      setDetailPartKey(e.target.value);
                    }}
                    className="h-7 rounded-md bg-[#222b30] border border-[#3a4952] px-2 text-[11px] font-semibold text-[#edf2f4]"
                  >
                    {meshList.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label} ({m.tris.toLocaleString()} tris)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  {!detailActive ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleStartDetailSubdiv(1)}
                        className="h-7 px-2.5 rounded-md bg-[#24323a] hover:bg-[#2e404a] border border-[#3c505b] text-[11px] font-bold text-white"
                      >
                        Subdivide 1×
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartDetailSubdiv(2)}
                        className="h-7 px-2.5 rounded-md bg-[#24323a] hover:bg-[#2e404a] border border-[#3c505b] text-[11px] font-bold text-white"
                      >
                        Subdivide 2×
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="text-[11px] text-[#a5b4bc] font-semibold hidden sm:inline">
                        Level {subdivLevel}×
                      </span>
                      <button
                        type="button"
                        onClick={() => clearDetailSession(true)}
                        className="h-7 px-2.5 rounded-md bg-[#222b30] hover:bg-[#2e3a42] border border-[#3a4952] text-[11px] font-bold text-[#c7d5dc]"
                      >
                        Discard Copy
                      </button>
                      <button
                        type="button"
                        onClick={handleBakeDetailNormal}
                        className="h-7 px-3 rounded-md bg-[#f3c454] hover:bg-[#ffd26a] text-[11px] font-extrabold text-[#1f1908] flex items-center gap-1"
                      >
                        <Sparkles size={11} />
                        Bake → Normal Map
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Row 1: Sculpt brushes + Vertex Select tools + Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {BRUSHES.map((b) => {
                  const locked = Boolean(b.staticOnly && (!isStatic || detailActive));
                  const active = activeTool === b.id && !locked;
                  const Icon = b.Icon;
                  const helpId: SculptHelpId =
                    b.id === 'extrude' && !isStatic ? 'extrudeLocked' : b.id;
                  return (
                    <span key={b.id} className="inline-flex" {...hoverBind(helpId)}>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => setActiveTool(b.id)}
                        className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-bold border transition-colors ${
                          active
                            ? b.id === 'extrude'
                              ? 'bg-[#2bb673] border-[#42d68d] text-[#072114]'
                              : 'bg-[#38bdf8] border-[#6bd0fc] text-[#081922]'
                            : locked
                            ? 'bg-[#1c2327] border-[#293238] text-[#61727c] cursor-not-allowed'
                            : 'bg-[#222b30] border-[#334149] text-[#d2dfe5] hover:bg-[#2b373e]'
                        }`}
                      >
                        {locked ? <Lock size={12} /> : <Icon size={13} />}
                        <span>{b.label}</span>
                      </button>
                    </span>
                  );
                })}

                <div className="w-px h-5 bg-[#33424b] mx-1 hidden sm:block" />

                {/* Vertex reveal + Marquee + Lasso */}
                <button
                  type="button"
                  onClick={() => setShowVertices((v) => !v)}
                  aria-pressed={showVertices}
                  {...hoverBind('vertices')}
                  className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-bold border transition-colors ${
                    showVertices
                      ? 'bg-[#f3c454]/20 border-[#f3c454] text-[#fce08b]'
                      : 'bg-[#222b30] border-[#334149] text-[#d2dfe5] hover:bg-[#2b373e]'
                  }`}
                >
                  <CircleDot size={13} />
                  <span>Vertices</span>
                </button>

                <span className="inline-flex" {...hoverBind('marquee')}>
                  <button
                    type="button"
                    disabled={detailActive}
                    onClick={() => setActiveTool('marquee')}
                    className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-bold border transition-colors disabled:opacity-40 ${
                      activeTool === 'marquee'
                        ? 'bg-[#f3c454] border-[#ffd470] text-[#1f1908]'
                        : 'bg-[#222b30] border-[#334149] text-[#d2dfe5] hover:bg-[#2b373e]'
                    }`}
                  >
                    <BoxSelect size={13} />
                    <span>Marquee</span>
                  </button>
                </span>

                <span className="inline-flex" {...hoverBind('lasso')}>
                  <button
                    type="button"
                    disabled={detailActive}
                    onClick={() => setActiveTool('lasso')}
                    className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-xs font-bold border transition-colors disabled:opacity-40 ${
                      activeTool === 'lasso'
                        ? 'bg-[#f3c454] border-[#ffd470] text-[#1f1908]'
                        : 'bg-[#222b30] border-[#334149] text-[#d2dfe5] hover:bg-[#2b373e]'
                    }`}
                  >
                    <Lasso size={13} />
                    <span>Lasso</span>
                  </button>
                </span>
              </div>

              <div className="flex items-center gap-1">
                <span className="inline-flex" {...hoverBind('undo')}>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={!canUndo}
                    aria-label="Undo"
                    className="h-8 w-8 rounded-lg bg-[#222b30] border border-[#334149] hover:bg-[#2c3840] disabled:opacity-35 flex items-center justify-center"
                  >
                    <Undo2 size={14} />
                  </button>
                </span>
                <span className="inline-flex" {...hoverBind('redo')}>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={!canRedo}
                    aria-label="Redo"
                    className="h-8 w-8 rounded-lg bg-[#222b30] border border-[#334149] hover:bg-[#2c3840] disabled:opacity-35 flex items-center justify-center"
                  >
                    <Redo2 size={14} />
                  </button>
                </span>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset sculpt layer"
                  {...hoverBind('reset')}
                  className="h-8 w-8 rounded-lg bg-[#222b30] border border-[#334149] hover:bg-[#3a2828] hover:border-[#6e4141] flex items-center justify-center"
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setDockCollapsed(true)}
                  aria-label="Hide controls"
                  {...hoverBind('hideUi')}
                  className="h-8 w-8 rounded-lg bg-[#222b30] border border-[#334149] hover:bg-[#2c3840] flex items-center justify-center"
                >
                  <ChevronDown size={14} />
                </button>
              </div>
            </div>

            {/* Row 2: Brush tuning + Symmetry + Layer compare */}
            <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 pt-1.5 border-t border-[#253037] text-[11px] font-semibold text-[#bfd0d8]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex items-center gap-2" {...hoverBind('brushSize')}>
                  <span className="text-[#91a4ae]">Size</span>
                  <input
                    type="range"
                    min={0.03}
                    max={0.55}
                    step={0.01}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-24 accent-[#38bdf8]"
                  />
                  <span className="w-8 tabular-nums text-right text-white">
                    {Math.round(brushSize * 100)}
                  </span>
                </label>

                {activeTool === 'extrude' && isStatic ? (
                  <label className="flex items-center gap-2" {...hoverBind('extrudeDepth')}>
                    <span className="text-[#6ee7b7]">Depth</span>
                    <input
                      type="range"
                      min={0.04}
                      max={0.35}
                      step={0.01}
                      value={extrudeAmount}
                      onChange={(e) => setExtrudeAmount(Number(e.target.value))}
                      className="w-24 accent-[#34d399]"
                    />
                    <span className="w-9 tabular-nums text-right text-white">
                      {extrudeAmount.toFixed(2)}m
                    </span>
                  </label>
                ) : (
                  <label className="flex items-center gap-2" {...hoverBind('brushStrength')}>
                    <span className="text-[#91a4ae]">Strength</span>
                    <input
                      type="range"
                      min={0.08}
                      max={1}
                      step={0.02}
                      value={brushStrength}
                      onChange={(e) => setBrushStrength(Number(e.target.value))}
                      className="w-24 accent-[#38bdf8]"
                    />
                    <span className="w-8 tabular-nums text-right text-white">
                      {Math.round(brushStrength * 100)}%
                    </span>
                  </label>
                )}

                <button
                  type="button"
                  onClick={() => setInvertBrush((v) => !v)}
                  {...hoverBind('invertBrush')}
                  className={`h-6 px-2 rounded-md border text-[11px] font-bold transition-colors ${
                    invertBrush
                      ? 'bg-[#fb923c]/20 border-[#fb923c] text-[#fdba74]'
                      : 'bg-[#222b30] border-[#334149] text-[#b4c5cd] hover:text-white'
                  }`}
                >
                  Invert
                </button>

                <button
                  type="button"
                  onClick={() => setMirrorX((v) => !v)}
                  {...hoverBind('mirrorX')}
                  className={`h-6 px-2 rounded-md border text-[11px] font-bold flex items-center gap-1 transition-colors ${
                    mirrorX
                      ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#7dd3fc]'
                      : 'bg-[#222b30] border-[#334149] text-[#b4c5cd] hover:text-white'
                  }`}
                >
                  <FlipHorizontal2 size={12} />
                  Mirror X
                </button>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setLayerVisible((v) => !v)}
                  {...hoverBind('layerVisible')}
                  className={`h-6 px-2 rounded-md border text-[11px] font-bold flex items-center gap-1 transition-colors ${
                    layerVisible
                      ? 'bg-[#222b30] border-[#3a4952] text-[#edf2f4]'
                      : 'bg-[#3a2f18] border-[#785e22] text-[#f6d57a]'
                  }`}
                >
                  {layerVisible ? <Eye size={12} /> : <EyeOff size={12} />}
                  {layerVisible ? 'Sculpt On' : 'Original'}
                </button>

                <label className="flex items-center gap-2" {...hoverBind('layerStrength')}>
                  <span className="text-[#91a4ae]">Layer</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={layerStrength}
                    onChange={(e) => setLayerStrength(Number(e.target.value))}
                    className="w-20 accent-[#f3c454]"
                  />
                  <span className="w-8 tabular-nums text-right text-white">
                    {Math.round(layerStrength * 100)}%
                  </span>
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
