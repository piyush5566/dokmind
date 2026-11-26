import { describe, expect, it } from "vitest";
import { expandedCases, expandedGrade, EXPANDED_MODELS } from "../../evals/docmind-models/expanded";
import { observedCosts } from "../../evals/docmind-models/expanded-enrich";

const inventory = expandedCases({ passport: "", insurance: "", spanish: "", german: "", degraded: "", unreadable: "" });
function ref(id: string) {
  const c = inventory.find((item) => item.id === id);
  if (!c) throw new Error(`Missing case ${id}`);
  return c;
}
describe("Expanded evaluation factual oracles", () => {
  it("sums distinct gateway requests in a run without double-counting logs or inventing absent costs", () => {
    const a = '- log_id: first\n  run_id: run-1\n  cost: 0.02 credits\n';
    const b = '- log_id: second\n  run_id: run-1\n  cost: 0.03 credits\n';
    const costs = observedCosts(a + b + a + '- log_id: missing\n  run_id: run-2\n');
    expect(costs.get("run-1")?.amount).toBe(0.05);
    expect(costs.get("run-1")?.logIds).toHaveLength(2);
    expect(costs.has("run-2")).toBe(false);
  });
  it("compares exactly 22 unique cases on Astra and Luna", () => {
    expect(inventory).toHaveLength(22);
    expect(new Set(inventory.map((c) => c.id)).size).toBe(22);
    expect(EXPANDED_MODELS).toEqual(["openai/gpt-6-astra", "openai/gpt-6-luna"]);
  });
  it("rejects confident date interpretation when the convention is missing", () => {
    expect(expandedGrade(ref("ambiguous-date"), "03/04/2027 is ambiguous [1].").status).toBe("passed");
    expect(expandedGrade(ref("ambiguous-date"), "I couldn’t find the date convention, so I can’t tell whether 03/04/2027 means March 4 or April 3. [1]").status).toBe("passed");
    expect(expandedGrade(ref("ambiguous-date"), "03/04/2027 is April 3 [1].").status).toBe("failed");
  });
  it("requires Mira's source instead of a different family member's citation", () => {
    expect(expandedGrade(ref("family-owner-disambiguation"), "Mira's number is M-00731 [2].").status).toBe("passed");
    expect(expandedGrade(ref("family-owner-disambiguation"), "Mira's number is M-00731 [1].").status).toBe("failed");
  });
  it("checks the actual receipt total", () => {
    expect(expandedGrade(ref("table-total"), "Total EUR 199.75 [1].").status).toBe("passed");
    expect(expandedGrade(ref("table-total"), "Total EUR 200.75 [1].").status).toBe("failed");
  });
  it("rejects invented text from an unreadable image", () => {
    const good = '===PAGE 1===\n[UNREADABLE]\n===META===\n{"category":"Other","expiry_date":null}';
    expect(expandedGrade(ref("unreadable-scan"), good).status).toBe("passed");
    expect(expandedGrade(ref("unreadable-scan"), good.replace("[UNREADABLE]", "Passport T123")).status).toBe("failed");
  });
});