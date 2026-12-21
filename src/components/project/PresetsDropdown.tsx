import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronRight,
  FolderOpen,
  Layers,
  Save,
  Sparkles,
} from 'lucide-react';
import { TemplateLibrary } from '../../data/registries';
import type { MakerStore } from '../../store/useMakerStore';
import type { TemplateCategory } from '../../types/maker';
import { formatRelativeTime } from '../ui/MakerUI';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

interface PresetsDropdownProps {
  store: MakerStore;
  open: boolean;
  onClose: () => void;
  pos: { top: number; right?: number; left?: number };
}

export const PresetsDropdown: React.FC<PresetsDropdownProps> = ({
  store,
  open,
  onClose,
  pos,
}) => {
  const [templateFilter, setTemplateFilter] = useState<TemplateCategory>('all');

  const filteredTemplates = useMemo(() => {
    if (templateFilter === 'all') return TemplateLibrary;
    return TemplateLibrary.filter((tpl) => tpl.category === templateFilter);
  }, [templateFilter]);

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        role="menu"
        aria-label="Presets, Saved Games and Templates"
        style={{
          top: pos.top,
          ...(pos.left !== undefined ? { left: pos.left } : {}),
          ...(pos.right !== undefined ? { right: pos.right } : {}),
        }}
        className="fixed z-50 w-[340px] sm:w-[390px] max-w-[calc(100vw-16px)] max-h-[calc(100dvh-100px)] overflow-y-auto maker-scroll rounded-2xl bg-[#FAF7EF] dark:bg-[#15251B] shadow-[0_10px_0_rgba(10,20,14,0.45)] border-[3px] border-[#365B43] p-3 space-y-3"
      >
        {/* SECTION 1: SAVED GAMES & USER PRESETS */}
        <section aria-label="Saved Games and Presets" className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <FolderOpen size={13} />
              <span>Saved Games &amp; Presets</span>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                store.setShowingPresets(true);
              }}
              className="px-2 py-0.5 rounded-lg bg-[#2BB673]/20 border border-[#2BB673]/60 text-[#15803D] dark:text-[#6EE7B7] text-[10px] font-extrabold inline-flex items-center gap-1 hover:bg-[#2BB673]/30 transition-colors"
            >
              <Save size={10} />
              <span>Save / Manage ({store.savedPresets.length})</span>
            </button>
          </div>

          <div className="rounded-xl bg-[#E6F0E4] dark:bg-[#0F1C14] border-2 border-[#365B43] p-1.5 space-y-1 max-h-44 overflow-y-auto maker-scroll">
            {store.projects.length === 0 ? (
              <div className="px-2.5 py-2 text-[11px] font-semibold text-slate-600 dark:text-[#9CB0A3]">
                No saved games in progress yet.
              </div>
            ) : (
              store.projects.map((proj) => {
                const isCurrent = store.currentProject?.id === proj.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onClose();
                      store.openProject(proj.id);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left transition-colors ${
                      isCurrent
                        ? 'bg-[#F3C454]/25 border border-[#F3C454]'
                        : 'hover:bg-[#D1E2CE] dark:hover:bg-[#1E3325] border border-transparent'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-[#F4EFE4] truncate flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/20"
                          style={{ backgroundColor: proj.colorHex || '#2BB673' }}
                        />
                        <span className="truncate">{proj.name}</span>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-600 dark:text-[#9CB0A3] truncate">
                        {proj.levels.length} level{proj.levels.length === 1 ? '' : 's'} ·{' '}
                        {formatRelativeTime(proj.updatedAt)}
                      </div>
                    </div>
                    {isCurrent ? (
                      <Check size={14} className="text-[#D99B26] dark:text-[#F3C454] shrink-0" />
                    ) : (
                      <ChevronRight size={13} className="text-slate-500 dark:text-[#8FA597] shrink-0" />
                    )}
                  </button>
                );
              })
            )}

            {store.savedPresets.length > 0 && (
              <div className="pt-1 mt-1 border-t border-[#365B43]/50 space-y-1">
                <div className="px-2 text-[10px] font-black uppercase tracking-wider text-emerald-800 dark:text-[#A4BFA9]">
                  Design Presets
                </div>
                {store.savedPresets.slice(0, 4).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onClose();
                      store.setShowingPresets(true);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-[#D1E2CE] dark:hover:bg-[#1E3325] transition-colors"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <Bookmark size={11} className="text-[#2BB673] shrink-0" />
                      <span className="text-xs font-bold text-slate-900 dark:text-[#F4EFE4] truncate">
                        {preset.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-[#9CB0A3] shrink-0">
                      {preset.scope}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <div className="border-t-2 border-[#365B43]" />

        {/* SECTION 2: STARTER TEMPLATES */}
        <section aria-label="Starter Templates" className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              <Layers size={13} />
              <span>Templates</span>
            </div>

            <div className="inline-flex items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'worlds', label: 'Worlds' },
                  { id: 'stories', label: 'Stories' },
                  { id: 'vehicles', label: 'Vehicles' },
                ] as const
              ).map((tab) => {
                const active = templateFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTemplateFilter(tab.id)}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                      active ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl bg-[#E6F0E4] dark:bg-[#0F1C14] border-2 border-[#365B43] p-1.5 space-y-1 max-h-56 overflow-y-auto maker-scroll">
            {filteredTemplates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  onClose();
                  store.createProject(tpl.name, tpl);
                }}
                className="w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left hover:bg-[#D1E2CE] dark:hover:bg-[#1E3325] border border-transparent hover:border-[#F3C454]/60 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-[#F4EFE4] truncate flex items-center gap-1.5">
                    <Sparkles size={11} className="text-[#D99B26] dark:text-[#F3C454] shrink-0" />
                    <span className="truncate">{tpl.name}</span>
                  </div>
                  <div className="text-[10px] text-slate-600 dark:text-[#AFC3B4] line-clamp-1">
                    {tpl.blurb}
                  </div>
                </div>
                <span className="text-[10px] font-extrabold uppercase text-[#1D7F4F] dark:text-[#F3C454] shrink-0">
                  Launch
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  );
};
