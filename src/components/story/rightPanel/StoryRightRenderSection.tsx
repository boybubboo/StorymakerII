import React, { useState } from 'react';
import {
  Aperture,
  Camera,
  CheckCircle2,
  CloudSun,
  Download,
  Film,
  Focus,
  Maximize2,
  RotateCcw,
  Sparkles,
  Square,
  Sun,
  X,
} from 'lucide-react';
import { COLOR_GRADING_PRESETS } from '../../../data/postProcessingPresets';
import {
  createDefaultStoryCinemaRender,
  type StoryCinemaPresetId,
  type StoryCinemaRenderSettings,
  type StoryLookSettings,
  type StorySceneState,
  type StoryShadowQuality,
} from '../../../types/maker';
import {
  computeStoryExportDimensions,
  createDefaultStoryRenderExport,
  downloadBlobUrl,
  estimateExportSizeMb,
  formatDurationCompact,
  formatFileSize,
  resolveExportRange,
  type StoryRenderExportSettings,
  type StoryRenderFormat,
  type StoryRenderMotionBlurSamples,
  type StoryRenderProgress,
  type StoryRenderQualityId,
  type StoryRenderResolutionId,
  type StoryRenderResult,
  type StoryRenderSupersample,
  type StoryStillPreviewResult,
} from '../../../three/story/storyCinemaExport';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  resolveStoryCinemaSettings,
  resolveStoryFrameAspect,
  STORY_CINEMA_PRESETS,
} from '../storyHelpers';
import { STORY_CINEMA_IBL_PRESETS } from '../../../three/story/storyCinemaEnvironment';
import { SliderNumericPair } from './StoryRightShared';

type RenderSubTab = 'lighting' | 'skinAtmo' | 'lens';

const EXPORT_FORMAT_OPTIONS: { id: StoryRenderFormat; label: string }[] = [
  { id: 'webm', label: 'WebM' },
  { id: 'mp4', label: 'MP4' },
  { id: 'pngZip', label: 'PNG Zip' },
];

const EXPORT_RES_OPTIONS: { id: StoryRenderResolutionId; label: string }[] = [
  { id: '720p', label: '720p' },
  { id: '1080p', label: '1080p' },
  { id: '1440p', label: '1440p' },
  { id: '4k', label: '4K' },
];

const EXPORT_FPS_OPTIONS: (24 | 30 | 60)[] = [24, 30, 60];
const EXPORT_SSAA_OPTIONS: { value: StoryRenderSupersample; label: string }[] = [
  { value: 1, label: '1×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2×' },
];
const EXPORT_MBLUR_OPTIONS: { value: StoryRenderMotionBlurSamples; label: string }[] = [
  { value: 1, label: 'Off' },
  { value: 2, label: '2×' },
  { value: 4, label: '4×' },
];
const EXPORT_QUALITY_OPTIONS: { id: StoryRenderQualityId; label: string; rate: string }[] = [
  { id: 'standard', label: 'Standard', rate: '8M' },
  { id: 'high', label: 'High', rate: '16M' },
  { id: 'master', label: 'Master', rate: '32M' },
];

const RIM_COLOR_SWATCHES = [
  { hex: '#FFE4A8', label: 'Warm Gold' },
  { hex: '#FF9F5A', label: 'Sunset Amber' },
  { hex: '#93C5FD', label: 'Moonlight' },
  { hex: '#A7F3D0', label: 'Forest Mist' },
];

const SSS_TINT_SWATCHES = [
  { hex: '#E86442', label: 'Warm Peach' },
  { hex: '#D94A4A', label: 'Rosy Ear' },
  { hex: '#F28C52', label: 'Golden Fur' },
  { hex: '#C45A72', label: 'Berry Skin' },
];

const BEAM_COLOR_SWATCHES = [
  { hex: '#FFE6A8', label: 'Sun Gold' },
  { hex: '#FFB86C', label: 'Dusk Amber' },
  { hex: '#CFE8FF', label: 'Moonbeam' },
  { hex: '#C8F5D4', label: 'Forest Glade' },
];

const GROUND_BOUNCE_SWATCHES = [
  { hex: '#5B7F3B', label: 'Mossy Glade' },
  { hex: '#8C5B32', label: 'Forest Leaf' },
  { hex: '#C89B6C', label: 'Warm Sand' },
  { hex: '#7FA0B8', label: 'Cool Stone' },
];

const DEPTH_MIST_SWATCHES = [
  { hex: '#9AC2AE', label: 'Forest Mist' },
  { hex: '#AFC8DC', label: 'Blue Ridge' },
  { hex: '#D99E72', label: 'Dusk Haze' },
  { hex: '#CBD5E1', label: 'Studio Air' },
];

const SHADOW_QUALITY_OPTIONS: { id: StoryShadowQuality; label: string; res: string }[] = [
  { id: 'low', label: 'Low', res: '512' },
  { id: 'medium', label: 'Med', res: '1K' },
  { id: 'high', label: 'High', res: '2K' },
  { id: 'ultra', label: 'Ultra', res: '4K' },
];

interface StoryRightRenderSectionProps {
  sceneState: StorySceneState;
  onUpdateLook: (patch: Partial<StoryLookSettings>) => void;
  onApplyCinemaPreset: (presetId: StoryCinemaPresetId) => void;
  renderExportSettings?: StoryRenderExportSettings;
  stillPreview?: StoryStillPreviewResult | null;
  isRenderingStill?: boolean;
  renderProgress?: StoryRenderProgress | null;
  renderResult?: StoryRenderResult | null;
  renderError?: string | null;
  onUpdateRenderExportSettings?: (patch: Partial<StoryRenderExportSettings>) => void;
  onPreviewStill?: () => void;
  onClearStillPreview?: () => void;
  onStartVideoRender?: () => void;
  onCancelVideoRender?: () => void;
  onClearRenderResult?: () => void;
}

export const StoryRightRenderSection: React.FC<StoryRightRenderSectionProps> = ({
  sceneState,
  onUpdateLook,
  onApplyCinemaPreset,
  renderExportSettings,
  stillPreview = null,
  isRenderingStill = false,
  renderProgress = null,
  renderResult = null,
  renderError = null,
  onUpdateRenderExportSettings,
  onPreviewStill,
  onClearStillPreview,
  onStartVideoRender,
  onCancelVideoRender,
  onClearRenderResult,
}) => {
  const [activeTab, setActiveTab] = useState<RenderSubTab>('lighting');
  const [stillLightboxOpen, setStillLightboxOpen] = useState(false);
  const [showAdvancedExport, setShowAdvancedExport] = useState(false);
  const cinema = resolveStoryCinemaSettings(sceneState.look);
  const exportCfg = renderExportSettings ?? createDefaultStoryRenderExport();
  const isVideoBusy = Boolean(renderProgress);
  const isAnyBusy = isVideoBusy || isRenderingStill;

  const targetAspect = resolveStoryFrameAspect(sceneState.look);
  const exportDims = computeStoryExportDimensions(
    exportCfg.resolution,
    targetAspect.ratio,
    16 / 9,
    exportCfg.supersample,
  );
  const exportRange = resolveExportRange(exportCfg, sceneState.duration);
  const estimatedMb = estimateExportSizeMb(exportCfg, sceneState.duration);
  const totalExportFrames = Math.max(1, Math.round(exportRange.durationSec * exportCfg.fps));

  const patchExport = (patch: Partial<StoryRenderExportSettings>) => {
    onUpdateRenderExportSettings?.(patch);
  };

  const patchCinema = (patch: Partial<StoryCinemaRenderSettings>) => {
    onUpdateLook({
      cinema: {
        ...cinema,
        ...patch,
      },
    });
  };

  const heroPresets = STORY_CINEMA_PRESETS.filter((p) => p.id !== 'standard');
  const isStandard = cinema.presetId === 'standard';

  return (
    <div className="space-y-3">
      {/* One-Click Cinema Presets */}
      <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Sparkles size={13} />
            <span>Cinema Looks</span>
          </div>
          <button
            type="button"
            onClick={() => onApplyCinemaPreset('standard')}
            title="Switch to lightweight real-time viewport"
            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              isStandard ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            Standard
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {heroPresets.map((preset) => {
            const active = cinema.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyCinemaPreset(preset.id)}
                className={`p-2 rounded-xl border-2 text-left space-y-1 transition-colors ${
                  active
                    ? 'bg-[#F3C454]/20 border-[#F3C454]'
                    : 'bg-[#E3EFE0]/70 dark:bg-[#0A150F] border-[#365B43]/80 hover:border-[#F3C454]/70'
                }`}
              >
                <div
                  className="h-3.5 w-full rounded-md border border-[#365B43]"
                  style={{
                    background: `linear-gradient(120deg, ${preset.swatchA}, ${preset.swatchB})`,
                  }}
                />
                <div className="text-[11px] font-extrabold leading-tight text-slate-900 dark:text-white">
                  {preset.label}
                </div>
                <div className="text-[9px] leading-snug text-slate-600 dark:text-[#9CB0A3] line-clamp-2">
                  {preset.tagline}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Sub-Tabs: Lighting | Skin & Atmo | Lens & Color */}
      <div
        role="tablist"
        aria-label="Render Settings Categories"
        className="grid grid-cols-3 gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'lighting'}
          onClick={() => setActiveTab('lighting')}
          className={`py-1.5 px-1.5 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
            activeTab === 'lighting' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <Sun size={11} className="shrink-0" />
          <span>Lighting</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'skinAtmo'}
          onClick={() => setActiveTab('skinAtmo')}
          className={`py-1.5 px-1.5 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
            activeTab === 'skinAtmo' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <CloudSun size={11} className="shrink-0" />
          <span>Skin &amp; Atmo</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'lens'}
          onClick={() => setActiveTab('lens')}
          className={`py-1.5 px-1.5 rounded-xl text-[10px] font-black flex items-center justify-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
            activeTab === 'lens' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <Aperture size={11} className="shrink-0" />
          <span>Lens &amp; Color</span>
        </button>
      </div>

      {/* TAB 1: LIGHTING, GI, AO & SHADOWS */}
      {activeTab === 'lighting' && (
        <div className="space-y-2.5">
          {/* Phase 3: Studio Environment IBL Dome */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Studio IBL Lighting Dome
            </div>

            <div className="grid grid-cols-3 gap-1">
              {STORY_CINEMA_IBL_PRESETS.map((dome) => {
                const active = cinema.iblPreset === dome.id;
                return (
                  <button
                    key={dome.id}
                    type="button"
                    onClick={() => patchCinema({ iblPreset: dome.id })}
                    className={`p-1.5 rounded-lg border text-left space-y-1 transition-colors ${
                      active
                        ? 'bg-[#F3C454]/20 border-[#F3C454] text-slate-900 dark:text-[#F3C454]'
                        : 'bg-[#E3EFE0]/65 dark:bg-[#0A150F] border-[#365B43] text-slate-700 dark:text-[#DCE8DC] hover:border-[#F3C454]/60'
                    }`}
                  >
                    <div
                      className="h-2.5 w-full rounded-sm border border-black/30"
                      style={{
                        background: `linear-gradient(180deg, ${dome.swatchTop}, ${dome.swatchBottom})`,
                      }}
                    />
                    <div className="text-[9px] font-extrabold truncate whitespace-nowrap">
                      {dome.label}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onUpdateLook({
                    soloLightId: sceneState.look.soloLightId === 'ibl' ? null : 'ibl',
                  })
                }
                className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
                  sceneState.look.soloLightId === 'ibl' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
                title="Solo Environment Light / IBL (turn all other lights off)"
              >
                {sceneState.look.soloLightId === 'ibl' ? 'Solo On' : 'Solo IBL'}
              </button>
            </div>
            <SliderNumericPair
              label="IBL Brightness"
              value={cinema.iblIntensity}
              min={0}
              max={2.2}
              step={0.05}
              onChange={(iblIntensity) => patchCinema({ iblIntensity })}
            />
            <SliderNumericPair
              label="Catchlight Rotation"
              value={cinema.iblRotationDeg}
              min={0}
              max={360}
              step={5}
              unit="°"
              onChange={(iblRotationDeg) => patchCinema({ iblRotationDeg })}
            />
          </section>

          {/* Global Illumination & Ambient Occlusion */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Bounce Light &amp; Depth
            </div>

            {/* SSGI */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => patchCinema({ ssgiEnabled: !cinema.ssgiEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.ssgiEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Global Illumination (SSGI)</span>
                <span>{cinema.ssgiEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.ssgiEnabled && (
                <div className="pl-1 space-y-2">
                  <SliderNumericPair
                    label="Bounce Strength"
                    value={cinema.ssgiIntensity}
                    min={0.1}
                    max={1.8}
                    step={0.05}
                    onChange={(ssgiIntensity) => patchCinema({ ssgiIntensity })}
                  />
                  <SliderNumericPair
                    label="Bounce Radius"
                    value={cinema.ssgiRadius}
                    min={2.0}
                    max={12.0}
                    step={0.5}
                    unit="m"
                    onChange={(ssgiRadius) => patchCinema({ ssgiRadius })}
                  />
                </div>
              )}
            </div>

            {/* GTAO */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ gtaoEnabled: !cinema.gtaoEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.gtaoEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Ambient Occlusion (GTAO)</span>
                <span>{cinema.gtaoEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.gtaoEnabled && (
                <div className="pl-1 space-y-2">
                  <SliderNumericPair
                    label="Crevice Depth"
                    value={cinema.gtaoIntensity}
                    min={0.1}
                    max={1.6}
                    step={0.05}
                    onChange={(gtaoIntensity) => patchCinema({ gtaoIntensity })}
                  />
                  <SliderNumericPair
                    label="AO Radius"
                    value={cinema.gtaoRadius}
                    min={0.25}
                    max={2.0}
                    step={0.05}
                    unit="m"
                    onChange={(gtaoRadius) => patchCinema({ gtaoRadius })}
                  />
                </div>
              )}
            </div>

            {/* Contact Shadows */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() =>
                  patchCinema({ contactShadowsEnabled: !cinema.contactShadowsEnabled })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.contactShadowsEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Micro Contact Shadows</span>
                <span>{cinema.contactShadowsEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.contactShadowsEnabled && (
                <div className="pl-1">
                  <SliderNumericPair
                    label="Contact Strength"
                    value={cinema.contactShadowIntensity}
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    onChange={(contactShadowIntensity) =>
                      patchCinema({ contactShadowIntensity })
                    }
                  />
                </div>
              )}
            </div>

            {/* SSR */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ ssrEnabled: !cinema.ssrEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.ssrEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Screen Reflections (SSR)</span>
                <span>{cinema.ssrEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.ssrEnabled && (
                <div className="pl-1">
                  <SliderNumericPair
                    label="Reflection Mix"
                    value={cinema.ssrIntensity}
                    min={0.1}
                    max={1.2}
                    step={0.05}
                    onChange={(ssrIntensity) => patchCinema({ ssrIntensity })}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Cinema Rim Light & Shadow Quality */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Silhouette Rim &amp; Shadows
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onUpdateLook({
                    soloLightId: sceneState.look.soloLightId === 'rim' ? null : 'rim',
                  })
                }
                className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
                  sceneState.look.soloLightId === 'rim' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
                title="Solo Cinema Rim Light (turn all other lights off)"
              >
                {sceneState.look.soloLightId === 'rim' ? 'Solo On' : 'Solo Rim'}
              </button>
            </div>
            <SliderNumericPair
              label="Rim Light Strength"
              value={cinema.rimLightIntensity}
              min={0}
              max={2.2}
              step={0.05}
              onChange={(rimLightIntensity) => patchCinema({ rimLightIntensity })}
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                Rim Tint
              </span>
              <div className="flex items-center gap-1.5">
                {RIM_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.label}
                    aria-label={`Set rim light to ${sw.label}`}
                    onClick={() => patchCinema({ rimLightColor: sw.hex })}
                    className={`w-5 h-5 rounded-md border-2 transition-transform hover:scale-110 ${
                      cinema.rimLightColor.toLowerCase() === sw.hex.toLowerCase()
                        ? 'border-[#F3C454] scale-105'
                        : 'border-[#365B43]'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom rim light color"
                  value={cinema.rimLightColor}
                  onChange={(e) => patchCinema({ rimLightColor: e.target.value })}
                  className="w-6 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                />
              </div>
            </div>

            <div className="pt-1.5 border-t border-[#365B43]/50 space-y-1.5">
              <div className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                Shadow Map Resolution
              </div>
              <div className="grid grid-cols-4 gap-1">
                {SHADOW_QUALITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchCinema({ shadowQuality: opt.id })}
                    className={`py-1 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      cinema.shadowQuality === opt.id
                        ? EMBOSSED_TAB_YELLOW
                        : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[8px] opacity-75">{opt.res}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Phase 3: Dappled Woodland Canopy Shadow Gobo */}
            <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
              <button
                type="button"
                onClick={() => patchCinema({ canopyGoboEnabled: !cinema.canopyGoboEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.canopyGoboEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Dappled Canopy Shadows</span>
                <span>{cinema.canopyGoboEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.canopyGoboEnabled && (
                <div className="pl-1 space-y-2">
                  <SliderNumericPair
                    label="Leaf Density"
                    value={cinema.canopyGoboDensity}
                    min={0.2}
                    max={0.85}
                    step={0.02}
                    onChange={(canopyGoboDensity) => patchCinema({ canopyGoboDensity })}
                  />
                  <SliderNumericPair
                    label="Shadow Scale"
                    value={cinema.canopyGoboScale}
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    onChange={(canopyGoboScale) => patchCinema({ canopyGoboScale })}
                  />
                  <SliderNumericPair
                    label="Breeze Sway"
                    value={cinema.canopyGoboSway}
                    min={0}
                    max={1.5}
                    step={0.05}
                    onChange={(canopyGoboSway) => patchCinema({ canopyGoboSway })}
                  />
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: CHARACTER SKIN, VOLUMETRIC ATMOSPHERE & CINEMA BOKEH */}
      {activeTab === 'skinAtmo' && (
        <div className="space-y-2.5">
          {/* Tactile Character Shaders: SSS, Velvet Sheen, Wet Cornea Eyes */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Character Skin, Fur &amp; Eyes
            </div>

            {/* Subsurface Scattering */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => patchCinema({ skinSssEnabled: !cinema.skinSssEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.skinSssEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Subsurface Skin Glow (SSS)</span>
                <span>{cinema.skinSssEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.skinSssEnabled && (
                <div className="pl-1 space-y-2">
                  <SliderNumericPair
                    label="Scatter Strength"
                    value={cinema.skinSssStrength}
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    onChange={(skinSssStrength) => patchCinema({ skinSssStrength })}
                  />
                  <SliderNumericPair
                    label="Shadow Wrap"
                    value={cinema.skinSssWrap}
                    min={0.1}
                    max={0.9}
                    step={0.02}
                    onChange={(skinSssWrap) => patchCinema({ skinSssWrap })}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Subsurface Tint
                    </span>
                    <div className="flex items-center gap-1.5">
                      {SSS_TINT_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.label}
                          aria-label={`Set subsurface tint to ${sw.label}`}
                          onClick={() => patchCinema({ skinSssTint: sw.hex })}
                          className={`w-5 h-5 rounded-md border-2 transition-transform hover:scale-110 ${
                            cinema.skinSssTint.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-[#F3C454] scale-105'
                              : 'border-[#365B43]'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom subsurface tint color"
                        value={cinema.skinSssTint}
                        onChange={(e) => patchCinema({ skinSssTint: e.target.value })}
                        className="w-6 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Velvet & Peach-Fuzz Sheen */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() =>
                  patchCinema({ velvetSheenEnabled: !cinema.velvetSheenEnabled })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.velvetSheenEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Velvet &amp; Peach-Fuzz Sheen</span>
                <span>{cinema.velvetSheenEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.velvetSheenEnabled && (
                <div className="pl-1">
                  <SliderNumericPair
                    label="Sheen Strength"
                    value={cinema.velvetSheenStrength}
                    min={0.05}
                    max={1.4}
                    step={0.05}
                    onChange={(velvetSheenStrength) => patchCinema({ velvetSheenStrength })}
                  />
                </div>
              )}
            </div>

            {/* Wet Cornea Eyes */}
            <div className="pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ wetEyesEnabled: !cinema.wetEyesEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.wetEyesEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Wet Cornea Eye Sparkle</span>
                <span>{cinema.wetEyesEnabled ? 'On' : 'Off'}</span>
              </button>
            </div>

            {/* Phase 3: Tactile Miniature Micro-Grain */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ tactileGrainEnabled: !cinema.tactileGrainEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.tactileGrainEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Tactile Felt &amp; Clay Grain</span>
                <span>{cinema.tactileGrainEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.tactileGrainEnabled && (
                <div className="pl-1">
                  <SliderNumericPair
                    label="Micro-Surface Detail"
                    value={cinema.tactileGrainStrength}
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    onChange={(tactileGrainStrength) => patchCinema({ tactileGrainStrength })}
                  />
                </div>
              )}
            </div>

            {/* Phase 3: Ground Contact Bounce Light */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ groundBounceEnabled: !cinema.groundBounceEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.groundBounceEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Ground Contact Bounce</span>
                <span>{cinema.groundBounceEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.groundBounceEnabled && (
                <div className="pl-1 space-y-2">
                  <SliderNumericPair
                    label="Upward Bounce"
                    value={cinema.groundBounceStrength}
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    onChange={(groundBounceStrength) => patchCinema({ groundBounceStrength })}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Floor Tint
                    </span>
                    <div className="flex items-center gap-1.5">
                      {GROUND_BOUNCE_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.label}
                          aria-label={`Set ground bounce color to ${sw.label}`}
                          onClick={() => patchCinema({ groundBounceColor: sw.hex })}
                          className={`w-5 h-5 rounded-md border-2 transition-transform hover:scale-110 ${
                            cinema.groundBounceColor.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-[#F3C454] scale-105'
                              : 'border-[#365B43]'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom ground bounce color"
                        value={cinema.groundBounceColor}
                        onChange={(e) => patchCinema({ groundBounceColor: e.target.value })}
                        className="w-6 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 3D Volumetric Sunbeams, Dust Motes & Screen-Space God Rays */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <CloudSun size={12} />
              <span>Volumetric Atmosphere</span>
            </div>

            {/* 3D Volumetric Sunbeams */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  patchCinema({ volumetricBeamsEnabled: !cinema.volumetricBeamsEnabled })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.volumetricBeamsEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>3D Volumetric Sunbeams</span>
                <span>{cinema.volumetricBeamsEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.volumetricBeamsEnabled && (
                <div className="pl-1 space-y-2">
                  <SliderNumericPair
                    label="Shaft Intensity"
                    value={cinema.volumetricBeamIntensity}
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    onChange={(volumetricBeamIntensity) =>
                      patchCinema({ volumetricBeamIntensity })
                    }
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Beam Color
                    </span>
                    <div className="flex items-center gap-1.5">
                      {BEAM_COLOR_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.label}
                          aria-label={`Set volumetric beam color to ${sw.label}`}
                          onClick={() => patchCinema({ volumetricBeamColor: sw.hex })}
                          className={`w-5 h-5 rounded-md border-2 transition-transform hover:scale-110 ${
                            cinema.volumetricBeamColor.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-[#F3C454] scale-105'
                              : 'border-[#365B43]'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom volumetric beam color"
                        value={cinema.volumetricBeamColor}
                        onChange={(e) =>
                          patchCinema({ volumetricBeamColor: e.target.value })
                        }
                        className="w-6 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sunlit Dust Motes */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ dustMotesEnabled: !cinema.dustMotesEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.dustMotesEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Sunlit Dust Motes</span>
                <span>{cinema.dustMotesEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.dustMotesEnabled && (
                <div className="pl-1">
                  <SliderNumericPair
                    label="Mote Density"
                    value={cinema.dustMotesDensity}
                    min={0.1}
                    max={1.5}
                    step={0.05}
                    onChange={(dustMotesDensity) => patchCinema({ dustMotesDensity })}
                  />
                </div>
              )}
            </div>

            {/* Screen-Space 12-Tap God Rays */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() =>
                  onUpdateLook({
                    godRaysEnabled: !(sceneState.look.godRaysEnabled ?? false),
                  })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  sceneState.look.godRaysEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Screen-Space God Rays</span>
                <span>{sceneState.look.godRaysEnabled ? 'On' : 'Off'}</span>
              </button>
              {sceneState.look.godRaysEnabled && (
                <div className="pl-1">
                  <SliderNumericPair
                    label="God Ray Strength"
                    value={sceneState.look.godRaysIntensity ?? 0.6}
                    min={0.05}
                    max={1.5}
                    step={0.05}
                    onChange={(godRaysIntensity) => onUpdateLook({ godRaysIntensity })}
                  />
                </div>
              )}
            </div>

            {/* Phase 3: Cinematic Atmospheric Depth Mist */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ depthMistEnabled: !cinema.depthMistEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.depthMistEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Atmospheric Depth Mist</span>
                <span>{cinema.depthMistEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.depthMistEnabled && (
                <div className="pl-1 space-y-2">
                  <SliderNumericPair
                    label="Mist Density"
                    value={cinema.depthMistDensity}
                    min={0.05}
                    max={1.2}
                    step={0.04}
                    onChange={(depthMistDensity) => patchCinema({ depthMistDensity })}
                  />
                  <SliderNumericPair
                    label="Near Clear Zone"
                    value={cinema.depthMistNearStart ?? 3.2}
                    min={0}
                    max={18}
                    step={0.2}
                    unit="m"
                    onChange={(depthMistNearStart) => patchCinema({ depthMistNearStart })}
                  />
                  <SliderNumericPair
                    label="Backdrop Falloff"
                    value={cinema.depthMistFalloff ?? 1.0}
                    min={0.25}
                    max={2.0}
                    step={0.05}
                    onChange={(depthMistFalloff) => patchCinema({ depthMistFalloff })}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                      Mist Tone
                    </span>
                    <div className="flex items-center gap-1.5">
                      {DEPTH_MIST_SWATCHES.map((sw) => (
                        <button
                          key={sw.hex}
                          type="button"
                          title={sw.label}
                          aria-label={`Set depth mist color to ${sw.label}`}
                          onClick={() => patchCinema({ depthMistColor: sw.hex })}
                          className={`w-5 h-5 rounded-md border-2 transition-transform hover:scale-110 ${
                            cinema.depthMistColor.toLowerCase() === sw.hex.toLowerCase()
                              ? 'border-[#F3C454] scale-105'
                              : 'border-[#365B43]'
                          }`}
                          style={{ backgroundColor: sw.hex }}
                        />
                      ))}
                      <input
                        type="color"
                        aria-label="Custom depth mist color"
                        value={cinema.depthMistColor}
                        onChange={(e) => patchCinema({ depthMistColor: e.target.value })}
                        className="w-6 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Cinema Physical Bokeh Depth of Field */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <Focus size={12} />
              <span>Cinema Bokeh Depth of Field</span>
            </div>

            <button
              type="button"
              onClick={() => patchCinema({ cinemaDofEnabled: !cinema.cinemaDofEnabled })}
              className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                cinema.cinemaDofEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              <span>Physical Bokeh DoF</span>
              <span>{cinema.cinemaDofEnabled ? 'On' : 'Off'}</span>
            </button>

            {cinema.cinemaDofEnabled && (
              <div className="space-y-2 pl-1">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => patchCinema({ cinemaDofAutoFocus: true })}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                      cinema.cinemaDofAutoFocus ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    Auto-Focus Hero
                  </button>
                  <button
                    type="button"
                    onClick={() => patchCinema({ cinemaDofAutoFocus: false })}
                    className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                      !cinema.cinemaDofAutoFocus ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    Manual Focus
                  </button>
                </div>

                {!cinema.cinemaDofAutoFocus && (
                  <SliderNumericPair
                    label="Focus Distance"
                    value={cinema.cinemaDofFocusDistance}
                    min={0.8}
                    max={30.0}
                    step={0.2}
                    unit="m"
                    onChange={(cinemaDofFocusDistance) =>
                      patchCinema({ cinemaDofFocusDistance })
                    }
                  />
                )}

                <SliderNumericPair
                  label="Bokeh Blur (Aperture)"
                  value={cinema.cinemaDofAperture}
                  min={0.4}
                  max={5.5}
                  step={0.1}
                  onChange={(cinemaDofAperture) => patchCinema({ cinemaDofAperture })}
                />

                <SliderNumericPair
                  label="Sharp Focus Depth"
                  value={cinema.cinemaDofFocusRange}
                  min={0.8}
                  max={12.0}
                  step={0.2}
                  unit="m"
                  onChange={(cinemaDofFocusRange) => patchCinema({ cinemaDofFocusRange })}
                />
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: LENS, COLOR GRADING & FILM FINISH */}
      {activeTab === 'lens' && (
        <div className="space-y-2.5">
          {/* Tone Mapping & Filmic LUT */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Filmic Tone &amp; Color
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'agx', label: 'AgX Filmic' },
                  { id: 'aces', label: 'ACES Cinema' },
                ] as const
              ).map((tm) => (
                <button
                  key={tm.id}
                  type="button"
                  onClick={() => patchCinema({ toneMapping: tm.id })}
                  className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    cinema.toneMapping === tm.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                  }`}
                >
                  {tm.label}
                </button>
              ))}
            </div>

            {/* 3D Filmic LUT */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => patchCinema({ lutEnabled: !cinema.lutEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.lutEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>3D Cinema LUT</span>
                <span>{cinema.lutEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.lutEnabled && (
                <div className="pl-1">
                  <SliderNumericPair
                    label="LUT Blend"
                    value={cinema.lutIntensity}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(lutIntensity) => patchCinema({ lutIntensity })}
                  />
                </div>
              )}
            </div>

            {/* Color Grading */}
            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() =>
                  patchCinema({ colorGradingEnabled: !cinema.colorGradingEnabled })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.colorGradingEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Color Grading</span>
                <span>{cinema.colorGradingEnabled ? 'On' : 'Off'}</span>
              </button>

              {cinema.colorGradingEnabled && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1">
                    {COLOR_GRADING_PRESETS.slice(0, 8).map((grade) => {
                      const active = cinema.colorGradingPreset === grade.id;
                      return (
                        <button
                          key={grade.id}
                          type="button"
                          onClick={() =>
                            patchCinema({
                              colorGradingEnabled: true,
                              colorGradingPreset: grade.id,
                              saturation: grade.values.saturation,
                              temperature: grade.values.temperature,
                              highlightsWarmth: grade.values.highlightsWarmth,
                              shadowsCoolness: grade.values.shadowsCoolness,
                            })
                          }
                          className={`px-2 py-1 rounded-lg border text-left flex items-center gap-1.5 text-[10px] font-extrabold transition-colors ${
                            active
                              ? 'bg-[#F3C454]/20 border-[#F3C454] text-slate-900 dark:text-[#F3C454]'
                              : 'bg-[#E3EFE0]/65 dark:bg-[#0A150F] border-[#365B43] text-slate-700 dark:text-[#DCE8DC] hover:border-[#F3C454]/60'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-sm shrink-0 border border-black/30"
                            style={{
                              background: `linear-gradient(135deg, ${grade.swatchA}, ${grade.swatchB})`,
                            }}
                          />
                          <span className="truncate">{grade.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <SliderNumericPair
                    label="Temperature"
                    value={cinema.temperature}
                    min={-0.6}
                    max={0.6}
                    step={0.02}
                    onChange={(temperature) => patchCinema({ temperature })}
                  />
                  <SliderNumericPair
                    label="Saturation"
                    value={cinema.saturation}
                    min={-0.8}
                    max={0.6}
                    step={0.02}
                    onChange={(saturation) => patchCinema({ saturation })}
                  />
                  <SliderNumericPair
                    label="Warm Highlights"
                    value={cinema.highlightsWarmth}
                    min={-0.5}
                    max={0.5}
                    step={0.02}
                    onChange={(highlightsWarmth) => patchCinema({ highlightsWarmth })}
                  />
                  <SliderNumericPair
                    label="Cool Shadows"
                    value={cinema.shadowsCoolness}
                    min={-0.5}
                    max={0.5}
                    step={0.02}
                    onChange={(shadowsCoolness) => patchCinema({ shadowsCoolness })}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Lens Optics, AA & Film Grain */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <Film size={12} />
              <span>Optics, AA &amp; Film Finish</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => patchCinema({ traaEnabled: !cinema.traaEnabled })}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                  cinema.traaEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                TRAA: {cinema.traaEnabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => patchCinema({ sharpenEnabled: !cinema.sharpenEnabled })}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                  cinema.sharpenEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                Sharpen: {cinema.sharpenEnabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateLook({ bloomEnabled: !(sceneState.look.bloomEnabled ?? false) })
                }
                className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                  sceneState.look.bloomEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                Bloom: {sceneState.look.bloomEnabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateLook({ vignetteEnabled: !(sceneState.look.vignetteEnabled ?? false) })
                }
                className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                  sceneState.look.vignetteEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                Vignette: {sceneState.look.vignetteEnabled ? 'On' : 'Off'}
              </button>
            </div>

            {cinema.sharpenEnabled && (
              <SliderNumericPair
                label="Sharpen Strength"
                value={cinema.sharpenStrength}
                min={0.05}
                max={0.8}
                step={0.02}
                onChange={(sharpenStrength) => patchCinema({ sharpenStrength })}
              />
            )}

            <div className="space-y-2 pt-1 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() =>
                  patchCinema({ lensFlareEnabled: !cinema.lensFlareEnabled })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.lensFlareEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Optical Lens Flare</span>
                <span>{cinema.lensFlareEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.lensFlareEnabled && (
                <SliderNumericPair
                  label="Flare Intensity"
                  value={cinema.lensFlareIntensity}
                  min={0.05}
                  max={1.0}
                  step={0.05}
                  onChange={(lensFlareIntensity) => patchCinema({ lensFlareIntensity })}
                />
              )}

              <button
                type="button"
                onClick={() =>
                  patchCinema({
                    chromaticAberrationEnabled: !cinema.chromaticAberrationEnabled,
                  })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.chromaticAberrationEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Chromatic Aberration</span>
                <span>{cinema.chromaticAberrationEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.chromaticAberrationEnabled && (
                <SliderNumericPair
                  label="Fringe Amount"
                  value={cinema.chromaticAberrationIntensity}
                  min={0.04}
                  max={0.5}
                  step={0.02}
                  onChange={(chromaticAberrationIntensity) =>
                    patchCinema({ chromaticAberrationIntensity })
                  }
                />
              )}

              <button
                type="button"
                onClick={() => patchCinema({ halationEnabled: !cinema.halationEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.halationEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>35mm Film Halation &amp; Pro-Mist</span>
                <span>{cinema.halationEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.halationEnabled && (
                <SliderNumericPair
                  label="Halation Glow"
                  value={cinema.halationIntensity}
                  min={0.05}
                  max={1.2}
                  step={0.04}
                  onChange={(halationIntensity) => patchCinema({ halationIntensity })}
                />
              )}

              <button
                type="button"
                onClick={() =>
                  patchCinema({ filmGrainEnabled: !cinema.filmGrainEnabled })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.filmGrainEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Cinema Film Grain</span>
                <span>{cinema.filmGrainEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.filmGrainEnabled && (
                <SliderNumericPair
                  label="Grain Amount"
                  value={cinema.filmGrainIntensity}
                  min={0.02}
                  max={0.22}
                  step={0.01}
                  onChange={(filmGrainIntensity) => patchCinema({ filmGrainIntensity })}
                />
              )}

              <button
                type="button"
                onClick={() =>
                  patchCinema({ cameraBreathEnabled: !cinema.cameraBreathEnabled })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.cameraBreathEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Handheld Camera Breath</span>
                <span>{cinema.cameraBreathEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.cameraBreathEnabled && (
                <SliderNumericPair
                  label="Steadicam Sway"
                  value={cinema.cameraBreathIntensity}
                  min={0.1}
                  max={1.5}
                  step={0.05}
                  onChange={(cameraBreathIntensity) => patchCinema({ cameraBreathIntensity })}
                />
              )}
            </div>
          </section>
        </div>
      )}

      {/* Offline Still Preview & Deterministic Movie Export */}
      <section className="p-2.5 rounded-xl bg-[#D1E2CE]/80 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
            <Film size={13} />
            <span>Export Movie</span>
          </div>
          <span className="text-[10px] font-bold tabular-nums text-emerald-900/75 dark:text-[#CBE3C8]/75 whitespace-nowrap">
            {exportDims.width}×{exportDims.height} · {exportCfg.fps} fps
          </span>
        </div>

        {/* Format */}
        <div className="grid grid-cols-3 gap-1">
          {EXPORT_FORMAT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={isAnyBusy}
              onClick={() => patchExport({ format: opt.id })}
              className={`py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                exportCfg.format === opt.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Resolution */}
        <div className="grid grid-cols-4 gap-1">
          {EXPORT_RES_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={isAnyBusy}
              onClick={() => patchExport({ resolution: opt.id })}
              className={`py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                exportCfg.resolution === opt.id ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* FPS + Range */}
        <div className="grid grid-cols-2 gap-1.5">
          <div className="space-y-1">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-900/70 dark:text-[#CBE3C8]/70">
              Frame Rate
            </span>
            <div className="grid grid-cols-3 gap-1">
              {EXPORT_FPS_OPTIONS.map((fpsVal) => (
                <button
                  key={fpsVal}
                  type="button"
                  disabled={isAnyBusy}
                  onClick={() => patchExport({ fps: fpsVal })}
                  className={`py-1 rounded-md text-[10px] font-extrabold tabular-nums whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                    exportCfg.fps === fpsVal ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {fpsVal}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-900/70 dark:text-[#CBE3C8]/70">
              Range
            </span>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                disabled={isAnyBusy}
                onClick={() => patchExport({ rangeMode: 'full' })}
                className={`py-1 rounded-md text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                  exportCfg.rangeMode === 'full' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                Full
              </button>
              <button
                type="button"
                disabled={isAnyBusy}
                onClick={() => patchExport({ rangeMode: 'custom' })}
                className={`py-1 rounded-md text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                  exportCfg.rangeMode === 'custom' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                In–Out
              </button>
            </div>
          </div>
        </div>

        {exportCfg.rangeMode === 'custom' && (
          <div className="space-y-1.5 pt-0.5">
            <SliderNumericPair
              label="In Point"
              value={Math.round(exportCfg.rangeStart * 100)}
              min={0}
              max={95}
              step={1}
              unit="%"
              onChange={(v) =>
                patchExport({
                  rangeStart: Math.min(v / 100, exportCfg.rangeEnd - 0.02),
                })
              }
            />
            <SliderNumericPair
              label="Out Point"
              value={Math.round(exportCfg.rangeEnd * 100)}
              min={5}
              max={100}
              step={1}
              unit="%"
              onChange={(v) =>
                patchExport({
                  rangeEnd: Math.max(v / 100, exportCfg.rangeStart + 0.02),
                })
              }
            />
          </div>
        )}

        {/* Expandable Cinema Fidelity Controls */}
        <button
          type="button"
          onClick={() => setShowAdvancedExport((v) => !v)}
          className="w-full flex items-center justify-between text-[10px] font-extrabold text-emerald-900/80 dark:text-[#CBE3C8]/80 hover:text-emerald-950 dark:hover:text-[#F3C454] pt-0.5"
        >
          <span>Cinema Fidelity &amp; Bitrate</span>
          <span>{showAdvancedExport ? 'Hide' : 'Show'}</span>
        </button>

        {showAdvancedExport && (
          <div className="space-y-2 pt-0.5 border-t border-[#365B43]/35">
            <div className="space-y-1 pt-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-900/70 dark:text-[#CBE3C8]/70">
                  Supersampling
                </span>
                <span className="text-[9px] font-bold tabular-nums text-emerald-900/65 dark:text-[#CBE3C8]/65">
                  {exportDims.internalWidth}×{exportDims.internalHeight}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {EXPORT_SSAA_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isAnyBusy}
                    onClick={() => patchExport({ supersample: opt.value })}
                    className={`py-1 rounded-md text-[10px] font-extrabold tabular-nums whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                      exportCfg.supersample === opt.value ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                    } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-900/70 dark:text-[#CBE3C8]/70">
                Motion Blur Sub-Frames
              </span>
              <div className="grid grid-cols-3 gap-1">
                {EXPORT_MBLUR_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={isAnyBusy}
                    onClick={() => patchExport({ motionBlurSamples: opt.value })}
                    className={`py-1 rounded-md text-[10px] font-extrabold tabular-nums whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                      exportCfg.motionBlurSamples === opt.value
                        ? EMBOSSED_TAB_GREEN
                        : EMBOSSED_TAB_DARK
                    } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {exportCfg.format !== 'pngZip' && (
              <div className="space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-900/70 dark:text-[#CBE3C8]/70">
                  Bitrate Quality
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {EXPORT_QUALITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isAnyBusy}
                      onClick={() => patchExport({ quality: opt.id })}
                      className={`py-1 rounded-md text-[10px] font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                        exportCfg.quality === opt.id ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                      } ${isAnyBusy ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      {opt.label} {opt.rate}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Quiet Export Summary Line */}
        <div className="flex items-center justify-between text-[10px] font-semibold tabular-nums text-emerald-900/70 dark:text-[#CBE3C8]/70 pt-0.5">
          <span>
            {totalExportFrames} frames · {formatDurationCompact(exportRange.durationSec)}
          </span>
          <span>~{estimatedMb >= 10 ? estimatedMb.toFixed(0) : estimatedMb.toFixed(1)} MB</span>
        </div>

        {/* Single-Frame Still Preview Card (near render buttons) */}
        {stillPreview && (
          <div className="rounded-lg overflow-hidden border-2 border-[#365B43] bg-[#0B140E] space-y-1.5 pb-1.5">
            <div
              className="relative w-full mx-auto bg-black overflow-hidden cursor-pointer group"
              style={{
                aspectRatio: `${stillPreview.width} / ${stillPreview.height}`,
                maxHeight: 170,
              }}
              onClick={() => setStillLightboxOpen(true)}
              title="Click to inspect full-screen still preview"
            >
              <img
                src={stillPreview.dataUrl}
                alt="Rendered single-frame cinema preview"
                className="w-full h-full object-contain block"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setStillLightboxOpen(true);
                }}
                aria-label="Expand still preview"
                className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/70 text-[#F3C454] hover:bg-black/90 transition-colors"
              >
                <Maximize2 size={12} />
              </button>
            </div>
            <div className="px-2 flex items-center justify-between gap-1.5">
              <span className="text-[9px] font-bold tabular-nums text-[#CBE3C8]/80 truncate">
                {stillPreview.width}×{stillPreview.height} · {(stillPreview.renderMs / 1000).toFixed(1)}s · {stillPreview.playheadSec.toFixed(1)}s
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    downloadBlobUrl(
                      stillPreview.dataUrl,
                      `story-still-${stillPreview.width}x${stillPreview.height}.png`,
                    )
                  }
                  className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Download size={10} />
                  <span>PNG</span>
                </button>
                {onClearStillPreview && (
                  <button
                    type="button"
                    onClick={onClearStillPreview}
                    aria-label="Dismiss still preview"
                    className={`p-0.5 rounded-md ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <X size={10} />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Active Video Render Progress */}
        {renderProgress ? (
          <div className="p-2 rounded-lg bg-[#0A140D] border border-[#365B43] space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-extrabold text-[#F3C454] tabular-nums">
              <span className="truncate">
                {renderProgress.phase === 'preparing'
                  ? 'Preparing frame…'
                  : renderProgress.phase === 'encoding'
                    ? 'Finalizing video…'
                    : renderProgress.phase === 'zipping'
                      ? 'Packing PNG zip…'
                      : `Frame ${renderProgress.currentFrame} / ${renderProgress.totalFrames}`}
              </span>
              <span>{Math.round(renderProgress.percent)}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#1C3223] overflow-hidden">
              <div
                className="h-full bg-[#F3C454] transition-all duration-150"
                style={{ width: `${Math.max(2, Math.min(100, renderProgress.percent))}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2 text-[9px] font-bold tabular-nums text-[#CBE3C8]/75">
              <span>
                Elapsed {formatDurationCompact(renderProgress.elapsedSec)}
                {renderProgress.etaSec > 0 ? ` · ETA ${formatDurationCompact(renderProgress.etaSec)}` : ''}
              </span>
              <button
                type="button"
                onClick={onCancelVideoRender}
                className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <Square size={9} />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        ) : (
          /* Primary Action Row: Preview Still right beside Render Video */
          <div className="grid grid-cols-[auto_1fr] gap-1.5">
            <button
              type="button"
              disabled={!onPreviewStill || isRenderingStill}
              onClick={onPreviewStill}
              title="Render a single offline cinema frame at the current playhead to inspect final quality"
              className={`px-2.5 py-2 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK} ${
                !onPreviewStill || isRenderingStill ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            >
              <Camera size={13} />
              <span>{isRenderingStill ? 'Rendering…' : 'Preview Still'}</span>
            </button>
            <button
              type="button"
              disabled={!onStartVideoRender || isRenderingStill}
              onClick={onStartVideoRender}
              className={`px-3 py-2 rounded-xl text-[11px] font-black flex items-center justify-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW} ${
                !onStartVideoRender || isRenderingStill ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            >
              <Film size={13} />
              <span>{exportCfg.format === 'pngZip' ? 'Export Frames' : 'Render Video'}</span>
            </button>
          </div>
        )}

        {renderError && (
          <div className="px-2 py-1.5 rounded-lg bg-[#3A1616] border border-[#8E3232] text-[10px] font-bold text-[#FFD5D5]">
            {renderError}
          </div>
        )}

        {/* Completed Render Card */}
        {renderResult && !renderProgress && (
          <div className="rounded-lg border-2 border-[#4B7E58] bg-[#0B140E] overflow-hidden space-y-1.5 pb-2">
            {renderResult.format !== 'pngZip' && (
              <video
                src={renderResult.url}
                controls
                playsInline
                className="w-full block bg-black"
                style={{ maxHeight: 165 }}
              />
            )}
            <div className="px-2 pt-1 space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 text-[10px] font-extrabold text-[#B8F2C7] min-w-0">
                  <CheckCircle2 size={12} className="shrink-0" />
                  <span className="truncate">{renderResult.filename}</span>
                </div>
                {onClearRenderResult && (
                  <button
                    type="button"
                    onClick={onClearRenderResult}
                    aria-label="Dismiss render result"
                    className="text-[#CBE3C8]/70 hover:text-white shrink-0"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <div className="text-[9px] font-bold tabular-nums text-[#CBE3C8]/75">
                {renderResult.width}×{renderResult.height} · {renderResult.frameCount}f @ {renderResult.fps} fps · {formatFileSize(renderResult.sizeBytes)} · {formatDurationCompact(renderResult.elapsedSec)}
              </div>
              {renderResult.usedFallbackMime && (
                <div className="text-[9px] font-semibold text-[#F3C454]/90">
                  Saved as WebM because this browser cannot record native MP4.
                </div>
              )}
              <button
                type="button"
                onClick={() => downloadBlobUrl(renderResult.url, renderResult.filename)}
                className={`w-full py-1.5 rounded-lg text-[10px] font-extrabold flex items-center justify-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
              >
                <Download size={12} />
                <span>Download Again</span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Reset Cinema Settings */}
      <button
        type="button"
        onClick={() => onUpdateLook({ cinema: createDefaultStoryCinemaRender() })}
        className={`w-full py-1.5 px-3 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
      >
        <RotateCcw size={12} />
        <span>Reset Cinema Settings</span>
      </button>

      {/* Full-Screen Single-Frame Still Lightbox */}
      {stillLightboxOpen && stillPreview && (
        <div
          className="fixed inset-0 z-[120] bg-black/92 flex flex-col items-center justify-center p-4 gap-3"
          onClick={() => setStillLightboxOpen(false)}
        >
          <div
            className="relative max-w-[94vw] max-h-[82vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={stillPreview.dataUrl}
              alt="Full-screen cinema still preview"
              className="max-w-[94vw] max-h-[82vh] object-contain rounded-lg border-2 border-[#365B43] shadow-2xl"
            />
          </div>
          <div
            className="flex items-center gap-3 px-4 py-2 rounded-xl bg-[#0F1C14] border-2 border-[#365B43]"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-[11px] font-bold tabular-nums text-[#CBE3C8] whitespace-nowrap">
              {stillPreview.width}×{stillPreview.height}
              {stillPreview.supersample > 1
                ? ` (from ${stillPreview.internalWidth}×${stillPreview.internalHeight})`
                : ''}{' '}
              · {(stillPreview.renderMs / 1000).toFixed(1)}s · Playhead {stillPreview.playheadSec.toFixed(2)}s
            </span>
            <button
              type="button"
              onClick={() =>
                downloadBlobUrl(
                  stillPreview.dataUrl,
                  `story-still-${stillPreview.width}x${stillPreview.height}.png`,
                )
              }
              className={`px-3 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1.5 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
            >
              <Download size={12} />
              <span>Save PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setStillLightboxOpen(false)}
              className={`px-3 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              <X size={12} />
              <span>Close</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
