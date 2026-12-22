import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Lightbulb,
  LightbulbOff,
  Move,
  Play,
  RotateCcw,
  RotateCw,
  Square,
  Sun,
  X,
} from 'lucide-react';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { attachCursorMagnify } from '../../three/cursorMagnify';
import {
  applyAtmosphere,
  buildIslandMesh,
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  ensureSkyDome,
  initMakerRenderer,
  setupSceneEnvironment,
  syncSkyDomeToCamera,
  updateSkyClouds,
  type IslandSceneHandles,
} from '../../three/islandScene';
import type { ComputedAtmosphere, WorldMapRenderContext } from '../../three/island/types';
import {
  PostProcessingPipeline,
  type CinemaOpticsRenderConfig,
  type VolumetricFogRenderConfig,
} from '../../three/rendering/postProcessingPipeline';
import { GpuComputeWeatherSystem } from '../../three/rendering/webgpuComputeSystems';
import { StoryCinemaEnvironmentRig } from '../../three/story/storyCinemaEnvironment';
import { StoryCanopyGoboRig } from '../../three/story/storyCanopyGobo';
import { VolumetricAtmosphereSystem } from '../../three/world/volumetricAtmosphereSystem';
import { FxEmitterRuntime } from '../../three/rendering/fxEmitterRuntime';
import {
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
} from '../../three/rendering/gltfAssetManager';
import {
  getRendererMaxTextureArrayLayers,
  isWebGPUFallbackAdapter,
  sanitizeObjectMorphTargets,
} from '../../three/rendering/webglUtils';
import {
  instantiateStudioActor,
  resolveStudioCustomAnimationsAndDefaults,
  type StudioActorRuntime,
} from '../../three/animation/universalMotionAdapter';
import { applySculptDataToObject } from '../../three/sculpt/sculptEngine';
import { applyVertexPaintStrokesToObject } from '../../three/rendering/vertexPainter';
import {
  DEFAULT_FACE,
  getPhoneme,
  MOOD_PRESETS,
  NEUTRAL_MOUTH,
  type MouthShape,
  type VoiceOverrideFrame,
} from '../../three/animation/voiceDirector';
import { buildEntityMesh } from '../../three/proceduralModels';
import { getEntitySpawnGroundY, levelBoardToWorld } from '../../utils/terrain';
import { buildSitBlendPuppetPose } from './storyStoryboardCompiler';
import { getWalkGaitPresetById, normalizeWalkGait } from './storyWalkGait';
import {
  resolvePlantedWorldY,
  resolveReturnedStoryCameraPose,
  sampleStoryWorldGroundY,
  type StoryWorldBridgeCamera,
} from './storyTerrainGround';
import {
  resolveAnchorBoneBinding,
  SpringBoneRuntime,
  type AnchorBoneBinding,
} from './springBones/SpringBoneManager';
import { SpringBoneDrawer } from './springBones/SpringBoneDrawer';
import {
  SpringBoneOverlayManager,
  type SpringJointHandleMeta,
  type SpringOverlayChainEntry,
} from './springBones/SpringBoneOverlay';
import {
  createDefaultLivingLife,
  type BonePoseAngles,
  type CustomAssetMeta,
  type CustomMotionPreset,
  type GameLevel,
  type GameProject,
  type MotionImportCalibration,
  type MotionLibraryCategory,
  type MotionMixConfig,
  type RigBoneRole,
  type StoryCameraItem,
  type StoryFaceHeadPose,
  type StoryLightItem,
  type StoryLightShaft,
  type StoryMaterialFinish,
  type StoryPbrChannelGrade,
  type StoryPbrChannelId,
  type StoryPbrChannelPreview,
  type StoryPbrMaterialSlot,
  type StoryPinPathPlan,
  type StoryPuppetJointPose,
  type StoryPuppetPartId,
  type StoryRenderStyle,
  type StorySceneItem,
  type StorySceneState,
  type StoryStoryboardShot,
  type StoryTransformTool,
  type StoryViewAngle,
  type StoryViewportStats,
} from '../../types/maker';
import type { StoryAnimPreviewState } from './rightPanel/StoryAnimationImportInspector';
import type { StoryMixPreviewState } from './rightPanel/StoryMotionMixerPanel';
import {
  buildCharacterPhonemeLibrary,
  buildDialoguePerformanceTrack,
  clampNum,
  computeStoryFrameRect,
  EMPTY_PUPPET_JOINT_POSE,
  estimateDialogueDurationSec,
  evaluateDialoguePerformanceAtSec,
  evaluateItemAttachmentAtTime,
  evaluateSpeechClipsAtSec,
  hasActiveCinemaPostEffects,
  makeStoryPreviewLevelEntity,
  resolveStoryCinemaSettings,
  resolveStoryFrameAspect,
  STORY_ATTACH_JOINTS,
  STORY_BACKDROPS,
  STORY_EXPRESSION_PRESETS,
  STORY_MOTION_PRESETS,
  STORY_PUPPET_PARTS,
  STORY_SKY_MOOD_PRESETS,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryCameraFramingPreset,
  type StoryDialoguePerformanceTrack,
} from './storyHelpers';
import {
  evaluateLayeredCharacterMotionAndFace,
  evaluateLayeredItemTransform,
  getActiveTargetLayer,
} from './storyLayerCurveHelpers';
import { computeAutoTravelOffsetAtTime } from './storyWalkGait';
import type { HeadPuppetSettings } from './rightPanel/StoryRightFaceStudio';
import {
  StoryLiveFaceCamOverlay,
  type RecordedLiveFaceFrame,
  type RecordedLiveFaceVoice,
} from './StoryLiveFaceCamOverlay';
import type {
  LiveFaceCalibrationProfile,
  LiveFaceCaptureFrame,
  LiveFaceRigTuning,
} from '../../three/facialRig/gnmFaceTracker';
import {
  applyStoryCharacterCinemaPhysicalProps,
  syncStoryCharacterIsolatedLights,
  syncStoryCinemaMaterialUniforms,
  upgradeStoryCharacterCinemaMaterials,
  type StoryIsolatedLightInput,
} from '../../three/story/storyCinemaMaterials';
import {
  resolveStoryLightShaftEndpoints,
  StoryCustomShaftRig,
  StoryVolumetricLightRig,
  type ShaftHandlePart,
} from '../../three/story/storyVolumetricLight';
import type { StoryShaftDrawState } from './rightPanel/StoryLightShaftSection';
import {
  computeStoryExportDimensions,
  type StoryRenderExportSettings,
  type StoryStillPreviewResult,
} from '../../three/story/storyCinemaExport';
import { solveHumanLookAtChain } from '../../three/story/storyLookAtSolver';
import {
  computePinPathPlanPreview,
  DEFAULT_CHARACTER_PIN_METRICS,
  normalizeSignedDeg,
  resolvePinAnchorLocals,
  type CharacterPinMetrics,
  type TargetPropBounds,
} from './storyPinPathPlanner';
import {
  cameraHasTimelineCues,
  evaluateCameraCueStateAtTime,
} from './storyCameraTimeline';

export interface StoryViewportActions {
  snapViewAngle: (angle: StoryViewAngle) => void;
  focusSelected: () => void;
  focusTarget: (targetId: string) => void;
  frameCameraPreset: (preset: StoryCameraFramingPreset, fov?: number) => void;
  setActiveFov: (fov: number) => void;
  zoomBy: (factor: number) => void;
  getCameraPose: () => {
    position: [number, number, number];
    target: [number, number, number];
    fov: number;
  } | null;
  clearCameraPoseOverride: () => void;
  measureItemBounds: (itemId: string) => {
    min: [number, number, number];
    max: [number, number, number];
    center: [number, number, number];
    size: [number, number, number];
  } | null;
  getItemWorldTransform: (itemId: string) => {
    position: [number, number, number];
    rotationDeg: [number, number, number];
    scale: [number, number, number];
    forwardXZ: [number, number];
  } | null;
  inspectItemPbrChannels: (itemId: string) => StoryPbrChannelPreview[];
  inspectItemPbrMaterials: (itemId: string) => StoryPbrMaterialSlot[];
  getSurfaceHeightBelow: (
    x: number,
    z: number,
    startY?: number,
    excludeItemId?: string
  ) => number;
  measureCharacterPinMetrics: (charId: string) => CharacterPinMetrics;
  computeAutoGroundOffsetY: (
    charId: string,
    preset: CustomMotionPreset,
    cal?: MotionImportCalibration | null
  ) => number | null;
  bakeMixedMotionPreset: (
    charId: string,
    mixConfig: MotionMixConfig,
    opts: { id: string; name: string; category: MotionLibraryCategory; loop: boolean }
  ) => CustomMotionPreset | null;
  captureThumbnail: () => string | null;
  renderCinemaStill: (
    settings: StoryRenderExportSettings,
    playheadNorm: number,
  ) => Promise<StoryStillPreviewResult | null>;
  beginOfflineRenderSession: (settings: StoryRenderExportSettings) => {
    width: number;
    height: number;
    internalWidth: number;
    internalHeight: number;
    clampedByGpu: boolean;
    renderFrame: (options: {
      playheadNorm: number;
      targetCanvas: HTMLCanvasElement;
      durationSec: number;
      dtSec: number;
      samples?: number;
      shutterSpanNorm?: number;
      warmupFrames?: number;
      allowCameraBreath?: boolean;
    }) => Promise<void>;
    dispose: () => void;
  } | null;
}

interface StoryViewport3DProps {
  project: GameProject | null;
  currentLevel: GameLevel | null;
  customAssets: CustomAssetMeta[];
  sceneState: StorySceneState;
  syncNonce?: number;
  selectedIds: string[];
  transformTool: StoryTransformTool;
  panMode: boolean;
  viewLocked?: boolean;
  isPlaying: boolean;
  isPreviewMode?: boolean;
  isAnimateMode?: boolean;
  playhead: number;
  speakingTargetId: string | null;
  speakingMouth: Partial<MouthShape> | null;
  speakingMeta?: {
    energy: number;
    headPitchMod: number;
    headYawMod: number;
    headRollMod: number;
    browRaiseMod: number;
  } | null;
  draggingAssetRef: React.MutableRefObject<StoryAssetPreviewTarget | null>;
  viewportActionsRef: React.MutableRefObject<StoryViewportActions | null>;
  initialCameraPose?: StoryWorldBridgeCamera | null;
  onConsumeInitialCameraPose?: () => void;
  onCameraPoseChange?: (pose: StoryWorldBridgeCamera) => void;
  onSelectIds: (ids: string[]) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onUpdateLight: (id: string, patch: Partial<StoryLightItem>) => void;
  onUpdateLightShaft?: (id: string, patch: Partial<StoryLightShaft>) => void;
  onUpdateCamera: (id: string, patch: Partial<StoryCameraItem>) => void;
  onCameraPoseDirtyChange?: (dirty: boolean) => void;
  onUserOrbitStart?: () => void;
  onStatsChange?: (stats: StoryViewportStats) => void;
  viewportStats?: StoryViewportStats;
  selectedCharacterName?: string;
  selectedPuppetPart?: StoryPuppetPartId | null;
  onSelectPuppetPart?: (part: StoryPuppetPartId | null, itemId?: string) => void;
  onUpdatePuppetJoint?: (
    charId: string,
    partId: StoryPuppetPartId,
    pose: Partial<StoryPuppetJointPose>,
    mirrorOpposite?: boolean
  ) => void;
  onBatchUpdatePuppetJoints?: (
    charId: string,
    updates: Partial<Record<StoryPuppetPartId, Partial<StoryPuppetJointPose>>>,
    mirrorOpposite?: boolean
  ) => void;
  onDropAssetAt: (asset: StoryAssetPreviewTarget, position: [number, number, number]) => void;
  onCollisionTriggered?: (sourceItemId: string, ruleId: string) => void;
  activePinCharId?: string | null;
  pinClickMode?: 'none' | 'placeRed' | 'addWaypoint';
  selectedPinTarget?: 'none' | 'green' | 'red';
  onSelectPinTarget?: (target: 'none' | 'green' | 'red') => void;
  onUpdatePinPathPlan?: (charId: string, patch: Partial<StoryPinPathPlan>) => void;
  onFinishPinClickMode?: () => void;
  headPuppet?: HeadPuppetSettings;
  headPuppetCharId?: string | null;
  onHeadPuppetViewportClick?: (action: 'start' | 'stop') => void;
  previewStoryboardShot?: StoryStoryboardShot | null;
  isPreviewingStoryboardShot?: boolean;
  previewShotProgress?: number;
  previewCompiledScene?: StorySceneState | null;
  previewShotStartNorm?: number;
  previewShotEndNorm?: number;
  springBoneDrawMode?: boolean;
  springBoneDrawSegments?: number;
  selectedSpringChainId?: string | null;
  selectedSpringJointIndex?: number | null;
  springResetNonce?: number;
  onCreateSpringBoneChain?: (
    charId: string,
    jointsLocal: [number, number, number][],
    anchorBinding?: AnchorBoneBinding
  ) => void;
  onSelectSpringBoneChain?: (charId: string, chainId: string) => void;
  onSelectSpringBoneJoint?: (jointIndex: number | null) => void;
  onUpdateSpringBoneJoint?: (
    charId: string,
    chainId: string,
    jointIndex: number,
    nextLocalPos: [number, number, number],
    anchorBinding?: AnchorBoneBinding
  ) => void;
  onCancelSpringBoneDrawMode?: () => void;
  shaftDrawState?: StoryShaftDrawState | null;
  onPickShaftDrawPoint?: (point: [number, number, number]) => void;
  onCancelShaftDraw?: () => void;
  shaftHandleMode?: ShaftHandlePart;
  onChangeShaftHandleMode?: (mode: ShaftHandlePart) => void;
  onChangeTransformTool?: (tool: StoryTransformTool) => void;
  onToggleSoloLight?: (lightId: string) => void;
  onToggleLightIcons?: () => void;
  onCommitHeadPuppetFrames?: (
    charId: string,
    frames: { time: number; faceHeadPose: StoryFaceHeadPose }[]
  ) => void;
  liveFaceCamOpen?: boolean;
  liveFaceCharId?: string | null;
  liveFaceCharName?: string;
  liveFacePlayheadRef?: React.MutableRefObject<number>;
  liveFaceCaptureRef?: React.MutableRefObject<LiveFaceCaptureFrame | null>;
  liveFaceTuning?: LiveFaceRigTuning;
  liveFaceCalibration?: LiveFaceCalibrationProfile | null;
  liveFaceRecenterNonce?: number;
  onZeroLiveFaceNeutral?: (baselines: Record<string, number>) => void;
  onToggleLiveFaceLowLight?: () => void;
  onSetLiveFaceIsPlaying?: (playing: boolean) => void;
  onCommitLiveFaceFrames?: (
    charId: string,
    frames: RecordedLiveFaceFrame[],
    voiceRecording?: RecordedLiveFaceVoice
  ) => void;
  onCloseLiveFaceCam?: () => void;
  liveFaceReviewTake?: {
    charName: string;
    hasVoice: boolean;
    frameCount: number;
  } | null;
  onPlayLiveFaceReviewTake?: () => void;
  onRetakeLiveFaceTake?: () => void;
  onDismissLiveFaceReviewTake?: () => void;
  storyAnimPreview?: StoryAnimPreviewState | null;
  storyMixPreview?: StoryMixPreviewState | null;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _groundHit = new THREE.Vector3();
const _arcDir = new THREE.Vector3();
const _goalDir = new THREE.Vector3();
const _orbitAxis = new THREE.Vector3();
const _orbitQuat = new THREE.Quaternion();
const _traverseStack: THREE.Object3D[] = [];
const _box = new THREE.Box3();
const _boxCenter = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _shaftStart = new THREE.Vector3();
const _shaftEnd = new THREE.Vector3();
const _shaftDir = new THREE.Vector3();
const _shaftDelta = new THREE.Vector3();
const _shaftRotated = new THREE.Vector3();
const _shaftQuat = new THREE.Quaternion();
const _shaftQuatInv = new THREE.Quaternion();
const _shaftUpAxis = new THREE.Vector3(0, 1, 0);
const _camTargetVec = new THREE.Vector3();
const _liveCamPosVec = new THREE.Vector3();
const _camHeadWorldPos = new THREE.Vector3();

const TEXTURE_MATERIAL_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'envMap',
  'lightMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'transmissionMap',
  'thicknessMap',
] as const;

function countMeshTriangles(mesh: THREE.Mesh): number {
  const geo = mesh.geometry;
  if (!geo) return 0;
  const baseTris = geo.index
    ? Math.floor(geo.index.count / 3)
    : geo.attributes?.position
    ? Math.floor(geo.attributes.position.count / 3)
    : 0;
  const instCount = (mesh as THREE.InstancedMesh).isInstancedMesh
    ? Math.max(0, (mesh as THREE.InstancedMesh).count)
    : 1;
  return baseTris * instCount;
}

function countObjectTriangles(root: THREE.Object3D): number {
  let tris = 0;
  _traverseStack.length = 0;
  _traverseStack.push(root);
  while (_traverseStack.length > 0) {
    const obj = _traverseStack.pop()!;
    if (!obj.visible) continue;
    if ((obj as THREE.Mesh).isMesh) {
      tris += countMeshTriangles(obj as THREE.Mesh);
    }
    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      _traverseStack.push(children[i]);
    }
  }
  return tris;
}

function estimateTextureBytes(tex: THREE.Texture, seen: Set<THREE.Texture>): number {
  if (!tex || seen.has(tex)) return 0;
  seen.add(tex);
  const img = (tex as unknown as { image?: unknown; source?: { data?: unknown } }).image ??
    (tex as unknown as { source?: { data?: unknown } }).source?.data;
  let w = 256;
  let h = 256;
  if (Array.isArray(img) && img[0] && typeof (img[0] as { width?: number }).width === 'number') {
    w = (img[0] as { width: number }).width || 256;
    h = (img[0] as { height?: number }).height || 256;
  } else if (img && typeof (img as { width?: number }).width === 'number') {
    w = (img as { width: number }).width || 256;
    h = (img as { height?: number }).height || 256;
  }
  const faces = (tex as unknown as { isCubeTexture?: boolean }).isCubeTexture ? 6 : 1;
  const mipFactor = tex.generateMipmaps !== false ? 1.333 : 1;
  return w * h * 4 * mipFactor * faces;
}

function estimateGeometryBytes(geo: THREE.BufferGeometry, seen: Set<THREE.BufferGeometry>): number {
  if (!geo || seen.has(geo)) return 0;
  seen.add(geo);
  let bytes = 0;
  if (geo.index?.array) bytes += geo.index.array.byteLength;
  const attrs = geo.attributes;
  for (const key in attrs) {
    const attr = attrs[key] as THREE.BufferAttribute | undefined;
    if (attr?.array) bytes += attr.array.byteLength;
  }
  const morphAttrs = geo.morphAttributes as Record<
    string,
    (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[] | undefined
  >;
  for (const key in morphAttrs) {
    const list = morphAttrs[key];
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        const attr = list[i] as THREE.BufferAttribute | undefined;
        if (attr?.array) bytes += attr.array.byteLength;
      }
    }
  }
  return bytes;
}
const _jointWorldPos = new THREE.Vector3();
const _jointWorldQuat = new THREE.Quaternion();
const _charWorldQuat = new THREE.Quaternion();
const _charWorldQuatInv = new THREE.Quaternion();
const _localPos = new THREE.Vector3();
const _localEuler = new THREE.Euler();
const _localQuat = new THREE.Quaternion();
const _boneResultEuler = new THREE.Euler();
const _boneDeltaPos = new THREE.Vector3();
const _ikTargetChar = new THREE.Vector3();
const _ikBasisFwd = new THREE.Vector3();
const _ikBasisBend = new THREE.Vector3();
const _ikMidChar = new THREE.Vector3();
const _ikDirA = new THREE.Vector3();
const _ikDirB = new THREE.Vector3();
const _ikQuatStep = new THREE.Quaternion();
const _ikQuatResult = new THREE.Quaternion();
const _ikEulerOut = new THREE.Euler();
const _lookCharInvQuat = new THREE.Quaternion();
const _lookTargetPos = new THREE.Vector3();
const _lookHeadPos = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _nonSittingBaseSlots = new Set([
  'sit',
  'sitIdle',
  'sleep',
  'sitNodOff',
  'knockdown',
  'dying',
  'die',
  'jump',
  'swim',
  'rideHorse',
]);
const _storySunDir = new THREE.Vector3(0.45, 0.72, 0.42);
const _storySunColor = new THREE.Color('#FFF5E0');
const _storyIsoLightsByChar = new Map<string, StoryIsolatedLightInput[]>();
const _storyEmptyIsoLights: readonly StoryIsolatedLightInput[] = [];
const _storyIsoTempColor = new THREE.Color();
const _storyBlackColor = new THREE.Color(0, 0, 0);
const _storyGrassSunScratch = new THREE.DirectionalLight('#FFF5E0', 1.8);
const _storyCullFrustum = new THREE.Frustum();
const _storyCullProjScreen = new THREE.Matrix4();
const _storyCharSphere = new THREE.Sphere(new THREE.Vector3(), 3.5);
const _storyVolFogColor = new THREE.Color('#132B1E');
const _storyVolInscatter = new THREE.Color('#FFE2A8');
const _storyVolFogCfg: VolumetricFogRenderConfig = {
  enabled: false,
  density: 0.9,
  height: 2.2,
  softness: 8.5,
  sharpness: 0.3,
  noise: 0.85,
  patchiness: 0.45,
  speed: 0.7,
  wind: 0.35,
  fogColor: _storyVolFogColor,
  inscatterColor: _storyVolInscatter,
};
const _storyPostCfg: import('../../types/maker').PostProcessingConfig = {
  enabled: true,
  bloomEnabled: false,
  bloomIntensity: 0.35,
  bloomThreshold: 0.78,
  bloomRadius: 0.52,
  lensFlareEnabled: false,
  lensFlareIntensity: 0.25,
  lensFlareGhosts: 0.3,
  lensFlareHalo: 0.3,
  colorGradingEnabled: false,
  colorGradingPreset: 'neutral',
  exposure: 1.0,
  contrast: 0.0,
  saturation: 0.0,
  temperature: 0.0,
  tint: 0.0,
  highlightsWarmth: 0.0,
  shadowsCoolness: 0.0,
  vignetteEnabled: false,
  vignette: 0.2,
  vignetteSoftness: 0.58,
  ssrEnabled: false,
  ssrIntensity: 0.5,
  ssrMaxRoughness: 0.55,
  toneMapping: 'aces',
  gtaoEnabled: false,
  gtaoIntensity: 0.5,
  gtaoRadius: 0.7,
  godRaysEnabled: false,
  godRaysIntensity: 0.72,
  volumetricFogEnabled: false,
  volumetricFogDensity: 0.8,
  volumetricFogHeight: 2.2,
  volumetricFogSoftness: 8.5,
  volumetricFogSharpness: 0.3,
  volumetricFogNoise: 0.85,
  volumetricFogPatchiness: 0.45,
  volumetricFogSpeed: 0.7,
  atmosphericDust: 0.65,
  traaEnabled: false,
  upscaleMode: 'off',
  upscaleScale: 1.0,
  sharpenEnabled: false,
  sharpenStrength: 0.0,
  ssgiEnabled: false,
  ssgiIntensity: 0.5,
  ssgiRadius: 4.0,
  contactShadowsEnabled: false,
  contactShadowIntensity: 0.4,
  dofEnabled: false,
  dofFocusDistance: 6.0,
  dofFocalLength: 28.0,
  dofBokehScale: 3.0,
  lutEnabled: false,
  lutIntensity: 0.0,
  chromaticAberrationEnabled: false,
  chromaticAberrationIntensity: 0.0,
};
const _storyRimDir = new THREE.Vector3(-0.6, 0.45, -0.55).normalize();
const _storyBeamCenter = new THREE.Vector3(0, 1.0, 0);
const _storyDepthMistColor = new THREE.Color('#A8C7B8');
const _storyCinemaOptics: CinemaOpticsRenderConfig = {
  halationEnabled: false,
  halationIntensity: 0.45,
  depthMistEnabled: false,
  depthMistDensity: 0.35,
  depthMistColor: _storyDepthMistColor,
  depthMistNearStart: 3.2,
  depthMistFalloff: 1.0,
  filmGrainEnabled: false,
  filmGrainIntensity: 0.06,
};
const _storySkyZenith = new THREE.Color('#091A10');
const _storySkyMid = new THREE.Color('#143020');
const _storySkyHorizon = new THREE.Color('#1E402B');
const _storyCloudCol = new THREE.Color('#DCE8DF');
const _storyWeatherFwd = new THREE.Vector3();
const _storyWeatherFocus = new THREE.Vector3();
const _breathSavedPos = new THREE.Vector3();
const _breathSavedQuat = new THREE.Quaternion();
const _breathEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _breathQuat = new THREE.Quaternion();
const _breathRight = new THREE.Vector3();
const _breathUp = new THREE.Vector3();
const _storyAtmoState: ComputedAtmosphere = {
  zenithColor: new THREE.Color('#163526'),
  midColor: new THREE.Color('#224532'),
  horizonColor: new THREE.Color('#3C5840'),
  fogColor: new THREE.Color('#3C5840'),
  sunColor: new THREE.Color('#FFD396'),
  sunIntensity: 1.8,
  sunPos: new THREE.Vector3(45, 32, 35),
  hemiSky: new THREE.Color('#E3F7E9'),
  hemiGround: new THREE.Color('#0B1E13'),
  hemiIntensity: 0.95,
  nightFactor: 0.0,
  envIntensity: 1.0,
  warmGlow: 0.45,
};
const _storyAtmoStubLevel = {
  biome: 'forest',
  sky: 'clear',
  wind: 0.35,
  volumetricFogSpeed: 0.65,
  godRaysEnabled: true,
  godRaysIntensity: 0.8,
  atmosphericDust: 0.68,
} as unknown as GameLevel;
const _downRayOrigin = new THREE.Vector3();
const _downRayDir = new THREE.Vector3(0, -1, 0);
const _downRaycaster = new THREE.Raycaster();
const _downRayTargets: THREE.Object3D[] = [];
const _storyFocusPos = new THREE.Vector3();

interface LimbIkChainSpec {
  upperPart: StoryPuppetPartId;
  lowerPart: StoryPuppetPartId;
  endPart: StoryPuppetPartId;
  upperRole: RigBoneRole;
  lowerRole: RigBoneRole;
  endRole: RigBoneRole;
  poleChar: [number, number, number];
}

const LIMB_IK_CHAINS: Partial<Record<StoryPuppetPartId, LimbIkChainSpec>> = {
  leftHand: {
    upperPart: 'leftArm',
    lowerPart: 'leftLowerArm',
    endPart: 'leftHand',
    upperRole: 'leftUpperArm',
    lowerRole: 'leftLowerArm',
    endRole: 'leftHand',
    poleChar: [0.25, -0.35, -1],
  },
  leftLowerArm: {
    upperPart: 'leftArm',
    lowerPart: 'leftLowerArm',
    endPart: 'leftHand',
    upperRole: 'leftUpperArm',
    lowerRole: 'leftLowerArm',
    endRole: 'leftHand',
    poleChar: [0.25, -0.35, -1],
  },
  rightHand: {
    upperPart: 'rightArm',
    lowerPart: 'rightLowerArm',
    endPart: 'rightHand',
    upperRole: 'rightUpperArm',
    lowerRole: 'rightLowerArm',
    endRole: 'rightHand',
    poleChar: [-0.25, -0.35, -1],
  },
  rightLowerArm: {
    upperPart: 'rightArm',
    lowerPart: 'rightLowerArm',
    endPart: 'rightHand',
    upperRole: 'rightUpperArm',
    lowerRole: 'rightLowerArm',
    endRole: 'rightHand',
    poleChar: [-0.25, -0.35, -1],
  },
  leftFoot: {
    upperPart: 'leftLeg',
    lowerPart: 'leftLowerLeg',
    endPart: 'leftFoot',
    upperRole: 'leftUpperLeg',
    lowerRole: 'leftLowerLeg',
    endRole: 'leftFoot',
    poleChar: [0.05, 0, 1],
  },
  leftLowerLeg: {
    upperPart: 'leftLeg',
    lowerPart: 'leftLowerLeg',
    endPart: 'leftFoot',
    upperRole: 'leftUpperLeg',
    lowerRole: 'leftLowerLeg',
    endRole: 'leftFoot',
    poleChar: [0.05, 0, 1],
  },
  rightFoot: {
    upperPart: 'rightLeg',
    lowerPart: 'rightLowerLeg',
    endPart: 'rightFoot',
    upperRole: 'rightUpperLeg',
    lowerRole: 'rightLowerLeg',
    endRole: 'rightFoot',
    poleChar: [-0.05, 0, 1],
  },
  rightLowerLeg: {
    upperPart: 'rightLeg',
    lowerPart: 'rightLowerLeg',
    endPart: 'rightFoot',
    upperRole: 'rightUpperLeg',
    lowerRole: 'rightLowerLeg',
    endRole: 'rightFoot',
    poleChar: [-0.05, 0, 1],
  },
};

const AIM_CHILD_ROLES: Partial<Record<StoryPuppetPartId, RigBoneRole>> = {
  leftShoulder: 'leftUpperArm',
  rightShoulder: 'rightUpperArm',
  leftArm: 'leftLowerArm',
  rightArm: 'rightLowerArm',
  leftLeg: 'leftLowerLeg',
  rightLeg: 'rightLowerLeg',
  torso: 'chest',
  chest: 'head',
  neck: 'head',
};

function buildStudioCameraMesh(name: string): THREE.Group {
  const group = new THREE.Group();
  group.name = `StoryCamera_${name}`;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#1A2D22',
    roughness: 0.45,
    metalness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#F3C454',
    roughness: 0.35,
    metalness: 0.25,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.56), bodyMat);
  group.add(body);

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.24, 16), bodyMat);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0, -0.38);
  group.add(lens);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 20), accentMat);
  ring.position.set(0, 0, -0.49);
  group.add(ring);

  const reelA = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 16), accentMat);
  reelA.rotation.z = Math.PI / 2;
  reelA.position.set(0, 0.22, -0.06);
  group.add(reelA);

  const reelB = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.09, 16), accentMat);
  reelB.rotation.z = Math.PI / 2;
  reelB.position.set(0, 0.22, 0.19);
  group.add(reelB);

  const frustumGeo = new THREE.ConeGeometry(0.62, 1.35, 4, 1, true);
  frustumGeo.rotateX(-Math.PI / 2);
  frustumGeo.rotateZ(Math.PI / 4);
  const frustumMat = new THREE.MeshBasicMaterial({
    color: '#F3C454',
    wireframe: true,
    transparent: true,
    opacity: 0.32,
  });
  const frustum = new THREE.Mesh(frustumGeo, frustumMat);
  frustum.position.set(0, 0, -1.16);
  group.add(frustum);

  return group;
}

function buildLightFixtureMesh(lightDef: StoryLightItem): {
  group: THREE.Group;
  light: THREE.DirectionalLight | THREE.PointLight;
  bulbMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  fixtureVisuals: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = `StoryLight_${lightDef.name}`;
  const fixtureVisuals = new THREE.Group();
  group.add(fixtureVisuals);

  const bulbMat = new THREE.MeshBasicMaterial({ color: lightDef.color });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), bulbMat);
  fixtureVisuals.add(bulb);

  const ringMat = new THREE.MeshBasicMaterial({
    color: '#F3C454',
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.27, 24), ringMat);
  halo.rotation.x = Math.PI / 2;
  fixtureVisuals.add(halo);

  let light: THREE.DirectionalLight | THREE.PointLight;
  if (lightDef.kind === 'directional') {
    const dirLight = new THREE.DirectionalLight(lightDef.color, lightDef.intensity);
    dirLight.castShadow = lightDef.castShadow;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.radius = 1 + lightDef.softness * 5;
    dirLight.target.position.set(lightDef.target[0], lightDef.target[1], lightDef.target[2]);
    dirLight.shadow.camera.left = -16;
    dirLight.shadow.camera.right = 16;
    dirLight.shadow.camera.top = 16;
    dirLight.shadow.camera.bottom = -16;
    dirLight.shadow.camera.near = 0.5;
    dirLight.shadow.camera.far = 90;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.035;
    group.add(dirLight);
    // NOTE: dirLight.target MUST live in world space (added to lightsContainer), not inside group,
    // otherwise moving the light moves its target with it and makes the sun point straight up!
    // Directional ray stem
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.55, 8),
      ringMat
    );
    stem.rotation.x = Math.PI / 2;
    stem.position.z = 0.35;
    fixtureVisuals.add(stem);
    light = dirLight;
  } else {
    const ptLight = new THREE.PointLight(lightDef.color, lightDef.intensity * 3.2, 28, 1.4);
    ptLight.castShadow = lightDef.castShadow;
    ptLight.shadow.radius = 1 + lightDef.softness * 4;
    group.add(ptLight);
    light = ptLight;
  }

  return { group, light, bulbMat, ringMat, fixtureVisuals };
}

const PBR_CHANNEL_DEFS: { id: StoryPbrChannelId; label: string; isColor: boolean }[] = [
  { id: 'map', label: 'Albedo / Color', isColor: true },
  { id: 'normalMap', label: 'Normal Map', isColor: false },
  { id: 'bumpMap', label: 'Bump Map', isColor: false },
  { id: 'roughnessMap', label: 'Matte / Roughness', isColor: false },
  { id: 'metalnessMap', label: 'Metalness', isColor: false },
  { id: 'alphaMap', label: 'Alpha Map', isColor: false },
  { id: 'aoMap', label: 'AO Map', isColor: false },
  { id: 'emissiveMap', label: 'Emissive Map', isColor: true },
];

const gradedTextureCache = new Map<string, THREE.CanvasTexture>();

function drawTextureSourceToCanvas(
  tex: THREE.Texture,
  maxSize = 512,
  filterStr?: string
): HTMLCanvasElement | null {
  const img = tex.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number }
    | undefined;
  if (!img) return null;
  const rawW = (img as { width?: number }).width ?? 0;
  const rawH = (img as { height?: number }).height ?? 0;
  if (rawW <= 0 || rawH <= 0) return null;

  const scale = Math.min(1, maxSize / Math.max(rawW, rawH));
  const w = Math.max(1, Math.round(rawW * scale));
  const h = Math.max(1, Math.round(rawH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (filterStr) ctx.filter = filterStr;

  const dataImg = img as { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number };
  if (dataImg.data && dataImg.width && dataImg.height) {
    const tmp = document.createElement('canvas');
    tmp.width = dataImg.width;
    tmp.height = dataImg.height;
    const tctx = tmp.getContext('2d');
    if (!tctx) return null;
    const clamped = new Uint8ClampedArray(dataImg.data);
    tctx.putImageData(new ImageData(clamped, dataImg.width, dataImg.height), 0, 0);
    ctx.drawImage(tmp, 0, 0, w, h);
  } else {
    ctx.drawImage(img as CanvasImageSource, 0, 0, w, h);
  }
  return canvas;
}

function buildFilterString(g: StoryPbrChannelGrade): string {
  const b = Math.max(0.05, 1 + (g.brightness ?? 0));
  const c = Math.max(0.05, 1 + (g.contrast ?? 0));
  const h = g.hueDeg ?? 0;
  const s = Math.max(0, 1 + (g.saturation ?? 0));
  return `brightness(${b.toFixed(3)}) contrast(${c.toFixed(3)}) hue-rotate(${h.toFixed(1)}deg) saturate(${s.toFixed(3)})`;
}

function hasNonZeroGrade(g: StoryPbrChannelGrade | undefined): boolean {
  if (!g) return false;
  return (
    Math.abs(g.brightness ?? 0) > 0.005 ||
    Math.abs(g.contrast ?? 0) > 0.005 ||
    Math.abs(g.hueDeg ?? 0) > 0.5 ||
    Math.abs(g.saturation ?? 0) > 0.005
  );
}

function getOrCreateGradedTexture(
  origTex: THREE.Texture,
  grade: StoryPbrChannelGrade,
  isColor: boolean
): THREE.Texture {
  const sig = `${origTex.uuid}|${(grade.brightness ?? 0).toFixed(2)}|${(
    grade.contrast ?? 0
  ).toFixed(2)}|${(grade.hueDeg ?? 0).toFixed(1)}|${(grade.saturation ?? 0).toFixed(2)}`;
  const cached = gradedTextureCache.get(sig);
  if (cached) return cached;

  const canvas = drawTextureSourceToCanvas(origTex, 512, buildFilterString(grade));
  if (!canvas) return origTex;
  const nextTex = new THREE.CanvasTexture(canvas);
  nextTex.flipY = origTex.flipY;
  nextTex.wrapS = origTex.wrapS;
  nextTex.wrapT = origTex.wrapT;
  nextTex.repeat.copy(origTex.repeat);
  nextTex.offset.copy(origTex.offset);
  nextTex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  nextTex.needsUpdate = true;
  gradedTextureCache.set(sig, nextTex);
  return nextTex;
}

function resolveMaterialSlotKeyAndLabel(
  mat: THREE.MeshStandardMaterial,
  mesh: THREE.Mesh,
  fallbackIdx: number
): { key: string; label: string } {
  const rawName = (mat.name || mesh.name || `Part_${fallbackIdx}`).trim();
  const cleanLabel = rawName
    .replace(/^Procedural_/i, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
  const key = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || `part_${fallbackIdx}`;
  return { key, label: cleanLabel || `Part ${fallbackIdx}` };
}

function buildChannelPreviewsForMaterials(
  mats: THREE.MeshStandardMaterial[]
): StoryPbrChannelPreview[] {
  const firstByChannel: Partial<
    Record<StoryPbrChannelId, { tex: THREE.Texture | null; mat: THREE.MeshStandardMaterial }>
  > = {};
  const fallbackMat = mats[0] ?? null;
  for (const mat of mats) {
    const origMaps = (
      mat.userData.__storyOrig as { maps?: Record<StoryPbrChannelId, THREE.Texture | null> } | undefined
    )?.maps;
    for (const ch of PBR_CHANNEL_DEFS) {
      if (firstByChannel[ch.id]?.tex) continue;
      const tex =
        origMaps?.[ch.id] ??
        ((mat as unknown as Record<string, THREE.Texture | null>)[ch.id] ?? null);
      if (tex) {
        firstByChannel[ch.id] = { tex, mat };
      }
    }
  }
  return PBR_CHANNEL_DEFS.map((ch) => {
    const found = firstByChannel[ch.id];
    const tex = found?.tex ?? null;
    const mat = found?.mat ?? fallbackMat;
    let thumbnailUrl: string | undefined;
    if (tex) {
      const c = drawTextureSourceToCanvas(tex, 96);
      if (c) {
        try {
          thumbnailUrl = c.toDataURL('image/png');
        } catch {
          // ignore cross-origin
        }
      }
    }
    let solidHex: string | undefined;
    let valueLabel: string | undefined;
    if (mat) {
      const origColor = (mat.userData.__storyOrig as { color?: THREE.Color | null } | undefined)?.color;
      const col = origColor ?? mat.color;
      if (ch.id === 'map' && col) solidHex = `#${col.getHexString()}`;
      if (ch.id === 'emissiveMap' && mat.emissive) solidHex = `#${mat.emissive.getHexString()}`;
      if (ch.id === 'roughnessMap' && typeof mat.roughness === 'number') {
        valueLabel = `Rough ${mat.roughness.toFixed(2)}`;
      }
      if (ch.id === 'metalnessMap' && typeof mat.metalness === 'number') {
        valueLabel = `Metal ${mat.metalness.toFixed(2)}`;
      }
      if (ch.id === 'alphaMap' && typeof mat.opacity === 'number') {
        valueLabel = `Alpha ${mat.opacity.toFixed(2)}`;
      }
    }
    return {
      id: ch.id,
      label: ch.label,
      hasTexture: Boolean(tex),
      thumbnailUrl,
      solidHex,
      valueLabel,
    };
  });
}

function applyMaterialLookOverrides(
  root: THREE.Object3D,
  item: StorySceneItem,
  renderStyle: StoryRenderStyle
) {
  const finish: StoryMaterialFinish = item.textureStyle ?? 'default';
  const hasExplicitTint = Boolean(item.styleTint);
  const explicitColor = hasExplicitTint ? new THREE.Color(item.styleTint!) : null;
  const woodColor = new THREE.Color('#B7793F');

  let matAutoIdx = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((rawMat) => {
      const mat = rawMat as THREE.MeshStandardMaterial;
      if (!mat || typeof mat !== 'object') return;
      matAutoIdx += 1;
      if (!mat.userData.__storyMatKey) {
        mat.userData.__storyMatKey = resolveMaterialSlotKeyAndLabel(mat, mesh, matAutoIdx).key;
      }
      const slotKey = mat.userData.__storyMatKey as string;
      if (!mat.userData.__storyOrig) {
        mat.userData.__storyOrig = {
          color: mat.color ? mat.color.clone() : null,
          roughness: typeof mat.roughness === 'number' ? mat.roughness : 0.65,
          metalness: typeof mat.metalness === 'number' ? mat.metalness : 0.08,
          envMapIntensity: typeof mat.envMapIntensity === 'number' ? mat.envMapIntensity : 1,
          opacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
          transparent: Boolean(mat.transparent),
          normalScale: mat.normalScale ? mat.normalScale.clone() : null,
          bumpScale: typeof mat.bumpScale === 'number' ? mat.bumpScale : 1,
          maps: {
            map: mat.map ?? null,
            normalMap: mat.normalMap ?? null,
            bumpMap: mat.bumpMap ?? null,
            roughnessMap: mat.roughnessMap ?? null,
            metalnessMap: mat.metalnessMap ?? null,
            alphaMap: mat.alphaMap ?? null,
            aoMap: mat.aoMap ?? null,
            emissiveMap: mat.emissiveMap ?? null,
          } as Record<StoryPbrChannelId, THREE.Texture | null>,
        };
      }
      const orig = mat.userData.__storyOrig as {
        color: THREE.Color | null;
        roughness: number;
        metalness: number;
        envMapIntensity: number;
        opacity: number;
        transparent: boolean;
        normalScale: THREE.Vector2 | null;
        bumpScale: number;
        maps: Record<StoryPbrChannelId, THREE.Texture | null>;
      };

      const globalGrades = item.pbrChannelGrades ?? {};
      const partGrades = item.pbrMaterialGrades?.[slotKey] ?? {};
      const grades: Partial<Record<StoryPbrChannelId, StoryPbrChannelGrade>> = { ...globalGrades };
      for (const ch of PBR_CHANNEL_DEFS) {
        if (partGrades[ch.id] && hasNonZeroGrade(partGrades[ch.id])) {
          grades[ch.id] = partGrades[ch.id];
        }
      }
      for (const ch of PBR_CHANNEL_DEFS) {
        const origTex = orig.maps[ch.id];
        const chGrade = grades[ch.id];
        if (origTex) {
          (mat as unknown as Record<string, THREE.Texture | null>)[ch.id] = hasNonZeroGrade(chGrade)
            ? getOrCreateGradedTexture(origTex, chGrade!, ch.isColor)
            : origTex;
        }
      }

      if (mat.color && orig.color) {
        if (explicitColor) {
          mat.color.copy(orig.color).lerp(explicitColor, 0.72);
        } else if (finish === 'warmWood') {
          mat.color.copy(orig.color).lerp(woodColor, 0.45);
        } else {
          mat.color.copy(orig.color);
        }
        const mapGrade = grades.map;
        if (!orig.maps.map && hasNonZeroGrade(mapGrade)) {
          const hsl = { h: 0, s: 0, l: 0 };
          mat.color.getHSL(hsl);
          hsl.h = ((hsl.h + (mapGrade?.hueDeg ?? 0) / 360) % 1 + 1) % 1;
          hsl.s = THREE.MathUtils.clamp(hsl.s * (1 + (mapGrade?.saturation ?? 0)), 0, 1);
          const cFac = 1 + (mapGrade?.contrast ?? 0);
          const bOff = (mapGrade?.brightness ?? 0) * 0.45;
          hsl.l = THREE.MathUtils.clamp((hsl.l - 0.5) * cFac + 0.5 + bOff, 0, 1);
          mat.color.setHSL(hsl.h, hsl.s, hsl.l);
        }
      }

      if (typeof mat.roughness === 'number') {
        let targetRough = item.roughness ?? orig.roughness;
        if (!orig.maps.roughnessMap && grades.roughnessMap?.brightness) {
          targetRough = THREE.MathUtils.clamp(
            targetRough + grades.roughnessMap.brightness * 0.5,
            0.04,
            1
          );
        }
        let targetMetal = orig.metalness;
        if (finish === 'matteClay') {
          targetRough = Math.max(targetRough, 0.88);
          targetMetal = 0.03;
        } else if (finish === 'brushedMetal') {
          targetRough = Math.min(targetRough, 0.28);
          targetMetal = 0.82;
        } else if (finish === 'warmWood') {
          targetRough = Math.max(targetRough, 0.72);
          targetMetal = 0.04;
        } else if (finish === 'stone') {
          targetRough = Math.max(targetRough, 0.92);
          targetMetal = 0.02;
        }
        if (renderStyle === 'matte') {
          targetRough = Math.min(1, targetRough + 0.18);
          targetMetal *= 0.4;
        } else if (renderStyle === 'stylized') {
          targetRough = 0.86;
          targetMetal = 0.02;
        }
        mat.roughness = THREE.MathUtils.clamp(targetRough, 0.04, 1);
        if (typeof mat.metalness === 'number') {
          mat.metalness = THREE.MathUtils.clamp(targetMetal, 0, 1);
        }
      }

      if (typeof mat.envMapIntensity === 'number') {
        mat.envMapIntensity =
          renderStyle === 'stylized'
            ? 0.22
            : renderStyle === 'matte'
            ? 0.45
            : orig.envMapIntensity;
      }

      if (mat.normalScale && orig.normalScale) {
        const nBoost = 1 + (grades.normalMap?.contrast ?? 0) * 0.8 + (grades.normalMap?.brightness ?? 0) * 0.5;
        mat.normalScale.copy(orig.normalScale).multiplyScalar(Math.max(0, nBoost));
      }
      if (typeof mat.bumpScale === 'number') {
        const bBoost = 1 + (grades.bumpMap?.contrast ?? 0) * 0.8 + (grades.bumpMap?.brightness ?? 0) * 0.5;
        mat.bumpScale = orig.bumpScale * Math.max(0, bBoost);
      }
      const itemOpacity = THREE.MathUtils.clamp(item.opacity ?? 1, 0, 1);
      if (!orig.maps.alphaMap && grades.alphaMap && hasNonZeroGrade(grades.alphaMap)) {
        const gradedOp = THREE.MathUtils.clamp(orig.opacity + (grades.alphaMap.brightness ?? 0) * 0.85, 0.05, 1);
        mat.opacity = gradedOp * itemOpacity;
        mat.transparent = mat.opacity < 0.99 || orig.transparent;
      } else {
        mat.opacity = orig.opacity * itemOpacity;
        mat.transparent = mat.opacity < 0.99 || orig.transparent;
      }
      mat.needsUpdate = true;
    });
  });
}

function resolveCharacterBoneNode(
  entry: { group: THREE.Group; runtime?: StudioActorRuntime },
  role: RigBoneRole
): THREE.Object3D | null {
  const viaRig = entry.runtime?.instance.proceduralRig?.getRoleBoneNode(role);
  if (viaRig) return viaRig;
  const roleLower = role.toLowerCase();
  let found: THREE.Object3D | null = null;
  entry.group.traverse((obj) => {
    if (found) return;
    if (obj.name && obj.name.toLowerCase() === roleLower) {
      found = obj;
    }
  });
  return found;
}

const PUPPET_ROLE_FALLBACKS: Partial<Record<RigBoneRole, RigBoneRole[]>> = {
  leftShoulder: ['leftUpperArm'],
  rightShoulder: ['rightUpperArm'],
  chest: ['spine', 'hips'],
  neck: ['head', 'chest'],
};

function resolvePuppetPartBoneNode(
  entry: { group: THREE.Group; runtime?: StudioActorRuntime },
  role: RigBoneRole,
  allowFallback = true
): THREE.Object3D | null {
  const direct = resolveCharacterBoneNode(entry, role);
  if (direct || !allowFallback) return direct;
  const fallbacks = PUPPET_ROLE_FALLBACKS[role];
  if (fallbacks) {
    for (const fb of fallbacks) {
      const node = resolveCharacterBoneNode(entry, fb);
      if (node) return node;
    }
  }
  return null;
}

function makePinLabelSprite(letter: string, bgColor: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64);
    ctx.beginPath();
    ctx.arc(32, 32, 26, 0, Math.PI * 2);
    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letter, 32, 34);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.14, 0.14, 0.14);
  sprite.renderOrder = 998;
  return sprite;
}

function createPinCrossMarkerGroup(variant: 'green' | 'red'): THREE.Group {
  const colorHex = variant === 'green' ? '#22FF66' : '#FF3B4E';
  const badgeBg = variant === 'green' ? '#129A45' : '#C92032';
  const group = new THREE.Group();
  group.name = variant === 'green' ? 'StoryContactPinGreen' : 'StoryContactPinRed';

  const coreMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
    depthWrite: false,
  });
  const armMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
    depthWrite: false,
  });

  // Glowing center sphere / target puck
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 16), coreMat);
  core.renderOrder = 997;
  if (variant === 'red') core.userData.isRedPinHandle = true;
  group.add(core);

  // Outer flat orientation halo ring
  const ringGeo = new THREE.RingGeometry(0.13, 0.165, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    })
  );
  ring.renderOrder = 996;
  if (variant === 'red') ring.userData.isRedPinHandle = true;
  group.add(ring);

  // 4-arm directional cross: +Z = F (Front), -Z = B (Back), +X = L (Left), -X = R (Right)
  const fwdArm = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.014, 0.24), armMat);
  fwdArm.position.set(0, 0, 0.14);
  fwdArm.renderOrder = 996;
  group.add(fwdArm);

  const fwdTip = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.1, 10), coreMat);
  fwdTip.rotation.x = Math.PI / 2;
  fwdTip.position.set(0, 0, 0.28);
  fwdTip.renderOrder = 997;
  group.add(fwdTip);

  const backArm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.014, 0.18), armMat);
  backArm.position.set(0, 0, -0.11);
  backArm.renderOrder = 996;
  group.add(backArm);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.014, 0.022), armMat);
  leftArm.position.set(0.11, 0, 0);
  leftArm.renderOrder = 996;
  group.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.014, 0.022), armMat);
  rightArm.position.set(-0.11, 0, 0);
  rightArm.renderOrder = 996;
  group.add(rightArm);

  const lblF = makePinLabelSprite('F', badgeBg);
  lblF.position.set(0, 0.06, 0.36);
  const lblB = makePinLabelSprite('B', badgeBg);
  lblB.position.set(0, 0.06, -0.25);
  const lblL = makePinLabelSprite('L', badgeBg);
  lblL.position.set(0.25, 0.06, 0);
  const lblR = makePinLabelSprite('R', badgeBg);
  lblR.position.set(-0.25, 0.06, 0);
  group.add(lblF, lblB, lblL, lblR);

  return group;
}

function buildRibbonMeshGeometry(
  pts: [number, number, number][],
  halfWidth = 0.055,
  yOffset = 0.032
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  if (pts.length < 2) {
    geo.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    return geo;
  }
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let dx = next[0] - prev[0];
    let dz = next[2] - prev[2];
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) {
      dx = 0;
      dz = 1;
    } else {
      dx /= len;
      dz /= len;
    }
    const nx = -dz * halfWidth;
    const nz = dx * halfWidth;
    const py = pts[i][1] + yOffset;
    positions.push(pts[i][0] + nx, py, pts[i][2] + nz);
    positions.push(pts[i][0] - nx, py, pts[i][2] - nz);

    if (i > 0) {
      const base = (i - 1) * 2;
      indices.push(base, base + 2, base + 1);
      indices.push(base + 1, base + 2, base + 3);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface PinPathVisualRig {
  root: THREE.Group;
  greenCross: THREE.Group;
  redCross: THREE.Group;
  approachRing: THREE.Mesh;
  walkRibbon: THREE.Mesh;
  backupRibbon: THREE.Mesh;
  chevronsGroup: THREE.Group;
  waypointsGroup: THREE.Group;
  waypointMeshes: THREE.Mesh[];
  lastPathSig: string;
}

function createPinPathVisualRig(): PinPathVisualRig {
  const root = new THREE.Group();
  root.name = 'StoryPinPathVisualRig';
  root.visible = false;

  const greenCross = createPinCrossMarkerGroup('green');
  const redCross = createPinCrossMarkerGroup('red');

  const approachGeo = new THREE.RingGeometry(0.18, 0.24, 28);
  approachGeo.rotateX(-Math.PI / 2);
  const approachRing = new THREE.Mesh(
    approachGeo,
    new THREE.MeshBasicMaterial({
      color: '#F59E0B',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    })
  );
  approachRing.renderOrder = 994;

  const walkRibbon = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    })
  );
  walkRibbon.renderOrder = 992;

  const backupRibbon = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({
      color: '#F59E0B',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    })
  );
  backupRibbon.renderOrder = 993;

  const chevronsGroup = new THREE.Group();
  const waypointsGroup = new THREE.Group();

  root.add(
    walkRibbon,
    backupRibbon,
    chevronsGroup,
    approachRing,
    waypointsGroup,
    greenCross,
    redCross
  );

  return {
    root,
    greenCross,
    redCross,
    approachRing,
    walkRibbon,
    backupRibbon,
    chevronsGroup,
    waypointsGroup,
    waypointMeshes: [],
    lastPathSig: '',
  };
}

export const StoryViewport3D: React.FC<StoryViewport3DProps> = ({
  project,
  currentLevel,
  customAssets,
  sceneState,
  syncNonce = 0,
  selectedIds,
  transformTool,
  panMode,
  viewLocked = false,
  isPlaying,
  isPreviewMode = false,
  isAnimateMode = false,
  playhead,
  speakingTargetId,
  speakingMouth,
  speakingMeta = null,
  draggingAssetRef,
  viewportActionsRef,
  initialCameraPose = null,
  onConsumeInitialCameraPose,
  onCameraPoseChange,
  onSelectIds,
  onUpdateSceneItem,
  onUpdateLight,
  onUpdateLightShaft,
  onUpdateCamera,
  onCameraPoseDirtyChange,
  onUserOrbitStart,
  onStatsChange,
  viewportStats,
  selectedCharacterName,
  selectedPuppetPart,
  onSelectPuppetPart,
  onUpdatePuppetJoint,
  onBatchUpdatePuppetJoints,
  onDropAssetAt,
  onCollisionTriggered,
  activePinCharId = null,
  pinClickMode = 'none',
  selectedPinTarget = 'none',
  onSelectPinTarget,
  onUpdatePinPathPlan,
  onFinishPinClickMode,
  headPuppet,
  headPuppetCharId = null,
  onHeadPuppetViewportClick,
  previewStoryboardShot = null,
  isPreviewingStoryboardShot = false,
  previewShotProgress = 0,
  previewCompiledScene = null,
  previewShotStartNorm = 0,
  previewShotEndNorm = 1,
  springBoneDrawMode = false,
  springBoneDrawSegments = 4,
  selectedSpringChainId = null,
  selectedSpringJointIndex = null,
  springResetNonce = 0,
  onCreateSpringBoneChain,
  onSelectSpringBoneChain,
  onSelectSpringBoneJoint,
  onUpdateSpringBoneJoint,
  onCancelSpringBoneDrawMode,
  shaftDrawState = null,
  onPickShaftDrawPoint,
  onCancelShaftDraw,
  shaftHandleMode = 'whole',
  onChangeShaftHandleMode,
  onChangeTransformTool,
  onToggleSoloLight,
  onToggleLightIcons,
  onCommitHeadPuppetFrames,
  liveFaceCamOpen = false,
  liveFaceCharId = null,
  liveFaceCharName = 'Character',
  liveFacePlayheadRef,
  liveFaceCaptureRef,
  liveFaceTuning,
  liveFaceCalibration = null,
  liveFaceRecenterNonce = 0,
  onZeroLiveFaceNeutral,
  onToggleLiveFaceLowLight,
  onSetLiveFaceIsPlaying,
  onCommitLiveFaceFrames,
  onCloseLiveFaceCam,
  liveFaceReviewTake = null,
  onPlayLiveFaceReviewTake,
  onRetakeLiveFaceTake,
  onDismissLiveFaceReviewTake,
  storyAnimPreview = null,
  storyMixPreview = null,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const syncSize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setViewportSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stateRef = useRef({
    project,
    currentLevel,
    customAssets,
    sceneState,
    selectedIds,
    transformTool,
    panMode,
    viewLocked,
    isPlaying,
    isPreviewMode,
    isAnimateMode,
    playhead,
    speakingTargetId,
    speakingMouth,
    speakingMeta,
    selectedPuppetPart,
    onSelectPuppetPart,
    onUpdatePuppetJoint,
    onBatchUpdatePuppetJoints,
    onSelectIds,
    onUpdateSceneItem,
    onUpdateLight,
    onUpdateLightShaft,
    onUpdateCamera,
    onCameraPoseDirtyChange,
    onUserOrbitStart,
    onStatsChange,
    onCameraPoseChange,
    onCollisionTriggered,
    activePinCharId,
    pinClickMode,
    selectedPinTarget,
    onSelectPinTarget,
    onUpdatePinPathPlan,
    onFinishPinClickMode,
    headPuppet,
    headPuppetCharId,
    onHeadPuppetViewportClick,
    previewStoryboardShot,
    isPreviewingStoryboardShot,
    previewShotProgress,
    previewCompiledScene,
    previewShotStartNorm,
    previewShotEndNorm,
    springBoneDrawMode,
    springBoneDrawSegments,
    selectedSpringChainId,
    selectedSpringJointIndex,
    springResetNonce,
    onCreateSpringBoneChain,
    onSelectSpringBoneChain,
    onSelectSpringBoneJoint,
    onUpdateSpringBoneJoint,
    onCancelSpringBoneDrawMode,
    shaftDrawState,
    onPickShaftDrawPoint,
    onCancelShaftDraw,
    shaftHandleMode,
    onChangeShaftHandleMode,
    onCommitHeadPuppetFrames,
    liveFaceCharId,
    liveFaceCaptureRef,
    storyAnimPreview,
    storyMixPreview,
  });

  stateRef.current = {
    project,
    currentLevel,
    customAssets,
    sceneState,
    selectedIds,
    transformTool,
    panMode,
    viewLocked,
    isPlaying,
    isPreviewMode,
    isAnimateMode,
    playhead,
    speakingTargetId,
    speakingMouth,
    speakingMeta,
    selectedPuppetPart,
    onSelectPuppetPart,
    onUpdatePuppetJoint,
    onBatchUpdatePuppetJoints,
    onSelectIds,
    onUpdateSceneItem,
    onUpdateLight,
    onUpdateLightShaft,
    onUpdateCamera,
    onCameraPoseDirtyChange,
    onUserOrbitStart,
    onStatsChange,
    onCameraPoseChange,
    onCollisionTriggered,
    activePinCharId,
    pinClickMode,
    selectedPinTarget,
    onSelectPinTarget,
    onUpdatePinPathPlan,
    onFinishPinClickMode,
    headPuppet,
    headPuppetCharId,
    onHeadPuppetViewportClick,
    previewStoryboardShot,
    isPreviewingStoryboardShot,
    previewShotProgress,
    previewCompiledScene,
    previewShotStartNorm,
    previewShotEndNorm,
    springBoneDrawMode,
    springBoneDrawSegments,
    selectedSpringChainId,
    selectedSpringJointIndex,
    springResetNonce,
    onCreateSpringBoneChain,
    onSelectSpringBoneChain,
    onSelectSpringBoneJoint,
    onUpdateSpringBoneJoint,
    onCancelSpringBoneDrawMode,
    shaftDrawState,
    onPickShaftDrawPoint,
    onCancelShaftDraw,
    shaftHandleMode,
    onChangeShaftHandleMode,
    onCommitHeadPuppetFrames,
    liveFaceCharId,
    liveFaceCaptureRef,
    storyAnimPreview,
    storyMixPreview,
  };

  const headPuppetRuntimeRef = useRef<{
    cursorNx: number;
    cursorNy: number;
    curTiltFB: number;
    curTurnLR: number;
    curTiltLR: number;
    lastMode: string;
    lastRecTime: number;
    recordedCharId: string | null;
    recordedFrames: { time: number; faceHeadPose: StoryFaceHeadPose }[];
  }>({
    cursorNx: 0,
    cursorNy: 0,
    curTiltFB: 0,
    curTurnLR: 0,
    curTiltLR: 0,
    lastMode: 'off',
    lastRecTime: -1,
    recordedCharId: null,
    recordedFrames: [],
  });

  const animPreviewClockRef = useRef<{
    presetId: string;
    lastPlaying: boolean;
    inputTimeNorm: number;
    t: number;
  }>({ presetId: '', lastPlaying: false, inputTimeNorm: 0, t: 0 });

  const mixPreviewClockRef = useRef<{
    sig: string;
    lastPlaying: boolean;
    inputTimeNorm: number;
    t: number;
  }>({ sig: '', lastPlaying: false, inputTimeNorm: 0, t: 0 });

  const stageRef = useRef<{
    renderer: WebGPURenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    transformControls: TransformControls;
    gizmoDragging: boolean;
    lastGizmoDragEndMs: number;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    groundMesh: THREE.Mesh;
    groundMat: THREE.MeshStandardMaterial;
    gridHelper: THREE.GridHelper;
    originMarker: THREE.Group;
    itemsContainer: THREE.Group;
    lightsContainer: THREE.Group;
    camerasContainer: THREE.Group;
    worldContainer: THREE.Group;
    worldEntitiesContainer: THREE.Group;
    worldHandles: IslandSceneHandles | null;
    itemGroups: Map<
      string,
      {
        group: THREE.Group;
        kind: 'character' | 'object' | 'audio' | 'fx';
        runtime?: StudioActorRuntime;
        fxRuntimes?: Map<string, FxEmitterRuntime>;
        sig: string;
        rigSig?: string;
        animSig?: string;
        restBonePositions: Map<string, THREE.Vector3>;
        standingHipsLocalY?: number;
        lastMatSig: string;
      }
    >;
    secondaryStates: Map<
      string,
      {
        prevPos: THREE.Vector3;
        vel: THREE.Vector3;
        springEuler: THREE.Vector3;
        initialized: boolean;
      }
    >;
    collisionCooldowns: Map<string, number>;
    lookFollowStates: Map<
      string,
      {
        torsoYaw: number;
        torsoPitch: number;
        torsoRoll: number;
      }
    >;
    lightGroups: Map<
      string,
      {
        group: THREE.Group;
        light: THREE.DirectionalLight | THREE.PointLight;
        bulbMat: THREE.MeshBasicMaterial;
        ringMat: THREE.MeshBasicMaterial;
        fixtureVisuals: THREE.Group;
        kind: 'directional' | 'point';
      }
    >;
    cameraGroups: Map<string, THREE.Group>;
    selectionBox: THREE.BoxHelper;
    jointIndicator: THREE.Group;
    boneProxy: THREE.Object3D;
    shaftProxy: THREE.Object3D;
    pinRig: PinPathVisualRig;
    camGoalPos: THREE.Vector3 | null;
    camGoalTarget: THREE.Vector3 | null;
    camGoalDist: number | null;
    postPipeline: PostProcessingPipeline | null;
    stageVolAtmo: VolumetricAtmosphereSystem | null;
    stageWeather: GpuComputeWeatherSystem | null;
    volumetricLightRig: StoryVolumetricLightRig | null;
    customShaftRig: StoryCustomShaftRig | null;
    isSoftwareGl: boolean;
    rendererReady: boolean;
    syncModKeys: (ctrlHeld: boolean) => void;
    activeCameraIdApplied: string;
    controlsDragging: boolean;
    userAdjustedCamOverride: { cameraId: string; playhead: number } | null;
    lastSelfWrittenCamPoseSig: string | null;
    applyingTimelineCam: boolean;
    lastCameraPoseDirty: boolean;
    offlineRenderBusy: boolean;
    offlinePlayheadNorm: number | null;
    offlineElapsedSec: number | null;
    offlineAllowBreath: boolean;
    liveGrassScale: number;
    springOverlay: SpringBoneOverlayManager | null;
    executeOfflineFrame: ((dtSec: number, allowBreath: boolean) => void) | null;
  } | null>(null);

  const focusObjectOrId = (targetId?: string) => {
    const refs = stageRef.current;
    if (!refs || stateRef.current.viewLocked) return;
    const id = targetId ?? stateRef.current.selectedIds[0];
    let targetPos = new THREE.Vector3(0, 0.85, 0);
    let focusDist = 5.4;

    if (id) {
      const itemEntry = refs.itemGroups.get(id);
      const lightEntry = refs.lightGroups.get(id);
      const camGroup = refs.cameraGroups.get(id);
      const targetObj = itemEntry?.group ?? lightEntry?.group ?? camGroup;
      if (targetObj) {
        targetObj.updateMatrixWorld(true);
        _box.setFromObject(targetObj);
        if (!_box.isEmpty()) {
          _box.getCenter(_boxCenter);
          _box.getSize(_boxSize);
          targetPos.copy(_boxCenter);
          focusDist = THREE.MathUtils.clamp(
            Math.max(_boxSize.x, _boxSize.y, _boxSize.z) * 2.4,
            2.2,
            16
          );
        } else {
          targetPos.copy(targetObj.position);
        }
      } else {
        const shaftDef = (stateRef.current.sceneState.lightShafts ?? []).find((s) => s.id === id);
        if (shaftDef) {
          const ep = refs.customShaftRig?.getShaftEndpoints(id);
          if (ep) {
            targetPos.copy(ep.start).lerp(ep.end, 0.25);
            const len = ep.start.distanceTo(ep.end);
            focusDist = THREE.MathUtils.clamp(len * 0.72, 3.6, 12);
          } else {
            _shaftStart.set(shaftDef.targetPos[0], shaftDef.targetPos[1], shaftDef.targetPos[2]);
            _shaftEnd.set(shaftDef.sourcePos[0], shaftDef.sourcePos[1], shaftDef.sourcePos[2]);
            targetPos.copy(_shaftStart).lerp(_shaftEnd, 0.25);
            focusDist = THREE.MathUtils.clamp(_shaftStart.distanceTo(_shaftEnd) * 0.72, 3.6, 12);
          }
        }
      }
    }

    _arcDir.subVectors(refs.camera.position, refs.controls.target);
    if (_arcDir.lengthSq() < 1e-4) _arcDir.set(0.55, 0.42, 0.85);
    _arcDir.normalize().multiplyScalar(focusDist);
    refs.camGoalTarget = targetPos;
    refs.camGoalPos = targetPos.clone().add(_arcDir);
    refs.camGoalDist = focusDist;
  };

  // Sync imperative viewport actions
  useEffect(() => {
    viewportActionsRef.current = {
      snapViewAngle: (angle: StoryViewAngle) => {
        const refs = stageRef.current;
        if (!refs) return;
        // Clear any leftover OrbitControls damping delta so it cannot pull back against the view snap
        const prevDamp = refs.controls.enableDamping;
        refs.controls.enableDamping = false;
        refs.controls.update();
        refs.controls.enableDamping = prevDamp;

        if (angle === 'H') {
          const cur = stateRef.current;
          const selectedCharId = cur.selectedIds.find((id) => {
            const it = cur.sceneState.items.find((x) => x.id === id);
            return it?.kind === 'character' && refs.itemGroups.has(id);
          });
          const fallbackChar = cur.sceneState.items.find(
            (i) => i.kind === 'character' && refs.itemGroups.has(i.id)
          );
          const charId = selectedCharId ?? fallbackChar?.id;
          const charEntry = charId ? refs.itemGroups.get(charId) : undefined;
          const charItem = charId
            ? cur.sceneState.items.find((i) => i.id === charId)
            : undefined;
          if (charEntry) {
            const scaleY = Math.max(0.35, charItem?.scale[1] ?? 1);
            charEntry.group.updateMatrixWorld(true);
            _box.setFromObject(charEntry.group);
            const headBone = resolveCharacterBoneNode(charEntry, 'head');
            const headTarget = new THREE.Vector3();
            if (headBone) {
              headBone.getWorldPosition(headTarget);
              // headBone sits at the neck/base of the skull; lift target toward the center of the head
              headTarget.y += 0.18 * scaleY;
              if (!_box.isEmpty()) {
                headTarget.y = Math.max(headTarget.y, _box.max.y - 0.2 * scaleY);
              }
            } else if (!_box.isEmpty()) {
              headTarget.set(
                (_box.min.x + _box.max.x) * 0.5,
                _box.max.y - 0.22 * scaleY,
                (_box.min.z + _box.max.z) * 0.5
              );
            } else {
              headTarget.copy(charEntry.group.position);
              headTarget.y += 1.62 * scaleY;
            }
            const fwd = new THREE.Vector3(0, 0, 1)
              .applyQuaternion(charEntry.group.quaternion)
              .setY(0);
            if (fwd.lengthSq() < 1e-5) fwd.set(0, 0, 1);
            fwd.normalize();
            const headDist = 1.45 * scaleY;
            refs.camGoalTarget = headTarget;
            refs.camGoalPos = new THREE.Vector3(
              headTarget.x + fwd.x * headDist,
              headTarget.y + 0.06 * scaleY,
              headTarget.z + fwd.z * headDist
            );
            refs.camGoalDist = headDist;
            return;
          }
        }

        const target = refs.controls.target.clone();
        const dist = Math.max(1.4, refs.camera.position.distanceTo(target));
        let gx = 0;
        let gy = 0;
        let gz = 0;
        if (angle === 'F') {
          gz = dist;
        } else if (angle === 'B') {
          gz = -dist;
        } else if (angle === 'L') {
          gx = -dist;
        } else if (angle === 'R') {
          gx = dist;
        } else {
          const tiltZ = dist * 0.02;
          gy = Math.sqrt(Math.max(1e-4, dist * dist - tiltZ * tiltZ));
          gz = tiltZ;
        }
        refs.camGoalTarget = target;
        refs.camGoalPos = new THREE.Vector3(target.x + gx, target.y + gy, target.z + gz);
        refs.camGoalDist = dist;
      },
      focusSelected: () => focusObjectOrId(),
      focusTarget: (targetId: string) => focusObjectOrId(targetId),
      getItemWorldTransform: (itemId: string) => {
        const refs = stageRef.current;
        if (!refs) return null;
        const entry = refs.itemGroups.get(itemId);
        if (!entry) return null;
        entry.group.updateMatrixWorld(true);
        const wPos = new THREE.Vector3();
        const wQuat = new THREE.Quaternion();
        const wScale = new THREE.Vector3();
        entry.group.matrixWorld.decompose(wPos, wQuat, wScale);
        const wEuler = new THREE.Euler().setFromQuaternion(wQuat, 'XYZ');

        // Derive horizontal throw forward direction from parent character if attached, else from item itself
        const cur = stateRef.current;
        const item = cur.sceneState.items.find((i) => i.id === itemId);
        const att = item ? evaluateItemAttachmentAtTime(item, cur.playhead) : null;
        const parentEntry = att?.parentItemId ? refs.itemGroups.get(att.parentItemId) : null;
        const refQuat = parentEntry ? parentEntry.group.quaternion : wQuat;
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(refQuat).setY(0);
        if (fwd.lengthSq() < 1e-5) fwd.set(0, 0, 1);
        fwd.normalize();

        return {
          position: [
            Number(wPos.x.toFixed(3)),
            Number(wPos.y.toFixed(3)),
            Number(wPos.z.toFixed(3)),
          ],
          rotationDeg: [
            Number(THREE.MathUtils.radToDeg(wEuler.x).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(wEuler.y).toFixed(1)),
            Number(THREE.MathUtils.radToDeg(wEuler.z).toFixed(1)),
          ],
          scale: [
            Math.max(0.05, Number(wScale.x.toFixed(2))),
            Math.max(0.05, Number(wScale.y.toFixed(2))),
            Math.max(0.05, Number(wScale.z.toFixed(2))),
          ],
          forwardXZ: [Number(fwd.x.toFixed(3)), Number(fwd.z.toFixed(3))],
        };
      },
      frameCameraPreset: (preset: StoryCameraFramingPreset, fov?: number) => {
        const refs = stageRef.current;
        if (!refs || stateRef.current.viewLocked) return;
        const cur = stateRef.current;
        const selectedItemId = cur.selectedIds.find((id) => refs.itemGroups.has(id));
        const fallbackChar = cur.sceneState.items.find((i) => i.kind === 'character');
        const anchorEntry =
          (selectedItemId ? refs.itemGroups.get(selectedItemId) : undefined) ??
          (fallbackChar ? refs.itemGroups.get(fallbackChar.id) : undefined);

        const basePos = anchorEntry ? anchorEntry.group.position.clone() : new THREE.Vector3(0, 0, 0);
        const target = basePos.clone();
        let offset: THREE.Vector3;

        if (preset === 'establishing') {
          target.y += 1.0;
          offset = new THREE.Vector3(4.8, 3.2, 8.8);
        } else if (preset === 'wide') {
          target.y += 0.9;
          offset = new THREE.Vector3(3.2, 2.1, 6.2);
        } else if (preset === 'medium') {
          target.y += 1.05;
          offset = new THREE.Vector3(1.1, 0.45, 3.2);
        } else if (preset === 'mcu') {
          target.y += 1.38;
          offset = new THREE.Vector3(0.45, 0.14, 2.15);
        } else if (preset === 'closeup') {
          target.y += 1.48;
          offset = new THREE.Vector3(0.28, 0.08, 1.38);
        } else if (preset === 'extremeCloseup') {
          target.y += 1.5;
          offset = new THREE.Vector3(0.14, 0.04, 0.95);
        } else {
          // lowAngle
          target.y += 1.15;
          offset = new THREE.Vector3(1.25, -0.78, 2.95);
        }

        if (typeof fov === 'number') {
          refs.camera.fov = fov;
          refs.camera.updateProjectionMatrix();
        }
        refs.camGoalTarget = target;
        refs.camGoalPos = target.clone().add(offset);
        refs.camGoalDist = offset.length();
      },
      setActiveFov: (fov: number) => {
        const refs = stageRef.current;
        if (!refs) return;
        refs.camera.fov = fov;
        refs.camera.updateProjectionMatrix();
      },
      zoomBy: (factor: number) => {
        const refs = stageRef.current;
        if (!refs || stateRef.current.viewLocked) return;
        const target = refs.controls.target.clone();
        _arcDir.subVectors(refs.camera.position, target);
        const curDist = Math.max(0.8, _arcDir.length());
        const nextDist = THREE.MathUtils.clamp(curDist * factor, 1.0, 90);
        _arcDir.normalize().multiplyScalar(nextDist);
        refs.camGoalTarget = target;
        refs.camGoalPos = target.clone().add(_arcDir);
        refs.camGoalDist = nextDist;
      },
      getCameraPose: () => {
        const refs = stageRef.current;
        if (!refs) return null;
        return {
          position: [
            Number(refs.camera.position.x.toFixed(2)),
            Number(refs.camera.position.y.toFixed(2)),
            Number(refs.camera.position.z.toFixed(2)),
          ],
          target: [
            Number(refs.controls.target.x.toFixed(2)),
            Number(refs.controls.target.y.toFixed(2)),
            Number(refs.controls.target.z.toFixed(2)),
          ],
          fov: Math.round(refs.camera.fov),
        };
      },
      clearCameraPoseOverride: () => {
        const refs = stageRef.current;
        if (!refs) return;
        refs.userAdjustedCamOverride = null;
        if (refs.lastCameraPoseDirty) {
          refs.lastCameraPoseDirty = false;
          stateRef.current.onCameraPoseDirtyChange?.(false);
        }
      },
      measureItemBounds: (itemId: string) => {
        const refs = stageRef.current;
        if (!refs) return null;
        const entry = refs.itemGroups.get(itemId);
        if (!entry) return null;
        entry.group.updateMatrixWorld(true);
        _box.setFromObject(entry.group);
        if (_box.isEmpty()) return null;
        _box.getCenter(_boxCenter);
        _box.getSize(_boxSize);
        const r2 = (n: number) => Math.round(n * 100) / 100;
        return {
          min: [r2(_box.min.x), r2(_box.min.y), r2(_box.min.z)],
          max: [r2(_box.max.x), r2(_box.max.y), r2(_box.max.z)],
          center: [r2(_boxCenter.x), r2(_boxCenter.y), r2(_boxCenter.z)],
          size: [r2(_boxSize.x), r2(_boxSize.y), r2(_boxSize.z)],
        };
      },
      inspectItemPbrMaterials: (itemId: string): StoryPbrMaterialSlot[] => {
        const refs = stageRef.current;
        const entry = refs?.itemGroups.get(itemId);
        if (!entry) return [];
        const allMats: THREE.MeshStandardMaterial[] = [];
        const bySlot = new Map<string, { label: string; mats: THREE.MeshStandardMaterial[] }>();
        let idx = 0;
        entry.group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.material) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const rawMat of mats) {
            const mat = rawMat as THREE.MeshStandardMaterial;
            if (!mat || typeof mat !== 'object') continue;
            idx += 1;
            allMats.push(mat);
            const info = resolveMaterialSlotKeyAndLabel(mat, mesh, idx);
            const key = (mat.userData.__storyMatKey as string) || info.key;
            mat.userData.__storyMatKey = key;
            const existing = bySlot.get(key);
            if (existing) {
              if (!existing.mats.includes(mat)) existing.mats.push(mat);
            } else {
              bySlot.set(key, { label: info.label, mats: [mat] });
            }
          }
        });
        const slots: StoryPbrMaterialSlot[] = [
          {
            key: '__all__',
            label: `All Parts (${bySlot.size})`,
            channels: buildChannelPreviewsForMaterials(allMats),
          },
        ];
        bySlot.forEach((val, key) => {
          slots.push({
            key,
            label: val.label,
            channels: buildChannelPreviewsForMaterials(val.mats),
          });
        });
        return slots;
      },
      inspectItemPbrChannels: (itemId: string): StoryPbrChannelPreview[] => {
        const refs = stageRef.current;
        const entry = refs?.itemGroups.get(itemId);
        if (!entry) {
          return PBR_CHANNEL_DEFS.map((d) => ({
            id: d.id,
            label: d.label,
            hasTexture: false,
          }));
        }
        const firstMatByChannel: Partial<
          Record<StoryPbrChannelId, { tex: THREE.Texture | null; mat: THREE.MeshStandardMaterial }>
        > = {};
        let fallbackMat: THREE.MeshStandardMaterial | null = null;
        entry.group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh || !mesh.material) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const rawMat of mats) {
            const mat = rawMat as THREE.MeshStandardMaterial;
            if (!mat || typeof mat !== 'object') continue;
            if (!fallbackMat) fallbackMat = mat;
            const origMaps = (mat.userData.__storyOrig as { maps?: Record<StoryPbrChannelId, THREE.Texture | null> } | undefined)?.maps;
            for (const ch of PBR_CHANNEL_DEFS) {
              if (firstMatByChannel[ch.id]?.tex) continue;
              const tex = origMaps?.[ch.id] ?? ((mat as unknown as Record<string, THREE.Texture | null>)[ch.id] ?? null);
              if (tex) {
                firstMatByChannel[ch.id] = { tex, mat };
              }
            }
          }
        });

        return PBR_CHANNEL_DEFS.map((ch) => {
          const found = firstMatByChannel[ch.id];
          const tex = found?.tex ?? null;
          const mat = found?.mat ?? fallbackMat;
          let thumbnailUrl: string | undefined;
          if (tex) {
            const c = drawTextureSourceToCanvas(tex, 96);
            if (c) {
              try {
                thumbnailUrl = c.toDataURL('image/png');
              } catch {
                // cross-origin canvas fallback
              }
            }
          }
          let solidHex: string | undefined;
          let valueLabel: string | undefined;
          if (mat) {
            if (ch.id === 'map' && mat.color) solidHex = `#${mat.color.getHexString()}`;
            if (ch.id === 'emissiveMap' && mat.emissive) solidHex = `#${mat.emissive.getHexString()}`;
            if (ch.id === 'roughnessMap' && typeof mat.roughness === 'number') {
              valueLabel = `Rough ${mat.roughness.toFixed(2)}`;
            }
            if (ch.id === 'metalnessMap' && typeof mat.metalness === 'number') {
              valueLabel = `Metal ${mat.metalness.toFixed(2)}`;
            }
            if (ch.id === 'alphaMap' && typeof mat.opacity === 'number') {
              valueLabel = `Alpha ${mat.opacity.toFixed(2)}`;
            }
          }
          return {
            id: ch.id,
            label: ch.label,
            hasTexture: Boolean(tex),
            thumbnailUrl,
            solidHex,
            valueLabel,
          };
        });
      },
      getSurfaceHeightBelow: (x: number, z: number, startY = 20, excludeItemId?: string) => {
        const refs = stageRef.current;
        if (!refs) return 0;
        const cur = stateRef.current;
        const hasImportedWorld = Boolean(cur.sceneState.worldImported && cur.currentLevel);
        const analyticalTerrainY = hasImportedWorld
          ? sampleStoryWorldGroundY(cur.currentLevel, x, z)
          : 0;
        const effectiveStartY = hasImportedWorld
          ? Math.max(startY, analyticalTerrainY + 35)
          : startY;

        _downRayOrigin.set(x, effectiveStartY, z);
        _downRaycaster.set(_downRayOrigin, _downRayDir);
        _downRaycaster.far = Math.max(20, effectiveStartY - analyticalTerrainY + 40);
        _downRayTargets.length = 0;

        if (hasImportedWorld && (refs.worldHandles?.terrainMesh || refs.worldHandles?.group)) {
          _downRayTargets.push(refs.worldHandles.terrainMesh ?? refs.worldHandles.group);
        }
        const excludedIds = new Set<string>();
        if (excludeItemId) {
          excludedIds.add(excludeItemId);
          for (const it of cur.sceneState.items) {
            if (it.parentItemId === excludeItemId) excludedIds.add(it.id);
          }
        }
        refs.itemGroups.forEach((entry, id) => {
          if (!excludedIds.has(id) && entry.group.visible && entry.kind === 'object') {
            _downRayTargets.push(entry.group);
          }
        });

        let bestY = hasImportedWorld ? analyticalTerrainY : 0;
        if (_downRayTargets.length > 0) {
          const hits = _downRaycaster.intersectObjects(_downRayTargets, true);
          for (let i = 0; i < hits.length; i++) {
            const hy = hits[i].point.y;
            if (Number.isFinite(hy) && hy > bestY) {
              bestY = hy;
            }
          }
        }
        _downRayTargets.length = 0;
        const clampedY = hasImportedWorld ? bestY : Math.max(0, bestY);
        return Math.round(clampedY * 100) / 100;
      },
      measureCharacterPinMetrics: (charId: string): CharacterPinMetrics => {
        const refs = stageRef.current;
        if (!refs) return { ...DEFAULT_CHARACTER_PIN_METRICS };
        const entry = refs.itemGroups.get(charId);
        if (!entry || entry.kind !== 'character') return { ...DEFAULT_CHARACTER_PIN_METRICS };
        const scaleY = Math.max(0.2, Math.abs(entry.group.scale.y || 1));
        const scaleZ = Math.max(0.2, Math.abs(entry.group.scale.z || 1));
        const baseHipsY =
          typeof entry.standingHipsLocalY === 'number' && entry.standingHipsLocalY > 0.15
            ? entry.standingHipsLocalY
            : (entry.runtime?.boundsSize.y ?? 1.72) * 0.48;
        const standingHipsY = Number((baseHipsY * scaleY).toFixed(3));
        const legLen = entry.runtime?.instance.getMeasuredLegLengthMeters?.() ?? 0.78;
        return {
          standingHipsY,
          standingButtLocal: [
            0,
            Number((standingHipsY * 0.91).toFixed(3)),
            Number((-0.09 * scaleZ).toFixed(3)),
          ],
          sittingButtLocal: [
            0,
            Number(Math.max(0.035, standingHipsY * 0.145).toFixed(3)),
            Number((-0.025 * scaleZ).toFixed(3)),
          ],
          legLengthMeters: Number(legLen.toFixed(3)),
          scaleY,
        };
      },
      computeAutoGroundOffsetY: (
        charId: string,
        preset: CustomMotionPreset,
        cal?: MotionImportCalibration | null
      ): number | null => {
        const refs = stageRef.current;
        if (!refs) return null;
        const entry = refs.itemGroups.get(charId);
        const inst = entry?.runtime?.instance;
        if (!entry || entry.kind !== 'character' || !inst?.computeAutoGroundOffsetY) return null;
        return inst.computeAutoGroundOffsetY(preset, cal ?? null);
      },
      bakeMixedMotionPreset: (
        charId: string,
        mixConfig: MotionMixConfig,
        opts: { id: string; name: string; category: MotionLibraryCategory; loop: boolean }
      ): CustomMotionPreset | null => {
        const refs = stageRef.current;
        if (!refs) return null;
        const entry = refs.itemGroups.get(charId);
        const inst = entry?.runtime?.instance;
        if (!entry || entry.kind !== 'character' || !inst?.bakeMixedMotionPreset) return null;
        return inst.bakeMixedMotionPreset(mixConfig, opts);
      },
      captureThumbnail: () => {
        const refs = stageRef.current;
        if (!refs) return null;
        try {
          refs.renderer.render(refs.scene, refs.camera);
          const srcCanvas = refs.renderer.domElement;
          const thumbW = 240;
          const thumbH = 135;
          const off = document.createElement('canvas');
          off.width = thumbW;
          off.height = thumbH;
          const ctx2d = off.getContext('2d');
          if (!ctx2d) return null;
          ctx2d.drawImage(srcCanvas, 0, 0, thumbW, thumbH);
          return off.toDataURL('image/jpeg', 0.72);
        } catch {
          return null;
        }
      },
      beginOfflineRenderSession: (settings) => {
        const refs = stageRef.current;
        if (!refs || !refs.rendererReady || !refs.executeOfflineFrame) return null;
        if (refs.offlineRenderBusy) return null;

        const rendererAny = refs.renderer as unknown as {
          backend?: { device?: { limits?: { maxTextureDimension2D?: number } } };
          getContext?: () => WebGL2RenderingContext | WebGLRenderingContext | null;
        };
        let maxTex = 3840;
        const wgpuMax = rendererAny.backend?.device?.limits?.maxTextureDimension2D;
        if (typeof wgpuMax === 'number' && Number.isFinite(wgpuMax) && wgpuMax > 0) {
          maxTex = Math.min(4096, wgpuMax);
        } else {
          try {
            const gl = rendererAny.getContext?.();
            if (gl && typeof gl.getParameter === 'function') {
              const glMax = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
              if (Number.isFinite(glMax) && glMax > 0) {
                maxTex = Math.min(4096, glMax);
              }
            }
          } catch {
            // keep default cap
          }
        }

        const prevSize = new THREE.Vector2();
        refs.renderer.getSize(prevSize);
        const prevPixelRatio = refs.renderer.getPixelRatio();
        const prevAspect = refs.camera.aspect;
        const fallbackAspect =
          prevSize.x > 0 && prevSize.y > 0 ? prevSize.x / prevSize.y : 16 / 9;

        const targetAspect = resolveStoryFrameAspect(stateRef.current.sceneState.look);
        const dims = computeStoryExportDimensions(
          settings.resolution,
          targetAspect.ratio,
          fallbackAspect,
          settings.supersample,
          maxTex,
        );

        const prevGridVis = refs.gridHelper.visible;
        const prevOriginVis = refs.originMarker.visible;
        const prevSelectionVis = refs.selectionBox.visible;
        const prevJointVis = refs.jointIndicator.visible;
        const prevPinVis = refs.pinRig.root.visible;
        const prevCamContainerVis = refs.camerasContainer.visible;
        const prevSpringVis = refs.springOverlay?.rootGroup.visible ?? false;
        const prevShaftPreviewVis = refs.customShaftRig?.previewGroup.visible ?? false;
        const prevShaftHandlesVis = refs.customShaftRig?.handlesGroup.visible ?? false;
        const gizmoHelper = refs.transformControls?.getHelper?.();
        const prevGizmoVis = gizmoHelper?.visible ?? false;
        const prevFixtureVis = new Map<string, boolean>();
        refs.lightGroups.forEach((lEntry, id) => {
          prevFixtureVis.set(id, lEntry.fixtureVisuals.visible);
        });

        const hideEditorOverlays = () => {
          refs.gridHelper.visible = false;
          refs.originMarker.visible = false;
          refs.selectionBox.visible = false;
          refs.jointIndicator.visible = false;
          refs.pinRig.root.visible = false;
          refs.camerasContainer.visible = false;
          if (refs.springOverlay) refs.springOverlay.rootGroup.visible = false;
          if (refs.customShaftRig) {
            refs.customShaftRig.previewGroup.visible = false;
            refs.customShaftRig.handlesGroup.visible = false;
          }
          if (gizmoHelper) gizmoHelper.visible = false;
          refs.lightGroups.forEach((lEntry) => {
            lEntry.fixtureVisuals.visible = false;
          });
        };

        const restoreEditorOverlays = () => {
          refs.gridHelper.visible = prevGridVis;
          refs.originMarker.visible = prevOriginVis;
          refs.selectionBox.visible = prevSelectionVis;
          refs.jointIndicator.visible = prevJointVis;
          refs.pinRig.root.visible = prevPinVis;
          refs.camerasContainer.visible = prevCamContainerVis;
          if (refs.springOverlay) refs.springOverlay.rootGroup.visible = prevSpringVis;
          if (refs.customShaftRig) {
            refs.customShaftRig.previewGroup.visible = prevShaftPreviewVis;
            refs.customShaftRig.handlesGroup.visible = prevShaftHandlesVis;
          }
          if (gizmoHelper) gizmoHelper.visible = prevGizmoVis;
          refs.lightGroups.forEach((lEntry, id) => {
            const v = prevFixtureVis.get(id);
            if (typeof v === 'boolean') lEntry.fixtureVisuals.visible = v;
          });
        };

        const yieldFrame = () =>
          new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              resolve();
            };
            requestAnimationFrame(finish);
            window.setTimeout(finish, 120);
          });

        // Tiny 4x4 probe canvas detects cleared/transparent swapchain readbacks without stalling GPU
        const probeCanvas = document.createElement('canvas');
        probeCanvas.width = 4;
        probeCanvas.height = 4;
        const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
        const hasVisiblePixels = (canvas: HTMLCanvasElement): boolean => {
          if (!probeCtx || canvas.width <= 0 || canvas.height <= 0) return true;
          try {
            probeCtx.clearRect(0, 0, 4, 4);
            probeCtx.drawImage(canvas, 0, 0, 4, 4);
            const data = probeCtx.getImageData(0, 0, 4, 4).data;
            for (let i = 3; i < data.length; i += 4) {
              if (data[i] > 8) return true;
            }
            return false;
          } catch {
            return true;
          }
        };

        refs.offlineRenderBusy = true;
        try {
          refs.worldHandles?.grassSystem?.setDynamicViewScale(1.0);
          refs.camera.aspect = dims.aspect;
          refs.camera.updateProjectionMatrix();
          refs.renderer.setPixelRatio(1);
          refs.renderer.setSize(dims.internalWidth, dims.internalHeight, false);
          refs.postPipeline?.setSize(dims.internalWidth, dims.internalHeight);
        } catch (err) {
          refs.worldHandles?.grassSystem?.setDynamicViewScale(refs.liveGrassScale);
          refs.offlineRenderBusy = false;
          throw err;
        }

        let disposed = false;

        return {
          width: dims.width,
          height: dims.height,
          internalWidth: dims.internalWidth,
          internalHeight: dims.internalHeight,
          clampedByGpu: dims.clampedByGpu,
          renderFrame: async ({
            playheadNorm,
            targetCanvas,
            durationSec,
            dtSec,
            samples = 1,
            shutterSpanNorm = 0,
            warmupFrames = 0,
            allowCameraBreath = true,
          }) => {
            if (disposed || !refs.executeOfflineFrame) return;
            const ctx2d = targetCanvas.getContext('2d');
            if (!ctx2d) return;
            if (targetCanvas.width !== dims.width || targetCanvas.height !== dims.height) {
              targetCanvas.width = dims.width;
              targetCanvas.height = dims.height;
            }

            const safeSamples = Math.max(1, Math.min(4, Math.round(samples)));
            const safeWarmup = Math.max(0, Math.min(6, Math.round(warmupFrames)));
            const safeDuration = Math.max(0.25, durationSec);
            const srcCanvas = refs.renderer.domElement;

            // Warmup passes settle resized swapchain & temporal buffers (TRAA / SSGI / GTAO / shadows)
            for (let w = 0; w < safeWarmup; w++) {
              refs.offlinePlayheadNorm = playheadNorm;
              refs.offlineElapsedSec = playheadNorm * safeDuration;
              refs.offlineAllowBreath = allowCameraBreath;
              hideEditorOverlays();
              refs.executeOfflineFrame(dtSec, allowCameraBreath);
              await yieldFrame();
            }

            ctx2d.save();
            ctx2d.clearRect(0, 0, dims.width, dims.height);
            ctx2d.imageSmoothingEnabled = true;
            ctx2d.imageSmoothingQuality = 'high';
            ctx2d.globalCompositeOperation = 'source-over';

            for (let s = 0; s < safeSamples; s++) {
              const subOffset =
                safeSamples > 1 && shutterSpanNorm > 0
                  ? (s / safeSamples - 0.5) * shutterSpanNorm
                  : 0;
              const subPlayhead = Math.max(0, Math.min(1, playheadNorm + subOffset));
              refs.offlinePlayheadNorm = subPlayhead;
              refs.offlineElapsedSec = subPlayhead * safeDuration;
              refs.offlineAllowBreath = allowCameraBreath;
              hideEditorOverlays();
              refs.executeOfflineFrame(dtSec / safeSamples, allowCameraBreath);

              // CRITICAL: Copy synchronously in the same JS turn BEFORE any await,
              // otherwise WebGPU swapchain / WebGL (preserveDrawingBuffer: false) clears the buffer.
              ctx2d.globalAlpha = s === 0 ? 1 : 1 / (s + 1);
              ctx2d.drawImage(srcCanvas, 0, 0, dims.width, dims.height);

              // If the post-processing draw produced an empty transparent frame, retry with direct render
              if (s === 0 && !hasVisiblePixels(targetCanvas)) {
                try {
                  if (refs.renderer.getRenderTarget() !== null) {
                    refs.renderer.setRenderTarget(null);
                  }
                  if (refs.renderer.getMRT() !== null) {
                    refs.renderer.setMRT(null);
                  }
                  hideEditorOverlays();
                  refs.renderer.render(refs.scene, refs.camera);
                  ctx2d.globalAlpha = 1;
                  ctx2d.clearRect(0, 0, dims.width, dims.height);
                  ctx2d.drawImage(srcCanvas, 0, 0, dims.width, dims.height);
                } catch {
                  // handled by caller visibility check
                }
              }

              if (s + 1 < safeSamples) {
                await yieldFrame();
              }
            }

            ctx2d.restore();
          },
          dispose: () => {
            if (disposed) return;
            disposed = true;
            try {
              refs.offlinePlayheadNorm = null;
              refs.offlineElapsedSec = null;
              refs.offlineAllowBreath = false;
              restoreEditorOverlays();
              const restoreW = Math.max(1, Math.round(prevSize.x));
              const restoreH = Math.max(1, Math.round(prevSize.y));
              refs.camera.aspect = prevAspect;
              refs.camera.updateProjectionMatrix();
              refs.renderer.setPixelRatio(prevPixelRatio);
              refs.renderer.setSize(restoreW, restoreH, false);
              refs.postPipeline?.setSize(restoreW, restoreH);
              refs.worldHandles?.grassSystem?.setDynamicViewScale(refs.liveGrassScale);
            } finally {
              refs.offlineRenderBusy = false;
            }
          },
        };
      },
      renderCinemaStill: async (settings, playheadNorm) => {
        const refs = stageRef.current;
        if (!refs || !refs.rendererReady || !refs.executeOfflineFrame) return null;

        // Wait briefly if post-processing is currently mid-compile so resize applies immediately
        let waits = 0;
        while (refs.postPipeline?.isPrecompiling() && waits < 18) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 32));
          waits++;
        }

        const startMs = performance.now();
        const actions = viewportActionsRef.current;
        const session = actions?.beginOfflineRenderSession(settings);
        if (!session) return null;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = session.width;
        outCanvas.height = session.height;
        const durationSec = Math.max(0.25, stateRef.current.sceneState.duration || 5);
        try {
          await session.renderFrame({
            playheadNorm: Math.max(0, Math.min(1, playheadNorm)),
            targetCanvas: outCanvas,
            durationSec,
            dtSec: 1 / Math.max(24, settings.fps),
            samples: 1,
            shutterSpanNorm: 0,
            warmupFrames: Math.max(1, settings.stillWarmupFrames ?? 3),
            allowCameraBreath: false,
          });
          const dataUrl = outCanvas.toDataURL('image/png');
          if (!dataUrl || !dataUrl.startsWith('data:image/png')) {
            throw new Error('Could not encode preview image from renderer.');
          }
          return {
            dataUrl,
            width: session.width,
            height: session.height,
            internalWidth: session.internalWidth,
            internalHeight: session.internalHeight,
            renderMs: Math.round(performance.now() - startMs),
            supersample: settings.supersample,
            samples: 1,
            capturedAt: Date.now(),
            playheadSec: Math.max(0, Math.min(1, playheadNorm)) * durationSec,
          };
        } finally {
          session.dispose();
        }
      },
    };
    return () => {
      viewportActionsRef.current = null;
    };
  }, [viewportActionsRef]);

  // Mount Three.js Viewfinder Stage
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0A1F13');
    let envTex: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 520),
      0.1,
      450
    );
    camera.position.set(4.8, 3.2, 6.2);

    const hemiLight = new THREE.HemisphereLight('#E3F7E9', '#0B1E13', 0.95);
    const rimLight = new THREE.DirectionalLight('#F3C454', 0.45);
    rimLight.position.set(-6, 4.5, -5.5);
    scene.add(hemiLight, rimLight);

    const groundGeo = new THREE.CircleGeometry(65, 64);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#0E2819',
      roughness: 0.94,
      metalness: 0.04,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = -0.01;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const gridHelper = new THREE.GridHelper(60, 60, '#E7D26A', '#E7D26A');
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m, idx) => {
      m.transparent = true;
      m.opacity = idx === 0 ? 0.24 : 0.11;
    });
    gridHelper.position.y = 0.004;
    scene.add(gridHelper);

    const originMarker = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.14, 0.18, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#F3C454',
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
      })
    );
    ringMesh.position.y = 0.008;
    originMarker.add(ringMesh);
    scene.add(originMarker);

    const worldContainer = new THREE.Group();
    const worldEntitiesContainer = new THREE.Group();
    const itemsContainer = new THREE.Group();
    const lightsContainer = new THREE.Group();
    const camerasContainer = new THREE.Group();
    scene.add(
      worldContainer,
      worldEntitiesContainer,
      itemsContainer,
      lightsContainer,
      camerasContainer
    );

    const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), '#F3C454');
    selectionBox.visible = false;
    scene.add(selectionBox);

    const jointIndicator = new THREE.Group();
    jointIndicator.name = 'StoryPuppetJointIndicator';

    // Tiny solid bright green dot so it marks the active joint without obscuring the body part
    const jointCoreMat = new THREE.MeshBasicMaterial({
      color: '#22FF66',
      depthTest: false,
      depthWrite: false,
    });
    const jointCoreMesh = new THREE.Mesh(new THREE.SphereGeometry(0.011, 12, 12), jointCoreMat);
    jointCoreMesh.renderOrder = 999;
    jointIndicator.add(jointCoreMesh);

    jointIndicator.visible = false;
    scene.add(jointIndicator);

    const boneProxy = new THREE.Object3D();
    boneProxy.name = 'StoryPuppetBoneProxy';
    boneProxy.userData.isBoneProxy = true;
    scene.add(boneProxy);

    const shaftProxy = new THREE.Object3D();
    shaftProxy.name = 'StoryLightShaftProxy';
    shaftProxy.userData.isShaftProxy = true;
    scene.add(shaftProxy);
    let shaftDragStart: {
      shaftId: string;
      handleMode: ShaftHandlePart;
      mode: 'translate' | 'rotate';
      startProxyPos: THREE.Vector3;
      startProxyQuat: THREE.Quaternion;
      startTarget: [number, number, number];
      startSource: [number, number, number];
      startAnchorOffset: [number, number, number];
      startVec: THREE.Vector3;
    } | null = null;

    const pinRig = createPinPathVisualRig();
    scene.add(pinRig.root);

    const springOverlay = new SpringBoneOverlayManager();
    scene.add(springOverlay.rootGroup);
    const springDrawer = new SpringBoneDrawer();
    const springJointProxy = new THREE.Object3D();
    springJointProxy.name = 'StorySpringJointProxy';
    springJointProxy.userData.isSpringJointProxy = true;
    scene.add(springJointProxy);
    const springRuntimes = new Map<string, SpringBoneRuntime>();
    let lastSpringResetNonce = 0;
    let lastSpringEvalPlayhead = -1;
    let springSelectedJointIdx: number | null = null;
    let springSelectedCharId: string | null = null;
    let springHoveredHandle: { charId: string; chainId: string; jointIndex: number } | null = null;
    let lastSpringHoverCheckMs = 0;
    let springJointDragState: {
      charId: string;
      chainId: string;
      jointIndex: number;
      dragPlane: THREE.Plane;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    } | null = null;
    const _springInvMat = new THREE.Matrix4();
    const _springChainToWorld = new THREE.Matrix4();
    const _springHitPt = new THREE.Vector3();
    const _springCamDir = new THREE.Vector3();
    const _springScaleVec = new THREE.Vector3();

    let transformControls!: TransformControls;
    let controls!: OrbitControls;

    const stageVolAtmo = new VolumetricAtmosphereSystem(_storyAtmoStubLevel, isSoftwareGl);
    stageVolAtmo.group.visible = false;
    scene.add(stageVolAtmo.group);

    const stageWeather = new GpuComputeWeatherSystem(isSoftwareGl ? 650 : 1500);
    stageWeather.group.visible = false;
    scene.add(stageWeather.group);

    const volumetricLightRig = new StoryVolumetricLightRig();
    scene.add(volumetricLightRig.group);

    const customShaftRig = new StoryCustomShaftRig();
    scene.add(customShaftRig.group);

    const cinemaEnvRig = new StoryCinemaEnvironmentRig();
    const canopyGoboRig = new StoryCanopyGoboRig();
    scene.add(canopyGoboRig.group);

    const refs = {
      renderer,
      scene,
      camera,
      controls,
      transformControls,
      jointIndicator,
      boneProxy,
      shaftProxy,
      pinRig,
      gizmoDragging: false,
      lastGizmoDragEndMs: 0,
      hemiLight,
      rimLight,
      groundMesh,
      groundMat,
      gridHelper,
      originMarker,
      itemsContainer,
      lightsContainer,
      camerasContainer,
      worldContainer,
      worldEntitiesContainer,
      worldHandles: null as IslandSceneHandles | null,
      itemGroups: new Map<
        string,
        {
          group: THREE.Group;
          kind: 'character' | 'object' | 'audio' | 'fx';
          runtime?: StudioActorRuntime;
          fxRuntimes?: Map<string, FxEmitterRuntime>;
          sig: string;
          rigSig?: string;
          animSig?: string;
          restBonePositions: Map<string, THREE.Vector3>;
          standingHipsLocalY?: number;
          lastMatSig: string;
        }
      >(),
      secondaryStates: new Map<
        string,
        {
          prevPos: THREE.Vector3;
          vel: THREE.Vector3;
          springEuler: THREE.Vector3;
          initialized: boolean;
        }
      >(),
      collisionCooldowns: new Map<string, number>(),
      lookFollowStates: new Map<
        string,
        {
          torsoYaw: number;
          torsoPitch: number;
          torsoRoll: number;
        }
      >(),
      dialogueTrackCache: new Map<
        string,
        { sig: string; track: StoryDialoguePerformanceTrack }
      >(),
      lightGroups: new Map<
        string,
        {
          group: THREE.Group;
          light: THREE.DirectionalLight | THREE.PointLight;
          bulbMat: THREE.MeshBasicMaterial;
          ringMat: THREE.MeshBasicMaterial;
          fixtureVisuals: THREE.Group;
          kind: 'directional' | 'point';
        }
      >(),
      cameraGroups: new Map<string, THREE.Group>(),
      selectionBox,
      camGoalPos: null as THREE.Vector3 | null,
      camGoalTarget: null as THREE.Vector3 | null,
      camGoalDist: null as number | null,
      postPipeline: null as PostProcessingPipeline | null,
      stageVolAtmo: stageVolAtmo as VolumetricAtmosphereSystem | null,
      stageWeather: stageWeather as GpuComputeWeatherSystem | null,
      volumetricLightRig: volumetricLightRig as StoryVolumetricLightRig | null,
      customShaftRig: customShaftRig as StoryCustomShaftRig | null,
      cinemaEnvRig: cinemaEnvRig as StoryCinemaEnvironmentRig | null,
      canopyGoboRig: canopyGoboRig as StoryCanopyGoboRig | null,
      isSoftwareGl,
      rendererReady: false,
      syncModKeys: (_ctrlHeld: boolean) => {},
      activeCameraIdApplied: 'studio',
      controlsDragging: false,
      userAdjustedCamOverride: null as { cameraId: string; playhead: number } | null,
      lastSelfWrittenCamPoseSig: null as string | null,
      applyingTimelineCam: false,
      lastCameraPoseDirty: false,
      offlineRenderBusy: false,
      offlinePlayheadNorm: null as number | null,
      offlineElapsedSec: null as number | null,
      offlineAllowBreath: false,
      liveGrassScale: 1.0,
      springOverlay: springOverlay as SpringBoneOverlayManager | null,
      executeOfflineFrame: null as ((dtSec: number, allowBreath: boolean) => void) | null,
    };
    stageRef.current = refs;

    let ctrlHeld = false;
    let downX = 0;
    let downY = 0;
    let wasGizmoDown = false;

    const cancelCamGoal = () => {
      refs.camGoalPos = null;
      refs.camGoalTarget = null;
      refs.camGoalDist = null;
    };

    const syncCursor = (dragging = false) => {
      const domEl = refs.renderer?.domElement;
      if (!domEl) return;
      if (stateRef.current.springBoneDrawMode) {
        domEl.style.cursor = 'crosshair';
        return;
      }
      if (springJointDragState) {
        domEl.style.cursor = 'grabbing';
        return;
      }
      if (springHoveredHandle) {
        domEl.style.cursor = 'grab';
        return;
      }
      if (stateRef.current.pinClickMode && stateRef.current.pinClickMode !== 'none') {
        domEl.style.cursor = 'crosshair';
        return;
      }
      if (stateRef.current.viewLocked) {
        domEl.style.cursor = 'default';
        return;
      }
      const activePan = stateRef.current.panMode || ctrlHeld;
      domEl.style.cursor = activePan ? (dragging ? 'grabbing' : 'grab') : 'default';
    };

    const syncModKeys = (ctrlIsHeld: boolean) => {
      ctrlHeld = ctrlIsHeld;
      if (refs.controls) {
        const locked = Boolean(stateRef.current.viewLocked);
        refs.controls.enableRotate = !locked;
        refs.controls.enablePan = !locked;
        refs.controls.enableZoom = !locked;
        refs.controls.mouseButtons.LEFT = stateRef.current.panMode
          ? THREE.MOUSE.PAN
          : THREE.MOUSE.ROTATE;
      }
      syncCursor(false);
    };
    refs.syncModKeys = syncModKeys;

    const onKeyDown = (ev: KeyboardEvent) => syncModKeys(ev.ctrlKey);
    const onKeyUp = (ev: KeyboardEvent) => syncModKeys(ev.ctrlKey);
    const onBlur = () => syncModKeys(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    type BoneDragContext = {
      charId: string;
      partId: StoryPuppetPartId;
      startProxyWorldPos: THREE.Vector3;
      startProxyCharPos: THREE.Vector3;
      startProxyWorldQuat: THREE.Quaternion;
      startCharWorldQuat: THREE.Quaternion;
      startOffsetQuat: THREE.Quaternion;
      startPose: StoryPuppetJointPose;
      charWorldInv: THREE.Matrix4;
      charWorldQuatInv: THREE.Quaternion;
      // Shoulder fallback base angles when clavicle doesn't exist
      fallbackBasePose: StoryPuppetJointPose | null;
      // Aim drag (for upper limbs / head / neck / chest)
      aimCurDirChar: THREE.Vector3 | null;
      aimStartQuat: THREE.Quaternion | null;
      // 2-bone IK drag (for hands / feet / elbows / knees)
      ikSpec: LimbIkChainSpec | null;
      ikUpperPosChar: THREE.Vector3 | null;
      ikUpperLen: number;
      ikLowerLen: number;
      ikUpperCurDirChar: THREE.Vector3 | null;
      ikLowerCurDirChar: THREE.Vector3 | null;
      ikUpperStartQuat: THREE.Quaternion | null;
      ikLowerStartQuat: THREE.Quaternion | null;
      ikPoleDirChar: THREE.Vector3 | null;
    };

    let boneDragStart: BoneDragContext | null = null;
    let dotDragState: {
      charId: string;
      partDef: (typeof STORY_PUPPET_PARTS)[number];
      startClientX: number;
      startClientY: number;
      startPose: StoryPuppetJointPose;
      moved: boolean;
      mode: 'rotate' | 'translate';
      camRight: THREE.Vector3;
      camUp: THREE.Vector3;
      worldUnitsPerPx: number;
    } | null = null;

    const round2 = (n: number) => Math.round(n * 100) / 100;
    const round1 = (n: number) => Math.round(n * 10) / 10;

    const poseToQuat = (p: StoryPuppetJointPose | undefined): THREE.Quaternion => {
      const rx = THREE.MathUtils.degToRad(p?.rxDeg ?? 0);
      const ry = THREE.MathUtils.degToRad(p?.ryDeg ?? 0);
      const rz = THREE.MathUtils.degToRad(p?.rzDeg ?? 0);
      return new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
    };

    const clampAnglesForPart = (
      partDef: (typeof STORY_PUPPET_PARTS)[number],
      rx: number,
      ry: number,
      rz: number,
      clamped: boolean
    ): { rxDeg: number; ryDeg: number; rzDeg: number } => ({
      rxDeg: clamped ? clampNum(round1(rx), partDef.limitsDeg.rx[0], partDef.limitsDeg.rx[1]) : round1(rx),
      ryDeg: clamped ? clampNum(round1(ry), partDef.limitsDeg.ry[0], partDef.limitsDeg.ry[1]) : round1(ry),
      rzDeg: clamped ? clampNum(round1(rz), partDef.limitsDeg.rz[0], partDef.limitsDeg.rz[1]) : round1(rz),
    });

    const captureBoneDragContext = (
      sceneItem: StorySceneItem,
      charEntry: { group: THREE.Group; runtime?: StudioActorRuntime },
      partDef: (typeof STORY_PUPPET_PARTS)[number]
    ): BoneDragContext => {
      charEntry.group.updateMatrixWorld(true);
      const charWorldInv = charEntry.group.matrixWorld.clone().invert();
      const charWorldQuat = new THREE.Quaternion();
      charEntry.group.getWorldQuaternion(charWorldQuat);
      const charWorldQuatInv = charWorldQuat.clone().invert();

      const startProxyWorldPos = refs.boneProxy.position.clone();
      const startProxyCharPos = startProxyWorldPos.clone().applyMatrix4(charWorldInv);
      const startProxyWorldQuat = refs.boneProxy.quaternion.clone();
      const startCharWorldQuat = charWorldQuat.clone();
      const activeLayerPose = getActiveTargetLayer(sceneItem).puppetPose;
      const startPose = { ...(activeLayerPose?.[partDef.id] ?? EMPTY_PUPPET_JOINT_POSE) };
      const startOffsetQuat = poseToQuat(startPose);

      const directNode = resolveCharacterBoneNode(charEntry, partDef.role);
      let fallbackBasePose: StoryPuppetJointPose | null = null;
      if (!directNode) {
        if (partDef.id === 'leftShoulder') {
          fallbackBasePose = { ...(activeLayerPose?.leftArm ?? EMPTY_PUPPET_JOINT_POSE) };
        } else if (partDef.id === 'rightShoulder') {
          fallbackBasePose = { ...(activeLayerPose?.rightArm ?? EMPTY_PUPPET_JOINT_POSE) };
        }
      }

      // Single-bone aim direction capture
      let aimCurDirChar: THREE.Vector3 | null = null;
      let aimStartQuat: THREE.Quaternion | null = null;
      const boneNode = resolvePuppetPartBoneNode(charEntry, partDef.role, true);
      const childRole = AIM_CHILD_ROLES[partDef.id];
      const childNode = childRole ? resolveCharacterBoneNode(charEntry, childRole) : null;
      if (boneNode) {
        const bPos = new THREE.Vector3();
        boneNode.getWorldPosition(bPos).applyMatrix4(charWorldInv);
        if (childNode && childNode !== boneNode) {
          const cPos = new THREE.Vector3();
          childNode.getWorldPosition(cPos).applyMatrix4(charWorldInv);
          const dir = cPos.sub(bPos);
          if (dir.lengthSq() > 1e-6) {
            aimCurDirChar = dir.normalize();
            aimStartQuat = poseToQuat(startPose);
          }
        } else if (partDef.id === 'head' || partDef.id === 'neck' || partDef.id === 'chest') {
          aimStartQuat = poseToQuat(startPose);
          aimCurDirChar = new THREE.Vector3(0, 1, 0).applyQuaternion(aimStartQuat).normalize();
        }
      }

      // 2-bone limb IK capture
      let ikSpec: LimbIkChainSpec | null = LIMB_IK_CHAINS[partDef.id] ?? null;
      let ikUpperPosChar: THREE.Vector3 | null = null;
      let ikUpperLen = 0.3;
      let ikLowerLen = 0.28;
      let ikUpperCurDirChar: THREE.Vector3 | null = null;
      let ikLowerCurDirChar: THREE.Vector3 | null = null;
      let ikUpperStartQuat: THREE.Quaternion | null = null;
      let ikLowerStartQuat: THREE.Quaternion | null = null;
      let ikPoleDirChar: THREE.Vector3 | null = null;

      if (ikSpec) {
        const uNode = resolveCharacterBoneNode(charEntry, ikSpec.upperRole);
        const lNode = resolveCharacterBoneNode(charEntry, ikSpec.lowerRole);
        const eNode = resolveCharacterBoneNode(charEntry, ikSpec.endRole);
        if (uNode && lNode && eNode) {
          const uPos = new THREE.Vector3();
          const lPos = new THREE.Vector3();
          const ePos = new THREE.Vector3();
          uNode.getWorldPosition(uPos).applyMatrix4(charWorldInv);
          lNode.getWorldPosition(lPos).applyMatrix4(charWorldInv);
          eNode.getWorldPosition(ePos).applyMatrix4(charWorldInv);
          const seg1 = lPos.clone().sub(uPos);
          const seg2 = ePos.clone().sub(lPos);
          if (seg1.lengthSq() > 1e-6 && seg2.lengthSq() > 1e-6) {
            ikUpperPosChar = uPos;
            ikUpperLen = seg1.length();
            ikLowerLen = seg2.length();
            ikUpperCurDirChar = seg1.clone().normalize();
            ikLowerCurDirChar = seg2.clone().normalize();
            ikUpperStartQuat = poseToQuat(activeLayerPose?.[ikSpec.upperPart]);
            ikLowerStartQuat = poseToQuat(activeLayerPose?.[ikSpec.lowerPart]);

            // Preserve existing bend plane if limb is already meaningfully bent, blended with anatomical pole
            const anatPole = new THREE.Vector3(...ikSpec.poleChar).normalize();
            const chord = ePos.clone().sub(uPos);
            if (chord.lengthSq() > 1e-6) {
              const chordDir = chord.normalize();
              const midProj = lPos
                .clone()
                .sub(uPos)
                .sub(chordDir.clone().multiplyScalar(lPos.clone().sub(uPos).dot(chordDir)));
              if (midProj.length() > 0.03) {
                ikPoleDirChar = midProj.normalize().lerp(anatPole, 0.25).normalize();
              } else {
                ikPoleDirChar = anatPole;
              }
            } else {
              ikPoleDirChar = anatPole;
            }
          } else {
            ikSpec = null;
          }
        } else {
          ikSpec = null;
        }
      }

      return {
        charId: sceneItem.id,
        partId: partDef.id,
        startProxyWorldPos,
        startProxyCharPos,
        startProxyWorldQuat,
        startCharWorldQuat,
        startOffsetQuat,
        startPose,
        charWorldInv,
        charWorldQuatInv,
        fallbackBasePose,
        aimCurDirChar,
        aimStartQuat,
        ikSpec,
        ikUpperPosChar,
        ikUpperLen,
        ikLowerLen,
        ikUpperCurDirChar,
        ikLowerCurDirChar,
        ikUpperStartQuat,
        ikLowerStartQuat,
        ikPoleDirChar,
      };
    };

    const applyBoneTranslateTarget = (
      ctx: BoneDragContext,
      targetWorldPos: THREE.Vector3,
      sceneItem: StorySceneItem,
      partDef: (typeof STORY_PUPPET_PARTS)[number],
      cur: typeof stateRef.current
    ) => {
      if (!cur.onUpdatePuppetJoint) return;
      const clamped = sceneItem.puppetClamp !== false;
      _ikTargetChar.copy(targetWorldPos).applyMatrix4(ctx.charWorldInv);

      // 1) Root / Torso / Hips translation
      if (partDef.id === 'hips' || partDef.id === 'torso') {
        _boneDeltaPos.subVectors(_ikTargetChar, ctx.startProxyCharPos);
        const offsetX = clampNum(round2(ctx.startPose.offsetX + _boneDeltaPos.x), -0.35, 0.35);
        const offsetY = clampNum(round2(ctx.startPose.offsetY + _boneDeltaPos.y), -0.35, 0.35);
        const offsetZ = clampNum(round2(ctx.startPose.offsetZ + _boneDeltaPos.z), -0.35, 0.35);
        cur.onUpdatePuppetJoint(sceneItem.id, partDef.id, { offsetX, offsetY, offsetZ });
        return;
      }

      // 2) 2-Bone IK when dragging Hand or Foot
      if (
        ctx.ikSpec &&
        (partDef.id === ctx.ikSpec.endPart) &&
        ctx.ikUpperPosChar &&
        ctx.ikUpperCurDirChar &&
        ctx.ikLowerCurDirChar &&
        ctx.ikUpperStartQuat &&
        ctx.ikLowerStartQuat &&
        ctx.ikPoleDirChar
      ) {
        const L1 = ctx.ikUpperLen;
        const L2 = ctx.ikLowerLen;
        const toTarget = _ikTargetChar.clone().sub(ctx.ikUpperPosChar);
        const rawDist = toTarget.length();
        if (rawDist < 1e-4) return;
        _ikBasisFwd.copy(toTarget).divideScalar(rawDist);

        const minReach = Math.abs(L1 - L2) + 0.012;
        const maxReach = L1 + L2 - 0.004;
        const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);

        // Orthogonalize pole vector against target ray
        _ikBasisBend
          .copy(ctx.ikPoleDirChar)
          .addScaledVector(_ikBasisFwd, -ctx.ikPoleDirChar.dot(_ikBasisFwd));
        if (_ikBasisBend.lengthSq() < 1e-5) {
          _ikBasisBend.set(0, 0, 1).cross(_ikBasisFwd);
          if (_ikBasisBend.lengthSq() < 1e-5) {
            _ikBasisBend.set(1, 0, 0).cross(_ikBasisFwd);
          }
        }
        _ikBasisBend.normalize();

        const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
        const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

        _ikMidChar
          .copy(ctx.ikUpperPosChar)
          .addScaledVector(_ikBasisFwd, L1 * cosAlpha)
          .addScaledVector(_ikBasisBend, L1 * sinAlpha);

        _ikDirA.subVectors(_ikMidChar, ctx.ikUpperPosChar).normalize();
        const clampedEnd = ctx.ikUpperPosChar.clone().addScaledVector(_ikBasisFwd, d);
        _ikDirB.subVectors(clampedEnd, _ikMidChar).normalize();

        _ikQuatStep.setFromUnitVectors(ctx.ikUpperCurDirChar, _ikDirA);
        _ikQuatResult.copy(_ikQuatStep).multiply(ctx.ikUpperStartQuat);
        _ikEulerOut.setFromQuaternion(_ikQuatResult, 'XYZ');
        const upperPartDef = STORY_PUPPET_PARTS.find((p) => p.id === ctx.ikSpec!.upperPart);
        const upperAngles = upperPartDef
          ? clampAnglesForPart(
              upperPartDef,
              THREE.MathUtils.radToDeg(_ikEulerOut.x),
              THREE.MathUtils.radToDeg(_ikEulerOut.y),
              THREE.MathUtils.radToDeg(_ikEulerOut.z),
              clamped
            )
          : {
              rxDeg: round1(THREE.MathUtils.radToDeg(_ikEulerOut.x)),
              ryDeg: round1(THREE.MathUtils.radToDeg(_ikEulerOut.y)),
              rzDeg: round1(THREE.MathUtils.radToDeg(_ikEulerOut.z)),
            };

        _ikQuatStep.setFromUnitVectors(ctx.ikLowerCurDirChar, _ikDirB);
        _ikQuatResult.copy(_ikQuatStep).multiply(ctx.ikLowerStartQuat);
        _ikEulerOut.setFromQuaternion(_ikQuatResult, 'XYZ');
        const lowerPartDef = STORY_PUPPET_PARTS.find((p) => p.id === ctx.ikSpec!.lowerPart);
        const lowerAngles = lowerPartDef
          ? clampAnglesForPart(
              lowerPartDef,
              THREE.MathUtils.radToDeg(_ikEulerOut.x),
              THREE.MathUtils.radToDeg(_ikEulerOut.y),
              THREE.MathUtils.radToDeg(_ikEulerOut.z),
              clamped
            )
          : {
              rxDeg: round1(THREE.MathUtils.radToDeg(_ikEulerOut.x)),
              ryDeg: round1(THREE.MathUtils.radToDeg(_ikEulerOut.y)),
              rzDeg: round1(THREE.MathUtils.radToDeg(_ikEulerOut.z)),
            };

        if (cur.onBatchUpdatePuppetJoints) {
          cur.onBatchUpdatePuppetJoints(sceneItem.id, {
            [ctx.ikSpec.upperPart]: upperAngles,
            [ctx.ikSpec.lowerPart]: lowerAngles,
          });
        } else {
          cur.onUpdatePuppetJoint(sceneItem.id, ctx.ikSpec.upperPart, upperAngles);
          cur.onUpdatePuppetJoint(sceneItem.id, ctx.ikSpec.lowerPart, lowerAngles);
        }
        return;
      }

      // 3) Dragging Elbow / Knee Aims the Upper Bone (Shoulder / Hip) toward dragged position
      if (
        ctx.ikSpec &&
        partDef.id === ctx.ikSpec.lowerPart &&
        ctx.ikUpperPosChar &&
        ctx.ikUpperCurDirChar &&
        ctx.ikUpperStartQuat
      ) {
        const aimVec = _ikTargetChar.clone().sub(ctx.ikUpperPosChar);
        if (aimVec.lengthSq() > 1e-5) {
          aimVec.normalize();
          _ikQuatStep.setFromUnitVectors(ctx.ikUpperCurDirChar, aimVec);
          _ikQuatResult.copy(_ikQuatStep).multiply(ctx.ikUpperStartQuat);
          _ikEulerOut.setFromQuaternion(_ikQuatResult, 'XYZ');
          const upperPartDef = STORY_PUPPET_PARTS.find((p) => p.id === ctx.ikSpec!.upperPart);
          if (upperPartDef) {
            const angles = clampAnglesForPart(
              upperPartDef,
              THREE.MathUtils.radToDeg(_ikEulerOut.x),
              THREE.MathUtils.radToDeg(_ikEulerOut.y),
              THREE.MathUtils.radToDeg(_ikEulerOut.z),
              clamped
            );
            cur.onUpdatePuppetJoint(sceneItem.id, upperPartDef.id, angles);
            return;
          }
        }
      }

      // 4) Lever-Arm Aim for Upper Arm / Thigh / Head / Neck / Chest / Shoulder
      if (ctx.aimCurDirChar && ctx.aimStartQuat) {
        _boneDeltaPos.subVectors(_ikTargetChar, ctx.startProxyCharPos);
        const leverAim = ctx.aimCurDirChar.clone().multiplyScalar(0.35).add(_boneDeltaPos);
        if (leverAim.lengthSq() > 1e-5) {
          leverAim.normalize();
          _ikQuatStep.setFromUnitVectors(ctx.aimCurDirChar, leverAim);
          _ikQuatResult.copy(_ikQuatStep).multiply(ctx.aimStartQuat);
          _ikEulerOut.setFromQuaternion(_ikQuatResult, 'XYZ');
          const angles = clampAnglesForPart(
            partDef,
            THREE.MathUtils.radToDeg(_ikEulerOut.x),
            THREE.MathUtils.radToDeg(_ikEulerOut.y),
            THREE.MathUtils.radToDeg(_ikEulerOut.z),
            clamped
          );
          cur.onUpdatePuppetJoint(sceneItem.id, partDef.id, angles);
          return;
        }
      }

      // Fallback translation offset
      _boneDeltaPos.subVectors(_ikTargetChar, ctx.startProxyCharPos);
      const offsetX = clampNum(round2(ctx.startPose.offsetX + _boneDeltaPos.x), -0.35, 0.35);
      const offsetY = clampNum(round2(ctx.startPose.offsetY + _boneDeltaPos.y), -0.35, 0.35);
      const offsetZ = clampNum(round2(ctx.startPose.offsetZ + _boneDeltaPos.z), -0.35, 0.35);
      cur.onUpdatePuppetJoint(sceneItem.id, partDef.id, { offsetX, offsetY, offsetZ });
    };

    const onGizmoDraggingChanged = (e: { value: unknown }) => {
      const dragging = Boolean(e.value);
      refs.gizmoDragging = dragging;
      if (!dragging) {
        refs.lastGizmoDragEndMs = performance.now();
        boneDragStart = null;
        shaftDragStart = null;
      } else if (refs.transformControls.object?.userData.isBoneProxy) {
        const cur = stateRef.current;
        const primaryId = cur.selectedIds[0];
        const partId = cur.selectedPuppetPart;
        const sceneItem = primaryId
          ? cur.sceneState.items.find((i) => i.id === primaryId)
          : undefined;
        const charEntry = primaryId ? refs.itemGroups.get(primaryId) : undefined;
        const partDef = partId ? STORY_PUPPET_PARTS.find((p) => p.id === partId) : undefined;
        if (sceneItem && charEntry && partDef) {
          boneDragStart = captureBoneDragContext(sceneItem, charEntry, partDef);
        }
      } else if (refs.transformControls.object?.userData.isShaftProxy) {
        const cur = stateRef.current;
        const primaryId = cur.selectedIds[0];
        const shaftDef = primaryId
          ? (cur.sceneState.lightShafts ?? []).find((s) => s.id === primaryId)
          : undefined;
        if (shaftDef) {
          const ep = refs.customShaftRig?.getShaftEndpoints(shaftDef.id);
          if (ep) {
            _shaftStart.copy(ep.start);
            _shaftEnd.copy(ep.end);
          } else {
            resolveStoryLightShaftEndpoints(
              shaftDef,
              refs.itemGroups,
              _storySunDir,
              _shaftStart,
              _shaftEnd
            );
          }
          const startTarget: [number, number, number] = [
            round2(_shaftStart.x),
            round2(_shaftStart.y),
            round2(_shaftStart.z),
          ];
          const startSource: [number, number, number] = [
            round2(_shaftEnd.x),
            round2(_shaftEnd.y),
            round2(_shaftEnd.z),
          ];
          const ao = shaftDef.anchorOffset;
          const startAnchorOffset: [number, number, number] = ao ? [ao[0], ao[1], ao[2]] : [0, 0, 0];
          shaftDragStart = {
            shaftId: shaftDef.id,
            handleMode: cur.shaftHandleMode ?? 'whole',
            mode: refs.transformControls.mode === 'rotate' ? 'rotate' : 'translate',
            startProxyPos: refs.shaftProxy.position.clone(),
            startProxyQuat: refs.shaftProxy.quaternion.clone(),
            startTarget,
            startSource,
            startAnchorOffset,
            startVec: new THREE.Vector3().subVectors(_shaftEnd, _shaftStart),
          };
        }
      }
      if (refs.controls) refs.controls.enabled = !dragging;
    };

    const onGizmoObjectChange = () => {
      const obj = refs.transformControls.object;
      if (!obj) return;
      const cur = stateRef.current;
      const itemId = obj.userData.storyItemId as string | undefined;
      const lightId = obj.userData.storyLightId as string | undefined;
      const camId = obj.userData.storyCameraId as string | undefined;

      if (obj === refs.pinRig.redCross && cur.onUpdatePinPathPlan) {
        const pinCharId =
          cur.activePinCharId ??
          cur.selectedIds.find((id) => Boolean(cur.sceneState.pinPathPlans?.[id])) ??
          null;
        if (!pinCharId) return;
        cur.onUpdatePinPathPlan(pinCharId, {
          redTargetPos: [
            round2(obj.position.x),
            Math.max(0, round2(obj.position.y)),
            round2(obj.position.z),
          ],
          redTargetYawDeg: round1(
            normalizeSignedDeg(THREE.MathUtils.radToDeg(obj.rotation.y))
          ),
        });
        return;
      }

      if (obj === refs.pinRig.greenCross && cur.onUpdatePinPathPlan) {
        const pinCharId =
          cur.activePinCharId ??
          cur.selectedIds.find((id) => Boolean(cur.sceneState.pinPathPlans?.[id])) ??
          null;
        const plan = pinCharId ? cur.sceneState.pinPathPlans?.[pinCharId] : undefined;
        const pinCharEntry = pinCharId ? refs.itemGroups.get(pinCharId) : undefined;
        if (!pinCharId || !plan || !pinCharEntry) return;
        if (refs.transformControls.mode === 'rotate') {
          const greenYawOffsetDeg = round1(
            normalizeSignedDeg(
              THREE.MathUtils.radToDeg(obj.rotation.y - pinCharEntry.group.rotation.y)
            )
          );
          cur.onUpdatePinPathPlan(pinCharId, { greenYawOffsetDeg });
        } else {
          // Compute delta relative to base standing anchor in character-local space
          const baseWorld = obj.userData.baseAnchorWorld as THREE.Vector3 | undefined;
          if (baseWorld) {
            _localPos.copy(obj.position).sub(baseWorld);
            _charWorldQuatInv.copy(pinCharEntry.group.quaternion).invert();
            _localPos.applyQuaternion(_charWorldQuatInv);
            cur.onUpdatePinPathPlan(pinCharId, {
              greenLocalOffset: [
                round2(_localPos.x),
                round2(_localPos.y),
                round2(_localPos.z),
              ],
            });
          }
        }
        return;
      }

      if (obj.userData.isSpringJointProxy && cur.selectedSpringChainId && cur.onUpdateSpringBoneJoint) {
        const charId = springSelectedCharId ?? cur.selectedIds[0];
        const jIdx = springSelectedJointIdx;
        if (!charId || jIdx === null) return;
        const charEntry = refs.itemGroups.get(charId);
        const charItem = cur.sceneState.items.find((i) => i.id === charId);
        const chain = charItem?.springBoneChains?.find((c) => c.id === cur.selectedSpringChainId);
        if (!charEntry || !chain) return;

        charEntry.group.updateMatrixWorld(true);
        const rt = springRuntimes.get(charId);
        if (rt && jIdx > 0) {
          rt.computeChainToWorldMatrix(chain, charEntry.group, _springChainToWorld);
          _springInvMat.copy(_springChainToWorld).invert();
        } else {
          _springInvMat.copy(charEntry.group.matrixWorld).invert();
        }
        _springHitPt.copy(obj.position).applyMatrix4(_springInvMat);
        const nextAnchor =
          jIdx === 0 ? resolveAnchorBoneBinding(charEntry.group, obj.position) : undefined;
        cur.onUpdateSpringBoneJoint(
          charId,
          chain.id,
          jIdx,
          [
            Number(_springHitPt.x.toFixed(3)),
            Number(_springHitPt.y.toFixed(3)),
            Number(_springHitPt.z.toFixed(3)),
          ],
          nextAnchor
        );
        return;
      }

      if (obj.userData.isBoneProxy && cur.selectedPuppetPart) {
        const primaryId = cur.selectedIds[0];
        if (!primaryId) return;
        const sceneItem = cur.sceneState.items.find((i) => i.id === primaryId);
        if (!sceneItem || sceneItem.locked) return;
        const partDef = STORY_PUPPET_PARTS.find((p) => p.id === cur.selectedPuppetPart);
        if (!partDef || !cur.onUpdatePuppetJoint) return;
        const charEntry = refs.itemGroups.get(primaryId);
        if (!charEntry) return;

        if (refs.transformControls.mode === 'rotate') {
          const ctx = boneDragStart ?? captureBoneDragContext(sceneItem, charEntry, partDef);
          // deltaWorld = obj.quaternion * ctx.startProxyWorldQuat^-1
          _charWorldQuatInv.copy(ctx.startProxyWorldQuat).invert();
          _localQuat.copy(obj.quaternion).multiply(_charWorldQuatInv);
          // Convert world delta into character-root space and compose onto startOffsetQuat
          _localQuat.premultiply(ctx.charWorldQuatInv).multiply(ctx.startCharWorldQuat);
          _localQuat.multiply(ctx.startOffsetQuat);
          _boneResultEuler.setFromQuaternion(_localQuat, 'XYZ');
          const rawRx = THREE.MathUtils.radToDeg(_boneResultEuler.x);
          const rawRy = THREE.MathUtils.radToDeg(_boneResultEuler.y);
          const rawRz = THREE.MathUtils.radToDeg(_boneResultEuler.z);
          const angles = clampAnglesForPart(
            partDef,
            rawRx,
            rawRy,
            rawRz,
            sceneItem.puppetClamp !== false
          );
          cur.onUpdatePuppetJoint(primaryId, partDef.id, angles);
        } else if (refs.transformControls.mode === 'translate') {
          const ctx = boneDragStart ?? captureBoneDragContext(sceneItem, charEntry, partDef);
          applyBoneTranslateTarget(ctx, obj.position, sceneItem, partDef, cur);
        }
        return;
      }

      if (obj.userData.isShaftProxy && cur.onUpdateLightShaft && shaftDragStart) {
        const shaftDef = (cur.sceneState.lightShafts ?? []).find(
          (s) => s.id === shaftDragStart!.shaftId
        );
        if (!shaftDef || shaftDef.locked) return;
        if (shaftDragStart.mode === 'rotate') {
          _shaftQuatInv.copy(shaftDragStart.startProxyQuat).invert();
          _shaftQuat.copy(obj.quaternion).multiply(_shaftQuatInv);
          _shaftRotated.copy(shaftDragStart.startVec).applyQuaternion(_shaftQuat);
          cur.onUpdateLightShaft(shaftDef.id, {
            sourceMode: 'customLine',
            targetPos: shaftDragStart.startTarget,
            sourcePos: [
              round2(shaftDragStart.startTarget[0] + _shaftRotated.x),
              round2(shaftDragStart.startTarget[1] + _shaftRotated.y),
              round2(shaftDragStart.startTarget[2] + _shaftRotated.z),
            ],
          });
        } else {
          _shaftDelta.subVectors(obj.position, shaftDragStart.startProxyPos);
          const anchoredSun = Boolean(
            shaftDef.sourceMode === 'sun' &&
              shaftDef.anchorItemId &&
              refs.itemGroups.has(shaftDef.anchorItemId)
          );
          if (shaftDragStart.handleMode === 'whole') {
            if (anchoredSun) {
              cur.onUpdateLightShaft(shaftDef.id, {
                anchorOffset: [
                  round2(shaftDragStart.startAnchorOffset[0] + _shaftDelta.x),
                  round2(shaftDragStart.startAnchorOffset[1] + _shaftDelta.y),
                  round2(shaftDragStart.startAnchorOffset[2] + _shaftDelta.z),
                ],
              });
            } else {
              cur.onUpdateLightShaft(shaftDef.id, {
                targetPos: [
                  round2(shaftDragStart.startTarget[0] + _shaftDelta.x),
                  round2(shaftDragStart.startTarget[1] + _shaftDelta.y),
                  round2(shaftDragStart.startTarget[2] + _shaftDelta.z),
                ],
                sourcePos: [
                  round2(shaftDragStart.startSource[0] + _shaftDelta.x),
                  round2(shaftDragStart.startSource[1] + _shaftDelta.y),
                  round2(shaftDragStart.startSource[2] + _shaftDelta.z),
                ],
              });
            }
          } else if (shaftDragStart.handleMode === 'target') {
            if (anchoredSun) {
              cur.onUpdateLightShaft(shaftDef.id, {
                anchorOffset: [
                  round2(shaftDragStart.startAnchorOffset[0] + _shaftDelta.x),
                  round2(shaftDragStart.startAnchorOffset[1] + _shaftDelta.y),
                  round2(shaftDragStart.startAnchorOffset[2] + _shaftDelta.z),
                ],
              });
            } else {
              cur.onUpdateLightShaft(shaftDef.id, {
                targetPos: [
                  round2(obj.position.x),
                  round2(obj.position.y),
                  round2(obj.position.z),
                ],
              });
            }
          } else if (shaftDragStart.handleMode === 'source') {
            cur.onUpdateLightShaft(shaftDef.id, {
              sourceMode: 'customLine',
              targetPos: shaftDragStart.startTarget,
              sourcePos: [
                round2(obj.position.x),
                round2(obj.position.y),
                round2(obj.position.z),
              ],
            });
          }
        }
        return;
      }

      if (itemId) {
        const sceneItem = cur.sceneState.items.find((i) => i.id === itemId);
        if (sceneItem?.locked) return;

        // If this object or Particle FX is attached to a character bone / prop at the current playhead, convert gizmo world transform into local fit offset!
        const activeAttach =
          sceneItem && (sceneItem.kind === 'object' || sceneItem.kind === 'fx')
            ? evaluateItemAttachmentAtTime(sceneItem, cur.playhead)
            : null;
        if (sceneItem && activeAttach?.parentItemId) {
          const parentEntry = refs.itemGroups.get(activeAttach.parentItemId);
          if (parentEntry) {
            parentEntry.group.updateMatrixWorld(true);
            const jointSpec = STORY_ATTACH_JOINTS.find((j) => j.id === activeAttach.attachJoint);
            const targetNode = jointSpec?.role
              ? resolvePuppetPartBoneNode(parentEntry, jointSpec.role, true) ?? parentEntry.group
              : parentEntry.group;
            targetNode.getWorldPosition(_jointWorldPos);
            targetNode.getWorldQuaternion(_jointWorldQuat);
            _charWorldQuatInv.copy(_jointWorldQuat).invert();
            _localPos.copy(obj.position).sub(_jointWorldPos).applyQuaternion(_charWorldQuatInv);
            _localQuat.copy(_charWorldQuatInv).multiply(obj.quaternion);
            _localEuler.setFromQuaternion(_localQuat, 'XYZ');

            const nextLocalPos: [number, number, number] = [
              Number(_localPos.x.toFixed(3)),
              Number(_localPos.y.toFixed(3)),
              Number(_localPos.z.toFixed(3)),
            ];
            const nextLocalRot: [number, number, number] = [
              round1(THREE.MathUtils.radToDeg(_localEuler.x)),
              round1(THREE.MathUtils.radToDeg(_localEuler.y)),
              round1(THREE.MathUtils.radToDeg(_localEuler.z)),
            ];
            const nextScale: [number, number, number] = [
              Math.max(0.05, round2(obj.scale.x)),
              Math.max(0.05, round2(obj.scale.y)),
              Math.max(0.05, round2(obj.scale.z)),
            ];

            if (activeAttach.activeKey && sceneItem.attachmentKeys) {
              const activeKeyId = activeAttach.activeKey.id;
              cur.onUpdateSceneItem(itemId, {
                attachmentKeys: sceneItem.attachmentKeys.map((k) =>
                  k.id === activeKeyId
                    ? {
                        ...k,
                        localPosition: nextLocalPos,
                        localRotationDeg: nextLocalRot,
                        scale: nextScale,
                      }
                    : k
                ),
                scale: nextScale,
              });
            } else {
              cur.onUpdateSceneItem(itemId, {
                position: nextLocalPos,
                rotationDeg: nextLocalRot,
                scale: nextScale,
              });
            }
            return;
          }
        }

        if (
          sceneItem &&
          cur.sceneState.worldImported &&
          cur.currentLevel &&
          refs.transformControls.mode === 'translate'
        ) {
          const axis = refs.transformControls.axis;
          const isHorizontalDrag = axis === 'X' || axis === 'Z' || axis === 'XZ';
          const terrainY = sampleStoryWorldGroundY(
            cur.currentLevel,
            obj.position.x,
            obj.position.z,
            obj.position.y
          );
          if (sceneItem.kind === 'character' && sceneItem.keepFeetPlanted !== false) {
            if (isHorizontalDrag) {
              const prevTerrainY = sampleStoryWorldGroundY(
                cur.currentLevel,
                sceneItem.position[0],
                sceneItem.position[2],
                sceneItem.position[1]
              );
              const elevAbove = Math.max(0, sceneItem.position[1] - prevTerrainY);
              obj.position.y = elevAbove <= 0.15 ? terrainY : Math.max(terrainY, obj.position.y);
            } else if (obj.position.y < terrainY) {
              obj.position.y = terrainY;
            }
          } else if (sceneItem.kind === 'object' && isHorizontalDrag) {
            const prevTerrainY = sampleStoryWorldGroundY(
              cur.currentLevel,
              sceneItem.position[0],
              sceneItem.position[2]
            );
            if (Math.abs(sceneItem.position[1] - prevTerrainY) <= 0.15) {
              obj.position.y = terrainY;
            }
          }
        }
        cur.onUpdateSceneItem(itemId, {
          position: [round2(obj.position.x), round2(obj.position.y), round2(obj.position.z)],
          rotationDeg: [
            round1(THREE.MathUtils.radToDeg(obj.rotation.x)),
            round1(THREE.MathUtils.radToDeg(obj.rotation.y)),
            round1(THREE.MathUtils.radToDeg(obj.rotation.z)),
          ],
          scale: [
            Math.max(0.05, round2(obj.scale.x)),
            Math.max(0.05, round2(obj.scale.y)),
            Math.max(0.05, round2(obj.scale.z)),
          ],
        });
      } else if (lightId) {
        const sceneLight = cur.sceneState.lights.find((l) => l.id === lightId);
        if (sceneLight?.locked) return;
        const nextPos: [number, number, number] = [
          round2(obj.position.x),
          round2(obj.position.y),
          round2(obj.position.z),
        ];
        if (sceneLight?.assignedItemId) {
          const targetEntry = refs.itemGroups.get(sceneLight.assignedItemId);
          if (targetEntry) {
            const scaleY = Math.max(0.25, Math.abs(targetEntry.group.scale.y || 1));
            const dx = obj.position.x - targetEntry.group.position.x;
            const dy = obj.position.y - (targetEntry.group.position.y + 1.0 * scaleY);
            const dz = obj.position.z - targetEntry.group.position.z;
            const dist = Math.max(0.8, Math.min(18, Math.hypot(dx, dy, dz)));
            const elDeg = THREE.MathUtils.clamp(
              THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(dy / dist, -1, 1))),
              -25,
              85
            );
            const worldAzDeg = THREE.MathUtils.radToDeg(Math.atan2(dx, dz));
            const relAzDeg =
              (((worldAzDeg - THREE.MathUtils.radToDeg(targetEntry.group.rotation.y)) % 360) +
                360) %
              360;
            cur.onUpdateLight(lightId, {
              position: nextPos,
              orbitAzimuthDeg: round1(relAzDeg),
              orbitElevationDeg: round1(elDeg),
              orbitDistance: round2(dist),
            });
            return;
          }
        }
        cur.onUpdateLight(lightId, {
          position: nextPos,
        });
      } else if (camId) {
        const sceneCam = cur.sceneState.cameras.find((c) => c.id === camId);
        if (sceneCam?.locked) return;
        cur.onUpdateCamera(camId, {
          position: [round2(obj.position.x), round2(obj.position.y), round2(obj.position.z)],
        });
      }
    };

    let pinDragState:
      | {
          kind: 'waypoint';
          charId: string;
          waypointIdx: number;
          isAutoPromote: boolean;
          virtualJoints?: [number, number][];
        }
      | {
          kind: 'redPin';
          charId: string;
        }
      | null = null;

    const raycastPinSurface = (
      clientX: number,
      clientY: number
    ): { point: [number, number, number]; targetItemId: string | null } | null => {
      const rect = refs.renderer.domElement.getBoundingClientRect();
      _ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);

      const surfaceTargets: THREE.Object3D[] = [];
      refs.itemGroups.forEach((entry) => {
        if (entry.group.visible && entry.kind === 'object') {
          surfaceTargets.push(entry.group);
        }
      });
      if (
        stateRef.current.sceneState.worldImported &&
        (refs.worldHandles?.terrainMesh || refs.worldHandles?.group)
      ) {
        surfaceTargets.push(refs.worldHandles.terrainMesh ?? refs.worldHandles.group);
      }

      if (surfaceTargets.length > 0) {
        const surfHits = _raycaster.intersectObjects(surfaceTargets, true);
        if (surfHits.length > 0) {
          const hit = surfHits[0];
          let hitItemId: string | null = null;
          let obj: THREE.Object3D | null = hit.object;
          while (obj) {
            if (typeof obj.userData.storyItemId === 'string') {
              hitItemId = obj.userData.storyItemId;
              break;
            }
            obj = obj.parent;
          }
          const r3 = (n: number) => Math.round(n * 1000) / 1000;
          const clampedHitY = stateRef.current.sceneState.worldImported
            ? hit.point.y
            : Math.max(0, hit.point.y);
          return {
            point: [r3(hit.point.x), r3(clampedHitY), r3(hit.point.z)],
            targetItemId: hitItemId,
          };
        }
      }

      if (_raycaster.ray.intersectPlane(_groundPlane, _groundHit)) {
        const r3 = (n: number) => Math.round(n * 1000) / 1000;
        return {
          point: [
            r3(THREE.MathUtils.clamp(_groundHit.x, -30, 30)),
            0,
            r3(THREE.MathUtils.clamp(_groundHit.z, -30, 30)),
          ],
          targetItemId: null,
        };
      }
      return null;
    };

    const _shaftCamForward = new THREE.Vector3();
    const _shaftAirPlane = new THREE.Plane();
    const _shaftAirAnchor = new THREE.Vector3();
    const _shaftAirHit = new THREE.Vector3();

    const raycastShaftDrawPoint = (
      clientX: number,
      clientY: number,
      drawState: StoryShaftDrawState
    ): [number, number, number] | null => {
      const hitSurf = raycastPinSurface(clientX, clientY);
      if (drawState.step === 'target' && hitSurf) {
        return hitSurf.point;
      }
      if (drawState.step === 'source') {
        if (hitSurf && drawState.targetPos) {
          const dy = hitSurf.point[1] - drawState.targetPos[1];
          const dist = Math.hypot(
            hitSurf.point[0] - drawState.targetPos[0],
            dy,
            hitSurf.point[2] - drawState.targetPos[2]
          );
          if (dist > 0.6 && dy > 0.25) {
            return hitSurf.point;
          }
        }
        // Fallback: intersect a vertical camera-facing plane through the target so users can aim upwards into open sky/windows/bulbs!
        const rect = refs.renderer.domElement.getBoundingClientRect();
        _ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        _ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        _raycaster.setFromCamera(_ndc, camera);
        const tgt = drawState.targetPos ?? [0, 0.2, 0];
        _shaftAirAnchor.set(tgt[0], tgt[1], tgt[2]);
        camera.getWorldDirection(_shaftCamForward);
        _shaftCamForward.y = 0;
        if (_shaftCamForward.lengthSq() < 0.001) _shaftCamForward.set(0, 0, -1);
        _shaftCamForward.normalize();
        _shaftAirPlane.setFromNormalAndCoplanarPoint(_shaftCamForward, _shaftAirAnchor);
        if (_raycaster.ray.intersectPlane(_shaftAirPlane, _shaftAirHit)) {
          return [
            round2(THREE.MathUtils.clamp(_shaftAirHit.x, -40, 40)),
            round2(THREE.MathUtils.clamp(_shaftAirHit.y, -5, 36)),
            round2(THREE.MathUtils.clamp(_shaftAirHit.z, -40, 40)),
          ];
        }
      }
      return hitSurf?.point ?? null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
      wasGizmoDown = refs.gizmoDragging;
      ctrlHeld = ev.ctrlKey;
      const hasOrbitMod = ev.ctrlKey || ev.metaKey || ev.shiftKey;
      const wantsPan = stateRef.current.panMode || ev.ctrlKey;
      const cur = stateRef.current;
      if (ev.button === 0 && cur.headPuppet?.mode === 'armed') {
        ev.stopPropagation();
        ev.preventDefault();
        cur.onHeadPuppetViewportClick?.('start');
        return;
      }
      if (ev.button === 0 && cur.headPuppet?.mode === 'record') {
        ev.stopPropagation();
        ev.preventDefault();
        cur.onHeadPuppetViewportClick?.('stop');
        return;
      }

      const gizmoAxisPre = (refs.transformControls as unknown as { axis?: string | null })?.axis;

      // Step A: Volume-Aware Spline Drawing for Spring Bones (Root -> Tip drag)
      if (
        ev.button === 0 &&
        cur.springBoneDrawMode &&
        !hasOrbitMod &&
        !wantsPan &&
        !cur.isPreviewMode
      ) {
        const rect = refs.renderer.domElement.getBoundingClientRect();
        // Prefer the currently selected character, or fall back to any visible character under cursor / first character
        let targetChar =
          cur.sceneState.items.find(
            (i) => i.kind === 'character' && i.visible && cur.selectedIds.includes(i.id)
          ) ?? cur.sceneState.items.find((i) => i.kind === 'character' && i.visible);

        // If multiple characters are visible, check if user clicked directly on a specific character's mesh
        const visibleChars = cur.sceneState.items.filter((i) => i.kind === 'character' && i.visible);
        if (visibleChars.length > 1) {
          _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
          _raycaster.setFromCamera(_ndc, camera);
          let bestDist = Infinity;
          for (const vc of visibleChars) {
            const cEntry = refs.itemGroups.get(vc.id);
            if (!cEntry) continue;
            const cHits = _raycaster.intersectObject(cEntry.group, true);
            if (cHits.length > 0 && cHits[0].distance < bestDist) {
              bestDist = cHits[0].distance;
              targetChar = vc;
            }
          }
        }

        const charEntry = targetChar ? refs.itemGroups.get(targetChar.id) : null;
        if (targetChar && charEntry) {
          const started = springDrawer.beginStroke(
            targetChar.id,
            charEntry.group,
            ev.clientX,
            ev.clientY,
            rect,
            camera
          );
          if (started) {
            springOverlay.setDrawPreviewPoints(
              springDrawer.worldPoints,
              springDrawer.getPreviewJointsWorld(cur.springBoneDrawSegments ?? 4)
            );
            refs.gizmoDragging = true;
            if (refs.controls) refs.controls.enabled = false;
            ev.stopPropagation();
            ev.preventDefault();
            return;
          }
        }
      }

      // Step B: Direct 3D Handle Tweaking for Spring Bone joints (only when Spring Bone overlay is actively shown)
      if (
        ev.button === 0 &&
        !cur.springBoneDrawMode &&
        Boolean(cur.selectedSpringChainId) &&
        !cur.isPlaying &&
        !hasOrbitMod &&
        !wantsPan &&
        !cur.isPreviewMode &&
        !gizmoAxisPre
      ) {
        const handleMeshes = springOverlay.getAllHandleMeshes();
        if (handleMeshes.length > 0) {
          const rect = refs.renderer.domElement.getBoundingClientRect();
          _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
          _raycaster.setFromCamera(_ndc, camera);
          const jHits = _raycaster.intersectObjects(handleMeshes, false);
          if (jHits.length > 0) {
            const meta = jHits[0].object.userData as Partial<SpringJointHandleMeta>;
            if (meta.isSpringJointHandle && meta.charId && meta.chainId && typeof meta.jointIndex === 'number') {
              springSelectedCharId = meta.charId;
              springSelectedJointIdx = meta.jointIndex;
              cur.onSelectSpringBoneChain?.(meta.charId, meta.chainId);
              cur.onSelectSpringBoneJoint?.(meta.jointIndex);
              camera.getWorldDirection(_springCamDir);
              const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
                _springCamDir,
                jHits[0].object.position
              );
              springJointDragState = {
                charId: meta.charId,
                chainId: meta.chainId,
                jointIndex: meta.jointIndex,
                dragPlane,
                startClientX: ev.clientX,
                startClientY: ev.clientY,
                moved: false,
              };
              refs.gizmoDragging = true;
              if (refs.controls) refs.controls.enabled = false;
              syncCursor(true);
              ev.stopPropagation();
              ev.preventDefault();
              return;
            }
          }
        }
      }
      const gizmoAxis = (refs.transformControls as unknown as { axis?: string | null })?.axis;

      // Dragging Red Target Pin or Waypoint Handle in 3D Viewport
      if (
        ev.button === 0 &&
        !hasOrbitMod &&
        !wantsPan &&
        !cur.isPreviewMode &&
        cur.pinClickMode === 'none' &&
        refs.pinRig.root.visible &&
        !refs.gizmoDragging &&
        !gizmoAxis &&
        cur.onUpdatePinPathPlan
      ) {
        const pinCharId =
          cur.activePinCharId ??
          cur.selectedIds.find((id) => Boolean(cur.sceneState.pinPathPlans?.[id])) ??
          null;
        const plan = pinCharId ? cur.sceneState.pinPathPlans?.[pinCharId] : undefined;
        if (pinCharId && plan && plan.enabled && plan.showInViewport) {
          const rect = refs.renderer.domElement.getBoundingClientRect();
          _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
          _raycaster.setFromCamera(_ndc, camera);

          if (refs.pinRig.waypointMeshes.length > 0) {
            const wpHits = _raycaster.intersectObjects(refs.pinRig.waypointMeshes, false);
            if (wpHits.length > 0) {
              const hitMesh = wpHits[0].object;
              const wpIdx = typeof hitMesh.userData.pinWaypointIdx === 'number'
                ? hitMesh.userData.pinWaypointIdx
                : -1;
              if (wpIdx >= 0) {
                pinDragState = {
                  kind: 'waypoint',
                  charId: pinCharId,
                  waypointIdx: wpIdx,
                  isAutoPromote: Boolean(hitMesh.userData.isAutoDetour),
                  virtualJoints: Array.isArray(hitMesh.userData.virtualJoints)
                    ? (hitMesh.userData.virtualJoints as [number, number][])
                    : undefined,
                };
                refs.gizmoDragging = true;
                if (refs.controls) refs.controls.enabled = false;
                ev.stopPropagation();
                return;
              }
            }
          }

          const greenHits = _raycaster.intersectObject(refs.pinRig.greenCross, true);
          if (greenHits.length > 0 && cur.onSelectPinTarget) {
            cur.onSelectPinTarget(cur.selectedPinTarget === 'green' ? 'none' : 'green');
            ev.stopPropagation();
            return;
          }

          const redHits = _raycaster.intersectObject(refs.pinRig.redCross, true);
          if (redHits.length > 0) {
            cur.onSelectPinTarget?.('red');
            pinDragState = {
              kind: 'redPin',
              charId: pinCharId,
            };
            refs.gizmoDragging = true;
            if (refs.controls) refs.controls.enabled = false;
            ev.stopPropagation();
            return;
          }
        }
      }

      // Direct drag on the glowing selected joint dot when not clicking a gizmo handle
      if (
        ev.button === 0 &&
        !hasOrbitMod &&
        !wantsPan &&
        !cur.isPreviewMode &&
        refs.jointIndicator.visible &&
        !refs.gizmoDragging &&
        !gizmoAxis &&
        cur.selectedIds[0] &&
        cur.selectedPuppetPart
      ) {
        const primaryId = cur.selectedIds[0];
        const sceneItem = cur.sceneState.items.find((i) => i.id === primaryId);
        const charEntry = refs.itemGroups.get(primaryId);
        const partDef = STORY_PUPPET_PARTS.find((p) => p.id === cur.selectedPuppetPart);
        if (sceneItem && !sceneItem.locked && charEntry && partDef) {
          const rect = refs.renderer.domElement.getBoundingClientRect();
          _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
          _raycaster.setFromCamera(_ndc, camera);
          const indicatorHits = _raycaster.intersectObject(refs.jointIndicator, true);
          if (indicatorHits.length > 0) {
            boneDragStart = captureBoneDragContext(sceneItem, charEntry, partDef);
            const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
            const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
            const dist = Math.max(0.4, camera.position.distanceTo(refs.jointIndicator.position));
            const fovRad = THREE.MathUtils.degToRad(camera.fov);
            const worldUnitsPerPx = (2 * dist * Math.tan(fovRad / 2)) / Math.max(1, rect.height);

            dotDragState = {
              charId: primaryId,
              partDef,
              startClientX: ev.clientX,
              startClientY: ev.clientY,
              startPose: {
                ...(getActiveTargetLayer(sceneItem).puppetPose?.[partDef.id] ??
                  EMPTY_PUPPET_JOINT_POSE),
              },
              moved: false,
              mode: cur.transformTool === 'move' ? 'translate' : 'rotate',
              camRight,
              camUp,
              worldUnitsPerPx,
            };
            refs.gizmoDragging = true;
            if (refs.controls) refs.controls.enabled = false;
            ev.stopPropagation();
            return;
          }
        }
      }

      if (refs.controls) {
        refs.controls.mouseButtons.LEFT = wantsPan
          ? hasOrbitMod
            ? THREE.MOUSE.ROTATE
            : THREE.MOUSE.PAN
          : hasOrbitMod
          ? THREE.MOUSE.PAN
          : THREE.MOUSE.ROTATE;
      }
      syncCursor(wantsPan && ev.button === 0);
    };

    const onWindowPointerMove = (ev: PointerEvent) => {
      if (stateRef.current.headPuppet && stateRef.current.headPuppet.mode !== 'off') {
        const rect = refs.renderer.domElement.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        const halfW = Math.max(120, rect.width * 0.5);
        const halfH = Math.max(120, rect.height * 0.5);
        headPuppetRuntimeRef.current.cursorNx = THREE.MathUtils.clamp((ev.clientX - cx) / halfW, -1, 1);
        headPuppetRuntimeRef.current.cursorNy = THREE.MathUtils.clamp((ev.clientY - cy) / halfH, -1, 1);
      }

      if (springDrawer.isDrawing) {
        const rect = refs.renderer.domElement.getBoundingClientRect();
        const cur = stateRef.current;
        if (springDrawer.updateStroke(ev.clientX, ev.clientY, rect, camera)) {
          springOverlay.setDrawPreviewPoints(
            springDrawer.worldPoints,
            springDrawer.getPreviewJointsWorld(cur.springBoneDrawSegments ?? 4)
          );
        }
        return;
      }

      if (springJointDragState) {
        const dx = ev.clientX - springJointDragState.startClientX;
        const dy = ev.clientY - springJointDragState.startClientY;
        if (!springJointDragState.moved && Math.hypot(dx, dy) < 3) return;
        springJointDragState.moved = true;

        const cur = stateRef.current;
        const charEntry = refs.itemGroups.get(springJointDragState.charId);
        const charItem = cur.sceneState.items.find((i) => i.id === springJointDragState!.charId);
        const chain = charItem?.springBoneChains?.find(
          (c) => c.id === springJointDragState!.chainId
        );
        if (!charEntry || !chain || !cur.onUpdateSpringBoneJoint) return;

        const rect = refs.renderer.domElement.getBoundingClientRect();
        _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
        _raycaster.setFromCamera(_ndc, camera);
        if (_raycaster.ray.intersectPlane(springJointDragState.dragPlane, _springHitPt)) {
          const hitWorld = _springHitPt.clone();
          charEntry.group.updateMatrixWorld(true);
          const rt = springRuntimes.get(springJointDragState.charId);
          if (rt && springJointDragState.jointIndex > 0) {
            rt.computeChainToWorldMatrix(chain, charEntry.group, _springChainToWorld);
            _springInvMat.copy(_springChainToWorld).invert();
          } else {
            _springInvMat.copy(charEntry.group.matrixWorld).invert();
          }
          _springHitPt.applyMatrix4(_springInvMat);
          const nextAnchor =
            springJointDragState.jointIndex === 0
              ? resolveAnchorBoneBinding(charEntry.group, hitWorld)
              : undefined;
          cur.onUpdateSpringBoneJoint(
            springJointDragState.charId,
            springJointDragState.chainId,
            springJointDragState.jointIndex,
            [
              Number(_springHitPt.x.toFixed(3)),
              Number(_springHitPt.y.toFixed(3)),
              Number(_springHitPt.z.toFixed(3)),
            ],
            nextAnchor
          );
        }
        return;
      }

      // Throttled hover highlight over Spring Bone joint handles (only when actively editing a chain)
      if (
        !refs.gizmoDragging &&
        !refs.controlsDragging &&
        !stateRef.current.springBoneDrawMode &&
        Boolean(stateRef.current.selectedSpringChainId) &&
        !stateRef.current.isPlaying &&
        !stateRef.current.isPreviewMode
      ) {
        const nowHoverMs = performance.now();
        if (nowHoverMs - lastSpringHoverCheckMs >= 40) {
          lastSpringHoverCheckMs = nowHoverMs;
          const handles = springOverlay.getAllHandleMeshes();
          if (handles.length > 0) {
            const rect = refs.renderer.domElement.getBoundingClientRect();
            if (
              ev.clientX >= rect.left &&
              ev.clientX <= rect.right &&
              ev.clientY >= rect.top &&
              ev.clientY <= rect.bottom
            ) {
              _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
              _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
              _raycaster.setFromCamera(_ndc, camera);
              const hHits = _raycaster.intersectObjects(handles, false);
              if (hHits.length > 0) {
                const meta = hHits[0].object.userData as Partial<SpringJointHandleMeta>;
                if (
                  meta.isSpringJointHandle &&
                  meta.charId &&
                  meta.chainId &&
                  typeof meta.jointIndex === 'number'
                ) {
                  springHoveredHandle = {
                    charId: meta.charId,
                    chainId: meta.chainId,
                    jointIndex: meta.jointIndex,
                  };
                  syncCursor(false);
                }
              } else if (springHoveredHandle) {
                springHoveredHandle = null;
                syncCursor(false);
              }
            } else if (springHoveredHandle) {
              springHoveredHandle = null;
              syncCursor(false);
            }
          } else if (springHoveredHandle) {
            springHoveredHandle = null;
            syncCursor(false);
          }
        }
      }

      if (pinDragState) {
        const cur = stateRef.current;
        const plan = cur.sceneState.pinPathPlans?.[pinDragState.charId];
        if (!plan || !cur.onUpdatePinPathPlan) return;
        if (pinDragState.kind === 'waypoint') {
          const rect = refs.renderer.domElement.getBoundingClientRect();
          _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
          _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
          _raycaster.setFromCamera(_ndc, camera);
          if (_raycaster.ray.intersectPlane(_groundPlane, _groundHit)) {
            const wx = Number(THREE.MathUtils.clamp(_groundHit.x, -30, 30).toFixed(2));
            const wz = Number(THREE.MathUtils.clamp(_groundHit.z, -30, 30).toFixed(2));
            const nextWaypoints = [...plan.waypoints];
            if (pinDragState.isAutoPromote && nextWaypoints.length === 0) {
              if (pinDragState.virtualJoints && pinDragState.virtualJoints.length > 0) {
                for (const vj of pinDragState.virtualJoints) {
                  nextWaypoints.push([vj[0], vj[1]]);
                }
                const targetIdx = clampNum(pinDragState.waypointIdx, 0, nextWaypoints.length - 1);
                nextWaypoints[targetIdx] = [wx, wz];
                pinDragState.waypointIdx = targetIdx;
              } else {
                nextWaypoints.push([wx, wz]);
                pinDragState.waypointIdx = 0;
              }
              pinDragState.isAutoPromote = false;
            } else if (pinDragState.waypointIdx >= 0 && pinDragState.waypointIdx < nextWaypoints.length) {
              nextWaypoints[pinDragState.waypointIdx] = [wx, wz];
            }
            cur.onUpdatePinPathPlan(pinDragState.charId, { waypoints: nextWaypoints });
          }
        } else if (pinDragState.kind === 'redPin') {
          const hitSurf = raycastPinSurface(ev.clientX, ev.clientY);
          if (hitSurf) {
            cur.onUpdatePinPathPlan(pinDragState.charId, {
              redTargetPos: hitSurf.point,
              redTargetItemId: hitSurf.targetItemId,
            });
          }
        }
        return;
      }

      const curShaft = stateRef.current;
      if (!curShaft.isPreviewMode && curShaft.shaftDrawState && refs.customShaftRig) {
        const hitPt = raycastShaftDrawPoint(ev.clientX, ev.clientY, curShaft.shaftDrawState);
        if (hitPt) {
          refs.customShaftRig.updateDrawPreview({
            active: true,
            step: curShaft.shaftDrawState.step,
            targetPos: curShaft.shaftDrawState.targetPos,
            hoverPos: hitPt,
          });
        }
        return;
      }

      if (!dotDragState) return;
      const dx = ev.clientX - dotDragState.startClientX;
      const dy = ev.clientY - dotDragState.startClientY;
      if (!dotDragState.moved && Math.hypot(dx, dy) < 4) return;
      dotDragState.moved = true;

      const cur = stateRef.current;
      const sceneItem = cur.sceneState.items.find((i) => i.id === dotDragState!.charId);
      if (!sceneItem || sceneItem.locked || !cur.onUpdatePuppetJoint) return;

      if (dotDragState.mode === 'translate' && boneDragStart) {
        const targetWorld = boneDragStart.startProxyWorldPos
          .clone()
          .addScaledVector(dotDragState.camRight, dx * dotDragState.worldUnitsPerPx)
          .addScaledVector(dotDragState.camUp, -dy * dotDragState.worldUnitsPerPx);
        applyBoneTranslateTarget(boneDragStart, targetWorld, sceneItem, dotDragState.partDef, cur);
      } else {
        const sens = 1.1;
        const rawRx = dotDragState.startPose.rxDeg + dy * sens;
        const rawRy = ev.altKey
          ? dotDragState.startPose.ryDeg + dx * sens
          : dotDragState.startPose.ryDeg;
        const rawRz = ev.altKey
          ? dotDragState.startPose.rzDeg
          : dotDragState.startPose.rzDeg + dx * sens;
        const angles = clampAnglesForPart(
          dotDragState.partDef,
          rawRx,
          rawRy,
          rawRz,
          sceneItem.puppetClamp !== false
        );
        cur.onUpdatePuppetJoint(sceneItem.id, dotDragState.partDef.id, angles);
      }
    };

    const finishDotDrag = () => {
      if (springDrawer.isDrawing) {
        const cur = stateRef.current;
        const completed = springDrawer.finishStroke(cur.springBoneDrawSegments ?? 4);
        springOverlay.setDrawPreviewPoints([]);
        refs.gizmoDragging = false;
        refs.lastGizmoDragEndMs = performance.now();
        if (refs.controls) refs.controls.enabled = true;
        syncCursor(false);

        if (completed && cur.onCreateSpringBoneChain) {
          springSelectedCharId = completed.charId;
          springSelectedJointIdx = null;
          cur.onCreateSpringBoneChain(
            completed.charId,
            completed.jointsLocal,
            completed.anchorBinding
          );
        }
        return true;
      }
      if (springJointDragState) {
        springJointDragState = null;
        refs.gizmoDragging = false;
        refs.lastGizmoDragEndMs = performance.now();
        if (refs.controls) refs.controls.enabled = true;
        syncCursor(false);
        return true;
      }
      if (pinDragState) {
        pinDragState = null;
        refs.gizmoDragging = false;
        refs.lastGizmoDragEndMs = performance.now();
        if (refs.controls) refs.controls.enabled = true;
        return true;
      }
      if (!dotDragState) return false;
      const hadMoved = dotDragState.moved;
      dotDragState = null;
      boneDragStart = null;
      refs.gizmoDragging = false;
      if (hadMoved) {
        refs.lastGizmoDragEndMs = performance.now();
      }
      if (refs.controls) refs.controls.enabled = true;
      return hadMoved;
    };

    const onPointerUp = (ev: PointerEvent) => {
      syncModKeys(ev.ctrlKey);
      if (finishDotDrag()) return;
      if (wasGizmoDown || performance.now() - refs.lastGizmoDragEndMs < 120) return;
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      if (ev.button !== 0) return;

      const cur = stateRef.current;
      // Armed 2-click Volumetric Light Shaft line drawing (Target -> Source)
      if (!cur.isPreviewMode && cur.shaftDrawState && cur.onPickShaftDrawPoint) {
        const hitPt = raycastShaftDrawPoint(ev.clientX, ev.clientY, cur.shaftDrawState);
        if (hitPt) {
          cur.onPickShaftDrawPoint(hitPt);
          return;
        }
      }
      // Armed 3D Click-to-Place Red Marker or Ground Waypoint
      if (!cur.isPreviewMode && cur.pinClickMode && cur.pinClickMode !== 'none' && cur.onUpdatePinPathPlan) {
        const pinCharId =
          cur.activePinCharId ??
          cur.selectedIds.find((id) => cur.sceneState.items.some((i) => i.id === id && i.kind === 'character')) ??
          cur.sceneState.items.find((i) => i.kind === 'character')?.id ??
          null;
        if (pinCharId) {
          if (cur.pinClickMode === 'placeRed') {
            const hitSurf = raycastPinSurface(ev.clientX, ev.clientY);
            if (hitSurf) {
              cur.onUpdatePinPathPlan(pinCharId, {
                enabled: true,
                showInViewport: true,
                redTargetPos: hitSurf.point,
                redTargetItemId: hitSurf.targetItemId,
              });
              cur.onFinishPinClickMode?.();
              return;
            }
          } else if (cur.pinClickMode === 'addWaypoint') {
            const rect = refs.renderer.domElement.getBoundingClientRect();
            _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
            _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
            _raycaster.setFromCamera(_ndc, camera);
            if (_raycaster.ray.intersectPlane(_groundPlane, _groundHit)) {
              const plan = cur.sceneState.pinPathPlans?.[pinCharId];
              const wx = Number(THREE.MathUtils.clamp(_groundHit.x, -30, 30).toFixed(2));
              const wz = Number(THREE.MathUtils.clamp(_groundHit.z, -30, 30).toFixed(2));
              cur.onUpdatePinPathPlan(pinCharId, {
                enabled: true,
                showInViewport: true,
                waypoints: [...(plan?.waypoints ?? []), [wx, wz]],
              });
              cur.onFinishPinClickMode?.();
              return;
            }
          }
        }
      }

      const rect = refs.renderer.domElement.getBoundingClientRect();
      _ndc.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      _ndc.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      _raycaster.setFromCamera(_ndc, camera);

      const pickTargets: THREE.Object3D[] = [];
      if (!cur.isPreviewMode && refs.customShaftRig) {
        const shaftTargets = refs.customShaftRig.getPickTargets();
        for (let i = 0; i < shaftTargets.length; i++) {
          pickTargets.push(shaftTargets[i]);
        }
      }
      refs.itemGroups.forEach((entry) => {
        if (entry.group.visible) pickTargets.push(entry.group);
      });
      refs.lightGroups.forEach((entry) => {
        if (entry.group.visible && entry.fixtureVisuals.visible) {
          pickTargets.push(entry.group);
        }
      });
      refs.cameraGroups.forEach((grp) => {
        if (grp.visible) pickTargets.push(grp);
      });

      const hits = _raycaster.intersectObjects(pickTargets, true);
      let pickedId: string | null = null;
      let pickedShaftPart: ShaftHandlePart | null = null;
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj) {
          if (typeof obj.userData.storyLightShaftId === 'string') {
            pickedId = obj.userData.storyLightShaftId;
            if (
              obj.userData.shaftHandlePart === 'whole' ||
              obj.userData.shaftHandlePart === 'target' ||
              obj.userData.shaftHandlePart === 'source'
            ) {
              pickedShaftPart = obj.userData.shaftHandlePart;
            }
            break;
          }
          if (typeof obj.userData.storyItemId === 'string') {
            pickedId = obj.userData.storyItemId;
            break;
          }
          if (typeof obj.userData.storyLightId === 'string') {
            pickedId = obj.userData.storyLightId;
            break;
          }
          if (typeof obj.userData.storyCameraId === 'string') {
            pickedId = obj.userData.storyCameraId;
            break;
          }
          obj = obj.parent;
        }
      }

      if (!pickedId) {
        if (!ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
          cur.onSelectIds([]);
        }
        return;
      }

      if (pickedShaftPart) {
        cur.onSelectIds([pickedId]);
        cur.onChangeShaftHandleMode?.(pickedShaftPart);
        return;
      }

      if (ev.ctrlKey || ev.metaKey || ev.shiftKey) {
        if (cur.selectedIds.includes(pickedId)) {
          cur.onSelectIds(cur.selectedIds.filter((x) => x !== pickedId));
        } else {
          cur.onSelectIds([...cur.selectedIds, pickedId]);
        }
      } else {
        const charEntry = refs.itemGroups.get(pickedId);
        const allowJointPick = Boolean(
          cur.onSelectPuppetPart &&
            (cur.isAnimateMode ||
              cur.selectedPuppetPart != null ||
              cur.selectedIds[0] === pickedId)
        );
        let closestPart: StoryPuppetPartId | null = null;
        if (allowJointPick && charEntry && charEntry.kind === 'character' && hits.length > 0) {
          charEntry.group.updateMatrixWorld(true);
          charEntry.group.getWorldScale(_boxSize);
          const scaleFactor = Math.max(0.5, _boxSize.x, _boxSize.y, _boxSize.z);
          const hitPoint = hits[0].point;
          let closestDistSq = Math.pow(0.55 * scaleFactor, 2);
          for (const part of STORY_PUPPET_PARTS) {
            const bNode = resolvePuppetPartBoneNode(charEntry, part.role, false);
            if (bNode) {
              bNode.getWorldPosition(_jointWorldPos);
              const distSq = _jointWorldPos.distanceToSquared(hitPoint);
              if (distSq < closestDistSq) {
                closestDistSq = distSq;
                closestPart = part.id;
              }
            }
          }
        }
        if (closestPart) {
          cur.onSelectPuppetPart?.(closestPart, pickedId);
        } else {
          cur.onSelectIds([pickedId]);
        }
      }
    };

    const setCameraPoseDirty = (dirty: boolean) => {
      if (refs.lastCameraPoseDirty === dirty) return;
      refs.lastCameraPoseDirty = dirty;
      stateRef.current.onCameraPoseDirtyChange?.(dirty);
    };

    const onViewportWheel = () => {
      const cur = stateRef.current;
      const activeCamId = cur.sceneState.activeCameraId;
      if (activeCamId === 'studio' || cur.viewLocked || cur.isPlaying) return;
      refs.userAdjustedCamOverride = { cameraId: activeCamId, playhead: cur.playhead };
      setCameraPoseDirty(true);
    };

    const onControlsEnd = () => {
      refs.controlsDragging = false;
      const cur = stateRef.current;
      const activeCamId = cur.sceneState.activeCameraId;
      if (activeCamId !== 'studio') {
        refs.userAdjustedCamOverride = { cameraId: activeCamId, playhead: cur.playhead };
        setCameraPoseDirty(true);
        const hasCues = cameraHasTimelineCues(cur.sceneState.cameraLookCues, activeCamId);
        // Protect keyed camera presets & earlier keys — only auto-write base camera pose when unkeyed
        if (hasCues) return;

        const activeCamDef = cur.sceneState.cameras.find((c) => c.id === activeCamId);
        let updatedFollowOffset: [number, number, number] | undefined;
        if (activeCamDef?.followItemId && activeCamDef.followOffset) {
          const fEntry = refs.itemGroups.get(activeCamDef.followItemId);
          if (fEntry) {
            const yaw = activeCamDef.id.startsWith('cam_ai_') ? 0 : fEntry.group.rotation.y;
            const fwdX = Math.sin(yaw);
            const fwdZ = Math.cos(yaw);
            const rightX = Math.cos(yaw);
            const rightZ = -Math.sin(yaw);
            let baseX = fEntry.group.position.x;
            let baseY = fEntry.group.position.y;
            let baseZ = fEntry.group.position.z;
            if (fEntry.kind === 'character' && activeCamDef.lookAtBone === 'head') {
              const scaleY = Math.max(0.2, Math.abs(fEntry.group.scale.y || 1));
              const rt = fEntry.runtime;
              const charH = rt ? Math.max(0.55, rt.boundsSize.y * scaleY) : 1.75 * scaleY;
              const crownLocalY = rt
                ? (rt.boundsCenter.y + rt.boundsSize.y * 0.5) * scaleY
                : 1.75 * scaleY;
              baseY = fEntry.group.position.y + crownLocalY - charH * 0.17;
              const headNode = resolveCharacterBoneNode(fEntry, 'head');
              if (headNode && activeCamDef.followItemId === activeCamDef.lookAtItemId) {
                headNode.getWorldPosition(_camHeadWorldPos);
                baseX = _camHeadWorldPos.x;
                baseZ = _camHeadWorldPos.z;
              }
            }
            const dx = camera.position.x - baseX;
            const dy = camera.position.y - baseY;
            const dz = camera.position.z - baseZ;
            updatedFollowOffset = [
              round2(dx * rightX + dz * rightZ),
              round2(dy),
              round2(dx * fwdX + dz * fwdZ),
            ];
          }
        }
        const nextCamPos: [number, number, number] = [
          round2(camera.position.x),
          round2(camera.position.y),
          round2(camera.position.z),
        ];
        const nextCamTgt: [number, number, number] = [
          round2(refs.controls.target.x),
          round2(refs.controls.target.y),
          round2(refs.controls.target.z),
        ];
        refs.lastSelfWrittenCamPoseSig = `${activeCamId}:${nextCamPos.join(',')}:${nextCamTgt.join(',')}:${round2(activeCamDef?.fov ?? camera.fov)}`;
        cur.onUpdateCamera(activeCamId, {
          position: nextCamPos,
          target: nextCamTgt,
          ...(updatedFollowOffset ? { followOffset: updatedFollowOffset } : {}),
        });
      }
    };

    const bindDomControls = (domEl: HTMLElement, targetVec = new THREE.Vector3(0, 0.85, 0)) => {
      transformControls = new TransformControls(camera, domEl);
      transformControls.setSize(0.85);
      const gizmoHelper = transformControls.getHelper();
      gizmoHelper.renderOrder = 1000;
      scene.add(gizmoHelper);
      transformControls.addEventListener('dragging-changed', onGizmoDraggingChanged);
      transformControls.addEventListener('objectChange', onGizmoObjectChange);

      controls = new OrbitControls(camera, domEl);
      controls.target.copy(targetVec);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 0.8;
      controls.maxDistance = 120;
      controls.screenSpacePanning = true;
      const handleControlsStart = () => {
        refs.controlsDragging = true;
        cancelCamGoal();
        if (!stateRef.current.viewLocked) {
          stateRef.current.onUserOrbitStart?.();
        }
      };
      attachCursorMagnify(controls, camera, domEl, { onMagnifyStart: handleControlsStart });
      controls.update();
      controls.addEventListener('start', handleControlsStart);
      controls.addEventListener('end', onControlsEnd);

      domEl.addEventListener('pointerdown', onPointerDown, { capture: true });
      domEl.addEventListener('pointerup', onPointerUp);
      domEl.addEventListener('wheel', onViewportWheel, { passive: true });
      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', finishDotDrag);

      refs.transformControls = transformControls;
      refs.controls = controls;
      syncModKeys(ctrlHeld);
    };

    const unbindDomControls = () => {
      const domEl = refs.renderer.domElement;
      domEl.removeEventListener('pointerdown', onPointerDown, { capture: true });
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('wheel', onViewportWheel);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', finishDotDrag);
      if (refs.transformControls) {
        refs.transformControls.removeEventListener('dragging-changed', onGizmoDraggingChanged);
        refs.transformControls.removeEventListener('objectChange', onGizmoObjectChange);
        scene.remove(refs.transformControls.getHelper());
        refs.transformControls.detach();
        refs.transformControls.dispose();
      }
      if (refs.controls) {
        refs.controls.removeEventListener('start', cancelCamGoal);
        refs.controls.removeEventListener('end', onControlsEnd);
        refs.controls.dispose();
      }
    };

    bindDomControls(renderer.domElement);

    const resizeObserver = new ResizeObserver(() => {
      if (refs.offlineRenderBusy) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      refs.renderer.setSize(w, h);
      refs.postPipeline?.setSize(w, h);
    });
    resizeObserver.observe(container);

    let active = true;
    let frameId = 0;
    let lastTime = performance.now();
    let lastStatsEmitMs = 0;
    let lastStatsSelKey = '';
    let cpuWorkAccMs = 0;
    let cpuWindowStartMs = lastTime;
    let govFrames = 0;
    let govWindowStartMs = lastTime;
    let govLowStreak = 0;
    let govHighStreak = 0;
    let lastCullCamId = refs.activeCameraIdApplied;
    let lastCamPoseEmitMs = 0;

    function afterDraw(cb: () => void) {
      const activeRenderer = refs.renderer;
      const gl =
        typeof activeRenderer.getContext === 'function'
          ? (activeRenderer.getContext() as Partial<WebGL2RenderingContext> | null)
          : null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 65);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE ?? 0x9117, 0);
      gl.flush?.();
      const poll = () => {
        if (!active) {
          if (sync) gl.deleteSync?.(sync);
          return;
        }
        const status = sync ? gl.clientWaitSync?.(sync, 0, 0) : gl.ALREADY_SIGNALED;
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
          if (sync) gl.deleteSync?.(sync);
          cb();
        } else {
          frameId = window.setTimeout(poll, 14);
        }
      };
      frameId = window.setTimeout(poll, 14);
    }

    const emitTelemetryIfDue = (cur: typeof stateRef.current, nowMs: number) => {
      if (!cur.onStatsChange) return;
      const selKey = cur.selectedIds.join(',');
      if (nowMs - lastStatsEmitMs < 450 && selKey === lastStatsSelKey) return;

      const gizmoHelper = refs.transformControls?.getHelper();
      let totalTriangles = 0;
      const seenGeos = new Set<THREE.BufferGeometry>();
      const seenTexs = new Set<THREE.Texture>();
      let vramBytes = 0;

      // Visible scene triangles (excluding editor gizmos/helpers)
      _traverseStack.length = 0;
      _traverseStack.push(scene);
      while (_traverseStack.length > 0) {
        const obj = _traverseStack.pop()!;
        if (
          obj === gizmoHelper ||
          obj === refs.selectionBox ||
          obj === refs.gridHelper ||
          obj === refs.originMarker ||
          obj === refs.jointIndicator ||
          obj === refs.boneProxy ||
          obj === refs.shaftProxy ||
          obj === refs.customShaftRig?.handlesGroup ||
          obj === refs.customShaftRig?.previewGroup ||
          obj === refs.pinRig.root
        ) {
          continue;
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) {
            vramBytes += estimateGeometryBytes(mesh.geometry, seenGeos);
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (let mIdx = 0; mIdx < mats.length; mIdx++) {
            const mat = mats[mIdx] as unknown as Record<string, unknown> | null | undefined;
            if (!mat) continue;
            for (let kIdx = 0; kIdx < TEXTURE_MATERIAL_KEYS.length; kIdx++) {
              const t = mat[TEXTURE_MATERIAL_KEYS[kIdx]] as THREE.Texture | undefined;
              if (t && (t as unknown as { isTexture?: boolean }).isTexture) {
                vramBytes += estimateTextureBytes(t, seenTexs);
              }
            }
          }
        }
        const children = obj.children;
        for (let i = 0; i < children.length; i++) {
          _traverseStack.push(children[i]);
        }
      }

      // Count visible scene triangles cleanly (pruning hidden branches)
      _traverseStack.length = 0;
      _traverseStack.push(scene);
      while (_traverseStack.length > 0) {
        const obj = _traverseStack.pop()!;
        if (
          !obj.visible ||
          obj === gizmoHelper ||
          obj === refs.selectionBox ||
          obj === refs.gridHelper ||
          obj === refs.originMarker ||
          obj === refs.jointIndicator ||
          obj === refs.boneProxy ||
          obj === refs.shaftProxy ||
          obj === refs.customShaftRig?.handlesGroup ||
          obj === refs.customShaftRig?.previewGroup ||
          obj === refs.pinRig.root
        ) {
          continue;
        }
        if ((obj as THREE.Mesh).isMesh) {
          totalTriangles += countMeshTriangles(obj as THREE.Mesh);
        }
        const children = obj.children;
        for (let i = 0; i < children.length; i++) {
          _traverseStack.push(children[i]);
        }
      }

      if (scene.environment && (scene.environment as unknown as { isTexture?: boolean }).isTexture) {
        vramBytes += estimateTextureBytes(scene.environment, seenTexs);
      }
      if (scene.background && (scene.background as unknown as { isTexture?: boolean }).isTexture) {
        vramBytes += estimateTextureBytes(scene.background as THREE.Texture, seenTexs);
      }
      const domEl = refs.renderer.domElement;
      if (domEl && domEl.width > 0 && domEl.height > 0) {
        vramBytes += domEl.width * domEl.height * 8;
      }

      let selectedTriangles = 0;
      for (let i = 0; i < cur.selectedIds.length; i++) {
        const id = cur.selectedIds[i];
        const selObj =
          refs.itemGroups.get(id)?.group ??
          refs.lightGroups.get(id)?.group ??
          refs.cameraGroups.get(id);
        if (selObj) {
          selectedTriangles += countObjectTriangles(selObj);
        }
      }

      const elapsedWindow = Math.max(1, nowMs - cpuWindowStartMs);
      const cpuPct =
        nowMs - lastStatsEmitMs >= 450
          ? Math.min(100, Math.max(0, Math.round((cpuWorkAccMs / elapsedWindow) * 100)))
          : Math.min(100, Math.max(0, Math.round((cpuWorkAccMs / elapsedWindow) * 100)));

      if (nowMs - lastStatsEmitMs >= 450) {
        cpuWorkAccMs = 0;
        cpuWindowStartMs = nowMs;
        lastStatsEmitMs = nowMs;
      }
      lastStatsSelKey = selKey;

      cur.onStatsChange({
        totalTriangles,
        selectedTriangles,
        vramMb: Math.round((vramBytes / (1024 * 1024)) * 10) / 10,
        cpuPct,
      });
    };

    const executeFrame = (
      now: number,
      dt: number,
      isOffline: boolean,
      allowOfflineBreath: boolean,
    ) => {
      const effElapsedSec =
        isOffline && refs.offlineElapsedSec !== null ? refs.offlineElapsedSec : now * 0.001;
      try {
        const cur = stateRef.current;
        const look = cur.sceneState.look;

        // Environment / Atmosphere / Backdrop / Exposure
        const backdropDef =
          STORY_BACKDROPS.find((b) => b.id === look.backdropId) ?? STORY_BACKDROPS[0];
        if (!cur.sceneState.worldImported) {
          const desiredBg = look.skyColor || backdropDef.skyColor;
          if ((refs.scene.background as THREE.Color | null)?.getHexString) {
            refs.scene.background = new THREE.Color(desiredBg);
          }
          refs.groundMat.color.set(backdropDef.groundColor);
        }

        if (look.fogDensity > 0.005) {
          const fogHex = look.fogColor || backdropDef.skyColor;
          if (!refs.scene.fog || !(refs.scene.fog instanceof THREE.FogExp2)) {
            refs.scene.fog = new THREE.FogExp2(fogHex, look.fogDensity * 0.06);
          } else {
            refs.scene.fog.color.set(fogHex);
            refs.scene.fog.density = look.fogDensity * 0.06;
          }
        } else if (!cur.sceneState.worldImported) {
          refs.scene.fog = null;
        }

        if (cur.sceneState.worldImported && cur.currentLevel) {
          const skyDome =
            (refs.scene.userData.__makerSkyDome as THREE.Mesh | undefined) ??
            (refs.scene.getObjectByName('maker-skydome') as THREE.Mesh | undefined);
          if (skyDome) {
            skyDome.visible = true;
            skyDome.scale.setScalar(1);
            if (look.skyDomeEnabled) {
              const moodDef =
                STORY_SKY_MOOD_PRESETS.find((m) => m.id === (look.skyMoodId ?? 'clear')) ??
                STORY_SKY_MOOD_PRESETS[1];
              const skyU = skyDome.userData?.skyUniforms as
                | {
                    uZenith?: { value: THREE.Color };
                    uMidSky?: { value: THREE.Color };
                    uHorizon?: { value: THREE.Color };
                    uHorizonBand?: { value: number };
                    uHorizonContrast?: { value: number };
                    uSkyVignette?: { value: number };
                    uCloudDensity?: { value: number };
                    uCloudOpacity?: { value: number };
                    uCloudSoftness?: { value: number };
                    uCloudSeparation?: { value: number };
                    uCloudEdgeDetail?: { value: number };
                    uCloudHeightNorm?: { value: number };
                    uCloudScale?: { value: number };
                    uCloudColor?: { value: THREE.Color };
                    uCloudTopLight?: { value: number };
                    uCloudShadowColor?: { value: THREE.Color };
                    uCloudShadowOverride?: { value: number };
                    uCloudShadowDepth?: { value: number };
                    uStormFactor?: { value: number };
                  }
                | undefined;
              const stormActive = Boolean(look.stormClouds || look.weatherKind === 'storm');
              const stormVal = stormActive
                ? THREE.MathUtils.clamp(look.stormIntensity ?? 0.75, 0, 1)
                : 0;
              refs.scene.userData.__makerCloudSpeed = THREE.MathUtils.clamp(
                look.cloudSpeed ?? 0.85,
                0,
                3
              );
              refs.scene.userData.__makerStormFactor = stormVal;
              refs.scene.userData.__makerStormLightning = stormActive;
              if (skyU) {
                if (look.skyMoodId && look.skyMoodId !== 'studio') {
                  skyU.uZenith?.value.set(look.skyZenithColor || moodDef.zenithColor);
                  skyU.uMidSky?.value.set(look.skyMidColor || moodDef.midColor);
                  skyU.uHorizon?.value.set(look.skyColor || moodDef.horizonColor);
                } else {
                  if (look.skyZenithColor) skyU.uZenith?.value.set(look.skyZenithColor);
                  if (look.skyMidColor) skyU.uMidSky?.value.set(look.skyMidColor);
                  if (look.skyColor) skyU.uHorizon?.value.set(look.skyColor);
                }
                if (skyU.uHorizonBand) {
                  skyU.uHorizonBand.value = THREE.MathUtils.clamp(look.skyHorizonBand ?? 0.34, 0.1, 0.9);
                }
                if (skyU.uHorizonContrast) {
                  skyU.uHorizonContrast.value = THREE.MathUtils.clamp(look.skyHorizonContrast ?? 1.0, 0.55, 1.65);
                }
                if (skyU.uSkyVignette) {
                  skyU.uSkyVignette.value = THREE.MathUtils.clamp(look.skyVignette ?? 0.0, 0, 1);
                }
                if (skyU.uCloudDensity) {
                  skyU.uCloudDensity.value = THREE.MathUtils.clamp(
                    look.cloudDensity ?? moodDef.defaultCloudDensity,
                    0,
                    1
                  );
                }
                if (skyU.uCloudOpacity) {
                  skyU.uCloudOpacity.value = THREE.MathUtils.clamp(look.cloudOpacity ?? 0.85, 0, 1);
                }
                if (skyU.uCloudSoftness) {
                  skyU.uCloudSoftness.value = THREE.MathUtils.clamp(look.cloudSoftness ?? 0.62, 0.05, 1.0);
                }
                if (skyU.uCloudSeparation) {
                  skyU.uCloudSeparation.value = THREE.MathUtils.clamp(look.cloudSeparation ?? 0.0, 0, 1);
                }
                if (skyU.uCloudEdgeDetail) {
                  skyU.uCloudEdgeDetail.value = THREE.MathUtils.clamp(look.cloudEdgeDetail ?? 0.65, 0, 1);
                }
                if (skyU.uCloudScale) {
                  skyU.uCloudScale.value = THREE.MathUtils.clamp(look.cloudScale ?? 1.0, 0.5, 2.0);
                }
                if (skyU.uCloudHeightNorm) {
                  skyU.uCloudHeightNorm.value = THREE.MathUtils.clamp(
                    ((look.cloudHeight ?? 0) + 20) / 80,
                    0,
                    1
                  );
                }
                if (skyU.uStormFactor) skyU.uStormFactor.value = stormVal;
                if (skyU.uCloudColor) {
                  skyU.uCloudColor.value
                    .set(look.cloudTopColor || moodDef.cloudColor)
                    .lerp(_storyCloudCol.set('#4D5868'), stormVal * 0.65);
                }
                if (skyU.uCloudTopLight) {
                  skyU.uCloudTopLight.value = THREE.MathUtils.clamp(look.cloudTopLight ?? 1.05, 0.35, 1.9);
                }
                if (skyU.uCloudShadowOverride) {
                  skyU.uCloudShadowOverride.value = look.cloudShadowColor ? 1.0 : 0.0;
                }
                if (skyU.uCloudShadowColor && look.cloudShadowColor) {
                  skyU.uCloudShadowColor.value.set(look.cloudShadowColor);
                }
                if (skyU.uCloudShadowDepth) {
                  skyU.uCloudShadowDepth.value = THREE.MathUtils.clamp(look.cloudShadowDepth ?? 0.55, 0, 1.5);
                }
              }
            }
          }
          const starsObj =
            (refs.scene.userData.__makerStars as THREE.Object3D | undefined) ??
            refs.scene.getObjectByName('maker-stars');
          if (starsObj) starsObj.scale.setScalar(1);
          syncSkyDomeToCamera(refs.scene, camera.position);
          updateSkyClouds(
            refs.scene,
            effElapsedSec,
            look.skyDomeEnabled ? (look.weatherWind ?? 0.4) : (cur.currentLevel.wind ?? 0.4)
          );
        } else if (look.skyDomeEnabled) {
          ensureSkyDome(refs.scene);
          const skyDome =
            (refs.scene.userData.__makerSkyDome as THREE.Mesh | undefined) ??
            (refs.scene.getObjectByName('maker-skydome') as THREE.Mesh | undefined);
          const starsObj =
            (refs.scene.userData.__makerStars as THREE.Points | undefined) ??
            (refs.scene.getObjectByName('maker-stars') as THREE.Points | undefined);
          const cloudsObj =
            (refs.scene.userData.__makerClouds as THREE.Object3D | undefined) ??
            refs.scene.getObjectByName('maker-clouds');
          if (cloudsObj) cloudsObj.visible = false;
          const moodDef =
            STORY_SKY_MOOD_PRESETS.find((m) => m.id === (look.skyMoodId ?? 'clear')) ??
            STORY_SKY_MOOD_PRESETS[1];
          const stormActive = Boolean(look.stormClouds || look.weatherKind === 'storm');
          const stormVal = stormActive
            ? THREE.MathUtils.clamp(look.stormIntensity ?? 0.75, 0, 1)
            : 0;
          const sunAzRad = ((look.sunAngleDeg ?? 42) * Math.PI) / 180;
          const sunElRad = (THREE.MathUtils.clamp(look.sunElevationDeg ?? 46, 5, 85) * Math.PI) / 180;
          const keyLightDefSky =
            cur.sceneState.lights.find(
              (l) => l.kind === 'directional' && l.visible && !l.isolateToTarget
            ) ?? cur.sceneState.lights.find((l) => l.kind === 'directional');
          refs.scene.userData.__makerCloudSpeed = THREE.MathUtils.clamp(
            look.cloudSpeed ?? 0.85,
            0,
            3
          );
          refs.scene.userData.__makerStormFactor = stormVal;
          refs.scene.userData.__makerStormLightning = stormActive;
          if (skyDome) {
            skyDome.visible = true;
            // Fit inside Studio 450m far plane while keeping crisp depth precision for DoF & Mist
            skyDome.scale.setScalar(0.14);
            const skyU = skyDome.userData?.skyUniforms as
              | {
                  uZenith?: { value: THREE.Color };
                  uMidSky?: { value: THREE.Color };
                  uHorizon?: { value: THREE.Color };
                  uHorizonBand?: { value: number };
                  uHorizonContrast?: { value: number };
                  uSkyVignette?: { value: number };
                  uSunDir?: { value: THREE.Vector3 };
                  uSunColor?: { value: THREE.Color };
                  uSunVisible?: { value: number };
                  uWarmGlow?: { value: number };
                  uMoonVis?: { value: number };
                  uCloudDensity?: { value: number };
                  uCloudOpacity?: { value: number };
                  uCloudSoftness?: { value: number };
                  uCloudSeparation?: { value: number };
                  uCloudEdgeDetail?: { value: number };
                  uCloudHeightNorm?: { value: number };
                  uCloudScale?: { value: number };
                  uCloudColor?: { value: THREE.Color };
                  uCloudTopLight?: { value: number };
                  uCloudShadowColor?: { value: THREE.Color };
                  uCloudShadowOverride?: { value: number };
                  uCloudShadowDepth?: { value: number };
                  uStormFactor?: { value: number };
                  uLightningFlash?: { value: number };
                }
              | undefined;
            if (skyU) {
              _storySkyZenith.set(look.skyZenithColor || moodDef.zenithColor);
              _storySkyMid.set(look.skyMidColor || moodDef.midColor);
              _storySkyHorizon.set(look.skyColor || moodDef.horizonColor);
              if (stormVal > 0.01) {
                _storySkyZenith.lerp(_storyCloudCol.set('#161D28'), stormVal * 0.72);
                _storySkyHorizon.lerp(_storyCloudCol.set('#4D5A6B'), stormVal * 0.65);
              }
              skyU.uZenith?.value.copy(_storySkyZenith);
              skyU.uMidSky?.value.copy(_storySkyMid);
              skyU.uHorizon?.value.copy(_storySkyHorizon);
              if (skyU.uHorizonBand) {
                skyU.uHorizonBand.value = THREE.MathUtils.clamp(look.skyHorizonBand ?? 0.34, 0.1, 0.9);
              }
              if (skyU.uHorizonContrast) {
                skyU.uHorizonContrast.value = THREE.MathUtils.clamp(look.skyHorizonContrast ?? 1.0, 0.55, 1.65);
              }
              if (skyU.uSkyVignette) {
                skyU.uSkyVignette.value = THREE.MathUtils.clamp(look.skyVignette ?? 0.0, 0, 1);
              }
              skyU.uSunDir?.value
                .set(
                  Math.cos(sunAzRad) * Math.cos(sunElRad),
                  Math.sin(sunElRad),
                  Math.sin(sunAzRad) * Math.cos(sunElRad)
                )
                .normalize();
              skyU.uSunColor?.value.set(keyLightDefSky?.color ?? '#FFF2CC');
              if (skyU.uSunVisible) {
                skyU.uSunVisible.value = moodDef.sunVisible && !stormActive ? 1.0 : 0.0;
              }
              if (skyU.uWarmGlow) skyU.uWarmGlow.value = moodDef.warmGlow;
              if (skyU.uMoonVis) skyU.uMoonVis.value = moodDef.nightFactor > 0.4 ? 0.9 : 0.0;
              if (skyU.uCloudDensity) {
                skyU.uCloudDensity.value = THREE.MathUtils.clamp(
                  look.cloudDensity ?? moodDef.defaultCloudDensity,
                  0,
                  1
                );
              }
              if (skyU.uCloudOpacity) {
                skyU.uCloudOpacity.value = THREE.MathUtils.clamp(look.cloudOpacity ?? 0.85, 0, 1);
              }
              if (skyU.uCloudSoftness) {
                skyU.uCloudSoftness.value = THREE.MathUtils.clamp(look.cloudSoftness ?? 0.62, 0.05, 1.0);
              }
              if (skyU.uCloudSeparation) {
                skyU.uCloudSeparation.value = THREE.MathUtils.clamp(look.cloudSeparation ?? 0.0, 0, 1);
              }
              if (skyU.uCloudEdgeDetail) {
                skyU.uCloudEdgeDetail.value = THREE.MathUtils.clamp(look.cloudEdgeDetail ?? 0.65, 0, 1);
              }
              if (skyU.uCloudHeightNorm) {
                skyU.uCloudHeightNorm.value = THREE.MathUtils.clamp(
                  ((look.cloudHeight ?? 0) + 20) / 80,
                  0,
                  1
                );
              }
              if (skyU.uCloudScale) {
                skyU.uCloudScale.value = THREE.MathUtils.clamp(look.cloudScale ?? 1.0, 0.5, 2.0);
              }
              if (skyU.uCloudColor) {
                skyU.uCloudColor.value
                  .set(look.cloudTopColor || moodDef.cloudColor)
                  .lerp(_storyCloudCol.set('#4D5868'), stormVal * 0.68);
              }
              if (skyU.uCloudTopLight) {
                skyU.uCloudTopLight.value = THREE.MathUtils.clamp(look.cloudTopLight ?? 1.05, 0.35, 1.9);
              }
              if (skyU.uCloudShadowOverride) {
                skyU.uCloudShadowOverride.value = look.cloudShadowColor ? 1.0 : 0.0;
              }
              if (skyU.uCloudShadowColor && look.cloudShadowColor) {
                skyU.uCloudShadowColor.value.set(look.cloudShadowColor);
              }
              if (skyU.uCloudShadowDepth) {
                skyU.uCloudShadowDepth.value = THREE.MathUtils.clamp(look.cloudShadowDepth ?? 0.55, 0, 1.5);
              }
              if (skyU.uStormFactor) skyU.uStormFactor.value = stormVal;
              if (!stormActive && skyU.uLightningFlash) skyU.uLightningFlash.value = 0;
            }
          }
          if (starsObj) {
            starsObj.scale.setScalar(0.14);
            starsObj.visible = moodDef.nightFactor > 0.35;
            starsObj.userData.baseOpacity = THREE.MathUtils.clamp(
              moodDef.nightFactor * 0.92 * (1 - (look.cloudDensity ?? 0.4) * 0.55),
              0,
              1
            );
          }
          syncSkyDomeToCamera(refs.scene, camera.position);
          updateSkyClouds(refs.scene, effElapsedSec, look.weatherWind ?? 0.4);
        } else {
          const skyDome =
            (refs.scene.userData.__makerSkyDome as THREE.Mesh | undefined) ??
            (refs.scene.getObjectByName('maker-skydome') as THREE.Mesh | undefined);
          if (skyDome) skyDome.visible = false;
          const starsObj =
            (refs.scene.userData.__makerStars as THREE.Object3D | undefined) ??
            refs.scene.getObjectByName('maker-stars');
          if (starsObj) starsObj.visible = false;
          const cloudsObj =
            (refs.scene.userData.__makerClouds as THREE.Object3D | undefined) ??
            refs.scene.getObjectByName('maker-clouds');
          if (cloudsObj) cloudsObj.visible = false;
        }

        const cinema = resolveStoryCinemaSettings(look);
        const targetTm =
          cinema.toneMapping === 'aces'
            ? THREE.ACESFilmicToneMapping
            : THREE.AgXToneMapping;
        if (refs.renderer.toneMapping !== targetTm) {
          refs.renderer.toneMapping = targetTm;
        }
        refs.renderer.toneMappingExposure = THREE.MathUtils.clamp(look.exposure, 0.35, 2.2);
        const soloLightId = look.soloLightId || null;
        const allowAmbientLight = !soloLightId || soloLightId === 'ambient';
        const allowRimLight = !soloLightId || soloLightId === 'rim';
        const allowIblLight = !soloLightId || soloLightId === 'ibl';
        refs.hemiLight.intensity = allowAmbientLight
          ? Math.max(0, look.ambientFill / Math.max(0.65, look.contrast))
          : 0;
        refs.rimLight.intensity = allowRimLight
          ? Math.max(0, cinema.rimLightIntensity) * look.contrast
          : 0;
        refs.rimLight.color.set(cinema.rimLightColor || '#F3C454');

        const targetShadowRes = refs.isSoftwareGl
          ? 512
          : cinema.shadowQuality === 'ultra'
          ? 4096
          : cinema.shadowQuality === 'high'
          ? 2048
          : cinema.shadowQuality === 'low'
          ? 512
          : 1024;

        // Sync Lights
        for (const lDef of cur.sceneState.lights) {
          const lEntry = refs.lightGroups.get(lDef.id);
          if (!lEntry) continue;
          const isSoloed = Boolean(soloLightId && soloLightId === lDef.id);
          const effectiveVisible = lDef.visible || isSoloed;
          const isLinked = Boolean(lDef.assignedItemId && refs.itemGroups.has(lDef.assignedItemId));
          const isIsolated = Boolean(effectiveVisible && lDef.isolateToTarget && isLinked);
          const mutedBySolo = Boolean(soloLightId && soloLightId !== lDef.id);
          lEntry.group.visible = effectiveVisible;
          lEntry.fixtureVisuals.visible =
            !cur.isPreviewMode &&
            cur.sceneState.showLightIcons !== false &&
            cur.selectedIds.includes(lDef.id);
          if (!isLinked && (!refs.gizmoDragging || cur.selectedIds[0] !== lDef.id)) {
            lEntry.group.position.set(lDef.position[0], lDef.position[1], lDef.position[2]);
          }
          lEntry.bulbMat.color.set(lDef.color);
          lEntry.light.color.set(lDef.color);
          const contrastScale = lDef.kind === 'directional' ? look.contrast : 1;
          lEntry.light.intensity =
            isIsolated || mutedBySolo
              ? 0
              : (lDef.kind === 'point' ? lDef.intensity * 3.2 : lDef.intensity) * contrastScale;
          lEntry.light.castShadow = isIsolated || mutedBySolo ? false : lDef.castShadow;
          if (lEntry.light instanceof THREE.PointLight) {
            const ptDist = Math.max(1, lDef.falloffDistance ?? 18);
            lEntry.light.distance = ptDist;
            lEntry.light.shadow.bias = -0.0008;
            lEntry.light.shadow.normalBias = 0.03;
            if (Math.abs(lEntry.light.shadow.camera.far - ptDist) > 0.5) {
              lEntry.light.shadow.camera.far = Math.max(6, ptDist);
              lEntry.light.shadow.camera.updateProjectionMatrix();
            }
          }
          if (lEntry.light instanceof THREE.DirectionalLight) {
            if (!isLinked) {
              lEntry.light.target.position.set(lDef.target[0], lDef.target[1], lDef.target[2]);
              lEntry.light.target.updateMatrixWorld();
              lEntry.fixtureVisuals.lookAt(lDef.target[0], lDef.target[1], lDef.target[2]);
            }
            lEntry.light.shadow.radius = 1 + lDef.softness * 5;
            const spread = THREE.MathUtils.clamp(
              look.shadowSpread ?? (cur.sceneState.worldImported ? 22 : 10),
              4,
              60
            );
            const sc = lEntry.light.shadow.camera;
            if (
              sc.left !== -spread ||
              sc.right !== spread ||
              sc.top !== spread ||
              sc.bottom !== -spread
            ) {
              sc.left = -spread;
              sc.right = spread;
              sc.top = spread;
              sc.bottom = -spread;
              sc.near = 0.5;
              sc.far = Math.max(95, spread * 4.5);
              sc.updateProjectionMatrix();
              lEntry.light.shadow.needsUpdate = true;
            }
            lEntry.light.shadow.bias = -0.0005;
            lEntry.light.shadow.normalBias = cur.sceneState.worldImported ? 0.04 : 0.025;
            if (lEntry.light.shadow.mapSize.x !== targetShadowRes) {
              lEntry.light.shadow.map?.dispose();
              lEntry.light.shadow.map = null;
              lEntry.light.shadow.mapSize.set(targetShadowRes, targetShadowRes);
              lEntry.light.shadow.needsUpdate = true;
            }
          }
        }

        // Grid visibility
        refs.gridHelper.visible = cur.sceneState.showGrid && !cur.isPreviewMode;
        refs.originMarker.visible = cur.sceneState.showGrid && !cur.isPreviewMode;
        refs.groundMesh.visible = !cur.sceneState.worldImported;

        // Pass 1: Update Characters & Unparented Props
        const camSwitchedThisFrame = lastCullCamId !== cur.sceneState.activeCameraId;
        lastCullCamId = cur.sceneState.activeCameraId;
        let hasLiveCullFrustum = false;
        if (!isOffline && !camSwitchedThisFrame) {
          _storyCullProjScreen.multiplyMatrices(
            refs.camera.projectionMatrix,
            refs.camera.matrixWorldInverse
          );
          const camWithDepth = refs.camera as THREE.PerspectiveCamera & { reversedDepth?: boolean };
          _storyCullFrustum.setFromProjectionMatrix(
            _storyCullProjScreen,
            refs.camera.coordinateSystem,
            camWithDepth.reversedDepth
          );
          hasLiveCullFrustum = true;
        }
        const useShotCompiled = Boolean(cur.previewCompiledScene && !cur.isPlaying && !isOffline);
        const evalPlayhead = useShotCompiled
          ? (cur.previewShotStartNorm ?? 0) +
            Math.max(0, Math.min(1, cur.previewShotProgress ?? 0)) *
              Math.max(0.0001, (cur.previewShotEndNorm ?? 1) - (cur.previewShotStartNorm ?? 0))
          : isOffline && refs.offlinePlayheadNorm !== null
          ? refs.offlinePlayheadNorm
          : cur.playhead;
        const evalDuration = useShotCompiled
          ? cur.previewCompiledScene!.duration
          : cur.sceneState.duration;
        if (!cur.storyAnimPreview?.active) {
          animPreviewClockRef.current.presetId = '';
        }
        if (!cur.storyMixPreview?.active) {
          mixPreviewClockRef.current.sig = '';
        }

        for (const rawItem of cur.sceneState.items) {
          if (rawItem.kind === 'audio') continue;
          const item =
            useShotCompiled && rawItem.kind === 'character'
              ? cur.previewCompiledScene!.items.find((x) => x.id === rawItem.id) ?? rawItem
              : rawItem;
          const entry = refs.itemGroups.get(item.id);
          if (!entry) continue;
          entry.group.visible = item.visible;
          if (!item.visible) continue;

          // Update surface material overrides if needed
          if (item.kind === 'object') {
            const matSig = `${item.styleTint ?? ''}|${item.roughness ?? ''}|${item.textureStyle ?? ''}|${item.opacity ?? 1}|${look.renderStyle}|${JSON.stringify(item.pbrChannelGrades ?? null)}|${JSON.stringify(item.pbrMaterialGrades ?? null)}`;
            if (entry.lastMatSig !== matSig) {
              applyMaterialLookOverrides(entry.group, item, look.renderStyle);
              entry.lastMatSig = matSig;
            }
          } else if (item.kind === 'character') {
            const cinemaMatSig = `${cinema.velvetSheenEnabled ? 1 : 0}|${cinema.velvetSheenStrength.toFixed(2)}|${cinema.wetEyesEnabled ? 1 : 0}|${cinema.skinSssTint}`;
            if (entry.lastMatSig !== cinemaMatSig) {
              applyStoryCharacterCinemaPhysicalProps(entry.group, cinema);
              entry.lastMatSig = cinemaMatSig;
            }
          }

          const activeAttachPass1 =
            item.kind === 'object' || item.kind === 'fx'
              ? evaluateItemAttachmentAtTime(item, evalPlayhead)
              : null;

          if (!activeAttachPass1?.parentItemId) {
            if (!refs.gizmoDragging || cur.selectedIds[0] !== item.id) {
              const evalTr = evaluateLayeredItemTransform(
                item,
                evalPlayhead,
                evalDuration
              );
              let travelX = 0;
              let travelZ = 0;
              if (item.kind === 'character' && (item.motionChain?.length ?? 0) > 0) {
                const inst = entry.runtime?.instance;
                const rigSettings = inst?.proceduralRig?.getRigSettings?.();
                const measuredLegLen = inst?.getMeasuredLegLengthMeters?.() ?? 0.78;
                const [tx, tz] = computeAutoTravelOffsetAtTime({
                  item,
                  timeNorm: evalPlayhead,
                  durationSec: evalDuration,
                  legLengthMeters: measuredLegLen,
                  evaluateYawDegAtTime: (tNorm) =>
                    evaluateLayeredItemTransform(item, tNorm, evalDuration)
                      .rotationDeg[1],
                  motionStrength: rigSettings?.motionStrength ?? 1.0,
                  slotTuningBySlot: rigSettings?.slotTuning
                    ? {
                        walk: rigSettings.slotTuning.walk,
                        run: rigSettings.slotTuning.run,
                      }
                    : undefined,
                });
                travelX = tx;
                travelZ = tz;
              }
              const worldX = evalTr.position[0] + travelX;
              const worldZ = evalTr.position[2] + travelZ;
              const plantedY =
                item.kind === 'character'
                  ? resolvePlantedWorldY({
                      worldImported: Boolean(cur.sceneState.worldImported),
                      level: cur.currentLevel,
                      baseX: evalTr.position[0],
                      baseY: evalTr.position[1],
                      baseZ: evalTr.position[2],
                      worldX,
                      worldZ,
                      keepFeetPlanted: item.keepFeetPlanted !== false,
                    })
                  : evalTr.position[1];
              entry.group.position.set(worldX, plantedY, worldZ);
              entry.group.rotation.set(
                THREE.MathUtils.degToRad(evalTr.rotationDeg[0]),
                THREE.MathUtils.degToRad(evalTr.rotationDeg[1]),
                THREE.MathUtils.degToRad(evalTr.rotationDeg[2])
              );
              entry.group.scale.set(evalTr.scale[0], evalTr.scale[1], evalTr.scale[2]);
            }
          }

          if (entry.runtime) {
            const inst = entry.runtime.instance;
            const rig = inst.proceduralRig;
            const evalMotion = evaluateLayeredCharacterMotionAndFace(
              item,
              evalPlayhead,
              evalDuration
            );
            const activeShot =
              !useShotCompiled &&
              cur.previewStoryboardShot &&
              (cur.previewStoryboardShot.characterId === item.id ||
                (!cur.previewStoryboardShot.characterId &&
                  cur.sceneState.items.find((x) => x.kind === 'character')?.id === item.id))
                ? cur.previewStoryboardShot
                : null;
            if (activeShot) {
              const sT = Math.max(0, Math.min(1, cur.previewShotProgress ?? 0));
              // Resolve active Action Capsule at sT (if this shot has compartmentalized capsules)
              let activeCap = null as NonNullable<StoryStoryboardShot['actions']>[number] | null;
              let capLocalT = sT;
              if (activeShot.actions && activeShot.actions.length > 0) {
                const totalCapDur = Math.max(
                  0.1,
                  activeShot.actions.reduce((acc, a) => acc + Math.max(0.3, a.durationSec), 0)
                );
                const targetSec = sT * totalCapDur;
                let accSec = 0;
                for (const a of activeShot.actions) {
                  const d = Math.max(0.3, a.durationSec);
                  if (targetSec <= accSec + d + 0.001) {
                    activeCap = a;
                    capLocalT = Math.max(0, Math.min(1, (targetSec - accSec) / d));
                    break;
                  }
                  accSec += d;
                }
                if (!activeCap) activeCap = activeShot.actions[activeShot.actions.length - 1];
              }

              const effectiveMotionId = activeCap?.motionPresetId ?? activeShot.motionPresetId;
              const effectiveCustomPresetId =
                activeCap?.customMotionPresetId ?? activeShot.customMotionPresetId ?? null;
              const effectiveSpeed = activeCap?.speed ?? activeShot.motionSpeed;
              const shotPreset = STORY_MOTION_PRESETS.find((m) => m.id === effectiveMotionId);
              if (shotPreset) {
                evalMotion.slot = shotPreset.slot;
                evalMotion.speed = effectiveSpeed;
              }
              if (effectiveCustomPresetId) {
                evalMotion.activeStep = evalMotion.activeStep
                  ? { ...evalMotion.activeStep, presetId: effectiveCustomPresetId }
                  : {
                      id: 'active_shot_preview',
                      presetId: effectiveCustomPresetId,
                      label: effectiveCustomPresetId,
                      slot: evalMotion.slot,
                      speed: evalMotion.speed,
                      blendIn: 0.2,
                      blendOut: 0.2,
                      mirror: false,
                      loop: true,
                    };
              }

              const sbStart = activeCap?.sitBlendStart ?? activeShot.sitBlendStart;
              const sbEnd = activeCap?.sitBlendEnd ?? activeShot.sitBlendEnd;
              let liveSitBlend =
                typeof sbStart === 'number' || typeof sbEnd === 'number'
                  ? (sbStart ?? 0) + ((sbEnd ?? sbStart ?? 0) - (sbStart ?? 0)) * capLocalT
                  : 0;
              let liveHeadTurn = activeCap?.headTurnLRDeg ?? activeShot.headTurnLRDeg ?? 0;
              let liveHeadTilt = activeCap?.headTiltLRDeg ?? activeShot.headTiltLRDeg ?? 0;
              let liveStepL = activeCap?.stepOverLeft ?? activeShot.stepOverLeft ?? 0;
              let liveStepR = activeCap?.stepOverRight ?? activeShot.stepOverRight ?? 0;
              if (activeShot.shotKeys && activeShot.shotKeys.length > 0) {
                const ks = [...activeShot.shotKeys].sort((a, b) => a.t - b.t);
                const prevK = [...ks].reverse().find((k) => k.t <= sT + 0.001) ?? ks[0];
                const nextK = ks.find((k) => k.t >= sT - 0.001) ?? ks[ks.length - 1];
                const span = Math.max(1e-4, nextK.t - prevK.t);
                const u = prevK === nextK ? 0 : Math.max(0, Math.min(1, (sT - prevK.t) / span));
                if (typeof prevK.sitBlend === 'number' || typeof nextK.sitBlend === 'number') {
                  liveSitBlend = (prevK.sitBlend ?? liveSitBlend) + ((nextK.sitBlend ?? prevK.sitBlend ?? liveSitBlend) - (prevK.sitBlend ?? liveSitBlend)) * u;
                }
                if (typeof prevK.headTurnLRDeg === 'number' || typeof nextK.headTurnLRDeg === 'number') {
                  liveHeadTurn = (prevK.headTurnLRDeg ?? liveHeadTurn) + ((nextK.headTurnLRDeg ?? prevK.headTurnLRDeg ?? liveHeadTurn) - (prevK.headTurnLRDeg ?? liveHeadTurn)) * u;
                }
                if (typeof prevK.headTiltLRDeg === 'number' || typeof nextK.headTiltLRDeg === 'number') {
                  liveHeadTilt = (prevK.headTiltLRDeg ?? liveHeadTilt) + ((nextK.headTiltLRDeg ?? prevK.headTiltLRDeg ?? liveHeadTilt) - (prevK.headTiltLRDeg ?? liveHeadTilt)) * u;
                }
                if (typeof prevK.stepOverLeft === 'number' || typeof nextK.stepOverLeft === 'number') {
                  liveStepL = (prevK.stepOverLeft ?? liveStepL) + ((nextK.stepOverLeft ?? prevK.stepOverLeft ?? liveStepL) - (prevK.stepOverLeft ?? liveStepL)) * u;
                }
                if (typeof prevK.stepOverRight === 'number' || typeof nextK.stepOverRight === 'number') {
                  liveStepR = (prevK.stepOverRight ?? liveStepR) + ((nextK.stepOverRight ?? prevK.stepOverRight ?? liveStepR) - (prevK.stepOverRight ?? liveStepR)) * u;
                }
              }
              const effWalkStyle = activeCap?.walkStyle ?? activeShot.walkStyle;
              const effWalkGait = activeCap?.walkGait ?? activeShot.walkGait;
              if (effWalkStyle || effWalkGait) {
                const gp = effWalkStyle ? getWalkGaitPresetById(effWalkStyle)?.gait : undefined;
                evalMotion.walkGait = normalizeWalkGait({
                  ...(gp ?? {}),
                  ...(effWalkGait ?? {}),
                });
              }
              if (
                effectiveMotionId !== 'mot_sit' &&
                (liveSitBlend > 0.01 || liveStepL > 0.01 || liveStepR > 0.01)
              ) {
                evalMotion.puppetPose = buildSitBlendPuppetPose(liveSitBlend, liveStepL, liveStepR);
              }
              evalMotion.expressionId = activeCap?.expressionId ?? activeShot.expressionId;
              evalMotion.faceHeadPose = {
                tiltLRDeg: liveHeadTilt,
                tiltFBDeg: activeShot.headTiltFBDeg ?? 0,
                turnLRDeg: liveHeadTurn,
              };
              if (activeShot.targetPropId && !cur.isPlaying) {
                const propEntry = refs.itemGroups.get(activeShot.targetPropId);
                if (propEntry) {
                  propEntry.group.updateMatrixWorld(true);
                  _box.setFromObject(propEntry.group);
                  _box.getCenter(_boxCenter);
                  _box.getSize(_boxSize);
                  const rawSide =
                    activeShot.propSide ??
                    (activeShot.motionPresetId === 'mot_sit' ? 'onTop' : 'front');
                  const side =
                    activeShot.motionPresetId !== 'mot_sit' && rawSide === 'onTop'
                      ? 'front'
                      : rawSide;
                  const off = activeShot.propOffset ?? [0, 0, 0];
                  const padZ = Math.max(0.55, _boxSize.z * 0.5 + 0.45);
                  const padX = Math.max(0.55, _boxSize.x * 0.5 + 0.45);
                  const seatY = Math.max(0, _box.max.y - 0.12);
                  const isSitStandTransition =
                    (typeof sbStart === 'number' && sbStart > 0.1) ||
                    (typeof sbEnd === 'number' && sbEnd > 0.1);
                  let px = _boxCenter.x;
                  let py =
                    cur.sceneState.worldImported && cur.currentLevel
                      ? sampleStoryWorldGroundY(cur.currentLevel, _boxCenter.x, _boxCenter.z)
                      : 0;
                  let pz = _boxCenter.z;
                  if (side === 'onTop') {
                    py = seatY;
                  } else if (isSitStandTransition && side === 'front') {
                    // Seamless Sit <-> Stand continuity: starts on top of prop facing forward (liveSitBlend=1),
                    // smoothly steps forward to stand in front of prop facing forward (liveSitBlend=0)!
                    const standAlpha = 1 - Math.max(0, Math.min(1, liveSitBlend));
                    pz = _boxCenter.z + padZ * standAlpha;
                    const standFloorY =
                      cur.sceneState.worldImported && cur.currentLevel
                        ? sampleStoryWorldGroundY(cur.currentLevel, px, pz)
                        : 0;
                    py = seatY * (1 - standAlpha) + standFloorY * standAlpha;
                  } else if (side === 'behind') {
                    pz -= padZ;
                  } else if (side === 'left') {
                    px -= padX;
                  } else if (side === 'right') {
                    px += padX;
                  } else {
                    pz += padZ;
                  }
                  if (
                    side !== 'onTop' &&
                    !(isSitStandTransition && side === 'front') &&
                    cur.sceneState.worldImported &&
                    cur.currentLevel
                  ) {
                    py = sampleStoryWorldGroundY(cur.currentLevel, px, pz);
                  }
                  px += off[0];
                  py += off[1];
                  pz += off[2];
                  entry.group.position.set(px, py, pz);
                  if (side === 'onTop' || (isSitStandTransition && side === 'front')) {
                    entry.group.rotation.y = propEntry.group.rotation.y;
                  } else {
                    entry.group.rotation.y = Math.atan2(_boxCenter.x - px, _boxCenter.z - pz);
                  }
                }
              }
            }
            const life = item.livingLife ?? createDefaultLivingLife();
            const showTimeSec = cur.playhead * cur.sceneState.duration;

            // Facial expression + Viseme / Dialogue Performance / Living-Life Saccades & Look-At
            if (rig) {
              const nextTeethRef = item.faceTeethConfig ?? null;
              if (entry.group.userData._lastTeethRef !== nextTeethRef) {
                entry.group.userData._lastTeethRef = nextTeethRef;
                const teethSig = JSON.stringify(nextTeethRef);
                if (entry.group.userData._lastTeethSig !== teethSig) {
                  entry.group.userData._lastTeethSig = teethSig;
                  const curRigSettings = rig.getFaceRigSettings();
                if (curRigSettings) {
                  if (!entry.group.userData._baseTeethSettings) {
                    entry.group.userData._baseTeethSettings = {
                      upperTeethStyle: curRigSettings.upperTeethStyle,
                      lowerTeethStyle: curRigSettings.lowerTeethStyle,
                      upperTeethGap: curRigSettings.upperTeethGap,
                      lowerTeethGap: curRigSettings.lowerTeethGap,
                      buckTeethSize: curRigSettings.buckTeethSize,
                      buckTeethTopWidth: curRigSettings.buckTeethTopWidth,
                      buckTeethBottomWidth: curRigSettings.buckTeethBottomWidth,
                      buckTeethFlatness: curRigSettings.buckTeethFlatness,
                      fangSharpness: curRigSettings.fangSharpness,
                      fangSize: curRigSettings.fangSize,
                      lowerBuckTeethSize: curRigSettings.lowerBuckTeethSize,
                      lowerBuckTeethTopWidth: curRigSettings.lowerBuckTeethTopWidth,
                      lowerBuckTeethBottomWidth: curRigSettings.lowerBuckTeethBottomWidth,
                      lowerBuckTeethFlatness: curRigSettings.lowerBuckTeethFlatness,
                      lowerFangSharpness: curRigSettings.lowerFangSharpness,
                      lowerFangSize: curRigSettings.lowerFangSize,
                    };
                  }
                  rig.updateFaceRigSettings({
                    ...entry.group.userData._baseTeethSettings,
                    ...(item.faceTeethConfig ?? {}),
                  });
                }
                }
              }

              const expPreset = STORY_EXPRESSION_PRESETS.find(
                (e) => e.id === evalMotion.expressionId
              );
              const moodDef = MOOD_PRESETS.find(
                (m) => m.id === (expPreset?.moodId ?? 'neutral')
              );
              const expCustomOverride =
                cur.sceneState.customExpressionOverrides?.[evalMotion.expressionId] ?? {};
              const exprBase = {
                ...DEFAULT_FACE,
                ...(moodDef?.face ?? {}),
                ...expCustomOverride,
              };
              const defFace = item.defaultFaceParams;
              const restedUpper =
                defFace?.upperLidOpen !== undefined
                  ? THREE.MathUtils.clamp(
                      (exprBase.upperLidOpen ?? DEFAULT_FACE.upperLidOpen) +
                        (defFace.upperLidOpen - DEFAULT_FACE.upperLidOpen),
                      0,
                      1.5
                    )
                  : exprBase.upperLidOpen;
              const restedLower =
                defFace?.lowerLidOpen !== undefined
                  ? THREE.MathUtils.clamp(
                      (exprBase.lowerLidOpen ?? DEFAULT_FACE.lowerLidOpen) +
                        (defFace.lowerLidOpen - DEFAULT_FACE.lowerLidOpen),
                      0,
                      1.5
                    )
                  : exprBase.lowerLidOpen;
              const faceParams = {
                ...exprBase,
                ...(restedUpper !== undefined ? { upperLidOpen: restedUpper } : {}),
                ...(restedLower !== undefined ? { lowerLidOpen: restedLower } : {}),
                ...(evalMotion.faceParams ?? item.faceParams ?? {}),
              };

              let mouthShape: MouthShape = { ...NEUTRAL_MOUTH };
              let isSpeaking = false;
              let speechHeadPitch = 0;
              let speechHeadYaw = 0;
              let speechHeadRoll = 0;
              let speechBrowMod = 0;

              const charPhonemeLib = buildCharacterPhonemeLibrary(
                item,
                cur.sceneState.customVisemeOverrides
              );
              const activeSpeechEval =
                item.speechClips && item.speechClips.length > 0
                  ? evaluateSpeechClipsAtSec(
                      item.speechClips,
                      showTimeSec,
                      cur.sceneState.duration,
                      charPhonemeLib
                    )
                  : null;

              if (cur.speakingTargetId === item.id && cur.speakingMouth) {
                mouthShape = { ...NEUTRAL_MOUTH, ...cur.speakingMouth };
                isSpeaking = true;
                if (life.enabled && life.dialogueHeadMotion && cur.speakingMeta) {
                  speechHeadPitch = cur.speakingMeta.headPitchMod;
                  speechHeadYaw = cur.speakingMeta.headYawMod;
                  speechHeadRoll = cur.speakingMeta.headRollMod;
                  speechBrowMod = cur.speakingMeta.browRaiseMod;
                }
              } else if (activeSpeechEval && activeSpeechEval.speaking) {
                mouthShape = activeSpeechEval.mouth;
                isSpeaking = true;
                if (life.enabled && life.dialogueHeadMotion && cur.isPlaying) {
                  speechHeadPitch = activeSpeechEval.headPitchMod;
                  speechHeadYaw = activeSpeechEval.headYawMod;
                  speechHeadRoll = activeSpeechEval.headRollMod;
                  speechBrowMod = activeSpeechEval.browRaiseMod;
                }
              } else if (evalMotion.visemeId && evalMotion.visemeId !== 'rest') {
                const vDef = STORY_VISEME_CHART.find((v) => v.id === evalMotion.visemeId);
                const fromLib = vDef
                  ? charPhonemeLib.find((p) => p.id === vDef.phonemeId)?.shape ??
                    getPhoneme(vDef.phonemeId).shape
                  : NEUTRAL_MOUTH;
                mouthShape = { ...NEUTRAL_MOUTH, ...fromLib };
                isSpeaking = true;
              } else if (evalMotion.mouthShape) {
                mouthShape = { ...NEUTRAL_MOUTH, ...evalMotion.mouthShape };
                isSpeaking =
                  (mouthShape.jawBoneAmount ?? 0) > 0.015 ||
                  (mouthShape.openAh ?? 0) > 0.015 ||
                  (mouthShape.roundOo ?? 0) > 0.15 ||
                  (mouthShape.pursed ?? 0) > 0.15 ||
                  (mouthShape.tongueOut ?? 0) > 0.05;
              } else if (item.dialogueText && item.dialogueText.trim()) {
                const diagStartNorm = item.dialogueStartNorm ?? 0.04;
                const diagDurSec =
                  item.dialogueDurationNorm && item.dialogueDurationNorm > 0.01
                    ? item.dialogueDurationNorm * cur.sceneState.duration
                    : estimateDialogueDurationSec(item.dialogueText);
                const diagSig = `${item.dialogueText}|${diagDurSec.toFixed(3)}`;
                let cached = refs.dialogueTrackCache.get(item.id);
                if (!cached || cached.sig !== diagSig) {
                  cached = {
                    sig: diagSig,
                    track: buildDialoguePerformanceTrack(item.dialogueText, diagDurSec),
                  };
                  refs.dialogueTrackCache.set(item.id, cached);
                }
                const localDiagSec = showTimeSec - diagStartNorm * cur.sceneState.duration;
                if (localDiagSec >= 0 && localDiagSec <= cached.track.durationSec + 0.12) {
                  const perf = evaluateDialoguePerformanceAtSec(
                    cached.track,
                    localDiagSec,
                    undefined,
                    cur.sceneState.customVisemeOverrides
                  );
                  if (perf.speaking) {
                    mouthShape = perf.mouth;
                    isSpeaking = true;
                    if (life.enabled && life.dialogueHeadMotion && cur.isPlaying) {
                      speechHeadPitch = perf.headPitchMod;
                      speechHeadYaw = perf.headYawMod;
                      speechHeadRoll = perf.headRollMod;
                      speechBrowMod = perf.browRaiseMod;
                    }
                  }
                }
              }

              if (!isSpeaking) {
                const restFromLib = charPhonemeLib.find((p) => p.id === 'rest')?.shape;
                if (restFromLib) {
                  mouthShape = { ...NEUTRAL_MOUTH, ...restFromLib };
                } else if (cur.sceneState.customVisemeOverrides?.rest) {
                  mouthShape = {
                    ...NEUTRAL_MOUTH,
                    ...cur.sceneState.customVisemeOverrides.rest,
                  };
                }
              }

              // Subtle deterministic eye saccades (realistic quick fixations)
              let saccadeYaw = 0;
              let saccadePitch = 0;
              if (life.enabled && life.eyeSaccades) {
                const seed = (item.id.charCodeAt(0) || 1) * 0.37;
                const sacPhase = now * 0.00062 + seed;
                const sacBucket = Math.floor(sacPhase);
                const sacFrac = sacPhase - sacBucket;
                const hA = Math.sin(sacBucket * 12.9898 + 78.233) * 43758.5453;
                const hB = Math.sin((sacBucket + 1) * 12.9898 + 78.233) * 43758.5453;
                const hP = Math.sin(sacBucket * 39.346 + 11.135) * 43758.5453;
                const rA = (hA - Math.floor(hA)) * 2 - 1;
                const rB = (hB - Math.floor(hB)) * 2 - 1;
                const rP = (hP - Math.floor(hP)) * 2 - 1;
                const dartT = THREE.MathUtils.smoothstep(sacFrac, 0, 0.09);
                saccadeYaw = THREE.MathUtils.lerp(rA, rB, dartT) * 0.075;
                saccadePitch = rP * 0.032;
              }

              // Character Eye-Line, Head & Upper-Torso Follow toward Look-At Target
              let lookEyeYaw = 0;
              let lookEyePitch = 0;
              let targetTorsoYaw = 0;
              let targetTorsoPitch = 0;
              let targetTorsoRoll = 0;
              // Skip expensive look-at bone world-matrix walks for unselected characters far outside the camera view
              const skipOffscreenLook =
                hasLiveCullFrustum &&
                !cur.selectedIds.includes(item.id) &&
                (() => {
                  _storyCharSphere.center.set(
                    entry.group.position.x,
                    entry.group.position.y + 1.0,
                    entry.group.position.z
                  );
                  return !_storyCullFrustum.intersectsSphere(_storyCharSphere);
                })();
              if (life.enabled && life.lookAtTargetId && !skipOffscreenLook) {
                let hasTarget = false;
                if (life.lookAtTargetId === 'camera') {
                  _lookTargetPos.copy(refs.camera.position);
                  hasTarget = true;
                } else {
                  const tgtEntry = refs.itemGroups.get(life.lookAtTargetId);
                  if (tgtEntry && tgtEntry.group.visible) {
                    const tgtHead = resolveCharacterBoneNode(tgtEntry, 'head');
                    if (tgtHead) {
                      tgtHead.getWorldPosition(_lookTargetPos);
                    } else {
                      _lookTargetPos.copy(tgtEntry.group.position);
                      if (tgtEntry.kind === 'character') _lookTargetPos.y += 1.25;
                    }
                    hasTarget = true;
                  }
                }
                if (hasTarget) {
                  const headNode = resolveCharacterBoneNode(entry, 'head');
                  if (headNode) {
                    headNode.getWorldPosition(_lookHeadPos);
                  } else {
                    _lookHeadPos.copy(entry.group.position);
                    _lookHeadPos.y += 1.35;
                  }
                  _lookDir.copy(_lookTargetPos).sub(_lookHeadPos);
                  entry.group.getWorldQuaternion(_charWorldQuat);
                  _lookCharInvQuat.copy(_charWorldQuat).invert();
                  _lookDir.applyQuaternion(_lookCharInvQuat);

                  const solved = solveHumanLookAtChain({
                    localDirX: _lookDir.x,
                    localDirY: _lookDir.y,
                    localDirZ: _lookDir.z,
                    headFollow: life.headFollow !== false,
                    torsoStrength: life.headFollowTorso ?? 0.75,
                    isCamera: life.lookAtTargetId === 'camera',
                  });

                  lookEyeYaw = solved.eyeYawNorm;
                  lookEyePitch = solved.eyePitchNorm;
                  targetTorsoYaw = solved.torsoYawRad;
                  targetTorsoPitch = solved.torsoPitchRad;
                  targetTorsoRoll = solved.torsoRollRad;
                  rig.setHeadLookTarget(solved.headYawRad, solved.headPitchRad, solved.headWeight);
                } else {
                  rig.setHeadLookTarget(0, 0, 0);
                }
              } else if (!skipOffscreenLook) {
                rig.setHeadLookTarget(0, 0, 0);
              }

              // Smoothly damp upper-torso twist so crossing behind the shoulder unwinds naturally
              let lfState = refs.lookFollowStates.get(item.id);
              if (!lfState) {
                lfState = { torsoYaw: 0, torsoPitch: 0, torsoRoll: 0 };
                refs.lookFollowStates.set(item.id, lfState);
              }
              if (!skipOffscreenLook) {
                const torsoDamp = 1 - Math.exp(-5.2 * (cur.isPlaying || isOffline ? dt : Math.max(dt, 0.032)));
                lfState.torsoYaw += (targetTorsoYaw - lfState.torsoYaw) * torsoDamp;
                lfState.torsoPitch += (targetTorsoPitch - lfState.torsoPitch) * torsoDamp;
                lfState.torsoRoll += (targetTorsoRoll - lfState.torsoRoll) * torsoDamp;
              }

              faceParams.browRaise = THREE.MathUtils.clamp(
                (faceParams.browRaise ?? 0) + speechBrowMod,
                -1,
                1
              );
              const extraLookYaw = THREE.MathUtils.clamp(
                lookEyeYaw + saccadeYaw,
                -1,
                1
              );
              const extraLookPitch = THREE.MathUtils.clamp(
                lookEyePitch + saccadePitch,
                -1,
                1
              );

              const liveCap =
                cur.liveFaceCaptureRef?.current &&
                cur.liveFaceCaptureRef.current.active &&
                cur.liveFaceCaptureRef.current.hasFace &&
                item.id === cur.liveFaceCharId
                  ? cur.liveFaceCaptureRef.current
                  : null;
              if (liveCap) {
                Object.assign(faceParams, liveCap.faceParams);
                mouthShape = { ...NEUTRAL_MOUTH, ...liveCap.mouthShape };
                isSpeaking =
                  (mouthShape.jawBoneAmount ?? 0) > 0.015 ||
                  (mouthShape.openAh ?? 0) > 0.015 ||
                  (mouthShape.roundOo ?? 0) > 0.15 ||
                  (mouthShape.pursed ?? 0) > 0.15 ||
                  (mouthShape.tongueOut ?? 0) > 0.05;
              }

              const frame: VoiceOverrideFrame = {
                speaking: isSpeaking,
                mouth: mouthShape,
                face: faceParams,
                headPitch: (moodDef?.head.lookPitch ?? 0) + speechHeadPitch,
                headYaw: (moodDef?.head.lookYaw ?? 0) + speechHeadYaw,
                headRoll: (moodDef?.head.lean ?? 0) + speechHeadRoll,
                lookYaw: liveCap ? 0 : extraLookYaw,
                lookPitch: liveCap ? 0 : extraLookPitch,
                autoBlink: liveCap ? false : life.enabled && life.autoBlink,
                mouthIntensity: cur.sceneState.visemeStrength ?? 1.0,
              };
              rig.setVoiceOverride(frame);
            }

            // Restore any cached bone position offsets before evaluating base clip motion
            if (entry.restBonePositions.size > 0) {
              entry.restBonePositions.forEach((restPos, roleKey) => {
                const boneNode = resolveCharacterBoneNode(entry, roleKey as RigBoneRole);
                boneNode?.position.copy(restPos);
              });
            }

            const baseMix = evalMotion.mixControl ?? null;
            const allowHandGrips =
              baseMix?.allowHandGripOverrides !== false &&
              !evalMotion.overlayClips.some((ov) => ov.step.mixControl?.allowHandGripOverrides === false);
            const allowHeadLookAt =
              baseMix?.allowHeadLookAt !== false &&
              !evalMotion.overlayClips.some((ov) => ov.step.mixControl?.allowHeadLookAt === false);
            const allowFaceOverrides =
              baseMix?.allowFaceOverrides !== false &&
              !evalMotion.overlayClips.some((ov) => ov.step.mixControl?.allowFaceOverrides === false);

            inst.proceduralRig?.setHandTestOverride(
              allowHandGrips ? evalMotion.handPoses ?? item.handPoses ?? null : null
            );
            const activeBlendIn = evalMotion.activeStep?.blendIn ?? 0.28;
            const realStepDt = cur.isPlaying ? dt : 0.016;
            const hasMotionChain = (item.motionChain?.length ?? 0) > 0 && !activeShot;
            const activeMixPreview =
              !isOffline &&
              !cur.isPreviewMode &&
              !activeShot &&
              cur.storyMixPreview?.active &&
              cur.storyMixPreview.characterId === item.id &&
              typeof inst.evaluateMixedPresetsPreviewAtTime === 'function'
                ? cur.storyMixPreview
                : null;
            const activeAnimPreview =
              !activeMixPreview &&
              !isOffline &&
              !cur.isPreviewMode &&
              !activeShot &&
              cur.storyAnimPreview?.active &&
              cur.storyAnimPreview.characterId === item.id &&
              typeof inst.evaluatePresetPreviewAtTime === 'function'
                ? cur.storyAnimPreview
                : null;

            if (activeMixPreview && inst.evaluateMixedPresetsPreviewAtTime) {
              const clk = mixPreviewClockRef.current;
              const mc = activeMixPreview.mixConfig;
              const sig = `${mc.slotA.preset.id}_${mc.slotB?.preset.id ?? 'none'}`;
              const clampedInput = Math.max(0, Math.min(1, activeMixPreview.timeNorm));
              if (clk.sig !== sig) {
                clk.sig = sig;
                clk.t = clampedInput;
                clk.inputTimeNorm = clampedInput;
              } else if (Math.abs(clampedInput - clk.inputTimeNorm) > 1e-4) {
                clk.t = clampedInput;
                clk.inputTimeNorm = clampedInput;
              }
              if (activeMixPreview.playing) {
                if (!clk.lastPlaying && !activeMixPreview.loop && clk.t >= 0.999) {
                  clk.t = 0;
                }
                const durA =
                  Math.max(0.2, mc.slotA.preset.duration || 1) / Math.max(0.1, mc.slotA.speed || 1);
                const durB = mc.slotB
                  ? Math.max(0.2, mc.slotB.preset.duration || 1) / Math.max(0.1, mc.slotB.speed || 1)
                  : durA;
                const totalDur =
                  !mc.slotB || mc.durationMode === 'slotA'
                    ? durA
                    : mc.durationMode === 'slotB'
                    ? durB
                    : mc.durationMode === 'longest'
                    ? Math.max(durA, durB)
                    : Math.min(durA, durB);
                let nextT = clk.t + dt / Math.max(0.2, totalDur);
                if (activeMixPreview.loop) {
                  nextT = ((nextT % 1) + 1) % 1;
                } else {
                  nextT = Math.min(1, nextT);
                }
                clk.t = nextT;
              }
              clk.lastPlaying = activeMixPreview.playing;
              inst.setTestOverride(null);
              inst.proceduralRig?.setHandTestOverride(null);
              inst.evaluateMixedPresetsPreviewAtTime(mc, clk.t);
              inst.applyStoryPostPoseFaceAndLook?.(realStepDt, {
                allowHeadLookAt: false,
                allowFaceOverrides: true,
              });
            } else if (activeAnimPreview && inst.evaluatePresetPreviewAtTime) {
              const clk = animPreviewClockRef.current;
              const trimStart = Math.max(0, Math.min(0.95, activeAnimPreview.calibration.trimStartNorm ?? 0));
              const trimEnd = Math.max(trimStart + 0.05, Math.min(1, activeAnimPreview.calibration.trimEndNorm ?? 1));
              const clampedInput = Math.max(0, Math.min(1, activeAnimPreview.timeNorm));
              if (clk.presetId !== activeAnimPreview.preset.id) {
                clk.presetId = activeAnimPreview.preset.id;
                clk.t = Math.max(trimStart, Math.min(trimEnd, clampedInput));
                clk.inputTimeNorm = clampedInput;
              } else if (Math.abs(clampedInput - clk.inputTimeNorm) > 1e-4) {
                clk.t = clampedInput;
                clk.inputTimeNorm = clampedInput;
              }
              if (activeAnimPreview.playing) {
                if (!clk.lastPlaying && !activeAnimPreview.loop && clk.t >= trimEnd - 1e-3) {
                  clk.t = trimStart;
                }
                const speed = Math.max(0.1, activeAnimPreview.calibration.speed ?? 1);
                const durSec = Math.max(0.25, activeAnimPreview.preset.duration || 1.2) / speed;
                let nextT = clk.t + dt / durSec;
                if (activeAnimPreview.loop) {
                  const span = Math.max(0.05, trimEnd - trimStart);
                  if (nextT > trimEnd || nextT < trimStart) {
                    nextT = trimStart + ((((nextT - trimStart) % span) + span) % span);
                  }
                } else {
                  nextT = Math.min(trimEnd, nextT);
                }
                clk.t = nextT;
              }
              clk.lastPlaying = activeAnimPreview.playing;
              inst.setTestOverride(null);
              inst.proceduralRig?.setHandTestOverride(null);
              inst.evaluatePresetPreviewAtTime(
                activeAnimPreview.preset,
                clk.t,
                activeAnimPreview.calibration,
                activeAnimPreview.calibration.mirror
              );
              inst.applyStoryPostPoseFaceAndLook?.(realStepDt, {
                allowHeadLookAt: false,
                allowFaceOverrides: true,
              });
            } else if (activeShot && inst.evaluateDeterministicAtTime) {
              // Deterministic live evaluation for BOTH Shot Timeline scrubbing and Preview Shot playback!
              const shotLocalTimeSec =
                Math.max(0, Math.min(1, cur.previewShotProgress ?? 0)) *
                Math.max(0.5, activeShot.durationSec || 2.5);
              inst.setTestOverride(null);
              inst.evaluateDeterministicAtTime(
                evalMotion.slot,
                shotLocalTimeSec,
                evalMotion.speed,
                false,
                false,
                true,
                realStepDt,
                evalMotion.walkGait,
                baseMix,
                evalMotion.activeStep?.presetId ?? null
              );
              inst.applyStoryPostPoseFaceAndLook?.(realStepDt, {
                allowHeadLookAt,
                allowFaceOverrides,
              });
            } else if (hasMotionChain && inst.evaluateDeterministicAtTime) {
              // Deterministic evaluation for Motion Chain clips during BOTH Play and Scrub:
              // keeps walk gait, Speed/Loop/Size edits, crossfades, and foot-locked travel in 100% sync
              // while preserving smooth blinks, eye-line look-at, and speech head motion afterwards.
              inst.setTestOverride(null);
              inst.evaluateDeterministicAtTime(
                evalMotion.slot,
                evalMotion.activeLocalTimeSec,
                evalMotion.speed,
                evalMotion.holdPose,
                evalMotion.mirror,
                evalMotion.loop,
                realStepDt,
                evalMotion.walkGait,
                baseMix,
                evalMotion.activeStep?.presetId ?? null
              );

              // Smooth base crossfade across adjacent motion steps during BOTH Play and Scrub
              // (including transitions into Hold Pose clips so stopping never jerks the head/body)
              if (evalMotion.outgoingBase) {
                const out = evalMotion.outgoingBase;
                inst.crossfadeScrubFrom?.(
                  out.slot,
                  out.localTimeSec,
                  out.speed,
                  out.holdPose,
                  Boolean(out.mirror),
                  out.blendAlpha,
                  out.walkGait,
                  out.loop,
                  out.mixControl ?? null,
                  out.presetId ?? null
                );
              }

              // Layer overlapping masked clips (upperBody / armsOnly / headFace / legsOnly + per-joint weights)
              if (evalMotion.overlayClips.length > 0) {
                for (let oi = 0; oi < evalMotion.overlayClips.length; oi++) {
                  const ov = evalMotion.overlayClips[oi];
                  inst.evaluateMaskedOverlay?.(
                    ov.step.slot,
                    ov.localTimeSec,
                    ov.step.speed,
                    ov.mask,
                    ov.weight,
                    Boolean(ov.step.mirror),
                    ov.step.holdPose,
                    ov.step.walkGait ?? null,
                    ov.step.mixControl ?? null,
                    ov.step.presetId ?? null
                  );
                }
              }

              // Apply blinks, facial expressions, speech head motion & damped head look-at
              // AFTER base + crossfade + overlays so head transitions never snap or glitch.
              inst.applyStoryPostPoseFaceAndLook?.(realStepDt, {
                allowHeadLookAt,
                allowFaceOverrides,
              });
            } else if (inst.evaluateDeterministicAtTime) {
              // Deterministic live scrubbing & playback on main timeline even without a motionChain
              const clipTimeSec = cur.playhead * Math.max(0.5, cur.sceneState.duration || 8);
              inst.setTestOverride(null);
              inst.evaluateDeterministicAtTime(
                evalMotion.slot,
                clipTimeSec,
                evalMotion.speed,
                evalMotion.holdPose,
                evalMotion.mirror,
                evalMotion.loop,
                realStepDt,
                evalMotion.walkGait,
                baseMix
              );
              inst.applyStoryPostPoseFaceAndLook?.(realStepDt, {
                allowHeadLookAt,
                allowFaceOverrides,
              });
            } else {
              inst.setWalkGaitOverride?.(null);
              if (inst.currentSlot !== evalMotion.slot) {
                inst.setAction(evalMotion.slot, activeBlendIn);
              }
              if (evalMotion.holdPose) {
                const preset = inst.proceduralRig?.getDefaultPresetForSlot(evalMotion.slot);
                if (preset) {
                  inst.setTestOverride({
                    kind: 'presetPreview',
                    preset,
                    timeNorm: 1,
                    playing: false,
                  });
                } else {
                  inst.setTestOverride(null);
                }
                inst.update(0, evalMotion.speed);
              } else if (cur.isPlaying || (activeShot && cur.isPreviewingStoryboardShot)) {
                inst.setTestOverride(null);
                const withinClip =
                  Boolean(activeShot && cur.isPreviewingStoryboardShot) ||
                  (cur.playhead >= item.clipStart &&
                    cur.playhead <= item.clipStart + item.clipDuration);
                inst.update(withinClip ? dt : 0, evalMotion.speed);
              } else {
                const preset = inst.proceduralRig?.getDefaultPresetForSlot(evalMotion.slot);
                if (preset) {
                  inst.setTestOverride({
                    kind: 'presetPreview',
                    preset,
                    timeNorm: cur.playhead,
                    playing: false,
                  });
                } else {
                  inst.setTestOverride(null);
                }
                inst.update(0, evalMotion.speed);
              }
            }

            // Layer manual or keyframed Puppet Pose edits additively on top of live clip motion
            // so untouched joints keep their current pose instead of snapping to A-pose.
            const activePuppetPose = evalMotion.puppetPose;
            const hasPuppetEdits = Object.values(activePuppetPose ?? {}).some((pose) => {
              if (!pose) return false;
              return (
                Math.abs(pose.rxDeg) > 0.01 ||
                Math.abs(pose.ryDeg) > 0.01 ||
                Math.abs(pose.rzDeg) > 0.01 ||
                Math.abs(pose.offsetX) > 0.001 ||
                Math.abs(pose.offsetY) > 0.001 ||
                Math.abs(pose.offsetZ) > 0.001
              );
            });

            if (hasPuppetEdits && activePuppetPose) {
              const additiveBones: Record<string, BonePoseAngles> = {};
              for (const partDef of STORY_PUPPET_PARTS) {
                const jPose = activePuppetPose[partDef.id];
                if (!jPose) continue;
                if (
                  Math.abs(jPose.rxDeg) > 0.01 ||
                  Math.abs(jPose.ryDeg) > 0.01 ||
                  Math.abs(jPose.rzDeg) > 0.01
                ) {
                  let rx = jPose.rxDeg;
                  let ry = jPose.ryDeg;
                  let rz = jPose.rzDeg;
                  if (item.autoBalance !== false && partDef.id === 'torso') {
                    rx *= 0.82;
                    rz *= 0.72;
                  }
                  const directNode = resolveCharacterBoneNode(entry, partDef.role);
                  let targetRole: RigBoneRole | null = directNode ? partDef.role : null;
                  if (!targetRole) {
                    const fallbacks = PUPPET_ROLE_FALLBACKS[partDef.role];
                    if (fallbacks) {
                      for (const fb of fallbacks) {
                        if (resolveCharacterBoneNode(entry, fb)) {
                          targetRole = fb;
                          break;
                        }
                      }
                    }
                  }
                  if (targetRole) {
                    const existing = additiveBones[targetRole];
                    if (existing) {
                      additiveBones[targetRole] = [existing[0] + rx, existing[1] + ry, existing[2] + rz];
                    } else {
                      additiveBones[targetRole] = [rx, ry, rz];
                    }
                  }
                }
              }

              for (const [roleKey, angles] of Object.entries(additiveBones)) {
                if (rig) {
                  rig.applyCharSpaceAdditiveBoneAngles(roleKey, angles);
                } else {
                  const boneNode = resolveCharacterBoneNode(entry, roleKey as RigBoneRole);
                  if (boneNode) {
                    _localEuler.set(
                      THREE.MathUtils.degToRad(angles[0]),
                      THREE.MathUtils.degToRad(angles[1]),
                      THREE.MathUtils.degToRad(angles[2]),
                      'XYZ'
                    );
                    _localQuat.setFromEuler(_localEuler);
                    boneNode.quaternion.multiply(_localQuat);
                  }
                }
              }

              // Apply local joint positional offsets & hips vertical offset additively over live pose
              const rawTorsoY =
                (activePuppetPose.torso?.offsetY ?? 0) + (activePuppetPose.hips?.offsetY ?? 0);
              if (Math.abs(rawTorsoY) > 0.001) {
                const hipsNode =
                  resolveCharacterBoneNode(entry, 'hips') ??
                  resolveCharacterBoneNode(entry, 'spine');
                if (hipsNode) {
                  const hipsRoleKey = resolveCharacterBoneNode(entry, 'hips') ? 'hips' : 'spine';
                  if (!entry.restBonePositions.has(hipsRoleKey)) {
                    entry.restBonePositions.set(hipsRoleKey, hipsNode.position.clone());
                  }
                  const hipsOffsetY =
                    item.keepFeetPlanted !== false ? Math.max(-0.28, rawTorsoY) : rawTorsoY;
                  hipsNode.position.y += hipsOffsetY;
                }
              }

              for (const partDef of STORY_PUPPET_PARTS) {
                const jPose = activePuppetPose[partDef.id];
                if (!jPose) continue;
                const extraY = partDef.id === 'torso' || partDef.id === 'hips' ? 0 : jPose.offsetY;
                if (
                  Math.abs(jPose.offsetX) <= 0.001 &&
                  Math.abs(extraY) <= 0.001 &&
                  Math.abs(jPose.offsetZ) <= 0.001
                ) {
                  continue;
                }
                const boneNode = resolveCharacterBoneNode(entry, partDef.role);
                if (!boneNode) continue;
                if (!entry.restBonePositions.has(partDef.role)) {
                  entry.restBonePositions.set(partDef.role, boneNode.position.clone());
                }
                boneNode.position.x += jPose.offsetX;
                boneNode.position.y += extraY;
                boneNode.position.z += jPose.offsetZ;
              }
            }

            // Apply character/keyframed anatomical wrist bend & rotation additively when not in asset/mix preview
            if (!activeMixPreview && !activeAnimPreview && allowHandGrips) {
              const activeHandPoses = evalMotion.handPoses ?? item.handPoses ?? null;
              if (activeHandPoses?.left) {
                const lBend = activeHandPoses.left.wristBendDeg ?? 0;
                const lRot = activeHandPoses.left.wristRotateDeg ?? 0;
                if (Math.abs(lBend) > 0.05 || Math.abs(lRot) > 0.05) {
                  rig?.applyAdditiveAnatomicalWristPose('left', lBend, lRot);
                }
              }
              if (activeHandPoses?.right) {
                const rBend = activeHandPoses.right.wristBendDeg ?? 0;
                const rRot = activeHandPoses.right.wristRotateDeg ?? 0;
                if (Math.abs(rBend) > 0.05 || Math.abs(rRot) > 0.05) {
                  rig?.applyAdditiveAnatomicalWristPose('right', rBend, rRot);
                }
              }
            }

            // Apply Face Studio / Expression Head Tilt, Turn & Upright Shift (+ Live Head Puppet)
            const fhp = evalMotion.faceHeadPose ?? item.faceHeadPose;
            let tiltFB = fhp?.tiltFBDeg ?? 0;
            let turnLR = fhp?.turnLRDeg ?? 0;
            let tiltLR = fhp?.tiltLRDeg ?? 0;
            const shiftFB = fhp?.shiftFB ?? 0;
            const shiftLR = fhp?.shiftLR ?? 0;

            const hpCfg = cur.headPuppet;
            const hpRt = headPuppetRuntimeRef.current;
            if (hpCfg && item.id === cur.headPuppetCharId) {
              if (hpRt.lastMode === 'record' && hpCfg.mode !== 'record') {
                if (hpRt.recordedCharId && hpRt.recordedFrames.length > 0) {
                  const flushed = [...hpRt.recordedFrames];
                  const flushCharId = hpRt.recordedCharId;
                  hpRt.recordedFrames = [];
                  hpRt.recordedCharId = null;
                  hpRt.lastRecTime = -1;
                  queueMicrotask(() => cur.onCommitHeadPuppetFrames?.(flushCharId, flushed));
                }
              }
              if (hpCfg.mode === 'record' && hpRt.lastMode !== 'record') {
                hpRt.recordedFrames = [];
                hpRt.recordedCharId = item.id;
                hpRt.lastRecTime = -1;
              }
              hpRt.lastMode = hpCfg.mode;

              if (hpCfg.mode !== 'off') {
                const targetTurn = hpCfg.lockTurn ? 0 : hpRt.cursorNx * 48 * hpCfg.range;
                const targetTiltFB = hpCfg.lockTilt ? 0 : hpRt.cursorNy * 32 * hpCfg.range;
                const targetTiltLR = hpCfg.lockTilt ? 0 : -hpRt.cursorNx * 12 * hpCfg.range;
                const dampAlpha = 1 - Math.exp(-dt / Math.max(0.02, hpCfg.smoothing));
                hpRt.curTurnLR += (targetTurn - hpRt.curTurnLR) * dampAlpha;
                hpRt.curTiltFB += (targetTiltFB - hpRt.curTiltFB) * dampAlpha;
                hpRt.curTiltLR += (targetTiltLR - hpRt.curTiltLR) * dampAlpha;

                tiltFB += hpRt.curTiltFB;
                turnLR += hpRt.curTurnLR;
                tiltLR += hpRt.curTiltLR;

                if (hpCfg.mode === 'record' && cur.isPlaying) {
                  const recT = Number(cur.playhead.toFixed(3));
                  const secSinceLast =
                    hpRt.lastRecTime < 0
                      ? 999
                      : Math.abs(recT - hpRt.lastRecTime) * Math.max(1, cur.sceneState.duration);
                  if (secSinceLast >= 0.065) {
                    hpRt.lastRecTime = recT;
                    hpRt.recordedFrames.push({
                      time: recT,
                      faceHeadPose: {
                        tiltFBDeg: Number(hpRt.curTiltFB.toFixed(2)),
                        turnLRDeg: Number(hpRt.curTurnLR.toFixed(2)),
                        tiltLRDeg: Number(hpRt.curTiltLR.toFixed(2)),
                      },
                    });
                  }
                }
              }
            }

            const liveCapHead =
              cur.liveFaceCaptureRef?.current &&
              cur.liveFaceCaptureRef.current.active &&
              cur.liveFaceCaptureRef.current.hasFace &&
              item.id === cur.liveFaceCharId
                ? cur.liveFaceCaptureRef.current.headPose
                : null;
            if (liveCapHead) {
              tiltFB += liveCapHead.tiltFBDeg ?? 0;
              turnLR += liveCapHead.turnLRDeg ?? 0;
              tiltLR += liveCapHead.tiltLRDeg ?? 0;
            }

            // Apply damped human over-the-shoulder upper-torso twist (spine 35% + chest 65%)
            const lfApply = refs.lookFollowStates.get(item.id);
            if (
              !activeAnimPreview &&
              !activeMixPreview &&
              rig &&
              lfApply &&
              (Math.abs(lfApply.torsoYaw) > 0.002 ||
                Math.abs(lfApply.torsoPitch) > 0.002 ||
                Math.abs(lfApply.torsoRoll) > 0.002)
            ) {
              const yawDeg = THREE.MathUtils.radToDeg(lfApply.torsoYaw);
              const pitchDeg = THREE.MathUtils.radToDeg(lfApply.torsoPitch);
              const rollDeg = THREE.MathUtils.radToDeg(lfApply.torsoRoll);
              const spineNode = resolveCharacterBoneNode(entry, 'spine');
              const chestNode = resolveCharacterBoneNode(entry, 'chest');
              if (spineNode && chestNode && spineNode !== chestNode) {
                rig.applyCharSpaceAdditiveBoneAngles('spine', [
                  pitchDeg * 0.35,
                  yawDeg * 0.35,
                  rollDeg * 0.35,
                ]);
                rig.applyCharSpaceAdditiveBoneAngles('chest', [
                  pitchDeg * 0.65,
                  yawDeg * 0.65,
                  rollDeg * 0.65,
                ]);
              } else if (chestNode) {
                rig.applyCharSpaceAdditiveBoneAngles('chest', [pitchDeg, yawDeg, rollDeg]);
              } else if (spineNode) {
                rig.applyCharSpaceAdditiveBoneAngles('spine', [pitchDeg, yawDeg, rollDeg]);
              }
            }

            if (
              Math.abs(tiltFB) > 0.01 ||
              Math.abs(turnLR) > 0.01 ||
              Math.abs(tiltLR) > 0.01
            ) {
              if (rig) {
                rig.applyCharSpaceAdditiveBoneAngles('head', [tiltFB, turnLR, tiltLR]);
              } else {
                const headBone = resolveCharacterBoneNode(entry, 'head');
                if (headBone) {
                  _localEuler.set(
                    THREE.MathUtils.degToRad(tiltFB),
                    THREE.MathUtils.degToRad(turnLR),
                    THREE.MathUtils.degToRad(tiltLR),
                    'XYZ'
                  );
                  _localQuat.setFromEuler(_localEuler);
                  headBone.quaternion.multiply(_localQuat);
                }
              }
            }
            if (Math.abs(shiftFB) > 0.0005 || Math.abs(shiftLR) > 0.0005) {
              const headBone = resolveCharacterBoneNode(entry, 'head');
              if (headBone) {
                if (!entry.restBonePositions.has('head')) {
                  entry.restBonePositions.set('head', headBone.position.clone());
                }
                headBone.position.x += shiftLR;
                headBone.position.z += shiftFB;
              }
            }

            // Automatic procedural leg-lift when stepping over selected Pin Path obstacles
            const charPinPlan = cur.sceneState.pinPathPlans?.[item.id];
            if (
              charPinPlan?.enabled &&
              charPinPlan.stepOverItemIds &&
              charPinPlan.stepOverItemIds.length > 0 &&
              (evalMotion.slot === 'walk' ||
                evalMotion.slot === 'run' ||
                evalMotion.slot === 'sneak')
            ) {
              const charX = entry.group.position.x;
              const charZ = entry.group.position.z;
              let maxProx = 0;
              let obsScale = 1;
              for (const obsId of charPinPlan.stepOverItemIds) {
                const obsEntry = refs.itemGroups.get(obsId);
                if (!obsEntry || !obsEntry.group.visible) continue;
                obsEntry.group.updateMatrixWorld(true);
                _box.setFromObject(obsEntry.group);
                if (_box.isEmpty()) continue;
                const dx = Math.max(_box.min.x - charX, 0, charX - _box.max.x);
                const dz = Math.max(_box.min.z - charZ, 0, charZ - _box.max.z);
                const dist = Math.hypot(dx, dz);
                const radius = 0.55;
                if (dist < radius) {
                  const t = 1 - dist / radius;
                  const prox = t * t * (3 - 2 * t);
                  if (prox > maxProx) {
                    maxProx = prox;
                    const obsH = Math.max(0.1, _box.max.y - _box.min.y);
                    obsScale = THREE.MathUtils.clamp(obsH / 0.35, 0.55, 1.45);
                  }
                }
              }

              if (maxProx > 0.01) {
                const lFootNode = resolveCharacterBoneNode(entry, 'leftFoot');
                const rFootNode = resolveCharacterBoneNode(entry, 'rightFoot');
                let leftWeight = 0.5;
                if (lFootNode && rFootNode) {
                  lFootNode.getWorldPosition(_jointWorldPos);
                  const lY = _jointWorldPos.y;
                  rFootNode.getWorldPosition(_jointWorldPos);
                  const rY = _jointWorldPos.y;
                  leftWeight = THREE.MathUtils.clamp((lY - rY) * 16 + 0.5, 0, 1);
                }
                const rightWeight = 1 - leftWeight;
                const applyLegLift = (side: 'left' | 'right', w: number) => {
                  if (w <= 0.02) return;
                  const strength = maxProx * obsScale * w;
                  const upperRole: RigBoneRole = side === 'left' ? 'leftUpperLeg' : 'rightUpperLeg';
                  const lowerRole: RigBoneRole = side === 'left' ? 'leftLowerLeg' : 'rightLowerLeg';
                  const footRole: RigBoneRole = side === 'left' ? 'leftFoot' : 'rightFoot';
                  const pairs: [RigBoneRole, BonePoseAngles][] = [
                    [upperRole, [-46 * strength, 0, 0]],
                    [lowerRole, [74 * strength, 0, 0]],
                    [footRole, [-24 * strength, 0, 0]],
                  ];
                  for (const [roleKey, angles] of pairs) {
                    if (rig) {
                      rig.applyCharSpaceAdditiveBoneAngles(roleKey, angles);
                    } else {
                      const boneNode = resolveCharacterBoneNode(entry, roleKey);
                      if (boneNode) {
                        _localEuler.set(
                          THREE.MathUtils.degToRad(angles[0]),
                          THREE.MathUtils.degToRad(angles[1]),
                          THREE.MathUtils.degToRad(angles[2]),
                          'XYZ'
                        );
                        _localQuat.setFromEuler(_localEuler);
                        boneNode.quaternion.multiply(_localQuat);
                      }
                    }
                  }
                };
                applyLegLift('left', leftWeight);
                applyLegLift('right', rightWeight);
              }
            }

            // Secondary Follow-Through spring on character head & upper arms
            if (item.secondaryMotion?.enabled) {
              let secSt = refs.secondaryStates.get(item.id);
              if (!secSt) {
                secSt = {
                  prevPos: entry.group.position.clone(),
                  vel: new THREE.Vector3(),
                  springEuler: new THREE.Vector3(),
                  initialized: true,
                };
                refs.secondaryStates.set(item.id, secSt);
              } else {
                const instVx = (entry.group.position.x - secSt.prevPos.x) / Math.max(0.008, dt);
                const instVy = (entry.group.position.y - secSt.prevPos.y) / Math.max(0.008, dt);
                const instVz = (entry.group.position.z - secSt.prevPos.z) / Math.max(0.008, dt);
                secSt.prevPos.copy(entry.group.position);

                const sec = item.secondaryMotion;
                const dragScale = 0.05 + sec.drag * 0.22;
                const targetX = THREE.MathUtils.clamp(-instVz * dragScale + instVy * dragScale * 0.5, -0.32, 0.32);
                const targetZ = THREE.MathUtils.clamp(instVx * dragScale, -0.32, 0.32);
                const stiffness = 24 + sec.bounciness * 55;
                const dampCoeff = 3 + sec.damping * 14;

                secSt.vel.x += ((targetX - secSt.springEuler.x) * stiffness - secSt.vel.x * dampCoeff) * dt;
                secSt.vel.z += ((targetZ - secSt.springEuler.z) * stiffness - secSt.vel.z * dampCoeff) * dt;
                secSt.springEuler.x = THREE.MathUtils.clamp(secSt.springEuler.x + secSt.vel.x * dt, -0.32, 0.32);
                secSt.springEuler.z = THREE.MathUtils.clamp(secSt.springEuler.z + secSt.vel.z * dt, -0.32, 0.32);

                const headNode = resolveCharacterBoneNode(entry, 'head');
                const lArm = resolveCharacterBoneNode(entry, 'leftUpperArm');
                const rArm = resolveCharacterBoneNode(entry, 'rightUpperArm');
                if (headNode) {
                  headNode.rotation.x += secSt.springEuler.x * 0.65;
                  headNode.rotation.z += secSt.springEuler.z * 0.65;
                }
                if (lArm) {
                  lArm.rotation.x += secSt.springEuler.x * 0.9;
                  lArm.rotation.z += secSt.springEuler.z * 0.55;
                }
                if (rArm) {
                  rArm.rotation.x += secSt.springEuler.x * 0.9;
                  rArm.rotation.z += secSt.springEuler.z * 0.55;
                }
              }
            }

            // Living-Life subtle breathing (works even during holdPose / static idle)
            if (life.enabled && life.breathing) {
              const breathTime = cur.isPlaying ? showTimeSec : now * 0.001;
              inst.applyBreathing?.(breathTime, evalMotion.holdPose ? 0.95 : 0.65);
            }

            // Prevent foot sliding/sinking on embedded clips when standing and feet-planted is enabled
            if (
              item.keepFeetPlanted !== false &&
              inst.activeDriver === 'clip' &&
              !_nonSittingBaseSlots.has(evalMotion.slot)
            ) {
              inst.enforceFootPlanting?.();
            }
          }
        }

        // Pass 2: Parented Props ("Attach To" Bone/Joint or Character Root — supports timeline-keyed Attach & Detach!)
        for (const item of cur.sceneState.items) {
          if (item.kind === 'audio') continue;
          const attachState = evaluateItemAttachmentAtTime(item, evalPlayhead);
          if (!attachState.parentItemId) continue;
          const entry = refs.itemGroups.get(item.id);
          const parentEntry = refs.itemGroups.get(attachState.parentItemId);
          if (!entry || !parentEntry || !entry.group.visible) continue;

          parentEntry.group.updateMatrixWorld(true);
          const jointSpec = STORY_ATTACH_JOINTS.find((j) => j.id === attachState.attachJoint);
          const targetNode = jointSpec?.role
            ? resolvePuppetPartBoneNode(parentEntry, jointSpec.role, true) ?? parentEntry.group
            : parentEntry.group;

          targetNode.getWorldPosition(_jointWorldPos);
          targetNode.getWorldQuaternion(_jointWorldQuat);

          if (!refs.gizmoDragging || cur.selectedIds[0] !== item.id) {
            const evalPropTr = evaluateLayeredItemTransform(
              item,
              evalPlayhead,
              evalDuration
            );
            const usePos = attachState.localPosition ?? evalPropTr.position;
            const useRot = attachState.localRotationDeg ?? evalPropTr.rotationDeg;
            const useScale = attachState.scale ?? evalPropTr.scale;

            _localPos.set(usePos[0], usePos[1], usePos[2]);
            _localPos.applyQuaternion(_jointWorldQuat);
            entry.group.position.copy(_jointWorldPos).add(_localPos);

            _localEuler.set(
              THREE.MathUtils.degToRad(useRot[0]),
              THREE.MathUtils.degToRad(useRot[1]),
              THREE.MathUtils.degToRad(useRot[2])
            );
            if (item.secondaryMotion?.enabled) {
              let secSt = refs.secondaryStates.get(item.id);
              if (!secSt) {
                secSt = {
                  prevPos: entry.group.position.clone(),
                  vel: new THREE.Vector3(),
                  springEuler: new THREE.Vector3(),
                  initialized: true,
                };
                refs.secondaryStates.set(item.id, secSt);
              } else {
                const vx = (entry.group.position.x - secSt.prevPos.x) / Math.max(0.008, dt);
                const vz = (entry.group.position.z - secSt.prevPos.z) / Math.max(0.008, dt);
                secSt.prevPos.copy(entry.group.position);
                const sec = item.secondaryMotion;
                const dScale = 0.08 + sec.drag * 0.25;
                const tx = THREE.MathUtils.clamp(-vz * dScale, -0.4, 0.4);
                const tz = THREE.MathUtils.clamp(vx * dScale, -0.4, 0.4);
                const stiff = 22 + sec.bounciness * 55;
                const damp = 3 + sec.damping * 14;
                secSt.vel.x += ((tx - secSt.springEuler.x) * stiff - secSt.vel.x * damp) * dt;
                secSt.vel.z += ((tz - secSt.springEuler.z) * stiff - secSt.vel.z * damp) * dt;
                secSt.springEuler.x = THREE.MathUtils.clamp(secSt.springEuler.x + secSt.vel.x * dt, -0.4, 0.4);
                secSt.springEuler.z = THREE.MathUtils.clamp(secSt.springEuler.z + secSt.vel.z * dt, -0.4, 0.4);
                _localEuler.x += secSt.springEuler.x;
                _localEuler.z += secSt.springEuler.z;
              }
            }
            _localQuat.setFromEuler(_localEuler);
            entry.group.quaternion.copy(_jointWorldQuat).multiply(_localQuat);
            entry.group.scale.set(useScale[0], useScale[1], useScale[2]);
          }
        }

        // Pass 2.5: Live Particle FX & Living Wildlife simulation (after attachments so emitters follow bones/props)
        for (const item of cur.sceneState.items) {
          if (item.kind !== 'fx') continue;
          const entry = refs.itemGroups.get(item.id);
          if (!entry || !entry.fxRuntimes || !entry.group.visible) continue;
          const timing = item.fxTiming;
          const inWindow =
            !timing || timing.mode !== 'window'
              ? true
              : evalPlayhead >= timing.startNorm && evalPlayhead <= timing.endNorm;
          const showBeaconNow =
            !cur.isPreviewMode &&
            !isOffline &&
            item.fxShowBeacon !== false &&
            (cur.selectedIds.includes(item.id) || !cur.isPlaying);
          const layers = item.fxLayers ?? [];
          for (let li = 0; li < layers.length; li++) {
            const layer = layers[li];
            const rt = entry.fxRuntimes.get(layer.id);
            if (!rt) continue;
            rt.setExternalEmitEnabled(inWindow && layer.enabled);
            rt.setShowBeacon(li === 0 && showBeaconNow);
            try {
              rt.update(dt, refs.camera);
            } catch {
              // Gracefully isolate runtime particle error to prevent interrupting scene render loop
            }
          }
        }

        // Pass 3: Lightweight Collision Trigger Evaluation
        if (cur.isPlaying || refs.gizmoDragging) {
          for (const item of cur.sceneState.items) {
            const rules = item.collisionRules;
            if (!rules || rules.length === 0) continue;
            const srcEntry = refs.itemGroups.get(item.id);
            if (!srcEntry || !srcEntry.group.visible) continue;

            for (const rule of rules) {
              const tgtEntry = refs.itemGroups.get(rule.targetItemId);
              if (!tgtEntry || !tgtEntry.group.visible) continue;
              const dist = srcEntry.group.position.distanceTo(tgtEntry.group.position);
              if (dist < 0.95) {
                const lastFired = refs.collisionCooldowns.get(rule.id) ?? 0;
                if (now - lastFired > 900) {
                  refs.collisionCooldowns.set(rule.id, now);
                  cur.onCollisionTriggered?.(item.id, rule.id);
                }
              }
            }
          }
        }

        // Update Spring Bone Secondary Physics & X-Ray Viewport Overlay
        const springPlayheadJumped =
          lastSpringEvalPlayhead >= 0 &&
          (evalPlayhead <= 0.001 || Math.abs(evalPlayhead - lastSpringEvalPlayhead) > 0.22);
        lastSpringEvalPlayhead = evalPlayhead;

        if ((cur.springResetNonce ?? 0) !== lastSpringResetNonce || springPlayheadJumped) {
          lastSpringResetNonce = cur.springResetNonce ?? 0;
          springRuntimes.forEach((rt) => rt.resetAll());
        }
        const springSimActive =
          (cur.isPlaying || (useShotCompiled && cur.isPreviewingStoryboardShot)) &&
          !springJointDragState &&
          !springDrawer.isDrawing;
        if (!cur.selectedSpringChainId) {
          springSelectedJointIdx = null;
        } else if (
          typeof cur.selectedSpringJointIndex === 'number' &&
          cur.selectedSpringJointIndex >= 0
        ) {
          springSelectedJointIdx = cur.selectedSpringJointIndex;
        } else if (cur.onSelectSpringBoneJoint) {
          springSelectedJointIdx = null;
        }
        const showSpringOverlay = Boolean(
          !cur.isPreviewMode &&
            !springSimActive &&
            (cur.springBoneDrawMode || Boolean(cur.selectedSpringChainId))
        );
        if (!showSpringOverlay) {
          springHoveredHandle = null;
        }
        const overlayEntries: SpringOverlayChainEntry[] = [];

        for (const rawItem of cur.sceneState.items) {
          if (rawItem.kind !== 'character' || !rawItem.visible) continue;
          const entry = refs.itemGroups.get(rawItem.id);
          if (!entry) continue;
          const chains = rawItem.springBoneChains ?? [];
          let rt = springRuntimes.get(rawItem.id);
          if (chains.length === 0) {
            if (rt) {
              rt.restoreAllMeshes();
              springRuntimes.delete(rawItem.id);
            }
            continue;
          }
          if (!rt) {
            rt = new SpringBoneRuntime();
            springRuntimes.set(rawItem.id, rt);
          }
          rt.step(chains, entry.group, dt, springSimActive, (role) =>
            resolveCharacterBoneNode(entry, role as RigBoneRole)
          );
          if (!showSpringOverlay) continue;
          const itemOwnsSelectedChain = Boolean(
            cur.selectedSpringChainId &&
              chains.some((c) => c.id === cur.selectedSpringChainId)
          );
          const showItemChains = cur.springBoneDrawMode
            ? cur.selectedIds.length === 0 || cur.selectedIds.includes(rawItem.id)
            : itemOwnsSelectedChain;
          if (!showItemChains) continue;
          _springScaleVec.setFromMatrixScale(entry.group.matrixWorld);
          const charAvgScale = Math.max(
            0.1,
            (_springScaleVec.x + _springScaleVec.y + _springScaleVec.z) / 3
          );
          for (const chain of chains) {
            const simWorld = rt.getSimulatedWorldPositions(chain.id);
            if (simWorld && simWorld.length >= 2) {
              const isSelectedChain = cur.selectedSpringChainId === chain.id;
              if (isSelectedChain) {
                springSelectedCharId = rawItem.id;
                if (
                  springSelectedJointIdx !== null &&
                  springSelectedJointIdx >= simWorld.length
                ) {
                  springSelectedJointIdx = simWorld.length - 1;
                }
              }
              const hoveredIdx =
                springHoveredHandle &&
                springHoveredHandle.charId === rawItem.id &&
                springHoveredHandle.chainId === chain.id
                  ? springHoveredHandle.jointIndex
                  : null;
              overlayEntries.push({
                charId: rawItem.id,
                chain,
                worldPositions: simWorld,
                isSelectedChain,
                selectedJointIndex: isSelectedChain ? springSelectedJointIdx : null,
                hoveredJointIndex: hoveredIdx,
                worldScale: charAvgScale,
              });
            }
          }
        }
        springOverlay.syncChains(
          overlayEntries,
          showSpringOverlay,
          showSpringOverlay && !springSimActive
        );

        // Update camera rig gizmos, live character-relative follow tracking, and Look-At framing
        for (const camItem of cur.sceneState.cameras) {
          const camGrp = refs.cameraGroups.get(camItem.id);
          const targetPosVec = _camTargetVec.set(
            camItem.target[0],
            camItem.target[1],
            camItem.target[2]
          );
          let resolvedHeadY: number | null = null;
          let resolvedCharH = 1.75;
          if (camItem.lookAtItemId) {
            const lookEntry = refs.itemGroups.get(camItem.lookAtItemId);
            if (lookEntry) {
              lookEntry.group.updateMatrixWorld(true);
              if (lookEntry.kind === 'character' && camItem.lookAtBone === 'head') {
                const scaleY = Math.max(0.2, Math.abs(lookEntry.group.scale.y || 1));
                const rt = lookEntry.runtime;
                resolvedCharH = rt ? Math.max(0.55, rt.boundsSize.y * scaleY) : 1.75 * scaleY;
                const crownLocalY = rt
                  ? (rt.boundsCenter.y + rt.boundsSize.y * 0.5) * scaleY
                  : 1.75 * scaleY;
                const crownWorldY = lookEntry.group.position.y + crownLocalY;
                // Aim at upper-chest/chin zone (~17% below true crown) using stabilized group XZ so breathing/head-bob never shakes cameras
                const headAndShouldersTargetY = crownWorldY - resolvedCharH * 0.17;
                resolvedHeadY = headAndShouldersTargetY;
                targetPosVec.set(
                  lookEntry.group.position.x,
                  headAndShouldersTargetY,
                  lookEntry.group.position.z
                );
              } else if (lookEntry.kind === 'character' && camItem.lookAtBone === 'chest') {
                targetPosVec.set(
                  lookEntry.group.position.x,
                  lookEntry.group.position.y + (camItem.lookAtOffsetY ?? 1.15),
                  lookEntry.group.position.z
                );
              } else {
                targetPosVec.copy(lookEntry.group.position);
                if (lookEntry.kind === 'character') {
                  targetPosVec.y += camItem.lookAtOffsetY ?? 1.0;
                }
              }
            }
          }

          const liveCamPosVec = _liveCamPosVec.set(
            camItem.position[0],
            camItem.position[1],
            camItem.position[2]
          );
          let hasLiveFollow = false;
          if (camItem.followItemId && camItem.followOffset) {
            const followEntry = refs.itemGroups.get(camItem.followItemId);
            if (followEntry) {
              const yaw = camItem.id.startsWith('cam_ai_') ? 0 : followEntry.group.rotation.y;
              const fwdX = Math.sin(yaw);
              const fwdZ = Math.cos(yaw);
              const rightX = Math.cos(yaw);
              const rightZ = -Math.sin(yaw);
              let [ox, oy, oz] = camItem.followOffset;
              let baseX = followEntry.group.position.x;
              let baseY = followEntry.group.position.y;
              let baseZ = followEntry.group.position.z;
              if (followEntry.kind === 'character' && camItem.lookAtBone === 'head') {
                const scaleY = Math.max(0.2, Math.abs(followEntry.group.scale.y || 1));
                const rt = followEntry.runtime;
                const charH = rt ? Math.max(0.55, rt.boundsSize.y * scaleY) : resolvedCharH;
                if (resolvedHeadY !== null && camItem.followItemId === camItem.lookAtItemId) {
                  baseX = targetPosVec.x;
                  baseY = resolvedHeadY;
                  baseZ = targetPosVec.z;
                } else {
                  const crownLocalY = rt
                    ? (rt.boundsCenter.y + rt.boundsSize.y * 0.5) * scaleY
                    : 1.75 * scaleY;
                  baseY = followEntry.group.position.y + crownLocalY - charH * 0.17;
                }
                // Guarantee AI head-and-shoulders close-ups pull back enough for full head + headroom + shoulders + waving arm
                if (camItem.id.startsWith('cam_ai_')) {
                  const fovRad = THREE.MathUtils.degToRad(camItem.fov || 40);
                  const minHeadroomDist = (charH * 0.78) / Math.max(0.2, 2 * Math.tan(fovRad * 0.5));
                  const horizLen = Math.hypot(ox, oz);
                  if (horizLen > 0.05 && horizLen < minHeadroomDist) {
                    const pullScale = minHeadroomDist / horizLen;
                    ox *= pullScale;
                    oz *= pullScale;
                  }
                }
              }
              liveCamPosVec.set(
                baseX + rightX * ox + fwdX * oz,
                Math.max(0.15, baseY + oy),
                baseZ + rightZ * ox + fwdZ * oz
              );
              hasLiveFollow = true;
            }
          }

          if (camGrp) {
            camGrp.visible =
              !cur.isPreviewMode &&
              cur.sceneState.activeCameraId !== camItem.id &&
              cur.sceneState.showCameraIcons === true &&
              cur.selectedIds.includes(camItem.id) &&
              camItem.visible !== false;
            if (!refs.gizmoDragging || cur.selectedIds[0] !== camItem.id) {
              camGrp.position.copy(liveCamPosVec);
            }
            if (camGrp.position.distanceToSquared(targetPosVec) > 0.0025) {
              camGrp.lookAt(targetPosVec);
            }
          }

          if (cur.sceneState.activeCameraId === camItem.id && !refs.controlsDragging) {
            if (hasLiveFollow && cur.isPlaying) {
              camera.position.copy(liveCamPosVec);
              refs.controls.target.copy(targetPosVec);
            } else if (camItem.lookAtItemId && cur.isPlaying) {
              refs.controls.target.copy(targetPosVec);
            }
          }
        }

        // Keyframed camera timeline glide / cut evaluation (leaves Free Studio Orbit untouched)
        if (cur.sceneState.activeCameraId !== 'studio') {
          if (
            refs.userAdjustedCamOverride &&
            (cur.isPlaying ||
              isOffline ||
              refs.userAdjustedCamOverride.cameraId !== cur.sceneState.activeCameraId ||
              Math.abs(evalPlayhead - refs.userAdjustedCamOverride.playhead) > 0.002)
          ) {
            refs.userAdjustedCamOverride = null;
            if (refs.lastCameraPoseDirty) {
              refs.lastCameraPoseDirty = false;
              cur.onCameraPoseDirtyChange?.(false);
            }
          }

          if (!refs.controlsDragging && !refs.userAdjustedCamOverride) {
            const evalCam = evaluateCameraCueStateAtTime(cur.sceneState, evalPlayhead);
            if (
              evalCam &&
              (evalCam.cameraId === cur.sceneState.activeCameraId || cur.isPlaying || isOffline)
            ) {
              refs.applyingTimelineCam = true;
              const prevPosX = camera.position.x;
              const prevPosY = camera.position.y;
              const prevPosZ = camera.position.z;
              const posChanged =
                Math.abs(prevPosX - evalCam.position[0]) > 0.001 ||
                Math.abs(prevPosY - evalCam.position[1]) > 0.001 ||
                Math.abs(prevPosZ - evalCam.position[2]) > 0.001;
              if (posChanged) {
                camera.position.set(
                  evalCam.position[0],
                  evalCam.position[1],
                  evalCam.position[2]
                );
              }
              const lookLocked = Boolean(evalCam.cameraDef?.lookAtItemId);
              if (!lookLocked) {
                const tgtChanged =
                  Math.abs(refs.controls.target.x - evalCam.target[0]) > 0.001 ||
                  Math.abs(refs.controls.target.y - evalCam.target[1]) > 0.001 ||
                  Math.abs(refs.controls.target.z - evalCam.target[2]) > 0.001;
                if (tgtChanged) {
                  refs.controls.target.set(
                    evalCam.target[0],
                    evalCam.target[1],
                    evalCam.target[2]
                  );
                }
              }
              if (Math.abs(camera.fov - evalCam.fov) > 0.05) {
                camera.fov = evalCam.fov;
                camera.updateProjectionMatrix();
              }
              if (isOffline) {
                camera.updateMatrixWorld();
              } else {
                refs.controls.update();
              }
              refs.applyingTimelineCam = false;
            }
          }
        } else if (refs.userAdjustedCamOverride || refs.lastCameraPoseDirty) {
          refs.userAdjustedCamOverride = null;
          if (refs.lastCameraPoseDirty) {
            refs.lastCameraPoseDirty = false;
            cur.onCameraPoseDirtyChange?.(false);
          }
        }

        // Selection highlight & TransformControls (detaches automatically if locked or preview mode!)
        const primaryId = cur.selectedIds[0];
        const primaryObj =
          (primaryId ? refs.itemGroups.get(primaryId)?.group : undefined) ??
          (primaryId ? refs.lightGroups.get(primaryId)?.group : undefined) ??
          (primaryId ? refs.cameraGroups.get(primaryId) : undefined) ??
          null;

        const selectedShaft = primaryId
          ? (cur.sceneState.lightShafts ?? []).find((s) => s.id === primaryId) ?? null
          : null;

        const isLocked = Boolean(
          primaryId &&
            (cur.sceneState.items.find((i) => i.id === primaryId)?.locked ||
              cur.sceneState.lights.find((l) => l.id === primaryId)?.locked ||
              cur.sceneState.cameras.find((c) => c.id === primaryId)?.locked ||
              selectedShaft?.locked)
        );

        const primaryLightEntry = primaryId ? refs.lightGroups.get(primaryId) : undefined;
        const hidePrimarySelectionBox = Boolean(
          primaryLightEntry && !primaryLightEntry.fixtureVisuals.visible
        );
        if (!cur.isPreviewMode && primaryObj && primaryObj.visible && !hidePrimarySelectionBox) {
          refs.selectionBox.setFromObject(primaryObj);
          refs.selectionBox.visible = true;
        } else {
          refs.selectionBox.visible = false;
        }

        // Puppet Joint Highlight & Bone Proxy Gizmo Attachment
        let activeBoneNode: THREE.Object3D | null = null;
        let activeCharEntry: { group: THREE.Group; runtime?: StudioActorRuntime } | null = null;
        let activePartDef: (typeof STORY_PUPPET_PARTS)[number] | null = null;
        if (primaryId && cur.selectedPuppetPart) {
          const charEntry = refs.itemGroups.get(primaryId);
          if (charEntry && charEntry.kind === 'character') {
            charEntry.group.updateMatrixWorld(true);
            const partDef = STORY_PUPPET_PARTS.find((p) => p.id === cur.selectedPuppetPart);
            if (partDef) {
              activeBoneNode = resolvePuppetPartBoneNode(charEntry, partDef.role, true);
              activeCharEntry = charEntry;
              activePartDef = partDef;
            }
          }
        }

        if (activeBoneNode && activeCharEntry && activePartDef) {
          activeBoneNode.getWorldPosition(_jointWorldPos);
          refs.jointIndicator.position.copy(_jointWorldPos);
          refs.jointIndicator.scale.setScalar(1);
          refs.jointIndicator.visible = !cur.isPreviewMode;

          if (!(refs.gizmoDragging && refs.transformControls.object === refs.boneProxy)) {
            activeBoneNode.getWorldQuaternion(_jointWorldQuat);
            refs.boneProxy.position.copy(_jointWorldPos);
            refs.boneProxy.quaternion.copy(_jointWorldQuat);
            refs.boneProxy.scale.setScalar(1);
          }

          if (!cur.isPreviewMode && !isLocked) {
            const desiredMode = cur.transformTool === 'move' ? 'translate' : 'rotate';
            if (refs.transformControls.mode !== desiredMode) {
              refs.transformControls.setMode(desiredMode);
            }
            if (refs.transformControls.object !== refs.boneProxy) {
              refs.transformControls.attach(refs.boneProxy);
            }
          } else {
            if (refs.transformControls.object) {
              refs.transformControls.detach();
            }
          }
        } else if (cur.springBoneDrawMode) {
          refs.jointIndicator.visible = false;
          if (refs.transformControls.object) {
            refs.transformControls.detach();
          }
        } else if (
          !cur.isPreviewMode &&
          !springSimActive &&
          cur.selectedSpringChainId &&
          springSelectedCharId &&
          springSelectedJointIdx !== null &&
          springOverlay.getHandleWorldPosition(
            springSelectedCharId,
            cur.selectedSpringChainId,
            springSelectedJointIdx,
            _jointWorldPos
          )
        ) {
          refs.jointIndicator.visible = false;
          if (!(refs.gizmoDragging && refs.transformControls.object === springJointProxy)) {
            springJointProxy.position.copy(_jointWorldPos);
            const charEntry = refs.itemGroups.get(springSelectedCharId);
            if (charEntry) {
              springJointProxy.quaternion.copy(charEntry.group.quaternion);
            } else {
              springJointProxy.quaternion.identity();
            }
            springJointProxy.scale.setScalar(1);
          }
          if (refs.transformControls.mode !== 'translate') {
            refs.transformControls.setMode('translate');
          }
          if (refs.transformControls.object !== springJointProxy) {
            refs.transformControls.attach(springJointProxy);
          }
        } else if (
          !cur.isPreviewMode &&
          cur.selectedPinTarget &&
          cur.selectedPinTarget !== 'none' &&
          refs.pinRig.root.visible
        ) {
          refs.jointIndicator.visible = false;
          const pinObj =
            cur.selectedPinTarget === 'green' ? refs.pinRig.greenCross : refs.pinRig.redCross;
          const desiredMode = cur.transformTool === 'rotate' ? 'rotate' : 'translate';
          if (refs.transformControls.mode !== desiredMode) {
            refs.transformControls.setMode(desiredMode);
          }
          if (refs.transformControls.object !== pinObj) {
            refs.transformControls.attach(pinObj);
          }
        } else if (
          selectedShaft &&
          !cur.isPreviewMode &&
          !isLocked &&
          !cur.shaftDrawState &&
          cur.transformTool !== 'select'
        ) {
          refs.jointIndicator.visible = false;
          const ep = refs.customShaftRig?.getShaftEndpoints(selectedShaft.id);
          if (ep) {
            _shaftStart.copy(ep.start);
            _shaftEnd.copy(ep.end);
          } else {
            resolveStoryLightShaftEndpoints(
              selectedShaft,
              refs.itemGroups,
              _storySunDir,
              _shaftStart,
              _shaftEnd
            );
          }
          _shaftDir.subVectors(_shaftEnd, _shaftStart);
          const shaftLen = Math.max(0.25, _shaftDir.length());
          _shaftDir.divideScalar(shaftLen);

          const desiredMode = cur.transformTool === 'rotate' ? 'rotate' : 'translate';
          const handleMode = cur.shaftHandleMode ?? 'whole';
          if (!(refs.gizmoDragging && refs.transformControls.object === refs.shaftProxy)) {
            if (desiredMode === 'rotate' || handleMode === 'target') {
              refs.shaftProxy.position.copy(_shaftStart);
            } else if (handleMode === 'source') {
              refs.shaftProxy.position.copy(_shaftEnd);
            } else {
              refs.shaftProxy.position
                .copy(_shaftStart)
                .addScaledVector(_shaftDir, Math.min(shaftLen * 0.5, 2.2));
            }
            refs.shaftProxy.quaternion.setFromUnitVectors(_shaftUpAxis, _shaftDir);
            refs.shaftProxy.scale.setScalar(1);
          }
          if (refs.transformControls.mode !== desiredMode) {
            refs.transformControls.setMode(desiredMode);
          }
          if (refs.transformControls.object !== refs.shaftProxy) {
            refs.transformControls.attach(refs.shaftProxy);
          }
        } else {
          refs.jointIndicator.visible = false;
          if (
            cur.isPreviewMode ||
            cur.transformTool === 'select' ||
            !primaryObj ||
            !primaryObj.visible ||
            isLocked
          ) {
            if (refs.transformControls.object) {
              refs.transformControls.detach();
            }
          } else {
            const isLightOrCam =
              Boolean(primaryId && refs.lightGroups.has(primaryId)) ||
              Boolean(primaryId && refs.cameraGroups.has(primaryId));
            const desiredMode = isLightOrCam
              ? 'translate'
              : cur.transformTool === 'move'
              ? 'translate'
              : cur.transformTool === 'rotate'
              ? 'rotate'
              : 'scale';
            if (refs.transformControls.mode !== desiredMode) {
              refs.transformControls.setMode(desiredMode);
            }
            if (refs.transformControls.object !== primaryObj) {
              refs.transformControls.attach(primaryObj);
            }
          }
        }

        // Contact-Pin & Ground Walk Path Viewport Rig (strictly hidden in Play Show / Preview Mode!)
        const activePinCharId =
          cur.activePinCharId ??
          cur.selectedIds.find((id) => Boolean(cur.sceneState.pinPathPlans?.[id])) ??
          null;
        const activePlan = activePinCharId ? cur.sceneState.pinPathPlans?.[activePinCharId] : undefined;
        const pinCharEntry = activePinCharId ? refs.itemGroups.get(activePinCharId) : undefined;
        const pinCharItem = activePinCharId
          ? cur.sceneState.items.find((i) => i.id === activePinCharId && i.kind === 'character')
          : undefined;

        if (
          !cur.isPreviewMode &&
          activePlan &&
          activePlan.enabled &&
          activePlan.showInViewport &&
          pinCharEntry &&
          pinCharItem &&
          pinCharEntry.group.visible
        ) {
          refs.pinRig.root.visible = true;
          pinCharEntry.group.updateMatrixWorld(true);

          const scaleY = Math.max(0.2, Math.abs(pinCharEntry.group.scale.y || 1));
          const scaleZ = Math.max(0.2, Math.abs(pinCharEntry.group.scale.z || 1));
          const baseHipsY =
            typeof pinCharEntry.standingHipsLocalY === 'number' && pinCharEntry.standingHipsLocalY > 0.15
              ? pinCharEntry.standingHipsLocalY
              : (pinCharEntry.runtime?.boundsSize.y ?? 1.72) * 0.48;
          const pinMetrics: CharacterPinMetrics = {
            standingHipsY: baseHipsY * scaleY,
            standingButtLocal: [0, baseHipsY * scaleY * 0.91, -0.09 * scaleZ],
            sittingButtLocal: [0, Math.max(0.035, baseHipsY * scaleY * 0.145), -0.025 * scaleZ],
            legLengthMeters: pinCharEntry.runtime?.instance.getMeasuredLegLengthMeters?.() ?? 0.78,
            scaleY,
          };

          // Place Green Marker dynamically on the character's butt/hips/feet so user sees it stick & land on the Red Marker
          const evalMotionNow = evaluateLayeredCharacterMotionAndFace(
            pinCharItem,
            cur.playhead,
            cur.sceneState.duration
          );
          const { visualStandingLocal, finalPoseContactLocal } = resolvePinAnchorLocals(
            activePlan,
            pinMetrics
          );
          const isDraggingGreenPin =
            refs.gizmoDragging && refs.transformControls.object === refs.pinRig.greenCross;
          const isDraggingRedPin =
            refs.gizmoDragging && refs.transformControls.object === refs.pinRig.redCross;

          const baseStandingLocal = resolvePinAnchorLocals(
            { ...activePlan, greenLocalOffset: [0, 0, 0] },
            pinMetrics
          ).visualStandingLocal;
          _localPos.set(baseStandingLocal[0], baseStandingLocal[1], baseStandingLocal[2]);
          _localPos.applyQuaternion(pinCharEntry.group.quaternion);
          const baseAnchorWorld = pinCharEntry.group.position.clone().add(_localPos);
          refs.pinRig.greenCross.userData.baseAnchorWorld = baseAnchorWorld;

          if (!isDraggingGreenPin) {
            if (activePlan.anchorPart === 'feet') {
              _localPos.set(
                visualStandingLocal[0],
                visualStandingLocal[1],
                visualStandingLocal[2]
              );
              _localPos.applyQuaternion(pinCharEntry.group.quaternion);
              refs.pinRig.greenCross.position.copy(pinCharEntry.group.position).add(_localPos);
            } else {
              const hipsNode = resolveCharacterBoneNode(pinCharEntry, 'hips');
              if (hipsNode) {
                hipsNode.getWorldPosition(_jointWorldPos);
                const isSeated = evalMotionNow.slot === 'sit';
                const offY = isSeated
                  ? -0.05 * scaleY + activePlan.greenLocalOffset[1] + activePlan.seatHeightFineTune
                  : -0.06 * scaleY + activePlan.greenLocalOffset[1];
                const offZ = (isSeated ? -0.025 : -0.09) * scaleZ + activePlan.greenLocalOffset[2];
                _localPos.set(activePlan.greenLocalOffset[0], offY, offZ);
                _localPos.applyQuaternion(pinCharEntry.group.quaternion);
                refs.pinRig.greenCross.position.copy(_jointWorldPos).add(_localPos);
              } else {
                const fallbackLocal = evalMotionNow.slot === 'sit' ? finalPoseContactLocal : visualStandingLocal;
                _localPos.set(fallbackLocal[0], fallbackLocal[1], fallbackLocal[2]);
                _localPos.applyQuaternion(pinCharEntry.group.quaternion);
                refs.pinRig.greenCross.position.copy(pinCharEntry.group.position).add(_localPos);
              }
            }
            refs.pinRig.greenCross.rotation.set(
              0,
              pinCharEntry.group.rotation.y + THREE.MathUtils.degToRad(activePlan.greenYawOffsetDeg),
              0
            );
          }

          // Place Red Target Marker on log / prop / destination
          if (!isDraggingRedPin) {
            refs.pinRig.redCross.position.set(
              activePlan.redTargetPos[0],
              activePlan.redTargetPos[1],
              activePlan.redTargetPos[2]
            );
            refs.pinRig.redCross.rotation.set(
              0,
              THREE.MathUtils.degToRad(activePlan.redTargetYawDeg),
              0
            );
          }

          // Measure optional obstacle prop bounds & rebuild ground walk spline preview when changed
          let targetBounds: TargetPropBounds | null = null;
          if (activePlan.redTargetItemId) {
            const tgtEntry = refs.itemGroups.get(activePlan.redTargetItemId);
            if (tgtEntry) {
              tgtEntry.group.updateMatrixWorld(true);
              _box.setFromObject(tgtEntry.group);
              if (!_box.isEmpty()) {
                _box.getCenter(_boxCenter);
                _box.getSize(_boxSize);
                targetBounds = {
                  min: [_box.min.x, _box.min.y, _box.min.z],
                  max: [_box.max.x, _box.max.y, _box.max.z],
                  center: [_boxCenter.x, _boxCenter.y, _boxCenter.z],
                  size: [_boxSize.x, _boxSize.y, _boxSize.z],
                };
              }
            }
          }

          const stepOverObstacles: TargetPropBounds[] = [];
          for (const obsId of activePlan.stepOverItemIds ?? []) {
            const obsEntry = refs.itemGroups.get(obsId);
            if (!obsEntry || !obsEntry.group.visible) continue;
            obsEntry.group.updateMatrixWorld(true);
            _box.setFromObject(obsEntry.group);
            if (!_box.isEmpty()) {
              _box.getCenter(_boxCenter);
              _box.getSize(_boxSize);
              stepOverObstacles.push({
                min: [_box.min.x, _box.min.y, _box.min.z],
                max: [_box.max.x, _box.max.y, _box.max.z],
                center: [_boxCenter.x, _boxCenter.y, _boxCenter.z],
                size: [_boxSize.x, _boxSize.y, _boxSize.z],
              });
            }
          }

          const startTransform = evaluateLayeredItemTransform(
            pinCharItem,
            clampNum(activePlan.startTimeNorm, 0, 0.85),
            cur.sceneState.duration
          );
          const pathSig = JSON.stringify([
            startTransform.position,
            activePlan.redTargetPos,
            activePlan.redTargetYawDeg,
            activePlan.greenYawOffsetDeg,
            activePlan.greenLocalOffset,
            activePlan.anchorPart,
            activePlan.endAction,
            activePlan.waypoints,
            activePlan.stepOverItemIds ?? [],
            activePlan.approachDistance,
            activePlan.backupBeforeSit,
            activePlan.seatHeightFineTune,
            activePlan.locomotionStyle,
            activePlan.speedMultiplier,
            targetBounds?.center ?? null,
            stepOverObstacles.map((o) => o.center),
          ]);

          if (refs.pinRig.lastPathSig !== pathSig) {
            refs.pinRig.lastPathSig = pathSig;
            const computed = computePinPathPlanPreview({
              plan: activePlan,
              startPos: startTransform.position,
              startYawDeg: startTransform.rotationDeg[1],
              sceneDurationSec: cur.sceneState.duration,
              metrics: pinMetrics,
              targetBounds,
              stepOverObstacles,
              sampleGroundY: (x, z) =>
                viewportActionsRef.current?.getSurfaceHeightBelow(x, z, 20, pinCharItem.id) ?? 0,
            });

            refs.pinRig.walkRibbon.geometry.dispose();
            refs.pinRig.walkRibbon.geometry = buildRibbonMeshGeometry(
              computed.walkPathPoints,
              0.06,
              0.032
            );

            refs.pinRig.backupRibbon.geometry.dispose();
            if (computed.backupSegment) {
              refs.pinRig.backupRibbon.visible = true;
              refs.pinRig.backupRibbon.geometry = buildRibbonMeshGeometry(
                [computed.backupSegment.from, computed.backupSegment.to],
                0.048,
                0.038
              );
              refs.pinRig.approachRing.visible = true;
              refs.pinRig.approachRing.position.set(
                computed.approachPos[0],
                computed.approachPos[1] + 0.035,
                computed.approachPos[2]
              );
            } else {
              refs.pinRig.backupRibbon.visible = false;
              refs.pinRig.backupRibbon.geometry = new THREE.BufferGeometry();
              refs.pinRig.approachRing.visible = false;
            }

            // Directional chevrons along the ground walk path
            disposeObject3D(refs.pinRig.chevronsGroup);
            refs.pinRig.chevronsGroup.clear();
            const wPts = computed.walkPathPoints;
            if (wPts.length >= 4) {
              const strideStep = Math.max(3, Math.floor(wPts.length / 6));
              const chevMat = new THREE.MeshBasicMaterial({
                color: '#A7F3D0',
                transparent: true,
                opacity: 0.9,
                depthTest: false,
                depthWrite: false,
              });
              for (let ci = strideStep; ci < wPts.length - 1; ci += strideStep) {
                const p0 = wPts[ci - 1];
                const p1 = wPts[ci];
                const dx = p1[0] - p0[0];
                const dz = p1[2] - p0[2];
                if (Math.hypot(dx, dz) < 0.02) continue;
                const cone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 8), chevMat);
                cone.rotation.x = Math.PI / 2;
                const chevWrap = new THREE.Group();
                chevWrap.position.set(p1[0], p1[1] + 0.055, p1[2]);
                chevWrap.rotation.y = Math.atan2(dx, dz);
                cone.renderOrder = 995;
                chevWrap.add(cone);
                refs.pinRig.chevronsGroup.add(chevWrap);
              }
            }

            // Waypoint handles (draggable spheres on ground)
            disposeObject3D(refs.pinRig.waypointsGroup);
            refs.pinRig.waypointsGroup.clear();
            refs.pinRig.waypointMeshes = [];
            const wpList: { pt: [number, number]; idx: number; isAuto: boolean }[] =
              activePlan.waypoints.length > 0
                ? activePlan.waypoints.map((pt, idx) => ({ pt, idx, isAuto: false }))
                : computed.virtualJointsXZ.map((pt, idx) => ({ pt, idx, isAuto: true }));
            for (const wp of wpList) {
              const wpSphere = new THREE.Mesh(
                new THREE.SphereGeometry(0.13, 14, 14),
                new THREE.MeshBasicMaterial({
                  color: wp.isAuto ? '#FDE047' : '#FACC15',
                  transparent: true,
                  opacity: wp.isAuto ? 0.78 : 0.96,
                  depthTest: false,
                  depthWrite: false,
                })
              );
              const wy =
                viewportActionsRef.current?.getSurfaceHeightBelow(
                  wp.pt[0],
                  wp.pt[1],
                  20,
                  pinCharItem.id
                ) ?? 0;
              wpSphere.position.set(wp.pt[0], wy + 0.09, wp.pt[1]);
              wpSphere.renderOrder = 997;
              wpSphere.userData.pinWaypointIdx = wp.idx;
              wpSphere.userData.isAutoDetour = wp.isAuto;
              if (wp.isAuto) {
                wpSphere.userData.virtualJoints = computed.virtualJointsXZ;
              }
              refs.pinRig.waypointsGroup.add(wpSphere);
              refs.pinRig.waypointMeshes.push(wpSphere);
            }
          }
        } else {
          refs.pinRig.root.visible = false;
        }

        // Smooth camera goal interpolation (spherical arc orbit so 180-deg switches never stall)
        const hasCamGoal = Boolean(!isOffline && refs.camGoalPos && refs.camGoalTarget);
        if (!isOffline && refs.camGoalPos && refs.camGoalTarget) {
          const lambda = 12;
          refs.controls.target.x = THREE.MathUtils.damp(
            refs.controls.target.x,
            refs.camGoalTarget.x,
            lambda,
            dt
          );
          refs.controls.target.y = THREE.MathUtils.damp(
            refs.controls.target.y,
            refs.camGoalTarget.y,
            lambda,
            dt
          );
          refs.controls.target.z = THREE.MathUtils.damp(
            refs.controls.target.z,
            refs.camGoalTarget.z,
            lambda,
            dt
          );

          if (refs.camGoalDist !== null) {
            _arcDir.subVectors(camera.position, refs.controls.target);
            const curDist = _arcDir.length();
            if (curDist < 1e-6) _arcDir.set(0, 0, 1);
            else _arcDir.divideScalar(curDist);

            _goalDir.subVectors(refs.camGoalPos, refs.camGoalTarget);
            if (_goalDir.lengthSq() < 1e-8) _goalDir.set(0, 0, 1);
            else _goalDir.normalize();

            const dot = THREE.MathUtils.clamp(_arcDir.dot(_goalDir), -1, 1);
            const totalAngle = Math.acos(dot);
            const nextDist = THREE.MathUtils.damp(curDist, refs.camGoalDist, lambda, dt);
            const stepFactor = 1 - Math.exp(-lambda * dt);

            if (totalAngle > 0.002) {
              _orbitAxis.crossVectors(_arcDir, _goalDir);
              if (_orbitAxis.lengthSq() < 1e-7) {
                if (Math.abs(_arcDir.y) > 0.98) {
                  _orbitAxis.set(1, 0, 0);
                } else {
                  _orbitAxis.set(0, 1, 0);
                }
              } else {
                _orbitAxis.normalize();
              }
              _orbitQuat.setFromAxisAngle(_orbitAxis, totalAngle * stepFactor);
              _arcDir.applyQuaternion(_orbitQuat).normalize();
            } else {
              _arcDir.copy(_goalDir);
            }

            camera.position.copy(refs.controls.target).addScaledVector(_arcDir, nextDist);

            if (
              totalAngle < 0.015 &&
              Math.abs(nextDist - refs.camGoalDist) < 0.02 &&
              refs.controls.target.distanceTo(refs.camGoalTarget) < 0.02
            ) {
              camera.position.copy(refs.camGoalPos);
              refs.controls.target.copy(refs.camGoalTarget);
              refs.camGoalPos = null;
              refs.camGoalTarget = null;
              refs.camGoalDist = null;
              if (cur.sceneState.activeCameraId !== 'studio') {
                cur.onUpdateCamera(cur.sceneState.activeCameraId, {
                  position: [round2(camera.position.x), round2(camera.position.y), round2(camera.position.z)],
                  target: [
                    round2(refs.controls.target.x),
                    round2(refs.controls.target.y),
                    round2(refs.controls.target.z),
                  ],
                });
              }
            }
          } else {
            camera.position.x = THREE.MathUtils.damp(camera.position.x, refs.camGoalPos.x, lambda, dt);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, refs.camGoalPos.y, lambda, dt);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, refs.camGoalPos.z, lambda, dt);
            if (
              camera.position.distanceTo(refs.camGoalPos) < 0.02 &&
              refs.controls.target.distanceTo(refs.camGoalTarget) < 0.02
            ) {
              camera.position.copy(refs.camGoalPos);
              refs.controls.target.copy(refs.camGoalTarget);
              refs.camGoalPos = null;
              refs.camGoalTarget = null;
              refs.camGoalDist = null;
            }
          }
        }

        if (isOffline) {
          camera.updateMatrixWorld();
        } else if (hasCamGoal) {
          const prevDamp = refs.controls.enableDamping;
          refs.controls.enableDamping = false;
          refs.controls.update();
          refs.controls.enableDamping = prevDamp;
        } else {
          refs.controls.update();
        }

        // Volumetric sun shafts & sunlit dust motes for Forest Glade / atmospheric lighting
        const keyLightDef =
          cur.sceneState.lights.find(
            (l) => l.kind === 'directional' && l.visible && !l.isolateToTarget
          ) ??
          cur.sceneState.lights.find((l) => l.kind === 'directional' && l.visible) ??
          cur.sceneState.lights[0];
        const keyLightEntry = keyLightDef ? refs.lightGroups.get(keyLightDef.id) : undefined;
        const dirSunLight =
          keyLightEntry?.light instanceof THREE.DirectionalLight ? keyLightEntry.light : undefined;
        if (keyLightDef) {
          _storySunDir.set(
            keyLightDef.position[0] - keyLightDef.target[0],
            Math.max(1.2, keyLightDef.position[1] - keyLightDef.target[1]),
            keyLightDef.position[2] - keyLightDef.target[2]
          );
          if (_storySunDir.lengthSq() < 0.01) _storySunDir.set(5, 7, 4);
          _storySunColor.set(keyLightDef.color);
        } else {
          const sunRad = ((look.sunAngleDeg ?? 42) * Math.PI) / 180;
          _storySunDir.set(Math.cos(sunRad) * 8, 6.5, Math.sin(sunRad) * 8);
          _storySunColor.set('#FFF5E0');
        }

        const raysOn = Boolean(look.godRaysEnabled);
        const raysStrength = THREE.MathUtils.clamp(look.godRaysIntensity ?? 0.72, 0, 1.5);
        if (refs.stageVolAtmo) {
          refs.stageVolAtmo.group.visible = !cur.sceneState.worldImported && raysOn && raysStrength > 0.02;
          if (refs.stageVolAtmo.group.visible) {
            _storyAtmoState.sunPos.copy(_storySunDir).normalize().multiplyScalar(80);
            _storyAtmoState.sunColor.copy(_storySunColor);
            _storyAtmoState.sunIntensity = keyLightDef?.intensity ?? 1.8;
            _storyAtmoState.horizonColor.set(look.fogColor || look.skyColor || '#264430');
            _storyAtmoState.fogColor.copy(_storyAtmoState.horizonColor);
            refs.stageVolAtmo.applyConfig({
              godRaysEnabled: raysOn,
              godRaysIntensity: raysStrength,
              atmosphericDust: 0.7,
            });
            refs.stageVolAtmo.syncAtmosphere(_storyAtmoState, _storyAtmoStubLevel);
            refs.stageVolAtmo.update(camera, dt, effElapsedSec, _storyAtmoState, refs.controls.target);
          }
        }
        if (cur.sceneState.worldImported && refs.worldHandles?.volumetricAtmosphere) {
          refs.worldHandles.volumetricAtmosphere.group.visible = raysOn || Boolean(currentLevel?.godRaysEnabled);
          if (refs.worldHandles.volumetricAtmosphere.group.visible) {
            _storyAtmoState.sunPos.copy(_storySunDir).normalize().multiplyScalar(80);
            _storyAtmoState.sunColor.copy(_storySunColor);
            refs.worldHandles.volumetricAtmosphere.update(
              camera,
              dt,
              effElapsedSec,
              _storyAtmoState,
              refs.controls.target
            );
          }
        }

        // Camera-anchored Rain / Storm / Snow / Fireflies volume (focused on framed foreground/midground)
        if (refs.stageWeather) {
          const activeWeather = look.weatherKind ?? 'none';
          if (activeWeather === 'none') {
            refs.stageWeather.group.visible = false;
          } else {
            camera.getWorldDirection(_storyWeatherFwd);
            const camToTargetDist = camera.position.distanceTo(refs.controls.target);
            const reach = THREE.MathUtils.clamp(camToTargetDist * 0.78, 4.0, 12.0);
            _storyWeatherFocus.copy(camera.position).addScaledVector(_storyWeatherFwd, reach);
            _storyWeatherFocus.y = refs.controls.target.y + 1.4;
            const windRad = ((look.weatherWindAngleDeg ?? 32) * Math.PI) / 180;
            refs.stageWeather.update(
              refs.renderer,
              dt,
              effElapsedSec,
              activeWeather,
              look.weatherWind ?? 0.45,
              look.weatherIntensity ?? 0.65,
              Math.cos(windRad),
              Math.sin(windRad),
              _storyWeatherFocus.x,
              _storyWeatherFocus.y,
              _storyWeatherFocus.z
            );
          }
        }

        // Phase 2: Sync TSL character subsurface scattering / velvet sheen / wet eye uniforms
        _storyRimDir.copy(refs.rimLight.position);
        if (_storyRimDir.lengthSq() < 0.01) _storyRimDir.set(-6, 4.5, -5.5);
        _storyRimDir.normalize();
        const allowKeyCinema = !soloLightId || Boolean(keyLightDef && soloLightId === keyLightDef.id);
        const cinemaForUniforms = soloLightId
          ? {
              ...cinema,
              groundBounceEnabled:
                allowAmbientLight || allowIblLight ? cinema.groundBounceEnabled : false,
              skinSssEnabled: allowKeyCinema || allowRimLight ? cinema.skinSssEnabled : false,
              velvetSheenEnabled: allowKeyCinema || allowRimLight ? cinema.velvetSheenEnabled : false,
              wetEyesEnabled: allowKeyCinema || allowRimLight ? cinema.wetEyesEnabled : false,
            }
          : cinema;
        syncStoryCinemaMaterialUniforms(
          cinemaForUniforms,
          _storySunDir,
          allowKeyCinema ? _storySunColor : _storyBlackColor,
          _storyRimDir,
          allowRimLight ? refs.rimLight.color : _storyBlackColor
        );

        // Zero-lag character-linked lights + true per-character isolated TSL lighting
        for (const list of _storyIsoLightsByChar.values()) {
          list.length = 0;
        }
        for (const lDef of cur.sceneState.lights) {
          const lEntry = refs.lightGroups.get(lDef.id);
          if (!lEntry) continue;
          const targetEntry = lDef.assignedItemId
            ? refs.itemGroups.get(lDef.assignedItemId)
            : undefined;

          let posX = lDef.position[0];
          let posY = lDef.position[1];
          let posZ = lDef.position[2];
          let tgtX = lDef.target[0];
          let tgtY = lDef.target[1];
          let tgtZ = lDef.target[2];

          if (targetEntry) {
            const scaleY = Math.max(0.25, Math.abs(targetEntry.group.scale.y || 1));
            tgtX = targetEntry.group.position.x;
            tgtY = targetEntry.group.position.y + 1.0 * scaleY;
            tgtZ = targetEntry.group.position.z;
            const azRad = THREE.MathUtils.degToRad(
              (lDef.orbitAzimuthDeg ?? 145) + THREE.MathUtils.radToDeg(targetEntry.group.rotation.y)
            );
            const elRad = THREE.MathUtils.degToRad(lDef.orbitElevationDeg ?? 30);
            const dist = Math.max(0.5, lDef.orbitDistance ?? 3.4);
            const cosEl = Math.cos(elRad);
            posX = tgtX + Math.sin(azRad) * cosEl * dist;
            posY = tgtY + Math.sin(elRad) * dist;
            posZ = tgtZ + Math.cos(azRad) * cosEl * dist;

            if (!refs.gizmoDragging || cur.selectedIds[0] !== lDef.id) {
              lEntry.group.position.set(posX, posY, posZ);
            } else {
              posX = lEntry.group.position.x;
              posY = lEntry.group.position.y;
              posZ = lEntry.group.position.z;
            }
            lEntry.fixtureVisuals.lookAt(tgtX, tgtY, tgtZ);
            if (lEntry.light instanceof THREE.DirectionalLight) {
              lEntry.light.target.position.set(tgtX, tgtY, tgtZ);
              lEntry.light.target.updateMatrixWorld();
            }
          }

          const mutedBySolo = Boolean(soloLightId && soloLightId !== lDef.id);
          const effectiveVisible = lDef.visible || Boolean(soloLightId && soloLightId === lDef.id);
          if (
            effectiveVisible &&
            lDef.isolateToTarget &&
            lDef.assignedItemId &&
            targetEntry &&
            !mutedBySolo
          ) {
            lEntry.light.intensity = 0;
            lEntry.light.castShadow = false;
            _storyIsoTempColor.set(lDef.color);
            const isoIntensity =
              lDef.kind === 'directional'
                ? lDef.intensity * look.contrast
                : lDef.intensity * 1.05;
            if (isoIntensity > 0.001) {
              let bucket = _storyIsoLightsByChar.get(lDef.assignedItemId);
              if (!bucket) {
                bucket = [];
                _storyIsoLightsByChar.set(lDef.assignedItemId, bucket);
              }
              bucket.push({
                isDirectional: lDef.kind === 'directional',
                position: [posX, posY, posZ],
                dirToLight: [posX - tgtX, posY - tgtY, posZ - tgtZ],
                colorR: _storyIsoTempColor.r * isoIntensity,
                colorG: _storyIsoTempColor.g * isoIntensity,
                colorB: _storyIsoTempColor.b * isoIntensity,
                falloffDist: Math.max(0.5, lDef.falloffDistance ?? 8),
              });
            }
          }
        }
        for (const [itemId, entry] of refs.itemGroups) {
          if (entry.kind === 'character') {
            syncStoryCharacterIsolatedLights(
              entry.group,
              _storyIsoLightsByChar.get(itemId) ?? _storyEmptyIsoLights
            );
          }
        }

        // Locate primary hero character (selected character -> first visible character) for volumetric shafts & auto-focus DoF
        let heroCharEntry:
          | { group: THREE.Group; kind: 'character' | 'object' | 'audio' | 'fx'; runtime?: StudioActorRuntime }
          | undefined;
        for (const selId of cur.selectedIds) {
          const e = refs.itemGroups.get(selId);
          if (e && e.kind === 'character' && e.group.visible) {
            heroCharEntry = e;
            break;
          }
        }
        if (!heroCharEntry) {
          for (const it of cur.sceneState.items) {
            if (it.kind !== 'character' || !it.visible) continue;
            const e = refs.itemGroups.get(it.id);
            if (e && e.group.visible) {
              heroCharEntry = e;
              break;
            }
          }
        }

        if (heroCharEntry) {
          _storyBeamCenter.copy(heroCharEntry.group.position);
          _storyBeamCenter.y += 1.05;
        } else {
          _storyBeamCenter.copy(refs.controls.target);
        }

        // Sync imported World terrain LOD, shader time, and 3D Stylized Grass System
        // (grass chunks initialize hidden until grassSystem.update() positions & culls them for the active camera)
        if (cur.sceneState.worldImported && refs.worldHandles) {
          const wh = refs.worldHandles;
          if (wh.timeUniform) {
            wh.timeUniform.value = effElapsedSec;
          }
          wh.chunkedTerrain?.updateLOD(camera.position, 'balanced');
          if (wh.grassSystem) {
            let grassSun = dirSunLight;
            if (!grassSun) {
              _storyGrassSunScratch.position.copy(_storySunDir);
              _storyGrassSunScratch.target.position.set(0, 0, 0);
              _storyGrassSunScratch.color.copy(_storySunColor);
              _storyGrassSunScratch.intensity = keyLightDef?.intensity ?? 1.8;
              grassSun = _storyGrassSunScratch;
            }
            wh.grassSystem.update(
              camera,
              grassSun,
              refs.hemiLight,
              refs.scene,
              effElapsedSec,
              wh.windUniform?.value ?? 1.0,
              heroCharEntry?.group.position ?? null
            );
          }
        }

        // Phase 2: Update 3D Volumetric Canopy Light Shafts & Sunlit Woodland Dust Motes
        if (refs.volumetricLightRig && !refs.isSoftwareGl) {
          refs.volumetricLightRig.update(
            cinema,
            camera,
            _storyBeamCenter,
            _storySunDir,
            effElapsedSec
          );
        }
        // Custom shaped volumetric light shafts (sun-linked OR drawn Target -> Source line)
        if (refs.customShaftRig && !refs.isSoftwareGl) {
          const selShaftId =
            cur.selectedIds[0] &&
            (cur.sceneState.lightShafts ?? []).some((s) => s.id === cur.selectedIds[0])
              ? cur.selectedIds[0]
              : null;
          refs.customShaftRig.update(
            cur.sceneState.lightShafts,
            refs.itemGroups,
            camera,
            _storySunDir,
            effElapsedSec,
            {
              showHandles:
                !cur.isPreviewMode &&
                !isOffline &&
                !cur.shaftDrawState &&
                cur.sceneState.showLightIcons !== false,
              selectedShaftId: selShaftId,
              activeHandleMode: cur.shaftHandleMode ?? 'whole',
            }
          );
          if (cur.isPreviewMode || !cur.shaftDrawState) {
            refs.customShaftRig.updateDrawPreview(null);
          }
        }

        // Phase 3: Dynamic Cinema Studio IBL Dome & Dappled Woodland Canopy Shadow Gobo
        if (refs.cinemaEnvRig && refs.rendererReady) {
          refs.cinemaEnvRig.applyToScene(refs.scene, refs.renderer, cinema, envTex);
          if (!allowIblLight && typeof refs.scene.environmentIntensity === 'number') {
            refs.scene.environmentIntensity = 0;
          }
        }
        if (refs.canopyGoboRig && !refs.isSoftwareGl) {
          refs.canopyGoboRig.update(
            cinema,
            dirSunLight ?? null,
            _storyBeamCenter,
            _storySunDir,
            effElapsedSec
          );
        }

        const activeCamDef =
          cur.sceneState.activeCameraId !== 'studio'
            ? cur.sceneState.cameras.find((c) => c.id === cur.sceneState.activeCameraId)
            : undefined;
        const cameraDofWanted = Boolean(activeCamDef?.dofEnabled);
        const cinemaDofWanted = Boolean(cinema.cinemaDofEnabled);
        const dofWanted = cameraDofWanted || cinemaDofWanted;
        const bloomWanted = Boolean(look.bloomEnabled && (look.bloomIntensity ?? 0.35) > 0.02);
        const vignetteWanted = Boolean(look.vignetteEnabled);
        const cinemaPostWanted = hasActiveCinemaPostEffects(cinema);
        const usePost =
          !refs.isSoftwareGl &&
          Boolean(refs.postPipeline) &&
          (dofWanted || raysOn || bloomWanted || vignetteWanted || cinemaPostWanted);

        // Phase 3: Subtle zero-drift handheld Steadicam breathing during Playback / Show Preview / Video Export
        const breathOn =
          Boolean(cinema.cameraBreathEnabled) &&
          (cinema.cameraBreathIntensity ?? 0.45) > 0.01 &&
          (isOffline ? allowOfflineBreath : cur.isPlaying || cur.isPreviewMode) &&
          !refs.controlsDragging &&
          !refs.gizmoDragging;
        if (breathOn) {
          _breathSavedPos.copy(camera.position);
          _breathSavedQuat.copy(camera.quaternion);
          const bt = effElapsedSec;
          const amp = THREE.MathUtils.clamp(cinema.cameraBreathIntensity ?? 0.45, 0.05, 1.5);
          const swayX = (Math.sin(bt * 0.83) * 0.62 + Math.sin(bt * 1.91 + 1.1) * 0.38) * 0.018 * amp;
          const swayY = (Math.cos(bt * 1.14) * 0.68 + Math.sin(bt * 2.37 + 0.5) * 0.32) * 0.015 * amp;
          const pitch = (Math.sin(bt * 0.72 + 0.4) * 0.65 + Math.cos(bt * 1.63) * 0.35) * 0.0032 * amp;
          const yaw = (Math.cos(bt * 0.61 + 1.3) * 0.65 + Math.sin(bt * 1.47) * 0.35) * 0.0036 * amp;
          const roll = Math.sin(bt * 0.54 + 2.1) * 0.0028 * amp;
          _breathRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
          _breathUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
          camera.position.addScaledVector(_breathRight, swayX).addScaledVector(_breathUp, swayY);
          _breathEuler.set(pitch, yaw, roll, 'YXZ');
          _breathQuat.setFromEuler(_breathEuler);
          camera.quaternion.multiply(_breathQuat);
          camera.updateMatrixWorld();
        }

        // Guarantee editor overlays are strictly hidden on offline cinema renders
        let restoreOfflineOverlays: (() => void) | null = null;
        if (isOffline) {
          const prevG = refs.gridHelper.visible;
          const prevO = refs.originMarker.visible;
          const prevS = refs.selectionBox.visible;
          const prevJ = refs.jointIndicator.visible;
          const prevP = refs.pinRig.root.visible;
          const prevC = refs.camerasContainer.visible;
          const prevSp = refs.springOverlay?.rootGroup.visible ?? false;
          const prevSh = refs.customShaftRig?.handlesGroup.visible ?? false;
          const prevShP = refs.customShaftRig?.previewGroup.visible ?? false;
          const gh = refs.transformControls?.getHelper?.();
          const prevGh = gh?.visible ?? false;
          const prevFx: Array<[THREE.Group, boolean]> = [];
          refs.lightGroups.forEach((lEntry) => {
            prevFx.push([lEntry.fixtureVisuals, lEntry.fixtureVisuals.visible]);
            lEntry.fixtureVisuals.visible = false;
          });
          refs.gridHelper.visible = false;
          refs.originMarker.visible = false;
          refs.selectionBox.visible = false;
          refs.jointIndicator.visible = false;
          refs.pinRig.root.visible = false;
          refs.camerasContainer.visible = false;
          if (refs.springOverlay) refs.springOverlay.rootGroup.visible = false;
          if (refs.customShaftRig) {
            refs.customShaftRig.handlesGroup.visible = false;
            refs.customShaftRig.previewGroup.visible = false;
          }
          if (gh) gh.visible = false;
          restoreOfflineOverlays = () => {
            refs.gridHelper.visible = prevG;
            refs.originMarker.visible = prevO;
            refs.selectionBox.visible = prevS;
            refs.jointIndicator.visible = prevJ;
            refs.pinRig.root.visible = prevP;
            refs.camerasContainer.visible = prevC;
            if (refs.springOverlay) refs.springOverlay.rootGroup.visible = prevSp;
            if (refs.customShaftRig) {
              refs.customShaftRig.handlesGroup.visible = prevSh;
              refs.customShaftRig.previewGroup.visible = prevShP;
            }
            if (gh) gh.visible = prevGh;
            for (const [fx, vis] of prevFx) fx.visible = vis;
          };
        }

        try {
          if (usePost && refs.postPipeline) {
            let focusDist = cameraDofWanted
              ? activeCamDef?.dofFocusDistance ?? 0
              : cinema.cinemaDofAutoFocus
              ? 0
              : cinema.cinemaDofFocusDistance;

            if (dofWanted && (!focusDist || focusDist <= 0.15)) {
              const focusEntry =
                (activeCamDef?.lookAtItemId ? refs.itemGroups.get(activeCamDef.lookAtItemId) : undefined) ??
                heroCharEntry;
              if (focusEntry) {
                const tgtHead = resolveCharacterBoneNode(focusEntry, 'head');
                if (tgtHead) {
                  tgtHead.getWorldPosition(_storyFocusPos);
                } else {
                  _storyFocusPos.copy(focusEntry.group.position);
                  if (focusEntry.kind === 'character') _storyFocusPos.y += 1.15;
                }
                focusDist = camera.position.distanceTo(_storyFocusPos);
              }
              if (!focusDist || focusDist <= 0.15) {
                focusDist = camera.position.distanceTo(refs.controls.target);
              }
            }

            _storyPostCfg.dofEnabled = dofWanted;
            _storyPostCfg.dofFocalLength = cameraDofWanted
              ? THREE.MathUtils.clamp(120 / Math.max(12, activeCamDef?.dofFocalLength ?? 28), 1.2, 12.0)
              : THREE.MathUtils.clamp(cinema.cinemaDofFocusRange ?? 3.4, 0.8, 12.0);
            _storyPostCfg.dofBokehScale = cameraDofWanted
              ? activeCamDef?.dofBokehScale ?? 3.0
              : THREE.MathUtils.clamp(cinema.cinemaDofAperture ?? 2.4, 0.4, 5.5);
            _storyPostCfg.godRaysEnabled = raysOn;
            _storyPostCfg.godRaysIntensity = raysStrength;
            _storyPostCfg.bloomEnabled = bloomWanted;
            _storyPostCfg.bloomIntensity = look.bloomIntensity ?? 0.35;
            _storyPostCfg.vignetteEnabled = vignetteWanted;
            _storyPostCfg.vignette = vignetteWanted
              ? THREE.MathUtils.clamp(look.vignetteIntensity ?? 0.24, 0, 0.9)
              : 0;
            _storyPostCfg.vignetteSoftness = THREE.MathUtils.clamp(
              look.vignetteSoftness ?? 0.58,
              0.12,
              1.0
            );

            // Phase 1 Cinema Pipeline settings
            _storyPostCfg.toneMapping = cinema.toneMapping;
            _storyPostCfg.ssgiEnabled = cinema.ssgiEnabled;
            _storyPostCfg.ssgiIntensity = cinema.ssgiIntensity;
            _storyPostCfg.ssgiRadius = cinema.ssgiRadius;
            _storyPostCfg.gtaoEnabled = cinema.gtaoEnabled;
            _storyPostCfg.gtaoIntensity = cinema.gtaoIntensity;
            _storyPostCfg.gtaoRadius = cinema.gtaoRadius;
            _storyPostCfg.contactShadowsEnabled = cinema.contactShadowsEnabled;
            _storyPostCfg.contactShadowIntensity = cinema.contactShadowIntensity;
            _storyPostCfg.ssrEnabled = cinema.ssrEnabled;
            _storyPostCfg.ssrIntensity = cinema.ssrIntensity;
            _storyPostCfg.traaEnabled = cinema.traaEnabled;
            _storyPostCfg.sharpenEnabled = cinema.sharpenEnabled;
            _storyPostCfg.sharpenStrength = cinema.sharpenStrength;
            _storyPostCfg.lutEnabled = cinema.lutEnabled;
            _storyPostCfg.lutIntensity = cinema.lutIntensity;
            _storyPostCfg.colorGradingEnabled = cinema.colorGradingEnabled;
            _storyPostCfg.colorGradingPreset = cinema.colorGradingPreset;
            _storyPostCfg.exposure = THREE.MathUtils.clamp(look.exposure, 0.5, 1.8);
            _storyPostCfg.contrast = THREE.MathUtils.clamp((look.contrast - 1.0) * 0.45, -0.4, 0.5);
            _storyPostCfg.saturation = cinema.saturation;
            _storyPostCfg.temperature = cinema.temperature;
            _storyPostCfg.highlightsWarmth = cinema.highlightsWarmth;
            _storyPostCfg.shadowsCoolness = cinema.shadowsCoolness;
            _storyPostCfg.lensFlareEnabled = cinema.lensFlareEnabled;
            _storyPostCfg.lensFlareIntensity = cinema.lensFlareIntensity;
            _storyPostCfg.chromaticAberrationEnabled = cinema.chromaticAberrationEnabled;
            _storyPostCfg.chromaticAberrationIntensity = cinema.chromaticAberrationIntensity;

            _storyVolFogColor.set(look.fogColor || look.skyColor || '#264430');
            _storyVolInscatter.copy(_storyVolFogColor).lerp(_storySunColor, 0.6);
            _storyVolFogCfg.enabled = raysOn && look.fogDensity > 0.05;
            _storyVolFogCfg.density = THREE.MathUtils.clamp(look.fogDensity * 2.2, 0.15, 1.8);

            // Phase 3 Cinema Optics: Film Halation/Pro-Mist, Atmospheric Depth Mist & 35mm Film Grain
            _storyDepthMistColor.set(cinema.depthMistColor || '#A8C7B8');
            _storyCinemaOptics.halationEnabled = Boolean(cinema.halationEnabled);
            _storyCinemaOptics.halationIntensity = cinema.halationIntensity ?? 0.45;
            _storyCinemaOptics.depthMistEnabled = Boolean(cinema.depthMistEnabled);
            _storyCinemaOptics.depthMistDensity = cinema.depthMistDensity ?? 0.35;
            _storyCinemaOptics.depthMistNearStart = cinema.depthMistNearStart ?? 3.2;
            _storyCinemaOptics.depthMistFalloff = cinema.depthMistFalloff ?? 1.0;
            _storyCinemaOptics.filmGrainEnabled = Boolean(cinema.filmGrainEnabled);
            _storyCinemaOptics.filmGrainIntensity = cinema.filmGrainIntensity ?? 0.06;

            refs.postPipeline.render({
              config: _storyPostCfg,
              volumetricFog: _storyVolFogCfg,
              cinemaOptics: _storyCinemaOptics,
              sunLight: dirSunLight,
              dofFocusOverride: dofWanted ? Math.max(1.0, focusDist) : undefined,
              sunPosition: _storySunDir,
              sunColor: _storySunColor,
              sunIntensity: keyLightDef?.intensity ?? 1.8,
              isDungeon: false,
              dt,
              elapsedTime: effElapsedSec,
            });
          } else {
            refs.renderer.render(scene, camera);
          }
        } finally {
          if (restoreOfflineOverlays) {
            restoreOfflineOverlays();
          }
          if (breathOn) {
            camera.position.copy(_breathSavedPos);
            camera.quaternion.copy(_breathSavedQuat);
            camera.updateMatrixWorld();
          }
        }
        if (!isOffline) {
          cpuWorkAccMs += performance.now() - now;
          emitTelemetryIfDue(cur, now);
          // Adaptive live grass view-distance governor (never affects resolution or offline renders)
          if (
            cur.sceneState.worldImported &&
            refs.worldHandles?.grassSystem &&
            !refs.isSoftwareGl &&
            !refs.postPipeline?.isPrecompiling()
          ) {
            govFrames++;
            const govSpan = now - govWindowStartMs;
            if (govSpan >= 650) {
              const liveFps = (govFrames * 1000) / govSpan;
              govFrames = 0;
              govWindowStartMs = now;
              if (liveFps < 40) {
                govLowStreak++;
                govHighStreak = 0;
                if (govLowStreak >= 3 && refs.liveGrassScale > 0.72) {
                  govLowStreak = 0;
                  refs.liveGrassScale = refs.liveGrassScale > 0.88 ? 0.84 : 0.72;
                  refs.worldHandles.grassSystem.setDynamicViewScale(refs.liveGrassScale);
                }
              } else if (liveFps >= 54 && refs.liveGrassScale < 1.0) {
                govHighStreak++;
                govLowStreak = 0;
                if (govHighStreak >= 6) {
                  govHighStreak = 0;
                  refs.liveGrassScale = refs.liveGrassScale < 0.78 ? 0.84 : 1.0;
                  refs.worldHandles.grassSystem.setDynamicViewScale(refs.liveGrassScale);
                }
              } else {
                govLowStreak = Math.max(0, govLowStreak - 1);
              }
            }
          }
          // Continuously report current Story camera pose so World Mode always matches it
          if (cur.onCameraPoseChange && now - lastCamPoseEmitMs >= 160) {
            lastCamPoseEmitMs = now;
            const refTerrainY =
              cur.sceneState.worldImported && cur.currentLevel
                ? sampleStoryWorldGroundY(
                    cur.currentLevel,
                    refs.controls.target.x,
                    refs.controls.target.z
                  )
                : 0;
            cur.onCameraPoseChange({
              position: [
                Number(camera.position.x.toFixed(2)),
                Number(camera.position.y.toFixed(2)),
                Number(camera.position.z.toFixed(2)),
              ],
              target: [
                Number(refs.controls.target.x.toFixed(2)),
                Number(refs.controls.target.y.toFixed(2)),
                Number(refs.controls.target.z.toFixed(2)),
              ],
              fov: Math.round(camera.fov),
              refTerrainY,
            });
          }
        }
      } catch (err) {
        if (isOffline) {
          throw err;
        }
        // keep live animation loop alive
      }
    };

    refs.executeOfflineFrame = (dtSec: number, allowBreath: boolean) => {
      executeFrame(performance.now(), dtSec, true, allowBreath);
    };

    const tick = () => {
      if (!active) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      try {
        if (!refs.offlineRenderBusy) {
          executeFrame(now, dt, false, true);
        }
      } finally {
        if (active) {
          if (isSoftwareGl) afterDraw(tick);
          else frameId = requestAnimationFrame(tick);
        }
      }
    };

    const switchToWebGLFallback = async (): Promise<boolean> => {
      if (!active) return false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      const prevTarget = refs.controls ? refs.controls.target.clone() : new THREE.Vector3(0, 0.85, 0);
      unbindDomControls();
      refs.postPipeline?.dispose();
      refs.postPipeline = null;
      envTex?.dispose();
      envTex = null;
      scene.environment = null;
      refs.rendererReady = false;
      try {
        refs.renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      refs.renderer = renderer;
      bindDomControls(renderer.domElement, prevTarget);
      try {
        await initMakerRenderer(renderer);
        if (!active) return false;
        refs.rendererReady = true;
        sanitizeObjectMorphTargets(scene, {
          maxLayers: getRendererMaxTextureArrayLayers(renderer),
          cloneSharedGeometries: true,
        });
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // ignore
        }
        refs.postPipeline = new PostProcessingPipeline(
          renderer,
          scene,
          camera,
          container.clientWidth || 800,
          container.clientHeight || 520,
          isSoftwareGl
        );
        return true;
      } catch {
        return false;
      }
    };

    void (async () => {
      let ok = false;
      try {
        await initMakerRenderer(renderer);
        if (!active) return;
        if (!isSoftwareGl && isWebGPUFallbackAdapter(renderer)) {
          ok = await switchToWebGLFallback();
        } else {
          ok = true;
        }
      } catch {
        ok = await switchToWebGLFallback();
      }
      if (!active || !ok) return;
      refs.rendererReady = true;
      sanitizeObjectMorphTargets(scene, {
        maxLayers: getRendererMaxTextureArrayLayers(renderer),
        cloneSharedGeometries: true,
      });
      if (!envTex) {
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // ignore
        }
      }
      if (!refs.postPipeline) {
        refs.postPipeline = new PostProcessingPipeline(
          renderer,
          scene,
          camera,
          container.clientWidth || 800,
          container.clientHeight || 520,
          isSoftwareGl
        );
      }
      tick();
    })();

    return () => {
      active = false;
      refs.executeOfflineFrame = null;
      const latestCur = stateRef.current;
      if (latestCur.onCameraPoseChange) {
        const refTerrainY =
          latestCur.sceneState.worldImported && latestCur.currentLevel
            ? sampleStoryWorldGroundY(
                latestCur.currentLevel,
                refs.controls.target.x,
                refs.controls.target.z
              )
            : 0;
        latestCur.onCameraPoseChange({
          position: [
            Number(refs.camera.position.x.toFixed(2)),
            Number(refs.camera.position.y.toFixed(2)),
            Number(refs.camera.position.z.toFixed(2)),
          ],
          target: [
            Number(refs.controls.target.x.toFixed(2)),
            Number(refs.controls.target.y.toFixed(2)),
            Number(refs.controls.target.z.toFixed(2)),
          ],
          fov: Math.round(refs.camera.fov),
          refTerrainY,
        });
      }
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      resizeObserver.disconnect();
      unbindDomControls();
      refs.postPipeline?.dispose();
      refs.postPipeline = null;
      refs.stageVolAtmo?.dispose();
      refs.stageVolAtmo = null;
      refs.stageWeather?.dispose();
      refs.stageWeather = null;
      refs.volumetricLightRig?.dispose();
      refs.volumetricLightRig = null;
      refs.customShaftRig?.dispose();
      refs.customShaftRig = null;
      refs.cinemaEnvRig?.dispose();
      refs.cinemaEnvRig = null;
      refs.canopyGoboRig?.dispose();
      refs.canopyGoboRig = null;
      refs.worldHandles?.chunkedTerrain?.dispose();
      refs.worldHandles?.grassSystem?.dispose();
      refs.worldHandles?.volumetricAtmosphere?.dispose();
      disposeObject3D(worldContainer);
      disposeObject3D(worldEntitiesContainer);
      refs.itemGroups.forEach((entry) => {
        entry.fxRuntimes?.forEach((rt) => rt.dispose());
        entry.fxRuntimes?.clear();
      });
      disposeObject3D(itemsContainer);
      disposeObject3D(lightsContainer);
      disposeObject3D(camerasContainer);
      springRuntimes.forEach((rt) => rt.restoreAllMeshes());
      springRuntimes.clear();
      springOverlay.dispose();
      disposeObject3D(pinRig.root);
      disposeObject3D(groundMesh);
      disposeObject3D(gridHelper);
      disposeObject3D(originMarker);
      envTex?.dispose();
      scene.environment = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    stageRef.current?.syncModKeys(false);
  }, [panMode, viewLocked, springBoneDrawMode]);

  // Sync active camera switcher
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    if (sceneState.activeCameraId === 'studio') {
      if (refs.activeCameraIdApplied !== 'studio') {
        refs.activeCameraIdApplied = 'studio';
        refs.userAdjustedCamOverride = null;
        if (refs.lastCameraPoseDirty) {
          refs.lastCameraPoseDirty = false;
          stateRef.current.onCameraPoseDirtyChange?.(false);
        }
        refs.camera.fov = 45;
        refs.camera.updateProjectionMatrix();
        refs.camGoalTarget = new THREE.Vector3(0, 0.85, 0);
        refs.camGoalPos = new THREE.Vector3(4.8, 3.2, 6.2);
        refs.camGoalDist = null;
      }
      return;
    }
    const targetCam = sceneState.cameras.find((c) => c.id === sceneState.activeCameraId);
    if (targetCam) {
      const switchedCam = refs.activeCameraIdApplied !== targetCam.id;
      refs.activeCameraIdApplied = targetCam.id;
      const camPoseSig = `${targetCam.id}:${targetCam.position.join(',')}:${targetCam.target.join(',')}:${targetCam.fov}`;
      if (switchedCam) {
        refs.userAdjustedCamOverride = null;
        refs.lastSelfWrittenCamPoseSig = null;
        if (refs.lastCameraPoseDirty) {
          refs.lastCameraPoseDirty = false;
          stateRef.current.onCameraPoseDirtyChange?.(false);
        }
      } else if (
        refs.lastSelfWrittenCamPoseSig &&
        refs.lastSelfWrittenCamPoseSig !== camPoseSig &&
        !refs.controlsDragging
      ) {
        refs.userAdjustedCamOverride = null;
        refs.lastSelfWrittenCamPoseSig = null;
        if (refs.lastCameraPoseDirty) {
          refs.lastCameraPoseDirty = false;
          stateRef.current.onCameraPoseDirtyChange?.(false);
        }
      }
      const hasCues = cameraHasTimelineCues(sceneState.cameraLookCues, targetCam.id);
      const evalCam = hasCues
        ? evaluateCameraCueStateAtTime(sceneState, stateRef.current.playhead)
        : null;
      const desiredPose =
        evalCam && evalCam.cameraId === targetCam.id
          ? { position: evalCam.position, target: evalCam.target, fov: evalCam.fov }
          : { position: targetCam.position, target: targetCam.target, fov: targetCam.fov };

      if (switchedCam || (!refs.userAdjustedCamOverride && !hasCues)) {
        if (Math.abs(refs.camera.fov - desiredPose.fov) > 0.05) {
          refs.camera.fov = desiredPose.fov;
          refs.camera.updateProjectionMatrix();
        }
      }
      const posDiff = Math.hypot(
        refs.camera.position.x - desiredPose.position[0],
        refs.camera.position.y - desiredPose.position[1],
        refs.camera.position.z - desiredPose.position[2]
      );
      const tgtDiff = targetCam.lookAtItemId
        ? 0
        : Math.hypot(
            refs.controls.target.x - desiredPose.target[0],
            refs.controls.target.y - desiredPose.target[1],
            refs.controls.target.z - desiredPose.target[2]
          );
      if (
        switchedCam ||
        (!hasCues &&
          !targetCam.followItemId &&
          !refs.controlsDragging &&
          !refs.userAdjustedCamOverride &&
          !refs.camGoalPos &&
          (posDiff > 0.05 || tgtDiff > 0.05))
      ) {
        refs.applyingTimelineCam = true;
        refs.camera.position.set(
          desiredPose.position[0],
          desiredPose.position[1],
          desiredPose.position[2]
        );
        if (!targetCam.lookAtItemId) {
          refs.controls.target.set(
            desiredPose.target[0],
            desiredPose.target[1],
            desiredPose.target[2]
          );
        }
        refs.camGoalPos = null;
        refs.camGoalTarget = null;
        refs.camGoalDist = null;
        refs.controls.update();
        refs.applyingTimelineCam = false;
      }
    }
  }, [sceneState.activeCameraId, sceneState.cameras]);

  // Sync Lights in Three.js scene
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    const desiredIds = new Set(sceneState.lights.map((l) => l.id));
    refs.lightGroups.forEach((entry, id) => {
      const def = sceneState.lights.find((l) => l.id === id);
      if (!desiredIds.has(id) || (def && def.kind !== entry.kind)) {
        if (refs.transformControls.object === entry.group) {
          refs.transformControls.detach();
        }
        if (entry.light instanceof THREE.DirectionalLight) {
          refs.lightsContainer.remove(entry.light.target);
        }
        refs.lightsContainer.remove(entry.group);
        disposeObject3D(entry.group);
        refs.lightGroups.delete(id);
      }
    });
    for (const lDef of sceneState.lights) {
      if (!refs.lightGroups.has(lDef.id)) {
        const built = buildLightFixtureMesh(lDef);
        built.group.userData.storyLightId = lDef.id;
        built.group.position.set(lDef.position[0], lDef.position[1], lDef.position[2]);
        refs.lightsContainer.add(built.group);
        if (built.light instanceof THREE.DirectionalLight) {
          refs.lightsContainer.add(built.light.target);
          built.light.target.position.set(lDef.target[0], lDef.target[1], lDef.target[2]);
          built.light.target.updateMatrixWorld();
          built.fixtureVisuals.lookAt(lDef.target[0], lDef.target[1], lDef.target[2]);
        }
        refs.lightGroups.set(lDef.id, { ...built, kind: lDef.kind });
      }
    }
  }, [sceneState.lights]);

  // Sync scene items (characters, props)
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    let cancelled = false;

    const desiredIds = new Set(sceneState.items.map((i) => i.id));
    refs.itemGroups.forEach((entry, id) => {
      if (!desiredIds.has(id)) {
        if (refs.transformControls.object === entry.group) {
          refs.transformControls.detach();
        }
        entry.fxRuntimes?.forEach((rt) => {
          entry.group.remove(rt.group);
          rt.dispose();
        });
        entry.fxRuntimes?.clear();
        refs.itemsContainer.remove(entry.group);
        disposeObject3D(entry.group);
        refs.itemGroups.delete(id);
      }
    });

    const syncItems = async () => {
      for (const item of sceneState.items) {
        if (item.kind === 'audio') continue;
        if (item.kind === 'fx') {
          let existingFx = refs.itemGroups.get(item.id);
          if (!existingFx || existingFx.kind !== 'fx') {
            if (existingFx) {
              existingFx.fxRuntimes?.forEach((rt) => rt.dispose());
              refs.itemsContainer.remove(existingFx.group);
              disposeObject3D(existingFx.group);
              refs.itemGroups.delete(item.id);
            }
            const fxRoot = new THREE.Group();
            fxRoot.userData.storyItemId = item.id;
            fxRoot.position.set(item.position[0], item.position[1], item.position[2]);
            fxRoot.rotation.set(
              THREE.MathUtils.degToRad(item.rotationDeg[0]),
              THREE.MathUtils.degToRad(item.rotationDeg[1]),
              THREE.MathUtils.degToRad(item.rotationDeg[2])
            );
            fxRoot.scale.set(item.scale[0], item.scale[1], item.scale[2]);
            refs.itemsContainer.add(fxRoot);
            existingFx = {
              group: fxRoot,
              kind: 'fx',
              fxRuntimes: new Map(),
              sig: 'fx',
              restBonePositions: new Map(),
              lastMatSig: '',
            };
            refs.itemGroups.set(item.id, existingFx);
          }

          const rtMap = existingFx.fxRuntimes ?? new Map<string, FxEmitterRuntime>();
          existingFx.fxRuntimes = rtMap;
          const layers = item.fxLayers ?? [];
          const desiredLayerIds = new Set(layers.map((l) => l.id));

          // Remove deleted layers cleanly
          rtMap.forEach((rt, lid) => {
            if (!desiredLayerIds.has(lid)) {
              existingFx!.group.remove(rt.group);
              rt.dispose();
              rtMap.delete(lid);
            }
          });

          // Create or update active layers in-place
          for (let li = 0; li < layers.length; li++) {
            const layer = layers[li];
            let rt = rtMap.get(layer.id);
            if (!rt) {
              try {
                rt = new FxEmitterRuntime(layer.config, `${item.id}_${layer.id}`, li === 0);
                rt.group.userData.storyItemId = item.id;
                existingFx.group.add(rt.group);
                rtMap.set(layer.id, rt);
              } catch {
                // Safeguard against particle creation issue
              }
            } else {
              try {
                rt.updateConfig(layer.config);
              } catch {
                // Safeguard against particle update issue
              }
            }
            if (rt) {
              if (layer.offset) {
                rt.group.position.set(layer.offset[0], layer.offset[1], layer.offset[2]);
              } else {
                rt.group.position.set(0, 0, 0);
              }
            }
          }
          continue;
        }
        let assetId: string | undefined;
        if (item.kind === 'character' && item.actorTarget) {
          if (item.actorTarget.kind === 'customAsset') {
            assetId = item.actorTarget.assetId;
          } else if (item.actorTarget.kind === 'builtInHero') {
            assetId = project?.heroCustomAssetId;
          } else if ('entityId' in item.actorTarget && item.actorTarget.entityId) {
            assetId = currentLevel?.entities.find(
              (e) => e.id === (item.actorTarget as { entityId?: string }).entityId
            )?.customAssetId;
          }
        } else {
          assetId = item.customAssetId;
        }
        const meta = assetId ? customAssets.find((a) => a.id === assetId) : undefined;
        const resolvedAnimations =
          item.kind === 'character' && item.actorTarget
            ? resolveStudioCustomAnimationsAndDefaults(
                item.actorTarget,
                project,
                currentLevel,
                customAssets
              )
            : null;
        const effectiveSculpt = meta?.sculptData ?? item.sculptData;
        const sig = `${item.kind}|${JSON.stringify(item.actorTarget ?? null)}|${item.customAssetId ?? ''}|${assetId ?? ''}|${item.entityKind ?? ''}|${meta?.createdAt ?? ''}|${meta?.updatedAt ?? ''}|${meta?.byteSize ?? ''}|${meta?.defaultScale ?? ''}|${meta?.groundOffset ?? ''}|${effectiveSculpt?.updatedAt ?? ''}|${effectiveSculpt?.layerVisible ?? true}|${effectiveSculpt?.layerStrength ?? 1}`;
        const rigSig = meta?.rigSettings
          ? JSON.stringify(meta.rigSettings)
          : project?.heroHandGesturePresets &&
            (item.actorTarget?.kind === 'builtInHero' ||
              item.actorTarget?.kind === 'standardHumanoid')
          ? JSON.stringify(project.heroHandGesturePresets)
          : '';
        const animSig = resolvedAnimations
          ? `${JSON.stringify(resolvedAnimations.defaultSlotPresets)}|${resolvedAnimations.customAnimations
              .map((a) => `${a.id}:${a.updatedAt ?? ''}:${a.keyframes.length}`)
              .join(',')}|${meta?.animSpeed ?? ''}`
          : '';
        const existing = refs.itemGroups.get(item.id);
        if (existing && existing.sig === sig) {
          if (existing.runtime && rigSig && existing.rigSig !== rigSig && meta?.rigSettings) {
            existing.runtime.instance.applyRigSettings(meta.rigSettings);
            existing.rigSig = rigSig;
            delete existing.group.userData._baseTeethSettings;
            delete existing.group.userData._lastTeethRef;
            delete existing.group.userData._lastTeethSig;
          }
          if (
            existing.runtime &&
            resolvedAnimations &&
            animSig &&
            existing.animSig !== animSig
          ) {
            existing.runtime.instance.setCustomAnimations(
              resolvedAnimations.customAnimations,
              resolvedAnimations.defaultSlotPresets
            );
            if (typeof meta?.animSpeed === 'number') {
              existing.runtime.instance.setAnimSpeed(meta.animSpeed);
            }
            existing.animSig = animSig;
          }
          continue;
        }

        if (existing) {
          existing.fxRuntimes?.forEach((rt) => rt.dispose());
          refs.itemsContainer.remove(existing.group);
          disposeObject3D(existing.group);
          refs.itemGroups.delete(item.id);
        }

        const root = new THREE.Group();
        root.userData.storyItemId = item.id;
        root.position.set(item.position[0], item.position[1], item.position[2]);
        root.rotation.set(
          THREE.MathUtils.degToRad(item.rotationDeg[0]),
          THREE.MathUtils.degToRad(item.rotationDeg[1]),
          THREE.MathUtils.degToRad(item.rotationDeg[2])
        );
        root.scale.set(item.scale[0], item.scale[1], item.scale[2]);

        let runtime: StudioActorRuntime | undefined;
        let standingHipsLocalY: number | undefined;
        if (item.kind === 'character' && item.actorTarget) {
          if (assetId) {
            const targetMeta = customAssets.find((a) => a.id === assetId);
            if (targetMeta && !getCachedAssetSync(targetMeta.id)) {
              await loadCustomAssetToCache(targetMeta.id, targetMeta.category).catch(() => null);
            }
          }
          if (cancelled) return;
          const built = instantiateStudioActor(
            {
              id: item.id,
              label: item.name,
              subtitle: item.subtitle ?? '',
              category: item.actorTarget.category,
              archetype: 'humanoid',
              target: item.actorTarget,
            },
            project,
            currentLevel,
            customAssets
          );
          if (built) {
            runtime = built;
            built.instance.setAction('idle', 0);
            built.instance.group.updateMatrixWorld(true);
            const restHips = built.instance.proceduralRig?.getRoleBoneNode('hips');
            if (restHips) {
              const hp = new THREE.Vector3();
              const gp = new THREE.Vector3();
              restHips.getWorldPosition(hp);
              built.instance.group.getWorldPosition(gp);
              standingHipsLocalY = Math.max(0.2, hp.y - gp.y);
            } else {
              standingHipsLocalY = (built.boundsSize?.y ?? 1.72) * 0.48;
            }
            built.instance.setAction(item.animSlot, 0);
            if (meta?.vertexPaintStrokes && meta.vertexPaintStrokes.length > 0) {
              applyVertexPaintStrokesToObject(built.instance.group, meta.vertexPaintStrokes);
            }
            upgradeStoryCharacterCinemaMaterials(built.instance.group);
            if (effectiveSculpt) {
              applySculptDataToObject(built.instance.group, effectiveSculpt);
            }
            root.add(built.instance.group);
          }
        } else if (item.kind === 'object') {
          let objMesh: THREE.Object3D | null = null;
          if (item.customAssetId) {
            const objMeta = customAssets.find((a) => a.id === item.customAssetId);
            if (objMeta && !getCachedAssetSync(objMeta.id)) {
              await loadCustomAssetToCache(objMeta.id, objMeta.category).catch(() => null);
            }
            if (cancelled) return;
            const inst = instantiateCustomModel(item.customAssetId, objMeta);
            if (inst) objMesh = inst.group;
          }
          if (!objMesh) {
            objMesh = buildEntityMesh(
              makeStoryPreviewLevelEntity(
                `story_${item.id}`,
                item.name,
                item.entityKind ?? 'treasure',
                item.styleTint
              )
            );
          }
          if (objMesh) {
            if (effectiveSculpt) {
              applySculptDataToObject(objMesh, effectiveSculpt);
            }
            root.add(objMesh);
          }
        }

        if (cancelled) return;
        // Ensure opaque character & prop meshes cast and receive real directional sun shadows
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const isTransparentOverlay = mats.some(
            (m) => m && m.transparent && (m.opacity ?? 1) < 0.75
          );
          if (!isTransparentOverlay) {
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        refs.itemsContainer.add(root);
        refs.itemGroups.set(item.id, {
          group: root,
          kind: item.kind,
          runtime,
          sig,
          rigSig,
          animSig,
          restBonePositions: new Map(),
          standingHipsLocalY,
          lastMatSig: '',
        });
      }
      if (refs.rendererReady) {
        sanitizeObjectMorphTargets(refs.scene, {
          maxLayers: getRendererMaxTextureArrayLayers(refs.renderer),
          cloneSharedGeometries: true,
        });
      }
    };

    void syncItems();
    return () => {
      cancelled = true;
    };
  }, [
    sceneState.items,
    project?.id,
    project?.heroCustomAssetId,
    project?.heroMotionSlots,
    project?.customMotionLibrary,
    project?.heroHandGesturePresets,
    currentLevel?.id,
    currentLevel?.entities,
    customAssets,
    syncNonce,
  ]);

  // Sync 3D Camera markers
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    const camIds = new Set(sceneState.cameras.map((c) => c.id));
    refs.cameraGroups.forEach((grp, id) => {
      if (!camIds.has(id)) {
        if (refs.transformControls.object === grp) {
          refs.transformControls.detach();
        }
        refs.camerasContainer.remove(grp);
        disposeObject3D(grp);
        refs.cameraGroups.delete(id);
      }
    });
    for (const cam of sceneState.cameras) {
      if (!refs.cameraGroups.has(cam.id)) {
        const mesh = buildStudioCameraMesh(cam.name);
        mesh.userData.storyCameraId = cam.id;
        mesh.position.set(cam.position[0], cam.position[1], cam.position[2]);
        mesh.visible = false;
        refs.camerasContainer.add(mesh);
        refs.cameraGroups.set(cam.id, mesh);
      }
    }
  }, [sceneState.cameras]);

  // Globe World Import Toggle
  useEffect(() => {
    const refs = stageRef.current;
    if (!refs) return;
    const abortController = new AbortController();

    refs.worldHandles?.chunkedTerrain?.dispose();
    refs.worldHandles?.grassSystem?.dispose();
    refs.worldHandles?.volumetricAtmosphere?.dispose();
    refs.worldHandles = null;
    disposeObject3D(refs.worldContainer);
    refs.worldContainer.clear();
    disposeObject3D(refs.worldEntitiesContainer);
    refs.worldEntitiesContainer.clear();

    if (!sceneState.worldImported || !currentLevel) {
      refs.camera.far = 450;
      refs.camera.updateProjectionMatrix();
      const skyDome = refs.scene.getObjectByName('maker-skydome');
      if (skyDome) skyDome.visible = false;
      const clouds = refs.scene.getObjectByName('maker-clouds');
      if (clouds) clouds.visible = false;
      refs.scene.background = new THREE.Color(sceneState.look.skyColor || '#0A1F13');
      return;
    }

    refs.camera.far = 4200;
    refs.camera.updateProjectionMatrix();
    ensureSkyDome(refs.scene);
    const atmoSunScratch = new THREE.DirectionalLight('#FFF5E0', 1.6);
    const atmoHemiScratch = new THREE.HemisphereLight('#B8E4FF', '#5F7844', 0.75);
    applyAtmosphere(refs.scene, atmoSunScratch, atmoHemiScratch, currentLevel, refs.renderer);
    const skyDome = refs.scene.getObjectByName('maker-skydome');
    if (skyDome) skyDome.visible = true;
    const clouds = refs.scene.getObjectByName('maker-clouds');
    if (clouds) {
      clouds.visible = currentLevel.cloudDensity !== 0 && currentLevel.cloudOpacity !== 0;
    }
    syncSkyDomeToCamera(refs.scene, refs.camera.position);

    const wm = project?.worldMap;
    const activeRegion = wm?.regions.find((r) => r.levelId === currentLevel.id);
    const worldMapContext: WorldMapRenderContext | undefined = wm
      ? {
          worldMap: wm,
          mode: 'land',
          activeRegionCode: activeRegion?.code,
          activeRegionOrigin: activeRegion?.origin,
        }
      : undefined;

    const handles = buildIslandMesh(currentLevel, customAssets, refs.isSoftwareGl, {
      deferFoliage: true,
      deferFoliageSignal: abortController.signal,
      terrainQuality: 'balanced',
      worldMapContext,
    });
    refs.worldHandles = handles;
    refs.worldContainer.add(handles.group);

    for (const ent of currentLevel.entities) {
      const [wx, wz] = levelBoardToWorld(currentLevel, ent.position);
      const wy = getEntitySpawnGroundY(currentLevel, ent, wx, wz);
      const mesh = buildEntityMesh(ent);
      mesh.position.set(wx, wy + (ent.elevationY ?? 0), wz);
      refs.worldEntitiesContainer.add(mesh);
    }

    // Keep the viewport orbit camera cleanly above the newly imported terraformed terrain
    // (Skip when restoring a saved Story-World bridge return camera pose.)
    if (!initialCameraPose) {
      const targetTerrainY = sampleStoryWorldGroundY(
        currentLevel,
        refs.controls.target.x,
        refs.controls.target.z
      );
      if (refs.controls.target.y < targetTerrainY + 0.5) {
        const liftY = targetTerrainY + 1.0 - refs.controls.target.y;
        refs.controls.target.y += liftY;
        refs.camera.position.y += liftY;
        refs.controls.update();
      }
    }

    if (refs.rendererReady) {
      sanitizeObjectMorphTargets(refs.scene, {
        maxLayers: getRendererMaxTextureArrayLayers(refs.renderer),
        cloneSharedGeometries: true,
      });
    }

    return () => {
      abortController.abort();
    };
  }, [
    sceneState.worldImported,
    currentLevel,
    currentLevel?.terrain?.revision,
    project?.worldMap,
    project?.worldMap?.revision,
    customAssets,
    syncNonce,
  ]);

  // Restore exact Story camera framing after returning from World Mode live set editing
  useEffect(() => {
    if (!initialCameraPose) return;
    const refs = stageRef.current;
    if (!refs) return;
    const adjusted = resolveReturnedStoryCameraPose(
      initialCameraPose,
      sceneState.worldImported ? currentLevel : null
    );
    refs.camera.position.set(
      adjusted.position[0],
      adjusted.position[1],
      adjusted.position[2]
    );
    refs.controls.target.set(
      adjusted.target[0],
      adjusted.target[1],
      adjusted.target[2]
    );
    refs.camera.fov = clampNum(adjusted.fov || 45, 18, 100);
    refs.camera.updateProjectionMatrix();
    refs.camGoalPos = null;
    refs.camGoalTarget = null;
    refs.camGoalDist = null;
    const prevDamp = refs.controls.enableDamping;
    refs.controls.enableDamping = false;
    refs.controls.update();
    refs.controls.enableDamping = prevDamp;
    onConsumeInitialCameraPose?.();
  }, [initialCameraPose, currentLevel, sceneState.worldImported, onConsumeInitialCameraPose]);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (
      draggingAssetRef.current ||
      e.dataTransfer.types.includes('application/x-story-asset')
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    let asset = draggingAssetRef.current;
    if (!asset) {
      const raw = e.dataTransfer.getData('application/x-story-asset');
      if (raw) {
        try {
          asset = JSON.parse(raw) as StoryAssetPreviewTarget;
        } catch {
          asset = null;
        }
      }
    }
    draggingAssetRef.current = null;
    if (!asset) return;
    e.preventDefault();

    const refs = stageRef.current;
    if (!refs) {
      onDropAssetAt(asset, [0, 0, 0]);
      return;
    }

    const rect = refs.renderer.domElement.getBoundingClientRect();
    _ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, refs.camera);

    const round2 = (n: number) => Math.round(n * 100) / 100;
    let dropPos: [number, number, number] | null = null;
    const dropTargets: THREE.Object3D[] = [];
    if (
      sceneState.worldImported &&
      (refs.worldHandles?.terrainMesh || refs.worldHandles?.group)
    ) {
      dropTargets.push(refs.worldHandles.terrainMesh ?? refs.worldHandles.group);
    }
    refs.itemGroups.forEach((entry) => {
      if (entry.group.visible && entry.kind === 'object') {
        dropTargets.push(entry.group);
      }
    });
    if (dropTargets.length > 0) {
      const surfaceHits = _raycaster.intersectObjects(dropTargets, true);
      if (surfaceHits.length > 0) {
        const pt = surfaceHits[0].point;
        dropPos = [round2(pt.x), round2(pt.y), round2(pt.z)];
      }
    }
    if (!dropPos) {
      const hit = _raycaster.ray.intersectPlane(_groundPlane, _groundHit);
      const x = hit ? THREE.MathUtils.clamp(round2(hit.x), -25, 25) : 0;
      const z = hit ? THREE.MathUtils.clamp(round2(hit.z), -25, 25) : 0;
      const y =
        sceneState.worldImported && currentLevel
          ? round2(sampleStoryWorldGroundY(currentLevel, x, z))
          : 0;
      dropPos = [x, y, z];
    }
    onDropAssetAt(asset, dropPos);
  };

  const formatHudTriCount = (n: number): string => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
    if (n >= 100_000) return `${(n / 1_000).toFixed(1)}k`;
    return n.toLocaleString();
  };

  const activeHudCameraLabel =
    sceneState.activeCameraId === 'studio'
      ? 'Studio Orbit'
      : sceneState.cameras.find((c) => c.id === sceneState.activeCameraId)?.name ?? 'Camera';
  const currentHudSec = playhead * sceneState.duration;
  const hudFps = sceneState.fps ?? 30;
  const resolvedFrameAspect = resolveStoryFrameAspect(sceneState.look);
  const frameRect = computeStoryFrameRect(
    viewportSize.w,
    viewportSize.h,
    resolvedFrameAspect.ratio
  );
  const frameMatteOpacity = isPreviewMode
    ? 1
    : clampNum(sceneState.look.framingMatteOpacity ?? 0.72, 0.25, 1);
  const cinemaSettings = resolveStoryCinemaSettings(sceneState.look);
  const primarySelectedId = selectedIds[0] ?? null;
  const hudSelectedShaft = primarySelectedId
    ? (sceneState.lightShafts ?? []).find((s) => s.id === primarySelectedId) ?? null
    : null;
  const hudSelectedLight =
    !hudSelectedShaft && primarySelectedId
      ? (sceneState.lights ?? []).find((l) => l.id === primarySelectedId) ?? null
      : null;

  return (
    <div
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      aria-label="Story 3D Viewfinder"
      className="relative flex-1 min-w-0 min-h-0 rounded-2xl border-[3px] border-[#365B43] bg-[#0A1F13] overflow-hidden select-none"
    >
      <div ref={mountRef} className="w-full h-full" />
      {cinemaSettings.filmGrainEnabled &&
        cinemaSettings.filmGrainIntensity > 0.005 &&
        viewportSize.w > 0 &&
        viewportSize.h > 0 && (
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${viewportSize.w} ${viewportSize.h}`}
            className="pointer-events-none absolute inset-0 w-full h-full z-[7] mix-blend-overlay"
          >
            <defs>
              <filter id="story-cinema-film-grain">
                <feTurbulence
                  type="fractalNoise"
                  baseFrequency="0.82"
                  numOctaves="2"
                  stitchTiles="stitch"
                />
                <feColorMatrix type="saturate" values="0" />
              </filter>
            </defs>
            <rect
              x={frameRect ? frameRect.left : 0}
              y={frameRect ? frameRect.top : 0}
              width={frameRect ? frameRect.width : viewportSize.w}
              height={frameRect ? frameRect.height : viewportSize.h}
              filter="url(#story-cinema-film-grain)"
              opacity={clampNum(cinemaSettings.filmGrainIntensity, 0.02, 0.24)}
            />
          </svg>
        )}
      {frameRect && viewportSize.w > 0 && viewportSize.h > 0 && (
        <svg
          aria-label={`Framing Guide ${resolvedFrameAspect.label}`}
          viewBox={`0 0 ${viewportSize.w} ${viewportSize.h}`}
          className="pointer-events-none absolute inset-0 w-full h-full z-[8]"
        >
          <path
            fill="#000000"
            fillOpacity={frameMatteOpacity}
            fillRule="evenodd"
            d={`M0,0 H${viewportSize.w} V${viewportSize.h} H0 Z M${frameRect.left},${frameRect.top} H${frameRect.left + frameRect.width} V${frameRect.top + frameRect.height} H${frameRect.left} Z`}
          />
          {!isPreviewMode && (
            <>
              <rect
                x={frameRect.left + 0.75}
                y={frameRect.top + 0.75}
                width={Math.max(0, frameRect.width - 1.5)}
                height={Math.max(0, frameRect.height - 1.5)}
                fill="none"
                stroke="#F3C454"
                strokeOpacity={0.85}
                strokeWidth={1.5}
              />
              {sceneState.look.framingRuleOfThirds && (
                <g stroke="#FFFFFF" strokeOpacity={0.34} strokeWidth={1} strokeDasharray="4 4">
                  <line
                    x1={frameRect.left + frameRect.width / 3}
                    y1={frameRect.top}
                    x2={frameRect.left + frameRect.width / 3}
                    y2={frameRect.top + frameRect.height}
                  />
                  <line
                    x1={frameRect.left + (frameRect.width * 2) / 3}
                    y1={frameRect.top}
                    x2={frameRect.left + (frameRect.width * 2) / 3}
                    y2={frameRect.top + frameRect.height}
                  />
                  <line
                    x1={frameRect.left}
                    y1={frameRect.top + frameRect.height / 3}
                    x2={frameRect.left + frameRect.width}
                    y2={frameRect.top + frameRect.height / 3}
                  />
                  <line
                    x1={frameRect.left}
                    y1={frameRect.top + (frameRect.height * 2) / 3}
                    x2={frameRect.left + frameRect.width}
                    y2={frameRect.top + (frameRect.height * 2) / 3}
                  />
                </g>
              )}
              <text
                x={frameRect.left + frameRect.width - 8}
                y={frameRect.top + frameRect.height - 8}
                textAnchor="end"
                fill="#F3C454"
                fillOpacity={0.92}
                stroke="#000000"
                strokeOpacity={0.85}
                strokeWidth={2.5}
                paintOrder="stroke"
                fontSize={11}
                fontWeight={800}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {resolvedFrameAspect.label}
              </text>
            </>
          )}
        </svg>
      )}
      {!isPreviewMode && viewportStats && (
        <div
          aria-label="Viewport Info"
          className="pointer-events-none absolute top-1.5 left-3 right-3 z-10 flex items-center justify-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] font-extrabold whitespace-nowrap tabular-nums [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_6px_rgba(0,0,0,0.55)]"
        >
          <span>
            <span className="text-[#B8CEBF] font-bold mr-1">Char:</span>
            <span className="text-[#F3C454] font-black max-w-[110px] inline-block align-bottom truncate">
              {selectedCharacterName || 'None'}
            </span>
          </span>
          <span className="text-white/35" aria-hidden="true">|</span>
          <span>
            <span className="text-[#B8CEBF] font-bold mr-1">Cam:</span>
            <span className="text-[#38BDF8] font-black max-w-[115px] inline-block align-bottom truncate">
              {activeHudCameraLabel}
            </span>
          </span>
          <span className="text-white/35" aria-hidden="true">|</span>
          <span>
            <span className="text-[#B8CEBF] font-bold mr-1">Tris:</span>
            <span className="text-white font-black">{formatHudTriCount(viewportStats.totalTriangles)}</span>
          </span>
          <span className="text-white/35" aria-hidden="true">|</span>
          <span>
            <span className="text-[#B8CEBF] font-bold mr-1">Sel:</span>
            <span className="text-[#34D399] font-black">{formatHudTriCount(viewportStats.selectedTriangles)}</span>
          </span>
          <span className="text-white/35" aria-hidden="true">|</span>
          <span>
            <span className="text-[#B8CEBF] font-bold mr-1">VRAM:</span>
            <span className="text-[#F3C454] font-black">{viewportStats.vramMb.toFixed(1)} MB</span>
          </span>
          <span className="text-white/35" aria-hidden="true">|</span>
          <span>
            <span className="text-[#B8CEBF] font-bold mr-1">CPU:</span>
            <span className="text-white font-black">{viewportStats.cpuPct}%</span>
          </span>
          <span className="text-white/35" aria-hidden="true">|</span>
          <span title={`Playhead Time: ${currentHudSec.toFixed(2)}s / ${sceneState.duration.toFixed(1)}s @ ${hudFps}fps`}>
            <span className="text-[#B8CEBF] font-bold mr-1">Time:</span>
            <span className="text-[#34D399] font-black">{currentHudSec.toFixed(2)}s</span>
          </span>
        </div>
      )}
      {springBoneDrawMode && !isPreviewMode && (
        <div className="pointer-events-auto absolute top-7 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#0D1A12]/95 border-2 border-[#F3C454] shadow-lg text-[#F3F5FA]">
          <span className="text-[11px] font-black tracking-wide text-[#F3C454] uppercase">
            Draw Spring Bone
          </span>
          <span className="text-[11px] font-semibold text-[#DCE8DC]">
            Drag Root → Tip ({springBoneDrawSegments} segments)
          </span>
          <button
            type="button"
            onClick={() => onCancelSpringBoneDrawMode?.()}
            className="px-2 py-0.5 rounded-md bg-[#1B2F22] border border-[#365B43] text-[10px] font-black text-[#DCE8DC] hover:border-[#F3C454] hover:text-[#F3C454] transition-colors"
          >
            Esc
          </button>
        </div>
      )}
      {shaftDrawState && !isPreviewMode && (
        <div className="pointer-events-auto absolute top-7 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#0D1A12]/92 backdrop-blur-md border border-[#F3C454] shadow-lg text-[#F3F5FA] whitespace-nowrap">
          <Crosshair size={13} className="text-[#F3C454] shrink-0" />
          <span className="text-[11px] font-bold text-[#F3F5FA]">
            {shaftDrawState.step === 'target'
              ? 'Step 1 · Click where the beam lands'
              : 'Step 2 · Click where the light comes from'}
          </span>
          <button
            type="button"
            onClick={() => onCancelShaftDraw?.()}
            className="px-2 py-0.5 rounded-md bg-[#1B2F22] border border-[#365B43] text-[10px] font-bold text-[#DCE8DC] hover:border-[#F3C454] hover:text-[#F3C454] transition-colors"
          >
            Cancel
          </button>
        </div>
      )}
      {!isPreviewMode && !springBoneDrawMode && !shaftDrawState && hudSelectedShaft && onUpdateLightShaft && (
        <div
          aria-label="Light Shaft Quick Controls"
          className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#0D1A12]/88 backdrop-blur-md border border-[#365B43] shadow-lg text-[#F3F5FA]"
        >
          <div className="flex items-center gap-1.5 min-w-0 pr-1 border-r border-[#365B43]/80">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/25"
              style={{ backgroundColor: hudSelectedShaft.color }}
            />
            <span className="text-[11px] font-bold truncate max-w-[110px] text-[#F3F5FA]">
              {hudSelectedShaft.name}
            </span>
          </div>

          {!hudSelectedShaft.locked && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#08120C] border border-[#2A4735] shrink-0">
              {(
                [
                  { id: 'whole', label: 'Whole' },
                  { id: 'target', label: 'Target' },
                  { id: 'source', label: 'Source' },
                ] as const
              ).map((opt) => {
                const active = shaftHandleMode === opt.id && transformTool !== 'rotate';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      onChangeShaftHandleMode?.(opt.id);
                      if (transformTool === 'select' || transformTool === 'rotate') {
                        onChangeTransformTool?.('move');
                      }
                    }}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#F3C454] text-[#121A14]'
                        : 'text-[#C6DACB] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {!hudSelectedShaft.locked && onChangeTransformTool && (
            <button
              type="button"
              onClick={() =>
                onChangeTransformTool(transformTool === 'rotate' ? 'move' : 'rotate')
              }
              title={transformTool === 'rotate' ? 'Switch back to Move arrows' : 'Tilt beam angle (E)'}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border transition-colors ${
                transformTool === 'rotate'
                  ? 'bg-[#F3C454] text-[#121A14] border-[#F3C454]'
                  : 'bg-[#15261B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
              }`}
            >
              {transformTool === 'rotate' ? <Move size={11} /> : <RotateCw size={11} />}
              <span>{transformTool === 'rotate' ? 'Move' : 'Tilt'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onUpdateLightShaft(hudSelectedShaft.id, {
                sourceMode: hudSelectedShaft.sourceMode === 'sun' ? 'customLine' : 'sun',
              })
            }
            title={
              hudSelectedShaft.sourceMode === 'sun'
                ? 'Switch to Custom Beam endpoints'
                : 'Lock direction to scene sun'
            }
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border transition-colors ${
              hudSelectedShaft.sourceMode === 'sun'
                ? 'bg-[#1C3626] text-[#F3C454] border-[#3E6D50] hover:border-[#F3C454]'
                : 'bg-[#15261B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
            }`}
          >
            {hudSelectedShaft.sourceMode === 'sun' ? <Sun size={11} /> : <Crosshair size={11} />}
            <span>{hudSelectedShaft.sourceMode === 'sun' ? 'Follow Sun' : 'Custom Beam'}</span>
          </button>

          {onToggleLightIcons && (
            <button
              type="button"
              onClick={onToggleLightIcons}
              title={
                sceneState.showLightIcons === false
                  ? 'Show source & target icons'
                  : 'Hide source & target icons (keeps beam lit)'
              }
              aria-label={
                sceneState.showLightIcons === false
                  ? 'Show light icons'
                  : 'Hide light icons'
              }
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border transition-colors ${
                sceneState.showLightIcons === false
                  ? 'bg-[#F3C454] text-[#121A14] border-[#F3C454]'
                  : 'bg-[#15261B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454] hover:text-[#F3C454]'
              }`}
            >
              {sceneState.showLightIcons === false ? (
                <>
                  <LightbulbOff size={11} />
                  <span>Icons Off</span>
                </>
              ) : (
                <>
                  <Lightbulb size={11} />
                  <span>Hide Icon</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onUpdateLightShaft(hudSelectedShaft.id, { enabled: !hudSelectedShaft.enabled })
            }
            title={hudSelectedShaft.enabled ? 'Turn shaft light off' : 'Turn shaft light on'}
            aria-label={hudSelectedShaft.enabled ? 'Turn shaft light off' : 'Turn shaft light on'}
            className="p-1.5 rounded-lg bg-[#15261B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] hover:text-[#F3C454] transition-colors shrink-0"
          >
            {hudSelectedShaft.enabled ? <Eye size={12} /> : <EyeOff size={12} className="opacity-55" />}
          </button>
        </div>
      )}
      {!isPreviewMode && !springBoneDrawMode && !shaftDrawState && hudSelectedLight && (
        <div
          aria-label="Light Quick Controls"
          className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-24px)] flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#0D1A12]/88 backdrop-blur-md border border-[#365B43] shadow-lg text-[#F3F5FA]"
        >
          <div className="flex items-center gap-1.5 min-w-0 pr-1 border-r border-[#365B43]/80">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/25"
              style={{ backgroundColor: hudSelectedLight.color }}
            />
            <span className="text-[11px] font-bold truncate max-w-[115px] text-[#F3F5FA]">
              {hudSelectedLight.name}
            </span>
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#08120C] border border-[#2A4735] shrink-0">
            {(
              [
                { id: 'directional', label: 'Directional' },
                { id: 'point', label: 'Point' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateLight(hudSelectedLight.id, { kind: opt.id })}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  hudSelectedLight.kind === opt.id
                    ? 'bg-[#F3C454] text-[#121A14]'
                    : 'text-[#C6DACB] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {onToggleSoloLight && (
            <button
              type="button"
              onClick={() => onToggleSoloLight(hudSelectedLight.id)}
              title={
                sceneState.look.soloLightId === hudSelectedLight.id
                  ? 'Exit solo lighting'
                  : 'Solo this light'
              }
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                sceneState.look.soloLightId === hudSelectedLight.id
                  ? 'bg-[#F3C454] text-[#121A14] border-[#F3C454]'
                  : 'bg-[#15261B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
              }`}
            >
              {sceneState.look.soloLightId === hudSelectedLight.id ? 'Solo On' : 'Solo'}
            </button>
          )}

          {onToggleLightIcons && (
            <button
              type="button"
              onClick={onToggleLightIcons}
              title={
                sceneState.showLightIcons === false
                  ? 'Show source light icon'
                  : 'Hide source light icon (keeps light on)'
              }
              aria-label={
                sceneState.showLightIcons === false
                  ? 'Show light icons'
                  : 'Hide light icons'
              }
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 border transition-colors ${
                sceneState.showLightIcons === false
                  ? 'bg-[#F3C454] text-[#121A14] border-[#F3C454]'
                  : 'bg-[#15261B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454] hover:text-[#F3C454]'
              }`}
            >
              {sceneState.showLightIcons === false ? (
                <>
                  <LightbulbOff size={11} />
                  <span>Icons Off</span>
                </>
              ) : (
                <>
                  <Lightbulb size={11} />
                  <span>Hide Icon</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onUpdateLight(hudSelectedLight.id, { visible: !hudSelectedLight.visible })
            }
            title={hudSelectedLight.visible ? 'Turn light off' : 'Turn light on'}
            aria-label={hudSelectedLight.visible ? 'Turn light off' : 'Turn light on'}
            className="p-1.5 rounded-lg bg-[#15261B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] hover:text-[#F3C454] transition-colors shrink-0"
          >
            {hudSelectedLight.visible ? <Eye size={12} /> : <EyeOff size={12} className="opacity-55" />}
          </button>
        </div>
      )}
      {!isPreviewMode &&
        liveFaceCamOpen &&
        liveFaceCharId &&
        liveFacePlayheadRef &&
        liveFaceCaptureRef &&
        onSetLiveFaceIsPlaying &&
        onCommitLiveFaceFrames &&
        onCloseLiveFaceCam && (
          <StoryLiveFaceCamOverlay
            characterId={liveFaceCharId}
            characterName={liveFaceCharName}
            playheadRef={liveFacePlayheadRef}
            sceneDuration={sceneState.duration}
            isPlaying={isPlaying}
            liveFaceCaptureRef={liveFaceCaptureRef}
            onSetIsPlaying={onSetLiveFaceIsPlaying}
            onCommitRecordedFrames={onCommitLiveFaceFrames}
            tuning={liveFaceTuning}
            calibration={liveFaceCalibration}
            recenterRequestNonce={liveFaceRecenterNonce}
            onZeroNeutralFace={onZeroLiveFaceNeutral}
            onToggleLowLightBoost={onToggleLiveFaceLowLight}
            onClose={onCloseLiveFaceCam}
          />
        )}
      {!isPreviewMode && !liveFaceCamOpen && liveFaceReviewTake && (
        <div
          aria-label="Review Live Face Take"
          className={`pointer-events-auto absolute ${
            hudSelectedShaft || hudSelectedLight ? 'bottom-16' : 'bottom-3'
          } left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0A1710]/92 backdrop-blur-md border border-[#387551] shadow-[0_10px_28px_rgba(0,0,0,0.48)] text-[#F3F5FA]`}
        >
          <span className="w-2 h-2 rounded-full bg-[#22C55E] shadow-[0_0_8px_#22C55E] shrink-0" />
          <span className="text-[11px] font-bold text-[#E7F4EB] whitespace-nowrap">
            {liveFaceReviewTake.charName} ·{' '}
            <span className="text-[#86EFAC]">
              {liveFaceReviewTake.hasVoice ? 'Face + Voice saved' : 'Face take saved'}
            </span>
          </span>

          {onPlayLiveFaceReviewTake && (
            <button
              type="button"
              onClick={onPlayLiveFaceReviewTake}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-black inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 ${
                isPlaying
                  ? 'bg-[#EF4444] hover:bg-[#DC2626] text-white border-[#FCA5A5]'
                  : 'bg-[#22C55E] hover:bg-[#16A34A] text-[#052010] border-[#86EFAC]'
              }`}
            >
              {isPlaying ? (
                <>
                  <Square size={10} fill="currentColor" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play size={10} fill="currentColor" />
                  <span>Play Take</span>
                </>
              )}
            </button>
          )}

          {onRetakeLiveFaceTake && (
            <button
              type="button"
              onClick={onRetakeLiveFaceTake}
              title="Reopen Live Face Cam at the start of this take"
              className="h-7 px-2.5 rounded-lg bg-[#14291D] hover:bg-[#1C3828] border border-[#365B43] hover:border-[#F3C454] text-[#F3C454] text-[11px] font-bold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw size={11} />
              <span>Retake</span>
            </button>
          )}

          {onDismissLiveFaceReviewTake && (
            <button
              type="button"
              onClick={onDismissLiveFaceReviewTake}
              title="Dismiss"
              aria-label="Dismiss review take bar"
              className="p-1 rounded-md text-[#8FB39C] hover:text-white hover:bg-[#1A3525] transition-colors shrink-0"
            >
              <X size={12} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
