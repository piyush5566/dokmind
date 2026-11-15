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

## Mix and match: you choose what stays local
There are three presets, and you can still change each setting on its own:
- **All cloud:** the current app.
- **All local:** nothing leaves the device.
- **Hybrid:** for example, files and chats stay on the device but answers come from cloud AI, or files sit in the cloud but AI runs locally.

Each of these can be set to Local or Cloud:
1. **Files** (the originals)
2. **Extracted text and search data**
3. **Chat history**
4. **Reading documents:** local OCR or local vision model, or cloud AI
5. **Search data creation:** a local or cloud embedding model
6. **Answering questions:** a local or cloud chat model

You can also mark a single document "Keep local only". It overrides the defaults and is never uploaded or sent to cloud AI.

The app explains clearly what leaves the device:
- Each setting has a "What leaves my device" note.
- Every chat answer shows a "Cloud AI used" or "Local AI" badge.
- Before any local-only text would go to cloud AI, the app asks for confirmation.
- Family sharing works only for documents stored in the cloud. Local documents show a "Not shareable" badge.

Changing a setting later moves the existing data. For example, "Move my files to this device" downloads the files and then deletes the cloud copies; the reverse uploads them. You can see progress and resume if it stops.

## Known limits (shown in the app)
- No family sharing or sync in Local mode.
- Scanned or photo documents are read with built-in OCR (Tesseract) or a local vision model if one is installed. Quality on blurry scans is lower than in the cloud.
- Clearing browser data deletes local data in the web version, so the app prompts for backups.
- Local and cloud data are kept separate. There is no automatic migration, but you can import a cloud export into Local mode.

## Technical details
- **Routing:** a per-capability router (`src/lib/routing/`) uses the user's settings and each document's local-only flag to pick a Cloud or Local adapter for storage, extraction, embeddings, chat and history. Settings are saved on the device, and also in the user's profile when signed in. Hybrid mode needs a cloud sign-in; All-local mode doesn't.
- **Search across both:** local and cloud passages are retrieved separately and merged with rank fusion, never by comparing raw scores. Each side keeps its own embedding model and index. Local-only passages are sent only to the local chat model unless the user confirms otherwise. Cloud chat is called through a new endpoint that receives client-supplied local passages marked as untrusted, and those passages never get stored in the cloud.
- **Privacy rules:** existing cloud rules and syncChatAccess still apply to cloud data. A saved chat answer is stored where its least-private source lives: if it cites any local-only source, it's saved locally only.
- **Separation:** new `src/lib/local/` module and `/local/*` routes (ssr:false, no auth gate). They never import Supabase or the cloud AI. A storage interface keeps shared UI components (DocCard, badges, chat view) backend-agnostic.
- **Storage:** IndexedDB (via `idb`): documents with file blobs, chunks with Float32 embeddings, chat sessions/messages and reminders. Optional AES-GCM encryption via WebCrypto, with a PBKDF2-derived key.
- **Extraction:** `pdfjs-dist` text layer per page. Pages without text fall back to `tesseract.js` (bundled worker and language data, no CDN) or to an Ollama vision model. DOCX uses the existing fflate parser. Work runs in a Web Worker with resumable per-page status.
- **Retrieval:** in-memory brute-force cosine plus a simple BM25 keyword score, merged with reciprocal-rank fusion. This is fine up to roughly 50k chunks. It reuses `detectCategories`, `mentionsExpiry` and `validCitationNumbers` from `src/lib/docs.ts`, and the same numbered-source prompt and citation filtering. Embedding model name and dimension are stored per index. Changing the model triggers a re-embed (never mixed).
- **Local AI client:** OpenAI-compatible `/v1/chat/completions` (streaming) and `/v1/embeddings` against the user's endpoint, so it works with Ollama, LM Studio and llama.cpp. The browser connects directly. The guide covers `OLLAMA_ORIGINS` for CORS. HTTPS pages can't call http LAN addresses, so phones use the desktop app's served URL or Tailscale HTTPS.
- **PWA:** manifest, icons and a service worker caching the app shell, so Local mode works offline. The service worker is registered only outside the Lovable preview iframe.
- **Desktop:** Electron (`electron/main.cjs`, contextIsolation on, no node integration), loading a static build of the Local routes, packaged with @electron/packager for linux/win32/darwin. Includes a strict CSP that allows only self and the configured AI endpoint. No telemetry or analytics in Local mode.
- **Tests:** retrieval ranking/fusion, citation filtering, encryption round-trip, and backup export/import.
- **Docs:** AGENTS.md rule saying Local mode must never import cloud clients.
