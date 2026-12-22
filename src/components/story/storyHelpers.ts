import {
  createDefaultStoryCinemaRender,
  type AudioClipMeta,
  type CustomAssetMeta,
  type CustomClipSlot,
  type CustomMotionPreset,
  type EntityKind,
  type LevelEntity,
  type MotionActorTarget,
  type RigBoneRole,
  type StoryAnimationFormatBadge,
  type StoryAspectPresetId,
  type StoryAttachJoint,
  type StoryAttachmentKeyframe,
  type StoryCinemaPresetId,
  type StoryCinemaRenderSettings,
  type StoryFps,
  type StoryHandGesturePresetId,
  type StoryHandPose,
  type StoryInstagramAspectVariant,
  type StoryLookSettings,
  type StoryMotionChainStep,
  type StoryMotionStretchMode,
  type StoryPropPhysicsSettings,
  type StorySkyMoodId,
  type StoryPuppetJointPose,
  type StoryPuppetPartId,
  type StorySceneItem,
  type StorySceneKeyframe,
  type StorySpeechTrackClip,
  type StoryVoiceSourceKind,
} from '../../types/maker';
import {
  autoTimeWords,
  loadSavedLibrary,
  NEUTRAL_MOUTH,
  PHONEME_LIBRARY,
  resolveMouthAt,
  type DialogueWord,
  type MouthShape,
  type Phoneme,
} from '../../three/animation/voiceDirector';
import type { StoryFxCatalogItem } from '../../data/storyFxCatalog';

export type StoryAssetPreviewTarget =
  | {
      kind: 'character';
      id: string;
      name: string;
      subtitle: string;
      actorTarget: MotionActorTarget;
      thumbnail?: string;
      imported?: boolean;
    }
  | {
      kind: 'object';
      id: string;
      name: string;
      subtitle: string;
      customAssetId?: string;
      entityKind?: EntityKind;
      styleTint?: string;
      assetMeta?: CustomAssetMeta;
      thumbnail?: string;
      imported?: boolean;
    }
  | {
      kind: 'animation';
      id: string;
      name: string;
      subtitle: string;
      preset: CustomMotionPreset;
      formatBadge: StoryAnimationFormatBadge;
      sourceAssetId?: string;
      imported?: boolean;
    }
  | {
      kind: 'backdrop';
      id: string;
      name: string;
      subtitle: string;
      backdropId: string;
      swatchTop: string;
      swatchBottom: string;
    }
  | {
      kind: 'audio';
      id: string;
      name: string;
      subtitle: string;
      audioClip: AudioClipMeta;
      imported?: boolean;
    }
  | {
      kind: 'fx';
      id: string;
      name: string;
      subtitle: string;
      fxItem: StoryFxCatalogItem;
    };

export type StoryLightShaftHandleMode = 'whole' | 'target' | 'source';

export type StoryModifyContext =
  | { kind: 'sceneItem'; itemId: string }
  | { kind: 'light'; lightId: string }
  | { kind: 'lightShaft'; shaftId: string }
  | { kind: 'camera'; cameraId: string }
  | { kind: 'asset'; asset: StoryAssetPreviewTarget }
  | { kind: 'motionPreset'; preset: StoryMotionPresetDef }
  | {
      kind: 'viseme';
      visemeId: string;
      expressionId?: string;
      speechClipId?: string;
      wordId?: string;
      chipId?: string;
      characterId?: string;
    }
  | { kind: 'voiceStudio'; mode: StoryVoiceSourceKind; characterId: string }
  | { kind: 'puppetPart'; itemId: string; part: StoryPuppetPartId }
  | { kind: 'motionClip'; itemId: string; stepId: string }
  | { kind: 'keyframe'; itemId: string; keyframeId: string }
  | { kind: 'cameraLookCue'; cueId: string }
  | { kind: 'beat'; beatId: string }
  | { kind: 'animLayer'; itemId: string; layerId: string }
  | { kind: 'storyboardShot'; shotId: string }
  | { kind: 'springBoneChain'; itemId: string; chainId: string }
  | { kind: 'skyAtmosphere' }
  | { kind: 'renderSettings' }
  | null;

export interface StoryMotionPresetDef {
  id: string;
  label: string;
  category: 'Idles' | 'Walks' | 'Runs' | 'Reactions' | 'Gestures';
  slot: CustomClipSlot;
  defaultSpeed: number;
  summary: string;
}

export const STORY_MOTION_PRESETS: StoryMotionPresetDef[] = [
  { id: 'mot_idle', label: 'Balanced Idle', category: 'Idles', slot: 'idle', defaultSpeed: 1.0, summary: 'Relaxed breathing stance' },
  { id: 'mot_sit', label: 'Seated Idle', category: 'Idles', slot: 'sit', defaultSpeed: 0.9, summary: 'Calm seated posture' },
  { id: 'mot_walk', label: 'Casual Walk', category: 'Walks', slot: 'walk', defaultSpeed: 1.0, summary: 'Steady natural stride' },
  { id: 'mot_walk_brisk', label: 'Brisk Walk', category: 'Walks', slot: 'walk', defaultSpeed: 1.3, summary: 'Energetic forward walk' },
  { id: 'mot_run', label: 'Steady Run', category: 'Runs', slot: 'run', defaultSpeed: 1.0, summary: 'Balanced athletic jog' },
  { id: 'mot_sprint', label: 'Fast Sprint', category: 'Runs', slot: 'run', defaultSpeed: 1.45, summary: 'High-tempo sprint cycle' },
  { id: 'mot_jump', label: 'Cheer Jump', category: 'Reactions', slot: 'jump', defaultSpeed: 1.0, summary: 'Upward hop & landing' },
  { id: 'mot_action', label: 'Action Strike', category: 'Reactions', slot: 'attack', defaultSpeed: 1.0, summary: 'Expressive forward lunge' },
  { id: 'mot_wave', label: 'Friendly Wave', category: 'Gestures', slot: 'wave', defaultSpeed: 1.0, summary: 'Open-hand greeting wave' },
  { id: 'mot_talk', label: 'Converse / Talk', category: 'Gestures', slot: 'talk', defaultSpeed: 1.0, summary: 'Conversational hand gestures' },
  { id: 'mot_dance', label: 'Joyful Dance', category: 'Gestures', slot: 'dance', defaultSpeed: 1.0, summary: 'Rhythmic celebration groove' },
];

export interface StoryVisemeDef {
  id: string;
  phonemeId: string;
  label: string;
  examples: string;
  mouthWidth: number; // 0.15..1
  mouthHeight: number; // 0.04..0.9
  roundness: number; // 0..1
}

export const STORY_VISEME_CHART: StoryVisemeDef[] = [
  { id: 'rest', phonemeId: 'rest', label: 'Rest / Neutral', examples: 'Silence', mouthWidth: 0.56, mouthHeight: 0.06, roundness: 0.15 },
  { id: 'ai', phonemeId: 'ai', label: 'A / I', examples: 'Ah, Cat, Bike', mouthWidth: 0.66, mouthHeight: 0.78, roundness: 0.35 },
  { id: 'e', phonemeId: 'e', label: 'E', examples: 'Bed, Yes, Eh', mouthWidth: 0.8, mouthHeight: 0.44, roundness: 0.2 },
  { id: 'ee', phonemeId: 'ee', label: 'EE', examples: 'Feet, Me, See', mouthWidth: 0.9, mouthHeight: 0.24, roundness: 0.12 },
  { id: 'o', phonemeId: 'o', label: 'O', examples: 'Go, Hot, Saw', mouthWidth: 0.42, mouthHeight: 0.68, roundness: 0.9 },
  { id: 'oh', phonemeId: 'oh', label: 'Open O', examples: 'Oh, Open, Wow', mouthWidth: 0.52, mouthHeight: 0.86, roundness: 0.88 },
  { id: 'u', phonemeId: 'u', label: 'U / OO', examples: 'You, Boot, Moon', mouthWidth: 0.26, mouthHeight: 0.44, roundness: 0.95 },
  { id: 'wq', phonemeId: 'wq', label: 'W / Q', examples: 'We, Queen, Wow', mouthWidth: 0.32, mouthHeight: 0.34, roundness: 0.85 },
  { id: 'pur', phonemeId: 'pur', label: 'Pursed', examples: 'Whistle, Who', mouthWidth: 0.2, mouthHeight: 0.26, roundness: 0.98 },
  { id: 'fv', phonemeId: 'fv', label: 'F / V', examples: 'Fish, Very', mouthWidth: 0.6, mouthHeight: 0.16, roundness: 0.1 },
  { id: 'mbp', phonemeId: 'mbp', label: 'M / B / P', examples: 'Mom, Bop, Pup', mouthWidth: 0.58, mouthHeight: 0.03, roundness: 0.05 },
  { id: 'lth', phonemeId: 'lth', label: 'L / TH', examples: 'Lull, Think, The', mouthWidth: 0.62, mouthHeight: 0.32, roundness: 0.2 },
  { id: 'cdg', phonemeId: 'cdg', label: 'S / T / D', examples: 'See, Sit, Dog', mouthWidth: 0.76, mouthHeight: 0.2, roundness: 0.12 },
  { id: 'sh', phonemeId: 'sh', label: 'Ch / Sh / J', examples: 'Ship, Chop, Jam', mouthWidth: 0.48, mouthHeight: 0.36, roundness: 0.7 },
  { id: 'r', phonemeId: 'r', label: 'R', examples: 'Run, Red, Car', mouthWidth: 0.42, mouthHeight: 0.3, roundness: 0.65 },
];

export function phonemeShortBadge(phonemeId: string): string {
  switch (phonemeId) {
    case 'rest':
      return '·';
    case 'ai':
      return 'AH';
    case 'e':
      return 'EH';
    case 'ee':
      return 'EE';
    case 'o':
      return 'O';
    case 'oh':
      return 'OH';
    case 'u':
      return 'OO';
    case 'wq':
      return 'W';
    case 'pur':
      return 'PU';
    case 'fv':
      return 'FV';
    case 'mbp':
      return 'MBP';
    case 'lth':
      return 'LTH';
    case 'cdg':
      return 'ST';
    case 'sh':
      return 'SH';
    case 'r':
      return 'R';
    default:
      return phonemeId.slice(0, 3).toUpperCase();
  }
}

export function getStoryCharacterVoiceKey(character?: StorySceneItem | null): string | undefined {
  if (!character) return undefined;
  if (character.customAssetId) return `asset:${character.customAssetId}`;
  if (character.actorTarget) {
    const t = character.actorTarget;
    if (t.kind === 'customAsset' && t.assetId) return `asset:${t.assetId}`;
    if (t.kind === 'builtInHero') return 'cm:builtInHero';
    if (t.kind === 'standardHumanoid') return `std:${t.category}`;
  }
  return `story:${character.id}`;
}

export function buildCharacterPhonemeLibrary(
  character?: StorySceneItem | null,
  sceneOverrides?: Record<string, Partial<MouthShape>>
): Phoneme[] {
  const charKey = getStoryCharacterVoiceKey(character);
  const saved = loadSavedLibrary(charKey, character?.name);
  const charDefaults = character?.characterVisemeDefaults ?? {};
  return PHONEME_LIBRARY.map((base) => {
    const fromSaved = saved.find((p) => p.id === base.id)?.shape;
    const fromScene = sceneOverrides?.[base.id];
    const fromChar = charDefaults[base.id];
    return {
      ...base,
      shape: {
        ...NEUTRAL_MOUTH,
        ...base.shape,
        ...(fromSaved ?? {}),
        ...(fromChar ?? {}),
        ...(fromScene ?? {}),
      },
    };
  });
}

export interface StoryExpressionDef {
  id: string;
  moodId: string;
  label: string;
}

export const STORY_EXPRESSION_PRESETS: StoryExpressionDef[] = [
  { id: 'neutral', moodId: 'neutral', label: 'Neutral' },
  { id: 'happy', moodId: 'happy', label: 'Happy' },
  { id: 'surprised', moodId: 'surprised', label: 'Surprised' },
  { id: 'angry', moodId: 'mad', label: 'Angry' },
  { id: 'sad', moodId: 'sad', label: 'Sad' },
  { id: 'confused', moodId: 'shy', label: 'Confused' },
  { id: 'smirk', moodId: 'bored', label: 'Smirk' },
  { id: 'excited', moodId: 'excited', label: 'Excited' },
];

export interface StoryPuppetPartDef {
  id: StoryPuppetPartId;
  label: string;
  shortLabel: string;
  role: RigBoneRole;
  oppositeId?: StoryPuppetPartId;
  limitsDeg: {
    rx: [number, number];
    ry: [number, number];
    rz: [number, number];
  };
}

export const STORY_PUPPET_PARTS: StoryPuppetPartDef[] = [
  {
    id: 'head',
    label: 'Head & Skull',
    shortLabel: 'Head',
    role: 'head',
    limitsDeg: { rx: [-50, 50], ry: [-80, 80], rz: [-40, 40] },
  },
  {
    id: 'neck',
    label: 'Neck Joint',
    shortLabel: 'Neck',
    role: 'neck',
    limitsDeg: { rx: [-35, 35], ry: [-55, 55], rz: [-25, 25] },
  },
  {
    id: 'chest',
    label: 'Chest / Upper Torso',
    shortLabel: 'Chest',
    role: 'chest',
    limitsDeg: { rx: [-30, 35], ry: [-45, 45], rz: [-30, 30] },
  },
  {
    id: 'torso',
    label: 'Torso / Spine',
    shortLabel: 'Spine',
    role: 'spine',
    limitsDeg: { rx: [-45, 50], ry: [-55, 55], rz: [-35, 35] },
  },
  {
    id: 'hips',
    label: 'Hips / Pelvis',
    shortLabel: 'Hips',
    role: 'hips',
    limitsDeg: { rx: [-35, 35], ry: [-45, 45], rz: [-25, 25] },
  },
  {
    id: 'leftShoulder',
    label: 'Left Shoulder',
    shortLabel: 'L Clav',
    role: 'leftShoulder',
    oppositeId: 'rightShoulder',
    limitsDeg: { rx: [-45, 45], ry: [-45, 45], rz: [-45, 45] },
  },
  {
    id: 'rightShoulder',
    label: 'Right Shoulder',
    shortLabel: 'R Clav',
    role: 'rightShoulder',
    oppositeId: 'leftShoulder',
    limitsDeg: { rx: [-45, 45], ry: [-45, 45], rz: [-45, 45] },
  },
  {
    id: 'leftArm',
    label: 'Left Upper Arm',
    shortLabel: 'L Arm',
    role: 'leftUpperArm',
    oppositeId: 'rightArm',
    limitsDeg: { rx: [-140, 140], ry: [-100, 100], rz: [-120, 120] },
  },
  {
    id: 'rightArm',
    label: 'Right Upper Arm',
    shortLabel: 'R Arm',
    role: 'rightUpperArm',
    oppositeId: 'leftArm',
    limitsDeg: { rx: [-140, 140], ry: [-100, 100], rz: [-120, 120] },
  },
  {
    id: 'leftLowerArm',
    label: 'Left Forearm / Elbow',
    shortLabel: 'L Forearm',
    role: 'leftLowerArm',
    oppositeId: 'rightLowerArm',
    limitsDeg: { rx: [-145, 45], ry: [-110, 110], rz: [-120, 120] },
  },
  {
    id: 'rightLowerArm',
    label: 'Right Forearm / Elbow',
    shortLabel: 'R Forearm',
    role: 'rightLowerArm',
    oppositeId: 'leftLowerArm',
    limitsDeg: { rx: [-145, 45], ry: [-110, 110], rz: [-120, 120] },
  },
  {
    id: 'leftHand',
    label: 'Left Hand & Wrist',
    shortLabel: 'L Hand',
    role: 'leftHand',
    oppositeId: 'rightHand',
    limitsDeg: { rx: [-85, 85], ry: [-75, 75], rz: [-70, 70] },
  },
  {
    id: 'rightHand',
    label: 'Right Hand & Wrist',
    shortLabel: 'R Hand',
    role: 'rightHand',
    oppositeId: 'leftHand',
    limitsDeg: { rx: [-85, 85], ry: [-75, 75], rz: [-70, 70] },
  },
  {
    id: 'leftLeg',
    label: 'Left Upper Leg (Thigh)',
    shortLabel: 'L Thigh',
    role: 'leftUpperLeg',
    oppositeId: 'rightLeg',
    limitsDeg: { rx: [-120, 90], ry: [-50, 50], rz: [-60, 60] },
  },
  {
    id: 'rightLeg',
    label: 'Right Upper Leg (Thigh)',
    shortLabel: 'R Thigh',
    role: 'rightUpperLeg',
    oppositeId: 'leftLeg',
    limitsDeg: { rx: [-120, 90], ry: [-50, 50], rz: [-60, 60] },
  },
  {
    id: 'leftLowerLeg',
    label: 'Left Lower Leg (Knee)',
    shortLabel: 'L Shin',
    role: 'leftLowerLeg',
    oppositeId: 'rightLowerLeg',
    limitsDeg: { rx: [-15, 145], ry: [-35, 35], rz: [-30, 30] },
  },
  {
    id: 'rightLowerLeg',
    label: 'Right Lower Leg (Knee)',
    shortLabel: 'R Shin',
    role: 'rightLowerLeg',
    oppositeId: 'leftLowerLeg',
    limitsDeg: { rx: [-15, 145], ry: [-35, 35], rz: [-30, 30] },
  },
  {
    id: 'leftFoot',
    label: 'Left Foot & Ankle',
    shortLabel: 'L Foot',
    role: 'leftFoot',
    oppositeId: 'rightFoot',
    limitsDeg: { rx: [-55, 55], ry: [-40, 40], rz: [-45, 45] },
  },
  {
    id: 'rightFoot',
    label: 'Right Foot & Ankle',
    shortLabel: 'R Foot',
    role: 'rightFoot',
    oppositeId: 'leftFoot',
    limitsDeg: { rx: [-55, 55], ry: [-40, 40], rz: [-45, 45] },
  },
];

export const DEFAULT_HAND_POSE: StoryHandPose = {
  preset: 'relaxed',
  wristBendDeg: 0,
  wristRotateDeg: 0,
  fingerBend: 0.2,
  thumbBend: 0.22,
  indexBend: 0.2,
  middleBend: 0.2,
  ringBend: 0.2,
  pinkyBend: 0.2,
  splay: 0,
};

export interface StoryHandGesturePresetDef {
  id: StoryHandGesturePresetId;
  label: string;
  shortLabel: string;
  description: string;
  pose: StoryHandPose;
}

export const STORY_HAND_GESTURE_PRESETS: StoryHandGesturePresetDef[] = [
  {
    id: 'open',
    label: 'Open Palm',
    shortLabel: 'Open',
    description: 'Flat open palm & extended fingers',
    pose: {
      preset: 'open',
      fingerBend: 0,
      thumbBend: 0,
      indexBend: 0,
      middleBend: 0,
      ringBend: 0,
      pinkyBend: 0,
      splay: 0.15,
    },
  },
  {
    id: 'relaxed',
    label: 'Relaxed',
    shortLabel: 'Relaxed',
    description: 'Natural gentle curvature for idle & walking',
    pose: {
      preset: 'relaxed',
      fingerBend: 0.2,
      thumbBend: 0.22,
      indexBend: 0.2,
      middleBend: 0.2,
      ringBend: 0.2,
      pinkyBend: 0.2,
      splay: 0,
    },
  },
  {
    id: 'grip',
    label: 'Grip Prop',
    shortLabel: 'Grip',
    description: 'Formed grip around weapon or tool handle',
    pose: {
      preset: 'grip',
      fingerBend: 0.78,
      thumbBend: 0.78,
      indexBend: 0.78,
      middleBend: 0.78,
      ringBend: 0.78,
      pinkyBend: 0.78,
      splay: -0.05,
    },
  },
  {
    id: 'fist',
    label: 'Fist',
    shortLabel: 'Fist',
    description: 'Tight clenched fist with thumb locked across fingers',
    pose: {
      preset: 'fist',
      fingerBend: 1.0,
      thumbBend: 1.0,
      indexBend: 1.0,
      middleBend: 1.0,
      ringBend: 1.0,
      pinkyBend: 1.0,
      splay: -0.1,
    },
  },
  {
    id: 'thumbsUp',
    label: 'Thumbs Up',
    shortLabel: 'Thumbs Up',
    description: 'Curled fingers with thumb extended up',
    pose: {
      preset: 'thumbsUp',
      fingerBend: 1.0,
      thumbBend: 0,
      indexBend: 1.0,
      middleBend: 1.0,
      ringBend: 1.0,
      pinkyBend: 1.0,
      splay: 0,
    },
  },
  {
    id: 'point',
    label: 'Point',
    shortLabel: 'Point',
    description: 'Index extended forward, other fingers curled',
    pose: {
      preset: 'point',
      fingerBend: 0.95,
      thumbBend: 0.7,
      indexBend: 0,
      middleBend: 0.98,
      ringBend: 0.98,
      pinkyBend: 0.98,
      splay: 0,
    },
  },
];

export const EMPTY_PUPPET_JOINT_POSE: StoryPuppetJointPose = {
  rxDeg: 0,
  ryDeg: 0,
  rzDeg: 0,
  offsetX: 0,
  offsetY: 0,
  offsetZ: 0,
};

export const STORY_ATTACH_JOINTS: {
  id: StoryAttachJoint;
  label: string;
  shortLabel: string;
  role?: RigBoneRole;
  defaultOffset?: [number, number, number];
}[] = [
  { id: 'rightHand', label: 'Right Hand (Grip)', shortLabel: 'R. Hand', role: 'rightHand', defaultOffset: [0, 0, 0] },
  { id: 'leftHand', label: 'Left Hand (Grip)', shortLabel: 'L. Hand', role: 'leftHand', defaultOffset: [0, 0, 0] },
  { id: 'head', label: 'Head / Crown', shortLabel: 'Head', role: 'head', defaultOffset: [0, 0.14, 0] },
  { id: 'neck', label: 'Neck / Collar', shortLabel: 'Neck', role: 'neck', defaultOffset: [0, 0, 0.04] },
  { id: 'back', label: 'Back (Pack / Cape)', shortLabel: 'Back', role: 'chest', defaultOffset: [0, 0.02, -0.18] },
  { id: 'torso', label: 'Chest / Front Torso', shortLabel: 'Chest', role: 'chest', defaultOffset: [0, 0, 0.14] },
  { id: 'hips', label: 'Waist / Hips', shortLabel: 'Waist', role: 'hips', defaultOffset: [0.16, 0, 0.04] },
  { id: 'rightShoulder', label: 'Right Shoulder', shortLabel: 'R. Shoulder', role: 'rightShoulder', defaultOffset: [0, 0.08, 0] },
  { id: 'leftShoulder', label: 'Left Shoulder', shortLabel: 'L. Shoulder', role: 'leftShoulder', defaultOffset: [0, 0.08, 0] },
  { id: 'rightArm', label: 'Right Forearm / Wrist', shortLabel: 'R. Arm', role: 'rightLowerArm', defaultOffset: [0, 0, 0] },
  { id: 'leftArm', label: 'Left Forearm / Wrist', shortLabel: 'L. Arm', role: 'leftLowerArm', defaultOffset: [0, 0, 0] },
  { id: 'rightLeg', label: 'Right Thigh / Leg', shortLabel: 'R. Leg', role: 'rightUpperLeg', defaultOffset: [0.08, 0, 0] },
  { id: 'leftLeg', label: 'Left Thigh / Leg', shortLabel: 'L. Leg', role: 'leftUpperLeg', defaultOffset: [-0.08, 0, 0] },
  { id: 'rightFoot', label: 'Right Foot / Ankle', shortLabel: 'R. Foot', role: 'rightFoot', defaultOffset: [0, 0, 0] },
  { id: 'leftFoot', label: 'Left Foot / Ankle', shortLabel: 'L. Foot', role: 'leftFoot', defaultOffset: [0, 0, 0] },
  { id: 'root', label: 'Character Root', shortLabel: 'Root', defaultOffset: [0, 0, 0] },
];

export interface EvaluatedItemAttachment {
  parentItemId: string | null;
  attachJoint: StoryAttachJoint;
  localPosition?: [number, number, number];
  localRotationDeg?: [number, number, number];
  scale?: [number, number, number];
  activeKey: StoryAttachmentKeyframe | null;
  isKeyed: boolean;
}

/**
 * Resolves whether an object is attached to a character bone or free in world space
 * at a given normalized playhead time, supporting timeline-keyframed Attach & Detach.
 */
export function evaluateItemAttachmentAtTime(
  item: StorySceneItem,
  timeNorm: number
): EvaluatedItemAttachment {
  const keys = item.attachmentKeys;
  if (keys && keys.length > 0) {
    const sorted = [...keys].sort((a, b) => a.time - b.time);
    let active: StoryAttachmentKeyframe | null = null;
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].time <= timeNorm + 0.0005) {
        active = sorted[i];
      } else {
        break;
      }
    }
    if (active) {
      return {
        parentItemId: active.parentItemId ?? null,
        attachJoint: active.attachJoint ?? item.attachJoint ?? 'rightHand',
        localPosition: active.localPosition,
        localRotationDeg: active.localRotationDeg,
        scale: active.scale,
        activeKey: active,
        isKeyed: true,
      };
    }
    // Before the first attachment keyframe: if the first key is an Attach, item starts detached in world space
    const first = sorted[0];
    if (first.parentItemId) {
      return {
        parentItemId: null,
        attachJoint: item.attachJoint ?? 'rightHand',
        activeKey: null,
        isKeyed: true,
      };
    }
    return {
      parentItemId: item.parentItemId ?? null,
      attachJoint: item.attachJoint ?? 'rightHand',
      activeKey: null,
      isKeyed: true,
    };
  }

  return {
    parentItemId: item.parentItemId ?? null,
    attachJoint: item.attachJoint ?? 'rightHand',
    activeKey: null,
    isKeyed: false,
  };
}

export interface StoryLookPresetDef {
  id: string;
  label: string;
  summary: string;
  swatchA: string;
  swatchB: string;
  patch: Partial<StoryLookSettings>;
  keyColor: string;
  keyIntensity: number;
}

export const STORY_LOOK_PRESETS: StoryLookPresetDef[] = [
  {
    id: 'studioNeutral',
    label: 'Studio Neutral',
    summary: 'Clean emerald dark stage',
    swatchA: '#0A1F13',
    swatchB: '#E7D26A',
    keyColor: '#FFF6E3',
    keyIntensity: 1.75,
    patch: {
      sunAngleDeg: 42,
      exposure: 1.0,
      ambientFill: 0.95,
      fogDensity: 0.0,
      fogColor: '#0A1F13',
      skyColor: '#0A1F13',
      contrast: 1.0,
      godRaysEnabled: false,
      godRaysIntensity: 0.45,
      bloomEnabled: true,
      bloomIntensity: 0.32,
      vignetteEnabled: false,
    },
  },
  {
    id: 'daylight',
    label: 'Daylight',
    summary: 'Crisp sunlit sky & fill',
    swatchA: '#5FA7D8',
    swatchB: '#FFF2C6',
    keyColor: '#FFFDF4',
    keyIntensity: 2.15,
    patch: {
      sunAngleDeg: 58,
      exposure: 1.15,
      ambientFill: 1.25,
      fogDensity: 0.14,
      fogColor: '#9ED0EC',
      skyColor: '#3E7CA6',
      contrast: 1.02,
      godRaysEnabled: false,
      godRaysIntensity: 0.55,
      bloomEnabled: true,
      bloomIntensity: 0.36,
      vignetteEnabled: false,
    },
  },
  {
    id: 'forestGlade',
    label: 'Forest Glade',
    summary: 'Volumetric sunset shafts & mist',
    swatchA: '#1D422A',
    swatchB: '#F8B86A',
    keyColor: '#FFD396',
    keyIntensity: 2.25,
    patch: {
      sunAngleDeg: 24,
      exposure: 1.08,
      ambientFill: 0.92,
      fogDensity: 0.28,
      fogColor: '#584B3C',
      skyColor: '#253328',
      backdropId: 'forestClearing',
      contrast: 1.1,
      godRaysEnabled: true,
      godRaysIntensity: 0.92,
      bloomEnabled: true,
      bloomIntensity: 0.44,
      vignetteEnabled: true,
    },
  },
  {
    id: 'goldenHour',
    label: 'Golden Hour',
    summary: 'Warm low sunset rim glow',
    swatchA: '#3B2330',
    swatchB: '#F59E0B',
    keyColor: '#FFB86B',
    keyIntensity: 2.05,
    patch: {
      sunAngleDeg: 18,
      exposure: 1.08,
      ambientFill: 0.85,
      fogDensity: 0.24,
      fogColor: '#693B2A',
      skyColor: '#2B1A24',
      contrast: 1.15,
      godRaysEnabled: true,
      godRaysIntensity: 0.68,
      bloomEnabled: true,
      bloomIntensity: 0.42,
      vignetteEnabled: true,
    },
  },
  {
    id: 'overcast',
    label: 'Overcast',
    summary: 'Diffused soft cool shadows',
    swatchA: '#3E4F59',
    swatchB: '#B8C9D1',
    keyColor: '#DCE8EF',
    keyIntensity: 1.15,
    patch: {
      sunAngleDeg: 75,
      exposure: 0.95,
      ambientFill: 1.35,
      fogDensity: 0.3,
      fogColor: '#4E626E',
      skyColor: '#33434D',
      contrast: 0.86,
      godRaysEnabled: false,
      godRaysIntensity: 0.3,
      bloomEnabled: false,
      bloomIntensity: 0.2,
      vignetteEnabled: false,
    },
  },
  {
    id: 'dramatic',
    label: 'Dramatic',
    summary: 'Deep contrast spotlight mood',
    swatchA: '#081018',
    swatchB: '#F3C454',
    keyColor: '#FFE2A8',
    keyIntensity: 2.4,
    patch: {
      sunAngleDeg: 128,
      exposure: 0.88,
      ambientFill: 0.38,
      fogDensity: 0.34,
      fogColor: '#0A131C',
      skyColor: '#070E14',
      contrast: 1.32,
      godRaysEnabled: true,
      godRaysIntensity: 0.78,
      bloomEnabled: true,
      bloomIntensity: 0.48,
      vignetteEnabled: true,
    },
  },
  {
    id: 'woodlandMiniature',
    label: 'Woodland Film',
    summary: 'Gruffalo-style warm shafts, GI & deep moss shadows',
    swatchA: '#1B3A26',
    swatchB: '#F2C166',
    keyColor: '#FFE0A6',
    keyIntensity: 2.25,
    patch: {
      sunAngleDeg: 28,
      exposure: 1.05,
      ambientFill: 0.88,
      fogDensity: 0.24,
      fogColor: '#485240',
      skyColor: '#1E3124',
      contrast: 1.08,
      godRaysEnabled: true,
      godRaysIntensity: 0.88,
      bloomEnabled: true,
      bloomIntensity: 0.36,
      vignetteEnabled: true,
    },
  },
  {
    id: 'pixarWarmRim',
    label: 'Pixar Warm Rim',
    summary: 'Golden silhouette kicker, bounced GI & crisp cinema grade',
    swatchA: '#1D4ED8',
    swatchB: '#FBBF24',
    keyColor: '#FFF0CE',
    keyIntensity: 2.15,
    patch: {
      sunAngleDeg: 38,
      exposure: 1.06,
      ambientFill: 1.05,
      fogDensity: 0.1,
      fogColor: '#2B4258',
      skyColor: '#1B314A',
      contrast: 1.06,
      godRaysEnabled: false,
      godRaysIntensity: 0.45,
      bloomEnabled: true,
      bloomIntensity: 0.3,
      vignetteEnabled: true,
    },
  },
];

export interface StorySkyMoodDef {
  id: StorySkyMoodId;
  label: string;
  zenithColor: string;
  midColor: string;
  horizonColor: string;
  cloudColor: string;
  warmGlow: number;
  nightFactor: number;
  sunVisible: boolean;
  defaultCloudDensity: number;
  defaultStormClouds: boolean;
  defaultStormIntensity: number;
}

export const STORY_SKY_MOOD_PRESETS: StorySkyMoodDef[] = [
  {
    id: 'studio',
    label: 'Studio Stage',
    zenithColor: '#091A10',
    midColor: '#143020',
    horizonColor: '#1E402B',
    cloudColor: '#DCE8DF',
    warmGlow: 0.2,
    nightFactor: 0.15,
    sunVisible: false,
    defaultCloudDensity: 0.28,
    defaultStormClouds: false,
    defaultStormIntensity: 0,
  },
  {
    id: 'clear',
    label: 'Clear Day',
    zenithColor: '#2563A6',
    midColor: '#66A8DC',
    horizonColor: '#C4E4F7',
    cloudColor: '#FFFDF8',
    warmGlow: 0.35,
    nightFactor: 0,
    sunVisible: true,
    defaultCloudDensity: 0.46,
    defaultStormClouds: false,
    defaultStormIntensity: 0,
  },
  {
    id: 'golden',
    label: 'Golden Hour',
    zenithColor: '#354973',
    midColor: '#AD6E5C',
    horizonColor: '#F3B469',
    cloudColor: '#FFE4BF',
    warmGlow: 0.92,
    nightFactor: 0.08,
    sunVisible: true,
    defaultCloudDensity: 0.52,
    defaultStormClouds: false,
    defaultStormIntensity: 0,
  },
  {
    id: 'dusk',
    label: 'Twilight Dusk',
    zenithColor: '#161D3B',
    midColor: '#4E3761',
    horizonColor: '#CE7963',
    cloudColor: '#E8A99A',
    warmGlow: 0.72,
    nightFactor: 0.48,
    sunVisible: true,
    defaultCloudDensity: 0.56,
    defaultStormClouds: false,
    defaultStormIntensity: 0,
  },
  {
    id: 'night',
    label: 'Starry Night',
    zenithColor: '#050914',
    midColor: '#0D1933',
    horizonColor: '#1D3254',
    cloudColor: '#4A5F82',
    warmGlow: 0.08,
    nightFactor: 0.95,
    sunVisible: false,
    defaultCloudDensity: 0.38,
    defaultStormClouds: false,
    defaultStormIntensity: 0,
  },
  {
    id: 'mist',
    label: 'Misty Glade',
    zenithColor: '#33534A',
    midColor: '#66877C',
    horizonColor: '#B5CFC2',
    cloudColor: '#E6F0EA',
    warmGlow: 0.42,
    nightFactor: 0.05,
    sunVisible: true,
    defaultCloudDensity: 0.72,
    defaultStormClouds: false,
    defaultStormIntensity: 0,
  },
  {
    id: 'storm',
    label: 'Storm Overcast',
    zenithColor: '#1B2432',
    midColor: '#334154',
    horizonColor: '#5B6A7D',
    cloudColor: '#768496',
    warmGlow: 0.1,
    nightFactor: 0.32,
    sunVisible: false,
    defaultCloudDensity: 0.88,
    defaultStormClouds: true,
    defaultStormIntensity: 0.82,
  },
];

export const STORY_BACKDROPS: {
  id: string;
  name: string;
  subtitle: string;
  swatchTop: string;
  swatchBottom: string;
  skyColor: string;
  groundColor: string;
  worldImported?: boolean;
}[] = [
  {
    id: 'darkStudio',
    name: 'Dark Emerald Stage',
    subtitle: 'Clean blank grid stage',
    swatchTop: '#0A1F13',
    swatchBottom: '#133722',
    skyColor: '#0A1F13',
    groundColor: '#0E2819',
    worldImported: false,
  },
  {
    id: 'worldIsland',
    name: 'Built World Island',
    subtitle: 'Loads your World tab terrain',
    swatchTop: '#4A90B8',
    swatchBottom: '#2BB673',
    skyColor: '#1E4D6B',
    groundColor: '#255234',
    worldImported: true,
  },
  {
    id: 'forestClearing',
    name: 'Forest Clearing',
    subtitle: 'Mossy woodland floor & canopy tone',
    swatchTop: '#163526',
    swatchBottom: '#295838',
    skyColor: '#132B1E',
    groundColor: '#21452B',
    worldImported: false,
  },
  {
    id: 'stoneCourtyard',
    name: 'Stone Courtyard',
    subtitle: 'Warm slate rehearsal floor',
    swatchTop: '#262F38',
    swatchBottom: '#49535E',
    skyColor: '#1F2730',
    groundColor: '#3A434D',
    worldImported: false,
  },
  {
    id: 'warmCyclorama',
    name: 'Warm Cyclorama',
    subtitle: 'Soft amber portrait studio',
    swatchTop: '#2A2118',
    swatchBottom: '#59422C',
    skyColor: '#241B14',
    groundColor: '#3D2E20',
    worldImported: false,
  },
];

export type StoryCameraFramingPreset =
  | 'establishing'
  | 'wide'
  | 'medium'
  | 'mcu'
  | 'closeup'
  | 'extremeCloseup'
  | 'lowAngle';

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function formatFrameTimecode(
  timeNorm: number,
  durationSec: number,
  fps: StoryFps
): string {
  const clamped = clampNum(timeNorm, 0, 1);
  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const frame = Math.min(totalFrames, Math.round(clamped * totalFrames));
  const sec = clamped * durationSec;
  return `F${String(frame).padStart(4, '0')} · ${sec.toFixed(2)}s`;
}

export function resolveMotionChainSpans(
  chain: StoryMotionChainStep[]
): { step: StoryMotionChainStep; startTime: number; durationNorm: number }[] {
  if (chain.length === 0) return [];
  const defaultLen = Math.max(0.1, Math.min(0.35, 1 / Math.max(2, chain.length)));
  let cursor = 0;
  return chain.map((step) => {
    const startTime =
      typeof step.startTime === 'number'
        ? clampNum(step.startTime, 0, 0.96)
        : clampNum(cursor, 0, 0.96);
    const durationNorm =
      typeof step.durationNorm === 'number'
        ? clampNum(step.durationNorm, 0.04, 1 - startTime)
        : clampNum(defaultLen, 0.04, 1 - startTime);
    cursor = Math.min(0.96, startTime + durationNorm);
    return { step, startTime, durationNorm };
  });
}

export function evaluateItemTransformAtTime(
  item: StorySceneItem,
  timeNorm: number
): {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
} {
  const kfs = (item.keyframes ?? []).filter((k) => !k.kind || k.kind === 'transform');
  if (kfs.length === 0) {
    return {
      position: item.position,
      rotationDeg: item.rotationDeg,
      scale: item.scale,
    };
  }
  const sorted = [...kfs].sort((a, b) => a.time - b.time);
  if (timeNorm <= sorted[0].time || sorted.length === 1) {
    return {
      position: sorted[0].position,
      rotationDeg: sorted[0].rotationDeg,
      scale: sorted[0].scale,
    };
  }
  const last = sorted[sorted.length - 1];
  if (timeNorm >= last.time) {
    return {
      position: last.position,
      rotationDeg: last.rotationDeg,
      scale: last.scale,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (timeNorm >= k0.time && timeNorm <= k1.time) {
      if (k0.holdPose) {
        return {
          position: k0.position,
          rotationDeg: k0.rotationDeg,
          scale: k0.scale,
        };
      }
      const span = Math.max(1e-4, k1.time - k0.time);
      const u = (timeNorm - k0.time) / span;
      return {
        position: lerpVec3(k0.position, k1.position, u),
        rotationDeg: lerpVec3(k0.rotationDeg, k1.rotationDeg, u),
        scale: lerpVec3(k0.scale, k1.scale, u),
      };
    }
  }
  return {
    position: item.position,
    rotationDeg: item.rotationDeg,
    scale: item.scale,
  };
}

export function evaluateCharacterMotionAndFaceAtTime(
  item: StorySceneItem,
  timeNorm: number
): {
  slot: StorySceneItem['animSlot'];
  speed: number;
  mirror: boolean;
  holdPose: boolean;
  activeStep: StoryMotionChainStep | null;
  expressionId: string;
  visemeId: string;
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
} {
  const spans = resolveMotionChainSpans(item.motionChain ?? []);
  const activeSpan = spans.find(
    (s) => timeNorm >= s.startTime && timeNorm <= s.startTime + s.durationNorm
  );

  // Check face / pose keyframes up to current playhead
  const sortedKfs = [...(item.keyframes ?? [])].sort((a, b) => a.time - b.time);
  let expressionId = item.expressionId ?? 'neutral';
  let visemeId = item.visemeId ?? 'rest';
  let puppetPose = item.puppetPose;
  let handPoses = item.handPoses;

  const faceKfs = sortedKfs.filter((k) => k.kind === 'face' || k.expressionId || k.visemeId);
  for (const fk of faceKfs) {
    if (fk.time <= timeNorm + 1e-4) {
      if (fk.expressionId) expressionId = fk.expressionId;
      if (fk.visemeId) visemeId = fk.visemeId;
    }
  }

  const handKfs = sortedKfs.filter((k) => k.handPoses);
  for (const hk of handKfs) {
    if (hk.time <= timeNorm + 1e-4) {
      if (hk.handPoses) handPoses = hk.handPoses;
    }
  }

  const poseKfs = sortedKfs.filter((k) => k.puppetPose);
  if (poseKfs.length === 1) {
    puppetPose = poseKfs[0].puppetPose;
  } else if (poseKfs.length > 1) {
    // Interpolate nearest pose keyframes if item has timeline pose keys
    let k0 = poseKfs[0];
    let k1 = poseKfs[poseKfs.length - 1];
    if (timeNorm <= k0.time) {
      puppetPose = k0.puppetPose;
    } else if (timeNorm >= k1.time) {
      puppetPose = k1.puppetPose;
    } else {
      for (let i = 0; i < poseKfs.length - 1; i++) {
        if (timeNorm >= poseKfs[i].time && timeNorm <= poseKfs[i + 1].time) {
          k0 = poseKfs[i];
          k1 = poseKfs[i + 1];
          break;
        }
      }
      if (k0.holdPose) {
        puppetPose = k0.puppetPose;
      } else {
        const span = Math.max(1e-4, k1.time - k0.time);
        const u = (timeNorm - k0.time) / span;
        const blended: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> = {};
        for (const p of STORY_PUPPET_PARTS) {
          const a = k0.puppetPose?.[p.id];
          const b = k1.puppetPose?.[p.id];
          if (!a && !b) continue;
          const pa = a ?? EMPTY_PUPPET_JOINT_POSE;
          const pb = b ?? EMPTY_PUPPET_JOINT_POSE;
          blended[p.id] = {
            rxDeg: pa.rxDeg + (pb.rxDeg - pa.rxDeg) * u,
            ryDeg: pa.ryDeg + (pb.ryDeg - pa.ryDeg) * u,
            rzDeg: pa.rzDeg + (pb.rzDeg - pa.rzDeg) * u,
            offsetX: pa.offsetX + (pb.offsetX - pa.offsetX) * u,
            offsetY: pa.offsetY + (pb.offsetY - pa.offsetY) * u,
            offsetZ: pa.offsetZ + (pb.offsetZ - pa.offsetZ) * u,
          };
        }
        puppetPose = blended;
      }
    }
  }

  return {
    slot: activeSpan ? activeSpan.step.slot : item.animSlot,
    speed: activeSpan ? activeSpan.step.speed : item.animSpeed,
    mirror: activeSpan ? activeSpan.step.mirror : Boolean(item.animMirror),
    holdPose: Boolean(activeSpan?.step.holdPose),
    activeStep: activeSpan?.step ?? null,
    expressionId,
    visemeId,
    puppetPose,
    handPoses,
  };
}

export interface BakePropPhysicsOptions {
  startPosition?: [number, number, number];
  startRotationDeg?: [number, number, number];
  startScale?: [number, number, number];
  /** Ground height sampler for accurate bounce on sculpted worlds (defaults to y = 0) */
  sampleGroundY?: (x: number, z: number, currentY: number) => number;
  /** Forward unit direction [x, z] in world space (e.g. character's facing when throwing) */
  forwardXZ?: [number, number];
}

export function bakePropPhysicsKeyframes(
  item: StorySceneItem,
  physics: StoryPropPhysicsSettings,
  startNorm: number,
  durationSec: number,
  makeId: () => string,
  options?: BakePropPhysicsOptions
): StorySceneKeyframe[] {
  const safeStart = clampNum(startNorm, 0, 0.94);
  const remainingSec = Math.max(0.4, durationSec * (1 - safeStart));
  const simDur = Math.min(4.2, remainingSec);
  const steps = Math.max(14, Math.min(36, Math.round(simDur * 10)));
  const dt = simDur / steps;
  const gravity = -9.81 * clampNum(physics.gravityScale, 0, 3);
  const bounce = clampNum(physics.bounciness, 0, 0.92);
  const friction = clampNum(physics.friction, 0, 1);
  const throwSpeed = clampNum(physics.throwSpeed ?? 0, 0, 14);
  const throwAngleRad = (clampNum(physics.throwAngleDeg ?? 28, -45, 80) * Math.PI) / 180;
  const throwYawRad = (clampNum(physics.throwYawDeg ?? 0, -180, 180) * Math.PI) / 180;
  const spinRate = clampNum(physics.spinRate ?? (throwSpeed > 0.2 ? 150 : 65), 0, 360);

  const basePos = options?.startPosition ?? item.position;
  const baseRot = options?.startRotationDeg ?? item.rotationDeg;
  const baseScale = options?.startScale ?? item.scale;
  const groundAt = options?.sampleGroundY ?? (() => 0);

  let x = basePos[0];
  let z = basePos[2];
  const initialGround = groundAt(x, z, basePos[1] + 1);
  // If user didn't pass an elevated hand/world start position and prop is resting flat on ground with no throw speed, lift gently for drop test
  let y =
    options?.startPosition || throwSpeed > 0.1 || basePos[1] > initialGround + 0.12
      ? basePos[1]
      : initialGround + 1.4;

  // Compute world horizontal launch direction from forwardXZ rotated by throwYawRad
  const fx0 = options?.forwardXZ?.[0] ?? 0;
  const fz0 = options?.forwardXZ?.[1] ?? 1;
  const fLen = Math.hypot(fx0, fz0) || 1;
  const ufx = fx0 / fLen;
  const ufz = fz0 / fLen;
  const cosY = Math.cos(throwYawRad);
  const sinY = Math.sin(throwYawRad);
  const dirX = ufx * cosY + ufz * sinY;
  const dirZ = -ufx * sinY + ufz * cosY;

  const horizSpeed = throwSpeed * Math.cos(throwAngleRad);
  let vx = throwSpeed > 0.02 ? dirX * horizSpeed : 0.12;
  let vy = throwSpeed > 0.02 ? throwSpeed * Math.sin(throwAngleRad) : 0;
  let vz = throwSpeed > 0.02 ? dirZ * horizSpeed : 0.06;

  let rx = baseRot[0];
  let ry = baseRot[1];
  let rz = baseRot[2];
  let curSpin = spinRate;

  const out: StorySceneKeyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const tNorm = clampNum(safeStart + (i * dt) / Math.max(0.5, durationSec), 0, 1);
    out.push({
      id: makeId(),
      time: Number(tNorm.toFixed(4)),
      kind: 'transform',
      position: [Number(x.toFixed(3)), Number(y.toFixed(3)), Number(z.toFixed(3))],
      rotationDeg: [Number(rx.toFixed(1)), Number(ry.toFixed(1)), Number(rz.toFixed(1))],
      scale: [...baseScale] as [number, number, number],
    });

    // Sub-step integration (4 substeps per keyframe for crisp, accurate arcs and bounces)
    const subDt = dt / 4;
    for (let s = 0; s < 4; s++) {
      vy += gravity * subDt;
      x += vx * subDt;
      y += vy * subDt;
      z += vz * subDt;
      rx += curSpin * subDt;
      rz += curSpin * 0.55 * subDt;

      const gY = groundAt(x, z, y + 0.5);
      if (y <= gY) {
        y = gY;
        if (Math.abs(vy) > 0.35 && bounce > 0.02) {
          vy = -vy * bounce;
        } else {
          vy = 0;
        }
        const damp = Math.max(0.12, 1 - friction * 0.65);
        vx *= damp;
        vz *= damp;
        curSpin *= Math.max(0.1, 1 - friction * 0.72);
        if (Math.hypot(vx, vz) < 0.06 && Math.abs(vy) < 0.06) {
          vx = 0;
          vz = 0;
          curSpin = 0;
        }
      }
    }
  }
  return out;
}

export function smoothKeyframesPath(
  keyframes: StorySceneKeyframe[],
  strength: number
): StorySceneKeyframe[] {
  const s = clampNum(strength, 0, 1);
  if (keyframes.length < 3 || s <= 0.01) return keyframes;
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  return sorted.map((kf, i) => {
    if (i === 0 || i === sorted.length - 1) return kf;
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const avgPos: [number, number, number] = [
      (prev.position[0] + kf.position[0] + next.position[0]) / 3,
      (prev.position[1] + kf.position[1] + next.position[1]) / 3,
      (prev.position[2] + kf.position[2] + next.position[2]) / 3,
    ];
    const avgRot: [number, number, number] = [
      (prev.rotationDeg[0] + kf.rotationDeg[0] + next.rotationDeg[0]) / 3,
      (prev.rotationDeg[1] + kf.rotationDeg[1] + next.rotationDeg[1]) / 3,
      (prev.rotationDeg[2] + kf.rotationDeg[2] + next.rotationDeg[2]) / 3,
    ];
    return {
      ...kf,
      position: lerpVec3(kf.position, avgPos, s).map((n) => Number(n.toFixed(2))) as [
        number,
        number,
        number,
      ],
      rotationDeg: lerpVec3(kf.rotationDeg, avgRot, s).map((n) => Number(n.toFixed(1))) as [
        number,
        number,
        number,
      ],
    };
  });
}

export function makeStoryPreviewLevelEntity(
  id: string,
  name: string,
  entityKind: EntityKind,
  styleTint?: string
): LevelEntity {
  return {
    id,
    kind: entityKind,
    name,
    position: { x: 0.5, y: 0.5 },
    rotation: 0,
    scale: 1,
    isBoss: false,
    brain: 'stationary',
    health: 1,
    speed: 0,
    damage: 0,
    loot: '',
    puzzleType: 'none',
    dialogue: '',
    platformPreset: 'stoneLift',
    platformMotion: 'slide',
    platformSpeed: 1,
    platformWait: 0,
    platformRunning: false,
    conversation: [],
    notes: '',
    cards: [],
    styleTint: styleTint ?? '#F3C454',
  };
}

export function buildQuickSceneObjectDefaults(): {
  id: string;
  name: string;
  subtitle: string;
  entityKind: EntityKind;
  styleTint: string;
}[] {
  return [
    {
      id: 'obj_treasure_chest',
      name: 'Treasure Chest',
      subtitle: 'Interactive Prop · Chest',
      entityKind: 'treasure',
      styleTint: '#D99B26',
    },
    {
      id: 'obj_oak_tree',
      name: 'Storybook Tree',
      subtitle: 'Scenery · Foliage Prop',
      entityKind: 'scenery',
      styleTint: '#2BB673',
    },
    {
      id: 'obj_stone_pillar',
      name: 'Stone Pillar',
      subtitle: 'Architecture · Prop',
      entityKind: 'prop',
      styleTint: '#8FA597',
    },
    {
      id: 'obj_gold_coin',
      name: 'Gold Coin',
      subtitle: 'Hand Prop · Pickup',
      entityKind: 'pickup',
      styleTint: '#F3C454',
    },
    {
      id: 'obj_lantern_light',
      name: 'Lantern Beacon',
      subtitle: 'Stage Prop · Light',
      entityKind: 'light',
      styleTint: '#F59E0B',
    },
    {
      id: 'obj_wooden_sign',
      name: 'Wooden Signpost',
      subtitle: 'Scene Prop · Sign',
      entityKind: 'sign',
      styleTint: '#B7793F',
    },
  ];
}

export interface StoryDialoguePerformanceTrack {
  words: DialogueWord[];
  durationSec: number;
  hasQuestion: boolean;
  hasExclamation: boolean;
}

export function estimateDialogueDurationSec(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 0;
  return clampNum(Math.max(1.1, words.length * 0.36 + 0.35), 1.0, 24);
}

export function buildDialoguePerformanceTrack(
  text: string,
  durationSec?: number,
  audioEnv?: Float32Array | null
): StoryDialoguePerformanceTrack {
  const clean = text.trim();
  if (!clean) {
    return {
      words: [],
      durationSec: 0,
      hasQuestion: false,
      hasExclamation: false,
    };
  }
  const dur = Math.max(0.6, durationSec ?? estimateDialogueDurationSec(clean));
  const words = autoTimeWords(clean, [[0, dur]], dur, audioEnv);
  return {
    words,
    durationSec: dur,
    hasQuestion: /\?\s*$/.test(clean) || clean.includes('?'),
    hasExclamation: /!\s*$/.test(clean) || clean.includes('!'),
  };
}

export function evaluateDialoguePerformanceAtSec(
  track: StoryDialoguePerformanceTrack,
  localSec: number,
  audioEnv?: Float32Array | null,
  customVisemeOverrides?: Record<string, Partial<MouthShape>>
): {
  speaking: boolean;
  mouth: MouthShape;
  energy: number;
  headPitchMod: number;
  headYawMod: number;
  headRollMod: number;
  browRaiseMod: number;
} {
  if (track.words.length === 0 || localSec < 0 || localSec > track.durationSec + 0.15) {
    return {
      speaking: false,
      mouth: NEUTRAL_MOUTH,
      energy: 0,
      headPitchMod: 0,
      headYawMod: 0,
      headRollMod: 0,
      browRaiseMod: 0,
    };
  }
  const res = resolveMouthAt(track.words, localSec);
  const mouth: MouthShape = customVisemeOverrides?.rest
    ? { ...res.shape }
    : res.shape;

  // Compute syllable/audio energy (0..1)
  let envSample = 0;
  if (audioEnv && audioEnv.length > 0 && track.durationSec > 0.05) {
    const idx = Math.min(
      audioEnv.length - 1,
      Math.max(0, Math.floor((localSec / track.durationSec) * audioEnv.length))
    );
    envSample = clampNum(audioEnv[idx] ?? 0, 0, 1);
  }
  const mouthOpenEnergy = clampNum(
    (mouth.openAh ?? 0) * 0.65 + (mouth.wideEe ?? 0) * 0.25 + (mouth.roundOo ?? 0) * 0.3,
    0,
    1
  );
  const energy = res.speaking ? Math.max(mouthOpenEnergy, envSample * 0.95) : envSample * 0.45;

  const progress = clampNum(localSec / Math.max(0.4, track.durationSec), 0, 1);
  const phrasePulse = Math.sin(localSec * 5.2) * 0.5 + 0.5;
  const wordAccent = res.speaking ? energy * (0.65 + 0.35 * phrasePulse) : 0;

  // Emphatic head nod on stressed vowels, slight inquisitive tilt for questions, energetic nod for exclamations
  const exclaimScale = track.hasExclamation ? 1.35 : 1.0;
  const questionLift = track.hasQuestion && progress > 0.65 ? (progress - 0.65) / 0.35 : 0;
  const headPitchMod =
    res.speaking
      ? (wordAccent * 0.075 * exclaimScale - questionLift * 0.055) * Math.sin(localSec * 4.1 + 0.4)
      : 0;
  const headYawMod = res.speaking ? Math.sin(localSec * 1.9) * 0.055 * (0.4 + energy * 0.6) : 0;
  const headRollMod =
    res.speaking
      ? Math.sin(localSec * 2.3 + 1.1) * 0.045 + questionLift * 0.09
      : 0;
  const browRaiseMod = res.speaking
    ? clampNum(wordAccent * 0.28 * exclaimScale + questionLift * 0.24, 0, 0.45)
    : 0;

  return {
    speaking: res.speaking || energy > 0.12,
    mouth,
    energy,
    headPitchMod,
    headYawMod,
    headRollMod,
    browRaiseMod,
  };
}

export function evaluateSpeechClipsAtSec(
  clips: StorySpeechTrackClip[],
  sceneTimeSec: number,
  sceneDurationSec: number,
  library: Phoneme[] = PHONEME_LIBRARY
): {
  speaking: boolean;
  mouth: MouthShape;
  energy: number;
  headPitchMod: number;
  headYawMod: number;
  headRollMod: number;
  browRaiseMod: number;
  activeClipId?: string;
} {
  for (const clip of clips) {
    if (!clip.words || clip.words.length === 0) continue;
    const clipStartSec = clampNum(clip.startTimeNorm, 0, 0.99) * Math.max(0.5, sceneDurationSec);
    const clipDurSec = Math.max(0.25, clip.durationSec);
    const localSec = sceneTimeSec - clipStartSec;
    if (localSec < -0.05 || localSec > clipDurSec + 0.14) continue;
    const res = resolveMouthAt(clip.words, localSec, library);
    const mouth = res.shape;
    const mouthOpenEnergy = clampNum(
      (mouth.openAh ?? 0) * 0.65 + (mouth.wideEe ?? 0) * 0.25 + (mouth.roundOo ?? 0) * 0.3,
      0,
      1
    );
    const energy = res.speaking ? Math.max(0.18, mouthOpenEnergy) : 0;
    const clean = clip.dialogueText || '';
    const hasQuestion = clean.includes('?');
    const hasExclamation = clean.includes('!');
    const progress = clampNum(localSec / Math.max(0.4, clipDurSec), 0, 1);
    const phrasePulse = Math.sin(localSec * 5.2) * 0.5 + 0.5;
    const wordAccent = res.speaking ? energy * (0.65 + 0.35 * phrasePulse) : 0;
    const exclaimScale = hasExclamation ? 1.35 : 1.0;
    const questionLift = hasQuestion && progress > 0.65 ? (progress - 0.65) / 0.35 : 0;

    return {
      speaking: res.speaking,
      mouth,
      energy,
      headPitchMod: res.speaking
        ? (wordAccent * 0.075 * exclaimScale - questionLift * 0.055) * Math.sin(localSec * 4.1 + 0.4)
        : 0,
      headYawMod: res.speaking ? Math.sin(localSec * 1.9) * 0.055 * (0.4 + energy * 0.6) : 0,
      headRollMod: res.speaking
        ? Math.sin(localSec * 2.3 + 1.1) * 0.045 + questionLift * 0.09
        : 0,
      browRaiseMod: res.speaking
        ? clampNum(wordAccent * 0.28 * exclaimScale + questionLift * 0.24, 0, 0.45)
        : 0,
      activeClipId: clip.id,
    };
  }
  return {
    speaking: false,
    mouth: NEUTRAL_MOUTH,
    energy: 0,
    headPitchMod: 0,
    headYawMod: 0,
    headRollMod: 0,
    browRaiseMod: 0,
  };
}

export interface ComputeMotionStretchParams {
  mode: StoryMotionStretchMode;
  edge: 'left' | 'right';
  dxNorm: number;
  origStart: number;
  origDuration: number;
  origSpeed: number;
  origLoop: boolean;
  origSourceDurationSec?: number;
  origTrimStartSec?: number;
  sceneDurationSec: number;
}

/**
 * Computes the updated motion clip properties when dragging a motion clip's left or right edge
 * under the active timeline stretch mode:
 * - `speed`: shortens/lengthens the clip and inversely scales playback speed
 * - `loop`: extends/shortens the clip at constant speed and enables looping across the span
 * - `size`: trims or reveals hidden portions of the clip at constant speed without looping
 */
export function computeStretchedMotionStepPatch(
  params: ComputeMotionStretchParams
): Partial<StoryMotionChainStep> {
  const {
    mode,
    edge,
    dxNorm,
    origStart,
    origDuration,
    origSpeed,
    origSourceDurationSec,
    origTrimStartSec,
    sceneDurationSec,
  } = params;

  const safeSceneDur = Math.max(0.5, sceneDurationSec);
  const safeSpeed = clampNum(origSpeed, 0.25, 2.5);
  const origVisibleSec = Math.max(0.04, origDuration) * safeSceneDur;
  const origTrimStart = Math.max(0, origTrimStartSec ?? 0);
  const fullSourceSec = Math.max(
    origSourceDurationSec ?? 0,
    origTrimStart + origVisibleSec * safeSpeed,
    0.25
  );
  const origEnd = clampNum(origStart + origDuration, 0.04, 1);

  if (mode === 'speed') {
    if (edge === 'right') {
      const nextDur = clampNum(origDuration + dxNorm, 0.04, Math.max(0.04, 1 - origStart));
      const speedRatio = origDuration / Math.max(0.04, nextDur);
      return {
        durationNorm: nextDur,
        speed: Number(clampNum(safeSpeed * speedRatio, 0.25, 2.5).toFixed(2)),
        sourceDurationSec: fullSourceSec,
      };
    }
    const nextStart = clampNum(origStart + dxNorm, 0, Math.max(0, origEnd - 0.04));
    const nextDur = Math.max(0.04, origEnd - nextStart);
    const speedRatio = origDuration / nextDur;
    return {
      startTime: nextStart,
      durationNorm: nextDur,
      speed: Number(clampNum(safeSpeed * speedRatio, 0.25, 2.5).toFixed(2)),
      sourceDurationSec: fullSourceSec,
    };
  }

  if (mode === 'loop') {
    const cycleSourceSec = Math.max(0.25, origSourceDurationSec ?? origVisibleSec * safeSpeed);
    if (edge === 'right') {
      const nextDur = clampNum(origDuration + dxNorm, 0.04, Math.max(0.04, 1 - origStart));
      return {
        durationNorm: nextDur,
        loop: true,
        sourceDurationSec: cycleSourceSec,
      };
    }
    const nextStart = clampNum(origStart + dxNorm, 0, Math.max(0, origEnd - 0.04));
    const nextDur = Math.max(0.04, origEnd - nextStart);
    return {
      startTime: nextStart,
      durationNorm: nextDur,
      loop: true,
      sourceDurationSec: cycleSourceSec,
    };
  }

  // mode === 'size' (trim / reveal without changing speed or looping)
  if (edge === 'right') {
    const remainingSourceSec = Math.max(0.04 * safeSceneDur * safeSpeed, fullSourceSec - origTrimStart);
    const maxRevealNorm = Math.min(
      Math.max(0.04, 1 - origStart),
      Math.max(0.04, remainingSourceSec / safeSpeed / safeSceneDur)
    );
    const nextDur = clampNum(origDuration + dxNorm, 0.04, Math.max(0.04, maxRevealNorm));
    return {
      durationNorm: nextDur,
      loop: false,
      sourceDurationSec: fullSourceSec,
      trimStartSec: origTrimStart,
    };
  }

  const maxLeftRevealNorm = origTrimStart / safeSpeed / safeSceneDur;
  const minStart = Math.max(0, origStart - maxLeftRevealNorm);
  const nextStart = clampNum(origStart + dxNorm, minStart, Math.max(minStart, origEnd - 0.04));
  const deltaSourceSec = (nextStart - origStart) * safeSceneDur * safeSpeed;
  const nextTrimStart = Math.max(0, Number((origTrimStart + deltaSourceSec).toFixed(3)));
  const nextDur = Math.max(0.04, origEnd - nextStart);
  return {
    startTime: nextStart,
    durationNorm: nextDur,
    loop: false,
    sourceDurationSec: fullSourceSec,
    trimStartSec: nextTrimStart,
  };
}

/**
 * Returns fractional positions (0..1) inside a looping motion clip where each repeat cycle starts.
 */
export function computeMotionClipLoopMarkers(
  step: Pick<StoryMotionChainStep, 'loop' | 'speed' | 'sourceDurationSec'>,
  durationNorm: number,
  sceneDurationSec: number
): number[] {
  if (!step.loop || !step.sourceDurationSec || step.sourceDurationSec <= 0.05) return [];
  const safeSpeed = clampNum(step.speed, 0.25, 2.5);
  const visibleSec = Math.max(0.01, durationNorm * Math.max(0.5, sceneDurationSec));
  const oneCycleVisibleSec = step.sourceDurationSec / safeSpeed;
  if (oneCycleVisibleSec <= 0.05 || visibleSec <= oneCycleVisibleSec * 1.05) return [];
  const markers: number[] = [];
  const maxMarkers = 24;
  for (let i = 1; i <= maxMarkers; i++) {
    const frac = (i * oneCycleVisibleSec) / visibleSec;
    if (frac >= 0.98) break;
    markers.push(frac);
  }
  return markers;
}

export interface StoryAspectPresetDef {
  id: StoryAspectPresetId;
  label: string;
  hint: string;
}

export const STORY_ASPECT_PRESETS: StoryAspectPresetDef[] = [
  { id: 'free', label: 'Free', hint: 'Full viewport' },
  { id: '16:9', label: '16:9', hint: 'Widescreen HD' },
  { id: '4:3', label: '4:3', hint: 'Classic TV' },
  { id: 'instagram', label: 'Instagram', hint: '4:5 / 1:1 / 9:16' },
  { id: '2.39:1', label: '2.39:1', hint: 'CinemaScope' },
  { id: 'custom', label: 'Custom', hint: 'Any W : H' },
];

export interface StoryInstagramVariantDef {
  id: StoryInstagramAspectVariant;
  label: string;
}

export const STORY_INSTAGRAM_VARIANTS: StoryInstagramVariantDef[] = [
  { id: '4:5', label: '4:5 Feed' },
  { id: '1:1', label: '1:1 Square' },
  { id: '9:16', label: '9:16 Reels' },
];

export interface StoryResolvedFrameAspect {
  preset: StoryAspectPresetId;
  ratio: number | null;
  label: string;
}

export function resolveStoryFrameAspect(look: StoryLookSettings): StoryResolvedFrameAspect {
  const preset: StoryAspectPresetId = look.aspectPreset ?? 'free';
  switch (preset) {
    case '16:9':
      return { preset, ratio: 16 / 9, label: '16:9' };
    case '4:3':
      return { preset, ratio: 4 / 3, label: '4:3' };
    case 'instagram': {
      const variant = look.instagramVariant ?? '4:5';
      if (variant === '1:1') return { preset, ratio: 1, label: 'IG 1:1' };
      if (variant === '9:16') return { preset, ratio: 9 / 16, label: 'IG 9:16' };
      return { preset, ratio: 4 / 5, label: 'IG 4:5' };
    }
    case '2.39:1':
      return { preset, ratio: 2.39, label: '2.39:1' };
    case 'custom': {
      const rawW = Number(look.customAspectWidth);
      const rawH = Number(look.customAspectHeight);
      const w = Math.max(0.1, Number.isFinite(rawW) && rawW > 0 ? rawW : 16);
      const h = Math.max(0.1, Number.isFinite(rawH) && rawH > 0 ? rawH : 9);
      const cleanW = Number(w.toFixed(2));
      const cleanH = Number(h.toFixed(2));
      return { preset, ratio: w / h, label: `${cleanW}:${cleanH}` };
    }
    case 'free':
    default:
      return { preset: 'free', ratio: null, label: 'Free' };
  }
}

export interface StoryFrameRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function computeStoryFrameRect(
  viewportW: number,
  viewportH: number,
  targetRatio: number | null
): StoryFrameRect | null {
  if (!targetRatio || targetRatio <= 0 || viewportW <= 0 || viewportH <= 0) return null;
  const vpRatio = viewportW / viewportH;
  let width: number;
  let height: number;
  if (vpRatio > targetRatio) {
    height = viewportH;
    width = height * targetRatio;
  } else {
    width = viewportW;
    height = width / targetRatio;
  }
  const left = (viewportW - width) * 0.5;
  const top = (viewportH - height) * 0.5;
  return { left, top, width, height };
}

export interface StoryCinemaPresetDef {
  id: StoryCinemaPresetId;
  label: string;
  tagline: string;
  swatchA: string;
  swatchB: string;
  cinema: StoryCinemaRenderSettings;
  lookExtras?: Partial<
    Pick<
      StoryLookSettings,
      'bloomEnabled' | 'bloomIntensity' | 'vignetteEnabled' | 'godRaysEnabled' | 'godRaysIntensity'
    >
  >;
}

export const STORY_CINEMA_PRESETS: StoryCinemaPresetDef[] = [
  {
    id: 'woodlandMiniature',
    label: 'Woodland Film',
    tagline: 'Gruffalo-inspired dappled canopy, mossy bounce, tactile wool & film halation',
    swatchA: '#1F402A',
    swatchB: '#F2C166',
    cinema: {
      presetId: 'woodlandMiniature',
      ssgiEnabled: true,
      ssgiIntensity: 0.72,
      ssgiRadius: 5.0,
      gtaoEnabled: true,
      gtaoIntensity: 0.85,
      gtaoRadius: 0.85,
      contactShadowsEnabled: true,
      contactShadowIntensity: 0.58,
      ssrEnabled: false,
      ssrIntensity: 0.3,
      shadowQuality: 'high',
      rimLightIntensity: 1.15,
      rimLightColor: '#FFD68A',
      traaEnabled: true,
      sharpenEnabled: true,
      sharpenStrength: 0.18,
      toneMapping: 'agx',
      lutEnabled: true,
      lutIntensity: 0.55,
      colorGradingEnabled: true,
      colorGradingPreset: 'fairyMeadow',
      saturation: 0.12,
      temperature: 0.14,
      highlightsWarmth: 0.22,
      shadowsCoolness: 0.16,
      lensFlareEnabled: false,
      lensFlareIntensity: 0.28,
      chromaticAberrationEnabled: false,
      chromaticAberrationIntensity: 0.08,
      filmGrainEnabled: true,
      filmGrainIntensity: 0.055,
      skinSssEnabled: true,
      skinSssStrength: 0.68,
      skinSssTint: '#E56743',
      skinSssWrap: 0.54,
      velvetSheenEnabled: true,
      velvetSheenStrength: 0.85,
      wetEyesEnabled: true,
      volumetricBeamsEnabled: true,
      volumetricBeamIntensity: 0.68,
      volumetricBeamColor: '#FFE5A3',
      dustMotesEnabled: true,
      dustMotesDensity: 0.85,
      cinemaDofEnabled: true,
      cinemaDofAutoFocus: true,
      cinemaDofFocusDistance: 4.0,
      cinemaDofAperture: 2.6,
      cinemaDofFocusRange: 2.6,
      iblPreset: 'woodlandGlade',
      iblIntensity: 1.18,
      iblRotationDeg: 28,
      canopyGoboEnabled: true,
      canopyGoboDensity: 0.52,
      canopyGoboScale: 1.05,
      canopyGoboSway: 0.65,
      tactileGrainEnabled: true,
      tactileGrainStrength: 0.72,
      groundBounceEnabled: true,
      groundBounceStrength: 0.65,
      groundBounceColor: '#5B7F3B',
      halationEnabled: true,
      halationIntensity: 0.42,
      depthMistEnabled: true,
      depthMistDensity: 0.36,
      depthMistColor: '#9AC2AE',
      cameraBreathEnabled: true,
      cameraBreathIntensity: 0.42,
    },
    lookExtras: {
      bloomEnabled: true,
      bloomIntensity: 0.34,
      vignetteEnabled: true,
      godRaysEnabled: true,
      godRaysIntensity: 0.52,
    },
  },
  {
    id: 'pixarWarmRim',
    label: 'Pixar Warm Rim',
    tagline: 'Subsurface skin glow, glossy wet eyes, golden rim & creamy bokeh',
    swatchA: '#1E40AF',
    swatchB: '#FBBF24',
    cinema: {
      presetId: 'pixarWarmRim',
      ssgiEnabled: true,
      ssgiIntensity: 0.82,
      ssgiRadius: 5.5,
      gtaoEnabled: true,
      gtaoIntensity: 0.68,
      gtaoRadius: 0.72,
      contactShadowsEnabled: true,
      contactShadowIntensity: 0.5,
      ssrEnabled: true,
      ssrIntensity: 0.35,
      shadowQuality: 'high',
      rimLightIntensity: 1.35,
      rimLightColor: '#FFE4A8',
      traaEnabled: true,
      sharpenEnabled: true,
      sharpenStrength: 0.22,
      toneMapping: 'agx',
      lutEnabled: true,
      lutIntensity: 0.48,
      colorGradingEnabled: true,
      colorGradingPreset: 'cinematicTealOrange',
      saturation: 0.1,
      temperature: 0.08,
      highlightsWarmth: 0.24,
      shadowsCoolness: 0.22,
      lensFlareEnabled: false,
      lensFlareIntensity: 0.3,
      chromaticAberrationEnabled: false,
      chromaticAberrationIntensity: 0.08,
      filmGrainEnabled: false,
      filmGrainIntensity: 0.04,
      skinSssEnabled: true,
      skinSssStrength: 0.78,
      skinSssTint: '#F26B4E',
      skinSssWrap: 0.52,
      velvetSheenEnabled: true,
      velvetSheenStrength: 0.65,
      wetEyesEnabled: true,
      volumetricBeamsEnabled: false,
      volumetricBeamIntensity: 0.38,
      volumetricBeamColor: '#FFE9B8',
      dustMotesEnabled: true,
      dustMotesDensity: 0.45,
      cinemaDofEnabled: true,
      cinemaDofAutoFocus: true,
      cinemaDofFocusDistance: 4.2,
      cinemaDofAperture: 2.3,
      cinemaDofFocusRange: 3.4,
      iblPreset: 'pixarSoftbox',
      iblIntensity: 1.25,
      iblRotationDeg: 18,
      canopyGoboEnabled: false,
      canopyGoboDensity: 0.45,
      canopyGoboScale: 1.0,
      canopyGoboSway: 0.5,
      tactileGrainEnabled: true,
      tactileGrainStrength: 0.48,
      groundBounceEnabled: true,
      groundBounceStrength: 0.48,
      groundBounceColor: '#C89B6C',
      halationEnabled: true,
      halationIntensity: 0.32,
      depthMistEnabled: true,
      depthMistDensity: 0.22,
      depthMistColor: '#AFC8DC',
      cameraBreathEnabled: true,
      cameraBreathIntensity: 0.35,
    },
    lookExtras: {
      bloomEnabled: true,
      bloomIntensity: 0.28,
      vignetteEnabled: true,
    },
  },
  {
    id: 'storybookEvening',
    label: 'Storybook Dusk',
    tagline: 'Golden sunbeams, sunlit dust motes, backlit SSS & analog grain',
    swatchA: '#3B1F32',
    swatchB: '#F59E0B',
    cinema: {
      presetId: 'storybookEvening',
      ssgiEnabled: true,
      ssgiIntensity: 0.6,
      ssgiRadius: 5.0,
      gtaoEnabled: true,
      gtaoIntensity: 0.78,
      gtaoRadius: 0.8,
      contactShadowsEnabled: true,
      contactShadowIntensity: 0.55,
      ssrEnabled: false,
      ssrIntensity: 0.3,
      shadowQuality: 'high',
      rimLightIntensity: 1.3,
      rimLightColor: '#FF9F5A',
      traaEnabled: true,
      sharpenEnabled: false,
      sharpenStrength: 0.15,
      toneMapping: 'aces',
      lutEnabled: true,
      lutIntensity: 0.65,
      colorGradingEnabled: true,
      colorGradingPreset: 'warmSunset',
      saturation: 0.16,
      temperature: 0.28,
      highlightsWarmth: 0.32,
      shadowsCoolness: 0.24,
      lensFlareEnabled: true,
      lensFlareIntensity: 0.42,
      chromaticAberrationEnabled: true,
      chromaticAberrationIntensity: 0.12,
      filmGrainEnabled: true,
      filmGrainIntensity: 0.075,
      skinSssEnabled: true,
      skinSssStrength: 0.85,
      skinSssTint: '#FF6A3D',
      skinSssWrap: 0.58,
      velvetSheenEnabled: true,
      velvetSheenStrength: 0.78,
      wetEyesEnabled: true,
      volumetricBeamsEnabled: true,
      volumetricBeamIntensity: 0.82,
      volumetricBeamColor: '#FFB86C',
      dustMotesEnabled: true,
      dustMotesDensity: 1.0,
      cinemaDofEnabled: true,
      cinemaDofAutoFocus: true,
      cinemaDofFocusDistance: 4.5,
      cinemaDofAperture: 2.8,
      cinemaDofFocusRange: 3.0,
      iblPreset: 'goldenDusk',
      iblIntensity: 1.15,
      iblRotationDeg: 64,
      canopyGoboEnabled: true,
      canopyGoboDensity: 0.48,
      canopyGoboScale: 1.15,
      canopyGoboSway: 0.72,
      tactileGrainEnabled: true,
      tactileGrainStrength: 0.65,
      groundBounceEnabled: true,
      groundBounceStrength: 0.62,
      groundBounceColor: '#8C5B32',
      halationEnabled: true,
      halationIntensity: 0.62,
      depthMistEnabled: true,
      depthMistDensity: 0.44,
      depthMistColor: '#D99E72',
      cameraBreathEnabled: true,
      cameraBreathIntensity: 0.48,
    },
    lookExtras: {
      bloomEnabled: true,
      bloomIntensity: 0.42,
      vignetteEnabled: true,
      godRaysEnabled: true,
      godRaysIntensity: 0.78,
    },
  },
  {
    id: 'studioCrisp',
    label: 'Studio Crisp',
    tagline: 'Clean feature-animation skin SSS, wet eyes, TRAA & crisp AO',
    swatchA: '#334155',
    swatchB: '#E2E8F0',
    cinema: {
      presetId: 'studioCrisp',
      ssgiEnabled: false,
      ssgiIntensity: 0.45,
      ssgiRadius: 4.0,
      gtaoEnabled: true,
      gtaoIntensity: 0.62,
      gtaoRadius: 0.68,
      contactShadowsEnabled: true,
      contactShadowIntensity: 0.46,
      ssrEnabled: true,
      ssrIntensity: 0.42,
      shadowQuality: 'high',
      rimLightIntensity: 0.9,
      rimLightColor: '#FFF5E0',
      traaEnabled: true,
      sharpenEnabled: true,
      sharpenStrength: 0.26,
      toneMapping: 'agx',
      lutEnabled: true,
      lutIntensity: 0.28,
      colorGradingEnabled: false,
      colorGradingPreset: 'neutral',
      saturation: 0.04,
      temperature: 0.0,
      highlightsWarmth: 0.06,
      shadowsCoolness: 0.06,
      lensFlareEnabled: false,
      lensFlareIntensity: 0.2,
      chromaticAberrationEnabled: false,
      chromaticAberrationIntensity: 0.06,
      filmGrainEnabled: false,
      filmGrainIntensity: 0.04,
      skinSssEnabled: true,
      skinSssStrength: 0.45,
      skinSssTint: '#E86E52',
      skinSssWrap: 0.42,
      velvetSheenEnabled: true,
      velvetSheenStrength: 0.42,
      wetEyesEnabled: true,
      volumetricBeamsEnabled: false,
      volumetricBeamIntensity: 0.35,
      volumetricBeamColor: '#FFF5DC',
      dustMotesEnabled: false,
      dustMotesDensity: 0.35,
      cinemaDofEnabled: false,
      cinemaDofAutoFocus: true,
      cinemaDofFocusDistance: 4.5,
      cinemaDofAperture: 1.8,
      cinemaDofFocusRange: 4.5,
      iblPreset: 'pixarSoftbox',
      iblIntensity: 1.1,
      iblRotationDeg: 0,
      canopyGoboEnabled: false,
      canopyGoboDensity: 0.45,
      canopyGoboScale: 1.0,
      canopyGoboSway: 0.5,
      tactileGrainEnabled: true,
      tactileGrainStrength: 0.32,
      groundBounceEnabled: true,
      groundBounceStrength: 0.35,
      groundBounceColor: '#9FB0B8',
      halationEnabled: false,
      halationIntensity: 0.25,
      depthMistEnabled: false,
      depthMistDensity: 0.18,
      depthMistColor: '#CBD5E1',
      cameraBreathEnabled: false,
      cameraBreathIntensity: 0.3,
    },
    lookExtras: {
      bloomEnabled: true,
      bloomIntensity: 0.22,
      vignetteEnabled: false,
    },
  },
  {
    id: 'standard',
    label: 'Standard (Fast)',
    tagline: 'Lightweight real-time editing viewport',
    swatchA: '#0F2A1A',
    swatchB: '#365B43',
    cinema: createDefaultStoryCinemaRender(),
  },
];

export function resolveStoryCinemaSettings(look: StoryLookSettings): StoryCinemaRenderSettings {
  return {
    ...createDefaultStoryCinemaRender(),
    ...(look.cinema ?? {}),
  };
}

export function hasActiveCinemaPostEffects(cinema: StoryCinemaRenderSettings): boolean {
  return Boolean(
    cinema.ssgiEnabled ||
      cinema.gtaoEnabled ||
      cinema.contactShadowsEnabled ||
      cinema.ssrEnabled ||
      cinema.traaEnabled ||
      cinema.sharpenEnabled ||
      cinema.lutEnabled ||
      cinema.colorGradingEnabled ||
      cinema.lensFlareEnabled ||
      cinema.chromaticAberrationEnabled ||
      cinema.filmGrainEnabled ||
      cinema.cinemaDofEnabled ||
      cinema.halationEnabled ||
      cinema.depthMistEnabled
  );
}

export function resolveAnimationFormatBadge(
  preset: CustomMotionPreset
): StoryAnimationFormatBadge {
  if (preset.sourceFormat === 'mixed') return 'MIXED';
  if (preset.sourceFormat === 'fbx') return 'FBX';
  if (preset.sourceFormat === 'gltf') return 'GLTF';
  if (preset.sourceFormat === 'glb') return 'GLB';
  if (preset.sourceType === 'mixamo' || preset.sourceFormat === 'mixamo') return 'MIXAMO';
  const tags = preset.tags ?? [];
  if (tags.includes('mixed')) return 'MIXED';
  if (tags.includes('fbx')) return 'FBX';
  if (tags.includes('gltf')) return 'GLTF';
  if (tags.includes('glb')) return 'GLB';
  return 'NATIVE';
}

export function getFormatBadgeStyle(badge: StoryAnimationFormatBadge): string {
  switch (badge) {
    case 'FBX':
      return 'bg-[#6D28D9] text-white border-[#C4B5FD]/70';
    case 'GLB':
      return 'bg-[#0E7490] text-white border-[#67E8F9]/70';
    case 'GLTF':
      return 'bg-[#0F766E] text-white border-[#5EEAD4]/70';
    case 'MIXAMO':
      return 'bg-[#B45309] text-white border-[#FCD34D]/70';
    case 'MIXED':
      return 'bg-[#0284C7] text-white border-[#7DD3FC]/70';
    default:
      return 'bg-[#1F3A28] text-[#DCE8DC] border-[#4E7A5C]/80';
  }
}

export const STORY_MOTION_PRESET_DEFAULTS_STORAGE_KEY = 'story_motion_preset_defaults';

export function loadStoryMotionPresetDefaults(): Record<string, Partial<StoryMotionChainStep>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORY_MOTION_PRESET_DEFAULTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveStoryMotionPresetDefaults(
  defaults: Record<string, Partial<StoryMotionChainStep>>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORY_MOTION_PRESET_DEFAULTS_STORAGE_KEY,
      JSON.stringify(defaults)
    );
  } catch {
    // ignore
  }
}

export function getStoryMotionPresetDefault(
  presetKey: string
): Partial<StoryMotionChainStep> | null {
  const map = loadStoryMotionPresetDefaults();
  return map[presetKey] ?? null;
}



