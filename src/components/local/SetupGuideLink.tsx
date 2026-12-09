import { Link } from "@tanstack/react-router";
import { CLOUD_ORIGIN, DESKTOP } from "@/lib/edition";
import { SETUP_ANCHOR } from "@/lib/local/ai-setup";

/** The Download page holds the full guide; the desktop bundle has no such route, so it opens the website. */
export function SetupGuideLink({ label = "Full setup guide" }: { label?: string }) {
  if (DESKTOP) return <a className="underline" href={`${CLOUD_ORIGIN}/download#${SETUP_ANCHOR}`} target="_blank" rel="noreferrer">{label}</a>;
  return <Link className="underline" to="/download" hash={SETUP_ANCHOR}>{label}</Link>;
}
