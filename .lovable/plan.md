# DocMind Local Edition (alongside the cloud app)

## Goal
Users pick one of two editions:
- **Cloud (current):** account, family sharing, cloud AI. Nothing removed.
- **Local (new):** no account. Files, extracted text, search data and chats never leave the device. AI runs on the user's own machine through Ollama or LM Studio.

## What the user gets
- Landing page has two choices: "Use DocMind Cloud" and "Use DocMind Local (private)".
- Local mode has the same screens: Dashboard, Library, Upload, Document viewer, Ask DocMind with cited sources, Expiry reminders, Settings.
- Install options:
  - **Computer:** a downloadable desktop app (Windows, macOS, Linux, delivered as .zip/.tar.gz) and an installable web app.
  - **Phone/tablet:** installable web app. Data stays on the phone. AI connects to Ollama on the user's home PC over home Wi-Fi or Tailscale. A phone can't run a capable model well on its own.
- Settings > Local AI: endpoint URL (default http://localhost:11434), chat model, embedding model, a "Test connection" button and setup steps.
- Backup: export or import an encrypted backup file (passphrase). This is the only way to move data between devices.
- Optional app passphrase that encrypts local data at rest.

## Known limits (shown in the app)
- No family sharing or sync in Local mode.
- Scanned or photo documents are read with built-in OCR (Tesseract) or a local vision model if one is installed. Quality on blurry scans is lower than in the cloud.
- Clearing browser data deletes local data in the web version, so the app prompts for backups.
- Local and cloud data are kept separate. There is no automatic migration, but you can import a cloud export into Local mode.

## Technical details
- **Separation:** new `src/lib/local/` module and `/local/*` routes (ssr:false, no auth gate). They never import Supabase or the cloud AI. A storage interface keeps shared UI components (DocCard, badges, chat view) backend-agnostic.
- **Storage:** IndexedDB (via `idb`): documents with file blobs, chunks with Float32 embeddings, chat sessions/messages and reminders. Optional AES-GCM encryption via WebCrypto, with a PBKDF2-derived key.
- **Extraction:** `pdfjs-dist` text layer per page. Pages without text fall back to `tesseract.js` (bundled worker and language data, no CDN) or to an Ollama vision model. DOCX uses the existing fflate parser. Work runs in a Web Worker with resumable per-page status.
- **Retrieval:** in-memory brute-force cosine plus a simple BM25 keyword score, merged with reciprocal-rank fusion. This is fine up to roughly 50k chunks. It reuses `detectCategories`, `mentionsExpiry` and `validCitationNumbers` from `src/lib/docs.ts`, and the same numbered-source prompt and citation filtering. Embedding model name and dimension are stored per index. Changing the model triggers a re-embed (never mixed).
- **Local AI client:** OpenAI-compatible `/v1/chat/completions` (streaming) and `/v1/embeddings` against the user's endpoint, so it works with Ollama, LM Studio and llama.cpp. The browser connects directly. The guide covers `OLLAMA_ORIGINS` for CORS. HTTPS pages can't call http LAN addresses, so phones use the desktop app's served URL or Tailscale HTTPS.
- **PWA:** manifest, icons and a service worker caching the app shell, so Local mode works offline. The service worker is registered only outside the Lovable preview iframe.
- **Desktop:** Electron (`electron/main.cjs`, contextIsolation on, no node integration), loading a static build of the Local routes, packaged with @electron/packager for linux/win32/darwin. Includes a strict CSP that allows only self and the configured AI endpoint. No telemetry or analytics in Local mode.
- **Tests:** retrieval ranking/fusion, citation filtering, encryption round-trip, and backup export/import.
- **Docs:** AGENTS.md rule saying Local mode must never import cloud clients.
