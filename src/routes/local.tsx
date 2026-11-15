import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { FileText, MessageSquareText, Settings, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/app/AppShell";
import { requestPersistence } from "@/lib/local/db";
import { isUnlocked, unlock } from "@/lib/local/vault";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/local")({
  ssr: false,
  head: () => ({ meta: [
    { title: "DocMind Local — private, on-device" },
    { name: "description", content: "Your documents, search data and chats stay on this device. AI runs on your own computer." },
    { property: "og:title", content: "DocMind Local — private, on-device" },
    { property: "og:description", content: "Documents and AI that never leave your device." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: LocalShell,
});

const NAV = [
  { to: "/local", label: "Documents", icon: FileText },
  { to: "/local/chat", label: "Ask DocMind", icon: MessageSquareText },
  { to: "/local/settings", label: "Settings", icon: Settings },
] as const;

function LocalShell() {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => { setOpen(isUnlocked()); requestPersistence().then(setPersisted).catch(() => setPersisted(false)); }, []);
  if (open === null) return null;
  if (!open) return <UnlockScreen onOpen={() => setOpen(true)} />;
  return (
    <div className="min-h-screen bg-background">
      <header className="flex flex-wrap items-center gap-4 border-b border-border px-4 py-3 md:px-8">
        <Link to="/"><Logo /></Link>
        <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success"><ShieldCheck className="size-3.5" /> Local · stays on this device</span>
        <nav className="ml-auto flex gap-1">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} activeOptions={{ exact: n.to === "/local" }} className="flex items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground" activeProps={{ className: "bg-accent !text-accent-foreground" }}>
              <n.icon className="size-4" /><span className="hidden sm:inline">{n.label}</span>
            </Link>
          ))}
        </nav>
      </header>
      {persisted === false && (
        <p className="border-b border-border bg-warning/20 px-4 py-2 text-center text-sm">Your browser may clear local data when space runs low. Install the app or make a backup in Settings.</p>
      )}
      <main className="mx-auto max-w-5xl px-4 py-8 md:px-8"><Outlet /></main>
    </div>
  );
}

function UnlockScreen({ onOpen }: { onOpen: () => void }) {
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    if (await unlock(pass)) onOpen(); else setErr("Wrong passphrase");
    setBusy(false);
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border border-border bg-card p-6">
        <Logo />
        <h1 className="text-xl font-semibold">DocMind Local is locked</h1>
        <p className="text-sm text-muted-foreground">Enter your passphrase to open your documents on this device.</p>
        <Input type="password" aria-label="Passphrase" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} />
        {err && <p className="text-sm text-destructive">{err}</p>}
        <Button type="submit" className="w-full" disabled={busy || !pass}>{busy ? "Unlocking…" : "Unlock"}</Button>
      </form>
    </div>
  );
}
