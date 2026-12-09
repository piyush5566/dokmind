import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Apple, Download, Monitor, ShieldCheck, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/app/Logo";
import { detectOs, downloadUrl, INSTALLERS, ARTIFACT_PREFIX, ARTIFACT_SLUG, RELEASES_URL, RELEASE_VERSION, type Installer } from "@/lib/downloads";
import { APP_NAME } from "@/lib/edition";

export const Route = createFileRoute("/download")({
  head: () => ({
    meta: [
      { title: `Download ${APP_NAME} Local for Windows, Mac and Linux` },
      { name: "description", content: "Free desktop app that keeps every document on your computer and works offline. Installers for Windows, Mac and Linux." },
      { property: "og:title", content: `Download ${APP_NAME} Local` },
      { property: "og:description", content: "Private, offline document assistant for Windows, Mac and Linux." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DownloadPage,
});

const byId = (id: Installer["id"]) => INSTALLERS.find((i) => i.id === id)!;

function DownloadButton({ inst, primary }: { inst: Installer; primary?: boolean }) {
  return (
    <Button size={primary ? "lg" : "default"} variant={primary ? "default" : "outline"} asChild>
      <a href={downloadUrl(inst.file)} download>
        <Download className="size-4" /> {inst.label} · {inst.sizeMb} MB
      </a>
    </Button>
  );
}

function DownloadPage() {
  const [os, setOs] = useState<ReturnType<typeof detectOs> | null>(null);
  useEffect(() => {
    setOs(detectOs(navigator.userAgent, navigator.platform));
  }, []);

  const suggested: Installer[] =
    os === "windows" ? [byId("windows")] : os === "mac" ? [byId("mac-arm64"), byId("mac-x64")] : os === "linux" ? [byId("linux-appimage"), byId("linux-deb")] : [];

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link to="/"><Logo /></Link>
        <Button variant="ghost" asChild><Link to="/local">Try in browser</Link></Button>
      </header>
      <main className="mx-auto max-w-4xl px-6 pb-20 pt-10">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">Version {RELEASE_VERSION}</p>
        <h1 className="mt-3 text-4xl font-semibold md:text-6xl">Download {APP_NAME} Local</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">A desktop app that keeps your documents, search data and chats on your computer. Works offline, no account needed.</p>

        <div className="mt-8 flex flex-wrap gap-3">
          {suggested.length > 0
            ? suggested.map((i, n) => <DownloadButton key={i.id} inst={i} primary={n === 0} />)
            : <p className="text-sm text-muted-foreground">{os === "other" ? "The desktop app is for computers. On a phone, use the browser version instead." : "Choose your system below."}</p>}
        </div>
        {os === "mac" && <p className="mt-2 text-sm text-muted-foreground">Not sure which Mac? Apple menu → About This Mac: "Apple M…" chip means Apple Silicon, "Intel" means Intel.</p>}

        <h2 className="mt-14 text-2xl font-semibold">All downloads</h2>
        <div className="mt-4 grid gap-3">
          {INSTALLERS.map((i) => (
            <div key={i.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border bg-card p-4">
              <div className="min-w-0">
                <p className="truncate font-medium">{i.label}</p>
                <p className="truncate text-xs text-muted-foreground">{i.file} · {i.sizeMb} MB</p>
              </div>
              <Button variant="outline" size="sm" asChild><a href={downloadUrl(i.file)} download aria-label={`Download for ${i.label}`}><Download className="size-4" /> Download</a></Button>
            </div>
          ))}
        </div>

        <h2 className="mt-14 text-2xl font-semibold">Installing</h2>
        <p className="mt-2 text-sm text-muted-foreground">The installers aren't signed by Microsoft or Apple yet, so your computer asks you to confirm the first time.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <section className="rounded-xl border border-border bg-card p-5">
            <Monitor className="size-5 text-primary" />
            <h3 className="mt-2 font-semibold">Windows</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-sm text-muted-foreground">
              <li>If your browser says the file "isn't commonly downloaded", choose Keep.</li>
              <li>Open {ARTIFACT_PREFIX}-Setup.exe.</li>
              <li>On "Windows protected your PC", click More info → Run anyway.</li>
            </ol>
          </section>
          <section className="rounded-xl border border-border bg-card p-5">
            <Apple className="size-5 text-primary" />
            <h3 className="mt-2 font-semibold">Mac</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-sm text-muted-foreground">
              <li>Open the .dmg and drag {APP_NAME} Local to Applications.</li>
              <li>In Applications, right-click {APP_NAME} Local → Open → Open.</li>
              <li>If it's still blocked: System Settings → Privacy & Security → Open Anyway.</li>
            </ol>
          </section>
          <section className="rounded-xl border border-border bg-card p-5">
            <Terminal className="size-5 text-primary" />
            <h3 className="mt-2 font-semibold">Linux</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-sm text-muted-foreground">
              <li>AppImage: right-click → Properties → allow running as program, then open it.</li>
              <li>Debian/Ubuntu: open the .deb with Software Install, or run <code>sudo apt install ./{ARTIFACT_SLUG}_{RELEASE_VERSION}_amd64.deb</code>.</li>
            </ol>
          </section>
        </div>

        <div className="mt-10 flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          <p>Your documents never leave your computer unless you turn on a {APP_NAME} Cloud AI step in Settings. To update, install a newer version over the old one; your data stays. <a className="underline" href={RELEASES_URL} target="_blank" rel="noreferrer">All versions</a></p>
        </div>
      </main>
    </div>
  );
}
