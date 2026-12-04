import { Illuminate } from "@/components/illuminate";
import { Users } from "lucide-react";
import Link from "next/link";

export type EntryRow = {
  id: string;
  title: string;
  methods: string | null;
  results: string | null;
  body: string | null;
  visibility: string;
  updated_at: string;
};

/** The notebook's entry list: date in the margin, title, a line of what was found. */
export function EntryRows({ entries }: { entries: EntryRow[] }) {
  return (
    <Illuminate className="surface rounded-xl">
      <ul className="border-t">
        {entries.map((entry) => {
          const updated = new Date(entry.updated_at);
          return (
            <li key={entry.id} className="border-b">
              <Link
                href={`/notebook/${entry.id}`}
                className="group grid grid-cols-1 gap-1 rounded-md px-3 py-5 transition-colors hover:bg-foreground/[0.03] sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-6 sm:px-4"
              >
                {/* The date sits in the margin, the way it does in a paper lab notebook. */}
                <time
                  dateTime={entry.updated_at}
                  className="font-data pt-0.5 text-xs text-muted-foreground"
                >
                  {updated.toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </time>
                <div className="min-w-0">
                  <p className="text-[17px] font-bold leading-snug group-hover:underline group-hover:decoration-foreground/30">
                    {entry.title}
                  </p>
                  {(entry.results || entry.methods || entry.body) && (
                    <p className="mt-1.5 line-clamp-2 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
                      {entry.results || entry.methods || entry.body}
                    </p>
                  )}
                  {entry.visibility === "friends" && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Users size={13} aria-hidden="true" />
                      Shared with friends
                    </p>
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Illuminate>
  );
}
