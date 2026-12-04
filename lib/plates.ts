// Plate maps: layouts for 6- to 384-well plates. Shared by server (validation) and client (editor).

export const PLATE_FORMATS = [6, 12, 24, 48, 96, 384] as const;
export type PlateFormat = (typeof PLATE_FORMATS)[number];

const DIMS: Record<PlateFormat, [rows: number, cols: number]> = {
  6: [2, 3],
  12: [3, 4],
  24: [4, 6],
  48: [6, 8],
  96: [8, 12],
  384: [16, 24],
};

export function plateDims(format: PlateFormat) {
  const [rows, cols] = DIMS[format];
  return { rows, cols };
}

export const ROW_LETTERS = "ABCDEFGHIJKLMNOP";

export function wellId(r: number, c: number) {
  return `${ROW_LETTERS[r]}${c + 1}`;
}

export function parseWellId(id: string): [number, number] | null {
  const m = /^([A-P])(\d{1,2})$/.exec(id);
  if (!m || Number(m[2]) < 1) return null;
  return [ROW_LETTERS.indexOf(m[1]), Number(m[2]) - 1];
}

export type PlatePurpose = "general" | "qpcr" | "dose";
export const PURPOSE_LABEL: Record<PlatePurpose, string> = {
  general: "General (samples & treatments)",
  qpcr: "qPCR",
  dose: "Dose-response / ELISA",
};

export const ROLES = ["sample", "standard", "pos", "neg", "ntc", "blank"] as const;
export type WellRole = (typeof ROLES)[number];
export const ROLE_LABEL: Record<WellRole, string> = {
  sample: "Sample",
  standard: "Standard",
  pos: "Positive control",
  neg: "Negative control",
  ntc: "No template (NTC)",
  blank: "Blank",
};
export const ROLE_SHORT: Record<WellRole, string> = {
  sample: "",
  standard: "Std",
  pos: "+",
  neg: "−",
  ntc: "NTC",
  blank: "Blk",
};

export type Well = {
  role?: WellRole;
  sample?: string;
  treatment?: string;
  target?: string; // qPCR gene/primer
  conc?: number;
};
export type WellField = keyof Well;

export type QpcrSettings = {
  refTargets: string[]; // housekeeping gene(s), e.g. GAPDH
  groupBy: "sample" | "treatment"; // what defines a group to compare
  control: string; // the group everything is relative to
  maxSpread: number; // flag technical replicates whose Ct range is larger than this
};

export type DoseSettings = {
  subtractBlank: boolean; // subtract the mean of Blank wells first
  normalize: "raw" | "percent"; // percent: vehicle / negative control = 100%
  zeroRef: "blank" | "pos"; // what counts as 0% when normalizing
  seriesBy: "sample" | "sampleTreatment"; // one curve per…
};

export const DEFAULT_DOSE: DoseSettings = { subtractBlank: true, normalize: "percent", zeroRef: "blank", seriesBy: "sample" };

export type PlateLayout = {
  format: PlateFormat;
  purpose: PlatePurpose;
  concUnit: string;
  colorBy: WellField;
  wells: Record<string, Well>;
  values: Record<string, number | null>; // measured readout (Ct); null = undetermined / no signal
  excluded: string[]; // wells left out of analysis
  qpcr: QpcrSettings;
  dose: DoseSettings;
};

export const DEFAULT_QPCR: QpcrSettings = { refTargets: [], groupBy: "sample", control: "", maxSpread: 0.5 };

export type Plate = { id: string; entry_id: string; name: string; layout: PlateLayout };

export const DEFAULT_LAYOUT: PlateLayout = {
  format: 96,
  purpose: "general",
  concUnit: "",
  colorBy: "sample",
  wells: {},
  values: {},
  excluded: [],
  qpcr: DEFAULT_QPCR,
  dose: DEFAULT_DOSE,
};

export const FIELD_LABEL: Record<WellField, string> = {
  role: "Well type",
  sample: "Sample",
  treatment: "Treatment",
  target: "Target gene",
  conc: "Concentration",
};

/** Which fields make sense for each kind of plate. */
export function fieldsFor(purpose: PlatePurpose): WellField[] {
  if (purpose === "qpcr") return ["sample", "target", "treatment", "role"];
  if (purpose === "dose") return ["sample", "treatment", "conc", "role"];
  return ["sample", "treatment", "conc", "role"];
}

function text(v: unknown, max = 100) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

export function cleanWell(input: unknown): Well | null {
  const w = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Well = {};
  if (ROLES.includes(w.role as WellRole) && w.role !== "sample") out.role = w.role as WellRole;
  const sample = text(w.sample);
  const treatment = text(w.treatment);
  const target = text(w.target);
  if (sample) out.sample = sample;
  if (treatment) out.treatment = treatment;
  if (target) out.target = target;
  if (typeof w.conc === "number" && Number.isFinite(w.conc)) out.conc = w.conc;
  return Object.keys(out).length ? out : null;
}

/** Accepts anything (database JSON or a request) and returns a safe layout. */
export function normalizeLayout(input: unknown): PlateLayout {
  const l = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const format = PLATE_FORMATS.includes(l.format as PlateFormat) ? (l.format as PlateFormat) : 96;
  const purpose: PlatePurpose = l.purpose === "qpcr" || l.purpose === "dose" ? l.purpose : "general";
  const colorBy = (["role", "sample", "treatment", "target", "conc"] as const).includes(l.colorBy as WellField)
    ? (l.colorBy as WellField)
    : "sample";
  const { rows, cols } = plateDims(format);
  const wells: Record<string, Well> = {};
  const raw = l.wells && typeof l.wells === "object" ? (l.wells as Record<string, unknown>) : {};
  for (const [id, w] of Object.entries(raw)) {
    const rc = parseWellId(id);
    if (!rc || rc[0] >= rows || rc[1] >= cols) continue;
    const clean = cleanWell(w);
    if (clean) wells[id] = clean;
  }
  const onPlate = (id: string) => {
    const rc = parseWellId(id);
    return !!rc && rc[0] < rows && rc[1] < cols;
  };
  const values: Record<string, number | null> = {};
  const rawValues = l.values && typeof l.values === "object" ? (l.values as Record<string, unknown>) : {};
  for (const [id, v] of Object.entries(rawValues)) {
    if (!onPlate(id)) continue;
    if (v === null) values[id] = null;
    else if (typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e9) values[id] = v;
  }
  const excluded = Array.isArray(l.excluded)
    ? [...new Set(l.excluded.filter((id): id is string => typeof id === "string" && onPlate(id)))]
    : [];
  const q = (l.qpcr && typeof l.qpcr === "object" ? l.qpcr : {}) as Record<string, unknown>;
  const qpcr: QpcrSettings = {
    refTargets: Array.isArray(q.refTargets)
      ? q.refTargets.filter((t): t is string => typeof t === "string").map((t) => t.slice(0, 100)).slice(0, 10)
      : [],
    groupBy: q.groupBy === "treatment" ? "treatment" : "sample",
    control: text(q.control),
    maxSpread: typeof q.maxSpread === "number" && q.maxSpread > 0 && q.maxSpread <= 10 ? q.maxSpread : 0.5,
  };
  const dz = (l.dose && typeof l.dose === "object" ? l.dose : {}) as Record<string, unknown>;
  const dose: DoseSettings = {
    subtractBlank: dz.subtractBlank !== false,
    normalize: dz.normalize === "raw" ? "raw" : "percent",
    zeroRef: dz.zeroRef === "pos" ? "pos" : "blank",
    seriesBy: dz.seriesBy === "sampleTreatment" ? "sampleTreatment" : "sample",
  };
  return { format, purpose, concUnit: text(l.concUnit, 20), colorBy, wells, values, excluded, qpcr, dose };
}

export function isEmptyWell(w: Well | undefined) {
  return !w || Object.keys(w).length === 0;
}

export function formatConc(x: number) {
  if (x === 0) return "0";
  const abs = Math.abs(x);
  if (abs >= 1e5 || abs < 1e-3) return x.toExponential(2);
  return Number(x.toPrecision(3)).toString();
}

/** Display value of a field (used for colors, legend and labels). */
export function fieldValue(w: Well | undefined, field: WellField): string {
  if (!w) return "";
  if (field === "role") return isEmptyWell(w) ? "" : ROLE_LABEL[w.role ?? "sample"];
  if (field === "conc") return w.conc === undefined ? "" : formatConc(w.conc);
  return w[field] ?? "";
}

// Colorblind-friendly categorical palette (Okabe–Ito + extras).
const PALETTE = [
  "#4c8dff", "#e69f00", "#56b4e9", "#009e73", "#d55e00", "#cc79a7", "#0072b2", "#b59f00",
  "#7c3aed", "#14b8a6", "#ef4444", "#84cc16", "#f472b6", "#64748b", "#a16207", "#0ea5e9",
];

/** Colors for each distinct value of the chosen field. Concentrations get a light→dark scale. */
export function colorMap(layout: PlateLayout): Map<string, string> {
  const field = layout.colorBy;
  const values = new Map<string, number>(); // value -> sort key
  for (const w of Object.values(layout.wells)) {
    const v = fieldValue(w, field);
    if (v) values.set(v, field === "conc" ? (w.conc as number) : values.size);
  }
  const out = new Map<string, string>();
  if (field === "conc") {
    const sorted = [...values].sort((a, b) => a[1] - b[1]);
    sorted.forEach(([v], i) => {
      const t = sorted.length === 1 ? 1 : i / (sorted.length - 1);
      out.set(v, `hsl(232 70% ${88 - t * 58}%)`);
    });
    return out;
  }
  if (field === "role") {
    const roleColor: Record<string, string> = {
      Sample: "#4c8dff", Standard: "#e69f00", "Positive control": "#009e73",
      "Negative control": "#d55e00", "No template (NTC)": "#64748b", Blank: "#94a3b8",
    };
    for (const v of values.keys()) out.set(v, roleColor[v] ?? "#4c8dff");
    return out;
  }
  [...values.keys()].forEach((v, i) => out.set(v, PALETTE[i % PALETTE.length]));
  return out;
}

export function sortWellIds(ids: string[]) {
  return [...ids].sort((a, b) => {
    const [ra, ca] = parseWellId(a)!;
    const [rb, cb] = parseWellId(b)!;
    return ra - rb || ca - cb;
  });
}

/** Compact list like "A1–A3, B1". A full block of wells is written "A1–C3". */
export function wellRanges(ids: string[]) {
  const sorted = sortWellIds(ids);
  if (sorted.length > 1) {
    const rcs = sorted.map((id) => parseWellId(id)!);
    const r0 = Math.min(...rcs.map((p) => p[0]));
    const r1 = Math.max(...rcs.map((p) => p[0]));
    const c0 = Math.min(...rcs.map((p) => p[1]));
    const c1 = Math.max(...rcs.map((p) => p[1]));
    if ((r1 - r0 + 1) * (c1 - c0 + 1) === new Set(sorted).size) return `${wellId(r0, c0)}–${wellId(r1, c1)}`;
  }
  const parts: string[] = [];
  let start = 0;
  for (let i = 1; i <= sorted.length; i++) {
    const prev = parseWellId(sorted[i - 1])!;
    const cur = i < sorted.length ? parseWellId(sorted[i]) : null;
    if (cur && cur[0] === prev[0] && cur[1] === prev[1] + 1) continue;
    parts.push(i - 1 === start ? sorted[start] : `${sorted[start]}–${sorted[i - 1]}`);
    start = i;
  }
  return parts.join(", ");
}

export type WellGroup = { well: Well; ids: string[] };

/** Wells with identical labels = replicates of one condition. */
export function groupWells(layout: PlateLayout): WellGroup[] {
  const groups = new Map<string, WellGroup>();
  for (const id of sortWellIds(Object.keys(layout.wells))) {
    const w = layout.wells[id];
    const key = JSON.stringify([w.role ?? "sample", w.sample ?? "", w.treatment ?? "", w.target ?? "", w.conc ?? null]);
    const g = groups.get(key);
    if (g) g.ids.push(id);
    else groups.set(key, { well: w, ids: [id] });
  }
  return [...groups.values()];
}

/** Spreadsheet export: one row per labeled well. */
export function layoutCsv(layout: PlateLayout) {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const head = ["Well", "Row", "Column", "Well type", "Sample", "Treatment", "Target", `Concentration${layout.concUnit ? ` (${layout.concUnit})` : ""}`];
  const hasValues = Object.keys(layout.values).length > 0;
  if (hasValues) head.push("Ct", "Excluded");
  const ids = sortWellIds([...new Set([...Object.keys(layout.wells), ...Object.keys(layout.values)])]);
  const lines = ids.map((id) => {
    const w = layout.wells[id] ?? {};
    const [r, c] = parseWellId(id)!;
    return [id, ROW_LETTERS[r], String(c + 1), isEmptyWell(w) ? "" : ROLE_LABEL[w.role ?? "sample"], w.sample ?? "", w.treatment ?? "", w.target ?? "", w.conc === undefined ? "" : String(w.conc)]
      .concat(
        hasValues
          ? [
              layout.values[id] === undefined ? "" : layout.values[id] === null ? "Undetermined" : String(layout.values[id]),
              layout.excluded.includes(id) ? "yes" : "",
            ]
          : [],
      )
      .map(esc)
      .join(",");
  });
  return [head.map(esc).join(","), ...lines].join("\n");
}
