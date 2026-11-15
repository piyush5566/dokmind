# Easy installers for Windows, Mac and Linux

## What users get
- **Windows:** `DocMind-Local-Setup.exe`. It runs a normal setup wizard and adds Start Menu and desktop shortcuts plus an uninstaller under Settings > Apps.
- **Mac:** `DocMind-Local.dmg`. Open it and drag DocMind into Applications. There are separate builds for Apple Silicon and Intel.
- **Linux:** `DocMind-Local.AppImage` works on most distributions: make it executable, then double-click. There is also `docmind-local.deb` for Ubuntu, Debian and Mint, which you double-click or install with `apt install`.
- A short "How to install" page in Files, with the first-launch warning steps for each system (see Known limits).

## Known limits
- The installers aren't signed. Windows shows "Windows protected your PC": click More info, then Run anyway. Mac shows "can't be checked": right-click the app, choose Open, then confirm. Signing needs a paid Apple Developer account ($99/yr) and a Windows code-signing certificate. It can be added later if you get them.
- No automatic updates. That isn't needed much, because the app loads your published site and so gets new features automatically.
- The apps work only after you publish, same as now.

## Technical details
- Packaging stays outside the project in `/tmp/pkg`, so electron is never added to project deps (AGENTS.md rule). It reuses `electron/main.cjs` and the existing @electron/packager output for win32-x64, darwin-x64, darwin-arm64 and linux-x64.
- Icons: build `.ico` (Windows), `.icns` (Mac) and the 512px PNG (Linux) from `public/icon-512.png` with ImageMagick and png2icns via nix.
- **Windows .exe:** NSIS (`makensis` from nixpkgs runs on Linux) using a per-user install script (no admin prompt) with shortcuts, an uninstaller registry entry and the app icon.
- **Mac .dmg:** this sandbox can't run Apple's `hdiutil`, so build an HFS+ image with `mkfs.hfsplus` (hfsprogs) and compress it with `dmg` from libdmg-hfsplus. It contains `DocMind Local.app` and an `Applications` symlink. If that toolchain fails, fall back to a hybrid ISO-format .dmg made with `genisoimage -apple`, which also mounts on macOS. Ad-hoc signing (`rcodesign`, via nix) avoids the "app is damaged" error on Apple Silicon.
- **Linux:** AppImage from `appimagetool` with an AppDir, a .desktop file and the icon. The .deb is built with `dpkg-deb`: files go in `/opt/docmind-local`, plus a `/usr/share/applications` entry, an icon and a `/usr/bin` symlink.
- **Verification:** run the Linux AppImage and .deb headless (xvfb) to confirm the window loads. Check file structure for the others: NSIS script compile, dmg listing with `7z l` or `dmg2img` + mount, and `codesign` metadata via rcodesign. I can't actually launch the Windows and Mac installers here; that is reported as untested.
- Optional follow-up: a GitHub Actions workflow that builds and signs on real Windows and Mac runners, if you connect GitHub and get certificates.
- Old zip/tar.gz files in Files are replaced by the installers.

## Review fixes
1. **Mac first launch:** on macOS 15 and later, right-click > Open no longer bypasses the warning. The install guide will say: try to open the app, then go to System Settings > Privacy & Security > Open Anyway. Ad-hoc signing must sign the whole bundle, including Electron's helper apps and frameworks (deep sign). Otherwise Apple Silicon reports "damaged".
2. **Linux sandbox:** an AppImage can't ship Electron's setuid `chrome-sandbox`, and Ubuntu 24.04 restricts the namespace sandbox. Without a fix the app won't start. Fix: the .deb sets `chrome-sandbox` to root 4755 in a postinst script. The AppImage's AppRun uses `--no-sandbox` only when the namespace sandbox isn't available. That is acceptable here because the window only loads our own site, with sandboxed renderer, contextIsolation and no node integration.
3. **AppImage on newer Ubuntu:** it needs `libfuse2`, which isn't installed by default. The guide gives the one-line install, or `--appimage-extract-and-run` as an alternative.
4. **.deb dependencies:** declare the Electron runtime libs in `Depends` (libnss3, libgtk-3-0, libasound2 or libasound2t64, libxss1, libgbm1) so `apt install ./file.deb` pulls them in.
5. **DMG fallback:** an ISO-format .dmg mounts, but it is uncompressed and nonstandard. Use it only if libdmg fails, and say so.
6. **Verification honesty:** the Windows and Mac installers are checked structurally only. A real test needs a Windows PC or a Mac.
