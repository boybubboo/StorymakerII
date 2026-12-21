import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FolderOpen,
  HardDrive,
  Loader2,
  Save,
  Unlink,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import {
  formatQuickSaveAge,
  formatQuickSaveBytes,
  useQuickSave,
} from '../../utils/storage/quickSaveManager';
import { EMBOSSED_TAB_DARK, EMBOSSED_TAB_GREEN } from '../world/DrawnWorldIcons';

const SLIM_TAB_BASE =
  'border-2 transition-all active:translate-y-[1px] leading-none whitespace-nowrap shrink-0';

export const QuickSaveControl: React.FC<{ store: MakerStore }> = ({ store }) => {
  const { currentProject, buildProjectZipArchiveResult, saveProjectStateNow } = store;
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({ top: 52, right: 16 });
  const [, setTick] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const buildFullArchive = useCallback(
    (proj: NonNullable<typeof currentProject>) =>
      buildProjectZipArchiveResult(proj, { includeAssets: true, includeAllVaults: true }),
    [buildProjectZipArchiveResult]
  );

  const qs = useQuickSave({
    project: currentProject,
    buildFullArchive,
    flushLocalState: saveProjectStateNow,
  });

  // Refresh relative "saved Xm ago" label while menu is open
  useEffect(() => {
    if (!menuOpen) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 15_000);
    return () => window.clearInterval(id);
  }, [menuOpen]);

  // Ctrl+S / Cmd+S shortcut
  useEffect(() => {
    if (!currentProject) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void qs.quickSaveNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentProject, qs]);

  // Escape & resize handling for fixed popover
  useEffect(() => {
    if (!menuOpen) return;
    const computePos = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const menuWidth = 304;
      const rawRight = Math.max(8, window.innerWidth - rect.right);
      const clampedRight = Math.min(rawRight, Math.max(8, window.innerWidth - menuWidth - 8));
      setMenuPos({
        top: Math.round(rect.bottom + 8),
        right: Math.round(clampedRight),
      });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    computePos();
    window.addEventListener('resize', computePos);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', computePos);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  if (!currentProject) return null;

  const dotColor = qs.lastError
    ? 'bg-rose-500'
    : qs.needsPermission
    ? 'bg-amber-400'
    : qs.linkedFileName && qs.autosaveEnabled
    ? 'bg-emerald-400'
    : null;

  const buttonTitle = qs.linkedFileName
    ? qs.needsPermission
      ? `Click to reconnect & save ${qs.linkedFileName} (Ctrl+S)`
      : `Quick Save to ${qs.linkedFileName} · ${formatQuickSaveAge(qs.lastSavedAt)} (Ctrl+S)`
    : qs.directSaveSupported
    ? 'Quick Save entire animation to your local drive (Ctrl+S)'
    : 'Quick Save entire animation as a complete .zip backup (Ctrl+S)';

  return (
    <>
      <div
        ref={containerRef}
        className={`inline-flex items-center h-7 rounded-lg overflow-hidden shrink-0 ${SLIM_TAB_BASE} ${
          qs.justSaved || (qs.linkedFileName && !qs.needsPermission)
            ? EMBOSSED_TAB_GREEN
            : EMBOSSED_TAB_DARK
        }`}
      >
        <button
          type="button"
          disabled={qs.isSaving}
          onClick={() => void qs.quickSaveNow()}
          title={buttonTitle}
          aria-label={buttonTitle}
          className="h-full px-2 inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider disabled:opacity-70 hover:brightness-110 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C454]"
        >
          {qs.isSaving ? (
            <Loader2 size={12} className="animate-spin shrink-0" aria-hidden="true" />
          ) : qs.justSaved ? (
            <Check size={12} strokeWidth={3} className="shrink-0" aria-hidden="true" />
          ) : (
            <Save size={12} strokeWidth={2.5} className="shrink-0" aria-hidden="true" />
          )}
          <span>{qs.justSaved ? 'Saved' : 'Save'}</span>
          {dotColor && !qs.isSaving && !qs.justSaved && (
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${dotColor} ring-1 ring-black/20`}
            />
          )}
        </button>

        <span aria-hidden="true" className="w-px h-4 bg-[#365B43]/80" />

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label="Quick Save & autosave options"
          title="Local file & 5-minute autosave options"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="h-full px-1 inline-flex items-center justify-center hover:brightness-110 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3C454]"
        >
          <ChevronDown size={12} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>

      {menuOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
          <div
            role="menu"
            aria-label="Quick Save & Autosave"
            style={{ top: menuPos.top, right: menuPos.right }}
            className="fixed z-50 w-[304px] rounded-2xl bg-[#FAF7EF] dark:bg-[#15251B] shadow-[0_8px_0_rgba(10,20,14,0.45)] border-[3px] border-[#365B43] p-3 space-y-2.5 text-slate-900 dark:text-[#F4EFE4]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
                <HardDrive size={13} aria-hidden="true" />
                <span>Quick Save</span>
              </div>
              <span className="text-[10px] font-bold text-slate-500 dark:text-[#9CB0A3]">
                Ctrl / Cmd + S
              </span>
            </div>

            <div className="rounded-xl bg-[#E6F0E4] dark:bg-[#0F1C14] border-2 border-[#365B43] px-2.5 py-2 space-y-1">
              <div className="text-[11px] font-extrabold truncate">
                {qs.linkedFileName ? qs.linkedFileName : 'No local file linked yet'}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-[#AFC3B4] leading-snug">
                {qs.isSaving
                  ? 'Packing entire animation…'
                  : qs.lastSavedAt
                  ? `${
                      qs.lastSavedMode === 'file'
                        ? 'Saved to disk'
                        : qs.lastSavedMode === 'download'
                        ? 'Downloaded'
                        : 'Saved in browser'
                    } ${formatQuickSaveAge(qs.lastSavedAt)}${
                      qs.lastSavedBytes ? ` · ${formatQuickSaveBytes(qs.lastSavedBytes)}` : ''
                    }`
                  : 'Saves world, flora, characters, eyes, tongue, visemes, motions, audio & voice cards.'}
              </div>
              {qs.needsPermission && qs.linkedFileName && (
                <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  Click Save once to re-allow writing to this file.
                </div>
              )}
              {qs.lastError && (
                <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                  {qs.lastError}
                </div>
              )}
            </div>

            <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[#E6F0E4] dark:bg-[#0F1C14] border-2 border-[#365B43] cursor-pointer">
              <div className="min-w-0">
                <div className="text-xs font-extrabold leading-tight">Autosave every 5 min</div>
                <div className="text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-tight">
                  {qs.linkedFileName
                    ? 'Silently updates your linked file'
                    : 'Saves in browser until a file is linked'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={qs.autosaveEnabled}
                onChange={(e) => qs.setAutosaveEnabled(e.target.checked)}
                className="accent-[#2BB673] w-4 h-4 shrink-0"
              />
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={qs.isSaving}
                onClick={() => {
                  setMenuOpen(false);
                  void qs.chooseSaveFile();
                }}
                className="flex-1 h-8 px-2.5 rounded-xl bg-[#2BB673] hover:bg-[#249E62] disabled:opacity-60 text-white text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <FolderOpen size={13} aria-hidden="true" />
                <span>
                  {qs.directSaveSupported
                    ? qs.linkedFileName
                      ? 'Change File'
                      : 'Choose File…'
                    : 'Download Backup'}
                </span>
              </button>

              {qs.linkedFileName && (
                <button
                  type="button"
                  onClick={() => void qs.unlinkSaveFile()}
                  title="Unlink local file"
                  aria-label="Unlink local file"
                  className="h-8 w-8 rounded-xl border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#0F1C14] hover:border-rose-500 text-slate-700 dark:text-[#AFC3B4] hover:text-rose-500 inline-flex items-center justify-center transition-colors"
                >
                  <Unlink size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            {!qs.directSaveSupported && (
              <p className="text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-snug px-0.5">
                Your current browser window doesn&apos;t allow silent disk overwrites, so Save
                downloads a complete .zip backup and autosave protects your work inside the browser.
                In Chrome or Edge (standalone app), it overwrites your chosen file automatically.
              </p>
            )}
          </div>
        </>
      )}
    </>
  );
};
