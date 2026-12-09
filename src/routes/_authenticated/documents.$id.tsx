import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, BellPlus, Download, Loader2, RefreshCw, Sparkle, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@/hooks/use-user";
import { useProfiles, type DocRow } from "@/hooks/use-documents";
import { useProcessDocument } from "@/hooks/use-process";
import { ExpiryBadge, SharedBadge, StatusBadge } from "@/components/app/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { CATEGORIES, formatBytes } from "@/lib/docs";
import { useServerFn } from "@tanstack/react-start";
import { deleteDocument, syncChatAccess } from "@/lib/privacy.functions";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/_authenticated/documents/$id")({
  validateSearch: (s: Record<string, unknown>) => ({ page: s["page"] ? Number(s["page"]) || undefined : undefined }),
  head: () => ({ meta: [{ title: `Document — ${APP_NAME}` }, { name: "description", content: "View a document and its details." }] }),
  component: DocumentPage,
});

function DocumentPage() {
  const { id } = Route.useParams();
  const { page } = Route.useSearch();
  const { data: me } = useUser();
  const { data: names = {} } = useProfiles();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const process = useProcessDocument();
  const [retrying, setRetrying] = useState(false);
  const delDoc = useServerFn(deleteDocument);
  const syncChats = useServerFn(syncChatAccess);

  const docQ = useQuery({
    queryKey: ["document", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("documents").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data as DocRow | null;
    },
    refetchInterval: (q) => (["processing", "pending"].includes((q.state.data as DocRow | null)?.status ?? "") ? 4000 : false),
  });
  const doc = docQ.data;
  const mine = !!doc && doc.owner_id === me?.user.id;

  const urlQ = useQuery({
    queryKey: ["signed", doc?.file_path],
    enabled: !!doc,
    staleTime: 50_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(doc!.file_path, 60);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  const chunksQ = useQuery({
    queryKey: ["chunks", id],
    enabled: doc?.status === "ready",
    queryFn: async () => (await supabase.from("document_chunks").select("page,chunk_index,content").eq("document_id", id).order("page").order("chunk_index")).data ?? [],
  });
  const remindersQ = useQuery({
    queryKey: ["reminders", id],
    queryFn: async () => (await supabase.from("reminders").select("*").eq("document_id", id).order("remind_on")).data ?? [],
  });

  const save = useMutation({
    mutationFn: async (patch: Partial<DocRow>) => {
      const { error } = await supabase.from("documents").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      if ((patch.is_shared === false && doc?.is_shared) || (patch.category && patch.category !== doc?.category)) await syncChats().catch(() => {});
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["document", id] }); qc.invalidateQueries({ queryKey: ["documents"] }); toast.success("Saved"); },
    onError: (e) => toast.error(e.message),
  });

  const remove = async () => {
    if (!doc) return;
    try { await delDoc({ data: { documentId: id } }); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); return; }
    qc.invalidateQueries({ queryKey: ["sessions"] });
    qc.invalidateQueries({ queryKey: ["documents"] });
    toast.success("Document deleted");
    navigate({ to: "/library", search: { category: undefined } });
  };

  const retry = async () => {
    setRetrying(true);
    await supabase.from("documents").update({ status: "pending", error: null }).eq("id", id);
    const r = await process(id).catch((e) => ({ status: "failed" as const, error: e.message }));
    setRetrying(false);
    if (r.status === "failed") toast.error("error" in r ? r.error : "Processing failed");
  };

  const [copying, setCopying] = useState("");
  const copyToDevice = async () => {
    setCopying("Downloading");
    try {
      const { data: blob, error } = await supabase.storage.from("documents").download(doc!.file_path);
      if (error || !blob) throw new Error(error?.message ?? "Download failed");
      const { copyToDevice } = await import("@/lib/local/import-cloud");
      await copyToDevice({ name: doc!.file_path.split("/").pop() ?? doc!.name, mime: doc!.mime_type, category: doc!.category, expiry: doc!.expiry_date, notes: doc!.notes }, blob, setCopying);
      toast.success(`Saved to ${APP_NAME} Local on this device. Open it from Local mode.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Copy failed"); }
    setCopying("");
  };
  const download = async () => {
    const { data, error } = await supabase.storage.from("documents").createSignedUrl(doc!.file_path, 60, { download: true });
    if (error) { toast.error(error.message); return; }
    window.location.href = data.signedUrl;
  };

  if (docQ.isLoading) return <p className="p-10 text-sm text-muted-foreground">Loading…</p>;
  if (!doc) return <div className="p-10"><p>This document doesn't exist or isn't shared with you.</p><Link to="/library" search={{ category: undefined }} className="mt-2 inline-block text-primary underline">Back to library</Link></div>;

  const pages = new Map<number, string[]>();
  for (const c of chunksQ.data ?? []) pages.set(c.page, [...(pages.get(c.page) ?? []), c.content.replace(/^\[[^\]]*\]\n/, "")]);

  return (
    <div className="px-6 py-6 md:px-10">
      <Link to="/library" search={{ category: undefined }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Library</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">{doc.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{doc.category}</span>·<span>{formatBytes(doc.size_bytes)}</span>·<span>{doc.page_count ?? "–"} page(s)</span>·
            <span>Owner: {mine ? "You" : names[doc.owner_id] ?? "Family member"}</span>
            {doc.is_shared && <SharedBadge />}<StatusBadge status={doc.status} /><ExpiryBadge date={doc.expiry_date} />
          </div>
          {!mine && <p className="mt-2 text-xs text-muted-foreground">Shared with you · view and ask only</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={download}><Download className="size-4" /> Download</Button>
          <Button variant="outline" onClick={copyToDevice} disabled={!!copying}>{copying ? <Loader2 className="size-4 animate-spin" /> : null}{copying || "Copy to this device"}</Button>
          {mine && (
            <AlertDialog>
              <AlertDialogTrigger asChild><Button variant="outline"><Trash2 className="size-4" /> Delete</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>Delete this document?</AlertDialogTitle><AlertDialogDescription>The file, its extracted text and search data, reminders and sharing are removed permanently. Chat answers that quoted it are replaced with a short note, for you and your family.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={remove}>Delete</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {doc.status === "failed" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/8 p-4 text-sm">
          <span className="flex items-center gap-2 text-destructive"><AlertTriangle className="size-4" /> {doc.error ?? "Processing failed"}</span>
          {mine && <Button size="sm" variant="outline" onClick={retry} disabled={retrying}><RefreshCw className="size-4" /> Retry</Button>}
        </div>
      )}
      {(doc.status === "processing" || doc.status === "pending") && (
        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-4 text-sm">
          <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Reading pages… {doc.processed_pages}/{doc.page_count ?? "?"}</span>
          {mine && <Button size="sm" variant="ghost" onClick={retry} disabled={retrying}>Resume</Button>}
        </div>
      )}
      {mine && (doc.suggested_category && doc.suggested_category !== doc.category || doc.suggested_expiry && doc.suggested_expiry !== doc.expiry_date) && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-accent p-4 text-sm text-accent-foreground">
          <Sparkle className="size-4" />
          <span className="flex-1">
            {APP_NAME} suggests{doc.suggested_category && doc.suggested_category !== doc.category ? ` category "${doc.suggested_category}"` : ""}
            {doc.suggested_expiry && doc.suggested_expiry !== doc.expiry_date ? ` expiry date ${doc.suggested_expiry}` : ""}.
          </span>
          <Button size="sm" onClick={() => save.mutate({ category: doc.suggested_category ?? doc.category, expiry_date: doc.suggested_expiry ?? doc.expiry_date })}>Apply</Button>
          <Button size="sm" variant="ghost" onClick={() => save.mutate({ suggested_category: doc.category, suggested_expiry: doc.expiry_date })}>Dismiss</Button>
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <div className="overflow-hidden rounded-xl border border-border bg-card xl:col-span-3">
          {!urlQ.data ? (
            <div className="flex h-[70vh] items-center justify-center text-sm text-muted-foreground">Loading preview…</div>
          ) : doc.mime_type === "application/pdf" ? (
            <iframe title={doc.name} src={`${urlQ.data}#page=${page ?? 1}`} className="h-[75vh] w-full" />
          ) : doc.mime_type.startsWith("image/") ? (
            <img src={urlQ.data} alt={doc.name} className="max-h-[75vh] w-full object-contain" />
          ) : (
            <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">Word documents can't be previewed here.<Button variant="outline" onClick={download}>Download</Button></div>
          )}
        </div>
        <div className="xl:col-span-2">
          <Tabs defaultValue={page ? "text" : "details"}>
            <TabsList><TabsTrigger value="details">Details</TabsTrigger><TabsTrigger value="text">Extracted text</TabsTrigger><TabsTrigger value="reminders">Reminders</TabsTrigger></TabsList>
            <TabsContent value="details"><DetailsForm doc={doc} mine={mine} onSave={(p) => save.mutate(p)} /></TabsContent>
            <TabsContent value="text" className="max-h-[70vh] space-y-4 overflow-y-auto rounded-xl border border-border bg-card p-4">
              {doc.unreadable_pages?.length > 0 && <p className="flex items-center gap-2 rounded-md bg-warning/20 p-2 text-xs"><AlertTriangle className="size-3.5" /> Couldn't read page(s) {doc.unreadable_pages.join(", ")}. Answers won't include them.</p>}
              {pages.size === 0 && <p className="text-sm text-muted-foreground">{doc.status === "ready" ? "No text found." : "Text appears once processing finishes."}</p>}
              {[...pages.entries()].map(([p, texts]) => (
                <div key={p} id={`page-${p}`} className={p === page ? "rounded-lg ring-2 ring-primary/50 p-2" : "p-2"}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Page {p}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm">{texts[0]}{texts.slice(1).map((t) => t.slice(200)).join("")}</p>
                </div>
              ))}
            </TabsContent>
            <TabsContent value="reminders"><Reminders docId={id} items={remindersQ.data ?? []} userId={me?.user.id} /></TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

function DetailsForm({ doc, mine, onSave }: { doc: DocRow; mine: boolean; onSave: (p: Partial<DocRow>) => void }) {
  const [f, setF] = useState({ name: doc.name, category: doc.category, expiry_date: doc.expiry_date ?? "", notes: doc.notes ?? "", is_shared: doc.is_shared });
  useEffect(() => setF({ name: doc.name, category: doc.category, expiry_date: doc.expiry_date ?? "", notes: doc.notes ?? "", is_shared: doc.is_shared }), [doc]);
  return (
    <form
      className="space-y-4 rounded-xl border border-border bg-card p-5"
      onSubmit={(e) => { e.preventDefault(); onSave({ ...f, expiry_date: f.expiry_date || null, notes: f.notes || null }); }}
    >
      <fieldset disabled={!mine} className="space-y-4">
        <div className="space-y-1.5"><Label>Name</Label><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></div>
        <div className="space-y-1.5"><Label>Category</Label>
          <Select value={f.category} onValueChange={(v) => setF({ ...f, category: v })} disabled={!mine}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label>Expiry date</Label><Input type="date" value={f.expiry_date} onChange={(e) => setF({ ...f, expiry_date: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Notes</Label><Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></div>
        <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">Share with family<Switch checked={f.is_shared} onCheckedChange={(v) => setF({ ...f, is_shared: v })} disabled={!mine} /></label>
      </fieldset>
      {mine && <Button type="submit">Save changes</Button>}
    </form>
  );
}

function Reminders({ docId, items, userId }: { docId: string; items: { id: string; remind_on: string; note: string | null; done: boolean }[]; userId: string | undefined }) {
  const qc = useQueryClient();
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const refresh = () => { qc.invalidateQueries({ queryKey: ["reminders"] }); };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    const { error } = await supabase.from("reminders").insert({ document_id: docId, user_id: userId, remind_on: date, note: note || null });
    if (error) { toast.error(error.message); return; }
    setDate(""); setNote(""); refresh();
  };
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-5">
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5"><Label>Remind me on</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></div>
        <div className="min-w-32 flex-1 space-y-1.5"><Label>Note</Label><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Renew at office" /></div>
        <Button type="submit"><BellPlus className="size-4" /> Add</Button>
      </form>
      <p className="text-xs text-muted-foreground">Reminders show on your dashboard.</p>
      <ul className="divide-y divide-border">
        {items.map((r) => (
          <li key={r.id} className="flex items-center justify-between py-2 text-sm">
            <span className={r.done ? "line-through text-muted-foreground" : ""}>{r.remind_on}{r.note ? ` · ${r.note}` : ""}</span>
            <span className="flex gap-1">
              <Button size="sm" variant="ghost" onClick={async () => { await supabase.from("reminders").update({ done: !r.done }).eq("id", r.id); refresh(); }}>{r.done ? "Undo" : "Done"}</Button>
              <Button size="sm" variant="ghost" aria-label="Delete reminder" onClick={async () => { await supabase.from("reminders").delete().eq("id", r.id); refresh(); }}><Trash2 className="size-3.5" /></Button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
