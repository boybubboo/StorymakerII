import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  Bone,
  CheckCircle2,
  Compass,
  Download,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
  Wind,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import {
  RIG_BONE_ROLES,
  type RigTestOverride,
} from '../../three/animation/proceduralRigAnimator';
import {
  autoMapAnimationClips,
  type CachedGLTF,
} from '../../three/rendering/gltfAssetManager';
import type { StudioActorDescriptor } from '../../three/animation/universalMotionAdapter';
import type { ProceduralFaceRigStats } from '../../three/facialRig/proceduralFaceRig';
import {
  DEFAULT_MESH_JAW_RIG,
  type VoiceRigInspectionReport,
} from '../../three/characterMaker/mouthAnimator';
import type {
  CustomAssetMeta,
  CustomClipSlot,
  CustomRigSettings,
  FaceAnchorId,
  FaceRigTestPose,
  HandGesturePresetId,
  HandPoseState,
  HandSideKey,
  JawHingeAxis,
  KeyframeHandPoses,
  MeshJawRigSettings,
  ProceduralFaceRigSettings,
  RigAnimationMode,
  RigBoneRole,
  RigSwingAxis,
  StorySpringBoneChain,
} from '../../types/maker';
import { FaceSetupPanel } from './FaceSetupPanel';
import { SpringBoneRigPanel } from '../story/springBones/SpringBoneRigPanel';
import { HandPoseControlsCard } from './HandPoseControlsCard';
import { HandRigFixPanel } from './HandRigFixPanel';
import type { HandCalibrationSummary } from '../../three/animation/handRigCalibration';
import type { FacePickMode, FacePickPreviewState } from './RigPreviewStage';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

const FACING_PRESETS = [0, 90, 180, -90];

const SWING_AXIS_OPTIONS: { value: RigSwingAxis; label: string }[] = [
  { value: 'auto', label: 'Auto (Character Space)' },
  { value: 'x', label: 'Bone Local +X' },
  { value: '-x', label: 'Bone Local -X' },
  { value: 'z', label: 'Bone Local +Z' },
  { value: '-z', label: 'Bone Local -Z' },
  { value: 'y', label: 'Bone Local +Y' },
  { value: '-y', label: 'Bone Local -Y' },
];

const CORE_ROLE_LABELS: [RigBoneRole, string][] = [
  ['hips', 'Hips'],
  ['spine', 'Spine'],
  ['head', 'Head'],
  ['leftUpperArm', 'L Arm'],
  ['rightUpperArm', 'R Arm'],
  ['leftUpperLeg', 'L Leg'],
  ['rightUpperLeg', 'R Leg'],
];

const CLIP_SLOTS: { slot: CustomClipSlot; label: string }[] = [
  { slot: 'idle', label: 'Idle' },
  { slot: 'walk', label: 'Walk' },
  { slot: 'run', label: 'Run' },
  { slot: 'jump', label: 'Jump' },
  { slot: 'swim', label: 'Swim' },
  { slot: 'attack', label: 'Attack' },
  { slot: 'interact', label: 'Interact' },
];

function detectSkeletonSchema(
  boneNames: string[],
  isBuiltInProcedural: boolean
): { schema: string; detail: string } {
  if (isBuiltInProcedural) {
    return {
      schema: 'Built-in Procedural Rig',
      detail: 'Pre-mapped anatomy calibrated out of the box',
    };
  }
  if (boneNames.length === 0) {
    return {
      schema: 'Static Mesh (No Armature)',
      detail: 'No skinning bones detected in this GLB',
    };
  }
  const hasMixamo = boneNames.some((n) => /^mixamorig/i.test(n));
  if (hasMixamo) {
    return {
      schema: 'Mixamo Humanoid',
      detail: 'Standard Mixamo bone hierarchy detected',
    };
  }
  const hasTripo = boneNames.some((n) => /tripo|bip001/i.test(n));
  if (hasTripo) {
    return {
      schema: 'Tripo / Biped Armature',
      detail: 'Generated humanoid bone hierarchy detected',
    };
  }
  const hasBlender = boneNames.some((n) => /^(def|org|mch)[._-]|rigify/i.test(n));
  if (hasBlender) {
    return {
      schema: 'Blender Rigify / Armature',
      detail: 'Blender deform hierarchy detected',
    };
  }
  return {
    schema: 'Standard Humanoid Skeleton',
    detail: 'Auto-mapped from joint naming conventions',
  };
}

export interface RigSetupWorkspaceProps {
  store: MakerStore;
  selectedActor: StudioActorDescriptor;
  selectedAsset: CustomAssetMeta | null;
  effectiveRig: CustomRigSettings;
  boneNames: string[];
  cachedInfo: CachedGLTF | null;
  previewSlot: CustomClipSlot;
  testOverride: RigTestOverride;
  manualBoneName: string;
  onSelectManualBone: (boneName: string) => void;
  onChangeTestOverride: (next: RigTestOverride | ((prev: RigTestOverride) => RigTestOverride)) => void;
  onChangePreviewSlot: (slot: CustomClipSlot) => void;
  handTestPoses: KeyframeHandPoses;
  onChangeHandTestPoses: (next: KeyframeHandPoses) => void;
  onSaveHandGesturePreset?: (presetId: HandGesturePresetId, pose: HandPoseState) => void;
  onResetHandGesturePreset?: (presetId: HandGesturePresetId) => void;
  onEnableSkeletonView: () => void;
  onProceedToAnimate: () => void;
  onSwitchToFacialMotions: (openFacePins: boolean) => void;
  onFlashToast: (msg: string) => void;
  rigSubTab: 'body' | 'facial' | 'spring';
  onChangeRigSubTab: (tab: 'body' | 'facial' | 'spring') => void;
  faceRigStats: ProceduralFaceRigStats | null;
  voiceRigReport?: VoiceRigInspectionReport | null;
  selectedFaceAnchor: FaceAnchorId | null;
  selectedFaceAnchors: FaceAnchorId[];
  faceMarqueeMode: boolean;
  faceGizmoMode: 'translate' | 'rotate' | 'scale';
  showFaceGuides: boolean;
  faceTestPose: FaceRigTestPose;
  facePickMode: FacePickMode;
  facePickPreview: FacePickPreviewState;
  onSelectFaceAnchor: (id: FaceAnchorId | null) => void;
  onSelectFaceAnchors: (ids: FaceAnchorId[], primary: FaceAnchorId | null) => void;
  onToggleFaceMarqueeMode: () => void;
  onSnapFaceAnchorsToMesh: (ids: FaceAnchorId[]) => void;
  onChangeFaceGizmoMode: (mode: 'translate' | 'rotate' | 'scale') => void;
  onToggleFaceGuides: () => void;
  onChangeFaceRigSettings: (next: ProceduralFaceRigSettings) => void;
  onAutoFitFaceRig: () => void;
  onFrameFaceHead: () => void;
  onChangeFaceTestPose: (next: FaceRigTestPose) => void;
  onChangeFacePickMode: (mode: FacePickMode) => void;
  canUndoAutoFit: boolean;
  canUndoEyeFit: boolean;
  canUndoMouthFit: boolean;
  onClearAutoFit: () => void;
  onClearEyePicks: () => void;
  onClearArchPicks: () => void;
  onAutoInsertEyes: () => void;
  onAutoInsertMouth: () => void;
  /** Spring Bones authoring inside Rig Setup */
  rigPaused?: boolean;
  onToggleRigPaused?: () => void;
  springBoneDrawMode?: boolean;
  springBoneDrawSegments?: number;
  selectedSpringChainId?: string | null;
  selectedSpringJointIndex?: number | null;
  onChangeSpringDrawSegments?: (segments: number) => void;
  onToggleSpringDrawMode?: () => void;
  onSelectSpringChain?: (chainId: string | null) => void;
  onSelectSpringJointIndex?: (jointIndex: number | null) => void;
  onUpdateSpringChain?: (chainId: string, patch: Partial<StorySpringBoneChain>) => void;
  onResetSpringChainPose?: (chainId: string) => void;
  onDeleteSpringChain?: (chainId: string) => void;
  /** Grounds the active character back to root base floor position (Y = 0) */
  onGroundCharacter?: () => void;
  /** Hand X-Ray & misaligned finger alignment tools */
  handFixSide?: HandSideKey;
  handXrayMode?: boolean;
  handFixMode?: boolean;
  handFixGizmoMode?: 'translate' | 'rotate';
  handFixSelectedBone?: string | null;
  handSummary?: HandCalibrationSummary | null;
  onChangeHandFixSide?: (side: HandSideKey) => void;
  onZoomHand?: (side: HandSideKey) => void;
  onResetHandCamera?: () => void;
  onToggleHandXray?: () => void;
  onToggleHandFixMode?: () => void;
  onChangeHandFixGizmoMode?: (mode: 'translate' | 'rotate') => void;
  onSelectHandFixBone?: (boneName: string | null, side?: HandSideKey) => void;
  onAutoAlignHand?: (side: HandSideKey) => void;
  onReweightHand?: (side: HandSideKey, sharpness: number, palmBlend: number) => void;
  onNudgeHandBone?: (
    side: HandSideKey,
    boneName: string,
    posDelta: [number, number, number]
  ) => void;
  onMirrorHand?: (sourceSide: HandSideKey) => void;
  onResetHand?: (side: HandSideKey) => void;
  onToggleExcludeFinger?: (side: HandSideKey, finger: import('../../types/maker').FingerBoneKey) => void;
  /** Save / apply complete character setup preset (.makerrig.json or Asset Vault copy) */
  onOpenSaveRigSetup?: () => void;
  onOpenApplyRigSetup?: () => void;
}

export const RigSetupWorkspace: React.FC<RigSetupWorkspaceProps> = ({
  store,
  selectedActor,
  selectedAsset,
  effectiveRig,
  boneNames,
  cachedInfo,
  previewSlot,
  testOverride,
  manualBoneName,
  onSelectManualBone,
  onChangeTestOverride,
  onChangePreviewSlot,
  handTestPoses,
  onChangeHandTestPoses,
  onSaveHandGesturePreset,
  onResetHandGesturePreset,
  onEnableSkeletonView,
  onProceedToAnimate,
  onSwitchToFacialMotions,
  onFlashToast,
  rigSubTab,
  onChangeRigSubTab,
  faceRigStats,
  voiceRigReport = null,
  selectedFaceAnchor,
  selectedFaceAnchors,
  faceMarqueeMode,
  faceGizmoMode,
  showFaceGuides,
  faceTestPose,
  facePickMode,
  facePickPreview,
  onSelectFaceAnchor,
  onSelectFaceAnchors,
  onToggleFaceMarqueeMode,
  onSnapFaceAnchorsToMesh,
  onChangeFaceGizmoMode,
  onToggleFaceGuides,
  onChangeFaceRigSettings,
  onAutoFitFaceRig,
  onFrameFaceHead,
  onChangeFaceTestPose,
  onChangeFacePickMode,
  canUndoAutoFit,
  canUndoEyeFit,
  canUndoMouthFit,
  onClearAutoFit,
  onClearEyePicks,
  onClearArchPicks,
  onAutoInsertEyes,
  onAutoInsertMouth,
  rigPaused = false,
  onToggleRigPaused,
  springBoneDrawMode = false,
  springBoneDrawSegments = 4,
  selectedSpringChainId = null,
  selectedSpringJointIndex = null,
  onChangeSpringDrawSegments,
  onToggleSpringDrawMode,
  onSelectSpringChain,
  onSelectSpringJointIndex,
  onUpdateSpringChain,
  onResetSpringChainPose,
  onDeleteSpringChain,
  onGroundCharacter,
  handFixSide = 'right',
  handXrayMode = false,
  handFixMode = false,
  handFixGizmoMode = 'translate',
  handFixSelectedBone = null,
  handSummary = null,
  onChangeHandFixSide,
  onZoomHand,
  onResetHandCamera,
  onToggleHandXray,
  onToggleHandFixMode,
  onChangeHandFixGizmoMode,
  onSelectHandFixBone,
  onAutoAlignHand,
  onReweightHand,
  onNudgeHandBone,
  onMirrorHand,
  onResetHand,
  onToggleExcludeFinger,
  onOpenSaveRigSetup,
  onOpenApplyRigSetup,
}) => {
  const [activeStep, setActiveStep] = useState<'A' | 'B' | 'H' | 'C'>('A');
  const [manualAngles, setManualAngles] = useState<{ rx: number; ry: number; rz: number }>({
    rx: 0,
    ry: 0,
    rz: 0,
  });

  const isCustomGlb = Boolean(selectedAsset);
  const schemaInfo = useMemo(
    () => detectSkeletonSchema(boneNames, !isCustomGlb),
    [boneNames, isCustomGlb]
  );

  const mappedRoleCount = useMemo(
    () => Object.values(effectiveRig.boneMap).filter(Boolean).length,
    [effectiveRig.boneMap]
  );

  const missingCoreRoles = useMemo(() => {
    if (!isCustomGlb || boneNames.length === 0) return [];
    return CORE_ROLE_LABELS.filter(([role]) => !effectiveRig.boneMap[role]).map(([, lbl]) => lbl);
  }, [isCustomGlb, boneNames.length, effectiveRig.boneMap]);

  const skeletonHealth = useMemo(() => {
    if (!isCustomGlb) return { label: 'Ready', tone: 'good' as const };
    if (boneNames.length === 0) return { label: 'Static Mesh', tone: 'warn' as const };
    if (missingCoreRoles.length > 0) {
      return {
        label: `Needs Review (${missingCoreRoles.length} unmapped)`,
        tone: 'warn' as const,
      };
    }
    return { label: 'Healthy', tone: 'good' as const };
  }, [isCustomGlb, boneNames.length, missingCoreRoles.length]);

  const allClipsStatic = useMemo(() => {
    if (!cachedInfo || cachedInfo.clipDiagnostics.length === 0) return false;
    return cachedInfo.clipDiagnostics.every((d) => !d.hasMotion);
  }, [cachedInfo]);

  const needsFacialPinsCallout = useMemo(() => {
    if (!selectedAsset || boneNames.length === 0) return false;
    const hasJawOrFaceBone = Boolean(
      effectiveRig.boneMap.jaw ||
        effectiveRig.boneMap.leftEye ||
        effectiveRig.boneMap.rightEye
    );
    const hasFaceRig = Boolean(effectiveRig.proceduralFaceRig?.enabled);
    return !hasJawOrFaceBone && !hasFaceRig;
  }, [selectedAsset, boneNames.length, effectiveRig]);

  const updateRig = (patch: Partial<CustomRigSettings>) => {
    if (!selectedAsset) return;
    void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
      ...cur,
      rigSettings: {
        ...(cur.rigSettings ?? effectiveRig),
        ...patch,
      },
    }));
  };

  const updateBoneRole = (role: RigBoneRole, boneName: string) => {
    const nextMap = { ...effectiveRig.boneMap };
    if (!boneName) {
      delete nextMap[role];
    } else {
      nextMap[role] = boneName;
    }
    updateRig({ boneMap: nextMap });
  };

  const toggleInvertRole = (role: RigBoneRole) => {
    const nextInv = { ...(effectiveRig.invertedRoles ?? {}) };
    if (nextInv[role]) {
      delete nextInv[role];
    } else {
      nextInv[role] = true;
    }
    updateRig({
      invertedRoles: Object.keys(nextInv).length > 0 ? nextInv : undefined,
    });
  };

  const handleAutoDetectSkeleton = () => {
    if (!selectedAsset || !cachedInfo) return;
    updateRig({
      boneMap: { ...cachedInfo.skeletonInfo.autoBoneMap },
      armRelaxAngle: cachedInfo.skeletonInfo.suggestedArmRelaxAngle,
      facingOffsetDeg: cachedInfo.skeletonInfo.suggestedFacingOffsetDeg ?? 0,
      invertedRoles: undefined,
    });
    onEnableSkeletonView();
    onFlashToast('Auto-detected skeleton roles & orientation');
  };

  const handleResetTPose = () => {
    onChangeTestOverride(null);
    setManualAngles({ rx: 0, ry: 0, rz: 0 });
    if (selectedAsset && cachedInfo) {
      updateRig({
        ...cachedInfo.defaultRigSettings,
        armRelaxAngle: 0,
        idleArmSpreadAngle: 0,
        armSpreadAngle: 0,
        invertedRoles: undefined,
      });
    } else if (selectedAsset) {
      updateRig({
        armRelaxAngle: 0,
        idleArmSpreadAngle: 0,
        armSpreadAngle: 0,
        invertedRoles: undefined,
      });
    }
    onChangePreviewSlot('idle');
    onFlashToast('Reset to neutral T-Pose');
  };

  const springChainCount = selectedAsset?.springBoneChains?.length ?? 0;

  const subTabSwitcher = (
    <div className="space-y-1.5">
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
        <button
          type="button"
          onClick={() => onChangeRigSubTab('body')}
          className={`py-1.5 px-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
            rigSubTab === 'body' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <Bone size={11} />
          <span>Body</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeRigSubTab('facial')}
          className={`py-1.5 px-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
            rigSubTab === 'facial' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <Sparkles size={11} />
          <span>Facial</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeRigSubTab('spring')}
          className={`py-1.5 px-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
            rigSubTab === 'spring' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <Wind size={11} />
          <span>Spring{springChainCount > 0 ? ` (${springChainCount})` : ''}</span>
        </button>
      </div>
      {selectedAsset && (onOpenSaveRigSetup || onOpenApplyRigSetup) && (
        <div className="grid grid-cols-2 gap-1.5">
          {onOpenSaveRigSetup && (
            <button
              type="button"
              onClick={onOpenSaveRigSetup}
              className={`py-1 px-2 rounded-lg text-[10px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              title="Download all rigging, eyes, mouth, teeth, visemes, moods, spring bones & animations as a .makerrig.json backup"
            >
              <Download size={11} className="text-[#F3C454]" />
              <span>Save Setup</span>
            </button>
          )}
          {onOpenApplyRigSetup && (
            <button
              type="button"
              onClick={onOpenApplyRigSetup}
              className={`py-1 px-2 rounded-lg text-[10px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              title="Apply a saved setup file or copy from another character while keeping fresh hands untouched"
            >
              <Upload size={11} className="text-[#2BB673]" />
              <span>Apply Setup</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  if (rigSubTab === 'spring') {
    if (!selectedAsset) {
      return (
        <div className="space-y-3.5">
          {subTabSwitcher}
          <div className="p-3.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="text-xs font-black uppercase tracking-wider text-[#B87D14] dark:text-[#F3C454]">
              Spring Bones (Asset Vault Characters)
            </div>
            <p className="text-xs text-[#41644D] dark:text-[#9CB8A5] leading-relaxed">
              Select a custom character from your 3D Asset Vault to draw secondary-physics spring bones (tails, manes, ears, capes) that automatically transfer into Story Animation.
            </p>
          </div>
        </div>
      );
    }
    return (
      <div className="space-y-3.5">
        {subTabSwitcher}
        <SpringBoneRigPanel
          variant="rigSetup"
          characterName={selectedAsset.name}
          chains={selectedAsset.springBoneChains ?? []}
          selectedChainId={selectedSpringChainId}
          selectedJointIndex={selectedSpringJointIndex}
          drawMode={springBoneDrawMode}
          drawSegments={springBoneDrawSegments}
          onChangeDrawSegments={(segs) => onChangeSpringDrawSegments?.(segs)}
          onToggleDrawMode={() => onToggleSpringDrawMode?.()}
          onSelectChain={(cid) => onSelectSpringChain?.(cid)}
          onSelectJointIndex={(jIdx) => onSelectSpringJointIndex?.(jIdx)}
          onUpdateChain={(cid, patch) => onUpdateSpringChain?.(cid, patch)}
          onResetChainRestPose={(cid) => onResetSpringChainPose?.(cid)}
          onDeleteChain={(cid) => onDeleteSpringChain?.(cid)}
          previewSlot={previewSlot}
          paused={rigPaused}
          onChangePreviewSlot={onChangePreviewSlot}
          onTogglePaused={onToggleRigPaused}
          onGroundCharacter={onGroundCharacter}
        />
      </div>
    );
  }

  if (rigSubTab === 'facial') {
    if (!selectedAsset) {
      return (
        <div className="space-y-3.5">
          {subTabSwitcher}
          <div className="p-3.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-[#B87D14] dark:text-[#F3C454]">
                  Built-in Facial Rig
                </div>
                <h3 className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                  {selectedActor.label}
                </h3>
              </div>
              <CheckCircle2 size={18} className="text-[#2BB673] shrink-0 mt-0.5" />
            </div>
            <p className="text-xs text-[#41644D] dark:text-[#9CB8A5] leading-relaxed">
              This built-in character already comes calibrated with articulated eyes, eyelids, teeth, tongue, and facial expressions. Jump to Facial Motions to sculpt visemes and expressions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchToFacialMotions(false)}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              <Sparkles size={13} />
              <span>Open Facial Motions</span>
              <ArrowRight size={13} />
            </button>
          </div>
        </div>
      );
    }

    const effectiveMeshJaw: MeshJawRigSettings = {
      ...DEFAULT_MESH_JAW_RIG,
      ...(effectiveRig.meshJawRig ?? {}),
    };
    const effectiveJawAxis: JawHingeAxis = effectiveRig.jawHingeAxis ?? 'auto';
    const effectiveJawFlipped = Boolean(effectiveRig.invertedRoles?.jaw);
    const hasNativeMorphs = (voiceRigReport?.allMorphNames.length ?? 0) > 0;

    const nativeJawSection = (
      <details className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#12151E] p-3 text-slate-900 dark:text-white">
        <summary className="cursor-pointer flex items-center justify-between text-xs font-bold">
          <span>Native Facial Bones &amp; Mesh-Jaw Fallback</span>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-[#949BB0]">
            {effectiveRig.proceduralFaceRig?.enabled
              ? 'Procedural Rig Active'
              : voiceRigReport?.jawBoneName ?? (voiceRigReport?.meshJawActive ? 'Mesh-Jaw' : 'Configure')}
          </span>
        </summary>
        <div className="mt-2.5 pt-2.5 border-t border-slate-200 dark:border-white/[0.08] space-y-2.5">
          {!hasNativeMorphs && !effectiveRig.proceduralFaceRig?.enabled && (
            <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#1A1F2B] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                <span>Mesh-Jaw Mode</span>
                <div className="flex items-center gap-1">
                  {(['auto', 'on', 'off'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateRig({ meshJawRig: { ...effectiveMeshJaw, mode: m } })}
                      className={`rounded px-2 py-0.5 text-[10px] font-black uppercase ${
                        effectiveMeshJaw.mode === m
                          ? 'bg-[#7C5CFF] text-white'
                          : 'bg-slate-100 dark:bg-[#12151E] text-slate-700 dark:text-[#949BB0]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              {(voiceRigReport?.meshJawActive || effectiveMeshJaw.mode === 'on') && (
                <>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-[#949BB0]">Mouth Split Height</span>
                      <span className="font-mono tabular-nums">{Math.round((effectiveMeshJaw.splitY ?? 0.46) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.12}
                      max={0.82}
                      step={0.02}
                      value={effectiveMeshJaw.splitY ?? 0.46}
                      onChange={(e) =>
                        updateRig({ meshJawRig: { ...effectiveMeshJaw, splitY: Number(e.target.value) } })
                      }
                      className="w-full h-1.5 accent-[#7C5CFF]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-[#949BB0]">Jaw Hinge Depth</span>
                      <span className="font-mono tabular-nums">{Math.round((effectiveMeshJaw.pivotZ ?? 0.36) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.88}
                      step={0.02}
                      value={effectiveMeshJaw.pivotZ ?? 0.36}
                      onChange={(e) =>
                        updateRig({ meshJawRig: { ...effectiveMeshJaw, pivotZ: Number(e.target.value) } })
                      }
                      className="w-full h-1.5 accent-[#7C5CFF]"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500 dark:text-[#949BB0]">Jaw Hinge Height</span>
                      <span className="font-mono tabular-nums">{Math.round((effectiveMeshJaw.pivotY ?? 0.35) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.08}
                      max={0.8}
                      step={0.02}
                      value={effectiveMeshJaw.pivotY ?? 0.35}
                      onChange={(e) =>
                        updateRig({ meshJawRig: { ...effectiveMeshJaw, pivotY: Number(e.target.value) } })
                      }
                      className="w-full h-1.5 accent-[#7C5CFF]"
                    />
                  </label>
                </>
              )}
            </div>
          )}

          {boneNames.length > 0 && (
            <div className="space-y-1.5">
              {(
                [
                  ['jaw', 'Jaw / Mouth'],
                  ['leftEye', 'Left Eye'],
                  ['rightEye', 'Right Eye'],
                ] as const
              ).map(([role, label]) => (
                <label key={role} className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="shrink-0 w-20 text-slate-600 dark:text-[#949BB0]">{label}</span>
                  <select
                    value={effectiveRig.boneMap[role] ?? ''}
                    onChange={(e) => updateBoneRole(role, e.target.value)}
                    className="min-w-0 flex-1 rounded-lg bg-white dark:bg-[#1A1F2B] border border-slate-200 dark:border-white/[0.1] px-2 py-1 text-[11px]"
                  >
                    <option value="">Auto / None</option>
                    {boneNames.map((bn) => (
                      <option key={bn} value={bn}>
                        {bn}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
            <span className="text-slate-600 dark:text-[#949BB0]">Jaw hinge axis</span>
            <div className="flex items-center gap-1">
              {(['auto', 'x', 'y', 'z'] as const).map((ax) => (
                <button
                  key={ax}
                  type="button"
                  onClick={() => updateRig({ jawHingeAxis: ax })}
                  className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                    effectiveJawAxis === ax
                      ? 'bg-[#7C5CFF] text-white'
                      : 'bg-white dark:bg-[#1A1F2B] border border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-[#949BB0]'
                  }`}
                >
                  {ax}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 text-[11px] font-semibold cursor-pointer">
            <span className="text-slate-600 dark:text-[#949BB0]">Flip jaw direction</span>
            <input
              type="checkbox"
              checked={effectiveJawFlipped}
              onChange={() => toggleInvertRole('jaw')}
              className="accent-[#7C5CFF]"
            />
          </label>
        </div>
      </details>
    );

    return (
      <div className="space-y-3">
        {subTabSwitcher}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <button
            type="button"
            onClick={() => onProceedToAnimate()}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
          >
            <span>Animate</span>
            <ArrowRight size={11} />
          </button>
          <button
            type="button"
            onClick={() => onSwitchToFacialMotions(false)}
            className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Sparkles size={12} />
            <span>Open Facial Motions</span>
            <ArrowRight size={12} />
          </button>
        </div>
        <FaceSetupPanel
          variant="vault"
          settings={effectiveRig.proceduralFaceRig}
          stats={faceRigStats}
          selectedAnchor={selectedFaceAnchor}
          selectedAnchors={selectedFaceAnchors}
          faceMarqueeMode={faceMarqueeMode}
          gizmoMode={faceGizmoMode}
          showGuides={showFaceGuides}
          testPose={faceTestPose}
          onSelectAnchor={onSelectFaceAnchor}
          onSelectAnchors={onSelectFaceAnchors}
          onToggleFaceMarqueeMode={onToggleFaceMarqueeMode}
          onSnapSelectedToMesh={onSnapFaceAnchorsToMesh}
          onChangeGizmoMode={onChangeFaceGizmoMode}
          onToggleGuides={onToggleFaceGuides}
          onChangeSettings={onChangeFaceRigSettings}
          onAutoFit={onAutoFitFaceRig}
          onFrameHead={onFrameFaceHead}
          onChangeTestPose={onChangeFaceTestPose}
          facePickMode={facePickMode}
          eyePicks={{
            eyeLWorld: facePickPreview.eyeLWorld ?? null,
            eyeRWorld: facePickPreview.eyeRWorld ?? null,
          }}
          upperArchCount={facePickPreview.upperArchWorld?.length ?? 0}
          lowerArchCount={facePickPreview.lowerArchWorld?.length ?? 0}
          onChangeFacePickMode={onChangeFacePickMode}
          canUndoAutoFit={canUndoAutoFit}
          canUndoEyeFit={canUndoEyeFit}
          canUndoMouthFit={canUndoMouthFit}
          onClearAutoFit={onClearAutoFit}
          onClearEyePicks={onClearEyePicks}
          onClearArchPicks={onClearArchPicks}
          onAutoInsertEyes={onAutoInsertEyes}
          onAutoInsertMouth={onAutoInsertMouth}
          nativeJawSection={nativeJawSection}
        />
      </div>
    );
  }

  if (!selectedAsset) {
    return (
      <div className="space-y-4">
        {subTabSwitcher}
        {/* Built-in Procedural Rig Summary */}
        <div className="p-3.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-[#B87D14] dark:text-[#F3C454]">
                Step 1 · Built-in Rig Status
              </div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white mt-0.5">
                {selectedActor.label}
              </h3>
            </div>
            <CheckCircle2 size={18} className="text-[#2BB673] shrink-0 mt-0.5" />
          </div>

          <div className="text-xs text-[#2D4B38] dark:text-[#B9D0BD] tabular-nums">
            {schemaInfo.schema} · {boneNames.length} joints · Pre-calibrated
          </div>

          <p className="text-xs text-[#41644D] dark:text-[#9CB8A5] leading-relaxed">
            Built-in characters come with pre-configured limb hierarchies, forward facing, and mouth rigs. Fine-tuning here is optional—head straight to Animate or Facial Motions whenever you are ready.
          </p>
        </div>

        {/* Optional Quick Limb Verification */}
        {boneNames.length > 0 && (
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#DCE8DC]">
                Optional Limb Check
              </span>
              <button
                type="button"
                onClick={() => {
                  onEnableSkeletonView();
                  onChangeTestOverride((cur) =>
                    cur?.kind === 'limbCycle' ? null : { kind: 'limbCycle' }
                  );
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                  testOverride?.kind === 'limbCycle' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                <Activity size={12} />
                <span>{testOverride?.kind === 'limbCycle' ? 'Stop Limb Test' : 'Test All Limbs'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Hand & Individual Finger Grip Testing */}
        <div className="p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
          <HandPoseControlsCard
            mode="rigTest"
            handPoses={handTestPoses}
            presetOverrides={effectiveRig.handGesturePresets}
            onChangeHandPoses={onChangeHandTestPoses}
            onSavePreset={onSaveHandGesturePreset}
            onResetPreset={onResetHandGesturePreset}
          />
        </div>

        {/* Unboxed Action Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onProceedToAnimate}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <span>Proceed to Animate</span>
            <ArrowRight size={13} />
          </button>
          <button
            type="button"
            onClick={() => onSwitchToFacialMotions(false)}
            className={`py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Sparkles size={13} className="text-[#F3C454]" />
            <span>Facial Motions</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {subTabSwitcher}
      {/* Unboxed Primary Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!cachedInfo || boneNames.length === 0}
            onClick={handleAutoDetectSkeleton}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
          >
            <Wand2 size={12} />
            <span>Auto-Detect Skeleton</span>
          </button>
          <button
            type="button"
            onClick={handleResetTPose}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
          >
            <RotateCcw size={12} />
            <span>Reset T-Pose</span>
          </button>
          {onGroundCharacter && (
            <button
              type="button"
              onClick={onGroundCharacter}
              title="Ground character back to root base floor position (Y = 0)"
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
            >
              <ArrowDownToLine size={12} />
              <span>Ground</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onProceedToAnimate}
          className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
        >
          <span>Proceed to Animate</span>
          <ArrowRight size={12} />
        </button>
      </div>

      {/* Facial Rig Callout for Mixamo / Tripo / GLBs without face anchors */}
      {needsFacialPinsCallout && (
        <div className="p-3 rounded-2xl bg-[#2BB673]/12 border-2 border-[#2BB673]/50 space-y-2">
          <div className="flex items-start gap-2 text-xs text-slate-900 dark:text-[#EAF5EE]">
            <Sparkles size={15} className="text-[#2BB673] shrink-0 mt-0.5" />
            <div className="leading-snug">
              <strong>Body skeleton mapped.</strong> Set up eyes, teeth, tongue &amp; expression pins in Facial Rig before animating lip sync.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChangeRigSubTab('facial')}
            className={`w-full py-1.5 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Sparkles size={12} />
            <span>Set Up Facial Rig</span>
            <ArrowRight size={12} />
          </button>
        </div>
      )}

      {/* Guided Verification Strip Selector */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
        {(
          [
            ['A', '1 · Skeleton'],
            ['B', '2 · Limbs'],
            ['H', '3 · Hands'],
            ['C', '4 · Rest'],
          ] as const
        ).map(([stepId, label]) => (
          <button
            key={stepId}
            type="button"
            onClick={() => setActiveStep(stepId)}
            className={`py-1.5 px-1.5 rounded-lg text-[10px] font-black whitespace-nowrap shrink-0 transition-colors ${EMBOSSED_TAB_BASE} ${
              activeStep === stepId ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* STEP H: HAND & INDIVIDUAL FINGER GRIP TESTING */}
      {activeStep === 'H' && (
        <div className="space-y-3">
          {selectedAsset &&
            onChangeHandFixSide &&
            onZoomHand &&
            onResetHandCamera &&
            onToggleHandXray &&
            onToggleHandFixMode &&
            onChangeHandFixGizmoMode &&
            onSelectHandFixBone &&
            onAutoAlignHand &&
            onReweightHand &&
            onNudgeHandBone &&
            onMirrorHand &&
            onResetHand && (
              <HandRigFixPanel
                activeSide={handFixSide}
                handXrayMode={handXrayMode}
                handFixMode={handFixMode}
                handFixGizmoMode={handFixGizmoMode}
                selectedBoneName={handFixSelectedBone}
                calibration={effectiveRig.handRigCalibration}
                summary={handSummary}
                hasCustomAsset={Boolean(selectedAsset)}
                onChangeSide={onChangeHandFixSide}
                onZoomHand={onZoomHand}
                onResetCamera={onResetHandCamera}
                onToggleHandXray={onToggleHandXray}
                onToggleHandFixMode={onToggleHandFixMode}
                onChangeGizmoMode={onChangeHandFixGizmoMode}
                onSelectBone={onSelectHandFixBone}
                onAutoAlignAndReskin={onAutoAlignHand}
                onReweightHand={onReweightHand}
                onNudgeBone={onNudgeHandBone}
                onMirrorHand={onMirrorHand}
                onResetHand={onResetHand}
                onToggleExcludeFinger={onToggleExcludeFinger}
              />
            )}
          <div className="p-2.5 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
            <HandPoseControlsCard
              mode="rigTest"
              handPoses={handTestPoses}
              presetOverrides={effectiveRig.handGesturePresets}
              onChangeHandPoses={onChangeHandTestPoses}
              onSavePreset={onSaveHandGesturePreset}
              onResetPreset={onResetHandGesturePreset}
            />
          </div>
          <p className="text-[11px] text-[#41644D] dark:text-[#9CB8A5] px-1">
            Use <strong>Hand X-Ray</strong> above to inspect and align misaligned Tripo/Mixamo finger bones, then test gripping or curling each finger individually below.
          </p>
        </div>
      )}

      {/* STEP A: ARMATURE & BONE AUTO-DETECTION */}
      {activeStep === 'A' && (
        <div className="space-y-3">
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                Armature Auto-Detection
              </span>
              <span
                className={`text-[11px] font-black ${
                  skeletonHealth.tone === 'good'
                    ? 'text-[#15803D] dark:text-[#4ADE80]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }`}
              >
                {skeletonHealth.label}
              </span>
            </div>

            <div className="text-sm font-black text-slate-900 dark:text-white">
              {schemaInfo.schema}
            </div>
            <div className="text-[11px] text-[#41644D] dark:text-[#9CB8A5] tabular-nums">
              {boneNames.length} bones · {mappedRoleCount} mapped roles · {selectedAsset.animationClips.length} embedded clips
            </div>
            <p className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
              {schemaInfo.detail}
            </p>
          </div>

          {/* Floor Grounding Control */}
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                Floor Grounding
              </div>
              {onGroundCharacter && (
                <button
                  type="button"
                  onClick={onGroundCharacter}
                  title="Measure feet/base mesh and snap character flush onto the floor (Y = 0)"
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  <ArrowDownToLine size={11} />
                  <span>Ground to Floor</span>
                </button>
              )}
            </div>
            {(() => {
              const baseOffset = cachedInfo?.baseGroundOffset ?? 0;
              const groundDelta = Number((selectedAsset.groundOffset - baseOffset).toFixed(2));
              return (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#2D4B38] dark:text-[#DCE8DC]">
                    <span>Ground Height Offset</span>
                    <span className="font-mono tabular-nums text-[#41644D] dark:text-[#9CB8A5]">
                      {groundDelta > 0 ? '+' : ''}
                      {groundDelta.toFixed(2)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-1.2}
                    max={1.2}
                    step={0.01}
                    value={Math.max(-1.2, Math.min(1.2, groundDelta))}
                    onChange={(e) => {
                      const delta = Number(e.target.value);
                      void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
                        ...cur,
                        groundOffset: Number((baseOffset + delta).toFixed(3)),
                      }));
                    }}
                    aria-label="Ground Height Offset"
                    className="w-full accent-[#2BB673]"
                  />
                </div>
              );
            })()}
          </div>

          {/* Diagnostic Advisories */}
          {boneNames.length === 0 ? (
            <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-500" />
              <div>
                <strong>No rig bones detected.</strong> Export with a humanoid armature from Mixamo, Tripo, or Blender to bend limbs in Motion Maker.
              </div>
            </div>
          ) : selectedAsset.clipMap.idle &&
            effectiveRig.mode !== 'procedural' &&
            (selectedAsset.clipMap.idle === selectedAsset.clipMap.walk ||
              /walk|run|sprint|move/i.test(selectedAsset.clipMap.idle)) ? (
            <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-500" />
                <span>
                  <strong>Idle</strong> points to a walking clip (<code>{selectedAsset.clipMap.idle}</code>), causing walking in place.
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const nextMap = { ...selectedAsset.clipMap };
                    delete nextMap.idle;
                    void store.updateCustomAssetMeta({
                      ...selectedAsset,
                      clipMap: nextMap,
                      rigSettings: { ...effectiveRig, mode: 'auto' },
                    });
                    onChangeTestOverride(null);
                    onChangePreviewSlot('idle');
                    onFlashToast('Cleared walking clip from Idle');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#7C5CFF] text-white text-[11px] font-bold"
                >
                  Stand Still When Idle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void store.updateCustomAssetMeta({
                      ...selectedAsset,
                      clipMap: {},
                      rigSettings: { ...effectiveRig, mode: 'procedural' },
                    });
                    onChangeTestOverride(null);
                    onChangePreviewSlot('idle');
                    onFlashToast('Switched to Procedural Rig');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900/10 dark:bg-white/10 text-[11px] font-semibold"
                >
                  Use Procedural Rig
                </button>
              </div>
            </div>
          ) : allClipsStatic && effectiveRig.mode === 'clips' ? (
            <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-500" />
                <span>
                  Embedded clip keyframes appear static. Switch to Procedural Rig to animate limbs automatically.
                </span>
              </div>
              <button
                type="button"
                onClick={() => updateRig({ mode: 'procedural' })}
                className="px-2.5 py-1 rounded-lg bg-[#7C5CFF] text-white text-[11px] font-bold"
              >
                Use Procedural Rig
              </button>
            </div>
          ) : missingCoreRoles.length > 0 ? (
            <div className="rounded-2xl border-2 border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
              <div>
                Unmapped core limbs: <strong>{missingCoreRoles.join(', ')}</strong>.
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveStep('B');
                  onEnableSkeletonView();
                }}
                className="px-2.5 py-1 rounded-lg bg-[#F3C454] text-[#171C18] text-[11px] font-black"
              >
                Map Limbs in Step 2
              </button>
            </div>
          ) : null}

          {/* Embedded Clip Mapper (when GLB carries clips) */}
          {selectedAsset.animationClips.length > 0 && (
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                  Embedded GLB Clips
                </span>
                {Object.keys(selectedAsset.clipMap).length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      void store.updateCustomAssetMeta({
                        ...selectedAsset,
                        clipMap: {},
                        rigSettings: { ...effectiveRig, mode: 'procedural' },
                      });
                    }}
                    className="px-2 py-0.5 rounded-lg bg-[#F2545B]/15 text-[#F2545B] text-[10px] font-bold"
                  >
                    Clear All Clips
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      void store.updateCustomAssetMeta({
                        ...selectedAsset,
                        clipMap: autoMapAnimationClips(selectedAsset.animationClips),
                        rigSettings: { ...effectiveRig, mode: 'auto' },
                      });
                    }}
                    className="px-2 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[10px] font-black"
                  >
                    Auto-Map Clips
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {CLIP_SLOTS.map(({ slot, label }) => (
                  <div key={slot} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeTestOverride(null);
                        onChangePreviewSlot(slot);
                      }}
                      className={`w-16 shrink-0 px-2 py-1 rounded-lg text-left text-[10px] font-black ${
                        !testOverride && previewSlot === slot
                          ? 'bg-[#F3C454] text-[#171C18]'
                          : 'bg-[#E6F0E4] dark:bg-[#15251B] text-[#2D4B38] dark:text-[#DCE8DC]'
                      }`}
                    >
                      {label}
                    </button>
                    <select
                      value={selectedAsset.clipMap[slot] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value || undefined;
                        const nextMap = { ...selectedAsset.clipMap, [slot]: val };
                        if (!val) delete nextMap[slot];
                        void store.updateCustomAssetMeta({
                          ...selectedAsset,
                          clipMap: nextMap,
                        });
                        onChangeTestOverride(null);
                        onChangePreviewSlot(slot);
                      }}
                      className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white dark:bg-[#15251B] text-[11px] font-semibold border border-[#365B43]"
                    >
                      <option value="">None (Procedural / Standing)</option>
                      {selectedAsset.animationClips.map((c, idx) => {
                        const diag = cachedInfo?.clipDiagnostics[idx];
                        const suffix = diag
                          ? diag.hasMotion
                            ? ` (${diag.duration}s)`
                            : ' (static)'
                          : '';
                        return (
                          <option key={c} value={c}>
                            {c}
                            {suffix}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP B: QUICK LIMB AXIS & INVERSION CHECK */}
      {activeStep === 'B' && (
        <div className="space-y-3">
          {boneNames.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#41644D] dark:text-[#9CB8A5]">
              No bones detected in this GLB model.
            </div>
          ) : (
            <>
              {/* Quick Limb Test & Axis Orientation */}
              <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                    Limb Swing &amp; Inversion Check
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onEnableSkeletonView();
                      onChangeTestOverride((cur) =>
                        cur?.kind === 'limbCycle' ? null : { kind: 'limbCycle' }
                      );
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${EMBOSSED_TAB_BASE} ${
                      testOverride?.kind === 'limbCycle' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                    }`}
                  >
                    <Activity size={12} />
                    <span>{testOverride?.kind === 'limbCycle' ? 'Stop Limb Test' : 'Test All Limbs'}</span>
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-[#2D4B38] dark:text-[#B9D0BD]">
                    Limb Swing Axis
                  </label>
                  <select
                    value={effectiveRig.limbSwingAxis}
                    onChange={(e) => updateRig({ limbSwingAxis: e.target.value as RigSwingAxis })}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#15251B] text-xs font-semibold border border-[#365B43]"
                  >
                    {SWING_AXIS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effectiveRig.mirrorArmRelax}
                      onChange={(e) => updateRig({ mirrorArmRelax: e.target.checked })}
                      className="accent-[#F3C454] w-4 h-4"
                    />
                    <span>Mirror Arm Lower</span>
                  </label>

                  <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effectiveRig.mirrorLimbSwing}
                      onChange={(e) => updateRig({ mirrorLimbSwing: e.target.checked })}
                      className="accent-[#F3C454] w-4 h-4"
                    />
                    <span>Flip Right Axis</span>
                  </label>
                </div>
              </div>

              {/* Clicked 3D Bone Quick-Map Bar */}
              {manualBoneName && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#06B6D4]/12 border border-[#06B6D4]/35 text-xs">
                  <span className="font-semibold truncate">
                    3D Bone: <code className="font-black text-[#0E7490] dark:text-[#22D3EE]">{manualBoneName}</code>
                  </span>
                  <select
                    value=""
                    onChange={(e) => {
                      const role = e.target.value as RigBoneRole;
                      if (role) {
                        updateBoneRole(role, manualBoneName);
                        onFlashToast(`Mapped ${manualBoneName} → ${role}`);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-white dark:bg-[#15251B] text-[11px] font-bold border border-[#365B43]"
                  >
                    <option value="">Map to Role…</option>
                    {RIG_BONE_ROLES.map((r) => (
                      <option key={r.role} value={r.role}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Grouped Role Mapper + Per-Limb ± Invert & Test */}
              <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                <div className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
                  Click any bone dot in 3D to highlight it, <strong>Test</strong> to wiggle, or <strong>±</strong> to invert bend direction.
                </div>

                {(
                  [
                    ['core', 'Head & Torso'],
                    ['face', 'Face & Lip-Sync'],
                    ['arms', 'Arms'],
                    ['legs', 'Legs'],
                  ] as const
                ).map(([groupKey, groupTitle]) => (
                  <div key={groupKey} className="space-y-1.5">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#41644D] dark:text-[#9CB8A5]">
                      {groupTitle}
                    </div>
                    <div className="space-y-1.5">
                      {RIG_BONE_ROLES.filter((r) => r.group === groupKey).map(({ role, label }) => {
                        const assigned = effectiveRig.boneMap[role] ?? '';
                        const isTesting =
                          testOverride?.kind === 'role' && testOverride.role === role;
                        const isInverted = Boolean(effectiveRig.invertedRoles?.[role]);
                        return (
                          <div
                            key={role}
                            className={`flex items-center gap-1 p-1.5 rounded-xl border ${
                              isTesting
                                ? 'border-[#F3C454] bg-[#F3C454]/15'
                                : 'border-[#365B43]/70 bg-[#E6F0E4] dark:bg-[#15251B]'
                            }`}
                          >
                            <span className="w-24 shrink-0 text-[11px] font-bold truncate px-1">
                              {label}
                            </span>
                            <select
                              value={assigned}
                              onChange={(e) => updateBoneRole(role, e.target.value)}
                              className="flex-1 min-w-0 px-1.5 py-1 rounded-lg bg-white dark:bg-[#0F1C14] text-[11px] font-semibold border border-[#365B43]/60"
                            >
                              <option value="">Unassigned</option>
                              {boneNames.map((bn) => (
                                <option key={bn} value={bn}>
                                  {bn}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!assigned}
                              onClick={() => toggleInvertRole(role)}
                              title="Invert bend direction for this limb"
                              className={`px-1.5 py-1 rounded-lg text-[11px] font-black shrink-0 disabled:opacity-35 ${
                                isInverted
                                  ? 'bg-[#EF4444]/25 text-[#DC2626] dark:text-[#F87171]'
                                  : 'bg-black/10 dark:bg-white/10 text-slate-600 dark:text-[#B9D0BD]'
                              }`}
                            >
                              ±
                            </button>
                            <button
                              type="button"
                              disabled={!assigned}
                              onClick={() => {
                                onEnableSkeletonView();
                                onChangeTestOverride((cur) =>
                                  cur?.kind === 'role' && cur.role === role
                                    ? null
                                    : { kind: 'role', role }
                                );
                              }}
                              className={`px-2 py-1 rounded-lg text-[11px] font-black shrink-0 disabled:opacity-35 ${
                                isTesting
                                  ? 'bg-[#F3C454] text-[#171C18]'
                                  : 'bg-[#2BB673]/20 text-[#15803D] dark:text-[#4ADE80]'
                              }`}
                            >
                              {isTesting ? 'Stop' : 'Test'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Direct Bone Pose Tester */}
              <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                    Direct Bone Weight Tester
                  </span>
                  {testOverride?.kind === 'manualBone' && (
                    <button
                      type="button"
                      onClick={() => {
                        setManualAngles({ rx: 0, ry: 0, rz: 0 });
                        onChangeTestOverride(null);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-[#F3C454] text-[#171C18] text-[10px] font-black"
                    >
                      Exit Test
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    value={manualBoneName || boneNames[0] || ''}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      onSelectManualBone(nextName);
                      setManualAngles({ rx: 0, ry: 0, rz: 0 });
                      onEnableSkeletonView();
                      onChangeTestOverride({
                        kind: 'manualBone',
                        boneName: nextName,
                        rxDeg: 0,
                        ryDeg: 0,
                        rzDeg: 0,
                      });
                    }}
                    className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-white dark:bg-[#15251B] text-[11px] font-semibold border border-[#365B43]"
                  >
                    {boneNames.map((bn) => (
                      <option key={bn} value={bn}>
                        {bn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const targetBone = manualBoneName || boneNames[0];
                      setManualAngles({ rx: 0, ry: 0, rz: 0 });
                      if (targetBone) {
                        onChangeTestOverride({
                          kind: 'manualBone',
                          boneName: targetBone,
                          rxDeg: 0,
                          ryDeg: 0,
                          rzDeg: 0,
                        });
                      }
                    }}
                    className="px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold shrink-0"
                  >
                    Zero
                  </button>
                </div>

                <div className="space-y-1.5">
                  {(
                    [
                      ['rx', 'Rotate X'],
                      ['ry', 'Rotate Y'],
                      ['rz', 'Rotate Z'],
                    ] as const
                  ).map(([axis, label]) => (
                    <div key={axis} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] font-bold">
                        <span>{label}</span>
                        <span className="tabular-nums">{manualAngles[axis]}°</span>
                      </div>
                      <input
                        type="range"
                        min={-120}
                        max={120}
                        step={1}
                        value={manualAngles[axis]}
                        onChange={(e) => {
                          const targetBone = manualBoneName || boneNames[0];
                          if (!targetBone) return;
                          onSelectManualBone(targetBone);
                          const val = Number(e.target.value);
                          const next = { ...manualAngles, [axis]: val };
                          setManualAngles(next);
                          onEnableSkeletonView();
                          onChangeTestOverride({
                            kind: 'manualBone',
                            boneName: targetBone,
                            rxDeg: next.rx,
                            ryDeg: next.ry,
                            rzDeg: next.rz,
                          });
                        }}
                        className="w-full accent-[#06B6D4]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* STEP C: FORWARD FACING & ARM REST SPREAD */}
      {activeStep === 'C' && (
        <div className="space-y-3">
          {/* Forward Facing */}
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD] inline-flex items-center gap-1.5">
                <Compass size={13} className="text-[#F3C454]" />
                <span>Forward Facing</span>
              </span>
              <div className="flex items-center gap-1.5">
                {cachedInfo && (
                  <button
                    type="button"
                    onClick={() =>
                      updateRig({
                        facingOffsetDeg: cachedInfo.skeletonInfo.suggestedFacingOffsetDeg ?? 0,
                      })
                    }
                    className="px-2 py-0.5 rounded bg-[#F3C454] text-[#171C18] text-[10px] font-black"
                  >
                    Auto ({cachedInfo.skeletonInfo.suggestedFacingOffsetDeg ?? 0}°)
                  </button>
                )}
                <span className="text-xs font-black tabular-nums">{effectiveRig.facingOffsetDeg}°</span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {FACING_PRESETS.map((deg) => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => updateRig({ facingOffsetDeg: deg })}
                  className={`py-1.5 rounded-lg text-xs font-black tabular-nums ${
                    effectiveRig.facingOffsetDeg === deg
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#15251B] text-[#2D4B38] dark:text-[#DCE8DC]'
                  }`}
                >
                  {deg}°
                </button>
              ))}
            </div>
          </div>

          {/* Arm Rest Spread */}
          {boneNames.length > 0 && (
            <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD]">
                <SlidersHorizontal size={12} className="text-[#F3C454]" />
                <span>Arm Rest &amp; Stride Clearance</span>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span>Base Arm Lower</span>
                  <span className="tabular-nums">{Math.round(effectiveRig.armRelaxAngle)}°</span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={95}
                  step={1}
                  value={effectiveRig.armRelaxAngle}
                  onChange={(e) => updateRig({ armRelaxAngle: Number(e.target.value) })}
                  className="w-full accent-[#F3C454]"
                />
                <div className="text-[10px] text-[#41644D] dark:text-[#9CB8A5]">
                  Lowers T-pose arms down toward the sides
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Idle Arm Spread</span>
                  <div className="flex items-center gap-2">
                    {Math.abs(effectiveRig.idleArmSpreadAngle ?? 0) >= 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const prevIdle = effectiveRig.idleArmSpreadAngle ?? 0;
                          const prevWalk = effectiveRig.armSpreadAngle ?? 0;
                          const synced = Math.abs(prevWalk - prevIdle) < 0.5;
                          updateRig(
                            synced
                              ? { idleArmSpreadAngle: 0, armSpreadAngle: 0 }
                              : { idleArmSpreadAngle: 0 }
                          );
                        }}
                        className="text-[10px] font-black text-[#B87D14] dark:text-[#F3C454] hover:underline"
                      >
                        Reset
                      </button>
                    )}
                    <span className="tabular-nums">
                      {(effectiveRig.idleArmSpreadAngle ?? 0) > 0 ? '+' : ''}
                      {Math.round(effectiveRig.idleArmSpreadAngle ?? 0)}°
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={-65}
                  max={45}
                  step={1}
                  value={effectiveRig.idleArmSpreadAngle ?? 0}
                  onChange={(e) => {
                    const nextVal = Number(e.target.value);
                    const prevIdle = effectiveRig.idleArmSpreadAngle ?? 0;
                    const prevWalk = effectiveRig.armSpreadAngle ?? 0;
                    const shouldSyncWalk =
                      Math.abs(prevWalk) < 0.25 || Math.abs(prevWalk - prevIdle) < 0.5;
                    onChangeTestOverride(null);
                    onChangePreviewSlot('idle');
                    updateRig(
                      shouldSyncWalk
                        ? { idleArmSpreadAngle: nextVal, armSpreadAngle: nextVal }
                        : { idleArmSpreadAngle: nextVal }
                    );
                  }}
                  className="w-full accent-[#F3C454]"
                />
              </div>

              {(() => {
                const rawWalkSpread = effectiveRig.armSpreadAngle ?? 0;
                const rawIdleSpread = effectiveRig.idleArmSpreadAngle ?? 0;
                const effectiveWalkSpread =
                  Math.abs(rawWalkSpread) < 0.25 ? rawIdleSpread : rawWalkSpread;
                return (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>Walk / Action Arm Spread</span>
                      <div className="flex items-center gap-2">
                        {Math.abs(effectiveWalkSpread) >= 1 && (
                          <button
                            type="button"
                            onClick={() => updateRig({ armSpreadAngle: 0 })}
                            className="text-[10px] font-black text-[#B87D14] dark:text-[#F3C454] hover:underline"
                          >
                            Reset
                          </button>
                        )}
                        <span className="tabular-nums">
                          {effectiveWalkSpread > 0 ? '+' : ''}
                          {Math.round(effectiveWalkSpread)}°
                        </span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={55}
                      step={1}
                      value={Math.max(-25, Math.min(55, effectiveWalkSpread))}
                      onChange={(e) => {
                        if (previewSlot === 'idle') {
                          onChangeTestOverride(null);
                          onChangePreviewSlot('walk');
                        }
                        updateRig({ armSpreadAngle: Number(e.target.value) });
                      }}
                      className="w-full accent-[#F3C454]"
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {/* Animation Driver & Playback Speed */}
          <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD] inline-flex items-center gap-1.5">
              <Bone size={12} className="text-[#F3C454]" />
              <span>Animation Driver</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['auto', 'Auto'],
                  ['procedural', 'Procedural'],
                  ['clips', 'GLB Clips'],
                ] as [RigAnimationMode, string][]
              ).map(([mode, title]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateRig({ mode })}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-colors ${
                    effectiveRig.mode === mode
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'bg-[#E6F0E4] dark:bg-[#15251B] text-[#2D4B38] dark:text-[#DCE8DC]'
                  }`}
                >
                  {title}
                </button>
              ))}
            </div>

            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-xs font-bold">
                <span>Playback Speed</span>
                <span className="tabular-nums">{selectedAsset.animSpeed.toFixed(1)}×</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.1}
                value={selectedAsset.animSpeed}
                onChange={(e) =>
                  void store.updateCustomAssetMeta({
                    ...selectedAsset,
                    animSpeed: Number(e.target.value),
                  })
                }
                className="w-full accent-[#F3C454]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
