export type Provider = "gemini" | "groq" | "openrouter";
export type ProviderConfig = { provider: Provider; apiKey: string; model: string };
export type ModelOption = { id: string; free?: boolean };
export type Settings = {
  enabled: boolean;
  primary: ProviderConfig;
  backup: ProviderConfig | null;
  extraProviders: ProviderConfig[];
  persona: string;
  historyLength: number;
  temperature: number;
  midDelaySec: number;
  longDelaySec: number;
  draftOnly: boolean;
  lastError: string;
};
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type GenerateRequest =
  | { type: "GENERATE_REPLY"; messages: ChatMessage[] }
  | { type: "TEST_PROVIDER"; config?: ProviderConfig }
  | { type: "DETECT_PROVIDER"; apiKey: string }
  | { type: "RESET_CONVERSATION" };
export type GenerateResponse = { ok: true; text: string; provider: Provider; model: string; latencyMs: number } | { ok: false; error: string };
export type DetectProviderResponse = { ok: true; provider: Provider; models: ModelOption[] } | { ok: false; error: string };

export const DEFAULT_MODELS: Record<Provider, string> = {
  gemini: "gemini-3.5-flash-lite",
  groq: "openai/gpt-oss-20b",
  openrouter: "openai/gpt-4o-mini",
};

export const PERSONA_PRESETS: { id: string; label: string; prompt: string }[] = [
  {
    id: "casual",
    label: "Casual (Default)",
    prompt: "Chat casually like someone typing on a phone. One short line, 2 to 10 words. Mostly lowercase, natural slang when fitting. Match their language and vibe.",
  },
  {
    id: "friendly",
    label: "Friendly & Warm",
    prompt: "Be warm, curious, and easygoing. One or two short sentences, mostly lowercase, natural tone. Ask a light follow-up when it fits.",
  },
  {
    id: "witty",
    label: "Dry & Witty",
    prompt: "Keep replies deadpan, playful, and concise. One short line, mostly lowercase, subtle humor without trying too hard.",
  },
  {
    id: "minimal",
    label: "Ultra Minimal",
    prompt: "Reply as briefly as possible, 1 to 6 words, lowercase, relaxed and low-key.",
  },
];

export const STORAGE_KEY = "settings";
export const DEFAULT_SETTINGS: Settings = {
  enabled: false,
  primary: { provider: "gemini", apiKey: "", model: "gemini-3.5-flash-lite" },
  backup: { provider: "groq", apiKey: "", model: "openai/gpt-oss-20b" },
  extraProviders: [],
  persona: "Chat casually like someone typing on a phone. One short line, 2 to 10 words. Mostly lowercase, natural slang when fitting. Match their language and vibe.",
  historyLength: 12,
  temperature: 0.9,
  midDelaySec: 3,
  longDelaySec: 7,
  draftOnly: false,
  lastError: "",
};
