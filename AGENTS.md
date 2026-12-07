<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## DocMind architecture
- Document access is decided only by SQL `can_access_document` / `accessible_document_ids`; reuse them in every RLS policy, storage policy and retrieval function so sharing rules stay in one place.
- Ingestion is resumable: `processDocument` handles one small page batch per call and the client loops until ready/failed, because Worker requests have time limits.
- PDFs/images are transcribed by the AI model (no Node PDF parsers on Workers); DOCX is parsed with fflate.
- Chat retrieval runs in `src/lib/ai/chat.server.ts`; the model may only cite numbered sources, and the UI/storage drop any [n] not in the provided set.
- Embeddings are 3072-dim gemini-embedding-2 stored as vector and indexed via halfvec HNSW; never mix models in one column.
- Any change that can remove someone's access to a document (unshare, category change/unshare, member removal/leave, delete) must call `syncChatAccess`/`deleteDocuments` in `src/lib/privacy.server.ts`, because saved chat answers embed quoted source text.
- `/api/chat` trusts only the new user message text from the browser and rebuilds history from saved messages; saved messages are insert/delete-only so citations can't be forged.
- Local edition lives in `src/lib/local/` and `/local/*` routes (ssr:false, IndexedDB, user's OpenAI-compatible model server); it must never statically import Supabase or cloud AI modules; Cloud AI steps go only through the lazy-loaded `src/lib/routing/cloud.ts` → stateless `/api/assist` (persists nothing), so All-local mode loads no cloud code.
- Local edition storage goes only through `ldb` in `src/lib/local/db.ts`, which transparently encrypts rows when the passphrase lock (`vault.ts`, in-memory key) is on; never open IndexedDB directly.
- Documents with `localOnly` must bypass every cloud step (`readerFor`/`embedId`/`embedAny` take the flag; chat filters them when answering via cloud).
- Service worker is registered only from `src/lib/pwa.ts`, guarded by `pwa-guard.ts` (no dev/iframe/preview hosts); precache stays tiny because code-highlighting grammars are ~15 MB, other files are runtime-cached.
- Desktop app is `electron/main.cjs` serving the bundled Local SPA (`desktop/`, built with `bunx vite build -c desktop/vite.config.ts`) from a privileged `app://docmind` protocol, so it works offline without publishing; `/api/assist` allows only that origin via CORS. Package it outside the project, never add electron to project deps; installers are NSIS (.exe), ISO+libdmg (.dmg, ad-hoc rcodesign) and AppImage/.deb built on Linux, because electron-builder and hdiutil do not run in the sandbox.
- Synthetic AI comparisons reuse production prompts and `createDocMindCall`, run only from `evals/`, reserve immutable result files before calls, and freeze suite-specific factual oracles before execution; this prevents prompt drift, public debug endpoints, accidental paid reruns, and outcome-driven grading.
- Desktop installers are hosted on the public GitHub release repo in `src/lib/downloads.ts` (links pin the version there), never in the app repo or storage, because files are ~100+ MB; bump the constant after each new release.
- Installers are built with `node desktop/build-installers.mjs [mac|win|linux]` (electron-builder in a temp folder, output `desktop-release/`, gitignored), so the owner can build them on their own machine when sandbox files can't be downloaded; keep its version equal to `RELEASE_VERSION`.
