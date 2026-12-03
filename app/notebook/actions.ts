"use server";

import { removeBlotFiles } from "@/lib/blots-server";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type EntryFormState = { message?: string; error?: string };

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return supabase;
}

function readForm(formData: FormData) {
  const title = String(formData.get("title") ?? "").trim().slice(0, 200);
  const text = (key: string) => String(formData.get(key) ?? "");
  return {
    title: title || "Untitled entry",
    methods: text("methods"),
    results: text("results"),
    body: text("body"),
    visibility: formData.get("visibility") === "friends" ? "friends" : "private",
  };
}

export async function createEntry(
  _prev: EntryFormState,
  formData: FormData,
): Promise<EntryFormState> {
  const supabase = await requireUser();
  const { data, error } = await supabase
    .from("notebook_entries")
    .insert(readForm(formData))
    .select("id")
    .single();

  if (error) return { error: error.message };

  revalidatePath("/notebook");
  redirect(`/notebook/${data.id}`);
}

export async function updateEntry(
  id: string,
  _prev: EntryFormState,
  formData: FormData,
): Promise<EntryFormState> {
  const supabase = await requireUser();
  const { error, count } = await supabase
    .from("notebook_entries")
    .update(readForm(formData), { count: "exact" })
    .eq("id", id);

  if (error) return { error: error.message };
  if (!count) return { error: "Entry not found." };

  revalidatePath("/notebook");
  revalidatePath(`/notebook/${id}`);
  return {
    message: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
  };
}

export async function deleteEntry(id: string) {
  const supabase = await requireUser();
  // Remove this entry's western blot image files first (the database rows are removed automatically).
  const { data: blots } = await supabase.from("entry_blots").select("data").eq("entry_id", id);
  if (blots?.length) await removeBlotFiles(supabase, blots);
  await supabase.from("notebook_entries").delete().eq("id", id);
  revalidatePath("/notebook");
  redirect("/notebook");
}
