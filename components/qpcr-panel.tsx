"use client";

import { createDatasetFrom } from "@/app/notebook/dataset-actions";
import { Button } from "@/components/ui/button";
import { DEFAULT_CHART, formatNum } from "@/lib/datasets";
import { wellRanges, type PlateLayout, type QpcrSettings } from "@/lib/plates";
import { analyzeQpcr, parseCtPaste, qpcrSentence, type CtImport, type TargetResult } from "@/lib/qpcr";
import { useMemo, useState, useTransition } from "react";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h4 className="flex items-center gap-2 font-medium">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-foreground/10 text-xs">{n}</span>
        {title}
      </h4>
      <div className="flex flex-col gap-2 pl-7">{children}</div>
    </div>
  );
}

function ResultTable({
  result,
  control,
  entryId,
  plateName,
}: {
  result: TargetResult;
  control: string;
  entryId?: string;
  plateName: string;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string>("");

  function makeGraph() {
    if (!entryId) return;
    start(async () => {
      const res = await createDatasetFrom(entryId, {
        name: `${result.target} relative expression (${plateName})`,
        data: { columns: result.groups.map((g) => ({ name: g.group, values: g.units.map((u) => Number(u.fold.toPrecision(6))) })) },
        chart: {
          ...DEFAULT_CHART,
          type: "bar",
          title: result.target,
          yLabel: `${result.target} relative expression (fold vs ${control})`,
          statsCompare: "control",
        },
      });
      setMsg(res.error ? `Couldn't make the graph: ${res.error}` : "Added below in Data & figures ↓");
    });
  }

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="font-semibold">{result.target}</h5>
        {entryId && result.groups.length > 0 && (
          <div className="flex items-center gap-2">
            {msg && <span className="text-xs text-foreground/60">{msg}</span>}
            <Button type="button" size="sm" variant="outline" onClick={makeGraph} disabled={pending}>
              {pending ? "Making…" : "Make graph"}
            </Button>
          </div>
        )}
      </div>
      {result.problem ? (
        <p className="text-xs text-amber-700 dark:text-amber-400">{result.problem}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="text-xs tabular-nums">
            <thead>
              <tr className="text-foreground/50">
                <th className="pr-4 text-left font-normal">Group</th>
                <th className="pr-4 text-right font-normal">n</th>
                <th className="pr-4 text-right font-normal">Fold change (mean ± SD)</th>
                <th className="pr-4 text-right font-normal">Mean ΔΔCt</th>
                <th className="text-left font-normal">Each sample (fold)</th>
              </tr>
            </thead>
            <tbody>
              {result.groups.map((g) => (
                <tr key={g.group} className="border-t">
                  <td className="py-1 pr-4">
                    {g.group}
                    {g.group === control && <span className="text-foreground/40"> (control)</span>}
                  </td>
                  <td className="py-1 pr-4 text-right">{g.n}</td>
                  <td className="py-1 pr-4 text-right font-medium">
                    {formatNum(g.foldMean)}
                    {g.n > 1 ? ` ± ${formatNum(g.foldSd)}` : ""}
                  </td>
                  <td className="py-1 pr-4 text-right">{formatNum(Math.abs(g.ddCtMean) < 1e-9 ? 0 : g.ddCtMean)}</td>
                  <td className="py-1 text-foreground/60">
                    {g.units.map((u) => `${u.unit}: ${formatNum(u.fold)}`).join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function QpcrPanel({
  layout,
  onChange,
  onSelect,
  entryId,
  plateName,
}: {
  layout: PlateLayout;
  onChange?: (next: PlateLayout) => void; // omit for read-only
  onSelect?: (ids: string[]) => void;
  entryId?: string;
  plateName: string;
}) {
  const readOnly = !onChange;
  const analysis = useMemo(() => analyzeQpcr(layout), [layout]);
  const [paste, setPaste] = useState("");
  const [preview, setPreview] = useState<CtImport | string | null>(null);
  const [useLabels, setUseLabels] = useState(true);
  const [copied, setCopied] = useState(false);
  const q = layout.qpcr;
  const measured = Object.keys(layout.values).length;
  const excluded = new Set(layout.excluded);

  function setQ(patch: Partial<QpcrSettings>) {
    onChange?.({ ...layout, qpcr: { ...q, ...patch } });
  }

  function applyImport(imp: CtImport) {
    const wells = { ...layout.wells };
    if (imp.hasLabels && useLabels) {
      for (const [id, lab] of Object.entries(imp.labels)) wells[id] = { ...(wells[id] ?? {}), ...lab };
    }
    onChange?.({ ...layout, wells, values: { ...layout.values, ...imp.values } });
    setPaste("");
    setPreview(null);
  }

  function toggleExclude(id: string) {
    const next = excluded.has(id) ? layout.excluded.filter((x) => x !== id) : [...layout.excluded, id];
    onChange?.({ ...layout, excluded: next });
  }

  const sentence = analysis.ready ? qpcrSentence(layout) : "";
  if (readOnly && !measured) return null;

  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">qPCR analysis (ΔΔCt)</h3>

      {!readOnly && (
        <Step n={1} title="Ct values">
          <p className="text-xs text-foreground/50">
            {measured
              ? `${measured} wells have Ct values. Paste again to replace some or all of them.`
              : "Copy from your qPCR software's results export (with a Well and Ct/Cq column), or a plate-shaped grid of Ct values, and paste here."}
          </p>
          <textarea
            value={paste}
            onChange={(e) => {
              setPaste(e.target.value);
              setPreview(null);
            }}
            rows={4}
            placeholder={"Well\tCt\nA1\t18.21\nA2\t18.35\n…"}
            className="w-full rounded-md border border-input bg-transparent px-2 py-1.5 font-mono text-xs"
            aria-label="Paste Ct values"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!paste.trim()}
              onClick={() => setPreview(parseCtPaste(paste, layout.format))}
            >
              Read Ct values
            </Button>
            {measured > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (confirm("Remove all Ct values from this plate?")) onChange?.({ ...layout, values: {}, excluded: [] });
                }}
              >
                Clear Ct values
              </Button>
            )}
          </div>
          {typeof preview === "string" && <p className="text-xs text-destructive">{preview}</p>}
          {preview && typeof preview === "object" && (
            <div className="flex flex-col gap-2 rounded-md bg-foreground/5 p-2 text-xs">
              <p>
                Found Ct values for <b>{preview.found}</b> wells ({wellRanges(Object.keys(preview.values))})
                {preview.undetermined ? `, ${preview.undetermined} undetermined` : ""}.
                {preview.skipped ? ` ${preview.skipped} wells are outside this ${layout.format}-well plate and were skipped.` : ""}
              </p>
              {preview.hasLabels && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={useLabels} onChange={(e) => setUseLabels(e.target.checked)} />
                  Also fill in sample and target names from the export
                </label>
              )}
              <div>
                <Button type="button" size="sm" onClick={() => applyImport(preview)}>
                  Put them on the plate
                </Button>
              </div>
            </div>
          )}
        </Step>
      )}

      {!readOnly && (
        <Step n={2} title="Settings">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-foreground/60">Reference (housekeeping) gene</span>
              {analysis.targets.length === 0 ? (
                <span className="text-xs text-foreground/50">Label wells with a Target gene first.</span>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {analysis.targets.map((t) => (
                    <label key={t} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={q.refTargets.includes(t)}
                        onChange={(e) =>
                          setQ({ refTargets: e.target.checked ? [...q.refTargets, t] : q.refTargets.filter((x) => x !== t) })
                        }
                      />
                      {t}
                    </label>
                  ))}
                </div>
              )}
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-foreground/60">Compare groups by</span>
              <select
                className={selectClass}
                value={q.groupBy}
                onChange={(e) => setQ({ groupBy: e.target.value as QpcrSettings["groupBy"], control: "" })}
              >
                <option value="sample">Sample name (each sample is its own group)</option>
                <option value="treatment">Treatment (samples are biological replicates)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-foreground/60">Control group (fold change = 1)</span>
              <select className={selectClass} value={q.control} onChange={(e) => setQ({ control: e.target.value })}>
                <option value="">Choose…</option>
                {analysis.groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-foreground/60">Flag technical replicates that differ by more than (Ct)</span>
              <input
                type="number"
                min={0.1}
                max={10}
                step={0.1}
                value={q.maxSpread}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v > 0 && v <= 10) setQ({ maxSpread: v });
                }}
                className="h-9 w-24 rounded-md border border-input bg-transparent px-2 text-sm"
              />
            </label>
          </div>
          {q.groupBy === "treatment" && (
            <p className="text-xs text-foreground/50">
              Example: samples WT 1, WT 2, WT 3 with treatment &quot;Vehicle&quot; and KO 1–3 with &quot;Drug&quot; give
              two groups with n = 3 biological replicates each.
            </p>
          )}
        </Step>
      )}

      {(analysis.techFlags.length > 0 || analysis.ntcHits.length > 0 || analysis.missing.length > 0 || layout.excluded.length > 0) && (
        <Step n={readOnly ? 1 : 3} title="Quality checks">
          {analysis.ntcHits.map((h) => (
            <p key={h.id} className="text-xs text-amber-700 dark:text-amber-400">
              No-template control {h.id} ({h.target}) amplified at Ct {h.ct.toFixed(1)}.{" "}
              {h.ct < 35 ? "This suggests contamination." : "Late amplification like this is often primer-dimers."}
            </p>
          ))}
          {analysis.techFlags.map((f) => (
            <div key={f.ids.join()} className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                className="text-left text-amber-700 hover:underline dark:text-amber-400"
                onClick={() => onSelect?.(f.ids)}
                title="Select these wells on the plate"
              >
                {f.unit} · {f.target}: technical replicates differ by {f.spread.toFixed(2)} Ct
              </button>
              {!readOnly &&
                f.ids.map((id, i) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleExclude(id)}
                    className="rounded border px-1.5 py-0.5 hover:bg-accent"
                    title={`Leave ${id} out of the analysis`}
                  >
                    Exclude {id} ({f.cts[i].toFixed(2)})
                  </button>
                ))}
            </div>
          ))}
          {layout.excluded.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-foreground/60">
              <span>Excluded from analysis:</span>
              {layout.excluded.map((id) =>
                readOnly ? (
                  <span key={id}>{id}</span>
                ) : (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleExclude(id)}
                    className="rounded border px-1.5 py-0.5 line-through hover:bg-accent"
                    title="Put this well back into the analysis"
                  >
                    {id}
                  </button>
                ),
              )}
            </div>
          )}
          {analysis.missing.map((m) => (
            <p key={m} className="text-xs text-amber-700 dark:text-amber-400">
              {m}
            </p>
          ))}
        </Step>
      )}

      <Step n={readOnly ? 2 : 4} title="Results">
        {!analysis.ready ? (
          <p className="text-foreground/50">{analysis.why}</p>
        ) : analysis.results.length === 0 ? (
          <p className="text-foreground/50">Label at least one target gene besides the reference gene.</p>
        ) : (
          <>
            {analysis.results.map((r) => (
              <ResultTable key={r.target} result={r} control={q.control} entryId={readOnly ? undefined : entryId} plateName={plateName} />
            ))}
            <p className="text-xs text-foreground/50">
              Assumes ~100% primer efficiency. &quot;Make graph&quot; creates a bar graph of each sample&apos;s fold change,
              where you can run statistics.
            </p>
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
