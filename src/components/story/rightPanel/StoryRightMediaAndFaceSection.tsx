import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FlipHorizontal2, Plus, RotateCcw, Save, Scissors, Sparkles, Trash2 } from 'lucide-react';
import type { MakerStore } from '../../../store/useMakerStore';
import {
  getPhoneme,
  NEUTRAL_MOUTH,
  type MouthShape,
} from '../../../three/animation/voiceDirector';
import type {
  StoryAnimLayerMask,
  StoryMotionChainStep,
  StorySceneItem,
  StorySceneState,
  StoryWalkGaitSettings,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { StoryAssetSquareViewer } from '../StoryAssetSquareViewer';
import {
  buildCharacterPhonemeLibrary,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryMotionPresetDef,
} from '../storyHelpers';
import { LAYER_MASK_OPTIONS } from '../storyLayerCurveHelpers';
import { DEFAULT_STORY_WALK_GAIT, isLocomotionSlot } from '../storyWalkGait';
import { StoryFacePinControllers } from './StoryFacePinControllers';
import { SliderNumericPair } from './StoryRightShared';
import { StoryWalkGaitControls } from './StoryWalkGaitControls';

interface StoryRightMotionPresetSectionProps {
  store: MakerStore;
  preset: StoryMotionPresetDef;
  previewTargetForMotion: StoryAssetPreviewTarget;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onApplyMotionToCharacter: (preset: StoryMotionPresetDef, speed: number, mirror: boolean) => void;
  onAddMotionToChain: (step: StoryMotionChainStep) => void;
}

export const StoryRightMotionPresetSection: React.FC<StoryRightMotionPresetSectionProps> = ({
  store,
  preset,
  previewTargetForMotion,
  onAddAssetToScene,
  onApplyMotionToCharacter,
  onAddMotionToChain,
}) => {
  const [presetSpeed, setPresetSpeed] = useState(preset.defaultSpeed);
  const [presetBlendIn, setPresetBlendIn] = useState(0.28);
  const [presetBlendOut, setPresetBlendOut] = useState(0.25);
  const [presetMirror, setPresetMirror] = useState(false);
  const [presetLoop, setPresetLoop] = useState(true);
  const [presetMask, setPresetMask] = useState<StoryAnimLayerMask>('fullBody');
  const [presetAutoTravel, setPresetAutoTravel] = useState(true);
  const [presetWalkGait, setPresetWalkGait] = useState<StoryWalkGaitSettings>({
    ...DEFAULT_STORY_WALK_GAIT,
  });
  const isLocoPreset = isLocomotionSlot(preset.slot);

  useEffect(() => {
    setPresetSpeed(preset.defaultSpeed);
    setPresetBlendIn(0.28);
    setPresetBlendOut(0.25);
    setPresetMirror(false);
    setPresetLoop(true);
    setPresetMask('fullBody');
    setPresetAutoTravel(true);
    setPresetWalkGait({ ...DEFAULT_STORY_WALK_GAIT });
  }, [preset.id, preset.defaultSpeed]);

  return (
    <div className="space-y-3">
      <StoryAssetSquareViewer
        asset={previewTargetForMotion}
        project={store.currentProject}
        currentLevel={store.currentLevel}
        customAssets={store.customAssets}
        onAddAssetToScene={onAddAssetToScene}
        forcedSlot={preset.slot}
        forcedSpeed={presetSpeed}
        forcedMirror={presetMirror}
        forcedWalkGait={isLocoPreset ? presetWalkGait : null}
        hideInlineControls
        hideHeader
      />

      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div>
          <div className="text-xs font-extrabold text-slate-900 dark:text-white">
            {preset.label}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-[#9CB0A3]">
            {preset.category} · {preset.summary}
          </div>
        </div>

        <SliderNumericPair
          label="Speed"
          value={presetSpeed}
          min={0.25}
          max={2.5}
          step={0.05}
          unit="x"
          onChange={setPresetSpeed}
        />

        <SliderNumericPair
          label="Blend In"
          value={presetBlendIn}
          min={0}
          max={1}
          step={0.05}
          unit="s"
          onChange={setPresetBlendIn}
        />

        <SliderNumericPair
          label="Blend Out"
          value={presetBlendOut}
          min={0}
          max={1}
          step={0.05}
          unit="s"
          onChange={setPresetBlendOut}
        />

        <label className="space-y-1 text-[10px] font-bold block">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Apply to Body Mask</span>
          <select
            value={presetMask}
            onChange={(e) => setPresetMask(e.target.value as StoryAnimLayerMask)}
            className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
          >
            {LAYER_MASK_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setPresetMirror((m) => !m)}
            className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              presetMirror ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <FlipHorizontal2 size={12} />
            <span>Mirror L/R</span>
          </button>
          <button
            type="button"
            onClick={() => setPresetLoop((l) => !l)}
            className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              presetLoop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            <span>Loop: {presetLoop ? 'On' : 'Off'}</span>
          </button>
        </div>

        {isLocoPreset && (
          <StoryWalkGaitControls
            autoTravel={presetAutoTravel}
            gait={presetWalkGait}
            onChangeAutoTravel={setPresetAutoTravel}
            onChangeGait={(nextGait, recSpeed) => {
              setPresetWalkGait(nextGait);
              if (recSpeed !== undefined) setPresetSpeed(recSpeed);
            }}
          />
        )}

        <div className="space-y-1.5 pt-1">
          <button
            type="button"
            onClick={() =>
              onAddMotionToChain({
                id: `chain_${uid()}`,
                presetId: preset.id,
                label: preset.label,
                slot: preset.slot,
                speed: presetSpeed,
                blendIn: presetBlendIn,
                blendOut: presetBlendOut,
                mirror: presetMirror,
                loop: presetLoop,
                bodyMask: presetMask,
                autoTravel: isLocoPreset ? presetAutoTravel : undefined,
                walkGait: isLocoPreset ? { ...presetWalkGait } : undefined,
              })
            }
            className={`w-full py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            <Plus size={13} />
            <span>Add to Motion Chain</span>
          </button>
          <button
            type="button"
            onClick={() => onApplyMotionToCharacter(preset, presetSpeed, presetMirror)}
            className={`w-full py-1.5 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            Set as Active Character Motion
          </button>
        </div>
      </div>
    </div>
  );
};

interface StoryRightAssetPreviewSectionProps {
  store: MakerStore;
  previewAsset: StoryAssetPreviewTarget;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onApplyBackdrop: (backdropId: string) => void;
}

export const StoryRightAssetPreviewSection: React.FC<StoryRightAssetPreviewSectionProps> = ({
  store,
  previewAsset,
  onAddAssetToScene,
  onApplyBackdrop,
}) => (
  <div className="space-y-3">
    <StoryAssetSquareViewer
      asset={previewAsset}
      project={store.currentProject}
      currentLevel={store.currentLevel}
      customAssets={store.customAssets}
      onAddAssetToScene={onAddAssetToScene}
    />
    {previewAsset.kind === 'fx' && (
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="text-[11px] text-slate-700 dark:text-[#DCE8DC] leading-relaxed">
          {previewAsset.fxItem.summary}
        </div>
        <div className="flex flex-wrap gap-1">
          {previewAsset.fxItem.layers.map((layer) => (
            <span
              key={layer.id}
              className="px-1.5 py-0.5 rounded bg-[#0B1710] border border-[#365B43] text-[10px] font-bold text-[#DCE8DC] inline-flex items-center gap-1"
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: layer.config.startColor }}
              />
              {layer.name}
            </span>
          ))}
        </div>
        <div className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3]">
          Tip: Drag directly onto the 3D scene or click Add to Scene below, then customize colors, movement, layers, or attach to a character/prop.
        </div>
      </div>
    )}
    {previewAsset.kind === 'backdrop' ? (
      <button
        type="button"
        onClick={() => onApplyBackdrop(previewAsset.backdropId)}
        className={`w-full py-2 rounded-xl text-xs font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
      >
        Apply Backdrop to Stage
      </button>
    ) : (
      <button
        type="button"
        onClick={() => onAddAssetToScene(previewAsset)}
        className={`w-full py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
      >
        <Plus size={13} />
        <span>Add to Scene</span>
      </button>
    )}
  </div>
);

interface StoryRightVisemeSectionProps {
  sceneState: StorySceneState;
  visemeId: string;
  activeCharacter: StorySceneItem | null;
  timelinePhonemeRef?: {
    characterId: string;
    speechClipId: string;
    wordId: string;
    chipId: string;
  } | null;
  onUpdateVisemeOverride: (visemeId: string, patch: Partial<MouthShape>) => void;
  onResetVisemeOverride: (visemeId: string) => void;
  onChangeVisemeStrength: (strength: number) => void;
  onSaveVisemeOverride: (visemeId: string, shape: MouthShape) => void;
  onUpdateTimelineChipPhoneme?: (
    characterId: string,
    speechClipId: string,
    wordId: string,
    chipId: string,
    nextPhonemeId: string
  ) => void;
  onUpdateTimelineChipShape?: (
    characterId: string,
    speechClipId: string,
    wordId: string,
    chipId: string,
    patch: Partial<MouthShape>
  ) => void;
  onResetTimelineChipShape?: (
    characterId: string,
    speechClipId: string,
    wordId: string,
    chipId: string
  ) => void;
  onSplitTimelineChip?: (
    characterId: string,
    speechClipId: string,
    wordId: string,
    chipId: string
  ) => void;
  onDeleteTimelineChip?: (
    characterId: string,
    speechClipId: string,
    wordId: string,
    chipId: string
  ) => void;
}

interface VisemeSliderSpec {
  key: keyof MouthShape;
  label: string;
  min: number;
  max: number;
  step: number;
}

const VISEME_SLIDERS_BY_KEY: Record<string, VisemeSliderSpec> = {
  openAh: { key: 'openAh', label: 'Jaw Open (Ah)', min: 0, max: 1.4, step: 0.02 },
  wideEe: { key: 'wideEe', label: 'Mouth Wide (Ee)', min: 0, max: 1.2, step: 0.02 },
  roundOo: { key: 'roundOo', label: 'Mouth Round / Pucker (Oo)', min: 0, max: 1.2, step: 0.02 },
  close: { key: 'close', label: 'Lip Seal / Close (M/B/P)', min: 0, max: 1, step: 0.02 },
  smile: { key: 'smile', label: 'Corner Smile', min: -1, max: 1.2, step: 0.02 },
  snarl: { key: 'snarl', label: 'Corner Snarl / Depress', min: -1, max: 1, step: 0.02 },
  mouthSize: { key: 'mouthSize', label: 'Overall Mouth Size', min: -0.65, max: 0.65, step: 0.02 },
  jawForward: { key: 'jawForward', label: 'Jaw Slide In / Out', min: -1, max: 1, step: 0.02 },
  mouthFunnelO: { key: 'mouthFunnelO', label: 'Oval Funnel O', min: 0, max: 1, step: 0.02 },
  pursed: { key: 'pursed', label: 'Pursed Lips', min: 0, max: 1, step: 0.02 },
  cheekPuff: { key: 'cheekPuff', label: 'Cheek Puff', min: -0.35, max: 1, step: 0.02 },
  upperLipRaise: { key: 'upperLipRaise', label: 'Upper Lip Raise / Drop', min: -1, max: 1, step: 0.02 },
  lowerLipRaise: { key: 'lowerLipRaise', label: 'Lower Lip Raise / Drop', min: -1, max: 1, step: 0.02 },
  upperLipRoll: { key: 'upperLipRoll', label: 'Upper Lip Roll / Curl', min: -1, max: 1, step: 0.02 },
  lowerLipRoll: { key: 'lowerLipRoll', label: 'Lower Lip Roll / Tuck', min: -1, max: 1, step: 0.02 },
  upperLipPurse: { key: 'upperLipPurse', label: 'Upper Lip Purse', min: 0, max: 1, step: 0.02 },
  lowerLipPurse: { key: 'lowerLipPurse', label: 'Lower Lip Purse', min: 0, max: 1, step: 0.02 },
  upperMouthCurve: { key: 'upperMouthCurve', label: 'Upper Mouth Arch Curve', min: -1, max: 1, step: 0.02 },
  lipFlatten: { key: 'lipFlatten', label: 'Lip Flatten', min: 0, max: 1, step: 0.02 },
  teeth: { key: 'teeth', label: 'Overall Teeth Show', min: -1, max: 1, step: 0.02 },
  upperTeeth: { key: 'upperTeeth', label: 'Upper Teeth Slide', min: -1, max: 1, step: 0.02 },
  upperTeethCurve: { key: 'upperTeethCurve', label: 'Upper Teeth Arch Curve', min: -1, max: 1, step: 0.02 },
  upperTeethDepth: { key: 'upperTeethDepth', label: 'Upper Teeth Depth', min: -1, max: 1, step: 0.02 },
  upperTeethPitch: { key: 'upperTeethPitch', label: 'Upper Teeth Pitch', min: -1, max: 1, step: 0.02 },
  upperTeethThickness: { key: 'upperTeethThickness', label: 'Upper Teeth Thickness', min: -1, max: 1, step: 0.02 },
  upperTeethWidth: { key: 'upperTeethWidth', label: 'Upper Teeth Width', min: -1, max: 1, step: 0.02 },
  upperTeethSize: { key: 'upperTeethSize', label: 'Upper Teeth Size', min: -1, max: 1, step: 0.02 },
  lowerTeeth: { key: 'lowerTeeth', label: 'Lower Teeth Slide', min: -1, max: 1, step: 0.02 },
  lowerTeethCurve: { key: 'lowerTeethCurve', label: 'Lower Teeth Arch Curve', min: -1.25, max: 1, step: 0.02 },
  lowerTeethDepth: { key: 'lowerTeethDepth', label: 'Lower Teeth Depth', min: -1, max: 1, step: 0.02 },
  lowerTeethPitch: { key: 'lowerTeethPitch', label: 'Lower Teeth Pitch', min: -1, max: 1, step: 0.02 },
  lowerTeethThickness: { key: 'lowerTeethThickness', label: 'Lower Teeth Thickness', min: -1, max: 1, step: 0.02 },
  lowerTeethWidth: { key: 'lowerTeethWidth', label: 'Lower Teeth Width', min: -1, max: 1, step: 0.02 },
  lowerTeethSize: { key: 'lowerTeethSize', label: 'Lower Teeth Size', min: -1, max: 1, step: 0.02 },
  tongueOut: { key: 'tongueOut', label: 'Tongue Out / In', min: -1, max: 1, step: 0.02 },
  tongueLift: { key: 'tongueLift', label: 'Tongue Lift / Drop', min: -1, max: 1, step: 0.02 },
  tongueTip: { key: 'tongueTip', label: 'Tongue Tip Curl', min: -1, max: 1, step: 0.02 },
  tongueWidth: { key: 'tongueWidth', label: 'Tongue Width', min: -1, max: 1, step: 0.02 },
  tongueRootWidth: { key: 'tongueRootWidth', label: 'Tongue Root Width', min: -1, max: 1, step: 0.02 },
  tongueTipWidth: { key: 'tongueTipWidth', label: 'Tongue Tip Width', min: -1, max: 1, step: 0.02 },
  tongueSize: { key: 'tongueSize', label: 'Tongue Size', min: -1, max: 1, step: 0.02 },
};

const VISEME_GROUPS: { id: string; title: string; keys: (keyof MouthShape)[] }[] = [
  {
    id: 'jawMouth',
    title: 'Jaw & Mouth Shape',
    keys: ['openAh', 'wideEe', 'roundOo', 'close', 'smile', 'snarl', 'mouthSize', 'jawForward', 'mouthFunnelO', 'pursed', 'cheekPuff'],
  },
  {
    id: 'lips',
    title: 'Upper & Lower Lips',
    keys: ['upperLipRaise', 'lowerLipRaise', 'upperLipRoll', 'lowerLipRoll', 'upperLipPurse', 'lowerLipPurse', 'upperMouthCurve', 'lipFlatten'],
  },
  {
    id: 'upperTeeth',
    title: 'Upper Teeth',
    keys: ['teeth', 'upperTeeth', 'upperTeethCurve', 'upperTeethDepth', 'upperTeethPitch', 'upperTeethThickness', 'upperTeethWidth', 'upperTeethSize'],
  },
  {
    id: 'lowerTeeth',
    title: 'Lower Teeth',
    keys: ['lowerTeeth', 'lowerTeethCurve', 'lowerTeethDepth', 'lowerTeethPitch', 'lowerTeethThickness', 'lowerTeethWidth', 'lowerTeethSize'],
  },
  {
    id: 'tongue',
    title: 'Tongue',
    keys: ['tongueOut', 'tongueLift', 'tongueTip', 'tongueWidth', 'tongueRootWidth', 'tongueTipWidth', 'tongueSize'],
  },
];

export const StoryRightVisemeSection: React.FC<StoryRightVisemeSectionProps> = ({
  sceneState,
  visemeId,
  activeCharacter,
  timelinePhonemeRef = null,
  onUpdateVisemeOverride,
  onResetVisemeOverride,
  onChangeVisemeStrength,
  onSaveVisemeOverride,
  onUpdateTimelineChipPhoneme,
  onUpdateTimelineChipShape,
  onResetTimelineChipShape,
  onSplitTimelineChip,
  onDeleteTimelineChip,
}) => {
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    jawMouth: false,
    lips: false,
    upperTeeth: false,
    lowerTeeth: false,
    tongue: false,
  });

  const targetChar = useMemo(() => {
    if (timelinePhonemeRef) {
      return sceneState.items.find((i) => i.id === timelinePhonemeRef.characterId) ?? activeCharacter;
    }
    return activeCharacter;
  }, [activeCharacter, sceneState.items, timelinePhonemeRef]);

  const timelineContext = useMemo(() => {
    if (!timelinePhonemeRef || !targetChar) return null;
    const clip = (targetChar.speechClips ?? []).find(
      (c) => c.id === timelinePhonemeRef.speechClipId
    );
    const word = clip?.words.find((w) => w.id === timelinePhonemeRef.wordId);
    const chip = word?.chips.find((c) => c.id === timelinePhonemeRef.chipId);
    if (!clip || !word || !chip) return null;
    return { clip, word, chip };
  }, [targetChar, timelinePhonemeRef]);

  const effectiveVisemeId = timelineContext?.chip.phoneme ?? visemeId;
  const visemeDef =
    STORY_VISEME_CHART.find((v) => v.id === effectiveVisemeId) ?? STORY_VISEME_CHART[0];

  const activeVisemeShape = useMemo<MouthShape>(() => {
    const charLib = buildCharacterPhonemeLibrary(targetChar, sceneState.customVisemeOverrides);
    const fromLib = charLib.find((p) => p.id === visemeDef.phonemeId)?.shape ?? getPhoneme(visemeDef.phonemeId).shape;
    const chipCustom = timelineContext?.chip.custom ?? {};
    return { ...NEUTRAL_MOUTH, ...fromLib, ...chipCustom };
  }, [visemeDef, targetChar, sceneState.customVisemeOverrides, timelineContext]);

  const handleSliderPatch = (patch: Partial<MouthShape>) => {
    if (timelinePhonemeRef && timelineContext && onUpdateTimelineChipShape) {
      onUpdateTimelineChipShape(
        timelinePhonemeRef.characterId,
        timelinePhonemeRef.speechClipId,
        timelinePhonemeRef.wordId,
        timelinePhonemeRef.chipId,
        patch
      );
    } else {
      onUpdateVisemeOverride(visemeDef.id, patch);
    }
  };

  const isVisemeControlUsed = (key: keyof MouthShape): boolean => {
    const v = activeVisemeShape[key];
    return typeof v === 'number' && Math.abs(v) > 0.005;
  };

  const usedVisemeSpecs = useMemo(() => {
    const out: VisemeSliderSpec[] = [];
    for (const grp of VISEME_GROUPS) {
      for (const k of grp.keys) {
        if (isVisemeControlUsed(k)) {
          const spec = VISEME_SLIDERS_BY_KEY[k as string];
          if (spec) out.push(spec);
        }
      }
    }
    return out;
  }, [activeVisemeShape]);

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Sparkles size={13} className="text-[#F3C454] shrink-0" />
            <span className="truncate">{visemeDef.label}</span>
          </div>
          <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] truncate">
            {visemeDef.examples} · {targetChar?.name ?? 'Active Character'}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (timelinePhonemeRef && timelineContext && onResetTimelineChipShape) {
                onResetTimelineChipShape(
                  timelinePhonemeRef.characterId,
                  timelinePhonemeRef.speechClipId,
                  timelinePhonemeRef.wordId,
                  timelinePhonemeRef.chipId
                );
              } else {
                onResetVisemeOverride(visemeDef.id);
              }
              setSavedNotice('Reset');
              setTimeout(() => setSavedNotice(null), 1300);
            }}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            title="Reset phoneme mouth shape"
          >
            <RotateCcw size={10} />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSaveVisemeOverride(visemeDef.id, activeVisemeShape);
              setSavedNotice('Saved!');
              setTimeout(() => setSavedNotice(null), 1600);
            }}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            title={`Set tweaked mouth shape as ${targetChar?.name ?? 'this character'}'s default pronunciation for ${visemeDef.label}`}
          >
            <Save size={10} />
            <span>
              {savedNotice ?? `Default for ${targetChar?.name?.split(' ')[0] ?? 'Char'}`}
            </span>
          </button>
        </div>
      </div>

      {/* Timeline Phoneme Instance Bar (when editing a phoneme selected from Timeline) */}
      {timelineContext && timelinePhonemeRef && (
        <div className="p-2 rounded-lg bg-[#2BB673]/15 border border-[#2BB673]/60 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="font-black text-emerald-900 dark:text-[#86EFAC] truncate">
              Timeline Word: “{timelineContext.word.text}”
            </span>
            <span className="text-[9px] font-mono text-slate-600 dark:text-[#9CB0A3] shrink-0">
              {timelineContext.clip.name}
            </span>
          </div>
          {onUpdateTimelineChipPhoneme && (
            <div className="flex items-center gap-2">
              <span className="text-[9.5px] font-bold text-slate-700 dark:text-[#DCE8DC] shrink-0">
                Swap Phoneme
              </span>
              <select
                aria-label="Swap timeline phoneme"
                value={timelineContext.chip.phoneme}
                onChange={(e) =>
                  onUpdateTimelineChipPhoneme(
                    timelinePhonemeRef.characterId,
                    timelinePhonemeRef.speechClipId,
                    timelinePhonemeRef.wordId,
                    timelinePhonemeRef.chipId,
                    e.target.value
                  )
                }
                className="flex-1 min-w-0 px-2 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[10px] font-bold text-slate-900 dark:text-white"
              >
                {STORY_VISEME_CHART.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label} ({v.examples})
                  </option>
                ))}
              </select>
            </div>
          )}
          {(onSplitTimelineChip || onDeleteTimelineChip) && (
            <div className="flex items-center gap-1.5 pt-0.5">
              {onSplitTimelineChip && (
                <button
                  type="button"
                  onClick={() =>
                    onSplitTimelineChip(
                      timelinePhonemeRef.characterId,
                      timelinePhonemeRef.speechClipId,
                      timelinePhonemeRef.wordId,
                      timelinePhonemeRef.chipId
                    )
                  }
                  title="Split this phoneme chip in half on the timeline"
                  className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Scissors size={10} className="text-[#F3C454]" />
                  <span>Split Chip</span>
                </button>
              )}
              {onDeleteTimelineChip && (
                <button
                  type="button"
                  disabled={timelineContext.word.chips.length <= 1}
                  onClick={() =>
                    onDeleteTimelineChip(
                      timelinePhonemeRef.characterId,
                      timelinePhonemeRef.speechClipId,
                      timelinePhonemeRef.wordId,
                      timelinePhonemeRef.chipId
                    )
                  }
                  title={
                    timelineContext.word.chips.length <= 1
                      ? 'Each word must keep at least one phoneme chip'
                      : 'Remove this phoneme chip and merge its time into its neighbor'
                  }
                  className={`py-1 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} text-rose-400`}
                >
                  <Trash2 size={10} />
                  <span>Remove</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* CONTROLS USED */}
      <div className="p-2 rounded-lg bg-[#E6F0E4]/90 dark:bg-[#0B1710] border border-[#F3C454]/70 space-y-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-[#F3C454]">
            Controls Used ({usedVisemeSpecs.length})
          </span>
          <span className="text-[9px] text-slate-500 dark:text-[#9CB0A3]">
            Active channels
          </span>
        </div>

        {usedVisemeSpecs.length > 0 ? (
          <div className="space-y-2">
            {usedVisemeSpecs.map((s) => {
              const rawVal = activeVisemeShape[s.key];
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
                    onChange={(val) =>
                      handleSliderPatch({ [s.key]: val } as Partial<MouthShape>)
                    }
                  />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">
            Rest / Neutral mouth shape. Expand any section below to add lip, teeth, or tongue tweaks.
          </div>
        )}
      </div>

      {/* ALL VISEME CONTROLS (Collapsible sections for remaining unused controls) */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          All Viseme Controls (Expand to Add)
        </div>
        {VISEME_GROUPS.map((grp) => {
          const unusedSpecs = grp.keys
            .filter((k) => !isVisemeControlUsed(k))
            .map((k) => VISEME_SLIDERS_BY_KEY[k as string])
            .filter((s): s is VisemeSliderSpec => Boolean(s));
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
                      const rawVal = activeVisemeShape[s.key];
                      const numVal = typeof rawVal === 'number' ? rawVal : 0;
                      return (
                        <SliderNumericPair
                          key={s.key}
                          label={s.label}
                          value={numVal}
                          min={s.min}
                          max={s.max}
                          step={s.step}
                          onChange={(val) =>
                            handleSliderPatch({
                              [s.key]: val,
                            } as Partial<MouthShape>)
                          }
                        />
                      );
                    })
                  ) : (
                    <div className="text-[10px] text-slate-500 dark:text-[#9CB0A3]">
                      All controls in this group are active in Controls Used above.
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="pt-1 border-t border-[#365B43]/60">
        <SliderNumericPair
          label="Overall Intensity / Strength"
          value={sceneState.visemeStrength ?? 1.0}
          min={0.15}
          max={1.5}
          step={0.05}
          unit="x"
          onChange={onChangeVisemeStrength}
        />
      </div>

      {/* Yellow Lip Pin Controllers button for Visemes */}
      <StoryFacePinControllers
        scope="lips"
        pinOffsets={activeVisemeShape.pinOffsets}
        buttonLabel="Lip Pin Controllers"
        onChangePinOffsets={(pinOffsets) => handleSliderPatch({ pinOffsets })}
      />
    </div>
  );
};
