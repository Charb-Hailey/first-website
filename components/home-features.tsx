import { Illuminate } from "@/components/illuminate";
import { cn } from "@/lib/utils";

export type Glyph =
  "entry" | "graph" | "fit" | "plate" | "qpcr" | "blot" | "merge" | "plan";

export const FEATURES: { glyph: Glyph; name: string; text: string; color: string }[] =
  [
    {
      glyph: "entry",
      name: "Notebook entries",
      text: "Methods, results and notes for each experiment. Keep them private or share them with friends.",
      color: "text-foreground",
    },
    {
      glyph: "graph",
      name: "Data tables and graphs",
      text: "Paste from Excel and get bar, dot or XY graphs with the right statistical test and significance brackets.",
      color: "text-data-2",
    },
    {
      glyph: "fit",
      name: "Curve fitting",
      text: "Linear regression and dose-response fits that report IC50 and EC50.",
      color: "text-data-1",
    },
    {
      glyph: "plate",
      name: "Plate maps",
      text: "Lay out 6- to 384-well plates, label samples and controls, plan serial dilutions.",
      color: "text-data-2",
    },
    {
      glyph: "qpcr",
      name: "qPCR analysis",
      text: "Import Ct values and get ΔΔCt fold change, with checks for replicates that disagree.",
      color: "text-data-3",
    },
    {
      glyph: "blot",
      name: "Westerns",
      text: "Plan lanes and loading volumes, annotate blot images and quantify bands against a loading control.",
      color: "text-foreground",
    },
    {
      glyph: "merge",
      name: "Channel merge",
      text: "Combine microscope channels, catch saturated pixels, measure colocalization and export a figure with a scale bar.",
      color: "text-data-4",
    },
    {
      glyph: "plan",
      name: "Protocols, ideas and calendar",
      text: "Keep the protocols you followed with each entry, track ideas, and schedule imaging days.",
      color: "text-data-1",
    },
  ];

export function FeatureGlyph({ glyph }: { glyph: Glyph }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  switch (glyph) {
    case "entry":
      return (
        <g {...common}>
          <path d="M6 5h20M6 11h28M6 17h24M6 23h14" />
        </g>
      );
    case "graph":
      return (
        <g fill="currentColor">
          <rect x="5" y="9" width="6" height="18" rx="1" />
          <rect x="15" y="13" width="6" height="14" rx="1" opacity="0.8" />
          <rect x="25" y="19" width="6" height="8" rx="1" opacity="0.6" />
          <path
            d="M8 5h20"
            stroke="currentColor"
            strokeWidth="1.2"
            fill="none"
          />
        </g>
      );
    case "fit":
      return (
        <g>
          <path d="M3 6c9 0 10 1 14 10s5 10 16 10" {...common} />
          {[
            [5, 7],
            [11, 7.5],
            [16, 13],
            [20, 21],
            [26, 24.5],
            [32, 25],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="1.6" fill="currentColor" />
          ))}
        </g>
      );
    case "plate":
      return (
        <g fill="currentColor">
          {Array.from({ length: 4 }, (_, r) =>
            Array.from({ length: 6 }, (_, c) => (
              <circle
                key={`${r}${c}`}
                cx={6 + c * 5.4}
                cy={6 + r * 5.6}
                r="1.9"
                opacity={c < 3 ? 1 : 0.25}
              />
            )),
          )}
        </g>
      );
    case "qpcr":
      return (
        <g {...common}>
          <path d="M3 25c8 0 10-1 13-7s6-12 17-12" />
          <path d="M3 25c11 0 13-1 16-6s5-9 14-9" opacity="0.55" />
          <path d="M3 17h30" strokeDasharray="2 3" opacity="0.5" />
        </g>
      );
    case "blot":
      return (
        <g fill="currentColor">
          {[5, 12, 19, 26].map((x, i) => (
            <rect
              key={x}
              x={x}
              y="8"
              width="5"
              height="3"
              rx="1.2"
              opacity={0.35 + i * 0.2}
            />
          ))}
          {[5, 12, 19, 26].map((x) => (
            <rect
              key={`b${x}`}
              x={x}
              y="19"
              width="5"
              height="3"
              rx="1.2"
              opacity="0.85"
            />
          ))}
        </g>
      );
    case "merge":
      return (
        <g style={{ isolation: "isolate" }} className="brand-mark">
          <circle cx="18" cy="11" r="7" fill="hsl(var(--data-1))" />
          <circle cx="14" cy="18" r="7" fill="hsl(var(--data-2))" />
          <circle cx="22" cy="18" r="7" fill="hsl(var(--data-3))" />
        </g>
      );
    case "plan":
      return (
        <g {...common}>
          <rect x="5" y="6" width="26" height="21" rx="2" />
          <path d="M5 12h26" />
          <circle cx="12" cy="18" r="1.4" fill="currentColor" />
          <circle cx="18" cy="18" r="1.4" fill="currentColor" />
          <circle cx="24" cy="22" r="1.4" fill="currentColor" />
        </g>
      );
  }
}

export function HomeFeatures() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-24 sm:px-6 md:py-32">
      <div className="grid gap-12 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-16">
        <div className="md:sticky md:top-24 md:self-start">
          <h2 className="text-3xl font-bold leading-[1.1] sm:text-4xl">
            One place for the whole experiment
          </h2>
          <p className="mt-5 max-w-[42ch] text-lg leading-relaxed text-muted-foreground">
            Write up what you did and what you found, then attach the data,
            plates, blots and images that go with it. Nothing drifts apart
            between a paper notebook, Excel, Fiji and Prism.
          </p>
        </div>
        <Illuminate className="surface rounded-xl">
          <ul className="divide-y border-y">
            {FEATURES.map((f) => (
              <li
                key={f.name}
                className="group grid grid-cols-[3rem_minmax(0,1fr)] items-start gap-4 px-2 py-6 sm:grid-cols-[3.5rem_minmax(0,1fr)]"
              >
                <svg
                  viewBox="0 0 36 32"
                  className={cn(
                    "emit mt-0.5 h-8 w-9 transition-transform duration-300 ease-out group-hover:scale-110",
                    f.color,
                  )}
                  aria-hidden="true"
                >
                  <FeatureGlyph glyph={f.glyph} />
                </svg>
                <div>
                  <h3 className="text-lg font-bold">{f.name}</h3>
                  <p className="mt-1 max-w-[60ch] leading-relaxed text-muted-foreground">
                    {f.text}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Illuminate>
      </div>
    </section>
  );
}
