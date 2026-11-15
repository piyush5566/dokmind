/** Copies a DocMind Cloud document onto this device (Local edition). The caller supplies the file. */
import { ldb, type LocalDoc } from "./db";
import { processLocal } from "./extract";

export async function copyToDevice(meta: { name: string; mime: string; category: string; expiry: string | null; notes: string | null }, blob: Blob, onProgress: (m: string) => void) {
  const doc: LocalDoc = { id: crypto.randomUUID(), name: meta.name, mime: meta.mime, size: blob.size, category: meta.category, expiry: meta.expiry, notes: meta.notes ?? "", createdAt: new Date().toISOString(), status: "processing", pages: 0 };
  await ldb.put("files", { id: doc.id, blob });
  await ldb.put("docs", doc);
  await processLocal(doc, blob, onProgress);
  return doc.id;
}
