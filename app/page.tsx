import { JournalHome } from "@/components/journal-home";
import { NotJournal } from "@/components/not-journal";
import { SpecimenCanvas, SpecimenControls, SpecimenProvider } from "@/components/specimen";
import { HomeFeatures } from "@/components/home-features";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { cn, hasEnvVars } from "@/lib/utils";
import Link from "next/link";
import { Suspense } from "react";

type Spotlight = { url: string; name: string; entryId: string };

/** Signed-in visitor and their most recent saved merge, if the fluorescence table exists yet. */
async function getVisitor(): Promise<{
  signedIn: boolean;
  spotlight: Spotlight | null;
}> {
  if (!hasEnvVars) return { signedIn: false, spotlight: null };
  try {
    const supabase = await createClient();
    const { data: claims } = await supabase.auth.getClaims();
    const me = claims?.claims?.sub;
    if (!me) return { signedIn: false, spotlight: null };
    const { data: rows, error } = await supabase
      .from("entry_fluor")
      .select("name, entry_id, data, updated_at")
      .eq("user_id", me)
      .not("data->>composite", "is", null)
      .order("updated_at", { ascending: false })
      .limit(1);
    const row = rows?.[0];
    const path =
      typeof row?.data?.composite === "string" ? row.data.composite : null;
    if (error || !row || !path) return { signedIn: true, spotlight: null };
    const { data: signed } = await supabase.storage
      .from("fluor")
      .createSignedUrl(path, 60 * 60);
    if (!signed?.signedUrl) return { signedIn: true, spotlight: null };
    return {
      signedIn: true,
      spotlight: {
        url: signed.signedUrl,
        name: row.name,
        entryId: row.entry_id,
      },
    };
  } catch {
    return { signedIn: false, spotlight: null };
  }
}

async function VisitorHero() {
  const visitor = await getVisitor();
  return <Hero {...visitor} />;
}

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      {/* The simulated field prerenders; who's visiting (and their latest merge) streams in after. */}
      <Suspense fallback={<Hero signedIn={false} spotlight={null} />}>
        <VisitorHero />
      </Suspense>
      <div className="journal:hidden">
        <HomeFeatures />
      </div>
      <SiteFooter />
    </div>
  );
}

function Hero({ signedIn, spotlight }: { signedIn: boolean; spotlight: Spotlight | null }) {
  // Her own merge is a fluorescence image, so the hero stays in dark field while it shows.
  // The section is taller than the screen: the first stretch of scrolling racks focus down
  // through the specimen while it stays pinned, and the text (on the near plane) defocuses with it.
  return (
    <>
    <JournalHome signedIn={signedIn} spotlight={spotlight} />
    <SpecimenProvider hasImage={!!spotlight}>
      <section data-specimen-scroll className={cn("journal:hidden relative h-[175svh] bg-background text-foreground", spotlight && "dark")}>
        <div className="sticky top-0 h-[100svh] min-h-[600px] overflow-hidden">
          <NotJournal>
            <SpecimenCanvas imageUrl={spotlight?.url} className="absolute inset-0 h-full w-full touch-pan-y" />
          </NotJournal>
          <div aria-hidden="true" className="hero-scrim pointer-events-none absolute inset-0" />
          <SiteNav overlay />

          <div className="pointer-events-none absolute inset-x-0 bottom-0">
            <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-8 sm:px-6 sm:pb-12 md:flex-row md:items-end md:justify-between">
              <div className="near-plane pointer-events-auto max-w-2xl">
                <h1 className="hero-title text-[clamp(3.4rem,10vw,6rem)] font-extrabold leading-[0.9] tracking-[-0.038em]">
                  Lab Notebook
                </h1>
                <p className="mt-5 max-w-[34ch] text-lg leading-relaxed text-foreground/80 sm:text-xl">
                  Notes, data, analysis and figures for every experiment, in one place.
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <Button asChild size="lg" className="h-12 px-7 text-[15px]">
                    <Link href="/notebook">Open my notebook</Link>
                  </Button>
                  {!signedIn && hasEnvVars && (
                    <Button asChild size="lg" variant="outline" className="h-12 bg-background/40 px-7 text-[15px] backdrop-blur-sm">
                      <Link href="/auth/sign-up">Create an account</Link>
                    </Button>
                  )}
                </div>
              </div>

              <div className="pointer-events-auto flex flex-col gap-3 md:items-end">
                {spotlight ? (
                  <p className="specimen-panel max-w-[30ch] rounded-xl px-4 py-3 text-sm text-muted-foreground">
                    Your latest merge:{" "}
                    <Link href={`/notebook/${spotlight.entryId}`} className="font-semibold text-foreground underline-offset-4 hover:underline">
                      {spotlight.name}
                    </Link>
                  </p>
                ) : (
                  <>
                    <NotJournal>
                      <SpecimenControls className="hidden sm:block" />
                    </NotJournal>
                    <p className="max-w-[34ch] text-xs leading-relaxed text-muted-foreground md:text-right">
                      <span className="hidden dark:inline">
                        Simulated cells. Run the cursor across them to bleach the signal and watch it diffuse back; scroll
                        to focus down through the specimen.
                      </span>
                      <span className="dark:hidden">Simulated cells, stained like an H&amp;E section. Scroll to focus through it.</span>
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </SpecimenProvider>
    </>
  );
}
