import React, { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Clock,
  Eye,
  EyeOff,
  Layers,
  Link2,
  Lock,
  Plus,
  Radio,
  RotateCcw,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { createDefaultFxEmitterConfig } from '../../../data/fxEmitterPresets';
import {
  getStoryFxCatalogItem,
  getStoryFxControlGroup,
  STORY_FX_ADDABLE_LAYER_PRESETS,
} from '../../../data/storyFxCatalog';
import type {
  BirdFlightMode,
  BirdFlightPattern,
  ButterflyPathPattern,
  FxEmitterConfig,
  FxEmitterPresetId,
  StoryAttachJoint,
  StoryFxLayer,
  StoryFxTiming,
  StorySceneItem,
  StorySceneState,
} from '../../../types/maker';
import { uid } from '../../../utils/terrain';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  FxQuickLooksBar,
  FxTextureAndShapeCard,
  FxUniversalControlsCard,
} from '../../world/FxVisualControls';
import { clampNum, STORY_ATTACH_JOINTS } from '../storyHelpers';
import { SliderNumericPair, Vec3Inputs } from './StoryRightShared';

interface StoryRightFxSectionProps {
  sceneState: StorySceneState;
  sceneItem: StorySceneItem;
  playhead: number;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onDropItemToSurface?: (itemId: string) => void;
}

const FLIGHT_PATTERNS: { id: BirdFlightPattern; label: string }[] = [
  { id: 'flock', label: 'Flock' },
  { id: 'vFormation', label: 'V-Form' },
  { id: 'circle', label: 'Circle' },
  { id: 'wander', label: 'Wander' },
];

const FLIGHT_MODES: { id: BirdFlightMode; label: string }[] = [
  { id: 'random', label: 'Local Roam' },
  { id: 'directional', label: 'Directional Fly-By' },
];

const BUTTERFLY_PATHS: { id: ButterflyPathPattern; label: string }[] = [
  { id: 'figure8', label: 'Figure-8' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'drift', label: 'Drift' },
  { id: 'wander', label: 'Wander' },
];

export const StoryRightFxSection: React.FC<StoryRightFxSectionProps> = ({
  sceneState,
  sceneItem,
  playhead,
  onUpdateSceneItem,
  onDropItemToSurface,
}) => {
  const layers = sceneItem.fxLayers ?? [];
  const [activeLayerId, setActiveLayerId] = useState<string>(layers[0]?.id ?? '');
  const [addLayerOpen, setAddLayerOpen] = useState(false);

  useEffect(() => {
    if (!layers.some((l) => l.id === activeLayerId)) {
      setActiveLayerId(layers[0]?.id ?? '');
    }
  }, [sceneItem.id, layers, activeLayerId]);

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[0] ?? null;
  const controlGroup = activeLayer ? getStoryFxControlGroup(activeLayer.config.preset) : 'classic';
  const durationSec = Math.max(1, sceneState.duration);
  const timing: StoryFxTiming = sceneItem.fxTiming ?? {
    mode: 'always',
    startNorm: 0,
    endNorm: 1,
  };
  const isInTimingWindow =
    timing.mode !== 'window' ||
    (playhead >= timing.startNorm && playhead <= timing.endNorm);

  const attachableTargets = sceneState.items.filter(
    (i) => (i.kind === 'character' || i.kind === 'object') && i.id !== sceneItem.id
  );
  const currentParent = sceneItem.parentItemId
    ? sceneState.items.find((i) => i.id === sceneItem.parentItemId) ?? null
    : null;

  const updateLayer = (layerId: string, updater: (layer: StoryFxLayer) => StoryFxLayer) => {
    const nextLayers = layers.map((l) => (l.id === layerId ? updater(l) : l));
    onUpdateSceneItem(sceneItem.id, { fxLayers: nextLayers });
  };

  const updateActiveConfig = (patch: Partial<FxEmitterConfig>) => {
    if (!activeLayer) return;
    updateLayer(activeLayer.id, (layer) => ({
      ...layer,
      config: {
        ...layer.config,
        ...patch,
      },
    }));
  };

  const handleAddLayer = (presetId: FxEmitterPresetId, label: string) => {
    const newId = `layer_${uid()}`;
    const nextLayer: StoryFxLayer = {
      id: newId,
      name: label,
      enabled: true,
      config: createDefaultFxEmitterConfig(presetId),
    };
    onUpdateSceneItem(sceneItem.id, { fxLayers: [...layers, nextLayer] });
    setActiveLayerId(newId);
    setAddLayerOpen(false);
  };

  const handleDeleteActiveLayer = () => {
    if (!activeLayer || layers.length <= 1) return;
    const next = layers.filter((l) => l.id !== activeLayer.id);
    onUpdateSceneItem(sceneItem.id, { fxLayers: next });
    setActiveLayerId(next[0]?.id ?? '');
  };

  const handleResetActiveLayer = () => {
    if (!activeLayer) return;
    const catalogItem = sceneItem.fxCatalogId
      ? getStoryFxCatalogItem(sceneItem.fxCatalogId)
      : undefined;
    const origLayer = catalogItem?.layers.find((l) => l.id === activeLayer.id);
    const resetCfg = origLayer
      ? {
          ...origLayer.config,
          targetOffset: [...origLayer.config.targetOffset] as [number, number, number],
        }
      : createDefaultFxEmitterConfig(activeLayer.config.preset);
    updateLayer(activeLayer.id, (layer) => ({
      ...layer,
      config: resetCfg,
      offset: origLayer?.offset ? [...origLayer.offset] as [number, number, number] : undefined,
    }));
  };

  const handleChangeParent = (nextParentId: string | null) => {
    if (!nextParentId) {
      onUpdateSceneItem(sceneItem.id, {
        parentItemId: null,
        attachJoint: undefined,
      });
      return;
    }
    const parentObj = sceneState.items.find((i) => i.id === nextParentId);
    const catalogItem = sceneItem.fxCatalogId
      ? getStoryFxCatalogItem(sceneItem.fxCatalogId)
      : undefined;
    const nextJoint: StoryAttachJoint =
      parentObj?.kind === 'object'
        ? 'root'
        : sceneItem.attachJoint ?? catalogItem?.recommendedAttachJoint ?? 'head';
    const defaultPos: [number, number, number] =
      parentObj?.kind === 'character' && nextJoint === 'head'
        ? [0, 0.35, 0]
        : [0, 0, 0];
    onUpdateSceneItem(sceneItem.id, {
      parentItemId: nextParentId,
      attachJoint: nextJoint,
      position: defaultPos,
    });
  };

  const updateTiming = (patch: Partial<StoryFxTiming>) => {
    const next: StoryFxTiming = {
      ...timing,
      ...patch,
    };
    if (next.endNorm < next.startNorm + 0.02) {
      next.endNorm = Math.min(1, next.startNorm + 0.02);
    }
    onUpdateSceneItem(sceneItem.id, { fxTiming: next });
  };

  const cfg = activeLayer?.config ?? null;

  return (
    <div className="space-y-3">
      {/* Identity, Visibility, Lock & Beacon */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center gap-1.5">
          <Sparkles
            size={14}
            className="shrink-0"
            style={{ color: sceneItem.fxAccentHex ?? '#F3C454' }}
          />
          <input
            type="text"
            value={sceneItem.name}
            onChange={(e) => onUpdateSceneItem(sceneItem.id, { name: e.target.value })}
            aria-label="Particle FX Name"
            className="min-w-0 flex-1 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-extrabold focus:outline-none focus:border-[#F3C454]"
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateSceneItem(sceneItem.id, { visible: !sceneItem.visible })}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              sceneItem.visible ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            {sceneItem.visible ? <Eye size={12} /> : <EyeOff size={12} />}
            <span>{sceneItem.visible ? 'Visible' : 'Hidden'}</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateSceneItem(sceneItem.id, { locked: !sceneItem.locked })}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              sceneItem.locked ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            {sceneItem.locked ? <Lock size={12} /> : <Unlock size={12} />}
            <span>{sceneItem.locked ? 'Locked' : 'Unlocked'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSceneItem(sceneItem.id, {
                fxShowBeacon: sceneItem.fxShowBeacon === false ? true : false,
              })
            }
            title="Show or hide the 3D locator marker when editing (always hidden during preview/export)"
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black inline-flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
              sceneItem.fxShowBeacon !== false ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <Radio size={12} />
            <span>{sceneItem.fxShowBeacon !== false ? 'Marker' : 'No Marker'}</span>
          </button>
        </div>
      </div>

      {/* Multi-Layer Tabs & Controls */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Layers size={12} />
            <span>FX Layers ({layers.length})</span>
          </span>
          <button
            type="button"
            onClick={() => setAddLayerOpen((v) => !v)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            <Plus size={11} />
            <span>Add Layer</span>
          </button>
        </div>

        {/* Layer Tabs */}
        <div className="flex flex-wrap gap-1">
          {layers.map((layer) => {
            const isActive = activeLayer?.id === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => setActiveLayerId(layer.id)}
                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border inline-flex items-center gap-1.5 transition-colors ${
                  isActive
                    ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                    : 'bg-[#102017] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
                } ${!layer.enabled ? 'opacity-55 line-through' : ''}`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0 border border-black/30"
                  style={{ backgroundColor: layer.config.startColor }}
                />
                <span>{layer.name}</span>
              </button>
            );
          })}
        </div>

        {/* Add Layer Picker */}
        {addLayerOpen && (
          <div className="p-2 rounded-lg bg-[#0B1710] border border-[#365B43] space-y-1.5">
            <div className="text-[10px] font-bold text-[#9CB0A3]">
              Stack another live emitter layer onto {sceneItem.name}:
            </div>
            <div className="grid grid-cols-2 gap-1 max-h-40 overflow-y-auto maker-scroll pr-0.5">
              {STORY_FX_ADDABLE_LAYER_PRESETS.map((opt) => (
                <button
                  key={opt.presetId}
                  type="button"
                  onClick={() => handleAddLayer(opt.presetId, opt.label)}
                  className="px-2 py-1 rounded bg-[#15281C] hover:bg-[#1F3A29] border border-[#365B43] text-left text-[10px] font-bold text-[#DCE8DC] hover:text-[#F3C454] truncate"
                >
                  + {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Active Layer Header Controls */}
        {activeLayer && cfg && (
          <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateLayer(activeLayer.id, (l) => ({ ...l, enabled: !l.enabled }))
                }
                className={`px-2 py-1 rounded-lg text-[10px] font-black border ${
                  activeLayer.enabled
                    ? 'bg-[#2BB673]/25 border-[#2BB673] text-[#2BB673]'
                    : 'bg-[#15251B] border-[#365B43] text-[#9CB0A3]'
                }`}
              >
                {activeLayer.enabled ? 'Layer On' : 'Layer Muted'}
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetActiveLayer}
                  title="Reset this layer back to default settings"
                  className="px-2 py-1 rounded-lg text-[10px] font-extrabold bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] inline-flex items-center gap-1"
                >
                  <RotateCcw size={10} />
                  <span>Reset</span>
                </button>
                {layers.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDeleteActiveLayer}
                    title="Remove this layer"
                    className="p-1.5 rounded-lg bg-[#2A1417] border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#451A1F]"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            </div>

            {/* Quick Looks tailored to the selected FX */}
            <FxQuickLooksBar
              preset={cfg.preset}
              onApply={(patch) => updateActiveConfig(patch)}
            />

            {/* Colors & Glow (Shared across all FX types) */}
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43]">
                <span className="text-[10px] font-extrabold text-slate-700 dark:text-[#DCE8DC]">
                  {controlGroup === 'wildlife' ? 'Primary' : 'Start Color'}
                </span>
                <input
                  type="color"
                  value={cfg.startColor}
                  onChange={(e) => updateActiveConfig({ startColor: e.target.value })}
                  className="w-7 h-5 rounded border border-[#365B43] bg-transparent cursor-pointer"
                />
              </label>
              <label className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43]">
                <span className="text-[10px] font-extrabold text-slate-700 dark:text-[#DCE8DC]">
                  {controlGroup === 'wildlife' ? 'Secondary' : 'End Color'}
                </span>
                <input
                  type="color"
                  value={cfg.endColor}
                  onChange={(e) => updateActiveConfig({ endColor: e.target.value })}
                  className="w-7 h-5 rounded border border-[#365B43] bg-transparent cursor-pointer"
                />
              </label>
            </div>

            {/* WILDLIFE / LIVING CRITTER CONTROLS */}
            {controlGroup === 'wildlife' && (
              <div className="space-y-2.5">
                <SliderNumericPair
                  label="Count"
                  value={cfg.critterCount}
                  min={1}
                  max={60}
                  step={1}
                  onChange={(v) => updateActiveConfig({ critterCount: Math.round(v) })}
                />
                <SliderNumericPair
                  label="Roam Area"
                  value={cfg.roamRadius}
                  min={0.5}
                  max={18}
                  step={0.25}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ roamRadius: v })}
                />
                <SliderNumericPair
                  label="Flight / Move Speed"
                  value={cfg.moveSpeed}
                  min={0.2}
                  max={8}
                  step={0.1}
                  onChange={(v) => updateActiveConfig({ moveSpeed: v })}
                />
                <SliderNumericPair
                  label="Creature Size"
                  value={cfg.critterSize}
                  min={0.08}
                  max={1.8}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ critterSize: v })}
                />
                <SliderNumericPair
                  label="Erraticness"
                  value={cfg.erraticness}
                  min={0}
                  max={1.5}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ erraticness: v })}
                />
                <SliderNumericPair
                  label="Wing Flap Speed"
                  value={cfg.flutterSpeed}
                  min={1}
                  max={28}
                  step={0.5}
                  onChange={(v) => updateActiveConfig({ flutterSpeed: v })}
                />
                <SliderNumericPair
                  label="Wing Flap Sweep"
                  value={cfg.wingFlapAmplitude ?? 55}
                  min={5}
                  max={85}
                  step={1}
                  unit="°"
                  onChange={(v) => updateActiveConfig({ wingFlapAmplitude: v })}
                />

                {(cfg.preset === 'butterflies' || cfg.preset === 'moths') && (
                  <div className="p-2 rounded-lg bg-[#0B1710] border border-[#365B43]/80 space-y-2">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#F3C454]">
                      Butterfly Path &amp; Behavior
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {BUTTERFLY_PATHS.map((bp) => (
                        <button
                          key={bp.id}
                          type="button"
                          onClick={() => updateActiveConfig({ butterflyPath: bp.id })}
                          className={`py-1 px-1 rounded text-[9px] font-black border ${
                            (cfg.butterflyPath ?? 'figure8') === bp.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                              : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                          }`}
                        >
                          {bp.label}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#DCE8DC]">
                      <span>Rest on Flowers</span>
                      <input
                        type="checkbox"
                        checked={Boolean(cfg.landingEnabled)}
                        onChange={(e) =>
                          updateActiveConfig({ landingEnabled: e.target.checked })
                        }
                        className="accent-[#F3C454] w-4 h-4"
                      />
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {[
                        { label: 'Few (6)', count: 6 },
                        { label: 'Group (12)', count: 12 },
                        { label: 'Swarm (22)', count: 22 },
                        { label: 'Cloud (36)', count: 36 },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => updateActiveConfig({ critterCount: opt.count })}
                          className={`py-1 px-1 rounded text-[9px] font-bold border ${
                            cfg.critterCount === opt.count
                              ? 'bg-[#2BB673] text-[#07150D] border-[#07150D] font-black'
                              : 'bg-[#15251B] text-[#9CB0A3] border-[#365B43]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {cfg.preset === 'birds' && (
                  <div className="p-2 rounded-lg bg-[#0B1710] border border-[#365B43]/80 space-y-2">
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#F3C454]">
                      Bird Flight Style
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {FLIGHT_PATTERNS.map((fp) => (
                        <button
                          key={fp.id}
                          type="button"
                          onClick={() => updateActiveConfig({ flightPattern: fp.id })}
                          className={`py-1 px-1 rounded text-[9px] font-black border ${
                            (cfg.flightPattern ?? 'flock') === fp.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                              : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43]'
                          }`}
                        >
                          {fp.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      {FLIGHT_MODES.map((fm) => (
                        <button
                          key={fm.id}
                          type="button"
                          onClick={() => updateActiveConfig({ flightMode: fm.id })}
                          className={`py-1 px-1.5 rounded text-[9px] font-extrabold border ${
                            (cfg.flightMode ?? 'random') === fm.id
                              ? 'bg-[#2BB673] text-[#07150D] border-[#07150D] font-black'
                              : 'bg-[#15251B] text-[#9CB0A3] border-[#365B43]'
                          }`}
                        >
                          {fm.label}
                        </button>
                      ))}
                    </div>

                    {cfg.flightMode === 'directional' && (
                      <SliderNumericPair
                        label="Flight Heading"
                        value={cfg.flightHeading ?? 0}
                        min={0}
                        max={360}
                        step={5}
                        unit="°"
                        onChange={(v) => updateActiveConfig({ flightHeading: v })}
                      />
                    )}

                    <label className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#DCE8DC] pt-1">
                      <span>Land &amp; Perch Occasionally</span>
                      <input
                        type="checkbox"
                        checked={Boolean(cfg.landingEnabled)}
                        onChange={(e) =>
                          updateActiveConfig({ landingEnabled: e.target.checked })
                        }
                        className="accent-[#F3C454] w-4 h-4"
                      />
                    </label>
                    {cfg.landingEnabled && (
                      <SliderNumericPair
                        label="Perch Frequency"
                        value={cfg.landingFrequency ?? 0.45}
                        min={0.05}
                        max={1}
                        step={0.05}
                        onChange={(v) => updateActiveConfig({ landingFrequency: v })}
                      />
                    )}
                  </div>
                )}

                <label className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                  <span>Bioluminescent Glow</span>
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.glowEnabled)}
                    onChange={(e) => updateActiveConfig({ glowEnabled: e.target.checked })}
                    className="accent-[#F3C454] w-4 h-4"
                  />
                </label>
                {cfg.glowEnabled && (
                  <SliderNumericPair
                    label="Glow Intensity"
                    value={cfg.emissiveIntensity}
                    min={0}
                    max={3.5}
                    step={0.1}
                    onChange={(v) => updateActiveConfig({ emissiveIntensity: v })}
                  />
                )}
                <SliderNumericPair
                  label="Hover Height"
                  value={cfg.elevationY}
                  min={0}
                  max={10}
                  step={0.1}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ elevationY: v })}
                />
              </div>
            )}

            {/* CLASSIC FIRE / SMOKE / STEAM / SPARKLES / WATERFALL / EMOTES */}
            {controlGroup === 'classic' && (
              <div className="space-y-2.5">
                <SliderNumericPair
                  label="Glow / Brightness"
                  value={cfg.emissiveIntensity}
                  min={0}
                  max={3.5}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ emissiveIntensity: v })}
                />
                <SliderNumericPair
                  label="Spawn Rate"
                  value={cfg.spawnRate}
                  min={0.4}
                  max={80}
                  step={0.5}
                  unit="/s"
                  onChange={(v) => updateActiveConfig({ spawnRate: v })}
                />
                <SliderNumericPair
                  label="Max Particles"
                  value={cfg.maxParticles}
                  min={8}
                  max={220}
                  step={2}
                  onChange={(v) => updateActiveConfig({ maxParticles: Math.round(v) })}
                />
                <SliderNumericPair
                  label="Lifetime"
                  value={cfg.lifetime}
                  min={0.25}
                  max={8}
                  step={0.05}
                  unit="s"
                  onChange={(v) => updateActiveConfig({ lifetime: v })}
                />
                <SliderNumericPair
                  label="Start Size"
                  value={cfg.startSize}
                  min={0.02}
                  max={2.4}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ startSize: v })}
                />
                <SliderNumericPair
                  label="End Size"
                  value={cfg.endSize}
                  min={0.01}
                  max={3.2}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ endSize: v })}
                />
                <SliderNumericPair
                  label="Speed"
                  value={cfg.speed}
                  min={0.05}
                  max={8}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ speed: v })}
                />
                <SliderNumericPair
                  label="Spread Angle"
                  value={cfg.spreadAngle}
                  min={2}
                  max={180}
                  step={1}
                  unit="°"
                  onChange={(v) => updateActiveConfig({ spreadAngle: v })}
                />
                <SliderNumericPair
                  label="Gravity (-Down / +Float)"
                  value={cfg.gravity}
                  min={-9}
                  max={4}
                  step={0.1}
                  onChange={(v) => updateActiveConfig({ gravity: v })}
                />
                <SliderNumericPair
                  label="Wind & Turbulence"
                  value={cfg.turbulence}
                  min={0}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ turbulence: v })}
                />
                <SliderNumericPair
                  label="Aim Pitch"
                  value={cfg.emitPitch ?? 0}
                  min={-90}
                  max={135}
                  step={1}
                  unit="°"
                  onChange={(v) => updateActiveConfig({ emitPitch: v })}
                />
                <SliderNumericPair
                  label="Aim Yaw"
                  value={cfg.emitYaw ?? 0}
                  min={-180}
                  max={180}
                  step={2}
                  unit="°"
                  onChange={(v) => updateActiveConfig({ emitYaw: v })}
                />
                <SliderNumericPair
                  label="Fade-In Fraction"
                  value={cfg.fadeIn}
                  min={0.02}
                  max={0.48}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ fadeIn: v })}
                />
                <SliderNumericPair
                  label="Fade-Out Fraction"
                  value={cfg.fadeOut}
                  min={0.05}
                  max={0.85}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ fadeOut: v })}
                />
                <SliderNumericPair
                  label="Height Offset"
                  value={cfg.elevationY}
                  min={-1}
                  max={8}
                  step={0.05}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ elevationY: v })}
                />
              </div>
            )}

            {/* 3D LEAVES / BLOSSOM PETALS / DANDELION FLUFF */}
            {controlGroup === 'customMesh' && (
              <div className="space-y-2.5">
                <SliderNumericPair
                  label="Spawn Rate"
                  value={cfg.spawnRate}
                  min={1}
                  max={40}
                  step={0.5}
                  unit="/s"
                  onChange={(v) => updateActiveConfig({ spawnRate: v })}
                />
                <SliderNumericPair
                  label="Max Count"
                  value={cfg.maxParticles}
                  min={10}
                  max={160}
                  step={2}
                  onChange={(v) => updateActiveConfig({ maxParticles: Math.round(v) })}
                />
                <SliderNumericPair
                  label="Area Radius"
                  value={cfg.areaRadius}
                  min={0.8}
                  max={14}
                  step={0.2}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ areaRadius: v })}
                />
                <SliderNumericPair
                  label="Release Height"
                  value={cfg.elevationY}
                  min={0.2}
                  max={10}
                  step={0.1}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ elevationY: v })}
                />
                <SliderNumericPair
                  label="Fall / Float Speed"
                  value={cfg.fallSpeed}
                  min={0.02}
                  max={3.5}
                  step={0.04}
                  onChange={(v) => updateActiveConfig({ fallSpeed: v })}
                />
                <SliderNumericPair
                  label="Wind Drift"
                  value={cfg.windDrift}
                  min={0}
                  max={3.5}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ windDrift: v })}
                />
                <SliderNumericPair
                  label="Wind Direction"
                  value={cfg.windAngle}
                  min={0}
                  max={360}
                  step={5}
                  unit="°"
                  onChange={(v) => updateActiveConfig({ windAngle: v })}
                />
                <SliderNumericPair
                  label="Flutter Sway"
                  value={cfg.swayAmplitude}
                  min={0}
                  max={2.4}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ swayAmplitude: v })}
                />
                <SliderNumericPair
                  label="Tumble Spin"
                  value={cfg.tumbleSpeed}
                  min={0}
                  max={4}
                  step={0.1}
                  onChange={(v) => updateActiveConfig({ tumbleSpeed: v })}
                />
                <SliderNumericPair
                  label="Flutter Frequency"
                  value={cfg.swayFrequency}
                  min={0.3}
                  max={5}
                  step={0.1}
                  unit="Hz"
                  onChange={(v) => updateActiveConfig({ swayFrequency: v })}
                />
                <SliderNumericPair
                  label="Weight (Float ↔ Heavy)"
                  value={cfg.particleWeight ?? 0.55}
                  min={0.05}
                  max={1.5}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ particleWeight: v })}
                />
                <SliderNumericPair
                  label="Piece Size"
                  value={cfg.startSize}
                  min={0.08}
                  max={1.2}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ startSize: v })}
                />
              </div>
            )}

            {/* WEATHER / MIST / STARS */}
            {controlGroup === 'weather' && (
              <div className="space-y-2.5">
                <SliderNumericPair
                  label="Density"
                  value={cfg.density}
                  min={4}
                  max={220}
                  step={2}
                  onChange={(v) =>
                    updateActiveConfig({
                      density: Math.round(v),
                      maxParticles: Math.max(cfg.maxParticles, Math.round(v) + 12),
                    })
                  }
                />
                <SliderNumericPair
                  label="Area Radius"
                  value={cfg.areaRadius}
                  min={1}
                  max={18}
                  step={0.25}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ areaRadius: v })}
                />
                <SliderNumericPair
                  label="Area Height"
                  value={cfg.areaHeight}
                  min={0.5}
                  max={14}
                  step={0.25}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ areaHeight: v })}
                />
                {cfg.preset !== 'starfield' && cfg.preset !== 'fog' && (
                  <SliderNumericPair
                    label="Fall Speed"
                    value={cfg.fallSpeed}
                    min={0.2}
                    max={14}
                    step={0.15}
                    onChange={(v) => updateActiveConfig({ fallSpeed: v })}
                  />
                )}
                {cfg.preset !== 'starfield' && (
                  <>
                    <SliderNumericPair
                      label="Wind Drift"
                      value={cfg.windDrift}
                      min={0}
                      max={4}
                      step={0.05}
                      onChange={(v) => updateActiveConfig({ windDrift: v })}
                    />
                    <SliderNumericPair
                      label="Wind Direction"
                      value={cfg.windAngle}
                      min={0}
                      max={360}
                      step={5}
                      unit="°"
                      onChange={(v) => updateActiveConfig({ windAngle: v })}
                    />
                  </>
                )}
                <SliderNumericPair
                  label="Particle Size"
                  value={cfg.startSize}
                  min={0.05}
                  max={4.5}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ startSize: v, endSize: v * 1.25 })}
                />
                <SliderNumericPair
                  label="Glow / Brightness"
                  value={cfg.emissiveIntensity}
                  min={0}
                  max={3.0}
                  step={0.05}
                  onChange={(v) => updateActiveConfig({ emissiveIntensity: v })}
                />
                {cfg.preset === 'snow' && (
                  <>
                    <SliderNumericPair
                      label="Snow Weight (Light ↔ Wet)"
                      value={cfg.particleWeight ?? 0.55}
                      min={0.05}
                      max={1.5}
                      step={0.05}
                      onChange={(v) => updateActiveConfig({ particleWeight: v })}
                    />
                    <SliderNumericPair
                      label="Swirl / Flutter"
                      value={cfg.turbulence}
                      min={0}
                      max={2.6}
                      step={0.05}
                      onChange={(v) => updateActiveConfig({ turbulence: v })}
                    />
                  </>
                )}
                {cfg.preset === 'rain' && (
                  <label className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                    <span>Ground Splash Ripples</span>
                    <input
                      type="checkbox"
                      checked={cfg.rainGroundSplash !== false}
                      onChange={(e) => updateActiveConfig({ rainGroundSplash: e.target.checked })}
                      className="accent-[#F3C454] w-4 h-4"
                    />
                  </label>
                )}
                <SliderNumericPair
                  label="Base Height"
                  value={cfg.elevationY}
                  min={0}
                  max={10}
                  step={0.1}
                  unit="m"
                  onChange={(v) => updateActiveConfig({ elevationY: v })}
                />
              </div>
            )}

            {/* BURST / WATER SPLASH */}
            {controlGroup === 'burst' && (
              <div className="space-y-2.5">
                <SliderNumericPair
                  label="Droplets per Splash"
                  value={cfg.burstCount}
                  min={4}
                  max={70}
                  step={1}
                  onChange={(v) => updateActiveConfig({ burstCount: Math.round(v) })}
                />
                <SliderNumericPair
                  label="Repeat Interval"
                  value={cfg.burstInterval}
                  min={0.2}
                  max={6}
                  step={0.1}
                  unit="s"
                  onChange={(v) => updateActiveConfig({ burstInterval: v })}
                />
                <SliderNumericPair
                  label="Splash Speed"
                  value={cfg.speed}
                  min={0.5}
                  max={7}
                  step={0.1}
                  onChange={(v) => updateActiveConfig({ speed: v })}
                />
                <SliderNumericPair
                  label="Spread Angle"
                  value={cfg.spreadAngle}
                  min={8}
                  max={120}
                  step={2}
                  unit="°"
                  onChange={(v) => updateActiveConfig({ spreadAngle: v })}
                />
                <SliderNumericPair
                  label="Gravity"
                  value={cfg.gravity}
                  min={-12}
                  max={-1}
                  step={0.2}
                  onChange={(v) => updateActiveConfig({ gravity: v })}
                />
                <SliderNumericPair
                  label="Droplet Size"
                  value={cfg.startSize}
                  min={0.04}
                  max={0.6}
                  step={0.02}
                  onChange={(v) => updateActiveConfig({ startSize: v })}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Custom Image Texture Upload & Stylized Particle Shape Picker */}
      {activeLayer && cfg && (
        <FxTextureAndShapeCard
          cfg={cfg}
          isCritter={controlGroup === 'wildlife'}
          onPatch={updateActiveConfig}
        />
      )}

      {/* Universal Particle FX Multipliers (Size, Spread, Opacity, Speed, Blend) */}
      {activeLayer && cfg && (
        <FxUniversalControlsCard
          cfg={cfg}
          isCritter={controlGroup === 'wildlife'}
          onPatch={updateActiveConfig}
        />
      )}

      {/* Attachment Card: Character Bone or Scene Prop */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Link2 size={12} />
            <span>Attach to Character or Prop</span>
          </span>
          {sceneItem.parentItemId && (
            <button
              type="button"
              onClick={() => handleChangeParent(null)}
              className="text-[10px] font-extrabold text-[#FCA5A5] hover:underline"
            >
              Detach
            </button>
          )}
        </div>

        <select
          aria-label="Attach Particle FX to character or prop"
          value={sceneItem.parentItemId ?? ''}
          onChange={(e) => handleChangeParent(e.target.value || null)}
          className="w-full px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
        >
          <option value="">World Space (Free Position)</option>
          {attachableTargets.map((target) => (
            <option key={target.id} value={target.id}>
              {target.kind === 'character' ? `Character: ${target.name}` : `Prop: ${target.name}`}
            </option>
          ))}
        </select>

        {currentParent?.kind === 'character' && (
          <div className="space-y-1.5">
            <label className="block space-y-1">
              <span className="text-[10px] font-extrabold text-slate-600 dark:text-[#9CB0A3]">
                Body Part / Socket
              </span>
              <select
                value={sceneItem.attachJoint ?? 'head'}
                onChange={(e) =>
                  onUpdateSceneItem(sceneItem.id, {
                    attachJoint: e.target.value as StoryAttachJoint,
                  })
                }
                className="w-full px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-xs font-bold focus:outline-none focus:border-[#F3C454]"
              >
                {STORY_ATTACH_JOINTS.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateSceneItem(sceneItem.id, {
                    attachJoint: 'head',
                    position: [0, 0.38, 0],
                  })
                }
                className="px-2 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-extrabold text-[#DCE8DC] hover:border-[#F3C454]"
              >
                Above Head
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSceneItem(sceneItem.id, {
                    attachJoint: 'head',
                    position: [0, 0.02, 0.18],
                  })
                }
                className="px-2 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-extrabold text-[#DCE8DC] hover:border-[#F3C454]"
              >
                Mouth / Breath
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSceneItem(sceneItem.id, {
                    attachJoint: 'rightHand',
                    position: [0, 0.12, 0],
                  })
                }
                className="px-2 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[9px] font-extrabold text-[#DCE8DC] hover:border-[#F3C454]"
              >
                Right Hand
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Transform / Offset Card */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            {sceneItem.parentItemId ? 'Local Offset' : 'Placement'}
          </span>
          {!sceneItem.parentItemId && onDropItemToSurface && (
            <button
              type="button"
              onClick={() => onDropItemToSurface(sceneItem.id)}
              className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-[#15251B] text-[#F3C454] border border-[#365B43] hover:bg-[#1E3527] inline-flex items-center gap-1"
            >
              <ArrowDownToLine size={10} />
              <span>Drop to Ground</span>
            </button>
          )}
        </div>
        <Vec3Inputs
          label={sceneItem.parentItemId ? 'Offset (X / Y / Z)' : 'Position'}
          value={sceneItem.position}
          step={0.05}
          onChange={(next) => onUpdateSceneItem(sceneItem.id, { position: next })}
        />
        <Vec3Inputs
          label="Rotation (Deg)"
          value={sceneItem.rotationDeg}
          step={5}
          onChange={(next) => onUpdateSceneItem(sceneItem.id, { rotationDeg: next })}
        />
        <Vec3Inputs
          label="Scale"
          value={sceneItem.scale}
          step={0.05}
          min={0.1}
          max={6}
          onChange={(next) => onUpdateSceneItem(sceneItem.id, { scale: next })}
        />
      </div>

      {/* Timeline Start / Stop Cue Window */}
      <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Clock size={12} />
            <span>Timeline Cue</span>
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
              isInTimingWindow
                ? 'bg-[#2BB673]/20 text-[#2BB673] border border-[#2BB673]/60'
                : 'bg-[#15251B] text-[#9CB0A3] border border-[#365B43]'
            }`}
          >
            {isInTimingWindow ? 'Emitting Now' : 'Resting'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => updateTiming({ mode: 'always' })}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black ${EMBOSSED_TAB_BASE} ${
              timing.mode === 'always' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            Always On
          </button>
          <button
            type="button"
            onClick={() => updateTiming({ mode: 'window' })}
            className={`py-1.5 px-2 rounded-lg text-[10px] font-black ${EMBOSSED_TAB_BASE} ${
              timing.mode === 'window' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            Start / Stop Cue
          </button>
        </div>

        {timing.mode === 'window' && (
          <div className="space-y-2 pt-1">
            <SliderNumericPair
              label="Start Time"
              value={timing.startNorm * durationSec}
              min={0}
              max={durationSec}
              step={0.1}
              unit="s"
              onChange={(sec) =>
                updateTiming({ startNorm: clampNum(sec / durationSec, 0, 0.98) })
              }
            />
            <SliderNumericPair
              label="Stop Time"
              value={timing.endNorm * durationSec}
              min={0}
              max={durationSec}
              step={0.1}
              unit="s"
              onChange={(sec) =>
                updateTiming({ endNorm: clampNum(sec / durationSec, 0.02, 1) })
              }
            />
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateTiming({ startNorm: clampNum(playhead, 0, 0.96) })
                }
                className="py-1 px-2 rounded-lg bg-[#15251B] border border-[#365B43] text-[10px] font-extrabold text-[#DCE8DC] hover:border-[#F3C454]"
              >
                Start at Playhead
              </button>
              <button
                type="button"
                onClick={() =>
                  updateTiming({
                    endNorm: clampNum(Math.max(timing.startNorm + 0.03, playhead), 0.03, 1),
                  })
                }
                className="py-1 px-2 rounded-lg bg-[#15251B] border border-[#365B43] text-[10px] font-extrabold text-[#DCE8DC] hover:border-[#F3C454]"
              >
                Stop at Playhead
              </button>
            </div>
            <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
              When Stop Time is reached, spawning pauses so existing particles fade out naturally.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
