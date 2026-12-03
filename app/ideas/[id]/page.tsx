import { CommentForm, EditIdeaForm } from "@/components/idea-forms";
import { SharedBanner } from "@/components/shared-views";
import { Button } from "@/components/ui/button";
import { isStatus, STATUS_LABEL, STATUS_STYLE } from "@/lib/ideas";
import { getProfiles, profileName } from "@/lib/profiles";
import { createClient } from "@/lib/supabase/server";
import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { addComment, deleteComment, deleteIdea, updateIdea } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function IdeaDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");
  const me = claims.claims.sub;

  const [{ data: idea }, { data: comments }] = await Promise.all([
    supabase
      .from("ideas")
      .select("id, user_id, visibility, title, details, status, tags, created_at, updated_at")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("idea_comments")
      .select("id, user_id, body, created_at")
      .eq("idea_id", id)
      .order("created_at", { ascending: true }),
  ]);

  if (!idea) notFound();
  const isOwner = idea.user_id === me;
  const status = isStatus(idea.status) ? idea.status : "someday";
  const profiles = await getProfiles(supabase, [idea.user_id, ...(comments ?? []).map((c) => c.user_id)]);

  return (
    <>
      {isOwner ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-foreground/50">
              Added {new Date(idea.created_at).toLocaleString()} · Last edited{" "}
              {new Date(idea.updated_at).toLocaleString()}
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href={`/calendar/new?idea=${idea.id}`}>
                <CalendarPlus size={14} /> Plan it
              </Link>
            </Button>
          </div>
          <EditIdeaForm
            action={updateIdea.bind(null, idea.id)}
            idea={{
              title: idea.title,
              details: idea.details,
              status,
              tags: idea.tags as string[],
              visibility: idea.visibility,
            }}
          />
        </>
      ) : (
        <>
          <SharedBanner author={profiles.get(idea.user_id)} what="idea" />
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-extrabold tracking-[-0.025em]">{idea.title}</h1>
              <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>
            </div>
            {idea.details && <p className="whitespace-pre-wrap text-sm leading-relaxed">{idea.details}</p>}
            {(idea.tags as string[]).length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs text-foreground/50">
                {(idea.tags as string[]).map((t) => (
                  <span key={t}>#{t}</span>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <div className="flex flex-col gap-4 border-t pt-8">
        <h2 className="text-lg font-semibold">
          Comments{comments?.length ? ` (${comments.length})` : ""}
        </h2>
        {comments && comments.length > 0 ? (
          <ul className="flex flex-col gap-3">
            {comments.map((c) => (
              <li key={c.id} className="rounded-lg border p-3">
                <div className="mb-1 text-xs font-medium">
                  {c.user_id === me ? "You" : profileName(profiles.get(c.user_id))}
                </div>
                <p className="whitespace-pre-wrap text-sm">{c.body}</p>
                <div className="mt-2 flex items-center justify-between text-xs text-foreground/50">
                  <span>{new Date(c.created_at).toLocaleString()}</span>
                  {(c.user_id === me || isOwner) && (
                    <form action={deleteComment.bind(null, c.id, idea.id)}>
                      <button type="submit" className="hover:text-destructive">
                        Delete
                      </button>
                    </form>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-foreground/50">
            {isOwner
              ? "No comments yet. Use comments to track how the idea develops."
              : "No comments yet. Share your thoughts!"}
          </p>
        )}
        <CommentForm action={addComment.bind(null, idea.id)} />
      </div>

      {isOwner && (
        <form action={deleteIdea.bind(null, idea.id)} className="border-t pt-6">
          <Button type="submit" variant="destructive" size="sm">
            Delete idea
          </Button>
        </form>
      )}
    </>
  );
}

export default function IdeaPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/ideas" className="text-sm text-foreground/60 hover:text-foreground">
        ← Back to ideas
      </Link>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading idea…</p>}>
        <IdeaDetail params={params} />
      </Suspense>
    </div>
  );
}
