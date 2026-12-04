import { SectionHeading } from "@/components/section-heading";
import { DatasetEditor } from "@/components/dataset-editor";
import { EntryCanvas } from "@/components/entry/entry-canvas";
import { normalizeLayout as normalizeEntryLayout } from "@/lib/entry-layout";
import { Button } from "@/components/ui/button";
import { normalizeChart, normalizeData, type Dataset } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { deleteEntry } from "../actions";
import { BlotEditor } from "@/components/blot/blot-editor";
import { FluorEditor } from "@/components/fluor/fluor-editor";
import { normalizeFluorData, type FluorMerge } from "@/lib/fluor";
import { normalizeBlotData, type Blot } from "@/lib/blots";
import { PlateEditor } from "@/components/plate-map";
import { normalizeLayout, type Plate } from "@/lib/plates";
import { linkProtocol, unlinkProtocol } from "@/app/protocols/actions";
import { CalendarPlus, FileText } from "lucide-react";
import { EventList } from "@/components/calendar-views";
import { EVENT_COLUMNS, toEvent } from "@/lib/events-server";
import { SharedEntryView } from "@/components/shared-views";
import { getProfiles } from "@/lib/profiles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function EntryEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");
  const me = claims.claims.sub;

  const [
    { data: entry },
    { data: rawDatasets, error: datasetsError },
    { data: links },
    { data: myProtocols },
    { data: eventRows },
    { data: rawPlates, error: platesError },
    { data: rawBlots, error: blotsError },
    { data: rawFluor, error: fluorError },
    { data: layoutRow, error: layoutError },
  ] = await Promise.all([
    supabase
      .from("notebook_entries")
      .select("id, user_id, visibility, title, methods, results, body, created_at, updated_at")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("entry_datasets")
      .select("id, entry_id, name, data, chart")
      .eq("entry_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("entry_protocols")
      .select("protocols(id, title, file_name, mime_type)")
      .eq("entry_id", id)
      .order("created_at", { ascending: true }),
    supabase.from("protocols").select("id, title").eq("user_id", me).order("title", { ascending: true }),
    supabase.from("events").select(EVENT_COLUMNS).eq("entry_id", id).order("starts_at"),
    supabase
      .from("entry_plates")
      .select("id, entry_id, name, layout")
      .eq("entry_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("entry_blots")
      .select("id, entry_id, user_id, name, data")
      .eq("entry_id", id)
      .order("created_at", { ascending: true }),
    supabase
      .from("entry_fluor")
      .select("id, entry_id, user_id, name, data")
      .eq("entry_id", id)
      .order("created_at", { ascending: true }),
    // Separate query so entries still open before migration 0011 adds this column.
    supabase.from("notebook_entries").select("layout").eq("id", id).maybeSingle(),
  ]);

  if (!entry) notFound();

  const datasets: Dataset[] = (rawDatasets ?? []).map((d) => ({
    id: d.id,
    entry_id: d.entry_id,
    name: d.name,
    data: normalizeData(d.data),
    chart: normalizeChart(d.chart),
  }));

  const plates: Plate[] = (rawPlates ?? []).map((p) => ({
    id: p.id,
    entry_id: p.entry_id,
    name: p.name,
    layout: normalizeLayout(p.layout),
  }));

  const blots: Blot[] = (rawBlots ?? []).map((b) => ({
    id: b.id,
    entry_id: b.entry_id,
    user_id: b.user_id,
    name: b.name,
    data: normalizeBlotData(b.data, b.user_id),
  }));

  const fluors: FluorMerge[] = (rawFluor ?? []).map((f) => ({
    id: f.id,
    entry_id: f.entry_id,
    user_id: f.user_id,
    name: f.name,
    data: normalizeFluorData(f.data, f.user_id),
  }));
  // Before supabase/migrations/0010_fluor.sql has been run, the table doesn't exist yet.
  const fluorMissing =
    !!fluorError && (fluorError.code === "42P01" || fluorError.code === "PGRST205" || /entry_fluor/.test(fluorError.message));

  // A friend's shared entry: read-only view.
  if (entry.user_id !== me) {
    const profiles = await getProfiles(supabase, [entry.user_id]);
    return (
      <SharedEntryView
        entry={entry}
        author={profiles.get(entry.user_id)}
        datasets={datasets}
        plates={plates}
        blots={blots}
        fluors={fluors}
        layout={normalizeEntryLayout(layoutRow?.layout)}
      />
    );
  }

  const linked = (links ?? []).flatMap((l) => {
    const p = l.protocols as unknown as { id: string; title: string; file_name: string; mime_type: string } | null;
    return p ? [p] : [];
  });
  const linkedIds = new Set(linked.map((p) => p.id));
  const linkable = (myProtocols ?? []).filter((p) => !linkedIds.has(p.id));

  const protocolsSlot = (
    <>
      <div>
        <SectionHeading glyph="entry">Protocols followed</SectionHeading>
        <p className="text-xs text-foreground/50">Link the protocols you used for this entry&apos;s methods.</p>
      </div>
      {linked.length > 0 && (
        <ul className="flex flex-col divide-y rounded-lg border">
          {linked.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3 text-sm">
              <FileText size={16} className="shrink-0 text-foreground/40" />
              <Link href={`/protocols/${p.id}`} className="flex-1 min-w-0 truncate hover:underline">
                {p.title}
              </Link>
              <a href={`/protocols/${p.id}/file`} target="_blank" rel="noreferrer" className="text-foreground/70 hover:text-foreground">
                Open
              </a>
              <form action={unlinkProtocol.bind(null, entry.id, p.id)}>
                <button type="submit" className="text-xs text-foreground/40 hover:text-destructive">
                  Unlink
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {linkable.length > 0 ? (
        <form action={linkProtocol.bind(null, entry.id)} className="flex flex-wrap items-center gap-2">
          <select
            name="protocol_id"
            required
            defaultValue=""
            className="h-9 min-w-0 flex-1 max-w-sm rounded-md border border-input bg-transparent px-2 text-sm shadow-sm"
            aria-label="Protocol to link"
          >
            <option value="" disabled>
              Choose a protocol…
            </option>
            {linkable.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline" size="sm">
            Link protocol
          </Button>
        </form>
      ) : (
        (myProtocols ?? []).length === 0 && (
          <p className="text-sm text-foreground/50">
            No protocols yet.{" "}
            <Link href="/protocols" className="underline">
              Upload one
            </Link>{" "}
            to link it here.
          </p>
        )
      )}
    </>
  );

  const scheduleSlot = (
    <>
      <div className="flex items-center justify-between gap-4">
        <div>
          <SectionHeading glyph="plan">Scheduled</SectionHeading>
          <p className="text-xs text-foreground/50">Follow-ups, imaging days, deadlines for this entry.</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/calendar/new?entry=${entry.id}${linked.length === 1 ? `&protocol=${linked[0].id}` : ""}`}>
            <CalendarPlus size={14} /> Schedule…
          </Link>
        </Button>
      </div>
      <EventList events={(eventRows ?? []).map(toEvent)} empty="Nothing scheduled for this entry." />
    </>
  );

  const slots: Record<string, React.ReactNode> = { protocols: protocolsSlot, schedule: scheduleSlot };
  for (const p of plates) slots[`plate:${p.id}`] = <PlateEditor plate={p} />;
  for (const b of blots) slots[`blot:${b.id}`] = <BlotEditor blot={b} />;
  for (const f of fluors) slots[`fluor:${f.id}`] = <FluorEditor merge={f} />;
  for (const d of datasets) slots[`dataset:${d.id}`] = <DatasetEditor dataset={d} />;
  const available = Object.keys(slots).filter((k) => k.includes(":"));
  const loadErrors = [
    platesError && `plate maps (${platesError.message})`,
    blotsError && `westerns (${blotsError.message})`,
    !fluorMissing && fluorError && `fluorescence images (${fluorError.message})`,
    datasetsError && `data tables (${datasetsError.message})`,
  ].filter(Boolean);

  return (
    <>
      {loadErrors.length > 0 && <p className="text-sm text-destructive">Couldn&apos;t load {loadErrors.join(", ")}.</p>}
      <EntryCanvas
        entryId={entry.id}
        fields={{
          title: entry.title,
          methods: entry.methods,
          results: entry.results,
          body: entry.body,
          visibility: entry.visibility,
        }}
        storedLayout={normalizeEntryLayout(layoutRow?.layout)}
        layoutMissing={!!layoutError}
        available={available}
        slots={slots}
        fluorMissing={fluorMissing}
        meta={
          <span>
            Created {new Date(entry.created_at).toLocaleDateString()} · Last edited {new Date(entry.updated_at).toLocaleString()}
          </span>
        }
      />

      <form action={deleteEntry.bind(null, entry.id)} className="mt-6 border-t pt-6">
        <Button type="submit" variant="destructive" size="sm">
          Delete entry
        </Button>
      </form>
    </>
  );
}

export default function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/notebook" className="text-sm text-foreground/60 hover:text-foreground">
        ← Back to notebook
      </Link>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading entry…</p>}>
        <EntryEditor params={params} />
      </Suspense>
    </div>
  );
}
