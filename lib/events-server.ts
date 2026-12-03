import { isKind, type CalendarEvent } from "@/lib/events";

export const EVENT_COLUMNS =
  "id, title, description, kind, starts_at, ends_at, all_day, entry_id, protocol_id, idea_id";

type Row = {
  id: string;
  title: string;
  description: string;
  kind: string;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  entry_id: string | null;
  protocol_id: string | null;
  idea_id: string | null;
};

export function toEvent(r: Row): CalendarEvent {
  return { ...r, kind: isKind(r.kind) ? r.kind : "experiment" };
}
