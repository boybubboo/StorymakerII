import React, { useMemo } from 'react';
import {
  Armchair,
  Camera,
  Crosshair,
  Eye,
  EyeOff,
  Footprints,
  MapPin,
  Play,
  RotateCcw,
  Route,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  StoryPinAnchorPart,
  StoryPinEndAction,
  StoryPinLocomotionStyle,
  StoryPinPathPlan,
  StorySceneItem,
  StorySceneState,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  computePinPathPlanPreview,
  DEFAULT_CHARACTER_PIN_METRICS,
  normalizeSignedDeg,
  PIN_LOCOMOTION_OPTIONS,
  type CharacterPinMetrics,
  type TargetPropBounds,
} from '../storyPinPathPlanner';
import { evaluateLayeredItemTransform } from '../storyLayerCurveHelpers';
import { clampNum } from '../storyHelpers';

export interface StoryLeftPinPathTabProps {
  sceneState: StorySceneState;
  activeCharacter: StorySceneItem | null;
  pinPlan: StoryPinPathPlan | null;
  pinClickMode: 'none' | 'placeRed' | 'addWaypoint';
  selectedPinTarget?: 'none' | 'green' | 'red';
  onSelectPinTarget?: (target: 'none' | 'green' | 'red') => void;
  onInitOrUpdatePlan: (charId: string, patch?: Partial<StoryPinPathPlan>) => void;
  onDeletePlan: (charId: string) => void;
  onSetPinClickMode: (mode: 'none' | 'placeRed' | 'addWaypoint') => void;
  onSnapRedToPropTop: (charId: string, propId: string) => void;
  onMatchRedFrontToCamera: (charId: string) => void;
  onProcessPinPath: (charId: string) => void;
  onPreviewSeatContact: (charId: string) => void;
  measureCharacterPinMetrics?: (charId: string) => CharacterPinMetrics;
  measureItemBounds?: (itemId: string) => TargetPropBounds | null;
  getSurfaceHeightBelow?: (x: number, z: number, startY?: number, excludeId?: string) => number;
}

export const StoryLeftPinPathTab: React.FC<StoryLeftPinPathTabProps> = ({
  sceneState,
  activeCharacter,
  pinPlan,
  pinClickMode,
  selectedPinTarget = 'none',
  onSelectPinTarget,
  onInitOrUpdatePlan,
  onDeletePlan,
  onSetPinClickMode,
  onSnapRedToPropTop,
  onMatchRedFrontToCamera,
  onProcessPinPath,
  onPreviewSeatContact,
  measureCharacterPinMetrics,
  measureItemBounds,
  getSurfaceHeightBelow,
}) => {
  const propsInScene = useMemo(
    () => sceneState.items.filter((i) => i.kind === 'object' && i.visible),
    [sceneState.items]
  );

  const stepOverObstacles = useMemo(() => {
    if (!pinPlan?.stepOverItemIds?.length || !measureItemBounds) return [];
    const out: TargetPropBounds[] = [];
    for (const obsId of pinPlan.stepOverItemIds) {
      const b = measureItemBounds(obsId);
      if (b) out.push(b);
    }
    return out;
  }, [pinPlan?.stepOverItemIds, measureItemBounds]);

  const previewSummary = useMemo(() => {
    if (!activeCharacter || !pinPlan) return null;
    const metrics = measureCharacterPinMetrics
      ? measureCharacterPinMetrics(activeCharacter.id)
      : DEFAULT_CHARACTER_PIN_METRICS;
    const targetBounds =
      pinPlan.redTargetItemId && measureItemBounds
        ? measureItemBounds(pinPlan.redTargetItemId)
        : null;
    const startTr = evaluateLayeredItemTransform(
      activeCharacter,
      clampNum(pinPlan.startTimeNorm, 0, 0.85),
      sceneState.duration
    );
    return computePinPathPlanPreview({
      plan: pinPlan,
      startPos: startTr.position,
      startYawDeg: startTr.rotationDeg[1],
      sceneDurationSec: sceneState.duration,
      metrics,
      targetBounds,
      stepOverObstacles,
      sampleGroundY: getSurfaceHeightBelow
        ? (x, z) => getSurfaceHeightBelow(x, z, 20, activeCharacter.id)
        : undefined,
    });
  }, [
    activeCharacter,
    pinPlan,
    sceneState.duration,
    measureCharacterPinMetrics,
    measureItemBounds,
    stepOverObstacles,
    getSurfaceHeightBelow,
  ]);

  if (!activeCharacter) {
    return (
      <div className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-slate-600 dark:text-[#9CB0A3]">
        Select a character in the scene to start Contact Pinning &amp; Path Blocking.
      </div>
    );
  }

  if (!pinPlan) {
    return (
      <div className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <Route size={13} />
          <span>Contact Pinning &amp; Path Blocking</span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-700 dark:text-[#C4D6CA]">
          Pin a <strong>Green Cross (F/B/L/R)</strong> onto any character&apos;s butt, pelvis, or
          feet (ground center), drop a <strong>Red Cross</strong> at a destination or prop, tweak
          either pin with the <strong>Move / Rotate gizmos</strong>, drag the yellow path joints, and
          bake the walk &amp; settle motion automatically.
        </p>
        <p className="text-[10px] text-slate-600 dark:text-[#9CB0A3]">
          Markers and path guides stay visible in the editor viewport and are hidden automatically
          during final playback &amp; render.
        </p>
        <button
          type="button"
          onClick={() => onInitOrUpdatePlan(activeCharacter.id)}
          className={`w-full py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
        >
          <MapPin size={13} />
          <span>Enable Green &amp; Red Pins for {activeCharacter.name}</span>
        </button>
      </div>
    );
  }

  const update = (patch: Partial<StoryPinPathPlan>) =>
    onInitOrUpdatePlan(activeCharacter.id, patch);

  return (
    <div className="space-y-2.5">
      {/* Header & Viewport Pin Visibility */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] flex items-center gap-1">
              <Route size={12} />
              <span className="truncate">Contact Pin &amp; Path</span>
            </div>
            <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] truncate">
              Hidden in Play Show / Render
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => update({ showInViewport: !pinPlan.showInViewport })}
              title={pinPlan.showInViewport ? 'Hide pins in viewport' : 'Show pins in viewport'}
              className={`p-1.5 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${
                pinPlan.showInViewport ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              {pinPlan.showInViewport ? <Eye size={12} /> : <EyeOff size={12} />}
            </button>
            <button
              type="button"
              onClick={() => onDeletePlan(activeCharacter.id)}
              title="Clear pin & path plan"
              className={`p-1.5 rounded-lg text-[10px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER} hover:text-[#F2545B]`}
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* 1. GREEN CHARACTER ANCHOR CROSS */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#22C55E]/60 space-y-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 dark:text-[#4ADE80]">
            1. Green Character Mark (Source)
          </span>
          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#129A45]/25 text-[#4ADE80] border border-[#22C55E]/40">
            F/B/L/R
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'butt', label: 'Butt / Seat' },
              { id: 'hips', label: 'Pelvis' },
              { id: 'feet', label: 'Feet' },
            ] as { id: StoryPinAnchorPart; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                update({
                  anchorPart: opt.id,
                  endAction: opt.id === 'feet' ? 'stand' : 'sit',
                  ...(opt.id === 'feet' ? { greenLocalOffset: [0, 0, 0] } : {}),
                })
              }
              className={`py-1 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                pinPlan.anchorPart === opt.id ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARKER
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold">
            <span className="text-slate-700 dark:text-[#DCE8DC]">Seat / Contact Height Tune</span>
            <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
              {pinPlan.seatHeightFineTune >= 0 ? '+' : ''}
              {pinPlan.seatHeightFineTune.toFixed(2)}m
            </span>
          </div>
          <input
            type="range"
            min={-0.25}
            max={0.25}
            step={0.01}
            value={pinPlan.seatHeightFineTune}
            onChange={(e) => update({ seatHeightFineTune: Number(e.target.value) })}
            className="w-full accent-[#22FF66] cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Green Cross Spin</span>
          <div className="flex items-center gap-1">
            {[0, 90, 180, -90].map((deg) => (
              <button
                key={deg}
                type="button"
                onClick={() => update({ greenYawOffsetDeg: deg })}
                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border ${
                  Math.round(pinPlan.greenYawOffsetDeg) === deg
                    ? 'bg-[#22C55E] text-[#07140C] border-[#16A34A]'
                    : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                }`}
              >
                {deg}°
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() =>
              update({
                anchorPart: 'feet',
                endAction: 'stand',
                greenLocalOffset: [0, 0, 0],
              })
            }
            className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            title="Snap Green Pin centered under the character's feet on the ground"
          >
            Snap Under Feet
          </button>
          {onSelectPinTarget && (
            <button
              type="button"
              onClick={() =>
                onSelectPinTarget(selectedPinTarget === 'green' ? 'none' : 'green')
              }
              className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                selectedPinTarget === 'green' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
              title="Attach 3D Move / Rotate Gizmo to Green Pin"
            >
              {selectedPinTarget === 'green' ? 'Gizmo Active (Green)' : 'Tweak Pin (Gizmo)'}
            </button>
          )}
        </div>
      </div>

      {/* 2. RED DESTINATION TARGET CROSS */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#EF4444]/65 space-y-2">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-rose-800 dark:text-[#FB7185]">
            2. Red Destination Mark
          </span>
          <span className="text-[9px] font-mono text-slate-600 dark:text-[#9CB0A3]">
            Click or Drag in 3D
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1">
          <button
            type="button"
            onClick={() =>
              onSetPinClickMode(pinClickMode === 'placeRed' ? 'none' : 'placeRed')
            }
            className={`w-full py-1.5 px-2.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
              pinClickMode === 'placeRed' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <Crosshair size={13} />
            <span>
              {pinClickMode === 'placeRed'
                ? 'Click Ground or Prop in 3D Viewport...'
                : 'Click 3D Surface / Prop to Pin Red Mark'}
            </span>
          </button>
          {onSelectPinTarget && (
            <button
              type="button"
              onClick={() =>
                onSelectPinTarget(selectedPinTarget === 'red' ? 'none' : 'red')
              }
              className={`w-full py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                selectedPinTarget === 'red' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
              }`}
              title="Attach 3D Move / Rotate Gizmo to Red Pin"
            >
              {selectedPinTarget === 'red' ? 'Gizmo Active (Red)' : 'Tweak Red Pin (Move / Rotate Gizmo)'}
            </button>
          )}
        </div>

        {propsInScene.length > 0 && (
          <label className="block space-y-1 text-[10px] font-bold">
            <span className="text-slate-600 dark:text-[#9CB0A3]">Or Snap Red Pin to Prop Top</span>
            <select
              value={pinPlan.redTargetItemId ?? ''}
              onChange={(e) => {
                if (e.target.value) {
                  onSnapRedToPropTop(activeCharacter.id, e.target.value);
                }
              }}
              className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
            >
              <option value="">Custom 3D Surface Point</option>
              {propsInScene.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Directional F/B/L/R Orientation Controls */}
        <div className="space-y-1.5 pt-1 border-t border-[#365B43]/50">
          <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
            <span className="text-slate-700 dark:text-[#DCE8DC]">
              Match Red &quot;F&quot; Facing
            </span>
            <span className="font-mono text-[#FB7185]">
              {Math.round(pinPlan.redTargetYawDeg)}°
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => onMatchRedFrontToCamera(activeCharacter.id)}
              className={`py-1 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
              title="Rotate Red Cross so F points straight toward the active camera"
            >
              <Camera size={11} />
              <span>Face Camera</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const startTr = evaluateLayeredItemTransform(
                  activeCharacter,
                  clampNum(pinPlan.startTimeNorm, 0, 0.85),
                  sceneState.duration
                );
                const yaw =
                  (Math.atan2(
                    startTr.position[0] - pinPlan.redTargetPos[0],
                    startTr.position[2] - pinPlan.redTargetPos[2]
                  ) *
                    180) /
                  Math.PI;
                update({ redTargetYawDeg: Math.round(normalizeSignedDeg(yaw)) });
              }}
              className={`py-1 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              <RotateCcw size={11} />
              <span>Face Start</span>
            </button>
          </div>

          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            value={Math.round(normalizeSignedDeg(pinPlan.redTargetYawDeg))}
            onChange={(e) => update({ redTargetYawDeg: Number(e.target.value) })}
            className="w-full accent-[#FF3B4E] cursor-pointer"
          />

          <div className="grid grid-cols-3 gap-1">
            {(['X', 'Y', 'Z'] as const).map((axis, i) => (
              <label
                key={axis}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43]"
              >
                <span className="text-[9px] font-black text-[#FB7185]">{axis}</span>
                <input
                  type="number"
                  step={0.05}
                  value={Number(pinPlan.redTargetPos[i].toFixed(2))}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    const next: [number, number, number] = [...pinPlan.redTargetPos];
                    next[i] = i === 1 ? Math.max(0, v) : v;
                    update({ redTargetPos: next });
                  }}
                  className="w-full min-w-0 bg-transparent text-[10px] font-mono text-right focus:outline-none"
                />
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* 3. GROUND PATH & LOCOMOTION STYLE */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] flex items-center gap-1">
          <Footprints size={12} />
          <span>3. Walk Path &amp; Motion Style</span>
        </div>

        <div className="grid grid-cols-2 gap-1">
          {(
            [
              { id: 'sit', label: 'Walk & Sit', icon: Armchair },
              { id: 'stand', label: 'Walk & Stand', icon: Footprints },
            ] as { id: StoryPinEndAction; label: string; icon: typeof Armchair }[]
          ).map((act) => {
            const Icon = act.icon;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  if (act.id === 'stand') {
                    const gy = getSurfaceHeightBelow
                      ? getSurfaceHeightBelow(
                          pinPlan.redTargetPos[0],
                          pinPlan.redTargetPos[2],
                          20,
                          activeCharacter.id
                        )
                      : 0;
                    update({
                      endAction: 'stand',
                      anchorPart: 'feet',
                      greenLocalOffset: [0, 0, 0],
                      redTargetItemId: null,
                      redTargetPos: [
                        pinPlan.redTargetPos[0],
                        Math.max(0, Number(gy.toFixed(3))),
                        pinPlan.redTargetPos[2],
                      ],
                    });
                  } else {
                    update({
                      endAction: 'sit',
                      anchorPart: pinPlan.anchorPart === 'feet' ? 'butt' : pinPlan.anchorPart,
                    });
                  }
                }}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
                  pinPlan.endAction === act.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                }`}
              >
                <Icon size={11} />
                <span>{act.label}</span>
              </button>
            );
          })}
        </div>

        <label className="block space-y-1 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Locomotion Style</span>
          <select
            value={pinPlan.locomotionStyle}
            onChange={(e) =>
              update({ locomotionStyle: e.target.value as StoryPinLocomotionStyle })
            }
            className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none"
          >
            {PIN_LOCOMOTION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {pinPlan.endAction === 'sit' && (
          <div className="space-y-1.5 pt-1 border-t border-[#365B43]/50">
            <label className="flex items-center justify-between gap-2 text-[10px] font-bold cursor-pointer">
              <span className="text-slate-700 dark:text-[#DCE8DC]">
                Turn &amp; Back Up Onto Seat
              </span>
              <input
                type="checkbox"
                checked={pinPlan.backupBeforeSit}
                onChange={(e) => update({ backupBeforeSit: e.target.checked })}
                className="accent-[#F3C454]"
              />
            </label>
            {pinPlan.backupBeforeSit && (
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-slate-600 dark:text-[#9CB0A3]">Approach Clearance</span>
                  <span className="font-mono text-[#F59E0B]">
                    {pinPlan.approachDistance.toFixed(2)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1.25}
                  step={0.03}
                  value={pinPlan.approachDistance}
                  onChange={(e) => update({ approachDistance: Number(e.target.value) })}
                  className="w-full accent-[#F59E0B] cursor-pointer"
                />
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[#365B43]/50">
          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Start At</span>
              <span className="font-mono text-[#F3C454]">
                {(pinPlan.startTimeNorm * sceneState.duration).toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.01}
              value={pinPlan.startTimeNorm}
              onChange={(e) => update({ startTimeNorm: Number(e.target.value) })}
              className="w-full accent-[#F3C454] cursor-pointer"
            />
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span className="text-slate-600 dark:text-[#9CB0A3]">Pace</span>
              <span className="font-mono text-[#F3C454]">
                {pinPlan.speedMultiplier.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={1.8}
              step={0.05}
              value={pinPlan.speedMultiplier}
              onChange={(e) => update({ speedMultiplier: Number(e.target.value) })}
              className="w-full accent-[#F3C454] cursor-pointer"
            />
          </div>
        </div>

        {/* Interactive Waypoints / Path Bend */}
        <div className="flex items-center gap-1 pt-1">
          <button
            type="button"
            onClick={() =>
              onSetPinClickMode(pinClickMode === 'addWaypoint' ? 'none' : 'addWaypoint')
            }
            className={`flex-1 py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              pinClickMode === 'addWaypoint' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            {pinClickMode === 'addWaypoint'
              ? 'Click Ground to Add Bend...'
              : `+ Bend Path (${pinPlan.waypoints.length})`}
          </button>
          {pinPlan.waypoints.length > 0 && (
            <button
              type="button"
              onClick={() => update({ waypoints: [] })}
              className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
              title="Remove manual curve points"
            >
              Reset
            </button>
          )}
        </div>

        {/* Step Over Obstacles (Rock / Prop Clearance + Automatic Leg Lift) */}
        {propsInScene.filter((p) => p.id !== pinPlan.redTargetItemId).length > 0 && (
          <div className="space-y-1.5 pt-1.5 border-t border-[#365B43]/50">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 dark:text-[#FACC15]">
                Step Over Obstacles
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!previewSummary || !measureItemBounds) return;
                  const detected: string[] = [];
                  for (const prop of propsInScene) {
                    if (prop.id === pinPlan.redTargetItemId) continue;
                    const b = measureItemBounds(prop.id);
                    if (!b) continue;
                    const hitsPath = previewSummary.walkPathPoints.some(
                      (pt) =>
                        pt[0] >= b.min[0] - 0.3 &&
                        pt[0] <= b.max[0] + 0.3 &&
                        pt[2] >= b.min[2] - 0.3 &&
                        pt[2] <= b.max[2] + 0.3
                    );
                    if (hitsPath) detected.push(prop.id);
                  }
                  update({ stepOverItemIds: detected });
                }}
                className={`px-2 py-0.5 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                title="Automatically detect objects/rocks along the yellow path"
              >
                Auto-Detect
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {propsInScene
                .filter((p) => p.id !== pinPlan.redTargetItemId)
                .map((prop) => {
                  const selected = (pinPlan.stepOverItemIds ?? []).includes(prop.id);
                  return (
                    <button
                      key={prop.id}
                      type="button"
                      onClick={() => {
                        const curIds = pinPlan.stepOverItemIds ?? [];
                        const nextIds = selected
                          ? curIds.filter((id) => id !== prop.id)
                          : [...curIds, prop.id];
                        update({ stepOverItemIds: nextIds });
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        selected
                          ? 'bg-[#FACC15] text-[#0B1710] border-[#EAB308]'
                          : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#FACC15]/60'
                      }`}
                    >
                      {selected ? '✓ ' : '+ '}
                      {prop.name}
                    </button>
                  );
                })}
            </div>
            <p className="text-[9px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
              Yellow path routes over selected obstacles and lifts legs automatically—no custom walk
              motion needed.
            </p>
          </div>
        )}
      </div>

      {/* 4. PROCESS / BAKE MOTION */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/80 dark:bg-[#0B1710] border-2 border-[#365B43] space-y-2">
        {previewSummary && (
          <div className="text-[10px] font-mono text-slate-700 dark:text-[#A7F3D0] space-y-0.5">
            <div>
              Path {previewSummary.walkLengthMeters.toFixed(2)}m · Walk{' '}
              {previewSummary.walkDurationSec.toFixed(1)}s + Settle{' '}
              {previewSummary.pivotBackupSec.toFixed(1)}s
            </div>
            {previewSummary.autoDetourWaypoint && (
              <div className="text-[#38BDF8]">
                Auto-detour active (routes around target mesh — drag blue dot in 3D)
              </div>
            )}
            {previewSummary.recommendedSceneDurationSec > sceneState.duration && (
              <div className="text-[#F3C454]">
                Scene expands to {previewSummary.recommendedSceneDurationSec.toFixed(1)}s to prevent foot skating
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-1.5">
          <button
            type="button"
            onClick={() => onProcessPinPath(activeCharacter.id)}
            className={`w-full py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Sparkles size={14} />
            <span>Process &amp; Bake Motion</span>
          </button>
          <button
            type="button"
            onClick={() => onPreviewSeatContact(activeCharacter.id)}
            className={`w-full py-1.5 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            title="Bake if needed and jump playhead right to the seated end mark to inspect contact"
          >
            <Play size={11} />
            <span>Jump to Final Pin Contact</span>
          </button>
        </div>
      </div>
    </div>
  );
};
