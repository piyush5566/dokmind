# Deploying DocMind

Everything product- or environment-specific is configuration. A new deployment is a `.env`
file plus the platform's own settings; no source edits are required. The variables are
listed with comments in [`.env.example`](../.env.example).

## One-command check + build

```bash
cp .env.example .env      # first time only, then fill in the values
npm install               # or: bun install
npm run preflight && npm run build
```

`npm run preflight` prints the resolved configuration and fails on blocking problems
(missing Supabase values, a `VITE_`-prefixed secret, a tracked `.env`, a release version
mismatch). `npm run build` writes the Cloudflare Workers bundle to `dist/`.

For an end-to-end audit of a checkout: `npm run preflight && npm run typecheck && npm test`.

## 1. Configuration map

| What | Where it comes from |
| --- | --- |
| Product name, short name, tagline, description | `VITE_APP_NAME`, `VITE_APP_SHORT_NAME`, `VITE_APP_TAGLINE`, `VITE_APP_DESCRIPTION` → [`src/lib/edition.ts`](../src/lib/edition.ts) |
| App version | `package.json` `version` (injected at build); desktop can override with `DOCMIND_VERSION` |
| Supabase URL + publishable key | `VITE_SUPABASE_*` for the browser, `SUPABASE_*` for the server; service role key server-only |
| AI gateway, chat model, embedding model, key | `AI_GATEWAY_URL`, `AI_CHAT_MODEL`, `AI_EMBED_MODEL`, `AI_API_KEY` (or `LOVABLE_API_KEY`) |
| Cross-origin access to `/api/assist` | `ASSIST_ORIGINS` (comma separated, or `*`); default `app://docmind` |
| PWA registration host | `VITE_SW_HOSTS` |
| Download page + artifact names | `VITE_RELEASES_URL` / `VITE_RELEASE_REPO`, `VITE_RELEASE_VERSION`, `VITE_ARTIFACT_PREFIX`, `VITE_ARTIFACT_SLUG` |
| Desktop app name, origin, installer names | `DOCMIND_APP_NAME`, `DOCMIND_PRODUCT_NAME`, `DOCMIND_CLOUD_ORIGIN`, `DOCMIND_APP_ID`, `DOCMIND_ARTIFACT_*` |
| Local-edition AI defaults | `VITE_LOCAL_AI_ENDPOINT`, `VITE_LOCAL_AI_CHAT_MODEL`, `VITE_LOCAL_AI_EMBED_MODEL`, `VITE_LOCAL_AI_VISION_MODEL`, `VITE_LOCAL_AI_OCR_LANGS` |

`VITE_*` values are compiled into the browser bundle and are public by design. A value that
must stay secret must never start with `VITE_`; the preflight fails if one does.

## 2. Database and auth

- The schema and RLS policies live in `drizzle/migrations/` and are applied by the hosting
  platform (Lovable). If you run your own Supabase project, apply the migration files in
  order and recreate the `documents` storage bucket with the same policies. Access control
  must stay in `can_access_document` / `accessible_document_ids`; do not duplicate rules.
- `src/integrations/supabase/client.ts`, `client.server.ts` and `cron-auth.ts` are generated
  files. Regenerate them for a different project instead of editing them by hand.
- In Supabase Auth, set **Site URL** to your production origin and add
  `<origin>` and `<origin>/reset-password` to the **Redirect URLs**. Google sign-in is only
  used on the web; the desktop app signs in with email and password because `app://` cannot
  receive an OAuth redirect.
- Embeddings are 3072-dimensional and the column is indexed for that model. Changing
  `AI_EMBED_MODEL` requires re-embedding every document; otherwise retrieval silently
  degrades.

## 3. Host the web app

- `npm run build` produces a Nitro/Cloudflare Workers server (`dist/`). Deploy it to
  Cloudflare Workers, or to any host that can run a Nitro server; `npm run preview` runs it
  locally.
- Serve over HTTPS. The service worker, Supabase auth and `crypto.subtle` all require a
  secure context; plain http on a LAN address only works for the Local edition in the
  bundled desktop app.
- Set `VITE_SW_HOSTS=app.example.com` so the PWA worker registers on your domain only.
- `/api/chat` authenticates with the Supabase bearer token and needs no CORS; `/api/assist`
  needs `ASSIST_ORIGINS` only when a different origin (the desktop app) calls it.

## 4. Build the desktop app

```bash
DOCMIND_CLOUD_ORIGIN=https://app.example.com npm run build:installers
```

Installers land in `desktop-release/`. The first run downloads the Electron toolchain (~150 MB)
and the English OCR language data, so it needs network access. Publish the files under the
layout the download page expects: `<VITE_RELEASES_URL>/download/v<version>/<file>`, using the
artifact names from `VITE_ARTIFACT_PREFIX` / `VITE_ARTIFACT_SLUG` (the defaults are
`DocMind-Local-*` and `docmind-local_<version>_amd64.deb`). macOS builds need a Mac;
Windows installers are best built on Windows; Linux targets build on Linux or a Mac.

## 5. Smoke test after deploy

1. `/` loads with your product name in the tab title and logo.
2. Sign up, upload a PDF, wait for `ready`, ask a question, open a citation.
3. `/local` uploads and answers with a local model, with no cloud requests when every step
   is "Your AI".
4. `POST /api/chat` without a token returns 401; `OPTIONS /api/assist` from an allowed
   origin returns 204 with `Access-Control-Allow-Origin`.
5. Install the PWA from the browser; reload offline and confirm it still opens.
6. Download the desktop installer, sign in, and confirm Cloud AI works if
   `DOCMIND_CLOUD_ORIGIN` is set.

## 6. Known coupling

- `.env` is currently tracked by git. It contains only the Supabase publishable values, which
  ship in the browser bundle anyway, but keep real secrets out of it: run
  `git rm --cached .env` (it keeps the file) and set secret values in the host's store.
- `public/manifest.webmanifest` and the icons are static assets; renaming the product still
  requires updating that file and the images.
- `electron/main.cjs` serves the app from `app://docmind`. Changing that host means updating
  `ASSIST_ORIGINS` for the web server as well.
- `supabase/config.toml` is empty; hosting settings live in the platform dashboard.
- The cloud-embedding tag `cloud:gemini-embedding-2` in `src/lib/local/ai.ts` labels stored
  vectors. Change it only together with a re-embed.
- `src/routes/_authenticated/settings.tsx` describes the hosting platform's visit
  analytics; review that copy if you self-host without it.
