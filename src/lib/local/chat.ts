import { ldb, listDocs, type LocalMsg } from "./db";
import { embedAny, embedId, getAiSettings, chatAny } from "./ai";
import { searchChunks } from "./retrieval";
import { snippetAround } from "./text";
import { detectCategories, mentionsExpiry, validCitationNumbers, type Citation } from "../docs";
import { APP_NAME } from "../edition";

const uid = () => crypto.randomUUID();

export async function askLocal(sessionId: string, question: string, onDelta: (t: string, cites: Citation[]) => void, signal?: AbortSignal): Promise<LocalMsg> {
  const s = getAiSettings();
  const now = () => new Date().toISOString();
  const userMsg: LocalMsg = { id: uid(), sessionId, role: "user", text: question.slice(0, 4000), citations: [], createdAt: now() };
  await ldb.put("messages", userMsg);
  const sess = await ldb.get("sessions", sessionId);
  await ldb.put("sessions", { id: sessionId, title: sess && sess.title !== "New conversation" ? sess.title : question.slice(0, 60), updatedAt: now() });

  const history = (await ldb.messagesOf(sessionId)).slice(-20);
  const all = await listDocs();
  // Documents marked "Keep local only" are never sent to Cloud AI.
  const docs = s.chatWith === "cloud" ? all.filter((x) => !x.localOnly) : all;
  const hidden = all.length - docs.length;
  const docMap = new Map(docs.map((x) => [x.id, x]));
  // Only use vectors built by the current embedding model; others fall back to keyword search.
  const chunks = (await ldb.getAll("chunks")).filter((c) => docMap.has(c.documentId)).map((c) => (docMap.get(c.documentId)?.embedModel === embedId(s) ? c : { ...c, embedding: undefined }));
  // Vector query: the current question, plus a little prior context so follow-ups like "and the second one?" still resolve.
  // Embedding the last three turns instead let old topics outvote the question being asked.
  const prior = history.filter((m) => m.role === "user").map((m) => m.text);
  if (prior[prior.length - 1] === question.slice(0, 4000)) prior.pop();
  const context = prior.slice(-2).join("\n").slice(-400);
  const vectorQuery = (context ? `${context}\n${question}` : question).slice(-1200);
  let qv: number[] | null = null;
  if (chunks.some((c) => c.embedding)) qv = (await embedAny([vectorQuery], s))[0] ?? null;
  const hits = searchChunks(question, qv, chunks);

  const cats = detectCategories(question);
  const wantExpiry = mentionsExpiry(question);
  const detail = docs.filter((x) => cats.includes(x.category as never) || (wantExpiry && x.expiry)).slice(0, 8);
  const citations: Citation[] = [];
  const blocks: string[] = [];
  for (const h of hits) {
    const doc = docMap.get(h.documentId); if (!doc) continue;
    const n = citations.length + 1;
    citations.push({ n, kind: "passage", documentId: doc.id, documentName: doc.name, category: doc.category, page: h.page, snippet: snippetAround(h.content, question) });
    blocks.push(`[${n}] Document: "${doc.name}" (${doc.category}), page ${h.page}\n${h.content}`);
  }
  for (const x of detail) {
    const n = citations.length + 1;
    const info = `Category: ${x.category}; Added: ${x.createdAt.slice(0, 10)}; Expiry date: ${x.expiry ?? "not set"}${x.notes ? `; Notes: ${x.notes}` : ""}`;
    citations.push({ n, kind: "details", documentId: x.id, documentName: x.name, category: x.category, page: null, snippet: info });
    blocks.push(`[${n}] Document details for "${x.name}": ${info}`);
  }

  let text = "";
  if (!citations.length) {
    text = docs.length ? "I couldn't find this in your documents. Try rephrasing, or check that the document finished processing." : all.length ? "" : "You haven't added any documents on this device yet.";
    if (hidden) text = (text ? text + " " : "") + `${hidden} document(s) marked "Keep local only" were not searched because Answering questions is set to ${APP_NAME} Cloud AI.`;
    onDelta(text, []);
  } else {
    const system = `You are ${APP_NAME}, a careful assistant that answers ONLY from the user's own documents provided below as numbered sources. Today is ${new Date().toISOString().slice(0, 10)}.
Rules:
- Use only facts in the sources. If they don't contain the answer, say you couldn't find it in their documents. Never guess.
- Cite every factual sentence with the source number in square brackets, e.g. [1]. Only use numbers listed below.
- Be concise. Quote IDs, policy numbers and dates exactly. For expiry questions, state the date and how long from today.

SOURCES:
${blocks.join("\n\n")}`;
    const msgs = [{ role: "system", content: system }, ...history.map((m) => ({ role: m.role, content: m.text }))];
    for await (const t of chatAny(msgs, signal, s)) { text += t; onDelta(text, citations); }
  }
  const used = validCitationNumbers(text, citations.map((c) => c.n));
  const msg: LocalMsg = { id: uid(), sessionId, role: "assistant", text, citations: citations.filter((c) => used.includes(c.n)), createdAt: now(), ai: citations.length ? s.chatWith : "local" };
  await ldb.put("messages", msg);
  return msg;
}
