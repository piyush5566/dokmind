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

