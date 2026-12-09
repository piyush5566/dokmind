import { createFileRoute, Link } from "@tanstack/react-router";
import { LayoutGrid, List, Search, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { useDocuments, useProfiles } from "@/hooks/use-documents";
import { useUser } from "@/hooks/use-user";
import { PageHeader } from "@/components/app/AppShell";
import { DocCard, DocIcon } from "@/components/app/DocCard";
import { ExpiryBadge, SharedBadge, StatusBadge } from "@/components/app/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORIES, expiryStatus } from "@/lib/docs";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/_authenticated/library")({
  validateSearch: (s: Record<string, unknown>) => ({ category: typeof s["category"] === "string" ? s["category"] : undefined }),
  head: () => ({ meta: [{ title: `Library — ${APP_NAME}` }, { name: "description", content: "All your documents." }] }),
  component: Library,
});

function Library() {
  const search = Route.useSearch();
  const { data: docs = [], isLoading } = useDocuments();
  const { data: names = {} } = useProfiles();
  const { data: me } = useUser();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState(search.category ?? "all");
  const [exp, setExp] = useState("all");
  const [owner, setOwner] = useState("all");
  const [view, setView] = useState<"grid" | "list">("grid");

  const filtered = useMemo(
    () =>
      docs.filter((d) => {
        if (q && !d.name.toLowerCase().includes(q.toLowerCase()) && !(d.notes ?? "").toLowerCase().includes(q.toLowerCase())) return false;
        if (cat !== "all" && d.category !== cat) return false;
        const s = expiryStatus(d.expiry_date);
        if (exp === "expired" && s !== "expired") return false;
        if (exp === "soon" && s !== "soon" && s !== "upcoming") return false;
        if (exp === "none" && s !== "none") return false;
        if (owner === "mine" && d.owner_id !== me?.user.id) return false;
        if (owner === "shared" && d.owner_id === me?.user.id) return false;
        return true;
      }),
    [docs, q, cat, exp, owner, me],
  );

  return (
    <div>
      <PageHeader title="Library" description="Everything you own and everything shared with you." actions={<Button asChild><Link to="/upload"><Upload className="size-4" /> Upload</Link></Button>} />
      <div className="flex flex-wrap items-center gap-2 px-6 py-4 md:px-10">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search by name or notes" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All categories</SelectItem>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={exp} onValueChange={setExp}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Any expiry</SelectItem><SelectItem value="soon">Expiring ≤ 90 days</SelectItem>
            <SelectItem value="expired">Expired</SelectItem><SelectItem value="none">No expiry set</SelectItem>
          </SelectContent>
        </Select>
        <Select value={owner} onValueChange={setOwner}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">Everyone</SelectItem><SelectItem value="mine">Mine</SelectItem><SelectItem value="shared">Shared with me</SelectItem></SelectContent>
        </Select>
        <div className="flex rounded-lg border border-border p-0.5">
          <button aria-label="Grid view" onClick={() => setView("grid")} className={view === "grid" ? "rounded-md bg-accent p-1.5" : "p-1.5"}><LayoutGrid className="size-4" /></button>
          <button aria-label="List view" onClick={() => setView("list")} className={view === "list" ? "rounded-md bg-accent p-1.5" : "p-1.5"}><List className="size-4" /></button>
        </div>
      </div>
      <div className="px-6 pb-12 md:px-10">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-12 text-center">
            <p className="font-medium">{docs.length ? "No documents match these filters." : "Your vault is empty."}</p>
            {!docs.length && <Button className="mt-4" asChild><Link to="/upload">Upload your first document</Link></Button>}
          </div>
        ) : view === "grid" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.map((d) => <DocCard key={d.id} doc={d} mine={d.owner_id === me?.user.id} ownerName={names[d.owner_id]} />)}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {filtered.map((d) => (
              <Link key={d.id} to="/documents/$id" params={{ id: d.id }} search={{ page: undefined }} className="flex items-center gap-4 border-b border-border px-4 py-3 last:border-0 hover:bg-muted/50">
                <DocIcon mime={d.mime_type} className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
                <span className="hidden w-32 text-sm text-muted-foreground md:block">{d.category}</span>
                <span className="hidden w-28 text-sm text-muted-foreground md:block">{new Date(d.created_at).toLocaleDateString()}</span>
                <span className="hidden w-24 text-sm text-muted-foreground lg:block">{d.owner_id === me?.user.id ? "You" : names[d.owner_id]}</span>
                <StatusBadge status={d.status} />
                {d.is_shared && d.owner_id === me?.user.id && <SharedBadge />}
                <ExpiryBadge date={d.expiry_date} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
