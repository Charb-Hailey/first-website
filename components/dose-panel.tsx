"use client";

import { createDatasetFrom } from "@/app/notebook/dataset-actions";
import { usePlaceAfterMe } from "@/components/entry/entry-canvas";
import { DatasetChart } from "@/components/dataset-chart";
import { ReadoutPaste, selectClass, Step } from "@/components/plate-readout";
import { Button } from "@/components/ui/button";
import { DEFAULT_CHART, formatNum, type ChartSettings } from "@/lib/datasets";
import { analyzeDose, doseSentence } from "@/lib/plate-dose";
import type { DoseSettings, PlateLayout } from "@/lib/plates";
import { useMemo, useState, useTransition } from "react";

function ci(c: [number, number]) {
  return Number.isFinite(c[0]) && Number.isFinite(c[1]) ? `${formatNum(c[0])}–${formatNum(c[1])}` : "–";
}

export function DosePanel({
  layout,
  onChange,
  entryId,
  plateName,
}: {
  layout: PlateLayout;
  onChange?: (next: PlateLayout) => void; // omit for read-only
  entryId?: string;
  plateName: string;
}) {
  const ro = !onChange;
  const a = useMemo(() => analyzeDose(layout), [layout]);
  const d = layout.dose;
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const placeAfterMe = usePlaceAfterMe();
  const measured = Object.keys(layout.values).length;
  const hasBlanks = Object.values(layout.wells).some((w) => w.role === "blank");
  const hasPos = Object.values(layout.wells).some((w) => w.role === "pos");
  const unit = layout.concUnit ? ` (${layout.concUnit})` : "";

  const chart: ChartSettings = useMemo(
    () => ({
      ...DEFAULT_CHART,
      type: "xy",
      title: plateName,
      xLabel: `Concentration${unit}`,
      yLabel: a.yLabel,
      connectLines: false,
      yFromZero: false,
      fitModel: "4pl",
      logX: true,
    }),
    [plateName, unit, a.yLabel],
  );

  function setD(patch: Partial<DoseSettings>) {
    onChange?.({ ...layout, dose: { ...d, ...patch } });
  }

  function makeGraph() {
    if (!entryId || !a.data) return;
    start(async () => {
      const res = await createDatasetFrom(entryId, { name: `${plateName} dose-response`, data: a.data, chart });
      if (res.id) placeAfterMe?.(`dataset:${res.id}`);
      setMsg(res.error ? `Couldn't make the graph: ${res.error}` : "Added right below ↓");
    });
  }

  if (ro && !measured) return null;
  const sentence = a.ready ? doseSentence(layout, a) : "";
  const z = a.zPrime;

  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">Dose-response analysis</h3>

      {!ro && (
        <Step n={1} title="Plate reader values">
          <ReadoutPaste
            layout={layout}
            onChange={onChange}
            what="reading"
            hint="Copy the plate grid (rows A–H, columns 1–12) from your plate reader's export, or a list with Well and value columns, and paste here. Extra lines above or below the grid are ignored."
            placeholder={"\t1\t2\t3\t…\nA\t1.203\t1.187\t0.954\t…\nB\t…"}
          />
        </Step>
      )}

      {!ro && (
        <Step n={2} title="Settings">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs text-foreground/60">Show results as</span>
              <select className={selectClass} value={d.normalize} onChange={(e) => setD({ normalize: e.target.value as DoseSettings["normalize"] })}>
                <option value="percent">% of control (vehicle = 100%)</option>
                <option value="raw">Raw values</option>
              </select>
            </label>
            {d.normalize === "percent" && (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-foreground/60">0% is</span>
                <select className={selectClass} value={d.zeroRef} onChange={(e) => setD({ zeroRef: e.target.value as DoseSettings["zeroRef"] })}>
                  <option value="blank">No signal (blank / zero)</option>
                  <option value="pos" disabled={!hasPos}>
                    Positive control wells{hasPos ? "" : " (none marked)"}
                  </option>
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1">
              <span className="text-xs text-foreground/60">One curve for each</span>
              <select className={selectClass} value={d.seriesBy} onChange={(e) => setD({ seriesBy: e.target.value as DoseSettings["seriesBy"] })}>
                <option value="sample">Sample</option>
                <option value="sampleTreatment">Sample + treatment</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2">
              <input type="checkbox" checked={d.subtractBlank} disabled={!hasBlanks} onChange={(e) => setD({ subtractBlank: e.target.checked })} />
              Subtract the average of Blank wells{hasBlanks ? "" : " (mark some wells as Blank to use this)"}
            </label>
          </div>
          <p className="text-xs text-foreground/50">
            100% = the average of Negative control wells, or of concentration-0 (vehicle) wells if none are marked.
            Wells at concentration 0 can&apos;t go on a log axis, so they&apos;re used only as the 100% reference.
          </p>
        </Step>
      )}

      {(a.blank || z) && (
        <Step n={ro ? 1 : 3} title="Assay quality">
          {a.blank && (
            <p className="text-xs">
              Blank average: <b>{formatNum(a.blank.mean)}</b> (n = {a.blank.n}){d.subtractBlank ? ", subtracted from every well" : ""}.
            </p>
          )}
          {z && (
            <p className="text-xs">
              Z′-factor: <b>{z.value.toFixed(2)}</b>{" "}
              <span className={z.value >= 0.5 ? "text-green-700 dark:text-green-400" : z.value > 0 ? "text-amber-700 dark:text-amber-400" : "text-destructive"}>
                ({z.value >= 0.5 ? "excellent assay window" : z.value > 0 ? "usable, but the controls overlap somewhat" : "controls overlap too much to trust"})
              </span>{" "}
              <span className="text-foreground/50">
                from {z.pos} positive and {z.neg} negative control wells.
              </span>
            </p>
          )}
          {layout.excluded.length > 0 && <p className="text-xs text-foreground/60">Excluded wells: {layout.excluded.join(", ")}</p>}
        </Step>
      )}

      <Step n={ro ? (a.blank || z ? 2 : 1) : 4} title="Results">
        {!a.ready ? (
          <p className="text-foreground/50">{a.why}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="text-xs tabular-nums">
                <thead>
                  <tr className="text-foreground/50">
                    <th className="pr-4 text-left font-normal">Sample</th>
                    <th className="pr-4 text-right font-normal">IC50 / EC50{unit}</th>
                    <th className="pr-4 text-right font-normal">95% CI</th>
                    <th className="pr-4 text-right font-normal">Hill slope</th>
                    <th className="pr-4 text-right font-normal">Top</th>
                    <th className="pr-4 text-right font-normal">Bottom</th>
                    <th className="pr-4 text-right font-normal">R²</th>
                    <th className="text-right font-normal">Wells</th>
                  </tr>
                </thead>
                <tbody>
                  {a.series.map((s) => {
                    const f = s.result.ok && s.result.fit.model === "4pl" ? s.result.fit : null;
                    return (
                      <tr key={s.name} className="border-t align-top">
                        <td className="py-1 pr-4 font-medium">{s.name}</td>
                        {f ? (
                          <>
                            <td className="py-1 pr-4 text-right font-medium">
                              {formatNum(f.mid.value)} <span className="font-normal text-foreground/50">{f.midLabel}</span>
                            </td>
                            <td className="py-1 pr-4 text-right">{ci(f.mid.ci)}</td>
                            <td className="py-1 pr-4 text-right">{formatNum(f.hill.value)}</td>
                            <td className="py-1 pr-4 text-right">{formatNum(f.top.value)}</td>
                            <td className="py-1 pr-4 text-right">{formatNum(f.bottom.value)}</td>
                            <td className="py-1 pr-4 text-right">{f.r2.toFixed(3)}</td>
                            <td className="py-1 text-right">{s.points.length}</td>
                          </>
                        ) : (
                          <td colSpan={7} className="py-1 text-amber-700 dark:text-amber-400">
                            {!s.result.ok ? s.result.message : ""}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {a.series.some((s) => s.result.ok && s.result.fit.model === "4pl" && s.result.fit.extrapolated) && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Some IC50s fall outside the concentrations tested, so they&apos;re rough estimates. Try a wider dose range.
              </p>
            )}
            {a.data && <DatasetChart data={a.data} chart={chart} />}
            {entryId && !ro && (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={makeGraph} disabled={pending}>
                  {pending ? "Making…" : "Make graph"}
                </Button>
                <span className="text-xs text-foreground/60">
                  {msg || "Adds an editable graph with these curves right below, where you can restyle it and read unknowns off the curve."}
                </span>
              </div>
            )}
          </>
        )}
      </Step>

      {sentence && (
        <div className="flex flex-col gap-1 border-t pt-3">
          <span className="text-xs text-foreground/60">For your Methods</span>
          <p className="text-sm">{sentence}</p>
          <div>
            <button
              type="button"
              className="text-xs text-foreground/60 underline hover:text-foreground"
              onClick={() => {
                navigator.clipboard.writeText(sentence);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
