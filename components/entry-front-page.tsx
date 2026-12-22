import { EntryFigure, figureKind, type EntryFigureData } from "@/components/entry-figure";
import { EntryRows, type EntryRow } from "@/components/entry-rows";
import { Users } from "lucide-react";
import Link from "next/link";

/** Entries shown with a figure before the rest become a plain list. */
export const FRONT_PAGE_COUNT = 9;

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function Meta({ entry, figure }: { entry: EntryRow; figure?: EntryFigureData }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[15px] text-muted-foreground">
      <span className="flex items-center gap-3">
        {figureKind(figure)}
        {entry.visibility === "friends" && (
          <span className="flex items-center gap-1.5">
            <Users size={14} aria-hidden="true" /> Shared with friends
          </span>
        )}
      </span>
      <time dateTime={entry.updated_at}>{day(entry.updated_at)}</time>
    </div>
  );
}

/** The notebook as a front page: the latest entry leads, the next few follow in columns, the rest are listed. */
export function EntryFrontPage({ entries, figures }: { entries: EntryRow[]; figures: Record<string, EntryFigureData> }) {
  const [lead, ...others] = entries;
  if (!lead) return null;
  const next = others.slice(0, FRONT_PAGE_COUNT - 1);
  const rest = others.slice(FRONT_PAGE_COUNT - 1);
  const leadFigure = figures[lead.id];
  return (
    <div className="flex flex-col gap-10">
      <article className={`surface grid items-start gap-x-14 gap-y-8 ${leadFigure ? "md:grid-cols-2" : ""}`}>
        <div className="flex min-w-0 flex-col gap-4">
          <Meta entry={lead} figure={leadFigure} />
          <h2 className="break-words font-bold text-3xl leading-[1.1] sm:text-[2.75rem]">
            <Link href={`/notebook/${lead.id}`} className="hover:underline">
              {lead.title || "Untitled entry"}
            </Link>
          </h2>
          {(lead.results || lead.body) && <p className="prose-face line-clamp-4 whitespace-pre-line">{lead.results || lead.body}</p>}
          {lead.methods && (
            <p className="prose-face line-clamp-3">
              <strong className="font-semibold">Methods.</strong> {lead.methods}
            </p>
          )}
          <Link href={`/notebook/${lead.id}`} className="w-fit py-1 text-data-1 underline">
            Open entry
          </Link>
        </div>
        {leadFigure && (
          <figure className="min-w-0">
            <EntryFigure figure={leadFigure} />
            <figcaption className="mt-3 border-t pt-3 text-[15px] text-muted-foreground">
              <strong className="font-semibold text-foreground">Figure 1.</strong> {leadFigure.name}
              {leadFigure.kind === "blot" && " (planned lanes, not a result)"}
            </figcaption>
          </figure>
        )}
      </article>

      {next.length > 0 && (
        <section>
          <h2 className="border-t border-foreground pt-3.5 text-xl font-bold">Earlier entries</h2>
          <div className="mt-4 grid gap-x-14 md:grid-cols-2">
            {next.map((e) => (
              <article key={e.id} className="surface flex min-w-0 flex-col gap-2.5 border-t pb-8 pt-4">
                <Meta entry={e} figure={figures[e.id]} />
                <h3 className="break-words font-bold text-[1.375rem] leading-tight">
                  <Link href={`/notebook/${e.id}`} className="hover:underline">
                    {e.title || "Untitled entry"}
                  </Link>
                </h3>
                {(e.results || e.methods || e.body) && <p className="prose-face line-clamp-2">{e.results || e.methods || e.body}</p>}
                {figures[e.id] && (
                  <div className="max-w-[22rem] pt-2">
                    <EntryFigure figure={figures[e.id]} />
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-bold">Older entries</h2>
          <EntryRows entries={rest} />
        </section>
      )}
    </div>
  );
}
