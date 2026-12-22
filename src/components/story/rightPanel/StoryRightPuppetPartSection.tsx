import React from 'react';
import { FlipHorizontal2, Hand, RotateCcw } from 'lucide-react';
import type {
  StoryHandPose,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
  StorySceneState,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
} from '../../world/DrawnWorldIcons';
import {
  DEFAULT_HAND_POSE,
  EMPTY_PUPPET_JOINT_POSE,
  STORY_HAND_GESTURE_PRESETS,
  STORY_PUPPET_PARTS,
} from '../storyHelpers';
import { getActiveTargetLayer } from '../storyLayerCurveHelpers';
import {
  normalizeStoryHandGripValue,
  StoryHandGripControllerCard,
} from './StoryHandGripControllerCard';

interface StoryRightPuppetPartSectionProps {
  sceneState: StorySceneState;
  itemId: string;
  part: StoryPuppetPartId;
  activeCharacter: StorySceneItem | null;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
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
    mirrorOpposite?: boolean
  ) => void;
}

export const StoryRightPuppetPartSection: React.FC<StoryRightPuppetPartSectionProps> = ({
  sceneState,
  itemId,
  part,
  activeCharacter,
  onUpdateSceneItem,
  onSelectPuppetPart,
  onUpdatePuppetJoint,
  onResetPuppetJoint,
  onUpdateHandPose,
}) => {
  const targetChar =
    sceneState.items.find((i) => i.id === itemId) ?? activeCharacter;
  const partDef =
    STORY_PUPPET_PARTS.find((p) => p.id === part) ?? STORY_PUPPET_PARTS[0];
  const activeLayer = targetChar ? getActiveTargetLayer(targetChar) : null;
  const jointPose: StoryPuppetJointPose =
    activeLayer?.puppetPose?.[partDef.id] ?? EMPTY_PUPPET_JOINT_POSE;
  const clamped = targetChar?.puppetClamp ?? true;
  const rxBounds = clamped ? partDef.limitsDeg.rx : ([-180, 180] as [number, number]);
  const ryBounds = clamped ? partDef.limitsDeg.ry : ([-180, 180] as [number, number]);
  const rzBounds = clamped ? partDef.limitsDeg.rz : ([-180, 180] as [number, number]);

  if (!targetChar) {
    return (
      <div className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs text-slate-600 dark:text-[#9CB0A3]">
        Add or select a character to pose its body joints.
      </div>
    );
  }

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <button
            type="button"
            onClick={() => onSelectPuppetPart(null)}
            className="text-[10px] font-black text-emerald-800 dark:text-[#F3C454] hover:underline flex items-center gap-1 mb-0.5"
            title="Return to character motion & properties inspector"
          >
            ← Character Inspector
          </button>
          <div className="text-xs font-extrabold text-slate-900 dark:text-white">
            {partDef.label}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-[#9CB0A3]">
            {targetChar.name} · {targetChar.puppetMode ?? 'FK'} Mode
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onSelectPuppetPart('leftHand')}
            title="Pose Left Hand & Fingers"
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors inline-flex items-center gap-1 ${
              partDef.id === 'leftHand'
                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#DCE8DC] border-[#365B43]'
            }`}
          >
            <Hand size={10} />
            <span>L Hand</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectPuppetPart('rightHand')}
            title="Pose Right Hand & Fingers"
            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors inline-flex items-center gap-1 ${
              partDef.id === 'rightHand'
                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#DCE8DC] border-[#365B43]'
            }`}
          >
            <Hand size={10} />
            <span>R Hand</span>
          </button>
        </div>
      </div>

      {/* Axis-by-Axis Rotation Controls */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          <span>Target Axis Rotation (Deg)</span>
          <span className="font-mono text-slate-500">Individual Reset</span>
        </div>

        {/* X Axis */}
        <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-500 text-[10px] font-black border border-rose-500/40">
                X
              </span>
              <span>Tilt / Pitch</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                {jointPose.rxDeg}°
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdatePuppetJoint(targetChar.id, partDef.id, { rxDeg: 0 })
                }
                className="px-1.5 py-0.5 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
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
              onUpdatePuppetJoint(targetChar.id, partDef.id, {
                rxDeg: Number(e.target.value),
              })
            }
            className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
          />
        </div>

        {/* Y Axis */}
        <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-500 text-[10px] font-black border border-emerald-500/40">
                Y
              </span>
              <span>Twist / Yaw</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                {jointPose.ryDeg}°
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdatePuppetJoint(targetChar.id, partDef.id, { ryDeg: 0 })
                }
                className="px-1.5 py-0.5 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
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
              onUpdatePuppetJoint(targetChar.id, partDef.id, {
                ryDeg: Number(e.target.value),
              })
            }
            className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
          />
        </div>

        {/* Z Axis */}
        <div className="space-y-1 bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-2 rounded-xl border border-[#365B43]/70">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-500 text-[10px] font-black border border-sky-500/40">
                Z
              </span>
              <span>Roll / Lean</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-extrabold text-[#D99B26] dark:text-[#F3C454]">
                {jointPose.rzDeg}°
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdatePuppetJoint(targetChar.id, partDef.id, { rzDeg: 0 })
                }
                className="px-1.5 py-0.5 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43] hover:text-[#F3C454]"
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
              onUpdatePuppetJoint(targetChar.id, partDef.id, {
                rzDeg: Number(e.target.value),
              })
            }
            className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
          />
        </div>
      </div>

      {/* Axis-by-Axis Position Offset Controls */}
      <div className="space-y-2 pt-1 border-t border-[#365B43]/60">
        <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
          <span>Position Offset</span>
          <span className="font-mono text-[10px]">Meters</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-1.5 rounded-lg border border-[#365B43]/70 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span className="text-rose-500 font-black">X</span>
              <span className="font-mono text-[10px]">
                {jointPose.offsetX.toFixed(2)}m
              </span>
            </div>
            <input
              type="range"
              min={-0.35}
              max={0.35}
              step={0.01}
              value={jointPose.offsetX}
              onChange={(e) =>
                onUpdatePuppetJoint(targetChar.id, partDef.id, {
                  offsetX: Number(e.target.value),
                })
              }
              className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
            />
          </div>

          <div className="bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-1.5 rounded-lg border border-[#365B43]/70 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span className="text-emerald-500 font-black">Y</span>
              <span className="font-mono text-[10px]">
                {jointPose.offsetY.toFixed(2)}m
              </span>
            </div>
            <input
              type="range"
              min={-0.35}
              max={0.35}
              step={0.01}
              value={jointPose.offsetY}
              onChange={(e) =>
                onUpdatePuppetJoint(targetChar.id, partDef.id, {
                  offsetY: Number(e.target.value),
                })
              }
              className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
            />
          </div>

          <div className="bg-[#E6F0E4]/60 dark:bg-[#15251B]/80 p-1.5 rounded-lg border border-[#365B43]/70 space-y-1">
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span className="text-sky-500 font-black">Z</span>
              <span className="font-mono text-[10px]">
                {jointPose.offsetZ.toFixed(2)}m
              </span>
            </div>
            <input
              type="range"
              min={-0.35}
              max={0.35}
              step={0.01}
              value={jointPose.offsetZ}
              onChange={(e) =>
                onUpdatePuppetJoint(targetChar.id, partDef.id, {
                  offsetZ: Number(e.target.value),
                })
              }
              className="w-full accent-[#F3C454] cursor-pointer h-1 bg-[#C3D7C0] dark:bg-[#23382B] rounded"
            />
          </div>
        </div>
      </div>

      {/* Hand & Grip Controller (Triggered when Left Hand or Right Hand is selected) */}
      {(partDef.id === 'leftHand' || partDef.id === 'rightHand') && (() => {
        const side: 'left' | 'right' = partDef.id === 'leftHand' ? 'left' : 'right';
        const handSource = activeLayer?.handPoses ?? targetChar.handPoses;
        const leftVal = normalizeStoryHandGripValue(handSource?.left);
        const rightVal = normalizeStoryHandGripValue(handSource?.right);
        const handPose: StoryHandPose =
          (side === 'left' ? handSource?.left : handSource?.right) ??
          DEFAULT_HAND_POSE;

        return (
          <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
            {onUpdateHandPose && (
              <StoryHandGripControllerCard
                left={leftVal}
                right={rightVal}
                activeSide={side}
                onChangeActiveSide={(nextSide) => {
                  if (nextSide === 'left') onSelectPuppetPart('leftHand');
                  else if (nextSide === 'right') onSelectPuppetPart('rightHand');
                }}
                onUpdateSide={(targetSide, patch) => {
                  if (targetSide === 'both') {
                    onUpdateHandPose(targetChar.id, 'left', { ...leftVal, ...patch }, false);
                    onUpdateHandPose(targetChar.id, 'right', { ...rightVal, ...patch }, false);
                  } else {
                    const base = targetSide === 'left' ? leftVal : rightVal;
                    onUpdateHandPose(targetChar.id, targetSide, { ...base, ...patch }, false);
                  }
                }}
                onCopyToOpposite={(fromSide) => {
                  const src = fromSide === 'left' ? leftVal : rightVal;
                  const opp = fromSide === 'left' ? 'right' : 'left';
                  onUpdateHandPose(targetChar.id, opp, { ...src }, false);
                }}
                onResetSide={(targetSide) => {
                  const resetPose = { ...DEFAULT_HAND_POSE, wristBendDeg: 0, wristRotateDeg: 0 };
                  if (targetSide === 'both') {
                    onUpdateHandPose(targetChar.id, 'left', resetPose, false);
                    onUpdateHandPose(targetChar.id, 'right', resetPose, false);
                  } else {
                    onUpdateHandPose(targetChar.id, targetSide, resetPose, false);
                  }
                }}
              />
            )}

            {/* Hand Gesture Presets */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-[#DCE8DC] flex items-center justify-between">
                <span>Hand Gesture Presets</span>
                <span className="text-[10px] font-normal text-slate-500">Quick 1-Click Pose</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {STORY_HAND_GESTURE_PRESETS.map((gp) => {
                  const active = handPose.preset === gp.id;
                  return (
                    <button
                      key={gp.id}
                      type="button"
                      onClick={() => {
                        if (onUpdateHandPose) {
                          onUpdateHandPose(targetChar.id, side, { ...gp.pose, preset: gp.id });
                        }
                      }}
                      title={gp.description}
                      className={`py-1.5 px-1 rounded-lg text-[10px] font-black border transition-colors flex flex-col justify-between ${
                        active
                          ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                          : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                      }`}
                    >
                      <span className="truncate w-full text-center">{gp.shortLabel}</span>
                      <span className="text-[8px] opacity-75 truncate w-full text-center">{gp.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Finger Splay / Spread */}
            <div className="p-2 rounded-xl bg-[#D1E2CE]/80 dark:bg-[#0F1C14] border border-[#365B43] space-y-1">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>Finger Splay / Spread</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs text-[#D99B26] dark:text-[#F3C454]">
                    {Math.round((handPose.splay ?? 0) * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (onUpdateHandPose) {
                        onUpdateHandPose(targetChar.id, side, { splay: 0 });
                      }
                    }}
                    className="px-1.5 py-0.2 rounded text-[10px] bg-[#C3D7C0]/60 dark:bg-[#13241A] border border-[#365B43]"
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
                value={handPose.splay ?? 0}
                onChange={(e) => {
                  if (onUpdateHandPose) {
                    onUpdateHandPose(targetChar.id, side, {
                      splay: Number(e.target.value),
                    });
                  }
                }}
                className="w-full accent-[#F3C454] cursor-pointer h-1.5 bg-[#C3D7C0] dark:bg-[#23382B] rounded-lg"
              />
            </div>
          </div>
        );
      })()}

      <div className="space-y-1.5 pt-1 border-t border-[#365B43]/60">
        <button
          type="button"
          onClick={() =>
            onUpdateSceneItem(targetChar.id, { puppetClamp: !clamped })
          }
          className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            clamped ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          Rotation Limits / Clamp: {clamped ? 'On' : 'Off'}
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!partDef.oppositeId}
            onClick={() =>
              onUpdatePuppetJoint(targetChar.id, partDef.id, jointPose, true)
            }
            className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <FlipHorizontal2 size={11} />
            <span>Mirror Side</span>
          </button>
          <button
            type="button"
            onClick={() => onResetPuppetJoint(targetChar.id, partDef.id)}
            className={`py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <RotateCcw size={11} />
            <span>Reset Joint</span>
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() =>
              onUpdateSceneItem(targetChar.id, {
                keepFeetPlanted: !(targetChar.keepFeetPlanted ?? true),
              })
            }
            className={`py-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              targetChar.keepFeetPlanted !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Feet Planted: {targetChar.keepFeetPlanted !== false ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSceneItem(targetChar.id, {
                autoBalance: !(targetChar.autoBalance ?? true),
              })
            }
            className={`py-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              targetChar.autoBalance !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Auto-Balance: {targetChar.autoBalance !== false ? 'On' : 'Off'}
          </button>
        </div>
      </div>
    </div>
  );
};
