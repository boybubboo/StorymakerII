import React, { Profiler, useEffect, useRef, useState } from 'react';
import {
  Box,
  CloudSun,
  Film,
  Layers,
  Mountain,
  Paintbrush,
  PenTool,
  RefreshCw,
  Shapes,
  Sparkles,
  Sprout,
  Sun,
  Trees,
  User,
  X,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import type { StageTab } from '../../types/maker';
import { AudioStage } from '../stages/AudioStage';
import { MotionStage } from '../stages/MotionStage';
import { PublishModal } from '../stages/PublishStage';
import { StoryStage } from '../stages/StoryStage';
import { WorldStage } from '../stages/WorldStage';
import { AtmosphereDrawer } from '../world/AtmosphereDrawer';
import { CanopyEngineModal } from '../world/CanopyEngineModal';
import { CharacterMakerModal } from '../world/CharacterMakerModal';
import { ObjectMakerModal } from '../world/ObjectMakerModal';
import { PlantMakerModal } from '../world/PlantMakerModal';
import { SculptStudioModal } from '../world/SculptStudioModal';
import { TextureStudioModal } from '../world/TextureStudioModal';
import { VertexPaintModal } from '../world/VertexPaintModal';
import { AssetVaultModal } from './AssetVaultModal';
import { EntityAttributeModal } from '../logic/EntityAttributeModal';
import { ExportProjectZipModal } from './ExportProjectZipModal';
import { LoadSaveHubModal, type LoadSaveHubCategory } from './LoadSaveHubModal';
import { SaveCharacterModal } from './SaveCharacterModal';
import { IdeasModal } from './IdeasModal';
import { QuickSaveControl } from './QuickSaveControl';
import { ThemeToggle } from '../ui/MakerUI';
import { MonsterBuilderModal } from '../character/MonsterBuilderModal';
import { PostProcessingMenuModal } from '../world/PostProcessingMenuModal';
import { SavePresetsModal } from './SavePresetsModal';
import {
  detectTimeOfDayPreset,
  SkyboxLightingEditorModal,
  TimeOfDayIcon,
} from '../world/SkyboxLightingEditorModal';
import { TerrainEditorModal } from '../world/TerrainEditorModal';
import { ContextualAiModal } from '../ai/ContextualAiModal';
import {
  setContextualAiPanelOpen,
  toggleContextualAiPanel,
  useContextualAiPanelState,
  useHasEmbeddedAiPanel,
} from '../../ai/studioBridge';
import { useHintsEnabled } from '../../utils/storage/editorPrefs';
import {
  onEditorProfilerRender,
  useEditorResourceMonitor,
} from '../../utils/runtime/resourceMonitor';

import {
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

const SLIM_TAB_BASE =
  'border-2 transition-all active:translate-y-[1px] leading-none whitespace-nowrap shrink-0';

const PRIMARY_STAGE_TABS: {
  id: StageTab;
  step: number;
  title: string;
  subtitle: string;
}[] = [
  { id: 'world', step: 1, title: 'World', subtitle: 'Paint the land' },
  { id: 'character', step: 2, title: 'Character', subtitle: 'Build & sculpt' },
  { id: 'audio', step: 3, title: 'Sound', subtitle: 'SFX & music' },
];

const AUTO_SAVE_META_DEBOUNCE_MS = 2500;
const EDITOR_AUTOSAVE_META_KEY = 'maker.autosave.meta.v1';

export const EditorShell: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, currentLevel } = store;
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [createMenuPos, setCreateMenuPos] = useState<{ top: number; right: number }>({
    top: 52,
    right: 16,
  });
  const [settingsMenuPos, setSettingsMenuPos] = useState<{ top: number; right: number }>({
    top: 52,
    right: 16,
  });
  const createButtonRef = useRef<HTMLButtonElement | null>(null);
  const settingsButtonRef = useRef<HTMLButtonElement | null>(null);
  const [showingExportZip, setShowingExportZip] = useState(false);
  const [showingSaveCharacter, setShowingSaveCharacter] = useState(false);
  const [loadSaveHubCategory, setLoadSaveHubCategory] = useState<LoadSaveHubCategory | null>(null);
  const [hintsEnabled, setHintsEnabled] = useHintsEnabled();
  const aiPanelState = useContextualAiPanelState();
  const hasEmbeddedAiPanel = useHasEmbeddedAiPanel();
  const [syncSpinning, setSyncSpinning] = useState(false);
  const [syncBanner, setSyncBanner] = useState<{
    kind: 'synced' | 'world-inactive' | 'not-in-story' | 'no-project';
    message: string;
    canForceImportWorld?: boolean;
    syncedTab?: StageTab;
  } | null>(null);
  const syncBannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (syncBannerTimerRef.current !== null) {
        window.clearTimeout(syncBannerTimerRef.current);
      }
    };
  }, []);

  const triggerSyncToStory = (forceImportWorld = false) => {
    setSyncSpinning(true);
    window.setTimeout(() => setSyncSpinning(false), 550);
    const res = store.syncActivePageToStory(
      forceImportWorld ? { forceImportWorld: true } : undefined
    );
    setSyncBanner({
      kind: res.kind,
      message: res.message,
      canForceImportWorld: res.canForceImportWorld,
      syncedTab: res.syncedTab,
    });
    if (syncBannerTimerRef.current !== null) {
      window.clearTimeout(syncBannerTimerRef.current);
    }
    syncBannerTimerRef.current = window.setTimeout(
      () => {
        syncBannerTimerRef.current = null;
        setSyncBanner(null);
      },
      res.canForceImportWorld ? 6500 : 4000
    );
  };

  const computeMenuPos = (btn: HTMLButtonElement | null, menuWidth: number) => {
    if (!btn || typeof window === 'undefined') {
      return { top: 96, right: 16 };
    }
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const rawRight = Math.max(8, vw - rect.right);
    const clampedRight = Math.min(rawRight, Math.max(8, vw - menuWidth - 8));
    return {
      top: Math.round(rect.bottom + 8),
      right: Math.round(clampedRight),
    };
  };

  useEffect(() => {
    if (!createMenuOpen && !settingsMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateMenuOpen(false);
        setSettingsMenuOpen(false);
      }
    };
    const onResize = () => {
      if (createMenuOpen) setCreateMenuPos(computeMenuPos(createButtonRef.current, 272));
      if (settingsMenuOpen) setSettingsMenuPos(computeMenuPos(settingsButtonRef.current, 288));
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [createMenuOpen, settingsMenuOpen]);

  const lastMetaSigRef = useRef<string>('');
  const autoSaveTimerRef = useRef<number | null>(null);

  useEditorResourceMonitor({
    stage: store.selectedTab,
    projectId: currentProject?.id ?? null,
  });

  // Lightweight debounced session metadata marker (full project persistence runs asynchronously in useMakerStore)
  useEffect(() => {
    if (!currentProject) {
      lastMetaSigRef.current = '';
      return;
    }

    const levelId = currentLevel?.id ?? null;
    const tab = store.selectedTab;
    const projectId = currentProject.id;
    const sig = `${projectId}:${levelId ?? ''}:${tab}`;
    if (lastMetaSigRef.current === sig) return;
    lastMetaSigRef.current = sig;

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      try {
        localStorage.setItem(
          EDITOR_AUTOSAVE_META_KEY,
          JSON.stringify({
            projectId,
            levelId,
            tab,
            savedAt: new Date().toISOString(),
          })
        );
      } catch {
        // ignore localStorage quota errors
      }
    }, AUTO_SAVE_META_DEBOUNCE_MS);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [currentProject?.id, currentLevel?.id, store.selectedTab]);

  if (!currentProject) return null;

  const activeTimePreset = currentLevel ? detectTimeOfDayPreset(currentLevel) : 'noon';

  return (
    <div className="h-dvh min-h-0 flex flex-col bg-[#B7D0B2] dark:bg-[#0A160E] text-slate-900 dark:text-[#F4EFE4] overflow-hidden transition-colors">
      {/* Studio Header: Brand + Bold-Bordered Stage Tabs + Actions */}
      <Profiler id="EditorShell.Header" onRender={onEditorProfilerRender}>
        <header className="shrink-0 bg-[#AFC9AA] dark:bg-[#0A160E] border-b-2 border-[#365B43] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-3 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1.5 sm:py-1.5 flex items-center justify-between gap-1.5 sm:gap-2 z-30 overflow-hidden">
          {/* Left: Word-only MAKER Logo */}
          <div className="flex items-center gap-1.5 shrink-0 min-w-0">
            <button
              type="button"
              onClick={() => store.closeProject()}
              title="Maker — Saved Projects"
              aria-label="Maker — Saved Projects"
              className="h-7 px-2.5 rounded-lg border-2 border-[#365B43] bg-[#F1F7EF] dark:bg-[#17291E] hover:border-[#F3C454] text-slate-900 dark:text-[#F3C454] font-black text-xs tracking-widest uppercase transition-colors shrink-0"
            >
              MAKER
            </button>
          </div>

          {/* Center Scrollable Strip: Stage Tabs (STORY, World, Character, Sound) + Makers */}
          <div className="flex-1 min-w-0 flex items-center lg:justify-between gap-1.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <nav
              aria-label="Editor Stages"
              className="flex items-center justify-start lg:justify-center lg:mx-auto gap-1.5 shrink-0"
            >
              {/* Primary Animation Studio Tabs in One Row */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => store.setSelectedTab('story')}
                  title="STORY — Non-AI 3D Animation & Scene Studio"
                  className={`h-7 px-3 rounded-lg inline-flex items-center justify-center text-[11px] uppercase tracking-wider font-black ${SLIM_TAB_BASE} ${
                    store.selectedTab === 'story'
                      ? EMBOSSED_TAB_YELLOW
                      : 'bg-[#F3C454]/20 border-[#F3C454] text-[#8B5E00] dark:text-[#F3C454] hover:bg-[#F3C454]/35'
                  }`}
                >
                  STORY
                </button>
                {PRIMARY_STAGE_TABS.map((tab) => {
                  const active = store.selectedTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => store.setSelectedTab(tab.id)}
                      title={`${tab.step}. ${tab.title} — ${tab.subtitle}`}
                      className={`h-7 px-2.5 rounded-lg inline-flex items-center justify-center text-[11px] uppercase tracking-wider ${SLIM_TAB_BASE} ${
                        active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                      }`}
                    >
                      {tab.title}
                    </button>
                  );
                })}
              </div>

              {/* Create Workshop Dropdown (Makers & Tools) */}
              <button
                ref={createButtonRef}
                type="button"
                aria-expanded={createMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  const next = !createMenuOpen;
                  if (next) {
                    setCreateMenuPos(computeMenuPos(createButtonRef.current, 272));
                  }
                  setCreateMenuOpen(next);
                  setSettingsMenuOpen(false);
                }}
                title="Open Maker Studios (Buildings, Characters, Creatures, Trees, Objects)"
                className={`h-7 px-2.5 rounded-lg inline-flex items-center justify-center text-[11px] font-black uppercase tracking-wider ${SLIM_TAB_BASE} ${
                  createMenuOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
                }`}
              >
                Makers
              </button>
            </nav>

            {/* Word-Only Studio Utility Buttons */}
            <div className="flex items-center gap-1 shrink-0 pr-0.5">
              {/* Sync Active Page Edits Back to Story Mode */}
              <button
                type="button"
                onClick={() => triggerSyncToStory(false)}
                title={store.storySyncAvailability.buttonTitle}
                aria-label={store.storySyncAvailability.buttonTitle}
                className={`h-7 px-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 text-[11px] font-black uppercase tracking-wider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C454] ${SLIM_TAB_BASE} ${
                  store.storySyncAvailability.isActiveInStory
                    ? EMBOSSED_TAB_GREEN
                    : EMBOSSED_TAB_DARK
                }`}
              >
                <RefreshCw
                  size={13}
                  strokeWidth={2.5}
                  className={syncSpinning ? 'animate-spin' : ''}
                  aria-hidden="true"
                />
                <span>Sync</span>
              </button>

              <button
                type="button"
                onClick={() => toggleContextualAiPanel()}
                title="AI Helper"
                aria-label="Toggle AI Helper"
                aria-pressed={aiPanelState.isOpen}
                className={`h-7 px-2.5 rounded-lg inline-flex items-center justify-center text-[11px] uppercase tracking-wider ${SLIM_TAB_BASE} ${
                  aiPanelState.isOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                AI
              </button>

              <div
                className={`inline-flex items-center h-7 rounded-lg overflow-hidden shrink-0 ${SLIM_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
              >
                <button
                  type="button"
                  disabled={!store.canUndo}
                  onClick={() => store.undo()}
                  title={store.canUndo ? `Undo ${store.undoLabel}` : 'Undo'}
                  className="h-full px-2 text-[11px] font-extrabold uppercase tracking-wide disabled:opacity-35 text-slate-700 dark:text-[#E5E0D3] hover:bg-white dark:hover:bg-[#23352B] transition-colors"
                >
                  Undo
                </button>
                <span aria-hidden="true" className="w-px h-4 bg-[#365B43]" />
                <button
                  type="button"
                  disabled={!store.canRedo}
                  onClick={() => store.redo()}
                  title="Redo"
                  className="h-full px-2 text-[11px] font-extrabold uppercase tracking-wide disabled:opacity-35 text-slate-700 dark:text-[#E5E0D3] hover:bg-white dark:hover:bg-[#23352B] transition-colors"
                >
                  Redo
                </button>
              </div>

              <button
                ref={settingsButtonRef}
                type="button"
                onClick={() => {
                  const next = !settingsMenuOpen;
                  if (next) {
                    setSettingsMenuPos(computeMenuPos(settingsButtonRef.current, 288));
                  }
                  setSettingsMenuOpen(next);
                  setCreateMenuOpen(false);
                }}
                aria-expanded={settingsMenuOpen}
                aria-haspopup="menu"
                title="Studio Settings, Theme, Hints & Project Tools"
                className={`h-7 px-2.5 rounded-lg inline-flex items-center justify-center text-[11px] uppercase tracking-wider ${SLIM_TAB_BASE} ${
                  settingsMenuOpen ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                }`}
              >
                Settings
              </button>

              <QuickSaveControl store={store} />

              <button
                type="button"
                onClick={() => {
                  const defaultCat: LoadSaveHubCategory =
                    store.selectedTab === 'story'
                      ? 'animation'
                      : store.selectedTab === 'world'
                      ? 'world'
                      : store.selectedTab === 'character'
                      ? 'character'
                      : 'project';
                  setLoadSaveHubCategory(defaultCat);
                  setSettingsMenuOpen(false);
                  setCreateMenuOpen(false);
                }}
                title="Load or Save Characters, World Builds, Animations, Projects & 3D Props"
                className={`h-7 px-2.5 rounded-lg inline-flex items-center justify-center text-[11px] uppercase tracking-wider ${SLIM_TAB_BASE} ${
                  loadSaveHubCategory ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                }`}
              >
                Load / Save
              </button>
            </div>
          </div>
        </header>
      </Profiler>

      {/* Non-Blocking Story Sync Status Banner */}
      {syncBanner && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-12 left-1/2 -translate-x-1/2 z-[70] max-w-[min(92vw,34rem)] flex items-center gap-2.5 px-3.5 py-2 rounded-xl border-2 border-[#365B43] bg-[#FAF7EF] dark:bg-[#15251B] text-slate-900 dark:text-[#F4EFE4] shadow-[0_6px_0_rgba(10,20,14,0.35)] text-xs font-bold"
        >
          <RefreshCw
            size={14}
            strokeWidth={2.5}
            className={
              syncBanner.kind === 'synced'
                ? 'shrink-0 text-[#20B46A]'
                : 'shrink-0 text-[#D97706] dark:text-[#F3C454]'
            }
            aria-hidden="true"
          />
          <span className="leading-snug">{syncBanner.message}</span>
          {syncBanner.canForceImportWorld && (
            <button
              type="button"
              onClick={() => triggerSyncToStory(true)}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-[#2BB673] hover:bg-[#249E62] text-white font-black text-[11px] uppercase tracking-wide whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C454]"
            >
              Import to Story
            </button>
          )}
          {syncBanner.kind === 'synced' && store.selectedTab !== 'story' && (
            <button
              type="button"
              onClick={() => {
                setSyncBanner(null);
                store.setSelectedTab('story');
              }}
              className="shrink-0 px-2.5 py-1 rounded-lg bg-[#F3C454] hover:bg-[#E7B53E] text-[#171C18] font-black text-[11px] uppercase tracking-wide whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#365B43]"
            >
              Go to Story
            </button>
          )}
          <button
            type="button"
            onClick={() => setSyncBanner(null)}
            aria-label="Dismiss sync notification"
            className="shrink-0 p-1 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#AFC3B4] dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C454]"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Fixed Header Dropdown Menus (rendered outside overflow-x-auto header so they never clip) */}
      {createMenuOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setCreateMenuOpen(false)}
          />
          <div
            role="menu"
            aria-label="Create Maker Studios"
            style={{ top: createMenuPos.top, right: createMenuPos.right }}
            className="fixed z-50 w-72 max-h-[calc(100dvh-100px)] overflow-y-auto maker-scroll rounded-2xl bg-[#FAF7EF] dark:bg-[#15251B] shadow-[0_8px_0_rgba(10,20,14,0.45)] border-[3px] border-[#365B43] py-2"
          >
            <div className="px-3.5 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Maker Studios
            </div>
            {[
              {
                label: 'Object Maker',
                desc: 'Sculpt props & mechanisms',
                Icon: Shapes,
                color: '#F3C454',
                action: () => store.openObjectMaker(),
              },
              {
                label: 'Plant Maker',
                desc: 'Leaves, fans & flowers',
                Icon: Sprout,
                color: '#2BB673',
                action: () => store.openPlantMaker(),
              },
              {
                label: 'Character Maker',
                desc: 'Clay rig, morphs & voices',
                Icon: User,
                color: '#F3C454',
                action: () => {
                  store.closeCharacterMaker();
                  store.setSelectedTab('character');
                },
              },
              {
                label: 'Sculpt Studio',
                desc: 'Non-destructive sculpt & detail bakes',
                Icon: PenTool,
                color: '#38BDF8',
                action: () => store.openSculptStudio(),
              },
              {
                label: 'Creature Maker',
                desc: 'Animals, beasts & abilities',
                Icon: Sparkles,
                color: '#F59E0B',
                action: () => store.openMonsterMaker(),
              },
              {
                label: 'Tree Maker',
                desc: 'Canopy trunks & branches',
                Icon: Trees,
                color: '#2BB673',
                action: () => store.openTreeMaker(),
              },
              {
                label: 'Building Maker Kit',
                desc: 'Modular walls, roofs & doors',
                Icon: Box,
                color: '#F59E0B',
                action: () => {
                  const targetLvlId = currentLevel?.id ?? store.selectedLevelID ?? 'level';
                  store.setSelectedTab('world');
                  if (store.worldEditorScope === 'worldMap') {
                    store.enterWorldEditorScope(targetLvlId);
                  }
                  store.setWorldViewMode('3d');
                  store.setActiveWorldDomain('buildings');
                  store.setWorldTool('add');
                },
              },
            ].map((item) => {
              const Icon = item.Icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    store.setShowingFxLibrary(false);
                    store.setShowingAtmosphereDrawer(false);
                    store.setShowingPostFx(false);
                    store.setShowingSkybox(false);
                    store.setShowingTextureStudio(false);
                    store.setShowingTerrainEditor(false);
                    store.setVertexPaintTarget(null);
                    store.setShowingIdeas(false);
                    store.setShowingAssetVault(false);
                    store.setShowingPresets(false);
                    store.setShowingPublish(false);
                    store.setAttributeModifierTarget(null);
                    store.setTreeMakerOpen(false);
                    store.setObjectMakerOpen(false);
                    store.setPlantMakerOpen(false);
                    store.setCharacterMakerOpen(false);
                    store.setMonsterMakerOpen(false);
                    store.setSculptStudioOpen(false);
                    item.action();
                  }}
                  className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] transition-colors"
                >
                  <span
                    className="w-8 h-8 rounded-xl border-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#0F1C14] flex items-center justify-center shrink-0"
                    style={{ color: item.color }}
                  >
                    <Icon size={14} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold leading-tight">{item.label}</div>
                    <div className="text-[11px] text-slate-600 dark:text-[#AFC3B4]">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}

            <div className="my-1.5 border-t-2 border-[#365B43]" />
            <div className="px-3.5 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Sky, Surfaces &amp; Effects
            </div>
            {[
              {
                label: 'FX Library (Bottom Dock)',
                desc: 'Campfires, waterfalls & magic emitters',
                Icon: Sparkles,
                color: '#F59E0B',
                action: () => {
                  const targetLvlId = currentLevel?.id ?? store.selectedLevelID ?? 'level';
                  store.setSelectedTab('world');
                  if (store.worldEditorScope === 'worldMap') {
                    store.enterWorldEditorScope(targetLvlId);
                  }
                  store.setWorldViewMode('3d');
                  store.setActiveWorldDomain('particleFx');
                  store.setShowingFxLibrary(true);
                },
              },
              {
                label: 'Post FX & Lighting',
                desc: 'Bloom glow, vignette & tone mapping',
                Icon: Film,
                color: '#EC4899',
                action: () => store.setShowingPostFx(true),
              },
              {
                label: 'Atmosphere & Sky',
                desc: 'Sun, moon, fog, clouds & storm',
                Icon: CloudSun,
                color: '#38BDF8',
                action: () => {
                  store.setSelectedTab('world');
                  store.setShowingAtmosphereDrawer(true);
                },
              },
              {
                label: 'Skybox & Lighting',
                desc: 'Sky dome panorama & environment',
                Icon: Sun,
                color: '#0EA5E9',
                action: () => store.setShowingSkybox(true),
              },
              {
                label: 'Texture Maker',
                desc: 'Procedural noise & tileable surfaces',
                Icon: Layers,
                color: '#F3C454',
                action: () => store.setShowingTextureStudio(true),
              },
              {
                label: 'Vertex Paint',
                desc: 'Hand-paint moss & foliage tint',
                Icon: Paintbrush,
                color: '#F3C454',
                action: () =>
                  store.setVertexPaintTarget(store.selectedEntityID ?? 'forestTree'),
              },
              {
                label: 'Terrain Heightmap',
                desc: 'Sculpt elevation, peaks & grottos',
                Icon: Mountain,
                color: '#2BB673',
                action: () => store.setShowingTerrainEditor(true),
              },
            ].map((item) => {
              const Icon = item.Icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    store.setShowingFxLibrary(false);
                    store.setShowingAtmosphereDrawer(false);
                    store.setShowingPostFx(false);
                    store.setShowingSkybox(false);
                    store.setShowingTextureStudio(false);
                    store.setShowingTerrainEditor(false);
                    store.setVertexPaintTarget(null);
                    store.setShowingIdeas(false);
                    store.setShowingAssetVault(false);
                    store.setShowingPresets(false);
                    store.setShowingPublish(false);
                    store.setAttributeModifierTarget(null);
                    store.setTreeMakerOpen(false);
                    store.setObjectMakerOpen(false);
                    store.setPlantMakerOpen(false);
                    store.setCharacterMakerOpen(false);
                    store.setMonsterMakerOpen(false);
                    store.setSculptStudioOpen(false);
                    item.action();
                  }}
                  className="w-full px-3.5 py-1.5 flex items-center gap-2.5 text-left text-xs font-bold hover:bg-[#E4EFE2] dark:hover:bg-[#243C2E] transition-colors"
                >
                  <Icon size={14} style={{ color: item.color }} className="shrink-0" />
                  <div className="min-w-0">
                    <div className="leading-tight">{item.label}</div>
                    <div className="text-[10px] text-slate-500 dark:text-[#9CB0A3] font-medium leading-none">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {settingsMenuOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setSettingsMenuOpen(false)}
          />
          <div
            role="menu"
            aria-label="Studio Settings"
            style={{ top: settingsMenuPos.top, right: settingsMenuPos.right }}
            className="fixed z-50 w-72 max-h-[calc(100dvh-100px)] overflow-y-auto maker-scroll rounded-2xl bg-[#E6F0E4] dark:bg-[#15251B] shadow-[0_8px_0_rgba(10,20,14,0.45)] border-[3px] border-[#365B43] p-2.5 space-y-2"
          >
            <div className="px-1.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Preferences
            </div>

            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]">
              <span className="text-xs font-bold">Appearance</span>
              <ThemeToggle theme={store.theme} onChange={store.setTheme} compact />
            </div>

            <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] cursor-pointer">
              <span className="text-xs font-bold">Guided Workflow Hints</span>
              <input
                type="checkbox"
                checked={hintsEnabled}
                onChange={(e) => setHintsEnabled(e.target.checked)}
                className="accent-[#F3C454] w-4 h-4"
              />
            </label>

            <div className="border-t-2 border-[#365B43] pt-1.5">
              <div className="px-1.5 pb-1 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                World &amp; Project Tools
              </div>
              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    store.setShowingAtmosphereDrawer(!store.showingAtmosphereDrawer);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <span className="flex items-center gap-2.5">
                    <TimeOfDayIcon
                      preset={activeTimePreset}
                      size={14}
                      className="text-[#38BDF8]"
                    />
                    <span>Atmosphere &amp; Sky</span>
                  </span>
                  <CloudSun size={13} className="text-slate-500 dark:text-[#AFC3B4]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSettingsMenuOpen(false);
                    store.setShowingAssetVault(true);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-bold hover:bg-[#D1E2CE] dark:hover:bg-[#243C2E]"
                >
                  <span className="flex items-center gap-2.5">
                    <Box size={14} className="text-[#F3C454]" />
                    <span>3D Asset Vault</span>
                  </span>
                  <span className="text-[11px] font-bold tabular-nums text-slate-500 dark:text-[#AFC3B4]">
                    {store.customAssets.length}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Main Stage */}
      <Profiler id={`EditorShell.Stage.${store.selectedTab}`} onRender={onEditorProfilerRender}>
        <div className="flex-1 min-h-0 overflow-hidden">
          {store.selectedTab === 'story' && <StoryStage store={store} />}
          {store.selectedTab === 'world' && <WorldStage store={store} />}
          {store.selectedTab === 'character' && (
            <CharacterMakerModal
              store={store}
              embedded
              initialAssetId={store.characterMakerTargetAssetId}
              storyContext={store.characterMakerStoryContext}
              onClose={() => store.setSelectedTab('story')}
            />
          )}
          {store.selectedTab === 'audio' && <AudioStage store={store} />}
        </div>
      </Profiler>

      {/* Global Overlays, Drawers & Maker Studios */}
      <Profiler id="EditorShell.Overlays" onRender={onEditorProfilerRender}>
        {store.showingAtmosphereDrawer && <AtmosphereDrawer store={store} />}
        {store.attributeModifierTarget !== null && <EntityAttributeModal store={store} />}

        {store.showingIdeas && (
          <IdeasModal store={store} onClose={() => store.setShowingIdeas(false)} />
        )}

        {store.showingAssetVault && (
          <AssetVaultModal store={store} onClose={() => store.setShowingAssetVault(false)} />
        )}

        {store.showingPresets && (
          <SavePresetsModal store={store} onClose={() => store.setShowingPresets(false)} />
        )}

        {store.showingPublish && (
          <PublishModal store={store} onClose={() => store.setShowingPublish(false)} />
        )}

        {store.showingSkybox && (
          <SkyboxLightingEditorModal
            store={store}
            onClose={() => store.setShowingSkybox(false)}
          />
        )}

        {store.showingTerrainEditor && (
          <TerrainEditorModal
            store={store}
            onClose={() => store.setShowingTerrainEditor(false)}
          />
        )}

        {store.showingPostFx && (
          <PostProcessingMenuModal
            store={store}
            onClose={() => store.setShowingPostFx(false)}
          />
        )}

        {store.showingTextureStudio && (
          <TextureStudioModal
            store={store}
            onClose={() => store.setShowingTextureStudio(false)}
          />
        )}

        {store.vertexPaintTarget !== null && (
          <VertexPaintModal
            store={store}
            initialEntityId={
              store.vertexPaintTarget === 'forestTree' ? null : store.vertexPaintTarget
            }
            onClose={() => store.setVertexPaintTarget(null)}
          />
        )}

        {store.treeMakerOpen && (
          <CanopyEngineModal
            store={store}
            initialAssetId={store.treeMakerTargetAssetId}
            initialSpecies={store.treeMakerInitialSpecies}
            onClose={() => {
              store.setTreeMakerInitialSpecies(null);
              store.setTreeMakerOpen(false);
            }}
            onOpenVertexPainter={() => {
              store.setTreeMakerOpen(false);
              store.setVertexPaintTarget('forestTree');
            }}
          />
        )}

        {store.objectMakerOpen && (
          <ObjectMakerModal
            store={store}
            initialAssetId={store.objectMakerTargetAssetId}
            initialInventoryItemId={store.objectMakerInventoryItemId}
            onClose={() => store.setObjectMakerOpen(false)}
          />
        )}

        {store.plantMakerOpen && (
          <PlantMakerModal
            store={store}
            initialAssetId={store.plantMakerTargetAssetId}
            initialSection={store.plantMakerInitialSection}
            onClose={() => store.setPlantMakerOpen(false)}
          />
        )}

        {store.characterMakerOpen && store.selectedTab !== 'character' && (
          <CharacterMakerModal
            store={store}
            initialAssetId={store.characterMakerTargetAssetId}
            storyContext={store.characterMakerStoryContext}
            onClose={() => store.closeCharacterMaker()}
          />
        )}

        {store.monsterMakerOpen && (
          <MonsterBuilderModal
            store={store}
            initialBlueprint={store.monsterMakerInitialBlueprint}
            editingEntityId={store.monsterMakerTargetEntityId}
            onClose={() => store.setMonsterMakerOpen(false)}
          />
        )}

        {store.sculptStudioOpen && (
          <SculptStudioModal
            store={store}
            initialAssetId={store.sculptStudioTargetAssetId}
            onClose={() => store.setSculptStudioOpen(false)}
          />
        )}

        {loadSaveHubCategory && (
          <LoadSaveHubModal
            store={store}
            initialCategory={loadSaveHubCategory}
            onClose={() => setLoadSaveHubCategory(null)}
          />
        )}

        {showingExportZip && (
          <ExportProjectZipModal store={store} onClose={() => setShowingExportZip(false)} />
        )}

        {showingSaveCharacter && (
          <SaveCharacterModal store={store} onClose={() => setShowingSaveCharacter(false)} />
        )}

        {aiPanelState.isOpen &&
          (!hasEmbeddedAiPanel ||
            store.treeMakerOpen ||
            store.objectMakerOpen ||
            store.plantMakerOpen ||
            store.characterMakerOpen ||
            store.monsterMakerOpen ||
            store.sculptStudioOpen ||
            store.showingTextureStudio ||
            store.vertexPaintTarget !== null ||
            store.showingSkybox ||
            store.showingTerrainEditor ||
            store.showingPostFx) && (
            <ContextualAiModal
              store={store}
              initialContext={aiPanelState.preferredContext}
              onClose={() => setContextualAiPanelOpen(false)}
            />
          )}

        {store.rigFaceStudioOpen && (
          <div className="fixed inset-0 z-[55] w-screen h-[100dvh] flex flex-col bg-[#B7D0B2] dark:bg-[#0A160E] overflow-hidden">
            <MotionStage
              store={store}
              onClose={() => store.setRigFaceStudioOpen(false)}
            />
          </div>
        )}
      </Profiler>
    </div>
  );
};
