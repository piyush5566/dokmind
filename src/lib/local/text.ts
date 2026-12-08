/** Pure text helpers shared by the Local edition's extraction and chat paths. */

/** OCR output below this many non-whitespace characters means the page is unreadable, not sparse. */
export const MIN_READABLE_CHARS = 20;

/** Guards the OCR paths: a noise image usually yields a few stray glyphs, which must not become a citable chunk. */
export const isReadable = (text: string) => text.replace(/\s+/g, "").length >= MIN_READABLE_CHARS;

const TERM = /[\p{L}\p{N}]+/gu;
const ELLIPSIS = "…";

/** A preview of `content` centred on the longest query term it contains, so a citation card shows the passage that answered instead of the start of the chunk. */
export function snippetAround(content: string, query: string, max = 280): string {
  const flat = content.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const hay = flat.toLowerCase();
  let pos = -1;
  let longest = 2;
  for (const term of new Set(query.toLowerCase().match(TERM) ?? [])) {
    if (term.length <= longest) continue; // ignore filler words: the longest term is the most specific one
    const at = hay.indexOf(term);
    if (at !== -1) {
      pos = at;
      longest = term.length;
    }
  }
  if (pos === -1) return flat.slice(0, max).trimEnd() + ELLIPSIS;
  let start = Math.max(0, Math.min(pos - Math.floor(max / 3), flat.length - max));
  let end = Math.min(flat.length, start + max);
  // Snap to word boundaries so the preview never opens or closes mid-word.
  const before = start > 0 ? flat.lastIndexOf(" ", start) : -1;
  if (before !== -1 && start - before < 24) start = before + 1;
  const after = end < flat.length ? flat.indexOf(" ", end) : -1;
  if (after !== -1 && after - end < 24) end = after;
  return (start > 0 ? ELLIPSIS : "") + flat.slice(start, end).trim() + (end < flat.length ? ELLIPSIS : "");
}
