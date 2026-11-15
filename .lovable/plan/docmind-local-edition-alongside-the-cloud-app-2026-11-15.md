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
- Data moves between local and cloud only when you choose to move it (see Mix and match).

## Technical details
- **Routing:** a per-capability router (`src/lib/routing/`) uses the user's settings and each document's local-only flag to pick a Cloud or Local adapter for storage, extraction, embeddings, chat and history. Settings are saved on the device, and also in the user's profile when signed in. Hybrid mode needs a cloud sign-in; All-local mode doesn't.
- **Search across both:** local and cloud passages are retrieved separately and merged with rank fusion, never by comparing raw scores. Each side keeps its own embedding model and index. Local-only passages are sent only to the local chat model unless the user confirms otherwise. Cloud chat is called through a new endpoint that receives client-supplied local passages marked as untrusted, and those passages never get stored in the cloud.
- **Privacy rules:** existing cloud rules and syncChatAccess still apply to cloud data. A saved chat answer is stored where its least-private source lives: if it cites any local-only source, it's saved locally only.
- **Separation:** new `src/lib/local/` module and `/local/*` routes (ssr:false, no auth gate). `src/lib/local/` never imports cloud clients. The router lazy-loads cloud adapters only when a setting is Cloud, so All-local mode loads no cloud code. A storage interface keeps shared UI components (DocCard, badges, chat view) backend-agnostic.
- **Storage:** IndexedDB (via `idb`): documents with file blobs, chunks with Float32 embeddings, chat sessions/messages and reminders. Optional AES-GCM encryption via WebCrypto, with a PBKDF2-derived key.
- **Extraction:** `pdfjs-dist` text layer per page. Pages without text fall back to `tesseract.js` (bundled worker and language data, no CDN) or to an Ollama vision model. DOCX uses the existing fflate parser. Work runs in a Web Worker with resumable per-page status.
- **Retrieval:** in-memory brute-force cosine plus a simple BM25 keyword score, merged with reciprocal-rank fusion. This is fine up to roughly 50k chunks. It reuses `detectCategories`, `mentionsExpiry` and `validCitationNumbers` from `src/lib/docs.ts`, and the same numbered-source prompt and citation filtering. Embedding model name and dimension are stored per index. Changing the model triggers a re-embed (never mixed).
- **Local AI client:** OpenAI-compatible `/v1/chat/completions` (streaming) and `/v1/embeddings` against the user's endpoint, so it works with Ollama, LM Studio and llama.cpp. The browser connects directly. The guide covers `OLLAMA_ORIGINS` for CORS. HTTPS pages can't call http LAN addresses, so phones use the desktop app's served URL or Tailscale HTTPS.
- **PWA:** manifest, icons and a service worker caching the app shell, so Local mode works offline. The service worker is registered only outside the Lovable preview iframe.
- **Desktop:** Electron (`electron/main.cjs`, contextIsolation on, no node integration), loading a static build of the Local routes, packaged with @electron/packager for linux/win32/darwin. Includes a strict CSP that allows only self and the configured AI endpoint. No telemetry or analytics in Local mode.
- **Tests:** retrieval ranking/fusion, citation filtering, encryption round-trip, and backup export/import.
- **Docs:** AGENTS.md rule saying Local mode must never import cloud clients.

## Review fixes
1. **Phone to home PC connection (contradiction fixed):** the desktop app doesn't serve anything. An HTTPS page can't call `http://192.168.x.x`, and Safari also blocks `http://localhost` from HTTPS. Fix: phones and Safari connect through an HTTPS endpoint, either Tailscale Serve or an optional built-in HTTPS proxy in the desktop app. Chrome connecting to localhost needs `OLLAMA_ORIGINS` set and a Private Network Access preflight. The connection test explains each failure.
2. **Static build for the desktop app:** the app normally needs a server, so the desktop app needs a separate client-only build of the Local routes (SPA mode with `base: './'`, and hash history for `file://`). Hybrid features need the cloud API URL set explicitly.
3. **Browser can delete data:** browsers can evict IndexedDB data, and iOS clears it after about 7 days if the app isn't installed. Fix: call `navigator.storage.persist()`, warn when it's refused, and remind users to back up.
4. **Passphrase loss:** if you forget your passphrase, the encrypted data can't be recovered. The app shows this warning, and the key stays in memory only.
5. **"What leaves my device" accuracy:** local extraction plus cloud search data or cloud chat still sends text to the cloud. The note is computed per pipeline, not per setting. A local-only document forces all six steps to stay local.
6. **Moving data to the device:** deleting cloud copies must go through `deleteDocuments`/`syncChatAccess` so family access and quoted chats are cleaned up.
7. **Hybrid chat endpoint:** it accepts passages from the device, so it persists nothing, writes no history, and shows citations only from the passage set it was given. It is rate-limited and uses the same daily limit.
8. **OCR quality and app size:** Tesseract is weak on passports and photos, and adds about 10 MB of language data. Its language packs download on demand and are then cached. If a local vision model is set up, it's recommended.
9. **Saving settings in your account:** this needs a small `user_preferences` table with owner-only access rules. Settings are not stored in sign-in metadata.
10. **Scope:** build it in phases:
    1. All-local in the browser (web app plus offline mode)
    2. Hybrid routing and moving data
    3. Desktop packaging

11. **Moving search data:** the cloud index requires 3072-dim gemini-embedding-2. Moving search data between local and cloud re-embeds it with the destination model; vectors are never copied across.
12. **Offline cache:** the service worker caches only the app shell. It never caches `/api/*`, sign-in responses or signed file links.

13. **Contradictions fixed:** data migration (now user-triggered moves) and the cloud-import rule (now lazy-loaded adapters).

No other blocking issues found.
