import { EventForm } from "@/components/event-form";
import { isKind } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createEvent } from "../actions";

type SearchParams = Promise<{ entry?: string; protocol?: string; idea?: string; date?: string; kind?: string }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : undefined);

async function NewEvent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const entryId = id(params.entry);
  const protocolId = id(params.protocol);
  const ideaId = id(params.idea);
  const date = typeof params.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : undefined;

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");
  const me = claims.claims.sub;

  const [{ data: entries }, { data: protocols }, { data: idea }] = await Promise.all([
    supabase
      .from("notebook_entries")
      .select("id, title")
      .eq("user_id", me)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase.from("protocols").select("id, title").order("title"),
    ideaId
      ? supabase.from("ideas").select("id, title").eq("id", ideaId).eq("user_id", me).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return (
    <>
      {idea && (
        <p className="rounded-md bg-accent px-3 py-2 text-sm">
          Planning idea: <span className="font-medium">{idea.title}</span>. Saving will mark it as{" "}
          <em>Planned</em>.
        </p>
      )}
      <EventForm
        action={createEvent}
        submitLabel="Add to calendar"
        defaults={{
          title: idea?.title,
          kind: isKind(params.kind) ? params.kind : "experiment",
          entryId,
          protocolId,
          ideaId: idea?.id,
          date,
        }}
        entries={entries ?? []}
        protocols={protocols ?? []}
      />
    </>
  );
}

export default function NewEventPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/calendar" className="text-sm text-foreground/60 hover:text-foreground">
        ← Back to calendar
      </Link>
      <h1 className="text-3xl font-extrabold tracking-[-0.025em]">New event</h1>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading…</p>}>
        <NewEvent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
