import { describe, expect, it } from "vitest";
import { MIN_READABLE_CHARS, isReadable, snippetAround } from "./text";

describe("isReadable", () => {
  it("rejects the stray glyphs that OCR returns for a noise image", () => {
    expect(isReadable("")).toBe(false);
    expect(isReadable("   \n\t ")).toBe(false);
    expect(isReadable("a e")).toBe(false);
    expect(isReadable("— . |")).toBe(false);
  });

  it("counts non-whitespace characters against MIN_READABLE_CHARS", () => {
    expect(isReadable("x".repeat(MIN_READABLE_CHARS - 1))).toBe(false);
    expect(isReadable("x".repeat(MIN_READABLE_CHARS))).toBe(true);
    expect(isReadable("Passport number: T0098173")).toBe(true);
  });
});

const CHUNK = [
  "SECTION 9 - DEPOSIT AND HANDOVER",
  "Security deposit: EUR 1,850",
  "The deposit is held by Harbour Property Ltd in a protected account.",
  "Key handover date: 2026-01-01",
  "Inventory signed by both parties on the handover date.",
  "SECTION 10 - CONTACT",
  "Notices to the landlord: leases@harbour-property.test",
  "This page is the only page that states the deposit amount.",
].join(" ");

describe("snippetAround", () => {
  it("returns content that already fits unchanged", () => {
    expect(snippetAround("PASSPORT — SYNTHETIC TEST Name: Camille Test", "passport")).toBe("PASSPORT — SYNTHETIC TEST Name: Camille Test");
  });

  it("centres on the matching term instead of the chunk head", () => {
    const snippet = snippetAround(CHUNK, "What is the landlord's email address?", 120);
    expect(snippet).toContain("landlord");
    expect(snippet).toContain("leases@harbour-property.test");
    expect(snippet.startsWith("…")).toBe(true);
    expect(snippet).not.toContain("SECTION 9");
  });

  it("keeps the matched phrase inside the default length the card displays", () => {
    // Regression: the citation card renders the snippet verbatim, so a 280-char preview re-truncated to 140 hid this address.
    const snippet = snippetAround(CHUNK, "What is the landlord's email address?");
    expect(snippet).toContain("leases@harbour-property.test");
    expect(snippet.length).toBeLessThanOrEqual(142);
  });

  it("falls back to the head when no query term matches", () => {
    const snippet = snippetAround(CHUNK, "zzz", 100);
    expect(snippet.startsWith("SECTION 9 - DEPOSIT")).toBe(true);
    expect(snippet.endsWith("…")).toBe(true);
  });

  it("stays within the limit, plus at most two ellipses", () => {
    for (const q of ["deposit", "landlord", "handover", "nothing"]) {
      expect(snippetAround(CHUNK, q, 80).length).toBeLessThanOrEqual(82);
    }
  });

  it("prefers the most specific term when several match", () => {
    const snippet = snippetAround(CHUNK, "section landlord", 90);
    expect(snippet).toContain("landlord");
  });
});
