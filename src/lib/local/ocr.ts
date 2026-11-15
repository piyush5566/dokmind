/** Built-in on-device OCR (Tesseract). The page image never leaves the device. The desktop app bundles the engine and English data; the web version downloads them once. */
import { DESKTOP } from "../edition";

export async function ocrImage(image: string, langs = "eng") {
  const { createWorker } = await import("tesseract.js");
  const base = new URL("./tesseract/", location.href).href;
  const opts = DESKTOP ? { workerPath: base + "worker.min.js", corePath: base, langPath: base, workerBlobURL: false } : {};
  const w = await createWorker(langs.replace(/[^a-z_+]/gi, "") || "eng", undefined, opts);
  try { return (await w.recognize(image)).data.text.trim(); } finally { await w.terminate(); }
}
