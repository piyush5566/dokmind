# DocMind — Personal & Family Document Intelligence

## What you get
A private vault where you upload family documents and chat with them. Every AI answer cites the exact document (and page) it came from, as clickable chips that open the source.

## Screens
1. Sign in / Sign up (email + password), plus password reset
2. Dashboard — counts by category, "expiring in 30/60/90 days" with red/yellow badges, upcoming reminders, recent chats
3. Library — grid/list toggle, search, filter by category / expiry status / owner, "shared" indicator
4. Upload — drag-and-drop (PDF, JPG, PNG, DOCX), set category, expiry date, notes, share toggle; shows processing progress
5. Document viewer — preview (PDF/image), download, edit details, reminders, extracted text, sharing
6. AI Chat (hero) — threaded conversations with sidebar list, each thread its own link; answers stream in with numbered citation chips + snippet cards; clicking opens the document at the cited page
7. Family — invite by email, list members, share individual documents or whole categories, revoke
8. Profile / Settings — name, avatar, dark mode, password change

## Design
Calm "archive" feel: warm paper background, deep ink-green primary, amber/red for expiry states, serif display headings with a clean sans body. Sidebar navigation, subtle motion, full dark mode.

## How it works
- Lovable Cloud for accounts, database, and file storage (private bucket)
- On upload: text is extracted (PDFs and images read page-by-page by the AI; DOCX parsed directly), split into chunks, and embedded for search
- On each question: search the user's own + shared chunks, give the AI only those passages, require it to cite them; answers with no matching source say so instead of guessing
- Family members: view + chat on shared items only; owners have full control
- Invites: single-use, expiring invite token link; accepted only by a signed-in user whose verified email matches (no auto-linking by email alone). Real invite emails can be added later.

## Technical details
- Tables: profiles, documents (owner_id, status: pending|processing|ready|failed, error), document_chunks (pgvector embedding, page, doc_id), chat_sessions, messages (UIMessage JSON + citations), family_members (owner_id, member_email, member_id, status), shares (document or category), reminders. All with GRANTs + RLS via security-definer `can_access_document(uid, doc_id)`.
- Retrieval: SQL function `match_chunks(query_embedding, query_text, k, category?, date_from?, date_to?)` — hybrid vector + full-text search with optional filters, scoped by access function.
- Server functions (createServerFn + requireSupabaseAuth) for ingestion and chat; chat streams via server route using AI SDK, Responses API, default chat model; embeddings with default embedding model; vision OCR for images.
- Citations: model outputs [n] markers mapped to retrieved chunks; stored with message.
- Chat UI built with AI Elements primitives.
- Expiry status computed from expiry_date; reminders shown in-app (no email sending in MVP).

## Review fixes (risks addressed)
- Server runtime has no Node APIs: no pdf.js/mammoth Node builds. PDFs and images are read by the AI model page-by-page (returns per-page text); DOCX parsed with a Worker-safe zip/XML reader.
- Request time limits: ingestion is not done in the upload request. Upload sets status=pending, then a separate processing call handles pages in small batches and is resumable; UI polls status and shows retry on failure.
- Embedding batches are bounded; vectors aligned by index; same model/dimensions for chunks and queries; HNSW index.
- Citation trust: model may only cite provided chunk ids; server drops any [n] not in the retrieved set; if no chunk passes the similarity threshold and no document details match the question's filters, answer "not found in your documents" without calling the model.
- Access control in one place: `can_access_document` used by documents, chunks, storage objects and match_chunks; category shares apply to future documents too; revoking a member removes access immediately.
- Files: private bucket, short-lived signed URLs only, 20 MB limit, MIME + extension check, path = owner_id/doc_id.
- Deleting a document removes its chunks, reminders, shares and the stored file.
- Chat sessions are always private to their creator, even when citing shared documents.
- Sensitive data (Aadhaar, passports): no document text in logs; only zero-retention AI models are used; deleting account purges everything.
- AI errors (rate limit, out of credits) shown clearly in chat and on failed documents.

- Questions like "summarize recent medical reports" or "when does my passport expire" need filters, not just similarity search: retrieval combines category/date/expiry filters with vector + keyword search, and expiry dates from document details are passed to the AI directly.
- Mixed-language documents (Hindi/English) and blurry scans: AI extraction keeps the original script and marks pages it couldn't read; low-confidence pages are flagged in the viewer.
- The AI suggests the category and expiry date during processing, and the user confirms them.
- Scanned PDFs are costly to read: 50-page limit per document and a per-user daily processing limit.
- Search speed with access rules: access checks happen once, before the vector search, and owner_id and document_id are indexed.

## Known limits (MVP)
- Reminders and invites are in-app only (seen when the app is opened); no emails until an email domain is set up.
- One owner per family group; members can't upload into the owner's library.

## Open choices assumed
- Threaded chat history saved in the database
