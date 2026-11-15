import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { LocalChunk } from "./retrieval";
import type { Citation } from "../docs";

export type LocalDoc = {
  id: string; name: string; mime: string; size: number; category: string; expiry: string | null; notes: string;
  createdAt: string; status: "processing" | "ready" | "failed"; error?: string | undefined; pages: number; embedModel?: string | undefined;
};
export type LocalMsg = { id: string; sessionId: string; role: "user" | "assistant"; text: string; citations: Citation[]; createdAt: string; ai?: "local" | "cloud" };
export type LocalSession = { id: string; title: string; updatedAt: string };

interface Schema extends DBSchema {
  docs: { key: string; value: LocalDoc };
  files: { key: string; value: { id: string; blob: Blob } };
  chunks: { key: string; value: LocalChunk; indexes: { byDoc: string } };
  sessions: { key: string; value: LocalSession };
  messages: { key: string; value: LocalMsg; indexes: { bySession: string } };
}

let dbp: Promise<IDBPDatabase<Schema>> | null = null;
export function db() {
  dbp ??= openDB<Schema>("docmind-local", 1, {
    upgrade(d) {
      d.createObjectStore("docs", { keyPath: "id" });
      d.createObjectStore("files", { keyPath: "id" });
      d.createObjectStore("chunks", { keyPath: "id" }).createIndex("byDoc", "documentId");
      d.createObjectStore("sessions", { keyPath: "id" });
      d.createObjectStore("messages", { keyPath: "id" }).createIndex("bySession", "sessionId");
    },
  });
  return dbp;
}

export async function listDocs() {
  return (await (await db()).getAll("docs")).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function deleteDoc(id: string) {
  const d = await db();
  const tx = d.transaction(["docs", "files", "chunks"], "readwrite");
  await tx.objectStore("docs").delete(id);
  await tx.objectStore("files").delete(id);
  for (const k of await tx.objectStore("chunks").index("byDoc").getAllKeys(id)) await tx.objectStore("chunks").delete(k);
  await tx.done;
  // Saved answers quoting this document are replaced with a note.
  for (const m of await d.getAll("messages")) {
    if (m.citations.some((c) => c.documentId === id)) await d.put("messages", { ...m, text: "This answer used a document that was deleted, so it was removed.", citations: [] });
  }
}

/** Ask the browser not to evict local data. */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return false;
  return (await navigator.storage.persisted()) || navigator.storage.persist();
}

const STORES = ["docs", "files", "chunks", "sessions", "messages"] as const;
export async function exportAll(): Promise<Uint8Array> {
  const d = await db();
  const out: Record<string, unknown[]> = {};
  for (const s of STORES) out[s] = await d.getAll(s);
  out["files"] = await Promise.all((out["files"] as { id: string; blob: Blob }[]).map(async (f) => ({ id: f.id, type: f.blob.type, b64: await blobToB64(f.blob) })));
  return new TextEncoder().encode(JSON.stringify({ v: 1, ...out }));
}
export async function importAll(bytes: Uint8Array) {
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data.v !== 1) throw new Error("Unsupported backup version");
  const d = await db();
  for (const s of STORES) {
    for (const row of data[s] ?? []) {
      if (s === "files") await d.put("files", { id: row.id, blob: new Blob([Uint8Array.from(atob(row.b64), (c) => c.charCodeAt(0))], { type: row.type }) });
      else await d.put(s, row as never);
    }
  }
}
async function blobToB64(b: Blob) {
  const u = new Uint8Array(await b.arrayBuffer());
  let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
