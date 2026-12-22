import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";

/** Supabase looks for a few database requests a day, so one visit makes several. */
const QUERIES = 5;
/** Real tokens are random; this one is long enough to be looked up, and matches no one. */
const NOBODY = "daily-check-in-matches-no-real-calendar";

/**
 * Daily check-in, run by Vercel (see "crons" in vercel.json). Supabase's free plan pauses a project
 * after about a week of low database use; this keeps some going through breaks.
 *
 * It asks for the calendar feed of a token nobody has: a real query that a signed-out visitor is
 * already allowed to make, and that always comes back empty. It reads and changes no one's data.
 */
export async function GET() {
  await connection();
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  for (let i = 0; i < QUERIES; i++) {
    const { error } = await supabase.rpc("calendar_feed_events", { feed_token: NOBODY });
    if (error) {
      // Shows up as a failed run in Vercel's Cron Jobs page and logs.
      console.error("Daily check-in failed:", error.message);
      return Response.json({ ok: false }, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
  }
  return Response.json({ ok: true, queries: QUERIES, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
