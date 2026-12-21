import React, { useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Lock,
  Move,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
} from 'lucide-react';
import type { StoryLightShaft, StorySceneItem } from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import type { StoryLightShaftHandleMode } from '../storyHelpers';
import { SliderNumericPair, Vec3Inputs } from './StoryRightShared';

const SHAFT_COLOR_SWATCHES = [
  { hex: '#FFE6A8', label: 'Warm Sun' },
  { hex: '#FFBE76', label: 'Golden Hour' },
  { hex: '#C7E2FF', label: 'Cool Window' },
  { hex: '#A8C4FF', label: 'Moonlight' },
  { hex: '#B8F2C8', label: 'Forest Glade' },
  { hex: '#FFD090', label: 'Lamp / Bulb' },
];

interface DustPreset {
  id: 'specks' | 'pollen' | 'bokeh';
  label: string;
  hint: string;
  patch: Pick<
    StoryLightShaft,
    'dustEnabled' | 'dustDensity' | 'dustSize' | 'dustSpeed' | 'dustRandomness' | 'dustConfineToShaft'
  >;
}

const DUST_PRESETS: DustPreset[] = [
  {
    id: 'specks',
    label: 'Fine Specks',
    hint: 'Delicate floating specks inside the shaft',
    patch: {
      dustEnabled: true,
      dustDensity: 0.75,
      dustSize: 0.24,
      dustSpeed: 0.35,
      dustRandomness: 0.55,
      dustConfineToShaft: true,
    },
  },
  {
    id: 'pollen',
    label: 'Golden Pollen',
    hint: 'Lively sunlit woodland pollen drifting softly',
    patch: {
      dustEnabled: true,
      dustDensity: 1.05,
      dustSize: 0.48,
      dustSpeed: 0.5,
      dustRandomness: 0.95,
      dustConfineToShaft: true,
    },
  },
  {
    id: 'bokeh',
    label: 'Soft Bokeh',
    hint: 'Lush glowing orbs floating gently through the scene',
    patch: {
      dustEnabled: true,
      dustDensity: 0.6,
      dustSize: 1.05,
      dustSpeed: 0.25,
      dustRandomness: 0.7,
      dustConfineToShaft: false,
    },
  },
];

function getActiveDustPresetId(shaft: StoryLightShaft): DustPreset['id'] | null {
  for (const preset of DUST_PRESETS) {
    const p = preset.patch;
    if (
      Math.abs((shaft.dustDensity ?? 0) - p.dustDensity) < 0.03 &&
      Math.abs((shaft.dustSize ?? 0) - p.dustSize) < 0.03 &&
      Math.abs((shaft.dustSpeed ?? 0) - p.dustSpeed) < 0.03 &&
      Math.abs((shaft.dustRandomness ?? 0) - p.dustRandomness) < 0.03 &&
      Boolean(shaft.dustConfineToShaft) === p.dustConfineToShaft
    ) {
      return preset.id;
    }
  }
  return null;
}

export interface StoryShaftDrawState {
  shaftId: string;
  step: 'target' | 'source';
  targetPos?: [number, number, number];
}

interface StoryLightShaftSectionProps {
  characterItem: StorySceneItem;
  shafts: StoryLightShaft[];
  onAddShaftForCharacter: (charId: string) => void;
  onUpdateShaft: (id: string, patch: Partial<StoryLightShaft>) => void;
  onDeleteShaft: (id: string) => void;
  onSelectShaft?: (shaftId: string) => void;
}

/**
 * Compact contextual link card shown inside a Character's inspector.
 * Keeps the character panel uncluttered while giving one-click creation
 * and direct selection into the Scene Lights / 3D gizmo workflow.
 */
export const StoryLightShaftSection: React.FC<StoryLightShaftSectionProps> = ({
  characterItem,
  shafts,
  onAddShaftForCharacter,
  onUpdateShaft,
  onDeleteShaft,
  onSelectShaft,
}) => {
  const charShafts = shafts.filter((s) => s.anchorItemId === characterItem.id);

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <Sparkles size={12} />
          <span>Light Shafts</span>
        </div>
        <button
          type="button"
          onClick={() => onAddShaftForCharacter(characterItem.id)}
          className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
        >
          <Plus size={11} />
          <span>{charShafts.length === 0 ? 'Add Shaft' : 'Add Another'}</span>
        </button>
      </div>

      {charShafts.length === 0 ? (
        <p className="text-[11px] leading-snug text-slate-600 dark:text-[#9CB0A3]">
          Add a volumetric beam anchored to{' '}
          <span className="font-bold text-slate-900 dark:text-white">{characterItem.name}</span>. It
          appears in <span className="font-bold">SCENE → Lights</span> so you can select and move it
          freely in 3D.
        </p>
      ) : (
        <div className="space-y-1.5">
          {charShafts.map((shaft) => (
            <div
              key={shaft.id}
              className="px-2 py-1.5 rounded-lg bg-[#C4D9C1]/70 dark:bg-[#132319] border border-[#365B43] flex items-center gap-1.5"
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/30"
                style={{ backgroundColor: shaft.color }}
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-extrabold truncate leading-tight">{shaft.name}</div>
                <div className="text-[10px] font-medium text-slate-600 dark:text-[#9CB0A3] truncate leading-tight">
                  {shaft.sourceMode === 'customLine' ? 'Custom Beam' : 'Follow Sun'} ·{' '}
                  {shaft.intensity.toFixed(1)}
                </div>
              </div>
              {onSelectShaft && (
                <button
                  type="button"
                  onClick={() => onSelectShaft(shaft.id)}
                  title="Select shaft to move and edit in 3D"
                  className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  <Move size={10} />
                  <span>Edit</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onUpdateShaft(shaft.id, { enabled: !shaft.enabled })}
                title={shaft.enabled ? 'Hide shaft' : 'Show shaft'}
                aria-label={shaft.enabled ? 'Hide shaft' : 'Show shaft'}
                className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-slate-700 dark:text-[#DCE8DC]"
              >
                {shaft.enabled ? <Eye size={12} /> : <EyeOff size={12} className="opacity-50" />}
              </button>
              <button
                type="button"
                onClick={() => onDeleteShaft(shaft.id)}
                title="Delete light shaft"
                aria-label="Delete light shaft"
                className="p-1 rounded border border-[#8A3A3A]/70 bg-[#3C1B1B]/60 text-[#FF9B9B] hover:text-white"
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface StoryRightLightShaftInspectorProps {
  shaft: StoryLightShaft;
  characterItems: StorySceneItem[];
  shaftDrawState: StoryShaftDrawState | null;
  shaftHandleMode: StoryLightShaftHandleMode;
  onChangeShaftHandleMode: (mode: StoryLightShaftHandleMode) => void;
  onEnsureMoveTool?: () => void;
  onUpdateShaft: (id: string, patch: Partial<StoryLightShaft>) => void;
  onDeleteShaft: (id: string) => void;
  onStartDrawShaft: (shaftId: string) => void;
  onCancelDrawShaft: () => void;
}

/**
 * Dedicated MODIFY inspector shown whenever a StoryLightShaft is selected
 * from SCENE -> Lights or clicked directly via its 3D viewport handles.
 */
export const StoryRightLightShaftInspector: React.FC<StoryRightLightShaftInspectorProps> = ({
  shaft,
  characterItems,
  shaftDrawState,
  shaftHandleMode,
  onChangeShaftHandleMode,
  onEnsureMoveTool,
  onUpdateShaft,
  onDeleteShaft,
  onStartDrawShaft,
  onCancelDrawShaft,
}) => {
  const [textureOpen, setTextureOpen] = useState(false);
  const [dustTuneOpen, setDustTuneOpen] = useState(false);
  const activeDustPresetId = getActiveDustPresetId(shaft);
  const isDrawingThis = shaftDrawState?.shaftId === shaft.id;
  const anchoredChar = shaft.anchorItemId
    ? characterItems.find((c) => c.id === shaft.anchorItemId) ?? null
    : null;
  const anchorOffset: [number, number, number] = shaft.anchorOffset ?? [0, 0, 0];
  const hasAnchorOffset =
    Math.abs(anchorOffset[0]) > 0.005 ||
    Math.abs(anchorOffset[1]) > 0.005 ||
    Math.abs(anchorOffset[2]) > 0.005;

  const selectHandleMode = (mode: StoryLightShaftHandleMode) => {
    onChangeShaftHandleMode(mode);
    onEnsureMoveTool?.();
  };

  return (
    <div className="space-y-3">
      {/* Name, Visibility, Lock & Delete */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="flex items-center gap-1.5">
          <Sparkles size={14} className="shrink-0" style={{ color: shaft.color }} />
          <input
            type="text"
            value={shaft.name}
            onChange={(e) => onUpdateShaft(shaft.id, { name: e.target.value })}
            aria-label="Light shaft name"
            className="min-w-0 flex-1 bg-transparent text-xs font-extrabold border-b border-[#365B43]/60 focus:border-[#F3C454] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onUpdateShaft(shaft.id, { enabled: !shaft.enabled })}
            title={shaft.enabled ? 'Hide light shaft' : 'Show light shaft'}
            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
              shaft.enabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            {shaft.enabled ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() => onUpdateShaft(shaft.id, { locked: !shaft.locked })}
            title={shaft.locked ? 'Unlock light shaft' : 'Lock light shaft'}
            aria-label={shaft.locked ? 'Unlock light shaft' : 'Lock light shaft'}
            className="p-1 rounded border border-[#365B43] bg-[#15251B]/70 text-[#DCE8DC] hover:border-[#F3C454]"
          >
            {shaft.locked ? <Lock size={11} className="text-[#F3C454]" /> : <Unlock size={11} />}
          </button>
          <button
            type="button"
            onClick={() => onDeleteShaft(shaft.id)}
            title="Delete light shaft"
            aria-label="Delete light shaft"
            className="p-1 rounded border border-[#8A3A3A]/70 bg-[#3C1B1B]/60 text-[#FF9B9B] hover:text-white"
          >
            <Trash2 size={11} />
          </button>
        </div>

        {/* 3D Viewport Handle Mode */}
        {!shaft.locked && (
          <div className="space-y-1.5 pt-1 border-t border-[#365B43]/50">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                3D Move Handle
              </span>
              <span className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3]">
                Drag arrows · E to tilt
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'whole', label: 'Whole' },
                  { id: 'target', label: 'Target' },
                  { id: 'source', label: 'Source' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => selectHandleMode(opt.id)}
                  className={`py-1.5 rounded-lg text-[10px] font-extrabold text-center ${EMBOSSED_TAB_BASE} ${
                    shaftHandleMode === opt.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Placement & Aiming */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          Placement &amp; Direction
        </div>

        {/* Beam Mode */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (isDrawingThis) onCancelDrawShaft();
              onUpdateShaft(shaft.id, { sourceMode: 'sun' });
            }}
            className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              shaft.sourceMode === 'sun' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <Sun size={11} />
            <span>Follow Sun</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateShaft(shaft.id, { sourceMode: 'customLine' })}
            className={`py-1.5 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              shaft.sourceMode === 'customLine' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <Crosshair size={11} />
            <span>Custom Beam</span>
          </button>
        </div>

        {/* Character Anchor (only relevant for Follow Sun) */}
        {shaft.sourceMode === 'sun' && (
          <div className="space-y-1.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                Follow Character
              </span>
              <select
                value={shaft.anchorItemId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  onUpdateShaft(shaft.id, {
                    anchorItemId: nextId,
                    anchorOffset: [0, 0, 0],
                  });
                }}
                className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-xs font-bold focus:border-[#F3C454] focus:outline-none"
              >
                <option value="">Free in Scene</option>
                {characterItems.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            {anchoredChar ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3]">
                    Offset from {anchoredChar.name}
                  </span>
                  {hasAnchorOffset && (
                    <button
                      type="button"
                      onClick={() => onUpdateShaft(shaft.id, { anchorOffset: [0, 0, 0] })}
                      className="text-[10px] font-extrabold text-[#1D7F4F] dark:text-[#F3C454] inline-flex items-center gap-1 hover:underline"
                    >
                      <RotateCcw size={10} />
                      <span>Center</span>
                    </button>
                  )}
                </div>
                <Vec3Inputs
                  label="Offset"
                  value={anchorOffset}
                  step={0.15}
                  onChange={(next) => onUpdateShaft(shaft.id, { anchorOffset: next })}
                />
              </div>
            ) : (
              <Vec3Inputs
                label="Position (Landing)"
                value={shaft.targetPos}
                step={0.2}
                onChange={(targetPos) => onUpdateShaft(shaft.id, { targetPos })}
              />
            )}
          </div>
        )}

        {/* Custom Beam Draw & Endpoints */}
        {shaft.sourceMode === 'customLine' && (
          <div className="space-y-2 p-2 rounded-lg bg-[#D6E5D3]/70 dark:bg-[#0B1610] border border-[#365B43]/80">
            {isDrawingThis ? (
              <div className="space-y-1.5">
                <div className="text-[10px] font-black text-amber-950 dark:text-[#F3C454]">
                  {shaftDrawState.step === 'target'
                    ? 'Step 1: Click where the light lands (Target)'
                    : 'Step 2: Click up where the light comes from (Source)'}
                </div>
                <button
                  type="button"
                  onClick={onCancelDrawShaft}
                  className={`w-full py-1.5 rounded-lg text-[10px] font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  Cancel Drawing
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onStartDrawShaft(shaft.id)}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <Crosshair size={11} />
                  <span>Draw Line</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateShaft(shaft.id, {
                      targetPos: shaft.sourcePos,
                      sourcePos: shaft.targetPos,
                    })
                  }
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <ArrowUpDown size={11} />
                  <span>Swap Ends</span>
                </button>
              </div>
            )}

            <Vec3Inputs
              label="Target (Lands Here)"
              value={shaft.targetPos}
              step={0.2}
              onChange={(targetPos) => onUpdateShaft(shaft.id, { targetPos })}
            />
            <Vec3Inputs
              label="Source (Comes From)"
              value={shaft.sourcePos}
              step={0.2}
              onChange={(sourcePos) => onUpdateShaft(shaft.id, { sourcePos })}
            />
          </div>
        )}
      </div>

      {/* Beam Color & Shape */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          Color &amp; Shape
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
            Tint
          </span>
          <div className="flex items-center gap-1">
            {SHAFT_COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                aria-label={`Set shaft color to ${sw.label}`}
                onClick={() => onUpdateShaft(shaft.id, { color: sw.hex })}
                className={`w-4 h-4 rounded border transition-transform hover:scale-110 ${
                  shaft.color.toLowerCase() === sw.hex.toLowerCase()
                    ? 'border-[#F3C454] scale-110'
                    : 'border-[#365B43]'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            ))}
            <input
              type="color"
              aria-label="Custom shaft color"
              value={shaft.color}
              onChange={(e) => onUpdateShaft(shaft.id, { color: e.target.value })}
              className="w-6 h-5 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
            />
          </div>
        </div>

        <SliderNumericPair
          label="Strength"
          value={shaft.intensity}
          min={0.05}
          max={2.0}
          step={0.05}
          onChange={(intensity) => onUpdateShaft(shaft.id, { intensity })}
        />
        <SliderNumericPair
          label="Source Size"
          value={shaft.sourceRadius}
          min={0.06}
          max={4.5}
          step={0.05}
          unit="m"
          onChange={(sourceRadius) => onUpdateShaft(shaft.id, { sourceRadius })}
        />
        <SliderNumericPair
          label="Target Size"
          value={shaft.targetRadius}
          min={0.15}
          max={8.0}
          step={0.05}
          unit="m"
          onChange={(targetRadius) => onUpdateShaft(shaft.id, { targetRadius })}
        />
        {shaft.sourceMode === 'sun' && (
          <SliderNumericPair
            label="Length"
            value={shaft.length}
            min={2}
            max={28}
            step={0.5}
            unit="m"
            onChange={(length) => onUpdateShaft(shaft.id, { length })}
          />
        )}
        <SliderNumericPair
          label="Falloff"
          value={shaft.falloff}
          min={0.25}
          max={2.8}
          step={0.05}
          onChange={(falloff) => onUpdateShaft(shaft.id, { falloff })}
        />
        <SliderNumericPair
          label="Edge Softness"
          value={shaft.edgeSoftness}
          min={0.6}
          max={4.0}
          step={0.05}
          onChange={(edgeSoftness) => onUpdateShaft(shaft.id, { edgeSoftness })}
        />
      </div>

      {/* Atmospheric Dust — dedicated card with one-click looks & optional fine-tune */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Sparkles size={12} />
            <span>Atmospheric Dust</span>
          </div>
          <button
            type="button"
            onClick={() => onUpdateShaft(shaft.id, { dustEnabled: !shaft.dustEnabled })}
            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
              shaft.dustEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            {shaft.dustEnabled ? 'On' : 'Off'}
          </button>
        </div>

        {shaft.dustEnabled && (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-1">
              {DUST_PRESETS.map((preset) => {
                const active = activeDustPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.hint}
                    onClick={() => onUpdateShaft(shaft.id, preset.patch)}
                    className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold text-center leading-tight ${EMBOSSED_TAB_BASE} ${
                      active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setDustTuneOpen((o) => !o)}
              aria-expanded={dustTuneOpen}
              className="w-full px-1.5 py-1 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
            >
              <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-900 dark:text-[#DCE8DC]">
                {dustTuneOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                <span>Fine-Tune</span>
              </span>
              <span className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3] tabular-nums">
                Amt {shaft.dustDensity.toFixed(2)} · Size {shaft.dustSize.toFixed(2)}
              </span>
            </button>

            {dustTuneOpen && (
              <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
                <SliderNumericPair
                  label="Dust Amount"
                  value={shaft.dustDensity}
                  min={0.05}
                  max={2.0}
                  step={0.05}
                  onChange={(dustDensity) => onUpdateShaft(shaft.id, { dustDensity })}
                />
                <SliderNumericPair
                  label="Dust Size (Fine ↔ Thick)"
                  value={shaft.dustSize}
                  min={0.12}
                  max={1.8}
                  step={0.02}
                  onChange={(dustSize) => onUpdateShaft(shaft.id, { dustSize })}
                />
                <SliderNumericPair
                  label="Flight Speed"
                  value={shaft.dustSpeed}
                  min={0}
                  max={2.5}
                  step={0.05}
                  onChange={(dustSpeed) => onUpdateShaft(shaft.id, { dustSpeed })}
                />
                <SliderNumericPair
                  label="Random Drift"
                  value={shaft.dustRandomness}
                  min={0}
                  max={2.0}
                  step={0.05}
                  onChange={(dustRandomness) => onUpdateShaft(shaft.id, { dustRandomness })}
                />
                <button
                  type="button"
                  onClick={() =>
                    onUpdateShaft(shaft.id, {
                      dustConfineToShaft: !shaft.dustConfineToShaft,
                    })
                  }
                  className={`w-full py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    shaft.dustConfineToShaft ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                  }`}
                >
                  Keep Dust Inside Shaft: {shaft.dustConfineToShaft ? 'On' : 'Off'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Beam Texture Drawer */}
      <div className="rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
        <button
          type="button"
          onClick={() => setTextureOpen((o) => !o)}
          aria-expanded={textureOpen}
          className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        >
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454] whitespace-nowrap shrink-0">
            {textureOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            <span>Beam Texture</span>
          </span>
          <span className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3] truncate tabular-nums">
            {shaft.dappleAmount > 0.01 ? `Dapple ${Math.round(shaft.dappleAmount * 100)}%` : 'Smooth'}
            {' · '}
            {shaft.shaftCount} {shaft.shaftCount === 1 ? 'beam' : 'beams'}
          </span>
        </button>

        {textureOpen && (
          <div className="px-2.5 pb-2.5 pt-2 border-t border-[#365B43]/50 space-y-2">
            <SliderNumericPair
              label="Dapple"
              value={shaft.dappleAmount}
              min={0}
              max={1}
              step={0.02}
              onChange={(dappleAmount) => onUpdateShaft(shaft.id, { dappleAmount })}
            />
            <SliderNumericPair
              label="Dapple Detail"
              value={shaft.dappleScale}
              min={1}
              max={12}
              step={1}
              onChange={(dappleScale) => onUpdateShaft(shaft.id, { dappleScale })}
            />
            <SliderNumericPair
              label="Randomness"
              value={shaft.randomness}
              min={0}
              max={1}
              step={0.02}
              onChange={(randomness) => onUpdateShaft(shaft.id, { randomness })}
            />
            <SliderNumericPair
              label="Shaft Cluster"
              value={shaft.shaftCount}
              min={1}
              max={7}
              step={1}
              onChange={(shaftCount) => onUpdateShaft(shaft.id, { shaftCount })}
            />
          </div>
        )}
      </div>
    </div>
  );
};
