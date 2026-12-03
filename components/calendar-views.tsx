"use client";

import {
  eventDateKey,
  formatEventWhen,
  KIND_LABEL,
  KIND_STYLE,
  localDateKey,
  type CalendarEvent,
} from "@/lib/events";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// True only in the browser, so time-zone-dependent output never mismatches the server render.
function useIsClient() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export function MonthView({ month, events }: { month: string; events: CalendarEvent[] }) {
  const isClient = useIsClient();
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const gridStart = new Date(y, m - 1, 1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  const weeks = days[35].getMonth() === m - 1 ? 6 : 5;
  const today = isClient ? localDateKey(new Date()) : "";

  const byDay = new Map<string, CalendarEvent[]>();
  if (isClient) {
    for (const e of events) {
      const startKey = eventDateKey(e);
      // Multi-day all-day events appear on each day they cover.
      const endKey = e.all_day && e.ends_at ? new Date(e.ends_at).toISOString().slice(0, 10) : startKey;
      for (const d of days) {
        const k = localDateKey(d);
        if (k >= startKey && k <= endKey) byDay.set(k, [...(byDay.get(k) ?? []), e]);
      }
    }
  }

  const label = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Link
          href={`/calendar?month=${shiftMonth(month, -1)}`}
          className="rounded-md border p-1.5 hover:bg-accent"
          aria-label="Previous month"
        >
          <ChevronLeft size={16} />
        </Link>
        <Link
          href={`/calendar?month=${shiftMonth(month, 1)}`}
          className="rounded-md border p-1.5 hover:bg-accent"
          aria-label="Next month"
        >
          <ChevronRight size={16} />
        </Link>
        <h2 className="ml-2 text-lg font-semibold">{label}</h2>
        <Link href="/calendar" className="ml-auto text-xs text-foreground/60 hover:text-foreground">
          Today
        </Link>
      </div>

      <div className="overflow-x-auto">
        <div className="grid min-w-[42rem] grid-cols-7 rounded-lg border text-xs">
          {WEEKDAYS.map((d) => (
            <div key={d} className="border-b bg-muted/50 px-2 py-1.5 font-medium text-foreground/60">
              {d}
            </div>
          ))}
          {days.slice(0, weeks * 7).map((d, i) => {
            const key = localDateKey(d);
            const inMonth = d.getMonth() === m - 1;
            const items = byDay.get(key) ?? [];
            return (
              <div
                key={key}
                className={`min-h-24 border-b p-1.5 ${i % 7 ? "border-l" : ""} ${inMonth ? "" : "bg-muted/30 text-foreground/40"}`}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${
                      key === today ? "bg-foreground text-background font-semibold" : ""
                    }`}
                  >
                    {d.getDate()}
                  </span>
                  <Link
                    href={`/calendar/new?date=${key}`}
                    className="text-foreground/30 hover:text-foreground"
                    aria-label={`Add event on ${key}`}
                    title="Add event"
                  >
                    +
                  </Link>
                </div>
                <div className="flex flex-col gap-1">
                  {items.slice(0, 3).map((e) => (
                    <Link
                      key={e.id}
                      href={`/calendar/${e.id}`}
                      className={`truncate rounded border px-1.5 py-0.5 ${KIND_STYLE[e.kind]}`}
                      title={`${KIND_LABEL[e.kind]}: ${e.title}`}
                    >
                      {!e.all_day && (
                        <span className="opacity-70">
                          {new Date(e.starts_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}{" "}
                        </span>
                      )}
                      {e.title}
                    </Link>
                  ))}
                  {items.length > 3 && <span className="px-1 text-foreground/50">+{items.length - 3} more</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-foreground/60">
        {(Object.keys(KIND_LABEL) as (keyof typeof KIND_LABEL)[]).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-sm border ${KIND_STYLE[k]}`} />
            {KIND_LABEL[k]}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A simple list of events with their dates in your local time. */
export function EventList({ events, empty }: { events: CalendarEvent[]; empty: string }) {
  const isClient = useIsClient();
  if (!events.length) return <p className="text-sm text-foreground/50">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {events.map((e) => (
        <li key={e.id}>
          <Link href={`/calendar/${e.id}`} className="flex items-center gap-3 p-3 text-sm hover:bg-accent">
            <span className={`shrink-0 rounded border px-1.5 py-0.5 text-xs ${KIND_STYLE[e.kind]}`}>
              {KIND_LABEL[e.kind]}
            </span>
            <span className="flex-1 min-w-0 truncate">{e.title}</span>
            <span className="shrink-0 text-xs text-foreground/50">{isClient ? formatEventWhen(e) : ""}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Shows an event's date/time in the viewer's time zone. */
export function EventWhen({ event }: { event: CalendarEvent }) {
  const isClient = useIsClient();
  return <span>{isClient ? formatEventWhen(event) : ""}</span>;
}
