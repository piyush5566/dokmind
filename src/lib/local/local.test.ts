import { describe, expect, it } from "vitest";
import { rrf, searchChunks, chunkText } from "./retrieval";
import { encryptBytes, decryptBytes } from "./backup";

describe("local retrieval", () => {
  const chunks = [
    { id: "a", documentId: "d1", page: 1, content: "Passport number Z1234567 date of expiry 14/03/2031", embedding: [1, 0] },
    { id: "b", documentId: "d2", page: 1, content: "Health insurance policy premium due", embedding: [0, 1] },
  ];
  it("keyword match ranks the passport chunk first without vectors", () => {
    expect(searchChunks("passport expiry", null, chunks)[0]!.id).toBe("a");
  });
  it("drops vector hits below the similarity threshold", () => {
    expect(searchChunks("zzz", [0, 1], chunks).map((c) => c.id)).toEqual(["b"]);
  });
  it("rrf rewards items ranked in both lists", () => {
    expect(rrf([["x", "y"], ["y", "z"]])[0]).toBe("y");
  });
  it("chunks long text with overlap", () => {
    expect(chunkText("word ".repeat(1000)).length).toBeGreaterThan(2);
  });
});

describe("backup encryption", () => {
  it("round-trips with the right passphrase", async () => {
    const data = new TextEncoder().encode("secret");
    const out = await decryptBytes(await encryptBytes(data, "pw"), "pw");
    expect(new TextDecoder().decode(out)).toBe("secret");
  });
  it("rejects a wrong passphrase", async () => {
    const blob = await encryptBytes(new Uint8Array([1]), "pw");
    await expect(decryptBytes(blob, "nope")).rejects.toThrow("Wrong passphrase");
  });
});

import { swAllowed } from "../pwa-guard";
import { readerFor, embedId, DEFAULT_AI, CLOUD_EMBED_ID } from "./ai";
describe("offline app registration", () => {
  it("never registers in Lovable previews, dev or iframes", () => {
    expect(swAllowed("https://id-preview--abc.lovable.app/local", false, true)).toBe(false);
    expect(swAllowed("https://x.lovableproject.com/", false, true)).toBe(false);
    expect(swAllowed("https://pixel-perfect-prompt-543.lovable.app/local", false, false)).toBe(false);
    expect(swAllowed("https://pixel-perfect-prompt-543.lovable.app/local", true, true)).toBe(false);
    expect(swAllowed("https://pixel-perfect-prompt-543.lovable.app/local?sw=off", false, true)).toBe(false);
  });
  it("registers on the published site", () => {
    expect(swAllowed("https://pixel-perfect-prompt-543.lovable.app/local", false, true)).toBe(true);
  });
});
describe("keep local only", () => {
  const cloud = { ...DEFAULT_AI, readWith: "cloud" as const, embedWith: "cloud" as const, chatWith: "cloud" as const };
  it("local-only documents never use cloud reading", () => {
    expect(readerFor(cloud, true)).toBe("device");
    expect(readerFor({ ...cloud, visionModel: "llava" }, true)).toBe("local");
    expect(readerFor(cloud, false)).toBe("cloud");
  });
  it("local-only documents never use cloud search data", () => {
    expect(embedId(cloud, true)).toBe(DEFAULT_AI.embedModel);
    expect(embedId(cloud, false)).toBe(CLOUD_EMBED_ID);
  });
  it("falls back to the built-in reader when no vision model is set", () => {
    expect(readerFor(DEFAULT_AI)).toBe("device");
  });
});
