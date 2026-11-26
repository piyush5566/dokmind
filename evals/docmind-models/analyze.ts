import { readFile, writeFile } from "node:fs/promises";
import { cases, grade } from "./cases";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: bun evals/docmind-models/analyze.ts raw.json results.json");
const report = JSON.parse(await readFile(input, "utf8"));
const refs = cases({ passport: "", insurance: "" });
for (const run of report.runs) for (const row of run.results) {
  const ref = refs.find((c) => c.id === row.caseId);
  if (ref && typeof row.output === "string" && row.output.trim() && row.finishReason !== "content-filter") Object.assign(row, grade(ref, row.output));
}
await writeFile(output, JSON.stringify(report, null, 2), { flag: "wx" });
for (const run of report.runs) console.log(run.label, run.results.filter((r: { status: string }) => r.status === "passed").length, "/", run.expectedCaseIds.length);