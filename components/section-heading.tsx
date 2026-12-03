import { FeatureGlyph, type Glyph } from "@/components/home-features";
import { cn } from "@/lib/utils";

const COLOR: Record<Glyph, string> = {
  entry: "text-foreground",
  graph: "text-data-2",
  fit: "text-data-1",
  plate: "text-data-2",
  qpcr: "text-data-3",
  blot: "text-foreground",
  merge: "text-data-4",
  plan: "text-data-1",
};

/** An entry-page section title with the same glyph the home page uses for that tool. */
export function SectionHeading({ glyph, children }: { glyph: Glyph; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 text-xl font-bold tracking-[-0.015em]">
      <svg viewBox="0 0 36 32" aria-hidden="true" className={cn("emit h-6 w-7 shrink-0", COLOR[glyph])}>
        <FeatureGlyph glyph={glyph} />
      </svg>
      {children}
    </h2>
  );
}
