/** Browser-safe setup facts for running a private AI app; shared by the Download page, Local Settings and the setup banner. */
import { DEFAULT_AI } from "./ai";

export const OLLAMA_URL = "https://ollama.com/download";
export const LM_STUDIO_URL = "https://lmstudio.ai";
export const SETUP_ANCHOR = "ai-setup";
export const MODELS = [DEFAULT_AI.chatModel, DEFAULT_AI.embedModel];
export const pullCommands = MODELS.map((m) => `ollama pull ${m}`);
/** Approximate needs for the default models. */
export const REQUIREMENTS = "about 8 GB of memory and about 2.5 GB of free disk space";

/** Steps that let a website (not the desktop app, which Ollama allows by default) reach Ollama. */
export function originSteps(origin: string) {
  return [
    { os: "Mac", cmd: `launchctl setenv OLLAMA_ORIGINS "${origin}"`, after: "Then quit Ollama from the menu bar and open it again." },
    { os: "Windows", cmd: `setx OLLAMA_ORIGINS "${origin}"`, after: "Then quit Ollama from the taskbar and open it again." },
    { os: "Linux", cmd: `sudo systemctl edit ollama.service`, after: `Add the lines [Service] and Environment="OLLAMA_ORIGINS=${origin}", save, then run: sudo systemctl daemon-reload && sudo systemctl restart ollama` },
  ];
}

const DISMISS_KEY = "docmind-ai-setup-dismissed";
export const setupDismissed = () => { try { return localStorage.getItem(DISMISS_KEY) === "1"; } catch { return false; } };
export const dismissSetup = () => { try { localStorage.setItem(DISMISS_KEY, "1"); } catch {} };
