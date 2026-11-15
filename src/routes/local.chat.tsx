import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, useState } from "react";
import { Cpu, Plus, Trash2 } from "lucide-react";
import { db, type LocalMsg } from "@/lib/local/db";
import { askLocal } from "@/lib/local/chat";
import type { Citation } from "@/lib/docs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/local/chat")({ component: LocalChat });

function Cited({ text, cites }: { text: string; cites: Citation[] }) {
  const map = new Map(cites.map((c) => [c.n, c]));
  return <p className="whitespace-pre-wrap">{text.split(/(\[\d{1,3}\])/g).map((part, i) => {
    const c = map.get(Number(part.match(/^\[(\d+)\]$/)?.[1]));
    return c ? <Link key={i} to="/local/doc/$id" params={{ id: c.documentId }} search={{ page: c.page ?? undefined }} title={c.snippet} className="mx-0.5 rounded bg-cite px-1.5 py-0.5 text-xs font-semibold text-cite-foreground">{c.n}</Link> : <Fragment key={i}>{part.replace(/\[\d{1,3}\]/g, "")}</Fragment>;
  })}</p>;
}

function LocalChat() {
  const qc = useQueryClient();
  const { data: sessions = [] } = useQuery({ queryKey: ["local-sessions"], queryFn: async () => (await (await db()).getAll("sessions")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) });
  const [sid, setSid] = useState<string>();
  const [msgs, setMsgs] = useState<LocalMsg[]>([]);
  const [draft, setDraft] = useState<{ text: string; cites: Citation[] } | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!sid) { setMsgs([]); return; }
    db().then((d) => d.getAllFromIndex("messages", "bySession", sid)).then((m) => setMsgs(m.sort((a, b) => a.createdAt.localeCompare(b.createdAt))));
  }, [sid]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim(); if (!q || draft) return;
    const id = sid ?? crypto.randomUUID(); setSid(id); setInput(""); setError("");
    setMsgs((m) => [...m, { id: "pending", sessionId: id, role: "user", text: q, citations: [], createdAt: "" }]);
    setDraft({ text: "", cites: [] });
    abort.current = new AbortController();
    try { await askLocal(id, q, (text, cites) => setDraft({ text, cites }), abort.current.signal); }
    catch (err) { setError(err instanceof Error ? err.message : "Something went wrong"); }
    const d = await db();
    setMsgs((await d.getAllFromIndex("messages", "bySession", id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    setDraft(null); qc.invalidateQueries({ queryKey: ["local-sessions"] });
  };
  const removeSession = async (id: string) => {
    const d = await db();
    for (const k of await d.getAllKeysFromIndex("messages", "bySession", id)) await d.delete("messages", k);
    await d.delete("sessions", id); if (sid === id) setSid(undefined);
    qc.invalidateQueries({ queryKey: ["local-sessions"] });
  };

  return (
    <div className="grid gap-6 md:grid-cols-[220px_1fr]">
      <aside className="space-y-1">
        <Button variant="outline" className="w-full" onClick={() => setSid(undefined)}><Plus className="size-4" /> New conversation</Button>
        {sessions.map((s) => (
          <div key={s.id} className={`group flex items-center rounded-md text-sm ${s.id === sid ? "bg-accent" : ""}`}>
            <button className="flex-1 truncate px-2 py-1.5 text-left" onClick={() => setSid(s.id)}>{s.title}</button>
            <button aria-label="Delete conversation" className="px-2 opacity-0 group-hover:opacity-100" onClick={() => removeSession(s.id)}><Trash2 className="size-3.5" /></button>
          </div>
        ))}
      </aside>
      <section className="flex min-h-[70vh] flex-col rounded-xl border border-border bg-card">
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {msgs.length === 0 && !draft && <p className="text-sm text-muted-foreground">Ask anything about your documents, e.g. "When does my passport expire?"</p>}
          {msgs.map((m) => m.role === "user"
            ? <p key={m.id} className="ml-auto max-w-[80%] rounded-xl bg-primary px-4 py-2 text-primary-foreground">{m.text}</p>
            : <Answer key={m.id} text={m.text} cites={m.citations} ai={m.ai} />)}
          {draft && <Answer text={draft.text || "Thinking…"} cites={draft.cites} />}
          {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        </div>
        <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
          <Textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask your documents…" className="min-h-10" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
          {draft ? <Button type="button" variant="outline" onClick={() => abort.current?.abort()}>Stop</Button> : <Button type="submit">Ask</Button>}
        </form>
      </section>
    </div>
  );
}

function Answer({ text, cites, ai = "local" }: { text: string; cites: Citation[]; ai?: "local" | "cloud" | undefined }) {
  return (
    <div className="max-w-[90%] space-y-2">
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Cpu className="size-3" /> {ai === "cloud" ? "Cloud AI used" : "Local AI"}</span>
      <Cited text={text} cites={cites} />
      {cites.filter((c) => text.includes(`[${c.n}]`)).map((c) => (
        <Link key={c.n} to="/local/doc/$id" params={{ id: c.documentId }} search={{ page: c.page ?? undefined }} className="block rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground hover:bg-muted">
          <b>[{c.n}]</b> {c.documentName}{c.page ? ` · page ${c.page}` : ""} · “{c.snippet.slice(0, 140)}”
        </Link>
      ))}
    </div>
  );
}
