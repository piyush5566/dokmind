import mark from "@/assets/docmind-mark.png";
import { APP_NAME } from "@/lib/edition";

export function Logo() {
  return (
    <div className="flex items-center gap-2">
      <img src={mark} alt="" width={28} height={28} className="size-7 dark:brightness-150" />
      <span className="font-display text-xl font-semibold tracking-tight">{APP_NAME}</span>
    </div>
  );
}
