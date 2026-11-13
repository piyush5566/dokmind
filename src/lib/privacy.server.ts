import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { redactMessage, type Citation } from "./docs";

type Row = { id: string; user_id: string; message: { metadata?: { citations?: Citation[] } } & Record<string, unknown> };

async function messagesCiting(docId: string): Promise<Row[]> {
  const { data } = await supabaseAdmin
    .from("messages")
    .select("id,user_id,message")
    .filter("message->metadata->citations", "cs", JSON.stringify([{ documentId: docId }]))
    .limit(1000);
  return (data ?? []) as unknown as Row[];
}

/** Redacts saved answers that cite documents the message's user can no longer access (or all, when revokeAll). */
export async function redactChats(rows: Row[], opts: { revokeAll?: Set<string> } = {}) {
  const cache = new Map<string, boolean>();
  const canAccess = async (uid: string, doc: string) => {
    if (opts.revokeAll?.has(doc)) return false;
    const k = `${uid}:${doc}`;
    if (!cache.has(k)) {
      const { data } = await supabaseAdmin.rpc("can_access_document", { _uid: uid, _doc: doc });
      cache.set(k, !!data);
    }
    return cache.get(k)!;
  };
  const seen = new Set<string>();
  let redacted = 0;
  for (const r of rows) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const lost = new Set<string>();
    for (const c of r.message.metadata?.citations ?? []) if (!(await canAccess(r.user_id, c.documentId))) lost.add(c.documentId);
    const next = lost.size ? redactMessage(r.message, lost) : null;
    if (next) { await supabaseAdmin.from("messages").update({ message: next as never }).eq("id", r.id); redacted++; }
  }
  return redacted;
}

export async function redactForDocuments(docIds: string[], revokeAll = false) {
  const rows: Row[] = [];
  for (const id of docIds) rows.push(...(await messagesCiting(id)));
  return redactChats(rows, revokeAll ? { revokeAll: new Set(docIds) } : {});
}

/** Re-checks every saved answer touching this user's documents or written for this user. */
export async function syncChatsFor(uid: string) {
  const { data: own } = await supabaseAdmin.from("documents").select("id").eq("owner_id", uid);
  const rows: Row[] = [];
  for (const d of own ?? []) rows.push(...(await messagesCiting(d.id)));
  const { data: mine } = await supabaseAdmin.from("messages").select("id,user_id,message").eq("user_id", uid).eq("role", "assistant").limit(2000);
  rows.push(...((mine ?? []) as unknown as Row[]));
  return redactChats(rows);
}

/** Deletes records first, then files (including leftovers in the folder), then cleans chats. */
export async function deleteDocuments(uid: string, docs: Array<{ id: string; file_path: string }>) {
  if (!docs.length) return;
  const ids = docs.map((d) => d.id);
  const { error } = await supabaseAdmin.from("documents").delete().in("id", ids).eq("owner_id", uid);
  if (error) throw new Error("Could not delete the document");
  for (const d of docs) {
    const folder = `${uid}/${d.id}`;
    const { data: files } = await supabaseAdmin.storage.from("documents").list(folder);
    const paths = [d.file_path, ...(files ?? []).map((f) => `${folder}/${f.name}`)];
    const { error: rmErr } = await supabaseAdmin.storage.from("documents").remove([...new Set(paths)]);
    if (rmErr) console.error("file removal failed", d.id);
  }
  await redactForDocuments(ids, true);
}
