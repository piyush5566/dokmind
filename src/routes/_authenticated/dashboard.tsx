import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BellRing, MessageSquareText, Upload } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useDocuments, useProfiles } from "@/hooks/use-documents";
import { useUser } from "@/hooks/use-user";
import { PageHeader } from "@/components/app/AppShell";
import { ExpiryBadge } from "@/components/app/badges";
import { Button } from "@/components/ui/button";
import { CATEGORIES, daysUntil } from "@/lib/docs";
import { APP_NAME } from "@/lib/edition";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: `Dashboard — ${APP_NAME}` }, { name: "description", content: "Your documents at a glance." }] }),
  component: Dashboard,
});

function Dashboard() {
  const { data: me } = useUser();
  const { data: docs = [] } = useDocuments();
  const { data: names = {} } = useProfiles();
  const [win, setWin] = useState<30 | 60 | 90>(90);
  const reminders = useQuery({
    queryKey: ["reminders", "upcoming"],
    queryFn: async () => {
      const { data } = await supabase.from("reminders").select("*, documents(name)").eq("done", false).order("remind_on").limit(8);
      return data ?? [];
    },
  });
  const sessions = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => (await supabase.from("chat_sessions").select("*").order("updated_at", { ascending: false }).limit(20)).data ?? [],
  });

  const expiring = docs
    .filter((d) => d.expiry_date && daysUntil(d.expiry_date) <= win)
    .sort((a, b) => a.expiry_date!.localeCompare(b.expiry_date!));
  const counts = CATEGORIES.map((c) => ({ c, n: docs.filter((d) => d.category === c).length })).filter((x) => x.n);
  const first = me?.profile?.full_name?.split(" ")[0];

  return (
    <div>
      <PageHeader
        title={first ? `Hello, ${first}` : "Dashboard"}
        description={`${docs.length} document${docs.length === 1 ? "" : "s"} in your vault`}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" asChild><Link to="/upload"><Upload className="size-4" /> Upload</Link></Button>
            <Button asChild><Link to="/chat"><MessageSquareText className="size-4" /> Ask a question</Link></Button>
          </div>
        }
      />
      <div className="grid gap-6 px-6 py-8 md:px-10 lg:grid-cols-3">
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold">Expiring soon</h2>
            <div className="flex rounded-lg bg-muted p-0.5 text-xs">
              {([30, 60, 90] as const).map((w) => (
                <button key={w} onClick={() => setWin(w)} className={cn("rounded-md px-2.5 py-1", win === w && "bg-card font-semibold shadow-sm")}>{w} days</button>
              ))}
            </div>
          </div>
          {expiring.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">Nothing expires in the next {win} days. Add expiry dates to documents to track them here.</p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {expiring.map((d) => (
                <li key={d.id}>
                  <Link to="/documents/$id" params={{ id: d.id }} search={{ page: undefined }} className="flex items-center justify-between gap-3 py-3 hover:text-primary">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{d.name}</p>
                      <p className="text-xs text-muted-foreground">{d.category} · {d.owner_id === me?.user.id ? "You" : names[d.owner_id]}</p>
                    </div>
                    <ExpiryBadge date={d.expiry_date} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
          <h2 className="flex items-center gap-2 text-xl font-semibold"><BellRing className="size-4 text-primary" /> Reminders</h2>
          {(reminders.data ?? []).length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No reminders. Add one from any document page.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {reminders.data!.map((r) => (
                <li key={r.id} className="text-sm">
                  <Link to="/documents/$id" params={{ id: r.document_id }} search={{ page: undefined }} className="font-medium hover:text-primary">{(r.documents as { name: string } | null)?.name}</Link>
                  <p className={cn("text-xs", daysUntil(r.remind_on) <= 0 ? "text-destructive" : "text-muted-foreground")}>{r.remind_on}{r.note ? ` · ${r.note}` : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft lg:col-span-2">
          <h2 className="text-xl font-semibold">By category</h2>
          {counts.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Upload your first document to get started.</p>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {counts.map(({ c, n }) => (
                <Link key={c} to="/library" search={{ category: c }} className="rounded-lg border border-border p-3 hover:border-primary/40">
                  <p className="font-display text-2xl font-semibold">{n}</p>
                  <p className="text-xs text-muted-foreground">{c}</p>
                </Link>
              ))}
            </div>
          )}
        </section>
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
          <h2 className="text-xl font-semibold">Recent chats</h2>
          <ul className="mt-3 space-y-2">
            {(sessions.data ?? []).slice(0, 5).map((s) => (
              <li key={s.id}><Link to="/chat/$sessionId" params={{ sessionId: s.id }} search={{ q: undefined }} className="line-clamp-1 text-sm hover:text-primary">{s.title}</Link></li>
            ))}
            {(sessions.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">No conversations yet.</p>}
          </ul>
        </section>
      </div>
    </div>
  );
}
