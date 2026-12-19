import type { ManifestV3Export } from "@crxjs/vite-plugin";

const manifest: ManifestV3Export = {
  manifest_version: 3,
  name: "TwoStrangers Auto Reply",
  version: "0.1.0",
  description: "Drafts casual replies to new messages in TwoStrangers chats.",
  icons: {
    16: "icons/icon16.png",
    32: "icons/icon32.png",
    48: "icons/icon48.png",
    128: "icons/icon128.png",
  },
  permissions: ["storage"],
  host_permissions: [
    "https://twostrangers.bd/*",
    "https://generativelanguage.googleapis.com/*",
    "https://api.groq.com/*",
    "https://openrouter.ai/*",
  ],
  background: { service_worker: "src/background/service-worker.ts", type: "module" },
  content_scripts: [{ matches: ["https://twostrangers.bd/*"], js: ["src/content/content.ts"], run_at: "document_idle" }],
  action: {
    default_title: "TwoStrangers Auto Reply",
    default_popup: "src/popup/index.html",
    default_icon: {
      16: "icons/icon16.png",
      32: "icons/icon32.png",
      48: "icons/icon48.png",
      128: "icons/icon128.png",
    },
  },
};

export default manifest;
