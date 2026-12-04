/**
 * Bench calculators: molarity, C1V1 = C2V2, buffer recipes, serial dilutions and cell seeding.
 * All math is done in base units (mol/L, g/L, L, g) and converted at the edges.
 */

export type ConcKind = "molar" | "mass" | "x";
export type ConcUnit = { id: string; label: string; kind: ConcKind; factor: number };

/** factor converts to the base unit of its kind: mol/L, g/L, or "X". */
export const CONC_UNITS: ConcUnit[] = [
  { id: "M", label: "M", kind: "molar", factor: 1 },
  { id: "mM", label: "mM", kind: "molar", factor: 1e-3 },
  { id: "uM", label: "µM", kind: "molar", factor: 1e-6 },
  { id: "nM", label: "nM", kind: "molar", factor: 1e-9 },
  { id: "pM", label: "pM", kind: "molar", factor: 1e-12 },
  { id: "g/L", label: "g/L", kind: "mass", factor: 1 },
  { id: "mg/mL", label: "mg/mL", kind: "mass", factor: 1 },
  { id: "ug/mL", label: "µg/mL", kind: "mass", factor: 1e-3 },
  { id: "ng/uL", label: "ng/µL", kind: "mass", factor: 1e-3 },
  { id: "ng/mL", label: "ng/mL", kind: "mass", factor: 1e-6 },
  { id: "%", label: "% w/v", kind: "mass", factor: 10 },
  { id: "X", label: "X", kind: "x", factor: 1 },
];

export const VOL_UNITS = [
  { id: "L", label: "L", factor: 1 },
  { id: "mL", label: "mL", factor: 1e-3 },
  { id: "uL", label: "µL", factor: 1e-6 },
  { id: "nL", label: "nL", factor: 1e-9 },
] as const;

export const MASS_UNITS = [
  { id: "kg", label: "kg", factor: 1e3 },
  { id: "g", label: "g", factor: 1 },
  { id: "mg", label: "mg", factor: 1e-3 },
  { id: "ug", label: "µg", factor: 1e-6 },
  { id: "ng", label: "ng", factor: 1e-9 },
] as const;

export type VolUnit = (typeof VOL_UNITS)[number]["id"];
export type MassUnit = (typeof MASS_UNITS)[number]["id"];

/** Common reagents (formula weights in g/mol). Hydrates matter: check your bottle's label. */
export const REAGENTS: { name: string; mw: number }[] = [
  { name: "NaCl", mw: 58.44 },
  { name: "KCl", mw: 74.55 },
  { name: "MgCl₂·6H₂O", mw: 203.3 },
  { name: "MgCl₂ (anhydrous)", mw: 95.21 },
  { name: "CaCl₂·2H₂O", mw: 147.01 },
  { name: "Na₂HPO₄ (anhydrous)", mw: 141.96 },
  { name: "KH₂PO₄", mw: 136.09 },
  { name: "NaH₂PO₄·H₂O", mw: 137.99 },
  { name: "NaHCO₃", mw: 84.01 },
  { name: "NaOH", mw: 40.0 },
  { name: "Tris base", mw: 121.14 },
  { name: "Tris-HCl", mw: 157.6 },
  { name: "HEPES", mw: 238.3 },
  { name: "EDTA disodium dihydrate", mw: 372.24 },
  { name: "EGTA", mw: 380.35 },
  { name: "Glycine", mw: 75.07 },
  { name: "SDS", mw: 288.38 },
  { name: "DTT", mw: 154.25 },
  { name: "Imidazole", mw: 68.08 },
  { name: "Glucose", mw: 180.16 },
  { name: "Sucrose", mw: 342.3 },
  { name: "Glycerol", mw: 92.09 },
  { name: "Urea", mw: 60.06 },
  { name: "Ammonium persulfate (APS)", mw: 228.2 },
];

export const concUnit = (id: string) => CONC_UNITS.find((u) => u.id === id) ?? CONC_UNITS[0];
export const volFactor = (id: string) => VOL_UNITS.find((u) => u.id === id)?.factor ?? 1;
export const massFactor = (id: string) => MASS_UNITS.find((u) => u.id === id)?.factor ?? 1;

/** Parse a typed number: accepts "1,000", "1e-3", "5e4"; blank or junk → NaN. */
export function num(s: string): number {
  const t = s.trim().replace(/,/g, "").replace(/\s/g, "");
  if (!t) return NaN;
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
}

const ok = (v: number) => Number.isFinite(v) && v > 0;

/**
 * Convert a concentration between units. Molar ↔ mass needs the molecular weight (g/mol).
 * Returns NaN when the units can't be converted (e.g. X → mM, or molar ↔ mass without MW).
 */
export function convertConc(value: number, from: string, to: string, mw?: number): number {
  const a = concUnit(from);
  const b = concUnit(to);
  const base = value * a.factor;
  if (a.kind === b.kind) return base / b.factor;
  if (a.kind === "x" || b.kind === "x" || !mw || !ok(mw)) return NaN;
  // molar → mass: g/L = mol/L × g/mol
  return (a.kind === "molar" ? base * mw : base / mw) / b.factor;
}

/** Why two concentration units can't be combined, or "" if they can. */
export function concMismatch(from: string, to: string, mw?: number): string {
  const a = concUnit(from);
  const b = concUnit(to);
  if (a.kind === b.kind) return "";
  if (a.kind === "x" || b.kind === "x") return "X can only be combined with X.";
  if (!mw || !ok(mw)) return `Enter a molecular weight to convert between ${a.label} and ${b.label}.`;
  return "";
}

/* ---------- Molarity: mass = concentration × volume × MW ---------- */

export type MolarityInput = {
  solveFor: "mass" | "conc" | "vol";
  mass: number;
  massUnit: string;
  conc: number;
  concUnit: string;
  vol: number;
  volUnit: string;
  mw: number;
};

/** Returns the missing value in the units chosen for it, or an error message. */
export function solveMolarity(i: MolarityInput): { value: number } | { error: string } {
  const cu = concUnit(i.concUnit);
  if (cu.kind === "x") return { error: "Pick a molar (M) or mass (mg/mL, %) concentration unit." };
  const needMw = cu.kind === "molar";
  if (needMw && !ok(i.mw)) return { error: "Enter the molecular weight (g/mol) — it's on the bottle." };
  // grams per litre of the concentration
  const gPerL = (c: number) => (needMw ? c * cu.factor * i.mw : c * cu.factor);
  const V = i.vol * volFactor(i.volUnit);
  const m = i.mass * massFactor(i.massUnit);
  if (i.solveFor === "mass") {
    if (!ok(i.conc) || !ok(i.vol)) return { error: "Enter the concentration and volume." };
    return { value: (gPerL(i.conc) * V) / massFactor(i.massUnit) };
  }
  if (i.solveFor === "conc") {
    if (!ok(i.mass) || !ok(i.vol)) return { error: "Enter the mass and volume." };
    const g = m / V;
    return { value: g / ((needMw ? i.mw : 1) * cu.factor) };
  }
  if (!ok(i.mass) || !ok(i.conc)) return { error: "Enter the mass and concentration." };
  return { value: m / gPerL(i.conc) / volFactor(i.volUnit) };
}

/* ---------- Dilution: C1 × V1 = C2 × V2 ---------- */

export type DilutionInput = {
  solveFor: "c1" | "v1" | "c2" | "v2";
  c1: number;
  c1Unit: string;
  v1: number;
  v1Unit: string;
  c2: number;
  c2Unit: string;
  v2: number;
  v2Unit: string;
  mw?: number;
};

export function solveDilution(i: DilutionInput): { value: number } | { error: string } {
  const mis = concMismatch(i.c1Unit, i.c2Unit, i.mw);
  if (mis) return { error: mis };
  // Work with C1 expressed in C2's units, volumes in litres.
  const C1 = convertConc(i.c1, i.c1Unit, i.c2Unit, i.mw);
  const V1 = i.v1 * volFactor(i.v1Unit);
  const C2 = i.c2;
  const V2 = i.v2 * volFactor(i.v2Unit);
  const need = (...xs: number[]) => xs.every(ok);
  switch (i.solveFor) {
    case "v1":
      if (!need(C1, C2, V2)) return { error: "Enter the stock concentration, final concentration and final volume." };
      if (C2 > C1) return { error: "The final concentration is higher than the stock — you can't dilute up." };
      return { value: (C2 * V2) / C1 / volFactor(i.v1Unit) };
    case "v2":
      if (!need(C1, V1, C2)) return { error: "Enter the stock concentration, stock volume and final concentration." };
      if (C2 > C1) return { error: "The final concentration is higher than the stock — you can't dilute up." };
      return { value: (C1 * V1) / C2 / volFactor(i.v2Unit) };
    case "c2":
      if (!need(C1, V1, V2)) return { error: "Enter the stock concentration and both volumes." };
      if (V1 > V2) return { error: "The stock volume is larger than the final volume." };
      return { value: (C1 * V1) / V2 };
    case "c1": {
      if (!need(V1, C2, V2)) return { error: "Enter both volumes and the final concentration." };
      if (V1 > V2) return { error: "The stock volume is larger than the final volume." };
      // C1 in its own units: convert C2 back to C1's units
      const c2InC1 = convertConc(C2, i.c2Unit, i.c1Unit, i.mw);
      return { value: (c2InC1 * V2) / V1 };
    }
  }
}

/* ---------- Recipe: several components in one final volume ---------- */

export type RecipeComponent = {
  name: string;
  /** "stock" = pipette from a liquid stock; "solid" = weigh out powder. */
  source: "stock" | "solid";
  final: number;
  finalUnit: string;
  stock: number; // stock concentration (source = stock)
  stockUnit: string;
  mw: number; // needed for solids at molar concentration, or stock ↔ final in different kinds
};

export type RecipeLine =
  | { ok: true; name: string; kind: "volume"; liters: number; fraction: number }
  | { ok: true; name: string; kind: "mass"; grams: number }
  | { ok: false; name: string; error: string };

export type RecipeResult = { lines: RecipeLine[]; liquidL: number; waterL: number; totalL: number; error?: string };

export function solveRecipe(totalVol: number, totalUnit: string, comps: RecipeComponent[]): RecipeResult {
  const V = totalVol * volFactor(totalUnit);
  const lines: RecipeLine[] = comps.map((c) => {
    const name = c.name.trim() || "Unnamed";
    if (!ok(c.final)) return { ok: false, name, error: "Enter the final concentration." };
    if (c.source === "solid") {
      const fu = concUnit(c.finalUnit);
      if (fu.kind === "x") return { ok: false, name, error: "X only works for stocks — choose Stock solution." };
      if (fu.kind === "molar" && !ok(c.mw)) return { ok: false, name, error: "Enter the molecular weight." };
      const gPerL = fu.kind === "molar" ? c.final * fu.factor * c.mw : c.final * fu.factor;
      return { ok: true, name, kind: "mass", grams: gPerL * V };
    }
    if (!ok(c.stock)) return { ok: false, name, error: "Enter the stock concentration." };
    const mis = concMismatch(c.stockUnit, c.finalUnit, c.mw);
    if (mis) return { ok: false, name, error: mis };
    const stockInFinal = convertConc(c.stock, c.stockUnit, c.finalUnit, c.mw);
    if (stockInFinal < c.final) return { ok: false, name, error: "The stock is weaker than the final concentration." };
    const fraction = c.final / stockInFinal;
    return { ok: true, name, kind: "volume", liters: fraction * V, fraction };
  });
  const liquidL = lines.reduce((s, l) => s + (l.ok && l.kind === "volume" ? l.liters : 0), 0);
  const waterL = V - liquidL;
  const res: RecipeResult = { lines, liquidL, waterL, totalL: V };
  if (ok(V) && waterL < -1e-12) res.error = "The stocks add up to more than the final volume — use more concentrated stocks.";
  return res;
}

/* ---------- Serial dilution ---------- */

export type SerialRow = { tube: number; conc: number; transferL: number; diluentL: number; dilution: number };

/**
 * Each tube ends with `finalVol` after passing some on to the next tube.
 * Tube 1 is the top concentration (made up at `start`); each later tube receives `transfer` from the
 * one before plus diluent. transfer = finalVol / (fold − 1), so after removing it every tube keeps finalVol
 * (the last tube keeps finalVol + transfer unless you discard the extra).
 */
export function serialDilution(start: number, fold: number, tubes: number, finalVolL: number): { rows: SerialRow[]; transferL: number; topL: number } | { error: string } {
  if (!ok(start)) return { error: "Enter the starting concentration." };
  if (!(fold > 1)) return { error: "The dilution factor must be more than 1 (e.g. 2 for 1:2, 10 for 1:10)." };
  if (!Number.isInteger(tubes) || tubes < 2 || tubes > 48) return { error: "Choose between 2 and 48 tubes." };
  if (!ok(finalVolL)) return { error: "Enter the volume you need in each tube." };
  const transferL = finalVolL / (fold - 1);
  const rows: SerialRow[] = [];
  for (let t = 1; t <= tubes; t++) {
    rows.push({
      tube: t,
      conc: start / fold ** (t - 1),
      transferL: t === 1 ? 0 : transferL,
      diluentL: t === 1 ? 0 : transferL * (fold - 1),
      dilution: fold ** (t - 1),
    });
  }
  return { rows, transferL, topL: finalVolL + transferL };
}

/* ---------- Cell counting & seeding ---------- */

/** Hemocytometer: average cells per large square × dilution × 10⁴ = cells/mL. */
export function hemocytometer(counts: number[], dilution: number): { perMl: number; mean: number } | { error: string } {
  const c = counts.filter((x) => Number.isFinite(x) && x >= 0);
  if (!c.length) return { error: "Enter the cells counted in at least one square." };
  if (!ok(dilution)) return { error: "Enter the dilution (1 if none, 2 for 1:1 trypan blue)." };
  const mean = c.reduce((a, b) => a + b, 0) / c.length;
  return { mean, perMl: mean * dilution * 1e4 };
}

export function viability(live: number, dead: number): number {
  return live + dead > 0 ? (100 * live) / (live + dead) : NaN;
}

export type SeedingResult = { wells: number; cellsTotal: number; suspensionMl: number; mediumMl: number; totalMl: number };

/** How much cell suspension and medium to mix to seed `wells` wells (with `extraPct` overage). */
export function seeding(
  cellsPerMl: number,
  cellsPerWell: number,
  volPerWellMl: number,
  wells: number,
  extraPct: number,
): SeedingResult | { error: string } {
  if (!ok(cellsPerMl)) return { error: "Enter your cell count (cells/mL)." };
  if (!ok(cellsPerWell)) return { error: "Enter the cells you want in each well." };
  if (!ok(volPerWellMl)) return { error: "Enter the volume per well." };
  if (!(wells >= 1)) return { error: "Enter the number of wells (or dishes)." };
  const n = wells * (1 + Math.max(0, extraPct || 0) / 100);
  const totalMl = n * volPerWellMl;
  const cellsTotal = n * cellsPerWell;
  const suspensionMl = cellsTotal / cellsPerMl;
  if (suspensionMl > totalMl) {
    return { error: "Your cells are too dilute to reach that density in this volume — spin them down and resuspend in less medium." };
  }
  return { wells: n, cellsTotal, suspensionMl, mediumMl: totalMl - suspensionMl, totalMl };
}

/* ---------- Display helpers ---------- */

/** 4 significant figures, no trailing zeros, no scientific notation for everyday sizes. */
export function sig(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return "–";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e-4 && a < 1e9) return String(Number(v.toPrecision(digits)));
  return v.toExponential(digits - 1).replace(/\.?0+e/, "e");
}

/** Pick a readable volume unit for a value in litres. */
export function niceVol(L: number): string {
  const a = Math.abs(L);
  if (a >= 1) return `${sig(L)} L`;
  if (a >= 1e-3) return `${sig(L * 1e3)} mL`;
  if (a >= 1e-6 || a === 0) return `${sig(L * 1e6)} µL`;
  return `${sig(L * 1e9)} nL`;
}

/** Pick a readable mass unit for a value in grams. */
export function niceMass(g: number): string {
  const a = Math.abs(g);
  if (a >= 1000) return `${sig(g / 1e3)} kg`;
  if (a >= 1) return `${sig(g)} g`;
  if (a >= 1e-3) return `${sig(g * 1e3)} mg`;
  if (a >= 1e-6 || a === 0) return `${sig(g * 1e6)} µg`;
  return `${sig(g * 1e9)} ng`;
}

/** Cells: 1.5 × 10⁶ style. */
export function cells(n: number): string {
  if (!Number.isFinite(n)) return "–";
  if (n < 1e4) return String(Math.round(n));
  const e = Math.floor(Math.log10(n));
  const sup = String(e).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)]);
  return `${Number((n / 10 ** e).toPrecision(3))} × 10${sup}`;
}
