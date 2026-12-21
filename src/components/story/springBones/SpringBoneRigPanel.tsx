import React from 'react';
import {
  ArrowDownToLine,
  Eye,
  EyeOff,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  Wind,
} from 'lucide-react';
import type { CustomClipSlot, StorySpringBoneChain } from '../../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import { SpringBoneModifyInspector } from './SpringBoneModifyInspector';

export interface SpringBoneRigPanelProps {
  characterName: string;
  chains: StorySpringBoneChain[];
  selectedChainId: string | null;
  selectedJointIndex?: number | null;
  drawMode: boolean;
  drawSegments: number;
  onChangeDrawSegments: (segments: number) => void;
  onToggleDrawMode: () => void;
  onSelectChain: (chainId: string | null) => void;
  onSelectJointIndex?: (jointIndex: number | null) => void;
  onUpdateChain: (chainId: string, patch: Partial<StorySpringBoneChain>) => void;
  onResetChainRestPose: (chainId: string) => void;
  onDeleteChain: (chainId: string) => void;
  /** Optional live motion preview switcher so users can test spring bounce directly during rigging */
  previewSlot?: CustomClipSlot;
  paused?: boolean;
  onChangePreviewSlot?: (slot: CustomClipSlot) => void;
  onTogglePaused?: () => void;
  /** Optional one-click grounding callback to snap the character back to the floor (y = 0) */
  onGroundCharacter?: () => void;
  variant?: 'rigSetup' | 'vault';
}

const TEST_MOTION_SLOTS: { slot: CustomClipSlot; label: string }[] = [
  { slot: 'idle', label: 'Idle' },
  { slot: 'walk', label: 'Walk' },
  { slot: 'run', label: 'Run' },
  { slot: 'jump', label: 'Jump' },
];

export const SpringBoneRigPanel: React.FC<SpringBoneRigPanelProps> = ({
  characterName,
  chains,
  selectedChainId,
  selectedJointIndex = null,
  drawMode,
  drawSegments,
  onChangeDrawSegments,
  onToggleDrawMode,
  onSelectChain,
  onSelectJointIndex,
  onUpdateChain,
  onResetChainRestPose,
  onDeleteChain,
  previewSlot,
  paused = false,
  onChangePreviewSlot,
  onTogglePaused,
  onGroundCharacter,
  variant = 'rigSetup',
}) => {
  const isVault = variant === 'vault';
  const selectedChain = chains.find((c) => c.id === selectedChainId) ?? chains[0] ?? null;

  const cardClass = isVault
    ? 'rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#141722] p-3.5 space-y-3'
    : 'p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3';

  const subCardClass = isVault
    ? 'rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#191D2A] p-2.5 space-y-2'
    : 'p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] space-y-2';

  const mutedText = isVault
    ? 'text-slate-500 dark:text-[#949BB0]'
    : 'text-[#41644D] dark:text-[#9CB8A5]';

  return (
    <div className={cardClass}>
      {/* Header + Auto-Carry Notice */}
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <Wind
              size={14}
              className={isVault ? 'text-[#7C5CFF]' : 'text-[#38BDF8]'}
            />
            <span className="text-xs font-black uppercase tracking-wider">
              Spring Bones
            </span>
            {chains.length > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-black tabular-nums ${
                  isVault
                    ? 'bg-[#7C5CFF]/15 text-[#7C5CFF]'
                    : 'bg-[#38BDF8]/20 text-[#38BDF8]'
                }`}
              >
                {chains.length}
              </span>
            )}
          </div>
          <p className={`text-[11px] leading-snug ${mutedText}`}>
            Draw tails, manes, ears, or capes directly on {characterName}. Saved chains come along automatically when imported into Story Animation.
          </p>
        </div>
      </div>

      {/* Draw Controls: Segments + Draw Toggle */}
      <div className={subCardClass}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold">Segments</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeDrawSegments(Math.max(2, drawSegments - 1))}
              aria-label="Decrease segments"
              className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors ${
                isVault
                  ? 'bg-slate-100 dark:bg-[#232838] hover:bg-slate-200 dark:hover:bg-[#2E3548]'
                  : 'bg-[#0F1C14] text-[#DCE8DC] border border-[#365B43] hover:bg-[#243C2E]'
              }`}
            >
              <Minus size={11} />
            </button>
            <input
              type="range"
              min={2}
              max={12}
              step={1}
              value={drawSegments}
              onChange={(e) => onChangeDrawSegments(Number(e.target.value))}
              aria-label="Spring bone segments"
              className={`w-24 ${isVault ? 'accent-[#7C5CFF]' : 'accent-[#38BDF8]'}`}
            />
            <button
              type="button"
              onClick={() => onChangeDrawSegments(Math.min(12, drawSegments + 1))}
              aria-label="Increase segments"
              className={`w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors ${
                isVault
                  ? 'bg-slate-100 dark:bg-[#232838] hover:bg-slate-200 dark:hover:bg-[#2E3548]'
                  : 'bg-[#0F1C14] text-[#DCE8DC] border border-[#365B43] hover:bg-[#243C2E]'
              }`}
            >
              <Plus size={11} />
            </button>
            <span className="w-5 text-right text-xs font-black tabular-nums">
              {drawSegments}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleDrawMode}
          className={`w-full py-2 px-3 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors ${
            drawMode
              ? isVault
                ? 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                : `${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`
              : isVault
              ? 'bg-[#7C5CFF] hover:bg-[#6A48F5] text-white'
              : `${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`
          }`}
        >
          <Pencil size={13} />
          <span>{drawMode ? 'Exit Draw Mode (Esc)' : 'Draw Spring Bone'}</span>
        </button>

        {drawMode && (
          <p className="text-[10px] font-semibold text-cyan-600 dark:text-cyan-300 leading-snug">
            Click &amp; drag from root to tip across the character mesh. Points auto-center inside the mesh volume.
          </p>
        )}
      </div>

      {/* Live Bounce Test Motion Strip + Grounding Action */}
      {(onChangePreviewSlot || onTogglePaused || onGroundCharacter) && (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 flex-wrap">
            <span className={`text-[10px] font-extrabold uppercase tracking-wider mr-0.5 ${mutedText}`}>
              Test Bounce:
            </span>
            {onChangePreviewSlot &&
              TEST_MOTION_SLOTS.map(({ slot, label }) => {
                const active = previewSlot === slot && !paused;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => onChangePreviewSlot(slot)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                      active
                        ? isVault
                          ? 'bg-[#7C5CFF] text-white'
                          : 'bg-[#F3C454] text-[#171C18]'
                        : isVault
                        ? 'bg-slate-200/70 dark:bg-[#1F2430] text-slate-600 dark:text-[#A5AEC4] hover:text-slate-900 dark:hover:text-white'
                        : 'bg-[#0F1C14] text-[#B9D0BD] border border-[#365B43] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
          </div>
          <div className="flex items-center gap-1">
            {onGroundCharacter && (
              <button
                type="button"
                onClick={onGroundCharacter}
                title="Ground character back to root base floor position (Y = 0)"
                className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  isVault
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                    : `${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`
                }`}
              >
                <ArrowDownToLine size={10} />
                <span>Ground</span>
              </button>
            )}
            {onTogglePaused && (
              <button
                type="button"
                onClick={onTogglePaused}
                className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 ${
                  isVault
                    ? 'bg-slate-200/70 dark:bg-[#1F2430] text-slate-700 dark:text-[#DCE2F0]'
                    : `${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`
                }`}
              >
                {paused ? <Play size={10} /> : <Pause size={10} />}
                <span>{paused ? 'Play' : 'Pause'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Existing Chains List */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className={`text-[10px] font-black uppercase tracking-wider ${mutedText}`}>
            Chains on Character ({chains.length})
          </span>
        </div>

        {chains.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed px-3 py-3 text-center text-[11px] ${
              isVault
                ? 'border-slate-300 dark:border-white/[0.12] text-slate-500 dark:text-[#949BB0]'
                : 'border-[#365B43] text-[#41644D] dark:text-[#9CB8A5]'
            }`}
          >
            No spring chains yet. Click <strong>Draw Spring Bone</strong> and drag root → tip on the 3D viewport.
          </div>
        ) : (
          <div className="space-y-1 max-h-36 overflow-y-auto maker-scroll pr-0.5">
            {chains.map((chain) => {
              const isSelected = selectedChain?.id === chain.id;
              return (
                <div
                  key={chain.id}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-xl border transition-colors ${
                    isSelected
                      ? isVault
                        ? 'border-[#7C5CFF] bg-[#7C5CFF]/12'
                        : 'border-[#F3C454] bg-[#243C2E]'
                      : isVault
                      ? 'border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#191D2A] hover:border-[#7C5CFF]/40'
                      : 'border-[#365B43] bg-[#E6F0E4] dark:bg-[#15251B] hover:border-[#5D946E]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectChain(chain.id)}
                    className="flex-1 min-w-0 text-left flex items-center gap-1.5"
                  >
                    <span className="text-xs font-extrabold truncate">{chain.name}</span>
                    <span className={`text-[10px] font-semibold shrink-0 tabular-nums ${mutedText}`}>
                      {chain.segments} seg
                    </span>
                  </button>
                  <button
                    type="button"
                    title={chain.visible ? 'Hide chain overlay' : 'Show chain overlay'}
                    aria-label={chain.visible ? `Hide ${chain.name}` : `Show ${chain.name}`}
                    onClick={() => onUpdateChain(chain.id, { visible: !chain.visible })}
                    className={`p-1 rounded-md transition-colors ${
                      chain.visible
                        ? isVault
                          ? 'text-slate-600 dark:text-[#A5AEC4] hover:text-[#7C5CFF]'
                          : 'text-[#DCE8DC] hover:text-[#F3C454]'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {chain.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                  </button>
                  <button
                    type="button"
                    title={`Delete ${chain.name}`}
                    aria-label={`Delete ${chain.name}`}
                    onClick={() => onDeleteChain(chain.id)}
                    className="p-1 rounded-md text-slate-400 hover:text-[#F2545B] transition-colors"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Chain Contextual Physics Inspector */}
      {selectedChain && (
        <div
          className={
            isVault
              ? 'pt-2 border-t border-slate-200/80 dark:border-white/[0.08]'
              : 'pt-2 border-t border-[#365B43]'
          }
        >
          <SpringBoneModifyInspector
            characterName={characterName}
            chain={selectedChain}
            selectedJointIndex={selectedJointIndex}
            onSelectJointIndex={onSelectJointIndex}
            onUpdateChain={(patch) => onUpdateChain(selectedChain.id, patch)}
            onResetRestPose={() => onResetChainRestPose(selectedChain.id)}
            onDeleteChain={() => onDeleteChain(selectedChain.id)}
          />
        </div>
      )}
    </div>
  );
};
