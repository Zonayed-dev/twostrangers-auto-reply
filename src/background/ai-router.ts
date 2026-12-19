import type { ChatMessage, ModelOption, Provider, ProviderConfig, Settings } from "../shared/types";

type Result = { text: string; provider: ProviderConfig["provider"]; model: string; latencyMs: number };
const TIMEOUT_MS = 6000;
const MAX_OUTPUT_TOKENS = 1200;
const RULES = "Never claim to be human. If asked whether you are a bot, say yes. Never share personal details. Reply casually and briefly in 1–2 short sentences, mostly lowercase, matching the user's language and vibe. Do not use emojis, hashtags, disclaimers, or labels.";

function errorMessage(status: number, body: string): string {
  let detail = "";
  try { detail = JSON.parse(body)?.error?.message || JSON.parse(body)?.message || ""; } catch { detail = body.slice(0, 180); }
  return `${status}: ${detail || "provider request failed"}`;
}

async function request(config: ProviderConfig, system: string, history: ChatMessage[], temperature: number): Promise<Result> {
  if (!config.apiKey.trim()) throw new Error(`${config.provider} API key is missing`);
  if (!config.model.trim()) throw new Error(`${config.provider} model is missing`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = performance.now();
  try {
    let url: string;
    let headers: HeadersInit;
    let body: unknown;
    if (config.provider === "gemini") {
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
      headers = { "content-type": "application/json", "x-goog-api-key": config.apiKey };
      const generationConfig: Record<string, unknown> = {
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      };
      if (!/gemini-3\.[5-9]|gemini-[4-9]/i.test(config.model)) {
        generationConfig.temperature = temperature;
      }
      if (/gemini-2\.5/i.test(config.model)) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      } else if (/gemini-3\b/i.test(config.model) && !/gemini-3\.[5-9]/i.test(config.model)) {
        generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
      }
      body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: history.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig,
      };
    } else {
      url = config.provider === "groq"
        ? "https://api.groq.com/openai/v1/chat/completions"
        : "https://openrouter.ai/api/v1/chat/completions";
      headers = { "content-type": "application/json", authorization: `Bearer ${config.apiKey}` };
      const payload: Record<string, unknown> = {
        model: config.model,
        messages: [{ role: "system", content: system }, ...history],
        temperature,
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        stream: false,
      };
      if (/qwen3|gpt-oss|deepseek-r1|\bo[134]-/i.test(config.model)) {
        payload.reasoning_effort = "low";
      }
      body = payload;
    }
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: controller.signal });
    const raw = await response.text();
    if (!response.ok) throw new Error(errorMessage(response.status, raw));
    const data = JSON.parse(raw);
    const text = config.provider === "gemini"
      ? (data.candidates?.[0]?.content?.parts || []).filter((p: { text?: string }) => p.text).map((p: { text: string }) => p.text).join("").trim()
      : String(data.choices?.[0]?.message?.content || "").trim();
    if (!text) throw new Error(`${config.provider} returned an empty reply`);
    return { text, provider: config.provider, model: config.model, latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`${config.provider} request timed out after ${TIMEOUT_MS} ms`);
    throw error instanceof Error ? error : new Error("Provider request failed");
  } finally {
    clearTimeout(timer);
  }
}

export function detectProviderFromKey(apiKey: string): Provider | null {
  const key = apiKey.trim();
  if (/^AIza/i.test(key)) return "gemini";
  if (/^gsk_/i.test(key)) return "groq";
  if (/^sk-or-/i.test(key)) return "openrouter";
  return null;
}

export async function detectProviderAndModels(apiKey: string): Promise<{ provider: Provider; models: ModelOption[] }> {
  const key = apiKey.trim();
  if (!key) throw new Error("API key is missing");
  const guessed = detectProviderFromKey(key);
  if (guessed) {
    return { provider: guessed, models: await listModels(guessed, key) };
  }
  const providers: Provider[] = ["gemini", "groq", "openrouter"];
  const results = await Promise.allSettled(
    providers.map(async provider => ({ provider, models: await listModels(provider, key) }))
  );
  const hit = results.find((r): r is PromiseFulfilledResult<{ provider: Provider; models: ModelOption[] }> => r.status === "fulfilled");
  if (hit) return hit.value;
  throw new Error("Could not detect provider — check your API key");
}

export async function listModels(provider: Provider, apiKey: string): Promise<ModelOption[]> {
  const key = apiKey.trim();
  if (!key) throw new Error(`${provider} API key is missing`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    let url: string;
    let headers: HeadersInit;
    if (provider === "gemini") {
      url = "https://generativelanguage.googleapis.com/v1beta/models";
      headers = { "x-goog-api-key": key };
    } else {
      url = provider === "groq"
        ? "https://api.groq.com/openai/v1/models"
        : "https://openrouter.ai/api/v1/models";
      headers = { authorization: `Bearer ${key}` };
    }
    const response = await fetch(url, { headers, signal: controller.signal });
    const raw = await response.text();
    if (!response.ok) throw new Error(errorMessage(response.status, raw));
    const data = JSON.parse(raw);
    const seen = new Set<string>();
    const models: ModelOption[] = [];
    if (provider === "gemini") {
      for (const m of Array.isArray(data.models) ? data.models : []) {
        if (m.supportedGenerationMethods && !m.supportedGenerationMethods.includes("generateContent")) continue;
        const id = String(m.name || "").replace(/^models\//, "");
        if (!id || seen.has(id)) continue;
        seen.add(id);
        models.push({ id });
      }
    } else {
      for (const m of Array.isArray(data.data) ? data.data : []) {
        if (m.active === false) continue;
        const id = String(m.id || "");
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const free =
          provider === "groq"
            ? true
            : provider === "openrouter"
              ? (m.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0) || id.endsWith(":free")
              : undefined;
        models.push(free ? { id, free: true } : { id });
      }
    }
    return models.sort((a, b) => Number(Boolean(b.free)) - Number(Boolean(a.free)) || a.id.localeCompare(b.id));
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`${provider} model list timed out after ${TIMEOUT_MS} ms`);
    throw error instanceof Error ? error : new Error("Failed to fetch models");
  } finally {
    clearTimeout(timer);
  }
}

export async function testProvider(config: ProviderConfig, settings: Settings): Promise<Result> {
  const system = `${settings.persona.trim()}\n\n${RULES}`;
  return request(config, system, [{ role: "user", content: "Reply with one short greeting." }], settings.temperature);
}

export async function generate(settings: Settings, messages: ChatMessage[]): Promise<Result> {
  const system = `${settings.persona.trim()}\n\n${RULES}`;
  const history = messages.slice(-Math.max(1, Math.min(12, settings.historyLength)));
  const chain: ProviderConfig[] = [
    settings.primary,
    ...(settings.backup ? [settings.backup] : []),
    ...(settings.extraProviders ?? []),
  ];
  const errors: string[] = [];
  for (let i = 0; i < chain.length; i++) {
    try {
      return await request(chain[i], system, history, settings.temperature);
    } catch (error) {
      const label = i === 0 ? "Primary" : i === 1 && settings.backup ? "Backup" : `API #${i + 1}`;
      errors.push(`${label}: ${error instanceof Error ? error.message : "Provider request failed"}`);
    }
  }
  throw new Error(errors.length === 1 ? errors[0].replace(/^Primary:\s*/, "") : errors.join("; "));
}
