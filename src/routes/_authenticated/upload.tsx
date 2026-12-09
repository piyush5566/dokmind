import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CloudUpload, Loader2, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@/hooks/use-user";
import { useProcessDocument } from "@/hooks/use-process";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORIES, formatBytes, isAcceptedFile, MAX_FILE_BYTES } from "@/lib/docs";
import { APP_NAME } from "@/lib/edition";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/upload")({
  head: () => ({ meta: [{ title: `Upload — ${APP_NAME}` }, { name: "description", content: "Add documents to your vault." }] }),
  component: UploadPage,
});

type Item = { file: File; status: "queued" | "uploading" | "processing" | "done" | "failed"; progress: number; error?: string; id?: string };

function UploadPage() {
  const { data: me } = useUser();
  const process = useProcessDocument();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const [category, setCategory] = useState("Other");
  const [expiry, setExpiry] = useState("");
  const [notes, setNotes] = useState("");
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next: Item[] = [];
    for (const f of Array.from(files)) {
      if (!isAcceptedFile(f.name, f.type)) { toast.error(`${f.name}: only PDF, JPG, PNG or DOCX`); continue; }
      if (f.size > MAX_FILE_BYTES) { toast.error(`${f.name}: larger than 20 MB`); continue; }
      next.push({ file: f, status: "queued", progress: 0 });
    }
    setItems((p) => [...p, ...next]);
  };

  const update = (i: number, patch: Partial<Item>) => setItems((p) => p.map((it, j) => (j === i ? { ...it, ...patch } : it)));

  const start = async () => {
    const uid = me?.user.id ?? (await supabase.auth.getUser()).data.user?.id;
    if (!uid) { toast.error("Please sign in again"); return; }
    setBusy(true);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || it.status !== "queued") continue;
      const id = crypto.randomUUID();
      const safe = it.file.name.replace(/[^\w.\-]+/g, "_").slice(-120);
      const path = `${uid}/${id}/${safe}`;
      update(i, { status: "uploading", id });
      const { error: upErr } = await supabase.storage.from("documents").upload(path, it.file, { contentType: it.file.type });
      if (upErr) { update(i, { status: "failed", error: upErr.message }); continue; }
      const { error: insErr } = await supabase.from("documents").insert({
        id, owner_id: uid, name: it.file.name.replace(/\.[^.]+$/, ""), category, file_path: path, mime_type: it.file.type,
        size_bytes: it.file.size, expiry_date: expiry || null, notes: notes || null, is_shared: shared,
      });
      if (insErr) { await supabase.storage.from("documents").remove([path]); update(i, { status: "failed", error: insErr.message }); continue; }
      update(i, { status: "processing", progress: 5 });
      try {
        const r = await process(id, ({ processed, total }) => update(i, { progress: total ? Math.round((processed / total) * 100) : 50 }));
        if (r.status === "failed") update(i, { status: "failed", error: "error" in r ? r.error : "Processing failed" });
        else update(i, { status: "done", progress: 100 });
      } catch (e) {
        update(i, { status: "failed", error: e instanceof Error ? e.message : "Processing failed" });
      }
    }
    qc.invalidateQueries({ queryKey: ["documents"] });
    setBusy(false);
  };

  const allDone = items.length > 0 && items.every((i) => i.status === "done" || i.status === "failed");

  return (
    <div>
      <PageHeader title="Upload documents" description="PDF, JPG, PNG or DOCX · up to 20 MB · PDFs up to 50 pages" />
      <div className="grid gap-8 px-6 py-8 md:px-10 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
            className={cn("flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-card px-6 py-16 text-center transition", drag && "border-primary bg-accent")}
          >
            <CloudUpload className="size-10 text-primary" />
            <p className="mt-3 font-medium">Drop files here or click to choose</p>
            <p className="mt-1 text-sm text-muted-foreground">Text is read automatically, including scans and Hindi/English documents.</p>
          </button>
          <input ref={input} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.docx" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          <ul className="mt-6 space-y-3">
            {items.map((it, i) => (
              <li key={i} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center gap-3">
                  {it.status === "done" ? <CheckCircle2 className="size-5 text-success" /> : it.status === "failed" ? <XCircle className="size-5 text-destructive" /> : <Loader2 className={cn("size-5 text-muted-foreground", it.status !== "queued" && "animate-spin")} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{it.file.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(it.file.size)} · {it.status === "queued" ? "Ready" : it.status === "uploading" ? "Uploading…" : it.status === "processing" ? "Reading pages…" : it.status === "done" ? "Ready to ask about" : it.error}
                    </p>
                  </div>
                  {it.id && (it.status === "done" || it.status === "failed") && (
                    <Button size="sm" variant="ghost" onClick={() => navigate({ to: "/documents/$id", params: { id: it.id! }, search: { page: undefined } })}>Open</Button>
                  )}
                </div>
                {it.status === "processing" && <Progress value={it.progress} className="mt-3 h-1.5" />}
              </li>
            ))}
          </ul>
        </div>
        <div className="space-y-5 rounded-2xl border border-border bg-card p-6 shadow-soft lg:col-span-2 lg:self-start">
          <h2 className="text-xl font-semibold">Details</h2>
          <p className="-mt-3 text-xs text-muted-foreground">Applied to the files in this upload. {APP_NAME} will also suggest a category and expiry date.</p>
          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="exp">Expiry date (optional)</Label><Input id="exp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="notes">Notes</Label><Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Original kept in the blue folder" /></div>
          <label className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
            <span><span className="block text-sm font-medium">Share with family</span><span className="text-xs text-muted-foreground">Family members can view and ask about it</span></span>
            <Switch checked={shared} onCheckedChange={setShared} />
          </label>
          <Button className="w-full" disabled={busy || !items.some((i) => i.status === "queued")} onClick={start}>
            {busy ? "Working…" : `Upload ${items.filter((i) => i.status === "queued").length || ""} file(s)`}
          </Button>
          {allDone && <Button variant="outline" className="w-full" onClick={() => navigate({ to: "/library", search: { category: undefined } })}>Go to library</Button>}
        </div>
      </div>
    </div>
  );
}
