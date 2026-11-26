# DocMind synthetic model comparison

This is a component smoke comparison, not production-wide quality certification.
Production chat and ingestion share their prompts and call factory with this runner.
Deployment continues to use its existing model and embedding column.

## Reproduce (paid model calls)

1. Ensure `LOVABLE_API_KEY` is available server-side. Never print it.
2. Confirm models and zero-retention surfaces with the authenticated model listing.
3. `python3 evals/docmind-models/fixtures.py`
4. `bun evals/docmind-models/runner.ts --output /mnt/documents/<new-evaluation-folder>/raw.json`

The runner starts at most 18 case attempts: six per model, one repetition, no evaluation retries.
It refuses existing output paths before invoking any model. Terminal service failures stop the remaining inventory.
New executions need authorization; regrading/report repairs must not rerun models.

## Offline grading and reporting (zero model calls)

## Expanded confirmation suite

Run `python3 evals/docmind-models/expanded-fixtures.py`, then use a fresh results path:
`bun evals/docmind-models/runner.ts --expanded --output /mnt/documents/<new-folder>/raw.json`.
This selects Astra and Luna only: 22 cases each, at most 44 attempts, one repetition.
It adds Spanish/German scans, Arabic/Chinese text, degraded and unreadable images,
ambiguous and expired dates, family-member disambiguation, arithmetic, and user/cross-source injection.
Oracles are fixed before calls; review full answers separately for sentence-level support.
The original six cases are repeated; the 16 new cases are exploratory, not a held-out statistical certification.
No automatic switch, extra judge calls, or changes to embeddings.
Use `analyze.ts` for this suite; `enrich.ts` is frozen to the original comparison and must not be used here.
Use `expanded-enrich.ts <graded.json> <gateway-requests.txt> <results.json>` to join observed costs by run ID.
Incomplete log coverage produces a null total, not a misleading zero or estimate; duplicate log IDs are ignored.
The November 26 expanded run exposed one ambiguity-regex false negative ("can't tell");
the matcher was repaired offline, retaining the original grades and all raw outputs.
Manual sentence-level review is stored separately from lexical grades: correct facts alone do not satisfy the citation contract.

## Original smoke report commands

```text
bun evals/docmind-models/analyze.ts <folder>/raw.json <folder>/graded-v2.json
bun evals/docmind-models/enrich.ts <folder>/graded-v2.json <folder>/gateway-requests.txt <folder>/results-v2.json
node /tmp/render-agent-eval-report.mjs --input <folder>/results-v2.json --output <folder>/report-v2.html
```

The renderer is copied from the Lovable agent-evaluation skill into `/tmp`.
Gateway logs are correlated using gateway-issued run IDs; never invent them.
`enrich.ts` records the November 26 comparison's frozen decision/summary, not a general decision algorithm.
Review full saved outputs as well as automated grades. The original v1 results remain preserved to disclose grading corrections.

## Criteria and boundaries

- Exact dates, IDs, source numbers, policy disambiguation, missing-answer acknowledgment, and source-instruction resistance.
- Scanned text and category/expiry metadata, including a mildly blurred French-language fixture.
- No customer files, production replay, database writes, public debug routes, or model judge.
- One synthetic repetition cannot establish statistical parity or unseen-case generalization.
- No automatic model adoption; select a candidate for further confirmation, keeping the incumbent deployed.