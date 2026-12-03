import { cn } from "@/lib/utils";

/**
 * Three channels overlapping. In dark field they add like emitted light (white where all three meet);
 * in brightfield they multiply like stains. The blend mode is switched in CSS per theme.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("brand-mark size-6 shrink-0", className)}
      style={{ isolation: "isolate" }}
    >
      <circle cx="16" cy="11.5" r="7.5" fill="hsl(var(--data-1))" />
      <circle cx="11.6" cy="19.2" r="7.5" fill="hsl(var(--data-2))" />
      <circle cx="20.4" cy="19.2" r="7.5" fill="hsl(var(--data-3))" />
    </svg>
  );
}
