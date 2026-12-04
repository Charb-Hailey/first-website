"use server";

import { DEFAULT_FLUOR, FLUOR_BUCKET, fluorPaths, normalizeFluorData } from "@/lib/fluor";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return { supabase, userId: data.claims.sub as string };
}

export async function createFluor(entryId: string): Promise<{ id?: string; error?: string }> {
  const { supabase } = await requireUser();
  // Row Level Security also checks that this entry belongs to the current user.
  const { data, error } = await supabase
    .from("entry_fluor")
    .insert({ entry_id: entryId, name: "Untitled merge", data: DEFAULT_FLUOR })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath(`/notebook/${entryId}`);
  return { id: data.id };
}

export async function saveFluor(
  id: string,
  payload: { name: unknown; data: unknown },
): Promise<{ error?: string; savedAt?: string }> {
  const { supabase, userId } = await requireUser();
  const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 200) : "";
  const { error, count } = await supabase
    .from("entry_fluor")
    .update({ name: name || "Untitled merge", data: normalizeFluorData(payload.data, userId) }, { count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Merge not found." };
  revalidatePath("/");
  return { savedAt: new Date().toISOString() };
}

export async function deleteFluor(id: string, entryId: string) {
  const { supabase, userId } = await requireUser();
  const { data: rows } = await supabase.from("entry_fluor").select("data").eq("id", id).eq("user_id", userId);
  // Storage rules only let a user delete files in their own folder.
  const paths = (rows ?? []).flatMap((r) => fluorPaths(normalizeFluorData(r.data, userId)));
  if (paths.length) await supabase.storage.from(FLUOR_BUCKET).remove(paths);
  await supabase.from("entry_fluor").delete().eq("id", id);
  revalidatePath(`/notebook/${entryId}`);
  revalidatePath("/");
}
