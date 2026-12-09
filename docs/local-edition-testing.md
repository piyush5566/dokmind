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
| O5 | same question repeated | answer equal in quality to O1 | correct address, `[2]`, page 3, but the card quoted the deposit paragraph | pass on facts, UI defect, fixed |
| O6 | two `passport.png` uploads | one citable source per document | identical text offered as `[5]` and `[6]` | housekeeping |
| O7 | query construction with conversation history | the current question dominates the vector query | the vector query is the last three user turns | latent risk |

#### Evidence

- **O4 was not a retrieval miss.** Replaying `searchChunks` against the stored chunks and the reconstructed history supplied six sources with the email chunk at `[2]`, cosine 0.589; BM25 matched 4 chunks and cosine ≥ 0.35 matched all 6, so the chunk containing the address was in the prompt.
- **The refusal is model behaviour.** Feeding `llama3.2` the app's verbatim system prompt and those same six sources outside the app produced "couldn't find" three times out of three.
- **O5 passed because history is sent.** `askLocal` includes the saved conversation, so the earlier refusal and the retry travelled in the same request; the second attempt re-read the tail of the block it had skipped.
- **Empty citations in a backup prove nothing about retrieval.** O2 and O3 store `citations: []` because saving keeps only the markers the model actually emitted. Retrieval supplied sources in both cases.
- **Citation ability is present but unstable.** Isolated runs of the passport question cited `[5]`, `[5][6]` and `[5]`, and never stated the days remaining even though the prompt gives today's date and asks for it.
- **O7 measured.** The same question scored 0.684 → 0.767 (lease page 2) and 0.589 → 0.619 (lease page 3) purely because the preceding turns changed. With six chunks everything fits in the top 8, so ranking is unaffected; the effect only appears on a larger library.
- **O5 quote defect has two layers.** The snippet was `h.content.slice(0, 280)` in `src/lib/local/chat.ts`, which always takes the chunk head, **and** the card rendered `c.snippet.slice(0, 140)` in `src/components/local/ChatPage.tsx`, which kept only the first half of whatever the snippet held. Lease page 3 is a single 347-character chunk that opens with the deposit section and ends with the contact line: the address sits at character 260, so the stored preview stopped at `leases@harbour-prope`, and even a centred preview would have been cut again at 140. Both layers are gone — the snippet is built at the card's width and centred so the match cannot be clamped out of view.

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
| O10e | `unreadable.png` | `Failed: No readable text found` | stored as `ready`, `1 page(s) read`, no error, `Re-read` offered | defect, fixed and re-tested |

#### Evidence

- **Both guardrails fire before a row exists.** `isAcceptedFile` and the `MAX_FILE_BYTES` check run inside `add()` in `DocsPage` before `ldb.put`, so a rejected upload leaves nothing behind — confirmed by counting cards before and after.
- **Both structural failures happen before chunking**, so those two documents hold zero chunks and can never be retrieved. The page limit is checked on `pdf.numPages` immediately after the document loads.
- **O10e is an asymmetry in the extraction code.** The PDF path guards with `if (text.length < 20)` and re-runs OCR; the image branch is `pages = [await readAny(...)]` with no length check, and `chunkText` only rejects a completely empty string (`if (!clean) return []`). Only an exactly empty OCR result raises `No readable text found`, so a noise image that yields a few stray glyphs is marked `ready`, chunked, embedded and made citable.
- **Nothing in the UI signals it.** Because the status is `ready`, the list card shows no badge and the detail page offers `Re-read` rather than `Retry`, so a document with meaningless text looks identical to a good one — the same blind spot as the unshown keyword-only warning.
- **Re-tested after the fix (2026-12-08).** The same `unreadable.png` now lands as `Failed: No readable text found` with no row state changes, so the readability guard rejects the noise image that previously became a citable chunk.

#### Follow-ups

- Capture the stored chunk text from a backup to record what Tesseract actually produced for this image.
- Candidate fix: apply the `< 20` threshold after OCR for images, and after the PDF OCR retry, so noise documents fail loudly instead of entering the search index.
- Delete the three deliberate failures so the backup/restore counts stay meaningful.

### 2026-12-08 — repeated retries on one refused question (O11)

| # | Check | Expected | Observed | Cause |
|---|---|---|---|---|
| O11a | landlord-email question asked in a fresh conversation | correct address, cited | `I couldn't find the landlord's email address in the provided documents.` | model |
| O11b | same question repeated four more times, one `try again` | — | three more refusals, then two consecutive correct answers | model |
| O11c | citation markers on the two correct answers | `[n]` on the address | no marker, so no citation card appeared | model |
| O11d | the fixed card shows the whole stored snippet | no mid-word cut | `[1] lease-agreement-3-pages.pdf · page 3 · "SECTION 9 - DEPOSIT AND HANDOVER … Key…"` — 133 characters, one ellipsis | pass |

#### Evidence

- **Four refusals, then two successes, over identical sources.** Every turn in that session retrieved the same six chunks from the same four documents, so the flip cannot be explained by retrieval; only the sampling changed. Success rate on this question is roughly one attempt in three, matching the isolated 0/3 and 1/2 recorded in O4 and O5.
- **The conversation feeds its own refusals back.** `askLocal` sends the last 20 messages as history, so by the fifth attempt the model is reading four of its own "couldn't find it" answers to the identical question. A bare `try again` adds a user turn that carries no new information. This is the mechanism behind the anchoring, not a retrieval regression.
- **Neither correct answer emitted a marker.** `citations` is filtered to the numbers the model actually printed, so both messages stored `[]`. Correct text with no card is the same failure mode as O2/O3 and follows O8: with six long sources the model answers but stops numbering.
- **O11d passed on 2026-12-09, and the card is byte-exact.** `What is the security deposit amount?` in the rebuilt app produced `SECTION 9 - DEPOSIT AND HANDOVER Security deposit: EUR 1,850 The deposit is held by Harbour Property Ltd in a protected account. Key…`, which is character-for-character what `snippetAround(page3, question)` returns (133 characters, one trailing ellipsis, cut at a word boundary). The old code would have shown the same first 140 characters of a 280-character preview, ending mid-word after `hando`.

#### Prompt and source-format experiments (2026-12-08)

Question: can `src/lib/local/chat.ts` be changed so the model emits `[n]` when it answers? Method: `.local-testing/ab-citation.mjs` rebuilds the six chunks that were on the device (lease pages 1–3 from the fixture source, plus the welcome letter and the two OCR texts), builds the prompt exactly as `askLocal` does, and calls `llama3.2:latest` through Ollama's OpenAI-compatible endpoint with no sampling overrides — the same request the app makes. Six answerable cases, six runs each.

| Variant | Change | Cited | Correct | Refusals |
|---|---|---|---|---|
| A | shipped prompt, unchanged | 25/30 | 30/30 | 0 |
| D | A + reminder and worked example **after** the sources | 28/30 | 27/30 | 2 (both passport expiry) |
| E | A + one-line source headers | 26/30 | 28/30 | 0 |
| C | D + sources compressed to 200-character windows (5 runs per case) | 25/25 | 21/25 | 0 |

Per case, variant A: deposit 6/6 cited and correct, passport expiry 6/6 and 6/6, insurance 4/6 and 6/6, welcome account reference 3/6 and 6/6, key handover 6/6 and 6/6, landlord email 0/6 and 0/6.

The `[n]` instruction is therefore **already at the ceiling** for this model: 83% of answers carry a marker before any prompt change, and the two cases that lagged (insurance 4/6, welcome 3/6) move by ±1–3 out of 30 under every variant, which is inside sampling noise at temperature 0.8.

Two changes looked like improvements and are rejected on evidence:

- **A trailing reminder costs refusals elsewhere.** It fixed the two weakest cases (welcome 3/6 → 6/6, insurance 4/6 → 6/6) but passport expiry fell from 6/6 to 3/6 correct with 2 refusals. The added line offers the model a ready-made refusal sentence, and it takes it.
- **Compressed sources lose facts.** Trimming each chunk to the 200-character window around the match still cited 25/25 but answered correctly only 21/25 — the passport expiry date in particular was cut away (1 of 5).

#### Why O11 produced no marker

Replaying O11's own transcript shape — four refusals in the assistant's voice, then the question — reproduces it. With that history, variant A answered 7/8 times (1 refusal) but cited only 4/8; variant D answered 5/8 and cited 3/8. The four answers that did cite were worse than uncited, because they pointed at the **wrong source**:

- `The landlord's contact information is available in document [4], page 1` — `[4]` is `welcome-letter.docx`.
- `According to the document [2], SECTION 10 - CONTACT` — SECTION 10 is on lease page **3**, so `[2]` attributes it to the wrong page of the right file.

`validCitationNumbers` cannot catch this: both numbers are in the supplied set, so the wrong card renders as if it were correct. That is the strongest argument against synthesising markers in code — a guessed marker is a false attribution, and the UI has no way to tell it from a real one.

Conclusion: **model-bound**, and confirmed by swapping the model on 2026-12-09 — see O13. llama3.2:3b answers this question 0 times in 41 single-turn trials across five prompt variants, so there is no prompt, source-format or source-window change that can make the citation appear on an answer that is never produced. The shipped prompt is already near its citation ceiling, and both candidate changes trade a real regression for a noise-level gain. `chat.ts` is unchanged; the harness stays in `.local-testing/` so the comparison can be re-run unchanged against another model.

#### Follow-ups

- Prove O11d with `What is the security deposit amount?`, which cited on every attempt so far. A head-anchored preview is enough: the card should now end in `…` at a word boundary instead of a hard cut at 140 characters.
- Then re-run this question against `llama3.1:8b`; the refusing is a model-size problem and the retry loop is the symptom users will actually hit.
- Prompt wording is settled: the experiments above rule out both a trailing citation reminder and compact headers, and rule out trimming source text. What remains is fewer sources or a retry when the first answer is refusal-shaped — a behaviour change, not a prompt fix, and still an open decision.
- A wrong-source marker (`[2]` for lease page 3, `[4]` for a welcome-letter fact) cannot be detected client-side, because the number is legitimately in the supplied set. Any future mitigation has to prevent the bad answer, not validate the citation afterwards.

### 2026-12-09 — the model echoes the source header into the answer (O12)

| # | Check | Expected | Observed | Cause |
|---|---|---|---|---|
| O12a | a cited answer's wording | a sentence ending in a marker | `The security deposit amount is EUR 1,850, as stated in [1] Document: "lease-agreement-3-pages.pdf" (Property), page 3 [1].` | model copying the source header |
| O12b | the card and chips for that answer | one chip, correct source | two `[1]` chips, both resolving to page 3 of the lease | pass |
| O12c | the same answer with `llama3.1:8b` | no echoed header | 36 answers across three prompts, none echoed the header | resolved by the model |

#### Evidence

- **The echoed text is the prompt's header line, verbatim.** Sources are introduced as `[1] Document: "<name>" (<category>), page <n>`, and the model continues that literal string inside its own sentence. The citation is still correct, so this is cosmetic noise in the answer, not a retrieval or attribution fault.
- **It disappears at 8B.** Not one of the 36 `llama3.1:8b` answers contained `Document: "` — the echo is a 3B copying quirk, not a prompt defect. No code change is justified; the render-time strip described above stays unused.
- **It is the one visible downside of the header format, and it is not worth a prompt change.** The A/B matrix above shows every header rewording stays inside sampling noise on citation rate while risking accuracy, so the cheaper fix — if it is ever worth making — is to strip a header echo at render time, leaving stored text and markers untouched.

#### Follow-ups

- Closed: 8B answers did not echo the header, so neither the prompt nor `Cited` changes.

### 2026-12-09 — llama3.1:8b closes O11 and exposes two new defects (O13)

Same harness, `MODEL=llama3.1:8b`, six cases, six runs, variants A/B/C — 36 answerable answers per variant.

| Variant | Change | Cited | Correct | Refused |
|---|---|---|---|---|
| A | shipped prompt | 36/36 | 34/36 | 0 |
| B | trailing reminder | 36/36 | 36/36 | 0 |
| C | compressed sources | 36/36 | 36/36 by regex | 0, but 6/6 partial — see O13f |

Per case, variant A: deposit 6/6, passport expiry 6/6, insurance 6/6, welcome account reference 6/6, key handover 5/6, landlord email 6/6.

| # | Check | Expected | Observed | Cause |
|---|---|---|---|---|
| O13a | landlord-email question | answer with `[3]` | 18/18 answered across the three variants, every one citing `[3]` | resolved |
| O13b | a `[n]` marker on every answer | all answers marked | 36/36 | resolved |
| O13c | refusal rate | 0 | 0/36 | resolved |
| O13d | deposit cited to its own chunk | `[3]` (lease page 3) | `[3]` 4/6; `[4]` 2/6 on A and 4/6 on B — `[4]` is `welcome-letter.docx` | defect: wrong source |
| O13e | days remaining, which the prompt asks for | 17 days | `20 days`, `26 days`, and `40 days` for the insurance (actual 81) | defect: arithmetic |
| O13f | compressed sources vs the insurance expiry | policy number **and** expiry | policy number cited, then `I couldn't find the expiration date` 6/6 | C disqualified |
| O13g | marker numbers stay in range | 1–6 | `leases@harbour-property.test [10]` once | defect: invented number |

#### Evidence

- **O11 is closed by the model, not the prompt.** The landlord question that refused 41/41 times on 3B was answered 18/18 times here, with a marker every time; the prompt was byte-identical. The `chat.ts` conclusion stands: the defect was llama3.2:3b's capacity.
- **8B trades refusals for wrong source numbers.** Citing the deposit to `[4]` (the welcome letter) is the exact failure mode seen at 3B under refusal-primed history, now appearing on an easy in-source fact. Both numbers are legitimately in the supplied set, so `validCitationNumbers` keeps them and the wrong document's card renders. A refusal is visibly safe by comparison; a wrong card is not.
- **It now attempts the days-remaining rule and gets it wrong.** 26/12/2026 minus 2026-12-09 is 17 days; the model said "approximately 20 days" and "26 days". For the insurance it said "40 days from today" against an actual 81. The UI's own badge arithmetic is correct (`Expires in 19d` on 2026-12-07), so the model is the only wrong calculator in the path.
- **C's compression cut the answer away.** The 200-character window landed on `RENT AND INSURANCE` and stopped before `Building insurance valid until: 2027-02-28`, so six of six answers gave the policy number and then refused the expiry. This is the same effect behind the 21/25 correctness at 3B, and it disqualifies source trimming at both model sizes.
- **B self-corrects in the answer** (`… EUR 1,850 [4] is incorrect, the correct source is [3].`) and still cites `[4]` in four of six deposit answers. Rejected at both sizes.
- **A's two misses are formatting, not facts**: one passport answer used `2026-12-26` instead of `26/12/2026`, and one handover answer emitted `The key handover date is [3].` with no value.

#### Follow-ups

- Recommend an 8B-class chat model for the Local edition. `DEFAULT_AI.chatModel` is still `llama3.2` and the Settings hint says `ollama pull llama3.2`, so a fresh install lands on the model that refuses one question in three. The cost is a 4.9 GB download — a product decision, not applied.
- Compute the days-remaining figure in code and inject it (`Days until expiry: 17` in the details block) instead of asking the model to subtract dates. Then re-run O13e.
- Keep prompt A; B and C are rejected at both model sizes.

### 2026-12-08 — fixes applied in source (desktop rebuild required)

Three changes in `src/lib/local/`, each traceable to an observation above. They are **not** in the installed build yet: the app is bundled from `desktop/`, so they appear after `npm install && node desktop/build-installers.mjs` (see `desktop/BUILD-INSTALLERS.md`; output lands in `desktop-release/`), or immediately under `bun dev` at `/local`.

| Finding | Change | Files |
|---|---|---|
| O10e — a noise image was stored as readable | `isReadable()` requires 20 non-whitespace characters after OCR. Unreadable PDF pages become `null` so page numbers stay aligned; a document with no readable page now fails with `No readable text found` | `text.ts`, `extract.ts` |
| O5 — the card quoted the chunk head | `snippetAround()` builds a 140-character preview centred on the longest matching query term, snaps to word boundaries and marks truncation with `…`; the card now renders the snippet as stored instead of re-slicing it to 140 | `text.ts`, `chat.ts`, `ChatPage.tsx` |
| O7 — the vector query came from old turns | The vector query is the current question plus at most 400 characters from the two previous user turns, instead of three concatenated turns | `chat.ts` |

Verification: `src/lib/local/text.test.ts` covers the readability threshold and the snippet window — including a regression case on the 347-character lease page-3 chunk asserting the address survives the default length — and the whole suite passes — 8 files, 70 tests (`npx vitest run`), including the pre-existing `local.test.ts` assertions on retrieval, backup encryption, service-worker registration and `readerFor`. `tsc --noEmit` reports zero errors across the project, and `vite build -c desktop/vite.config.ts` bundles the desktop app in under a second (3 MB of app code; 55 MB once step 2 copies the OCR assets) — steps 2–3 of `build-installers.mjs`. Only step 4, packaging the installers, needs Electron downloads from GitHub and therefore a normal network.

Consequences to expect on a rebuilt build:

- Re-uploading `unreadable.png` produces `Failed: No readable text found`; the copy already stored in the app is still `ready` with junk text and needs **Re-read** or deletion.
- The `[2]` card from O5 now quotes `Notices to the landlord: leases@harbour-property.test` instead of the deposit paragraph. Chats saved before the change still hold the old 280-character snippet, so re-ask the question to see the new one.
- A sparse page (text layer and OCR both under 20 non-whitespace characters) now contributes no chunks. That is the intended trade, but it is the one behaviour change that could drop a near-empty cover page from search.
- Not applied: reducing the retrieval `limit` or capping source text for small chat models (O8 follow-up). That is a recall trade-off, left as an open decision.

