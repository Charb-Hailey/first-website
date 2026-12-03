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
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{text}</p>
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
}: {
  entry: { title: string; methods: string; results: string; body: string; created_at: string; updated_at: string };
  author: Profile | undefined;
  datasets: Dataset[];
  plates: Plate[];
  blots: Blot[];
  fluors?: FluorMerge[];
}) {
  const empty =
    !entry.methods.trim() &&
    !entry.results.trim() &&
    !entry.body.trim() &&
    datasets.length === 0 &&
    plates.length === 0 &&
    blots.length === 0 &&
    fluors.length === 0;
  return (
    <>
      <SharedBanner author={author} what="entry" />
      <div>
        <h1 className="text-2xl font-bold">{entry.title}</h1>
        <p className="text-xs text-foreground/50">
          Created {new Date(entry.created_at).toLocaleString()} · Last edited{" "}
          {new Date(entry.updated_at).toLocaleString()}
        </p>
      </div>
      <Block label="Methods" text={entry.methods} />
      <Block label="Results" text={entry.results} />
      <Block label="General notes" text={entry.body} />
      {plates.length > 0 && (
        <div className="flex flex-col gap-4 border-t pt-6">
          <h2 className="text-lg font-semibold">Plate maps</h2>
          {plates.map((p) => (
            <PlateView key={p.id} plate={p} />
          ))}
        </div>
      )}
      {blots.length > 0 && (
        <div className="flex flex-col gap-4 border-t pt-6">
          <h2 className="text-lg font-semibold">Westerns</h2>
          {blots.map((b) => (
            <BlotView key={b.id} blot={b} />
          ))}
        </div>
      )}
      {fluors.length > 0 && (
        <div className="flex flex-col gap-4 border-t pt-6">
          <h2 className="text-lg font-semibold">Fluorescence images</h2>
          {fluors.map((f) => (
            <FluorView key={f.id} merge={f} />
          ))}
        </div>
      )}
      {datasets.length > 0 && (
        <div className="flex flex-col gap-4 border-t pt-6">
          <h2 className="text-lg font-semibold">Data &amp; figures</h2>
          {datasets.map((d) => (
            <DatasetView key={d.id} dataset={d} />
          ))}
        </div>
      )}
      {empty && <p className="text-sm text-foreground/50">This entry is empty so far.</p>}
    </>
  );
}
