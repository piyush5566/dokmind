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
   - Requirements note, worded as approximate ("about 8 GB RAM, about 2.5 GB disk"), values kept in the shared constants.
   - Collapsible "Using DocMind in the browser instead of the desktop app?" with separate Mac (launchctl), Windows (environment variable, then restart Ollama) and Linux (systemd service) steps that allow dokmind.lovable.app to reach Ollama (`OLLAMA_ORIGINS`), each verified against Ollama's current docs before release. The desktop app does not need this.
2. **Local home (`/local`) — one-time setup banner** shown only when the AI connection check fails and no step is set to Cloud AI: "Your AI isn't connected yet". In the browser it also says Ollama may be installed but not yet allowed for this site, linking to the browser-permission step. Buttons "Set up" (opens Settings → Your AI) and "Dismiss" (remembered on this device). Uses the existing connection test; no new data sent anywhere.
3. **Homepage** — one line under the Local edition card: "Needs a free local AI app such as Ollama — setup guide", linking to the new Download page section.
4. **Local Settings** — add a "Full setup guide" link next to the existing Ollama text pointing to the same section, so there is a single detailed source.

## Technical details
- Keep setup facts (model names, default addresses, origins command) in one browser-safe constant module, e.g. `src/lib/local/ai-setup.ts`, reused by the Download page, Settings and error hints so they never drift; model names come from the existing `DEFAULT_AI`.
- Download section gets `id="ai-setup"` for deep links (`/download#ai-setup`).
- Banner: in `src/routes/local.index.tsx` / local components only; reuses `testConnection`; runs client-side (Local routes are ssr:false), checks once per session and only after the passphrase lock is unlocked (so a stored dismissal can be read); dismissal stored via `ldb` settings, not raw IndexedDB/localStorage, per project rules. Must not import any cloud module.
- Copy-to-clipboard buttons reuse existing UI button component.
- Tests: small unit test that the setup constants match `DEFAULT_AI` models; browser check of `/download#ai-setup` and the banner appearing when no AI is reachable and disappearing after dismiss.
- Desktop installers are unaffected until the next release build; the banner reaches desktop users only after rebuilding installers.

## Optional ideas
- Offer a smaller model (e.g. `llama3.2:1b`) for low-memory computers.


## Known limitation
- Desktop users see the banner and links only after new installers are built and uploaded.

## Review findings (updated plan)
- **Low — desktop permission claim unverified:** the plan says the desktop app needs no browser-permission step; this relies on Ollama's default allowed origins including `app://`. Confirm during the build check; if not, show the same steps for desktop.
- **Low — permanent dismissal:** once dismissed, the banner won't return if the AI later stops working; the existing error hints in chat still cover this.
No blockers; earlier findings are fixed in the sections above.
