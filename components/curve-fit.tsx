"use client";

import { formatNum, type ChartSettings } from "@/lib/datasets";
import {
  FIT_LABEL,
  fitSentence,
  interpolateX,
  parseYList,
  type Fit,
  type FitModel,
  type FitResult,
  type Series,
} from "@/lib/fit";
import { formatP } from "@/lib/stats";
import { useState } from "react";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

type OnChange = <K extends keyof ChartSettings>(key: K, value: ChartSettings[K]) => void;

function ci(c: [number, number]) {
  return Number.isFinite(c[0]) && Number.isFinite(c[1]) ? `${formatNum(c[0])} to ${formatNum(c[1])}` : "–";
}

function Rows({ fit }: { fit: Fit }) {
  const row = (label: string, value: string, se?: number, range?: [number, number]) => (
    <tr key={label} className="border-t">
      <td className="py-1 pr-4 text-foreground/60">{label}</td>
      <td className="py-1 pr-4 text-right font-medium">{value}</td>
      <td className="py-1 pr-4 text-right">{se === undefined ? "" : Number.isFinite(se) ? formatNum(se) : "–"}</td>
      <td className="py-1 text-right">{range ? ci(range) : ""}</td>
    </tr>
  );
  if (fit.model === "linear") {
    return (
      <>
        {row("Slope", formatNum(fit.slope.value), fit.slope.se, fit.slope.ci)}
        {row("Y-intercept", formatNum(fit.intercept.value), fit.intercept.se, fit.intercept.ci)}
        {fit.xIntercept !== null && row("X-intercept", formatNum(fit.xIntercept))}
        {row("R²", fit.r2.toFixed(4))}
        {row("Slope ≠ 0?", formatP(fit.pSlope))}
        {row("Points (n)", String(fit.n))}
      </>
    );
  }
  return (
    <>
      {row(fit.midLabel, formatNum(fit.mid.value), undefined, fit.mid.ci)}
      {row(`Log ${fit.midLabel}`, formatNum(fit.logMid.value), fit.logMid.se, fit.logMid.ci)}
      {row("Hill slope", formatNum(fit.hill.value), fit.hill.se, fit.hill.ci)}
      {row("Top", formatNum(fit.top.value), fit.top.se, fit.top.ci)}
      {row("Bottom", formatNum(fit.bottom.value), fit.bottom.se, fit.bottom.ci)}
      {row("R²", fit.r2.toFixed(4))}
      {row("Points (n)", String(fit.n))}
    </>
  );
}

export function CurveFitPanel({
  chart,
  series,
  fits,
  onChange,
}: {
  chart: ChartSettings;
  series: Series[];
  fits: FitResult[];
  onChange?: OnChange; // omit for read-only (friends' view)
}) {
  const [copied, setCopied] = useState(false);
  const readOnly = !onChange;
  if (readOnly && chart.fitModel === "none") return null;

  const sentence = fitSentence(fits);
  const okFits = fits.filter((r): r is Extract<FitResult, { ok: true }> => r.ok);
  const unknowns = parseYList(chart.interpolateY);

  const xRange = new Map(
    series.map((s) => {
      const xs = s.points.map((p) => p.x).filter((x) => chart.fitModel !== "4pl" || x > 0);
      return [s.name, [Math.min(...xs), Math.max(...xs)] as const];
    }),
  );

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">Curve fit</h3>

      {!readOnly && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-foreground/60">Model</span>
            <select
              className={selectClass}
              value={chart.fitModel}
              onChange={(e) => {
                const m = e.target.value as FitModel;
                onChange("fitModel", m);
                if (m === "4pl") onChange("logX", true);
              }}
            >
              {(Object.keys(FIT_LABEL) as FitModel[]).map((m) => (
                <option key={m} value={m}>
                  {FIT_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chart.logX || chart.fitModel === "4pl"}
                disabled={chart.fitModel === "4pl"}
                onChange={(e) => onChange("logX", e.target.checked)}
              />
              Log scale X axis{chart.fitModel === "4pl" ? " (always on for dose-response)" : ""}
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chart.yReplicates}
                onChange={(e) => onChange("yReplicates", e.target.checked)}
              />
              Y columns are replicates (fit one curve)
            </label>
          </div>
        </div>
      )}

      {chart.fitModel === "4pl" && !readOnly && (
        <p className="text-xs text-foreground/50">
          Put concentrations (not log values) in the X column. Rows with concentration 0 can&apos;t go on a log axis, so
          they&apos;re left out of the fit.
        </p>
      )}

      {fits.map((r) => (
        <div key={r.name} className="flex flex-col gap-1">
          {fits.length > 1 && <h4 className="font-medium">{r.name}</h4>}
          {!r.ok ? (
            <p className="text-amber-700 dark:text-amber-400">{r.message}</p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="text-xs tabular-nums">
                  <thead>
                    <tr className="text-foreground/50">
                      <th className="pr-4 text-left font-normal" />
                      <th className="pr-4 text-right font-normal">Best fit</th>
                      <th className="pr-4 text-right font-normal">± SE</th>
                      <th className="text-right font-normal">95% CI</th>
                    </tr>
                  </thead>
                  <tbody>
                    <Rows fit={r.fit} />
                  </tbody>
                </table>
              </div>
              {r.fit.model === "4pl" && r.fit.extrapolated && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  The {r.fit.midLabel} is outside the concentrations you tested, so treat it as a rough estimate. Try
                  a wider dose range.
                </p>
              )}
              {r.fit.model === "4pl" && r.fit.excludedNonPositive > 0 && (
                <p className="text-xs text-foreground/50">
                  {r.fit.excludedNonPositive} point(s) with concentration ≤ 0 were left out.
                </p>
              )}
            </>
          )}
        </div>
      ))}

      {okFits.length > 0 && (
        <div className="flex flex-col gap-2 border-t pt-3">
          <h4 className="font-medium">Read unknowns off the curve</h4>
          <p className="text-xs text-foreground/50">
            Standard curve: type measured Y values (one per line, or separated by commas) to get their X values.
          </p>
          {!readOnly && (
            <textarea
              value={chart.interpolateY}
              onChange={(e) => onChange("interpolateY", e.target.value.slice(0, 2000))}
              rows={3}
              placeholder={"0.42\n0.87\n1.15"}
              className="w-full max-w-xs rounded-md border border-input bg-transparent px-2 py-1.5 font-mono text-sm"
              aria-label="Unknown Y values"
            />
          )}
          {unknowns.length > 0 && (
            <div className="overflow-x-auto">
              <table className="text-xs tabular-nums">
                <thead>
                  <tr className="text-foreground/50">
                    <th className="pr-4 text-right font-normal">Y</th>
                    {okFits.map((r) => (
                      <th key={r.name} className="pr-4 text-right font-normal">
                        X{okFits.length > 1 ? ` (${r.name})` : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {unknowns.map((y, i) => (
                    <tr key={i} className="border-t">
                      <td className="py-1 pr-4 text-right">{formatNum(y)}</td>
                      {okFits.map((r) => {
                        const x = interpolateX(r.fit, y);
                        const range = xRange.get(r.name);
                        const outside = x !== null && range && (x < range[0] || x > range[1]);
                        return (
                          <td key={r.name} className="py-1 pr-4 text-right">
                            {x === null ? (
                              <span className="text-foreground/40" title="This Y is beyond what the curve reaches">
                                off curve
                              </span>
                            ) : (
                              <span className={outside ? "text-amber-700 dark:text-amber-400" : ""}>
                                {formatNum(x)}
                                {outside ? " *" : ""}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {unknowns.some((y) =>
                okFits.some((r) => {
                  const x = interpolateX(r.fit, y);
                  const range = xRange.get(r.name);
                  return x !== null && range && (x < range[0] || x > range[1]);
                }),
              ) && (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
                  * Outside your standards&apos; range (extrapolated), so less reliable.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {sentence && (
        <div className="flex flex-col gap-1 border-t pt-3">
          <span className="text-xs text-foreground/60">For your Methods or figure legend</span>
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
