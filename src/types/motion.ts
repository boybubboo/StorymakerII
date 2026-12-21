// Universal Motion Studio, Rigging & Animation Types

export type CustomClipSlot =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'swim'
  | 'rideHorse'
  | 'attack'
  | 'interact'
  | 'sit'
  | 'hold'
  | 'swing'
  | 'throw'
  | 'sleep'
  | 'fishing'
  | 'fishingCast'
  | 'fishingBite'
  | 'fishingReel'
  | 'lift'
  | 'pull'
  | 'push'
  | 'dig'
  | 'climbVertical'
  | 'climbStairs'
  | 'crouch'
  | 'sneak'
  | 'stab'
  | 'bowPull'
  | 'hug'
  | 'punch'
  | 'kick'
  // Hero defense, combat reactions & celebration
  | 'block'
  | 'parry'
  | 'knockdown'
  | 'getUp'
  | 'hurt'
  | 'die'
  | 'celebrate'
  | 'wave'
  | 'dance'
  // NPC & Buddy expressions / misfit skills
  | 'talk'
  | 'laugh'
  | 'cheer'
  | 'shy'
  | 'grumpy'
  | 'misfitPower'
  // Storybook Village Daily Life, Chores, Comforts & Seasonal Activities
  | 'sweep'
  | 'rake'
  | 'hoe'
  | 'waterGarden'
  | 'forage'
  | 'tinker'
  | 'eat'
  | 'drink'
  | 'sitObserve'
  | 'bask'
  | 'stretchYawn'
  | 'sitNodOff'
  | 'wakeUp'
  | 'lookAround'
  | 'warmUp'
  | 'listenNod'
  | 'greetBow'
  | 'chopWood'
  | 'gatherWood'
  | 'iceSkate'
  | 'throwSnowball'
  | 'pickFruit'
  // Enemies, Flyers & Bosses (windup clues, attacks, reactions & death)
  | 'fly'
  | 'windup_headSway3'
  | 'windup_footMarch'
  | 'windup_wingFlare'
  | 'windup_crouchPounce'
  | 'fireBreath'
  | 'iceBreath'
  | 'waterJet'
  | 'electricShock'
  | 'poisonSpit'
  | 'shadowBeam'
  | 'solarBeam'
  | 'groundPound'
  | 'clawSlash'
  | 'tailSmash'
  | 'chargeGore'
  | 'sonicRoar'
  | 'stagger'
  | 'dying';

export type MotionActorCategory = 'hero' | 'npc' | 'buddy' | 'enemy';

export type MotionRigArchetype = 'humanoid' | 'critter' | 'quadruped' | 'baddie';

export type MotionEventKind =
  | 'windupLock'
  | 'impactStart'
  | 'impactEnd'
  | 'footstep'
  | 'grounded'
  | 'impact'
  | 'recover'
  | 'collapse'
  | 'custom';

export interface MotionEventMarker {
  id: string;
  time: number; // normalized [0, 1]
  kind: MotionEventKind;
  label?: string;
}

export type MotionFitWarningCode =
  | 'tooLong'
  | 'tooShort'
  | 'floorClip'
  | 'extremeAngle'
  | 'boneMismatch'
  | 'missingOptionalPart'
  | 'loopSeamJump';

export interface MotionFitWarning {
  code: MotionFitWarningCode;
  severity: 'info' | 'caution';
  message: string;
}

export interface MotionFitReport {
  status: 'safe' | 'caution';
  warnings: MotionFitWarning[];
  matchedBoneCount: number;
  totalPresetBones: number;
  loopSeamDeg: number;
}

export type CreatureBodyId =
  | 'Skunk'
  | 'Porcupine'
  | 'Mole Rat'
  | 'Vulture'
  | 'Duckling'
  | 'Squirrel'
  | 'Badger'
  | 'Owl';

export type MotionActorTarget =
  | { kind: 'standardHumanoid'; category: 'hero'; label: string }
  | { kind: 'builtInHero'; category: 'hero'; label: string }
  | { kind: 'customAsset'; category: MotionActorCategory; assetId: string; label: string }
  | { kind: 'proceduralNpc'; category: 'npc'; entityId?: string; label: string }
  | { kind: 'buddyCritter'; category: 'buddy'; creatureType: CreatureBodyId; entityId?: string; label: string }
  | { kind: 'proceduralBaddie'; category: 'enemy'; variant: 'ground' | 'flyer' | 'boss'; entityId?: string; label: string }
  | { kind: 'monsterBlueprint'; category: 'enemy'; monsterId: string; entityId?: string; label: string };

export type MotionAssignmentScope =
  | 'heroDefault'
  | 'npcDefault'
  | 'buddyDefault'
  | 'baddieDefault'
  | 'monsterBlueprint'
  | 'entityOverride'
  | 'customAsset'
  | 'allCharacters';

export type RigBoneRole =
  | 'hips'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | 'leftShoulder'
  | 'leftUpperArm'
  | 'leftLowerArm'
  | 'leftHand'
  | 'rightShoulder'
  | 'rightUpperArm'
  | 'rightLowerArm'
  | 'rightHand'
  | 'leftUpperLeg'
  | 'leftLowerLeg'
  | 'leftFoot'
  | 'rightUpperLeg'
  | 'rightLowerLeg'
  | 'rightFoot'
  | 'jaw'
  | 'leftEye'
  | 'rightEye'
  | 'leftUpperEyelid'
  | 'rightUpperEyelid'
  | 'leftLowerEyelid'
  | 'rightLowerEyelid'
  | 'leftBrow'
  | 'rightBrow'
  | 'upperTeeth'
  | 'lowerTeeth'
  | 'tongue';

export type RigAnimationMode = 'auto' | 'clips' | 'procedural';

export type RigSwingAxis = 'auto' | 'x' | '-x' | 'y' | '-y' | 'z' | '-z';

export type JawHingeAxis = 'auto' | 'x' | 'y' | 'z';

export interface MeshJawRigSettings {
  /** 'auto' activates automatically when GLB has 0 mouth morphs and jaw bone is missing or has 0 mesh weights */
  mode?: 'auto' | 'on' | 'off';
  /** Normalized jaw hinge pivot height within head bounds (0.05..0.85, default 0.34) */
  pivotY?: number;
  /** Normalized jaw hinge pivot depth from back to front of head (0.0..0.95, default 0.44) */
  pivotZ?: number;
  /** Normalized mouth split line height within head bounds (0.1..0.85, default 0.42) */
  splitY?: number;
}

export type FaceCoreAnchorId =
  | 'eyeL'
  | 'eyeR'
  | 'upperJawPivot'
  | 'lowerJawPivot'
  | 'mouthCavity'
  | 'upperTeeth'
  | 'lowerTeeth'
  | 'tongue';

export type ProceduralTeethStyle =
  | 'rounded'
  | 'buck'
  | 'fangs'
  | 'canine'
  | 'stripsAndCanine'
  | 'strips'
  | 'none';

export type ProceduralTongueStyle = 'curved' | 'pointed' | 'forked';

export type FaceExpressionLandmarkId =
  | 'browInnerL'
  | 'browMidL'
  | 'browOuterL'
  | 'browInnerR'
  | 'browMidR'
  | 'browOuterR'
  | 'mouthCornerL'
  | 'mouthCornerR'
  | 'upperLipBackL'
  | 'upperLipBackR'
  | 'upperLipSideL'
  | 'upperLipSideR'
  | 'upperLipMid'
  | 'lowerLipBackL'
  | 'lowerLipBackR'
  | 'lowerLipSideL'
  | 'lowerLipSideR'
  | 'lowerLipMid'
  | 'nostrilL'
  | 'nostrilR'
  | 'cheekL'
  | 'cheekR';

export type FaceAnchorId = FaceCoreAnchorId | FaceExpressionLandmarkId;

/** Per-pin 3D sculpted offsets in character-aligned Head-origin space (+X, +Y, +Z) in meters */
export type FacePinOffsets = Partial<Record<FaceExpressionLandmarkId, [number, number, number]>>;

export type FaceGazeMode = 'camera' | 'target' | 'manual';

export interface FaceAnchorPoint {
  /** Offset in character-aligned Head-origin space (+X left/right, +Y up, +Z forward) in character meters */
  position: [number, number, number];
  /** Radius in character meters (eye radius, jaw skinning radius, or expression landmark influence radius) */
  radius: number;
  /** Optional local Euler XYZ rotation in degrees [pitchX, yawY, rollZ] */
  rotationDeg?: [number, number, number];
}

export interface MouthCavityAnchor {
  /** Offset in character-aligned Head-origin space (+X, +Y, +Z) in character meters */
  position: [number, number, number];
  /** Non-uniform scale [width, height, depth] in character meters */
  scale: [number, number, number];
  /** Optional local Euler XYZ rotation in degrees [pitchX, yawY, rollZ] */
  rotationDeg?: [number, number, number];
}

export interface EyeSocketFillTransform {
  /** Local offset in eyeball-radius units [X, Y, Z] (default [0, 0, -0.18]) */
  offset: [number, number, number];
  /** Local scale multipliers [widthX, heightY, depthZ] (default [1, 1, 0.42]) */
  scale: [number, number, number];
  /** Local Euler XYZ rotation in degrees [pitchX, yawY, rollZ] (default [0, 0, 0]) */
  rotationDeg: [number, number, number];
}

export interface FaceExpressionLandmarks {
  browInnerL: FaceAnchorPoint;
  browMidL: FaceAnchorPoint;
  browOuterL: FaceAnchorPoint;
  browInnerR: FaceAnchorPoint;
  browMidR: FaceAnchorPoint;
  browOuterR: FaceAnchorPoint;
  mouthCornerL: FaceAnchorPoint;
  mouthCornerR: FaceAnchorPoint;
  /** Left mid-back lip point between mouth corner and center-left upper lip */
  upperLipBackL?: FaceAnchorPoint;
  /** Right mid-back lip point between mouth corner and center-right upper lip */
  upperLipBackR?: FaceAnchorPoint;
  /** Left side lip edge between mouth corner and center upper lip (for curved/long muzzles) */
  upperLipSideL?: FaceAnchorPoint;
  /** Right side lip edge between mouth corner and center upper lip */
  upperLipSideR?: FaceAnchorPoint;
  upperLipMid: FaceAnchorPoint;
  /** Left mid-back lip point between mouth corner and center-left lower lip */
  lowerLipBackL?: FaceAnchorPoint;
  /** Right mid-back lip point between mouth corner and center-right lower lip */
  lowerLipBackR?: FaceAnchorPoint;
  /** Left side lip edge between mouth corner and center lower lip */
  lowerLipSideL?: FaceAnchorPoint;
  /** Right side lip edge between mouth corner and center lower lip */
  lowerLipSideR?: FaceAnchorPoint;
  lowerLipMid: FaceAnchorPoint;
  nostrilL: FaceAnchorPoint;
  nostrilR: FaceAnchorPoint;
  cheekL: FaceAnchorPoint;
  cheekR: FaceAnchorPoint;
}

export interface ProceduralFaceRigSettings {
  enabled: boolean;
  /** Mirror left/right eye and landmark placement across X=0 and keep midline anchors centered */
  symmetryX: boolean;
  /** Legacy flag; live drag auto-snap is now controlled by `liveSnapToMesh` (default false) */
  snapToMesh?: boolean;
  /** When true, dragged expression pins snap onto the head mesh live during drag; default false for smooth free adjustment before clicking Snap to Mesh */
  liveSnapToMesh?: boolean;
  eyeL: FaceAnchorPoint;
  eyeR: FaceAnchorPoint;
  upperJawPivot: FaceAnchorPoint;
  lowerJawPivot: FaceAnchorPoint;
  mouthCavity: MouthCavityAnchor;
  /** Optional independent placement & 3D scale for top teeth (parented to Upper_Jaw) */
  upperTeeth?: MouthCavityAnchor;
  /** Optional independent placement & 3D scale for bottom teeth (parented to Lower_Jaw) */
  lowerTeeth?: MouthCavityAnchor;
  /** Optional independent placement & 3D scale for tongue (parented to Lower_Jaw) */
  tongue?: MouthCavityAnchor;
  /** Teeth style for top row ('rounded' | 'buck' | 'fangs' | 'canine' | 'stripsAndCanine' | 'strips' | 'none') */
  upperTeethStyle?: ProceduralTeethStyle;
  /** Teeth style for bottom row */
  lowerTeethStyle?: ProceduralTeethStyle;
  /** Buck teeth length multiplier when either teeth row uses 'buck' (0.5..1.8, default 1.15) */
  buckTeethSize?: number;
  /** Buck tooth top root width multiplier (0.35..1.5, default 0.9) */
  buckTeethTopWidth?: number;
  /** Buck tooth bottom tip width multiplier (0.35..1.5, default 1.08) */
  buckTeethBottomWidth?: number;
  /** Buck tooth tip flatness (0 = rounded bottom edge, 1 = completely flat end, default 0) */
  buckTeethFlatness?: number;
  /** Independent lower-teeth size, root/top width, tip/bottom width & flatness */
  lowerBuckTeethSize?: number;
  lowerBuckTeethTopWidth?: number;
  lowerBuckTeethBottomWidth?: number;
  lowerBuckTeethFlatness?: number;
  lowerFangSharpness?: number;
  lowerFangSize?: number;
  /** Fang tip sharpness when using 'fangs', 'canine', or 'stripsAndCanine' (0 = dull rounded tip, 1 = razor-sharp point, default 0.7) */
  fangSharpness?: number;
  /** Fang length multiplier when using 'fangs', 'canine', or 'stripsAndCanine' (0.5..2.0, default 1.0) */
  fangSize?: number;
  /** Gap / spacing multiplier between upper teeth & buck incisors (0 = touching, 1 = default, 2.5 = wide gap) */
  upperTeethGap?: number;
  /** Gap / spacing multiplier between lower teeth & buck incisors (0 = touching, 1 = default, 2.5 = wide gap) */
  lowerTeethGap?: number;
  /** Optional tooth enamel color hex (default '#F7F3E9') */
  toothColor?: string;
  /** Procedural tongue shape preset ('curved' = fat rounded human/horse-like default, 'pointed', 'forked') */
  tongueStyle?: ProceduralTongueStyle;
  /** Vertical thickness multiplier toward the front end/tip of the tongue (0.35 = thin flat end, 1.0 = full default, 2.2 = extra fat vertical tip) */
  tongueTipThickness?: number;
  /** Horizontal width multiplier of the tongue (0.45 = narrow/thin, 1.0 = full default, 1.8 = extra wide) */
  tongueWidth?: number;
  /** Optional tongue color hex (default '#D86776') */
  tongueColor?: string;
  /** Surface landmark pins used to bake smooth curve-coupled GPU expression blendshapes */
  landmarks?: FaceExpressionLandmarks;
  /** Spawn procedural Eye_L / Eye_R spheres + upper/lower eyelid hemispheres */
  showEyes: boolean;
  /** Show procedural eyeball spheres independently of eyelids and socket fill (default true; hide to inspect & adjust sockets) */
  showEyeballs?: boolean;
  /** Fill dark eye sockets behind eyeballs with skin-matched matte cup (default true) */
  showEyeSocketFill?: boolean;
  /** Outer radius multiplier for behind-the-eye skin fill cup (0.6..1.85, default 1.32) */
  eyeSocketSize?: number;
  /** Optional fine Move / Scale / Rotate adjustment for Left eye socket fill backing */
  eyeSocketFillL?: EyeSocketFillTransform;
  /** Optional fine Move / Scale / Rotate adjustment for Right eye socket fill backing */
  eyeSocketFillR?: EyeSocketFillTransform;
  /** Automatically tuck Eye Socket Fill vertices behind outer head skin so the cup seals leaks without poking through the face (default true) */
  eyeSocketClampToSkin?: boolean;
  /** Spawn dark mouth cavity dome, upper/lower teeth, and procedural tongue */
  showMouthInternals: boolean;
  /** Spawn the dark concave inner mouth cavity dome behind teeth/tongue (default true; disable if model already has a sculpted mouth interior) */
  showMouthCavity?: boolean;
  /** Inject Upper_Jaw and Lower_Jaw THREE.Bone nodes into head SkinnedMesh */
  enableJawSkinning: boolean;
  /** Bake smooth curve-coupled GPU blendshapes for brows, mouth corners, nostrils, and cheeks (default true) */
  enableExpressionMorphs?: boolean;
  /** Show 3D wireframe radius spheres on selected anchor gizmos during Face Setup (default false) */
  showWireframe?: boolean;
  /** Show only the currently selected pin/part gizmo and hide all other facial dots & unrelated curves (default false) */
  isolateSelectedGuide?: boolean;
  /** Show colored iris ring on procedural eyeballs (default true) */
  showIris?: boolean;
  /** Iris color hex (e.g. '#3B82F6', '#7C4A22', '#22C55E') */
  irisColor: string;
  /** Iris size multiplier relative to default iris diameter (0.45..1.65, default 1.0) */
  irisSize?: number;
  /** Show pupil circle inside procedural eye (default true) */
  showPupil?: boolean;
  /** Pupil color hex (default '#090A0F') */
  pupilColor?: string;
  /** Pupil radius fraction relative to iris (0.15..0.85) */
  pupilSize: number;
  /** Main skin / eyelid shell color hex (also fills behind the eyes when Fill Eye Sockets is on) */
  eyelidColor: string;
  /** Show procedural upper eyelid shell (default true) */
  showUpperLid?: boolean;
  /** Show procedural lower eyelid shell (default true) */
  showLowerLid?: boolean;
  /** Resting upper eyelid openness (0 = closed, 1 = normal open, 1.5 = wide, default 1.0) */
  upperLidRest?: number;
  /** Resting lower eyelid openness (0 = raised/closed, 1 = normal open, 1.5 = dropped wide, default 1.0) */
  lowerLidRest?: number;
  /** Runtime eye gaze mode ('camera' tracks viewport/player camera, 'target' tracks speaker, 'manual' uses sliders) */
  gazeMode: FaceGazeMode;
  /** Automatic periodic blink every 2–5 seconds */
  autoBlink: boolean;
  /** Max lower jaw open rotation in degrees (default 28) */
  lowerJawMaxDeg?: number;
  /** Max upward lower-jaw closure rotation in degrees past rest for M/B/P & open-mouth GLBs (0..45, default 20) */
  jawCloseMaxDeg?: number;
  /** Whole lower-jaw bone upward translation multiplier when closing mouth (0..1.8, default 0.35) */
  jawCloseLift?: number;
  /** Resting mouth closure seal (0 = GLB sculpted rest, 1 = tightly closed lips & raised lower jaw, default 0) */
  restMouthClose?: number;
  /** Front center lip seal multiplier when closing mouth (0..2.2, default 1.0) */
  mouthCloseFront?: number;
  /** Mid-side lip seal multiplier centered on upperLipSide/lowerLipSide pins to fix side mesh leaks (0..2.8, default 1.25) */
  mouthCloseSides?: number;
  /** Inward X/Z lip-edge tuck & seam press when closing thick or flared muzzles (-0.4..1.8, default 0.4) */
  mouthCloseTuck?: number;
  /** Radial capture reach multiplier around the 5-point lip pins for mouth close morphs (0.8..2.4, default 1.45) */
  mouthCloseReach?: number;
  /** Vertical meet balance for closed mouth (-1 = upper lip drops to lower, 0 = middle, +1 = lower lip lifts to upper, default 0.15) */
  mouthCloseBalance?: number;
  /** Automatic upward upper-teeth tuck when mouth seals shut (0 = none, 0.25 = gentle slide up, 1.5 = deep tuck) */
  upperTeethCloseSlide?: number;
  /** Automatic backward upper-teeth tuck when mouth seals shut (0..1.5, default 0.15) */
  upperTeethCloseDepth?: number;
  /** User-saved perfected Closed Mouth / Default Mouth Rest calibration snapshot */
  savedClosedMouthPose?: SavedClosedMouthPose;
  /** Max subtle upper jaw lift rotation in degrees (default 8) */
  upperJawMaxDeg?: number;
  /** Overall displacement strength multiplier for baked facial expression blendshapes (0.4..1.8, default 1.0) */
  expressionStrength?: number;
}

export interface SavedClosedMouthPose {
  /** Saved rest closure amount when applied as Default Mouth Rest (0..1) */
  restMouthClose: number;
  jawCloseMaxDeg: number;
  jawCloseLift: number;
  mouthCloseFront: number;
  mouthCloseSides: number;
  mouthCloseTuck: number;
  mouthCloseReach: number;
  mouthCloseBalance: number;
  upperTeethCloseSlide: number;
  upperTeethCloseDepth: number;
}

export interface FaceRigTestPose {
  /** When true, manual sliders below override live speech/voice channels for direct rig testing */
  active: boolean;
  lowerJawOpen: number; // 0..1
  upperJawLift: number; // 0..1
  /** Live test mouth close / M-B-P lip seal (0..1) */
  mouthClose?: number;
  eyeOpen: number; // 0..1.5
  eyeSquint?: number; // 0..1
  /** Independent upper eyelid open amount (0 = closed, 1 = normal, 1.5 = wide) */
  upperLidOpen?: number;
  /** Independent lower eyelid open amount (0 = raised/closed, 1 = normal, 1.5 = dropped wide) */
  lowerLidOpen?: number;
  /** Eyelid tilt/rotation angle (-1 = uncertain/worried, 0 = level, +1 = displeased/stern) */
  eyelidAngle?: number;
  eyeYaw: number; // -1..1
  eyePitch: number; // -1..1
  tongueTip: number; // -1..1
  tongueLift: number; // -1..1
  tongueOut: number; // -1..1
  browInner?: number; // -1..1
  browMid?: number; // -1..1
  browOuter?: number; // -1..1
  mouthCornerY?: number; // -1..1
  mouthWidth?: number; // -1..1
  upperLipLift?: number; // -1..1
  lowerLipDrop?: number; // -1..1
  cheekPuff?: number; // -0.5..1
  nostrilFlare?: number; // 0..1
  /** Manual upper teeth vertical slide (-1 = up/hidden, +1 = dropped down) */
  upperTeethSlide?: number;
  /** Manual upper teeth depth (-1 = back inside mouth, +1 = forward) */
  upperTeethDepth?: number;
  /** Manual lower teeth vertical slide (-1 = down/hidden, +1 = raised) */
  lowerTeethSlide?: number;
  attachMouth?: boolean;
  /** Automated talking demo wave (lower jaw + upper jaw + tongue + blink + gaze) */
  talkWave?: boolean;
  /** Incrementing nonce to trigger an immediate blink pulse */
  blinkNonce?: number;
}

export interface SlotMotionTuning {
  speedMultiplier: number;
  strideLength: number;
  kneeBend: number;
  feetSpreadDeg: number;
  armSwing: number;
  armSideOffsetDeg: number;
  bounce: number;
  torsoLean: number;
}

export interface SavedPhonemeEntry {
  id: string;
  label?: string;
  sounds?: string;
  shape: Record<string, unknown>;
  custom?: boolean;
}

export interface SavedVoiceMoodPreset {
  id: string;
  label: string;
  face: Record<string, unknown>;
  head?: Record<string, unknown>;
  custom?: boolean;
}

export interface ActorVoiceDefaultsBundle {
  visemeLibrary?: SavedPhonemeEntry[];
  visemeMouthIntensity?: number;
  voiceMoodPresets?: SavedVoiceMoodPreset[];
}

export interface CustomRigSettings {
  mode: RigAnimationMode;
  boneMap: Partial<Record<RigBoneRole, string>>;
  invertedRoles?: Partial<Record<RigBoneRole, boolean>>;
  limbSwingAxis: RigSwingAxis;
  armRelaxAngle: number;
  armSpreadAngle: number;
  idleArmSpreadAngle: number;
  mirrorArmRelax: boolean;
  mirrorLimbSwing: boolean;
  motionStrength: number;
  headMotion: number;
  facingOffsetDeg: number;
  armRelaxAutoVersion?: number;
  /** Tracks auto-backfilling of facial bone roles onto previously imported GLBs */
  facialAutoMapVersion?: number;
  /** Hinge axis for bone-driven jaw opening ('auto' = character +X pitch, or bone-local x/y/z) */
  jawHingeAxis?: JawHingeAxis;
  /** Procedural mesh-jaw morph fallback for external GLBs lacking mouth shape keys and weighted jaw bones */
  meshJawRig?: MeshJawRigSettings;
  /** Procedural Facial Rigging & Face Attachment module (eyes, eyelids, skinned Upper/Lower Jaw bones, teeth, tongue) */
  proceduralFaceRig?: ProceduralFaceRigSettings;
  /** Default hand grip curl (0 = open .. 1 = closed) when not actively holding a prop or swinging */
  defaultHandGrip?: number;
  /** Per-character saved overrides for the 6 hand gesture presets (open, relaxed, grip, fist, thumbsUp, point) */
  handGesturePresets?: Partial<Record<HandGesturePresetId, HandPoseState>>;
  /** Per-hand bone alignment & auto-reweight calibration (fixes misaligned Mixamo/Tripo finger bones) */
  handRigCalibration?: HandRigCalibration;
  /** Per-character saved viseme mouth shapes (persisted in IndexedDB & .character.zip) */
  visemeLibrary?: SavedPhonemeEntry[];
  /** Per-character saved Mouth Open Strength (0.15..1.5) */
  visemeMouthIntensity?: number;
  /** Per-character saved facial expression presets */
  voiceMoodPresets?: SavedVoiceMoodPreset[];
  slotTuning?: Partial<Record<CustomClipSlot, Partial<SlotMotionTuning>>>;
}

export type FingerBoneKey = 'thumb' | 'index' | 'middle' | 'ring' | 'pinky';
export type HandSideKey = 'left' | 'right';

export interface HandBoneTransformOverride {
  /** Local position offset relative to original GLB bind position [dx, dy, dz] */
  posDelta?: [number, number, number];
  /** Local quaternion offset relative to original GLB bind quaternion [qx, qy, qz, qw] (node.quat = origQuat * quatDelta) */
  quatDelta?: [number, number, number, number];
}

export interface HandSideRigCalibration {
  /** Per-bone bind-pose offsets applied before computing boneInverses */
  boneOffsets?: Record<string, HandBoneTransformOverride>;
  /** When true, recomputes smooth finger-bone capsule weights for hand vertices */
  reweightFingers?: boolean;
  /** Falloff tightness multiplier for capsule auto-reweighting (0.5..2.0, default 1.0) */
  weightSharpness?: number;
  /** Palm/wrist blend transition radius multiplier (0.4..1.8, default 1.0) */
  palmBlendRadius?: number;
  /** Extra finger chains excluded from X-Ray, Auto-Align, Re-Skin, and grip curl (e.g., ['ring'] for 3-finger + thumb hands) */
  excludedFingers?: FingerBoneKey[];
  /** ISO timestamp of last alignment/reweight edit */
  updatedAt?: string;
}

export interface HandRigCalibration {
  left?: HandSideRigCalibration;
  right?: HandSideRigCalibration;
}

export type MotionEasing = 'linear' | 'smooth' | 'easeIn' | 'easeOut' | 'elastic';

/** Character-space Euler delta angles [rxDeg, ryDeg, rzDeg] relative to a bone's rest pose */
export type BonePoseAngles = [number, number, number];

export type HandGesturePresetId =
  | 'open'
  | 'relaxed'
  | 'grip'
  | 'fist'
  | 'thumbsUp'
  | 'point';

export interface HandPoseState {
  /** Entire-hand / fingers bend (-0.5 = wide open hyper-extended, 0 = bind straight, 0.2 = relaxed, 0.78 = object grip, 1 = tight fist) */
  fingerBend: number;
  /** Independent thumb bend / opposition (-0.5 = wide abducted open .. 0 = bind open .. 1 = locked across fingers) */
  thumbBend: number;
  /** Optional independent pointer/index finger bend (-0.5 = hyper-extended splay .. 0 = straight .. 1 = curled). Defaults to fingerBend. */
  indexBend?: number;
  /** Optional independent middle finger bend (-0.5 = hyper-extended .. 0 = straight .. 1 = curled). Defaults to fingerBend. */
  middleBend?: number;
  /** Optional independent ring finger bend (-0.5 = hyper-extended .. 0 = straight .. 1 = curled). Defaults to fingerBend. */
  ringBend?: number;
  /** Optional independent pinky/little finger bend (-0.5 = hyper-extended splay .. 0 = straight .. 1 = curled). Defaults to fingerBend. */
  pinkyBend?: number;
  /** Optional named gesture preset tag for UI selection state */
  preset?: HandGesturePresetId;
}

export interface KeyframeHandPoses {
  right?: HandPoseState;
  left?: HandPoseState;
}

export interface CustomPoseKeyframe {
  id: string;
  /** Normalized timeline position in [0, 1] */
  time: number;
  /** Map of boneName -> [rxDeg, ryDeg, rzDeg] character-space delta angles */
  bones: Record<string, BonePoseAngles>;
  /** Optional vertical hips bounce offset in model units */
  hipsOffsetY?: number;
  /** Optional per-hand sculpted grip & gesture pose keyed at this timeline point */
  handPoses?: KeyframeHandPoses;
  /** Optional per-segment easing override from this keyframe to the next */
  easing?: MotionEasing;
}

export type MotionLibraryCategory =
  | 'travel'
  | 'combat'
  | 'working'
  | 'pleasure'
  | 'social'
  | 'custom';

export interface MotionLibraryCategoryMeta {
  id: MotionLibraryCategory;
  label: string;
  accent: string;
  description: string;
}

export const MOTION_LIBRARY_CATEGORIES: MotionLibraryCategoryMeta[] = [
  { id: 'travel', label: 'Transport', accent: '#3B82F6', description: 'Walk, run, sprint, sneak, climb, swim, jump, skate, ride' },
  { id: 'working', label: 'Working', accent: '#F59E0B', description: 'Chop wood, dig, sweep, rake, water, harvest, lift, craft' },
  { id: 'pleasure', label: 'Leisure', accent: '#20B46A', description: 'Drink, eat, sit, fish, dance, cheer, bask, sleep, snowballs' },
  { id: 'combat', label: 'Combat', accent: '#F2545B', description: 'Attacks, punches, kicks, bow draw, dodge, block, hit, defeat' },
  { id: 'social', label: 'Social', accent: '#A855F7', description: 'Wave, talk, listen, greet, hug, laugh, look around, idle' },
  { id: 'custom', label: 'General', accent: '#06B6D4', description: 'Custom animations, mixed clips, and uncategorized imports' },
];

export type StoryAnimationFormatBadge =
  | 'FBX'
  | 'GLB'
  | 'GLTF'
  | 'MIXAMO'
  | 'MIXED'
  | 'NATIVE';

export type MotionMixPartId =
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

export interface MotionMixSlotSettings {
  preset: CustomMotionPreset;
  speed: number;
  phaseOffset: number;
  weight: number;
  mirror: boolean;
}

export interface MotionMixConfig {
  slotA: MotionMixSlotSettings;
  slotB: MotionMixSlotSettings | null;
  partAssignments: Partial<Record<MotionMixPartId, 'A' | 'B'>>;
  rootMotionSource: 'A' | 'B' | 'blend' | 'static';
  durationMode: 'slotA' | 'slotB' | 'longest' | 'shortest';
  seamFeather: number;
}

export type MotionUpAxisFix = 'yUp' | 'zUpNeg90' | 'zUpPos90' | 'flip180';

export interface MotionImportCalibration {
  /** Axis orientation correction when an imported clip loads lying down or sideways */
  upAxisMode?: MotionUpAxisFix;
  /** Facing direction yaw correction in degrees (-180..180) */
  facingYawDeg?: number;
  /** Vertical grounding offset in meters (-1.5..1.5) to plant floating or sunken feet */
  groundOffsetY?: number;
  /** Vertical hip bob multiplier (0..2) */
  bobScale?: number;
  /** Lock horizontal hip travel (X/Z) so lunges play in place */
  lockRootXZ?: boolean;
  /** Lock vertical hip height (Y) to rest height */
  lockRootY?: boolean;
  /** 0..1 multiplier on hip bone rotation */
  hipRotationWeight?: number;
  /** Mirror left/right pose */
  mirror?: boolean;
  /** Default playback speed multiplier (0.25..2.5) */
  speed?: number;
  /** 0..2 pose exaggeration / strength multiplier from rest pose */
  intensity?: number;
  /** Symmetric outward upper-arm clearance in degrees (-25..45) */
  armSpreadDeg?: number;
  /** Independent right upper-arm outward lift in degrees (-35..65) */
  rightArmOutDeg?: number;
  /** Independent right upper-arm forward/back swing in degrees (-45..45) */
  rightArmFwdDeg?: number;
  /** Independent left upper-arm outward lift in degrees (-35..65) */
  leftArmOutDeg?: number;
  /** Independent left upper-arm forward/back swing in degrees (-45..45) */
  leftArmFwdDeg?: number;
  /** Shoulder/clavicle spread offset in degrees (-25..35) */
  shoulderSpreadDeg?: number;
  /** Additive forward/back torso lean in degrees (-30..35) */
  torsoLeanDeg?: number;
  /** Additive head pitch tilt in degrees (-30..30) */
  headTiltDeg?: number;
  /** Normalized start trim (0..0.95) */
  trimStartNorm?: number;
  /** Normalized end trim (0.05..1) */
  trimEndNorm?: number;
  /** Per-joint character-space rotation offsets in degrees [rx, ry, rz] */
  jointOffsets?: Partial<Record<string, [number, number, number]>>;
  /** Per-joint positional push offsets in meters [dx, dy, dz] */
  jointPosOffsets?: Partial<Record<string, [number, number, number]>>;
  /** Left wrist bend forward (+) / backward (-) in degrees (-90..90) */
  leftWristBendDeg?: number;
  /** Left wrist axial rotation in degrees (-120..120) */
  leftWristRotateDeg?: number;
  /** Right wrist bend forward (+) / backward (-) in degrees (-90..90) */
  rightWristBendDeg?: number;
  /** Right wrist axial rotation in degrees (-120..120) */
  rightWristRotateDeg?: number;
  /** Explicit calibrated hand grip & individual finger curl/extension overrides */
  handPoses?: KeyframeHandPoses;
}

export interface CustomMotionPreset {
  id: string;
  name: string;
  slot: CustomClipSlot;
  /** Visual browser category for organizing motions (Travel, Combat, Working, Pleasure, Social, Custom) */
  category?: MotionLibraryCategory;
  duration: number;
  loop: boolean;
  autoCloseLoop?: boolean;
  easing: MotionEasing;
  keyframes: CustomPoseKeyframe[];
  updatedAt: string;
  /** Optional Universal Motion Studio provenance & retargeting metadata */
  actorCategory?: MotionActorCategory;
  rigArchetype?: MotionRigArchetype;
  hipsHeightRef?: number;
  /** Canonical arm rest angle (deg from straight down -Y) used when retargeting; 0 = arms hanging straight down */
  canonicalArmRestDeg?: number;
  /** Arm child coordinate frame version (2 = lowerArm & hand keyframes aligned with canonicalArmRestDeg) */
  armFrameVersion?: number;
  /** Smooth fade-in duration (seconds) when blending into this motion from idle/walk */
  blendInSec?: number;
  /** Smooth fade-out duration (seconds) when returning to idle/walk */
  blendOutSec?: number;
  /** Whether this motion can cleanly layer over walking/running legs (upper-body mask) */
  upperBodyFriendly?: boolean;
  /** Optional searchable tags */
  tags?: string[];
  sourcePresetId?: string;
  sourceType?: 'builtin' | 'custom' | 'ai' | 'mixamo';
  /** Original imported file format shown on animation thumbnails */
  sourceFormat?: 'fbx' | 'glb' | 'gltf' | 'builtin' | 'mixamo' | 'mixed';
  /** Preferred body isolation mask when adding this animation to the Story timeline */
  defaultBodyMask?: 'fullBody' | 'upperBody' | 'headFace' | 'armsOnly' | 'legsOnly';
  /** Saved non-destructive import calibration tweaks (axis, grounding, arm clearance, per-joint offsets) */
  calibration?: MotionImportCalibration;
  events?: MotionEventMarker[];
  /** Optional saved prop placement & grip override tuned for this specific motion */
  propPlacement?: import('./inventory').PropGripTransform & { heldObjectId?: string };
  /** Categorized Core Motion bucket assigned by Smart Sort / AI Sort */
  coreCategory?: CoreMotionCategoryId;
  /** High-level behavioral role understood by the AI Board Builder */
  aiActionRole?: MotionAiActionRole;
  /** Emotional tone or style descriptor (e.g. 'happy', 'sad', 'confident', 'angry') */
  aiMood?: string;
  /** Concise 1-line description of what this clip looks like & when to cast it */
  aiSummary?: string;
  /** Primary body stance for transition & continuity planning */
  aiStance?: CoreMotionStance;
  /** Estimated energy level 0..1 */
  aiEnergy?: number;
  /** ISO timestamp when this clip was last cataloged/sorted */
  aiCatalogedAt?: string;
  /** User favorite star for pinning go-to takes */
  isFavorite?: boolean;
  /** Soft-archived flag to hide duplicates or test takes from active dropdowns and AI selection */
  isArchived?: boolean;
}

export type MotionAiActionRole =
  | 'idle'
  | 'walk'
  | 'run'
  | 'turn'
  | 'sit'
  | 'stand_up'
  | 'jump'
  | 'crouch'
  | 'sleep'
  | 'gesture'
  | 'reaction'
  | 'combat'
  | 'dance'
  | 'prop'
  | 'other';

export interface SavedPosePreset {
  id: string;
  name: string;
  /** Map of boneName -> [rxDeg, ryDeg, rzDeg] character-space delta angles */
  bones: Record<string, BonePoseAngles>;
  /** Vertical hips bounce offset in model units */
  hipsOffsetY: number;
  /** Optional per-hand sculpted grip & gesture pose saved with this pose */
  handPoses?: KeyframeHandPoses;
  /** Captured studio 3D thumbnail data URL */
  thumbnailDataUrl?: string;
  createdAt: string;
}

export type HeldHandKind = 'none' | 'right' | 'left' | 'both';

export interface LogicChainStep {
  id: string;
  slot: CustomClipSlot;
  label: string;
  /** Optional specific CustomMotionPreset ID (e.g. Mixamo clip or custom library motion) */
  presetId?: string;
  durationSec: number;
  /** Crossfade blend duration transitioning OUT of this step into the next step (seconds) */
  transitionBlendSec: number;
  /** Optional free-hand wave overlay during this step (respects held-hand rule) */
  waveOverlay?: boolean;
  /** Held hand constraint applied during this step ('none' | 'right' | 'left' | 'both') */
  heldHand?: HeldHandKind;
  /** Play only on upper body so lower-body walk/run stride continues cleanly */
  upperBodyOnly?: boolean;
}

/** Reusable multi-step chained motion sequence saved into a project library */
export interface MotionSequencePreset {
  id: string;
  name: string;
  description: string;
  category: MotionLibraryCategory;
  steps: LogicChainStep[];
  /** If true, sequence loops continuously; if false, plays once then blends back to idle/walk */
  loopSequence?: boolean;
  updatedAt: string;
}

/** Portable JSON motion pack format for exporting/importing curated motion libraries */
export interface MotionPackExport {
  version: 1;
  packName: string;
  exportedAt: string;
  presets: CustomMotionPreset[];
  sequences?: MotionSequencePreset[];
}

export type ContextualMotionTrigger =
  | 'defaultUse'
  | 'nearStump'
  | 'nearTree'
  | 'nearEnemy'
  | 'nearWater'
  | 'fishingCast'
  | 'fishingWait'
  | 'fishingBite'
  | 'fishingReel'
  | 'nearInteractiveProp'
  | 'moving';

export interface ContextualObjectMotionBinding {
  id: string;
  /** Inventory item id (e.g. 'fishing_pole', 'wood_axe') or tool/heldObject key (e.g. 'fishingPole', 'axe') */
  objectKey: string;
  objectLabel: string;
  context: ContextualMotionTrigger;
  slot: CustomClipSlot;
  /** Optional custom or Mixamo preset ID to play for this exact object + context */
  presetId?: string;
  notes?: string;
  updatedAt: string;
}

export type CoreMotionCategoryId =
  | 'anchors_idles'
  | 'locomotion_transitions'
  | 'travel_cycles'
  | 'elevation_obstacles'
  | 'rest_sleep_floor'
  | 'seated_props'
  | 'dialogue_beats'
  | 'reactions_drama'
  | 'social_two_person';

export type CoreMotionStance =
  | 'stand_square'
  | 'stand_weight_l'
  | 'stand_weight_r'
  | 'sit_chair'
  | 'sit_ground'
  | 'lie_back'
  | 'lie_side'
  | 'crouch'
  | 'moving_fwd'
  | 'moving_back'
  | 'hang_ledge'
  | 'airborne'
  | 'floor_prone'
  | 'floor_supine';

export type CoreMotionRootMode = 'in_place' | 'root_motion';
export type CoreMotionMaskCompat = 'full_body' | 'upper_only' | 'additive_head_arms';
export type CoreMotionSourceKind = 'empty' | 'native' | 'mixamo' | 'actorcore' | 'custom';

export interface CoreMotionCategoryMeta {
  id: CoreMotionCategoryId;
  label: string;
  shortLabel: string;
  accent: string;
  description: string;
}

export interface CoreMotionManifestEntry {
  id: string;
  label: string;
  category: CoreMotionCategoryId;
  /** Recommended Mixamo or ActorCore clip archetype name to search for */
  sourceHint: string;
  durationSec: number;
  isLoop: boolean;
  /** Travel/acting clips default to in_place so the path planner drives XZ safely */
  rootMode: CoreMotionRootMode;
  stanceIn: CoreMotionStance;
  stanceOut: CoreMotionStance;
  maskCompatibility: CoreMotionMaskCompat;
  /** 0.0 (drained / slow) to 1.0 (urgent / exaggerated) */
  energyBand: number;
  trimFrames: { in: number; out: number };
  /** Natural-language verbs/adverbs matched by the AI Board Builder & chain planner */
  scriptTags: string[];
  /** Built-in Story/Motion slot fallback so projects work before importing clips */
  nativeFallbackSlot?: CustomClipSlot;
  /** Optional Story motion preset ID fallback (e.g. 'mot_walk', 'mot_sit') */
  nativeFallbackPresetId?: string;
  /** Optional flag marking start/stop/turn clips used automatically when filled */
  isOptionalBridge?: boolean;
  description?: string;
}

export interface CoreMotionSlotBinding {
  sourceKind: Exclude<CoreMotionSourceKind, 'empty'>;
  /** ID of the CustomMotionPreset in project.customMotionLibrary (or native fallback) */
  presetId?: string;
  /** Display name of the imported Mixamo / ActorCore / custom clip */
  sourceLabel?: string;
  durationSec?: number;
  isLoop?: boolean;
  rootMode?: CoreMotionRootMode;
  trimFrames?: { in: number; out: number };
  updatedAt: string;
}

