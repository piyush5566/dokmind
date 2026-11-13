import { Users } from "lucide-react";
import { daysUntil, expiryStatus } from "@/lib/docs";
import { cn } from "@/lib/utils";

export function ExpiryBadge({ date, className }: { date: string | null; className?: string }) {
  const s = expiryStatus(date);
  if (s === "none") return null;
  const d = daysUntil(date!);
  const label = s === "expired" ? `Expired ${-d}d ago` : d === 0 ? "Expires today" : `Expires in ${d}d`;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        s === "expired" || s === "soon" ? "bg-destructive/12 text-destructive" : s === "upcoming" ? "bg-warning/25 text-warning-foreground dark:text-warning" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {s === "ok" ? `Valid till ${date}` : label}
    </span>
  );
}

export function SharedBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
      <Users className="size-3" /> Shared
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  if (status === "ready") return null;
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", status === "failed" ? "bg-destructive/12 text-destructive" : "bg-secondary text-secondary-foreground")}>
      {status === "failed" ? "Failed" : "Processing"}
    </span>
  );
}
