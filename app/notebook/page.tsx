import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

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
      <p className="text-sm text-red-500">
        Couldn&apos;t load your notebook: {error.message}
      </p>
    );
  }

  if (!entries.length) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-foreground/60">
        No entries yet. Click <span className="font-medium">New entry</span> to write your first one.
      </div>
    );
  }

  return (
    <ul className="flex flex-col divide-y rounded-lg border">
      {entries.map((entry) => (
        <li key={entry.id}>
          <Link href={`/notebook/${entry.id}`} className="block p-4 hover:bg-accent">
            <div className="flex justify-between gap-4">
              <span className="font-medium">
                {entry.title}
                {entry.visibility === "friends" && (
                  <span className="ml-2 rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-normal text-blue-700 dark:text-blue-300">
                    Shared
                  </span>
                )}
              </span>
              <span className="text-xs text-foreground/50 whitespace-nowrap">
                {new Date(entry.updated_at).toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            </div>
            {(entry.results || entry.methods || entry.body) && (
              <p className="mt-1 text-sm text-foreground/60 line-clamp-2">
                {entry.results || entry.methods || entry.body}
              </p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function NotebookPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">My notebook</h1>
        <Button asChild>
          <Link href="/notebook/new">New entry</Link>
        </Button>
      </div>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading entries…</p>}>
        <EntryList />
      </Suspense>
    </div>
  );
}
