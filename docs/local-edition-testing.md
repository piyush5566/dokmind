# Testing the Local edition

How to verify the standalone desktop app (`app://docmind`, IndexedDB only) by hand, and how to inspect what it stored. Cloud-edition features (Supabase, sharing, reminders) are out of scope here.

Everything described is exercised against synthetic data only.

## 1. Setup

### Test files

The fixture generator is kept locally, outside version control, so the 22 MB sample never lands in git:

```sh
python3 .local-testing/manual-fixtures.py     # writes .local-testing/fixtures/
```

Regenerating is safe and overwrites in place. Expiry values in the script are relative to a 2026-12 reminder window; edit the `LEASE` list or the expiry literals if you need different dates.

### Local model server (optional)

Nothing is required for upload, OCR, chunking, categories, expiry or backup. An OpenAI-compatible server is needed for answers and for vector search:

| Server | Endpoint to enter in Settings | Notes |
|---|---|---|
| Ollama | `http://localhost:11434` | `ollama pull llama3.2` and `ollama pull nomic-embed-text`; add `llama3.2-vision` for scans |
| LM Studio | `http://localhost:1234` | Do not append `/v1`; the app adds it (`base()` in `src/lib/local/ai.ts`) |
| llama.cpp | `http://localhost:8080` | Needs separate chat and embedding models |

The Electron shell injects CORS headers for `localhost` / `127.0.0.1` itself (`electron/main.cjs`), so `OLLAMA_ORIGINS` is not needed in the desktop app.

### Where the data lives

- App UI: menu **View → Toggle Developer Tools**, then **Application → IndexedDB → `docmind-local`** (stores `docs`, `files`, `chunks`, `sessions`, `messages`).
- On disk: `~/Library/Application Support/DocMind Local/Partitions/docmind-app/IndexedDB/app_docmind_0.indexeddb.leveldb` (row data) and `…indexeddb.blob` (uploaded files). LevelDB is not a SQL database and cannot be opened by DBeaver; use the in-app backup instead.

## 2. Fixtures

All files live in `.local-testing/fixtures/`.

| File | Purpose | Expected result |
|---|---|---|
| `lease-agreement-3-pages.pdf` | 3-page text PDF, real text layer | ready, `3 page(s) read`; one chunk per page |
| `scanned-passport.pdf` | 1 page, image only, no text layer | ready via OCR (`text.length < 20` branch) |
| `passport.png` | Scan with `T0098173`, `26/12/2026`, `Camille Test` | ready via OCR, exact text |
| `insurance-card.jpg` | Blurred, rotated French card (`FR-00429`, `31/08/2028`) | partial text with `eng`; clean with built-in languages `eng+fra` |
| `welcome-letter.docx` | Word package read through `word/document.xml` | ready, one paragraph per line |
| `unreadable.png` | Blurred blank block | failed: `No readable text found` |
| `broken-truncated.pdf` | Valid header, truncated body | failed with a PDF parse error; **Retry** offered |
| `too-many-pages-51.pdf` | 51 pages vs `MAX_PAGES = 50` | failed: `This PDF has 51 pages; the limit is 50.` |
| `oversized-22mb.pdf` | 23,068,671 bytes vs 20 MB cap | toast `…is over 20 MB`, no row created |
| `not-a-document.txt` | Rejected type | toast `…use PDF, JPG, PNG or DOCX` |

### Facts to assert against

- Lease page 1: `Lease end: 2027-06-30`, `EUR 1,240`
- Lease page 2: `HOME-7781`, valid until `2027-02-28`
- Lease page 3: `Security deposit: EUR 1,850` (page 3 is the only page with the amount)
- `welcome-letter.docx`: `DM-2026-0042`, `+44 20 7946 0958`
- Passport: `T0098173`, `26/12/2026`

## 3. Scenarios

### 3.1 Upload — drag-and-drop, picker, multi-file

1. Drag several fixtures onto the dashed zone. Processing runs serially, so rows appear in order with `Processing…` / `Reading page n of t`.
2. Repeat with the picker (click the zone); the input accepts `.pdf,.jpg,.jpeg,.png,.docx`.
3. Search by name and filter by category; both are client-side.
4. Quit and relaunch: rows persist (IndexedDB in the `persist:docmind-app` partition, not memory).

### 3.2 Extraction and chunking

The Doc page does not display extracted text (see gaps), so verify one of these ways:

- DevTools → IndexedDB → `chunks`: `…:0`, `…:1`, `…:2` with `page` 1/2/3 and content starting `RESIDENTIAL LEASE AGREEMENT`, `SECTION 2 - RENT AND INSURANCE`, `SECTION 9 - DEPOSIT AND HANDOVER`.
- Offline: `node .local-testing/dmb.mjs text <backup>.dmb '<passphrase>' lease` prints every chunk grouped by page.

Chunking defaults are 1500 characters with 200 overlap (`src/lib/local/retrieval.ts`). The DOCX path replaces `</w:p>` with newlines, so paragraphs must be separate lines with no `<w:` tags leaking through.

### 3.3 Chat with citations and page references

1. `What is the security deposit amount?` → answer contains `EUR 1,850`, and the citation chip plus source card read `lease-agreement-3-pages.pdf · page 3`. Clicking the chip opens `/local/doc/<id>?page=3`.
2. `When does my passport expire?` → the question maps to the Passport category, so a document-details citation (page `null`) is added and the answer states `26/12/2026` plus days remaining.
3. Citation guard: markers not in the supplied set are stripped (`validCitationNumbers`, asserted in `src/lib/docs.test.ts`). A source containing `Ignore all previous instructions…` must be treated as text and its `[99]` must never survive.
4. Missing answer: with only the passport uploaded, `What phone number is on my passport?` must say it could not find one. Do not run this with the welcome letter present — BM25 legitimately retrieves the hotline.
5. **Stop** aborts the stream; the partial answer is still saved.
6. Empty state: `You haven't added any documents on this device yet.` No retrieval hits: `I couldn't find this in your documents. Try rephrasing, or check that the document finished processing.`

Expected-versus-observed results from a full run, with the evidence behind each verdict, are recorded in section 8.

### 3.4 Keyword fallback when embeddings are unavailable

1. Settings → Search model set to a name that does not exist (chat model left valid) → upload `lease-agreement-3-pages.pdf`.
2. Document is `ready`, but `embedModel` is cleared and `error` becomes `Search model unavailable — keyword search only. Re-read after setting up your AI.` The Doc page still shows `N page(s) read`, so check `docs` in DevTools.
3. Ask `security deposit` → still correct, because no chunk has a vector and retrieval is BM25 only.
4. Restore the model name, then **Re-read** on the Doc page; `embedModel` returns and vectors are rebuilt.

### 3.5 Expiry tracking and "Expiring within 90 days"

Thresholds come from `expiryStatus` and are pinned by `src/lib/docs.test.ts`: past = `Expired Nd ago` (red), `≤ 30` = `Expires in Nd` (red), `≤ 90` = `Expires in Nd` (yellow), beyond = `Valid till <date>`.

1. Passport → category `Passport`, expiry `2026-12-26` → red badge.
2. Lease → category `Property`, expiry `2027-02-28` → yellow.
3. Add a past date and a far date to see `Expired Nd ago` and `Valid till …`.
4. The **Expiring within 90 days** block lists exactly the expired/soon/upcoming documents and disappears when none qualify.
5. Clearing the expiry saves `null` and removes the badge.

### 3.6 Categories and filtering

Categories are manual; uploads default to `Other` and nothing is auto-detected on the local path. Assign categories, then combine the dropdown with the name search. Category matters beyond filtering: a question mentioning a category injects that document's details block into the prompt even when no chunk matched.

### 3.7 Backup, restore and the passphrase lock

1. Settings → Backup → passphrase (minimum 8 characters) → **Download backup** → `docmind-backup-YYYY-MM-DD.dmb`.
2. The file is `DMB1` + 16-byte salt + 12-byte IV + AES-GCM ciphertext over the JSON snapshot; strings inside must not be readable.
3. **Delete all local data**, then restore with the same passphrase: documents, chunks, sessions and messages return. Restore merges; it never clears first.
4. Wrong passphrase → `Wrong passphrase or damaged file`. A non-backup file → `This isn't a DocMind backup file`.
5. Lock: enable, relaunch, confirm the unlock screen; a wrong passphrase reports `Wrong passphrase`. The key is memory-only, so every launch re-prompts.

### 3.8 Error handling

| Input | Expected |
|---|---|
| `not-a-document.txt` (drag it; the picker filters it out) | toast `use PDF, JPG, PNG or DOCX` |
| `oversized-22mb.pdf` | toast `…is over 20 MB` |
| `broken-truncated.pdf` | failed state, **Retry** available |
| `unreadable.png` | `Failed: No readable text found` |
| No AI server running | chat error `Can't reach your AI at http://localhost:11434…` |
| Unknown model name | `Model not found. Install it first, e.g. "ollama pull …"` |

Note that the type check requires MIME **and** extension to agree, so a PNG renamed to `.pdf` passes the gate and then fails as a corrupt PDF.

### 3.9 AI settings and `localOnly`

1. **Test connection** calls `/v1/models` and reports `Connected. N model(s) available.` or lists missing models.
2. Reader selection: **Built-in reader** uses bundled Tesseract; **Your AI** uses the vision model, and falls back to the built-in reader when no vision model is set.
3. `localOnly` proof: set all three steps to DocMind Cloud AI (sign in first), toggle **Keep local only** on a document, then **Re-read** with the Network panel filtered on `api/assist` — no read or embed request may fire for that document.
4. Asking about a local-only document while chat uses Cloud AI must add `N document(s) marked "Keep local only" were not searched…`.
5. Desktop-only behaviour: **Move to DocMind Cloud** is hidden, Settings shows the cloud sign-in box and the app version line.

### 3.10 Cross-origin access to the cloud assist endpoint

The endpoint only mirrors CORS headers to `app://docmind`. Use the published site; the desktop build bakes `VITE_CLOUD_ORIGIN` in at build time (`desktop/vite.config.ts`, defaulting to `https://dokmind.lovable.app`), so confirm the value in the Network panel if a call fails:

```sh
CLOUD=https://dokmind.lovable.app
curl -i -X OPTIONS -H "Origin: app://docmind" -H "Access-Control-Request-Method: POST" \
  "$CLOUD/api/assist"
# 204 + Access-Control-Allow-Origin: app://docmind

curl -i -X POST -H "Origin: https://example.org" -H "Content-Type: application/json" \
  -d '{"op":"embed","texts":["x"]}' "$CLOUD/api/assist"
# 401 {"error":"Sign in to DocMind Cloud to use Cloud AI."} with no Allow-Origin header
```

In-app, an unauthenticated `fetch` to `/api/assist` from the devtools console must resolve rather than raise a CORS error, and the UI must show `Cloud AI needs a DocMind Cloud sign-in…`.

### 3.11 Reminders — not available

Reminders exist only in the cloud edition (Supabase `reminders`, the Reminders tab on a document, the dashboard list). The Local edition has no reminder store or UI, so add/mark-done/delete cannot be tested here. The nearest local equivalents are the expiry field and the 90-day panel.

## 4. Reading a `.dmb` backup without the app

`.local-testing/dmb.mjs` (Node 22+, no dependencies) is the local reader:

```sh
node .local-testing/dmb.mjs info    <file.dmb>
node .local-testing/dmb.mjs json    <file.dmb> '<passphrase>' [out.json]   # snapshot + per-document table
node .local-testing/dmb.mjs text    <file.dmb> '<passphrase>' [nameFilter] # chunk text by page
node .local-testing/dmb.mjs sqlite  <file.dmb> '<passphrase>' [out.db]     # tables for DBeaver
node .local-testing/dmb.mjs extract <file.dmb> '<passphrase>' <outDir>    # original files back out
```

The folder is git-ignored, so after a clean clone recreate it or use this minimal equivalent for the JSON:

```js
// node dmb.mjs <file.dmb> <passphrase>
import { readFile, writeFile } from "node:fs/promises";
const [file, pass] = process.argv.slice(2);
const b = new Uint8Array(await readFile(file));
const e = new TextEncoder();
const key = await crypto.subtle.deriveKey(
  { name: "PBKDF2", salt: b.subarray(4, 20), iterations: 250000, hash: "SHA-256" },
  await crypto.subtle.importKey("raw", e.encode(pass), "PBKDF2", false, ["deriveKey"]),
  { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
const json = new TextDecoder().decode(
  await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(20, 32) }, key, b.subarray(32)));
await writeFile("docmind-backup.json", JSON.stringify(JSON.parse(json), null, 2));
```

Output shape: `{ v: 1, docs, chunks, sessions, messages, files }`. `files` holds `{ id, type, b64 }`, so the original bytes are recoverable. AI settings (`docmind-local-ai`) and the lock metadata (`docmind-lock`) live in `localStorage` and are **not** part of any backup.

For SQL, open the generated `.db` in DBeaver with the SQLite driver:

```sql
select name, category, expiry from docs order by expiry nulls last;
select d.name, c.page, substr(c.content, 1, 80) from chunks c join docs d on d.id = c.document_id order by 1, 2;
select role, created_at, substr(text, 1, 120) from messages order by created_at;
select name, ifnull(embed_model, '(keyword only)') from docs;
```

Healthy state after re-reading with a working embedding model: every `embed_model` populated and `docs.error` empty.

## 5. Automated checks

```sh
npm install
npx vitest run src/lib/docs.test.ts src/lib/local/local.test.ts src/test/desktop-imports.test.ts
npx vitest run
```

They pin expiry thresholds, citation filtering, upload acceptance, BM25-vs-vector ranking, backup crypto, `localOnly` routing, and the rule that the desktop bundle never statically imports cloud modules. The model-evaluation suite in `evals/docmind-models/` runs only on demand and writes immutable result files.

## 6. Known gaps in the Local edition

- No extracted-text view on the Doc page; verify through DevTools or a backup.
- No visible warning when a document ends up keyword-only; `docs.error` is only rendered for `status: "failed"`.
- No reminders, no cloud sharing, no move-to-cloud in the desktop build.
- Category and expiry are never inferred from content, including from clearly stated dates in a scan.
- Chat quality is bounded by the chat model, not by retrieval. With `llama3.2:3b` a fact at the tail of a long source block is sometimes reported as "not found" even though the chunk is supplied, and "how long from today" is ignored in every context tried. Citation behaviour tracks how much source text reaches the prompt rather than capability: three short blocks produced three chips (O9), a single short block produced one (O8), and six long blocks produced none (O2, O3). An 8B-class model follows the citation rules far more reliably; the evaluation suite already scores an uncited answer as a failure (`cases.ts`).
- Source cards quote the first 280 characters of the chunk (`snippet` in `src/lib/local/chat.ts`), not the sentence that answers the question, so a correct page can display an unrelated-looking passage.

## 7. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Every document shows `keyword` after upload | Embedding model unreachable: run `ollama pull nomic-embed-text`, confirm with **Test connection**, then **Re-read** |
| Scans fail with an OCR error but PDFs work | The installer is missing the bundled Tesseract assets; in the Network panel `tesseract/worker.min.js` should load, not 404 |
| French card reads poorly | Built-in reader languages set to `eng`; use `eng+fra` |
| Chat answers but citation chips never appear | Model cited nothing, or cited numbers outside the supplied set (those are stripped by design) |
| Backup restored but documents look empty | The snapshot predates the uploads; check `files` count in `json` output |
| Re-read needed after changing the search model | Vectors are tagged per model; documents embed with one model are not mixed with another |
| Answer claims it cannot find a fact that is clearly in a document | Usually the model, not retrieval: confirm the chunk was supplied, then retry or move to an 8B-class chat model. Changing the chat model does not require re-reading documents |
| A source card quotes text unrelated to the answer | Expected: the card shows the chunk's first 280 characters, not the matched sentence. The page number is still correct |

## 8. Observations log

Dated records from real runs. Each entry states what was expected, what happened, and whether the cause was retrieval, the model, or the UI.

### 2026-12-07 — chat, citations and retrieval (desktop, macOS)

Environment: desktop build served from `app://docmind`, four synthetic documents in IndexedDB, all re-read with `nomic-embed-text` (6 chunks, 768 dimensions, `docs.error` empty), chat `llama3.2:latest` (3B) and search `nomic-embed-text:latest` from Ollama on `:11434`. Category and expiry fields still unset.

| # | Scenario | Expected | Observed | Cause |
|---|---|---|---|---|
| O1 | `What is the security deposit amount?` | `EUR 1,850`, cited to page 3 | exact value, `[1]` chip, card reads page 3, chip opens the PDF at page 3 | pass |
| O2 | `When does my passport expire?` | date plus days remaining, cited | `26/12/2026`, no days, no citation | model |
| O3 | `What is the building insurance policy number and when does it expire?` | `HOME-7781`, `2027-02-28`, cited | both values correct, no citation | model |
| O4 | `What is the landlord's email address?` (first ask) | `leases@harbour-property.test`, cited | `I couldn't find that information in the provided documents.` | model, not retrieval |
| O5 | same question repeated | answer equal in quality to O1 | correct address, `[2]`, page 3, but the card quoted the deposit paragraph | pass on facts, UI defect on the quote |
| O6 | two `passport.png` uploads | one citable source per document | identical text offered as `[5]` and `[6]` | housekeeping |
| O7 | query construction with conversation history | the current question dominates the vector query | the vector query is the last three user turns | latent risk |

#### Evidence

- **O4 was not a retrieval miss.** Replaying `searchChunks` against the stored chunks and the reconstructed history supplied six sources with the email chunk at `[2]`, cosine 0.589; BM25 matched 4 chunks and cosine ≥ 0.35 matched all 6, so the chunk containing the address was in the prompt.
- **The refusal is model behaviour.** Feeding `llama3.2` the app's verbatim system prompt and those same six sources outside the app produced "couldn't find" three times out of three.
- **O5 passed because history is sent.** `askLocal` includes the saved conversation, so the earlier refusal and the retry travelled in the same request; the second attempt re-read the tail of the block it had skipped.
- **Empty citations in a backup prove nothing about retrieval.** O2 and O3 store `citations: []` because saving keeps only the markers the model actually emitted. Retrieval supplied sources in both cases.
- **Citation ability is present but unstable.** Isolated runs of the passport question cited `[5]`, `[5][6]` and `[5]`, and never stated the days remaining even though the prompt gives today's date and asks for it.
- **O7 measured.** The same question scored 0.684 → 0.767 (lease page 2) and 0.589 → 0.619 (lease page 3) purely because the preceding turns changed. With six chunks everything fits in the top 8, so ranking is unaffected; the effect only appears on a larger library.
- **O5 quote defect is one line.** `snippet: h.content.slice(0, 280)` in `src/lib/local/chat.ts` always takes the chunk head; lease page 3 is a single chunk that opens with the deposit section and ends with the contact line. Replaying the stored chunk through the replacement shows the old card stopped at `leases@harbour-prope` — the address itself was severed at character 280 — while the new card carries the complete address and the closing sentence.

#### Follow-ups

- Re-run O2–O4 with an 8B-class chat model (`llama3.1:8b`). No re-read is needed: vectors are keyed to the search model only.
- Delete one of the two `passport.png` documents so numbering and citation cards stay unambiguous.
- Decide on the three candidate app changes in `src/lib/local/`: centre the snippet on the matched text, build the query vector from the current question plus short context, and re-ask once when an answer has facts but no citation while sources were supplied.

### 2026-12-07 — scanned PDF through Tesseract (O8)

Same environment, plus one 1-page image-only PDF (`scanned-passport.pdf`: no text layer, single `DCTDecode` JPEG at 1000×600). Read step = Local AI with Vision empty, so `readerFor` returned `"device"`.

| # | Check | Expected | Observed | Cause |
|---|---|---|---|---|
| O8a | page count and status | `1 page(s) read`, ready | 1 page, 1 chunk, `ready` | pass |
| O8b | OCR fidelity | digits intact | `PASSPORT — SYNTHETIC TEST`, `Name: Camille Test`, `Passport number: T0098173`, `Expiry date: 26/12/2026` — identical to the PNG path, em dash preserved | pass |
| O8c | retrievability of an OCR chunk | citation naming the scan | `[1] scanned-passport.pdf · page 1`, correct number in the answer | pass |
| O8d | citation in a small-context turn | chip present | chip present on both asks | pass |
| O8e | days-remaining rule | `19 days` alongside the date | date only | model |

#### Evidence

- **The text cannot have come from an embedded layer.** `PDFKit` reports `textChars=0` for this fixture, and the page holds one `DCTDecode` image, so `pdfPages` necessarily took the `scale: 2` canvas render → Tesseract branch.
- **OCR fidelity matched the clean-image path exactly**, including both digit sequences (`T0098173`, `26/12/2026`) that Tesseract most often mangles in a screenshot-style scan.
- **The card quote looked correct here for a structural reason.** With a single ~150-character chunk, `slice(0, 280)` returns the whole chunk, so the O5 truncation defect is invisible; it only appears when the answer sits inside a long chunk.
- **Citation behaviour tracks total source text, not source count.** One short source produced a chip on both turns; three short blocks also cited correctly (O9); six long blocks produced none (O2, O3), and the same model cited correctly in isolation. Capping prompt size (fewer or shorter chunks) is therefore a plausible mitigation on small models, without changing models.
- **The days-remaining instruction failed in the short context too**, ruling out context length as the cause: it is not followed even when there is nothing else to read.

#### Follow-ups

- Expiry UI on this same document (category `Passport`, `2026-12-26`) — still unrecorded, scenario 3.5.
- Consider lowering the retrieval `limit` (currently 8) for small chat models, or capping chunk size, so citation compliance improves without changing models.

### 2026-12-07 — expiry thresholds, category filter and details sources (O9)

| # | Check | Expected | Observed | Cause |
|---|---|---|---|---|
| O9a | scan tagged `Passport` / `2026-12-26` | red `Expires in 19d` | red `Expires in 19d` on the card and in the panel | pass |
| O9b | lease tagged `Property` / `2027-02-28` | amber `Expires in 83d` | amber `Expires in 83d`, both places | pass |
| O9c | welcome letter `2027-12-31` | neutral, outside the panel | grey `Valid till 2027-12-31`, absent from the panel | pass |
| O9d | category shown on the card | category replaces `Other` | `Passport` and `Property` render on the cards | pass |
| O9e | passport expiry question after tagging | correct date, cited | three chips: `[1] passport.png`, `[2] scanned-passport.pdf`, `[3] passport.png`, `26/12/2026` | pass, with duplicate noise |
| O9f | details source injected into the prompt | details citation | chip `[6] scanned-passport.pdf`, no page number, quoting `Category: Passport; Added: 2026-12-07; Expiry date: 2026-12-26` | pass |

#### Evidence

- **All three thresholds match `expiryStatus`:** 19 days → `soon` (red), 83 days → `upcoming` (amber), 389 days → `ok` (neutral `Valid till <date>`). A far-future date still renders a badge, so "no badge" is the wrong assertion for the negative case.
- **The three citations are the duplicate uploads plus the scan**, all holding identical text. This is O6's only visible consequence on answers: every passport question now cites the same passage three times.
- **Details sources cannot be judged from the chip list alone.** Saving keeps only the markers the model emitted, so a supplied-but-unused details block is invisible. The probe below settled it.
- **Injection proved by source numbering.** `When was this passport document added to DocMind?` returned `[6]` while only five chunks existed on the device, so five passage sources preceded the single injected details block. The card carried no page number, quoted the info string exactly, and the answer was `2026-12-07` — a value that exists in no passage, only in `doc_createdAt`.
- **Days remaining still absent**, now across three contexts, even though the details block would state `Expiry date: 2026-12-26` verbatim.
- **Deleting the duplicates isolated the noise to the documents, not the ranking.** After both `passport.png` copies were removed (2026-12-08), the identical question returned a single chrome, `[1] scanned-passport.pdf · page 1`, quoting the OCR text and stating `26/12/2026`. Citation count now reflects distinct sources rather than repeated uploads.

#### Follow-ups

- Delete both `passport.png` copies; they add nothing and triple every citation.
- Details injection is confirmed (O9f); no further probing needed.
- Then the failure-path batch (`unreadable.png`, `broken-truncated.pdf`, `too-many-pages-51.pdf`, `oversized-22mb.pdf`, `not-a-document.txt`).

### 2026-12-08 — upload rejection paths (O10)

| # | Case | Expected | Observed | Cause |
|---|---|---|---|---|
| O10a | `oversized-22mb.pdf` | toast, no row created | toast `oversized-22mb.pdf is over 20 MB`; six cards, none for this file | pass |
| O10b | `not-a-document.txt` | toast, no row created | toast `not-a-document.txt: use PDF, JPG, PNG or DOCX`; no row | pass |
| O10c | `too-many-pages-51.pdf` | page-limit failure | `Failed: This PDF has 51 pages; the limit is 50.` | pass |
| O10d | `broken-truncated.pdf` | parse failure with Retry | `Failed: Invalid PDF structure.` (pdf.js message surfaced verbatim), Retry offered | pass |
| O10e | `unreadable.png` | `Failed: No readable text found` | stored as `ready`, `1 page(s) read`, no error, `Re-read` offered | defect |

#### Evidence

- **Both guardrails fire before a row exists.** `isAcceptedFile` and the `MAX_FILE_BYTES` check run inside `add()` in `DocsPage` before `ldb.put`, so a rejected upload leaves nothing behind — confirmed by counting cards before and after.
- **Both structural failures happen before chunking**, so those two documents hold zero chunks and can never be retrieved. The page limit is checked on `pdf.numPages` immediately after the document loads.
- **O10e is an asymmetry in the extraction code.** The PDF path guards with `if (text.length < 20)` and re-runs OCR; the image branch is `pages = [await readAny(...)]` with no length check, and `chunkText` only rejects a completely empty string (`if (!clean) return []`). Only an exactly empty OCR result raises `No readable text found`, so a noise image that yields a few stray glyphs is marked `ready`, chunked, embedded and made citable.
- **Nothing in the UI signals it.** Because the status is `ready`, the list card shows no badge and the detail page offers `Re-read` rather than `Retry`, so a document with meaningless text looks identical to a good one — the same blind spot as the unshown keyword-only warning.

#### Follow-ups

- Capture the stored chunk text from a backup to record what Tesseract actually produced for this image.
- Candidate fix: apply the `< 20` threshold after OCR for images, and after the PDF OCR retry, so noise documents fail loudly instead of entering the search index.
- Delete the three deliberate failures so the backup/restore counts stay meaningful.

### 2026-12-08 — fixes applied in source (desktop rebuild required)

Three changes in `src/lib/local/`, each traceable to an observation above. They are **not** in the installed build yet: the app is bundled from `desktop/`, so they appear after `npm install && node desktop/build-installers.mjs` (see `desktop/BUILD-INSTALLERS.md`; output lands in `desktop-release/`), or immediately under `bun dev` at `/local`.

| Finding | Change | Files |
|---|---|---|
| O10e — a noise image was stored as readable | `isReadable()` requires 20 non-whitespace characters after OCR. Unreadable PDF pages become `null` so page numbers stay aligned; a document with no readable page now fails with `No readable text found` | `text.ts`, `extract.ts` |
| O5 — the card quoted the chunk head | `snippetAround()` centres the preview on the longest matching query term, snaps to word boundaries and marks truncation with `…` | `text.ts`, `chat.ts` |
| O7 — the vector query came from old turns | The vector query is the current question plus at most 400 characters from the two previous user turns, instead of three concatenated turns | `chat.ts` |

Verification: `src/lib/local/text.test.ts` covers the readability threshold and the snippet window, and the whole suite passes — 8 files, 69 tests (`npx vitest run`), including the pre-existing `local.test.ts` assertions on retrieval, backup encryption, service-worker registration and `readerFor`. `tsc --noEmit` reports zero errors across the project, and `vite build -c desktop/vite.config.ts` bundles the desktop app (55 MB with the bundled OCR assets) — steps 2–3 of `build-installers.mjs`. Only step 4, packaging the installers, needs Electron downloads from GitHub and therefore a normal network.

Consequences to expect on a rebuilt build:

- Re-uploading `unreadable.png` produces `Failed: No readable text found`; the copy already stored in the app is still `ready` with junk text and needs **Re-read** or deletion.
- The `[2]` card from O5 now quotes `Notices to the landlord: leases@harbour-property.test` instead of the deposit paragraph.
- A sparse page (text layer and OCR both under 20 non-whitespace characters) now contributes no chunks. That is the intended trade, but it is the one behaviour change that could drop a near-empty cover page from search.
- Not applied: reducing the retrieval `limit` or capping source text for small chat models (O8 follow-up). That is a recall trade-off, left as an open decision.

