import type { SupabaseClient } from "@supabase/supabase-js";

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

export type Profile = { id: string; username: string; display_name: string };

export function profileName(p: Profile | undefined) {
  if (!p) return "Someone";
  return p.display_name || `@${p.username}`;
}

/** Look up several profiles at once, keyed by user id. */
export async function getProfiles(supabase: SupabaseClient, ids: string[]) {
  const unique = [...new Set(ids)];
  const map = new Map<string, Profile>();
  if (!unique.length) return map;
  const { data } = await supabase.from("profiles").select("id, username, display_name").in("id", unique);
  for (const p of data ?? []) map.set(p.id, p);
  return map;
}
