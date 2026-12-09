import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@/hooks/use-user";
import { useProfiles } from "@/hooks/use-documents";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { CATEGORIES } from "@/lib/docs";
import { useServerFn } from "@tanstack/react-start";
import { syncChatAccess } from "@/lib/privacy.functions";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/_authenticated/family")({
  head: () => ({ meta: [{ title: `Family — ${APP_NAME}` }, { name: "description", content: "Invite family and manage sharing." }] }),
  component: Family,
});

function Family() {
  const { data: me } = useUser();
  const { data: names = {} } = useProfiles();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const uid = me?.user.id;
  const syncChats = useServerFn(syncChatAccess);
  const members = useQuery({
    queryKey: ["family", uid], enabled: !!uid,
    queryFn: async () => (await supabase.from("family_members").select("*").order("created_at")).data ?? [],
  });
  const shares = useQuery({
    queryKey: ["catshares", uid], enabled: !!uid,
    queryFn: async () => (await supabase.from("category_shares").select("category").eq("owner_id", uid!)).data?.map((r) => r.category) ?? [],
  });
  const mine = (members.data ?? []).filter((m) => m.owner_id === uid);
  const joined = (members.data ?? []).filter((m) => m.member_id === uid);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["family"] }); qc.invalidateQueries({ queryKey: ["catshares"] }); qc.invalidateQueries({ queryKey: ["documents"] }); };
  const link = (t: string) => `${window.location.origin}/invite/${t}`;

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid) return;
    const clean = email.trim().toLowerCase();
    if (clean === me?.user.email?.toLowerCase()) { toast.error("That's your own email"); return; }
    const { data, error } = await supabase.from("family_members").insert({ owner_id: uid, member_email: clean }).select("invite_token").single();
    if (error) { toast.error(error.code === "23505" ? "Already invited" : error.message); return; }
    await navigator.clipboard?.writeText(link(data.invite_token)).catch(() => {});
    toast.success("Invite link copied — send it to them");
    setEmail(""); refresh();
  };
  const toggleCat = async (c: string, on: boolean) => {
    const r = on ? await supabase.from("category_shares").insert({ owner_id: uid!, category: c }) : await supabase.from("category_shares").delete().eq("owner_id", uid!).eq("category", c);
    if (r.error) { toast.error(r.error.message); return; }
    if (!on) await syncChats().catch(() => {});
    refresh();
  };

  return (
    <div>
      <PageHeader title="Family" description="Family members can view and ask about what you share. Only you can edit or delete." />
      <div className="grid gap-6 px-6 py-8 md:px-10 lg:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
          <h2 className="text-xl font-semibold">Members</h2>
          <form onSubmit={invite} className="mt-4 flex gap-2">
            <Input type="email" required placeholder="family@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit"><UserPlus className="size-4" /> Invite</Button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">You'll get a single-use link valid for 7 days. It only works for someone signed in with that verified email.</p>
          <ul className="mt-4 divide-y divide-border">
            {mine.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.member_id ? names[m.member_id] ?? m.member_email : m.member_email}</p>
                  <p className="text-xs text-muted-foreground">{m.status === "active" ? "Active" : new Date(m.invite_expires_at) < new Date() ? "Invite expired" : "Invite pending"}</p>
                </div>
                <div className="flex gap-1">
                  {m.status === "pending" && <Button size="sm" variant="ghost" onClick={() => { navigator.clipboard.writeText(link(m.invite_token)); toast.success("Link copied"); }}><Copy className="size-3.5" /> Link</Button>}
                  <Button size="sm" variant="ghost" aria-label="Remove member" onClick={async () => { await supabase.from("family_members").delete().eq("id", m.id); await syncChats().catch(() => {}); refresh(); toast.success("Access removed"); }}><Trash2 className="size-3.5" /></Button>
                </div>
              </li>
            ))}
            {mine.length === 0 && <p className="py-3 text-sm text-muted-foreground">No members yet.</p>}
          </ul>
        </section>
        <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
          <h2 className="text-xl font-semibold">Share whole categories</h2>
          <p className="mt-1 text-xs text-muted-foreground">Includes documents you add later. Individual documents can also be shared from their page.</p>
          <ul className="mt-4 divide-y divide-border">
            {CATEGORIES.map((c) => (
              <li key={c} className="flex items-center justify-between py-2.5 text-sm">{c}<Switch checked={(shares.data ?? []).includes(c)} onCheckedChange={(v) => toggleCat(c, v)} /></li>
            ))}
          </ul>
        </section>
        {joined.length > 0 && (
          <section className="rounded-xl border border-border bg-card p-5 shadow-soft lg:col-span-2">
            <h2 className="text-xl font-semibold">Families you belong to</h2>
            <ul className="mt-3 divide-y divide-border">
              {joined.map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2.5 text-sm">
                  {names[m.owner_id] ?? "Family owner"}
                  <Button size="sm" variant="ghost" onClick={async () => { await supabase.from("family_members").delete().eq("id", m.id); await syncChats().catch(() => {}); refresh(); }}>Leave</Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
