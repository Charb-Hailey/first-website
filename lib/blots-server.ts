// Server-side helpers for western blots (not callable from the browser).
import { BLOT_BUCKET, normalizeBlotData } from "@/lib/blots";
import type { createClient } from "@/lib/supabase/server";

/** Delete the image files of the given blots. Storage rules only let a user delete their own files. */
export async function removeBlotFiles(supabase: Awaited<ReturnType<typeof createClient>>, rows: { data: unknown }[]) {
  const paths = rows.flatMap((r) => normalizeBlotData(r.data).images.map((im) => im.path));
  if (paths.length) await supabase.storage.from(BLOT_BUCKET).remove(paths);
}
