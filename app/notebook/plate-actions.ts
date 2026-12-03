"use server";

import { DEFAULT_LAYOUT, normalizeLayout } from "@/lib/plates";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return supabase;
}

export async function createPlate(entryId: string) {
  const supabase = await requireUser();
  // Row Level Security also checks that this entry belongs to the current user.
  await supabase.from("entry_plates").insert({ entry_id: entryId, name: "Untitled plate", layout: DEFAULT_LAYOUT });
  revalidatePath(`/notebook/${entryId}`);
}

export async function savePlate(
  id: string,
  payload: { name: unknown; layout: unknown },
): Promise<{ error?: string; savedAt?: string }> {
  const supabase = await requireUser();
  const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 200) : "";
  const { error, count } = await supabase
    .from("entry_plates")
    .update({ name: name || "Untitled plate", layout: normalizeLayout(payload.layout) }, { count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Plate not found." };
  return { savedAt: new Date().toISOString() };
}

export async function deletePlate(id: string, entryId: string) {
  const supabase = await requireUser();
  await supabase.from("entry_plates").delete().eq("id", id);
  revalidatePath(`/notebook/${entryId}`);
}
