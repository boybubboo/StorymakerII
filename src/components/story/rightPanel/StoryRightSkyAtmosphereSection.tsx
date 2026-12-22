import React, { useState } from 'react';
import {
  CloudFog,
  CloudRain,
  CloudSun,
  Sliders,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  createDefaultStoryCinemaRender,
  type StoryLookSettings,
  type StorySceneState,
  type StorySkyMoodId,
  type StoryWeatherKind,
} from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import {
  resolveStoryCinemaSettings,
  STORY_SKY_MOOD_PRESETS,
} from '../storyHelpers';
import { SliderNumericPair } from './StoryRightShared';

type SkyAtmoTab = 'sky' | 'mist' | 'weather';

const DEPTH_MIST_SWATCHES = [
  { hex: '#9AC2AE', label: 'Forest Mist' },
  { hex: '#AFC8DC', label: 'Blue Ridge' },
  { hex: '#D99E72', label: 'Dusk Haze' },
  { hex: '#CBD5E1', label: 'Studio Air' },
];

const BEAM_COLOR_SWATCHES = [
  { hex: '#FFE6A8', label: 'Sun Gold' },
  { hex: '#FFB86C', label: 'Dusk Amber' },
  { hex: '#CFE8FF', label: 'Moonbeam' },
  { hex: '#C8F5D4', label: 'Forest Glade' },
];

const WEATHER_MODES: { id: StoryWeatherKind; label: string }[] = [
  { id: 'none', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'storm', label: 'Storm' },
  { id: 'snow', label: 'Snow' },
  { id: 'fireflies', label: 'Motes' },
];

const CLOUD_SHADOW_SWATCHES = [
  { hex: '#8CA8D4', label: 'Pixar Blue' },
  { hex: '#A68CA8', label: 'Warm Mauve' },
  { hex: '#687B94', label: 'Cool Slate' },
  { hex: '#344156', label: 'Deep Storm' },
];

const CLOUD_STYLE_PRESETS: {
  id: string;
  label: string;
  subtitle: string;
  patch: Partial<StoryLookSettings>;
}[] = [
  {
    id: 'natural',
    label: 'Natural',
    subtitle: 'Cumulus',
    patch: {
      cloudSeparation: 0.15,
      cloudEdgeDetail: 0.68,
      cloudSoftness: 0.62,
      cloudOpacity: 0.88,
      cloudTopLight: 1.05,
      cloudShadowDepth: 0.55,
      cloudTopColor: '',
      cloudShadowColor: '',
      stormClouds: false,
    },
  },
  {
    id: 'pixar',
    label: 'Pixar Puffy',
    subtitle: 'Cauliflower',
    patch: {
      cloudSeparation: 0.88,
      cloudEdgeDetail: 0.58,
      cloudSoftness: 0.22,
      cloudDensity: 0.54,
      cloudOpacity: 0.96,
      cloudScale: 1.15,
      cloudTopLight: 1.28,
      cloudShadowDepth: 0.72,
      cloudTopColor: '#FFFDF7',
      cloudShadowColor: '#8CA8D4',
      stormClouds: false,
    },
  },
  {
    id: 'wispy',
    label: 'Wispy High',
    subtitle: 'Cirrus',
    patch: {
      cloudSeparation: 0.22,
      cloudEdgeDetail: 0.86,
      cloudSoftness: 0.88,
      cloudDensity: 0.42,
      cloudOpacity: 0.74,
      cloudHeight: 18,
      cloudTopLight: 1.12,
      cloudShadowDepth: 0.35,
      cloudTopColor: '',
      cloudShadowColor: '',
      stormClouds: false,
    },
  },
  {
    id: 'storm',
    label: 'Storm Front',
    subtitle: 'Thunderhead',
    patch: {
      cloudSeparation: 0.52,
      cloudEdgeDetail: 0.62,
      cloudSoftness: 0.46,
      cloudDensity: 0.78,
      cloudOpacity: 0.95,
      cloudTopLight: 0.82,
      cloudShadowDepth: 1.18,
      cloudTopColor: '#CBD5E1',
      cloudShadowColor: '#344156',
      stormClouds: true,
      stormIntensity: 0.78,
    },
  },
];

const CloudPresetThumbnail: React.FC<{ id: string }> = ({ id }) => {
  if (id === 'pixar') {
    return (
      <svg viewBox="0 0 64 32" className="w-full h-full block" preserveAspectRatio="none">
        <defs>
          <linearGradient id="cloud-pixar-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E40AF" />
            <stop offset="100%" stopColor="#60A5FA" />
          </linearGradient>
          <linearGradient id="cloud-pixar-body" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFDF7" />
            <stop offset="60%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor="#8CA8D4" />
          </linearGradient>
        </defs>
        <rect width="64" height="32" fill="url(#cloud-pixar-sky)" />
        <g fill="url(#cloud-pixar-body)">
          <ellipse cx="32" cy="22" rx="19" ry="6.5" />
          <circle cx="21" cy="18" r="7.5" />
          <circle cx="43" cy="18" r="7" />
          <circle cx="32" cy="13" r="8.5" />
          <circle cx="13" cy="22" r="4.2" />
          <circle cx="51" cy="21" r="4.2" />
          <circle cx="26" cy="11" r="4.2" />
          <circle cx="38" cy="10" r="4" />
        </g>
        <path
          d="M 28 7.5 A 8.5 8.5 0 0 1 36 7.5"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeLinecap="round"
          fill="none"
          opacity="0.95"
        />
        <path
          d="M 17 13.5 A 7.5 7.5 0 0 1 23 12.5"
          stroke="#FFFFFF"
          strokeWidth="1.1"
          strokeLinecap="round"
          fill="none"
          opacity="0.9"
        />
        <path
          d="M 40 13.5 A 7 7 0 0 1 46 14"
          stroke="#FFFFFF"
          strokeWidth="1.1"
          strokeLinecap="round"
          fill="none"
          opacity="0.9"
        />
      </svg>
    );
  }

  if (id === 'wispy') {
    return (
      <svg viewBox="0 0 64 32" className="w-full h-full block" preserveAspectRatio="none">
        <defs>
          <linearGradient id="cloud-wispy-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E3A8A" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <rect width="64" height="32" fill="url(#cloud-wispy-sky)" />
        <path
          d="M 4 10 C 18 8, 36 12, 54 9 T 62 8"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          fill="none"
          opacity="0.75"
        />
        <path
          d="M 8 16 C 24 13, 42 17, 58 14"
          stroke="#FFFFFF"
          strokeWidth="3.0"
          strokeLinecap="round"
          fill="none"
          opacity="0.85"
        />
        <path
          d="M 2 22 C 16 19, 34 23, 50 20 T 60 21"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
          opacity="0.6"
        />
        <path
          d="M 18 6 C 30 5, 42 8, 52 7"
          stroke="#FFFFFF"
          strokeWidth="1.2"
          strokeLinecap="round"
          fill="none"
          opacity="0.45"
        />
      </svg>
    );
  }

  if (id === 'storm') {
    return (
      <svg viewBox="0 0 64 32" className="w-full h-full block" preserveAspectRatio="none">
        <defs>
          <linearGradient id="cloud-storm-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0F172A" />
            <stop offset="100%" stopColor="#334155" />
          </linearGradient>
          <linearGradient id="cloud-storm-anvil" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#94A3B8" />
            <stop offset="40%" stopColor="#475569" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
        </defs>
        <rect width="64" height="32" fill="url(#cloud-storm-sky)" />
        <path
          d="M 3 26 C 4 17, 12 14, 20 15 C 24 9, 36 7, 46 10 C 52 11, 61 15, 61 26 Z"
          fill="url(#cloud-storm-anvil)"
        />
        <path
          d="M 17 15 C 23 10, 33 8, 41 10 C 47 11, 51 14, 55 16 C 49 14, 39 11, 31 12 C 23 13, 19 14, 17 15 Z"
          fill="#E2E8F0"
          opacity="0.7"
        />
        <path
          d="M 34 16 L 30 22 L 34 22 L 31 28"
          stroke="#FDE047"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
          opacity="0.95"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 32" className="w-full h-full block" preserveAspectRatio="none">
      <defs>
        <linearGradient id="cloud-natural-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#BAE6FD" />
        </linearGradient>
      </defs>
      <rect width="64" height="32" fill="url(#cloud-natural-sky)" />
      <path
        d="M 4 25 C 4 21, 9 18, 16 19 C 19 13, 27 11, 35 14 C 40 10, 50 11, 54 16 C 59 17, 62 20, 60 25 Z"
        fill="#FFFFFF"
        opacity="0.96"
      />
      <path
        d="M 4 25 C 14 26, 32 26, 60 25 C 54 23, 42 22.5, 35 23 C 24 23, 14 22.5, 4 25 Z"
        fill="#93C5FD"
        opacity="0.55"
      />
    </svg>
  );
};

export interface StoryRightSkyAtmosphereSectionProps {
  sceneState: StorySceneState;
  onUpdateLook: (patch: Partial<StoryLookSettings>) => void;
  onOpenCinemaRender?: () => void;
}

export const StoryRightSkyAtmosphereSection: React.FC<StoryRightSkyAtmosphereSectionProps> = ({
  sceneState,
  onUpdateLook,
  onOpenCinemaRender,
}) => {
  const [activeTab, setActiveTab] = useState<SkyAtmoTab>('sky');
  const look = sceneState.look;
  const cinema = resolveStoryCinemaSettings(look);
  const patchCinema = (patch: Partial<typeof cinema>) =>
    onUpdateLook({ cinema: { ...createDefaultStoryCinemaRender(), ...cinema, ...patch } });

  const skyDomeOn = Boolean(look.skyDomeEnabled);
  const activeMoodId: StorySkyMoodId = look.skyMoodId ?? (skyDomeOn ? 'clear' : 'studio');
  const activeMood =
    STORY_SKY_MOOD_PRESETS.find((m) => m.id === activeMoodId) ?? STORY_SKY_MOOD_PRESETS[1];
  const weatherKind: StoryWeatherKind = look.weatherKind ?? 'none';

  const applySkyMood = (moodId: StorySkyMoodId) => {
    const mood = STORY_SKY_MOOD_PRESETS.find((m) => m.id === moodId);
    if (!mood) return;
    onUpdateLook({
      skyDomeEnabled: moodId === 'studio' ? skyDomeOn : true,
      skyMoodId: moodId,
      skyColor: mood.horizonColor,
      skyMidColor: '',
      skyZenithColor: '',
      cloudTopColor: '',
      cloudDensity: mood.defaultCloudDensity,
      stormClouds: mood.defaultStormClouds,
      stormIntensity: mood.defaultStormIntensity,
      ...(moodId === 'storm' && weatherKind === 'none'
        ? { weatherKind: 'storm', weatherIntensity: 0.72, weatherWind: 0.9 }
        : {}),
    });
  };

  return (
    <div className="space-y-3">
      {/* Instant Layer Switches */}
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() =>
            onUpdateLook({
              skyDomeEnabled: !skyDomeOn,
              skyMoodId: !skyDomeOn && activeMoodId === 'studio' ? 'clear' : activeMoodId,
            })
          }
          className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            skyDomeOn || sceneState.worldImported ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          Sky: {skyDomeOn || sceneState.worldImported ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() => patchCinema({ depthMistEnabled: !cinema.depthMistEnabled })}
          className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            cinema.depthMistEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          Mist: {cinema.depthMistEnabled ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          onClick={() =>
            onUpdateLook({
              weatherKind: weatherKind === 'none' ? 'rain' : 'none',
            })
          }
          className={`py-1.5 px-1.5 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
            weatherKind !== 'none' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
          }`}
        >
          {weatherKind === 'none' ? 'Weather: Off' : `Weather: ${weatherKind}`}
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('sky')}
          className={`py-1.5 px-1 rounded-lg text-[10px] font-black flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
            activeTab === 'sky' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <CloudSun size={11} />
          <span>Sky &amp; Clouds</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('mist')}
          className={`py-1.5 px-1 rounded-lg text-[10px] font-black flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
            activeTab === 'mist' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <CloudFog size={11} />
          <span>Fog &amp; Mist</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('weather')}
          className={`py-1.5 px-1 rounded-lg text-[10px] font-black flex items-center justify-center gap-1 ${EMBOSSED_TAB_BASE} ${
            activeTab === 'weather' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
          }`}
        >
          <CloudRain size={11} />
          <span>Rain &amp; Rays</span>
        </button>
      </div>

      {/* TAB 1: SKY DOME, HORIZON CONTRAST, VIGNETTE & CLOUDS */}
      {activeTab === 'sky' && (
        <div className="space-y-2.5">
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                <CloudSun size={12} />
                <span>Horizon Sky &amp; Vignette</span>
              </div>
              {sceneState.worldImported && (
                <span className="text-[9px] font-bold text-emerald-800 dark:text-[#9CB0A3]">
                  World Synced
                </span>
              )}
            </div>

            {!sceneState.worldImported && (
              <button
                type="button"
                onClick={() =>
                  onUpdateLook({
                    skyDomeEnabled: !skyDomeOn,
                    skyMoodId: !skyDomeOn && activeMoodId === 'studio' ? 'clear' : activeMoodId,
                  })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  skyDomeOn ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Procedural 3D Sky &amp; Clouds</span>
                <span>{skyDomeOn ? 'On' : 'Off'}</span>
              </button>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {STORY_SKY_MOOD_PRESETS.map((mood) => {
                const isSelected = activeMoodId === mood.id && (skyDomeOn || mood.id === 'studio');
                return (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() => applySkyMood(mood.id)}
                    className={`p-1.5 rounded-lg border-2 text-left space-y-1 transition-colors ${
                      isSelected
                        ? 'bg-[#F3C454]/20 border-[#F3C454]'
                        : 'bg-[#E3EFE0]/70 dark:bg-[#0A150F] border-[#365B43] hover:border-[#F3C454]/60'
                    }`}
                  >
                    <div
                      className="h-3.5 w-full rounded border border-black/25"
                      style={{
                        background: `linear-gradient(180deg, ${mood.zenithColor} 0%, ${mood.midColor} 55%, ${mood.horizonColor} 100%)`,
                      }}
                    />
                    <div className="text-[10px] font-extrabold truncate text-slate-900 dark:text-[#F3F5FA]">
                      {mood.label}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Horizon / Mid / Zenith Gradient Colors */}
            <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
              <div className="grid grid-cols-3 gap-1.5">
                <label className="flex flex-col items-center gap-1 p-1.5 rounded-lg bg-[#E3EFE0]/70 dark:bg-[#0A150F] border border-[#365B43]/70 cursor-pointer">
                  <span className="text-[9px] font-extrabold uppercase text-slate-700 dark:text-[#DCE8DC]">
                    Horizon
                  </span>
                  <input
                    type="color"
                    aria-label="Sky horizon color"
                    value={look.skyColor || activeMood.horizonColor}
                    onChange={(e) => onUpdateLook({ skyColor: e.target.value })}
                    className="w-full h-5 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                  />
                </label>
                <label className="flex flex-col items-center gap-1 p-1.5 rounded-lg bg-[#E3EFE0]/70 dark:bg-[#0A150F] border border-[#365B43]/70 cursor-pointer">
                  <span className="text-[9px] font-extrabold uppercase text-slate-700 dark:text-[#DCE8DC]">
                    Mid Sky
                  </span>
                  <input
                    type="color"
                    aria-label="Mid sky color"
                    value={look.skyMidColor || activeMood.midColor}
                    onChange={(e) =>
                      onUpdateLook({ skyDomeEnabled: true, skyMidColor: e.target.value })
                    }
                    className="w-full h-5 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                  />
                </label>
                <label className="flex flex-col items-center gap-1 p-1.5 rounded-lg bg-[#E3EFE0]/70 dark:bg-[#0A150F] border border-[#365B43]/70 cursor-pointer">
                  <span className="text-[9px] font-extrabold uppercase text-slate-700 dark:text-[#DCE8DC]">
                    Zenith
                  </span>
                  <input
                    type="color"
                    aria-label="Zenith sky color"
                    value={look.skyZenithColor || activeMood.zenithColor}
                    onChange={(e) =>
                      onUpdateLook({ skyDomeEnabled: true, skyZenithColor: e.target.value })
                    }
                    className="w-full h-5 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                  />
                </label>
              </div>

              {(skyDomeOn || sceneState.worldImported) && (
                <>
                  <SliderNumericPair
                    label="Horizon Band"
                    value={look.skyHorizonBand ?? 0.34}
                    min={0.1}
                    max={0.9}
                    step={0.02}
                    onChange={(skyHorizonBand) =>
                      onUpdateLook({ skyDomeEnabled: true, skyHorizonBand })
                    }
                  />
                  <SliderNumericPair
                    label="Horizon Contrast"
                    value={look.skyHorizonContrast ?? 1.0}
                    min={0.55}
                    max={1.65}
                    step={0.02}
                    onChange={(skyHorizonContrast) =>
                      onUpdateLook({ skyDomeEnabled: true, skyHorizonContrast })
                    }
                  />
                  <SliderNumericPair
                    label="Sky Vignette"
                    value={look.skyVignette ?? 0.0}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(skyVignette) =>
                      onUpdateLook({ skyDomeEnabled: true, skyVignette })
                    }
                  />
                </>
              )}

              {/* Camera Lens Vignette */}
              <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLook({ vignetteEnabled: !(look.vignetteEnabled ?? false) })
                  }
                  className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                    look.vignetteEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  <span>Frame Vignette</span>
                  <span>{look.vignetteEnabled ? 'On' : 'Off'}</span>
                </button>
                {look.vignetteEnabled && (
                  <div className="space-y-2">
                    <SliderNumericPair
                      label="Vignette Strength"
                      value={look.vignetteIntensity ?? 0.24}
                      min={0}
                      max={0.85}
                      step={0.02}
                      onChange={(vignetteIntensity) => onUpdateLook({ vignetteIntensity })}
                    />
                    <SliderNumericPair
                      label="Vignette Softness"
                      value={look.vignetteSoftness ?? 0.58}
                      min={0.15}
                      max={1.0}
                      step={0.02}
                      onChange={(vignetteSoftness) => onUpdateLook({ vignetteSoftness })}
                    />
                  </div>
                )}
              </div>
            </div>
          </section>

          {(skyDomeOn || sceneState.worldImported) && (
            <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
              <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                <span>Cloud Shaping &amp; Mass</span>
                <span className="text-[8.5px] font-bold tracking-normal lowercase text-slate-500 dark:text-[#9CB0A3]">presets</span>
              </div>

              {/* Quick Cloud Looks with Micro-Silhouette Previews */}
              <div className="grid grid-cols-4 gap-1.5">
                {CLOUD_STYLE_PRESETS.map((preset) => {
                  const isActive =
                    preset.id === 'pixar'
                      ? (look.cloudSeparation ?? 0) > 0.65 && !look.stormClouds && (look.cloudSoftness ?? 0.62) < 0.45
                      : preset.id === 'storm'
                      ? Boolean(look.stormClouds)
                      : preset.id === 'wispy'
                      ? (look.cloudSoftness ?? 0.62) > 0.8 && (look.cloudEdgeDetail ?? 0.65) > 0.75
                      : (look.cloudSeparation ?? 0) <= 0.25 &&
                        !look.stormClouds &&
                        (look.cloudSoftness ?? 0.62) <= 0.75;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={`${preset.label} (${preset.subtitle})`}
                      onClick={() => onUpdateLook({ skyDomeEnabled: true, ...preset.patch })}
                      className={`p-1 rounded-lg border-2 text-center flex flex-col items-center gap-1 transition-all group ${
                        isActive
                          ? 'bg-[#F3C454]/25 border-[#F3C454] shadow-[0_0_8px_rgba(243,196,84,0.3)]'
                          : 'bg-[#E3EFE0]/70 dark:bg-[#0A150F] border-[#365B43] hover:border-[#F3C454]/60'
                      }`}
                    >
                      <div className="w-full h-8 rounded border border-black/25 overflow-hidden shadow-inner group-hover:scale-[1.02] transition-transform">
                        <CloudPresetThumbnail id={preset.id} />
                      </div>
                      <div className="w-full flex flex-col items-center leading-none">
                        <span className="text-[9px] font-black truncate w-full text-slate-900 dark:text-[#F3F5FA]">
                          {preset.label}
                        </span>
                        <span className="text-[7.5px] font-medium tracking-tight truncate w-full text-slate-500 dark:text-[#9CB0A3] mt-0.5">
                          {preset.subtitle}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                <SliderNumericPair
                  label="Separated Masses"
                  value={look.cloudSeparation ?? 0.0}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(cloudSeparation) =>
                    onUpdateLook({ skyDomeEnabled: true, cloudSeparation })
                  }
                />
                <SliderNumericPair
                  label="Edge Detail (Noise)"
                  value={look.cloudEdgeDetail ?? 0.65}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(cloudEdgeDetail) =>
                    onUpdateLook({ skyDomeEnabled: true, cloudEdgeDetail })
                  }
                />
                <SliderNumericPair
                  label="Edge Softness"
                  value={look.cloudSoftness ?? 0.62}
                  min={0.05}
                  max={1}
                  step={0.02}
                  onChange={(cloudSoftness) =>
                    onUpdateLook({ skyDomeEnabled: true, cloudSoftness })
                  }
                />
                <SliderNumericPair
                  label="Cloud Cover"
                  value={look.cloudDensity ?? 0.52}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(cloudDensity) => onUpdateLook({ skyDomeEnabled: true, cloudDensity })}
                />
                <SliderNumericPair
                  label="Cloud Opacity"
                  value={look.cloudOpacity ?? 0.85}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(cloudOpacity) => onUpdateLook({ skyDomeEnabled: true, cloudOpacity })}
                />
                <SliderNumericPair
                  label="Cloud Scale"
                  value={look.cloudScale ?? 1.0}
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  onChange={(cloudScale) => onUpdateLook({ skyDomeEnabled: true, cloudScale })}
                />
                <SliderNumericPair
                  label="Cloud Altitude"
                  value={look.cloudHeight ?? 0}
                  min={-15}
                  max={45}
                  step={1}
                  onChange={(cloudHeight) => onUpdateLook({ skyDomeEnabled: true, cloudHeight })}
                />
                <SliderNumericPair
                  label="Drift Speed"
                  value={look.cloudSpeed ?? 0.85}
                  min={0}
                  max={2.5}
                  step={0.05}
                  onChange={(cloudSpeed) => onUpdateLook({ skyDomeEnabled: true, cloudSpeed })}
                />
              </div>

              {/* Top Light & Bottom Shadow Sculpting */}
              <div className="pt-2 border-t border-[#365B43]/50 space-y-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                  Top Light &amp; Bottom Shadow
                </div>
                <SliderNumericPair
                  label="Top Light"
                  value={look.cloudTopLight ?? 1.05}
                  min={0.35}
                  max={1.85}
                  step={0.02}
                  onChange={(cloudTopLight) =>
                    onUpdateLook({ skyDomeEnabled: true, cloudTopLight })
                  }
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                    Top Highlight Tint
                  </span>
                  <div className="flex items-center gap-1.5">
                    {look.cloudTopColor && (
                      <button
                        type="button"
                        onClick={() => onUpdateLook({ cloudTopColor: '' })}
                        className="text-[9px] font-extrabold text-emerald-800 dark:text-[#9CB0A3] hover:underline"
                      >
                        Auto
                      </button>
                    )}
                    <input
                      type="color"
                      aria-label="Cloud top highlight color"
                      value={look.cloudTopColor || activeMood.cloudColor}
                      onChange={(e) =>
                        onUpdateLook({ skyDomeEnabled: true, cloudTopColor: e.target.value })
                      }
                      className="w-7 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                    />
                  </div>
                </div>

                <SliderNumericPair
                  label="Bottom Shadow"
                  value={look.cloudShadowDepth ?? 0.55}
                  min={0}
                  max={1.4}
                  step={0.02}
                  onChange={(cloudShadowDepth) =>
                    onUpdateLook({ skyDomeEnabled: true, cloudShadowDepth })
                  }
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                    Shadow Tint
                  </span>
                  <div className="flex items-center gap-1.5">
                    {look.cloudShadowColor && (
                      <button
                        type="button"
                        onClick={() => onUpdateLook({ cloudShadowColor: '' })}
                        className="text-[9px] font-extrabold text-emerald-800 dark:text-[#9CB0A3] hover:underline"
                      >
                        Auto
                      </button>
                    )}
                    {CLOUD_SHADOW_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        aria-label={`Set cloud shadow color to ${sw.label}`}
                        onClick={() =>
                          onUpdateLook({ skyDomeEnabled: true, cloudShadowColor: sw.hex })
                        }
                        className={`w-5 h-5 rounded-md border-2 transition-transform hover:scale-110 ${
                          (look.cloudShadowColor ?? '').toLowerCase() === sw.hex.toLowerCase()
                            ? 'border-[#F3C454] scale-105'
                            : 'border-[#365B43]'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom cloud shadow color"
                      value={look.cloudShadowColor || '#7C92B0'}
                      onChange={(e) =>
                        onUpdateLook({ skyDomeEnabled: true, cloudShadowColor: e.target.value })
                      }
                      className="w-6 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-1.5 border-t border-[#365B43]/50 space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLook({
                      skyDomeEnabled: true,
                      stormClouds: !look.stormClouds,
                    })
                  }
                  className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                    look.stormClouds ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  <span>Storm Thunderheads &amp; Lightning</span>
                  <span>{look.stormClouds ? 'On' : 'Off'}</span>
                </button>
                {look.stormClouds && (
                  <SliderNumericPair
                    label="Storm Intensity"
                    value={look.stormIntensity ?? 0.75}
                    min={0.1}
                    max={1}
                    step={0.02}
                    onChange={(stormIntensity) => onUpdateLook({ stormIntensity })}
                  />
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 2: FOG & DEPTH MIST */}
      {activeTab === 'mist' && (
        <div className="space-y-2.5">
          {/* Scene Distance Fog */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Scene Distance Fog
            </div>
            <SliderNumericPair
              label="Fog Density"
              value={look.fogDensity}
              min={0}
              max={1}
              step={0.02}
              onChange={(fogDensity) => onUpdateLook({ fogDensity })}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 dark:text-[#DCE8DC]">
                Fog Color
              </span>
              <input
                type="color"
                aria-label="Scene fog color"
                value={look.fogColor || '#0A1F13'}
                onChange={(e) => onUpdateLook({ fogColor: e.target.value })}
                className="w-7 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
              />
            </div>
          </section>

          {/* Depth Mist with Foreground-to-Backdrop Separation */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Atmospheric Depth Mist
            </div>
            <button
              type="button"
              onClick={() => patchCinema({ depthMistEnabled: !cinema.depthMistEnabled })}
              className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                cinema.depthMistEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
              }`}
            >
              <span>Backdrop Depth Mist</span>
              <span>{cinema.depthMistEnabled ? 'On' : 'Off'}</span>
            </button>

            {cinema.depthMistEnabled && (
              <div className="space-y-2">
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
                <p className="text-[10px] leading-snug text-slate-600 dark:text-[#9CB0A3]">
                  Keep Near Clear Zone above your character distance so foreground faces stay sharp while the backdrop softens.
                </p>

                <div className="flex items-center justify-between gap-2 pt-0.5">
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
          </section>
        </div>
      )}

      {/* TAB 3: CAMERA-ZONE RAIN / WEATHER & SUNBEAMS */}
      {activeTab === 'weather' && (
        <div className="space-y-2.5">
          {/* Camera-Anchored Rain & Weather */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <CloudRain size={12} />
              <span>Camera-Zone Weather</span>
            </div>

            <div className="grid grid-cols-5 gap-1">
              {WEATHER_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateLook({ weatherKind: mode.id })}
                  className={`py-1.5 px-1 rounded-lg text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    weatherKind === mode.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            <p className="text-[10px] leading-snug text-slate-600 dark:text-[#9CB0A3]">
              Spawns right inside your camera&apos;s framed view so rain and particles stay dense in the shot without taxing the scene.
            </p>

            {weatherKind !== 'none' && (
              <div className="space-y-2 pt-1 border-t border-[#365B43]/50">
                <SliderNumericPair
                  label="Intensity"
                  value={look.weatherIntensity ?? 0.65}
                  min={0.05}
                  max={1}
                  step={0.05}
                  onChange={(weatherIntensity) => onUpdateLook({ weatherIntensity })}
                />
                <SliderNumericPair
                  label="Wind Strength"
                  value={look.weatherWind ?? 0.45}
                  min={0}
                  max={2}
                  step={0.05}
                  onChange={(weatherWind) => onUpdateLook({ weatherWind })}
                />
                <SliderNumericPair
                  label="Wind Direction"
                  value={look.weatherWindAngleDeg ?? 32}
                  min={0}
                  max={360}
                  step={5}
                  unit="°"
                  onChange={(weatherWindAngleDeg) => onUpdateLook({ weatherWindAngleDeg })}
                />
              </div>
            )}
          </section>

          {/* Sunbeams, God Rays & Dust Motes */}
          <section className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <Sun size={12} />
              <span>Sun Shafts &amp; Motes</span>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateLook({ godRaysEnabled: !(look.godRaysEnabled ?? false) })
                }
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  look.godRaysEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span>Screen-Space Sun Shafts</span>
                <span>{look.godRaysEnabled ? 'On' : 'Off'}</span>
              </button>
              {look.godRaysEnabled && (
                <SliderNumericPair
                  label="Shaft Intensity"
                  value={look.godRaysIntensity ?? 0.72}
                  min={0.05}
                  max={1.5}
                  step={0.05}
                  onChange={(godRaysIntensity) => onUpdateLook({ godRaysIntensity })}
                />
              )}
            </div>

            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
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
                <div className="space-y-2">
                  <SliderNumericPair
                    label="Beam Strength"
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
                        onChange={(e) => patchCinema({ volumetricBeamColor: e.target.value })}
                        className="w-6 h-6 rounded cursor-pointer border border-[#365B43] bg-transparent p-0"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
              <button
                type="button"
                onClick={() => patchCinema({ dustMotesEnabled: !cinema.dustMotesEnabled })}
                className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${
                  cinema.dustMotesEnabled ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles size={11} />
                  Sunlit Dust Motes
                </span>
                <span>{cinema.dustMotesEnabled ? 'On' : 'Off'}</span>
              </button>
              {cinema.dustMotesEnabled && (
                <SliderNumericPair
                  label="Mote Density"
                  value={cinema.dustMotesDensity}
                  min={0.1}
                  max={1.5}
                  step={0.05}
                  onChange={(dustMotesDensity) => patchCinema({ dustMotesDensity })}
                />
              )}
            </div>
          </section>
        </div>
      )}

      {onOpenCinemaRender && (
        <button
          type="button"
          onClick={onOpenCinemaRender}
          className={`w-full py-2 px-2.5 rounded-xl text-[11px] font-extrabold flex items-center justify-between ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
        >
          <span className="flex items-center gap-1.5">
            <Sliders size={12} />
            <span>Open Cinema Render &amp; Optics</span>
          </span>
          <span>→</span>
        </button>
      )}
    </div>
  );
};
