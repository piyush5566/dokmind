import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CATEGORIES, DAILY_PAGE_LIMIT, MAX_PAGES } from "./docs";

const PAGES_PER_BATCH = 4;

export const processDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { documentId: string }) => {
    if (!/^[0-9a-f-]{36}$/i.test(input?.documentId ?? "")) throw new Error("Invalid document");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: doc, error } = await supabase.from("documents").select("*").eq("id", data.documentId).single();
    if (error || !doc) throw new Error("Document not found");
    if (doc.owner_id !== userId) throw new Error("Only the owner can process this document");
    if (doc.status === "ready") return { status: "ready" as const, processed: doc.processed_pages, total: doc.page_count };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const g = await import("./ai/gateway.server");
    const fail = async (message: string) => {
      await supabaseAdmin.from("documents").update({ status: "failed", error: message, updated_at: new Date().toISOString() }).eq("id", doc.id);
      return { status: "failed" as const, error: message, processed: doc.processed_pages, total: doc.page_count };
    };

    try {
      const { data: file, error: dlErr } = await supabase.storage.from("documents").download(doc.file_path);
      if (dlErr || !file) return await fail("Could not read the uploaded file");
      const bytes = new Uint8Array(await file.arrayBuffer());

      // Work out the next batch of pages to read
      type Unit = { page: number; kind: "pdf" | "image" | "text"; payload: string };
      let units: Unit[] = [];
      let total = doc.page_count ?? 1;

      if (doc.mime_type === "application/pdf") {
        const { PDFDocument } = await import("pdf-lib");
        const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
        total = pdf.getPageCount();
        if (total > MAX_PAGES) return await fail(`This PDF has ${total} pages; the limit is ${MAX_PAGES}.`);
        const from = doc.processed_pages;
        const to = Math.min(from + PAGES_PER_BATCH, total);
        const sub = await PDFDocument.create();
        const pages = await sub.copyPages(pdf, Array.from({ length: to - from }, (_, i) => from + i));
        pages.forEach((p) => sub.addPage(p));
        const subBytes = await sub.save();
        units = [{ page: from + 1, kind: "pdf", payload: g.toBase64(subBytes) }];
        (units[0] as Unit & { count?: number }).count = to - from;
      } else if (doc.mime_type.startsWith("image/")) {
        total = 1;
        units = [{ page: 1, kind: "image", payload: `data:${doc.mime_type};base64,${g.toBase64(bytes)}` }];
      } else {
        const { unzipSync, strFromU8 } = await import("fflate");
        const files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" });
        const xml = files["word/document.xml"];
        if (!xml) return await fail("Could not read this Word document");
        const text = strFromU8(xml)
          .replace(/<\/w:p>/g, "\n")
          .replace(/<w:tab\/>/g, "\t")
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
        const sections = g.chunkText(text, 3000, 0);
        total = Math.max(1, sections.length);
        units = sections.map((s, i) => ({ page: i + 1, kind: "text" as const, payload: s }));
      }

      // Daily processing limit (pages read by AI in the last 24h)
      if (doc.processed_pages === 0) {
        const since = new Date(Date.now() - 86400000).toISOString();
        const { data: recent } = await supabaseAdmin.from("documents").select("page_count").eq("owner_id", userId).gte("created_at", since).neq("id", doc.id);
        const used = (recent ?? []).reduce((s, r) => s + (r.page_count ?? 0), 0);
        if (used + total > DAILY_PAGE_LIMIT) return await fail(`Daily processing limit reached (${DAILY_PAGE_LIMIT} pages). Try again tomorrow.`);
      }
      await supabaseAdmin.from("documents").update({ status: "processing", page_count: total, error: null }).eq("id", doc.id);

      let pageTexts: { page: number; text: string }[] = [];
      let unreadable: number[] = [];
      let meta: { category?: string; expiry_date?: string | null } = {};

      if (units[0]?.kind === "text") {
        pageTexts = units.map((u) => ({ page: u.page, text: u.payload }));
        const r = await readWithAi(g, [{ type: "text", text: pageTexts.map((p) => p.text).join("\n").slice(0, 12000) }], 1, 0, true);
        meta = r.meta;
      } else {
        const u = units[0] as Unit & { count?: number };
        const count = u.count ?? 1;
        const part =
          u.kind === "pdf"
            ? { type: "file" as const, data: u.payload, mediaType: "application/pdf", filename: "pages.pdf" }
            : { type: "image" as const, image: new URL(u.payload) };
        const r = await readWithAi(g, [part], u.page, count, false);
        pageTexts = r.pages;
        unreadable = r.unreadable;
        meta = r.meta;
      }

      // Replace any chunks for these pages (resumable / idempotent)
      const pagesDone = pageTexts.map((p) => p.page);
      if (pagesDone.length) await supabaseAdmin.from("document_chunks").delete().eq("document_id", doc.id).in("page", pagesDone);
      const rows: { page: number; chunk_index: number; content: string }[] = [];
      for (const p of pageTexts) {
        g.chunkText(p.text).forEach((c, i) => rows.push({ page: p.page, chunk_index: i, content: `[${doc.name} · page ${p.page}]\n${c}` }));
      }
      if (rows.length) {
        const vectors = await g.embedTexts(rows.map((r) => r.content));
        const { error: insErr } = await supabaseAdmin.from("document_chunks").insert(
          rows.map((r, i) => ({ ...r, document_id: doc.id, owner_id: doc.owner_id, embedding: JSON.stringify(vectors[i]) })),
        );
        if (insErr) throw new Error("Could not save extracted text");
      }

      const processed = units[0]?.kind === "pdf" ? doc.processed_pages + ((units[0] as { count?: number }).count ?? 1) : total;
      const done = processed >= total;
      const validCat = meta.category && (CATEGORIES as readonly string[]).includes(meta.category) ? meta.category : null;
      const validExp = meta.expiry_date && /^\d{4}-\d{2}-\d{2}$/.test(meta.expiry_date) ? meta.expiry_date : null;
      await supabaseAdmin
        .from("documents")
        .update({
          processed_pages: processed,
          status: done ? "ready" : "processing",
          unreadable_pages: Array.from(new Set([...(doc.unreadable_pages ?? []), ...unreadable])),
          ...(validCat && !doc.suggested_category ? { suggested_category: validCat } : {}),
          ...(validExp && !doc.suggested_expiry ? { suggested_expiry: validExp } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("id", doc.id);
      return { status: done ? ("ready" as const) : ("processing" as const), processed, total };
    } catch (e) {
      const msg = e instanceof g.GatewayError ? e.message : e instanceof Error ? e.message : "Processing failed";
      console.error("processDocument failed", doc.id, e instanceof Error ? e.name : "");
      return await fail(msg);
    }
  });

type Gateway = typeof import("./ai/gateway.server");

async function readWithAi(
  g: Gateway,
  parts: Array<{ type: "text"; text: string } | { type: "file"; data: string; mediaType: string; filename: string } | { type: "image"; image: URL }>,
  firstPage: number,
  count: number,
  metaOnly: boolean,
) {
  const { streamText } = await import("ai");
  const { provider } = g.createResponsesProvider();
  const instructions = metaOnly
    ? `You classify personal documents. Reply with ONLY a line "===META===" followed by JSON {"category": one of ${JSON.stringify(CATEGORIES)}, "expiry_date": "YYYY-MM-DD" or null}. expiry_date is the document's expiry/valid-until/renewal date if clearly stated.`
    : `You transcribe personal documents exactly. The attached file contains ${Math.max(count, 1)} page(s), numbered starting at ${firstPage}.
For each page output "===PAGE n===" on its own line, then the full text of that page in its original language and script (do not translate). Preserve numbers, names, dates and IDs exactly. Describe tables as plain lines.
If a page is unreadable, output "===PAGE n===" then "[UNREADABLE]".
After all pages output "===META===" then JSON {"category": one of ${JSON.stringify(CATEGORIES)}, "expiry_date": "YYYY-MM-DD" or null}.`;
  const result = streamText({
    model: provider.responses(g.CHAT_MODEL),
    instructions,
    messages: [{ role: "user", content: [...parts, { type: "text", text: metaOnly ? "Classify this document." : "Transcribe now." }] as never }],
    providerOptions: { openai: { store: false, forceReasoning: true, reasoningEffort: "low", reasoningSummary: "auto", include: ["reasoning.encrypted_content"] } },
  });
  let text: string;
  try {
    text = await result.text;
  } catch (e) {
    const status = (e as { statusCode?: number })?.statusCode ?? 500;
    throw new g.GatewayError(status, g.friendlyAiError(status, (e as { responseBody?: string })?.responseBody));
  }
  const [body = "", metaRaw = ""] = text.split("===META===");
  let meta: { category?: string; expiry_date?: string | null } = {};
  try {
    meta = JSON.parse(metaRaw.trim().replace(/^```(json)?|```$/g, "").trim());
  } catch {}
  const pages: { page: number; text: string }[] = [];
  const unreadable: number[] = [];
  for (const m of body.matchAll(/===PAGE (\d+)===\s*([\s\S]*?)(?====PAGE \d+===|$)/g)) {
    const page = Number(m[1]);
    const t = (m[2] ?? "").trim();
    if (!t || t.includes("[UNREADABLE]")) unreadable.push(page);
    if (t && !t.startsWith("[UNREADABLE]")) pages.push({ page, text: t });
  }
  if (!metaOnly && pages.length === 0 && body.trim() && !unreadable.length) pages.push({ page: firstPage, text: body.trim() });
  return { pages, unreadable, meta };
}

export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = context.userId;
    const { data: docs } = await supabaseAdmin.from("documents").select("file_path").eq("owner_id", uid);
    const paths = (docs ?? []).map((d) => d.file_path);
    for (let i = 0; i < paths.length; i += 100) await supabaseAdmin.storage.from("documents").remove(paths.slice(i, i + 100));
    await supabaseAdmin.from("documents").delete().eq("owner_id", uid);
    await supabaseAdmin.from("chat_sessions").delete().eq("user_id", uid);
    await supabaseAdmin.from("reminders").delete().eq("user_id", uid);
    await supabaseAdmin.from("family_members").delete().or(`owner_id.eq.${uid},member_id.eq.${uid}`);
    await supabaseAdmin.from("category_shares").delete().eq("owner_id", uid);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(uid);
    if (error) throw new Error("Could not delete account");
    return { ok: true };
  });
