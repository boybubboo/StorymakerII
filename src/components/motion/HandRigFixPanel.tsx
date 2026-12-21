import React, { useEffect, useMemo, useState } from 'react';
import {
  Crosshair,
  Eye,
  FlipHorizontal2,
  Hand,
  Move,
  RotateCcw,
  RotateCw,
  ScanSearch,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  FingerBoneKey,
  HandRigCalibration,
  HandSideKey,
} from '../../types/maker';
import {
  FINGER_BONE_KEYS,
  FINGER_COLORS,
  type HandCalibrationSummary,
} from '../../three/animation/handRigCalibration';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

const FINGER_LABELS: Record<FingerBoneKey, string> = {
  thumb: 'Thumb',
  index: 'Index',
  middle: 'Middle',
  ring: 'Ring',
  pinky: 'Pinky',
};

export interface HandRigFixPanelProps {
  activeSide: HandSideKey;
  handXrayMode: boolean;
  handFixMode: boolean;
  handFixGizmoMode: 'translate' | 'rotate';
  selectedBoneName: string | null;
  calibration?: HandRigCalibration;
  summary: HandCalibrationSummary | null;
  hasCustomAsset: boolean;
  onChangeSide: (side: HandSideKey) => void;
  onZoomHand: (side: HandSideKey) => void;
  onResetCamera: () => void;
  onToggleHandXray: () => void;
  onToggleHandFixMode: () => void;
  onChangeGizmoMode: (mode: 'translate' | 'rotate') => void;
  onSelectBone: (boneName: string | null, side?: HandSideKey) => void;
  onAutoAlignAndReskin: (side: HandSideKey) => void;
  onReweightHand: (side: HandSideKey, sharpness: number, palmBlend: number) => void;
  onNudgeBone: (
    side: HandSideKey,
    boneName: string,
    posDelta: [number, number, number]
  ) => void;
  onMirrorHand: (sourceSide: HandSideKey) => void;
  onResetHand: (side: HandSideKey) => void;
  onToggleExcludeFinger?: (side: HandSideKey, finger: FingerBoneKey) => void;
}

export const HandRigFixPanel: React.FC<HandRigFixPanelProps> = ({
  activeSide,
  handXrayMode,
  handFixMode,
  handFixGizmoMode,
  selectedBoneName,
  calibration,
  summary,
  hasCustomAsset,
  onChangeSide,
  onZoomHand,
  onResetCamera,
  onToggleHandXray,
  onToggleHandFixMode,
  onChangeGizmoMode,
  onSelectBone,
  onAutoAlignAndReskin,
  onReweightHand,
  onNudgeBone,
  onMirrorHand,
  onResetHand,
  onToggleExcludeFinger,
}) => {
  const sideCal = calibration?.[activeSide];
  const excludedFingers = useMemo<FingerBoneKey[]>(
    () => sideCal?.excludedFingers ?? [],
    [sideCal?.excludedFingers]
  );
  const excludedSet = useMemo(() => new Set<FingerBoneKey>(excludedFingers), [excludedFingers]);
  const [sharpness, setSharpness] = useState<number>(sideCal?.weightSharpness ?? 1.0);
  const [palmBlend, setPalmBlend] = useState<number>(sideCal?.palmBlendRadius ?? 1.0);

  useEffect(() => {
    setSharpness(sideCal?.weightSharpness ?? 1.0);
    setPalmBlend(sideCal?.palmBlendRadius ?? 1.0);
  }, [activeSide, sideCal?.weightSharpness, sideCal?.palmBlendRadius]);

  const selectableBones = useMemo(() => {
    const out: { name: string; label: string; color: string; finger: FingerBoneKey | 'wrist' }[] = [];
    if (!summary) return out;
    if (summary.handBoneName) {
      out.push({
        name: summary.handBoneName,
        label: `Wrist (${summary.handBoneName})`,
        color: FINGER_COLORS.wrist,
        finger: 'wrist',
      });
    }
    for (const fk of FINGER_BONE_KEYS) {
      if (excludedSet.has(fk)) continue;
      const f = summary.fingers[fk];
      f.boneNames.forEach((bName, idx) => {
        out.push({
          name: bName,
          label: `${FINGER_LABELS[fk]} ${idx + 1} · ${bName}`,
          color: FINGER_COLORS[fk],
          finger: fk,
        });
      });
      if (f.tipBoneName) {
        out.push({
          name: f.tipBoneName,
          label: `${FINGER_LABELS[fk]} Tip · ${f.tipBoneName}`,
          color: FINGER_COLORS[fk],
          finger: fk,
        });
      }
    }
    return out;
  }, [summary, excludedSet]);

  const activeOffset = useMemo<[number, number, number]>(() => {
    if (!selectedBoneName || !sideCal?.boneOffsets?.[selectedBoneName]?.posDelta) {
      return [0, 0, 0];
    }
    return sideCal.boneOffsets[selectedBoneName].posDelta!;
  }, [selectedBoneName, sideCal]);

  const modifiedBoneCount = useMemo(() => {
    if (!sideCal?.boneOffsets) return 0;
    return Object.keys(sideCal.boneOffsets).length;
  }, [sideCal]);

  const hasSideFix = Boolean(sideCal && (sideCal.reweightFingers || modifiedBoneCount > 0));
  const otherSide: HandSideKey = activeSide === 'left' ? 'right' : 'left';

  if (!hasCustomAsset) {
    return null;
  }

  return (
    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Hand size={14} className="text-[#B45309] dark:text-[#F3C454] shrink-0" />
          <span className="text-[11px] font-black uppercase tracking-wider text-[#2D4B38] dark:text-[#B9D0BD] truncate">
            Hand X-Ray &amp; Finger Alignment
          </span>
        </div>
        {hasSideFix && (
          <span className="px-1.5 py-0.5 rounded-md bg-[#2BB673]/20 text-[#14532D] dark:text-[#4ADE80] text-[9px] font-black uppercase shrink-0">
            Fixed
          </span>
        )}
      </div>

      {/* Camera & X-Ray bar */}
      <div className="grid grid-cols-4 gap-1">
        <button
          type="button"
          onClick={() => onZoomHand('left')}
          className={`py-1.5 px-1 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
            activeSide === 'left' && handXrayMode ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
          title="Zoom straight onto the Left Hand in X-Ray rest pose"
        >
          <ScanSearch size={11} />
          <span>L Hand</span>
        </button>
        <button
          type="button"
          onClick={() => onZoomHand('right')}
          className={`py-1.5 px-1 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
            activeSide === 'right' && handXrayMode ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
          title="Zoom straight onto the Right Hand in X-Ray rest pose"
        >
          <ScanSearch size={11} />
          <span>R Hand</span>
        </button>
        <button
          type="button"
          onClick={onToggleHandXray}
          className={`py-1.5 px-1 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
            handXrayMode ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARKER
          }`}
          title="Make the hand translucent and draw all 5 finger bone chains on top"
        >
          <Eye size={11} />
          <span>X-Ray</span>
        </button>
        <button
          type="button"
          onClick={onResetCamera}
          className={`py-1.5 px-1 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
          title="Reset camera to full character view"
        >
          <Crosshair size={11} />
          <span>Full</span>
        </button>
      </div>

      {/* Side selector + Detected 5-finger status chips */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <div className="inline-flex rounded-lg overflow-hidden border border-[#365B43]">
            {(['left', 'right'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onChangeSide(s)}
                className={`px-2 py-0.5 font-black uppercase ${
                  activeSide === s
                    ? 'bg-[#F3C454] text-[#171C18]'
                    : 'bg-[#15251B] text-[#DCE8DC] hover:bg-[#243C2E]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <span className="text-[#41644D] dark:text-[#9CB8A5] font-bold tabular-nums">
            {summary
              ? excludedFingers.length > 0
                ? `${Math.max(0, summary.detectedFingerCount - excludedFingers.filter((k) => summary.fingers[k].segmentCount > 0).length)} active · ${excludedFingers.length} ignored · ${summary.handVertexCount.toLocaleString()} verts`
                : `${summary.detectedFingerCount}/5 fingers · ${summary.handVertexCount.toLocaleString()} verts`
              : 'Loading hand rig…'}
          </span>
        </div>

        {summary && (
          <>
            <div className="grid grid-cols-5 gap-1">
              {FINGER_BONE_KEYS.map((fk) => {
                const info = summary.fingers[fk];
                const color = FINGER_COLORS[fk];
                const isExcluded = excludedSet.has(fk);
                const isSelected = Boolean(
                  !isExcluded &&
                    selectedBoneName &&
                    (info.boneNames.includes(selectedBoneName) || info.tipBoneName === selectedBoneName)
                );
                const firstBone = info.boneNames[0] ?? null;
                return (
                  <button
                    key={fk}
                    type="button"
                    disabled={!firstBone || isExcluded}
                    onClick={() => {
                      if (firstBone && !isExcluded) {
                        onSelectBone(firstBone, activeSide);
                      }
                    }}
                    className={`py-1 px-0.5 rounded-lg border text-center transition-all ${
                      isExcluded
                        ? 'bg-black/15 text-slate-500 border-dashed border-slate-400/50 opacity-60 line-through cursor-not-allowed'
                        : isSelected
                        ? 'bg-[#15251B] text-white border-[#F3C454] ring-1 ring-[#F3C454]'
                        : firstBone
                        ? 'bg-[#E6EFE4] dark:bg-[#15251B] text-[#17281E] dark:text-[#DCE8DC] border-[#365B43]/60 hover:border-[#F3C454]'
                        : 'bg-black/10 text-slate-500 border-transparent opacity-60 cursor-not-allowed'
                    }`}
                    title={
                      isExcluded
                        ? `${FINGER_LABELS[fk]} is ignored (0% skin weight)`
                        : firstBone
                        ? `Select ${FINGER_LABELS[fk]} (${info.segmentCount} segments)`
                        : `No ${FINGER_LABELS[fk]} bones found`
                    }
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: isExcluded ? '#64748B' : color }}
                      />
                      <span className="text-[9px] font-black leading-none">{FINGER_LABELS[fk]}</span>
                    </div>
                    <div className="text-[8px] font-bold opacity-75 mt-0.5 tabular-nums">
                      {isExcluded ? 'OFF' : info.segmentCount > 0 ? `${info.segmentCount}b` : '—'}
                    </div>
                  </button>
                );
              })}
            </div>
            {onToggleExcludeFinger && summary.detectedFingerCount >= 4 && (
              <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-[#E6EFE4]/70 dark:bg-[#15251B] border border-[#365B43]/60">
                <span className="text-[9px] font-black uppercase tracking-wide text-[#41644D] dark:text-[#9CB8A5] whitespace-nowrap">
                  Ignore Extra Bone:
                </span>
                <div className="flex items-center gap-1 flex-wrap justify-end">
                  {(['ring', 'pinky', 'middle', 'index'] as FingerBoneKey[]).map((fk) => {
                    if (summary.fingers[fk].segmentCount === 0) return null;
                    const ignored = excludedSet.has(fk);
                    return (
                      <button
                        key={fk}
                        type="button"
                        onClick={() => onToggleExcludeFinger(activeSide, fk)}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase transition-colors ${
                          ignored
                            ? 'bg-amber-500 text-[#171C18]'
                            : 'bg-[#0F1C14]/80 text-[#DCE8DC] hover:bg-[#243C2E]'
                        }`}
                        title={
                          ignored
                            ? `Re-enable ${FINGER_LABELS[fk]} bone`
                            : `Ignore extra ${FINGER_LABELS[fk]} bone (0% skin weight, hidden in X-Ray & skipped by Auto-Align)`
                        }
                      >
                        {ignored ? `${FINGER_LABELS[fk]} OFF` : FINGER_LABELS[fk]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* One-Click Auto-Align & Re-Skin */}
      <div className="space-y-1">
        <button
          type="button"
          disabled={!summary || summary.detectedFingerCount === 0}
          onClick={() => onAutoAlignAndReskin(activeSide)}
          className={`w-full py-2 px-3 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
        >
          <Wand2 size={13} />
          <span>
            Auto-Align &amp; Re-Skin {activeSide === 'left' ? 'Left' : 'Right'} Fingers
            {excludedFingers.length > 0 ? ` (${Math.max(0, summary ? summary.detectedFingerCount - excludedFingers.length : 4)} Active)` : ''}
          </span>
        </button>
        <p className="text-[9px] text-[#41644D] dark:text-[#9CB8A5] leading-tight text-center">
          Bones already centered in X-Ray? Skip Auto-Align and click Re-Skin below.
        </p>
      </div>

      {/* Interactive Re-Bind Drag Bones Controls */}
      <div className="p-2 rounded-xl bg-[#E6EFE4]/70 dark:bg-[#15251B] border border-[#365B43]/70 space-y-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!summary || summary.detectedFingerCount === 0}
            onClick={onToggleHandFixMode}
            className={`flex-1 py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${
              handFixMode ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARKER
            }`}
          >
            <Move size={11} />
            <span>{handFixMode ? 'Drag Bones: ON' : 'Drag Bones (Re-Bind)'}</span>
          </button>

          {handFixMode && (
            <div className="inline-flex rounded-lg overflow-hidden border border-[#365B43] shrink-0">
              <button
                type="button"
                onClick={() => onChangeGizmoMode('translate')}
                className={`px-2 py-1 text-[10px] font-black inline-flex items-center gap-1 ${
                  handFixGizmoMode === 'translate'
                    ? 'bg-[#F3C454] text-[#171C18]'
                    : 'bg-[#0F1C14] text-[#DCE8DC]'
                }`}
                title="Move finger bone inside mesh (rest mesh stays frozen)"
              >
                <Move size={10} />
                <span>Move</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeGizmoMode('rotate')}
                className={`px-2 py-1 text-[10px] font-black inline-flex items-center gap-1 ${
                  handFixGizmoMode === 'rotate'
                    ? 'bg-[#F3C454] text-[#171C18]'
                    : 'bg-[#0F1C14] text-[#DCE8DC]'
                }`}
                title="Rotate finger bone rest axis inside mesh"
              >
                <RotateCw size={10} />
                <span>Rot</span>
              </button>
            </div>
          )}
        </div>

        {/* Bone Selector Dropdown */}
        {selectableBones.length > 0 && (
          <select
            value={selectedBoneName ?? ''}
            onChange={(e) => onSelectBone(e.target.value || null, activeSide)}
            className="w-full px-2 py-1 rounded-lg bg-[#0F1C14] border border-[#365B43] text-[10px] font-bold text-[#DCE8DC] focus:outline-none focus:border-[#F3C454]"
            aria-label="Select hand or finger bone to adjust"
          >
            <option value="">Click a bone sphere or pick bone…</option>
            {selectableBones.map((b) => (
              <option key={b.name} value={b.name}>
                {b.label}
              </option>
            ))}
          </select>
        )}

        {/* Fine-Tune X / Y / Z Nudge Sliders for Selected Bone */}
        {selectedBoneName && (
          <div className="space-y-1 pt-0.5">
            {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
              const mmVal = Math.round(activeOffset[idx] * 1000 * 2) / 2;
              return (
                <div key={axis} className="flex items-center gap-2 text-[10px]">
                  <span className="w-3 font-black text-[#41644D] dark:text-[#B9D0BD]">
                    {axis}
                  </span>
                  <input
                    type="range"
                    min={-40}
                    max={40}
                    step={0.5}
                    value={Math.max(-40, Math.min(40, mmVal))}
                    onChange={(e) => {
                      const nextMm = Number(e.target.value);
                      const nextDelta: [number, number, number] = [
                        activeOffset[0],
                        activeOffset[1],
                        activeOffset[2],
                      ];
                      nextDelta[idx] = Number((nextMm / 1000).toFixed(6));
                      onNudgeBone(activeSide, selectedBoneName, nextDelta);
                    }}
                    className="flex-1 accent-[#F3C454]"
                    aria-label={`${axis} offset in millimeters`}
                  />
                  <span className="w-12 text-right font-bold tabular-nums text-[#17281E] dark:text-[#DCE8DC]">
                    {mmVal >= 0 ? `+${mmVal.toFixed(1)}` : mmVal.toFixed(1)}
                  </span>
                </div>
              );
            })}
            <p className="text-[9px] text-[#41644D] dark:text-[#9CB8A5] leading-tight">
              Moves the bone inside the frozen rest mesh (mm). Re-skin after big shifts.
            </p>
          </div>
        )}
      </div>

      {/* Weight Re-Skinning */}
      <div className="p-2 rounded-xl bg-[#E6EFE4]/70 dark:bg-[#15251B] border border-[#365B43]/70 space-y-1.5">
        <div className="flex items-center gap-2 text-[10px]">
          <span className="w-16 font-black text-[#2D4B38] dark:text-[#B9D0BD] shrink-0">
            Tightness
          </span>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.05}
            value={sharpness}
            onChange={(e) => setSharpness(Number(e.target.value))}
            className="flex-1 accent-[#38BDF8]"
            aria-label="Finger weight tightness"
          />
          <span className="w-8 text-right font-bold tabular-nums text-[#17281E] dark:text-[#DCE8DC]">
            {sharpness.toFixed(2)}
          </span>
        </div>
        <div className="flex items-center gap-2 text-[10px]">
          <span className="w-16 font-black text-[#2D4B38] dark:text-[#B9D0BD] shrink-0">
            Palm Blend
          </span>
          <input
            type="range"
            min={0.4}
            max={1.8}
            step={0.05}
            value={palmBlend}
            onChange={(e) => setPalmBlend(Number(e.target.value))}
            className="flex-1 accent-[#2BB673]"
            aria-label="Palm blend radius"
          />
          <span className="w-8 text-right font-bold tabular-nums text-[#17281E] dark:text-[#DCE8DC]">
            {palmBlend.toFixed(2)}
          </span>
        </div>
        <button
          type="button"
          disabled={!summary || summary.detectedFingerCount === 0}
          onClick={() => onReweightHand(activeSide, sharpness, palmBlend)}
          className={`w-full py-1.5 px-2.5 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1.5 disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
        >
          <Sparkles size={11} />
          <span>Re-Skin {activeSide === 'left' ? 'Left' : 'Right'} Hand Weights</span>
        </button>
      </div>

      {/* Footer Actions: Mirror & Reset */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={!hasSideFix}
          onClick={() => onMirrorHand(activeSide)}
          className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
          title={`Copy ${activeSide} hand fix to ${otherSide} hand (mirrored)`}
        >
          <FlipHorizontal2 size={11} />
          <span>Mirror {activeSide === 'left' ? 'L→R' : 'R→L'}</span>
        </button>
        <button
          type="button"
          disabled={!hasSideFix}
          onClick={() => onResetHand(activeSide)}
          className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 disabled:opacity-40 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
          title={`Restore original GLB bones & weights for ${activeSide} hand`}
        >
          <RotateCcw size={11} />
          <span>Reset {activeSide === 'left' ? 'Left' : 'Right'}</span>
        </button>
      </div>

      {modifiedBoneCount > 0 && (
        <div className="text-[9px] font-bold text-[#41644D] dark:text-[#9CB8A5] text-center tabular-nums">
          {modifiedBoneCount} bone offset{modifiedBoneCount === 1 ? '' : 's'} saved on {activeSide} hand
          {sideCal?.reweightFingers ? ' · custom skin weights active' : ''}
        </div>
      )}
    </div>
  );
};
