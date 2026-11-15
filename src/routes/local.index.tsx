import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { CATEGORIES, MAX_FILE_BYTES, isAcceptedFile, expiryStatus, formatBytes } from "@/lib/docs";
import { ldb, listDocs, type LocalDoc } from "@/lib/local/db";
import { processLocal } from "@/lib/local/extract";
import { ExpiryBadge } from "@/components/app/badges";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/local/")({ component: LocalDocs });

export const localDocsQuery = { queryKey: ["local-docs"], queryFn: listDocs };

function LocalDocs() {
  const qc = useQueryClient();
  const { data: docs = [] } = useQuery(localDocsQuery);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [drag, setDrag] = useState(false);

  const add = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      if (!isAcceptedFile(f.name, f.type)) { toast.error(`${f.name}: use PDF, JPG, PNG or DOCX`); continue; }
      if (f.size > MAX_FILE_BYTES) { toast.error(`${f.name} is over 20 MB`); continue; }
      const doc: LocalDoc = { id: crypto.randomUUID(), name: f.name, mime: f.type, size: f.size, category: "Other", expiry: null, notes: "", createdAt: new Date().toISOString(), status: "processing", pages: 0 };
      await ldb.put("files", { id: doc.id, blob: f });
      await ldb.put("docs", doc);
      qc.invalidateQueries({ queryKey: ["local-docs"] });
      await processLocal(doc, f, (m) => setProgress((p) => ({ ...p, [doc.id]: m })));
      setProgress((p) => { const { [doc.id]: _, ...rest } = p; return rest; });
      qc.invalidateQueries({ queryKey: ["local-docs"] });
    }
  };

  const shown = docs.filter((d) => (cat === "all" || d.category === cat) && d.name.toLowerCase().includes(q.toLowerCase()));
  const expiring = docs.filter((d) => ["expired", "soon", "upcoming"].includes(expiryStatus(d.expiry)));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold">Your documents</h1>
        <p className="mt-1 text-sm text-muted-foreground">Files are read and stored only in this browser. Questions go to your own AI.</p>
      </div>
      <label
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center ${drag ? "border-primary bg-accent" : "border-border bg-card"}`}
      >
        <Upload className="size-6 text-primary" />
        <span className="font-medium">Drop files or click to add</span>
        <span className="text-xs text-muted-foreground">PDF, JPG, PNG, DOCX · up to 20 MB</span>
        <input type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.docx" onChange={(e) => e.target.files && add(e.target.files)} />
      </label>
      {expiring.length > 0 && (
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="font-semibold">Expiring within 90 days</h2>
          <ul className="mt-2 space-y-1 text-sm">{expiring.map((d) => <li key={d.id} className="flex items-center justify-between gap-2"><Link to="/local/doc/$id" params={{ id: d.id }} className="truncate hover:underline">{d.name}</Link><ExpiryBadge date={d.expiry} /></li>)}</ul>
        </section>
      )}
      <div className="flex flex-wrap gap-2">
        <Input placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All categories</SelectItem>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">No documents yet.</p> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((d) => (
            <Link key={d.id} to="/local/doc/$id" params={{ id: d.id }} className="rounded-xl border border-border bg-card p-4 hover:shadow-soft">
              <p className="truncate font-medium">{d.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">{d.category} · {formatBytes(d.size)} · {d.createdAt.slice(0, 10)}</p>
              <div className="mt-2 flex flex-wrap gap-1 text-xs">
                {d.status === "processing" && <span className="text-muted-foreground">{progress[d.id] ?? "Processing…"}</span>}
                {d.status === "failed" && <span className="text-destructive">Failed: {d.error}</span>}
                <ExpiryBadge date={d.expiry} />
                {d.localOnly && <span className="rounded-full bg-success/15 px-2 py-0.5 text-success">Local only</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
