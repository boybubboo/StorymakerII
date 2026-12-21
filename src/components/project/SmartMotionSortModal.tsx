import React, { useMemo, useState } from 'react';
import { Check, FolderOpen, Search, X } from 'lucide-react';
import {
  CORE_MOTION_CATEGORIES,
  CORE_MOTION_MANIFEST,
} from '../../data/coreMotionManifest';
import type { SmartSortItem, SortDisposition } from './motionBulkSort';

export interface SmartSortProgress {
  done: number;
  total: number;
  currentFile: string;
  failed: number;
}

interface SmartMotionSortModalProps {
  items: SmartSortItem[];
  onChangeItems: (next: SmartSortItem[]) => void;
  onConfirmImport: (selected: SmartSortItem[]) => void;
  onCancelImport?: () => void;
  onClose: () => void;
  progress: SmartSortProgress | null;
}

type ReviewTab = 'core' | 'alternate' | 'extra';

function sourceLabel(kind: SmartSortItem['detectedSource']): string {
  if (kind === 'mixamo') return 'Mixamo';
  if (kind === 'actorcore') return 'ActorCore';
  return 'Custom';
}

function sourceBadgeClass(kind: SmartSortItem['detectedSource']): string {
  if (kind === 'mixamo') return 'text-sky-600 dark:text-sky-400';
  if (kind === 'actorcore') return 'text-violet-600 dark:text-violet-400';
  return 'text-amber-600 dark:text-amber-400';
}

export const SmartMotionSortModal: React.FC<SmartMotionSortModalProps> = ({
  items,
  onChangeItems,
  onConfirmImport,
  onCancelImport,
  onClose,
  progress,
}) => {
  const [tab, setTab] = useState<ReviewTab>(() => {
    if (items.some((i) => i.disposition === 'core')) return 'core';
    if (items.some((i) => i.disposition === 'alternate')) return 'alternate';
    return 'extra';
  });
  const [query, setQuery] = useState('');

  const counts = useMemo(() => {
    let core = 0;
    let alternate = 0;
    let extra = 0;
    let included = 0;
    let duplicates = 0;
    for (const i of items) {
      if (i.disposition === 'core') core += 1;
      else if (i.disposition === 'alternate') alternate += 1;
      else extra += 1;
      if (i.included) included += 1;
      if (i.isExistingDuplicate && i.included) duplicates += 1;
    }
    return { core, alternate, extra, included, duplicates };
  }, [items]);

  const groupedSlotOptions = useMemo(() => {
    return CORE_MOTION_CATEGORIES.map((cat) => ({
      cat,
      slots: CORE_MOTION_MANIFEST.filter((m) => m.category === cat.id),
    }));
  }, []);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (item.disposition !== tab) return false;
      if (!q) return true;
      return `${item.cleanName} ${item.fileName} ${item.folderHint} ${item.reason}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, query, tab]);

  const updateItem = (id: string, patch: Partial<SmartSortItem>) => {
    onChangeItems(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleAssignSlot = (id: string, nextSlotId: string) => {
    const targetSlot = nextSlotId || null;
    const nextDisposition: SortDisposition = targetSlot ? 'core' : 'extra';
    onChangeItems(
      items.map((item) => {
        if (item.id === id) {
          return {
            ...item,
            assignedSlotId: targetSlot,
            disposition: nextDisposition,
            included: true,
          };
        }
        // If another item already claimed this slot as 'core', demote it safely to 'alternate'
        if (targetSlot && item.disposition === 'core' && item.assignedSlotId === targetSlot) {
          return {
            ...item,
            assignedSlotId: null,
            disposition: 'alternate',
            reason: 'Demoted — slot reassigned',
          };
        }
        return item;
      })
    );
  };

  const handleSetVisibleIncluded = (value: boolean) => {
    const visibleIds = new Set(visibleItems.map((i) => i.id));
    onChangeItems(
      items.map((item) => (visibleIds.has(item.id) ? { ...item, included: value } : item))
    );
  };

  const handleSkipDuplicates = () => {
    onChangeItems(
      items.map((item) => (item.isExistingDuplicate ? { ...item, included: false } : item))
    );
  };

  const isImporting = progress !== null;
  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Smart Sort Review"
    >
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141722] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-lg bg-[#7C5CFF]/12 text-[#7C5CFF] shrink-0">
              <FolderOpen size={16} />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Smart Sort Review
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                {items.length} file{items.length === 1 ? '' : 's'} scanned · {counts.core} matched to Core · {counts.alternate} alternates/duplicates · {counts.extra} extras
              </p>
            </div>
          </div>
          {!isImporting && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close review"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* 3 Tabs + Search */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 shrink-0 bg-slate-50/70 dark:bg-[#10131C]">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/[0.06] text-xs">
            {(
              [
                { id: 'core', label: 'Matched to Core', count: counts.core },
                { id: 'alternate', label: 'Alternates & Duplicates', count: counts.alternate },
                { id: 'extra', label: 'Extras', count: counts.extra },
              ] as Array<{ id: ReviewTab; label: string; count: number }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={isImporting}
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap transition-colors ${
                  tab === t.id
                    ? 'bg-white dark:bg-[#1E2332] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {t.label}{' '}
                <span className="ml-1 font-mono tabular-nums text-[11px] opacity-70">
                  {t.count}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-[200px] justify-end">
            <div className="relative flex-1 max-w-[240px]">
              <Search
                size={13}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={query}
                disabled={isImporting}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter clips…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-xs"
              />
            </div>
            {counts.duplicates > 0 && !isImporting && (
              <button
                type="button"
                onClick={handleSkipDuplicates}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#262C3E] text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                Skip duplicates ({counts.duplicates})
              </button>
            )}
          </div>
        </div>

        {/* Review Table Body */}
        <div className="flex-1 overflow-y-auto px-5 py-2 min-h-[240px]">
          {visibleItems.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
              No clips in this group{query ? ' matching your search' : ''}.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-2 w-8">
                    <input
                      type="checkbox"
                      disabled={isImporting}
                      checked={visibleItems.every((i) => i.included)}
                      onChange={(e) => handleSetVisibleIncluded(e.target.checked)}
                      className="accent-[#7C5CFF] w-3.5 h-3.5"
                      title="Toggle all visible clips"
                    />
                  </th>
                  <th className="py-2 pr-3 font-medium">Clip</th>
                  <th className="py-2 pr-3 font-medium w-[78px]">Source</th>
                  <th className="py-2 font-medium w-[250px]">Assign to</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item) => (
                  <tr
                    key={item.id}
                    className={`border-b border-slate-100 dark:border-white/[0.05] text-xs transition-opacity ${
                      item.included ? '' : 'opacity-45'
                    }`}
                  >
                    <td className="py-2 pr-2 align-top pt-2.5">
                      <input
                        type="checkbox"
                        disabled={isImporting}
                        checked={item.included}
                        onChange={(e) => updateItem(item.id, { included: e.target.checked })}
                        className="accent-[#7C5CFF] w-3.5 h-3.5"
                      />
                    </td>
                    <td className="py-2 pr-3 min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {item.cleanName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.reason}
                        {item.folderHint ? ` · ${item.folderHint}` : ''}
                        {item.isReplacingBoundSlot && item.disposition === 'core' ? ' · replaces current' : ''}
                      </div>
                    </td>
                    <td className="py-2 pr-3 align-top pt-2.5">
                      <span className={`text-[11px] font-medium ${sourceBadgeClass(item.detectedSource)}`}>
                        {sourceLabel(item.detectedSource)}
                      </span>
                    </td>
                    <td className="py-2 align-top">
                      <select
                        disabled={isImporting}
                        value={item.assignedSlotId ?? ''}
                        onChange={(e) => handleAssignSlot(item.id, e.target.value)}
                        className="w-full px-2 py-1.5 rounded-md bg-white dark:bg-[#1E2332] border border-slate-200 dark:border-white/[0.1] text-[11px] text-slate-800 dark:text-slate-200"
                      >
                        <option value="">Extra Motions (keep in library)</option>
                        {groupedSlotOptions.map(({ cat, slots }) => (
                          <optgroup key={cat.id} label={cat.label}>
                            {slots.map((slot) => (
                              <option key={slot.id} value={slot.id}>
                                {slot.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer with Live Batch Progress */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#10131C] shrink-0">
          {isImporting && progress ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-700 dark:text-slate-200 truncate">
                  Importing <strong className="font-mono tabular-nums">{progress.done}/{progress.total}</strong>
                  {progress.currentFile ? ` · ${progress.currentFile}` : ''}
                  {progress.failed > 0 ? ` (${progress.failed} skipped)` : ''}
                </span>
                <button
                  type="button"
                  onClick={onCancelImport}
                  className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-white/[0.14] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.08] shrink-0"
                >
                  Stop
                </button>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#7C5CFF] transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Saved source calibration profiles apply automatically on import.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#1E2332] hover:bg-slate-50 dark:hover:bg-[#262C3E] text-xs font-medium text-slate-700 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={counts.included === 0}
                  onClick={() => onConfirmImport(items.filter((i) => i.included))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-medium disabled:opacity-45 transition-colors"
                >
                  <Check size={13} />
                  <span>
                    Import {counts.included} clip{counts.included === 1 ? '' : 's'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
