import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { LocalChunk } from "./retrieval";
import type { Citation } from "../docs";
import { createLock, currentKey, lockEnabled, removeLock, seal, unseal } from "./vault";

export type LocalDoc = {
  id: string; name: string; mime: string; size: number; category: string; expiry: string | null; notes: string;
  createdAt: string; status: "processing" | "ready" | "failed"; error?: string | undefined; pages: number; embedModel?: string | undefined;
  /** Never sent to any cloud step, even when a step is set to Cloud AI. */
  localOnly?: boolean | undefined;
};
export type LocalMsg = { id: string; sessionId: string; role: "user" | "assistant"; text: string; citations: Citation[]; createdAt: string; ai?: "local" | "cloud" };
export type LocalSession = { id: string; title: string; updatedAt: string };
export type LocalFile = { id: string; blob: Blob };

interface Schema extends DBSchema {
  docs: { key: string; value: LocalDoc };
  files: { key: string; value: LocalFile };
  chunks: { key: string; value: LocalChunk; indexes: { byDoc: string } };
  sessions: { key: string; value: LocalSession };
  messages: { key: string; value: LocalMsg; indexes: { bySession: string } };
}
export const STORES = ["docs", "files", "chunks", "sessions", "messages"] as const;
export type StoreName = (typeof STORES)[number];
type V<S extends StoreName> = Schema[S]["value"];
const INDEX_FIELD: Partial<Record<StoreName, "documentId" | "sessionId">> = { chunks: "documentId", messages: "sessionId" };

let dbp: Promise<IDBPDatabase<Schema>> | null = null;
function raw() {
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

type Sealed = { id: string; __s: { iv: Uint8Array; ct: ArrayBuffer }; __t?: string; documentId?: string; sessionId?: string };
async function sealRow<S extends StoreName>(s: S, row: V<S>): Promise<unknown> {
  if (!lockEnabled()) return row;
  const k = currentKey();
  if (s === "files") { const f = row as LocalFile; return { id: f.id, __t: f.blob.type, __s: await seal(new Uint8Array(await f.blob.arrayBuffer()), k) }; }
  const out: Sealed = { id: (row as { id: string }).id, __s: await seal(new TextEncoder().encode(JSON.stringify(row)), k) };
  const f = INDEX_FIELD[s]; if (f) (out as Record<string, unknown>)[f] = (row as Record<string, string>)[f];
  return out;
}
async function openRow<T>(row: unknown): Promise<T> {
  const r = row as Sealed | undefined;
  if (!r || !r.__s) return row as T;
  const pt = await unseal(r.__s);
  if (r.__t !== undefined) return { id: r.id, blob: new Blob([pt as BlobPart], { type: r.__t }) } as T;
  return JSON.parse(new TextDecoder().decode(pt)) as T;
}

/** All reads/writes go through here so the optional lock encrypts everything transparently. */
export const ldb = {
  async get<S extends StoreName>(s: S, id: string) { return openRow<V<S> | undefined>(await (await raw()).get(s, id)); },
  async getAll<S extends StoreName>(s: S) { return Promise.all((await (await raw()).getAll(s)).map((r) => openRow<V<S>>(r))); },
  async put<S extends StoreName>(s: S, row: V<S>) { await (await raw()).put(s, (await sealRow(s, row)) as never); },
  async del(s: StoreName, id: string) { await (await raw()).delete(s, id); },
  async clear(s: StoreName) { await (await raw()).clear(s); },
  async chunksOf(docId: string) { return Promise.all((await (await raw()).getAllFromIndex("chunks", "byDoc", docId)).map((r) => openRow<LocalChunk>(r))); },
  async chunkKeysOf(docId: string) { return (await raw()).getAllKeysFromIndex("chunks", "byDoc", docId); },
  async messagesOf(sid: string) { return (await Promise.all((await (await raw()).getAllFromIndex("messages", "bySession", sid)).map((r) => openRow<LocalMsg>(r)))).sort((a, b) => a.createdAt.localeCompare(b.createdAt)); },
  async messageKeysOf(sid: string) { return (await raw()).getAllKeysFromIndex("messages", "bySession", sid); },
};

export async function listDocs() {
  return (await ldb.getAll("docs")).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function deleteDoc(id: string) {
  await ldb.del("docs", id);
  await ldb.del("files", id);
  for (const k of await ldb.chunkKeysOf(id)) await ldb.del("chunks", k);
  // Saved answers quoting this document are replaced with a note.
  for (const m of await ldb.getAll("messages")) {
    if (m.citations.some((c) => c.documentId === id)) await ldb.put("messages", { ...m, text: "This answer used a document that was deleted, so it was removed.", citations: [] });
  }
}
export async function wipeAll() { for (const s of STORES) await ldb.clear(s); }

/** Ask the browser not to evict local data. */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return false;
  return (await navigator.storage.persisted()) || navigator.storage.persist();
}

async function snapshot() {
  const out = {} as { [S in StoreName]: V<S>[] };
  for (const s of STORES) (out as Record<string, unknown>)[s] = await ldb.getAll(s);
  return out;
}
async function rewrite(data: Awaited<ReturnType<typeof snapshot>>) {
  for (const s of STORES) for (const row of data[s]) await ldb.put(s, row as never);
}
/** Turns on the lock and re-saves every item encrypted. */
export async function enableLock(pass: string) {
  const data = await snapshot();
  await createLock(pass);
  await rewrite(data);
}
/** Turns off the lock (must be unlocked) and re-saves every item unencrypted. */
export async function disableLock() {
  const data = await snapshot();
  removeLock();
  await rewrite(data);
}

export async function exportAll(): Promise<Uint8Array> {
  const data = await snapshot();
  const files = await Promise.all(data.files.map(async (f) => ({ id: f.id, type: f.blob.type, b64: await blobToB64(f.blob) })));
  return new TextEncoder().encode(JSON.stringify({ v: 1, ...data, files }));
}
export async function importAll(bytes: Uint8Array) {
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (data.v !== 1) throw new Error("Unsupported backup version");
  for (const s of STORES) {
    for (const row of data[s] ?? []) {
      if (s === "files") await ldb.put("files", { id: row.id, blob: new Blob([Uint8Array.from(atob(row.b64), (c) => c.charCodeAt(0))], { type: row.type }) });
      else await ldb.put(s, row as never);
    }
  }
}
async function blobToB64(b: Blob) {
  const u = new Uint8Array(await b.arrayBuffer());
  let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
