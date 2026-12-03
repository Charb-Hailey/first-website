import { SectionHeading } from "@/components/section-heading";
import { DatasetEditor } from "@/components/dataset-editor";
import { EntryForm } from "@/components/entry-form";
import { Button } from "@/components/ui/button";
import { normalizeChart, normalizeData, type Dataset } from "@/lib/datasets";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { deleteEntry, updateEntry } from "../actions";
import { createDataset } from "../dataset-actions";
import { createPlate } from "../plate-actions";
import { createBlot } from "../blot-actions";
import { BlotEditor } from "@/components/blot/blot-editor";
import { createFluor } from "../fluor-actions";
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
      />
    );
  }

  const linked = (links ?? []).flatMap((l) => {
    const p = l.protocols as unknown as { id: string; title: string; file_name: string; mime_type: string } | null;
    return p ? [p] : [];
  });
  const linkedIds = new Set(linked.map((p) => p.id));
  const linkable = (myProtocols ?? []).filter((p) => !linkedIds.has(p.id));

  return (
    <>
      <p className="text-xs text-foreground/50">
        Created {new Date(entry.created_at).toLocaleString()} · Last edited{" "}
        {new Date(entry.updated_at).toLocaleString()}
      </p>
      <EntryForm
        action={updateEntry.bind(null, entry.id)}
        defaultTitle={entry.title}
        defaultMethods={entry.methods}
        defaultResults={entry.results}
        defaultBody={entry.body}
        defaultVisibility={entry.visibility}
        submitLabel="Save"
      />

      <div className="flex flex-col gap-3 border-t pt-8">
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
                <a
                  href={`/protocols/${p.id}/file`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-foreground/70 hover:text-foreground"
                >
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
      </div>

      <div className="flex flex-col gap-3 border-t pt-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <SectionHeading glyph="plan">Scheduled</SectionHeading>
            <p className="text-xs text-foreground/50">Follow-ups, imaging days, deadlines for this entry.</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/calendar/new?entry=${entry.id}${linked.length === 1 ? `&protocol=${linked[0].id}` : ""}`}
            >
              <CalendarPlus size={14} /> Schedule…
            </Link>
          </Button>
        </div>
        <EventList events={(eventRows ?? []).map(toEvent)} empty="Nothing scheduled for this entry." />
      </div>

      <div className="flex flex-col gap-4 border-t pt-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <SectionHeading glyph="plate">Plate maps</SectionHeading>
            <p className="text-xs text-foreground/50">
              Plan which samples, treatments and concentrations go in each well.
            </p>
          </div>
          <form action={createPlate.bind(null, entry.id)}>
            <Button type="submit" variant="outline" size="sm">
              + Add plate map
            </Button>
          </form>
        </div>
        {platesError && (
          <p className="text-sm text-destructive">Couldn&apos;t load plate maps: {platesError.message}</p>
        )}
        {plates.map((p) => (
          <PlateEditor key={p.id} plate={p} />
        ))}
        {!platesError && plates.length === 0 && (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-foreground/50">
            No plate maps yet. Add one to lay out a 6- to 384-well plate.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4 border-t pt-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <SectionHeading glyph="blot">Westerns</SectionHeading>
            <p className="text-xs text-foreground/50">
              Plan lanes and antibodies, upload blot images, label them, and quantify bands.
            </p>
          </div>
          <form action={createBlot.bind(null, entry.id)}>
            <Button type="submit" variant="outline" size="sm">
              + Add western
            </Button>
          </form>
        </div>
        {blotsError && <p className="text-sm text-destructive">Couldn&apos;t load westerns: {blotsError.message}</p>}
        {blots.map((b) => (
          <BlotEditor key={b.id} blot={b} />
        ))}
        {!blotsError && blots.length === 0 && (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-foreground/50">
            No westerns yet. Add one to plan a blot or upload an image.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4 border-t pt-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <SectionHeading glyph="merge">Fluorescence images</SectionHeading>
            <p className="text-xs text-foreground/50">
              Merge microscope channels, check for maxed-out pixels, measure line profiles and export a figure.
            </p>
          </div>
          {!fluorMissing && (
            <form action={createFluor.bind(null, entry.id)}>
              <Button type="submit" variant="outline" size="sm">
                + New merge
              </Button>
            </form>
          )}
        </div>
        {fluorMissing ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-foreground/60">
            Fluorescence merges need a one-time database update. In Supabase, open the SQL Editor and run{" "}
            <code className="font-data text-xs">supabase/migrations/0010_fluor.sql</code>.
          </p>
        ) : (
          fluorError && <p className="text-sm text-destructive">Couldn&apos;t load fluorescence images: {fluorError.message}</p>
        )}
        {fluors.map((f) => (
          <FluorEditor key={f.id} merge={f} />
        ))}
        {!fluorError && fluors.length === 0 && (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-foreground/50">
            No merges yet. Start one to combine DAPI, GFP, mCherry or Cy5 channel images.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-4 border-t pt-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <SectionHeading glyph="graph">Data &amp; figures</SectionHeading>
            <p className="text-xs text-foreground/50">
              Data tables with graphs that stay editable. Each one saves separately.
            </p>
          </div>
          <form action={createDataset.bind(null, entry.id)}>
            <Button type="submit" variant="outline" size="sm">
              + Add data table
            </Button>
          </form>
        </div>
        {datasetsError && (
          <p className="text-sm text-destructive">Couldn&apos;t load data tables: {datasetsError.message}</p>
        )}
        {datasets.map((d) => (
          <DatasetEditor key={d.id} dataset={d} />
        ))}
        {!datasetsError && datasets.length === 0 && (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-foreground/50">
            No data yet. Add a data table to enter values and make a graph.
          </p>
        )}
      </div>

      <form action={deleteEntry.bind(null, entry.id)} className="border-t pt-6">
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
