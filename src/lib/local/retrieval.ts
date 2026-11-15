/** Pure on-device retrieval: vector cosine + BM25 keyword score merged by reciprocal-rank fusion. */
export type LocalChunk = { id: string; documentId: string; page: number; content: string; embedding?: number[] | undefined };

export function chunkText(text: string, size = 1500, overlap = 200): string[] {
  const clean = text.replace(/\s+\n/g, "\n").trim();
  if (!clean) return [];
  const out: string[] = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + size, clean.length);
    if (end < clean.length) {
      const ws = clean.lastIndexOf(" ", end);
      if (ws > start + size * 0.6) end = ws;
    }
    out.push(clean.slice(start, end).trim());
    if (end >= clean.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return out.filter(Boolean);
}

export function cosine(a: number[], b: number[]) {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i]! * b[i]!; na += a[i]! ** 2; nb += b[i]! ** 2; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export const tokenize = (s: string) => s.toLowerCase().normalize("NFKD").match(/[\p{L}\p{N}]+/gu) ?? [];

export function bm25Scores(query: string, chunks: LocalChunk[], k1 = 1.2, b = 0.75) {
  const q = [...new Set(tokenize(query))].filter((t) => t.length > 1);
  const docs = chunks.map((c) => tokenize(c.content));
  const avg = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let s = 0;
    for (const t of q) {
      const f = tf.get(t); if (!f) continue;
      const n = df.get(t) ?? 0;
      const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
      s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / (avg || 1)));
    }
    return s;
  });
}

/** Reciprocal-rank fusion over ranked id lists. */
export function rrf(lists: string[][], k = 60) {
  const score = new Map<string, number>();
  for (const l of lists) l.forEach((id, i) => score.set(id, (score.get(id) ?? 0) + 1 / (k + i + 1)));
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export function searchChunks(query: string, queryVec: number[] | null, chunks: LocalChunk[], limit = 8, minSim = 0.35) {
  const kw = bm25Scores(query, chunks);
  const byKw = chunks.map((c, i) => ({ id: c.id, s: kw[i]! })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.id);
  const byVec = queryVec
    ? chunks.map((c) => ({ id: c.id, s: c.embedding ? cosine(queryVec, c.embedding) : 0 })).filter((x) => x.s >= minSim).sort((a, b) => b.s - a.s).map((x) => x.id)
    : [];
  const ids = rrf([byVec.slice(0, 30), byKw.slice(0, 30)]).slice(0, limit);
  const map = new Map(chunks.map((c) => [c.id, c]));
  return ids.map((id) => map.get(id)!);
}
