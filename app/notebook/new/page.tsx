import { EntryForm } from "@/components/entry-form";
import Link from "next/link";
import { createEntry } from "../actions";

export default function NewEntryPage() {
  return (
    <div className="flex flex-col gap-6">
      <Link href="/notebook" className="text-sm text-foreground/60 hover:text-foreground">
        ← Back to notebook
      </Link>
      <h1 className="text-3xl font-extrabold tracking-[-0.025em]">New entry</h1>
      <EntryForm action={createEntry} submitLabel="Create entry" />
      <p className="text-xs text-foreground/50">
        After you create the entry, you can add data tables and graphs to it.
      </p>
    </div>
  );
}
