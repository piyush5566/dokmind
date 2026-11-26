/** Offline enrichment only; never imports or invokes an AI provider. */
import { readFile, writeFile } from "node:fs/promises";
const [input, logsPath, output] = process.argv.slice(2);
if (!input || !logsPath || !output) throw new Error("Usage: bun evals/docmind-models/enrich.ts graded.json gateway-log.txt final.json");
const report = JSON.parse(await readFile(input, "utf8"));
const log = await readFile(logsPath, "utf8");
const costs = new Map<string, { amount: number; logId: string }>();
for (const block of log.split("- log_id: ").slice(1)) {
  const id = block.split("\n")[0]?.trim();
  const runId = block.match(/run_id: (\S+)/)?.[1];
  const cost = block.match(/cost: ([\d.]+) credits/)?.[1];
  if (id && runId && cost) costs.set(runId, { amount: Number(cost), logId: id });
}
const totals: Record<string, number> = {};
for (const run of report.runs) {
  let total = 0;
  for (const row of run.results) {
    const entry = costs.get(row.gatewayRunId);
    if (entry) {
      row.cost = { amount: entry.amount, unit: "Lovable credits", source: "Observed AI Gateway request logs, 2026-11-26" };
      row.gatewayLogId = entry.logId;
      total += entry.amount;
    }
  }
  totals[run.id] = Number(total.toFixed(8));
}
report.summary = `Exploratory six-case comparison: Astra 6/6, Luna 6/6, Flash-Lite 5/6 after offline correction and close inspection. Flash-Lite omitted a citation on its days-until-expiry statement. Observed Gateway request costs for the six matched cases: Astra ${totals['openai/gpt-6-astra']}, Luna ${totals['openai/gpt-6-luna']}, Flash-Lite ${totals['google/gemini-3.1-flash-lite']} Lovable credits. These are model-request costs, not total app costs or cash savings. Luna is the leading candidate; retain Astra in deployment because six synthetic cases do not establish broad safety or non-inferiority. No additional model executions were used for grading or corrections.`;
report.limitations.push("Original grading mistakenly prohibited [1] on the missing-answer case and did not normalize a curly apostrophe. Both were corrected offline across all arms; original results are preserved. Close inspection added the pre-existing every-factual-sentence citation rule to the exact-date case; this is exploratory regrading, not fresh confirmation.");
report.manifest.observedCosts = totals;
report.manifest.graderRevision = "v2: missing-answer citation/apostrophe correction and days-statement grounding check";
report.manifest.logCoverage = `${costs.size} gateway records`;
await writeFile(output, JSON.stringify(report, null, 2), { flag: "wx" });
console.log(report.summary);