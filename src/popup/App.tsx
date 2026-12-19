import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_MODELS,
  DEFAULT_SETTINGS,
  PERSONA_PRESETS,
  STORAGE_KEY,
  type DetectProviderResponse,
  type GenerateResponse,
  type ModelOption,
  type Provider,
  type ProviderConfig,
  type Settings,
} from "../shared/types";

type TestState = { status: "idle" | "testing" | "ok" | "error"; message?: string };

const PROVIDER_LABELS: Record<Provider, string> = {
  gemini: "Gemini",
  groq: "Groq",
  openrouter: "OpenRouter",
};

function ProviderSection({
  title,
  config,
  enabled = true,
  onToggleEnabled,
  onRemove,
  onChange,
  testState,
  onTest,
}: {
  title: string;
  config: ProviderConfig;
  enabled?: boolean;
  onToggleEnabled?: (next: boolean) => void;
  onRemove?: () => void;
  onChange: (next: ProviderConfig) => void;
  testState: TestState;
  onTest: () => void;
}) {
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [detectStatus, setDetectStatus] = useState<"idle" | "loading" | "ok" | "error">("idle");
  const [detectError, setDetectError] = useState("");
  const [manualModel, setManualModel] = useState(false);

  const hasKey = config.apiKey.trim().length > 0;

  useEffect(() => {
    const key = config.apiKey.trim();
    if (!enabled || key.length < 8) {
      setModels([]);
      setDetectStatus("idle");
      setDetectError("");
      return;
    }
    let cancelled = false;
    setDetectStatus("loading");
    setDetectError("");
    const timer = window.setTimeout(() => {
      void chrome.runtime
        .sendMessage({ type: "DETECT_PROVIDER", apiKey: key })
        .then((res: DetectProviderResponse | undefined) => {
          if (cancelled) return;
          if (!res?.ok) {
            setModels([]);
            setDetectStatus("error");
            setDetectError(res?.error || "Failed to detect provider");
            return;
          }
          setModels(res.models);
          setDetectStatus("ok");
          setManualModel(false);
          const providerChanged = res.provider !== config.provider;
          const modelMissing = !res.models.some(m => m.id === config.model);
          if (providerChanged || !config.model || (modelMissing && res.models.length > 0 && Object.values(DEFAULT_MODELS).includes(config.model))) {
            const nextModel = res.models.find(m => m.free)?.id ?? res.models[0]?.id ?? DEFAULT_MODELS[res.provider];
            onChange({ ...config, provider: res.provider, model: nextModel });
          }
        })
        .catch(err => {
          if (cancelled) return;
          setModels([]);
          setDetectStatus("error");
          setDetectError(err instanceof Error ? err.message : "Failed to detect provider");
        });
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled, config.apiKey]);

  return (
    <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">{title}</span>
        <div className="flex items-center gap-2">
          {onToggleEnabled && (
            <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={e => onToggleEnabled(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-500"
              />
              Use backup
            </label>
          )}
          <button
            type="button"
            disabled={!enabled || !hasKey || detectStatus !== "ok" || testState.status === "testing"}
            onClick={onTest}
            className="rounded bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40"
          >
            {testState.status === "testing" ? "Testing..." : "Test Connection"}
          </button>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              title="Remove API"
              className="rounded bg-slate-800 px-1.5 py-1 text-xs text-slate-400 hover:bg-rose-950/60 hover:text-rose-300"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {enabled && (
        <>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] text-slate-400">API Key</label>
              {hasKey && detectStatus === "loading" && (
                <span className="text-[10px] text-slate-400">Detecting provider...</span>
              )}
              {hasKey && detectStatus === "ok" && (
                <span className="rounded bg-emerald-950/70 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                  {PROVIDER_LABELS[config.provider]}
                </span>
              )}
            </div>
            <div className="flex gap-1.5">
              <input
                type={showKey ? "text" : "password"}
                value={config.apiKey}
                onChange={e => onChange({ ...config, apiKey: e.target.value })}
                placeholder="Paste Gemini, Groq, or OpenRouter API key"
                className="flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey(v => !v)}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                {showKey ? "Hide" : "Show"}
              </button>
            </div>
            {detectStatus === "error" && detectError && (
              <p className="mt-1 text-[10px] text-rose-400 break-words">{detectError}</p>
            )}
          </div>

          {hasKey && detectStatus === "ok" && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] text-slate-400">Model</label>
                {models.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualModel(v => !v)}
                    className="text-[10px] text-emerald-400 hover:text-emerald-300"
                  >
                    {manualModel ? "List" : `${models.length} models`}
                  </button>
                )}
              </div>
              {models.length > 0 && !manualModel ? (
                <select
                  value={config.model}
                  onChange={e => onChange({ ...config, model: e.target.value })}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                >
                  {!models.some(m => m.id === config.model) && config.model && (
                    <option value={config.model}>{config.model} (current)</option>
                  )}
                  {models.map(m => (
                    <option key={m.id} value={m.id}>
                      {m.free ? `${m.id} (Free)` : m.id}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={config.model}
                  onChange={e => onChange({ ...config, model: e.target.value })}
                  placeholder={DEFAULT_MODELS[config.provider]}
                  className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                />
              )}
            </div>
          )}

          {testState.status !== "idle" && testState.message && (
            <p
              className={`text-[11px] break-words ${
                testState.status === "ok"
                  ? "text-emerald-400"
                  : testState.status === "error"
                    ? "text-rose-400"
                    : "text-slate-400"
              }`}
            >
              {testState.message}
            </p>
          )}
        </>
      )}
    </section>
  );
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [primaryTest, setPrimaryTest] = useState<TestState>({ status: "idle" });
  const [backupTest, setBackupTest] = useState<TestState>({ status: "idle" });
  const [extraTests, setExtraTests] = useState<Record<number, TestState>>({});
  const [lastBackup, setLastBackup] = useState<ProviderConfig>(
    DEFAULT_SETTINGS.backup ?? { provider: "groq", apiKey: "", model: DEFAULT_MODELS.groq }
  );
  const [customPersona, setCustomPersona] = useState(false);
  const personaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void chrome.storage.local.get(STORAGE_KEY).then(result => {
      const merged = { ...DEFAULT_SETTINGS, ...(result[STORAGE_KEY] || {}) } as Settings;
      setSettings(merged);
      if (merged.backup) setLastBackup(merged.backup);
      setLoaded(true);
    });
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === "local" && changes[STORAGE_KEY]?.newValue) {
        const next = { ...DEFAULT_SETTINGS, ...changes[STORAGE_KEY].newValue } as Settings;
        setSettings(next);
        if (next.backup) setLastBackup(next.backup);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  const updateSettings = (patch: Partial<Settings>) => {
    setSettings(prev => {
      const next = { ...prev, ...patch };
      void chrome.storage.local.set({ [STORAGE_KEY]: next });
      return next;
    });
  };

  const runTest = async (config: ProviderConfig, setState: (s: TestState) => void) => {
    setState({ status: "testing", message: "Contacting provider..." });
    try {
      const res = (await chrome.runtime.sendMessage({ type: "TEST_PROVIDER", config })) as GenerateResponse | undefined;
      if (!res?.ok) {
        setState({ status: "error", message: res?.error || "No response from service worker" });
        return;
      }
      setState({ status: "ok", message: `OK (${res.model}, ${res.latencyMs}ms): "${res.text}"` });
    } catch (err) {
      setState({ status: "error", message: err instanceof Error ? err.message : "Test failed" });
    }
  };

  const matchingPreset = PERSONA_PRESETS.find(p => p.prompt === settings.persona)?.id ?? "custom";
  const selectedPersona = customPersona ? "custom" : matchingPreset;

  if (!loaded) {
    return <div className="p-4 text-xs text-slate-400">Loading settings...</div>;
  }

  return (
    <div className="p-3.5 space-y-3 text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 pb-2.5">
        <div>
          <h1 className="text-sm font-semibold tracking-tight">TwoStrangers Auto Reply</h1>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className={`h-2 w-2 rounded-full ${settings.enabled ? "bg-emerald-400" : "bg-slate-500"}`} />
            <span className="text-[11px] text-slate-400">
              {settings.enabled ? (settings.draftOnly ? "Active (Draft only)" : "Active (Auto-send)") : "Paused (Off)"}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => updateSettings({ enabled: !settings.enabled })}
          className={`rounded-full px-3.5 py-1 text-xs font-semibold transition ${
            settings.enabled ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400" : "bg-slate-800 text-slate-300 hover:bg-slate-700"
          }`}
        >
          {settings.enabled ? "ON" : "OFF"}
        </button>
      </header>

      {settings.lastError && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2.5 py-2 text-[11px] text-rose-300">
          <span className="break-words">{settings.lastError}</span>
          <button
            type="button"
            onClick={() => updateSettings({ lastError: "" })}
            className="shrink-0 text-rose-400 hover:text-rose-200"
          >
            Clear
          </button>
        </div>
      )}

      <ProviderSection
        title="Primary Provider"
        config={settings.primary}
        onChange={primary => updateSettings({ primary })}
        testState={primaryTest}
        onTest={() => void runTest(settings.primary, setPrimaryTest)}
      />

      <ProviderSection
        title="Backup Provider"
        config={settings.backup ?? lastBackup}
        enabled={settings.backup !== null}
        onToggleEnabled={checked => updateSettings({ backup: checked ? lastBackup : null })}
        onChange={backup => {
          setLastBackup(backup);
          updateSettings({ backup });
        }}
        testState={backupTest}
        onTest={() => void runTest(settings.backup ?? lastBackup, setBackupTest)}
      />

      {(settings.extraProviders ?? []).map((extra, index) => (
        <ProviderSection
          key={index}
          title={`Fallback API #${index + 3}`}
          config={extra}
          onChange={next => {
            const copy = [...(settings.extraProviders ?? [])];
            copy[index] = next;
            updateSettings({ extraProviders: copy });
          }}
          onRemove={() => {
            const copy = [...(settings.extraProviders ?? [])];
            copy.splice(index, 1);
            setExtraTests({});
            updateSettings({ extraProviders: copy });
          }}
          testState={extraTests[index] ?? { status: "idle" }}
          onTest={() =>
            void runTest(extra, s => setExtraTests(prev => ({ ...prev, [index]: s })))
          }
        />
      ))}

      <button
        type="button"
        onClick={() => {
          if (settings.backup === null) {
            updateSettings({ backup: lastBackup });
            return;
          }
          const next: ProviderConfig = { provider: "openrouter", apiKey: "", model: DEFAULT_MODELS.openrouter };
          updateSettings({ extraProviders: [...(settings.extraProviders ?? []), next] });
        }}
        className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 bg-slate-900/40 py-1.5 text-xs font-medium text-slate-300 hover:border-emerald-500/60 hover:text-emerald-300 transition"
      >
        <span className="text-sm leading-none font-bold">+</span>
        <span>Add API</span>
      </button>

      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">Persona</span>
          <select
            value={selectedPersona}
            onChange={e => {
              if (e.target.value === "custom") {
                setCustomPersona(true);
                requestAnimationFrame(() => {
                  personaRef.current?.focus();
                  personaRef.current?.select();
                });
                return;
              }
              const preset = PERSONA_PRESETS.find(p => p.id === e.target.value);
              if (preset) {
                setCustomPersona(false);
                updateSettings({ persona: preset.prompt });
              }
            }}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          >
            {PERSONA_PRESETS.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </div>
        <textarea
          ref={personaRef}
          rows={3}
          value={settings.persona}
          onChange={e => {
            setCustomPersona(false);
            updateSettings({ persona: e.target.value });
          }}
          placeholder="Describe tone and style..."
          className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
        />
      </section>

      <section className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2">
        <span className="block text-xs font-semibold uppercase tracking-wider text-slate-300">Timing &amp; Limits</span>
        <div className="space-y-2">
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>Mid-size reply delay (≤ 10 words)</span>
              <span className="font-medium text-slate-200">{settings.midDelaySec.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              step={0.5}
              value={Math.min(5, Math.max(1, settings.midDelaySec))}
              onChange={e => updateSettings({ midDelaySec: Math.min(5, Math.max(1, Number(e.target.value) || 1)) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>1s</span>
              <span>5s</span>
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
              <span>Long reply delay (&gt; 10 words)</span>
              <span className="font-medium text-slate-200">{settings.longDelaySec.toFixed(1)}s</span>
            </div>
            <input
              type="range"
              min={5}
              max={10}
              step={0.5}
              value={Math.min(10, Math.max(5, settings.longDelaySec))}
              onChange={e => updateSettings({ longDelaySec: Math.min(10, Math.max(5, Number(e.target.value) || 5)) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500">
              <span>5s</span>
              <span>10s</span>
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">History Length (1–12)</label>
            <input
              type="number"
              min={1}
              max={12}
              value={settings.historyLength}
              onChange={e => updateSettings({ historyLength: Math.min(12, Math.max(1, Number(e.target.value) || 1)) })}
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Temperature (0–2)</label>
            <input
              type="number"
              min={0}
              max={2}
              step={0.1}
              value={settings.temperature}
              onChange={e => updateSettings({ temperature: Math.min(2, Math.max(0, Number(e.target.value) || 0)) })}
              className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 pt-1 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.draftOnly}
            onChange={e => updateSettings({ draftOnly: e.target.checked })}
            className="rounded border-slate-700 bg-slate-950 text-emerald-500 focus:ring-emerald-500"
          />
          Draft-only mode (fill input instead of auto-sending)
        </label>
      </section>
    </div>
  );
}
