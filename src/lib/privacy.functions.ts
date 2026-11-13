import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const isId = (s: unknown) => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

export const deleteDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { documentId: string }) => {
    if (!isId(input?.documentId)) throw new Error("Invalid document");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: doc } = await context.supabase.from("documents").select("id,file_path,owner_id").eq("id", data.documentId).maybeSingle();
    if (!doc || doc.owner_id !== context.userId) throw new Error("Only the owner can delete this document");
    const { deleteDocuments } = await import("./privacy.server");
    await deleteDocuments(context.userId, [doc]);
    return { ok: true };
  });

export const deleteAllDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: docs } = await context.supabase.from("documents").select("id,file_path").eq("owner_id", context.userId);
    const { deleteDocuments } = await import("./privacy.server");
    for (let i = 0; i < (docs ?? []).length; i += 50) await deleteDocuments(context.userId, docs!.slice(i, i + 50));
    return { deleted: docs?.length ?? 0 };
  });

/** Call after any sharing change (unshare, category unshare, member removed or left). */
export const syncChatAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { syncChatsFor } = await import("./privacy.server");
    return { redacted: await syncChatsFor(context.userId) };
  });
