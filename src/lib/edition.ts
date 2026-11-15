/** True only in the standalone desktop build (desktop/vite.config.ts), where the UI is bundled and served from app://docmind. */
export const DESKTOP = import.meta.env.VITE_DESKTOP === "1";
/** Where Cloud AI requests go: same origin on the web, the published site in the desktop app. */
export const CLOUD_ORIGIN: string = DESKTOP ? (import.meta.env.VITE_CLOUD_ORIGIN ?? "") : "";
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? "";
