"use client";

import { deletePlate, savePlate } from "@/app/notebook/plate-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseNumber } from "@/lib/datasets";
import {
  colorMap,
  FIELD_LABEL,
  fieldsFor,
  fieldValue,
  formatConc,
  groupWells,
  isEmptyWell,
  layoutCsv,
  normalizeLayout,
  parseWellId,
  PLATE_FORMATS,
  plateDims,
  PURPOSE_LABEL,
  ROLE_LABEL,
  ROLE_SHORT,
  ROLES,
  ROW_LETTERS,
  wellId,
  wellRanges,
  type Plate,
  type PlateFormat,
  type PlateLayout,
  type PlatePurpose,
  type Well,
  type WellField,
  type WellRole,
} from "@/lib/plates";
import { QpcrPanel } from "@/components/qpcr-panel";
import { DosePanel } from "@/components/dose-panel";
import { forwardRef, useMemo, useRef, useState, useTransition } from "react";

const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

const M = 26; // space for row letters / column numbers

function cellSize(format: PlateFormat) {
  return format === 384 ? 26 : format === 96 ? 46 : 60;
}

/** Pick black or white text for a fill color. */
function textOn(color: string) {
  const hsl = /hsl\(\s*[\d.]+\s+[\d.]+%\s+([\d.]+)%/.exec(color);
  if (hsl) return Number(hsl[1]) > 60 ? "#111" : "#fff";
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return "#fff";
  const n = parseInt(m[1], 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 160 ? "#111" : "#fff";
}

function wellLabel(w: Well | undefined, layout: PlateLayout, maxChars: number) {
  if (!w || isEmptyWell(w)) return "";
  const v = fieldValue(w, layout.colorBy);
  const role = w.role && layout.colorBy !== "role" ? ROLE_SHORT[w.role] : "";
  const text = v || role;
  return text.length > maxChars ? text.slice(0, maxChars - 1) + "…" : text;
}

function wellTitle(id: string, w: Well | undefined, unit: string) {
  if (!w || isEmptyWell(w)) return `${id}: empty`;
  const parts = [
    w.sample && `Sample: ${w.sample}`,
    w.treatment && `Treatment: ${w.treatment}`,
    w.target && `Target: ${w.target}`,
    w.conc !== undefined && `Conc: ${formatConc(w.conc)}${unit ? ` ${unit}` : ""}`,
    `Type: ${ROLE_LABEL[w.role ?? "sample"]}`,
  ].filter(Boolean);
  return `${id} — ${parts.join(" · ")}`;
}

// ---------- the plate drawing (shared by editor and read-only view) ----------

type PlateSvgProps = {
  layout: PlateLayout;
  show?: "labels" | "values";
  selected?: Set<string>;
  onPointerDown?: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerMove?: (e: React.PointerEvent<SVGSVGElement>) => void;
  onPointerUp?: (e: React.PointerEvent<SVGSVGElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<SVGSVGElement>) => void;
};

const PlateSvg = forwardRef<SVGSVGElement, PlateSvgProps>(function PlateSvg(
  { layout, show = "labels", selected, onPointerDown, onPointerMove, onPointerUp, onKeyDown },
  ref,
) {
  const excluded = new Set(layout.excluded);
  const { rows, cols } = plateDims(layout.format);
  const cell = cellSize(layout.format);
  const colors = colorMap(layout);
  const maxChars = layout.format === 384 ? 0 : layout.format === 96 ? 6 : 9;
  const plateW = M + cols * cell;
  const plateH = M + rows * cell;

  // Legend below the plate, wrapped to the plate width.
  const counts = new Map<string, number>();
  for (const w of Object.values(layout.wells)) {
    const v = fieldValue(w, layout.colorBy);
    if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  const unit = layout.colorBy === "conc" && layout.concUnit ? ` ${layout.concUnit}` : "";
  const items = [...colors].map(([v, color]) => ({ label: `${v}${unit} (${counts.get(v)})`, color }));
  const legend: { x: number; y: number; label: string; color: string }[] = [];
  let lx = M;
  let ly = plateH + 22;
  for (const it of items) {
    const w = 22 + it.label.length * 6.6;
    if (lx + w > plateW && lx > M) {
      lx = M;
      ly += 20;
    }
    legend.push({ x: lx, y: ly, ...it });
    lx += w + 8;
  }

  // Illustrated plate (BioRender-style): a molded plastic body with a chamfered A1 corner,
  // recessed wells, and glossy liquid. Colors come from CSS variables so it follows the look,
  // with light-plastic fallbacks for exported SVGs.
  const W = plateW + 10;
  const H = plateH + 10;
  const ch = Math.min(22, cell * 0.5); // chamfer at the A1 corner
  const body = `M ${2 + ch} 2 H ${W - 12} Q ${W - 2} 2 ${W - 2} 12 V ${H - 12} Q ${W - 2} ${H - 2} ${W - 12} ${H - 2} H 12 Q 2 ${H - 2} 2 ${H - 12} V ${2 + ch} Z`;
  const rimR = cell * 0.45;
  const liqR = cell * (layout.format === 384 ? 0.4 : 0.37);
  const small = layout.format === 384;
  const ink = "var(--plate-ink, #1f2937)";
  const legendTop = H + 8;

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${W + 4} ${items.length ? legendTop + (ly - plateH) + 4 : H + 6}`}
      width={W + 4}
      className="h-auto max-w-full select-none text-foreground outline-none"
      style={{ touchAction: onPointerDown ? "none" : undefined, fontFamily: "system-ui, sans-serif" }}
      tabIndex={onPointerDown ? 0 : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onKeyDown={onKeyDown}
      role={onPointerDown ? "grid" : "img"}
      aria-label={`${layout.format}-well plate map`}
    >
      <defs>
        <linearGradient id="plate-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--plate-hi, #fbfcfd)" }} />
          <stop offset="1" style={{ stopColor: "var(--plate-lo, #e2e6eb)" }} />
        </linearGradient>
        <radialGradient id="plate-rim" cx="0.5" cy="0.42" r="0.62">
          <stop offset="0.62" style={{ stopColor: "var(--plate-floor, #f3f5f7)" }} />
          <stop offset="0.86" style={{ stopColor: "var(--plate-rim, #c3cad3)" }} />
          <stop offset="1" style={{ stopColor: "var(--plate-rim-edge, #e9edf1)" }} />
        </radialGradient>
        <radialGradient id="plate-liquid" cx="0.36" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.85" stopColor="#000" stopOpacity="0.18" />
          <stop offset="1" stopColor="#000" stopOpacity="0.32" />
        </radialGradient>
        <filter id="plate-shadow" x="-10%" y="-10%" width="120%" height="130%">
          <feDropShadow dx="0" dy="3" stdDeviation="4" floodColor="#000" floodOpacity="0.18" />
        </filter>
      </defs>

      {/* Plastic body: skirt underneath, then the top face with a chamfered A1 corner. */}
      <path d={body} transform="translate(0 4)" style={{ fill: "var(--plate-skirt, #c4cbd4)" }} filter="url(#plate-shadow)" />
      <path d={body} fill="url(#plate-body)" style={{ stroke: "var(--plate-edge, #cdd3da)" }} strokeWidth={1} />
      <rect x={M - 6} y={M - 6} width={cols * cell + 12} height={rows * cell + 12} rx={small ? 4 : 7} style={{ fill: "var(--plate-deck, #edf0f3)", stroke: "var(--plate-edge, #cdd3da)" }} />

      {Array.from({ length: cols }, (_, c) => (
        <text key={`c${c}`} x={M + c * cell + cell / 2} y={M - 10} textAnchor="middle" fontSize={small ? 8 : 10} fontWeight={600} style={{ fill: "var(--plate-label, #7b8594)" }}>
          {c + 1}
        </text>
      ))}
      {Array.from({ length: rows }, (_, r) => (
        <text key={`r${r}`} x={M / 2 - 1} y={M + r * cell + cell / 2 + 3.5} textAnchor="middle" fontSize={small ? 8 : 10} fontWeight={600} style={{ fill: "var(--plate-label, #7b8594)" }}>
          {ROW_LETTERS[r]}
        </text>
      ))}

      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => {
          const id = wellId(r, c);
          const w = layout.wells[id];
          const v = fieldValue(w, layout.colorBy);
          const fill = v ? colors.get(v)! : w && !isEmptyWell(w) ? "#cbd5e1" : "none";
          const cx = M + c * cell + cell / 2;
          const cy = M + r * cell + cell / 2;
          const v0 = layout.values[id];
          const label =
            show === "values"
              ? v0 === undefined
                ? ""
                : v0 === null
                  ? layout.purpose === "qpcr"
                    ? "Und"
                    : "–"
                  : layout.purpose === "qpcr"
                    ? v0.toFixed(layout.format === 384 ? 0 : 1)
                    : String(Number(v0.toPrecision(layout.format === 384 ? 2 : 3)))
              : maxChars
                ? wellLabel(w, layout, maxChars)
                : "";
          const isSel = selected?.has(id);
          const isEx = excluded.has(id);
          const filled = fill !== "none";
          return (
            <g key={id} opacity={isEx ? 0.35 : 1}>
              <title>
                {`${wellTitle(id, w, layout.concUnit)}${v0 !== undefined ? layout.purpose === "qpcr" ? ` · Ct ${v0 === null ? "Undetermined" : v0}` : ` · Value ${v0 === null ? "none" : v0}` : ""}${isEx ? " · excluded" : ""}`}
              </title>
              {/* the recessed well */}
              <circle cx={cx} cy={cy} r={rimR} fill="url(#plate-rim)" style={{ stroke: "var(--plate-edge, #cdd3da)" }} strokeWidth={0.6} />
              {filled && (
                <>
                  <circle cx={cx} cy={cy + liqR * 0.04} r={liqR} fill={fill} />
                  <circle cx={cx} cy={cy + liqR * 0.04} r={liqR} fill="url(#plate-liquid)" />
                  {!small && <circle cx={cx} cy={cy + liqR * 0.04} r={liqR - 0.6} fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={1} />}
                  {!small && <ellipse cx={cx - liqR * 0.38} cy={cy - liqR * 0.42} rx={liqR * 0.26} ry={liqR * 0.13} transform={`rotate(-35 ${cx - liqR * 0.38} ${cy - liqR * 0.42})`} fill="#fff" fillOpacity={0.6} />}
                </>
              )}
              {w?.role && (
                <circle cx={cx} cy={cy} r={rimR + 1.5} fill="none" style={{ stroke: ink }} strokeOpacity={0.75} strokeWidth={1.4} strokeDasharray="3 2" />
              )}
              {isEx && <line x1={cx - cell * 0.3} y1={cy + cell * 0.3} x2={cx + cell * 0.3} y2={cy - cell * 0.3} style={{ stroke: ink }} strokeWidth={1.5} />}
              {label && (
                <text
                  x={cx}
                  y={cy + 3.5}
                  textAnchor="middle"
                  fontSize={layout.format === 384 ? 8 : layout.format === 96 ? 9.5 : 11}
                  fontWeight={600}
                  style={{ fill: filled ? textOn(fill) : ink }}
                >
                  {label}
                </text>
              )}
              {isSel && (
                <rect
                  data-sel=""
                  x={cx - cell / 2 + 1}
                  y={cy - cell / 2 + 1}
                  width={cell - 2}
                  height={cell - 2}
                  rx={4}
                  fill="#3b82f6"
                  fillOpacity={0.18}
                  stroke="#3b82f6"
                  strokeWidth={1.5}
                />
              )}
            </g>
          );
        }),
      )}
      {legend.map((it) => (
        <g key={it.label} transform={`translate(0 ${legendTop - plateH - 22 + 10})`}>
          <circle cx={it.x + 6} cy={it.y - 4} r={6.5} fill={it.color} />
          <circle cx={it.x + 6} cy={it.y - 4} r={6.5} fill="url(#plate-liquid)" />
          <text x={it.x + 17} y={it.y} fontSize={11} fill="currentColor">
            {it.label}
          </text>
        </g>
      ))}
    </svg>
  );
});

// ---------- downloads ----------

function download(name: string, ext: string, type: string, content: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name.replace(/[^\w\- ]+/g, "").trim() || "plate"}.${ext}`;
  a.click();
  URL.revokeObjectURL(url);
}

function svgString(svg: SVGSVGElement) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.querySelectorAll("[data-sel]").forEach((n) => n.remove());
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.style.color = "#111";
  clone.style.background = "#fff";
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("width", "100%");
  bg.setAttribute("height", "100%");
  bg.setAttribute("fill", "#fff");
  clone.insertBefore(bg, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

// ---------- replicate groups table ----------

function GroupTable({
  layout,
  onPick,
}: {
  layout: PlateLayout;
  onPick?: (ids: string[]) => void;
}) {
  const groups = groupWells(layout);
  const fields = fieldsFor(layout.purpose).filter((f) => f !== "role");
  if (!groups.length) return null;
  return (
    <div className="overflow-x-auto">
      <table className="text-xs tabular-nums">
        <thead>
          <tr className="text-foreground/50">
            {fields.map((f) => (
              <th key={f} className="pr-4 text-left font-normal">
                {FIELD_LABEL[f]}
                {f === "conc" && layout.concUnit ? ` (${layout.concUnit})` : ""}
              </th>
            ))}
            <th className="pr-4 text-left font-normal">Type</th>
            <th className="pr-4 text-right font-normal">n</th>
            <th className="text-left font-normal">Wells</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <tr
              key={g.ids[0]}
              className={`border-t ${onPick ? "cursor-pointer hover:bg-accent" : ""}`}
              onClick={onPick ? () => onPick(g.ids) : undefined}
              title={onPick ? "Click to select these wells" : undefined}
            >
              {fields.map((f) => (
                <td key={f} className="py-1 pr-4">
                  {fieldValue(g.well, f) || <span className="text-foreground/30">–</span>}
                </td>
              ))}
              <td className="py-1 pr-4">{ROLE_LABEL[g.well.role ?? "sample"]}</td>
              <td className="py-1 pr-4 text-right">{g.ids.length}</td>
              <td className="py-1">{wellRanges(g.ids)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- editor ----------

type Drag = { mode: "cell" | "row" | "col"; r0: number; c0: number; base: Set<string> };

export function PlateEditor({ plate }: { plate: Plate }) {
  const [name, setName] = useState(plate.name);
  const [layout, setLayout] = useState<PlateLayout>(plate.layout);
  const [history, setHistory] = useState<PlateLayout[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [show, setShow] = useState<"labels" | "values">("labels");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ ok?: string; error?: string }>({});
  const [saving, startSaving] = useTransition();
  const [deleting, startDeleting] = useTransition();
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const anchor = useRef<[number, number] | null>(null);

  const { rows, cols } = plateDims(layout.format);
  const cell = cellSize(layout.format);
  const fields = fieldsFor(layout.purpose);
  const selIds = useMemo(() => [...selected].filter((id) => parseWellId(id)), [selected]);

  function change(next: PlateLayout) {
    setHistory((h) => [...h.slice(-99), layout]);
    setLayout(next);
    setDirty(true);
    setStatus({});
  }

  function undo() {
    const prev = history.at(-1);
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setLayout(prev);
    setDirty(true);
  }

  function updateWells(ids: string[], fn: (w: Well) => Well) {
    const wells = { ...layout.wells };
    for (const id of ids) {
      const next = fn({ ...(wells[id] ?? {}) });
      if (isEmptyWell(next)) delete wells[id];
      else wells[id] = next;
    }
    change({ ...layout, wells });
  }

  function setField(field: WellField, raw: string) {
    updateWells(selIds, (w) => {
      if (field === "conc") {
        const n = parseNumber(raw);
        if (n === null) delete w.conc;
        else w.conc = n;
      } else if (field === "role") {
        if (raw === "sample") delete w.role;
        else w.role = raw as WellRole;
      } else {
        const v = raw.slice(0, 100);
        if (v.trim()) w[field] = v;
        else delete w[field];
      }
      return w;
    });
  }

  // ----- selection with mouse / touch -----
  function hit(e: React.PointerEvent<SVGSVGElement>) {
    const svg = e.currentTarget;
    const box = svg.getBoundingClientRect();
    const scale = svg.viewBox.baseVal.width / box.width;
    const x = (e.clientX - box.left) * scale;
    const y = (e.clientY - box.top) * scale;
    const c = Math.floor((x - M) / cell);
    const r = Math.floor((y - M) / cell);
    return { r, c, inRows: r >= 0 && r < rows, inCols: c >= 0 && c < cols, x, y };
  }

  function rect(d: Drag, r1: number, c1: number) {
    const out = new Set(d.base);
    const rr = [Math.min(d.r0, r1), Math.max(d.r0, r1)];
    const cc = [Math.min(d.c0, c1), Math.max(d.c0, c1)];
    if (d.mode === "row") [cc[0], cc[1]] = [0, cols - 1];
    if (d.mode === "col") [rr[0], rr[1]] = [0, rows - 1];
    for (let r = rr[0]; r <= rr[1]; r++) for (let c = cc[0]; c <= cc[1]; c++) out.add(wellId(r, c));
    return out;
  }

  function onPointerDown(e: React.PointerEvent<SVGSVGElement>) {
    const h = hit(e);
    const additive = e.metaKey || e.ctrlKey;
    const clamp = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
    let mode: Drag["mode"];
    if (h.inRows && h.inCols) mode = "cell";
    else if (h.inRows && h.x < M) mode = "row";
    else if (h.inCols && h.y < M) mode = "col";
    else if (h.x < M && h.y < M) {
      // corner: select all / none
      setSelected(selected.size === rows * cols ? new Set() : rect({ mode: "row", r0: 0, c0: 0, base: new Set() }, rows - 1, 0));
      return;
    } else {
      if (!additive) setSelected(new Set());
      return;
    }
    const r = clamp(h.r, rows);
    const c = clamp(h.c, cols);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.shiftKey && anchor.current && mode === "cell") {
      const d: Drag = { mode, r0: anchor.current[0], c0: anchor.current[1], base: additive ? new Set(selected) : new Set() };
      drag.current = d;
      setSelected(rect(d, r, c));
      return;
    }
    const d: Drag = { mode, r0: r, c0: c, base: additive ? new Set(selected) : new Set() };
    drag.current = d;
    anchor.current = [r, c];
    setSelected(rect(d, r, c));
  }

  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const d = drag.current;
    if (!d) return;
    const h = hit(e);
    const r = Math.max(0, Math.min(rows - 1, h.r));
    const c = Math.max(0, Math.min(cols - 1, h.c));
    setSelected(rect(d, r, c));
  }

  function onKeyDown(e: React.KeyboardEvent<SVGSVGElement>) {
    if ((e.key === "Delete" || e.key === "Backspace") && selIds.length) {
      e.preventDefault();
      updateWells(selIds, () => ({}));
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setSelected(rect({ mode: "row", r0: 0, c0: 0, base: new Set() }, rows - 1, 0));
    } else if (e.key === "Escape") {
      setSelected(new Set());
    }
  }

  // Value shared by every selected well (or "mixed").
  function common(field: WellField): { value: string; mixed: boolean } {
    const vals = new Set(
      selIds.map((id) => {
        const w = layout.wells[id];
        if (field === "role") return w && !isEmptyWell(w) ? (w.role ?? "sample") : "";
        if (field === "conc") return w?.conc === undefined ? "" : String(w.conc);
        return w?.[field] ?? "";
      }),
    );
    return vals.size === 1 ? { value: [...vals][0], mixed: false } : { value: "", mixed: true };
  }

  const suggestions = useMemo(() => {
    const out: Partial<Record<WellField, string[]>> = {};
    for (const f of ["sample", "treatment", "target"] as const) {
      out[f] = [...new Set(Object.values(layout.wells).map((w) => w[f]).filter((v): v is string => !!v))];
    }
    return out;
  }, [layout.wells]);

  // ----- serial dilution -----
  const [dil, setDil] = useState({ start: "", factor: "3", dir: "right", zeroLast: false });
  function applyDilution() {
    const start = parseNumber(dil.start);
    const factor = parseNumber(dil.factor);
    if (start === null || factor === null || factor <= 0 || !selIds.length) return;
    const rcs = selIds.map((id) => parseWellId(id)!);
    const minR = Math.min(...rcs.map((p) => p[0]));
    const maxR = Math.max(...rcs.map((p) => p[0]));
    const minC = Math.min(...rcs.map((p) => p[1]));
    const maxC = Math.max(...rcs.map((p) => p[1]));
    const stepOf = ([r, c]: [number, number]) =>
      dil.dir === "right" ? c - minC : dil.dir === "left" ? maxC - c : dil.dir === "down" ? r - minR : maxR - r;
    const last = Math.max(...rcs.map(stepOf));
    const wells = { ...layout.wells };
    selIds.forEach((id, i) => {
      const step = stepOf(rcs[i]);
      const conc = dil.zeroLast && step === last ? 0 : start / Math.pow(factor, step);
      wells[id] = { ...(wells[id] ?? {}), conc: Number(conc.toPrecision(6)) };
    });
    change({ ...layout, wells });
  }

  function setFormat(format: PlateFormat) {
    const next = normalizeLayout({ ...layout, format });
    const lost = Object.keys(layout.wells).length - Object.keys(next.wells).length;
    if (lost > 0 && !confirm(`${lost} labeled well(s) don't fit on a ${format}-well plate and will be removed. Continue?`)) return;
    setSelected(new Set());
    change(next);
  }

  function save() {
    startSaving(async () => {
      const res = await savePlate(plate.id, { name, layout });
      if (res.error) setStatus({ error: res.error });
      else {
        setDirty(false);
        setStatus({ ok: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` });
      }
    });
  }

  function remove() {
    if (!confirm(`Delete plate map "${name}"? This can't be undone.`)) return;
    startDeleting(() => deletePlate(plate.id, plate.entry_id));
  }

  const labeled = Object.keys(layout.wells).length;

  return (
    <section className="flex flex-col gap-5 glass rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setDirty(true);
            setStatus({});
          }}
          maxLength={200}
          className="max-w-sm font-semibold"
          aria-label="Plate name"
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

      <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Plate</span>
          <select className={selectClass} value={layout.format} onChange={(e) => setFormat(Number(e.target.value) as PlateFormat)}>
            {PLATE_FORMATS.map((f) => (
              <option key={f} value={f}>
                {f}-well
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Used for</span>
          <select
            className={selectClass}
            value={layout.purpose}
            onChange={(e) => {
              const purpose = e.target.value as PlatePurpose;
              const colorBy = fieldsFor(purpose).includes(layout.colorBy) ? layout.colorBy : "sample";
              change({ ...layout, purpose, colorBy });
            }}
          >
            {(Object.keys(PURPOSE_LABEL) as PlatePurpose[]).map((p) => (
              <option key={p} value={p}>
                {PURPOSE_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Color wells by</span>
          <select
            className={selectClass}
            value={layout.colorBy}
            onChange={(e) => change({ ...layout, colorBy: e.target.value as WellField })}
          >
            {fields.map((f) => (
              <option key={f} value={f}>
                {FIELD_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
        {fields.includes("conc") && (
          <label className="flex flex-col gap-1">
            <span className="text-xs text-foreground/60">Concentration unit</span>
            <Input
              value={layout.concUnit}
              onChange={(e) => change({ ...layout, concUnit: e.target.value.slice(0, 20) })}
              placeholder="e.g. nM, µg/mL"
            />
          </label>
        )}
      </div>

      <p className="text-xs text-foreground/50">
        Dashed outlines mark standards, controls, NTCs and blanks. Drag across wells to select them (or click a row letter / column number). Hold ⌘/Ctrl to add to the
        selection, Shift-click to select a block. Then label them on the right. Delete clears, ⌘/Ctrl+Z undoes.
      </p>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <div className="min-w-0 overflow-x-auto">
          {Object.keys(layout.values).length > 0 && (
            <div className="mb-2 flex items-center gap-1 text-xs">
              <span className="mr-1 text-foreground/60">Show on wells:</span>
              {(["labels", "values"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setShow(m)}
                  className={`rounded-md border px-2 py-0.5 ${show === m ? "bg-foreground text-background" : "hover:bg-accent"}`}
                >
                  {m === "labels" ? "Labels" : layout.purpose === "qpcr" ? "Ct values" : "Values"}
                </button>
              ))}
            </div>
          )}
          <PlateSvg
            ref={svgRef}
            layout={layout}
            show={show}
            selected={selected}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={() => (drag.current = null)}
            onKeyDown={onKeyDown}
          />
        </div>

        <div className="flex w-full flex-col gap-3 rounded-lg border p-3 text-sm lg:w-72 lg:shrink-0">
          {selIds.length === 0 ? (
            <p className="text-foreground/50">Select wells on the plate to label them.</p>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">
                  {selIds.length} well{selIds.length === 1 ? "" : "s"}
                </span>
                <button type="button" onClick={() => setSelected(new Set())} className="text-xs text-foreground/50 hover:text-foreground">
                  Deselect
                </button>
              </div>
              <p className="-mt-2 truncate text-xs text-foreground/50" title={wellRanges(selIds)}>
                {wellRanges(selIds)}
              </p>
              {fields.map((f) => {
                const { value, mixed } = common(f);
                if (f === "role") {
                  return (
                    <label key={f} className="flex flex-col gap-1">
                      <span className="text-xs text-foreground/60">{FIELD_LABEL[f]}</span>
                      <select className={selectClass} value={mixed ? "" : value || "sample"} onChange={(e) => setField("role", e.target.value)}>
                        {mixed && <option value="">(mixed)</option>}
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                if (f === "conc") {
                  return (
                    <label key={f} className="flex flex-col gap-1">
                      <span className="text-xs text-foreground/60">
                        {FIELD_LABEL[f]}
                        {layout.concUnit ? ` (${layout.concUnit})` : ""}
                      </span>
                      <Input
                        key={`${selIds.join()}|${value}`}
                        defaultValue={value}
                        inputMode="decimal"
                        placeholder={mixed ? "(mixed)" : ""}
                        onBlur={(e) => {
                          if (e.target.value !== value) setField("conc", e.target.value);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        }}
                      />
                    </label>
                  );
                }
                return (
                  <label key={f} className="flex flex-col gap-1">
                    <span className="text-xs text-foreground/60">{FIELD_LABEL[f]}</span>
                    <Input
                      value={value}
                      placeholder={mixed ? "(mixed)" : f === "target" ? "e.g. GAPDH" : f === "sample" ? "e.g. WT 1" : "e.g. DMSO"}
                      onChange={(e) => setField(f, e.target.value)}
                      list={`plate-${plate.id}-${f}`}
                    />
                    <datalist id={`plate-${plate.id}-${f}`}>
                      {(suggestions[f] ?? []).map((s) => (
                        <option key={s} value={s} />
                      ))}
                    </datalist>
                  </label>
                );
              })}
              {selIds.some((id) => layout.values[id] !== undefined) && (
                <div className="flex flex-col gap-1 rounded-md bg-foreground/5 p-2 text-xs">
                  <span className="text-foreground/60">
                    Ct:{" "}
                    {selIds
                      .filter((id) => layout.values[id] !== undefined)
                      .slice(0, 12)
                      .map((id) => `${id} ${layout.values[id] === null ? "Und" : layout.values[id]!.toFixed(2)}`)
                      .join(", ")}
                    {selIds.filter((id) => layout.values[id] !== undefined).length > 12 ? "…" : ""}
                  </span>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selIds.every((id) => layout.excluded.includes(id))}
                      onChange={(e) => {
                        const rest = layout.excluded.filter((id) => !selected.has(id));
                        change({ ...layout, excluded: e.target.checked ? [...rest, ...selIds] : rest });
                      }}
                    />
                    Exclude from analysis
                  </label>
                </div>
              )}
              <Button type="button" variant="outline" size="sm" onClick={() => updateWells(selIds, () => ({}))}>
                Clear selected wells
              </Button>

              {fields.includes("conc") && (
                <details className="rounded-md border p-2">
                  <summary className="cursor-pointer text-xs font-medium">Fill a serial dilution</summary>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-foreground/60">Highest conc</span>
                      <Input value={dil.start} onChange={(e) => setDil({ ...dil, start: e.target.value })} inputMode="decimal" placeholder="1000" />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-xs text-foreground/60">Dilute by ×</span>
                      <Input value={dil.factor} onChange={(e) => setDil({ ...dil, factor: e.target.value })} inputMode="decimal" />
                    </label>
                    <label className="col-span-2 flex flex-col gap-1">
                      <span className="text-xs text-foreground/60">Direction (highest first)</span>
                      <select className={selectClass} value={dil.dir} onChange={(e) => setDil({ ...dil, dir: e.target.value })}>
                        <option value="right">Left → right</option>
                        <option value="left">Right → left</option>
                        <option value="down">Top → bottom</option>
                        <option value="up">Bottom → top</option>
                      </select>
                    </label>
                    <label className="col-span-2 flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={dil.zeroLast} onChange={(e) => setDil({ ...dil, zeroLast: e.target.checked })} />
                      Last step is 0 (vehicle only)
                    </label>
                    <Button type="button" size="sm" className="col-span-2" onClick={applyDilution} disabled={parseNumber(dil.start) === null}>
                      Fill selected wells
                    </Button>
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      </div>

      {layout.purpose === "dose" && (
        <DosePanel layout={layout} onChange={change} entryId={plate.entry_id} plateName={name} />
      )}

      {layout.purpose === "qpcr" && (
        <QpcrPanel
          layout={layout}
          onChange={change}
          onSelect={(ids) => setSelected(new Set(ids))}
          entryId={plate.entry_id}
          plateName={name}
        />
      )}

      {labeled > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Conditions on this plate</h3>
          <p className="text-xs text-foreground/50">Wells with identical labels are replicates. Click a row to select those wells.</p>
          <GroupTable layout={layout} onPick={(ids) => setSelected(new Set(ids))} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <Button type="button" size="sm" variant="outline" onClick={undo} disabled={!history.length}>
          Undo
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => svgRef.current && download(name, "svg", "image/svg+xml", svgString(svgRef.current))}
        >
          Download image (SVG)
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => download(name, "csv", "text/csv", layoutCsv(layout))} disabled={!labeled}>
          Download layout (CSV)
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={remove}
          disabled={deleting}
          className="ml-auto text-destructive hover:text-destructive"
        >
          {deleting ? "Deleting…" : "Delete plate"}
        </Button>
      </div>
    </section>
  );
}

// ---------- read-only (friends) ----------

export function PlateView({ plate }: { plate: Plate }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const { layout } = plate;
  return (
    <section className="flex flex-col gap-4 glass rounded-xl border bg-card p-4 sm:p-6">
      <h3 className="font-semibold">
        {plate.name} <span className="text-xs font-normal text-foreground/50">· {layout.format}-well · {PURPOSE_LABEL[layout.purpose]}</span>
      </h3>
      <div className="overflow-x-auto">
        <PlateSvg ref={svgRef} layout={layout} />
      </div>
      <GroupTable layout={layout} />
      {layout.purpose === "qpcr" && <QpcrPanel layout={layout} plateName={plate.name} />}
      {layout.purpose === "dose" && <DosePanel layout={layout} plateName={plate.name} />}
      <div className="flex flex-wrap gap-3">
        <Button type="button" size="sm" variant="outline" onClick={() => svgRef.current && download(plate.name, "svg", "image/svg+xml", svgString(svgRef.current))}>
          Download image (SVG)
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => download(plate.name, "csv", "text/csv", layoutCsv(layout))}>
          Download layout (CSV)
        </Button>
      </div>
    </section>
  );
}
