"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EntryFormState } from "@/app/notebook/actions";
import { useActionState } from "react";

type Props = {
  action: (prev: EntryFormState, formData: FormData) => Promise<EntryFormState>;
  defaultTitle?: string;
  defaultBody?: string;
  submitLabel: string;
};

export function EntryForm({ action, defaultTitle = "", defaultBody = "", submitLabel }: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <div className="grid gap-2">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          name="title"
          defaultValue={defaultTitle}
          placeholder="e.g. Western blot – GAPDH loading control"
          maxLength={200}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="body">Notes</Label>
        <textarea
          id="body"
          name="body"
          defaultValue={defaultBody}
          rows={16}
          placeholder="Protocol, observations, results…"
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm font-mono leading-relaxed shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {state.message && <span className="text-sm text-foreground/60">{state.message}</span>}
        {state.error && <span className="text-sm text-red-500">{state.error}</span>}
      </div>
    </form>
  );
}
