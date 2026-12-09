/** The only service-worker registrar. Never registers in dev, iframes or Lovable previews; ?sw=off removes it. */
const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;
const PREVIEW_DOMAINS = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"];
/** When VITE_SW_HOSTS is set (comma separated), only those hosts may register the worker. */
const ALLOWED_HOSTS = (import.meta.env.VITE_SW_HOSTS ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase().replace(/^\./, ""))
  .filter(Boolean);

export function swAllowed(href: string, inIframe: boolean, prod: boolean) {
  const url = new URL(href);
  const h = url.hostname.toLowerCase();
  const label = h.split(".")[0] ?? "";
  if (!prod || inIframe || url.searchParams.get("sw") === "off") return false;
  if (PREVIEW_DOMAINS.some((d) => h.endsWith(d)) && (PREVIEW_LABEL.test(label) || /^project--.+-dev$/.test(label))) return false;
  for (const d of ["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"]) if (h === d || h.endsWith("." + d)) return false;
  if (ALLOWED_HOSTS.length && !ALLOWED_HOSTS.some((d) => h === d || h.endsWith("." + d))) return false;
  return true;
}

