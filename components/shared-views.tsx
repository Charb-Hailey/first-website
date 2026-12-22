import { DatasetView } from "@/components/dataset-view";
import { PlateView } from "@/components/plate-map";
import type { Plate } from "@/lib/plates";
import { BlotView } from "@/components/blot/blot-editor";
import type { Blot } from "@/lib/blots";
import { FluorView } from "@/components/fluor/fluor-editor";
import type { FluorMerge } from "@/lib/fluor";
import type { Dataset } from "@/lib/datasets";
import { profileName, type Profile } from "@/lib/profiles";
import { Users } from "lucide-react";
import { SECTION_LABEL, SPAN, isNote, resolveLayout, type Block as LayoutBlock } from "@/lib/entry-layout";
import { cn } from "@/lib/utils";

export function SharedBanner({ author, what }: { author: Profile | undefined; what: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground">
      <Users size={14} />
      <span>
        {profileName(author)}
        {author?.display_name && <span className="opacity-70"> @{author.username}</span>} shared this {what} with
        you. You can view it but not edit it.
      </span>
    </div>
  );
}

function Block({ label, text }: { label: string; text: string }) {
  if (!text.trim()) return null;
  return (
    <div className="flex flex-col gap-1">
      <h2 className="text-base font-semibold">{label}</h2>
      <p className="prose-face whitespace-pre-wrap text-sm leading-relaxed">{text}</p>
    </div>
  );
}

export function SharedEntryView({
  entry,
  author,
  datasets,
  plates,
  blots,
  fluors = [],
  layout = [],
}: {
  entry: { title: string; methods: string; results: string; body: string; created_at: string; updated_at: string };
  author: Profile | undefined;
  datasets: Dataset[];
  plates: Plate[];
  blots: Blot[];
  fluors?: FluorMerge[];
  layout?: LayoutBlock[];
}) {
  const items: Record<string, React.ReactNode> = {};
  for (const p of plates) items[`plate:${p.id}`] = <PlateView plate={p} />;
  for (const b of blots) items[`blot:${b.id}`] = <BlotView blot={b} />;
  for (const f of fluors) items[`fluor:${f.id}`] = <FluorView merge={f} />;
  for (const d of datasets) items[`dataset:${d.id}`] = <DatasetView dataset={d} />;
  const text: Record<string, string> = { methods: entry.methods, results: entry.results, body: entry.body };

  // Protocols and calendar events stay private, so those sections never show to friends.
  const blocks = resolveLayout(layout, Object.keys(items)).filter((b) => {
    if (b.hidden || b.key === "protocols" || b.key === "schedule") return false;
    if (isNote(b.key)) return !!b.text?.trim();
    if (b.key in text) return !!text[b.key].trim();
    return true;
  });

  return (
    <>
      <SharedBanner author={author} what="entry" />
      <div className="flex flex-col gap-5 lg:mx-[calc(50%-min(50vw-1.5rem,39rem))]">
        <div>
          <h1 className="text-3xl font-extrabold tracking-[-0.02em]">{entry.title}</h1>
          <p className="text-xs text-foreground/50">
            Created {new Date(entry.created_at).toLocaleString()} · Last edited{" "}
            {new Date(entry.updated_at).toLocaleString()}
          </p>
        </div>
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {blocks.map((b) => (
            <div key={b.key} className={cn("min-w-0", SPAN[b.width])}>
              {b.key in text ? (
                <section className="glass rounded-xl border bg-card p-4 sm:p-5">
                  <Block label={SECTION_LABEL[b.key as "methods"]} text={text[b.key]} />
                </section>
              ) : isNote(b.key) ? (
                <p className="whitespace-pre-wrap rounded-xl border border-dashed border-foreground/25 bg-card p-3 text-sm leading-relaxed">
                  {b.text}
                </p>
              ) : (
                items[b.key]
              )}
            </div>
          ))}
        </div>
        {blocks.length === 0 && <p className="text-sm text-foreground/50">This entry is empty so far.</p>}
      </div>
    </>
  );
}
