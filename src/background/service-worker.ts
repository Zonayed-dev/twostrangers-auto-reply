import { detectProviderAndModels, generate, testProvider } from "./ai-router";
import { DEFAULT_SETTINGS, STORAGE_KEY, type ChatMessage, type GenerateRequest, type Settings } from "../shared/types";

const memory = new Map<number, ChatMessage[]>();

chrome.tabs.onRemoved.addListener(tabId => memory.delete(tabId));

chrome.runtime.onMessage.addListener((message: GenerateRequest & { tabId?: number }, sender, sendResponse) => {
  if (message.type === "RESET_CONVERSATION") {
    if (sender.tab?.id !== undefined) memory.delete(sender.tab.id);
    sendResponse({ ok: true });
    return;
  }
  if (message.type !== "GENERATE_REPLY" && message.type !== "TEST_PROVIDER" && message.type !== "DETECT_PROVIDER") return;
  void (async () => {
    try {
      if (message.type === "DETECT_PROVIDER") {
        const result = await detectProviderAndModels(message.apiKey);
        sendResponse({ ok: true, ...result });
        return;
      }
      const { [STORAGE_KEY]: stored } = await chrome.storage.local.get(STORAGE_KEY);
      const settings = { ...DEFAULT_SETTINGS, ...(stored as Partial<Settings> || {}) } as Settings;
      const tabId = sender.tab?.id ?? message.tabId;
      if (message.type === "TEST_PROVIDER") {
        const result = await testProvider(message.config ?? settings.primary, settings);
        sendResponse({ ok: true, ...result });
        return;
      }
      const combined = message.messages.slice(-12);
      const result = await generate(settings, combined);
      const next: ChatMessage[] = [...combined, { role: "assistant" as const, content: result.text }].slice(-12);
      if (tabId !== undefined) memory.set(tabId, next);
      if (settings.lastError) {
        await chrome.storage.local.set({ [STORAGE_KEY]: { ...settings, lastError: "" } });
      }
      sendResponse({ ok: true, ...result });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Reply generation failed";
      if (message.type === "GENERATE_REPLY") {
        const current = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] || {};
        await chrome.storage.local.set({ [STORAGE_KEY]: { ...DEFAULT_SETTINGS, ...current, lastError: reason } });
      }
      sendResponse({ ok: false, error: reason });
    }
  })();
  return true;
});
