import { draftText, getChatDom, sendText, type Bubble } from "./dom";
import { DEFAULT_SETTINGS, STORAGE_KEY, type ChatMessage, type GenerateResponse, type Settings } from "../shared/types";

const BURST_DEBOUNCE_MS = 600;
const PILL_ID = "twostrangers-auto-reply-pill";

let settings: Settings = DEFAULT_SETTINGS;
let busy = false;
let delayRemainingSec = 0;
let requestId = 0;
let debounceTimer = 0;
let lastMessageKey = "";
let firstMessageKey = "";
let wasEnded = false;
let hadMessages = false;
const processedIds = new Set<string>();

let pillDot: HTMLSpanElement | null = null;
let pillLabel: HTMLSpanElement | null = null;
let pillBtn: HTMLButtonElement | null = null;
let observer: MutationObserver | null = null;

function isContextValid(): boolean {
  try {
    return Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
}

function handleInvalidatedContext() {
  requestId++;
  window.clearTimeout(debounceTimer);
  debounceTimer = 0;
  busy = false;
  delayRemainingSec = 0;
  observer?.disconnect();
  observer = null;
  updatePill(false);
}

function safeSendMessage<T>(payload: unknown): Promise<T | undefined> {
  if (!isContextValid()) return Promise.resolve(undefined);
  try {
    return chrome.runtime.sendMessage(payload).catch(() => undefined);
  } catch {
    return Promise.resolve(undefined);
  }
}

function messageKey(bubble: Bubble): string {
  return bubble.node.dataset.id || `${bubble.role}:${bubble.text}`;
}

function resetConversation() {
  requestId++;
  window.clearTimeout(debounceTimer);
  debounceTimer = 0;
  processedIds.clear();
  lastMessageKey = "";
  firstMessageKey = "";
  hadMessages = false;
  void safeSendMessage({ type: "RESET_CONVERSATION" });
}

function ensurePill() {
  if (document.getElementById(PILL_ID) || !document.body) return;
  const pill = document.createElement("div");
  pill.id = PILL_ID;
  Object.assign(pill.style, {
    position: "fixed",
    bottom: "14px",
    right: "14px",
    zIndex: "2147483647",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "6px 10px",
    borderRadius: "9999px",
    background: "rgba(15, 23, 42, 0.92)",
    border: "1px solid rgba(51, 65, 85, 0.9)",
    color: "#f1f5f9",
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontSize: "12px",
    boxShadow: "0 4px 14px rgba(0, 0, 0, 0.35)",
    backdropFilter: "blur(6px)",
  });

  const dot = document.createElement("span");
  Object.assign(dot.style, { width: "8px", height: "8px", borderRadius: "9999px", background: "#64748b", flexShrink: "0" });

  const label = document.createElement("span");
  label.textContent = "Auto Reply: OFF";

  const btn = document.createElement("button");
  btn.type = "button";
  Object.assign(btn.style, {
    border: "none",
    borderRadius: "9999px",
    padding: "3px 8px",
    fontSize: "11px",
    fontWeight: "600",
    cursor: "pointer",
    background: "#334155",
    color: "#f8fafc",
  });
  btn.addEventListener("click", () => {
    if (!isContextValid()) {
      handleInvalidatedContext();
      return;
    }
    const nextEnabled = !settings.enabled;
    if (!nextEnabled) requestId++;
    settings = { ...settings, enabled: nextEnabled };
    updatePill();
    void chrome.storage.local
      .get(STORAGE_KEY)
      .then(res => {
        const current = { ...DEFAULT_SETTINGS, ...(res[STORAGE_KEY] || {}) };
        return chrome.storage.local.set({ [STORAGE_KEY]: { ...current, enabled: nextEnabled } });
      })
      .catch(() => handleInvalidatedContext());
  });

  pill.append(dot, label, btn);
  document.body.appendChild(pill);
  pillDot = dot;
  pillLabel = label;
  pillBtn = btn;
  updatePill();
}

function updatePill(ended = false) {
  ensurePill();
  if (!pillDot || !pillLabel || !pillBtn) return;
  if (!isContextValid()) {
    pillDot.style.background = "#f59e0b";
    pillLabel.textContent = "Auto Reply: Refresh tab";
    pillLabel.title = "Extension was reloaded. Refresh this page to reconnect.";
    pillBtn.textContent = "Reload";
    pillBtn.onclick = () => window.location.reload();
    return;
  }
  pillBtn.onclick = null;
  pillBtn.textContent = settings.enabled ? "Pause" : "Resume";
  if (!settings.enabled) {
    pillDot.style.background = "#64748b";
    pillLabel.textContent = "Auto Reply: OFF";
    pillLabel.title = "";
    return;
  }
  if (settings.lastError) {
    pillDot.style.background = "#f43f5e";
    pillLabel.textContent = "Auto Reply: Error";
    pillLabel.title = settings.lastError;
    return;
  }
  if (ended) {
    pillDot.style.background = "#f59e0b";
    pillLabel.textContent = "Auto Reply: Chat ended";
    pillLabel.title = "";
    return;
  }
  if (busy) {
    pillDot.style.background = "#38bdf8";
    pillLabel.textContent = delayRemainingSec > 0 ? `Auto Reply: Replying in ${delayRemainingSec}s...` : "Auto Reply: Thinking...";
    pillLabel.title = "";
    return;
  }
  pillDot.style.background = "#10b981";
  pillLabel.textContent = settings.draftOnly ? "Auto Reply: Draft-only" : "Auto Reply: Ready";
  pillLabel.title = "";
}

void chrome.storage.local
  .get(STORAGE_KEY)
  .then(result => {
    if (!isContextValid()) return;
    settings = { ...DEFAULT_SETTINGS, ...(result[STORAGE_KEY] || {}) };
    ensurePill();
    observe();
  })
  .catch(() => handleInvalidatedContext());

if (isContextValid()) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (!isContextValid()) {
      handleInvalidatedContext();
      return;
    }
    if (area === "local" && changes[STORAGE_KEY]) {
      const prevEnabled = settings.enabled;
      settings = { ...DEFAULT_SETTINGS, ...(changes[STORAGE_KEY].newValue || {}) };
      if (prevEnabled && !settings.enabled) requestId++;
      updatePill(getChatDom()?.ended ?? false);
    }
  });
}

let scanFn: (() => void) | null = null;

function observe() {
  let timer = 0;
  const scan = () => {
    if (!isContextValid()) {
      handleInvalidatedContext();
      return;
    }
    const dom = getChatDom();
    if (!dom) {
      updatePill(false);
      return;
    }

    const convoMessages = dom.messages.filter(m => m.role === "mine" || m.role === "stranger");
    const currentFirstKey = convoMessages[0] ? messageKey(convoMessages[0]) : "";

    if (dom.ended && !wasEnded) {
      wasEnded = true;
      resetConversation();
    } else if (!dom.ended && wasEnded) {
      wasEnded = false;
      resetConversation();
    } else if (hadMessages && convoMessages.length === 0) {
      resetConversation();
    } else if (firstMessageKey && currentFirstKey && currentFirstKey !== firstMessageKey) {
      resetConversation();
    }

    if (convoMessages.length > 0) {
      hadMessages = true;
      firstMessageKey = currentFirstKey;
    }

    updatePill(dom.ended);
    if (!settings.enabled || dom.ended) return;

    const last = dom.messages.at(-1);
    if (!last || last.role !== "stranger") return;
    const key = messageKey(last);
    if (processedIds.has(key)) return;

    if (key !== lastMessageKey) {
      lastMessageKey = key;
      window.clearTimeout(debounceTimer);
      const generation = ++requestId;
      debounceTimer = window.setTimeout(() => void reply(generation), BURST_DEBOUNCE_MS);
    } else if (!busy && !debounceTimer) {
      const generation = ++requestId;
      debounceTimer = window.setTimeout(() => void reply(generation), BURST_DEBOUNCE_MS);
    }
  };

  scanFn = scan;
  observer = new MutationObserver(mutations => {
    if (!isContextValid()) {
      window.clearTimeout(timer);
      handleInvalidatedContext();
      return;
    }
    const pill = document.getElementById(PILL_ID);
    if (pill && mutations.every(m => pill.contains(m.target))) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(scan, 150);
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  scan();
}

async function reply(generation: number) {
  debounceTimer = 0;
  if (!isContextValid()) {
    handleInvalidatedContext();
    return;
  }
  if (!settings.enabled || busy || generation !== requestId) return;
  const dom = getChatDom();
  if (!dom || dom.ended || dom.input.value.trim()) return;
  const latest = dom.messages.at(-1);
  if (!latest || latest.role !== "stranger") return;
  const key = messageKey(latest);
  if (processedIds.has(key)) return;

  processedIds.add(key);
  busy = true;
  delayRemainingSec = 0;
  updatePill(dom.ended);
  const maxDelayMs = Math.max(settings.midDelaySec, settings.longDelaySec, 10) * 1000;
  const safety = window.setTimeout(() => {
    busy = false;
    delayRemainingSec = 0;
    updatePill();
  }, maxDelayMs + 15000);

  try {
    const limit = Math.max(1, Math.min(12, settings.historyLength));
    const history: ChatMessage[] = dom.messages
      .filter(m => m.role === "mine" || m.role === "stranger")
      .slice(-limit)
      .map(m => ({ role: m.role === "mine" ? "assistant" : "user", content: m.text }));

    const answer = await safeSendMessage<GenerateResponse>({ type: "GENERATE_REPLY", messages: history });
    if (!isContextValid()) {
      handleInvalidatedContext();
      return;
    }
    if (!answer?.ok) throw new Error(answer?.error || "No response from background");
    if (generation !== requestId || !settings.enabled) return;

    const current = getChatDom();
    if (!current || current.ended || current.messages.at(-1)?.role !== "stranger" || current.input.value.trim()) return;

    const wordCount = answer.text.trim().split(/\s+/).filter(Boolean).length;
    const delaySec = wordCount > 10
      ? Math.min(10, Math.max(5, settings.longDelaySec))
      : Math.min(5, Math.max(1, settings.midDelaySec));
    const delay = delaySec * 1000;
    if (delay > 0) {
      const deadline = Date.now() + delay;
      await new Promise<void>(resolve => {
        let timer = 0;
        const tick = () => {
          const remaining = deadline - Date.now();
          if (remaining <= 0 || generation !== requestId || !settings.enabled) {
            window.clearInterval(timer);
            delayRemainingSec = 0;
            resolve();
            return;
          }
          const nextSec = Math.ceil(remaining / 1000);
          if (nextSec !== delayRemainingSec) {
            delayRemainingSec = nextSec;
            updatePill();
          }
        };
        tick();
        timer = window.setInterval(tick, 250);
      });
    }

    const finalDom = getChatDom();
    if (
      !settings.enabled ||
      generation !== requestId ||
      !finalDom ||
      finalDom.ended ||
      finalDom.messages.at(-1)?.role !== "stranger" ||
      finalDom.input.value.trim()
    ) {
      return;
    }

    if (settings.draftOnly) {
      await draftText(answer.text);
      console.info("[TwoStrangers] reply drafted", { provider: answer.provider, model: answer.model, latencyMs: answer.latencyMs });
    } else {
      await sendText(answer.text);
      console.info("[TwoStrangers] reply sent", { provider: answer.provider, model: answer.model, latencyMs: answer.latencyMs });
    }
  } catch (error) {
    if (!isContextValid()) {
      handleInvalidatedContext();
      return;
    }
    const message = error instanceof Error ? error.message : "Reply failed";
    console.error("[TwoStrangers] reply failed:", message);
    settings = { ...settings, lastError: message };
    try {
      const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] || {};
      await chrome.storage.local.set({ [STORAGE_KEY]: { ...DEFAULT_SETTINGS, ...stored, lastError: message } });
    } catch {
      handleInvalidatedContext();
    }
  } finally {
    clearTimeout(safety);
    busy = false;
    delayRemainingSec = 0;
    updatePill(getChatDom()?.ended ?? false);
    if (lastMessageKey && !processedIds.has(lastMessageKey) && scanFn) {
      window.setTimeout(scanFn, 100);
    }
  }
}
