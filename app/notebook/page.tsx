import { SpecimenBanner } from "@/components/specimen-banner";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EntryFrontPage, FRONT_PAGE_COUNT } from "@/components/entry-front-page";
import { entryFigures } from "@/lib/entry-figures";

async function EntryList() {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");

  const { data: entries, error } = await supabase
    .from("notebook_entries")
    .select("id, title, methods, results, body, visibility, updated_at")
    .eq("user_id", claims.claims.sub)
    .order("updated_at", { ascending: false });

  if (error) {
    return (
      <p className="text-sm text-destructive">
        Couldn&apos;t load your notebook: {error.message}
      </p>
    );
  }

  if (!entries.length) {
    return (
      <div className="rounded-lg border border-dashed px-6 py-14 text-center">
        <p className="font-semibold">No entries yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Write up your first experiment: what you did, what you found, and the data that goes with it.
        </p>
        <Button asChild className="mt-5">
          <Link href="/notebook/new">New entry</Link>
        </Button>
      </div>
    );
  }

  const figures = await entryFigures(
    supabase,
    entries.slice(0, FRONT_PAGE_COUNT).map((e) => e.id),
  );
  return <EntryFrontPage entries={entries} figures={figures} />;
}

export default function NotebookPage() {
  return (
    <div className="flex flex-col gap-6">
      <SpecimenBanner
        seed={1}
        title="My notebook"
        description="Every experiment, with its data, plates, blots and images."
        action={
          <Button asChild>
            <Link href="/notebook/new">New entry</Link>
          </Button>
        }
      />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading entries…</p>}>
        <EntryList />
      </Suspense>
    </div>
  );
}
