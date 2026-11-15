import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DEFAULT_AI, getAiSettings, saveAiSettings, testConnection, type LocalAiSettings } from "@/lib/local/ai";
import { db, exportAll, importAll } from "@/lib/local/db";
import { decryptBytes, encryptBytes } from "@/lib/local/backup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/local/settings")({ component: LocalSettings });

function LocalSettings() {
  const qc = useQueryClient();
  const [s, setS] = useState<LocalAiSettings>(DEFAULT_AI);
  const [status, setStatus] = useState("");
  const [pass, setPass] = useState("");
  useEffect(() => setS(getAiSettings()), []);
  const field = (k: keyof LocalAiSettings, label: string, hint: string) => (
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
    const d = await db(); for (const st of ["docs", "files", "chunks", "sessions", "messages"] as const) await d.clear(st);
    qc.invalidateQueries(); toast.success("All local data deleted");
  };
  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-3xl font-semibold">Local settings</h1>
      <section className="space-y-3 rounded-xl border border-border bg-card p-5">
        <h2 className="text-xl font-semibold">Your AI</h2>
        <p className="text-sm text-muted-foreground">Install <a className="underline" href="https://ollama.com" target="_blank" rel="noreferrer">Ollama</a> (or LM Studio), then run <code>ollama pull llama3.2</code> and <code>ollama pull nomic-embed-text</code>. Allow this site with <code>OLLAMA_ORIGINS="{typeof location !== "undefined" ? location.origin : ""}"</code>. On a phone or Safari, use an https address (e.g. Tailscale Serve) for your home computer.</p>
        {field("endpoint", "Address", "Usually http://localhost:11434 (Ollama) or http://localhost:1234 (LM Studio)")}
        {field("chatModel", "Chat model", "Answers your questions")}
        {field("embedModel", "Search model", "Changing this re-uses keyword search until you re-read documents")}
        {field("visionModel", "Vision model (optional)", "Reads scans and photos, e.g. llama3.2-vision")}
        <div className="flex gap-2"><Button onClick={() => { saveAiSettings(s); toast.success("Saved"); }}>Save</Button><Button variant="outline" onClick={test}>Test connection</Button></div>
        {status && <p className="text-sm">{status}</p>}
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
        <p className="text-sm text-muted-foreground">Nothing in Local mode is sent to DocMind's servers. Document text and questions go only to the AI address above.</p>
        <Button variant="destructive" onClick={wipe}>Delete all local data</Button>
      </section>
    </div>
  );
}
