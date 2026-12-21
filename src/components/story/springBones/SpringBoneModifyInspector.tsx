import React from 'react';
import { Anchor, Eye, EyeOff, RotateCcw, Sparkles, Trash2, Wind } from 'lucide-react';
import type {
  StorySpringBoneChain,
  StorySpringFalloffCurve,
  StorySpringJointOverride,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { SliderNumericPair } from '../rightPanel/StoryRightShared';
import {
  buildUpdatedJointOverrides,
  evaluateSpringFalloff,
  resampleSpringPolyline,
  resolveEffectiveJointPhysics,
  SPRING_BONE_PRESETS,
} from './SpringBoneManager';

interface SpringBoneModifyInspectorProps {
  characterName: string;
  chain: StorySpringBoneChain;
  selectedJointIndex?: number | null;
  onSelectJointIndex?: (jointIndex: number | null) => void;
  onUpdateChain: (patch: Partial<StorySpringBoneChain>) => void;
  onResetRestPose: () => void;
  onDeleteChain: () => void;
  onDoneEditing?: () => void;
}

const FALLOFF_OPTIONS: { id: StorySpringFalloffCurve; label: string; desc: string }[] = [
  { id: 'linear', label: 'Linear', desc: 'Even softness root → tip' },
  { id: 'easeIn', label: 'Ease-In (Firm Base)', desc: 'Solid base, soft flowing tip' },
  { id: 'tipWhip', label: 'Tip Whip', desc: 'Firm mid, snappy whip tip' },
];

function getJointShortLabel(idx: number, totalJoints: number): string {
  if (idx === 0) return 'Root';
  if (idx === totalJoints - 1) return 'Tip';
  return `J${idx}`;
}

function getJointFullLabel(idx: number, totalJoints: number): string {
  if (idx === 0) return 'Root (Anchor)';
  if (idx === totalJoints - 1) return `Joint ${idx} (Tip)`;
  return `Joint ${idx} (Seg ${idx})`;
}

export const SpringBoneModifyInspector: React.FC<SpringBoneModifyInspectorProps> = ({
  characterName,
  chain,
  selectedJointIndex = null,
  onSelectJointIndex,
  onUpdateChain,
  onResetRestPose,
  onDeleteChain,
  onDoneEditing,
}) => {
  const totalJoints = chain.jointsLocal.length;
  const activeJointIndex =
    typeof selectedJointIndex === 'number' &&
    selectedJointIndex >= 0 &&
    selectedJointIndex < totalJoints
      ? selectedJointIndex
      : null;

  const isJointMode = activeJointIndex !== null;
  const isRootJoint = activeJointIndex === 0;
  const effectiveJoint = isJointMode
    ? resolveEffectiveJointPhysics(chain, activeJointIndex)
    : null;

  const updateSelectedJointOverride = (patch: Partial<StorySpringJointOverride>) => {
    if (activeJointIndex === null) return;
    onUpdateChain({
      presetId: undefined,
      jointOverrides: buildUpdatedJointOverrides(chain, activeJointIndex, patch),
    });
  };

  const handleResetSelectedJoint = () => {
    if (activeJointIndex === null || !chain.jointOverrides) return;
    const nextOverrides: Record<number, StorySpringJointOverride> = {};
    for (const [k, v] of Object.entries(chain.jointOverrides)) {
      if (Number(k) !== activeJointIndex && v && Object.keys(v).length > 0) {
        nextOverrides[Number(k)] = { ...v };
      }
    }
    onUpdateChain({
      jointOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
    });
  };

  const handleClearAllJointOverrides = () => {
    onUpdateChain({ jointOverrides: undefined });
  };

  const handleChangeSegments = (nextSegs: number) => {
    const clamped = Math.max(2, Math.min(12, Math.round(nextSegs)));
    if (clamped === chain.segments) return;
    const resampled = resampleSpringPolyline(chain.jointsLocal, clamped);
    onUpdateChain({
      segments: clamped,
      jointsLocal: resampled,
    });
    if (activeJointIndex !== null && activeJointIndex > clamped) {
      onSelectJointIndex?.(clamped);
    }
  };

  const customJointCount = chain.jointOverrides
    ? Object.values(chain.jointOverrides).filter((ov) => ov && Object.keys(ov).length > 0).length
    : 0;

  // Build mini SVG curve polyline + shaded area for Root -> Tip falloff visualization
  const curveCoords = Array.from({ length: 17 }, (_, i) => {
    const u = i / 16;
    const yVal = evaluateSpringFalloff(u, chain.falloffCurve);
    const x = 6 + u * 108;
    const y = 34 - yVal * 26;
    return { x, y };
  });
  const svgPoints = curveCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const svgAreaPoints = `6,34 ${svgPoints} 114,34`;

  // Per-joint plotted positions reflecting actual effective stiffness (base * falloff or custom override)
  const jointPlotNodes = Array.from({ length: totalJoints }, (_, i) => {
    const u = i / Math.max(1, totalJoints - 1);
    const x = 6 + u * 108;
    const eff = resolveEffectiveJointPhysics(chain, i);
    const yVal = i === 0 ? 1 : eff.stiffness;
    const y = 34 - yVal * 26;
    return {
      idx: i,
      x,
      y,
      hasOverride: eff.hasOverride,
      stiffnessOverridden: eff.overriddenFields.stiffness,
    };
  });

  const activeInfluenceRadius =
    isJointMode && effectiveJoint ? effectiveJoint.influenceRadius : chain.influenceRadius;

  return (
    <div className="space-y-3">
      {/* Header & Chain Info */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wind size={13} className="text-[#38BDF8] shrink-0" />
            <span className="text-[10px] font-black uppercase tracking-wider text-sky-900 dark:text-[#38BDF8] truncate">
              Spring Bone · {characterName}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onUpdateChain({ visible: !chain.visible })}
              className="p-1 rounded bg-[#15251B] border border-[#365B43] text-[#9CB0A3] hover:text-white"
              title={chain.visible ? 'Hide chain overlay' : 'Show chain overlay'}
            >
              {chain.visible ? <Eye size={11} /> : <EyeOff size={11} />}
            </button>
            {onDoneEditing && (
              <button
                type="button"
                onClick={onDoneEditing}
                className="px-2 py-0.5 rounded bg-[#15251B] border border-[#38BDF8]/70 text-[10px] font-black text-[#38BDF8] hover:bg-[#0C4A6E] hover:text-white transition"
                title="Finish editing and hide spring bone joints"
              >
                Done
              </button>
            )}
          </div>
        </div>

        <label className="block space-y-0.5 text-[10px] font-bold">
          <span className="text-slate-600 dark:text-[#9CB0A3]">Chain Name</span>
          <input
            type="text"
            value={chain.name}
            onChange={(e) => onUpdateChain({ name: e.target.value })}
            className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#38BDF8]"
          />
        </label>

        {chain.anchorBoneName && (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#0B1710]/70 border border-[#365B43]/70 text-[10px] text-[#9CB0A3]">
            <Anchor size={10} className="text-[#F97316] shrink-0" />
            <span className="truncate">
              Anchored to <strong className="text-[#DCE8DC]">{chain.anchorBoneName}</strong>
            </span>
          </div>
        )}

        {/* Segments dynamic resampling stepper */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
            Segments ({totalJoints} joints)
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={chain.segments <= 2}
              onClick={() => handleChangeSegments(chain.segments - 1)}
              className="px-2 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-xs font-black text-[#9CB0A3] hover:text-white disabled:opacity-30"
              aria-label="Decrease segments"
            >
              -
            </button>
            <span className="w-7 text-center text-xs font-mono font-black text-[#F3C454]">
              {chain.segments}
            </span>
            <button
              type="button"
              disabled={chain.segments >= 12}
              onClick={() => handleChangeSegments(chain.segments + 1)}
              className="px-2 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-xs font-black text-[#9CB0A3] hover:text-white disabled:opacity-30"
              aria-label="Increase segments"
            >
              +
            </button>
          </div>
        </div>

        <SliderNumericPair
          label={
            isJointMode
              ? `Influence Radius · ${getJointShortLabel(activeJointIndex, totalJoints)}${
                  effectiveJoint?.overriddenFields.influenceRadius ? ' (custom)' : ''
                }`
              : 'Influence Radius'
          }
          value={activeInfluenceRadius}
          min={0.05}
          max={1.2}
          step={0.02}
          unit="m"
          onChange={(influenceRadius) => {
            if (isJointMode) {
              updateSelectedJointOverride({ influenceRadius });
            } else {
              onUpdateChain({ influenceRadius });
            }
          }}
        />

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            onClick={onResetRestPose}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <RotateCcw size={10} />
            <span>Reset Rest Pose</span>
          </button>
          <button
            type="button"
            onClick={onDeleteChain}
            className="py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 bg-[#2A1B1B] border border-[#F2545B]/60 text-[#FCA5A5] hover:bg-[#3F2020]"
          >
            <Trash2 size={10} />
            <span>Delete Chain</span>
          </button>
        </div>
      </div>

      {/* Per-Joint / Segment Target Selector */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            {isJointMode
              ? `Editing: ${getJointFullLabel(activeJointIndex, totalJoints)}`
              : 'Editing: Whole Chain'}
          </span>
          {isJointMode && effectiveJoint?.hasOverride ? (
            <button
              type="button"
              onClick={handleResetSelectedJoint}
              className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#F3C454]/60 text-[9px] font-black text-[#F3C454] hover:bg-[#243C2E]"
              title="Reset this joint back to the chain's falloff curve"
            >
              Reset Joint
            </button>
          ) : !isJointMode && customJointCount > 0 ? (
            <button
              type="button"
              onClick={handleClearAllJointOverrides}
              className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-bold text-[#9CB0A3] hover:text-white"
              title="Clear all individual joint overrides so the whole chain follows the falloff curve"
            >
              Clear {customJointCount} Custom
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onSelectJointIndex?.(null)}
            className={`px-2 py-1 rounded-lg text-[10px] font-black border transition-colors ${
              !isJointMode
                ? 'bg-[#38BDF8] text-slate-950 border-[#7DD3FC]'
                : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#9CB0A3] border-[#365B43] hover:text-white'
            }`}
          >
            All
          </button>
          {Array.from({ length: totalJoints }, (_, idx) => {
            const selected = activeJointIndex === idx;
            const ov = chain.jointOverrides?.[idx];
            const hasCustom = Boolean(ov && Object.keys(ov).length > 0);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectJointIndex?.(idx)}
                title={`Select ${getJointFullLabel(idx, totalJoints)} to edit its individual settings`}
                className={`px-2 py-1 rounded-lg text-[10px] font-black border inline-flex items-center gap-1 transition-colors ${
                  selected
                    ? 'bg-[#F59E0B] text-slate-950 border-[#FDE68A]'
                    : hasCustom
                    ? 'bg-[#2B2414] text-[#FDE68A] border-[#F59E0B]/70 hover:border-[#F59E0B]'
                    : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#9CB0A3] border-[#365B43] hover:text-white'
                }`}
              >
                <span>{getJointShortLabel(idx, totalJoints)}</span>
                {hasCustom && !selected && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" />
                )}
              </button>
            );
          })}
        </div>

        <p className="text-[9.5px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
          {isJointMode
            ? isRootJoint
              ? 'Root (Anchor) stays pinned to the character mesh. Adjust its Influence Radius above, or pick J1–Tip for individual segment physics.'
              : 'Sliders below tune only this joint without affecting the rest of the chain. Click another bead in 3D or above to compare.'
            : 'Click any bead in 3D (turns orange) or pick a joint above to dial in individual segment physics.'}
        </p>
      </div>

      {/* Physics Presets */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Sparkles size={11} />
            <span>
              {isJointMode && !isRootJoint
                ? `Preset → ${getJointShortLabel(activeJointIndex, totalJoints)}`
                : 'Physics Presets'}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {SPRING_BONE_PRESETS.map((preset) => {
            const active = !isJointMode && chain.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  if (isJointMode && !isRootJoint) {
                    updateSelectedJointOverride({
                      stiffness: preset.stiffness,
                      damping: preset.damping,
                      gravity: preset.gravity,
                      windDrag: preset.windDrag,
                      influenceRadius: preset.influenceRadius,
                    });
                  } else {
                    onUpdateChain({
                      presetId: preset.id,
                      stiffness: preset.stiffness,
                      damping: preset.damping,
                      gravity: preset.gravity,
                      windDrag: preset.windDrag,
                      falloffCurve: preset.falloffCurve,
                      influenceRadius: preset.influenceRadius,
                      jointOverrides: undefined,
                    });
                  }
                }}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-black transition ${EMBOSSED_TAB_BASE} ${
                  active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Physics Controls (Whole Chain OR Selected Joint) */}
      <div
        className={`p-2.5 rounded-xl border-2 space-y-2 ${
          isJointMode && !isRootJoint
            ? 'bg-[#2B2210]/40 dark:bg-[#1E190E] border-[#F59E0B]/70'
            : 'bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-[#365B43]'
        }`}
      >
        <div className="flex items-center justify-between gap-1">
          <span
            className={`text-[10px] font-black uppercase tracking-wider ${
              isJointMode && !isRootJoint
                ? 'text-amber-700 dark:text-[#FBBF24]'
                : 'text-emerald-900 dark:text-[#F3C454]'
            }`}
          >
            {isJointMode
              ? isRootJoint
                ? 'Root Joint · Pinned Anchor'
                : `${getJointFullLabel(activeJointIndex, totalJoints)} Physics`
              : 'Chain Physics (Root → Tip)'}
          </span>
          {isJointMode && !isRootJoint && (
            <span className="text-[9px] font-bold text-[#FDE68A]/80">
              {effectiveJoint?.hasOverride ? 'Custom Override' : 'Inherited from Falloff'}
            </span>
          )}
        </div>

        {isRootJoint ? (
          <div className="rounded-lg bg-[#0B1710]/70 border border-[#365B43] px-2.5 py-2 text-[10px] text-[#B9D0BD] space-y-1.5">
            <p className="leading-snug">
              The orange root anchor follows the character&apos;s skeleton directly so the base stays attached.
            </p>
            {totalJoints > 1 && (
              <button
                type="button"
                onClick={() => onSelectJointIndex?.(1)}
                className="px-2 py-1 rounded-md bg-[#F59E0B] text-slate-950 text-[10px] font-black"
              >
                Edit Joint 1 Physics →
              </button>
            )}
          </div>
        ) : (
          <>
            <SliderNumericPair
              label={
                isJointMode && effectiveJoint?.overriddenFields.stiffness
                  ? 'Stiffness (custom)'
                  : 'Stiffness'
              }
              value={isJointMode && effectiveJoint ? effectiveJoint.stiffness : chain.stiffness}
              min={0}
              max={1}
              step={0.02}
              onChange={(stiffness) => {
                if (isJointMode) {
                  updateSelectedJointOverride({ stiffness });
                } else {
                  onUpdateChain({ stiffness, presetId: undefined });
                }
              }}
            />
            <SliderNumericPair
              label={
                isJointMode && effectiveJoint?.overriddenFields.damping
                  ? 'Damping (custom)'
                  : 'Damping'
              }
              value={isJointMode && effectiveJoint ? effectiveJoint.damping : chain.damping}
              min={0}
              max={1}
              step={0.02}
              onChange={(damping) => {
                if (isJointMode) {
                  updateSelectedJointOverride({ damping });
                } else {
                  onUpdateChain({ damping, presetId: undefined });
                }
              }}
            />
            <SliderNumericPair
              label={
                isJointMode && effectiveJoint?.overriddenFields.gravity
                  ? 'Gravity (custom)'
                  : 'Gravity'
              }
              value={isJointMode && effectiveJoint ? effectiveJoint.gravity : chain.gravity}
              min={-1}
              max={1}
              step={0.02}
              onChange={(gravity) => {
                if (isJointMode) {
                  updateSelectedJointOverride({ gravity });
                } else {
                  onUpdateChain({ gravity, presetId: undefined });
                }
              }}
            />
            <SliderNumericPair
              label={
                isJointMode && effectiveJoint?.overriddenFields.windDrag
                  ? 'Wind / Drag (custom)'
                  : 'Wind / Drag'
              }
              value={isJointMode && effectiveJoint ? effectiveJoint.windDrag : chain.windDrag}
              min={0}
              max={1}
              step={0.02}
              onChange={(windDrag) => {
                if (isJointMode) {
                  updateSelectedJointOverride({ windDrag });
                } else {
                  onUpdateChain({ windDrag, presetId: undefined });
                }
              }}
            />
          </>
        )}
      </div>

      {/* Root-to-Tip Falloff Curve (interactive joint dots) */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            Root → Tip Falloff
          </span>
          <span className="text-[9px] font-bold text-[#9CB0A3]">Click dot to select joint</span>
        </div>

        <div className="rounded-lg bg-[#0B1710] border border-[#365B43]/70 p-1.5 space-y-1">
          <svg viewBox="0 0 120 40" className="w-full h-11 overflow-visible">
            <line
              x1="6"
              y1="34"
              x2="114"
              y2="34"
              stroke="#365B43"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <polygon points={svgAreaPoints} fill="#38BDF8" fillOpacity="0.14" />
            <polyline
              fill="none"
              stroke="#38BDF8"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={svgPoints}
            />
            {jointPlotNodes.map((pt) => {
              const isSelected = activeJointIndex === pt.idx;
              const fill = isSelected
                ? '#FDE047'
                : pt.idx === 0
                ? '#F97316'
                : pt.hasOverride
                ? '#F59E0B'
                : '#38BDF8';
              return (
                <g
                  key={pt.idx}
                  onClick={() => onSelectJointIndex?.(pt.idx)}
                  className="cursor-pointer"
                >
                  {isSelected && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="5.5"
                      fill="none"
                      stroke="#FDE047"
                      strokeWidth="1.2"
                      strokeOpacity="0.85"
                    />
                  )}
                  {pt.idx === 0 ? (
                    <rect
                      x={pt.x - 2.6}
                      y={pt.y - 2.6}
                      width="5.2"
                      height="5.2"
                      rx="1"
                      fill={fill}
                    />
                  ) : (
                    <circle cx={pt.x} cy={pt.y} r={isSelected ? 3.2 : 2.5} fill={fill} />
                  )}
                </g>
              );
            })}
          </svg>
          <div className="flex items-center justify-between text-[8.5px] font-bold px-1">
            <span className="text-[#F97316]">Root · Firm</span>
            <span className="text-[#7DD3FC]">Tip · Free Sway</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1">
          {FALLOFF_OPTIONS.map((opt) => {
            const active = chain.falloffCurve === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdateChain({ falloffCurve: opt.id, presetId: undefined })}
                title={opt.desc}
                className={`py-1 px-1 rounded-lg text-[9px] font-black border leading-tight ${
                  active
                    ? 'bg-[#0C4A6E] text-[#7DD3FC] border-[#38BDF8]'
                    : 'bg-[#E6F0E4] dark:bg-[#15251B] text-slate-700 dark:text-[#9CB0A3] border-[#365B43]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <p className="text-[9px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
          Drag any cyan handle or the orange root cube in 3D, or click a joint bead to tune its individual stiffness, damping, gravity, wind, and radius.
        </p>
      </div>
    </div>
  );
};
