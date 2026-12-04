// qPCR: import Ct values and calculate relative expression by the 2^−ΔΔCt (Livak) method.
//
// Vocabulary used here:
//   technical replicates = wells with the same sample + treatment + target (averaged first)
//   biological unit      = one sample + treatment (e.g. "WT 1"); each gives one ΔΔCt value
//   group                = the units being compared (by Sample name or by Treatment)

import { plateDims, ROW_LETTERS, wellId, type PlateLayout, type PlateFormat } from "@/lib/plates";

// ---------- importing pasted Ct values ----------

export type CtImport = {
  values: Record<string, number | null>;
  labels: Record<string, { sample?: string; target?: string }>;
  found: number;
  undetermined: number;
  skipped: number; // wells outside the plate
  hasLabels: boolean;
};

const UNDETERMINED = /^(undetermined|undet\.?|no ?ct|n\/?a|nan|-+|no amp(lification)?)$/i;

function normWell(raw: string): string | null {
  const m = /^([A-Pa-p])\s*0?(\d{1,2})$/.exec(raw.trim());
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 24) return null;
  return `${m[1].toUpperCase()}${Number(m[2])}`;
}

function cellValue(raw: string): number | null | undefined {
  const t = raw.trim().replace(/,/g, ".");
  if (t === "") return undefined; // empty: no measurement
  if (UNDETERMINED.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Reads either
 *  (a) a list/export with a well column (A1 or A01) and a Ct/Cq column — e.g. QuantStudio, CFX, LightCycler exports, or
 *  (b) a plate-shaped grid (8×12 for 96-well), optionally with row letters and column numbers.
 */
export function parseCtPaste(text: string, format: PlateFormat, what = "Ct"): CtImport | string {
  const { rows, cols } = plateDims(format);
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => l.trim() !== "")
    .slice(0, 5000)
    .map((l) => (l.includes("\t") ? l.split("\t") : l.split(/,|;/)).map((c) => c.trim().replace(/^"|"$/g, "")));
  if (!lines.length) return `Nothing to read. Paste your ${what} values first.`;

  const out: CtImport = { values: {}, labels: {}, found: 0, undetermined: 0, skipped: 0, hasLabels: false };
  const put = (id: string | null, v: number | null | undefined) => {
    if (!id || v === undefined) return;
    const [r, c] = [ROW_LETTERS.indexOf(id[0]), Number(id.slice(1)) - 1];
    if (r >= rows || c >= cols) {
      out.skipped++;
      return;
    }
    out.values[id] = v;
    out.found++;
    if (v === null) out.undetermined++;
  };

  // (a) list format: find a column where most cells are well IDs.
  const width = Math.max(...lines.map((l) => l.length));
  let wellCol = -1;
  for (let c = 0; c < width && wellCol < 0; c++) {
    const hits = lines.filter((l) => normWell(l[c] ?? "")).length;
    if (hits >= Math.max(1, lines.length * 0.5)) wellCol = c;
  }
  if (wellCol >= 0) {
    const headerIdx = lines.findIndex((l) => !normWell(l[wellCol] ?? "") && l.some((c) => /^(c[tq]|c[tq] ?(value|mean)?|crt)$/i.test(c)));
    const header = headerIdx >= 0 ? lines[headerIdx].map((h) => h.toLowerCase()) : [];
    let ctCol = header.findIndex((h) => /^(c[tq]|ct value|cq value|crt|c[tт])$/.test(h));
    if (ctCol < 0) ctCol = header.findIndex((h) => /^c[tq]\b/.test(h) && !/mean|sd|std|threshold|conf/.test(h));
    // Plate-reader style value columns (absorbance, luminescence, fluorescence…).
    if (ctCol < 0)
      ctCol = header.findIndex(
        (h, i) => i !== wellCol && /^(value|values|result|reading|signal|abs(orbance)?\b.*|od\s?\d*.*|a\d{3}.*|rlu|lum(inescence)?.*|fluor(escence)?.*|raw data.*)$/.test(h),
      );
    if (ctCol < 0) {
      // No header: first column after the well column that is mostly numbers / "Undetermined".
      for (let c = wellCol + 1; c < width && ctCol < 0; c++) {
        const ok = lines.filter((l) => cellValue(l[c] ?? "") !== undefined).length;
        if (ok >= lines.length * 0.5) ctCol = c;
      }
    }
    if (ctCol < 0)
      return what === "Ct"
        ? "Found well names but no Ct/Cq column. Make sure a column is named \"Ct\" or \"Cq\"."
        : "Found well names but no column of values next to them.";
    const sampleCol = header.findIndex((h) => /^sample( name)?$/.test(h));
    const targetCol = header.findIndex((h) => /^(target( name)?|gene( name)?|detector( name)?|primer)$/.test(h));
    out.hasLabels = sampleCol >= 0 || targetCol >= 0;
    for (const l of lines) {
      const id = normWell(l[wellCol] ?? "");
      if (!id) continue;
      put(id, cellValue(l[ctCol] ?? ""));
      if (out.hasLabels && out.values[id] !== undefined) {
        const lab: { sample?: string; target?: string } = {};
        if (sampleCol >= 0 && l[sampleCol]) lab.sample = l[sampleCol].slice(0, 100);
        if (targetCol >= 0 && l[targetCol]) lab.target = l[targetCol].slice(0, 100);
        out.labels[id] = lab;
      }
    }
    return out.found ? out : `Couldn't find any ${what} values next to the well names.`;
  }

  // (b) plate grid. Plate-reader exports often have extra lines above or below the grid,
  // so when rows are labeled A, B, C… only those rows are used (and only the first block).
  const lettered = lines.filter((l) => /^[A-Pa-p]$/.test(l[0] ?? ""));
  if (lettered.length) {
    const seen = new Set<string>();
    for (const line of lettered) {
      const letter = line[0].toUpperCase();
      if (seen.has(letter)) break; // a second plate / wavelength starts here
      seen.add(letter);
      const r = ROW_LETTERS.indexOf(letter);
      line.slice(1).forEach((cell, c) => {
        if (c < 24) put(wellId(r, c), cellValue(cell));
      });
    }
  } else {
    let grid = lines;
    const head = (grid[0] ?? []).filter((c) => c !== "");
    if (head.length >= 2 && head.every((c, i) => c === String(i + 1))) grid = grid.slice(1); // column numbers
    grid.forEach((line, r) => {
      line.forEach((cell, c) => {
        if (r < ROW_LETTERS.length && c < 24) put(wellId(r, c), cellValue(cell));
      });
    });
  }
  if (!out.found) return `Couldn't read any ${what} values. Paste a plate-shaped grid, or a list with well names and values.`;
  return out;
}

// ---------- ΔΔCt analysis ----------

export type UnitResult = { unit: string; group: string; ct: number; refCt: number; dCt: number; ddCt: number; fold: number };
export type GroupResult = {
  group: string;
  n: number;
  foldMean: number;
  foldSd: number;
  foldSem: number;
  dCtMean: number;
  ddCtMean: number;
  units: UnitResult[];
};
export type TargetResult = { target: string; groups: GroupResult[]; problem?: string };
export type TechFlag = { ids: string[]; unit: string; target: string; spread: number; cts: number[] };
export type QpcrAnalysis = {
  targets: string[];
  groups: string[];
  results: TargetResult[];
  techFlags: TechFlag[];
  ntcHits: { id: string; target: string; ct: number }[];
  missing: string[]; // messages about units missing a reference gene etc.
  ready: boolean;
  why?: string; // why there are no results yet
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};

export function unitName(sample: string, treatment: string) {
  return [sample, treatment].filter(Boolean).join(" · ") || "(unnamed)";
}

export function analyzeQpcr(layout: PlateLayout): QpcrAnalysis {
  const { qpcr } = layout;
  const excluded = new Set(layout.excluded);
  const targets = new Set<string>();
  const groups = new Set<string>();
  const ntcHits: QpcrAnalysis["ntcHits"] = [];

  // unit -> target -> wells
  type Cell = { ids: string[]; cts: number[]; group: string };
  const table = new Map<string, Map<string, Cell>>();
  for (const [id, w] of Object.entries(layout.wells)) {
    if (!w.target) continue;
    targets.add(w.target);
    const v = layout.values[id];
    const role = w.role ?? "sample";
    if (role === "ntc") {
      if (typeof v === "number" && !excluded.has(id)) ntcHits.push({ id, target: w.target, ct: v });
      continue;
    }
    if (role !== "sample") continue;
    const sample = w.sample ?? "";
    const treatment = w.treatment ?? "";
    const group = (qpcr.groupBy === "treatment" ? treatment : sample) || "(unnamed)";
    groups.add(group);
    const unit = unitName(sample, treatment);
    if (!table.has(unit)) table.set(unit, new Map());
    const byTarget = table.get(unit)!;
    if (!byTarget.has(w.target)) byTarget.set(w.target, { ids: [], cts: [], group });
    const cell = byTarget.get(w.target)!;
    if (typeof v === "number" && !excluded.has(id)) {
      cell.ids.push(id);
      cell.cts.push(v);
    }
  }

  const techFlags: TechFlag[] = [];
  for (const [unit, byTarget] of table) {
    for (const [target, cell] of byTarget) {
      if (cell.cts.length > 1) {
        const spread = Math.max(...cell.cts) - Math.min(...cell.cts);
        if (spread > qpcr.maxSpread + 1e-9) techFlags.push({ ids: cell.ids, unit, target, spread, cts: cell.cts });
      }
    }
  }

  const base = {
    targets: [...targets].sort(),
    groups: [...groups].sort(),
    techFlags,
    ntcHits: ntcHits.sort((a, b) => a.ct - b.ct),
  };
  const hasValues = Object.values(layout.values).some((v) => typeof v === "number");
  const refs = qpcr.refTargets.filter((t) => targets.has(t));
  const why = !targets.size
    ? "Label wells with a Target gene first."
    : !hasValues
      ? "Paste your Ct values to calculate results."
      : !refs.length
        ? "Choose your reference (housekeeping) gene."
        : !qpcr.control || !groups.has(qpcr.control)
          ? "Choose the control group everything is compared to."
          : undefined;
  if (why) return { ...base, results: [], missing: [], ready: false, why };

  // ΔCt per biological unit and target.
  const missing: string[] = [];
  const perTarget = new Map<string, UnitResult[]>();
  for (const [unit, byTarget] of table) {
    const refCts = refs.map((t) => byTarget.get(t)?.cts ?? []);
    if (refCts.some((c) => !c.length)) {
      missing.push(`${unit} has no usable ${refs.join("/")} Ct, so it was left out.`);
      continue;
    }
    const refCt = mean(refCts.map(mean)); // several reference genes: average of their mean Cts (= geometric mean of quantities)
    for (const [target, cell] of byTarget) {
      if (refs.includes(target) || !cell.cts.length) continue;
      const ct = mean(cell.cts);
      const list = perTarget.get(target) ?? [];
      list.push({ unit, group: cell.group, ct, refCt, dCt: ct - refCt, ddCt: 0, fold: 1 });
      perTarget.set(target, list);
    }
  }

  const results: TargetResult[] = [];
  for (const target of base.targets) {
    if (refs.includes(target)) continue;
    const units = perTarget.get(target) ?? [];
    const ctrl = units.filter((u) => u.group === qpcr.control);
    if (!ctrl.length) {
      results.push({ target, groups: [], problem: `No ${qpcr.control} wells with ${target} Ct values.` });
      continue;
    }
    const calibrator = mean(ctrl.map((u) => u.dCt));
    for (const u of units) {
      u.ddCt = u.dCt - calibrator;
      u.fold = Math.pow(2, -u.ddCt);
    }
    const order = [qpcr.control, ...base.groups.filter((g) => g !== qpcr.control)];
    const groupResults = order.flatMap((group) => {
      const us = units.filter((u) => u.group === group);
      if (!us.length) return [];
      const folds = us.map((u) => u.fold);
      return [
        {
          group,
          n: us.length,
          foldMean: mean(folds),
          foldSd: sd(folds),
          foldSem: us.length > 1 ? sd(folds) / Math.sqrt(us.length) : 0,
          dCtMean: mean(us.map((u) => u.dCt)),
          ddCtMean: mean(us.map((u) => u.ddCt)),
          units: us,
        },
      ];
    });
    results.push({ target, groups: groupResults });
  }

  return { ...base, results, missing, ready: true };
}

export function qpcrSentence(layout: PlateLayout) {
  const refs = layout.qpcr.refTargets;
  return `Relative expression was calculated with the 2^−ΔΔCt method (Livak & Schmittgen, 2001), normalized to ${
    refs.length > 1 ? `the mean Ct of ${refs.join(" and ")}` : refs[0]
  } and expressed relative to ${layout.qpcr.control}. Technical replicates were averaged before normalization.`;
}
