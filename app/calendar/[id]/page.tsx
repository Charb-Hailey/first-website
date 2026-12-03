import { EventWhen } from "@/components/calendar-views";
import { EventForm } from "@/components/event-form";
import { Button } from "@/components/ui/button";
import { googleCalendarUrl, KIND_LABEL, KIND_STYLE } from "@/lib/events";
import { EVENT_COLUMNS, toEvent } from "@/lib/events-server";
import { createClient } from "@/lib/supabase/server";
import { CalendarPlus, FileText, Lightbulb, NotebookPen } from "lucide-react";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { deleteEvent, updateEvent } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function EventDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");
  const me = claims.claims.sub;

  const { data: row } = await supabase.from("events").select(EVENT_COLUMNS).eq("id", id).maybeSingle();
  if (!row) notFound();
  const event = toEvent(row);

  const [{ data: entries }, { data: protocols }, { data: idea }, origin] = await Promise.all([
    supabase
      .from("notebook_entries")
      .select("id, title")
      .eq("user_id", me)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase.from("protocols").select("id, title").order("title"),
    event.idea_id
      ? supabase.from("ideas").select("id, title").eq("id", event.idea_id).eq("user_id", me).maybeSingle()
      : Promise.resolve({ data: null }),
    siteOrigin(),
  ]);

  const entry = entries?.find((e) => e.id === event.entry_id);
  const protocol = protocols?.find((p) => p.id === event.protocol_id);
  const details = [event.description, `Lab Notebook: ${origin}/calendar/${event.id}`].filter(Boolean).join("\n\n");

  return (
    <>
      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded border px-2 py-0.5 text-xs ${KIND_STYLE[event.kind]}`}>
            {KIND_LABEL[event.kind]}
          </span>
          <span className="font-semibold">{event.title}</span>
        </div>
        <div className="text-sm text-foreground/70">
          <EventWhen event={event} />
        </div>
        {(entry || protocol || idea) && (
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {entry && (
              <Link href={`/notebook/${entry.id}`} className="flex items-center gap-1.5 hover:underline">
                <NotebookPen size={14} className="text-foreground/50" /> {entry.title}
              </Link>
            )}
            {protocol && (
              <span className="flex items-center gap-1.5">
                <FileText size={14} className="text-foreground/50" />
                <Link href={`/protocols/${protocol.id}`} className="hover:underline">
                  {protocol.title}
                </Link>
                <a
                  href={`/protocols/${protocol.id}/file`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-foreground/60 hover:text-foreground"
                >
                  (open)
                </a>
              </span>
            )}
            {idea && (
              <Link href={`/ideas/${idea.id}`} className="flex items-center gap-1.5 hover:underline">
                <Lightbulb size={14} className="text-foreground/50" /> {idea.title}
              </Link>
            )}
          </div>
        )}
        <div>
          <Button asChild size="sm" variant="outline">
            <a href={googleCalendarUrl(event, details)} target="_blank" rel="noreferrer">
              <CalendarPlus size={14} /> Add to Google Calendar
            </a>
          </Button>
        </div>
      </div>

      <h2 className="text-lg font-semibold">Edit event</h2>
      <EventForm
        action={updateEvent.bind(null, event.id)}
        submitLabel="Save"
        event={event}
        entries={entries ?? []}
        protocols={protocols ?? []}
      />

      <form action={deleteEvent.bind(null, event.id)} className="border-t pt-6">
        <Button type="submit" variant="destructive" size="sm">
          Delete event
        </Button>
      </form>
    </>
  );
}

export default function EventPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/calendar" className="text-sm text-foreground/60 hover:text-foreground">
        ← Back to calendar
      </Link>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading event…</p>}>
        <EventDetail params={params} />
      </Suspense>
    </div>
  );
}
