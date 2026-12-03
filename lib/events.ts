// Shared calendar helpers (server and client).

export const EVENT_KINDS = ["experiment", "deadline", "meeting", "reminder"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const KIND_LABEL: Record<EventKind, string> = {
  experiment: "Experiment",
  deadline: "Deadline",
  meeting: "Meeting",
  reminder: "Reminder",
};

export const KIND_STYLE: Record<EventKind, string> = {
  experiment: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
  deadline: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  meeting: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
  reminder: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
};

export function isKind(v: unknown): v is EventKind {
  return typeof v === "string" && (EVENT_KINDS as readonly string[]).includes(v);
}

export type CalendarEvent = {
  id: string;
  title: string;
  description: string;
  kind: EventKind;
  starts_at: string; // ISO
  ends_at: string | null; // ISO
  all_day: boolean;
  entry_id: string | null;
  protocol_id: string | null;
  idea_id: string | null;
};

/*
 * All-day events are stored at midnight UTC of their date, so they show on the same date
 * everywhere. Timed events are real instants shown in the viewer's own time zone.
 */

/** "YYYY-MM-DD" for the day an event falls on, in the viewer's time zone (client only for timed events). */
export function eventDateKey(e: Pick<CalendarEvent, "starts_at" | "all_day">) {
  const d = new Date(e.starts_at);
  return e.all_day ? d.toISOString().slice(0, 10) : localDateKey(d);
}

export function localDateKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatEventWhen(e: Pick<CalendarEvent, "starts_at" | "ends_at" | "all_day">) {
  const start = new Date(e.starts_at);
  if (e.all_day) {
    const opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" };
    const first = start.toLocaleDateString(undefined, opts);
    if (e.ends_at) {
      const last = new Date(new Date(e.ends_at).getTime());
      if (last.toISOString().slice(0, 10) !== start.toISOString().slice(0, 10)) {
        return `${first} – ${last.toLocaleDateString(undefined, opts)} · all day`;
      }
    }
    return `${first} · all day`;
  }
  const day = start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const t = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return e.ends_at ? `${day} · ${t(start)} – ${t(new Date(e.ends_at))}` : `${day} · ${t(start)}`;
}

// ---- Google Calendar "Add event" link (option A) ----

function gcalStamp(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, ""); // 20261205T140000Z
}
function gcalDate(d: Date) {
  return d.toISOString().slice(0, 10).replace(/-/g, ""); // 20261205
}

export function googleCalendarUrl(e: CalendarEvent, details: string) {
  const start = new Date(e.starts_at);
  let dates: string;
  if (e.all_day) {
    const last = e.ends_at ? new Date(e.ends_at) : start;
    const endExclusive = new Date(last.getTime() + 24 * 3600 * 1000);
    dates = `${gcalDate(start)}/${gcalDate(endExclusive)}`;
  } else {
    const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3600 * 1000);
    dates = `${gcalStamp(start)}/${gcalStamp(end)}`;
  }
  const params = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates, details });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// ---- iCalendar feed (option B) ----

function icsEscape(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 bytes, as the iCalendar format requires. */
function fold(line: string) {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join("\r\n ");
}

export type FeedEvent = {
  id: string;
  title: string;
  description: string;
  kind: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  updated_at?: string;
};

export function buildIcs(events: FeedEvent[], siteUrl: string) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lab Notebook//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Lab Notebook",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  const now = gcalStamp(new Date());
  for (const e of events) {
    const kind = isKind(e.kind) ? e.kind : "experiment";
    const start = new Date(e.starts_at);
    lines.push("BEGIN:VEVENT", `UID:${e.id}@lab-notebook`, `DTSTAMP:${now}`);
    if (e.updated_at) lines.push(`LAST-MODIFIED:${gcalStamp(new Date(e.updated_at))}`);
    if (e.all_day) {
      const last = e.ends_at ? new Date(e.ends_at) : start;
      lines.push(
        `DTSTART;VALUE=DATE:${gcalDate(start)}`,
        `DTEND;VALUE=DATE:${gcalDate(new Date(last.getTime() + 24 * 3600 * 1000))}`,
      );
    } else {
      const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3600 * 1000);
      lines.push(`DTSTART:${gcalStamp(start)}`, `DTEND:${gcalStamp(end)}`);
    }
    const link = `${siteUrl}/calendar/${e.id}`;
    const desc = [e.description, `Open in Lab Notebook: ${link}`].filter(Boolean).join("\n\n");
    lines.push(
      `SUMMARY:${icsEscape(`${KIND_LABEL[kind]}: ${e.title}`)}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      `CATEGORIES:${KIND_LABEL[kind]}`,
      `URL:${link}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
