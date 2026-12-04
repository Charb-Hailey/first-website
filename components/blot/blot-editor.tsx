"use client";

import { deleteBlot, saveBlot } from "@/app/notebook/blot-actions";
import { BlotImages } from "@/components/blot/blot-images";
import { BlotPlanEditor } from "@/components/blot/blot-plan";
import { BlotQuantPanel } from "@/components/blot/blot-quant";
import { BlotSchematic } from "@/components/blot/blot-schematic";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Blot, BlotData } from "@/lib/blots";
import { useState, useTransition } from "react";

type Tab = "plan" | "images" | "quant";
const TAB_LABEL: Record<Tab, string> = { plan: "Plan", images: "Images & labels", quant: "Quantify bands" };

function Tabs({ tab, setTab, counts }: { tab: Tab; setTab: (t: Tab) => void; counts: { images: number } }) {
  return (
    <div className="flex gap-1 border-b">
      {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => setTab(t)}
          className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${tab === t ? "border-foreground font-medium" : "border-transparent text-foreground/60 hover:text-foreground"}`}
        >
          {TAB_LABEL[t]}
          {t === "images" && counts.images > 0 ? ` (${counts.images})` : ""}
        </button>
      ))}
    </div>
  );
}

export function BlotEditor({ blot }: { blot: Blot }) {
  const [name, setName] = useState(blot.name);
  const [data, setData] = useState<BlotData>(blot.data);
  const [tab, setTab] = useState<Tab>(blot.data.images.length ? "images" : "plan");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ ok?: string; error?: string }>({});
  const [saving, startSaving] = useTransition();
  const [deleting, startDeleting] = useTransition();

  function save(next = data, nextName = name) {
    startSaving(async () => {
      const res = await saveBlot(blot.id, { name: nextName, data: next });
      if (res.error) setStatus({ error: res.error });
      else {
        setDirty(false);
        setStatus({ ok: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` });
      }
    });
  }

  function update(next: BlotData, opts?: { saveNow?: boolean }) {
    setData(next);
    setStatus({});
    if (opts?.saveNow) save(next);
    else setDirty(true);
  }

  function remove() {
    if (!confirm(`Delete western "${name}" and its images? This can't be undone.`)) return;
    startDeleting(() => deleteBlot(blot.id, blot.entry_id));
  }

  return (
    <section className="flex flex-col gap-4 glass rounded-xl border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setDirty(true);
            setStatus({});
          }}
          maxLength={200}
          className="max-w-sm font-semibold"
          aria-label="Western name"
        />
        <div className="ml-auto flex items-center gap-3">
          {status.ok && !dirty && <span className="text-xs text-foreground/60">{status.ok}</span>}
          {status.error && <span className="text-xs text-destructive">{status.error}</span>}
          {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
          <Button size="sm" onClick={() => save()} disabled={saving || !dirty}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <Tabs tab={tab} setTab={setTab} counts={{ images: data.images.length }} />

      {tab === "plan" && (
        <>
          <BlotSchematic plan={data.plan} name={name} />
          <BlotPlanEditor plan={data.plan} onChange={(plan) => update({ ...data, plan })} />
        </>
      )}
      {tab === "images" && (
        <BlotImages
          blotId={blot.id}
          blotName={name}
          images={data.images}
          plan={data.plan}
          onChange={(images, opts) => update({ ...data, images }, opts)}
        />
      )}
      {tab === "quant" && (
        <BlotQuantPanel data={data} name={name} entryId={blot.entry_id} onChange={(quant) => update({ ...data, quant })} />
      )}

      <div className="flex border-t pt-4">
        <Button type="button" size="sm" variant="ghost" onClick={remove} disabled={deleting} className="ml-auto text-destructive hover:text-destructive">
          {deleting ? "Deleting…" : "Delete western"}
        </Button>
      </div>
    </section>
  );
}

export function BlotView({ blot }: { blot: Blot }) {
  const [tab, setTab] = useState<Tab>(blot.data.images.length ? "images" : "plan");
  return (
    <section className="flex flex-col gap-4 glass rounded-xl border bg-card p-4 sm:p-6">
      <h3 className="font-semibold">{blot.name}</h3>
      <Tabs tab={tab} setTab={setTab} counts={{ images: blot.data.images.length }} />
      {tab === "plan" && (
        <>
          <BlotSchematic plan={blot.data.plan} name={blot.name} />
          <BlotPlanEditor plan={blot.data.plan} />
        </>
      )}
      {tab === "images" && <BlotImages blotId={blot.id} blotName={blot.name} images={blot.data.images} plan={blot.data.plan} />}
      {tab === "quant" && <BlotQuantPanel data={blot.data} name={blot.name} />}
    </section>
  );
}
