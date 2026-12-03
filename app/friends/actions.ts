"use server";

import { USERNAME_RE } from "@/lib/profiles";
import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export type FriendFormState = { message?: string; error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/auth/login");
  return { supabase, me: data.claims.sub as string };
}

export async function saveProfile(_prev: FriendFormState, formData: FormData): Promise<FriendFormState> {
  const { supabase, me } = await requireUser();
  const username = String(formData.get("username") ?? "").trim().toLowerCase().replace(/^@/, "");
  const displayName = String(formData.get("display_name") ?? "").trim().slice(0, 60);
  if (!USERNAME_RE.test(username)) {
    return { error: "Usernames are 3–20 characters: lowercase letters, numbers, and _ only." };
  }

  const { data: existing } = await supabase.from("profiles").select("id").eq("id", me).maybeSingle();
  const { error } = existing
    ? await supabase.from("profiles").update({ username, display_name: displayName }).eq("id", me)
    : await supabase.from("profiles").insert({ id: me, username, display_name: displayName });
  if (error) {
    if (error.code === "23505") return { error: `@${username} is taken. Try another.` };
    return { error: error.message };
  }
  revalidatePath("/friends");
  return { message: "Profile saved." };
}

export async function sendFriendRequest(_prev: FriendFormState, formData: FormData): Promise<FriendFormState> {
  const { supabase, me } = await requireUser();
  const username = String(formData.get("username") ?? "").trim().toLowerCase().replace(/^@/, "");
  if (!USERNAME_RE.test(username)) return { error: "Enter their username, e.g. @jane_lab." };

  const { data: other } = await supabase.from("profiles").select("id").eq("username", username).maybeSingle();
  if (!other) return { error: `No one has the username @${username}.` };
  if (other.id === me) return { error: "That's you!" };

  const { error } = await supabase.from("friendships").insert({ addressee: other.id });
  if (error) {
    if (error.code === "23505") {
      return { error: `You and @${username} are already friends or have a pending request — check below.` };
    }
    return { error: error.message };
  }
  revalidatePath("/friends");
  return { message: `Request sent to @${username}.` };
}

export async function acceptFriendRequest(requester: string) {
  const { supabase, me } = await requireUser();
  if (!UUID.test(requester)) return;
  await supabase
    .from("friendships")
    .update({ status: "accepted" })
    .eq("requester", requester)
    .eq("addressee", me);
  revalidatePath("/friends");
}

/** Decline a request, cancel one you sent, or unfriend. */
export async function removeFriendship(other: string) {
  const { supabase, me } = await requireUser();
  if (!UUID.test(other)) return;
  await supabase
    .from("friendships")
    .delete()
    .or(`and(requester.eq.${me},addressee.eq.${other}),and(requester.eq.${other},addressee.eq.${me})`);
  revalidatePath("/friends");
}
