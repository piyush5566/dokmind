import { Link } from "@tanstack/react-router";
import { FileImage, FileText, FileType } from "lucide-react";
import type { DocRow } from "@/hooks/use-documents";
import { ExpiryBadge, SharedBadge, StatusBadge } from "./badges";

export function DocIcon({ mime, className }: { mime: string; className?: string }) {
  const I = mime.startsWith("image/") ? FileImage : mime === "application/pdf" ? FileText : FileType;
  return <I className={className} />;
}

export function DocCard({ doc, ownerName, mine }: { doc: DocRow; ownerName?: string | undefined; mine: boolean }) {
  return (
    <Link
      to="/documents/$id"
      params={{ id: doc.id }}
      search={{ page: undefined }}
      className="group animate-rise flex flex-col rounded-xl border border-border bg-card p-4 shadow-soft transition hover:-translate-y-0.5 hover:border-primary/40"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="rounded-lg bg-accent p-2 text-accent-foreground"><DocIcon mime={doc.mime_type} className="size-5" /></div>
        <div className="flex flex-wrap justify-end gap-1">
          <StatusBadge status={doc.status} />
          {doc.is_shared && mine && <SharedBadge />}
        </div>
      </div>
      <p className="mt-3 line-clamp-2 font-medium group-hover:text-primary">{doc.name}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {doc.category} · {new Date(doc.created_at).toLocaleDateString()} · {mine ? "You" : ownerName ?? "Family"}
      </p>
      <div className="mt-3"><ExpiryBadge date={doc.expiry_date} /></div>
    </Link>
  );
}
