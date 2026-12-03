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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function EntryEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");

  const [{ data: entry }, { data: rawDatasets, error: datasetsError }] = await Promise.all([
    supabase
      .from("notebook_entries")
      .select("id, title, methods, results, body, created_at, updated_at")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("entry_datasets")
      .select("id, entry_id, name, data, chart")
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
        submitLabel="Save"
      />

      <div className="flex flex-col gap-4 border-t pt-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Data &amp; figures</h2>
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
          <p className="text-sm text-red-500">Couldn&apos;t load data tables: {datasetsError.message}</p>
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
