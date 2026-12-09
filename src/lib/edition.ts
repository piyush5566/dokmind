/**
 * Build-time configuration, read from Vite environment variables so a deployment never needs source edits.
 * Every value has the DocMind default, so leaving all of them unset reproduces the current product exactly.
 *
 * See `.env.example` for the full list and `docs/deployment.md` for where each value comes from.
 */

/** True only in the standalone desktop build (desktop/vite.config.ts), where the UI is bundled and served from app://docmind. */
export const DESKTOP = import.meta.env.VITE_DESKTOP === "1";

/** Where Cloud AI requests go: same origin on the web, the published site in the desktop app. */
export const CLOUD_ORIGIN: string = DESKTOP ? (import.meta.env.VITE_CLOUD_ORIGIN ?? "") : "";

/** Product name used for titles, the logo wordmark and messages. */
export const APP_NAME: string = import.meta.env.VITE_APP_NAME || "DocMind";
/** Short form for tight spaces (PWA short name, article-free headings). */
export const APP_SHORT_NAME: string = import.meta.env.VITE_APP_SHORT_NAME || APP_NAME;
/** One-line positioning used in <title>. */
export const APP_TAGLINE: string = import.meta.env.VITE_APP_TAGLINE || "Family document intelligence";
/** Meta description / social preview text. */
export const APP_DESCRIPTION: string = import.meta.env.VITE_APP_DESCRIPTION || "Store your family's important documents and ask questions with cited answers.";
/** Shown in the desktop settings page; the desktop build injects package.json's version. */
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || "";

/** `${APP_NAME} — ${APP_TAGLINE}`, the document title used by the root route. */
export const APP_TITLE = APP_TAGLINE ? `${APP_NAME} — ${APP_TAGLINE}` : APP_NAME;
