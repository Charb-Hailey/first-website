import { NewIdeaForm } from "@/components/idea-forms";
import { IDEA_STATUSES, isStatus, STATUS_LABEL, STATUS_STYLE, type IdeaStatus } from "@/lib/ideas";
import { createClient } from "@/lib/supabase/server";
import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createIdea } from "./actions";

type SearchParams = Promise<{ status?: string; tag?: string }>;

function filterHref(status: string | undefined, tag: string | undefined) {
  const q = new URLSearchParams();
  if (status) q.set("status", status);
  if (tag) q.set("tag", tag);
  const s = q.toString();
  return s ? `/ideas?${s}` : "/ideas";
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={`rounded-full border px-3 py-1 text-xs ${
        active ? "bg-foreground text-background border-foreground" : "text-foreground/70 hover:bg-accent"
      }`}
    >
      {children}
    </Link>
  );
}

async function IdeaList({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const status = isStatus(params.status) ? params.status : undefined;
  const tag = typeof params.tag === "string" && params.tag ? params.tag.slice(0, 30) : undefined;

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");

  let query = supabase
    .from("ideas")
    .select("id, title, details, status, tags, visibility, updated_at, idea_comments(count)")
    .eq("user_id", claims.claims.sub)
    .order("updated_at", { ascending: false });
  if (status) query = query.eq("status", status);
  if (tag) query = query.contains("tags", [tag]);

  const [{ data: ideas, error }, { data: allTags }] = await Promise.all([
    query,
    supabase.from("ideas").select("tags").eq("user_id", claims.claims.sub),
  ]);

  if (error) {
    return <p className="text-sm text-red-500">Couldn&apos;t load ideas: {error.message}</p>;
  }

  const tagList = [...new Set((allTags ?? []).flatMap((r) => r.tags as string[]))].sort();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Chip href={filterHref(undefined, tag)} active={!status}>
          All
        </Chip>
        {IDEA_STATUSES.map((s) => (
          <Chip key={s} href={filterHref(s, tag)} active={status === s}>
            {STATUS_LABEL[s]}
          </Chip>
        ))}
        {tagList.length > 0 && <span className="mx-1 h-4 border-l" />}
        {tagList.map((t) => (
          <Chip key={t} href={filterHref(status, tag === t ? undefined : t)} active={tag === t}>
            #{t}
          </Chip>
        ))}
      </div>

      {ideas.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center text-foreground/60">
          {status || tag ? "No ideas match this filter." : "No ideas yet. Add your first one above."}
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {ideas.map((idea) => {
            const s: IdeaStatus = isStatus(idea.status) ? idea.status : "someday";
            const comments = (idea.idea_comments as { count: number }[] | null)?.[0]?.count ?? 0;
            return (
              <li key={idea.id}>
                <Link
                  href={`/ideas/${idea.id}`}
                  className="flex h-full flex-col gap-2 rounded-lg border p-4 hover:bg-accent"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-medium">
                      {idea.title}
                      {idea.visibility === "friends" && (
                        <span className="ml-2 rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-normal text-blue-700 dark:text-blue-300">
                          Shared
                        </span>
                      )}
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[s]}`}>
                      {STATUS_LABEL[s]}
                    </span>
                  </div>
                  {idea.details && (
                    <p className="text-sm text-foreground/60 line-clamp-2">{idea.details}</p>
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-foreground/50">
                    {(idea.tags as string[]).map((t) => (
                      <span key={t}>#{t}</span>
                    ))}
                    <span className="ml-auto flex items-center gap-1">
                      <MessageSquare size={12} /> {comments}
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function IdeasPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Ideas</h1>
        <p className="text-sm text-foreground/60">Future experiments, hunches, and things to try.</p>
      </div>
      <NewIdeaForm action={createIdea} />
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading ideas…</p>}>
        <IdeaList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
