import React, { useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronDown,
  Clapperboard,
  EyeOff,
  Globe,
  Grid3X3,
  Hand,
  Lightbulb,
  LightbulbOff,
  Lock,
  Maximize2,
  MousePointer2,
  Move,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Search,
  Sparkles,
  Undo2,
  Unlock,
  UserPen,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  StoryCameraItem,
  StoryTransformTool,
  StoryViewAngle,
} from '../../types/story';
import { ShowTipsToggleButton } from '../ui/ToolHoverHelpCard';
import { useStoryToolHelp } from './StoryToolHelpContext';
import type { StoryHelpId } from './storyToolHelp';

interface StoryToolbarProps {
  transformTool: StoryTransformTool;
  onSelectTransformTool: (tool: StoryTransformTool) => void;
  activeViewAngle?: StoryViewAngle | null;
  onSnapViewAngle: (angle: StoryViewAngle) => void;
  viewLocked: boolean;
  onToggleViewLocked: () => void;
  onFocusSelected: () => void;
  hasSelection: boolean;
  onAddCamera: () => void;
  cameras: StoryCameraItem[];
  activeCameraId: string;
  onSelectCamera: (id: string) => void;
  worldImported: boolean;
  onToggleWorldImport: () => void;
  onEditWorldFromStory?: () => void;
  onEditCharacterFromStory?: () => void;
  selectedCharacterLabel?: string | null;
  canEditSelectedCharacter?: boolean;
  showGrid: boolean;
  onToggleGrid: () => void;
  showCameraIcons?: boolean;
  onToggleCameraIcons?: () => void;
  showLightIcons?: boolean;
  onToggleLightIcons?: () => void;
  panMode: boolean;
  onTogglePanMode: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onOpenAiDirector?: () => void;
  isRenderPanelOpen?: boolean;
  cinemaActive?: boolean;
  onToggleRenderPanel?: () => void;
  isPreviewMode: boolean;
  onTogglePreviewMode: () => void;
}

const SymbolButton: React.FC<{
  label: string;
  helpId?: StoryHelpId;
  active?: boolean;
  disabled?: boolean;
  accent?: 'yellow' | 'green';
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, helpId, active = false, disabled = false, accent = 'yellow', onClick, children }) => {
  const { showTips, hoverBind } = useStoryToolHelp();
  const activeStyle =
    accent === 'green'
      ? 'bg-[#22C55E] text-[#052010] border-[#86EFAC] shadow-[0_0_10px_rgba(34,197,94,0.45),inset_0_1px_0_rgba(255,255,255,0.4)]'
      : 'bg-[#F3C454] text-[#171C18] border-[#2F503B] shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]';

  return (
    <div
      className="relative group shrink-0"
      {...(helpId ? hoverBind(helpId) : {})}
    >
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={showTips && helpId ? undefined : label}
        aria-label={label}
        aria-pressed={active}
        className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
          active
            ? activeStyle
            : 'bg-[#122218] border-[#2E503B] text-[#DCE8DC] hover:bg-[#1E3628] hover:border-[#F3C454]/70 hover:text-[#F3C454]'
        }`}
      >
        {children}
      </button>
      {!(showTips && helpId) && (
        <span
          role="tooltip"
          className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 px-2 py-0.5 rounded-md bg-[#0B1710] border border-[#F3C454]/70 text-[#F4EFE4] text-[10px] font-extrabold whitespace-nowrap shadow-lg"
        >
          {label}
        </span>
      )}
    </div>
  );
};

const ThickDivider: React.FC = () => (
  <div aria-hidden="true" className="w-[3px] h-5 rounded-full bg-[#365B43] mx-1 shrink-0" />
);

const ViewLetterGlyph: React.FC<{ letter: StoryViewAngle }> = ({ letter }) => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect
      x="1.5"
      y="1.5"
      width="13"
      height="13"
      rx="3"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeOpacity="0.55"
    />
    <text
      x="8"
      y="11.2"
      textAnchor="middle"
      fill="currentColor"
      fontSize="9.2"
      fontWeight="900"
      fontFamily="ui-sans-serif, system-ui, sans-serif"
    >
      {letter}
    </text>
  </svg>
);

export const StoryToolbar: React.FC<StoryToolbarProps> = ({
  transformTool,
  onSelectTransformTool,
  activeViewAngle = null,
  onSnapViewAngle,
  viewLocked,
  onToggleViewLocked,
  onFocusSelected,
  hasSelection,
  onAddCamera,
  cameras,
  activeCameraId,
  onSelectCamera,
  worldImported,
  onToggleWorldImport,
  onEditWorldFromStory,
  onEditCharacterFromStory,
  selectedCharacterLabel,
  canEditSelectedCharacter = false,
  showGrid,
  onToggleGrid,
  showCameraIcons = false,
  onToggleCameraIcons,
  showLightIcons = true,
  onToggleLightIcons,
  panMode,
  onTogglePanMode,
  onZoomIn,
  onZoomOut,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onOpenAiDirector,
  isRenderPanelOpen = false,
  cinemaActive = false,
  onToggleRenderPanel,
  isPreviewMode,
  onTogglePreviewMode,
}) => {
  const { showTips, toggleShowTips, hoverBind } = useStoryToolHelp();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherBtnRef = useRef<HTMLButtonElement | null>(null);
  const [switcherPos, setSwitcherPos] = useState<{ top: number; left: number }>({
    top: 120,
    left: 240,
  });

  const activeCameraLabel =
    activeCameraId === 'studio'
      ? 'Studio Orbit'
      : cameras.find((c) => c.id === activeCameraId)?.name ?? 'Camera';

  return (
    <div
      role="toolbar"
      aria-label="Story Studio Tools"
      className="shrink-0 h-9 px-3 bg-[#9AB695] dark:bg-[#0D1A12] border-b-[3px] border-[#365B43] flex items-center justify-between gap-2 select-none z-20"
    >
      <div className="min-w-0 flex-1 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
        {/* Global Story Undo / Redo */}
        <SymbolButton
          helpId="undo"
          label={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          helpId="redo"
          label={redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2 size={14} strokeWidth={2.4} />
        </SymbolButton>

        <ThickDivider />

        {/* Transform Tools */}
        <SymbolButton
          helpId="selectTool"
          label="Select (Pointer)"
          active={transformTool === 'select'}
          onClick={() => onSelectTransformTool('select')}
        >
          <MousePointer2 size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          helpId="moveTool"
          label="Move"
          active={transformTool === 'move'}
          onClick={() => onSelectTransformTool('move')}
        >
          <Move size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          helpId="rotateTool"
          label="Rotate"
          active={transformTool === 'rotate'}
          onClick={() => onSelectTransformTool('rotate')}
        >
          <RotateCw size={14} strokeWidth={2.4} />
        </SymbolButton>
        <SymbolButton
          helpId="scaleTool"
          label="Scale"
          active={transformTool === 'scale'}
          onClick={() => onSelectTransformTool('scale')}
        >
          <Maximize2 size={13} strokeWidth={2.4} />
        </SymbolButton>

        <ThickDivider />

        {/* Orthogonal View Angles: F, B, T, L, R, H (Head Close-Up) + View Lock */}
        {(
          [
            { key: 'F', helpId: 'viewFront', label: 'Front View (F)' },
            { key: 'B', helpId: 'viewBack', label: 'Back View (B)' },
            { key: 'T', helpId: 'viewTop', label: 'Top View (T)' },
            { key: 'L', helpId: 'viewLeft', label: 'Left Side View (L)' },
            { key: 'R', helpId: 'viewRight', label: 'Right Side View (R)' },
            { key: 'H', helpId: 'viewHead', label: 'Head Close-Up View (H)' },
          ] as const
        ).map((v) => (
          <SymbolButton
            key={v.key}
            helpId={v.helpId}
            label={v.label}
            active={activeViewAngle === v.key}
            onClick={() => onSnapViewAngle(v.key)}
          >
            <ViewLetterGlyph letter={v.key} />
          </SymbolButton>
        ))}

        <SymbolButton
          helpId="viewLock"
          label={
            viewLocked
              ? 'View Locked (Click to Unlock Orbit, Zoom & Pan)'
              : 'Lock View (Prevent Accidental Camera Movement While Posing)'
          }
          active={viewLocked}
          accent="yellow"
          onClick={onToggleViewLocked}
        >
          {viewLocked ? <Lock size={13} strokeWidth={2.5} /> : <Unlock size={13} strokeWidth={2.4} />}
        </SymbolButton>

        <ThickDivider />

        {/* Focus Selected + Add Camera + Camera Switcher */}
        <SymbolButton
          helpId="focusSelected"
          label={hasSelection ? 'Focus Selected' : 'Focus Center (0,0,0)'}
          disabled={viewLocked}
          onClick={onFocusSelected}
        >
          <Search size={14} strokeWidth={2.4} />
        </SymbolButton>

        <SymbolButton helpId="addCamera" label="Add Camera to Scene" onClick={onAddCamera}>
          <span className="relative inline-flex items-center justify-center">
            <Camera size={14} strokeWidth={2.3} />
            <Plus
              size={8}
              strokeWidth={3.2}
              className="absolute -top-1 -right-1.5 text-[#F3C454]"
            />
          </span>
        </SymbolButton>

        <div className="relative group shrink-0" {...hoverBind('cameraSwitcher')}>
          <button
            ref={switcherBtnRef}
            type="button"
            onClick={() => {
              const next = !switcherOpen;
              if (next && switcherBtnRef.current) {
                const r = switcherBtnRef.current.getBoundingClientRect();
                setSwitcherPos({
                  top: Math.round(r.bottom + 6),
                  left: Math.min(Math.round(r.left), Math.max(8, window.innerWidth - 220)),
                });
              }
              setSwitcherOpen(next);
            }}
            title={showTips ? undefined : `Camera Switcher (${activeCameraLabel})`}
            aria-label={`Camera Switcher (${activeCameraLabel})`}
            aria-expanded={switcherOpen}
            className={`h-7 px-1.5 rounded-lg border-2 flex items-center gap-0.5 transition-colors ${
              activeCameraId !== 'studio' || switcherOpen
                ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                : 'bg-[#122218] border-[#2E503B] text-[#DCE8DC] hover:bg-[#1E3628] hover:border-[#F3C454]/70 hover:text-[#F3C454]'
            }`}
          >
            <Video size={14} strokeWidth={2.3} />
            <ChevronDown size={11} strokeWidth={2.6} />
          </button>
          {!showTips && (
            <span
              role="tooltip"
              className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-100 absolute left-1/2 -translate-x-1/2 top-full mt-1.5 z-50 px-2 py-0.5 rounded-md bg-[#0B1710] border border-[#F3C454]/70 text-[#F4EFE4] text-[10px] font-extrabold whitespace-nowrap shadow-lg"
            >
              Camera Switcher: {activeCameraLabel}
            </span>
          )}
        </div>

        <ThickDivider />

        {/* World Globe -> Open Movie Set (Shape Your Land) with Cast & Exact Camera + Hide World toggle */}
        <SymbolButton
          helpId="worldBridge"
          label={
            worldImported
              ? 'Open Movie Set in Shape Your Land (Story Cast & Camera)'
              : 'Take Cast to Movie Set (Shape Your Land) with Current Framing'
          }
          active={worldImported}
          accent="green"
          onClick={onEditWorldFromStory ?? onToggleWorldImport}
        >
          <Globe size={14} strokeWidth={2.3} />
        </SymbolButton>

        {worldImported && (
          <SymbolButton
            helpId="hideWorld"
            label="Hide World Stage in Story"
            active={false}
            onClick={onToggleWorldImport}
          >
            <EyeOff size={13} strokeWidth={2.3} />
          </SymbolButton>
        )}

        {onEditCharacterFromStory && (
          <SymbolButton
            helpId="characterBridge"
            label={
              canEditSelectedCharacter && selectedCharacterLabel
                ? `Send "${selectedCharacterLabel}" to Character Maker`
                : 'Select or add a character to edit in Character Maker'
            }
            disabled={!canEditSelectedCharacter}
            onClick={onEditCharacterFromStory}
          >
            <UserPen size={14} strokeWidth={2.3} />
          </SymbolButton>
        )}

        <SymbolButton
          helpId="toggleGrid"
          label={showGrid ? 'Hide Yellow Grid' : 'Show Yellow Grid'}
          active={showGrid}
          onClick={onToggleGrid}
        >
          <Grid3X3 size={14} strokeWidth={2.3} />
        </SymbolButton>

        {onToggleCameraIcons && (
          <SymbolButton
            helpId="toggleCameraIcons"
            label={
              !showCameraIcons
                ? 'Show Selected Camera Icon in Viewport'
                : 'Hide Camera Icons in Viewport'
            }
            active={showCameraIcons === true}
            onClick={onToggleCameraIcons}
          >
            {!showCameraIcons ? (
              <CameraOff size={14} strokeWidth={2.3} className="opacity-70" />
            ) : (
              <Camera size={14} strokeWidth={2.3} />
            )}
          </SymbolButton>
        )}

        {onToggleLightIcons && (
          <SymbolButton
            helpId="toggleLightIcons"
            label={
              showLightIcons === false
                ? 'Show Light Source Icons (Selected Only)'
                : 'Hide All Light Source Icons (Keeps Lights On)'
            }
            active={showLightIcons !== false}
            onClick={onToggleLightIcons}
          >
            {showLightIcons === false ? (
              <LightbulbOff size={14} strokeWidth={2.3} className="text-[#F3C454]" />
            ) : (
              <Lightbulb size={14} strokeWidth={2.3} />
            )}
          </SymbolButton>
        )}

        <ThickDivider />

        <SymbolButton helpId="zoomIn" label="Zoom In" disabled={viewLocked} onClick={onZoomIn}>
          <ZoomIn size={14} strokeWidth={2.3} />
        </SymbolButton>
        <SymbolButton helpId="zoomOut" label="Zoom Out" disabled={viewLocked} onClick={onZoomOut}>
          <ZoomOut size={14} strokeWidth={2.3} />
        </SymbolButton>
        <SymbolButton
          helpId="panMode"
          label={viewLocked ? 'View Locked (Pan Disabled)' : 'Pan View (or hold Ctrl + drag)'}
          active={panMode && !viewLocked}
          disabled={viewLocked}
          onClick={onTogglePanMode}
        >
          <Hand size={14} strokeWidth={2.3} />
        </SymbolButton>

        {onOpenAiDirector && (
          <>
            <ThickDivider />
            <button
              type="button"
              onClick={onOpenAiDirector}
              {...hoverBind('aiDirector')}
              title={
                showTips
                  ? undefined
                  : 'Open Story Director AI — Direct characters, dialogue, layered clips & cameras from a script'
              }
              className="shrink-0 h-7 px-2 rounded-lg border-2 border-[#2E503B] bg-[#122218] hover:bg-[#1E3628] hover:border-[#F3C454] text-[#F3C454] flex items-center gap-1 text-[11px] font-black transition-colors"
            >
              <Sparkles size={13} strokeWidth={2.4} />
              <span className="hidden xl:inline">AI Direct</span>
            </button>
          </>
        )}
      </div>

      {/* Right-aligned Tips Toggle, Render Settings & Play Show Preview Buttons */}
      <div className="shrink-0 flex items-center gap-1.5">
        <ShowTipsToggleButton
          active={showTips}
          onToggle={toggleShowTips}
          variant="story"
          {...hoverBind('showTips')}
        />
        {onToggleRenderPanel && (
          <button
            type="button"
            onClick={onToggleRenderPanel}
            {...hoverBind('renderPanel')}
            aria-pressed={isRenderPanelOpen}
            title={
              showTips
                ? undefined
                : 'Cinema Render Settings — GI, Ambient Occlusion, Contact Shadows, LUT & Color Grade'
            }
            className={`shrink-0 h-7 px-2.5 rounded-lg border-2 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide transition-colors ${
              isRenderPanelOpen
                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                : cinemaActive
                ? 'bg-[#1A3323] text-[#F3C454] border-[#F3C454]/80 hover:bg-[#234430]'
                : 'bg-[#122218] text-[#DCE8DC] border-[#2E503B] hover:bg-[#1E3628] hover:border-[#F3C454]/70 hover:text-[#F3C454]'
            }`}
          >
            <Clapperboard size={12} strokeWidth={2.4} />
            <span>Render</span>
          </button>
        )}
        <button
          type="button"
          onClick={onTogglePreviewMode}
          {...hoverBind('playShow')}
          title={showTips ? undefined : 'Play Show — Fullscreen stage playback (Esc to return)'}
          className={`shrink-0 h-7 px-3 rounded-lg border-2 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wide transition-colors ${
            isPreviewMode
              ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
              : 'bg-[#2BB673] text-[#09150E] border-[#171C18] hover:bg-[#34D085]'
          }`}
        >
          <Play size={12} fill="currentColor" />
          <span>Play Show</span>
        </button>
      </div>

      {/* Fixed Camera Switcher Menu */}
      {switcherOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setSwitcherOpen(false)} />
          <div
            role="menu"
            aria-label="Camera Switcher"
            style={{ top: switcherPos.top, left: switcherPos.left }}
            className="fixed z-50 w-52 rounded-xl bg-[#15251B] border-2 border-[#365B43] shadow-xl py-1.5"
          >
            <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[#F3C454]">
              Active Camera View
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectCamera('studio');
                setSwitcherOpen(false);
              }}
              className={`w-full px-3 py-1.5 flex items-center justify-between text-xs font-bold text-left ${
                activeCameraId === 'studio'
                  ? 'bg-[#F3C454]/20 text-[#F3C454]'
                  : 'text-[#DCE8DC] hover:bg-[#1E3628]'
              }`}
            >
              <span>Studio Orbit (Free)</span>
              {activeCameraId === 'studio' && <span className="w-2 h-2 rounded-full bg-[#F3C454]" />}
            </button>
            {cameras.map((cam) => {
              const active = activeCameraId === cam.id;
              return (
                <button
                  key={cam.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelectCamera(cam.id);
                    setSwitcherOpen(false);
                  }}
                  className={`w-full px-3 py-1.5 flex items-center justify-between text-xs font-bold text-left ${
                    active
                      ? 'bg-[#F3C454]/20 text-[#F3C454]'
                      : 'text-[#DCE8DC] hover:bg-[#1E3628]'
                  }`}
                >
                  <span className="truncate">{cam.name}</span>
                  {active && <span className="w-2 h-2 rounded-full bg-[#F3C454] shrink-0" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
