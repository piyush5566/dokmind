/** Desktop installers are hosted on a public GitHub release, never in the app repo or storage. Bump VERSION after publishing a new release with the same file names. */
export const RELEASE_REPO = "piyush5566/docmind-desktop";
export const RELEASE_VERSION = "1.1.0";
export const RELEASES_URL = `https://github.com/${RELEASE_REPO}/releases`;

export type Platform = "windows" | "mac-arm64" | "mac-x64" | "linux-appimage" | "linux-deb";

export interface Installer {
  id: Platform;
  label: string;
  file: string;
  sizeMb: number;
}

export const INSTALLERS: Installer[] = [
  { id: "windows", label: "Windows 10/11", file: "DocMind-Local-Setup.exe", sizeMb: 117 },
  { id: "mac-arm64", label: "Mac (Apple Silicon, M1–M4)", file: "DocMind-Local-mac-arm64.dmg", sizeMb: 126 },
  { id: "mac-x64", label: "Mac (Intel)", file: "DocMind-Local-mac-x64.dmg", sizeMb: 132 },
  { id: "linux-appimage", label: "Linux (any distro, AppImage)", file: "DocMind-Local-linux-x86_64.AppImage", sizeMb: 121 },
  { id: "linux-deb", label: "Linux (Debian/Ubuntu, .deb)", file: `docmind-local_${RELEASE_VERSION}_amd64.deb`, sizeMb: 95 },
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
