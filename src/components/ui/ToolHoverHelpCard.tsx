import React, { useCallback, useEffect, useState } from 'react';
import { HelpCircle } from 'lucide-react';

export type ToolHelpAccent = 'sky' | 'gold' | 'emerald' | 'amber';

export interface ToolHelpEntry {
  title: string;
  tag: string;
  shortcut?: string;
  summary: string;
  tip: string;
  accent?: ToolHelpAccent;
}

const ACCENT_STYLES: Record<
  ToolHelpAccent,
  { border: string; badgeBg: string; badgeText: string }
> = {
  sky: {
    border: 'border-[#38bdf8]/75',
    badgeBg: 'bg-[#38bdf8]/15',
    badgeText: 'text-[#7dd3fc]',
  },
  gold: {
    border: 'border-[#f3c454]/75',
    badgeBg: 'bg-[#f3c454]/15',
    badgeText: 'text-[#f6d57a]',
  },
  emerald: {
    border: 'border-[#34d399]/75',
    badgeBg: 'bg-[#34d399]/15',
    badgeText: 'text-[#6ee7b7]',
  },
  amber: {
    border: 'border-[#fb923c]/75',
    badgeBg: 'bg-[#fb923c]/15',
    badgeText: 'text-[#fdba74]',
  },
};

export function useShowTipsPreference(storageKey: string, defaultValue = true) {
  const [showTips, setShowTipsState] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === '0' || saved === 'false') return false;
      if (saved === '1' || saved === 'true') return true;
    } catch {
      // ignore storage errors
    }
    return defaultValue;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, showTips ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [storageKey, showTips]);

  const toggleShowTips = useCallback(() => {
    setShowTipsState((prev) => !prev);
  }, []);

  return { showTips, setShowTips: setShowTipsState, toggleShowTips };
}

export const ToolHoverHelpCard: React.FC<{
  entry: ToolHelpEntry;
  className?: string;
}> = ({ entry, className = '' }) => {
  const accent = ACCENT_STYLES[entry.accent ?? 'sky'];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none w-full max-w-[540px] rounded-2xl bg-[#13191d] border-2 px-5 py-4 shadow-[0_14px_36px_rgba(0,0,0,0.58)] ${accent.border} ${className}`}
    >
      <div className="flex items-start justify-between gap-3 mb-1.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <h3 className="text-[16px] font-extrabold text-white tracking-tight leading-snug">
            {entry.title}
          </h3>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${accent.badgeBg} ${accent.badgeText}`}
          >
            {entry.tag}
          </span>
        </div>
        {entry.shortcut && (
          <kbd className="px-2 py-0.5 rounded-md bg-[#222c33] border border-[#3a4a54] text-[11px] font-bold text-[#e6f0f5] shrink-0">
            {entry.shortcut}
          </kbd>
        )}
      </div>
      <p className="text-[13.5px] leading-relaxed text-[#d7e4ea] font-medium">
        {entry.summary}
      </p>
      <div className="mt-2.5 pt-2 border-t border-[#26323a] text-[12px] leading-snug text-[#f3c454] font-semibold">
        Tip: {entry.tip}
      </div>
    </div>
  );
};

export const ShowTipsToggleButton: React.FC<{
  active: boolean;
  onToggle: () => void;
  variant?: 'sculpt' | 'story';
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  compact?: boolean;
}> = ({
  active,
  onToggle,
  variant = 'sculpt',
  onMouseEnter,
  onMouseLeave,
  compact = false,
}) => {
  const classes =
    variant === 'story'
      ? active
        ? 'h-7 px-2 rounded-lg border-2 flex items-center gap-1 text-[11px] font-black transition-colors bg-[#F3C454] text-[#171C18] border-[#171C18]'
        : 'h-7 px-2 rounded-lg border-2 flex items-center gap-1 text-[11px] font-black transition-colors bg-[#122218] text-[#9CB0A3] border-[#2E503B] hover:bg-[#1E3628] hover:border-[#F3C454]/70 hover:text-[#F3C454]'
      : active
      ? 'h-7 px-2 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors bg-[#f3c454]/20 text-[#f6d57a] border border-[#f3c454]/60'
      : 'h-7 px-2 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors text-[#9fb0b9] hover:text-white hover:bg-[#232d33] border border-transparent';

  return (
    <button
      type="button"
      onClick={onToggle}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      aria-pressed={active}
      aria-label={active ? 'Hide hover tool tips' : 'Show hover tool tips'}
      className={`shrink-0 ${classes}`}
    >
      <HelpCircle size={variant === 'story' ? 12 : 13} strokeWidth={2.4} />
      {!compact && <span className="hidden sm:inline">{active ? 'Tips' : 'Tips Off'}</span>}
    </button>
  );
};
