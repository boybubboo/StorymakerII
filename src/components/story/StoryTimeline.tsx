import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Camera,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  Flag,
  Gauge,
  GripHorizontal,
  KeyRound,
  Layers,
  Link2,
  Maximize2,
  Mic,
  MoveHorizontal,
  Music,
  Package,
  Pause,
  Pin,
  Play,
  Plus,
  Redo2,
  Repeat,
  Scissors,
  Smile,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Undo2,
  Unlink,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { DialogueWord } from '../../three/animation/voiceDirector';
import type {
  StoryAnimLayerMask,
  StoryBeatMarker,
  StoryCameraLookCue,
  StoryFps,
  StoryMotionChainStep,
  StoryMotionStretchMode,
  StorySceneItem,
  StorySceneKeyframe,
  StorySceneState,
  StoryTimelineTrackCategory,
  StoryTimelineVisibleTracks,
} from '../../types/maker';
import { uid } from '../../utils/terrain';
import {
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import { StoryCurveEditor } from './StoryCurveEditor';
import {
  clampNum,
  computeMotionClipLoopMarkers,
  computeStretchedMotionStepPatch,
  estimateDialogueDurationSec,
  formatFrameTimecode,
  getStoryMotionPresetDefault,
  phonemeShortBadge,
  resolveMotionChainSpans,
  STORY_ATTACH_JOINTS,
  STORY_EXPRESSION_PRESETS,
  STORY_VISEME_CHART,
  type StoryModifyContext,
} from './storyHelpers';
import { getActiveTargetLayer } from './storyLayerCurveHelpers';
import {
  clipboardItemCount,
  dedupeTimelineTargets,
  filterExistingTimelineTargets,
  snapshotTimelineClipboard,
  timelineTargetKey,
  type StoryTimelineClipboard,
  type TimelineBatchMoveOrigin,
  type TimelineSelectableTarget,
} from './storyTimelineClipboard';
import {
  deleteSpeechPhonemeChip,
  insertSpeechPhonemeChipAt,
  QUICK_INSERT_PHONEMES,
  resizePhonemeChipDivider,
  resizeSpeechWordEdge,
  splitSpeechPhonemeChip,
  useAudioClipWaveforms,
} from './storySpeechEnhancements';
import { useStoryToolHelp } from './StoryToolHelpContext';
import { buildCameraTimelineSpans } from './storyCameraTimeline';

export type TimelineSelectionTarget = TimelineSelectableTarget | null;

interface StoryTimelineProps {
  sceneState: StorySceneState;
  selectedIds: string[];
  activeCharacter: StorySceneItem | null;
  modifyContext: StoryModifyContext;
  isPlaying: boolean;
  playhead: number; // 0..1
  isRecording: boolean;
  recordCountdown: number | null;
  useCountdown: boolean;
  onToggleUseCountdown: () => void;
  onToggleRecord: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo: () => void;
  onRedo: () => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onScrub: (timeNorm: number) => void;
  onToggleLoop: () => void;
  onChangeFps: (fps: StoryFps) => void;
  onToggleAutoKey: () => void;
  onChangeDuration: (durationSec: number) => void;
  onChangeZoom: (zoom: number) => void;
  onSelectTimelineTarget: (target: TimelineSelectionTarget) => void;
  onAddKeyframeForSelected: () => void;
  onMoveKeyframe: (itemId: string, keyframeId: string, nextTimeNorm: number) => void;
  onToggleHoldKeyframe: (itemId: string, keyframeId: string) => void;
  onDuplicateKeyframe: (itemId: string, keyframeId: string) => void;
  onDeleteKeyframe: (itemId: string, keyframeId: string) => void;
  onUpdateMotionStep: (
    itemId: string,
    stepId: string,
    patch: Partial<StoryMotionChainStep>
  ) => void;
  onSplitMotionStep: (itemId: string, stepId: string, splitTimeNorm: number) => void;
  onDuplicateMotionStep: (itemId: string, stepId: string) => void;
  onDeleteMotionStep: (itemId: string, stepId: string) => void;
  onBatchDeleteTimelineTargets: (targets: TimelineSelectableTarget[], label?: string) => void;
  onPasteTimelineClipboard: (
    clipboard: StoryTimelineClipboard,
    pastePlayheadNorm: number,
    preferredMotionItemId: string | null
  ) => TimelineSelectableTarget[];
  onBatchMoveTimelineTargets: (origins: TimelineBatchMoveOrigin[], dxNorm: number) => void;
  onUpdateSceneItem: (id: string, patch: Partial<StorySceneItem>) => void;
  onDeleteSceneItem: (id: string) => void;
  onDuplicateAudioClip: (id: string) => void;
  onAddCameraLookCue: (kind: 'camera' | 'look') => void;
  onSelectActiveCamera?: (cameraId: string) => void;
  cameraPoseDirty?: boolean;
  onMoveCameraLookCue: (cueId: string, nextTime: number) => void;
  onDeleteCameraLookCue: (cueId: string) => void;
  onAddBeatAtPlayhead: () => void;
  onJumpToBeat: (beat: StoryBeatMarker) => void;
  onMoveBeat: (beatId: string, nextTime: number) => void;
  onSmoothRecordedPath: () => void;
  onUpdateLayerKeyframes: (
    itemId: string,
    layerId: string,
    nextKeyframes: StorySceneKeyframe[],
    undoOpt?:
      | boolean
      | { recordUndo?: boolean; label?: string; coalesceKey?: string; coalesceWindowMs?: number }
  ) => void;
  onUpdateVisibleTracks?: (tracks: StoryTimelineVisibleTracks) => void;
  audioScrubEnabled?: boolean;
  onToggleAudioScrub?: () => void;
  onMoveSpeechClip?: (charId: string, clipId: string, nextStartNorm: number) => void;
  onDeleteSpeechClip?: (charId: string, clipId: string) => void;
  onUpdateSpeechClipWords?: (charId: string, clipId: string, nextWords: DialogueWord[]) => void;
  onGenerateSpeechClipReactions?: (charId: string, clipId: string) => void;
  onSelectTimelinePhoneme?: (
    charId: string,
    clipId: string,
    wordId: string,
    chipId: string,
    phonemeId: string,
    centerTimeNorm: number
  ) => void;
}

const WAVEFORM_BARS = [
  34, 62, 88, 48, 76, 40, 92, 84, 56, 72, 44, 86, 68, 50, 90, 60, 42, 78, 64, 38, 74, 52, 82, 46,
];

export const StoryTimeline: React.FC<StoryTimelineProps> = ({
  sceneState,
  selectedIds,
  activeCharacter,
  modifyContext,
  onUpdateVisibleTracks,
  audioScrubEnabled = true,
  onToggleAudioScrub,
  onMoveSpeechClip,
  onDeleteSpeechClip,
  onUpdateSpeechClipWords,
  onGenerateSpeechClipReactions,
  onSelectTimelinePhoneme,
  isPlaying,
  playhead,
  isRecording,
  recordCountdown,
  useCountdown,
  onToggleUseCountdown,
  onToggleRecord,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onTogglePlay,
  onStop,
  onScrub,
  onToggleLoop,
  onChangeFps,
  onToggleAutoKey,
  onChangeDuration,
  onChangeZoom,
  onSelectTimelineTarget,
  onAddKeyframeForSelected,
  onMoveKeyframe,
  onToggleHoldKeyframe,
  onDuplicateKeyframe,
  onDeleteKeyframe,
  onUpdateMotionStep,
  onSplitMotionStep,
  onDuplicateMotionStep,
  onDeleteMotionStep,
  onBatchDeleteTimelineTargets,
  onPasteTimelineClipboard,
  onBatchMoveTimelineTargets,
  onUpdateSceneItem,
  onDeleteSceneItem,
  onDuplicateAudioClip,
  onAddCameraLookCue,
  onSelectActiveCamera,
  cameraPoseDirty = false,
  onMoveCameraLookCue,
  onDeleteCameraLookCue,
  onAddBeatAtPlayhead,
  onJumpToBeat,
  onMoveBeat,
  onSmoothRecordedPath,
  onUpdateLayerKeyframes,
}) => {
  const { showTips, hoverBind } = useStoryToolHelp();
  const [bottomTab, setBottomTab] = useState<'timeline' | 'curves'>('timeline');
  const [stretchMode, setStretchMode] = useState<StoryMotionStretchMode>('speed');
  const [heightPx, setHeightPx] = useState(238);
  const [multiSelection, setMultiSelection] = useState<TimelineSelectableTarget[]>([]);
  const [clipboard, setClipboard] = useState<StoryTimelineClipboard | null>(null);
  const [marquee, setMarquee] = useState<{
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    additive: boolean;
    baseSelection: TimelineSelectableTarget[];
    clickedSpeechTarget: TimelineSelectableTarget | null;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    target: Exclude<TimelineSelectionTarget, null>;
  } | null>(null);
  const [phonemeInsertMenu, setPhonemeInsertMenu] = useState<{
    x: number;
    y: number;
    charId: string;
    clipId: string;
    wordId: string;
    wordText: string;
    insertIndex: number;
    clipStartNorm: number;
    wordStart: number;
    wordEnd: number;
    origWords: DialogueWord[];
  } | null>(null);
  const [phonemeChipMenu, setPhonemeChipMenu] = useState<{
    x: number;
    y: number;
    charId: string;
    clipId: string;
    wordId: string;
    wordText: string;
    chipId: string;
    chipIdx: number;
    chipCount: number;
    phoneme: string;
    clipStartNorm: number;
    wordStart: number;
    wordEnd: number;
    origWords: DialogueWord[];
  } | null>(null);

  const resizeDragRef = useRef<{ startY: number; startH: number } | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const tracksCanvasRef = useRef<HTMLDivElement | null>(null);

  const dragActionRef = useRef<
    | {
        mode: 'scrub';
      }
    | {
        mode: 'batchMove';
        origins: TimelineBatchMoveOrigin[];
        startX: number;
        moved: boolean;
      }
    | {
        mode: 'keyframe';
        itemId: string;
        kfId: string;
        startX: number;
        moved: boolean;
      }
    | {
        mode: 'motionMove';
        itemId: string;
        stepId: string;
        origStart: number;
        durationNorm: number;
        origBlendIn: number;
        isBaseMask: boolean;
        otherBaseSpans: Array<{ start: number; end: number }>;
        startX: number;
      }
    | {
        mode: 'motionBlendIn';
        itemId: string;
        stepId: string;
        startTime: number;
        durationNorm: number;
        startX: number;
      }
    | {
        mode: 'motionStretch';
        edge: 'left' | 'right';
        stretchMode: StoryMotionStretchMode;
        itemId: string;
        stepId: string;
        origStart: number;
        origDuration: number;
        origSpeed: number;
        origLoop: boolean;
        origSourceDurationSec?: number;
        origTrimStartSec?: number;
        startX: number;
      }
    | {
        mode: 'audioMove';
        itemId: string;
        origStart: number;
        clipDuration: number;
        startX: number;
      }
    | {
        mode: 'audioTrimLeft';
        itemId: string;
        origStart: number;
        origDur: number;
        origTrimStart: number;
        startX: number;
      }
    | {
        mode: 'audioTrimRight';
        itemId: string;
        origStart: number;
        origDur: number;
        startX: number;
      }
    | {
        mode: 'speechClipMove';
        charId: string;
        clipId: string;
        origStart: number;
        durNorm: number;
        startX: number;
      }
    | {
        mode: 'speechWordEdge';
        charId: string;
        clipId: string;
        wordId: string;
        edge: 'left' | 'right';
        clipStartNorm: number;
        clipDurSec: number;
        origWords: DialogueWord[];
      }
    | {
        mode: 'speechPhonemeDivider';
        charId: string;
        clipId: string;
        wordId: string;
        leftChipIndex: number;
        origLeftWeight: number;
        origRightWeight: number;
        totalWordWeight: number;
        wordWidthPx: number;
        startX: number;
        origWords: DialogueWord[];
      }
    | {
        mode: 'cue';
        cueId: string;
        startX: number;
      }
    | {
        mode: 'beat';
        beatId: string;
        startX: number;
        moved: boolean;
      }
    | null
  >(null);

  const fps: StoryFps = sceneState.fps ?? 30;
  const zoom = clampNum(sceneState.timelineZoom ?? 1, 1, 4);
  const durationSec = Math.max(1, sceneState.duration);
  const totalFrames = Math.max(1, Math.round(durationSec * fps));
  const frameStepNorm = 1 / totalFrames;

  const characterItems = useMemo(
    () => sceneState.items.filter((i) => i.kind === 'character'),
    [sceneState.items]
  );

  const propItems = useMemo(
    () => sceneState.items.filter((i) => i.kind === 'object'),
    [sceneState.items]
  );

  const audioItems = useMemo(
    () => sceneState.items.filter((i) => i.kind === 'audio'),
    [sceneState.items]
  );

  const allSpeechClips = useMemo(() => {
    const out: { charId: string; charName: string; clip: NonNullable<StorySceneItem['speechClips']>[number] }[] = [];
    for (const item of sceneState.items) {
      if (item.kind !== 'character' || !item.speechClips?.length) continue;
      for (const clip of item.speechClips) {
        out.push({ charId: item.id, charName: item.name, clip });
      }
    }
    return out;
  }, [sceneState.items]);

  const allAudioClipIdsForWaveforms = useMemo(() => {
    const ids: string[] = [];
    for (const sc of allSpeechClips) {
      if (sc.clip.audioClipId) ids.push(sc.clip.audioClipId);
    }
    for (const au of audioItems) {
      if (au.audioClipId) ids.push(au.audioClipId);
    }
    return ids;
  }, [allSpeechClips, audioItems]);

  const waveformPeaksMap = useAudioClipWaveforms(allAudioClipIdsForWaveforms);

  const characterTargetItem = useMemo(() => {
    const sel = selectedIds
      .map((id) => sceneState.items.find((i) => i.id === id))
      .find((i) => i && i.kind === 'character');
    return sel ?? activeCharacter ?? characterItems[0] ?? null;
  }, [selectedIds, sceneState.items, activeCharacter, characterItems]);

  const propTargetItem = useMemo(() => {
    const sel = selectedIds
      .map((id) => sceneState.items.find((i) => i.id === id))
      .find((i) => i && i.kind === 'object');
    return (
      sel ??
      propItems.find(
        (i) => (i.keyframes && i.keyframes.length > 0) || (i.animationLayers && i.animationLayers.length > 0)
      ) ??
      propItems[0] ??
      null
    );
  }, [selectedIds, propItems]);

  const motionTargetItem = useMemo(() => {
    const sel = selectedIds
      .map((id) => sceneState.items.find((i) => i.id === id))
      .find((i) => i && i.kind !== 'audio');
    return sel ?? characterTargetItem ?? propTargetItem ?? sceneState.items.find((i) => i.kind !== 'audio') ?? null;
  }, [selectedIds, sceneState.items, characterTargetItem, propTargetItem]);

  const motionSpans = useMemo(
    () => resolveMotionChainSpans(characterTargetItem?.motionChain ?? motionTargetItem?.motionChain ?? []),
    [characterTargetItem?.motionChain, motionTargetItem?.motionChain]
  );

  const cues: StoryCameraLookCue[] = sceneState.cameraLookCues ?? [];
  const cameraTimeline = useMemo(
    () => buildCameraTimelineSpans(cues, sceneState.cameras),
    [cues, sceneState.cameras]
  );
  const beats: StoryBeatMarker[] = sceneState.beats ?? [];

  const activeLayer = useMemo(
    () =>
      characterTargetItem
        ? getActiveTargetLayer(characterTargetItem)
        : motionTargetItem
        ? getActiveTargetLayer(motionTargetItem)
        : null,
    [characterTargetItem, motionTargetItem]
  );

  const activeLayerKeyframes = activeLayer?.keyframes ?? characterTargetItem?.keyframes ?? [];

  const propActiveLayer = useMemo(
    () => (propTargetItem ? getActiveTargetLayer(propTargetItem) : null),
    [propTargetItem]
  );
  const propKeyframes = propActiveLayer?.keyframes ?? propTargetItem?.keyframes ?? [];

  const [localVisibleTracks, setLocalVisibleTracks] = useState<StoryTimelineVisibleTracks>(() => ({
    camLook: sceneState.timelineVisibleTracks?.camLook ?? true,
    audio: sceneState.timelineVisibleTracks?.audio ?? true,
    character: sceneState.timelineVisibleTracks?.character ?? true,
    emotions: sceneState.timelineVisibleTracks?.emotions ?? true,
    prop: sceneState.timelineVisibleTracks?.prop ?? true,
  }));

  const visibleTracks: StoryTimelineVisibleTracks = useMemo(
    () => ({
      camLook: sceneState.timelineVisibleTracks?.camLook ?? localVisibleTracks.camLook ?? true,
      audio: sceneState.timelineVisibleTracks?.audio ?? localVisibleTracks.audio ?? true,
      character: sceneState.timelineVisibleTracks?.character ?? localVisibleTracks.character ?? true,
      emotions: sceneState.timelineVisibleTracks?.emotions ?? localVisibleTracks.emotions ?? true,
      prop: sceneState.timelineVisibleTracks?.prop ?? localVisibleTracks.prop ?? true,
    }),
    [sceneState.timelineVisibleTracks, localVisibleTracks]
  );

  const updateVisibleTracks = useCallback(
    (next: StoryTimelineVisibleTracks) => {
      setLocalVisibleTracks(next);
      onUpdateVisibleTracks?.(next);
    },
    [onUpdateVisibleTracks]
  );

  const handleToggleTrackCategory = useCallback(
    (cat: StoryTimelineTrackCategory) => {
      updateVisibleTracks({
        ...visibleTracks,
        [cat]: visibleTracks[cat] === false ? true : false,
      });
    },
    [visibleTracks, updateVisibleTracks]
  );

  const handleSoloTrackCategory = useCallback(
    (cat: StoryTimelineTrackCategory) => {
      updateVisibleTracks({
        camLook: cat === 'camLook',
        audio: cat === 'audio',
        character: cat === 'character',
        prop: cat === 'prop',
      });
    },
    [updateVisibleTracks]
  );

  const handleShowAllTracks = useCallback(() => {
    updateVisibleTracks({
      camLook: true,
      audio: true,
      character: true,
      emotions: true,
      prop: true,
    });
  }, [updateVisibleTracks]);

  const handleHideEmptyTracks = useCallback(() => {
    const hasEmotions = activeLayerKeyframes.some(
      (k) => k.kind === 'face' || Boolean(k.expressionId) || Boolean(k.faceParams)
    );
    const next: StoryTimelineVisibleTracks = {
      camLook: cues.length > 0 || (sceneState.cameras?.length ?? 0) > 0,
      audio: audioItems.length > 0 || allSpeechClips.length > 0 || Boolean(activeCharacter?.dialogueText),
      character: characterItems.length > 0,
      emotions: hasEmotions,
      prop: propItems.length > 0,
    };
    if (!next.camLook && !next.audio && !next.character && !next.emotions && !next.prop) {
      next.character = true;
    }
    updateVisibleTracks(next);
  }, [
    activeLayerKeyframes,
    cues.length,
    sceneState.cameras,
    audioItems.length,
    allSpeechClips.length,
    activeCharacter?.dialogueText,
    characterItems.length,
    propItems.length,
    updateVisibleTracks,
  ]);

  const emotionKeyframes = useMemo(
    () =>
      [...activeLayerKeyframes]
        .filter((k) => k.kind === 'face' || Boolean(k.expressionId) || Boolean(k.faceParams))
        .sort((a, b) => a.time - b.time),
    [activeLayerKeyframes]
  );

  const characterCount = characterItems.length;
  const emotionCount = emotionKeyframes.length;
  const propCount = propItems.length;
  const audioCount = audioItems.length + allSpeechClips.length + (activeCharacter?.dialogueText ? 1 : 0);
  const camLookCount = cues.length;

  const trackCategories = useMemo(
    () => [
      {
        key: 'camLook' as const,
        label: 'CAM / LOOK',
        icon: Camera,
        count: camLookCount,
        color: '#38BDF8',
        activeBg: 'bg-[#0E2838]',
        activeBorder: 'border-[#38BDF8]',
        activeText: 'text-[#7DD3FC]',
      },
      {
        key: 'audio' as const,
        label: 'AUDIO / SPEECH',
        icon: Music,
        count: audioCount,
        color: '#F3C454',
        activeBg: 'bg-[#2B210E]',
        activeBorder: 'border-[#F3C454]',
        activeText: 'text-[#FDE68A]',
      },
      {
        key: 'character' as const,
        label: 'CHARACTER',
        icon: User,
        count: characterCount,
        color: '#2BB673',
        activeBg: 'bg-[#0E2619]',
        activeBorder: 'border-[#2BB673]',
        activeText: 'text-[#86EFAC]',
      },
      {
        key: 'emotions' as const,
        label: 'EMOTIONS',
        icon: Smile,
        count: emotionCount,
        color: '#F472B6',
        activeBg: 'bg-[#2E1324]',
        activeBorder: 'border-[#F472B6]',
        activeText: 'text-[#F9A8D4]',
      },
      {
        key: 'prop' as const,
        label: 'PROP',
        icon: Package,
        count: propCount,
        color: '#A78BFA',
        activeBg: 'bg-[#221636]',
        activeBorder: 'border-[#A78BFA]',
        activeText: 'text-[#DDD6FE]',
      },
    ],
    [camLookCount, audioCount, characterCount, emotionCount, propCount]
  );

  const visibleTrackCount =
    (visibleTracks.camLook !== false ? 1 : 0) +
    (visibleTracks.audio !== false ? 1 : 0) +
    (visibleTracks.character !== false ? 1 : 0) +
    (visibleTracks.emotions !== false ? 1 : 0) +
    (visibleTracks.prop !== false ? 1 : 0);

  const allTracksVisible = visibleTrackCount === 5;

  // All keyframe times across active target layer for Prev Key / Next Key stepping
  const allKeyTimes = useMemo(() => {
    const set = new Set<number>();
    activeLayerKeyframes.forEach((k) => set.add(k.time));
    return Array.from(set).sort((a, b) => a - b);
  }, [activeLayerKeyframes]);

  const stepPrevKey = () => {
    const prev = [...allKeyTimes].reverse().find((t) => t < playhead - 0.005);
    onScrub(prev ?? 0);
  };

  const stepNextKey = () => {
    const next = allKeyTimes.find((t) => t > playhead + 0.005);
    onScrub(next ?? 1);
  };

  const getNormFromTrackEl = (el: HTMLElement | null, clientX: number) => {
    if (!el) return playhead;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return playhead;
    return clampNum((clientX - rect.left) / rect.width, 0, 1);
  };

  const rulerTicks = useMemo(() => {
    const count = Math.min(24, Math.max(8, Math.round(durationSec * (zoom >= 2 ? 2 : 1))));
    const arr: { norm: number; label: string; major: boolean }[] = [];
    for (let i = 0; i <= count; i++) {
      const norm = i / count;
      const sec = norm * durationSec;
      const fr = Math.round(norm * totalFrames);
      arr.push({
        norm,
        label: zoom >= 2 ? `${sec.toFixed(1)}s (${fr}f)` : `${sec.toFixed(1)}s`,
        major: i % 2 === 0,
      });
    }
    return arr;
  }, [durationSec, totalFrames, zoom]);

  const zoomStateRef = useRef({ zoom, onChangeZoom });
  zoomStateRef.current = { zoom, onChangeZoom };

  // Gentle scroll-wheel & two-finger trackpad pinch/magnify zoom anchored at cursor
  useEffect(() => {
    const el = scrollWrapRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      const isPinch = e.ctrlKey || e.metaKey;
      // Preserve natural horizontal two-finger panning when zoomed in
      if (!isPinch && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (Math.abs(e.deltaY) < 0.5) return;

      e.preventDefault();
      const { zoom: curZoom, onChangeZoom: applyZoom } = zoomStateRef.current;
      const clampedDelta = clampNum(e.deltaY, -40, 40);
      const sensitivity = isPinch ? 0.0045 : 0.0022;
      const factor = Math.exp(-clampedDelta * sensitivity);
      const nextZoom = clampNum(Number((curZoom * factor).toFixed(3)), 1, 4);
      if (Math.abs(nextZoom - curZoom) < 0.002) return;

      const rect = el.getBoundingClientRect();
      const cursorX = clampNum(e.clientX - rect.left, 0, rect.width);
      const prevScrollW = Math.max(1, el.scrollWidth);
      const anchorNorm = (el.scrollLeft + cursorX) / prevScrollW;

      applyZoom(nextZoom);
      requestAnimationFrame(() => {
        const nextScrollW = Math.max(1, el.scrollWidth);
        el.scrollLeft = Math.max(0, anchorNorm * nextScrollW - cursorX);
      });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Identify selected timeline element for top bar Split/Hold/Loop/Duplicate/Delete actions
  const selectedClipOrKey = useMemo((): TimelineSelectionTarget => {
    if (!modifyContext) return null;
    if (modifyContext.kind === 'motionClip') {
      return { kind: 'motionClip', itemId: modifyContext.itemId, stepId: modifyContext.stepId };
    }
    if (modifyContext.kind === 'keyframe') {
      return { kind: 'keyframe', itemId: modifyContext.itemId, keyframeId: modifyContext.keyframeId };
    }
    if (modifyContext.kind === 'cameraLookCue') {
      return { kind: 'cameraLookCue', cueId: modifyContext.cueId };
    }
    if (modifyContext.kind === 'beat') {
      return { kind: 'beat', beatId: modifyContext.beatId };
    }
    if (modifyContext.kind === 'sceneItem') {
      const item = sceneState.items.find((i) => i.id === modifyContext.itemId);
      if (item?.kind === 'audio') return { kind: 'audioClip', itemId: item.id };
    }
    return null;
  }, [modifyContext, sceneState.items]);

  const selectedMotionStep =
    selectedClipOrKey?.kind === 'motionClip'
      ? sceneState.items
          .find((i) => i.id === selectedClipOrKey.itemId)
          ?.motionChain?.find((s) => s.id === selectedClipOrKey.stepId) ?? null
      : null;

  const selectedAudioClip =
    selectedClipOrKey?.kind === 'audioClip'
      ? sceneState.items.find((i) => i.id === selectedClipOrKey.itemId) ?? null
      : null;

  const selectedKf =
    selectedClipOrKey?.kind === 'keyframe'
      ? (() => {
          const item = sceneState.items.find((i) => i.id === selectedClipOrKey.itemId);
          if (!item) return null;
          const layer = getActiveTargetLayer(item);
          return (
            layer.keyframes.find((k) => k.id === selectedClipOrKey.keyframeId) ??
            item.keyframes.find((k) => k.id === selectedClipOrKey.keyframeId) ??
            null
          );
        })()
      : null;

  const validMultiSelection = useMemo(
    () => filterExistingTimelineTargets(sceneState, multiSelection),
    [sceneState, multiSelection]
  );

  const effectiveSelection = useMemo((): TimelineSelectableTarget[] => {
    if (validMultiSelection.length > 0) return validMultiSelection;
    if (selectedClipOrKey) return [selectedClipOrKey];
    return [];
  }, [validMultiSelection, selectedClipOrKey]);

  const selectedKeySet = useMemo(
    () => new Set(effectiveSelection.map(timelineTargetKey)),
    [effectiveSelection]
  );

  const isTargetSelected = useCallback(
    (target: TimelineSelectableTarget) => selectedKeySet.has(timelineTargetKey(target)),
    [selectedKeySet]
  );

  const selectOrToggleTarget = useCallback(
    (target: TimelineSelectableTarget, additive: boolean) => {
      if (additive) {
        const key = timelineTargetKey(target);
        const exists = effectiveSelection.some((t) => timelineTargetKey(t) === key);
        const next = exists
          ? effectiveSelection.filter((t) => timelineTargetKey(t) !== key)
          : dedupeTimelineTargets([...effectiveSelection, target]);
        setMultiSelection(next);
        onSelectTimelineTarget(next[0] ?? null);
        return next;
      }
      // If clicking an item already inside a multi-selection, preserve multi-selection so the user can drag them as a group
      if (effectiveSelection.length > 1 && isTargetSelected(target)) {
        return effectiveSelection;
      }
      setMultiSelection([target]);
      onSelectTimelineTarget(target);
      return [target];
    },
    [effectiveSelection, isTargetSelected, onSelectTimelineTarget]
  );

  const collectBatchMoveOrigins = useCallback(
    (targets: TimelineSelectableTarget[]): TimelineBatchMoveOrigin[] => {
      const origins: TimelineBatchMoveOrigin[] = [];
      for (const t of targets) {
        if (t.kind === 'motionClip') {
          const item = sceneState.items.find((i) => i.id === t.itemId);
          if (!item) continue;
          const spans = resolveMotionChainSpans(item.motionChain ?? []);
          const found = spans.find((sp) => sp.step.id === t.stepId);
          if (found) {
            origins.push({
              target: t,
              origTime: found.startTime,
              durationNorm: found.durationNorm,
            });
          }
        } else if (t.kind === 'audioClip') {
          const au = sceneState.items.find((i) => i.id === t.itemId && i.kind === 'audio');
          if (au) {
            origins.push({
              target: t,
              origTime: au.clipStart,
              durationNorm: au.clipDuration,
            });
          }
        } else if (t.kind === 'speechClip') {
          const charItem = sceneState.items.find((i) => i.id === t.charId && i.kind === 'character');
          const sc = charItem?.speechClips?.find((c) => c.id === t.clipId);
          if (sc) {
            const startNorm = clampNum(sc.startTimeNorm, 0, 0.98);
            const durNorm = clampNum(Math.max(0.25, sc.durationSec) / durationSec, 0.04, 1 - startNorm);
            origins.push({
              target: t,
              origTime: startNorm,
              durationNorm: durNorm,
            });
          }
        } else if (t.kind === 'keyframe') {
          const item = sceneState.items.find((i) => i.id === t.itemId);
          if (!item) continue;
          const layer = getActiveTargetLayer(item);
          const kf =
            layer.keyframes.find((k) => k.id === t.keyframeId) ??
            item.keyframes.find((k) => k.id === t.keyframeId);
          if (kf) {
            origins.push({ target: t, origTime: kf.time, durationNorm: 0 });
          }
        } else if (t.kind === 'cameraLookCue') {
          const cue = (sceneState.cameraLookCues ?? []).find((c) => c.id === t.cueId);
          if (cue) {
            origins.push({ target: t, origTime: cue.time, durationNorm: 0 });
          }
        } else if (t.kind === 'beat') {
          const beat = (sceneState.beats ?? []).find((b) => b.id === t.beatId);
          if (beat) {
            origins.push({ target: t, origTime: beat.time, durationNorm: 0 });
          }
        }
      }
      return origins;
    },
    [durationSec, sceneState]
  );

  const clipboardCount = clipboardItemCount(clipboard);

  const handleActionCopy = useCallback(
    (explicitTargets?: TimelineSelectableTarget[]) => {
      const targets = explicitTargets ?? effectiveSelection;
      const snap = snapshotTimelineClipboard(sceneState, targets);
      if (snap) setClipboard(snap);
    },
    [effectiveSelection, sceneState]
  );

  const handleActionDelete = useCallback(
    (target?: TimelineSelectionTarget) => {
      const targets = target
        ? isTargetSelected(target) && effectiveSelection.length > 1
          ? effectiveSelection
          : [target]
        : effectiveSelection;
      if (targets.length === 0) return;
      if (targets.length === 1) {
        const single = targets[0];
        if (single.kind === 'motionClip') {
          onDeleteMotionStep(single.itemId, single.stepId);
        } else if (single.kind === 'keyframe') {
          onDeleteKeyframe(single.itemId, single.keyframeId);
        } else if (single.kind === 'audioClip') {
          onDeleteSceneItem(single.itemId);
        } else if (single.kind === 'speechClip') {
          if (onDeleteSpeechClip) {
            onDeleteSpeechClip(single.charId, single.clipId);
          } else {
            onBatchDeleteTimelineTargets([single], 'Delete Speech Clip');
          }
        } else if (single.kind === 'cameraLookCue') {
          onDeleteCameraLookCue(single.cueId);
        } else if (single.kind === 'beat') {
          onBatchDeleteTimelineTargets([single], 'Delete Beat');
        }
      } else {
        onBatchDeleteTimelineTargets(
          targets,
          `Delete ${targets.length} Timeline Items`
        );
      }
      setMultiSelection([]);
    },
    [
      effectiveSelection,
      isTargetSelected,
      onBatchDeleteTimelineTargets,
      onDeleteCameraLookCue,
      onDeleteKeyframe,
      onDeleteMotionStep,
      onDeleteSceneItem,
      onDeleteSpeechClip,
    ]
  );

  const handleActionCut = useCallback(
    (explicitTargets?: TimelineSelectableTarget[]) => {
      const targets = explicitTargets ?? effectiveSelection;
      const snap = snapshotTimelineClipboard(sceneState, targets);
      if (!snap) return;
      setClipboard(snap);
      onBatchDeleteTimelineTargets(
        targets,
        targets.length === 1 ? 'Cut Timeline Clip' : `Cut ${targets.length} Timeline Clips`
      );
      setMultiSelection([]);
    },
    [effectiveSelection, onBatchDeleteTimelineTargets, sceneState]
  );

  const handleActionPaste = useCallback(() => {
    if (!clipboard || clipboardItemCount(clipboard) === 0) return;
    const pasted = onPasteTimelineClipboard(
      clipboard,
      playhead,
      motionTargetItem?.id ?? null
    );
    if (pasted.length > 0) {
      setMultiSelection(pasted);
    }
  }, [clipboard, motionTargetItem?.id, onPasteTimelineClipboard, playhead]);

  // Global keyboard shortcuts for Timeline: Delete/Backspace, Cut (Ctrl/Cmd+X), Copy (Ctrl/Cmd+C), Paste (Ctrl/Cmd+V), Escape
  useEffect(() => {
    if (bottomTab !== 'timeline') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.altKey) return;
      const el = ev.target as HTMLElement | null;
      if (el) {
        const tag = el.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          el.isContentEditable
        ) {
          const inputType = (el as HTMLInputElement).type;
          if (
            tag !== 'INPUT' ||
            (inputType !== 'range' && inputType !== 'checkbox' && inputType !== 'button')
          ) {
            return;
          }
        }
      }

      if (ev.key === 'Escape') {
        if (multiSelection.length > 0 || contextMenu || phonemeInsertMenu || phonemeChipMenu) {
          setMultiSelection([]);
          setContextMenu(null);
          setPhonemeInsertMenu(null);
          setPhonemeChipMenu(null);
        }
        return;
      }

      if ((ev.key === 'Delete' || ev.key === 'Backspace') && !ev.ctrlKey && !ev.metaKey) {
        if (effectiveSelection.length > 0) {
          ev.preventDefault();
          handleActionDelete();
          return;
        }
        if (
          modifyContext?.kind === 'viseme' &&
          modifyContext.characterId &&
          modifyContext.speechClipId &&
          modifyContext.wordId &&
          modifyContext.chipId &&
          onUpdateSpeechClipWords
        ) {
          const charItem = sceneState.items.find((i) => i.id === modifyContext.characterId);
          const sc = charItem?.speechClips?.find((c) => c.id === modifyContext.speechClipId);
          const word = sc?.words.find((w) => w.id === modifyContext.wordId);
          if (sc && word && word.chips.length > 1) {
            ev.preventDefault();
            const res = deleteSpeechPhonemeChip(sc.words, word.id, modifyContext.chipId);
            onUpdateSpeechClipWords(modifyContext.characterId, sc.id, res.words);
            if (res.fallbackChipId && res.fallbackPhoneme) {
              const midSec = (word.start + word.end) * 0.5;
              const startNorm = clampNum(sc.startTimeNorm, 0, 0.98);
              onSelectTimelinePhoneme?.(
                modifyContext.characterId,
                sc.id,
                word.id,
                res.fallbackChipId,
                res.fallbackPhoneme,
                clampNum(startNorm + midSec / durationSec, 0, 1)
              );
            }
          }
        }
        return;
      }

      if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey) {
        const k = ev.key.toLowerCase();
        if (k === 'c' && effectiveSelection.length > 0) {
          ev.preventDefault();
          handleActionCopy();
        } else if (k === 'x' && effectiveSelection.length > 0) {
          ev.preventDefault();
          handleActionCut();
        } else if (k === 'v' && clipboardItemCount(clipboard) > 0) {
          ev.preventDefault();
          handleActionPaste();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bottomTab,
    clipboard,
    contextMenu,
    phonemeInsertMenu,
    phonemeChipMenu,
    effectiveSelection,
    modifyContext,
    sceneState.items,
    durationSec,
    onUpdateSpeechClipWords,
    onSelectTimelinePhoneme,
    handleActionCopy,
    handleActionCut,
    handleActionDelete,
    handleActionPaste,
    multiSelection.length,
  ]);

  const computeMarqueeHits = useCallback(
    (left: number, top: number, right: number, bottom: number): TimelineSelectableTarget[] => {
      const container = tracksCanvasRef.current;
      if (!container) return [];
      const cRect = container.getBoundingClientRect();
      const boxLeft = cRect.left + left;
      const boxRight = cRect.left + right;
      const boxTop = cRect.top + top;
      const boxBottom = cRect.top + bottom;
      const hits: TimelineSelectableTarget[] = [];
      const nodes = container.querySelectorAll<HTMLElement>('[data-tl-selectable="true"]');
      nodes.forEach((node) => {
        const r = node.getBoundingClientRect();
        const intersects =
          r.right >= boxLeft && r.left <= boxRight && r.bottom >= boxTop && r.top <= boxBottom;
        if (!intersects) return;
        const kind = node.dataset.tlKind;
        if (kind === 'motionClip' && node.dataset.tlItemId && node.dataset.tlStepId) {
          hits.push({
            kind: 'motionClip',
            itemId: node.dataset.tlItemId,
            stepId: node.dataset.tlStepId,
          });
        } else if (kind === 'audioClip' && node.dataset.tlItemId) {
          hits.push({ kind: 'audioClip', itemId: node.dataset.tlItemId });
        } else if (kind === 'speechClip' && node.dataset.tlCharId && node.dataset.tlClipId) {
          hits.push({
            kind: 'speechClip',
            charId: node.dataset.tlCharId,
            clipId: node.dataset.tlClipId,
          });
        } else if (kind === 'keyframe' && node.dataset.tlItemId && node.dataset.tlKfId) {
          hits.push({
            kind: 'keyframe',
            itemId: node.dataset.tlItemId,
            keyframeId: node.dataset.tlKfId,
          });
        } else if (kind === 'cameraLookCue' && node.dataset.tlCueId) {
          hits.push({ kind: 'cameraLookCue', cueId: node.dataset.tlCueId });
        }
      });
      return dedupeTimelineTargets(hits);
    },
    []
  );

  const handleActionHoldPose = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      const st = sceneState.items
        .find((i) => i.id === target.itemId)
        ?.motionChain?.find((s) => s.id === target.stepId);
      if (st) onUpdateMotionStep(target.itemId, target.stepId, { holdPose: !st.holdPose });
    } else if (target.kind === 'keyframe') {
      onToggleHoldKeyframe(target.itemId, target.keyframeId);
    }
  };

  const handleActionLoop = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      const st = sceneState.items
        .find((i) => i.id === target.itemId)
        ?.motionChain?.find((s) => s.id === target.stepId);
      if (st) onUpdateMotionStep(target.itemId, target.stepId, { loop: !st.loop });
    } else if (target.kind === 'audioClip') {
      const au = sceneState.items.find((i) => i.id === target.itemId);
      if (au) onUpdateSceneItem(au.id, { loop: !au.loop });
    }
  };

  const handleActionSplit = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      onSplitMotionStep(target.itemId, target.stepId, playhead);
    }
  };

  const handleActionSnapToPrevious = (target = selectedClipOrKey) => {
    if (!target || target.kind !== 'motionClip') return;
    const targetItem = sceneState.items.find((i) => i.id === target.itemId);
    if (!targetItem?.motionChain) return;
    const spans = resolveMotionChainSpans(targetItem.motionChain);
    const cur = spans.find((sp) => sp.step.id === target.stepId);
    if (!cur) return;
    const isOverlay =
      cur.step.bodyMask === 'upperBody' ||
      cur.step.bodyMask === 'armsOnly' ||
      cur.step.bodyMask === 'headFace';
    if (isOverlay) return;
    const prevBase = spans
      .filter((sp) => {
        const m = sp.step.bodyMask ?? 'fullBody';
        return (
          sp.step.id !== cur.step.id &&
          (m === 'fullBody' || m === 'legsOnly') &&
          sp.startTime < cur.startTime
        );
      })
      .sort((a, b) => a.startTime - b.startTime)
      .pop();
    if (!prevBase) return;
    const prevEnd = clampNum(prevBase.startTime + prevBase.durationNorm, 0, 1 - cur.durationNorm);
    onUpdateMotionStep(target.itemId, target.stepId, {
      startTime: prevEnd,
      blendIn: Math.max(0.35, cur.step.blendIn),
    });
  };

  const handleActionDuplicate = (target = selectedClipOrKey) => {
    if (!target) return;
    if (target.kind === 'motionClip') {
      onDuplicateMotionStep(target.itemId, target.stepId);
    } else if (target.kind === 'keyframe') {
      onDuplicateKeyframe(target.itemId, target.keyframeId);
    } else if (target.kind === 'audioClip') {
      onDuplicateAudioClip(target.itemId);
    }
  };

  return (
    <section
      aria-label="Story Timeline Dock"
      style={{ height: heightPx }}
      className={`shrink-0 w-full flex flex-col rounded-2xl overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
    >
      {/* Top Drag-Resize Handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Drag to resize timeline height"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          resizeDragRef.current = { startY: e.clientY, startH: heightPx };
        }}
        onPointerMove={(e) => {
          const st = resizeDragRef.current;
          if (!st || e.buttons !== 1) return;
          setHeightPx(clampNum(st.startH + (st.startY - e.clientY), 156, 440));
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          resizeDragRef.current = null;
        }}
        className="shrink-0 h-2.5 bg-[#9AB695] dark:bg-[#0D1A12] border-b border-[#365B43] flex items-center justify-center cursor-ns-resize hover:bg-[#F3C454]/25 transition-colors touch-none"
      >
        <GripHorizontal size={12} className="text-[#365B43] dark:text-[#6EE7B7]/60" />
      </div>

      {/* Top Transport & Controls Bar */}
      <div className="shrink-0 px-2.5 py-1.5 bg-[#D3E3D0] dark:bg-[#111F16] border-b-2 border-[#365B43] flex flex-wrap items-center justify-between gap-1.5">
        {/* Left: TIMELINE | CURVES Switcher + Transport + Step Frames + Record */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="inline-flex items-center rounded-lg bg-[#0B1710] border border-[#365B43] p-0.5 mr-0.5">
            <button
              type="button"
              onClick={() => setBottomTab('timeline')}
              {...hoverBind('tlTimelineTab')}
              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide whitespace-nowrap ${
                bottomTab === 'timeline'
                  ? 'bg-[#F3C454] text-[#171C18]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              Timeline
            </button>
            <button
              type="button"
              onClick={() => {
                setBottomTab('curves');
                setHeightPx((h) => Math.max(h, 260));
              }}
              {...hoverBind('tlCurvesTab')}
              className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide whitespace-nowrap ${
                bottomTab === 'curves'
                  ? 'bg-[#F3C454] text-[#171C18]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              Curves
            </button>
          </div>
          <button
            type="button"
            onClick={onTogglePlay}
            {...hoverBind('tlPlay')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
              isPlaying ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
            }`}
          >
            {isPlaying ? <Pause size={11} /> : <Play size={11} />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            onClick={onStop}
            {...hoverBind('tlStop')}
            title={showTips ? undefined : 'Stop & Return to Start'}
            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Square size={10} />
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            {...hoverBind('tlLoop')}
            title={showTips ? undefined : 'Loop Playback'}
            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 border-2 ${
              sceneState.loop
                ? 'bg-[#2BB673]/20 border-[#2BB673] text-[#15803D] dark:text-[#6EE7B7]'
                : 'bg-[#D1E2CE] dark:bg-[#1B2F23] border-[#365B43] text-[#3C5C47] dark:text-[#A4BFA9]'
            }`}
          >
            <Repeat size={10} />
          </button>

          <div className="w-px h-5 bg-[#365B43] mx-0.5" />

          {/* Step Frame & Key Jump */}
          <button
            type="button"
            onClick={stepPrevKey}
            {...hoverBind('tlPrevKey')}
            title={showTips ? undefined : 'Previous Keyframe'}
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold"
          >
            <ChevronFirst size={12} />
          </button>
          <button
            type="button"
            onClick={() => onScrub(clampNum(playhead - frameStepNorm, 0, 1))}
            {...hoverBind('tlStepBack')}
            title={showTips ? undefined : 'Step -1 Frame'}
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold inline-flex items-center"
          >
            <ChevronLeft size={12} />
          </button>
          <button
            type="button"
            onClick={() => onScrub(clampNum(playhead + frameStepNorm, 0, 1))}
            {...hoverBind('tlStepFwd')}
            title={showTips ? undefined : 'Step +1 Frame'}
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold inline-flex items-center"
          >
            <ChevronRight size={12} />
          </button>
          <button
            type="button"
            onClick={stepNextKey}
            {...hoverBind('tlNextKey')}
            title={showTips ? undefined : 'Next Keyframe'}
            className="px-1.5 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold"
          >
            <ChevronLast size={12} />
          </button>

          <div className="w-px h-5 bg-[#365B43] mx-0.5" />

          {/* Undo / Redo */}
          <span className="inline-flex" {...hoverBind('tlUndo')}>
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={showTips ? undefined : undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
              aria-label="Undo"
              className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] disabled:opacity-35"
            >
              <Undo2 size={11} />
            </button>
          </span>
          <span className="inline-flex" {...hoverBind('tlRedo')}>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title={showTips ? undefined : redoLabel ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Redo (Ctrl+Y)'}
              aria-label="Redo"
              className="p-1.5 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] disabled:opacity-35"
            >
              <Redo2 size={11} />
            </button>
          </span>

          <div className="w-px h-5 bg-[#365B43] mx-0.5" />

          {/* Auto-Key + Keyframe Pin */}
          <button
            type="button"
            onClick={onToggleAutoKey}
            {...hoverBind('tlAutoKey')}
            title={
              showTips
                ? undefined
                : 'Auto-Key: moving characters, joints, or expressions drops a keyframe automatically'
            }
            className={`px-2 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 border-2 ${
              sceneState.autoKey
                ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:border-[#F3C454]'
            }`}
          >
            <KeyRound size={11} />
            <span>Auto-Key</span>
          </button>

          <span className="inline-flex" {...hoverBind('tlAddKey')}>
            <button
              type="button"
              disabled={!motionTargetItem}
              onClick={onAddKeyframeForSelected}
              title={showTips ? undefined : 'Pin Keyframe at Playhead'}
              className="px-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#F3C454] hover:border-[#F3C454] text-[10px] font-black disabled:opacity-40"
            >
              + Key
            </button>
          </span>

          {/* Live Puppet Record + Countdown + Smooth Path */}
          <button
            type="button"
            onClick={onToggleRecord}
            {...hoverBind('tlRecordMove')}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-black inline-flex items-center gap-1 border-2 ${
              isRecording || recordCountdown !== null
                ? 'bg-[#E11D48] text-white border-[#881337]'
                : 'bg-[#1C1215] text-[#FDA4AF] border-[#9F1239] hover:border-[#F43F5E]'
            }`}
          >
            <Circle size={9} fill="currentColor" />
            <span>
              {recordCountdown !== null
                ? `Rec in ${recordCountdown}`
                : isRecording
                ? 'Stop Rec'
                : 'Record Move'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleUseCountdown}
            {...hoverBind('tlCountdown')}
            title={showTips ? undefined : 'Toggle 3-2-1 countdown before recording'}
            className={`px-1.5 py-1 rounded-lg text-[10px] font-bold border ${
              useCountdown
                ? 'bg-[#3C1C22] border-[#F43F5E] text-[#FDA4AF]'
                : 'bg-[#15251B] border-[#365B43] text-[#9CB0A3]'
            }`}
          >
            3-2-1
          </button>

          <span className="inline-flex" {...hoverBind('tlSmooth')}>
            <button
              type="button"
              disabled={!motionTargetItem || activeLayerKeyframes.length < 3}
              onClick={onSmoothRecordedPath}
              title={showTips ? undefined : 'Smooth jitter on recorded keyframes'}
              className="px-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#DCE8DC] hover:border-[#F3C454] text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-35"
            >
              <Sparkles size={10} className="text-[#F3C454]" />
              <span>Smooth</span>
            </button>
          </span>
        </div>

        {/* Center/Right: Track Tabs + Clip Stretch Mode + Clip Actions + FPS + Duration + Timecode + Zoom */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Track Visibility Filter Tabs (CAM/LOOK · AUDIO/SPEECH · CHARACTER · PROP) */}
          <div
            role="group"
            aria-label="Timeline track visibility tabs"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B1710] border border-[#365B43]"
          >
            {/* All Tracks Button */}
            <button
              type="button"
              onClick={handleShowAllTracks}
              {...hoverBind('tlTrackAll')}
              title={showTips ? undefined : 'Show all timeline rows'}
              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight transition-colors ${
                allTracksVisible
                  ? 'bg-[#2BB673] text-[#0A160F]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              All
            </button>

            <div className="w-px h-3.5 bg-[#365B43] mx-0.5 shrink-0" />

            {/* Major Object Tabs */}
            {trackCategories.map((cat) => {
              const isVisible = visibleTracks[cat.key] !== false;
              const Icon = cat.icon;
              return (
                <button
                  key={cat.key}
                  type="button"
                  {...hoverBind('tlTrackFilter')}
                  onClick={(e) => {
                    if (e.altKey) {
                      handleSoloTrackCategory(cat.key);
                    } else {
                      handleToggleTrackCategory(cat.key);
                    }
                  }}
                  title={
                    showTips
                      ? undefined
                      : isVisible
                      ? `Hide ${cat.label} row (Alt+click to solo)`
                      : `Show ${cat.label} row (Alt+click to solo)`
                  }
                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight inline-flex items-center gap-1 transition-all border shrink-0 ${
                    isVisible
                      ? `${cat.activeBg} ${cat.activeBorder} ${cat.activeText} shadow-sm`
                      : 'bg-[#101C14] border-transparent text-slate-500 dark:text-[#5B7163] opacity-60 hover:opacity-90'
                  }`}
                >
                  <Icon size={9} className="shrink-0" />
                  <span className={isVisible ? '' : 'line-through'}>{cat.label}</span>
                  <span
                    className={`px-1 py-0 rounded text-[8px] font-mono font-black ${
                      isVisible
                        ? 'bg-black/30 text-current'
                        : 'bg-black/20 text-slate-500 dark:text-[#5B7163]'
                    }`}
                  >
                    {cat.count}
                  </span>
                  {isVisible ? (
                    <Eye size={9} className="opacity-80 shrink-0" />
                  ) : (
                    <EyeOff size={9} className="opacity-50 shrink-0" />
                  )}
                </button>
              );
            })}

            <div className="w-px h-3.5 bg-[#365B43] mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={handleHideEmptyTracks}
              {...hoverBind('tlHideEmpty')}
              title={
                showTips
                  ? undefined
                  : 'Hide all rows with 0 items (e.g. empty audio or prop tracks)'
              }
              className="px-1 py-0.5 rounded text-[8px] font-black uppercase tracking-tight text-[#9CB0A3] hover:text-[#F3C454] transition-colors"
            >
              Hide Empty
            </button>
          </div>
          {/* Very Small Motion-Clip Edge Stretch Mode Switcher: Speed | Loop | Size */}
          <div
            role="group"
            aria-label="Motion clip stretch mode"
            title={showTips ? undefined : 'Choose what dragging a motion clip edge does'}
            className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#0B1710] border border-[#365B43]"
          >
            <button
              type="button"
              onClick={() => setStretchMode('speed')}
              {...hoverBind('tlStretchSpeed')}
              aria-pressed={stretchMode === 'speed'}
              title={
                showTips
                  ? undefined
                  : 'Speed: shorten or lengthen clip to speed up or slow down playback'
              }
              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight inline-flex items-center gap-0.5 transition-colors ${
                stretchMode === 'speed'
                  ? 'bg-[#F3C454] text-[#171C18]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              <Gauge size={9} />
              <span>Speed</span>
            </button>
            <button
              type="button"
              onClick={() => setStretchMode('loop')}
              {...hoverBind('tlStretchLoop')}
              aria-pressed={stretchMode === 'loop'}
              title={
                showTips
                  ? undefined
                  : 'Loop: stretch clip edge to repeat/loop the motion for as long as you drag'
              }
              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight inline-flex items-center gap-0.5 transition-colors ${
                stretchMode === 'loop'
                  ? 'bg-[#2BB673] text-[#09150E]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              <Repeat size={9} />
              <span>Loop</span>
            </button>
            <button
              type="button"
              onClick={() => setStretchMode('size')}
              {...hoverBind('tlStretchSize')}
              aria-pressed={stretchMode === 'size'}
              title={
                showTips
                  ? undefined
                  : 'Size: trim or reveal more of a shortened clip at normal speed without looping'
              }
              className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight inline-flex items-center gap-0.5 transition-colors ${
                stretchMode === 'size'
                  ? 'bg-[#38BDF8] text-[#082032]'
                  : 'text-[#9CB0A3] hover:text-white'
              }`}
            >
              <MoveHorizontal size={9} />
              <span>Size</span>
            </button>
          </div>

          {/* Compact Cut / Copy / Paste (to Playhead) Bar */}
          <div
            role="group"
            aria-label="Timeline clipboard"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-md bg-[#0B1710] border border-[#365B43]"
          >
            <span className="inline-flex" {...hoverBind('tlCut')}>
              <button
                type="button"
                disabled={effectiveSelection.length === 0}
                onClick={() => handleActionCut()}
                title={showTips ? undefined : 'Cut selected clips (Ctrl+X)'}
                className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight text-[#DCE8DC] hover:text-[#F3C454] disabled:opacity-35 inline-flex items-center gap-0.5"
              >
                <Scissors size={9} />
                <span>Cut</span>
              </button>
            </span>
            <span className="inline-flex" {...hoverBind('tlCopy')}>
              <button
                type="button"
                disabled={effectiveSelection.length === 0}
                onClick={() => handleActionCopy()}
                title={showTips ? undefined : 'Copy selected clips (Ctrl+C)'}
                className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight text-[#DCE8DC] hover:text-[#F3C454] disabled:opacity-35 inline-flex items-center gap-0.5"
              >
                <Copy size={9} />
                <span>Copy</span>
              </button>
            </span>
            <span className="inline-flex" {...hoverBind('tlPaste')}>
              <button
                type="button"
                disabled={clipboardCount === 0}
                onClick={() => handleActionPaste()}
                title={showTips ? undefined : 'Paste copied clips at Playhead (Ctrl+V)'}
                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-tight disabled:opacity-35 inline-flex items-center gap-0.5 ${
                  clipboardCount > 0
                    ? 'bg-[#2BB673]/25 text-[#6EE7B7] hover:bg-[#2BB673]/40'
                    : 'text-[#DCE8DC]'
                }`}
              >
                <ClipboardPaste size={9} />
                <span>{clipboardCount > 1 ? `Paste (${clipboardCount})` : 'Paste'}</span>
              </button>
            </span>
          </div>

          {/* Selected Clip/Key Action Bar */}
          {effectiveSelection.length > 0 && (
            <div className="flex items-center gap-0.5 px-1.5 py-0.5 rounded-lg bg-[#0B1710] border border-[#365B43]">
              {effectiveSelection.length > 1 && (
                <span className="px-1 py-0.5 rounded bg-[#F3C454]/20 text-[9px] font-black text-[#F3C454]">
                  {effectiveSelection.length} sel
                </span>
              )}
              {effectiveSelection.length === 1 &&
                selectedClipOrKey &&
                (selectedClipOrKey.kind === 'motionClip' ||
                  selectedClipOrKey.kind === 'keyframe') && (
                <button
                  type="button"
                  onClick={() => handleActionHoldPose()}
                  {...hoverBind('tlHoldPose')}
                  title={showTips ? undefined : 'Hold Pose across span'}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-0.5 ${
                    selectedMotionStep?.holdPose || selectedKf?.holdPose
                      ? 'bg-[#F3C454] text-[#171C18]'
                      : 'text-[#DCE8DC] hover:text-[#F3C454]'
                  }`}
                >
                  <Pin size={10} />
                  <span>Hold</span>
                </button>
              )}
              {effectiveSelection.length === 1 &&
                selectedClipOrKey &&
                (selectedClipOrKey.kind === 'motionClip' ||
                  selectedClipOrKey.kind === 'audioClip') && (
                <button
                  type="button"
                  onClick={() => handleActionLoop()}
                  {...hoverBind('tlLoopClip')}
                  title={showTips ? undefined : 'Loop Clip'}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-0.5 ${
                    selectedMotionStep?.loop || selectedAudioClip?.loop
                      ? 'bg-[#2BB673] text-[#09150E]'
                      : 'text-[#DCE8DC] hover:text-[#2BB673]'
                  }`}
                >
                  <Repeat size={10} />
                  <span>Loop</span>
                </button>
              )}
              {effectiveSelection.length === 1 &&
                selectedClipOrKey?.kind === 'motionClip' && (
                <button
                  type="button"
                  onClick={() => handleActionSplit()}
                  {...hoverBind('tlSplitClip')}
                  title={showTips ? undefined : 'Split Clip at Playhead'}
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold text-[#DCE8DC] hover:text-[#F3C454] inline-flex items-center gap-0.5"
                >
                  <Scissors size={10} />
                  <span>Split</span>
                </button>
              )}
              {effectiveSelection.length === 1 &&
                selectedClipOrKey &&
                (selectedClipOrKey.kind === 'motionClip' ||
                  selectedClipOrKey.kind === 'keyframe' ||
                  selectedClipOrKey.kind === 'audioClip') && (
                <button
                  type="button"
                  onClick={() => handleActionDuplicate()}
                  {...hoverBind('tlDuplicateClip')}
                  title={showTips ? undefined : 'Duplicate'}
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold text-[#DCE8DC] hover:text-[#F3C454]"
                >
                  <Copy size={10} />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleActionDelete()}
                {...hoverBind('tlDeleteClip')}
                title={
                  showTips
                    ? undefined
                    : effectiveSelection.length > 1
                    ? `Delete ${effectiveSelection.length} Selected (Del)`
                    : 'Delete Selected (Del)'
                }
                className="px-1.5 py-0.5 rounded text-[10px] font-bold text-[#F2545B] hover:bg-[#3A161A]"
              >
                <Trash2 size={10} />
              </button>
            </div>
          )}

          {/* Story Beat button */}
          <button
            type="button"
            onClick={onAddBeatAtPlayhead}
            {...hoverBind('tlAddBeat')}
            title={showTips ? undefined : 'Add Story Beat Marker at Playhead'}
            className="px-2 py-1 rounded-lg bg-[#15251B] border border-[#365B43] text-[#2BB673] hover:border-[#2BB673] text-[10px] font-black inline-flex items-center gap-1"
          >
            <Flag size={10} />
            <span>+ Beat</span>
          </button>

          {/* FPS Selector */}
          <select
            aria-label="Timeline FPS"
            value={fps}
            onChange={(e) => onChangeFps(Number(e.target.value) as StoryFps)}
            {...hoverBind('tlFps')}
            className="px-1.5 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] text-[10px] font-black text-[#17281E] dark:text-[#F3C454] focus:outline-none"
          >
            <option value={24}>24 FPS</option>
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>

          {/* Duration Input */}
          <label
            className="inline-flex items-center gap-1 text-[10px] font-bold"
            {...hoverBind('tlDuration')}
          >
            <input
              type="number"
              min={1}
              max={60}
              step={0.5}
              value={durationSec}
              onChange={(e) => onChangeDuration(clampNum(Number(e.target.value) || 8, 1, 60))}
              className="w-11 px-1 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#0B1710] border border-[#365B43] font-mono tabular-nums text-center text-[10px]"
            />
            <span className="text-slate-600 dark:text-[#9CB0A3]">s</span>
          </label>

          {/* Timecode Readout */}
          <span className="font-mono text-[11px] font-extrabold tabular-nums text-[#17281E] dark:text-[#F3C454] px-1">
            {formatFrameTimecode(playhead, durationSec, fps)}
          </span>

          {/* Horizontal Zoom + Fit All */}
          <div className="flex items-center gap-1">
            <input
              type="range"
              aria-label="Timeline horizontal zoom"
              min={1}
              max={4}
              step={0.1}
              value={zoom}
              onChange={(e) => onChangeZoom(Number(e.target.value))}
              {...hoverBind('tlZoom')}
              className="w-16 accent-[#F3C454] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => {
                onChangeZoom(1);
                if (scrollWrapRef.current) scrollWrapRef.current.scrollLeft = 0;
              }}
              {...hoverBind('tlFit')}
              title={showTips ? undefined : 'Fit All'}
              className="px-1.5 py-0.5 rounded bg-[#15251B] border border-[#365B43] text-[10px] font-bold text-[#DCE8DC] hover:border-[#F3C454] inline-flex items-center gap-0.5"
            >
              <Maximize2 size={9} />
              <span>Fit</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Dock Workspace: CURVES Tab OR 3-Track TIMELINE */}
      {bottomTab === 'curves' ? (
        <StoryCurveEditor
          targetItem={motionTargetItem}
          activeLayer={activeLayer}
          playhead={playhead}
          durationSec={durationSec}
          fps={fps}
          zoom={zoom}
          rulerTicks={rulerTicks}
          scrollWrapRef={scrollWrapRef}
          modifyContext={modifyContext}
          beats={beats}
          onScrub={onScrub}
          onChangeZoom={onChangeZoom}
          onSelectKeyframe={(itemId, keyframeId) =>
            onSelectTimelineTarget({ kind: 'keyframe', itemId, keyframeId })
          }
          onJumpToBeat={onJumpToBeat}
          onUpdateLayerKeyframes={onUpdateLayerKeyframes}
        />
      ) : (
      <div className="flex-1 min-h-0 flex bg-[#E6F0E4] dark:bg-[#0E1B13] overflow-hidden">
        {/* Sticky Left Track Labels Column */}
        <div className="w-40 sm:w-44 shrink-0 border-r-2 border-[#365B43] bg-[#D3E3D0] dark:bg-[#122218] flex flex-col">
            {/* Ruler Header Spacer */}
            <div className="h-7 px-2.5 border-b border-[#365B43] flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-[#9CB0A3]">
              <span>Time Ruler</span>
              <span>{zoom.toFixed(1)}x</span>
            </div>

            {/* 1. Audio & Speech Label */}
            {visibleTracks.audio !== false && (
              <div
                className={`flex-1 ${
                  allSpeechClips.length > 0 ? 'min-h-[92px]' : 'min-h-[38px]'
                } px-2.5 border-b border-[#365B43]/70 flex items-center justify-between gap-1`}
              >
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <Music size={12} className="text-[#F3C454] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold truncate text-slate-800 dark:text-[#FDE68A]">
                      Audio &amp; Speech
                    </div>
                    <div className="text-[9px] text-slate-600 dark:text-[#9CB0A3] truncate">
                      {audioItems.length} audio
                      {allSpeechClips.length > 0
                        ? ` · ${allSpeechClips.length} speech`
                        : activeCharacter?.dialogueText
                        ? ' · Voice'
                        : ''}
                    </div>
                  </div>
                </div>
                {onToggleAudioScrub && (
                  <button
                    type="button"
                    onClick={onToggleAudioScrub}
                    title={
                      audioScrubEnabled
                        ? 'Audio Scrubbing ON — Hear syllables while scrubbing playhead (click to mute)'
                        : 'Audio Scrubbing OFF — Click to hear audio grains while scrubbing'
                    }
                    className={`p-1 rounded border transition-colors shrink-0 ${
                      audioScrubEnabled
                        ? 'bg-[#2B210E] border-[#F3C454]/70 text-[#F3C454] hover:border-[#F3C454]'
                        : 'bg-[#0B1710] border-[#365B43]/60 text-[#6F8777] hover:text-white'
                    }`}
                  >
                    {audioScrubEnabled ? <Volume2 size={11} /> : <VolumeX size={11} />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleTrackCategory('audio')}
                  title="Hide Audio & Speech row"
                  className="p-1 rounded text-[#9CB0A3] hover:text-white hover:bg-black/30 shrink-0"
                >
                  <Eye size={11} />
                </button>
              </div>
            )}

            {/* 2. Character Motion & Pose Label */}
            {visibleTracks.character !== false && (
              <div className="flex-1 min-h-[44px] px-2.5 border-b border-[#365B43]/70 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <User size={12} className="text-[#2BB673] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold truncate text-slate-800 dark:text-[#86EFAC]">
                      {characterTargetItem?.name ?? 'Character Motion'}
                    </div>
                    <div className="text-[9px] text-slate-600 dark:text-[#9CB0A3] truncate">
                      {activeLayer && !activeLayer.isBase ? `${activeLayer.name} · ` : ''}
                      {motionSpans.length} clips · {activeLayerKeyframes.length} keys
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleTrackCategory('character')}
                  title="Hide Character row"
                  className="p-1 rounded text-[#9CB0A3] hover:text-white hover:bg-black/30 shrink-0"
                >
                  <Eye size={11} />
                </button>
              </div>
            )}

            {/* 2B. Emotions & Facial Expressions Label */}
            {visibleTracks.emotions !== false && (
              <div className="flex-1 min-h-[38px] px-2.5 border-b border-[#365B43]/70 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <Smile size={12} className="text-[#F472B6] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold truncate text-slate-800 dark:text-[#F9A8D4]">
                      Emotions
                    </div>
                    <div className="text-[9px] text-slate-500 dark:text-[#9CB0A3] truncate">
                      {emotionKeyframes.length} emotion key{emotionKeyframes.length === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
                {characterTargetItem && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = clampNum(Math.round(playhead * 1000) / 1000, 0, 1);
                      const expId = characterTargetItem.expressionId ?? 'neutral';
                      const nearIdx = activeLayerKeyframes.findIndex(
                        (k) =>
                          (k.kind === 'face' || Boolean(k.expressionId) || Boolean(k.faceParams)) &&
                          Math.abs(k.time - t) < 0.02
                      );
                      const nextKf: StorySceneKeyframe = {
                        id: nearIdx >= 0 ? activeLayerKeyframes[nearIdx].id : `kf_${uid()}`,
                        time: t,
                        kind: 'face',
                        curvePreset: 'smooth',
                        position: [0, 0, 0],
                        rotationDeg: [0, 0, 0],
                        scale: [1, 1, 1],
                        expressionId: expId,
                        faceParams: characterTargetItem.faceParams,
                        faceHeadPose: characterTargetItem.faceHeadPose,
                      };
                      const nextKfs =
                        nearIdx >= 0
                          ? activeLayerKeyframes.map((k, idx) => (idx === nearIdx ? nextKf : k))
                          : [...activeLayerKeyframes, nextKf].sort((a, b) => a.time - b.time);
                      onUpdateLayerKeyframes(characterTargetItem.id, activeLayer?.id ?? 'layer_base', nextKfs);
                    }}
                    title="Add Emotion Key at current playhead"
                    className="px-1.5 py-0.5 rounded bg-[#2E1324] border border-[#F472B6]/70 text-[#F9A8D4] hover:border-[#F3C454] text-[9px] font-black shrink-0"
                  >
                    + Key
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleToggleTrackCategory('emotions')}
                  title="Hide Emotions row"
                  className="p-1 rounded text-[#9CB0A3] hover:text-white hover:bg-black/30 shrink-0"
                >
                  <Eye size={11} />
                </button>
              </div>
            )}

            {/* 3. Prop / Object Keyframes Label */}
            {visibleTracks.prop !== false && (
              <div className="flex-1 min-h-[38px] px-2.5 border-b border-[#365B43]/70 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <Package size={12} className="text-[#A78BFA] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold truncate text-slate-800 dark:text-[#DDD6FE]">
                      {propTargetItem?.name ?? (propItems.length > 0 ? 'Props & Objects' : 'Props (Empty)')}
                    </div>
                    <div className="text-[9px] text-slate-600 dark:text-[#9CB0A3] truncate">
                      {propItems.length} prop{propItems.length === 1 ? '' : 's'} · {propKeyframes.length} keys
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleTrackCategory('prop')}
                  title="Hide Prop row"
                  className="p-1 rounded text-[#9CB0A3] hover:text-white hover:bg-black/30 shrink-0"
                >
                  <Eye size={11} />
                </button>
              </div>
            )}

            {/* 4. Camera & Look Label + Live Camera Dropdown */}
            {visibleTracks.camLook !== false && (
              <div className="flex-1 min-h-[54px] px-2.5 py-1.5 flex flex-col justify-center gap-1 border-t border-[#365B43]/35">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Camera size={12} className="text-[#38BDF8] shrink-0" />
                    <span className="text-[11px] font-extrabold truncate text-slate-800 dark:text-[#7DD3FC]">
                      Cam &amp; Look
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAddCameraLookCue('camera')}
                      {...hoverBind('tlCameraKey')}
                      title={
                        showTips
                          ? undefined
                          : cameraPoseDirty
                          ? 'Save moved camera view as key at playhead'
                          : 'Key active camera view at playhead'
                      }
                      className={`relative p-1 rounded border transition-colors ${
                        cameraPoseDirty
                          ? 'bg-[#3C2C0E] border-[#F3C454] text-[#F3C454] shadow-[0_0_8px_rgba(243,196,84,0.45)]'
                          : 'bg-[#0B1710] border-[#365B43] text-[#38BDF8] hover:border-[#38BDF8]'
                      }`}
                    >
                      <Camera size={10} />
                      {cameraPoseDirty && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[#F3C454]"
                        />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddCameraLookCue('look')}
                      {...hoverBind('tlLookCue')}
                      title={showTips ? undefined : 'Add Look/Mood Cue at Playhead'}
                      className="p-1 rounded bg-[#0B1710] border border-[#365B43] text-[#F3C454] hover:border-[#F3C454]"
                    >
                      <Sun size={10} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleTrackCategory('camLook')}
                      title="Hide Cam & Look row"
                      className="p-1 rounded text-[#9CB0A3] hover:text-white hover:bg-black/30"
                    >
                      <Eye size={11} />
                    </button>
                  </div>
                </div>
                <select
                  aria-label="Active Live Camera"
                  value={sceneState.activeCameraId}
                  onPointerDown={(e) => e.stopPropagation()}
                  onChange={(e) => onSelectActiveCamera?.(e.target.value)}
                  {...hoverBind('tlCameraSelect')}
                  className={`relative z-20 w-full h-5 px-1.5 rounded-md border text-[9px] font-black truncate focus:outline-none cursor-pointer transition-colors ${
                    sceneState.activeCameraId !== 'studio'
                      ? 'bg-[#0F2636] border-[#38BDF8]/80 text-[#E0F2FE]'
                      : 'bg-[#E6F0E4] dark:bg-[#0B1710] border-[#365B43] text-slate-700 dark:text-[#9CB0A3]'
                  }`}
                >
                  <option value="studio">Studio Orbit (Free)</option>
                  {sceneState.cameras.map((cam) => (
                    <option key={cam.id} value={cam.id}>
                      ● {cam.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Empty State when all tracks hidden */}
            {visibleTrackCount === 0 && (
              <div className="flex-1 flex flex-col items-center justify-center p-3 text-center text-[#9CB0A3]">
                <Layers size={18} className="text-[#365B43] mb-1" />
                <span className="text-[10px] font-bold">Tracks Hidden</span>
              </div>
            )}
          </div>

        {/* Scrollable Zoomed Track Canvas */}
        <div
          ref={scrollWrapRef}
          className="flex-1 min-w-0 overflow-x-auto overflow-y-hidden maker-scroll relative"
        >
          <div
            style={{ width: `${zoom * 100}%` }}
            className="h-full flex flex-col relative min-w-full"
          >
            {/* TIME RULER + STORY BEATS */}
            <div
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                dragActionRef.current = { mode: 'scrub' };
                onScrub(getNormFromTrackEl(e.currentTarget, e.clientX));
              }}
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || e.buttons !== 1) return;
                if (act.mode === 'scrub') {
                  onScrub(getNormFromTrackEl(e.currentTarget, e.clientX));
                } else if (act.mode === 'beat') {
                  if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                  if (act.moved) {
                    onMoveBeat(
                      act.beatId,
                      getNormFromTrackEl(e.currentTarget, e.clientX)
                    );
                  }
                }
              }}
              onPointerUp={(e) => {
                const act = dragActionRef.current;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (act?.mode === 'beat' && !act.moved) {
                  const b = beats.find((x) => x.id === act.beatId);
                  if (b) {
                    onJumpToBeat(b);
                    const beatTarget: TimelineSelectableTarget = { kind: 'beat', beatId: b.id };
                    setMultiSelection([beatTarget]);
                    onSelectTimelineTarget(beatTarget);
                  }
                }
                dragActionRef.current = null;
              }}
              className="h-7 shrink-0 bg-[#C7DAC3] dark:bg-[#0B1710] border-b border-[#365B43] relative cursor-ew-resize select-none touch-none"
            >
              {rulerTicks.map((t, i) => (
                <div
                  key={i}
                  style={{ left: `${t.norm * 100}%` }}
                  className="absolute top-0 bottom-0 pointer-events-none"
                >
                  <div
                    className={`w-px ${
                      t.major ? 'h-3 bg-[#365B43]' : 'h-2 bg-[#365B43]/60'
                    }`}
                  />
                  {i < rulerTicks.length && (
                    <span className="absolute top-3 left-1 text-[9px] font-mono tabular-nums text-slate-700 dark:text-[#9CB0A3] whitespace-nowrap">
                      {t.label}
                    </span>
                  )}
                </div>
              ))}

              {/* Story Beat Markers on Ruler */}
              {beats.map((beat) => {
                const isSel =
                  modifyContext?.kind === 'beat' && modifyContext.beatId === beat.id;
                return (
                  <div
                    key={beat.id}
                    style={{ left: `${beat.time * 100}%` }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      dragActionRef.current = {
                        mode: 'beat',
                        beatId: beat.id,
                        startX: e.clientX,
                        moved: false,
                      };
                    }}
                    title={`Beat: ${beat.name} — Click to jump, drag to move`}
                    className={`absolute top-0.5 -translate-x-1/2 px-1.5 py-0.5 rounded text-[9px] font-black inline-flex items-center gap-0.5 cursor-pointer z-20 border ${
                      isSel
                        ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                        : 'bg-[#173323] text-[#6EE7B7] border-[#2BB673]'
                    }`}
                  >
                    <Flag size={8} />
                    <span className="max-w-[72px] truncate">{beat.name}</span>
                  </div>
                );
              })}
            </div>

            {/* MARQUEE-SELECTABLE TRACKS WRAPPER (AUDIO + MOTION + CAM/LOOK) */}
            <div
              ref={tracksCanvasRef}
              onPointerDown={(e) => {
                if (e.button !== 0 || dragActionRef.current) return;
                const container = tracksCanvasRef.current;
                if (!container) return;
                const rect = container.getBoundingClientRect();
                const x = clampNum(e.clientX - rect.left, 0, rect.width);
                const y = clampNum(e.clientY - rect.top, 0, rect.height);
                const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                const speechEl = (e.target as HTMLElement | null)?.closest?.(
                  '[data-tl-kind="speechClip"]'
                ) as HTMLElement | null;
                const clickedSpeechTarget: TimelineSelectableTarget | null =
                  speechEl?.dataset.tlCharId && speechEl?.dataset.tlClipId
                    ? {
                        kind: 'speechClip',
                        charId: speechEl.dataset.tlCharId,
                        clipId: speechEl.dataset.tlClipId,
                      }
                    : null;
                container.setPointerCapture(e.pointerId);
                setMarquee({
                  startX: x,
                  startY: y,
                  curX: x,
                  curY: y,
                  additive,
                  baseSelection: additive ? effectiveSelection : [],
                  clickedSpeechTarget,
                });
              }}
              onPointerMove={(e) => {
                if (!marquee || e.buttons !== 1) return;
                const container = tracksCanvasRef.current;
                if (!container) return;
                const rect = container.getBoundingClientRect();
                const curX = clampNum(e.clientX - rect.left, 0, rect.width);
                const curY = clampNum(e.clientY - rect.top, 0, rect.height);
                setMarquee((prev) => (prev ? { ...prev, curX, curY } : null));
                const left = Math.min(marquee.startX, curX);
                const right = Math.max(marquee.startX, curX);
                const top = Math.min(marquee.startY, curY);
                const bottom = Math.max(marquee.startY, curY);
                if (right - left >= 4 || bottom - top >= 4) {
                  const hits = computeMarqueeHits(left, top, right, bottom);
                  const merged = marquee.additive
                    ? dedupeTimelineTargets([...marquee.baseSelection, ...hits])
                    : hits;
                  setMultiSelection(merged);
                }
              }}
              onPointerUp={(e) => {
                if (!marquee) return;
                const container = tracksCanvasRef.current;
                if (container?.hasPointerCapture(e.pointerId)) {
                  container.releasePointerCapture(e.pointerId);
                }
                const left = Math.min(marquee.startX, marquee.curX);
                const right = Math.max(marquee.startX, marquee.curX);
                const top = Math.min(marquee.startY, marquee.curY);
                const bottom = Math.max(marquee.startY, marquee.curY);
                if (right - left < 4 && bottom - top < 4) {
                  if (marquee.clickedSpeechTarget) {
                    selectOrToggleTarget(marquee.clickedSpeechTarget, marquee.additive);
                  } else if (!marquee.additive) {
                    setMultiSelection([]);
                    onSelectTimelineTarget(null);
                  }
                } else {
                  const hits = computeMarqueeHits(left, top, right, bottom);
                  const merged = marquee.additive
                    ? dedupeTimelineTargets([...marquee.baseSelection, ...hits])
                    : hits;
                  setMultiSelection(merged);
                  onSelectTimelineTarget(merged[0] ?? null);
                }
                setMarquee(null);
              }}
              className="flex-1 flex flex-col relative min-h-0"
            >
            {/* TRACK 1: AUDIO & SPEECH */}
            {visibleTracks.audio !== false && (
            <div
              data-story-audio-track="true"
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || e.buttons !== 1) return;
                const trackEl = e.currentTarget;
                const rect = trackEl.getBoundingClientRect();
                if (rect.width <= 0) return;
                if (act.mode === 'batchMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                  onBatchMoveTimelineTargets(act.origins, dxNorm);
                } else if (act.mode === 'audioMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  onUpdateSceneItem(act.itemId, {
                    clipStart: clampNum(act.origStart + dxNorm, 0, 1 - act.clipDuration),
                  });
                } else if (act.mode === 'audioTrimLeft') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  const delta = clampNum(dxNorm, -act.origStart, act.origDur - 0.04);
                  onUpdateSceneItem(act.itemId, {
                    clipStart: act.origStart + delta,
                    clipDuration: Math.max(0.04, act.origDur - delta),
                    clipTrimStart: clampNum(act.origTrimStart + delta, 0, 0.85),
                  });
                } else if (act.mode === 'audioTrimRight') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  onUpdateSceneItem(act.itemId, {
                    clipDuration: clampNum(act.origDur + dxNorm, 0.04, 1 - act.origStart),
                  });
                } else if (act.mode === 'speechClipMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  const nextStart = clampNum(act.origStart + dxNorm, 0, Math.max(0, 1 - act.durNorm));
                  onMoveSpeechClip?.(act.charId, act.clipId, nextStart);
                } else if (act.mode === 'speechWordEdge') {
                  const pointerNorm = clampNum((e.clientX - rect.left) / rect.width, 0, 1);
                  const nextLocalSec = (pointerNorm - act.clipStartNorm) * durationSec;
                  const nextWords = resizeSpeechWordEdge(
                    act.origWords,
                    act.wordId,
                    act.edge,
                    nextLocalSec,
                    act.clipDurSec
                  );
                  onUpdateSpeechClipWords?.(act.charId, act.clipId, nextWords);
                  // Scrub playhead gently to the dragged word edge for instant visual & audio feedback
                  onScrub(clampNum(act.clipStartNorm + clampNum(nextLocalSec, 0, act.clipDurSec) / durationSec, 0, 1));
                } else if (act.mode === 'speechPhonemeDivider') {
                  const dxPx = e.clientX - act.startX;
                  const deltaFrac = dxPx / Math.max(16, act.wordWidthPx);
                  const deltaWeight = deltaFrac * act.totalWordWeight;
                  const nextWords = resizePhonemeChipDivider(
                    act.origWords,
                    act.wordId,
                    act.leftChipIndex,
                    act.origLeftWeight,
                    act.origRightWeight,
                    deltaWeight
                  );
                  onUpdateSpeechClipWords?.(act.charId, act.clipId, nextWords);
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                dragActionRef.current = null;
              }}
              className={`flex-1 ${
                allSpeechClips.length > 0 ? 'min-h-[92px]' : 'min-h-[38px]'
              } bg-[#D1E2CE]/65 dark:bg-[#0B1710] border-b border-[#365B43]/70 relative select-none touch-none`}
            >
              {/* Multi-Clip Voice Audio (with Real Waveform) + Draggable Word & Phoneme/Viseme Breakdown */}
              {allSpeechClips.map(({ charId, charName, clip }) => {
                const startNorm = clampNum(clip.startTimeNorm, 0, 0.98);
                const clipDurSec = Math.max(0.25, clip.durationSec);
                const durNorm = clampNum(clipDurSec / durationSec, 0.04, 1 - startNorm);
                const speechTarget: TimelineSelectableTarget = {
                  kind: 'speechClip',
                  charId,
                  clipId: clip.id,
                };
                const isSpeechSel = isTargetSelected(speechTarget);
                const selectedVisemeCtx =
                  modifyContext?.kind === 'viseme' && modifyContext.speechClipId === clip.id
                    ? modifyContext
                    : null;
                const realPeaks = clip.audioClipId ? waveformPeaksMap[clip.audioClipId] : undefined;

                return (
                  <div
                    key={clip.id}
                    data-tl-selectable="true"
                    data-tl-kind="speechClip"
                    data-tl-char-id={charId}
                    data-tl-clip-id={clip.id}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setPhonemeInsertMenu(null);
                      setPhonemeChipMenu(null);
                      if (!isTargetSelected(speechTarget)) {
                        setMultiSelection([speechTarget]);
                        onSelectTimelineTarget(speechTarget);
                      }
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: speechTarget,
                      });
                    }}
                    style={{
                      left: `${startNorm * 100}%`,
                      width: `${Math.max(4, durNorm * 100)}%`,
                    }}
                    className={`absolute top-1 bottom-1 rounded-lg bg-[#0E2419]/90 overflow-hidden flex flex-col z-10 transition-shadow ${
                      isSpeechSel
                        ? 'border-2 border-[#F3C454] ring-2 ring-[#F3C454]/40 shadow-[0_0_12px_rgba(243,196,84,0.3)]'
                        : 'border border-[#2BB673]/80 shadow-sm hover:border-[#6EE7B7]'
                    }`}
                  >
                    {/* Top Lane: Draggable Voice Audio Bar + Full-Width Time-Aligned Waveform */}
                    <div
                      onPointerDown={(e) => {
                        if (e.button === 2) return;
                        e.stopPropagation();
                        const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                        const nextSel = selectOrToggleTarget(speechTarget, additive);
                        if (additive) return;
                        (e.currentTarget.parentElement?.parentElement as HTMLElement)?.setPointerCapture(
                          e.pointerId
                        );
                        if (nextSel.length > 1) {
                          dragActionRef.current = {
                            mode: 'batchMove',
                            origins: collectBatchMoveOrigins(nextSel),
                            startX: e.clientX,
                            moved: false,
                          };
                        } else {
                          dragActionRef.current = {
                            mode: 'speechClipMove',
                            charId,
                            clipId: clip.id,
                            origStart: startNorm,
                            durNorm,
                            startX: e.clientX,
                          };
                        }
                      }}
                      title={`${charName} · ${clip.name} (${clipDurSec.toFixed(1)}s) — Click to select · Drag header to move · Del to remove`}
                      className={`relative h-8 px-1.5 border-b flex items-center gap-1 cursor-grab active:cursor-grabbing shrink-0 overflow-hidden ${
                        isSpeechSel
                          ? 'bg-[#262010]/95 border-[#F3C454]/70'
                          : 'bg-[#122D1E]/95 border-[#2BB673]/45'
                      }`}
                    >
                      {/* Real Audio Waveform spanning 0..100% aligned 1:1 with words & phonemes below */}
                      {clip.audioClipId && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 inset-y-[2px] flex items-center gap-px pointer-events-none opacity-65 px-[1px]"
                        >
                          {(realPeaks ?? WAVEFORM_BARS.map((v) => v / 100)).map((amp, i) => {
                            const hPct = Math.round(clampNum(amp, 0.08, 1) * 92);
                            const isHot = amp > 0.72;
                            return (
                              <span
                                key={i}
                                style={{ height: `${hPct}%` }}
                                className={`flex-1 min-w-[1px] rounded-full ${
                                  isHot ? 'bg-[#F3C454]/90' : 'bg-[#2BB673]/75'
                                }`}
                              />
                            );
                          })}
                        </div>
                      )}

                      <div className="relative z-10 flex items-center gap-1 min-w-0 flex-1 bg-gradient-to-r from-[#0B1B12]/80 via-[#0B1B12]/45 to-transparent pr-2 py-0.5 rounded">
                        <Mic size={10} className="text-[#F3C454] shrink-0" />
                        <span className="text-[9.5px] font-black text-[#FDE68A] truncate drop-shadow-sm">
                          {charName}
                        </span>
                        <span className="text-[9px] font-bold text-[#DCE8DC]/85 truncate">
                          · {clip.name}
                        </span>
                      </div>

                      <div className="relative z-10 flex items-center gap-0.5 shrink-0 bg-[#0B1B12]/75 rounded px-0.5 py-0.5">
                        {onGenerateSpeechClipReactions && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onGenerateSpeechClipReactions(charId, clip.id);
                            }}
                            title="Auto-generate facial expressions (brow/squint/head accents) from vocal cues & loud peaks"
                            className="p-0.5 rounded text-[#F9A8D4] hover:text-[#F3C454] hover:bg-black/30 shrink-0"
                          >
                            <Sparkles size={9.5} />
                          </button>
                        )}
                        {onDeleteSpeechClip && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSpeechClip(charId, clip.id);
                            }}
                            title="Remove voice & phoneme clip from timeline"
                            className="p-0.5 rounded text-[#9CB0A3] hover:text-rose-400 hover:bg-black/30 shrink-0"
                          >
                            <Trash2 size={9.5} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Bottom Lane: Faint Dialogue Words (with Draggable Edges) + Solid Clickable Phoneme Chips (with Draggable Dividers) */}
                    <div className="relative flex-1 min-h-[46px] bg-[#0A1811]/95 overflow-hidden">
                      {clip.words.length === 0 ? (
                        <div className="h-full px-2 flex items-center text-[9px] text-[#9CB0A3] italic truncate">
                          Voice audio only (transcribe &amp; insert phonemes for lip-sync)
                        </div>
                      ) : (
                        clip.words.map((word) => {
                          const wStartPct = clampNum((word.start / clipDurSec) * 100, 0, 100);
                          const wEndPct = clampNum((word.end / clipDurSec) * 100, wStartPct + 1, 100);
                          const wWidthPct = Math.max(1.5, wEndPct - wStartPct);
                          const chips =
                            word.chips.length > 0
                              ? word.chips
                              : [{ id: `${word.id}_rest`, phoneme: 'rest', weight: 1 }];
                          const totalWeight =
                            chips.reduce((sum, c) => sum + (c.weight ?? 1), 0) || 1;
                          let weightCursor = 0;

                          return (
                            <div
                              key={word.id}
                              style={{
                                left: `${wStartPct}%`,
                                width: `${wWidthPct}%`,
                              }}
                              className="group/word absolute top-0 bottom-0 border-r border-white/[0.08] flex flex-col px-[2px] py-0.5 overflow-hidden"
                            >
                              {/* Left Draggable Word Edge Handle */}
                              {onUpdateSpeechClipWords && (
                                <div
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    e.stopPropagation();
                                    const trackRow = e.currentTarget.closest(
                                      '[data-story-audio-track="true"]'
                                    ) as HTMLElement | null;
                                    trackRow?.setPointerCapture(e.pointerId);
                                    dragActionRef.current = {
                                      mode: 'speechWordEdge',
                                      charId,
                                      clipId: clip.id,
                                      wordId: word.id,
                                      edge: 'left',
                                      clipStartNorm: startNorm,
                                      clipDurSec,
                                      origWords: clip.words,
                                    };
                                  }}
                                  title={`Drag left edge to re-time "${word.text}" (${word.start.toFixed(2)}s)`}
                                  className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-20 bg-transparent group-hover/word:bg-[#F3C454]/25 hover:!bg-[#F3C454] transition-colors"
                                />
                              )}

                              {/* Faint / Lighter Dialogue Word */}
                              <div
                                title={`${word.text} (${word.start.toFixed(2)}s–${word.end.toFixed(2)}s) — Drag edges to align with waveform`}
                                className="text-[9px] font-medium text-white/55 leading-tight truncate px-1 select-none"
                              >
                                {word.text}
                              </div>

                              {/* Solid / Crisp Clickable Phoneme / Viseme Breakdown with Draggable Dividers */}
                              <div className="flex-1 flex items-stretch mt-0.5 min-h-[19px]">
                                {chips.map((chip, chipIdx) => {
                                  const wgt = chip.weight ?? 1;
                                  const chipStartFrac = weightCursor / totalWeight;
                                  weightCursor += wgt;
                                  const chipEndFrac = weightCursor / totalWeight;
                                  const chipCenterLocalSec =
                                    word.start +
                                    ((chipStartFrac + chipEndFrac) * 0.5) *
                                      Math.max(0.02, word.end - word.start);
                                  const chipCenterNorm = clampNum(
                                    startNorm + chipCenterLocalSec / durationSec,
                                    0,
                                    1
                                  );
                                  const isChipSel =
                                    selectedVisemeCtx?.wordId === word.id &&
                                    selectedVisemeCtx?.chipId === chip.id;
                                  const vLabel =
                                    STORY_VISEME_CHART.find((v) => v.id === chip.phoneme)?.label ??
                                    chip.phoneme;
                                  const nextChip = chips[chipIdx + 1];

                                  return (
                                    <React.Fragment key={chip.id}>
                                      <button
                                        type="button"
                                        style={{ flexGrow: wgt, flexBasis: 0 }}
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setMultiSelection([]);
                                          setPhonemeInsertMenu(null);
                                          setPhonemeChipMenu(null);
                                          onSelectTimelinePhoneme?.(
                                            charId,
                                            clip.id,
                                            word.id,
                                            chip.id,
                                            chip.phoneme,
                                            chipCenterNorm
                                          );
                                        }}
                                        onDoubleClick={(e) => {
                                          if (!onUpdateSpeechClipWords) return;
                                          e.stopPropagation();
                                          setPhonemeInsertMenu(null);
                                          setPhonemeChipMenu(null);
                                          const res = splitSpeechPhonemeChip(
                                            clip.words,
                                            word.id,
                                            chip.id
                                          );
                                          if (!res.newChipId) return;
                                          onUpdateSpeechClipWords(charId, clip.id, res.words);
                                          const newCenterSec =
                                            word.start +
                                            res.centerFrac *
                                              Math.max(0.02, word.end - word.start);
                                          const newCenterNorm = clampNum(
                                            startNorm + newCenterSec / durationSec,
                                            0,
                                            1
                                          );
                                          onSelectTimelinePhoneme?.(
                                            charId,
                                            clip.id,
                                            word.id,
                                            res.newChipId,
                                            chip.phoneme,
                                            newCenterNorm
                                          );
                                        }}
                                        onContextMenu={(e) => {
                                          if (!onUpdateSpeechClipWords) return;
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setPhonemeInsertMenu(null);
                                          setContextMenu(null);
                                          setPhonemeChipMenu({
                                            x: e.clientX,
                                            y: e.clientY,
                                            charId,
                                            clipId: clip.id,
                                            wordId: word.id,
                                            wordText: word.text,
                                            chipId: chip.id,
                                            chipIdx,
                                            chipCount: chips.length,
                                            phoneme: chip.phoneme,
                                            clipStartNorm: startNorm,
                                            wordStart: word.start,
                                            wordEnd: word.end,
                                            origWords: clip.words,
                                          });
                                        }}
                                        title={`Word "${word.text}" · Phoneme ${vLabel}${chip.custom ? ' (custom)' : ''} — Click to sculpt · Double-click to split · Right-click for more`}
                                        className={`min-w-0 px-0.5 rounded-[3px] text-[8.5px] font-black leading-none tracking-tight flex items-center justify-center truncate transition-colors border ${
                                          isChipSel
                                            ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] shadow-sm z-10'
                                            : chip.custom
                                            ? 'bg-[#2BB673]/55 text-white border-[#86EFAC]/80 hover:border-[#F3C454]'
                                            : 'bg-[#193A27] text-white border-[#365B43] hover:bg-[#245238] hover:border-[#F3C454]'
                                        }`}
                                      >
                                        <span className="truncate">
                                          {phonemeShortBadge(chip.phoneme)}
                                        </span>
                                      </button>

                                      {/* Draggable Phoneme Divider Handle + Hover '+' Insert Handle */}
                                      {nextChip && onUpdateSpeechClipWords && (
                                        <div
                                          onPointerDown={(e) => {
                                            if (e.button !== 0) return;
                                            e.stopPropagation();
                                            setPhonemeInsertMenu(null);
                                            setPhonemeChipMenu(null);
                                            const wordBox = e.currentTarget.parentElement;
                                            const trackRow = e.currentTarget.closest(
                                              '[data-story-audio-track="true"]'
                                            ) as HTMLElement | null;
                                            trackRow?.setPointerCapture(e.pointerId);
                                            dragActionRef.current = {
                                              mode: 'speechPhonemeDivider',
                                              charId,
                                              clipId: clip.id,
                                              wordId: word.id,
                                              leftChipIndex: chipIdx,
                                              origLeftWeight: chip.weight ?? 1,
                                              origRightWeight: nextChip.weight ?? 1,
                                              totalWordWeight: totalWeight,
                                              wordWidthPx: Math.max(
                                                18,
                                                wordBox?.getBoundingClientRect().width ?? 48
                                              ),
                                              startX: e.clientX,
                                              origWords: clip.words,
                                            };
                                          }}
                                          title={`Drag to resize ${phonemeShortBadge(chip.phoneme)} / ${phonemeShortBadge(nextChip.phoneme)} · Click + to insert phoneme`}
                                          className="relative w-[5px] -mx-[1.5px] shrink-0 cursor-col-resize z-20 flex items-center justify-center group/pdiv"
                                        >
                                          <span className="w-[1.5px] h-3 rounded-full bg-white/15 group-hover/pdiv:bg-[#F3C454] group-hover/pdiv:h-full transition-all pointer-events-none" />
                                          <button
                                            type="button"
                                            aria-label={`Insert phoneme between ${phonemeShortBadge(chip.phoneme)} and ${phonemeShortBadge(nextChip.phoneme)}`}
                                            onPointerDown={(e) => e.stopPropagation()}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              const r = e.currentTarget.getBoundingClientRect();
                                              setPhonemeChipMenu(null);
                                              setContextMenu(null);
                                              setPhonemeInsertMenu({
                                                x: r.left + r.width * 0.5,
                                                y: r.top,
                                                charId,
                                                clipId: clip.id,
                                                wordId: word.id,
                                                wordText: word.text,
                                                insertIndex: chipIdx + 1,
                                                clipStartNorm: startNorm,
                                                wordStart: word.start,
                                                wordEnd: word.end,
                                                origWords: clip.words,
                                              });
                                            }}
                                            title="Insert breath (·), MBP closure, or phoneme here"
                                            className="absolute top-0 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#0E2419] border border-[#F3C454] text-[#F3C454] hover:bg-[#F3C454] hover:text-[#171C18] flex items-center justify-center opacity-0 group-hover/word:opacity-80 group-hover/pdiv:!opacity-100 hover:!opacity-100 transition-opacity shadow-sm z-30"
                                          >
                                            <Plus size={8} strokeWidth={3} />
                                          </button>
                                        </div>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </div>

                              {/* Right Draggable Word Edge Handle */}
                              {onUpdateSpeechClipWords && (
                                <div
                                  onPointerDown={(e) => {
                                    if (e.button !== 0) return;
                                    e.stopPropagation();
                                    const trackRow = e.currentTarget.closest(
                                      '[data-story-audio-track="true"]'
                                    ) as HTMLElement | null;
                                    trackRow?.setPointerCapture(e.pointerId);
                                    dragActionRef.current = {
                                      mode: 'speechWordEdge',
                                      charId,
                                      clipId: clip.id,
                                      wordId: word.id,
                                      edge: 'right',
                                      clipStartNorm: startNorm,
                                      clipDurSec,
                                      origWords: clip.words,
                                    };
                                  }}
                                  title={`Drag right edge to re-time "${word.text}" (${word.end.toFixed(2)}s)`}
                                  className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-20 bg-transparent group-hover/word:bg-[#F3C454]/25 hover:!bg-[#F3C454] transition-colors"
                                />
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Legacy Active Dialogue Speech Bubble indicator if character has legacy dialogueText without speechClips */}
              {activeCharacter?.dialogueText && allSpeechClips.length === 0 && (() => {
                const startNorm = clampNum(activeCharacter.dialogueStartNorm ?? 0, 0, 0.96);
                const estNorm = clampNum(
                  estimateDialogueDurationSec(activeCharacter.dialogueText) / durationSec,
                  0.04,
                  1 - startNorm
                );
                const durNorm = clampNum(
                  activeCharacter.dialogueDurationNorm ?? estNorm,
                  0.04,
                  1 - startNorm
                );
                return (
                  <div
                    style={{ left: `${startNorm * 100}%`, width: `${Math.max(4, durNorm * 100)}%` }}
                    className="absolute top-1.5 bottom-1.5 rounded-lg border border-dashed border-[#2BB673]/80 bg-[#2BB673]/15 px-2 flex items-center gap-1 pointer-events-none"
                  >
                    <Mic size={10} className="text-[#2BB673] shrink-0" />
                    <span className="text-[9px] font-bold truncate text-[#6EE7B7]">
                      “{activeCharacter.dialogueText}”
                    </span>
                  </div>
                );
              })()}

              {audioItems.map((au) => {
                const auTarget: TimelineSelectableTarget = { kind: 'audioClip', itemId: au.id };
                const isSel = isTargetSelected(auTarget);
                const wPct = Math.min(100 - au.clipStart * 100, au.clipDuration * 100);
                const auPeaks = au.audioClipId ? waveformPeaksMap[au.audioClipId] : undefined;
                return (
                  <div
                    key={au.id}
                    data-tl-selectable="true"
                    data-tl-kind="audioClip"
                    data-tl-item-id={au.id}
                    style={{
                      left: `${au.clipStart * 100}%`,
                      width: `${Math.max(4, wPct)}%`,
                    }}
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      e.stopPropagation();
                      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                      const nextSel = selectOrToggleTarget(auTarget, additive);
                      if (additive) return;
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      if (nextSel.length > 1) {
                        dragActionRef.current = {
                          mode: 'batchMove',
                          origins: collectBatchMoveOrigins(nextSel),
                          startX: e.clientX,
                          moved: false,
                        };
                      } else {
                        dragActionRef.current = {
                          mode: 'audioMove',
                          itemId: au.id,
                          origStart: au.clipStart,
                          clipDuration: au.clipDuration,
                          startX: e.clientX,
                        };
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!isTargetSelected(auTarget)) {
                        setMultiSelection([auTarget]);
                        onSelectTimelineTarget(auTarget);
                      }
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: auTarget,
                      });
                    }}
                    className={`absolute top-1 bottom-1 rounded-lg border-2 flex items-center px-2 gap-1.5 cursor-grab active:cursor-grabbing overflow-hidden ${
                      isSel
                        ? 'bg-[#F3C454]/30 border-[#F3C454] shadow-[0_0_0_1px_rgba(243,196,84,0.45)]'
                        : 'bg-[#F3C454]/18 border-[#D99B26]/80 hover:border-[#F3C454]'
                    }`}
                  >
                    {/* Left Trim Handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectTimelineTarget({ kind: 'audioClip', itemId: au.id });
                        (
                          e.currentTarget.parentElement?.parentElement as HTMLElement
                        )?.setPointerCapture(e.pointerId);
                        dragActionRef.current = {
                          mode: 'audioTrimLeft',
                          itemId: au.id,
                          origStart: au.clipStart,
                          origDur: au.clipDuration,
                          origTrimStart: au.clipTrimStart ?? 0,
                          startX: e.clientX,
                        };
                      }}
                      title="Drag to trim start"
                      className="absolute left-0 top-0 bottom-0 w-1.5 bg-[#F3C454]/60 hover:bg-[#F3C454] cursor-ew-resize"
                    />

                    <span className="text-[9px] font-black text-slate-900 dark:text-[#FFF2C6] truncate z-10 pointer-events-none">
                      {au.name}
                    </span>

                    <div className="flex items-center gap-px flex-1 h-5 opacity-80 pointer-events-none">
                      {(auPeaks ? auPeaks.filter((_, idx) => idx % 2 === 0) : WAVEFORM_BARS.map((v) => v / 100)).map(
                        (amp, i) => (
                          <span
                            key={i}
                            style={{
                              height: `${Math.round(clampNum(amp, 0.1, 1) * Math.max(0.25, au.volume) * 100)}%`,
                            }}
                            className="flex-1 min-w-[1px] rounded-full bg-[#F3C454]"
                          />
                        )
                      )}
                    </div>

                    {/* Right Trim Handle */}
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onSelectTimelineTarget({ kind: 'audioClip', itemId: au.id });
                        (
                          e.currentTarget.parentElement?.parentElement as HTMLElement
                        )?.setPointerCapture(e.pointerId);
                        dragActionRef.current = {
                          mode: 'audioTrimRight',
                          itemId: au.id,
                          origStart: au.clipStart,
                          origDur: au.clipDuration,
                          startX: e.clientX,
                        };
                      }}
                      title="Drag to trim end"
                      className="absolute right-0 top-0 bottom-0 w-1.5 bg-[#F3C454]/60 hover:bg-[#F3C454] cursor-ew-resize"
                    />
                  </div>
                );
              })}
            </div>
            )}

            {/* TRACK 2: CHARACTER MOTION & POSE (CHAIN CLIPS + BLEND ZONES + DIAMOND KEYS) */}
            {visibleTracks.character !== false && (
            <div
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || e.buttons !== 1) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;

                if (act.mode === 'batchMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                  onBatchMoveTimelineTargets(act.origins, dxNorm);
                } else if (act.mode === 'motionMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  let nextStart = clampNum(act.origStart + dxNorm, 0, 1 - act.durationNorm);
                  let nextBlendIn = act.origBlendIn;

                  if (act.isBaseMask && act.otherBaseSpans.length > 0 && !e.altKey) {
                    const snapThresh = Math.min(0.014, 7 / Math.max(120, rect.width));
                    let snapped = false;
                    for (const other of act.otherBaseSpans) {
                      if (
                        nextStart >= other.end - snapThresh * 0.35 &&
                        nextStart <= other.end + snapThresh
                      ) {
                        nextStart = clampNum(other.end, 0, 1 - act.durationNorm);
                        snapped = true;
                        break;
                      }
                    }
                    if (!snapped) {
                      const overlapped = act.otherBaseSpans.find(
                        (other) => nextStart > other.start + 0.002 && nextStart < other.end - 0.002
                      );
                      if (overlapped) {
                        const overlapSec = (overlapped.end - nextStart) * durationSec;
                        const maxClipBlend = Math.min(
                          2.5,
                          Math.max(0.15, act.durationNorm * durationSec * 0.75)
                        );
                        nextBlendIn =
                          Math.round(clampNum(overlapSec, 0.15, maxClipBlend) * 20) / 20;
                      }
                    }
                  }

                  onUpdateMotionStep(act.itemId, act.stepId, {
                    startTime: nextStart,
                    ...(act.isBaseMask ? { blendIn: nextBlendIn } : {}),
                  });
                } else if (act.mode === 'motionBlendIn') {
                  const pointerNorm = clampNum((e.clientX - rect.left) / rect.width, 0, 1);
                  const intoClipNorm = clampNum(
                    pointerNorm - act.startTime,
                    0,
                    act.durationNorm * 0.75
                  );
                  const nextBlendIn =
                    Math.round(clampNum(intoClipNorm * durationSec, 0, 2.5) * 20) / 20;
                  onUpdateMotionStep(act.itemId, act.stepId, {
                    blendIn: nextBlendIn,
                  });
                } else if (act.mode === 'motionStretch') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  const patch = computeStretchedMotionStepPatch({
                    mode: act.stretchMode,
                    edge: act.edge,
                    dxNorm,
                    origStart: act.origStart,
                    origDuration: act.origDuration,
                    origSpeed: act.origSpeed,
                    origLoop: act.origLoop,
                    origSourceDurationSec: act.origSourceDurationSec,
                    origTrimStartSec: act.origTrimStartSec,
                    sceneDurationSec: durationSec,
                  });
                  onUpdateMotionStep(act.itemId, act.stepId, patch);
                } else if (act.mode === 'keyframe') {
                  if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                  if (act.moved) {
                    const nextTime = clampNum(
                      (e.clientX - rect.left) / rect.width,
                      0,
                      1
                    );
                    onMoveKeyframe(act.itemId, act.kfId, nextTime);
                  }
                }
              }}
              onPointerUp={(e) => {
                const act = dragActionRef.current;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                if (act?.mode === 'keyframe' && !act.moved) {
                  const kf = activeLayerKeyframes.find((k) => k.id === act.kfId);
                  if (kf) onScrub(kf.time);
                  onSelectTimelineTarget({
                    kind: 'keyframe',
                    itemId: act.itemId,
                    keyframeId: act.kfId,
                  });
                }
                dragActionRef.current = null;
              }}
              className="flex-1 min-h-[44px] bg-[#DCEAD9] dark:bg-[#09140E] border-b border-[#365B43]/70 relative select-none touch-none"
            >
              {/* Chained Motion Clips */}
              {motionTargetItem &&
                (() => {
                  const hasMaskedOverlays = motionSpans.some(
                    ({ step }) =>
                      step.bodyMask === 'upperBody' ||
                      step.bodyMask === 'armsOnly' ||
                      step.bodyMask === 'headFace'
                  );
                  const maskShortLabel = (m?: StoryAnimLayerMask): string | null => {
                    if (m === 'upperBody') return 'UPPER';
                    if (m === 'armsOnly') return 'ARMS';
                    if (m === 'headFace') return 'HEAD';
                    if (m === 'legsOnly') return 'LEGS';
                    return null;
                  };
                  return motionSpans.map(({ step, startTime, durationNorm }) => {
                    const motionTarget: TimelineSelectableTarget = {
                      kind: 'motionClip',
                      itemId: motionTargetItem.id,
                      stepId: step.id,
                    };
                    const isSel = isTargetSelected(motionTarget);
                    const clipDurSec = Math.max(0.05, durationNorm * durationSec);
                    const blendPct = Math.min(75, Math.max(0, (step.blendIn / clipDurSec) * 100));
                    const isOverlayMask =
                      step.bodyMask === 'upperBody' ||
                      step.bodyMask === 'armsOnly' ||
                      step.bodyMask === 'headFace';
                    const otherBaseSpans = !isOverlayMask
                      ? motionSpans
                          .filter(
                            (m) =>
                              m.step.id !== step.id &&
                              (!m.step.bodyMask ||
                                m.step.bodyMask === 'fullBody' ||
                                m.step.bodyMask === 'legsOnly')
                          )
                          .map((m) => ({
                            start: m.startTime,
                            end: m.startTime + m.durationNorm,
                          }))
                      : [];
                    const badge = maskShortLabel(step.bodyMask);
                    const laneClass = hasMaskedOverlays
                      ? isOverlayMask
                        ? 'top-0.5 h-[18px] z-20'
                        : 'bottom-0.5 h-[19px] z-10'
                      : 'top-1.5 bottom-1.5';
                    const loopMarkers = computeMotionClipLoopMarkers(
                      step,
                      durationNorm,
                      durationSec
                    );
                    const handleColorClass =
                      stretchMode === 'speed'
                        ? 'bg-[#F3C454]/75 hover:bg-[#F3C454]'
                        : stretchMode === 'loop'
                        ? 'bg-[#2BB673]/80 hover:bg-[#4ADE80]'
                        : 'bg-[#38BDF8]/80 hover:bg-[#7DD3FC]';
                    const edgeActionHint =
                      stretchMode === 'speed'
                        ? 'Drag edge to speed-stretch (shorter = faster, longer = slower)'
                        : stretchMode === 'loop'
                        ? 'Drag edge to loop clip across the stretched length'
                        : 'Drag edge to trim or reveal more of the clip without changing speed';
                    const visibleSourceSec = durationNorm * durationSec * Math.max(0.25, step.speed);
                    const isTrimmedShorter =
                      !step.loop &&
                      step.sourceDurationSec !== undefined &&
                      (step.trimStartSec ?? 0) + visibleSourceSec < step.sourceDurationSec - 0.08;
                    const clipHasPuppetOverrides = Boolean(
                      (step.puppetPose && Object.keys(step.puppetPose).length > 0) ||
                      (step.handPoses && Object.keys(step.handPoses).length > 0) ||
                      (step.mixControl?.handPoses && Object.keys(step.mixControl.handPoses).length > 0)
                    );
                    const presetDefault =
                      (step.presetId ? getStoryMotionPresetDefault(step.presetId) : null) ??
                      (step.slot ? getStoryMotionPresetDefault(step.slot) : null);
                    const hasCustomOverrides = clipHasPuppetOverrides || Boolean(presetDefault);
                    return (
                      <div
                        key={step.id}
                        data-tl-selectable="true"
                        data-tl-kind="motionClip"
                        data-tl-item-id={motionTargetItem.id}
                        data-tl-step-id={step.id}
                        style={{
                          left: `${startTime * 100}%`,
                          width: `${Math.max(4, durationNorm * 100)}%`,
                        }}
                        onPointerDown={(e) => {
                          if (e.button === 2) return;
                          e.stopPropagation();
                          const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                          const nextSel = selectOrToggleTarget(motionTarget, additive);
                          if (additive) return;
                          (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                            e.pointerId
                          );
                          if (nextSel.length > 1) {
                            dragActionRef.current = {
                              mode: 'batchMove',
                              origins: collectBatchMoveOrigins(nextSel),
                              startX: e.clientX,
                              moved: false,
                            };
                          } else {
                            dragActionRef.current = {
                              mode: 'motionMove',
                              itemId: motionTargetItem.id,
                              stepId: step.id,
                              origStart: startTime,
                              durationNorm,
                              origBlendIn: step.blendIn,
                              isBaseMask: !isOverlayMask,
                              otherBaseSpans,
                              startX: e.clientX,
                            };
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (!isTargetSelected(motionTarget)) {
                            setMultiSelection([motionTarget]);
                            onSelectTimelineTarget(motionTarget);
                          }
                          setContextMenu({
                            x: e.clientX,
                            y: e.clientY,
                            target: motionTarget,
                          });
                        }}
                        title={`${step.label}${badge ? ` [${badge}]` : ''}${hasCustomOverrides ? ' ★ (Personalized)' : ''} (${step.speed.toFixed(2)}x · Blend ${step.blendIn.toFixed(2)}s${
                          step.loop ? ' · Loop' : isTrimmedShorter ? ' · Trimmed' : ''
                        }) — Drag body to move or overlap · Drag corner dot for blend · ${edgeActionHint}`}
                        className={`absolute ${laneClass} rounded-lg border-2 flex items-center gap-1 px-2 cursor-grab active:cursor-grabbing overflow-hidden ${
                          step.holdPose
                            ? isSel
                              ? 'bg-[#6366F1]/35 border-[#F3C454] shadow-[0_0_0_1px_rgba(243,196,84,0.45)]'
                              : 'bg-[#6366F1]/25 border-[#818CF8]'
                            : isOverlayMask
                            ? isSel
                              ? 'bg-[#0EA5E9]/35 border-[#F3C454] shadow-[0_0_0_1px_rgba(243,196,84,0.45)]'
                              : 'bg-[#0EA5E9]/22 border-[#38BDF8]'
                            : isSel
                            ? 'bg-[#2BB673]/35 border-[#F3C454] shadow-[0_0_0_1px_rgba(243,196,84,0.45)]'
                            : 'bg-[#2BB673]/22 border-[#2BB673]'
                        }`}
                      >
                        {/* Diagonal Smooth Crossfade Zone */}
                        {blendPct > 0.5 && (
                          <div
                            style={{ width: `${blendPct}%` }}
                            className="absolute left-0 top-0 bottom-0 pointer-events-none overflow-hidden"
                          >
                            <svg
                              viewBox="0 0 100 100"
                              preserveAspectRatio="none"
                              className="w-full h-full block"
                            >
                              <polygon points="0,100 100,0 0,0" fill="rgba(243,196,84,0.2)" />
                              <line
                                x1="0"
                                y1="100"
                                x2="100"
                                y2="0"
                                stroke="rgba(243,196,84,0.85)"
                                strokeWidth="2.5"
                                vectorEffect="non-scaling-stroke"
                              />
                            </svg>
                          </div>
                        )}

                        {/* Draggable Corner Blend-In Handle */}
                        <div
                          onPointerDown={(e) => {
                            if (e.button === 2) return;
                            e.stopPropagation();
                            onSelectTimelineTarget(motionTarget);
                            (
                              e.currentTarget.parentElement?.parentElement as HTMLElement
                            )?.setPointerCapture(e.pointerId);
                            dragActionRef.current = {
                              mode: 'motionBlendIn',
                              itemId: motionTargetItem.id,
                              stepId: step.id,
                              startTime,
                              durationNorm,
                              startX: e.clientX,
                            };
                          }}
                          style={{
                            left: blendPct > 2 ? `${blendPct}%` : '7px',
                          }}
                          title={`Transition Blend In: ${step.blendIn.toFixed(2)}s — drag horizontally to adjust speed`}
                          className="absolute top-0.5 -translate-x-1/2 w-2.5 h-2.5 rounded-sm bg-[#F3C454] border border-[#171C18] shadow-sm cursor-ew-resize z-30 opacity-80 hover:opacity-100 hover:scale-110 transition-transform"
                        />

                        {/* Loop Cycle Repeat Markers */}
                        {loopMarkers.map((frac, mIdx) => (
                          <div
                            key={mIdx}
                            style={{ left: `${frac * 100}%` }}
                            className="absolute top-0 bottom-0 w-px border-l border-dashed border-white/45 pointer-events-none"
                          />
                        ))}

                        {/* Left Stretch / Trim Handle */}
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            onSelectTimelineTarget({
                              kind: 'motionClip',
                              itemId: motionTargetItem.id,
                              stepId: step.id,
                            });
                            (
                              e.currentTarget.parentElement?.parentElement as HTMLElement
                            )?.setPointerCapture(e.pointerId);
                            dragActionRef.current = {
                              mode: 'motionStretch',
                              edge: 'left',
                              stretchMode,
                              itemId: motionTargetItem.id,
                              stepId: step.id,
                              origStart: startTime,
                              origDuration: durationNorm,
                              origSpeed: step.speed,
                              origLoop: Boolean(step.loop),
                              origSourceDurationSec: step.sourceDurationSec,
                              origTrimStartSec: step.trimStartSec,
                              startX: e.clientX,
                            };
                          }}
                          title={edgeActionHint}
                          className={`absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize opacity-75 hover:opacity-100 ${handleColorClass}`}
                        />

                        {badge && (
                          <span className="px-1 py-0 rounded bg-black/35 text-[8px] font-black tracking-wider text-[#BAE6FD] shrink-0 pointer-events-none z-10">
                            {badge}
                          </span>
                        )}

                        {hasCustomOverrides && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-[#F3C454] shadow-[0_0_6px_rgba(243,196,84,0.9)] ring-1 ring-[#F3C454]/50 shrink-0 pointer-events-none z-10"
                            title={
                              clipHasPuppetOverrides
                                ? 'Personalized clip: active limb pose / hand overrides applied'
                                : 'Personalized default: saved motion preset defaults applied'
                            }
                          />
                        )}

                        <span className="text-[10px] font-black truncate text-slate-900 dark:text-[#E8F5EC] pointer-events-none z-10">
                          {step.holdPose ? `Hold · ${step.label}` : step.label} ({step.speed.toFixed(1)}x)
                        </span>

                        {step.loop && loopMarkers.length > 0 && (
                          <Repeat
                            size={9}
                            className="shrink-0 text-[#6EE7B7] pointer-events-none z-10"
                          />
                        )}

                        {isTrimmedShorter && (
                          <span className="px-1 rounded bg-[#082032]/70 text-[8px] font-black text-[#7DD3FC] shrink-0 pointer-events-none z-10">
                            +{Math.max(0.1, (step.sourceDurationSec ?? 0) - (step.trimStartSec ?? 0) - visibleSourceSec).toFixed(1)}s
                          </span>
                        )}

                        {/* Right Stretch / Trim Handle */}
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            onSelectTimelineTarget({
                              kind: 'motionClip',
                              itemId: motionTargetItem.id,
                              stepId: step.id,
                            });
                            (
                              e.currentTarget.parentElement?.parentElement as HTMLElement
                            )?.setPointerCapture(e.pointerId);
                            dragActionRef.current = {
                              mode: 'motionStretch',
                              edge: 'right',
                              stretchMode,
                              itemId: motionTargetItem.id,
                              stepId: step.id,
                              origStart: startTime,
                              origDuration: durationNorm,
                              origSpeed: step.speed,
                              origLoop: Boolean(step.loop),
                              origSourceDurationSec: step.sourceDurationSec,
                              origTrimStartSec: step.trimStartSec,
                              startX: e.clientX,
                            };
                          }}
                          title={edgeActionHint}
                          className={`absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize ${handleColorClass}`}
                        />
                      </div>
                    );
                  });
                })()}

              {/* Keyframe Diamond Markers (Transform, Puppet Pose, Face/Viseme) */}
              {motionTargetItem &&
                activeLayerKeyframes.map((kf, idx) => {
                const kfTarget: TimelineSelectableTarget = {
                  kind: 'keyframe',
                  itemId: motionTargetItem.id,
                  keyframeId: kf.id,
                };
                const isSel = isTargetSelected(kfTarget);
                const diamondColor =
                  kf.kind === 'face'
                    ? 'bg-[#EC4899]'
                    : kf.kind === 'pose'
                    ? 'bg-[#2BB673]'
                    : kf.holdPose
                    ? 'bg-[#818CF8]'
                    : 'bg-[#F3C454]';
                return (
                  <div
                    key={kf.id}
                    data-tl-selectable="true"
                    data-tl-kind="keyframe"
                    data-tl-item-id={motionTargetItem.id}
                    data-tl-kf-id={kf.id}
                    style={{ left: `${kf.time * 100}%` }}
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      e.stopPropagation();
                      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                      const nextSel = selectOrToggleTarget(kfTarget, additive);
                      if (additive) return;
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      if (nextSel.length > 1) {
                        dragActionRef.current = {
                          mode: 'batchMove',
                          origins: collectBatchMoveOrigins(nextSel),
                          startX: e.clientX,
                          moved: false,
                        };
                      } else {
                        dragActionRef.current = {
                          mode: 'keyframe',
                          itemId: motionTargetItem.id,
                          kfId: kf.id,
                          startX: e.clientX,
                          moved: false,
                        };
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!isTargetSelected(kfTarget)) {
                        setMultiSelection([kfTarget]);
                        onSelectTimelineTarget(kfTarget);
                      }
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: kfTarget,
                      });
                    }}
                    title={`Key ${idx + 1} (${kf.kind ?? 'transform'}${
                      kf.holdPose ? ' · HOLD' : ''
                    }) — Click to jump, drag to move`}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                  >
                    <span
                      className={`w-3 h-3 rotate-45 rounded-[2px] border-2 transition-transform ${diamondColor} ${
                        isSel
                          ? 'border-white scale-125 shadow-[0_0_8px_#F3C454]'
                          : 'border-[#171C18]'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            )}

            {/* TRACK 2B: EMOTIONS & FACIAL EXPRESSIONS (Labeled Keys + Seamless Blend Spans) */}
            {visibleTracks.emotions !== false && (
              <div className="flex-1 min-h-[38px] border-b border-[#365B43]/70 relative">
                {/* Seamless Blend Spans between consecutive emotion keys */}
                {emotionKeyframes.map((kf, idx) => {
                  const nextKf = emotionKeyframes[idx + 1];
                  if (!nextKf) return null;
                  const spanW = Math.max(0.5, (nextKf.time - kf.time) * 100);
                  return (
                    <div
                      key={`blend_${kf.id}_${nextKf.id}`}
                      style={{
                        left: `${kf.time * 100}%`,
                        width: `${spanW}%`,
                      }}
                      title="Smooth facial blend between emotions"
                      className="absolute top-1/2 -translate-y-1/2 h-3 rounded-full bg-gradient-to-r from-[#F472B6]/45 via-[#C084FC]/35 to-[#F472B6]/45 border border-[#F472B6]/40 pointer-events-none"
                    />
                  );
                })}

                {/* Emotion Diamond Keys + Emotion Name Labels */}
                {characterTargetItem &&
                  emotionKeyframes.map((kf) => {
                    const expLabel =
                      STORY_EXPRESSION_PRESETS.find((e) => e.id === (kf.expressionId ?? 'neutral'))
                        ?.label ??
                      (kf.faceParams ? 'Custom' : 'Neutral');
                    const kfTarget: TimelineSelectableTarget = {
                      kind: 'keyframe',
                      itemId: characterTargetItem.id,
                      keyframeId: kf.id,
                    };
                    const isSel = isTargetSelected(kfTarget);
                    return (
                      <div
                        key={`emo_${kf.id}`}
                        data-tl-selectable="true"
                        data-tl-kind="keyframe"
                        data-tl-item-id={characterTargetItem.id}
                        data-tl-kf-id={kf.id}
                        style={{ left: `${kf.time * 100}%` }}
                        onPointerDown={(e) => {
                          if (e.button === 2) return;
                          e.stopPropagation();
                          const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                          const nextSel = selectOrToggleTarget(kfTarget, additive);
                          if (additive) return;
                          onScrub(kf.time);
                          (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                            e.pointerId
                          );
                          if (nextSel.length > 1) {
                            dragActionRef.current = {
                              mode: 'batchMove',
                              origins: collectBatchMoveOrigins(nextSel),
                              startX: e.clientX,
                              moved: false,
                            };
                          } else {
                            dragActionRef.current = {
                              mode: 'keyframe',
                              itemId: characterTargetItem.id,
                              kfId: kf.id,
                              startX: e.clientX,
                              moved: false,
                            };
                          }
                        }}
                        title={`Emotion: ${expLabel} @ ${(kf.time * sceneState.duration).toFixed(2)}s — Click to jump, drag to move`}
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-2 flex items-center gap-1 cursor-grab active:cursor-grabbing z-20"
                      >
                        <span
                          className={`w-3 h-3 rotate-45 rounded-[2px] border-2 shrink-0 bg-[#F472B6] ${
                            isSel
                              ? 'border-white scale-125 shadow-[0_0_8px_#F3C454]'
                              : 'border-[#171C18]'
                          }`}
                        />
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[9px] font-black leading-none whitespace-nowrap border shadow-sm ${
                            isSel
                              ? 'bg-[#F3C454] text-[#0B1710] border-white'
                              : 'bg-[#2E1324]/95 text-[#F9A8D4] border-[#F472B6]/70'
                          }`}
                        >
                          {expLabel}
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}

            {/* TRACK 3: PROP KEYFRAMES & TRANSFORMS */}
            {visibleTracks.prop !== false && (
              <div
                onPointerMove={(e) => {
                  const act = dragActionRef.current;
                  if (!act || e.buttons !== 1) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width <= 0) return;

                  if (act.mode === 'batchMove') {
                    const dxNorm = (e.clientX - act.startX) / rect.width;
                    if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                    onBatchMoveTimelineTargets(act.origins, dxNorm);
                  } else if (act.mode === 'keyframe') {
                    if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                    if (act.moved) {
                      const nextTime = clampNum(
                        (e.clientX - rect.left) / rect.width,
                        0,
                        1
                      );
                      onMoveKeyframe(act.itemId, act.kfId, nextTime);
                    }
                  }
                }}
                onPointerUp={(e) => {
                  const act = dragActionRef.current;
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  if (act?.mode === 'keyframe' && !act.moved) {
                    const kf = propKeyframes.find((k) => k.id === act.kfId);
                    if (kf) onScrub(kf.time);
                    onSelectTimelineTarget({
                      kind: 'keyframe',
                      itemId: act.itemId,
                      keyframeId: act.kfId,
                    });
                  }
                  dragActionRef.current = null;
                }}
                className="flex-1 min-h-[38px] bg-[#D7E2DC]/60 dark:bg-[#0B1510] border-b border-[#365B43]/70 relative select-none touch-none"
              >
                {propItems.length === 0 ? (
                  <div className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-slate-500 dark:text-[#748C7B] pointer-events-none select-none">
                    No props in scene · Drag props from Assets or Scene tab
                  </div>
                ) : (
                  <>
                    {propKeyframes.length === 0 &&
                      (!propTargetItem?.attachmentKeys ||
                        propTargetItem.attachmentKeys.length === 0) && (
                        <div className="absolute inset-0 flex items-center justify-between px-3 text-[9px] font-bold text-slate-500 dark:text-[#748C7B] pointer-events-none select-none">
                          <span>{propTargetItem?.name ?? 'Prop'}</span>
                          <span className="italic">
                            No keyframes · Click &quot;+ Key&quot; or Attach in Modify panel
                          </span>
                        </div>
                      )}
                    {/* Held-span bars & Attach / Detach markers for the active Prop */}
                    {propTargetItem &&
                      propTargetItem.attachmentKeys &&
                      propTargetItem.attachmentKeys.length > 0 &&
                      (() => {
                        const sortedAtt = [...propTargetItem.attachmentKeys].sort(
                          (a, b) => a.time - b.time
                        );
                        const spans: {
                          key: string;
                          start: number;
                          end: number;
                          label: string;
                        }[] = [];
                        for (let i = 0; i < sortedAtt.length; i++) {
                          const cur = sortedAtt[i];
                          if (!cur.parentItemId) continue;
                          const next = sortedAtt[i + 1];
                          const end = next ? next.time : 1;
                          if (end > cur.time) {
                            const jSpec = STORY_ATTACH_JOINTS.find(
                              (j) => j.id === cur.attachJoint
                            );
                            spans.push({
                              key: `span_${cur.id}`,
                              start: cur.time,
                              end,
                              label: jSpec?.shortLabel ?? 'Held',
                            });
                          }
                        }
                        return (
                          <>
                            {spans.map((sp) => (
                              <div
                                key={sp.key}
                                style={{
                                  left: `${sp.start * 100}%`,
                                  width: `${Math.max(1, (sp.end - sp.start) * 100)}%`,
                                }}
                                title={`Attached (${sp.label}) ${(sp.start * durationSec).toFixed(
                                  2
                                )}s – ${(sp.end * durationSec).toFixed(2)}s`}
                                className="absolute top-1.5 bottom-1.5 rounded-md bg-emerald-500/20 border border-emerald-400/50 pointer-events-none flex items-center px-2 overflow-hidden z-10"
                              >
                                <span className="text-[8.5px] font-black uppercase tracking-wider text-emerald-300/90 truncate">
                                  {sp.label}
                                </span>
                              </div>
                            ))}
                            {sortedAtt.map((ak) => {
                              const isAttach = Boolean(ak.parentItemId);
                              const jSpec = STORY_ATTACH_JOINTS.find(
                                (j) => j.id === ak.attachJoint
                              );
                              return (
                                <button
                                  key={ak.id}
                                  type="button"
                                  style={{ left: `${ak.time * 100}%` }}
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    onScrub(ak.time);
                                  }}
                                  title={
                                    isAttach
                                      ? `Attach (${jSpec?.shortLabel ?? ak.attachJoint}) at ${(
                                          ak.time * durationSec
                                        ).toFixed(2)}s`
                                      : `Detach at ${(ak.time * durationSec).toFixed(2)}s`
                                  }
                                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 flex items-center justify-center shadow-sm transition-transform hover:scale-115 z-30 ${
                                    isAttach
                                      ? 'bg-[#2BB673] border-[#07140C] text-[#07140C]'
                                      : 'bg-[#F3C454] border-[#07140C] text-[#07140C]'
                                  }`}
                                >
                                  {isAttach ? <Link2 size={10} /> : <Unlink size={10} />}
                                </button>
                              );
                            })}
                          </>
                        );
                      })()}
                    {propTargetItem &&
                      propKeyframes.map((kf) => {
                        const kfTarget: TimelineSelectableTarget = {
                          kind: 'keyframe',
                          itemId: propTargetItem.id,
                          keyframeId: kf.id,
                        };
                        const isSel = isTargetSelected(kfTarget);
                        return (
                          <div
                            key={kf.id}
                            data-tl-selectable="true"
                            data-tl-kind="keyframe"
                            data-tl-item-id={propTargetItem.id}
                            data-tl-kf-id={kf.id}
                            style={{ left: `${kf.time * 100}%` }}
                            onPointerDown={(e) => {
                              if (e.button === 2) return;
                              e.stopPropagation();
                              const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                              const nextSel = selectOrToggleTarget(kfTarget, additive);
                              if (additive) return;
                              onScrub(kf.time);
                              (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                                e.pointerId
                              );
                              if (nextSel.length > 1) {
                                dragActionRef.current = {
                                  mode: 'batchMove',
                                  origins: collectBatchMoveOrigins(nextSel),
                                  startX: e.clientX,
                                  moved: false,
                                };
                              } else {
                                dragActionRef.current = {
                                  mode: 'keyframe',
                                  itemId: propTargetItem.id,
                                  kfId: kf.id,
                                  startX: e.clientX,
                                  moved: false,
                                };
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              if (!isTargetSelected(kfTarget)) {
                                setMultiSelection([kfTarget]);
                                onSelectTimelineTarget(kfTarget);
                              }
                              setContextMenu({
                                x: e.clientX,
                                y: e.clientY,
                                target: kfTarget,
                              });
                            }}
                            title={`Prop Keyframe at ${(kf.time * durationSec).toFixed(2)}s (${Math.round(
                              kf.time * durationSec * fps
                            )}f)`}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center cursor-grab active:cursor-grabbing z-20"
                          >
                            <span
                              className={`w-3 h-3 rotate-45 rounded-[2px] border-2 transition-transform bg-[#A78BFA] ${
                                isSel
                                  ? 'border-white scale-125 shadow-[0_0_8px_#A78BFA]'
                                  : 'border-[#171C18]'
                              }`}
                            />
                          </div>
                        );
                      })}
                  </>
                )}
              </div>
            )}

            {/* TRACK 4: CAMERA & LOOK CUES */}
            {visibleTracks.camLook !== false && (
            <div
              onPointerMove={(e) => {
                const act = dragActionRef.current;
                if (!act || e.buttons !== 1) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                if (act.mode === 'batchMove') {
                  const dxNorm = (e.clientX - act.startX) / rect.width;
                  if (Math.abs(e.clientX - act.startX) >= 3) act.moved = true;
                  onBatchMoveTimelineTargets(act.origins, dxNorm);
                } else if (act.mode === 'cue') {
                  onMoveCameraLookCue(
                    act.cueId,
                    getNormFromTrackEl(e.currentTarget, e.clientX)
                  );
                }
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                dragActionRef.current = null;
              }}
              className="flex-1 min-h-[54px] bg-[#D1E2CE]/65 dark:bg-[#0B1710] relative select-none touch-none border-t border-[#365B43]/35"
            >
              {/* Connected Moving / Static camera shot spans between consecutive keys on the same camera */}
              {cameraTimeline.spans.map((span) => {
                const leftPct = span.startTime * 100;
                const widthPct = Math.max(0.8, (span.endTime - span.startTime) * 100);
                return (
                  <div
                    key={span.id}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    className={`pointer-events-none absolute top-2 bottom-2 rounded-lg border flex items-center justify-center px-2 overflow-hidden z-10 ${
                      span.isMoving
                        ? 'bg-[#0C4A6E]/55 border-[#38BDF8]/80 text-[#E0F2FE]'
                        : 'bg-[#102820]/45 border-[#2E503B] text-[#9CB0A3]'
                    }`}
                  >
                    <span className="text-[9px] font-black tracking-wide truncate">
                      {span.cameraName} · {span.isMoving ? 'Moving' : 'Static'}
                    </span>
                  </div>
                );
              })}

              {cues.map((cue) => {
                const cueTarget: TimelineSelectableTarget = {
                  kind: 'cameraLookCue',
                  cueId: cue.id,
                };
                const isSel = isTargetSelected(cueTarget);
                const role =
                  cue.kind === 'camera'
                    ? cameraTimeline.cueRole.get(cue.id) ?? 'static'
                    : null;
                const camDisplayName =
                  cue.kind === 'camera'
                    ? cue.cameraId === 'studio'
                      ? 'Studio Orbit'
                      : sceneState.cameras.find((c) => c.id === cue.cameraId)?.name ??
                        cue.label
                    : cue.label;
                return (
                  <div
                    key={cue.id}
                    data-tl-selectable="true"
                    data-tl-kind="cameraLookCue"
                    data-tl-cue-id={cue.id}
                    style={{ left: `${cue.time * 100}%` }}
                    onPointerDown={(e) => {
                      if (e.button === 2) return;
                      e.stopPropagation();
                      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                      const nextSel = selectOrToggleTarget(cueTarget, additive);
                      if (additive) return;
                      onScrub(cue.time);
                      (e.currentTarget.parentElement as HTMLElement)?.setPointerCapture(
                        e.pointerId
                      );
                      if (nextSel.length > 1) {
                        dragActionRef.current = {
                          mode: 'batchMove',
                          origins: collectBatchMoveOrigins(nextSel),
                          startX: e.clientX,
                          moved: false,
                        };
                      } else {
                        dragActionRef.current = {
                          mode: 'cue',
                          cueId: cue.id,
                          startX: e.clientX,
                        };
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      if (!isTargetSelected(cueTarget)) {
                        setMultiSelection([cueTarget]);
                        onSelectTimelineTarget(cueTarget);
                      }
                      setContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        target: cueTarget,
                      });
                    }}
                    title={
                      cue.kind === 'camera'
                        ? `${camDisplayName} · ${
                            role === 'moving' ? 'Moving Key' : 'Static Shot'
                          }`
                        : cue.label
                    }
                    className={`absolute top-2.5 bottom-2.5 -translate-x-1/2 px-2 rounded-lg border-2 flex items-center gap-1 cursor-grab active:cursor-grabbing z-20 ${
                      isSel
                        ? 'bg-[#F3C454] text-[#171C18] border-[#171C18]'
                        : cue.kind === 'camera'
                        ? role === 'moving'
                          ? 'bg-[#075985] text-[#E0F2FE] border-[#7DD3FC]'
                          : 'bg-[#0F2636] text-[#7DD3FC] border-[#38BDF8]'
                        : 'bg-[#2B210E] text-[#FDE68A] border-[#F3C454]'
                    }`}
                  >
                    {cue.kind === 'camera' ? <Camera size={10} /> : <Sun size={10} />}
                    <span className="text-[9px] font-black whitespace-nowrap">
                      {cue.kind === 'camera'
                        ? `${camDisplayName} · ${role === 'moving' ? 'Moving' : 'Static'}`
                        : cue.label}
                    </span>
                  </div>
                );
              })}
            </div>
            )}

            {/* Empty State when all tracks hidden */}
            {visibleTrackCount === 0 && (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-[#9CB0A3] select-none">
                <Layers size={22} className="text-[#365B43] mb-2" />
                <div className="text-xs font-black uppercase tracking-wider text-[#DCE8DC]">All Timeline Tracks Hidden</div>
                <div className="text-[11px] text-[#9CB0A3] mt-1 mb-3">
                  Click any tab above (Character, Cam/Look, Audio, Prop) or click Show All.
                </div>
                <button
                  type="button"
                  onClick={handleShowAllTracks}
                  className="px-3 py-1 rounded-lg bg-[#2BB673] text-[#0B1710] font-black text-xs hover:bg-[#4ADE80]"
                >
                  Show All Tracks
                </button>
              </div>
            )}

            {/* Marquee Drag-Select Overlay Box */}
            {marquee &&
              (Math.abs(marquee.curX - marquee.startX) >= 4 ||
                Math.abs(marquee.curY - marquee.startY) >= 4) && (
                <div
                  style={{
                    left: Math.min(marquee.startX, marquee.curX),
                    top: Math.min(marquee.startY, marquee.curY),
                    width: Math.abs(marquee.curX - marquee.startX),
                    height: Math.abs(marquee.curY - marquee.startY),
                  }}
                  className="absolute border border-[#F3C454] bg-[#F3C454]/18 rounded-sm pointer-events-none z-40"
                />
              )}
            </div>

            {/* Full-Height Playhead Needle */}
            <div
              style={{ left: `${playhead * 100}%` }}
              className="absolute top-0 bottom-0 w-0.5 bg-[#F3C454] -translate-x-1/2 pointer-events-none z-30"
            >
              <div className="w-3 h-3 rounded-full bg-[#F3C454] border-2 border-[#171C18] -translate-x-[5px] -translate-y-0.5" />
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Lightweight Context Menu for Right-Click on Clips/Keyframes */}
      {contextMenu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setContextMenu(null)} />
          <div
            style={{
              top: Math.min(contextMenu.y, window.innerHeight - 230),
              left: Math.min(contextMenu.x, window.innerWidth - 175),
            }}
            className="fixed z-50 w-44 rounded-xl bg-[#15251B] border-2 border-[#365B43] shadow-xl py-1 text-xs font-bold text-[#DCE8DC]"
          >
            {(contextMenu.target.kind === 'motionClip' ||
              contextMenu.target.kind === 'keyframe') && (
              <button
                type="button"
                onClick={() => {
                  handleActionHoldPose(contextMenu.target);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Pin size={12} className="text-[#F3C454]" />
                <span>Toggle Hold Pose</span>
              </button>
            )}
            {(contextMenu.target.kind === 'motionClip' ||
              contextMenu.target.kind === 'audioClip') && (
              <button
                type="button"
                onClick={() => {
                  handleActionLoop(contextMenu.target);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Repeat size={12} className="text-[#2BB673]" />
                <span>Toggle Loop</span>
              </button>
            )}
            {contextMenu.target.kind === 'speechClip' && onGenerateSpeechClipReactions && (
              <button
                type="button"
                onClick={() => {
                  if (contextMenu.target.kind === 'speechClip') {
                    onGenerateSpeechClipReactions(
                      contextMenu.target.charId,
                      contextMenu.target.clipId
                    );
                  }
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Sparkles size={12} className="text-[#F9A8D4]" />
                <span>Auto-React Face</span>
              </button>
            )}
            {contextMenu.target.kind === 'motionClip' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    handleActionSnapToPrevious(contextMenu.target);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
                >
                  <Sparkles size={12} className="text-[#6EE7B7]" />
                  <span>Snap Seamless to Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleActionSplit(contextMenu.target);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
                >
                  <Scissors size={12} className="text-[#F3C454]" />
                  <span>Split at Playhead</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                const targets =
                  isTargetSelected(contextMenu.target) && effectiveSelection.length > 1
                    ? effectiveSelection
                    : [contextMenu.target];
                handleActionCut(targets);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
            >
              <Scissors size={12} className="text-[#FDA4AF]" />
              <span>
                {isTargetSelected(contextMenu.target) && effectiveSelection.length > 1
                  ? `Cut ${effectiveSelection.length} Selected`
                  : 'Cut (Ctrl+X)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                const targets =
                  isTargetSelected(contextMenu.target) && effectiveSelection.length > 1
                    ? effectiveSelection
                    : [contextMenu.target];
                handleActionCopy(targets);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
            >
              <Copy size={12} />
              <span>
                {isTargetSelected(contextMenu.target) && effectiveSelection.length > 1
                  ? `Copy ${effectiveSelection.length} Selected`
                  : 'Copy (Ctrl+C)'}
              </span>
            </button>
            {clipboardCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  handleActionPaste();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] text-[#6EE7B7] flex items-center gap-2"
              >
                <ClipboardPaste size={12} />
                <span>Paste at Playhead</span>
              </button>
            )}
            {(contextMenu.target.kind === 'motionClip' ||
              contextMenu.target.kind === 'keyframe' ||
              contextMenu.target.kind === 'audioClip') && (
              <button
                type="button"
                onClick={() => {
                  handleActionDuplicate(contextMenu.target);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
              >
                <Copy size={12} />
                <span>Duplicate</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                handleActionDelete(contextMenu.target);
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#3A161A] text-[#F2545B] flex items-center gap-2"
            >
              <Trash2 size={12} />
              <span>
                {isTargetSelected(contextMenu.target) && effectiveSelection.length > 1
                  ? `Delete ${effectiveSelection.length} Selected`
                  : 'Delete (Del)'}
              </span>
            </button>
          </div>
        </>
      )}

      {/* Contextual Quick-Insert Phoneme Popover (from hover '+' handle between chips) */}
      {phonemeInsertMenu && onUpdateSpeechClipWords && (
        <>
          <div
            className="fixed inset-0 z-[70]"
            onClick={() => setPhonemeInsertMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setPhonemeInsertMenu(null);
            }}
          />
          <div
            style={{
              left: Math.min(window.innerWidth - 216, Math.max(8, phonemeInsertMenu.x - 104)),
              top: Math.max(8, phonemeInsertMenu.y - 88),
            }}
            className="fixed z-[71] w-[208px] p-2 rounded-xl bg-[#0D1A12] border-2 border-[#365B43] shadow-2xl space-y-1.5"
          >
            <div className="flex items-center justify-between gap-1 px-0.5 text-[9px] font-black uppercase tracking-wider text-[#F3C454]">
              <span className="truncate">Insert in “{phonemeInsertMenu.wordText}”</span>
              <span className="text-[#9CB0A3] font-mono shrink-0">ESC</span>
            </div>
            <div className="grid grid-cols-5 gap-1">
              {QUICK_INSERT_PHONEMES.map((qp) => (
                <button
                  key={qp.id}
                  type="button"
                  title={qp.label}
                  onClick={() => {
                    const m = phonemeInsertMenu;
                    const res = insertSpeechPhonemeChipAt(
                      m.origWords,
                      m.wordId,
                      m.insertIndex,
                      qp.id
                    );
                    if (res.newChipId) {
                      onUpdateSpeechClipWords(m.charId, m.clipId, res.words);
                      const centerSec =
                        m.wordStart + res.centerFrac * Math.max(0.02, m.wordEnd - m.wordStart);
                      const centerNorm = clampNum(
                        m.clipStartNorm + centerSec / durationSec,
                        0,
                        1
                      );
                      onSelectTimelinePhoneme?.(
                        m.charId,
                        m.clipId,
                        m.wordId,
                        res.newChipId,
                        qp.id,
                        centerNorm
                      );
                    }
                    setPhonemeInsertMenu(null);
                  }}
                  className={`py-1 rounded text-[9px] font-black border transition-colors ${
                    qp.id === 'rest' || qp.id === 'mbp'
                      ? 'bg-[#2BB673]/25 text-[#86EFAC] border-[#2BB673]/70 hover:bg-[#F3C454] hover:text-[#171C18] hover:border-[#171C18]'
                      : 'bg-[#15251B] text-[#DCE8DC] border-[#365B43] hover:bg-[#F3C454] hover:text-[#171C18] hover:border-[#171C18]'
                  }`}
                >
                  {qp.badge}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Right-Click Phoneme Chip Context Menu */}
      {phonemeChipMenu && onUpdateSpeechClipWords && (
        <>
          <div
            className="fixed inset-0 z-[70]"
            onClick={() => setPhonemeChipMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setPhonemeChipMenu(null);
            }}
          />
          <div
            style={{
              left: Math.min(window.innerWidth - 196, Math.max(8, phonemeChipMenu.x)),
              top: Math.min(window.innerHeight - 168, Math.max(8, phonemeChipMenu.y)),
            }}
            className="fixed z-[71] w-[188px] py-1 rounded-xl bg-[#0D1A12] border-2 border-[#365B43] shadow-2xl text-[11px] font-bold text-[#DCE8DC]"
          >
            <div className="px-3 py-1 text-[9px] font-black uppercase tracking-wider text-[#F3C454] border-b border-[#365B43]/60 truncate">
              “{phonemeChipMenu.wordText}” · {phonemeShortBadge(phonemeChipMenu.phoneme)}
            </div>
            <button
              type="button"
              onClick={() => {
                const m = phonemeChipMenu;
                const res = splitSpeechPhonemeChip(m.origWords, m.wordId, m.chipId);
                if (res.newChipId) {
                  onUpdateSpeechClipWords(m.charId, m.clipId, res.words);
                  const centerSec =
                    m.wordStart + res.centerFrac * Math.max(0.02, m.wordEnd - m.wordStart);
                  onSelectTimelinePhoneme?.(
                    m.charId,
                    m.clipId,
                    m.wordId,
                    res.newChipId,
                    m.phoneme,
                    clampNum(m.clipStartNorm + centerSec / durationSec, 0, 1)
                  );
                }
                setPhonemeChipMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
            >
              <Scissors size={12} className="text-[#F3C454]" />
              <span>Split Phoneme</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const m = phonemeChipMenu;
                const res = insertSpeechPhonemeChipAt(
                  m.origWords,
                  m.wordId,
                  m.chipIdx + 1,
                  'rest'
                );
                if (res.newChipId) {
                  onUpdateSpeechClipWords(m.charId, m.clipId, res.words);
                  const centerSec =
                    m.wordStart + res.centerFrac * Math.max(0.02, m.wordEnd - m.wordStart);
                  onSelectTimelinePhoneme?.(
                    m.charId,
                    m.clipId,
                    m.wordId,
                    res.newChipId,
                    'rest',
                    clampNum(m.clipStartNorm + centerSec / durationSec, 0, 1)
                  );
                }
                setPhonemeChipMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
            >
              <Plus size={12} className="text-[#86EFAC]" />
              <span>Insert Rest (·) After</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const m = phonemeChipMenu;
                const res = insertSpeechPhonemeChipAt(
                  m.origWords,
                  m.wordId,
                  m.chipIdx + 1,
                  'mbp'
                );
                if (res.newChipId) {
                  onUpdateSpeechClipWords(m.charId, m.clipId, res.words);
                  const centerSec =
                    m.wordStart + res.centerFrac * Math.max(0.02, m.wordEnd - m.wordStart);
                  onSelectTimelinePhoneme?.(
                    m.charId,
                    m.clipId,
                    m.wordId,
                    res.newChipId,
                    'mbp',
                    clampNum(m.clipStartNorm + centerSec / durationSec, 0, 1)
                  );
                }
                setPhonemeChipMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left hover:bg-[#1E3628] flex items-center gap-2"
            >
              <Plus size={12} className="text-[#86EFAC]" />
              <span>Insert MBP Closure After</span>
            </button>
            {phonemeChipMenu.chipCount > 1 && (
              <button
                type="button"
                onClick={() => {
                  const m = phonemeChipMenu;
                  const res = deleteSpeechPhonemeChip(m.origWords, m.wordId, m.chipId);
                  onUpdateSpeechClipWords(m.charId, m.clipId, res.words);
                  if (res.fallbackChipId && res.fallbackPhoneme) {
                    const midSec = (m.wordStart + m.wordEnd) * 0.5;
                    onSelectTimelinePhoneme?.(
                      m.charId,
                      m.clipId,
                      m.wordId,
                      res.fallbackChipId,
                      res.fallbackPhoneme,
                      clampNum(m.clipStartNorm + midSec / durationSec, 0, 1)
                    );
                  }
                  setPhonemeChipMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[#3A161A] text-[#F2545B] flex items-center gap-2 border-t border-[#365B43]/50"
              >
                <Trash2 size={12} />
                <span>Delete Phoneme</span>
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
};
