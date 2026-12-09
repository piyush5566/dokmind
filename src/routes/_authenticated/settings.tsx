import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@/hooks/use-user";
import { deleteAccount } from "@/lib/ingest.functions";
import { deleteAllDocuments } from "@/lib/privacy.functions";
import { APP_NAME } from "@/lib/edition";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: `Settings — ${APP_NAME}` }, { name: "description", content: "Profile and preferences." }] }),
  component: Settings,
});

function Settings() {
  const { data: me } = useUser();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const del = useServerFn(deleteAccount);
  const delDocs = useServerFn(deleteAllDocuments);
  const [name, setName] = useState("");
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [dark, setDark] = useState(false);
  useEffect(() => setName(me?.profile?.full_name ?? ""), [me]);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);

  const setTheme = (v: boolean) => {
    setDark(v);
    document.documentElement.classList.toggle("dark", v);
    localStorage.setItem("docmind-theme", v ? "dark" : "light");
  };
  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.from("profiles").update({ full_name: name }).eq("id", me!.user.id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["me"] }); toast.success("Saved");
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    const { error } = await supabase.auth.updateUser({ password: pw, current_password: cur } as never);
    if (error) { toast.error(error.message); return; }
    setCur(""); setPw(""); toast.success("Password changed");
  };
  const removeAccount = async () => {
    try {
      await del();
      await supabase.auth.signOut();
      navigate({ to: "/" });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };

  const clearChats = async () => {
    const { error } = await supabase.from("chat_sessions").delete().eq("user_id", me!.user.id);
    if (error) { toast.error("Could not delete chat history"); return; }
    qc.invalidateQueries({ queryKey: ["sessions"] }); toast.success("Chat history deleted");
  };
  const clearDocs = async () => {
    try {
      const r = await delDocs();
      qc.invalidateQueries(); toast.success(`${r.deleted} document(s) deleted`);
    } catch { toast.error("Could not delete documents"); }
  };

  return (
    <div>
      <PageHeader title="Settings" description={me?.user.email} />
      <div className="grid max-w-3xl gap-6 px-6 py-8 md:px-10">
        <form onSubmit={saveName} className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="text-xl font-semibold">Profile</h2>
          <div className="space-y-1.5"><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <Button type="submit">Save</Button>
        </form>
        <div className="flex items-center justify-between rounded-xl border border-border bg-card p-5">
          <div><h2 className="text-xl font-semibold">Dark mode</h2><p className="text-sm text-muted-foreground">Easier on the eyes at night.</p></div>
          <Switch checked={dark} onCheckedChange={setTheme} />
        </div>
        <form onSubmit={changePw} className="space-y-3 rounded-xl border border-border bg-card p-5">
          <h2 className="text-xl font-semibold">Change password</h2>
          <div className="space-y-1.5"><Label>Current password</Label><Input type="password" value={cur} onChange={(e) => setCur(e.target.value)} required /></div>
          <div className="space-y-1.5"><Label>New password</Label><Input type="password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
          <Button type="submit">Update password</Button>
        </form>
        <section className="space-y-2 rounded-xl border border-border bg-card p-5 text-sm">
          <h2 className="text-xl font-semibold">Privacy</h2>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            <li>Your files, the text read from them and your chats are stored in your private account. Files can only be opened through short-lived links.</li>
            <li>Only you can see your documents. Family members see only documents or categories you share, and can only view them and ask questions.</li>
            <li>Document pages and your questions are sent to the AI service only to read documents and answer you. They aren't kept by the AI service for training.</li>
            <li>When you remove access or delete a document, chat answers that quoted it are replaced with a short note.</li>
            <li>Lovable counts site visits (pages, referrer, country, browser, device, clicks, speed and errors) without cookies, without keeping IP addresses and without identifying you. See <a className="underline" href="https://lovable.dev/privacy" target="_blank" rel="noreferrer">Lovable's privacy policy</a>.</li>
          </ul>
        </section>
        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <h2 className="text-xl font-semibold">Your data</h2>
          <DangerAction title="Delete all chat history" body="Removes every conversation and saved answer. Your documents stay." onConfirm={clearChats} />
          <DangerAction title="Delete all documents" body="Removes all your files, their text and search data, reminders and sharing. Chat answers that quoted them are replaced with a note. Your account stays, and today's processing limit isn't reset." onConfirm={clearDocs} />
        </section>
        <div className="rounded-xl border border-destructive/30 bg-card p-5">
          <h2 className="text-xl font-semibold">Delete account</h2>
          <p className="mt-1 text-sm text-muted-foreground">Permanently removes all your documents, files, chats and family links.</p>
          <AlertDialog>
            <AlertDialogTrigger asChild><Button variant="destructive" className="mt-3">Delete my account</Button></AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle>Delete everything?</AlertDialogTitle><AlertDialogDescription>This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={removeAccount}>Delete</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </div>
  );
}

function DangerAction({ title, body, onConfirm }: { title: string; body: string; onConfirm: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="font-medium">{title}</p><p className="text-sm text-muted-foreground">{body}</p></div>
      <AlertDialog>
        <AlertDialogTrigger asChild><Button variant="outline">{title.replace(/^Delete/, "Delete")}</Button></AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{title}?</AlertDialogTitle><AlertDialogDescription>{body} This cannot be undone.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
