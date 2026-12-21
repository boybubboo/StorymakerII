import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Cpu,
  Download,
  ExternalLink,
  FolderOpen,
  Globe,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  AI_CONFIG_FILE_NAME,
  exportAiPreferencesConfigFile,
  fetchAiProviderStatus,
  fetchCloudAiModels,
  parseAiPreferencesConfigFile,
  probeLocalAiServer,
  useAiPreferences,
  type AiProviderKind,
  type AiProviderServerStatus,
  type GeminiTtsModelId,
  type SavedAiProfile,
} from '../../ai/aiPreferences';

const GEMINI_TEXT_MODELS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini Flash (Fast & Low Cost)' },
  { id: 'gemini-4-neon', label: 'Gemini Pro (Deep Reasoning)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
];

const GEMINI_TTS_MODELS: { id: GeminiTtsModelId; label: string }[] = [
  { id: 'gemini-3.8-flash-lite-tts', label: 'Gemini 3.8 Flash Lite TTS (Fast Standard)' },
  { id: 'gemini-3.8-flash-tts', label: 'Gemini 3.8 Flash TTS (Voice Design & Multi-Speaker)' },
];

export interface AiPreferencesTabProps {
  /** Match host theme tokens: true for light/dark studio panels, false for dark cards */
  embedded?: boolean;
  /** Optional external serverStatus if parent already fetched it */
  serverStatus?: AiProviderServerStatus | null;
}

export const AiPreferencesTab: React.FC<AiPreferencesTabProps> = ({
  embedded = false,
  serverStatus: externalStatus,
}) => {
  const [prefs, updatePrefs, resetPrefs, savePrefsNow] = useAiPreferences();
  const [localStatus, setLocalStatus] = useState<AiProviderServerStatus | null>(null);
  const serverStatus = externalStatus !== undefined ? externalStatus : localStatus;

  const [localModels, setLocalModels] = useState<string[]>([]);
  const [probingLocal, setProbingLocal] = useState(false);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [cloudModels, setCloudModels] = useState<string[]>([]);
  const [probingCloud, setProbingCloud] = useState(false);
  const [cloudProbeError, setCloudProbeError] = useState<string | null>(null);
  const [profileNameDraft, setProfileNameDraft] = useState<string>('');
  const [prefsSavedNotice, setPrefsSavedNotice] = useState<string | null>(null);
  const configFileInputRef = useRef<HTMLInputElement | null>(null);
  const [configFileError, setConfigFileError] = useState<string | null>(null);
  const [configDragOver, setConfigDragOver] = useState(false);

  useEffect(() => {
    if (externalStatus !== undefined) return;
    void fetchAiProviderStatus()
      .then((s) => setLocalStatus(s))
      .catch(() => setLocalStatus(null));
  }, [externalStatus]);

  const showPrefsSavedFeedback = (msg: string) => {
    setPrefsSavedNotice(msg);
    setTimeout(() => {
      setPrefsSavedNotice((prev) => (prev === msg ? null : prev));
    }, 2600);
  };

  const handleSavePrefsExplicit = async (label = 'Saved') => {
    await savePrefsNow();
    showPrefsSavedFeedback(label);
  };

  const handleProbeLocalModels = async () => {
    setProbingLocal(true);
    setProbeError(null);
    try {
      const { models, resolvedBaseUrl } = await probeLocalAiServer(prefs.localBaseUrl);
      setLocalModels(models);
      const patch: Partial<typeof prefs> = {};
      if (resolvedBaseUrl && resolvedBaseUrl !== prefs.localBaseUrl.replace(/\/+$/, '')) {
        patch.localBaseUrl = resolvedBaseUrl;
      }
      if (models.length > 0 && !models.includes(prefs.localModel)) {
        patch.localModel = models[0];
      }
      if (Object.keys(patch).length > 0) {
        updatePrefs(patch);
      }
      if (models.length === 0) {
        setProbeError('Connected, but no models are currently loaded in LM Studio / Ollama.');
      }
    } catch (err) {
      setLocalModels([]);
      setProbeError(
        err instanceof Error ? err.message : 'Could not reach local AI server.'
      );
    } finally {
      setProbingLocal(false);
    }
  };

  const handleProbeCloudModels = async () => {
    setProbingCloud(true);
    setCloudProbeError(null);
    try {
      const { models, resolvedBaseUrl } = await fetchCloudAiModels(
        prefs.openaiBaseUrl,
        prefs.openaiApiKey || undefined
      );
      setCloudModels(models);
      const patch: Partial<typeof prefs> = {};
      if (resolvedBaseUrl && resolvedBaseUrl !== prefs.openaiBaseUrl.replace(/\/+$/, '')) {
        patch.openaiBaseUrl = resolvedBaseUrl;
      }
      if (models.length > 0 && !models.includes(prefs.openaiModel)) {
        patch.openaiModel = models[0];
      }
      if (Object.keys(patch).length > 0) {
        updatePrefs(patch);
      }
      if (models.length === 0) {
        setCloudProbeError('Connected, but the server returned an empty model list.');
      }
    } catch (err) {
      setCloudModels([]);
      setCloudProbeError(
        err instanceof Error ? err.message : 'Could not reach cloud inference server.'
      );
    } finally {
      setProbingCloud(false);
    }
  };

  const handleExportConfigFile = async () => {
    setConfigFileError(null);
    try {
      const mode = await exportAiPreferencesConfigFile(prefs);
      showPrefsSavedFeedback(
        mode === 'saved-picker' ? 'Saved config file' : `Downloaded ${AI_CONFIG_FILE_NAME}`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setConfigFileError(
        err instanceof Error ? err.message : 'Could not save config file.'
      );
    }
  };

  const handleImportConfigFile = async (file: File) => {
    setConfigFileError(null);
    try {
      const imported = await parseAiPreferencesConfigFile(file, prefs);
      updatePrefs(imported);
      await savePrefsNow();
      showPrefsSavedFeedback(`Loaded ${file.name}`);
    } catch (err) {
      setConfigFileError(
        err instanceof Error ? err.message : 'Could not load config file.'
      );
    }
  };

  const handleSaveCurrentProfile = async (explicitName?: string) => {
    const fallbackName =
      prefs.provider === 'local'
        ? 'LM Studio (Local)'
        : prefs.provider === 'openaiCompat'
        ? prefs.openaiBaseUrl.includes('cheaperinference')
          ? 'CheaperInference Cloud'
          : 'Custom Cloud'
        : 'Gemini';
    const cleanName = ((explicitName ?? profileNameDraft).trim() || fallbackName).slice(0, 80);
    const baseUrl =
      prefs.provider === 'local'
        ? prefs.localBaseUrl.trim()
        : prefs.provider === 'openaiCompat'
        ? prefs.openaiBaseUrl.trim()
        : '';
    const model =
      prefs.provider === 'local'
        ? prefs.localModel.trim()
        : prefs.provider === 'openaiCompat'
        ? prefs.openaiModel.trim()
        : prefs.geminiModel.trim();

    const existingIdx = prefs.savedProfiles.findIndex(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    const nextProfile: SavedAiProfile = {
      id:
        existingIdx >= 0
          ? prefs.savedProfiles[existingIdx].id
          : `profile-${Date.now().toString(36)}`,
      name: cleanName,
      provider: prefs.provider,
      baseUrl,
      model,
    };
    const nextProfiles =
      existingIdx >= 0
        ? prefs.savedProfiles.map((p, idx) => (idx === existingIdx ? nextProfile : p))
        : [...prefs.savedProfiles, nextProfile];

    updatePrefs({ savedProfiles: nextProfiles });
    setProfileNameDraft('');
    await savePrefsNow();
    showPrefsSavedFeedback(`Saved profile "${cleanName}"`);
  };

  const handleApplyProfile = async (profile: SavedAiProfile) => {
    const patch: Partial<typeof prefs> = { provider: profile.provider };
    if (profile.provider === 'local') {
      if (profile.baseUrl) patch.localBaseUrl = profile.baseUrl;
      if (profile.model) patch.localModel = profile.model;
    } else if (profile.provider === 'openaiCompat') {
      if (profile.baseUrl) patch.openaiBaseUrl = profile.baseUrl;
      if (profile.model) patch.openaiModel = profile.model;
    } else if (profile.model) {
      patch.geminiModel = profile.model;
    }
    updatePrefs(patch);
    await savePrefsNow();
    showPrefsSavedFeedback(`Loaded "${profile.name}"`);
  };

  const handleDeleteProfile = async (id: string) => {
    updatePrefs({
      savedProfiles: prefs.savedProfiles.filter((p) => p.id !== id),
    });
    await savePrefsNow();
  };

  return (
    <div className="space-y-3">
      <div className="p-2.5 rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/30 flex items-center justify-between gap-2 text-[11px]">
        <div className="space-y-0.5 min-w-0">
          <div className="font-bold text-[#7C5CFF] dark:text-[#C4B5FD] flex items-center gap-1.5">
            <span>Saved across sessions &amp; tabs</span>
            {prefsSavedNotice && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-[#20B46A]">
                <Check size={10} />
                {prefsSavedNotice}
              </span>
            )}
          </div>
          <div
            className={`text-[10px] ${
              embedded ? 'text-slate-600 dark:text-[#949BB0]' : 'text-[#949BB0]'
            }`}
          >
            Provider, server URL &amp; model reload automatically.
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleSavePrefsExplicit('Settings saved')}
            className="px-2 py-1 rounded-lg bg-[#20B46A] hover:opacity-95 text-white text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Save size={10} />
            <span>Save</span>
          </button>
          <button
            type="button"
            onClick={resetPrefs}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
              embedded
                ? 'bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-transparent'
                : 'bg-white/[0.06] hover:bg-white/[0.12]'
            }`}
          >
            <RotateCcw size={11} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Gemini Speech (TTS) Engine Card — Always easy to inspect & configure */}
      <div
        className={`p-3 rounded-xl border space-y-2.5 ${
          embedded
            ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08]'
            : 'bg-[#171A23] border-white/[0.08]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
          <div className="flex items-center gap-1.5 font-bold">
            <Volume2 size={13} className="text-[#f2b84b]" />
            <span>Gemini Voice TTS Model</span>
          </div>
          <strong
            className={
              prefs.geminiApiKey.trim()
                ? 'text-[#f2b84b]'
                : serverStatus?.geminiConfigured
                ? 'text-[#20B46A]'
                : 'text-[#F59E0B]'
            }
          >
            {prefs.geminiApiKey.trim()
              ? 'Using custom key'
              : serverStatus
              ? serverStatus.geminiConfigured
                ? 'Server key configured'
                : 'Key not set'
              : 'Checking…'}
          </strong>
        </div>

        <select
          aria-label="Gemini Voice TTS Model"
          value={prefs.geminiTtsModel}
          onChange={(e) =>
            updatePrefs({ geminiTtsModel: e.target.value as GeminiTtsModelId })
          }
          className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-semibold ${
            embedded
              ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
              : 'bg-[#0F1117] border-white/10 text-white'
          }`}
        >
          {GEMINI_TTS_MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label
              className={`text-[10px] font-bold ${
                embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
              }`}
            >
              Gemini API Key (saved in browser localStorage)
            </label>
            {prefs.geminiApiKey.trim() && (
              <button
                type="button"
                onClick={() => updatePrefs({ geminiApiKey: '' })}
                className="text-[10px] font-bold text-[#f2b84b] hover:underline"
              >
                Clear custom key
              </button>
            )}
          </div>
          <input
            type="password"
            value={prefs.geminiApiKey}
            onChange={(e) => updatePrefs({ geminiApiKey: e.target.value })}
            placeholder={
              serverStatus?.geminiConfigured
                ? 'Using server key. Paste key here to override.'
                : 'Paste Gemini API key (AIzaSy...) here or add to Secrets'
            }
            className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-mono ${
              embedded
                ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                : 'bg-[#0F1117] border-white/10 text-white'
            }`}
          />
        </div>

        <p
          className={`text-[10px] leading-relaxed ${
            embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
          }`}
        >
          Human speech routes securely through <code>/api/ai/tts</code> using your Gemini API key.
        </p>

        {!serverStatus?.geminiConfigured && !prefs.geminiApiKey.trim() && (
          <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10px] space-y-1 text-amber-200">
            <div className="font-bold text-amber-300">Why is a Gemini key needed?</div>
            <div className="leading-relaxed text-[#f3ead3]/85">
              Your <strong>CheaperInference</strong> key below powers scene &amp; building generation. However, <strong>Human Voice &amp; Lip-Sync</strong> uses Google&apos;s native Gemini speech engine (Kore, Puck, Charon, Fenrir, Zephyr).
            </div>
            <div className="leading-relaxed text-[#f3ead3]/85">
              Paste your key directly into the <strong>Gemini API Key</strong> box above (or in Settings &rarr; Secrets). Get a free key at{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-bold text-amber-400 hover:text-white"
              >
                aistudio.google.com/apikey
              </a>.
            </div>
          </div>
        )}

        {prefs.geminiApiKey.trim() && (
          <div className="p-1.5 rounded-lg bg-[#20B46A]/10 border border-[#20B46A]/30 text-[10px] text-[#20B46A] flex items-center gap-1.5 font-bold">
            <Check size={12} className="shrink-0" />
            <span>Ready for Voice &amp; Lip-Sync generation</span>
          </div>
        )}
      </div>

      {/* Local Desktop Config File (survives GitHub re-imports & fresh previews) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setConfigDragOver(true);
        }}
        onDragLeave={() => setConfigDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setConfigDragOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) {
            void handleImportConfigFile(dropped);
          }
        }}
        className={`p-2.5 rounded-xl border space-y-2 transition-colors ${
          configDragOver
            ? 'bg-[#7C5CFF]/15 border-[#7C5CFF]'
            : embedded
            ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08]'
            : 'bg-[#171A23] border-white/[0.08]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
          <span>Desktop Config File</span>
          <span className="text-[10px] font-normal text-slate-500 dark:text-[#949BB0]">
            Stays off GitHub
          </span>
        </div>
        <p
          className={`text-[10px] leading-relaxed ${
            embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
          }`}
        >
          Save your provider, model, and config to <code>{AI_CONFIG_FILE_NAME}</code> on
          your Desktop. Drop it here or click Load after re-importing from GitHub.
        </p>
        <input
          ref={configFileInputRef}
          type="file"
          accept=".json,.env,application/json,text/plain"
          className="hidden"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = '';
            if (chosen) {
              void handleImportConfigFile(chosen);
            }
          }}
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleExportConfigFile()}
            className="px-2.5 py-1 rounded-lg bg-[#7C5CFF] hover:opacity-95 text-white text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
          >
            <Download size={11} />
            <span>Save Config to Desktop</span>
          </button>
          <button
            type="button"
            onClick={() => configFileInputRef.current?.click()}
            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap border ${
              embedded
                ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#E2E8F0] hover:border-[#7C5CFF]/50'
                : 'bg-[#0F1117] border-white/15 text-[#E2E8F0] hover:border-[#7C5CFF]/50'
            }`}
          >
            <FolderOpen size={11} />
            <span>Load Config File</span>
          </button>
        </div>
        {configFileError && (
          <p className="text-[10px] text-rose-500 dark:text-rose-400">{configFileError}</p>
        )}
      </div>

      {/* Saved Endpoint Profiles */}
      <div
        className={`p-2.5 rounded-xl border space-y-2 ${
          embedded
            ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08]'
            : 'bg-[#171A23] border-white/[0.08]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
          <span>Saved Endpoints</span>
          <span className="text-[10px] font-normal text-slate-500 dark:text-[#949BB0]">
            1-click switch
          </span>
        </div>
        {prefs.savedProfiles.length > 0 && (
          <div className="space-y-1">
            {prefs.savedProfiles.map((profile) => {
              const isActive =
                prefs.provider === profile.provider &&
                (profile.provider === 'local'
                  ? prefs.localBaseUrl.replace(/\/+$/, '') === profile.baseUrl.replace(/\/+$/, '') &&
                    prefs.localModel === profile.model
                  : profile.provider === 'openaiCompat'
                  ? prefs.openaiBaseUrl.replace(/\/+$/, '') === profile.baseUrl.replace(/\/+$/, '') &&
                    prefs.openaiModel === profile.model
                  : prefs.geminiModel === profile.model);
              return (
                <div
                  key={profile.id}
                  className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[10px] transition-colors ${
                    isActive
                      ? 'bg-[#20B46A]/10 border-[#20B46A]/40'
                      : embedded
                      ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10'
                      : 'bg-[#0F1117] border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleApplyProfile(profile)}
                    className="flex-1 min-w-0 text-left space-y-0.5"
                  >
                    <div className="flex items-center gap-1.5 font-bold truncate">
                      <span className="truncate">{profile.name}</span>
                      <span className="px-1.5 py-0 rounded bg-white/10 text-[9px] uppercase tracking-wide shrink-0">
                        {profile.provider === 'local'
                          ? 'Local'
                          : profile.provider === 'openaiCompat'
                          ? 'Cloud'
                          : 'Gemini'}
                      </span>
                      {isActive && <Check size={10} className="text-[#20B46A] shrink-0" />}
                    </div>
                    <div className="font-mono text-[9px] text-slate-500 dark:text-[#949BB0] truncate">
                      {profile.baseUrl ? `${profile.baseUrl} · ` : ''}
                      {profile.model}
                    </div>
                  </button>
                  <button
                    type="button"
                    title="Remove saved profile"
                    onClick={() => void handleDeleteProfile(profile.id)}
                    className="p-1 rounded text-slate-400 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-1.5 pt-0.5">
          <input
            type="text"
            value={profileNameDraft}
            onChange={(e) => setProfileNameDraft(e.target.value)}
            placeholder={
              prefs.provider === 'local'
                ? 'Profile name (e.g. LM Studio)'
                : prefs.provider === 'openaiCompat'
                ? 'Profile name (e.g. CheaperInference)'
                : 'Profile name (e.g. Gemini)'
            }
            className={`flex-1 min-w-0 h-7 px-2 rounded-lg border text-[10px] ${
              embedded
                ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                : 'bg-[#0F1117] border-white/10 text-white'
            }`}
          />
          <button
            type="button"
            onClick={() => void handleSaveCurrentProfile()}
            className="px-2 h-7 rounded-lg bg-[#7C5CFF]/20 hover:bg-[#7C5CFF]/30 text-[#7C5CFF] dark:text-[#C4B5FD] text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <BookmarkPlus size={11} />
            <span>Save Profile</span>
          </button>
        </div>
      </div>

      {/* Provider Selector Cards */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-bold">Text / Scene AI Provider</div>
        <div className="space-y-1.5">
          {(
            [
              {
                id: 'gemini',
                title: 'Gemini Flash / Pro',
                desc: 'Fast, low-cost JSON schema planning via server proxy.',
              },
              {
                id: 'local',
                title: 'Local AI (Qwen / Ollama)',
                desc: 'Free offline inference on localhost / LM Studio.',
              },
              {
                id: 'openaiCompat',
                title: 'OpenAI-Compatible Cloud',
                desc: 'CheaperInference (default), OpenAI, Groq, or custom HTTPS endpoint.',
              },
            ] as { id: AiProviderKind; title: string; desc: string }[]
          ).map((opt) => {
            const active = prefs.provider === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrefs({ provider: opt.id })}
                className={`w-full p-2.5 rounded-xl border text-left transition-colors space-y-0.5 ${
                  active
                    ? 'bg-[#7C5CFF]/15 border-[#7C5CFF]'
                    : embedded
                    ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08] hover:border-[#7C5CFF]/50'
                    : 'bg-[#171A23] border-white/[0.08] text-[#C8D0E4] hover:border-white/25'
                }`}
              >
                <div className="text-[11px] font-extrabold flex items-center justify-between gap-1">
                  <span>{opt.title}</span>
                  {active && <Check size={12} className="text-[#7C5CFF]" />}
                </div>
                <div
                  className={`text-[10px] leading-snug ${
                    embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
                  }`}
                >
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Provider-Specific Configuration */}
      {prefs.provider === 'gemini' && (
        <div
          className={`p-3 rounded-xl border space-y-2.5 ${
            embedded
              ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08]'
              : 'bg-[#171A23] border-white/[0.08]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
            <span className="font-bold">Gemini Text Model</span>
            <strong
              className={
                prefs.geminiApiKey.trim()
                  ? 'text-[#f2b84b]'
                  : serverStatus?.geminiConfigured
                  ? 'text-[#20B46A]'
                  : 'text-[#F59E0B]'
              }
            >
              {prefs.geminiApiKey.trim()
                ? 'Custom key active'
                : serverStatus
                ? serverStatus.geminiConfigured
                  ? 'Server key configured'
                  : 'Key not set'
                : 'Checking…'}
            </strong>
          </div>
          <select
            value={prefs.geminiModel}
            onChange={(e) => updatePrefs({ geminiModel: e.target.value })}
            className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-semibold ${
              embedded
                ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                : 'bg-[#0F1117] border-white/10 text-white'
            }`}
          >
            {GEMINI_TEXT_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label} ({m.id})
              </option>
            ))}
          </select>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                className={`text-[10px] font-bold ${
                  embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
                }`}
              >
                Gemini API Key Override (optional)
              </label>
              {prefs.geminiApiKey.trim() && (
                <button
                  type="button"
                  onClick={() => updatePrefs({ geminiApiKey: '' })}
                  className="text-[10px] font-bold text-[#f2b84b] hover:underline"
                >
                  Clear custom key
                </button>
              )}
            </div>
            <input
              type="password"
              value={prefs.geminiApiKey}
              onChange={(e) => updatePrefs({ geminiApiKey: e.target.value })}
              placeholder={
                serverStatus?.geminiConfigured
                  ? 'Using server key. Paste key here to override.'
                  : 'Paste Gemini API key (AIzaSy...) here or add in Secrets'
              }
              className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-mono ${
                embedded
                  ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                  : 'bg-[#0F1117] border-white/10 text-white'
              }`}
            />
          </div>

          <p
            className={`text-[10px] leading-relaxed ${
              embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
            }`}
          >
            Saved in your browser&apos;s localStorage and passed securely through <code>/api/ai/generate</code>.
          </p>
        </div>
      )}

      {prefs.provider === 'local' && (
        <div
          className={`p-3 rounded-xl border space-y-2.5 ${
            embedded
              ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08]'
              : 'bg-[#171A23] border-white/[0.08]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <Cpu size={13} className="text-[#20B46A]" />
              <span>Local / Tunneled Endpoint</span>
            </div>
            <button
              type="button"
              disabled={probingLocal}
              onClick={() => void handleProbeLocalModels()}
              className="px-2 py-1 rounded-lg bg-[#20B46A]/15 hover:bg-[#20B46A]/25 text-[#20B46A] text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RefreshCw
                size={10}
                className={probingLocal ? 'animate-spin' : ''}
              />
              <span>Detect Models</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                updatePrefs({ localBaseUrl: 'http://127.0.0.1:1234/v1' })
              }
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                prefs.localBaseUrl.includes('1234')
                  ? 'bg-[#20B46A]/15 border-[#20B46A]/50 text-[#15803D] dark:text-[#4ADE80]'
                  : embedded
                  ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#949BB0]'
                  : 'bg-[#0F1117] border-white/10 text-[#949BB0]'
              }`}
            >
              LM Studio (:1234)
            </button>
            <button
              type="button"
              onClick={() =>
                updatePrefs({ localBaseUrl: 'http://localhost:11434/v1' })
              }
              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                prefs.localBaseUrl.includes('11434')
                  ? 'bg-[#20B46A]/15 border-[#20B46A]/50 text-[#15803D] dark:text-[#4ADE80]'
                  : embedded
                  ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#949BB0]'
                  : 'bg-[#0F1117] border-white/10 text-[#949BB0]'
              }`}
            >
              Ollama (:11434)
            </button>
          </div>

          <div className="space-y-2">
            <div className="space-y-1">
              <label
                className={`text-[10px] font-bold ${
                  embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
                }`}
              >
                Server URL (http://127.0.0.1:1234, localhost, or https:// tunnel)
              </label>
              <input
                type="text"
                value={prefs.localBaseUrl}
                onChange={(e) =>
                  updatePrefs({ localBaseUrl: e.target.value })
                }
                placeholder="http://127.0.0.1:1234/v1"
                className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-mono ${
                  embedded
                    ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                    : 'bg-[#0F1117] border-white/10 text-white'
                }`}
              />
            </div>
            <div className="space-y-1">
              <label
                className={`text-[10px] font-bold ${
                  embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
                }`}
              >
                Model Name (e.g. qwen/qwen3.8-27b:2)
              </label>
              <input
                type="text"
                value={prefs.localModel}
                onChange={(e) =>
                  updatePrefs({ localModel: e.target.value })
                }
                placeholder="qwen/qwen3.8-27b:2"
                className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-mono ${
                  embedded
                    ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                    : 'bg-[#0F1117] border-white/10 text-white'
                }`}
              />
            </div>
          </div>

          {localModels.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {localModels.slice(0, 10).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updatePrefs({ localModel: m })}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-mono ${
                    prefs.localModel === m
                      ? 'bg-[#20B46A] text-white font-bold'
                      : embedded
                      ? 'bg-white dark:bg-[#0F1117] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#C8D0E4]'
                      : 'bg-[#0F1117] border border-white/10 text-[#C8D0E4]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}

          {probeError && (
            <p className="text-[10px] leading-relaxed text-amber-700 dark:text-amber-300">
              {probeError}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => void handleSavePrefsExplicit('LM Studio details saved')}
              className="px-2.5 py-1 rounded-lg bg-[#20B46A] hover:opacity-95 text-white text-[10px] font-bold inline-flex items-center gap-1"
            >
              <Save size={10} />
              <span>Save LM Studio Details</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveCurrentProfile('LM Studio (Local)')}
              className="px-2 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[10px] font-bold inline-flex items-center gap-1"
            >
              <BookmarkPlus size={10} />
              <span>Save as Profile</span>
            </button>
          </div>

          <div
            className={`p-2 rounded-lg border text-[10px] leading-relaxed space-y-1 ${
              embedded
                ? 'bg-white/70 dark:bg-[#0F1117]/70 border-slate-200/80 dark:border-white/[0.06] text-slate-600 dark:text-[#949BB0]'
                : 'bg-[#0F1117]/70 border-white/[0.06] text-[#949BB0]'
            }`}
          >
            <div className="font-bold text-slate-700 dark:text-[#C8D0E4]">
              LM Studio Setup Checklist:
            </div>
            <div>
              1. In LM Studio &rarr; <strong>Developer</strong> tab &rarr; <strong>Server Settings</strong>, turn <strong>Enable CORS</strong> ON and click <strong>Start Server</strong>.
            </div>
            <div>
              2. If your browser blocks <code>http://127.0.0.1</code> from this preview, open the app directly in its own Chrome tab (and allow <strong>Local network access</strong>), or paste an <code>https://</code> tunnel URL (<code>cloudflared</code> / <code>ngrok</code>).
            </div>
            {typeof window !== 'undefined' && window.self !== window.top && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 pt-0.5 font-bold text-[#7C5CFF] hover:underline"
              >
                <ExternalLink size={10} />
                <span>Open App in New Tab</span>
              </a>
            )}
          </div>
        </div>
      )}

      {prefs.provider === 'openaiCompat' && (
        <div
          className={`p-3 rounded-xl border space-y-2.5 ${
            embedded
              ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08]'
              : 'bg-[#171A23] border-white/[0.08]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <div className="flex items-center gap-1.5 font-bold">
              <Globe size={13} className="text-[#7C5CFF]" />
              <span>OpenAI-Compatible Cloud</span>
            </div>
            <button
              type="button"
              disabled={probingCloud}
              onClick={() => void handleProbeCloudModels()}
              className="px-2 py-1 rounded-lg bg-[#7C5CFF]/15 hover:bg-[#7C5CFF]/25 text-[#7C5CFF] dark:text-[#C4B5FD] text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RefreshCw
                size={10}
                className={probingCloud ? 'animate-spin' : ''}
              />
              <span>Detect Models</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updatePrefs({
                    openaiBaseUrl: 'https://api.cheaperinference.com/v1',
                    openaiModel: 'gpt-5.6-luna',
                  })
                }
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                  prefs.openaiBaseUrl.includes('cheaperinference')
                    ? 'bg-[#7C5CFF]/15 border-[#7C5CFF]/50 text-[#7C5CFF] dark:text-[#C4B5FD]'
                    : embedded
                    ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#949BB0]'
                    : 'bg-[#0F1117] border-white/10 text-[#949BB0]'
                }`}
              >
                CheaperInference (Default)
              </button>
              <button
                type="button"
                onClick={() =>
                  updatePrefs({ openaiBaseUrl: 'https://api.openai.com/v1' })
                }
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                  prefs.openaiBaseUrl.includes('api.openai.com')
                    ? 'bg-[#7C5CFF]/15 border-[#7C5CFF]/50 text-[#7C5CFF] dark:text-[#C4B5FD]'
                    : embedded
                    ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#949BB0]'
                    : 'bg-[#0F1117] border-white/10 text-[#949BB0]'
                }`}
              >
                OpenAI
              </button>
            </div>
            <strong
              className={`text-[10px] ${
                prefs.openaiApiKey.trim()
                  ? 'text-[#7C5CFF] dark:text-[#C4B5FD]'
                  : serverStatus?.openaiCompatConfigured
                  ? 'text-[#20B46A]'
                  : 'text-[#F59E0B]'
              }`}
            >
              {prefs.openaiApiKey.trim()
                ? 'Using custom override key'
                : serverStatus
                ? serverStatus.openaiCompatConfigured
                  ? 'Default server key active'
                  : 'Server key not set'
                : 'Checking…'}
            </strong>
          </div>

          <div className="space-y-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  className={`text-[10px] font-bold ${
                    embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
                  }`}
                >
                  API Key Override (optional)
                </label>
                {prefs.openaiApiKey.trim() && (
                  <button
                    type="button"
                    onClick={() => updatePrefs({ openaiApiKey: '' })}
                    className="text-[10px] font-bold text-[#7C5CFF] hover:underline"
                  >
                    Use default server key
                  </button>
                )}
              </div>
              <input
                type="password"
                value={prefs.openaiApiKey}
                onChange={(e) =>
                  updatePrefs({ openaiApiKey: e.target.value })
                }
                placeholder={
                  serverStatus?.openaiCompatConfigured
                    ? 'Leave blank to use saved CHEAPER_INFERENCE_API_KEY'
                    : 'Add CHEAPER_INFERENCE_API_KEY in Secrets, or enter key here'
                }
                className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-mono ${
                  embedded
                    ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                    : 'bg-[#0F1117] border-white/10 text-white'
                }`}
              />
            </div>
            <div className="space-y-1">
              <label
                className={`text-[10px] font-bold ${
                  embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
                }`}
              >
                HTTPS Base URL
              </label>
              <input
                type="url"
                value={prefs.openaiBaseUrl}
                onChange={(e) =>
                  updatePrefs({ openaiBaseUrl: e.target.value })
                }
                placeholder="https://api.cheaperinference.com/v1"
                className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-mono ${
                  embedded
                    ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                    : 'bg-[#0F1117] border-white/10 text-white'
                }`}
              />
            </div>
            <div className="space-y-1">
              <label
                className={`text-[10px] font-bold ${
                  embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
                }`}
              >
                Model ID
              </label>
              <input
                type="text"
                value={prefs.openaiModel}
                onChange={(e) =>
                  updatePrefs({ openaiModel: e.target.value })
                }
                placeholder="gpt-5.6-luna"
                className={`w-full h-8 px-2.5 rounded-xl border text-[11px] font-mono ${
                  embedded
                    ? 'bg-white dark:bg-[#0F1117] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
                    : 'bg-[#0F1117] border-white/10 text-white'
                }`}
              />
            </div>
          </div>

          {cloudModels.length > 0 && (
            <div className="flex flex-wrap gap-1 max-h-28 overflow-auto maker-scroll">
              {cloudModels.slice(0, 20).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => updatePrefs({ openaiModel: m })}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-mono ${
                    prefs.openaiModel === m
                      ? 'bg-[#7C5CFF] text-white font-bold'
                      : embedded
                      ? 'bg-white dark:bg-[#0F1117] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#C8D0E4]'
                      : 'bg-[#0F1117] border border-white/10 text-[#C8D0E4]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}

          {cloudProbeError && (
            <p className="text-[10px] leading-relaxed text-amber-700 dark:text-amber-300">
              {cloudProbeError}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => void handleSavePrefsExplicit('Cloud details saved')}
              className="px-2.5 py-1 rounded-lg bg-[#20B46A] hover:opacity-95 text-white text-[10px] font-bold inline-flex items-center gap-1"
            >
              <Save size={10} />
              <span>Save Cloud Details</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void handleSaveCurrentProfile(
                  prefs.openaiBaseUrl.includes('cheaperinference')
                    ? 'CheaperInference Cloud'
                    : 'Cloud Server'
                )
              }
              className="px-2 py-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-[10px] font-bold inline-flex items-center gap-1"
            >
              <BookmarkPlus size={10} />
              <span>Save as Profile</span>
            </button>
          </div>

          <p
            className={`text-[10px] leading-relaxed ${
              embedded ? 'text-slate-500 dark:text-[#949BB0]' : 'text-[#949BB0]'
            }`}
          >
            Routes securely through <code>/api/ai/generate</code> using{' '}
            <code>OPENAI_COMPAT_API_KEY</code> (or{' '}
            <code>CHEAPER_INFERENCE_API_KEY</code>) in Settings &rarr; Secrets or <code>.env</code>.
          </p>
        </div>
      )}

      {/* Creativity / Temperature Slider */}
      <div
        className={`p-3 rounded-xl border space-y-1.5 ${
          embedded
            ? 'bg-slate-50 dark:bg-[#12151E] border-slate-200/80 dark:border-white/[0.08]'
            : 'bg-[#171A23] border-white/[0.08]'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-bold">
          <span>Creativity (Temperature)</span>
          <span className="tabular-nums font-mono text-slate-500 dark:text-[#949BB0]">
            {prefs.temperature.toFixed(2)}
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={prefs.temperature}
          onChange={(e) =>
            updatePrefs({ temperature: Number(e.target.value) })
          }
          className="w-full h-1.5 accent-[#7C5CFF] cursor-pointer"
        />
        <div className="flex justify-between text-[9px] text-slate-400 dark:text-[#6B7285]">
          <span>0.0 · Strict</span>
          <span>0.45 · Balanced</span>
          <span>1.0 · Wild</span>
        </div>
      </div>
    </div>
  );
};
