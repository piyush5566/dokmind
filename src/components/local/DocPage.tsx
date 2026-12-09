import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CATEGORIES } from "@/lib/docs";
import { ldb, deleteDoc } from "@/lib/local/db";
import { processLocal } from "@/lib/local/extract";
import { APP_NAME, DESKTOP } from "@/lib/edition";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";


export function LocalDoc() {
  const { id } = useParams({ from: "/local/doc/$id" });
  const { page } = useSearch({ from: "/local/doc/$id" });
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ["local-doc", id], queryFn: async () => { return { doc: await ldb.get("docs", id), file: await ldb.get("files", id) }; } });
  const [url, setUrl] = useState<string>();
  const [form, setForm] = useState({ category: "Other", expiry: "", notes: "" });
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (!data?.file) return;
    const u = URL.createObjectURL(data.file.blob); setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [data?.file]);
  useEffect(() => { if (data?.doc) setForm({ category: data.doc.category, expiry: data.doc.expiry ?? "", notes: data.doc.notes }); }, [data?.doc]);
  if (!data) return null;
  if (!data.doc) return <p>Document not found on this device.</p>;
  const doc = data.doc;

  const save = async () => {
    await ldb.put("docs", { ...((await ldb.get("docs", id)) ?? doc), category: form.category, expiry: form.expiry || null, notes: form.notes });
    qc.invalidateQueries(); toast.success("Saved");
  };
  const retry = async () => {
    if (!data.file) return;
    await processLocal({ ...doc, status: "processing" }, data.file.blob, setBusy); setBusy("");
    qc.invalidateQueries();
  };
  const setLocalOnly = async (v: boolean) => {
    await ldb.put("docs", { ...((await ldb.get("docs", id)) ?? doc), localOnly: v }); qc.invalidateQueries();
    toast.success(v ? `This document will never be sent to Cloud AI or ${APP_NAME} Cloud` : "Cloud steps may now use this document");
  };
  const moveToCloud = async () => {
    if (!data.file) return;
    if (!confirm(`Upload this file to your ${APP_NAME} Cloud library? It will be stored and read in the cloud.`)) return;
    try {
      await (await import("@/lib/routing/cloud")).uploadToCloud({ ...doc, category: form.category, expiry: form.expiry || null, notes: form.notes }, data.file.blob, setBusy);
      setBusy("");
      if (confirm(`Copied to ${APP_NAME} Cloud. Remove the copy on this device too?`)) { await deleteDoc(id); qc.invalidateQueries(); navigate({ to: "/local" }); return; }
      toast.success(`Copied to ${APP_NAME} Cloud`);
    } catch (e) { setBusy(""); toast.error(e instanceof Error ? e.message : "Upload failed"); }
  };
  const remove = async () => {
    if (!confirm("Delete this document, its search data and answers that quoted it?")) return;
    await deleteDoc(id); qc.invalidateQueries(); navigate({ to: "/local" });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="min-h-[60vh] overflow-hidden rounded-xl border border-border bg-card">
        {url && (doc.mime === "application/pdf" ? <iframe title={doc.name} src={`${url}#page=${page ?? 1}`} className="h-[75vh] w-full" />
          : doc.mime.startsWith("image/") ? <img src={url} alt={doc.name} className="w-full" />
          : <div className="p-6 text-sm">Word documents can't be previewed. <a className="underline" href={url} download={doc.name}>Download</a></div>)}
      </div>
      <aside className="space-y-4">
        <h1 className="break-words text-xl font-semibold">{doc.name}</h1>
        <p className="text-sm text-muted-foreground">{doc.status === "ready" ? `${doc.pages} page(s) read` : doc.status === "failed" ? `Failed: ${doc.error}` : busy || "Processing…"}</p>
        <div className="space-y-1.5"><Label>Category</Label>
          <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
        </div>
        <div className="space-y-1.5"><Label>Expiry date</Label><Input type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} /></div>
        <div className="space-y-1.5"><Label>Notes</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
        <label className="flex items-start gap-3 rounded-lg border border-border p-3 text-sm">
          <Switch checked={!!doc.localOnly} onCheckedChange={setLocalOnly} aria-label="Keep local only" />
          <span><span className="font-medium">Keep local only</span><br /><span className="text-xs text-muted-foreground">Never sent to Cloud AI or {APP_NAME} Cloud, even when a step is set to Cloud.</span></span>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button onClick={save}>Save</Button>
          {doc.status !== "processing" && <Button variant="outline" onClick={retry}>{doc.status === "failed" ? "Retry" : "Re-read"}</Button>}
          {url && <Button variant="outline" asChild><a href={url} download={doc.name}>Download</a></Button>}
          {!DESKTOP && !doc.localOnly && data.file && <Button variant="outline" onClick={moveToCloud} disabled={!!busy}>Move to {APP_NAME} Cloud</Button>}
          <Button variant="destructive" onClick={remove}>Delete</Button>
        </div>
      </aside>
    </div>
  );
}

export const validateDocSearch = (s: Record<string, unknown>): { page?: number | undefined } => (typeof s["page"] === "number" ? { page: s["page"] } : {});
