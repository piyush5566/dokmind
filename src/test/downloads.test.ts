import { describe, expect, it } from "vitest";
import { detectOs, downloadUrl, INSTALLERS, RELEASE_VERSION } from "@/lib/downloads";

describe("desktop downloads", () => {
  it("lists exactly the five release files", () => {
    expect(INSTALLERS.map((i) => i.file)).toEqual([
      "DocMind-Local-Setup.exe",
      "DocMind-Local-mac-arm64.dmg",
      "DocMind-Local-mac-x64.dmg",
      "DocMind-Local-linux-x86_64.AppImage",
      `docmind-local_${RELEASE_VERSION}_amd64.deb`,
    ]);
  });
  it("links to the pinned release version", () => {
    // Repo/mirror comes from the environment, so assert the shape rather than a specific host.
    expect(downloadUrl("a.exe")).toMatch(new RegExp(`/download/v${RELEASE_VERSION.replace(/\./g, "\\.")}/a\\.exe$`));
    expect(downloadUrl("a.exe")).toMatch(/^https:\/\//);
  });
  it("detects systems", () => {
    expect(detectOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(detectOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("mac");
    expect(detectOs("Mozilla/5.0 (X11; Linux x86_64)")).toBe("linux");
    expect(detectOs("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe("other");
    expect(detectOs("Mozilla/5.0 (Linux; Android 14)")).toBe("other");
  });
});
