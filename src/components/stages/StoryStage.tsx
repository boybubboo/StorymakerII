import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Pause, Play, X } from 'lucide-react';
import {
  requestOpenContextualAiModal,
  useRegisterStudioAiBridge,
} from '../../ai/studioBridge';
import { sanitizeAndApplyStoryDirectorResult } from '../../ai/appliers/storyDirector';
import { isLocomotionSlot } from '../story/storyWalkGait';
import type { MakerStore } from '../../store/useMakerStore';
import {
  computeEnvelope,
  saveLibraryAsDefault,
  type DialogueWord,
  type MouthShape,
} from '../../three/animation/voiceDirector';
import {
  buildNativeStoryAnimationLibrary,
  inferMotionCategory,
} from '../../data/motionLibrary';
import { cloneStoryFxLayers } from '../../data/storyFxCatalog';
import {
  createDefaultLivingLife,
  createDefaultStoryLightShaft,
  createDefaultStoryLights,
  createDefaultStoryLook,
  createDefaultStoryScene,
  type CustomMotionPreset,
  type MotionImportCalibration,
  type MotionLibraryCategory,
  type MotionMixConfig,
  type StoryAnimationFormatBadge,
  type StoryAnimationLayer,
  type StoryAnimLayerMask,
  type StoryAttachJoint,
  type StoryAttachmentKeyframe,
  type StoryBeatMarker,
  type StoryCameraItem,
  type StoryCameraLookCue,
  type StoryCinemaPresetId,
  type StoryFps,
  type StoryHandPose,
  type StoryLeftTab,
  type StoryLightItem,
  type StoryLightShaft,
  type StoryLookSettings,
  type StoryMotionChainStep,
  type StoryPinPathPlan,
  type StoryPuppetJointPose,
  type StoryPuppetPartId,
  type StorySavedSetPreset,
  type StorySceneItem,
  type StorySceneKeyframe,
  type StorySceneState,
  type StorySpeechTrackClip,
  type StoryTransformTool,
  type StoryViewAngle,
  type StoryViewportStats,
  type StoryVoiceSourceKind,
} from '../../types/maker';
import { AudioEngine } from '../../utils/audio/audio';
import { upgradeDefaultStorySceneWithCharacter } from '../../utils/storage/bundledDefaultCharacter';
import { resolveStoryItemLinkedAssetId } from '../../utils/storySync';
import { uid } from '../../utils/terrain';
import { hasOpenWorldLandMass } from '../../utils/world/worldMap';
import { StoryLeftPanel } from '../story/StoryLeftPanel';
import {
  cloneSpringBoneChains,
  suggestSpringChainName,
  type AnchorBoneBinding,
} from '../story/springBones/SpringBoneManager';
import type { StoryAnimateSubTab } from '../story/leftPanel/StoryLeftAnimateTab';
import type { StoryFaceRegion } from '../story/leftPanel/StoryFaceMannequinPicker';
import type { HeadPuppetSettings } from '../story/rightPanel/StoryRightFaceStudio';
import type {
  RecordedLiveFaceFrame,
  RecordedLiveFaceVoice,
} from '../story/StoryLiveFaceCamOverlay';
import {
  loadLiveFaceCalibration,
  loadLiveFaceRigTuning,
  saveLiveFaceCalibration,
  saveLiveFaceRigTuning,
  type LiveFaceCalibrationProfile,
  type LiveFaceCaptureFrame,
  type LiveFaceRigTuning,
} from '../../three/facialRig/gnmFaceTracker';
import type { StoryAnimPreviewState } from '../story/rightPanel/StoryAnimationImportInspector';
import type {
  StoryMixPreviewState,
  StoryMotionMixerCatalogItem,
} from '../story/rightPanel/StoryMotionMixerPanel';
import { compileStoryboardToScene } from '../story/storyStoryboarder';
import { MotionBrowserPanel } from '../motion/MotionBrowserPanel';
import {
  inferUnifiedCoreCategory,
  mapCoreCategoryToLegacyCategory,
  sortMotionLibraryWithAi,
} from '../project/motionAiClassifier';
import { CoreMotionChartLoader } from '../project/CoreMotionChartLoader';
import {
  bakeSingleStoryboardShotToScene,
  compileStoryboardStateMachine,
  stageCharacterForFirstStoryboardShot,
} from '../story/storyStoryboardCompiler';
import {
  createDefaultPinPathPlan,
  synthesizePinPathAnimation,
} from '../story/storyPinPathPlanner';
import {
  regroundStoryItemsForWorldToggle,
  resolvePlantedWorldY,
  sampleStoryWorldGroundY,
  shiftStoryCamerasForWorldToggle,
  type StoryWorldBridgeItem,
} from '../story/storyTerrainGround';
import { StoryRightPanel } from '../story/StoryRightPanel';
import {
  StoryTimeline,
  type TimelineSelectionTarget,
} from '../story/StoryTimeline';
import {
  applyBatchDeleteTimelineTargets,
  applyBatchMoveTimelineTargets,
  applyPasteTimelineClipboard,
  clipboardItemCount,
  type StoryTimelineClipboard,
  type TimelineBatchMoveOrigin,
  type TimelineSelectableTarget,
} from '../story/storyTimelineClipboard';
import { StoryToolbar } from '../story/StoryToolbar';
import {
  StoryHoverHelpOverlay,
  StoryToolHelpProvider,
} from '../story/StoryToolHelpContext';
import {
  StoryViewport3D,
  type StoryViewportActions,
} from '../story/StoryViewport3D';
import {
  buildStoryExportFilename,
  createDefaultStoryRenderExport,
  downloadBlobUrl,
  getVideoBitrate,
  pickSupportedVideoMime,
  resolveExportRange,
  type StoryRenderExportSettings,
  type StoryRenderProgress,
  type StoryRenderResult,
  type StoryStillPreviewResult,
} from '../../three/story/storyCinemaExport';
import {
  bakePropPhysicsKeyframes,
  buildCharacterPhonemeLibrary,
  buildDialoguePerformanceTrack,
  clampNum,
  DEFAULT_HAND_POSE,
  EMPTY_PUPPET_JOINT_POSE,
  estimateDialogueDurationSec,
  evaluateDialoguePerformanceAtSec,
  evaluateItemAttachmentAtTime,
  formatFrameTimecode,
  getStoryCharacterVoiceKey,
  getStoryMotionPresetDefault,
  hasActiveCinemaPostEffects,
  resolveAnimationFormatBadge,
  resolveMotionChainSpans,
  resolveStoryCinemaSettings,
  smoothKeyframesPath,
  STORY_ATTACH_JOINTS,
  STORY_BACKDROPS,
  STORY_CINEMA_PRESETS,
  STORY_LOOK_PRESETS,
  STORY_MOTION_PRESETS,
  STORY_PUPPET_PARTS,
  type StoryAssetPreviewTarget,
  type StoryCameraFramingPreset,
  type StoryLightShaftHandleMode,
  type StoryModifyContext,
  type StoryMotionPresetDef,
} from '../story/storyHelpers';
import {
  bakeAllLayersToBase,
  BASE_LAYER_ID,
  commitLayerPatchToItem,
  createDefaultBaseLayerMeta,
  evaluateLayeredCharacterMotionAndFace,
  evaluateLayeredItemTransform,
  getActiveTargetLayer,
  getNormalizedItemLayers,
  mergeLayerDown,
} from '../story/storyLayerCurveHelpers';
import {
  buildVocalReactionsForClip,
  deleteSpeechPhonemeChip,
  generateVocalReactionKeyframes,
  playStoryAudioScrubGrain,
  splitSpeechPhonemeChip,
  stopAudioScrubGrain,
} from '../story/storySpeechEnhancements';

function normalizeStorySceneState(
  raw: StorySceneState | undefined,
  bundledDefaultCharacter?: import('../../types/maker').CustomAssetMeta | null
): StorySceneState {
  const defaultBase = createDefaultStoryScene();
  const base = bundledDefaultCharacter
    ? upgradeDefaultStorySceneWithCharacter(defaultBase, bundledDefaultCharacter)
    : defaultBase;
  if (!raw) return base;
  const normalized: StorySceneState = {
    ...base,
    ...raw,
    lights: raw.lights && raw.lights.length > 0 ? raw.lights : createDefaultStoryLights(),
    look: { ...createDefaultStoryLook(), ...(raw.look ?? {}) },
    cameras: raw.cameras ?? base.cameras,
    items: raw.items ?? base.items,
    fps: raw.fps ?? 30,
    autoKey: Boolean(raw.autoKey),
    timelineZoom: raw.timelineZoom ?? 1,
    smoothPathStrength: raw.smoothPathStrength ?? 0.35,
    cameraLookCues: raw.cameraLookCues ?? [],
    beats: raw.beats ?? base.beats ?? [],
    customVisemeOverrides: raw.customVisemeOverrides ?? {},
    pinPathPlans: raw.pinPathPlans ?? {},
  };
  return bundledDefaultCharacter
    ? upgradeDefaultStorySceneWithCharacter(normalized, bundledDefaultCharacter)
    : normalized;
}

export const StoryStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel, customAssets, bundledDefaultCharacterId } = store;

  const bundledDefaultCharacter = useMemo(
    () =>
      bundledDefaultCharacterId
        ? customAssets.find((a) => a.id === bundledDefaultCharacterId) ?? null
        : null,
    [bundledDefaultCharacterId, customAssets]
  );

  const sceneState: StorySceneState = useMemo(
    () => normalizeStorySceneState(currentProject?.storyScene, bundledDefaultCharacter),
    [currentProject?.storyScene, bundledDefaultCharacter]
  );

  const updateStoryScene = useCallback(
    (
      updater: (prev: StorySceneState) => StorySceneState,
      undoOpt:
        | boolean
        | {
            recordUndo?: boolean;
            label?: string;
            coalesceKey?: string;
            coalesceWindowMs?: number;
          } = true
    ) => {
      const label =
        typeof undoOpt === 'object' && undoOpt.label ? undoOpt.label : 'Story Scene Edit';
      store.updateProject(
        label,
        (p) => ({
          ...p,
          storyScene: updater(normalizeStorySceneState(p.storyScene, bundledDefaultCharacter)),
        }),
        undoOpt
      );
    },
    [store, bundledDefaultCharacter]
  );

  const [leftTab, setLeftTab] = useState<StoryLeftTab>('scene');
  const [animateSubTab, setAnimateSubTab] = useState<StoryAnimateSubTab>('mannequin');
  const [audioScrubEnabled, setAudioScrubEnabled] = useState<boolean>(true);
  const [pinClickMode, setPinClickMode] = useState<'none' | 'placeRed' | 'addWaypoint'>('none');
  const [selectedPinTarget, setSelectedPinTarget] = useState<'none' | 'green' | 'red'>('none');
  const [selectedFaceRegion, setSelectedFaceRegion] = useState<StoryFaceRegion | null>(null);
  const [isExpressionPresetMode, setIsExpressionPresetMode] = useState<boolean>(false);
  const [selectedStoryboardShotId, setSelectedStoryboardShotId] = useState<string | null>(null);
  const [isPreviewingStoryboardShot, setIsPreviewingStoryboardShot] = useState<boolean>(false);
  const [loopStoryboardShotPreview, setLoopStoryboardShotPreview] = useState<boolean>(false);
  const [previewShotProgress, setPreviewShotProgress] = useState<number>(0);
  const [viewportPreviewSource, setViewportPreviewSource] = useState<'main' | 'shot'>('main');
  const [springBoneDrawMode, setSpringBoneDrawMode] = useState<boolean>(false);
  const [selectedSpringJointIndex, setSelectedSpringJointIndex] = useState<number | null>(null);
  const [springBoneDrawSegments, setSpringBoneDrawSegments] = useState<number>(4);
  const [springResetNonce, setSpringResetNonce] = useState<number>(0);
  const [shaftDrawState, setShaftDrawState] = useState<{
    shaftId: string;
    step: 'target' | 'source';
    targetPos?: [number, number, number];
  } | null>(null);
  const [shaftHandleMode, setShaftHandleMode] = useState<StoryLightShaftHandleMode>('whole');
  const [storyAnimPreview, setStoryAnimPreview] = useState<StoryAnimPreviewState | null>(null);
  const [storyMixPreview, setStoryMixPreview] = useState<StoryMixPreviewState | null>(null);
  const [mixerTarget, setMixerTarget] = useState<{
    preset: CustomMotionPreset;
    formatBadge: StoryAnimationFormatBadge;
    sourceAssetId?: string;
  } | null>(null);
  const [mixerExternalSlotB, setMixerExternalSlotB] = useState<{
    preset: CustomMotionPreset;
    formatBadge: StoryAnimationFormatBadge;
    sourceAssetId?: string;
    nonce: number;
  } | null>(null);
  const [isPickingMixSlotB, setIsPickingMixSlotB] = useState(false);

  // Press Esc to cleanly exit Spring Bone Draw Mode or Light Shaft Draw Mode
  useEffect(() => {
    if (!springBoneDrawMode && !shaftDrawState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSpringBoneDrawMode(false);
        setShaftDrawState(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [springBoneDrawMode, shaftDrawState]);

  const handleAddLightShaftForCharacter = useCallback(
    (charId: string) => {
      const charItem = sceneState.items.find((i) => i.id === charId);
      const basePos: [number, number, number] = charItem
        ? [charItem.position[0], charItem.position[1], charItem.position[2]]
        : [0, 0, 0];
      const existingCount = (sceneState.lightShafts ?? []).filter(
        (s) => s.anchorItemId === charId
      ).length;
      const newShaft = createDefaultStoryLightShaft({
        id: `shaft_${uid()}`,
        name: existingCount === 0 ? 'Light Shaft' : `Light Shaft ${existingCount + 1}`,
        anchorItemId: charId,
        sourceMode: 'sun',
        targetPos: basePos,
        sourcePos: [basePos[0] + 3.2, basePos[1] + 7.5, basePos[2] + 2.8],
      });
      updateStoryScene(
        (prev) => ({
          ...prev,
          lightShafts: [...(prev.lightShafts ?? []), newShaft],
        }),
        { label: 'Add Light Shaft' }
      );
      setSelectedIds([newShaft.id]);
      setModifyContext({ kind: 'lightShaft', shaftId: newShaft.id });
      setShaftHandleMode('whole');
      setTransformTool((prev) => (prev === 'select' ? 'move' : prev));
    },
    [sceneState.items, sceneState.lightShafts, updateStoryScene]
  );

  const handleAddStandaloneLightShaft = useCallback(() => {
    const firstChar = sceneState.items.find((i) => i.kind === 'character');
    const basePos: [number, number, number] = firstChar
      ? [firstChar.position[0], firstChar.position[1], firstChar.position[2]]
      : [0, 0, 0];
    const existingCount = (sceneState.lightShafts ?? []).length;
    const newShaft = createDefaultStoryLightShaft({
      id: `shaft_${uid()}`,
      name: existingCount === 0 ? 'Light Shaft' : `Light Shaft ${existingCount + 1}`,
      anchorItemId: null,
      sourceMode: 'sun',
      targetPos: basePos,
      sourcePos: [basePos[0] + 3.2, basePos[1] + 7.5, basePos[2] + 2.8],
    });
    updateStoryScene(
      (prev) => ({
        ...prev,
        lightShafts: [...(prev.lightShafts ?? []), newShaft],
      }),
      { label: 'Add Light Shaft' }
    );
    setSelectedIds([newShaft.id]);
    setModifyContext({ kind: 'lightShaft', shaftId: newShaft.id });
    setShaftHandleMode('whole');
    setTransformTool((prev) => (prev === 'select' ? 'move' : prev));
    setLeftTab('scene');
  }, [sceneState.items, sceneState.lightShafts, updateStoryScene]);

  const handleUpdateLightShaft = useCallback(
    (id: string, patch: Partial<StoryLightShaft>) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          lightShafts: (prev.lightShafts ?? []).map((s) =>
            s.id === id ? { ...s, ...patch } : s
          ),
        }),
        { label: 'Edit Light Shaft', coalesceKey: `story:shaft:${id}` }
      );
    },
    [updateStoryScene]
  );

  const handleDeleteLightShaft = useCallback(
    (id: string) => {
      setShaftDrawState((prev) => (prev?.shaftId === id ? null : prev));
      updateStoryScene(
        (prev) => ({
          ...prev,
          lightShafts: (prev.lightShafts ?? []).filter((s) => s.id !== id),
        }),
        { label: 'Delete Light Shaft' }
      );
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setModifyContext((prev) =>
        prev?.kind === 'lightShaft' && prev.shaftId === id ? null : prev
      );
    },
    [updateStoryScene]
  );

  const handlePickShaftDrawPoint = useCallback(
    (point: [number, number, number]) => {
      setShaftDrawState((prev) => {
        if (!prev) return null;
        if (prev.step === 'target') {
          handleUpdateLightShaft(prev.shaftId, {
            sourceMode: 'customLine',
            targetPos: point,
          });
          return { shaftId: prev.shaftId, step: 'source', targetPos: point };
        }
        handleUpdateLightShaft(prev.shaftId, {
          sourceMode: 'customLine',
          targetPos: prev.targetPos ?? point,
          sourcePos: point,
          enabled: true,
        });
        return null;
      });
    },
    [handleUpdateLightShaft]
  );

  const handleCreateSpringBoneChain = useCallback(
    (
      charId: string,
      jointsLocal: [number, number, number][],
      anchorBinding?: AnchorBoneBinding
    ) => {
      const chainId = `spring_${uid()}`;
      setSpringBoneDrawMode(false);
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) => {
            if (it.id !== charId) return it;
            const existing = it.springBoneChains ?? [];
            const suggestedName = suggestSpringChainName(
              anchorBinding?.anchorBoneName,
              existing.map((c) => c.name)
            );
            const nextChain = {
              id: chainId,
              name: suggestedName,
              visible: true,
              segments: Math.max(2, jointsLocal.length - 1),
              jointsLocal,
              initialJointsLocal: jointsLocal.map((j) => [...j] as [number, number, number]),
              anchorBoneName: anchorBinding?.anchorBoneName ?? null,
              anchorRestLocalMat: anchorBinding?.anchorRestLocalMat ?? null,
              influenceRadius: 0.28,
              stiffness: 0.36,
              damping: 0.32,
              gravity: 0.38,
              windDrag: 0.22,
              falloffCurve: 'tipWhip' as const,
              presetId: 'flowingTail' as const,
            };
            return { ...it, springBoneChains: [...existing, nextChain] };
          }),
        }),
        { label: 'Create Spring Bone Chain' }
      );
      setSelectedIds([charId]);
      setModifyContext({ kind: 'springBoneChain', itemId: charId, chainId });
      setSelectedSpringJointIndex(null);
    },
    [updateStoryScene]
  );

  const handleSelectSpringBoneChain = useCallback((charId: string, chainId: string) => {
    setSpringBoneDrawMode(false);
    setSelectedIds([charId]);
    setModifyContext({ kind: 'springBoneChain', itemId: charId, chainId });
    setSelectedSpringJointIndex(null);
  }, []);

  const handleUpdateSpringBoneChain = useCallback(
    (
      charId: string,
      chainId: string,
      patch: Partial<NonNullable<StorySceneItem['springBoneChains']>[number]>
    ) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === charId
              ? {
                  ...it,
                  springBoneChains: (it.springBoneChains ?? []).map((c) =>
                    c.id === chainId ? { ...c, ...patch } : c
                  ),
                }
              : it
          ),
        }),
        { label: 'Edit Spring Bone', coalesceKey: `spring:${chainId}`, coalesceWindowMs: 600 }
      );
    },
    [updateStoryScene]
  );

  const handleUpdateSpringBoneJoint = useCallback(
    (
      charId: string,
      chainId: string,
      jointIndex: number,
      nextLocalPos: [number, number, number],
      anchorBinding?: AnchorBoneBinding
    ) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === charId
              ? {
                  ...it,
                  springBoneChains: (it.springBoneChains ?? []).map((c) => {
                    if (c.id !== chainId) return c;
                    const nextJoints = c.jointsLocal.map((j, idx) =>
                      idx === jointIndex ? nextLocalPos : j
                    );
                    const anchorPatch =
                      jointIndex === 0 && anchorBinding
                        ? {
                            anchorBoneName: anchorBinding.anchorBoneName,
                            anchorRestLocalMat: anchorBinding.anchorRestLocalMat,
                          }
                        : {};
                    return { ...c, jointsLocal: nextJoints, ...anchorPatch };
                  }),
                }
              : it
          ),
        }),
        { label: 'Move Spring Joint', coalesceKey: `springJoint:${chainId}:${jointIndex}`, coalesceWindowMs: 600 }
      );
    },
    [updateStoryScene]
  );

  const handleToggleSpringBoneVisibility = useCallback(
    (charId: string, chainId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === charId
              ? {
                  ...it,
                  springBoneChains: (it.springBoneChains ?? []).map((c) =>
                    c.id === chainId ? { ...c, visible: !c.visible } : c
                  ),
                }
              : it
          ),
        }),
        { label: 'Toggle Spring Bone Visibility' }
      );
    },
    [updateStoryScene]
  );

  const handleResetSpringBoneChain = useCallback((_charId: string, _chainId: string) => {
    setSpringResetNonce((n) => n + 1);
  }, []);

  const handleDeleteSpringBoneChain = useCallback(
    (charId: string, chainId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === charId
              ? {
                  ...it,
                  springBoneChains: (it.springBoneChains ?? []).filter((c) => c.id !== chainId),
                }
              : it
          ),
        }),
        { label: 'Delete Spring Bone Chain' }
      );
      setModifyContext((prev) =>
        prev?.kind === 'springBoneChain' && prev.chainId === chainId
          ? { kind: 'sceneItem', itemId: charId }
          : prev
      );
      setSpringResetNonce((n) => n + 1);
    },
    [updateStoryScene]
  );

  const handleExitSpringBoneEdit = useCallback(() => {
    setSpringBoneDrawMode(false);
    setSelectedSpringJointIndex(null);
    setModifyContext((prev) =>
      prev?.kind === 'springBoneChain' ? { kind: 'sceneItem', itemId: prev.itemId } : prev
    );
  }, []);

  useEffect(() => {
    if (leftTab !== 'animate') {
      handleExitSpringBoneEdit();
    }
  }, [leftTab, handleExitSpringBoneEdit]);
  const storyboardDraft = sceneState.storyboardDraft ?? { scriptText: '', shots: [] };
  const activeStoryboardShot =
    leftTab === 'storyboard' && selectedStoryboardShotId
      ? storyboardDraft.shots.find((s) => s.id === selectedStoryboardShotId) ?? null
      : null;

  const viewportActionsRef = useRef<StoryViewportActions | null>(null);

  // Unified WYSIWYG Shot Preview: compiles Shots 1..N in memory so Shot N always starts
  // from Shot N-1's exact world position, facing, and posture for EVERY motion type.
  const compiledShotPreview = useMemo(() => {
    if (
      viewportPreviewSource !== 'shot' ||
      !activeStoryboardShot ||
      storyboardDraft.shots.length === 0
    ) {
      return null;
    }
    try {
      const shots = storyboardDraft.shots;
      const shotIdx = shots.findIndex((s) => s.id === activeStoryboardShot.id);
      if (shotIdx < 0) return null;
      const { nextScene } = compileStoryboardStateMachine(shots, sceneState, {
        measureItemBounds: (id) => viewportActionsRef.current?.measureItemBounds(id) ?? null,
        sampleGroundY: (x, z, excludePropId) =>
          viewportActionsRef.current?.getSurfaceHeightBelow(x, z, 20, excludePropId) ?? 0,
        coreMotionBindings: currentProject?.coreMotionBindings,
        customMotionLibrary: currentProject?.customMotionLibrary,
      });
      const totalDur = Math.max(0.5, nextScene.duration);
      let startSec = 0;
      for (let i = 0; i < shotIdx; i++) {
        startSec += Math.max(1.0, shots[i].durationSec);
      }
      const durSec = Math.max(1.0, shots[shotIdx].durationSec);
      return {
        previewScene: nextScene,
        shotStartNorm: Math.max(0, Math.min(1, startSec / totalDur)),
        shotEndNorm: Math.max(0, Math.min(1, (startSec + durSec) / totalDur)),
      };
    } catch (err) {
      console.error('Shot preview compile failed:', err);
      return null;
    }
  }, [
    viewportPreviewSource,
    activeStoryboardShot?.id,
    storyboardDraft.shots,
    sceneState.items,
    sceneState.cameras,
    sceneState.pinPathPlans,
    currentProject?.coreMotionBindings,
    currentProject?.customMotionLibrary,
  ]);

  useEffect(() => {
    if (!isPreviewingStoryboardShot || !activeStoryboardShot) return;
    const durSec = Math.max(0.5, activeStoryboardShot.durationSec || 2.5);
    let rafId = 0;
    let lastMs = performance.now();
    const tick = (nowMs: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;
      let hitEnd = false;
      setPreviewShotProgress((prev) => {
        const next = prev + dtSec / durSec;
        if (next >= 1) {
          if (loopStoryboardShotPreview) {
            return next - Math.floor(next);
          }
          hitEnd = true;
          return 1;
        }
        return next;
      });
      if (hitEnd) {
        setIsPreviewingStoryboardShot(false);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    isPreviewingStoryboardShot,
    loopStoryboardShotPreview,
    activeStoryboardShot?.id,
    activeStoryboardShot?.durationSec,
  ]);

  const handleSelectStoryboardShot = useCallback(
    (shotId: string) => {
      setSelectedStoryboardShotId(shotId);
      setIsPreviewingStoryboardShot(false);
      setPreviewShotProgress(0);
      setViewportPreviewSource('shot');
      setModifyContext({ kind: 'storyboardShot', shotId });
      const shot = (sceneState.storyboardDraft?.shots ?? []).find((s) => s.id === shotId);
      if (shot) {
        if (shot.characterId) {
          setSelectedIds([shot.characterId]);
        }
        viewportActionsRef.current?.frameCameraPreset(shot.cameraFraming);
      }
    },
    [sceneState.storyboardDraft]
  );

  const [showMotionChartModal, setShowMotionChartModal] = useState(false);
  const [showFullMotionBrowser, setShowFullMotionBrowser] = useState(false);
  const nativeStoryLibrary = useMemo(() => buildNativeStoryAnimationLibrary(), []);
  const [autoStageOnGenerate, setAutoStageOnGenerate] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('story_auto_stage_on_generate') !== '0';
    } catch {
      return true;
    }
  });
  const handleToggleAutoStageOnGenerate = useCallback(() => {
    setAutoStageOnGenerate((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('story_auto_stage_on_generate', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const handleFocusCamLookTimeline = useCallback(() => {
    setIsPlaying(false);
    setPlayhead(0);
    lastCueSyncPlayheadRef.current = 0;
    const firstCue = (sceneState.cameraLookCues ?? [])
      .filter((c) => c.kind === 'camera')
      .sort((a, b) => a.time - b.time)[0];
    if (firstCue) {
      setModifyContext({ kind: 'cameraLookCue', cueId: firstCue.id });
    }
    if (firstCue?.cameraId) {
      activeCameraIdRef.current = firstCue.cameraId;
      viewportActionsRef.current?.clearCameraPoseOverride();
      setCameraPoseDirty(false);
    }
    updateStoryScene(
      (prev) => ({
        ...prev,
        timelineZoom: 1,
        timelineVisibleTracks: {
          ...(prev.timelineVisibleTracks ?? {}),
          camLook: true,
        },
        ...(firstCue?.cameraId ? { activeCameraId: firstCue.cameraId } : {}),
      }),
      false
    );
  }, [sceneState.cameraLookCues, updateStoryScene]);

  const handleAndActionStoryboard = useCallback(() => {
    const shots = sceneState.storyboardDraft?.shots ?? [];
    if (shots.length === 0) return;
    setIsPreviewingStoryboardShot(false);
    setViewportPreviewSource('main');
    updateStoryScene(
      (prev) => {
        const compiled = compileStoryboardToScene(shots, prev, {
          measureItemBounds: (id) =>
            viewportActionsRef.current?.measureItemBounds(id) ?? null,
          sampleGroundY: (x, z, excludePropId) =>
            viewportActionsRef.current?.getSurfaceHeightBelow(x, z, 20, excludePropId) ?? 0,
          coreMotionBindings: currentProject?.coreMotionBindings,
          customMotionLibrary: currentProject?.customMotionLibrary,
        }).nextScene;
        return {
          ...compiled,
          timelineZoom: 1,
          timelineVisibleTracks: {
            ...(compiled.timelineVisibleTracks ?? {}),
            camLook: true,
          },
        };
      },
      { label: 'AND ACTION! (Compile Storyboard)' }
    );
    setPlayhead(0);
    setIsPlaying(true);
  }, [
    sceneState.storyboardDraft,
    updateStoryScene,
    currentProject?.coreMotionBindings,
    currentProject?.customMotionLibrary,
  ]);

  const handleAddStoryboardShotToTimeline = useCallback(
    (shotId: string) => {
      const shots = sceneState.storyboardDraft?.shots ?? [];
      if (shots.length === 0) return;
      setIsPreviewingStoryboardShot(false);
      setViewportPreviewSource('main');
      let startNorm = 0;
      updateStoryScene(
        (prev) => {
          const res = bakeSingleStoryboardShotToScene(shotId, shots, prev, {
            measureItemBounds: (id) =>
              viewportActionsRef.current?.measureItemBounds(id) ?? null,
            sampleGroundY: (x, z, excludePropId) =>
              viewportActionsRef.current?.getSurfaceHeightBelow(x, z, 20, excludePropId) ?? 0,
          });
          startNorm = res.shotStartNorm;
          return res.nextScene;
        },
        { label: 'Add Shot to Timeline' }
      );
      setPlayhead(startNorm);
    },
    [sceneState.storyboardDraft, updateStoryScene]
  );
  const [headPuppet, setHeadPuppet] = useState<HeadPuppetSettings>({
    mode: 'off',
    smoothing: 0.16,
    range: 1.0,
    lockTilt: false,
    lockTurn: false,
  });
  const [liveFaceCamOpen, setLiveFaceCamOpen] = useState(false);
  const [liveFaceTuning, setLiveFaceTuning] = useState<LiveFaceRigTuning>(() =>
    loadLiveFaceRigTuning()
  );
  const [liveFaceCalibration, setLiveFaceCalibration] =
    useState<LiveFaceCalibrationProfile | null>(() => loadLiveFaceCalibration());
  const [liveFaceRecenterNonce, setLiveFaceRecenterNonce] = useState(0);
  const [lastLiveFaceTake, setLastLiveFaceTake] = useState<{
    charId: string;
    charName: string;
    startTimeNorm: number;
    frameCount: number;
    hasVoice: boolean;
  } | null>(null);
  const liveFaceCaptureRef = useRef<LiveFaceCaptureFrame | null>(null);

  useEffect(() => {
    saveLiveFaceRigTuning(liveFaceTuning);
  }, [liveFaceTuning]);

  useEffect(() => {
    saveLiveFaceCalibration(liveFaceCalibration);
  }, [liveFaceCalibration]);

  useEffect(() => {
    if (leftTab === 'animate' && animateSubTab === 'face') {
      setActiveViewAngle('H');
      const raf = requestAnimationFrame(() => {
        viewportActionsRef.current?.snapViewAngle('H');
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [leftTab, animateSubTab]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const first = sceneState.items[0]?.id;
    return first ? [first] : [];
  });
  const [modifyContext, setModifyContext] = useState<StoryModifyContext>(() => {
    const first = sceneState.items[0]?.id;
    return first ? { kind: 'sceneItem', itemId: first } : null;
  });

  // Stop animation preview automatically when leaving the animation asset inspector
  useEffect(() => {
    const isAnimAsset =
      modifyContext?.kind === 'asset' && modifyContext.asset.kind === 'animation';
    if (!isAnimAsset) {
      setStoryAnimPreview((prev) => (prev ? null : prev));
    }
  }, [modifyContext]);

  const [transformTool, setTransformTool] = useState<StoryTransformTool>('select');
  const [panMode, setPanMode] = useState(false);
  const [viewLocked, setViewLocked] = useState(false);
  const [activeViewAngle, setActiveViewAngle] = useState<StoryViewAngle | null>(null);
  const [viewportStats, setViewportStats] = useState<StoryViewportStats>({
    totalTriangles: 0,
    selectedTriangles: 0,
    vramMb: 0,
    cpuPct: 0,
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [activeViewportFov, setActiveViewportFov] = useState(45);
  const [cameraPoseDirty, setCameraPoseDirty] = useState(false);
  const [switchLiveOnAdd, setSwitchLiveOnAdd] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('story_switch_live_on_add') === '1';
    } catch {
      return false;
    }
  });
  const handleToggleSwitchLiveOnAdd = useCallback(() => {
    setSwitchLiveOnAdd((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('story_switch_live_on_add', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Live Puppet Record state
  const [isRecording, setIsRecording] = useState(false);
  const [recordCountdown, setRecordCountdown] = useState<number | null>(null);
  const [useCountdown, setUseCountdown] = useState(true);

  // One-click Fullscreen Preview ("Play Show")
  const [isPreviewMode, setIsPreviewMode] = useState(false);

  // Motion chain & speech preview live playback state
  const [isPlayingChain, setIsPlayingChain] = useState(false);

  useEffect(() => {
    if (isPlaying || isPlayingChain) {
      setSpringBoneDrawMode(false);
    }
  }, [isPlaying, isPlayingChain]);
  const [isSpeakingPreview, setIsSpeakingPreview] = useState(false);
  const [speakingTargetId, setSpeakingTargetId] = useState<string | null>(null);
  const [speakingMouth, setSpeakingMouth] = useState<Partial<MouthShape> | null>(null);
  const [speakingMeta, setSpeakingMeta] = useState<{
    energy: number;
    headPitchMod: number;
    headYawMod: number;
    headRollMod: number;
    browRaiseMod: number;
  } | null>(null);

  const draggingAssetRef = useRef<StoryAssetPreviewTarget | null>(null);
  const activeAudioNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const triggeredAudioThisLoopRef = useRef<Set<string>>(new Set());
  const speechAudioRef = useRef<AudioBufferSourceNode | null>(null);
  const speechTimerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const playheadRef = useRef(0);
  playheadRef.current = playhead;

  // Register contextual Story Director AI bridge
  useRegisterStudioAiBridge({
    id: 'story-director',
    context: 'story',
    title: 'Story Director AI',
    subtitle: 'Turns scripts or stage notes into blocked motion layers, eye-lines, dialogue timing, and camera cuts.',
    saveLabel: 'Apply to Story Timeline',
    getSnapshot: () => ({
      durationSec: sceneState.duration,
      lookPresetId: sceneState.look.presetId,
      activeCameraId: sceneState.activeCameraId,
      characters: sceneState.items
        .filter((i) => i.kind === 'character')
        .map((c) => ({
          id: c.id,
          name: c.name,
          position: c.position,
          rotationDeg: c.rotationDeg,
          expressionId: c.expressionId,
          dialogueText: c.dialogueText,
          motionChainCount: (c.motionChain ?? []).length,
        })),
      objects: sceneState.items
        .filter((i) => i.kind === 'object')
        .map((o) => ({ id: o.id, name: o.name, position: o.position })),
      cameras: sceneState.cameras.map((cam) => ({
        id: cam.id,
        name: cam.name,
        position: cam.position,
      })),
    }),
    applyResult: (rawData, options) => {
      const { nextScene, summary } = sanitizeAndApplyStoryDirectorResult(sceneState, rawData, {
        modifyExisting: options?.modifyExisting ?? true,
      });
      updateStoryScene(() => nextScene, { label: 'AI Direct Scene' });
      return summary;
    },
  });

  const activeCharacter = useMemo(() => {
    const primaryId = selectedIds[0];
    if (primaryId) {
      const exact = sceneState.items.find(
        (i) => i.id === primaryId && i.kind === 'character'
      );
      if (exact) return exact;
      const prop = sceneState.items.find((i) => i.id === primaryId);
      if (prop?.parentItemId) {
        const parent = sceneState.items.find(
          (i) => i.id === prop.parentItemId && i.kind === 'character'
        );
        if (parent) return parent;
      }
    }
    return sceneState.items.find((i) => i.kind === 'character') ?? null;
  }, [selectedIds, sceneState.items]);

  const setActiveStoryActorTarget = store.setActiveStoryActorTarget;
  useEffect(() => {
    setActiveStoryActorTarget(activeCharacter?.actorTarget ?? null);
  }, [activeCharacter?.actorTarget, setActiveStoryActorTarget]);

  const selectedCharacterName = useMemo(() => {
    const selectedChar = sceneState.items.find(
      (i) => selectedIds.includes(i.id) && i.kind === 'character'
    );
    if (selectedChar) return selectedChar.name;
    const primaryItem = selectedIds[0]
      ? sceneState.items.find((i) => i.id === selectedIds[0])
      : null;
    if (primaryItem?.parentItemId) {
      const parentChar = sceneState.items.find(
        (i) => i.id === primaryItem.parentItemId && i.kind === 'character'
      );
      if (parentChar) return parentChar.name;
    }
    return 'None';
  }, [selectedIds, sceneState.items]);

  useEffect(() => {
    const validIds = new Set([
      ...sceneState.items.map((i) => i.id),
      ...sceneState.lights.map((l) => l.id),
      ...sceneState.cameras.map((c) => c.id),
    ]);
    setSelectedIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length !== prev.length ? next : prev;
    });
  }, [currentProject?.id, sceneState.items, sceneState.lights, sceneState.cameras]);

  useEffect(() => {
    if (sceneState.activeCameraId === 'studio') {
      setActiveViewportFov(45);
    } else {
      const cam = sceneState.cameras.find((c) => c.id === sceneState.activeCameraId);
      if (cam) setActiveViewportFov(cam.fov);
    }
  }, [sceneState.activeCameraId, sceneState.cameras]);

  // Esc exits Play Show fullscreen preview cleanly
  useEffect(() => {
    if (!isPreviewMode) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsPreviewMode(false);
        setIsPlaying(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPreviewMode]);

  const handleStoryUndo = useCallback(() => {
    if (!store.canUndo) return;
    viewportActionsRef.current?.clearCameraPoseOverride();
    setCameraPoseDirty(false);
    store.undo();
  }, [store]);

  const handleStoryRedo = useCallback(() => {
    if (!store.canRedo) return;
    viewportActionsRef.current?.clearCameraPoseOverride();
    setCameraPoseDirty(false);
    store.redo();
  }, [store]);

  const storyUndoStateRef = useRef({
    canUndo: store.canUndo,
    canRedo: store.canRedo,
    handleStoryUndo,
    handleStoryRedo,
  });
  storyUndoStateRef.current = {
    canUndo: store.canUndo,
    canRedo: store.canRedo,
    handleStoryUndo,
    handleStoryRedo,
  };

  // Global Story section keyboard Undo / Redo shortcuts (Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl/Cmd+Y)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || !(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          const inputType = (target as HTMLInputElement).type;
          if (
            tag !== 'INPUT' ||
            (inputType !== 'range' &&
              inputType !== 'checkbox' &&
              inputType !== 'button' &&
              inputType !== 'color')
          ) {
            return;
          }
        }
      }
      const cur = storyUndoStateRef.current;
      const key = ev.key.toLowerCase();
      if (key === 'z') {
        if (ev.shiftKey) {
          if (cur.canRedo) {
            ev.preventDefault();
            cur.handleStoryRedo();
          }
        } else if (cur.canUndo) {
          ev.preventDefault();
          cur.handleStoryUndo();
        }
      } else if (key === 'y') {
        if (cur.canRedo) {
          ev.preventDefault();
          cur.handleStoryRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const stopSpeechPreview = useCallback(() => {
    if (speechTimerRef.current !== null) {
      window.clearInterval(speechTimerRef.current);
      speechTimerRef.current = null;
    }
    if (speechAudioRef.current) {
      try {
        speechAudioRef.current.stop();
      } catch {
        // ignore
      }
      speechAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setIsSpeakingPreview(false);
    setSpeakingTargetId(null);
    setSpeakingMouth(null);
    setSpeakingMeta(null);
  }, []);

  useEffect(
    () => () => {
      stopSpeechPreview();
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }
    },
    [stopSpeechPreview]
  );

  const stopAllSceneAudio = useCallback(() => {
    for (const node of activeAudioNodesRef.current) {
      try {
        node.stop();
      } catch {
        // ignore
      }
    }
    activeAudioNodesRef.current = [];
    triggeredAudioThisLoopRef.current.clear();
  }, []);

  const handleApplyLookPreset = useCallback(
    (presetId: string, recordUndo = true) => {
      const preset = STORY_LOOK_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      const rad = ((preset.patch.sunAngleDeg ?? 42) * Math.PI) / 180;
      const keyPos: [number, number, number] = [
        Number((Math.cos(rad) * 8).toFixed(2)),
        8.5,
        Number((Math.sin(rad) * 8).toFixed(2)),
      ];
      const bd = preset.patch.backdropId
        ? STORY_BACKDROPS.find((b) => b.id === preset.patch.backdropId)
        : undefined;
      updateStoryScene(
        (prev) => {
          const nextWorldImported = bd ? Boolean(bd.worldImported) : prev.worldImported;
          const nextItems = regroundStoryItemsForWorldToggle(
            prev.items,
            prev.worldImported,
            nextWorldImported,
            currentLevel
          );
          const nextCameras = shiftStoryCamerasForWorldToggle(
            prev.cameras,
            prev.worldImported,
            nextWorldImported,
            currentLevel
          );
          const matchedCinema = STORY_CINEMA_PRESETS.find((c) => c.id === preset.id);
          return {
            ...prev,
            worldImported: nextWorldImported,
            items: nextItems,
            cameras: nextCameras,
            look: {
              ...prev.look,
              ...preset.patch,
              presetId: preset.id,
              ...(matchedCinema ? { cinema: { ...matchedCinema.cinema } } : {}),
            },
            lights: prev.lights.map((l, idx) =>
              idx === 0 || l.id === 'light_key_sun' || l.id === 'key_light'
                ? {
                    ...l,
                    color: preset.keyColor,
                    intensity: preset.keyIntensity,
                    position: keyPos,
                  }
                : l
            ),
          };
        },
        recordUndo ? { label: `Apply Look: ${preset.label}` } : false
      );
    },
    [currentLevel, updateStoryScene]
  );

  const handleApplyCinemaPreset = useCallback(
    (presetId: StoryCinemaPresetId) => {
      const def = STORY_CINEMA_PRESETS.find((p) => p.id === presetId);
      if (!def) return;
      updateStoryScene(
        (prev) => ({
          ...prev,
          look: {
            ...prev.look,
            ...(def.lookExtras ?? {}),
            cinema: { ...def.cinema },
          },
        }),
        { label: `Cinema Look: ${def.label}` }
      );
    },
    [updateStoryScene]
  );

  // Phase 4: Offline Single-Frame Still Preview & Deterministic Cinema Video Export
  const [renderExportSettings, setRenderExportSettings] = useState<StoryRenderExportSettings>(
    () => createDefaultStoryRenderExport(),
  );
  const [stillPreview, setStillPreview] = useState<StoryStillPreviewResult | null>(null);
  const [isRenderingStill, setIsRenderingStill] = useState(false);
  const [renderProgress, setRenderProgress] = useState<StoryRenderProgress | null>(null);
  const [renderResult, setRenderResult] = useState<StoryRenderResult | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const cancelVideoRenderRef = useRef(false);
  const renderResultUrlRef = useRef<string | null>(null);

  useEffect(() => {
    renderResultUrlRef.current = renderResult?.url ?? null;
  }, [renderResult]);

  useEffect(() => {
    return () => {
      cancelVideoRenderRef.current = true;
      if (renderResultUrlRef.current) {
        URL.revokeObjectURL(renderResultUrlRef.current);
      }
    };
  }, []);

  const handleUpdateRenderExportSettings = useCallback(
    (patch: Partial<StoryRenderExportSettings>) => {
      setRenderExportSettings((prev) => ({ ...prev, ...patch }));
      setRenderError(null);
    },
    [],
  );

  const handleClearRenderResult = useCallback(() => {
    setRenderResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const handlePreviewStill = useCallback(async () => {
    const actions = viewportActionsRef.current;
    if (!actions || isRenderingStill || renderProgress) return;
    setIsPlaying(false);
    setRenderError(null);
    setIsRenderingStill(true);
    try {
      const result = await actions.renderCinemaStill(renderExportSettings, playheadRef.current);
      if (!result) {
        setRenderError('Viewport is still warming up. Please try again in a moment.');
        return;
      }
      setStillPreview(result);
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Failed to render still preview.');
    } finally {
      setIsRenderingStill(false);
    }
  }, [isRenderingStill, renderExportSettings, renderProgress]);

  const handleCancelVideoRender = useCallback(() => {
    cancelVideoRenderRef.current = true;
  }, []);

  const handleStartVideoRender = useCallback(async () => {
    const actions = viewportActionsRef.current;
    if (!actions || isRenderingStill || renderProgress) return;

    setIsPlaying(false);
    setRenderError(null);
    cancelVideoRenderRef.current = false;

    const settings = renderExportSettings;
    const savedPlayhead = playheadRef.current;
    const clipDuration = Math.max(0.25, sceneState.duration || 5);
    const range = resolveExportRange(settings, clipDuration);
    const fps = settings.fps;
    const totalFrames = Math.max(1, Math.round(range.durationSec * fps));
    const dtSec = 1 / fps;
    const shutterSpanNorm = (dtSec * 0.5) / clipDuration;
    const startedAt = performance.now();

    const session = actions.beginOfflineRenderSession(settings);
    if (!session) {
      setRenderError('Viewport is busy or not ready yet. Please try again in a moment.');
      return;
    }

    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = session.width;
    exportCanvas.height = session.height;

    const baseTitle = sceneState.activeCameraId && sceneState.activeCameraId !== 'studio'
      ? sceneState.cameras.find((c) => c.id === sceneState.activeCameraId)?.name ?? 'story-movie'
      : 'story-movie';

    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;

    setRenderProgress({
      phase: 'preparing',
      currentFrame: 0,
      totalFrames,
      percent: 1,
      elapsedSec: 0,
      etaSec: 0,
      width: session.width,
      height: session.height,
    });

    try {
      if (settings.format === 'pngZip') {
        const zip = new JSZip();
        const folder = zip.folder('frames') ?? zip;
        const padLen = Math.max(4, String(totalFrames).length);

        for (let i = 0; i < totalFrames; i++) {
          if (cancelVideoRenderRef.current) break;
          const tSec = range.startSec + i * dtSec;
          const tNorm = Math.max(0, Math.min(1, tSec / clipDuration));

          await session.renderFrame({
            playheadNorm: tNorm,
            targetCanvas: exportCanvas,
            durationSec: clipDuration,
            dtSec,
            samples: settings.motionBlurSamples,
            shutterSpanNorm,
            warmupFrames: i === 0 ? 2 : 0,
            allowCameraBreath: true,
          });

          const blob = await new Promise<Blob | null>((resolve) =>
            exportCanvas.toBlob(resolve, 'image/png'),
          );
          if (blob) {
            folder.file(`frame_${String(i + 1).padStart(padLen, '0')}.png`, blob);
          }

          const elapsedSec = (performance.now() - startedAt) / 1000;
          const avgPerFrame = elapsedSec / (i + 1);
          const etaSec = Math.max(0, avgPerFrame * (totalFrames - (i + 1)));
          setRenderProgress({
            phase: 'rendering',
            currentFrame: i + 1,
            totalFrames,
            percent: ((i + 1) / totalFrames) * 90,
            elapsedSec,
            etaSec,
            width: session.width,
            height: session.height,
          });
          setPlayhead(tNorm);
        }

        if (cancelVideoRenderRef.current) return;

        setRenderProgress({
          phase: 'zipping',
          currentFrame: totalFrames,
          totalFrames,
          percent: 94,
          elapsedSec: (performance.now() - startedAt) / 1000,
          etaSec: 0,
          width: session.width,
          height: session.height,
        });

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(zipBlob);
        const filename = buildStoryExportFilename(baseTitle, 'zip');
        setRenderResult((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            url,
            filename,
            format: 'pngZip',
            mimeType: 'application/zip',
            width: session.width,
            height: session.height,
            fps,
            frameCount: totalFrames,
            durationSec: range.durationSec,
            sizeBytes: zipBlob.size,
            elapsedSec: (performance.now() - startedAt) / 1000,
          };
        });
        downloadBlobUrl(url, filename);
      } else {
        const mimeInfo = pickSupportedVideoMime(settings.format);
        const bitrate = getVideoBitrate(settings.quality);

        // Zero-frame-drop captureStream(0) + manual requestFrame() per rendered frame
        stream = exportCanvas.captureStream(0);
        const videoTrack = stream.getVideoTracks()[0] as MediaStreamTrack & {
          requestFrame?: () => void;
        };
        const supportsManualFrame = typeof videoTrack?.requestFrame === 'function';
        if (!supportsManualFrame) {
          stream.getTracks().forEach((t) => t.stop());
          stream = exportCanvas.captureStream(fps);
        }

        const chunks: Blob[] = [];
        try {
          recorder = new MediaRecorder(stream, {
            mimeType: mimeInfo.mimeType,
            videoBitsPerSecond: bitrate,
          });
        } catch {
          recorder = new MediaRecorder(stream);
        }

        const stoppedPromise = new Promise<void>((resolve) => {
          if (!recorder) return resolve();
          recorder.onstop = () => resolve();
        });

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.start(Math.max(100, Math.round(1000 / Math.max(1, fps))));

        for (let i = 0; i < totalFrames; i++) {
          if (cancelVideoRenderRef.current) break;
          const tSec = range.startSec + i * dtSec;
          const tNorm = Math.max(0, Math.min(1, tSec / clipDuration));

          await session.renderFrame({
            playheadNorm: tNorm,
            targetCanvas: exportCanvas,
            durationSec: clipDuration,
            dtSec,
            samples: settings.motionBlurSamples,
            shutterSpanNorm,
            warmupFrames: i === 0 ? 2 : 0,
            allowCameraBreath: true,
          });

          if (supportsManualFrame) {
            videoTrack.requestFrame?.();
            // Brief yield so the encoder consumes each frame cleanly without dropping
            await new Promise<void>((resolve) => setTimeout(resolve, Math.round(1000 / fps)));
          } else {
            await new Promise<void>((resolve) => setTimeout(resolve, Math.round(1000 / fps)));
          }

          const elapsedSec = (performance.now() - startedAt) / 1000;
          const avgPerFrame = elapsedSec / (i + 1);
          const etaSec = Math.max(0, avgPerFrame * (totalFrames - (i + 1)));
          setRenderProgress({
            phase: 'rendering',
            currentFrame: i + 1,
            totalFrames,
            percent: ((i + 1) / totalFrames) * 95,
            elapsedSec,
            etaSec,
            width: session.width,
            height: session.height,
          });
          setPlayhead(tNorm);
        }

        setRenderProgress({
          phase: 'encoding',
          currentFrame: totalFrames,
          totalFrames,
          percent: 98,
          elapsedSec: (performance.now() - startedAt) / 1000,
          etaSec: 0,
          width: session.width,
          height: session.height,
        });

        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        await stoppedPromise;

        if (cancelVideoRenderRef.current) return;

        const outMime = recorder.mimeType || mimeInfo.mimeType;
        const blob = new Blob(chunks, { type: outMime });
        const url = URL.createObjectURL(blob);
        const filename = buildStoryExportFilename(baseTitle, mimeInfo.extension);
        setRenderResult((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            url,
            filename,
            format: mimeInfo.extension,
            mimeType: outMime,
            width: session.width,
            height: session.height,
            fps,
            frameCount: totalFrames,
            durationSec: range.durationSec,
            sizeBytes: blob.size,
            elapsedSec: (performance.now() - startedAt) / 1000,
            usedFallbackMime: mimeInfo.usedFallback,
          };
        });
        downloadBlobUrl(url, filename);
      }
    } catch (err) {
      setRenderError(err instanceof Error ? err.message : 'Video export failed.');
    } finally {
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      stream?.getTracks().forEach((t) => t.stop());
      session.dispose();
      setPlayhead(savedPlayhead);
      setRenderProgress(null);
      cancelVideoRenderRef.current = false;
    }
  }, [
    isRenderingStill,
    renderExportSettings,
    renderProgress,
    sceneState.activeCameraId,
    sceneState.cameras,
    sceneState.duration,
  ]);

  const activeCameraIdRef = useRef(sceneState.activeCameraId);
  activeCameraIdRef.current = sceneState.activeCameraId;
  const lastCueSyncPlayheadRef = useRef(playhead);

  const handleSelectActiveCamera = useCallback(
    (camId: string) => {
      setActiveViewAngle(null);
      lastCueSyncPlayheadRef.current = playheadRef.current;
      activeCameraIdRef.current = camId;
      viewportActionsRef.current?.clearCameraPoseOverride();
      setCameraPoseDirty(false);
      updateStoryScene(
        (prev) => (prev.activeCameraId === camId ? prev : { ...prev, activeCameraId: camId }),
        false
      );
    },
    [updateStoryScene]
  );

  // Timeline playback loop + multi-track audio triggers + Camera/Look Cues
  useEffect(() => {
    if (!isPlaying) {
      stopAllSceneAudio();
      return;
    }

    let active = true;
    let rafId = 0;
    let lastTs = performance.now();
    let curNorm = playheadRef.current;

    const triggerAudioItem = async (item: StorySceneItem) => {
      if (!item.audioClipId || !item.visible) return;
      const res = await AudioEngine.getClipBuffer(item.audioClipId);
      if (!active || !res.buffer) return;
      const ctx = AudioEngine.getContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = clampNum(item.volume, 0, 1);
      src.buffer = res.buffer;
      src.connect(gain);
      gain.connect(ctx.destination);

      const trimStart = clampNum(item.clipTrimStart ?? 0, 0, 0.85);
      const offsetSec = trimStart * res.buffer.duration;
      const playDurSec = Math.max(0.05, item.clipDuration * sceneState.duration);
      src.loop = Boolean(item.loop);
      if (src.loop) {
        src.start(0, offsetSec);
      } else {
        const remaining = Math.max(0.05, res.buffer.duration - offsetSec);
        src.start(0, offsetSec, Math.min(playDurSec, remaining));
      }
      activeAudioNodesRef.current.push(src);
    };

    const triggerSpeechClipAudio = async (
      clip: StorySpeechTrackClip,
      initialOffsetSec = 0
    ) => {
      if (!clip.audioClipId || clip.muted) return;
      const res = await AudioEngine.getClipBuffer(clip.audioClipId);
      if (!active || !res.buffer) return;
      const ctx = AudioEngine.getContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      const offset = clampNum(initialOffsetSec, 0, Math.max(0, res.buffer.duration - 0.02));
      const remaining = Math.max(0.04, Math.min(clip.durationSec - offset, res.buffer.duration - offset));
      if (remaining <= 0.03) return;
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = clampNum(clip.volume ?? 1, 0, 1);
      src.buffer = res.buffer;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0, offset, remaining);
      activeAudioNodesRef.current.push(src);
    };

    // If starting playback mid-way through any speech clip, start its audio at the exact playhead offset
    const startTimeSec = curNorm * Math.max(0.5, sceneState.duration);
    for (const item of sceneState.items) {
      if (!item.visible || item.kind !== 'character' || !item.speechClips?.length) continue;
      for (const sc of item.speechClips) {
        if (!sc.audioClipId || sc.muted) continue;
        const scStartSec = clampNum(sc.startTimeNorm, 0, 0.99) * Math.max(0.5, sceneState.duration);
        const scEndSec = scStartSec + Math.max(0.25, sc.durationSec);
        if (startTimeSec >= scStartSec && startTimeSec < scEndSec - 0.04) {
          const speechKey = `speechClip:${item.id}:${sc.id}`;
          triggeredAudioThisLoopRef.current.add(speechKey);
          void triggerSpeechClipAudio(sc, startTimeSec - scStartSec);
        }
      }
    }

    const step = (now: number) => {
      if (!active) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      const dur = Math.max(0.5, sceneState.duration);
      const prevNorm = curNorm;
      let nextNorm = curNorm + dt / dur;

      if (nextNorm >= 1) {
        if (sceneState.loop && !isRecording) {
          nextNorm = nextNorm % 1;
          triggeredAudioThisLoopRef.current.clear();
        } else {
          nextNorm = 1;
          curNorm = 1;
          setPlayhead(1);
          setIsPlaying(false);
          if (isRecording) setIsRecording(false);
          return;
        }
      }

      // Trigger Audio Clips & Character Speech Audio Clips
      for (const item of sceneState.items) {
        if (!item.visible) continue;
        if (item.kind === 'audio' && item.audioClipId) {
          const already = triggeredAudioThisLoopRef.current.has(item.id);
          const crossedStart =
            (prevNorm <= item.clipStart && nextNorm >= item.clipStart) ||
            (nextNorm < prevNorm && item.clipStart <= nextNorm);
          if (!already && crossedStart) {
            triggeredAudioThisLoopRef.current.add(item.id);
            void triggerAudioItem(item);
          }
        } else if (item.kind === 'character') {
          if (item.speechClips && item.speechClips.length > 0) {
            for (const sc of item.speechClips) {
              if (!sc.audioClipId || sc.muted) continue;
              const speechKey = `speechClip:${item.id}:${sc.id}`;
              const already = triggeredAudioThisLoopRef.current.has(speechKey);
              const scStart = clampNum(sc.startTimeNorm, 0, 0.99);
              const crossedStart =
                (prevNorm <= scStart && nextNorm >= scStart) ||
                (nextNorm < prevNorm && scStart <= nextNorm);
              if (!already && crossedStart) {
                triggeredAudioThisLoopRef.current.add(speechKey);
                void triggerSpeechClipAudio(sc, 0);
              }
            }
          } else if (item.speechAudioClipId) {
            const speechKey = `speech:${item.id}`;
            const already = triggeredAudioThisLoopRef.current.has(speechKey);
            const diagStart = clampNum(item.dialogueStartNorm ?? 0.04, 0, 0.94);
            const crossedStart =
              (prevNorm <= diagStart && nextNorm >= diagStart) ||
              (nextNorm < prevNorm && diagStart <= nextNorm);
            if (!already && crossedStart) {
              triggeredAudioThisLoopRef.current.add(speechKey);
              void triggerAudioItem({
                ...item,
                audioClipId: item.speechAudioClipId,
                loop: false,
                clipTrimStart: 0,
                clipDuration: item.dialogueDurationNorm ?? 0.5,
              });
            }
          }
        }
      }

      // Evaluate Camera & Look Cues (handle crossing, loop wrap, and t=0 start cleanly)
      const camCues = (sceneState.cameraLookCues ?? [])
        .filter((c) => c.kind === 'camera' && c.cameraId)
        .sort((a, b) => a.time - b.time);
      if (camCues.length > 0 && activeCameraIdRef.current !== 'studio') {
        let desiredCamId: string | null = null;
        for (const c of camCues) {
          if (c.time <= nextNorm + 0.0005) desiredCamId = c.cameraId!;
        }
        if (desiredCamId && desiredCamId !== activeCameraIdRef.current) {
          activeCameraIdRef.current = desiredCamId;
          updateStoryScene(
            (prev) =>
              prev.activeCameraId === desiredCamId ? prev : { ...prev, activeCameraId: desiredCamId! },
            false
          );
        }
      }
      for (const cue of sceneState.cameraLookCues ?? []) {
        const crossed =
          (prevNorm < cue.time && nextNorm >= cue.time) ||
          (nextNorm < prevNorm && cue.time <= nextNorm);
        if (!crossed) continue;
        if (cue.kind === 'look' && cue.lookPresetId) {
          handleApplyLookPreset(cue.lookPresetId, false);
        }
      }

      curNorm = nextNorm;
      setPlayhead(nextNorm);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      stopAllSceneAudio();
    };
  }, [
    isPlaying,
    isRecording,
    sceneState.duration,
    sceneState.loop,
    sceneState.items,
    sceneState.cameraLookCues,
    stopAllSceneAudio,
    updateStoryScene,
    handleApplyLookPreset,
  ]);

  // Sync director camera cuts ONLY when scrubbing the playhead (never override manual camera switching!)
  useEffect(() => {
    const playheadMoved = Math.abs(playhead - lastCueSyncPlayheadRef.current) > 0.0005;
    if (!playheadMoved) return;
    lastCueSyncPlayheadRef.current = playhead;
    if (isPlaying || activeCameraIdRef.current === 'studio') return;
    const camCues = (sceneState.cameraLookCues ?? [])
      .filter((c) => c.kind === 'camera' && c.cameraId)
      .sort((a, b) => a.time - b.time);
    if (camCues.length === 0) return;
    let desiredCamId: string | null = null;
    for (const c of camCues) {
      if (c.time <= playhead + 0.0005) desiredCamId = c.cameraId!;
    }
    if (desiredCamId && desiredCamId !== activeCameraIdRef.current) {
      activeCameraIdRef.current = desiredCamId;
      updateStoryScene(
        (prev) =>
          prev.activeCameraId === desiredCamId ? prev : { ...prev, activeCameraId: desiredCamId! },
        false
      );
    }
  }, [playhead, isPlaying, sceneState.cameraLookCues, updateStoryScene]);

  const handleViewportSelectIds = useCallback(
    (ids: string[]) => {
      setSelectedIds(ids);
      const firstId = ids[0];
      if (!firstId) {
        setModifyContext(null);
        return;
      }
      if (sceneState.items.some((i) => i.id === firstId)) {
        setModifyContext({ kind: 'sceneItem', itemId: firstId });
      } else if (sceneState.lights.some((l) => l.id === firstId)) {
        setModifyContext({ kind: 'light', lightId: firstId });
      } else if ((sceneState.lightShafts ?? []).some((s) => s.id === firstId)) {
        setModifyContext({ kind: 'lightShaft', shaftId: firstId });
      } else if (sceneState.cameras.some((c) => c.id === firstId)) {
        setModifyContext({ kind: 'camera', cameraId: firstId });
      }
    },
    [sceneState.items, sceneState.lights, sceneState.lightShafts, sceneState.cameras]
  );

  const handleSelectAndFocus = useCallback(
    (id: string, kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera', shouldFocus = false) => {
      setSelectedIds([id]);
      if (kind === 'sceneItem') setModifyContext({ kind: 'sceneItem', itemId: id });
      else if (kind === 'light') setModifyContext({ kind: 'light', lightId: id });
      else if (kind === 'lightShaft') {
        setModifyContext({ kind: 'lightShaft', shaftId: id });
        setShaftHandleMode('whole');
      } else setModifyContext({ kind: 'camera', cameraId: id });
      if (shouldFocus) {
        viewportActionsRef.current?.focusTarget(id);
      }
    },
    []
  );

  // Upserts a keyframe into a keyframe array at current playhead (used by Auto-Key & Live Puppet Record)
  const upsertKeyframeIntoList = useCallback(
    (
      keyframes: StorySceneKeyframe[],
      payload: {
        position: [number, number, number];
        rotationDeg: [number, number, number];
        scale: [number, number, number];
        puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
        handPoses?: { left?: StoryHandPose; right?: StoryHandPose };
        expressionId?: string;
        visemeId?: string;
        faceParams?: StorySceneKeyframe['faceParams'];
        faceHeadPose?: StorySceneKeyframe['faceHeadPose'];
      },
      kind: 'transform' | 'pose' | 'face',
      tRaw: number,
      minDelta = 0.015
    ): StorySceneKeyframe[] => {
      const t = clampNum(Math.round(tRaw * 1000) / 1000, 0, 1);
      const nearIdx = keyframes.findIndex(
        (kf) => Math.abs(kf.time - t) < minDelta && (kf.kind ?? 'transform') === kind
      );
      const existing = nearIdx >= 0 ? keyframes[nearIdx] : null;
      const nextKf: StorySceneKeyframe = {
        id: existing ? existing.id : `kf_${uid()}`,
        time: t,
        kind,
        curvePreset: existing?.curvePreset,
        channelCurves: existing?.channelCurves,
        holdPose: existing?.holdPose,
        position: [...payload.position] as [number, number, number],
        rotationDeg: [...payload.rotationDeg] as [number, number, number],
        scale: [...payload.scale] as [number, number, number],
        puppetPose: payload.puppetPose ? { ...payload.puppetPose } : undefined,
        handPoses: payload.handPoses ? { ...payload.handPoses } : undefined,
        expressionId: payload.expressionId,
        visemeId: payload.visemeId,
      };
      return nearIdx >= 0
        ? keyframes.map((kf, idx) => (idx === nearIdx ? nextKf : kf))
        : [...keyframes, nextKf].sort((a, b) => a.time - b.time);
    },
    []
  );

  // Backward-compatible wrapper targeting root item fields
  const upsertKeyframeAtCurrentTime = useCallback(
    (
      item: StorySceneItem,
      kind: 'transform' | 'pose' | 'face',
      tRaw: number,
      minDelta = 0.015
    ): StorySceneKeyframe[] =>
      upsertKeyframeIntoList(
        item.keyframes,
        {
          position: item.position,
          rotationDeg: item.rotationDeg,
          scale: item.scale,
          puppetPose: item.puppetPose,
          handPoses: item.handPoses,
          expressionId: item.expressionId,
          visemeId: item.visemeId,
        },
        kind,
        tRaw,
        minDelta
      ),
    [upsertKeyframeIntoList]
  );

  const handleUpdateSceneItem = useCallback(
    (id: string, patch: Partial<StorySceneItem>) => {
      const tNow = playheadRef.current;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== id) return item;
            const activeLayer = getActiveTargetLayer(item);
            const isTransformEdit = Boolean(patch.position || patch.rotationDeg || patch.scale);

            if (!activeLayer.isBase && isTransformEdit) {
              // Apply transform edit into the active non-Base layer without overwriting Base root
              const baseOnlyItem: StorySceneItem = {
                ...item,
                animationLayers: [{ ...createDefaultBaseLayerMeta(), keyframes: [] }],
              };
              const baseEval = evaluateLayeredItemTransform(baseOnlyItem, tNow, prev.duration);
              const targetPos = patch.position ?? item.position;
              const targetRot = patch.rotationDeg ?? item.rotationDeg;
              const targetScale = patch.scale ?? item.scale;
              const layerPos: [number, number, number] =
                activeLayer.blendMode === 'additive'
                  ? [
                      Number((targetPos[0] - baseEval.position[0]).toFixed(2)),
                      Number((targetPos[1] - baseEval.position[1]).toFixed(2)),
                      Number((targetPos[2] - baseEval.position[2]).toFixed(2)),
                    ]
                  : targetPos;
              const layerRot: [number, number, number] =
                activeLayer.blendMode === 'additive'
                  ? [
                      Number((targetRot[0] - baseEval.rotationDeg[0]).toFixed(1)),
                      Number((targetRot[1] - baseEval.rotationDeg[1]).toFixed(1)),
                      Number((targetRot[2] - baseEval.rotationDeg[2]).toFixed(1)),
                    ]
                  : targetRot;
              const layerScale: [number, number, number] =
                activeLayer.blendMode === 'additive'
                  ? [
                      Number((targetScale[0] / Math.max(0.05, baseEval.scale[0])).toFixed(2)),
                      Number((targetScale[1] / Math.max(0.05, baseEval.scale[1])).toFixed(2)),
                      Number((targetScale[2] / Math.max(0.05, baseEval.scale[2])).toFixed(2)),
                    ]
                  : targetScale;

              const nonTransformPatch = { ...patch };
              delete nonTransformPatch.position;
              delete nonTransformPatch.rotationDeg;
              delete nonTransformPatch.scale;

              const withMeta = { ...item, ...nonTransformPatch };
              return commitLayerPatchToItem(withMeta, activeLayer.id, (layer) => {
                const nextKfs =
                  prev.autoKey || isRecording || layer.keyframes.length <= 1
                    ? upsertKeyframeIntoList(
                        layer.keyframes,
                        {
                          position: layerPos,
                          rotationDeg: layerRot,
                          scale: layerScale,
                          puppetPose: layer.puppetPose,
                          handPoses: layer.handPoses,
                          expressionId: layer.expressionId,
                          visemeId: layer.visemeId,
                        },
                        'transform',
                        tNow,
                        isRecording ? 0.018 : 0.025
                      )
                    : layer.keyframes;
                return { ...layer, keyframes: nextKfs };
              });
            }

            const updated = { ...item, ...patch };
            if (isTransformEdit) {
              if (prev.autoKey || isRecording) {
                updated.keyframes = upsertKeyframeAtCurrentTime(
                  updated,
                  'transform',
                  tNow,
                  isRecording ? 0.018 : 0.025
                );
              } else if (updated.keyframes.length <= 1) {
                updated.keyframes = [
                  {
                    id: updated.keyframes[0]?.id ?? `kf_${uid()}`,
                    time: updated.keyframes[0]?.time ?? 0,
                    kind: 'transform',
                    position: updated.position,
                    rotationDeg: updated.rotationDeg,
                    scale: updated.scale,
                  },
                ];
              }
            }
            return updated;
          }),
        }),
        {
          label: 'Edit Scene Item',
          coalesceKey: isRecording ? 'story:liveRecord' : `story:item:${id}`,
          coalesceWindowMs: isRecording ? 1500 : 600,
        }
      );
    },
    [isRecording, updateStoryScene, upsertKeyframeAtCurrentTime, upsertKeyframeIntoList]
  );

  const handleUpdateLight = useCallback(
    (id: string, patch: Partial<StoryLightItem>) => {
      updateStoryScene(
        (prev) => {
          const nextLights = prev.lights.map((l) => (l.id === id ? { ...l, ...patch } : l));
          const updated = nextLights.find((l) => l.id === id);
          let nextLook = prev.look;
          if (
            updated &&
            updated.kind === 'directional' &&
            !updated.isolateToTarget &&
            (patch.position || patch.target || patch.kind === 'directional')
          ) {
            const dx = updated.position[0] - updated.target[0];
            const dy = updated.position[1] - updated.target[1];
            const dz = updated.position[2] - updated.target[2];
            const dist = Math.hypot(dx, dy, dz);
            if (dist > 0.2) {
              const azDeg = Math.round(((Math.atan2(dx, dz) * 180) / Math.PI + 360) % 360);
              const elDeg = Math.round(
                Math.max(8, Math.min(85, (Math.asin(Math.max(-1, Math.min(1, dy / dist))) * 180) / Math.PI))
              );
              nextLook = {
                ...prev.look,
                sunAngleDeg: azDeg,
                sunElevationDeg: elDeg,
              };
            }
          }
          return {
            ...prev,
            look: nextLook,
            lights: nextLights,
          };
        },
        { label: 'Edit Light', coalesceKey: `story:light:${id}` }
      );
    },
    [updateStoryScene]
  );

  const handleUpdateCamera = useCallback(
    (id: string, patch: Partial<StoryCameraItem>) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameras: prev.cameras.map((cam) => (cam.id === id ? { ...cam, ...patch } : cam)),
        }),
        { label: 'Edit Camera', coalesceKey: `story:camera:${id}` }
      );
    },
    [updateStoryScene]
  );

  const handleToggleVisibility = useCallback(
    (id: string, kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera') => {
      if (kind === 'sceneItem') {
        updateStoryScene((prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === id ? { ...item, visible: !item.visible } : item
          ),
        }));
      } else if (kind === 'light') {
        updateStoryScene((prev) => ({
          ...prev,
          lights: prev.lights.map((l) =>
            l.id === id ? { ...l, visible: !l.visible } : l
          ),
        }));
      } else if (kind === 'lightShaft') {
        updateStoryScene((prev) => ({
          ...prev,
          lightShafts: (prev.lightShafts ?? []).map((s) =>
            s.id === id ? { ...s, enabled: !s.enabled } : s
          ),
        }));
      } else if (kind === 'camera') {
        updateStoryScene((prev) => ({
          ...prev,
          cameras: prev.cameras.map((c) =>
            c.id === id ? { ...c, visible: c.visible === false ? true : false } : c
          ),
        }));
      }
    },
    [updateStoryScene]
  );

  const handleToggleCameraIcons = useCallback(() => {
    updateStoryScene((prev) => ({
      ...prev,
      showCameraIcons: prev.showCameraIcons === true ? false : true,
    }));
  }, [updateStoryScene]);

  const handleToggleLightIcons = useCallback(() => {
    updateStoryScene((prev) => ({
      ...prev,
      showLightIcons: prev.showLightIcons === false ? true : false,
    }));
  }, [updateStoryScene]);

  const handleToggleLock = useCallback(
    (id: string, kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera') => {
      updateStoryScene((prev) => ({
        ...prev,
        items:
          kind === 'sceneItem'
            ? prev.items.map((i) => (i.id === id ? { ...i, locked: !i.locked } : i))
            : prev.items,
        lights:
          kind === 'light'
            ? prev.lights.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l))
            : prev.lights,
        lightShafts:
          kind === 'lightShaft'
            ? (prev.lightShafts ?? []).map((s) =>
                s.id === id ? { ...s, locked: !s.locked } : s
              )
            : prev.lightShafts,
        cameras:
          kind === 'camera'
            ? prev.cameras.map((c) => (c.id === id ? { ...c, locked: !c.locked } : c))
            : prev.cameras,
      }));
    },
    [updateStoryScene]
  );

  const handleDeleteSceneEntity = useCallback(
    (id: string, kind: 'sceneItem' | 'light' | 'lightShaft' | 'camera') => {
      if (kind === 'lightShaft') {
        setShaftDrawState((prev) => (prev?.shaftId === id ? null : prev));
      }
      updateStoryScene(
        (prev) => ({
          ...prev,
          activeCameraId:
            kind === 'camera' && prev.activeCameraId === id ? 'studio' : prev.activeCameraId,
          cameras: kind === 'camera' ? prev.cameras.filter((c) => c.id !== id) : prev.cameras,
          lights: kind === 'light' ? prev.lights.filter((l) => l.id !== id) : prev.lights,
          lightShafts:
            kind === 'lightShaft'
              ? (prev.lightShafts ?? []).filter((s) => s.id !== id)
              : kind === 'sceneItem'
              ? (prev.lightShafts ?? []).map((s) =>
                  s.anchorItemId === id ? { ...s, anchorItemId: null } : s
                )
              : prev.lightShafts,
          look:
            kind === 'light' && prev.look.soloLightId === id
              ? { ...prev.look, soloLightId: null }
              : prev.look,
          items:
            kind === 'sceneItem'
              ? prev.items
                  .filter((i) => i.id !== id)
                  .map((i) =>
                    i.parentItemId === id
                      ? { ...i, parentItemId: null, attachJoint: undefined }
                      : i
                  )
              : prev.items,
        }),
        true
      );
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      setModifyContext((prev) => {
        if (!prev) return null;
        if (prev.kind === 'sceneItem' && prev.itemId === id) return null;
        if (prev.kind === 'light' && prev.lightId === id) return null;
        if (prev.kind === 'lightShaft' && prev.shaftId === id) return null;
        if (prev.kind === 'camera' && prev.cameraId === id) return null;
        return prev;
      });
    },
    [updateStoryScene]
  );

  const handleAttachPropToParent = useCallback(
    (propId: string, parentItemId: string | null, attachJoint?: StoryAttachJoint) => {
      const targetItem = sceneState.items.find((i) => i.id === propId);
      const parentItem = parentItemId
        ? sceneState.items.find((i) => i.id === parentItemId)
        : null;
      const isFx = targetItem?.kind === 'fx';
      const resolvedJoint: StoryAttachJoint | undefined = parentItemId
        ? parentItem?.kind === 'object'
          ? 'root'
          : attachJoint ?? (isFx ? 'head' : 'rightHand')
        : undefined;
      const defaultAttachOffset: [number, number, number] = !parentItemId
        ? [0.8, 0, 0]
        : isFx && resolvedJoint === 'head'
        ? [0, 0.35, 0]
        : [0, 0, 0];
      handleUpdateSceneItem(propId, {
        parentItemId,
        attachJoint: resolvedJoint,
        position: defaultAttachOffset,
      });
    },
    [handleUpdateSceneItem, sceneState.items]
  );

  const handleAddLight = useCallback(
    (kind: 'directional' | 'point' = 'point') => {
      const hasCanonicalSun = sceneState.lights.some((l) => l.id === 'light_key_sun');
      const hasAnySun = sceneState.lights.some((l) => l.kind === 'directional');
      const isSun = kind === 'directional';
      const newId = isSun && !hasCanonicalSun ? 'light_key_sun' : `light_${uid()}`;
      const idx = sceneState.lights.length + 1;
      const newLight: StoryLightItem = isSun
        ? {
            id: newId,
            name: hasAnySun ? `Sun Light ${idx}` : 'Key Sun Light',
            kind: 'directional',
            color: '#FFF5E0',
            intensity: 1.75,
            softness: 0.45,
            castShadow: true,
            position: [6, 10, 7],
            target: [0, 0.8, 0],
            visible: true,
            locked: false,
          }
        : {
            id: newId,
            name: `Studio Light ${idx}`,
            kind: 'point',
            color: '#FFF2C8',
            intensity: 1.4,
            softness: 0.55,
            castShadow: false,
            position: [2.2, 2.8, 2.4],
            target: [0, 0.85, 0],
            visible: true,
            locked: false,
          };
      updateStoryScene(
        (prev) => ({
          ...prev,
          lights: isSun ? [newLight, ...prev.lights] : [...prev.lights, newLight],
        }),
        { label: isSun ? 'Add Key Sun Light' : 'Add Studio Light' }
      );
      setSelectedIds([newId]);
      setModifyContext({ kind: 'light', lightId: newId });
      setLeftTab('scene');
    },
    [sceneState.lights, updateStoryScene]
  );

  const handleAddCamera = useCallback(() => {
    const pose = viewportActionsRef.current?.getCameraPose();
    const newId = `cam_${uid()}`;
    const idx = sceneState.cameras.length + 1;
    const newCam: StoryCameraItem = {
      id: newId,
      name: `Camera ${idx}`,
      position: pose?.position ?? [3.2, 2.2, 5.2],
      target: pose?.target ?? [0, 0.85, 0],
      fov: pose?.fov ?? 45,
      locked: false,
      dofEnabled: false,
      lookAtItemId: null,
    };
    if (switchLiveOnAdd) {
      setActiveViewAngle(null);
      lastCueSyncPlayheadRef.current = playheadRef.current;
      activeCameraIdRef.current = newId;
      viewportActionsRef.current?.clearCameraPoseOverride();
      setCameraPoseDirty(false);
    }
    updateStoryScene(
      (prev) => ({
        ...prev,
        cameras: [...prev.cameras, newCam],
        ...(switchLiveOnAdd ? { activeCameraId: newId } : {}),
      }),
      true
    );
    setSelectedIds([newId]);
    setModifyContext({ kind: 'camera', cameraId: newId });
    setLeftTab('scene');
  }, [sceneState.cameras.length, switchLiveOnAdd, updateStoryScene]);

  const handleMatchCameraToCurrentView = useCallback(
    (camId: string) => {
      const pose = viewportActionsRef.current?.getCameraPose();
      if (!pose) return;
      handleUpdateCamera(camId, {
        position: pose.position,
        target: pose.target,
        fov: pose.fov,
      });
    },
    [handleUpdateCamera]
  );

  const handleApplyBackdrop = useCallback(
    (backdropId: string) => {
      const bd = STORY_BACKDROPS.find((b) => b.id === backdropId);
      if (!bd) return;
      updateStoryScene(
        (prev) => {
          const nextWorldImported = Boolean(bd.worldImported);
          return {
            ...prev,
            worldImported: nextWorldImported,
            items: regroundStoryItemsForWorldToggle(
              prev.items,
              prev.worldImported,
              nextWorldImported,
              currentLevel
            ),
            cameras: shiftStoryCamerasForWorldToggle(
              prev.cameras,
              prev.worldImported,
              nextWorldImported,
              currentLevel
            ),
            look: {
              ...prev.look,
              backdropId: bd.id,
              skyColor: bd.skyColor,
              fogColor: bd.skyColor,
            },
          };
        },
        true
      );
    },
    [currentLevel, updateStoryScene]
  );

  const handleAddAssetToScene = useCallback(
    (asset: StoryAssetPreviewTarget, dropPosition?: [number, number, number]) => {
      if (asset.kind === 'backdrop') {
        handleApplyBackdrop(asset.backdropId);
        return;
      }
      if (asset.kind === 'animation') {
        const targetChar =
          activeCharacter ?? sceneState.items.find((i) => i.kind === 'character') ?? null;
        if (targetChar) {
          const cal = asset.preset.calibration ?? {};
          const mask =
            asset.preset.defaultBodyMask ??
            (asset.preset.upperBodyFriendly ? 'upperBody' : 'fullBody');
          const safeDur = Math.max(1, sceneState.duration);
          const trimStart = Math.max(0, Math.min(0.95, cal.trimStartNorm ?? 0));
          const trimEnd = Math.max(trimStart + 0.05, Math.min(1, cal.trimEndNorm ?? 1));
          const speed = cal.speed ?? 1;
          const srcDur = Math.max(0.25, asset.preset.duration || 1.2);
          const trimmedSec = srcDur * (trimEnd - trimStart);
          const clipNorm = clampNum(trimmedSec / Math.max(0.1, speed) / safeDur, 0.05, 0.92);
          const existing = targetChar.motionChain ?? [];
          const isOverlayMask = mask !== 'fullBody';
          const baseOnly = existing.filter((s) => !s.bodyMask || s.bodyMask === 'fullBody');
          const baseSpans = resolveMotionChainSpans(baseOnly);
          const lastEnd =
            baseSpans.length > 0
              ? baseSpans[baseSpans.length - 1].startTime +
                baseSpans[baseSpans.length - 1].durationNorm
              : 0;
          const startTime = isOverlayMask
            ? clampNum(playhead, 0, 0.92)
            : clampNum(lastEnd, 0, 0.92);
          const step: StoryMotionChainStep = {
            id: `mstep_${uid()}`,
            slot: asset.preset.slot,
            label: asset.preset.name,
            presetId: asset.preset.id,
            speed,
            mirror: Boolean(cal.mirror),
            holdPose: false,
            loop: asset.preset.loop,
            blendIn: 0.25,
            blendOut: 0.25,
            startTime,
            durationNorm: clampNum(clipNorm, 0.05, Math.max(0.05, 1 - startTime)),
            sourceDurationSec: srcDur,
            trimStartSec: trimStart * srcDur,
            bodyMask: mask,
            autoTravel: isLocomotionSlot(asset.preset.slot) ? !cal.lockRootXZ : undefined,
            mixControl:
              cal.lockRootXZ || cal.lockRootY || cal.hipRotationWeight !== undefined
                ? {
                    lockRootXZ: cal.lockRootXZ,
                    lockRootY: cal.lockRootY,
                    hipRotationWeight: cal.hipRotationWeight,
                  }
                : undefined,
          };
          handleUpdateSceneItem(targetChar.id, {
            motionChain: [...existing, step],
            puppetPose: undefined,
          });
          setSelectedIds([targetChar.id]);
        }
        return;
      }
      const newId = `story_${uid()}`;
      const nonAudioItems = sceneState.items.filter((i) => i.kind !== 'audio');
      const isOccupied = (cx: number, cz: number) =>
        nonAudioItems.some(
          (item) => Math.hypot(item.position[0] - cx, item.position[2] - cz) < 0.65
        );
      const candidateX = [0, -1.25, 1.25, -2.5, 2.5, -3.75, 3.75];
      const freeX = candidateX.find((x) => !isOccupied(x, 0));
      const defaultX =
        freeX !== undefined ? freeX : ((nonAudioItems.length % 5) - 2) * 1.25;
      const spawnX = dropPosition ? dropPosition[0] : defaultX;
      const spawnZ = dropPosition ? dropPosition[2] : 0;
      const defaultTerrainY =
        sceneState.worldImported && currentLevel
          ? Math.round(sampleStoryWorldGroundY(currentLevel, spawnX, spawnZ) * 1000) / 1000
          : 0;
      const spawnY = dropPosition
        ? sceneState.worldImported
          ? dropPosition[1]
          : 0
        : defaultTerrainY;
      const spawnPos: [number, number, number] = [spawnX, spawnY, spawnZ];

      let newItem: StorySceneItem;
      if (asset.kind === 'character') {
        const targetEntityId =
          'entityId' in asset.actorTarget ? asset.actorTarget.entityId : undefined;
        const linkedAssetId =
          asset.actorTarget.kind === 'customAsset'
            ? asset.actorTarget.assetId
            : asset.actorTarget.kind === 'builtInHero'
            ? store.currentProject?.heroCustomAssetId
            : targetEntityId
            ? store.currentLevel?.entities.find((e) => e.id === targetEntityId)?.customAssetId
            : undefined;
        const linkedAssetMeta = linkedAssetId
          ? store.customAssets.find((a) => a.id === linkedAssetId)
          : undefined;
        const inheritedSpringChains = cloneSpringBoneChains(linkedAssetMeta?.springBoneChains);
        newItem = {
          id: newId,
          kind: 'character',
          name: asset.name,
          subtitle: asset.subtitle,
          actorTarget: asset.actorTarget,
          position: spawnPos,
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
          puppetMode: 'FK',
          puppetSymmetry: false,
          puppetClamp: true,
          keepFeetPlanted: true,
          autoBalance: true,
          livingLife: createDefaultLivingLife(),
          secondaryMotion: {
            enabled: false,
            bounciness: 0.45,
            damping: 0.55,
            drag: 0.35,
          },
          ...(inheritedSpringChains.length > 0 ? { springBoneChains: inheritedSpringChains } : {}),
          clipStart: 0,
          clipDuration: 1,
          loop: true,
          volume: 1,
          keyframes: [
            {
              id: `kf_${uid()}`,
              time: 0,
              kind: 'transform',
              position: spawnPos,
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
            },
          ],
        };
      } else if (asset.kind === 'fx') {
        const fxSpawnPos: [number, number, number] = [
          spawnPos[0],
          dropPosition ? spawnPos[1] : spawnPos[1] + (asset.fxItem.defaultSpawnHeight ?? 0),
          spawnPos[2],
        ];
        newItem = {
          id: newId,
          kind: 'fx',
          name: asset.name,
          subtitle: asset.subtitle,
          fxCatalogId: asset.fxItem.id,
          fxCategory: asset.fxItem.category,
          fxAccentHex: asset.fxItem.accentHex,
          fxLayers: cloneStoryFxLayers(asset.fxItem.layers),
          fxTiming: {
            mode: 'always',
            startNorm: 0,
            endNorm: 1,
          },
          fxShowBeacon: true,
          position: fxSpawnPos,
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
          locked: false,
          animSlot: 'idle',
          animSpeed: 1,
          clipStart: 0,
          clipDuration: 1,
          loop: true,
          volume: 1,
          keyframes: [
            {
              id: `kf_${uid()}`,
              time: 0,
              kind: 'transform',
              position: fxSpawnPos,
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
            },
          ],
        };
      } else if (asset.kind === 'audio') {
        newItem = {
          id: newId,
          kind: 'audio',
          name: asset.name,
          subtitle: asset.subtitle,
          audioClipId: asset.audioClip.id,
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
          locked: false,
          animSlot: 'idle',
          animSpeed: 1,
          clipStart: clampNum(playhead, 0, 0.85),
          clipDuration: clampNum(
            asset.audioClip.durationSec / Math.max(1, sceneState.duration),
            0.08,
            1
          ),
          clipTrimStart: 0,
          loop: false,
          volume: 0.85,
          keyframes: [],
        };
      } else {
        const linkedObjMeta = asset.customAssetId
          ? store.customAssets.find((a) => a.id === asset.customAssetId)
          : undefined;
        const inheritedObjSpringChains = cloneSpringBoneChains(linkedObjMeta?.springBoneChains);
        newItem = {
          id: newId,
          kind: 'object',
          name: asset.name,
          subtitle: asset.subtitle,
          customAssetId: asset.customAssetId,
          entityKind: asset.entityKind,
          styleTint: asset.styleTint,
          roughness: 0.65,
          textureStyle: 'default',
          propPhysics: {
            mode: 'static',
            gravityScale: 1.0,
            bounciness: 0.42,
            friction: 0.55,
          },
          ...(inheritedObjSpringChains.length > 0
            ? { springBoneChains: inheritedObjSpringChains }
            : {}),
          position: spawnPos,
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          visible: true,
          locked: false,
          animSlot: 'idle',
          animSpeed: 1,
          clipStart: 0,
          clipDuration: 1,
          loop: true,
          volume: 1,
          keyframes: [
            {
              id: `kf_${uid()}`,
              time: 0,
              kind: 'transform',
              position: spawnPos,
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
            },
          ],
        };
      }

      updateStoryScene(
        (prev) => ({
          ...prev,
          items: [...prev.items, newItem],
        }),
        true
      );
      setSelectedIds([newId]);
      setModifyContext({ kind: 'sceneItem', itemId: newId });
    },
    [
      handleApplyBackdrop,
      playhead,
      sceneState.duration,
      sceneState.items,
      store.currentLevel?.entities,
      store.currentProject?.heroCustomAssetId,
      store.customAssets,
      updateStoryScene,
    ]
  );

  // Keyframe CRUD (layer-aware: records/edits onto active target layer)
  const handleAddKeyframeForSelected = useCallback(() => {
    const targetIds = selectedIds.filter((id) =>
      sceneState.items.some((i) => i.id === id && i.kind !== 'audio')
    );
    if (targetIds.length === 0) return;
    const t = clampNum(Math.round(playhead * 1000) / 1000, 0, 1);
    updateStoryScene(
      (prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (!targetIds.includes(item.id) || item.kind === 'audio') return item;
          const activeLayer = getActiveTargetLayer(item);
          return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
            ...layer,
            keyframes: upsertKeyframeIntoList(
              layer.keyframes,
              {
                position: layer.isBase
                  ? item.position
                  : activeLayer.blendMode === 'additive'
                  ? [0, 0, 0]
                  : item.position,
                rotationDeg: layer.isBase
                  ? item.rotationDeg
                  : activeLayer.blendMode === 'additive'
                  ? [0, 0, 0]
                  : item.rotationDeg,
                scale: layer.isBase
                  ? item.scale
                  : activeLayer.blendMode === 'additive'
                  ? [1, 1, 1]
                  : item.scale,
                puppetPose: layer.puppetPose,
                handPoses: layer.handPoses,
                expressionId: layer.expressionId,
                visemeId: layer.visemeId,
              },
              layer.puppetPose ? 'pose' : 'transform',
              t,
              0.02
            ),
          }));
        }),
      }),
      true
    );
  }, [playhead, sceneState.items, selectedIds, updateStoryScene, upsertKeyframeIntoList]);

  const handleMoveKeyframe = useCallback(
    (itemId: string, kfId: string, nextTime: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
              ...layer,
              keyframes: layer.keyframes
                .map((kf) =>
                  kf.id === kfId ? { ...kf, time: clampNum(nextTime, 0, 1) } : kf
                )
                .sort((a, b) => a.time - b.time),
            }));
          }),
        }),
        { label: 'Move Keyframe', coalesceKey: `story:moveKf:${itemId}:${kfId}` }
      );
    },
    [updateStoryScene]
  );

  const handleUpdateKeyframe = useCallback(
    (itemId: string, kfId: string, patch: Partial<StorySceneKeyframe>) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
              ...layer,
              keyframes: layer.keyframes
                .map((kf) => (kf.id === kfId ? { ...kf, ...patch } : kf))
                .sort((a, b) => a.time - b.time),
            }));
          }),
        }),
        { label: 'Edit Keyframe', coalesceKey: `story:editKf:${itemId}:${kfId}` }
      );
    },
    [updateStoryScene]
  );

  const handleToggleHoldKeyframe = useCallback(
    (itemId: string, kfId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
              ...layer,
              keyframes: layer.keyframes.map((kf) =>
                kf.id === kfId
                  ? {
                      ...kf,
                      holdPose: !kf.holdPose,
                      curvePreset: !kf.holdPose ? 'stepped' : 'linear',
                    }
                  : kf
              ),
            }));
          }),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleDuplicateKeyframe = useCallback(
    (itemId: string, kfId: string) => {
      const newKfId = `kf_${uid()}`;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            const orig = activeLayer.keyframes.find((k) => k.id === kfId);
            if (!orig) return item;
            const copy: StorySceneKeyframe = {
              ...orig,
              id: newKfId,
              time: clampNum(orig.time + 0.06, 0, 1),
            };
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
              ...layer,
              keyframes: [...layer.keyframes, copy].sort((a, b) => a.time - b.time),
            }));
          }),
        }),
        true
      );
      setModifyContext({ kind: 'keyframe', itemId, keyframeId: newKfId });
    },
    [updateStoryScene]
  );

  const handleDeleteKeyframe = useCallback(
    (itemId: string, kfId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
              ...layer,
              keyframes: layer.keyframes.filter((kf) => kf.id !== kfId),
            }));
          }),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'keyframe' && prev.keyframeId === kfId
          ? { kind: 'sceneItem', itemId }
          : prev
      );
    },
    [updateStoryScene]
  );

  const handleUpdateLayerKeyframes = useCallback(
    (
      itemId: string,
      layerId: string,
      nextKeyframes: StorySceneKeyframe[],
      undoOpt:
        | boolean
        | { recordUndo?: boolean; label?: string; coalesceKey?: string; coalesceWindowMs?: number } = true
    ) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? commitLayerPatchToItem(item, layerId, (layer) => ({
                  ...layer,
                  keyframes: [...nextKeyframes].sort((a, b) => a.time - b.time),
                }))
              : item
          ),
        }),
        typeof undoOpt === 'boolean'
          ? undoOpt
            ? { label: 'Edit Curves', coalesceKey: `story:curves:${itemId}:${layerId}` }
            : false
          : undoOpt
      );
    },
    [updateStoryScene]
  );

  // Animation Layers CRUD (Base + Stacked Upper Layers)
  const handleSelectAnimLayer = useCallback(
    (itemId: string, layerId: string) => {
      updateStoryScene((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === itemId ? { ...item, activeLayerId: layerId } : item
        ),
      }));
      setModifyContext({ kind: 'animLayer', itemId, layerId });
    },
    [updateStoryScene]
  );

  const handleAddAnimLayer = useCallback(
    (itemId: string) => {
      const newLayerId = `layer_${uid()}`;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const layers = getNormalizedItemLayers(item);
            const upperCount = layers.length - 1;
            const newLayer: StoryAnimationLayer = {
              id: newLayerId,
              name: `Layer ${upperCount + 1}`,
              isBase: false,
              visible: true,
              solo: false,
              weight: 1,
              blendMode: 'override',
              mask: 'fullBody',
              fadeIn: 0,
              fadeOut: 0,
              keyframes: [],
            };
            const baseMeta = {
              ...layers[0],
              keyframes: [],
              puppetPose: undefined,
              handPoses: undefined,
              expressionId: undefined,
              visemeId: undefined,
            };
            return {
              ...item,
              activeLayerId: newLayerId,
              animationLayers: [baseMeta, ...layers.slice(1), newLayer],
            };
          }),
        }),
        true
      );
      setModifyContext({ kind: 'animLayer', itemId, layerId: newLayerId });
    },
    [updateStoryScene]
  );

  const handleDuplicateAnimLayer = useCallback(
    (itemId: string, layerId: string) => {
      const newLayerId = `layer_${uid()}`;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const layers = getNormalizedItemLayers(item);
            const idx = layers.findIndex((l) => l.id === layerId);
            const src = layers[idx] ?? layers[0];
            const copy: StoryAnimationLayer = {
              ...src,
              id: newLayerId,
              name: `${src.name} Copy`,
              isBase: false,
              keyframes: src.keyframes.map((k) => ({ ...k, id: `kf_${uid()}` })),
              puppetPose: src.puppetPose ? { ...src.puppetPose } : undefined,
              handPoses: src.handPoses ? { ...src.handPoses } : undefined,
            };
            const baseMeta = {
              ...layers[0],
              keyframes: [],
              puppetPose: undefined,
              handPoses: undefined,
              expressionId: undefined,
              visemeId: undefined,
            };
            const upper = [...layers.slice(1)];
            const insertAt = idx <= 0 ? upper.length : idx;
            upper.splice(insertAt, 0, copy);
            return {
              ...item,
              activeLayerId: newLayerId,
              animationLayers: [baseMeta, ...upper],
            };
          }),
        }),
        true
      );
      setModifyContext({ kind: 'animLayer', itemId, layerId: newLayerId });
    },
    [updateStoryScene]
  );

  const handleUpdateAnimLayer = useCallback(
    (itemId: string, layerId: string, patch: Partial<StoryAnimationLayer>) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? commitLayerPatchToItem(item, layerId, (layer) => ({
                  ...layer,
                  ...patch,
                  isBase: layer.isBase,
                  blendMode: layer.isBase ? 'override' : patch.blendMode ?? layer.blendMode,
                }))
              : item
          ),
        }),
        { label: 'Edit Animation Layer', coalesceKey: `story:layer:${itemId}:${layerId}` }
      );
    },
    [updateStoryScene]
  );

  const handleDeleteAnimLayer = useCallback(
    (itemId: string, layerId: string) => {
      if (layerId === BASE_LAYER_ID) return;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const layers = getNormalizedItemLayers(item);
            const upper = layers.slice(1).filter((l) => l.id !== layerId);
            const baseMeta = {
              ...layers[0],
              keyframes: [],
              puppetPose: undefined,
              handPoses: undefined,
              expressionId: undefined,
              visemeId: undefined,
            };
            const nextActive =
              item.activeLayerId === layerId
                ? upper[upper.length - 1]?.id ?? BASE_LAYER_ID
                : item.activeLayerId ?? BASE_LAYER_ID;
            return {
              ...item,
              activeLayerId: nextActive,
              animationLayers: [baseMeta, ...upper],
            };
          }),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'animLayer' && prev.layerId === layerId
          ? { kind: 'animLayer', itemId, layerId: BASE_LAYER_ID }
          : prev
      );
    },
    [updateStoryScene]
  );

  const handleReorderAnimLayers = useCallback(
    (itemId: string, fromUpperIdx: number, toUpperIdx: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const layers = getNormalizedItemLayers(item);
            const upper = [...layers.slice(1)];
            if (
              fromUpperIdx < 0 ||
              fromUpperIdx >= upper.length ||
              toUpperIdx < 0 ||
              toUpperIdx >= upper.length
            ) {
              return item;
            }
            const [moved] = upper.splice(fromUpperIdx, 1);
            upper.splice(toUpperIdx, 0, moved);
            const baseMeta = {
              ...layers[0],
              keyframes: [],
              puppetPose: undefined,
              handPoses: undefined,
              expressionId: undefined,
              visemeId: undefined,
            };
            return {
              ...item,
              animationLayers: [baseMeta, ...upper],
            };
          }),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleMergeAnimLayerDown = useCallback(
    (itemId: string, layerId: string) => {
      let targetAfterMerge = BASE_LAYER_ID;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const merged = mergeLayerDown(item, layerId, prev.duration, () => `kf_${uid()}`);
            targetAfterMerge = merged.activeLayerId ?? BASE_LAYER_ID;
            return merged;
          }),
        }),
        true
      );
      setModifyContext({ kind: 'animLayer', itemId, layerId: targetAfterMerge });
    },
    [updateStoryScene]
  );

  const handleFlattenAllAnimLayers = useCallback(
    (itemId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) =>
            item.id === itemId
              ? bakeAllLayersToBase(item, prev.duration, () => `kf_${uid()}`)
              : item
          ),
        }),
        true
      );
      setModifyContext({ kind: 'animLayer', itemId, layerId: BASE_LAYER_ID });
    },
    [updateStoryScene]
  );

  // Motion Preset & Chain Timeline Clips
  const handleApplyMotionToCharacter = useCallback(
    (preset: StoryMotionPresetDef, speed: number, mirror: boolean) => {
      if (!activeCharacter) return;
      const def =
        getStoryMotionPresetDefault(preset.id) ??
        getStoryMotionPresetDefault(preset.slot);
      handleUpdateSceneItem(activeCharacter.id, {
        animSlot: preset.slot,
        animSpeed: def?.speed ?? speed,
        animMirror: def?.mirror ?? mirror,
        puppetPose: def?.puppetPose ? { ...def.puppetPose } : undefined,
        handPoses:
          def?.handPoses ?? def?.mixControl?.handPoses
            ? { ...(def.handPoses ?? def.mixControl?.handPoses) }
            : undefined,
      });
    },
    [activeCharacter, handleUpdateSceneItem]
  );

  const handleAddMotionToChain = useCallback(
    (step: StoryMotionChainStep) => {
      if (!activeCharacter) return;
      const def =
        getStoryMotionPresetDefault(step.presetId) ??
        getStoryMotionPresetDefault(step.slot);
      const existing = activeCharacter.motionChain ?? [];
      const isOverlayMask = Boolean(step.bodyMask && step.bodyMask !== 'fullBody');
      const baseOnly = existing.filter((s) => !s.bodyMask || s.bodyMask === 'fullBody');
      const baseSpans = resolveMotionChainSpans(baseOnly);
      const lastEnd =
        baseSpans.length > 0
          ? baseSpans[baseSpans.length - 1].startTime +
            baseSpans[baseSpans.length - 1].durationNorm
          : 0;
      const startTime = isOverlayMask
        ? clampNum(playhead, 0, 0.92)
        : clampNum(lastEnd, 0, 0.92);
      const durationNorm = clampNum(step.durationNorm ?? 0.25, 0.05, 1 - startTime);
      const safeSceneDur = Math.max(1, sceneState.duration);
      let detectedSourceSec = step.sourceDurationSec;
      const actorTarget = activeCharacter.actorTarget;
      if (detectedSourceSec === undefined && actorTarget?.kind === 'customAsset') {
        const asset = store.customAssets.find((a) => a.id === actorTarget.assetId);
        const matchingCustom = asset?.customAnimations?.find(
          (p) => p.id === step.presetId || p.slot === step.slot
        );
        if (matchingCustom && matchingCustom.duration > 0.15) {
          detectedSourceSec = matchingCustom.duration;
        }
      }
      const fallbackSourceSec = Math.max(
        0.25,
        durationNorm * safeSceneDur * Math.max(0.25, step.speed)
      );
      const isLoco = isLocomotionSlot(step.slot);
      const withSpan: StoryMotionChainStep = {
        ...step,
        startTime,
        durationNorm,
        speed: def?.speed ?? step.speed,
        blendIn: def?.blendIn ?? step.blendIn,
        blendOut: def?.blendOut ?? step.blendOut,
        mirror: def?.mirror ?? step.mirror,
        loop: def?.loop ?? step.loop,
        holdPose: def?.holdPose ?? step.holdPose,
        puppetPose: def?.puppetPose ? { ...def.puppetPose } : step.puppetPose,
        walkGait: def?.walkGait ?? step.walkGait,
        mixControl: {
          ...(step.mixControl ?? {}),
          ...(def?.mixControl ?? {}),
          handPoses:
            def?.handPoses ?? def?.mixControl?.handPoses ?? step.mixControl?.handPoses,
        },
        sourceDurationSec: Math.max(fallbackSourceSec, detectedSourceSec ?? 0),
        trimStartSec: step.trimStartSec ?? 0,
        autoTravel: isLoco ? (step.autoTravel ?? true) : step.autoTravel,
      };
      handleUpdateSceneItem(activeCharacter.id, {
        motionChain: [...existing, withSpan],
        puppetPose: def?.puppetPose ? { ...def.puppetPose } : undefined,
        handPoses:
          def?.handPoses ?? def?.mixControl?.handPoses
            ? { ...(def.handPoses ?? def.mixControl?.handPoses) }
            : undefined,
      });
    },
    [activeCharacter, handleUpdateSceneItem, playhead, sceneState.duration, store.customAssets]
  );

  const handleCommitAnimToTimeline = useCallback(
    (
      charId: string,
      preset: CustomMotionPreset,
      cal: MotionImportCalibration,
      mask: StoryAnimLayerMask
    ) => {
      const targetChar = sceneState.items.find((i) => i.id === charId);
      if (!targetChar) return;
      const safeDur = Math.max(1, sceneState.duration);
      const trimStart = Math.max(0, Math.min(0.95, cal.trimStartNorm ?? 0));
      const trimEnd = Math.max(trimStart + 0.05, Math.min(1, cal.trimEndNorm ?? 1));
      const speed = cal.speed ?? 1;
      const srcDur = Math.max(0.25, preset.duration || 1.2);
      const trimmedSec = srcDur * (trimEnd - trimStart);
      const clipNorm = clampNum(trimmedSec / Math.max(0.1, speed) / safeDur, 0.05, 0.92);
      const existing = targetChar.motionChain ?? [];
      const isOverlayMask = mask !== 'fullBody';
      const baseOnly = existing.filter((s) => !s.bodyMask || s.bodyMask === 'fullBody');
      const baseSpans = resolveMotionChainSpans(baseOnly);
      const lastEnd =
        baseSpans.length > 0
          ? baseSpans[baseSpans.length - 1].startTime +
            baseSpans[baseSpans.length - 1].durationNorm
          : 0;
      const startTime = isOverlayMask
        ? clampNum(playhead, 0, 0.92)
        : clampNum(lastEnd, 0, 0.92);
      const hasCalWristL =
        Math.abs(cal.leftWristBendDeg ?? 0) > 0.05 ||
        Math.abs(cal.leftWristRotateDeg ?? 0) > 0.05;
      const hasCalWristR =
        Math.abs(cal.rightWristBendDeg ?? 0) > 0.05 ||
        Math.abs(cal.rightWristRotateDeg ?? 0) > 0.05;
      const hasCalHands = Boolean(
        cal.handPoses?.left || cal.handPoses?.right || hasCalWristL || hasCalWristR
      );
      const mergedHandPoses = hasCalHands
        ? {
            ...(cal.handPoses?.left || hasCalWristL
              ? {
                  left: {
                    ...(cal.handPoses?.left ?? {
                      fingerBend: 0.2,
                      thumbBend: 0.22,
                      indexBend: 0.2,
                      middleBend: 0.2,
                      ringBend: 0.2,
                      pinkyBend: 0.2,
                    }),
                    indexBend: cal.handPoses?.left?.indexBend ?? cal.handPoses?.left?.fingerBend ?? 0.2,
                    middleBend: cal.handPoses?.left?.middleBend ?? cal.handPoses?.left?.fingerBend ?? 0.2,
                    ringBend: cal.handPoses?.left?.ringBend ?? cal.handPoses?.left?.fingerBend ?? 0.2,
                    pinkyBend: cal.handPoses?.left?.pinkyBend ?? cal.handPoses?.left?.fingerBend ?? 0.2,
                    wristBendDeg: cal.leftWristBendDeg ?? 0,
                    wristRotateDeg: cal.leftWristRotateDeg ?? 0,
                  },
                }
              : {}),
            ...(cal.handPoses?.right || hasCalWristR
              ? {
                  right: {
                    ...(cal.handPoses?.right ?? {
                      fingerBend: 0.2,
                      thumbBend: 0.22,
                      indexBend: 0.2,
                      middleBend: 0.2,
                      ringBend: 0.2,
                      pinkyBend: 0.2,
                    }),
                    indexBend: cal.handPoses?.right?.indexBend ?? cal.handPoses?.right?.fingerBend ?? 0.2,
                    middleBend: cal.handPoses?.right?.middleBend ?? cal.handPoses?.right?.fingerBend ?? 0.2,
                    ringBend: cal.handPoses?.right?.ringBend ?? cal.handPoses?.right?.fingerBend ?? 0.2,
                    pinkyBend: cal.handPoses?.right?.pinkyBend ?? cal.handPoses?.right?.fingerBend ?? 0.2,
                    wristBendDeg: cal.rightWristBendDeg ?? 0,
                    wristRotateDeg: cal.rightWristRotateDeg ?? 0,
                  },
                }
              : {}),
          }
        : undefined;
      const step: StoryMotionChainStep = {
        id: `mstep_${uid()}`,
        slot: preset.slot,
        label: preset.name,
        presetId: preset.id,
        speed,
        mirror: Boolean(cal.mirror),
        holdPose: false,
        loop: preset.loop,
        blendIn: 0.25,
        blendOut: 0.25,
        startTime,
        durationNorm: clampNum(clipNorm, 0.05, Math.max(0.05, 1 - startTime)),
        sourceDurationSec: srcDur,
        trimStartSec: trimStart * srcDur,
        bodyMask: mask,
        autoTravel: isLocomotionSlot(preset.slot) ? !cal.lockRootXZ : undefined,
        mixControl:
          cal.lockRootXZ ||
          cal.lockRootY ||
          cal.hipRotationWeight !== undefined ||
          mergedHandPoses
            ? {
                lockRootXZ: cal.lockRootXZ,
                lockRootY: cal.lockRootY,
                hipRotationWeight: cal.hipRotationWeight,
                ...(mergedHandPoses ? { handPoses: mergedHandPoses } : {}),
              }
            : undefined,
      };
      handleUpdateSceneItem(charId, {
        motionChain: [...existing, step],
        puppetPose: undefined,
      });
      setStoryAnimPreview(null);
      setStoryMixPreview(null);
      setSelectedIds([charId]);
      setModifyContext({ kind: 'motionClip', itemId: charId, stepId: step.id });
    },
    [handleUpdateSceneItem, playhead, sceneState.duration, sceneState.items]
  );

  const mixerCatalog = useMemo<StoryMotionMixerCatalogItem[]>(() => {
    const seen = new Set<string>();
    const out: StoryMotionMixerCatalogItem[] = [];
    const pushItem = (p: CustomMotionPreset, sourceAssetId?: string) => {
      if (seen.has(p.id)) return;
      seen.add(p.id);
      const formatBadge = resolveAnimationFormatBadge(p);
      const category = p.category ?? inferMotionCategory(p.slot, p.name);
      out.push({ preset: p, formatBadge, category, sourceAssetId });
    };
    for (const asset of customAssets) {
      for (const p of asset.customAnimations ?? []) pushItem(p, asset.id);
    }
    for (const p of currentProject?.customMotionLibrary ?? []) pushItem(p);
    for (const p of buildNativeStoryAnimationLibrary()) pushItem(p);
    return out;
  }, [customAssets, currentProject?.customMotionLibrary]);

  const handleOpenMixer = useCallback(
    (
      preset: CustomMotionPreset,
      formatBadge: StoryAnimationFormatBadge,
      sourceAssetId?: string
    ) => {
      setStoryAnimPreview(null);
      setIsPlaying(false);
      setMixerExternalSlotB(null);
      setIsPickingMixSlotB(false);
      setMixerTarget({ preset, formatBadge, sourceAssetId });
    },
    []
  );

  const handleCloseMixer = useCallback(() => {
    setMixerTarget(null);
    setIsPickingMixSlotB(false);
    setStoryMixPreview(null);
  }, []);

  const handlePickAnimForMixSlotB = useCallback(
    (
      preset: CustomMotionPreset,
      formatBadge: StoryAnimationFormatBadge,
      sourceAssetId?: string
    ) => {
      setMixerExternalSlotB({
        preset,
        formatBadge,
        sourceAssetId,
        nonce: Date.now() + Math.random(),
      });
      setIsPickingMixSlotB(false);
    },
    []
  );

  const handleBakeMixedMotion = useCallback(
    (
      charId: string,
      mixConfig: MotionMixConfig,
      opts: { id: string; name: string; category: MotionLibraryCategory; loop: boolean }
    ): CustomMotionPreset => {
      const baked = viewportActionsRef.current?.bakeMixedMotionPreset(charId, mixConfig, opts);
      if (baked) return baked;
      const durA =
        Math.max(0.2, mixConfig.slotA.preset.duration || 1) /
        Math.max(0.1, mixConfig.slotA.speed || 1);
      const durB = mixConfig.slotB
        ? Math.max(0.2, mixConfig.slotB.preset.duration || 1) /
          Math.max(0.1, mixConfig.slotB.speed || 1)
        : durA;
      const duration = Number(
        (
          !mixConfig.slotB || mixConfig.durationMode === 'slotA'
            ? durA
            : mixConfig.durationMode === 'slotB'
            ? durB
            : mixConfig.durationMode === 'longest'
            ? Math.max(durA, durB)
            : Math.min(durA, durB)
        ).toFixed(2)
      );
      return {
        ...mixConfig.slotA.preset,
        id: opts.id,
        name: opts.name,
        category: opts.category,
        duration,
        loop: opts.loop,
        autoCloseLoop: opts.loop,
        sourceType: 'custom',
        sourceFormat: 'mixed',
        updatedAt: new Date().toISOString(),
        tags: ['mixed', mixConfig.slotA.preset.slot, mixConfig.slotB?.preset.slot ?? ''].filter(
          Boolean
        ),
      };
    },
    []
  );

  const handleReorderMotionChain = useCallback(
    (fromIdx: number, toIdx: number) => {
      if (!activeCharacter) return;
      const list = [...(activeCharacter.motionChain ?? [])];
      if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) {
        return;
      }
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      handleUpdateSceneItem(activeCharacter.id, { motionChain: list });
    },
    [activeCharacter, handleUpdateSceneItem]
  );

  const handleRemoveMotionChainStep = useCallback(
    (stepId: string) => {
      if (!activeCharacter) return;
      const next = (activeCharacter.motionChain ?? []).filter((s) => s.id !== stepId);
      const hasBaseLeft = next.some((s) => !s.bodyMask || s.bodyMask === 'fullBody' || s.bodyMask === 'legsOnly');
      handleUpdateSceneItem(activeCharacter.id, {
        motionChain: next,
        ...(hasBaseLeft ? {} : { animSlot: 'idle', animSpeed: 1, animMirror: false }),
      });
      if (next.length === 0) setIsPlayingChain(false);
    },
    [activeCharacter, handleUpdateSceneItem]
  );

  const handleUpdateMotionStep = useCallback(
    (itemId: string, stepId: string, patch: Partial<StoryMotionChainStep>) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            return {
              ...item,
              motionChain: (item.motionChain ?? []).map((st) =>
                st.id === stepId ? { ...st, ...patch } : st
              ),
            };
          }),
        }),
        { label: 'Edit Motion Clip', coalesceKey: `story:motionStep:${itemId}:${stepId}` }
      );
    },
    [updateStoryScene]
  );

  const handleSplitMotionStep = useCallback(
    (itemId: string, stepId: string, splitTimeNorm: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const spans = resolveMotionChainSpans(item.motionChain ?? []);
            const nextChain: StoryMotionChainStep[] = [];
            for (const sp of spans) {
              if (sp.step.id !== stepId) {
                nextChain.push({
                  ...sp.step,
                  startTime: sp.startTime,
                  durationNorm: sp.durationNorm,
                });
                continue;
              }
              const s = sp.startTime;
              const d = sp.durationNorm;
              const cut =
                splitTimeNorm > s + 0.03 && splitTimeNorm < s + d - 0.03
                  ? splitTimeNorm
                  : s + d * 0.5;
              const d1 = Math.max(0.03, cut - s);
              const d2 = Math.max(0.03, s + d - cut);
              const safeDur = Math.max(0.5, prev.duration);
              const spd = Math.max(0.25, sp.step.speed);
              const origTrimStart = Math.max(0, sp.step.trimStartSec ?? 0);
              const fullSourceSec = Math.max(
                sp.step.sourceDurationSec ?? 0,
                origTrimStart + d * safeDur * spd,
                0.25
              );
              const secondTrimStart = Number((origTrimStart + d1 * safeDur * spd).toFixed(3));
              nextChain.push({
                ...sp.step,
                startTime: s,
                durationNorm: d1,
                sourceDurationSec: fullSourceSec,
                trimStartSec: origTrimStart,
              });
              nextChain.push({
                ...sp.step,
                id: `chain_${uid()}`,
                label: `${sp.step.label} (2)`,
                startTime: cut,
                durationNorm: d2,
                sourceDurationSec: fullSourceSec,
                trimStartSec: secondTrimStart,
              });
            }
            return { ...item, motionChain: nextChain };
          }),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleDuplicateMotionStep = useCallback(
    (itemId: string, stepId: string) => {
      const newStepId = `chain_${uid()}`;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const spans = resolveMotionChainSpans(item.motionChain ?? []);
            const target = spans.find((sp) => sp.step.id === stepId);
            if (!target) return item;
            const startTime = clampNum(target.startTime + target.durationNorm, 0, 0.94);
            const copy: StoryMotionChainStep = {
              ...target.step,
              id: newStepId,
              startTime,
              durationNorm: clampNum(target.durationNorm, 0.04, 1 - startTime),
            };
            return {
              ...item,
              motionChain: [...(item.motionChain ?? []), copy],
            };
          }),
        }),
        true
      );
      setModifyContext({ kind: 'motionClip', itemId, stepId: newStepId });
    },
    [updateStoryScene]
  );

  const handleDeleteMotionStep = useCallback(
    (itemId: string, stepId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const nextChain = (item.motionChain ?? []).filter((st) => st.id !== stepId);
            const hasBaseLeft = nextChain.some(
              (s) => !s.bodyMask || s.bodyMask === 'fullBody' || s.bodyMask === 'legsOnly'
            );
            return {
              ...item,
              motionChain: nextChain,
              ...(hasBaseLeft ? {} : { animSlot: 'idle', animSpeed: 1, animMirror: false }),
            };
          }),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'motionClip' && prev.stepId === stepId
          ? { kind: 'sceneItem', itemId }
          : prev
      );
    },
    [updateStoryScene]
  );

  const handleBatchDeleteTimelineTargets = useCallback(
    (targets: TimelineSelectableTarget[], label = 'Delete Timeline Selection') => {
      if (targets.length === 0) return;
      const deletedAudioIds = new Set(
        targets.filter((t) => t.kind === 'audioClip').map((t) => t.itemId)
      );
      const deletedSpeechByChar = new Map<string, Set<string>>();
      for (const t of targets) {
        if (t.kind !== 'speechClip') continue;
        const s = deletedSpeechByChar.get(t.charId) ?? new Set<string>();
        s.add(t.clipId);
        deletedSpeechByChar.set(t.charId, s);
      }
      const deletedSpeechClipIds = new Set(
        targets.filter((t) => t.kind === 'speechClip').map((t) => t.clipId)
      );
      updateStoryScene(
        (prev) => {
          const next = applyBatchDeleteTimelineTargets(prev, targets);
          if (deletedSpeechByChar.size === 0) return next;
          return {
            ...next,
            items: next.items.map((it) => {
              const dropIds = deletedSpeechByChar.get(it.id);
              if (!dropIds || dropIds.size === 0) return it;
              const noSpeechLeft = (it.speechClips?.length ?? 0) === 0;
              const isDropReactKf = (kfId: string) => {
                for (const cid of dropIds) {
                  if (kfId.startsWith(`kf_vreact_${cid}_`)) return true;
                }
                return false;
              };
              const cleanKf = (k: StorySceneKeyframe): StorySceneKeyframe => {
                if (!noSpeechLeft) return k;
                const copy = { ...k };
                if (copy.visemeId && copy.visemeId !== 'rest') copy.visemeId = 'rest';
                delete copy.mouthShape;
                return copy;
              };
              const nextLayers = (it.animationLayers ?? []).map((layer) => ({
                ...layer,
                ...(noSpeechLeft ? { visemeId: 'rest' } : {}),
                keyframes: layer.keyframes
                  .filter((k) => !isDropReactKf(k.id))
                  .map(cleanKf),
              }));
              const nextItemKfs = (it.keyframes ?? [])
                .filter((k) => !isDropReactKf(k.id))
                .map(cleanKf);
              return {
                ...it,
                ...(noSpeechLeft ? { visemeId: 'rest' } : {}),
                keyframes: nextItemKfs,
                animationLayers: nextLayers.length > 0 ? nextLayers : it.animationLayers,
              };
            }),
          };
        },
        { label }
      );
      if (deletedAudioIds.size > 0) {
        setSelectedIds((prev) => prev.filter((id) => !deletedAudioIds.has(id)));
      }
      setModifyContext((prev) => {
        if (!prev) return prev;
        if (
          prev.kind === 'viseme' &&
          prev.speechClipId &&
          deletedSpeechClipIds.has(prev.speechClipId)
        ) {
          return prev.characterId ? { kind: 'sceneItem', itemId: prev.characterId } : null;
        }
        if (
          prev.kind === 'motionClip' &&
          targets.some((t) => t.kind === 'motionClip' && t.stepId === prev.stepId)
        ) {
          return { kind: 'sceneItem', itemId: prev.itemId };
        }
        if (
          prev.kind === 'keyframe' &&
          targets.some((t) => t.kind === 'keyframe' && t.keyframeId === prev.keyframeId)
        ) {
          return { kind: 'sceneItem', itemId: prev.itemId };
        }
        if (
          prev.kind === 'sceneItem' &&
          deletedAudioIds.has(prev.itemId)
        ) {
          return null;
        }
        if (
          prev.kind === 'cameraLookCue' &&
          targets.some((t) => t.kind === 'cameraLookCue' && t.cueId === prev.cueId)
        ) {
          return null;
        }
        if (
          prev.kind === 'beat' &&
          targets.some((t) => t.kind === 'beat' && t.beatId === prev.beatId)
        ) {
          return null;
        }
        return prev;
      });
    },
    [updateStoryScene]
  );

  const handlePasteTimelineClipboard = useCallback(
    (
      clipboard: StoryTimelineClipboard,
      pastePlayheadNorm: number,
      preferredMotionItemId: string | null
    ): TimelineSelectableTarget[] => {
      const count = clipboardItemCount(clipboard);
      if (count === 0) return [];
      const fixedIds = Array.from({ length: count + 4 }, () => uid());
      const makeFixedId = () => {
        let i = 0;
        return () => fixedIds[i++] ?? uid();
      };
      const preview = applyPasteTimelineClipboard(
        sceneState,
        clipboard,
        pastePlayheadNorm,
        preferredMotionItemId,
        makeFixedId()
      );
      updateStoryScene(
        (prev) =>
          applyPasteTimelineClipboard(
            prev,
            clipboard,
            pastePlayheadNorm,
            preferredMotionItemId,
            makeFixedId()
          ).nextScene,
        { label: count === 1 ? 'Paste Clip' : `Paste ${count} Clips` }
      );
      const first = preview.pastedTargets[0];
      if (first) {
        if (first.kind === 'audioClip') {
          setSelectedIds([first.itemId]);
          setModifyContext({ kind: 'sceneItem', itemId: first.itemId });
        } else if (first.kind === 'speechClip') {
          setSelectedIds([first.charId]);
          setModifyContext({ kind: 'sceneItem', itemId: first.charId });
        } else {
          setModifyContext(first);
        }
      }
      return preview.pastedTargets;
    },
    [sceneState, updateStoryScene]
  );

  const handleBatchMoveTimelineTargets = useCallback(
    (origins: TimelineBatchMoveOrigin[], dxNorm: number) => {
      if (origins.length === 0) return;
      updateStoryScene(
        (prev) => applyBatchMoveTimelineTargets(prev, origins, dxNorm),
        { label: 'Move Selected Clips', coalesceKey: 'story:batchMoveTimeline' }
      );
    },
    [updateStoryScene]
  );

  const handleDuplicateAudioClip = useCallback(
    (itemId: string) => {
      const copyId = `story_${uid()}`;
      updateStoryScene(
        (prev) => {
          const orig = prev.items.find((i) => i.id === itemId);
          if (!orig) return prev;
          const nextStart = clampNum(orig.clipStart + orig.clipDuration, 0, 0.94);
          const copy: StorySceneItem = {
            ...orig,
            id: copyId,
            name: `${orig.name} Copy`,
            clipStart: nextStart,
            clipDuration: clampNum(orig.clipDuration, 0.04, 1 - nextStart),
          };
          return { ...prev, items: [...prev.items, copy] };
        },
        true
      );
      setSelectedIds([copyId]);
      setModifyContext({ kind: 'sceneItem', itemId: copyId });
    },
    [updateStoryScene]
  );

  // Camera & Look Cues + Story Beats
  const handleAddCameraLookCue = useCallback(
    (kind: 'camera' | 'look') => {
      const cueTime = clampNum(playhead, 0, 1);
      if (kind === 'camera') {
        const activeCamId = sceneState.activeCameraId;
        const cam =
          activeCamId === 'studio'
            ? sceneState.cameras[0]
            : sceneState.cameras.find((c) => c.id === activeCamId);
        const targetCamId = cam?.id ?? 'studio';
        const targetLabel = cam?.name ?? 'Studio Orbit';
        const livePose = viewportActionsRef.current?.getCameraPose() ?? null;
        const posePatch = livePose
          ? {
              position: livePose.position,
              target: livePose.target,
              fov: livePose.fov,
            }
          : cam
          ? {
              position: cam.position,
              target: cam.target,
              fov: cam.fov,
            }
          : {};

        let resultCueId = `cue_${uid()}`;
        updateStoryScene(
          (prev) => {
            const existing = (prev.cameraLookCues ?? []).find(
              (c) =>
                c.kind === 'camera' &&
                c.cameraId === targetCamId &&
                Math.abs(c.time - cueTime) < 0.004
            );
            if (existing) {
              resultCueId = existing.id;
              return {
                ...prev,
                cameraLookCues: (prev.cameraLookCues ?? [])
                  .map((c) =>
                    c.id === existing.id
                      ? { ...c, label: targetLabel, ...posePatch }
                      : c
                  )
                  .sort((a, b) => a.time - b.time),
              };
            }
            const newCue: StoryCameraLookCue = {
              id: resultCueId,
              time: cueTime,
              kind: 'camera',
              label: targetLabel,
              cameraId: targetCamId,
              ease: 'smooth',
              ...posePatch,
            };
            return {
              ...prev,
              cameraLookCues: [...(prev.cameraLookCues ?? []), newCue].sort(
                (a, b) => a.time - b.time
              ),
            };
          },
          { label: 'Key Camera View' }
        );
        viewportActionsRef.current?.clearCameraPoseOverride();
        setCameraPoseDirty(false);
        setModifyContext({ kind: 'cameraLookCue', cueId: resultCueId });
        return;
      }

      const cueId = `cue_${uid()}`;
      const lp =
        STORY_LOOK_PRESETS.find((p) => p.id === sceneState.look.presetId) ??
        STORY_LOOK_PRESETS[0];
      const cue: StoryCameraLookCue = {
        id: cueId,
        time: cueTime,
        kind: 'look',
        label: lp.label,
        lookPresetId: lp.id,
      };
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameraLookCues: [...(prev.cameraLookCues ?? []), cue].sort(
            (a, b) => a.time - b.time
          ),
        }),
        true
      );
      setModifyContext({ kind: 'cameraLookCue', cueId });
    },
    [playhead, sceneState.activeCameraId, sceneState.cameras, sceneState.look.presetId, updateStoryScene]
  );

  const handleUpdateCameraCueFromLive = useCallback(
    (cueId: string) => {
      const livePose = viewportActionsRef.current?.getCameraPose();
      if (!livePose) return;
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameraLookCues: (prev.cameraLookCues ?? []).map((c) =>
            c.id === cueId && c.kind === 'camera'
              ? {
                  ...c,
                  position: livePose.position,
                  target: livePose.target,
                  fov: livePose.fov,
                }
              : c
          ),
        }),
        { label: 'Update Camera Key' }
      );
      viewportActionsRef.current?.clearCameraPoseOverride();
      setCameraPoseDirty(false);
    },
    [updateStoryScene]
  );

  const handleMoveCameraLookCue = useCallback(
    (cueId: string, nextTime: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameraLookCues: (prev.cameraLookCues ?? [])
            .map((c) => (c.id === cueId ? { ...c, time: clampNum(nextTime, 0, 1) } : c))
            .sort((a, b) => a.time - b.time),
        }),
        { label: 'Move Cue', coalesceKey: `story:moveCue:${cueId}` }
      );
    },
    [updateStoryScene]
  );

  const handleUpdateCameraLookCue = useCallback(
    (cueId: string, patch: Partial<StoryCameraLookCue>) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameraLookCues: (prev.cameraLookCues ?? [])
            .map((c) => (c.id === cueId ? { ...c, ...patch } : c))
            .sort((a, b) => a.time - b.time),
        }),
        { label: 'Edit Cue', coalesceKey: `story:editCue:${cueId}` }
      );
    },
    [updateStoryScene]
  );

  const handleDeleteCameraLookCue = useCallback(
    (cueId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          cameraLookCues: (prev.cameraLookCues ?? []).filter((c) => c.id !== cueId),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'cameraLookCue' && prev.cueId === cueId ? null : prev
      );
    },
    [updateStoryScene]
  );

  const handleAddBeatAtPlayhead = useCallback(() => {
    const beatId = `beat_${uid()}`;
    const idx = (sceneState.beats ?? []).length + 1;
    const beat: StoryBeatMarker = {
      id: beatId,
      time: clampNum(playhead, 0, 1),
      name: `Beat ${idx}`,
      cameraId: sceneState.activeCameraId,
      color: '#2BB673',
    };
    updateStoryScene(
      (prev) => ({
        ...prev,
        beats: [...(prev.beats ?? []), beat].sort((a, b) => a.time - b.time),
      }),
      true
    );
    setModifyContext({ kind: 'beat', beatId });
  }, [playhead, sceneState.activeCameraId, sceneState.beats, updateStoryScene]);

  const handleJumpToBeat = useCallback(
    (beat: StoryBeatMarker) => {
      setIsPlaying(false);
      setPlayhead(clampNum(beat.time, 0, 1));
      if (beat.cameraId) {
        updateStoryScene((prev) => ({ ...prev, activeCameraId: beat.cameraId! }));
      }
    },
    [updateStoryScene]
  );

  const handleMoveBeat = useCallback(
    (beatId: string, nextTime: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          beats: (prev.beats ?? [])
            .map((b) => (b.id === beatId ? { ...b, time: clampNum(nextTime, 0, 1) } : b))
            .sort((a, b) => a.time - b.time),
        }),
        { label: 'Move Beat', coalesceKey: `story:moveBeat:${beatId}` }
      );
    },
    [updateStoryScene]
  );

  const handleUpdateBeat = useCallback(
    (beatId: string, patch: Partial<StoryBeatMarker>) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          beats: (prev.beats ?? [])
            .map((b) => (b.id === beatId ? { ...b, ...patch } : b))
            .sort((a, b) => a.time - b.time),
        }),
        { label: 'Edit Beat', coalesceKey: `story:editBeat:${beatId}` }
      );
    },
    [updateStoryScene]
  );

  const handleDeleteBeat = useCallback(
    (beatId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          beats: (prev.beats ?? []).filter((b) => b.id !== beatId),
        }),
        true
      );
      setModifyContext((prev) =>
        prev?.kind === 'beat' && prev.beatId === beatId ? null : prev
      );
    },
    [updateStoryScene]
  );

  // Live Puppet Record Mode + Path Smoothing + Physics Bake + Collision Triggers
  const handleToggleRecord = useCallback(() => {
    if (recordCountdown !== null) {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setRecordCountdown(null);
      return;
    }
    if (isRecording) {
      setIsRecording(false);
      setIsPlaying(false);
      return;
    }

    if (!useCountdown) {
      if (playheadRef.current >= 0.98) setPlayhead(0);
      setIsRecording(true);
      setIsPlaying(true);
      return;
    }

    let count = 3;
    setRecordCountdown(count);
    countdownTimerRef.current = window.setInterval(() => {
      count -= 1;
      if (count <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        setRecordCountdown(null);
        if (playheadRef.current >= 0.98) setPlayhead(0);
        setIsRecording(true);
        setIsPlaying(true);
      } else {
        setRecordCountdown(count);
      }
    }, 650);
  }, [isRecording, recordCountdown, useCountdown]);

  const handleSmoothItemPath = useCallback(
    (itemId: string, strength: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          smoothPathStrength: strength,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
              ...layer,
              keyframes: smoothKeyframesPath(layer.keyframes, strength),
            }));
          }),
        }),
        true
      );
    },
    [updateStoryScene]
  );

  const handleKeyAttachObject = useCallback(
    (
      itemId: string,
      parentItemId: string,
      attachJoint: StoryAttachJoint,
      fitOverride?: {
        localPosition?: [number, number, number];
        localRotationDeg?: [number, number, number];
        scale?: [number, number, number];
      }
    ) => {
      const tNow = clampNum(Math.round(playheadRef.current * 1000) / 1000, 0, 1);
      const jointSpec =
        STORY_ATTACH_JOINTS.find((j) => j.id === attachJoint) ?? STORY_ATTACH_JOINTS[0];
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const curAtt = evaluateItemAttachmentAtTime(item, tNow);
            const sameParentJoint =
              curAtt.parentItemId === parentItemId && curAtt.attachJoint === attachJoint;
            const defOff: [number, number, number] = jointSpec.defaultOffset
              ? [jointSpec.defaultOffset[0], jointSpec.defaultOffset[1], jointSpec.defaultOffset[2]]
              : [0, 0, 0];
            const curPos: [number, number, number] = curAtt.localPosition
              ? [curAtt.localPosition[0], curAtt.localPosition[1], curAtt.localPosition[2]]
              : [item.position[0], item.position[1], item.position[2]];
            const curRot: [number, number, number] = curAtt.localRotationDeg
              ? [curAtt.localRotationDeg[0], curAtt.localRotationDeg[1], curAtt.localRotationDeg[2]]
              : [item.rotationDeg[0], item.rotationDeg[1], item.rotationDeg[2]];
            const curScale: [number, number, number] = curAtt.scale
              ? [curAtt.scale[0], curAtt.scale[1], curAtt.scale[2]]
              : [item.scale[0], item.scale[1], item.scale[2]];

            const localPosition: [number, number, number] =
              fitOverride?.localPosition ?? (sameParentJoint ? curPos : defOff);
            const localRotationDeg: [number, number, number] =
              fitOverride?.localRotationDeg ?? (sameParentJoint ? curRot : [0, 0, 0]);
            const nextScale: [number, number, number] =
              fitOverride?.scale ?? (sameParentJoint ? curScale : [item.scale[0], item.scale[1], item.scale[2]]);

            const existingKeys = [...(item.attachmentKeys ?? [])].sort(
              (a, b) => a.time - b.time
            );
            // If statically attached before tNow without keys, preserve initial state at t=0
            if (existingKeys.length === 0 && tNow > 0.01) {
              existingKeys.push({
                id: `att_${uid()}`,
                time: 0,
                parentItemId: item.parentItemId ?? null,
                attachJoint: item.attachJoint ?? 'rightHand',
                localPosition: item.parentItemId ? [...item.position] : [0, 0, 0],
                localRotationDeg: item.parentItemId ? [...item.rotationDeg] : [0, 0, 0],
                scale: [...item.scale],
              });
            }

            const nextKey: StoryAttachmentKeyframe = {
              id: `att_${uid()}`,
              time: tNow,
              parentItemId,
              attachJoint,
              localPosition: [...localPosition],
              localRotationDeg: [...localRotationDeg],
              scale: [...nextScale],
            };

            const nearIdx = existingKeys.findIndex((k) => Math.abs(k.time - tNow) < 0.015);
            const nextKeys =
              nearIdx >= 0
                ? existingKeys.map((k, idx) =>
                    idx === nearIdx ? { ...nextKey, id: k.id } : k
                  )
                : [...existingKeys, nextKey].sort((a, b) => a.time - b.time);

            return {
              ...item,
              parentItemId,
              attachJoint,
              position: [...localPosition],
              rotationDeg: [...localRotationDeg],
              scale: [...nextScale],
              attachmentKeys: nextKeys,
            };
          }),
        }),
        { label: `Attach Object (${jointSpec.shortLabel})` }
      );
    },
    [updateStoryScene]
  );

  const handleDetachObjectAtPlayhead = useCallback(
    (itemId: string, opts?: { withPhysicsThrow?: boolean }) => {
      const tNow = clampNum(Math.round(playheadRef.current * 1000) / 1000, 0, 1);
      const liveWorld = viewportActionsRef.current?.getItemWorldTransform(itemId) ?? null;
      const sampleGroundY = (x: number, z: number, y: number): number => {
        const hit = viewportActionsRef.current?.getSurfaceHeightBelow(x, z, y + 1.5, itemId);
        return typeof hit === 'number' && Number.isFinite(hit) ? hit : 0;
      };

      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const curAtt = evaluateItemAttachmentAtTime(item, tNow);
            const existingKeys = [...(item.attachmentKeys ?? [])].sort(
              (a, b) => a.time - b.time
            );

            // Preserve prior held state at t=0 if user detaches mid-timeline from a static attachment
            if (existingKeys.length === 0 && curAtt.parentItemId && tNow > 0.01) {
              const prevPos = curAtt.localPosition ?? item.position;
              const prevRot = curAtt.localRotationDeg ?? item.rotationDeg;
              const prevScale = curAtt.scale ?? item.scale;
              existingKeys.push({
                id: `att_${uid()}`,
                time: 0,
                parentItemId: curAtt.parentItemId,
                attachJoint: curAtt.attachJoint,
                localPosition: [prevPos[0], prevPos[1], prevPos[2]],
                localRotationDeg: [prevRot[0], prevRot[1], prevRot[2]],
                scale: [prevScale[0], prevScale[1], prevScale[2]],
              });
            }

            const detachKey: StoryAttachmentKeyframe = {
              id: `att_${uid()}`,
              time: tNow,
              parentItemId: null,
              attachJoint: curAtt.attachJoint,
              localPosition: [0, 0, 0],
              localRotationDeg: [0, 0, 0],
              scale: liveWorld ? [...liveWorld.scale] : [...item.scale],
            };

            const nearIdx = existingKeys.findIndex((k) => Math.abs(k.time - tNow) < 0.015);
            const nextKeys =
              tNow <= 0.01 && existingKeys.length <= 1
                ? []
                : nearIdx >= 0
                ? existingKeys.map((k, idx) =>
                    idx === nearIdx ? { ...detachKey, id: k.id } : k
                  )
                : [...existingKeys, detachKey].sort((a, b) => a.time - b.time);

            const worldPos: [number, number, number] = liveWorld
              ? [...liveWorld.position]
              : [...item.position];
            const worldRot: [number, number, number] = liveWorld
              ? [...liveWorld.rotationDeg]
              : [...item.rotationDeg];
            const worldScale: [number, number, number] = liveWorld
              ? [...liveWorld.scale]
              : [...item.scale];

            if (opts?.withPhysicsThrow) {
              const basePhys = item.propPhysics ?? {
                mode: 'dynamic' as const,
                gravityScale: 1.0,
                bounciness: 0.42,
                friction: 0.52,
                throwSpeed: 4.8,
                throwAngleDeg: 32,
                throwYawDeg: 0,
                spinRate: 180,
              };
              const throwPhys = {
                ...basePhys,
                mode: 'dynamic' as const,
                throwSpeed:
                  basePhys.throwSpeed !== undefined && basePhys.throwSpeed > 0.05
                    ? basePhys.throwSpeed
                    : 4.8,
                throwAngleDeg:
                  basePhys.throwAngleDeg !== undefined ? basePhys.throwAngleDeg : 32,
                spinRate: basePhys.spinRate !== undefined ? basePhys.spinRate : 180,
              };

              const baked = bakePropPhysicsKeyframes(
                item,
                throwPhys,
                tNow,
                prev.duration,
                () => `kf_${uid()}`,
                {
                  startPosition: worldPos,
                  startRotationDeg: worldRot,
                  startScale: worldScale,
                  forwardXZ: liveWorld?.forwardXZ,
                  sampleGroundY,
                }
              );

              const preservedBefore = item.keyframes.filter((k) => k.time < tNow - 0.01);
              return {
                ...item,
                parentItemId: nextKeys.length > 0 ? item.parentItemId : null,
                position: worldPos,
                rotationDeg: worldRot,
                scale: worldScale,
                propPhysics: throwPhys,
                attachmentKeys: nextKeys,
                keyframes: [...preservedBefore, ...baked].sort((a, b) => a.time - b.time),
              };
            }

            // Standard clean detach: stamp exact world transform keyframe at tNow so there is zero pop
            const nextKeyframes = upsertKeyframeIntoList(
              item.keyframes,
              {
                position: worldPos,
                rotationDeg: worldRot,
                scale: worldScale,
              },
              'transform',
              tNow,
              0.015
            );

            return {
              ...item,
              parentItemId: nextKeys.length > 0 ? item.parentItemId : null,
              position: worldPos,
              rotationDeg: worldRot,
              scale: worldScale,
              attachmentKeys: nextKeys,
              keyframes: nextKeyframes,
            };
          }),
        }),
        { label: opts?.withPhysicsThrow ? 'Detach & Throw Object' : 'Detach Object' }
      );
    },
    [updateStoryScene, upsertKeyframeIntoList]
  );

  const handleUpdateAttachmentOffset = useCallback(
    (
      itemId: string,
      patch: {
        localPosition?: [number, number, number];
        localRotationDeg?: [number, number, number];
        scale?: [number, number, number];
      }
    ) => {
      const tNow = playheadRef.current;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const evalAtt = evaluateItemAttachmentAtTime(item, tNow);
            if (evalAtt.activeKey && item.attachmentKeys && item.attachmentKeys.length > 0) {
              const targetKeyId = evalAtt.activeKey.id;
              return {
                ...item,
                position: patch.localPosition ?? item.position,
                rotationDeg: patch.localRotationDeg ?? item.rotationDeg,
                scale: patch.scale ?? item.scale,
                attachmentKeys: item.attachmentKeys.map((k) =>
                  k.id !== targetKeyId
                    ? k
                    : {
                        ...k,
                        localPosition: patch.localPosition ?? k.localPosition,
                        localRotationDeg: patch.localRotationDeg ?? k.localRotationDeg,
                        scale: patch.scale ?? k.scale,
                      }
                ),
              };
            }
            return {
              ...item,
              position: patch.localPosition ?? item.position,
              rotationDeg: patch.localRotationDeg ?? item.rotationDeg,
              scale: patch.scale ?? item.scale,
            };
          }),
        }),
        false
      );
    },
    [updateStoryScene]
  );

  const handleDeleteAttachmentKey = useCallback(
    (itemId: string, attachKeyId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const remaining = (item.attachmentKeys ?? []).filter((k) => k.id !== attachKeyId);
            return {
              ...item,
              attachmentKeys: remaining,
              parentItemId: remaining.length === 0 ? null : item.parentItemId,
            };
          }),
        }),
        { label: 'Delete Attachment Key' }
      );
    },
    [updateStoryScene]
  );

  const handleKeyItemTransform = useCallback(
    (itemId: string) => {
      const tNow = clampNum(Math.round(playheadRef.current * 1000) / 1000, 0, 1);
      const liveWorld = viewportActionsRef.current?.getItemWorldTransform(itemId) ?? null;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId || item.kind === 'audio') return item;
            const evalAtt = evaluateItemAttachmentAtTime(item, tNow);
            if (evalAtt.parentItemId) {
              // Key the current bone-local placement if currently attached
              const attPos = evalAtt.localPosition ?? item.position;
              const attRot = evalAtt.localRotationDeg ?? item.rotationDeg;
              const attScale = evalAtt.scale ?? item.scale;
              const nextKey: StoryAttachmentKeyframe = {
                id: `att_${uid()}`,
                time: tNow,
                parentItemId: evalAtt.parentItemId,
                attachJoint: evalAtt.attachJoint,
                localPosition: [attPos[0], attPos[1], attPos[2]],
                localRotationDeg: [attRot[0], attRot[1], attRot[2]],
                scale: [attScale[0], attScale[1], attScale[2]],
              };
              const existing = [...(item.attachmentKeys ?? [])].sort((a, b) => a.time - b.time);
              const nearIdx = existing.findIndex((k) => Math.abs(k.time - tNow) < 0.015);
              const nextKeys =
                nearIdx >= 0
                  ? existing.map((k, idx) => (idx === nearIdx ? { ...nextKey, id: k.id } : k))
                  : [...existing, nextKey].sort((a, b) => a.time - b.time);
              return { ...item, attachmentKeys: nextKeys };
            }
            const pos = liveWorld ? liveWorld.position : item.position;
            const rot = liveWorld ? liveWorld.rotationDeg : item.rotationDeg;
            const scl = liveWorld ? liveWorld.scale : item.scale;
            const activeLayer = getActiveTargetLayer(item);
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
              ...layer,
              keyframes: upsertKeyframeIntoList(
                layer.keyframes,
                {
                  position: layer.isBase ? pos : [0, 0, 0],
                  rotationDeg: layer.isBase ? rot : [0, 0, 0],
                  scale: layer.isBase ? scl : [1, 1, 1],
                },
                'transform',
                tNow,
                0.015
              ),
            }));
          }),
        }),
        { label: 'Key Object Transform' }
      );
    },
    [updateStoryScene, upsertKeyframeIntoList]
  );

  const handleBakePropPhysics = useCallback(
    (itemId: string) => {
      const tNow = clampNum(Math.round(playheadRef.current * 1000) / 1000, 0, 1);
      const curItem = sceneState.items.find((i) => i.id === itemId);
      if (curItem) {
        const curAtt = evaluateItemAttachmentAtTime(curItem, tNow);
        if (curAtt.parentItemId) {
          handleDetachObjectAtPlayhead(itemId, { withPhysicsThrow: true });
          return;
        }
      }
      const liveWorld = viewportActionsRef.current?.getItemWorldTransform(itemId) ?? null;
      const sampleGroundY = (x: number, z: number, y: number): number => {
        const hit = viewportActionsRef.current?.getSurfaceHeightBelow(x, z, y + 1.5, itemId);
        return typeof hit === 'number' && Number.isFinite(hit) ? hit : 0;
      };
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const phys = {
              mode: 'dynamic' as const,
              gravityScale: item.propPhysics?.gravityScale ?? 1.0,
              bounciness: item.propPhysics?.bounciness ?? 0.42,
              friction: item.propPhysics?.friction ?? 0.55,
              throwSpeed: item.propPhysics?.throwSpeed ?? 0,
              throwAngleDeg: item.propPhysics?.throwAngleDeg ?? 25,
              throwYawDeg: item.propPhysics?.throwYawDeg ?? 0,
              spinRate: item.propPhysics?.spinRate ?? 90,
            };
            const baked = bakePropPhysicsKeyframes(
              item,
              phys,
              tNow,
              prev.duration,
              () => `kf_${uid()}`,
              {
                startPosition: liveWorld?.position,
                startRotationDeg: liveWorld?.rotationDeg,
                startScale: liveWorld?.scale,
                forwardXZ: liveWorld?.forwardXZ,
                sampleGroundY,
              }
            );
            const preservedBefore = item.keyframes.filter((k) => k.time < tNow - 0.01);
            return {
              ...item,
              propPhysics: phys,
              keyframes: [...preservedBefore, ...baked].sort((a, b) => a.time - b.time),
            };
          }),
        }),
        { label: 'Simulate & Bake Prop Physics' }
      );
    },
    [handleDetachObjectAtPlayhead, sceneState.items, updateStoryScene]
  );

  const handleCollisionTriggered = useCallback(
    (sourceItemId: string, ruleId: string) => {
      const srcItem = sceneState.items.find((i) => i.id === sourceItemId);
      const rule = srcItem?.collisionRules?.find((r) => r.id === ruleId);
      if (!rule) return;

      if (rule.actionKind === 'motion' && rule.motionSlot) {
        const targetChar =
          srcItem?.kind === 'character'
            ? srcItem
            : sceneState.items.find((i) => i.id === rule.targetItemId && i.kind === 'character') ??
              activeCharacter;
        if (targetChar) {
          updateStoryScene(
            (prev) => ({
              ...prev,
              items: prev.items.map((it) =>
                it.id === targetChar.id ? { ...it, animSlot: rule.motionSlot! } : it
              ),
            }),
            false
          );
        }
      } else if (rule.actionKind === 'expression' && rule.expressionId) {
        const targetChar =
          srcItem?.kind === 'character'
            ? srcItem
            : sceneState.items.find((i) => i.id === rule.targetItemId && i.kind === 'character') ??
              activeCharacter;
        if (targetChar) {
          updateStoryScene(
            (prev) => ({
              ...prev,
              items: prev.items.map((it) =>
                it.id === targetChar.id ? { ...it, expressionId: rule.expressionId } : it
              ),
            }),
            false
          );
        }
      } else if (rule.actionKind === 'sound' && rule.audioClipId) {
        void (async () => {
          const res = await AudioEngine.getClipBuffer(rule.audioClipId!);
          if (!res.buffer) return;
          const ctx = AudioEngine.getContext();
          if (!ctx) return;
          if (ctx.state === 'suspended') await ctx.resume();
          const src = ctx.createBufferSource();
          src.buffer = res.buffer;
          src.connect(ctx.destination);
          src.start(0);
        })();
      }
    },
    [activeCharacter, sceneState.items, updateStoryScene]
  );

  const handleSelectTimelineTarget = useCallback(
    (target: TimelineSelectionTarget) => {
      if (!target) {
        setModifyContext((prev) => {
          if (!prev) return prev;
          if (
            prev.kind === 'motionClip' ||
            prev.kind === 'keyframe' ||
            prev.kind === 'cameraLookCue' ||
            prev.kind === 'beat'
          ) {
            return null;
          }
          if (prev.kind === 'sceneItem') {
            const it = sceneState.items.find((i) => i.id === prev.itemId);
            if (it?.kind === 'audio') return null;
          }
          return prev;
        });
        return;
      }
      if (target.kind === 'motionClip') {
        setSelectedIds([target.itemId]);
        setModifyContext({
          kind: 'motionClip',
          itemId: target.itemId,
          stepId: target.stepId,
        });
      } else if (target.kind === 'keyframe') {
        setSelectedIds([target.itemId]);
        setModifyContext({
          kind: 'keyframe',
          itemId: target.itemId,
          keyframeId: target.keyframeId,
        });
      } else if (target.kind === 'audioClip') {
        setSelectedIds([target.itemId]);
        setModifyContext({ kind: 'sceneItem', itemId: target.itemId });
      } else if (target.kind === 'speechClip') {
        setSelectedIds([target.charId]);
      } else if (target.kind === 'cameraLookCue') {
        setModifyContext({ kind: 'cameraLookCue', cueId: target.cueId });
      } else if (target.kind === 'beat') {
        setModifyContext({ kind: 'beat', beatId: target.beatId });
      }
    },
    [sceneState.items]
  );

  // Active Motion Chain sequenced playback loop (from ANIMATE panel quick preview)
  useEffect(() => {
    if (!isPlayingChain || !activeCharacter) return;
    const chain = activeCharacter.motionChain ?? [];
    if (chain.length === 0) {
      setIsPlayingChain(false);
      return;
    }

    let stepIdx = 0;
    const charId = activeCharacter.id;
    const applyStep = (idx: number) => {
      const s = chain[idx];
      if (!s) return;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id === charId
              ? {
                  ...it,
                  animSlot: s.slot,
                  animSpeed: s.speed,
                  animMirror: s.mirror,
                  puppetPose: undefined,
                }
              : it
          ),
        }),
        false
      );
    };

    applyStep(0);
    const intervalId = window.setInterval(() => {
      stepIdx += 1;
      if (stepIdx >= chain.length) {
        if (activeCharacter.motionChainLoop) {
          stepIdx = 0;
        } else {
          setIsPlayingChain(false);
          return;
        }
      }
      applyStep(stepIdx);
    }, 2200);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [
    isPlayingChain,
    activeCharacter?.id,
    activeCharacter?.motionChain,
    activeCharacter?.motionChainLoop,
    updateStoryScene,
  ]);

  // Speech / Audio Preview driver (timed word lip-sync + audio envelope head/brow acting)
  const handlePreviewSpeech = useCallback(async () => {
    if (isSpeakingPreview) {
      stopSpeechPreview();
      return;
    }
    if (!activeCharacter) return;
    const targetId = activeCharacter.id;
    const text = activeCharacter.dialogueText?.trim() ?? '';
    const clipId = activeCharacter.speechAudioClipId;
    if (!text && !clipId) return;

    setIsSpeakingPreview(true);
    setSpeakingTargetId(targetId);

    const startPerformanceLoop = (durationMs: number, audioEnv?: Float32Array) => {
      const durationSec = Math.max(0.4, durationMs / 1000);
      const effectiveText = text || 'oh ah m ba la oo ee';
      const track = buildDialoguePerformanceTrack(effectiveText, durationSec, audioEnv);
      const startedAt = performance.now();

      const applyFrame = () => {
        const elapsedSec = (performance.now() - startedAt) / 1000;
        const evalPerf = evaluateDialoguePerformanceAtSec(
          track,
          elapsedSec,
          audioEnv,
          sceneState.customVisemeOverrides
        );
        setSpeakingMouth(evalPerf.mouth);
        setSpeakingMeta({
          energy: evalPerf.energy,
          headPitchMod: evalPerf.headPitchMod,
          headYawMod: evalPerf.headYawMod,
          headRollMod: evalPerf.headRollMod,
          browRaiseMod: evalPerf.browRaiseMod,
        });
        if (elapsedSec * 1000 >= durationMs) {
          stopSpeechPreview();
        }
      };
      applyFrame();
      speechTimerRef.current = window.setInterval(applyFrame, 33);
    };

    if (clipId) {
      const res = await AudioEngine.getClipBuffer(clipId);
      if (res.buffer) {
        const ctx = AudioEngine.getContext();
        if (ctx) {
          if (ctx.state === 'suspended') await ctx.resume();
          const chData = res.buffer.getChannelData(0);
          const audioEnv = computeEnvelope(chData, res.buffer.sampleRate);
          const src = ctx.createBufferSource();
          src.buffer = res.buffer;
          src.connect(ctx.destination);
          src.onended = () => stopSpeechPreview();
          src.start(0);
          speechAudioRef.current = src;
          startPerformanceLoop(Math.max(400, res.buffer.duration * 1000), audioEnv);
          return;
        }
      }
    }

    const estMs = Math.max(900, estimateDialogueDurationSec(text) * 1000);
    if (text && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.onend = () => stopSpeechPreview();
        utter.onerror = () => stopSpeechPreview();
        window.speechSynthesis.speak(utter);
        startPerformanceLoop(estMs);
        return;
      } catch {
        // fallback timer below
      }
    }

    startPerformanceLoop(estMs);
  }, [activeCharacter, isSpeakingPreview, sceneState.customVisemeOverrides, stopSpeechPreview]);

  // Voice Studio & Timeline Lip-Sync Clip Handlers
  const handleOpenVoiceStudio = useCallback((mode: StoryVoiceSourceKind, charId: string) => {
    setSelectedIds([charId]);
    setLeftTab('animate');
    setAnimateSubTab('face');
    setModifyContext({ kind: 'voiceStudio', mode, characterId: charId });
  }, []);

  const handleInsertSpeechClip = useCallback(
    (
      charId: string,
      clip: StorySpeechTrackClip,
      insertMode: 'voiceOnly' | 'phonemesOnly' | 'voiceAndPhonemes',
      options?: { autoReactFace?: boolean; audioEnv?: Float32Array | null }
    ) => {
      updateStoryScene(
        (prev) => {
          const curDur = Math.max(1, prev.duration);
          const startSec = clampNum(clip.startTimeNorm, 0, 0.98) * curDur;
          const endSec = startSec + Math.max(0.3, clip.durationSec);
          const nextDuration = endSec > curDur ? Math.ceil(endSec + 0.5) : curDur;
          const adjustedStartNorm = clampNum(startSec / nextDuration, 0, 0.98);
          const placedClip: StorySpeechTrackClip = {
            ...clip,
            startTimeNorm: adjustedStartNorm,
          };

          let addedReactions = false;

          const items = prev.items.map((it) => {
            if (it.id !== charId) return it;
            const existing = [...(it.speechClips ?? [])];
            let effectiveClip = placedClip;
            let nextClips: StorySpeechTrackClip[];

            // If inserting phonemes right where a voice-only clip sits, merge them neatly!
            if (insertMode === 'phonemesOnly') {
              const mergeIdx = existing.findIndex(
                (c) =>
                  c.audioClipId &&
                  c.words.length === 0 &&
                  Math.abs(c.startTimeNorm * curDur - startSec) < 0.45
              );
              if (mergeIdx >= 0) {
                const target = existing[mergeIdx];
                effectiveClip = {
                  ...target,
                  startTimeNorm: clampNum((target.startTimeNorm * curDur) / nextDuration, 0, 0.98),
                  dialogueText: placedClip.dialogueText,
                  words: placedClip.words,
                  durationSec: Math.max(target.durationSec, placedClip.durationSec),
                };
                existing[mergeIdx] = effectiveClip;
                nextClips = existing;
              } else {
                const rescaled =
                  nextDuration !== curDur
                    ? existing.map((c) => ({
                        ...c,
                        startTimeNorm: clampNum((c.startTimeNorm * curDur) / nextDuration, 0, 0.98),
                      }))
                    : existing;
                nextClips = [...rescaled, placedClip];
              }
            } else {
              // If scene duration expanded, rescale existing clip startTimeNorm so they stay at exact timestamps
              const rescaled =
                nextDuration !== curDur
                  ? existing.map((c) => ({
                      ...c,
                      startTimeNorm: clampNum((c.startTimeNorm * curDur) / nextDuration, 0, 0.98),
                    }))
                  : existing;
              nextClips = [...rescaled, placedClip];
            }

            let updatedItem: StorySceneItem = {
              ...it,
              speechClips: nextClips,
            };

            if (options?.autoReactFace) {
              const reactKfs = generateVocalReactionKeyframes({
                clip: effectiveClip,
                sceneDurationSec: nextDuration,
                audioEnv: options.audioEnv,
                baseExpressionId: it.expressionId ?? 'neutral',
                baseFaceParams: it.faceParams,
                baseHeadPose: it.faceHeadPose,
              });
              if (reactKfs.length > 0) {
                addedReactions = true;
                const activeLayer = getActiveTargetLayer(updatedItem);
                const prefix = `kf_vreact_${effectiveClip.id}_`;
                const kept = (activeLayer.keyframes ?? []).filter(
                  (k) => !k.id.startsWith(prefix)
                );
                const mergedKfs = [...kept, ...reactKfs].sort((a, b) => a.time - b.time);
                updatedItem = commitLayerPatchToItem(updatedItem, activeLayer.id, (layer) => ({
                  ...layer,
                  keyframes: mergedKfs,
                }));
              }
            }

            return updatedItem;
          });

          return {
            ...prev,
            duration: nextDuration,
            timelineVisibleTracks: {
              ...(prev.timelineVisibleTracks ?? {}),
              audio: true,
              ...(addedReactions ? { emotions: true } : {}),
            },
            items,
          };
        },
        {
          label:
            insertMode === 'voiceOnly'
              ? 'Insert Voice to Timeline'
              : insertMode === 'phonemesOnly'
              ? 'Insert Phonemes to Timeline'
              : 'Insert Voice & Lip-Sync',
        }
      );
    },
    [updateStoryScene]
  );

  const handleMoveSpeechClip = useCallback(
    (charId: string, clipId: string, nextStartNorm: number) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id !== charId
              ? it
              : {
                  ...it,
                  speechClips: (it.speechClips ?? []).map((sc) =>
                    sc.id === clipId
                      ? { ...sc, startTimeNorm: clampNum(nextStartNorm, 0, 0.98) }
                      : sc
                  ),
                }
          ),
        }),
        { label: 'Move Speech Clip', coalesceKey: `story:speechMove:${clipId}` }
      );
    },
    [updateStoryScene]
  );

  const handleUpdateSpeechClipWords = useCallback(
    (charId: string, clipId: string, nextWords: DialogueWord[]) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id !== charId
              ? it
              : {
                  ...it,
                  speechClips: (it.speechClips ?? []).map((sc) =>
                    sc.id === clipId ? { ...sc, words: nextWords } : sc
                  ),
                }
          ),
        }),
        { label: 'Re-Time Speech Words & Phonemes', coalesceKey: `story:speechTiming:${clipId}` }
      );
    },
    [updateStoryScene]
  );

  const handleGenerateSpeechClipReactions = useCallback(
    (charId: string, clipId: string) => {
      const charItem = sceneState.items.find((it) => it.id === charId);
      const clip = charItem?.speechClips?.find((sc) => sc.id === clipId);
      if (!charItem || !clip) return;

      void buildVocalReactionsForClip({
        clip,
        sceneDurationSec: Math.max(0.5, sceneState.duration),
        baseExpressionId: charItem.expressionId ?? 'neutral',
        baseFaceParams: charItem.faceParams,
        baseHeadPose: charItem.faceHeadPose,
      }).then((reactKfs) => {
        if (reactKfs.length === 0) return;
        updateStoryScene(
          (prev) => ({
            ...prev,
            timelineVisibleTracks: {
              ...(prev.timelineVisibleTracks ?? {}),
              emotions: true,
            },
            items: prev.items.map((it) => {
              if (it.id !== charId) return it;
              const activeLayer = getActiveTargetLayer(it);
              const prefix = `kf_vreact_${clipId}_`;
              const kept = (activeLayer.keyframes ?? []).filter((k) => !k.id.startsWith(prefix));
              const mergedKfs = [...kept, ...reactKfs].sort((a, b) => a.time - b.time);
              return commitLayerPatchToItem(it, activeLayer.id, (layer) => ({
                ...layer,
                keyframes: mergedKfs,
              }));
            }),
          }),
          { label: 'Auto-Generate Vocal Expressions' }
        );
      });
    },
    [sceneState.duration, sceneState.items, updateStoryScene]
  );

  const handleApplyCharacterExpression = useCallback(
    (charId: string, expressionId: string) => {
      stopSpeechPreview();
      setSelectedFaceRegion(null);
      setIsExpressionPresetMode(true);
      const tNow = clampNum(Math.round(playheadRef.current * 1000) / 1000, 0, 1);
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) => {
            if (it.id !== charId) return it;
            const activeLayer = getActiveTargetLayer(it);
            const updatedBase = activeLayer.isBase
              ? { ...it, expressionId, visemeId: 'rest', faceParams: undefined }
              : { ...it, expressionId, visemeId: 'rest' };
            return commitLayerPatchToItem(updatedBase, activeLayer.id, (layer) => {
              const hasFaceKfs = layer.keyframes.some(
                (k) =>
                  k.kind === 'face' ||
                  Boolean(k.expressionId) ||
                  Boolean(k.faceParams) ||
                  Boolean(k.visemeId) ||
                  Boolean(k.mouthShape)
              );
              const nextLayer = {
                ...layer,
                expressionId,
                visemeId: 'rest',
                faceParams: undefined,
              };
              if (prev.autoKey || isRecording || hasFaceKfs) {
                nextLayer.keyframes = upsertKeyframeIntoList(
                  layer.keyframes,
                  {
                    position: layer.isBase ? it.position : [0, 0, 0],
                    rotationDeg: layer.isBase ? it.rotationDeg : [0, 0, 0],
                    scale: layer.isBase ? it.scale : [1, 1, 1],
                    puppetPose: layer.puppetPose,
                    handPoses: layer.handPoses,
                    expressionId,
                    visemeId: 'rest',
                    faceParams: undefined,
                  },
                  'face',
                  tNow,
                  0.025
                );
              }
              return nextLayer;
            });
          }),
        }),
        { label: `Set Expression: ${expressionId}` }
      );
      setSelectedIds([charId]);
      if (modifyContext?.kind === 'viseme') {
        setModifyContext({ kind: 'sceneItem', itemId: charId });
      }
    },
    [isRecording, modifyContext, stopSpeechPreview, updateStoryScene]
  );

  const handleResetFaceToNeutral = useCallback(
    (charId: string) => {
      stopSpeechPreview();
      setSelectedFaceRegion(null);
      setIsExpressionPresetMode(true);
      const tNow = clampNum(Math.round(playheadRef.current * 1000) / 1000, 0, 1);
      const isOpenMouthOverride = (ov?: Partial<MouthShape>) =>
        Boolean(ov && ((ov.openAh ?? 0) > 0.02 || (ov.jawBoneAmount ?? 0) > 0.02));
      updateStoryScene(
        (prev) => {
          const nextSceneVisemes = { ...(prev.customVisemeOverrides ?? {}) };
          if (isOpenMouthOverride(nextSceneVisemes.rest)) {
            delete nextSceneVisemes.rest;
          }
          return {
            ...prev,
            customVisemeOverrides: nextSceneVisemes,
            items: prev.items.map((it) => {
              if (it.id !== charId) return it;
              const noSpeech = (it.speechClips?.length ?? 0) === 0;
              const nextCharDefs = it.characterVisemeDefaults
                ? { ...it.characterVisemeDefaults }
                : undefined;
              if (nextCharDefs && isOpenMouthOverride(nextCharDefs.rest)) {
                delete nextCharDefs.rest;
              }
              const stripFaceFields = (k: StorySceneKeyframe): StorySceneKeyframe => {
                const copy = { ...k };
                delete copy.expressionId;
                delete copy.faceParams;
                delete copy.mouthShape;
                delete copy.faceHeadPose;
                copy.visemeId = 'rest';
                return copy;
              };
              const resetKfs = (list: StorySceneKeyframe[]) => {
                if (noSpeech) {
                  return list
                    .filter((k) => k.kind !== 'face')
                    .map(stripFaceFields);
                }
                const cleaned = list.map((k) => {
                  if (Math.abs(k.time - tNow) <= 0.03 || k.visemeId || k.mouthShape) {
                    const copy = { ...k };
                    delete copy.mouthShape;
                    if (copy.visemeId && copy.visemeId !== 'rest') copy.visemeId = 'rest';
                    return copy;
                  }
                  return k;
                });
                return upsertKeyframeIntoList(
                  cleaned,
                  {
                    position: it.position,
                    rotationDeg: it.rotationDeg,
                    scale: it.scale,
                    puppetPose: it.puppetPose,
                    handPoses: it.handPoses,
                    expressionId: 'neutral',
                    visemeId: 'rest',
                    faceParams: undefined,
                    faceHeadPose: undefined,
                  },
                  'face',
                  tNow,
                  0.025
                );
              };
              const nextLayers = (it.animationLayers ?? []).map((layer) => ({
                ...layer,
                expressionId: 'neutral',
                visemeId: 'rest',
                faceParams: undefined,
                faceHeadPose: undefined,
                keyframes: noSpeech
                  ? layer.keyframes.filter((k) => k.kind !== 'face').map(stripFaceFields)
                  : layer.isBase
                  ? resetKfs(layer.keyframes)
                  : layer.keyframes.map((k) => {
                      const copy = { ...k };
                      delete copy.mouthShape;
                      if (copy.visemeId && copy.visemeId !== 'rest') copy.visemeId = 'rest';
                      return copy;
                    }),
              }));
              return {
                ...it,
                expressionId: 'neutral',
                visemeId: 'rest',
                faceParams: undefined,
                faceHeadPose: undefined,
                ...(nextCharDefs ? { characterVisemeDefaults: nextCharDefs } : {}),
                keyframes: resetKfs(it.keyframes ?? []),
                animationLayers: nextLayers.length > 0 ? nextLayers : it.animationLayers,
              };
            }),
          };
        },
        { label: 'Reset Face to Neutral' }
      );
      setSelectedIds([charId]);
      if (modifyContext?.kind === 'viseme') {
        setModifyContext({ kind: 'sceneItem', itemId: charId });
      }
    },
    [modifyContext, stopSpeechPreview, updateStoryScene]
  );

  const handleDeleteSpeechClip = useCallback(
    (charId: string, clipId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) => {
            if (it.id !== charId) return it;
            const remainingSpeech = (it.speechClips ?? []).filter((sc) => sc.id !== clipId);
            const noSpeechLeft = remainingSpeech.length === 0;
            const reactPrefix = `kf_vreact_${clipId}_`;
            const cleanKf = (k: StorySceneKeyframe): StorySceneKeyframe => {
              if (!noSpeechLeft) return k;
              const copy = { ...k };
              if (copy.visemeId && copy.visemeId !== 'rest') copy.visemeId = 'rest';
              delete copy.mouthShape;
              return copy;
            };
            const nextLayers = (it.animationLayers ?? []).map((layer) => ({
              ...layer,
              ...(noSpeechLeft ? { visemeId: 'rest' } : {}),
              keyframes: layer.keyframes
                .filter((k) => !k.id.startsWith(reactPrefix))
                .map(cleanKf),
            }));
            return {
              ...it,
              speechClips: remainingSpeech,
              ...(noSpeechLeft ? { visemeId: 'rest' } : {}),
              keyframes: (it.keyframes ?? [])
                .filter((k) => !k.id.startsWith(reactPrefix))
                .map(cleanKf),
              animationLayers: nextLayers.length > 0 ? nextLayers : it.animationLayers,
            };
          }),
        }),
        { label: 'Remove Speech Clip' }
      );
      if (modifyContext?.kind === 'viseme' && modifyContext.speechClipId === clipId) {
        setModifyContext({ kind: 'sceneItem', itemId: charId });
      }
    },
    [modifyContext, updateStoryScene]
  );

  const handleSelectTimelinePhoneme = useCallback(
    (
      charId: string,
      clipId: string,
      wordId: string,
      chipId: string,
      phonemeId: string,
      centerTimeNorm: number
    ) => {
      setIsPlaying(false);
      setPlayhead(centerTimeNorm);
      if (audioScrubEnabled) {
        playStoryAudioScrubGrain(sceneState, centerTimeNorm);
      }
      setSelectedIds([charId]);
      setLeftTab('animate');
      setAnimateSubTab('face');
      setModifyContext({
        kind: 'viseme',
        visemeId: phonemeId,
        characterId: charId,
        speechClipId: clipId,
        wordId,
        chipId,
      });
    },
    [audioScrubEnabled, sceneState]
  );

  const handleUpdateTimelineChipPhoneme = useCallback(
    (
      charId: string,
      clipId: string,
      wordId: string,
      chipId: string,
      nextPhonemeId: string
    ) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id !== charId
              ? it
              : {
                  ...it,
                  speechClips: (it.speechClips ?? []).map((sc) =>
                    sc.id !== clipId
                      ? sc
                      : {
                          ...sc,
                          words: sc.words.map((w) =>
                            w.id !== wordId
                              ? w
                              : {
                                  ...w,
                                  chips: w.chips.map((c) =>
                                    c.id !== chipId
                                      ? c
                                      : { ...c, phoneme: nextPhonemeId, custom: undefined }
                                  ),
                                }
                          ),
                        }
                  ),
                }
          ),
        }),
        { label: 'Change Timeline Phoneme' }
      );
      setModifyContext((prev) =>
        prev?.kind === 'viseme' && prev.chipId === chipId
          ? { ...prev, visemeId: nextPhonemeId }
          : prev
      );
    },
    [updateStoryScene]
  );

  const handleUpdateTimelineChipShape = useCallback(
    (
      charId: string,
      clipId: string,
      wordId: string,
      chipId: string,
      patch: Partial<MouthShape>
    ) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) => {
            if (it.id !== charId) return it;
            const charLib = buildCharacterPhonemeLibrary(it, prev.customVisemeOverrides);
            return {
              ...it,
              speechClips: (it.speechClips ?? []).map((sc) =>
                sc.id !== clipId
                  ? sc
                  : {
                      ...sc,
                      words: sc.words.map((w) =>
                        w.id !== wordId
                          ? w
                          : {
                              ...w,
                              chips: w.chips.map((c) => {
                                if (c.id !== chipId) return c;
                                const baseShape =
                                  charLib.find((p) => p.id === c.phoneme)?.shape ??
                                  charLib[0].shape;
                                return {
                                  ...c,
                                  custom: {
                                    ...baseShape,
                                    ...(c.custom ?? {}),
                                    ...patch,
                                  },
                                };
                              }),
                            }
                      ),
                    }
              ),
            };
          }),
        }),
        { label: 'Edit Timeline Phoneme Mouth', coalesceKey: `story:chipShape:${chipId}` }
      );
    },
    [updateStoryScene]
  );

  const handleResetTimelineChipShape = useCallback(
    (charId: string, clipId: string, wordId: string, chipId: string) => {
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id !== charId
              ? it
              : {
                  ...it,
                  speechClips: (it.speechClips ?? []).map((sc) =>
                    sc.id !== clipId
                      ? sc
                      : {
                          ...sc,
                          words: sc.words.map((w) =>
                            w.id !== wordId
                              ? w
                              : {
                                  ...w,
                                  chips: w.chips.map((c) =>
                                    c.id !== chipId ? c : { ...c, custom: undefined }
                                  ),
                                }
                          ),
                        }
                  ),
                }
          ),
        }),
        { label: 'Reset Timeline Phoneme Mouth' }
      );
    },
    [updateStoryScene]
  );

  const handleSplitTimelineChip = useCallback(
    (charId: string, clipId: string, wordId: string, chipId: string) => {
      const charItem = sceneState.items.find((it) => it.id === charId);
      const clip = charItem?.speechClips?.find((sc) => sc.id === clipId);
      const word = clip?.words.find((w) => w.id === wordId);
      const chip = word?.chips.find((c) => c.id === chipId);
      if (!clip || !word || !chip) return;
      const res = splitSpeechPhonemeChip(clip.words, wordId, chipId);
      if (!res.newChipId) return;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id !== charId
              ? it
              : {
                  ...it,
                  speechClips: (it.speechClips ?? []).map((sc) =>
                    sc.id !== clipId ? sc : { ...sc, words: res.words }
                  ),
                }
          ),
        }),
        { label: 'Split Timeline Phoneme' }
      );
      const dur = Math.max(0.5, sceneState.duration);
      const centerSec = word.start + res.centerFrac * Math.max(0.02, word.end - word.start);
      const centerNorm = clampNum(clip.startTimeNorm + centerSec / dur, 0, 1);
      handleSelectTimelinePhoneme(charId, clipId, wordId, res.newChipId, chip.phoneme, centerNorm);
    },
    [handleSelectTimelinePhoneme, sceneState.duration, sceneState.items, updateStoryScene]
  );

  const handleDeleteTimelineChip = useCallback(
    (charId: string, clipId: string, wordId: string, chipId: string) => {
      const charItem = sceneState.items.find((it) => it.id === charId);
      const clip = charItem?.speechClips?.find((sc) => sc.id === clipId);
      const word = clip?.words.find((w) => w.id === wordId);
      if (!clip || !word || word.chips.length <= 1) return;
      const res = deleteSpeechPhonemeChip(clip.words, wordId, chipId);
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((it) =>
            it.id !== charId
              ? it
              : {
                  ...it,
                  speechClips: (it.speechClips ?? []).map((sc) =>
                    sc.id !== clipId ? sc : { ...sc, words: res.words }
                  ),
                }
          ),
        }),
        { label: 'Delete Timeline Phoneme' }
      );
      if (res.fallbackChipId && res.fallbackPhoneme) {
        const dur = Math.max(0.5, sceneState.duration);
        const midSec = (word.start + word.end) * 0.5;
        handleSelectTimelinePhoneme(
          charId,
          clipId,
          wordId,
          res.fallbackChipId,
          res.fallbackPhoneme,
          clampNum(clip.startTimeNorm + midSec / dur, 0, 1)
        );
      }
    },
    [handleSelectTimelinePhoneme, sceneState.duration, sceneState.items, updateStoryScene]
  );

  // Sync live puppet pose with active target layer & its pose keyframes when auto-key is off
  const syncPuppetPoseInLayer = useCallback(
    (
      item: StorySceneItem,
      nextPose: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> | undefined,
      autoKeyEnabled: boolean,
      tNow: number
    ): StorySceneItem => {
      const activeLayer = getActiveTargetLayer(item);
      return commitLayerPatchToItem(item, activeLayer.id, (layer) => {
        const updatedLayer: StoryAnimationLayer = { ...layer, puppetPose: nextPose };
        const defaultPos: [number, number, number] =
          layer.isBase || layer.blendMode === 'override' ? item.position : [0, 0, 0];
        const defaultRot: [number, number, number] =
          layer.isBase || layer.blendMode === 'override' ? item.rotationDeg : [0, 0, 0];
        const defaultScale: [number, number, number] =
          layer.isBase || layer.blendMode === 'override' ? item.scale : [1, 1, 1];

        if (autoKeyEnabled || isRecording) {
          if (nextPose) {
            updatedLayer.keyframes = upsertKeyframeIntoList(
              layer.keyframes,
              {
                position: defaultPos,
                rotationDeg: defaultRot,
                scale: defaultScale,
                puppetPose: nextPose,
                handPoses: layer.handPoses,
                expressionId: layer.expressionId,
                visemeId: layer.visemeId,
              },
              'pose',
              tNow,
              isRecording ? 0.018 : 0.025
            );
          }
          return updatedLayer;
        }
        const poseKfs = layer.keyframes.filter((k) => Boolean(k.puppetPose));
        if (poseKfs.length === 1) {
          const targetId = poseKfs[0].id;
          updatedLayer.keyframes = layer.keyframes.map((k) =>
            k.id === targetId
              ? { ...k, puppetPose: nextPose ? { ...nextPose } : undefined }
              : k
          );
        } else if (poseKfs.length > 1) {
          if (nextPose) {
            updatedLayer.keyframes = upsertKeyframeIntoList(
              layer.keyframes,
              {
                position: defaultPos,
                rotationDeg: defaultRot,
                scale: defaultScale,
                puppetPose: nextPose,
                handPoses: layer.handPoses,
                expressionId: layer.expressionId,
                visemeId: layer.visemeId,
              },
              'pose',
              tNow,
              0.03
            );
          } else {
            updatedLayer.keyframes = layer.keyframes.map((k) =>
              k.puppetPose ? { ...k, puppetPose: undefined } : k
            );
          }
        }
        return updatedLayer;
      });
    },
    [isRecording, upsertKeyframeIntoList]
  );

  // Puppet Joint Edits (respects Auto-Key, Live Record, and Active Target Layer!)
  const handleUpdatePuppetJoint = useCallback(
    (
      itemId: string,
      part: StoryPuppetPartId,
      patch: Partial<StoryPuppetJointPose>,
      mirrorToOpposite = false
    ) => {
      const tNow = playheadRef.current;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            const prevPose = activeLayer.puppetPose ?? {};
            const curJoint = prevPose[part] ?? { ...EMPTY_PUPPET_JOINT_POSE };
            const nextJoint = { ...curJoint, ...patch };
            const nextPose = { ...prevPose, [part]: nextJoint };

            const partDef = STORY_PUPPET_PARTS.find((p) => p.id === part);
            if ((mirrorToOpposite || item.puppetSymmetry) && partDef?.oppositeId) {
              nextPose[partDef.oppositeId] = {
                rxDeg: nextJoint.rxDeg,
                ryDeg: -nextJoint.ryDeg,
                rzDeg: -nextJoint.rzDeg,
                offsetX: -nextJoint.offsetX,
                offsetY: nextJoint.offsetY,
                offsetZ: nextJoint.offsetZ,
              };
            }
            return syncPuppetPoseInLayer(item, nextPose, Boolean(prev.autoKey), tNow);
          }),
        }),
        {
          label: 'Pose Joint',
          coalesceKey: isRecording ? 'story:liveRecord' : `story:joint:${itemId}:${part}`,
          coalesceWindowMs: isRecording ? 1500 : 600,
        }
      );
    },
    [isRecording, syncPuppetPoseInLayer, updateStoryScene]
  );

  const handleBatchUpdatePuppetJoints = useCallback(
    (
      itemId: string,
      updates: Partial<Record<StoryPuppetPartId, Partial<StoryPuppetJointPose>>>,
      mirrorToOpposite = false
    ) => {
      const tNow = playheadRef.current;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            const nextPose: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> = {
              ...(activeLayer.puppetPose ?? {}),
            };
            for (const [rawPart, patch] of Object.entries(updates) as [
              StoryPuppetPartId,
              Partial<StoryPuppetJointPose> | undefined,
            ][]) {
              if (!patch) continue;
              const curJoint = nextPose[rawPart] ?? { ...EMPTY_PUPPET_JOINT_POSE };
              const nextJoint = { ...curJoint, ...patch };
              nextPose[rawPart] = nextJoint;
              const partDef = STORY_PUPPET_PARTS.find((p) => p.id === rawPart);
              if ((mirrorToOpposite || item.puppetSymmetry) && partDef?.oppositeId) {
                nextPose[partDef.oppositeId] = {
                  rxDeg: nextJoint.rxDeg,
                  ryDeg: -nextJoint.ryDeg,
                  rzDeg: -nextJoint.rzDeg,
                  offsetX: -nextJoint.offsetX,
                  offsetY: nextJoint.offsetY,
                  offsetZ: nextJoint.offsetZ,
                };
              }
            }
            return syncPuppetPoseInLayer(item, nextPose, Boolean(prev.autoKey), tNow);
          }),
        }),
        {
          label: 'Pose Limb IK',
          coalesceKey: isRecording ? 'story:liveRecord' : `story:ik:${itemId}`,
          coalesceWindowMs: isRecording ? 1500 : 600,
        }
      );
    },
    [isRecording, syncPuppetPoseInLayer, updateStoryScene]
  );

  const selectedPuppetPart: StoryPuppetPartId | null =
    modifyContext?.kind === 'puppetPart' ? modifyContext.part : null;

  const handleSelectPuppetPart = useCallback(
    (part: StoryPuppetPartId | null, explicitItemId?: string) => {
      const targetId = explicitItemId ?? activeCharacter?.id ?? selectedIds[0];
      if (!targetId) return;
      setSelectedIds([targetId]);
      if (part) {
        setModifyContext({ kind: 'puppetPart', itemId: targetId, part });
      } else {
        setModifyContext({ kind: 'sceneItem', itemId: targetId });
      }
    },
    [activeCharacter?.id, selectedIds]
  );

  const handleResetPuppetJoint = useCallback(
    (itemId: string, part: StoryPuppetPartId) => {
      const tNow = playheadRef.current;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            const nextPose = { ...(activeLayer.puppetPose ?? {}) };
            delete nextPose[part];
            const normalized = Object.keys(nextPose).length > 0 ? nextPose : undefined;
            return syncPuppetPoseInLayer(item, normalized, Boolean(prev.autoKey), tNow);
          }),
        }),
        { label: 'Reset Joint' }
      );
    },
    [syncPuppetPoseInLayer, updateStoryScene]
  );

  const handleUpdateHandPose = useCallback(
    (
      itemId: string,
      side: 'left' | 'right',
      posePatch: Partial<StoryHandPose>,
      mirrorToOpposite = false,
      options?: { forceKey?: boolean; ignoreSymmetry?: boolean }
    ) => {
      const tNow = playheadRef.current;
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== itemId) return item;
            const activeLayer = getActiveTargetLayer(item);
            const prevHands = activeLayer.handPoses ?? {};
            const curSidePose = prevHands[side] ?? { ...DEFAULT_HAND_POSE };
            const nextSidePose: StoryHandPose = { ...curSidePose, ...posePatch };
            const nextHands: { left?: StoryHandPose; right?: StoryHandPose } = {
              ...prevHands,
              [side]: nextSidePose,
            };
            if ((mirrorToOpposite || item.puppetSymmetry) && !options?.ignoreSymmetry) {
              const oppSide = side === 'left' ? 'right' : 'left';
              nextHands[oppSide] = { ...nextSidePose };
            }
            return commitLayerPatchToItem(item, activeLayer.id, (layer) => {
              const nextLayer: StoryAnimationLayer = { ...layer, handPoses: nextHands };
              if (prev.autoKey || isRecording || options?.forceKey) {
                let baseKfs = layer.keyframes;
                // If force-keying a hand grab/release mid-timeline with no prior hand keyframes,
                // preserve the prior hand pose at t=0 so the hand transitions naturally.
                if (
                  options?.forceKey &&
                  tNow > 0.015 &&
                  !baseKfs.some((k) => k.handPoses !== undefined)
                ) {
                  baseKfs = upsertKeyframeIntoList(
                    baseKfs,
                    {
                      position: layer.isBase ? item.position : [0, 0, 0],
                      rotationDeg: layer.isBase ? item.rotationDeg : [0, 0, 0],
                      scale: layer.isBase ? item.scale : [1, 1, 1],
                      puppetPose: layer.puppetPose,
                      handPoses: prevHands,
                      expressionId: layer.expressionId,
                      visemeId: layer.visemeId,
                    },
                    'pose',
                    0,
                    0.015
                  );
                }
                nextLayer.keyframes = upsertKeyframeIntoList(
                  baseKfs,
                  {
                    position: layer.isBase ? item.position : [0, 0, 0],
                    rotationDeg: layer.isBase ? item.rotationDeg : [0, 0, 0],
                    scale: layer.isBase ? item.scale : [1, 1, 1],
                    puppetPose: layer.puppetPose,
                    handPoses: nextHands,
                    expressionId: layer.expressionId,
                    visemeId: layer.visemeId,
                  },
                  'pose',
                  tNow,
                  isRecording ? 0.018 : 0.025
                );
              }
              return nextLayer;
            });
          }),
        }),
        {
          label: options?.forceKey ? 'Wrap Hand Grip' : 'Pose Hand',
          coalesceKey: isRecording ? 'story:liveRecord' : `story:hand:${itemId}:${side}`,
          coalesceWindowMs: isRecording ? 1500 : 600,
        }
      );
    },
    [isRecording, updateStoryScene, upsertKeyframeIntoList]
  );

  const handleUpdateLook = useCallback(
    (patch: Partial<StoryLookSettings>) => {
      updateStoryScene(
        (prev) => {
          const nextLook = { ...prev.look, ...patch };
          let nextLights = prev.lights;
          if (
            typeof patch.sunAngleDeg === 'number' ||
            typeof patch.sunElevationDeg === 'number'
          ) {
            const keyIdx = prev.lights.findIndex((l) => l.id === 'light_key_sun');
            const fallbackDirIdx = prev.lights.findIndex((l) => l.kind === 'directional');
            const targetIdx = keyIdx >= 0 ? keyIdx : fallbackDirIdx;
            if (targetIdx >= 0) {
              const targetLight = prev.lights[targetIdx];
              const azRad = ((nextLook.sunAngleDeg ?? 42) * Math.PI) / 180;
              const elRad = (Math.max(8, Math.min(85, nextLook.sunElevationDeg ?? 46)) * Math.PI) / 180;
              const dist = prev.worldImported ? 18 : 12;
              const horiz = Math.cos(elRad) * dist;
              const t = targetLight.target ?? [0, 0.8, 0];
              const keyPos: [number, number, number] = [
                Number((t[0] + Math.sin(azRad) * horiz).toFixed(2)),
                Number((t[1] + Math.sin(elRad) * dist).toFixed(2)),
                Number((t[2] + Math.cos(azRad) * horiz).toFixed(2)),
              ];
              nextLights = prev.lights.map((l, i) =>
                i === targetIdx ? { ...l, position: keyPos } : l
              );
            }
          }
          return { ...prev, look: nextLook, lights: nextLights };
        },
        { label: 'Edit Scene Look', coalesceKey: 'story:look' }
      );
    },
    [updateStoryScene]
  );

  const handleApplySunPreset = useCallback(
    (azimuthDeg: number, elevationDeg: number) => {
      updateStoryScene(
        (prev) => {
          const charItem =
            prev.items.find((it) => it.kind === 'character' && selectedIds.includes(it.id)) ??
            prev.items.find((it) => it.kind === 'character' && it.visible);
          const center: [number, number, number] = charItem
            ? [charItem.position[0], charItem.position[1] + 0.9, charItem.position[2]]
            : [0, 0.8, 0];
          const rotRad = charItem ? (charItem.rotationDeg[1] * Math.PI) / 180 : 0;
          const worldAzDeg = azimuthDeg + (charItem ? charItem.rotationDeg[1] : 0);
          const normAz = ((worldAzDeg % 360) + 360) % 360;
          const azRad = (normAz * Math.PI) / 180;
          const elRad = (Math.max(8, Math.min(85, elevationDeg)) * Math.PI) / 180;
          const dist = prev.worldImported ? 18 : 12;
          const horiz = Math.cos(elRad) * dist;
          void rotRad;
          const keyPos: [number, number, number] = [
            Number((center[0] + Math.sin(azRad) * horiz).toFixed(2)),
            Number((center[1] + Math.sin(elRad) * dist).toFixed(2)),
            Number((center[2] + Math.cos(azRad) * horiz).toFixed(2)),
          ];
          const keyIdx = prev.lights.findIndex((l) => l.id === 'light_key_sun');
          const fallbackDirIdx = prev.lights.findIndex((l) => l.kind === 'directional');
          const targetIdx = keyIdx >= 0 ? keyIdx : fallbackDirIdx;
          const nextLights =
            targetIdx >= 0
              ? prev.lights.map((l, i) =>
                  i === targetIdx ? { ...l, position: keyPos, target: center, visible: true } : l
                )
              : prev.lights;
          return {
            ...prev,
            look: {
              ...prev.look,
              sunAngleDeg: Math.round(normAz),
              sunElevationDeg: Math.round(elevationDeg),
            },
            lights: nextLights,
          };
        },
        { label: 'Set Key Sun Angle' }
      );
    },
    [selectedIds, updateStoryScene]
  );

  const handleApplyCameraFraming = useCallback(
    (preset: StoryCameraFramingPreset) => {
      const targetFov = preset === 'closeup' ? 32 : preset === 'wide' ? 52 : 42;
      setActiveViewportFov(targetFov);
      viewportActionsRef.current?.frameCameraPreset(preset, targetFov);
      if (sceneState.activeCameraId !== 'studio') {
        handleUpdateCamera(sceneState.activeCameraId, { fov: targetFov });
      }
    },
    [handleUpdateCamera, sceneState.activeCameraId]
  );

  const handleChangeActiveFov = useCallback(
    (fov: number) => {
      setActiveViewportFov(fov);
      viewportActionsRef.current?.setActiveFov(fov);
      if (sceneState.activeCameraId !== 'studio') {
        handleUpdateCamera(sceneState.activeCameraId, { fov });
      }
    },
    [handleUpdateCamera, sceneState.activeCameraId]
  );

  const handleTogglePreviewMode = useCallback(() => {
    setIsPreviewMode((prev) => {
      const next = !prev;
      if (next) {
        setIsRecording(false);
        setPlayhead(0);
        setIsPlaying(true);
      } else {
        setIsPlaying(false);
      }
      return next;
    });
  }, []);

  // Quick Scene Blocking Actions (Drop Flush / Walk To / Sit On Prop / Converse Overlay)
  const handleDropItemToSurface = useCallback(
    (itemId: string) => {
      const item = sceneState.items.find((i) => i.id === itemId);
      if (!item || item.kind === 'audio' || item.parentItemId) return;
      const cur = evaluateLayeredItemTransform(item, playheadRef.current, sceneState.duration);
      const groundY =
        viewportActionsRef.current?.getSurfaceHeightBelow(
          cur.position[0],
          cur.position[2],
          Math.max(cur.position[1] + 5, 60),
          itemId
        ) ??
        (sceneState.worldImported && currentLevel
          ? sampleStoryWorldGroundY(currentLevel, cur.position[0], cur.position[2])
          : 0);
      handleUpdateSceneItem(itemId, {
        position: [cur.position[0], Number(groundY.toFixed(3)), cur.position[2]],
      });
    },
    [currentLevel, handleUpdateSceneItem, sceneState.duration, sceneState.items, sceneState.worldImported]
  );

  const handleQuickWalkToTarget = useCallback(
    (charId: string, targetId: string) => {
      const charItem = sceneState.items.find(
        (i) => i.id === charId && i.kind === 'character'
      );
      const targetItem = sceneState.items.find(
        (i) => i.id === targetId && i.kind !== 'audio'
      );
      if (!charItem || !targetItem) return;

      const tNow = clampNum(playheadRef.current, 0, 0.85);
      const curXform = evaluateLayeredItemTransform(charItem, tNow, sceneState.duration);
      const tgtXform = evaluateLayeredItemTransform(targetItem, tNow, sceneState.duration);
      const bounds = viewportActionsRef.current?.measureItemBounds(targetId);

      let dx = curXform.position[0] - tgtXform.position[0];
      let dz = curXform.position[2] - tgtXform.position[2];
      let dist = Math.hypot(dx, dz);
      if (dist < 0.05) {
        dx = 0;
        dz = 1;
        dist = 1;
      }
      const radiusXZ = bounds ? Math.max(bounds.size[0], bounds.size[2]) * 0.5 : 0.45;
      const standDist = radiusXZ + 0.65;
      const destX = Number((tgtXform.position[0] + (dx / dist) * standDist).toFixed(3));
      const destZ = Number((tgtXform.position[2] + (dz / dist) * standDist).toFixed(3));
      const destY = Number(
        (
          viewportActionsRef.current?.getSurfaceHeightBelow(
            destX,
            destZ,
            tgtXform.position[1] + 3,
            charId
          ) ?? tgtXform.position[1]
        ).toFixed(3)
      );
      const yawDeg = Number(
        ((Math.atan2(tgtXform.position[0] - destX, tgtXform.position[2] - destZ) * 180) / Math.PI).toFixed(1)
      );
      const walkDurNorm = clampNum(2.2 / Math.max(1, sceneState.duration), 0.1, 1 - tNow);
      const endT = clampNum(tNow + walkDurNorm, 0.05, 1);

      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== charId) return item;
            const existing = item.motionChain ?? [];
            const overlays = existing.filter((s) => s.bodyMask && s.bodyMask !== 'fullBody');
            const priorFull = resolveMotionChainSpans(
              existing.filter((s) => !s.bodyMask || s.bodyMask === 'fullBody')
            )
              .filter((sp) => sp.startTime < tNow - 0.02)
              .map((sp) => ({
                ...sp.step,
                startTime: sp.startTime,
                durationNorm: clampNum(
                  Math.min(sp.durationNorm, tNow - sp.startTime),
                  0.04,
                  1 - sp.startTime
                ),
              }));

            const walkStep: StoryMotionChainStep = {
              id: `chain_${uid()}`,
              presetId: 'mot_walk',
              label: 'Casual Walk',
              slot: 'walk',
              bodyMask: 'fullBody',
              speed: 1,
              blendIn: 0.25,
              blendOut: 0.25,
              mirror: false,
              loop: true,
              startTime: tNow,
              durationNorm: walkDurNorm,
            };

            const nextChain: StoryMotionChainStep[] = [...priorFull, walkStep, ...overlays];
            if (endT < 0.96) {
              nextChain.push({
                id: `chain_${uid()}`,
                presetId: 'mot_idle',
                label: 'Balanced Idle',
                slot: 'idle',
                bodyMask: 'fullBody',
                speed: 1,
                blendIn: 0.3,
                blendOut: 0.2,
                mirror: false,
                loop: true,
                startTime: endT,
                durationNorm: clampNum(1 - endT, 0.04, 1 - endT),
              });
            }

            let nextKfs = upsertKeyframeIntoList(
              item.keyframes,
              {
                position: curXform.position,
                rotationDeg: [0, yawDeg, 0],
                scale: item.scale,
                puppetPose: item.puppetPose,
                handPoses: item.handPoses,
                expressionId: item.expressionId,
                visemeId: item.visemeId,
              },
              'transform',
              tNow,
              0.02
            );
            nextKfs = upsertKeyframeIntoList(
              nextKfs,
              {
                position: [destX, destY, destZ],
                rotationDeg: [0, yawDeg, 0],
                scale: item.scale,
                puppetPose: item.puppetPose,
                handPoses: item.handPoses,
                expressionId: item.expressionId,
                visemeId: item.visemeId,
              },
              'transform',
              endT,
              0.02
            );

            return {
              ...item,
              position: endT <= 0.05 ? [destX, destY, destZ] : item.position,
              rotationDeg: [0, yawDeg, 0],
              keepFeetPlanted: true,
              puppetPose: undefined,
              motionChain: nextChain,
              keyframes: nextKfs,
              livingLife: {
                ...createDefaultLivingLife(),
                ...(item.livingLife ?? {}),
                lookAtTargetId: targetId,
              },
            };
          }),
        }),
        { label: `Walk ${charItem.name} to ${targetItem.name}` }
      );
      setPlayhead(endT);
    },
    [sceneState.duration, sceneState.items, updateStoryScene, upsertKeyframeIntoList]
  );

  const handleQuickSitOnProp = useCallback(
    (charId: string, propId: string, faceTargetId?: string | null) => {
      const charItem = sceneState.items.find(
        (i) => i.id === charId && i.kind === 'character'
      );
      const propItem = sceneState.items.find(
        (i) => i.id === propId && i.kind !== 'audio'
      );
      if (!charItem || !propItem) return;

      const tNow = clampNum(playheadRef.current, 0, 0.92);
      const bounds = viewportActionsRef.current?.measureItemBounds(propId);
      const propPos = evaluateLayeredItemTransform(propItem, tNow, sceneState.duration).position;
      const seatX = Number((bounds ? bounds.center[0] : propPos[0]).toFixed(3));
      const seatZ = Number((bounds ? bounds.center[2] : propPos[2]).toFixed(3));
      const rawTopY = bounds ? bounds.max[1] : propPos[1] + 0.52;
      const seatY = Number(Math.max(0, rawTopY - 0.12).toFixed(3));

      let seatYaw = propItem.rotationDeg[1];
      if (faceTargetId && faceTargetId !== 'camera') {
        const faceItem = sceneState.items.find(
          (i) => i.id === faceTargetId && i.kind !== 'audio'
        );
        if (faceItem) {
          const facePos = evaluateLayeredItemTransform(faceItem, tNow, sceneState.duration).position;
          seatYaw = Number(
            ((Math.atan2(facePos[0] - seatX, facePos[2] - seatZ) * 180) / Math.PI).toFixed(1)
          );
        }
      } else if (faceTargetId === 'camera') {
        const camPose = viewportActionsRef.current?.getCameraPose();
        if (camPose) {
          seatYaw = Number(
            ((Math.atan2(camPose.position[0] - seatX, camPose.position[2] - seatZ) * 180) / Math.PI).toFixed(1)
          );
        }
      }

      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== charId) return item;
            const existing = item.motionChain ?? [];
            const overlays = existing.filter((s) => s.bodyMask && s.bodyMask !== 'fullBody');
            const priorFull = resolveMotionChainSpans(
              existing.filter((s) => !s.bodyMask || s.bodyMask === 'fullBody')
            )
              .filter((sp) => sp.startTime < tNow - 0.02)
              .map((sp) => ({
                ...sp.step,
                startTime: sp.startTime,
                durationNorm: clampNum(
                  Math.min(sp.durationNorm, tNow - sp.startTime),
                  0.04,
                  1 - sp.startTime
                ),
              }));

            const sitStep: StoryMotionChainStep = {
              id: `chain_${uid()}`,
              presetId: 'mot_sit',
              label: 'Seated Idle',
              slot: 'sit',
              bodyMask: 'fullBody',
              speed: 0.9,
              blendIn: 0.3,
              blendOut: 0.25,
              mirror: false,
              loop: true,
              startTime: tNow,
              durationNorm: clampNum(1 - tNow, 0.08, 1 - tNow),
            };

            const nextKfs =
              prev.autoKey || item.keyframes.length > 1
                ? upsertKeyframeIntoList(
                    item.keyframes,
                    {
                      position: [seatX, seatY, seatZ],
                      rotationDeg: [0, seatYaw, 0],
                      scale: item.scale,
                      puppetPose: item.puppetPose,
                      handPoses: item.handPoses,
                      expressionId: item.expressionId,
                      visemeId: item.visemeId,
                    },
                    'transform',
                    tNow,
                    0.02
                  )
                : [
                    {
                      id: item.keyframes[0]?.id ?? `kf_${uid()}`,
                      time: item.keyframes[0]?.time ?? 0,
                      kind: 'transform' as const,
                      position: [seatX, seatY, seatZ] as [number, number, number],
                      rotationDeg: [0, seatYaw, 0] as [number, number, number],
                      scale: item.scale,
                    },
                  ];

            return {
              ...item,
              position: [seatX, seatY, seatZ],
              rotationDeg: [0, seatYaw, 0],
              animSlot: 'sit',
              keepFeetPlanted: false,
              puppetPose: undefined,
              motionChain: [...priorFull, sitStep, ...overlays],
              keyframes: nextKfs,
              livingLife: {
                ...createDefaultLivingLife(),
                ...(item.livingLife ?? {}),
                lookAtTargetId: faceTargetId ?? item.livingLife?.lookAtTargetId ?? null,
              },
            };
          }),
        }),
        { label: `Sit ${charItem.name} on ${propItem.name}` }
      );
    },
    [sceneState.duration, sceneState.items, updateStoryScene, upsertKeyframeIntoList]
  );

  const handleQuickConverseOverlay = useCallback(
    (charId: string, listenerId: string) => {
      const tNow = clampNum(playheadRef.current, 0, 0.92);
      const durNorm = clampNum(2.8 / Math.max(1, sceneState.duration), 0.1, 1 - tNow);
      updateStoryScene(
        (prev) => ({
          ...prev,
          items: prev.items.map((item) => {
            if (item.id !== charId) return item;
            const talkOverlay: StoryMotionChainStep = {
              id: `chain_${uid()}`,
              presetId: 'mot_talk',
              label: 'Converse / Talk',
              slot: 'talk',
              bodyMask: 'upperBody',
              speed: 1.0,
              blendIn: 0.25,
              blendOut: 0.25,
              mirror: false,
              loop: true,
              startTime: tNow,
              durationNorm: durNorm,
            };
            return {
              ...item,
              motionChain: [...(item.motionChain ?? []), talkOverlay],
              livingLife: {
                ...createDefaultLivingLife(),
                ...(item.livingLife ?? {}),
                lookAtTargetId: listenerId,
              },
            };
          }),
        }),
        { label: 'Add Converse Overlay' }
      );
    },
    [sceneState.duration, updateStoryScene]
  );

  // Contact Pinning & Path Blocking (Green Character Pin -> Red Target Pin)
  useEffect(() => {
    if (leftTab !== 'animate' || animateSubTab !== 'pinPath' || isPreviewMode) {
      setPinClickMode('none');
    }
  }, [animateSubTab, isPreviewMode, leftTab]);

  const buildInitialPinPlan = useCallback(
    (prev: StorySceneState, charId: string, explicitPropId?: string | null): StoryPinPathPlan | null => {
      const charItem = prev.items.find((i) => i.id === charId && i.kind === 'character');
      if (!charItem) return null;

      const seatProp =
        (explicitPropId
          ? prev.items.find((i) => i.id === explicitPropId && i.kind !== 'audio')
          : null) ??
        prev.items.find(
          (i) =>
            i.kind === 'object' &&
            i.visible &&
            /log|bench|chair|seat|stump|crate|sofa|couch/i.test(i.name)
        ) ??
        prev.items.find((i) => i.kind === 'object' && i.visible) ??
        null;

      let redTargetPos: [number, number, number] | undefined;
      let redTargetItemId: string | null = seatProp?.id ?? null;
      if (seatProp) {
        const bounds = viewportActionsRef.current?.measureItemBounds(seatProp.id);
        if (bounds) {
          redTargetPos = [
            Number(bounds.center[0].toFixed(3)),
            Number(bounds.max[1].toFixed(3)),
            Number(bounds.center[2].toFixed(3)),
          ];
        } else {
          const propXform = evaluateLayeredItemTransform(
            seatProp,
            playheadRef.current,
            prev.duration
          );
          redTargetPos = [
            Number(propXform.position[0].toFixed(3)),
            Number((propXform.position[1] + 0.45).toFixed(3)),
            Number(propXform.position[2].toFixed(3)),
          ];
        }
      }

      const targetRef = redTargetPos ?? [
        Number((charItem.position[0] + 1.8).toFixed(3)),
        0.42,
        Number((charItem.position[2] - 1.4).toFixed(3)),
      ];
      const camPose = viewportActionsRef.current?.getCameraPose();
      const redTargetYawDeg = camPose
        ? Number(
            (
              (Math.atan2(
                camPose.position[0] - targetRef[0],
                camPose.position[2] - targetRef[2]
              ) *
                180) /
              Math.PI
            ).toFixed(1)
          )
        : charItem.rotationDeg[1];

      return createDefaultPinPathPlan({
        charItem,
        redTargetPos: targetRef,
        redTargetYawDeg,
        redTargetItemId,
        startTimeNorm: clampNum(playheadRef.current, 0, 0.78),
      });
    },
    []
  );

  const handleInitOrUpdatePinPlan = useCallback(
    (charId: string, patch?: Partial<StoryPinPathPlan>) => {
      updateStoryScene(
        (prev) => {
          const existing = prev.pinPathPlans?.[charId];
          const basePlan = existing ?? buildInitialPinPlan(prev, charId);
          if (!basePlan) return prev;
          const nextPlan: StoryPinPathPlan = {
            ...basePlan,
            ...(patch ?? {}),
            charId,
            enabled: true,
          };
          return {
            ...prev,
            pinPathPlans: {
              ...(prev.pinPathPlans ?? {}),
              [charId]: nextPlan,
            },
          };
        },
        {
          label: 'Adjust Contact Pin',
          coalesceKey: `story:pin:${charId}`,
          coalesceWindowMs: 450,
        }
      );
    },
    [buildInitialPinPlan, updateStoryScene]
  );

  const handleDeletePinPlan = useCallback(
    (charId: string) => {
      setPinClickMode('none');
      updateStoryScene(
        (prev) => {
          const next = { ...(prev.pinPathPlans ?? {}) };
          delete next[charId];
          return { ...prev, pinPathPlans: next };
        },
        { label: 'Clear Contact Pin' }
      );
    },
    [updateStoryScene]
  );

  const handleSnapRedToPropTop = useCallback(
    (charId: string, propId: string) => {
      const propItem = sceneState.items.find((i) => i.id === propId && i.kind !== 'audio');
      if (!propItem) return;
      const bounds = viewportActionsRef.current?.measureItemBounds(propId);
      const propPos = evaluateLayeredItemTransform(
        propItem,
        playheadRef.current,
        sceneState.duration
      ).position;
      const nextRedPos: [number, number, number] = bounds
        ? [
            Number(bounds.center[0].toFixed(3)),
            Number(bounds.max[1].toFixed(3)),
            Number(bounds.center[2].toFixed(3)),
          ]
        : [
            Number(propPos[0].toFixed(3)),
            Number((propPos[1] + 0.45).toFixed(3)),
            Number(propPos[2].toFixed(3)),
          ];
      handleInitOrUpdatePinPlan(charId, {
        redTargetPos: nextRedPos,
        redTargetItemId: propId,
        showInViewport: true,
      });
    },
    [handleInitOrUpdatePinPlan, sceneState.duration, sceneState.items]
  );

  const handleMatchRedFrontToCamera = useCallback(
    (charId: string) => {
      const camPose = viewportActionsRef.current?.getCameraPose();
      if (!camPose) return;
      updateStoryScene(
        (prev) => {
          const plan = prev.pinPathPlans?.[charId] ?? buildInitialPinPlan(prev, charId);
          if (!plan) return prev;
          const yaw = Number(
            (
              (Math.atan2(
                camPose.position[0] - plan.redTargetPos[0],
                camPose.position[2] - plan.redTargetPos[2]
              ) *
                180) /
              Math.PI
            ).toFixed(1)
          );
          return {
            ...prev,
            pinPathPlans: {
              ...(prev.pinPathPlans ?? {}),
              [charId]: { ...plan, redTargetYawDeg: yaw },
            },
          };
        },
        { label: 'Face Red Marker to Camera' }
      );
    },
    [buildInitialPinPlan, updateStoryScene]
  );

  const handleProcessPinPath = useCallback(
    (charId: string, jumpToEnd = false) => {
      const charItem = sceneState.items.find((i) => i.id === charId && i.kind === 'character');
      if (!charItem) return;
      const plan =
        sceneState.pinPathPlans?.[charId] ?? buildInitialPinPlan(sceneState, charId);
      if (!plan) return;

      const startNorm = clampNum(plan.startTimeNorm, 0, 0.85);
      const startTr = evaluateLayeredItemTransform(charItem, startNorm, sceneState.duration);
      const metrics = viewportActionsRef.current?.measureCharacterPinMetrics(charId);
      const targetBounds = plan.redTargetItemId
        ? viewportActionsRef.current?.measureItemBounds(plan.redTargetItemId) ?? null
        : null;
      const stepOverObstacles = (plan.stepOverItemIds ?? [])
        .map((obsId) => viewportActionsRef.current?.measureItemBounds(obsId) ?? null)
        .filter((b): b is NonNullable<typeof b> => Boolean(b));

      const baked = synthesizePinPathAnimation({
        item: charItem,
        plan,
        startPos: startTr.position,
        startYawDeg: startTr.rotationDeg[1],
        sceneDurationSec: sceneState.duration,
        metrics,
        targetBounds,
        stepOverObstacles,
        sampleGroundY: viewportActionsRef.current
          ? (x, z) => viewportActionsRef.current?.getSurfaceHeightBelow(x, z, 20, charId) ?? 0
          : undefined,
      });

      const oldDur = Math.max(0.5, sceneState.duration);
      const newDur = Math.max(oldDur, baked.computed.recommendedSceneDurationSec);
      const timeScale = oldDur / newDur;

      updateStoryScene(
        (prev) => ({
          ...prev,
          duration: newDur,
          beats:
            timeScale < 0.999
              ? (prev.beats ?? []).map((b) => ({
                  ...b,
                  time: clampNum(b.time * timeScale, 0, 1),
                }))
              : prev.beats,
          cameraLookCues:
            timeScale < 0.999
              ? (prev.cameraLookCues ?? []).map((c) => ({
                  ...c,
                  time: clampNum(c.time * timeScale, 0, 1),
                }))
              : prev.cameraLookCues,
          pinPathPlans: {
            ...(prev.pinPathPlans ?? {}),
            [charId]: { ...plan },
          },
          items: prev.items.map((it) => {
            if (it.id === charId) {
              const scaledUpperLayers = (it.animationLayers ?? [])
                .filter((l) => !l.isBase && l.id !== BASE_LAYER_ID)
                .map((l) => ({
                  ...l,
                  keyframes:
                    timeScale < 0.999
                      ? l.keyframes.map((k) => ({ ...k, time: clampNum(k.time * timeScale, 0, 1) }))
                      : l.keyframes,
                }));
              const hasBase = (it.animationLayers ?? []).some(
                (l) => l.isBase || l.id === BASE_LAYER_ID
              );
              const nextLayers = hasBase
                ? (it.animationLayers ?? []).map((l) =>
                    l.isBase || l.id === BASE_LAYER_ID
                      ? { ...l, keyframes: baked.keyframes, puppetPose: undefined }
                      : {
                          ...l,
                          keyframes:
                            timeScale < 0.999
                              ? l.keyframes.map((k) => ({
                                  ...k,
                                  time: clampNum(k.time * timeScale, 0, 1),
                                }))
                              : l.keyframes,
                        }
                  )
                : scaledUpperLayers.length > 0
                ? scaledUpperLayers
                : it.animationLayers;

              return {
                ...it,
                position: baked.position,
                rotationDeg: baked.rotationDeg,
                animSlot: baked.computed.slot,
                keepFeetPlanted: baked.keepFeetPlanted,
                puppetPose: undefined,
                keyframes: baked.keyframes,
                motionChain: baked.motionChain,
                animationLayers: nextLayers,
              };
            }
            if (timeScale >= 0.999) return it;
            return {
              ...it,
              clipStart: clampNum(it.clipStart * timeScale, 0, 1),
              clipDuration: clampNum(it.clipDuration * timeScale, 0.02, 1),
              dialogueStartNorm:
                typeof it.dialogueStartNorm === 'number'
                  ? clampNum(it.dialogueStartNorm * timeScale, 0, 1)
                  : it.dialogueStartNorm,
              dialogueDurationNorm:
                typeof it.dialogueDurationNorm === 'number'
                  ? clampNum(it.dialogueDurationNorm * timeScale, 0.02, 1)
                  : it.dialogueDurationNorm,
              keyframes: (it.keyframes ?? []).map((k) => ({
                ...k,
                time: clampNum(k.time * timeScale, 0, 1),
              })),
              motionChain: (it.motionChain ?? []).map((st) => ({
                ...st,
                startTime:
                  typeof st.startTime === 'number'
                    ? clampNum(st.startTime * timeScale, 0, 1)
                    : st.startTime,
                durationNorm:
                  typeof st.durationNorm === 'number'
                    ? clampNum(st.durationNorm * timeScale, 0.02, 1)
                    : st.durationNorm,
              })),
            };
          }),
        }),
        { label: `Process Pinned Path (${charItem.name})` }
      );

      setPinClickMode('none');
      setIsPlaying(false);
      setPlayhead(jumpToEnd ? baked.computed.settleEndNorm : baked.computed.startTimeNorm);
    },
    [buildInitialPinPlan, sceneState, updateStoryScene]
  );

  const handlePreviewSeatContact = useCallback(
    (charId: string) => {
      handleProcessPinPath(charId, true);
    },
    [handleProcessPinPath]
  );

  const handleOpenPinPathPlanner = useCallback(
    (charId: string, targetPropId?: string | null) => {
      setLeftTab('animate');
      setAnimateSubTab('pinPath');
      setSelectedIds([charId]);
      setModifyContext({ kind: 'sceneItem', itemId: charId });
      updateStoryScene(
        (prev) => {
          const existing = prev.pinPathPlans?.[charId];
          if (existing && !targetPropId) {
            return {
              ...prev,
              pinPathPlans: {
                ...(prev.pinPathPlans ?? {}),
                [charId]: { ...existing, enabled: true, showInViewport: true },
              },
            };
          }
          const base = existing ?? buildInitialPinPlan(prev, charId, targetPropId);
          if (!base) return prev;
          if (targetPropId) {
            const prop = prev.items.find((i) => i.id === targetPropId);
            const bounds = viewportActionsRef.current?.measureItemBounds(targetPropId);
            const nextPos: [number, number, number] = bounds
              ? [
                  Number(bounds.center[0].toFixed(3)),
                  Number(bounds.max[1].toFixed(3)),
                  Number(bounds.center[2].toFixed(3)),
                ]
              : prop
              ? [
                  Number(prop.position[0].toFixed(3)),
                  Number((prop.position[1] + 0.45).toFixed(3)),
                  Number(prop.position[2].toFixed(3)),
                ]
              : base.redTargetPos;
            return {
              ...prev,
              pinPathPlans: {
                ...(prev.pinPathPlans ?? {}),
                [charId]: {
                  ...base,
                  enabled: true,
                  showInViewport: true,
                  redTargetItemId: targetPropId,
                  redTargetPos: nextPos,
                },
              },
            };
          }
          return {
            ...prev,
            pinPathPlans: {
              ...(prev.pinPathPlans ?? {}),
              [charId]: base,
            },
          };
        },
        { label: 'Open Contact Pin & Path' }
      );
    },
    [buildInitialPinPlan, updateStoryScene]
  );

  // Saved Recurring Sets & Cast Library + New Episode Reset
  const handleSaveStorySet = useCallback(
    (name: string) => {
      const thumb = viewportActionsRef.current?.captureThumbnail() ?? undefined;
      const cloned: StorySavedSetPreset = {
        id: `set_${uid()}`,
        name: name.trim() || 'Saved Set',
        createdAt: new Date().toISOString(),
        thumbnailDataUrl: thumb,
        cameras: JSON.parse(JSON.stringify(sceneState.cameras)),
        lights: JSON.parse(JSON.stringify(sceneState.lights)),
        activeCameraId: sceneState.activeCameraId,
        items: JSON.parse(JSON.stringify(sceneState.items)),
        look: JSON.parse(JSON.stringify(sceneState.look)),
        worldImported: sceneState.worldImported,
        duration: sceneState.duration,
        visemeStrength: sceneState.visemeStrength,
        customVisemeOverrides: sceneState.customVisemeOverrides
          ? JSON.parse(JSON.stringify(sceneState.customVisemeOverrides))
          : undefined,
      };
      store.updateProject('Save Story Set', (p) => ({
        ...p,
        savedStorySets: [cloned, ...(p.savedStorySets ?? [])],
      }));
    },
    [sceneState, store]
  );

  const handleLoadStorySet = useCallback(
    (setId: string, clearAnimation = false) => {
      const preset = (currentProject?.savedStorySets ?? []).find((s) => s.id === setId);
      if (!preset) return;
      setIsPlaying(false);
      setIsRecording(false);
      setPlayhead(0);

      const clonedItems: StorySceneItem[] = JSON.parse(JSON.stringify(preset.items));
      const nextItems = clearAnimation
        ? clonedItems
            .filter((it) => it.kind !== 'audio')
            .map((it) => ({
              ...it,
              animSlot: (it.kind === 'character' ? 'idle' : it.animSlot) as StorySceneItem['animSlot'],
              motionChain: [],
              dialogueText: '',
              speechAudioClipId: undefined,
              dialogueStartNorm: undefined,
              dialogueDurationNorm: undefined,
              puppetPose: undefined,
              handPoses: undefined,
              expressionId: 'neutral',
              visemeId: 'rest',
              animationLayers: undefined,
              activeLayerId: undefined,
              keyframes: [
                {
                  id: `kf_${uid()}`,
                  time: 0,
                  kind: 'transform' as const,
                  position: [...it.position] as [number, number, number],
                  rotationDeg: [...it.rotationDeg] as [number, number, number],
                  scale: [...it.scale] as [number, number, number],
                },
              ],
            }))
        : clonedItems;

      updateStoryScene(
        (prev) => ({
          ...prev,
          cameras: JSON.parse(JSON.stringify(preset.cameras)),
          lights: JSON.parse(JSON.stringify(preset.lights)),
          activeCameraId: preset.activeCameraId,
          items: nextItems,
          look: JSON.parse(JSON.stringify(preset.look)),
          worldImported: preset.worldImported,
          duration: preset.duration,
          visemeStrength: preset.visemeStrength ?? prev.visemeStrength,
          customVisemeOverrides: preset.customVisemeOverrides
            ? JSON.parse(JSON.stringify(preset.customVisemeOverrides))
            : prev.customVisemeOverrides,
          beats: clearAnimation ? [] : prev.beats,
          cameraLookCues: clearAnimation ? [] : prev.cameraLookCues,
        }),
        { label: clearAnimation ? `Load Blank Episode (${preset.name})` : `Load Set (${preset.name})` }
      );
      const firstId = nextItems[0]?.id;
      setSelectedIds(firstId ? [firstId] : []);
      setModifyContext(firstId ? { kind: 'sceneItem', itemId: firstId } : null);
    },
    [currentProject?.savedStorySets, updateStoryScene]
  );

  const handleDeleteStorySet = useCallback(
    (setId: string) => {
      store.updateProject('Delete Story Set', (p) => ({
        ...p,
        savedStorySets: (p.savedStorySets ?? []).filter((s) => s.id !== setId),
      }));
    },
    [store]
  );

  const handleResetAnimationKeepSet = useCallback(() => {
    setIsPlaying(false);
    setIsRecording(false);
    setPlayhead(0);
    updateStoryScene(
      (prev) => ({
        ...prev,
        beats: [],
        cameraLookCues: [],
        items: prev.items
          .filter((it) => it.kind !== 'audio')
          .map((it) => ({
            ...it,
            animSlot: (it.kind === 'character' ? 'idle' : it.animSlot) as StorySceneItem['animSlot'],
            motionChain: [],
            dialogueText: '',
            speechAudioClipId: undefined,
            dialogueStartNorm: undefined,
            dialogueDurationNorm: undefined,
            puppetPose: undefined,
            handPoses: undefined,
            expressionId: 'neutral',
            visemeId: 'rest',
            animationLayers: undefined,
            activeLayerId: undefined,
            keyframes: [
              {
                id: `kf_${uid()}`,
                time: 0,
                kind: 'transform' as const,
                position: [...it.position] as [number, number, number],
                rotationDeg: [...it.rotationDeg] as [number, number, number],
                scale: [...it.scale] as [number, number, number],
              },
            ],
          })),
      }),
      { label: 'New Episode (Keep Set)' }
    );
  }, [updateStoryScene]);

  const handleEnterWorldFromStory = useCallback(
    (opts?: { ensureMovieSet?: boolean }): boolean => {
      const shouldEnsureMovieSet = opts?.ensureMovieSet !== false;
      let targetLevel = currentLevel ?? currentProject?.levels[0] ?? null;
      let regionCode: number | null =
        targetLevel && currentProject?.worldMap
          ? currentProject.worldMap.regions.find((r) => r.levelId === targetLevel?.id)?.code ??
            null
          : null;

      if (shouldEnsureMovieSet) {
        const ensured = store.ensureMovieSetWorldForStory();
        targetLevel = ensured.level;
        regionCode = ensured.regionCode;
      } else {
        const env = targetLevel?.environmentType ?? 'openWorld';
        const hasLand = Boolean(
          targetLevel &&
            (env !== 'openWorld' || hasOpenWorldLandMass(targetLevel, currentProject?.worldMap))
        );
        if (!hasLand) {
          if (!sceneState.worldImported) {
            return false;
          }
          const ensured = store.ensureMovieSetWorldForStory();
          targetLevel = ensured.level;
          regionCode = ensured.regionCode;
        }
      }
      if (!targetLevel) return false;

      const livePose = viewportActionsRef.current?.getCameraPose();
      const activeCam =
        sceneState.activeCameraId !== 'studio'
          ? sceneState.cameras.find((c) => c.id === sceneState.activeCameraId)
          : undefined;
      const rawCamPos: [number, number, number] = livePose?.position ??
        activeCam?.position ?? [4.8, 3.2, 6.2];
      const rawCamTarget: [number, number, number] = livePose?.target ??
        activeCam?.target ?? [0, 1.0, 0];
      const camFov = livePose?.fov ?? activeCam?.fov ?? 45;

      const refTerrainY = sampleStoryWorldGroundY(
        targetLevel,
        rawCamTarget[0],
        rawCamTarget[2]
      );
      const wasWorldImported = sceneState.worldImported;
      const switchedLevel = Boolean(currentLevel && targetLevel.id !== currentLevel.id);
      const prevGroundY = wasWorldImported
        ? sampleStoryWorldGroundY(currentLevel, rawCamTarget[0], rawCamTarget[2])
        : 0;
      const verticalShiftY =
        !wasWorldImported || switchedLevel ? refTerrainY - prevGroundY : 0;
      const camPos: [number, number, number] = [
        rawCamPos[0],
        Math.round((rawCamPos[1] + verticalShiftY) * 1000) / 1000,
        rawCamPos[2],
      ];
      const camTarget: [number, number, number] = [
        rawCamTarget[0],
        Math.round((rawCamTarget[1] + verticalShiftY) * 1000) / 1000,
        rawCamTarget[2],
      ];

      const normalizeItemsToTargetLevel = (items: typeof sceneState.items) => {
        if (!wasWorldImported) {
          return regroundStoryItemsForWorldToggle(items, false, true, targetLevel);
        }
        if (switchedLevel) {
          const flatItems = regroundStoryItemsForWorldToggle(
            items,
            true,
            false,
            currentLevel
          );
          return regroundStoryItemsForWorldToggle(flatItems, false, true, targetLevel);
        }
        return items;
      };

      const normalizeCamerasToTargetLevel = (cams: typeof sceneState.cameras) => {
        if (!wasWorldImported) {
          return shiftStoryCamerasForWorldToggle(cams, false, true, targetLevel);
        }
        if (switchedLevel) {
          const flatCams = shiftStoryCamerasForWorldToggle(
            cams,
            true,
            false,
            currentLevel
          );
          return shiftStoryCamerasForWorldToggle(flatCams, false, true, targetLevel);
        }
        return cams;
      };

      const effectiveItems = normalizeItemsToTargetLevel(sceneState.items);

      if ((shouldEnsureMovieSet && !wasWorldImported) || (wasWorldImported && switchedLevel)) {
        updateStoryScene(
          (prev) => ({
            ...prev,
            worldImported: true,
            items: normalizeItemsToTargetLevel(prev.items),
            cameras: normalizeCamerasToTargetLevel(prev.cameras),
          }),
          true
        );
      }

      const bridgeItems: StoryWorldBridgeItem[] = [];
      for (const item of effectiveItems) {
        if (item.kind === 'audio' || item.kind === 'fx' || !item.visible || item.parentItemId) continue;
        const tr = evaluateLayeredItemTransform(item, playhead, sceneState.duration);
        const keepFeetPlanted =
          item.kind === 'character' ? item.keepFeetPlanted !== false : true;
        const plantedY = resolvePlantedWorldY({
          worldImported: true,
          level: targetLevel,
          baseX: tr.position[0],
          baseY: tr.position[1],
          baseZ: tr.position[2],
          worldX: tr.position[0],
          worldZ: tr.position[2],
          keepFeetPlanted,
        });
        const gndY = sampleStoryWorldGroundY(
          targetLevel,
          tr.position[0],
          tr.position[2],
          plantedY
        );
        const elevationAboveTerrain = Math.max(0, plantedY - gndY);
        const evalMotion =
          item.kind === 'character'
            ? evaluateLayeredCharacterMotionAndFace(
                item,
                playhead,
                sceneState.duration
              )
            : null;
        bridgeItems.push({
          id: item.id,
          name: item.name,
          subtitle: item.subtitle,
          kind: item.kind,
          position: [tr.position[0], plantedY, tr.position[2]],
          rotationDeg: [...tr.rotationDeg] as [number, number, number],
          scale: [...tr.scale] as [number, number, number],
          keepFeetPlanted,
          elevationAboveTerrain,
          animSlot:
            item.kind === 'character'
              ? evalMotion?.slot ?? item.animSlot
              : undefined,
          puppetPose:
            item.kind === 'character'
              ? evalMotion?.puppetPose ?? item.puppetPose
              : undefined,
          actorTarget: item.actorTarget,
          customAssetId: item.customAssetId,
          entityKind: item.entityKind,
          styleTint: item.styleTint,
        });
      }

      store.openWorldFromStory({
        levelId: targetLevel.id,
        regionCode,
        camera: {
          position: camPos,
          target: camTarget,
          fov: camFov,
          refTerrainY,
        },
        items: bridgeItems,
      });
      return true;
    },
    [currentLevel, currentProject, playhead, sceneState, store, updateStoryScene]
  );

  const handleEditCharacterFromStory = useCallback(() => {
    const targetChar = activeCharacter;
    if (!targetChar) return;
    const actor = targetChar.actorTarget;
    if (actor?.kind === 'monsterBlueprint') {
      const ent = actor.entityId
        ? currentLevel?.entities.find((e) => e.id === actor.entityId)
        : undefined;
      store.openMonsterMaker({
        entityId: actor.entityId ?? null,
        blueprint: ent?.monsterConfig ?? null,
      });
      return;
    }
    const linkedAssetId = resolveStoryItemLinkedAssetId(
      targetChar,
      currentProject,
      currentLevel
    );
    const isBuiltInHero =
      actor?.kind === 'builtInHero' || actor?.kind === 'standardHumanoid';
    const entityId =
      actor && 'entityId' in actor ? (actor.entityId ?? null) : null;
    store.openCharacterMaker(linkedAssetId ?? undefined, {
      storyItemId: targetChar.id,
      itemName: targetChar.name,
      initialAssetId: linkedAssetId,
      isBuiltInHero,
      entityId,
      defaultPresetId: 'stylizedHumanoid',
    });
  }, [activeCharacter, currentLevel, currentProject, store]);

  useEffect(() => {
    store.registerStoryWorldBridgeHandler(() =>
      handleEnterWorldFromStory({ ensureMovieSet: false })
    );
    return () => {
      store.registerStoryWorldBridgeHandler(null);
    };
  }, [store, handleEnterWorldFromStory]);

  return (
    <StoryToolHelpProvider>
    <div
      className={
        isPreviewMode
          ? 'fixed inset-0 z-50 flex flex-col bg-[#0A160E] overflow-hidden'
          : 'h-full min-h-0 flex flex-col bg-[#B7D0B2] dark:bg-[#0A160E] overflow-hidden'
      }
    >
      {/* Top Symbol Tool Strip + Telemetry HUD + Play Show Button */}
      {!isPreviewMode && (
        <StoryToolbar
          transformTool={transformTool}
          onSelectTransformTool={setTransformTool}
          activeViewAngle={activeViewAngle}
          onSnapViewAngle={(angle) => {
            setActiveViewAngle(angle);
            viewportActionsRef.current?.snapViewAngle(angle);
          }}
          viewLocked={viewLocked}
          onToggleViewLocked={() => setViewLocked((v) => !v)}
          onFocusSelected={() => viewportActionsRef.current?.focusSelected()}
          hasSelection={selectedIds.length > 0}
          onAddCamera={handleAddCamera}
          cameras={sceneState.cameras}
          activeCameraId={sceneState.activeCameraId}
          onSelectCamera={handleSelectActiveCamera}
          worldImported={sceneState.worldImported}
          onToggleWorldImport={() =>
            updateStoryScene(
              (prev) => {
                const nextWorldImported = !prev.worldImported;
                return {
                  ...prev,
                  worldImported: nextWorldImported,
                  items: regroundStoryItemsForWorldToggle(
                    prev.items,
                    prev.worldImported,
                    nextWorldImported,
                    currentLevel
                  ),
                  cameras: shiftStoryCamerasForWorldToggle(
                    prev.cameras,
                    prev.worldImported,
                    nextWorldImported,
                    currentLevel
                  ),
                };
              },
              true
            )
          }
          onEditWorldFromStory={() => {
            handleEnterWorldFromStory({ ensureMovieSet: true });
          }}
          onEditCharacterFromStory={handleEditCharacterFromStory}
          selectedCharacterLabel={activeCharacter?.name ?? null}
          canEditSelectedCharacter={Boolean(activeCharacter)}
          showGrid={sceneState.showGrid}
          onToggleGrid={() =>
            updateStoryScene((prev) => ({ ...prev, showGrid: !prev.showGrid }))
          }
          showCameraIcons={sceneState.showCameraIcons === true}
          onToggleCameraIcons={handleToggleCameraIcons}
          showLightIcons={sceneState.showLightIcons !== false}
          onToggleLightIcons={handleToggleLightIcons}
          panMode={panMode}
          onTogglePanMode={() => setPanMode((p) => !p)}
          onZoomIn={() => viewportActionsRef.current?.zoomBy(0.8)}
          onZoomOut={() => viewportActionsRef.current?.zoomBy(1.25)}
          canUndo={store.canUndo}
          canRedo={store.canRedo}
          undoLabel={store.undoLabel}
          redoLabel={store.redoLabel}
          onUndo={handleStoryUndo}
          onRedo={handleStoryRedo}
          onOpenAiDirector={() => requestOpenContextualAiModal('story')}
          isRenderPanelOpen={modifyContext?.kind === 'renderSettings'}
          cinemaActive={hasActiveCinemaPostEffects(resolveStoryCinemaSettings(sceneState.look))}
          onToggleRenderPanel={() =>
            setModifyContext((prev) =>
              prev?.kind === 'renderSettings' ? null : { kind: 'renderSettings' }
            )
          }
          isPreviewMode={isPreviewMode}
          onTogglePreviewMode={handleTogglePreviewMode}
        />
      )}

      {/* Core Left Dock · Center 3D Viewport · Right MODIFY Dock + Bottom Timeline */}
      <div
        className={
          isPreviewMode
            ? 'flex-1 min-h-0 flex flex-col relative overflow-hidden'
            : 'flex-1 min-h-0 p-2 sm:p-2.5 flex flex-col gap-2 overflow-hidden'
        }
      >
        <div
          className={
            isPreviewMode
              ? 'flex-1 min-h-0 flex overflow-hidden'
              : 'relative flex-1 min-h-0 flex flex-col lg:flex-row gap-2 sm:gap-2.5 overflow-hidden'
          }
        >
          {!isPreviewMode && (
            <StoryLeftPanel
              store={store}
              activeTab={leftTab}
              onChangeTab={setLeftTab}
              sceneState={sceneState}
              selectedIds={selectedIds}
              modifyContext={modifyContext}
              activeCharacter={activeCharacter}
              transformTool={transformTool}
              onSelectTransformTool={setTransformTool}
              onSelectAndFocus={handleSelectAndFocus}
              onToggleVisibility={handleToggleVisibility}
              onToggleShowCameraIcons={handleToggleCameraIcons}
              onToggleShowLightIcons={handleToggleLightIcons}
              onToggleLock={handleToggleLock}
              onDeleteSceneEntity={handleDeleteSceneEntity}
              onAttachPropToParent={handleAttachPropToParent}
              onAddLight={handleAddLight}
              onAddLightShaft={handleAddStandaloneLightShaft}
              onAddCamera={handleAddCamera}
              onSwitchToCamera={handleSelectActiveCamera}
              switchLiveOnAdd={switchLiveOnAdd}
              onToggleSwitchLiveOnAdd={handleToggleSwitchLiveOnAdd}
              onSelectAsset={(asset) => setModifyContext({ kind: 'asset', asset })}
              onAddAssetToScene={(asset, pos) => handleAddAssetToScene(asset, pos)}
              onStartDragAsset={(asset) => {
                draggingAssetRef.current = asset;
              }}
              onSelectMotionPreset={(preset) =>
                setModifyContext({ kind: 'motionPreset', preset })
              }
              onReorderMotionChain={handleReorderMotionChain}
              onRemoveMotionChainStep={handleRemoveMotionChainStep}
              onToggleMotionChainLoop={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  motionChainLoop: !activeCharacter.motionChainLoop,
                });
              }}
              isPlayingChain={isPlayingChain}
              onTogglePlayMotionChain={() => setIsPlayingChain((p) => !p)}
              onSelectExpression={(expressionId) => {
                if (activeCharacter) {
                  if (expressionId === 'neutral') {
                    handleResetFaceToNeutral(activeCharacter.id);
                  } else {
                    handleApplyCharacterExpression(activeCharacter.id, expressionId);
                  }
                } else {
                  setSelectedFaceRegion(null);
                  setIsExpressionPresetMode(true);
                }
              }}
              isExpressionPresetMode={isExpressionPresetMode}
              onTurnExpressionOff={() => {
                if (activeCharacter) {
                  handleResetFaceToNeutral(activeCharacter.id);
                } else {
                  setIsExpressionPresetMode(false);
                }
              }}
              selectedFaceRegion={selectedFaceRegion}
              onSelectFaceRegion={(region) => {
                setSelectedFaceRegion(region);
                setIsExpressionPresetMode(false);
                if (region !== 'tongue' && activeCharacter && modifyContext?.kind === 'viseme') {
                  setModifyContext({ kind: 'sceneItem', itemId: activeCharacter.id });
                }
              }}
              onOpenVoiceStudio={handleOpenVoiceStudio}
              onOpenRigFaceStudio={(section, charId) => {
                const targetItem = sceneState.items.find((i) => i.id === (charId ?? activeCharacter?.id));
                if (targetItem?.customAssetId) {
                  store.openMotionStudio(targetItem.customAssetId, section);
                } else if (targetItem?.actorTarget) {
                  store.openMotionStudioForTarget(targetItem.actorTarget, undefined, section);
                } else {
                  store.openMotionStudio(undefined, section);
                }
              }}
              onSelectViseme={(visemeId) => {
                if (activeCharacter) {
                  updateStoryScene((prev) => ({
                    ...prev,
                    items: prev.items.map((it) => {
                      if (it.id !== activeCharacter.id) return it;
                      const activeLayer = getActiveTargetLayer(it);
                      return commitLayerPatchToItem(it, activeLayer.id, (layer) => {
                        const nextLayer = { ...layer, visemeId };
                        if (prev.autoKey || isRecording) {
                          nextLayer.keyframes = upsertKeyframeIntoList(
                            layer.keyframes,
                            {
                              position: layer.isBase ? it.position : [0, 0, 0],
                              rotationDeg: layer.isBase ? it.rotationDeg : [0, 0, 0],
                              scale: layer.isBase ? it.scale : [1, 1, 1],
                              puppetPose: layer.puppetPose,
                              handPoses: layer.handPoses,
                              expressionId: layer.expressionId,
                              visemeId,
                            },
                            'face',
                            playheadRef.current,
                            0.02
                          );
                        }
                        return nextLayer;
                      });
                    }),
                  }));
                }
                setModifyContext({
                  kind: 'viseme',
                  visemeId,
                  expressionId: activeCharacter?.expressionId,
                });
              }}
              onChangeDialogueText={(dialogueText) => {
                if (activeCharacter) {
                  handleUpdateSceneItem(activeCharacter.id, { dialogueText });
                }
              }}
              onChangeSpeechAudioClip={(speechAudioClipId) => {
                if (activeCharacter) {
                  handleUpdateSceneItem(activeCharacter.id, {
                    speechAudioClipId: speechAudioClipId || undefined,
                  });
                }
              }}
              onPreviewSpeech={() => {
                void handlePreviewSpeech();
              }}
              isSpeakingPreview={isSpeakingPreview}
              onSelectPuppetPart={(part) => handleSelectPuppetPart(part)}
              onTogglePuppetMode={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  puppetMode: activeCharacter.puppetMode === 'IK' ? 'FK' : 'IK',
                });
              }}
              onTogglePuppetSymmetry={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  puppetSymmetry: !activeCharacter.puppetSymmetry,
                });
              }}
              onToggleKeepFeetPlanted={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  keepFeetPlanted: !(activeCharacter.keepFeetPlanted ?? true),
                });
              }}
              onToggleAutoBalance={() => {
                if (!activeCharacter) return;
                handleUpdateSceneItem(activeCharacter.id, {
                  autoBalance: !(activeCharacter.autoBalance ?? true),
                });
              }}
              onResetPuppetPose={() => {
                if (!activeCharacter) return;
                updateStoryScene((prev) => ({
                  ...prev,
                  items: prev.items.map((item) => {
                    if (item.id !== activeCharacter.id) return item;
                    const activeLayer = getActiveTargetLayer(item);
                    return commitLayerPatchToItem(item, activeLayer.id, (layer) => ({
                      ...layer,
                      puppetPose: undefined,
                      keyframes: layer.keyframes.map((k) =>
                        k.puppetPose ? { ...k, puppetPose: undefined } : k
                      ),
                    }));
                  }),
                }));
              }}
              onUpdatePuppetJoint={handleUpdatePuppetJoint}
              onResetPuppetJoint={handleResetPuppetJoint}
              onUpdateHandPose={handleUpdateHandPose}
              onApplyLookPreset={handleApplyLookPreset}
              onUpdateLook={handleUpdateLook}
              onUpdateLight={handleUpdateLight}
              onApplySunPreset={handleApplySunPreset}
              onApplyCameraFraming={handleApplyCameraFraming}
              onChangeActiveFov={handleChangeActiveFov}
              activeViewportFov={activeViewportFov}
              onAddBeatAtPlayhead={handleAddBeatAtPlayhead}
              onJumpToBeat={handleJumpToBeat}
              onSelectBeat={(beatId) => setModifyContext({ kind: 'beat', beatId })}
              onSelectAnimLayer={handleSelectAnimLayer}
              onAddAnimLayer={handleAddAnimLayer}
              onDuplicateAnimLayer={handleDuplicateAnimLayer}
              onMergeAnimLayerDown={handleMergeAnimLayerDown}
              onFlattenAllAnimLayers={handleFlattenAllAnimLayers}
              onDeleteAnimLayer={handleDeleteAnimLayer}
              onUpdateAnimLayer={handleUpdateAnimLayer}
              onReorderAnimLayers={handleReorderAnimLayers}
              savedSets={currentProject?.savedStorySets ?? []}
              onSaveStorySet={handleSaveStorySet}
              onLoadStorySet={handleLoadStorySet}
              onDeleteStorySet={handleDeleteStorySet}
              onResetAnimationKeepSet={handleResetAnimationKeepSet}
              animateSubTab={animateSubTab}
              onChangeAnimateSubTab={(sub) => {
                setAnimateSubTab(sub);
                if (sub === 'face') {
                  setActiveViewAngle('H');
                  viewportActionsRef.current?.snapViewAngle('H');
                }
              }}
              pinClickMode={pinClickMode}
              selectedPinTarget={selectedPinTarget}
              onSelectPinTarget={setSelectedPinTarget}
              onInitOrUpdatePinPlan={handleInitOrUpdatePinPlan}
              onDeletePinPlan={handleDeletePinPlan}
              onSetPinClickMode={setPinClickMode}
              onSnapRedToPropTop={handleSnapRedToPropTop}
              onMatchRedFrontToCamera={handleMatchRedFrontToCamera}
              onProcessPinPath={(charId) => handleProcessPinPath(charId, false)}
              onPreviewSeatContact={handlePreviewSeatContact}
              measureCharacterPinMetrics={(charId) =>
                viewportActionsRef.current?.measureCharacterPinMetrics(charId) ?? {
                  standingHipsY: 0.84,
                  standingButtLocal: [0, 0.77, -0.09],
                  sittingButtLocal: [0, 0.115, -0.025],
                  legLengthMeters: 0.78,
                  scaleY: 1,
                }
              }
              measureItemBounds={(itemId) =>
                viewportActionsRef.current?.measureItemBounds(itemId) ?? null
              }
              getSurfaceHeightBelow={(x, z, startY, excludeId) =>
                viewportActionsRef.current?.getSurfaceHeightBelow(x, z, startY, excludeId) ?? 0
              }
              storyboardDraft={storyboardDraft}
              selectedStoryboardShotId={selectedStoryboardShotId}
              onUpdateStoryboardDraft={(nextDraft) =>
                updateStoryScene(
                  (prev) => {
                    const prevFirstId = prev.storyboardDraft?.shots?.[0]?.id ?? null;
                    const nextFirst = nextDraft.shots[0] ?? null;
                    let updated: StorySceneState = { ...prev, storyboardDraft: nextDraft };
                    if (autoStageOnGenerate && nextFirst && nextFirst.id !== prevFirstId) {
                      updated = stageCharacterForFirstStoryboardShot(nextFirst, updated, {
                        measureItemBounds: (id) =>
                          viewportActionsRef.current?.measureItemBounds(id) ?? null,
                        sampleGroundY: (x, z, excludePropId) =>
                          viewportActionsRef.current?.getSurfaceHeightBelow(
                            x,
                            z,
                            20,
                            excludePropId
                          ) ?? 0,
                      });
                    }
                    return updated;
                  },
                  { label: 'Edit Storyboard', coalesceKey: 'story:storyboard', coalesceWindowMs: 500 }
                )
              }
              onSelectStoryboardShot={handleSelectStoryboardShot}
              onAndActionStoryboard={handleAndActionStoryboard}
              autoStageOnGenerate={autoStageOnGenerate}
              onToggleAutoStageOnGenerate={handleToggleAutoStageOnGenerate}
              onFocusCamLookTimeline={handleFocusCamLookTimeline}
              onOpenMotionChart={() => setShowMotionChartModal(true)}
              onOpenFullVisualBrowser={() => setShowFullMotionBrowser(true)}
              springBoneDrawMode={springBoneDrawMode}
              springBoneDrawSegments={springBoneDrawSegments}
              onChangeSpringBoneDrawSegments={setSpringBoneDrawSegments}
              onToggleSpringBoneDrawMode={() => setSpringBoneDrawMode((m) => !m)}
              onSelectSpringBoneChain={handleSelectSpringBoneChain}
              onToggleSpringBoneVisibility={handleToggleSpringBoneVisibility}
              onDeleteSpringBoneChain={handleDeleteSpringBoneChain}
              onCloseSpringBonesSection={handleExitSpringBoneEdit}
              isPickingMixSlotB={isPickingMixSlotB}
              onPickAnimForMixSlotB={handlePickAnimForMixSlotB}
              onOpenSkyAtmosphere={() => setModifyContext({ kind: 'skyAtmosphere' })}
            />
          )}

          <StoryViewport3D
            project={currentProject}
            currentLevel={currentLevel}
            customAssets={customAssets}
            sceneState={sceneState}
            syncNonce={store.storySyncNonce}
            selectedIds={selectedIds}
            transformTool={transformTool}
            panMode={panMode}
            viewLocked={viewLocked}
            isPlaying={isPlaying || isPlayingChain}
            isPreviewMode={isPreviewMode}
            isAnimateMode={leftTab === 'animate'}
            playhead={playhead}
            speakingTargetId={speakingTargetId}
            speakingMouth={speakingMouth}
            speakingMeta={speakingMeta}
            draggingAssetRef={draggingAssetRef}
            viewportActionsRef={viewportActionsRef}
            initialCameraPose={store.pendingStoryCameraPose}
            onConsumeInitialCameraPose={store.consumePendingStoryCameraPose}
            onCameraPoseChange={store.setLastStoryCameraPose}
            onSelectIds={handleViewportSelectIds}
            onUpdateSceneItem={handleUpdateSceneItem}
            onUpdateLight={handleUpdateLight}
            onUpdateLightShaft={handleUpdateLightShaft}
            onUpdateCamera={handleUpdateCamera}
            onCameraPoseDirtyChange={setCameraPoseDirty}
            onUserOrbitStart={() => setActiveViewAngle(null)}
            onStatsChange={setViewportStats}
            viewportStats={viewportStats}
            selectedCharacterName={selectedCharacterName}
            selectedPuppetPart={selectedPuppetPart}
            onSelectPuppetPart={handleSelectPuppetPart}
            onUpdatePuppetJoint={handleUpdatePuppetJoint}
            onBatchUpdatePuppetJoints={handleBatchUpdatePuppetJoints}
            onDropAssetAt={(asset, pos) => handleAddAssetToScene(asset, pos)}
            onCollisionTriggered={handleCollisionTriggered}
            activePinCharId={activeCharacter?.id ?? null}
            pinClickMode={pinClickMode}
            selectedPinTarget={selectedPinTarget}
            onSelectPinTarget={setSelectedPinTarget}
            onUpdatePinPathPlan={handleInitOrUpdatePinPlan}
            onFinishPinClickMode={() => setPinClickMode('none')}
            headPuppet={headPuppet}
            headPuppetCharId={activeCharacter?.id ?? null}
            previewStoryboardShot={
              viewportPreviewSource === 'shot' ? activeStoryboardShot : null
            }
            isPreviewingStoryboardShot={
              viewportPreviewSource === 'shot' && isPreviewingStoryboardShot
            }
            previewShotProgress={previewShotProgress}
            previewCompiledScene={compiledShotPreview?.previewScene ?? null}
            previewShotStartNorm={compiledShotPreview?.shotStartNorm ?? 0}
            previewShotEndNorm={compiledShotPreview?.shotEndNorm ?? 1}
            springBoneDrawMode={springBoneDrawMode}
            springBoneDrawSegments={springBoneDrawSegments}
            selectedSpringChainId={
              modifyContext?.kind === 'springBoneChain' ? modifyContext.chainId : null
            }
            selectedSpringJointIndex={selectedSpringJointIndex}
            springResetNonce={springResetNonce}
            onCreateSpringBoneChain={handleCreateSpringBoneChain}
            onSelectSpringBoneChain={handleSelectSpringBoneChain}
            onSelectSpringBoneJoint={setSelectedSpringJointIndex}
            onUpdateSpringBoneJoint={handleUpdateSpringBoneJoint}
            onCancelSpringBoneDrawMode={() => setSpringBoneDrawMode(false)}
            shaftDrawState={shaftDrawState}
            shaftHandleMode={shaftHandleMode}
            onChangeShaftHandleMode={setShaftHandleMode}
            onChangeTransformTool={setTransformTool}
            onToggleSoloLight={(lightId) => {
              const turningOn = sceneState.look.soloLightId !== lightId;
              const target = sceneState.lights.find((l) => l.id === lightId);
              if (turningOn && target && !target.visible) {
                handleUpdateLight(lightId, { visible: true });
              }
              handleUpdateLook({ soloLightId: turningOn ? lightId : null });
            }}
            onToggleLightIcons={handleToggleLightIcons}
            storyAnimPreview={storyAnimPreview}
            storyMixPreview={storyMixPreview}
            onPickShaftDrawPoint={handlePickShaftDrawPoint}
            onCancelShaftDraw={() => setShaftDrawState(null)}
            onHeadPuppetViewportClick={(action) => {
              if (action === 'start') {
                setHeadPuppet((prev) => ({ ...prev, mode: 'record' }));
                setIsPlaying(true);
              } else {
                setHeadPuppet((prev) => ({ ...prev, mode: 'off' }));
                setIsPlaying(false);
              }
            }}
            onCommitHeadPuppetFrames={(charId, frames) => {
              if (frames.length === 0) return;
              const HEAD_LAYER_ID = 'layer_head_puppet';
              updateStoryScene(
                (prev) => ({
                  ...prev,
                  items: prev.items.map((it) => {
                    if (it.id !== charId) return it;
                    const layers = getNormalizedItemLayers(it);
                    const hasHeadLayer = layers.some((l) => l.id === HEAD_LAYER_ID);
                    const nextKfs = frames.map((f) => ({
                      id: `kf_${uid()}`,
                      time: clampNum(f.time, 0, 1),
                      kind: 'face' as const,
                      position: [0, 0, 0] as [number, number, number],
                      rotationDeg: [0, 0, 0] as [number, number, number],
                      scale: [1, 1, 1] as [number, number, number],
                      faceHeadPose: f.faceHeadPose,
                    }));
                    const updatedLayers = hasHeadLayer
                      ? layers
                      : [
                          ...layers,
                          {
                            id: HEAD_LAYER_ID,
                            name: 'Head Puppet',
                            isBase: false,
                            visible: true,
                            solo: false,
                            weight: 1,
                            blendMode: 'override' as const,
                            mask: 'headFace' as const,
                            fadeIn: 0.1,
                            fadeOut: 0.1,
                            keyframes: [],
                          },
                        ];
                    const baseSerialized = {
                      ...updatedLayers[0],
                      keyframes: [],
                      puppetPose: undefined,
                      handPoses: undefined,
                      expressionId: undefined,
                      visemeId: undefined,
                      faceParams: undefined,
                      faceHeadPose: undefined,
                    };
                    const upperSerialized = updatedLayers.slice(1).map((l) =>
                      l.id === HEAD_LAYER_ID
                        ? { ...l, visible: true, mask: 'headFace' as const, keyframes: nextKfs }
                        : l
                    );
                    return {
                      ...it,
                      animationLayers: [baseSerialized, ...upperSerialized],
                    };
                  }),
                }),
                { label: 'Record Head Puppet Layer' }
              );
            }}
            liveFaceCamOpen={liveFaceCamOpen}
            liveFaceCharId={activeCharacter?.id ?? null}
            liveFaceCharName={activeCharacter?.name ?? 'Character'}
            liveFacePlayheadRef={playheadRef}
            liveFaceCaptureRef={liveFaceCaptureRef}
            liveFaceTuning={liveFaceTuning}
            liveFaceCalibration={liveFaceCalibration}
            liveFaceRecenterNonce={liveFaceRecenterNonce}
            onZeroLiveFaceNeutral={(baselines) => {
              setLiveFaceCalibration((prev) => ({
                baselines: { ...(prev?.baselines ?? {}), ...baselines },
                peaks: { ...(prev?.peaks ?? {}) },
                completedSteps: Array.from(new Set([...(prev?.completedSteps ?? []), 'neutral'])),
                updatedAt: new Date().toISOString(),
              }));
            }}
            onToggleLiveFaceLowLight={() =>
              setLiveFaceTuning((prev) => ({
                ...prev,
                lowLightBoost: !prev.lowLightBoost,
              }))
            }
            onSetLiveFaceIsPlaying={setIsPlaying}
            onCloseLiveFaceCam={() => setLiveFaceCamOpen(false)}
            onCommitLiveFaceFrames={(
              charId: string,
              frames: RecordedLiveFaceFrame[],
              voiceRecording?: RecordedLiveFaceVoice
            ) => {
              if (frames.length === 0 && !voiceRecording) return;
              const LIVE_FACE_LAYER_ID = 'layer_live_face_cam';
              const LIVE_FACE_VOICE_ITEM_ID = `live_face_voice_${charId}`;
              updateStoryScene(
                (prev) => {
                  const updatedItems =
                    frames.length > 0
                      ? prev.items.map((it) => {
                          if (it.id !== charId) return it;
                          const layers = getNormalizedItemLayers(it);
                          const hasLayer = layers.some((l) => l.id === LIVE_FACE_LAYER_ID);
                          const nextKfs = frames.map((f) => ({
                            id: `kf_${uid()}`,
                            time: clampNum(f.time, 0, 1),
                            kind: 'face' as const,
                            position: [0, 0, 0] as [number, number, number],
                            rotationDeg: [0, 0, 0] as [number, number, number],
                            scale: [1, 1, 1] as [number, number, number],
                            faceParams: f.faceParams,
                            mouthShape: f.mouthShape,
                            faceHeadPose: f.faceHeadPose,
                          }));
                          const updatedLayers = hasLayer
                            ? layers
                            : [
                                ...layers,
                                {
                                  id: LIVE_FACE_LAYER_ID,
                                  name: 'Live Face Cam',
                                  isBase: false,
                                  visible: true,
                                  solo: false,
                                  weight: 1,
                                  blendMode: 'override' as const,
                                  mask: 'headFace' as const,
                                  fadeIn: 0.08,
                                  fadeOut: 0.08,
                                  keyframes: [],
                                },
                              ];
                          const baseSerialized = {
                            ...updatedLayers[0],
                            keyframes: [],
                            puppetPose: undefined,
                            handPoses: undefined,
                            expressionId: undefined,
                            visemeId: undefined,
                            faceParams: undefined,
                            faceHeadPose: undefined,
                          };
                          const upperSerialized = updatedLayers.slice(1).map((l) =>
                            l.id === LIVE_FACE_LAYER_ID
                              ? { ...l, visible: true, mask: 'headFace' as const, keyframes: nextKfs }
                              : l
                          );
                          return {
                            ...it,
                            animationLayers: [baseSerialized, ...upperSerialized],
                          };
                        })
                      : prev.items;

                  if (!voiceRecording) {
                    return { ...prev, items: updatedItems };
                  }

                  const voiceItem: StorySceneItem = {
                    id: LIVE_FACE_VOICE_ITEM_ID,
                    kind: 'audio',
                    name: voiceRecording.name,
                    subtitle: 'Live Face Cam Voice',
                    audioClipId: voiceRecording.audioClipId,
                    position: [0, 0, 0],
                    rotationDeg: [0, 0, 0],
                    scale: [1, 1, 1],
                    visible: true,
                    locked: false,
                    animSlot: 'idle',
                    animSpeed: 1,
                    clipStart: clampNum(voiceRecording.startTimeNorm, 0, 0.96),
                    clipDuration: clampNum(
                      voiceRecording.durationSec / Math.max(1, prev.duration),
                      0.04,
                      1
                    ),
                    clipTrimStart: 0,
                    loop: false,
                    volume: 1,
                    keyframes: [],
                  };

                  const hasExistingVoice = updatedItems.some(
                    (it) => it.id === LIVE_FACE_VOICE_ITEM_ID
                  );
                  return {
                    ...prev,
                    items: hasExistingVoice
                      ? updatedItems.map((it) =>
                          it.id === LIVE_FACE_VOICE_ITEM_ID ? voiceItem : it
                        )
                      : [...updatedItems, voiceItem],
                  };
                },
                {
                  label: voiceRecording
                    ? 'Record Live Face Cam + Voice'
                    : 'Record Live Face Cam Layer',
                }
              );

              // Cue playhead back to the start of the recorded take so pressing Play previews it immediately
              const cueTime = voiceRecording
                ? clampNum(voiceRecording.startTimeNorm, 0, 0.98)
                : frames.length > 0
                ? clampNum(frames[0].time, 0, 0.98)
                : playheadRef.current;
              playheadRef.current = cueTime;
              triggeredAudioThisLoopRef.current.clear();
              setPlayhead(cueTime);
              const targetCharName =
                sceneState.items.find((it) => it.id === charId)?.name ??
                activeCharacter?.name ??
                'Character';
              setLastLiveFaceTake({
                charId,
                charName: targetCharName,
                startTimeNorm: cueTime,
                frameCount: frames.length,
                hasVoice: Boolean(voiceRecording),
              });
            }}
            liveFaceReviewTake={lastLiveFaceTake}
            onPlayLiveFaceReviewTake={() => {
              if (!lastLiveFaceTake) return;
              if (isPlaying) {
                setIsPlaying(false);
                playheadRef.current = lastLiveFaceTake.startTimeNorm;
                triggeredAudioThisLoopRef.current.clear();
                setPlayhead(lastLiveFaceTake.startTimeNorm);
                return;
              }
              playheadRef.current = lastLiveFaceTake.startTimeNorm;
              triggeredAudioThisLoopRef.current.clear();
              setPlayhead(lastLiveFaceTake.startTimeNorm);
              setIsPlaying(true);
            }}
            onRetakeLiveFaceTake={() => {
              if (!lastLiveFaceTake) return;
              setIsPlaying(false);
              playheadRef.current = lastLiveFaceTake.startTimeNorm;
              triggeredAudioThisLoopRef.current.clear();
              setPlayhead(lastLiveFaceTake.startTimeNorm);
              setSelectedIds([lastLiveFaceTake.charId]);
              setModifyContext({ kind: 'sceneItem', itemId: lastLiveFaceTake.charId });
              setLastLiveFaceTake(null);
              setLiveFaceCamOpen(true);
            }}
            onDismissLiveFaceReviewTake={() => setLastLiveFaceTake(null)}
          />

          {!isPreviewMode && (
            <StoryRightPanel
              store={store}
              sceneState={sceneState}
              selectedIds={selectedIds}
              modifyContext={modifyContext}
              activeCharacter={activeCharacter}
              playhead={playhead}
              isFaceTabActive={leftTab === 'animate' && animateSubTab === 'face'}
              isExpressionPresetMode={isExpressionPresetMode}
              selectedFaceRegion={selectedFaceRegion}
              headPuppet={headPuppet}
              onChangeHeadPuppet={(patch) =>
                setHeadPuppet((prev) => ({ ...prev, ...patch }))
              }
              onToggleRecordHeadPuppet={() => {
                setHeadPuppet((prev) => {
                  if (prev.mode === 'armed' || prev.mode === 'record') {
                    setIsPlaying(false);
                    return { ...prev, mode: 'off' };
                  }
                  return { ...prev, mode: 'armed' };
                });
              }}
              onClearHeadPuppetLayer={(charId) => {
                updateStoryScene(
                  (prev) => ({
                    ...prev,
                    items: prev.items.map((it) => {
                      if (it.id !== charId) return it;
                      const nextLayers = (it.animationLayers ?? []).filter(
                        (l) => l.id !== 'layer_head_puppet'
                      );
                      return {
                        ...it,
                        activeLayerId:
                          it.activeLayerId === 'layer_head_puppet'
                            ? undefined
                            : it.activeLayerId,
                        animationLayers: nextLayers,
                      };
                    }),
                  }),
                  { label: 'Delete Head Puppet Recording' }
                );
              }}
              liveFaceCamOpen={liveFaceCamOpen}
              liveFaceCaptureRef={liveFaceCaptureRef}
              liveFaceTuning={liveFaceTuning}
              liveFaceCalibration={liveFaceCalibration}
              onChangeLiveFaceTuning={setLiveFaceTuning}
              onChangeLiveFaceCalibration={setLiveFaceCalibration}
              onOpenLiveFaceCam={() => setLiveFaceCamOpen(true)}
              onRecenterLiveFaceHead={() => setLiveFaceRecenterNonce((n) => n + 1)}
              onToggleLiveFaceCam={() => setLiveFaceCamOpen((open) => !open)}
              onClearLiveFaceCamLayer={(charId) => {
                updateStoryScene(
                  (prev) => ({
                    ...prev,
                    items: prev.items.map((it) => {
                      if (it.id !== charId) return it;
                      const nextLayers = (it.animationLayers ?? []).filter(
                        (l) => l.id !== 'layer_live_face_cam'
                      );
                      return {
                        ...it,
                        activeLayerId:
                          it.activeLayerId === 'layer_live_face_cam'
                            ? undefined
                            : it.activeLayerId,
                        animationLayers: nextLayers,
                      };
                    }),
                  }),
                  { label: 'Delete Live Face Cam Recording' }
                );
              }}
              onSelectFaceRegion={setSelectedFaceRegion}
              onExitExpressionPresetMode={() => setIsExpressionPresetMode(false)}
              onSaveExpressionOverride={(expressionId, faceParams) => {
                updateStoryScene(
                  (prev) => ({
                    ...prev,
                    customExpressionOverrides: {
                      ...(prev.customExpressionOverrides ?? {}),
                      [expressionId]: faceParams,
                    },
                  }),
                  { label: 'Save Expression Default' }
                );
              }}
              onAddAssetToScene={(asset) => handleAddAssetToScene(asset)}
              onApplyBackdrop={handleApplyBackdrop}
              onUpdateSceneItem={handleUpdateSceneItem}
              onSelectCharacterExpression={handleApplyCharacterExpression}
              onResetFaceToNeutral={handleResetFaceToNeutral}
              onKeyFaceExpression={(itemId, expressionId, faceParams) => {
                const t = clampNum(Math.round(playheadRef.current * 1000) / 1000, 0, 1);
                updateStoryScene(
                  (prev) => ({
                    ...prev,
                    items: prev.items.map((it) => {
                      if (it.id !== itemId) return it;
                      const activeLayer = getActiveTargetLayer(it);
                      return commitLayerPatchToItem(it, activeLayer.id, (layer) => ({
                        ...layer,
                        expressionId,
                        faceParams,
                        keyframes: upsertKeyframeIntoList(
                          layer.keyframes,
                          {
                            position: layer.isBase ? it.position : [0, 0, 0],
                            rotationDeg: layer.isBase ? it.rotationDeg : [0, 0, 0],
                            scale: layer.isBase ? it.scale : [1, 1, 1],
                            puppetPose: layer.puppetPose,
                            handPoses: layer.handPoses,
                            expressionId,
                            visemeId: layer.visemeId,
                            faceParams,
                            faceHeadPose: it.faceHeadPose,
                          },
                          'face',
                          t,
                          0.025
                        ),
                      }));
                    }),
                  }),
                  { label: 'Key Face Expression' }
                );
              }}
              onUpdateLight={handleUpdateLight}
              onUpdateCamera={handleUpdateCamera}
              onSwitchToCamera={handleSelectActiveCamera}
              onMatchCameraToCurrentView={handleMatchCameraToCurrentView}
              onApplyMotionToCharacter={handleApplyMotionToCharacter}
              onAddMotionToChain={handleAddMotionToChain}
              onSelectPuppetPart={(part) => handleSelectPuppetPart(part)}
              onUpdatePuppetJoint={handleUpdatePuppetJoint}
              onResetPuppetJoint={handleResetPuppetJoint}
              onUpdateHandPose={handleUpdateHandPose}
              onUpdateVisemeOverride={(visemeId, patch) => {
                updateStoryScene(
                  (prev) => ({
                    ...prev,
                    customVisemeOverrides: {
                      ...(prev.customVisemeOverrides ?? {}),
                      [visemeId]: {
                        ...(prev.customVisemeOverrides?.[visemeId] ?? {}),
                        ...patch,
                      },
                    },
                  }),
                  { label: 'Edit Mouth Shape', coalesceKey: `story:viseme:${visemeId}` }
                );
              }}
              onResetVisemeOverride={(visemeId) => {
                updateStoryScene(
                  (prev) => {
                    const next = { ...(prev.customVisemeOverrides ?? {}) };
                    delete next[visemeId];
                    const targetCharId =
                      modifyContext?.kind === 'viseme' && modifyContext.characterId
                        ? modifyContext.characterId
                        : activeCharacter?.id;
                    return {
                      ...prev,
                      customVisemeOverrides: next,
                      items: prev.items.map((it) => {
                        if (it.id !== targetCharId || !it.characterVisemeDefaults) return it;
                        const nextCharDef = { ...it.characterVisemeDefaults };
                        delete nextCharDef[visemeId];
                        return { ...it, characterVisemeDefaults: nextCharDef };
                      }),
                    };
                  },
                  { label: 'Reset Mouth Shape' }
                );
              }}
              onChangeVisemeStrength={(visemeStrength) =>
                updateStoryScene(
                  (prev) => ({ ...prev, visemeStrength }),
                  { label: 'Adjust Mouth Intensity', coalesceKey: 'story:visemeStrength' }
                )
              }
              onSaveVisemeOverride={(visemeId, shape) => {
                const targetCharId =
                  modifyContext?.kind === 'viseme' && modifyContext.characterId
                    ? modifyContext.characterId
                    : activeCharacter?.id;
                const targetChar = targetCharId
                  ? sceneState.items.find((i) => i.id === targetCharId) ?? activeCharacter
                  : activeCharacter;
                if (targetChar) {
                  const updatedLib = buildCharacterPhonemeLibrary(
                    targetChar,
                    sceneState.customVisemeOverrides
                  ).map((p) => (p.id === visemeId ? { ...p, shape: { ...shape } } : p));
                  const charKey = getStoryCharacterVoiceKey(targetChar);
                  saveLibraryAsDefault(updatedLib, charKey, targetChar.name);
                  updateStoryScene(
                    (prev) => {
                      const nextSceneOverrides = { ...(prev.customVisemeOverrides ?? {}) };
                      delete nextSceneOverrides[visemeId];
                      return {
                        ...prev,
                        customVisemeOverrides: nextSceneOverrides,
                        items: prev.items.map((it) =>
                          it.id !== targetChar.id
                            ? it
                            : {
                                ...it,
                                characterVisemeDefaults: {
                                  ...(it.characterVisemeDefaults ?? {}),
                                  [visemeId]: { ...shape },
                                },
                              }
                        ),
                      };
                    },
                    { label: `Save Default Phoneme (${visemeId}) for ${targetChar.name}` }
                  );
                } else {
                  updateStoryScene((prev) => ({ ...prev }), { label: 'Save Mouth Shape' });
                }
              }}
              onOpenVoiceStudio={handleOpenVoiceStudio}
              onCloseVoiceStudio={() => {
                if (activeCharacter) {
                  setModifyContext({ kind: 'sceneItem', itemId: activeCharacter.id });
                } else {
                  setModifyContext(null);
                }
              }}
              onInsertSpeechClip={handleInsertSpeechClip}
              onUpdateTimelineChipPhoneme={handleUpdateTimelineChipPhoneme}
              onUpdateTimelineChipShape={handleUpdateTimelineChipShape}
              onResetTimelineChipShape={handleResetTimelineChipShape}
              onSplitTimelineChip={handleSplitTimelineChip}
              onDeleteTimelineChip={handleDeleteTimelineChip}
              onKeyAttachObject={handleKeyAttachObject}
              onDetachObjectAtPlayhead={handleDetachObjectAtPlayhead}
              onUpdateAttachmentOffset={handleUpdateAttachmentOffset}
              onDeleteAttachmentKey={handleDeleteAttachmentKey}
              onKeyItemTransform={handleKeyItemTransform}
              onBakePropPhysics={handleBakePropPhysics}
              onSmoothItemPath={handleSmoothItemPath}
              onUpdateMotionStep={handleUpdateMotionStep}
              onSplitMotionStep={handleSplitMotionStep}
              onDuplicateMotionStep={handleDuplicateMotionStep}
              onDeleteMotionStep={handleDeleteMotionStep}
              onUpdateKeyframe={handleUpdateKeyframe}
              onJumpToTime={(t) => {
                setIsPlaying(false);
                setPlayhead(t);
              }}
              onDuplicateKeyframe={handleDuplicateKeyframe}
              onDeleteKeyframe={handleDeleteKeyframe}
              onUpdateCameraLookCue={handleUpdateCameraLookCue}
              onUpdateCameraCueFromLive={handleUpdateCameraCueFromLive}
              onDeleteCameraLookCue={handleDeleteCameraLookCue}
              onUpdateBeat={handleUpdateBeat}
              onJumpToBeat={handleJumpToBeat}
              onDeleteBeat={handleDeleteBeat}
              onUpdateAnimLayer={handleUpdateAnimLayer}
              onSelectAnimLayer={handleSelectAnimLayer}
              onDropItemToSurface={handleDropItemToSurface}
              onQuickWalkToTarget={handleQuickWalkToTarget}
              onQuickSitOnProp={handleQuickSitOnProp}
              onQuickConverseOverlay={handleQuickConverseOverlay}
              onOpenPinPathPlanner={handleOpenPinPathPlanner}
              inspectItemPbrChannels={(itemId: string) =>
                viewportActionsRef.current?.inspectItemPbrChannels(itemId) ?? []
              }
              inspectItemPbrMaterials={(itemId: string) =>
                viewportActionsRef.current?.inspectItemPbrMaterials(itemId) ?? []
              }
              storyboardShots={storyboardDraft.shots}
              isPreviewingStoryboardShot={isPreviewingStoryboardShot}
              loopStoryboardShotPreview={loopStoryboardShotPreview}
              onToggleLoopStoryboardShotPreview={setLoopStoryboardShotPreview}
              previewShotProgress={previewShotProgress}
              onPreviewShotProgressChange={(t) => {
                setViewportPreviewSource('shot');
                setPreviewShotProgress(t);
              }}
              onAddStoryboardShotToTimeline={handleAddStoryboardShotToTimeline}
              transformTool={transformTool}
              onChangeTransformTool={setTransformTool}
              selectedSpringJointIndex={selectedSpringJointIndex}
              onSelectSpringBoneJoint={setSelectedSpringJointIndex}
              onUpdateSpringBoneChain={handleUpdateSpringBoneChain}
              onResetSpringBoneChain={handleResetSpringBoneChain}
              onDeleteSpringBoneChain={handleDeleteSpringBoneChain}
              onDoneEditingSpringBone={handleExitSpringBoneEdit}
              onTogglePreviewStoryboardShot={() => {
                setViewportPreviewSource('shot');
                setIsPreviewingStoryboardShot((p) => {
                  if (!p && previewShotProgress >= 0.99) {
                    setPreviewShotProgress(0);
                  }
                  return !p;
                });
              }}
              onCaptureStoryboardShotThumb={(shotId) => {
                const thumb = viewportActionsRef.current?.captureThumbnail();
                if (!thumb) return;
                updateStoryScene((prev) => {
                  const curDraft = prev.storyboardDraft ?? { scriptText: '', shots: [] };
                  return {
                    ...prev,
                    storyboardDraft: {
                      ...curDraft,
                      shots: curDraft.shots.map((s) =>
                        s.id === shotId ? { ...s, thumbnailUrl: thumb } : s
                      ),
                    },
                  };
                });
              }}
              onUpdateStoryboardShot={(shotId, patch) => {
                updateStoryScene((prev) => {
                  const curDraft = prev.storyboardDraft ?? { scriptText: '', shots: [] };
                  return {
                    ...prev,
                    storyboardDraft: {
                      ...curDraft,
                      shots: curDraft.shots.map((s) =>
                        s.id === shotId ? { ...s, ...patch } : s
                      ),
                    },
                  };
                });
                if (patch.cameraFraming) {
                  viewportActionsRef.current?.frameCameraPreset(patch.cameraFraming);
                }
              }}
              onUpdateLook={handleUpdateLook}
              onApplyCinemaPreset={handleApplyCinemaPreset}
              onOpenCinemaRender={() => setModifyContext({ kind: 'renderSettings' })}
              onOpenFullVisualBrowser={() => setShowFullMotionBrowser(true)}
              renderExportSettings={renderExportSettings}
              stillPreview={stillPreview}
              isRenderingStill={isRenderingStill}
              renderProgress={renderProgress}
              renderResult={renderResult}
              renderError={renderError}
              onUpdateRenderExportSettings={handleUpdateRenderExportSettings}
              onPreviewStill={handlePreviewStill}
              onClearStillPreview={() => setStillPreview(null)}
              onStartVideoRender={handleStartVideoRender}
              onCancelVideoRender={handleCancelVideoRender}
              onClearRenderResult={handleClearRenderResult}
              shaftDrawState={shaftDrawState}
              shaftHandleMode={shaftHandleMode}
              onChangeShaftHandleMode={setShaftHandleMode}
              onSelectLightShaft={(shaftId) => handleSelectAndFocus(shaftId, 'lightShaft', true)}
              onAddLightShaftForCharacter={handleAddLightShaftForCharacter}
              onUpdateLightShaft={handleUpdateLightShaft}
              onDeleteLightShaft={handleDeleteLightShaft}
              onStartDrawLightShaft={(shaftId) => {
                handleUpdateLightShaft(shaftId, { sourceMode: 'customLine' });
                setShaftDrawState({ shaftId, step: 'target' });
              }}
              onCancelDrawLightShaft={() => setShaftDrawState(null)}
              storyAnimPreview={storyAnimPreview}
              onChangeStoryAnimPreview={setStoryAnimPreview}
              onRequestAutoGroundAnim={(charId, preset, cal) =>
                viewportActionsRef.current?.computeAutoGroundOffsetY(charId, preset, cal) ?? null
              }
              onCommitAnimToTimeline={handleCommitAnimToTimeline}
              onAnimPresetSaved={(updated, formatBadge, sourceAssetId) => {
                setModifyContext({
                  kind: 'asset',
                  asset: {
                    kind: 'animation',
                    id: `anim_${updated.id}`,
                    name: updated.name,
                    subtitle: `${updated.duration.toFixed(1)}s · ${updated.slot}`,
                    preset: updated,
                    formatBadge,
                    sourceAssetId,
                    imported: formatBadge !== 'NATIVE',
                  },
                });
              }}
              onAnimPresetDeleted={() => {
                setStoryAnimPreview(null);
                setModifyContext(null);
              }}
              mixerTarget={mixerTarget}
              mixerExternalSlotB={mixerExternalSlotB}
              mixerCatalog={mixerCatalog}
              storyMixPreview={storyMixPreview}
              onChangeStoryMixPreview={setStoryMixPreview}
              isPickingMixSlotB={isPickingMixSlotB}
              onTogglePickMixSlotB={(picking) => {
                setIsPickingMixSlotB(picking);
                if (picking) setLeftTab('assets');
              }}
              onOpenMixer={handleOpenMixer}
              onCloseMixer={handleCloseMixer}
              onBakeMixedMotion={handleBakeMixedMotion}
              onSavedMixedMotion={() => {
                setLeftTab('assets');
              }}
              onAddMixedToTimeline={(charId, savedPreset) => {
                handleCommitAnimToTimeline(
                  charId,
                  savedPreset,
                  savedPreset.calibration ?? {},
                  savedPreset.defaultBodyMask ?? 'fullBody'
                );
                handleCloseMixer();
              }}
            />
          )}
          {!isPreviewMode && <StoryHoverHelpOverlay />}
        </div>

        {/* Full-Width Drag-Resizable Bottom 3-Track Timeline & Curve Editor */}
        {!isPreviewMode && (
          <StoryTimeline
            sceneState={sceneState}
            selectedIds={selectedIds}
            activeCharacter={activeCharacter}
            modifyContext={modifyContext}
            isPlaying={isPlaying}
            playhead={playhead}
            isRecording={isRecording}
            recordCountdown={recordCountdown}
            useCountdown={useCountdown}
            onToggleUseCountdown={() => setUseCountdown((u) => !u)}
            onToggleRecord={handleToggleRecord}
            canUndo={store.canUndo}
            canRedo={store.canRedo}
            undoLabel={store.undoLabel}
            redoLabel={store.redoLabel}
            onUndo={handleStoryUndo}
            onRedo={handleStoryRedo}
            onTogglePlay={() => {
              stopAudioScrubGrain();
              setIsPreviewingStoryboardShot(false);
              setViewportPreviewSource('main');
              if (!isPlaying && playhead >= 0.99) setPlayhead(0);
              setIsPlaying((p) => !p);
            }}
            onStop={() => {
              stopAudioScrubGrain();
              setIsPreviewingStoryboardShot(false);
              setViewportPreviewSource('main');
              setIsPlaying(false);
              setIsRecording(false);
              setPlayhead(0);
            }}
            onScrub={(t) => {
              setIsPreviewingStoryboardShot(false);
              setViewportPreviewSource('main');
              setIsPlaying(false);
              setPlayhead(t);
              if (audioScrubEnabled) {
                playStoryAudioScrubGrain(sceneState, t);
              }
            }}
            onToggleLoop={() =>
              updateStoryScene((prev) => ({ ...prev, loop: !prev.loop }), { label: 'Toggle Loop' })
            }
            onChangeFps={(fps: StoryFps) =>
              updateStoryScene((prev) => ({ ...prev, fps }), { label: 'Change FPS' })
            }
            onToggleAutoKey={() =>
              updateStoryScene((prev) => ({ ...prev, autoKey: !prev.autoKey }), {
                label: 'Toggle Auto-Key',
              })
            }
            onChangeDuration={(dur) =>
              updateStoryScene((prev) => ({ ...prev, duration: dur }), {
                label: 'Change Duration',
                coalesceKey: 'story:duration',
              })
            }
            onChangeZoom={(timelineZoom) =>
              updateStoryScene((prev) => ({ ...prev, timelineZoom }), false)
            }
            onUpdateVisibleTracks={(timelineVisibleTracks) =>
              updateStoryScene((prev) => ({ ...prev, timelineVisibleTracks }), false)
            }
            onSelectTimelineTarget={handleSelectTimelineTarget}
            onAddKeyframeForSelected={handleAddKeyframeForSelected}
            onMoveKeyframe={handleMoveKeyframe}
            onToggleHoldKeyframe={handleToggleHoldKeyframe}
            onDuplicateKeyframe={handleDuplicateKeyframe}
            onDeleteKeyframe={handleDeleteKeyframe}
            onUpdateMotionStep={handleUpdateMotionStep}
            onSplitMotionStep={handleSplitMotionStep}
            onDuplicateMotionStep={handleDuplicateMotionStep}
            onDeleteMotionStep={handleDeleteMotionStep}
            onBatchDeleteTimelineTargets={handleBatchDeleteTimelineTargets}
            onPasteTimelineClipboard={handlePasteTimelineClipboard}
            onBatchMoveTimelineTargets={handleBatchMoveTimelineTargets}
            onUpdateSceneItem={handleUpdateSceneItem}
            onDeleteSceneItem={(id) => handleDeleteSceneEntity(id, 'sceneItem')}
            onDuplicateAudioClip={handleDuplicateAudioClip}
            onAddCameraLookCue={handleAddCameraLookCue}
            onSelectActiveCamera={handleSelectActiveCamera}
            cameraPoseDirty={cameraPoseDirty}
            onMoveCameraLookCue={handleMoveCameraLookCue}
            onDeleteCameraLookCue={handleDeleteCameraLookCue}
            onAddBeatAtPlayhead={handleAddBeatAtPlayhead}
            onJumpToBeat={handleJumpToBeat}
            onMoveBeat={handleMoveBeat}
            onSmoothRecordedPath={() => {
              const target =
                selectedIds
                  .map((id) => sceneState.items.find((i) => i.id === id))
                  .find((i) => i && i.kind !== 'audio') ?? activeCharacter;
              if (target) {
                handleSmoothItemPath(target.id, sceneState.smoothPathStrength ?? 0.35);
              }
            }}
            onUpdateLayerKeyframes={handleUpdateLayerKeyframes}
            audioScrubEnabled={audioScrubEnabled}
            onToggleAudioScrub={() => {
              setAudioScrubEnabled((prev) => {
                if (prev) stopAudioScrubGrain();
                return !prev;
              });
            }}
            onMoveSpeechClip={handleMoveSpeechClip}
            onDeleteSpeechClip={handleDeleteSpeechClip}
            onUpdateSpeechClipWords={handleUpdateSpeechClipWords}
            onGenerateSpeechClipReactions={handleGenerateSpeechClipReactions}
            onSelectTimelinePhoneme={handleSelectTimelinePhoneme}
          />
        )}

        {/* Floating Fullscreen Play Show Controls */}
        {isPreviewMode && (
          <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] px-4 flex items-center justify-between">
            <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-[#0B1710]/85 border-2 border-[#365B43] backdrop-blur-sm flex items-center gap-2 text-xs font-mono font-bold text-[#F3C454] shadow-lg">
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && playhead >= 0.99) setPlayhead(0);
                  setIsPlaying((p) => !p);
                }}
                className="p-1 rounded-lg bg-[#2BB673] text-[#09150E] hover:bg-[#34D085]"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause size={12} /> : <Play size={12} fill="currentColor" />}
              </button>
              <span>
                {formatFrameTimecode(playhead, sceneState.duration, sceneState.fps ?? 30)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleTogglePreviewMode}
              className="pointer-events-auto px-3.5 py-1.5 rounded-xl bg-[#F3C454] text-[#171C18] border-2 border-[#171C18] text-xs font-black uppercase tracking-wide inline-flex items-center gap-1.5 shadow-xl hover:bg-[#F7D37A]"
            >
              <X size={13} strokeWidth={2.8} />
              <span>Edit (Esc)</span>
            </button>
          </div>
        )}

        {/* Core Performance Motion Chart Loader Modal */}
        {showMotionChartModal && (
          <div
            className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-3 sm:p-4"
            onClick={() => setShowMotionChartModal(false)}
          >
            <div
              className="w-full max-w-6xl h-[86dvh] rounded-2xl bg-white dark:bg-[#171A23] border border-slate-200 dark:border-white/[0.1] shadow-2xl p-5 flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex justify-end -mb-1 shrink-0">
                <button
                  type="button"
                  aria-label="Close Core Motion Chart"
                  onClick={() => setShowMotionChartModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <CoreMotionChartLoader
                  store={store}
                  onCloseHost={() => setShowMotionChartModal(false)}
                  onOpenFullVisualBrowser={() => {
                    setShowMotionChartModal(false);
                    setShowFullMotionBrowser(true);
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Full-Page Bird's-Eye Visual Motion Library & Sorter */}
        {showFullMotionBrowser && (
          <MotionBrowserPanel
            projectName={currentProject?.name ?? 'Story'}
            customLibrary={currentProject?.customMotionLibrary ?? []}
            savedSequences={currentProject?.motionSequences ?? []}
            builtInChains={[]}
            builtInPresetsOverride={nativeStoryLibrary}
            activePresetId={
              modifyContext?.kind === 'asset' && modifyContext.asset.kind === 'animation'
                ? modifyContext.asset.preset.id
                : null
            }
            activeSlot={activeCharacter?.animSlot ?? 'idle'}
            assignLabel={activeStoryboardShot ? 'Use on Shot' : 'Add to Timeline'}
            chainLabel="Timeline"
            importLabel="Bulk Import / Chart"
            onPreviewPreset={(preset) => {
              const badge = resolveAnimationFormatBadge(preset);
              setModifyContext({
                kind: 'asset',
                asset: {
                  kind: 'animation',
                  id: `anim_${preset.id}`,
                  name: preset.name,
                  subtitle: `${preset.duration.toFixed(1)}s · ${preset.slot}`,
                  preset,
                  formatBadge: badge,
                  imported: badge !== 'NATIVE',
                },
              });
            }}
            onAssignPreset={(preset) => {
              const badge = resolveAnimationFormatBadge(preset);
              if (activeStoryboardShot) {
                const isNative = badge === 'NATIVE';
                const nativeMotionId = isNative
                  ? STORY_MOTION_PRESETS.find((m) => m.slot === preset.slot)?.id
                  : undefined;
                const dur = Math.min(
                  12,
                  Math.max(0.5, Number((preset.duration || 2.0).toFixed(2)))
                );
                updateStoryScene((prev) => {
                  const curDraft = prev.storyboardDraft ?? { scriptText: '', shots: [] };
                  return {
                    ...prev,
                    storyboardDraft: {
                      ...curDraft,
                      shots: curDraft.shots.map((s) => {
                        if (s.id !== activeStoryboardShot.id) return s;
                        const baseActions =
                          s.actions && s.actions.length > 0
                            ? s.actions
                            : [
                                {
                                  id: `cap_${uid()}`,
                                  motionPresetId: s.motionPresetId,
                                  durationSec: s.durationSec,
                                  speed: s.motionSpeed,
                                  walkDirection: s.walkDirection ?? 'forward',
                                  walkStyle: s.walkStyle ?? 'casual',
                                  autoSyncWalkPace: s.autoSyncWalkPace !== false,
                                },
                              ];
                        const nextActions = baseActions.map((a, idx) =>
                          idx === 0
                            ? {
                                ...a,
                                ...(nativeMotionId ? { motionPresetId: nativeMotionId } : {}),
                                customMotionPresetId: isNative ? undefined : preset.id,
                                durationSec: dur,
                              }
                            : a
                        );
                        return {
                          ...s,
                          ...(nativeMotionId ? { motionPresetId: nativeMotionId } : {}),
                          customMotionPresetId: isNative ? undefined : preset.id,
                          actions: nextActions,
                        };
                      }),
                    },
                  };
                });
              } else {
                handleAddAssetToScene({
                  kind: 'animation',
                  id: `anim_${preset.id}`,
                  name: preset.name,
                  subtitle: `${preset.duration.toFixed(1)}s · ${preset.slot}`,
                  preset,
                  formatBadge: badge,
                  imported: badge !== 'NATIVE',
                });
              }
            }}
            onAddPresetToChain={(preset) => {
              const badge = resolveAnimationFormatBadge(preset);
              handleAddAssetToScene({
                kind: 'animation',
                id: `anim_${preset.id}`,
                name: preset.name,
                subtitle: `${preset.duration.toFixed(1)}s · ${preset.slot}`,
                preset,
                formatBadge: badge,
                imported: badge !== 'NATIVE',
              });
            }}
            onDeletePreset={(presetId) => {
              void store.deleteUniversalMotionPreset(
                presetId,
                activeCharacter?.actorTarget ?? {
                  kind: 'standardHumanoid',
                  category: 'hero',
                  label: 'Standard Humanoid',
                }
              );
            }}
            onUpdatePresetMeta={(presetId, patch) => {
              store.updateMotionPresetMeta(presetId, patch);
            }}
            onAiSortAll={async () => {
              const lib = currentProject?.customMotionLibrary ?? [];
              if (lib.length === 0) return;
              const { presets } = await sortMotionLibraryWithAi(lib);
              const normalized = presets.map((p) => {
                const cc = inferUnifiedCoreCategory(p);
                return {
                  ...p,
                  coreCategory: cc,
                  category: mapCoreCategoryToLegacyCategory(cc),
                };
              });
              store.importMotionPresetsBulk(normalized);
            }}
            onOpenBulkImport={() => {
              setShowFullMotionBrowser(false);
              setShowMotionChartModal(true);
            }}
            onImportMotionPack={(presets, sequences) => {
              store.importMotionPresetsBulk(presets, sequences);
            }}
            onLoadSequence={() => {}}
            onDeleteSequence={(seqId) => store.deleteMotionSequence(seqId)}
            onClose={() => setShowFullMotionBrowser(false)}
          />
        )}
      </div>
    </div>
    </StoryToolHelpProvider>
  );
};
