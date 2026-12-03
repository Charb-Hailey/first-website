"use server";

import { isKind } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type EventFormState = { message?: string; error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return supabase;
}

function optionalId(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "";
  return UUID.test(s) ? s : null;
}

function readEvent(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const kind = formData.get("kind");
  const allDay = formData.get("all_day") === "true";
  const startsAt = new Date(String(formData.get("starts_at") ?? ""));
  const endsRaw = String(formData.get("ends_at") ?? "");
  const endsAt = endsRaw ? new Date(endsRaw) : null;

  if (!title) return { error: "Give the event a title." } as const;
  if (Number.isNaN(startsAt.getTime())) return { error: "Pick a start date." } as const;
  if (endsAt && Number.isNaN(endsAt.getTime())) return { error: "The end date isn't valid." } as const;
  if (endsAt && endsAt < startsAt) return { error: "The end can't be before the start." } as const;

  return {
    row: {
      title,
      description: String(formData.get("description") ?? "").slice(0, 5000),
      kind: isKind(kind) ? kind : "experiment",
      all_day: allDay,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt ? endsAt.toISOString() : null,
      entry_id: optionalId(formData.get("entry_id")),
      protocol_id: optionalId(formData.get("protocol_id")),
      idea_id: optionalId(formData.get("idea_id")),
    },
  } as const;
}

function revalidateLinked(row: { entry_id: string | null; idea_id: string | null }) {
  revalidatePath("/calendar");
  if (row.entry_id) revalidatePath(`/notebook/${row.entry_id}`);
  if (row.idea_id) revalidatePath(`/ideas/${row.idea_id}`);
}

export async function createEvent(_prev: EventFormState, formData: FormData): Promise<EventFormState> {
  const supabase = await requireUser();
  const parsed = readEvent(formData);
  if ("error" in parsed) return { error: parsed.error };

  const { error } = await supabase.from("events").insert(parsed.row);
  if (error) return { error: error.message };

  // Scheduling an idea moves it from "Someday" to "Planned".
  if (parsed.row.idea_id) {
    await supabase.from("ideas").update({ status: "planned" }).eq("id", parsed.row.idea_id).eq("status", "someday");
    revalidatePath("/ideas");
  }
  revalidateLinked(parsed.row);

  const month = String(formData.get("month") ?? "");
  redirect(/^\d{4}-\d{2}$/.test(month) ? `/calendar?month=${month}` : "/calendar");
}

export async function updateEvent(
  id: string,
  _prev: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const supabase = await requireUser();
  const parsed = readEvent(formData);
  if ("error" in parsed) return { error: parsed.error };

  const { error, count } = await supabase
    .from("events")
    .update(parsed.row, { count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Event not found." };

  revalidateLinked(parsed.row);
  revalidatePath(`/calendar/${id}`);
  return {
    message: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
  };
}

export async function deleteEvent(id: string) {
  const supabase = await requireUser();
  await supabase.from("events").delete().eq("id", id);
  revalidatePath("/calendar");
  redirect("/calendar");
}

/** Creates (or replaces) your private subscribe link. The old link stops working. */
export async function resetFeedToken() {
  const supabase = await requireUser();
  const token = randomBytes(24).toString("base64url"); // 32 characters
  await supabase.from("calendar_feeds").upsert({ token }, { onConflict: "user_id" });
  revalidatePath("/calendar");
}

export async function turnOffFeed() {
  const supabase = await requireUser();
  const { data } = await supabase.auth.getClaims();
  await supabase.from("calendar_feeds").delete().eq("user_id", data!.claims.sub);
  revalidatePath("/calendar");
}
