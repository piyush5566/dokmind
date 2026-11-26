import { mkdir, open, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createDocMindCall } from "../../src/lib/ai/gateway.server";
import { MODELS, cases } from "./cases";
import { EXPANDED_MODELS, expandedCases } from "./expanded";

export async function reserve(path: string) {
  await mkdir(dirname(path), { recursive: true });
  return open(path, "wx");
}

export async function run(path: string, expanded = false) {
  // Must reserve before fixture reads, credentials, or any paid call.
  const file = await reserve(path);
  const image = async (name: string) => `data:image/png;base64,${(await readFile(new URL(`./fixtures/${name}.png`, import.meta.url))).toString("base64")}`;
  const baseImages = { passport: await image("passport"), insurance: await image("insurance") };
  const inventory = expanded ? expandedCases({ ...baseImages, spanish: await image("spanish"), german: await image("german"), degraded: await image("degraded"), unreadable: await image("unreadable") }) : cases(baseImages);
  const models = expanded ? EXPANDED_MODELS : MODELS;
  const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const report = {
    title: expanded ? "DocMind Luna confirmation — expanded synthetic challenges" : "DocMind lower-cost AI comparison — synthetic smoke suite",
    summary: `${inventory.length} fixed cases per model, one attempt per case. No automatic adoption: this exploratory suite cannot establish production-wide safety. Deployment model and embeddings remain unchanged.`,
    limitations: [
      "Real models and the shared production model-call/prompt implementation; retrieval, database, authentication, saved history, and UI are not exercised by this component comparison.",
      "Synthetic challenge set, one repetition, no held-out confirmation or statistical non-inferiority evidence.",
      "Exact-value and citation-number checks do not prove that every factual sentence is supported; outputs require close inspection.",
      "Only image ingestion is compared; PDF/DOCX end-to-end ingestion and real badly damaged documents are not covered.",
      "Attachment data URLs are retained as model inputs; the report renderer shows their text, not the scanned images. Companion PNG fixtures are included.",
      "All selected surfaces were confirmed as zero-retention. No customer documents were used.",
      "No warm-up or judge calls. Gateway cost enrichment is offline; missing cost remains unknown.",
    ],
    manifest: { suite: expanded ? "expanded-v1" : "smoke-v1", revision, startedAt: new Date().toISOString(), promptDigest: createHash("sha256").update(inventory.map((c) => c.instructions).join("\n")).digest("hex"), inventoryDigest: createHash("sha256").update(JSON.stringify(inventory)).digest("hex"), models, plannedAttempts: inventory.length * models.length, decision: "Retain incumbent; exploratory comparison only" },
    runs: models.map((model) => ({ id: model, label: model, command: `bun evals/docmind-models/runner.ts ${expanded ? "--expanded " : ""}--output <new-path>/raw.json && bun evals/docmind-models/analyze.ts <new-path>/raw.json <new-path>/results.json`, evidence: "Real Gateway model; shared production prompts and createDocMindCall; synthetic pre-retrieved sources/images, no database writes", revision, sdkVersion: "7.0.170", expectedCaseIds: inventory.map((c) => c.id), results: [] as Record<string, unknown>[] })),
  };
  const persist = async () => { await file.truncate(0); await file.write(JSON.stringify(report, null, 2), 0, "utf8"); await file.sync(); };
  await persist();
  let stopped = false;
  try {
    for (const arm of report.runs) for (const c of inventory) {
      const input = { instructions: c.instructions, messages: c.messages };
      if (stopped) { arm.results.push({ caseId: c.id, input, status: "skipped", reason: "Stopped after a terminal model/service failure" }); await persist(); continue; }
      const row: Record<string, unknown> = { caseId: c.id, input, status: "error", reason: "Dispatched; outcome pending", startedAt: new Date().toISOString() };
      arm.results.push(row);
      await persist();
      const start = performance.now();
      try {
        const { result, runIdFetch } = createDocMindCall({ model: arm.id, instructions: c.instructions, messages: c.messages });
        let text = "";
        for await (const part of result.fullStream) {
          if (part.type === "text-delta") text += part.text;
          if (part.type === "error") throw part.error;
        }
        const usage = await result.usage;
        Object.assign(row, { output: text, durationMs: performance.now() - start, finishReason: await result.finishReason, servedModel: (await result.response).modelId, gatewayRunId: runIdFetch.getRunId(), usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens }, rawUsage: usage, status: "error", reason: "Completed; awaiting offline grading" });
        if (!text.trim() || row['finishReason'] === "content-filter") { row['reason'] = "Terminal empty output or content refusal"; stopped = true; }
        console.log(arm.id, c.id, row['finishReason'], Math.round(Number(row['durationMs'])), "ms");
      } catch (error) {
        const e = error as { statusCode?: number; message?: string };
        Object.assign(row, { status: "error", reason: e.message ?? "Model execution failed", durationMs: performance.now() - start, statusCode: e.statusCode });
        // No endpoint probing, substitute-model remedy, or evaluation retry after terminal failure.
        stopped = true;
        console.log(arm.id, c.id, "error", e.statusCode ?? "unknown");
      }
      await persist();
    }
  } finally { await file.close(); }
}

if (import.meta.main) {
  const path = process.argv[process.argv.indexOf("--output") + 1];
  if (!process.argv.includes("--output") || !path) throw new Error("Usage: bun evals/docmind-models/runner.ts --output <new-path>/raw.json");
  await run(resolve(path), process.argv.includes("--expanded"));
}