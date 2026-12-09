import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { FileText, Quote } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAccessToken } from "@/hooks/use-user";
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PromptInput, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { validCitationNumbers, type Citation } from "@/lib/docs";
import { APP_NAME } from "@/lib/edition";
import mark from "@/assets/docmind-mark.png";

export const Route = createFileRoute("/_authenticated/chat/$sessionId")({
  validateSearch: (s: Record<string, unknown>) => ({ q: typeof s["q"] === "string" ? s["q"] : undefined }),
  component: SessionPage,
});

type Meta = { citations?: Citation[] };
type DocMessage = UIMessage<Meta>;

function SessionPage() {
  const { sessionId } = Route.useParams();
  const q = useQuery({
    queryKey: ["messages", sessionId],
    queryFn: async () => {
      const { data: s } = await supabase.from("chat_sessions").select("id").eq("id", sessionId).maybeSingle();
      if (!s) return null;
      const { data, error } = await supabase.from("messages").select("message").eq("session_id", sessionId).order("created_at");
      if (error) throw error;
      return (data ?? []).map((r) => r.message as unknown as DocMessage);
    },
    staleTime: Infinity,
  });
  if (q.isLoading) return <div className="p-10 text-sm text-muted-foreground">Loading conversation…</div>;
  if (q.data === null) return <div className="p-10">Conversation not found. <Link to="/chat" className="text-primary underline">Start a new one</Link></div>;
  return <ChatWindow key={sessionId} sessionId={sessionId} initial={q.data ?? []} />;
}

function ChatWindow({ sessionId, initial }: { sessionId: string; initial: DocMessage[] }) {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const sentInitial = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport<DocMessage>({
        api: "/api/chat",
        headers: async () => ({ Authorization: `Bearer ${await getAccessToken()}` }),
        body: { sessionId },
        prepareSendMessagesRequest: ({ messages, body, headers }) => ({ ...(headers ? { headers } : {}), body: { ...body, sessionId, message: messages.at(-1) } }),
      }),
    [sessionId],
  );
  const { messages, sendMessage, status, stop } = useChat<DocMessage>({
    id: sessionId,
    messages: initial,
    transport,
    onError: async (e) => {
      let msg = e.message;
      try { msg = JSON.parse(e.message).error ?? msg; } catch {}
      setError(msg || "Something went wrong");
    },
    onFinish: () => {
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.setQueryData(["messages", sessionId], undefined);
      textareaRef.current?.focus();
    },
  });

  useEffect(() => {
    if (!q || sentInitial.current || initial.length > 0) return;
    // Deferred so a StrictMode remount doesn't send through a discarded chat instance
    const t = setTimeout(() => {
      sentInitial.current = true;
      sendMessage({ text: q });
      navigate({ to: "/chat/$sessionId", params: { sessionId }, search: { q: undefined }, replace: true });
    }, 50);
    return () => clearTimeout(t);
  }, [q, initial.length, sendMessage, navigate, sessionId]);

  useEffect(() => { textareaRef.current?.focus(); }, []);

  const submit = (m: { text: string }) => {
    const text = m.text.trim();
    if (!text || status === "streaming" || status === "submitted") return;
    setError(null);
    sendMessage({ text });
    setInput("");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="min-h-0 flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl px-4 py-8">
          {messages.length === 0 ? (
            <ConversationEmptyState icon={<img src={mark} alt="" className="size-12 dark:brightness-150" />} title="Ask anything about your documents" description="Every answer cites the document and page it came from." />
          ) : (
            messages.map((m) => <ChatMessage key={m.id} m={m} streaming={status === "streaming" && m.id === messages.at(-1)?.id} />)
          )}
          {status === "submitted" && (
            <div className="flex items-center gap-2 text-sm"><img src={mark} alt="" className="size-5" /><Shimmer>Searching your documents…</Shimmer></div>
          )}
          {error && <div className="rounded-lg border border-destructive/30 bg-destructive/8 p-3 text-sm text-destructive">{error}</div>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      <div className="mx-auto w-full max-w-3xl px-4 pb-4">
        <PromptInput onSubmit={submit}>
          <PromptInputTextarea ref={textareaRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="e.g. What's the sum insured on our health policy?" />
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit status={status} onStop={stop} disabled={!input.trim() && status === "ready"} />
          </PromptInputFooter>
        </PromptInput>
        <p className="mt-2 text-center text-xs text-muted-foreground">{APP_NAME} answers only from your documents. Check important details against the source.</p>
      </div>
    </div>
  );
}

function ChatMessage({ m, streaming }: { m: DocMessage; streaming: boolean }) {
  const text = m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
  const citations = m.metadata?.citations ?? [];
  const used = validCitationNumbers(text, citations.map((c) => c.n));
  const byN = new Map(citations.map((c) => [c.n, c]));
  const linked = text.replace(/\[(\d{1,3})\]/g, (all, n) => (byN.has(Number(n)) ? `[${n}](#cite-${n})` : streaming ? all : ""));

  if (m.role === "user") {
    return (
      <Message from="user">
        <MessageContent className="group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground">{text}</MessageContent>
      </Message>
    );
  }
  return (
    <Message from="assistant">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground"><img src={mark} alt="" className="size-4 dark:brightness-150" /> {APP_NAME}</div>
      <MessageContent className="text-[15px] leading-relaxed">
        <MessageResponse
          components={{
            a: ({ href, children }) => {
              const n = Number(href?.match(/^#cite-(\d+)$/)?.[1]);
              const c = byN.get(n);
              if (!c) return <a href={href} target="_blank" rel="noreferrer">{children}</a>;
              return <CiteChip c={c} />;
            },
          }}
        >
          {linked}
        </MessageResponse>
      </MessageContent>
      {!streaming && used.length > 0 && (
        <div className="mt-1 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sources</p>
          {used.map((n) => {
            const c = byN.get(n)!;
            return (
              <Link key={n} to="/documents/$id" params={{ id: c.documentId }} search={{ page: c.page ?? undefined }} className="flex gap-3 rounded-lg border border-border bg-card p-3 text-sm transition hover:border-primary/40">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-cite text-xs font-bold text-cite-foreground">{n}</span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 font-medium"><FileText className="size-3.5" />{c.documentName}<span className="font-normal text-muted-foreground">· {c.kind === "details" ? "document details" : `page ${c.page}`}</span></span>
                  <span className="mt-0.5 flex gap-1.5 text-xs text-muted-foreground"><Quote className="mt-0.5 size-3 shrink-0" /><span className="line-clamp-2">{c.snippet}</span></span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </Message>
  );
}

function CiteChip({ c }: { c: Citation }) {
  return (
    <Link
      to="/documents/$id"
      params={{ id: c.documentId }}
      search={{ page: c.page ?? undefined }}
      title={`${c.documentName}${c.page ? ` · page ${c.page}` : ""}`}
      className="mx-0.5 inline-flex -translate-y-0.5 items-center rounded bg-cite px-1.5 text-[11px] font-bold leading-5 text-cite-foreground no-underline hover:ring-1 hover:ring-primary"
    >
      {c.n}
    </Link>
  );
}
