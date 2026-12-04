// Dose-response from a plate: readout values + plate map → normalized points → 4PL fit per sample.

import type { DatasetData } from "@/lib/datasets";
import { fit4PL, type FitResult } from "@/lib/fit";
import type { PlateLayout } from "@/lib/plates";

export type DoseSeries = {
  name: string;
  points: { x: number; y: number; id: string }[];
  vehicle: { mean: number; n: number; source: string } | null; // the 100% reference
  result: FitResult;
};

export type DoseAnalysis = {
  ready: boolean;
  why?: string;
  blank: { mean: number; n: number } | null;
  zPrime: { value: number; pos: number; neg: number } | null;
  series: DoseSeries[];
  data: DatasetData | null; // for drawing / "Make graph"
  yLabel: string;
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
};

export function analyzeDose(layout: PlateLayout): DoseAnalysis {
  const { dose } = layout;
  const excluded = new Set(layout.excluded);
  const val = (id: string) => {
    const v = layout.values[id];
    return typeof v === "number" && !excluded.has(id) ? v : null;
  };
  const keyOf = (id: string) => {
    const w = layout.wells[id];
    const parts = dose.seriesBy === "sampleTreatment" ? [w.sample, w.treatment] : [w.sample];
    return parts.filter(Boolean).join(" · ") || "(unnamed)";
  };

  const ids = Object.keys(layout.wells).filter((id) => val(id) !== null);
  const byRole = (role: string) => ids.filter((id) => (layout.wells[id].role ?? "sample") === role);
  const blanks = byRole("blank").map((id) => val(id)!);
  const blank = blanks.length ? { mean: mean(blanks), n: blanks.length } : null;
  const sub = (v: number) => (dose.subtractBlank && blank ? v - blank.mean : v);

  const pos = byRole("pos");
  const neg = byRole("neg");
  const posV = pos.map((id) => sub(val(id)!));
  const negV = neg.map((id) => sub(val(id)!));
  const zPrime =
    posV.length >= 2 && negV.length >= 2 && mean(posV) !== mean(negV)
      ? { value: 1 - (3 * (sd(posV) + sd(negV))) / Math.abs(mean(posV) - mean(negV)), pos: posV.length, neg: negV.length }
      : null;

  const unit = layout.concUnit ? ` (${layout.concUnit})` : "";
  const yLabel = dose.normalize === "percent" ? "% of control" : dose.subtractBlank && blank ? "Signal (blank-subtracted)" : "Signal";
  const samples = byRole("sample").filter((id) => layout.wells[id].conc !== undefined);
  const base = { blank, zPrime, yLabel };
  if (!Object.values(layout.values).some((v) => typeof v === "number")) {
    return { ...base, ready: false, why: "Paste your plate reader values to see dose-response curves.", series: [], data: null };
  }
  if (!samples.length) {
    return { ...base, ready: false, why: "Label wells with a Sample name and a Concentration (use “Fill a serial dilution”).", series: [], data: null };
  }

  const names = [...new Set(samples.map(keyOf))];
  const series: DoseSeries[] = names.map((name) => {
    const mine = samples.filter((id) => keyOf(id) === name);
    // 100% reference: this sample's negative-control wells, else all negative controls, else its concentration-0 wells.
    const ownNeg = neg.filter((id) => keyOf(id) === name);
    const zeroConc = mine.filter((id) => layout.wells[id].conc === 0);
    const refIds = ownNeg.length ? ownNeg : neg.length ? neg : zeroConc;
    const vehicle = refIds.length
      ? {
          mean: mean(refIds.map((id) => sub(val(id)!))),
          n: refIds.length,
          source: ownNeg.length || neg.length ? "negative-control wells" : "concentration-0 wells",
        }
      : null;
    const ownPos = pos.filter((id) => keyOf(id) === name);
    const low = dose.zeroRef === "pos" ? (ownPos.length ? mean(ownPos.map((id) => sub(val(id)!))) : posV.length ? mean(posV) : null) : 0;

    const points = mine
      .filter((id) => layout.wells[id].conc! > 0)
      .map((id) => {
        let y = sub(val(id)!);
        if (dose.normalize === "percent" && vehicle && low !== null) y = ((y - low) / (vehicle.mean - low)) * 100;
        return { x: layout.wells[id].conc!, y, id };
      });

    let result: FitResult;
    if (dose.normalize === "percent" && !vehicle) {
      result = { name, ok: false, message: "No 100% reference: add concentration-0 (vehicle) wells or mark wells as Negative control." };
    } else if (dose.normalize === "percent" && low === null) {
      result = { name, ok: false, message: "0% is set to the positive control, but there are no Positive control wells." };
    } else if (dose.normalize === "percent" && vehicle && low !== null && vehicle.mean === low) {
      result = { name, ok: false, message: "The 100% and 0% references have the same value." };
    } else {
      const r = fit4PL(points);
      result = typeof r === "string" ? { name, ok: false, message: r } : { name, ok: true, fit: r };
    }
    return { name, points, vehicle, result };
  });

  // XY table: X column, one Y column per sample (each well is a row).
  const rows = series.flatMap((s, si) => s.points.map((p) => ({ si, ...p })));
  const data: DatasetData = {
    columns: [
      { name: `Concentration${unit}`, values: rows.map((r) => r.x) },
      ...series.map((s, si) => ({ name: s.name, values: rows.map((r) => (r.si === si ? Number(r.y.toPrecision(6)) : null)) })),
    ],
  };
  return { ...base, ready: true, series, data };
}

export function doseSentence(layout: PlateLayout, a: DoseAnalysis) {
  const ok = a.series.filter((s) => s.result.ok);
  if (!ok.length) return "";
  const steps: string[] = [];
  if (layout.dose.subtractBlank && a.blank) steps.push("blank-subtracted");
  if (layout.dose.normalize === "percent") {
    steps.push(
      `normalized to vehicle/negative control (100%)${layout.dose.zeroRef === "pos" ? " and positive control (0%)" : ""}`,
    );
  }
  const n = (x: number) => Number(x.toPrecision(3)).toString();
  const unit = layout.concUnit ? ` ${layout.concUnit}` : "";
  const parts = ok.map((s) => {
    const f = s.result.ok && s.result.fit.model === "4pl" ? s.result.fit : null;
    if (!f) return s.name;
    const ci = Number.isFinite(f.mid.ci[0]) ? ` (95% CI ${n(f.mid.ci[0])}–${n(f.mid.ci[1])}${unit})` : "";
    return `${s.name}: ${f.midLabel} = ${n(f.mid.value)}${unit}${ci}`;
  });
  return `${steps.length ? `Readings were ${steps.join(" and ")}, and ` : ""}${
    steps.length ? "d" : "D"
  }ose–response curves were fit with a four-parameter logistic model (variable slope) by nonlinear least squares. ${parts.join("; ")}.`;
}

