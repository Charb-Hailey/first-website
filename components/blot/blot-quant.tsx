"use client";

import { createDatasetFrom } from "@/app/notebook/dataset-actions";
import { usePlaceAfterMe } from "@/components/entry/entry-canvas";
import { blotGray } from "@/components/blot/blot-figure";
import { Button } from "@/components/ui/button";
import { DEFAULT_CHART, formatNum } from "@/lib/datasets";
import { bandKey, bandVolume, laneBoxes, quantify, type BlotData, type BlotQuant } from "@/lib/blots";
import { useEffect, useMemo, useState, useTransition } from "react";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** Integrated intensity of every marked band in every lane. */
function useVolumes(data: BlotData) {
  const [state, setState] = useState<{ key: string; volumes?: Map<string, number[]>; error?: string }>({ key: "" });
  // Only what affects the numbers.
  const key = JSON.stringify([data.plan.lanes.length, data.images.map((im) => [im.path, im.lanes, im.bands, im.darkBands])]);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const volumes = new Map<string, number[]>();
        for (const img of data.images) {
          if (!img.bands.length) continue;
          const { gray, w, scale } = await blotGray(img.path);
          const boxes = laneBoxes(img, data.plan.lanes.length);
          for (const band of img.bands) {
            volumes.set(
              bandKey(img, band, data.images),
              boxes.map((b) =>
                bandVolume(gray, w, { xa: b.xa * scale, xb: b.xb * scale, y0: band.y0 * scale, y1: band.y1 * scale }, img.darkBands),
              ),
            );
          }
        }
        if (live) setState({ key, volumes });
      } catch (e) {
        if (live) setState({ key, error: (e as Error).message });
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : { key, volumes: undefined, error: undefined };
}

function GraphButton({ entryId, name, target, columns, control }: { entryId: string; name: string; target: string; columns: { name: string; values: number[] }[]; control: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const placeAfterMe = usePlaceAfterMe();
  return (
    <span className="flex items-center gap-2">
      {msg && <span className="text-xs text-foreground/60">{msg}</span>}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await createDatasetFrom(entryId, {
              name: `${target} densitometry (${name})`,
              data: { columns },
              chart: { ...DEFAULT_CHART, type: "bar", title: target, yLabel: `${target} (relative to ${control})`, statsCompare: "control" },
            });
            if (res.id) placeAfterMe?.(`dataset:${res.id}`);
      setMsg(res.error ? `Couldn't make the graph: ${res.error}` : "Added right below ↓");
          })
        }
      >
        {pending ? "Making…" : "Make graph"}
      </Button>
    </span>
  );
}

export function BlotQuantPanel({
  data,
  name,
  entryId,
  onChange,
}: {
  data: BlotData;
  name: string;
  entryId?: string;
  onChange?: (next: BlotQuant) => void; // omit for read-only
}) {
  const { volumes, error } = useVolumes(data);
  const result = useMemo(() => (volumes ? quantify(data.plan, data.quant, volumes) : null), [volumes, data.plan, data.quant]);
  const ro = !onChange;
  const q = data.quant;

  if (!data.images.some((im) => im.bands.length)) {
    return (
      <p className="text-sm text-foreground/50">
        {ro ? "No bands have been measured." : "On the Images tab, place the lanes and mark at least two bands (your target and a loading control like β-actin)."}
      </p>
    );
  }
  if (error) return <p className="text-sm text-destructive">Couldn&apos;t read the image: {error}</p>;
  if (!result) return <p className="text-sm text-foreground/50">Measuring bands…</p>;

  const lanes = data.plan.lanes;
  return (
    <div className="flex flex-col gap-4 text-sm">
      {!ro && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-foreground/60">Loading control band</span>
            <select className={selectClass} value={q.loading} onChange={(e) => onChange({ ...q, loading: e.target.value })}>
              <option value="">Choose…</option>
              {result.keys.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-foreground/60">Control group (set to 1)</span>
            <select className={selectClass} value={q.control} onChange={(e) => onChange({ ...q, control: e.target.value })}>
              <option value="">Choose…</option>
              {result.groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="text-xs tabular-nums">
          <thead>
            <tr className="text-foreground/50">
              <th className="pr-3 text-left font-normal">Lane</th>
              <th className="pr-3 text-left font-normal">Sample</th>
              <th className="pr-3 text-left font-normal">Group</th>
              {result.keys.map((k) => (
                <th key={k} className="pr-3 text-right font-normal">
                  {k} (raw)
                </th>
              ))}
              {result.normalized?.map((n) => (
                <th key={n.key} className="pr-3 text-right font-medium text-foreground/70">
                  {n.key} / {q.loading}
                  {result.problem ? "" : " (relative)"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((r, i) => (
              <tr key={r.lane} className="border-t">
                <td className="py-1 pr-3">{r.lane + 1}</td>
                <td className="py-1 pr-3">{r.sample}</td>
                <td className="py-1 pr-3">{lanes[r.lane].group || <span className="text-foreground/30">–</span>}</td>
                {result.keys.map((k) => (
                  <td key={k} className="py-1 pr-3 text-right text-foreground/60">
                    {formatNum(Math.round(r.raw[k]))}
                  </td>
                ))}
                {result.normalized?.map((n) => {
                  const v = n.values[i];
                  const shown = v.relative ?? v.ratio;
                  return (
                    <td key={n.key} className="py-1 pr-3 text-right font-medium">
                      {Number.isFinite(shown) ? formatNum(shown) : "–"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {result.problem && <p className="text-xs text-foreground/60">{result.problem}</p>}

      {!result.problem && result.normalized && (
        <div className="flex flex-col gap-2">
          {result.normalized.map((n) => {
            const columns = result.groups.map((g) => ({
              name: g,
              values: n.values.filter((v, i) => result.rows[i].group === g && v.relative !== null).map((v) => Number(v.relative!.toPrecision(6))),
            }));
            const summary = columns.map((c) => {
              const m = c.values.reduce((a, b) => a + b, 0) / (c.values.length || 1);
              return `${c.name}: ${formatNum(m)}${c.values.length > 1 ? ` (n=${c.values.length})` : ""}`;
            });
            return (
              <div key={n.key} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
                <span>
                  <span className="font-medium">{n.key}</span>{" "}
                  <span className="text-foreground/60">mean relative level — {summary.join(", ")}</span>
                </span>
                {entryId && !ro && <GraphButton entryId={entryId} name={name} target={n.key} columns={columns} control={q.control} />}
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs text-foreground/50">
        Intensity = area under each lane&apos;s profile above a straight background line (like ImageJ&apos;s gel analyzer).
        Each band is divided by the loading control in the same lane, then by the control group&apos;s average. Quantify
        from unsaturated exposures; JPEGs and contrast-adjusted images can distort values.
      </p>
    </div>
  );
}
