import { EventList, MonthView } from "@/components/calendar-views";
import { FeedPanel } from "@/components/feed-panel";
import { Button } from "@/components/ui/button";
import { EVENT_COLUMNS, toEvent } from "@/lib/events-server";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

type SearchParams = Promise<{ month?: string }>;

async function CalendarContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const month =
    typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)
      ? params.month
      : new Date().toISOString().slice(0, 7);

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");

  // Fetch a little beyond the month so the grid's leading/trailing days and time zones are covered.
  const [y, m] = month.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1) - 8 * 86400000).toISOString();
  const to = new Date(Date.UTC(y, m, 1) + 15 * 86400000).toISOString();
  const now = Date.now();

  const [{ data: monthRows, error }, { data: upcomingRows }, { data: feed }] = await Promise.all([
    supabase
      .from("events")
      .select(EVENT_COLUMNS)
      .lt("starts_at", to)
      .or(`starts_at.gte.${from},ends_at.gte.${from}`)
      .order("starts_at"),
    supabase
      .from("events")
      .select(EVENT_COLUMNS)
      .gte("starts_at", new Date(now - 86400000).toISOString())
      .order("starts_at")
      .limit(8),
    supabase.from("calendar_feeds").select("token").maybeSingle(),
  ]);

  if (error) return <p className="text-sm text-red-500">Couldn&apos;t load your calendar: {error.message}</p>;

  return (
    <div className="flex flex-col gap-8">
      <MonthView month={month} events={(monthRows ?? []).map(toEvent)} />
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Coming up</h2>
        <EventList
          events={(upcomingRows ?? []).map(toEvent)}
          empty="Nothing scheduled yet. Click “New event” or the + on any day."
        />
      </div>
      <FeedPanel token={feed?.token ?? null} />
    </div>
  );
}

export default function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Calendar</h1>
          <p className="text-sm text-foreground/60">Experiments, deadlines, meetings, and reminders.</p>
        </div>
        <Button asChild>
          <Link href="/calendar/new">New event</Link>
        </Button>
      </div>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading calendar…</p>}>
        <CalendarContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
