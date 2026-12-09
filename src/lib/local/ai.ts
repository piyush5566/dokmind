/** OpenAI-compatible client for a user-run model server (Ollama, LM Studio, llama.cpp). Never talks to the cloud. */
export type Where = "local" | "cloud";
/** "device" = built-in OCR in the browser (no AI server needed). */
export type ReadWith = Where | "device";
export type LocalAiSettings = { endpoint: string; chatModel: string; embedModel: string; visionModel: string; ocrLangs: string; readWith: ReadWith; embedWith: Where; chatWith: Where };
const KEY = "docmind-local-ai";
const env = import.meta.env;
/** First-run defaults; every value is editable in Settings and can be pre-set with VITE_LOCAL_AI_* env vars. */
export const DEFAULT_AI: LocalAiSettings = {
  endpoint: env.VITE_LOCAL_AI_ENDPOINT || "http://localhost:11434",
  chatModel: env.VITE_LOCAL_AI_CHAT_MODEL || "llama3.2",
  embedModel: env.VITE_LOCAL_AI_EMBED_MODEL || "nomic-embed-text",
  visionModel: env.VITE_LOCAL_AI_VISION_MODEL || "",
  ocrLangs: env.VITE_LOCAL_AI_OCR_LANGS || "eng",
  readWith: "local", embedWith: "local", chatWith: "local",
};

export function getAiSettings(): LocalAiSettings {
  try { return { ...DEFAULT_AI, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULT_AI; }
}
export function saveAiSettings(s: LocalAiSettings) { localStorage.setItem(KEY, JSON.stringify(s)); }
const base = (s: LocalAiSettings) => s.endpoint.replace(/\/+$/, "") + "/v1";

function explain(e: unknown, s: LocalAiSettings): Error {
  if (e instanceof TypeError) {
    const https = location.protocol === "https:" && s.endpoint.startsWith("http:");
    return new Error(
      `Can't reach your AI at ${s.endpoint}. Check it's running` +
        (https ? `, that it allows this site (set OLLAMA_ORIGINS="${location.origin}"), and use an https address such as Tailscale Serve if you're on Safari or a phone.` : ` and allows this site (OLLAMA_ORIGINS="${location.origin}").`),
    );
  }
  return e instanceof Error ? e : new Error(String(e));
}

async function post(path: string, body: unknown, s = getAiSettings(), signal?: AbortSignal) {
  let res: Response;
  try { res = await fetch(base(s) + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: signal ?? null }); }
  catch (e) { throw explain(e, s); }
  if (!res.ok) {
    const t = await res.text();
    throw new Error(res.status === 404 ? `Model not found. Install it first, e.g. "ollama pull ${(body as { model: string }).model}".` : `Your AI returned an error (${res.status}): ${t.slice(0, 200)}`);
  }
  return res;
}

export async function embedLocal(texts: string[], s = getAiSettings()) {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 16) {
    const res = await post("/embeddings", { model: s.embedModel, input: texts.slice(i, i + 16) }, s);
    const j = (await res.json()) as { data: { index: number; embedding: number[] }[] };
    const o: number[][] = []; for (const d of j.data) o[d.index] = d.embedding; out.push(...o);
  }
  return out;
}

export async function visionTranscribe(dataUrl: string, s = getAiSettings()) {
  if (!s.visionModel) throw new Error("This page is a scan. Set a local vision model (e.g. llama3.2-vision) in Settings to read it.");
  const res = await post("/chat/completions", { model: s.visionModel, stream: false, messages: [{ role: "user", content: [
    { type: "text", text: "Transcribe all text on this document page exactly. Output only the text." },
    { type: "image_url", image_url: { url: dataUrl } },
  ] }] }, s);
  return ((await res.json()) as { choices: { message: { content: string } }[] }).choices[0]?.message.content ?? "";
}

export async function* streamChat(messages: { role: string; content: string }[], signal?: AbortSignal, s = getAiSettings()) {
  const res = await post("/chat/completions", { model: s.chatModel, stream: true, messages }, s, signal);
  const reader = res.body!.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n"); buf = lines.pop() ?? "";
    for (const l of lines) {
      const d = l.replace(/^data:\s*/, "").trim();
      if (!d || d === "[DONE]") continue;
      try { const t = JSON.parse(d).choices?.[0]?.delta?.content; if (t) yield t as string; } catch {}
    }
  }
}

export async function testConnection(s: LocalAiSettings) {
  let res: Response;
  try { res = await fetch(base(s) + "/models"); } catch (e) { throw explain(e, s); }
  if (!res.ok) throw new Error(`Connected, but the server answered ${res.status}.`);
  const ids = (((await res.json()) as { data?: { id: string }[] }).data ?? []).map((m) => m.id);
  const missing = [s.chatModel, s.embedModel, s.visionModel].filter((m) => m && !ids.some((id) => id === m || id.startsWith(m + ":")));
  return { models: ids, missing };
}

// Cloud adapter is lazy-loaded so All-local mode never loads cloud code.
const cloud = () => import("../routing/cloud");
export const CLOUD_EMBED_ID = "cloud:gemini-embedding-2";
/** Tag stored per document so vectors from different models are never mixed. */
/** Documents marked "Keep local only" never use a cloud step. */
export const embedId = (s = getAiSettings(), localOnly = false) => (s.embedWith === "cloud" && !localOnly ? CLOUD_EMBED_ID : s.embedModel);
export async function embedAny(texts: string[], s = getAiSettings(), localOnly = false) {
  return s.embedWith === "cloud" && !localOnly ? (await cloud()).embedCloud(texts) : embedLocal(texts, s);
}
export function readerFor(s: LocalAiSettings, localOnly = false): ReadWith {
  if (s.readWith === "cloud" && localOnly) return s.visionModel ? "local" : "device";
  if (s.readWith === "local" && !s.visionModel) return "device";
  return s.readWith;
}
export async function readAny(dataUrl: string, s = getAiSettings(), localOnly = false) {
  const r = readerFor(s, localOnly);
  if (r === "cloud") return (await cloud()).readCloud(dataUrl);
  if (r === "device") return (await import("./ocr")).ocrImage(dataUrl, s.ocrLangs);
  return visionTranscribe(dataUrl, s);
}
export async function* chatAny(messages: { role: string; content: string }[], signal?: AbortSignal, s = getAiSettings()) {
  if (s.chatWith === "cloud") yield* (await cloud()).chatCloud(messages, signal);
  else yield* streamChat(messages, signal, s);
}
