"use server";

import {
  DEFAULT_CHART,
  DEFAULT_DATA,
  normalizeChart,
  normalizeData,
} from "@/lib/datasets";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return supabase;
}

export async function createDataset(entryId: string): Promise<{ id?: string; error?: string }> {
  const supabase = await requireUser();
  // Row Level Security also checks that this entry belongs to the current user.
  const { data, error } = await supabase
    .from("entry_datasets")
    .insert({ entry_id: entryId, name: "Untitled dataset", data: DEFAULT_DATA, chart: DEFAULT_CHART })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath(`/notebook/${entryId}`);
  return { id: data.id };
}

export async function saveDataset(
  id: string,
  payload: { name: unknown; data: unknown; chart: unknown },
): Promise<{ error?: string; savedAt?: string }> {
  const supabase = await requireUser();
  const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 200) : "";

  const { error, count } = await supabase
    .from("entry_datasets")
    .update(
      {
        name: name || "Untitled dataset",
        data: normalizeData(payload.data),
        chart: normalizeChart(payload.chart),
      },
      { count: "exact" },
    )
    .eq("id", id);

  if (error) return { error: error.message };
  if (!count) return { error: "Dataset not found." };
  return { savedAt: new Date().toISOString() };
}

export async function deleteDataset(id: string, entryId: string) {
  const supabase = await requireUser();
  await supabase.from("entry_datasets").delete().eq("id", id);
  revalidatePath(`/notebook/${entryId}`);
}

/** Create a data table + graph from analysis results (e.g. qPCR fold changes). */
export async function createDatasetFrom(
  entryId: string,
  payload: { name: unknown; data: unknown; chart: unknown },
): Promise<{ id?: string; error?: string }> {
  const supabase = await requireUser();
  const name = typeof payload.name === "string" ? payload.name.trim().slice(0, 200) : "";
  const { data, error } = await supabase
    .from("entry_datasets")
    .insert({
      entry_id: entryId,
      name: name || "Untitled dataset",
      data: normalizeData(payload.data),
      chart: normalizeChart(payload.chart),
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath(`/notebook/${entryId}`);
  return { id: data.id };
}
