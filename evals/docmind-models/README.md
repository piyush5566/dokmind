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