"use client";

import { columnStats, type ChartSettings, type DatasetData } from "@/lib/datasets";
import { analyzeXY, predict } from "@/lib/fit";
import type { StatsResult } from "@/lib/stats";
import * as Plot from "@observablehq/plot";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

export type DatasetChartHandle = { getSvg: () => SVGSVGElement | null };

type Props = { data: DatasetData; chart: ChartSettings; stats?: StatsResult };

function buildPlot(data: DatasetData, chart: ChartSettings, width: number, stats?: StatsResult) {
  const cols = data.columns;
  const common = {
    width,
    height: 380,
    marginLeft: 60,
    marginBottom: 50,
    style: { fontSize: "13px", background: "transparent", overflow: "visible" },
    title: chart.title || undefined,
  };

  if (chart.type === "xy") {
    const { series, fits } = analyzeXY(data, chart);
    const logX = chart.logX || chart.fitModel === "4pl";
    const all = series.flatMap((s) => s.points.map((p) => ({ ...p, series: s.name })));
    const points = logX ? all.filter((p) => p.x > 0) : all;
    if (!points.length) return null;
    points.sort((a, b) => a.x - b.x);
    const single = series.length === 1;
    const stroke = single ? chart.color : "series";

    // Replicates: mean ± SD at each X, plus faint individual points.
    const means = series.flatMap((s) => {
      const byX = new Map<number, number[]>();
      for (const p of s.points) if (!logX || p.x > 0) byX.set(p.x, [...(byX.get(p.x) ?? []), p.y]);
      return [...byX].map(([x, ys]) => {
        const st = columnStats(ys)!;
        return { x, y: st.mean, lo: st.mean - st.sd, hi: st.mean + st.sd, series: s.name };
      });
    });
    means.sort((a, b) => a.x - b.x);
    const reps = chart.yReplicates;

    // Fitted curves, sampled smoothly across the X range.
    const xs = points.map((p) => p.x);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const curve = fits.flatMap((r) => {
      if (!r.ok) return [];
      return Array.from({ length: 200 }, (_, i) => {
        const t = i / 199;
        const x = logX ? Math.pow(10, Math.log10(xMin) + t * (Math.log10(xMax) - Math.log10(xMin))) : xMin + t * (xMax - xMin);
        return { x, y: predict(r.fit, x), series: r.name };
      }).filter((p) => Number.isFinite(p.y));
    });
    const hasCurve = curve.length > 0;
    const lineData = reps ? means : points;

    return Plot.plot({
      ...common,
      grid: true,
      x: { label: chart.xLabel || data.columns[0]?.name, type: logX ? "log" : "linear", ...(logX ? { tickFormat: "~g" } : {}) },
      y: { label: chart.yLabel || (single ? series[0].name : "Y"), zero: chart.yFromZero },
      color: single ? undefined : { legend: true },
      marks: [
        chart.connectLines && !hasCurve ? Plot.line(lineData, { x: "x", y: "y", z: "series", stroke }) : null,
        hasCurve ? Plot.line(curve, { x: "x", y: "y", z: "series", stroke, strokeWidth: 2 }) : null,
        reps ? Plot.dot(points, { x: "x", y: "y", fill: stroke, r: 2.5, fillOpacity: 0.35 }) : null,
        reps ? Plot.ruleX(means, { x: "x", y1: "lo", y2: "hi", stroke, strokeWidth: 1.5 }) : null,
        Plot.dot(reps ? means : points, { x: "x", y: "y", fill: stroke, r: 4 }),
      ],
    });
  }

  // Grouped (column) data: bar chart or dot plot with mean ± error.
  // Groups sit at x = 0, 1, 2… so points can be spread out and brackets drawn between groups.
  const names = cols.map((c) => c.name);
  const summaries = cols.flatMap((col, i) => {
    const s = columnStats(col.values);
    if (!s) return [];
    const err = chart.errorBar === "sd" ? s.sd : chart.errorBar === "sem" ? s.sem : 0;
    return [{ x: i, mean: s.mean, lo: s.mean - err, hi: s.mean + err }];
  });
  if (!summaries.length) return null;

  // Spread points sideways (evenly, not randomly) so overlapping values stay visible.
  const points = cols.flatMap((col, i) => {
    const vals = col.values.filter((v): v is number => v !== null);
    const spread = vals.length > 1 ? 0.18 : 0;
    return vals.map((v, r) => ({ x: i + (((r * 0.618034) % 1) * 2 - 1) * spread, value: v }));
  });
  const showErr = chart.errorBar !== "none";
  const isBar = chart.type === "bar";

  const values = [...summaries.flatMap((s) => [s.mean, s.hi, s.lo]), ...(chart.showPoints ? points.map((p) => p.value) : [])];
  const dataMax = Math.max(...values, isBar ? 0 : -Infinity);
  const dataMin = Math.min(...values, isBar || chart.yFromZero ? 0 : Infinity);
  const range = dataMax - dataMin || Math.abs(dataMax) || 1;

  // Significance brackets, stacked so they never overlap.
  type Bracket = { a: number; b: number; level: number; label: string };
  const brackets: Bracket[] = [];
  if (chart.showStars && stats?.ok) {
    const comps = stats.comparisons.length === 1 ? stats.comparisons : stats.comparisons.filter((c) => c.stars !== "ns");
    const sorted = [...comps].sort((p, q) => Math.abs(p.b - p.a) - Math.abs(q.b - q.a));
    for (const c of sorted) {
      const lo = Math.min(c.a, c.b);
      const hi = Math.max(c.a, c.b);
      let level = 0;
      while (brackets.some((br) => br.level === level && !(hi < Math.min(br.a, br.b) || lo > Math.max(br.a, br.b)))) {
        level++;
      }
      brackets.push({ a: lo, b: hi, level, label: c.stars });
    }
  }
  const step = range * 0.1;
  const tick = step * 0.25;
  const levels = brackets.length ? Math.max(...brackets.map((b) => b.level)) + 1 : 0;
  const bracketY = (level: number) => dataMax + step * (level + 0.7);
  const bracketLines = brackets.flatMap((br, id) => {
    const y = bracketY(br.level);
    return [
      { id, x: br.a, y: y - tick },
      { id, x: br.a, y },
      { id, x: br.b, y },
      { id, x: br.b, y: y - tick },
    ];
  });
  const bracketLabels = brackets.map((br) => ({ x: (br.a + br.b) / 2, y: bracketY(br.level), label: br.label }));

  const pointMark = chart.showPoints
    ? Plot.dot(points, { x: "x", y: "value", r: 3.5, fill: isBar ? "currentColor" : chart.color, fillOpacity: 0.6 })
    : null;

  const marks = isBar
    ? [
        Plot.rectY(summaries, {
          x1: (d: { x: number }) => d.x - 0.32,
          x2: (d: { x: number }) => d.x + 0.32,
          y: "mean",
          fill: chart.color,
          fillOpacity: 0.85,
        }),
        showErr ? Plot.ruleX(summaries, { x: "x", y1: "mean", y2: "hi", strokeWidth: 1.5 }) : null,
        showErr
          ? Plot.ruleY(summaries, { x1: (d: { x: number }) => d.x - 0.1, x2: (d: { x: number }) => d.x + 0.1, y: "hi", strokeWidth: 1.5 })
          : null,
        pointMark,
        Plot.ruleY([0]),
      ]
    : [
        pointMark,
        Plot.ruleY(summaries, { x1: (d: { x: number }) => d.x - 0.25, x2: (d: { x: number }) => d.x + 0.25, y: "mean", strokeWidth: 2.5 }),
        showErr ? Plot.ruleX(summaries, { x: "x", y1: "lo", y2: "hi", strokeWidth: 1.5 }) : null,
        showErr
          ? Plot.ruleY(summaries, { x1: (d: { x: number }) => d.x - 0.1, x2: (d: { x: number }) => d.x + 0.1, y: "lo", strokeWidth: 1.5 })
          : null,
        showErr
          ? Plot.ruleY(summaries, { x1: (d: { x: number }) => d.x - 0.1, x2: (d: { x: number }) => d.x + 0.1, y: "hi", strokeWidth: 1.5 })
          : null,
      ];

  if (brackets.length) {
    marks.push(
      Plot.line(bracketLines, { x: "x", y: "y", z: "id", strokeWidth: 1.2 }),
      Plot.text(bracketLabels, {
        x: "x",
        y: "y",
        text: "label",
        dy: -8,
        fontSize: 13,
        fontWeight: 600,
      }),
    );
  }

  const zeroBased = isBar || chart.yFromZero;
  const yLow = zeroBased ? Math.min(0, dataMin) : dataMin - range * 0.05;
  const yHigh = levels ? bracketY(levels - 1) + step * 0.9 : undefined;

  return Plot.plot({
    ...common,
    x: {
      domain: [-0.6, cols.length - 0.4],
      ticks: names.map((_, i) => i),
      tickFormat: (i: number) => names[i] ?? "",
      tickSize: 0,
      label: chart.xLabel || null,
    },
    y: {
      label: chart.yLabel || null,
      grid: true,
      ...(yHigh !== undefined ? { domain: [yLow, yHigh] } : { zero: zeroBased }),
    },
    marks,
  });
}

// Tag each data mark with its own color so dark field can make it glow (see .chart-emit in globals.css).
function markGlow(root: Element) {
  root
    .querySelectorAll('g[aria-label="rect"] rect, g[aria-label="bar"] rect, g[aria-label="dot"] circle, g[aria-label="line"] path')
    .forEach((node) => {
      const s = getComputedStyle(node);
      const c = s.fill && s.fill !== "none" ? s.fill : s.stroke;
      if (c && c !== "none" && !c.startsWith("url")) (node as SVGElement).style.setProperty("--glow", c);
    });
}

export const DatasetChart = forwardRef<DatasetChartHandle, Props>(function DatasetChart(
  { data, chart, stats },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<(Element & { scale?: Plot.Plot["scale"] }) | null>(null);

  // Build one standalone SVG (title + legend + chart) for downloading.
  useImperativeHandle(ref, () => ({
    getSvg: () => {
      const root = plotRef.current;
      if (!root) return null;
      const main = (root.tagName.toLowerCase() === "svg" ? root : root.querySelector("svg[class^='plot-']")) as
        | SVGSVGElement
        | null;
      if (!main) return null;

      const NS = "http://www.w3.org/2000/svg";
      const width = Number(main.getAttribute("width")) || 640;
      const height = Number(main.getAttribute("height")) || 380;
      const colorScale = root.scale?.("color");
      const domain = colorScale?.domain ? Array.from(colorScale.domain) : [];
      const range = colorScale?.range ? Array.from(colorScale.range) : [];
      const legend = range.length
        ? domain.map((name, i) => ({ name: String(name), color: String(range[i % range.length]) }))
        : [];
      const titleH = chart.title ? 32 : 0;
      const legendH = legend.length ? 24 : 0;
      const top = titleH + legendH;

      const out = document.createElementNS(NS, "svg");
      out.setAttribute("xmlns", NS);
      out.setAttribute("width", String(width));
      out.setAttribute("height", String(height + top));
      out.setAttribute("viewBox", `0 0 ${width} ${height + top}`);
      out.setAttribute("font-family", "system-ui, sans-serif");

      const bg = document.createElementNS(NS, "rect");
      bg.setAttribute("width", "100%");
      bg.setAttribute("height", "100%");
      bg.setAttribute("fill", "#fff");
      out.append(bg);

      if (chart.title) {
        const t = document.createElementNS(NS, "text");
        t.setAttribute("x", String(width / 2));
        t.setAttribute("y", "22");
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("font-size", "16");
        t.setAttribute("font-weight", "600");
        t.setAttribute("fill", "#111");
        t.textContent = chart.title;
        out.append(t);
      }

      let x = 60;
      for (const item of legend) {
        const sw = document.createElementNS(NS, "rect");
        sw.setAttribute("x", String(x));
        sw.setAttribute("y", String(titleH + 6));
        sw.setAttribute("width", "12");
        sw.setAttribute("height", "12");
        sw.setAttribute("fill", item.color);
        const label = document.createElementNS(NS, "text");
        label.setAttribute("x", String(x + 17));
        label.setAttribute("y", String(titleH + 16));
        label.setAttribute("font-size", "12");
        label.setAttribute("fill", "#111");
        label.textContent = item.name;
        out.append(sw, label);
        x += 30 + item.name.length * 7;
      }

      const body = main.cloneNode(true) as SVGSVGElement;
      body.setAttribute("x", "0");
      body.setAttribute("y", String(top));
      body.style.color = "#111";
      body.style.background = "transparent";
      out.append(body);
      return out;
    },
  }));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const render = () => {
      const width = Math.max(320, Math.min(el.clientWidth || 640, 900));
      const plot = buildPlot(data, chart, width, stats);
      el.replaceChildren();
      plotRef.current = plot;
      if (plot) {
        el.append(plot);
        markGlow(plot);
      } else {
        const p = document.createElement("p");
        p.className = "text-sm text-foreground/50 py-16 text-center";
        p.textContent =
          chart.type === "xy"
            ? "Enter X values in the first column and Y values in the next column(s) to see the graph."
            : "Enter some numbers in the table to see the graph.";
        el.append(p);
      }
    };
    render();
    const observer = new ResizeObserver(render);
    observer.observe(el);
    return () => observer.disconnect();
  }, [data, chart, stats]);

  return <div ref={containerRef} className="chart-emit w-full text-foreground" />;
});
