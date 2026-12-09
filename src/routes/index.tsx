import { createFileRoute, Link } from "@tanstack/react-router";
import { BellRing, FileSearch, Quote, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/app/AppShell";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `${APP_NAME} — Ask your family's documents anything` },
      { name: "description", content: "A private vault for passports, insurance, medical and property papers. Ask questions and get answers cited to the exact page." },
      { property: "og:title", content: `${APP_NAME} — Ask your family's documents anything` },
      { property: "og:description", content: "Private document vault with AI answers cited to the exact page." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Logo />
        <div className="flex gap-2">
          <Button variant="ghost" asChild><Link to="/download">Download</Link></Button>
          <Button variant="ghost" asChild><Link to="/auth" search={{ redirect: undefined, mode: undefined }}>Sign in</Link></Button>
          <Button asChild><Link to="/auth" search={{ redirect: undefined, mode: "signup" }}>Get started</Link></Button>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-6 pb-20 pt-16 md:pt-24">
        <p className="animate-rise text-sm font-semibold uppercase tracking-widest text-primary">Personal & family document intelligence</p>
        <h1 className="animate-rise mt-4 max-w-3xl text-5xl font-semibold leading-[1.05] md:text-7xl">
          Every important paper, <em className="text-primary">answerable.</em>
        </h1>
        <p className="animate-rise mt-6 max-w-xl text-lg text-muted-foreground">
          Upload passports, Aadhaar, insurance, medical reports and land records. Ask in plain words — every answer points to the exact document and page.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button size="lg" asChild><Link to="/auth" search={{ redirect: undefined, mode: "signup" }}>Use {APP_NAME} Cloud</Link></Button>
          <Button size="lg" variant="outline" asChild><Link to="/local">Use {APP_NAME} Local (private)</Link></Button>
          <Button size="lg" variant="ghost" asChild><Link to="/download">Desktop app</Link></Button>
        </div>
        <p className="mt-3 max-w-xl text-sm text-muted-foreground">Cloud: sign in, share with family. Local: no account — files, search data and chats stay on your device, answered by AI on your own computer. Local needs a free AI app such as Ollama — <Link className="underline" to="/download" hash="ai-setup">setup guide</Link>.</p>
        <div className="mt-16 max-w-2xl rounded-2xl border border-border bg-card p-6 shadow-soft">
          <p className="text-sm text-muted-foreground">You asked</p>
          <p className="mt-1 font-medium">When does my passport expire?</p>
          <p className="mt-4 text-sm text-muted-foreground">{APP_NAME}</p>
          <p className="mt-1">Your passport expires on <strong>14 March 2031</strong>, about 4 years from today. <span className="rounded bg-cite px-1.5 py-0.5 text-xs font-semibold text-cite-foreground">1</span></p>
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <Quote className="size-3.5" /> Passport – Ravi Sharma.pdf · page 2 · "Date of Expiry 14/03/2031"
          </div>
        </div>
      </section>
      <section className="border-t border-border bg-card/50">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-16 md:grid-cols-3">
          {[
            { icon: FileSearch, t: "Answers with sources", d: "Grounded only in your documents, with citations you can open." },
            { icon: BellRing, t: "Never miss an expiry", d: "See what expires in the next 30, 60 or 90 days, and set reminders." },
            { icon: Users, t: "Share with family", d: "Share single documents or whole categories. You stay in control." },
          ].map((f) => (
            <div key={f.t}>
              <f.icon className="size-5 text-primary" />
              <h3 className="mt-3 text-xl font-semibold">{f.t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.d}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
