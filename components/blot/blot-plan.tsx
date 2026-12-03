"use client";

import { Input } from "@/components/ui/input";
import { parseNumber } from "@/lib/datasets";
import { emptyLane, loadingVolumes, MAX_LANES, type Antibody, type BlotPlan, type Lane } from "@/lib/blots";
import { useState } from "react";

const cell = "w-full min-w-0 bg-transparent px-2 py-1.5 text-sm focus:outline-none focus:bg-accent";
const num = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));

function NumInput({
  value,
  onChange,
  className,
  label,
  placeholder,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  className?: string;
  label: string;
  placeholder?: string;
}) {
  // Keep what the person typed (e.g. "1.") until they leave the box.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      value={draft ?? (value === null ? "" : String(value))}
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      className={className ?? `${cell} text-right tabular-nums`}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parseNumber(e.target.value);
        if (n !== null || e.target.value.trim() === "") onChange(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function BlotPlanEditor({
  plan,
  onChange,
}: {
  plan: BlotPlan;
  onChange?: (next: BlotPlan) => void; // omit for read-only
}) {
  const ro = !onChange;
  const [copied, setCopied] = useState(false);
  const set = (patch: Partial<BlotPlan>) => onChange?.({ ...plan, ...patch });
  const setLane = (i: number, patch: Partial<Lane>) =>
    set({ lanes: plan.lanes.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const setAb = (i: number, patch: Partial<Antibody>) =>
    set({ antibodies: plan.antibodies.map((a, j) => (j === i ? { ...a, ...patch } : a)) });

  // Paste a column from Excel into a lane cell: fills down.
  function pasteDown(e: React.ClipboardEvent, start: number, field: "sample" | "group" | "conc") {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\n")) return;
    e.preventDefault();
    const vals = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n").map((v) => v.split("\t")[0].trim());
    const lanes = [...plan.lanes];
    vals.forEach((v, k) => {
      const i = start + k;
      if (i >= MAX_LANES) return;
      while (lanes.length <= i) lanes.push(emptyLane(lanes.length));
      lanes[i] = { ...lanes[i], [field]: field === "conc" ? parseNumber(v) : v.slice(0, 100) };
    });
    set({ lanes });
  }

  function copyLoadingTable() {
    const rows = [["Lane", "Sample", "Group", "Protein (µg/µL)", "Load (µg)", "Sample (µL)", `${plan.bufferX}× buffer (µL)`, "Water (µL)"]];
    plan.lanes.forEach((l, i) => {
      const v = loadingVolumes(plan, l);
      rows.push([
        String(i + 1),
        l.ladder ? `${l.sample || "Ladder"} (ladder)` : l.sample,
        l.group,
        l.conc === null ? "" : String(l.conc),
        l.ladder ? "" : String(l.load ?? plan.loadUg),
        v ? num(v.sampleUl) : "",
        v ? num(v.bufferUl) : "",
        v ? num(v.waterUl) : "",
      ]);
    });
    navigator.clipboard.writeText(rows.map((r) => r.join("\t")).join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const anyConc = plan.lanes.some((l) => l.conc !== null);
  const show = (v: string) => v || <span className="text-foreground/30">–</span>;

  return (
    <div className="flex flex-col gap-5 text-sm">
      {/* Gel */}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Gel</span>
          {ro ? show(plan.gel) : <Input value={plan.gel} onChange={(e) => set({ gel: e.target.value })} placeholder="e.g. 4–20% Tris-glycine, 15-well" />}
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-foreground/60">Ladder</span>
          {ro ? show(plan.ladder) : <Input value={plan.ladder} onChange={(e) => set({ ladder: e.target.value })} placeholder="e.g. PageRuler Plus" />}
        </label>
      </div>

      {/* Antibodies */}
      <div className="flex flex-col gap-2">
        <h4 className="font-medium">Antibodies</h4>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-muted/50 text-left text-xs text-foreground/60">
                <th className="px-2 py-1.5 font-normal">Target</th>
                <th className="px-2 py-1.5 font-normal">Primary antibody</th>
                <th className="px-2 py-1.5 font-normal">Dilution</th>
                <th className="px-2 py-1.5 font-normal">Secondary</th>
                <th className="px-2 py-1.5 font-normal">Dilution</th>
                <th className="px-2 py-1.5 font-normal">Size (kDa)</th>
                {!ro && <th />}
              </tr>
            </thead>
            <tbody>
              {plan.antibodies.map((a, i) => (
                <tr key={i} className="border-t">
                  {ro ? (
                    <>
                      <td className="px-2 py-1.5 font-medium">{show(a.target)}</td>
                      <td className="px-2 py-1.5">{show(a.primary)}</td>
                      <td className="px-2 py-1.5">{show(a.primaryDil)}</td>
                      <td className="px-2 py-1.5">{show(a.secondary)}</td>
                      <td className="px-2 py-1.5">{show(a.secondaryDil)}</td>
                      <td className="px-2 py-1.5">{a.kda ?? ""}</td>
                    </>
                  ) : (
                    <>
                      <td className="border-l-0 p-0"><input className={`${cell} min-w-[6rem] font-medium`} value={a.target} onChange={(e) => setAb(i, { target: e.target.value })} placeholder="e.g. p-ERK" aria-label="Target" /></td>
                      <td className="border-l p-0"><input className={`${cell} min-w-[9rem]`} value={a.primary} onChange={(e) => setAb(i, { primary: e.target.value })} placeholder="Rabbit anti-… (cat #)" aria-label="Primary antibody" /></td>
                      <td className="border-l p-0"><input className={`${cell} min-w-[5rem]`} value={a.primaryDil} onChange={(e) => setAb(i, { primaryDil: e.target.value })} aria-label="Primary dilution" /></td>
                      <td className="border-l p-0"><input className={`${cell} min-w-[8rem]`} value={a.secondary} onChange={(e) => setAb(i, { secondary: e.target.value })} placeholder="Anti-rabbit HRP" aria-label="Secondary antibody" /></td>
                      <td className="border-l p-0"><input className={`${cell} min-w-[5rem]`} value={a.secondaryDil} onChange={(e) => setAb(i, { secondaryDil: e.target.value })} aria-label="Secondary dilution" /></td>
                      <td className="border-l p-0"><NumInput value={a.kda} onChange={(v) => setAb(i, { kda: v })} label="Size in kDa" /></td>
                      <td className="border-l px-1">
                        <button type="button" className="text-foreground/30 hover:text-destructive" onClick={() => set({ antibodies: plan.antibodies.filter((_, j) => j !== i) })} aria-label="Remove antibody">×</button>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!ro && plan.antibodies.length < 10 && (
          <button
            type="button"
            className="self-start text-xs text-foreground/60 hover:text-foreground"
            onClick={() => set({ antibodies: [...plan.antibodies, { target: "", primary: "", primaryDil: "1:1000", secondary: "", secondaryDil: "1:5000", kda: null }] })}
          >
            + Antibody
          </button>
        )}
      </div>

      {/* Lanes + loading calculator */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h4 className="font-medium">Lanes &amp; loading</h4>
            {!ro && (
              <p className="text-xs text-foreground/50">
                Enter protein concentrations (e.g. from a BCA) to get loading volumes. Lanes with the same Group are
                replicates. Paste a column from Excel into any cell to fill down.
              </p>
            )}
          </div>
          {!ro && (
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="text-foreground/60">Load (µg)</span>
                <NumInput value={plan.loadUg} onChange={(v) => set({ loadUg: v ?? 0 })} className="h-8 w-16 rounded-md border border-input bg-transparent px-2 text-right" label="Default µg to load" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-foreground/60">Final volume (µL)</span>
                <NumInput value={plan.finalUl} onChange={(v) => set({ finalUl: v ?? 0 })} className="h-8 w-16 rounded-md border border-input bg-transparent px-2 text-right" label="Final volume in µL" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-foreground/60">Sample buffer (×)</span>
                <NumInput value={plan.bufferX} onChange={(v) => set({ bufferX: v && v >= 1 ? v : 4 })} className="h-8 w-14 rounded-md border border-input bg-transparent px-2 text-right" label="Sample buffer strength" />
              </label>
            </div>
          )}
        </div>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="bg-muted/50 text-left text-xs text-foreground/60">
                <th className="w-8 px-2 py-1.5 font-normal">#</th>
                <th className="px-2 py-1.5 font-normal">Ladder</th>
                <th className="px-2 py-1.5 font-normal">Sample</th>
                <th className="px-2 py-1.5 font-normal">Group</th>
                <th className="px-2 py-1.5 text-right font-normal">Protein (µg/µL)</th>
                <th className="px-2 py-1.5 text-right font-normal">Load (µg)</th>
                {anyConc && (
                  <>
                    <th className="px-2 py-1.5 text-right font-normal">Sample µL</th>
                    <th className="px-2 py-1.5 text-right font-normal">{plan.bufferX}× buffer µL</th>
                    <th className="px-2 py-1.5 text-right font-normal">Water µL</th>
                  </>
                )}
                {!ro && <th />}
              </tr>
            </thead>
            <tbody>
              {plan.lanes.map((l, i) => {
                const v = loadingVolumes(plan, l);
                return (
                  <tr key={i} className={`border-t ${l.ladder ? "bg-muted/30" : ""}`}>
                    <td className="px-2 text-xs text-foreground/50">{i + 1}</td>
                    <td className="px-2 text-center">
                      <input type="checkbox" checked={l.ladder} disabled={ro} onChange={(e) => setLane(i, { ladder: e.target.checked })} aria-label={`Lane ${i + 1} is ladder`} />
                    </td>
                    {ro ? (
                      <>
                        <td className="px-2 py-1.5">{show(l.sample)}</td>
                        <td className="px-2 py-1.5">{l.ladder ? "" : show(l.group)}</td>
                        <td className="px-2 py-1.5 text-right">{l.conc ?? ""}</td>
                        <td className="px-2 py-1.5 text-right">{l.ladder ? "" : (l.load ?? plan.loadUg)}</td>
                      </>
                    ) : (
                      <>
                        <td className="border-l p-0"><input className={`${cell} min-w-[7rem]`} value={l.sample} onChange={(e) => setLane(i, { sample: e.target.value })} onPaste={(e) => pasteDown(e, i, "sample")} aria-label={`Lane ${i + 1} sample`} /></td>
                        <td className="border-l p-0">{!l.ladder && <input className={`${cell} min-w-[6rem]`} value={l.group} onChange={(e) => setLane(i, { group: e.target.value })} onPaste={(e) => pasteDown(e, i, "group")} placeholder="e.g. Vehicle" aria-label={`Lane ${i + 1} group`} />}</td>
                        <td className="border-l p-0">{!l.ladder && <span onPaste={(e) => pasteDown(e, i, "conc")}><NumInput value={l.conc} onChange={(c) => setLane(i, { conc: c })} label={`Lane ${i + 1} protein concentration`} /></span>}</td>
                        <td className="border-l p-0">{!l.ladder && <NumInput value={l.load} onChange={(c) => setLane(i, { load: c })} label={`Lane ${i + 1} µg to load`} placeholder={String(plan.loadUg)} className={`${cell} text-right tabular-nums placeholder:text-foreground/30`} />}</td>
                      </>
                    )}
                    {anyConc && (
                      <>
                        <td className={`px-2 text-right ${v?.problem ? "text-destructive" : ""}`} title={v?.problem}>{v ? num(v.sampleUl) : ""}</td>
                        <td className="px-2 text-right">{v ? num(v.bufferUl) : ""}</td>
                        <td className="px-2 text-right">{v ? num(v.waterUl) : ""}</td>
                      </>
                    )}
                    {!ro && (
                      <td className="border-l px-1">
                        <button type="button" className="text-foreground/30 hover:text-destructive" onClick={() => set({ lanes: plan.lanes.filter((_, j) => j !== i) })} aria-label={`Remove lane ${i + 1}`}>×</button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {plan.lanes.some((l) => loadingVolumes(plan, l)?.problem) && (
          <p className="text-xs text-destructive">Red sample volumes don&apos;t fit in the final volume. Hover for details.</p>
        )}
        <div className="flex flex-wrap items-center gap-4 text-xs">
          {!ro && plan.lanes.length < MAX_LANES && (
            <button type="button" className="text-foreground/60 hover:text-foreground" onClick={() => set({ lanes: [...plan.lanes, emptyLane(plan.lanes.length)] })}>
              + Lane
            </button>
          )}
          {anyConc && (
            <button type="button" className="text-foreground/60 underline hover:text-foreground" onClick={copyLoadingTable}>
              {copied ? "Copied!" : "Copy loading table (for Excel or printing)"}
            </button>
          )}
        </div>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-foreground/60">Notes (transfer, blocking, washes, exposure)</span>
        {ro ? (
          <p className="whitespace-pre-wrap">{show(plan.notes)}</p>
        ) : (
          <textarea
            value={plan.notes}
            onChange={(e) => set({ notes: e.target.value })}
            rows={3}
            placeholder="e.g. Wet transfer 100 V 1 h to PVDF; 5% milk 1 h; primary overnight at 4 °C…"
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
          />
        )}
      </label>
    </div>
  );
}
