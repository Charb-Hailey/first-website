"use client";

import { deleteDataset, saveDataset } from "@/app/notebook/dataset-actions";
import { DatasetChart, type DatasetChartHandle } from "@/components/dataset-chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  columnStats,
  formatNum,
  MAX_COLUMNS,
  MAX_ROWS,
  parseNumber,
  type ChartSettings,
  type Dataset,
  type DatasetData,
} from "@/lib/datasets";
import { runStats } from "@/lib/stats";
import { DatasetStats } from "@/components/dataset-stats";
import { CurveFitPanel } from "@/components/curve-fit";
import { analyzeXY } from "@/lib/fit";
import { useMemo, useRef, useState, useTransition } from "react";

type EditColumn = { name: string; cells: string[] };

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const cellClass =
  "w-full min-w-[5.5rem] bg-transparent px-2 py-1.5 text-sm text-right tabular-nums focus:outline-none focus:bg-accent";

function toEdit(data: DatasetData): EditColumn[] {
  return data.columns.map((c) => ({
    name: c.name,
    cells: c.values.map((v) => (v == null ? "" : String(v))),
  }));
}

function toData(cols: EditColumn[]): DatasetData {
  const rows = Math.max(0, ...cols.map((c) => c.cells.length));
  return {
    columns: cols.map((c) => ({
      name: c.name.trim() || "Untitled",
      values: Array.from({ length: rows }, (_, i) => parseNumber(c.cells[i] ?? "")),
    })),
  };
}

function rowCount(cols: EditColumn[]) {
  return Math.max(1, ...cols.map((c) => c.cells.length));
}

export function DatasetEditor({ dataset }: { dataset: Dataset }) {
  const [name, setName] = useState(dataset.name);
  const [cols, setCols] = useState<EditColumn[]>(() => toEdit(dataset.data));
  const [chart, setChart] = useState<ChartSettings>(dataset.chart);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ ok?: string; error?: string }>({});
  const [saving, startSaving] = useTransition();
  const [deleting, startDeleting] = useTransition();
  const chartRef = useRef<DatasetChartHandle>(null);

  const data = useMemo(() => toData(cols), [cols]);
  const stats = useMemo(
    () => runStats(data.columns, chart.statsTest, chart.statsCompare),
    [data, chart.statsTest, chart.statsCompare],
  );
  const rows = rowCount(cols);
  const isXY = chart.type === "xy";
  const xy = useMemo(() => (isXY ? analyzeXY(data, chart) : null), [isXY, data, chart]);

  function touch() {
    setDirty(true);
    setStatus({});
  }

  function updateCols(fn: (draft: EditColumn[]) => EditColumn[]) {
    setCols((prev) => fn(prev.map((c) => ({ ...c, cells: [...c.cells] }))));
    touch();
  }

  function setCell(col: number, row: number, value: string) {
    updateCols((d) => {
      d[col].cells[row] = value;
      return d;
    });
  }

  function setChartField<K extends keyof ChartSettings>(key: K, value: ChartSettings[K]) {
    setChart((c) => ({ ...c, [key]: value }));
    touch();
  }

  function addColumn() {
    if (cols.length >= MAX_COLUMNS) return;
    updateCols((d) => [...d, { name: `Group ${d.length + 1}`, cells: Array(rows).fill("") }]);
  }

  function removeColumn(i: number) {
    updateCols((d) => d.filter((_, j) => j !== i));
  }

  function addRow() {
    if (rows >= MAX_ROWS) return;
    updateCols((d) => d.map((c) => ({ ...c, cells: [...c.cells, ...Array(rows + 1 - c.cells.length).fill("")] })));
  }

  function removeRow(r: number) {
    updateCols((d) => d.map((c) => ({ ...c, cells: c.cells.filter((_, j) => j !== r) })));
  }

  // Paste a block copied from Excel / Google Sheets (tab-separated).
  // Pasting into a header cell treats the first copied line as column names.
  function handlePaste(e: React.ClipboardEvent, startCol: number, startRow: number | "header") {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return; // normal single-value paste
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n").map((l) => l.split("\t"));
    updateCols((d) => {
      let rowStart = startRow === "header" ? 0 : startRow;
      let body = lines;
      const width = Math.max(...lines.map((l) => l.length));
      while (d.length < Math.min(startCol + width, MAX_COLUMNS)) {
        d.push({ name: `Group ${d.length + 1}`, cells: [] });
      }
      if (startRow === "header") {
        lines[0].forEach((h, j) => {
          if (d[startCol + j]) d[startCol + j].name = h.trim().slice(0, 100);
        });
        body = lines.slice(1);
        rowStart = 0;
      }
      body.forEach((line, i) => {
        const r = rowStart + i;
        if (r >= MAX_ROWS) return;
        line.forEach((v, j) => {
          const c = d[startCol + j];
          if (!c) return;
          while (c.cells.length <= r) c.cells.push("");
          c.cells[r] = v.trim();
        });
      });
      const total = Math.max(...d.map((c) => c.cells.length));
      d.forEach((c) => {
        while (c.cells.length < total) c.cells.push("");
      });
      return d;
    });
  }

  function save() {
    startSaving(async () => {
      const res = await saveDataset(dataset.id, { name, data, chart });
      if (res.error) {
        setStatus({ error: res.error });
      } else {
        setDirty(false);
        setStatus({
          ok: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`,
        });
      }
    });
  }

  function remove() {
    if (!confirm(`Delete "${name}" and its graph? This can't be undone.`)) return;
    startDeleting(() => deleteDataset(dataset.id, dataset.entry_id));
  }

  function downloadSvg() {
    const svg = chartRef.current?.getSvg();
    if (!svg) return;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.style.color = "#111";
    clone.style.background = "#fff";
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(name || "figure").replace(/[^\w\- ]+/g, "").trim() || "figure"}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="glass rounded-xl border bg-card p-4 sm:p-6 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            touch();
          }}
          maxLength={200}
          className="max-w-sm font-semibold"
          aria-label="Dataset name"
        />
        <div className="ml-auto flex items-center gap-3">
          {status.ok && !dirty && <span className="text-xs text-foreground/60">{status.ok}</span>}
          {status.error && <span className="text-xs text-destructive">{status.error}</span>}
          {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
          <Button size="sm" onClick={save} disabled={saving || !dirty}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      {/* Data table */}
      <div>
        <p className="text-xs text-foreground/50 mb-2">
          {isXY
            ? "XY data: first column is X, other columns are Y series. "
            : "Each column is a group; each row is a replicate. "}
          Tip: copy cells from Excel or Google Sheets and paste into any cell (paste into a column name to include headers).
        </p>
        <div className="overflow-x-auto rounded-md border">
          <table className="border-collapse text-sm">
            <thead>
              <tr className="bg-muted/50">
                <th className="w-10" />
                {cols.map((c, i) => (
                  <th key={i} className="border-l p-0 font-normal">
                    <div className="flex items-center">
                      <input
                        value={c.name}
                        onChange={(e) =>
                          updateCols((d) => {
                            d[i].name = e.target.value.slice(0, 100);
                            return d;
                          })
                        }
                        onPaste={(e) => handlePaste(e, i, "header")}
                        className="w-full min-w-[5.5rem] bg-transparent px-2 py-1.5 text-sm font-semibold focus:outline-none focus:bg-accent"
                        aria-label={`Column ${i + 1} name`}
                        placeholder={isXY && i === 0 ? "X" : "Name"}
                      />
                      <button
                        type="button"
                        onClick={() => removeColumn(i)}
                        className="px-1.5 text-foreground/30 hover:text-destructive"
                        aria-label={`Remove column ${c.name}`}
                        title="Remove column"
                      >
                        ×
                      </button>
                    </div>
                  </th>
                ))}
                <th className="border-l px-2">
                  <button
                    type="button"
                    onClick={addColumn}
                    className="text-xs text-foreground/60 hover:text-foreground whitespace-nowrap"
                  >
                    + Column
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: rows }, (_, r) => (
                <tr key={r} className="border-t group">
                  <td className="px-2 text-xs text-foreground/40 text-right">
                    <span className="group-hover:hidden">{r + 1}</span>
                    <button
                      type="button"
                      onClick={() => removeRow(r)}
                      className="hidden group-hover:inline text-foreground/40 hover:text-destructive"
                      aria-label={`Remove row ${r + 1}`}
                      title="Remove row"
                    >
                      ×
                    </button>
                  </td>
                  {cols.map((c, i) => {
                    const v = c.cells[r] ?? "";
                    const bad = v.trim() !== "" && parseNumber(v) === null;
                    return (
                      <td key={i} className={`border-l p-0 ${bad ? "bg-destructive/10" : ""}`}>
                        <input
                          value={v}
                          inputMode="decimal"
                          onChange={(e) => setCell(i, r, e.target.value)}
                          onPaste={(e) => handlePaste(e, i, r)}
                          className={cellClass}
                          aria-label={`${c.name} row ${r + 1}`}
                          title={bad ? "Not a number — this cell will be ignored" : undefined}
                        />
                      </td>
                    );
                  })}
                  <td className="border-l" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={addRow}
          className="mt-2 text-xs text-foreground/60 hover:text-foreground"
        >
          + Row
        </button>
      </div>

      {/* Summary statistics */}
      {!isXY && cols.length > 0 && (
        <div className="overflow-x-auto">
          <table className="text-xs tabular-nums">
            <thead>
              <tr className="text-foreground/50">
                <th className="text-left pr-4 font-normal" />
                {data.columns.map((c, i) => (
                  <th key={i} className="text-right px-3 font-medium text-foreground/70">
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(["n", "mean", "sd", "sem"] as const).map((k) => (
                <tr key={k}>
                  <td className="pr-4 text-foreground/50">{k === "n" ? "n" : k === "mean" ? "Mean" : k.toUpperCase()}</td>
                  {data.columns.map((c, i) => {
                    const s = columnStats(c.values);
                    return (
                      <td key={i} className="text-right px-3">
                        {s ? (k === "n" ? s.n : formatNum(s[k])) : "–"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Graph settings */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Graph type</span>
          <select
            className={selectClass}
            value={chart.type}
            onChange={(e) => setChartField("type", e.target.value as ChartSettings["type"])}
          >
            <option value="bar">Bar (mean ± error, with points)</option>
            <option value="dots">Dot plot (points, mean ± error)</option>
            <option value="xy">XY scatter / line</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Title</span>
          <Input value={chart.title} onChange={(e) => setChartField("title", e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Color</span>
          <input
            type="color"
            value={chart.color}
            onChange={(e) => setChartField("color", e.target.value)}
            className="h-9 w-16 rounded-md border border-input bg-transparent p-1"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">X-axis label</span>
          <Input value={chart.xLabel} onChange={(e) => setChartField("xLabel", e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Y-axis label</span>
          <Input
            value={chart.yLabel}
            onChange={(e) => setChartField("yLabel", e.target.value)}
            placeholder="e.g. Relative expression"
          />
        </label>
        {!isXY && (
          <label className="flex flex-col gap-1">
            <span className="text-xs text-foreground/60">Error bars</span>
            <select
              className={selectClass}
              value={chart.errorBar}
              onChange={(e) => setChartField("errorBar", e.target.value as ChartSettings["errorBar"])}
            >
              <option value="sd">Mean ± SD</option>
              <option value="sem">Mean ± SEM</option>
              <option value="none">None</option>
            </select>
          </label>
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2 lg:col-span-3">
          {!isXY && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chart.showPoints}
                onChange={(e) => setChartField("showPoints", e.target.checked)}
              />
              Show individual points
            </label>
          )}
          {isXY && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chart.connectLines}
                onChange={(e) => setChartField("connectLines", e.target.checked)}
              />
              Connect points with lines
            </label>
          )}
          {chart.type !== "bar" && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chart.yFromZero}
                onChange={(e) => setChartField("yFromZero", e.target.checked)}
              />
              Start Y axis at 0
            </label>
          )}
        </div>
      </div>

      {/* Graph */}
      <DatasetChart ref={chartRef} data={data} chart={chart} stats={chart.type === "xy" ? undefined : stats} />

      {/* Statistics */}
      {!isXY && <DatasetStats data={data} chart={chart} result={stats} onChange={setChartField} />}
      {xy && <CurveFitPanel chart={chart} series={xy.series} fits={xy.fits} onChange={setChartField} />}

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button type="button" size="sm" variant="outline" onClick={downloadSvg}>
          Download figure (SVG)
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={remove}
          disabled={deleting}
          className="ml-auto text-destructive hover:text-destructive"
        >
          {deleting ? "Deleting…" : "Delete dataset"}
        </Button>
      </div>
    </section>
  );
}
