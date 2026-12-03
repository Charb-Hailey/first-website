import { ProtocolEditForm } from "@/components/protocol-edit-form";
import { Button } from "@/components/ui/button";
import { fileKind, formatBytes } from "@/lib/protocols";
import { createClient } from "@/lib/supabase/server";
import { FileText } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { deleteProtocol, updateProtocol } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ProtocolDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");

  const [{ data: protocol }, { data: links }] = await Promise.all([
    supabase
      .from("protocols")
      .select("id, title, description, tags, file_name, file_size, mime_type, created_at")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("entry_protocols")
      .select("created_at, notebook_entries(id, title, updated_at)")
      .eq("protocol_id", id)
      .order("created_at", { ascending: false }),
  ]);
  if (!protocol) notFound();

  const entries = (links ?? []).flatMap((l) => {
    const e = l.notebook_entries as unknown as { id: string; title: string; updated_at: string } | null;
    return e ? [e] : [];
  });

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
        <FileText size={20} className="text-foreground/40" />
        <div className="flex-1 min-w-0">
          <div className="truncate font-medium">{protocol.file_name}</div>
          <div className="text-xs text-foreground/50">
            {fileKind(protocol.mime_type)} · {formatBytes(protocol.file_size)} · uploaded{" "}
            {new Date(protocol.created_at).toLocaleDateString()}
          </div>
        </div>
        <Button asChild size="sm">
          <a href={`/protocols/${protocol.id}/file`} target="_blank" rel="noreferrer">
            Open
          </a>
        </Button>
        <Button asChild size="sm" variant="outline">
          <a href={`/protocols/${protocol.id}/file?download=1`}>Download</a>
        </Button>
      </div>

      <ProtocolEditForm
        action={updateProtocol.bind(null, protocol.id)}
        protocol={{
          title: protocol.title,
          description: protocol.description,
          tags: protocol.tags as string[],
        }}
      />

      <div className="flex flex-col gap-3 border-t pt-8">
        <h2 className="text-lg font-semibold">Used in</h2>
        {entries.length ? (
          <ul className="flex flex-col divide-y rounded-lg border">
            {entries.map((e) => (
              <li key={e.id}>
                <Link href={`/notebook/${e.id}`} className="flex justify-between gap-4 p-3 hover:bg-accent">
                  <span>{e.title}</span>
                  <span className="text-xs text-foreground/50">
                    {new Date(e.updated_at).toLocaleDateString()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-foreground/50">
            Not linked to any notebook entries yet. Link it from an entry&apos;s &quot;Protocols followed&quot;
            section.
          </p>
        )}
      </div>

      <form action={deleteProtocol.bind(null, protocol.id)} className="border-t pt-6">
        <Button type="submit" variant="destructive" size="sm">
          Delete protocol and file
        </Button>
      </form>
    </>
  );
}

export default function ProtocolPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/protocols" className="text-sm text-foreground/60 hover:text-foreground">
        ← Back to protocols
      </Link>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading protocol…</p>}>
        <ProtocolDetail params={params} />
      </Suspense>
    </div>
  );
}
