"use client";

import { DatasetChart, type DatasetChartHandle } from "@/components/dataset-chart";
import { Button } from "@/components/ui/button";
import { columnStats, formatNum, type Dataset } from "@/lib/datasets";
import { runStats, TEST_LABEL } from "@/lib/stats";
import { CurveFitPanel } from "@/components/curve-fit";
import { analyzeXY } from "@/lib/fit";
import { useMemo, useRef } from "react";

/** Read-only data table + graph + statistics, for friends viewing a shared entry. */
export function DatasetView({ dataset }: { dataset: Dataset }) {
  const chartRef = useRef<DatasetChartHandle>(null);
  const { data, chart } = dataset;
  const isXY = chart.type === "xy";
  const stats = useMemo(
    () => runStats(data.columns, chart.statsTest, chart.statsCompare),
    [data, chart.statsTest, chart.statsCompare],
  );
  const xy = useMemo(() => (isXY ? analyzeXY(data, chart) : null), [isXY, data, chart]);
  const rows = Math.max(0, ...data.columns.map((c) => c.values.length));

  function downloadSvg() {
    const svg = chartRef.current?.getSvg();
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dataset.name.replace(/[^\w\- ]+/g, "").trim() || "figure"}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="flex flex-col gap-4 glass rounded-xl border bg-card p-4 sm:p-6">
      <h3 className="font-semibold">{dataset.name}</h3>
      <DatasetChart ref={chartRef} data={data} chart={chart} stats={isXY ? undefined : stats} />

      {!isXY && stats.ok && (
        <p className="text-sm">
          <span className="text-foreground/60">{TEST_LABEL[stats.test]}: </span>
          <span className="font-medium tabular-nums">{stats.summary}</span>
        </p>
      )}

      {xy && <CurveFitPanel chart={chart} series={xy.series} fits={xy.fits} />}

      <details className="text-sm">
        <summary className="cursor-pointer text-foreground/60">Show data ({data.columns.length} columns × {rows} rows)</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="text-xs tabular-nums border-collapse">
            <thead>
              <tr>
                {data.columns.map((c, i) => (
                  <th key={i} className="border px-2 py-1 text-left font-semibold">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }, (_, r) => (
                <tr key={r}>
                  {data.columns.map((c, i) => (
                    <td key={i} className="border px-2 py-1 text-right">
                      {c.values[r] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
              {!isXY &&
                (["mean", "sd", "sem"] as const).map((k) => (
                  <tr key={k} className="text-foreground/60">
                    {data.columns.map((c, i) => {
                      const s = columnStats(c.values);
                      return (
                        <td key={i} className="border px-2 py-1 text-right">
                          {s ? `${k === "mean" ? "Mean" : k.toUpperCase()} ${formatNum(s[k])}` : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>

      <div>
        <Button type="button" size="sm" variant="outline" onClick={downloadSvg}>
          Download figure (SVG)
        </Button>
      </div>
    </section>
  );
}
