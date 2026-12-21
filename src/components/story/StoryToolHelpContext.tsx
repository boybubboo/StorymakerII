import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  ToolHoverHelpCard,
  useShowTipsPreference,
} from '../ui/ToolHoverHelpCard';
import { STORY_TOOL_HELP, type StoryHelpId } from './storyToolHelp';

interface StoryToolHelpContextValue {
  showTips: boolean;
  toggleShowTips: () => void;
  hoveredHelpId: StoryHelpId | null;
  setHoveredHelpId: (id: StoryHelpId | null) => void;
  hoverBind: (id: StoryHelpId) => {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
  };
}

const StoryToolHelpContext = createContext<StoryToolHelpContextValue | null>(null);

export const StoryToolHelpProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { showTips, toggleShowTips: rawToggleShowTips } = useShowTipsPreference(
    'story_mode_show_tips',
    true
  );
  const [hoveredHelpId, setHoveredHelpId] = useState<StoryHelpId | null>(null);

  const toggleShowTips = useCallback(() => {
    rawToggleShowTips();
    setHoveredHelpId(null);
  }, [rawToggleShowTips]);

  const hoverBind = useCallback(
    (id: StoryHelpId) => ({
      onMouseEnter: () => setHoveredHelpId(id),
      onMouseLeave: () => setHoveredHelpId((cur) => (cur === id ? null : cur)),
    }),
    []
  );

  const value = useMemo(
    () => ({
      showTips,
      toggleShowTips,
      hoveredHelpId,
      setHoveredHelpId,
      hoverBind,
    }),
    [showTips, toggleShowTips, hoveredHelpId, hoverBind]
  );

  return (
    <StoryToolHelpContext.Provider value={value}>
      {children}
    </StoryToolHelpContext.Provider>
  );
};

export function useStoryToolHelp() {
  const ctx = useContext(StoryToolHelpContext);
  if (!ctx) {
    return {
      showTips: false,
      toggleShowTips: () => {},
      hoveredHelpId: null as StoryHelpId | null,
      setHoveredHelpId: () => {},
      hoverBind: (_id: StoryHelpId) => ({
        onMouseEnter: () => {},
        onMouseLeave: () => {},
      }),
    };
  }
  return ctx;
}

export const StoryHoverHelpOverlay: React.FC = () => {
  const { showTips, hoveredHelpId } = useStoryToolHelp();
  if (!showTips || !hoveredHelpId) return null;
  const entry = STORY_TOOL_HELP[hoveredHelpId];
  if (!entry) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-40 px-4 flex justify-center">
      <ToolHoverHelpCard entry={entry} />
    </div>
  );
};
