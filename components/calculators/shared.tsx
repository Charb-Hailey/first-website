"use client";

import { selectClass } from "@/components/plate-readout";
import { Input } from "@/components/ui/input";
import { REAGENTS } from "@/lib/calculators";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

export { selectClass };

/** State that survives a page reload (kept in this browser only). */
export function useStored<T>(key: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`calc:${key}`);
      if (raw) setValue({ ...initial, ...JSON.parse(raw) });
    } catch {
      /* ignore bad saved values */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [
    value,
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(`calc:${key}`, JSON.stringify(next));
      } catch {
        /* storage full or blocked */
      }
    },
  ];
}

export function Card({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="glass flex flex-col gap-4 rounded-xl border bg-card p-4 text-sm sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {intro && <p className="mt-1 text-muted-foreground">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

/** Pick which value to calculate. */
export function SolveFor<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">Calculate</span>
      <div className="flex flex-wrap gap-1 rounded-lg border p-0.5">
        {options.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={cn(
              "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              value === id ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

type Unit = { id: string; label: string };

/** A labelled number box with a unit menu. When `solved` is set the box shows the answer instead. */
export function NumField({
  label,
  value,
  onChange,
  unit,
  units,
  onUnit,
  solved,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit?: string;
  units?: readonly Unit[];
  onUnit?: (u: string) => void;
  solved?: string; // the answer, when this is the field being calculated
  placeholder?: string;
  hint?: string;
}) {
  const isAnswer = solved !== undefined;
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-xs text-muted-foreground">
        {label}
        {isAnswer && <span className="ml-1 font-medium text-foreground">= answer</span>}
      </span>
      <div className="flex gap-1.5">
        <Input
          inputMode="decimal"
          value={isAnswer ? solved : value}
          readOnly={isAnswer}
          onChange={(e) => onChange(e.target.value)}
          placeholder={isAnswer ? "–" : placeholder}
          className={cn("min-w-0 tabular-nums", isAnswer && "border-foreground/40 bg-foreground/5 font-semibold")}
        />
        {units && onUnit && (
          <select className={cn(selectClass, "w-auto shrink-0")} value={unit} onChange={(e) => onUnit(e.target.value)} aria-label={`${label} unit`}>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
        )}
      </div>
      {hint && <span className="text-xs text-muted-foreground/80">{hint}</span>}
    </label>
  );
}

/** Menu of common reagents; picking one fills in the name and molecular weight. */
export function ReagentPicker({ onPick, className }: { onPick: (r: { name: string; mw: number }) => void; className?: string }) {
  return (
    <select
      className={cn(selectClass, className)}
      value=""
      onChange={(e) => {
        const r = REAGENTS.find((x) => x.name === e.target.value);
        if (r) onPick(r);
      }}
      aria-label="Common reagents"
    >
      <option value="">Common reagents…</option>
      {REAGENTS.map((r) => (
        <option key={r.name} value={r.name}>
          {r.name} ({r.mw})
        </option>
      ))}
    </select>
  );
}

/** The plain-language answer, with a Copy button for pasting into a notebook entry. */
export function Answer({ text, error, children }: { text?: string; error?: string; children?: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  if (error) return <p className="rounded-md bg-foreground/5 px-3 py-2 text-muted-foreground">{error}</p>;
  if (!text && !children) return null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-foreground/20 bg-foreground/[0.03] p-3">
      {children}
      {text && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="max-w-[65ch] whitespace-pre-line">{text}</p>
          <button
            type="button"
            className="text-xs text-muted-foreground underline hover:text-foreground"
            onClick={() => {
              navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? "Copied!" : "Copy"}
          </button>
        </div>
      )}
    </div>
  );
}
