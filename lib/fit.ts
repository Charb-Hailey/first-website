// Curve fitting for XY data: linear regression and four-parameter logistic (dose-response).
// 4PL model (same form as "log(inhibitor) vs. response — variable slope"):
//   Y = Bottom + (Top − Bottom) / (1 + 10^((LogIC50 − log10(X)) · HillSlope))
// HillSlope < 0 → response falls with dose (IC50); > 0 → rises with dose (EC50).

import type { ChartSettings, DatasetData } from "@/lib/datasets";
import { tTwoSidedP } from "@/lib/stats";

export type FitModel = "none" | "linear" | "4pl";

export const FIT_LABEL: Record<FitModel, string> = {
  none: "No curve fit",
  linear: "Linear regression",
  "4pl": "Dose-response (4-parameter logistic)",
};

export type Point = { x: number; y: number };
export type Series = { name: string; points: Point[] };

type Estimate = { value: number; se: number; ci: [number, number] };

export type LinearFit = {
  model: "linear";
  n: number;
  df: number;
  slope: Estimate;
  intercept: Estimate;
  r2: number;
  syx: number;
  pSlope: number;
  xIntercept: number | null;
};

export type FourPLFit = {
  model: "4pl";
  n: number;
  df: number;
  bottom: Estimate;
  top: Estimate;
  logMid: Estimate; // log10 IC50/EC50
  hill: Estimate;
  mid: { value: number; ci: [number, number] }; // IC50/EC50 in X units
  midLabel: "IC50" | "EC50";
  r2: number;
  syx: number;
  extrapolated: boolean; // midpoint outside the tested concentration range
  excludedNonPositive: number;
};

export type Fit = LinearFit | FourPLFit;
export type FitResult = { name: string; ok: true; fit: Fit } | { name: string; ok: false; message: string };

// ---------- helpers ----------

/** Two-sided critical t value, e.g. tCritical(10) ≈ 2.228 for a 95% CI. */
export function tCritical(df: number, alpha = 0.05) {
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tTwoSidedP(mid, df) > alpha) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-300) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function invert(A: number[][]): number[][] | null {
  const n = A.length;
  const cols: number[][] = [];
  for (let j = 0; j < n; j++) {
    const e = Array.from({ length: n }, (_, i) => (i === j ? 1 : 0));
    const col = solve(A, e);
    if (!col) return null;
    cols.push(col);
  }
  return A.map((_, i) => cols.map((c) => c[i]));
}

/** Split an XY table into series. First column is X; each other column is a Y series (or replicates of one). */
export function seriesFromColumns(
  columns: { name: string; values: (number | null)[] }[],
  yReplicates: boolean,
  replicateName = "Response",
): Series[] {
  const [xCol, ...yCols] = columns;
  if (!xCol || yCols.length === 0) return [];
  const toPoints = (col: { values: (number | null)[] }) =>
    col.values.flatMap((y, i) => {
      const x = xCol.values[i];
      return x != null && y != null ? [{ x, y }] : [];
    });
  if (yReplicates) return [{ name: replicateName, points: yCols.flatMap(toPoints) }];
  return yCols.map((c) => ({ name: c.name, points: toPoints(c) }));
}

// ---------- linear regression ----------

export function fitLinear(points: Point[]): LinearFit | string {
  const n = points.length;
  if (n < 3) return "Linear regression needs at least 3 points.";
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const sxy = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const syy = points.reduce((s, p) => s + (p.y - my) ** 2, 0);
  if (sxx === 0) return "All X values are the same, so a line can't be fit.";
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const sse = points.reduce((s, p) => s + (p.y - (intercept + slope * p.x)) ** 2, 0);
  const df = n - 2;
  const syx = Math.sqrt(sse / df);
  const seSlope = syx / Math.sqrt(sxx);
  const seIntercept = syx * Math.sqrt(1 / n + mx ** 2 / sxx);
  const t = tCritical(df);
  const tStat = seSlope === 0 ? Infinity : Math.abs(slope / seSlope);
  return {
    model: "linear",
    n,
    df,
    slope: { value: slope, se: seSlope, ci: [slope - t * seSlope, slope + t * seSlope] },
    intercept: { value: intercept, se: seIntercept, ci: [intercept - t * seIntercept, intercept + t * seIntercept] },
    r2: syy === 0 ? 1 : 1 - sse / syy,
    syx,
    pSlope: tTwoSidedP(tStat, df),
    xIntercept: slope === 0 ? null : -intercept / slope,
  };
}

// ---------- four-parameter logistic ----------

const LN10 = Math.LN10;

function f4(p: number[], lx: number) {
  const [B, T, L, h] = p;
  return B + (T - B) / (1 + Math.pow(10, (L - lx) * h));
}

function sse4(p: number[], pts: { lx: number; y: number }[]) {
  return pts.reduce((s, q) => s + (q.y - f4(p, q.lx)) ** 2, 0);
}

function jacobian4(p: number[], lx: number) {
  const [B, T, L, h] = p;
  const E = Math.pow(10, (L - lx) * h);
  const D = 1 + E;
  const common = (-(T - B) / (D * D)) * E * LN10;
  return [1 - 1 / D, 1 / D, common * h, common * (L - lx)];
}

function levenbergMarquardt(start: number[], pts: { lx: number; y: number }[]) {
  let p = [...start];
  let cost = sse4(p, pts);
  let lambda = 1e-3;
  for (let iter = 0; iter < 500; iter++) {
    const JTJ = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
    const JTr = [0, 0, 0, 0];
    for (const q of pts) {
      const J = jacobian4(p, q.lx);
      const r = q.y - f4(p, q.lx);
      for (let i = 0; i < 4; i++) {
        JTr[i] += J[i] * r;
        for (let k = 0; k < 4; k++) JTJ[i][k] += J[i] * J[k];
      }
    }
    let improved = false;
    for (let tries = 0; tries < 20; tries++) {
      const A = JTJ.map((row, i) => row.map((v, k) => (i === k ? v * (1 + lambda) + 1e-12 : v)));
      const step = solve(A, JTr);
      if (!step) {
        lambda *= 10;
        continue;
      }
      const next = p.map((v, i) => v + step[i]);
      const nextCost = sse4(next, pts);
      if (Number.isFinite(nextCost) && nextCost < cost) {
        const rel = (cost - nextCost) / Math.max(cost, 1e-300);
        p = next;
        cost = nextCost;
        lambda = Math.max(lambda / 10, 1e-12);
        improved = true;
        if (rel < 1e-12) return { p, cost };
        break;
      }
      lambda *= 10;
    }
    if (!improved) break;
  }
  return { p, cost };
}

export function fit4PL(points: Point[]): FourPLFit | string {
  const usable = points.filter((q) => q.x > 0);
  const excluded = points.length - usable.length;
  const pts = usable.map((q) => ({ lx: Math.log10(q.x), y: q.y }));
  const n = pts.length;
  if (n < 5) {
    return `A dose-response fit needs at least 5 points with concentration > 0${
      excluded ? ` (${excluded} with X ≤ 0 can't go on a log scale)` : ""
    }.`;
  }
  const distinctX = new Set(pts.map((q) => q.lx)).size;
  if (distinctX < 4) return "A dose-response fit needs at least 4 different concentrations.";

  const ys = pts.map((q) => q.y);
  const lxs = pts.map((q) => q.lx);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);
  const lxMin = Math.min(...lxs);
  const lxMax = Math.max(...lxs);
  const lin = fitLinear(pts.map((q) => ({ x: q.lx, y: q.y })));
  const direction = typeof lin === "string" || lin.slope.value >= 0 ? 1 : -1;

  // Start the midpoint where the data cross halfway between min and max.
  const half = (yMin + yMax) / 2;
  const sorted = [...pts].sort((a, b) => a.lx - b.lx);
  let mid0 = (lxMin + lxMax) / 2;
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1];
    const b = sorted[i];
    if ((a.y - half) * (b.y - half) <= 0 && a.y !== b.y) {
      mid0 = a.lx + ((half - a.y) * (b.lx - a.lx)) / (b.y - a.y);
      break;
    }
  }

  // Try several starting slopes and keep the best fit.
  let best: { p: number[]; cost: number } | null = null;
  for (const hs of [0.5, 1, 2, 4]) {
    const r = levenbergMarquardt([yMin, yMax, mid0, direction * hs], pts);
    if (!best || r.cost < best.cost) best = r;
  }
  const { p, cost } = best!;
  if (p.some((v) => !Number.isFinite(v))) return "The curve fit did not converge. Check the data.";

  const df = n - 4;
  const mse = cost / df;
  const JTJ = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const q of pts) {
    const J = jacobian4(p, q.lx);
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) JTJ[i][k] += J[i] * J[k];
  }
  const cov = invert(JTJ);
  const t = tCritical(df);
  const est = (i: number): Estimate => {
    const se = cov && cov[i][i] > 0 ? Math.sqrt(cov[i][i] * mse) : NaN;
    return { value: p[i], se, ci: [p[i] - t * se, p[i] + t * se] };
  };
  const logMid = est(2);
  const my = ys.reduce((s, v) => s + v, 0) / n;
  const sst = ys.reduce((s, v) => s + (v - my) ** 2, 0);

  return {
    model: "4pl",
    n,
    df,
    bottom: est(0),
    top: est(1),
    logMid,
    hill: est(3),
    mid: { value: Math.pow(10, p[2]), ci: [Math.pow(10, logMid.ci[0]), Math.pow(10, logMid.ci[1])] },
    midLabel: p[3] < 0 ? "IC50" : "EC50",
    r2: sst === 0 ? 1 : 1 - cost / sst,
    syx: Math.sqrt(mse),
    extrapolated: p[2] < lxMin || p[2] > lxMax,
    excludedNonPositive: excluded,
  };
}

// ---------- using a fit ----------

export function runFits(series: Series[], model: FitModel): FitResult[] {
  if (model === "none") return [];
  return series.map((s) => {
    const r = model === "linear" ? fitLinear(s.points) : fit4PL(s.points);
    return typeof r === "string" ? { name: s.name, ok: false, message: r } : { name: s.name, ok: true, fit: r };
  });
}

/** Series + fits for an XY dataset, based on its saved settings. */
export function analyzeXY(data: DatasetData, chart: ChartSettings) {
  const series = seriesFromColumns(data.columns, chart.yReplicates, chart.yLabel || "Response");
  return { series, fits: chart.type === "xy" ? runFits(series, chart.fitModel) : [] };
}

/** Parse the interpolation box: numbers separated by new lines, commas, spaces or tabs. */
export function parseYList(text: string) {
  return text
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .slice(0, 200);
}

export function predict(fit: Fit, x: number) {
  if (fit.model === "linear") return fit.intercept.value + fit.slope.value * x;
  if (x <= 0) return NaN;
  return f4([fit.bottom.value, fit.top.value, fit.logMid.value, fit.hill.value], Math.log10(x));
}

/** X for a measured Y (standard-curve interpolation). Null when Y is outside what the curve can produce. */
export function interpolateX(fit: Fit, y: number): number | null {
  if (fit.model === "linear") {
    return fit.slope.value === 0 ? null : (y - fit.intercept.value) / fit.slope.value;
  }
  const B = fit.bottom.value;
  const T = fit.top.value;
  const ratio = (T - B) / (y - B) - 1;
  if (!(ratio > 0) || !Number.isFinite(ratio)) return null;
  const lx = fit.logMid.value - Math.log10(ratio) / fit.hill.value;
  const x = Math.pow(10, lx);
  return Number.isFinite(x) ? x : null;
}

/** Sentence for a Methods section or figure legend. */
export function fitSentence(results: FitResult[]) {
  const ok = results.filter((r): r is Extract<FitResult, { ok: true }> => r.ok);
  if (!ok.length) return "";
  const n = (x: number) => Number(x.toPrecision(3)).toString();
  if (ok[0].fit.model === "linear") {
    const parts = ok.map((r) => {
      const f = r.fit as LinearFit;
      return `${r.name}: slope = ${n(f.slope.value)} ± ${n(f.slope.se)} (SE), R² = ${f.r2.toFixed(3)}`;
    });
    return `Data were fit by least-squares linear regression (${parts.join("; ")}).`;
  }
  const parts = ok.map((r) => {
    const f = r.fit as FourPLFit;
    const ci = Number.isFinite(f.mid.ci[0]) ? ` [95% CI ${n(f.mid.ci[0])}–${n(f.mid.ci[1])}]` : "";
    return `${r.name}: ${f.midLabel} = ${n(f.mid.value)}${ci}, Hill slope = ${n(f.hill.value)}`;
  });
  return `Dose–response data were fit with a four-parameter logistic model (log[agonist/inhibitor] vs. response, variable slope) by nonlinear least squares (${parts.join("; ")}).`;
}
