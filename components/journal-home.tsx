import { FEATURES, FeatureGlyph } from "@/components/home-features";
import { SiteNav } from "@/components/site-nav";
import { Button } from "@/components/ui/button";
import { hasEnvVars } from "@/lib/utils";
import Link from "next/link";

/** Home page in the Journal look: a front page with the tools listed like a table of contents. */
export function JournalHome({
  signedIn,
  spotlight,
}: {
  signedIn: boolean;
  spotlight: { url: string; name: string; entryId: string } | null;
}) {
  return (
    <div className="hidden journal:block">
      <SiteNav />
      <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
        <section className="grid items-start gap-x-14 gap-y-10 py-12 md:grid-cols-2 md:py-16">
          <div>
            <h1 className="text-4xl leading-[1.08] tracking-[-0.02em] sm:text-[3.25rem]">One place for the whole experiment</h1>
            <p className="prose-face mt-5 max-w-[46ch]">
              Write up what you did and what you found, then attach the data, plates, blots and images that go with it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-12 px-7 text-base">
                <Link href="/notebook">Open my notebook</Link>
              </Button>
              {!signedIn && hasEnvVars && (
                <Button asChild size="lg" variant="outline" className="h-12 px-7 text-base">
                  <Link href="/auth/sign-up">Create an account</Link>
                </Button>
              )}
            </div>
          </div>
          <figure>
            {spotlight ? (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
              <img src={spotlight.url} alt={spotlight.name} className="max-h-[26rem] w-full object-cover" />
            ) : (
              <ExampleCurve />
            )}
            <figcaption className="mt-3 border-t pt-3 text-[15px] text-muted-foreground">
              <strong className="font-semibold text-foreground">Figure 1.</strong>{" "}
              {spotlight ? (
                <>
                  Your latest merge,{" "}
                  <Link href={`/notebook/${spotlight.entryId}`} className="text-data-1 underline">
                    {spotlight.name}
                  </Link>
                  .
                </>
              ) : (
                "Example of a dose-response fit, drawn from a data table."
              )}
            </figcaption>
          </figure>
        </section>
        <h2 className="border-t border-foreground pt-4 text-2xl">What&apos;s inside</h2>
        <ul className="mt-5 grid gap-x-14 md:grid-cols-2">
          {FEATURES.map((f) => (
            <li key={f.name} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-4 border-t py-5">
              <svg viewBox="0 0 36 32" className="mt-0.5 h-7 w-8 text-data-1" aria-hidden="true">
                <FeatureGlyph glyph={f.glyph} />
              </svg>
              <div>
                <h3 className="text-xl leading-tight">{f.name}</h3>
                <p className="mt-1.5 leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const CURVE = (x: number) => 20 + 170 / (1 + Math.exp(-(x - 265) / 38));
const DOTS = [70, 125, 180, 235, 290, 345, 400, 455].map((x, i) => [x, Math.round((CURVE(x) + [5, -6, 6, -5, 8, -6, 4, -3][i]) * 10) / 10]);
const PATH = "M" + Array.from({ length: 58 }, (_, i) => 50 + i * 7.5).map((x) => `${x} ${CURVE(x).toFixed(1)}`).join("L");

function ExampleCurve() {
  return (
    <svg viewBox="0 0 500 250" className="h-auto w-full text-foreground" role="img" aria-label="Example dose-response curve falling as dose rises">
      <path d="M36 10V212H490" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d={PATH} fill="none" stroke="hsl(var(--data-1))" strokeWidth="2.5" />
      {DOTS.map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="5" fill="hsl(var(--data-1))" />
      ))}
      <g fontSize="15" fill="currentColor" textAnchor="middle">
        <text x="263" y="238">log [drug]</text>
        <text transform="translate(18 111) rotate(-90)">Viability</text>
      </g>
    </svg>
  );
}
