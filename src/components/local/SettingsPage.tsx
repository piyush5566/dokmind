import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { type ReadWith, DEFAULT_AI, getAiSettings, saveAiSettings, testConnection, type LocalAiSettings } from "@/lib/local/ai";
import { disableLock, enableLock, exportAll, importAll, wipeAll } from "@/lib/local/db";
import { lock, lockEnabled } from "@/lib/local/vault";
import { decryptBytes, encryptBytes } from "@/lib/local/backup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SetupGuideLink } from "./SetupGuideLink";
import { APP_NAME, APP_VERSION, DESKTOP } from "@/lib/edition";


export function LocalSettings() {
  const qc = useQueryClient();
  const [s, setS] = useState<LocalAiSettings>(DEFAULT_AI);
  const [status, setStatus] = useState("");
  const [pass, setPass] = useState("");
  useEffect(() => setS(getAiSettings()), []);
  const [locked, setLocked] = useState(false);
  const [lockPass, setLockPass] = useState("");
  useEffect(() => setLocked(lockEnabled()), []);
  const toggleLock = async () => {
    try {
      if (locked) { if (!confirm("Turn off the lock? Data on this device will be stored unencrypted.")) return; await disableLock(); setLocked(false); toast.success("Lock turned off"); return; }
      if (lockPass.length < 8) { toast.error("Use a passphrase of at least 8 characters"); return; }
      await enableLock(lockPass); setLockPass(""); setLocked(true); toast.success(`Everything on this device is now encrypted. You'll need the passphrase each time you open ${APP_NAME} Local.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  const pick = (k: "readWith" | "embedWith" | "chatWith", label: string, leaves: string) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex flex-wrap gap-2">
        {((k === "readWith" ? ["device", "local", "cloud"] : ["local", "cloud"]) as ReadWith[]).map((w) => (
          <Button key={w} size="sm" variant={s[k] === w ? "default" : "outline"} onClick={() => { const n = { ...s, [k]: w }; setS(n); saveAiSettings(n); }}>{w === "device" ? "Built-in reader" : w === "local" ? "Your AI" : `${APP_NAME} Cloud AI`}</Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">What leaves my device: {s[k] === "cloud" ? leaves : "nothing."}</p>
    </div>
  );
  const field = (k: "endpoint" | "chatModel" | "embedModel" | "visionModel" | "ocrLangs", label: string, hint: string) => (
    <div className="space-y-1.5"><Label>{label}</Label><Input value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} /><p className="text-xs text-muted-foreground">{hint}</p></div>
  );
  const test = async () => {
    saveAiSettings(s); setStatus("Testing…");
    try { const r = await testConnection(s); setStatus(r.missing.length ? `Connected. Missing models: ${r.missing.join(", ")} — run "ollama pull <name>".` : `Connected. ${r.models.length} model(s) available.`); }
    catch (e) { setStatus(e instanceof Error ? e.message : "Failed"); }
  };
  const backup = async () => {
    if (pass.length < 8) { toast.error("Use a passphrase of at least 8 characters"); return; }
    const blob = await encryptBytes(await exportAll(), pass);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([blob as BlobPart])); a.download = `docmind-backup-${new Date().toISOString().slice(0, 10)}.dmb`; a.click();
    toast.success("Backup saved. Keep the passphrase safe — it can't be recovered.");
  };
  const restore = async (f: File) => {
    try { await importAll(await decryptBytes(new Uint8Array(await f.arrayBuffer()), pass)); qc.invalidateQueries(); toast.success("Backup restored"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Restore failed"); }
  };
  const wipe = async () => {
    if (!confirm("Delete all documents and chats on this device? This cannot be undone.")) return;
    await wipeAll();
    qc.invalidateQueries(); toast.success("All local data deleted");
  };
  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-3xl font-semibold">Local settings</h1>
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-xl font-semibold">Your AI</h2>
        <p className="text-sm text-muted-foreground">Install <a className="underline" href="https://ollama.com" target="_blank" rel="noreferrer">Ollama</a> (or LM Studio), then run <code>ollama pull {DEFAULT_AI.chatModel}</code> and <code>ollama pull {DEFAULT_AI.embedModel}</code>. Allow this site with <code>OLLAMA_ORIGINS="{typeof location !== "undefined" ? location.origin : ""}"</code>. On a phone or Safari, use an https address (e.g. Tailscale Serve) for your home computer. <SetupGuideLink /></p>
        {field("endpoint", "Address", `Usually ${DEFAULT_AI.endpoint} (Ollama) or http://localhost:1234 (LM Studio)`)}
        {field("chatModel", "Chat model", "Answers your questions")}
        {field("embedModel", "Search model", "Changing this re-uses keyword search until you re-read documents")}
        {field("visionModel", "Vision model (optional)", "Reads scans and photos, e.g. llama3.2-vision. Without one, the built-in reader is used.")}
        {field("ocrLangs", "Built-in reader languages", "Tesseract codes joined with +, e.g. eng+hin+tam. Language data downloads once.")}
        <div className="flex gap-2"><Button onClick={() => { saveAiSettings(s); toast.success("Saved"); }}>Save</Button><Button variant="outline" onClick={test}>Test connection</Button></div>
        {status && <p className="text-sm">{status}</p>}
      </section>
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <h2 className="text-xl font-semibold">Choose what uses the cloud</h2>
        <p className="text-sm text-muted-foreground">Your files, search data and chats always stay on this device. Cloud AI needs you to be signed in to {APP_NAME} Cloud in this browser, uses your daily AI usage, and stores nothing.</p>
        {DESKTOP && <CloudSignIn />}
        {pick("readWith", "Reading scans and photos", "page images of scans and photos (text-based PDFs and Word files are still read on the device).")}
        <p className="text-xs text-muted-foreground">Chat history and files always stay on this device in Local mode. To keep a file in the cloud instead, open it and choose Move to {APP_NAME} Cloud. Documents marked Keep local only skip every Cloud step.</p>
        {pick("embedWith", "Building search data", "document text and your questions. Switching means re-reading documents to rebuild search.")}
        {pick("chatWith", "Answering questions", "your question, recent chat and the matching passages.")}
      </section>
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-xl font-semibold">Lock with a passphrase</h2>
        <p className="text-sm text-muted-foreground">Encrypts every file, search entry and chat stored on this device. If you forget the passphrase, the data can't be recovered — keep a backup.</p>
        {locked ? (
          <div className="flex flex-wrap gap-2"><Button onClick={() => { lock(); location.reload(); }}>Lock now</Button><Button variant="outline" onClick={toggleLock}>Turn off lock</Button></div>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1.5"><Label htmlFor="lockpass">New passphrase</Label><Input id="lockpass" type="password" value={lockPass} onChange={(e) => setLockPass(e.target.value)} /></div>
            <Button onClick={toggleLock}>Turn on lock</Button>
          </div>
        )}
      </section>
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-xl font-semibold">Backup</h2>
        <p className="text-sm text-muted-foreground">Backups are encrypted with your passphrase. If you forget it, the backup can't be opened.</p>
        <div className="space-y-1.5"><Label>Passphrase</Label><Input type="password" value={pass} onChange={(e) => setPass(e.target.value)} /></div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={backup}>Download backup</Button>
          <Button variant="outline" asChild><label className="cursor-pointer">Restore backup<input type="file" hidden accept=".dmb" onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} /></label></Button>
        </div>
      </section>
      <section className="space-y-2 rounded-xl border border-destructive/30 bg-card p-5">
        <h2 className="text-xl font-semibold">Privacy</h2>
        <p className="text-sm text-muted-foreground">With every step set to Your AI, nothing is sent to {APP_NAME}'s servers. Steps set to {APP_NAME} Cloud AI send only what's listed above, and nothing is stored there.</p>
        <Button variant="destructive" onClick={wipe}>Delete all local data</Button>
      </section>
      {!DESKTOP && <p className="text-xs text-muted-foreground">Want it as an app on your computer? <a className="underline" href="/download">Download {APP_NAME} Local for Windows, Mac or Linux</a>.</p>}
      {DESKTOP && <p className="text-xs text-muted-foreground">{APP_NAME} Local desktop app, version {APP_VERSION}. To update, install the newest version over this one; your data stays.</p>}
    </div>
  );
}

/** Desktop only: sign in to the cloud account (the document says which product) for steps set to Cloud AI. */
function CloudSignIn() {
  const [email, setEmail] = useState<string | null>(null);
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const cloud = () => import("@/lib/routing/cloud");
  useEffect(() => { cloud().then((c) => c.cloudEmail()).then(setEmail).catch(() => setEmail(null)); }, []);
  const signIn = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { const c = await cloud(); await c.signInCloud(form.email, form.password); setEmail(await c.cloudEmail()); setForm({ email: "", password: "" }); toast.success(`Signed in to ${APP_NAME} Cloud`); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Sign-in failed"); }
    setBusy(false);
  };
  if (email) return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3 text-sm">
      <span>Signed in to {APP_NAME} Cloud as <span className="font-medium">{email}</span></span>
      <Button size="sm" variant="outline" className="ml-auto" onClick={async () => { await (await cloud()).signOutCloud(); setEmail(null); }}>Sign out</Button>
    </div>
  );
  return (
    <form onSubmit={signIn} className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-sm">Sign in to {APP_NAME} Cloud to use the cloud for the steps below. Not needed if every step uses Your AI.</p>
      <div className="flex flex-wrap gap-2">
        <Input type="email" aria-label="Cloud email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="max-w-56" />
        <Input type="password" aria-label="Cloud password" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="max-w-56" />
        <Button type="submit" size="sm" disabled={busy || !form.email || !form.password}>{busy ? "Signing in…" : "Sign in"}</Button>
      </div>
    </form>
  );
}
