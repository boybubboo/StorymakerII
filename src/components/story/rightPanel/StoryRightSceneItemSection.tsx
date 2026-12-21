import React, { useState } from 'react';
import {
  Armchair,
  ArrowDownToLine,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Footprints,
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
} from 'lucide-react';
import {
  createDefaultLivingLife,
  type AudioClipMeta,
  type CustomClipSlot,
  type StoryAttachJoint,
  type StoryCollisionTriggerRule,
  type StoryHandPose,
  type StoryLivingLifeSettings,
  type StoryPbrChannelPreview,
  type StoryPbrMaterialSlot,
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
  estimateDialogueDurationSec,
  STORY_EXPRESSION_PRESETS,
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
  onSelectPuppetPart: (part: StoryPuppetPartId) => void;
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
  onUpdateHandPose,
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
                onClick={() => onSelectPuppetPart('head')}
                className={`flex-1 py-1.5 rounded-lg text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                <Move size={11} />
                <span>Pose Rig</span>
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
