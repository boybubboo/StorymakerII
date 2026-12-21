import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Flag,
  Maximize2,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type {
  StoryAnimationLayer,
  StoryBeatMarker,
  StoryCurveInterpolation,
  StoryFps,
  StorySceneItem,
  StorySceneKeyframe,
} from '../../types/maker';
import { clampNum, type StoryModifyContext } from './storyHelpers';
import {
  applyCurvePresetToKeyframes,
  buildCurveSeriesForSelection,
  type CurveChannelGroup,
  type CurveSeriesDef,
  extractAnimatedBonesForLayer,
  getSegmentBezierHandles,
  optimizeCurveSeriesKeyframes,
  removePeaksCurveSeriesKeyframes,
  smoothCurveSeriesKeyframes,
} from './storyLayerCurveHelpers';

interface StoryCurveEditorProps {
  targetItem: StorySceneItem | null;
  activeLayer: StoryAnimationLayer | null;
  playhead: number;
  durationSec: number;
  fps: StoryFps;
  zoom: number;
  rulerTicks: { norm: number; label: string; major: boolean }[];
  scrollWrapRef: React.RefObject<HTMLDivElement | null>;
  modifyContext: StoryModifyContext;
  beats: StoryBeatMarker[];
  onScrub: (timeNorm: number) => void;
  onChangeZoom: (zoom: number) => void;
  onSelectKeyframe: (itemId: string, keyframeId: string) => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onUpdateLayerKeyframes: (
    itemId: string,
    layerId: string,
    nextKeyframes: StorySceneKeyframe[],
    undoOpt?:
      | boolean
      | { recordUndo?: boolean; label?: string; coalesceKey?: string; coalesceWindowMs?: number }
  ) => void;
}

type CleanupToolKind = 'optimize' | 'smooth' | 'peaks' | null;

const CURVE_PRESET_BUTTONS: { id: StoryCurveInterpolation; label: string; title: string }[] = [
  { id: 'linear', label: 'Linear', title: 'Straight constant-speed interpolation' },
  { id: 'smooth', label: 'Smooth', title: 'Auto-ease smooth Bezier tangents' },
  { id: 'snappy', label: 'Snappy', title: 'Fast ease-out arrival curve' },
  { id: 'stepped', label: 'Stepped', title: 'Hold previous key value until next key' },
];

const CHANNEL_CHIPS: {
  id: CurveChannelGroup;
  label: string;
  swatch: string;
}[] = [
  { id: 'pos', label: 'Pos X/Y/Z', swatch: '#F43F5E' },
  { id: 'rot', label: 'Rot X/Y/Z', swatch: '#2BB673' },
  { id: 'scale', label: 'Scale', swatch: '#A855F7' },
  { id: 'face', label: 'Face/Viseme', swatch: '#F3C454' },
];

export const StoryCurveEditor: React.FC<StoryCurveEditorProps> = ({
  targetItem,
  activeLayer,
  playhead,
  durationSec,
  zoom,
  rulerTicks,
  scrollWrapRef,
  modifyContext,
  beats,
  onScrub,
  onChangeZoom,
  onSelectKeyframe,
  onJumpToBeat,
  onUpdateLayerKeyframes,
}) => {
  const [selectedBoneIds, setSelectedBoneIds] = useState<string[]>([]);
  const [enabledGroups, setEnabledGroups] = useState<Record<CurveChannelGroup, boolean>>({
    pos: true,
    rot: true,
    scale: false,
    face: true,
  });
  const [activeCleanup, setActiveCleanup] = useState<CleanupToolKind>(null);
  const [cleanupStrength, setCleanupStrength] = useState(0.35);
  const [manualYRange, setManualYRange] = useState<{ min: number; max: number } | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: 120,
  });

  const svgWrapRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<
    | { mode: 'scrub' }
    | {
        mode: 'keyframe';
        kfId: string;
        series: CurveSeriesDef;
        startX: number;
        startY: number;
        origTime: number;
        origVal: number;
        yMin: number;
        yMax: number;
        moved: boolean;
        dragSessionKey: string;
      }
    | {
        mode: 'tangent';
        kfId: string;
        side: 'in' | 'out';
        series: CurveSeriesDef;
        kfTime: number;
        kfVal: number;
        minDt: number;
        maxDt: number;
        yMin: number;
        yMax: number;
        moved: boolean;
        dragSessionKey: string;
      }
    | null
  >(null);

  useEffect(() => {
    const el = svgWrapRef.current;
    if (!el) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        setCanvasSize({ width: r.width, height: r.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [zoom]);

  const animatedBones = useMemo(
    () => (activeLayer ? extractAnimatedBonesForLayer(activeLayer) : []),
    [activeLayer]
  );

  useEffect(() => {
    setSelectedBoneIds((prev) => {
      const validSet = new Set(animatedBones.map((b) => b.id));
      const kept = prev.filter((id) => validSet.has(id));
      if (kept.length > 0) return kept;
      return animatedBones.length > 0 ? [animatedBones[0].id] : [];
    });
    setManualYRange(null);
  }, [activeLayer?.id, animatedBones]);

  const sortedKeyframes = useMemo(() => {
    if (!activeLayer) return [];
    return [...activeLayer.keyframes].sort((a, b) => a.time - b.time);
  }, [activeLayer]);

  const activeSeries = useMemo(
    () => buildCurveSeriesForSelection(selectedBoneIds, enabledGroups),
    [selectedBoneIds, enabledGroups]
  );

  const selectedKfId =
    modifyContext?.kind === 'keyframe' && modifyContext.itemId === targetItem?.id
      ? modifyContext.keyframeId
      : null;

  const selectedKf = useMemo(
    () => sortedKeyframes.find((k) => k.id === selectedKfId) ?? null,
    [sortedKeyframes, selectedKfId]
  );

  // Compute tight Y bounds across all visible curves + handles
  const autoYRange = useMemo(() => {
    if (sortedKeyframes.length === 0 || activeSeries.length === 0) {
      return { min: -10, max: 10 };
    }
    let min = Infinity;
    let max = -Infinity;
    for (const ser of activeSeries) {
      for (let i = 0; i < sortedKeyframes.length; i++) {
        const v = ser.read(sortedKeyframes[i]);
        if (v < min) min = v;
        if (v > max) max = v;
        if (i < sortedKeyframes.length - 1) {
          const k0 = sortedKeyframes[i];
          const k1 = sortedKeyframes[i + 1];
          const v0 = ser.read(k0);
          const v1 = ser.read(k1);
          const h = getSegmentBezierHandles(k0, k1, ser.key, v0, v1);
          if (v0 + h.outDv < min) min = v0 + h.outDv;
          if (v0 + h.outDv > max) max = v0 + h.outDv;
          if (v1 + h.inDv < min) min = v1 + h.inDv;
          if (v1 + h.inDv > max) max = v1 + h.inDv;
        }
      }
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      return { min: -10, max: 10 };
    }
    const span = Math.max(0.5, max - min);
    const pad = span * 0.18;
    return { min: min - pad, max: max + pad };
  }, [sortedKeyframes, activeSeries]);

  const yRange = manualYRange ?? autoYRange;

  const padY = 10;
  const plotH = Math.max(24, canvasSize.height - padY * 2);
  const valToY = (val: number) => {
    const span = Math.max(1e-4, yRange.max - yRange.min);
    const norm = (val - yRange.min) / span;
    return padY + (1 - norm) * plotH;
  };
  const yToVal = (yPx: number) => {
    const span = Math.max(1e-4, yRange.max - yRange.min);
    const norm = 1 - (yPx - padY) / plotH;
    return yRange.min + norm * span;
  };

  const handleBoneClick = (boneId: string, multi: boolean) => {
    setManualYRange(null);
    setSelectedBoneIds((prev) => {
      if (!multi) return [boneId];
      if (prev.includes(boneId)) {
        return prev.length > 1 ? prev.filter((id) => id !== boneId) : prev;
      }
      return [...prev, boneId];
    });
  };

  const handleFitView = () => {
    setManualYRange(null);
    if (selectedKfId && sortedKeyframes.length > 1) {
      const idx = sortedKeyframes.findIndex((k) => k.id === selectedKfId);
      if (idx >= 0 && scrollWrapRef.current) {
        const k = sortedKeyframes[idx];
        const sw = scrollWrapRef.current;
        const targetScroll = k.time * sw.scrollWidth - sw.clientWidth * 0.5;
        sw.scrollLeft = Math.max(0, targetScroll);
        return;
      }
    }
    onChangeZoom(1);
    if (scrollWrapRef.current) scrollWrapRef.current.scrollLeft = 0;
  };

  const handleApplyPreset = (preset: StoryCurveInterpolation) => {
    if (!targetItem || !activeLayer || sortedKeyframes.length === 0) return;
    const channelKeys = activeSeries.map((s) => s.key);
    const targetIds = selectedKfId ? [selectedKfId] : null;
    const nextKfs = applyCurvePresetToKeyframes(
      activeLayer.keyframes,
      targetIds,
      channelKeys,
      preset
    );
    onUpdateLayerKeyframes(targetItem.id, activeLayer.id, nextKfs, true);
  };

  const handleApplyCleanup = () => {
    if (!targetItem || !activeLayer || !activeCleanup || activeSeries.length === 0) return;
    let nextKfs = activeLayer.keyframes;
    if (activeCleanup === 'optimize') {
      nextKfs = optimizeCurveSeriesKeyframes(activeLayer.keyframes, activeSeries, cleanupStrength);
    } else if (activeCleanup === 'smooth') {
      nextKfs = smoothCurveSeriesKeyframes(activeLayer.keyframes, activeSeries, cleanupStrength);
    } else if (activeCleanup === 'peaks') {
      nextKfs = removePeaksCurveSeriesKeyframes(activeLayer.keyframes, activeSeries, cleanupStrength);
    }
    onUpdateLayerKeyframes(targetItem.id, activeLayer.id, nextKfs, true);
    setManualYRange(null);
  };

  const activePresetOnSelection: StoryCurveInterpolation | null =
    selectedKf?.holdPose
      ? 'stepped'
      : selectedKf?.curvePreset ?? null;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#E6F0E4] dark:bg-[#0B1710] overflow-hidden">
      {/* Top Bar: Presets + Cleanup Tools + Channel Toggles + Fit View */}
      <div className="shrink-0 px-2.5 py-1 bg-[#D3E3D0] dark:bg-[#102016] border-b border-[#365B43] flex flex-wrap items-center justify-between gap-1.5">
        {/* Left: One-Click Curve Presets & Cleanup Tools */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="inline-flex items-center rounded-lg bg-[#0B1710] border border-[#365B43] p-0.5 gap-0.5">
            {CURVE_PRESET_BUTTONS.map((p) => {
              const isAct = activePresetOnSelection === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  title={p.title}
                  disabled={!activeLayer || sortedKeyframes.length === 0}
                  onClick={() => handleApplyPreset(p.id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-extrabold whitespace-nowrap transition-colors disabled:opacity-40 ${
                    isAct
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'text-[#DCE8DC] hover:text-[#F3C454]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="w-px h-4 bg-[#365B43] mx-0.5" />

          {/* Cleanup Tools */}
          <button
            type="button"
            disabled={!activeLayer || sortedKeyframes.length < 3}
            onClick={() => setActiveCleanup((c) => (c === 'optimize' ? null : 'optimize'))}
            title="Reduce redundant keyframes while preserving motion shape"
            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap inline-flex items-center gap-1 border disabled:opacity-40 ${
              activeCleanup === 'optimize'
                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
            }`}
          >
            <Zap size={10} />
            <span>Optimize</span>
          </button>

          <button
            type="button"
            disabled={!activeLayer || sortedKeyframes.length < 3}
            onClick={() => setActiveCleanup((c) => (c === 'smooth' ? null : 'smooth'))}
            title="Soften jittery or noisy curves"
            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap inline-flex items-center gap-1 border disabled:opacity-40 ${
              activeCleanup === 'smooth'
                ? 'bg-[#2BB673] text-[#09150E] border-[#09150E]'
                : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#2BB673]'
            }`}
          >
            <Sparkles size={10} />
            <span>Smooth</span>
          </button>

          <button
            type="button"
            disabled={!activeLayer || sortedKeyframes.length < 3}
            onClick={() => setActiveCleanup((c) => (c === 'peaks' ? null : 'peaks'))}
            title="Flatten sudden unwanted spikes or pops"
            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap inline-flex items-center gap-1 border disabled:opacity-40 ${
              activeCleanup === 'peaks'
                ? 'bg-[#38BDF8] text-[#071620] border-[#071620]'
                : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#38BDF8]'
            }`}
          >
            <TrendingUp size={10} />
            <span>Remove Peaks</span>
          </button>

          {/* Inline Strength / Tolerance Slider when a Cleanup Tool is Active */}
          {activeCleanup && (
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-[#0B1710] border border-[#F3C454]/70">
              <SlidersHorizontal size={10} className="text-[#F3C454]" />
              <span className="text-[10px] font-bold text-[#DCE8DC] whitespace-nowrap">
                {activeCleanup === 'optimize' ? 'Tolerance' : 'Strength'}
              </span>
              <input
                type="range"
                aria-label="Cleanup tool strength"
                min={0.05}
                max={1}
                step={0.05}
                value={cleanupStrength}
                onChange={(e) => setCleanupStrength(Number(e.target.value))}
                className="w-16 accent-[#F3C454] cursor-pointer"
              />
              <span className="font-mono tabular-nums text-[10px] font-black text-[#F3C454] w-8 text-right">
                {Math.round(cleanupStrength * 100)}%
              </span>
              <button
                type="button"
                onClick={handleApplyCleanup}
                className="px-2 py-0.5 rounded bg-[#F3C454] text-[#171C18] text-[10px] font-black uppercase hover:bg-[#F7D37A]"
              >
                Apply
              </button>
            </div>
          )}
        </div>

        {/* Right: Color-Coded Channel Filters + Fit View */}
        <div className="flex flex-wrap items-center gap-1">
          {CHANNEL_CHIPS.map((ch) => {
            const on = enabledGroups[ch.id];
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() =>
                  setEnabledGroups((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }))
                }
                className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold whitespace-nowrap inline-flex items-center gap-1 border transition-colors ${
                  on
                    ? 'bg-[#15251B] text-[#EFF7F0] border-[#365B43]'
                    : 'bg-[#0B1710]/60 text-[#6F8777] border-[#365B43]/50 opacity-65'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-sm shrink-0"
                  style={{ backgroundColor: ch.swatch }}
                />
                <span>{ch.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleFitView}
            title="Fit View / Frame Selected Curves"
            className="px-2 py-0.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454] hover:border-[#F3C454] text-[10px] font-black whitespace-nowrap inline-flex items-center gap-1"
          >
            <Maximize2 size={10} />
            <span>Fit View</span>
          </button>
        </div>
      </div>

      {/* Main Split: Left Animated Bones/Channels Sidebar + Right Shared Ruler & Curve Canvas */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Sidebar: Animated Bones / Channels Only */}
        <div className="w-40 sm:w-44 shrink-0 border-r-2 border-[#365B43] bg-[#D3E3D0] dark:bg-[#122218] flex flex-col min-h-0">
          <div className="h-7 px-2.5 border-b border-[#365B43] flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3] shrink-0">
            <span>Animated Channels</span>
            <span className="truncate max-w-[60px] text-right text-[#D99B26] dark:text-[#F3C454]">
              {activeLayer?.name ?? 'Base'}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-1.5 space-y-1">
            {animatedBones.length === 0 ? (
              <div className="p-2 rounded-lg border border-dashed border-[#365B43] text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-relaxed">
                No animated keys on this layer yet. Move a joint or transform with Auto-Key or + Key.
              </div>
            ) : (
              animatedBones.map((bone) => {
                const isSel = selectedBoneIds.includes(bone.id);
                return (
                  <button
                    key={bone.id}
                    type="button"
                    onClick={(e) => handleBoneClick(bone.id, e.shiftKey || e.ctrlKey || e.metaKey)}
                    title="Click to isolate · Shift/Ctrl-click to compare"
                    className={`w-full px-2 py-1 rounded-lg border text-left flex items-center justify-between gap-1.5 text-[11px] font-bold transition-colors ${
                      isSel
                        ? 'bg-[#F3C454]/20 border-[#F3C454] text-slate-900 dark:text-[#FFF5C8]'
                        : 'bg-[#E6F0E4]/70 dark:bg-[#0D1A12] border-[#365B43]/70 text-slate-700 dark:text-[#C5D6C8] hover:border-[#F3C454]/60'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0 truncate">
                      <Activity
                        size={10}
                        className={isSel ? 'text-[#F3C454] shrink-0' : 'text-[#2BB673] shrink-0'}
                      />
                      <span className="truncate">{bone.label}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[9px] text-slate-500 dark:text-[#9CB0A3] shrink-0">
                      {bone.keyCount}k
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Scrollable Zoomed Shared Ruler + Bezier Curve Canvas */}
        <div
          ref={scrollWrapRef}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden maker-scroll relative bg-[#08130D]"
        >
          <div
            style={{ width: `${zoom * 100}%` }}
            className="h-full flex flex-col relative min-w-full"
          >
            {/* Shared Time Ruler (Synced with TIMELINE) */}
            <div
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                dragRef.current = { mode: 'scrub' };
                const rect = e.currentTarget.getBoundingClientRect();
                onScrub(clampNum((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1));
              }}
              onPointerMove={(e) => {
                const d = dragRef.current;
                if (!d || d.mode !== 'scrub' || e.buttons !== 1) return;
                const rect = e.currentTarget.getBoundingClientRect();
                onScrub(clampNum((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1));
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                dragRef.current = null;
              }}
              className="h-7 shrink-0 bg-[#C7DAC3] dark:bg-[#0B1710] border-b border-[#365B43] relative cursor-ew-resize select-none touch-none"
            >
              {rulerTicks.map((t, i) => (
                <div
                  key={i}
                  style={{ left: `${t.norm * 100}%` }}
                  className="absolute top-0 bottom-0 pointer-events-none"
                >
                  <div
                    className={`w-px ${
                      t.major ? 'h-3 bg-[#365B43]' : 'h-2 bg-[#365B43]/60'
                    }`}
                  />
                  <span className="absolute top-3 left-1 text-[9px] font-mono tabular-nums text-slate-700 dark:text-[#9CB0A3] whitespace-nowrap">
                    {t.label}
                  </span>
                </div>
              ))}

              {beats.map((beat) => (
                <button
                  key={beat.id}
                  type="button"
                  style={{ left: `${beat.time * 100}%` }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onJumpToBeat(beat)}
                  title={`Beat: ${beat.name}`}
                  className="absolute top-0.5 -translate-x-1/2 px-1.5 py-0.5 rounded text-[9px] font-black inline-flex items-center gap-0.5 bg-[#173323] text-[#6EE7B7] border border-[#2BB673] z-20"
                >
                  <Flag size={8} />
                  <span className="max-w-[64px] truncate">{beat.name}</span>
                </button>
              ))}
            </div>

            {/* Dark Curve Canvas */}
            <div
              ref={svgWrapRef}
              onPointerMove={(e) => {
                const drag = dragRef.current;
                if (!drag || drag.mode === 'scrub' || e.buttons !== 1 || !targetItem || !activeLayer) {
                  return;
                }
                const rect = e.currentTarget.getBoundingClientRect();
                const w = Math.max(1, rect.width);

                if (drag.mode === 'keyframe') {
                  if (
                    Math.abs(e.clientX - drag.startX) >= 2 ||
                    Math.abs(e.clientY - drag.startY) >= 2
                  ) {
                    drag.moved = true;
                  }
                  if (!drag.moved) return;
                  const nextTime = Number(
                    clampNum((e.clientX - rect.left) / w, 0, 1).toFixed(3)
                  );
                  // Keep Y mapping stable during drag using captured yMin/yMax
                  const span = Math.max(1e-4, drag.yMax - drag.yMin);
                  const yNorm = 1 - (e.clientY - rect.top - padY) / plotH;
                  const nextVal = drag.yMin + yNorm * span;

                  const nextKfs = activeLayer.keyframes
                    .map((kf) => {
                      if (kf.id !== drag.kfId) return kf;
                      const valUpdated = drag.series.write(kf, nextVal);
                      return { ...valUpdated, time: nextTime };
                    })
                    .sort((a, b) => a.time - b.time);

                  onUpdateLayerKeyframes(targetItem.id, activeLayer.id, nextKfs, {
                    recordUndo: true,
                    label: 'Move Curve Keyframe',
                    coalesceKey: drag.dragSessionKey,
                    coalesceWindowMs: 60000,
                  });
                  onScrub(nextTime);
                } else if (drag.mode === 'tangent') {
                  drag.moved = true;
                  const pointerTime = (e.clientX - rect.left) / w;
                  const span = Math.max(1e-4, drag.yMax - drag.yMin);
                  const yNorm = 1 - (e.clientY - rect.top - padY) / plotH;
                  const pointerVal = drag.yMin + yNorm * span;

                  const rawDt = pointerTime - drag.kfTime;
                  const dt = clampNum(rawDt, drag.minDt, drag.maxDt);
                  const dv = Number((pointerVal - drag.kfVal).toFixed(3));

                  const nextKfs = activeLayer.keyframes.map((kf) => {
                    if (kf.id !== drag.kfId) return kf;
                    const prevCurves = kf.channelCurves ?? {};
                    const prevCh = prevCurves[drag.series.key] ?? { interp: 'smooth' as const };
                    const nextInterp: StoryCurveInterpolation =
                      !prevCh.interp || prevCh.interp === 'stepped' || prevCh.interp === 'linear'
                        ? 'smooth'
                        : prevCh.interp;
                    return {
                      ...kf,
                      holdPose: false,
                      channelCurves: {
                        ...prevCurves,
                        [drag.series.key]: {
                          ...prevCh,
                          interp: nextInterp,
                          ...(drag.side === 'out'
                            ? { outHandle: [dt, dv] as [number, number] }
                            : { inHandle: [dt, dv] as [number, number] }),
                        },
                      },
                    };
                  });

                  onUpdateLayerKeyframes(targetItem.id, activeLayer.id, nextKfs, {
                    recordUndo: true,
                    label: 'Edit Curve Tangent',
                    coalesceKey: drag.dragSessionKey,
                    coalesceWindowMs: 60000,
                  });
                }
              }}
              onPointerUp={(e) => {
                const drag = dragRef.current;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (drag && (drag.mode === 'keyframe' || drag.mode === 'tangent')) {
                  setManualYRange(null);
                }
                dragRef.current = null;
              }}
              className="flex-1 min-h-0 relative select-none touch-none overflow-hidden"
            >
              <svg
                width={canvasSize.width}
                height={canvasSize.height}
                className="block w-full h-full"
              >
                {/* Horizontal Value Grid Lines */}
                {[0.2, 0.4, 0.6, 0.8].map((frac) => {
                  const y = padY + frac * plotH;
                  const val = yToVal(y);
                  return (
                    <g key={frac}>
                      <line
                        x1={0}
                        y1={y}
                        x2={canvasSize.width}
                        y2={y}
                        stroke="#1E3829"
                        strokeWidth={1}
                      />
                      <text
                        x={6}
                        y={y - 3}
                        fill="#6F8C78"
                        fontSize={9}
                        fontFamily="monospace"
                      >
                        {Math.abs(val) >= 10 ? val.toFixed(0) : val.toFixed(1)}
                      </text>
                    </g>
                  );
                })}

                {/* Zero Reference Line if inside view */}
                {yRange.min <= 0 && yRange.max >= 0 && (
                  <line
                    x1={0}
                    y1={valToY(0)}
                    x2={canvasSize.width}
                    y2={valToY(0)}
                    stroke="#365B43"
                    strokeWidth={1.2}
                    strokeDasharray="4 4"
                  />
                )}

                {/* Vertical Ruler Grid Lines */}
                {rulerTicks.map((t, i) => (
                  <line
                    key={i}
                    x1={t.norm * canvasSize.width}
                    y1={0}
                    x2={t.norm * canvasSize.width}
                    y2={canvasSize.height}
                    stroke={t.major ? '#1E3829' : '#13251B'}
                    strokeWidth={1}
                  />
                ))}

                {/* Spline Curves for Each Selected Channel */}
                {activeSeries.map((ser) => {
                  if (sortedKeyframes.length === 0) return null;
                  const segPaths: string[] = [];
                  const firstX = sortedKeyframes[0].time * canvasSize.width;
                  const firstY = valToY(ser.read(sortedKeyframes[0]));
                  if (firstX > 0) {
                    segPaths.push(`M 0 ${firstY.toFixed(1)} L ${firstX.toFixed(1)} ${firstY.toFixed(1)}`);
                  }

                  for (let i = 0; i < sortedKeyframes.length - 1; i++) {
                    const k0 = sortedKeyframes[i];
                    const k1 = sortedKeyframes[i + 1];
                    const v0 = ser.read(k0);
                    const v1 = ser.read(k1);
                    const x0 = k0.time * canvasSize.width;
                    const y0 = valToY(v0);
                    const x1 = k1.time * canvasSize.width;
                    const y1 = valToY(v1);
                    const h = getSegmentBezierHandles(k0, k1, ser.key, v0, v1);

                    if (h.interp === 'stepped') {
                      segPaths.push(
                        `M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x1.toFixed(1)} ${y0.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)}`
                      );
                    } else if (
                      h.interp === 'linear' &&
                      !k0.channelCurves?.[ser.key]?.outHandle &&
                      !k1.channelCurves?.[ser.key]?.inHandle
                    ) {
                      segPaths.push(`M ${x0.toFixed(1)} ${y0.toFixed(1)} L ${x1.toFixed(1)} ${y1.toFixed(1)}`);
                    } else {
                      const cx1 = (k0.time + h.outDt) * canvasSize.width;
                      const cy1 = valToY(v0 + h.outDv);
                      const cx2 = (k1.time + h.inDt) * canvasSize.width;
                      const cy2 = valToY(v1 + h.inDv);
                      segPaths.push(
                        `M ${x0.toFixed(1)} ${y0.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`
                      );
                    }
                  }

                  const lastK = sortedKeyframes[sortedKeyframes.length - 1];
                  const lastX = lastK.time * canvasSize.width;
                  const lastY = valToY(ser.read(lastK));
                  if (lastX < canvasSize.width) {
                    segPaths.push(
                      `M ${lastX.toFixed(1)} ${lastY.toFixed(1)} L ${canvasSize.width.toFixed(1)} ${lastY.toFixed(1)}`
                    );
                  }

                  return (
                    <path
                      key={ser.key}
                      d={segPaths.join(' ')}
                      fill="none"
                      stroke={ser.color}
                      strokeWidth={2}
                      strokeOpacity={0.9}
                    />
                  );
                })}

                {/* Bezier Tangent Handles on Selected Keyframe */}
                {selectedKf &&
                  (() => {
                    const idx = sortedKeyframes.findIndex((k) => k.id === selectedKf.id);
                    if (idx < 0) return null;
                    const prevK = idx > 0 ? sortedKeyframes[idx - 1] : null;
                    const nextK = idx < sortedKeyframes.length - 1 ? sortedKeyframes[idx + 1] : null;
                    const kx = selectedKf.time * canvasSize.width;

                    return activeSeries.map((ser) => {
                      const kv = ser.read(selectedKf);
                      const ky = valToY(kv);
                      const elements: React.ReactNode[] = [];

                      if (prevK) {
                        const hPrev = getSegmentBezierHandles(
                          prevK,
                          selectedKf,
                          ser.key,
                          ser.read(prevK),
                          kv
                        );
                        if (hPrev.interp !== 'stepped') {
                          const hx = (selectedKf.time + hPrev.inDt) * canvasSize.width;
                          const hy = valToY(kv + hPrev.inDv);
                          elements.push(
                            <g key={`${ser.key}_in`}>
                              <line
                                x1={kx}
                                y1={ky}
                                x2={hx}
                                y2={hy}
                                stroke="#F3C454"
                                strokeWidth={1.2}
                                strokeOpacity={0.85}
                              />
                              <circle
                                cx={hx}
                                cy={hy}
                                r={4.5}
                                fill="#F3C454"
                                stroke="#171C18"
                                strokeWidth={1.4}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  setManualYRange(yRange);
                                  svgWrapRef.current?.setPointerCapture(e.pointerId);
                                  dragRef.current = {
                                    mode: 'tangent',
                                    kfId: selectedKf.id,
                                    side: 'in',
                                    series: ser,
                                    kfTime: selectedKf.time,
                                    kfVal: kv,
                                    minDt: prevK.time - selectedKf.time,
                                    maxDt: -0.002,
                                    yMin: yRange.min,
                                    yMax: yRange.max,
                                    moved: false,
                                    dragSessionKey: `story:curveTangent:${targetItem?.id ?? ''}:${activeLayer?.id ?? ''}:${selectedKf.id}:in:${Date.now()}`,
                                  };
                                }}
                              />
                            </g>
                          );
                        }
                      }

                      if (nextK) {
                        const hNext = getSegmentBezierHandles(
                          selectedKf,
                          nextK,
                          ser.key,
                          kv,
                          ser.read(nextK)
                        );
                        if (hNext.interp !== 'stepped') {
                          const hx = (selectedKf.time + hNext.outDt) * canvasSize.width;
                          const hy = valToY(kv + hNext.outDv);
                          elements.push(
                            <g key={`${ser.key}_out`}>
                              <line
                                x1={kx}
                                y1={ky}
                                x2={hx}
                                y2={hy}
                                stroke="#F3C454"
                                strokeWidth={1.2}
                                strokeOpacity={0.85}
                              />
                              <circle
                                cx={hx}
                                cy={hy}
                                r={4.5}
                                fill="#F3C454"
                                stroke="#171C18"
                                strokeWidth={1.4}
                                className="cursor-grab active:cursor-grabbing"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  setManualYRange(yRange);
                                  svgWrapRef.current?.setPointerCapture(e.pointerId);
                                  dragRef.current = {
                                    mode: 'tangent',
                                    kfId: selectedKf.id,
                                    side: 'out',
                                    series: ser,
                                    kfTime: selectedKf.time,
                                    kfVal: kv,
                                    minDt: 0.002,
                                    maxDt: nextK.time - selectedKf.time,
                                    yMin: yRange.min,
                                    yMax: yRange.max,
                                    moved: false,
                                    dragSessionKey: `story:curveTangent:${targetItem?.id ?? ''}:${activeLayer?.id ?? ''}:${selectedKf.id}:out:${Date.now()}`,
                                  };
                                }}
                              />
                            </g>
                          );
                        }
                      }

                      return elements;
                    });
                  })()}

                {/* Keyframe Dots */}
                {activeSeries.map((ser) =>
                  sortedKeyframes.map((kf) => {
                    const val = ser.read(kf);
                    const x = kf.time * canvasSize.width;
                    const y = valToY(val);
                    const isSel = selectedKfId === kf.id;
                    return (
                      <circle
                        key={`${ser.key}_${kf.id}`}
                        cx={x}
                        cy={y}
                        r={isSel ? 5.5 : 4.2}
                        fill={isSel ? '#FFFFFF' : ser.color}
                        stroke={isSel ? '#F3C454' : '#0B1710'}
                        strokeWidth={isSel ? 2.2 : 1.5}
                        className="cursor-grab active:cursor-grabbing"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (targetItem) {
                            onSelectKeyframe(targetItem.id, kf.id);
                          }
                          onScrub(kf.time);
                          setManualYRange(yRange);
                          svgWrapRef.current?.setPointerCapture(e.pointerId);
                          dragRef.current = {
                            mode: 'keyframe',
                            kfId: kf.id,
                            series: ser,
                            startX: e.clientX,
                            startY: e.clientY,
                            origTime: kf.time,
                            origVal: val,
                            yMin: yRange.min,
                            yMax: yRange.max,
                            moved: false,
                            dragSessionKey: `story:curveKf:${targetItem?.id ?? ''}:${activeLayer?.id ?? ''}:${kf.id}:${Date.now()}`,
                          };
                        }}
                      >
                        <title>
                          {ser.axisLabel}: {val.toFixed(2)} @ {(kf.time * durationSec).toFixed(2)}s
                        </title>
                      </circle>
                    );
                  })
                )}
              </svg>
            </div>

            {/* Playhead Scrubber Needle Synced with TIMELINE */}
            <div
              style={{ left: `${playhead * 100}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#F3C454] -translate-x-1/2 pointer-events-none z-30"
            >
              <div className="w-3 h-3 rounded-full bg-[#F3C454] border-2 border-[#171C18] -translate-x-[5px] -translate-y-0.5" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
