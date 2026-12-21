import { useEffect, useState } from 'react';
import type {
  StoryFaceHeadPose,
  StorySceneKeyframe,
  StorySceneState,
  StorySpeechTrackClip,
} from '../../types/maker';
import {
  computeEnvelope,
  makeId,
  type DialogueWord,
  type FaceParams,
  type PhonemeChip,
} from '../../three/animation/voiceDirector';
import { AudioEngine } from '../../utils/audio/audio';
import { clampNum } from './storyHelpers';

// ============================================================================
// 1. REAL AUDIO WAVEFORM EXTRACTION & CACHE
// ============================================================================

const waveformPeaksCache = new Map<string, number[]>();
const waveformPending = new Map<string, Promise<number[] | null>>();

/**
 * Downsamples an AudioBuffer into `barCount` normalized peak heights (0.06..1.0)
 * using RMS+peak blending so quiet consonants and loud vowels are both legible.
 */
export function extractWaveformPeaksFromBuffer(
  buffer: AudioBuffer,
  barCount = 96
): number[] {
  const count = Math.max(12, Math.min(256, Math.round(barCount)));
  const ch = buffer.getChannelData(0);
  const total = ch.length;
  if (total === 0) return new Array(count).fill(0.08);

  const raw = new Float32Array(count);
  let globalMax = 0.001;
  const step = total / count;

  for (let b = 0; b < count; b++) {
    const start = Math.floor(b * step);
    const end = Math.min(total, Math.max(start + 1, Math.floor((b + 1) * step)));
    const stride = Math.max(1, Math.floor((end - start) / 64));
    let peak = 0;
    let sumSq = 0;
    let samples = 0;
    for (let i = start; i < end; i += stride) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
      sumSq += v * v;
      samples++;
    }
    const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
    const val = peak * 0.65 + rms * 0.55;
    raw[b] = val;
    if (val > globalMax) globalMax = val;
  }

  const out: number[] = new Array(count);
  for (let b = 0; b < count; b++) {
    const norm = raw[b] / globalMax;
    // Slight gamma lift so subtle syllables remain readable above phoneme chips
    out[b] = clampNum(Math.pow(norm, 0.78), 0.06, 1);
  }
  return out;
}

export async function loadWaveformPeaks(
  audioClipId: string,
  barCount = 96
): Promise<number[] | null> {
  if (!audioClipId) return null;
  const cached = waveformPeaksCache.get(audioClipId);
  if (cached) return cached;

  const inflight = waveformPending.get(audioClipId);
  if (inflight) return inflight;

  const p = (async () => {
    try {
      const res = await AudioEngine.getClipBuffer(audioClipId);
      if (res.buffer) {
        const peaks = extractWaveformPeaksFromBuffer(res.buffer, barCount);
        waveformPeaksCache.set(audioClipId, peaks);
        return peaks;
      }
      if (res.meta?.waveformPeaks && res.meta.waveformPeaks.length > 0) {
        const peaks = res.meta.waveformPeaks.map((v) => clampNum(v, 0.06, 1));
        waveformPeaksCache.set(audioClipId, peaks);
        return peaks;
      }
      return null;
    } catch {
      return null;
    } finally {
      waveformPending.delete(audioClipId);
    }
  })();

  waveformPending.set(audioClipId, p);
  return p;
}

/**
 * React hook that resolves real decoded waveform peak arrays for a list of audioClipIds
 * and caches them in memory across timeline re-renders.
 */
export function useAudioClipWaveforms(
  clipIds: string[]
): Record<string, number[]> {
  const uniqueKey = Array.from(new Set(clipIds.filter(Boolean)))
    .sort()
    .join('|');

  const [waveMap, setWaveMap] = useState<Record<string, number[]>>(() => {
    const init: Record<string, number[]> = {};
    for (const id of clipIds) {
      if (!id) continue;
      const cached = waveformPeaksCache.get(id);
      if (cached) init[id] = cached;
    }
    return init;
  });

  useEffect(() => {
    if (!uniqueKey) return;
    const ids = uniqueKey.split('|').filter(Boolean);
    let cancelled = false;

    const missing = ids.filter((id) => !waveformPeaksCache.has(id));
    if (missing.length === 0) {
      setWaveMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const id of ids) {
          const cached = waveformPeaksCache.get(id);
          if (cached && next[id] !== cached) {
            next[id] = cached;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      return;
    }

    void Promise.all(
      missing.map(async (id) => {
        const peaks = await loadWaveformPeaks(id, 96);
        return { id, peaks };
      })
    ).then((results) => {
      if (cancelled) return;
      setWaveMap((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const { id, peaks } of results) {
          if (peaks && next[id] !== peaks) {
            next[id] = peaks;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [uniqueKey]);

  return waveMap;
}

// ============================================================================
// 2. AUDIO SCRUBBING GRAINS (DAW / EXPOSURE-SHEET STYLE)
// ============================================================================

let lastScrubGrainMs = 0;
let activeScrubSource: AudioBufferSourceNode | null = null;
let activeScrubGain: GainNode | null = null;

export function stopAudioScrubGrain(): void {
  const ctx = AudioEngine.getContext();
  if (activeScrubGain && ctx) {
    try {
      const now = ctx.currentTime;
      activeScrubGain.gain.cancelScheduledValues(now);
      activeScrubGain.gain.setValueAtTime(activeScrubGain.gain.value, now);
      activeScrubGain.gain.linearRampToValueAtTime(0.0001, now + 0.012);
    } catch {
      /* ignore */
    }
  }
  if (activeScrubSource) {
    const src = activeScrubSource;
    activeScrubSource = null;
    activeScrubGain = null;
    try {
      src.stop((ctx?.currentTime ?? 0) + 0.015);
    } catch {
      /* already stopped */
    }
  }
}

/**
 * Plays a softly enveloped ~55ms audio micro-grain at the exact scrub position
 * across active speech clips (prioritized) or audio track items.
 */
export function playStoryAudioScrubGrain(
  sceneState: StorySceneState,
  timeNorm: number
): void {
  if (AudioEngine.isMuted()) return;
  const nowMs = performance.now();
  if (nowMs - lastScrubGrainMs < 46) return;
  lastScrubGrainMs = nowMs;

  const sceneDur = Math.max(0.5, sceneState.duration);
  const sceneTimeSec = clampNum(timeNorm, 0, 1) * sceneDur;

  let targetClipId: string | null = null;
  let localOffsetSec = 0;
  let volume = 0.85;

  // 1. Prioritize character speech clips under the playhead
  for (const item of sceneState.items) {
    if (!item.visible || item.kind !== 'character' || !item.speechClips?.length) continue;
    for (const sc of item.speechClips) {
      if (!sc.audioClipId || sc.muted) continue;
      const scStartSec = clampNum(sc.startTimeNorm, 0, 0.99) * sceneDur;
      const scDurSec = Math.max(0.2, sc.durationSec);
      if (sceneTimeSec >= scStartSec && sceneTimeSec <= scStartSec + scDurSec) {
        targetClipId = sc.audioClipId;
        localOffsetSec = sceneTimeSec - scStartSec;
        volume = clampNum(sc.volume ?? 1, 0.05, 1) * 0.85;
        break;
      }
    }
    if (targetClipId) break;
  }

  // 2. Fallback to standard Audio track items under the playhead
  if (!targetClipId) {
    for (const item of sceneState.items) {
      if (!item.visible || item.kind !== 'audio' || !item.audioClipId) continue;
      const clipStartSec = clampNum(item.clipStart, 0, 0.99) * sceneDur;
      const clipDurSec = Math.max(0.05, item.clipDuration) * sceneDur;
      if (sceneTimeSec >= clipStartSec && sceneTimeSec <= clipStartSec + clipDurSec) {
        targetClipId = item.audioClipId;
        const trimOffset = clampNum(item.clipTrimStart ?? 0, 0, 0.9) * sceneDur;
        localOffsetSec = trimOffset + (sceneTimeSec - clipStartSec);
        volume = clampNum(item.volume ?? 0.8, 0.05, 1) * 0.72;
        break;
      }
    }
  }

  if (!targetClipId) return;

  const clipId = targetClipId;
  void AudioEngine.getClipBuffer(clipId).then(({ buffer }) => {
    if (!buffer) return;
    const ctx = AudioEngine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const grainDurSec = 0.062;
    const safeOffset = clampNum(
      localOffsetSec,
      0,
      Math.max(0, buffer.duration - 0.015)
    );
    const playDur = Math.min(grainDurSec, Math.max(0.015, buffer.duration - safeOffset));

    // Softly fade out previous grain to avoid clicks
    stopAudioScrubGrain();

    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buffer;

    const now = ctx.currentTime;
    const attack = Math.min(0.009, playDur * 0.25);
    const release = Math.min(0.02, playDur * 0.42);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + attack);
    gain.gain.setValueAtTime(volume, now + Math.max(attack, playDur - release));
    gain.gain.linearRampToValueAtTime(0.0001, now + playDur);

    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(now, safeOffset, playDur + 0.005);

    activeScrubSource = src;
    activeScrubGain = gain;
    src.onended = () => {
      if (activeScrubSource === src) {
        activeScrubSource = null;
        activeScrubGain = null;
      }
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        /* ignore */
      }
    };
  });
}

// ============================================================================
// 3. DRAGGABLE WORD EDGE & PHONEME DIVIDER TIMING HELPERS
// ============================================================================

/**
 * Resizes a single word's left or right edge in local clip seconds while keeping
 * it clamped neatly against neighboring words and the clip boundaries.
 */
export function resizeSpeechWordEdge(
  words: DialogueWord[],
  wordId: string,
  edge: 'left' | 'right',
  nextLocalSec: number,
  clipDurationSec: number
): DialogueWord[] {
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx < 0) return words;

  const minWordDur = 0.055;
  const minGap = 0.006;
  const prevWord = idx > 0 ? words[idx - 1] : null;
  const nextWord = idx < words.length - 1 ? words[idx + 1] : null;
  const cur = words[idx];

  let start = cur.start;
  let end = cur.end;

  if (edge === 'left') {
    const minStart = prevWord ? prevWord.end + minGap : 0;
    const maxStart = Math.max(minStart, end - minWordDur);
    start = Number(clampNum(nextLocalSec, minStart, maxStart).toFixed(3));
  } else {
    const maxEnd = nextWord ? nextWord.start - minGap : Math.max(0.1, clipDurationSec);
    const minEnd = Math.min(maxEnd, start + minWordDur);
    end = Number(clampNum(nextLocalSec, minEnd, maxEnd).toFixed(3));
  }

  return words.map((w, i) => (i === idx ? { ...w, start, end } : w));
}

/**
 * Adjusts the boundary divider between `chips[leftChipIndex]` and `chips[leftChipIndex + 1]`
 * inside a word, preserving their combined weight sum so surrounding chips stay anchored.
 */
export function resizePhonemeChipDivider(
  words: DialogueWord[],
  wordId: string,
  leftChipIndex: number,
  origLeftWeight: number,
  origRightWeight: number,
  deltaWeight: number
): DialogueWord[] {
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx < 0) return words;
  const word = words[idx];
  if (leftChipIndex < 0 || leftChipIndex >= word.chips.length - 1) return words;

  const combined = Math.max(0.36, origLeftWeight + origRightWeight);
  const minW = Math.min(0.16, combined * 0.2);
  const nextLeft = Number(clampNum(origLeftWeight + deltaWeight, minW, combined - minW).toFixed(3));
  const nextRight = Number(Math.max(minW, combined - nextLeft).toFixed(3));

  const nextChips = word.chips.map((c, ci) => {
    if (ci === leftChipIndex) return { ...c, weight: nextLeft };
    if (ci === leftChipIndex + 1) return { ...c, weight: nextRight };
    return c;
  });

  return words.map((w, i) => (i === idx ? { ...w, chips: nextChips } : w));
}

export const QUICK_INSERT_PHONEMES: { id: string; badge: string; label: string }[] = [
  { id: 'rest', badge: '·', label: 'Rest / Breath' },
  { id: 'mbp', badge: 'MBP', label: 'M / B / P Closure' },
  { id: 'ai', badge: 'AH', label: 'A / I Open' },
  { id: 'e', badge: 'EH', label: 'E' },
  { id: 'ee', badge: 'EE', label: 'EE Wide' },
  { id: 'oh', badge: 'OH', label: 'Open O' },
  { id: 'u', badge: 'OO', label: 'U / OO' },
  { id: 'fv', badge: 'FV', label: 'F / V' },
  { id: 'wq', badge: 'W', label: 'W / Q' },
  { id: 'cdg', badge: 'ST', label: 'S / T / D' },
];

/**
 * Splits a single phoneme chip inside a word into two equal-weight chips, preserving
 * total word duration and returning the new right-hand chip's id so the UI can focus it.
 */
export function splitSpeechPhonemeChip(
  words: DialogueWord[],
  wordId: string,
  chipId: string
): { words: DialogueWord[]; newChipId: string | null; centerFrac: number } {
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx < 0) return { words, newChipId: null, centerFrac: 0.5 };
  const word = words[idx];
  const baseChips: PhonemeChip[] =
    word.chips.length > 0
      ? word.chips
      : [{ id: chipId, phoneme: 'rest', weight: 1 }];
  const cIdx = baseChips.findIndex((c) => c.id === chipId);
  if (cIdx < 0) return { words, newChipId: null, centerFrac: 0.5 };

  const target = baseChips[cIdx];
  const origW = Math.max(0.24, target.weight ?? 1);
  const leftW = Number((origW * 0.5).toFixed(3));
  const rightW = Number((origW - leftW).toFixed(3));
  const newChipId = makeId('c');

  const nextChips: PhonemeChip[] = [
    ...baseChips.slice(0, cIdx),
    { ...target, weight: leftW },
    { id: newChipId, phoneme: target.phoneme, weight: rightW },
    ...baseChips.slice(cIdx + 1),
  ];

  const totalW = nextChips.reduce((s, c) => s + (c.weight ?? 1), 0) || 1;
  let beforeW = 0;
  for (let i = 0; i <= cIdx; i++) beforeW += nextChips[i].weight ?? 1;
  const centerFrac = (beforeW + rightW * 0.5) / totalW;

  const nextWords = words.map((w, i) => (i === idx ? { ...w, chips: nextChips } : w));
  return { words: nextWords, newChipId, centerFrac };
}

/**
 * Inserts a new phoneme chip (e.g. `rest` breath or `mbp` lip closure) at `insertIndex`
 * inside a word, borrowing a balanced slice of weight from adjacent chips so the word's
 * overall rhythm stays anchored to the audio waveform.
 */
export function insertSpeechPhonemeChipAt(
  words: DialogueWord[],
  wordId: string,
  insertIndex: number,
  phonemeId = 'rest'
): { words: DialogueWord[]; newChipId: string | null; centerFrac: number } {
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx < 0) return { words, newChipId: null, centerFrac: 0.5 };
  const word = words[idx];
  const baseChips: PhonemeChip[] =
    word.chips.length > 0
      ? word.chips.map((c) => ({ ...c, weight: Math.max(0.2, c.weight ?? 1) }))
      : [{ id: makeId('c'), phoneme: 'rest', weight: 1 }];

  const clampedIdx = clampNum(Math.round(insertIndex), 0, baseChips.length);
  const newChipId = makeId('c');

  // Choose a natural relative weight that borrows gently from neighbors
  const left = clampedIdx > 0 ? baseChips[clampedIdx - 1] : null;
  const right = clampedIdx < baseChips.length ? baseChips[clampedIdx] : null;
  const leftW = left?.weight ?? 0;
  const rightW = right?.weight ?? 0;
  let newWeight = 0.65;

  if (left && right) {
    const takeLeft = Math.min(leftW * 0.3, Math.max(0, leftW - 0.25));
    const takeRight = Math.min(rightW * 0.3, Math.max(0, rightW - 0.25));
    const borrowed = takeLeft + takeRight;
    if (borrowed >= 0.32) {
      baseChips[clampedIdx - 1] = { ...left, weight: Number((leftW - takeLeft).toFixed(3)) };
      baseChips[clampedIdx] = { ...right, weight: Number((rightW - takeRight).toFixed(3)) };
      newWeight = Number(borrowed.toFixed(3));
    } else {
      newWeight = Number(Math.min(0.8, Math.max(0.42, (leftW + rightW) * 0.35)).toFixed(3));
    }
  } else if (left) {
    const take = Math.min(leftW * 0.38, Math.max(0, leftW - 0.25));
    if (take >= 0.28) {
      baseChips[clampedIdx - 1] = { ...left, weight: Number((leftW - take).toFixed(3)) };
      newWeight = Number(take.toFixed(3));
    } else {
      newWeight = 0.6;
    }
  } else if (right) {
    const take = Math.min(rightW * 0.38, Math.max(0, rightW - 0.25));
    if (take >= 0.28) {
      baseChips[clampedIdx] = { ...right, weight: Number((rightW - take).toFixed(3)) };
      newWeight = Number(take.toFixed(3));
    } else {
      newWeight = 0.6;
    }
  }

  const nextChips: PhonemeChip[] = [
    ...baseChips.slice(0, clampedIdx),
    { id: newChipId, phoneme: phonemeId, weight: newWeight },
    ...baseChips.slice(clampedIdx),
  ];

  const totalW = nextChips.reduce((s, c) => s + (c.weight ?? 1), 0) || 1;
  let beforeW = 0;
  for (let i = 0; i < clampedIdx; i++) beforeW += nextChips[i].weight ?? 1;
  const centerFrac = (beforeW + newWeight * 0.5) / totalW;

  const nextWords = words.map((w, i) => (i === idx ? { ...w, chips: nextChips } : w));
  return { words: nextWords, newChipId, centerFrac };
}

/**
 * Deletes a phoneme chip from a word (keeping at least 1 chip) and folds its weight
 * into an adjacent chip so surrounding word edges remain anchored to the waveform.
 */
export function deleteSpeechPhonemeChip(
  words: DialogueWord[],
  wordId: string,
  chipId: string
): { words: DialogueWord[]; fallbackChipId: string | null; fallbackPhoneme: string | null } {
  const idx = words.findIndex((w) => w.id === wordId);
  if (idx < 0) return { words, fallbackChipId: null, fallbackPhoneme: null };
  const word = words[idx];
  if (word.chips.length <= 1) {
    return {
      words,
      fallbackChipId: word.chips[0]?.id ?? null,
      fallbackPhoneme: word.chips[0]?.phoneme ?? null,
    };
  }
  const cIdx = word.chips.findIndex((c) => c.id === chipId);
  if (cIdx < 0) return { words, fallbackChipId: null, fallbackPhoneme: null };

  const removedW = Math.max(0.16, word.chips[cIdx].weight ?? 1);
  const nextChips = word.chips.filter((_, i) => i !== cIdx).map((c) => ({ ...c }));
  const absorbIdx = cIdx > 0 ? cIdx - 1 : 0;
  nextChips[absorbIdx] = {
    ...nextChips[absorbIdx],
    weight: Number(((nextChips[absorbIdx].weight ?? 1) + removedW).toFixed(3)),
  };

  const nextWords = words.map((w, i) => (i === idx ? { ...w, chips: nextChips } : w));
  return {
    words: nextWords,
    fallbackChipId: nextChips[absorbIdx].id,
    fallbackPhoneme: nextChips[absorbIdx].phoneme,
  };
}

// ============================================================================
// 4. AUTO-EXPRESSIONS FROM VOCAL CUES & AUDIO PEAKS
// ============================================================================

export type VocalReactionCueKind =
  | 'laugh'
  | 'chuckle'
  | 'gasp'
  | 'sigh'
  | 'breath'
  | 'exclaim'
  | 'question'
  | 'peak';

export interface DetectedVocalCue {
  localSec: number;
  durationSec: number;
  kind: VocalReactionCueKind;
  intensity: number; // 0.3..1
  priority: number; // higher wins when deduplicating close cues
}

const VOCAL_TAG_REGEX = /<(laugh|chuckle|gasp|sigh|breath)>/gi;

function buildReactionPoseForCue(
  cue: DetectedVocalCue,
  baseExpressionId: string
): {
  expressionId: string;
  faceParams: Partial<FaceParams>;
  faceHeadPose: StoryFaceHeadPose;
} {
  const k = clampNum(cue.intensity, 0.35, 1);

  switch (cue.kind) {
    case 'laugh':
      return {
        expressionId: 'happy',
        faceParams: {
          attachMouth: false,
          browRaise: Number((0.36 * k).toFixed(2)),
          browOuter: Number((0.28 * k).toFixed(2)),
          eyeOpen: Number((0.86 - 0.12 * k).toFixed(2)),
          eyeSquint: Number((0.65 * k).toFixed(2)),
          smile: Number((0.82 * k).toFixed(2)),
          cheekPuff: Number((0.22 * k).toFixed(2)),
        },
        faceHeadPose: {
          tiltFBDeg: Number((-5.5 * k).toFixed(1)),
          tiltLRDeg: Number((5.2 * k).toFixed(1)),
        },
      };

    case 'chuckle':
      return {
        expressionId: 'happy',
        faceParams: {
          attachMouth: false,
          browRaise: Number((0.22 * k).toFixed(2)),
          eyeOpen: Number((0.92 - 0.08 * k).toFixed(2)),
          eyeSquint: Number((0.42 * k).toFixed(2)),
          smile: Number((0.58 * k).toFixed(2)),
        },
        faceHeadPose: {
          tiltFBDeg: Number((-2.8 * k).toFixed(1)),
          tiltLRDeg: Number((4.0 * k).toFixed(1)),
        },
      };

    case 'gasp':
      return {
        expressionId: 'surprised',
        faceParams: {
          attachMouth: false,
          browRaise: Number((0.85 * k).toFixed(2)),
          browInner: Number((0.52 * k).toFixed(2)),
          browMid: Number((0.68 * k).toFixed(2)),
          eyeOpen: Number((1.34 * k).toFixed(2)),
          upperLidOpen: Number((1.35 * k).toFixed(2)),
          eyeSquint: 0,
          smile: 0,
        },
        faceHeadPose: {
          tiltFBDeg: Number((-6.8 * k).toFixed(1)),
          tiltLRDeg: Number((-2.5 * k).toFixed(1)),
        },
      };

    case 'sigh':
      return {
        expressionId: 'sad',
        faceParams: {
          attachMouth: false,
          browRaise: Number((-0.12 * k).toFixed(2)),
          browInner: Number((0.42 * k).toFixed(2)),
          browOuter: Number((-0.25 * k).toFixed(2)),
          eyeOpen: Number((0.72 - 0.1 * k).toFixed(2)),
          upperLidOpen: Number((0.68 - 0.1 * k).toFixed(2)),
          eyeSquint: Number((0.2 * k).toFixed(2)),
          smile: Number((-0.18 * k).toFixed(2)),
        },
        faceHeadPose: {
          tiltFBDeg: Number((7.5 * k).toFixed(1)),
          tiltLRDeg: Number((-3.5 * k).toFixed(1)),
        },
      };

    case 'breath':
      return {
        expressionId: baseExpressionId,
        faceParams: {
          attachMouth: false,
          browRaise: Number((0.24 * k).toFixed(2)),
          eyeOpen: Number((1.08).toFixed(2)),
          nostrilFlare: Number((0.28 * k).toFixed(2)),
        },
        faceHeadPose: {
          tiltFBDeg: Number((-3.2 * k).toFixed(1)),
        },
      };

    case 'exclaim':
      return {
        expressionId: 'excited',
        faceParams: {
          attachMouth: false,
          browRaise: Number((0.54 * k).toFixed(2)),
          browMid: Number((0.35 * k).toFixed(2)),
          eyeOpen: Number((1.16).toFixed(2)),
          smile: Number((0.32 * k).toFixed(2)),
        },
        faceHeadPose: {
          tiltFBDeg: Number((4.5 * k).toFixed(1)),
          tiltLRDeg: Number((3.0 * k).toFixed(1)),
        },
      };

    case 'question':
      return {
        expressionId: 'confused',
        faceParams: {
          attachMouth: false,
          browRaise: Number((0.46 * k).toFixed(2)),
          browInner: Number((0.32 * k).toFixed(2)),
          browOuter: Number((0.28 * k).toFixed(2)),
          eyeOpen: Number((1.1).toFixed(2)),
        },
        faceHeadPose: {
          tiltLRDeg: Number((8.5 * k).toFixed(1)),
          tiltFBDeg: Number((-2.5 * k).toFixed(1)),
        },
      };

    case 'peak':
    default:
      return {
        expressionId: baseExpressionId,
        faceParams: {
          attachMouth: false,
          browRaise: Number((0.42 * k).toFixed(2)),
          browMid: Number((0.25 * k).toFixed(2)),
          eyeOpen: Number((1.08 + 0.1 * k).toFixed(2)),
          eyeSquint: Number((0.12 * k).toFixed(2)),
        },
        faceHeadPose: {
          tiltFBDeg: Number((4.0 * k).toFixed(1)),
          tiltLRDeg: Number((2.4 * k).toFixed(1)),
        },
      };
  }
}

/**
 * Detects explicit vocal cues (`<laugh>`, `<gasp>`, `<sigh>`, `<chuckle>`, `<breath>`, `!`, `?`)
 * and loud audio peaks from a speech clip's script + audio envelope, then generates smooth
 * `kind: 'face'` keyframes (with `attachMouth: false` so lip-sync stays untouched) for the
 * character's Emotions track.
 */
export function generateVocalReactionKeyframes(params: {
  clip: StorySpeechTrackClip;
  sceneDurationSec: number;
  audioEnv?: Float32Array | null;
  baseExpressionId?: string;
  baseFaceParams?: Partial<FaceParams>;
  baseHeadPose?: StoryFaceHeadPose;
}): StorySceneKeyframe[] {
  const {
    clip,
    sceneDurationSec,
    audioEnv,
    baseExpressionId = 'neutral',
    baseFaceParams,
    baseHeadPose,
  } = params;

  const safeSceneDur = Math.max(0.5, sceneDurationSec);
  const clipStartSec = clampNum(clip.startTimeNorm, 0, 0.98) * safeSceneDur;
  const clipDurSec = Math.max(0.3, clip.durationSec);
  const text = (clip.dialogueText ?? '').trim();

  const rawCues: DetectedVocalCue[] = [];

  // 1. Parse explicit Gemini TTS vocal tags (<laugh>, <chuckle>, <gasp>, <sigh>, <breath>)
  if (text.length > 0) {
    VOCAL_TAG_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = VOCAL_TAG_REGEX.exec(text)) !== null) {
      const kind = match[1].toLowerCase() as VocalReactionCueKind;
      // Map tag's preceding word count to aligned DialogueWord timestamp when possible
      const prefix = text.slice(0, match.index);
      const precedingWords = prefix
        .replace(/<[^>]+>/g, ' ')
        .replace(/\|[^|\n]+\|/g, ' ')
        .replace(/^[A-Za-z0-9 _-]+:\s*/gm, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;

      let localSec = (match.index / Math.max(1, text.length)) * clipDurSec;
      if (clip.words.length > 0) {
        if (precedingWords === 0) {
          localSec = Math.max(0.04, clip.words[0].start * 0.5);
        } else if (precedingWords >= clip.words.length) {
          const lastW = clip.words[clip.words.length - 1];
          localSec = Math.min(clipDurSec - 0.08, lastW.end + 0.04);
        } else {
          const prevW = clip.words[precedingWords - 1];
          const nextW = clip.words[precedingWords];
          localSec = (prevW.end + nextW.start) * 0.5;
        }
      }

      const cueDur =
        kind === 'laugh'
          ? 0.65
          : kind === 'sigh'
          ? 0.6
          : kind === 'gasp'
          ? 0.45
          : kind === 'chuckle'
          ? 0.48
          : 0.35;

      rawCues.push({
        localSec: clampNum(localSec, 0.02, Math.max(0.05, clipDurSec - 0.05)),
        durationSec: cueDur,
        kind,
        intensity: kind === 'gasp' || kind === 'laugh' ? 0.92 : 0.8,
        priority: 3,
      });
    }

    // 2. Detect exclamation (!) and question (?) inflections aligned to actual words
    if (clip.words.length > 0) {
      const spokenTokens = text
        .replace(/<[^>]+>/g, ' ')
        .replace(/^[A-Za-z0-9 _-]+:\s*/gm, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

      for (let i = 0; i < spokenTokens.length && i < clip.words.length; i++) {
        const tok = spokenTokens[i];
        const w = clip.words[i];
        if (!w) continue;
        if (tok.includes('!')) {
          rawCues.push({
            localSec: clampNum((w.start + w.end) * 0.5, 0.03, clipDurSec - 0.05),
            durationSec: Math.max(0.32, Math.min(0.55, w.end - w.start + 0.16)),
            kind: 'exclaim',
            intensity: 0.78,
            priority: 2,
          });
        } else if (tok.includes('?')) {
          rawCues.push({
            localSec: clampNum(w.start + (w.end - w.start) * 0.65, 0.03, clipDurSec - 0.05),
            durationSec: Math.max(0.36, Math.min(0.6, w.end - w.start + 0.2)),
            kind: 'question',
            intensity: 0.76,
            priority: 2,
          });
        }
      }
    }
  }

  // 3. Detect prominent loud peaks in audio envelope (works for recorded/uploaded voice too!)
  if (audioEnv && audioEnv.length >= 8) {
    let sum = 0;
    let maxVal = 0;
    for (let i = 0; i < audioEnv.length; i++) {
      sum += audioEnv[i];
      if (audioEnv[i] > maxVal) maxVal = audioEnv[i];
    }
    const mean = sum / audioEnv.length;
    const threshold = Math.max(0.34, mean * 1.65, maxVal * 0.62);
    const minPeakSpacingSec = 0.75;

    const candidates: { localSec: number; val: number }[] = [];
    for (let i = 2; i < audioEnv.length - 2; i++) {
      const v = audioEnv[i];
      if (
        v >= threshold &&
        v >= audioEnv[i - 1] &&
        v >= audioEnv[i + 1] &&
        v >= audioEnv[i - 2] &&
        v >= audioEnv[i + 2]
      ) {
        const localSec = (i / audioEnv.length) * clipDurSec;
        candidates.push({ localSec, val: v });
      }
    }

    candidates.sort((a, b) => b.val - a.val);
    const chosenPeaks: { localSec: number; val: number }[] = [];
    for (const c of candidates) {
      if (chosenPeaks.length >= 4) break;
      const tooClose = chosenPeaks.some(
        (p) => Math.abs(p.localSec - c.localSec) < minPeakSpacingSec
      );
      if (!tooClose) chosenPeaks.push(c);
    }

    for (const pk of chosenPeaks) {
      const normEnergy = clampNum((pk.val - mean) / Math.max(0.15, maxVal - mean), 0.4, 1);
      rawCues.push({
        localSec: clampNum(pk.localSec, 0.06, Math.max(0.08, clipDurSec - 0.08)),
        durationSec: 0.38,
        kind: 'peak',
        intensity: 0.55 + normEnergy * 0.35,
        priority: 1,
      });
    }
  }

  if (rawCues.length === 0) return [];

  // Deduplicate overlapping cues (higher priority wins)
  rawCues.sort((a, b) => b.priority - a.priority || a.localSec - b.localSec);
  const selected: DetectedVocalCue[] = [];
  for (const cue of rawCues) {
    const conflicts = selected.some((s) => Math.abs(s.localSec - cue.localSec) < 0.38);
    if (!conflicts) selected.push(cue);
  }
  selected.sort((a, b) => a.localSec - b.localSec);

  const baselineFace: Partial<FaceParams> = {
    ...(baseFaceParams ?? {}),
    attachMouth: false,
  };
  const baselineHead: StoryFaceHeadPose = {
    tiltFBDeg: baseHeadPose?.tiltFBDeg ?? 0,
    tiltLRDeg: baseHeadPose?.tiltLRDeg ?? 0,
    turnLRDeg: baseHeadPose?.turnLRDeg ?? 0,
  };

  const makeFaceKf = (
    suffix: string,
    timeSec: number,
    expressionId: string,
    faceParams: Partial<FaceParams>,
    faceHeadPose: StoryFaceHeadPose
  ): StorySceneKeyframe => ({
    id: `kf_vreact_${clip.id}_${suffix}`,
    time: Number(clampNum(timeSec / safeSceneDur, 0, 1).toFixed(4)),
    kind: 'face',
    curvePreset: 'smooth',
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    expressionId,
    faceParams,
    faceHeadPose,
  });

  const out: StorySceneKeyframe[] = [];

  // Optional clean baseline anchor right before the first reaction
  const firstCueAbs = clipStartSec + selected[0].localSec;
  const leadAnchorSec = Math.max(clipStartSec, firstCueAbs - 0.16);
  out.push(
    makeFaceKf('lead', leadAnchorSec, baseExpressionId, baselineFace, baselineHead)
  );

  for (let i = 0; i < selected.length; i++) {
    const cue = selected[i];
    const absSec = clipStartSec + cue.localSec;
    const pose = buildReactionPoseForCue(cue, baseExpressionId);

    // If there is a wide gap from the previous cue's settle, drop a quick pre-rise baseline
    if (i > 0) {
      const prevSettleSec = clipStartSec + selected[i - 1].localSec + selected[i - 1].durationSec * 0.7;
      if (absSec - prevSettleSec > 0.34) {
        out.push(
          makeFaceKf(
            `pre_${i}`,
            absSec - 0.15,
            baseExpressionId,
            baselineFace,
            baselineHead
          )
        );
      }
    }

    out.push(
      makeFaceKf(
        `cue_${i}_${cue.kind}`,
        absSec,
        pose.expressionId,
        pose.faceParams,
        pose.faceHeadPose
      )
    );

    // Settle back to baseline unless the next cue follows right away
    const nextAbsSec =
      i < selected.length - 1 ? clipStartSec + selected[i + 1].localSec : Infinity;
    const settleSec = Math.min(safeSceneDur, absSec + cue.durationSec * 0.72);
    if (nextAbsSec - settleSec > 0.18) {
      out.push(
        makeFaceKf(
          `settle_${i}`,
          settleSec,
          baseExpressionId,
          baselineFace,
          baselineHead
        )
      );
    }
  }

  return out.sort((a, b) => a.time - b.time);
}

/**
 * Convenience async helper that loads a clip's AudioBuffer (if present), computes its
 * RMS envelope, and generates auto-reaction Emotions keyframes.
 */
export async function buildVocalReactionsForClip(params: {
  clip: StorySpeechTrackClip;
  sceneDurationSec: number;
  baseExpressionId?: string;
  baseFaceParams?: Partial<FaceParams>;
  baseHeadPose?: StoryFaceHeadPose;
}): Promise<StorySceneKeyframe[]> {
  let audioEnv: Float32Array | null = null;
  if (params.clip.audioClipId) {
    try {
      const res = await AudioEngine.getClipBuffer(params.clip.audioClipId);
      if (res.buffer) {
        audioEnv = computeEnvelope(res.buffer.getChannelData(0), res.buffer.sampleRate);
      }
    } catch {
      audioEnv = null;
    }
  }
  return generateVocalReactionKeyframes({
    ...params,
    audioEnv,
  });
}
