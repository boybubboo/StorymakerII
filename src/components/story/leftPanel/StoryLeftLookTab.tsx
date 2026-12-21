import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Camera, CloudSun, Crop, Image as ImageIcon, Sparkles, Sun } from 'lucide-react';
import {
  createDefaultStoryCinemaRender,
  type StoryLightItem,
  type StoryLookSettings,
  type StoryRenderStyle,
  type StorySceneState,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  resolveStoryFrameAspect,
  STORY_ASPECT_PRESETS,
  STORY_INSTAGRAM_VARIANTS,
  STORY_LOOK_PRESETS,
  STORY_SKY_MOOD_PRESETS,
  type StoryCameraFramingPreset,
} from '../storyHelpers';
import { CompactSliderRow } from './StoryLeftShared';

export interface StoryLeftLookTabProps {
  sceneState: StorySceneState;
  activeViewportFov: number;
  isSkyAtmosphereOpen?: boolean;
  onOpenSkyAtmosphere?: () => void;
  onApplyLookPreset: (presetId: string) => void;
  onUpdateLook: (patch: Partial<StoryLookSettings>) => void;
  onUpdateLight?: (id: string, patch: Partial<StoryLightItem>) => void;
  onApplySunPreset?: (azimuthDeg: number, elevationDeg: number) => void;
  onSelectLight?: (id: string) => void;
  onApplyCameraFraming: (preset: StoryCameraFramingPreset) => void;
  onChangeActiveFov: (fov: number) => void;
}

export const StoryLeftLookTab: React.FC<StoryLeftLookTabProps> = ({
  sceneState,
  activeViewportFov,
  isSkyAtmosphereOpen = false,
  onOpenSkyAtmosphere,
  onApplyLookPreset,
  onUpdateLook,
  onUpdateLight,
  onApplySunPreset,
  onSelectLight,
  onApplyCameraFraming,
  onChangeActiveFov,
}) => {
  const keyLight =
    sceneState.lights.find((l) => l.id === 'light_key_sun') ??
    sceneState.lights.find((l) => l.kind === 'directional') ??
    null;
  const cinema = sceneState.look.cinema ?? createDefaultStoryCinemaRender();
  const patchCinema = (patch: Partial<typeof cinema>) =>
    onUpdateLook({ cinema: { ...cinema, ...patch } });
  const customW = sceneState.look.customAspectWidth ?? 16;
  const customH = sceneState.look.customAspectHeight ?? 9;
  const [customWDraft, setCustomWDraft] = useState(String(customW));
  const [customHDraft, setCustomHDraft] = useState(String(customH));

  useEffect(() => {
    setCustomWDraft(String(customW));
  }, [customW]);

  useEffect(() => {
    setCustomHDraft(String(customH));
  }, [customH]);

  const soloLightId = sceneState.look.soloLightId ?? null;
  const toggleSolo = (id: string) =>
    onUpdateLook({ soloLightId: soloLightId === id ? null : id });
  const soloLabel = (() => {
    if (!soloLightId) return null;
    if (soloLightId === 'ambient') return 'Ambient Fill';
    if (soloLightId === 'ibl') return 'Environment Light (IBL)';
    if (soloLightId === 'rim') return 'Cinema Rim Light';
    return sceneState.lights.find((l) => l.id === soloLightId)?.name ?? 'Light';
  })();

  return (
  <div className="space-y-4">
    {soloLightId && (
      <div className="px-2.5 py-2 rounded-xl bg-[#F3C454]/20 border-2 border-[#F3C454] flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold text-amber-950 dark:text-[#FFF3C4] truncate">
          Solo: {soloLabel}
        </span>
        <button
          type="button"
          onClick={() => onUpdateLook({ soloLightId: null })}
          className={`px-2 py-1 rounded-lg text-[10px] font-black shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
        >
          Show All
        </button>
      </div>
    )}
    {/* Lighting & Atmosphere Presets */}
    <section className="space-y-2">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <Sun size={13} />
        <span>Lighting &amp; Atmosphere Presets</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {STORY_LOOK_PRESETS.map((preset) => {
          const active = sceneState.look.presetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyLookPreset(preset.id)}
              className={`p-2 rounded-xl border-2 text-left space-y-1.5 transition-colors ${
                active
                  ? 'bg-[#F3C454]/20 border-[#F3C454]'
                  : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14] border-[#365B43]/80 hover:border-[#F3C454]/70'
              }`}
            >
              <div
                className="h-5 w-full rounded-lg border border-[#365B43]"
                style={{
                  background: `linear-gradient(120deg, ${preset.swatchA}, ${preset.swatchB})`,
                }}
              />
              <div>
                <div className="text-xs font-extrabold leading-tight">{preset.label}</div>
                <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] truncate">
                  {preset.summary}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>

    {/* Sky & Atmosphere Entry Card -> Opens Right Inspector */}
    {(() => {
      const look = sceneState.look;
      const skyMood =
        STORY_SKY_MOOD_PRESETS.find((m) => m.id === (look.skyMoodId ?? 'studio')) ??
        STORY_SKY_MOOD_PRESETS[0];
      const skyOn = Boolean(look.skyDomeEnabled || sceneState.worldImported);
      const activeParts: string[] = [];
      activeParts.push(skyOn ? skyMood.label : 'Studio Sky');
      if (cinema.depthMistEnabled || look.fogDensity > 0.02) activeParts.push('Mist');
      if (look.weatherKind && look.weatherKind !== 'none') {
        activeParts.push(
          look.weatherKind.charAt(0).toUpperCase() + look.weatherKind.slice(1)
        );
      }
      if (look.godRaysEnabled || cinema.volumetricBeamsEnabled) activeParts.push('Beams');

      return (
        <section
          className={`p-3 rounded-xl border-2 space-y-2.5 transition-colors ${
            isSkyAtmosphereOpen
              ? 'bg-[#F3C454]/15 border-[#F3C454]'
              : 'bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-[#365B43]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <CloudSun size={13} />
              <span>Sky &amp; Atmosphere</span>
            </div>
            <span className="text-[10px] font-bold text-slate-600 dark:text-[#9CB0A3] truncate">
              {activeParts.join(' · ')}
            </span>
          </div>

          <div
            className="h-4 w-full rounded-lg border border-[#365B43]"
            style={{
              background: skyOn
                ? `linear-gradient(180deg, ${skyMood.zenithColor} 0%, ${skyMood.midColor} 55%, ${look.skyColor || skyMood.horizonColor} 100%)`
                : `linear-gradient(120deg, ${look.skyColor || '#0A1F13'}, ${look.fogColor || '#1C3627'})`,
            }}
          />

          <button
            type="button"
            onClick={() => onOpenSkyAtmosphere?.()}
            className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
              isSkyAtmosphereOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
            }`}
          >
            <span>
              {isSkyAtmosphereOpen
                ? 'Editing Sky, Clouds, Mist & Rain'
                : 'Edit Sky, Clouds, Mist & Rain'}
            </span>
            <span>→</span>
          </button>
        </section>
      );
    })()}

    {/* Direct Sunlight & Shadow Controls */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <Sun size={13} />
          <span>Direct Sun &amp; Shadows</span>
        </div>
        <div className="flex items-center gap-1.5">
          {keyLight && (
            <button
              type="button"
              onClick={() => {
                if (soloLightId !== keyLight.id && !keyLight.visible && onUpdateLight) {
                  onUpdateLight(keyLight.id, { visible: true });
                }
                toggleSolo(keyLight.id);
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
                soloLightId === keyLight.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
              }`}
              title="Solo Direct Sun (turn all other lights off)"
            >
              {soloLightId === keyLight.id ? 'Solo On' : 'Solo'}
            </button>
          )}
          {keyLight && onSelectLight && (
            <button
              type="button"
              onClick={() => onSelectLight(keyLight.id)}
              className="text-[10px] font-extrabold text-emerald-800 dark:text-[#8EF0B3] underline underline-offset-2"
            >
              Select Sun
            </button>
          )}
        </div>
      </div>

      {onApplySunPreset && (
        <div className="grid grid-cols-2 gap-1.5">
          {[
            { label: '3/4 Front-Right', az: 38, el: 48 },
            { label: '3/4 Front-Left', az: 322, el: 48 },
            { label: 'High Overhead', az: 30, el: 74 },
            { label: 'Back Rim', az: 160, el: 34 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onApplySunPreset(preset.az, preset.el)}
              className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}

      <CompactSliderRow
        label="Sun / Key Angle"
        value={sceneState.look.sunAngleDeg}
        min={0}
        max={360}
        step={2}
        unit="°"
        onChange={(sunAngleDeg) => onUpdateLook({ sunAngleDeg })}
      />
      <CompactSliderRow
        label="Sun Height"
        value={sceneState.look.sunElevationDeg ?? 46}
        min={8}
        max={85}
        step={1}
        unit="°"
        onChange={(sunElevationDeg) => onUpdateLook({ sunElevationDeg })}
      />

      {keyLight && onUpdateLight && (
        <>
          <CompactSliderRow
            label="Sun Strength"
            value={keyLight.intensity}
            min={0}
            max={5}
            step={0.05}
            onChange={(intensity) => onUpdateLight(keyLight.id, { intensity })}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
              Sun Color
            </span>
            <input
              type="color"
              value={keyLight.color}
              onChange={(e) => onUpdateLight(keyLight.id, { color: e.target.value })}
              className="w-7 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
            />
          </div>
          <button
            type="button"
            onClick={() => onUpdateLight(keyLight.id, { castShadow: !keyLight.castShadow })}
            className={`w-full py-1.5 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              keyLight.castShadow ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
            }`}
          >
            Cast Shadows: {keyLight.castShadow ? 'On' : 'Off'}
          </button>
          <CompactSliderRow
            label="Shadow Softness"
            value={keyLight.softness}
            min={0}
            max={1}
            step={0.05}
            onChange={(softness) => onUpdateLight(keyLight.id, { softness })}
          />
        </>
      )}

      <CompactSliderRow
        label="Shadow Area"
        value={sceneState.look.shadowSpread ?? (sceneState.worldImported ? 22 : 10)}
        min={6}
        max={50}
        step={1}
        unit="m"
        onChange={(shadowSpread) => onUpdateLook({ shadowSpread })}
      />
      <CompactSliderRow
        label="Exposure / Brightness"
        value={sceneState.look.exposure}
        min={0.4}
        max={2.2}
        step={0.05}
        onChange={(exposure) => onUpdateLook({ exposure })}
      />
      <div className="space-y-1">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => toggleSolo('ambient')}
            className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
              soloLightId === 'ambient' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
            title="Solo Ambient Fill (turn all other lights off)"
          >
            {soloLightId === 'ambient' ? 'Solo On' : 'Solo Ambient'}
          </button>
        </div>
        <CompactSliderRow
          label="Ambient Fill"
          value={sceneState.look.ambientFill}
          min={0}
          max={2.0}
          step={0.05}
          onChange={(ambientFill) => onUpdateLook({ ambientFill })}
        />
      </div>
      <div className="space-y-1">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => toggleSolo('ibl')}
            className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
              soloLightId === 'ibl' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
            title="Solo Environment Light / IBL (turn all other lights off)"
          >
            {soloLightId === 'ibl' ? 'Solo On' : 'Solo IBL'}
          </button>
        </div>
        <CompactSliderRow
          label="Environment Light (IBL)"
          value={cinema.iblIntensity}
          min={0}
          max={2.2}
          step={0.05}
          onChange={(iblIntensity) => patchCinema({ iblIntensity })}
        />
      </div>
      <div className="space-y-1">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => toggleSolo('rim')}
            className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${EMBOSSED_TAB_BASE} ${
              soloLightId === 'rim' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
            title="Solo Cinema Rim Light (turn all other lights off)"
          >
            {soloLightId === 'rim' ? 'Solo On' : 'Solo Rim'}
          </button>
        </div>
        <CompactSliderRow
          label="Cinema Rim Light"
          value={cinema.rimLightIntensity}
          min={0}
          max={2.2}
          step={0.05}
          onChange={(rimLightIntensity) => patchCinema({ rimLightIntensity })}
        />
      </div>
    </section>

    {/* Lens Glow & Vignette */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <Sparkles size={13} />
        <span>Glow &amp; Vignette</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onUpdateLook({ bloomEnabled: !(sceneState.look.bloomEnabled ?? false) })
          }
          className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            sceneState.look.bloomEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          Bloom Glow: {sceneState.look.bloomEnabled ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateLook({ vignetteEnabled: !(sceneState.look.vignetteEnabled ?? true) })
          }
          className={`py-1.5 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            sceneState.look.vignetteEnabled !== false ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          Vignette: {sceneState.look.vignetteEnabled !== false ? 'On' : 'Off'}
        </button>
      </div>

      {sceneState.look.bloomEnabled && (
        <CompactSliderRow
          label="Bloom Strength"
          value={sceneState.look.bloomIntensity ?? 0.35}
          min={0.05}
          max={1.2}
          step={0.05}
          onChange={(bloomIntensity) => onUpdateLook({ bloomIntensity })}
        />
      )}
    </section>

    {/* Camera & Framing */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <Camera size={13} />
        <span>Camera Framing Helpers</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(
          [
            { id: 'wide', label: 'Wide' },
            { id: 'medium', label: 'Medium' },
            { id: 'closeup', label: 'Close-Up' },
            { id: 'lowAngle', label: 'Low Angle' },
          ] as const
        ).map((cam) => (
          <button
            key={cam.id}
            type="button"
            onClick={() => onApplyCameraFraming(cam.id)}
            className={`py-1.5 px-2 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            {cam.label}
          </button>
        ))}
      </div>
      <CompactSliderRow
        label="Field of View (FOV)"
        value={activeViewportFov}
        min={20}
        max={90}
        step={1}
        unit="°"
        onChange={onChangeActiveFov}
      />

      {/* Aspect Framing */}
      {(() => {
        const activeAspect = sceneState.look.aspectPreset ?? 'free';
        const activeIgVariant = sceneState.look.instagramVariant ?? '4:5';
        const resolved = resolveStoryFrameAspect(sceneState.look);
        const isSolidMatte = (sceneState.look.framingMatteOpacity ?? 0.72) >= 0.95;

        return (
          <div className="pt-2.5 border-t border-[#365B43]/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                <Crop size={12} />
                <span>Framing</span>
              </div>
              <span className="text-[10px] font-mono font-extrabold text-emerald-900/80 dark:text-[#9CB0A3] tabular-nums">
                {resolved.label}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {STORY_ASPECT_PRESETS.map((preset) => {
                const isSelected = activeAspect === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.hint}
                    onClick={() => onUpdateLook({ aspectPreset: preset.id })}
                    className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      isSelected ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            {activeAspect === 'instagram' && (
              <div className="grid grid-cols-3 gap-1">
                {STORY_INSTAGRAM_VARIANTS.map((variant) => {
                  const isSelected = activeIgVariant === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() =>
                        onUpdateLook({
                          aspectPreset: 'instagram',
                          instagramVariant: variant.id,
                        })
                      }
                      className={`py-1 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                        isSelected ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                      }`}
                    >
                      {variant.label}
                    </button>
                  );
                })}
              </div>
            )}

            {activeAspect === 'custom' && (
              <div className="flex items-center gap-1.5">
                <label className="flex-1 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E4EFE2] dark:bg-[#0B1510] border border-[#365B43]">
                  <span className="text-[10px] font-black text-emerald-900/80 dark:text-[#9CB0A3]">
                    W
                  </span>
                  <input
                    type="number"
                    min={0.1}
                    max={9999}
                    step="any"
                    aria-label="Custom frame width ratio"
                    value={customWDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setCustomWDraft(raw);
                      const val = parseFloat(raw);
                      if (Number.isFinite(val) && val > 0) {
                        onUpdateLook({ customAspectWidth: val });
                      }
                    }}
                    onBlur={() => {
                      const val = parseFloat(customWDraft);
                      if (!Number.isFinite(val) || val <= 0) {
                        setCustomWDraft(String(customW));
                      }
                    }}
                    className="w-full min-w-0 bg-transparent text-xs font-extrabold tabular-nums text-emerald-950 dark:text-[#F3F5FA] focus:outline-none"
                  />
                </label>
                <span className="text-xs font-black text-emerald-900/70 dark:text-[#9CB0A3]">:</span>
                <label className="flex-1 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E4EFE2] dark:bg-[#0B1510] border border-[#365B43]">
                  <span className="text-[10px] font-black text-emerald-900/80 dark:text-[#9CB0A3]">
                    H
                  </span>
                  <input
                    type="number"
                    min={0.1}
                    max={9999}
                    step="any"
                    aria-label="Custom frame height ratio"
                    value={customHDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setCustomHDraft(raw);
                      const val = parseFloat(raw);
                      if (Number.isFinite(val) && val > 0) {
                        onUpdateLook({ customAspectHeight: val });
                      }
                    }}
                    onBlur={() => {
                      const val = parseFloat(customHDraft);
                      if (!Number.isFinite(val) || val <= 0) {
                        setCustomHDraft(String(customH));
                      }
                    }}
                    className="w-full min-w-0 bg-transparent text-xs font-extrabold tabular-nums text-emerald-950 dark:text-[#F3F5FA] focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  title="Swap width and height"
                  aria-label="Swap custom framing orientation"
                  onClick={() =>
                    onUpdateLook({
                      customAspectWidth: customH,
                      customAspectHeight: customW,
                    })
                  }
                  className={`p-1.5 rounded-lg ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <ArrowLeftRight size={12} />
                </button>
              </div>
            )}

            {activeAspect !== 'free' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLook({
                      framingRuleOfThirds: !(sceneState.look.framingRuleOfThirds ?? false),
                    })
                  }
                  className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    sceneState.look.framingRuleOfThirds ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  Thirds: {sceneState.look.framingRuleOfThirds ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLook({
                      framingMatteOpacity: isSolidMatte ? 0.72 : 1.0,
                    })
                  }
                  className={`py-1 px-2 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    isSolidMatte ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  Matte: {isSolidMatte ? 'Solid' : 'Dim'}
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </section>

    {/* Render / Surface Look */}
    <section className="p-3 rounded-xl bg-[#D1E2CE]/65 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <ImageIcon size={13} />
        <span>Render / Surface Look</span>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {(
          [
            { id: 'pbr', label: 'Standard PBR' },
            { id: 'matte', label: 'Soft / Matte' },
            { id: 'stylized', label: 'Stylized' },
          ] as { id: StoryRenderStyle; label: string }[]
        ).map((style) => (
          <button
            key={style.id}
            type="button"
            onClick={() => onUpdateLook({ renderStyle: style.id })}
            className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
              sceneState.look.renderStyle === style.id
                ? EMBOSSED_TAB_YELLOW
                : EMBOSSED_TAB_DARKER
            }`}
          >
            {style.label}
          </button>
        ))}
      </div>
      <CompactSliderRow
        label="Shadow / Contrast"
        value={sceneState.look.contrast}
        min={0.5}
        max={1.6}
        step={0.05}
        onChange={(contrast) => onUpdateLook({ contrast })}
      />
    </section>
  </div>
  );
};
