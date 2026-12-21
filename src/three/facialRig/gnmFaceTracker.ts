import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import * as ort from 'onnxruntime-web';
import type { FaceParams, MouthShape } from '../animation/voiceDirector';
import type { StoryFaceHeadPose } from '../../types/story';

/**
 * Standard 52 ARKit blendshape channel order (also emitted by MediaPipe FaceLandmarker).
 */
export const ARKIT_52_NAMES = [
  'browDownLeft',
  'browDownRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'cheekPuff',
  'cheekSquintLeft',
  'cheekSquintRight',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeLookDownLeft',
  'eyeLookDownRight',
  'eyeLookInLeft',
  'eyeLookInRight',
  'eyeLookOutLeft',
  'eyeLookOutRight',
  'eyeLookUpLeft',
  'eyeLookUpRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'eyeWideLeft',
  'eyeWideRight',
  'jawForward',
  'jawLeft',
  'jawOpen',
  'jawRight',
  'mouthClose',
  'mouthDimpleLeft',
  'mouthDimpleRight',
  'mouthFrownLeft',
  'mouthFrownRight',
  'mouthFunnel',
  'mouthLeft',
  'mouthLowerDownLeft',
  'mouthLowerDownRight',
  'mouthPressLeft',
  'mouthPressRight',
  'mouthPucker',
  'mouthRight',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthShrugLower',
  'mouthShrugUpper',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
  'mouthUpperUpLeft',
  'mouthUpperUpRight',
  'noseSneerLeft',
  'noseSneerRight',
  'tongueOut',
] as const;

/**
 * OpenXR 68 facial expression channels (63 face + 5 articulated tongue channels)
 * matching Google GNM Prediction's OpenXR blendshape export specification.
 */
export const OPENXR_68_NAMES = [
  ...ARKIT_52_NAMES,
  'cheekRaiserLeft',
  'cheekRaiserRight',
  'chinRaiserBottom',
  'chinRaiserTop',
  'lipCornerDepressorLeft',
  'lipCornerDepressorRight',
  'lipSuckLowerBottom',
  'lipSuckLowerTop',
  'lipSuckUpperBottom',
  'lipSuckUpperTop',
  'lipTightenerLeft',
  'tongueUp',
  'tongueDown',
  'tongueLeft',
  'tongueRight',
  'tongueRoll',
] as const;

export type FaceTrackerEngineKind = 'mediapipe-gpu' | 'gnm-onnx-webgpu' | 'gnm-onnx-wasm';

export type LiveFacePartId =
  | 'brows'
  | 'eyes'
  | 'jaw'
  | 'lips'
  | 'cheeks'
  | 'tongue'
  | 'head';

export const LIVE_FACE_PART_ORDER: LiveFacePartId[] = [
  'brows',
  'eyes',
  'jaw',
  'lips',
  'cheeks',
  'tongue',
  'head',
];

export interface LiveFacePartTuning {
  /** Multiplier for cartoon exaggeration (0..2.4, default 1.0) */
  gain: number;
  /** Response sensitivity (0 = high deadzone / noise-resistant, 0.5 = linear, 1 = subtle micro-movements) */
  sensitivity: number;
  /** Resting baseline offset (-0.5..+0.5, default 0) e.g. resting jaw more open or brows raised */
  restOffset: number;
}

export interface LiveFaceRigTuning {
  /** Global temporal smoothing (0.05..0.85, higher = steadier in dim light) */
  smoothing: number;
  /** Software brightness/contrast boost + adaptive stabilization for dim rooms */
  lowLightBoost: boolean;
  /** Stabilizes subtle uneven eyelid flutter in dim light while preserving intentional winks */
  blinkStabilizer: boolean;
  parts: Record<LiveFacePartId, LiveFacePartTuning>;
}

export interface LiveFaceCalibrationProfile {
  baselines: Record<string, number>;
  peaks: Record<string, number>;
  completedSteps: string[];
  updatedAt: string;
}

export interface LiveFaceCalibrationStepSpec {
  id: string;
  title: string;
  shortLabel: string;
  instruction: string;
  mode: 'baseline' | 'peak';
  channels: string[];
  previewPart: LiveFacePartId;
}

export const LIVE_FACE_CALIBRATION_STEPS: LiveFaceCalibrationStepSpec[] = [
  {
    id: 'neutral',
    title: 'Neutral Relaxed Face',
    shortLabel: 'Neutral',
    instruction: 'Relax your whole face, lips gently closed, eyes looking comfortably forward.',
    mode: 'baseline',
    channels: [...ARKIT_52_NAMES],
    previewPart: 'head',
  },
  {
    id: 'browsUp',
    title: 'Raise Eyebrows High',
    shortLabel: 'Brows Up',
    instruction: 'Raise both eyebrows as high as you comfortably can.',
    mode: 'peak',
    channels: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'],
    previewPart: 'brows',
  },
  {
    id: 'browsDown',
    title: 'Lower & Furrow Brows',
    shortLabel: 'Brows Down',
    instruction: 'Pull your eyebrows down and inward tightly like a serious scowl.',
    mode: 'peak',
    channels: ['browDownLeft', 'browDownRight'],
    previewPart: 'brows',
  },
  {
    id: 'eyesBlink',
    title: 'Close Eyes Firmly',
    shortLabel: 'Blink',
    instruction: 'Close both eyes gently and hold them shut during the capture.',
    mode: 'peak',
    channels: ['eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight'],
    previewPart: 'eyes',
  },
  {
    id: 'mouthOpen',
    title: 'Open Mouth Wide',
    shortLabel: 'Jaw Open',
    instruction: 'Drop your jaw and open your mouth as wide as you can ("Ahh!").',
    mode: 'peak',
    channels: ['jawOpen', 'mouthLowerDownLeft', 'mouthLowerDownRight'],
    previewPart: 'jaw',
  },
  {
    id: 'mouthPucker',
    title: 'Lips Closed & Pucker',
    shortLabel: 'Pucker',
    instruction: 'Press your lips together and pucker forward ("Ooo").',
    mode: 'peak',
    channels: ['mouthClose', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker', 'mouthFunnel'],
    previewPart: 'lips',
  },
  {
    id: 'smile',
    title: 'Big Wide Smile',
    shortLabel: 'Smile',
    instruction: 'Give your biggest, widest smile.',
    mode: 'peak',
    channels: [
      'mouthSmileLeft',
      'mouthSmileRight',
      'mouthStretchLeft',
      'mouthStretchRight',
      'cheekSquintLeft',
      'cheekSquintRight',
    ],
    previewPart: 'lips',
  },
  {
    id: 'frown',
    title: 'Deep Frown',
    shortLabel: 'Frown',
    instruction: 'Pull the corners of your mouth down into a clear frown.',
    mode: 'peak',
    channels: [
      'mouthFrownLeft',
      'mouthFrownRight',
      'mouthShrugLower',
      'noseSneerLeft',
      'noseSneerRight',
    ],
    previewPart: 'lips',
  },
  {
    id: 'tongue',
    title: 'Stick Out Tongue',
    shortLabel: 'Tongue',
    instruction: 'Open your mouth slightly and stick your tongue out.',
    mode: 'peak',
    channels: ['tongueOut', 'tongueUp', 'tongueDown'],
    previewPart: 'tongue',
  },
];

export const DEFAULT_PART_TUNING: LiveFacePartTuning = {
  gain: 1.0,
  sensitivity: 0.5,
  restOffset: 0,
};

export function createDefaultLiveFaceRigTuning(): LiveFaceRigTuning {
  return {
    smoothing: 0.34,
    lowLightBoost: false,
    blinkStabilizer: true,
    parts: {
      brows: { ...DEFAULT_PART_TUNING },
      eyes: { ...DEFAULT_PART_TUNING },
      jaw: { ...DEFAULT_PART_TUNING },
      lips: { ...DEFAULT_PART_TUNING },
      cheeks: { ...DEFAULT_PART_TUNING },
      tongue: { ...DEFAULT_PART_TUNING },
      head: { ...DEFAULT_PART_TUNING },
    },
  };
}

export const LIVE_FACE_TUNING_STORAGE_KEY = 'maker_live_face_rig_tuning_v1';
export const LIVE_FACE_CALIBRATION_STORAGE_KEY = 'maker_live_face_calibration_v1';

export function loadLiveFaceRigTuning(): LiveFaceRigTuning {
  const fallback = createDefaultLiveFaceRigTuning();
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(LIVE_FACE_TUNING_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LiveFaceRigTuning>;
    const next = createDefaultLiveFaceRigTuning();
    if (typeof parsed.smoothing === 'number' && Number.isFinite(parsed.smoothing)) {
      next.smoothing = clamp(parsed.smoothing, 0.05, 0.85);
    }
    if (typeof parsed.lowLightBoost === 'boolean') {
      next.lowLightBoost = parsed.lowLightBoost;
    }
    if (typeof parsed.blinkStabilizer === 'boolean') {
      next.blinkStabilizer = parsed.blinkStabilizer;
    }
    if (parsed.parts && typeof parsed.parts === 'object') {
      for (const id of LIVE_FACE_PART_ORDER) {
        const p = parsed.parts[id];
        if (!p) continue;
        next.parts[id] = {
          gain: typeof p.gain === 'number' && Number.isFinite(p.gain) ? clamp(p.gain, 0, 2.4) : 1.0,
          sensitivity:
            typeof p.sensitivity === 'number' && Number.isFinite(p.sensitivity)
              ? clamp(p.sensitivity, 0, 1)
              : 0.5,
          restOffset:
            typeof p.restOffset === 'number' && Number.isFinite(p.restOffset)
              ? clamp(p.restOffset, -0.5, 0.5)
              : 0,
        };
      }
    }
    return next;
  } catch {
    return fallback;
  }
}

export function saveLiveFaceRigTuning(tuning: LiveFaceRigTuning): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LIVE_FACE_TUNING_STORAGE_KEY, JSON.stringify(tuning));
  } catch {
    // Ignore storage errors
  }
}

export function loadLiveFaceCalibration(): LiveFaceCalibrationProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LIVE_FACE_CALIBRATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LiveFaceCalibrationProfile>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      baselines: parsed.baselines && typeof parsed.baselines === 'object' ? parsed.baselines : {},
      peaks: parsed.peaks && typeof parsed.peaks === 'object' ? parsed.peaks : {},
      completedSteps: Array.isArray(parsed.completedSteps) ? parsed.completedSteps : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveLiveFaceCalibration(profile: LiveFaceCalibrationProfile | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!profile) {
      window.localStorage.removeItem(LIVE_FACE_CALIBRATION_STORAGE_KEY);
    } else {
      window.localStorage.setItem(LIVE_FACE_CALIBRATION_STORAGE_KEY, JSON.stringify(profile));
    }
  } catch {
    // Ignore storage errors
  }
}

export interface LiveFaceCaptureFrame {
  active: boolean;
  hasFace: boolean;
  timestampMs: number;
  engine: FaceTrackerEngineKind;
  faceParams: Partial<FaceParams>;
  mouthShape: Partial<MouthShape>;
  headPose: StoryFaceHeadPose;
  /** Processed/calibrated blendshapes driving the character */
  blendshapes: Record<string, number>;
  /** Raw uncalibrated tracker blendshapes (used by Guided Calibration Wizard) */
  rawBlendshapes: Record<string, number>;
  /** Live 0..1 signal levels per face part (for real-time VU meters in Face Studio) */
  partLevels: Record<LiveFacePartId, number>;
  /** Raw incoming 0..1 signal levels before gain/offset (for calibration / noise visibility) */
  rawPartLevels: Record<LiveFacePartId, number>;
  /** Normalized 2D face landmarks (x, y in 0..1) for lightweight corner mirror overlay */
  landmarks2D?: Array<{ x: number; y: number }>;
}

export interface LiveFaceInvertOptions {
  turnLR: boolean;
  tiltFB: boolean;
  tiltLR: boolean;
  eyeGaze: boolean;
  mirrorFace: boolean;
}

export const DEFAULT_LIVE_FACE_INVERT: LiveFaceInvertOptions = {
  turnLR: false,
  tiltFB: false,
  tiltLR: false,
  eyeGaze: false,
  mirrorFace: false,
};

export interface GnmOnnxModelInfo {
  fileName: string;
  provider: 'webgpu' | 'wasm';
  inputName: string;
  outputName: string;
  inputWidth: number;
  inputHeight: number;
  isNhwc: boolean;
  outputChannels: number;
}

const MEDIAPIPE_WASM_ROOT =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const MEDIAPIPE_FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/** Maps each ARKit/OpenXR blendshape channel name to its parent LiveFacePartId */
export function getPartIdForBlendshape(name: string): LiveFacePartId {
  if (name.startsWith('brow')) return 'brows';
  if (name.startsWith('eye')) return 'eyes';
  if (name.startsWith('jaw') || name === 'mouthClose' || name.startsWith('mouthPress')) return 'jaw';
  if (name.startsWith('cheek') || name.startsWith('nose')) return 'cheeks';
  if (name.startsWith('tongue')) return 'tongue';
  return 'lips';
}

/**
 * Applies per-part Sensitivity (deadzone + response curve) and Gain (exaggeration)
 * to a normalized 0..1 blendshape value.
 */
function shapeChannelSignal(value01: number, partTuning: LiveFacePartTuning): number {
  const s = clamp(partTuning.sensitivity, 0, 1);
  // Sensitivity 0 -> deadzone 0.18 (blocks low-light jitter); 0.5 -> 0.025; 1.0 -> 0.0
  const deadzone = s < 0.5 ? 0.025 + (0.5 - s) * 0.31 : (1 - s) * 0.05;
  if (value01 <= deadzone) return 0;
  const normalized = clamp((value01 - deadzone) / Math.max(0.12, 1 - deadzone), 0, 1.35);
  // Gamma curve: low sensitivity -> gamma ~1.65 (deliberate motion); high sensitivity -> gamma ~0.58 (subtle boost)
  const gamma = s < 0.5 ? 1 + (0.5 - s) * 1.3 : 1 - (s - 0.5) * 0.84;
  const curved = normalized > 0 ? Math.pow(normalized, gamma) : 0;
  return clamp(curved * partTuning.gain, 0, 1.5);
}

/**
 * Remaps a raw blendshape score using the user's personal Guided Calibration profile.
 */
function applyCalibrationToChannel(
  key: string,
  rawVal: number,
  calibration: LiveFaceCalibrationProfile | null | undefined
): number {
  if (!calibration) return rawVal;
  const base = calibration.baselines[key] ?? 0;
  const peak = calibration.peaks[key];
  if (typeof peak === 'number' && peak - base >= 0.055) {
    return clamp((rawVal - base) / (peak - base), 0, 1.25);
  }
  if (base > 0.008) {
    return clamp((rawVal - base * 0.85) / Math.max(0.25, 1 - base * 0.85), 0, 1.25);
  }
  return rawVal;
}

function computePartSignalLevels(
  channels: Record<string, number>,
  headPose: StoryFaceHeadPose
): Record<LiveFacePartId, number> {
  const val = (k: string) => clamp(channels[k] ?? 0, 0, 1);
  const maxOf = (...keys: string[]) => {
    let m = 0;
    for (const k of keys) {
      const v = val(k);
      if (v > m) m = v;
    }
    return m;
  };
  const headMag = clamp(
    Math.max(
      Math.abs(headPose.turnLRDeg ?? 0) / 45,
      Math.abs(headPose.tiltFBDeg ?? 0) / 30,
      Math.abs(headPose.tiltLRDeg ?? 0) / 30
    ),
    0,
    1
  );

  return {
    brows: round3(
      maxOf('browInnerUp', 'browOuterUpLeft', 'browOuterUpRight', 'browDownLeft', 'browDownRight')
    ),
    eyes: round3(
      maxOf(
        'eyeBlinkLeft',
        'eyeBlinkRight',
        'eyeWideLeft',
        'eyeWideRight',
        'eyeSquintLeft',
        'eyeSquintRight',
        'eyeLookInLeft',
        'eyeLookOutLeft',
        'eyeLookUpLeft',
        'eyeLookDownLeft'
      )
    ),
    jaw: round3(maxOf('jawOpen', 'jawForward')),
    lips: round3(
      maxOf(
        'mouthSmileLeft',
        'mouthSmileRight',
        'mouthFrownLeft',
        'mouthFrownRight',
        'mouthPucker',
        'mouthFunnel',
        'mouthStretchLeft',
        'mouthStretchRight',
        'mouthUpperUpLeft',
        'mouthLowerDownLeft'
      )
    ),
    cheeks: round3(
      maxOf(
        'cheekPuff',
        'cheekSquintLeft',
        'cheekSquintRight',
        'noseSneerLeft',
        'noseSneerRight'
      )
    ),
    tongue: round3(maxOf('tongueOut', 'tongueUp', 'tongueDown', 'tongueLeft', 'tongueRight')),
    head: round3(headMag),
  };
}

/**
 * Extracts yaw (turnLRDeg), pitch (tiltFBDeg), and roll (tiltLRDeg) in degrees
 * from MediaPipe's column-major 4x4 facial transformation matrix.
 */
export function extractHeadPoseFromMatrix(matrixData: Float32Array | number[]): StoryFaceHeadPose {
  if (!matrixData || matrixData.length < 16) {
    return { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };
  }
  const r00 = matrixData[0];
  const r10 = matrixData[1];
  const r20 = matrixData[2];
  const r21 = matrixData[6];
  const r22 = matrixData[10];

  const sy = Math.sqrt(r00 * r00 + r10 * r10);
  const singular = sy < 1e-5;
  let pitchRad: number;
  let yawRad: number;
  let rollRad: number;

  if (!singular) {
    pitchRad = Math.atan2(r21, r22);
    yawRad = Math.atan2(-r20, sy);
    rollRad = Math.atan2(r10, r00);
  } else {
    pitchRad = Math.atan2(-matrixData[9], matrixData[5]);
    yawRad = Math.atan2(-r20, sy);
    rollRad = 0;
  }

  const radToDeg = 180 / Math.PI;
  // Natural mirror mapping facing the character:
  // +turnLRDeg = turn toward screen right (-yawRad from raw unmirrored camera),
  // +tiltFBDeg = nod chin down (+pitchRad), -tiltLRDeg = tilt head toward screen right (-rollRad)
  return {
    turnLRDeg: clamp(round3(-yawRad * radToDeg), -65, 65),
    tiltFBDeg: clamp(round3(pitchRad * radToDeg), -40, 40),
    tiltLRDeg: clamp(round3(-rollRad * radToDeg), -40, 40),
  };
}

/**
 * Translates 52 ARKit or 68 OpenXR/GNM facial blendshapes into the app's unified
 * FaceParams (eyes, eyelids, gaze, brows, cheeks, smile), MouthShape (jaw, lips,
 * pucker, funnel, tongue, + raw GLB morphOverrides), ready for both built-in
 * procedural rigs and imported CC4/CC5/ARKit/OpenXR characters.
 */
export function mapBlendshapesToRigFrame(
  raw: Record<string, number>,
  options?: {
    expressionGain?: number;
    includeRawMorphOverrides?: boolean;
    invertEyeGaze?: boolean;
    mirrorFace?: boolean;
    tuning?: LiveFaceRigTuning;
    hasNeutralCalibration?: boolean;
  }
): {
  faceParams: Partial<FaceParams>;
  mouthShape: Partial<MouthShape>;
} {
  const gain = options?.expressionGain ?? 1.0;
  const parts = options?.tuning?.parts;
  const swapLR = (name: string): string => {
    if (!options?.mirrorFace) return name;
    if (name.endsWith('Left')) return `${name.slice(0, -4)}Right`;
    if (name.endsWith('Right')) return `${name.slice(0, -5)}Left`;
    return name;
  };
  const g = (name: string): number => clamp((raw[swapLR(name)] ?? 0) * gain, 0, 1.5);
  const avg = (a: string, b: string): number => (g(a) + g(b)) * 0.5;

  const browOffset = parts?.brows?.restOffset ?? 0;
  const eyesOffset = parts?.eyes?.restOffset ?? 0;
  const jawOffset = parts?.jaw?.restOffset ?? 0;
  const lipsOffset = parts?.lips?.restOffset ?? 0;
  const cheeksOffset = parts?.cheeks?.restOffset ?? 0;
  const tongueOffset = parts?.tongue?.restOffset ?? 0;

  let blinkL = g('eyeBlinkLeft');
  let blinkR = g('eyeBlinkRight');
  if (options?.tuning?.blinkStabilizer !== false) {
    // Gently couple subtle dim-light asymmetric eyelid flutter while keeping deliberate winks intact
    if (Math.abs(blinkL - blinkR) < 0.28) {
      const avgB = (blinkL + blinkR) * 0.5;
      blinkL = avgB;
      blinkR = avgB;
    }
  }
  const blink = (blinkL + blinkR) * 0.5;
  const eyeWide = avg('eyeWideLeft', 'eyeWideRight');
  const eyeSquint = avg('eyeSquintLeft', 'eyeSquintRight');

  const upperLidOpen = clamp(1 + eyesOffset * 0.7 - blink * 1.12 + eyeWide * 0.38 - eyeSquint * 0.25, 0, 1.5);
  const lowerLidOpen = clamp(1 + eyesOffset * 0.45 - blink * 0.35 - eyeSquint * 0.48 + eyeWide * 0.15, 0, 1.45);
  const eyeOpen = clamp(1 + eyesOffset * 0.7 - blink * 1.08 + eyeWide * 0.32, 0, 1.5);

  const lookLeft = (g('eyeLookOutLeft') + g('eyeLookInRight')) * 0.5;
  const lookRight = (g('eyeLookInLeft') + g('eyeLookOutRight')) * 0.5;
  const lookUp = avg('eyeLookUpLeft', 'eyeLookUpRight');
  const lookDown = avg('eyeLookDownLeft', 'eyeLookDownRight');
  const eyeSign = options?.invertEyeGaze ? -1 : 1;
  const eyeYaw = clamp((lookLeft - lookRight) * 1.35 * eyeSign, -1, 1);
  const eyePitch = clamp((lookUp - lookDown) * 1.25, -1, 1);

  const browInnerUp = g('browInnerUp');
  const browOuterUp = avg('browOuterUpLeft', 'browOuterUpRight');
  const browDown = avg('browDownLeft', 'browDownRight');
  const browRaise = clamp(
    (browInnerUp * 0.55 + browOuterUp * 0.45) * 1.25 - browDown * 1.1 + browOffset * 1.15,
    -1,
    1.35
  );
  const browAngle = clamp(browDown * 0.85 - browInnerUp * 0.65, -1, 1);
  const browInner = clamp(browInnerUp * 1.25 - browDown * 1.05 + browOffset, -1, 1.2);
  const browMid = clamp((browInnerUp * 0.5 + browOuterUp * 0.5) * 1.15 - browDown * 0.9 + browOffset, -1, 1.2);
  const browOuter = clamp(browOuterUp * 1.25 - browDown * 0.65 + browOffset, -1, 1.2);

  const rawSmile = avg('mouthSmileLeft', 'mouthSmileRight');
  const rawFrown = avg('mouthFrownLeft', 'mouthFrownRight');
  const rawStretch = avg('mouthStretchLeft', 'mouthStretchRight');
  const rawPucker = g('mouthPucker');
  const rawFunnel = g('mouthFunnel');
  const rawJawOpen = g('jawOpen');
  const jawForward = g('jawForward');
  const rawMouthClose = g('mouthClose');
  const rawMouthPress = avg('mouthPressLeft', 'mouthPressRight');
  const rawUpperLipUp = avg('mouthUpperUpLeft', 'mouthUpperUpRight');
  const rawLowerLipDown = avg('mouthLowerDownLeft', 'mouthLowerDownRight');
  const rollUpper = g('mouthRollUpper');
  const rollLower = g('mouthRollLower');
  const shrugUpper = g('mouthShrugUpper');
  const cheekPuff = g('cheekPuff');
  const noseSneer = avg('noseSneerLeft', 'noseSneerRight');

  // Gate ambient closed-mouth webcam noise so the character's jaw stays sealed shut until you actually open your mouth.
  // Subtracting lip-seal channels (mouthClose/mouthPress) + a clean resting floor prevents ambient MediaPipe jitter from popping the jaw open.
  const baseJawFloor = options?.hasNeutralCalibration ? 0.025 : 0.085;
  const negJawTighten = Math.max(0, -jawOffset) * 0.45;
  const lipSealSuppress = rawMouthClose * 0.65 + rawMouthPress * 0.4;
  const gatedRawJaw = Math.max(0, rawJawOpen - baseJawFloor - negJawTighten - lipSealSuppress);
  const normalizedJaw = gatedRawJaw / Math.max(0.25, 1 - baseJawFloor);
  const jawOpen = clamp(normalizedJaw * 1.15 + Math.max(0, jawOffset) * 0.9, 0, 1.45);
  const isMouthClosed = jawOpen < 0.02;

  // Apply gentle resting noise floor to mouth expression channels when uncalibrated
  const gateAmbient = (v: number, floor: number) =>
    v <= floor ? 0 : (v - floor) / Math.max(0.2, 1 - floor);
  const mouthNoiseFloor = options?.hasNeutralCalibration ? 0.02 : 0.075;
  const smile = gateAmbient(rawSmile, mouthNoiseFloor);
  const frown = gateAmbient(rawFrown, mouthNoiseFloor);
  const stretch = gateAmbient(rawStretch, mouthNoiseFloor);
  const pucker = gateAmbient(rawPucker, options?.hasNeutralCalibration ? 0.03 : 0.1);
  const funnel = isMouthClosed ? 0 : gateAmbient(rawFunnel, 0.08);
  // While the mouth is closed, gate out small ambient lip-parting noise so upper/lower lips stay cleanly sealed
  const lipPartFloor = isMouthClosed ? 0.28 : 0.06;
  const upperLipUp = gateAmbient(rawUpperLipUp, lipPartFloor);
  const lowerLipDown = gateAmbient(rawLowerLipDown, lipPartFloor);

  // Explicit lip seal force: neutral at rest (preserves character's natural closeRest), tighter when Resting Jaw is pulled negative or lips pressed
  const explicitTighten = clamp(Math.max(0, -jawOffset) * 2.0, 0, 1);
  const mouthClose = clamp(
    Math.max(rawMouthClose * 0.9 + rawMouthPress * 0.55, explicitTighten),
    0,
    1
  );

  // OpenXR/GNM tongue channels (68-channel GNM models emit tongueUp/Down/Left/Right too)
  const tongueOut = clamp(g('tongueOut') + tongueOffset * 0.9, 0, 1.2);
  const tongueUp = g('tongueUp');
  const tongueDown = g('tongueDown');
  const tongueLift = clamp(tongueUp - tongueDown, -1, 1);
  const tongueTip = clamp((tongueUp - tongueDown) * 0.85 + tongueOut * 0.25, -1, 1);

  const faceParams: Partial<FaceParams> = {
    smile: round3(clamp(smile * 1.25 - frown * 1.05 + lipsOffset * 1.2, -1, 1.5)),
    mouthCornerY: round3(clamp(smile * 1.1 - frown * 1.1 + lipsOffset * 1.05, -1, 1.3)),
    mouthWidth: round3(clamp(stretch * 0.95 + smile * 0.45 - pucker * 1.05 - funnel * 0.45, -1, 1.3)),
    upperLipLift: round3(clamp(upperLipUp * 1.15 + (isMouthClosed ? 0 : shrugUpper * 0.35) - rollUpper * 0.6, -1, 1.1)),
    lowerLipDrop: round3(clamp(lowerLipDown * 1.15 - rollLower * 0.55, -1, 1.1)),
    mouthClose: round3(mouthClose),
    cheekPuff: round3(clamp(cheekPuff * 1.2 + cheeksOffset * 0.85, -0.5, 1.2)),
    nostrilFlare: round3(clamp(noseSneer * 1.25 + Math.max(0, cheeksOffset) * 0.5, 0, 1.5)),
    eyeOpen: round3(eyeOpen),
    upperLidOpen: round3(upperLidOpen),
    lowerLidOpen: round3(lowerLidOpen),
    eyeSquint: round3(clamp(eyeSquint * 1.15, 0, 1)),
    eyeYaw: round3(eyeYaw),
    eyePitch: round3(eyePitch),
    browRaise: round3(browRaise),
    browAngle: round3(browAngle),
    browInner: round3(browInner),
    browMid: round3(browMid),
    browOuter: round3(browOuter),
  };

  const mouthShape: Partial<MouthShape> = {
    // Use direct jaw bone amount so smiling/puckering/ambient noise NEVER forces the procedural jaw open when your mouth is closed
    useDirectMorphs: true,
    jawBoneAmount: round3(jawOpen),
    openAh: round3(isMouthClosed ? 0 : clamp(jawOpen * 1.18, 0, 1.45)),
    jawForward: round3(clamp(jawForward * 1.1, -1, 1)),
    close: round3(isMouthClosed ? mouthClose : clamp(rawMouthClose * 0.85 + rawMouthPress * 0.45, 0, 1)),
    roundOo: round3(clamp(pucker * 1.1 + funnel * 0.55, 0, 1.35)),
    pursed: round3(clamp(pucker * 1.05, 0, 1)),
    mouthFunnelO: round3(clamp(funnel * 1.15, 0, 1)),
    wideEe: round3(clamp(stretch * 1.0 + smile * 0.45, 0, 1.35)),
    smile: round3(clamp(smile * 1.15 + Math.max(0, lipsOffset) * 0.9, 0, 1.45)),
    snarl: round3(clamp(noseSneer * 0.85 + upperLipUp * 0.5 - frown * 0.7, -1, 1)),
    upperLipRoll: round3(clamp(rollUpper * 1.1, -1, 1)),
    lowerLipRoll: round3(clamp(rollLower * 1.1, -1, 1)),
    upperLipRaise: round3(clamp(upperLipUp * 1.05, -1, 1)),
    lowerLipRaise: round3(clamp(-lowerLipDown * 1.05, -1, 1)),
    cheekPuff: round3(clamp(cheekPuff * 1.15 + cheeksOffset * 0.8, -0.35, 1.2)),
    teeth: round3(isMouthClosed ? 0 : clamp(jawOpen * 0.95 + upperLipUp * 0.35, 0, 1.35)),
    tongueOut: round3(clamp(tongueOut, 0, 1.2)),
    tongueLift: round3(tongueLift),
    tongueTip: round3(tongueTip),
  };

  if (options?.includeRawMorphOverrides !== false) {
    const morphOverrides: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
      const targetKey = swapLR(k);
      let scaled = clamp(v * gain, 0, 1.25);
      // Sync gated jawOpen onto raw ARKit morph targets so imported GLB rigs also stay closed when your mouth is closed
      if (targetKey === 'jawOpen') {
        scaled = jawOpen;
      } else if (
        (targetKey === 'browInnerUp' || targetKey === 'browOuterUpLeft' || targetKey === 'browOuterUpRight') &&
        browOffset > 0
      ) {
        scaled = clamp(scaled + browOffset * 0.85, 0, 1.25);
      } else if ((targetKey === 'browDownLeft' || targetKey === 'browDownRight') && browOffset < 0) {
        scaled = clamp(scaled + -browOffset * 0.85, 0, 1.25);
      } else if ((targetKey === 'mouthSmileLeft' || targetKey === 'mouthSmileRight') && lipsOffset > 0) {
        scaled = clamp(scaled + lipsOffset * 0.85, 0, 1.25);
      } else if ((targetKey === 'mouthFrownLeft' || targetKey === 'mouthFrownRight') && lipsOffset < 0) {
        scaled = clamp(scaled + -lipsOffset * 0.85, 0, 1.25);
      } else if (targetKey === 'tongueOut' && tongueOffset !== 0) {
        scaled = clamp(scaled + tongueOffset * 0.85, 0, 1.25);
      } else if ((targetKey === 'eyeWideLeft' || targetKey === 'eyeWideRight') && eyesOffset > 0) {
        scaled = clamp(scaled + eyesOffset * 0.75, 0, 1.25);
      } else if ((targetKey === 'eyeBlinkLeft' || targetKey === 'eyeBlinkRight') && eyesOffset < 0) {
        scaled = clamp(scaled + -eyesOffset * 0.75, 0, 1.25);
      }

      const finalClamped = clamp(scaled, 0, 1);
      if (finalClamped > 0.004) {
        morphOverrides[targetKey] = round3(finalClamped);
      }
    }
    // Also inject resting offsets even if raw channel was 0
    if (jawOpen > 0.004) {
      morphOverrides.jawOpen = round3(clamp(jawOpen, 0, 1));
    } else {
      delete morphOverrides.jawOpen;
    }
    if (browOffset > 0.01) {
      for (const bk of ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight']) {
        morphOverrides[bk] = round3(clamp(Math.max(morphOverrides[bk] ?? 0, browOffset * 0.85), 0, 1));
      }
    } else if (browOffset < -0.01) {
      for (const bk of ['browDownLeft', 'browDownRight']) {
        morphOverrides[bk] = round3(clamp(Math.max(morphOverrides[bk] ?? 0, -browOffset * 0.85), 0, 1));
      }
    }
    if (lipsOffset > 0.01) {
      for (const sk of ['mouthSmileLeft', 'mouthSmileRight']) {
        morphOverrides[sk] = round3(clamp(Math.max(morphOverrides[sk] ?? 0, lipsOffset * 0.85), 0, 1));
      }
    } else if (lipsOffset < -0.01) {
      for (const fk of ['mouthFrownLeft', 'mouthFrownRight']) {
        morphOverrides[fk] = round3(clamp(Math.max(morphOverrides[fk] ?? 0, -lipsOffset * 0.85), 0, 1));
      }
    }
    if (tongueOffset > 0.01) {
      morphOverrides.tongueOut = round3(
        clamp(Math.max(morphOverrides.tongueOut ?? 0, tongueOffset * 0.85), 0, 1)
      );
    }
    mouthShape.morphOverrides = morphOverrides;
  }

  return { faceParams, mouthShape };
}

/**
 * Local real-time Face Tracker combining:
 * 1. Instant local browser face landmarks + 52 blendshapes + 3D head pose (MediaPipe GPU/WASM)
 * 2. Optional user-loaded GNM ONNX predictor running locally via onnxruntime-web (WebGPU -> WASM)
 * 3. Per-part Gain / Sensitivity / Resting Offset, Guided Personal Calibration, and Low-Light Boost
 */
export class LocalGnmFaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private initPromise: Promise<void> | null = null;
  private onnxSession: ort.InferenceSession | null = null;
  private onnxInfo: GnmOnnxModelInfo | null = null;
  private cropCanvas: HTMLCanvasElement | null = null;
  private cropCtx: CanvasRenderingContext2D | null = null;
  private lowLightCanvas: HTMLCanvasElement | null = null;
  private lowLightCtx: CanvasRenderingContext2D | null = null;
  private onnxBusy = false;
  private lastOnnxBlendshapes: Record<string, number> | null = null;
  private lastVideoTime = -1;

  private neutralHead: StoryFaceHeadPose = { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };
  private smoothHead: StoryFaceHeadPose = { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };
  private smoothBlendshapes: Record<string, number> = {};
  private latestRawHead: StoryFaceHeadPose = { turnLRDeg: 0, tiltFBDeg: 0, tiltLRDeg: 0 };

  public async init(): Promise<void> {
    if (this.landmarker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_ROOT);
      try {
        this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_FACE_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.35,
          minFacePresenceConfidence: 0.35,
          minTrackingConfidence: 0.35,
        });
      } catch {
        this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: MEDIAPIPE_FACE_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.35,
          minFacePresenceConfidence: 0.35,
          minTrackingConfidence: 0.35,
        });
      }
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  /**
   * Loads an exported GNM ONNX facial blendshape predictor model locally on WebGPU (with WASM fallback).
   */
  public async loadCustomGnmOnnxModel(file: File): Promise<GnmOnnxModelInfo> {
    if (!ort.env.wasm.wasmPaths) {
      ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
    }
    const buffer = new Uint8Array(await file.arrayBuffer());
    const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;

    let session: ort.InferenceSession;
    let provider: 'webgpu' | 'wasm' = 'wasm';

    if (hasWebGpu) {
      try {
        session = await ort.InferenceSession.create(buffer, {
          executionProviders: ['webgpu', 'wasm'],
          graphOptimizationLevel: 'all',
        });
        provider = 'webgpu';
      } catch {
        session = await ort.InferenceSession.create(buffer, {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all',
        });
        provider = 'wasm';
      }
    } else {
      session = await ort.InferenceSession.create(buffer, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      provider = 'wasm';
    }

    const inputName = session.inputNames[0] ?? 'input';
    const outputName = session.outputNames[0] ?? 'output';

    let inputHeight = 224;
    let inputWidth = 224;
    let isNhwc = false;
    const meta = (
      session as unknown as {
        inputMetadata?: Array<{ dimensions?: Array<number | string> }>;
      }
    ).inputMetadata?.[0];
    const dims = meta?.dimensions;
    if (Array.isArray(dims) && dims.length === 4) {
      const d1 = typeof dims[1] === 'number' && dims[1] > 0 ? dims[1] : null;
      const d2 = typeof dims[2] === 'number' && dims[2] > 0 ? dims[2] : null;
      const d3 = typeof dims[3] === 'number' && dims[3] > 0 ? dims[3] : null;
      if (d3 === 3 && d1 && d2) {
        isNhwc = true;
        inputHeight = d1;
        inputWidth = d2;
      } else if (d1 === 3 && d2 && d3) {
        isNhwc = false;
        inputHeight = d2;
        inputWidth = d3;
      }
    }

    let outputChannels = 68;
    const outMeta = (
      session as unknown as {
        outputMetadata?: Array<{ dimensions?: Array<number | string> }>;
      }
    ).outputMetadata?.[0];
    const outDims = outMeta?.dimensions;
    if (Array.isArray(outDims) && outDims.length >= 1) {
      const lastDim = outDims[outDims.length - 1];
      if (typeof lastDim === 'number' && lastDim > 0) {
        outputChannels = lastDim;
      }
    }

    if (this.onnxSession) {
      await this.onnxSession.release().catch(() => {});
    }
    this.onnxSession = session;
    this.lastOnnxBlendshapes = null;
    this.onnxInfo = {
      fileName: file.name,
      provider,
      inputName,
      outputName,
      inputWidth,
      inputHeight,
      isNhwc,
      outputChannels,
    };

    if (!this.cropCanvas) {
      this.cropCanvas = document.createElement('canvas');
      this.cropCtx = this.cropCanvas.getContext('2d', { willReadFrequently: true });
    }
    this.cropCanvas.width = inputWidth;
    this.cropCanvas.height = inputHeight;

    return this.onnxInfo;
  }

  public unloadCustomGnmOnnxModel(): void {
    if (this.onnxSession) {
      void this.onnxSession.release().catch(() => {});
      this.onnxSession = null;
    }
    this.onnxInfo = null;
    this.lastOnnxBlendshapes = null;
  }

  public getOnnxModelInfo(): GnmOnnxModelInfo | null {
    return this.onnxInfo;
  }

  public getActiveEngineKind(): FaceTrackerEngineKind {
    if (this.onnxInfo) {
      return this.onnxInfo.provider === 'webgpu' ? 'gnm-onnx-webgpu' : 'gnm-onnx-wasm';
    }
    return 'mediapipe-gpu';
  }

  /**
   * Sets the current observed head rotation as neutral (0 deg).
   */
  public recenterNeutralPose(): void {
    this.neutralHead = {
      turnLRDeg: this.latestRawHead.turnLRDeg,
      tiltFBDeg: this.latestRawHead.tiltFBDeg,
      tiltLRDeg: this.latestRawHead.tiltLRDeg,
    };
  }

  private dispatchOnnxFaceInference(
    source: HTMLVideoElement | HTMLCanvasElement,
    landmarks: Array<{ x: number; y: number }>
  ): void {
    if (!this.onnxSession || !this.onnxInfo || !this.cropCanvas || !this.cropCtx || this.onnxBusy) {
      return;
    }
    const vw = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
    const vh = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
    if (vw < 8 || vh < 8) return;

    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    for (let i = 0; i < landmarks.length; i += 2) {
      const p = landmarks[i];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const cx = (minX + maxX) * 0.5 * vw;
    const cy = (minY + maxY) * 0.5 * vh;
    const boxSize = Math.max((maxX - minX) * vw, (maxY - minY) * vh) * 1.45;
    const sx = clamp(cx - boxSize * 0.5, 0, Math.max(0, vw - 4));
    const sy = clamp(cy - boxSize * 0.5, 0, Math.max(0, vh - 4));
    const sw = clamp(boxSize, 4, vw - sx);
    const sh = clamp(boxSize, 4, vh - sy);

    const { inputWidth, inputHeight, isNhwc, inputName, outputName } = this.onnxInfo;
    this.cropCtx.drawImage(source, sx, sy, sw, sh, 0, 0, inputWidth, inputHeight);
    const imgData = this.cropCtx.getImageData(0, 0, inputWidth, inputHeight).data;

    const pixelCount = inputWidth * inputHeight;
    const floatData = new Float32Array(pixelCount * 3);
    if (isNhwc) {
      for (let i = 0, j = 0; i < pixelCount; i++, j += 4) {
        floatData[i * 3] = imgData[j] / 255;
        floatData[i * 3 + 1] = imgData[j + 1] / 255;
        floatData[i * 3 + 2] = imgData[j + 2] / 255;
      }
    } else {
      for (let i = 0, j = 0; i < pixelCount; i++, j += 4) {
        floatData[i] = imgData[j] / 255;
        floatData[pixelCount + i] = imgData[j + 1] / 255;
        floatData[pixelCount * 2 + i] = imgData[j + 2] / 255;
      }
    }

    const shape = isNhwc
      ? [1, inputHeight, inputWidth, 3]
      : [1, 3, inputHeight, inputWidth];
    const tensor = new ort.Tensor('float32', floatData, shape);
    this.onnxBusy = true;

    void this.onnxSession
      .run({ [inputName]: tensor })
      .then((outputs) => {
        const out = outputs[outputName] ?? Object.values(outputs)[0];
        if (!out || !(out.data instanceof Float32Array)) return;
        const arr = out.data;
        const names = arr.length >= 68 ? OPENXR_68_NAMES : ARKIT_52_NAMES;
        const mapped: Record<string, number> = {};
        const count = Math.min(arr.length, names.length);
        for (let i = 0; i < count; i++) {
          mapped[names[i]] = clamp(arr[i], 0, 1);
        }
        this.lastOnnxBlendshapes = mapped;
      })
      .catch(() => {
        // Keep last valid blendshapes if a single frame fails
      })
      .finally(() => {
        this.onnxBusy = false;
      });
  }

  /**
   * Processes one video frame locally and returns calibrated, tuned, smoothed facial rig data.
   */
  public processVideoFrame(
    video: HTMLVideoElement,
    nowMs: number,
    options?: {
      smoothing?: number;
      expressionGain?: number;
      headGain?: number;
      invert?: Partial<LiveFaceInvertOptions>;
      tuning?: LiveFaceRigTuning;
      calibration?: LiveFaceCalibrationProfile | null;
    }
  ): LiveFaceCaptureFrame | null {
    if (!this.landmarker || video.readyState < 2 || video.videoWidth < 8) {
      return null;
    }
    if (video.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = video.currentTime;

    const tuning = options?.tuning;
    const lowLightBoost = Boolean(tuning?.lowLightBoost);
    let detectInput: HTMLVideoElement | HTMLCanvasElement = video;

    if (lowLightBoost) {
      if (!this.lowLightCanvas) {
        this.lowLightCanvas = document.createElement('canvas');
        this.lowLightCtx = this.lowLightCanvas.getContext('2d');
      }
      const tw = Math.min(360, video.videoWidth);
      const th = Math.max(8, Math.round((tw / Math.max(1, video.videoWidth)) * video.videoHeight));
      if (this.lowLightCanvas.width !== tw || this.lowLightCanvas.height !== th) {
        this.lowLightCanvas.width = tw;
        this.lowLightCanvas.height = th;
      }
      if (this.lowLightCtx) {
        this.lowLightCtx.filter = 'brightness(1.42) contrast(1.24) saturate(0.95)';
        this.lowLightCtx.drawImage(video, 0, 0, tw, th);
        this.lowLightCtx.filter = 'none';
        detectInput = this.lowLightCanvas;
      }
    }

    const result = this.landmarker.detectForVideo(detectInput, nowMs);
    const landmarks = result.faceLandmarks?.[0];
    if (!landmarks || landmarks.length === 0) {
      const zeroLevels: Record<LiveFacePartId, number> = {
        brows: 0,
        eyes: 0,
        jaw: 0,
        lips: 0,
        cheeks: 0,
        tongue: 0,
        head: 0,
      };
      return {
        active: true,
        hasFace: false,
        timestampMs: nowMs,
        engine: this.getActiveEngineKind(),
        faceParams: {},
        mouthShape: {},
        headPose: { ...this.smoothHead },
        blendshapes: {},
        rawBlendshapes: {},
        partLevels: zeroLevels,
        rawPartLevels: zeroLevels,
      };
    }

    // Extract base blendshapes from MediaPipe FaceLandmarker
    const mpBlendshapes: Record<string, number> = {};
    const categories = result.faceBlendshapes?.[0]?.categories;
    if (categories) {
      for (let i = 0; i < categories.length; i++) {
        const c = categories[i];
        if (c.categoryName && c.categoryName !== '_neutral') {
          mpBlendshapes[c.categoryName] = c.score;
        }
      }
    }

    // If user loaded a custom GNM ONNX WebGPU model, run async cropped inference and overlay its weights
    if (this.onnxSession && this.onnxInfo) {
      this.dispatchOnnxFaceInference(detectInput, landmarks);
    }

    const rawBlendshapes = this.lastOnnxBlendshapes
      ? { ...mpBlendshapes, ...this.lastOnnxBlendshapes }
      : mpBlendshapes;

    // Apply personal Guided Calibration + per-part Sensitivity & Gain
    const calibration = options?.calibration;
    const shapedBlendshapes: Record<string, number> = {};
    for (const [key, rawVal] of Object.entries(rawBlendshapes)) {
      const calibrated = applyCalibrationToChannel(key, rawVal, calibration);
      const partId = getPartIdForBlendshape(key);
      const partTuning = tuning?.parts?.[partId] ?? DEFAULT_PART_TUNING;
      shapedBlendshapes[key] = shapeChannelSignal(calibrated, partTuning);
    }

    // Exponential temporal smoothing (slightly steadier when Low-Light Boost is enabled)
    const baseSmoothing = tuning?.smoothing ?? options?.smoothing ?? 0.34;
    const effectiveSmoothing = clamp(baseSmoothing + (lowLightBoost ? 0.14 : 0), 0.05, 0.9);
    const alpha = clamp(1 - effectiveSmoothing, 0.1, 0.95);
    for (const [key, val] of Object.entries(shapedBlendshapes)) {
      const prev = this.smoothBlendshapes[key] ?? val;
      this.smoothBlendshapes[key] = prev + (val - prev) * alpha;
    }

    // Extract 3D head pose from facial transformation matrix
    const mat = result.facialTransformationMatrixes?.[0]?.data;
    if (mat) {
      this.latestRawHead = extractHeadPoseFromMatrix(mat);
    }
    const headPart = tuning?.parts?.head ?? DEFAULT_PART_TUNING;
    const headGain = (options?.headGain ?? 1.0) * headPart.gain;
    const headSens = clamp(headPart.sensitivity, 0, 1);
    const headDeadzoneDeg = headSens < 0.5 ? (0.5 - headSens) * 7.5 : 0;
    const applyHeadDeadzone = (deg: number) => {
      if (Math.abs(deg) <= headDeadzoneDeg) return 0;
      const mag = Math.abs(deg) - headDeadzoneDeg;
      const curve = headSens > 0.5 ? Math.pow(mag / 40, 1 - (headSens - 0.5) * 0.45) * 40 : mag;
      return Math.sign(deg) * curve;
    };

    const inv = options?.invert;
    const turnSign = inv?.turnLR ? -1 : 1;
    const nodSign = inv?.tiltFB ? -1 : 1;
    const tiltSign = inv?.tiltLR ? -1 : 1;
    const headPitchOffsetDeg = headPart.restOffset * 36;

    const rawDeltaTurn = (this.latestRawHead.turnLRDeg ?? 0) - (this.neutralHead.turnLRDeg ?? 0);
    const rawDeltaTiltFB = (this.latestRawHead.tiltFBDeg ?? 0) - (this.neutralHead.tiltFBDeg ?? 0);
    const rawDeltaTiltLR = (this.latestRawHead.tiltLRDeg ?? 0) - (this.neutralHead.tiltLRDeg ?? 0);

    const targetTurn = clamp(applyHeadDeadzone(rawDeltaTurn) * headGain * turnSign, -65, 65);
    const targetTiltFB = clamp(
      applyHeadDeadzone(rawDeltaTiltFB) * headGain * nodSign + headPitchOffsetDeg,
      -42,
      42
    );
    const targetTiltLR = clamp(applyHeadDeadzone(rawDeltaTiltLR) * headGain * tiltSign, -42, 42);

    const headAlpha = clamp(alpha * 0.85, 0.1, 0.88);
    this.smoothHead = {
      turnLRDeg: round3(
        (this.smoothHead.turnLRDeg ?? 0) + (targetTurn - (this.smoothHead.turnLRDeg ?? 0)) * headAlpha
      ),
      tiltFBDeg: round3(
        (this.smoothHead.tiltFBDeg ?? 0) + (targetTiltFB - (this.smoothHead.tiltFBDeg ?? 0)) * headAlpha
      ),
      tiltLRDeg: round3(
        (this.smoothHead.tiltLRDeg ?? 0) + (targetTiltLR - (this.smoothHead.tiltLRDeg ?? 0)) * headAlpha
      ),
    };

    const { faceParams, mouthShape } = mapBlendshapesToRigFrame(this.smoothBlendshapes, {
      expressionGain: options?.expressionGain ?? 1.0,
      includeRawMorphOverrides: true,
      invertEyeGaze: Boolean(inv?.eyeGaze),
      mirrorFace: Boolean(inv?.mirrorFace),
      tuning,
      hasNeutralCalibration: Boolean(calibration?.completedSteps?.includes('neutral')),
    });

    const partLevels = computePartSignalLevels(this.smoothBlendshapes, this.smoothHead);
    // Reflect gated jaw openness on the Jaw VU meter so it cleanly reads 0% when your mouth is closed
    partLevels.jaw = round3(clamp(mouthShape.jawBoneAmount ?? mouthShape.openAh ?? 0, 0, 1));
    const rawPartLevels = computePartSignalLevels(rawBlendshapes, {
      turnLRDeg: rawDeltaTurn,
      tiltFBDeg: rawDeltaTiltFB,
      tiltLRDeg: rawDeltaTiltLR,
    });

    // Subsample landmarks (every 3rd point -> ~160 crisp overlay dots) for lightweight canvas drawing
    const landmarks2D: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < landmarks.length; i += 3) {
      landmarks2D.push({ x: landmarks[i].x, y: landmarks[i].y });
    }

    return {
      active: true,
      hasFace: true,
      timestampMs: nowMs,
      engine: this.getActiveEngineKind(),
      faceParams,
      mouthShape,
      headPose: { ...this.smoothHead },
      blendshapes: { ...this.smoothBlendshapes },
      rawBlendshapes,
      partLevels,
      rawPartLevels,
      landmarks2D,
    };
  }

  public dispose(): void {
    this.unloadCustomGnmOnnxModel();
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // ignore
      }
      this.landmarker = null;
    }
    this.initPromise = null;
    this.cropCanvas = null;
    this.cropCtx = null;
    this.lowLightCanvas = null;
    this.lowLightCtx = null;
  }
}
