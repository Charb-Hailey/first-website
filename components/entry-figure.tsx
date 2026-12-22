/* Small server-drawn figures for the notebook list: one glance at the data in each entry. */

import type { Blot } from "@/lib/blots";
import { DEFAULT_CHART, columnStats, type Dataset } from "@/lib/datasets";
import { colorMap, fieldValue, plateDims, wellId, type Plate } from "@/lib/plates";

export type EntryFigureData =
  | { kind: "dataset"; name: string; item: Pick<Dataset, "data" | "chart"> }
  | { kind: "plate"; name: string; item: Pick<Plate, "layout"> }
  | { kind: "blot"; name: string; item: Pick<Blot, "data"> }
  | { kind: "image"; name: string; url: string; of: "Western blot" | "Fluorescence" };

export function figureKind(f: EntryFigureData | undefined) {
  if (!f) return "Notes";
  if (f.kind === "image") return f.of;
  return { dataset: "Data table", plate: "Plate map", blot: "Western blot plan" }[f.kind];
}

const W = 360;
const H = 160;
const r1 = (n: number) => Math.round(n * 10) / 10;

export function EntryFigure({ figure }: { figure: EntryFigureData }) {
  if (figure.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
    return <img src={figure.url} alt={figure.name} loading="lazy" className="max-h-72 w-full bg-muted object-contain object-left" />;
  }
  if (figure.kind === "plate") return <PlateThumb item={figure.item} name={figure.name} />;
  if (figure.kind === "blot") return <BlotThumb item={figure.item} name={figure.name} />;
  return <ChartThumb item={figure.item} name={figure.name} />;
}

/** Can this item draw something? Empty tables, plates and plans get no figure. */
export function hasFigure(f: EntryFigureData) {
  if (f.kind === "image") return true;
  if (f.kind === "plate") return Object.keys(f.item.layout.wells).length > 0;
  if (f.kind === "blot") return f.item.data.plan.antibodies.some((a) => a.target.trim()) && f.item.data.plan.lanes.some((l) => !l.ladder && l.sample.trim());
  const { columns } = f.item.data;
  if (f.item.chart.type === "xy") return xyPoints(f.item).length > 1;
  return columns.some((c) => columnStats(c.values));
}

function xyPoints({ data, chart }: Pick<Dataset, "data" | "chart">) {
  const [xCol, ...ys] = data.columns;
  const log = chart.logX || chart.fitModel === "4pl";
  return ys.flatMap((c, s) =>
    c.values.flatMap((y, i) => {
      const x = xCol.values[i];
      if (x === null || x === undefined || y === null || (log && x <= 0)) return [];
      return [{ x: log ? Math.log10(x) : x, y, s: chart.yReplicates ? 0 : s }];
    }),
  );
}

const INKS = ["hsl(var(--data-1))", "hsl(var(--data-3))", "hsl(var(--data-2))", "hsl(var(--data-4))"];

function ChartThumb({ item, name }: { item: Pick<Dataset, "data" | "chart">; name: string }) {
  const base = H - 24;
  const axes = <path d={`M20 6V${base}H${W - 4}`} fill="none" stroke="currentColor" strokeWidth="1.1" />;
  // A color chosen for the graph carries over; the default one becomes the look's own ink.
  const own = item.chart.color === DEFAULT_CHART.color ? INKS[0] : item.chart.color;
  let marks: React.ReactNode;
  if (item.chart.type === "xy") {
    const pts = xyPoints(item);
    const span = (v: number[]) => [Math.min(...v), Math.max(...v)];
    const [x0, x1] = span(pts.map((p) => p.x));
    const [lo, hi] = span(pts.map((p) => p.y));
    const y0 = item.chart.yFromZero ? Math.min(0, lo) : lo;
    const px = (x: number) => r1(34 + ((x - x0) / (x1 - x0 || 1)) * (W - 56));
    const py = (y: number) => r1(base - 6 - ((y - y0) / (hi - y0 || 1)) * (base - 18));
    const series = [...new Set(pts.map((p) => p.s))];
    marks = series.map((s) => {
      const mine = pts.filter((p) => p.s === s);
      const xs = [...new Set(mine.map((p) => p.x))].sort((a, b) => a - b);
      const mean = xs.map((x) => {
        const v = mine.filter((p) => p.x === x);
        return `${px(x)} ${py(v.reduce((t, p) => t + p.y, 0) / v.length)}`;
      });
      const ink = series.length === 1 ? own : INKS[s % INKS.length];
      return (
        <g key={s}>
          {(item.chart.connectLines || item.chart.fitModel !== "none") && <path d={`M${mean.join("L")}`} fill="none" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />}
          {mine.slice(0, 200).map((p, i) => (
            <circle key={i} cx={px(p.x)} cy={py(p.y)} r="3.2" fill={ink} />
          ))}
        </g>
      );
    });
  } else {
    const cols = item.data.columns.flatMap((c) => {
      const st = columnStats(c.values);
      return st ? [{ name: c.name, ...st }] : [];
    }).slice(0, 10);
    const sd = (c: (typeof cols)[number]) => (Number.isFinite(c.sd) ? c.sd : 0);
    const top = Math.max(0, ...cols.map((c) => c.mean + sd(c))) || 1;
    const bottom = Math.min(0, ...cols.map((c) => c.mean - sd(c)));
    const py = (v: number) => r1(base - ((v - bottom) / (top - bottom)) * (base - 12));
    const step = (W - 34) / cols.length;
    const bw = Math.min(38, step * 0.6);
    const chars = Math.max(3, Math.floor(step / 7));
    marks = cols.map((c, i) => {
      const x = r1(24 + step * (i + 0.5));
      return (
        <g key={i}>
          {item.chart.type === "bar" ? (
            <rect x={r1(x - bw / 2)} width={r1(bw)} y={py(Math.max(0, c.mean))} height={r1(Math.abs(py(c.mean) - py(0)))} fill={own} />
          ) : (
            <path d={`M${r1(x - bw / 2)} ${py(c.mean)}h${r1(bw)}`} stroke={own} strokeWidth="2.5" />
          )}
          {sd(c) > 0 && <path d={`M${x} ${py(c.mean - sd(c))}V${py(c.mean + sd(c))}m-5 0h10`} stroke="currentColor" strokeWidth="1.1" fill="none" />}
          <text x={x} y={H - 7} textAnchor="middle" fontSize="12" fill="currentColor">
            {c.name.length > chars ? `${c.name.slice(0, chars - 1)}…` : c.name}
          </text>
        </g>
      );
    });
  }
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Graph: ${name}`}>
      {axes}
      {marks}
    </svg>
  );
}

function PlateThumb({ item: { layout }, name }: { item: Pick<Plate, "layout">; name: string }) {
  const { rows, cols } = plateDims(layout.format);
  const colors = colorMap(layout);
  const cell = Math.min(W / cols, 240 / rows);
  return (
    <svg viewBox={`0 0 ${r1(cols * cell + 12)} ${r1(rows * cell + 12)}`} className="h-auto w-full" style={{ maxHeight: 260 }} preserveAspectRatio="xMinYMin meet" role="img" aria-label={`Plate map: ${name}`}>
      <rect x="1" y="1" width={r1(cols * cell + 10)} height={r1(rows * cell + 10)} rx="6" fill="none" stroke="currentColor" strokeOpacity="0.5" />
      {Array.from({ length: rows * cols }, (_, i) => {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const fill = colors.get(fieldValue(layout.wells[wellId(r, c)], layout.colorBy));
        return <circle key={i} cx={r1(6 + (c + 0.5) * cell)} cy={r1(6 + (r + 0.5) * cell)} r={r1(cell * 0.38)} fill={fill ?? "none"} stroke="currentColor" strokeOpacity="0.3" />;
      })}
    </svg>
  );
}

/** Lanes and targets from the plan. Bands show where to expect signal, not a result. */
function BlotThumb({ item, name }: { item: Pick<Blot, "data">; name: string }) {
  const { plan } = item.data;
  const lanes = plan.lanes.filter((l) => l.ladder || l.sample.trim()).slice(0, 12);
  const targets = plan.antibodies.filter((a) => a.target.trim()).slice(0, 3);
  const lw = 270 / lanes.length;
  const chars = Math.max(2, Math.floor(lw / 6.5));
  return (
    <svg viewBox={`0 0 ${W} ${22 + targets.length * 46}`} className="h-auto w-full" role="img" aria-label={`Planned western blot: ${name}`}>
      {lanes.map((l, i) => {
        const t = l.ladder ? "L" : l.sample.trim();
        return (
          <text key={i} x={r1((i + 0.5) * lw)} y="13" fontSize="11.5" textAnchor="middle" fill="currentColor">
            {t.length > chars ? `${t.slice(0, chars - 1)}…` : t}
          </text>
        );
      })}
      {targets.map((a, r) => (
        <g key={r}>
          <rect x="0.5" y={20.5 + r * 46} width="270" height="38" fill="hsl(var(--muted))" stroke="currentColor" strokeOpacity="0.35" />
          {lanes.map((l, i) =>
            l.ladder ? null : (
              <rect key={i} x={r1(i * lw + lw * 0.14)} y={36 + r * 46} width={r1(lw * 0.72)} height="7" rx="3.5" fill="none" stroke="currentColor" strokeDasharray="3 2" strokeOpacity="0.7" />
            ),
          )}
          <text x="280" y={44 + r * 46} fontSize="13" fill="currentColor">
            {a.target.trim().slice(0, 11)}
          </text>
        </g>
      ))}
    </svg>
  );
}
