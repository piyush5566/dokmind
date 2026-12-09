/** Cloud AI adapter for Local mode. Loaded on demand only when a setting is "Cloud". */
import { supabase } from "@/integrations/supabase/client";
import { APP_NAME, CLOUD_ORIGIN, DESKTOP } from "@/lib/edition";

const SIGN_IN_HINT = DESKTOP ? `Sign in to ${APP_NAME} Cloud under Settings` : "Sign in from the home page";

async function call(body: unknown, signal?: AbortSignal) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error(`Cloud AI needs a ${APP_NAME} Cloud sign-in. ${SIGN_IN_HINT}, or switch this step to Local in Settings.`);
  let res: Response;
  try { res = await fetch(`${CLOUD_ORIGIN}/api/assist`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: signal ?? null }); }
  catch (e) { if ((e as Error).name === "AbortError") throw e; throw new Error(`Can't reach ${APP_NAME} Cloud. Check your internet connection, or switch this step to Local in Settings.`); }
  if (res.status === 404) throw new Error(`${APP_NAME} Cloud isn't available yet (the site hasn't been published). Switch this step to Local in Settings.`);
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Cloud AI error (${res.status})`);
  return res;
}

export async function cloudSignedIn() {
  return !!(await supabase.auth.getSession()).data.session;
}

export async function cloudEmail() {
  return (await supabase.auth.getSession()).data.session?.user.email ?? null;
}

/** Email + password sign-in for the desktop app (Google sign-in can't return to app://). */
export async function signInCloud(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
}

export async function signOutCloud() {
  await supabase.auth.signOut();
}

export async function embedCloud(texts: string[]) {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 32) out.push(...((await (await call({ op: "embed", texts: texts.slice(i, i + 32) })).json()) as { embeddings: number[][] }).embeddings);
  return out;
}

export async function readCloud(image: string) {
  return ((await (await call({ op: "read", image })).json()) as { text: string }).text;
}

export async function* chatCloud(messages: { role: string; content: string }[], signal?: AbortSignal) {
  const res = await call({ op: "chat", messages }, signal);
  const reader = res.body!.getReader(); const dec = new TextDecoder();
  for (;;) { const { done, value } = await reader.read(); if (done) break; yield dec.decode(value, { stream: true }); }
}

/** Copies a local document into the user's cloud library and reads it there. */
export async function uploadToCloud(doc: { name: string; mime: string; size: number; category: string; expiry: string | null; notes: string }, blob: Blob, onProgress?: (msg: string) => void) {
  const { data } = await supabase.auth.getSession();
  if (DESKTOP) throw new Error(`Moving files to ${APP_NAME} Cloud is available in the web version.`);
  const uid = data.session?.user.id;
  if (!uid) throw new Error(`Sign in to ${APP_NAME} Cloud first (home page → Sign in), then try again.`);
  const id = crypto.randomUUID();
  const path = `${uid}/${id}/${doc.name.replace(/[^\w.\-]+/g, "_").slice(-120)}`;
  onProgress?.("Uploading");
  const up = await supabase.storage.from("documents").upload(path, blob, { contentType: doc.mime });
  if (up.error) throw new Error(up.error.message);
  const ins = await supabase.from("documents").insert({
    id, owner_id: uid, name: doc.name.replace(/\.[^.]+$/, ""), category: doc.category as never, file_path: path, mime_type: doc.mime,
    size_bytes: doc.size, expiry_date: doc.expiry, notes: doc.notes || null, is_shared: false,
  });
  if (ins.error) { await supabase.storage.from("documents").remove([path]); throw new Error(ins.error.message); }
  // Inline env check so the desktop build drops server-function code entirely.
  if (import.meta.env.VITE_DESKTOP === "1") throw new Error(`Moving files to ${APP_NAME} Cloud is available in the web version.`);
  const { processDocument } = await import("@/lib/ingest.functions");
  for (let i = 0; i < 30; i++) {
    onProgress?.(`Reading in ${APP_NAME} Cloud`);
    const r = await processDocument({ data: { documentId: id } });
    if (r.status === "failed") throw new Error("error" in r && r.error ? String(r.error) : "Cloud processing failed");
    if (r.status !== "processing") break;
  }
  return id;
}
