import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  BookmarkPlus,
  BoxSelect,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  FolderOpen,
  Link2,
  Loader2,
  LocateFixed,
  Mic,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ScanSearch,
  Scissors,
  Search,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Square,
  Trash2,
  Unlink2,
  Upload,
  Volume2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import { RigPreviewStage, type StageCameraPreset, type StageViewAngle } from './RigPreviewStage';
import { FaceSetupPanel } from './FaceSetupPanel';
import { FaceExpressionChart } from './FaceExpressionChart';
import { VoiceSpeechAiPanel } from './VoiceSpeechAiPanel';
import { useAiPreferences } from '../../ai/aiPreferences';
import {
  setContextualAiPanelOpen,
  toggleContextualAiPanel,
  useContextualAiPanelState,
} from '../../ai/studioBridge';
import type {
  ActorVoiceDefaultsBundle,
  CustomAssetMeta,
  CustomRigSettings,
  FaceAnchorId,
  FaceExpressionLandmarkId,
  FacePinOffsets,
  FaceRigTestPose,
  JawHingeAxis,
  MeshJawRigSettings,
  ProceduralFaceRigSettings,
  RigBoneRole,
  VoiceClipMeta,
} from '../../types/maker';
import {
  cloneProceduralFaceRigSettings,
  DEFAULT_FACE_RIG_TEST_POSE,
  isLandmarkInSculptGroup,
  type FacePinSculptGroup,
  type ProceduralFaceRigStats,
} from '../../three/facialRig/proceduralFaceRig';
import { EXPRESSION_LANDMARK_META } from '../../three/facialRig/proceduralExpressionMorphs';
import { DEFAULT_MESH_JAW_RIG, type VoiceRigInspectionReport } from '../../three/characterMaker/mouthAnimator';
import { getCachedAssetSync, resolveRigSettings, stripAssetEmbeddedAnimations } from '../../three/rendering/gltfAssetManager';
import { deleteVoiceRecord, getVoiceBlobRecord, listVoiceMetas, saveVoiceRecord } from '../../utils/audio/voiceVault';
import { listStudioActors } from '../../three/animation/universalMotionAdapter';
import {
  DEFAULT_FACE,
  DEFAULT_HEAD,
  FACE_SLIDERS,
  HEAD_SLIDERS,
  MOOD_PRESETS,
  MOUTH_SHAPE_KEYS,
  NEUTRAL_MOUTH,
  PHONEME_LIBRARY,
  TEST_DIALOGUE_SCRIPT,
  TTS_OUTPUT_FORMATS,
  TTS_VOICE_OPTIONS,
  autoTimeWords,
  cloneFacePinOffsets,
  decodeBase64ToUint8Array,
  extractSpokenScriptForAlignment,
  normalizeFaceParams,
  computeEnvelope,
  findVoicedSpans,
  chipsForWord,
  faceParamsToMouthShape,
  getPhoneme,
  hydrateMoodPresetList,
  hydratePhonemeLibrary,
  isMoodPresetCustomized,
  loadCharacterMouthIntensity,
  loadSavedLibrary,
  loadSavedMoodPresets,
  makeId,
  makeWord,
  moodToSpeechStyle,
  phonemeWeight,
  resolveMouthAt,
  saveCharacterMouthIntensity,
  saveLibraryAsDefault,
  saveMoodPresetsForCharacter,
  sampleKeys,
  seedDirectMorphsFromAutoShape,
  serializeMoodPresetList,
  serializePhonemeLibrary,
  withDefaults,
  type DialogueWord,
  type DirectorKey,
  type FaceParams,
  type HeadParams,
  type MoodPreset,
  type MouthShape,
  type Phoneme,
  type TtsGenerationOptions,
  type TtsVoiceName,
  type VoiceOverrideFrame,
} from '../../three/animation/voiceDirector';

function stripMouthPinOffsets(offsets?: FacePinOffsets): FacePinOffsets | undefined {
  if (!offsets) return undefined;
  const kept: FacePinOffsets = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(offsets) as [FaceExpressionLandmarkId, [number, number, number]][]) {
    if (!v || isLandmarkInSculptGroup(k, 'mouth')) continue;
    if (Math.abs(v[0]) > 1e-5 || Math.abs(v[1]) > 1e-5 || Math.abs(v[2]) > 1e-5) {
      kept[k] = [v[0], v[1], v[2]];
      hasAny = true;
    }
  }
  return hasAny ? kept : undefined;
}

const DEFAULT_RIG: CustomRigSettings = {
  mode: 'procedural',
  boneMap: {},
  limbSwingAxis: 'auto',
  armRelaxAngle: 0,
  armSpreadAngle: 0,
  idleArmSpreadAngle: 0,
  mirrorArmRelax: true,
  mirrorLimbSwing: false,
  motionStrength: 1,
  headMotion: 1,
  facingOffsetDeg: 0,
};

const WAVE_H = 70;
const WORD_H = 64;
const ENVELOPE_PEAK = 0.25;

const ExpressionIcon: React.FC<{ face: FaceParams }> = ({ face }) => {
  const nf = normalizeFaceParams(face);
  const attach = nf.attachMouth !== false;
  const close = attach ? Math.max(0, Math.min(1, nf.mouthClose ?? 0)) : 0;
  const cornerDy = attach ? -nf.mouthCornerY * 3.2 : 0;
  const mouthW = attach ? 6.2 + nf.mouthWidth * 2.2 : 6.2;
  const openGap = attach ? Math.max(0, (nf.lowerLipDrop + Math.max(0, nf.upperLipLift) * 0.4) * 2.6 * (1 - close)) : 0;
  const browLY = 5.2 - nf.browOuter * 1.4;
  const browMY = 4.6 - nf.browMid * 1.5;
  const browRY = 5.2 - nf.browInner * 1.4;
  const eyeScaleY = Math.max(0.12, Math.min(1.35, (nf.upperLidOpen + nf.lowerLidOpen) * 0.5));
  const gazeX = (nf.eyeYaw ?? 0) * 1.1;
  const gazeY = -(nf.eyePitch ?? 0) * 0.9;
  return (
    <svg viewBox="0 0 36 28" className="h-8 w-10 shrink-0" aria-hidden="true">
      <circle cx="18" cy="14" r="12" fill="#0e1d18" stroke="#4c8473" strokeWidth="1.25" />
      <path d={`M 9.5 ${browLY} Q 12 ${browMY} 15.2 ${browRY}`} fill="none" stroke="#C084FC" strokeWidth="1.4" strokeLinecap="round" />
      <path d={`M 20.8 ${browRY} Q 24 ${browMY} 26.5 ${browLY}`} fill="none" stroke="#C084FC" strokeWidth="1.4" strokeLinecap="round" />
      {eyeScaleY <= 0.18 ? (
        <>
          <path d="M 10.5 11.2 L 15 11.2" stroke="#f3ead3" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M 21 11.2 L 25.5 11.2" stroke="#f3ead3" strokeWidth="1.4" strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx="12.8" cy="11.2" rx="2.3" ry={2.2 * eyeScaleY} fill="#f3ead3" />
          <ellipse cx="23.2" cy="11.2" rx="2.3" ry={2.2 * eyeScaleY} fill="#f3ead3" />
          <circle cx={12.8 + gazeX} cy={11.2 + gazeY} r="1.05" fill="#0e1d18" />
          <circle cx={23.2 + gazeX} cy={11.2 + gazeY} r="1.05" fill="#0e1d18" />
        </>
      )}
      {openGap > 0.7 ? (
        <path
          d={`M ${18 - mouthW} ${19 + cornerDy} Q 18 ${19 - cornerDy * 0.4 - openGap * 0.45} ${18 + mouthW} ${19 + cornerDy} Q 18 ${19 - cornerDy * 0.6 + openGap * 1.1} ${18 - mouthW} ${19 + cornerDy} Z`}
          fill="#2b0f12"
          stroke="#F472B6"
          strokeWidth="1.3"
        />
      ) : (
        <path
          d={`M ${18 - mouthW} ${19 + cornerDy} Q 18 ${19 - cornerDy * 0.9} ${18 + mouthW} ${19 + cornerDy}`}
          fill="none"
          stroke={close >= 0.85 ? '#f2b84b' : '#F472B6'}
          strokeWidth={close >= 0.85 ? '1.8' : '1.5'}
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};

const MouthIcon: React.FC<{ shape: MouthShape }> = ({ shape }) => {
  const pur = shape.pursed ?? 0;
  const uPurse = shape.upperLipPurse ?? 0;
  const lPurse = shape.lowerLipPurse ?? 0;
  const funnelO = shape.mouthFunnelO ?? 0;
  const flat = shape.lipFlatten ?? 0;
  const sz = Math.max(0.35, 1 + (shape.mouthSize ?? 0));
  const w = Math.max(
    1.8,
    (10 + shape.wideEe * 12 - shape.roundOo * 5 - funnelO * 4.5 + shape.smile * 2 - pur * 5 - Math.max(uPurse, lPurse) * 5.2) *
      sz
  );
  const h = Math.max(
    0.5,
    (1.5 + shape.openAh * 12 + shape.roundOo * 3 + funnelO * 7 - shape.close * 1.2 + pur * 2) * sz
  );
  const curve = shape.smile * (1 - flat * 0.85) * 5 * sz;
  const upperCurve = (shape.upperMouthCurve ?? 0) * (1 - flat * 0.75) + uPurse * 0.65;
  const topArchY = -h * (0.7 + funnelO * 0.45) + 1 * sz - upperCurve * 4.5 * sz;
  const botCurveY = h * (1.1 + funnelO * 0.4) + curve + lPurse * 2.4 * sz;
  const teethCurve = shape.upperTeethCurve ?? 0;
  const lowerTeethCurve = shape.lowerTeethCurve ?? 0;
  const jawFwd = shape.jawForward ?? 0;
  const uPitch = shape.upperTeethPitch ?? 0;
  const uSize = Math.max(0.35, 1 + (shape.upperTeethSize ?? 0) * 0.5);
  const uWidth = Math.max(0.3, 1 + (shape.upperTeethWidth ?? 0) * 0.5) * uSize;
  const lSize = Math.max(0.35, 1 + (shape.lowerTeethSize ?? 0) * 0.5);
  const lWidth = Math.max(0.3, 1 + (shape.lowerTeethWidth ?? 0) * 0.5) * lSize;
  const upperTeethW = w * 1.1 * uWidth;
  const lowerTeethW = w * lWidth;
  return (
    <svg viewBox="-16 -12 32 24" className="h-9 w-12" aria-hidden="true">
      <path
        d={`M ${-w} ${-curve} Q 0 ${botCurveY} ${w} ${-curve} Q 0 ${topArchY} ${-w} ${-curve} Z`}
        fill="#2b0f12"
        stroke="#f3ead3"
        strokeWidth="1.4"
      />
      {shape.teeth > 0.3 && (shape.upperTeeth ?? 0) > -0.5 && (
        <rect
          x={-upperTeethW * 0.5}
          y={(-1.5 - teethCurve * 1.6) * sz}
          width={upperTeethW}
          height={Math.max(0.7, (2.2 + (shape.upperTeethThickness ?? 0) * 1.1 + uPitch * 0.5) * sz * uSize)}
          fill="#f3ead3"
        />
      )}
      {h > 2 * sz && (shape.teeth > 0.3 || (shape.lowerTeeth ?? 0) > 0.1 || Math.abs(lowerTeethCurve) > 0.05) && (shape.lowerTeeth ?? 0) > -0.5 && (
        <rect
          x={-lowerTeethW * 0.5 + jawFwd * 0.6}
          y={(h * 0.45 - 1 - lowerTeethCurve * 1.6) * sz}
          width={lowerTeethW}
          height={Math.max(0.6, (1.8 + (shape.lowerTeethThickness ?? 0) * 0.9) * sz * lSize)}
          fill="#e7dec6"
        />
      )}
    </svg>
  );
};

const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  lo?: string;
  hi?: string;
  hint?: string;
  onChange: (v: number) => void;
}> = ({ label, value, min, max, lo, hi, hint, onChange }) => (
  <label className="block" title={hint}>
    <div className="flex justify-between text-sm font-bold text-[#f3ead3]">
      <span>{label}</span>
      <span className="tabular-nums text-[#f2b84b]">{value.toFixed(2)}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={0.01}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#f2b84b]"
    />
    {(lo || hi) && (
      <div className="flex justify-between text-xs text-[#f3ead3]/60">
        <span>{lo}</span>
        <span>{hi}</span>
      </div>
    )}
  </label>
);

type MorphFilterTab = 'mouth' | 'lips' | 'jaw' | 'viseme' | 'tongueTeeth' | 'active' | 'all';

interface DirectMorphSliderItem {
  id: string;
  label: string;
  keys: string[];
  category: 'lips' | 'jaw' | 'viseme' | 'tongueTeeth' | 'other';
  isPaired: boolean;
}

function classifyMorphCategory(rawName: string): DirectMorphSliderItem['category'] {
  const low = rawName.toLowerCase();
  if (/^(?:v_|viseme_|vrc\.v_|phoneme_)/i.test(low)) return 'viseme';
  if (/(?:tongue|teeth|tooth)/i.test(low)) return 'tongueTeeth';
  if (/(?:^|_)jaw(?:_|$)|^jaw|chin/i.test(low)) return 'jaw';
  if (/(?:mouth|lip|smile|frown|pucker|funnel|purse|sneer|dimple|press|stretch|shrug|roll|suck|open|close)/i.test(low)) {
    return 'lips';
  }
  return 'other';
}

function humanizeMorphName(raw: string): string {
  return raw
    .replace(/^(?:A\d{2}_|CC_Base_|Std_|V_)/i, (m) => (m.toLowerCase() === 'v_' ? 'Viseme: ' : ''))
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSymmetryBaseKey(rawName: string): string | null {
  // Matches CC5 suffixes (_L/_R, _UL/_UR, _DL/_DR) and ARKit (Left/Right)
  if (/_UL$/i.test(rawName)) return rawName.replace(/_UL$/i, '_U__PAIR__');
  if (/_UR$/i.test(rawName)) return rawName.replace(/_UR$/i, '_U__PAIR__');
  if (/_DL$/i.test(rawName)) return rawName.replace(/_DL$/i, '_D__PAIR__');
  if (/_DR$/i.test(rawName)) return rawName.replace(/_DR$/i, '_D__PAIR__');
  if (/_L$/i.test(rawName)) return rawName.replace(/_L$/i, '__PAIR__');
  if (/_R$/i.test(rawName)) return rawName.replace(/_R$/i, '__PAIR__');
  if (/Left$/i.test(rawName)) return rawName.replace(/Left$/i, '__PAIR__');
  if (/Right$/i.test(rawName)) return rawName.replace(/Right$/i, '__PAIR__');
  return null;
}

function buildDirectMorphSliders(allMorphNames: string[], linkSymmetry: boolean): DirectMorphSliderItem[] {
  if (!linkSymmetry) {
    return allMorphNames.map((name) => ({
      id: name,
      label: humanizeMorphName(name),
      keys: [name],
      category: classifyMorphCategory(name),
      isPaired: false,
    }));
  }

  const out: DirectMorphSliderItem[] = [];
  const pairIndex = new Map<string, number>();

  for (const name of allMorphNames) {
    const base = getSymmetryBaseKey(name);
    if (base) {
      const existingIdx = pairIndex.get(base);
      if (existingIdx !== undefined) {
        const item = out[existingIdx];
        item.keys.push(name);
        item.isPaired = true;
        item.label = humanizeMorphName(
          base
            .replace('_U__PAIR__', ' Upper')
            .replace('_D__PAIR__', ' Lower')
            .replace('__PAIR__', '')
        );
        continue;
      }
      pairIndex.set(base, out.length);
    }
    out.push({
      id: name,
      label: humanizeMorphName(name),
      keys: [name],
      category: classifyMorphCategory(name),
      isPaired: false,
    });
  }
  return out;
}

export interface VoiceLipSyncStageProps {
  store: MakerStore;
  initialActorId?: string;
  openFaceSetupNonce?: number;
  onOpenFacialRigSetup?: () => void;
  onSelectActor?: (actorId: string) => void;
}

export const VoiceLipSyncStage: React.FC<VoiceLipSyncStageProps> = ({
  store,
  initialActorId,
  openFaceSetupNonce = 0,
  onOpenFacialRigSetup,
  onSelectActor,
}) => {
  const actors = useMemo(
    () => listStudioActors(store.currentProject, store.currentLevel, store.customAssets),
    [store.currentProject, store.currentLevel, store.customAssets]
  );
  const [actorId, setActorId] = useState<string>(() => initialActorId || actors[0]?.id || '');
  const prevInitialActorIdRef = useRef<string | undefined>(initialActorId);
  useEffect(() => {
    const prevInit = prevInitialActorIdRef.current;
    prevInitialActorIdRef.current = initialActorId;
    if (
      initialActorId &&
      initialActorId !== prevInit &&
      actors.some((a) => a.id === initialActorId)
    ) {
      setActorId(initialActorId);
      return;
    }
    if (actorId && !actors.some((a) => a.id === actorId)) {
      if (initialActorId && actors.some((a) => a.id === initialActorId)) {
        setActorId(initialActorId);
      } else if (actors[0]?.id) {
        setActorId(actors[0].id);
      }
    }
  }, [initialActorId, actors, actorId]);

  const actor = actors.find((a) => a.id === actorId) ?? actors[0];
  const asset: CustomAssetMeta | null = useMemo(() => {
    if (actor?.target.kind === 'customAsset') {
      const id = actor.target.assetId;
      return store.customAssets.find((a) => a.id === id) ?? null;
    }
    return null;
  }, [actor, store.customAssets]);

  const persistedVoiceDefaults = useMemo<ActorVoiceDefaultsBundle | null>(() => {
    if (asset?.rigSettings) {
      const rs = asset.rigSettings;
      if (
        (rs.visemeLibrary && rs.visemeLibrary.length > 0) ||
        typeof rs.visemeMouthIntensity === 'number' ||
        (rs.voiceMoodPresets && rs.voiceMoodPresets.length > 0)
      ) {
        return {
          visemeLibrary: rs.visemeLibrary,
          visemeMouthIntensity: rs.visemeMouthIntensity,
          voiceMoodPresets: rs.voiceMoodPresets,
        };
      }
    }
    if (actor?.id && store.currentProject?.actorVoiceDefaults?.[actor.id]) {
      return store.currentProject.actorVoiceDefaults[actor.id];
    }
    return null;
  }, [actor?.id, asset?.rigSettings, store.currentProject?.actorVoiceDefaults]);
  const dirtyVoiceStateRef = useRef<{ lib: boolean; intensity: boolean; moods: boolean }>({
    lib: false,
    intensity: false,
    moods: false,
  });

  const [runtime, setRuntime] = useState<{ boneNames: string[]; rigSettings: CustomRigSettings } | null>(null);
  const [rigReport, setRigReport] = useState<VoiceRigInspectionReport | null>(null);
  const [rigInspectorOpen, setRigInspectorOpen] = useState(false);
  const [forceDriveJawBone, setForceDriveJawBone] = useState<boolean | null>(null);
  const [flipJawAxis, setFlipJawAxis] = useState(false);
  const [jawHingeAxis, setJawHingeAxis] = useState<JawHingeAxis>(() => asset?.rigSettings?.jawHingeAxis ?? 'auto');
  const [testJawWave, setTestJawWave] = useState(false);
  const [testEyeSweep, setTestEyeSweep] = useState(false);
  const [autoBlink, setAutoBlink] = useState(true);
  const [holdBodyStill, setHoldBodyStill] = useState(true);
  const [strippingAnims, setStrippingAnims] = useState(false);
  const manualBlinkStartRef = useRef<number>(-1);
  const [copiedReport, setCopiedReport] = useState(false);
  const isExternalActor = Boolean(actor && actor.target.kind === 'customAsset');
  const [mouthIntensity, setMouthIntensity] = useState<number>(() =>
    loadCharacterMouthIntensity(actor?.id, actor?.label, isExternalActor, persistedVoiceDefaults)
  );
  const [sculptTab, setSculptTab] = useState<'character' | 'simple'>('simple');
  const [leftTab, setLeftTab] = useState<'visemes' | 'expressions'>('visemes');
  const [visemePartTab, setVisemePartTab] = useState<'all' | 'lips' | 'teeth' | 'tongue'>('all');
  const [exprEditorMode, setExprEditorMode] = useState<'easy' | 'faceChart'>('easy');
  const [exprGroupTab, setExprGroupTab] = useState<'mouth' | 'eyes' | 'head' | 'all'>('all');
  const [timelineExpanded, setTimelineExpanded] = useState(false);
  const [clipsPopoverOpen, setClipsPopoverOpen] = useState(false);
  const [rigToolsMenuOpen, setRigToolsMenuOpen] = useState(false);
  const [morphFilter, setMorphFilter] = useState<MorphFilterTab>('mouth');
  const [morphSearch, setMorphSearch] = useState('');
  const [linkSymmetry, setLinkSymmetry] = useState(true);
  const visemeImportRef = useRef<HTMLInputElement | null>(null);

  // Procedural Face Rig ("Face Setup") & live Voice Pin Sculpting state
  const [faceSetupOpen, setFaceSetupOpen] = useState(false);
  const [selectedFaceAnchor, setSelectedFaceAnchor] = useState<FaceAnchorId | null>('eyeL');
  const [selectedFaceAnchors, setSelectedFaceAnchors] = useState<FaceAnchorId[]>(['eyeL']);
  const [faceMarqueeMode, setFaceMarqueeMode] = useState(false);
  const [faceGizmoMode, setFaceGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [showFaceGuides, setShowFaceGuides] = useState(true);
  const [faceTestPose, setFaceTestPose] = useState<FaceRigTestPose>(DEFAULT_FACE_RIG_TEST_POSE);
  const [faceRigStats, setFaceRigStats] = useState<ProceduralFaceRigStats | null>(null);
  const autoFitFaceRigRef = useRef<(() => ProceduralFaceRigSettings | null) | null>(null);
  const snapFaceAnchorsToMeshRef = useRef<
    ((ids: FaceAnchorId[]) => ProceduralFaceRigSettings | null) | null
  >(null);
  type PinSculptSection = 'visemeMouth' | 'exprMouth' | 'exprBrows';
  const [pinSculptSection, setPinSculptSection] = useState<PinSculptSection | null>(null);
  const [selectedSculptPin, setSelectedSculptPin] = useState<FaceExpressionLandmarkId>('upperLipBackL');
  const [pinSymmetryX, setPinSymmetryX] = useState(true);

  const handleSelectSingleFaceAnchor = useCallback((id: FaceAnchorId | null) => {
    setSelectedFaceAnchor(id);
    setSelectedFaceAnchors(id ? [id] : []);
  }, []);

  const handleSelectFaceAnchors = useCallback((ids: FaceAnchorId[], primary: FaceAnchorId | null) => {
    if (ids.length === 0 && primary === null) {
      setSelectedFaceAnchors([]);
      setSelectedFaceAnchor(null);
      return;
    }
    const clean = ids.length > 0 ? ids : primary ? [primary] : [];
    setSelectedFaceAnchors(clean);
    setSelectedFaceAnchor(primary ?? clean[0] ?? null);
  }, []);

  useEffect(() => {
    dirtyVoiceStateRef.current = { lib: false, intensity: false, moods: false };
    setRuntime(null);
    setRigReport(null);
    setForceDriveJawBone(null);
    setFlipJawAxis(false);
    setTestJawWave(false);
    setTestEyeSweep(false);
    setFaceSetupOpen(false);
    setFaceMarqueeMode(false);
    setPinSculptSection(null);
    setActiveViewAngle(null);
    setFaceTestPose(DEFAULT_FACE_RIG_TEST_POSE);
    setFaceRigStats(null);
    setJawHingeAxis(asset?.rigSettings?.jawHingeAxis ?? 'auto');
    setLibrary(loadSavedLibrary(actor?.id, actor?.label, persistedVoiceDefaults));
    setMoodPresets(loadSavedMoodPresets(actor?.id, actor?.label, persistedVoiceDefaults));
    setMood('neutral');
    setFace({ ...DEFAULT_FACE });
    setHead({ ...DEFAULT_HEAD });
    setMouthIntensity(
      loadCharacterMouthIntensity(
        actor?.id,
        actor?.label,
        Boolean(actor && actor.target.kind === 'customAsset'),
        persistedVoiceDefaults
      )
    );
    // Intentionally reload only when actor identity changes; async IndexedDB hydration is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor?.id, actor?.label, actor?.target.kind]);

  useEffect(() => {
    if (!persistedVoiceDefaults) return;
    if (
      !dirtyVoiceStateRef.current.lib &&
      persistedVoiceDefaults.visemeLibrary &&
      persistedVoiceDefaults.visemeLibrary.length > 0
    ) {
      setLibrary(hydratePhonemeLibrary(persistedVoiceDefaults.visemeLibrary));
    }
    if (
      !dirtyVoiceStateRef.current.intensity &&
      typeof persistedVoiceDefaults.visemeMouthIntensity === 'number' &&
      Number.isFinite(persistedVoiceDefaults.visemeMouthIntensity)
    ) {
      setMouthIntensity(persistedVoiceDefaults.visemeMouthIntensity);
    }
    if (
      !dirtyVoiceStateRef.current.moods &&
      persistedVoiceDefaults.voiceMoodPresets &&
      persistedVoiceDefaults.voiceMoodPresets.length > 0
    ) {
      setMoodPresets(hydrateMoodPresetList(persistedVoiceDefaults.voiceMoodPresets));
    }
  }, [actor?.id, persistedVoiceDefaults]);

  const embeddedClipNames = asset?.animationClips ?? [];
  const voiceRigSettings = useMemo<CustomRigSettings>(() => {
    let base: CustomRigSettings;
    if (asset) {
      const cached = getCachedAssetSync(asset.id);
      const resolved = cached ? resolveRigSettings(cached, asset) : (asset.rigSettings ?? DEFAULT_RIG);
      base = runtime?.rigSettings
        ? {
            ...runtime.rigSettings,
            ...resolved,
            boneMap:
              resolved.boneMap && Object.keys(resolved.boneMap).length > 0
                ? resolved.boneMap
                : runtime.rigSettings.boneMap,
          }
        : resolved;
    } else if (runtime?.rigSettings) {
      base = runtime.rigSettings;
    } else {
      base = DEFAULT_RIG;
    }
    return base.mode === 'procedural' ? base : { ...base, mode: 'procedural' };
  }, [runtime?.rigSettings, asset]);

  const availableBoneNames = useMemo(() => {
    const raw =
      (rigReport?.allBoneNames.length ? rigReport.allBoneNames : undefined) ??
      (runtime?.boneNames.length ? runtime.boneNames : undefined) ??
      asset?.boneNames ??
      [];
    return Array.from(new Set(raw));
  }, [rigReport?.allBoneNames, runtime?.boneNames, asset?.boneNames]);

  const effectiveJawFlipped = asset
    ? Boolean(voiceRigSettings.invertedRoles?.jaw)
    : flipJawAxis;

  const effectiveMeshJaw: Required<MeshJawRigSettings> = useMemo(
    () => ({
      mode: voiceRigSettings.meshJawRig?.mode ?? DEFAULT_MESH_JAW_RIG.mode,
      pivotY: voiceRigSettings.meshJawRig?.pivotY ?? DEFAULT_MESH_JAW_RIG.pivotY,
      pivotZ: voiceRigSettings.meshJawRig?.pivotZ ?? DEFAULT_MESH_JAW_RIG.pivotZ,
      splitY: voiceRigSettings.meshJawRig?.splitY ?? DEFAULT_MESH_JAW_RIG.splitY,
    }),
    [voiceRigSettings.meshJawRig]
  );

  const updateAssetFacialRig = useCallback(
    (patch: {
      boneRole?: { role: RigBoneRole; boneName: string };
      jawHingeAxis?: JawHingeAxis;
      toggleFlipJaw?: boolean;
      meshJawRig?: Partial<MeshJawRigSettings>;
      proceduralFaceRig?: ProceduralFaceRigSettings;
    }) => {
      if (patch.jawHingeAxis !== undefined) {
        setJawHingeAxis(patch.jawHingeAxis);
      }
      if (!asset && patch.toggleFlipJaw) {
        setFlipJawAxis((v) => !v);
      }
      const base = voiceRigSettings;
      const nextBoneMap: Partial<Record<RigBoneRole, string>> = { ...base.boneMap };
      if (patch.boneRole) {
        if (patch.boneRole.boneName) {
          nextBoneMap[patch.boneRole.role] = patch.boneRole.boneName;
        } else {
          delete nextBoneMap[patch.boneRole.role];
        }
      }
      const nextInverted = { ...(base.invertedRoles ?? {}) };
      if (asset && patch.toggleFlipJaw) {
        if (nextInverted.jaw) delete nextInverted.jaw;
        else nextInverted.jaw = true;
      }
      const nextMeshJawRig: MeshJawRigSettings | undefined = patch.meshJawRig
        ? {
            mode: patch.meshJawRig.mode ?? base.meshJawRig?.mode ?? DEFAULT_MESH_JAW_RIG.mode,
            pivotY: patch.meshJawRig.pivotY ?? base.meshJawRig?.pivotY ?? DEFAULT_MESH_JAW_RIG.pivotY,
            pivotZ: patch.meshJawRig.pivotZ ?? base.meshJawRig?.pivotZ ?? DEFAULT_MESH_JAW_RIG.pivotZ,
            splitY: patch.meshJawRig.splitY ?? base.meshJawRig?.splitY ?? DEFAULT_MESH_JAW_RIG.splitY,
          }
        : base.meshJawRig;
      const nextRig: CustomRigSettings = {
        ...base,
        boneMap: nextBoneMap,
        facialAutoMapVersion: base.facialAutoMapVersion ?? 1,
        jawHingeAxis: patch.jawHingeAxis ?? base.jawHingeAxis ?? jawHingeAxis,
        meshJawRig: nextMeshJawRig,
        proceduralFaceRig:
          patch.proceduralFaceRig !== undefined
            ? patch.proceduralFaceRig
            : base.proceduralFaceRig,
        invertedRoles: Object.keys(nextInverted).length > 0 ? nextInverted : undefined,
      };
      setRuntime((cur) => ({
        boneNames: cur?.boneNames ?? availableBoneNames,
        rigSettings: nextRig,
      }));
      if (asset) {
        void store.patchCustomAssetMeta(asset.id, (cur) => {
          const curRig = cur.rigSettings ?? nextRig;
          return {
            ...cur,
            boneNames: availableBoneNames.length > 0 ? availableBoneNames : cur.boneNames,
            rigSettings: {
              ...curRig,
              ...nextRig,
              boneMap: nextBoneMap,
              invertedRoles: nextRig.invertedRoles,
              jawHingeAxis: nextRig.jawHingeAxis,
              meshJawRig: nextRig.meshJawRig,
              proceduralFaceRig: nextRig.proceduralFaceRig,
            },
          };
        });
      }
    },
    [asset, availableBoneNames, jawHingeAxis, store, voiceRigSettings]
  );

  const handleStripEmbeddedAnimations = useCallback(async () => {
    if (!asset || strippingAnims) return;
    setStrippingAnims(true);
    try {
      const { updatedMeta, removedCount } = await stripAssetEmbeddedAnimations(asset);
      await store.updateCustomAssetMeta(updatedMeta);
      setRuntime(null);
      setSaveMsg(
        removedCount > 0
          ? `Stripped ${removedCount} embedded animation${removedCount === 1 ? '' : 's'} (mesh, bones & shape keys kept).`
          : 'Cleared animation bindings and switched to clean rig.'
      );
    } catch {
      setSaveMsg('Could not strip embedded animations from this GLB.');
    } finally {
      setStrippingAnims(false);
    }
  }, [asset, store, strippingAnims]);

  // Camera framing controls (defaults to close-up head portrait for lip-sync)
  const [cameraPreset, setCameraPreset] = useState<StageCameraPreset>('head');
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [activeViewAngle, setActiveViewAngle] = useState<StageViewAngle | null>(null);
  const snapViewAngleRef = useRef<((angle: StageViewAngle) => void) | null>(null);
  const handledFaceNonceRef = useRef<number>(0);

  useEffect(() => {
    if (!openFaceSetupNonce || openFaceSetupNonce === handledFaceNonceRef.current) return;
    if (initialActorId && actor?.id !== initialActorId) return;
    handledFaceNonceRef.current = openFaceSetupNonce;
    setPinSculptSection(null);
    setRigInspectorOpen(false);
    setFaceSetupOpen(true);
    setCameraPreset('head');
    setCameraResetNonce((n) => n + 1);
  }, [openFaceSetupNonce, initialActorId, actor?.id]);

  // Audio
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState('');
  const [duration, setDuration] = useState(0);
  const [env, setEnv] = useState<Float32Array | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [zoom, setZoom] = useState(120);
  const [followPlayhead, setFollowPlayhead] = useState(true);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

  // Dialogue
  const [script, setScript] = useState('');
  const [words, setWords] = useState<DialogueWord[]>([]);
  const [selWordId, setSelWordId] = useState<string | null>(null);
  const [selChipId, setSelChipId] = useState<string | null>(null);
  const [marqueeMode, setMarqueeMode] = useState(false);
  const [multiSel, setMultiSel] = useState<string[]>([]);
  const [clip, setClip] = useState<DialogueWord[]>([]);
  const [marquee, setMarquee] = useState<{ x0: number; x1: number } | null>(null);

  // Popup phoneme toolbox state (timeline popover for fast phoneme assignment)
  const [toolboxOpen, setToolboxOpen] = useState(false);

  // Inline dialogs (avoiding window.prompt / window.confirm in iframe environment)
  const [customNameOpen, setCustomNameOpen] = useState(false);
  const [customNameDraft, setCustomNameDraft] = useState('');
  const [moodNameOpen, setMoodNameOpen] = useState(false);
  const [moodNameDraft, setMoodNameDraft] = useState('');
  const [moodMsg, setMoodMsg] = useState('');
  const [confirmReRecord, setConfirmReRecord] = useState(false);

  // Performance
  const [moodPresets, setMoodPresets] = useState<MoodPreset[]>(() =>
    loadSavedMoodPresets(actor?.id, actor?.label, persistedVoiceDefaults)
  );
  const [face, setFace] = useState<FaceParams>({ ...DEFAULT_FACE });
  const [head, setHead] = useState<HeadParams>({ ...DEFAULT_HEAD });
  const [autoHeadMotion, setAutoHeadMotion] = useState(true);
  const [keys, setKeys] = useState<DirectorKey[]>([]);
  const [mood, setMood] = useState('neutral');

  const activeMoodPreset = useMemo(
    () => moodPresets.find((m) => m.id === mood) ?? moodPresets[0] ?? MOOD_PRESETS[0],
    [moodPresets, mood]
  );

  const selWord = words.find((w) => w.id === selWordId) ?? null;
  const selChip = selWord?.chips.find((c) => c.id === selChipId) ?? selWord?.chips[0] ?? null;
  const [library, setLibrary] = useState<Phoneme[]>(() =>
    loadSavedLibrary(actor?.id, actor?.label, persistedVoiceDefaults)
  );
  const [activePhonemeId, setActivePhonemeId] = useState('rest');
  const [copiedVisemePose, setCopiedVisemePose] = useState<{ label: string; shape: MouthShape } | null>(null);
  const [libMsg, setLibMsg] = useState('');
  const activePhoneme = library.find((p) => p.id === activePhonemeId) ?? library[0];
  const selShape: MouthShape = activePhoneme?.shape ?? NEUTRAL_MOUTH;

  const persistVoiceDefaultsBundle = useCallback(
    (patch: {
      library?: Phoneme[];
      mouthIntensity?: number;
      moodPresets?: MoodPreset[];
    }) => {
      if (!actor) return;
      const nextVisemeLib = patch.library
        ? serializePhonemeLibrary(patch.library)
        : persistedVoiceDefaults?.visemeLibrary ?? serializePhonemeLibrary(library);
      const nextIntensity =
        patch.mouthIntensity !== undefined
          ? patch.mouthIntensity
          : persistedVoiceDefaults?.visemeMouthIntensity ?? mouthIntensity;
      const nextMoods = patch.moodPresets
        ? serializeMoodPresetList(patch.moodPresets)
        : persistedVoiceDefaults?.voiceMoodPresets ?? serializeMoodPresetList(moodPresets);

      if (asset) {
        const base = asset.rigSettings ?? voiceRigSettings;
        const nextRig: CustomRigSettings = {
          ...base,
          boneMap: { ...base.boneMap },
          visemeLibrary: nextVisemeLib,
          visemeMouthIntensity: nextIntensity,
          voiceMoodPresets: nextMoods,
        };
        setRuntime((cur) =>
          cur
            ? {
                ...cur,
                rigSettings: {
                  ...cur.rigSettings,
                  visemeLibrary: nextVisemeLib,
                  visemeMouthIntensity: nextIntensity,
                  voiceMoodPresets: nextMoods,
                },
              }
            : cur
        );
        void store.patchCustomAssetMeta(asset.id, (cur) => {
          const curRig = cur.rigSettings ?? nextRig;
          return {
            ...cur,
            boneNames: availableBoneNames.length > 0 ? availableBoneNames : cur.boneNames,
            rigSettings: {
              ...curRig,
              boneMap:
                curRig.boneMap && Object.keys(curRig.boneMap).length > 0
                  ? { ...curRig.boneMap }
                  : { ...nextRig.boneMap },
              visemeLibrary: nextVisemeLib,
              visemeMouthIntensity: nextIntensity,
              voiceMoodPresets: nextMoods,
            },
          };
        });
      } else if (store.currentProject) {
        store.updateProject(
          'save character voice defaults',
          (proj) => ({
            ...proj,
            actorVoiceDefaults: {
              ...(proj.actorVoiceDefaults ?? {}),
              [actor.id]: {
                visemeLibrary: nextVisemeLib,
                visemeMouthIntensity: nextIntensity,
                voiceMoodPresets: nextMoods,
              },
            },
          }),
          false
        );
      }
    },
    [
      actor,
      asset,
      availableBoneNames,
      library,
      moodPresets,
      mouthIntensity,
      persistedVoiceDefaults,
      store,
      voiceRigSettings,
    ]
  );

  const flushDirtyVoiceEditsRef = useRef<() => void>(() => {});
  flushDirtyVoiceEditsRef.current = () => {
    const dirty = dirtyVoiceStateRef.current;
    if (!dirty.lib && !dirty.intensity && !dirty.moods) return;
    if (!actor) return;

    const patch: {
      library?: Phoneme[];
      mouthIntensity?: number;
      moodPresets?: MoodPreset[];
    } = {};

    if (dirty.lib) {
      dirty.lib = false;
      saveLibraryAsDefault(library, actor.id, actor.label);
      patch.library = library;
    }
    if (dirty.intensity) {
      dirty.intensity = false;
      saveCharacterMouthIntensity(mouthIntensity, actor.id, actor.label);
      patch.mouthIntensity = mouthIntensity;
    }
    if (dirty.moods) {
      dirty.moods = false;
      const cleanFace = normalizeFaceParams(face);
      const cleanHead: Partial<HeadParams> = { ...head };
      const nextPresets = moodPresets.map((p) =>
        p.id === mood ? { ...p, face: cleanFace, head: cleanHead } : p
      );
      setMoodPresets(nextPresets);
      saveMoodPresetsForCharacter(nextPresets, actor.id, actor.label);
      patch.moodPresets = nextPresets;
    }
    if (patch.library || patch.mouthIntensity !== undefined || patch.moodPresets) {
      persistVoiceDefaultsBundle(patch);
    }
  };

  useEffect(() => {
    const dirty = dirtyVoiceStateRef.current;
    if (!dirty.lib && !dirty.intensity && !dirty.moods) return;
    const timer = window.setTimeout(() => {
      flushDirtyVoiceEditsRef.current();
    }, 280);
    return () => {
      window.clearTimeout(timer);
    };
  }, [library, mouthIntensity, face, head]);

  useEffect(() => {
    const onHide = () => flushDirtyVoiceEditsRef.current();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      flushDirtyVoiceEditsRef.current();
    };
  }, [actor?.id]);

  const hasExternalMorphs = Boolean(
    rigReport &&
      rigReport.mode !== 'characterMaker' &&
      rigReport.mode !== 'proceduralFaceRig' &&
      rigReport.allMorphNames.length > 0
  );
  const showExternalFacialRigPanel = Boolean(
    isExternalActor &&
      rigReport?.mode !== 'characterMaker' &&
      (availableBoneNames.length > 0 || Boolean(rigReport?.meshJawActive))
  );
  const directMorphSliders = useMemo(
    () => buildDirectMorphSliders(rigReport?.allMorphNames ?? [], linkSymmetry),
    [rigReport?.allMorphNames, linkSymmetry]
  );

  const frameRef = useRef<VoiceOverrideFrame | null>(null);
  const captureLivePoseRef = useRef<null>(null);
  const smoothAudioTimeRef = useRef(0);
  const lastAudioRealTimeRef = useRef(-1);
  const lastAudioSyncPerfRef = useRef(0);
  const lastUiUpdateRef = useRef(0);
  const smoothEnergyRef = useRef(0);
  const smoothPitchRef = useRef(0);
  const smoothYawRef = useRef(0);
  const smoothRollRef = useRef(0);
  const lastTickTimeRef = useRef(0);
  const live = useRef({
    words,
    library,
    selChipShape: selShape as MouthShape | null,
    leftTab,
    face,
    head,
    autoHeadMotion,
    followPlayhead,
    zoom,
    keys,
    env,
    playing,
    time,
    autoBlink,
    forceDriveJawBone,
    flipJawAxis,
    jawHingeAxis,
    mouthIntensity,
    testJawWave,
    testEyeSweep,
  });
  live.current = {
    words,
    library,
    selChipShape: selShape,
    leftTab,
    face,
    head,
    autoHeadMotion,
    followPlayhead,
    zoom,
    keys,
    env,
    playing,
    time,
    autoBlink,
    forceDriveJawBone,
    flipJawAxis,
    jawHingeAxis,
    mouthIntensity,
    testJawWave,
    testEyeSweep,
  };

  const pcmRef = useRef<{ data: Float32Array; rate: number } | null>(null);
  const pendingAutoPlayRef = useRef(false);
  const [cutRange, setCutRange] = useState<{ t0: number; t1: number } | null>(null);

  const loadAudio = useCallback(
    async (
      file: File,
      opts?: {
        autoPlay?: boolean;
        precomputed?: { duration: number; pcm: Float32Array; rate: number; env: Float32Array };
      }
    ): Promise<{ duration: number; env: Float32Array } | null> => {
      pendingAutoPlayRef.current = Boolean(opts?.autoPlay);
      const url = URL.createObjectURL(file);
      setAudioUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return url;
      });
      setAudioName(file.name);
      setPlaying(false);
      setTime(0);
      setTimelineExpanded(true);
      if (opts?.precomputed) {
        setDuration(opts.precomputed.duration);
        pcmRef.current = { data: opts.precomputed.pcm, rate: opts.precomputed.rate };
        setEnv(opts.precomputed.env);
        return { duration: opts.precomputed.duration, env: opts.precomputed.env };
      }
      try {
        const ctx = new AudioContext();
        const buf = await ctx.decodeAudioData(await file.arrayBuffer());
        const chan = buf.getChannelData(0).slice();
        const computedEnv = computeEnvelope(chan, buf.sampleRate);
        setDuration(buf.duration);
        pcmRef.current = { data: chan, rate: buf.sampleRate };
        setEnv(computedEnv);
        void ctx.close();
        return { duration: buf.duration, env: computedEnv };
      } catch {
        setEnv(null);
        return null;
      }
    },
    []
  );

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Saved dialogue library: audio plus the whole phoneme timeline
  const [savedClips, setSavedClips] = useState<VoiceClipMeta[]>([]);
  const [savedId, setSavedId] = useState('');
  const [saveName, setSaveName] = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const refreshSaved = useCallback(() => {
    void listVoiceMetas().then((rows) => setSavedClips(rows.filter((r) => r.performance)));
  }, []);
  useEffect(() => refreshSaved(), [refreshSaved]);

  const saveToLibrary = async () => {
    if (!audioUrl) {
      setSaveMsg('Load or record audio first.');
      return;
    }
    try {
      const blob = await (await fetch(audioUrl)).blob();
      const name = saveName.trim() || audioName.replace(/\.[^.]+$/, '') || 'Dialogue';
      const existing = savedClips.find((c) => c.id === savedId);
      const meta: VoiceClipMeta = {
        id: existing && existing.name === name ? existing.id : makeId('vo'),
        name,
        mimeType: blob.type || 'audio/webm',
        byteSize: blob.size,
        durationSec: duration,
        createdAt: new Date().toISOString(),
        performance: { script, words, keys, face, head, mood },
      };
      await saveVoiceRecord(meta, await blob.arrayBuffer());
      setSavedId(meta.id);
      setSaveMsg(`Saved "${name}".`);
      refreshSaved();
    } catch {
      setSaveMsg('Could not save. Browser storage may be full.');
    }
  };

  const loadFromLibrary = async (id: string) => {
    const meta = savedClips.find((c) => c.id === id);
    const rec = await getVoiceBlobRecord(id);
    if (!meta || !rec) {
      setSaveMsg('That clip could not be found.');
      return;
    }
    await loadAudio(new File([rec.buffer], meta.name, { type: rec.mimeType }));
    const p = meta.performance as
      | { script?: string; words?: DialogueWord[]; keys?: DirectorKey[]; face?: FaceParams; head?: HeadParams; mood?: string }
      | undefined;
    setScript(p?.script ?? '');
    setWords(p?.words ?? []);
    setKeys(p?.keys ?? []);
    setFace({ ...DEFAULT_FACE, ...(p?.face ?? {}) });
    setHead({ ...DEFAULT_HEAD, ...(p?.head ?? {}) });
    setMood(p?.mood ?? 'neutral');
    setSelWordId(null);
    setSelChipId(null);
    setMultiSel([]);
    setSavedId(id);
    setSaveName(meta.name);
    setSaveMsg(`Loaded "${meta.name}".`);
  };

  const removeFromLibrary = async () => {
    if (!savedId) return;
    await deleteVoiceRecord(savedId);
    setSavedId('');
    setSaveMsg('Deleted from library.');
    refreshSaved();
  };

  const aiPanelState = useContextualAiPanelState();
  const [aiPrefs] = useAiPreferences();

  const [recording, setRecording] = useState(false);
  const [recError, setRecError] = useState('');
  const [ttsVoice, setTtsVoice] = useState<TtsVoiceName>('Kore');
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsError, setTtsError] = useState('');
  const recorderRef = useRef<MediaRecorder | null>(null);

  const generateVoiceFromScript = useCallback(
    async (textOverride?: string, options?: TtsGenerationOptions) => {
      if (recording || ttsBusy) return;
      const targetText = (textOverride ?? script).trim();
      setTimelineExpanded(true);
      setTtsError('');
      setRecError('');
      if (!targetText) {
        setTtsError('Type some words in the dialogue script box first.');
        return;
      }
      if (textOverride !== undefined) {
        setScript(targetText);
      }
      const chosenVoice = options?.voice ?? ttsVoice;
      const chosenStyle = options?.style ?? moodToSpeechStyle(mood);
      const chosenModel = options?.model ?? aiPrefs.geminiTtsModel;
      const chosenMime = options?.mimeType ?? 'audio/wav';
      const effectiveApiKey = (options?.apiKey || aiPrefs.geminiApiKey || '').trim() || undefined;
      setTtsBusy(true);
      setSaveMsg('Generating human voice...');
      try {
        const res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: targetText,
            voice: chosenVoice,
            style: chosenStyle,
            model: chosenModel,
            language: options?.language,
            mode: options?.mode,
            speakers: options?.speakers,
            mimeType: chosenMime,
            sampleRate: options?.sampleRate,
            bitRate: options?.bitRate,
            temperature: options?.temperature,
            seed: options?.seed,
            apiKey: effectiveApiKey,
          }),
        });
        const payload = (await res.json().catch(() => null)) as
          | { audioBase64?: string; mimeType?: string; voice?: string; model?: string; error?: string }
          | null;
        if (!res.ok || !payload?.audioBase64) {
          throw new Error(payload?.error || `Voice generation failed (HTTP ${res.status}).`);
        }

        const audioBytes = decodeBase64ToUint8Array(payload.audioBase64);
        if (audioBytes.byteLength < 44) {
          throw new Error('Generated audio response was empty.');
        }
        const mimeType = payload.mimeType || chosenMime || 'audio/wav';
        const fmtMeta = TTS_OUTPUT_FORMATS.find((f) => f.mimeType === mimeType);
        const ext = fmtMeta?.ext ?? (mimeType.includes('mp3') || mimeType.includes('mpeg') ? 'mp3' : mimeType.includes('ogg') ? 'ogg' : 'wav');
        const spokenForAlign =
          extractSpokenScriptForAlignment(targetText, options?.mode === 'multi') || targetText;
        const slug =
          spokenForAlign
            .replace(/[^a-zA-Z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 28) || 'Human_Voice';
        const audioFile = new File([audioBytes], `${slug}.${ext}`, { type: mimeType });

        setTestJawWave(false);
        setFaceTestPose((cur) => (cur.active ? DEFAULT_FACE_RIG_TEST_POSE : cur));
        setCutRange(null);
        setMarquee(null);
        setMultiSel([]);
        setSavedId('');
        setSaveName(
          options?.clipName ||
            spokenForAlign
              .split(/\s+/)
              .slice(0, 4)
              .join(' ')
        );
        setZoom((z) => (z < 145 ? 145 : z));
        previewSourceRef.current = 'timeline';

        const decoded = await loadAudio(audioFile, {
          autoPlay: options?.autoPlay ?? true,
        });
        if (!decoded) {
          throw new Error(`Could not decode generated voice audio (${mimeType}).`);
        }

        const spans = findVoicedSpans(decoded.env);
        const alignedWords = autoTimeWords(spokenForAlign, spans, decoded.duration, decoded.env);
        setWords(alignedWords);
        setSelWordId(alignedWords[0]?.id ?? null);
        setSelChipId(alignedWords[0]?.chips[0]?.id ?? null);
        setSaveMsg(`Human voice ready (${payload.voice || chosenVoice}).`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not generate human voice.';
        setTtsError(msg);
        setSaveMsg('');
      } finally {
        setTtsBusy(false);
      }
    },
    [aiPrefs.geminiTtsModel, loadAudio, mood, recording, script, ttsBusy, ttsVoice]
  );

  const loadTestAudio = useCallback(() => {
    if (recording || ttsBusy) return;
    setScript(TEST_DIALOGUE_SCRIPT);
    setTimelineExpanded(true);
    void generateVoiceFromScript(TEST_DIALOGUE_SCRIPT, {
      clipName: 'Test Dialogue',
      autoPlay: true,
    });
  }, [generateVoiceFromScript, recording, ttsBusy]);

  const toggleRecord = useCallback(async () => {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
      return;
    }
    setRecError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        recorderRef.current = null;
        const type = rec.mimeType || 'audio/webm';
        const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        void loadAudio(new File(chunks, `Recording.${ext}`, { type }));
      };
      recorderRef.current = rec;
      setPlaying(false);
      rec.start();
      setRecording(true);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setRecError('No microphone detected. Connect a mic and try again.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setRecError('Microphone is busy in another app. Close it and try again.');
      } else {
        setRecError('Microphone blocked. Allow mic access in your browser site settings (address bar icon) and try again.');
      }
    }
  }, [loadAudio]);

  useEffect(
    () => () => {
      const r = recorderRef.current;
      if (r && r.state === 'recording') r.stop();
    },
    []
  );

  // Playback clock and per-frame direction
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const nowPerf = performance.now();
      const dt =
        lastTickTimeRef.current > 0
          ? Math.min(0.08, Math.max(0.001, (nowPerf - lastTickTimeRef.current) / 1000))
          : 0.016;
      lastTickTimeRef.current = nowPerf;

      const a = audioRef.current;
      const L = live.current;

      let t = L.time;
      if (a && L.playing) {
        const audioRealT = a.currentTime;
        if (lastAudioRealTimeRef.current < 0 || Math.abs(audioRealT - lastAudioRealTimeRef.current) > 0.12) {
          smoothAudioTimeRef.current = audioRealT;
          lastAudioRealTimeRef.current = audioRealT;
          lastAudioSyncPerfRef.current = nowPerf;
        } else if (audioRealT !== lastAudioRealTimeRef.current) {
          lastAudioRealTimeRef.current = audioRealT;
          lastAudioSyncPerfRef.current = nowPerf;
          const drift = audioRealT - smoothAudioTimeRef.current;
          if (Math.abs(drift) > 0.04) {
            smoothAudioTimeRef.current += drift * 0.25;
          }
        } else {
          const elapsedSinceSync = (nowPerf - lastAudioSyncPerfRef.current) / 1000;
          const predictedT = lastAudioRealTimeRef.current + elapsedSinceSync;
          smoothAudioTimeRef.current = Math.min(predictedT, lastAudioRealTimeRef.current + 0.1);
        }
        t = THREE.MathUtils.clamp(smoothAudioTimeRef.current, 0, duration > 0 ? duration : 9999);

        // Auto-scroll timeline to follow playhead smoothly during playback
        if (L.followPlayhead && timelineScrollRef.current) {
          const el = timelineScrollRef.current;
          const px = t * L.zoom;
          const visibleW = el.clientWidth;
          if (visibleW > 0) {
            el.scrollLeft = Math.max(0, px - visibleW * 0.35);
          }
        }

        // Throttle UI scrubber update to ~30fps for smooth visual feedback without high-frequency React rerenders
        if (nowPerf - lastUiUpdateRef.current >= 33) {
          lastUiUpdateRef.current = nowPerf;
          setTime(t);
        }
        if (a.ended) {
          setPlaying(false);
          setTime(duration || t);
        }
      } else {
        lastAudioRealTimeRef.current = -1;
        smoothAudioTimeRef.current = L.time;
        t = L.time;
      }

      let f = L.face;
      let h = L.head;
      if (L.keys.length) {
        const s = sampleKeys(L.keys, t);
        f = s.face;
        h = s.head;
      }
      let mouth: MouthShape = NEUTRAL_MOUTH;
      let speaking = false;
      let rawEnergy = 0;
      const useTimeline =
        L.playing ||
        scrubbingRef.current ||
        (previewSourceRef.current === 'timeline' && (L.words.length > 0 || Boolean(L.env)));
      if (useTimeline) {
        const sampleTime = L.playing ? t + 0.035 : t;
        if (L.words.length > 0) {
          // Look slightly ahead during playback so the mouth arrives on the sound instead of trailing it;
          // during scrubbing or paused timeline inspection, sample the exact playhead position.
          const r = resolveMouthAt(L.words, sampleTime, L.library);
          mouth = r.shape;
          speaking = r.speaking;
          if (L.env && speaking) {
            const i = Math.min(L.env.length - 1, Math.max(0, Math.floor(t * 100)));
            rawEnergy = Math.min(1, (L.env[i] ?? 0) / ENVELOPE_PEAK);
          } else if (speaking) {
            rawEnergy = 0.6;
          }
        } else if (L.env) {
          const i = Math.min(L.env.length - 1, Math.max(0, Math.floor(t * 100)));
          rawEnergy = Math.min(1, (L.env[i] ?? 0) / ENVELOPE_PEAK);
          speaking = rawEnergy > 0.04;
          mouth = speaking
            ? {
                ...NEUTRAL_MOUTH,
                openAh: Math.min(1.1, rawEnergy * 0.9),
                roundOo: Math.min(0.4, rawEnergy * 0.15),
              }
            : NEUTRAL_MOUTH;
        }
      } else if (L.testJawWave) {
        const nowSec = performance.now() / 1000;
        const wave = 0.5 + 0.5 * Math.sin(nowSec * 5.2);
        mouth = {
          ...NEUTRAL_MOUTH,
          openAh: wave * 0.95,
          roundOo: (1 - wave) * 0.2,
          useDirectMorphs: false,
        };
        speaking = true;
      } else if (L.leftTab === 'visemes' && L.selChipShape) {
        mouth = L.selChipShape;
        speaking = true;
      } else {
        mouth = NEUTRAL_MOUTH;
        speaking = false;
      }
      if (L.testEyeSweep) {
        const nowSec = performance.now() / 1000;
        f = {
          ...f,
          eyeYaw: Math.sin(nowSec * 2.8) * 0.95,
          eyePitch: Math.sin(nowSec * 1.4) * 0.45,
        };
      }
      if (f.attachMouth === false) {
        f = {
          ...f,
          smile: 0,
          mouthCornerY: 0,
          mouthWidth: 0,
          upperLipLift: 0,
          lowerLipDrop: 0,
          mouthClose: 0,
          upperTeethSlide: 0,
          upperTeethDepth: 0,
          upperTeethHeight: 0,
          lowerTeethSlide: 0,
          lowerTeethDepth: 0,
          lowerTeethHeight: 0,
          pinOffsets: stripMouthPinOffsets(f.pinOffsets),
        };
      }

      // Filter raw 100Hz RMS audio peaks into a stable, organic phrase/syllable energy follower
      smoothEnergyRef.current = THREE.MathUtils.damp(
        smoothEnergyRef.current,
        speaking ? rawEnergy : 0,
        6.5,
        dt
      );
      const gestureEnergy = smoothEnergyRef.current;

      // Auto head gestures (can be toggled in toolbar, and only activates when speaking with nod/turn/tilt > 0)
      const headActive = Boolean(L.autoHeadMotion) && speaking && gestureEnergy > 0.02;
      const nodOsc = Math.sin(t * 3.4);
      const turnOsc = Math.sin(t * 1.7);
      const tiltOsc = Math.sin(t * 2.2 + 0.8);

      const targetPitch = headActive
        ? -h.lookPitch * 0.35 + (nodOsc * 0.045 + 0.02) * gestureEnergy * (h.nod ?? 1)
        : -h.lookPitch * 0.35;
      const targetYaw = headActive
        ? h.lookYaw * 0.5 + turnOsc * 0.065 * gestureEnergy * (h.turn ?? 1)
        : h.lookYaw * 0.5;
      const targetRoll = headActive
        ? h.lean * 0.25 + tiltOsc * 0.045 * gestureEnergy * (h.tilt ?? 1)
        : h.lean * 0.25;

      smoothPitchRef.current = THREE.MathUtils.damp(smoothPitchRef.current, targetPitch, 14, dt);
      smoothYawRef.current = THREE.MathUtils.damp(smoothYawRef.current, targetYaw, 12, dt);
      smoothRollRef.current = THREE.MathUtils.damp(smoothRollRef.current, targetRoll, 12, dt);

      const pitch = smoothPitchRef.current;
      const yaw = smoothYawRef.current;
      const roll = smoothRollRef.current;

      // Smooth 180ms manual blink pulse when the user clicks "Blink"
      let blinkPulse = 0;
      if (manualBlinkStartRef.current >= 0) {
        const elapsed = (performance.now() - manualBlinkStartRef.current) / 1000;
        const dur = 0.18;
        if (elapsed >= dur) {
          manualBlinkStartRef.current = -1;
        } else {
          const u = elapsed / dur;
          if (u < 0.38) {
            const k = u / 0.38;
            blinkPulse = k * k;
          } else if (u < 0.54) {
            blinkPulse = 1;
          } else {
            const k = 1 - (u - 0.54) / 0.46;
            blinkPulse = k * (2 - k);
          }
        }
      }

      frameRef.current = {
        speaking,
        mouth,
        face: f,
        headPitch: pitch,
        headYaw: yaw,
        headRoll: roll,
        lookYaw: h.lookYaw,
        lookPitch: h.lookPitch,
        autoBlink: L.autoBlink,
        blinkPulse,
        forceDriveJawBone: L.forceDriveJawBone,
        flipJawAxis: L.flipJawAxis,
        jawHingeAxis: L.jawHingeAxis,
        mouthIntensity: L.mouthIntensity,
      };
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      frameRef.current = null;
    };
  }, []);

  useEffect(() => {
    const a = audioRef.current;
    if (playing) {
      setFaceTestPose((cur) => (cur.active ? DEFAULT_FACE_RIG_TEST_POSE : cur));
    }
    if (!a) return;
    if (playing) {
      if (a.ended || (Number.isFinite(a.duration) && a.duration > 0 && a.currentTime >= a.duration - 0.02)) {
        a.currentTime = 0;
        smoothAudioTimeRef.current = 0;
        lastAudioRealTimeRef.current = -1;
        lastAudioSyncPerfRef.current = performance.now();
        setTime(0);
      }
      void a.play().catch(() => setPlaying(false));
    } else {
      a.pause();
    }
  }, [playing]);

  const seek = (t: number) => {
    const c = Math.max(0, Math.min(duration || t, t));
    if (audioRef.current) audioRef.current.currentTime = c;
    smoothAudioTimeRef.current = c;
    lastAudioRealTimeRef.current = c;
    lastAudioSyncPerfRef.current = performance.now();
    live.current.time = c;
    setTime(c);
    if (followPlayhead && timelineScrollRef.current) {
      const el = timelineScrollRef.current;
      const px = c * zoom;
      const visibleW = el.clientWidth;
      if (visibleW > 0 && (px < el.scrollLeft + 30 || px > el.scrollLeft + visibleW - 50)) {
        el.scrollLeft = Math.max(0, px - visibleW * 0.35);
      }
    }
  };

  const toggleFollowPlayhead = () => {
    setFollowPlayhead((prev) => {
      const next = !prev;
      if (next && timelineScrollRef.current) {
        const el = timelineScrollRef.current;
        const px = live.current.time * live.current.zoom;
        const visibleW = el.clientWidth;
        if (visibleW > 0) {
          el.scrollLeft = Math.max(0, px - visibleW * 0.35);
        }
      }
      return next;
    });
  };

  const zoomAtCenter = (factor: number) => {
    const el = timelineScrollRef.current;
    const currentZoom = live.current.zoom;
    const nextZoom = Math.min(1200, Math.max(20, Math.round(currentZoom * factor)));
    if (nextZoom === currentZoom) return;

    if (el) {
      const visibleW = el.clientWidth;
      const anchorX = visibleW > 0 ? visibleW / 2 : 0;
      const anchorTime = (el.scrollLeft + anchorX) / currentZoom;
      const nextScrollLeft = Math.max(0, anchorTime * nextZoom - anchorX);
      setZoom(nextZoom);
      live.current.zoom = nextZoom;
      requestAnimationFrame(() => {
        if (el) el.scrollLeft = nextScrollLeft;
      });
    } else {
      setZoom(nextZoom);
      live.current.zoom = nextZoom;
    }
  };

  // Wheel scroll zooming into and out of the timeline centered at cursor position
  useEffect(() => {
    if (!timelineExpanded) return;
    const el = timelineScrollRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      // If horizontal trackpad gesture or Shift key is held, allow native horizontal panning
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        return;
      }

      // Vertical wheel or trackpad pinch (ctrlKey) -> Zoom into/out of timeline centered at mouse cursor
      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const currentScrollLeft = el.scrollLeft;
      const currentZoom = live.current.zoom;
      const cursorTime = Math.max(0, (currentScrollLeft + cursorX) / currentZoom);

      let factor = 1;
      if (e.ctrlKey) {
        // Trackpad pinch gesture: gentle continuous scaling
        const clampedDelta = Math.max(-40, Math.min(40, e.deltaY));
        factor = Math.exp(-clampedDelta * 0.002);
      } else {
        // Standard mouse scroll wheel: smooth ~5% step per wheel notch instead of large jumps
        const clampedDelta = Math.max(-50, Math.min(50, e.deltaY));
        factor = Math.exp(-clampedDelta * 0.001);
      }

      let nextZoom = Math.min(1200, Math.max(20, Math.round(currentZoom * factor)));
      // Ensure at least 1px change if user wheeled and bounds permit
      if (nextZoom === currentZoom) {
        if (e.deltaY < 0 && currentZoom < 1200) nextZoom = currentZoom + 1;
        else if (e.deltaY > 0 && currentZoom > 20) nextZoom = currentZoom - 1;
      }
      if (nextZoom === currentZoom) return;

      const nextScrollLeft = Math.max(0, cursorTime * nextZoom - cursorX);

      setZoom(nextZoom);
      live.current.zoom = nextZoom;

      el.scrollLeft = nextScrollLeft;
      requestAnimationFrame(() => {
        if (el) el.scrollLeft = nextScrollLeft;
      });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [timelineExpanded]);

  const scrubbingRef = useRef(false);
  const previewSourceRef = useRef<'timeline' | 'phoneme'>('phoneme');
  const scrubTimer = useRef<number | null>(null);
  // Jump to a time and let a short burst of audio play so the user hears where they are
  const scrubTo = (t: number) => {
    previewSourceRef.current = 'timeline';
    setFaceTestPose((cur) => (cur.active ? DEFAULT_FACE_RIG_TEST_POSE : cur));
    seek(t);
    const a = audioRef.current;
    if (!a || live.current.playing) return;
    void a.play().catch(() => undefined);
    if (scrubTimer.current !== null) window.clearTimeout(scrubTimer.current);
    scrubTimer.current = window.setTimeout(() => {
      if (!live.current.playing) a.pause();
    }, 110);
  };

  // Waveform drawing
  const waveRef = useRef<HTMLCanvasElement | null>(null);
  const lastWordEnd = words.reduce((m, w) => Math.max(m, w.end), 0);
  const totalW = Math.max(600, Math.ceil(Math.max(duration, lastWordEnd + 0.5) * zoom));
  useEffect(() => {
    const c = waveRef.current;
    if (!c) return;
    c.width = totalW;
    c.height = WAVE_H;
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, totalW, WAVE_H);
    if (!env) return;
    g.fillStyle = '#4fb59a';
    for (let x = 0; x < totalW; x++) {
      const i0 = Math.floor((x / zoom) * 100);
      const i1 = Math.max(i0 + 1, Math.floor(((x + 1) / zoom) * 100));
      let m = 0;
      for (let i = i0; i < i1 && i < env.length; i++) m = Math.max(m, env[i]);
      const h = Math.min(WAVE_H, (m / ENVELOPE_PEAK) * WAVE_H);
      g.fillRect(x, (WAVE_H - h) / 2, 1, Math.max(1, h));
    }
  }, [env, zoom, totalW]);

  const updateWord = (id: string, patch: Partial<DialogueWord>) =>
    setWords((ws) => ws.map((w) => (w.id === id ? { ...w, ...patch } : w)));

  const dragEdge = (e: React.PointerEvent, w: DialogueWord, edge: 'start' | 'end') => {
    e.stopPropagation();
    const startX = e.clientX;
    const orig = w[edge];
    const move = (ev: PointerEvent) => {
      const v = Math.max(0, orig + (ev.clientX - startX) / zoom);
      if (edge === 'start') updateWord(w.id, { start: Math.min(v, w.end - 0.03) });
      else updateWord(w.id, { end: Math.max(v, w.start + 0.03) });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  const dragWords = (e: React.PointerEvent, ids: string[]) => {
    const startX = e.clientX;
    const orig = new Map(live.current.words.filter((x) => ids.includes(x.id)).map((x) => [x.id, { s: x.start, e: x.end }]));
    const minStart = Math.min(...Array.from(orig.values()).map((o) => o.s));
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) < 3) return;
      moved = true;
      const dt = Math.max(-minStart, dx / zoom);
      setWords((ws) =>
        ws.map((x) => {
          const o = orig.get(x.id);
          return o ? { ...x, start: o.s + dt, end: o.e + dt } : x;
        })
      );
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (moved) setWords((ws) => [...ws].sort((a, b) => a.start - b.start));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const autoTime = () => {
    const spans = env ? findVoicedSpans(env) : [];
    const ws = script.trim()
      ? autoTimeWords(script, spans, duration, env)
      : spans.map(([a, b], i) => makeWord(`word ${i + 1}`, a, b));
    setWords(ws);
    setSelWordId(ws[0]?.id ?? null);
    setSelChipId(ws[0]?.chips[0]?.id ?? null);
  };

  const selectedIds = multiSel.length ? multiSel : selWordId ? [selWordId] : [];
  const cutAudio = (t0: number, t1: number) => {
    const pcm = pcmRef.current;
    if (!pcm) return;
    const a = Math.max(0, Math.floor(t0 * pcm.rate));
    const b = Math.min(pcm.data.length, Math.ceil(t1 * pcm.rate));
    if (b <= a) return;
    const out = new Float32Array(pcm.data.length - (b - a));
    out.set(pcm.data.subarray(0, a), 0);
    out.set(pcm.data.subarray(b), a);
    const s = a / pcm.rate;
    const gap = (b - a) / pcm.rate;
    setWords((ws) =>
      ws.flatMap((w) => {
        if (w.end <= s) return [w];
        if (w.start >= s + gap) return [{ ...w, start: w.start - gap, end: w.end - gap }];
        const ns = w.start < s ? w.start : s;
        const ne = w.end > s + gap ? w.end - gap : s;
        return ne - ns > 0.03 ? [{ ...w, start: ns, end: ne }] : [];
      })
    );
    // Encode as 16-bit mono WAV so the cut audio loads like any other file
    const view = new DataView(new ArrayBuffer(44 + out.length * 2));
    const str = (o: number, v: string) => [...v].forEach((ch, i) => view.setUint8(o + i, ch.charCodeAt(0)));
    str(0, 'RIFF');
    view.setUint32(4, 36 + out.length * 2, true);
    str(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, pcm.rate, true);
    view.setUint32(28, pcm.rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    str(36, 'data');
    view.setUint32(40, out.length * 2, true);
    for (let i = 0; i < out.length; i++) {
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, out[i])) * 0x7fff, true);
    }
    void loadAudio(new File([view.buffer], audioName || 'Recording.wav', { type: 'audio/wav' }));
    setCutRange(null);
    setMarquee(null);
    setMultiSel([]);
    setSelWordId(null);
    setSelChipId(null);
  };

  const deleteSelected = () => {
    if (cutRange && cutRange.t1 - cutRange.t0 > 0.02) {
      cutAudio(cutRange.t0, cutRange.t1);
      return;
    }
    if (!selectedIds.length) return;
    const chipWord = selChipId && selectedIds.length === 1 ? words.find((w) => w.id === selectedIds[0]) : undefined;
    if (chipWord && chipWord.chips.length > 1 && chipWord.chips.some((c) => c.id === selChipId)) {
      updateWord(chipWord.id, { chips: chipWord.chips.filter((c) => c.id !== selChipId) });
      setSelChipId(null);
      return;
    }
    setWords((ws) => ws.filter((w) => !selectedIds.includes(w.id)));
    setMultiSel([]);
    setSelWordId(null);
    setSelChipId(null);
  };

  const copySelected = () => {
    const picked = words.filter((w) => selectedIds.includes(w.id));
    if (picked.length) setClip(picked.map((w) => ({ ...w, chips: w.chips.map((c) => ({ ...c })) })));
  };

  const pasteClip = () => {
    if (!clip.length) return;
    const base = Math.min(...clip.map((w) => w.start));
    const fresh = clip.map((w) => ({
      ...w,
      id: makeId('w'),
      start: w.start - base + time,
      end: w.end - base + time,
      chips: w.chips.map((c) => ({ ...c, id: makeId('c') })),
    }));
    setWords((ws) => [...ws, ...fresh].sort((a, b) => a.start - b.start));
    setMultiSel(fresh.map((w) => w.id));
    setSelWordId(fresh[0].id);
    setSelChipId(null);
  };

  const actionsRef = useRef({ deleteSelected, copySelected, pasteClip });
  actionsRef.current = { deleteSelected, copySelected, pasteClip };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolboxOpen(false);
        setCustomNameOpen(false);
        setMoodNameOpen(false);
        setClipsPopoverOpen(false);
        setRigToolsMenuOpen(false);
        setConfirmReRecord(false);
        return;
      }
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      const typing = tag === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type);
      if (typing || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      const mod = e.metaKey || e.ctrlKey;
      const a = actionsRef.current;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        a.deleteSelected();
      } else if (mod && e.key.toLowerCase() === 'c') {
        a.copySelected();
      } else if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        a.pasteClip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const startMarquee = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    const x0 = e.clientX - r.left;
    setMarquee({ x0, x1: x0 });
    let x1 = x0;
    const move = (ev: PointerEvent) => {
      x1 = Math.max(0, Math.min(r.width, ev.clientX - r.left));
      setMarquee({ x0, x1 });
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      if (!commit) return;
      const t0 = Math.min(x0, x1) / zoom;
      const t1 = Math.max(x0, x1) / zoom;
      const hit = live.current.words.filter((w) => w.end >= t0 && w.start <= t1).map((w) => w.id);
      setCutRange(t1 - t0 > 0.05 ? { t0, t1 } : null);
      setMultiSel(hit);
      setSelWordId(hit[0] ?? null);
      setSelChipId(null);
    };
    const up = () => finish(true);
    const cancel = () => finish(true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
  };

  const assignPhoneme = (phoneme: string) => {
    if (!selWord || !selChip) return;
    updateWord(selWord.id, {
      chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, phoneme, custom: undefined } : c)),
    });
  };

  const lastAssignRef = useRef<{ wordId: string; chipId: string; prev: string } | null>(null);
  const pickPhoneme = (id: string) => {
    setTestJawWave(false);
    setFaceTestPose((cur) => (cur.active ? DEFAULT_FACE_RIG_TEST_POSE : cur));
    setFaceSetupOpen(false);
    previewSourceRef.current = 'phoneme';
    setLeftTab('visemes');
    setActivePhonemeId(id);
    if (selWord && selChip) {
      lastAssignRef.current = { wordId: selWord.id, chipId: selChip.id, prev: selChip.phoneme };
      assignPhoneme(id);
    }
  };

  const insertPhonemeAtPlayhead = (phoneme: string) => {
    previewSourceRef.current = 'phoneme';
    const undo = lastAssignRef.current;
    lastAssignRef.current = null;
    const chipId = makeId('c');
    const newWordId = makeId('w');
    const label = getPhoneme(phoneme, library).label;
    let targetWordId = newWordId;
    setWords((all) => {
      const ws = undo
        ? all.map((w) =>
            w.id === undo.wordId
              ? { ...w, chips: w.chips.map((c) => (c.id === undo.chipId ? { ...c, phoneme: undo.prev } : c)) }
              : w
          )
        : all;
      const host = ws.find((w) => time >= w.start && time <= w.end);
      const chip = { id: chipId, phoneme, weight: phonemeWeight(phoneme) };
      if (host) {
        targetWordId = host.id;
        const total = host.chips.reduce((s, c) => s + (c.weight ?? 1), 0);
        const frac = ((time - host.start) / Math.max(0.001, host.end - host.start)) * total;
        let cum = 0;
        let idx = host.chips.length;
        for (let i = 0; i < host.chips.length; i++) {
          const wt = host.chips[i].weight ?? 1;
          if (cum + wt > frac) {
            idx = frac - cum < wt / 2 ? i : i + 1;
            break;
          }
          cum += wt;
        }
        const chips = [...host.chips.slice(0, idx), chip, ...host.chips.slice(idx)];
        return ws.map((w) => (w.id === host.id ? { ...w, chips } : w));
      }
      const nextStart = ws.reduce((m, w) => (w.start > time ? Math.min(m, w.start) : m), Infinity);
      const end = Math.min(time + 0.12, nextStart);
      return [...ws, { id: newWordId, text: label, start: time, end: Math.max(end, time + 0.03), chips: [chip] }].sort(
        (a, b) => a.start - b.start
      );
    });
    setActivePhonemeId(phoneme);
    setSelWordId(targetWordId);
    setSelChipId(chipId);
    setMultiSel([]);
  };

  const setLibShape = (key: keyof MouthShape, v: number) => {
    dirtyVoiceStateRef.current.lib = true;
    setTestJawWave(false);
    previewSourceRef.current = 'phoneme';
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? { ...p, shape: { ...p.shape, [key]: v, useDirectMorphs: false } }
          : p
      )
    );
  };

  const setDirectMorphKeys = (keysToSet: string[], v: number) => {
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(0, Math.min(1.25, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) => {
        if (p.id !== activePhonemeId) return p;
        const nextOverrides: Record<string, number> = { ...(p.shape.morphOverrides ?? {}) };
        for (const k of keysToSet) {
          if (clean <= 0.005) delete nextOverrides[k];
          else nextOverrides[k] = clean;
        }
        return {
          ...p,
          shape: {
            ...p.shape,
            useDirectMorphs: true,
            morphOverrides: nextOverrides,
          },
        };
      })
    );
  };

  const setDirectJawAmount = (v: number) => {
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(0, Math.min(1.25, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: true,
                jawBoneAmount: clean,
                morphOverrides: p.shape.morphOverrides ?? {},
              },
            }
          : p
      )
    );
  };

  const setTeethBoneSlider = (
    key:
      | 'upperTeeth'
      | 'upperTeethDepth'
      | 'upperTeethThickness'
      | 'upperTeethWidth'
      | 'upperTeethSize'
      | 'lowerTeeth'
      | 'lowerTeethDepth'
      | 'lowerTeethThickness'
      | 'lowerTeethWidth'
      | 'lowerTeethSize'
      | 'tongueRootWidth'
      | 'tongueTipWidth'
      | 'tongueSize',
    v: number
  ) => {
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(-1, Math.min(1, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                [key]: clean,
              },
            }
          : p
      )
    );
  };

  const setMouthSizeSlider = (v: number) => {
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    const clean = Math.round(Math.max(-0.65, Math.min(0.55, v)) * 100) / 100;
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                mouthSize: clean,
              },
            }
          : p
      )
    );
  };

  const startSculptFromAuto = () => {
    if (!rigReport) return;
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    const seeded = seedDirectMorphsFromAutoShape(selShape, rigReport.matchedMouthChannels, mouthIntensity);
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: true,
                morphOverrides: seeded.morphOverrides,
                jawBoneAmount: seeded.jawBoneAmount,
              },
            }
          : p
      )
    );
    setLibMsg(`Copied current "${activePhoneme?.label}" pose into direct sliders — refine freely!`);
    window.setTimeout(() => setLibMsg(''), 2800);
  };

  const zeroDirectSculpt = () => {
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: true,
                morphOverrides: {},
                jawBoneAmount: 0,
                upperMouthCurve: 0,
                upperTeethCurve: 0,
                lowerTeethCurve: 0,
                mouthSize: 0,
                upperTeeth: 0,
                upperTeethDepth: 0,
                upperTeethThickness: 0,
                upperTeethWidth: 0,
                upperTeethSize: 0,
                lowerTeeth: 0,
                lowerTeethDepth: 0,
                lowerTeethThickness: 0,
                lowerTeethWidth: 0,
                lowerTeethSize: 0,
                tongueRootWidth: 0,
                tongueTipWidth: 0,
                tongueSize: 0,
                pinOffsets: undefined,
              },
            }
          : p
      )
    );
  };

  const switchVisemeBackToAuto = () => {
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    setLibrary((lib) =>
      lib.map((p) =>
        p.id === activePhonemeId
          ? {
              ...p,
              shape: {
                ...p.shape,
                useDirectMorphs: false,
                morphOverrides: undefined,
                jawBoneAmount: undefined,
              },
            }
          : p
      )
    );
  };

  const resetPhoneme = () => {
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    const factory = PHONEME_LIBRARY.find((p) => p.id === activePhonemeId);
    setLibrary((lib) =>
      lib.map((p) => (p.id === activePhonemeId ? { ...p, shape: factory ? { ...factory.shape } : { ...NEUTRAL_MOUTH } } : p))
    );
  };

  const commitSaveAsCustom = () => {
    const name = customNameDraft.trim();
    if (!name) return;
    dirtyVoiceStateRef.current.lib = true;
    const id = makeId('cp');
    setLibrary((lib) => [
      ...lib,
      {
        id,
        label: name,
        sounds: 'custom',
        shape: {
          ...selShape,
          morphOverrides: selShape.morphOverrides ? { ...selShape.morphOverrides } : undefined,
          pinOffsets: cloneFacePinOffsets(selShape.pinOffsets),
        },
        custom: true,
      },
    ]);
    setActivePhonemeId(id);
    if (selWord && selChip) assignPhoneme(id);
    setCustomNameOpen(false);
    setCustomNameDraft('');
    setLibMsg(`Added custom shape "${name}"`);
    window.setTimeout(() => setLibMsg(''), 2500);
  };

  const deleteCustom = () => {
    if (!activePhoneme?.custom) return;
    dirtyVoiceStateRef.current.lib = true;
    setLibrary((lib) => lib.filter((p) => p.id !== activePhonemeId));
    setActivePhonemeId('rest');
  };

  const copyActiveVisemePose = () => {
    const label = activePhoneme?.label ?? activePhonemeId;
    setCopiedVisemePose({ label, shape: withDefaults(selShape) });
    setLibMsg(`Copied "${label}" mouth pose — pick another viseme & click Paste.`);
    window.setTimeout(() => setLibMsg(''), 3000);
  };

  const pasteToActiveVisemePose = () => {
    if (!copiedVisemePose) return;
    dirtyVoiceStateRef.current.lib = true;
    previewSourceRef.current = 'phoneme';
    setTestJawWave(false);
    const cloned = withDefaults(copiedVisemePose.shape);
    setLibrary((lib) =>
      lib.map((p) => (p.id === activePhonemeId ? { ...p, shape: cloned } : p))
    );
    const targetLabel = activePhoneme?.label ?? activePhonemeId;
    setLibMsg(`Pasted "${copiedVisemePose.label}" into "${targetLabel}".`);
    window.setTimeout(() => setLibMsg(''), 2800);
  };

  const copyExpressionMouthToViseme = () => {
    const label = activeMoodPreset?.label ?? 'Expression';
    const cleanMouthPins: FacePinOffsets = {};
    if (nfLive.pinOffsets) {
      for (const [k, v] of Object.entries(nfLive.pinOffsets) as [FaceExpressionLandmarkId, [number, number, number]][]) {
        if (!v || !isLandmarkInSculptGroup(k, 'mouthAndCheek')) continue;
        cleanMouthPins[k] = [v[0], v[1], v[2]];
      }
    }
    const shape = faceParamsToMouthShape(nfLive, cleanMouthPins);
    setCopiedVisemePose({ label: `${label} mouth`, shape });
    setMoodMsg(`Copied "${label}" mouth — switch to Visemes & click Paste on any shape.`);
    window.setTimeout(() => setMoodMsg(''), 3200);
  };

  const saveDefault = () => {
    dirtyVoiceStateRef.current.lib = false;
    dirtyVoiceStateRef.current.intensity = false;
    saveLibraryAsDefault(library, actor?.id, actor?.label);
    saveCharacterMouthIntensity(mouthIntensity, actor?.id, actor?.label);
    persistVoiceDefaultsBundle({
      library,
      mouthIntensity,
      moodPresets,
    });
    setLibMsg(
      actor?.label
        ? `Saved default visemes for ${actor.label} (saved to character & project!)`
        : 'Saved as your default shapes'
    );
    window.setTimeout(() => setLibMsg(''), 3200);
  };

  const exportVisemeProfile = () => {
    const safeName = (actor?.label || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const payload = JSON.stringify({ character: actor?.label, mouthIntensity, library, moodPresets }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}-face-poses.json`;
    a.click();
    URL.revokeObjectURL(url);
    setLibMsg(`Exported ${safeName}-face-poses.json`);
    window.setTimeout(() => setLibMsg(''), 2500);
  };

  const importVisemeProfile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as {
        mouthIntensity?: number;
        library?: Phoneme[];
        moodPresets?: MoodPreset[];
      } | Phoneme[];
      const importedLib = Array.isArray(parsed) ? parsed : parsed.library;
      let nextLibToPersist: Phoneme[] | undefined;
      let nextIntensityToPersist: number | undefined;
      let nextMoodsToPersist: MoodPreset[] | undefined;
      if (Array.isArray(importedLib) && importedLib.length > 0) {
        const merged: Phoneme[] = PHONEME_LIBRARY.map((p) => {
          const hit = importedLib.find((s) => s.id === p.id);
          return {
            ...p,
            shape: hit
              ? {
                  ...NEUTRAL_MOUTH,
                  ...hit.shape,
                  morphOverrides: hit.shape?.morphOverrides ? { ...hit.shape.morphOverrides } : undefined,
                  pinOffsets: cloneFacePinOffsets(hit.shape?.pinOffsets),
                }
              : { ...p.shape },
          };
        });
        importedLib
          .filter((s) => s.custom)
          .forEach((s) =>
            merged.push({
              id: s.id,
              label: s.label,
              sounds: s.sounds,
              shape: {
                ...NEUTRAL_MOUTH,
                ...s.shape,
                morphOverrides: s.shape?.morphOverrides ? { ...s.shape.morphOverrides } : undefined,
                pinOffsets: cloneFacePinOffsets(s.shape?.pinOffsets),
              },
              custom: true,
            })
          );
        dirtyVoiceStateRef.current.lib = false;
        setLibrary(merged);
        saveLibraryAsDefault(merged, actor?.id, actor?.label);
        nextLibToPersist = merged;
      }
      if (!Array.isArray(parsed) && typeof parsed.mouthIntensity === 'number') {
        dirtyVoiceStateRef.current.intensity = false;
        setMouthIntensity(parsed.mouthIntensity);
        saveCharacterMouthIntensity(parsed.mouthIntensity, actor?.id, actor?.label);
        nextIntensityToPersist = parsed.mouthIntensity;
      }
      if (!Array.isArray(parsed) && Array.isArray(parsed.moodPresets) && parsed.moodPresets.length > 0) {
        const nextMoods: MoodPreset[] = MOOD_PRESETS.map((p) => {
          const hit = parsed.moodPresets!.find((s) => s.id === p.id);
          return hit
            ? { ...p, face: normalizeFaceParams(hit.face), head: { ...p.head, ...(hit.head ?? {}) } }
            : { ...p, face: normalizeFaceParams(p.face), head: { ...p.head } };
        });
        parsed.moodPresets
          .filter((s) => s.custom && s.id && s.label)
          .forEach((s) =>
            nextMoods.push({
              id: s.id,
              label: s.label,
              face: normalizeFaceParams(s.face),
              head: { ...(s.head ?? {}) },
              custom: true,
            })
          );
        dirtyVoiceStateRef.current.moods = false;
        setMoodPresets(nextMoods);
        saveMoodPresetsForCharacter(nextMoods, actor?.id, actor?.label);
        nextMoodsToPersist = nextMoods;
      }
      if (nextLibToPersist || nextIntensityToPersist !== undefined || nextMoodsToPersist) {
        persistVoiceDefaultsBundle({
          library: nextLibToPersist,
          mouthIntensity: nextIntensityToPersist,
          moodPresets: nextMoodsToPersist,
        });
      }
      setLibMsg(`Loaded poses from ${file.name}`);
      window.setTimeout(() => setLibMsg(''), 3000);
    } catch {
      setLibMsg('Could not read pose JSON file.');
      window.setTimeout(() => setLibMsg(''), 2800);
    }
  };

  const applyMood = (id: string) => {
    const m = moodPresets.find((p) => p.id === id) ?? MOOD_PRESETS.find((p) => p.id === id);
    if (!m) return;
    setTestJawWave(false);
    setFaceSetupOpen(false);
    previewSourceRef.current = 'phoneme';
    setLeftTab('expressions');
    setMood(id);
    setFace((prev) => {
      const keepAttach = prev.attachMouth !== false;
      const nf = normalizeFaceParams(m.face);
      return keepAttach
        ? { ...nf, attachMouth: true }
        : {
            ...nf,
            attachMouth: false,
            smile: 0,
            mouthCornerY: 0,
            mouthWidth: 0,
            upperLipLift: 0,
            lowerLipDrop: 0,
            mouthClose: 0,
            upperTeethSlide: 0,
            upperTeethDepth: 0,
            upperTeethHeight: 0,
            lowerTeethSlide: 0,
            lowerTeethDepth: 0,
            lowerTeethHeight: 0,
            pinOffsets: stripMouthPinOffsets(nf.pinOffsets),
          };
    });
    setHead({ ...DEFAULT_HEAD, ...m.head });
  };

  const saveCurrentMoodAsDefault = () => {
    dirtyVoiceStateRef.current.moods = false;
    const cleanFace = normalizeFaceParams(face);
    const cleanHead: Partial<HeadParams> = { ...head };
    const nextPresets = moodPresets.map((p) =>
      p.id === mood ? { ...p, face: cleanFace, head: cleanHead } : p
    );
    setMoodPresets(nextPresets);
    saveMoodPresetsForCharacter(nextPresets, actor?.id, actor?.label);
    persistVoiceDefaultsBundle({ moodPresets: nextPresets });
    const targetLabel = activeMoodPreset?.label ?? 'Expression';
    setMoodMsg(
      actor?.label
        ? `Saved "${targetLabel}" as default for ${actor.label}!`
        : `Saved "${targetLabel}" preset!`
    );
    window.setTimeout(() => setMoodMsg(''), 3000);
  };

  const resetActiveMoodPreset = () => {
    const factory = MOOD_PRESETS.find((p) => p.id === mood);
    const resetFace = factory ? normalizeFaceParams(factory.face) : { ...DEFAULT_FACE };
    const resetHead = factory ? { ...DEFAULT_HEAD, ...factory.head } : { ...DEFAULT_HEAD };
    setFace(resetFace);
    setHead(resetHead);
    if (factory) {
      dirtyVoiceStateRef.current.moods = false;
      const nextPresets = moodPresets.map((p) =>
        p.id === mood
          ? { ...p, face: resetFace, head: { ...factory.head } }
          : p
      );
      setMoodPresets(nextPresets);
      saveMoodPresetsForCharacter(nextPresets, actor?.id, actor?.label);
      persistVoiceDefaultsBundle({ moodPresets: nextPresets });
      setMoodMsg(`Reset "${factory.label}" to factory pose.`);
      window.setTimeout(() => setMoodMsg(''), 2500);
    }
  };

  const commitSaveAsNewMood = () => {
    const name = moodNameDraft.trim();
    if (!name) return;
    dirtyVoiceStateRef.current.moods = false;
    const id = makeId('mood');
    const created: MoodPreset = {
      id,
      label: name,
      face: normalizeFaceParams(face),
      head: { ...head },
      custom: true,
    };
    const nextPresets = [...moodPresets, created];
    setMoodPresets(nextPresets);
    saveMoodPresetsForCharacter(nextPresets, actor?.id, actor?.label);
    persistVoiceDefaultsBundle({ moodPresets: nextPresets });
    setMood(id);
    setMoodNameOpen(false);
    setMoodNameDraft('');
    setMoodMsg(`Saved new expression "${name}"${actor?.label ? ` for ${actor.label}` : ''}!`);
    window.setTimeout(() => setMoodMsg(''), 2800);
  };

  const deleteCustomMood = () => {
    if (!activeMoodPreset?.custom) return;
    dirtyVoiceStateRef.current.moods = false;
    const nextPresets = moodPresets.filter((p) => p.id !== mood);
    setMoodPresets(nextPresets);
    saveMoodPresetsForCharacter(nextPresets, actor?.id, actor?.label);
    persistVoiceDefaultsBundle({ moodPresets: nextPresets });
    const fallbackId = nextPresets[0]?.id ?? 'neutral';
    applyMood(fallbackId);
    setMoodMsg(`Removed "${activeMoodPreset.label}".`);
    window.setTimeout(() => setMoodMsg(''), 2400);
  };

  const addKey = () => {
    setTimelineExpanded(true);
    setKeys((ks) =>
      [...ks.filter((k) => Math.abs(k.t - time) > 0.05), { id: makeId('k'), t: time, face: { ...face }, head: { ...head } }].sort(
        (a, b) => a.t - b.t
      )
    );
  };

  const executeReRecord = () => {
    setConfirmReRecord(false);
    setPlaying(false);
    setWords([]);
    setSelWordId(null);
    setSelChipId(null);
    setMultiSel([]);
    void toggleRecord();
  };

  const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  const panel = 'flex shrink-0 flex-col overflow-hidden rounded-2xl bg-[#16302a] text-[#f3ead3] border border-[#2d584b]';
  const btn =
    'inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#16302a] border border-[#2d584b] px-3 py-1.5 text-xs font-bold text-[#f3ead3] hover:ring-2 hover:ring-[#f2b84b] focus-visible:outline-2 focus-visible:outline-[#f2b84b] disabled:opacity-45 disabled:pointer-events-none';
  const actorShortName = actor?.label || 'Character';
  const nfLive = normalizeFaceParams(face);
  const mouthAttachedToExpr = nfLive.attachMouth !== false;
  const activeMoodEdited = useMemo(
    () => isMoodPresetCustomized({ ...activeMoodPreset, face: nfLive, head }),
    [activeMoodPreset, nfLive, head]
  );

  const activePinSculptSection: PinSculptSection | null =
    !faceSetupOpen && rigReport?.proceduralFaceRigActive && pinSculptSection
      ? leftTab === 'visemes' && pinSculptSection === 'visemeMouth'
        ? 'visemeMouth'
        : leftTab === 'expressions' && (pinSculptSection === 'exprMouth' || pinSculptSection === 'exprBrows')
        ? pinSculptSection
        : null
      : null;

  const activePinSculptGroup: FacePinSculptGroup | null =
    activePinSculptSection === 'visemeMouth'
      ? 'mouth'
      : activePinSculptSection === 'exprMouth'
      ? 'mouthAndCheek'
      : activePinSculptSection === 'exprBrows'
      ? 'brow'
      : null;

  const activePinSculptLayer: 'viseme' | 'face' | null =
    activePinSculptSection === 'visemeMouth'
      ? 'viseme'
      : activePinSculptSection === 'exprMouth' || activePinSculptSection === 'exprBrows'
      ? 'face'
      : null;

  const activeSculptPinOffsets: FacePinOffsets | undefined =
    activePinSculptLayer === 'viseme'
      ? selShape.pinOffsets
      : activePinSculptLayer === 'face'
      ? nfLive.pinOffsets
      : undefined;

  const togglePinSculptSection = (sec: PinSculptSection, group: FacePinSculptGroup) => {
    if (!rigReport?.proceduralFaceRigActive) {
      if (asset) {
        setPinSculptSection(null);
        setFaceSetupOpen(true);
        setCameraPreset('head');
        setCameraResetNonce((n) => n + 1);
      }
      return;
    }
    setPinSculptSection((cur) => {
      if (cur === sec) return null;
      setFaceSetupOpen(false);
      setTestJawWave(false);
      previewSourceRef.current = 'phoneme';
      setSelectedSculptPin((prevPin) => {
        if (isLandmarkInSculptGroup(prevPin, group)) return prevPin;
        return group === 'brow' ? 'browMidL' : 'upperLipBackL';
      });
      return sec;
    });
  };

  const handleChangeSculptPinOffsets = (next: FacePinOffsets | undefined) => {
    previewSourceRef.current = 'phoneme';
    const clean = cloneFacePinOffsets(next);
    if (activePinSculptLayer === 'viseme') {
      dirtyVoiceStateRef.current.lib = true;
      setLibrary((lib) =>
        lib.map((p) =>
          p.id === activePhonemeId ? { ...p, shape: { ...p.shape, pinOffsets: clean } } : p
        )
      );
    } else if (activePinSculptLayer === 'face') {
      dirtyVoiceStateRef.current.moods = true;
      setFace((cur) => ({
        ...normalizeFaceParams(cur),
        ...(activePinSculptGroup === 'mouthAndCheek' ? { attachMouth: true } : {}),
        pinOffsets: clean,
      }));
    }
  };

  const resetSculptPinGroup = (group: FacePinSculptGroup, layer: 'viseme' | 'face') => {
    previewSourceRef.current = 'phoneme';
    const src = layer === 'viseme' ? selShape.pinOffsets : nfLive.pinOffsets;
    const kept: FacePinOffsets = {};
    if (src) {
      for (const [k, v] of Object.entries(src) as [FaceExpressionLandmarkId, [number, number, number]][]) {
        if (!v || isLandmarkInSculptGroup(k, group)) continue;
        kept[k] = [v[0], v[1], v[2]];
      }
    }
    const clean = cloneFacePinOffsets(kept);
    if (layer === 'viseme') {
      dirtyVoiceStateRef.current.lib = true;
      setLibrary((lib) =>
        lib.map((p) =>
          p.id === activePhonemeId ? { ...p, shape: { ...p.shape, pinOffsets: clean } } : p
        )
      );
    } else {
      dirtyVoiceStateRef.current.moods = true;
      setFace((cur) => ({
        ...normalizeFaceParams(cur),
        pinOffsets: clean,
      }));
    }
  };

  const renderPinSculptPanel = (sec: PinSculptSection, group: FacePinSculptGroup) => {
    if (activePinSculptSection !== sec) return null;
    const layer: 'viseme' | 'face' = sec === 'visemeMouth' ? 'viseme' : 'face';
    const pins = EXPRESSION_LANDMARK_META.filter((m) => isLandmarkInSculptGroup(m.id, group));
    const offsets = layer === 'viseme' ? selShape.pinOffsets : nfLive.pinOffsets;
    const selOff = offsets?.[selectedSculptPin];
    const fmtMm = (v: number) => `${v >= 0 ? '+' : ''}${(v * 1000).toFixed(1)}mm`;
    return (
      <div className="rounded-xl bg-[#0e1d18] p-2.5 border border-[#4fb59a]/70 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-[11px] font-black text-[#9be4cb]">
            Drag 3D pins in viewport
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPinSymmetryX((v) => !v)}
              aria-pressed={pinSymmetryX}
              title="Mirror left and right pin adjustments across center"
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold border ${
                pinSymmetryX
                  ? 'bg-[#22473e] border-[#4fb59a] text-[#9be4cb]'
                  : 'bg-[#16302a] border-[#2d584b] text-[#f3ead3]/75'
              }`}
            >
              {pinSymmetryX ? <Link2 className="size-3" aria-hidden="true" /> : <Unlink2 className="size-3" aria-hidden="true" />}
              L/R
            </button>
            <button
              type="button"
              onClick={() => resetSculptPinGroup(group, layer)}
              title="Reset pins in this section for this pose"
              className="inline-flex items-center gap-1 rounded-md bg-[#16302a] border border-[#2d584b] px-1.5 py-0.5 text-[10px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              Reset Pins
            </button>
            <button
              type="button"
              onClick={() => setPinSculptSection(null)}
              className="rounded-md bg-[#4fb59a] px-2 py-0.5 text-[10px] font-black text-[#0e1d18]"
            >
              Done
            </button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {pins.map((m) => {
            const off = offsets?.[m.id];
            const edited = Boolean(off && (Math.abs(off[0]) > 1e-4 || Math.abs(off[1]) > 1e-4 || Math.abs(off[2]) > 1e-4));
            const selected = selectedSculptPin === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedSculptPin(m.id)}
                title={m.label}
                className={`relative flex items-center gap-1 rounded-lg px-1.5 py-1 text-[10px] font-bold truncate border ${
                  selected
                    ? 'bg-[#22473e] border-[#f2b84b] text-[#f3ead3]'
                    : 'bg-[#16302a] border-[#2d584b]/80 text-[#f3ead3]/80 hover:border-[#4fb59a]'
                }`}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: m.colorHex }}
                  aria-hidden="true"
                />
                <span className="truncate">{m.shortLabel}</span>
                {edited && (
                  <span
                    className="ml-auto size-1.5 shrink-0 rounded-full bg-[#f2b84b]"
                    title="Pin adjusted for this pose"
                  />
                )}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] text-[#f3ead3]/70">
          <span>
            Selected:{' '}
            <strong className="text-[#f3ead3]">
              {EXPRESSION_LANDMARK_META.find((m) => m.id === selectedSculptPin)?.label ?? selectedSculptPin}
            </strong>
          </span>
          <span className="tabular-nums text-[#f2b84b]">
            {selOff
              ? `${fmtMm(selOff[0])} · ${fmtMm(selOff[1])} · ${fmtMm(selOff[2])}`
              : '0.0 · 0.0 · 0.0'}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col gap-2 bg-[#0e1d18] p-3 text-[#f3ead3] overflow-hidden">
      {/* Clean Contextual Top Bar: Character & Setup (Left) · Voice & Clips (Right) */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 shrink-0 rounded-2xl bg-[#16302a] px-3 py-2 border border-[#2d584b]">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#f3ead3]/65 whitespace-nowrap">Model</span>
            <select
              aria-label="Character"
              value={actor?.id ?? ''}
              onChange={(e) => {
                const nextId = e.target.value;
                setActorId(nextId);
                onSelectActor?.(nextId);
              }}
              className="rounded-xl bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1.5 text-xs font-black text-[#f3ead3] focus:outline-none focus:border-[#f2b84b]"
            >
              {actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>

          {asset && (
            <button
              type="button"
              className={`${btn} ${
                faceSetupOpen
                  ? '!bg-[#4fb59a] !text-[#0e1d18] !border-[#4fb59a]'
                  : voiceRigSettings.proceduralFaceRig?.enabled
                  ? 'border-[#4fb59a]/70 text-[#9be4cb]'
                  : ''
              }`}
              aria-pressed={onOpenFacialRigSetup ? undefined : faceSetupOpen}
              onClick={() => {
                if (onOpenFacialRigSetup) {
                  onOpenFacialRigSetup();
                  return;
                }
                setFaceSetupOpen((cur) => {
                  const next = !cur;
                  if (next) {
                    setPinSculptSection(null);
                    setRigInspectorOpen(false);
                    setCameraPreset('head');
                    setCameraResetNonce((n) => n + 1);
                  } else {
                    setFaceTestPose(DEFAULT_FACE_RIG_TEST_POSE);
                  }
                  return next;
                });
              }}
              title="Open Rig Setup → Facial Rig to place eyes, teeth, tongue & expression pins"
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              {onOpenFacialRigSetup
                ? voiceRigSettings.proceduralFaceRig?.enabled
                  ? 'Edit Facial Rig'
                  : 'Facial Rig Setup'
                : voiceRigSettings.proceduralFaceRig?.enabled
                ? 'Face Pins'
                : 'Set Up Face Pins'}
            </button>
          )}

          <button
            type="button"
            className={`${btn} ${rigInspectorOpen ? '!bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]' : ''}`}
            aria-pressed={rigInspectorOpen}
            onClick={() => setRigInspectorOpen((v) => !v)}
            title="Inspect facial blendshapes, jaw/tongue bones, and rig stats"
          >
            <ScanSearch className="size-3.5" aria-hidden="true" />
            Rig Details
          </button>

          {asset && embeddedClipNames.length > 0 && (
            <button
              type="button"
              disabled={strippingAnims}
              onClick={() => void handleStripEmbeddedAnimations()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl bg-[#3a2415] border border-[#f2b84b]/70 px-2.5 py-1.5 text-xs font-black text-[#ffd79a] hover:bg-[#4e301c] disabled:opacity-50"
              title={`Permanently remove ${embeddedClipNames.length} embedded animation clip(s) from this GLB`}
            >
              <Scissors className="size-3.5" aria-hidden="true" />
              {strippingAnims ? 'Stripping...' : `Strip Clips (${embeddedClipNames.length})`}
            </button>
          )}
        </div>

        {/* Right: Quick Voice & Timeline Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {saveMsg && (
            <span role="status" className="text-xs font-bold text-[#f2b84b] mr-1">
              {saveMsg}
            </span>
          )}
          <button
            type="button"
            className={`${btn} ${recording ? '!bg-[#b3261e] !border-[#ef5350] text-white' : ''}`}
            aria-pressed={recording}
            onClick={() => {
              setTimelineExpanded(true);
              void toggleRecord();
            }}
          >
            {recording ? <Square className="size-3.5" aria-hidden="true" /> : <Mic className="size-3.5" aria-hidden="true" />}
            {recording ? 'Stop Rec' : 'Record'}
          </button>
          <label className={`${btn} cursor-pointer`}>
            <Upload className="size-3.5" aria-hidden="true" />
            <span className="max-w-36 truncate">{audioName || 'Load Audio'}</span>
            <input
              type="file"
              accept="audio/*"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && void loadAudio(e.target.files[0])}
            />
          </label>
          <button
            type="button"
            className={`${btn} ${aiPanelState.isOpen ? '!bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]' : ''}`}
            aria-pressed={aiPanelState.isOpen}
            onClick={() => toggleContextualAiPanel()}
            title="Open Voice & Speech AI in the left panel above the timeline"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            AI Voice
          </button>
          <button
            type="button"
            className={btn}
            disabled={recording || ttsBusy}
            onClick={loadTestAudio}
            title="Generate human test dialogue speech, open the timeline with words & phonemes assigned, and play it"
          >
            {ttsBusy ? (
              <Loader2 className="size-3.5 animate-spin text-[#f2b84b]" aria-hidden="true" />
            ) : (
              <Volume2 className="size-3.5 text-[#f2b84b]" aria-hidden="true" />
            )}
            {ttsBusy ? 'Generating...' : 'Test Audio'}
          </button>
          {audioUrl && (
            <button
              type="button"
              className={`${btn} !bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]`}
              disabled={recording}
              onClick={() => {
                previewSourceRef.current = 'timeline';
                setPlaying((p) => !p);
              }}
            >
              {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
              {playing ? 'Pause' : 'Play'}
            </button>
          )}

          <button
            type="button"
            className={`${btn} ${autoHeadMotion ? 'border-[#4fb59a]/60 text-[#9be4cb]' : 'opacity-65 text-[#f3ead3]/60'}`}
            onClick={() => setAutoHeadMotion((v) => !v)}
            title={autoHeadMotion ? 'Auto Head Gestures: Active (click to mute)' : 'Auto Head Gestures: Muted (head still, lipsync only)'}
          >
            <span className={`size-1.5 rounded-full ${autoHeadMotion ? 'bg-[#4fb59a]' : 'bg-[#6B7285]'}`} />
            <span>{autoHeadMotion ? 'Head Gestures: On' : 'Head Gestures: Muted'}</span>
          </button>

          {/* Dialogue Clips Popover */}
          <div className="relative">
            <button
              type="button"
              className={`${btn} ${clipsPopoverOpen ? 'ring-2 ring-[#f2b84b]' : ''}`}
              aria-expanded={clipsPopoverOpen}
              onClick={() => setClipsPopoverOpen((v) => !v)}
            >
              <FolderOpen className="size-3.5" aria-hidden="true" />
              Clips
              <ChevronDown className="size-3" aria-hidden="true" />
            </button>
            {clipsPopoverOpen && (
              <div className="absolute right-0 top-full z-30 mt-1.5 w-72 rounded-2xl border border-[#2d584b] bg-[#132924] p-3 shadow-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-[#f2b84b]">Saved Voice Clips</span>
                  <button
                    type="button"
                    onClick={() => setClipsPopoverOpen(false)}
                    aria-label="Close clips drawer"
                    className="rounded-lg p-0.5 text-[#f3ead3]/70 hover:text-[#f3ead3]"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  <input
                    aria-label="Dialogue name"
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    placeholder="Name this recording..."
                    className="w-full rounded-xl bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1.5 text-xs font-bold text-[#f3ead3] placeholder:text-[#f3ead3]/45"
                  />
                  <button
                    type="button"
                    disabled={!audioUrl}
                    onClick={() => void saveToLibrary()}
                    className="w-full rounded-xl bg-[#f2b84b] px-3 py-1.5 text-xs font-black text-[#0e1d18] disabled:opacity-40"
                  >
                    Save Clip to Library
                  </button>
                </div>
                <div className="border-t border-[#2d584b] pt-2 space-y-1.5">
                  <select
                    aria-label="Saved dialogue"
                    value={savedId}
                    onChange={(e) => {
                      if (e.target.value) {
                        void loadFromLibrary(e.target.value);
                        setClipsPopoverOpen(false);
                      }
                    }}
                    className="w-full rounded-xl bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1.5 text-xs font-bold text-[#f3ead3]"
                  >
                    <option value="">{savedClips.length ? 'Open saved clip...' : 'No saved clips yet'}</option>
                    {savedClips.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {savedId && (
                    <button
                      type="button"
                      className={`${btn} w-full justify-center`}
                      onClick={() => void removeFromLibrary()}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Delete Selected Clip
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`${btn} ${timelineExpanded ? '!bg-[#22473e] border-[#4fb59a] text-[#9be4cb]' : ''}`}
            aria-expanded={timelineExpanded}
            onClick={() => setTimelineExpanded((v) => !v)}
          >
            {timelineExpanded ? <ChevronDown className="size-3.5" aria-hidden="true" /> : <ChevronUp className="size-3.5" aria-hidden="true" />}
            Timeline
          </button>
        </div>

        {audioUrl && (
          <audio
            ref={audioRef}
            src={audioUrl}
            onLoadedMetadata={(e) => {
              const el = e.currentTarget;
              setDuration(el.duration);
              if (pendingAutoPlayRef.current) {
                pendingAutoPlayRef.current = false;
                el.currentTime = 0;
                setTime(0);
                previewSourceRef.current = 'timeline';
                setPlaying(true);
                void el.play().catch(() => setPlaying(false));
              }
            }}
            onCanPlay={(e) => {
              const el = e.currentTarget;
              if (pendingAutoPlayRef.current) {
                pendingAutoPlayRef.current = false;
                el.currentTime = 0;
                setTime(0);
                previewSourceRef.current = 'timeline';
                setPlaying(true);
                void el.play().catch(() => setPlaying(false));
              }
            }}
            onEnded={() => setPlaying(false)}
          />
        )}
      </div>

      {/* Main 3-Column Stage: Left AI or Poses (Speech Shapes | Expressions) | Center 3D Viewport | Right Contextual Inspector */}
      <div className="flex min-h-0 flex-1 gap-2">
        {aiPanelState.isOpen ? (
          <aside
            className="flex flex-col w-80 shrink-0 rounded-2xl border border-[#2d584b] bg-[#141720] overflow-hidden shadow-2xl"
            aria-label="Voice & Speech AI"
          >
            <VoiceSpeechAiPanel
              script={script}
              onChangeScript={setScript}
              voice={ttsVoice}
              onChangeVoice={setTtsVoice}
              mood={mood}
              moodLabel={moodPresets.find((m) => m.id === mood)?.label}
              actorName={actor?.label}
              wordCount={words.length}
              duration={duration}
              ttsBusy={ttsBusy}
              ttsError={ttsError}
              onClearError={() => setTtsError('')}
              onGenerate={generateVoiceFromScript}
              onClose={() => setContextualAiPanelOpen(false)}
            />
          </aside>
        ) : (
          <aside className={`${panel} w-72`} aria-label="Poses and expressions library">
            {/* Segmented Left Tabs: Speech Shapes vs Expressions */}
            <div className="p-2.5 border-b border-[#2d584b] shrink-0 space-y-2">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0e1d18] p-1 border border-[#2d584b]">
              <button
                type="button"
                onClick={() => {
                  setFaceSetupOpen(false);
                  setLeftTab('visemes');
                  previewSourceRef.current = 'phoneme';
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-black whitespace-nowrap transition-colors ${
                  leftTab === 'visemes'
                    ? 'bg-[#f2b84b] text-[#0e1d18]'
                    : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                }`}
              >
                <Wand2 className="size-3.5" aria-hidden="true" />
                Visemes
              </button>
              <button
                type="button"
                onClick={() => {
                  setFaceSetupOpen(false);
                  setLeftTab('expressions');
                  previewSourceRef.current = 'phoneme';
                }}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-black whitespace-nowrap transition-colors ${
                  leftTab === 'expressions'
                    ? 'bg-[#f2b84b] text-[#0e1d18]'
                    : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                }`}
              >
                <Smile className="size-3.5" aria-hidden="true" />
                Expressions
              </button>
            </div>
            <p className="text-[11px] leading-snug text-[#f3ead3]/75">
              {leftTab === 'visemes'
                ? `Pick a speech mouth shape to preview & tweak on the right${selChip ? ' (or assign to beat)' : ''}.`
                : `Pick any expression (like Mouth Closed or Happy), tweak it on the right, and save it for ${actorShortName}.`}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
            {leftTab === 'visemes' ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {library.map((p) => {
                    const isCustomSculpted = Boolean(p.shape.useDirectMorphs);
                    const factory = PHONEME_LIBRARY.find((f) => f.id === p.id);
                    const hasPinEdits = Boolean(
                      p.shape.pinOffsets && Object.keys(p.shape.pinOffsets).length > 0
                    );
                    const isEdited =
                      p.custom ||
                      isCustomSculpted ||
                      hasPinEdits ||
                      Boolean(
                        factory &&
                          (Math.abs(p.shape.openAh - factory.shape.openAh) > 0.01 ||
                            Math.abs(p.shape.close - factory.shape.close) > 0.01 ||
                            Math.abs((p.shape.upperTeeth ?? 0) - (factory.shape.upperTeeth ?? 0)) > 0.01 ||
                            Math.abs((p.shape.upperTeethDepth ?? 0) - (factory.shape.upperTeethDepth ?? 0)) > 0.01 ||
                            Math.abs((p.shape.upperTeethWidth ?? 0) - (factory.shape.upperTeethWidth ?? 0)) > 0.01 ||
                            Math.abs((p.shape.upperTeethSize ?? 0) - (factory.shape.upperTeethSize ?? 0)) > 0.01 ||
                            Math.abs((p.shape.lowerTeethWidth ?? 0) - (factory.shape.lowerTeethWidth ?? 0)) > 0.01 ||
                            Math.abs((p.shape.lowerTeethSize ?? 0) - (factory.shape.lowerTeethSize ?? 0)) > 0.01 ||
                            Math.abs((p.shape.tongueRootWidth ?? 0) - (factory.shape.tongueRootWidth ?? 0)) > 0.01 ||
                            Math.abs((p.shape.tongueTipWidth ?? 0) - (factory.shape.tongueTipWidth ?? 0)) > 0.01 ||
                            Math.abs((p.shape.tongueSize ?? 0) - (factory.shape.tongueSize ?? 0)) > 0.01)
                      );
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => pickPhoneme(p.id)}
                        onDoubleClick={() => {
                          setTimelineExpanded(true);
                          insertPhonemeAtPlayhead(p.id);
                        }}
                        title={`${p.sounds}${isEdited ? ' · Customized' : ''} (double-click to drop onto timeline)`}
                        aria-pressed={activePhonemeId === p.id}
                        className={`relative flex flex-col items-center rounded-xl p-1.5 text-xs font-bold transition-shadow border ${
                          activePhonemeId === p.id
                            ? 'bg-[#f2b84b] text-[#0e1d18] border-[#f2b84b]'
                            : 'bg-[#0e1d18] border-transparent hover:border-[#f2b84b]/60'
                        } ${selChip?.phoneme === p.id ? 'ring-2 ring-[#4fb59a]' : ''}`}
                      >
                        {isEdited && (
                          <span
                            title="Customized shape"
                            className={`absolute right-1.5 top-1.5 size-1.5 rounded-full ${
                              activePhonemeId === p.id ? 'bg-[#0e1d18]' : 'bg-[#4fb59a]'
                            }`}
                          />
                        )}
                        <MouthIcon shape={p.shape} />
                        <span className="truncate max-w-full">{p.label}</span>
                        <span className="text-[10px] font-normal opacity-75 truncate max-w-full">{p.sounds}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {moodPresets.map((m) => {
                    const isCustomOrEdited = isMoodPresetCustomized(m);
                    const active = mood === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => applyMood(m.id)}
                        className={`relative flex flex-col items-center gap-0.5 rounded-xl p-2 text-xs font-bold transition-shadow border ${
                          active
                            ? 'bg-[#f2b84b] text-[#0e1d18] border-[#f2b84b]'
                            : 'bg-[#0e1d18] border-transparent hover:border-[#f2b84b]/60'
                        }`}
                      >
                        {isCustomOrEdited && (
                          <span
                            title={m.custom ? 'Custom expression' : `Saved default for ${actorShortName}`}
                            className={`absolute right-1.5 top-1.5 size-1.5 rounded-full ${
                              active ? 'bg-[#0e1d18]' : 'bg-[#4fb59a]'
                            }`}
                          />
                        )}
                        <ExpressionIcon face={m.face} />
                        <span className="truncate max-w-full">{m.label}</span>
                        {isCustomOrEdited && (
                          <span className="text-[10px] font-normal opacity-75 truncate max-w-full">
                            {m.custom ? 'Custom' : `Saved · ${actorShortName}`}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMoodNameDraft(`${activeMoodPreset?.label ?? 'Pose'} Custom`);
                    setMoodNameOpen((v) => !v);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0e1d18] border border-dashed border-[#4fb59a]/60 px-3 py-2 text-xs font-bold text-[#9be4cb] hover:border-[#f2b84b] hover:text-[#f2b84b]"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  New Custom Expression
                </button>
              </>
            )}
          </div>

          {/* Left Footer: Contextual Global Action */}
          <div className="p-2.5 border-t border-[#2d584b] bg-[#132924]/70 shrink-0">
            {leftTab === 'visemes' ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setToolboxOpen((o) => !o)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b] whitespace-nowrap"
                >
                  <Sparkles className="size-3" aria-hidden="true" />
                  {toolboxOpen ? 'Hide Popup' : 'Quick Popup'}
                </button>
                <span className="text-[10px] font-semibold text-[#f3ead3]/65 truncate">
                  Active: {activePhoneme?.label}
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={addKey}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1.5 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b] whitespace-nowrap"
                >
                  <BookmarkPlus className="size-3.5 text-[#f2b84b]" aria-hidden="true" />
                  Drop Key at {fmt(time)}
                </button>
              </div>
            )}
          </div>
          </aside>
        )}

        <div className="relative min-w-0 flex-1 overflow-hidden rounded-2xl bg-[#0e1d18] border border-[#2d584b]">
          <RigPreviewStage
            asset={asset}
            actorTarget={actor?.target ?? null}
            project={store.currentProject}
            currentLevel={store.currentLevel}
            customAssets={store.customAssets}
            rigSettings={voiceRigSettings}
            boneNames={runtime?.boneNames ?? asset?.boneNames ?? []}
            previewSlot="idle"
            paused={false}
            showSkeleton={false}
            cameraPreset={cameraPreset}
            cameraResetNonce={cameraResetNonce}
            testOverride={null}
            highlightBoneName={null}
            poseMode={false}
            motionPlaying={false}
            workingBones={{}}
            ghostStartPose={null}
            actorArchetype={actor?.archetype}
            containerClassName="w-full h-full"
            onSelectPoseBone={() => {}}
            onGizmoRotateBone={() => {}}
            onPlayheadTick={() => {}}
            captureLivePoseRef={captureLivePoseRef}
            voiceFrameRef={frameRef}
            suppressEmbeddedClips
            holdBodyStill={holdBodyStill}
            onVoiceRigInspected={(report) => setRigReport(report)}
            onRuntimeReady={(info) => setRuntime({ boneNames: info.boneNames, rigSettings: info.rigSettings })}
            faceSetupMode={Boolean(faceSetupOpen && asset)}
            selectedFaceAnchor={selectedFaceAnchor}
            selectedFaceAnchors={selectedFaceAnchors}
            faceMarqueeMode={faceMarqueeMode}
            faceGizmoMode={faceGizmoMode}
            showFaceGuides={showFaceGuides}
            faceTestPose={faceSetupOpen && asset ? faceTestPose : null}
            onSelectFaceAnchor={handleSelectSingleFaceAnchor}
            onSelectFaceAnchors={handleSelectFaceAnchors}
            onChangeFaceRig={(next) => updateAssetFacialRig({ proceduralFaceRig: next })}
            onFaceRigStatsChange={setFaceRigStats}
            autoFitFaceRigRef={autoFitFaceRigRef}
            snapFaceAnchorsToMeshRef={snapFaceAnchorsToMeshRef}
            pinSculptGroup={activePinSculptGroup}
            pinSculptLayer={activePinSculptLayer}
            selectedSculptPin={activePinSculptGroup ? selectedSculptPin : null}
            sculptPinSymmetry={pinSymmetryX}
            sculptPinOffsets={activeSculptPinOffsets ?? null}
            onSelectSculptPin={setSelectedSculptPin}
            onChangeSculptPinOffsets={handleChangeSculptPinOffsets}
            snapViewAngleRef={snapViewAngleRef}
            onUserOrbit={() => setActiveViewAngle(null)}
          />
          {/* Rig & Blendshape Inspector Drawer */}
          {rigInspectorOpen && (
            <div
              role="dialog"
              aria-label="Voice Rig Inspector"
              className="absolute left-2.5 top-2.5 bottom-2.5 z-20 flex w-80 max-w-[calc(100%-1.25rem)] flex-col gap-2 overflow-hidden rounded-2xl border-2 border-[#f2b84b] bg-[#132924]/95 p-3 text-xs text-[#f3ead3] shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="truncate text-sm font-black text-[#f2b84b]">Rig Inspector: {actor?.label}</h4>
                  <p className="text-[11px] text-[#f3ead3]/75">
                    {!rigReport
                      ? 'Loading character rig...'
                      : rigReport.mode === 'proceduralFaceRig'
                      ? 'Procedural Face Rig (Skinned Upper/Lower Jaw + Eyes & Tongue)'
                      : rigReport.mode === 'characterMaker'
                      ? 'Character Maker Recessed Mouth'
                      : rigReport.mode === 'hybrid'
                      ? 'CC5 / ARKit Blendshapes + Jaw/Tongue Bones'
                      : rigReport.mode === 'blendshapes'
                      ? 'CC5 / ARKit / VRM Blendshapes'
                      : rigReport.mode === 'jawBone'
                      ? 'Jaw Bone Rig (no lip shape keys)'
                      : rigReport.mode === 'meshJaw'
                      ? 'Mesh-Jaw Lip-Sync (auto lower-jaw hinge)'
                      : rigReport.mode === 'fallbackFlat'
                      ? 'Legacy Flat Mouth'
                      : 'No facial morphs or jaw bone detected'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRigInspectorOpen(false)}
                  aria-label="Close rig inspector"
                  className="rounded-lg bg-[#0e1d18] p-1 text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>

              {rigReport && (
                <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-xl bg-[#0e1d18] p-1.5">
                      <div className="text-sm font-black text-[#f2b84b] tabular-nums">{rigReport.totalMorphTargets}</div>
                      <div className="text-[10px] text-[#f3ead3]/70">Shape Keys</div>
                    </div>
                    <div className="rounded-xl bg-[#0e1d18] p-1.5">
                      <div className="text-sm font-black text-[#4fb59a] tabular-nums">
                        {Object.keys(rigReport.matchedMouthChannels).length}
                      </div>
                      <div className="text-[10px] text-[#f3ead3]/70">Mouth Links</div>
                    </div>
                    <div className="rounded-xl bg-[#0e1d18] p-1.5">
                      <div className="text-sm font-black text-[#f3ead3] tabular-nums">{rigReport.allBoneNames.length}</div>
                      <div className="text-[10px] text-[#f3ead3]/70">Bones</div>
                    </div>
                  </div>

                  {asset && embeddedClipNames.length > 0 && (
                    <div className="space-y-1.5 rounded-xl bg-[#3a2415] p-2 border border-[#f2b84b]/60">
                      <div className="text-[11px] font-black text-[#ffd79a]">
                        Embedded GLB Animations ({embeddedClipNames.length})
                      </div>
                      <div className="font-mono text-[10px] text-[#f3ead3]/80 break-words">
                        {embeddedClipNames.join(', ')}
                      </div>
                      <button
                        type="button"
                        disabled={strippingAnims}
                        onClick={() => void handleStripEmbeddedAnimations()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#f2b84b] px-2.5 py-1 text-[11px] font-black text-[#0e1d18] disabled:opacity-50"
                      >
                        <Scissors className="size-3" aria-hidden="true" />
                        {strippingAnims ? 'Stripping Animations...' : 'Strip Embedded Animations Permanently'}
                      </button>
                    </div>
                  )}

                  {rigReport.jawBoneName && rigReport.mode !== 'characterMaker' && (
                    <div className="space-y-1.5 rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                      <div className="text-[11px] font-black text-[#f2b84b]">
                        Jaw Bone Controls
                        {rigReport.isCCBaseHybrid && (
                          <span className="ml-1.5 font-normal text-[#4fb59a]">(Hybrid Auto-ON)</span>
                        )}
                      </div>
                      {rigReport.totalMorphTargets > 0 && (
                        <label className="flex items-center justify-between gap-2 text-[11px] font-semibold cursor-pointer">
                          <span>Drive jaw bone ({rigReport.jawBoneName})</span>
                          <input
                            type="checkbox"
                            checked={
                              forceDriveJawBone !== null
                                ? forceDriveJawBone
                                : rigReport.isCCBaseHybrid || !rigReport.matchedMouthChannels.open?.length
                            }
                            onChange={(e) => setForceDriveJawBone(e.target.checked)}
                            className="accent-[#f2b84b]"
                          />
                        </label>
                      )}
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span>Jaw hinge axis</span>
                        <div className="flex items-center gap-1">
                          {(['auto', 'x', 'y', 'z'] as const).map((ax) => (
                            <button
                              key={ax}
                              type="button"
                              onClick={() => updateAssetFacialRig({ jawHingeAxis: ax })}
                              className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                                jawHingeAxis === ax
                                  ? 'bg-[#f2b84b] text-[#0e1d18]'
                                  : 'bg-[#16302a] text-[#f3ead3]/80 hover:text-[#f3ead3]'
                              }`}
                            >
                              {ax}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center justify-between gap-2 text-[11px] font-semibold cursor-pointer">
                        <span>Flip jaw open direction</span>
                        <input
                          type="checkbox"
                          checked={effectiveJawFlipped}
                          onChange={() => updateAssetFacialRig({ toggleFlipJaw: true })}
                          className="accent-[#f2b84b]"
                        />
                      </label>
                    </div>
                  )}

                  {rigReport.totalMorphTargets === 0 && rigReport.mode !== 'characterMaker' && (
                    rigReport.meshJawActive ? (
                      <div className="rounded-xl bg-[#113127] p-2 text-[11px] text-[#9be4cb] border border-[#4fb59a]/50">
                        <strong>Mesh-Jaw Lip-Sync active</strong> ({rigReport.meshJawVertexCount} lower-jaw verts).
                        {rigReport.jawBoneName && rigReport.jawBoneVertexCount === 0
                          ? ` ${rigReport.jawBoneName} has 0 mesh weights in this GLB, so the lower jaw mesh is driven automatically.`
                          : ' Adjust Jaw Height / Depth / Split on the right to fit the mouth.'}
                      </div>
                    ) : rigReport.jawBoneName || rigReport.eyeBoneNames.length > 0 ? (
                      <div className="rounded-xl bg-[#113127] p-2 text-[11px] text-[#9be4cb] border border-[#4fb59a]/50">
                        <strong>Bone-driven facial rig active</strong> ({[
                          rigReport.jawBoneName ? `Jaw (${rigReport.jawBoneVertexCount} verts)` : null,
                          rigReport.eyeBoneNames.length > 0 ? `${rigReport.eyeBoneNames.length} Eye${rigReport.eyeBoneNames.length === 1 ? '' : 's'}` : null,
                          rigReport.eyelidBoneNames.length > 0 ? 'Eyelids' : null,
                          rigReport.browBoneNames.length > 0 ? 'Brows' : null,
                        ].filter(Boolean).join(', ')}).
                      </div>
                    ) : (
                      <div className="rounded-xl bg-[#3a2415] p-2 text-[11px] text-[#ffd79a] border border-[#f2b84b]/40">
                        No Shape Keys or auto-named facial bones matched yet. Enable <strong>Mesh-Jaw</strong> or assign bones in the Facial Rig panel on the right.
                      </div>
                    )
                  )}

                  <div className="rounded-xl bg-[#0e1d18] p-2 space-y-1">
                    <div className="text-[11px] font-black text-[#f2b84b]">Detected Facial Bones &amp; Weights</div>
                    <div className="text-[11px] space-y-0.5 text-[#f3ead3]/85">
                      <div>
                        Head: <span className="font-mono text-[#4fb59a]">{rigReport.headBoneName ?? '—'}</span>
                        {rigReport.headBoneName ? ` (${rigReport.boneVertexCounts[rigReport.headBoneName] ?? 0} verts)` : ''}
                      </div>
                      <div>
                        Jaw: <span className="font-mono text-[#4fb59a]">{rigReport.jawBoneName ?? '—'}</span>
                        {rigReport.jawBoneName ? (
                          <span className={rigReport.jawBoneVertexCount > 0 ? ' text-[#4fb59a]' : ' text-[#f2b84b]'}>
                            {` (${rigReport.jawBoneVertexCount} verts)`}
                          </span>
                        ) : ''}
                      </div>
                      <div>
                        Eyes:{' '}
                        <span className="font-mono text-[#4fb59a]">
                          {rigReport.eyeBoneNames.length > 0
                            ? rigReport.eyeBoneNames
                                .map((en) => `${en} (${rigReport.eyeBoneVertexCounts[en] ?? 0}v)`)
                                .join(', ')
                            : '—'}
                        </span>
                      </div>
                      <div>Eyelids: <span className="font-mono text-[#4fb59a]">{rigReport.eyelidBoneNames.join(', ') || '—'}</span></div>
                      <div>Brows: <span className="font-mono text-[#4fb59a]">{rigReport.browBoneNames.join(', ') || '—'}</span></div>
                      <div>Tongue: <span className="font-mono text-[#4fb59a]">{rigReport.tongueBoneNames.join(', ') || '—'}</span></div>
                      <div>Teeth: <span className="font-mono text-[#4fb59a]">{rigReport.teethBoneNames.join(', ') || '—'}</span></div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#0e1d18] p-2 space-y-1">
                    <div className="text-[11px] font-black text-[#f2b84b]">Matched Lip-Sync Channels</div>
                    {Object.keys(rigReport.matchedMouthChannels).length === 0 ? (
                      <div className="text-[11px] text-[#f3ead3]/60">None matched (using jaw bone if detected).</div>
                    ) : (
                      <div className="space-y-0.5 text-[11px]">
                        {Object.entries(rigReport.matchedMouthChannels).map(([ch, names]) => (
                          <div key={ch} className="leading-snug">
                            <span className="font-bold text-[#4fb59a]">{ch}:</span>{' '}
                            <span className="font-mono text-[10px] text-[#f3ead3]/85">{names.join(', ')}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {Object.keys(rigReport.matchedFaceChannels).length > 0 && (
                    <div className="rounded-xl bg-[#0e1d18] p-2 space-y-1">
                      <div className="text-[11px] font-black text-[#f2b84b]">Matched Eye &amp; Brow Mood Channels</div>
                      <div className="space-y-0.5 text-[11px]">
                        {Object.entries(rigReport.matchedFaceChannels).map(([ch, names]) => (
                          <div key={ch} className="leading-snug">
                            <span className="font-bold text-[#4fb59a]">{ch}:</span>{' '}
                            <span className="font-mono text-[10px] text-[#f3ead3]/85">{names.join(', ')}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {rigReport.allMorphNames.length > 0 && (
                    <details className="rounded-xl bg-[#0e1d18] p-2">
                      <summary className="cursor-pointer text-[11px] font-black text-[#f2b84b]">
                        All Shape Keys ({rigReport.allMorphNames.length})
                      </summary>
                      <div className="mt-1.5 max-h-32 overflow-y-auto font-mono text-[10px] leading-relaxed text-[#f3ead3]/75 break-words">
                        {rigReport.allMorphNames.join(', ')}
                      </div>
                    </details>
                  )}

                  {rigReport.allBoneNames.length > 0 && (
                    <details className="rounded-xl bg-[#0e1d18] p-2">
                      <summary className="cursor-pointer text-[11px] font-black text-[#f2b84b]">
                        All Bones ({rigReport.allBoneNames.length})
                      </summary>
                      <div className="mt-1.5 max-h-32 overflow-y-auto font-mono text-[10px] leading-relaxed text-[#f3ead3]/75 break-words">
                        {rigReport.allBoneNames.join(', ')}
                      </div>
                    </details>
                  )}

                  {rigReport.materials.length > 0 && (
                    <details className="rounded-xl bg-[#0e1d18] p-2">
                      <summary className="cursor-pointer text-[11px] font-black text-[#f2b84b]">
                        Materials ({rigReport.materials.length})
                      </summary>
                      <div className="mt-1.5 max-h-36 space-y-1 overflow-y-auto font-mono text-[10px] leading-snug text-[#f3ead3]/80">
                        {rigReport.materials.map((m, idx) => (
                          <div key={`${m.meshName}-${m.name}-${idx}`} className="flex items-center justify-between gap-2 border-b border-[#2d584b]/40 pb-0.5 last:border-b-0">
                            <span className="truncate text-[#f3ead3]" title={`${m.meshName} / ${m.name}`}>
                              {m.name || m.meshName}
                            </span>
                            <span className="shrink-0 text-[#4fb59a]">
                              {m.transparent ? 'alpha' : 'solid'} · r{m.roughness.toFixed(2)} · m{m.metalness.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={!rigReport}
                onClick={() => {
                  if (!rigReport) return;
                  const summary = JSON.stringify(
                    {
                      actor: actor?.label,
                      mode: rigReport.mode,
                      isCCBaseHybrid: rigReport.isCCBaseHybrid,
                      headBone: rigReport.headBoneName,
                      jawBone: rigReport.jawBoneName,
                      jawBoneVertexCount: rigReport.jawBoneVertexCount,
                      meshJawActive: rigReport.meshJawActive,
                      meshJawVertexCount: rigReport.meshJawVertexCount,
                      eyeBones: rigReport.eyeBoneNames,
                      eyeBoneVertexCounts: rigReport.eyeBoneVertexCounts,
                      eyelidBones: rigReport.eyelidBoneNames,
                      browBones: rigReport.browBoneNames,
                      tongueBones: rigReport.tongueBoneNames,
                      teethBones: rigReport.teethBoneNames,
                      matchedMouthChannels: rigReport.matchedMouthChannels,
                      matchedFaceChannels: rigReport.matchedFaceChannels,
                      meshesWithMorphs: rigReport.meshesWithMorphs,
                      materials: rigReport.materials,
                      allMorphNames: rigReport.allMorphNames,
                      allBoneNames: rigReport.allBoneNames,
                      boneVertexCounts: rigReport.boneVertexCounts,
                    },
                    null,
                    2
                  );
                  void navigator.clipboard?.writeText(summary).then(() => {
                    setCopiedReport(true);
                    window.setTimeout(() => setCopiedReport(false), 2000);
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#f2b84b] px-3 py-1.5 text-xs font-black text-[#0e1d18] disabled:opacity-45"
              >
                {copiedReport ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
                {copiedReport ? 'Copied Rig Report!' : 'Copy Rig Report'}
              </button>
            </div>
          )}
          {/* Tiny upper-left F / L / R / T view switcher (preserves current zoom magnification) */}
          <div
            role="group"
            aria-label="Camera angle switcher"
            className="absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-0.5 rounded-lg bg-[#0e1d18]/75 backdrop-blur-sm p-0.5 border border-[#2d584b]/80"
          >
            {(
              [
                ['F', 'Front view (keeps current zoom)'],
                ['L', 'Left view (keeps current zoom)'],
                ['R', 'Right view (keeps current zoom)'],
                ['T', 'Top view (keeps current zoom)'],
              ] as const
            ).map(([code, tip]) => (
              <button
                key={code}
                type="button"
                title={tip}
                aria-label={tip}
                aria-pressed={activeViewAngle === code}
                onClick={() => {
                  setActiveViewAngle(code);
                  snapViewAngleRef.current?.(code);
                }}
                className={`size-5 inline-flex items-center justify-center rounded-md text-[10px] font-black tracking-tight transition-colors ${
                  activeViewAngle === code
                    ? 'bg-[#f2b84b] text-[#0e1d18]'
                    : 'text-[#f3ead3]/80 hover:text-[#f3ead3] hover:bg-[#16302a]/90'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          {/* Compact camera & eye quick-action overlay */}
          <div className="absolute right-2.5 top-2.5 flex items-center gap-1 rounded-xl bg-[#0e1d18]/85 p-1 border border-[#2d584b]">
            <button
              type="button"
              onClick={() => {
                setActiveViewAngle(null);
                setCameraPreset('head');
                setCameraResetNonce((n) => n + 1);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold whitespace-nowrap ${
                cameraPreset === 'head' ? 'bg-[#f2b84b] text-[#0e1d18]' : 'text-[#f3ead3] hover:bg-[#16302a]'
              }`}
              title="Frame face and mouth close-up"
            >
              <Camera className="size-3" aria-hidden="true" />
              Face
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveViewAngle(null);
                setCameraPreset('threeQuarter');
                setCameraResetNonce((n) => n + 1);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold whitespace-nowrap ${
                cameraPreset === 'threeQuarter' ? 'bg-[#f2b84b] text-[#0e1d18]' : 'text-[#f3ead3] hover:bg-[#16302a]'
              }`}
              title="Frame full character"
            >
              Full
            </button>
            <button
              type="button"
              onClick={() => setHoldBodyStill((s) => !s)}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold whitespace-nowrap ${
                holdBodyStill ? 'bg-[#4fb59a] text-[#0e1d18]' : 'text-[#f3ead3] hover:bg-[#16302a]'
              }`}
              title={
                holdBodyStill
                  ? 'Body is held still (only mouth, eyes, eyebrows, and head move). Click to enable idle sway.'
                  : 'Body is in calm idle motion. Click to hold body still.'
              }
            >
              {holdBodyStill ? 'Still' : 'Idle'}
            </button>
            <span className="h-4 w-px bg-[#2d584b]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                manualBlinkStartRef.current = performance.now();
              }}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold whitespace-nowrap text-[#f3ead3] hover:bg-[#16302a]"
              title="Trigger a natural eye blink now"
            >
              <Eye className="size-3" aria-hidden="true" />
              Blink
            </button>
            <button
              type="button"
              aria-pressed={autoBlink}
              onClick={() => setAutoBlink((v) => !v)}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold whitespace-nowrap ${
                autoBlink ? 'bg-[#22473e] text-[#9be4cb]' : 'text-[#f3ead3]/70 hover:bg-[#16302a]'
              }`}
              title="Toggle automatic blinking"
            >
              Auto
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveViewAngle(null);
                setCameraResetNonce((n) => n + 1);
              }}
              className="inline-flex items-center justify-center rounded-lg p-1 text-[#f3ead3] hover:bg-[#16302a]"
              title="Recenter camera"
              aria-label="Recenter camera"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
            </button>
          </div>
          {!audioUrl && !faceSetupOpen && (
            <p className="pointer-events-none absolute inset-x-4 bottom-3 text-center text-xs font-bold text-[#f3ead3]/80">
              {leftTab === 'visemes'
                ? `Pick a Viseme on the left to shape ${actorShortName}'s mouth — or load or record audio above.`
                : `Pick an Expression on the left (like Mouth Closed or Happy), tweak sliders on the right, and click Save.`}
            </p>
          )}
        </div>

        <aside
          className={`${panel} w-80`}
          aria-label={
            faceSetupOpen && asset
              ? 'Face Pins Setup'
              : leftTab === 'visemes'
              ? 'Viseme Editor'
              : 'Expression Editor'
          }
        >
          {faceSetupOpen && asset ? (
            <>
              <div className="flex items-center justify-between gap-2 p-3 border-b border-[#2d584b] shrink-0">
                <div className="min-w-0">
                  <div className="text-[10px] font-black uppercase tracking-wider text-[#4fb59a]">Rig Setup</div>
                  <h3 className="text-sm font-black tracking-tight text-[#f3ead3] truncate">Face Pins &amp; Fit</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFaceSetupOpen(false);
                    setFaceTestPose(DEFAULT_FACE_RIG_TEST_POSE);
                  }}
                  className="rounded-lg bg-[#4fb59a] px-3 py-1 text-xs font-black text-[#0e1d18] whitespace-nowrap"
                >
                  Done
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                <FaceSetupPanel
                  variant="voice"
                  settings={voiceRigSettings.proceduralFaceRig}
                  stats={faceRigStats}
                  selectedAnchor={selectedFaceAnchor}
                  selectedAnchors={selectedFaceAnchors}
                  faceMarqueeMode={faceMarqueeMode}
                  gizmoMode={faceGizmoMode}
                  showGuides={showFaceGuides}
                  testPose={faceTestPose}
                  onSelectAnchor={handleSelectSingleFaceAnchor}
                  onSelectAnchors={handleSelectFaceAnchors}
                  onToggleFaceMarqueeMode={() => {
                    setShowFaceGuides(true);
                    setFaceMarqueeMode((v) => !v);
                  }}
                  onSnapSelectedToMesh={(ids) => {
                    const snapped = snapFaceAnchorsToMeshRef.current?.(ids);
                    if (snapped) updateAssetFacialRig({ proceduralFaceRig: snapped });
                  }}
                  onChangeGizmoMode={setFaceGizmoMode}
                  onToggleGuides={() => setShowFaceGuides((v) => !v)}
                  onChangeSettings={(next) => updateAssetFacialRig({ proceduralFaceRig: next })}
                  onAutoFit={() => {
                    const est = autoFitFaceRigRef.current?.();
                    if (est) {
                      updateAssetFacialRig({
                        proceduralFaceRig: {
                          ...est,
                          enabled: true,
                        },
                      });
                    }
                  }}
                  onFrameHead={() => {
                    setCameraPreset('head');
                    setCameraResetNonce((n) => n + 1);
                  }}
                  onChangeTestPose={setFaceTestPose}
                />
              </div>
            </>
          ) : leftTab === 'visemes' ? (
            <>
              {/* Sticky Viseme Header & Save Controls */}
              <div className="p-3 border-b border-[#2d584b] shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#f2b84b]">
                      Editing Viseme
                    </div>
                    <h3 className="text-sm font-black tracking-tight truncate">
                      {activePhoneme?.label}
                      {selShape.useDirectMorphs && (
                        <span className="ml-2 text-[10px] font-bold text-[#4fb59a]">· Sculpted</span>
                      )}
                    </h3>
                  </div>
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setRigToolsMenuOpen((v) => !v)}
                      aria-expanded={rigToolsMenuOpen}
                      aria-label="More viseme and rig actions"
                      className="rounded-lg bg-[#0e1d18] border border-[#2d584b] p-1.5 text-[#f3ead3] hover:border-[#f2b84b]"
                    >
                      <MoreHorizontal className="size-4" aria-hidden="true" />
                    </button>
                    {rigToolsMenuOpen && (
                      <div className="absolute right-0 top-full z-30 mt-1 w-52 rounded-xl border border-[#2d584b] bg-[#132924] p-2 shadow-2xl space-y-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            previewSourceRef.current = 'phoneme';
                            setTestJawWave((v) => !v);
                          }}
                          className={`w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-bold ${
                            testJawWave ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]'
                          }`}
                        >
                          {testJawWave ? 'Stop Jaw Wave Test' : 'Run Jaw Wave Test'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTestEyeSweep((v) => !v)}
                          className={`w-full rounded-lg px-2.5 py-1.5 text-left text-xs font-bold ${
                            testEyeSweep ? 'bg-[#4fb59a] text-[#0e1d18]' : 'bg-[#0e1d18] text-[#f3ead3] hover:ring-1 hover:ring-[#4fb59a]'
                          }`}
                        >
                          {testEyeSweep ? 'Stop Eye Look Test' : 'Run Eye Look Test'}
                        </button>
                        {isExternalActor && (
                          <div className="border-t border-[#2d584b] pt-1.5 space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                exportVisemeProfile();
                                setRigToolsMenuOpen(false);
                              }}
                              className="flex w-full items-center gap-1.5 rounded-lg bg-[#0e1d18] px-2.5 py-1.5 text-xs font-bold text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]"
                            >
                              <Download className="size-3.5" aria-hidden="true" />
                              Export Face Poses JSON
                            </button>
                            <button
                              type="button"
                              onClick={() => visemeImportRef.current?.click()}
                              className="flex w-full items-center gap-1.5 rounded-lg bg-[#0e1d18] px-2.5 py-1.5 text-xs font-bold text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]"
                            >
                              <Upload className="size-3.5" aria-hidden="true" />
                              Import Face Poses JSON
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                <input
                  ref={visemeImportRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void importVisemeProfile(f);
                    setRigToolsMenuOpen(false);
                    e.target.value = '';
                  }}
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    className={`${btn} flex-1 justify-center !bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]`}
                    onClick={saveDefault}
                    title={`Save all mouth shapes as default for ${actorShortName}`}
                  >
                    {isExternalActor ? `Save for ${actorShortName}` : 'Save as Default'}
                  </button>
                  <button type="button" className={btn} onClick={resetPhoneme} title="Reset this viseme shape">
                    Reset
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    className={btn}
                    onClick={copyActiveVisemePose}
                    title={`Copy "${activePhoneme?.label ?? 'current'}" mouth pose to paste onto another viseme`}
                  >
                    <Copy className="size-3.5 text-[#f2b84b]" aria-hidden="true" />
                    Copy
                  </button>
                  <button
                    type="button"
                    className={`${btn} ${
                      copiedVisemePose ? '!border-[#4fb59a] !text-[#9be4cb]' : ''
                    }`}
                    disabled={!copiedVisemePose}
                    onClick={pasteToActiveVisemePose}
                    title={
                      copiedVisemePose
                        ? `Paste "${copiedVisemePose.label}" into "${activePhoneme?.label ?? activePhonemeId}"`
                        : 'Copy a viseme or expression mouth pose first'
                    }
                  >
                    <ClipboardPaste className="size-3.5 text-[#4fb59a]" aria-hidden="true" />
                    Paste
                  </button>
                  <button
                    type="button"
                    className={btn}
                    onClick={() => {
                      setCustomNameDraft(`${activePhoneme?.label ?? 'Shape'} Copy`);
                      setCustomNameOpen((v) => !v);
                    }}
                    title="Duplicate into a new custom viseme shape"
                  >
                    + New
                  </button>
                  {activePhoneme?.custom && (
                    <button type="button" className={btn} onClick={deleteCustom}>
                      Remove
                    </button>
                  )}
                </div>

                {customNameOpen && (
                  <div className="flex flex-col gap-1.5 rounded-xl bg-[#0e1d18] p-2 border border-[#f2b84b]/60">
                    <label className="text-[11px] font-bold text-[#f2b84b]">Name custom mouth shape</label>
                    <input
                      value={customNameDraft}
                      onChange={(e) => setCustomNameDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && commitSaveAsCustom()}
                      placeholder="My shape"
                      autoFocus
                      className="rounded-lg bg-[#16302a] px-2 py-1 text-xs font-bold text-[#f3ead3] border border-[#2d584b]"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={commitSaveAsCustom}
                        className="flex-1 rounded-lg bg-[#f2b84b] px-2 py-1 text-xs font-black text-[#0e1d18]"
                      >
                        Create
                      </button>
                      <button
                        type="button"
                        onClick={() => setCustomNameOpen(false)}
                        className="rounded-lg bg-[#16302a] px-2 py-1 text-xs font-bold text-[#f3ead3]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {libMsg && (
                  <p role="status" className="text-xs font-bold text-[#4fb59a]">
                    {libMsg}
                  </p>
                )}
              </div>

              {/* Scrollable Viseme Sliders */}
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {hasExternalMorphs && (
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0e1d18] p-1 border border-[#2d584b]">
                    <button
                      type="button"
                      onClick={() => setSculptTab('simple')}
                      className={`rounded-lg px-2 py-1 text-[11px] font-black transition-colors ${
                        sculptTab === 'simple'
                          ? 'bg-[#f2b84b] text-[#0e1d18]'
                          : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                      }`}
                    >
                      Easy Sliders
                    </button>
                    <button
                      type="button"
                      onClick={() => setSculptTab('character')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-black transition-colors ${
                        sculptTab === 'character'
                          ? 'bg-[#f2b84b] text-[#0e1d18]'
                          : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                      }`}
                    >
                      <SlidersHorizontal className="size-3" aria-hidden="true" />
                      GLB Morphs
                    </button>
                  </div>
                )}

                {hasExternalMorphs && sculptTab === 'character' ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {!selShape.useDirectMorphs ? (
                        <button
                          type="button"
                          onClick={startSculptFromAuto}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#4fb59a] px-2 py-1 text-[11px] font-black text-[#0e1d18]"
                          title="Copy the current auto-mapped mouth into editable direct morph sliders"
                        >
                          <Wand2 className="size-3" aria-hidden="true" />
                          Copy current pose
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={switchVisemeBackToAuto}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
                        >
                          Use auto
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={zeroDirectSculpt}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
                      >
                        <RotateCcw className="size-3" aria-hidden="true" />
                        Zero all
                      </button>
                      <button
                        type="button"
                        onClick={() => setLinkSymmetry((v) => !v)}
                        aria-pressed={linkSymmetry}
                        className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold border ${
                          linkSymmetry
                            ? 'bg-[#22473e] border-[#4fb59a] text-[#4fb59a]'
                            : 'bg-[#0e1d18] border-[#2d584b] text-[#f3ead3]/75'
                        }`}
                      >
                        {linkSymmetry ? <Link2 className="size-3" aria-hidden="true" /> : <Unlink2 className="size-3" aria-hidden="true" />}
                        L/R
                      </button>
                    </div>

                    <div className="rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                      <label className="block">
                        <div className="flex justify-between text-xs font-black text-[#f2b84b]">
                          <span>Mouth size</span>
                          <span className="tabular-nums">{Math.round((1 + (selShape.mouthSize ?? 0)) * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={-0.65}
                          max={0.55}
                          step={0.01}
                          value={selShape.mouthSize ?? 0}
                          onChange={(e) => setMouthSizeSlider(Number(e.target.value))}
                          className="w-full accent-[#f2b84b]"
                        />
                      </label>
                    </div>

                    {rigReport?.jawBoneName && (
                      <div className="rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                        <label className="block">
                          <div className="flex justify-between text-xs font-black text-[#f2b84b]">
                            <span>Jaw bone ({rigReport.jawBoneName})</span>
                            <span className="tabular-nums">{(selShape.jawBoneAmount ?? 0).toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1.25}
                            step={0.01}
                            value={selShape.jawBoneAmount ?? 0}
                            onChange={(e) => setDirectJawAmount(Number(e.target.value))}
                            className="w-full accent-[#f2b84b]"
                          />
                        </label>
                      </div>
                    )}

                    {rigReport && rigReport.teethBoneNames.length > 0 && (
                      <div className="flex flex-col gap-1.5 rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                        <div className="flex items-center justify-between text-xs font-black text-[#f2b84b]">
                          <span>Teeth bones</span>
                          <button
                            type="button"
                            onClick={() => {
                              setTeethBoneSlider('upperTeeth', 0);
                              setTeethBoneSlider('upperTeethThickness', 0);
                              setTeethBoneSlider('upperTeethWidth', 0);
                              setTeethBoneSlider('upperTeethSize', 0);
                              setTeethBoneSlider('upperTeethDepth', 0);
                              setTeethBoneSlider('lowerTeeth', 0);
                              setTeethBoneSlider('lowerTeethThickness', 0);
                              setTeethBoneSlider('lowerTeethWidth', 0);
                              setTeethBoneSlider('lowerTeethSize', 0);
                              setTeethBoneSlider('lowerTeethDepth', 0);
                            }}
                            className="text-[10px] font-bold text-[#f3ead3]/70 hover:text-[#f2b84b]"
                          >
                            Reset teeth
                          </button>
                        </div>
                        <Slider
                          label="Top Teeth Up / Down"
                          min={-1}
                          max={1}
                          lo="Up"
                          hi="Down"
                          value={selShape.upperTeeth ?? 0}
                          onChange={(v) => setTeethBoneSlider('upperTeeth', v)}
                        />
                        <Slider
                          label="Upper teeth width"
                          min={-1}
                          max={1}
                          lo="Narrow"
                          hi="Wide"
                          value={selShape.upperTeethWidth ?? 0}
                          onChange={(v) => setTeethBoneSlider('upperTeethWidth', v)}
                        />
                        <Slider
                          label="Upper teeth overall size"
                          min={-1}
                          max={1}
                          lo="Small"
                          hi="Large"
                          value={selShape.upperTeethSize ?? 0}
                          onChange={(v) => setTeethBoneSlider('upperTeethSize', v)}
                        />
                        <Slider
                          label="Bottom Teeth Down / Up"
                          min={-1}
                          max={1}
                          lo="Down"
                          hi="Up"
                          value={selShape.lowerTeeth ?? 0}
                          onChange={(v) => setTeethBoneSlider('lowerTeeth', v)}
                        />
                        <Slider
                          label="Lower teeth width"
                          min={-1}
                          max={1}
                          lo="Narrow"
                          hi="Wide"
                          value={selShape.lowerTeethWidth ?? 0}
                          onChange={(v) => setTeethBoneSlider('lowerTeethWidth', v)}
                        />
                        <Slider
                          label="Lower teeth overall size"
                          min={-1}
                          max={1}
                          lo="Small"
                          hi="Large"
                          value={selShape.lowerTeethSize ?? 0}
                          onChange={(v) => setTeethBoneSlider('lowerTeethSize', v)}
                        />
                      </div>
                    )}

                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-[#f3ead3]/50" aria-hidden="true" />
                      <input
                        value={morphSearch}
                        onChange={(e) => setMorphSearch(e.target.value)}
                        placeholder="Filter shape keys..."
                        aria-label="Filter character shape keys"
                        className="w-full rounded-lg bg-[#0e1d18] border border-[#2d584b] pl-7 pr-6 py-1 text-xs font-semibold text-[#f3ead3] placeholder:text-[#f3ead3]/45"
                      />
                      {morphSearch && (
                        <button
                          type="button"
                          onClick={() => setMorphSearch('')}
                          aria-label="Clear filter"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#f3ead3]/60 hover:text-[#f3ead3]"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {(() => {
                      const overrides = selShape.morphOverrides ?? {};
                      const activeCount = directMorphSliders.filter((item) =>
                        item.keys.some((k) => (overrides[k] ?? 0) > 0.005)
                      ).length;
                      const tabs: { id: MorphFilterTab; label: string }[] = [
                        { id: 'mouth', label: 'All Mouth' },
                        { id: 'lips', label: 'Lips' },
                        { id: 'jaw', label: 'Jaw' },
                        { id: 'viseme', label: 'Visemes' },
                        { id: 'tongueTeeth', label: 'Tongue/Teeth' },
                        { id: 'active', label: `Active (${activeCount})` },
                        { id: 'all', label: 'All Keys' },
                      ];
                      const q = morphSearch.trim().toLowerCase();
                      const visible = directMorphSliders.filter((item) => {
                        const val = Math.max(...item.keys.map((k) => overrides[k] ?? 0));
                        if (q) {
                          const hitLabel = item.label.toLowerCase().includes(q);
                          const hitRaw = item.keys.some((k) => k.toLowerCase().includes(q));
                          if (!hitLabel && !hitRaw) return false;
                        }
                        if (morphFilter === 'all') return true;
                        if (morphFilter === 'active') return val > 0.005;
                        if (morphFilter === 'mouth') return item.category !== 'other';
                        return item.category === morphFilter;
                      });

                      return (
                        <>
                          <div className="flex flex-wrap gap-1">
                            {tabs.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => setMorphFilter(t.id)}
                                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                  morphFilter === t.id
                                    ? 'bg-[#f2b84b] text-[#0e1d18]'
                                    : 'bg-[#0e1d18] text-[#f3ead3]/80 hover:text-[#f3ead3]'
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>
                          <div className="flex max-h-80 flex-col gap-1.5 overflow-y-auto rounded-xl bg-[#0e1d18] p-2 border border-[#2d584b]">
                            {visible.length === 0 ? (
                              <p className="py-3 text-center text-[11px] text-[#f3ead3]/60">
                                {morphFilter === 'active'
                                  ? 'No active morphs yet — switch to All Mouth or click Copy current pose.'
                                  : 'No matching shape keys.'}
                              </p>
                            ) : (
                              visible.map((item) => {
                                const val = Math.max(...item.keys.map((k) => overrides[k] ?? 0));
                                return (
                                  <label key={item.id} className="block" title={item.keys.join(' + ')}>
                                    <div className="flex items-center justify-between gap-1 text-[11px] font-bold text-[#f3ead3]">
                                      <span className="truncate">
                                        {item.label}
                                        {item.isPaired && (
                                          <span className="ml-1 text-[9px] font-normal text-[#4fb59a]">L+R</span>
                                        )}
                                      </span>
                                      <span className={`shrink-0 tabular-nums ${val > 0.005 ? 'text-[#f2b84b]' : 'text-[#f3ead3]/45'}`}>
                                        {val.toFixed(2)}
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      min={0}
                                      max={1.25}
                                      step={0.01}
                                      value={val}
                                      onChange={(e) => setDirectMorphKeys(item.keys, Number(e.target.value))}
                                      className="w-full accent-[#f2b84b]"
                                    />
                                  </label>
                                );
                              })
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                ) : (
                  <>
                    {/* Kid-friendly Part Filter Tabs for Viseme Sliders */}
                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#0e1d18] p-1 border border-[#2d584b]">
                      {(
                        [
                          ['all', 'All'],
                          ['lips', 'Lips'],
                          ['teeth', 'Teeth'],
                          ['tongue', 'Tongue'],
                        ] as const
                      ).map(([tabId, label]) => (
                        <button
                          key={tabId}
                          type="button"
                          onClick={() => setVisemePartTab(tabId)}
                          className={`rounded-lg py-1 text-[11px] font-black transition-colors ${
                            visemePartTab === tabId
                              ? 'bg-[#f2b84b] text-[#0e1d18]'
                              : 'text-[#f3ead3]/75 hover:text-[#f3ead3]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="rounded-xl bg-[#0e1d18] p-2.5 border border-[#2d584b]">
                      <label className="block">
                        <div className="flex justify-between text-[11px] font-bold text-[#f3ead3]">
                          <span>Mouth Open Strength</span>
                          <span className="tabular-nums text-[#f2b84b]">{Math.round(mouthIntensity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.15}
                          max={1.4}
                          step={0.05}
                          value={mouthIntensity}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            dirtyVoiceStateRef.current.intensity = false;
                            setMouthIntensity(next);
                            saveCharacterMouthIntensity(next, actor?.id, actor?.label);
                            persistVoiceDefaultsBundle({ mouthIntensity: next });
                          }}
                          className="w-full accent-[#f2b84b]"
                        />
                      </label>
                    </div>

                    {(
                      [
                        ['lips', 'Lips and jaw'],
                        ['teeth', 'Teeth'],
                        ['tongue', 'Tongue'],
                      ] as const
                    )
                      .filter(([id]) => visemePartTab === 'all' || visemePartTab === id)
                      .map(([partId, groupName]) => (
                        <div key={groupName} className="flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-black uppercase tracking-wider text-[#f2b84b]">{groupName}</h4>
                            {partId === 'lips' && asset && (
                              <button
                                type="button"
                                onClick={() => togglePinSculptSection('visemeMouth', 'mouth')}
                                aria-pressed={activePinSculptSection === 'visemeMouth'}
                                title={
                                  rigReport?.proceduralFaceRigActive
                                    ? 'Reveal 3D mouth pins in the viewport to fine-tune lip shape & side overlap'
                                    : 'Set up Face Pins first to sculpt mouth pins directly in 3D'
                                }
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-black border ${
                                  activePinSculptSection === 'visemeMouth'
                                    ? 'bg-[#4fb59a] border-[#4fb59a] text-[#0e1d18]'
                                    : rigReport?.proceduralFaceRigActive
                                    ? 'bg-[#22473e] border-[#4fb59a]/60 text-[#9be4cb] hover:border-[#f2b84b]'
                                    : 'bg-[#0e1d18] border-[#2d584b] text-[#f3ead3]/70 hover:border-[#f2b84b]'
                                }`}
                              >
                                <Sparkles className="size-3" aria-hidden="true" />
                                {activePinSculptSection === 'visemeMouth' ? 'Hide Pins' : 'Edit Pins'}
                              </button>
                            )}
                          </div>
                          {partId === 'lips' && renderPinSculptPanel('visemeMouth', 'mouth')}
                          {MOUTH_SHAPE_KEYS.filter((k) => k.group === groupName).map((k) => (
                            <Slider
                              key={k.key}
                              label={k.label}
                              hint={k.hint}
                              min={k.min}
                              max={k.max}
                              lo={k.lo}
                              hi={k.hi}
                              value={(selShape[k.key] as number | undefined) ?? 0}
                              onChange={(v) => setLibShape(k.key, v)}
                            />
                          ))}
                          {partId === 'teeth' &&
                            rigReport?.proceduralFaceRigActive &&
                            onOpenFacialRigSetup && (
                              <div className="mt-1 flex items-center justify-between gap-2 rounded-xl bg-[#0e1d18] px-2.5 py-2 border border-[#2d584b] text-[11px]">
                                <span className="text-[#f3ead3]/75">
                                  Tooth style, buck teeth &amp; gaps live in Facial Rig.
                                </span>
                                <button
                                  type="button"
                                  onClick={onOpenFacialRigSetup}
                                  className="shrink-0 font-black text-[#4fb59a] hover:underline whitespace-nowrap"
                                >
                                  Facial Rig Setup →
                                </button>
                              </div>
                            )}
                        </div>
                      ))}
                  </>
                )}

                {/* Collapsible Rig & Bone Alignment (only shown for non-procedural external GLBs so UI stays uncluttered) */}
                {showExternalFacialRigPanel && !rigReport?.proceduralFaceRigActive && (
                  <details className="rounded-xl bg-[#0e1d18] p-2.5 border border-[#2d584b]">
                    <summary className="cursor-pointer flex items-center justify-between text-xs font-black text-[#f2b84b]">
                      <span>Advanced Bone &amp; Mesh-Jaw Rig</span>
                      <span className="text-[10px] font-bold text-[#4fb59a]">
                        {rigReport?.meshJawActive
                          ? `Mesh-Jaw (${rigReport.meshJawVertexCount}v)`
                          : rigReport?.jawBoneName
                          ? rigReport.jawBoneName
                          : 'Configure'}
                      </span>
                    </summary>
                    <div className="mt-2.5 space-y-2 border-t border-[#2d584b] pt-2">
                      {!hasExternalMorphs && (
                        <div className="flex flex-col gap-1.5 rounded-lg bg-[#16302a]/70 p-2 border border-[#2d584b]/70">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                            <span className="text-[#f3ead3]/90">Mesh-Jaw Mode</span>
                            <div className="flex items-center gap-1">
                              {(['auto', 'on', 'off'] as const).map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() => updateAssetFacialRig({ meshJawRig: { mode: m } })}
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-black uppercase ${
                                    effectiveMeshJaw.mode === m
                                      ? 'bg-[#f2b84b] text-[#0e1d18]'
                                      : 'bg-[#0e1d18] text-[#f3ead3]/80 hover:text-[#f3ead3]'
                                  }`}
                                >
                                  {m}
                                </button>
                              ))}
                            </div>
                          </div>
                          {(rigReport?.meshJawActive || effectiveMeshJaw.mode === 'on') && (
                            <>
                              <label className="block">
                                <div className="flex justify-between text-[10px] font-bold text-[#f3ead3]/85">
                                  <span>Mouth Split Height</span>
                                  <span className="tabular-nums text-[#f2b84b]">{Math.round(effectiveMeshJaw.splitY * 100)}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={0.12}
                                  max={0.82}
                                  step={0.02}
                                  value={effectiveMeshJaw.splitY}
                                  onChange={(e) => updateAssetFacialRig({ meshJawRig: { splitY: Number(e.target.value) } })}
                                  className="w-full accent-[#f2b84b]"
                                />
                              </label>
                              <label className="block">
                                <div className="flex justify-between text-[10px] font-bold text-[#f3ead3]/85">
                                  <span>Jaw Hinge Depth</span>
                                  <span className="tabular-nums text-[#f2b84b]">{Math.round(effectiveMeshJaw.pivotZ * 100)}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={0.05}
                                  max={0.88}
                                  step={0.02}
                                  value={effectiveMeshJaw.pivotZ}
                                  onChange={(e) => updateAssetFacialRig({ meshJawRig: { pivotZ: Number(e.target.value) } })}
                                  className="w-full accent-[#f2b84b]"
                                />
                              </label>
                              <label className="block">
                                <div className="flex justify-between text-[10px] font-bold text-[#f3ead3]/85">
                                  <span>Jaw Hinge Height</span>
                                  <span className="tabular-nums text-[#f2b84b]">{Math.round(effectiveMeshJaw.pivotY * 100)}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={0.08}
                                  max={0.8}
                                  step={0.02}
                                  value={effectiveMeshJaw.pivotY}
                                  onChange={(e) => updateAssetFacialRig({ meshJawRig: { pivotY: Number(e.target.value) } })}
                                  className="w-full accent-[#f2b84b]"
                                />
                              </label>
                            </>
                          )}
                        </div>
                      )}
                      {(
                        [
                          ['jaw', 'Jaw / Mouth'],
                          ['leftEye', 'Left Eye'],
                          ['rightEye', 'Right Eye'],
                        ] as const
                      ).map(([role, label]) => (
                        <label key={role} className="flex items-center justify-between gap-2 text-[11px] font-bold">
                          <span className="shrink-0 text-[#f3ead3]/85 w-20">{label}</span>
                          <select
                            value={voiceRigSettings.boneMap[role] ?? ''}
                            onChange={(e) => updateAssetFacialRig({ boneRole: { role, boneName: e.target.value } })}
                            className="min-w-0 flex-1 rounded-lg bg-[#16302a] border border-[#2d584b] px-2 py-1 text-[11px] font-semibold text-[#f3ead3]"
                          >
                            <option value="">Auto / None</option>
                            {availableBoneNames.map((bn) => (
                              <option key={bn} value={bn}>
                                {bn}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                        <span className="text-[#f3ead3]/85">Jaw hinge axis</span>
                        <div className="flex items-center gap-1">
                          {(['auto', 'x', 'y', 'z'] as const).map((ax) => (
                            <button
                              key={ax}
                              type="button"
                              onClick={() => updateAssetFacialRig({ jawHingeAxis: ax })}
                              className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                                jawHingeAxis === ax
                                  ? 'bg-[#f2b84b] text-[#0e1d18]'
                                  : 'bg-[#16302a] text-[#f3ead3]/80 hover:text-[#f3ead3]'
                              }`}
                            >
                              {ax}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center justify-between gap-2 text-[11px] font-bold cursor-pointer">
                        <span className="text-[#f3ead3]/85">Flip jaw direction</span>
                        <input
                          type="checkbox"
                          checked={effectiveJawFlipped}
                          onChange={() => updateAssetFacialRig({ toggleFlipJaw: true })}
                          className="accent-[#f2b84b]"
                        />
                      </label>
                    </div>
                  </details>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Sticky Expression Editor Header & Save-as-Default Controls */}
              <div className="p-3 border-b border-[#2d584b] shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#f2b84b]">
                      Editing Expression
                    </div>
                    <h3 className="text-sm font-black tracking-tight truncate">
                      {activeMoodPreset?.label}
                      {activeMoodEdited && (
                        <span className="ml-2 text-[10px] font-bold text-[#4fb59a]">
                          · {activeMoodPreset?.custom ? 'Custom' : `Saved`}
                        </span>
                      )}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={addKey}
                    className={btn}
                    title={`Key "${activeMoodPreset?.label}" at ${fmt(time)} on the timeline`}
                  >
                    <BookmarkPlus className="size-3.5 text-[#f2b84b]" aria-hidden="true" />
                    Key
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={saveCurrentMoodAsDefault}
                    className={`${btn} flex-1 justify-center !bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]`}
                    title={`Save your mouth, teeth, eyelid & head tweaks as the default "${activeMoodPreset?.label}" for ${actorShortName}`}
                  >
                    Save &ldquo;{activeMoodPreset?.label}&rdquo;
                  </button>
                  <button
                    type="button"
                    className={btn}
                    onClick={resetActiveMoodPreset}
                    title="Restore factory default for this expression"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    className={btn}
                    onClick={copyExpressionMouthToViseme}
                    title="Copy this expression's mouth shape so you can Paste it onto any Viseme"
                  >
                    <Copy className="size-3.5 text-[#4fb59a]" aria-hidden="true" />
                    Copy Mouth
                  </button>
                  <button
                    type="button"
                    className={btn}
                    onClick={() => {
                      setMoodNameDraft(`${activeMoodPreset?.label ?? 'Pose'} Custom`);
                      setMoodNameOpen((v) => !v);
                    }}
                    title="Create a brand-new saved expression preset"
                  >
                    + New
                  </button>
                  {activeMoodPreset?.custom && (
                    <button type="button" className={btn} onClick={deleteCustomMood} title="Delete this custom expression">
                      Delete
                    </button>
                  )}
                </div>

                {moodNameOpen && (
                  <div className="flex flex-col gap-1.5 rounded-xl bg-[#0e1d18] p-2 border border-[#f2b84b]/60">
                    <label className="text-[11px] font-bold text-[#f2b84b]">Name this expression</label>
                    <input
                      value={moodNameDraft}
                      onChange={(e) => setMoodNameDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && commitSaveAsNewMood()}
                      placeholder="e.g. Grumpy Nigel"
                      autoFocus
                      className="rounded-lg bg-[#16302a] px-2 py-1 text-xs font-bold text-[#f3ead3] border border-[#2d584b]"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={commitSaveAsNewMood}
                        className="flex-1 rounded-lg bg-[#f2b84b] px-2 py-1 text-xs font-black text-[#0e1d18]"
                      >
                        Create
                      </button>
                      <button
                        type="button"
                        onClick={() => setMoodNameOpen(false)}
                        className="rounded-lg bg-[#16302a] px-2 py-1 text-xs font-bold text-[#f3ead3]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
                {moodMsg && (
                  <p role="status" className="text-xs font-bold text-[#4fb59a]">
                    {moodMsg}
                  </p>
                )}

                <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0e1d18] p-1 border border-[#2d584b]">
                  <button
                    type="button"
                    onClick={() => setExprEditorMode('easy')}
                    className={`rounded-lg px-2 py-1 text-[11px] font-black transition-colors ${
                      exprEditorMode === 'easy'
                        ? 'bg-[#f2b84b] text-[#0e1d18]'
                        : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                    }`}
                  >
                    Easy Sliders
                  </button>
                  <button
                    type="button"
                    onClick={() => setExprEditorMode('faceChart')}
                    className={`rounded-lg px-2 py-1 text-[11px] font-black transition-colors ${
                      exprEditorMode === 'faceChart'
                        ? 'bg-[#f2b84b] text-[#0e1d18]'
                        : 'text-[#f3ead3]/80 hover:text-[#f3ead3]'
                    }`}
                  >
                    2D Face Chart
                  </button>
                </div>
              </div>

              {/* Scrollable Expression Controls */}
              <div className="flex-1 overflow-y-auto p-3 space-y-3">
                {exprEditorMode === 'faceChart' ? (
                  <>
                    <FaceExpressionChart
                      face={face}
                      activePresetId={mood}
                      presets={moodPresets}
                      autoBlink={autoBlink}
                      playheadLabel={fmt(time)}
                      hidePresetSelector
                      hideKeyButton
                      onSelectPreset={applyMood}
                      onChangeFace={(next) => {
                        dirtyVoiceStateRef.current.moods = true;
                        setFace(next);
                      }}
                      onToggleAutoBlink={setAutoBlink}
                      onTriggerBlink={() => {
                        manualBlinkStartRef.current = performance.now();
                      }}
                      onKeyExpression={addKey}
                    />
                    <div className="space-y-2 border-t border-[#2d584b] pt-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-[#f2b84b]">Head Movement</h4>
                      {HEAD_SLIDERS.map((s) => (
                        <Slider
                          key={s.key}
                          label={s.label}
                          min={s.min}
                          max={s.max}
                          lo={s.lo}
                          hi={s.hi}
                          value={head[s.key]}
                          onChange={(v) => {
                            dirtyVoiceStateRef.current.moods = true;
                            setHead((h) => ({ ...h, [s.key]: v }));
                          }}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Contextual Group Filter Tabs */}
                    <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#0e1d18] p-1 border border-[#2d584b]">
                      {(
                        [
                          ['all', 'All'],
                          ['mouth', 'Mouth'],
                          ['eyes', 'Eyes'],
                          ['head', 'Head'],
                        ] as const
                      ).map(([gid, label]) => (
                        <button
                          key={gid}
                          type="button"
                          onClick={() => setExprGroupTab(gid)}
                          className={`rounded-lg py-1 text-[11px] font-black transition-colors ${
                            exprGroupTab === gid
                              ? 'bg-[#f2b84b] text-[#0e1d18]'
                              : 'text-[#f3ead3]/75 hover:text-[#f3ead3]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {(exprGroupTab === 'all' || exprGroupTab === 'mouth') && (
                      <div className="flex flex-col gap-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#f2b84b]">
                            Mouth &amp; Teeth
                          </h4>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                dirtyVoiceStateRef.current.moods = true;
                                setFace((cur) => ({
                                  ...normalizeFaceParams(cur),
                                  attachMouth: true,
                                  mouthClose: 1,
                                  upperLipLift: 0,
                                  lowerLipDrop: 0,
                                  upperTeethSlide: Math.min(cur.upperTeethSlide ?? 0, -0.35),
                                }));
                              }}
                              className="rounded-lg bg-[#22473e] border border-[#4fb59a]/60 px-2 py-0.5 text-[10px] font-black text-[#9be4cb] hover:border-[#f2b84b]"
                              title="Close mouth & slide upper teeth up behind lips"
                            >
                              Seal Mouth
                            </button>
                            <label
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-[#f3ead3]/80 cursor-pointer"
                              title="When checked, mouth corners, lip seal and teeth follow this expression"
                            >
                              <input
                                type="checkbox"
                                checked={mouthAttachedToExpr}
                                onChange={(e) => {
                                  const on = e.target.checked;
                                  dirtyVoiceStateRef.current.moods = true;
                                  setFace((cur) => ({ ...normalizeFaceParams(cur), attachMouth: on }));
                                }}
                                className="accent-[#f2b84b]"
                              />
                              Pose mouth
                            </label>
                            {asset && (
                              <button
                                type="button"
                                onClick={() => togglePinSculptSection('exprMouth', 'mouthAndCheek')}
                                aria-pressed={activePinSculptSection === 'exprMouth'}
                                title={
                                  rigReport?.proceduralFaceRigActive
                                    ? 'Reveal 3D mouth, nostril & cheek pins in the viewport for this expression'
                                    : 'Set up Face Pins first to sculpt pins directly in 3D'
                                }
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-black border ${
                                  activePinSculptSection === 'exprMouth'
                                    ? 'bg-[#4fb59a] border-[#4fb59a] text-[#0e1d18]'
                                    : rigReport?.proceduralFaceRigActive
                                    ? 'bg-[#22473e] border-[#4fb59a]/60 text-[#9be4cb] hover:border-[#f2b84b]'
                                    : 'bg-[#0e1d18] border-[#2d584b] text-[#f3ead3]/70 hover:border-[#f2b84b]'
                                }`}
                              >
                                <Sparkles className="size-3" aria-hidden="true" />
                                {activePinSculptSection === 'exprMouth' ? 'Hide Pins' : 'Edit Pins'}
                              </button>
                            )}
                          </div>
                        </div>
                        {renderPinSculptPanel('exprMouth', 'mouthAndCheek')}

                        {FACE_SLIDERS.filter((s) => s.group === 'Mouth' || s.group === 'Cheeks & Nose').map((s) => (
                          <Slider
                            key={s.key}
                            label={s.label}
                            min={s.min}
                            max={s.max}
                            lo={s.lo}
                            hi={s.hi}
                            value={(nfLive[s.key] as number | undefined) ?? 0}
                            onChange={(v) => {
                              dirtyVoiceStateRef.current.moods = true;
                              setFace((cur) => ({
                                ...normalizeFaceParams(cur),
                                attachMouth: true,
                                [s.key]: v,
                              }));
                            }}
                          />
                        ))}
                      </div>
                    )}

                    {(exprGroupTab === 'all' || exprGroupTab === 'eyes') && (
                      <div className="flex flex-col gap-2.5 border-t border-[#2d584b]/60 pt-2.5 first:border-t-0 first:pt-0">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#f2b84b]">
                            Eyes &amp; Brows
                          </h4>
                          <div className="flex items-center gap-1">
                            {(
                              [
                                ['Normal', 1.0, 1.0],
                                ['Wide', 1.35, 1.15],
                                ['Sleepy', 0.55, 0.85],
                                ['Shut', 0, 0.15],
                              ] as const
                            ).map(([lbl, up, lo]) => (
                              <button
                                key={lbl}
                                type="button"
                                onClick={() => {
                                  dirtyVoiceStateRef.current.moods = true;
                                  setFace((cur) => ({
                                    ...normalizeFaceParams(cur),
                                    eyeOpen: (up + lo) * 0.5,
                                    upperLidOpen: up,
                                    lowerLidOpen: lo,
                                  }));
                                }}
                                className="rounded bg-[#0e1d18] border border-[#2d584b] px-1.5 py-0.5 text-[10px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
                              >
                                {lbl}
                              </button>
                            ))}
                            {asset && (
                              <button
                                type="button"
                                onClick={() => togglePinSculptSection('exprBrows', 'brow')}
                                aria-pressed={activePinSculptSection === 'exprBrows'}
                                title={
                                  rigReport?.proceduralFaceRigActive
                                    ? 'Reveal 3D eyebrow pins in the viewport for this expression'
                                    : 'Set up Face Pins first to sculpt brow pins directly in 3D'
                                }
                                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-black border ${
                                  activePinSculptSection === 'exprBrows'
                                    ? 'bg-[#4fb59a] border-[#4fb59a] text-[#0e1d18]'
                                    : rigReport?.proceduralFaceRigActive
                                    ? 'bg-[#22473e] border-[#4fb59a]/60 text-[#9be4cb] hover:border-[#f2b84b]'
                                    : 'bg-[#0e1d18] border-[#2d584b] text-[#f3ead3]/70 hover:border-[#f2b84b]'
                                }`}
                              >
                                <Sparkles className="size-3" aria-hidden="true" />
                                {activePinSculptSection === 'exprBrows' ? 'Hide Pins' : 'Edit Pins'}
                              </button>
                            )}
                          </div>
                        </div>
                        {renderPinSculptPanel('exprBrows', 'brow')}
                        {FACE_SLIDERS.filter((s) => s.group === 'Eyes' || s.group === 'Brows').map((s) => (
                          <Slider
                            key={s.key}
                            label={s.label}
                            min={s.min}
                            max={s.max}
                            lo={s.lo}
                            hi={s.hi}
                            value={(nfLive[s.key] as number | undefined) ?? 0}
                            onChange={(v) => {
                              dirtyVoiceStateRef.current.moods = true;
                              setFace((cur) => {
                                const next = { ...normalizeFaceParams(cur), [s.key]: v };
                                if (s.key === 'upperLidOpen' || s.key === 'lowerLidOpen') {
                                  next.eyeOpen = (next.upperLidOpen + next.lowerLidOpen) * 0.5;
                                }
                                return next;
                              });
                            }}
                          />
                        ))}
                      </div>
                    )}

                    {(exprGroupTab === 'all' || exprGroupTab === 'head') && (
                      <div className="flex flex-col gap-2.5 border-t border-[#2d584b]/60 pt-2.5 first:border-t-0 first:pt-0">
                        <h4 className="text-xs font-black uppercase tracking-wider text-[#f2b84b]">
                          Head Movement
                        </h4>
                        {HEAD_SLIDERS.map((s) => (
                          <Slider
                            key={s.key}
                            label={s.label}
                            min={s.min}
                            max={s.max}
                            lo={s.lo}
                            hi={s.hi}
                            value={head[s.key]}
                            onChange={(v) => {
                              dirtyVoiceStateRef.current.moods = true;
                              setHead((h) => ({ ...h, [s.key]: v }));
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Collapsible Bottom Voice & Lip-Sync Timeline */}
      {!timelineExpanded ? (
        <section
          className="relative shrink-0 rounded-2xl bg-[#16302a] px-3 py-2 border border-[#2d584b]"
          aria-label="Dialogue timeline"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#f3ead3] min-w-0">
              <Mic className="size-3.5 shrink-0 text-[#f2b84b]" aria-hidden="true" />
              <span className="font-black text-[#f2b84b] whitespace-nowrap">Voice &amp; Lip-Sync Timeline</span>
              <span className="truncate text-[#f3ead3]/70">
                {audioUrl
                  ? `${audioName || 'Audio'} · ${fmt(duration)} · ${words.length} word${words.length === 1 ? '' : 's'} · ${keys.length} key${keys.length === 1 ? '' : 's'}`
                  : 'Record or load audio above to animate speech and expression keys.'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={recording || ttsBusy}
                onClick={loadTestAudio}
                className={btn}
                title="Generate human test dialogue speech, open the timeline with words & phonemes assigned, and play it"
              >
                {ttsBusy ? (
                  <Loader2 className="size-3.5 animate-spin text-[#f2b84b]" aria-hidden="true" />
                ) : (
                  <Volume2 className="size-3.5 text-[#f2b84b]" aria-hidden="true" />
                )}
                {ttsBusy ? 'Generating...' : 'Test Audio'}
              </button>
              <button type="button" onClick={() => setTimelineExpanded(true)} className={btn}>
                <ChevronUp className="size-3.5" aria-hidden="true" />
                Expand Timeline
              </button>
            </div>
          </div>
        </section>
      ) : (
      <section className="relative shrink-0 rounded-2xl bg-[#16302a] p-2.5 border border-[#2d584b]" aria-label="Dialogue timeline">
        {/* Floating Popup Phoneme Toolbox */}
        {toolboxOpen && (
          <div
            role="dialog"
            aria-label="Phoneme toolbox"
            className="absolute bottom-full left-3 z-30 mb-2 w-[26rem] max-w-[calc(100vw-2rem)] rounded-2xl border-2 border-[#f2b84b] bg-[#132924] p-3 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-black text-[#f2b84b]">
                  Phoneme Toolbox
                  {selWord && selChip ? ` — "${selWord.text}"` : ''}
                </h4>
                <p className="text-[11px] text-[#f3ead3]/75">
                  {selChip
                    ? 'Click a mouth shape to assign to the selected beat, or double-click to insert at playhead.'
                    : 'Click to preview or double-click any shape to insert at the playhead.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setToolboxOpen(false)}
                aria-label="Close phoneme toolbox"
                className="rounded-lg bg-[#0e1d18] p-1 text-[#f3ead3] hover:ring-1 hover:ring-[#f2b84b]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid max-h-56 grid-cols-4 gap-1.5 overflow-y-auto pr-0.5">
              {library.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickPhoneme(p.id)}
                  onDoubleClick={() => insertPhonemeAtPlayhead(p.id)}
                  title={`${p.sounds} (double-click to insert at playhead)`}
                  className={`flex flex-col items-center rounded-xl p-1 text-[11px] font-bold ${
                    selChip?.phoneme === p.id
                      ? 'bg-[#f2b84b] text-[#0e1d18]'
                      : activePhonemeId === p.id
                      ? 'bg-[#22473e] ring-2 ring-[#4fb59a]'
                      : 'bg-[#0e1d18] hover:ring-2 hover:ring-[#f2b84b]'
                  }`}
                >
                  <MouthIcon shape={p.shape} />
                  <span className="truncate max-w-full">{p.label}</span>
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#2d584b] pt-2">
              {selWord && selChip ? (
                <label className="flex items-center gap-2 text-xs font-bold">
                  Beat length
                  <input
                    type="range"
                    min={0.3}
                    max={4}
                    step={0.1}
                    value={selChip.weight ?? 1}
                    onChange={(e) =>
                      updateWord(selWord.id, {
                        chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, weight: Number(e.target.value) } : c)),
                      })
                    }
                    className="w-24 accent-[#f2b84b]"
                  />
                  <span className="tabular-nums text-[#f2b84b]">{(selChip.weight ?? 1).toFixed(1)}x</span>
                </label>
              ) : (
                <span className="text-[11px] text-[#f3ead3]/65">Select a beat on the timeline to adjust length</span>
              )}
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg bg-[#f2b84b] px-2.5 py-1 text-xs font-black text-[#0e1d18]"
                onClick={() => insertPhonemeAtPlayhead(activePhonemeId)}
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Drop at playhead
              </button>
            </div>
          </div>
        )}

        {/* Row 1: Transport & Selection Toolbar */}
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={`${btn} ${recording ? '!bg-[#b3261e] !border-[#ef5350] text-white' : ''}`}
            aria-pressed={recording}
            onClick={() => void toggleRecord()}
          >
            {recording ? <Square className="size-3.5" aria-hidden="true" /> : <Mic className="size-3.5" aria-hidden="true" />}
            {recording ? 'Stop' : 'Record'}
          </button>
          {audioUrl && !recording && !confirmReRecord && (
            <button
              type="button"
              className={btn}
              onClick={() => {
                if (words.length > 0) setConfirmReRecord(true);
                else executeReRecord();
              }}
            >
              <Mic className="size-3.5" aria-hidden="true" />
              Re-record
            </button>
          )}
          {confirmReRecord && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#0e1d18] px-2.5 py-1 text-xs border border-[#f2b84b]">
              <span className="font-bold text-[#f2b84b]">Clear words &amp; re-record?</span>
              <button
                type="button"
                onClick={executeReRecord}
                className="rounded-lg bg-[#b3261e] px-2 py-0.5 font-black text-white"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmReRecord(false)}
                className="rounded-lg bg-[#16302a] px-2 py-0.5 font-bold text-[#f3ead3]"
              >
                Cancel
              </button>
            </div>
          )}
          <button
            type="button"
            className={btn}
            disabled={!audioUrl || recording}
            onClick={() => {
              previewSourceRef.current = 'timeline';
              setPlaying((p) => !p);
            }}
          >
            {playing ? <Pause className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            className={btn}
            disabled={recording || ttsBusy}
            onClick={loadTestAudio}
            title="Generate human test dialogue speech with words & phonemes assigned and play it"
          >
            {ttsBusy ? (
              <Loader2 className="size-3.5 animate-spin text-[#f2b84b]" aria-hidden="true" />
            ) : (
              <Volume2 className="size-3.5 text-[#f2b84b]" aria-hidden="true" />
            )}
            {ttsBusy ? 'Generating...' : 'Test Audio'}
          </button>
          <span className="tabular-nums text-xs font-bold text-[#f2b84b]">
            {fmt(time)} / {fmt(duration)}
          </span>
          {(recError || ttsError) && (
            <span role="alert" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#ffb4a2]">
              <span>{recError || ttsError}</span>
              {ttsError && (
                <button
                  type="button"
                  onClick={() => setContextualAiPanelOpen(true)}
                  className="underline text-[#f2b84b] hover:text-white whitespace-nowrap"
                >
                  Open Voice AI
                </button>
              )}
            </span>
          )}
          <span className="mx-1 h-5 w-px bg-[#f3ead3]/20" aria-hidden="true" />
          <button
            type="button"
            className={`${btn} ${marqueeMode ? '!bg-[#f2b84b] !text-[#0e1d18]' : ''}`}
            aria-pressed={marqueeMode}
            onClick={() => setMarqueeMode((m) => !m)}
          >
            <BoxSelect className="size-3.5" aria-hidden="true" />
            Select
          </button>
          <button type="button" className={btn} disabled={!selectedIds.length} onClick={copySelected}>
            <Copy className="size-3.5" aria-hidden="true" />
            Copy
          </button>
          <button type="button" className={btn} disabled={!clip.length} onClick={pasteClip}>
            <ClipboardPaste className="size-3.5" aria-hidden="true" />
            Paste
          </button>
          <button type="button" className={btn} disabled={!selectedIds.length && !cutRange} onClick={deleteSelected}>
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </button>
          <button
            type="button"
            className={`${btn} ${toolboxOpen ? '!bg-[#f2b84b] !text-[#0e1d18]' : ''}`}
            aria-pressed={toolboxOpen}
            onClick={() => setToolboxOpen((o) => !o)}
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            Phoneme Toolbox
          </button>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              className={`${btn} ${followPlayhead ? '!bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]' : ''}`}
              onClick={toggleFollowPlayhead}
              aria-pressed={followPlayhead}
              title={followPlayhead ? 'Follow Playhead: ON (Timeline automatically scrolls with playhead)' : 'Follow Playhead: OFF (Click to follow playhead)'}
            >
              <LocateFixed className="size-3.5" aria-hidden="true" />
              <span>Follow</span>
            </button>
            <span className="mx-0.5 h-4 w-px bg-[#f3ead3]/20" aria-hidden="true" />
            <button
              type="button"
              className={btn}
              aria-label="Zoom out"
              title="Zoom out (or scroll mouse wheel down over timeline)"
              onClick={() => zoomAtCenter(0.8)}
            >
              <ZoomOut className="size-3.5" aria-hidden="true" />
            </button>
            <span
              className="tabular-nums text-[11px] font-bold text-[#f3ead3]/70 px-1 min-w-10 text-center"
              title="Current timeline zoom level (scroll mouse wheel over timeline to zoom in/out at cursor)"
            >
              {Math.round((zoom / 120) * 100)}%
            </span>
            <button
              type="button"
              className={btn}
              aria-label="Zoom in"
              title="Zoom in (or scroll mouse wheel up over timeline)"
              onClick={() => zoomAtCenter(1.25)}
            >
              <ZoomIn className="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => setTimelineExpanded(false)}
              title="Collapse timeline to give more room to the 3D stage"
            >
              <ChevronDown className="size-3.5" aria-hidden="true" />
              Hide
            </button>
          </div>
        </div>

        {/* Row 2: Script Auto-Timing & Selected Word/Chip Editor */}
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Mic className="size-4 text-[#f2b84b]" aria-hidden="true" />
          <input
            value={script}
            onChange={(e) => {
              setScript(e.target.value);
              if (ttsError) setTtsError('');
            }}
            placeholder="Type any words here and click Generate Voice for human speech + lip-sync"
            aria-label="Dialogue script"
            className="min-w-60 flex-1 rounded-xl bg-[#0e1d18] border border-[#2d584b] px-3 py-1.5 text-xs font-semibold text-[#f3ead3] placeholder:text-[#f3ead3]/45"
          />
          <select
            aria-label="Voice speaker"
            value={ttsVoice}
            disabled={ttsBusy}
            onChange={(e) => setTtsVoice(e.target.value as TtsVoiceName)}
            title="Choose which human voice speaks your typed dialogue"
            className="rounded-xl bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1.5 text-xs font-bold text-[#f3ead3] focus:outline-none focus:border-[#f2b84b]"
          >
            {TTS_VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`${btn} !bg-[#f2b84b] !text-[#0e1d18] !border-[#f2b84b]`}
            disabled={!script.trim() || recording || ttsBusy}
            onClick={() => void generateVoiceFromScript()}
            title="Synthesize real human speech from your typed script, assign phoneme visemes, and play it"
          >
            {ttsBusy ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-3.5" aria-hidden="true" />
            )}
            {ttsBusy ? 'Generating...' : 'Generate Voice'}
          </button>
          <button type="button" className={btn} disabled={!script.trim() && !env} onClick={autoTime}>
            <Wand2 className="size-3.5" aria-hidden="true" />
            Break into words
          </button>
          {selWord && (
            <>
              <input
                value={selWord.text}
                aria-label="Selected word"
                onChange={(e) => updateWord(selWord.id, { text: e.target.value })}
                className="w-28 rounded-xl bg-[#0e1d18] border border-[#2d584b] px-2.5 py-1.5 text-xs font-bold text-[#f3ead3]"
              />
              <button
                type="button"
                className={btn}
                onClick={() => updateWord(selWord.id, { chips: chipsForWord(selWord.text) })}
              >
                Re-guess shapes
              </button>
              {selWord.chips.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === selChip?.id}
                  onClick={() => {
                    previewSourceRef.current = 'phoneme';
                    setSelChipId(c.id);
                    setActivePhonemeId(c.phoneme);
                  }}
                  onDoubleClick={() => {
                    previewSourceRef.current = 'phoneme';
                    setSelChipId(c.id);
                    setActivePhonemeId(c.phoneme);
                    setToolboxOpen(true);
                  }}
                  title="Click to select beat, double-click for Phoneme Toolbox"
                  className={`rounded-lg px-2 py-1 text-xs font-bold ${
                    c.id === selChip?.id ? 'bg-[#f2b84b] text-[#0e1d18]' : 'bg-[#0e1d18] hover:ring-1 hover:ring-[#f2b84b]'
                  }`}
                >
                  {i + 1}: {getPhoneme(c.phoneme, library).label}
                  {c.custom ? '*' : ''}
                </button>
              ))}
              {selChip && (
                <label className="flex items-center gap-1 text-xs font-bold">
                  Beat length
                  <input
                    type="range"
                    min={0.3}
                    max={4}
                    step={0.1}
                    value={selChip.weight ?? 1}
                    onChange={(e) =>
                      updateWord(selWord.id, {
                        chips: selWord.chips.map((c) => (c.id === selChip.id ? { ...c, weight: Number(e.target.value) } : c)),
                      })
                    }
                    className="w-20 accent-[#f2b84b]"
                  />
                </label>
              )}
              <button
                type="button"
                className={btn}
                aria-label="Add a mouth shape to this word"
                onClick={() => updateWord(selWord.id, { chips: [...selWord.chips, { id: makeId('c'), phoneme: 'rest' }] })}
              >
                <Plus className="size-3.5" aria-hidden="true" />
              </button>
              {selWord.chips.length > 1 && selChip && (
                <button
                  type="button"
                  className={btn}
                  aria-label="Remove this mouth shape"
                  onClick={() => updateWord(selWord.id, { chips: selWord.chips.filter((c) => c.id !== selChip.id) })}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className={btn}
                onClick={() => {
                  setWords((ws) => ws.filter((w) => w.id !== selWord.id));
                  setSelWordId(null);
                }}
              >
                Delete word
              </button>
            </>
          )}
        </div>

        {/* Waveform, Draggable Word Blocks, Phoneme Chips, and Mood/Head Keyframe Track */}
        <div
          ref={timelineScrollRef}
          className="overflow-x-auto rounded-xl bg-[#0e1d18]"
          title="Scroll mouse wheel over timeline to zoom in/out at cursor, Shift+scroll to pan"
        >
          <div
            className={`relative select-none touch-none ${marqueeMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
            style={{ width: totalW, height: WAVE_H + WORD_H + 22 }}
            onPointerDown={(e) => {
              if (marqueeMode) {
                startMarquee(e);
                return;
              }
              setMultiSel([]);
              setCutRange(null);
              setMarquee(null);
              e.currentTarget.setPointerCapture(e.pointerId);
              scrubbingRef.current = true;
              const r = e.currentTarget.getBoundingClientRect();
              scrubTo((e.clientX - r.left) / zoom);
            }}
            onPointerMove={(e) => {
              if (!scrubbingRef.current) return;
              const r = e.currentTarget.getBoundingClientRect();
              scrubTo((e.clientX - r.left) / zoom);
            }}
            onPointerUp={() => {
              scrubbingRef.current = false;
            }}
            onPointerCancel={() => {
              scrubbingRef.current = false;
            }}
          >
            {marquee && (
              <div
                className="pointer-events-none absolute inset-y-0 z-10 border border-[#f2b84b] bg-[#f2b84b]/20"
                style={{ left: Math.min(marquee.x0, marquee.x1), width: Math.abs(marquee.x1 - marquee.x0) }}
              />
            )}
            <canvas ref={waveRef} className="absolute left-0 top-0" style={{ width: totalW, height: WAVE_H }} />
            {words.map((w) => (
              <div
                key={w.id}
                role="button"
                tabIndex={0}
                aria-label={`Word ${w.text}`}
                onPointerDown={(e) => {
                  if (marqueeMode) return;
                  e.stopPropagation();
                  setSelWordId(w.id);
                  setSelChipId(null);
                  const keepGroup = !e.shiftKey && multiSel.length > 1 && multiSel.includes(w.id);
                  setMultiSel((m) =>
                    e.shiftKey ? (m.includes(w.id) ? m.filter((x) => x !== w.id) : [...m, w.id]) : keepGroup ? m : [w.id]
                  );
                  previewSourceRef.current = 'timeline';
                  seek(w.start);
                  if (!e.shiftKey) dragWords(e, keepGroup ? multiSel : [w.id]);
                }}
                onKeyDown={(e) => e.key === 'Enter' && setSelWordId(w.id)}
                className={`absolute overflow-hidden rounded-lg border text-xs font-black ${
                  w.id === selWordId || multiSel.includes(w.id)
                    ? 'border-[#f2b84b] bg-[#f2b84b] text-[#0e1d18]'
                    : 'border-[#4fb59a] bg-[#16302a]'
                }`}
                style={{ left: w.start * zoom, width: Math.max(8, (w.end - w.start) * zoom), top: WAVE_H + 2, height: WORD_H }}
              >
                <span
                  className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize bg-black/30"
                  onPointerDown={(e) => dragEdge(e, w, 'start')}
                />
                <span className="absolute inset-x-2 top-0.5 truncate text-center">{w.text}</span>
                <span className="absolute inset-x-2 bottom-1 flex h-7 gap-px">
                  {w.chips.map((c) => (
                    <span
                      key={c.id}
                      role="button"
                      tabIndex={-1}
                      aria-label={`Mouth shape ${getPhoneme(c.phoneme, library).label}`}
                      title="Click to select, double-click or right-click to open Phoneme Toolbox"
                      onPointerDown={(e) => {
                        if (marqueeMode) return;
                        e.stopPropagation();
                        previewSourceRef.current = 'phoneme';
                        setSelWordId(w.id);
                        setSelChipId(c.id);
                        setMultiSel([w.id]);
                        setActivePhonemeId(c.phoneme);
                        seek(w.start);
                        dragWords(e, [w.id]);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setSelWordId(w.id);
                        setSelChipId(c.id);
                        setActivePhonemeId(c.phoneme);
                        setToolboxOpen(true);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelWordId(w.id);
                        setSelChipId(c.id);
                        setActivePhonemeId(c.phoneme);
                        setToolboxOpen(true);
                      }}
                      className={`flex min-w-0 items-center justify-center overflow-hidden rounded text-[10px] font-black ${
                        w.id === selWordId && c.id === selChip?.id ? 'bg-[#0e1d18] text-[#f2b84b]' : 'bg-black/25'
                      }`}
                      style={{ flex: `${c.weight ?? 1} 1 0` }}
                    >
                      {getPhoneme(c.phoneme, library).label.split(' ')[0]}
                    </span>
                  ))}
                </span>
                <span
                  className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-black/30"
                  onPointerDown={(e) => dragEdge(e, w, 'end')}
                />
              </div>
            ))}
            {keys.map((k) => (
              <button
                key={k.id}
                type="button"
                aria-label={`Mood key at ${fmt(k.t)}, press to remove`}
                title="Mood and head key. Click to remove."
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => setKeys((ks) => ks.filter((x) => x.id !== k.id))}
                className="absolute size-3.5 rotate-45 bg-[#e8704a]"
                style={{ left: k.t * zoom - 7, top: WAVE_H + WORD_H + 6 }}
              />
            ))}
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#f2b84b]" style={{ left: time * zoom }} />
          </div>
        </div>
      </section>
      )}
    </div>
  );
};
