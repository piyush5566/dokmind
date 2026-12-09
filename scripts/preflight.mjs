#!/usr/bin/env node
// Deployment preflight: explains what this build will use, and stops on values that
// would break in production (missing Supabase config, leaked secrets, stale release links).
//   node scripts/preflight.mjs          (reads .env, then the real environment wins)
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Load .env without overriding values already exported by the shell or the host.
const envFile = join(root, ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || line.trim().startsWith("#")) continue;
    const [, key, raw] = match;
    if (process.env[key] === undefined) process.env[key] = raw.replace(/^(["'])(.*)\1$/, "$2");
  }
}

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const get = (key) => process.env[key]?.trim() || "";
const problems = [];
const warnings = [];
const notes = [];
const fail = (message) => problems.push(message);
const warn = (message) => warnings.push(message);

const supabaseUrl = get("SUPABASE_URL") || get("VITE_SUPABASE_URL");
const publishableKey = get("SUPABASE_PUBLISHABLE_KEY") || get("VITE_SUPABASE_PUBLISHABLE_KEY");

// --- Required for any deployment -------------------------------------------
if (!supabaseUrl) fail("SUPABASE_URL (or VITE_SUPABASE_URL) is missing: auth and data will not work.");
else if (!/^https:\/\//.test(supabaseUrl)) warn(`SUPABASE_URL is not https (${supabaseUrl}). Browsers refuse secure auth on plain http.`);
if (!publishableKey) fail("SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_PUBLISHABLE_KEY) is missing.");
if (!get("SUPABASE_URL")) fail("SUPABASE_URL is missing: server functions and uploads read it directly.");
if (!get("VITE_SUPABASE_URL")) fail("VITE_SUPABASE_URL is missing: the browser bundle cannot reach Supabase.");

// --- Server-side AI --------------------------------------------------------
if (!get("LOVABLE_API_KEY") && !get("AI_API_KEY")) warn("No AI_API_KEY / LOVABLE_API_KEY: Cloud AI endpoints will return 500. Local edition still works.");
if (get("AI_EMBED_MODEL") && get("AI_EMBED_MODEL") !== "google/gemini-embedding-2") {
  warn("AI_EMBED_MODEL differs from the deployed embedding model: stored vectors must be regenerated or search breaks.");
}

// --- Access control --------------------------------------------------------
if (!get("ASSIST_ORIGINS")) notes.push("ASSIST_ORIGINS unset: /api/assist only accepts app://docmind (the bundled desktop app).");
else if (/^(?:https?:\/\/)?\*/.test(get("ASSIST_ORIGINS"))) warn("ASSIST_ORIGINS is '*': any website can call /api/assist with a user's token.");

// --- Branding / release links ---------------------------------------------
const appName = get("VITE_APP_NAME") || pkg.productName || "DocMind";
const version = get("DOCMIND_VERSION") || pkg.version;
if (!get("VITE_RELEASES_URL") && !get("VITE_RELEASE_REPO")) {
  warn("VITE_RELEASES_URL / VITE_RELEASE_REPO unset: the download page links to the original DocMind GitHub releases.");
}
const releaseVersion = get("VITE_RELEASE_VERSION");
if (releaseVersion && releaseVersion !== version) warn(`VITE_RELEASE_VERSION (${releaseVersion}) differs from package.json (${version}).`);
if (get("VITE_CLOUD_ORIGIN")) {
  try { new URL(get("VITE_CLOUD_ORIGIN")); } catch { fail("VITE_CLOUD_ORIGIN is not a valid URL."); }
}
if (!get("VITE_SW_HOSTS")) notes.push("VITE_SW_HOSTS unset: the PWA worker registers on any production host except editor previews.");

// --- Secret hygiene --------------------------------------------------------
for (const [key, value] of Object.entries(process.env)) {
  if (/^VITE_/.test(key) && /(SERVICE|SECRET|API_KEY|PRIVATE)/i.test(key) && value) {
    fail(`${key} looks secret but is VITE_-prefixed, so it would ship in the browser bundle. Rename it.`);
  }
}
try {
  const tracked = execSync("git ls-files .env", { cwd: root, encoding: "utf8" }).trim();
  if (tracked) warn(".env is tracked by git. It holds only publishable values today; consider git rm --cached .env and keep real secrets in the host's store.");
} catch { /* not a git checkout */ }

// --- Report ---------------------------------------------------------------
console.log(`\n${appName} ${version} — deployment preflight\n`);
console.log(`  Supabase URL     ${supabaseUrl || "(missing)"}`);
console.log(`  Publishable key  ${publishableKey ? `set (${publishableKey.length} chars)` : "(missing)"}`);
console.log(`  AI gateway       ${get("AI_GATEWAY_URL") || "https://ai.gateway.lovable.dev (default)"}`);
console.log(`  Chat model       ${get("AI_CHAT_MODEL") || "openai/gpt-6-astra (default)"}`);
console.log(`  Embedding model  ${get("AI_EMBED_MODEL") || "google/gemini-embedding-2 (default)"}`);
console.log(`  Assist origins   ${get("ASSIST_ORIGINS") || "app://docmind (default)"}`);
console.log(`  Desktop origin   ${get("VITE_CLOUD_ORIGIN") || "(none: fully local desktop build)"}`);
console.log(`  SW hosts         ${get("VITE_SW_HOSTS") || "(any production host)"}`);
for (const note of notes) console.log(`\n  note: ${note}`);
for (const message of warnings) console.log(`\n  warning: ${message}`);
for (const message of problems) console.log(`\n  error: ${message}`);
console.log(problems.length ? `\n${problems.length} problem(s) to fix before deploying.\n` : "\nNo blocking problems found.\n");
process.exit(problems.length ? 1 : 0);
