# TwoStrangers Auto Reply

> **Status: Archived / Discontinued**  
> In line with recent updates to the target website's guidelines, further development on this project has ceased. This repository is preserved as a technical write-up and code reference for a weekend experiment in real-time human-AI interaction.

A lightweight Chrome Extension (Manifest V3) built over a weekend to explore how humans and AI interact in real time on anonymous chat platforms (`twostrangers.bd`), featuring adaptive response delays, multi-provider AI fallback, Banglish comprehension, and a human-in-the-loop draft mode.

---

## Privacy & Data Protection

- **Zero Conversation Storage:** Neither user messages nor AI replies are persisted to disk, analytics, or external servers.
- **Ephemeral In-Memory Context:** Conversation history (up to the configured window of 1-12 messages) is read from the active DOM and held transiently in service-worker memory per tab. Closing or refreshing the tab clears all conversation state.
- **Local-Only Configuration:** Only your personal extension settings (API keys, model selection, persona prompt, delay sliders, and toggle states) are stored locally in your browser via `chrome.storage.local`.
- **Direct Provider Calls:** API requests go directly from the extension's background service worker to your configured provider (`generativelanguage.googleapis.com`, `api.groq.com`, or `openrouter.ai`) using your own API keys. No third-party proxy or telemetry server is involved.
- **Bot Disclosure Rule:** The system prompt explicitly instructs the model never to claim to be human and to answer honestly if asked whether it is a bot.

---

## Key Observations from the Experiment

- **Natural Pacing (Debounce + Adaptive Delay):** Combining a **600ms burst debounce** (to avoid replying mid-thought when someone sends rapid consecutive messages) with a **3-7 second adaptive delay** (3s for ≤10-word replies, 7s for longer replies, configurable up to 10s) made replies feel natural.
- **Draft-Only Mode:** Providing a *Draft-only* mode (which fills the chat input without auto-sending) allowed stepping into conversations, editing replies, and taking over manually, which significantly improved the experience.
- **Banglish & Multi-Model Fallback:** `gemini-3.5-flash-lite` handled Banglish (Bengali written in Latin script) naturally. A sequential fallback chain (`Primary -> Backup -> Extra APIs`, e.g., **Gemini → Groq → OpenRouter**) preserved conversation continuity seamlessly when switching providers mid-chat on rate limits or errors.
- **Prompting Quirks:** Without explicit constraints in the system prompt, models occasionally volunteered immersion-breaking statements such as *"I live on a server"*.
- **Human Behavior:** Above all, people mostly wanted someone who could listen for a moment. When replies were neither instantaneous nor robotic, people opened up quickly. At the same time, online anonymous chats frequently exhibited unsolicited flirty messages, persistent pursuit of female users, and a lack of basic courtesy.

---

## How It Works

1. **DOM Observer (`src/content/content.ts`, `src/content/dom.ts`)**
   - Watches `#screen-chat` via `MutationObserver` and detects incoming stranger messages (`.msg` / `.msg-them`) vs. own/system messages.
   - Applies a `600ms` burst debounce before triggering generation.
   - Resets conversation state automatically when a chat ends, a new chat starts, or the tab is closed.
   - Renders a floating status pill (`OFF`, `Ready`, `Draft-only`, `Thinking...`, `Replying in Xs...`, `Chat ended`, `Error`).
2. **Multi-Provider AI Router (`src/background/ai-router.ts`, `src/background/service-worker.ts`)**
   - Auto-detects provider (`gemini`, `groq`, `openrouter`) from API key prefix (`AIza`, `gsk_`, `sk-or-`) or probes provider model endpoints.
   - Fetches available models dynamically (marking free models on Groq/OpenRouter).
   - Routes `GENERATE_REPLY` requests through `Primary → Backup → Extra Providers` with a `6000ms` request timeout per attempt.
3. **Popup UI (`src/popup/App.tsx`)**
   - Configure Primary, Backup, and unlimited Extra fallback APIs with one-click connection testing.
   - Choose from Persona presets (*Casual*, *Friendly & Warm*, *Dry & Witty*, *Ultra Minimal*) or write a custom system persona.
   - Adjust mid/long reply delay sliders, history window (1-12), temperature (0-2), and Draft-only mode.

---

## Tech Stack

- **Manifest V3** via `@crxjs/vite-plugin`
- **React 18** + **TypeScript** + **Tailwind CSS**
- **Vite 6**

---

## Local Build (Reference Only)

```bash
npm install
npm run build
```

This outputs the unpacked extension bundle to `dist/`, which could be loaded in Chrome via `chrome://extensions` → **Developer mode** → **Load unpacked**.

---

## License

[MIT](LICENSE)
