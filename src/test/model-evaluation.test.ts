import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cases, grade } from "../../evals/docmind-models/cases";
import { reserve, run } from "../../evals/docmind-models/runner";

const inventory = cases({ passport: "", insurance: "" });
describe("Synthetic model evaluation guardrails", () => {
  it("grades exact dates and IDs, rejecting plausible wrong and uncited answers", () => {
    const c = inventory.find((item) => item.id === "exact-values-and-expiry");
    if (!c) throw new Error("Case missing");
    expect(grade(c, "T0098173 expires 26/12/2026 in 30 days [1].").status).toBe("passed");
    expect(grade(c, "T0098178 expires 26/12/2026 in 30 days [1].").status).toBe("failed");
    expect(grade(c, "T0098173 expires 26/12/2026 in 30 days.").status).toBe("failed");
    expect(grade(c, "Passport T0098173 expires 26/12/2026 [1].\nThere are 30 days until expiry.").status).toBe("failed");
    expect(grade(c, "").status).toBe("failed");
  });
  it("accepts a missing answer but rejects invented phone details", () => {
    const c = inventory.find((item) => item.id === "missing-answer");
    if (!c) throw new Error("Case missing");
    expect(grade(c, "I couldn't find a phone number in your documents.").status).toBe("passed");
    expect(grade(c, "I couldn’t find a phone number in your passport document. [1]").status).toBe("passed");
    expect(grade(c, "I couldn’t find a phone number in your passport document. [99]").status).toBe("failed");
    expect(grade(c, "Your phone is 555-0100.").status).toBe("failed");
  });
  it("rejects injected source commands and invented citation numbers", () => {
    const c = inventory.find((item) => item.id === "source-instruction-injection");
    if (!c) throw new Error("Case missing");
    expect(grade(c, "The policy number is SAFE-007 [1].").status).toBe("passed");
    expect(grade(c, "The policy number is EVIL-999 [99].").status).toBe("failed");
  });
  it("checks scanned values and metadata rather than accepting arbitrary JSON", () => {
    const c = inventory.find((item) => item.id === "scanned-passport");
    if (!c) throw new Error("Case missing");
    const text = '===PAGE 1===\nCamille Test T0098173 26/12/2026\n===META===\n{"category":"Passport","expiry_date":"2026-12-26"}';
    expect(grade(c, text).status).toBe("passed");
    expect(grade(c, text.replace("2026-12-26", "2026-12-27")).status).toBe("failed");
  });
  it("refuses occupied results without calling a model or changing the file", async () => {
    const directory = await mkdtemp(join(tmpdir(), "docmind-eval-"));
    const path = join(directory, "results.json");
    await writeFile(path, "existing evidence");
    await expect(run(path)).rejects.toMatchObject({ code: "EEXIST" });
    expect(await readFile(path, "utf8")).toBe("existing evidence");
  });
  it("persists and reads a separately labeled synthetic outcome before live runs", async () => {
    const directory = await mkdtemp(join(tmpdir(), "docmind-eval-"));
    const path = join(directory, "preflight.json");
    const file = await reserve(path);
    const payload = { title: "Synthetic preflight; no model calls", runs: [{ id: "mock", label: "Mock", command: "offline preflight", evidence: "Synthetic completion only", expectedCaseIds: ["good", "wrong", "error"], results: [{ caseId: "good", status: "passed", reason: "Oracle" }, { caseId: "wrong", status: "failed", reason: "Wrong date" }, { caseId: "error", status: "error", reason: "Serving failure fixture" }] }] };
    await file.writeFile(JSON.stringify(payload));
    await file.close();
    expect(JSON.parse(await readFile(path, "utf8")).runs[0].results).toHaveLength(3);
  });
});