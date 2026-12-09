/** Pure text helpers shared by the Local edition's extraction and chat paths. */

/** OCR output below this many non-whitespace characters means the page is unreadable, not sparse. */
export const MIN_READABLE_CHARS = 20;

/** Guards the OCR paths: a noise image usually yields a few stray glyphs, which must not become a citable chunk. */
export const isReadable = (text: string) => text.replace(/\s+/g, "").length >= MIN_READABLE_CHARS;

const TERM = /[\p{L}\p{N}]+/gu;
const ELLIPSIS = "…";

/** A preview of `content` centred on the longest query term it contains, so a citation card shows the passage that answered instead of the start of the chunk. The default length matches what the citation card displays. */
export function snippetAround(content: string, query: string, max = 140): string {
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
  // Put the match a quarter of the way in, never let the end-of-chunk clamp hide it, and never exceed `max` characters.
  let start = Math.min(Math.max(0, pos - Math.floor(max / 4)), flat.length - max);
  const visible = Math.floor(max * 0.6);
  if (pos - start > visible) start = Math.max(0, Math.min(pos - visible, flat.length - max));
  // Snap to word boundaries, shrinking rather than growing the window, so the preview never opens or closes mid-word.
  const before = start > 0 ? flat.lastIndexOf(" ", start) : -1;
  if (before !== -1 && start - before < 24) start = before + 1;
  let end = Math.min(flat.length, start + max);
  if (end < flat.length) {
    const next = flat.indexOf(" ", end);
    if (next !== -1 && next - start <= max) end = next;
    else {
      const prev = flat.lastIndexOf(" ", end);
      if (prev > start) end = prev;
    }
  }
  return (start > 0 ? ELLIPSIS : "") + flat.slice(start, end).trim() + (end < flat.length ? ELLIPSIS : "");
}
