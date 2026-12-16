import { cn } from "@/lib/utils";

// A thin gold rule with a diamond in the middle.
export function GoldDivider({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("flex items-center gap-3 text-gold-400", className)}
    >
      <span className="h-px flex-1 bg-linear-to-r from-transparent to-gold-400" />
      <span className="size-2 rotate-45 border border-gold-200" />
      <span className="h-px flex-1 bg-linear-to-l from-transparent to-gold-400" />
    </div>
  );
}
