/** Cloud AI adapter for Local mode. Loaded on demand only when a setting is "Cloud". */
import { supabase } from "@/integrations/supabase/client";

async function call(body: unknown, signal?: AbortSignal) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Cloud AI needs a DocMind Cloud sign-in. Sign in from the home page, or switch this step to Local in Settings.");
  const res = await fetch("/api/assist", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: signal ?? null });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Cloud AI error (${res.status})`);
  return res;
}

export async function cloudSignedIn() {
  return !!(await supabase.auth.getSession()).data.session;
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
