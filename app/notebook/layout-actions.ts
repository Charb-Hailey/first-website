"use server";

import { normalizeLayout } from "@/lib/entry-layout";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return supabase;
}

export type SaveResult = { error?: string; needsMigration?: boolean };

/** Save the order/width of an entry's blocks and the text of its text boxes. */
export async function saveLayout(entryId: string, layout: unknown): Promise<SaveResult> {
  const supabase = await requireUser();
  const { error, count } = await supabase
    .from("notebook_entries")
    .update({ layout: normalizeLayout(layout) }, { count: "exact" })
    .eq("id", entryId);
  if (error) {
    const missing = error.code === "42703" || error.code === "PGRST204" || /layout/.test(error.message);
    return missing ? { needsMigration: true, error: "Run supabase/migrations/0011_entry_layout.sql in Supabase to save layouts." } : { error: error.message };
  }
  if (!count) return { error: "Entry not found." };
  return {};
}

/** Save one or more of an entry's own fields (title, Methods, Results, General notes, sharing). */
export async function saveEntryFields(entryId: string, patch: Record<string, unknown>): Promise<SaveResult> {
  const supabase = await requireUser();
  const update: Record<string, string> = {};
  for (const k of ["methods", "results", "body"] as const) {
    if (typeof patch[k] === "string") update[k] = (patch[k] as string).slice(0, 200000);
  }
  if (typeof patch.title === "string") update.title = patch.title.trim().slice(0, 200) || "Untitled entry";
  if (patch.visibility === "friends" || patch.visibility === "private") update.visibility = patch.visibility;
  if (!Object.keys(update).length) return {};
  const { error, count } = await supabase.from("notebook_entries").update(update, { count: "exact" }).eq("id", entryId);
  if (error) return { error: error.message };
  if (!count) return { error: "Entry not found." };
  revalidatePath("/notebook");
  return {};
}
