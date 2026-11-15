/** Built-in on-device OCR (Tesseract). The page image never leaves the device; only the OCR engine and language data are downloaded once. */
export async function ocrImage(image: string, langs = "eng") {
  const { createWorker } = await import("tesseract.js");
  const w = await createWorker(langs.replace(/[^a-z_+]/gi, "") || "eng");
  try { return (await w.recognize(image)).data.text.trim(); } finally { await w.terminate(); }
}
