/** The only service-worker registrar (see pwa-guard.ts for where it is refused). */
import { swAllowed } from "./pwa-guard";

export async function setupServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  let inIframe = true;
  try { inIframe = window.self !== window.top; } catch { /* cross-origin parent */ }
  if (!swAllowed(location.href, inIframe, import.meta.env.PROD)) {
    for (const r of await navigator.serviceWorker.getRegistrations()) if (r.active?.scriptURL.endsWith("/sw.js")) await r.unregister();
    return;
  }
  const { registerSW } = await import("virtual:pwa-register");
  registerSW({ immediate: true });
  // Cache the files this page already loaded so it opens offline next time.
  await navigator.serviceWorker.ready;
  const urls = [...document.querySelectorAll<HTMLLinkElement | HTMLScriptElement>("link[href*='/assets/'], script[src*='/assets/']")].map((e) => ("href" in e && e.href) || (e as HTMLScriptElement).src);
  await Promise.allSettled(urls.map((u) => fetch(u)));
}
