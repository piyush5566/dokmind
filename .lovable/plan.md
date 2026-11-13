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
- On upload: text is extracted (PDF text per page; images and scanned PDFs read by AI vision; DOCX via text extraction), split into chunks, and embedded for search
- On each question: search the user's own + shared chunks, give the AI only those passages, require it to cite them; answers with no matching source say so instead of guessing
- Family members: view + chat on shared items only; owners have full control
- Invites: member signs up with the invited email and is linked automatically (in-app invite link; sending real emails can be added later with an email domain)

## Technical details
- Tables: profiles, user_roles-free ownership model (owner = documents.owner_id), documents, document_chunks (pgvector embedding, page, doc_id), chat_sessions, messages (UIMessage JSON + citations), family_members (owner_id, member_email, member_id, status), shares (document or category), reminders. All with GRANTs + RLS via security-definer `can_access_document(uid, doc_id)`.
- Retrieval: SQL function `match_chunks(query_embedding, k)` scoped by access function.
- Server functions (createServerFn + requireSupabaseAuth) for ingestion and chat; chat streams via server route using AI SDK, Responses API, default chat model; embeddings with default embedding model; vision OCR for images.
- Citations: model outputs [n] markers mapped to retrieved chunks; stored with message.
- Chat UI built with AI Elements primitives.
- Expiry status computed from expiry_date; reminders shown in-app (no email sending in MVP).

## Open choices assumed
- Threaded chat history saved in the database
- Reminders are in-app only for now
