"use client";

import { Answer, Card, NumField, selectClass, useStored } from "@/components/calculators/shared";
import { Button } from "@/components/ui/button";
import { cells, hemocytometer, num, seeding, sig, viability } from "@/lib/calculators";
import { cn } from "@/lib/utils";

/** Typical working volumes per well. */
const VESSELS: { id: string; label: string; ml: number }[] = [
  { id: "6", label: "6-well (2 mL)", ml: 2 },
  { id: "12", label: "12-well (1 mL)", ml: 1 },
  { id: "24", label: "24-well (0.5 mL)", ml: 0.5 },
  { id: "48", label: "48-well (0.25 mL)", ml: 0.25 },
  { id: "96", label: "96-well (100 µL)", ml: 0.1 },
  { id: "384", label: "384-well (50 µL)", ml: 0.05 },
  { id: "d10", label: "10 cm dish (10 mL)", ml: 10 },
  { id: "t75", label: "T75 flask (15 mL)", ml: 15 },
];

const START = {
  squares: ["", "", "", ""],
  dilution: "2",
  dead: "",
  perMl: "",
  perWell: "",
  volPerWell: "0.1",
  wells: "",
  extra: "10",
};

export function CellsCalc() {
  const [s, set] = useStored("cells", START);
  const patch = (p: Partial<typeof START>) => set({ ...s, ...p });

  const counts = s.squares.map(num).filter((x) => Number.isFinite(x));
  const count = hemocytometer(counts, num(s.dilution));
  const live = counts.reduce((a, b) => a + b, 0);
  const via = s.dead.trim() ? viability(live, num(s.dead)) : NaN;

  const seed = seeding(num(s.perMl), num(s.perWell), num(s.volPerWell), num(s.wells), num(s.extra));
  const seedEntered = s.perMl.trim() && s.perWell.trim() && s.volPerWell.trim() && s.wells.trim();
  const vessel = VESSELS.find((v) => v.ml === num(s.volPerWell))?.id ?? "";

  const countText =
    "perMl" in count
      ? `Hemocytometer: ${counts.length} squares, mean ${sig(count.mean, 3)} cells/square × ${s.dilution} (dilution) × 10⁴ = ${cells(count.perMl)} cells/mL` +
        (Number.isFinite(via) ? `; viability ${sig(via, 3)}%.` : ".")
      : undefined;

  const seedText =
    "totalMl" in seed
      ? `Mix ${sig(seed.suspensionMl, 3)} mL of cells (${cells(num(s.perMl))}/mL) with ${sig(seed.mediumMl, 3)} mL of medium (${sig(seed.totalMl, 3)} mL total), ` +
        `then add ${sig(num(s.volPerWell), 3)} mL per well for ${cells(num(s.perWell))} cells/well across ${s.wells} wells (+${s.extra || 0}% extra).`
      : undefined;

  return (
    <div className="flex flex-col gap-6">
      <Card title="Cell count" intro="Count the live cells in each large corner square of the hemocytometer (each holds 0.1 µL).">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {s.squares.map((v, i) => (
            <NumField key={i} label={`Square ${i + 1}`} value={v} onChange={(x) => patch({ squares: s.squares.map((y, j) => (j === i ? x : y)) })} />
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumField label="Dilution before counting" value={s.dilution} onChange={(dilution) => patch({ dilution })} hint="2 if you mixed cells 1:1 with trypan blue; 1 if undiluted." />
          <NumField label="Dead (blue) cells, all squares — optional" value={s.dead} onChange={(dead) => patch({ dead })} hint="Gives % viability." />
        </div>
        {"perMl" in count ? (
          <Answer text={countText}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-base">
                <b className="tabular-nums">{cells(count.perMl)}</b> live cells/mL
                {Number.isFinite(via) && <span className="text-muted-foreground"> · {sig(via, 3)}% viable</span>}
              </p>
              <Button type="button" size="sm" variant="outline" onClick={() => patch({ perMl: String(Math.round(count.perMl)) })}>
                Use for seeding ↓
              </Button>
            </div>
          </Answer>
        ) : null}
      </Card>

      <Card title="Cell seeding" intro="How much cell suspension and medium to mix so every well gets the same number of cells.">
        <div className="grid gap-3 sm:grid-cols-2">
          <NumField label="Your cells (cells/mL)" value={s.perMl} onChange={(perMl) => patch({ perMl })} placeholder="e.g. 1.2e6" hint="Type 1.2e6 for 1.2 × 10⁶." />
          <NumField label="Cells per well" value={s.perWell} onChange={(perWell) => patch({ perWell })} placeholder="e.g. 5e3" />
          <label className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">Plate or dish</span>
            <select
              className={selectClass}
              value={vessel}
              onChange={(e) => {
                const v = VESSELS.find((x) => x.id === e.target.value);
                if (v) patch({ volPerWell: String(v.ml) });
              }}
            >
              <option value="">Custom volume</option>
              {VESSELS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <NumField label="Medium per well (mL)" value={s.volPerWell} onChange={(volPerWell) => patch({ volPerWell })} />
          <NumField label="Number of wells or dishes" value={s.wells} onChange={(wells) => patch({ wells })} />
          <NumField label="Extra for pipetting loss (%)" value={s.extra} onChange={(extra) => patch({ extra })} hint="10% is typical." />
        </div>
        {"totalMl" in seed ? (
          <Answer text={seedText}>
            <div className={cn("grid gap-2 tabular-nums sm:grid-cols-3")}>
              <p>
                Cell suspension: <b>{sig(seed.suspensionMl, 3)} mL</b>
              </p>
              <p>
                Medium: <b>{sig(seed.mediumMl, 3)} mL</b>
              </p>
              <p>
                Total cells needed: <b>{cells(seed.cellsTotal)}</b>
              </p>
            </div>
          </Answer>
        ) : (
          <Answer error={seedEntered ? seed.error : undefined} />
        )}
      </Card>
    </div>
  );
}
