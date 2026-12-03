"use client";

import { Lock, Users } from "lucide-react";
import { useState } from "react";

/** Private / Friends choice for an entry or idea. Submits as the form field "visibility". */
export function SharingSelect({ defaultValue, what }: { defaultValue: string; what: "entry" | "idea" }) {
  const [value, setValue] = useState(defaultValue === "friends" ? "friends" : "private");
  const options = [
    { v: "private", label: "Private", hint: "Only you", Icon: Lock },
    { v: "friends", label: "Friends", hint: "Your friends can view", Icon: Users },
  ] as const;

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium">Sharing</legend>
      <input type="hidden" name="visibility" value={value} />
      <div className="flex flex-wrap gap-2">
        {options.map(({ v, label, hint, Icon }) => (
          <button
            key={v}
            type="button"
            onClick={() => setValue(v)}
            aria-pressed={value === v}
            className={`flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm ${
              value === v ? "border-foreground bg-accent" : "text-foreground/60 hover:bg-accent"
            }`}
          >
            <Icon size={14} />
            <span>
              <span className="font-medium">{label}</span>
              <span className="block text-xs text-foreground/50">{hint}</span>
            </span>
          </button>
        ))}
      </div>
      {value === "friends" && (
        <p className="text-xs text-foreground/50">
          {what === "entry"
            ? "Friends can read this entry and see its data tables and graphs. They can't edit anything. Linked protocols and calendar events stay private."
            : "Friends can read this idea and add comments. They can't edit it."}{" "}
          Click Save to apply.
        </p>
      )}
    </fieldset>
  );
}
