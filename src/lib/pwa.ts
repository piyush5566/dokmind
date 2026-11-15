/** The only service-worker registrar. Never registers in dev, iframes or Lovable previews; ?sw=off removes it. */
const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const PREVIEW_DOMAINS = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];

export function swAllowed(href: string, inIframe: boolean, prod: boolean) {
  const url = new URL(href);
  const h = url.hostname.toLowerCase();
  const label = h.split(".")[0] ?? "";
  if (!prod || inIframe || url.searchParams.get("sw") === "off") return false;
  if (PREVIEW_DOMAINS.some((d) => h.endsWith(d)) && (PREVIEW_LABEL.test(label) || /^project--.+-dev$/.test(label))) return false;
  for (const d of ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"]) if (h === d || h.endsWith("." + d)) return false;
  return true;
}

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
}
