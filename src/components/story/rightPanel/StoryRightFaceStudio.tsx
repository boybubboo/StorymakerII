import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Circle,
  Eye,
  Key,
  MousePointer2,
  RotateCcw,
  Save,
  Smile,
  Square,
  Trash2,
  Video,
} from 'lucide-react';
import {
  DEFAULT_FACE,
  MOOD_PRESETS,
  type FaceParams,
} from '../../../three/animation/voiceDirector';
import { PROCEDURAL_TEETH_STYLE_OPTIONS } from '../../../three/facialRig/proceduralFaceRig';
import type {
  LiveFaceCalibrationProfile,
  LiveFaceCaptureFrame,
  LiveFaceRigTuning,
} from '../../../three/facialRig/gnmFaceTracker';
import type { ProceduralTeethStyle } from '../../../types/motion';
import type {
  StoryFaceHeadPose,
  StoryFaceTeethConfig,
  StorySceneItem,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  FACE_REGION_META,
  type StoryFaceRegion,
} from '../leftPanel/StoryFaceMannequinPicker';
import { clampNum, STORY_EXPRESSION_PRESETS } from '../storyHelpers';
import { evaluateLayeredCharacterMotionAndFace } from '../storyLayerCurveHelpers';
import {
  getPinIdsForFaceRegion,
  StoryFacePinControllers,
} from './StoryFacePinControllers';
import { SliderNumericPair } from './StoryRightShared';
import { StoryLiveFaceRigPanel } from './StoryLiveFaceRigPanel';

interface FaceSliderSpec {
  key: keyof FaceParams;
  label: string;
  min: number;
  max: number;
  step: number;
}

const ALL_SLIDERS_BY_KEY: Record<string, FaceSliderSpec> = {
  smile: { key: 'smile', label: 'Smile / Frown', min: -1, max: 1.5, step: 0.02 },
  mouthCornerY: { key: 'mouthCornerY', label: 'Corners Up / Down', min: -1, max: 1.2, step: 0.02 },
  mouthWidth: { key: 'mouthWidth', label: 'Mouth Width (Pucker ↔ Wide)', min: -1, max: 1.2, step: 0.02 },
  upperLipLift: { key: 'upperLipLift', label: 'Upper Lip Lift / Sneer', min: -1, max: 1, step: 0.02 },
  lowerLipDrop: { key: 'lowerLipDrop', label: 'Lower Lip Drop / Pout', min: -1, max: 1, step: 0.02 },
  mouthClose: { key: 'mouthClose', label: 'Lip Seal / Mouth Close', min: 0, max: 1, step: 0.02 },
  cheekPuff: { key: 'cheekPuff', label: 'Cheek Puff / Hollow', min: -0.5, max: 1, step: 0.02 },
  nostrilFlare: { key: 'nostrilFlare', label: 'Nostril Flare', min: 0, max: 1.5, step: 0.02 },
  eyeOpen: { key: 'eyeOpen', label: 'Overall Eye Open', min: 0, max: 1.5, step: 0.02 },
  upperLidOpen: { key: 'upperLidOpen', label: 'Upper Eyelid Open', min: 0, max: 1.5, step: 0.02 },
  lowerLidOpen: { key: 'lowerLidOpen', label: 'Lower Eyelid Open', min: 0, max: 1.5, step: 0.02 },
  eyelidAngle: { key: 'eyelidAngle', label: 'Eyelid Angle (Uncertain ↔ Displeased)', min: -1, max: 1, step: 0.02 },
  eyeSquint: { key: 'eyeSquint', label: 'Eye Squint', min: 0, max: 1, step: 0.02 },
  eyeYaw: { key: 'eyeYaw', label: 'Eyeball Gaze L / R', min: -1, max: 1, step: 0.02 },
  eyePitch: { key: 'eyePitch', label: 'Eyeball Gaze Down / Up', min: -1, max: 1, step: 0.02 },
  browRaise: { key: 'browRaise', label: 'Brow Raise', min: -1, max: 1.2, step: 0.02 },
  browAngle: { key: 'browAngle', label: 'Brow Tilt / Angle', min: -1, max: 1, step: 0.02 },
  browInner: { key: 'browInner', label: 'Inner Brow', min: -1, max: 1, step: 0.02 },
  browMid: { key: 'browMid', label: 'Mid Brow Arch', min: -1, max: 1, step: 0.02 },
  browOuter: { key: 'browOuter', label: 'Outer Brow Tail', min: -1, max: 1, step: 0.02 },
  upperTeethSlide: { key: 'upperTeethSlide', label: 'Upper Teeth Slide (Up/Down)', min: -1, max: 1, step: 0.02 },
  upperTeethDepth: { key: 'upperTeethDepth', label: 'Upper Teeth Depth (Back/Fwd)', min: -1, max: 1, step: 0.02 },
  upperTeethHeight: { key: 'upperTeethHeight', label: 'Upper Teeth Height', min: -1, max: 1, step: 0.02 },
  lowerTeethSlide: { key: 'lowerTeethSlide', label: 'Lower Teeth Slide (Up/Down)', min: -1, max: 1, step: 0.02 },
  lowerTeethDepth: { key: 'lowerTeethDepth', label: 'Lower Teeth Depth (Back/Fwd)', min: -1, max: 1, step: 0.02 },
  lowerTeethHeight: { key: 'lowerTeethHeight', label: 'Lower Teeth Height', min: -1, max: 1, step: 0.02 },
};

const FACE_GROUP_SPECS: { id: string; title: string; keys: (keyof FaceParams)[] }[] = [
  {
    id: 'mouth',
    title: 'Mouth & Lips',
    keys: ['smile', 'mouthCornerY', 'mouthWidth', 'upperLipLift', 'lowerLipDrop', 'mouthClose'],
  },
  {
    id: 'cheeksNose',
    title: 'Cheeks & Nostrils',
    keys: ['cheekPuff', 'nostrilFlare'],
  },
  {
    id: 'eyes',
    title: 'Eyes, Eyelids & Eyeballs',
    keys: ['eyeOpen', 'upperLidOpen', 'lowerLidOpen', 'eyelidAngle', 'eyeSquint', 'eyeYaw', 'eyePitch'],
  },
  {
    id: 'brows',
    title: 'Eyebrows',
    keys: ['browRaise', 'browAngle', 'browInner', 'browMid', 'browOuter'],
  },
  {
    id: 'teeth',
    title: 'Upper & Lower Teeth',
    keys: [
      'upperTeethSlide',
      'upperTeethDepth',
      'upperTeethHeight',
      'lowerTeethSlide',
      'lowerTeethDepth',
      'lowerTeethHeight',
    ],
  },
];

const REGION_SLIDER_KEYS: Record<StoryFaceRegion, (keyof FaceParams)[]> = {
  head: [],
  eyebrows: ['browRaise', 'browAngle', 'browInner', 'browMid', 'browOuter'],
  eyelids: ['upperLidOpen', 'lowerLidOpen', 'eyelidAngle', 'eyeSquint'],
  eyes: ['eyeOpen', 'eyeYaw', 'eyePitch'],
  nostrils: ['nostrilFlare'],
  cheeks: ['cheekPuff'],
  upperLip: ['upperLipLift', 'smile', 'mouthWidth', 'mouthClose'],
  lowerLip: ['lowerLipDrop', 'mouthCornerY', 'mouthWidth', 'mouthClose'],
  upperTeeth: ['upperTeethSlide', 'upperTeethDepth', 'upperTeethHeight'],
  lowerTeeth: ['lowerTeethSlide', 'lowerTeethDepth', 'lowerTeethHeight'],
  tongue: [],
};

interface HeadSliderSpec {
  key: keyof StoryFaceHeadPose;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}

const HEAD_SLIDERS: HeadSliderSpec[] = [
  { key: 'tiltLRDeg', label: 'Head Tilt Left / Right', min: -45, max: 45, step: 1, unit: '°' },
  { key: 'tiltFBDeg', label: 'Head Tilt Back / Forward', min: -45, max: 45, step: 1, unit: '°' },
  { key: 'turnLRDeg', label: 'Head Turn Left / Right', min: -75, max: 75, step: 1, unit: '°' },
  { key: 'shiftFB', label: 'Head Shift Forward / Back', min: -0.18, max: 0.18, step: 0.005, unit: 'm' },
  { key: 'shiftLR', label: 'Head Shift Left / Right', min: -0.18, max: 0.18, step: 0.005, unit: 'm' },
];

export type HeadPuppetMode = 'off' | 'preview' | 'armed' | 'record';

export interface HeadPuppetSettings {
  mode: HeadPuppetMode;
  smoothing: number;
  range: number;
  lockTilt: boolean;
  lockTurn: boolean;
}

interface StoryRightFaceStudioProps {
  sceneItem: StorySceneItem;
  playhead: number;
  sceneDuration: number;
  selectedFaceRegion?: StoryFaceRegion | null;
  isExpressionPresetMode?: boolean;
  customExpressionOverrides?: Record<string, Partial<FaceParams>>;
  headPuppet?: HeadPuppetSettings;
  onChangeHeadPuppet?: (patch: Partial<HeadPuppetSettings>) => void;
  onToggleRecordHeadPuppet?: () => void;
  onClearHeadPuppetLayer?: (charId: string) => void;
  liveFaceCamOpen?: boolean;
  liveFaceCaptureRef?: React.MutableRefObject<LiveFaceCaptureFrame | null>;
  liveFaceTuning?: LiveFaceRigTuning;
  liveFaceCalibration?: LiveFaceCalibrationProfile | null;
  onChangeLiveFaceTuning?: (next: LiveFaceRigTuning) => void;
  onChangeLiveFaceCalibration?: (next: LiveFaceCalibrationProfile | null) => void;
  onOpenLiveFaceCam?: () => void;
  onRecenterLiveFaceHead?: () => void;
  onToggleLiveFaceCam?: () => void;
  onClearLiveFaceCamLayer?: (charId: string) => void;
  onSelectFaceRegion?: (region: StoryFaceRegion | null) => void;
  onExitExpressionPresetMode?: () => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onKeyFaceExpression?: (
    itemId: string,
    expressionId: string,
    faceParams: Partial<FaceParams>
  ) => void;
  onSaveExpressionOverride?: (
    expressionId: string,
    faceParams: Partial<FaceParams>
  ) => void;
}

export const StoryRightFaceStudio: React.FC<StoryRightFaceStudioProps> = ({
  sceneItem,
  playhead,
  sceneDuration,
  selectedFaceRegion = null,
  isExpressionPresetMode = false,
  customExpressionOverrides,
  headPuppet,
  onChangeHeadPuppet,
  onToggleRecordHeadPuppet,
  onClearHeadPuppetLayer,
  liveFaceCamOpen = false,
  liveFaceCaptureRef,
  liveFaceTuning,
  liveFaceCalibration = null,
  onChangeLiveFaceTuning,
  onChangeLiveFaceCalibration,
  onOpenLiveFaceCam,
  onRecenterLiveFaceHead,
  onToggleLiveFaceCam,
  onClearLiveFaceCamLayer,
  onSelectFaceRegion,
  onExitExpressionPresetMode,
  onUpdateSceneItem,
  onKeyFaceExpression,
  onSaveExpressionOverride,
}) => {
  const [keyedNotice, setKeyedNotice] = useState(false);
  const [savedDefaultNotice, setSavedDefaultNotice] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    head: false,
    mouth: false,
    cheeksNose: false,
    eyes: false,
    brows: false,
    teeth: false,
  });

  const evalNow = useMemo(
    () => evaluateLayeredCharacterMotionAndFace(sceneItem, playhead, sceneDuration),
    [sceneItem, playhead, sceneDuration]
  );

  const activeExpressionId = evalNow.expressionId ?? sceneItem.expressionId ?? 'neutral';

  const presetBaseFace = useMemo<Required<FaceParams>>(() => {
    const expPreset = STORY_EXPRESSION_PRESETS.find((e) => e.id === activeExpressionId);
    const moodDef = MOOD_PRESETS.find((m) => m.id === (expPreset?.moodId ?? 'neutral'));
    const savedOverride = customExpressionOverrides?.[activeExpressionId] ?? {};
    const base = {
      ...DEFAULT_FACE,
      ...(moodDef?.face ?? {}),
      ...savedOverride,
    };
    const defFace = sceneItem.defaultFaceParams;
    return {
      ...base,
      upperLidOpen:
        defFace?.upperLidOpen !== undefined
          ? clampNum(
              (base.upperLidOpen ?? DEFAULT_FACE.upperLidOpen) +
                (defFace.upperLidOpen - DEFAULT_FACE.upperLidOpen),
              0,
              1.5
            )
          : base.upperLidOpen,
      lowerLidOpen:
        defFace?.lowerLidOpen !== undefined
          ? clampNum(
              (base.lowerLidOpen ?? DEFAULT_FACE.lowerLidOpen) +
                (defFace.lowerLidOpen - DEFAULT_FACE.lowerLidOpen),
              0,
              1.5
            )
          : base.lowerLidOpen,
    };
  }, [activeExpressionId, customExpressionOverrides, sceneItem.defaultFaceParams]);

  const effectiveFace = useMemo<Required<FaceParams>>(
    () => ({
      ...presetBaseFace,
      ...(evalNow.faceParams ?? sceneItem.faceParams ?? {}),
    }),
    [presetBaseFace, evalNow.faceParams, sceneItem.faceParams]
  );

  const hasFaceKeyNearPlayhead = useMemo(
    () =>
      (sceneItem.keyframes ?? []).some(
        (k) =>
          (k.kind === 'face' || Boolean(k.faceParams) || Boolean(k.expressionId)) &&
          Math.abs(k.time - playhead) <= 0.025
      ),
    [sceneItem.keyframes, playhead]
  );

  const updateFaceField = (patch: Partial<FaceParams>) => {
    const mergedPatch: Partial<FaceParams> = { ...patch };

    // Keep browRaise & browAngle coupled to browInner/Mid/Outer so they visibly drive the rig
    if ('browRaise' in patch || 'browAngle' in patch) {
      const nextRaise = patch.browRaise ?? effectiveFace.browRaise ?? 0;
      const nextAngle = patch.browAngle ?? effectiveFace.browAngle ?? 0;
      mergedPatch.browInner = clampNum(nextRaise - nextAngle * 0.75, -1, 1);
      mergedPatch.browMid = clampNum(nextRaise - nextAngle * 0.15, -1, 1);
      mergedPatch.browOuter = clampNum(nextRaise + nextAngle * 0.45, -1, 1);
    }

    // Keep eyeSquint coupled to upperLidOpen & lowerLidOpen so squint visibly closes/narrows lids
    if ('eyeSquint' in patch) {
      const sq = patch.eyeSquint ?? 0;
      const baseOpen = effectiveFace.eyeOpen ?? 1;
      mergedPatch.upperLidOpen = clampNum(baseOpen - sq * 0.35, 0, 1.5);
      mergedPatch.lowerLidOpen = clampNum(baseOpen - sq * 0.65, 0, 1.5);
    }

    const nextOverrides: Partial<FaceParams> = {
      ...(sceneItem.faceParams ?? {}),
      ...mergedPatch,
    };
    onUpdateSceneItem(sceneItem.id, { faceParams: nextOverrides });
  };

  const teethCfg: StoryFaceTeethConfig = sceneItem.faceTeethConfig ?? {};
  const updateTeethConfig = (patch: Partial<StoryFaceTeethConfig>) => {
    onUpdateSceneItem(sceneItem.id, {
      faceTeethConfig: {
        ...teethCfg,
        ...patch,
      },
    });
  };

  const effectiveHeadPose: Required<StoryFaceHeadPose> = {
    tiltLRDeg: evalNow.faceHeadPose?.tiltLRDeg ?? sceneItem.faceHeadPose?.tiltLRDeg ?? 0,
    tiltFBDeg: evalNow.faceHeadPose?.tiltFBDeg ?? sceneItem.faceHeadPose?.tiltFBDeg ?? 0,
    turnLRDeg: evalNow.faceHeadPose?.turnLRDeg ?? sceneItem.faceHeadPose?.turnLRDeg ?? 0,
    shiftFB: evalNow.faceHeadPose?.shiftFB ?? sceneItem.faceHeadPose?.shiftFB ?? 0,
    shiftLR: evalNow.faceHeadPose?.shiftLR ?? sceneItem.faceHeadPose?.shiftLR ?? 0,
  };

  const updateHeadField = (patch: Partial<StoryFaceHeadPose>) => {
    onUpdateSceneItem(sceneItem.id, {
      faceHeadPose: {
        ...(sceneItem.faceHeadPose ?? {}),
        ...patch,
      },
    });
  };

  const isHeadControlUsed = (key: keyof StoryFaceHeadPose): boolean =>
    Math.abs(effectiveHeadPose[key] ?? 0) > 0.001;

  const usedHeadSpecs = useMemo(
    () => HEAD_SLIDERS.filter((s) => isHeadControlUsed(s.key)),
    [effectiveHeadPose.tiltLRDeg, effectiveHeadPose.tiltFBDeg, effectiveHeadPose.turnLRDeg, effectiveHeadPose.shiftFB, effectiveHeadPose.shiftLR]
  );

  const isControlUsed = (key: keyof FaceParams): boolean => {
    const defVal = DEFAULT_FACE[key];
    const curVal = effectiveFace[key];
    if (typeof defVal === 'number' && typeof curVal === 'number') {
      return Math.abs(curVal - defVal) > 0.005;
    }
    return false;
  };

  const usedSliderSpecs = useMemo(() => {
    const out: FaceSliderSpec[] = [];
    for (const grp of FACE_GROUP_SPECS) {
      for (const k of grp.keys) {
        if (isControlUsed(k)) {
          const spec = ALL_SLIDERS_BY_KEY[k as string];
          if (spec) out.push(spec);
        }
      }
    }
    return out;
  }, [effectiveFace]);

  const activeRegionSpecs = useMemo(() => {
    if (!selectedFaceRegion) return [];
    return (REGION_SLIDER_KEYS[selectedFaceRegion] ?? [])
      .map((k) => ALL_SLIDERS_BY_KEY[k as string])
      .filter((s): s is FaceSliderSpec => Boolean(s));
  }, [selectedFaceRegion]);

  const resetActiveRegion = () => {
    if (!selectedFaceRegion) {
      onUpdateSceneItem(sceneItem.id, { faceParams: undefined, faceHeadPose: undefined });
      return;
    }
    if (selectedFaceRegion === 'head') {
      onUpdateSceneItem(sceneItem.id, { faceHeadPose: undefined });
      return;
    }
    const cur = { ...(sceneItem.faceParams ?? {}) } as Record<string, unknown>;
    for (const k of REGION_SLIDER_KEYS[selectedFaceRegion] ?? []) {
      delete cur[k as string];
    }
    if (selectedFaceRegion === 'upperLip' || selectedFaceRegion === 'lowerLip') {
      delete cur.attachMouth;
    }
    const patch: Partial<StorySceneItem> = {
      faceParams: Object.keys(cur).length > 0 ? (cur as Partial<FaceParams>) : undefined,
    };
    if (selectedFaceRegion === 'upperTeeth') {
      const nextTeeth = { ...teethCfg };
      delete nextTeeth.upperTeethStyle;
      delete nextTeeth.upperTeethGap;
      delete nextTeeth.buckTeethSize;
      delete nextTeeth.buckTeethTopWidth;
      delete nextTeeth.buckTeethBottomWidth;
      delete nextTeeth.buckTeethFlatness;
      delete nextTeeth.fangSize;
      delete nextTeeth.fangSharpness;
      patch.faceTeethConfig = Object.keys(nextTeeth).length > 0 ? nextTeeth : undefined;
    } else if (selectedFaceRegion === 'lowerTeeth') {
      const nextTeeth = { ...teethCfg };
      delete nextTeeth.lowerTeethStyle;
      delete nextTeeth.lowerTeethGap;
      delete nextTeeth.lowerBuckTeethSize;
      delete nextTeeth.lowerBuckTeethTopWidth;
      delete nextTeeth.lowerBuckTeethBottomWidth;
      delete nextTeeth.lowerBuckTeethFlatness;
      delete nextTeeth.lowerFangSize;
      delete nextTeeth.lowerFangSharpness;
      patch.faceTeethConfig = Object.keys(nextTeeth).length > 0 ? nextTeeth : undefined;
    }
    onUpdateSceneItem(sceneItem.id, patch);
  };

  const handleSaveAsDefault = () => {
    if (!onSaveExpressionOverride) return;
    const diff: Partial<FaceParams> = {};
    const diffRec = diff as Record<string, unknown>;
    for (const key of Object.keys(ALL_SLIDERS_BY_KEY) as (keyof FaceParams)[]) {
      const val = effectiveFace[key];
      if (typeof val === 'number') {
        diffRec[key as string] = Number(val.toFixed(3));
      }
    }
    diff.attachMouth = effectiveFace.attachMouth;
    onSaveExpressionOverride(activeExpressionId, diff);
    onUpdateSceneItem(sceneItem.id, { faceParams: undefined });
    setSavedDefaultNotice(true);
    setTimeout(() => setSavedDefaultNotice(false), 1400);
  };

  const isHeadRegion = selectedFaceRegion === 'head';
  const isUpperTeeth = selectedFaceRegion === 'upperTeeth';
  const isLowerTeeth = selectedFaceRegion === 'lowerTeeth';

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      {/* Header + Key / Reset / Save as Default */}
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] flex items-center gap-1.5 min-w-0">
          <Smile size={13} className="shrink-0" />
          <span className="truncate">
            {selectedFaceRegion
              ? FACE_REGION_META[selectedFaceRegion].label
              : isExpressionPresetMode
              ? 'Expression Studio'
              : 'Face Rig (Off)'}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={resetActiveRegion}
            title={
              selectedFaceRegion
                ? `Reset ${FACE_REGION_META[selectedFaceRegion].label} controls`
                : 'Reset all face tweaks'
            }
            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <RotateCcw size={10} />
            <span>Reset</span>
          </button>
          {isExpressionPresetMode && !selectedFaceRegion && onSaveExpressionOverride && (
            <button
              type="button"
              onClick={handleSaveAsDefault}
              title="Save current sliders as the new default for this expression preset"
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
                savedDefaultNotice ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              <Save size={10} />
              <span>{savedDefaultNotice ? 'Saved!' : 'Save Default'}</span>
            </button>
          )}
          {onKeyFaceExpression && (
            <button
              type="button"
              onClick={() => {
                onKeyFaceExpression(sceneItem.id, activeExpressionId, effectiveFace);
                setKeyedNotice(true);
                setTimeout(() => setKeyedNotice(false), 1200);
              }}
              title="Keyframe all current face settings at playhead"
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
                hasFaceKeyNearPlayhead || keyedNotice ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_YELLOW
              }`}
            >
              <Key size={10} />
              <span>{keyedNotice ? 'Keyed!' : hasFaceKeyNearPlayhead ? 'Update Key' : 'Key'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Contextual Local Live Face Cam & GNM ONNX/WebGPU Performance Capture */}
      {onToggleLiveFaceCam && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLiveFaceCam}
            title="Drive this character's face, eyes, lips, tongue & head live from your webcam locally (supports custom GNM .onnx WebGPU models)"
            className={`flex-1 py-1.5 px-2.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
              liveFaceCamOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
            }`}
          >
            <Video size={12} />
            <span>{liveFaceCamOpen ? 'Live Face Cam Active' : 'Live Face Cam'}</span>
          </button>
          {onClearLiveFaceCamLayer &&
            (sceneItem.animationLayers ?? []).some((l) => l.id === 'layer_live_face_cam') && (
              <button
                type="button"
                onClick={() => onClearLiveFaceCamLayer(sceneItem.id)}
                title="Clear recorded Live Face Cam performance layer"
                className={`p-1.5 rounded-xl ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} text-rose-400 hover:text-rose-300`}
              >
                <Trash2 size={12} />
              </button>
            )}
        </div>
      )}

      {/* Live Face Rig Signal Readouts, Per-Part Exaggeration/Sensitivity/Resting Bias & Guided Calibration */}
      {liveFaceCaptureRef &&
        liveFaceTuning &&
        onChangeLiveFaceTuning &&
        onChangeLiveFaceCalibration && (
          <StoryLiveFaceRigPanel
            liveFaceCamOpen={liveFaceCamOpen}
            liveFaceCaptureRef={liveFaceCaptureRef}
            tuning={liveFaceTuning}
            calibration={liveFaceCalibration}
            onChangeTuning={onChangeLiveFaceTuning}
            onChangeCalibration={onChangeLiveFaceCalibration}
            onOpenLiveFaceCam={() => {
              if (onOpenLiveFaceCam) {
                onOpenLiveFaceCam();
              } else if (!liveFaceCamOpen) {
                onToggleLiveFaceCam?.();
              }
            }}
            onRecenterHeadPose={onRecenterLiveFaceHead}
          />
        )}

      {/* MODE A: Pure Face Part Selected from Mannequin (NO Expression Preset pollution!) */}
      {selectedFaceRegion && (activeRegionSpecs.length > 0 || isHeadRegion || isUpperTeeth || isLowerTeeth) ? (
        <div className="p-2.5 rounded-lg bg-[#E6F0E4]/80 dark:bg-[#0B1710] border border-[#365B43]/80 space-y-2.5">
          {isHeadRegion && (
            <div className="space-y-2.5">
              {HEAD_SLIDERS.map((s) => (
                <SliderNumericPair
                  key={s.key}
                  label={s.label}
                  value={effectiveHeadPose[s.key]}
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  unit={s.unit}
                  onChange={(v) => updateHeadField({ [s.key]: v })}
                />
              ))}

              {/* Head Puppet Preview & Record on dedicated Head Layer */}
              {headPuppet && onChangeHeadPuppet && (
                <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] inline-flex items-center gap-1">
                      <MousePointer2 size={11} />
                      <span>Head Puppet Control</span>
                    </span>
                    <span className="text-[9px] text-slate-500 dark:text-[#9CB0A3]">
                      Separate Layer
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeHeadPuppet({
                          mode: headPuppet.mode === 'preview' ? 'off' : 'preview',
                        })
                      }
                      className={`py-1.5 px-2 rounded-xl text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                        headPuppet.mode === 'preview' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                      title="Move cursor on screen to smoothly puppet the character's head"
                    >
                      <Eye size={11} />
                      <span>{headPuppet.mode === 'preview' ? 'Stop Preview' : 'Preview Puppet'}</span>
                    </button>
                    {onToggleRecordHeadPuppet && (
                      <button
                        type="button"
                        onClick={onToggleRecordHeadPuppet}
                        className={`py-1.5 px-2 rounded-xl text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                          headPuppet.mode === 'record'
                            ? 'bg-[#EF4444] text-white border-[#B91C1C]'
                            : headPuppet.mode === 'armed'
                            ? 'bg-[#F59E0B] text-[#0B1710] border-[#B45309]'
                            : EMBOSSED_TAB_GREEN
                        }`}
                        title="Arm recording, position cursor in front of face, click viewport to start, click again to stop"
                      >
                        {headPuppet.mode === 'record' ? <Square size={10} /> : <Circle size={10} />}
                        <span>
                          {headPuppet.mode === 'record'
                            ? 'Recording...'
                            : headPuppet.mode === 'armed'
                            ? 'Armed (Click)'
                            : 'Record Puppet'}
                        </span>
                      </button>
                    )}
                  </div>

                  {(headPuppet.mode === 'armed' || headPuppet.mode === 'record') && (
                    <div
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${
                        headPuppet.mode === 'record'
                          ? 'bg-[#EF4444]/15 border-[#EF4444]/60 text-[#FCA5A5]'
                          : 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#FDE68A]'
                      }`}
                    >
                      {headPuppet.mode === 'armed'
                        ? 'Position cursor in front of face, then click anywhere on the 3D viewport to start recording.'
                        : 'Recording live head motion — click anywhere on the 3D viewport to stop cleanly.'}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeHeadPuppet({ lockTilt: !headPuppet.lockTilt })}
                      className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        headPuppet.lockTilt ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                      }`}
                    >
                      {headPuppet.lockTilt ? 'Tilt Locked ✓' : 'Lock Tilt'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeHeadPuppet({ lockTurn: !headPuppet.lockTurn })}
                      className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        headPuppet.lockTurn ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                      }`}
                    >
                      {headPuppet.lockTurn ? 'Turn Locked ✓' : 'Lock Turn'}
                    </button>
                  </div>

                  <SliderNumericPair
                    label="Smoothness"
                    value={headPuppet.smoothing}
                    min={0.04}
                    max={0.45}
                    step={0.01}
                    unit="s"
                    onChange={(smoothing) => onChangeHeadPuppet({ smoothing })}
                  />
                  <SliderNumericPair
                    label="Range / Sensitivity"
                    value={headPuppet.range}
                    min={0.3}
                    max={1.8}
                    step={0.05}
                    unit="x"
                    onChange={(range) => onChangeHeadPuppet({ range })}
                  />

                  {onClearHeadPuppetLayer &&
                    (sceneItem.animationLayers ?? []).some(
                      (l) => l.id === 'layer_head_puppet' && (l.keyframes?.length ?? 0) > 0
                    ) && (
                      <button
                        type="button"
                        onClick={() => onClearHeadPuppetLayer(sceneItem.id)}
                        className={`w-full py-1 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER} hover:text-[#F2545B]`}
                        title="Delete the recorded Head Puppet animation layer"
                      >
                        <Trash2 size={11} />
                        <span>Delete Head Puppet Recording</span>
                      </button>
                    )}
                </div>
              )}
            </div>
          )}
          {/* Teeth Type & Shape Controls for Upper / Lower Teeth */}
          {(isUpperTeeth || isLowerTeeth) && (
            <div className="space-y-2 pb-2 border-b border-[#365B43]/50">
              <label className="block space-y-1 text-[10px] font-bold">
                <span className="text-slate-600 dark:text-[#9CB0A3]">
                  {isUpperTeeth ? 'Upper Teeth Type' : 'Lower Teeth Type'}
                </span>
                <select
                  value={
                    isUpperTeeth
                      ? teethCfg.upperTeethStyle ?? 'rounded'
                      : teethCfg.lowerTeethStyle ?? 'rounded'
                  }
                  onChange={(e) => {
                    const style = e.target.value as ProceduralTeethStyle;
                    updateTeethConfig(
                      isUpperTeeth ? { upperTeethStyle: style } : { lowerTeethStyle: style }
                    );
                  }}
                  className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                >
                  {PROCEDURAL_TEETH_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <SliderNumericPair
                label={isUpperTeeth ? 'Upper Root Width' : 'Lower Root Width'}
                value={
                  isUpperTeeth
                    ? teethCfg.buckTeethTopWidth ?? 0.9
                    : teethCfg.lowerBuckTeethTopWidth ?? teethCfg.buckTeethTopWidth ?? 0.9
                }
                min={0.3}
                max={2.0}
                step={0.02}
                onChange={(v) =>
                  updateTeethConfig(
                    isUpperTeeth ? { buckTeethTopWidth: v } : { lowerBuckTeethTopWidth: v }
                  )
                }
              />

              <SliderNumericPair
                label={isUpperTeeth ? 'Upper Tip Width' : 'Lower Tip Width'}
                value={
                  isUpperTeeth
                    ? teethCfg.buckTeethBottomWidth ?? 1.08
                    : teethCfg.lowerBuckTeethBottomWidth ?? teethCfg.buckTeethBottomWidth ?? 1.08
                }
                min={0.3}
                max={2.0}
                step={0.02}
                onChange={(v) =>
                  updateTeethConfig(
                    isUpperTeeth ? { buckTeethBottomWidth: v } : { lowerBuckTeethBottomWidth: v }
                  )
                }
              />

              <SliderNumericPair
                label={isUpperTeeth ? 'Upper Teeth Flatness' : 'Lower Teeth Flatness'}
                value={
                  isUpperTeeth
                    ? teethCfg.buckTeethFlatness ?? 0
                    : teethCfg.lowerBuckTeethFlatness ?? teethCfg.buckTeethFlatness ?? 0
                }
                min={0}
                max={1}
                step={0.02}
                onChange={(v) =>
                  updateTeethConfig(
                    isUpperTeeth ? { buckTeethFlatness: v } : { lowerBuckTeethFlatness: v }
                  )
                }
              />

              <div className="grid grid-cols-2 gap-2">
                <SliderNumericPair
                  label="Teeth Size"
                  value={
                    isUpperTeeth
                      ? teethCfg.buckTeethSize ?? 1.15
                      : teethCfg.lowerBuckTeethSize ?? teethCfg.buckTeethSize ?? 1.15
                  }
                  min={0.4}
                  max={2.0}
                  step={0.02}
                  onChange={(v) =>
                    updateTeethConfig(
                      isUpperTeeth ? { buckTeethSize: v } : { lowerBuckTeethSize: v }
                    )
                  }
                />
                <SliderNumericPair
                  label="Tooth Gap"
                  value={
                    isUpperTeeth
                      ? teethCfg.upperTeethGap ?? 1.0
                      : teethCfg.lowerTeethGap ?? 1.0
                  }
                  min={0}
                  max={2.5}
                  step={0.05}
                  onChange={(v) =>
                    updateTeethConfig(
                      isUpperTeeth ? { upperTeethGap: v } : { lowerTeethGap: v }
                    )
                  }
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <SliderNumericPair
                  label="Fang Size"
                  value={
                    isUpperTeeth
                      ? teethCfg.fangSize ?? 1.0
                      : teethCfg.lowerFangSize ?? teethCfg.fangSize ?? 1.0
                  }
                  min={0.5}
                  max={2.0}
                  step={0.02}
                  onChange={(v) =>
                    updateTeethConfig(
                      isUpperTeeth ? { fangSize: v } : { lowerFangSize: v }
                    )
                  }
                />
                <SliderNumericPair
                  label="Fang Sharpness"
                  value={
                    isUpperTeeth
                      ? teethCfg.fangSharpness ?? 0.7
                      : teethCfg.lowerFangSharpness ?? teethCfg.fangSharpness ?? 0.7
                  }
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) =>
                    updateTeethConfig(
                      isUpperTeeth ? { fangSharpness: v } : { lowerFangSharpness: v }
                    )
                  }
                />
              </div>
            </div>
          )}

          {activeRegionSpecs.map((s) => {
            const rawVal = effectiveFace[s.key];
            const numVal = typeof rawVal === 'number' ? rawVal : 0;
            return (
              <SliderNumericPair
                key={s.key}
                label={s.label}
                value={numVal}
                min={s.min}
                max={s.max}
                step={s.step}
                onChange={(nextVal) =>
                  updateFaceField({ [s.key]: nextVal } as Partial<FaceParams>)
                }
              />
            );
          })}

          {(selectedFaceRegion === 'upperLip' || selectedFaceRegion === 'lowerLip') && (
            <label className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#365B43]/40 text-[10px] font-bold cursor-pointer">
              <span className="text-slate-700 dark:text-[#DCE8DC]">
                Attach Mouth to Expression (vs Lip-Sync)
              </span>
              <input
                type="checkbox"
                checked={effectiveFace.attachMouth !== false}
                onChange={(e) => updateFaceField({ attachMouth: e.target.checked })}
                className="accent-[#F3C454]"
              />
            </label>
          )}

          {/* Yellow Pin Controllers button for regions that have facial pins */}
          <StoryFacePinControllers
            scope={getPinIdsForFaceRegion(selectedFaceRegion)}
            pinOffsets={effectiveFace.pinOffsets}
            onChangePinOffsets={(pinOffsets) => updateFaceField({ pinOffsets })}
          />
        </div>
      ) : isExpressionPresetMode ? (
        /* MODE B: Expression Preset Overview — Base Preset + CONTROLS USED + Collapsible Unused Controls */
        <div className="space-y-2.5">
          <div className="flex items-end gap-1.5">
            <label className="flex-1 space-y-1 text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Expression Preset</span>
              <select
                value={activeExpressionId}
                onChange={(e) => {
                  onSelectFaceRegion?.(null);
                  onUpdateSceneItem(sceneItem.id, {
                    expressionId: e.target.value,
                    faceParams: undefined,
                  });
                }}
                className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
              >
                {STORY_EXPRESSION_PRESETS.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                onUpdateSceneItem(sceneItem.id, {
                  expressionId: 'neutral',
                  faceParams: undefined,
                });
                onExitExpressionPresetMode?.();
              }}
              className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
              title="Turn Expression off (Neutral)"
            >
              Off
            </button>
          </div>

          {/* CONTROLS USED */}
          <div className="p-2 rounded-lg bg-[#E6F0E4]/90 dark:bg-[#0B1710] border border-[#F3C454]/70 space-y-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-[#F3C454]">
                Controls Used ({usedSliderSpecs.length + usedHeadSpecs.length})
              </span>
              <span className="text-[9px] text-slate-500 dark:text-[#9CB0A3]">
                Non-default channels
              </span>
            </div>

            {usedSliderSpecs.length > 0 || usedHeadSpecs.length > 0 ? (
              <div className="space-y-2">
                {usedHeadSpecs.map((s) => (
                  <div
                    key={`head_${s.key}`}
                    className="p-1.5 rounded-md bg-[#F3C454]/10 border border-[#F3C454]/35"
                  >
                    <SliderNumericPair
                      label={s.label}
                      value={effectiveHeadPose[s.key]}
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      unit={s.unit}
                      onChange={(v) => updateHeadField({ [s.key]: v })}
                    />
                  </div>
                ))}
                {usedSliderSpecs.map((s) => {
                  const rawVal = effectiveFace[s.key];
                  const numVal = typeof rawVal === 'number' ? rawVal : 0;
                  return (
                    <div
                      key={s.key}
                      className="p-1.5 rounded-md bg-[#F3C454]/10 border border-[#F3C454]/35"
                    >
                      <SliderNumericPair
                        label={s.label}
                        value={numVal}
                        min={s.min}
                        max={s.max}
                        step={s.step}
                        onChange={(nextVal) =>
                          updateFaceField({ [s.key]: nextVal } as Partial<FaceParams>)
                        }
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">
                All facial controls are at Neutral (0 / default). Expand any section below to tweak
                and promote controls here.
              </div>
            )}
          </div>

          {/* ALL FACIAL CONTROLS (Collapsible sections for remaining unused controls) */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
              All Facial Controls (Expand to Add)
            </div>

            {/* Head Position & Tilt Collapsible Section */}
            {(() => {
              const unusedHead = HEAD_SLIDERS.filter((s) => !isHeadControlUsed(s.key));
              const usedHeadCount = HEAD_SLIDERS.length - unusedHead.length;
              const isHeadOpen = Boolean(openGroups.head);
              return (
                <div className="rounded-lg bg-[#E6F0E4]/75 dark:bg-[#0B1710] border border-[#365B43]/80 overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenGroups((prev) => ({ ...prev, head: !prev.head }))
                    }
                    className="w-full flex items-center justify-between px-2 py-1.5 bg-[#D1E2CE]/60 dark:bg-[#132219] text-left text-[10px] font-black uppercase tracking-wider text-slate-800 dark:text-[#DCE8DC]"
                  >
                    <span className="flex items-center gap-1.5">
                      {isHeadOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      <span>Head Tilt, Turn &amp; Shift</span>
                    </span>
                    <span className="text-[9px] font-bold">
                      {usedHeadCount > 0 && (
                        <span className="text-[#D99B26] dark:text-[#F3C454] mr-1.5">
                          {usedHeadCount} used
                        </span>
                      )}
                      <span className="text-slate-500 dark:text-[#9CB0A3]">
                        {unusedHead.length} avail
                      </span>
                    </span>
                  </button>
                  {isHeadOpen && (
                    <div className="p-2 space-y-2">
                      {unusedHead.length > 0 ? (
                        unusedHead.map((s) => (
                          <SliderNumericPair
                            key={s.key}
                            label={s.label}
                            value={effectiveHeadPose[s.key]}
                            min={s.min}
                            max={s.max}
                            step={s.step}
                            unit={s.unit}
                            onChange={(v) => updateHeadField({ [s.key]: v })}
                          />
                        ))
                      ) : (
                        <div className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">
                          All head controls are active in Controls Used above.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
            {FACE_GROUP_SPECS.map((grp) => {
              const unusedSpecs = grp.keys
                .filter((k) => !isControlUsed(k))
                .map((k) => ALL_SLIDERS_BY_KEY[k as string])
                .filter((s): s is FaceSliderSpec => Boolean(s));
              const usedCount = grp.keys.length - unusedSpecs.length;
              const isOpen = Boolean(openGroups[grp.id]);

              return (
                <div
                  key={grp.id}
                  className="rounded-lg bg-[#E6F0E4]/75 dark:bg-[#0B1710] border border-[#365B43]/80 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setOpenGroups((prev) => ({ ...prev, [grp.id]: !prev[grp.id] }))
                    }
                    className="w-full flex items-center justify-between px-2 py-1.5 bg-[#D1E2CE]/60 dark:bg-[#132219] text-left text-[10px] font-black uppercase tracking-wider text-slate-800 dark:text-[#DCE8DC]"
                  >
                    <span className="flex items-center gap-1.5">
                      {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      <span>{grp.title}</span>
                    </span>
                    <span className="text-[9px] font-bold">
                      {usedCount > 0 && (
                        <span className="text-[#D99B26] dark:text-[#F3C454] mr-1.5">
                          {usedCount} used
                        </span>
                      )}
                      <span className="text-slate-500 dark:text-[#9CB0A3]">
                        {unusedSpecs.length} avail
                      </span>
                    </span>
                  </button>

                  {isOpen && (
                    <div className="p-2 space-y-2">
                      {unusedSpecs.length > 0 ? (
                        unusedSpecs.map((s) => {
                          const rawVal = effectiveFace[s.key];
                          const numVal = typeof rawVal === 'number' ? rawVal : 0;
                          return (
                            <SliderNumericPair
                              key={s.key}
                              label={s.label}
                              value={numVal}
                              min={s.min}
                              max={s.max}
                              step={s.step}
                              onChange={(nextVal) =>
                                updateFaceField({ [s.key]: nextVal } as Partial<FaceParams>)
                              }
                            />
                          );
                        })
                      ) : (
                        <div className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">
                          All controls in this group are active in Controls Used above.
                        </div>
                      )}

                      {grp.id === 'mouth' && (
                        <label className="flex items-center justify-between gap-2 pt-1 border-t border-[#365B43]/40 text-[10px] font-bold cursor-pointer">
                          <span className="text-slate-700 dark:text-[#DCE8DC]">
                            Attach Mouth to Expression (vs Lip-Sync)
                          </span>
                          <input
                            type="checkbox"
                            checked={effectiveFace.attachMouth !== false}
                            onChange={(e) => updateFaceField({ attachMouth: e.target.checked })}
                            className="accent-[#F3C454]"
                          />
                        </label>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Yellow Pin Controllers button for all facial parts with pins */}
          <StoryFacePinControllers
            scope="all"
            pinOffsets={effectiveFace.pinOffsets}
            onChangePinOffsets={(pinOffsets) => updateFaceField({ pinOffsets })}
          />
        </div>
      ) : (
        /* MODE C: Expression is OFF and no mannequin part selected yet */
        <div className="p-3 rounded-lg bg-[#E6F0E4]/75 dark:bg-[#0B1710] border border-[#365B43]/80 text-xs text-slate-600 dark:text-[#9CB0A3] leading-relaxed">
          Expression is <strong className="text-slate-900 dark:text-white">Off</strong>. Touch any
          part on the <strong className="text-slate-900 dark:text-[#F3C454]">Face Mannequin</strong> on
          the left to sculpt from scratch, or click an <strong className="text-slate-900 dark:text-white">Expression Preset</strong>.
        </div>
      )}
    </div>
  );
};
