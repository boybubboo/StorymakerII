import type { TtsVoiceName } from '../../three/animation/voiceDirector';
import { decodeBase64ToUint8Array } from '../../three/animation/voiceDirector';

export interface VoiceCard {
  id: string;
  name: string;
  baseVoice: TtsVoiceName;
  personaStyle: string;
  language: string;
  preserveActing: boolean;
}

const STORAGE_KEY = 'maker.voiceCards.v1';

export const STARTER_VOICE_ARCHETYPES: ReadonlyArray<VoiceCard> = [
  {
    id: 'preset_storyteller',
    name: 'Warm Storyteller',
    baseVoice: 'Charon',
    personaStyle:
      'Rich, cozy storybook narrator with gentle warmth, clear enunciation, and measured wonder.',
    language: 'en-US',
    preserveActing: true,
  },
  {
    id: 'preset_badger',
    name: 'Sleepy Old Badger',
    baseVoice: 'Charon',
    personaStyle:
      'Gravelly, endearing elderly woodland creature, slightly raspy, unhurried, warm chuckles.',
    language: 'en-GB',
    preserveActing: true,
  },
  {
    id: 'preset_sprite',
    name: 'Mischievous Sprite',
    baseVoice: 'Zephyr',
    personaStyle:
      'Bright, sparkling, playful forest spirit, nimble cadence, cheeky grinning tone.',
    language: 'en-US',
    preserveActing: true,
  },
  {
    id: 'preset_hero',
    name: 'Brave Young Hero',
    baseVoice: 'Puck',
    personaStyle:
      'Energetic, earnest young adventurer, clear lively projection, hopeful and determined.',
    language: 'en-US',
    preserveActing: true,
  },
  {
    id: 'preset_villain',
    name: 'Dramatic Villain',
    baseVoice: 'Fenrir',
    personaStyle:
      'Deep, theatrical, velvety antagonist, crisp deliberate consonants, sly commanding presence.',
    language: 'en-GB',
    preserveActing: true,
  },
  {
    id: 'preset_whisper',
    name: 'Hushed Spirit',
    baseVoice: 'Kore',
    personaStyle:
      'Soft, breathy, intimate close-mic whisper with delicate pauses and gentle mystery.',
    language: 'en-US',
    preserveActing: true,
  },
];

export function loadSavedVoiceCards(): VoiceCard[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is VoiceCard => {
        if (!item || typeof item !== 'object') return false;
        const r = item as Partial<VoiceCard>;
        return (
          typeof r.id === 'string' &&
          typeof r.name === 'string' &&
          typeof r.baseVoice === 'string' &&
          typeof r.personaStyle === 'string'
        );
      })
      .map((r) => ({
        ...r,
        language: r.language || 'en-US',
        preserveActing: r.preserveActing !== false,
      }));
  } catch {
    return [];
  }
}

export function saveVoiceCards(cards: VoiceCard[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertVoiceCard(existing: VoiceCard[], card: VoiceCard): VoiceCard[] {
  const cleanName = card.name.trim();
  if (!cleanName) return existing;
  const idx = existing.findIndex(
    (c) => c.id === card.id || c.name.toLowerCase() === cleanName.toLowerCase()
  );
  const nextCard: VoiceCard = {
    ...card,
    name: cleanName,
  };
  const next =
    idx >= 0
      ? existing.map((c, i) => (i === idx ? nextCard : c))
      : [nextCard, ...existing];
  saveVoiceCards(next);
  return next;
}

export function removeVoiceCard(existing: VoiceCard[], cardId: string): VoiceCard[] {
  const next = existing.filter((c) => c.id !== cardId);
  saveVoiceCards(next);
  return next;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export interface RevoiceRequestParams {
  audioBuffer?: ArrayBuffer;
  mimeType?: string;
  voice: TtsVoiceName;
  personaStyle: string;
  language: string;
  preserveActing: boolean;
  scriptOverride?: string;
  apiKey?: string;
}

export interface RevoiceResult {
  wavBuffer: ArrayBuffer;
  mimeType: string;
  transcript: string;
  actingNotes: string;
  appliedStyle: string;
  voice: string;
  model: string;
}

export async function runActAndRevoice(
  params: RevoiceRequestParams
): Promise<RevoiceResult> {
  const body = {
    audioBase64: params.audioBuffer ? arrayBufferToBase64(params.audioBuffer) : '',
    mimeType: params.mimeType || 'audio/wav',
    voice: params.voice,
    personaStyle: params.personaStyle,
    language: params.language,
    preserveActing: params.preserveActing,
    scriptOverride: params.scriptOverride?.trim() || undefined,
    ...(params.apiKey ? { apiKey: params.apiKey } : {}),
  };

  const res = await fetch('/api/ai/revoice', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    audioBase64?: string;
    mimeType?: string;
    transcript?: string;
    actingNotes?: string;
    appliedStyle?: string;
    voice?: string;
    model?: string;
    error?: string;
  };

  if (!res.ok || !payload.audioBase64) {
    throw new Error(payload.error || 'Could not re-voice this recording.');
  }

  const decoded = decodeBase64ToUint8Array(payload.audioBase64);
  return {
    wavBuffer: decoded.buffer,
    mimeType: payload.mimeType || 'audio/wav',
    transcript: payload.transcript || '',
    actingNotes: payload.actingNotes || '',
    appliedStyle: payload.appliedStyle || params.personaStyle,
    voice: payload.voice || params.voice,
    model: payload.model || 'gemini-3.8-flash-tts',
  };
}
