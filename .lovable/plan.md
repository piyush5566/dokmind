# Privacy and security hardening

Most of this already exists (row-level rules on every table, private file storage with owner/shared rules, retrieval limited to accessible documents, cascading deletes). This plan closes the remaining gaps and verifies everything with tests.

## 1. Table access rules (audit + tighten)
- Confirm row-level security is on for all 8 tables with the linter and a query.
- Remove execute rights on the access-check and search functions from signed-out visitors (Postgres grants them to everyone by default).
- Stop the search function from trusting any caller input for identity: it keeps using the signed-in user only, and returns nothing when signed out.
- Prevent owners from editing `owner_id` on documents (trigger), so a document can't be moved into someone else's account.

## 2. File storage
- Bucket is already private; re-check its setting and the three file rules (upload only into your own folder, read if you can access the document, delete only your own).
- Add an update rule that blocks overwriting files, and make download links short-lived (60 seconds).

## 3. Chat retrieval
- Already limited to documents the user may see; add a second check in the server code that drops any returned passage whose document isn't in the user's accessible list.
- When a family member loses access (unshared or removed), their earlier chat answers no longer open that document's source.

## 4. Full document delete
- New server action "Delete document": removes the file, its passages and search data, reminders, and every chat message that cited it (chats left empty are deleted too). Only the owner can run it.
- Document page and Library use it, with a confirmation explaining exactly what is removed.

## 5. Settings: privacy notice and data controls
- Short privacy notice: what is stored, that files are private, that text is sent to the AI service only to read and answer, who can see shared items, and that Lovable's analytics uses no cookies.
- Controls: delete all chat history, delete all documents (keep account), delete account (exists). Each with a confirmation.

## Verification
- Database tests with two test accounts: user B cannot read A's documents, passages, files or chats; family member sees only shared items; signed-out sees nothing.
- Unit test for the delete action and the retrieval filter. Remove test accounts and their files afterwards.

## Technical details
- One migration: `revoke execute ... from public, anon` on security-definer functions; `before update` trigger on documents rejecting owner_id change; `storage.objects` no-update policy.
- `deleteDocument` server fn (requireSupabaseAuth, owner check via user client, then admin cleanup of messages whose `message` jsonb citations reference the doc id).
- `deleteAllChats`, `deleteAllDocuments` server fns reusing the same cleanup.
