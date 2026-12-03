"use client";

import { resetFeedToken, turnOffFeed } from "@/app/calendar/actions";
import { Button } from "@/components/ui/button";
import { useState, useSyncExternalStore } from "react";

function useOrigin() {
  return useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
}

export function FeedPanel({ token }: { token: string | null }) {
  const origin = useOrigin();
  const [copied, setCopied] = useState(false);
  const url = token && origin ? `${origin}/calendar/feed/${token}.ics` : "";

  return (
    <details className="rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-semibold">Show in Google Calendar (subscribe)</summary>
      <div className="mt-3 flex flex-col gap-3">
        {!token ? (
          <>
            <p className="text-foreground/70">
              Create a private link that Google Calendar (or Apple/Outlook) can subscribe to. Your lab events will
              show up there automatically. Google usually refreshes it every few hours.
            </p>
            <form action={resetFeedToken}>
              <Button type="submit" size="sm">
                Create my private calendar link
              </Button>
            </form>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input
                readOnly
                value={url}
                onFocus={(e) => e.currentTarget.select()}
                className="h-9 flex-1 min-w-0 rounded-md border bg-muted/40 px-2 font-mono text-xs"
                aria-label="Private calendar link"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={async () => {
                  await navigator.clipboard.writeText(url);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
              >
                {copied ? "Copied!" : "Copy link"}
              </Button>
            </div>
            <ol className="list-decimal pl-5 text-foreground/70 space-y-1">
              <li>Copy the link above.</li>
              <li>
                Open{" "}
                <a
                  href="https://calendar.google.com/calendar/u/0/r/settings/addbyurl"
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  Google Calendar → Add calendar → From URL
                </a>
                .
              </li>
              <li>Paste the link and click <strong>Add calendar</strong>.</li>
            </ol>
            <p className="text-xs text-foreground/50">
              Keep this link private: anyone who has it can see your event titles, dates, and notes (not your
              notebook entries or files). If it gets shared by accident, reset it.
            </p>
            <div className="flex gap-2">
              <form action={resetFeedToken}>
                <Button type="submit" size="sm" variant="outline">
                  Reset link
                </Button>
              </form>
              <form action={turnOffFeed}>
                <Button type="submit" size="sm" variant="ghost" className="text-destructive hover:text-destructive">
                  Turn off
                </Button>
              </form>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
