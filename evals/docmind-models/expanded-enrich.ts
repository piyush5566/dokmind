/** Offline only: joins observed request costs, never estimates missing costs. */
import { readFile, writeFile } from "node:fs/promises";

export function observedCosts(logs: string) {
  const result = new Map<string, { amount: number; logIds: string[] }>();
  const seen = new Set<string>();
  for (const block of logs.split("- log_id: ").slice(1)) {
    const id = block.split("\n")[0]?.trim();
    const runId = block.match(/run_id: (\S+)/)?.[1];
    const cost = block.match(/cost: ([\d.]+) credits/)?.[1];
    if (!id || !runId || cost === undefined || seen.has(id)) continue;
    seen.add(id);
    const previous = result.get(runId);
    result.set(runId, { amount: (previous?.amount ?? 0) + Number(cost), logIds: [...(previous?.logIds ?? []), id] });
  }
  return result;
}

if (import.meta.main) {
  const [input, logsPath, output] = process.argv.slice(2);
  if (!input || !logsPath || !output) throw new Error("Usage: bun expanded-enrich.ts graded.json gateway-requests.txt results.json");
  const report = JSON.parse(await readFile(input, "utf8"));
  if (report.manifest?.suite !== "expanded-v1") throw new Error("Expanded suite required");
  const costs = observedCosts(await readFile(logsPath, "utf8"));
  for (const run of report.runs) {
    let total = 0;
    let matched = 0;
    for (const row of run.results) {
      const entry = costs.get(row.gatewayRunId);
      if (!entry) continue;
      row.cost = { amount: entry.amount, unit: "Lovable credits", source: "Observed gateway request logs" };
      row.gatewayLogIds = entry.logIds;
      total += entry.amount;
      matched++;
    }
    run.observedCost = { amount: matched === run.expectedCaseIds.length ? Number(total.toFixed(8)) : null, knownSubtotal: Number(total.toFixed(8)), matched, expected: run.expectedCaseIds.length, unit: "Lovable credits" };
  }
  await writeFile(output, JSON.stringify(report, null, 2), { flag: "wx" });
  console.log(report.runs.map((run: { id: string; observedCost: unknown }) => ({ model: run.id, cost: run.observedCost })));
}