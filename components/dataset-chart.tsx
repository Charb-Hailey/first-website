"use client";

import { columnStats, type ChartSettings, type DatasetData } from "@/lib/datasets";
import * as Plot from "@observablehq/plot";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

export type DatasetChartHandle = { getSvg: () => SVGSVGElement | null };

type Props = { data: DatasetData; chart: ChartSettings };

function buildPlot(data: DatasetData, chart: ChartSettings, width: number) {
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
    const [xCol, ...yCols] = cols;
    if (!xCol || yCols.length === 0) return null;
    const points = yCols.flatMap((col) =>
      col.values.flatMap((y, i) => {
        const x = xCol.values[i];
        return x != null && y != null ? [{ x, y, series: col.name }] : [];
      }),
    );
    if (!points.length) return null;
    points.sort((a, b) => a.x - b.x);
    const single = yCols.length === 1;
    const stroke = single ? chart.color : "series";
    return Plot.plot({
      ...common,
      grid: true,
      x: { label: chart.xLabel || xCol.name },
      y: { label: chart.yLabel || (single ? yCols[0].name : "Y"), zero: chart.yFromZero },
      color: single ? undefined : { legend: true },
      marks: [
        chart.connectLines ? Plot.line(points, { x: "x", y: "y", z: "series", stroke }) : null,
        Plot.dot(points, { x: "x", y: "y", fill: stroke, r: 4 }),
      ],
    });
  }

  // Grouped (column) data: bar chart or dot plot with mean ± error.
  const names = cols.map((c) => c.name);
  const summaries = cols.flatMap((col) => {
    const s = columnStats(col.values);
    if (!s) return [];
    const err = chart.errorBar === "sd" ? s.sd : chart.errorBar === "sem" ? s.sem : 0;
    return [{ group: col.name, mean: s.mean, lo: s.mean - err, hi: s.mean + err }];
  });
  if (!summaries.length) return null;

  const points = cols.flatMap((col) =>
    col.values.flatMap((v) => (v == null ? [] : [{ group: col.name, value: v }])),
  );
  const showErr = chart.errorBar !== "none";

  const pointMark = chart.showPoints
    ? Plot.dot(points, {
        x: "group",
        y: "value",
        r: 3.5,
        fill: chart.type === "bar" ? "currentColor" : chart.color,
        fillOpacity: 0.6,
      })
    : null;

  const marks =
    chart.type === "bar"
      ? [
          Plot.barY(summaries, { x: "group", y: "mean", fill: chart.color, fillOpacity: 0.85 }),
          showErr ? Plot.ruleX(summaries, { x: "group", y1: "lo", y2: "hi", strokeWidth: 1.5 }) : null,
          showErr ? Plot.tickY(summaries, { x: "group", y: "hi", strokeWidth: 1.5, inset: 18 }) : null,
          pointMark,
          Plot.ruleY([0]),
        ]
      : [
          pointMark,
          Plot.tickY(summaries, { x: "group", y: "mean", strokeWidth: 2.5, inset: 8 }),
          showErr ? Plot.ruleX(summaries, { x: "group", y1: "lo", y2: "hi", strokeWidth: 1.5 }) : null,
          showErr ? Plot.tickY(summaries, { x: "group", y: "lo", strokeWidth: 1.5, inset: 18 }) : null,
          showErr ? Plot.tickY(summaries, { x: "group", y: "hi", strokeWidth: 1.5, inset: 18 }) : null,
        ];

  return Plot.plot({
    ...common,
    x: { domain: names, label: chart.xLabel || null, padding: 0.35 },
    y: { label: chart.yLabel || null, grid: true, zero: chart.yFromZero || chart.type === "bar" },
    marks,
  });
}

export const DatasetChart = forwardRef<DatasetChartHandle, Props>(function DatasetChart(
  { data, chart },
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
      const plot = buildPlot(data, chart, width);
      el.replaceChildren();
      plotRef.current = plot;
      if (plot) {
        el.append(plot);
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
  }, [data, chart]);

  return <div ref={containerRef} className="w-full text-foreground" />;
});
