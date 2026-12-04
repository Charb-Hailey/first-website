"use client";

import { CellsCalc } from "@/components/calculators/cells";
import { DilutionCalc } from "@/components/calculators/dilution";
import { MolarityCalc } from "@/components/calculators/molarity";
import { RecipeCalc } from "@/components/calculators/recipe";
import { SerialCalc } from "@/components/calculators/serial";
import { useStored } from "@/components/calculators/shared";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "molarity", label: "Molarity", Calc: MolarityCalc },
  { id: "dilution", label: "Dilution C₁V₁", Calc: DilutionCalc },
  { id: "recipe", label: "Buffer recipe", Calc: RecipeCalc },
  { id: "serial", label: "Serial dilution", Calc: SerialCalc },
  { id: "cells", label: "Cell counting & seeding", Calc: CellsCalc },
] as const;

export function Calculators() {
  const [s, set] = useStored("tab", { tab: "molarity" as string });
  const current = TABS.find((t) => t.id === s.tab) ?? TABS[0];
  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" className="flex flex-wrap gap-1 border-b">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === current.id}
            onClick={() => set({ tab: t.id })}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              t.id === current.id ? "border-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <current.Calc />
      <p className="text-xs text-muted-foreground">
        Your numbers are remembered in this browser only. Use Copy to paste a result into a notebook entry&apos;s Methods.
      </p>
    </div>
  );
}
