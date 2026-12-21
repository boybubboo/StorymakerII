import type { MakerStore } from '../store/useMakerStore';
import type {
  AudioAssetKind,
  AudioBeatSignature,
  AudioCategory,
  AudioClipMeta,
  AudioFadeCurve,
  AudioMusicCategory,
  AudioSfxCategory,
} from '../types/maker';
import { AudioEngine } from '../utils/audio/audio';
import {
  analyzeAudioSignalForCleanup,
  type AudioSignalProfile,
} from '../utils/audio/audioDsp';
import {
  applyVariationToSynthPatch,
  renderSynthPatchToBuffer,
  sanitizeSynthPatchSpec,
  type SynthPatchSpec,
} from '../utils/audio/audioSynthPatch';
import {
  matchOrganicFoleyPreset,
  renderOrganicFoleyPreset,
} from '../utils/audio/organicFoleyEngine';
import { saveAudioRecord } from '../utils/audio/audioVault';
import { loadAiPreferences, runContextualAiGeneration } from './aiPreferences';
import {
  applyAudioScoreToStore,
  buildAudioScoreSnapshot,
} from './appliers/audioStudio';
import { buildContextualAiPrompts } from './contextPacks';

const VALID_SFX_CATEGORIES: readonly AudioSfxCategory[] = [
  'foley',
  'footsteps',
  'nature',
  'whimsy',
  'impact',
  'jump',
  'hit',
  'pickup',
  'magic',
  'ui',
  'environment',
  'custom',
];

const VALID_MUSIC_CATEGORIES: readonly AudioMusicCategory[] = [
  'warm',
  'playful',
  'calm',
  'wonder',
  'tense',
  'ending',
  'adventure',
  'battle',
  'victory',
  'mystery',
  'custom',
];

const VALID_VOICE_CATEGORIES = ['dialogue', 'narration', 'animal', 'reaction', 'custom'] as const;
const VALID_AMBIENCE_CATEGORIES = ['forest', 'water', 'hearth', 'weather', 'night', 'room', 'custom'] as const;

export interface GeneratedSynthResult {
  clips: AudioClipMeta[];
  spec: SynthPatchSpec;
  modelUsed: string;
}

export interface PreviewFoleyTake {
  meta: AudioClipMeta;
  buffer: AudioBuffer;
  wavBuffer: ArrayBuffer;
  peaks: number[];
}

export interface AuditionFoleyTakesResult {
  takes: PreviewFoleyTake[];
  baseName: string;
  isInstantOrganic: boolean;
}

/**
 * Generates N variations in memory without saving them to IndexedDB,
 * letting users audition Take 1 / 2 / 3 side by side and save only the keeper.
 */
export async function auditionSynthTakesWithAi(params: {
  prompt: string;
  retroMode?: boolean;
  count?: number;
}): Promise<AuditionFoleyTakesResult> {
  const { prompt, retroMode = false, count = 3 } = params;
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Describe the sound effect you want to create.');
  }

  const takeCount = Math.max(1, Math.min(3, count));
  const matchedPreset = matchOrganicFoleyPreset(cleanPrompt, retroMode);
  if (matchedPreset) {
    const takes: PreviewFoleyTake[] = [];
    for (let i = 0; i < takeCount; i++) {
      const rendered = await renderOrganicFoleyPreset({
        presetId: matchedPreset,
        variantIndex: i,
        totalVariants: takeCount,
      });
      takes.push({
        meta: rendered.meta,
        buffer: rendered.buffer,
        wavBuffer: rendered.wavBuffer,
        peaks: rendered.peaks,
      });
    }
    const baseName = takes[0]?.meta.name.replace(/ v1$/, '') ?? 'Organic Foley';
    return { takes, baseName, isInstantOrganic: true };
  }

  const prefs = loadAiPreferences();
  const systemPrompt = `You are a film & animation Foley sound designer using Web Audio synthesis (filtered noise bursts, gentle acoustic sine bubbles/droplets, and harmonic tones).
Your job is to craft realistic, organic, storytelling sound effects — NOT harsh retro arcade/game beeps or metallic thuds.
STRICT RULES:
- Return ONLY valid JSON matching the schema below. No markdown fences or commentary.
- For NATURAL/ORGANIC sounds: build primarily from layered "noise" elements using "pink", "white", or "brown" noise sculpted with gentle low-Q "bandpass", "highpass", or "lowpass" filter sweeps (filterQ 0.5..1.4).
- NEVER use square/sawtooth waves or harsh low metallic FM synthesis unless the user explicitly asks for metal, anvil, robot, laser, or retro/8-bit.
- ${retroMode ? 'RETRO MODE IS ON: Favor crisp square/triangle waveforms and set "bitCrush": 6.' : 'Set "bitCrush": 16 and "drive": 0 unless grit/distortion is specifically requested.'}
- Keep durationSec natural for animation (0.35s..2.2s for one-shot foley, 2.5s..6.0s for ambience beds).
- TARGET SCHEMA: { "name": string, "kind": "sfx"|"ambience"|"music", "category": string, "loop": boolean, "durationSec": number, "description": string, "echoDelaySec": number, "echoFeedback": number, "drive": number, "bitCrush": number, "normalize": true, "layers": [{ "type": "noise"|"oscillator"|"fm", "waveform": "sine"|"triangle"|"sawtooth"|"square", "noiseColor": "white"|"pink"|"brown", "startSec": number, "durationSec": number, "freqStart": number, "freqEnd": number, "freqCurve": "exponential"|"linear", "fmModFreq": number, "fmModDepth": number, "fmWaveform": "sine"|"triangle"|"square"|"sawtooth", "filterType": "none"|"lowpass"|"highpass"|"bandpass", "filterFreqStart": number, "filterFreqEnd": number, "filterQ": number, "attackSec": number, "decaySec": number, "sustainLevel": number, "releaseSec": number, "gain": number, "pan": number }] }`;

  const userPrompt = `Design an organic, realistic animated film foley sound for: "${cleanPrompt}".${
    retroMode ? ' Style: retro 8-bit chiptune.' : ' Avoid metallic FM tones or game-like beeps unless explicitly requested.'
  }`;

  const res = await runContextualAiGeneration({ prefs, systemPrompt, userPrompt });
  const baseSpec = sanitizeSynthPatchSpec(res.data, cleanPrompt.slice(0, 32), retroMode, cleanPrompt);

  const takes: PreviewFoleyTake[] = [];
  for (let i = 0; i < takeCount; i++) {
    const variantSpec = applyVariationToSynthPatch(baseSpec, i, takeCount);
    const rendered = await renderSynthPatchToBuffer(variantSpec);
    takes.push({
      meta: rendered.meta,
      buffer: rendered.buffer,
      wavBuffer: rendered.wavBuffer,
      peaks: rendered.peaks,
    });
  }
  return { takes, baseName: baseSpec.name, isInstantOrganic: false };
}

export async function generateSynthPatchWithAi(params: {
  prompt: string;
  retroMode?: boolean;
  variations?: 1 | 3;
}): Promise<GeneratedSynthResult> {
  const { prompt, retroMode = false, variations = 1 } = params;
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt) {
    throw new Error('Describe the sound effect or stinger you want to synthesize.');
  }

  // Use physically modeled stereo foley directly for natural sounds (water splash, rain, footsteps,
  // leaves, wind, wooden door creak, hearth crackle, cloth whoosh, fairy chime, distant thunder).
  // Instant, zero-latency, zero metallic FM ringing, with genuinely unique random grain/bubble seeds per variant.
  const matchedPreset = matchOrganicFoleyPreset(cleanPrompt, retroMode);
  if (matchedPreset) {
    const count = variations === 3 ? 3 : 1;
    const savedClips: AudioClipMeta[] = [];
    for (let i = 0; i < count; i++) {
      const rendered = await renderOrganicFoleyPreset({
        presetId: matchedPreset,
        variantIndex: i,
        totalVariants: count,
      });
      await saveAudioRecord(rendered.meta, rendered.wavBuffer);
      AudioEngine.clearAudioClipCache(rendered.meta.id);
      savedClips.push(rendered.meta);
    }
    const baseName = savedClips[0]?.name.replace(/ v1$/, '') ?? 'Organic Foley';
    return {
      clips: savedClips,
      spec: {
        name: baseName,
        kind: savedClips[0]?.kind ?? 'sfx',
        category: savedClips[0]?.category ?? 'foley',
        loop: Boolean(savedClips[0]?.loop),
        durationSec: savedClips[0]?.durationSec ?? 1.0,
        description: `Physically modeled organic stereo foley (${matchedPreset.replace('_', ' ')}).`,
        layers: [],
      },
      modelUsed: 'organic-foley-dsp',
    };
  }

  const prefs = loadAiPreferences();
  const systemPrompt = `You are a film & animation Foley sound designer using Web Audio synthesis (filtered noise bursts, gentle acoustic sine bubbles/droplets, and harmonic tones).
Your job is to craft realistic, organic, storytelling sound effects — NOT harsh retro arcade/game beeps or metallic thuds.
STRICT RULES:
- Return ONLY valid JSON matching the schema below. No markdown fences or commentary.
- For NATURAL/ORGANIC sounds (water, splash, rain, creek, wind, leaves, footsteps, cloth, wing flutter, fire crackle, paper, dirt, snow, breath, whoosh):
  - Build primarily from 4 to 10 layered "noise" elements using "pink", "white", or "brown" noise sculpted with "bandpass", "highpass", or "lowpass" filter sweeps!
  - NEVER use square/sawtooth waves or harsh low metallic FM synthesis for water, wind, leaves, cloth, or footsteps!
  - For WATER / SPLASH sounds specifically: combine (1) a short crisp highpass/bandpass white-noise impact transient (0.04..0.14s, 900->3500 Hz), (2) a wide lush pink-noise spray burst (0.35..0.95s, bandpass 2200->550 Hz, Q 0.8..1.8), (3) a softer low brown-noise plunge body (0.18..0.4s, lowpass 420->140 Hz, gain 0.35), and (4) 3 to 5 tiny staggered "sine" droplet blips (startSec spread across 0.1..0.7s, durationSec 0.04..0.09s, sweeping UP from 380..900 Hz to 1000..2200 Hz, gain 0.12..0.24) so it sounds like real splashing water and bubbles — NEVER a metallic thud!
- For CHIMES, BELLS, WOOD, OR MAGIC: use clean "sine"/"triangle" harmonics with soft attacks and airy shimmer noise.
- Only use "fm" or harsh "square"/"sawtooth" when the user explicitly asks for metal, anvil, bell clang, robot, laser, or retro/8-bit.
- ${retroMode ? 'RETRO MODE IS ON: Favor crisp square/triangle waveforms, arpeggio steps, and set "bitCrush": 6.' : 'Set "bitCrush": 16 and "drive": 0 unless grit/distortion is specifically requested.'}
- Keep durationSec natural for animation (0.35s..2.2s for one-shot foley, 2.5s..7.0s for ambience beds).
- All frequencies must stay in 30..14000 Hz. Keep layer gain between 0.08 and 0.85.

TARGET SCHEMA:
{
  "name": string (short clean title, max 40 chars),
  "kind": "sfx" | "ambience" | "music",
  "category": "foley" | "footsteps" | "nature" | "whimsy" | "impact" | "forest" | "water" | "hearth" | "weather" | "night" | "room" | "warm" | "playful" | "calm" | "wonder" | "tense" | "ending" | "custom",
  "loop": boolean,
  "durationSec": number (0.15..8.0),
  "bpm": number (optional, only if rhythmic music),
  "description": string,
  "echoDelaySec": number (0..0.45),
  "echoFeedback": number (0..0.55),
  "drive": number (0..0.85),
  "bitCrush": number (4..16),
  "normalize": true,
  "layers": [
    {
      "type": "noise" | "oscillator" | "fm",
      "waveform": "sine" | "triangle" | "sawtooth" | "square",
      "noiseColor": "white" | "pink" | "brown",
      "startSec": number (0..durationSec),
      "durationSec": number (0.04..durationSec),
      "freqStart": number (30..12000),
      "freqEnd": number (30..12000),
      "freqCurve": "exponential" | "linear",
      "fmModFreq": number (20..2400),
      "fmModDepth": number (0..1800),
      "fmWaveform": "sine" | "triangle" | "square" | "sawtooth",
      "filterType": "none" | "lowpass" | "highpass" | "bandpass",
      "filterFreqStart": number (60..14000),
      "filterFreqEnd": number (60..14000),
      "filterQ": number (0.4..12),
      "attackSec": number (0.002..0.8),
      "decaySec": number (0.01..2.0),
      "sustainLevel": number (0.01..1.0),
      "releaseSec": number (0.02..2.5),
      "gain": number (0.08..0.85),
      "pan": number (-0.75..0.75)
    }
  ]
}`;

  const userPrompt = `Design an organic, realistic animated film foley sound for: "${cleanPrompt}".${
    retroMode ? ' Style: retro 8-bit chiptune.' : ' Avoid metallic FM tones or game-like beeps unless explicitly requested.'
  }`;

  const res = await runContextualAiGeneration({
    prefs,
    systemPrompt,
    userPrompt,
  });

  const baseSpec = sanitizeSynthPatchSpec(res.data, cleanPrompt.slice(0, 32), retroMode, cleanPrompt);
  const count = variations === 3 ? 3 : 1;
  const savedClips: AudioClipMeta[] = [];

  for (let i = 0; i < count; i++) {
    const variantSpec = applyVariationToSynthPatch(baseSpec, i, count);
    const rendered = await renderSynthPatchToBuffer(variantSpec);
    await saveAudioRecord(rendered.meta, rendered.wavBuffer);
    AudioEngine.clearAudioClipCache(rendered.meta.id);
    savedClips.push(rendered.meta);
  }

  return {
    clips: savedClips,
    spec: baseSpec,
    modelUsed: res.modelUsed,
  };
}

export interface SmartCleanupProposal {
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  loop: boolean;
  trimStartSec: number;
  trimEndSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  fadeCurve: AudioFadeCurve;
  loopCrossfadeSec: number;
  normalize: boolean;
  bpm?: number;
  beatOffsetSec?: number;
  beatsPerBar?: AudioBeatSignature;
  reason: string;
  signalProfile: AudioSignalProfile;
  usedAi: boolean;
}

function heuristicCategoryFromNameAndSignal(
  name: string,
  profile: AudioSignalProfile,
  currentKind: AudioAssetKind,
  currentCat: AudioCategory
): { kind: AudioAssetKind; category: AudioCategory; loop: boolean } {
  const lower = name.toLowerCase();
  const trimmedDur = Math.max(0.05, profile.trimmedEndSec - profile.trimmedStartSec);

  if (currentKind === 'voice') {
    const valid = VALID_VOICE_CATEGORIES.includes(currentCat as (typeof VALID_VOICE_CATEGORIES)[number]);
    return { kind: 'voice', category: valid ? currentCat : 'dialogue', loop: false };
  }
  if (/\b(voice|dialogue|line|narrat|speech|talk|whisper|laugh|gasp|sigh|cough|sneeze|chirp|bark|growl|meow|owl|hoot)\b/.test(lower)) {
    const cat = /\b(narrat|story)\b/.test(lower)
      ? 'narration'
      : /\b(laugh|gasp|sigh|cough|sneeze|cry)\b/.test(lower)
      ? 'reaction'
      : /\b(chirp|bark|growl|meow|owl|hoot|animal)\b/.test(lower)
      ? 'animal'
      : 'dialogue';
    return { kind: 'voice', category: cat, loop: false };
  }

  if (currentKind === 'ambience') {
    const valid = VALID_AMBIENCE_CATEGORIES.includes(currentCat as (typeof VALID_AMBIENCE_CATEGORIES)[number]);
    return { kind: 'ambience', category: valid ? currentCat : 'forest', loop: true };
  }
  if (/\b(ambience|ambient|forest|glade|meadow|wind|breeze|rain|storm|creek|stream|river|water|hearth|fireplace|campfire|crackle|cricket|night|room tone)\b/.test(lower) && trimmedDur >= 2.5) {
    const cat = /\b(rain|storm|weather|wind|breeze)\b/.test(lower)
      ? 'weather'
      : /\b(creek|stream|river|water|waterfall)\b/.test(lower)
      ? 'water'
      : /\b(hearth|fireplace|campfire|fire|crackle)\b/.test(lower)
      ? 'hearth'
      : /\b(cricket|night|owl)\b/.test(lower)
      ? 'night'
      : /\b(room)\b/.test(lower)
      ? 'room'
      : 'forest';
    return { kind: 'ambience', category: cat, loop: true };
  }

  if (/\b(battle|boss|combat|clash|fight)\b/.test(lower)) {
    return { kind: 'music', category: 'battle', loop: true };
  }
  if (/\b(victory|win|fanfare|triumph|clear|ending|finale|credits)\b/.test(lower)) {
    return { kind: 'music', category: 'ending', loop: trimmedDur > 5 };
  }
  if (/\b(calm|peace|relax|town|village|glade|sleep|lullaby)\b/.test(lower)) {
    return { kind: 'music', category: 'calm', loop: true };
  }
  if (/\b(warm|cozy|hearth|gentle|sweet)\b/.test(lower)) {
    return { kind: 'music', category: 'warm', loop: true };
  }
  if (/\b(playful|cheer|happy|whims|quirky|bounce)\b/.test(lower)) {
    return { kind: 'music', category: 'playful', loop: true };
  }
  if (/\b(mystery|wonder|magic|secret|fairy|star)\b/.test(lower)) {
    return { kind: 'music', category: 'wonder', loop: true };
  }
  if (/\b(tense|danger|chase|escape|cavern|lava)\b/.test(lower)) {
    return { kind: 'music', category: 'tense', loop: true };
  }
  if (/\b(theme|bgm|song|music|soundtrack|loop|adventure|overworld)\b/.test(lower)) {
    return { kind: 'music', category: 'warm', loop: true };
  }

  if (/\b(footstep|step|walk|run|stomp|trot|patter)\b/.test(lower)) {
    return { kind: 'sfx', category: 'footsteps', loop: false };
  }
  if (/\b(jump|hop|leap|spring|bounce|pop|whoosh|boing|squeak|bell|chime)\b/.test(lower)) {
    return { kind: 'sfx', category: 'whimsy', loop: false };
  }
  if (/\b(thud|slam|boom|crash|explode|impact|rock|stone|anvil|hit|punch|slap)\b/.test(lower)) {
    return { kind: 'sfx', category: 'impact', loop: false };
  }
  if (/\b(door|creak|rustle|leaf|twig|cup|clink|pour|wood|cloth|knock|foley)\b/.test(lower)) {
    return { kind: 'sfx', category: 'foley', loop: false };
  }
  if (/\b(splash|branch|bird|wing|flutter|nature)\b/.test(lower)) {
    return { kind: 'sfx', category: 'nature', loop: false };
  }

  if (trimmedDur >= 5.0 || (profile.bpm && profile.bpmConfidence && profile.bpmConfidence >= 0.45 && trimmedDur >= 3.2)) {
    return {
      kind: 'music',
      category: VALID_MUSIC_CATEGORIES.includes(currentCat as AudioMusicCategory)
        ? currentCat
        : 'warm',
      loop: true,
    };
  }

  if (currentKind === 'music') {
    return {
      kind: 'music',
      category: VALID_MUSIC_CATEGORIES.includes(currentCat as AudioMusicCategory)
        ? currentCat
        : 'warm',
      loop: profile.suggestedLoop,
    };
  }

  const guessSfxCat: AudioSfxCategory =
    profile.attackMs <= 18 && profile.crestFactor >= 4.2
      ? 'impact'
      : profile.zeroCrossingRate > 3800
      ? 'whimsy'
      : VALID_SFX_CATEGORIES.includes(currentCat as AudioSfxCategory)
      ? (currentCat as AudioSfxCategory)
      : 'foley';

  return { kind: 'sfx', category: guessSfxCat, loop: profile.suggestedLoop };
}

function cleanHumanClipTitle(rawName: string): string {
  const cleaned = rawName
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Cleaned Audio Clip';
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase()).slice(0, 48);
}

/**
 * Runs local signal DSP analysis first (silence trim at zero crossings, RMS/peak check, BPM),
 * then asks the configured AI assistant to clean up metadata, category, loop flag & fades.
 * Falls back gracefully to deterministic DSP cleanup if offline or AI fails.
 */
export async function runSmartClipCleanupWithAi(
  clip: AudioClipMeta,
  buffer: AudioBuffer
): Promise<SmartCleanupProposal> {
  const profile = analyzeAudioSignalForCleanup(buffer);
  const heuristic = heuristicCategoryFromNameAndSignal(
    clip.name,
    profile,
    clip.kind,
    clip.category
  );

  const fallbackProposal: SmartCleanupProposal = {
    name: cleanHumanClipTitle(clip.name),
    kind: heuristic.kind,
    category: heuristic.category,
    loop: heuristic.loop,
    trimStartSec: profile.trimmedStartSec,
    trimEndSec: profile.trimmedEndSec,
    fadeInSec: profile.recommendedFadeInSec,
    fadeOutSec: profile.recommendedFadeOutSec,
    fadeCurve: 'smooth',
    loopCrossfadeSec: heuristic.loop ? 0.015 : 0,
    normalize: profile.shouldNormalize,
    bpm: profile.bpm ?? clip.bpm,
    beatOffsetSec: profile.beatOffsetSec ?? clip.beatOffsetSec,
    beatsPerBar: profile.beatsPerBar ?? clip.beatsPerBar ?? 4,
    reason: 'Trimmed dead silence at zero-crossings & matched category from signal metrics.',
    signalProfile: profile,
    usedAi: false,
  };

  try {
    const prefs = loadAiPreferences();
    const systemPrompt = `You are a game audio mastering engineer & asset organizer.
Given a clip's filename, current tags, and DSP waveform measurements (in seconds/peak/RMS/BPM), return clean studio metadata and trim/fade recommendations.
Return ONLY valid JSON:
{
  "name": string (clean Title Case game asset name, remove underscores/file extensions/junk hashes),
  "kind": "sfx" | "music",
  "category": string (if sfx: "jump"|"hit"|"pickup"|"magic"|"impact"|"ui"|"environment"|"custom"; if music: "adventure"|"battle"|"victory"|"calm"|"mystery"|"tense"|"custom"),
  "loop": boolean,
  "trimStartSec": number,
  "trimEndSec": number,
  "fadeInSec": number (0..1.5),
  "fadeOutSec": number (0..2.0),
  "normalize": boolean,
  "reason": string (one crisp sentence summarizing what was cleaned up)
}`;

    const userPrompt = JSON.stringify({
      originalName: clip.name,
      source: clip.source,
      currentKind: clip.kind,
      currentCategory: clip.category,
      dspMetrics: {
        durationSec: profile.durationSec,
        trimmedStartSec: profile.trimmedStartSec,
        trimmedEndSec: profile.trimmedEndSec,
        trimmedLengthSec: Number((profile.trimmedEndSec - profile.trimmedStartSec).toFixed(3)),
        peak: profile.peak,
        rms: profile.rms,
        crestFactor: profile.crestFactor,
        attackMs: profile.attackMs,
        zeroCrossingRateHz: profile.zeroCrossingRate,
        recommendedFadeInSec: profile.recommendedFadeInSec,
        recommendedFadeOutSec: profile.recommendedFadeOutSec,
        shouldNormalize: profile.shouldNormalize,
        suggestedLoop: profile.suggestedLoop,
        detectedBpm: profile.bpm ?? null,
        bpmConfidence: profile.bpmConfidence ?? null,
      },
    });

    const res = await runContextualAiGeneration({
      prefs,
      systemPrompt,
      userPrompt,
    });
    const d = res.data;

    const kind: AudioAssetKind =
      d.kind === 'voice' || d.kind === 'ambience' || d.kind === 'music' || d.kind === 'sfx'
        ? d.kind
        : fallbackProposal.kind;
    const rawCat = typeof d.category === 'string' ? d.category.trim().toLowerCase() : '';
    const category: AudioCategory =
      kind === 'voice'
        ? VALID_VOICE_CATEGORIES.includes(rawCat as (typeof VALID_VOICE_CATEGORIES)[number])
          ? (rawCat as AudioCategory)
          : fallbackProposal.kind === 'voice'
          ? fallbackProposal.category
          : 'dialogue'
        : kind === 'ambience'
        ? VALID_AMBIENCE_CATEGORIES.includes(rawCat as (typeof VALID_AMBIENCE_CATEGORIES)[number])
          ? (rawCat as AudioCategory)
          : fallbackProposal.kind === 'ambience'
          ? fallbackProposal.category
          : 'forest'
        : kind === 'music'
        ? VALID_MUSIC_CATEGORIES.includes(rawCat as AudioMusicCategory)
          ? (rawCat as AudioMusicCategory)
          : fallbackProposal.kind === 'music'
          ? fallbackProposal.category
          : 'warm'
        : VALID_SFX_CATEGORIES.includes(rawCat as AudioSfxCategory)
        ? (rawCat as AudioSfxCategory)
        : fallbackProposal.kind === 'sfx'
        ? fallbackProposal.category
        : 'foley';

    const maxDur = buffer.duration;
    const trimStartSec =
      typeof d.trimStartSec === 'number' && Number.isFinite(d.trimStartSec)
        ? Math.max(0, Math.min(maxDur - 0.05, Number(d.trimStartSec.toFixed(3))))
        : profile.trimmedStartSec;
    const trimEndSec =
      typeof d.trimEndSec === 'number' && Number.isFinite(d.trimEndSec)
        ? Math.max(trimStartSec + 0.05, Math.min(maxDur, Number(d.trimEndSec.toFixed(3))))
        : Math.max(trimStartSec + 0.05, profile.trimmedEndSec);
    const trimmedLen = trimEndSec - trimStartSec;

    const loop = typeof d.loop === 'boolean' ? d.loop : kind === 'music' ? true : fallbackProposal.loop;
    const fadeInSec =
      typeof d.fadeInSec === 'number' && Number.isFinite(d.fadeInSec)
        ? Math.max(0, Math.min(trimmedLen * 0.4, Number(d.fadeInSec.toFixed(3))))
        : profile.recommendedFadeInSec;
    const fadeOutSec =
      typeof d.fadeOutSec === 'number' && Number.isFinite(d.fadeOutSec)
        ? Math.max(0, Math.min(trimmedLen * 0.45, Number(d.fadeOutSec.toFixed(3))))
        : profile.recommendedFadeOutSec;

    return {
      name:
        typeof d.name === 'string' && d.name.trim()
          ? d.name.trim().slice(0, 48)
          : fallbackProposal.name,
      kind,
      category,
      loop,
      trimStartSec,
      trimEndSec,
      fadeInSec,
      fadeOutSec,
      fadeCurve: 'smooth',
      loopCrossfadeSec: loop ? 0.015 : 0,
      normalize:
        typeof d.normalize === 'boolean' ? d.normalize : profile.shouldNormalize,
      bpm: profile.bpm ?? clip.bpm,
      beatOffsetSec: profile.beatOffsetSec ?? clip.beatOffsetSec,
      beatsPerBar: profile.beatsPerBar ?? clip.beatsPerBar ?? 4,
      reason:
        typeof d.reason === 'string' && d.reason.trim()
          ? d.reason.trim()
          : fallbackProposal.reason,
      signalProfile: profile,
      usedAi: true,
    };
  } catch {
    return fallbackProposal;
  }
}

export async function generateLevelScoreWithAi(
  store: MakerStore,
  clips: AudioClipMeta[],
  userRequest?: string,
  modifyExisting = false
): Promise<{ summary: string; data: Record<string, unknown> }> {
  const prefs = loadAiPreferences();
  const snapshot = buildAudioScoreSnapshot(store, clips);
  const request =
    userRequest?.trim() ||
    'Score this entire level with fitting background music, custom SFX slots, spatial audio zones for key landmarks/caves/water, and event triggers.';

  const { systemPrompt, userPrompt } = buildContextualAiPrompts({
    context: 'audio',
    userRequest: request,
    snapshot,
    modifyExisting,
  });

  const res = await runContextualAiGeneration({
    prefs,
    systemPrompt,
    userPrompt,
  });

  const summary = await applyAudioScoreToStore(store, res.data, { modifyExisting });
  return { summary, data: res.data };
}
