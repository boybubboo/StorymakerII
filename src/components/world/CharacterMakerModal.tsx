import { AssetThumbnail } from '../ui/AssetThumbnail';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type {
  WebGPURenderer,
} from 'three/webgpu';
import {
  OrbitControls,
} from 'three/addons/controls/OrbitControls.js';
import { attachCursorMagnify } from '../../three/cursorMagnify';
import {
  cloneSculptAssetData,
  exportSculptedGroupToGlb,
} from '../../three/sculpt/sculptEngine';
import {
  CharacterSculptSession,
  type CharacterSculptPartInfo,
  type CharacterSculptShadingMode,
  type CharacterSculptToolId,
} from '../../three/sculpt/characterSculptSession';
import {
  CharacterSculptInspector,
  type SculptInteractionTool,
  type SculptLockedViewId,
} from './characterMaker/CharacterSculptInspector';
import {
  createEmptySculptAssetData,
  hasSculptEdits,
  type SculptAssetData,
  type SculptWorkMode,
} from '../../types/sculpt';
import {
  Bone,
  Camera,
  Check,
  ChevronDown,
  Clapperboard,
  Dices,
  Download,
  Eye,
  FolderOpen,
  Hand,
  Layers,
  Paintbrush,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
  User,
  X,
  Pencil,
} from 'lucide-react';
import {
  CharacterSketchModal,
} from '../character/CharacterSketchModal';
import {
  requestOpenContextualAiModal,
  useRegisterStudioAiBridge,
} from '../../ai/studioBridge';
import {
  sanitizeCharacterMakerResult,
} from '../../ai/aiAppliers';
import type {
  CharacterMakerStoryContext,
  MakerStore,
} from '../../store/useMakerStore';
import { doesStorySceneContainCustomAsset } from '../../utils/storySync';
import {
  applyHumanoidStyleToDoc,
  buildAndExportCharacterDocToGlb,
  buildCharacterRigAndMesh,
  CHARACTER_PRESETS,
  createCharacterPresetDoc,
  createDefaultCharacterDoc,
  createDefaultSurfaceCoat,
  computeCharacterMakerRigSettings,
  resolveCharacterExtras,
  type BuiltCharacterAsset,
} from '../../three/characterMakerBuilder';
import {
  createCharacterSegmentOverlay,
  type CharacterSegmentOverlayController,
} from '../../three/characters/characterSegmentOverlay';
import {
  hasSavedCharacterSpeciesDefault,
  hasSavedRealisticHumanoidDefault,
  hasSavedStylizedHumanoidDefault,
  resetCharacterSpeciesDefault,
  resetRealisticHumanoidDefault,
  resetStylizedHumanoidDefault,
  saveCharacterSpeciesDefault,
  saveRealisticHumanoidDefault,
  saveStylizedHumanoidDefault,
  useDefaultCharacterPresetsVersion,
} from '../../utils/vaults/defaultCharacterPresets';
import {
  useCustomHairPresets,
} from '../../utils/vaults/customHairPresets';
import {
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
  setupSceneEnvironment,
} from '../../three/islandScene';
import {
  createDefaultRigSettings,
  inspectModelSkeleton,
  ProceduralRigController,
} from '../../three/animation/proceduralRigAnimator';
import {
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
  regenerateCustomAssetThumbnail,
  type CustomModelInstance,
} from '../../three/rendering/gltfAssetManager';
import { getAssetBlob } from '../../utils/vaults/assetVault';
import {
  isWebGPUFallbackAdapter,
} from '../../three/rendering/webglUtils';
import {
  applyVertexPaintStrokesToObject,
  generateOrganicDappleStroke,
  prepareObjectForVertexPainting,
  resetObjectVertexPaint,
  type VertexPaintBrushSettings,
} from '../../three/rendering/vertexPainter';
import {
  MakerVertexPaintSession,
} from '../../three/rendering/vertexPaintViewportHelper';
import {
  applyFurDensityHeatmapPreview,
  clearFurDensityHeatmapPreview,
  MakerFurDensityPaintSession,
  type FurDensityBrushSettings,
} from '../../three/rendering/furDensityPainter';
import {
  FACE_SCULPT_GROUPS,
  FaceSculptHandleSession,
  type FaceSculptActiveFeedback,
  type FaceSculptGroupId,
} from '../../three/characterMaker/faceSculptHandles';
import {
  VertexPaintInspector,
} from './VertexPaintInspector';
import {
  applyPbrTextureToObject3D,
  CreatureTextureModal,
  type CreatureTextureSettings,
} from '../character/CreatureTextureModal';
import { HumanoidSilhouettePicker } from './characterMaker/HumanoidSilhouettePicker';
import {
  mountCharacterMakerWardrobe,
  type CharacterMakerWardrobeHandle,
} from '../../three/clothing/conformingGarmentBuilder';
import type {
  CharacterBodyPartKey,
  CharacterEarStyle,
  CharacterHandStyle,
  CharacterMakerDoc,
  CharacterMuzzleConfig,
  CharacterPresetId,
  CharacterFurDensityStamp,
  CharacterTailStyle,
  CustomAssetMeta,
  CustomClipSlot,
  VertexPaintStroke,
} from '../../types/maker';
import { InspectorTab, PreviewAnimMode, CameraPreset, BODY_PART_ITEMS, ANIM_OPTIONS } from './characterMaker/constants';
import { applyMainBodyColor, getLimbProfile, setLimbProfile } from './characterMaker/helpers';
import { BrowRidgeToolSection, createSliderRowRenderer, renderColorRowControl } from './characterMaker/uiControls';
import { BodyTab } from './characterMaker/tabs/BodyTab';
import { LimbsTab } from './characterMaker/tabs/LimbsTab';
import { ExtrasTab } from './characterMaker/tabs/ExtrasTab';
import { CoatTab } from './characterMaker/tabs/CoatTab';
import { EyesFaceTab } from './characterMaker/tabs/EyesFaceTab';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from './DrawnWorldIcons';

export interface CharacterMakerModalProps {
  store: MakerStore;
  initialAssetId?: string | null;
  storyContext?: CharacterMakerStoryContext | null;
  embedded?: boolean;
  onClose: () => void;
}

interface CharacterHistoryEntry {
  doc: CharacterMakerDoc;
  paintStrokes: VertexPaintStroke[];
  sculptData: SculptAssetData | null;
  textureSettings: CreatureTextureSettings;
  textureDirty: boolean;
  charName: string;
  coalesceKey?: string;
  recordedAtMs?: number;
}

const MAX_CHAR_MAKER_HISTORY = 40;

export const CharacterMakerModal: React.FC<CharacterMakerModalProps> = ({
  store,
  initialAssetId = null,
  storyContext = null,
  embedded = false,
  onClose,
}) => {
  const [editingAssetId, setEditingAssetId] = useState<string | null>(initialAssetId);
  const editingAsset = useMemo(
    () => (editingAssetId ? store.customAssets.find((a) => a.id === editingAssetId) ?? null : null),
    [editingAssetId, store.customAssets]
  );
  const isImportedGlbMode = Boolean(editingAsset && !editingAsset.characterRecipe);
  const [charName, setCharName] = useState<string>(storyContext?.itemName || 'Stylized Humanoid');
  const [doc, setDoc] = useState<CharacterMakerDoc>(() => createCharacterPresetDoc('stylizedHumanoid'));
  const [showingSketchModal, setShowingSketchModal] = useState<boolean>(false);
  const [undoStack, setUndoStack] = useState<CharacterHistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<CharacterHistoryEntry[]>([]);
  const docRef = useRef<CharacterMakerDoc>(doc);
  docRef.current = doc;
  const charNameRef = useRef<string>(charName);
  charNameRef.current = charName;
  const undoStackRef = useRef<CharacterHistoryEntry[]>([]);
  const redoStackRef = useRef<CharacterHistoryEntry[]>([]);
  const gestureSeqRef = useRef(0);
  const activeSliderKeyRef = useRef<string | null>(null);
  const faceDragKeyRef = useRef<string | null>(null);

  const [activePart, setActivePart] = useState<CharacterBodyPartKey>('upperLeg');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>(() => {
    if (initialAssetId) {
      const found = store.customAssets.find((a) => a.id === initialAssetId);
      if (found && !found.characterRecipe) return 'meshSculpt';
    }
    return 'body';
  });
  const [sculptData, setSculptData] = useState<SculptAssetData | null>(() => {
    if (initialAssetId) {
      const found = store.customAssets.find((a) => a.id === initialAssetId);
      if (found?.sculptData) return cloneSculptAssetData(found.sculptData);
    }
    return null;
  });
  const sculptDataRef = useRef<SculptAssetData | null>(sculptData);
  sculptDataRef.current = sculptData;
  const [sculptInteractionTool, setSculptInteractionTool] = useState<SculptInteractionTool>('sculpt');
  const [sculptWorkMode, setSculptWorkMode] = useState<SculptWorkMode>('silhouette');
  const [sculptActiveTool, setSculptActiveTool] = useState<CharacterSculptToolId>('grab');
  const [sculptBrushSize, setSculptBrushSize] = useState(0.16);
  const [sculptBrushStrength, setSculptBrushStrength] = useState(0.55);
  const [sculptMirrorX, setSculptMirrorX] = useState(true);
  const [sculptInvertBrush, setSculptInvertBrush] = useState(false);
  const [sculptShowVertices, setSculptShowVertices] = useState(false);
  const [sculptShadingMode, setSculptShadingMode] = useState<CharacterSculptShadingMode>('shaded');
  const [sculptClayPreview, setSculptClayPreview] = useState(false);
  const [sculptSoftFalloff, setSculptSoftFalloff] = useState(0.16);
  const [sculptSelectionCount, setSculptSelectionCount] = useState(0);
  const [sculptPartList, setSculptPartList] = useState<CharacterSculptPartInfo[]>([]);
  const [sculptDetailPartKey, setSculptDetailPartKey] = useState('');
  const [sculptDetailActive, setSculptDetailActive] = useState(false);
  const [sculptDetailTriCount, setSculptDetailTriCount] = useState(0);
  const [sculptSubdivLevel, setSculptSubdivLevel] = useState<1 | 2>(1);
  const [sculptLockedView, setSculptLockedView] = useState<SculptLockedViewId | null>(null);
  const sculptOverlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const customHairPresets = useCustomHairPresets();
  const [hairEditSide, setHairEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [facialHairSubTab, setFacialHairSubTab] = useState<'mustache' | 'beard' | 'sideburns' | 'stubble'>('mustache');
  const [mustacheEditSide, setMustacheEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [eyeEditSide, setEyeEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [browRidgeEditSide, setBrowRidgeEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [eyebrowEditSide, setEyebrowEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [mouthEditSide, setMouthEditSide] = useState<'both' | 'left' | 'right'>('both');
  const [saveHairOpen, setSaveHairOpen] = useState(false);
  const [customHairName, setCustomHairName] = useState('');
  const [animMode, setAnimMode] = useState<PreviewAnimMode>('idle');
  const [paintStrokes, setPaintStrokes] = useState<VertexPaintStroke[]>(
    () => (doc.vertexPaintStrokes ? JSON.parse(JSON.stringify(doc.vertexPaintStrokes)) : [])
  );
  const [paintRedoStack, setPaintRedoStack] = useState<VertexPaintStroke[]>([]);
  const [paintTool, setPaintTool] = useState<'paint' | 'orbit'>('paint');
  const [spaceOrbiting, setSpaceOrbiting] = useState(false);
  const [paintBrush, setPaintBrush] = useState<VertexPaintBrushSettings>({
    mode: 'paint',
    target: 'all',
    radius: 0.22,
    opacity: 0.72,
    softness: 0.45,
    color: '#7C5CFF',
    hueShift: 0,
    saturationShift: 0,
    valueShift: 0,
    hueJitter: 18,
  });
  const paintStrokesRef = useRef<VertexPaintStroke[]>(paintStrokes);
  const [textureModalOpen, setTextureModalOpen] = useState(false);
  const [selectedExtremity, setSelectedExtremity] = useState<'hands' | 'feet' | null>(null);
  const [textureSettings, setTextureSettings] = useState<CreatureTextureSettings>(() => ({
    color: doc.head.color || '#F2C6A0',
    customColorDataUrl: null,
    roughness: 0.64,
    metalness: 0.0,
    emissiveGlow: 0.0,
    bumpPreset: 'smooth',
    bumpDepth: 0.048,
    customBumpDataUrl: null,
  }));
  const textureSettingsRef = useRef(textureSettings);
  textureSettingsRef.current = textureSettings;
  const textureDirtyRef = useRef(false);

  useEffect(() => {
    if (!textureDirtyRef.current) return;
    applyPbrTextureToObject3D(studioRef.current?.charHolder, textureSettings);
  }, [textureSettings]);
  paintStrokesRef.current = paintStrokes;

  const [densityPaintActive, setDensityPaintActive] = useState(false);
  const [densityPaintTool, setDensityPaintTool] = useState<'paint' | 'orbit'>('paint');
  const [densityHeatmapVisible, setDensityHeatmapVisible] = useState(true);
  const [densityRedoStack, setDensityRedoStack] = useState<CharacterFurDensityStamp[]>([]);
  const [densityBrush, setDensityBrush] = useState<FurDensityBrushSettings>({
    mode: 'add',
    radius: 0.13,
    strength: 0.58,
    mirrorX: true,
    color: '#FFF8EB',
  });
  const [faceSculptPinsActive, setFaceSculptPinsActive] = useState(false);
  const [faceSculptFeedback, setFaceSculptFeedback] = useState<FaceSculptActiveFeedback | null>(null);
  const [faceSculptGroupFilter, setFaceSculptGroupFilter] = useState<FaceSculptGroupId | null>(null);
  const [hoveredLegendGroup, setHoveredLegendGroup] = useState<FaceSculptGroupId | null>(null);

  const isFurCoatMode = Boolean(
    doc.surfaceCoat?.mode &&
      (doc.surfaceCoat.mode.startsWith('fur') || doc.surfaceCoat.mode.startsWith('feathers'))
  );
  const isDensityBrushActive =
    inspectorTab === 'coat' && isFurCoatMode && densityPaintActive && densityPaintTool === 'paint';

  const [showSkeleton, setShowSkeleton] = useState(false);
  const [showPartHighlights, setShowPartHighlights] = useState(true);
  const [crispResMode, setCrispResMode] = useState(true);
  const [isSliderActive, setIsSliderActive] = useState(false);
  const [previewHeldObject, setPreviewHeldObject] = useState(false);
  const lastBuiltStructureKeyRef = useRef<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset | null>('fullBody');
  const [cameraNonce, setCameraNonce] = useState(0);
  const initialCamAppliedRef = useRef(false);
  const pendingFocusPartRef = useRef<CharacterBodyPartKey | null>(null);
  const [showLoadMenu, setShowLoadMenu] = useState(false);
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showViewPopover, setShowViewPopover] = useState(false);
  const [showPosePopover, setShowPosePopover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirtySinceSync, setDirtySinceSync] = useState(false);
  const [autoSyncStory, setAutoSyncStory] = useState<boolean>(() => Boolean(storyContext));
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [, setMeshStats] = useState<{ verts: number; tris: number; bones: number }>({
    verts: 0,
    tris: 0,
    bones: 0,
  });

  const flashToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const savedCharacters = useMemo(
    () => store.customAssets.filter((a) => a.category === 'character'),
    [store.customAssets]
  );

  const captureHistoryEntry = useCallback((): CharacterHistoryEntry => {
    return {
      doc: JSON.parse(JSON.stringify(docRef.current)) as CharacterMakerDoc,
      paintStrokes: JSON.parse(JSON.stringify(paintStrokesRef.current)) as VertexPaintStroke[],
      sculptData: cloneSculptAssetData(sculptDataRef.current),
      textureSettings: { ...textureSettingsRef.current },
      textureDirty: textureDirtyRef.current,
      charName: charNameRef.current,
    };
  }, []);

  const clearHistory = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoStack([]);
    setRedoStack([]);
    setPaintRedoStack([]);
    setDensityRedoStack([]);
  }, []);

  const recordPreChangeSnapshot = useCallback(
    (
      prevEntry: CharacterHistoryEntry,
      coalesceKey?: string,
      coalesceWindowMs = 300
    ) => {
      const now = Date.now();
      const prevUndo = undoStackRef.current;
      const top = prevUndo[prevUndo.length - 1];
      const nextUndo =
        coalesceKey &&
        top &&
        top.coalesceKey === coalesceKey &&
        typeof top.recordedAtMs === 'number' &&
        now - top.recordedAtMs <= coalesceWindowMs
          ? [...prevUndo.slice(0, -1), { ...top, recordedAtMs: now }]
          : [
              ...prevUndo.slice(-(MAX_CHAR_MAKER_HISTORY - 1)),
              { ...prevEntry, coalesceKey, recordedAtMs: now },
            ];
      undoStackRef.current = nextUndo;
      redoStackRef.current = [];
      setUndoStack(nextUndo);
      setRedoStack([]);
      setDirtySinceSync(true);
    },
    []
  );

  const restoreHistoryEntry = useCallback((entry: CharacterHistoryEntry) => {
    const nextDoc = JSON.parse(JSON.stringify(entry.doc)) as CharacterMakerDoc;
    const nextPaint = JSON.parse(JSON.stringify(entry.paintStrokes)) as VertexPaintStroke[];
    const nextSculpt = cloneSculptAssetData(entry.sculptData);
    const nextTex = { ...entry.textureSettings };
    const wasDirty = textureDirtyRef.current;
    docRef.current = nextDoc;
    paintStrokesRef.current = nextPaint;
    sculptDataRef.current = nextSculpt;
    textureSettingsRef.current = nextTex;
    textureDirtyRef.current = entry.textureDirty;
    charNameRef.current = entry.charName;
    setDoc(nextDoc);
    setPaintStrokes(nextPaint);
    setSculptData(nextSculpt);
    setTextureSettings(nextTex);
    setCharName(entry.charName);
    studioRef.current?.sculptSession.syncSculptData(nextSculpt, studioRef.current?.renderer);
    if (wasDirty && !entry.textureDirty) {
      lastBuiltStructureKeyRef.current = null;
    }
    setDirtySinceSync(true);
  }, []);

  const loadExistingCharacter = useCallback(
    (asset: CustomAssetMeta) => {
      setEditingAssetId(asset.id);
      charNameRef.current = asset.name;
      setCharName(asset.name);
      clearHistory();
      setDirtySinceSync(false);
      setShowLoadMenu(false);
      setHairEditSide('both');
      setMustacheEditSide('both');
      setEyeEditSide('both');
      setEyebrowEditSide('both');
      setMouthEditSide('both');
      lastBuiltStructureKeyRef.current = null;
      const nextSculpt = asset.sculptData ? cloneSculptAssetData(asset.sculptData) : null;
      sculptDataRef.current = nextSculpt;
      setSculptData(nextSculpt);
      setSculptDetailActive(false);
      setSculptSelectionCount(0);
      setSculptLockedView(null);
      if (asset.characterRecipe) {
        const cloned = JSON.parse(JSON.stringify(asset.characterRecipe)) as CharacterMakerDoc;
        docRef.current = cloned;
        setDoc(cloned);
        const loadedStrokes = asset.vertexPaintStrokes ?? cloned.vertexPaintStrokes ?? [];
        const clonedStrokes = JSON.parse(JSON.stringify(loadedStrokes)) as VertexPaintStroke[];
        paintStrokesRef.current = clonedStrokes;
        setPaintStrokes(clonedStrokes);
        flashToast(`Loaded "${asset.name}" into Character Maker`);
      } else {
        const clonedStrokes = asset.vertexPaintStrokes
          ? (JSON.parse(JSON.stringify(asset.vertexPaintStrokes)) as VertexPaintStroke[])
          : [];
        paintStrokesRef.current = clonedStrokes;
        setPaintStrokes(clonedStrokes);
        setFaceSculptPinsActive(false);
        setDensityPaintActive(false);
        setInspectorTab('meshSculpt');
        flashToast(`Loaded "${asset.name}" (Imported 3D Rig)`);
      }
    },
    [clearHistory, flashToast]
  );

  useEffect(() => {
    if (storyContext) {
      setAutoSyncStory(true);
    }
    if (!initialAssetId) {
      if (storyContext) {
        const seededDoc = createCharacterPresetDoc(
          storyContext.defaultPresetId ?? 'stylizedHumanoid'
        );
        charNameRef.current = storyContext.itemName;
        setCharName(storyContext.itemName);
        docRef.current = seededDoc;
        setDoc(seededDoc);
        paintStrokesRef.current = [];
        setPaintStrokes([]);
        sculptDataRef.current = null;
        setSculptData(null);
        clearHistory();
        setDirtySinceSync(false);
        flashToast(`Editing "${storyContext.itemName}" from Story`);
      }
      return;
    }
    const found = store.customAssets.find((a) => a.id === initialAssetId);
    if (found) {
      loadExistingCharacter(found);
    }
  }, [initialAssetId, storyContext]);

  const applyDocChange = useCallback(
    (
      updater: (prev: CharacterMakerDoc) => CharacterMakerDoc,
      historyOpt:
        | boolean
        | { recordHistory?: boolean; coalesceKey?: string; coalesceWindowMs?: number } = false
    ) => {
      const prevDoc = docRef.current;
      const nextDoc = updater(prevDoc);
      if (nextDoc === prevDoc) return;

      const explicitDiscrete = historyOpt === true;
      const objOpt = typeof historyOpt === 'object' ? historyOpt : null;
      const shouldRecord = objOpt ? objOpt.recordHistory !== false : true;

      if (shouldRecord) {
        let coalesceKey = objOpt?.coalesceKey;
        let coalesceWindowMs = objOpt?.coalesceWindowMs ?? 300;
        if (!explicitDiscrete && !coalesceKey) {
          if (faceDragKeyRef.current) {
            coalesceKey = faceDragKeyRef.current;
            coalesceWindowMs = 60000;
          } else if (activeSliderKeyRef.current) {
            coalesceKey = activeSliderKeyRef.current;
            coalesceWindowMs = 60000;
          } else {
            coalesceKey = 'doc:continuous';
            coalesceWindowMs = 250;
          }
        }
        recordPreChangeSnapshot(captureHistoryEntry(), coalesceKey, coalesceWindowMs);
      }

      docRef.current = nextDoc;
      setDoc(nextDoc);
      setDirtySinceSync(true);
    },
    [captureHistoryEntry, recordPreChangeSnapshot]
  );

  const updateDoc = useCallback(
    (updater: (prev: CharacterMakerDoc) => CharacterMakerDoc, recordHistory = false) => {
      applyDocChange(updater, recordHistory ? true : false);
    },
    [applyDocChange]
  );

  const applyPaintStrokesChange = useCallback(
    (
      updater: (prev: VertexPaintStroke[]) => VertexPaintStroke[],
      recordHistory = true
    ) => {
      const prevStrokes = paintStrokesRef.current;
      const nextStrokes = updater(prevStrokes);
      if (nextStrokes === prevStrokes) return;
      if (recordHistory) {
        recordPreChangeSnapshot(captureHistoryEntry());
      }
      paintStrokesRef.current = nextStrokes;
      setPaintStrokes(nextStrokes);
      setDirtySinceSync(true);
    },
    [captureHistoryEntry, recordPreChangeSnapshot]
  );

  const applySculptDataChange = useCallback(
    (
      updater: (prev: SculptAssetData | null) => SculptAssetData | null,
      historyOpt: boolean | { coalesceKey?: string; coalesceWindowMs?: number } = true,
      syncLiveMesh = true
    ) => {
      const prevData = sculptDataRef.current;
      const nextData = updater(prevData);
      if (nextData === prevData) return;
      if (historyOpt === true) {
        recordPreChangeSnapshot(captureHistoryEntry());
      } else if (typeof historyOpt === 'object') {
        recordPreChangeSnapshot(
          captureHistoryEntry(),
          historyOpt.coalesceKey,
          historyOpt.coalesceWindowMs ?? 350
        );
      }
      sculptDataRef.current = nextData;
      setSculptData(nextData);
      setDirtySinceSync(true);
      if (syncLiveMesh) {
        studioRef.current?.sculptSession.syncSculptData(nextData, studioRef.current?.renderer);
      }
    },
    [captureHistoryEntry, recordPreChangeSnapshot]
  );

  const handleUndo = useCallback(() => {
    const prevUndo = undoStackRef.current;
    if (prevUndo.length === 0) return;
    const last = prevUndo[prevUndo.length - 1];
    const currentSnap = captureHistoryEntry();
    const nextUndo = prevUndo.slice(0, -1);
    const nextRedo = [currentSnap, ...redoStackRef.current.slice(0, MAX_CHAR_MAKER_HISTORY - 1)];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    restoreHistoryEntry(last);
  }, [captureHistoryEntry, restoreHistoryEntry]);

  const handleRedo = useCallback(() => {
    const prevRedo = redoStackRef.current;
    if (prevRedo.length === 0) return;
    const nextSnap = prevRedo[0];
    const currentSnap = captureHistoryEntry();
    const nextRedo = prevRedo.slice(1);
    const nextUndo = [...undoStackRef.current.slice(-(MAX_CHAR_MAKER_HISTORY - 1)), currentSnap];
    undoStackRef.current = nextUndo;
    redoStackRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    restoreHistoryEntry(nextSnap);
  }, [captureHistoryEntry, restoreHistoryEntry]);

  const speciesDefaultsVersion = useDefaultCharacterPresetsVersion();
  const activeSpeciesId: CharacterPresetId = doc.presetId ?? 'standardHumanoid';
  const activeSpeciesInfo = CHARACTER_PRESETS.find((p) => p.id === activeSpeciesId) ?? CHARACTER_PRESETS[0];
  const hasCustomSpeciesDefault = hasSavedCharacterSpeciesDefault(activeSpeciesId);
  const hasCustomStylizedDefault = hasSavedStylizedHumanoidDefault();
  const hasCustomRealisticDefault = hasSavedRealisticHumanoidDefault();

  const applyPreset = (presetId: CharacterPresetId) => {
    const info = CHARACTER_PRESETS.find((p) => p.id === presetId);
    const next = createCharacterPresetDoc(presetId);
    const wasCustomized = hasSavedCharacterSpeciesDefault(presetId);
    recordPreChangeSnapshot(captureHistoryEntry());
    setHairEditSide('both');
    setMustacheEditSide('both');
    setEyeEditSide('both');
    setEyebrowEditSide('both');
    setMouthEditSide('both');
    docRef.current = next;
    setDoc(next);
    const nextStrokes = Array.isArray(next.vertexPaintStrokes)
      ? (JSON.parse(JSON.stringify(next.vertexPaintStrokes)) as VertexPaintStroke[])
      : [];
    paintStrokesRef.current = nextStrokes;
    setPaintStrokes(nextStrokes);
    sculptDataRef.current = null;
    setSculptData(null);
    setPaintRedoStack([]);
    setDensityRedoStack([]);
    if (info) {
      charNameRef.current = info.name;
      setCharName(info.name);
    }
    flashToast(
      wasCustomized
        ? `Loaded your saved "${info?.name ?? presetId}" species default`
        : `Loaded "${info?.name ?? presetId}" preset`
    );
  };

  const handleSaveAsSpeciesDefault = () => {
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const docToSave: CharacterMakerDoc = {
      ...doc,
      presetId: activeSpeciesId,
      vertexPaintStrokes: strokesToSave,
    };
    saveCharacterSpeciesDefault(activeSpeciesId, docToSave, charName);
    flashToast(`Saved as "${activeSpeciesInfo.name}" species default in dropdown!`);
  };

  const handleOverwritePreset = (targetPresetId: CharacterPresetId) => {
    const targetInfo = CHARACTER_PRESETS.find((p) => p.id === targetPresetId);
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const docToSave: CharacterMakerDoc = {
      ...doc,
      presetId: targetPresetId,
      vertexPaintStrokes: strokesToSave,
    };
    saveCharacterSpeciesDefault(targetPresetId, docToSave, charName);
    flashToast(`Overwrote "${targetInfo?.name ?? targetPresetId}" preset default in dropdown!`);
  };

  const handleResetSpeciesDefault = () => {
    resetCharacterSpeciesDefault(activeSpeciesId);
    const factory = activeSpeciesInfo.build();
    recordPreChangeSnapshot(captureHistoryEntry());
    docRef.current = factory;
    setDoc(factory);
    paintStrokesRef.current = [];
    setPaintStrokes([]);
    sculptDataRef.current = null;
    setSculptData(null);
    setPaintRedoStack([]);
    setDensityRedoStack([]);
    flashToast(`Reset "${activeSpeciesInfo.name}" back to factory preset`);
  };

  const handleSaveAsHumanoidStyleDefault = (style: 'stylized' | 'realistic') => {
    const targetPresetId: CharacterPresetId =
      style === 'stylized' ? 'stylizedHumanoid' : 'standardHumanoid';
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const docToSave: CharacterMakerDoc = {
      ...doc,
      presetId: targetPresetId,
      humanoidStyle: style,
      vertexPaintStrokes: strokesToSave,
    };
    if (style === 'stylized') {
      saveStylizedHumanoidDefault(docToSave, charName);
    } else {
      saveRealisticHumanoidDefault(docToSave, charName);
    }
    applyDocChange(
      (prev) => ({
        ...prev,
        presetId: targetPresetId,
        humanoidStyle: style,
      }),
      { recordHistory: false }
    );
    flashToast(
      style === 'stylized'
        ? 'Saved as Stylized Default! Internal AI will draw on this for Stylized characters.'
        : 'Saved as Realistic Default! Internal AI will draw on this for Realistic characters.'
    );
  };

  const handleResetHumanoidStyleDefault = (style: 'stylized' | 'realistic') => {
    const targetPresetId: CharacterPresetId =
      style === 'stylized' ? 'stylizedHumanoid' : 'standardHumanoid';
    if (style === 'stylized') {
      resetStylizedHumanoidDefault();
    } else {
      resetRealisticHumanoidDefault();
    }
    if (doc.presetId === targetPresetId) {
      const factoryInfo = CHARACTER_PRESETS.find((p) => p.id === targetPresetId);
      if (factoryInfo) {
        const builtFactory = factoryInfo.build();
        recordPreChangeSnapshot(captureHistoryEntry());
        docRef.current = builtFactory;
        setDoc(builtFactory);
        paintStrokesRef.current = [];
        setPaintStrokes([]);
        sculptDataRef.current = null;
        setSculptData(null);
        setPaintRedoStack([]);
        setDensityRedoStack([]);
      }
    }
    flashToast(
      style === 'stylized'
        ? 'Reset Stylized Default back to factory'
        : 'Reset Realistic Default back to factory'
    );
  };

  const randomizeCharacter = () => {
    const presetPool = CHARACTER_PRESETS;
    const pick = presetPool[Math.floor(Math.random() * presetPool.length)].build();
    const hues = ['#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#7C5CFF', '#EF4444', '#14B8A6', '#D97706', '#C084FC'];
    const cMain = hues[Math.floor(Math.random() * hues.length)];
    const cAcc = hues[Math.floor(Math.random() * hues.length)];
    const earList: CharacterEarStyle[] = [
      'rabbitLong', 'rabbitFloppy', 'squirrelRound', 'catFoxTriangle',
      'dogFloppy', 'horsePerked', 'human', 'elfPointed', 'animalPerk', 'bat', 'antennae',
    ];
    const handList: CharacterHandStyle[] = ['fingers5', 'fingers4', 'fingers3', 'paw', 'claw', 'hoof'];
    const tailList: CharacterTailStyle[] = [
      'none', 'bunnyCotton', 'squirrelPlume', 'horseTail', 'catTail',
      'foxBrush', 'lionTail', 'geckoTail', 'dragonTail', 'birdTail', 'bulbTip', 'fluffy',
    ];
    recordPreChangeSnapshot(captureHistoryEntry());
    paintStrokesRef.current = [];
    setPaintStrokes([]);
    sculptDataRef.current = null;
    setSculptData(null);
    setPaintRedoStack([]);
    setDensityRedoStack([]);
    const nextDoc: CharacterMakerDoc = {
      ...pick,
      blendSmoothness: Number((0.052 + Math.random() * 0.048).toFixed(3)),
      torso: { ...pick.torso, color: cMain },
      belly: { ...pick.belly, color: cAcc },
      tailStyle: tailList[Math.floor(Math.random() * tailList.length)],
      earStyle: earList[Math.floor(Math.random() * earList.length)],
      handStyle: handList[Math.floor(Math.random() * handList.length)],
      eyeFlatness: Number((0.28 + Math.random() * 0.72).toFixed(2)),
      hornCount: Math.random() < 0.25 ? 2 : 0,
    };
    docRef.current = nextDoc;
    setDoc(nextDoc);
  };

  // ---------------------------------------------------------------------------
  // LIVE 3D CHARACTER RIG + SDF VIEWPORT
  // ---------------------------------------------------------------------------
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const studioRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: WebGPURenderer;
    controls: OrbitControls;
    charHolder: THREE.Group;
    built: BuiltCharacterAsset | null;
    importedInstance: CustomModelInstance | null;
    lastAnimSlot: PreviewAnimMode | null;
    wardrobeHandle: CharacterMakerWardrobeHandle | null;
    rigController: ProceduralRigController | null;
    skeletonHelper: THREE.SkeletonHelper | null;
    segmentOverlay: CharacterSegmentOverlayController | null;
    manualBlinkTimer: number;
    blinkLoopTimer: number;
    paintSession: MakerVertexPaintSession;
    furDensitySession: MakerFurDensityPaintSession;
    faceSculptSession: FaceSculptHandleSession;
    sculptSession: CharacterSculptSession;
    paintableMeshes: THREE.Mesh[];
    densityPaintMeshes: THREE.Mesh[];
    cameraFocusAnim: { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null;
  } | null>(null);

  const latestRef = useRef({
    doc,
    animMode,
    showSkeleton,
    activePart,
    showPartHighlights,
    autoBlink: doc.autoBlink,
    inspectorTab,
    paintTool,
    spaceOrbiting,
    paintBrush,
    showingSketchModal,
    isDensityBrushActive,
    densityPaintActive,
    densityHeatmapVisible,
    densityBrush,
    furDensityStrokes: doc.surfaceCoat?.furDensityStrokes ?? ([] as CharacterFurDensityStamp[]),
    faceSculptPinsActive,
    previewHeldObject,
    handScale: doc.handScale,
    handGrip: doc.handGrip ?? 0.18,
    sculptInteractionTool,
    sculptActiveTool,
    sculptBrushSize,
    sculptBrushStrength,
    sculptMirrorX,
    sculptInvertBrush,
    sculptSoftFalloff,
    sculptLockedView,
  });
  latestRef.current = {
    doc,
    animMode,
    showSkeleton,
    activePart,
    showPartHighlights,
    autoBlink: doc.autoBlink,
    inspectorTab,
    paintTool,
    spaceOrbiting,
    paintBrush,
    showingSketchModal,
    isDensityBrushActive,
    densityPaintActive,
    densityHeatmapVisible,
    densityBrush,
    furDensityStrokes: doc.surfaceCoat?.furDensityStrokes ?? [],
    faceSculptPinsActive,
    previewHeldObject,
    handScale: doc.handScale,
    handGrip: doc.handGrip ?? 0.18,
    sculptInteractionTool,
    sculptActiveTool,
    sculptBrushSize,
    sculptBrushStrength,
    sculptMirrorX,
    sculptInvertBrush,
    sculptSoftFalloff,
    sculptLockedView,
  };

  const triggerManualBlink = useCallback(() => {
    const st = studioRef.current;
    if (st) {
      st.manualBlinkTimer = 0.001;
    }
  }, []);

  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 820;
    const height = container.clientHeight || 600;

    let renderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0E1A14');
    let envTex: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 0.05, 120);
    camera.position.set(1.65, 1.35, 2.75);

    const hemi = new THREE.HemisphereLight('#F6FBF4', '#1E3326', 0.58);
    const key = new THREE.DirectionalLight('#FFF7E8', 1.22);
    key.position.set(4.5, 7.5, 5.5);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 20;
    const rim = new THREE.DirectionalLight('#A7F3D0', 0.44);
    rim.position.set(-4, 3.5, -4);
    scene.add(hemi, key, rim);

    // Sculpting turntable pedestal
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.08, 48),
      new THREE.MeshStandardMaterial({ color: '#17291F', roughness: 0.78, metalness: 0.08 })
    );
    plinth.position.y = -0.04;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.96, 0.012, 10, 64),
      new THREE.MeshBasicMaterial({ color: '#F3C454', transparent: true, opacity: 0.42 })
    );
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.002;
    scene.add(ring);

    const grid = new THREE.GridHelper(6, 12, '#2B4B39', '#182C21');
    grid.position.y = -0.002;
    scene.add(grid);

    const charHolder = new THREE.Group();
    scene.add(charHolder);

    const applyControlBindings = (c: OrbitControls) => {
      const cur = latestRef.current;
      const panLeft =
        cur.inspectorTab === 'meshSculpt' &&
        cur.sculptInteractionTool === 'pan' &&
        !cur.spaceOrbiting;
      const locked = Boolean(cur.sculptLockedView);
      c.enablePan = true;
      c.screenSpacePanning = true;
      c.enableZoom = true;
      c.enableRotate = !locked;
      c.mouseButtons = panLeft
        ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
        : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
      c.touches = {
        ONE: panLeft ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
    };

    const createControls = (domEl: HTMLElement) => {
      domEl.style.touchAction = 'none';
      const c = new OrbitControls(camera, domEl);
      c.target.set(0, 0.78, 0);
      c.enableDamping = !isSoftwareGl;
      c.dampingFactor = 0.08;
      c.minDistance = 0.35;
      c.maxDistance = 12;
      c.maxPolarAngle = Math.PI * 0.54;
      applyControlBindings(c);
      attachCursorMagnify(c, camera, domEl);
      c.update();
      return c;
    };
    let controls = createControls(renderer.domElement);
    const paintSession = new MakerVertexPaintSession(scene);
    const furDensitySession = new MakerFurDensityPaintSession(scene);
    const faceSculptSession = new FaceSculptHandleSession(scene);
    const sculptSession = new CharacterSculptSession(scene);

    const state = {
      scene,
      camera,
      renderer,
      controls,
      charHolder,
      built: null as BuiltCharacterAsset | null,
      importedInstance: null as CustomModelInstance | null,
      lastAnimSlot: null as PreviewAnimMode | null,
      wardrobeHandle: null as CharacterMakerWardrobeHandle | null,
      rigController: null as ProceduralRigController | null,
      skeletonHelper: null as THREE.SkeletonHelper | null,
      segmentOverlay: null as CharacterSegmentOverlayController | null,
      manualBlinkTimer: 0,
      blinkLoopTimer: 2.2,
      paintSession,
      furDensitySession,
      faceSculptSession,
      sculptSession,
      paintableMeshes: [] as THREE.Mesh[],
      densityPaintMeshes: [] as THREE.Mesh[],
      cameraFocusAnim: null as { targetPos: THREE.Vector3; targetLook: THREE.Vector3 } | null,
    };
    controls.addEventListener('start', () => {
      state.cameraFocusAnim = null;
    });
    studioRef.current = state;

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onPointerDown = (e: PointerEvent) => {
      const cur = latestRef.current;
      const activePaintRoot = state.built?.root ?? state.importedInstance?.group;
      if (e.button !== 0 || !activePaintRoot || cur.spaceOrbiting) return;

      const isMarqueeOrLasso =
        cur.inspectorTab === 'meshSculpt' &&
        cur.sculptInteractionTool === 'sculpt' &&
        (cur.sculptActiveTool === 'marquee' || cur.sculptActiveTool === 'lasso');
      // Allow Shift+Left-drag to pass straight through to OrbitControls for camera panning
      if (e.shiftKey && !isMarqueeOrLasso) return;

      if (cur.inspectorTab === 'meshSculpt' && cur.sculptInteractionTool === 'sculpt') {
        const res = state.sculptSession.handlePointerDown({
          event: e,
          domEl: state.renderer.domElement,
          overlayCanvas: sculptOverlayCanvasRef.current,
          camera,
          tool: cur.sculptActiveTool,
          brushSize: cur.sculptBrushSize,
          brushStrength: cur.sculptBrushStrength,
          invertBrush: cur.sculptInvertBrush,
          mirrorX: cur.sculptMirrorX,
        });
        if (res.toast) flashToast(res.toast);
        if (res.captured) {
          e.stopPropagation();
          state.controls.enabled = false;
        }
        return;
      }

      if (cur.inspectorTab === 'paint' && cur.paintTool === 'paint') {
        const started = state.paintSession.handlePointerDown({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: activePaintRoot,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
        if (started) {
          e.stopPropagation();
          state.controls.enabled = false;
        }
        return;
      }

      if (cur.isDensityBrushActive && state.built?.root) {
        const started = state.furDensitySession.handlePointerDown({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          targetMeshes: state.densityPaintMeshes,
          existingStrokes: cur.furDensityStrokes,
          brush: cur.densityBrush,
          showPreview: cur.densityHeatmapVisible,
        });
        if (started) {
          e.stopPropagation();
          state.controls.enabled = false;
        }
        return;
      }

      if (
        cur.faceSculptPinsActive &&
        cur.inspectorTab !== 'meshSculpt' &&
        cur.inspectorTab !== 'paint' &&
        state.built?.root
      ) {
        const fb = state.faceSculptSession.handlePointerDown({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          doc: cur.doc,
        });
        if (fb) {
          e.stopPropagation();
          state.controls.enabled = false;
          faceDragKeyRef.current = `facePin:${++gestureSeqRef.current}`;
          setIsSliderActive(true);
          setFaceSculptFeedback(fb);
        }
      }
    };

    const onPointerHoverCursor = (e: PointerEvent) => {
      const cur = latestRef.current;
      const activePaintRoot = state.built?.root ?? state.importedInstance?.group;

      const isSculptingNow =
        cur.inspectorTab === 'meshSculpt' &&
        cur.sculptInteractionTool === 'sculpt' &&
        !cur.spaceOrbiting;
      if (isSculptingNow && activePaintRoot && !state.sculptSession.isDragging) {
        state.sculptSession.updateHoverCursor({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          active: true,
          tool: cur.sculptActiveTool,
          brushSize: cur.sculptBrushSize,
          invertBrush: e.altKey ? !cur.sculptInvertBrush : cur.sculptInvertBrush,
          mirrorX: cur.sculptMirrorX,
        });
      } else if (!state.sculptSession.isDragging) {
        state.sculptSession.hideCursor();
      }

      const isPaintingNow =
        cur.inspectorTab === 'paint' && cur.paintTool === 'paint' && !cur.spaceOrbiting;
      if (isPaintingNow && activePaintRoot && !state.paintSession.brushing) {
        state.paintSession.updateHoverCursor({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: activePaintRoot,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
      } else if (!state.paintSession.brushing) {
        state.paintSession.hideCursor();
      }

      if (
        cur.isDensityBrushActive &&
        !cur.spaceOrbiting &&
        state.built?.root &&
        !state.furDensitySession.brushing
      ) {
        state.furDensitySession.updateHoverCursor({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          targetMeshes: state.densityPaintMeshes,
          brush: cur.densityBrush,
        });
      } else if (!state.furDensitySession.brushing) {
        state.furDensitySession.hideCursor();
      }

      if (
        state.built?.root &&
        cur.faceSculptPinsActive &&
        !cur.isDensityBrushActive &&
        cur.inspectorTab !== 'paint' &&
        cur.inspectorTab !== 'meshSculpt' &&
        !cur.spaceOrbiting &&
        !state.faceSculptSession.dragging
      ) {
        const fb = state.faceSculptSession.handleHover(e, state.renderer.domElement, camera);
        setFaceSculptFeedback((prev) => (prev?.handleId === fb?.handleId ? prev : fb));
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const cur = latestRef.current;
      const activePaintRoot = state.built?.root ?? state.importedInstance?.group;
      if (state.sculptSession.isDragging) {
        state.sculptSession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          overlayCanvas: sculptOverlayCanvasRef.current,
          camera,
          tool: cur.sculptActiveTool,
          brushSize: cur.sculptBrushSize,
          brushStrength: cur.sculptBrushStrength,
          invertBrush: cur.sculptInvertBrush,
          mirrorX: cur.sculptMirrorX,
        });
        return;
      }
      if (state.faceSculptSession.dragging) {
        state.faceSculptSession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          onApplyDoc: (nextDoc) => {
            applyDocChange(() => nextDoc);
          },
        });
        return;
      }
      if (
        cur.inspectorTab === 'paint' &&
        cur.paintTool === 'paint' &&
        !cur.spaceOrbiting &&
        activePaintRoot
      ) {
        state.paintSession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: activePaintRoot,
          paintableMeshes: state.paintableMeshes,
          brush: cur.paintBrush,
        });
      } else if (
        cur.isDensityBrushActive &&
        !cur.spaceOrbiting &&
        state.built?.root
      ) {
        state.furDensitySession.handlePointerMove({
          event: e,
          domEl: state.renderer.domElement,
          camera,
          paintRoot: state.built.root,
          targetMeshes: state.densityPaintMeshes,
          existingStrokes: cur.furDensityStrokes,
          brush: cur.densityBrush,
          showPreview: cur.densityHeatmapVisible,
        });
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const cur = latestRef.current;
      if (state.sculptSession.isDragging) {
        const res = state.sculptSession.finishPointer({
          domEl: state.renderer.domElement,
          pointerId: e.pointerId,
          overlayCanvas: sculptOverlayCanvasRef.current,
          camera,
          mirrorX: cur.sculptMirrorX,
          softFalloff: cur.sculptSoftFalloff,
          currentData: sculptDataRef.current,
        });
        if (typeof res.selectionCount === 'number') {
          setSculptSelectionCount(res.selectionCount);
        }
        if (res.toast) {
          flashToast(res.toast);
        }
        if (res.committedData) {
          applySculptDataChange(() => res.committedData ?? null, true, false);
        }
      }
      if (state.faceSculptSession.dragging) {
        state.faceSculptSession.finishDrag(state.renderer.domElement, e.pointerId);
        faceDragKeyRef.current = null;
        setIsSliderActive(false);
      }
      if (state.paintSession.brushing) {
        const completed = state.paintSession.finishStroke(state.renderer.domElement, e.pointerId);
        if (completed) {
          applyPaintStrokesChange((prev) => [...prev, completed], true);
          setPaintRedoStack([]);
        }
      }
      if (state.furDensitySession.brushing) {
        const completed = state.furDensitySession.finishStroke(state.renderer.domElement, e.pointerId);
        if (completed) {
          applyDocChange((d) => {
            const curCoat = d.surfaceCoat ?? createDefaultSurfaceCoat();
            const prevStrokes = curCoat.furDensityStrokes ?? [];
            return {
              ...d,
              surfaceCoat: {
                ...curCoat,
                furDensityStrokes: [...prevStrokes, completed],
              },
            };
          }, true);
          setDensityRedoStack([]);
        }
      }
      state.controls.enabled = true;
    };

    const attachCanvasPointerListeners = (domEl: HTMLElement) => {
      domEl.style.touchAction = 'none';
      domEl.addEventListener('pointerdown', onPointerDown, true);
      domEl.addEventListener('pointermove', onPointerHoverCursor);
      domEl.addEventListener('contextmenu', onContextMenu);
    };
    const detachCanvasPointerListeners = (domEl: HTMLElement) => {
      domEl.removeEventListener('pointerdown', onPointerDown, true);
      domEl.removeEventListener('pointermove', onPointerHoverCursor);
      domEl.removeEventListener('contextmenu', onContextMenu);
    };

    attachCanvasPointerListeners(renderer.domElement);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    let disposed = false;
    let frameId = 0;
    let lastTs = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl =
        typeof renderer.getContext === 'function'
          ? (renderer.getContext() as Partial<WebGL2RenderingContext> | null)
          : null;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE ?? 0x9117, 0);
        gl.flush?.();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync?.(sync);
            return;
          }
          const st = sync
            ? gl.getSyncParameter?.(sync, gl.SYNC_STATUS ?? 0x9114)
            : (gl.SIGNALED ?? 0x9119);
          if (st === (gl.UNSIGNALED ?? 0x9118)) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync?.(sync);
            frameId = window.setTimeout(cb, 55);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 70);
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.06, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      try {
        const cur = latestRef.current;
        const pauseAnimForPaint =
          cur.inspectorTab === 'paint' ||
          cur.inspectorTab === 'meshSculpt' ||
          (cur.inspectorTab === 'coat' && cur.densityPaintActive) ||
          (Boolean(state.built) && cur.faceSculptPinsActive);
        if (state.importedInstance) {
          if (cur.animMode === 'rest' || pauseAnimForPaint) {
            if (state.lastAnimSlot !== 'rest') {
              state.importedInstance.mixer?.stopAllAction();
              state.importedInstance.proceduralRig?.resetToRestPose();
              state.lastAnimSlot = 'rest';
            }
            if (!pauseAnimForPaint) {
              state.importedInstance.proceduralRig?.updateSpeechAnimation(dt, true);
            }
          } else {
            const targetSlot = cur.animMode as CustomClipSlot;
            if (state.lastAnimSlot !== targetSlot) {
              state.importedInstance.setAction(targetSlot, 0.16);
              state.lastAnimSlot = targetSlot;
            }
            state.importedInstance.update(dt, 1.0);
          }
        } else if (state.rigController) {
          if (cur.animMode === 'rest' || pauseAnimForPaint) {
            state.rigController.resetToRestPose();
            if (!pauseAnimForPaint) {
              state.rigController.updateSpeechAnimation(dt, true);
            }
          } else {
            state.rigController.update(dt, cur.animMode, 1.0);
          }
        }

        const showPinsNow =
          Boolean(state.built) &&
          cur.faceSculptPinsActive &&
          !cur.isDensityBrushActive &&
          cur.inspectorTab !== 'paint' &&
          cur.inspectorTab !== 'meshSculpt';
        state.faceSculptSession.setVisible(showPinsNow);
        if (showPinsNow) {
          state.faceSculptSession.syncToCharacter(state.built, cur.doc, camera);
        }

        // Manual & Bind-Pose Blink override so Blink Test works even in Bind Pose!
        if (state.built && state.built.eyelids.length > 0 && !pauseAnimForPaint) {
          let blinkWeight = -1;
          if (state.manualBlinkTimer > 0) {
            state.manualBlinkTimer += dt;
            const dur = 0.22;
            if (state.manualBlinkTimer >= dur) {
              state.manualBlinkTimer = 0;
            } else {
              const u = state.manualBlinkTimer / dur;
              blinkWeight = u < 0.4 ? (u / 0.4) ** 2 : u < 0.55 ? 1 : 1 - ((u - 0.55) / 0.45) ** 2;
            }
          } else if (cur.animMode === 'rest' && cur.autoBlink) {
            state.blinkLoopTimer -= dt;
            if (state.blinkLoopTimer <= -0.18) {
              state.blinkLoopTimer = 2.6 + Math.random() * 2.5;
            } else if (state.blinkLoopTimer < 0) {
              const u = -state.blinkLoopTimer / 0.18;
              blinkWeight = Math.sin(u * Math.PI);
            } else {
              blinkWeight = 0;
            }
          }

          if (blinkWeight >= 0) {
            for (const lid of state.built.eyelids) {
              const frac = THREE.MathUtils.lerp(lid.restClosedFrac, 1, blinkWeight);
              lid.node.rotation.x = THREE.MathUtils.lerp(lid.minOpenRad, lid.maxCloseRad, frac);
            }
          }
        }

        if (state.skeletonHelper) {
          state.skeletonHelper.visible = cur.showSkeleton;
        }

        if (state.cameraFocusAnim) {
          const alpha = isSoftwareGl ? 1 : 1 - Math.exp(-10 * dt);
          camera.position.lerp(state.cameraFocusAnim.targetPos, alpha);
          state.controls.target.lerp(state.cameraFocusAnim.targetLook, alpha);
          if (
            camera.position.distanceToSquared(state.cameraFocusAnim.targetPos) < 1e-5 &&
            state.controls.target.distanceToSquared(state.cameraFocusAnim.targetLook) < 1e-5
          ) {
            camera.position.copy(state.cameraFocusAnim.targetPos);
            state.controls.target.copy(state.cameraFocusAnim.targetLook);
            state.cameraFocusAnim = null;
          }
        }

        state.controls.update();
        if (!cur.showingSketchModal) {
          renderer.render(scene, camera);
        }
      } catch {
        // ignore transient draw error
      } finally {
        if (!disposed) {
          if (isSoftwareGl) afterDraw(tick);
          else frameId = requestAnimationFrame(tick);
        }
      }
    };

    const switchToWebGLFallback = async (): Promise<boolean> => {
      if (disposed) return false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      detachCanvasPointerListeners(state.renderer.domElement);
      controls.dispose();
      envTex?.dispose();
      envTex = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      renderer.setSize(container.clientWidth || 820, container.clientHeight || 600);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      controls = createControls(renderer.domElement);
      controls.addEventListener('start', () => {
        state.cameraFocusAnim = null;
      });
      attachCanvasPointerListeners(renderer.domElement);
      state.renderer = renderer;
      state.controls = controls;
      try {
        await initMakerRenderer(renderer);
        if (disposed) return false;
        envTex = setupSceneEnvironment(scene, renderer);
        return true;
      } catch {
        return false;
      }
    };

    void (async () => {
      let ok = false;
      try {
        await initMakerRenderer(renderer);
        if (!isSoftwareGl && isWebGPUFallbackAdapter(renderer)) {
          ok = await switchToWebGLFallback();
        } else {
          ok = true;
        }
      } catch {
        ok = await switchToWebGLFallback();
      }
      if (disposed || !ok) return;
      if (!envTex) {
        envTex = setupSceneEnvironment(scene, renderer);
      }
      tick();
    })();

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = container.clientWidth || 820;
      const h = container.clientHeight || 600;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      detachCanvasPointerListeners(state.renderer.domElement);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      state.segmentOverlay?.dispose();
      state.segmentOverlay = null;
      state.wardrobeHandle?.dispose();
      state.wardrobeHandle = null;
      if (state.importedInstance?.mixer) {
        state.importedInstance.mixer.stopAllAction();
      }
      state.importedInstance = null;
      state.lastAnimSlot = null;
      state.paintSession.dispose(scene);
      state.furDensitySession.dispose(scene);
      state.faceSculptSession.dispose(scene);
      state.sculptSession.dispose(scene);
      state.controls.dispose();
      disposeObject3D(charHolder);
      envTex?.dispose();
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      studioRef.current = null;
    };
  }, []);

  const syncPreviewGripProp = useCallback(
    (
      root: THREE.Object3D | null | undefined,
      visible: boolean,
      handScale: number,
      rigCtrl?: ProceduralRigController | null
    ) => {
      if (!root) return;
      const pocket = root.getObjectByName('RightHandGripPocket');
      if (!pocket) return;
      const existing = pocket.getObjectByName('CharMaker_PreviewGripProp');
      if (existing) {
        existing.removeFromParent();
        disposeObject3D(existing);
      }
      if (!visible) {
        rigCtrl?.setHandObjectRadius('right', 0);
        return;
      }
      const hs = Math.max(0.5, handScale || 1);
      const handleRadius =
        typeof pocket.userData?.handleRadius === 'number' && pocket.userData.handleRadius > 0
          ? pocket.userData.handleRadius
          : 0.022 * hs;
      const prop = new THREE.Group();
      prop.name = 'CharMaker_PreviewGripProp';
      const handleMat = new THREE.MeshStandardMaterial({
        color: '#8B5A2B',
        roughness: 0.62,
        metalness: 0.08,
      });
      const brassMat = new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        roughness: 0.32,
        metalness: 0.72,
      });
      // Cylinder runs along local Y of RightHandGripPocket (the transverse thumb-to-pinky palm axis)
      // Radius matches pocket.userData.handleRadius 1:1 with the non-penetrating grip solver.
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(handleRadius, handleRadius, 0.34 * hs, 18),
        handleMat
      );
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const guard = new THREE.Mesh(
        new THREE.CylinderGeometry(handleRadius * 1.55, handleRadius * 1.55, 0.024 * hs, 16),
        brassMat
      );
      guard.position.y = 0.095 * hs;
      guard.castShadow = true;
      const pommel = new THREE.Mesh(
        new THREE.SphereGeometry(handleRadius * 1.25, 14, 12),
        brassMat
      );
      pommel.position.y = -0.175 * hs;
      pommel.castShadow = true;
      prop.add(shaft, guard, pommel);
      pocket.add(prop);
      rigCtrl?.setHandObjectRadius('right', handleRadius);
    },
    []
  );

  // Rebuild SDF Marching Cubes + Rig whenever doc or resolution changes
  // Fast-path: changing only doc.handGrip updates the articulated hand rig at 60fps with zero SDF rebuild!
  useEffect(() => {
    const st = studioRef.current;
    if (!st) return;

    if (isImportedGlbMode && editingAsset) {
      let cancelled = false;
      const assetId = editingAsset.id;
      const assetSnapshot = editingAsset;
      void (async () => {
        let cached = getCachedAssetSync(assetId);
        if (!cached) {
          cached = await loadCustomAssetToCache(assetId, assetSnapshot.category).catch(() => null);
        }
        if (cancelled || !cached || !studioRef.current) return;
        const s = studioRef.current;

        s.wardrobeHandle?.dispose();
        s.wardrobeHandle = null;
        s.segmentOverlay?.dispose();
        s.segmentOverlay = null;
        if (s.skeletonHelper) {
          s.scene.remove(s.skeletonHelper);
          s.skeletonHelper.dispose();
          s.skeletonHelper = null;
        }
        if (s.importedInstance?.mixer) {
          s.importedInstance.mixer.stopAllAction();
        }
        disposeObject3D(s.charHolder);
        s.charHolder.clear();
        s.built = null;
        s.importedInstance = null;
        s.rigController = null;
        s.lastAnimSlot = null;

        const inst = instantiateCustomModel(assetId, assetSnapshot, { cloneMaterials: true });
        if (!inst) return;
        inst.group.children.forEach((ch) => {
          if (ch !== inst.scaledRoot && ch instanceof THREE.Mesh) {
            ch.visible = false;
          }
        });
        s.charHolder.add(inst.group);
        s.importedInstance = inst;
        s.rigController = inst.proceduralRig;
        inst.proceduralRig?.setSpeechOwnerKey('characterMaker_preview');

        s.charHolder.updateMatrixWorld(true);
        const sculptParts = s.sculptSession.rebindRoot(inst.group, sculptDataRef.current, s.renderer);
        setSculptPartList(sculptParts);
        setSculptDetailPartKey((prev) =>
          sculptParts.some((p) => p.key === prev) ? prev : sculptParts[0]?.key ?? ''
        );
        setSculptDetailActive(false);
        setSculptSelectionCount(0);
        if (!initialCamAppliedRef.current) {
          initialCamAppliedRef.current = true;
          const box = new THREE.Box3().setFromObject(s.charHolder);
          if (!box.isEmpty()) {
            const center = new THREE.Vector3();
            box.getCenter(center);
            const size = new THREE.Vector3();
            box.getSize(size);
            const maxDim = Math.max(size.x, size.y, size.z);
            const fov = s.camera.fov * (Math.PI / 180);
            let dist = (maxDim * 1.55) / Math.sin(fov / 2);
            dist = Math.max(1.8, Math.min(6.5, dist));
            s.controls.target.copy(center);
            s.camera.position.set(
              center.x + dist * 0.48,
              center.y + size.y * 0.14,
              center.z + dist * 0.84
            );
            s.controls.update();
          }
        }

        const helper = new THREE.SkeletonHelper(inst.scaledRoot);
        helper.visible = latestRef.current.showSkeleton;
        s.scene.add(helper);
        s.skeletonHelper = helper;

        s.paintableMeshes = prepareObjectForVertexPainting(inst.group);
        s.densityPaintMeshes = [];
        if (paintStrokesRef.current.length > 0) {
          applyVertexPaintStrokesToObject(inst.group, paintStrokesRef.current);
        }
        if (textureDirtyRef.current) {
          applyPbrTextureToObject3D(s.charHolder, textureSettingsRef.current);
        }

        let verts = 0;
        let tris = 0;
        const boneSet = new Set<string>();
        inst.scaledRoot.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.geometry) {
            const pos = obj.geometry.getAttribute('position');
            if (pos) verts += pos.count;
            const idx = obj.geometry.getIndex();
            tris += idx ? Math.floor(idx.count / 3) : pos ? Math.floor(pos.count / 3) : 0;
          }
          if ((obj as THREE.Bone).isBone) {
            boneSet.add(obj.name || obj.uuid);
          }
        });
        setMeshStats({
          verts,
          tris,
          bones: boneSet.size || (assetSnapshot.boneNames?.length ?? 0),
        });
      })();

      return () => {
        cancelled = true;
      };
    }

    const docStructureKey = JSON.stringify({
      ...doc,
      handGrip: undefined,
      voiceProfile: undefined,
      wardrobe: undefined,
      wardrobeConformNonce: undefined,
    });
    if (
      st.built &&
      st.rigController &&
      lastBuiltStructureKeyRef.current === docStructureKey
    ) {
      const g = THREE.MathUtils.clamp(doc.handGrip ?? 0.18, 0, 1);
      st.built.root.userData.defaultHandGrip = g;
      st.rigController.setBaseHandGrip(g);
      return;
    }

    const targetRes = isSliderActive
      ? 36
      : doc.sculptData?.enabled
      ? Math.max(crispResMode ? 64 : 44, Math.min(78, doc.sculptData.resolution))
      : crispResMode
      ? 64
      : 44;
    const delayMs = isSliderActive ? 12 : 45;

    const timer = window.setTimeout(() => {
      lastBuiltStructureKeyRef.current = docStructureKey;
      st.wardrobeHandle?.dispose();
      st.wardrobeHandle = null;
      const built = buildCharacterRigAndMesh(doc, targetRes, true, false);
      st.segmentOverlay?.dispose();
      st.segmentOverlay = null;
      if (st.skeletonHelper) {
        st.scene.remove(st.skeletonHelper);
        st.skeletonHelper.dispose();
        st.skeletonHelper = null;
      }
      if (st.importedInstance?.mixer) {
        st.importedInstance.mixer.stopAllAction();
      }
      st.importedInstance = null;
      st.lastAnimSlot = null;
      disposeObject3D(st.charHolder);
      st.charHolder.clear();
      const savedAsset = editingAssetId
        ? store.customAssets.find((a) => a.id === editingAssetId)
        : undefined;
      st.charHolder.add(built.root);
      st.charHolder.updateMatrixWorld(true);
      const sculptParts = st.sculptSession.rebindRoot(built.root, sculptDataRef.current, st.renderer);
      setSculptPartList(sculptParts);
      setSculptDetailPartKey((prev) =>
        sculptParts.some((p) => p.key === prev) ? prev : sculptParts[0]?.key ?? ''
      );
      setSculptDetailActive(false);
      setSculptSelectionCount(0);

      if (!initialCamAppliedRef.current) {
        initialCamAppliedRef.current = true;
        st.charHolder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(st.charHolder);
        if (!box.isEmpty()) {
          const center = new THREE.Vector3();
          box.getCenter(center);
          const size = new THREE.Vector3();
          box.getSize(size);
          const maxDim = Math.max(size.x, size.y, size.z);
          const fov = st.camera.fov * (Math.PI / 180);
          let dist = (maxDim * 1.5) / Math.sin(fov / 2);
          dist = Math.max(1.8, Math.min(6.5, dist));
          st.controls.target.copy(center);
          st.camera.position.set(center.x + dist * 0.52, center.y + size.y * 0.15, center.z + dist * 0.82);
          st.controls.update();
        }
      }

      const helper = new THREE.SkeletonHelper(built.root);
      helper.visible = latestRef.current.showSkeleton;
      st.scene.add(helper);

      const info = inspectModelSkeleton(built.root);
      const baseDefaults = createDefaultRigSettings(info, false);
      const savedRig = savedAsset?.rigSettings;
      const rigSettings = computeCharacterMakerRigSettings(
        doc,
        baseDefaults,
        savedRig,
        true
      );
      const rigCtrl = new ProceduralRigController(
        st.charHolder,
        built.root,
        rigSettings,
        savedAsset?.customAnimations,
        savedAsset?.defaultSlotPresets
      );
      rigCtrl.setBaseHandGrip(doc.handGrip ?? 0.18);
      rigCtrl.setSpeechOwnerKey('characterMaker_preview');

      st.built = built;
      st.skeletonHelper = helper;
      st.rigController = rigCtrl;
      syncPreviewGripProp(
        built.root,
        latestRef.current.previewHeldObject,
        doc.handScale,
        rigCtrl
      );
      st.paintableMeshes = prepareObjectForVertexPainting(built.root);
      const densityTargets: THREE.Mesh[] = [built.skinnedMesh];
      built.root.traverse((obj) => {
        if (
          obj !== built.skinnedMesh &&
          obj instanceof THREE.Mesh &&
          (Boolean(obj.userData?.isSculptedEar) ||
            obj.name === 'SculptedLeftRoundEar' ||
            obj.name === 'SculptedRightRoundEar' ||
            obj.name === 'CharHairMerged')
        ) {
          densityTargets.push(obj);
        }
      });
      st.densityPaintMeshes = densityTargets;
      if (paintStrokesRef.current.length > 0) {
        applyVertexPaintStrokesToObject(built.root, paintStrokesRef.current);
      }
      if (textureDirtyRef.current) {
        applyPbrTextureToObject3D(st.charHolder, textureSettingsRef.current);
      }
      const curLatest = latestRef.current;
      if (
        curLatest.inspectorTab === 'coat' &&
        curLatest.densityPaintActive &&
        curLatest.densityHeatmapVisible
      ) {
        applyFurDensityHeatmapPreview(
          densityTargets,
          curLatest.furDensityStrokes,
          undefined,
          curLatest.densityBrush.mode
        );
      }
      st.segmentOverlay = createCharacterSegmentOverlay(
        built,
        latestRef.current.activePart,
        latestRef.current.showPartHighlights
      );
      if (doc.wardrobe && Object.values(doc.wardrobe).some(Boolean)) {
        st.wardrobeHandle = mountCharacterMakerWardrobe(built.root, doc.wardrobe);
      }
      setMeshStats({
        verts: built.vertexCount,
        tris: built.triangleCount,
        bones: built.bones.length,
      });
      if (pendingFocusPartRef.current) {
        const pendingPart = pendingFocusPartRef.current;
        pendingFocusPartRef.current = null;
        focusBodyPart(pendingPart);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    doc,
    crispResMode,
    isSliderActive,
    syncPreviewGripProp,
    isImportedGlbMode,
    editingAsset?.id,
  ]);

  // Fast-path: mount/update conforming wardrobe & Reconform without rebuilding SDF body geometry
  useEffect(() => {
    const st = studioRef.current;
    if (!st?.built?.root) return;
    st.wardrobeHandle?.dispose();
    st.wardrobeHandle = null;
    if (doc.wardrobe && Object.values(doc.wardrobe).some(Boolean)) {
      st.wardrobeHandle = mountCharacterMakerWardrobe(st.built.root, doc.wardrobe);
    }
  }, [doc.wardrobe, doc.wardrobeConformNonce]);

  const handleReconformWardrobe = useCallback(() => {
    if (!doc.wardrobe || !Object.values(doc.wardrobe).some(Boolean)) return;
    updateDoc((d) => ({ ...d, wardrobeConformNonce: (d.wardrobeConformNonce ?? 0) + 1 }), false);
    flashToast('Re-conformed clothing to current body shape');
  }, [doc.wardrobe, flashToast, updateDoc]);

  // Toggle Preview Object in Hand without rebuilding character mesh
  useEffect(() => {
    const builtRoot = studioRef.current?.built?.root;
    if (builtRoot) {
      syncPreviewGripProp(
        builtRoot,
        previewHeldObject,
        doc.handScale,
        studioRef.current?.rigController
      );
    }
  }, [previewHeldObject, doc.handScale, syncPreviewGripProp]);

  // Update active part yellow highlight and segment boundary visibility without rebuilding mesh
  useEffect(() => {
    const ov = studioRef.current?.segmentOverlay;
    if (!ov) return;
    ov.setActivePart(activePart);
    ov.setVisible(showPartHighlights);
  }, [activePart, showPartHighlights]);

  // Replay non-destructive vertex paint strokes without rebuilding Marching Cubes
  useEffect(() => {
    const st = studioRef.current;
    const root = st?.built?.root ?? st?.importedInstance?.group;
    if (!st || !root || st.paintSession.brushing) return;
    resetObjectVertexPaint(root);
    if (paintStrokes.length > 0) {
      applyVertexPaintStrokesToObject(root, paintStrokes);
    }
  }, [paintStrokes]);

  // Live Fur Density Map heatmap preview toggle
  useEffect(() => {
    const st = studioRef.current;
    const root = st?.built?.root;
    if (!st || !root || st.furDensitySession.brushing) return;
    const showMap =
      inspectorTab === 'coat' &&
      isFurCoatMode &&
      densityPaintActive &&
      densityHeatmapVisible;
    if (showMap) {
      applyFurDensityHeatmapPreview(
        st.densityPaintMeshes,
        doc.surfaceCoat?.furDensityStrokes ?? [],
        undefined,
        densityBrush.mode
      );
    } else {
      const restored = clearFurDensityHeatmapPreview(st.densityPaintMeshes);
      if (restored && paintStrokesRef.current.length > 0) {
        applyVertexPaintStrokesToObject(root, paintStrokesRef.current);
      }
    }
  }, [
    inspectorTab,
    isFurCoatMode,
    densityPaintActive,
    densityHeatmapVisible,
    densityBrush.mode,
    doc.surfaceCoat?.furDensityStrokes,
  ]);

  useEffect(() => {
    studioRef.current?.faceSculptSession.setGroupFilter(faceSculptGroupFilter);
  }, [faceSculptGroupFilter]);

  useEffect(() => {
    if (!faceSculptPinsActive) {
      setFaceSculptFeedback(null);
      setFaceSculptGroupFilter(null);
      setHoveredLegendGroup(null);
    }
  }, [faceSculptPinsActive]);

  // Turn off Fur Density Paint mode automatically if coat switches away from fur/feathers
  useEffect(() => {
    if (!isFurCoatMode && densityPaintActive) {
      setDensityPaintActive(false);
    }
  }, [isFurCoatMode, densityPaintActive]);

  // Keep Orbit + Pan smoothly accessible across all modes (empty canvas always orbits; Right/Middle/Shift+Left always pan)
  useEffect(() => {
    const st = studioRef.current;
    if (!st) return;
    const panLeft =
      inspectorTab === 'meshSculpt' &&
      sculptInteractionTool === 'pan' &&
      !spaceOrbiting;
    st.controls.enablePan = true;
    st.controls.screenSpacePanning = true;
    st.controls.enableZoom = true;
    st.controls.enableRotate = !sculptLockedView;
    st.controls.mouseButtons = panLeft
      ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    st.controls.touches = {
      ONE: panLeft ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    if (!(inspectorTab === 'paint' && paintTool === 'paint' && !spaceOrbiting)) {
      st.paintSession.hideCursor();
    }
    if (!isDensityBrushActive || spaceOrbiting) {
      st.furDensitySession.hideCursor();
    }
    if (!(inspectorTab === 'meshSculpt' && sculptInteractionTool === 'sculpt' && !spaceOrbiting)) {
      st.sculptSession.hideCursor();
    }
  }, [
    inspectorTab,
    paintTool,
    spaceOrbiting,
    isDensityBrushActive,
    sculptInteractionTool,
    sculptLockedView,
  ]);

  // Keep wireframe shading, clay preview & vertex dots visible only inside Mesh Sculpt, and clean up on tab switch
  useEffect(() => {
    const st = studioRef.current;
    if (!st) return;
    if (inspectorTab === 'meshSculpt') {
      st.sculptSession.setClayPreview(sculptClayPreview);
      st.sculptSession.setShadingMode(sculptShadingMode);
      st.sculptSession.setShowVertices(sculptShowVertices);
    } else {
      st.sculptSession.hideCursor();
      if (st.sculptSession.hasActiveDetailSession) {
        st.sculptSession.discardDetailSession(true);
        setSculptDetailActive(false);
      }
      st.sculptSession.setClayPreview(false);
      st.sculptSession.setShadingMode('shaded');
      st.sculptSession.setShowVertices(false);
      if (sculptLockedView) {
        setSculptLockedView(null);
      }
      setShowPosePopover(false);
    }
  }, [inspectorTab, sculptClayPreview, sculptShadingMode, sculptShowVertices, sculptLockedView]);

  const handleSelectSculptLockedView = useCallback((view: SculptLockedViewId) => {
    const st = studioRef.current;
    if (!st) return;
    if (sculptLockedView === view) {
      setSculptLockedView(null);
      flashToast('Camera unlocked — free 3D orbit enabled');
      return;
    }
    setCameraPreset(null);
    st.cameraFocusAnim = null;
    st.charHolder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(st.charHolder);
    const center = new THREE.Vector3(0, 0.85, 0);
    let dist = 2.6;
    if (!box.isEmpty()) {
      box.getCenter(center);
      const size = new THREE.Vector3();
      box.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z, 0.8);
      const fov = st.camera.fov * (Math.PI / 180);
      dist = THREE.MathUtils.clamp((maxDim * 1.35) / Math.sin(fov / 2), 1.4, 6.2);
    }
    const dirMap: Record<SculptLockedViewId, THREE.Vector3> = {
      front: new THREE.Vector3(0, 0, 1),
      back: new THREE.Vector3(0, 0, -1),
      left: new THREE.Vector3(-1, 0, 0),
      right: new THREE.Vector3(1, 0, 0),
      top: new THREE.Vector3(0, 1, 0.001).normalize(),
    };
    st.controls.target.copy(center);
    st.camera.position.copy(center).addScaledVector(dirMap[view], dist);
    st.controls.update();
    setSculptLockedView(view);
    flashToast(`Locked ${view.toUpperCase()} view · Pan & zoom freely · Click again to unlock`);
  }, [flashToast, sculptLockedView]);

  // Character Maker Undo / Redo keyboard shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y)
  useEffect(() => {
    const onUndoRedoKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
        if (tag === 'INPUT') {
          const inputType = (target as HTMLInputElement).type;
          if (
            inputType !== 'range' &&
            inputType !== 'checkbox' &&
            inputType !== 'button' &&
            inputType !== 'color'
          ) {
            return;
          }
        }
      }
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if (key === 'y') {
        e.preventDefault();
        e.stopPropagation();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onUndoRedoKeyDown, true);
    return () => window.removeEventListener('keydown', onUndoRedoKeyDown, true);
  }, [handleRedo, handleUndo]);

  // Sculpt, Paint & Fur Density keyboard shortcuts: Space to orbit, [ / ] resize brush, G/M/L/V/W in Mesh Sculpt
  useEffect(() => {
    const anyInteractiveMode =
      inspectorTab === 'paint' ||
      inspectorTab === 'meshSculpt' ||
      (inspectorTab === 'coat' && densityPaintActive && isFurCoatMode);
    if (!anyInteractiveMode) {
      setSpaceOrbiting(false);
      return;
    }
    const isTextInput = (el: EventTarget | null) =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInput(e.target) || e.ctrlKey || e.metaKey) return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setSpaceOrbiting(true);
      } else if (e.key === '[') {
        if (inspectorTab === 'meshSculpt') {
          setSculptBrushSize((prev) => Math.max(0.03, Number((prev - 0.02).toFixed(2))));
        } else if (inspectorTab === 'coat' && densityPaintActive) {
          setDensityBrush((prev) => ({
            ...prev,
            radius: Math.max(0.04, Number((prev.radius - 0.02).toFixed(2))),
          }));
        } else {
          setPaintBrush((prev) => ({
            ...prev,
            radius: Math.max(0.04, Number((prev.radius - 0.04).toFixed(2))),
          }));
        }
      } else if (e.key === ']') {
        if (inspectorTab === 'meshSculpt') {
          setSculptBrushSize((prev) => Math.min(0.55, Number((prev + 0.02).toFixed(2))));
        } else if (inspectorTab === 'coat' && densityPaintActive) {
          setDensityBrush((prev) => ({
            ...prev,
            radius: Math.min(0.45, Number((prev.radius + 0.02).toFixed(2))),
          }));
        } else {
          setPaintBrush((prev) => ({
            ...prev,
            radius: Math.min(1.2, Number((prev.radius + 0.04).toFixed(2))),
          }));
        }
      } else if (inspectorTab === 'meshSculpt') {
        const k = e.key.toLowerCase();
        if (k === 'g') {
          setSculptInteractionTool('sculpt');
          setSculptActiveTool('grab');
        } else if (k === 'm' && !sculptDetailActive) {
          setSculptInteractionTool('sculpt');
          setSculptActiveTool('marquee');
        } else if (k === 'l' && !sculptDetailActive) {
          setSculptInteractionTool('sculpt');
          setSculptActiveTool('lasso');
        } else if (k === 'v') {
          setSculptShowVertices((v) => !v);
        } else if (k === 'w') {
          setSculptShadingMode((m) =>
            m === 'shaded' ? 'shadedWire' : m === 'shadedWire' ? 'wireframe' : 'shaded'
          );
        } else if (k === 'c') {
          setSculptClayPreview((v) => !v);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpaceOrbiting(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [inspectorTab, densityPaintActive, isFurCoatMode, sculptDetailActive]);

  const focusBodyPart = useCallback((partKey: CharacterBodyPartKey) => {
    const st = studioRef.current;
    if (!st) return;
    const built = st.built;
    if (!built) {
      pendingFocusPartRef.current = partKey;
      return;
    }

    const anchor = built.partAnchors.find((a) => a.key === partKey)?.worldPos;
    const guides = built.segmentGuides?.filter((g) => g.partKey === partKey) ?? [];
    const isArmPart = partKey === 'upperArm' || partKey === 'lowerArm' || partKey === 'extraArm';
    const isLegPair = partKey === 'upperLeg' || partKey === 'lowerLeg' || partKey === 'extraLeg';

    const selectedGuides = isArmPart
      ? guides.filter((g) => {
          const avgX =
            g.rings.length > 0
              ? g.rings.reduce((acc, r) => acc + r.center[0], 0) / g.rings.length
              : 0;
          return avgX >= -0.02;
        })
      : guides;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const sampleGuides = selectedGuides.length > 0 ? selectedGuides : guides;
    for (const g of sampleGuides) {
      for (const r of g.rings) {
        const rad = Math.max(r.rx, r.rz, 0.04);
        minX = Math.min(minX, r.center[0] - rad);
        maxX = Math.max(maxX, r.center[0] + rad);
        minY = Math.min(minY, r.center[1] - rad);
        maxY = Math.max(maxY, r.center[1] + rad);
        minZ = Math.min(minZ, r.center[2] - rad);
        maxZ = Math.max(maxZ, r.center[2] + rad);
      }
    }

    const hasBounds = Number.isFinite(minX) && Number.isFinite(maxX);
    const center = new THREE.Vector3(
      hasBounds ? (minX + maxX) * 0.5 : anchor?.x ?? 0,
      hasBounds ? (minY + maxY) * 0.5 : anchor?.y ?? 0.9,
      hasBounds ? (minZ + maxZ) * 0.5 : anchor?.z ?? 0
    );
    if (isLegPair) {
      center.x = 0;
    } else if (anchor && !hasBounds) {
      center.copy(anchor);
    } else if (
      anchor &&
      (partKey === 'head' ||
        partKey === 'neck' ||
        partKey === 'belly' ||
        partKey === 'hips' ||
        partKey === 'torso')
    ) {
      center.x = anchor.x;
      center.z = anchor.z;
    }

    const extraPadY = partKey === 'head' ? 0.14 : partKey === 'headCrown' ? 0.1 : 0.06;
    const halfH = hasBounds ? Math.max(0.08, (maxY - minY) * 0.5 + extraPadY) : 0.22;
    const halfW = hasBounds ? Math.max(0.08, (maxX - minX) * 0.5 + 0.07) : 0.22;

    const minDistByPart: Record<CharacterBodyPartKey, number> = {
      head: 1.15,
      headCrown: 0.95,
      headJaw: 0.9,
      muzzle: 0.82,
      neck: 0.92,
      torso: 1.25,
      belly: 1.18,
      hips: 1.15,
      upperArm: 1.0,
      lowerArm: 0.95,
      upperLeg: 1.12,
      lowerLeg: 1.08,
      tail: 1.32,
      extraArm: 1.08,
      extraLeg: 1.22,
    };

    const halfFovRad = THREE.MathUtils.degToRad((st.camera.fov || 40) * 0.5);
    const tanHalfFov = Math.max(0.15, Math.tan(halfFovRad));
    const aspect = Math.max(0.6, st.camera.aspect || 1.3);
    const distV = (halfH * 2.2) / tanHalfFov;
    const distH = (halfW * 2.2) / (tanHalfFov * aspect);
    const minDist = minDistByPart[partKey] ?? 1.05;
    const dist = THREE.MathUtils.clamp(Math.max(distV, distH, minDist), minDist, 3.2);

    const dir = new THREE.Vector3(0.06, 0.06, 0.996);
    if (partKey === 'tail') {
      dir.set(0.62, 0.2, -0.76);
    } else if (partKey === 'extraLeg') {
      dir.set(0.45, 0.12, 0.88);
    } else if (partKey === 'muzzle') {
      dir.set(0.28, 0.05, 0.96);
    } else if (isArmPart) {
      dir.set(0.14, 0.06, 0.99);
    } else if (partKey === 'headJaw' || partKey === 'neck') {
      dir.set(0.08, 0.02, 0.996);
    } else if (partKey === 'headCrown') {
      dir.set(0.06, 0.14, 0.988);
    }
    dir.normalize();

    const targetPos = center.clone().addScaledVector(dir, dist);
    if (targetPos.y < 0.28) targetPos.y = 0.28;

    st.cameraFocusAnim = {
      targetPos,
      targetLook: center,
    };
  }, []);

  const selectBodyPart = useCallback(
    (partKey: CharacterBodyPartKey, openBodyTab = false) => {
      setActivePart(partKey);
      if (openBodyTab) {
        setInspectorTab('body');
      }
      setCameraPreset(null);
      focusBodyPart(partKey);
    },
    [focusBodyPart]
  );

  // Camera framing presets
  useEffect(() => {
    const st = studioRef.current;
    if (!st || !cameraPreset) return;
    let hy = 1.35;
    let cy = 0.82;
    let bodyScale = 1;
    const headAnchor = st.built?.partAnchors.find((a) => a.key === 'head')?.worldPos;
    if (headAnchor) {
      hy = headAnchor.y;
    } else if (st.importedInstance) {
      st.charHolder.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(st.charHolder);
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        box.getSize(size);
        hy = box.min.y + size.y * 0.84;
        cy = box.min.y + size.y * 0.5;
        bodyScale = THREE.MathUtils.clamp(size.y / 1.65, 0.75, 1.8);
      }
    }

    const targetPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    if (cameraPreset === 'face') {
      targetPos.set(0.24 * bodyScale, hy + 0.03 * bodyScale, 1.05 * bodyScale);
      targetLook.set(0, hy - 0.01 * bodyScale, 0.08);
    } else if (cameraPreset === 'side') {
      targetPos.set(2.85 * bodyScale, cy + 0.23 * bodyScale, 0.15);
      targetLook.set(0, cy, 0);
    } else if (cameraPreset === 'back') {
      targetPos.set(-0.35 * bodyScale, cy + 0.43 * bodyScale, -2.75 * bodyScale);
      targetLook.set(0, cy, 0);
    } else {
      targetPos.set(1.55 * bodyScale, cy + 0.52 * bodyScale, 2.72 * bodyScale);
      targetLook.set(0, cy, 0);
    }

    if (!initialCamAppliedRef.current) {
      initialCamAppliedRef.current = true;
      st.cameraFocusAnim = null;
      st.camera.position.copy(targetPos);
      st.controls.target.copy(targetLook);
      st.controls.update();
    } else {
      st.cameraFocusAnim = { targetPos, targetLook };
    }
  }, [cameraPreset, cameraNonce]);

  const isAssetActiveInStory = useMemo(() => {
    if (storyContext) return true;
    if (!editingAssetId) return false;
    return doesStorySceneContainCustomAsset(
      store.currentProject?.storyScene,
      editingAssetId,
      store.currentProject,
      store.currentLevel
    );
  }, [editingAssetId, store.currentLevel, store.currentProject, storyContext]);

  // Save rigged character .glb + characterRecipe to Chars (`category: 'character'`)
  // For imported GLB characters (no characterRecipe), preserve their original rigged GLB binary and update metadata/paint/thumbnail safely.
  const handleSaveCharacter = async (opts?: {
    asCopy?: boolean;
    placeNow?: boolean;
    setAsHero?: boolean;
    syncStory?: boolean;
    quietStoryUndo?: boolean;
  }): Promise<string | null> => {
    const cleanName = charName.trim() || 'Custom Character';
    setSaving(true);
    try {
      const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
      const sculptToSave =
        sculptDataRef.current && hasSculptEdits(sculptDataRef.current)
          ? cloneSculptAssetData(sculptDataRef.current) ?? undefined
          : undefined;

      if (isImportedGlbMode && editingAsset) {
        let savedMeta: CustomAssetMeta;
        if (opts?.asCopy) {
          const dup = await store.duplicateCustomAsset(editingAsset.id);
          if (!dup) throw new Error('Could not duplicate imported character');
          const nextThumb = await regenerateCustomAssetThumbnail(
            dup.id,
            dup.category,
            strokesToSave
          );
          savedMeta = {
            ...dup,
            name: cleanName !== editingAsset.name ? cleanName : dup.name,
            vertexPaintStrokes: strokesToSave,
            sculptData: sculptToSave,
            ...(nextThumb ? { thumbnailDataUrl: nextThumb } : {}),
            updatedAt: new Date().toISOString(),
          };
          await store.updateCustomAssetMeta(savedMeta);
          setEditingAssetId(savedMeta.id);
        } else {
          const nextThumb = await regenerateCustomAssetThumbnail(
            editingAsset.id,
            editingAsset.category,
            strokesToSave
          );
          savedMeta = {
            ...editingAsset,
            name: cleanName,
            vertexPaintStrokes: strokesToSave,
            sculptData: sculptToSave,
            ...(nextThumb ? { thumbnailDataUrl: nextThumb } : {}),
            updatedAt: new Date().toISOString(),
          };
          await store.updateCustomAssetMeta(savedMeta);
        }

        const shouldSyncToStory =
          !opts?.asCopy &&
          (opts?.syncStory || (autoSyncStory && (Boolean(storyContext) || isAssetActiveInStory)));
        if (shouldSyncToStory) {
          store.syncCharacterToStory({
            assetId: savedMeta.id,
            assetName: savedMeta.name,
            storyContext,
            recordUndo: !opts?.quietStoryUndo,
          });
          setDirtySinceSync(false);
          flashToast(`Synced "${savedMeta.name}" back to Story Mode`);
        } else {
          if (!opts?.asCopy) {
            setDirtySinceSync(false);
          }
          flashToast(opts?.asCopy ? `Saved copy "${savedMeta.name}"` : `Updated "${savedMeta.name}"`);
        }

        if (opts?.setAsHero && store.currentProject) {
          store.updateProject('assign custom hero', (p) => ({
            ...p,
            heroCustomAssetId: savedMeta.id,
          }));
          flashToast(`Assigned "${savedMeta.name}" as your playable Hero!`);
        } else if (opts?.placeNow) {
          const hero = store.currentLevel?.entities.find((e) => e.kind === 'hero');
          const bx = hero ? Math.min(0.86, hero.position.x + 0.08) : 0.5;
          const by = hero ? Math.min(0.86, hero.position.y + 0.06) : 0.5;
          store.addEntity('npc', savedMeta.name, { x: bx, y: by }, savedMeta.id);
          flashToast(`Saved & dropped "${savedMeta.name}" into level`);
        }
        return savedMeta.id;
      }

      const docToSave: CharacterMakerDoc = {
        ...doc,
        vertexPaintStrokes: strokesToSave,
      };
      const { buffer, built } = await buildAndExportCharacterDocToGlb(docToSave, 54);
      const targetId = opts?.asCopy ? undefined : editingAssetId ?? undefined;
      const existingAsset = targetId
        ? store.customAssets.find((a) => a.id === targetId)
        : undefined;
      const saveInfo = inspectModelSkeleton(built.root);
      const saveBaseDefaults = createDefaultRigSettings(saveInfo, false);
      const rigSettingsToSave = computeCharacterMakerRigSettings(
        docToSave,
        saveBaseDefaults,
        existingAsset?.rigSettings,
        true
      );
      const meta = await store.saveGeneratedAsset({
        existingAssetId: targetId,
        name: cleanName,
        category: 'character',
        buffer,
        characterRecipe: docToSave,
        vertexPaintStrokes: strokesToSave,
        sculptData: sculptToSave ?? null,
        rigSettings: rigSettingsToSave,
        keepMetricScale: true,
      });
      setEditingAssetId(meta.id);

      const shouldSyncToStory =
        !opts?.asCopy &&
        (opts?.syncStory || (autoSyncStory && (Boolean(storyContext) || isAssetActiveInStory)));
      if (shouldSyncToStory) {
        store.syncCharacterToStory({
          assetId: meta.id,
          assetName: meta.name,
          storyContext,
          recordUndo: !opts?.quietStoryUndo,
        });
        setDirtySinceSync(false);
        flashToast(`Synced "${meta.name}" back to Story Mode`);
      } else {
        if (!opts?.asCopy) {
          setDirtySinceSync(false);
        }
        flashToast(targetId ? `Updated "${meta.name}"` : `Saved "${meta.name}" to Chars`);
      }

      if (opts?.setAsHero && store.currentProject) {
        store.updateProject('assign custom hero', (p) => ({
          ...p,
          heroCustomAssetId: meta.id,
        }));
        flashToast(`Assigned "${meta.name}" as your playable Hero!`);
      } else if (opts?.placeNow) {
        const hero = store.currentLevel?.entities.find((e) => e.kind === 'hero');
        const bx = hero ? Math.min(0.86, hero.position.x + 0.08) : 0.5;
        const by = hero ? Math.min(0.86, hero.position.y + 0.06) : 0.5;
        store.addEntity('npc', meta.name, { x: bx, y: by }, meta.id);
        flashToast(`Saved & dropped "${meta.name}" into level`);
      }
      return meta.id;
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'Character export failed');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleSyncToStoryAndMaybeReturn = async (closeAfter: boolean) => {
    if (saving) return;
    const savedId = await handleSaveCharacter({ syncStory: true });
    if (savedId && closeAfter) {
      onClose();
    }
  };

  const handleAddToStory = async () => {
    if (saving) return;
    const savedId = await handleSaveCharacter();
    if (!savedId) return;
    const finalName = charName.trim() || 'Custom Character';
    if (!isAssetActiveInStory) {
      store.addCharacterToStory({ assetId: savedId, assetName: finalName });
    } else {
      store.syncCharacterToStory({ assetId: savedId, assetName: finalName, storyContext });
    }
    store.closeCharacterMaker();
    store.setSelectedTab('story');
  };

  const handleRequestClose = async () => {
    if (saving) return;
    if (autoSyncStory && dirtySinceSync && isAssetActiveInStory) {
      await handleSyncToStoryAndMaybeReturn(true);
      return;
    }
    onClose();
  };

  const handleOpenAttributesModal = async () => {
    const id = editingAssetId ?? (await handleSaveCharacter());
    if (id) {
      store.setAttributeModifierTarget({ kind: 'assetMeta', assetId: id });
    }
  };

  useRegisterStudioAiBridge({
    id: 'modal-character',
    context: 'character',
    title: `Character Maker · ${charName}`,
    subtitle: 'AI sculpts clay body proportions, face, coat & extras',
    saveLabel: 'Save to Chars',
    getSnapshot: () => ({
      name: charName,
      presetId: doc.presetId,
      humanoidStyle:
        doc.humanoidStyle ?? (doc.presetId === 'stylizedHumanoid' ? 'stylized' : 'realistic'),
      shoulderWidth: doc.shoulderWidth,
      shoulderDrape: doc.shoulderDrape,
      bellyForwardCurve: doc.bellyForwardCurve,
      hipWidth: doc.hipWidth,
      faceLowerWidth: doc.faceLowerWidth,
      faceLowerSquareness: doc.faceLowerSquareness,
      faceChinFlatten: doc.faceChinFlatten,
      noseOffsetX: doc.noseOffsetX,
      materialFinish: doc.materialFinish,
      detailMaterials: doc.detailMaterials,
      fingerThickness: doc.fingerThickness,
      fingertipPuff: doc.fingertipPuff,
      nostrilsEnabled: doc.nostrilsEnabled,
      nostrilStyle: doc.nostrilStyle,
      nostrilDepth: doc.nostrilDepth,
      nostrilEdgeSoftness: doc.nostrilEdgeSoftness,
      nostrilRimPuff: doc.nostrilRimPuff,
      nostrilRimWidth: doc.nostrilRimWidth,
      nostrilRimThickness: doc.nostrilRimThickness,
      nostrilSurfaceOffset: doc.nostrilSurfaceOffset,
      nostrilScaleX: doc.nostrilScaleX,
      nostrilScaleY: doc.nostrilScaleY,
      hairStyle: doc.hairStyle,
      earStyle: doc.earStyle,
      tailStyle: doc.tailStyle,
    }),
    applyResult: (raw, options) => {
      const res = sanitizeCharacterMakerResult(
        raw,
        options?.modifyExisting ? doc : undefined,
        options?.characterGuide,
        options?.prompt
      );
      recordPreChangeSnapshot(captureHistoryEntry());
      if (!options?.modifyExisting) {
        setEditingAssetId(null);
      }
      const nextCharName =
        options?.modifyExisting && typeof raw.name !== 'string' ? charName : res.name;
      charNameRef.current = nextCharName;
      setCharName(nextCharName);
      docRef.current = res.doc;
      setDoc(res.doc);
      const nextPaint = Array.isArray(res.doc.vertexPaintStrokes)
        ? (JSON.parse(JSON.stringify(res.doc.vertexPaintStrokes)) as VertexPaintStroke[])
        : [];
      paintStrokesRef.current = nextPaint;
      setPaintStrokes(nextPaint);
      sculptDataRef.current = null;
      setSculptData(null);
      setPaintRedoStack([]);
      setDensityRedoStack([]);
      flashToast(res.summary);
      return res.summary;
    },
    saveAsset: async (suggestedName) => {
      if (suggestedName) setCharName(suggestedName);
      const id = await handleSaveCharacter();
      return id ? `Saved "${suggestedName || charName}" to Chars` : 'Save failed';
    },
  });

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const safeFileSlug = () =>
    (charName.trim() || 'custom-character')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-character';

  const handleExportCharacterJson = () => {
    const strokesToSave = paintStrokes.length > 0 ? paintStrokes : undefined;
    const payload = {
      format: 'maker-character-recipe',
      version: 1,
      name: charName.trim() || 'Custom Character',
      doc: { ...doc, vertexPaintStrokes: strokesToSave },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `${safeFileSlug()}.makerchar.json`);
    setShowLoadMenu(false);
    flashToast(`Downloaded "${charName.trim() || 'Character'}" recipe (.makerchar.json)`);
  };

  const handleExportCharacterGlb = async () => {
    setSaving(true);
    try {
      const st = studioRef.current;
      const liveRoot = st?.importedInstance?.group ?? st?.built?.root ?? null;
      if (liveRoot && sculptDataRef.current && hasSculptEdits(sculptDataRef.current)) {
        st?.sculptSession.setClayPreview(false);
        st?.sculptSession.setShadingMode('shaded');
        st?.sculptSession.setShowVertices(false);
        try {
          await exportSculptedGroupToGlb(liveRoot, safeFileSlug());
        } finally {
          if (inspectorTab === 'meshSculpt') {
            st?.sculptSession.setClayPreview(sculptClayPreview);
            st?.sculptSession.setShadingMode(sculptShadingMode);
            st?.sculptSession.setShowVertices(sculptShowVertices);
          }
        }
        setShowLoadMenu(false);
        flashToast(`Downloaded sculpted 3D model (.glb)`);
        return;
      }

      let buffer: ArrayBuffer | null = null;
      if (isImportedGlbMode && editingAsset) {
        buffer = await getAssetBlob(editingAsset.id);
        if (!buffer) throw new Error('Original GLB binary not found');
      } else {
        const exported = await buildAndExportCharacterDocToGlb(doc, 54);
        buffer = exported.buffer;
      }
      const blob = new Blob([buffer], { type: 'model/gltf-binary' });
      triggerDownload(blob, `${safeFileSlug()}.glb`);
      setShowLoadMenu(false);
      flashToast(`Downloaded rigged 3D model (.glb)`);
    } catch (err) {
      flashToast(err instanceof Error ? err.message : 'GLB download failed');
    } finally {
      setSaving(false);
    }
  };

  const handleImportCharacterFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { name?: string; doc?: CharacterMakerDoc } & Partial<CharacterMakerDoc>;
      const importedDoc =
        parsed && typeof parsed === 'object' && parsed.doc && parsed.doc.head && parsed.doc.torso
          ? parsed.doc
          : parsed && parsed.head && parsed.torso
          ? (parsed as CharacterMakerDoc)
          : null;
      if (!importedDoc) {
        flashToast('Invalid character file — expected a .makerchar.json export');
        return;
      }
      const nextName =
        (typeof parsed.name === 'string' && parsed.name.trim()) ||
        file.name.replace(/\.(makerchar\.)?json$/i, '') ||
        'Imported Character';
      recordPreChangeSnapshot(captureHistoryEntry());
      setEditingAssetId(null);
      charNameRef.current = nextName;
      setCharName(nextName);
      const nextPaint = Array.isArray(importedDoc.vertexPaintStrokes)
        ? (JSON.parse(JSON.stringify(importedDoc.vertexPaintStrokes)) as VertexPaintStroke[])
        : [];
      paintStrokesRef.current = nextPaint;
      setPaintStrokes(nextPaint);
      sculptDataRef.current = null;
      setSculptData(null);
      setPaintRedoStack([]);
      setDensityRedoStack([]);
      docRef.current = importedDoc;
      setDoc(importedDoc);
      setShowLoadMenu(false);
      flashToast(`Loaded "${nextName}" from file — click Save to Chars to add to library`);
    } catch {
      flashToast('Could not read character JSON file');
    }
  };

  const ext = resolveCharacterExtras(doc);
  const activeProfile = getLimbProfile(doc, activePart);
  const startSliderDrag = () => {
    activeSliderKeyRef.current = `slider:${++gestureSeqRef.current}`;
    setIsSliderActive(true);
  };
  const endSliderDrag = () => {
    activeSliderKeyRef.current = null;
    setIsSliderActive(false);
  };

  const applyMuzzleUpdate = (updater: (prev: CharacterMuzzleConfig) => CharacterMuzzleConfig, recordHistory = false) => {
    updateDoc((d) => {
      const nextMuzzle = updater(resolveCharacterExtras(d).muzzle);
      return {
        ...d,
        muzzle: nextMuzzle,
        snoutLength: nextMuzzle.preset === 'none' ? 0 : nextMuzzle.length,
        snoutWidth: nextMuzzle.segments[2].rx,
        snoutColor: nextMuzzle.color,
      };
    }, recordHistory);
  };

  const renderSliderRow = createSliderRowRenderer(startSliderDrag, endSliderDrag);
  const renderColorRow = renderColorRowControl;
  const renderBrowRidgeToolSection = () => (
    <BrowRidgeToolSection
      doc={doc}
      ext={ext}
      browRidgeEditSide={browRidgeEditSide}
      setBrowRidgeEditSide={setBrowRidgeEditSide}
      updateDoc={updateDoc}
      renderSliderRow={renderSliderRow}
      renderColorRow={renderColorRow}
    />
  );

  const activePartLabel =
    inspectorTab === 'limbs' && selectedExtremity
      ? selectedExtremity === 'hands'
        ? 'Hands & Grip'
        : 'Feet & Paws'
      : BODY_PART_ITEMS.find((b) => b.key === activePart)?.label ?? String(activePart);

  const isSculptMode =
    inspectorTab === 'body' ||
    inspectorTab === 'limbs' ||
    inspectorTab === 'extras' ||
    inspectorTab === 'meshSculpt';

  const inspectorTabHeading =
    inspectorTab === 'meshSculpt'
      ? '3D MESH SCULPT'
      : isImportedGlbMode
        ? inspectorTab === 'paint'
          ? '3D SURFACE PAINT'
          : 'IMPORTED 3D RIG TOOLS'
        : inspectorTab === 'body'
          ? `PART SHAPER · ${activePartLabel.toUpperCase()}`
          : inspectorTab === 'limbs'
            ? 'HANDS, FEET & EXTRA LIMBS'
            : inspectorTab === 'extras'
              ? 'EARS, TAIL, HORNS & WINGS'
              : inspectorTab === 'eyes'
                ? 'FACE, EYES & VOICE'
                : inspectorTab === 'coat'
                  ? 'HAIR, FUR & GEAR'
                  : '3D SURFACE PAINT';

  const openTextureStudioForActivePart = () => {
    const partCol =
      activePart === 'muzzle'
        ? ext.muzzle.color
        : activePart === 'headCrown' && doc.headCrown
          ? doc.headCrown.color
          : activePart === 'headJaw' && doc.headJaw
            ? doc.headJaw.color
            : getLimbProfile(doc, activePart).color;
    const nextCol = partCol || doc.head.color;
    textureSettingsRef.current = { ...textureSettingsRef.current, color: nextCol };
    setTextureSettings((prev) => ({ ...prev, color: nextCol }));
    setTextureModalOpen(true);
  };

  return (
    <div
      className={`${
        embedded ? 'w-full h-full' : 'fixed inset-0 z-50'
      } flex flex-col bg-[#C8DAC5] dark:bg-[#0A130D] text-slate-900 dark:text-[#EFE9DB] overflow-hidden`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.makerchar.json,application/json"
        onChange={(e) => void handleImportCharacterFile(e)}
        className="hidden"
      />

      {/* CLEAN FLOATING TOP STUDIO BAR */}
      <header
        className={`shrink-0 mx-2.5 ${embedded ? 'mt-2' : 'mt-2.5'} px-3.5 py-2 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-wrap items-center justify-between gap-2 relative z-30`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {/* Studio Brand (hidden when embedded under the top Character tab) */}
          {!embedded && (
            <div className="flex items-center gap-2 pr-2.5 border-r-2 border-[#365B43]/60 shrink-0">
              <div className="w-8 h-8 rounded-xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] flex items-center justify-center shadow-xs shrink-0">
                <User size={16} strokeWidth={2.5} />
              </div>
              <div className="leading-tight hidden sm:block">
                <div className="text-sm font-black uppercase tracking-wider text-slate-900 dark:text-[#F7F3E9]">
                  Character Maker
                </div>
              </div>
            </div>
          )}

          {/* Recessed Hardware Archetype Switch (Parametric) OR Compact Character Name & Switcher (Imported Rig) */}
          {isImportedGlbMode && editingAsset ? (
            <div className="relative flex items-center gap-1.5">
              <div className="inline-flex items-center gap-1 p-0.5 pl-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
                <span className="w-2 h-2 rounded-full bg-[#2BB673] shrink-0" title="Imported 3D Rig" />
                <input
                  type="text"
                  value={charName}
                  onChange={(e) => {
                    setCharName(e.target.value);
                    setDirtySinceSync(true);
                  }}
                  placeholder="Character name…"
                  aria-label="Character name"
                  className="w-32 sm:w-40 h-7 px-1.5 rounded-lg bg-transparent text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:bg-[#E6F0E4] dark:focus:bg-[#15251B]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowLoadMenu((v) => !v);
                    setShowActionsMenu(false);
                    setShowViewPopover(false);
                  }}
                  className={`h-7 px-2 rounded-lg border text-[11px] font-black inline-flex items-center gap-1 shrink-0 transition-colors ${
                    showLoadMenu
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                  }`}
                  title="Switch character or start a new sculptable character"
                >
                  <FolderOpen size={12} />
                  <span>{savedCharacters.length}</span>
                  <ChevronDown size={11} />
                </button>
              </div>

              {showLoadMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowLoadMenu(false)} />
                  <div
                    className={`absolute left-0 top-10 z-40 w-72 rounded-2xl ${EMBOSSED_PANEL_CLASS} p-2.5 space-y-2.5`}
                  >
                    <div className="p-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] space-y-0.5">
                      <div className="text-[10px] font-black uppercase tracking-wider text-[#14653E] dark:text-[#4ADE80]">
                        Imported 3D Rig
                      </div>
                      <div className="text-[11px] font-bold text-slate-800 dark:text-[#CBE0D2] truncate">
                        {editingAsset.fileName}
                      </div>
                      <div className="text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB8A5]">
                        {editingAsset.boneNames?.length ?? 0} bones · {editingAsset.animationClips.length} clips
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between px-0.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                          Saved Characters
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            recordPreChangeSnapshot(captureHistoryEntry());
                            setEditingAssetId(null);
                            const freshDoc = createCharacterPresetDoc('stylizedHumanoid');
                            docRef.current = freshDoc;
                            setDoc(freshDoc);
                            charNameRef.current = 'New Character';
                            setCharName('New Character');
                            paintStrokesRef.current = [];
                            setPaintStrokes([]);
                            sculptDataRef.current = null;
                            setSculptData(null);
                            setSculptLockedView(null);
                            setInspectorTab('body');
                            setShowLoadMenu(false);
                            flashToast('Started a fresh sculptable Character Maker rig');
                          }}
                          className="text-[10.5px] font-black text-[#1D8A52] dark:text-[#F3C454] hover:underline whitespace-nowrap"
                        >
                          + New Character
                        </button>
                      </div>
                      <div className="space-y-1 max-h-52 overflow-y-auto maker-scroll pr-0.5">
                        {savedCharacters.length === 0 ? (
                          <div className="text-[11px] text-[#3C5C47] dark:text-[#9CB8A5] py-1">
                            No saved characters yet.
                          </div>
                        ) : (
                          savedCharacters.map((a) => {
                            const isCurrent = editingAssetId === a.id;
                            return (
                              <button
                                key={a.id}
                                type="button"
                                onClick={() => loadExistingCharacter(a)}
                                className={`w-full flex items-center gap-2 p-1.5 rounded-xl text-left border transition-colors ${
                                  isCurrent
                                    ? 'bg-[#F3C454]/20 border-[#F3C454]'
                                    : 'border-transparent hover:bg-[#D1E2CE] dark:hover:bg-[#0F1C14]'
                                }`}
                              >
                                <AssetThumbnail customAsset={a} size={28} rounded="rounded-lg" />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-extrabold truncate text-slate-900 dark:text-[#F7F3E9]">
                                    {a.name}
                                  </div>
                                </div>
                                {isCurrent && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-[#F3C454] text-[#171C18] text-[9px] font-black shrink-0">
                                    Active
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div
              role="group"
              aria-label="Studio Archetype"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]"
            >
              <button
                type="button"
                className="px-2.5 py-1 rounded-lg text-xs font-black bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm whitespace-nowrap"
              >
                Two-Footed
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  store.openMonsterMaker();
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-extrabold text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23] transition-colors whitespace-nowrap"
                title="Switch to Creature Maker for multi-footed creatures"
              >
                Multi-Footed
              </button>
            </div>
          )}

          {/* Focused Studio Mode Tabs */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
            {(isImportedGlbMode
              ? ([
                  {
                    id: 'meshSculpt',
                    label: '3D Sculpt',
                    active: inspectorTab === 'meshSculpt',
                    onClick: () => setInspectorTab('meshSculpt'),
                  },
                  {
                    id: 'paint',
                    label: paintStrokes.length > 0 ? `Paint (${paintStrokes.length})` : '3D Paint',
                    active: inspectorTab === 'paint',
                    onClick: () => setInspectorTab('paint'),
                  },
                  {
                    id: 'rigTools',
                    label: 'Rig Tools',
                    active: inspectorTab !== 'paint' && inspectorTab !== 'meshSculpt',
                    onClick: () => setInspectorTab('body'),
                  },
                ] as const)
              : ([
                  {
                    id: 'sculpt',
                    label: 'Sculpt',
                    active: isSculptMode,
                    onClick: () =>
                      setInspectorTab((prev) =>
                        prev === 'body' || prev === 'limbs' || prev === 'extras' || prev === 'meshSculpt'
                          ? prev
                          : 'body'
                      ),
                  },
                  { id: 'eyes', label: 'Face', active: inspectorTab === 'eyes', onClick: () => setInspectorTab('eyes') },
                  { id: 'coat', label: 'Hair & Coat', active: inspectorTab === 'coat', onClick: () => setInspectorTab('coat') },
                  {
                    id: 'paint',
                    label: paintStrokes.length > 0 ? `Paint (${paintStrokes.length})` : 'Paint',
                    active: inspectorTab === 'paint',
                    onClick: () => setInspectorTab('paint'),
                  },
                ] as const)
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={mode.onClick}
                className={`px-2.5 py-1 rounded-lg text-xs font-black transition-colors whitespace-nowrap ${
                  mode.active
                    ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                    : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls: Undo/Redo, AI, Contextual Actions Popover, Primary Save CTA, Close */}
        <div className="flex items-center gap-1.5 shrink-0">
          {toast && (
            <span className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#2BB673]/20 border border-[#2BB673] text-[#166E43] dark:text-[#4ADE80] text-[11px] font-extrabold max-w-[220px] truncate">
              <Check size={12} className="shrink-0" />
              <span className="truncate">{toast}</span>
            </span>
          )}

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center disabled:opacity-35 hover:border-[#F3C454]"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center disabled:opacity-35 hover:border-[#F3C454]"
            >
              <Redo2 size={14} />
            </button>
          </div>

          {!isImportedGlbMode && (
            <button
              type="button"
              onClick={() => requestOpenContextualAiModal('character')}
              title="AI Character Designer"
              className={`${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW} px-3 py-1.5 text-xs inline-flex items-center gap-1 whitespace-nowrap`}
            >
              <Sparkles size={13} />
              <span>AI</span>
            </button>
          )}

          {/* Contextual Actions Popover (keeps header clean & uncluttered) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowActionsMenu((v) => !v);
                setShowViewPopover(false);
              }}
              className={`${EMBOSSED_TAB_BASE} ${
                showActionsMenu ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              } px-3 py-1.5 text-xs inline-flex items-center gap-1 whitespace-nowrap`}
            >
              <span>Actions</span>
              <ChevronDown size={12} />
            </button>
            {showActionsMenu && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowActionsMenu(false)} />
                <div
                  className={`absolute right-0 top-10 z-40 w-64 rounded-2xl ${EMBOSSED_PANEL_CLASS} p-2 space-y-1.5`}
                >
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-2 pt-0.5">
                    Use &amp; Place
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowActionsMenu(false);
                      void handleSaveCharacter({ setAsHero: true });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Check size={13} className="text-[#2BB673]" />
                    <span>Save &amp; Set as Hero</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowActionsMenu(false);
                      void handleSaveCharacter({ placeNow: true });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <Plus size={13} className="text-[#2BB673]" />
                    <span>Save &amp; Drop in Level</span>
                  </button>
                  {editingAssetId && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setShowActionsMenu(false);
                        void handleSaveCharacter({ asCopy: true });
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                    >
                      <Save size={13} />
                      <span>Save as New Copy</span>
                    </button>
                  )}

                  <div className="pt-1.5 border-t border-[#365B43]/50 text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-2">
                    Studio Tools
                  </div>
                  {!isImportedGlbMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowActionsMenu(false);
                        setShowingSketchModal(true);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors"
                    >
                      <Pencil size={13} />
                      <span>3D Sculpt &amp; Stamp</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowActionsMenu(false);
                      void handleOpenAttributesModal();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <SlidersHorizontal size={13} />
                    <span>Attributes &amp; NPC Role</span>
                  </button>
                  {!isImportedGlbMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowActionsMenu(false);
                        randomizeCharacter();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:bg-[#F3C454] hover:text-[#171C18] border border-[#365B43] text-xs font-extrabold text-left inline-flex items-center gap-2 transition-colors"
                    >
                      <Dices size={13} />
                      <span>Mutate / Randomize</span>
                    </button>
                  )}

                  <div className="pt-1.5 border-t border-[#365B43]/50 space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5] px-2">
                      Backup &amp; Export
                    </div>
                    <div className={isImportedGlbMode ? 'grid grid-cols-1 gap-1' : 'grid grid-cols-3 gap-1'}>
                      {!isImportedGlbMode && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setShowActionsMenu(false);
                              fileInputRef.current?.click();
                            }}
                            className="h-8 px-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] hover:border-[#F3C454] text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                            title="Import .makerchar.json"
                          >
                            <Upload size={11} />
                            <span>Import</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowActionsMenu(false);
                              handleExportCharacterJson();
                            }}
                            className="h-8 px-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] hover:border-[#F3C454] text-[11px] font-extrabold inline-flex items-center justify-center gap-1"
                            title="Download editable .JSON"
                          >
                            <Download size={11} />
                            <span>.JSON</span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => {
                          setShowActionsMenu(false);
                          void handleExportCharacterGlb();
                        }}
                        className="h-8 px-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] hover:border-[#F3C454] text-[11px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                        title="Export rigged .GLB"
                      >
                        <Download size={11} />
                        <span>{isImportedGlbMode ? 'Download .GLB' : '.GLB'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Story Sync Controls when linked to Story or opened from Story */}
          {isAssetActiveInStory && (
            <div className="inline-flex items-center rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] overflow-hidden shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSyncToStoryAndMaybeReturn(Boolean(storyContext))}
                title={
                  storyContext
                    ? `Save & sync "${charName.trim() || 'Character'}" back to Story Mode and return`
                    : `Save & sync "${charName.trim() || 'Character'}" updates to Story Mode`
                }
                className={`px-3 py-1.5 text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50 ${
                  dirtySinceSync
                    ? 'bg-[#2BB673] hover:bg-[#249E62] text-[#052010]'
                    : 'bg-[#1D3527] hover:bg-[#264633] text-[#E6F4EA]'
                }`}
              >
                <RefreshCw size={13} className={saving ? 'animate-spin' : ''} />
                <span>{saving ? 'Syncing…' : storyContext ? 'Sync Back' : 'Sync to Story'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAutoSyncStory((v) => !v)}
                aria-pressed={autoSyncStory}
                title={
                  autoSyncStory
                    ? 'Auto-Sync ON: Character stays linked — saving or closing back to Story automatically updates Story Mode'
                    : 'Auto-Sync OFF: Click Sync when you are ready to push updates to Story Mode'
                }
                className={`px-2 py-1.5 text-[10px] font-black uppercase tracking-wide border-l-2 border-[#365B43] transition-colors whitespace-nowrap ${
                  autoSyncStory
                    ? 'bg-[#2BB673]/25 text-[#14653E] dark:text-[#4ADE80]'
                    : 'text-slate-600 dark:text-[#8BA896] hover:text-slate-900 dark:hover:text-[#EFE9DB]'
                }`}
              >
                Auto
              </button>
            </div>
          )}

          {/* Primary Save CTA */}
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveCharacter()}
            className={`${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN} px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50`}
          >
            <Save size={13} />
            <span>
              {saving
                ? 'Saving…'
                : editingAssetId
                  ? isImportedGlbMode
                    ? 'Save Changes'
                    : 'Save Rig'
                  : 'Save Character'}
            </span>
          </button>

          {!isAssetActiveInStory && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleAddToStory()}
              title="Save this character and jump straight into Story Mode"
              className={`${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW} px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50`}
            >
              <Clapperboard size={13} />
              <span>Add to Story</span>
            </button>
          )}

          {!embedded && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleRequestClose()}
              aria-label="Close Character Maker"
              className="h-8 w-8 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] flex items-center justify-center hover:bg-rose-500 hover:border-rose-600 hover:text-white transition-colors disabled:opacity-50"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </header>

      {/* MAIN FLOATING STUDIO BODY (2-column wide stage for Imported Rigs, 3-column for Parametric Characters) */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* LEFT DOCK: CHARACTER + BODY PARTS (hidden in Imported Rig mode to maximize 3D stage width) */}
        {!isImportedGlbMode && (
        <aside
          className={`w-full lg:w-[272px] xl:w-[288px] shrink-0 lg:my-3 lg:ml-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} p-3 lg:overflow-y-auto maker-scroll space-y-3.5`}
        >
          {/* FOLDER TAB 1: CHARACTER */}
          <div>
            <div className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
              Character
            </div>
            <div
              className="rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-2.5 space-y-2.5"
              data-species-ver={speciesDefaultsVersion}
            >
              {/* Name + Saved Library Toggle */}
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={charName}
                  onChange={(e) => {
                    setCharName(e.target.value);
                    setDirtySinceSync(true);
                  }}
                  placeholder="Character name…"
                  aria-label="Character name"
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:border-[#F3C454]"
                />
                <button
                  type="button"
                  onClick={() => setShowLoadMenu((v) => !v)}
                  className={`h-8 px-2 rounded-xl border-2 text-[11px] font-black inline-flex items-center gap-1 shrink-0 transition-colors ${
                    showLoadMenu
                      ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                  }`}
                  title="Saved characters library"
                >
                  <FolderOpen size={12} />
                  <span>{savedCharacters.length}</span>
                </button>
              </div>

              {/* Inline Contextual Saved Library Accordion (just like Motion Maker's Import / Library) */}
              {showLoadMenu && (
                <div className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#F3C454]/70 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                      Saved Characters
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        recordPreChangeSnapshot(captureHistoryEntry());
                        setEditingAssetId(null);
                        charNameRef.current = 'Custom Character';
                        setCharName('Custom Character');
                        paintStrokesRef.current = [];
                        setPaintStrokes([]);
                        sculptDataRef.current = null;
                        setSculptData(null);
                        setSculptLockedView(null);
                        setPaintRedoStack([]);
                        setDensityRedoStack([]);
                        const blankDoc = createDefaultCharacterDoc();
                        docRef.current = blankDoc;
                        setDoc(blankDoc);
                        setShowLoadMenu(false);
                        flashToast('Started fresh blank character');
                      }}
                      className="text-[10.5px] font-black text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                    >
                      + New Blank
                    </button>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto maker-scroll pr-0.5">
                    {savedCharacters.length === 0 ? (
                      <div className="text-[11px] text-[#3C5C47] dark:text-[#9CB8A5] py-1">
                        No saved characters yet.
                      </div>
                    ) : (
                      savedCharacters.map((a) => {
                        const isCurrent = editingAssetId === a.id;
                        return (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => loadExistingCharacter(a)}
                            className={`w-full flex items-center gap-2 p-1.5 rounded-xl text-left border transition-colors ${
                              isCurrent
                                ? 'bg-[#F3C454]/20 border-[#F3C454]'
                                : 'border-transparent hover:bg-[#D1E2CE] dark:hover:bg-[#0F1C14]'
                            }`}
                          >
                            <AssetThumbnail customAsset={a} size={28} rounded="rounded-lg" />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-extrabold truncate text-slate-900 dark:text-[#F7F3E9]">
                                {a.name}
                              </div>
                            </div>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded-md bg-[#F3C454] text-[#171C18] text-[9px] font-black shrink-0">
                                Active
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {isImportedGlbMode && editingAsset ? (
                <div className="space-y-2.5 pt-1">
                  <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] space-y-1">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#14653E] dark:text-[#4ADE80]">
                      Imported Rigged Model
                    </div>
                    <div className="text-[11px] font-bold text-slate-700 dark:text-[#CBE0D2] truncate">
                      {editingAsset.fileName}
                    </div>
                    <div className="text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB8A5]">
                      {editingAsset.boneNames?.length ?? 0} bones · {editingAsset.animationClips.length} clips
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      recordPreChangeSnapshot(captureHistoryEntry());
                      setEditingAssetId(null);
                      const freshDoc = createCharacterPresetDoc('stylizedHumanoid');
                      docRef.current = freshDoc;
                      setDoc(freshDoc);
                      charNameRef.current = 'New Character';
                      setCharName('New Character');
                      paintStrokesRef.current = [];
                      setPaintStrokes([]);
                      sculptDataRef.current = null;
                      setSculptData(null);
                      setSculptLockedView(null);
                      setInspectorTab('body');
                      flashToast('Started a fresh sculptable Character Maker rig');
                    }}
                    className="w-full py-1.5 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] hover:border-[#F3C454] text-[11px] font-extrabold text-slate-800 dark:text-[#EFE9DB] text-center transition-colors"
                  >
                    + New Sculptable Character
                  </button>
                </div>
              ) : (
                <>
                  {/* Humanoid Body Style Switcher: Stylized (New Blueprint) vs Realistic (Classic) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                        Body Style
                      </span>
                      <span className="text-[9px] font-bold text-[#3C5C47] dark:text-[#8FB29C]">
                        {(doc.humanoidStyle ?? (doc.presetId === 'stylizedHumanoid' ? 'stylized' : 'realistic')) === 'stylized'
                          ? 'Gentle Drape'
                          : 'Classic'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'stylized', label: 'Stylized', isCustom: hasCustomStylizedDefault },
                          { id: 'realistic', label: 'Realistic', isCustom: hasCustomRealisticDefault },
                        ] as const
                      ).map((st) => {
                        const activeStyle =
                          doc.humanoidStyle ??
                          (doc.presetId === 'stylizedHumanoid' ? 'stylized' : 'realistic');
                        const isSelected = activeStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              updateDoc((d) => applyHumanoidStyleToDoc(d, st.id), true);
                              setToast(
                                st.id === 'stylized'
                                  ? st.isCustom
                                    ? 'Switched to your saved Stylized Default silhouette'
                                    : 'Switched to Stylized silhouette'
                                  : st.isCustom
                                    ? 'Switched to your saved Realistic Default silhouette'
                                    : 'Switched to Realistic silhouette'
                              );
                            }}
                            className={`py-1.5 px-2 rounded-xl text-[11px] font-black border-2 transition-colors inline-flex items-center justify-center gap-1 ${
                              isSelected
                                ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B] shadow-sm'
                                : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-800 dark:text-[#CBE0D2] border-[#365B43] hover:border-[#F3C454]'
                            }`}
                          >
                            <span>{st.label}</span>
                            {st.isCustom && (
                              <span
                                title="Custom default saved (AI draws on this)"
                                className="text-[10px] leading-none"
                              >
                                ★
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="flex items-center gap-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => handleSaveAsHumanoidStyleDefault('stylized')}
                          title="Save current character as Stylized Default (used by Stylized presets & internal AI)"
                          className="flex-1 min-w-0 py-1 px-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] truncate text-center transition-colors"
                        >
                          {hasCustomStylizedDefault ? '★ Update Stylized' : 'Save Stylized Def'}
                        </button>
                        {hasCustomStylizedDefault && (
                          <button
                            type="button"
                            onClick={() => handleResetHumanoidStyleDefault('stylized')}
                            title="Reset Stylized Default back to factory"
                            aria-label="Reset Stylized Default to Factory"
                            className="h-6 w-6 shrink-0 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[#3C5C47] dark:text-[#9CB8A5] hover:text-rose-500 flex items-center justify-center transition-colors"
                          >
                            <RotateCcw size={10} />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1 min-w-0">
                        <button
                          type="button"
                          onClick={() => handleSaveAsHumanoidStyleDefault('realistic')}
                          title="Save current character as Realistic Default (used by Realistic presets & internal AI)"
                          className="flex-1 min-w-0 py-1 px-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] hover:border-[#F3C454] text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] truncate text-center transition-colors"
                        >
                          {hasCustomRealisticDefault ? '★ Update Realistic' : 'Save Realistic Def'}
                        </button>
                        {hasCustomRealisticDefault && (
                          <button
                            type="button"
                            onClick={() => handleResetHumanoidStyleDefault('realistic')}
                            title="Reset Realistic Default back to factory"
                            aria-label="Reset Realistic Default to Factory"
                            className="h-6 w-6 shrink-0 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[#3C5C47] dark:text-[#9CB8A5] hover:text-rose-500 flex items-center justify-center transition-colors"
                          >
                            <RotateCcw size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Unified Species Preset Selector (Humans / Animals / Creatures) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB8A5]">
                        Species Preset
                      </span>
                      {hasCustomSpeciesDefault && (
                        <span className="text-[10px] font-extrabold text-[#F3C454]">
                          ★ Custom Saved
                        </span>
                      )}
                    </div>
                    <select
                      aria-label="Species preset"
                      value={doc.presetId}
                      onChange={(e) => {
                        if (e.target.value) {
                          applyPreset(e.target.value as CharacterPresetId);
                        }
                      }}
                      className="w-full h-9 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#F7F3E9] focus:outline-none focus:border-[#F3C454] dark:[color-scheme:dark]"
                    >
                      {(
                        [
                          { category: 'humans', label: 'Humans' },
                          { category: 'animals', label: 'Animals' },
                          { category: 'creatures', label: 'Creatures' },
                        ] as const
                      ).map(({ category, label }) => (
                        <optgroup key={category} label={label}>
                          {CHARACTER_PRESETS.filter((p) => p.category === category).map((p) => (
                            <option key={p.id} value={p.id}>
                              {hasSavedCharacterSpeciesDefault(p.id) ? '★ ' : ''}
                              {p.name} — {p.subtitle}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>

                    {/* Overwrite Preset Actions */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleSaveAsSpeciesDefault}
                        title={`Overwrite and save as default for "${activeSpeciesInfo.name}"`}
                        className="flex-1 py-1 px-2 rounded-xl bg-[#F3C454] border border-[#2F503B] text-[#171C18] text-[10px] font-extrabold hover:bg-[#F7D174] transition-colors shadow-sm truncate"
                      >
                        ★ Overwrite &quot;{activeSpeciesInfo.name}&quot;
                      </button>
                      {hasCustomSpeciesDefault && (
                        <button
                          type="button"
                          onClick={handleResetSpeciesDefault}
                          title={`Reset "${activeSpeciesInfo.name}" back to factory preset`}
                          className="py-1 px-2 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-rose-600 dark:text-rose-400 text-[10px] font-extrabold hover:bg-rose-500/10 transition-colors shrink-0"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 pt-0.5">
                      <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB8A5] shrink-0">
                        Overwrite any:
                      </span>
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            handleOverwritePreset(e.target.value as CharacterPresetId);
                            e.target.value = '';
                          }
                        }}
                        className="flex-1 h-6 px-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[10px] font-bold text-slate-800 dark:text-[#CBE0D2]"
                      >
                        <option value="" disabled>Choose preset to overwrite...</option>
                        {CHARACTER_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* FOLDER TAB 2: BODY PARTS (hidden for imported GLB models, which use 3D Paint / Vertex Sculptor) */}
          {!isImportedGlbMode && (
            <div>
              <div className="inline-block px-3 py-1 rounded-t-xl bg-[#F3C454] text-[#171C18] text-xs font-black uppercase tracking-wider border-2 border-b-0 border-[#2F503B]">
                Body Parts
              </div>
              <div className="rounded-b-2xl rounded-tr-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] p-2.5">
                <HumanoidSilhouettePicker
                  activePart={activePart}
                  activeExtremity={inspectorTab === 'limbs' ? selectedExtremity : null}
                  onSelectPart={(key) => {
                    setSelectedExtremity(null);
                    selectBodyPart(key, true);
                    setInspectorTab('body');
                  }}
                  onSelectExtremity={(extKind) => {
                    setSelectedExtremity(extKind);
                    setInspectorTab('limbs');
                  }}
                />
              </div>
            </div>
          )}
        </aside>
        )}

        {/* CENTER FULL-BLEED 3D STAGE (MOTION MAKER FRAMED VIEWPORT & FLOATING PILLS) */}
        <main className="flex-1 min-w-0 h-[360px] sm:h-[440px] lg:h-auto lg:min-h-0 lg:my-3 lg:mx-3 rounded-2xl overflow-hidden border-[3px] border-[#E0A82C] dark:border-[#F3C454] shadow-[0_5px_0_rgba(10,20,14,0.45)] relative flex flex-col bg-[#0E1A14]">
          <div ref={viewportRef} className="w-full h-full flex-1" />
          <canvas
            ref={sculptOverlayCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          />

          {/* TOP-LEFT FLOATING PILL: COMPACT POSE DROPDOWN IN SCULPT MODE, EXPANDED BAR OTHERWISE */}
          {inspectorTab === 'meshSculpt' ? (
            <div className="absolute top-3 left-3 z-20 flex flex-col items-start gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPosePopover((v) => !v);
                  setShowViewPopover(false);
                  setShowActionsMenu(false);
                }}
                aria-expanded={showPosePopover}
                title="Switch preview pose or test blink"
                className={`flex items-center gap-1.5 p-1 pr-2.5 rounded-2xl bg-[#15251B]/95 border-2 shadow-lg transition-colors whitespace-nowrap ${
                  showPosePopover
                    ? 'border-[#F3C454]'
                    : 'border-[#365B43] hover:border-[#F3C454]/80'
                }`}
              >
                <span className="px-2 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[10.5px] font-black uppercase tracking-wider">
                  Pose
                </span>
                <span className="text-[11px] font-extrabold text-[#EFE9DB]">
                  {ANIM_OPTIONS.find((opt) => opt.id === animMode)?.label ?? 'Idle'}
                </span>
                <ChevronDown
                  size={12}
                  className={`text-[#9CB8A5] transition-transform ${showPosePopover ? 'rotate-180 text-[#F3C454]' : ''}`}
                />
              </button>

              {showPosePopover && (
                <div className="w-48 p-2 rounded-2xl bg-[#15251B]/98 border-2 border-[#F3C454] shadow-2xl space-y-1.5">
                  <div className="grid grid-cols-2 gap-1">
                    {ANIM_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAnimMode(opt.id);
                          setShowPosePopover(false);
                        }}
                        className={`px-2 py-1.5 rounded-xl text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                          animMode === opt.id
                            ? 'bg-[#2BB673] text-[#052010]'
                            : 'bg-[#0F1C14] text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="pt-1 border-t border-[#365B43]/70">
                    <button
                      type="button"
                      onClick={() => {
                        triggerManualBlink();
                        setShowPosePopover(false);
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#0F1C14] hover:bg-[#243C2E] text-[11px] font-extrabold text-[#F3C454] inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Eye size={11} />
                      <span>Test Blink</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg max-w-[calc(100%-1.5rem)]">
              <span className="px-2.5 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider">
                Pose
              </span>
              {ANIM_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAnimMode(opt.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                    animMode === opt.id
                      ? 'bg-[#2BB673] text-white'
                      : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={triggerManualBlink}
                title="Test eyelid blink"
                className="px-2 py-1 rounded-lg text-[11px] font-extrabold text-[#F3C454] hover:bg-[#243C2E] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Eye size={11} />
                <span>Blink</span>
              </button>
            </div>
          )}

          {/* TOP-RIGHT FLOATING PILL: CAMERA ANGLES + CONTEXTUAL VIEW POPOVER */}
          <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2">
            <div className="flex items-center gap-1 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg">
              {(
                [
                  { id: 'fullBody', label: 'Full' },
                  { id: 'face', label: 'Face' },
                  { id: 'side', label: 'Side' },
                  { id: 'back', label: 'Back' },
                ] as const
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => {
                    setSculptLockedView(null);
                    setCameraPreset(cam.id);
                    setCameraNonce((n) => n + 1);
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap transition-colors ${
                    cameraPreset === cam.id
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}

              <div className="w-px h-4 bg-[#365B43] mx-0.5" />

              <button
                type="button"
                onClick={() => {
                  setShowViewPopover((v) => !v);
                  setShowPosePopover(false);
                  setShowActionsMenu(false);
                }}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap ${
                  showViewPopover || showSkeleton
                    ? 'bg-[#F3C454] text-[#171C18]'
                    : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                }`}
              >
                <Eye size={12} />
                <span>View</span>
                <ChevronDown size={11} />
              </button>
            </div>

            {inspectorTab === 'meshSculpt' && !showViewPopover && (
              <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg">
                <button
                  type="button"
                  onClick={() => setSculptClayPreview(false)}
                  aria-pressed={!sculptClayPreview}
                  title="Show painted textures & materials (C)"
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                    !sculptClayPreview
                      ? 'bg-[#2BB673] text-[#052010]'
                      : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  Textured
                </button>
                <button
                  type="button"
                  onClick={() => setSculptClayPreview(true)}
                  aria-pressed={sculptClayPreview}
                  title="Preview smooth matte studio clay to inspect contours (C)"
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    sculptClayPreview
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                  }`}
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D9CFC1] border border-[#171C18]/45 shrink-0" />
                  <span>Clay</span>
                </button>
                <div className="w-px h-4 bg-[#365B43] mx-0.5" />
                {(
                  [
                    { id: 'shaded', label: 'Shaded' },
                    { id: 'shadedWire', label: '+Wire' },
                    { id: 'wireframe', label: 'Wire' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSculptShadingMode(opt.id)}
                    title={`Switch mesh shading to ${opt.label} (W)`}
                    className={`px-2 py-1 rounded-xl text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                      sculptShadingMode === opt.id
                        ? 'bg-[#F3C454] text-[#171C18]'
                        : 'text-[#DCE8DC] hover:text-white hover:bg-[#243C2E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {showViewPopover && (
              <div className="w-56 p-2.5 rounded-2xl bg-[#15251B]/98 border-2 border-[#F3C454] shadow-2xl space-y-1.5 text-white">
                <div className="text-[10px] font-black uppercase tracking-wider text-[#F3C454] px-1">
                  3D Viewport Helpers
                </div>
                {!isImportedGlbMode && (
                  <button
                    type="button"
                    onClick={() => setShowPartHighlights((v) => !v)}
                    className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-between ${
                      showPartHighlights ? 'bg-[#F3C454] text-[#171C18]' : 'bg-[#0F1C14] text-[#DCE8DC]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Layers size={12} />
                      <span>Segment Guides</span>
                    </span>
                    <span>{showPartHighlights ? 'ON' : 'OFF'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSkeleton((s) => !s)}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-between ${
                    showSkeleton ? 'bg-[#2BB673] text-white' : 'bg-[#0F1C14] text-[#DCE8DC]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Bone size={12} />
                    <span>Rig Bones</span>
                  </span>
                  <span>{showSkeleton ? 'ON' : 'OFF'}</span>
                </button>
                {!isImportedGlbMode && (
                  <button
                    type="button"
                    onClick={() => setCrispResMode((v) => !v)}
                    className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center justify-between ${
                      crispResMode ? 'bg-[#2BB673] text-white' : 'bg-[#0F1C14] text-[#DCE8DC]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles size={12} />
                      <span>Hi-Res Clay</span>
                    </span>
                    <span>{crispResMode ? 'ON' : 'DRAFT'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* BOTTOM FLOATING CONTEXTUAL PART, HIGHLIGHT TICK & TEXTURE PILL */}
          <div className="absolute bottom-3 left-3 right-3 z-20 pointer-events-none flex items-center justify-between gap-2">
            <div className="pointer-events-auto inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#15251B]/95 border-2 border-[#365B43] shadow-lg">
              <span className="px-2.5 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider max-w-[160px] truncate">
                {isImportedGlbMode ? charName || 'Imported Rig' : activePartLabel}
              </span>
              {!isImportedGlbMode ? (
                <button
                  type="button"
                  onClick={() => setShowPartHighlights((v) => !v)}
                  title="Show or hide yellow body part highlight"
                  className={`px-2 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors border ${
                    showPartHighlights
                      ? 'bg-[#F3C454]/15 border-[#F3C454]/80 text-[#F3C454]'
                      : 'bg-[#0F1C14]/80 border-[#365B43] text-[#9CB8A5] hover:text-white'
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center border transition-colors ${
                      showPartHighlights
                        ? 'bg-[#F3C454] border-[#F3C454] text-[#171C18]'
                        : 'border-[#568166] bg-transparent'
                    }`}
                  >
                    {showPartHighlights && <Check size={10} strokeWidth={3.5} />}
                  </span>
                  <span>Highlight</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSkeleton((s) => !s)}
                  className={`px-2 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors border ${
                    showSkeleton
                      ? 'bg-[#2BB673]/25 border-[#2BB673] text-[#4ADE80]'
                      : 'bg-[#0F1C14]/80 border-[#365B43] text-[#9CB8A5] hover:text-white'
                  }`}
                >
                  <Bone size={11} />
                  <span>Bones</span>
                </button>
              )}
              <button
                type="button"
                onClick={openTextureStudioForActivePart}
                className="px-2.5 py-1 rounded-xl text-[11px] font-extrabold text-[#DCE8DC] hover:text-white hover:bg-[#243C2E] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <span
                  className="w-3 h-3 rounded-sm border border-white/50 shrink-0"
                  style={{ backgroundColor: textureSettings.color }}
                />
                <span>
                  {textureSettings.customBumpDataUrl
                    ? 'Surface: Custom Bump'
                    : textureSettings.bumpPreset === 'smooth'
                      ? 'Texture & Surface'
                      : `Surface: ${textureSettings.bumpPreset}`}
                </span>
              </button>
            </div>
            <div className="hidden md:flex items-center gap-1.5 pointer-events-auto">
              {sculptLockedView && (
                <button
                  type="button"
                  onClick={() => setSculptLockedView(null)}
                  className="px-2.5 py-1 rounded-xl bg-[#2BB673] text-[#052010] text-[10.5px] font-black uppercase tracking-wide whitespace-nowrap"
                >
                  {sculptLockedView} Locked · Unlock
                </button>
              )}
              <div className="px-2.5 py-1 rounded-xl bg-[#15251B]/85 border border-[#365B43]/70 text-[10.5px] font-bold text-[#9CB8A5] whitespace-nowrap">
                Drag background to orbit · Right-drag or Shift+Drag to pan · Scroll to zoom
              </div>
            </div>
          </div>

          {inspectorTab === 'coat' && isFurCoatMode && densityPaintActive && (
            <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3.5 py-1.5 rounded-xl bg-[#15251B]/95 border-2 border-[#2BB673] text-emerald-100 text-[11px] font-bold shadow-lg flex items-center gap-2 whitespace-nowrap">
              <Paintbrush size={12} className="text-[#2BB673]" />
              <span>
                {spaceOrbiting
                  ? 'Orbiting camera (release Space to brush)'
                  : densityBrush.mode === 'add'
                    ? 'Groom Brush (+ Add Fur) · Hold Space to orbit · [ / ] size'
                    : densityBrush.mode === 'remove'
                      ? 'Groom Brush (- Thin) · Hold Space to orbit · [ / ] size'
                      : densityBrush.mode === 'comb'
                        ? 'Groom Brush (Comb Flow) · Drag along direction · Hold Space to orbit'
                        : densityBrush.mode === 'lengthen'
                          ? 'Groom Brush (+ Puff Long) · Hold Space to orbit · [ / ] size'
                          : densityBrush.mode === 'trim'
                            ? 'Groom Brush (- Trim Short) · Hold Space to orbit · [ / ] size'
                            : 'Groom Brush (Fur & Hair Markings) · Hold Space to orbit · [ / ] size'}
              </span>
            </div>
          )}

          {faceSculptPinsActive &&
            !isDensityBrushActive &&
            inspectorTab !== 'paint' &&
            inspectorTab !== 'meshSculpt' && (() => {
            const activeLegendDef =
              (hoveredLegendGroup && FACE_SCULPT_GROUPS.find((g) => g.id === hoveredLegendGroup)) ||
              (faceSculptGroupFilter && FACE_SCULPT_GROUPS.find((g) => g.id === faceSculptGroupFilter)) ||
              null;
            const visibleLegendGroups = FACE_SCULPT_GROUPS.filter(
              (g) => !(g.id === 'ears' && doc.earStyle === 'none')
            );
            return (
              <>
                <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3.5 py-1.5 rounded-xl bg-[#15251B]/95 border-2 border-[#F3C454] text-[#EFE9DB] text-[11px] font-bold shadow-lg flex items-center gap-2 whitespace-nowrap">
                  <span>
                    {faceSculptFeedback
                      ? `${faceSculptFeedback.label} · ${faceSculptFeedback.hint}`
                      : activeLegendDef
                        ? `${activeLegendDef.label} · ${activeLegendDef.hint}`
                        : '3D Face Sculpt Pins · Drag a pin or click a part on the left'}
                  </span>
                </div>

                <div
                  className="absolute top-[68px] left-3 z-20 pointer-events-auto w-[158px] p-2 rounded-xl bg-[#15251B]/92 backdrop-blur-sm border-2 border-[#365B43] shadow-lg space-y-1"
                  aria-label="Face sculpt pin legend"
                >
                  <div className="flex items-center justify-between gap-1 pb-1 border-b border-[#365B43]/70">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#9CB8A5] truncate">
                      Face Pins
                    </span>
                    <button
                      type="button"
                      onClick={() => setFaceSculptGroupFilter(null)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-black transition-colors whitespace-nowrap ${
                        faceSculptGroupFilter === null
                          ? 'bg-[#F3C454] text-[#171C18]'
                          : 'bg-[#0F1C14] text-[#9CB8A5] hover:text-white border border-[#365B43]'
                      }`}
                    >
                      All
                    </button>
                  </div>

                  <div className="space-y-0.5">
                    {visibleLegendGroups.map((group) => {
                      const isSolo = faceSculptGroupFilter === group.id;
                      const isDimmed = faceSculptGroupFilter !== null && !isSolo;
                      const isHighlighted = faceSculptFeedback?.groupId === group.id;
                      return (
                        <button
                          key={group.id}
                          type="button"
                          onClick={() =>
                            setFaceSculptGroupFilter((prev) => (prev === group.id ? null : group.id))
                          }
                          onMouseEnter={() => setHoveredLegendGroup(group.id)}
                          onMouseLeave={() =>
                            setHoveredLegendGroup((prev) => (prev === group.id ? null : prev))
                          }
                          title={isSolo ? `Show all pins` : `Solo ${group.label} pin`}
                          className={`w-full px-2 py-1 rounded-lg text-[11px] font-bold flex items-center justify-between gap-1.5 transition-colors text-left ${
                            isSolo
                              ? 'bg-[#244230] text-[#F3C454] border border-[#F3C454]/80'
                              : isHighlighted
                                ? 'bg-[#1D3526] text-white border border-[#568166]'
                                : isDimmed
                                  ? 'text-[#7B9885] hover:bg-[#1B2F23] hover:text-[#DCE8DC] border border-transparent'
                                  : 'text-[#DCE8DC] hover:bg-[#1B2F23] hover:text-white border border-transparent'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/80 shadow-sm"
                              style={{ backgroundColor: group.color }}
                            />
                            <span className="truncate">{group.label}</span>
                          </span>
                          {isSolo && (
                            <span className="text-[9px] font-black uppercase tracking-wider text-[#F3C454] shrink-0">
                              Solo
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            );
          })()}

          {toast && (
            <div className="xl:hidden absolute top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-2xl bg-[#F3C454] border-2 border-[#2F503B] text-[#171C18] text-xs font-black shadow-xl whitespace-nowrap">
              {toast}
            </div>
          )}
        </main>

        {/* RIGHT CONTEXTUAL INSPECTOR (MOTION MAKER FOLDER-TAB STYLE) */}
        <aside
          className={`w-full lg:w-[348px] xl:w-[376px] shrink-0 lg:my-3 lg:mr-3 rounded-2xl ${EMBOSSED_PANEL_CLASS} flex flex-col min-h-0 overflow-hidden`}
        >
          <div className="shrink-0 px-3 pt-3 pb-2 space-y-2 border-b-2 border-[#365B43]/60">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block px-3 py-1 rounded-xl bg-[#F3C454] text-[#171C18] text-[11px] font-black uppercase tracking-wider border-2 border-[#2F503B] truncate">
                {inspectorTabHeading}
              </span>
            </div>

            {/* Top-Right Inspector Area Tabs */}
            {isImportedGlbMode ? (
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
                {(
                  [
                    { id: 'meshSculpt', label: '3D Sculpt' },
                    { id: 'paint', label: '3D Paint' },
                    { id: 'body', label: 'Rig Tools' },
                  ] as const
                ).map((sub) => {
                  const active =
                    sub.id === 'body'
                      ? inspectorTab !== 'paint' && inspectorTab !== 'meshSculpt'
                      : inspectorTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setInspectorTab(sub.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                          : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
                      }`}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'body', label: 'Segments' },
                      { id: 'limbs', label: 'Hands/Feet' },
                      { id: 'extras', label: 'Ears/Tail' },
                      { id: 'meshSculpt', label: '3D Sculpt' },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setInspectorTab(sub.id)}
                      className={`py-1.5 px-1.5 rounded-lg text-[10.5px] font-black transition-colors whitespace-nowrap ${
                        inspectorTab === sub.id
                          ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                          : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'eyes', label: 'Face' },
                      { id: 'coat', label: 'Hair & Coat' },
                      { id: 'paint', label: 'Paint' },
                    ] as const
                  ).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setInspectorTab(sub.id)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap ${
                        inspectorTab === sub.id
                          ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-sm'
                          : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3.5 maker-scroll">
            {inspectorTab === 'meshSculpt' ? (
              <CharacterSculptInspector
                interactionTool={sculptInteractionTool}
                onChangeInteractionTool={setSculptInteractionTool}
                workMode={sculptWorkMode}
                onChangeWorkMode={setSculptWorkMode}
                activeTool={sculptActiveTool}
                onChangeTool={setSculptActiveTool}
                brushSize={sculptBrushSize}
                onChangeBrushSize={setSculptBrushSize}
                brushStrength={sculptBrushStrength}
                onChangeBrushStrength={setSculptBrushStrength}
                mirrorX={sculptMirrorX}
                onToggleMirrorX={() => setSculptMirrorX((v) => !v)}
                invertBrush={sculptInvertBrush}
                onToggleInvertBrush={() => setSculptInvertBrush((v) => !v)}
                showVertices={sculptShowVertices}
                onToggleShowVertices={() => setSculptShowVertices((v) => !v)}
                shadingMode={sculptShadingMode}
                onChangeShadingMode={setSculptShadingMode}
                clayPreview={sculptClayPreview}
                onToggleClayPreview={() => setSculptClayPreview((v) => !v)}
                selectionCount={sculptSelectionCount}
                softFalloff={sculptSoftFalloff}
                onChangeSoftFalloff={(val) => {
                  setSculptSoftFalloff(val);
                  const count = studioRef.current?.sculptSession.setSoftFalloff(val);
                  if (typeof count === 'number') setSculptSelectionCount(count);
                }}
                onMirrorSelection={() => {
                  const count = studioRef.current?.sculptSession.mirrorSelection(sculptSoftFalloff) ?? 0;
                  setSculptSelectionCount(count);
                  flashToast(`Mirrored selection (${count.toLocaleString()} vertices)`);
                }}
                onInvertSelection={() => {
                  const count = studioRef.current?.sculptSession.invertSelection(sculptSoftFalloff) ?? 0;
                  setSculptSelectionCount(count);
                  flashToast(`Inverted selection (${count.toLocaleString()} vertices)`);
                }}
                onClearSelection={() => {
                  studioRef.current?.sculptSession.clearSelection();
                  setSculptSelectionCount(0);
                }}
                partList={sculptPartList}
                detailPartKey={sculptDetailPartKey}
                onChangeDetailPartKey={setSculptDetailPartKey}
                detailActive={sculptDetailActive}
                detailTriCount={sculptDetailTriCount}
                subdivLevel={sculptSubdivLevel}
                hasBakedMap={Boolean(
                  sculptData?.normalMaps && Object.keys(sculptData.normalMaps).length > 0
                )}
                onStartDetailSubdiv={(level) => {
                  const res = studioRef.current?.sculptSession.startDetailSubdiv(
                    sculptDetailPartKey,
                    level
                  );
                  if (res?.ok) {
                    setSculptSubdivLevel(level);
                    setSculptDetailTriCount(res.triCount);
                    setSculptDetailActive(true);
                    setSculptSelectionCount(0);
                    flashToast(
                      `Subdivided "${res.partLabel}" ${level}× (${res.triCount.toLocaleString()} tris)`
                    );
                  } else {
                    flashToast('No mesh part available to subdivide');
                  }
                }}
                onDiscardDetail={() => {
                  studioRef.current?.sculptSession.discardDetailSession(true);
                  setSculptDetailActive(false);
                  flashToast('Discarded Fine Detail copy');
                }}
                onBakeDetailNormal={() => {
                  const st = studioRef.current;
                  if (!st) return;
                  const nextData = st.sculptSession.bakeDetailNormal(
                    sculptDataRef.current,
                    st.renderer
                  );
                  if (nextData) {
                    setSculptDetailActive(false);
                    applySculptDataChange(() => nextData, true, false);
                    flashToast('Baked Fine Detail normal map onto rigged mesh');
                  }
                }}
                layerVisible={sculptData?.layerVisible ?? true}
                onToggleLayerVisible={() => {
                  applySculptDataChange((prev) => {
                    const base = cloneSculptAssetData(prev) ?? createEmptySculptAssetData('character');
                    base.layerVisible = !base.layerVisible;
                    base.updatedAt = new Date().toISOString();
                    return base;
                  }, true);
                }}
                layerStrength={sculptData?.layerStrength ?? 1}
                onChangeLayerStrength={(val) => {
                  applySculptDataChange(
                    (prev) => {
                      const base = cloneSculptAssetData(prev) ?? createEmptySculptAssetData('character');
                      base.layerStrength = val;
                      base.updatedAt = new Date().toISOString();
                      return base;
                    },
                    { coalesceKey: 'sculptLayerStrength', coalesceWindowMs: 400 }
                  );
                }}
                lockedView={sculptLockedView}
                onSelectLockedView={handleSelectSculptLockedView}
                hasSculptEdits={hasSculptEdits(sculptData)}
                onResetSculpt={() => {
                  studioRef.current?.sculptSession.discardDetailSession(true);
                  setSculptDetailActive(false);
                  studioRef.current?.sculptSession.clearSelection();
                  setSculptSelectionCount(0);
                  applySculptDataChange(() => null, true);
                  flashToast('Reset sculpt layer (Ctrl+Z to undo)');
                }}
              />
            ) : isImportedGlbMode && editingAsset && inspectorTab !== 'paint' ? (
              <div className="space-y-3">
                <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                  <div className="text-xs font-black text-slate-900 dark:text-[#F7F3E9]">
                    Editing &ldquo;{editingAsset.name}&rdquo;
                  </div>
                  <p className="text-[11px] leading-relaxed font-semibold text-[#3C5C47] dark:text-[#9CB8A5]">
                    This character uses a custom 3D mesh and skeleton. Sculpt proportions and fine detail right here in 3D Sculpt, brush markings in 3D Paint, or tune face bones and animations in Rig Studio.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setInspectorTab('meshSculpt')}
                  className="w-full p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:border-[#F3C454] border-2 border-[#365B43] text-left space-y-1 transition-colors"
                >
                  <div className="text-xs font-black text-slate-900 dark:text-[#F7F3E9] flex items-center gap-1.5">
                    <Pencil size={13} className="text-[#F3C454]" />
                    <span>Open 3D Mesh Sculpt</span>
                  </div>
                  <div className="text-[10.5px] font-semibold text-[#3C5C47] dark:text-[#9CB8A5]">
                    Grab, inflate, smooth, marquee-select vertices, and bake fine detail right here.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setInspectorTab('paint')}
                  className="w-full p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:border-[#F3C454] border-2 border-[#365B43] text-left space-y-1 transition-colors"
                >
                  <div className="text-xs font-black text-slate-900 dark:text-[#F7F3E9] flex items-center gap-1.5">
                    <Paintbrush size={13} className="text-[#2BB673]" />
                    <span>Open 3D Surface Paint</span>
                  </div>
                  <div className="text-[10.5px] font-semibold text-[#3C5C47] dark:text-[#9CB8A5]">
                    Brush colors, mottling, and weathering directly onto this character.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (dirtySinceSync) {
                      await handleSaveCharacter({ syncStory: isAssetActiveInStory });
                    }
                    onClose();
                    store.openMotionStudio(editingAsset.id, 'rig');
                  }}
                  className="w-full p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] hover:border-[#F3C454] border-2 border-[#365B43] text-left space-y-1 transition-colors"
                >
                  <div className="text-xs font-black text-slate-900 dark:text-[#F7F3E9] flex items-center gap-1.5">
                    <Bone size={13} className="text-[#F3C454]" />
                    <span>Face, Eyes &amp; Rig Studio</span>
                  </div>
                  <div className="text-[10.5px] font-semibold text-[#3C5C47] dark:text-[#9CB8A5]">
                    Tune procedural eyes, mouth, teeth, jaw alignment, and animations.
                  </div>
                </button>
              </div>
            ) : (
              <>
                {inspectorTab === 'body' && (
                  <BodyTab
                    doc={doc}
                    ext={ext}
                    activePart={activePart}
                    activeProfile={activeProfile}
                    selectBodyPart={selectBodyPart}
                    updateDoc={updateDoc}
                    applyMuzzleUpdate={applyMuzzleUpdate}
                    renderSliderRow={renderSliderRow}
                    renderColorRow={renderColorRow}
                    renderBrowRidgeToolSection={renderBrowRidgeToolSection}
                    onReconformWardrobe={handleReconformWardrobe}
                  />
                )}
                {inspectorTab === 'limbs' && (
                  <LimbsTab
                    doc={doc}
                    ext={ext}
                    updateDoc={updateDoc}
                    renderSliderRow={renderSliderRow}
                    renderColorRow={renderColorRow}
                    previewHeldObject={previewHeldObject}
                    onTogglePreviewHeldObject={() => setPreviewHeldObject((v) => !v)}
                  />
                )}
                {inspectorTab === 'extras' && (
                  <ExtrasTab
                    doc={doc}
                    ext={ext}
                    updateDoc={updateDoc}
                    setInspectorTab={setInspectorTab}
                    renderSliderRow={renderSliderRow}
                    renderColorRow={renderColorRow}
                  />
                )}
                {inspectorTab === 'coat' && (
                  <CoatTab
                    doc={doc}
                    ext={ext}
                    updateDoc={updateDoc}
                    applyMuzzleUpdate={applyMuzzleUpdate}
                    renderSliderRow={renderSliderRow}
                    renderColorRow={renderColorRow}
                    flashToast={flashToast}
                    customHairPresets={customHairPresets}
                    customHairName={customHairName}
                    setCustomHairName={setCustomHairName}
                    saveHairOpen={saveHairOpen}
                    setSaveHairOpen={setSaveHairOpen}
                    hairEditSide={hairEditSide}
                    setHairEditSide={setHairEditSide}
                    facialHairSubTab={facialHairSubTab}
                    setFacialHairSubTab={setFacialHairSubTab}
                    mustacheEditSide={mustacheEditSide}
                    setMustacheEditSide={setMustacheEditSide}
                    densityPaintActive={densityPaintActive}
                    setDensityPaintActive={setDensityPaintActive}
                    densityPaintTool={densityPaintTool}
                    setDensityPaintTool={setDensityPaintTool}
                    densityHeatmapVisible={densityHeatmapVisible}
                    setDensityHeatmapVisible={setDensityHeatmapVisible}
                    densityBrush={densityBrush}
                    setDensityBrush={setDensityBrush}
                    densityRedoStack={densityRedoStack}
                    setDensityRedoStack={setDensityRedoStack}
                  />
                )}
                {inspectorTab === 'eyes' && (
                  <EyesFaceTab
                    doc={doc}
                    ext={ext}
                    updateDoc={updateDoc}
                    renderSliderRow={renderSliderRow}
                    renderColorRow={renderColorRow}
                    renderBrowRidgeToolSection={renderBrowRidgeToolSection}
                    eyeEditSide={eyeEditSide}
                    setEyeEditSide={setEyeEditSide}
                    eyebrowEditSide={eyebrowEditSide}
                    setEyebrowEditSide={setEyebrowEditSide}
                    mouthEditSide={mouthEditSide}
                    setMouthEditSide={setMouthEditSide}
                    triggerManualBlink={triggerManualBlink}
                    faceSculptPinsActive={faceSculptPinsActive}
                    setFaceSculptPinsActive={setFaceSculptPinsActive}
                  />
                )}
              </>
            )}
            {inspectorTab === 'paint' && (
              <VertexPaintInspector
                brush={paintBrush}
                onChangeBrush={setPaintBrush}
                interactionTool={paintTool}
                onChangeInteractionTool={setPaintTool}
                strokeCount={paintStrokes.length}
                canRedo={paintRedoStack.length > 0}
                accentColor="#2BB673"
                onUndoStroke={() => {
                  const prev = paintStrokesRef.current;
                  if (prev.length === 0) return;
                  const popped = prev[prev.length - 1];
                  setPaintRedoStack((r) => [...r, popped]);
                  applyPaintStrokesChange((cur) => cur.slice(0, -1), true);
                }}
                onRedoStroke={() => {
                  if (paintRedoStack.length === 0) return;
                  const restored = paintRedoStack[paintRedoStack.length - 1];
                  setPaintRedoStack((stack) => stack.slice(0, -1));
                  applyPaintStrokesChange((cur) => [...cur, restored], true);
                }}
                onClearAllPaint={() => {
                  if (paintStrokesRef.current.length === 0) return;
                  setPaintRedoStack([]);
                  applyPaintStrokesChange(() => [], true);
                  flashToast('Cleared vertex paint');
                }}
                onAutoDapple={() => {
                  const root = studioRef.current?.built?.root ?? studioRef.current?.importedInstance?.group;
                  if (!root) return;
                  const stroke = generateOrganicDappleStroke(
                    root,
                    paintBrush,
                    Math.floor(Math.random() * 900000) + 100
                  );
                  if (stroke) {
                    setPaintRedoStack([]);
                    applyPaintStrokesChange((cur) => [...cur, stroke], true);
                    flashToast('Applied organic paint mottling');
                  }
                }}
              />
            )}
          </div>

          {/* Docked Texture Studio Bar */}
          <div className="shrink-0 p-2.5 border-t-2 border-[#365B43]/60 bg-[#D1E2CE] dark:bg-[#0F1C14]">
            <button
              type="button"
              onClick={openTextureStudioForActivePart}
              className="w-full h-9 px-3 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] hover:border-[#F3C454] border-2 border-[#365B43] text-xs font-extrabold text-slate-900 dark:text-[#EFE9DB] inline-flex items-center justify-between gap-2 transition-colors"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <span
                  className="w-4 h-4 rounded-md border border-[#365B43] shrink-0"
                  style={{ backgroundColor: textureSettings.color }}
                />
                <span className="truncate">
                  {textureSettings.bumpPreset === 'smooth'
                    ? 'Texture Studio (Color, Gloss, Bump)'
                    : `Surface: ${textureSettings.bumpPreset}`}
                </span>
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[10px] font-black uppercase shrink-0">
                Open
              </span>
            </button>
          </div>
        </aside>
      </div>
      {showingSketchModal && (
        <CharacterSketchModal
          doc={doc}
          charName={charName}
          onSave={(nextDoc) => {
            updateDoc(() => nextDoc, true);
            setShowingSketchModal(false);
          }}
          onClose={() => setShowingSketchModal(false)}
        />
      )}
      <CreatureTextureModal
        open={textureModalOpen}
        partLabel={String(activePart).toUpperCase()}
        settings={textureSettings}
        onChange={(next) => {
          recordPreChangeSnapshot(captureHistoryEntry(), 'textureModal:edit', 450);
          const prevColor = textureSettingsRef.current.color;
          textureDirtyRef.current = true;
          textureSettingsRef.current = next;
          setTextureSettings(next);
          setDirtySinceSync(true);
          if (next.color !== prevColor && /^#[0-9a-fA-F]{6}$/.test(next.color)) {
            if (activePart === 'muzzle') {
              applyDocChange((d) => {
                const nextMuzzle = { ...resolveCharacterExtras(d).muzzle, color: next.color };
                return {
                  ...d,
                  muzzle: nextMuzzle,
                  snoutLength: nextMuzzle.preset === 'none' ? 0 : nextMuzzle.length,
                  snoutWidth: nextMuzzle.segments[2].rx,
                  snoutColor: nextMuzzle.color,
                };
              }, { recordHistory: false });
            } else {
              applyDocChange(
                (prev) => setLimbProfile(prev, activePart, (p) => ({ ...p, color: next.color })),
                { recordHistory: false }
              );
            }
          }
        }}
        onApplyToAllParts={(next) => {
          recordPreChangeSnapshot(captureHistoryEntry());
          textureDirtyRef.current = true;
          textureSettingsRef.current = next;
          setTextureSettings(next);
          setDirtySinceSync(true);
          if (/^#[0-9a-fA-F]{6}$/.test(next.color)) {
            const col = next.color;
            applyDocChange((prev) => applyMainBodyColor(prev, col), { recordHistory: false });
          }
        }}
        onClose={() => setTextureModalOpen(false)}
      />
    </div>
  );
};

