import React, { useState } from 'react';
import {
  BoxSelect,
  CircleDot,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Grid3x3,
  Hand,
  Lasso,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Move,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Unlock,
  Waves,
} from 'lucide-react';
import { SCULPT_TOOL_HELP, type SculptHelpId } from '../../../three/sculpt/sculptToolHelp';
import type {
  CharacterSculptPartInfo,
  CharacterSculptShadingMode,
  CharacterSculptToolId,
} from '../../../three/sculpt/characterSculptSession';
import type { SculptBrushId, SculptWorkMode } from '../../../types/sculpt';

export type SculptInteractionTool = 'sculpt' | 'orbit' | 'pan';
export type SculptLockedViewId = 'front' | 'back' | 'left' | 'right' | 'top';

export interface CharacterSculptInspectorProps {
  interactionTool: SculptInteractionTool;
  onChangeInteractionTool: (mode: SculptInteractionTool) => void;
  workMode: SculptWorkMode;
  onChangeWorkMode: (mode: SculptWorkMode) => void;
  activeTool: CharacterSculptToolId;
  onChangeTool: (tool: CharacterSculptToolId) => void;
  brushSize: number;
  onChangeBrushSize: (val: number) => void;
  brushStrength: number;
  onChangeBrushStrength: (val: number) => void;
  mirrorX: boolean;
  onToggleMirrorX: () => void;
  invertBrush: boolean;
  onToggleInvertBrush: () => void;
  showVertices: boolean;
  onToggleShowVertices: () => void;
  shadingMode: CharacterSculptShadingMode;
  onChangeShadingMode: (mode: CharacterSculptShadingMode) => void;
  clayPreview: boolean;
  onToggleClayPreview: () => void;
  selectionCount: number;
  softFalloff: number;
  onChangeSoftFalloff: (val: number) => void;
  onMirrorSelection: () => void;
  onInvertSelection: () => void;
  onClearSelection: () => void;
  partList: CharacterSculptPartInfo[];
  detailPartKey: string;
  onChangeDetailPartKey: (key: string) => void;
  detailActive: boolean;
  detailTriCount: number;
  subdivLevel: 1 | 2;
  hasBakedMap: boolean;
  onStartDetailSubdiv: (level: 1 | 2) => void;
  onDiscardDetail: () => void;
  onBakeDetailNormal: () => void;
  layerVisible: boolean;
  onToggleLayerVisible: () => void;
  layerStrength: number;
  onChangeLayerStrength: (val: number) => void;
  lockedView: SculptLockedViewId | null;
  onSelectLockedView: (view: SculptLockedViewId) => void;
  hasSculptEdits: boolean;
  onResetSculpt: () => void;
}

const BRUSHES: {
  id: SculptBrushId;
  label: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: 'grab', label: 'Grab', Icon: Hand },
  { id: 'pushPull', label: 'Push / Pull', Icon: Plus },
  { id: 'inflate', label: 'Inflate', Icon: Maximize2 },
  { id: 'smooth', label: 'Smooth', Icon: Waves },
  { id: 'pinch', label: 'Pinch', Icon: Minimize2 },
  { id: 'crease', label: 'Crease', Icon: Minus },
];

const LOCKED_VIEWS: { id: SculptLockedViewId; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'top', label: 'Top' },
];

export const CharacterSculptInspector: React.FC<CharacterSculptInspectorProps> = ({
  interactionTool,
  onChangeInteractionTool,
  workMode,
  onChangeWorkMode,
  activeTool,
  onChangeTool,
  brushSize,
  onChangeBrushSize,
  brushStrength,
  onChangeBrushStrength,
  mirrorX,
  onToggleMirrorX,
  invertBrush,
  onToggleInvertBrush,
  showVertices,
  onToggleShowVertices,
  shadingMode,
  onChangeShadingMode,
  clayPreview,
  onToggleClayPreview,
  selectionCount,
  softFalloff,
  onChangeSoftFalloff,
  onMirrorSelection,
  onInvertSelection,
  onClearSelection,
  partList,
  detailPartKey,
  onChangeDetailPartKey,
  detailActive,
  detailTriCount,
  subdivLevel,
  hasBakedMap,
  onStartDetailSubdiv,
  onDiscardDetail,
  onBakeDetailNormal,
  layerVisible,
  onToggleLayerVisible,
  layerStrength,
  onChangeLayerStrength,
  lockedView,
  onSelectLockedView,
  hasSculptEdits,
  onResetSculpt,
}) => {
  const [hoveredHelp, setHoveredHelp] = useState<SculptHelpId | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const hoverBind = (id: SculptHelpId) => ({
    onMouseEnter: () => setHoveredHelp(id),
    onMouseLeave: () => setHoveredHelp((cur) => (cur === id ? null : cur)),
  });

  const resolvedHelpId: SculptHelpId =
    hoveredHelp ??
    (activeTool === 'extrude' ? 'grab' : (activeTool as SculptHelpId));
  const tipEntry = SCULPT_TOOL_HELP[resolvedHelpId];

  return (
    <div className="space-y-3">
      {/* Camera / Interaction Switch + Reset */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-1.5">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43]">
            <button
              type="button"
              onClick={() => onChangeInteractionTool('sculpt')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                interactionTool === 'sculpt'
                  ? 'bg-[#2BB673] text-[#072114] shadow-xs'
                  : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Pencil size={11} />
              <span>Sculpt</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeInteractionTool('orbit')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                interactionTool === 'orbit'
                  ? 'bg-[#F3C454] text-[#171C18] shadow-xs'
                  : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Hand size={11} />
              <span>Orbit</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeInteractionTool('pan')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-extrabold transition-colors whitespace-nowrap ${
                interactionTool === 'pan'
                  ? 'bg-[#F3C454] text-[#171C18] shadow-xs'
                  : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Move size={11} />
              <span>Pan</span>
            </button>
          </div>

          {confirmReset ? (
            <button
              type="button"
              onClick={() => {
                setConfirmReset(false);
                onResetSculpt();
              }}
              onMouseLeave={() => setConfirmReset(false)}
              className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-extrabold whitespace-nowrap"
            >
              Confirm Reset
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              disabled={!hasSculptEdits}
              title="Reset sculpt layer (undoable)"
              className="p-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[#3C5C47] dark:text-[#9CB0A3] hover:text-rose-500 disabled:opacity-35"
            >
              <RotateCcw size={12} />
            </button>
          )}
        </div>

        <p className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
          Drag mesh to sculpt · Drag empty background or <strong className="text-[#171C18] dark:text-[#EFE9DB]">Space</strong> to orbit · Right-drag or <strong className="text-[#171C18] dark:text-[#EFE9DB]">Shift+Drag</strong> to pan
        </p>
      </div>

      {/* Silhouette vs Fine Detail Mode */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
          <span>Sculpt Workflow</span>
          {hasBakedMap && (
            <span className="text-[#1D8A52] dark:text-[#F3C454] normal-case font-bold">
              Normal map baked
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
          <button
            type="button"
            onClick={() => {
              if (detailActive) onDiscardDetail();
              onChangeWorkMode('silhouette');
            }}
            {...hoverBind('silhouetteMode')}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap ${
              workMode === 'silhouette'
                ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-xs'
                : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
            }`}
          >
            Silhouette
          </button>
          <button
            type="button"
            onClick={() => onChangeWorkMode('detail')}
            {...hoverBind('detailMode')}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-black transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1 ${
              workMode === 'detail'
                ? 'bg-[#F3C454] text-[#171C18] border border-[#2F503B] shadow-xs'
                : 'text-slate-800 dark:text-[#DCE8DC] hover:bg-[#C3D8BF] dark:hover:bg-[#1B2F23]'
            }`}
          >
            <Sparkles size={11} />
            <span>Fine Detail</span>
          </button>
        </div>
      </div>

      {/* Contextual Fine Detail Subdivide & Bake Panel */}
      {workMode === 'detail' && (
        <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#F3C454]/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#1D8A52] dark:text-[#F3C454]">
              Detail Mesh Part
            </span>
            {detailActive && (
              <span className="text-[10px] font-bold tabular-nums text-[#3C5C47] dark:text-[#CBE0D2]">
                {subdivLevel}× · {detailTriCount.toLocaleString()} tris
              </span>
            )}
          </div>
          <select
            value={detailPartKey}
            disabled={detailActive}
            onChange={(e) => onChangeDetailPartKey(e.target.value)}
            className="w-full h-8 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold text-slate-900 dark:text-[#EFE9DB] disabled:opacity-60"
          >
            {partList.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label} ({m.tris.toLocaleString()} tris)
              </option>
            ))}
          </select>

          {!detailActive ? (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onStartDetailSubdiv(1)}
                className="h-8 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] hover:border-[#F3C454] border border-[#365B43] text-[11px] font-extrabold text-slate-900 dark:text-[#EFE9DB] whitespace-nowrap"
              >
                Subdivide 1×
              </button>
              <button
                type="button"
                onClick={() => onStartDetailSubdiv(2)}
                className="h-8 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] hover:border-[#F3C454] border border-[#365B43] text-[11px] font-extrabold text-slate-900 dark:text-[#EFE9DB] whitespace-nowrap"
              >
                Subdivide 2×
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onDiscardDetail}
                className="h-8 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-rose-400 text-[11px] font-extrabold text-slate-800 dark:text-[#CBE0D2] whitespace-nowrap"
              >
                Discard Copy
              </button>
              <button
                type="button"
                onClick={onBakeDetailNormal}
                className="h-8 px-2 rounded-lg bg-[#F3C454] hover:bg-[#F7D174] border border-[#2F503B] text-[11px] font-black text-[#171C18] inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Sparkles size={11} />
                <span>Bake Normal</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sculpt Brushes Grid */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
          Clay Brushes (Rig-Safe)
        </div>
        <div className="grid grid-cols-3 gap-1">
          {BRUSHES.map((b) => {
            const Icon = b.Icon;
            const active = activeTool === b.id && interactionTool === 'sculpt';
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => {
                  onChangeInteractionTool('sculpt');
                  onChangeTool(b.id);
                }}
                {...hoverBind(b.id)}
                className={`py-2 px-1.5 rounded-xl border text-[11px] font-extrabold flex flex-col items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2BB673] border-[#1F6A45] text-[#052010] shadow-xs'
                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                }`}
              >
                <Icon size={13} />
                <span className="truncate max-w-full">{b.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Vertex Selection & Reveal */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
          Vertex Select &amp; Dots
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            disabled={detailActive}
            onClick={() => {
              onChangeInteractionTool('sculpt');
              onChangeTool('marquee');
            }}
            {...hoverBind('marquee')}
            className={`py-1.5 px-2 rounded-xl border text-[11px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 ${
              activeTool === 'marquee' && interactionTool === 'sculpt'
                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
            }`}
          >
            <BoxSelect size={12} />
            <span>Marquee</span>
          </button>
          <button
            type="button"
            disabled={detailActive}
            onClick={() => {
              onChangeInteractionTool('sculpt');
              onChangeTool('lasso');
            }}
            {...hoverBind('lasso')}
            className={`py-1.5 px-2 rounded-xl border text-[11px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 ${
              activeTool === 'lasso' && interactionTool === 'sculpt'
                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
            }`}
          >
            <Lasso size={12} />
            <span>Lasso</span>
          </button>
          <button
            type="button"
            onClick={onToggleShowVertices}
            aria-pressed={showVertices}
            {...hoverBind('vertices')}
            className={`py-1.5 px-2 rounded-xl border text-[11px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
              showVertices
                ? 'bg-[#F3C454]/25 border-[#F3C454] text-slate-900 dark:text-[#F7DC88]'
                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
            }`}
          >
            <CircleDot size={12} />
            <span>Vertices</span>
          </button>
        </div>

        {/* Contextual Soft Selection Drawer when vertices are selected */}
        {selectionCount > 0 && !detailActive && (
          <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#F3C454]/75 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-black">
              <span className="text-[#1D8A52] dark:text-[#F3C454] tabular-nums">
                {selectionCount.toLocaleString()} verts selected
              </span>
              <span className="text-[10px] font-semibold text-[#3C5C47] dark:text-[#9CB0A3]">
                Use Grab to move
              </span>
            </div>

            <label className="block space-y-1" {...hoverBind('softFalloff')}>
              <div className="flex items-center justify-between text-[10.5px] font-bold">
                <span className="text-slate-900 dark:text-[#EFE9DB]">Soften / Grow</span>
                <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">
                  {softFalloff.toFixed(2)}m
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.6}
                step={0.01}
                value={softFalloff}
                onChange={(e) => onChangeSoftFalloff(Number(e.target.value))}
                className="w-full h-1.5 accent-[#F3C454] cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={onMirrorSelection}
                {...hoverBind('mirrorSel')}
                className="h-7 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[10.5px] font-extrabold text-slate-900 dark:text-[#7DD3FC] inline-flex items-center justify-center gap-1"
              >
                <FlipHorizontal2 size={11} />
                <span>Mirror</span>
              </button>
              <button
                type="button"
                onClick={onInvertSelection}
                {...hoverBind('invertSel')}
                className="h-7 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-[#F3C454] text-[10.5px] font-extrabold text-slate-900 dark:text-[#EFE9DB]"
              >
                Invert
              </button>
              <button
                type="button"
                onClick={onClearSelection}
                {...hoverBind('clearSel')}
                className="h-7 px-2 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] hover:border-rose-400 text-[10.5px] font-extrabold text-slate-900 dark:text-[#EFE9DB]"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Brush Size, Strength, Symmetry, Invert */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1" {...hoverBind('brushSize')}>
            <div className="flex items-center justify-between text-[10.5px] font-bold">
              <span className="text-slate-900 dark:text-[#EFE9DB]">Size [ / ]</span>
              <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">
                {Math.round(brushSize * 100)}
              </span>
            </div>
            <input
              type="range"
              min={0.03}
              max={0.55}
              step={0.01}
              value={brushSize}
              onChange={(e) => onChangeBrushSize(Number(e.target.value))}
              className="w-full h-1.5 accent-[#2BB673] cursor-pointer"
            />
          </label>
          <label className="space-y-1" {...hoverBind('brushStrength')}>
            <div className="flex items-center justify-between text-[10.5px] font-bold">
              <span className="text-slate-900 dark:text-[#EFE9DB]">Strength</span>
              <span className="tabular-nums text-[#3C5C47] dark:text-[#9CB0A3]">
                {Math.round(brushStrength * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.08}
              max={1}
              step={0.02}
              value={brushStrength}
              onChange={(e) => onChangeBrushStrength(Number(e.target.value))}
              className="w-full h-1.5 accent-[#2BB673] cursor-pointer"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleMirrorX}
            {...hoverBind('mirrorX')}
            className={`h-7 px-2 rounded-lg border text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              mirrorX
                ? 'bg-[#2BB673]/25 border-[#2BB673] text-[#14653E] dark:text-[#7DD3FC]'
                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
            }`}
          >
            <FlipHorizontal2 size={12} />
            <span>Mirror X</span>
          </button>
          <button
            type="button"
            onClick={onToggleInvertBrush}
            {...hoverBind('invertBrush')}
            className={`h-7 px-2 rounded-lg border text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              invertBrush
                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
            }`}
          >
            <span>Invert (Alt)</span>
          </button>
        </div>
      </div>

      {/* Mesh Shading, Ortho View Lock, & Layer Compare */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
            <span>Shading (W)</span>
            <span>Surface (C)</span>
          </div>
          <div className="grid grid-cols-2 gap-1" {...hoverBind('clayPreview')}>
            <button
              type="button"
              onClick={() => {
                if (clayPreview) onToggleClayPreview();
              }}
              aria-pressed={!clayPreview}
              className={`h-7 px-2 rounded-lg border text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                !clayPreview
                  ? 'bg-[#2BB673] border-[#1F6A45] text-[#052010]'
                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]'
              }`}
            >
              <span>Textured</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!clayPreview) onToggleClayPreview();
              }}
              aria-pressed={clayPreview}
              className={`h-7 px-2 rounded-lg border text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                clayPreview
                  ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-[#D9CFC1] border border-[#2F503B]/70 shrink-0" />
              <span>Clay</span>
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1" {...hoverBind('shadingMode')}>
            {(
              [
                { id: 'shaded', label: 'Shaded' },
                { id: 'shadedWire', label: '+ Wire' },
                { id: 'wireframe', label: 'Wire' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeShadingMode(opt.id)}
                className={`h-7 px-1.5 rounded-lg border text-[10.5px] font-extrabold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  shadingMode === opt.id
                    ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                }`}
              >
                <Grid3x3 size={10} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-5 gap-1" {...hoverBind('viewLock')}>
          {LOCKED_VIEWS.map((v) => {
            const active = lockedView === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelectLockedView(v.id)}
                title={active ? 'Click again to unlock free orbit' : `Lock ${v.label} ortho view`}
                className={`h-7 px-1 rounded-lg border text-[10px] font-extrabold inline-flex items-center justify-center gap-0.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2BB673] border-[#1F6A45] text-[#052010]'
                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2] hover:border-[#F3C454]'
                }`}
              >
                {active ? <Lock size={9} /> : <Unlock size={9} className="opacity-50" />}
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>

        {/* Before / After Layer Visibility + Blend Strength */}
        <div className="pt-1 border-t border-[#365B43]/50 flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLayerVisible}
            {...hoverBind('layerVisible')}
            className={`h-7 px-2 rounded-lg border text-[10.5px] font-extrabold inline-flex items-center gap-1 shrink-0 transition-colors whitespace-nowrap ${
              layerVisible
                ? 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                : 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
            }`}
          >
            {layerVisible ? <Eye size={11} /> : <EyeOff size={11} />}
            <span>{layerVisible ? 'Sculpt On' : 'Original'}</span>
          </button>

          <label className="flex-1 flex items-center gap-2 min-w-0" {...hoverBind('layerStrength')}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={layerStrength}
              onChange={(e) => onChangeLayerStrength(Number(e.target.value))}
              className="w-full h-1.5 accent-[#F3C454] cursor-pointer"
            />
            <span className="w-8 tabular-nums text-right text-[10.5px] font-bold text-[#3C5C47] dark:text-[#CBE0D2] shrink-0">
              {Math.round(layerStrength * 100)}%
            </span>
          </label>
        </div>
      </div>

      {/* Quiet contextual tool tip footer */}
      {tipEntry && (
        <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#132219] border border-[#365B43]/70 space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] font-black text-slate-900 dark:text-[#F3C454]">
            <span className="truncate">{tipEntry.title}</span>
            {tipEntry.shortcut && (
              <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#9CB0A3] shrink-0">
                {tipEntry.shortcut}
              </span>
            )}
          </div>
          <p className="text-[10.5px] leading-snug text-[#3C5C47] dark:text-[#B9D0C0]">
            {tipEntry.summary}
          </p>
        </div>
      )}
    </div>
  );
};
