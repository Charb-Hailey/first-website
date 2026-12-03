import { EntryForm } from "@/components/entry-form";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { deleteEntry, updateEntry } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function EntryEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/auth/login");

  const { data: entry } = await supabase
    .from("notebook_entries")
    .select("id, title, body, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (!entry) notFound();

  return (
    <>
      <p className="text-xs text-foreground/50">
        Created {new Date(entry.created_at).toLocaleString()} · Last edited{" "}
        {new Date(entry.updated_at).toLocaleString()}
      </p>
      <EntryForm
        action={updateEntry.bind(null, entry.id)}
        defaultTitle={entry.title}
        defaultBody={entry.body}
        submitLabel="Save"
      />
      <form action={deleteEntry.bind(null, entry.id)} className="border-t pt-6">
        <Button type="submit" variant="destructive" size="sm">
          Delete entry
        </Button>
      </form>
    </>
  );
}

export default function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/notebook" className="text-sm text-foreground/60 hover:text-foreground">
        ← Back to notebook
      </Link>
      <Suspense fallback={<p className="text-sm text-foreground/50">Loading entry…</p>}>
        <EntryEditor params={params} />
      </Suspense>
    </div>
  );
}
