"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EntryFormState } from "@/app/notebook/actions";
import { SharingSelect } from "@/components/sharing-select";
import { useActionState } from "react";

type Props = {
  action: (prev: EntryFormState, formData: FormData) => Promise<EntryFormState>;
  defaultTitle?: string;
  defaultMethods?: string;
  defaultResults?: string;
  defaultBody?: string;
  defaultVisibility?: string;
  submitLabel: string;
};

const textareaClass =
  "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm leading-relaxed shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function Section({
  name,
  label,
  hint,
  placeholder,
  defaultValue,
  rows,
}: {
  name: string;
  label: string;
  hint: string;
  placeholder: string;
  defaultValue: string;
  rows: number;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <Label htmlFor={name} className="text-base font-semibold">
          {label}
        </Label>
        <span className="text-xs text-foreground/50">{hint}</span>
      </div>
      <textarea
        id={name}
        name={name}
        defaultValue={defaultValue}
        rows={rows}
        placeholder={placeholder}
        className={textareaClass}
      />
    </div>
  );
}

export function EntryForm({
  action,
  defaultTitle = "",
  defaultMethods = "",
  defaultResults = "",
  defaultBody = "",
  defaultVisibility = "private",
  submitLabel,
}: Props) {
  const [state, formAction, pending] = useActionState(action, {});

  return (
    <form action={formAction} className="flex flex-col gap-6">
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
      <Section
        name="methods"
        label="Methods"
        hint="What you did"
        placeholder="Samples, reagents, concentrations, protocol steps, deviations…"
        defaultValue={defaultMethods}
        rows={8}
      />
      <Section
        name="results"
        label="Results"
        hint="What you found"
        placeholder="Observations, measurements, interpretation…"
        defaultValue={defaultResults}
        rows={8}
      />
      <Section
        name="body"
        label="General notes"
        hint="Anything else"
        placeholder="Troubleshooting, reminders, next steps…"
        defaultValue={defaultBody}
        rows={5}
      />
      <SharingSelect defaultValue={defaultVisibility} what="entry" />
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {state.message && <span className="text-sm text-foreground/60">{state.message}</span>}
        {state.error && <span className="text-sm text-destructive">{state.error}</span>}
      </div>
    </form>
  );
}
