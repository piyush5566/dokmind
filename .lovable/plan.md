# Explain how to set up a private AI model (Ollama / LM Studio)

## Goal
People who choose the private, on-device option should learn before and right after installing that they need a free AI app (Ollama or LM Studio) on their computer, and how to set it up in a few steps. Today this is only explained deep inside Local Settings.

## Where the info goes
1. **Download page — new "Set up your private AI" section** (after "Installing", before the privacy note). Main place, because people read it while installing.
   - Short intro: the app works without it for storing and searching documents, but answering questions on-device needs a local AI app. Cloud AI is an optional alternative.
   - Three steps with copy buttons:
     1. Install Ollama (link to ollama.com) — LM Studio mentioned as an alternative.
     2. Download the two models: `ollama pull llama3.2` and `ollama pull nomic-embed-text`.
     3. Open DocMind → Settings → Your AI → "Test connection".
   - Requirements note: roughly 8 GB RAM recommended, ~2.5 GB disk for the models.
   - Collapsible "Using DocMind in the browser instead of the desktop app?" with the per-OS command that allows dokmind.lovable.app to reach Ollama (`OLLAMA_ORIGINS`). The desktop app does not need this.
2. **Local home (`/local`) — one-time setup banner** shown only when the AI connection check fails and no step is set to Cloud AI: "Your AI isn't connected yet" with buttons "Set up" (opens Settings → Your AI) and "Dismiss" (remembered on this device). Uses the existing connection test; no new data sent anywhere.
3. **Homepage** — one line under the Local edition card: "Needs a free local AI app such as Ollama — setup guide", linking to the new Download page section.
4. **Local Settings** — add a "Full setup guide" link next to the existing Ollama text pointing to the same section, so there is a single detailed source.

## Technical details
- Keep setup facts (model names, default addresses, origins command) in one browser-safe constant module, e.g. `src/lib/local/ai-setup.ts`, reused by the Download page, Settings and error hints so they never drift; model names come from the existing `DEFAULT_AI`.
- Download section gets `id="ai-setup"` for deep links (`/download#ai-setup`).
- Banner: in `src/routes/local.index.tsx` / local components only; reuses `testConnection`; runs client-side (Local routes are ssr:false), checks once per session; dismissal stored via `ldb` settings, not raw IndexedDB/localStorage, per project rules. Must not import any cloud module.
- Copy-to-clipboard buttons reuse existing UI button component.
- Tests: small unit test that the setup constants match `DEFAULT_AI` models; browser check of `/download#ai-setup` and the banner appearing when no AI is reachable and disappearing after dismiss.
- Desktop installers are unaffected until the next release build; the banner reaches desktop users only after rebuilding installers.

## Optional ideas
- Offer a smaller model (e.g. `llama3.2:1b`) for low-memory computers.
