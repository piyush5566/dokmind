# Desktop download page (installers hosted on GitHub Releases)

## Goal
A public `/download` page where visitors pick up DocMind Local for Windows, Mac (Apple Silicon / Intel) and Linux, with the right one suggested for their computer and short install help.

## Where the files live
- A separate **public** GitHub repository just for installers (e.g. `docmind-desktop`), so the app's source code can stay private. Downloads from a private repository fail for visitors.
- Each version is a GitHub Release (first: `v1.1.0`) with fixed file names:
  `DocMind-Local-Setup.exe`, `DocMind-Local-mac-arm64.dmg`, `DocMind-Local-mac-x64.dmg`, `DocMind-Local-linux-x86_64.AppImage`, `docmind-local_amd64.deb`.
- The page links to `…/releases/latest/download/<file>`, so publishing a new release updates the page without changing the app.

## Steps
1. Connect GitHub (one-time card in chat) and create the public repository and the `v1.1.0` release with release notes.
2. Upload the five installers to the release. If the connection can't upload large files, I'll give you a one-click checklist to drag them onto the release page yourself (about 2 minutes).
3. Check every download link returns the file.
4. Build `/download`:
   - Large main button for the detected system; Mac shows Apple Silicon vs Intel choice (browsers can't always tell them apart).
   - Cards for all platforms with file size and version.
   - Install help per platform: Windows SmartScreen "More info → Run anyway", Mac "right-click → Open" for the first launch, Linux AppImage "make executable" and `.deb` install.
   - Note that all documents stay on the device; link to the in-browser Local edition as an alternative.
   - Link to the release history for older versions.
5. Add "Download" links in the home page header and next to the hero buttons, and in Local settings (web version only, hidden inside the desktop app).
6. Page title/description for sharing; check in the browser at desktop and phone widths.

## Technical details
- Repo owner/name and version live in one constant (`src/lib/downloads.ts`) so a new release only bumps that.
- OS detection in the browser only (`navigator.userAgentData` / userAgent) after mount to avoid hydration mismatch; server render shows all platforms.
- Route `src/routes/download.tsx` with its own `head()`.
- The `.deb` gets a version-free file name in the release so the "latest" link stays stable.
- AGENTS.md rule: installers are hosted on the public GitHub release repo, never in the app repo or storage.
- Future releases: build installers as before, then add a new GitHub release.

## Known limits
- Installers are unsigned, so Windows/Mac warnings remain (explained on the page).
- Download counts are visible on GitHub, not in the app.

## Review fixes
- Version/size shown on the page come from the same constant as the links; a test checks the constant's file names match the release file list.
- Install help also covers the browser's own "not commonly downloaded" warning on Windows.
- The public repository is created under the GitHub account you connect; no Git sync of the app code is needed.
