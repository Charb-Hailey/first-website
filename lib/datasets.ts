// Shared types and helpers for data tables + graphs (used on server and client).

import type { FitModel } from "@/lib/fit";
import type { CompareMode, StatsTest } from "@/lib/stats";

export type DataColumn = { name: string; values: (number | null)[] };
export type DatasetData = { columns: DataColumn[] };

export type ChartType = "bar" | "dots" | "xy";
export type ErrorBar = "sd" | "sem" | "none";

export type ChartSettings = {
  type: ChartType;
  title: string;
  xLabel: string;
  yLabel: string;
  errorBar: ErrorBar;
  showPoints: boolean;
  connectLines: boolean; // XY only
  yFromZero: boolean;
  color: string;
  statsTest: StatsTest;
  statsCompare: CompareMode;
  showStars: boolean;
  fitModel: FitModel; // XY only
  logX: boolean; // XY only: log10 X axis
  yReplicates: boolean; // XY only: Y columns are replicates of one series
  interpolateY: string; // XY only: unknown Y values to read off the fitted curve
};

export type Dataset = {
  id: string;
  entry_id: string;
  name: string;
  data: DatasetData;
  chart: ChartSettings;
};

export const MAX_COLUMNS = 50;
export const MAX_ROWS = 1000;

export const DEFAULT_CHART: ChartSettings = {
  type: "bar",
  title: "",
  xLabel: "",
  yLabel: "",
  errorBar: "sd",
  showPoints: true,
  connectLines: true,
  yFromZero: true,
  color: "#4c8dff",
  statsTest: "auto",
  statsCompare: "all",
  showStars: true,
  fitModel: "none",
  logX: false,
  yReplicates: false,
  interpolateY: "",
};

const STATS_TESTS: StatsTest[] = ["auto", "welch", "student", "paired", "mannwhitney", "anova", "kruskal", "none"];

export const DEFAULT_DATA: DatasetData = {
  columns: [
    { name: "Control", values: [null, null, null] },
    { name: "Treated", values: [null, null, null] },
  ],
};

const HEX = /^#[0-9a-f]{6}$/i;

function cleanText(v: unknown, max = 200) {
  return typeof v === "string" ? v.slice(0, max) : "";
}

/** Accepts anything (e.g. JSON from the database or a request) and returns safe chart settings. */
export function normalizeChart(input: unknown): ChartSettings {
  const c = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    type: c.type === "dots" || c.type === "xy" ? c.type : "bar",
    title: cleanText(c.title),
    xLabel: cleanText(c.xLabel),
    yLabel: cleanText(c.yLabel),
    errorBar: c.errorBar === "sem" || c.errorBar === "none" ? c.errorBar : "sd",
    showPoints: c.showPoints !== false,
    connectLines: c.connectLines !== false,
    yFromZero: c.yFromZero !== false,
    // "#4f46e5" was the original default; charts that never picked a color follow the new default.
    color:
      typeof c.color === "string" && HEX.test(c.color) && c.color.toLowerCase() !== "#4f46e5"
        ? c.color
        : DEFAULT_CHART.color,
    statsTest: STATS_TESTS.includes(c.statsTest as StatsTest) ? (c.statsTest as StatsTest) : "auto",
    statsCompare: c.statsCompare === "control" ? "control" : "all",
    showStars: c.showStars !== false,
    fitModel: c.fitModel === "linear" || c.fitModel === "4pl" ? c.fitModel : "none",
    logX: c.logX === true,
    yReplicates: c.yReplicates === true,
    interpolateY: cleanText(c.interpolateY, 2000),
  };
}

/** Accepts anything and returns a safe, size-limited data table. */
export function normalizeData(input: unknown): DatasetData {
  const raw = (input && typeof input === "object" ? (input as { columns?: unknown }).columns : null);
  if (!Array.isArray(raw)) return { columns: [] };
  return {
    columns: raw.slice(0, MAX_COLUMNS).map((col, i) => {
      const c = (col && typeof col === "object" ? col : {}) as Record<string, unknown>;
      const values = Array.isArray(c.values) ? c.values.slice(0, MAX_ROWS) : [];
      return {
        name: cleanText(c.name, 100) || `Column ${i + 1}`,
        values: values.map((v) => (typeof v === "number" && Number.isFinite(v) ? v : null)),
      };
    }),
  };
}

export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/,/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export type ColumnStats = { n: number; mean: number; sd: number; sem: number };

export function columnStats(values: (number | null)[]): ColumnStats | null {
  const xs = values.filter((v): v is number => v !== null);
  const n = xs.length;
  if (n === 0) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1)) : 0;
  return { n, mean, sd, sem: n > 0 ? sd / Math.sqrt(n) : 0 };
}

export function formatNum(x: number) {
  if (x === 0) return "0";
  const abs = Math.abs(x);
  if (abs >= 1e5 || abs < 1e-3) return x.toExponential(3);
  return Number(x.toPrecision(4)).toString();
}
