import { SpecimenBanner } from "@/components/specimen-banner";
import { ProtocolUpload } from "@/components/protocol-upload";
import { Input } from "@/components/ui/input";
import { fileKind, formatBytes } from "@/lib/protocols";
import { createClient } from "@/lib/supabase/server";
import { FileText } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

type SearchParams = Promise<{ q?: string; tag?: string }>;

function href(q: string | undefined, tag: string | undefined) {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (tag) p.set("tag", tag);
  const s = p.toString();
  return s ? `/protocols?${s}` : "/protocols";
}

async function ProtocolList({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  // Strip characters that have special meaning in the database filter syntax.
  const q = typeof params.q === "string" ? params.q.replace(/[,()%*\\]/g, " ").trim().slice(0, 100) : "";
  const tag = typeof params.tag === "string" && params.tag ? params.tag.slice(0, 30) : undefined;

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");

  let query = supabase
    .from("protocols")
    .select("id, title, description, tags, file_name, file_size, mime_type, updated_at, entry_protocols(count)")
    .order("updated_at", { ascending: false });
  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,file_name.ilike.%${q}%`);
  if (tag) query = query.contains("tags", [tag]);

  const [{ data: protocols, error }, { data: allTags }] = await Promise.all([
    query,
    supabase.from("protocols").select("tags"),
  ]);

  if (error) return <p className="text-sm text-destructive">Couldn&apos;t load protocols: {error.message}</p>;

  const tagList = [...new Set((allTags ?? []).flatMap((r) => r.tags as string[]))].sort();

  return (
    <div className="flex flex-col gap-4">
      <form action="/protocols" className="flex flex-wrap items-center gap-2">
        <Input name="q" defaultValue={q} placeholder="Search protocols…" className="max-w-xs" />
        {tag && <input type="hidden" name="tag" value={tag} />}
        {tagList.map((t) => (
          <Link
            key={t}
            href={href(q || undefined, tag === t ? undefined : t)}
            className={`rounded-full border px-3 py-1 text-xs ${
              tag === t ? "bg-foreground text-background border-foreground" : "text-foreground/70 hover:bg-accent"
            }`}
          >
            #{t}
          </Link>
        ))}
        {(q || tag) && (
          <Link href="/protocols" className="text-xs text-foreground/50 hover:text-foreground">
            Clear
          </Link>
        )}
      </form>

      {protocols.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center text-foreground/60">
          {q || tag ? "No protocols match." : "No protocols yet. Upload your first one above."}
        </div>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border">
          {protocols.map((p) => {
            const uses = (p.entry_protocols as { count: number }[] | null)?.[0]?.count ?? 0;
            return (
              <li key={p.id} className="flex items-start gap-3 p-4 hover:bg-accent">
                <FileText size={18} className="mt-0.5 shrink-0 text-foreground/40" />
                <Link href={`/protocols/${p.id}`} className="flex-1 min-w-0">
                  <div className="font-medium">{p.title}</div>
                  {p.description && (
                    <p className="text-sm text-foreground/60 line-clamp-1">{p.description}</p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-foreground/50">
                    <span>
                      {fileKind(p.mime_type)} · {formatBytes(p.file_size)}
                    </span>
                    {(p.tags as string[]).map((t) => (
                      <span key={t}>#{t}</span>
                    ))}
                    {uses > 0 && <span>Used in {uses} {uses === 1 ? "entry" : "entries"}</span>}
                  </div>
                </Link>
                <a
                  href={`/protocols/${p.id}/file`}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-sm text-foreground/70 hover:text-foreground"
                >
                  Open
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function ProtocolsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex flex-col gap-6">
      <SpecimenBanner
        seed={3}
        title="Protocols"
        description="Your saved protocols. Files are private: only you can open them."
      />
      <ProtocolUpload />
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading protocols…</p>}>
        <ProtocolList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
