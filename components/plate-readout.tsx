"use client";

import { Button } from "@/components/ui/button";
import { wellRanges, type PlateLayout } from "@/lib/plates";
import { parseCtPaste, type CtImport } from "@/lib/qpcr";
import { useState } from "react";

export const selectClass =
  "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h4 className="flex items-center gap-2 font-medium">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-foreground/10 text-xs">{n}</span>
        {title}
      </h4>
      <div className="flex flex-col gap-2 pl-7">{children}</div>
    </div>
  );
}

/** Paste box that reads instrument values (Ct, absorbance…) onto the plate. */
export function ReadoutPaste({
  layout,
  onChange,
  what,
  hint,
  placeholder,
}: {
  layout: PlateLayout;
  onChange: (next: PlateLayout) => void;
  what: string; // "Ct" or "reading"
  hint: string;
  placeholder: string;
}) {
  const [paste, setPaste] = useState("");
  const [preview, setPreview] = useState<CtImport | string | null>(null);
  const [useLabels, setUseLabels] = useState(true);
  const measured = Object.keys(layout.values).length;
  const plural = what === "Ct" ? "Ct values" : `${what}s`;

  function apply(imp: CtImport) {
    const wells = { ...layout.wells };
    if (imp.hasLabels && useLabels) {
      for (const [id, lab] of Object.entries(imp.labels)) wells[id] = { ...(wells[id] ?? {}), ...lab };
    }
    onChange({ ...layout, wells, values: { ...layout.values, ...imp.values } });
    setPaste("");
    setPreview(null);
  }

  return (
    <>
      <p className="text-xs text-foreground/50">
        {measured ? `${measured} wells have ${plural}. Paste again to replace some or all of them.` : hint}
      </p>
      <textarea
        value={paste}
        onChange={(e) => {
          setPaste(e.target.value);
          setPreview(null);
        }}
        rows={4}
        placeholder={placeholder}
        className="w-full rounded-md border border-input bg-transparent px-2 py-1.5 font-mono text-xs"
        aria-label={`Paste ${plural}`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!paste.trim()}
          onClick={() => setPreview(parseCtPaste(paste, layout.format, what))}
        >
          Read {plural}
        </Button>
        {measured > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              if (confirm(`Remove all ${plural} from this plate?`)) onChange({ ...layout, values: {}, excluded: [] });
            }}
          >
            Clear {plural}
          </Button>
        )}
      </div>
      {typeof preview === "string" && <p className="text-xs text-destructive">{preview}</p>}
      {preview && typeof preview === "object" && (
        <div className="flex flex-col gap-2 rounded-md bg-foreground/5 p-2 text-xs">
          <p>
            Found {plural} for <b>{preview.found}</b> wells ({wellRanges(Object.keys(preview.values))})
            {preview.undetermined ? `, ${preview.undetermined} ${what === "Ct" ? "undetermined" : "with no value"}` : ""}.
            {preview.skipped ? ` ${preview.skipped} wells are outside this ${layout.format}-well plate and were skipped.` : ""}
          </p>
          {preview.hasLabels && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useLabels} onChange={(e) => setUseLabels(e.target.checked)} />
              Also fill in sample and target names from the export
            </label>
          )}
          <div>
            <Button type="button" size="sm" onClick={() => apply(preview)}>
              Put them on the plate
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
