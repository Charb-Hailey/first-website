"use client";

import { Answer, Card, NumField, ReagentPicker, SolveFor, useStored } from "@/components/calculators/shared";
import { Input } from "@/components/ui/input";
import { CONC_UNITS, MASS_UNITS, VOL_UNITS, concUnit, num, sig, solveMolarity, type MolarityInput } from "@/lib/calculators";

const label = (list: readonly { id: string; label: string }[], id: string) => list.find((u) => u.id === id)?.label ?? id;
// "µg/mL (= ng/µL)" → "µg/mL" in sentences
const short = (s: string) => s.replace(/\s*\(.*\)$/, "");

const START = {
  solveFor: "mass" as MolarityInput["solveFor"],
  name: "",
  mw: "",
  mass: "",
  massUnit: "g",
  conc: "",
  concUnit: "M",
  vol: "",
  volUnit: "mL",
};

export function MolarityCalc() {
  const [s, set] = useStored("molarity", START);
  const patch = (p: Partial<typeof START>) => set({ ...s, ...p });
  const kind = concUnit(s.concUnit).kind;
  const needsMw = kind === "molar";

  const allEntered = (["mass", "conc", "vol"] as const).filter((k) => k !== s.solveFor).every((k) => s[k].trim());
  const r = solveMolarity({
    solveFor: s.solveFor,
    mass: num(s.mass),
    massUnit: s.massUnit,
    conc: num(s.conc),
    concUnit: s.concUnit,
    vol: num(s.vol),
    volUnit: s.volUnit,
    mw: num(s.mw),
  });
  const answer = "value" in r ? sig(r.value) : undefined;
  const what = s.name.trim() || "the reagent";
  const mass = `${s.solveFor === "mass" ? answer : s.mass} ${label(MASS_UNITS, s.massUnit)}`;
  const conc = `${s.solveFor === "conc" ? answer : s.conc} ${short(label(CONC_UNITS, s.concUnit))}`;
  const vol = `${s.solveFor === "vol" ? answer : s.vol} ${label(VOL_UNITS, s.volUnit)}`;
  const text =
    answer === undefined
      ? undefined
      : s.solveFor === "conc"
        ? `${mass} of ${what} in ${vol} is ${conc}.`
        : `To make ${vol} of ${conc} ${what}, weigh ${mass}${needsMw && s.mw ? ` (MW ${s.mw} g/mol)` : ""}, dissolve it in a little less than ${vol} of solvent, then bring the volume up to ${vol}.`;

  return (
    <Card title="Molarity" intro="Mass = concentration × volume × molecular weight. Fill in what you know; the highlighted box is the answer.">
      <SolveFor
        value={s.solveFor}
        onChange={(solveFor) => patch({ solveFor })}
        options={[
          ["mass", "Mass to weigh"],
          ["conc", "Concentration"],
          ["vol", "Volume"],
        ]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Reagent (optional)</span>
          <div className="flex gap-1.5">
            <Input value={s.name} onChange={(e) => patch({ name: e.target.value })} placeholder="e.g. NaCl" className="min-w-0" />
            <ReagentPicker className="w-36 shrink-0" onPick={(x) => patch({ name: x.name, mw: String(x.mw) })} />
          </div>
        </label>
        <NumField
          label="Molecular weight (g/mol)"
          value={s.mw}
          onChange={(mw) => patch({ mw })}
          placeholder={needsMw ? "on the bottle" : "not needed for mg/mL or %"}
          hint={needsMw ? "Use the formula weight on your bottle — hydrates (·6H₂O) weigh more." : undefined}
        />
        <NumField
          label="Mass"
          value={s.mass}
          onChange={(mass) => patch({ mass })}
          unit={s.massUnit}
          units={MASS_UNITS}
          onUnit={(massUnit) => patch({ massUnit })}
          solved={s.solveFor === "mass" ? (answer ?? "") : undefined}
        />
        <NumField
          label="Concentration"
          value={s.conc}
          onChange={(conc) => patch({ conc })}
          unit={s.concUnit}
          units={CONC_UNITS.filter((u) => u.kind !== "x")}
          onUnit={(concUnit) => patch({ concUnit })}
          solved={s.solveFor === "conc" ? (answer ?? "") : undefined}
        />
        <NumField
          label="Final volume"
          value={s.vol}
          onChange={(vol) => patch({ vol })}
          unit={s.volUnit}
          units={VOL_UNITS}
          onUnit={(volUnit) => patch({ volUnit })}
          solved={s.solveFor === "vol" ? (answer ?? "") : undefined}
        />
      </div>
      <Answer text={text} error={"error" in r && allEntered ? r.error : undefined} />
    </Card>
  );
}
