"use server";

import { DEFAULT_BLOT, normalizeBlotData } from "@/lib/blots";
import { removeBlotFiles } from "@/lib/blots-server";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return { supabase, userId: data.claims.sub as string };
}

export async function createBlot(entryId: string): Promise<{ id?: string; error?: string }> {
  const { supabase } = await requireUser();
  // Row Level Security also checks that this entry belongs to the current user.
  const { data, error } = await supabase
    .from("entry_blots")
    .insert({ entry_id: entryId, name: "Untitled western", data: DEFAULT_BLOT })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath(`/notebook/${entryId}`);
  return { id: data.id };
}

export async function saveBlot(
  id: string,
  payload: { name: unknown; data: unknown },
): Promise<{ error?: string; savedAt?: string }> {
  const { supabase, userId } = await requireUser();
  const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 200) : "";
  const { error, count } = await supabase
    .from("entry_blots")
    .update({ name: name || "Untitled western", data: normalizeBlotData(payload.data, userId) }, { count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Western not found." };
  return { savedAt: new Date().toISOString() };
}

export async function deleteBlot(id: string, entryId: string) {
  const { supabase, userId } = await requireUser();
  const { data: rows } = await supabase.from("entry_blots").select("data").eq("id", id).eq("user_id", userId);
  await removeBlotFiles(supabase, rows ?? []);
  await supabase.from("entry_blots").delete().eq("id", id);
  revalidatePath(`/notebook/${entryId}`);
}
