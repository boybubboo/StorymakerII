import React, { useState } from 'react';
import {
  Armchair,
  ArrowDownToLine,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Footprints,
  Hand,
  Lock,
  MessageSquare,
  Move,
  Music,
  Palette,
  Plus,
  Repeat,
  RotateCcw,
  Route,
  Sparkles,
  Trash2,
  Unlock,
  User,
} from 'lucide-react';
import {
  createDefaultLivingLife,
  type AudioClipMeta,
  type CustomClipSlot,
  type StoryAttachJoint,
  type StoryCollisionTriggerRule,
  type StoryHandPose,
  type StoryLivingLifeSettings,
  type StoryMotionChainStep,
  type StoryPbrChannelPreview,
  type StoryPbrMaterialSlot,
  type StoryPuppetJointPose,
  type StoryPuppetPartId,
  type StorySceneItem,
  type StorySceneState,
  type StorySecondaryMotionSettings,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  clampNum,
  DEFAULT_HAND_POSE,
  EMPTY_PUPPET_JOINT_POSE,
  estimateDialogueDurationSec,
  resolveMotionChainSpans,
  STORY_EXPRESSION_PRESETS,
  STORY_HAND_GESTURE_PRESETS,
  STORY_PUPPET_PARTS,
} from '../storyHelpers';
import { getActiveTargetLayer } from '../storyLayerCurveHelpers';
import {
  normalizeStoryHandGripValue,
  StoryHandGripControllerCard,
} from './StoryHandGripControllerCard';
import { StoryRightFxSection } from './StoryRightFxSection';
import { StoryRightObjectSection } from './StoryRightObjectSection';
import {
  MOTION_SLOTS,
  SliderNumericPair,
  Vec3Inputs,
} from './StoryRightShared';
import { StoryRightTexturePanel } from './StoryRightTexturePanel';

interface StoryRightSceneItemSectionProps {
  sceneState: StorySceneState;
  sceneItem: StorySceneItem;
  playhead?: number;
  characters: StorySceneItem[];
  nonAudioTargets: StorySceneItem[];
  audioClips: AudioClipMeta[];
  smoothStrength: number;
  onChangeSmoothStrength: (next: number) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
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
  onJumpToTime?: (tNorm: number) => void;
  onSelectCharacterExpression?: (charId: string, expressionId: string) => void;
  onResetFaceToNeutral?: (charId: string) => void;
  onSelectPuppetPart: (part: StoryPuppetPartId | null) => void;
  onUpdatePuppetJoint?: (
    itemId: string,
    part: StoryPuppetPartId,
    patch: Partial<StoryPuppetJointPose>,
    mirrorToOpposite?: boolean
  ) => void;
  onResetPuppetJoint?: (itemId: string, part: StoryPuppetPartId) => void;
  onUpdateHandPose?: (
    charId: string,
    side: 'left' | 'right',
    pose: Partial<StoryHandPose>,
    mirrorOpposite?: boolean,
    options?: { forceKey?: boolean; ignoreSymmetry?: boolean }
  ) => void;
  onBakePropPhysics: (itemId: string) => void;
  onSmoothItemPath: (itemId: string, strength: number) => void;
  onDropItemToSurface?: (itemId: string) => void;
  onQuickWalkToTarget?: (charId: string, targetId: string) => void;
  onQuickSitOnProp?: (charId: string, propId: string, faceTargetId?: string | null) => void;
  onQuickConverseOverlay?: (charId: string, listenerId: string) => void;
  onOpenPinPathPlanner?: (charId: string, targetPropId?: string | null) => void;
  onUpdateMotionStep?: (
    itemId: string,
    stepId: string,
    patch: Partial<StoryMotionChainStep>
  ) => void;
  inspectItemPbrChannels?: (itemId: string) => StoryPbrChannelPreview[];
  inspectItemPbrMaterials?: (itemId: string) => StoryPbrMaterialSlot[];
}

export const StoryRightSceneItemSection: React.FC<StoryRightSceneItemSectionProps> = ({
  sceneState,
  sceneItem,
  playhead = 0,
  characters,
  nonAudioTargets,
  audioClips,
  smoothStrength,
  onChangeSmoothStrength,
  onUpdateSceneItem,
  onKeyAttachObject,
  onDetachObjectAtPlayhead,
  onUpdateAttachmentOffset,
  onDeleteAttachmentKey,
  onKeyItemTransform,
  onJumpToTime,
  onSelectCharacterExpression,
  onResetFaceToNeutral,
  onSelectPuppetPart,
  onUpdatePuppetJoint,
  onResetPuppetJoint,
  onUpdateHandPose,
  onUpdateMotionStep,
  onBakePropPhysics,
  onSmoothItemPath,
  onDropItemToSurface,
  onQuickWalkToTarget,
  onQuickSitOnProp,
  onQuickConverseOverlay,
  onOpenPinPathPlanner,
  inspectItemPbrChannels,
  inspectItemPbrMaterials,
}) => {
  const [inspectorTab, setInspectorTab] = useState<'properties' | 'texture'>('properties');
  const [activeLimbTab, setActiveLimbTab] = useState<'arms' | 'torso' | 'legs' | 'all'>('arms');
  const [selectedPuppetPartId, setSelectedPuppetPartId] = useState<StoryPuppetPartId>('leftArm');
  const [bodyRigCollapsed, setBodyRigCollapsed] = useState(false);
  const [lockPoseFeedback, setLockPoseFeedback] = useState<string | null>(null);
  const [newRuleTargetId, setNewRuleTargetId] = useState('');
  const [newRuleActionKind, setNewRuleActionKind] = useState<'motion' | 'expression' | 'sound'>('expression');
  const [newRuleMotionSlot, setNewRuleMotionSlot] = useState<CustomClipSlot>('jump');
  const [newRuleExpressionId, setNewRuleExpressionId] = useState('surprised');
  const [newRuleAudioId, setNewRuleAudioId] = useState('');
  const [blockTargetId, setBlockTargetId] = useState('');
  const [faceTargetId, setFaceTargetId] = useState('');

  if (sceneItem.kind === 'fx') {
    return (
      <StoryRightFxSection
        sceneState={sceneState}
        sceneItem={sceneItem}
        playhead={playhead}
        onUpdateSceneItem={onUpdateSceneItem}
        onDropItemToSurface={onDropItemToSurface}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Top Tab Bar: Properties vs Texture */}
      {sceneItem.kind !== 'audio' && (
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0B1710] border border-[#365B43]">
          <button
            type="button"
            onClick={() => setInspectorTab('properties')}
            className={`py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-colors ${
              inspectorTab === 'properties'
                ? 'bg-[#2BB673] text-[#07140C]'
                : 'text-[#9CB0A3] hover:text-white'
            }`}
          >
            Properties
          </button>
          <button
            type="button"
            onClick={() => setInspectorTab('texture')}
            className={`py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider inline-flex items-center justify-center gap-1 transition-colors ${
              inspectorTab === 'texture'
                ? 'bg-[#F3C454] text-[#07140C]'
                : 'text-[#9CB0A3] hover:text-white'
            }`}
          >
            <Palette size={12} />
            <span>Texture</span>
          </button>
        </div>
      )}

      {sceneItem.kind !== 'audio' && inspectorTab === 'texture' ? (
        <StoryRightTexturePanel
          sceneItem={sceneItem}
          inspectItemPbrChannels={inspectItemPbrChannels}
          inspectItemPbrMaterials={inspectItemPbrMaterials}
          onUpdateSceneItem={onUpdateSceneItem}
        />
      ) : sceneItem.kind === 'object' ? (
        <StoryRightObjectSection
          sceneState={sceneState}
          sceneItem={sceneItem}
          playhead={playhead}
          characters={characters}
          nonAudioTargets={nonAudioTargets}
          audioClips={audioClips}
          smoothStrength={smoothStrength}
          onChangeSmoothStrength={onChangeSmoothStrength}
          onUpdateSceneItem={onUpdateSceneItem}
          onKeyAttachObject={onKeyAttachObject}
          onDetachObjectAtPlayhead={onDetachObjectAtPlayhead}
          onUpdateAttachmentOffset={onUpdateAttachmentOffset}
          onDeleteAttachmentKey={onDeleteAttachmentKey}
          onKeyItemTransform={onKeyItemTransform}
          onJumpToTime={onJumpToTime}
          onUpdateHandPose={onUpdateHandPose}
          onBakePropPhysics={onBakePropPhysics}
          onSmoothItemPath={onSmoothItemPath}
          onDropItemToSurface={onDropItemToSurface}
        />
      ) : (
        <>
      {/* Name + Eye + Lock */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={sceneItem.name}
            onChange={(e) => onUpdateSceneItem(sceneItem.id, { name: e.target.value })}
            className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none py-0.5"
          />
          <button
            type="button"
            onClick={() => onUpdateSceneItem(sceneItem.id, { visible: !sceneItem.visible })}
            title={sceneItem.visible ? 'Hide' : 'Show'}
            className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454]"
          >
            {sceneItem.visible ? <Eye size={12} /> : <EyeOff size={12} />}
          </button>
          <button
            type="button"
            onClick={() => onUpdateSceneItem(sceneItem.id, { locked: !sceneItem.locked })}
            title={sceneItem.locked ? 'Unlock' : 'Lock'}
            className={`p-1.5 rounded-lg border border-[#365B43] ${
              sceneItem.locked
                ? 'bg-[#3C2C0E] text-[#F3C454]'
                : 'bg-[#15251B] text-[#9CB0A3]'
            }`}
          >
            {sceneItem.locked ? <Lock size={12} /> : <Unlock size={12} />}
          </button>
        </div>

        {sceneItem.kind !== 'audio' && (
          <div className="space-y-2.5">
            <Vec3Inputs
              label="Position"
              value={sceneItem.position}
              step={0.1}
              onPlaceAtCenter={() =>
                onUpdateSceneItem(sceneItem.id, { position: [0, 0, 0] })
              }
              onSnapToGround={() =>
                onDropItemToSurface
                  ? onDropItemToSurface(sceneItem.id)
                  : onUpdateSceneItem(sceneItem.id, {
                      position: [sceneItem.position[0], 0, sceneItem.position[2]],
                    })
              }
              onChange={(position) => onUpdateSceneItem(sceneItem.id, { position })}
            />
            <Vec3Inputs
              label="Rotation (Deg)"
              value={sceneItem.rotationDeg}
              step={5}
              onChange={(rotationDeg) => onUpdateSceneItem(sceneItem.id, { rotationDeg })}
            />
            <Vec3Inputs
              label="Scale"
              value={sceneItem.scale}
              step={0.05}
              min={0.05}
              max={10}
              onChange={(scale) => onUpdateSceneItem(sceneItem.id, { scale })}
            />
          </div>
        )}
      </div>

      {/* Quick Blocking Actions (Drop Flush / Walk To / Sit On Prop / Converse Overlay) */}
      {sceneItem.kind !== 'audio' && (onDropItemToSurface || onQuickWalkToTarget) && (() => {
        const otherTargets = nonAudioTargets.filter((t) => t.id !== sceneItem.id);
        const resolvedBlockId =
          blockTargetId && otherTargets.some((t) => t.id === blockTargetId)
            ? blockTargetId
            : otherTargets[0]?.id ?? '';
        const otherChars = characters.filter((c) => c.id !== sceneItem.id);
        const resolvedFaceId =
          faceTargetId && (faceTargetId === 'camera' || otherTargets.some((t) => t.id === faceTargetId))
            ? faceTargetId
            : otherChars[0]?.id ?? '';

        return (
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                <Footprints size={12} />
                <span>Quick Blocking</span>
              </div>
              {onDropItemToSurface && (
                <button
                  type="button"
                  onClick={() => onDropItemToSurface(sceneItem.id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  title="Drop vertically to rest flush on terrain or prop below"
                >
                  <ArrowDownToLine size={10} />
                  <span>Drop to Surface</span>
                </button>
              )}
            </div>

            {sceneItem.kind === 'character' && otherTargets.length > 0 && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="space-y-0.5 text-[10px] font-bold">
                    <span className="text-slate-600 dark:text-[#9CB0A3]">Target Prop / Cast</span>
                    <select
                      value={resolvedBlockId}
                      onChange={(e) => setBlockTargetId(e.target.value)}
                      className="w-full px-1.5 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
                    >
                      {otherTargets.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-0.5 text-[10px] font-bold">
                    <span className="text-slate-600 dark:text-[#9CB0A3]">Face / Listen To</span>
                    <select
                      value={resolvedFaceId}
                      onChange={(e) => setFaceTargetId(e.target.value)}
                      className="w-full px-1.5 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
                    >
                      <option value="">Target Front</option>
                      <option value="camera">Active Camera</option>
                      {otherTargets.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {onQuickWalkToTarget && (
                    <button
                      type="button"
                      disabled={!resolvedBlockId}
                      onClick={() => onQuickWalkToTarget(sceneItem.id, resolvedBlockId)}
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                      title="Key smooth walk from current playhead to stop in front of target"
                    >
                      <Footprints size={11} />
                      <span>Walk Here</span>
                    </button>
                  )}
                  {onQuickSitOnProp && (
                    <button
                      type="button"
                      disabled={!resolvedBlockId}
                      onClick={() =>
                        onQuickSitOnProp(
                          sceneItem.id,
                          resolvedBlockId,
                          resolvedFaceId || null
                        )
                      }
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                      title="Perch seated on top surface of target rock or fallen trunk"
                    >
                      <Armchair size={11} />
                      <span>Sit On</span>
                    </button>
                  )}
                  {onQuickConverseOverlay && (
                    <button
                      type="button"
                      disabled={!(resolvedFaceId || resolvedBlockId)}
                      onClick={() =>
                        onQuickConverseOverlay(
                          sceneItem.id,
                          resolvedFaceId || resolvedBlockId
                        )
                      }
                      className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                      title="Add upper-body talk gestures while staying seated or standing"
                    >
                      <MessageSquare size={11} />
                      <span>Talk</span>
                    </button>
                  )}
                </div>

                {onOpenPinPathPlanner && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenPinPathPlanner(sceneItem.id, resolvedBlockId || null)
                    }
                    className={`w-full py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    title="Open Contact Pinning & Path Blocking (Green character cross -> Red log cross)"
                  >
                    <Route size={12} />
                    <span>Contact Pin &amp; Path (Walk → Sit on Mark)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Character Motion & Appearance */}
      {sceneItem.kind === 'character' && (
        <>
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-[10px] font-bold">
                <span className="text-slate-600 dark:text-[#9CB0A3]">Active Motion</span>
                <select
                  value={sceneItem.animSlot}
                  onChange={(e) =>
                    onUpdateSceneItem(sceneItem.id, {
                      animSlot: e.target.value as CustomClipSlot,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                >
                  {MOTION_SLOTS.map((m) => (
                    <option key={m.slot} value={m.slot}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-[10px] font-bold">
                <span className="text-slate-600 dark:text-[#9CB0A3]">Expression</span>
                <select
                  value={sceneItem.expressionId ?? 'neutral'}
                  onChange={(e) => {
                    const nextExp = e.target.value;
                    if (nextExp === 'neutral' && onResetFaceToNeutral) {
                      onResetFaceToNeutral(sceneItem.id);
                    } else if (onSelectCharacterExpression) {
                      onSelectCharacterExpression(sceneItem.id, nextExp);
                    } else {
                      onUpdateSceneItem(sceneItem.id, {
                        expressionId: nextExp,
                        visemeId: 'rest',
                        faceParams: undefined,
                      });
                    }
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
            </div>

            <SliderNumericPair
              label="Playback Speed"
              value={sceneItem.animSpeed}
              min={0.25}
              max={2.5}
              step={0.05}
              unit="x"
              onChange={(animSpeed) => onUpdateSceneItem(sceneItem.id, { animSpeed })}
            />

            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateSceneItem(sceneItem.id, { animMirror: !sceneItem.animMirror })
                }
                className={`flex-1 py-1.5 rounded-lg text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                  sceneItem.animMirror ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                <FlipHorizontal2 size={11} />
                <span>Mirror</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onResetFaceToNeutral) {
                    onResetFaceToNeutral(sceneItem.id);
                  } else {
                    onUpdateSceneItem(sceneItem.id, {
                      expressionId: 'neutral',
                      visemeId: 'rest',
                      faceParams: undefined,
                      faceHeadPose: undefined,
                    });
                  }
                }}
                title="Close mouth and reset expression, visemes, and face overrides to Neutral"
                className={`flex-1 py-1.5 rounded-lg text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:border-[#F3C454]`}
              >
                <RotateCcw size={11} />
                <span>Neutral Face</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBodyRigCollapsed(false);
                  setActiveLimbTab('torso');
                  setSelectedPuppetPartId('head');
                }}
                className={`flex-1 py-1.5 rounded-lg text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                title="Open and focus the Body & Limb puppet controls below"
              >
                <Move size={11} />
                <span>Pose Limbs</span>
              </button>
            </div>

            {/* Default Resting Eyelids (Upper & Lower) */}
            {(() => {
              const defFace = sceneItem.defaultFaceParams ?? {};
              const upperLid = defFace.upperLidOpen ?? 1;
              const lowerLid = defFace.lowerLidOpen ?? 1;
              const isCustomized =
                Math.abs(upperLid - 1) > 0.01 || Math.abs(lowerLid - 1) > 0.01;
              const updateDefaultLids = (patch: {
                upperLidOpen?: number;
                lowerLidOpen?: number;
              }) => {
                const nextDefault = {
                  ...(sceneItem.defaultFaceParams ?? {}),
                  ...patch,
                };
                // Clear any unkeyed eyelid override on item.faceParams so the default slider updates live immediately
                const nextFaceParams = sceneItem.faceParams
                  ? { ...sceneItem.faceParams }
                  : undefined;
                if (nextFaceParams) {
                  if ('upperLidOpen' in patch) delete nextFaceParams.upperLidOpen;
                  if ('lowerLidOpen' in patch) delete nextFaceParams.lowerLidOpen;
                }
                onUpdateSceneItem(sceneItem.id, {
                  defaultFaceParams: nextDefault,
                  ...(nextFaceParams
                    ? {
                        faceParams:
                          Object.keys(nextFaceParams).length > 0
                            ? nextFaceParams
                            : undefined,
                      }
                    : {}),
                });
              };
              return (
                <div className="pt-2 border-t border-[#365B43]/50 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                      Default Eyelids
                    </span>
                    {isCustomized && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextDefault = { ...(sceneItem.defaultFaceParams ?? {}) };
                          delete nextDefault.upperLidOpen;
                          delete nextDefault.lowerLidOpen;
                          onUpdateSceneItem(sceneItem.id, {
                            defaultFaceParams:
                              Object.keys(nextDefault).length > 0
                                ? nextDefault
                                : undefined,
                          });
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3] hover:text-[#F3C454]"
                        title="Reset resting eyelids back to default (1.00)"
                      >
                        <RotateCcw size={10} />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <SliderNumericPair
                      label="Upper Eyelid"
                      value={upperLid}
                      min={0}
                      max={1.5}
                      step={0.02}
                      onChange={(val) =>
                        updateDefaultLids({ upperLidOpen: Number(val.toFixed(2)) })
                      }
                    />
                    <SliderNumericPair
                      label="Lower Eyelid"
                      value={lowerLid}
                      min={0}
                      max={1.5}
                      step={0.02}
                      onChange={(val) =>
                        updateDefaultLids({ lowerLidOpen: Number(val.toFixed(2)) })
                      }
                    />
                    <div className="flex items-center justify-between text-[9px] font-semibold text-slate-500 dark:text-[#7E9988]">
                      <span>0.0 Closed / Raised</span>
                      <span>1.0 Neutral</span>
                      <span>1.5 Wide</span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Full Body Part & Limb Puppet Rig (Direct Body Controls & Seated Lap Positioning) */}
          {(() => {
            const activeLayer = getActiveTargetLayer(sceneItem);
            const partDef =
              STORY_PUPPET_PARTS.find((p) => p.id === selectedPuppetPartId) ??
              STORY_PUPPET_PARTS[0];
            const jointPose: StoryPuppetJointPose =
              activeLayer?.puppetPose?.[partDef.id] ?? EMPTY_PUPPET_JOINT_POSE;
            const clamped = sceneItem.puppetClamp ?? true;
            const rxBounds = clamped ? partDef.limitsDeg.rx : ([-180, 180] as [number, number]);
            const ryBounds = clamped ? partDef.limitsDeg.ry : ([-180, 180] as [number, number]);
            const rzBounds = clamped ? partDef.limitsDeg.rz : ([-180, 180] as [number, number]);

            const hasJointEdits = (id: StoryPuppetPartId) => {
              const p = activeLayer?.puppetPose?.[id];
              if (!p) return false;
              return (
                Math.abs(p.rxDeg ?? 0) > 0.05 ||
                Math.abs(p.ryDeg ?? 0) > 0.05 ||
                Math.abs(p.rzDeg ?? 0) > 0.05 ||
                Math.abs(p.offsetX ?? 0) > 0.005 ||
                Math.abs(p.offsetY ?? 0) > 0.005 ||
                Math.abs(p.offsetZ ?? 0) > 0.005
              );
            };

            const limbPartsByTab = {
              arms: STORY_PUPPET_PARTS.filter((p) =>
                [
                  'leftShoulder',
                  'rightShoulder',
                  'leftArm',
                  'rightArm',
                  'leftLowerArm',
                  'rightLowerArm',
                  'leftHand',
                  'rightHand',
                ].includes(p.id)
              ),
              torso: STORY_PUPPET_PARTS.filter((p) =>
                ['head', 'neck', 'chest', 'torso', 'hips'].includes(p.id)
              ),
              legs: STORY_PUPPET_PARTS.filter((p) =>
                ['leftLeg', 'rightLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot'].includes(p.id)
              ),
              all: STORY_PUPPET_PARTS,
            };

            const visibleParts = limbPartsByTab[activeLimbTab] ?? STORY_PUPPET_PARTS;

            // 1-Click Seated & Posing Helpers
            const applyQuickLimbPreset = (
              presetKey: 'handsToLap' | 'handsOnKnees' | 'foldedHands' | 'recline' | 'upright' | 'resetAll'
            ) => {
              if (presetKey === 'resetAll') {
                if (onResetPuppetJoint) {
                  for (const p of STORY_PUPPET_PARTS) {
                    onResetPuppetJoint(sceneItem.id, p.id);
                  }
                }
                return;
              }

              if (!onUpdatePuppetJoint) return;

              if (presetKey === 'handsToLap') {
                onUpdatePuppetJoint(sceneItem.id, 'leftArm', { rxDeg: 28, ryDeg: 12, rzDeg: -10, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightArm', { rxDeg: 28, ryDeg: -12, rzDeg: 10, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'leftLowerArm', { rxDeg: 52, ryDeg: -16, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightLowerArm', { rxDeg: 52, ryDeg: 16, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'leftHand', { rxDeg: 14, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightHand', { rxDeg: 14, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                if (onUpdateHandPose) {
                  onUpdateHandPose(sceneItem.id, 'left', { preset: 'relaxed', fingerBend: 0.22, thumbBend: 0.2, wristBendDeg: 0 }, false);
                  onUpdateHandPose(sceneItem.id, 'right', { preset: 'relaxed', fingerBend: 0.22, thumbBend: 0.2, wristBendDeg: 0 }, false);
                }
                setSelectedPuppetPartId('leftHand');
              } else if (presetKey === 'handsOnKnees') {
                onUpdatePuppetJoint(sceneItem.id, 'leftArm', { rxDeg: 38, ryDeg: 8, rzDeg: -6, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightArm', { rxDeg: 38, ryDeg: -8, rzDeg: 6, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'leftLowerArm', { rxDeg: 42, ryDeg: -8, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightLowerArm', { rxDeg: 42, ryDeg: 8, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'leftHand', { rxDeg: 8, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightHand', { rxDeg: 8, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                if (onUpdateHandPose) {
                  onUpdateHandPose(sceneItem.id, 'left', { preset: 'open', fingerBend: 0.08, thumbBend: 0.1, wristBendDeg: 0 }, false);
                  onUpdateHandPose(sceneItem.id, 'right', { preset: 'open', fingerBend: 0.08, thumbBend: 0.1, wristBendDeg: 0 }, false);
                }
                setSelectedPuppetPartId('leftHand');
              } else if (presetKey === 'foldedHands') {
                onUpdatePuppetJoint(sceneItem.id, 'leftArm', { rxDeg: 34, ryDeg: 24, rzDeg: -12, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightArm', { rxDeg: 34, ryDeg: -24, rzDeg: 12, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'leftLowerArm', { rxDeg: 68, ryDeg: -22, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightLowerArm', { rxDeg: 68, ryDeg: 22, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'leftHand', { rxDeg: 18, ryDeg: -10, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'rightHand', { rxDeg: 18, ryDeg: 10, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 });
                if (onUpdateHandPose) {
                  onUpdateHandPose(sceneItem.id, 'left', { preset: 'relaxed', fingerBend: 0.35, thumbBend: 0.3 }, false);
                  onUpdateHandPose(sceneItem.id, 'right', { preset: 'relaxed', fingerBend: 0.35, thumbBend: 0.3 }, false);
                }
                setSelectedPuppetPartId('leftHand');
              } else if (presetKey === 'recline') {
                onUpdatePuppetJoint(sceneItem.id, 'torso', { rxDeg: -14, ryDeg: 0, rzDeg: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'chest', { rxDeg: -6, ryDeg: 0, rzDeg: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'head', { rxDeg: 8, ryDeg: 0, rzDeg: 0 });
                setSelectedPuppetPartId('torso');
              } else if (presetKey === 'upright') {
                onUpdatePuppetJoint(sceneItem.id, 'torso', { rxDeg: 4, ryDeg: 0, rzDeg: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'chest', { rxDeg: 6, ryDeg: 0, rzDeg: 0 });
                onUpdatePuppetJoint(sceneItem.id, 'head', { rxDeg: -2, ryDeg: 0, rzDeg: 0 });
                setSelectedPuppetPartId('torso');
              }
            };

            const side: 'left' | 'right' | null =
              partDef.id === 'leftHand' ? 'left' : partDef.id === 'rightHand' ? 'right' : null;
            const handSource = activeLayer?.handPoses ?? sceneItem.handPoses;
            const currentHandPose: StoryHandPose =
              side === 'left'
                ? (handSource?.left ?? DEFAULT_HAND_POSE)
                : side === 'right'
                ? (handSource?.right ?? DEFAULT_HAND_POSE)
                : DEFAULT_HAND_POSE;

            return (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <User size={13} className="text-[#365B43] dark:text-[#F3C454]" />
                    <div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white leading-tight">
                        Body & Limb Rig
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3]">
                        {sceneItem.name} · Direct Joint & Lap Control
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setBodyRigCollapsed(!bodyRigCollapsed)}
                      className="p-1 rounded-lg text-slate-600 dark:text-[#9CB0A3] hover:text-[#F3C454] transition-colors"
                      title={bodyRigCollapsed ? 'Expand body controls' : 'Collapse body controls'}
                    >
                      {bodyRigCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                    </button>
                  </div>
                </div>

                {!bodyRigCollapsed && (
                  <>
                    {/* 1-Click Seated & Lap Presets */}
                    <div className="p-2 rounded-xl bg-[#E6F0E4]/80 dark:bg-[#15251B]/90 border border-[#365B43]/70 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC]">
                        <span className="flex items-center gap-1">
                          <Hand size={11} className="text-[#365B43] dark:text-[#F3C454]" />
                          <span>Seated Lap & Posture Presets</span>
                        </span>
                        <span className="text-[9px] font-normal text-slate-500 dark:text-[#8FA797]">1-Click</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        <button
                          type="button"
                          onClick={() => applyQuickLimbPreset('handsToLap')}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN} hover:border-[#F3C454]`}
                          title="Angles arms and wrists to place both hands flat & relaxed on the character's lap/thighs"
                        >
                          Hands to Lap
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickLimbPreset('handsOnKnees')}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:border-[#F3C454]`}
                          title="Rest hands forward on knees with open palms"
                        >
                          On Knees
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickLimbPreset('foldedHands')}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:border-[#F3C454]`}
                          title="Folds/clasps hands together resting in lap"
                        >
                          Folded Hands
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickLimbPreset('recline')}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:border-[#F3C454]`}
                          title="Tilt torso back for a relaxed seated recline"
                        >
                          Recline Spine
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickLimbPreset('upright')}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:border-[#F3C454]`}
                          title="Straighten spine & chest upright"
                        >
                          Sit Upright
                        </button>
                        <button
                          type="button"
                          onClick={() => applyQuickLimbPreset('resetAll')}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} hover:border-rose-400 text-rose-700 dark:text-rose-300`}
                          title="Clear all manual puppet joint overrides back to animation clip motion"
                        >
                          Reset Limbs
                        </button>
                      </div>

                      {/* Lock Pose to Current Timeline Clip */}
                      <div className="pt-1.5 border-t border-[#365B43]/50">
                        <button
                          type="button"
                          onClick={() => {
                            const chain = sceneItem.motionChain ?? [];
                            const spans = resolveMotionChainSpans(chain);
                            const activeSpan =
                              spans.find(
                                (s) =>
                                  playhead >= s.startTime &&
                                  playhead <= s.startTime + s.durationNorm
                              ) ?? spans[0];
                            const curPuppet = activeLayer?.puppetPose
                              ? { ...activeLayer.puppetPose }
                              : {};
                            const curHands = activeLayer?.handPoses
                              ? { ...activeLayer.handPoses }
                              : sceneItem.handPoses;

                            if (activeSpan && onUpdateMotionStep) {
                              onUpdateMotionStep(sceneItem.id, activeSpan.step.id, {
                                puppetPose: curPuppet,
                                mixControl: {
                                  ...(activeSpan.step.mixControl ?? {}),
                                  handPoses: curHands ? { ...curHands } : undefined,
                                },
                              });
                              const dur = Math.max(1, sceneState.duration);
                              const sSec = (activeSpan.startTime * dur).toFixed(1);
                              const eSec = (
                                (activeSpan.startTime + activeSpan.durationNorm) *
                                dur
                              ).toFixed(1);
                              setLockPoseFeedback(
                                `✓ Locked pose across "${activeSpan.step.label}" (${sSec}s – ${eSec}s)`
                              );
                            } else {
                              onUpdateSceneItem(sceneItem.id, {
                                puppetPose: curPuppet,
                                handPoses: curHands,
                              });
                              setLockPoseFeedback('✓ Locked pose on character animation');
                            }
                            setTimeout(() => setLockPoseFeedback(null), 3500);
                          }}
                          className={`w-full py-1.5 px-2 rounded-lg text-[10.5px] font-black inline-flex items-center justify-center gap-1.5 shadow-sm ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                          title="Bake and hold current body & hand poses across the entire duration of the active animation clip on the timeline"
                        >
                          <BookmarkCheck size={12} />
                          <span>Apply Pose to Current Clip</span>
                        </button>
                        {lockPoseFeedback && (
                          <div className="mt-1 text-[9.5px] font-bold text-emerald-900 dark:text-[#F3C454] bg-emerald-500/15 dark:bg-emerald-950/50 px-2 py-0.5 rounded border border-emerald-500/30 text-center animate-fade-in">
                            {lockPoseFeedback}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Limb Category Tabs */}
                    <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#C3D7C0]/60 dark:bg-[#122017] border border-[#365B43]">
                      {(['arms', 'torso', 'legs', 'all'] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => {
                            setActiveLimbTab(tab);
                            const list = limbPartsByTab[tab];
                            if (list.length > 0 && !list.some((p) => p.id === selectedPuppetPartId)) {
                              setSelectedPuppetPartId(list[0].id);
                            }
                          }}
                          className={`py-1 rounded text-[10px] font-bold capitalize transition-colors ${
                            activeLimbTab === tab
                              ? 'bg-[#F3C454] text-[#171C18]'
                              : 'text-slate-700 dark:text-[#DCE8DC] hover:text-[#F3C454]'
                          }`}
                        >
                          {tab === 'arms' ? 'Arms' : tab === 'torso' ? 'Torso' : tab === 'legs' ? 'Legs' : 'All'}
                        </button>
                      ))}
                    </div>

                    {/* Joint Selector Chips */}
                    <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto pr-0.5">
                      {visibleParts.map((part) => {
                        const isSelected = selectedPuppetPartId === part.id;
                        const hasEdits = hasJointEdits(part.id);
                        return (
                          <button
                            key={part.id}
                            type="button"
                            onClick={() => setSelectedPuppetPartId(part.id)}
                            className={`px-2 py-1.5 rounded-lg text-[10.5px] font-bold border transition-colors flex items-center justify-between gap-1 text-left ${
                              isSelected
                                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] shadow-sm'
                                : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                            }`}
                          >
                            <span className="truncate">{part.shortLabel}</span>
                            <div className="flex items-center gap-1 shrink-0">
                              {hasEdits && (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    isSelected ? 'bg-amber-900' : 'bg-[#F3C454]'
                                  }`}
                                  title="Joint has active overrides"
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Active Joint Controller Card */}
                    <div className="p-2 rounded-xl bg-[#E6F0E4]/70 dark:bg-[#15251B]/80 border border-[#365B43] space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <div>
                          <div className="text-[11px] font-black text-slate-900 dark:text-white">
                            {partDef.label}
                          </div>
                          <div className="text-[9.5px] text-slate-500 dark:text-[#8FA797]">
                            Role: {partDef.role}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {partDef.oppositeId && (
                            <button
                              type="button"
                              onClick={() => setSelectedPuppetPartId(partDef.oppositeId as StoryPuppetPartId)}
                              className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
                              title={`Switch to opposite limb (${partDef.oppositeId})`}
                            >
                              Go Opposite
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onResetPuppetJoint && onResetPuppetJoint(sceneItem.id, partDef.id)}
                            className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454] flex items-center gap-1"
                            title="Reset this joint rotation and position back to default"
                          >
                            <RotateCcw size={9} />
                            <span>Reset</span>
                          </button>
                        </div>
                      </div>

                      {/* Axis-by-Axis Rotation Controls */}
                      <div className="space-y-1.5">
                        {/* X Axis */}
                        <div className="bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 p-1.5 rounded-lg border border-[#365B43]/60 space-y-1">
                          <div className="flex items-center justify-between text-[10.5px] font-bold">
                            <span className="inline-flex items-center gap-1">
                              <span className="px-1 py-0.2 rounded bg-rose-500/20 text-rose-500 text-[9px] font-black border border-rose-500/40">
                                X
                              </span>
                              <span>Tilt / Bend</span>
                            </span>
                            <div className="flex items-center gap-1">
                              <span className="font-mono text-[10.5px] font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                                {jointPose.rxDeg}°
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdatePuppetJoint &&
                                  onUpdatePuppetJoint(sceneItem.id, partDef.id, { rxDeg: 0 })
                                }
                                className="px-1.5 py-0.2 rounded text-[9px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
                                title="Reset X to 0°"
                              >
                                0°
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={rxBounds[0]}
                            max={rxBounds[1]}
                            step={1}
                            value={jointPose.rxDeg}
                            onChange={(e) =>
                              onUpdatePuppetJoint &&
                              onUpdatePuppetJoint(sceneItem.id, partDef.id, {
                                rxDeg: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                          />
                        </div>

                        {/* Y Axis */}
                        <div className="bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 p-1.5 rounded-lg border border-[#365B43]/60 space-y-1">
                          <div className="flex items-center justify-between text-[10.5px] font-bold">
                            <span className="inline-flex items-center gap-1">
                              <span className="px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-500 text-[9px] font-black border border-emerald-500/40">
                                Y
                              </span>
                              <span>Twist / Yaw</span>
                            </span>
                            <div className="flex items-center gap-1">
                              <span className="font-mono text-[10.5px] font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                                {jointPose.ryDeg}°
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdatePuppetJoint &&
                                  onUpdatePuppetJoint(sceneItem.id, partDef.id, { ryDeg: 0 })
                                }
                                className="px-1.5 py-0.2 rounded text-[9px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
                                title="Reset Y to 0°"
                              >
                                0°
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={ryBounds[0]}
                            max={ryBounds[1]}
                            step={1}
                            value={jointPose.ryDeg}
                            onChange={(e) =>
                              onUpdatePuppetJoint &&
                              onUpdatePuppetJoint(sceneItem.id, partDef.id, {
                                ryDeg: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                          />
                        </div>

                        {/* Z Axis */}
                        <div className="bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 p-1.5 rounded-lg border border-[#365B43]/60 space-y-1">
                          <div className="flex items-center justify-between text-[10.5px] font-bold">
                            <span className="inline-flex items-center gap-1">
                              <span className="px-1 py-0.2 rounded bg-sky-500/20 text-sky-500 text-[9px] font-black border border-sky-500/40">
                                Z
                              </span>
                              <span>Roll / Lean</span>
                            </span>
                            <div className="flex items-center gap-1">
                              <span className="font-mono text-[10.5px] font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                                {jointPose.rzDeg}°
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdatePuppetJoint &&
                                  onUpdatePuppetJoint(sceneItem.id, partDef.id, { rzDeg: 0 })
                                }
                                className="px-1.5 py-0.2 rounded text-[9px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
                                title="Reset Z to 0°"
                              >
                                0°
                              </button>
                            </div>
                          </div>
                          <input
                            type="range"
                            min={rzBounds[0]}
                            max={rzBounds[1]}
                            step={1}
                            value={jointPose.rzDeg}
                            onChange={(e) =>
                              onUpdatePuppetJoint &&
                              onUpdatePuppetJoint(sceneItem.id, partDef.id, {
                                rzDeg: Number(e.target.value),
                              })
                            }
                            className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
                          />
                        </div>
                      </div>

                      {/* Position Offsets (Meters) */}
                      <div className="pt-1 border-t border-[#365B43]/50 space-y-1">
                        <div className="flex items-center justify-between text-[9.5px] font-bold text-slate-600 dark:text-[#9CB0A3]">
                          <span>Position Offset (XYZ Meters)</span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdatePuppetJoint &&
                              onUpdatePuppetJoint(sceneItem.id, partDef.id, {
                                offsetX: 0,
                                offsetY: 0,
                                offsetZ: 0,
                              })
                            }
                            className="text-[9px] hover:text-[#F3C454]"
                          >
                            Reset Offsets
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          <div className="bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 p-1 rounded border border-[#365B43]/50 space-y-0.5">
                            <div className="flex items-center justify-between text-[9px] font-bold">
                              <span className="text-rose-500 font-black">X</span>
                              <span className="font-mono text-[9px]">{jointPose.offsetX.toFixed(2)}m</span>
                            </div>
                            <input
                              type="range"
                              min={-0.35}
                              max={0.35}
                              step={0.01}
                              value={jointPose.offsetX}
                              onChange={(e) =>
                                onUpdatePuppetJoint &&
                                onUpdatePuppetJoint(sceneItem.id, partDef.id, {
                                  offsetX: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                            />
                          </div>
                          <div className="bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 p-1 rounded border border-[#365B43]/50 space-y-0.5">
                            <div className="flex items-center justify-between text-[9px] font-bold">
                              <span className="text-emerald-500 font-black">Y</span>
                              <span className="font-mono text-[9px]">{jointPose.offsetY.toFixed(2)}m</span>
                            </div>
                            <input
                              type="range"
                              min={-0.35}
                              max={0.35}
                              step={0.01}
                              value={jointPose.offsetY}
                              onChange={(e) =>
                                onUpdatePuppetJoint &&
                                onUpdatePuppetJoint(sceneItem.id, partDef.id, {
                                  offsetY: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                            />
                          </div>
                          <div className="bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 p-1 rounded border border-[#365B43]/50 space-y-0.5">
                            <div className="flex items-center justify-between text-[9px] font-bold">
                              <span className="text-sky-500 font-black">Z</span>
                              <span className="font-mono text-[9px]">{jointPose.offsetZ.toFixed(2)}m</span>
                            </div>
                            <input
                              type="range"
                              min={-0.35}
                              max={0.35}
                              step={0.01}
                              value={jointPose.offsetZ}
                              onChange={(e) =>
                                onUpdatePuppetJoint &&
                                onUpdatePuppetJoint(sceneItem.id, partDef.id, {
                                  offsetZ: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Mirror to Opposite Limb & Limits */}
                      <div className="grid grid-cols-2 gap-1 pt-1 border-t border-[#365B43]/50">
                        <button
                          type="button"
                          disabled={!partDef.oppositeId}
                          onClick={() => {
                            if (!onUpdatePuppetJoint || !partDef.oppositeId) return;
                            onUpdatePuppetJoint(
                              sceneItem.id,
                              partDef.id,
                              jointPose,
                              true
                            );
                          }}
                          className={`py-1 rounded text-[10px] font-bold inline-flex items-center justify-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          title="Mirror joint angles symmetrically to opposite limb"
                        >
                          <FlipHorizontal2 size={10} />
                          <span>Mirror to Opposite</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSceneItem(sceneItem.id, { puppetClamp: !clamped })
                          }
                          className={`py-1 rounded text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${
                            clamped ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                          }`}
                        >
                          Joint Limits: {clamped ? 'On' : 'Off'}
                        </button>
                      </div>

                      {/* Hand Gesture Presets & Splay when Hand is Selected */}
                      {side && onUpdateHandPose && (
                        <div className="pt-1.5 border-t border-[#365B43]/50 space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC]">
                            <span>{side === 'left' ? 'Left' : 'Right'} Hand Presets</span>
                            <span className="text-[9px] font-normal text-slate-500">Pose & Fingers</span>
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {STORY_HAND_GESTURE_PRESETS.map((gp) => {
                              const active = currentHandPose.preset === gp.id;
                              return (
                                <button
                                  key={gp.id}
                                  type="button"
                                  onClick={() =>
                                    onUpdateHandPose(sceneItem.id, side, {
                                      ...gp.pose,
                                      preset: gp.id,
                                    })
                                  }
                                  className={`py-1 px-1 rounded-md text-[9.5px] font-bold border transition-colors ${
                                    active
                                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                                      : 'bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 text-slate-700 dark:text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                                  }`}
                                >
                                  {gp.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                          {/* Finger Splay / Spread Slider */}
                          <div className="bg-[#D1E2CE]/50 dark:bg-[#0F1C14]/70 p-1.5 rounded-lg border border-[#365B43]/60 space-y-0.5">
                            <div className="flex items-center justify-between text-[9.5px] font-bold">
                              <span>Finger Spread / Splay</span>
                              <div className="flex items-center gap-1">
                                <span className="font-mono text-[9.5px] text-[#D99B26] dark:text-[#F3C454]">
                                  {Math.round((currentHandPose.splay ?? 0) * 100)}%
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateHandPose(sceneItem.id, side, { splay: 0 })
                                  }
                                  className="px-1 py-0.2 rounded text-[8.5px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43]"
                                >
                                  0
                                </button>
                              </div>
                            </div>
                            <input
                              type="range"
                              min={-0.5}
                              max={0.5}
                              step={0.01}
                              value={currentHandPose.splay ?? 0}
                              onChange={(e) =>
                                onUpdateHandPose(sceneItem.id, side, {
                                  splay: Number(e.target.value),
                                })
                              }
                              className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {onUpdateHandPose && (() => {
            const activeLayer = getActiveTargetLayer(sceneItem);
            const handSource = activeLayer.handPoses ?? sceneItem.handPoses;
            const lVal = normalizeStoryHandGripValue(handSource?.left);
            const rVal = normalizeStoryHandGripValue(handSource?.right);
            return (
              <StoryHandGripControllerCard
                left={lVal}
                right={rVal}
                collapsible
                defaultOpen
                onUpdateSide={(targetSide, patch) => {
                  if (targetSide === 'both') {
                    onUpdateHandPose(sceneItem.id, 'left', { ...lVal, ...patch }, false);
                    onUpdateHandPose(sceneItem.id, 'right', { ...rVal, ...patch }, false);
                  } else {
                    const baseVal = targetSide === 'left' ? lVal : rVal;
                    onUpdateHandPose(sceneItem.id, targetSide, { ...baseVal, ...patch }, false);
                  }
                }}
                onCopyToOpposite={(fromSide) => {
                  const src = fromSide === 'left' ? lVal : rVal;
                  const opp = fromSide === 'left' ? 'right' : 'left';
                  onUpdateHandPose(sceneItem.id, opp, { ...src }, false);
                }}
                onResetSide={(targetSide) => {
                  const resetPose = { ...DEFAULT_HAND_POSE, wristBendDeg: 0, wristRotateDeg: 0 };
                  if (targetSide === 'both') {
                    onUpdateHandPose(sceneItem.id, 'left', resetPose, false);
                    onUpdateHandPose(sceneItem.id, 'right', resetPose, false);
                  } else {
                    onUpdateHandPose(sceneItem.id, targetSide, resetPose, false);
                  }
                }}
              />
            );
          })()}

          {/* Living Life & Eye-Line */}
          {(() => {
            const life: StoryLivingLifeSettings = {
              ...createDefaultLivingLife(),
              ...(sceneItem.livingLife ?? {}),
            };
            const updateLife = (patch: Partial<StoryLivingLifeSettings>) =>
              onUpdateSceneItem(sceneItem.id, { livingLife: { ...life, ...patch } });
            const lookTargets = nonAudioTargets.filter((t) => t.id !== sceneItem.id);
            const dur = Math.max(1, sceneState.duration);
            const hasDialogue = Boolean(
              sceneItem.dialogueText?.trim() || sceneItem.speechAudioClipId
            );
            const dlgStartNorm = clampNum(sceneItem.dialogueStartNorm ?? 0, 0, 0.96);
            const defaultDlgDurNorm = clampNum(
              estimateDialogueDurationSec(sceneItem.dialogueText ?? '') / dur,
              0.04,
              1 - dlgStartNorm
            );
            const dlgDurNorm = clampNum(
              sceneItem.dialogueDurationNorm ?? defaultDlgDurNorm,
              0.04,
              1 - dlgStartNorm
            );

            return (
              <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                  Living Life &amp; Eye-Line
                </div>

                <label className="space-y-1 text-[10px] font-bold block">
                  <span className="text-slate-600 dark:text-[#9CB0A3]">Look-At Target</span>
                  <select
                    value={life.lookAtTargetId ?? ''}
                    onChange={(e) =>
                      updateLife({
                        lookAtTargetId: e.target.value || null,
                      })
                    }
                    className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:outline-none"
                  >
                    <option value="">None (Forward)</option>
                    <option value="camera">Active Camera</option>
                    {lookTargets.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>

                {life.lookAtTargetId && (
                  <div className="space-y-1.5 pt-1 border-t border-[#365B43]/40">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateLife({ headFollow: false })}
                        className={`py-1 px-2 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                          life.headFollow === false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                        }`}
                      >
                        Eyes Only
                      </button>
                      <button
                        type="button"
                        onClick={() => updateLife({ headFollow: true })}
                        className={`py-1 px-2 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                          life.headFollow !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                        }`}
                      >
                        Head &amp; Body
                      </button>
                    </div>
                    {life.headFollow !== false && (
                      <SliderNumericPair
                        label="Shoulder Twist"
                        value={Math.round((life.headFollowTorso ?? 0.75) * 100)}
                        min={0}
                        max={100}
                        step={5}
                        unit="%"
                        onChange={(pct) => updateLife({ headFollowTorso: pct / 100 })}
                      />
                    )}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateLife({ autoBlink: !life.autoBlink })}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      life.autoBlink ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    Auto-Blink: {life.autoBlink ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLife({ eyeSaccades: !life.eyeSaccades })}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      life.eyeSaccades ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    Eye Saccades: {life.eyeSaccades ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLife({ breathing: !life.breathing })}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      life.breathing ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    Breathing: {life.breathing ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLife({ dialogueHeadMotion: !life.dialogueHeadMotion })}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      life.dialogueHeadMotion ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    }`}
                  >
                    Speech Acting: {life.dialogueHeadMotion ? 'On' : 'Off'}
                  </button>
                </div>

                {hasDialogue && (
                  <div className="space-y-2 pt-1.5 border-t border-[#365B43]/60">
                    <SliderNumericPair
                      label="Dialogue Start"
                      value={dlgStartNorm * dur}
                      min={0}
                      max={Math.max(0.2, dur - 0.3)}
                      step={0.05}
                      unit="s"
                      onChange={(sec) => {
                        const nextStart = clampNum(sec / dur, 0, 0.96);
                        onUpdateSceneItem(sceneItem.id, {
                          dialogueStartNorm: nextStart,
                          dialogueDurationNorm: clampNum(dlgDurNorm, 0.04, 1 - nextStart),
                        });
                      }}
                    />
                    <SliderNumericPair
                      label="Dialogue Length"
                      value={dlgDurNorm * dur}
                      min={0.3}
                      max={Math.max(0.4, dur * (1 - dlgStartNorm))}
                      step={0.05}
                      unit="s"
                      onChange={(sec) =>
                        onUpdateSceneItem(sceneItem.id, {
                          dialogueDurationNorm: clampNum(sec / dur, 0.04, 1 - dlgStartNorm),
                        })
                      }
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {/* Balance & Grounding Assist */}
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Balance &amp; Grounding
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateSceneItem(sceneItem.id, {
                    keepFeetPlanted: !(sceneItem.keepFeetPlanted ?? true),
                  })
                }
                className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                  sceneItem.keepFeetPlanted !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                Keep Feet Planted: {sceneItem.keepFeetPlanted !== false ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSceneItem(sceneItem.id, {
                    autoBalance: !(sceneItem.autoBalance ?? true),
                  })
                }
                className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                  sceneItem.autoBalance !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                Auto-Balance: {sceneItem.autoBalance !== false ? 'On' : 'Off'}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Secondary Motion / Follow-Through (Characters & Props) */}
      {sceneItem.kind !== 'audio' && (() => {
        const sec: StorySecondaryMotionSettings = sceneItem.secondaryMotion ?? {
          enabled: false,
          bounciness: 0.45,
          damping: 0.55,
          drag: 0.35,
        };
        const updateSec = (patch: Partial<StorySecondaryMotionSettings>) =>
          onUpdateSceneItem(sceneItem.id, { secondaryMotion: { ...sec, ...patch } });
        return (
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                Follow-Through
              </span>
              <button
                type="button"
                onClick={() => updateSec({ enabled: !sec.enabled })}
                className={`px-2.5 py-0.5 rounded text-[10px] font-black ${EMBOSSED_TAB_BASE} ${
                  sec.enabled ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                {sec.enabled ? 'Enabled' : 'Off'}
              </button>
            </div>
            {sec.enabled && (
              <div className="space-y-2 pt-0.5">
                <SliderNumericPair
                  label="Bounciness"
                  value={sec.bounciness}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(bounciness) => updateSec({ bounciness })}
                />
                <SliderNumericPair
                  label="Damping"
                  value={sec.damping}
                  min={0.05}
                  max={1}
                  step={0.05}
                  onChange={(damping) => updateSec({ damping })}
                />
                <SliderNumericPair
                  label="Drag"
                  value={sec.drag}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(drag) => updateSec({ drag })}
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* Path Smoothing (when recorded/multiple keyframes exist) */}
      {sceneItem.kind !== 'audio' && sceneItem.keyframes.length >= 3 && (
        <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
          <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            Motion Path Smooth
          </div>
          <SliderNumericPair
            label="Smooth Path Strength"
            value={smoothStrength}
            min={0.05}
            max={1}
            step={0.05}
            onChange={onChangeSmoothStrength}
          />
          <button
            type="button"
            onClick={() => onSmoothItemPath(sceneItem.id, smoothStrength)}
            className={`w-full py-1.5 rounded-lg text-[11px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Sparkles size={11} className="text-[#F3C454]" />
            <span>Smooth Recorded Keyframes ({sceneItem.keyframes.length})</span>
          </button>
        </div>
      )}

      {/* Collision Trigger Builder (Slapstick / Reaction Rule) */}
      {sceneItem.kind !== 'audio' && nonAudioTargets.length > 1 && (() => {
        const otherTargets = nonAudioTargets.filter((t) => t.id !== sceneItem.id);
        const resolvedTargetId =
          newRuleTargetId && otherTargets.some((t) => t.id === newRuleTargetId)
            ? newRuleTargetId
            : otherTargets[0]?.id ?? '';
        const existingRules = sceneItem.collisionRules ?? [];
        return (
          <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Collision Trigger
            </div>
            <div className="space-y-1.5 text-[10px] font-bold">
              <div className="flex items-center gap-1">
                <span className="text-slate-600 dark:text-[#9CB0A3] shrink-0">When touches</span>
                <select
                  value={resolvedTargetId}
                  onChange={(e) => setNewRuleTargetId(e.target.value)}
                  className="flex-1 min-w-0 px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                >
                  {otherTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={newRuleActionKind}
                  onChange={(e) =>
                    setNewRuleActionKind(e.target.value as 'motion' | 'expression' | 'sound')
                  }
                  className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                >
                  <option value="expression">Expression</option>
                  <option value="motion">Motion Clip</option>
                  <option value="sound">Sound FX</option>
                </select>
                {newRuleActionKind === 'motion' && (
                  <select
                    value={newRuleMotionSlot}
                    onChange={(e) => setNewRuleMotionSlot(e.target.value as CustomClipSlot)}
                    className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                  >
                    {MOTION_SLOTS.map((m) => (
                      <option key={m.slot} value={m.slot}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                )}
                {newRuleActionKind === 'expression' && (
                  <select
                    value={newRuleExpressionId}
                    onChange={(e) => setNewRuleExpressionId(e.target.value)}
                    className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                  >
                    {STORY_EXPRESSION_PRESETS.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.label}
                      </option>
                    ))}
                  </select>
                )}
                {newRuleActionKind === 'sound' && (
                  <select
                    value={newRuleAudioId || audioClips[0]?.id || ''}
                    onChange={(e) => setNewRuleAudioId(e.target.value)}
                    className="px-1.5 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold"
                  >
                    {audioClips.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <button
                type="button"
                disabled={!resolvedTargetId}
                onClick={() => {
                  const newRule: StoryCollisionTriggerRule = {
                    id: `col_${uid()}`,
                    sourceItemId: sceneItem.id,
                    targetItemId: resolvedTargetId,
                    actionKind: newRuleActionKind,
                    motionSlot: newRuleActionKind === 'motion' ? newRuleMotionSlot : undefined,
                    expressionId:
                      newRuleActionKind === 'expression' ? newRuleExpressionId : undefined,
                    audioClipId:
                      newRuleActionKind === 'sound'
                        ? newRuleAudioId || audioClips[0]?.id
                        : undefined,
                  };
                  onUpdateSceneItem(sceneItem.id, {
                    collisionRules: [...existingRules, newRule],
                  });
                }}
                className={`w-full py-1 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
              >
                <Plus size={11} />
                <span>Add Collision Trigger</span>
              </button>
            </div>

            {existingRules.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-[#365B43]/60">
                {existingRules.map((rule) => {
                  const tName =
                    nonAudioTargets.find((t) => t.id === rule.targetItemId)?.name ?? 'Target';
                  const actLabel =
                    rule.actionKind === 'motion'
                      ? `Motion: ${rule.motionSlot}`
                      : rule.actionKind === 'expression'
                      ? `Face: ${rule.expressionId}`
                      : `Sound`;
                  return (
                    <div
                      key={rule.id}
                      className="px-2 py-1 rounded bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] flex items-center justify-between gap-1 text-[10px] font-bold"
                    >
                      <span className="truncate">
                        Touch {tName} → {actLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSceneItem(sceneItem.id, {
                            collisionRules: existingRules.filter((r) => r.id !== rule.id),
                          })
                        }
                        className="p-0.5 hover:text-[#F2545B] shrink-0"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Audio Item */}
      {sceneItem.kind === 'audio' && (
        <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Music size={12} />
            <span>Audio Clip Timing</span>
          </div>
          <SliderNumericPair
            label="Start Time"
            value={sceneItem.clipStart * sceneState.duration}
            min={0}
            max={Math.max(0.5, sceneState.duration * (1 - sceneItem.clipDuration))}
            step={0.05}
            unit="s"
            onChange={(sec) =>
              onUpdateSceneItem(sceneItem.id, {
                clipStart: clampNum(
                  sec / Math.max(0.5, sceneState.duration),
                  0,
                  1 - sceneItem.clipDuration
                ),
              })
            }
          />
          <SliderNumericPair
            label="Clip Duration"
            value={sceneItem.clipDuration * sceneState.duration}
            min={0.2}
            max={sceneState.duration * (1 - sceneItem.clipStart)}
            step={0.05}
            unit="s"
            onChange={(sec) =>
              onUpdateSceneItem(sceneItem.id, {
                clipDuration: clampNum(
                  sec / Math.max(0.5, sceneState.duration),
                  0.04,
                  1 - sceneItem.clipStart
                ),
              })
            }
          />
          <SliderNumericPair
            label="Trim Start Offset"
            value={Math.round((sceneItem.clipTrimStart ?? 0) * 100)}
            min={0}
            max={85}
            step={1}
            unit="%"
            onChange={(pct) =>
              onUpdateSceneItem(sceneItem.id, { clipTrimStart: pct / 100 })
            }
          />
          <SliderNumericPair
            label="Clip Volume"
            value={Math.round(sceneItem.volume * 100)}
            min={0}
            max={100}
            step={5}
            unit="%"
            onChange={(v) => onUpdateSceneItem(sceneItem.id, { volume: v / 100 })}
          />
          <button
            type="button"
            onClick={() => onUpdateSceneItem(sceneItem.id, { loop: !sceneItem.loop })}
            className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              sceneItem.loop ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            <Repeat size={11} />
            <span>Loop Audio: {sceneItem.loop ? 'On' : 'Off'}</span>
          </button>
        </div>
      )}
        </>
      )}
    </div>
  );
};
