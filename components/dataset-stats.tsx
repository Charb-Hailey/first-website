"use client";

import type { ChartSettings, DatasetData } from "@/lib/datasets";
import { formatNum } from "@/lib/datasets";
import { formatP, resolveTest, TEST_LABEL, type StatsResult, type StatsTest } from "@/lib/stats";
import { useState } from "react";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const TWO: StatsTest[] = ["welch", "student", "paired", "mannwhitney"];
const MULTI: StatsTest[] = ["anova", "kruskal"];

export function DatasetStats({
  data,
  chart,
  result,
  onChange,
}: {
  data: DatasetData;
  chart: ChartSettings;
  result: StatsResult;
  onChange: <K extends keyof ChartSettings>(key: K, value: ChartSettings[K]) => void;
}) {
  const [copied, setCopied] = useState(false);
  const groups = data.columns.filter((c) => c.values.some((v) => v !== null)).length;
  const options = groups > 2 ? MULTI : TWO;
  const effective = resolveTest(chart.statsTest, groups);
  const names = data.columns.map((c) => c.name);

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">Statistics</h3>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Test</span>
          <select
            className={selectClass}
            value={chart.statsTest}
            onChange={(e) => onChange("statsTest", e.target.value as StatsTest)}
          >
            <option value="auto">
              Recommended{effective !== "none" ? ` — ${TEST_LABEL[effective]}` : ""}
            </option>
            {options.map((t) => (
              <option key={t} value={t}>
                {TEST_LABEL[t as Exclude<StatsTest, "auto">]}
              </option>
            ))}
            <option value="none">No test</option>
          </select>
        </label>
        {groups > 2 && (
          <label className="flex flex-col gap-1">
            <span className="text-xs text-foreground/60">Compare</span>
            <select
              className={selectClass}
              value={chart.statsCompare}
              onChange={(e) => onChange("statsCompare", e.target.value as ChartSettings["statsCompare"])}
            >
              <option value="all">All pairs of groups</option>
              <option value="control">Each group vs. {names[0] || "first column"} (control)</option>
            </select>
          </label>
        )}
      </div>

      {!result.ok ? (
        <p className="text-foreground/50">{result.message}</p>
      ) : (
        <>
          <p>
            <span className="text-foreground/60">{TEST_LABEL[result.test]}: </span>
            <span className="font-medium tabular-nums">{result.summary}</span>
          </p>

          {result.comparisons.length > 1 && (
            <div className="overflow-x-auto">
              <table className="text-xs tabular-nums">
                <thead>
                  <tr className="text-foreground/50 text-left">
                    <th className="pr-4 font-normal">Comparison</th>
                    <th className="pr-4 font-normal text-right">
                      {result.test === "kruskal" ? "Mean rank diff." : "Mean diff."}
                    </th>
                    <th className="pr-4 font-normal text-right">Adjusted p</th>
                    <th className="font-normal">Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {result.comparisons.map((c) => (
                    <tr key={`${c.a}-${c.b}`}>
                      <td className="pr-4 py-0.5">
                        {names[c.a]} vs. {names[c.b]}
                      </td>
                      <td className="pr-4 text-right">{formatNum(c.diff)}</td>
                      <td className="pr-4 text-right">{formatP(c.p).replace(/^p = /, "").replace(/^p /, "")}</td>
                      <td className={c.stars === "ns" ? "text-foreground/50" : "font-semibold"}>{c.stars}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={chart.showStars}
              onChange={(e) => onChange("showStars", e.target.checked)}
            />
            Show significance on graph
          </label>

          <div className="rounded-md bg-muted/50 p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs text-foreground/60">For your Methods / figure legend</span>
              <button
                type="button"
                className="text-xs text-foreground/60 hover:text-foreground"
                onClick={async () => {
                  await navigator.clipboard.writeText(result.sentence);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? "Copied!" : "Copy"}
              </button>
            </div>
            <p className="text-xs leading-relaxed">{result.sentence}</p>
          </div>
          <p className="text-xs text-foreground/50">
            * p &lt; 0.05 · ** p &lt; 0.01 · *** p &lt; 0.001 · **** p &lt; 0.0001 · ns = not significant.
            {chart.statsTest === "auto" &&
              " Recommended tests assume roughly normal data; choose a nonparametric test if your data are skewed or ranked."}
          </p>
        </>
      )}
    </div>
  );
}
