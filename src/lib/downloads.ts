/**
 * Desktop installer download links. Everything here is deployment configuration:
 * set VITE_RELEASES_URL (or VITE_RELEASE_REPO) and VITE_RELEASE_VERSION in the environment,
 * then publish the files with matching names. The defaults point at the current public release.
 */

const env = import.meta.env;

/** GitHub `owner/repo` used when VITE_RELEASES_URL is not set. */
const RELEASE_REPO = env.VITE_RELEASE_REPO || "piyush5566/docmind-desktop";
/** Base URL that contains `/download/v<version>/<file>`; a mirror or any static host works. */
export const RELEASES_URL = (env.VITE_RELEASES_URL || `https://github.com/${RELEASE_REPO}/releases`).replace(/\/+$/, "");
/** Bump after publishing a release with the same file names. */
export const RELEASE_VERSION = env.VITE_RELEASE_VERSION || env.VITE_APP_VERSION || "1.1.0";

/** Artifact names must match `desktop/build-installers.mjs` (DOCMIND_ARTIFACT_PREFIX / _SLUG). */
const PREFIX = env.VITE_ARTIFACT_PREFIX || "DocMind-Local";
const SLUG = env.VITE_ARTIFACT_SLUG || "docmind-local";

/** The same names, exported for the download page's install instructions. */
export const ARTIFACT_PREFIX = PREFIX;
export const ARTIFACT_SLUG = SLUG;

export type Platform = "windows" | "mac-arm64" | "mac-x64" | "linux-appimage" | "linux-deb";

export interface Installer {
  id: Platform;
  label: string;
  file: string;
  sizeMb: number;
}

export const INSTALLERS: Installer[] = [
  { id: "windows", label: "Windows 10/11", file: `${PREFIX}-Setup.exe`, sizeMb: 117 },
  { id: "mac-arm64", label: "Mac (Apple Silicon, M1–M4)", file: `${PREFIX}-mac-arm64.dmg`, sizeMb: 126 },
  { id: "mac-x64", label: "Mac (Intel)", file: `${PREFIX}-mac-x64.dmg`, sizeMb: 132 },
  { id: "linux-appimage", label: "Linux (any distro, AppImage)", file: `${PREFIX}-linux-x86_64.AppImage`, sizeMb: 121 },
  { id: "linux-deb", label: "Linux (Debian/Ubuntu, .deb)", file: `${SLUG}_${RELEASE_VERSION}_amd64.deb`, sizeMb: 95 },
];

export function downloadUrl(file: string): string {
  return `${RELEASES_URL}/download/v${RELEASE_VERSION}/${file}`;
}

/** Best guess from the browser; Mac chip type is often hidden, so Mac returns "mac" and the page offers both. */
export function detectOs(ua: string, platform = ""): "windows" | "mac" | "linux" | "other" {
  const s = `${ua} ${platform}`.toLowerCase();
  if (/android|iphone|ipad|ipod/.test(s)) return "other";
  if (s.includes("win")) return "windows";
  if (s.includes("mac")) return "mac";
  if (s.includes("linux") || s.includes("x11")) return "linux";
  return "other";
}
