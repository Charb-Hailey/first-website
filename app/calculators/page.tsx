import { Calculators } from "@/components/calculators/calculators";
import { SpecimenBanner } from "@/components/specimen-banner";

export const metadata = { title: "Calculators" };

export default function CalculatorsPage() {
  return (
    <div className="flex flex-col gap-6">
      <SpecimenBanner seed={6} title="Calculators" description="Molarity, dilutions, buffer recipes, serial dilutions and cell seeding." />
      <Calculators />
    </div>
  );
}
