"use client";

import { saveProfile, sendFriendRequest, type FriendFormState } from "@/app/friends/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useActionState } from "react";

function Status({ state }: { state: FriendFormState }) {
  return (
    <>
      {state.message && <span className="text-sm text-foreground/60">{state.message}</span>}
      {state.error && <span className="text-sm text-destructive">{state.error}</span>}
    </>
  );
}

export function ProfileForm({ username = "", displayName = "" }: { username?: string; displayName?: string }) {
  const [state, action, pending] = useActionState(saveProfile, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            name="username"
            defaultValue={username}
            placeholder="e.g. hailey_lab"
            pattern="@?[a-zA-Z0-9_]{3,20}"
            required
          />
          <span className="text-xs text-foreground/50">3–20 letters, numbers, or _. Friends find you by this.</span>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="display_name">Display name (optional)</Label>
          <Input id="display_name" name="display_name" defaultValue={displayName} maxLength={60} placeholder="e.g. Hailey B." />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save profile"}
        </Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function AddFriendForm() {
  const [state, action, pending] = useActionState(sendFriendRequest, {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Input name="username" placeholder="Their username, e.g. @jane_lab" required aria-label="Friend's username" />
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Sending…" : "Add friend"}
        </Button>
      </div>
      <Status state={state} />
    </form>
  );
}
