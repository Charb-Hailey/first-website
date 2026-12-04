/**
 * The arrangement of an entry page: an ordered list of blocks, each with a width.
 * Stored in notebook_entries.layout (migration 0011). Items that exist but aren't in the stored list
 * (new ones, or every item before the entry was first arranged) are added in a sensible default order.
 */

export type BlockWidth = "full" | "twoThirds" | "half" | "third";
export const WIDTHS: { id: BlockWidth; label: string; title: string }[] = [
  { id: "full", label: "▭", title: "Full width" },
  { id: "twoThirds", label: "⅔", title: "Two thirds" },
  { id: "half", label: "½", title: "Half" },
  { id: "third", label: "⅓", title: "One third" },
];

/** Built-in sections that every entry has (they can be hidden and brought back). */
export const SECTIONS = ["methods", "results", "body", "protocols", "schedule"] as const;
export type SectionKey = (typeof SECTIONS)[number];
export const SECTION_LABEL: Record<SectionKey, string> = {
  methods: "Methods",
  results: "Results",
  body: "General notes",
  protocols: "Protocols followed",
  schedule: "Scheduled",
};

export type ItemKind = "dataset" | "plate" | "blot" | "fluor";
export type Block = { key: string; width: BlockWidth; text?: string; hidden?: boolean };

const KEY = /^(methods|results|body|protocols|schedule|(note|dataset|plate|blot|fluor):[A-Za-z0-9-]{1,64})$/;
const WIDTH_IDS = new Set<string>(WIDTHS.map((w) => w.id));
export const MAX_BLOCKS = 300;
export const MAX_NOTE = 20000;

export const isSection = (key: string): key is SectionKey => (SECTIONS as readonly string[]).includes(key);
export const isNote = (key: string) => key.startsWith("note:");
export const kindOf = (key: string) => key.split(":")[0];

/** Clean up whatever came from the database or the browser. */
export function normalizeLayout(input: unknown): Block[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: Block[] = [];
  for (const raw of input.slice(0, MAX_BLOCKS)) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const key = typeof r.key === "string" ? r.key : "";
    if (!KEY.test(key) || seen.has(key)) continue;
    seen.add(key);
    const b: Block = { key, width: typeof r.width === "string" && WIDTH_IDS.has(r.width) ? (r.width as BlockWidth) : "full" };
    if (isNote(key)) b.text = typeof r.text === "string" ? r.text.slice(0, MAX_NOTE) : "";
    if (r.hidden === true && isSection(key)) b.hidden = true;
    out.push(b);
  }
  return out;
}

/**
 * The blocks to show, in order: stored blocks whose item still exists, then anything missing.
 * `available` lists the keys of items that exist right now (datasets, plates, ...), oldest first.
 */
export function resolveLayout(stored: Block[], available: string[]): Block[] {
  const exists = new Set<string>([...SECTIONS, ...available]);
  const out = stored.filter((b) => isNote(b.key) || exists.has(b.key));
  const have = new Set(out.map((b) => b.key));
  // Default order for anything not yet placed: text sections, then tools, then data, then protocols/schedule.
  const order = (k: string) =>
    ({ methods: 0, results: 1, body: 2, plate: 3, blot: 4, fluor: 5, dataset: 6, protocols: 7, schedule: 8 })[kindOf(k)] ?? 9;
  const missing = [...SECTIONS, ...available].filter((k) => !have.has(k)).sort((a, b) => order(a) - order(b));
  if (!stored.length) return missing.map((key) => ({ key, width: "full" }));
  // Sections that were never placed (older layouts) go in their default slot; new items go at the end.
  for (const key of missing) {
    if (isSection(key) && key !== "protocols" && key !== "schedule") {
      const at = out.findIndex((b) => order(b.key) > order(key));
      out.splice(at === -1 ? out.length : at, 0, { key, width: "full" });
    } else out.push({ key, width: "full" });
  }
  return out;
}

/** Move `key` so it sits at `index` (index counted in the list without it). */
export function moveTo(blocks: Block[], key: string, index: number): Block[] {
  const b = blocks.find((x) => x.key === key);
  if (!b) return blocks;
  const rest = blocks.filter((x) => x.key !== key);
  const i = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, i), b, ...rest.slice(i)];
}

/** Insert (or move) a block right after another one; at the end if `after` isn't found. */
export function insertAfter(blocks: Block[], after: string | undefined, block: Block): Block[] {
  const rest = blocks.filter((x) => x.key !== block.key);
  const i = after ? rest.findIndex((x) => x.key === after) : -1;
  const at = i === -1 ? rest.length : i + 1;
  return [...rest.slice(0, at), block, ...rest.slice(at)];
}

export const SPAN: Record<BlockWidth, string> = {
  full: "lg:col-span-12",
  twoThirds: "lg:col-span-8",
  half: "lg:col-span-6",
  third: "lg:col-span-4",
};

export function newNoteKey() {
  return `note:${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}
