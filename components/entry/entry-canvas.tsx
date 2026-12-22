"use client";

import { createBlot } from "@/app/notebook/blot-actions";
import { createDataset } from "@/app/notebook/dataset-actions";
import { createFluor } from "@/app/notebook/fluor-actions";
import { saveEntryFields, saveLayout } from "@/app/notebook/layout-actions";
import { createPlate } from "@/app/notebook/plate-actions";
import { AutoTextarea } from "@/components/entry/auto-textarea";
import { FeatureGlyph, type Glyph } from "@/components/home-features";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SECTION_LABEL,
  SPAN,
  WIDTHS,
  insertAfter,
  isNote,
  isSection,
  kindOf,
  moveTo,
  newNoteKey,
  resolveLayout,
  type Block,
  type BlockWidth,
  type SectionKey,
} from "@/lib/entry-layout";
import { cn } from "@/lib/utils";
import { ArrowDown, ArrowUp, GripVertical, Lock, Plus, StickyNote, Users, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

/* ---------- Context so tools inside a block can place new blocks right after themselves ---------- */

const PlaceCtx = createContext<((newKey: string) => void) | null>(null);

/** Inside an entry block: returns a function that puts a new block (e.g. "dataset:<id>") right after this one. */
export function usePlaceAfterMe() {
  return useContext(PlaceCtx);
}

/* ---------- Types ---------- */

type Fields = { title: string; methods: string; results: string; body: string; visibility: string };
type Status = { state: "idle" | "saving" | "saved" | "error"; message?: string };

const TEXT_SECTIONS: Record<"methods" | "results" | "body", { hint: string; placeholder: string; rows: number }> = {
  methods: { hint: "What you did", placeholder: "Samples, reagents, concentrations, protocol steps, deviations…", rows: 6 },
  results: { hint: "What you found", placeholder: "Observations, measurements, interpretation…", rows: 6 },
  body: { hint: "Anything else", placeholder: "Troubleshooting, reminders, next steps…", rows: 3 },
};

const ADD_TOOLS: { kind: "dataset" | "plate" | "blot" | "fluor"; glyph: Glyph; label: string; hint: string }[] = [
  { kind: "dataset", glyph: "graph", label: "Data table & graph", hint: "Values, stats, curve fits" },
  { kind: "plate", glyph: "plate", label: "Plate map", hint: "Layouts, qPCR, dose-response" },
  { kind: "blot", glyph: "blot", label: "Western blot", hint: "Plan, image, quantify" },
  { kind: "fluor", glyph: "merge", label: "Fluorescence merge", hint: "Combine channel images" },
];

const SECTION_GLYPH: Record<SectionKey, Glyph> = { methods: "entry", results: "fit", body: "entry", protocols: "entry", schedule: "plan" };

/* ---------- Saving ---------- */

function useDebouncedSaver<T>(save: (v: T) => Promise<{ error?: string }>, delay: number, setStatus: (s: Status) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<T | null>(null);
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const v = latest.current;
    if (v === null) return;
    latest.current = null;
    setStatus({ state: "saving" });
    const res = await save(v);
    setStatus(res.error ? { state: "error", message: res.error } : { state: "saved" });
  }, [save, setStatus]);
  const schedule = useCallback(
    (v: T) => {
      latest.current = v;
      setStatus({ state: "saving" });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, delay);
    },
    [flush, delay, setStatus],
  );
  const pending = () => latest.current !== null;
  return { schedule, flush, pending };
}

/* ---------- The canvas ---------- */

export function EntryCanvas({
  entryId,
  fields: initialFields,
  storedLayout,
  layoutMissing,
  available,
  slots,
  fluorMissing,
  meta,
}: {
  entryId: string;
  fields: Fields;
  storedLayout: Block[];
  layoutMissing: boolean;
  /** Keys of items that exist right now, e.g. "dataset:<id>". */
  available: string[];
  /** Server-rendered content for item blocks and the protocols/schedule sections. */
  slots: Record<string, React.ReactNode>;
  fluorMissing: boolean;
  meta: React.ReactNode;
}) {
  const [fields, setFields] = useState(initialFields);
  const [stored, setStored] = useState<Block[]>(storedLayout);
  const [status, setStatus] = useState<Status>({ state: "idle" });
  const [needsMigration, setNeedsMigration] = useState(layoutMissing);
  const [adding, setAdding] = useState<string | null>(null);
  const blocks = useMemo(() => resolveLayout(stored, available), [stored, available]);
  const visible = blocks.filter((b) => !b.hidden);
  // Latest blocks, for callbacks that finish after a server round-trip.
  const blocksRef = useRef(blocks);
  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);

  const fieldSaver = useDebouncedSaver<Partial<Fields>>(
    useCallback((patch) => saveEntryFields(entryId, patch), [entryId]),
    700,
    setStatus,
  );
  const fieldsRef = useRef(initialFields);
  const layoutSaver = useDebouncedSaver<Block[]>(
    useCallback(
      async (layout) => {
        const res = await saveLayout(entryId, layout);
        if (res.needsMigration) setNeedsMigration(true);
        return res;
      },
      [entryId],
    ),
    500,
    setStatus,
  );

  // Warn before leaving with unsaved typing.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (fieldSaver.pending() || layoutSaver.pending()) {
        fieldSaver.flush();
        layoutSaver.flush();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [fieldSaver, layoutSaver]);

  function setField<K extends keyof Fields>(k: K, v: Fields[K], now = false) {
    const next = { ...fieldsRef.current, [k]: v };
    fieldsRef.current = next;
    setFields(next);
    fieldSaver.schedule(next);
    if (now) fieldSaver.flush();
  }

  function commit(next: Block[]) {
    setStored(next);
    layoutSaver.schedule(next);
  }
  const update = (key: string, patch: Partial<Block>) => commit(blocks.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  const placeAt = (afterKey: string | undefined, block: Block) => {
    const next = insertAfter(blocksRef.current, afterKey, block);
    blocksRef.current = next;
    commit(next);
  };

  async function add(kind: string, afterKey?: string) {
    if (kind === "note") return placeAt(afterKey, { key: newNoteKey(), width: afterKey ? "third" : "full", text: "" });
    if (isSection(kind)) return placeAt(afterKey, { key: kind, width: "full" });
    const create = { dataset: createDataset, plate: createPlate, blot: createBlot, fluor: createFluor }[kind as "dataset"];
    if (!create) return;
    setAdding(kind);
    const res = await create(entryId);
    setAdding(null);
    if (res.error || !res.id) return setStatus({ state: "error", message: res.error ?? "Couldn't add it." });
    placeAt(afterKey, { key: `${kind}:${res.id}`, width: "full" });
  }

  // Drag and drop (the grip handle arms the block so text inside stays selectable).
  const [armed, setArmed] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ key: string; after: boolean } | null>(null);
  function onDrop() {
    if (drag && drop && drag !== drop.key) {
      const rest = blocks.filter((b) => b.key !== drag);
      const i = rest.findIndex((b) => b.key === drop.key);
      commit(moveTo(blocks, drag, drop.after ? i + 1 : i));
    }
    setDrag(null);
    setDrop(null);
    setArmed(null);
  }
  function step(key: string, dir: -1 | 1) {
    const i = visible.findIndex((b) => b.key === key);
    const target = visible[i + dir];
    if (!target) return;
    const rest = blocks.filter((b) => b.key !== key);
    const j = rest.findIndex((b) => b.key === target.key);
    commit(moveTo(blocks, key, dir === 1 ? j + 1 : j));
  }

  const hiddenSections = blocks.filter((b) => b.hidden).map((b) => b.key as SectionKey);

  return (
    <div className="flex flex-col gap-5 lg:mx-[calc(50%-min(50vw-1.5rem,39rem))] journal:lg:mx-0">
      {/* Title, sharing and save status */}
      <div className="flex flex-col gap-3">
        <input
          value={fields.title}
          onChange={(e) => setField("title", e.target.value)}
          onBlur={() => fieldSaver.flush()}
          placeholder="Untitled entry"
          maxLength={200}
          aria-label="Entry title"
          className="w-full bg-transparent text-3xl font-extrabold tracking-[-0.02em] outline-none placeholder:text-muted-foreground/50 focus-visible:underline focus-visible:decoration-foreground/20 sm:text-4xl prose-face journal:font-semibold sm:journal:text-5xl"
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          {meta}
          <div className="flex rounded-full border p-0.5" role="radiogroup" aria-label="Sharing">
            {(
              [
                ["private", "Private", Lock],
                ["friends", "Friends can view", Users],
              ] as const
            ).map(([v, label, Icon]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={fields.visibility === v}
                onClick={() => setField("visibility", v, true)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium",
                  fields.visibility === v ? "bg-foreground text-background" : "hover:text-foreground",
                )}
              >
                <Icon size={12} /> {label}
              </button>
            ))}
          </div>
          <span className={cn("ml-auto", status.state === "error" && "text-destructive")} aria-live="polite">
            {status.state === "saving" ? "Saving…" : status.state === "saved" ? "All changes saved" : status.state === "error" ? status.message : ""}
          </span>
        </div>
        {needsMigration && (
          <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
            Your text saves normally, but moving and resizing blocks needs a one-time database update: in Supabase, open the SQL
            Editor and run <code className="font-data">supabase/migrations/0011_entry_layout.sql</code>.
          </p>
        )}
      </div>

      {/* Blocks */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12 journal:gap-x-10 journal:gap-y-8" onDragOver={(e) => drag && e.preventDefault()} onDrop={onDrop}>
        {visible.map((b, i) => {
          const isDropTarget = drop?.key === b.key && drag !== b.key;
          return (
            <div
              key={b.key}
              className={cn(
                "group/block relative min-w-0 rounded-xl transition-shadow",
                SPAN[b.width],
                drag === b.key && "opacity-40",
                isDropTarget && (drop.after ? "shadow-[0_3px_0_0_hsl(var(--foreground))]" : "shadow-[0_-3px_0_0_hsl(var(--foreground))]"),
              )}
              draggable={armed === b.key}
              onDragStart={(e) => {
                setDrag(b.key);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", b.key);
              }}
              onDragEnd={() => {
                setDrag(null);
                setDrop(null);
                setArmed(null);
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const after = ((e.clientX - r.left) / r.width + (e.clientY - r.top) / r.height) / 2 > 0.5;
                if (drop?.key !== b.key || drop.after !== after) setDrop({ key: b.key, after });
              }}
            >
              <BlockToolbar
                block={b}
                first={i === 0}
                last={i === visible.length - 1}
                onArm={(on) => setArmed(on ? b.key : null)}
                onStep={(d) => step(b.key, d)}
                onWidth={(width) => update(b.key, { width })}
                onRemove={
                  isNote(b.key)
                    ? () => {
                        if (b.text?.trim() && !confirm("Delete this text box?")) return;
                        commit(blocks.filter((x) => x.key !== b.key));
                      }
                    : isSection(b.key)
                      ? () => update(b.key, { hidden: true })
                      : undefined
                }
                removeLabel={isNote(b.key) ? "Delete text box" : "Hide section (bring it back from + Add)"}
                addMenu={<AddMenu onAdd={(k) => add(k, b.key)} hidden={hiddenSections} fluorMissing={fluorMissing} adding={adding} compact />}
              />
              <PlaceCtx.Provider value={(newKey) => placeAt(b.key, { key: newKey, width: b.width })}>
                <BlockBody
                  block={b}
                  fields={fields}
                  slot={slots[b.key]}
                  onText={(k, v) => setField(k, v)}
                  onBlur={() => fieldSaver.flush()}
                  onNote={(text) => update(b.key, { text })}
                />
              </PlaceCtx.Provider>
            </div>
          );
        })}
      </div>

      <div className="flex justify-center">
        <AddMenu onAdd={(k) => add(k, visible.at(-1)?.key)} hidden={hiddenSections} fluorMissing={fluorMissing} adding={adding} />
      </div>
    </div>
  );
}

/* ---------- Pieces ---------- */

function BlockToolbar({
  block,
  first,
  last,
  onArm,
  onStep,
  onWidth,
  onRemove,
  removeLabel,
  addMenu,
}: {
  block: Block;
  first: boolean;
  last: boolean;
  onArm: (on: boolean) => void;
  onStep: (dir: -1 | 1) => void;
  onWidth: (w: BlockWidth) => void;
  onRemove?: () => void;
  removeLabel: string;
  addMenu: React.ReactNode;
}) {
  const btn = "flex h-6 min-w-6 items-center justify-center rounded px-1 text-muted-foreground hover:bg-foreground/10 hover:text-foreground disabled:opacity-30";
  return (
    <div
      className={cn(
        "absolute -top-3 right-3 z-20 flex items-center gap-0.5 rounded-lg border bg-background/95 px-1 py-0.5 text-xs shadow-sm backdrop-blur",
        "opacity-0 transition-opacity focus-within:opacity-100 group-hover/block:opacity-100 [@media(hover:none)]:opacity-100",
      )}
    >
      <button
        type="button"
        className={cn(btn, "cursor-grab active:cursor-grabbing")}
        onPointerDown={() => onArm(true)}
        onPointerUp={() => onArm(false)}
        aria-label="Drag to move"
        title="Drag to move"
      >
        <GripVertical size={14} />
      </button>
      <button type="button" className={btn} onClick={() => onStep(-1)} disabled={first} aria-label="Move up" title="Move up">
        <ArrowUp size={13} />
      </button>
      <button type="button" className={btn} onClick={() => onStep(1)} disabled={last} aria-label="Move down" title="Move down">
        <ArrowDown size={13} />
      </button>
      <span className="mx-0.5 hidden h-4 w-px bg-border lg:block" />
      <span className="hidden lg:contents">
        {WIDTHS.map((w) => (
          <button
            key={w.id}
            type="button"
            className={cn(btn, "font-semibold", block.width === w.id && "bg-foreground text-background hover:bg-foreground hover:text-background")}
            onClick={() => onWidth(w.id)}
            aria-pressed={block.width === w.id}
            title={w.title}
            aria-label={`${w.title} width`}
          >
            {w.label}
          </button>
        ))}
      </span>
      <span className="mx-0.5 h-4 w-px bg-border" />
      {addMenu}
      {onRemove && (
        <button type="button" className={btn} onClick={onRemove} aria-label={removeLabel} title={removeLabel}>
          <X size={13} />
        </button>
      )}
    </div>
  );
}

function AddMenu({
  onAdd,
  hidden,
  fluorMissing,
  adding,
  compact,
}: {
  onAdd: (kind: string) => void;
  hidden: SectionKey[];
  fluorMissing: boolean;
  adding: string | null;
  compact?: boolean;
}) {
  const glyph = (g: Glyph) => (
    <svg viewBox="0 0 36 32" aria-hidden="true" className="h-5 w-6 shrink-0">
      <FeatureGlyph glyph={g} />
    </svg>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? (
          <button
            type="button"
            className="flex h-6 min-w-6 items-center justify-center rounded px-1 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
            aria-label="Add a block after this one"
            title="Add after this"
          >
            <Plus size={14} />
          </button>
        ) : (
          <Button type="button" variant="outline" className="gap-2 rounded-full px-5" disabled={!!adding}>
            <Plus size={16} /> {adding ? "Adding…" : "Add"}
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "center"} className="w-72">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Add to this entry</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => onAdd("note")} className="gap-3 py-2">
          <StickyNote size={18} className="mx-1 shrink-0" />
          <span>
            <span className="block font-medium">Text box</span>
            <span className="block text-xs text-muted-foreground">Notes or comments — put one beside your data</span>
          </span>
        </DropdownMenuItem>
        {ADD_TOOLS.map((t) => (
          <DropdownMenuItem key={t.kind} disabled={t.kind === "fluor" && fluorMissing} onSelect={() => onAdd(t.kind)} className="gap-3 py-2">
            {glyph(t.glyph)}
            <span>
              <span className="block font-medium">{t.label}</span>
              <span className="block text-xs text-muted-foreground">
                {t.kind === "fluor" && fluorMissing ? "Needs migration 0010_fluor.sql" : t.hint}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
        {hidden.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Bring back</DropdownMenuLabel>
            {hidden.map((k) => (
              <DropdownMenuItem key={k} onSelect={() => onAdd(k)} className="gap-3">
                {glyph(SECTION_GLYPH[k])}
                {SECTION_LABEL[k]}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function BlockBody({
  block,
  fields,
  slot,
  onText,
  onBlur,
  onNote,
}: {
  block: Block;
  fields: Fields;
  slot: React.ReactNode;
  onText: (k: "methods" | "results" | "body", v: string) => void;
  onBlur: () => void;
  onNote: (text: string) => void;
}) {
  const k = block.key;
  if (k === "methods" || k === "results" || k === "body") {
    const s = TEXT_SECTIONS[k];
    return (
      <section className="glass flex flex-col gap-2 rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-base font-semibold">{SECTION_LABEL[k]}</h2>
          <span className="text-xs text-muted-foreground">{s.hint}</span>
        </div>
        <AutoTextarea
          value={fields[k]}
          onChange={(e) => onText(k, e.target.value)}
          onBlur={onBlur}
          minRows={s.rows}
          placeholder={s.placeholder}
          aria-label={SECTION_LABEL[k]}
          className="prose-face border-transparent bg-transparent px-0 shadow-none focus-visible:ring-0"
        />
      </section>
    );
  }
  if (isNote(k)) {
    return (
      <div className="rounded-xl border border-dashed border-foreground/25 bg-card p-3">
        <AutoTextarea
          value={block.text ?? ""}
          onChange={(e) => onNote(e.target.value)}
          minRows={2}
          placeholder="Write a note or a comment about the data beside it…"
          aria-label="Text box"
          className="prose-face border-transparent bg-transparent px-1 py-0.5 shadow-none focus-visible:ring-0"
        />
      </div>
    );
  }
  if (k === "protocols" || k === "schedule") {
    return <section className="glass flex flex-col gap-3 rounded-xl border bg-card p-4 sm:p-5">{slot}</section>;
  }
  return slot ?? <p className="text-sm text-muted-foreground">Loading {kindOf(k)}…</p>;
}
