import { createFileRoute, Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { MessageSquarePlus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useNewSession, useSessions } from "@/hooks/use-sessions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [{ title: `Ask ${APP_NAME}` }, { name: "description", content: "Chat with your documents." }] }),
  component: ChatLayout,
});

function ChatLayout() {
  const { data: sessions = [] } = useSessions();
  const newSession = useNewSession();
  const params = useParams({ strict: false }) as { sessionId?: string };
  const qc = useQueryClient();
  const navigate = useNavigate();
  const del = async (id: string) => {
    await supabase.from("chat_sessions").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["sessions"] });
    if (params.sessionId === id) navigate({ to: "/chat" });
  };
  return (
    <div className="flex h-[calc(100vh-0px)] max-md:h-[calc(100vh-106px)]">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border bg-card/40 lg:flex">
        <div className="p-3"><Button className="w-full" variant="outline" onClick={() => newSession()}><MessageSquarePlus className="size-4" /> New conversation</Button></div>
        <ul className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
          {sessions.map((s) => (
            <li key={s.id} className={cn("group flex items-center rounded-lg", params.sessionId === s.id ? "bg-accent text-accent-foreground" : "hover:bg-muted")}>
              <Link to="/chat/$sessionId" params={{ sessionId: s.id }} search={{ q: undefined }} className="min-w-0 flex-1 truncate px-3 py-2 text-sm">{s.title}</Link>
              <button aria-label="Delete conversation" onClick={() => del(s.id)} className="mr-1 hidden rounded p-1 text-muted-foreground hover:text-destructive group-hover:block"><Trash2 className="size-3.5" /></button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col"><Outlet /></div>
    </div>
  );
}
