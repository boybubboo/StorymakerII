import React, { useMemo, useState } from 'react';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  AudioClipMeta,
  CustomMotionPreset,
  StoryAnimationFormatBadge,
  StoryAnimationLayer,
  StoryAttachJoint,
  StoryBeatMarker,
  StoryHandPose,
  StoryLeftTab,
  StoryLookSettings,
  StoryPinPathPlan,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySavedSetPreset,
  StorySceneItem,
  StorySceneState,
  StoryStoryboardDraft,
  StoryTransformTool,
  StoryVoiceSourceKind,
} from '../../types/maker';
import { StoryLayersPanel } from './StoryLayersPanel';
import { BASE_LAYER_ID } from './storyLayerCurveHelpers';
import { useAudioLibrary } from '../../utils/audio/useAudioLibrary';
import { analyzeUploadedAudio, saveAudioRecord } from '../../utils/audio/audioVault';
import { uid } from '../../utils/terrain';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import type {
  StoryAssetPreviewTarget,
  StoryCameraFramingPreset,
  StoryModifyContext,
  StoryMotionPresetDef,
} from './storyHelpers';
import type { AssetCategoryTab } from './leftPanel/StoryLeftShared';
import { StoryLeftSceneTab } from './leftPanel/StoryLeftSceneTab';
import { StoryLeftAssetsTab } from './leftPanel/StoryLeftAssetsTab';
import { StoryLeftAnimateTab, type StoryAnimateSubTab } from './leftPanel/StoryLeftAnimateTab';
import type { StoryFaceRegion } from './leftPanel/StoryFaceMannequinPicker';
import type { CharacterPinMetrics, TargetPropBounds } from './storyPinPathPlanner';
import { StoryLeftLookTab } from './leftPanel/StoryLeftLookTab';
import { StoryLeftStoryboardTab } from './leftPanel/StoryLeftStoryboardTab';
import { useStoryToolHelp } from './StoryToolHelpContext';
import type { StoryHelpId } from './storyToolHelp';

interface StoryLeftPanelProps {
  store: MakerStore;
  activeTab: StoryLeftTab;
  onChangeTab: (tab: StoryLeftTab) => void;
  sceneState: StorySceneState;
  selectedIds: string[];
  modifyContext: StoryModifyContext;
  activeCharacter: StorySceneItem | null;
  transformTool: StoryTransformTool;
  onSelectTransformTool: (tool: StoryTransformTool) => void;
  onSelectAndFocus: (
    id: string,
    kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera',
    shouldFocus?: boolean
  ) => void;
  onToggleVisibility: (id: string, kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera') => void;
  onToggleShowCameraIcons?: () => void;
  onToggleShowLightIcons?: () => void;
  onToggleLock: (id: string, kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera') => void;
  onDeleteSceneEntity: (id: string, kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera') => void;
  onAttachPropToParent: (
    propId: string,
    parentItemId: string | null,
    attachJoint?: StoryAttachJoint
  ) => void;
  onAddLight: (kind?: 'directional' | 'point') => void;
  onAddLightShaft?: () => void;
  onAddCamera: () => void;
  onSwitchToCamera: (camId: string) => void;
  switchLiveOnAdd?: boolean;
  onToggleSwitchLiveOnAdd?: () => void;
  onSelectAsset: (asset: StoryAssetPreviewTarget) => void;
  onAddAssetToScene: (asset: StoryAssetPreviewTarget, position?: [number, number, number]) => void;
  onStartDragAsset: (asset: StoryAssetPreviewTarget) => void;
  onSelectMotionPreset: (preset: StoryMotionPresetDef) => void;
  onReorderMotionChain: (fromIdx: number, toIdx: number) => void;
  onRemoveMotionChainStep: (stepId: string) => void;
  onToggleMotionChainLoop: () => void;
  isPlayingChain: boolean;
  onTogglePlayMotionChain: () => void;
  onSelectExpression: (expressionId: string) => void;
  onSelectViseme: (visemeId: string) => void;
  isExpressionPresetMode?: boolean;
  onTurnExpressionOff?: () => void;
  selectedFaceRegion?: StoryFaceRegion | null;
  onSelectFaceRegion?: (region: StoryFaceRegion) => void;
  onOpenVoiceStudio?: (mode: StoryVoiceSourceKind, charId: string) => void;
  onOpenRigFaceStudio?: (section: 'rig' | 'voice', charId?: string) => void;
  onChangeDialogueText: (text: string) => void;
  onChangeSpeechAudioClip: (clipId: string) => void;
  onPreviewSpeech: () => void;
  isSpeakingPreview: boolean;
  onSelectPuppetPart: (part: StoryPuppetPartId | null) => void;
  onTogglePuppetMode: () => void;
  onTogglePuppetSymmetry: () => void;
  onToggleKeepFeetPlanted: () => void;
  onToggleAutoBalance: () => void;
  onResetPuppetPose: () => void;
  onUpdatePuppetJoint?: (
    charId: string,
    partId: StoryPuppetPartId,
    pose: Partial<StoryPuppetJointPose>,
    mirrorOpposite?: boolean
  ) => void;
  onResetPuppetJoint?: (charId: string, partId: StoryPuppetPartId) => void;
  onUpdateHandPose?: (
    charId: string,
    side: 'left' | 'right',
    pose: Partial<StoryHandPose>,
    mirrorOpposite?: boolean
  ) => void;
  onApplyLookPreset: (presetId: string) => void;
  onUpdateLook: (patch: Partial<StoryLookSettings>) => void;
  onUpdateLight?: (id: string, patch: Partial<import('../../types/maker').StoryLightItem>) => void;
  onApplySunPreset?: (azimuthDeg: number, elevationDeg: number) => void;
  onApplyCameraFraming: (preset: StoryCameraFramingPreset) => void;
  onChangeActiveFov: (fov: number) => void;
  activeViewportFov: number;
  onAddBeatAtPlayhead: () => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onSelectBeat: (beatId: string) => void;
  onSelectAnimLayer: (itemId: string, layerId: string) => void;
  onAddAnimLayer: (itemId: string) => void;
  onDuplicateAnimLayer: (itemId: string, layerId: string) => void;
  onMergeAnimLayerDown: (itemId: string, layerId: string) => void;
  onFlattenAllAnimLayers: (itemId: string) => void;
  onDeleteAnimLayer: (itemId: string, layerId: string) => void;
  onUpdateAnimLayer: (itemId: string, layerId: string, patch: Partial<StoryAnimationLayer>) => void;
  onReorderAnimLayers: (itemId: string, fromUpperIdx: number, toUpperIdx: number) => void;
  savedSets?: StorySavedSetPreset[];
  onSaveStorySet?: (name: string) => void;
  onLoadStorySet?: (setId: string, clearAnimation?: boolean) => void;
  onDeleteStorySet?: (setId: string) => void;
  onResetAnimationKeepSet?: () => void;
  animateSubTab?: StoryAnimateSubTab;
  onChangeAnimateSubTab?: (sub: StoryAnimateSubTab) => void;
  pinClickMode?: 'none' | 'placeRed' | 'addWaypoint';
  selectedPinTarget?: 'none' | 'green' | 'red';
  onSelectPinTarget?: (target: 'none' | 'green' | 'red') => void;
  onInitOrUpdatePinPlan?: (charId: string, patch?: Partial<StoryPinPathPlan>) => void;
  onDeletePinPlan?: (charId: string) => void;
  onSetPinClickMode?: (mode: 'none' | 'placeRed' | 'addWaypoint') => void;
  onSnapRedToPropTop?: (charId: string, propId: string) => void;
  onMatchRedFrontToCamera?: (charId: string) => void;
  onProcessPinPath?: (charId: string) => void;
  onPreviewSeatContact?: (charId: string) => void;
  measureCharacterPinMetrics?: (charId: string) => CharacterPinMetrics;
  measureItemBounds?: (itemId: string) => TargetPropBounds | null;
  getSurfaceHeightBelow?: (x: number, z: number, startY?: number, excludeId?: string) => number;
  storyboardDraft?: StoryStoryboardDraft;
  selectedStoryboardShotId?: string | null;
  onUpdateStoryboardDraft?: (next: StoryStoryboardDraft) => void;
  onSelectStoryboardShot?: (shotId: string) => void;
  onAndActionStoryboard?: () => void;
  autoStageOnGenerate?: boolean;
  onToggleAutoStageOnGenerate?: () => void;
  onFocusCamLookTimeline?: () => void;
  onOpenMotionChart?: () => void;
  onOpenFullVisualBrowser?: () => void;
  springBoneDrawMode?: boolean;
  springBoneDrawSegments?: number;
  onChangeSpringBoneDrawSegments?: (segments: number) => void;
  onToggleSpringBoneDrawMode?: () => void;
  onSelectSpringBoneChain?: (charId: string, chainId: string) => void;
  onToggleSpringBoneVisibility?: (charId: string, chainId: string) => void;
  onDeleteSpringBoneChain?: (charId: string, chainId: string) => void;
  onCloseSpringBonesSection?: () => void;
  isPickingMixSlotB?: boolean;
  onPickAnimForMixSlotB?: (
    preset: CustomMotionPreset,
    formatBadge: StoryAnimationFormatBadge,
    sourceAssetId?: string
  ) => void;
  onOpenSkyAtmosphere?: () => void;
}

const LEFT_TABS: { id: StoryLeftTab; label: string; helpId: StoryHelpId }[] = [
  { id: 'scene', label: 'SCENE', helpId: 'tabScene' },
  { id: 'assets', label: 'ASSETS', helpId: 'tabAssets' },
  { id: 'animate', label: 'ANIMATE', helpId: 'tabAnimate' },
  { id: 'layers', label: 'LAYERS', helpId: 'tabLayers' },
  { id: 'look', label: 'LOOK', helpId: 'tabLook' },
  { id: 'storyboard', label: 'BOARD', helpId: 'tabBoard' },
];

export const StoryLeftPanel: React.FC<StoryLeftPanelProps> = ({
  store,
  activeTab,
  onChangeTab,
  sceneState,
  selectedIds,
  modifyContext,
  activeCharacter,
  transformTool: _transformTool,
  onSelectTransformTool: _onSelectTransformTool,
  onSelectAndFocus,
  onToggleVisibility,
  onToggleShowCameraIcons,
  onToggleShowLightIcons,
  onToggleLock,
  onDeleteSceneEntity,
  onAttachPropToParent,
  onAddLight,
  onAddLightShaft,
  onAddCamera,
  onSwitchToCamera,
  switchLiveOnAdd = false,
  onToggleSwitchLiveOnAdd,
  onSelectAsset,
  onAddAssetToScene,
  onStartDragAsset,
  onSelectMotionPreset,
  onReorderMotionChain,
  onRemoveMotionChainStep,
  onToggleMotionChainLoop,
  isPlayingChain,
  onTogglePlayMotionChain,
  onSelectExpression,
  onSelectViseme,
  isExpressionPresetMode,
  onTurnExpressionOff,
  selectedFaceRegion,
  onSelectFaceRegion,
  onOpenVoiceStudio,
  onOpenRigFaceStudio,
  onChangeDialogueText,
  onChangeSpeechAudioClip,
  onPreviewSpeech,
  isSpeakingPreview,
  onSelectPuppetPart,
  onTogglePuppetMode,
  onTogglePuppetSymmetry,
  onToggleKeepFeetPlanted,
  onToggleAutoBalance,
  onResetPuppetPose,
  onUpdatePuppetJoint,
  onResetPuppetJoint,
  onUpdateHandPose: _onUpdateHandPose,
  onApplyLookPreset,
  onUpdateLook,
  onUpdateLight,
  onApplySunPreset,
  onApplyCameraFraming,
  onChangeActiveFov,
  activeViewportFov,
  onAddBeatAtPlayhead,
  onJumpToBeat,
  onSelectBeat,
  onSelectAnimLayer,
  onAddAnimLayer,
  onDuplicateAnimLayer,
  onMergeAnimLayerDown,
  onFlattenAllAnimLayers,
  onDeleteAnimLayer,
  onUpdateAnimLayer,
  onReorderAnimLayers,
  savedSets,
  onSaveStorySet,
  onLoadStorySet,
  onDeleteStorySet,
  onResetAnimationKeepSet,
  animateSubTab,
  onChangeAnimateSubTab,
  pinClickMode,
  selectedPinTarget,
  onSelectPinTarget,
  onInitOrUpdatePinPlan,
  onDeletePinPlan,
  onSetPinClickMode,
  onSnapRedToPropTop,
  onMatchRedFrontToCamera,
  onProcessPinPath,
  onPreviewSeatContact,
  measureCharacterPinMetrics,
  measureItemBounds,
  getSurfaceHeightBelow,
  storyboardDraft,
  selectedStoryboardShotId = null,
  onUpdateStoryboardDraft,
  onSelectStoryboardShot,
  onAndActionStoryboard,
  autoStageOnGenerate = true,
  onToggleAutoStageOnGenerate,
  onFocusCamLookTimeline,
  onOpenMotionChart,
  onOpenFullVisualBrowser,
  springBoneDrawMode,
  springBoneDrawSegments,
  onChangeSpringBoneDrawSegments,
  onToggleSpringBoneDrawMode,
  onSelectSpringBoneChain,
  onToggleSpringBoneVisibility,
  onDeleteSpringBoneChain,
  onCloseSpringBonesSection,
  isPickingMixSlotB = false,
  onPickAnimForMixSlotB,
  onOpenSkyAtmosphere,
}) => {
  const { hoverBind } = useStoryToolHelp();
  const { clips: audioClips } = useAudioLibrary();
  const [assetTab, setAssetTab] = useState<AssetCategoryTab>('all');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const handleImportFiles = async (files: FileList | null, tieToSpeech = false) => {
    if (!files || files.length === 0) return;
    setImportStatus('Importing...');
    try {
      for (const file of Array.from(files)) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.zip')) {
          const meta = await store.importSavedCharacterZip(file, { replaceExisting: true });
          setImportStatus(`Loaded ${meta.name} (character package)`);
        } else if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
          const isCharHint = /char|hero|human|avatar|rig|person|npc/i.test(lower);
          const meta = await store.uploadCustomGlb(file, isCharHint ? 'character' : 'prop');
          setImportStatus(`Imported ${meta.name}`);
        } else if (/\.(mp3|wav|ogg|m4a|webm)$/i.test(lower) || file.type.startsWith('audio/')) {
          const buf = await file.arrayBuffer();
          const info = await analyzeUploadedAudio(buf, file.type || 'audio/mpeg');
          const clipId = `audio_${uid()}`;
          const meta: AudioClipMeta = {
            id: clipId,
            name: file.name.replace(/\.[^.]+$/, ''),
            kind: 'sfx',
            category: 'custom',
            source: 'uploaded',
            mimeType: file.type || 'audio/mpeg',
            byteSize: buf.byteLength,
            durationSec: info.durationSec || 1.5,
            loop: false,
            waveformPeaks: info.peaks,
            createdAt: new Date().toISOString(),
          };
          await saveAudioRecord(meta, buf, true);
          if (tieToSpeech) {
            onChangeSpeechAudioClip(clipId);
          }
          setImportStatus(`Imported ${meta.name}`);
        } else {
          setImportStatus('Unsupported file. Use .character.zip, .glb, .gltf, .mp3, .wav, or .ogg.');
        }
      }
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const layerTargetItem = useMemo(() => {
    const picked = selectedIds
      .map((id) => sceneState.items.find((i) => i.id === id))
      .find((i) => i && i.kind !== 'audio');
    return picked ?? activeCharacter ?? null;
  }, [selectedIds, sceneState.items, activeCharacter]);

  return (
    <aside
      aria-label="Story Left Studio Dock"
      data-ai-dock-anchor="left-panel"
      className={`w-full lg:w-[310px] xl:w-[336px] shrink-0 min-h-0 flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      {/* 6 Top-Level Tabs: SCENE, ASSETS, ANIMATE, LAYERS, LOOK, BOARD */}
      <div className="shrink-0 p-1.5 bg-[#D3E3D0] dark:bg-[#0F1C14] border-b-2 border-[#365B43] grid grid-cols-6 gap-1">
        {LEFT_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              {...hoverBind(tab.helpId)}
              className={`py-2 px-0.5 rounded-xl text-[10px] font-black tracking-wide uppercase text-center whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3 space-y-4">
        {activeTab === 'scene' && (
          <StoryLeftSceneTab
            sceneState={sceneState}
            selectedIds={selectedIds}
            modifyContext={modifyContext}
            onChangeTab={onChangeTab}
            onChangeAssetTab={setAssetTab}
            onSelectAndFocus={onSelectAndFocus}
            onToggleVisibility={onToggleVisibility}
            onToggleShowCameraIcons={onToggleShowCameraIcons}
            onToggleShowLightIcons={onToggleShowLightIcons}
            onToggleLock={onToggleLock}
            onDeleteSceneEntity={onDeleteSceneEntity}
            onAttachPropToParent={onAttachPropToParent}
            onAddLight={onAddLight}
            onAddLightShaft={onAddLightShaft}
            onAddCamera={onAddCamera}
            onSwitchToCamera={onSwitchToCamera}
            switchLiveOnAdd={switchLiveOnAdd}
            onToggleSwitchLiveOnAdd={onToggleSwitchLiveOnAdd}
            onAddBeatAtPlayhead={onAddBeatAtPlayhead}
            onJumpToBeat={onJumpToBeat}
            onSelectBeat={onSelectBeat}
            savedSets={savedSets}
            onSaveStorySet={onSaveStorySet}
            onLoadStorySet={onLoadStorySet}
            onDeleteStorySet={onDeleteStorySet}
            onResetAnimationKeepSet={onResetAnimationKeepSet}
            onToggleSoloLight={(lightId) => {
              const turningOn = sceneState.look.soloLightId !== lightId;
              const target = sceneState.lights.find((l) => l.id === lightId);
              if (turningOn && target && !target.visible && onUpdateLight) {
                onUpdateLight(lightId, { visible: true });
              }
              onUpdateLook({
                soloLightId: turningOn ? lightId : null,
              });
            }}
          />
        )}

        {activeTab === 'assets' && (
          <StoryLeftAssetsTab
            store={store}
            audioClips={audioClips}
            activeCharacter={activeCharacter}
            assetTab={assetTab}
            onChangeAssetTab={setAssetTab}
            modifyContext={modifyContext}
            importStatus={importStatus}
            onImportFiles={handleImportFiles}
            onSelectAsset={onSelectAsset}
            onAddAssetToScene={onAddAssetToScene}
            onStartDragAsset={onStartDragAsset}
            isPickingMixSlotB={isPickingMixSlotB}
            onPickAnimForMixSlotB={onPickAnimForMixSlotB}
            onOpenFullVisualBrowser={onOpenFullVisualBrowser}
          />
        )}

        {activeTab === 'animate' && (
          <StoryLeftAnimateTab
            sceneState={sceneState}
            activeCharacter={activeCharacter}
            modifyContext={modifyContext}
            audioClips={audioClips}
            animateSubTab={animateSubTab}
            onChangeAnimateSubTab={onChangeAnimateSubTab}
            onImportFiles={handleImportFiles}
            onSelectMotionPreset={onSelectMotionPreset}
            onReorderMotionChain={onReorderMotionChain}
            onRemoveMotionChainStep={onRemoveMotionChainStep}
            onToggleMotionChainLoop={onToggleMotionChainLoop}
            isPlayingChain={isPlayingChain}
            onTogglePlayMotionChain={onTogglePlayMotionChain}
            onSelectExpression={onSelectExpression}
            onSelectViseme={onSelectViseme}
            isExpressionPresetMode={isExpressionPresetMode}
            onTurnExpressionOff={onTurnExpressionOff}
            selectedFaceRegion={selectedFaceRegion}
            onSelectFaceRegion={onSelectFaceRegion}
            onOpenVoiceStudio={onOpenVoiceStudio}
            onOpenRigFaceStudio={onOpenRigFaceStudio}
            onSelectCharacterForVoice={(charId) => onSelectAndFocus(charId, 'sceneItem', false)}
            onChangeDialogueText={onChangeDialogueText}
            onChangeSpeechAudioClip={onChangeSpeechAudioClip}
            onPreviewSpeech={onPreviewSpeech}
            isSpeakingPreview={isSpeakingPreview}
            onSelectPuppetPart={onSelectPuppetPart}
            onTogglePuppetMode={onTogglePuppetMode}
            onTogglePuppetSymmetry={onTogglePuppetSymmetry}
            onToggleKeepFeetPlanted={onToggleKeepFeetPlanted}
            onToggleAutoBalance={onToggleAutoBalance}
            onResetPuppetPose={onResetPuppetPose}
            onUpdatePuppetJoint={onUpdatePuppetJoint}
            onResetPuppetJoint={onResetPuppetJoint}
            pinClickMode={pinClickMode}
            selectedPinTarget={selectedPinTarget}
            onSelectPinTarget={onSelectPinTarget}
            onInitOrUpdatePinPlan={onInitOrUpdatePinPlan}
            onDeletePinPlan={onDeletePinPlan}
            onSetPinClickMode={onSetPinClickMode}
            onSnapRedToPropTop={onSnapRedToPropTop}
            onMatchRedFrontToCamera={onMatchRedFrontToCamera}
            onProcessPinPath={onProcessPinPath}
            onPreviewSeatContact={onPreviewSeatContact}
            measureCharacterPinMetrics={measureCharacterPinMetrics}
            measureItemBounds={measureItemBounds}
            getSurfaceHeightBelow={getSurfaceHeightBelow}
            springBoneDrawMode={springBoneDrawMode}
            springBoneDrawSegments={springBoneDrawSegments}
            onChangeSpringBoneDrawSegments={onChangeSpringBoneDrawSegments}
            onToggleSpringBoneDrawMode={onToggleSpringBoneDrawMode}
            onSelectSpringBoneChain={onSelectSpringBoneChain}
            onToggleSpringBoneVisibility={onToggleSpringBoneVisibility}
            onDeleteSpringBoneChain={onDeleteSpringBoneChain}
            onCloseSpringBonesSection={onCloseSpringBonesSection}
          />
        )}

        {activeTab === 'layers' && (
          <StoryLayersPanel
            targetItem={layerTargetItem}
            selectedLayerId={
              modifyContext?.kind === 'animLayer' &&
              modifyContext.itemId === layerTargetItem?.id
                ? modifyContext.layerId
                : layerTargetItem?.activeLayerId ?? BASE_LAYER_ID
            }
            onSelectLayer={onSelectAnimLayer}
            onAddLayer={onAddAnimLayer}
            onDuplicateLayer={onDuplicateAnimLayer}
            onMergeLayerDown={onMergeAnimLayerDown}
            onFlattenAllLayers={onFlattenAllAnimLayers}
            onDeleteLayer={onDeleteAnimLayer}
            onUpdateLayer={onUpdateAnimLayer}
            onReorderLayers={onReorderAnimLayers}
          />
        )}

        {activeTab === 'look' && (
          <StoryLeftLookTab
            sceneState={sceneState}
            activeViewportFov={activeViewportFov}
            isSkyAtmosphereOpen={modifyContext?.kind === 'skyAtmosphere'}
            onOpenSkyAtmosphere={onOpenSkyAtmosphere}
            onApplyLookPreset={onApplyLookPreset}
            onUpdateLook={onUpdateLook}
            onUpdateLight={onUpdateLight}
            onApplySunPreset={onApplySunPreset}
            onSelectLight={(id) => onSelectAndFocus(id, 'light')}
            onApplyCameraFraming={onApplyCameraFraming}
            onChangeActiveFov={onChangeActiveFov}
          />
        )}

        {activeTab === 'storyboard' && storyboardDraft && onUpdateStoryboardDraft && onSelectStoryboardShot && onAndActionStoryboard && (
          <StoryLeftStoryboardTab
            sceneState={sceneState}
            draft={storyboardDraft}
            selectedShotId={selectedStoryboardShotId}
            onUpdateDraft={onUpdateStoryboardDraft}
            onSelectShot={onSelectStoryboardShot}
            onAndAction={onAndActionStoryboard}
            autoStageOnGenerate={autoStageOnGenerate}
            onToggleAutoStageOnGenerate={onToggleAutoStageOnGenerate}
            onFocusCamLookTimeline={onFocusCamLookTimeline}
            coreMotionBindings={store.currentProject?.coreMotionBindings}
            customMotionLibrary={store.currentProject?.customMotionLibrary}
            onOpenMotionChart={onOpenMotionChart}
          />
        )}
      </div>
    </aside>
  );
};
