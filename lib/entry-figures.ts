import { hasFigure, type EntryFigureData } from "@/components/entry-figure";
import { BLOT_BUCKET, normalizeBlotData } from "@/lib/blots";
import { normalizeChart, normalizeData } from "@/lib/datasets";
import { FLUOR_BUCKET } from "@/lib/fluor";
import { normalizeLayout } from "@/lib/plates";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * One figure per entry for the notebook's front page: the most recently edited item that has
 * something to show. A table that can't be read is skipped, so the list itself always loads.
 */
export async function entryFigures(supabase: Supabase, ids: string[]): Promise<Record<string, EntryFigureData>> {
  if (!ids.length) return {};
  const from = (table: string, columns: string) =>
    supabase.from(table).select(`entry_id, name, updated_at, ${columns}`).in("entry_id", ids).order("updated_at", { ascending: false });
  const [datasets, plates, blots, fluors] = await Promise.all([
    from("entry_datasets", "data, chart"),
    from("entry_plates", "layout"),
    from("entry_blots", "data, user_id"),
    from("entry_fluor", "composite:data->>composite"),
  ]);

  type Row = { entry_id: string; name: string; updated_at: string } & Record<string, unknown>;
  type Pending = { row: Row; figure?: EntryFigureData; file?: { bucket: string; path: string; of: "Western blot" | "Fluorescence" } };
  const rows = (res: { data: unknown }) => (res.data ?? []) as Row[];
  const all: Pending[] = [
    ...rows(datasets).map((row): Pending => ({ row, figure: { kind: "dataset", name: row.name, item: { data: normalizeData(row.data), chart: normalizeChart(row.chart) } } })),
    ...rows(plates).map((row): Pending => ({ row, figure: { kind: "plate", name: row.name, item: { layout: normalizeLayout(row.layout) } } })),
    ...rows(blots).map((row): Pending => {
      const data = normalizeBlotData(row.data, row.user_id as string);
      const path = data.images[0]?.path;
      return path ? { row, file: { bucket: BLOT_BUCKET, path, of: "Western blot" } } : { row, figure: { kind: "blot", name: row.name, item: { data } } };
    }),
    ...rows(fluors).flatMap((row): Pending[] =>
      typeof row.composite === "string" ? [{ row, file: { bucket: FLUOR_BUCKET, path: row.composite, of: "Fluorescence" } }] : [],
    ),
  ].sort((a, b) => (a.row.updated_at < b.row.updated_at ? 1 : -1));

  const chosen = new Map<string, Pending>();
  for (const p of all) {
    if (chosen.has(p.row.entry_id) || (p.figure && !hasFigure(p.figure))) continue;
    chosen.set(p.row.entry_id, p);
  }

  const out: Record<string, EntryFigureData> = {};
  await Promise.all(
    [...chosen].map(async ([id, { row, figure, file }]) => {
      if (figure) out[id] = figure;
      if (!file) return;
      const { data } = await supabase.storage.from(file.bucket).createSignedUrl(file.path, 60 * 60);
      if (data?.signedUrl) out[id] = { kind: "image", name: row.name, url: data.signedUrl, of: file.of };
    }),
  );
  return out;
}
