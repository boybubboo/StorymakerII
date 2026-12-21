import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioLines,
  Clapperboard,
  Copy,
  Disc3,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  Wind,
  X,
} from 'lucide-react';
import {
  applyAudioScoreToStore,
  buildAudioScoreSnapshot,
} from '../../ai/aiAppliers';
import {
  auditionSynthTakesWithAi,
  runSmartClipCleanupWithAi,
  type PreviewFoleyTake,
} from '../../ai/audioAi';
import { matchOrganicFoleyPreset } from '../../utils/audio/organicFoleyEngine';
import {
  setContextualAiPanelOpen,
  useContextualAiPanelState,
  useRegisterStudioAiBridge,
} from '../../ai/studioBridge';
import { ContextualAiPanel } from '../ai/ContextualAiModal';
import type { MakerStore } from '../../store/useMakerStore';
import type {
  AudioAmbienceCategory,
  AudioAssetKind,
  AudioBeatSignature,
  AudioCategory,
  AudioClipMeta,
  AudioFadeCurve,
  AudioMusicCategory,
  AudioSfxCategory,
  AudioVoiceCategory,
} from '../../types/maker';
import { AudioEngine } from '../../utils/audio/audio';
import {
  audioBufferToWavArrayBuffer,
  detectBpmAndBeats,
  extractWaveformPeaks,
  findNearestZeroCrossing,
  generateBeatGrid,
  generateDownbeatGrid,
  quantizeLoopToMeasures,
  renderEditedAudioToWav,
} from '../../utils/audio/audioDsp';
import { SYNTH_SFX_STARTER_PROMPTS } from '../../utils/audio/audioSynthPatch';
import {
  AUDIO_CLIP_FOCUS_EVENT,
  analyzeUploadedAudio,
  deleteAudioRecord,
  formatAudioDuration,
  getAudioBlobRecord,
  saveAudioMetaOnly,
  saveAudioRecord,
  type AudioClipFocusDetail,
} from '../../utils/audio/audioVault';
import {
  loadSavedVoiceCards,
  removeVoiceCard,
  runActAndRevoice,
  STARTER_VOICE_ARCHETYPES,
  upsertVoiceCard,
  type VoiceCard,
} from '../../utils/audio/voiceCards';
import {
  TTS_LANGUAGE_OPTIONS,
  TTS_VOCAL_BURST_CHIPS,
  TTS_VOICE_OPTIONS,
  type TtsVoiceName,
} from '../../three/animation/voiceDirector';
import { uid } from '../../utils/terrain';
import { useAudioLibrary } from '../../utils/audio/useAudioLibrary';
import { FieldLabel } from '../ui/MakerUI';
import {
  DrawnAudioIcon,
  EMBOSSED_PANEL_CLASS,
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

const AUDIO_BUCKETS: {
  id: AudioAssetKind;
  label: string;
  color: string;
  defaultCategory: AudioCategory;
  defaultLoop: boolean;
  emptyHint: string;
}[] = [
  {
    id: 'voice',
    label: 'Voice',
    color: '#2BB673',
    defaultCategory: 'dialogue',
    defaultLoop: false,
    emptyHint: 'Record dialogue lines, narration, gasps, or animal sounds.',
  },
  {
    id: 'sfx',
    label: 'SFX',
    color: '#38BDF8',
    defaultCategory: 'foley',
    defaultLoop: false,
    emptyHint: 'Import, record, or synthesize footsteps, props, and story foley.',
  },
  {
    id: 'ambience',
    label: 'Ambience',
    color: '#2DD4BF',
    defaultCategory: 'forest',
    defaultLoop: true,
    emptyHint: 'Add looping forest beds, rain, creek water, wind, or hearth crackles.',
  },
  {
    id: 'music',
    label: 'Music',
    color: '#F3C454',
    defaultCategory: 'warm',
    defaultLoop: true,
    emptyHint: 'Import score cues and snap loops tightly to musical bars.',
  },
];

const VOICE_CATEGORIES: { id: AudioVoiceCategory; label: string }[] = [
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'narration', label: 'Narration' },
  { id: 'animal', label: 'Animal' },
  { id: 'reaction', label: 'Laugh / Gasp' },
  { id: 'custom', label: 'Custom' },
];

const SFX_CATEGORIES: { id: AudioSfxCategory; label: string }[] = [
  { id: 'foley', label: 'Props & Foley' },
  { id: 'footsteps', label: 'Footsteps' },
  { id: 'nature', label: 'Nature' },
  { id: 'whimsy', label: 'Whimsy' },
  { id: 'impact', label: 'Impact' },
  { id: 'jump', label: 'Hop / Jump' },
  { id: 'hit', label: 'Hit / Bump' },
  { id: 'pickup', label: 'Chime / Pickup' },
  { id: 'magic', label: 'Sparkle' },
  { id: 'ui', label: 'UI' },
  { id: 'environment', label: 'Environment' },
  { id: 'custom', label: 'Custom' },
];

const AMBIENCE_CATEGORIES: { id: AudioAmbienceCategory; label: string }[] = [
  { id: 'forest', label: 'Forest' },
  { id: 'water', label: 'Water / Creek' },
  { id: 'hearth', label: 'Hearth / Fire' },
  { id: 'weather', label: 'Rain / Wind' },
  { id: 'night', label: 'Night' },
  { id: 'room', label: 'Room Tone' },
  { id: 'custom', label: 'Custom' },
];

const MUSIC_CATEGORIES: { id: AudioMusicCategory; label: string }[] = [
  { id: 'warm', label: 'Warm' },
  { id: 'playful', label: 'Playful' },
  { id: 'calm', label: 'Calm' },
  { id: 'wonder', label: 'Wonder' },
  { id: 'tense', label: 'Tense' },
  { id: 'ending', label: 'Ending' },
  { id: 'adventure', label: 'Adventure' },
  { id: 'battle', label: 'Battle' },
  { id: 'victory', label: 'Victory' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'custom', label: 'Custom' },
];

function categoriesForKind(kind: AudioAssetKind): { id: AudioCategory; label: string }[] {
  if (kind === 'voice') return VOICE_CATEGORIES;
  if (kind === 'ambience') return AMBIENCE_CATEGORIES;
  if (kind === 'music') return MUSIC_CATEGORIES;
  return SFX_CATEGORIES;
}

function colorForKind(kind: AudioAssetKind): string {
  return AUDIO_BUCKETS.find((b) => b.id === kind)?.color ?? '#38BDF8';
}

function labelForKind(kind: AudioAssetKind): string {
  return AUDIO_BUCKETS.find((b) => b.id === kind)?.label ?? 'SFX';
}

interface EditorDraft {
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  speaker: string;
  loop: boolean;
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: AudioFadeCurve;
  loopCrossfadeSec: number;
  volume: number;
  normalize: boolean;
  bpm: number;
  beatOffsetSec: number;
  beatsPerBar: AudioBeatSignature;
  showBeatGrid: boolean;
}

const MiniWaveform: React.FC<{
  peaks?: number[];
  color: string;
  height?: number;
}> = ({ peaks, color, height = 26 }) => {
  const bars = useMemo(() => {
    const src =
      peaks && peaks.length > 0 ? peaks : [0.2, 0.5, 0.8, 0.4, 0.7, 0.3, 0.6, 0.25];
    const target = 28;
    const out: number[] = [];
    for (let i = 0; i < target; i++) {
      const idx = Math.min(src.length - 1, Math.floor((i * src.length) / target));
      out.push(Math.max(0.08, src[idx] ?? 0.2));
    }
    return out;
  }, [peaks]);

  return (
    <svg
      viewBox={`0 0 ${bars.length * 4} ${height}`}
      className="w-full shrink-0 overflow-hidden"
      style={{ height }}
      aria-hidden="true"
    >
      {bars.map((v, i) => {
        const barH = Math.max(2, v * (height - 2));
        const y = (height - barH) / 2;
        return (
          <rect
            key={i}
            x={i * 4 + 0.6}
            y={y}
            width={2.6}
            height={barH}
            rx={1}
            fill={color}
            opacity={0.85}
          />
        );
      })}
    </svg>
  );
};

export const AudioStage: React.FC<{ store: MakerStore }> = ({ store }) => {
  const aiPanelState = useContextualAiPanelState();
  const { clips, loading, restoreStarterLibrary } = useAudioLibrary();

  const [kindFilter, setKindFilter] = useState<AudioAssetKind>('sfx');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [speakerFilter, setSpeakerFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [pendingFocusClip, setPendingFocusClip] = useState<AudioClipMeta | null>(null);
  const [playingCardClipId, setPlayingCardClipId] = useState<string | null>(null);
  const pendingAutoplayClipIdRef = useRef<string | null>(null);

  // Loaded AudioBuffer for waveform & beat analysis
  const [decodedBuffer, setDecodedBuffer] = useState<AudioBuffer | null>(null);
  const [bufferLoading, setBufferLoading] = useState(false);
  const [draft, setDraft] = useState<EditorDraft>({
    name: 'Untitled Clip',
    kind: 'sfx',
    category: 'foley',
    speaker: '',
    loop: false,
    trimStartSec: 0,
    trimEndSec: 1,
    fadeInSec: 0,
    fadeOutSec: 0,
    fadeCurve: 'smooth',
    loopCrossfadeSec: 0,
    volume: 1,
    normalize: false,
    bpm: 120,
    beatOffsetSec: 0,
    beatsPerBar: 4,
    showBeatGrid: false,
  });

  const [beatConfidence, setBeatConfidence] = useState<number | null>(null);
  const [quantizedBarsLabel, setQuantizedBarsLabel] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [scrollFrac, setScrollFrac] = useState<number>(0);
  const [playheadSec, setPlayheadSec] = useState<number>(0);
  const [isAuditioning, setIsAuditioning] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Mic Recording & File Upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const tapTimesRef = useRef<number[]>([]);

  // Waveform interaction
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragHandleRef = useRef<'start' | 'end' | 'playhead' | null>(null);

  // Foley Maker & Cleanup State
  const [showSynthDrawer, setShowSynthDrawer] = useState(false);
  const [synthPrompt, setSynthPrompt] = useState('');
  const [synthRetroMode, setSynthRetroMode] = useState(false);
  const [synthBusy, setSynthBusy] = useState(false);
  const [previewTakes, setPreviewTakes] = useState<PreviewFoleyTake[]>([]);
  const [previewTakesLabel, setPreviewTakesLabel] = useState('');
  const [selectedTakeIndex, setSelectedTakeIndex] = useState<number>(0);
  const [playingTakeIndex, setPlayingTakeIndex] = useState<number | null>(null);
  const takeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const takeCtxRef = useRef<AudioContext | null>(null);
  const [autoCleanOnImport, setAutoCleanOnImport] = useState(true);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupSummary, setCleanupSummary] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Act & Re-Voice + Saved Character Voice Cards (Voice tab only)
  const [voiceCards, setVoiceCards] = useState<VoiceCard[]>(() => loadSavedVoiceCards());
  const [revoiceBaseVoice, setRevoiceBaseVoice] = useState<TtsVoiceName>('Charon');
  const [revoicePersona, setRevoicePersona] = useState<string>(
    STARTER_VOICE_ARCHETYPES[0].personaStyle
  );
  const [revoiceLanguage, setRevoiceLanguage] = useState<string>('en-US');
  const [revoicePreserveActing, setRevoicePreserveActing] = useState<boolean>(true);
  const [revoiceBusy, setRevoiceBusy] = useState<boolean>(false);
  const [revoiceScript, setRevoiceScript] = useState<string>('');
  const [revoiceActingNotes, setRevoiceActingNotes] = useState<string>('');
  const [revoiceSourceClipId, setRevoiceSourceClipId] = useState<string | null>(null);
  const [revoiceResultClipId, setRevoiceResultClipId] = useState<string | null>(null);
  const [revoiceLabel, setRevoiceLabel] = useState<string>('');
  const [savingVoiceCard, setSavingVoiceCard] = useState<boolean>(false);
  const [voiceCardDraftName, setVoiceCardDraftName] = useState<string>('');
  const [activeVoiceCardId, setActiveVoiceCardId] = useState<string | null>(null);
  const revoiceScriptRef = useRef<HTMLTextAreaElement | null>(null);

  useRegisterStudioAiBridge({
    id: 'audio-studio-stage',
    context: 'audio',
    title: 'Sound Studio',
    subtitle: 'Trim voice, foley, ambience & music or synthesize custom SFX patches',
    saveLabel: 'Apply Audio Changes',
    getSnapshot: () => buildAudioScoreSnapshot(store, clips),
    applyResult: (rawData, options) => applyAudioScoreToStore(store, rawData, options),
  });

  const bucketCounts = useMemo(() => {
    const counts: Record<AudioAssetKind, number> = {
      voice: 0,
      sfx: 0,
      ambience: 0,
      music: 0,
    };
    for (const c of clips) {
      counts[c.kind] = (counts[c.kind] ?? 0) + 1;
    }
    return counts;
  }, [clips]);

  const availableSpeakers = useMemo(() => {
    const set = new Set<string>();
    for (const c of clips) {
      if (c.kind === 'voice' && c.speaker?.trim()) {
        set.add(c.speaker.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [clips]);

  const suggestedCharacterNames = useMemo(() => {
    const set = new Set<string>();
    for (const sp of availableSpeakers) set.add(sp);
    for (const item of store.currentProject?.storyScene?.items ?? []) {
      if (item.kind === 'character' && item.name.trim()) {
        set.add(item.name.trim());
      }
    }
    for (const asset of store.customAssets) {
      if (asset.category === 'character' && asset.name.trim()) {
        set.add(asset.name.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [availableSpeakers, store.currentProject?.storyScene?.items, store.customAssets]);

  // Filtered library list strictly for the active bucket
  const filteredClips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clips.filter((c) => {
      if (c.kind !== kindFilter) return false;
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (kindFilter === 'voice' && speakerFilter !== 'all') {
        if ((c.speaker?.trim() || '') !== speakerFilter) return false;
      }
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.category.toLowerCase().includes(q) &&
        !(c.speaker ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [clips, kindFilter, categoryFilter, speakerFilter, searchQuery]);

  const selectedClip = useMemo(() => {
    if (selectedClipId) {
      const exact = clips.find((c) => c.id === selectedClipId);
      if (exact && exact.kind === kindFilter) return exact;
      if (pendingFocusClip && pendingFocusClip.id === selectedClipId) {
        return pendingFocusClip;
      }
    }
    return filteredClips[0] ?? null;
  }, [clips, filteredClips, kindFilter, pendingFocusClip, selectedClipId]);

  // Clear pendingFocusClip once IndexedDB reload includes it
  useEffect(() => {
    if (!pendingFocusClip) return;
    if (clips.some((c) => c.id === pendingFocusClip.id)) {
      setPendingFocusClip(null);
    }
  }, [clips, pendingFocusClip]);

  // Stop preview on unmount
  useEffect(() => {
    return () => {
      AudioEngine.stopChannel('audio_studio_editor', 0.03);
      AudioEngine.stopChannel('audio_studio_card', 0.03);
      try {
        takeSourceRef.current?.stop();
      } catch {
        // already stopped
      }
      takeSourceRef.current = null;
      if (takeCtxRef.current) {
        void takeCtxRef.current.close().catch(() => {});
        takeCtxRef.current = null;
      }
    };
  }, []);

  const showNotice = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  const focusClipInEditor = useCallback(
    (clip: AudioClipMeta, autoplay = true) => {
      setKindFilter(clip.kind);
      setCategoryFilter('all');
      setSpeakerFilter('all');
      setSearchQuery('');
      setPendingFocusClip(clip);
      setSelectedClipId(clip.id);
      if (autoplay) {
        pendingAutoplayClipIdRef.current = clip.id;
      }
      showNotice(
        autoplay
          ? `Loaded "${clip.name}" — ready to test`
          : `Opened "${clip.name}"`
      );
    },
    [showNotice]
  );

  // Listen for sounds created/selected by the AI panel so they immediately appear in the right-hand editor
  useEffect(() => {
    const onFocusClip = (ev: Event) => {
      const detail = (ev as CustomEvent<AudioClipFocusDetail>).detail;
      if (!detail?.clip?.id) return;
      focusClipInEditor(detail.clip, detail.autoplay);
    };
    window.addEventListener(AUDIO_CLIP_FOCUS_EVENT, onFocusClip);
    return () => window.removeEventListener(AUDIO_CLIP_FOCUS_EVENT, onFocusClip);
  }, [focusClipInEditor]);

  useEffect(() => {
    if (!statusMessage) return;
    const t = window.setTimeout(() => setStatusMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusMessage]);

  // Load buffer + draft when selected clip changes
  useEffect(() => {
    if (!selectedClip) {
      setDecodedBuffer(null);
      return;
    }
    let cancelled = false;
    setBufferLoading(true);
    setBeatConfidence(null);
    setQuantizedBarsLabel(null);
    setCleanupSummary(null);
    setZoom(1);
    setScrollFrac(0);
    AudioEngine.stopChannel('audio_studio_editor', 0.03);
    setIsAuditioning(false);

    const baseDur = Math.max(0.05, selectedClip.durationSec || 1);
    setDraft({
      name: selectedClip.name,
      kind: selectedClip.kind,
      category: selectedClip.category,
      speaker: selectedClip.speaker ?? '',
      loop: selectedClip.loop,
      trimStartSec: selectedClip.trimStartSec ?? 0,
      trimEndSec: selectedClip.trimEndSec ?? baseDur,
      fadeInSec: selectedClip.fadeInSec ?? 0,
      fadeOutSec: selectedClip.fadeOutSec ?? 0,
      fadeCurve: selectedClip.fadeCurve ?? 'smooth',
      loopCrossfadeSec: selectedClip.loopCrossfadeSec ?? 0,
      volume: selectedClip.volume ?? 1,
      normalize: false,
      bpm: selectedClip.bpm ?? 120,
      beatOffsetSec: selectedClip.beatOffsetSec ?? 0,
      beatsPerBar: selectedClip.beatsPerBar ?? 4,
      showBeatGrid: selectedClip.kind === 'music',
    });
    setPlayheadSec(selectedClip.trimStartSec ?? 0);

    void AudioEngine.getClipBuffer(selectedClip.id).then(({ buffer }) => {
      if (cancelled) return;
      setDecodedBuffer(buffer);
      setBufferLoading(false);
      if (buffer) {
        const safeStart = Math.min(selectedClip.trimStartSec ?? 0, Math.max(0, buffer.duration - 0.05));
        const safeEnd =
          (selectedClip.trimEndSec ?? 0) > 0.05 && (selectedClip.trimEndSec ?? 0) <= buffer.duration
            ? (selectedClip.trimEndSec as number)
            : buffer.duration;
        setDraft((prev) => ({
          ...prev,
          trimStartSec: Math.min(prev.trimStartSec, Math.max(0, buffer.duration - 0.05)),
          trimEndSec:
            prev.trimEndSec > 0.05 && prev.trimEndSec <= buffer.duration
              ? prev.trimEndSec
              : buffer.duration,
        }));
        if (pendingAutoplayClipIdRef.current === selectedClip.id) {
          pendingAutoplayClipIdRef.current = null;
          AudioEngine.unlock();
          setIsAuditioning(true);
          void AudioEngine.playClip(selectedClip.id, {
            channelKey: 'audio_studio_editor',
            loop: Boolean(selectedClip.loop),
            trimStartSec: safeStart,
            trimEndSec: safeEnd,
            fadeInSec: selectedClip.fadeInSec ?? 0,
            fadeOutSec: selectedClip.fadeOutSec ?? 0,
            fadeCurve: selectedClip.fadeCurve ?? 'smooth',
            volume: selectedClip.volume ?? 1,
            onProgress: (sec) => {
              if (!cancelled) setPlayheadSec(sec);
            },
            onEnded: () => {
              if (!cancelled) setIsAuditioning(false);
            },
          }).then((ok) => {
            if (!ok && !cancelled) setIsAuditioning(false);
          });
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [selectedClip?.id]);

  const categoryChoices = useMemo(() => categoriesForKind(kindFilter), [kindFilter]);

  const bufferDuration = decodedBuffer?.duration ?? selectedClip?.durationSec ?? 1;
  const editedLengthSec = Math.max(0.02, draft.trimEndSec - draft.trimStartSec);

  // Compute beat & downbeat times for overlay (Music only)
  const beatGrid = useMemo(() => {
    if (draft.kind !== 'music' || !draft.showBeatGrid || !draft.bpm || draft.bpm < 30) {
      return { beats: [] as number[], downbeats: [] as number[] };
    }
    return {
      beats: generateBeatGrid(bufferDuration, draft.bpm, draft.beatOffsetSec),
      downbeats: generateDownbeatGrid(
        bufferDuration,
        draft.bpm,
        draft.beatOffsetSec,
        draft.beatsPerBar
      ),
    };
  }, [draft.kind, draft.showBeatGrid, draft.bpm, draft.beatOffsetSec, draft.beatsPerBar, bufferDuration]);

  // Draw High-DPI Waveform + Fades + Trim + Beat/Bar Grid
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(140, Math.round(rect.height));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const isDark = store.theme === 'dark';
    ctx.fillStyle = isDark ? '#0B1710' : '#EBF4E9';
    ctx.fillRect(0, 0, w, h);

    const totalDur = Math.max(0.05, bufferDuration);
    const visibleDur = totalDur / Math.max(1, zoom);
    const viewStart = Math.max(
      0,
      Math.min(totalDur - visibleDur, scrollFrac * (totalDur - visibleDur))
    );
    const viewEnd = Math.min(totalDur, viewStart + visibleDur);
    const timeToX = (t: number) => ((t - viewStart) / Math.max(0.001, viewEnd - viewStart)) * w;

    // Subtle center baseline
    const midY = h * 0.54;
    const waveHalfH = h * 0.37;
    ctx.strokeStyle = isDark ? 'rgba(156, 184, 165, 0.16)' : 'rgba(54, 91, 67, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    // Beat & Bar Gridlines (Music only)
    if (draft.kind === 'music' && draft.showBeatGrid && beatGrid.beats.length > 0) {
      const downbeatSet = new Set(beatGrid.downbeats.map((t) => t.toFixed(3)));
      for (const bt of beatGrid.beats) {
        if (bt < viewStart - 0.01 || bt > viewEnd + 0.01) continue;
        const x = timeToX(bt);
        const isBar = downbeatSet.has(bt.toFixed(3));
        ctx.strokeStyle = isBar
          ? isDark
            ? 'rgba(243, 196, 84, 0.38)'
            : 'rgba(184, 125, 20, 0.38)'
          : isDark
            ? 'rgba(156, 184, 165, 0.16)'
            : 'rgba(54, 91, 67, 0.15)';
        ctx.lineWidth = isBar ? 1.3 : 1;
        ctx.beginPath();
        ctx.moveTo(x, 18);
        ctx.lineTo(x, h);
        ctx.stroke();

        if (isBar) {
          const barIdx =
            beatGrid.downbeats.findIndex((d) => Math.abs(d - bt) < 0.015) + 1;
          if (barIdx > 0) {
            ctx.fillStyle = isDark ? '#F3C454' : '#B87D14';
            ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
            ctx.fillText(`B${barIdx}`, x + 3, 12);
          }
        }
      }
    }

    // Color-coded waveform matching active bucket
    const barStep = 3;
    const barCount = Math.floor(w / barStep);
    const accent = colorForKind(draft.kind);
    const mutedBar = isDark ? 'rgba(156, 184, 165, 0.28)' : 'rgba(54, 91, 67, 0.25)';

    if (decodedBuffer) {
      const data = decodedBuffer.getChannelData(0);
      const sr = decodedBuffer.sampleRate;
      for (let i = 0; i < barCount; i++) {
        const t0 = viewStart + (i / barCount) * visibleDur;
        const t1 = viewStart + ((i + 1) / barCount) * visibleDur;
        const s0 = Math.max(0, Math.floor(t0 * sr));
        const s1 = Math.min(data.length, Math.max(s0 + 1, Math.floor(t1 * sr)));
        let peak = 0;
        const stride = Math.max(1, Math.floor((s1 - s0) / 32));
        for (let s = s0; s < s1; s += stride) {
          const v = Math.abs(data[s]);
          if (v > peak) peak = v;
        }
        const tMid = (t0 + t1) * 0.5;
        const inSelection = tMid >= draft.trimStartSec && tMid <= draft.trimEndSec;

        let envMult = 1;
        if (inSelection) {
          if (draft.fadeInSec > 0 && tMid - draft.trimStartSec < draft.fadeInSec) {
            const p = (tMid - draft.trimStartSec) / draft.fadeInSec;
            envMult *= draft.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
          }
          if (draft.fadeOutSec > 0 && draft.trimEndSec - tMid < draft.fadeOutSec) {
            const p = (draft.trimEndSec - tMid) / draft.fadeOutSec;
            envMult *= draft.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
          }
        }

        const amp = Math.max(1.5, Math.min(1, peak * draft.volume) * envMult * waveHalfH);
        ctx.fillStyle = inSelection ? accent : mutedBar;
        ctx.fillRect(i * barStep, midY - amp, 2, amp * 2);
      }
    } else if (selectedClip?.waveformPeaks?.length) {
      const peaks = selectedClip.waveformPeaks;
      for (let i = 0; i < barCount; i++) {
        const tMid = viewStart + ((i + 0.5) / barCount) * visibleDur;
        const idx = Math.min(peaks.length - 1, Math.floor((tMid / totalDur) * peaks.length));
        const inSelection = tMid >= draft.trimStartSec && tMid <= draft.trimEndSec;
        const amp = Math.max(2, peaks[idx] * waveHalfH);
        ctx.fillStyle = inSelection ? accent : mutedBar;
        ctx.fillRect(i * barStep, midY - amp, 2, amp * 2);
      }
    }

    // Dimmed regions outside Trim Start / Trim End
    const startX = timeToX(draft.trimStartSec);
    const endX = timeToX(draft.trimEndSec);
    ctx.fillStyle = isDark ? 'rgba(6, 14, 9, 0.62)' : 'rgba(209, 226, 206, 0.62)';
    if (startX > 0) ctx.fillRect(0, 0, Math.min(w, startX), h);
    if (endX < w) ctx.fillRect(Math.max(0, endX), 0, w - Math.max(0, endX), h);

    // Fade In & Fade Out envelope curves
    if (draft.fadeInSec > 0.01) {
      const fadeInEndX = timeToX(Math.min(draft.trimEndSec, draft.trimStartSec + draft.fadeInSec));
      ctx.strokeStyle = '#2BB673';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const steps = 16;
      for (let k = 0; k <= steps; k++) {
        const p = k / steps;
        const x = startX + (fadeInEndX - startX) * p;
        const env = draft.fadeCurve === 'linear' ? p : 0.5 - 0.5 * Math.cos(Math.PI * p);
        const topY = midY - waveHalfH * env;
        if (k === 0) ctx.moveTo(x, midY);
        else ctx.lineTo(x, topY);
      }
      ctx.stroke();
    }

    if (draft.fadeOutSec > 0.01) {
      const fadeOutStartX = timeToX(
        Math.max(draft.trimStartSec, draft.trimEndSec - draft.fadeOutSec)
      );
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const steps = 16;
      for (let k = 0; k <= steps; k++) {
        const p = k / steps;
        const x = fadeOutStartX + (endX - fadeOutStartX) * p;
        const env = draft.fadeCurve === 'linear' ? 1 - p : 0.5 + 0.5 * Math.cos(Math.PI * p);
        const topY = midY - waveHalfH * env;
        if (k === 0) ctx.moveTo(x, midY - waveHalfH);
        else ctx.lineTo(x, topY);
      }
      ctx.stroke();
    }

    // Trim Start & Trim End handles
    const drawTrimHandle = (x: number, color: string, label: string) => {
      if (x < -12 || x > w + 12) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(x - 10, 0, 20, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x, 11);
      ctx.textAlign = 'left';
    };
    drawTrimHandle(startX, '#2BB673', 'IN');
    drawTrimHandle(endX, '#F59E0B', 'OUT');

    // Playhead
    const phX = timeToX(playheadSec);
    if (phX >= 0 && phX <= w) {
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(phX, 0);
      ctx.lineTo(phX, h);
      ctx.stroke();
    }

    ctx.restore();
  }, [
    decodedBuffer,
    selectedClip,
    bufferDuration,
    draft,
    beatGrid,
    zoom,
    scrollFrac,
    playheadSec,
    store.theme,
  ]);

  const xToTime = useCallback(
    (clientX: number): number => {
      const canvas = canvasRef.current;
      if (!canvas) return 0;
      const rect = canvas.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const totalDur = Math.max(0.05, bufferDuration);
      const visibleDur = totalDur / Math.max(1, zoom);
      const viewStart = Math.max(
        0,
        Math.min(totalDur - visibleDur, scrollFrac * (totalDur - visibleDur))
      );
      return Math.max(0, Math.min(totalDur, viewStart + frac * visibleDur));
    },
    [bufferDuration, zoom, scrollFrac]
  );

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const t = xToTime(e.clientX);
    const totalDur = Math.max(0.05, bufferDuration);
    const tol = (totalDur / Math.max(1, zoom)) * 0.03;

    if (Math.abs(t - draft.trimStartSec) <= tol) {
      dragHandleRef.current = 'start';
    } else if (Math.abs(t - draft.trimEndSec) <= tol) {
      dragHandleRef.current = 'end';
    } else {
      dragHandleRef.current = 'playhead';
      setPlayheadSec(t);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragHandleRef.current) return;
    const t = xToTime(e.clientX);
    if (dragHandleRef.current === 'start') {
      setDraft((prev) => ({
        ...prev,
        trimStartSec: Number(Math.max(0, Math.min(prev.trimEndSec - 0.05, t)).toFixed(3)),
      }));
    } else if (dragHandleRef.current === 'end') {
      setDraft((prev) => ({
        ...prev,
        trimEndSec: Number(
          Math.min(bufferDuration, Math.max(prev.trimStartSec + 0.05, t)).toFixed(3)
        ),
      }));
    } else {
      setPlayheadSec(t);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragHandleRef.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  // Playback controls
  const stopEditorAudition = () => {
    AudioEngine.stopChannel('audio_studio_editor', 0.04);
    setIsAuditioning(false);
  };

  const playEditorAudition = async (fromLoopSeamTest = false) => {
    if (!selectedClip) return;
    AudioEngine.unlock();
    const startAt = fromLoopSeamTest
      ? Math.max(draft.trimStartSec, draft.trimEndSec - Math.min(1.5, editedLengthSec * 0.6))
      : draft.trimStartSec;

    setIsAuditioning(true);
    if (fromLoopSeamTest && decodedBuffer) {
      const ok = await AudioEngine.playClip(selectedClip.id, {
        channelKey: 'audio_studio_editor',
        loop: true,
        trimStartSec: draft.trimStartSec,
        trimEndSec: draft.trimEndSec,
        fadeInSec: draft.fadeInSec,
        fadeOutSec: draft.fadeOutSec,
        fadeCurve: draft.fadeCurve,
        volume: draft.volume,
        onProgress: (sec) => setPlayheadSec(sec),
        onEnded: () => setIsAuditioning(false),
      });
      if (!ok) setIsAuditioning(false);
      return;
    }

    const ok = await AudioEngine.playClip(selectedClip.id, {
      channelKey: 'audio_studio_editor',
      loop: draft.loop,
      trimStartSec: startAt,
      trimEndSec: draft.trimEndSec,
      fadeInSec: draft.fadeInSec,
      fadeOutSec: draft.fadeOutSec,
      fadeCurve: draft.fadeCurve,
      volume: draft.volume,
      onProgress: (sec) => setPlayheadSec(sec),
      onEnded: () => setIsAuditioning(false),
    });
    if (!ok) setIsAuditioning(false);
  };

  const handleCardPreview = async (clip: AudioClipMeta, e: React.MouseEvent) => {
    e.stopPropagation();
    AudioEngine.unlock();
    if (playingCardClipId === clip.id) {
      AudioEngine.stopChannel('audio_studio_card', 0.04);
      setPlayingCardClipId(null);
      return;
    }
    setPlayingCardClipId(clip.id);
    const ok = await AudioEngine.playClip(clip.id, {
      channelKey: 'audio_studio_card',
      loop: false,
      onEnded: () => setPlayingCardClipId((cur) => (cur === clip.id ? null : cur)),
    });
    if (!ok) setPlayingCardClipId(null);
  };

  // Beat / BPM / Measure Detection & Quantizing (Music only)
  const handleDetectBeats = () => {
    if (!decodedBuffer) return;
    const res = detectBpmAndBeats(decodedBuffer, draft.beatsPerBar);
    setBeatConfidence(res.confidence);
    setDraft((prev) => ({
      ...prev,
      bpm: res.bpm,
      beatOffsetSec: res.barOffsetSec,
      showBeatGrid: true,
    }));
    showNotice(`Detected ${res.bpm} BPM (${Math.round(res.confidence * 100)}% match)`);
  };

  const handleTapTempo = () => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2400);
    recent.push(now);
    tapTimesRef.current = recent;
    if (recent.length >= 2) {
      let totalDiff = 0;
      for (let i = 1; i < recent.length; i++) {
        totalDiff += recent[i] - recent[i - 1];
      }
      const avgMs = totalDiff / (recent.length - 1);
      const bpm = Math.max(50, Math.min(220, Math.round(60000 / avgMs)));
      setDraft((prev) => ({ ...prev, bpm, showBeatGrid: true }));
    }
  };

  const handleQuantizeLoopToBars = () => {
    if (!decodedBuffer) return;
    const q = quantizeLoopToMeasures({
      trimStartSec: draft.trimStartSec,
      trimEndSec: draft.trimEndSec,
      bpm: draft.bpm,
      beatOffsetSec: draft.beatOffsetSec,
      beatsPerBar: draft.beatsPerBar,
      buffer: decodedBuffer,
      zeroCrossingSnap: true,
    });
    setDraft((prev) => ({
      ...prev,
      trimStartSec: q.trimStartSec,
      trimEndSec: q.trimEndSec,
      loop: true,
      loopCrossfadeSec: prev.loopCrossfadeSec > 0 ? prev.loopCrossfadeSec : 0.015,
    }));
    setQuantizedBarsLabel(`${q.barsCount} bar${q.barsCount === 1 ? '' : 's'} @ ${q.bpm} BPM`);
    showNotice(`Snapped loop to ${q.barsCount} bar${q.barsCount === 1 ? '' : 's'}`);
  };

  const handleZeroCrossingSnap = () => {
    if (!decodedBuffer) return;
    const s = findNearestZeroCrossing(decodedBuffer, draft.trimStartSec, 15);
    const e = findNearestZeroCrossing(decodedBuffer, draft.trimEndSec, 15);
    if (e - s >= 0.04) {
      setDraft((prev) => ({
        ...prev,
        trimStartSec: Number(s.toFixed(4)),
        trimEndSec: Number(e.toFixed(4)),
      }));
      showNotice('Aligned cut points to clean silence crossings');
    }
  };

  // Save New Clip (renders WAV) vs Save Changes
  const handleSaveNewEdit = async () => {
    if (!selectedClip || !decodedBuffer) return;
    const rendered = renderEditedAudioToWav(decodedBuffer, {
      trimStartSec: draft.trimStartSec,
      trimEndSec: draft.trimEndSec,
      fadeInSec: draft.fadeInSec,
      fadeOutSec: draft.fadeOutSec,
      fadeCurve: draft.fadeCurve,
      loopCrossfadeSec: draft.loopCrossfadeSec,
      volume: draft.volume,
      normalize: draft.normalize,
    });

    const newId = `audio_${uid()}`;
    const cleanName = draft.name.trim() || `${selectedClip.name} (Edit)`;
    const finalName =
      cleanName === selectedClip.name ? `${cleanName} (Edit)` : cleanName;
    const cleanedSpeaker =
      draft.kind === 'voice' ? draft.speaker.trim() || undefined : undefined;
    const keepBeatMeta = draft.kind === 'music';

    const newMeta: AudioClipMeta = {
      id: newId,
      name: finalName,
      kind: draft.kind,
      category: draft.category,
      speaker: cleanedSpeaker,
      source: 'edited',
      mimeType: 'audio/wav',
      byteSize: rendered.wavBuffer.byteLength,
      durationSec: rendered.durationSec,
      loop: draft.loop,
      trimStartSec: 0,
      trimEndSec: rendered.durationSec,
      fadeInSec: 0,
      fadeOutSec: 0,
      fadeCurve: draft.fadeCurve,
      loopCrossfadeSec: 0,
      volume: 1,
      bpm: keepBeatMeta ? draft.bpm : undefined,
      beatOffsetSec: keepBeatMeta ? 0 : undefined,
      beatsPerBar: keepBeatMeta ? draft.beatsPerBar : undefined,
      waveformPeaks: rendered.peaks,
      parentClipId: selectedClip.id,
      createdAt: new Date().toISOString(),
    };

    await saveAudioRecord(newMeta, rendered.wavBuffer);
    AudioEngine.clearAudioClipCache(newId);
    setKindFilter(newMeta.kind);
    setSelectedClipId(newId);
    showNotice(`Saved new clip "${finalName}" (${formatAudioDuration(rendered.durationSec)})`);
  };

  const handleSaveInPlace = async (): Promise<AudioClipMeta | null> => {
    if (!selectedClip) return null;
    const cleanedSpeaker =
      draft.kind === 'voice' ? draft.speaker.trim() || undefined : undefined;
    const keepBeatMeta = draft.kind === 'music';
    const hasDestructiveEdits =
      decodedBuffer &&
      (Math.abs(draft.trimStartSec) > 0.004 ||
        Math.abs(draft.trimEndSec - decodedBuffer.duration) > 0.004 ||
        draft.fadeInSec > 0.004 ||
        draft.fadeOutSec > 0.004 ||
        draft.loopCrossfadeSec > 0.004 ||
        Math.abs(draft.volume - 1) > 0.02 ||
        draft.normalize);

    if (selectedClip.source !== 'library' && decodedBuffer && hasDestructiveEdits) {
      const rendered = renderEditedAudioToWav(decodedBuffer, {
        trimStartSec: draft.trimStartSec,
        trimEndSec: draft.trimEndSec,
        fadeInSec: draft.fadeInSec,
        fadeOutSec: draft.fadeOutSec,
        fadeCurve: draft.fadeCurve,
        loopCrossfadeSec: draft.loopCrossfadeSec,
        volume: draft.volume,
        normalize: draft.normalize,
      });
      const updated: AudioClipMeta = {
        ...selectedClip,
        name: draft.name.trim() || selectedClip.name,
        kind: draft.kind,
        category: draft.category,
        speaker: cleanedSpeaker,
        loop: draft.loop,
        mimeType: 'audio/wav',
        byteSize: rendered.wavBuffer.byteLength,
        durationSec: rendered.durationSec,
        trimStartSec: 0,
        trimEndSec: rendered.durationSec,
        fadeInSec: 0,
        fadeOutSec: 0,
        fadeCurve: draft.fadeCurve,
        loopCrossfadeSec: 0,
        volume: 1,
        bpm: keepBeatMeta ? draft.bpm : undefined,
        beatOffsetSec: keepBeatMeta ? 0 : undefined,
        beatsPerBar: keepBeatMeta ? draft.beatsPerBar : undefined,
        waveformPeaks: rendered.peaks,
      };
      await saveAudioRecord(updated, rendered.wavBuffer);
      AudioEngine.clearAudioClipCache(selectedClip.id);
      const { buffer } = await AudioEngine.getClipBuffer(selectedClip.id);
      setDecodedBuffer(buffer);
      setKindFilter(updated.kind);
      showNotice(`Saved changes to "${updated.name}"`);
      return updated;
    }

    const updated: AudioClipMeta = {
      ...selectedClip,
      name: draft.name.trim() || selectedClip.name,
      kind: draft.kind,
      category: draft.category,
      speaker: cleanedSpeaker,
      loop: draft.loop,
      trimStartSec: draft.trimStartSec,
      trimEndSec: draft.trimEndSec,
      fadeInSec: draft.fadeInSec,
      fadeOutSec: draft.fadeOutSec,
      fadeCurve: draft.fadeCurve,
      loopCrossfadeSec: draft.loopCrossfadeSec,
      volume: draft.volume,
      bpm: keepBeatMeta ? draft.bpm : undefined,
      beatOffsetSec: keepBeatMeta ? draft.beatOffsetSec : undefined,
      beatsPerBar: keepBeatMeta ? draft.beatsPerBar : undefined,
    };
    await saveAudioMetaOnly(updated);
    AudioEngine.clearAudioClipCache(selectedClip.id);
    setKindFilter(updated.kind);
    showNotice(`Saved settings for "${updated.name}"`);
    return updated;
  };

  const handleSendToStory = async () => {
    if (!selectedClip) return;
    const saved = await handleSaveInPlace();
    if (!saved) return;
    store.setSelectedTab('story');
  };

  const handleResetDraft = () => {
    if (!selectedClip) return;
    const baseDur = Math.max(0.05, decodedBuffer?.duration ?? selectedClip.durationSec ?? 1);
    setDraft({
      name: selectedClip.name,
      kind: selectedClip.kind,
      category: selectedClip.category,
      speaker: selectedClip.speaker ?? '',
      loop: selectedClip.loop,
      trimStartSec: selectedClip.trimStartSec ?? 0,
      trimEndSec: Math.min(baseDur, selectedClip.trimEndSec ?? baseDur),
      fadeInSec: selectedClip.fadeInSec ?? 0,
      fadeOutSec: selectedClip.fadeOutSec ?? 0,
      fadeCurve: selectedClip.fadeCurve ?? 'smooth',
      loopCrossfadeSec: selectedClip.loopCrossfadeSec ?? 0,
      volume: selectedClip.volume ?? 1,
      normalize: false,
      bpm: selectedClip.bpm ?? 120,
      beatOffsetSec: selectedClip.beatOffsetSec ?? 0,
      beatsPerBar: selectedClip.beatsPerBar ?? 4,
      showBeatGrid: selectedClip.kind === 'music',
    });
    setCleanupSummary(null);
    setQuantizedBarsLabel(null);
    showNotice('Reset edits to saved clip');
  };

  const handleDeleteClip = async (clip: AudioClipMeta) => {
    AudioEngine.stopChannel('audio_studio_editor', 0.03);
    AudioEngine.stopChannel('audio_studio_card', 0.03);
    setIsAuditioning(false);
    await deleteAudioRecord(clip.id);
    AudioEngine.clearAudioClipCache(clip.id);
    setConfirmDeleteId(null);
    if (selectedClipId === clip.id) {
      setSelectedClipId(null);
    }
    showNotice(`Deleted "${clip.name}"`);
  };

  // Upload Audio File directly into active bucket
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const bucket = AUDIO_BUCKETS.find((b) => b.id === kindFilter) ?? AUDIO_BUCKETS[1];
    let firstNewId: string | null = null;

    for (const file of Array.from(files)) {
      try {
        const buffer = await file.arrayBuffer();
        const mimeType = file.type || 'audio/mpeg';
        const analysis = await analyzeUploadedAudio(buffer, mimeType);
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded Audio';
        const beat =
          analysis.decoded && bucket.id === 'music' ? detectBpmAndBeats(analysis.decoded) : null;

        let storeBuf = buffer;
        let storeMime = mimeType;
        let peaks = analysis.peaks;
        if (analysis.decoded && storeMime.includes('wav')) {
          storeBuf = audioBufferToWavArrayBuffer(analysis.decoded);
          storeMime = 'audio/wav';
          peaks = extractWaveformPeaks(analysis.decoded, 96);
        }

        const id = `audio_${uid()}`;
        let meta: AudioClipMeta = {
          id,
          name: baseName,
          kind: bucket.id,
          category: bucket.defaultCategory,
          source: 'uploaded',
          mimeType: storeMime,
          byteSize: storeBuf.byteLength,
          durationSec: Math.max(0.1, analysis.durationSec),
          loop: bucket.defaultLoop,
          trimStartSec: 0,
          trimEndSec: Math.max(0.1, analysis.durationSec),
          fadeInSec: 0,
          fadeOutSec: 0,
          fadeCurve: 'smooth',
          loopCrossfadeSec: bucket.id === 'ambience' ? 0.04 : 0,
          volume: 1,
          bpm: beat?.bpm,
          beatOffsetSec: beat?.beatOffsetSec,
          beatsPerBar: bucket.id === 'music' ? 4 : undefined,
          waveformPeaks: peaks,
          createdAt: new Date().toISOString(),
        };

        if (autoCleanOnImport && analysis.decoded) {
          const proposal = await runSmartClipCleanupWithAi(meta, analysis.decoded);
          const allowedCats = categoriesForKind(bucket.id);
          const safeCategory = allowedCats.some((c) => c.id === proposal.category)
            ? proposal.category
            : bucket.defaultCategory;
          meta = {
            ...meta,
            name: proposal.name,
            kind: bucket.id,
            category: safeCategory,
            loop: bucket.id === 'voice' ? false : bucket.defaultLoop ? true : proposal.loop,
            trimStartSec: proposal.trimStartSec,
            trimEndSec: proposal.trimEndSec,
            fadeInSec: proposal.fadeInSec,
            fadeOutSec: proposal.fadeOutSec,
            fadeCurve: proposal.fadeCurve,
            loopCrossfadeSec:
              bucket.id === 'ambience' || bucket.id === 'music' ? proposal.loopCrossfadeSec : 0,
            bpm: bucket.id === 'music' ? (proposal.bpm ?? meta.bpm) : undefined,
            beatOffsetSec:
              bucket.id === 'music' ? (proposal.beatOffsetSec ?? meta.beatOffsetSec) : undefined,
            beatsPerBar:
              bucket.id === 'music' ? (proposal.beatsPerBar ?? meta.beatsPerBar ?? 4) : undefined,
          };
        }

        await saveAudioRecord(meta, storeBuf);
        if (!firstNewId) firstNewId = id;
      } catch {
        showNotice(`Could not decode "${file.name}"`);
      }
    }

    if (firstNewId) {
      setSelectedClipId(firstNewId);
      showNotice(
        autoCleanOnImport
          ? `Imported & trimmed silence into ${bucket.label}`
          : `Imported audio into ${bucket.label}`
      );
    }
  };

  // Live Mic Recorder saves straight into active bucket
  const toggleMicRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    const bucket = AUDIO_BUCKETS.find((b) => b.id === kindFilter) ?? AUDIO_BUCKETS[0];
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const buf = await blob.arrayBuffer();
        const analysis = await analyzeUploadedAudio(buf, blob.type);
        const id = `audio_${uid()}`;
        let meta: AudioClipMeta = {
          id,
          name: `${bucket.label} ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          kind: bucket.id,
          category: bucket.defaultCategory,
          speaker: bucket.id === 'voice' && speakerFilter !== 'all' ? speakerFilter : undefined,
          source: 'recorded',
          mimeType: blob.type || 'audio/webm',
          byteSize: buf.byteLength,
          durationSec: Math.max(0.1, analysis.durationSec),
          loop: bucket.defaultLoop,
          trimStartSec: 0,
          trimEndSec: Math.max(0.1, analysis.durationSec),
          fadeInSec: 0,
          fadeOutSec: 0,
          fadeCurve: 'smooth',
          loopCrossfadeSec: bucket.id === 'ambience' ? 0.04 : 0,
          volume: 1,
          waveformPeaks: analysis.peaks,
          createdAt: new Date().toISOString(),
        };
        if (autoCleanOnImport && analysis.decoded) {
          const proposal = await runSmartClipCleanupWithAi(meta, analysis.decoded);
          const allowedCats = categoriesForKind(bucket.id);
          const safeCategory = allowedCats.some((c) => c.id === proposal.category)
            ? proposal.category
            : bucket.defaultCategory;
          meta = {
            ...meta,
            kind: bucket.id,
            category: safeCategory,
            loop: bucket.id === 'voice' ? false : bucket.defaultLoop ? true : proposal.loop,
            trimStartSec: proposal.trimStartSec,
            trimEndSec: proposal.trimEndSec,
            fadeInSec: proposal.fadeInSec,
            fadeOutSec: proposal.fadeOutSec,
            loopCrossfadeSec:
              bucket.id === 'ambience' || bucket.id === 'music' ? proposal.loopCrossfadeSec : 0,
            bpm: bucket.id === 'music' ? proposal.bpm : undefined,
            beatOffsetSec: bucket.id === 'music' ? proposal.beatOffsetSec : undefined,
            beatsPerBar: bucket.id === 'music' ? proposal.beatsPerBar : undefined,
          };
        }
        await saveAudioRecord(meta, buf);
        setSelectedClipId(id);
        showNotice(
          autoCleanOnImport
            ? `Saved & trimmed ${bucket.label.toLowerCase()} recording`
            : `Saved ${bucket.label.toLowerCase()} recording`
        );
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      showNotice('Microphone permission unavailable');
    }
  };

  const stopTakePreview = useCallback(() => {
    try {
      takeSourceRef.current?.stop();
    } catch {
      // ignore if ended
    }
    takeSourceRef.current = null;
    setPlayingTakeIndex(null);
  }, []);

  const playTakePreview = useCallback(
    (take: PreviewFoleyTake, index: number) => {
      if (playingTakeIndex === index) {
        stopTakePreview();
        return;
      }
      stopTakePreview();
      AudioEngine.stopChannel('audio_studio_editor', 0.03);
      AudioEngine.stopChannel('audio_studio_card', 0.03);
      setIsAuditioning(false);
      setSelectedTakeIndex(index);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!takeCtxRef.current || takeCtxRef.current.state === 'closed') {
        takeCtxRef.current = new AudioCtx();
      }
      const ctx = takeCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const src = ctx.createBufferSource();
      src.buffer = take.buffer;
      src.connect(ctx.destination);
      src.onended = () => {
        if (takeSourceRef.current === src) {
          takeSourceRef.current = null;
          setPlayingTakeIndex(null);
        }
      };
      takeSourceRef.current = src;
      setPlayingTakeIndex(index);
      src.start(0);
    },
    [playingTakeIndex, stopTakePreview]
  );

  // Foley Maker: generates 3 in-memory preview takes side by side without cluttering the library
  const handleGenerateSynthSfx = async (promptOverride?: string, retroOverride?: boolean) => {
    const activePrompt = (promptOverride ?? synthPrompt).trim();
    const activeRetro = retroOverride ?? synthRetroMode;
    if (!activePrompt || synthBusy) return;
    stopTakePreview();
    setSynthBusy(true);
    setAiError(null);
    try {
      const res = await auditionSynthTakesWithAi({
        prompt: activePrompt,
        retroMode: activeRetro,
        count: 3,
      });
      setPreviewTakes(res.takes);
      setPreviewTakesLabel(res.baseName);
      setSelectedTakeIndex(0);
      if (res.takes[0]) {
        showNotice(`Ready — compare Take 1, 2 & 3 for "${res.baseName}"`);
        playTakePreview(res.takes[0], 0);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Foley generation failed.');
    } finally {
      setSynthBusy(false);
    }
  };

  const handleSaveSelectedTake = async () => {
    const take = previewTakes[selectedTakeIndex];
    if (!take) return;
    stopTakePreview();
    const cleanName = previewTakesLabel.trim() || take.meta.name.replace(/ v\d+$/, '');
    const savedMeta: AudioClipMeta = {
      ...take.meta,
      name: cleanName,
    };
    await saveAudioRecord(savedMeta, take.wavBuffer);
    AudioEngine.clearAudioClipCache(savedMeta.id);
    setPreviewTakes([]);
    setPreviewTakesLabel('');
    focusClipInEditor(savedMeta, false);
    showNotice(`Saved "${savedMeta.name}" to your ${labelForKind(savedMeta.kind)} library`);
  };

  // Smart silence cleanup (keeps the clip inside its current section)
  const handleSmartCleanupSelected = async () => {
    if (!selectedClip || !decodedBuffer || cleanupBusy) return;
    setCleanupBusy(true);
    setAiError(null);
    try {
      const proposal = await runSmartClipCleanupWithAi(selectedClip, decodedBuffer);
      const allowedCats = categoriesForKind(selectedClip.kind);
      const safeCategory = allowedCats.some((c) => c.id === proposal.category)
        ? proposal.category
        : selectedClip.category;

      setDraft((prev) => ({
        ...prev,
        name: proposal.name,
        kind: prev.kind,
        category: safeCategory,
        loop: prev.kind === 'voice' ? false : proposal.loop,
        trimStartSec: proposal.trimStartSec,
        trimEndSec: proposal.trimEndSec,
        fadeInSec: proposal.fadeInSec,
        fadeOutSec: proposal.fadeOutSec,
        fadeCurve: proposal.fadeCurve,
        loopCrossfadeSec:
          prev.kind === 'ambience' || prev.kind === 'music' ? proposal.loopCrossfadeSec : 0,
        normalize: proposal.normalize,
        bpm: prev.kind === 'music' ? (proposal.bpm ?? prev.bpm) : prev.bpm,
        beatOffsetSec:
          prev.kind === 'music'
            ? (proposal.beatOffsetSec ?? prev.beatOffsetSec)
            : prev.beatOffsetSec,
        beatsPerBar:
          prev.kind === 'music'
            ? (proposal.beatsPerBar ?? prev.beatsPerBar)
            : prev.beatsPerBar,
        showBeatGrid: prev.kind === 'music',
      }));
      setCleanupSummary(
        `${proposal.reason}${proposal.normalize ? ' · Balance volume enabled' : ''}`
      );
      showNotice(`Trimmed silence for "${proposal.name}"`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Cleanup failed.');
    } finally {
      setCleanupBusy(false);
    }
  };

  // Auto-load matching saved Voice Card when the selected speaker name matches
  useEffect(() => {
    const sp = draft.speaker.trim().toLowerCase();
    if (!sp || draft.kind !== 'voice') return;
    const match = voiceCards.find((c) => c.name.trim().toLowerCase() === sp);
    if (match && match.id !== activeVoiceCardId) {
      setActiveVoiceCardId(match.id);
      setRevoiceBaseVoice(match.baseVoice);
      setRevoicePersona(match.personaStyle);
      setRevoiceLanguage(match.language || 'en-US');
      setRevoicePreserveActing(match.preserveActing !== false);
      setRevoiceLabel(match.name);
    }
  }, [draft.speaker, draft.kind, voiceCards, activeVoiceCardId]);

  const applyVoiceCard = (card: VoiceCard) => {
    setActiveVoiceCardId(card.id);
    setRevoiceBaseVoice(card.baseVoice);
    setRevoicePersona(card.personaStyle);
    setRevoiceLanguage(card.language || 'en-US');
    setRevoicePreserveActing(card.preserveActing !== false);
    setRevoiceLabel(card.name);
    showNotice(`Loaded voice "${card.name}"`);
  };

  const handleSaveVoiceCard = () => {
    const name = (voiceCardDraftName.trim() || draft.speaker.trim() || revoiceLabel.trim());
    if (!name) {
      setSavingVoiceCard(true);
      return;
    }
    const nextCard: VoiceCard = {
      id: `vcard_${uid()}`,
      name,
      baseVoice: revoiceBaseVoice,
      personaStyle: revoicePersona.trim() || 'Expressive animated character voice.',
      language: revoiceLanguage,
      preserveActing: revoicePreserveActing,
    };
    const nextList = upsertVoiceCard(voiceCards, nextCard);
    setVoiceCards(nextList);
    setActiveVoiceCardId(nextCard.id);
    setRevoiceLabel(name);
    setVoiceCardDraftName('');
    setSavingVoiceCard(false);
    showNotice(`Saved Voice Card for "${name}"`);
  };

  const handleDeleteVoiceCard = (cardId: string) => {
    const nextList = removeVoiceCard(voiceCards, cardId);
    setVoiceCards(nextList);
    if (activeVoiceCardId === cardId) setActiveVoiceCardId(null);
    showNotice('Removed Voice Card');
  };

  const handleInsertBurstCue = (tag: string) => {
    const el = revoiceScriptRef.current;
    if (!el) {
      setRevoiceScript((prev) => `${prev}${prev ? ' ' : ''}${tag}`);
      return;
    }
    const start = el.selectionStart ?? revoiceScript.length;
    const end = el.selectionEnd ?? revoiceScript.length;
    const next = `${revoiceScript.slice(0, start)} ${tag} ${revoiceScript.slice(end)}`
      .replace(/\s+/g, ' ')
      .trimStart();
    setRevoiceScript(next);
    window.requestAnimationFrame(() => {
      el.focus();
      const pos = Math.min(next.length, start + tag.length + 2);
      el.setSelectionRange(pos, pos);
    });
  };

  const handleActAndRevoice = async (useEditedScript = false) => {
    if (!selectedClip || revoiceBusy) return;
    setRevoiceBusy(true);
    setAiError(null);

    try {
      const sourceId =
        useEditedScript && revoiceSourceClipId ? revoiceSourceClipId : selectedClip.id;
      let audioBuffer: ArrayBuffer | undefined;
      let mimeType = 'audio/wav';

      if (!useEditedScript || revoicePreserveActing) {
        if (sourceId === selectedClip.id && decodedBuffer) {
          const rendered = renderEditedAudioToWav(decodedBuffer, {
            trimStartSec: draft.trimStartSec,
            trimEndSec: draft.trimEndSec,
            fadeInSec: draft.fadeInSec,
            fadeOutSec: draft.fadeOutSec,
            fadeCurve: draft.fadeCurve,
            loopCrossfadeSec: 0,
            volume: draft.volume,
            normalize: draft.normalize,
          });
          audioBuffer = rendered.wavBuffer;
          mimeType = 'audio/wav';
        } else {
          const stored = await getAudioBlobRecord(sourceId);
          if (stored) {
            audioBuffer = stored.buffer;
            mimeType = stored.mimeType || 'audio/wav';
          }
        }
      }

      const result = await runActAndRevoice({
        audioBuffer,
        mimeType,
        voice: revoiceBaseVoice,
        personaStyle: revoicePersona.trim(),
        language: revoiceLanguage,
        preserveActing: revoicePreserveActing,
        scriptOverride: useEditedScript ? revoiceScript.trim() : undefined,
      });

      const analysis = await analyzeUploadedAudio(result.wavBuffer, result.mimeType);
      const newId = `audio_${uid()}`;
      const baseName = (
        clips.find((c) => c.id === sourceId)?.name ||
        draft.name ||
        selectedClip.name
      ).replace(/\s*\([^)]*\)\s*$/, '');
      const tagLabel = revoiceLabel.trim() || revoiceBaseVoice;
      const newName = `${baseName} (${tagLabel})`;

      const newMeta: AudioClipMeta = {
        id: newId,
        name: newName,
        kind: 'voice',
        category: draft.category,
        speaker: draft.speaker.trim() || (revoiceLabel.trim() || undefined),
        source: 'edited',
        mimeType: result.mimeType,
        byteSize: result.wavBuffer.byteLength,
        durationSec: Math.max(0.1, analysis.durationSec),
        loop: false,
        trimStartSec: 0,
        trimEndSec: Math.max(0.1, analysis.durationSec),
        fadeInSec: 0,
        fadeOutSec: 0,
        fadeCurve: 'smooth',
        loopCrossfadeSec: 0,
        volume: 1,
        waveformPeaks: analysis.peaks,
        parentClipId: sourceId,
        createdAt: new Date().toISOString(),
      };

      await saveAudioRecord(newMeta, result.wavBuffer);
      AudioEngine.clearAudioClipCache(newId);

      setRevoiceScript(result.transcript);
      setRevoiceActingNotes(result.actingNotes);
      setRevoiceSourceClipId(sourceId);
      setRevoiceResultClipId(newId);
      setKindFilter('voice');
      setSelectedClipId(newId);

      showNotice(`Created "${newName}" (${formatAudioDuration(newMeta.durationSec)})`);
      AudioEngine.unlock();
      void AudioEngine.playClip(newId, { channelKey: 'audio_studio_editor' });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Act & Re-Voice failed.');
    } finally {
      setRevoiceBusy(false);
    }
  };

  const activeBucketMeta =
    AUDIO_BUCKETS.find((b) => b.id === kindFilter) ?? AUDIO_BUCKETS[1];
  const draftColor = colorForKind(draft.kind);
  const draftCategories = categoriesForKind(draft.kind);
  const showLoopControls =
    draft.kind === 'ambience' || draft.kind === 'music' || draft.loop;
  const showBeatTools = draft.kind === 'music';
  const showRevoiceStudio = draft.kind === 'voice';
  const compareOriginalId =
    revoiceResultClipId === selectedClip?.id && revoiceSourceClipId
      ? revoiceSourceClipId
      : selectedClip?.parentClipId &&
          clips.some((c) => c.id === selectedClip.parentClipId)
        ? selectedClip.parentClipId
        : null;

  const bucketIcon = (kind: AudioAssetKind, size = 14) => {
    if (kind === 'voice') return <Mic size={size} className="shrink-0" />;
    if (kind === 'ambience') return <Wind size={size} className="shrink-0" />;
    if (kind === 'music') return <Music size={size} className="shrink-0" />;
    return <AudioLines size={size} className="shrink-0" />;
  };

  const selectedCategoryLabel = selectedClip
    ? categoriesForKind(selectedClip.kind).find((c) => c.id === selectedClip.category)?.label ??
      selectedClip.category
    : '';

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden">
      {/* Hidden file input scoped to active bucket */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.webm"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFileUpload(e.target.files);
          e.target.value = '';
        }}
      />
      <datalist id="sound-studio-speakers">
        {suggestedCharacterNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {/* Studio Sub-Header */}
      <div
        className={`shrink-0 mx-2.5 mt-2.5 sm:mx-3 flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 rounded-2xl ${EMBOSSED_PANEL_CLASS}`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 pr-2.5 border-r border-[#365B43]/40">
            <DrawnAudioIcon size={18} className="shrink-0" />
            <span className="text-sm font-black tracking-tight whitespace-nowrap text-slate-900 dark:text-white">
              Sound Studio
            </span>
          </div>

          {statusMessage ? (
            <span className="text-xs font-bold text-[#16A34A] dark:text-[#4ADE80] truncate">
              {statusMessage}
            </span>
          ) : (
            <span className="text-xs font-semibold text-[#41644D] dark:text-[#9CB8A5] truncate hidden sm:inline">
              {activeBucketMeta.emptyHint}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
          >
            <Upload size={13} className="text-[#B87D14] dark:text-[#F3C454]" />
            <span>Import {activeBucketMeta.label}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleMicRecording()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
              recording
                ? 'border-[3px] border-[#991B1B] bg-[#F2545B] text-white animate-pulse'
                : `${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`
            }`}
          >
            {recording ? (
              <Square size={12} fill="currentColor" />
            ) : (
              <Mic size={13} className="text-[#F2545B]" />
            )}
            <span>{recording ? 'Stop Recording' : `Record ${activeBucketMeta.label}`}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSynthDrawer((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${
              showSynthDrawer ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
            }`}
          >
            <Sparkles size={13} />
            <span>Foley Maker</span>
          </button>

          <label
            className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5] cursor-pointer whitespace-nowrap select-none"
            title="Automatically trim leading and trailing silence when importing or recording"
          >
            <input
              type="checkbox"
              checked={autoCleanOnImport}
              onChange={(e) => setAutoCleanOnImport(e.target.checked)}
              className="accent-[#F3C454]"
            />
            <span>Auto-trim</span>
          </label>

          <button
            type="button"
            onClick={() => {
              void restoreStarterLibrary().then(() => showNotice('Starter sounds restored'));
            }}
            title="Restore built-in starter sound effects and music loops"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
          >
            <RotateCcw size={12} />
            <span className="hidden xl:inline">Starters</span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden maker-scroll">
        {/* LEFT SIDEBAR: AI Panel OR 4 Separated Buckets */}
        {aiPanelState.isOpen ? (
          <aside
            className={`w-full lg:w-[350px] shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl flex flex-col overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
          >
            <ContextualAiPanel
              store={store}
              initialContext={aiPanelState.preferredContext ?? 'audio'}
              embedded
              onClose={() => setContextualAiPanelOpen(false)}
            />
          </aside>
        ) : (
          <aside
            className={`w-full lg:w-[350px] shrink-0 lg:my-3 lg:ml-3 lg:h-[calc(100%-1.5rem)] lg:min-h-0 rounded-2xl flex flex-col overflow-hidden ${EMBOSSED_PANEL_CLASS}`}
          >
            <div className="p-3 border-b border-[#365B43]/50 space-y-2.5 shrink-0">
              {/* 4-Bucket Segmented Bar */}
              <div
                role="tablist"
                aria-label="Sound categories"
                className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43]"
              >
                {AUDIO_BUCKETS.map((bucket) => {
                  const active = kindFilter === bucket.id;
                  const count = bucketCounts[bucket.id] ?? 0;
                  return (
                    <button
                      key={bucket.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setKindFilter(bucket.id);
                        setCategoryFilter('all');
                        setSpeakerFilter('all');
                      }}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-[11px] font-black transition cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-[#1E3B29] text-slate-900 dark:text-white border border-[#2F503B] shadow-xs'
                          : 'text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: bucket.color }}
                        />
                        <span>{bucket.label}</span>
                      </span>
                      <span className="text-[10px] font-bold opacity-70 tabular-nums">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search + Tag Filter */}
              <div className="flex gap-1.5">
                <div className="relative flex-1 min-w-0">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#41644D] dark:text-[#9CB8A5]"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${activeBucketMeta.label.toLowerCase()}...`}
                    className="w-full pl-7 pr-7 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#F3C454]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  aria-label="Filter by tag"
                  className="px-2 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-slate-900 dark:text-white focus:outline-none max-w-[125px]"
                >
                  <option value="all" className="bg-white dark:bg-[#15251B]">
                    All tags
                  </option>
                  {categoryChoices.map((c) => (
                    <option key={c.id} value={c.id} className="bg-white dark:bg-[#15251B]">
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Speaker filter only shown on Voice when speakers exist */}
              {kindFilter === 'voice' && availableSpeakers.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-[#41644D] dark:text-[#9CB8A5] shrink-0">
                    Speaker
                  </span>
                  <select
                    value={speakerFilter}
                    onChange={(e) => setSpeakerFilter(e.target.value)}
                    aria-label="Filter by speaker"
                    className="flex-1 min-w-0 px-2.5 py-1 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-slate-900 dark:text-white focus:outline-none"
                  >
                    <option value="all" className="bg-white dark:bg-[#15251B]">
                      All speakers
                    </option>
                    {availableSpeakers.map((sp) => (
                      <option key={sp} value={sp} className="bg-white dark:bg-[#15251B]">
                        {sp}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Active Bucket Clip List */}
            <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-2.5 space-y-1.5">
              {loading && clips.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#41644D] dark:text-[#9CB8A5] flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin" />
                  <span>Loading sounds...</span>
                </div>
              ) : filteredClips.length === 0 ? (
                <div className="p-5 text-center space-y-3 rounded-xl bg-[#D1E2CE]/60 dark:bg-[#0F1C14]/70 border-2 border-dashed border-[#365B43]/50">
                  <div
                    className="mx-auto w-9 h-9 rounded-xl flex items-center justify-center"
                    style={{
                      backgroundColor: `${activeBucketMeta.color}2B`,
                      color: activeBucketMeta.color,
                    }}
                  >
                    {bucketIcon(activeBucketMeta.id, 18)}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-black text-slate-900 dark:text-white">
                      No {activeBucketMeta.label.toLowerCase()} clips yet
                    </p>
                    <p className="text-[11px] font-medium text-[#41644D] dark:text-[#9CB8A5] leading-relaxed">
                      {activeBucketMeta.emptyHint}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void toggleMicRecording()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    >
                      <Mic size={12} />
                      <span>Record</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                    >
                      <Upload size={12} />
                      <span>Import</span>
                    </button>
                  </div>
                </div>
              ) : (
                filteredClips.map((clip) => {
                  const isSelected = selectedClip?.id === clip.id;
                  const isPlaying = playingCardClipId === clip.id;
                  const color = colorForKind(clip.kind);
                  const catLabel =
                    categoriesForKind(clip.kind).find((c) => c.id === clip.category)?.label ??
                    clip.category;
                  const effectiveDur =
                    clip.trimEndSec !== undefined && clip.trimStartSec !== undefined
                      ? Math.max(0.05, clip.trimEndSec - clip.trimStartSec)
                      : clip.durationSec;

                  return (
                    <div
                      key={clip.id}
                      onClick={() => {
                        setSelectedClipId(clip.id);
                        setConfirmDeleteId(null);
                      }}
                      title={`${clip.name} · ${formatAudioDuration(effectiveDur)} · ${catLabel}${
                        clip.speaker ? ` · ${clip.speaker}` : ''
                      }`}
                      className={`group relative rounded-xl p-2.5 border-2 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-white/90 dark:bg-[#1A3324] border-[#2F503B] dark:border-[#6EE7B7]/80 shadow-xs'
                          : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] hover:border-[#F3C454]/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => void handleCardPreview(clip, e)}
                          aria-label={isPlaying ? `Stop ${clip.name}` : `Play ${clip.name}`}
                          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border-2 border-[#2F503B] transition-transform active:scale-95"
                          style={{
                            backgroundColor: isPlaying ? '#F2545B' : color,
                            color: isPlaying ? '#FFFFFF' : '#171C18',
                          }}
                        >
                          {isPlaying ? (
                            <Square size={12} fill="currentColor" />
                          ) : (
                            <Play size={13} fill="currentColor" className="ml-0.5" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-extrabold truncate text-slate-900 dark:text-white">
                              {clip.name}
                            </span>
                            <span className="text-[10px] font-bold text-[#41644D] dark:text-[#9CB8A5] tabular-nums shrink-0">
                              {formatAudioDuration(effectiveDur)}
                            </span>
                          </div>

                          <div className="my-1">
                            <MiniWaveform peaks={clip.waveformPeaks} color={color} height={20} />
                          </div>

                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#41644D] dark:text-[#9CB8A5] truncate">
                            <span>{catLabel}</span>
                            {clip.kind === 'voice' && clip.speaker?.trim() && (
                              <>
                                <span>·</span>
                                <span className="text-[#16A34A] dark:text-[#6EE7B7] truncate">
                                  {clip.speaker.trim()}
                                </span>
                              </>
                            )}
                            {clip.loop && (
                              <>
                                <span>·</span>
                                <span>Loop</span>
                              </>
                            )}
                            {clip.kind === 'music' && clip.bpm && (
                              <>
                                <span>·</span>
                                <span className="tabular-nums">{clip.bpm} BPM</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* RIGHT WORKSPACE: Contextual Editor */}
        <main className="flex-1 min-w-0 lg:h-full lg:min-h-0 overflow-y-auto maker-scroll p-3 sm:p-4 space-y-3.5">
          {aiError && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#F2545B]/15 border-2 border-[#F2545B]/50 text-xs font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
              <span>{aiError}</span>
              <button
                type="button"
                onClick={() => setAiError(null)}
                aria-label="Dismiss error"
                className="p-0.5 hover:opacity-75"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Collapsible Synth SFX Generator */}
          {showSynthDrawer && (
            <section className={`rounded-2xl p-4 space-y-3 ${EMBOSSED_PANEL_CLASS}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Wand2 size={15} className="text-[#F3C454]" />
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                      Quick Procedural Foley
                    </h3>
                  </div>
                  <p className="text-[11px] font-medium text-[#41644D] dark:text-[#9CB8A5]">
                    Layers filtered noise and soft tones locally for fast scratch foley (not neural recorded audio).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[11px] font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={synthRetroMode}
                      onChange={(e) => setSynthRetroMode(e.target.checked)}
                      className="accent-[#F3C454]"
                    />
                    <span>Retro</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      stopTakePreview();
                      setShowSynthDrawer(false);
                    }}
                    aria-label="Close Foley Maker"
                    className="p-1 rounded-lg text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={synthPrompt}
                  onChange={(e) => setSynthPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleGenerateSynthSfx();
                  }}
                  placeholder="Describe a sound (e.g. creek water splash, soft footsteps, rustling leaves)..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#F3C454]"
                />
                <button
                  type="button"
                  disabled={!synthPrompt.trim() || synthBusy}
                  onClick={() => void handleGenerateSynthSfx()}
                  className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-45 text-xs whitespace-nowrap normal-case ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                >
                  {synthBusy ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Sparkles size={13} />
                  )}
                  <span>{synthBusy ? 'Generating...' : 'Generate 3 Takes'}</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SYNTH_SFX_STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    onClick={() => {
                      const nextRetro = starter.retro ?? false;
                      setSynthPrompt(starter.prompt);
                      setSynthRetroMode(nextRetro);
                      if (matchOrganicFoleyPreset(starter.prompt, nextRetro)) {
                        void handleGenerateSynthSfx(starter.prompt, nextRetro);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                  >
                    {starter.label}
                  </button>
                ))}
              </div>

              {/* Compact Take 1 / 2 / 3 Audition Row (only saves the keeper) */}
              {previewTakes.length > 0 && (
                <div className="pt-2 border-t border-[#365B43]/40 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-[#41644D] dark:text-[#9CB8A5]">
                      Compare takes for{' '}
                      <span className="text-slate-900 dark:text-white">{previewTakesLabel}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={synthBusy}
                        onClick={() => void handleGenerateSynthSfx()}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                        title="Generate 3 fresh random takes"
                      >
                        <RotateCcw size={11} />
                        <span>Re-roll</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveSelectedTake()}
                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                      >
                        <Save size={11} />
                        <span>Save Take {selectedTakeIndex + 1}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          stopTakePreview();
                          setPreviewTakes([]);
                          setPreviewTakesLabel('');
                        }}
                        aria-label="Discard preview takes"
                        className="p-1 rounded-lg text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {previewTakes.map((take, idx) => {
                      const isSelected = selectedTakeIndex === idx;
                      const isPlaying = playingTakeIndex === idx;
                      const color = colorForKind(take.meta.kind);
                      return (
                        <button
                          key={take.meta.id}
                          type="button"
                          onClick={() => playTakePreview(take, idx)}
                          className={`flex items-center gap-2.5 p-2 rounded-xl border-2 text-left transition cursor-pointer ${
                            isSelected
                              ? 'bg-white/95 dark:bg-[#1A3324] border-[#F3C454] shadow-xs'
                              : 'bg-[#D1E2CE]/70 dark:bg-[#0F1C14]/80 border-[#365B43] hover:border-[#F3C454]/60'
                          }`}
                        >
                          <span
                            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border-2 border-[#2F503B]"
                            style={{
                              backgroundColor: isPlaying ? '#F2545B' : color,
                              color: isPlaying ? '#FFFFFF' : '#171C18',
                            }}
                          >
                            {isPlaying ? (
                              <Square size={10} fill="currentColor" />
                            ) : (
                              <Play size={11} fill="currentColor" className="ml-0.5" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-black text-slate-900 dark:text-white">
                                Take {idx + 1}
                              </span>
                              <span className="text-[10px] font-bold text-[#41644D] dark:text-[#9CB8A5] tabular-nums">
                                {formatAudioDuration(take.meta.durationSec)}
                              </span>
                            </div>
                            <MiniWaveform peaks={take.peaks} color={color} height={16} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {!selectedClip ? (
            <div
              className={`rounded-2xl p-10 text-center space-y-4 ${EMBOSSED_PANEL_CLASS}`}
            >
              <div
                className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center border-2 border-[#2F503B]"
                style={{
                  backgroundColor: `${activeBucketMeta.color}30`,
                  color: activeBucketMeta.color,
                }}
              >
                {bucketIcon(activeBucketMeta.id, 24)}
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h2 className="text-base font-black text-slate-900 dark:text-white">
                  {activeBucketMeta.label} Library
                </h2>
                <p className="text-xs font-medium text-[#41644D] dark:text-[#9CB8A5] leading-relaxed">
                  {activeBucketMeta.emptyHint}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleMicRecording()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                >
                  <Mic size={14} />
                  <span>Record {activeBucketMeta.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                >
                  <Upload size={14} />
                  <span>Import Audio</span>
                </button>
                {activeBucketMeta.id === 'sfx' && (
                  <button
                    type="button"
                    onClick={() => setShowSynthDrawer(true)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                  >
                    <Sparkles size={14} />
                    <span>Foley Maker</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Selected Clip Summary + Send to Story */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5 ${EMBOSSED_PANEL_CLASS}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-10 h-10 rounded-xl border-2 border-[#2F503B] flex items-center justify-center shrink-0 text-[#171C18]"
                    style={{ backgroundColor: draftColor }}
                  >
                    {bucketIcon(draft.kind, 18)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black truncate text-[#17281E] dark:text-[#F4F8F4]">
                      {draft.name || selectedClip.name}
                    </div>
                    <div className="text-xs font-semibold text-[#3C5C47] dark:text-[#A4BFA9] tabular-nums truncate">
                      {labelForKind(selectedClip.kind)} · {selectedCategoryLabel}
                      {selectedClip.kind === 'voice' && draft.speaker.trim()
                        ? ` · ${draft.speaker.trim()}`
                        : ''}
                      {' · '}
                      <span className="text-[#17281E] dark:text-[#F4F8F4] font-bold">
                        {formatAudioDuration(editedLengthSec)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!decodedBuffer || cleanupBusy}
                    onClick={() => void handleSmartCleanupSelected()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                    title="Trim head and tail silence and add gentle fades automatically"
                  >
                    {cleanupBusy ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Wand2 size={13} />
                    )}
                    <span>{cleanupBusy ? 'Cleaning...' : 'Clean Silence'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSendToStory()}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                    title="Save edits and open Story mode to place this audio clip"
                  >
                    <Clapperboard size={13} />
                    <span>Send to Story</span>
                  </button>
                </div>
              </div>

              {cleanupSummary && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#2BB673]/15 border-2 border-[#2BB673]/45 text-xs font-bold text-[#14532D] dark:text-[#86EFAC]">
                  <span>{cleanupSummary}</span>
                  <button
                    type="button"
                    onClick={() => setCleanupSummary(null)}
                    aria-label="Dismiss cleanup notice"
                    className="p-0.5 hover:opacity-75"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              {/* Waveform Canvas & Transport */}
              <section className={`rounded-2xl p-3.5 space-y-3 ${EMBOSSED_PANEL_CLASS}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        isAuditioning ? stopEditorAudition() : void playEditorAudition(false)
                      }
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs whitespace-nowrap ${EMBOSSED_TAB_BASE} ${
                        isAuditioning
                          ? 'bg-[#EF4444] border-[#7F1D1D] text-white font-extrabold hover:bg-[#DC2626]'
                          : EMBOSSED_TAB_GREEN
                      }`}
                    >
                      {isAuditioning ? (
                        <>
                          <Pause size={13} fill="currentColor" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Play size={13} fill="currentColor" />
                          <span>Play</span>
                        </>
                      )}
                    </button>

                    {showLoopControls && (
                      <button
                        type="button"
                        onClick={() => void playEditorAudition(true)}
                        title="Hear the end of your loop wrap seamlessly back to the start"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                      >
                        <Disc3 size={13} className="text-[#F3C454]" />
                        <span>Test Loop Seam</span>
                      </button>
                    )}

                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] cursor-pointer whitespace-nowrap">
                      <input
                        type="checkbox"
                        checked={draft.loop}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, loop: e.target.checked }))
                        }
                        className="accent-[#F3C454]"
                      />
                      <span>Loop</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-bold tabular-nums">
                    <span className="text-[#3C5C47] dark:text-[#A4BFA9]">Zoom {zoom}x</span>
                    <input
                      type="range"
                      min={1}
                      max={12}
                      step={1}
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                      className="w-24 accent-[#F3C454]"
                      aria-label="Waveform zoom"
                    />
                  </div>
                </div>

                {/* Interactive Waveform Canvas */}
                <div
                  className="relative rounded-xl overflow-hidden border-[3px] bg-[#EBF4E9] dark:bg-[#0B1710]"
                  style={{ borderColor: draftColor }}
                >
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={handleCanvasPointerUp}
                    onPointerCancel={handleCanvasPointerUp}
                    className="w-full h-44 block cursor-crosshair touch-none"
                  />
                  {bufferLoading && (
                    <div className="absolute inset-0 bg-[#0A160E]/60 flex items-center justify-center text-xs font-bold text-white">
                      Decoding waveform...
                    </div>
                  )}
                </div>

                {zoom > 1 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9] whitespace-nowrap">
                      Pan View
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={scrollFrac}
                      onChange={(e) => setScrollFrac(Number(e.target.value))}
                      className="flex-1 accent-[#F3C454]"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#3C5C47] dark:text-[#A4BFA9] tabular-nums">
                  <span>Drag green IN / amber OUT handles to trim</span>
                  <span>
                    {playheadSec.toFixed(2)}s · {draft.trimStartSec.toFixed(2)}s →{' '}
                    {draft.trimEndSec.toFixed(2)}s ({editedLengthSec.toFixed(2)}s)
                  </span>
                </div>
              </section>

              {/* Contextual Trim & Details Card */}
              <section className={`rounded-2xl p-4 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                {/* Row 1: Name, Section, Tag, Speaker (Voice) OR Fade Curve */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                  <div className="space-y-1">
                    <FieldLabel text="Clip Name" />
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, name: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] focus:outline-none focus:ring-2 focus:ring-[#F3C454]/60"
                    />
                  </div>

                  <div className="space-y-1">
                    <FieldLabel text="Section" />
                    <select
                      value={draft.kind}
                      onChange={(e) => {
                        const nextKind = e.target.value as AudioAssetKind;
                        const nextBucket =
                          AUDIO_BUCKETS.find((b) => b.id === nextKind) ?? AUDIO_BUCKETS[1];
                        setDraft((prev) => ({
                          ...prev,
                          kind: nextKind,
                          category: nextBucket.defaultCategory,
                          loop: nextBucket.defaultLoop,
                          showBeatGrid: nextKind === 'music',
                        }));
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                    >
                      {AUDIO_BUCKETS.map((b) => (
                        <option key={b.id} value={b.id} className="bg-white dark:bg-[#15251B]">
                          {b.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <FieldLabel text="Tag" />
                    <select
                      value={draft.category}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          category: e.target.value as AudioCategory,
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                    >
                      {draftCategories.map((cat) => (
                        <option key={cat.id} value={cat.id} className="bg-white dark:bg-[#15251B]">
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {draft.kind === 'voice' ? (
                    <div className="space-y-1">
                      <FieldLabel text="Speaker" />
                      <input
                        type="text"
                        list="sound-studio-speakers"
                        value={draft.speaker}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, speaker: e.target.value }))
                        }
                        placeholder="Character name..."
                        className="w-full px-3 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] focus:outline-none focus:ring-2 focus:ring-[#2BB673]/60"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <FieldLabel text="Fade Curve" />
                      <select
                        value={draft.fadeCurve}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            fadeCurve: e.target.value as AudioFadeCurve,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        <option value="smooth" className="bg-white dark:bg-[#15251B]">
                          Smooth Cosine
                        </option>
                        <option value="linear" className="bg-white dark:bg-[#15251B]">
                          Linear Ramp
                        </option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Row 2: Trim Start / End / Length & Fade In / Out / Loop Crossfade */}
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5 pt-2 border-t-2 border-[#365B43]/40">
                  <div className="space-y-1">
                    <FieldLabel text="Start (s)" />
                    <input
                      type="number"
                      step={0.05}
                      min={0}
                      max={Math.max(0, draft.trimEndSec - 0.05)}
                      value={Number(draft.trimStartSec.toFixed(3))}
                      onChange={(e) => {
                        const v = Math.max(
                          0,
                          Math.min(draft.trimEndSec - 0.05, Number(e.target.value) || 0)
                        );
                        setDraft((prev) => ({ ...prev, trimStartSec: v }));
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldLabel text="End (s)" />
                    <input
                      type="number"
                      step={0.05}
                      min={draft.trimStartSec + 0.05}
                      max={bufferDuration}
                      value={Number(draft.trimEndSec.toFixed(3))}
                      onChange={(e) => {
                        const v = Math.min(
                          bufferDuration,
                          Math.max(
                            draft.trimStartSec + 0.05,
                            Number(e.target.value) || bufferDuration
                          )
                        );
                        setDraft((prev) => ({ ...prev, trimEndSec: v }));
                      }}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldLabel text="Length" />
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-extrabold tabular-nums text-[#17281E] dark:text-[#F4F8F4]">
                      {editedLengthSec.toFixed(2)}s
                    </div>
                  </div>
                  <div className="space-y-1">
                    <FieldLabel text="Fade In (s)" />
                    <input
                      type="number"
                      step={0.02}
                      min={0}
                      max={Math.min(4, Number((editedLengthSec * 0.45).toFixed(2)))}
                      value={Number(draft.fadeInSec.toFixed(2))}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          fadeInSec: Math.max(
                            0,
                            Math.min(editedLengthSec * 0.45, Number(e.target.value) || 0)
                          ),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                    />
                  </div>
                  <div className="space-y-1">
                    <FieldLabel text="Fade Out (s)" />
                    <input
                      type="number"
                      step={0.02}
                      min={0}
                      max={Math.min(4, Number((editedLengthSec * 0.45).toFixed(2)))}
                      value={Number(draft.fadeOutSec.toFixed(2))}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          fadeOutSec: Math.max(
                            0,
                            Math.min(editedLengthSec * 0.45, Number(e.target.value) || 0)
                          ),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                    />
                  </div>
                  {showLoopControls && (
                    <div className="space-y-1">
                      <FieldLabel
                        text={`Loop Crossfade (${Math.round(draft.loopCrossfadeSec * 1000)}ms)`}
                      />
                      <input
                        type="range"
                        min={0}
                        max={0.12}
                        step={0.005}
                        value={draft.loopCrossfadeSec}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            loopCrossfadeSec: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-[#2DD4BF] mt-2"
                      />
                    </div>
                  )}
                </div>

                {/* Row 3: Volume & Quick Actions */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t-2 border-[#365B43]/30">
                  <div className="flex items-center gap-2 min-w-[200px]">
                    <Volume2 size={14} className="text-[#3C5C47] dark:text-[#A4BFA9] shrink-0" />
                    <input
                      type="range"
                      min={0.1}
                      max={1.8}
                      step={0.05}
                      value={draft.volume}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, volume: Number(e.target.value) }))
                      }
                      aria-label="Clip volume"
                      className="w-32 accent-[#F3C454]"
                    />
                    <span className="text-xs font-extrabold tabular-nums w-10 text-[#17281E] dark:text-[#F4F8F4]">
                      {Math.round(draft.volume * 100)}%
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={draft.normalize}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, normalize: e.target.checked }))
                        }
                        className="accent-[#F3C454]"
                      />
                      <span>Balance Volume</span>
                    </label>

                    <button
                      type="button"
                      disabled={!decodedBuffer}
                      onClick={handleZeroCrossingSnap}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                      title="Align start and end cuts to silence crossings to prevent clicks"
                    >
                      Clean Cut Points
                    </button>

                    <button
                      type="button"
                      onClick={handleResetDraft}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Voice-Only Act & Re-Voice Character Transformer */}
              {showRevoiceStudio && (
                <section className={`rounded-2xl p-4 space-y-3.5 ${EMBOSSED_PANEL_CLASS}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles size={15} className="text-[#2BB673] shrink-0" />
                      <div className="min-w-0">
                        <h3 className="text-xs font-black uppercase tracking-wider text-[#17281E] dark:text-[#F4F8F4]">
                          Act &amp; Re-Voice
                        </h3>
                        <p className="text-[11px] font-medium text-[#41644D] dark:text-[#9CB8A5]">
                          Re-perform this line in a brand-new character voice while keeping your acting and cues.
                        </p>
                      </div>
                    </div>

                    {savingVoiceCard ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={voiceCardDraftName}
                          onChange={(e) => setVoiceCardDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveVoiceCard();
                          }}
                          placeholder="Character name..."
                          className="w-36 px-2.5 py-1 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-[11px] font-bold text-[#17281E] dark:text-[#F4F8F4]"
                        />
                        <button
                          type="button"
                          onClick={handleSaveVoiceCard}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setSavingVoiceCard(false)}
                          className="p-1 text-[#41644D] dark:text-[#9CB8A5] hover:text-slate-900 dark:hover:text-white"
                          aria-label="Cancel save voice card"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceCardDraftName(draft.speaker.trim() || revoiceLabel.trim());
                          setSavingVoiceCard(true);
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                        title="Save this persona as a reusable character Voice Card"
                      >
                        <Save size={12} />
                        <span>Save Voice Card</span>
                      </button>
                    )}
                  </div>

                  {/* Saved Character Voice Cards */}
                  {voiceCards.length > 0 && (
                    <div className="space-y-1">
                      <FieldLabel text="Saved Character Voices" />
                      <div className="flex flex-wrap gap-1.5">
                        {voiceCards.map((card) => {
                          const active = activeVoiceCardId === card.id;
                          return (
                            <div
                              key={card.id}
                              className={`inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-xl text-[11px] font-extrabold border-2 transition ${
                                active
                                  ? 'bg-[#2BB673]/25 border-[#2BB673] text-[#14532D] dark:text-[#86EFAC]'
                                  : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43]/70 text-[#17281E] dark:text-[#F4F8F4]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => applyVoiceCard(card)}
                                className="cursor-pointer whitespace-nowrap"
                                title={card.personaStyle}
                              >
                                {card.name}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVoiceCard(card.id)}
                                aria-label={`Remove ${card.name} voice card`}
                                className="p-0.5 rounded opacity-60 hover:opacity-100"
                              >
                                <X size={11} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick Archetype Picks */}
                  <div className="space-y-1">
                    <FieldLabel text="Character Archetypes" />
                    <div className="flex flex-wrap gap-1.5">
                      {STARTER_VOICE_ARCHETYPES.map((arch) => {
                        const active = activeVoiceCardId === arch.id;
                        return (
                          <button
                            key={arch.id}
                            type="button"
                            onClick={() => applyVoiceCard(arch)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border-2 cursor-pointer transition ${
                              active
                                ? 'bg-[#F3C454] border-[#2F503B] text-[#171C18]'
                                : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43]/60 text-[#3C5C47] dark:text-[#A4BFA9] hover:border-[#F3C454]'
                            }`}
                            title={arch.personaStyle}
                          >
                            {arch.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Base Voice + Language + Persona Prompt */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <FieldLabel text="Voice Timber" />
                      <select
                        value={revoiceBaseVoice}
                        onChange={(e) => setRevoiceBaseVoice(e.target.value as TtsVoiceName)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        {TTS_VOICE_OPTIONS.map((v) => (
                          <option key={v.id} value={v.id} className="bg-white dark:bg-[#15251B]">
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <FieldLabel text="Language / Accent" />
                      <select
                        value={revoiceLanguage}
                        onChange={(e) => setRevoiceLanguage(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        {TTS_LANGUAGE_OPTIONS.map((l) => (
                          <option key={l.code} value={l.code} className="bg-white dark:bg-[#15251B]">
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <FieldLabel text="Character Personality & Tone" />
                    <textarea
                      rows={2}
                      value={revoicePersona}
                      onChange={(e) => {
                        setRevoicePersona(e.target.value);
                        setActiveVoiceCardId(null);
                      }}
                      placeholder="Describe any voice you imagine (e.g. gravelly sleepy old badger, gentle warm chuckles, slow rambling pace)..."
                      className="w-full px-3 py-2 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] focus:outline-none focus:border-[#2BB673] resize-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={revoicePreserveActing}
                        onChange={(e) => setRevoicePreserveActing(e.target.checked)}
                        className="accent-[#2BB673]"
                      />
                      <span>Keep my emotion, pacing &amp; cues</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {compareOriginalId && (
                        <button
                          type="button"
                          onClick={() => {
                            AudioEngine.unlock();
                            void AudioEngine.playClip(compareOriginalId, {
                              channelKey: 'audio_studio_card',
                            });
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                          title="Compare against the original recorded take"
                        >
                          <Play size={12} fill="currentColor" />
                          <span>Hear Original</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={revoiceBusy}
                        onClick={() => void handleActAndRevoice(false)}
                        className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-extrabold disabled:opacity-50 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                      >
                        {revoiceBusy ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Sparkles size={13} />
                        )}
                        <span>{revoiceBusy ? 'Re-Voicing...' : 'Re-Voice This Clip'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Tweak Script & Acting Result Strip */}
                  {(revoiceScript || revoiceActingNotes) && (
                    <div className="p-3 rounded-xl bg-[#D1E2CE]/70 dark:bg-[#0F1C14]/85 border-2 border-[#365B43]/50 space-y-2">
                      {revoiceActingNotes && (
                        <div className="text-[11px] font-bold text-[#3C5C47] dark:text-[#A4BFA9]">
                          Detected acting: <span className="text-[#17281E] dark:text-[#F4F8F4]">{revoiceActingNotes}</span>
                        </div>
                      )}
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <FieldLabel text="Spoken Line & Vocal Cues" />
                          <div className="flex flex-wrap gap-1">
                            {TTS_VOCAL_BURST_CHIPS.slice(0, 5).map((chip) => (
                              <button
                                key={chip.tag}
                                type="button"
                                onClick={() => handleInsertBurstCue(chip.tag)}
                                title={chip.hint}
                                className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-white/70 dark:bg-[#193022] border border-[#365B43]/40 text-[#17281E] dark:text-[#A4BFA9] hover:border-[#2BB673] cursor-pointer"
                              >
                                {chip.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <textarea
                          ref={revoiceScriptRef}
                          rows={2}
                          value={revoiceScript}
                          onChange={(e) => setRevoiceScript(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white/85 dark:bg-[#15251B] border border-[#365B43]/60 text-xs font-bold text-[#17281E] dark:text-[#F4F8F4] resize-none"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={revoiceBusy || !revoiceScript.trim()}
                          onClick={() => void handleActAndRevoice(true)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold disabled:opacity-50 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                        >
                          {revoiceBusy ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <RotateCcw size={12} />
                          )}
                          <span>Regenerate from Edited Line</span>
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Music-Only Beat & Bar Loop Card */}
              {showBeatTools && (
                <section className={`rounded-2xl p-4 space-y-3 ${EMBOSSED_PANEL_CLASS}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Activity size={14} className="text-[#E0A82C] dark:text-[#F3C454]" />
                      <h3 className="text-xs font-black uppercase tracking-wider text-[#17281E] dark:text-[#F4F8F4]">
                        Music Beat &amp; Bar Loop
                      </h3>
                      {beatConfidence !== null && (
                        <span className="text-[11px] font-bold text-[#16A34A] dark:text-[#4ADE80] tabular-nums">
                          {Math.round(beatConfidence * 100)}% match
                        </span>
                      )}
                      {quantizedBarsLabel && (
                        <span className="text-[11px] font-extrabold text-[#B87D14] dark:text-[#F3C454]">
                          · {quantizedBarsLabel}
                        </span>
                      )}
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#17281E] dark:text-[#F4F8F4] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.showBeatGrid}
                        onChange={(e) =>
                          setDraft((prev) => ({ ...prev, showBeatGrid: e.target.checked }))
                        }
                        className="accent-[#F3C454]"
                      />
                      <span>Show Grid</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!decodedBuffer}
                      onClick={handleDetectBeats}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap normal-case disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                    >
                      <Wand2 size={13} />
                      <span>Detect BPM</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTapTempo}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                    >
                      Tap Tempo
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                    <div className="space-y-1">
                      <FieldLabel text="Tempo (BPM)" />
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={40}
                          max={240}
                          step={0.5}
                          value={draft.bpm}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              bpm: Math.max(40, Math.min(240, Number(e.target.value) || 120)),
                              showBeatGrid: true,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-extrabold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              bpm: Math.max(40, Number((prev.bpm / 2).toFixed(1))),
                            }))
                          }
                          title="Half tempo"
                          className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                        >
                          ÷2
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              bpm: Math.min(240, Number((prev.bpm * 2).toFixed(1))),
                            }))
                          }
                          title="Double tempo"
                          className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                        >
                          ×2
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <FieldLabel text="Meter" />
                      <select
                        value={draft.beatsPerBar}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            beatsPerBar: Number(e.target.value) as AudioBeatSignature,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold text-[#17281E] dark:text-[#F4F8F4]"
                      >
                        <option value={3} className="bg-white dark:bg-[#15251B]">
                          3 / 4
                        </option>
                        <option value={4} className="bg-white dark:bg-[#15251B]">
                          4 / 4
                        </option>
                        <option value={6} className="bg-white dark:bg-[#15251B]">
                          6 / 8
                        </option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <FieldLabel text="Offset (s)" />
                      <input
                        type="number"
                        step={0.01}
                        min={0}
                        max={bufferDuration}
                        value={Number(draft.beatOffsetSec.toFixed(3))}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            beatOffsetSec: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] text-xs font-bold tabular-nums text-[#17281E] dark:text-[#F4F8F4]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!decodedBuffer}
                      onClick={handleQuantizeLoopToBars}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
                    >
                      <span>Snap Loop to Bars</span>
                    </button>
                  </div>
                </section>
              )}

              {/* Save Footer */}
              <section
                className={`rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2.5 ${EMBOSSED_PANEL_CLASS}`}
              >
                <div>
                  {confirmDeleteId === selectedClip.id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#B91C1C] dark:text-[#FCA5A5]">
                        Delete this clip?
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteClip(selectedClip)}
                        className="px-2.5 py-1 rounded-lg text-xs font-black bg-[#F2545B] text-white"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedClip.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-[#B91C1C] dark:text-[#FCA5A5] ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!decodedBuffer}
                    onClick={() => void handleSaveNewEdit()}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <Copy size={13} />
                    <span>Save as New Clip</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSaveInPlace()}
                    className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                  >
                    <Save size={13} />
                    <span>
                      {selectedClip.source === 'library' ? 'Save Settings' : 'Save Changes'}
                    </span>
                  </button>
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    </div>
  );
};
