import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAiSettings, testConnection } from "@/lib/local/ai";
import { dismissSetup, setupDismissed } from "@/lib/local/ai-setup";
import { DESKTOP } from "@/lib/edition";
import { SetupGuideLink } from "./SetupGuideLink";

let checked: boolean | null = null; // once per session

/** Shown when chat uses "Your AI" and it can't be reached or lacks a model. */
export function AiSetupBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const s = getAiSettings();
    if (s.chatWith !== "local" || setupDismissed()) return;
    if (checked !== null) { setShow(checked); return; }
    testConnection(s).then((r) => r.missing.length > 0, () => true).then((bad) => { checked = bad; setShow(bad); });
  }, []);
  if (!show) return null;
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border border-border bg-accent/40 p-4 sm:flex-row sm:items-center">
      <Bot className="size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">Your AI isn't connected yet</p>
        <p className="text-muted-foreground">To ask questions privately, install a free AI app such as Ollama and download its models.{!DESKTOP && " If Ollama is already installed, it may need permission for this website."} <SetupGuideLink /></p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" asChild><Link to="/local/settings">Set up</Link></Button>
        <Button size="sm" variant="ghost" onClick={() => { dismissSetup(); setShow(false); }}>Dismiss</Button>
      </div>
    </div>
  );
}
