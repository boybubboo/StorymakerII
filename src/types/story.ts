import type {
  ColorGradingPresetId,
  CustomClipSlot,
  EntityKind,
  FxEmitterConfig,
  MotionActorTarget,
} from './maker';
import type { ProceduralTeethStyle } from './motion';
import type { DialogueWord, FaceParams, MouthShape } from '../three/animation/voiceDirector';
import type { SculptAssetData } from './sculpt';
import type { StoryFxCategoryId } from '../data/storyFxCatalog';

export type StoryVoiceSourceKind = 'record' | 'upload' | 'tts';

export interface StoryVoiceTake {
  id: string;
  name: string;
  source: StoryVoiceSourceKind;
  audioClipId?: string;
  durationSec: number;
  transcript: string;
  createdAt: string;
  ttsVoice?: string;
  ttsStyle?: string;
}

export interface StorySpeechTrackClip {
  id: string;
  characterId: string;
  name: string;
  source: StoryVoiceSourceKind;
  /** Audio clip stored in Audio Vault (present when audio is inserted) */
  audioClipId?: string;
  /** Normalized start position on the Story timeline (0..0.98) */
  startTimeNorm: number;
  /** Playback duration in seconds */
  durationSec: number;
  /** Full dialogue text */
  dialogueText: string;
  /** Word + phoneme/viseme breakdown aligned under the audio */
  words: DialogueWord[];
  /** Volume 0..1 */
  volume?: number;
  /** Mute audio while keeping visemes active */
  muted?: boolean;
}

export type StoryPbrChannelId =
  | 'map'
  | 'normalMap'
  | 'bumpMap'
  | 'roughnessMap'
  | 'metalnessMap'
  | 'alphaMap'
  | 'aoMap'
  | 'emissiveMap';

export interface StoryPbrChannelGrade {
  brightness?: number; // -1..1
  contrast?: number; // -1..1
  hueDeg?: number; // -180..180
  saturation?: number; // -1..1
}

export interface StoryPbrChannelPreview {
  id: StoryPbrChannelId;
  label: string;
  hasTexture: boolean;
  thumbnailUrl?: string;
  solidHex?: string;
  valueLabel?: string;
}

export interface StoryPbrMaterialSlot {
  key: string;
  label: string;
  channels: StoryPbrChannelPreview[];
}

export interface StoryFaceHeadPose {
  tiltLRDeg?: number;
  tiltFBDeg?: number;
  turnLRDeg?: number;
  shiftFB?: number;
  shiftLR?: number;
}

export interface StoryFaceTeethConfig {
  upperTeethStyle?: ProceduralTeethStyle;
  lowerTeethStyle?: ProceduralTeethStyle;
  upperTeethGap?: number;
  lowerTeethGap?: number;
  buckTeethSize?: number;
  buckTeethTopWidth?: number;
  buckTeethBottomWidth?: number;
  buckTeethFlatness?: number;
  fangSharpness?: number;
  fangSize?: number;
  lowerBuckTeethSize?: number;
  lowerBuckTeethTopWidth?: number;
  lowerBuckTeethBottomWidth?: number;
  lowerBuckTeethFlatness?: number;
  lowerFangSharpness?: number;
  lowerFangSize?: number;
}

export type StoryTransformTool = 'select' | 'move' | 'rotate' | 'scale';

export type StoryViewAngle = 'F' | 'B' | 'T' | 'L' | 'R' | 'H';

export type StoryLeftTab = 'scene' | 'assets' | 'animate' | 'layers' | 'look' | 'storyboard';

export type StoryFps = 24 | 30 | 60;

export interface StoryViewportStats {
  totalTriangles: number;
  selectedTriangles: number;
  vramMb: number;
  cpuPct: number;
}

export type StoryCurveInterpolation = 'linear' | 'smooth' | 'snappy' | 'stepped';

export interface StoryKeyframeChannelCurve {
  interp?: StoryCurveInterpolation;
  /** Normalized delta [dt <= 0, dv] for incoming Bezier tangent handle */
  inHandle?: [number, number];
  /** Normalized delta [dt >= 0, dv] for outgoing Bezier tangent handle */
  outHandle?: [number, number];
}

export type StoryAnimLayerBlendMode = 'override' | 'additive';

export type StoryAnimLayerMask =
  | 'fullBody'
  | 'upperBody'
  | 'headFace'
  | 'armsOnly'
  | 'legsOnly';

export interface StoryAnimationLayer {
  id: string;
  name: string;
  isBase?: boolean;
  visible: boolean;
  solo?: boolean;
  weight: number; // 0..1
  blendMode: StoryAnimLayerBlendMode;
  mask: StoryAnimLayerMask;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  keyframes: StorySceneKeyframe[];
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
  expressionId?: string;
  visemeId?: string;
  faceParams?: Partial<FaceParams>;
  faceHeadPose?: StoryFaceHeadPose;
}

export type StoryAttachJoint =
  | 'root'
  | 'head'
  | 'neck'
  | 'torso'
  | 'back'
  | 'hips'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftHand'
  | 'rightHand'
  | 'leftArm'
  | 'rightArm'
  | 'leftLeg'
  | 'rightLeg'
  | 'leftFoot'
  | 'rightFoot';

export interface StoryAttachmentKeyframe {
  id: string;
  /** Normalized 0..1 of scene duration */
  time: number;
  /** Character item ID to attach to, or null to detach into world space */
  parentItemId: string | null;
  attachJoint?: StoryAttachJoint;
  /** Bone-local placement offset when attached */
  localPosition?: [number, number, number];
  /** Bone-local rotation in degrees when attached */
  localRotationDeg?: [number, number, number];
  /** Scale at this keyframe */
  scale?: [number, number, number];
}

export type StoryPuppetPartId =
  | 'head'
  | 'neck'
  | 'chest'
  | 'torso'
  | 'hips'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftArm'
  | 'rightArm'
  | 'leftLowerArm'
  | 'rightLowerArm'
  | 'leftHand'
  | 'rightHand'
  | 'leftLeg'
  | 'rightLeg'
  | 'leftLowerLeg'
  | 'rightLowerLeg'
  | 'leftFoot'
  | 'rightFoot';

export type StoryHandGesturePresetId = 'open' | 'relaxed' | 'grip' | 'fist' | 'thumbsUp' | 'point';

export interface StoryHandPose {
  preset?: StoryHandGesturePresetId;
  /** Wrist bend forward (+ = palmward flexion) or backward (- = dorsal extension) in degrees (-90..90) */
  wristBendDeg?: number;
  /** Wrist axial rotation / twist in degrees (-120..120) */
  wristRotateDeg?: number;
  fingerBend: number; // -0.5 (extended/open)..1 (curled/closed)
  thumbBend: number;  // -0.5 (extended/open)..1 (curled/closed)
  indexBend: number;  // -0.5 (extended/open)..1 (curled/closed)
  middleBend: number; // -0.5 (extended/open)..1 (curled/closed)
  ringBend: number;   // -0.5 (extended/open)..1 (curled/closed)
  pinkyBend: number;  // -0.5 (extended/open)..1 (curled/closed)
  splay?: number;     // -0.5..0.5
}

export interface StoryPuppetJointPose {
  rxDeg: number;
  ryDeg: number;
  rzDeg: number;
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

export type StoryMotionStretchMode = 'speed' | 'loop' | 'size';

export type StoryWalkGaitPresetId =
  | 'casual'
  | 'optimistic'
  | 'happy'
  | 'sad'
  | 'babySteps'
  | 'slow'
  | 'strut'
  | 'sneaky';

export interface StoryWalkGaitSettings {
  styleId?: StoryWalkGaitPresetId;
  /** Stride length multiplier (0.35..1.65; automatically synced with ground travel so feet don't float) */
  stepLength: number;
  /** Vertical hop/bob amplitude (0..2.0) */
  bob: number;
  /** Side-to-side hip & shoulder sway (0..2.0) */
  sway: number;
  /** Spine lean posture (-1 proud/upright chest out .. +1 slumped/hunched forward) */
  posture: number;
  /** Clavicle & chest roll (-1 slumped forward .. +1 shoulders pulled back optimistically) */
  shouldersBack: number;
  /** Arm swing multiplier (0..1.85) */
  armSwing: number;
  /** Knee bend & foot lift (0.4..1.7) */
  kneeLift: number;
  /** Foot track spread offset in degrees (-16 narrower .. +16 wider) */
  feetSpreadDeg: number;
  /** Head mood pitch (-1 chin down/sad .. +1 chin up/optimistic) */
  headTilt: number;
}

export type StoryJointGroupId =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightArm'
  | 'rightHand'
  | 'leftLeg'
  | 'rightLeg';

export interface StoryMotionClipControls {
  /** Per-joint blend weights (0 = locked out, 1 = full clip influence). Omitted keys follow the clip mask. */
  jointWeights?: Partial<Record<StoryJointGroupId, number>>;
  /** Lock hip horizontal travel (X/Z) so lunging clips stay planted in place. */
  lockRootXZ?: boolean;
  /** Lock hip vertical bob/height (Y) to rest height. */
  lockRootY?: boolean;
  /** 0..1 multiplier on hip bone rotation (0 = steady pelvis, 1 = full clip twist/sway). */
  hipRotationWeight?: number;
  /** 0..2 intensity multiplier on pose deviations from rest pose (1.0 = normal, 1.5 = exaggerated). */
  intensity?: number;
  /** Additive forward/back torso lean offset in degrees (-30..35). */
  torsoLeanOffsetDeg?: number;
  /** Additive shoulder/arm spread offset in degrees (-25..35). */
  shoulderSpreadOffsetDeg?: number;
  /** Allow Story Head Look-At to override the clip's neck/head (default true). */
  allowHeadLookAt?: boolean;
  /** Allow Story speech visemes/expressions/blinks to layer over the clip's face (default true). */
  allowFaceOverrides?: boolean;
  /** Allow manual/keyframed hand grip poses to override the clip's fingers (default true). */
  allowHandGripOverrides?: boolean;
  /** Per-clip hand grip & individual finger overrides (extended -0.5 .. curled 1.0). */
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
}

export interface StoryMotionChainStep {
  id: string;
  presetId: string;
  label: string;
  slot: CustomClipSlot;
  speed: number;
  blendIn: number;
  blendOut: number;
  mirror: boolean;
  loop: boolean;
  /** Normalized timeline start (0..1) and span (0.04..1) */
  startTime?: number;
  durationNorm?: number;
  /** Full uncropped duration of one motion cycle in seconds at 1.0x speed */
  sourceDurationSec?: number;
  /** Start trim offset in seconds into the underlying clip (used by Size mode & Split) */
  trimStartSec?: number;
  /** Freezes final frame pose across the clip span */
  holdPose?: boolean;
  /** Which body region this motion clip drives ('fullBody' default, or 'upperBody'/'armsOnly'/'headFace'/'legsOnly' to layer over another clip) */
  bodyMask?: StoryAnimLayerMask;
  /** Automatically advance character forward in sync with stride length & pace on walk/run clips (default true for walk/run) */
  autoTravel?: boolean;
  /** Expressive walk/run gait customization (bob, sway, posture, shoulders back, step length, mood tilt) */
  walkGait?: StoryWalkGaitSettings;
  /** Fine-grained per-joint isolation, root-motion/hip locks, exaggeration, offsets, and live override controls */
  mixControl?: StoryMotionClipControls;
  /** Per-clip puppet joint pose overrides (e.g. hands on lap, tilted head, torso recline) */
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  /** Per-clip hand grip and finger curls */
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
}

export interface StoryLivingLifeSettings {
  enabled: boolean;
  autoBlink: boolean;
  eyeSaccades: boolean;
  breathing: boolean;
  dialogueHeadMotion: boolean;
  lookAtTargetId?: string | null;
  /** When true, head, neck, and upper torso twist naturally toward lookAtTargetId; when false, eyes only. */
  headFollow?: boolean;
  /** 0..1 amount of upper-torso shoulder twist when looking sideways or behind the shoulder. */
  headFollowTorso?: number;
}

export function createDefaultLivingLife(): StoryLivingLifeSettings {
  return {
    enabled: true,
    autoBlink: true,
    eyeSaccades: true,
    breathing: true,
    dialogueHeadMotion: true,
    lookAtTargetId: null,
    headFollow: true,
    headFollowTorso: 0.75,
  };
}

export type StoryMaterialFinish =
  | 'default'
  | 'matteClay'
  | 'brushedMetal'
  | 'warmWood'
  | 'stone';

export interface StoryCameraItem {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  locked?: boolean;
  visible?: boolean;
  dofEnabled?: boolean;
  dofFocusDistance?: number;
  dofFocalLength?: number;
  dofBokehScale?: number;
  lookAtItemId?: string | null;
  /** Optional subject follow-tracking: keeps camera locked at character-relative [right, up, forward] */
  followItemId?: string | null;
  followOffset?: [number, number, number];
  /** Target anchor height mode when framing a character ('head' for close-ups, 'chest' for medium, 'body' for wide) */
  lookAtBone?: 'head' | 'chest' | 'body';
  lookAtOffsetY?: number;
}

export interface StoryLightItem {
  id: string;
  name: string;
  kind: 'directional' | 'point';
  color: string;
  intensity: number;
  softness: number; // 0..1
  castShadow: boolean;
  position: [number, number, number];
  target: [number, number, number];
  visible: boolean;
  locked?: boolean;
  /** Optional scene character/item ID this light follows & orbits */
  assignedItemId?: string | null;
  /** When true (and assignedItemId is set), isolate light strictly to that character with zero spill or shadows on others */
  isolateToTarget?: boolean;
  /** Orbit azimuth angle around the assigned character (degrees, 0 = front, 90/270 = sides, 180 = behind) */
  orbitAzimuthDeg?: number;
  /** Orbit elevation angle around the assigned character (degrees, -25..85) */
  orbitElevationDeg?: number;
  /** Distance from the assigned character center (meters) */
  orbitDistance?: number;
  /** Falloff range for point lights (meters) */
  falloffDistance?: number;
}

export type StoryRenderStyle = 'pbr' | 'matte' | 'stylized';

export type StoryAspectPresetId =
  | 'free'
  | '16:9'
  | '4:3'
  | 'instagram'
  | '2.39:1'
  | 'custom';

export type StoryInstagramAspectVariant = '4:5' | '1:1' | '9:16';

export type StoryCinemaPresetId =
  | 'standard'
  | 'woodlandMiniature'
  | 'pixarWarmRim'
  | 'storybookEvening'
  | 'studioCrisp';

export type StoryShadowQuality = 'low' | 'medium' | 'high' | 'ultra';

export type StoryCinemaIblPresetId =
  | 'studioNeutral'
  | 'woodlandGlade'
  | 'pixarSoftbox'
  | 'goldenDusk'
  | 'moonlitGlade';

export interface StoryCinemaRenderSettings {
  presetId: StoryCinemaPresetId;
  // Lighting, Global Illumination & Shadows
  ssgiEnabled: boolean;
  ssgiIntensity: number; // 0.1..1.8
  ssgiRadius: number; // 2..12
  gtaoEnabled: boolean;
  gtaoIntensity: number; // 0.1..1.6
  gtaoRadius: number; // 0.25..2.0
  contactShadowsEnabled: boolean;
  contactShadowIntensity: number; // 0.1..1.0
  ssrEnabled: boolean;
  ssrIntensity: number; // 0.1..1.2
  shadowQuality: StoryShadowQuality;
  rimLightIntensity: number; // 0..2.2
  rimLightColor: string;
  // Lens, Color & Quality
  traaEnabled: boolean;
  sharpenEnabled: boolean;
  sharpenStrength: number; // 0..0.8
  toneMapping: 'agx' | 'aces';
  lutEnabled: boolean;
  lutIntensity: number; // 0..1
  colorGradingEnabled: boolean;
  colorGradingPreset: ColorGradingPresetId;
  saturation: number; // -0.6..0.6
  temperature: number; // -0.6..0.6
  highlightsWarmth: number; // -0.5..0.5
  shadowsCoolness: number; // -0.5..0.5
  lensFlareEnabled: boolean;
  lensFlareIntensity: number; // 0.05..1.0
  chromaticAberrationEnabled: boolean;
  chromaticAberrationIntensity: number; // 0.05..0.5
  filmGrainEnabled: boolean;
  filmGrainIntensity: number; // 0.02..0.22
  // Phase 2: Tactile Character Shaders (Subsurface Scattering, Velvet Fuzz, Wet Cornea Eyes)
  skinSssEnabled: boolean;
  skinSssStrength: number; // 0..1.5
  skinSssTint: string;
  skinSssWrap: number; // 0.1..0.9
  velvetSheenEnabled: boolean;
  velvetSheenStrength: number; // 0..1.4
  wetEyesEnabled: boolean;
  // Phase 2: 3D Volumetric Sunbeams & Sunlit Forest Dust Motes
  volumetricBeamsEnabled: boolean;
  volumetricBeamIntensity: number; // 0.05..1.5
  volumetricBeamColor: string;
  dustMotesEnabled: boolean;
  dustMotesDensity: number; // 0.1..1.5
  // Phase 2: Physical Cinema Bokeh Depth of Field
  cinemaDofEnabled: boolean;
  cinemaDofAutoFocus: boolean;
  cinemaDofFocusDistance: number; // 0.8..30m
  cinemaDofAperture: number; // 0.4..5.5 (bokeh scale)
  cinemaDofFocusRange: number; // 0.8..12m (sharp depth band; smaller = shallower)
  // Phase 3: Studio IBL Environment Dome & Dappled Woodland Canopy Gobo
  iblPreset: StoryCinemaIblPresetId;
  iblIntensity: number; // 0.2..2.2
  iblRotationDeg: number; // 0..360
  canopyGoboEnabled: boolean;
  canopyGoboDensity: number; // 0.2..0.85
  canopyGoboScale: number; // 0.5..2.0
  canopyGoboSway: number; // 0..1.5
  // Phase 3: Tactile Miniature Micro-Surface & Ground Contact Bounce
  tactileGrainEnabled: boolean;
  tactileGrainStrength: number; // 0.05..1.5
  groundBounceEnabled: boolean;
  groundBounceStrength: number; // 0.05..1.5
  groundBounceColor: string;
  // Phase 3: Filmic Halation, Atmospheric Depth Mist & Organic Camera Breath
  halationEnabled: boolean;
  halationIntensity: number; // 0.05..1.2
  depthMistEnabled: boolean;
  depthMistDensity: number; // 0.05..1.2
  depthMistColor: string;
  depthMistNearStart?: number; // 0..18m foreground clear zone
  depthMistFalloff?: number; // 0.25..2.0 backdrop transition curve
  cameraBreathEnabled: boolean;
  cameraBreathIntensity: number; // 0.1..1.5
}

export type StorySkyMoodId =
  | 'studio'
  | 'clear'
  | 'golden'
  | 'dusk'
  | 'night'
  | 'mist'
  | 'storm';

export type StoryWeatherKind = 'none' | 'rain' | 'storm' | 'snow' | 'fireflies';

export interface StoryLookSettings {
  presetId: string;
  backdropId: string;
  sunAngleDeg: number;
  sunElevationDeg?: number;
  shadowSpread?: number;
  exposure: number;
  ambientFill: number;
  fogDensity: number;
  fogColor: string;
  skyColor: string;
  skyDomeEnabled?: boolean;
  skyMoodId?: StorySkyMoodId;
  skyZenithColor?: string;
  skyMidColor?: string;
  skyHorizonBand?: number;
  skyHorizonContrast?: number;
  skyVignette?: number;
  cloudDensity?: number;
  cloudOpacity?: number;
  cloudSoftness?: number;
  cloudSeparation?: number;
  cloudEdgeDetail?: number;
  cloudTopColor?: string;
  cloudTopLight?: number;
  cloudShadowColor?: string;
  cloudShadowDepth?: number;
  cloudSpeed?: number;
  cloudScale?: number;
  cloudHeight?: number;
  stormClouds?: boolean;
  stormIntensity?: number;
  weatherKind?: StoryWeatherKind;
  weatherIntensity?: number;
  weatherWind?: number;
  weatherWindAngleDeg?: number;
  renderStyle: StoryRenderStyle;
  contrast: number;
  godRaysEnabled?: boolean;
  godRaysIntensity?: number;
  bloomEnabled?: boolean;
  bloomIntensity?: number;
  vignetteEnabled?: boolean;
  vignetteIntensity?: number;
  vignetteSoftness?: number;
  aspectPreset?: StoryAspectPresetId;
  instagramVariant?: StoryInstagramAspectVariant;
  customAspectWidth?: number;
  customAspectHeight?: number;
  framingRuleOfThirds?: boolean;
  framingMatteOpacity?: number;
  /** When set, solos only this light source ('ambient' | 'ibl' | 'rim' | StoryLightItem.id) and mutes all others */
  soloLightId?: string | null;
  cinema?: StoryCinemaRenderSettings;
}

export interface StorySceneKeyframe {
  id: string;
  time: number; // normalized 0..1 of scene duration
  kind?: 'transform' | 'pose' | 'face';
  holdPose?: boolean;
  curvePreset?: StoryCurveInterpolation;
  channelCurves?: Record<string, StoryKeyframeChannelCurve>;
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
  expressionId?: string;
  visemeId?: string;
  faceParams?: Partial<FaceParams>;
  mouthShape?: Partial<MouthShape>;
  faceHeadPose?: StoryFaceHeadPose;
}

export type StoryCameraEase = 'smooth' | 'linear' | 'hold';

export interface StoryCameraLookCue {
  id: string;
  time: number; // 0..1 normalized
  kind: 'camera' | 'look';
  label: string;
  cameraId?: string;
  lookPresetId?: string;
  /** Optional captured lens pose for keyframed camera movement on the same camera */
  position?: [number, number, number];
  target?: [number, number, number];
  fov?: number;
  /** Transition easing to the next cue of the same camera (default: 'smooth') */
  ease?: StoryCameraEase;
}

export interface StoryBeatMarker {
  id: string;
  time: number; // 0..1 normalized
  name: string;
  cameraId?: string | null;
  color?: string;
}

export interface StorySecondaryMotionSettings {
  enabled: boolean;
  bounciness: number; // 0..1
  damping: number; // 0.05..1
  drag: number; // 0..1
}

export interface StoryPropPhysicsSettings {
  mode: 'static' | 'dynamic';
  gravityScale: number; // 0..3 (0 = Zero-G Float)
  bounciness: number; // 0..0.95
  friction: number; // 0..1
  /** Optional initial throw/launch speed in m/s when baking or detaching with throw */
  throwSpeed?: number; // 0..14
  /** Vertical launch pitch angle in degrees (-45..80) */
  throwAngleDeg?: number;
  /** Horizontal direction offset in degrees (-180..180) relative to forward */
  throwYawDeg?: number;
  /** Tumble/spin speed in deg/s */
  spinRate?: number;
}

export interface StoryCollisionTriggerRule {
  id: string;
  sourceItemId: string;
  targetItemId: string;
  actionKind: 'motion' | 'expression' | 'sound';
  motionSlot?: CustomClipSlot;
  expressionId?: string;
  audioClipId?: string;
}

export interface StoryFxLayer {
  id: string;
  name: string;
  enabled: boolean;
  config: FxEmitterConfig;
  offset?: [number, number, number];
}

export interface StoryFxTiming {
  /** 'always' emits throughout the scene; 'window' emits only when playhead is inside [startNorm, endNorm] */
  mode: 'always' | 'window';
  startNorm: number; // 0..1
  endNorm: number; // 0..1
}

export type StorySceneItemKind = 'character' | 'object' | 'audio' | 'fx';

export interface StorySceneItem {
  id: string;
  kind: StorySceneItemKind;
  name: string;
  subtitle?: string;
  /** For characters instantiated via universalMotionAdapter */
  actorTarget?: MotionActorTarget;
  /** For custom GLB / custom asset models */
  customAssetId?: string;
  /** For built-in procedural world/object entities */
  entityKind?: EntityKind;
  styleTint?: string;
  /** Surface material overrides */
  roughness?: number;
  textureStyle?: StoryMaterialFinish;
  /** Object opacity 0..1 (1 = fully opaque) */
  opacity?: number;
  pbrChannelGrades?: Partial<Record<StoryPbrChannelId, StoryPbrChannelGrade>>;
  pbrMaterialGrades?: Record<string, Partial<Record<StoryPbrChannelId, StoryPbrChannelGrade>>>;
  /** Parenting / Attach To (default / fallback when no timeline attachmentKeys exist) */
  parentItemId?: string | null;
  attachJoint?: StoryAttachJoint;
  /** Timeline-keyframed Attach & Detach events (e.g., pick up, carry, throw) */
  attachmentKeys?: StoryAttachmentKeyframe[];
  /** For audio clips from the Sound library */
  audioClipId?: string;
  clipTrimStart?: number; // 0..0.9
  clipTrimEnd?: number; // 0.1..1
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  visible: boolean;
  locked?: boolean;
  animSlot: CustomClipSlot;
  animSpeed: number;
  animMirror?: boolean;
  /** Motion chaining queue */
  motionChain?: StoryMotionChainStep[];
  motionChainLoop?: boolean;
  /** Facial expression, speech & viseme state */
  expressionId?: string;
  visemeId?: string;
  /** Persistent resting/default facial adjustments (e.g. default upper/lower eyelid height) preserved across Neutral & expressions */
  defaultFaceParams?: Partial<FaceParams>;
  faceParams?: Partial<FaceParams>;
  faceHeadPose?: StoryFaceHeadPose;
  faceTeethConfig?: StoryFaceTeethConfig;
  dialogueText?: string;
  speechAudioClipId?: string;
  dialogueStartNorm?: number;
  dialogueDurationNorm?: number;
  /** Saved recorded, uploaded, and TTS voice takes & transcriptions for this character */
  voiceTakes?: StoryVoiceTake[];
  /** Multi-clip speech & phoneme/viseme tracks placed on the Audio & Speech timeline row */
  speechClips?: StorySpeechTrackClip[];
  /** Per-character custom phoneme/viseme default shapes saved for this character's pronunciation */
  characterVisemeDefaults?: Record<string, Partial<MouthShape>>;
  /** Natural eye saccades, auto-blinking, subtle breathing, look-at target, and speech emphasis */
  livingLife?: StoryLivingLifeSettings;
  /** Puppet manipulation state */
  puppetMode?: 'FK' | 'IK';
  puppetSymmetry?: boolean;
  puppetClamp?: boolean;
  keepFeetPlanted?: boolean;
  autoBalance?: boolean;
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
  /** Non-destructive stacked animation layers */
  animationLayers?: StoryAnimationLayer[];
  activeLayerId?: string;
  /** Lightweight Cascadeur-style physics & triggers */
  secondaryMotion?: StorySecondaryMotionSettings;
  springBoneChains?: StorySpringBoneChain[];
  /** Last World Maker terrain Y observed at this item's X/Z so terrain sculpting tracks uphill and downhill cleanly on Sync */
  lastWorldTerrainY?: number;
  propPhysics?: StoryPropPhysicsSettings;
  collisionRules?: StoryCollisionTriggerRule[];
  clipStart: number; // normalized 0..1
  clipDuration: number; // normalized 0.05..1
  loop: boolean;
  volume: number; // 0..1 for audio items
  /** Optional non-destructive sculpt layer synced from Sculpt Studio */
  sculptData?: SculptAssetData;
  /** Particle FX catalog & multi-layer emitter state (when kind === 'fx') */
  fxCatalogId?: string;
  fxCategory?: StoryFxCategoryId;
  fxAccentHex?: string;
  fxLayers?: StoryFxLayer[];
  fxTiming?: StoryFxTiming;
  /** Show subtle 3D emitter locator beacon in viewport when unlocked/editing */
  fxShowBeacon?: boolean;
  keyframes: StorySceneKeyframe[];
}

export type StorySpringFalloffCurve = 'linear' | 'easeIn' | 'tipWhip';

export type StorySpringPresetId = 'bouncyEars' | 'flowingTail' | 'softHair' | 'heavyCape';

export interface StorySpringJointOverride {
  /** Optional per-joint restorative stiffness override (0..1); inherits chain stiffness × falloff when omitted */
  stiffness?: number;
  /** Optional per-joint velocity damping override (0..1); inherits chain damping × falloff when omitted */
  damping?: number;
  /** Optional per-joint gravity pull override (-1..1); inherits chain gravity when omitted */
  gravity?: number;
  /** Optional per-joint wind/drag sway override (0..1); inherits chain windDrag when omitted */
  windDrag?: number;
  /** Optional per-joint radial vertex influence radius override (0.04..1.2m); inherits chain influenceRadius when omitted */
  influenceRadius?: number;
}

export interface StorySpringBoneChain {
  id: string;
  name: string;
  visible: boolean;
  /** Number of bone segments (2..12); jointsLocal has segments + 1 points */
  segments: number;
  /** Joint rest positions in character-root local space (root index 0 .. tip index N) */
  jointsLocal: [number, number, number][];
  /** Optional snapshot of originally drawn joints for full rest-pose recovery */
  initialJointsLocal?: [number, number, number][];
  /** Optional procedural rig bone role nearest the root joint for riding animations */
  anchorBoneRole?: string | null;
  /** Optional exact Three.js Bone / Object3D name anchored to the root joint */
  anchorBoneName?: string | null;
  /** Optional 16-element matrix4 of the anchor bone in character-root local space at bind time */
  anchorRestLocalMat?: number[] | null;
  /** Radial volume distance (meters) around each bone segment that deforms mesh vertices */
  influenceRadius: number;
  /** 0..1 restorative spring stiffness toward rest pose */
  stiffness: number;
  /** 0..1 velocity damping / friction */
  damping: number;
  /** -1..1 downward gravity pull */
  gravity: number;
  /** 0..1 subtle wind / directional drag sway */
  windDrag: number;
  /** Root-to-tip stiffness falloff profile */
  falloffCurve: StorySpringFalloffCurve;
  presetId?: StorySpringPresetId;
  /** Optional per-joint physics & influence radius overrides keyed by joint index (0 = root .. N = tip) */
  jointOverrides?: Record<number, StorySpringJointOverride>;
}

export type StoryPinAnchorPart = 'butt' | 'hips' | 'feet';

export type StoryPinLocomotionStyle =
  | 'natural'
  | 'optimistic'
  | 'happy'
  | 'sad'
  | 'babySteps'
  | 'slow'
  | 'strut'
  | 'sneaky'
  | 'crouchSneak'
  | 'run'
  | 'sprint';

export type StoryPinEndAction = 'sit' | 'stand';

export type StoryShotKeyCategory = 'camera' | 'movement' | 'body';
export type StoryShotCameraMode = 'static' | 'manual' | 'autoFollow';

export interface StoryShotActionCapsule {
  id: string;
  motionPresetId: string;
  /** Optional specific imported CustomMotionPreset.id (e.g. Mixamo Happy Walk) */
  customMotionPresetId?: string;
  durationSec: number;
  speed: number;
  walkDirection?: 'forward' | 'backward';
  walkStyle?: string;
  walkGait?: Partial<StoryWalkGaitSettings>;
  stepOverLeft?: number;
  stepOverRight?: number;
  autoSyncWalkPace?: boolean;
  /** Enables the A -> B draggable yellow Pin Path & Green/Red pins for this walk capsule */
  usePinPath?: boolean;
  sitBlendStart?: number;
  sitBlendEnd?: number;
  headTurnLRDeg?: number;
  headTiltLRDeg?: number;
  expressionId?: string;
}

export interface StoryStoryboardShotKey {
  id: string;
  /** Normalized 0..1 position inside this shot */
  t: number;
  /** Color-coded track category: camera (cyan), movement (green), body (amber) */
  category?: StoryShotKeyCategory;
  /** 0 = standing, 1 = seated */
  sitBlend?: number;
  headTurnLRDeg?: number;
  headTiltLRDeg?: number;
  stepOverLeft?: number;
  stepOverRight?: number;
  position?: [number, number, number];
  rotationDeg?: [number, number, number];
  cameraPos?: [number, number, number];
  cameraTarget?: [number, number, number];
}

export interface StoryStoryboardShot {
  id: string;
  title: string;
  beatSummary: string;
  durationSec: number;
  characterId: string | null;
  characterName: string;
  targetPropId?: string | null;
  targetPropName?: string | null;
  propSide?: 'onTop' | 'front' | 'behind' | 'left' | 'right';
  propOffset?: [number, number, number];
  motionPresetId: string;
  /** Optional specific imported CustomMotionPreset.id from the Extra/Mixamo library (e.g. 'Happy Walk') */
  customMotionPresetId?: string;
  /** Optional Core Performance Motion Chart slot ID (e.g. 'walk_casual', 'fall_asleep_seated') */
  coreMotionSlotId?: string;
  /** Optional upper-body / additive beat layered cleanly over the base motion */
  overlayMotionSlotId?: string;
  /** Optional specific imported CustomMotionPreset.id layered over the base motion */
  overlayCustomPresetId?: string;
  /** Optional compartmentalized sequence of actions inside this single shot */
  actions?: StoryShotActionCapsule[];
  walkStyle?: string;
  walkDirection?: 'forward' | 'backward';
  walkGait?: Partial<StoryWalkGaitSettings>;
  stepOverLeft?: number;
  stepOverRight?: number;
  autoSyncWalkPace?: boolean;
  /** Optional smooth Stand (0) <-> Sit (1) blend across this shot */
  sitBlendStart?: number;
  sitBlendEnd?: number;
  /** Color-coded micro-keyframes captured via the per-shot scrubber */
  shotKeys?: StoryStoryboardShotKey[];
  motionSpeed: number;
  expressionId: string;
  headTiltLRDeg?: number;
  headTiltFBDeg?: number;
  headTurnLRDeg?: number;
  dialogueText?: string;
  /** Explicit single camera assigned to this shot */
  cameraId?: string | null;
  cameraMode?: StoryShotCameraMode;
  cameraFraming:
    | 'establishing'
    | 'wide'
    | 'medium'
    | 'mcu'
    | 'closeup'
    | 'extremeCloseup'
    | 'lowAngle';
  cameraSide: 'front' | 'threeQuarter' | 'side' | 'behind';
  cameraMove?: 'static' | 'follow' | 'pushIn' | 'pullOut';
  cameraFollow: boolean;
  /** Marks framing/angle/move explicitly requested in script so continuity preserves it */
  explicitCameraCut?: boolean;
  /** Optional prop-less travel blocking intent */
  travelMode?: 'none' | 'towardCamera' | 'awayFromCamera' | 'forward';
  distanceSteps?: number;
  distanceMeters?: number;
  startInDistance?: boolean;
  /** Rotate head or body toward lookAtTargetName for this shot */
  turnToLook?: boolean;
  lookAtTargetName?: string | null;
  thumbnailUrl?: string;
}

export interface StoryStoryboardDraft {
  scriptText: string;
  shots: StoryStoryboardShot[];
  generatedBy?: 'ai' | 'local';
  lastNote?: string;
}

export interface StoryPinPathPlan {
  id: string;
  charId: string;
  enabled: boolean;
  showInViewport: boolean;
  anchorPart: StoryPinAnchorPart;
  /** Local offset in character root space when standing (relative to hips/butt or root) */
  greenLocalOffset: [number, number, number];
  /** Green cross rotation offset relative to character local forward (+Z) */
  greenYawOffsetDeg: number;
  /** World-space target coordinate for the Red Cross Marker (e.g. top middle of fallen log) */
  redTargetPos: [number, number, number];
  /** World-space facing direction of Red Cross 'F' arm in degrees (0 = +Z, 90 = +X) */
  redTargetYawDeg: number;
  /** Optional scene object/prop ID under the Red Target Marker */
  redTargetItemId?: string | null;
  /** Surface normal at the Red Target Marker */
  redSurfaceNormal?: [number, number, number];
  locomotionStyle: StoryPinLocomotionStyle;
  endAction: StoryPinEndAction;
  /** Intermediate adjustable ground waypoints [x, z] along the walk path */
  waypoints: [number, number][];
  /** Optional scene obstacle prop IDs that the path should climb/step OVER */
  stepOverItemIds?: string[];
  /** Normalized start time (0..0.9) on the scene timeline */
  startTimeNorm: number;
  /** Distance in front of the Red Marker's F direction where the character stops to turn & back onto the seat */
  approachDistance: number;
  /** Whether to walk to approach spot in front of target, pivot to match F, and back up as sitting */
  backupBeforeSit: boolean;
  /** Speed multiplier (0.4..2.0) */
  speedMultiplier: number;
  /** Fine vertical contact offset (meters) when seated/landed */
  seatHeightFineTune: number;
}

export interface StorySceneState {
  cameras: StoryCameraItem[];
  lights: StoryLightItem[];
  activeCameraId: string; // 'studio' for the default orbit camera or a StoryCameraItem.id
  items: StorySceneItem[];
  worldImported: boolean;
  showGrid: boolean;
  showCameraIcons?: boolean;
  showLightIcons?: boolean;
  duration: number; // seconds
  fps?: StoryFps;
  loop: boolean;
  autoKey?: boolean;
  timelineZoom?: number;
  smoothPathStrength?: number;
  timelineVisibleTracks?: StoryTimelineVisibleTracks;
  cameraLookCues?: StoryCameraLookCue[];
  beats?: StoryBeatMarker[];
  look: StoryLookSettings;
  visemeStrength?: number;
  customVisemeOverrides?: Record<string, Partial<MouthShape>>;
  customExpressionOverrides?: Record<string, Partial<FaceParams>>;
  pinPathPlans?: Record<string, StoryPinPathPlan>;
  storyboardDraft?: StoryStoryboardDraft;
  /** Custom shaped volumetric light shafts attached to characters or drawn in 3D */
  lightShafts?: StoryLightShaft[];
}

export interface StoryLightShaft {
  id: string;
  name: string;
  enabled: boolean;
  /** Prevent accidental 3D gizmo movement in viewport */
  locked?: boolean;
  /** Character or item ID this shaft anchors to in 'sun' mode (and tracks when moving) */
  anchorItemId?: string | null;
  /** Optional world-space offset from anchored character so user can move the shaft around while staying linked */
  anchorOffset?: [number, number, number];
  /** 'sun' follows active key sun direction; 'customLine' spans targetPos -> sourcePos */
  sourceMode: 'sun' | 'customLine';
  /** Landing/bottom point of the shaft in world space (used in 'customLine' mode) */
  targetPos: [number, number, number];
  /** Origin/top point of the shaft in world space (used in 'customLine' mode) */
  sourcePos: [number, number, number];
  color: string;
  intensity: number; // 0.05..2.0
  /** Top/source tube or cone radius (meters) */
  sourceRadius: number; // 0.06..4.5
  /** Bottom/target tube or cone radius (meters) */
  targetRadius: number; // 0.15..8.0
  /** Shaft length in 'sun' mode (meters) */
  length: number; // 2..28
  /** Longitudinal brightness falloff (0.25 = even tube, 2.5 = dramatic top-to-bottom falloff) */
  falloff: number; // 0.25..2.8
  /** Edge Fresnel softness (0.6 = crisp theatrical beam, 4.0 = dreamy haze) */
  edgeSoftness: number; // 0.6..4.0
  /** Canopy/blinds streak contrast inside the shaft (0..1) */
  dappleAmount: number;
  /** Streak frequency across the shaft circumference (1..12) */
  dappleScale: number;
  /** Organic turbulence, shifting wisps & cluster jitter (0..1) */
  randomness: number;
  /** Number of overlapping rays in the shaft cluster (1..7) */
  shaftCount: number;
  dustEnabled: boolean;
  dustDensity: number; // 0.05..2.0
  /** Particle size multiplier (0.12 = ultra-fine realistic specks, 1.8 = soft thick bokeh) */
  dustSize: number;
  /** Random flight speed multiplier (0 = still, 2.5 = brisk breeze) */
  dustSpeed: number;
  /** Random meandering/curl drift amplitude (0..2.0) */
  dustRandomness: number;
  /** Keep dust motes strictly sparkling inside the shaped shaft volume */
  dustConfineToShaft: boolean;
}

export function createDefaultStoryLightShaft(
  overrides: Partial<StoryLightShaft> & { id: string }
): StoryLightShaft {
  return {
    name: 'Light Shaft',
    enabled: true,
    locked: false,
    anchorItemId: null,
    anchorOffset: [0, 0, 0],
    sourceMode: 'sun',
    targetPos: [0, 0.2, 0],
    sourcePos: [3.2, 7.5, 2.8],
    color: '#FFE6A8',
    intensity: 0.95,
    sourceRadius: 0.45,
    targetRadius: 1.85,
    length: 12,
    falloff: 1.0,
    edgeSoftness: 1.85,
    dappleAmount: 0.55,
    dappleScale: 4.5,
    randomness: 0.45,
    shaftCount: 1,
    dustEnabled: true,
    dustDensity: 0.85,
    dustSize: 0.38,
    dustSpeed: 0.55,
    dustRandomness: 0.7,
    dustConfineToShaft: true,
    ...overrides,
  };
}

export type StoryTimelineTrackCategory = 'camLook' | 'audio' | 'character' | 'emotions' | 'prop';

export interface StoryTimelineVisibleTracks {
  camLook?: boolean;
  audio?: boolean;
  character?: boolean;
  emotions?: boolean;
  prop?: boolean;
}

export interface StorySavedSetPreset {
  id: string;
  name: string;
  createdAt: string;
  thumbnailDataUrl?: string;
  cameras: StoryCameraItem[];
  lights: StoryLightItem[];
  activeCameraId: string;
  items: StorySceneItem[];
  look: StoryLookSettings;
  worldImported: boolean;
  duration: number;
  visemeStrength?: number;
  customVisemeOverrides?: Record<string, Partial<MouthShape>>;
  customExpressionOverrides?: Record<string, Partial<FaceParams>>;
}

export function createDefaultStoryLights(): StoryLightItem[] {
  return [
    {
      id: 'light_key_sun',
      name: 'Key Sun Light',
      kind: 'directional',
      color: '#FFF5E0',
      intensity: 1.75,
      softness: 0.45,
      castShadow: true,
      position: [6, 10, 7],
      target: [0, 0.8, 0],
      visible: true,
      locked: false,
    },
    {
      id: 'light_rim_gold',
      name: 'Rim Accent Light',
      kind: 'point',
      color: '#F3C454',
      intensity: 0.9,
      softness: 0.6,
      castShadow: false,
      position: [-4.5, 3.6, -4.5],
      target: [0, 0.8, 0],
      visible: true,
      locked: false,
    },
  ];
}

export function createDefaultStoryCinemaRender(): StoryCinemaRenderSettings {
  return {
    presetId: 'standard',
    ssgiEnabled: false,
    ssgiIntensity: 0.65,
    ssgiRadius: 4.5,
    gtaoEnabled: false,
    gtaoIntensity: 0.72,
    gtaoRadius: 0.75,
    contactShadowsEnabled: false,
    contactShadowIntensity: 0.5,
    ssrEnabled: false,
    ssrIntensity: 0.4,
    shadowQuality: 'medium',
    rimLightIntensity: 0.45,
    rimLightColor: '#F3C454',
    traaEnabled: false,
    sharpenEnabled: false,
    sharpenStrength: 0.22,
    toneMapping: 'agx',
    lutEnabled: false,
    lutIntensity: 0.5,
    colorGradingEnabled: false,
    colorGradingPreset: 'neutral',
    saturation: 0.0,
    temperature: 0.0,
    highlightsWarmth: 0.0,
    shadowsCoolness: 0.0,
    lensFlareEnabled: false,
    lensFlareIntensity: 0.35,
    chromaticAberrationEnabled: false,
    chromaticAberrationIntensity: 0.12,
    filmGrainEnabled: false,
    filmGrainIntensity: 0.06,
    skinSssEnabled: false,
    skinSssStrength: 0.55,
    skinSssTint: '#E86442',
    skinSssWrap: 0.48,
    velvetSheenEnabled: false,
    velvetSheenStrength: 0.62,
    wetEyesEnabled: false,
    volumetricBeamsEnabled: false,
    volumetricBeamIntensity: 0.55,
    volumetricBeamColor: '#FFE6A8',
    dustMotesEnabled: false,
    dustMotesDensity: 0.65,
    cinemaDofEnabled: false,
    cinemaDofAutoFocus: true,
    cinemaDofFocusDistance: 4.2,
    cinemaDofAperture: 2.4,
    cinemaDofFocusRange: 3.4,
    iblPreset: 'studioNeutral',
    iblIntensity: 1.0,
    iblRotationDeg: 0,
    canopyGoboEnabled: false,
    canopyGoboDensity: 0.52,
    canopyGoboScale: 1.0,
    canopyGoboSway: 0.65,
    tactileGrainEnabled: false,
    tactileGrainStrength: 0.62,
    groundBounceEnabled: false,
    groundBounceStrength: 0.55,
    groundBounceColor: '#5A7D3A',
    halationEnabled: false,
    halationIntensity: 0.45,
    depthMistEnabled: false,
    depthMistDensity: 0.35,
    depthMistColor: '#A8C7B8',
    depthMistNearStart: 3.2,
    depthMistFalloff: 1.0,
    cameraBreathEnabled: false,
    cameraBreathIntensity: 0.45,
  };
}

export function createDefaultStoryLook(): StoryLookSettings {
  return {
    presetId: 'studioNeutral',
    backdropId: 'darkStudio',
    sunAngleDeg: 42,
    sunElevationDeg: 46,
    shadowSpread: 20,
    exposure: 1.0,
    ambientFill: 0.95,
    fogDensity: 0.0,
    fogColor: '#0A1F13',
    skyColor: '#0A1F13',
    skyDomeEnabled: false,
    skyMoodId: 'studio',
    skyZenithColor: '',
    skyMidColor: '',
    skyHorizonBand: 0.34,
    skyHorizonContrast: 1.0,
    skyVignette: 0.0,
    cloudDensity: 0.52,
    cloudOpacity: 0.85,
    cloudSoftness: 0.62,
    cloudSeparation: 0.0,
    cloudEdgeDetail: 0.65,
    cloudTopColor: '',
    cloudTopLight: 1.05,
    cloudShadowColor: '',
    cloudShadowDepth: 0.55,
    cloudSpeed: 0.85,
    cloudScale: 1.0,
    cloudHeight: 0,
    stormClouds: false,
    stormIntensity: 0.75,
    weatherKind: 'none',
    weatherIntensity: 0.65,
    weatherWind: 0.45,
    weatherWindAngleDeg: 32,
    renderStyle: 'pbr',
    contrast: 1.0,
    godRaysEnabled: false,
    godRaysIntensity: 0.72,
    bloomEnabled: true,
    bloomIntensity: 0.35,
    vignetteEnabled: false,
    vignetteIntensity: 0.24,
    vignetteSoftness: 0.58,
    aspectPreset: 'free',
    instagramVariant: '4:5',
    customAspectWidth: 16,
    customAspectHeight: 9,
    framingRuleOfThirds: false,
    framingMatteOpacity: 0.72,
    cinema: createDefaultStoryCinemaRender(),
  };
}

export function createDefaultStoryScene(): StorySceneState {
  return {
    cameras: [
      {
        id: 'cam_main',
        name: 'Camera 1',
        position: [0, 2.2, 6.5],
        target: [0, 0.9, 0],
        fov: 45,
        locked: false,
        dofEnabled: false,
        lookAtItemId: null,
      },
    ],
    lights: createDefaultStoryLights(),
    activeCameraId: 'studio',
    items: [
      {
        id: 'story_hero_1',
        kind: 'character',
        name: 'Standard Humanoid',
        subtitle: 'Articulated studio character',
        actorTarget: {
          kind: 'standardHumanoid',
          category: 'hero',
          label: 'Standard Humanoid',
        },
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        visible: true,
        locked: false,
        animSlot: 'idle',
        animSpeed: 1,
        animMirror: false,
        expressionId: 'neutral',
        visemeId: 'rest',
        dialogueText: '',
        livingLife: createDefaultLivingLife(),
        puppetMode: 'FK',
        puppetSymmetry: false,
        puppetClamp: true,
        keepFeetPlanted: true,
        autoBalance: true,
        secondaryMotion: {
          enabled: false,
          bounciness: 0.45,
          damping: 0.55,
          drag: 0.35,
        },
        clipStart: 0,
        clipDuration: 1,
        loop: true,
        volume: 1,
        keyframes: [
          {
            id: 'kf_hero_start',
            time: 0,
            kind: 'transform',
            position: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
          },
        ],
      },
    ],
    worldImported: false,
    showGrid: true,
    showCameraIcons: false,
    showLightIcons: true,
    duration: 8,
    fps: 30,
    loop: true,
    autoKey: false,
    timelineZoom: 1,
    smoothPathStrength: 0.35,
    timelineVisibleTracks: {
      camLook: true,
      audio: true,
      character: true,
      prop: true,
    },
    cameraLookCues: [],
    beats: [
      {
        id: 'beat_intro',
        time: 0,
        name: 'Opening',
        cameraId: 'studio',
        color: '#2BB673',
      },
    ],
    look: createDefaultStoryLook(),
    visemeStrength: 1.0,
    customVisemeOverrides: {},
    customExpressionOverrides: {},
  };
}
