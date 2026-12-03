import { buildIcs, type FeedEvent } from "@/lib/events";
import { createClient } from "@supabase/supabase-js";
import { connection, NextResponse, type NextRequest } from "next/server";

/**
 * Private iCalendar feed for Google/Apple/Outlook Calendar subscriptions.
 * Calendar apps can't log in, so access is by the secret token in the URL only.
 * The database function returns calendar fields only for the matching person.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/, "");
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return new NextResponse("Not found", { status: 404 });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await supabase.rpc("calendar_feed_events", { feed_token: token });
  if (error) return new NextResponse("Calendar unavailable", { status: 500 });

  // An unknown or reset token simply gets an empty calendar, so the response never reveals
  // whether a token exists.
  const events = (data ?? []) as FeedEvent[];
  const body = buildIcs(events, request.nextUrl.origin);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="lab-notebook.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
