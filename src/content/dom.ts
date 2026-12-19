export type Bubble = { node: HTMLElement; text: string; role: "mine" | "stranger" | "system" };
export type ChatDom = { input: HTMLTextAreaElement; send: HTMLButtonElement; container: HTMLElement; messages: Bubble[]; ended: boolean };

const systemText = /^(connected.*|looking for.*|you're now chatting.*|stranger (?:left|has left|disconnected|has disconnected|is typing(?:\.\.\.)?)|chat (?:ended|over)|new chat|seen|delivered|read|typing(?:\.\.\.)?|\d{1,2}:\d{2}(?:\s?[ap]m)?)$/i;
const endedText = /stranger (?:left|has left|disconnected|has disconnected)|chat (?:ended|over)/i;

export function getChatDom(): ChatDom | null {
  const input = document.querySelector<HTMLTextAreaElement>("#msg-input");
  const send = document.querySelector<HTMLButtonElement>("#send-btn");
  const container = document.querySelector<HTMLElement>("#screen-chat");
  if (!input || !send || !container) return null;
  const messages = [...container.querySelectorAll<HTMLElement>(".msg")]
    .map(node => {
      const text = (node.querySelector(".txt")?.textContent || "").trim();
      const role: Bubble["role"] =
        !node.classList.contains("msg-me") && !node.classList.contains("msg-them")
          ? "system"
          : systemText.test(text)
            ? "system"
            : node.classList.contains("msg-me")
              ? "mine"
              : "stranger";
      return { node, text, role };
    })
    .filter(message => message.text);
  const ended = input.disabled || endedText.test(container.innerText);
  return { input, send, container, messages, ended };
}

function writeInput(input: HTMLTextAreaElement, text: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  if (!setter) throw new Error("Native textarea setter unavailable");
  input.focus();
  setter.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export function draftText(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const dom = getChatDom();
    if (!dom) return reject(new Error("Chat controls are not available"));
    if (dom.input.value.trim()) return reject(new Error("Chat input is not empty"));
    try {
      writeInput(dom.input, text);
      resolve();
    } catch (error) {
      reject(error instanceof Error ? error : new Error("Failed to draft reply"));
    }
  });
}

export function sendText(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const dom = getChatDom();
    if (!dom) return reject(new Error("Chat controls are not available"));
    if (dom.input.value.trim()) return reject(new Error("Chat input is not empty"));
    const before = dom.container.querySelectorAll(".msg-me").length;
    try {
      writeInput(dom.input, text);
    } catch (error) {
      return reject(error instanceof Error ? error : new Error("Failed to set reply text"));
    }
    setTimeout(() => {
      if (dom.input.value !== text || dom.send.disabled) return reject(new Error("Site did not accept reply text"));
      dom.send.click();
      const started = Date.now();
      const check = () => {
        const current = getChatDom();
        const sent =
          current &&
          [...current.container.querySelectorAll<HTMLElement>(".msg-me")]
            .slice(before)
            .some(b => (b.querySelector(".txt")?.textContent || "").trim() === text);
        if (sent && current?.input.value === "") return resolve();
        if (Date.now() - started > 5000) return reject(new Error("Send was not confirmed within 5 seconds"));
        setTimeout(check, 100);
      };
      check();
    }, 50);
  });
}
