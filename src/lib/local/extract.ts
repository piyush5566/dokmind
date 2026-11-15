import { chunkText } from "./retrieval";
import { db, type LocalDoc } from "./db";
import { embedLocal, getAiSettings, visionTranscribe } from "./ai";
import { MAX_PAGES } from "../docs";

async function pdfPages(file: Blob, onPage: (n: number, total: number) => void) {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  if (pdf.numPages > MAX_PAGES) throw new Error(`This PDF has ${pdf.numPages} pages; the limit is ${MAX_PAGES}.`);
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    onPage(i, pdf.numPages);
    const page = await pdf.getPage(i);
    const tc = await page.getTextContent();
    let text = tc.items.map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : "")).join("").trim();
    if (text.length < 20) {
      const vp = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas"); canvas.width = vp.width; canvas.height = vp.height;
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
      text = await visionTranscribe(canvas.toDataURL("image/jpeg", 0.85));
    }
    pages.push(text);
  }
  return pages;
}

async function docxText(file: Blob) {
  const { unzipSync, strFromU8 } = await import("fflate");
  const xml = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name === "word/document.xml" })["word/document.xml"];
  if (!xml) throw new Error("Could not read this Word document");
  return strFromU8(xml).replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

const toDataUrl = (b: Blob) => new Promise<string>((r, j) => { const f = new FileReader(); f.onload = () => r(f.result as string); f.onerror = j; f.readAsDataURL(b); });

/** Reads, chunks and embeds a local document entirely on this device. */
export async function processLocal(doc: LocalDoc, file: Blob, onProgress: (msg: string) => void) {
  const d = await db();
  try {
    let pages: string[];
    if (doc.mime === "application/pdf") pages = await pdfPages(file, (n, t) => onProgress(`Reading page ${n} of ${t}`));
    else if (doc.mime.startsWith("image/")) { onProgress("Reading image"); pages = [await visionTranscribe(await toDataUrl(file))]; }
    else pages = chunkText(await docxText(file), 3000, 0);
    const pieces = pages.flatMap((t, i) => chunkText(t).map((c) => ({ page: i + 1, content: c })));
    if (!pieces.length) throw new Error("No readable text found");
    onProgress("Building search data");
    const s = getAiSettings();
    // If the search model is unavailable, keep keyword search working and re-read later for vectors.
    let vecs: (number[] | undefined)[] = [];
    let embedModel: string | undefined = s.embedModel;
    try { vecs = await embedLocal(pieces.map((p) => `[${doc.name}, page ${p.page}]\n${p.content}`), s); } catch { embedModel = undefined; }
    const tx = d.transaction("chunks", "readwrite");
    for (const k of await tx.store.index("byDoc").getAllKeys(doc.id)) await tx.store.delete(k);
    for (const [i, p] of pieces.entries()) await tx.store.put({ id: `${doc.id}:${i}`, documentId: doc.id, page: p.page, content: p.content, embedding: vecs[i] });
    await tx.done;
    await d.put("docs", { ...doc, status: "ready", pages: pages.length, embedModel, error: embedModel ? undefined : "Search model unavailable — keyword search only. Re-read after setting up your AI." });
  } catch (e) {
    await d.put("docs", { ...doc, status: "failed", error: e instanceof Error ? e.message : "Processing failed" });
  }
}
