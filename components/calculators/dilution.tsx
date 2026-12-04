"use client";

import { Answer, Card, NumField, SolveFor, useStored } from "@/components/calculators/shared";
import { CONC_UNITS, VOL_UNITS, concUnit, niceVol, num, sig, solveDilution, volFactor, type DilutionInput } from "@/lib/calculators";

const short = (id: string) => concUnit(id).label.replace(/\s*\(.*\)$/, "");
const volLabel = (id: string) => VOL_UNITS.find((u) => u.id === id)?.label ?? id;

const START = {
  solveFor: "v1" as DilutionInput["solveFor"],
  c1: "",
  c1Unit: "mM",
  v1: "",
  v1Unit: "uL",
  c2: "",
  c2Unit: "uM",
  v2: "",
  v2Unit: "mL",
  mw: "",
};

export function DilutionCalc() {
  const [s, set] = useStored("dilution", START);
  const patch = (p: Partial<typeof START>) => set({ ...s, ...p });
  const kindsDiffer = concUnit(s.c1Unit).kind !== concUnit(s.c2Unit).kind;

  const allEntered = (["c1", "v1", "c2", "v2"] as const).filter((k) => k !== s.solveFor).every((k) => s[k].trim());
  const r = solveDilution({
    solveFor: s.solveFor,
    c1: num(s.c1),
    c1Unit: s.c1Unit,
    v1: num(s.v1),
    v1Unit: s.v1Unit,
    c2: num(s.c2),
    c2Unit: s.c2Unit,
    v2: num(s.v2),
    v2Unit: s.v2Unit,
    mw: kindsDiffer ? num(s.mw) : undefined,
  });
  const answer = "value" in r ? sig(r.value) : undefined;
  const val = { c1: s.c1, v1: s.v1, c2: s.c2, v2: s.v2, [s.solveFor]: answer ?? "" };

  let text: string | undefined;
  if (answer !== undefined) {
    const V1 = num(val.v1) * volFactor(s.v1Unit);
    const V2 = num(val.v2) * volFactor(s.v2Unit);
    const stock = `${val.c1} ${short(s.c1Unit)}`;
    const final = `${val.c2} ${short(s.c2Unit)}`;
    text =
      `Add ${val.v1} ${volLabel(s.v1Unit)} of the ${stock} stock to ${niceVol(V2 - V1)} of diluent ` +
      `for ${val.v2} ${volLabel(s.v2Unit)} at ${final} (a 1:${sig(V2 / V1, 3)} dilution).`;
    if (V1 < 0.5e-6) text += "\nThat's under 0.5 µL — too small to pipette accurately. Make an intermediate dilution first.";
  }

  const field = (k: "c1" | "v1" | "c2" | "v2") => (s.solveFor === k ? (answer ?? "") : undefined);
  return (
    <Card title="Dilution (C₁V₁ = C₂V₂)" intro="How much stock to add to reach a final concentration. Units can differ — they're converted for you.">
      <SolveFor
        value={s.solveFor}
        onChange={(solveFor) => patch({ solveFor })}
        options={[
          ["v1", "Stock volume (V₁)"],
          ["v2", "Final volume (V₂)"],
          ["c2", "Final conc. (C₂)"],
          ["c1", "Stock conc. (C₁)"],
        ]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <NumField label="Stock concentration (C₁)" value={s.c1} onChange={(c1) => patch({ c1 })} unit={s.c1Unit} units={CONC_UNITS} onUnit={(c1Unit) => patch({ c1Unit })} solved={field("c1")} />
        <NumField label="Stock volume (V₁)" value={s.v1} onChange={(v1) => patch({ v1 })} unit={s.v1Unit} units={VOL_UNITS} onUnit={(v1Unit) => patch({ v1Unit })} solved={field("v1")} />
        <NumField label="Final concentration (C₂)" value={s.c2} onChange={(c2) => patch({ c2 })} unit={s.c2Unit} units={CONC_UNITS} onUnit={(c2Unit) => patch({ c2Unit })} solved={field("c2")} />
        <NumField label="Final volume (V₂)" value={s.v2} onChange={(v2) => patch({ v2 })} unit={s.v2Unit} units={VOL_UNITS} onUnit={(v2Unit) => patch({ v2Unit })} solved={field("v2")} />
        {kindsDiffer && (
          <NumField
            label="Molecular weight (g/mol)"
            value={s.mw}
            onChange={(mw) => patch({ mw })}
            hint="Needed to convert between molar (M) and mass (mg/mL, %) units. For proteins, use the MW in g/mol (66.4 kDa = 66,400)."
          />
        )}
      </div>
      <Answer text={text} error={"error" in r && allEntered ? r.error : undefined} />
    </Card>
  );
}
