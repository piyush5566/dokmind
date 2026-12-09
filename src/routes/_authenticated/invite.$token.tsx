import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/_authenticated/invite/$token")({
  head: () => ({ meta: [{ title: `Join family — ${APP_NAME}` }, { name: "description", content: "Accept a family invite." }] }),
  component: Invite,
});

function Invite() {
  const { token } = Route.useParams();
  const [state, setState] = useState<{ ok: boolean; msg: string } | null>(null);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    supabase.rpc("accept_family_invite", { _token: token }).then(({ error }) =>
      setState(error ? { ok: false, msg: error.message } : { ok: true, msg: "You've joined the family. Shared documents now appear in your library." }),
    );
  }, [token]);
  return (
    <div className="mx-auto max-w-md px-6 py-20 text-center">
      <h1 className="text-3xl font-semibold">Family invite</h1>
      <p className="mt-4 text-muted-foreground">{state?.msg ?? "Checking your invite…"}</p>
      {state && <Button className="mt-6" asChild>{state.ok ? <Link to="/library" search={{ category: undefined }}>Continue</Link> : <Link to="/dashboard">Continue</Link>}</Button>}
    </div>
  );
}
