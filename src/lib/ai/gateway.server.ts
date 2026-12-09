import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamText, type ModelMessage } from "ai";
import { createLovableAiGatewayRunIdFetch } from "./run-id.ts";

/** Gateway base URL. Defaults to Lovable's gateway; set AI_GATEWAY_URL for another OpenAI-compatible proxy. */
export const GATEWAY_URL = (process.env["AI_GATEWAY_URL"] || "https://ai.gateway.lovable.dev").replace(/\/+$/, "");
/** Chat model id served by the gateway. Override with AI_CHAT_MODEL. */
export const CHAT_MODEL = process.env["AI_CHAT_MODEL"] || "openai/gpt-6-astra";
/** Pinned on purpose: stored vectors are 3072-dimensional and the column assumes this model. Changing it (AI_EMBED_MODEL) means re-embedding every document. */
export const EMBED_MODEL = process.env["AI_EMBED_MODEL"] || "google/gemini-embedding-2";

export function getApiKey() {
  const key = process.env["AI_API_KEY"] || process.env["LOVABLE_API_KEY"];
  if (!key) throw new Error("AI is not configured (missing LOVABLE_API_KEY or AI_API_KEY)");
  return key;
}

export function createResponsesProvider(runId?: string) {
  const apiKey = getApiKey();
  const runIdFetch = createLovableAiGatewayRunIdFetch(runId);
  const provider = createOpenAI({
    baseURL: `${GATEWAY_URL}/v1`,
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });
  return { provider, runIdFetch };
}

/** Production defaults stay unchanged; only the offline evaluation supplies another model. */
export function createDocMindCall(options: {
  messages: ModelMessage[];
  instructions?: string;
  abortSignal?: AbortSignal;
  runId?: string | undefined;
  model?: string;
}) {
  const modelId = options.model ?? CHAT_MODEL;
  const { provider, runIdFetch } = createResponsesProvider(options.runId);
  const compatible = modelId.startsWith("google/")
    ? createOpenAICompatible({
        name: "lovable", baseURL: `${GATEWAY_URL}/v1`,
        headers: { "Lovable-API-Key": getApiKey(), "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
        fetch: runIdFetch.fetch,
      })
    : undefined;
  const result = streamText({
    model: compatible ? compatible(modelId) : provider.responses(modelId),
    messages: options.messages,
    ...(options.instructions !== undefined ? { instructions: options.instructions } : {}),
    ...(options.abortSignal ? { abortSignal: options.abortSignal } : {}),
    providerOptions: compatible ? {} : {
      openai: { store: false, forceReasoning: true, reasoningEffort: "low", reasoningSummary: "auto", include: ["reasoning.encrypted_content"] },
    },
  });
  return { result, runIdFetch };
}

export class GatewayError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function postEmbeddings(input: string[], maxAttempts = 4): Promise<Response> {
  const apiKey = getApiKey();
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${GATEWAY_URL}/v1/embeddings`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: EMBED_MODEL, input }),
    });
    const retryable = res.status === 429 || res.status >= 500;
    if (res.ok || !retryable || attempt === maxAttempts) return res;
    await res.body?.cancel();
    const ra = Number(res.headers.get("Retry-After"));
    await new Promise((r) => setTimeout(r, (ra > 0 ? ra * 1000 : 1000 * 2 ** attempt) + Math.random() * 500));
  }
}

/** Embeds texts in bounded batches; vectors aligned by response index. */
export async function embedTexts(texts: string[], batchSize = 32): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const res = await postEmbeddings(batch);
    if (!res.ok) throw new GatewayError(res.status, friendlyAiError(res.status, await res.text()));
    const json = (await res.json()) as { data: { index: number; embedding: number[] }[] };
    const ordered: number[][] = new Array(batch.length);
    for (const item of json.data) ordered[item.index] = item.embedding;
    if (ordered.some((v) => !v?.length)) throw new Error("Missing embedding result");
    out.push(...ordered);
  }
  return out;
}

export function friendlyAiError(status: number, body?: string) {
  if (status === 402) return "AI credits have run out. Add credits in Settings → Plans & credits, then retry.";
  if (status === 429) return "The AI service is busy right now. Please try again in a minute.";
  if (status === 403) return "AI access is blocked for this workspace. A workspace admin needs to check AI settings.";
  if (status === 401) return "AI is not configured correctly.";
  try {
    const m = JSON.parse(body ?? "")?.error?.message ?? JSON.parse(body ?? "")?.message;
    if (m) return String(m);
  } catch {}
  return "The AI service had a problem. Please try again.";
}

export function toBase64(bytes: Uint8Array) {
  let s = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(s);
}

/** ~1500-char chunks with overlap, breaking at whitespace where possible. */
export function chunkText(text: string, size = 1500, overlap = 200): string[] {
  const clean = text.replace(/\s+\n/g, "\n").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const ws = clean.lastIndexOf(" ", end);
      if (ws > start + size * 0.6) end = ws;
    }
    chunks.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks.filter(Boolean);
}
