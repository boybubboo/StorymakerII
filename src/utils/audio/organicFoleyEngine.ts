import type { AudioAssetKind, AudioCategory, AudioClipMeta } from '../../types/maker';
import { audioBufferToWavArrayBuffer, extractWaveformPeaks } from './audioDsp';
import { uid } from '../terrain';

export type OrganicFoleyPresetId =
  | 'splash'
  | 'rain'
  | 'footsteps'
  | 'leaves'
  | 'wind'
  | 'door_creak'
  | 'hearth'
  | 'whoosh'
  | 'chime'
  | 'thunder';

interface OrganicFoleyMetaSpec {
  id: OrganicFoleyPresetId;
  name: string;
  kind: AudioAssetKind;
  category: AudioCategory;
  loop: boolean;
  reverbMix: number;
  reverbSec: number;
  airCutoffHz: number;
}

const PRESET_SPECS: Record<OrganicFoleyPresetId, OrganicFoleyMetaSpec> = {
  splash: {
    id: 'splash',
    name: 'Water Splash',
    kind: 'sfx',
    category: 'nature',
    loop: false,
    reverbMix: 0.22,
    reverbSec: 0.42,
    airCutoffHz: 9500,
  },
  rain: {
    id: 'rain',
    name: 'Gentle Rain & Creek',
    kind: 'ambience',
    category: 'water',
    loop: true,
    reverbMix: 0.26,
    reverbSec: 0.55,
    airCutoffHz: 8500,
  },
  footsteps: {
    id: 'footsteps',
    name: 'Soft Footsteps',
    kind: 'sfx',
    category: 'footsteps',
    loop: false,
    reverbMix: 0.16,
    reverbSec: 0.3,
    airCutoffHz: 7800,
  },
  leaves: {
    id: 'leaves',
    name: 'Rustling Leaves',
    kind: 'ambience',
    category: 'forest',
    loop: false,
    reverbMix: 0.22,
    reverbSec: 0.45,
    airCutoffHz: 9000,
  },
  wind: {
    id: 'wind',
    name: 'Gentle Wind Gust',
    kind: 'ambience',
    category: 'weather',
    loop: false,
    reverbMix: 0.25,
    reverbSec: 0.5,
    airCutoffHz: 4200,
  },
  door_creak: {
    id: 'door_creak',
    name: 'Wooden Door Creak',
    kind: 'sfx',
    category: 'foley',
    loop: false,
    reverbMix: 0.24,
    reverbSec: 0.4,
    airCutoffHz: 5200,
  },
  hearth: {
    id: 'hearth',
    name: 'Hearth Crackle',
    kind: 'ambience',
    category: 'hearth',
    loop: true,
    reverbMix: 0.18,
    reverbSec: 0.32,
    airCutoffHz: 7200,
  },
  whoosh: {
    id: 'whoosh',
    name: 'Cloth Whoosh',
    kind: 'sfx',
    category: 'foley',
    loop: false,
    reverbMix: 0.2,
    reverbSec: 0.36,
    airCutoffHz: 8200,
  },
  chime: {
    id: 'chime',
    name: 'Fairy Chime',
    kind: 'sfx',
    category: 'whimsy',
    loop: false,
    reverbMix: 0.38,
    reverbSec: 0.9,
    airCutoffHz: 11000,
  },
  thunder: {
    id: 'thunder',
    name: 'Distant Thunder',
    kind: 'sfx',
    category: 'nature',
    loop: false,
    reverbMix: 0.34,
    reverbSec: 1.05,
    airCutoffHz: 2200,
  },
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function makeStereoWhitePinkBrown(
  rand: () => number,
  length: number
): {
  whiteL: Float32Array;
  whiteR: Float32Array;
  pinkL: Float32Array;
  pinkR: Float32Array;
  brownL: Float32Array;
  brownR: Float32Array;
} {
  const mkPink = () => {
    const out = new Float32Array(length);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const w = rand() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      out[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11, -1, 1);
      b6 = w * 0.115926;
    }
    return out;
  };
  const mkBrown = () => {
    const out = new Float32Array(length);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const w = rand() * 2 - 1;
      last = (last + 0.03 * w) / 1.03;
      out[i] = clamp(last * 3.2, -1, 1);
    }
    return out;
  };
  const mkWhite = () => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) out[i] = rand() * 2 - 1;
    return out;
  };
  return {
    whiteL: mkWhite(),
    whiteR: mkWhite(),
    pinkL: mkPink(),
    pinkR: mkPink(),
    brownL: mkBrown(),
    brownR: mkBrown(),
  };
}

/**
 * Simple zero-ringing 1-pole lowpass / highpass helpers for silky organic filtering.
 */
function applyOnePoleLowpass(buf: Float32Array, cutoffHz: number, sr: number): void {
  const rc = 1 / (2 * Math.PI * clamp(cutoffHz, 20, sr * 0.45));
  const dt = 1 / sr;
  const alpha = dt / (rc + dt);
  let y = 0;
  for (let i = 0; i < buf.length; i++) {
    y += alpha * (buf[i] - y);
    buf[i] = y;
  }
}

function applyOnePoleHighpass(buf: Float32Array, cutoffHz: number, sr: number): void {
  const rc = 1 / (2 * Math.PI * clamp(cutoffHz, 20, sr * 0.45));
  const dt = 1 / sr;
  const alpha = rc / (rc + dt);
  let y = 0;
  let prevX = 0;
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i];
    y = alpha * (y + x - prevX);
    prevX = x;
    buf[i] = y;
  }
}

/**
 * Generates a warm, non-metallic stereo velvet-noise impulse response
 * for natural room/air cohesion.
 */
export function createWarmRoomImpulse(
  ctx: BaseAudioContext,
  durationSec = 0.42,
  seed = 1337
): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(256, Math.round(durationSec * sr));
  const buf = ctx.createBuffer(2, len, sr);
  const rand = mulberry32(seed);

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    const pulseSpacing = Math.max(12, Math.round(sr / 1800));
    for (let i = 0; i < len; i += pulseSpacing) {
      const idx = Math.min(len - 1, i + Math.floor(rand() * pulseSpacing));
      const t = idx / len;
      const env = Math.pow(1 - t, 2.4) * (1 - Math.exp(-t * 45));
      data[idx] = (rand() * 2 - 1) * env * 0.55;
    }
    // Smooth impulse heavily so there are zero metallic ringing spikes
    applyOnePoleLowpass(data, 3600, sr);
    applyOnePoleHighpass(data, 130, sr);
  }
  return buf;
}

/**
 * Adds a physically modeled Minnaert water bubble (smooth upward-chirping pure sine)
 * with soft stereo pan and click-free exponential envelope.
 */
function addMinnaertBubble(
  outL: Float32Array,
  outR: Float32Array,
  sr: number,
  startSec: number,
  durSec: number,
  baseFreqHz: number,
  riseFactor: number,
  amp: number,
  pan: number
): void {
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const n = Math.min(outL.length - i0, Math.floor(durSec * sr));
  if (n < 16) return;

  const panL = Math.cos(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);
  const panR = Math.sin(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);
  const atk = Math.max(4, Math.floor(sr * 0.0028));
  let phase = 0;

  for (let i = 0; i < n; i++) {
    const u = i / n;
    // Bubble frequency rises gently as it pinches off and reaches surface
    const freq = clamp(baseFreqHz * (1 + riseFactor * Math.pow(u, 1.3)), 180, 5200);
    phase += (2 * Math.PI * freq) / sr;
    const attackEnv = i < atk ? Math.sin((i / atk) * Math.PI * 0.5) : 1;
    const decayEnv = Math.exp(-u * 4.8) * (1 - u * 0.2);
    const s = Math.sin(phase) * attackEnv * decayEnv * amp;
    outL[i0 + i] += s * panL;
    outR[i0 + i] += s * panR;
  }
}

/**
 * Adds a soft, organic filtered noise grain (used for spray droplets, leaves, dirt crunches, pops).
 */
function addSoftNoiseGrain(
  outL: Float32Array,
  outR: Float32Array,
  srcNoise: Float32Array,
  sr: number,
  startSec: number,
  durSec: number,
  lowCutHz: number,
  highCutHz: number,
  amp: number,
  pan: number,
  noiseOffset: number
): void {
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const n = Math.min(outL.length - i0, Math.floor(durSec * sr));
  if (n < 24) return;

  const grain = new Float32Array(n);
  const srcLen = srcNoise.length;
  for (let i = 0; i < n; i++) {
    grain[i] = srcNoise[(noiseOffset + i) % srcLen];
  }
  applyOnePoleLowpass(grain, highCutHz, sr);
  applyOnePoleHighpass(grain, lowCutHz, sr);

  const panL = Math.cos(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);
  const panR = Math.sin(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);

  for (let i = 0; i < n; i++) {
    const u = i / n;
    // Asymmetric rounded envelope: brisk soft onset, warm decaying tail
    const env = Math.sin(Math.min(1, u * 4.5) * Math.PI * 0.5) * Math.pow(1 - u, 1.85);
    const s = grain[i] * env * amp;
    outL[i0 + i] += s * panL;
    outR[i0 + i] += s * panR;
  }
}

/**
 * Adds a subtle warm damped low-body thump (e.g. water plunge cavity or soft soil footstep).
 */
function addSoftBodyThump(
  outL: Float32Array,
  outR: Float32Array,
  sr: number,
  startSec: number,
  durSec: number,
  startHz: number,
  endHz: number,
  amp: number,
  pan = 0
): void {
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const n = Math.min(outL.length - i0, Math.floor(durSec * sr));
  if (n < 24) return;
  const panL = Math.cos(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);
  const panR = Math.sin(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);
  const atk = Math.max(8, Math.floor(sr * 0.008));
  let phase = 0;

  for (let i = 0; i < n; i++) {
    const u = i / n;
    const freq = endHz + (startHz - endHz) * Math.exp(-u * 6.5);
    phase += (2 * Math.PI * freq) / sr;
    const env = (i < atk ? Math.sin((i / atk) * Math.PI * 0.5) : 1) * Math.exp(-u * 5.2);
    const s = Math.sin(phase) * env * amp;
    outL[i0 + i] += s * panL;
    outR[i0 + i] += s * panR;
  }
}

function addWarmChimeNote(
  outL: Float32Array,
  outR: Float32Array,
  sr: number,
  startSec: number,
  durSec: number,
  freqHz: number,
  amp: number,
  pan: number
): void {
  const i0 = Math.max(0, Math.floor(startSec * sr));
  const n = Math.min(outL.length - i0, Math.floor(durSec * sr));
  if (n < 32) return;
  const panL = Math.cos(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);
  const panR = Math.sin(((clamp(pan, -0.9, 0.9) + 1) * Math.PI) / 4);
  const atk = Math.max(12, Math.floor(sr * 0.006));

  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const u = i / n;
    const attackEnv = i < atk ? Math.sin((i / atk) * Math.PI * 0.5) : 1;
    // Soft celesta/kalimba harmonic series: pure fundamental + fast-fading 2nd/3rd partials
    const s =
      (Math.sin(2 * Math.PI * freqHz * t) * Math.exp(-u * 3.1) +
        0.24 * Math.sin(2 * Math.PI * freqHz * 2.0 * t) * Math.exp(-u * 6.2) +
        0.08 * Math.sin(2 * Math.PI * freqHz * 3.0 * t) * Math.exp(-u * 10.5)) *
      attackEnv *
      amp;
    outL[i0 + i] += s * panL;
    outR[i0 + i] += s * panR;
  }
}

/**
 * Detects whether a free-text prompt matches one of our physically modeled organic foley recipes.
 * Returns null if the user asks for retro/8-bit/metal/sci-fi or something outside these recipes.
 */
export function matchOrganicFoleyPreset(
  prompt: string,
  retroMode = false
): OrganicFoleyPresetId | null {
  if (retroMode) return null;
  const p = prompt.toLowerCase();
  if (
    /\b(8-bit|chiptune|retro|arcade|laser|blaster|robot|metal|anvil|clang|sword|gong|synth|sci-fi|beep|glitch|alarm|siren)\b/.test(
      p
    )
  ) {
    return null;
  }
  if (/\b(splash|splosh|plunge|cannonball|puddle|water drop|water hit|jump in water)\b/.test(p)) {
    return 'splash';
  }
  if (/\b(rain|creek|brook|stream|river|waterfall|drizzle|shower|bubbling water)\b/.test(p)) {
    return 'rain';
  }
  if (/\b(footstep|footsteps|step|steps|walk|walking|stroll|patter|gravel|dirt step)\b/.test(p)) {
    return 'footsteps';
  }
  if (/\b(leaf|leaves|rustle|rustling|bush|foliage|branch brush|grass brush)\b/.test(p)) {
    return 'leaves';
  }
  if (/\b(wind|breeze|gust|air swell|howl)\b/.test(p)) {
    return 'wind';
  }
  if (/\b(creak|door creak|floorboard|wooden door|hinge|groan wood)\b/.test(p)) {
    return 'door_creak';
  }
  if (/\b(fire|hearth|campfire|fireplace|crackle|ember|bonfire)\b/.test(p)) {
    return 'hearth';
  }
  if (/\b(whoosh|swish|swoosh|cloak|cloth|fabric|wing|flutter|flap|capes?)\b/.test(p)) {
    return 'whoosh';
  }
  if (/\b(chime|celesta|kalimba|music box|fairy|twinkle|sparkle|bell gentle|magic chime)\b/.test(p)) {
    return 'chime';
  }
  if (/\b(thunder|rumble|storm roll|distant thunder)\b/.test(p)) {
    return 'thunder';
  }
  // Bare "water" falls back to splash
  if (/\bwater\b/.test(p)) return 'splash';
  return null;
}

/**
 * Generates an organic, studio-smoothed stereo AudioBuffer + WAV + AudioClipMeta
 * using physical acoustic models (Minnaert bubbles, granular spray clouds, stick-slip wood,
 * decorrelated stereo wind, velvet-noise room reverb, and soft-knee mastering).
 */
export async function renderOrganicFoleyPreset(params: {
  presetId: OrganicFoleyPresetId;
  variantIndex?: number;
  totalVariants?: number;
  customName?: string;
}): Promise<{
  buffer: AudioBuffer;
  wavBuffer: ArrayBuffer;
  peaks: number[];
  meta: AudioClipMeta;
}> {
  const { presetId, variantIndex = 0, totalVariants = 1, customName } = params;
  const spec = PRESET_SPECS[presetId];
  const sr = 44100;
  const seed = (Date.now() & 0xfffffff) + variantIndex * 7919 + presetId.length * 101;
  const rand = mulberry32(seed);

  const durationSec =
    presetId === 'rain'
      ? 3.8
      : presetId === 'hearth'
      ? 3.5
      : presetId === 'wind'
      ? 2.8
      : presetId === 'thunder'
      ? 3.2
      : presetId === 'chime'
      ? 1.9
      : presetId === 'leaves'
      ? 1.85
      : presetId === 'door_creak'
      ? 1.45
      : presetId === 'splash'
      ? 1.25
      : presetId === 'footsteps'
      ? 1.15
      : 0.72; // whoosh

  const totalLen = Math.round(durationSec * sr);
  const outL = new Float32Array(totalLen);
  const outR = new Float32Array(totalLen);
  const noise = makeStereoWhitePinkBrown(rand, totalLen);

  if (presetId === 'splash') {
    const pitchJitter = 0.92 + rand() * 0.16;

    // 1. Soft underwater cavity plunge (non-metallic low body)
    addSoftBodyThump(outL, outR, sr, 0.0, 0.19, 175 * pitchJitter, 72 * pitchJitter, 0.44, 0);

    // 2. Clumpy, wide stereo splash spray bursts (NOT flat static hiss!)
    const mainSprayCount = 14;
    for (let i = 0; i < mainSprayCount; i++) {
      const start = 0.004 + Math.pow(rand(), 1.65) * 0.28;
      const dur = 0.12 + rand() * 0.34;
      const lowCut = 320 + rand() * 880;
      const highCut = 2200 + rand() * 3800;
      const pan = (rand() * 2 - 1) * 0.65;
      const src = i % 3 === 0 ? noise.whiteL : i % 2 === 0 ? noise.pinkL : noise.pinkR;
      addSoftNoiseGrain(outL, outR, src, sr, start, dur, lowCut, highCut, 0.22 + rand() * 0.16, pan, Math.floor(rand() * totalLen));
    }

    // 3. Soft sweeping secondary wash tail
    addSoftNoiseGrain(outL, outR, noise.pinkL, sr, 0.04, 0.72, 260, 2600, 0.34, -0.35, 1200);
    addSoftNoiseGrain(outL, outR, noise.pinkR, sr, 0.06, 0.76, 300, 2900, 0.32, 0.35, 8400);

    // 4. Randomized Minnaert rising-pitch water bubbles & droplets (the "wet" realism!)
    const bubbleCount = 26 + Math.floor(rand() * 8);
    for (let i = 0; i < bubbleCount; i++) {
      const t = 0.05 + Math.pow(rand(), 1.2) * 0.92;
      const dur = 0.022 + rand() * 0.058;
      const baseFreq = (320 + Math.pow(rand(), 1.55) * 1950) * pitchJitter;
      const rise = 0.45 + rand() * 0.95;
      const amp = (0.045 + rand() * 0.085) * (1 - t * 0.42);
      const pan = (rand() * 2 - 1) * 0.78;
      addMinnaertBubble(outL, outR, sr, t, dur, baseFreq, rise, amp, pan);
    }

    // 5. Tiny falling return droplets after the splash
    for (let i = 0; i < 6; i++) {
      const t = 0.42 + rand() * 0.62;
      addMinnaertBubble(
        outL,
        outR,
        sr,
        t,
        0.028 + rand() * 0.032,
        620 + rand() * 1450,
        0.75 + rand() * 0.6,
        0.06 + rand() * 0.05,
        (rand() * 2 - 1) * 0.7
      );
    }
  } else if (presetId === 'rain') {
    // Gentle continuous stereo rain/creek bed
    const bedL = Float32Array.from(noise.pinkL);
    const bedR = Float32Array.from(noise.pinkR);
    applyOnePoleLowpass(bedL, 4800, sr);
    applyOnePoleHighpass(bedL, 260, sr);
    applyOnePoleLowpass(bedR, 5200, sr);
    applyOnePoleHighpass(bedR, 280, sr);
    for (let i = 0; i < totalLen; i++) {
      const t = i / durationSec / sr;
      const sway = 0.86 + 0.14 * Math.sin(t * Math.PI * 2);
      outL[i] += bedL[i] * 0.34 * sway;
      outR[i] += bedR[i] * 0.34 * (1.0 - 0.14 * Math.sin(t * Math.PI * 2));
    }
    // Soft low creek bed
    const lowL = Float32Array.from(noise.brownL);
    const lowR = Float32Array.from(noise.brownR);
    applyOnePoleLowpass(lowL, 420, sr);
    applyOnePoleLowpass(lowR, 420, sr);
    for (let i = 0; i < totalLen; i++) {
      outL[i] += lowL[i] * 0.28;
      outR[i] += lowR[i] * 0.28;
    }
    // Dense soft micro-droplets & bubbling creek accents
    for (let i = 0; i < 64; i++) {
      const t = rand() * (durationSec - 0.08);
      addMinnaertBubble(
        outL,
        outR,
        sr,
        t,
        0.018 + rand() * 0.04,
        420 + rand() * 2100,
        0.45 + rand() * 0.7,
        0.02 + rand() * 0.038,
        (rand() * 2 - 1) * 0.85
      );
    }
  } else if (presetId === 'footsteps') {
    const stepTimes = [0.06, 0.54 + (rand() - 0.5) * 0.06];
    stepTimes.forEach((stepT, idx) => {
      const pan = idx % 2 === 0 ? -0.18 : 0.18;
      // Soft damped heel/soil weight
      addSoftBodyThump(outL, outR, sr, stepT, 0.11, 108 + rand() * 18, 48, 0.42, pan);
      // Granular woodland dirt + dry leaf micro-crunches
      for (let g = 0; g < 16; g++) {
        const gt = stepT + rand() * 0.18;
        const dur = 0.018 + rand() * 0.055;
        const isCrisp = rand() > 0.48;
        addSoftNoiseGrain(
          outL,
          outR,
          g % 2 === 0 ? noise.pinkL : noise.brownR,
          sr,
          gt,
          dur,
          isCrisp ? 1100 + rand() * 900 : 180 + rand() * 260,
          isCrisp ? 4200 + rand() * 2400 : 1200 + rand() * 600,
          isCrisp ? 0.14 + rand() * 0.1 : 0.24 + rand() * 0.12,
          pan + (rand() - 0.5) * 0.25,
          Math.floor(rand() * totalLen)
        );
      }
    });
  } else if (presetId === 'leaves') {
    // Organic breeze gusts carrying soft rustling foliage grains
    for (let g = 0; g < 36; g++) {
      const gt = 0.02 + rand() * (durationSec - 0.28);
      const dur = 0.09 + rand() * 0.28;
      const pan = (rand() * 2 - 1) * 0.78;
      const envelopeBias = Math.sin((gt / durationSec) * Math.PI);
      addSoftNoiseGrain(
        outL,
        outR,
        g % 2 === 0 ? noise.pinkL : noise.pinkR,
        sr,
        gt,
        dur,
        900 + rand() * 1400,
        3600 + rand() * 3400,
        (0.08 + rand() * 0.12) * (0.45 + 0.55 * envelopeBias),
        pan,
        Math.floor(rand() * totalLen)
      );
    }
    // Underlying soft leafy sweep
    addSoftNoiseGrain(outL, outR, noise.pinkL, sr, 0.08, durationSec - 0.18, 420, 2900, 0.26, -0.3, 500);
    addSoftNoiseGrain(outL, outR, noise.pinkR, sr, 0.12, durationSec - 0.22, 460, 3100, 0.24, 0.3, 5500);
  } else if (presetId === 'wind') {
    const wL = Float32Array.from(noise.brownL);
    const wR = Float32Array.from(noise.brownR);
    applyOnePoleLowpass(wL, 520, sr);
    applyOnePoleHighpass(wL, 65, sr);
    applyOnePoleLowpass(wR, 560, sr);
    applyOnePoleHighpass(wR, 65, sr);
    const aL = Float32Array.from(noise.pinkL);
    const aR = Float32Array.from(noise.pinkR);
    applyOnePoleLowpass(aL, 1450, sr);
    applyOnePoleHighpass(aL, 190, sr);
    applyOnePoleLowpass(aR, 1550, sr);
    applyOnePoleHighpass(aR, 190, sr);

    for (let i = 0; i < totalLen; i++) {
      const u = i / totalLen;
      const swell = Math.pow(Math.sin(u * Math.PI), 1.4);
      const driftL = 0.72 + 0.28 * Math.sin(u * Math.PI * 3.1);
      const driftR = 0.72 + 0.28 * Math.cos(u * Math.PI * 2.7);
      outL[i] = (wL[i] * 0.58 + aL[i] * 0.28) * swell * driftL;
      outR[i] = (wR[i] * 0.58 + aR[i] * 0.28) * swell * driftR;
    }
  } else if (presetId === 'door_creak') {
    // Physically modeled stick-slip friction pulse train exciting wooden body resonances (NO metallic FM!)
    const creakDur = 0.92;
    const creakSamples = Math.floor(creakDur * sr);
    const excite = new Float32Array(creakSamples);
    let stickPhase = 0;
    for (let i = 0; i < creakSamples; i++) {
      const u = i / creakSamples;
      // Slow irregular wooden hinge rate (24–62 Hz stick-slip pulses)
      const rate = 28 + 32 * Math.sin(u * Math.PI * 0.92) + 8 * Math.sin(u * Math.PI * 7.5);
      stickPhase += rate / sr;
      if (stickPhase >= 1) {
        stickPhase -= 1;
        const amp = (0.55 + rand() * 0.45) * Math.sin(u * Math.PI);
        // Soft woody impulse (short smoothed burst rather than harsh click)
        const burst = Math.min(creakSamples - i, 28);
        for (let b = 0; b < burst; b++) {
          const bu = b / burst;
          excite[i + b] += amp * Math.sin(bu * Math.PI) * Math.exp(-bu * 2.2);
        }
      }
    }
    const body1 = Float32Array.from(excite);
    const body2 = Float32Array.from(excite);
    applyOnePoleHighpass(body1, 210, sr);
    applyOnePoleLowpass(body1, 560, sr);
    applyOnePoleHighpass(body2, 520, sr);
    applyOnePoleLowpass(body2, 1180, sr);

    const startOffset = Math.floor(0.08 * sr);
    for (let i = 0; i < creakSamples && startOffset + i < totalLen; i++) {
      const s = body1[i] * 0.72 + body2[i] * 0.34;
      outL[startOffset + i] += s * 0.95;
      outR[startOffset + i] += s * 0.85;
    }
    // Soft dry hinge friction breath + warm wooden settle bump
    addSoftNoiseGrain(outL, outR, noise.pinkL, sr, 0.08, 0.88, 300, 1400, 0.14, -0.08, 400);
    addSoftBodyThump(outL, outR, sr, 1.08, 0.16, 122, 54, 0.3, 0.05);
  } else if (presetId === 'hearth') {
    // Cozy warm brown noise rumble bed
    const bL = Float32Array.from(noise.brownL);
    const bR = Float32Array.from(noise.brownR);
    applyOnePoleLowpass(bL, 380, sr);
    applyOnePoleLowpass(bR, 410, sr);
    for (let i = 0; i < totalLen; i++) {
      const u = i / totalLen;
      const flicker = 0.82 + 0.18 * Math.sin(u * Math.PI * 6) + 0.08 * Math.cos(u * Math.PI * 11);
      outL[i] += bL[i] * 0.44 * flicker;
      outR[i] += bR[i] * 0.44 * (0.95 - 0.1 * Math.sin(u * Math.PI * 5));
    }
    // Randomized crisp organic wood crackles & warm tiny pops
    const pops = 26 + Math.floor(rand() * 12);
    for (let i = 0; i < pops; i++) {
      const t = rand() * (durationSec - 0.06);
      const big = rand() > 0.78;
      const pan = (rand() * 2 - 1) * 0.68;
      addSoftNoiseGrain(
        outL,
        outR,
        i % 2 === 0 ? noise.whiteL : noise.whiteR,
        sr,
        t,
        big ? 0.016 + rand() * 0.014 : 0.008 + rand() * 0.01,
        big ? 900 : 1800,
        big ? 4800 : 6200,
        big ? 0.42 : 0.18 + rand() * 0.12,
        pan,
        Math.floor(rand() * totalLen)
      );
      if (big) {
        addSoftBodyThump(outL, outR, sr, t, 0.028, 220 + rand() * 90, 95, 0.14, pan);
      }
    }
  } else if (presetId === 'whoosh') {
    const nL = Float32Array.from(noise.pinkL);
    const nR = Float32Array.from(noise.pinkR);
    applyOnePoleLowpass(nL, 2600, sr);
    applyOnePoleHighpass(nL, 180, sr);
    applyOnePoleLowpass(nR, 2800, sr);
    applyOnePoleHighpass(nR, 200, sr);
    for (let i = 0; i < totalLen; i++) {
      const u = i / totalLen;
      // Smooth aerodynamic cloth whoosh moving left-to-right
      const env = Math.pow(Math.sin(u * Math.PI), 1.65);
      const pan = -0.65 + u * 1.3;
      const pL = Math.cos(((pan + 1) * Math.PI) / 4);
      const pR = Math.sin(((pan + 1) * Math.PI) / 4);
      outL[i] += nL[i] * env * pL * 0.85;
      outR[i] += nR[i] * env * pR * 0.85;
    }
  } else if (presetId === 'chime') {
    // Warm storybook pentatonic arpeggio (C5 E5 G5 B5 D6)
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    const pitchShift = 0.96 + rand() * 0.08;
    notes.forEach((hz, idx) => {
      addWarmChimeNote(
        outL,
        outR,
        sr,
        idx * 0.085,
        1.15 - idx * 0.06,
        hz * pitchShift,
        0.26 - idx * 0.025,
        -0.45 + idx * 0.22
      );
    });
    // Tiny soft fairy air shimmer
    addSoftNoiseGrain(outL, outR, noise.pinkL, sr, 0.04, 0.72, 2600, 6800, 0.055, 0.1, 200);
  } else if (presetId === 'thunder') {
    const rL = Float32Array.from(noise.brownL);
    const rR = Float32Array.from(noise.brownR);
    applyOnePoleLowpass(rL, 340, sr);
    applyOnePoleLowpass(rR, 360, sr);
    const cL = Float32Array.from(noise.pinkL);
    const cR = Float32Array.from(noise.pinkR);
    applyOnePoleLowpass(cL, 950, sr);
    applyOnePoleHighpass(cL, 90, sr);
    applyOnePoleLowpass(cR, 950, sr);
    applyOnePoleHighpass(cR, 90, sr);
    for (let i = 0; i < totalLen; i++) {
      const u = i / totalLen;
      const crack = u < 0.14 ? Math.sin((u / 0.14) * Math.PI * 0.5) : Math.pow(1 - (u - 0.14) / 0.86, 1.55);
      const roll =
        0.65 +
        0.25 * Math.sin(u * Math.PI * 5.2 + 0.4) +
        0.16 * Math.sin(u * Math.PI * 11.4);
      const crackHigh = Math.exp(-Math.max(0, u - 0.05) * 9.5) * Math.min(1, u / 0.05);
      outL[i] = (rL[i] * 0.72 * roll + cL[i] * 0.28 * crackHigh) * crack;
      outR[i] = (rR[i] * 0.72 * (0.98 - 0.12 * Math.cos(u * Math.PI * 4.8)) + cR[i] * 0.28 * crackHigh) * crack;
    }
  }

  // Smooth fade-in/out to prevent clicks at boundaries
  const fadeIn = Math.max(16, Math.round(sr * (spec.loop ? 0.02 : 0.005)));
  const fadeOut = Math.max(32, Math.round(sr * (spec.loop ? 0.03 : 0.025)));
  for (let i = 0; i < fadeIn && i < totalLen; i++) {
    const g = i / fadeIn;
    outL[i] *= g;
    outR[i] *= g;
  }
  for (let i = 0; i < fadeOut && i < totalLen; i++) {
    const g = i / fadeOut;
    outL[totalLen - 1 - i] *= g;
    outR[totalLen - 1 - i] *= g;
  }

  // Run through OfflineAudioContext mastering chain: gentle air lowpass + warm velvet-noise room reverb
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const tailSec = spec.loop ? 0 : spec.reverbSec * 0.55;
  const renderLen = Math.round((durationSec + tailSec) * sr);
  const ctx = new OfflineCtx(2, renderLen, sr);

  const dryBuf = ctx.createBuffer(2, totalLen, sr);
  dryBuf.getChannelData(0).set(outL);
  dryBuf.getChannelData(1).set(outR);

  const src = ctx.createBufferSource();
  src.buffer = dryBuf;

  const airFilter = ctx.createBiquadFilter();
  airFilter.type = 'lowpass';
  airFilter.frequency.setValueAtTime(spec.airCutoffHz, 0);
  airFilter.Q.setValueAtTime(0.65, 0);

  const dryGain = ctx.createGain();
  dryGain.gain.setValueAtTime(1 - spec.reverbMix * 0.35, 0);

  const convolver = ctx.createConvolver();
  convolver.buffer = createWarmRoomImpulse(ctx, spec.reverbSec, seed + 55);

  const wetGain = ctx.createGain();
  wetGain.gain.setValueAtTime(spec.reverbMix, 0);

  src.connect(airFilter);
  airFilter.connect(dryGain);
  dryGain.connect(ctx.destination);
  airFilter.connect(convolver);
  convolver.connect(wetGain);
  wetGain.connect(ctx.destination);
  src.start(0);

  const rendered = await ctx.startRendering();

  // Soft-knee peak normalize cleanly to -1.2 dBFS (0.87) with DC removal
  let peak = 0;
  for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
    const data = rendered.getChannelData(ch);
    let mean = 0;
    for (let i = 0; i < data.length; i++) mean += data[i];
    mean /= Math.max(1, data.length);
    for (let i = 0; i < data.length; i++) {
      data[i] -= mean;
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak > 0.005) {
    const scale = 0.87 / peak;
    for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
      const data = rendered.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        data[i] *= scale;
      }
    }
  }

  const wavBuffer = audioBufferToWavArrayBuffer(rendered);
  const peaks = extractWaveformPeaks(rendered, 96);
  const baseLabel = customName?.trim() ? customName.trim().slice(0, 42) : spec.name;
  const clipName = totalVariants > 1 ? `${baseLabel} v${variantIndex + 1}` : baseLabel;

  const meta: AudioClipMeta = {
    id: `audio_foley_${uid()}`,
    name: clipName,
    kind: spec.kind,
    category: spec.category,
    source: 'edited',
    mimeType: 'audio/wav',
    byteSize: wavBuffer.byteLength,
    durationSec: rendered.duration,
    loop: spec.loop,
    trimStartSec: 0,
    trimEndSec: rendered.duration,
    fadeInSec: 0,
    fadeOutSec: 0,
    fadeCurve: 'smooth',
    loopCrossfadeSec: spec.loop ? 0.04 : 0,
    volume: 1,
    waveformPeaks: peaks,
    createdAt: new Date().toISOString(),
  };

  return { buffer: rendered, wavBuffer, peaks, meta };
}
