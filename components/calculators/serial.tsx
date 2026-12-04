"use client";

import { Answer, Card, NumField, useStored } from "@/components/calculators/shared";
import { CONC_UNITS, VOL_UNITS, concUnit, niceVol, num, serialDilution, sig, volFactor } from "@/lib/calculators";

const START = { start: "", startUnit: "uM", fold: "3", tubes: "8", vol: "100", volUnit: "uL" };
const short = (id: string) => concUnit(id).label.replace(/\s*\(.*\)$/, "");

export function SerialCalc() {
  const [s, set] = useStored("serial", START);
  const patch = (p: Partial<typeof START>) => set({ ...s, ...p });
  const r = serialDilution(num(s.start), num(s.fold), num(s.tubes), num(s.vol) * volFactor(s.volUnit));
  const u = short(s.startUnit);
  const entered = s.start.trim() && s.fold.trim() && s.tubes.trim() && s.vol.trim();

  const text =
    "rows" in r
      ? `${s.tubes}-point 1:${s.fold} serial dilution from ${s.start} ${u}: put ${niceVol(r.rows[1].diluentL)} of diluent in tubes 2–${s.tubes}, ` +
        `make ${niceVol(r.topL)} of the top concentration in tube 1, then move ${niceVol(r.transferL)} from each tube to the next, mixing well each time. ` +
        `Lowest concentration: ${sig(r.rows[r.rows.length - 1].conc)} ${u}.`
      : undefined;

  return (
    <Card title="Serial dilution" intro="A dilution series for a standard curve or dose-response. Each tube ends up with the volume you ask for.">
      <div className="grid gap-3 sm:grid-cols-2">
        <NumField label="Top concentration (tube 1)" value={s.start} onChange={(start) => patch({ start })} unit={s.startUnit} units={CONC_UNITS} onUnit={(startUnit) => patch({ startUnit })} />
        <NumField label="Dilution factor" value={s.fold} onChange={(fold) => patch({ fold })} hint="2 = 1:2 (halving), 10 = 1:10" />
        <NumField label="Number of tubes" value={s.tubes} onChange={(tubes) => patch({ tubes })} />
        <NumField label="Volume needed in each tube" value={s.vol} onChange={(vol) => patch({ vol })} unit={s.volUnit} units={VOL_UNITS} onUnit={(volUnit) => patch({ volUnit })} />
      </div>
      {"rows" in r ? (
        <Answer text={text}>
          <div className="overflow-x-auto">
            <table className="text-xs tabular-nums">
              <thead>
                <tr className="text-muted-foreground">
                  <th className="pr-4 text-left font-normal">Tube</th>
                  <th className="pr-4 text-right font-normal">Concentration ({u})</th>
                  <th className="pr-4 text-right font-normal">Dilution</th>
                  <th className="pr-4 text-right font-normal">Diluent</th>
                  <th className="text-right font-normal">Add from previous tube</th>
                </tr>
              </thead>
              <tbody>
                {r.rows.map((row) => (
                  <tr key={row.tube} className="border-t">
                    <td className="py-1 pr-4">{row.tube}</td>
                    <td className="py-1 pr-4 text-right font-medium">{sig(row.conc)}</td>
                    <td className="py-1 pr-4 text-right text-muted-foreground">{row.tube === 1 ? "stock" : `1:${sig(row.dilution)}`}</td>
                    <td className="py-1 pr-4 text-right">{row.tube === 1 ? `${niceVol(r.topL)} of top conc.` : niceVol(row.diluentL)}</td>
                    <td className="py-1 text-right">{row.tube === 1 ? "–" : niceVol(row.transferL)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Answer>
      ) : (
        <Answer error={entered ? r.error : undefined} />
      )}
    </Card>
  );
}
