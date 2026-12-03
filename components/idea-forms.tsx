"use client";

import type { IdeaFormState } from "@/app/ideas/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IDEA_STATUSES, STATUS_LABEL, type IdeaStatus } from "@/lib/ideas";
import { SharingSelect } from "@/components/sharing-select";
import { useActionState } from "react";

type Action = (prev: IdeaFormState, formData: FormData) => Promise<IdeaFormState>;

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const textareaClass =
  "w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm leading-relaxed shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function Status({ state }: { state: IdeaFormState }) {
  return (
    <>
      {state.message && <span className="text-sm text-foreground/60">{state.message}</span>}
      {state.error && <span className="text-sm text-destructive">{state.error}</span>}
    </>
  );
}

function StatusSelect({ defaultValue }: { defaultValue: IdeaStatus }) {
  return (
    <select name="status" defaultValue={defaultValue} className={selectClass} aria-label="Status">
      {IDEA_STATUSES.map((s) => (
        <option key={s} value={s}>
          {STATUS_LABEL[s]}
        </option>
      ))}
    </select>
  );
}

/** Quick-add box at the top of the Ideas page. The form clears itself after a successful add. */
export function NewIdeaForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="rounded-lg border p-4 flex flex-col gap-3">
      <Input name="title" placeholder="New idea… e.g. Try CRISPRi knockdown of gene X" maxLength={200} required />
      <textarea
        name="details"
        rows={2}
        placeholder="Why it might work, what you'd need… (optional)"
        className={textareaClass}
      />
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] items-center">
        <Input name="tags" placeholder="Tags, comma separated (e.g. follow-up, imaging)" />
        <StatusSelect defaultValue="someday" />
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add idea"}
        </Button>
      </div>
      <Status state={state} />
    </form>
  );
}

export function EditIdeaForm({
  action,
  idea,
}: {
  action: Action;
  idea: { title: string; details: string; status: IdeaStatus; tags: string[]; visibility: string };
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="grid gap-2">
        <Label htmlFor="title">Idea</Label>
        <Input id="title" name="title" defaultValue={idea.title} maxLength={200} required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="details">Details</Label>
        <textarea
          id="details"
          name="details"
          rows={6}
          defaultValue={idea.details}
          placeholder="Hypothesis, approach, what you'd need, open questions…"
          className={textareaClass}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <div className="grid gap-2">
          <Label htmlFor="tags">Tags</Label>
          <Input id="tags" name="tags" defaultValue={idea.tags.join(", ")} placeholder="comma separated" />
        </div>
        <div className="grid gap-2">
          <Label>Status</Label>
          <StatusSelect defaultValue={idea.status} />
        </div>
      </div>
      <SharingSelect defaultValue={idea.visibility} what="idea" />
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function CommentForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <textarea
        name="body"
        rows={3}
        maxLength={5000}
        required
        placeholder="Add a comment — a new thought, a paper to read, a result that changes things…"
        className={textareaClass}
      />
      <div className="flex items-center gap-4">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Posting…" : "Comment"}
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}
