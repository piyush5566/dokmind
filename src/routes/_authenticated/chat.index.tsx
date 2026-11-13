import { createFileRoute } from "@tanstack/react-router";
import { useNewSession, useSessions } from "@/hooks/use-sessions";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import mark from "@/assets/docmind-mark.png";

export const Route = createFileRoute("/_authenticated/chat/")({
  component: ChatHome,
});

export const SUGGESTIONS = [
  "When does my passport expire?",
  "What is the policy number of my health insurance?",
  "Summarize my recent medical reports",
  "Find any documents related to the farm land",
];

function ChatHome() {
  const newSession = useNewSession();
  const { data: sessions = [] } = useSessions();
  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10 text-center">
      <img src={mark} alt="" width={64} height={64} className="size-16 dark:brightness-150" />
      <h1 className="mt-4 text-4xl font-semibold">Ask your documents</h1>
      <p className="mt-2 max-w-md text-muted-foreground">Answers come only from your vault and what your family shares — each one cited to the page.</p>
      <div className="mt-8 grid w-full max-w-2xl gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => newSession(s)} className="rounded-xl border border-border bg-card p-4 text-left text-sm shadow-soft transition hover:border-primary/40">{s}</button>
        ))}
      </div>
      <Button className="mt-6" onClick={() => newSession()}>Start a blank conversation</Button>
      {sessions.length > 0 && (
        <div className="mt-8 w-full max-w-md text-left lg:hidden">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent</p>
          {sessions.slice(0, 6).map((s) => <Link key={s.id} to="/chat/$sessionId" params={{ sessionId: s.id }} search={{ q: undefined }} className="block truncate py-1.5 text-sm hover:text-primary">{s.title}</Link>)}
        </div>
      )}
    </div>
  );
}
