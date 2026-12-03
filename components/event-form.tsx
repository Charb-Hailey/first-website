"use client";

import type { EventFormState } from "@/app/calendar/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EVENT_KINDS, KIND_LABEL, localDateKey, type CalendarEvent, type EventKind } from "@/lib/events";
import { useActionState, useEffect, useState } from "react";

type Option = { id: string; title: string };

type Props = {
  action: (prev: EventFormState, formData: FormData) => Promise<EventFormState>;
  submitLabel: string;
  event?: CalendarEvent;
  defaults?: { title?: string; kind?: EventKind; entryId?: string; protocolId?: string; ideaId?: string; date?: string };
  entries: Option[];
  protocols: Option[];
};

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function initialWhen(event?: CalendarEvent) {
  if (!event) return { date: "", endDate: "", startTime: "09:00", endTime: "" };
  const start = new Date(event.starts_at);
  const end = event.ends_at ? new Date(event.ends_at) : null;
  if (event.all_day) {
    const date = start.toISOString().slice(0, 10);
    const endDate = end ? end.toISOString().slice(0, 10) : "";
    return { date, endDate: endDate !== date ? endDate : "", startTime: "09:00", endTime: "" };
  }
  return {
    date: localDateKey(start),
    endDate: "",
    startTime: `${pad(start.getHours())}:${pad(start.getMinutes())}`,
    endTime: end ? `${pad(end.getHours())}:${pad(end.getMinutes())}` : "",
  };
}

export function EventForm({ action, submitLabel, event, defaults, entries, protocols }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  const init = initialWhen(event);
  const [kind, setKind] = useState<EventKind>(event?.kind ?? defaults?.kind ?? "experiment");
  const [allDay, setAllDay] = useState(event?.all_day ?? (defaults?.kind === "deadline"));
  const [date, setDate] = useState(init.date || defaults?.date || "");
  const [endDate, setEndDate] = useState(init.endDate);
  const [startTime, setStartTime] = useState(init.startTime);
  const [endTime, setEndTime] = useState(init.endTime);

  // Default new events to today, using this computer's date.
  useEffect(() => {
    if (!date) setDate(localDateKey(new Date()));
  }, [date]);

  // Convert what you typed (your local time) into exact moments for the database.
  let startsAt = "";
  let endsAt = "";
  if (date) {
    if (allDay) {
      startsAt = `${date}T00:00:00.000Z`;
      endsAt = endDate && endDate > date ? `${endDate}T00:00:00.000Z` : "";
    } else {
      const s = new Date(`${date}T${startTime || "09:00"}`);
      startsAt = Number.isNaN(s.getTime()) ? "" : s.toISOString();
      if (endTime) {
        const e = new Date(`${date}T${endTime}`);
        endsAt = Number.isNaN(e.getTime()) ? "" : e.toISOString();
      }
    }
  }

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <input type="hidden" name="starts_at" value={startsAt} />
      <input type="hidden" name="ends_at" value={endsAt} />
      <input type="hidden" name="all_day" value={String(allDay)} />
      <input type="hidden" name="month" value={date.slice(0, 7)} />
      {defaults?.ideaId && <input type="hidden" name="idea_id" value={defaults.ideaId} />}
      {event?.idea_id && <input type="hidden" name="idea_id" value={event.idea_id} />}

      <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
        <div className="grid gap-2">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            name="title"
            defaultValue={event?.title ?? defaults?.title ?? ""}
            placeholder="e.g. Image fixed cells on confocal"
            maxLength={200}
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="kind">Type</Label>
          <select
            id="kind"
            name="kind"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as EventKind;
              setKind(k);
              if (k === "deadline") setAllDay(true);
            }}
            className={selectClass}
          >
            {EVENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border p-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
          All day
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1">
            <Label htmlFor="date" className="text-xs text-foreground/60">
              {allDay ? "Start date" : "Date"}
            </Label>
            <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          {allDay ? (
            <div className="grid gap-1">
              <Label htmlFor="endDate" className="text-xs text-foreground/60">
                End date (optional)
              </Label>
              <Input
                id="endDate"
                type="date"
                value={endDate}
                min={date}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          ) : (
            <>
              <div className="grid gap-1">
                <Label htmlFor="startTime" className="text-xs text-foreground/60">
                  Start time
                </Label>
                <Input
                  id="startTime"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="endTime" className="text-xs text-foreground/60">
                  End time (optional)
                </Label>
                <Input id="endTime" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </div>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="description">Notes</Label>
        <textarea
          id="description"
          name="description"
          rows={3}
          defaultValue={event?.description ?? ""}
          placeholder="Samples to prep, equipment to book, who's involved…"
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm leading-relaxed shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="entry_id">Notebook entry (optional)</Label>
          <select
            id="entry_id"
            name="entry_id"
            defaultValue={event?.entry_id ?? defaults?.entryId ?? ""}
            className={selectClass}
          >
            <option value="">None</option>
            {entries.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="protocol_id">Protocol (optional)</Label>
          <select
            id="protocol_id"
            name="protocol_id"
            defaultValue={event?.protocol_id ?? defaults?.protocolId ?? ""}
            className={selectClass}
          >
            <option value="">None</option>
            {protocols.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending || !startsAt}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {state.message && <span className="text-sm text-foreground/60">{state.message}</span>}
        {state.error && <span className="text-sm text-destructive">{state.error}</span>}
      </div>
    </form>
  );
}
