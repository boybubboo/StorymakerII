import React, { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type { FaceParams, MouthShape } from '../../three/animation/voiceDirector';
import type {
  LiveFaceCalibrationProfile,
  LiveFaceCaptureFrame,
  LiveFaceRigTuning,
} from '../../three/facialRig/gnmFaceTracker';
import {
  FACE_REGION_META,
  type StoryFaceRegion,
} from './leftPanel/StoryFaceMannequinPicker';
import {
  StoryRightFaceStudio,
  type HeadPuppetSettings,
} from './rightPanel/StoryRightFaceStudio';
import { StoryRightStoryboardShotSection } from './rightPanel/StoryRightStoryboardShotSection';
import { StoryRightVoiceStudio } from './rightPanel/StoryRightVoiceStudio';
import { SpringBoneModifyInspector } from './springBones/SpringBoneModifyInspector';
import type {
  CustomMotionPreset,
  MotionImportCalibration,
  MotionLibraryCategory,
  MotionMixConfig,
  StoryAnimationFormatBadge,
  StoryAnimationLayer,
  StoryAnimLayerMask,
  StoryAttachJoint,
  StoryBeatMarker,
  StoryCameraItem,
  StoryCameraLookCue,
  StoryCinemaPresetId,
  StoryHandPose,
  StoryLightItem,
  StoryLightShaft,
  StoryLookSettings,
  StoryMotionChainStep,
  StoryPbrChannelPreview,
  StoryPbrMaterialSlot,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
  StorySceneKeyframe,
  StorySceneState,
  StorySpeechTrackClip,
  StorySpringBoneChain,
  StoryStoryboardShot,
  StoryTransformTool,
  StoryVoiceSourceKind,
} from '../../types/maker';
import { useAudioLibrary } from '../../utils/audio/useAudioLibrary';
import { EMBOSSED_PANEL_CLASS } from '../world/DrawnWorldIcons';
import {
  STORY_PUPPET_PARTS,
  STORY_VISEME_CHART,
  type StoryAssetPreviewTarget,
  type StoryLightShaftHandleMode,
  type StoryModifyContext,
  type StoryMotionPresetDef,
} from './storyHelpers';
import { getNormalizedItemLayers } from './storyLayerCurveHelpers';
import {
  StoryRightCameraSection,
  StoryRightLightSection,
} from './rightPanel/StoryRightCameraLightSection';
import {
  StoryRightAssetPreviewSection,
  StoryRightMotionPresetSection,
  StoryRightVisemeSection,
} from './rightPanel/StoryRightMediaAndFaceSection';
import { StoryRightPuppetPartSection } from './rightPanel/StoryRightPuppetPartSection';
import { StoryRightRenderSection } from './rightPanel/StoryRightRenderSection';
import { StoryRightSkyAtmosphereSection } from './rightPanel/StoryRightSkyAtmosphereSection';
import type {
  StoryRenderExportSettings,
  StoryRenderProgress,
  StoryRenderResult,
  StoryStillPreviewResult,
} from '../../three/story/storyCinemaExport';
import { StoryRightSceneItemSection } from './rightPanel/StoryRightSceneItemSection';
import {
  StoryLightShaftSection,
  StoryRightLightShaftInspector,
  type StoryShaftDrawState,
} from './rightPanel/StoryLightShaftSection';
import {
  StoryAnimationImportInspector,
  type StoryAnimPreviewState,
} from './rightPanel/StoryAnimationImportInspector';
import {
  StoryMotionMixerPanel,
  type StoryMixPreviewState,
  type StoryMotionMixerCatalogItem,
} from './rightPanel/StoryMotionMixerPanel';
import {
  StoryRightAnimLayerSection,
  StoryRightBeatSection,
  StoryRightCameraLookCueSection,
  StoryRightKeyframeSection,
  StoryRightMotionClipSection,
} from './rightPanel/StoryRightTimelineItemsSection';

interface StoryRightPanelProps {
  store: MakerStore;
  sceneState: StorySceneState;
  selectedIds: string[];
  modifyContext: StoryModifyContext;
  activeCharacter: StorySceneItem | null;
  playhead: number;
  isFaceTabActive?: boolean;
  isExpressionPresetMode?: boolean;
  selectedFaceRegion?: StoryFaceRegion | null;
  headPuppet?: HeadPuppetSettings;
  onChangeHeadPuppet?: (patch: Partial<HeadPuppetSettings>) => void;
  onToggleRecordHeadPuppet?: () => void;
  onClearHeadPuppetLayer?: (charId: string) => void;
  onSelectFaceRegion?: (region: StoryFaceRegion | null) => void;
  onExitExpressionPresetMode?: () => void;
  onSaveExpressionOverride?: (expressionId: string, faceParams: Partial<FaceParams>) => void;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  onApplyBackdrop: (backdropId: string) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onSelectCharacterExpression?: (charId: string, expressionId: string) => void;
  onResetFaceToNeutral?: (charId: string) => void;
  onKeyFaceExpression?: (
    itemId: string,
    expressionId: string,
    faceParams: Partial<FaceParams>
  ) => void;
  onUpdateLight: (id: string, patch: Partial<StoryLightItem>) => void;
  onUpdateCamera: (id: string, patch: Partial<StoryCameraItem>) => void;
  onSwitchToCamera: (id: string) => void;
  onMatchCameraToCurrentView: (camId: string) => void;
  onApplyMotionToCharacter: (preset: StoryMotionPresetDef, speed: number, mirror: boolean) => void;
  onAddMotionToChain: (step: StoryMotionChainStep) => void;
  onSelectPuppetPart: (part: StoryPuppetPartId | null) => void;
  onUpdatePuppetJoint: (
    itemId: string,
    part: StoryPuppetPartId,
    patch: Partial<StoryPuppetJointPose>,
    mirrorToOpposite?: boolean
  ) => void;
  onResetPuppetJoint: (itemId: string, part: StoryPuppetPartId) => void;
  onUpdateHandPose?: (
    charId: string,
    side: 'left' | 'right',
    pose: Partial<StoryHandPose>,
    mirrorOpposite?: boolean,
    options?: { forceKey?: boolean; ignoreSymmetry?: boolean }
  ) => void;
  onUpdateVisemeOverride: (visemeId: string, patch: Partial<MouthShape>) => void;
  onResetVisemeOverride: (visemeId: string) => void;
  onChangeVisemeStrength: (strength: number) => void;
  onSaveVisemeOverride: (visemeId: string, shape: MouthShape) => void;
  onOpenVoiceStudio?: (mode: StoryVoiceSourceKind, charId: string) => void;
  onCloseVoiceStudio?: () => void;
  onInsertSpeechClip?: (
    charId: string,
    clip: StorySpeechTrackClip,
    mode: 'voiceOnly' | 'phonemesOnly' | 'voiceAndPhonemes',
    options?: { autoReactFace?: boolean; audioEnv?: Float32Array | null }
  ) => void;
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
  onKeyAttachObject?: (
    itemId: string,
    parentItemId: string,
    attachJoint: StoryAttachJoint,
    fitOverride?: {
      localPosition?: [number, number, number];
      localRotationDeg?: [number, number, number];
      scale?: [number, number, number];
    }
  ) => void;
  onDetachObjectAtPlayhead?: (itemId: string, opts?: { withPhysicsThrow?: boolean }) => void;
  onUpdateAttachmentOffset?: (
    itemId: string,
    patch: {
      localPosition?: [number, number, number];
      localRotationDeg?: [number, number, number];
      scale?: [number, number, number];
    }
  ) => void;
  onDeleteAttachmentKey?: (itemId: string, attachKeyId: string) => void;
  onKeyItemTransform?: (itemId: string) => void;
  onBakePropPhysics: (itemId: string) => void;
  onSmoothItemPath: (itemId: string, strength: number) => void;
  onUpdateMotionStep: (
    itemId: string,
    stepId: string,
    patch: Partial<StoryMotionChainStep>
  ) => void;
  onSplitMotionStep: (itemId: string, stepId: string, splitTimeNorm: number) => void;
  onDuplicateMotionStep: (itemId: string, stepId: string) => void;
  onDeleteMotionStep: (itemId: string, stepId: string) => void;
  onUpdateKeyframe: (
    itemId: string,
    kfId: string,
    patch: Partial<StorySceneKeyframe>
  ) => void;
  onJumpToTime: (t: number) => void;
  onDuplicateKeyframe: (itemId: string, kfId: string) => void;
  onDeleteKeyframe: (itemId: string, kfId: string) => void;
  onUpdateCameraLookCue: (cueId: string, patch: Partial<StoryCameraLookCue>) => void;
  onUpdateCameraCueFromLive?: (cueId: string) => void;
  onDeleteCameraLookCue: (cueId: string) => void;
  onUpdateBeat: (beatId: string, patch: Partial<StoryBeatMarker>) => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onDeleteBeat: (beatId: string) => void;
  onUpdateAnimLayer: (
    itemId: string,
    layerId: string,
    patch: Partial<StoryAnimationLayer>
  ) => void;
  onSelectAnimLayer: (itemId: string, layerId: string) => void;
  onDropItemToSurface?: (itemId: string) => void;
  onQuickWalkToTarget?: (charId: string, targetId: string) => void;
  onQuickSitOnProp?: (charId: string, propId: string, faceTargetId?: string | null) => void;
  onQuickConverseOverlay?: (charId: string, listenerId: string) => void;
  onOpenPinPathPlanner?: (charId: string, targetPropId?: string | null) => void;
  inspectItemPbrChannels?: (itemId: string) => StoryPbrChannelPreview[];
  inspectItemPbrMaterials?: (itemId: string) => StoryPbrMaterialSlot[];
  storyboardShots?: StoryStoryboardShot[];
  isPreviewingStoryboardShot?: boolean;
  loopStoryboardShotPreview?: boolean;
  onToggleLoopStoryboardShotPreview?: (loop: boolean) => void;
  onTogglePreviewStoryboardShot?: () => void;
  onCaptureStoryboardShotThumb?: (shotId: string) => void;
  onUpdateStoryboardShot?: (shotId: string, patch: Partial<StoryStoryboardShot>) => void;
  onAddStoryboardShotToTimeline?: (shotId: string) => void;
  previewShotProgress?: number;
  onPreviewShotProgressChange?: (t: number) => void;
  transformTool?: StoryTransformTool;
  onChangeTransformTool?: (tool: StoryTransformTool) => void;
  selectedSpringJointIndex?: number | null;
  onSelectSpringBoneJoint?: (jointIndex: number | null) => void;
  onUpdateSpringBoneChain?: (charId: string, chainId: string, patch: Partial<StorySpringBoneChain>) => void;
  onResetSpringBoneChain?: (charId: string, chainId: string) => void;
  onDeleteSpringBoneChain?: (charId: string, chainId: string) => void;
  onDoneEditingSpringBone?: () => void;
  onUpdateLook?: (patch: Partial<StoryLookSettings>) => void;
  onApplyCinemaPreset?: (presetId: StoryCinemaPresetId) => void;
  renderExportSettings?: StoryRenderExportSettings;
  stillPreview?: StoryStillPreviewResult | null;
  isRenderingStill?: boolean;
  renderProgress?: StoryRenderProgress | null;
  renderResult?: StoryRenderResult | null;
  renderError?: string | null;
  onUpdateRenderExportSettings?: (patch: Partial<StoryRenderExportSettings>) => void;
  onPreviewStill?: () => void;
  onClearStillPreview?: () => void;
  onStartVideoRender?: () => void;
  onCancelVideoRender?: () => void;
  onClearRenderResult?: () => void;
  shaftDrawState?: StoryShaftDrawState | null;
  shaftHandleMode?: StoryLightShaftHandleMode;
  onChangeShaftHandleMode?: (mode: StoryLightShaftHandleMode) => void;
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
  onSelectLightShaft?: (shaftId: string) => void;
  onAddLightShaftForCharacter?: (charId: string) => void;
  onUpdateLightShaft?: (id: string, patch: Partial<StoryLightShaft>) => void;
  onDeleteLightShaft?: (id: string) => void;
  onStartDrawLightShaft?: (shaftId: string) => void;
  onCancelDrawLightShaft?: () => void;
  storyAnimPreview?: StoryAnimPreviewState | null;
  onChangeStoryAnimPreview?: (next: StoryAnimPreviewState | null) => void;
  onRequestAutoGroundAnim?: (
    charId: string,
    preset: CustomMotionPreset,
    cal: MotionImportCalibration
  ) => number | null;
  onCommitAnimToTimeline?: (
    charId: string,
    preset: CustomMotionPreset,
    cal: MotionImportCalibration,
    mask: StoryAnimLayerMask
  ) => void;
  onAnimPresetSaved?: (
    updated: CustomMotionPreset,
    formatBadge: StoryAnimationFormatBadge,
    sourceAssetId?: string
  ) => void;
  onAnimPresetDeleted?: (presetId: string) => void;
  mixerTarget?: {
    preset: CustomMotionPreset;
    formatBadge: StoryAnimationFormatBadge;
    sourceAssetId?: string;
  } | null;
  mixerExternalSlotB?: {
    preset: CustomMotionPreset;
    formatBadge: StoryAnimationFormatBadge;
    sourceAssetId?: string;
    nonce: number;
  } | null;
  mixerCatalog?: StoryMotionMixerCatalogItem[];
  storyMixPreview?: StoryMixPreviewState | null;
  onChangeStoryMixPreview?: (next: StoryMixPreviewState | null) => void;
  isPickingMixSlotB?: boolean;
  onTogglePickMixSlotB?: (picking: boolean) => void;
  onOpenMixer?: (
    preset: CustomMotionPreset,
    formatBadge: StoryAnimationFormatBadge,
    sourceAssetId?: string
  ) => void;
  onCloseMixer?: () => void;
  onBakeMixedMotion?: (
    charId: string,
    mixConfig: MotionMixConfig,
    opts: { id: string; name: string; category: MotionLibraryCategory; loop: boolean }
  ) => CustomMotionPreset;
  onSavedMixedMotion?: (preset: CustomMotionPreset) => void;
  onAddMixedToTimeline?: (charId: string, preset: CustomMotionPreset) => void;
  onOpenFullVisualBrowser?: () => void;
  onOpenCinemaRender?: () => void;
}

export const StoryRightPanel: React.FC<StoryRightPanelProps> = ({
  store,
  sceneState,
  selectedIds,
  modifyContext,
  activeCharacter,
  playhead,
  isFaceTabActive = false,
  isExpressionPresetMode = false,
  selectedFaceRegion = null,
  headPuppet,
  onChangeHeadPuppet,
  onToggleRecordHeadPuppet,
  onClearHeadPuppetLayer,
  onSelectFaceRegion,
  onExitExpressionPresetMode,
  onSaveExpressionOverride,
  onAddAssetToScene,
  onApplyBackdrop,
  onUpdateSceneItem,
  onSelectCharacterExpression,
  onResetFaceToNeutral,
  onKeyFaceExpression,
  onUpdateLight,
  onUpdateCamera,
  onSwitchToCamera,
  onMatchCameraToCurrentView,
  onApplyMotionToCharacter,
  onAddMotionToChain,
  onSelectPuppetPart,
  onUpdatePuppetJoint,
  onResetPuppetJoint,
  onUpdateHandPose,
  onUpdateVisemeOverride,
  onResetVisemeOverride,
  onChangeVisemeStrength,
  onSaveVisemeOverride,
  onOpenVoiceStudio,
  onCloseVoiceStudio,
  onInsertSpeechClip,
  onUpdateTimelineChipPhoneme,
  onUpdateTimelineChipShape,
  onResetTimelineChipShape,
  onSplitTimelineChip,
  onDeleteTimelineChip,
  onKeyAttachObject,
  onDetachObjectAtPlayhead,
  onUpdateAttachmentOffset,
  onDeleteAttachmentKey,
  onKeyItemTransform,
  onBakePropPhysics,
  onSmoothItemPath,
  onUpdateMotionStep,
  onSplitMotionStep,
  onDuplicateMotionStep,
  onDeleteMotionStep,
  onUpdateKeyframe,
  onJumpToTime,
  onDuplicateKeyframe,
  onDeleteKeyframe,
  onUpdateCameraLookCue,
  onUpdateCameraCueFromLive,
  onDeleteCameraLookCue,
  onUpdateBeat,
  onJumpToBeat,
  onDeleteBeat,
  onUpdateAnimLayer,
  onSelectAnimLayer,
  onDropItemToSurface,
  onQuickWalkToTarget,
  onQuickSitOnProp,
  onQuickConverseOverlay,
  onOpenPinPathPlanner,
  inspectItemPbrChannels,
  inspectItemPbrMaterials,
  storyboardShots = [],
  isPreviewingStoryboardShot = false,
  loopStoryboardShotPreview = false,
  onToggleLoopStoryboardShotPreview,
  onTogglePreviewStoryboardShot,
  onCaptureStoryboardShotThumb,
  onUpdateStoryboardShot,
  onAddStoryboardShotToTimeline,
  previewShotProgress = 0,
  onPreviewShotProgressChange,
  transformTool = 'move',
  onChangeTransformTool,
  selectedSpringJointIndex = null,
  onSelectSpringBoneJoint,
  onUpdateSpringBoneChain,
  onResetSpringBoneChain,
  onDeleteSpringBoneChain,
  onDoneEditingSpringBone,
  onUpdateLook,
  onApplyCinemaPreset,
  onOpenCinemaRender,
  onOpenFullVisualBrowser,
  renderExportSettings,
  stillPreview,
  isRenderingStill,
  renderProgress,
  renderResult,
  renderError,
  onUpdateRenderExportSettings,
  onPreviewStill,
  onClearStillPreview,
  onStartVideoRender,
  onCancelVideoRender,
  onClearRenderResult,
  shaftDrawState = null,
  shaftHandleMode = 'whole',
  onChangeShaftHandleMode,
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
  onSelectLightShaft,
  onAddLightShaftForCharacter,
  onUpdateLightShaft,
  onDeleteLightShaft,
  onStartDrawLightShaft,
  onCancelDrawLightShaft,
  storyAnimPreview = null,
  onChangeStoryAnimPreview,
  onRequestAutoGroundAnim,
  onCommitAnimToTimeline,
  onAnimPresetSaved,
  onAnimPresetDeleted,
  mixerTarget = null,
  mixerExternalSlotB = null,
  mixerCatalog = [],
  storyMixPreview = null,
  onChangeStoryMixPreview,
  isPickingMixSlotB = false,
  onTogglePickMixSlotB,
  onOpenMixer,
  onCloseMixer,
  onBakeMixedMotion,
  onSavedMixedMotion,
  onAddMixedToTimeline,
}) => {
  const { clips: audioClips } = useAudioLibrary();
  const [smoothStrength, setSmoothStrength] = useState(
    sceneState.smoothPathStrength ?? 0.35
  );

  const resolvedContext = useMemo((): StoryModifyContext => {
    if (modifyContext) return modifyContext;
    const primaryId = selectedIds[0];
    if (!primaryId) return null;
    if (sceneState.items.some((i) => i.id === primaryId)) {
      return { kind: 'sceneItem', itemId: primaryId };
    }
    if (sceneState.lights.some((l) => l.id === primaryId)) {
      return { kind: 'light', lightId: primaryId };
    }
    if ((sceneState.lightShafts ?? []).some((s) => s.id === primaryId)) {
      return { kind: 'lightShaft', shaftId: primaryId };
    }
    if (sceneState.cameras.some((c) => c.id === primaryId)) {
      return { kind: 'camera', cameraId: primaryId };
    }
    return null;
  }, [
    modifyContext,
    selectedIds,
    sceneState.items,
    sceneState.lights,
    sceneState.lightShafts,
    sceneState.cameras,
  ]);

  const sceneItem =
    resolvedContext?.kind === 'sceneItem'
      ? sceneState.items.find((i) => i.id === resolvedContext.itemId) ?? null
      : null;

  const sceneLight =
    resolvedContext?.kind === 'light'
      ? sceneState.lights.find((l) => l.id === resolvedContext.lightId) ?? null
      : null;

  const sceneLightShaft =
    resolvedContext?.kind === 'lightShaft'
      ? (sceneState.lightShafts ?? []).find((s) => s.id === resolvedContext.shaftId) ?? null
      : null;

  const sceneCamera =
    resolvedContext?.kind === 'camera'
      ? sceneState.cameras.find((c) => c.id === resolvedContext.cameraId) ?? null
      : null;

  const characters = useMemo(
    () => sceneState.items.filter((i) => i.kind === 'character'),
    [sceneState.items]
  );

  const nonAudioTargets = useMemo(
    () => sceneState.items.filter((i) => i.kind !== 'audio'),
    [sceneState.items]
  );

  const previewTargetForMotion = useMemo<StoryAssetPreviewTarget>(() => {
    if (activeCharacter?.actorTarget) {
      return {
        kind: 'character',
        id: `motion_preview_${activeCharacter.id}`,
        name: activeCharacter.name,
        subtitle: 'Active Character',
        actorTarget: activeCharacter.actorTarget,
      };
    }
    return {
      kind: 'character',
      id: 'motion_preview_mannequin',
      name: 'Neutral Mannequin',
      subtitle: 'Studio Preview Rig',
      actorTarget: {
        kind: 'standardHumanoid',
        category: 'hero',
        label: 'Standard Humanoid',
      },
    };
  }, [activeCharacter]);

  const faceStudioActive =
    isFaceTabActive &&
    Boolean(activeCharacter) &&
    resolvedContext?.kind !== 'viseme' &&
    resolvedContext?.kind !== 'voiceStudio' &&
    resolvedContext?.kind !== 'skyAtmosphere' &&
    resolvedContext?.kind !== 'renderSettings';

  const contextHeaderLabel = useMemo((): { name: string; type: string } => {
    if (faceStudioActive) {
      return {
        name: selectedFaceRegion
          ? `${activeCharacter?.name ?? 'Character'} · ${FACE_REGION_META[selectedFaceRegion].label}`
          : activeCharacter?.name ?? 'Character Face',
        type: 'Face Rig',
      };
    }
    if (!resolvedContext) return { name: 'Nothing Selected', type: 'Ready' };
    switch (resolvedContext.kind) {
      case 'sceneItem':
        return {
          name: sceneItem?.name ?? 'Scene Item',
          type:
            sceneItem?.kind === 'character'
              ? 'Character'
              : sceneItem?.kind === 'fx'
              ? 'Particle FX'
              : sceneItem?.kind === 'audio'
              ? 'Audio'
              : 'Prop',
        };
      case 'light':
        return { name: sceneLight?.name ?? 'Light', type: 'Light' };
      case 'lightShaft':
        return { name: sceneLightShaft?.name ?? 'Light Shaft', type: 'Light Shaft' };
      case 'camera':
        return { name: sceneCamera?.name ?? 'Camera', type: 'Camera' };
      case 'asset':
        return {
          name: resolvedContext.asset.name,
          type:
            resolvedContext.asset.kind === 'animation'
              ? `${resolvedContext.asset.formatBadge} Animation`
              : resolvedContext.asset.kind === 'fx'
              ? 'Particle FX Preview'
              : 'Asset Preview',
        };
      case 'motionPreset':
        return { name: resolvedContext.preset.label, type: 'Motion Clip' };
      case 'viseme': {
        const vDef = STORY_VISEME_CHART.find((v) => v.id === resolvedContext.visemeId);
        return { name: vDef?.label ?? 'Mouth Shape', type: 'Phoneme / Viseme' };
      }
      case 'voiceStudio': {
        const target = sceneState.items.find((i) => i.id === resolvedContext.characterId) ?? activeCharacter;
        const modeLabel =
          resolvedContext.mode === 'record'
            ? 'Record Voice'
            : resolvedContext.mode === 'upload'
            ? 'Upload Voice'
            : 'Google Gemini TTS';
        return { name: target?.name ?? 'Character Voice', type: modeLabel };
      }
      case 'puppetPart': {
        const pDef = STORY_PUPPET_PARTS.find((p) => p.id === resolvedContext.part);
        return { name: pDef?.label ?? 'Joint', type: 'Puppet Rig' };
      }
      case 'motionClip': {
        const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
        const step = item?.motionChain?.find((s) => s.id === resolvedContext.stepId);
        return { name: step?.label ?? 'Motion Clip', type: 'Timeline Clip' };
      }
      case 'keyframe': {
        const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
        return { name: item?.name ?? 'Keyframe', type: 'Keyframe' };
      }
      case 'cameraLookCue': {
        const cue = (sceneState.cameraLookCues ?? []).find((c) => c.id === resolvedContext.cueId);
        return { name: cue?.label ?? 'Cue Marker', type: cue?.kind === 'look' ? 'Look Cue' : 'Cam Cut' };
      }
      case 'beat': {
        const beat = (sceneState.beats ?? []).find((b) => b.id === resolvedContext.beatId);
        return { name: beat?.name ?? 'Story Beat', type: 'Story Beat' };
      }
      case 'animLayer': {
        const item = sceneState.items.find((i) => i.id === resolvedContext.itemId);
        const layer = item
          ? getNormalizedItemLayers(item).find((l) => l.id === resolvedContext.layerId)
          : undefined;
        return { name: layer?.name ?? 'Layer', type: 'Anim Layer' };
      }
      case 'storyboardShot': {
        const shot = storyboardShots.find((s) => s.id === resolvedContext.shotId);
        return { name: shot?.title ?? 'Shot', type: 'Storyboard' };
      }
      case 'springBoneChain': {
        const targetChar = sceneState.items.find((i) => i.id === resolvedContext.itemId);
        const chain = targetChar?.springBoneChains?.find((c) => c.id === resolvedContext.chainId);
        return { name: chain?.name ?? 'Spring Chain', type: 'Spring Bone' };
      }
      case 'skyAtmosphere':
        return { name: 'Sky & Atmosphere', type: 'Environment' };
      case 'renderSettings':
        return { name: 'Render Studio', type: 'Cinema Render' };
      default:
        return { name: 'Properties', type: 'Inspector' };
    }
  }, [faceStudioActive, selectedFaceRegion, activeCharacter?.name, resolvedContext, sceneItem, sceneLight, sceneLightShaft, sceneCamera, sceneState.items, sceneState.cameraLookCues, sceneState.beats, storyboardShots]);

  return (
    <aside
      aria-label="MODIFY Inspector Panel"
      className={`relative w-full lg:w-80 xl:w-[340px] shrink-0 min-h-0 flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      {/* Clean Contextual MODIFY Header */}
      <div className="px-3.5 py-2.5 border-b-2 border-[#365B43] bg-[#C8DEC4]/85 dark:bg-[#0D1A12] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-900 dark:text-[#F3C454]">
            <SlidersHorizontal size={12} />
            <span>MODIFY · {contextHeaderLabel.type}</span>
          </div>
          <div className="text-xs font-extrabold truncate text-slate-900 dark:text-white mt-0.5">
            {contextHeaderLabel.name}
          </div>
        </div>
        {selectedIds.length > 1 && resolvedContext?.kind === 'sceneItem' && (
          <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3] shrink-0">
            {selectedIds.length} selected
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3 space-y-3">
        {faceStudioActive && activeCharacter ? (
          <StoryRightFaceStudio
            sceneItem={activeCharacter}
            playhead={playhead}
            sceneDuration={sceneState.duration}
            selectedFaceRegion={selectedFaceRegion}
            isExpressionPresetMode={isExpressionPresetMode}
            customExpressionOverrides={sceneState.customExpressionOverrides}
            headPuppet={headPuppet}
            onChangeHeadPuppet={onChangeHeadPuppet}
            onToggleRecordHeadPuppet={onToggleRecordHeadPuppet}
            onClearHeadPuppetLayer={onClearHeadPuppetLayer}
            liveFaceCamOpen={liveFaceCamOpen}
            liveFaceCaptureRef={liveFaceCaptureRef}
            liveFaceTuning={liveFaceTuning}
            liveFaceCalibration={liveFaceCalibration}
            onChangeLiveFaceTuning={onChangeLiveFaceTuning}
            onChangeLiveFaceCalibration={onChangeLiveFaceCalibration}
            onOpenLiveFaceCam={onOpenLiveFaceCam}
            onRecenterLiveFaceHead={onRecenterLiveFaceHead}
            onToggleLiveFaceCam={onToggleLiveFaceCam}
            onClearLiveFaceCamLayer={onClearLiveFaceCamLayer}
            onSelectFaceRegion={onSelectFaceRegion}
            onExitExpressionPresetMode={onExitExpressionPresetMode}
            onUpdateSceneItem={onUpdateSceneItem}
            onKeyFaceExpression={onKeyFaceExpression}
            onSaveExpressionOverride={onSaveExpressionOverride}
          />
        ) : (
          <>
            {!resolvedContext && (
              <div className="p-3.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs text-slate-700 dark:text-[#9CB0A3] leading-relaxed">
                Select any item in <span className="font-bold text-slate-900 dark:text-white">SCENE</span>,{' '}
                <span className="font-bold text-slate-900 dark:text-white">ASSETS</span>,{' '}
                <span className="font-bold text-slate-900 dark:text-white">ANIMATE</span>, or click directly inside the 3D viewport to edit its controls here.
              </div>
            )}

            {resolvedContext?.kind === 'sceneItem' && sceneItem && (
              <>
                <StoryRightSceneItemSection
                  sceneState={sceneState}
                  sceneItem={sceneItem}
                  playhead={playhead}
                  characters={characters}
                  nonAudioTargets={nonAudioTargets}
                  audioClips={audioClips}
                  smoothStrength={smoothStrength}
                  onChangeSmoothStrength={setSmoothStrength}
                  onUpdateSceneItem={onUpdateSceneItem}
                  onKeyAttachObject={onKeyAttachObject}
                  onDetachObjectAtPlayhead={onDetachObjectAtPlayhead}
                  onUpdateAttachmentOffset={onUpdateAttachmentOffset}
                  onDeleteAttachmentKey={onDeleteAttachmentKey}
                  onKeyItemTransform={onKeyItemTransform}
                  onJumpToTime={onJumpToTime}
                  onSelectCharacterExpression={onSelectCharacterExpression}
                  onResetFaceToNeutral={onResetFaceToNeutral}
                  onSelectPuppetPart={onSelectPuppetPart}
                  onUpdatePuppetJoint={onUpdatePuppetJoint}
                  onResetPuppetJoint={onResetPuppetJoint}
                  onUpdateHandPose={onUpdateHandPose}
                  onUpdateMotionStep={onUpdateMotionStep}
                  onBakePropPhysics={onBakePropPhysics}
                  onSmoothItemPath={onSmoothItemPath}
                  onDropItemToSurface={onDropItemToSurface}
                  onQuickWalkToTarget={onQuickWalkToTarget}
                  onQuickSitOnProp={onQuickSitOnProp}
                  onQuickConverseOverlay={onQuickConverseOverlay}
                  onOpenPinPathPlanner={onOpenPinPathPlanner}
                  inspectItemPbrChannels={inspectItemPbrChannels}
                  inspectItemPbrMaterials={inspectItemPbrMaterials}
                />
                {sceneItem.kind === 'character' &&
                  onAddLightShaftForCharacter &&
                  onUpdateLightShaft &&
                  onDeleteLightShaft && (
                    <StoryLightShaftSection
                      characterItem={sceneItem}
                      shafts={sceneState.lightShafts ?? []}
                      onAddShaftForCharacter={onAddLightShaftForCharacter}
                      onUpdateShaft={onUpdateLightShaft}
                      onDeleteShaft={onDeleteLightShaft}
                      onSelectShaft={onSelectLightShaft}
                    />
                  )}
              </>
            )}
          </>
        )}

        {!faceStudioActive && resolvedContext?.kind === 'motionPreset' && (
          <StoryRightMotionPresetSection
            store={store}
            preset={resolvedContext.preset}
            previewTargetForMotion={previewTargetForMotion}
            onAddAssetToScene={onAddAssetToScene}
            onApplyMotionToCharacter={onApplyMotionToCharacter}
            onAddMotionToChain={onAddMotionToChain}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'asset' && (
          resolvedContext.asset.kind === 'animation' ? (
            <StoryAnimationImportInspector
              store={store}
              preset={resolvedContext.asset.preset}
              formatBadge={resolvedContext.asset.formatBadge}
              sourceAssetId={resolvedContext.asset.sourceAssetId}
              characters={characters}
              activeCharacter={activeCharacter}
              previewState={storyAnimPreview}
              onChangePreviewState={(next) => onChangeStoryAnimPreview?.(next)}
              onRequestAutoGround={(charId, preset, cal) =>
                onRequestAutoGroundAnim?.(charId, preset, cal) ?? null
              }
              onCommitToTimeline={(charId, preset, cal, mask) =>
                onCommitAnimToTimeline?.(charId, preset, cal, mask)
              }
              onPresetSaved={(updated, badge, srcAssetId) =>
                onAnimPresetSaved?.(updated, badge, srcAssetId)
              }
              onPresetDeleted={onAnimPresetDeleted}
              onOpenMixer={onOpenMixer}
            />
          ) : (
            <StoryRightAssetPreviewSection
              store={store}
              previewAsset={resolvedContext.asset}
              onAddAssetToScene={onAddAssetToScene}
              onApplyBackdrop={onApplyBackdrop}
            />
          )
        )}

        {resolvedContext?.kind === 'voiceStudio' && (() => {
          const voiceChar =
            sceneState.items.find((i) => i.id === resolvedContext.characterId) ?? activeCharacter;
          if (!voiceChar || !onInsertSpeechClip) return null;
          return (
            <StoryRightVoiceStudio
              mode={resolvedContext.mode}
              character={voiceChar}
              playhead={playhead}
              sceneDuration={sceneState.duration}
              onChangeMode={(nextMode) => onOpenVoiceStudio?.(nextMode, voiceChar.id)}
              onCloseToFaceRig={() => onCloseVoiceStudio?.()}
              onUpdateCharacter={onUpdateSceneItem}
              onInsertSpeechClip={onInsertSpeechClip}
            />
          );
        })()}

        {resolvedContext?.kind === 'viseme' && (
          <StoryRightVisemeSection
            sceneState={sceneState}
            visemeId={resolvedContext.visemeId}
            activeCharacter={activeCharacter}
            timelinePhonemeRef={
              resolvedContext.speechClipId &&
              resolvedContext.wordId &&
              resolvedContext.chipId &&
              resolvedContext.characterId
                ? {
                    characterId: resolvedContext.characterId,
                    speechClipId: resolvedContext.speechClipId,
                    wordId: resolvedContext.wordId,
                    chipId: resolvedContext.chipId,
                  }
                : null
            }
            onUpdateVisemeOverride={onUpdateVisemeOverride}
            onResetVisemeOverride={onResetVisemeOverride}
            onChangeVisemeStrength={onChangeVisemeStrength}
            onSaveVisemeOverride={onSaveVisemeOverride}
            onUpdateTimelineChipPhoneme={onUpdateTimelineChipPhoneme}
            onUpdateTimelineChipShape={onUpdateTimelineChipShape}
            onResetTimelineChipShape={onResetTimelineChipShape}
            onSplitTimelineChip={onSplitTimelineChip}
            onDeleteTimelineChip={onDeleteTimelineChip}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'puppetPart' && (
          <StoryRightPuppetPartSection
            sceneState={sceneState}
            itemId={resolvedContext.itemId}
            part={resolvedContext.part}
            activeCharacter={activeCharacter}
            onUpdateSceneItem={onUpdateSceneItem}
            onSelectPuppetPart={onSelectPuppetPart}
            onUpdatePuppetJoint={onUpdatePuppetJoint}
            onResetPuppetJoint={onResetPuppetJoint}
            onUpdateHandPose={onUpdateHandPose}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'light' && sceneLight && (
          <StoryRightLightSection
            sceneLight={sceneLight}
            characterItems={characters}
            soloLightId={sceneState.look.soloLightId ?? null}
            onToggleSoloLight={
              onUpdateLook
                ? (lightId) =>
                    onUpdateLook({
                      soloLightId:
                        sceneState.look.soloLightId === lightId ? null : lightId,
                    })
                : undefined
            }
            onUpdateLight={onUpdateLight}
          />
        )}

        {!faceStudioActive &&
          resolvedContext?.kind === 'lightShaft' &&
          sceneLightShaft &&
          onUpdateLightShaft &&
          onDeleteLightShaft &&
          onStartDrawLightShaft &&
          onCancelDrawLightShaft && (
            <StoryRightLightShaftInspector
              shaft={sceneLightShaft}
              characterItems={characters}
              shaftDrawState={shaftDrawState}
              shaftHandleMode={shaftHandleMode}
              onChangeShaftHandleMode={(mode) => onChangeShaftHandleMode?.(mode)}
              onEnsureMoveTool={() => {
                if (transformTool === 'select') {
                  onChangeTransformTool?.('move');
                }
              }}
              onUpdateShaft={onUpdateLightShaft}
              onDeleteShaft={onDeleteLightShaft}
              onStartDrawShaft={onStartDrawLightShaft}
              onCancelDrawShaft={onCancelDrawLightShaft}
            />
          )}

        {!faceStudioActive && resolvedContext?.kind === 'camera' && sceneCamera && (
          <StoryRightCameraSection
            sceneState={sceneState}
            sceneCamera={sceneCamera}
            nonAudioTargets={nonAudioTargets}
            onUpdateCamera={onUpdateCamera}
            onSwitchToCamera={onSwitchToCamera}
            onMatchCameraToCurrentView={onMatchCameraToCurrentView}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'motionClip' && (
          <StoryRightMotionClipSection
            sceneState={sceneState}
            itemId={resolvedContext.itemId}
            stepId={resolvedContext.stepId}
            playhead={playhead}
            store={store}
            onUpdateMotionStep={onUpdateMotionStep}
            onSplitMotionStep={onSplitMotionStep}
            onDuplicateMotionStep={onDuplicateMotionStep}
            onDeleteMotionStep={onDeleteMotionStep}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'keyframe' && (
          <StoryRightKeyframeSection
            sceneState={sceneState}
            itemId={resolvedContext.itemId}
            keyframeId={resolvedContext.keyframeId}
            onUpdateKeyframe={onUpdateKeyframe}
            onJumpToTime={onJumpToTime}
            onDuplicateKeyframe={onDuplicateKeyframe}
            onDeleteKeyframe={onDeleteKeyframe}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'cameraLookCue' && (
          <StoryRightCameraLookCueSection
            sceneState={sceneState}
            cueId={resolvedContext.cueId}
            onUpdateCameraLookCue={onUpdateCameraLookCue}
            onUpdateCameraCueFromLive={onUpdateCameraCueFromLive}
            onDeleteCameraLookCue={onDeleteCameraLookCue}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'beat' && (
          <StoryRightBeatSection
            sceneState={sceneState}
            beatId={resolvedContext.beatId}
            onUpdateBeat={onUpdateBeat}
            onJumpToBeat={onJumpToBeat}
            onDeleteBeat={onDeleteBeat}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'animLayer' && (
          <StoryRightAnimLayerSection
            sceneState={sceneState}
            itemId={resolvedContext.itemId}
            layerId={resolvedContext.layerId}
            onUpdateAnimLayer={onUpdateAnimLayer}
            onSelectAnimLayer={onSelectAnimLayer}
          />
        )}

        {!faceStudioActive && resolvedContext?.kind === 'storyboardShot' && (() => {
          const shot = storyboardShots.find((s) => s.id === resolvedContext.shotId);
          if (!shot || !onUpdateStoryboardShot || !onTogglePreviewStoryboardShot || !onCaptureStoryboardShotThumb) {
            return null;
          }
          return (
            <StoryRightStoryboardShotSection
              sceneState={sceneState}
              shot={shot}
              allShots={storyboardShots}
              characters={characters}
              isPreviewingShot={isPreviewingStoryboardShot}
              loopPreviewShot={loopStoryboardShotPreview}
              onToggleLoopPreviewShot={onToggleLoopStoryboardShotPreview}
              onTogglePreviewShot={onTogglePreviewStoryboardShot}
              onCaptureShotThumb={onCaptureStoryboardShotThumb}
              onUpdateShot={onUpdateStoryboardShot}
              onAddShotToTimeline={onAddStoryboardShotToTimeline}
              previewShotProgress={previewShotProgress}
              onPreviewShotProgressChange={onPreviewShotProgressChange}
              transformTool={transformTool}
              onChangeTransformTool={onChangeTransformTool}
              onOpenPinPathPlanner={onOpenPinPathPlanner}
              coreMotionBindings={store.currentProject?.coreMotionBindings}
              customMotionLibrary={store.currentProject?.customMotionLibrary}
              onOpenFullVisualBrowser={onOpenFullVisualBrowser}
            />
          );
        })()}
        {!faceStudioActive && resolvedContext?.kind === 'springBoneChain' && (() => {
          const targetChar = sceneState.items.find((i) => i.id === resolvedContext.itemId);
          const chain = targetChar?.springBoneChains?.find((c) => c.id === resolvedContext.chainId);
          if (!targetChar || !chain || !onUpdateSpringBoneChain || !onDeleteSpringBoneChain) {
            return null;
          }
          return (
            <SpringBoneModifyInspector
              characterName={targetChar.name}
              chain={chain}
              selectedJointIndex={selectedSpringJointIndex}
              onSelectJointIndex={onSelectSpringBoneJoint}
              onUpdateChain={(patch) => onUpdateSpringBoneChain(targetChar.id, chain.id, patch)}
              onResetRestPose={() => onResetSpringBoneChain?.(targetChar.id, chain.id)}
              onDeleteChain={() => onDeleteSpringBoneChain(targetChar.id, chain.id)}
              onDoneEditing={onDoneEditingSpringBone}
            />
          );
        })()}
        {!faceStudioActive &&
          resolvedContext?.kind === 'skyAtmosphere' &&
          onUpdateLook && (
            <StoryRightSkyAtmosphereSection
              sceneState={sceneState}
              onUpdateLook={onUpdateLook}
              onOpenCinemaRender={onOpenCinemaRender}
            />
          )}
        {!faceStudioActive &&
          resolvedContext?.kind === 'renderSettings' &&
          onUpdateLook &&
          onApplyCinemaPreset && (
            <StoryRightRenderSection
              sceneState={sceneState}
              onUpdateLook={onUpdateLook}
              onApplyCinemaPreset={onApplyCinemaPreset}
              renderExportSettings={renderExportSettings}
              stillPreview={stillPreview}
              isRenderingStill={isRenderingStill}
              renderProgress={renderProgress}
              renderResult={renderResult}
              renderError={renderError}
              onUpdateRenderExportSettings={onUpdateRenderExportSettings}
              onPreviewStill={onPreviewStill}
              onClearStillPreview={onClearStillPreview}
              onStartVideoRender={onStartVideoRender}
              onCancelVideoRender={onCancelVideoRender}
              onClearRenderResult={onClearRenderResult}
            />
          )}
      </div>

      {mixerTarget && onCloseMixer && onBakeMixedMotion && onChangeStoryMixPreview && (
        <StoryMotionMixerPanel
          store={store}
          initialSlotA={mixerTarget}
          externalSlotB={mixerExternalSlotB}
          catalog={mixerCatalog}
          characters={characters}
          activeCharacter={activeCharacter}
          mixPreview={storyMixPreview}
          onChangeMixPreview={onChangeStoryMixPreview}
          isPickingSlotB={isPickingMixSlotB}
          onTogglePickSlotB={(picking) => onTogglePickMixSlotB?.(picking)}
          onBakeMixedMotion={onBakeMixedMotion}
          onSavedMixedMotion={(saved) => onSavedMixedMotion?.(saved)}
          onAddMixedToTimeline={(charId, saved) => onAddMixedToTimeline?.(charId, saved)}
          onClose={onCloseMixer}
        />
      )}
    </aside>
  );
};
