// Western blots: plan (lanes + antibodies + loading calculator), images with annotations, densitometry.
// Shared by server (validation) and browser (editor). Image pixels are only read in the browser.

export const BLOT_BUCKET = "blots";
export const MAX_BLOT_IMAGE_BYTES = 20 * 1024 * 1024;
export const BLOT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

export type Lane = {
  sample: string;
  group: string; // condition, e.g. "Vehicle" — lanes with the same group are replicates
  conc: number | null; // protein concentration, µg/µL (from BCA)
  load: number | null; // µg to load; empty = use the default
  ladder: boolean;
};

export type Antibody = {
  target: string;
  primary: string;
  primaryDil: string;
  secondary: string;
  secondaryDil: string;
  kda: number | null;
};

export type BlotPlan = {
  lanes: Lane[];
  antibodies: Antibody[];
  gel: string;
  ladder: string;
  notes: string;
  loadUg: number;
  finalUl: number;
  bufferX: number; // sample buffer strength, e.g. 4 for 4× Laemmli
};

export type Rect = { x: number; y: number; w: number; h: number };
export type Marker = { y: number; label: string };
export type Band = { id: string; target: string; y0: number; y1: number };

export type BlotImage = {
  id: string;
  path: string;
  name: string;
  width: number;
  height: number;
  crop: Rect; // in original image pixels
  lanes: { x0: number; x1: number; widthPct: number }; // lane area across the image (pixels)
  markers: Marker[];
  bands: Band[];
  darkBands: boolean; // true: dark bands on light background (most scans)
};

export type BlotQuant = { loading: string; control: string };

export type BlotData = { plan: BlotPlan; images: BlotImage[]; quant: BlotQuant };
export type Blot = { id: string; entry_id: string; user_id: string; name: string; data: BlotData };

export const MAX_LANES = 30;

export function emptyLane(i: number): Lane {
  return { sample: i === 0 ? "Ladder" : "", group: "", conc: null, load: null, ladder: i === 0 };
}

export const DEFAULT_BLOT: BlotData = {
  plan: {
    lanes: Array.from({ length: 10 }, (_, i) => emptyLane(i)),
    antibodies: [
      { target: "", primary: "", primaryDil: "1:1000", secondary: "", secondaryDil: "1:5000", kda: null },
      { target: "β-actin", primary: "", primaryDil: "1:5000", secondary: "", secondaryDil: "1:10000", kda: 42 },
    ],
    gel: "",
    ladder: "",
    notes: "",
    loadUg: 20,
    finalUl: 20,
    bufferX: 4,
  },
  images: [],
  quant: { loading: "", control: "" },
};

// ---------- validation ----------

const text = (v: unknown, max = 100) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, lo = -1e9, hi = 1e9) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const arr = (v: unknown) => (Array.isArray(v) ? v : []);

export function normalizeBlotData(input: unknown, ownerId?: string): BlotData {
  const d = obj(input);
  const p = obj(d.plan);
  const lanes = arr(p.lanes)
    .slice(0, MAX_LANES)
    .map((l) => {
      const o = obj(l);
      return {
        sample: text(o.sample),
        group: text(o.group),
        conc: num(o.conc, 0, 1e6),
        load: num(o.load, 0, 1e6),
        ladder: o.ladder === true,
      };
    });
  const antibodies = arr(p.antibodies)
    .slice(0, 10)
    .map((a) => {
      const o = obj(a);
      return {
        target: text(o.target),
        primary: text(o.primary, 200),
        primaryDil: text(o.primaryDil, 40),
        secondary: text(o.secondary, 200),
        secondaryDil: text(o.secondaryDil, 40),
        kda: num(o.kda, 0, 10000),
      };
    });
  const plan: BlotPlan = {
    lanes,
    antibodies,
    gel: text(p.gel, 200),
    ladder: text(p.ladder, 200),
    notes: text(p.notes, 5000),
    loadUg: num(p.loadUg, 0, 1e4) ?? 20,
    finalUl: num(p.finalUl, 0, 1e4) ?? 20,
    bufferX: num(p.bufferX, 1, 20) ?? 4,
  };

  const images = arr(d.images)
    .slice(0, 10)
    .flatMap((im): BlotImage[] => {
      const o = obj(im);
      const path = text(o.path, 300);
      // Images must live in the owner's own storage folder.
      if (!/^[0-9a-f-]{36}\/[\w-]+\/[\w.-]+$/i.test(path)) return [];
      if (ownerId && path.split("/")[0] !== ownerId) return [];
      const width = num(o.width, 1, 50000) ?? 1;
      const height = num(o.height, 1, 50000) ?? 1;
      const c = obj(o.crop);
      const crop = {
        x: num(c.x, 0, width) ?? 0,
        y: num(c.y, 0, height) ?? 0,
        w: num(c.w, 1, width) ?? width,
        h: num(c.h, 1, height) ?? height,
      };
      const ln = obj(o.lanes);
      return [
        {
          id: text(o.id, 40) || path,
          path,
          name: text(o.name, 200),
          width,
          height,
          crop,
          lanes: {
            x0: num(ln.x0, 0, width) ?? crop.x,
            x1: num(ln.x1, 0, width) ?? crop.x + crop.w,
            widthPct: num(ln.widthPct, 10, 100) ?? 80,
          },
          markers: arr(o.markers)
            .slice(0, 20)
            .map((m) => ({ y: num(obj(m).y, 0, height) ?? 0, label: text(obj(m).label, 20) })),
          bands: arr(o.bands)
            .slice(0, 20)
            .map((b, i) => {
              const bo = obj(b);
              const y0 = num(bo.y0, 0, height) ?? 0;
              const y1 = num(bo.y1, 0, height) ?? y0;
              return { id: text(bo.id, 40) || `b${i}`, target: text(bo.target), y0: Math.min(y0, y1), y1: Math.max(y0, y1) };
            }),
          darkBands: o.darkBands !== false,
        },
      ];
    });

  const q = obj(d.quant);
  return { plan, images, quant: { loading: text(q.loading), control: text(q.control) } };
}

// ---------- loading calculator ----------

export type LoadCalc = { sampleUl: number; bufferUl: number; waterUl: number; problem?: string } | null;

export function loadingVolumes(plan: BlotPlan, lane: Lane): LoadCalc {
  if (lane.ladder || !lane.conc) return null;
  const ug = lane.load ?? plan.loadUg;
  const sampleUl = ug / lane.conc;
  const bufferUl = plan.finalUl / plan.bufferX;
  const waterUl = plan.finalUl - sampleUl - bufferUl;
  return {
    sampleUl,
    bufferUl,
    waterUl: Math.max(0, waterUl),
    problem:
      waterUl < -1e-9
        ? `Too dilute: ${ug} µg needs ${sampleUl.toFixed(1)} µL, more than fits. Raise the final volume or load less.`
        : undefined,
  };
}

// ---------- densitometry ----------

export function laneBoxes(img: BlotImage, n: number) {
  const { x0, x1, widthPct } = img.lanes;
  const pitch = (x1 - x0) / Math.max(1, n);
  const w = (pitch * widthPct) / 100;
  return Array.from({ length: n }, (_, i) => {
    const cx = x0 + pitch * (i + 0.5);
    return { cx, xa: cx - w / 2, xb: cx + w / 2 };
  });
}

/**
 * Integrated band intensity in a box, like ImageJ's gel analyzer:
 * average each row across the lane → profile; draw a straight baseline between the profile's two ends;
 * sum the area above the baseline. `gray` is 0–255, row-major, width `w`.
 */
export function bandVolume(
  gray: Uint8ClampedArray | number[],
  w: number,
  box: { xa: number; xb: number; y0: number; y1: number },
  darkBands: boolean,
) {
  const xa = Math.max(0, Math.round(box.xa));
  const xb = Math.min(w - 1, Math.round(box.xb));
  const y0 = Math.max(0, Math.round(box.y0));
  const y1 = Math.round(box.y1);
  if (xb <= xa || y1 <= y0) return 0;
  const profile: number[] = [];
  for (let y = y0; y <= y1; y++) {
    let sum = 0;
    for (let x = xa; x <= xb; x++) {
      const g = gray[y * w + x] ?? 0;
      sum += darkBands ? 255 - g : g;
    }
    profile.push(sum / (xb - xa + 1));
  }
  const k = Math.min(2, Math.floor(profile.length / 4)) || 1;
  const start = profile.slice(0, k).reduce((a, b) => a + b, 0) / k;
  const end = profile.slice(-k).reduce((a, b) => a + b, 0) / k;
  let area = 0;
  profile.forEach((v, i) => {
    const base = start + ((end - start) * i) / Math.max(1, profile.length - 1);
    area += Math.max(0, v - base);
  });
  return area * (xb - xa + 1);
}

export function bandKey(img: BlotImage, band: Band, images: BlotImage[]) {
  const name = band.target || "Band";
  const dupes = images.flatMap((im) => im.bands.filter((b) => (b.target || "Band") === name).map(() => im.id));
  return dupes.length > 1 ? `${name} (${img.name || "image"})` : name;
}

export type QuantRow = { lane: number; sample: string; group: string; raw: Record<string, number> };
export type QuantResult = {
  keys: string[];
  rows: QuantRow[];
  normalized?: { key: string; values: { lane: number; ratio: number; relative: number | null }[] }[];
  groups: string[];
  problem?: string;
};

export function laneGroup(l: Lane) {
  return l.group.trim() || l.sample.trim() || "(unnamed)";
}

/** volumes: key → per-lane integrated intensities (index = lane number). */
export function quantify(plan: BlotPlan, quant: BlotQuant, volumes: Map<string, number[]>): QuantResult {
  const keys = [...volumes.keys()];
  const rows: QuantRow[] = plan.lanes.flatMap((l, i) =>
    l.ladder ? [] : [{ lane: i, sample: l.sample || `Lane ${i + 1}`, group: laneGroup(l), raw: Object.fromEntries(keys.map((k) => [k, volumes.get(k)![i] ?? 0])) }],
  );
  const groups = [...new Set(rows.map((r) => r.group))];
  if (!keys.length) return { keys, rows, groups, problem: "Mark at least one band on an image." };
  if (!quant.loading || !volumes.has(quant.loading)) return { keys, rows, groups, problem: "Choose your loading control band." };

  const normalized = keys
    .filter((k) => k !== quant.loading)
    .map((key) => {
      const values = rows.map((r) => {
        const lc = r.raw[quant.loading];
        return { lane: r.lane, ratio: lc > 0 ? r.raw[key] / lc : NaN, relative: null as number | null };
      });
      const ctrl = values.filter((v, i) => rows[i].group === quant.control && Number.isFinite(v.ratio));
      const base = ctrl.length ? ctrl.reduce((a, v) => a + v.ratio, 0) / ctrl.length : NaN;
      for (const v of values) v.relative = Number.isFinite(base) && base > 0 && Number.isFinite(v.ratio) ? v.ratio / base : null;
      return { key, values };
    });
  return {
    keys,
    rows,
    groups,
    normalized,
    problem: !quant.control || !groups.includes(quant.control) ? "Choose the control group to compare against." : undefined,
  };
}
