import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CATEGORIES } from "@/lib/docs";
import { db, deleteDoc } from "@/lib/local/db";
import { processLocal } from "@/lib/local/extract";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/local/doc/$id")({
  validateSearch: (s: Record<string, unknown>): { page?: number | undefined } => (typeof s["page"] === "number" ? { page: s["page"] } : {}),
  component: LocalDoc,
});

function LocalDoc() {
  const { id } = Route.useParams();
  const { page } = Route.useSearch();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ["local-doc", id], queryFn: async () => { const d = await db(); return { doc: await d.get("docs", id), file: await d.get("files", id) }; } });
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
    await (await db()).put("docs", { ...doc, category: form.category, expiry: form.expiry || null, notes: form.notes });
    qc.invalidateQueries(); toast.success("Saved");
  };
  const retry = async () => {
    if (!data.file) return;
    await processLocal({ ...doc, status: "processing" }, data.file.blob, setBusy); setBusy("");
    qc.invalidateQueries();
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
        <div className="flex flex-wrap gap-2">
          <Button onClick={save}>Save</Button>
          {doc.status !== "processing" && <Button variant="outline" onClick={retry}>{doc.status === "failed" ? "Retry" : "Re-read"}</Button>}
          {url && <Button variant="outline" asChild><a href={url} download={doc.name}>Download</a></Button>}
          <Button variant="destructive" onClick={remove}>Delete</Button>
        </div>
      </aside>
    </div>
  );
}
