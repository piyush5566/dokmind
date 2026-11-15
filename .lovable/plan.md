# Standalone DocMind Local desktop app

## What users get
- The installers (Windows .exe, Mac .dmg x2, Linux AppImage/.deb) contain the whole DocMind Local app. It opens with no internet and nothing needs to be published.
- Local AI (Ollama / LM Studio) works the same as before.
- Cloud AI steps (optional) still need internet and a DocMind Cloud sign-in, so they only work after the site is published. When it isn't published, the app shows a clear message.
- Updates come from new installers. The app shows its version in Settings.

## Known limits
- Data saved by the old web-loading app stays in that app's storage. To keep it, make a backup in the old app (Settings > Backup), then restore it in the new one. The install guide covers this.
- The installers are still unsigned, so the same first-launch warnings appear.

## Technical details
- **Separate static build:** add `vite.local.config.ts`, a plain Vite + React SPA (no TanStack Start, SSR or nitro). Its entry is `src/local-app/main.tsx`, which mounts a TanStack Router with hash history containing the Local screens (documents, doc viewer, chat, settings). It uses `base: './'` and outputs to `/tmp/pkg/web`, outside the project build. The existing `/local` routes are refactored to render shared page components, so both builds use the same UI.
- **Import guard:** the bundle must not include Supabase or cloud AI modules except the lazily loaded `src/lib/routing/cloud.ts`. A test checks the build output for this.
- **Cloud endpoint:** in the standalone build, `cloud.ts` calls the absolute published URL for `/api/assist` (set through `VITE_CLOUD_ORIGIN`). `/api/assist` gets CORS allowing the `app://docmind` origin, and it keeps the existing bearer-token check.
- **Electron:** `main.cjs` registers a privileged `app://docmind` protocol (standard, secure, supportFetchAPI) that serves the bundled files. This gives a stable origin for IndexedDB and localStorage; `file://` is avoided because its storage origin is opaque. The localhost CORS rewrite for model servers moves to the `app://docmind` origin. External links still open in the browser. The service worker is not registered, because pwa-guard refuses the `app:` protocol.
- **OCR / pdf.js assets:** the worker, tesseract core and English language data are bundled locally instead of fetched from a CDN, so reading works offline on first launch. This adds about 15 MB.
- **Packaging:** same pipeline as before (packager, then NSIS, libdmg, AppImage and .deb), with the web build copied into the app resources. Electron still never goes into project deps. AGENTS.md's desktop rule is updated to "bundled static SPA via app:// protocol".
- **Verification:** headless Linux launch under xvfb with networking disabled. Confirm the Documents screen renders, upload a text file, run a search, and check that data survives a restart. Windows and Mac are checked structurally only.

## Review fixes
1. **Cloud sign-in inside the app:** Google sign-in can't redirect back to `app://`. The standalone app gets a small email + password sign-in in Settings, used only for Cloud AI. Google sign-in stays web-only.
2. **Protocol setup:** call `protocol.registerSchemesAsPrivileged` before the app is ready. Without it, IndexedDB, fetch and crypto.subtle fail on `app://`.
3. **CORS preflight:** `/api/assist` must answer OPTIONS and allow the `Authorization` and `Content-Type` headers for the `app://docmind` origin only, not `*`.
4. **Path safety:** the protocol handler serves only files inside the bundled web folder, which blocks `../` escapes. Unknown paths fall back to `index.html`.
5. **Roadmap:** add "Standalone desktop app" to roadmap.md when the build starts. Plan mode only allows editing the plan.
