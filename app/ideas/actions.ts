"use server";

import { isStatus, parseTags } from "@/lib/ideas";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type IdeaFormState = { message?: string; error?: string };

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return supabase;
}

function readIdea(formData: FormData) {
  const status = formData.get("status");
  return {
    title: String(formData.get("title") ?? "").trim().slice(0, 200),
    details: String(formData.get("details") ?? ""),
    status: isStatus(status) ? status : "someday",
    tags: parseTags(formData.get("tags")),
    visibility: formData.get("visibility") === "friends" ? "friends" : "private",
  };
}

export async function createIdea(_prev: IdeaFormState, formData: FormData): Promise<IdeaFormState> {
  const supabase = await requireUser();
  const idea = readIdea(formData);
  if (!idea.title) return { error: "Give your idea a short title." };

  const { error } = await supabase.from("ideas").insert(idea);
  if (error) return { error: error.message };

  revalidatePath("/ideas");
  return { message: "Idea added." };
}

export async function updateIdea(
  id: string,
  _prev: IdeaFormState,
  formData: FormData,
): Promise<IdeaFormState> {
  const supabase = await requireUser();
  const idea = readIdea(formData);
  if (!idea.title) return { error: "The title can't be empty." };

  const { error, count } = await supabase
    .from("ideas")
    .update(idea, { count: "exact" })
    .eq("id", id);
  if (error) return { error: error.message };
  if (!count) return { error: "Idea not found." };

  revalidatePath("/ideas");
  revalidatePath(`/ideas/${id}`);
  return {
    message: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
  };
}

export async function deleteIdea(id: string) {
  const supabase = await requireUser();
  await supabase.from("ideas").delete().eq("id", id);
  revalidatePath("/ideas");
  redirect("/ideas");
}

export async function addComment(
  ideaId: string,
  _prev: IdeaFormState,
  formData: FormData,
): Promise<IdeaFormState> {
  const supabase = await requireUser();
  const body = String(formData.get("body") ?? "").trim().slice(0, 5000);
  if (!body) return { error: "Write something first." };

  const { error } = await supabase.from("idea_comments").insert({ idea_id: ideaId, body });
  if (error) return { error: error.message };

  revalidatePath(`/ideas/${ideaId}`);
  revalidatePath("/ideas");
  return {};
}

export async function deleteComment(id: string, ideaId: string) {
  const supabase = await requireUser();
  await supabase.from("idea_comments").delete().eq("id", id);
  revalidatePath(`/ideas/${ideaId}`);
  revalidatePath("/ideas");
}
