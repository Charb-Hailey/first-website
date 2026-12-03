import { PROTOCOL_BUCKET } from "@/lib/protocols";
import { createClient } from "@/lib/supabase/server";
import { NextResponse, type NextRequest } from "next/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Opens a protocol file. Checks you're signed in and own the protocol, then sends you to a
 * private link that expires after 60 seconds. Add ?download=1 to save instead of open.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return new NextResponse("Not found", { status: 404 });

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return NextResponse.redirect(new URL("/auth/login", request.url));

  const { data: protocol } = await supabase
    .from("protocols")
    .select("file_path, file_name")
    .eq("id", id)
    .maybeSingle();
  if (!protocol) return new NextResponse("Not found", { status: 404 });

  const download = request.nextUrl.searchParams.get("download") === "1";
  const { data, error } = await supabase.storage
    .from(PROTOCOL_BUCKET)
    .createSignedUrl(protocol.file_path, 60, download ? { download: protocol.file_name } : undefined);

  if (error || !data) {
    return new NextResponse(`Couldn't open this file: ${error?.message ?? "unknown error"}`, { status: 500 });
  }
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
