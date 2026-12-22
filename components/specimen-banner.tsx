import { NotJournal } from "@/components/not-journal";
import { SpecimenCanvas, SpecimenProvider } from "@/components/specimen";

/**
 * Section header on a strip of live specimen: each part of the notebook opens on its own field of
 * cells (a different seed per section), with the page title over it. In the Journal look it is just the title.
 */
export function SpecimenBanner({
  title,
  description,
  seed,
  action,
}: {
  title: string;
  description?: string;
  seed: number;
  action?: React.ReactNode;
}) {
  return (
    <header className="glass relative isolate overflow-hidden rounded-2xl border bg-card journal:overflow-visible journal:!border-0 journal:border-b journal:!bg-transparent journal:mb-4">
      <NotJournal>
      <SpecimenProvider>
        <SpecimenCanvas seed={seed} density={1.6} cellScale={0.62} intro={false} className="absolute inset-0 -z-10 h-full w-full" />
      </SpecimenProvider>
      </NotJournal>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 journal:hidden -z-10 [background:linear-gradient(90deg,hsl(var(--background)/0.88)_0%,hsl(var(--background)/0.55)_34%,hsl(var(--background)/0.05)_68%,transparent_100%),linear-gradient(0deg,hsl(var(--background)/0.5),transparent_55%)]"
      />
      <div className="flex min-h-[11rem] flex-col justify-end gap-4 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8 journal:min-h-0 journal:p-0 sm:journal:p-0">
        <div>
          <h1 className="hero-title text-4xl font-extrabold leading-none tracking-[-0.03em] sm:text-5xl">{title}</h1>
          {description && <p className="mt-3 max-w-[48ch] text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </header>
  );
}
