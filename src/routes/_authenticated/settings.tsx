import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUser } from "@/hooks/use-user";
import { deleteAccount } from "@/lib/ingest.functions";
import { PageHeader } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — DocMind" }, { name: "description", content: "Profile and preferences." }] }),
  component: Settings,
});

function Settings() {
  const { data: me } = useUser();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const del = useServerFn(deleteAccount);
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
