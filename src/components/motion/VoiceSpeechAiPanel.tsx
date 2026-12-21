import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Loader2,
  Mic,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  fetchAiProviderStatus,
  useAiPreferences,
  type AiProviderServerStatus,
  type GeminiTtsModelId,
} from '../../ai/aiPreferences';
import { AiPreferencesTab } from '../ai/AiPreferencesTab';
import {
  TEST_DIALOGUE_SCRIPT,
  TTS_LANGUAGE_OPTIONS,
  TTS_OUTPUT_FORMATS,
  TTS_SAMPLE_RATES,
  TTS_STYLE_PRESETS,
  TTS_VOCAL_BURST_CHIPS,
  TTS_VOICE_OPTIONS,
  moodToSpeechStyle,
  type TtsAudioMimeType,
  type TtsGenerationOptions,
  type TtsSpeakerConfig,
  type TtsVoiceName,
} from '../../three/animation/voiceDirector';

const DUAL_SPEAKER_SAMPLE = `Alex: Hey! Did you hear the news? <gasp>
Sam: |yeah| Wait <chuckle> — say that again with feeling!`;

export interface VoiceSpeechAiPanelProps {
  script: string;
  onChangeScript: (next: string) => void;
  voice: TtsVoiceName;
  onChangeVoice: (next: TtsVoiceName) => void;
  mood: string;
  moodLabel?: string;
  actorName?: string;
  wordCount: number;
  duration: number;
  ttsBusy: boolean;
  ttsError: string;
  onClearError?: () => void;
  onGenerate: (textOverride?: string, options?: TtsGenerationOptions) => void | Promise<void>;
  onClose: () => void;
}

export const VoiceSpeechAiPanel: React.FC<VoiceSpeechAiPanelProps> = ({
  script,
  onChangeScript,
  voice,
  onChangeVoice,
  mood,
  moodLabel,
  actorName,
  wordCount,
  duration,
  ttsBusy,
  ttsError,
  onClearError,
  onGenerate,
  onClose,
}) => {
  const [prefs, updatePrefs] = useAiPreferences();
  const [tab, setTab] = useState<'assistant' | 'preferences'>('assistant');
  const [serverStatus, setServerStatus] = useState<AiProviderServerStatus | null>(null);

  const [mode, setMode] = useState<'single' | 'multi'>('single');
  const [language, setLanguage] = useState<string>('en-US');
  const [customLanguage, setCustomLanguage] = useState<string>('');
  const [styleText, setStyleText] = useState<string>(() => moodToSpeechStyle(mood));
  const [styleTouched, setStyleTouched] = useState(false);

  const [speakerA, setSpeakerA] = useState<TtsSpeakerConfig>({
    speaker: 'Alex',
    voice: 'Kore',
    style: 'Warm, expressive, curious conversational tone',
  });
  const [speakerB, setSpeakerB] = useState<TtsSpeakerConfig>({
    speaker: 'Sam',
    voice: 'Puck',
    style: 'Upbeat, energetic, quick-witted reaction',
  });

  const [mimeType, setMimeType] = useState<TtsAudioMimeType>('audio/wav');
  const [sampleRate, setSampleRate] = useState<8000 | 16000 | 24000>(24000);
  const [bitRate, setBitRate] = useState<number>(128000);
  const [useCustomTemp, setUseCustomTemp] = useState<boolean>(false);
  const [ttsTemperature, setTtsTemperature] = useState<number>(0.7);
  const [seedDraft, setSeedDraft] = useState<string>('');
  const [autoPlay, setAutoPlay] = useState<boolean>(true);

  const scriptInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    void fetchAiProviderStatus()
      .then((s) => setServerStatus(s))
      .catch(() => setServerStatus(null));
  }, [tab]);

  useEffect(() => {
    if (!styleTouched) {
      setStyleText(moodToSpeechStyle(mood));
    }
  }, [mood, styleTouched]);

  const effectiveLanguage =
    language === '__custom__' ? customLanguage.trim() || 'en-US' : language;

  const hasMultiTags = /<(laugh|gasp|breath|sigh|chuckle)>|\|[^|\n]+\|/i.test(script);
  const effectiveModel: GeminiTtsModelId =
    mode === 'multi' || hasMultiTags ? 'gemini-3.8-flash-tts' : prefs.geminiTtsModel;

  const insertTagIntoScript = (tag: string) => {
    const el = scriptInputRef.current;
    if (!el) {
      const next = script.trimEnd() ? `${script.trimEnd()} ${tag} ` : `${tag} `;
      onChangeScript(next);
      return;
    }
    const start = el.selectionStart ?? script.length;
    const end = el.selectionEnd ?? script.length;
    const before = script.slice(0, start);
    const after = script.slice(end);
    const needLead = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
    const needTrail = after.length > 0 && !/^\s/.test(after) ? ' ' : '';
    const insertion = `${needLead}${tag}${needTrail}`;
    const next = `${before}${insertion}${after}`;
    onChangeScript(next);
    requestAnimationFrame(() => {
      el.focus();
      const caret = before.length + insertion.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleGenerateSpeech = () => {
    const trimmed = script.trim();
    if (!trimmed || ttsBusy) return;
    if (onClearError) onClearError();
    const parsedSeed =
      seedDraft.trim() !== '' && Number.isFinite(Number(seedDraft))
        ? Math.max(0, Math.floor(Number(seedDraft)))
        : undefined;

    const options: TtsGenerationOptions = {
      apiKey: prefs.geminiApiKey || undefined,
      autoPlay,
      mode,
      model: effectiveModel,
      voice,
      style: styleText.trim() || moodToSpeechStyle(mood),
      language: effectiveLanguage,
      mimeType,
      sampleRate,
      bitRate: mimeType !== 'audio/wav' ? bitRate : undefined,
      temperature: useCustomTemp ? ttsTemperature : undefined,
      seed: parsedSeed,
      speakers:
        mode === 'multi'
          ? [
              {
                speaker: speakerA.speaker.trim() || 'Alex',
                voice: speakerA.voice,
                style: speakerA.style?.trim() || undefined,
                language: effectiveLanguage,
              },
              {
                speaker: speakerB.speaker.trim() || 'Sam',
                voice: speakerB.voice,
                style: speakerB.style?.trim() || undefined,
                language: effectiveLanguage,
              },
            ]
          : undefined,
      clipName:
        mode === 'multi'
          ? `${speakerA.speaker.trim() || 'Alex'} & ${speakerB.speaker.trim() || 'Sam'}`
          : undefined,
    };
    void onGenerate(trimmed, options);
  };

  const hasGeminiKey = Boolean(prefs.geminiApiKey.trim() || serverStatus?.geminiConfigured);
  const modelBadgeText =
    effectiveModel === 'gemini-3.8-flash-tts' ? 'Flash TTS' : 'Flash Lite TTS';

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#141720] text-[#F3F5FA]">
      {/* Header matching studio Contextual AI panels */}
      <header className="shrink-0 px-3 py-2.5 border-b border-white/[0.08] bg-[#171A23] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: '#f2b84b22',
                color: '#f2b84b',
                border: '1px solid #f2b84b55',
              }}
            >
              <Volume2 size={15} />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs font-extrabold tracking-tight truncate">
                Voice &amp; Speech AI
              </h2>
              <p className="text-[10px] truncate text-[#949BB0]">
                {actorName ? `Casting for ${actorName}` : 'Google Gemini Human TTS'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="Close AI panel (return to Visemes & Expressions)"
            aria-label="Close Voice AI"
            className="p-1.5 rounded-lg shrink-0 text-[#949BB0] hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex items-center justify-between gap-1.5">
          <div className="inline-flex p-0.5 rounded-xl border bg-[#0F1117] border-white/[0.08]">
            <button
              type="button"
              onClick={() => setTab('assistant')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                tab === 'assistant'
                  ? 'bg-[#f2b84b] text-[#0e1d18]'
                  : 'text-[#949BB0] hover:text-white'
              }`}
            >
              <Sparkles size={11} />
              <span>Assistant</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('preferences')}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                tab === 'preferences'
                  ? 'bg-[#7C5CFF] text-white'
                  : 'text-[#949BB0] hover:text-white'
              }`}
            >
              <SlidersHorizontal size={11} />
              <span>Preferences</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setTab('preferences')}
            title="Switch TTS model or set Gemini API key in Preferences"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap truncate max-w-[150px] bg-white/[0.06] text-[#C8D0E4] hover:bg-white/[0.1]"
          >
            <span
              className={`size-1.5 rounded-full shrink-0 ${
                hasGeminiKey ? 'bg-[#20B46A]' : 'bg-[#F59E0B]'
              }`}
            />
            <span className="truncate">{modelBadgeText}</span>
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto maker-scroll p-3 space-y-3">
        {tab === 'assistant' ? (
          <>
            {!hasGeminiKey && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 space-y-1.5">
                <div className="flex items-center justify-between gap-1 font-bold text-amber-300">
                  <span>Gemini API Key Needed</span>
                  <button
                    type="button"
                    onClick={() => setTab('preferences')}
                    className="px-2 py-0.5 rounded-md bg-[#7C5CFF] text-white text-[10px] font-bold hover:opacity-90"
                  >
                    Open Preferences
                  </button>
                </div>
                <div className="text-[10px] leading-relaxed text-[#f3ead3]/85">
                  Paste your Gemini API key in the Preferences tab (saved locally in your browser) to enable voice generation.
                </div>
              </div>
            )}

            {/* Mode Toggle: Single Voice vs Dual Speaker */}
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#0F1117] p-1 border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMode('single')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                  mode === 'single'
                    ? 'bg-[#f2b84b] text-[#0e1d18]'
                    : 'text-[#949BB0] hover:text-white'
                }`}
              >
                <Mic size={11} />
                <span>Single Voice</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('multi')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                  mode === 'multi'
                    ? 'bg-[#f2b84b] text-[#0e1d18]'
                    : 'text-[#949BB0] hover:text-white'
                }`}
              >
                <Users size={11} />
                <span>2 Speakers</span>
              </button>
            </div>

            {/* Spoken Script Input + Quick Fill + Vocal Bursts */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-1 text-[11px]">
                <label htmlFor="voice-ai-script" className="font-bold text-[#F3F5FA]">
                  Spoken Words / Script
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeScript(TEST_DIALOGUE_SCRIPT);
                      if (onClearError) onClearError();
                    }}
                    className="px-1.5 py-0.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-[10px] font-semibold text-[#C8D0E4]"
                  >
                    Test Line
                  </button>
                  {mode === 'multi' && (
                    <button
                      type="button"
                      onClick={() => {
                        onChangeScript(DUAL_SPEAKER_SAMPLE);
                        if (onClearError) onClearError();
                      }}
                      className="px-1.5 py-0.5 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-[10px] font-semibold text-[#f2b84b]"
                    >
                      2-Speaker Sample
                    </button>
                  )}
                  {script && (
                    <button
                      type="button"
                      onClick={() => onChangeScript('')}
                      className="px-1.5 py-0.5 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[10px] text-[#949BB0]"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <textarea
                id="voice-ai-script"
                ref={scriptInputRef}
                rows={4}
                value={script}
                onChange={(e) => {
                  onChangeScript(e.target.value);
                  if (onClearError && ttsError) onClearError();
                }}
                placeholder={
                  mode === 'multi'
                    ? 'Alex: Hello there! <chuckle>\nSam: |yeah| Ready to roll!'
                    : 'Write what your character should say aloud with realistic human speech & lip-sync...'
                }
                className="w-full rounded-xl bg-[#0F1117] border border-white/10 focus:border-[#f2b84b] focus:outline-none p-2.5 text-xs leading-relaxed text-white placeholder:text-[#6B7285] resize-y"
              />

              {/* Expressive Vocal Bursts & Backchannels */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-[#949BB0]">
                  <span>Insert vocal bursts / overlaps</span>
                  <span className="tabular-nums">{script.length}/2400</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {TTS_VOCAL_BURST_CHIPS.map((chip) => (
                    <button
                      key={chip.tag}
                      type="button"
                      title={chip.hint}
                      onClick={() => insertTagIntoScript(chip.tag)}
                      className="px-1.5 py-0.5 rounded-md bg-[#171A23] border border-white/10 hover:border-[#f2b84b]/60 text-[10px] font-mono text-[#E2E8F0]"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Single Voice Casting vs Multi-Speaker Casting */}
            {mode === 'single' ? (
              <div className="p-2.5 rounded-xl bg-[#171A23] border border-white/[0.08] space-y-2.5">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-[#949BB0]">
                    Human Voice
                  </label>
                  <select
                    aria-label="Human voice"
                    value={voice}
                    disabled={ttsBusy}
                    onChange={(e) => onChangeVoice(e.target.value as TtsVoiceName)}
                    className="w-full h-8 px-2.5 rounded-xl bg-[#0F1117] border border-white/10 text-[11px] font-bold text-white"
                  >
                    {TTS_VOICE_OPTIONS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-[#949BB0]">
                    {TTS_VOICE_OPTIONS.find((v) => v.id === voice)?.hint}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[10px] font-bold text-[#949BB0]">
                      Voice Design / Delivery Style
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setStyleTouched(false);
                        setStyleText(moodToSpeechStyle(mood));
                      }}
                      className="text-[10px] font-bold text-[#f2b84b] hover:underline"
                    >
                      Match Mood ({moodLabel || mood})
                    </button>
                  </div>
                  <input
                    type="text"
                    aria-label="Voice delivery style"
                    value={styleText}
                    onChange={(e) => {
                      setStyleTouched(true);
                      setStyleText(e.target.value);
                    }}
                    placeholder="e.g. Cheerful husky mentor speaking warmly"
                    className="w-full h-8 px-2.5 rounded-xl bg-[#0F1117] border border-white/10 text-[11px] text-white placeholder:text-[#6B7285]"
                  />
                  <div className="flex flex-wrap gap-1">
                    {TTS_STYLE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setStyleTouched(true);
                          setStyleText(preset.style);
                        }}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold border transition-colors ${
                          styleText === preset.style
                            ? 'bg-[#f2b84b]/20 border-[#f2b84b]/60 text-[#f2b84b]'
                            : 'bg-[#0F1117] border-white/10 text-[#C8D0E4] hover:border-white/25'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-2.5 rounded-xl bg-[#171A23] border border-white/[0.08] space-y-2.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-[#949BB0]">
                  <span>Speakers (prefix lines with Name:)</span>
                  <span className="text-[#f2b84b]">Flash TTS</span>
                </div>
                {[
                  { label: 'Speaker A', state: speakerA, setter: setSpeakerA },
                  { label: 'Speaker B', state: speakerB, setter: setSpeakerB },
                ].map(({ label, state, setter }) => (
                  <div
                    key={label}
                    className="p-2 rounded-lg bg-[#0F1117] border border-white/[0.07] space-y-1.5"
                  >
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        aria-label={`${label} name`}
                        value={state.speaker}
                        onChange={(e) => setter({ ...state, speaker: e.target.value })}
                        placeholder="Name"
                        className="h-7 px-2 rounded-lg bg-[#171A23] border border-white/10 text-[11px] font-bold text-white"
                      />
                      <select
                        aria-label={`${label} voice`}
                        value={state.voice}
                        onChange={(e) =>
                          setter({ ...state, voice: e.target.value as TtsVoiceName })
                        }
                        className="h-7 px-1.5 rounded-lg bg-[#171A23] border border-white/10 text-[11px] font-semibold text-white"
                      >
                        {TTS_VOICE_OPTIONS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.id}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      aria-label={`${label} style`}
                      value={state.style ?? ''}
                      onChange={(e) => setter({ ...state, style: e.target.value })}
                      placeholder="Optional delivery style..."
                      className="w-full h-7 px-2 rounded-lg bg-[#171A23] border border-white/10 text-[10px] text-[#E2E8F0] placeholder:text-[#6B7285]"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Language / Accent */}
            <div className="p-2.5 rounded-xl bg-[#171A23] border border-white/[0.08] space-y-1.5">
              <label className="block text-[10px] font-bold text-[#949BB0]">
                Language &amp; Accent (BCP-47)
              </label>
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full h-8 px-2.5 rounded-xl bg-[#0F1117] border border-white/10 text-[11px] font-semibold text-white"
              >
                {TTS_LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} ({lang.code})
                  </option>
                ))}
                <option value="__custom__">Custom BCP-47 tag...</option>
              </select>
              {language === '__custom__' && (
                <input
                  type="text"
                  value={customLanguage}
                  onChange={(e) => setCustomLanguage(e.target.value)}
                  placeholder="e.g. en-IE or es-AR"
                  className="w-full h-7 px-2 rounded-lg bg-[#0F1117] border border-white/10 text-[11px] font-mono text-white"
                />
              )}
            </div>

            {/* Native Audio Format & Generation Controls */}
            <details className="p-2.5 rounded-xl bg-[#171A23] border border-white/[0.08] space-y-2">
              <summary className="cursor-pointer flex items-center justify-between text-[11px] font-bold text-[#E2E8F0]">
                <span className="inline-flex items-center gap-1.5">
                  <Settings2 size={12} className="text-[#f2b84b]" />
                  <span>Native Audio &amp; Model Controls</span>
                </span>
                <span className="text-[10px] font-mono text-[#949BB0]">
                  {mimeType.split('/')[1]?.toUpperCase()} · {sampleRate / 1000}kHz
                </span>
              </summary>

              <div className="pt-2 space-y-2.5 border-t border-white/[0.06]">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-[#949BB0]">
                    Gemini TTS Model
                  </label>
                  <select
                    aria-label="Gemini TTS Model"
                    value={prefs.geminiTtsModel}
                    onChange={(e) =>
                      updatePrefs({ geminiTtsModel: e.target.value as GeminiTtsModelId })
                    }
                    className="w-full h-7 px-2 rounded-lg bg-[#0F1117] border border-white/10 text-[10px] font-semibold text-white"
                  >
                    <option value="gemini-3.8-flash-lite-tts">
                      gemini-3.8-flash-lite-tts (Fast)
                    </option>
                    <option value="gemini-3.8-flash-tts">
                      gemini-3.8-flash-tts (Pro / Multi-Speaker)
                    </option>
                  </select>
                  {(mode === 'multi' || hasMultiTags) &&
                    prefs.geminiTtsModel !== 'gemini-3.8-flash-tts' && (
                      <p className="text-[9px] text-[#f2b84b]">
                        Auto-upgrading this take to gemini-3.8-flash-tts for dialogue/vocal tags.
                      </p>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-[#949BB0]">
                      Format
                    </label>
                    <select
                      aria-label="Audio format"
                      value={mimeType}
                      onChange={(e) => setMimeType(e.target.value as TtsAudioMimeType)}
                      className="w-full h-7 px-1.5 rounded-lg bg-[#0F1117] border border-white/10 text-[10px] font-semibold text-white"
                    >
                      {TTS_OUTPUT_FORMATS.map((f) => (
                        <option key={f.mimeType} value={f.mimeType}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-[#949BB0]">
                      Sample Rate
                    </label>
                    <select
                      aria-label="Sample rate"
                      value={sampleRate}
                      onChange={(e) =>
                        setSampleRate(Number(e.target.value) as 8000 | 16000 | 24000)
                      }
                      className="w-full h-7 px-1.5 rounded-lg bg-[#0F1117] border border-white/10 text-[10px] font-semibold text-white"
                    >
                      {TTS_SAMPLE_RATES.map((sr) => (
                        <option key={sr} value={sr}>
                          {sr} Hz
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {mimeType !== 'audio/wav' && (
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold text-[#949BB0]">
                      Bitrate (bps)
                    </label>
                    <select
                      aria-label="Audio bitrate"
                      value={bitRate}
                      onChange={(e) => setBitRate(Number(e.target.value))}
                      className="w-full h-7 px-2 rounded-lg bg-[#0F1117] border border-white/10 text-[10px] font-semibold text-white"
                    >
                      <option value={64000}>64 kbps</option>
                      <option value={128000}>128 kbps</option>
                      <option value={192000}>192 kbps</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <label className="inline-flex items-center gap-1.5 font-bold text-[#949BB0]">
                      <input
                        type="checkbox"
                        checked={useCustomTemp}
                        onChange={(e) => setUseCustomTemp(e.target.checked)}
                        className="accent-[#f2b84b]"
                      />
                      <span>Expressiveness (Temp)</span>
                    </label>
                    <span className="font-mono text-[#f2b84b]">
                      {useCustomTemp ? ttsTemperature.toFixed(2) : 'Auto'}
                    </span>
                  </div>
                  {useCustomTemp && (
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={ttsTemperature}
                      onChange={(e) => setTtsTemperature(Number(e.target.value))}
                      className="w-full h-1.5 accent-[#f2b84b] cursor-pointer"
                    />
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-bold text-[#949BB0] shrink-0">
                    Seed (optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={seedDraft}
                    onChange={(e) => setSeedDraft(e.target.value)}
                    placeholder="Random take"
                    className="w-28 h-7 px-2 rounded-lg bg-[#0F1117] border border-white/10 text-[10px] font-mono text-white placeholder:text-[#6B7285]"
                  />
                </div>
              </div>
            </details>

            <label className="flex items-center gap-2 text-[11px] font-semibold text-[#C8D0E4] cursor-pointer">
              <input
                type="checkbox"
                checked={autoPlay}
                onChange={(e) => setAutoPlay(e.target.checked)}
                className="accent-[#f2b84b]"
              />
              <span>Open timeline, align phonemes &amp; auto-play</span>
            </label>

            {/* Missing key / TTS Error Alert with direct jump to Preferences */}
            {ttsError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-[11px] text-rose-200 space-y-2"
              >
                <div className="flex items-start gap-1.5">
                  <AlertTriangle size={13} className="shrink-0 text-rose-400 mt-0.5" />
                  <span>{ttsError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('preferences')}
                  className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-bold text-white inline-flex items-center gap-1"
                >
                  <SlidersHorizontal size={10} />
                  <span>Open Preferences</span>
                </button>
              </div>
            )}

            {wordCount > 0 && duration > 0 && !ttsError && (
              <div className="px-2.5 py-1.5 rounded-xl bg-[#20B46A]/10 border border-[#20B46A]/30 text-[10px] text-[#9be4cb] flex items-center justify-between">
                <span>Timeline synced</span>
                <span className="font-mono font-bold">
                  {wordCount} words · {duration.toFixed(2)}s
                </span>
              </div>
            )}
          </>
        ) : (
          <AiPreferencesTab embedded={false} serverStatus={serverStatus} />
        )}
      </div>

      {/* Bottom Action Footer on Assistant tab */}
      {tab === 'assistant' && (
        <footer className="shrink-0 p-3 border-t border-white/[0.08] bg-[#171A23] space-y-1.5">
          <button
            type="button"
            disabled={!script.trim() || ttsBusy}
            onClick={handleGenerateSpeech}
            className="w-full h-9 rounded-xl bg-[#f2b84b] hover:brightness-105 disabled:opacity-45 text-[#0e1d18] text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all"
          >
            {ttsBusy ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Synthesizing Voice...</span>
              </>
            ) : (
              <>
                <Sparkles size={14} />
                <span>Generate Human Speech &amp; Sync</span>
              </>
            )}
          </button>
        </footer>
      )}
    </div>
  );
};
