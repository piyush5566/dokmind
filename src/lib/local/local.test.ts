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
