# Privacy and security hardening

Already in place: row-level rules on all 8 tables, a private file bucket with owner/shared file rules, search limited to documents you can access (signed-in user only), and an update rule that stops anyone from changing a document's owner. This plan closes the remaining gaps.

## 1. Table access rules
- Confirm with the linter and a live query that row-level security is on for every table.
- Block signed-out visitors from running the access-check, search and invite functions. By default, everyone can run them.
- Saved chat messages: people can only add or delete their own. No editing, so sources can't be faked later.

## 2. File storage
- Re-check that the bucket is private. Overwriting is already blocked because no update rule exists.
- Download links last 60 seconds, and the viewer gets a fresh link when one expires.

## 3. Chat retrieval
- Second check in server code: drop any passage whose document isn't in the user's accessible list.
- Rebuild past messages from the saved history on the server and ignore what the browser sends, so nobody can inject fake answers or sources.

## 4. Losing access and full delete
- One shared cleanup for when someone loses access to a document (deleted, unshared, category unshared, or member removed). It removes the quoted snippets and source cards from the chats of everyone who lost access, the owner included when the document is deleted, and leaves a "source removed" note so conversations stay readable.
- "Delete document" (owner only): records first (passages, search data, reminders), then the file, then the chat cleanup. Any file left behind is retried on the next delete.
- Library and the Document page use it, with a confirmation that explains what gets removed.

## 5. Settings: privacy notice and data controls
- Short notice covering what is stored, that files are private, that text goes to the AI only to read documents and answer questions, and who sees shared items. The analytics wording follows the real setting and lists only the tools the app actually uses.
- Controls, each with a confirmation: delete all chat history, delete all documents (keeps the account; the daily processing limit isn't reset), and delete account (already there).

## Verification
- Database tests with test accounts: another user can't read your documents, passages, files or chats. A family member sees only shared items. Signed-out visitors see nothing.
- Tests for unshare, member removal and document delete: the quoted snippets disappear from the affected chats.
- Test accounts and their files are removed afterwards.

## Technical details
- Migration: `revoke execute ... from public, anon` on the security-definer functions. Replace the messages `for all` policy with insert and delete policies only. Add a GIN index on `(message->'metadata'->'citations')` for citation lookups.
- `chat.server.ts`: load history from `messages` by session and keep only the new user message from the body. Filter `match_chunks` results against `accessible_document_ids`.
- Server functions (requireSupabaseAuth, verify ownership with the user client, then use the admin client loaded inside the handler): `deleteDocument`, `revokeAccess(docIds, userIds)`, `deleteAllChats`, `deleteAllDocuments`. Unshare and member-removal flows call `revokeAccess`.
- Signed URLs: `createSignedUrl(path, 60)` plus a refresh-on-error handler in the viewer.
