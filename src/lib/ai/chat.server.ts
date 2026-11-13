import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  type UIMessage,
} from "ai";
import { createUserClient } from "../supabase-user.server";
import { CHAT_MODEL, createResponsesProvider, embedTexts, friendlyAiError } from "./gateway.server";
import { getLovableAiGatewayRunId, withLovableAiGatewayRunIdHeader } from "./run-id.ts";
import { detectCategories, mentionsExpiry, validCitationNumbers, type Citation } from "../docs";

const SIM_THRESHOLD = 0.35;

function textOf(m: UIMessage) {
  return m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

export async function handleChat(request: Request): Promise<Response> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const supabase = createUserClient(token);
  const { data: userData, error: authErr } = await supabase.auth.getUser(token);
  if (authErr || !userData.user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const userId = userData.user.id;

  const body = (await request.json()) as { message?: UIMessage; sessionId: string };
  const incoming = body.message;
  if (!incoming || incoming.role !== "user" || !Array.isArray(incoming.parts) || typeof body.sessionId !== "string") return Response.json({ error: "Bad request" }, { status: 400 });
  // Only text from the browser is trusted; history is rebuilt from saved messages.
  const last: UIMessage = { id: String(incoming.id).slice(0, 100), role: "user", parts: [{ type: "text", text: textOf(incoming).slice(0, 4000) }] };
  const question = textOf(last);

  const { data: session } = await supabase.from("chat_sessions").select("id,title").eq("id", body.sessionId).eq("user_id", userId).maybeSingle();
  if (!session) return Response.json({ error: "Conversation not found" }, { status: 404 });
  const { data: saved } = await supabase.from("messages").select("ui_id,message").eq("session_id", session.id).order("created_at", { ascending: false }).limit(20);
  const history = ((saved ?? []).reverse().map((r) => r.message as unknown as UIMessage)).filter((m) => m.id !== last.id);
  const messages: UIMessage[] = [...history.slice(-19), last];

  // Persist the user's message
  const { data: existing } = await supabase.from("messages").select("id").eq("session_id", session.id).eq("ui_id", last.id).maybeSingle();
  if (!existing) {
    const { error } = await supabase.from("messages").insert({ session_id: session.id, user_id: userId, ui_id: last.id, role: "user", message: last as never });
    if (error) return Response.json({ error: "Could not save your message" }, { status: 500 });
  }
  const isFirst = session.title === "New conversation";
  await supabase
    .from("chat_sessions")
    .update({ updated_at: new Date().toISOString(), ...(isFirst ? { title: question.slice(0, 60) } : {}) })
    .eq("id", session.id);

  // Retrieval: hybrid passage search + document details for filter-style questions
  const recentUser = messages.filter((m) => m.role === "user").slice(-3).map(textOf).join("\n");
  const cats = detectCategories(question);
  let passages: Array<{ id: string; document_id: string; document_name: string; category: string; page: number; content: string; similarity: number }> = [];
  try {
    const [qv] = await embedTexts([recentUser.slice(-6000)]);
    const { data, error } = await supabase.rpc("match_chunks", { query_embedding: JSON.stringify(qv), query_text: question, match_count: 8 });
    if (error) throw error;
    passages = (data ?? []) as typeof passages;
    // Defense in depth: keep only passages from documents this user may access.
    const { data: allowed } = await supabase.rpc("accessible_document_ids", { _uid: userId });
    const ok = new Set(((allowed ?? []) as unknown as Array<string | { accessible_document_ids: string }>).map((x) => (typeof x === "string" ? x : x.accessible_document_ids)));
    passages = passages.filter((p) => ok.has(p.document_id));
  } catch (e) {
    const status = (e as { status?: number })?.status ?? 500;
    return Response.json({ error: e instanceof Error && "status" in e ? e.message : friendlyAiError(status) }, { status: status >= 400 ? status : 500 });
  }
  const relevant = passages.filter((p) => p.similarity >= SIM_THRESHOLD || p.similarity === 0);

  const { data: docs } = await supabase
    .from("documents")
    .select("id,name,category,expiry_date,created_at,owner_id,notes,status")
    .order("created_at", { ascending: false })
    .limit(200);
  const wantExpiry = mentionsExpiry(question);
  const detailDocs = (docs ?? []).filter((d) => cats.includes(d.category as never) || (wantExpiry && d.expiry_date)).slice(0, 8);

  const citations: Citation[] = [];
  const sourceBlocks: string[] = [];
  for (const p of relevant) {
    const n = citations.length + 1;
    citations.push({ n, kind: "passage", documentId: p.document_id, documentName: p.document_name, category: p.category, page: p.page, snippet: p.content.replace(/^\[[^\]]*\]\n/, "").slice(0, 280) });
    sourceBlocks.push(`[${n}] Document: "${p.document_name}" (${p.category}), page ${p.page}\n${p.content.replace(/^\[[^\]]*\]\n/, "")}`);
  }
  for (const d of detailDocs) {
    const n = citations.length + 1;
    const info = `Category: ${d.category}; Uploaded: ${d.created_at.slice(0, 10)}; Expiry date: ${d.expiry_date ?? "not set"}${d.notes ? `; Notes: ${d.notes}` : ""}`;
    citations.push({ n, kind: "details", documentId: d.id, documentName: d.name, category: d.category, page: null, snippet: info });
    sourceBlocks.push(`[${n}] Document details for "${d.name}": ${info}`);
  }

  const saveAssistant = async (msg: UIMessage) => {
    const { error } = await supabase.from("messages").insert({ session_id: session.id, user_id: userId, ui_id: msg.id, role: "assistant", message: msg as never });
    if (error) console.error("save assistant message failed", error.code);
  };

  // Nothing relevant found: answer honestly without calling the model
  if (citations.length === 0) {
    const noDocs = !docs || docs.length === 0;
    const text = noDocs
      ? "You haven't uploaded any documents yet, so I have nothing to answer from. Upload a document and ask again."
      : "I couldn't find this in your documents. Try rephrasing, or check that the relevant document has finished processing.";
    const stream = createUIMessageStream({
      originalMessages: messages,
      execute: ({ writer }) => {
        writer.write({ type: "start", messageMetadata: { citations: [] } });
        writer.write({ type: "text-start", id: "t" });
        writer.write({ type: "text-delta", id: "t", delta: text });
        writer.write({ type: "text-end", id: "t" });
        writer.write({ type: "finish" });
      },
      onFinish: async ({ responseMessage }) => saveAssistant(responseMessage),
    });
    return createUIMessageStreamResponse({ stream });
  }

  const today = new Date().toISOString().slice(0, 10);
  const instructions = `You are DocMind, a careful assistant that answers ONLY from the user's own documents provided below as numbered sources. Today is ${today}.
Rules:
- Use only facts in the sources. If the sources don't contain the answer, say you couldn't find it in their documents. Never guess or use outside knowledge for facts about the user.
- Cite every factual sentence with the source number in square brackets, e.g. [1] or [2][3]. Only use numbers listed below.
- Be concise and clear. Use short paragraphs or bullet lists. Quote IDs, policy numbers and dates exactly.
- For expiry questions, state the date and how long from today.

SOURCES:
${sourceBlocks.join("\n\n")}`;

  const { provider, runIdFetch } = createResponsesProvider(getLovableAiGatewayRunId(request));
  const result = streamText({
    model: provider.responses(CHAT_MODEL),
    instructions,
    messages: await convertToModelMessages(messages.map((m) => ({ ...m, parts: m.parts.filter((p) => p.type === "text") }))),
    abortSignal: request.signal,
    providerOptions: {
      openai: { store: false, forceReasoning: true, reasoningEffort: "low", reasoningSummary: "auto", include: ["reasoning.encrypted_content"] },
    },
  });

  const available = citations.map((c) => c.n);
  const response = result.toUIMessageStreamResponse({
    originalMessages: messages,
    sendReasoning: false,
    messageMetadata: ({ part }) => (part.type === "start" ? { citations } : undefined),
    onFinish: async ({ responseMessage }) => {
      const used = validCitationNumbers(textOf(responseMessage), available);
      const msg = { ...responseMessage, metadata: { citations: citations.filter((c) => used.includes(c.n)) } };
      await saveAssistant(msg);
    },
    onError: (error) => {
      const status = (error as { statusCode?: number })?.statusCode ?? 500;
      return friendlyAiError(status, (error as { responseBody?: string })?.responseBody);
    },
  });
  return withLovableAiGatewayRunIdHeader(response, runIdFetch);
}
