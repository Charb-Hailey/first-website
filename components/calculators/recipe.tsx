"use client";

import { Answer, Card, NumField, selectClass, useStored } from "@/components/calculators/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CONC_UNITS, REAGENTS, VOL_UNITS, concUnit, niceMass, niceVol, num, solveRecipe, type RecipeComponent } from "@/lib/calculators";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";

type Row = { name: string; source: "stock" | "solid"; final: string; finalUnit: string; stock: string; stockUnit: string; mw: string };

const blank = (): Row => ({ name: "", source: "stock", final: "", finalUnit: "mM", stock: "", stockUnit: "M", mw: "" });

/** Example: RIPA-style lysis buffer, so the table isn't empty the first time. */
const EXAMPLE: Row[] = [
  { name: "Tris-HCl pH 7.4", source: "stock", final: "50", finalUnit: "mM", stock: "1", stockUnit: "M", mw: "" },
  { name: "NaCl", source: "solid", final: "150", finalUnit: "mM", stock: "", stockUnit: "M", mw: "58.44" },
  { name: "EDTA", source: "stock", final: "1", finalUnit: "mM", stock: "0.5", stockUnit: "M", mw: "" },
  { name: "SDS", source: "stock", final: "0.1", finalUnit: "%", stock: "10", stockUnit: "%", mw: "" },
];

const START = { title: "", vol: "100", volUnit: "mL", rows: EXAMPLE };
const short = (id: string) => concUnit(id).label.replace(/\s*\(.*\)$/, "");

export function RecipeCalc() {
  const [s, set] = useStored("recipe", START);
  const patch = (p: Partial<typeof START>) => set({ ...s, ...p });
  const setRow = (i: number, p: Partial<Row>) => patch({ rows: s.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) });

  const comps: RecipeComponent[] = s.rows.map((r) => ({
    name: r.name,
    source: r.source,
    final: num(r.final),
    finalUnit: r.finalUnit,
    stock: num(r.stock),
    stockUnit: r.stockUnit,
    mw: num(r.mw),
  }));
  const res = solveRecipe(num(s.vol), s.volUnit, comps);
  const total = `${s.vol} ${VOL_UNITS.find((u) => u.id === s.volUnit)?.label}`;
  const volOk = num(s.vol) > 0;

  const amount = (i: number) => {
    const l = res.lines[i];
    const r = s.rows[i];
    if (!volOk || (!r.final.trim() && !r.stock.trim())) return null;
    if (!l.ok) return <span className="text-xs text-muted-foreground">{l.error}</span>;
    return <span className="font-semibold tabular-nums">{l.kind === "mass" ? `weigh ${niceMass(l.grams)}` : `add ${niceVol(l.liters)}`}</span>;
  };

  const ready = volOk && s.rows.length > 0 && res.lines.every((l) => l.ok) && !res.error;
  const text = ready
    ? [
        `${s.title.trim() || "Buffer"} — ${total}`,
        ...res.lines.map((l, i) => {
          const r = s.rows[i];
          const fin = `${r.final} ${short(r.finalUnit)}`;
          if (!l.ok) return "";
          return l.kind === "mass"
            ? `• ${l.name} (${fin}): weigh ${niceMass(l.grams)}${r.mw ? ` (MW ${r.mw})` : ""}`
            : `• ${l.name} (${fin}): ${niceVol(l.liters)} of ${r.stock} ${short(r.stockUnit)} stock`;
        }),
        `• Water: to ${total} (about ${niceVol(res.waterL)})`,
      ].join("\n")
    : undefined;

  return (
    <Card
      title="Buffer recipe"
      intro="List every component with its final concentration. Choose Stock solution to pipette from a concentrated stock, or Powder to weigh it out."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-muted-foreground">Name (optional)</span>
          <Input value={s.title} onChange={(e) => patch({ title: e.target.value })} placeholder="e.g. RIPA lysis buffer" />
        </label>
        <NumField label="Total volume to make" value={s.vol} onChange={(vol) => patch({ vol })} unit={s.volUnit} units={VOL_UNITS} onUnit={(volUnit) => patch({ volUnit })} />
      </div>

      <datalist id="calc-reagents">
        {REAGENTS.map((x) => (
          <option key={x.name} value={x.name} />
        ))}
      </datalist>
      <div className="flex flex-col gap-2">
        {s.rows.map((r, i) => (
          <div key={i} className="grid gap-x-3 gap-y-2 rounded-lg border p-3 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-xs text-muted-foreground">Component</span>
              <Input
                value={r.name}
                list="calc-reagents"
                onChange={(e) => {
                  const hit = REAGENTS.find((x) => x.name === e.target.value);
                  setRow(i, hit ? { name: hit.name, mw: String(hit.mw) } : { name: e.target.value });
                }}
                placeholder="e.g. NaCl"
                className="min-w-0"
              />
            </label>
            <div className="flex items-end gap-2">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-xs text-muted-foreground">From</span>
                <select className={selectClass} value={r.source} onChange={(e) => setRow(i, { source: e.target.value as Row["source"] })}>
                  <option value="stock">Stock solution</option>
                  <option value="solid">Powder</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => patch({ rows: s.rows.filter((_, j) => j !== i) })}
                className="mb-0.5 rounded-md p-2 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                aria-label={`Remove ${r.name || "component"}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <NumField label="Final conc." value={r.final} onChange={(final) => setRow(i, { final })} unit={r.finalUnit} units={CONC_UNITS} onUnit={(finalUnit) => setRow(i, { finalUnit })} />
            {r.source === "stock" ? (
              <NumField label="Stock conc." value={r.stock} onChange={(stock) => setRow(i, { stock })} unit={r.stockUnit} units={CONC_UNITS} onUnit={(stockUnit) => setRow(i, { stockUnit })} />
            ) : (
              <NumField label="MW (g/mol)" value={r.mw} onChange={(mw) => setRow(i, { mw })} placeholder={concUnit(r.finalUnit).kind === "molar" ? "needed" : "not needed"} />
            )}
            {r.source === "stock" && concUnit(r.stockUnit).kind !== concUnit(r.finalUnit).kind && concUnit(r.finalUnit).kind !== "x" && concUnit(r.stockUnit).kind !== "x" && (
              <div className="sm:col-span-2">
                <NumField label="MW (g/mol) — to convert between M and mg/mL" value={r.mw} onChange={(mw) => setRow(i, { mw })} />
              </div>
            )}
            <div className="text-sm sm:col-span-2">{amount(i)}</div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => patch({ rows: [...s.rows, blank()] })}>
            Add component
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => patch({ title: "", rows: [blank()] })}>
            Clear
          </Button>
        </div>
      </div>

      {volOk && s.rows.length > 0 && (
        <p className={cn("text-sm", res.error && "text-destructive")}>
          {res.error ?? (
            <>
              Water: bring to <b>{total}</b> (about <b className="tabular-nums">{niceVol(res.waterL)}</b>). Dissolve powders in ~80% of the water first, adjust pH, then fill to volume.
            </>
          )}
        </p>
      )}
      <Answer text={text} />
    </Card>
  );
}
