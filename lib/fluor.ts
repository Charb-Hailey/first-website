// Fluorescence channel merges: shared types, palette and validation (used on server and client).

export const FLUOR_BUCKET = "fluor";
export const MAX_FLUOR_FILE_BYTES = 60 * 1024 * 1024;
export const FLUOR_FILE_TYPES = ["image/tiff", "image/png", "image/jpeg", "image/webp"];
export const MAX_CHANNELS = 4;

export const FLUOR_KEYS = ["dapi", "gfp", "mcherry", "cy5", "gray"] as const;
export type FluorKey = (typeof FLUOR_KEYS)[number];

/**
 * Display colors for each fluorophore. `safe` is the colorblind-safe swap:
 * red becomes magenta (so red/green overlap reads as white, not yellow), green and blue stay.
 */
export const FLUORS: Record<FluorKey, { label: string; color: string; safe: string; hint: string }> = {
  dapi: { label: "DAPI", color: "#4C8DFF", safe: "#4C8DFF", hint: "Blue: DAPI, Hoechst" },
  gfp: { label: "GFP", color: "#34E07A", safe: "#34E07A", hint: "Green: GFP, FITC, Alexa 488" },
  mcherry: { label: "mCherry", color: "#FF4B3A", safe: "#FF3DF5", hint: "Red: mCherry, TRITC, Alexa 594" },
  cy5: { label: "Cy5", color: "#E44CFF", safe: "#D9D9D9", hint: "Far red: Cy5, Alexa 647" },
  gray: { label: "Gray", color: "#E6E6E6", safe: "#E6E6E6", hint: "Gray: brightfield, other" },
};

export function fluorColor(key: FluorKey, colorblindSafe: boolean) {
  return colorblindSafe ? FLUORS[key].safe : FLUORS[key].color;
}

export type FluorChannel = {
  id: string;
  path: string; // "<user>/<merge>/<file>" in the private "fluor" bucket
  name: string;
  fluor: FluorKey;
  color: string; // the color actually shown (already includes the colorblind-safe swap)
  min: number; // raw pixel value shown as black
  max: number; // raw pixel value shown at full color
  visible: boolean;
  bitDepth: number; // 8 or 16
  width: number;
  height: number;
};

export type FluorProfile = { x0: number; y0: number; x1: number; y1: number }; // full-resolution pixels

export type FluorData = {
  channels: FluorChannel[];
  umPerPx: number | null;
  colorblindSafe: boolean;
  profile: FluorProfile | null;
  composite: string | null; // "<user>/<merge>/composite.png"
};

export type FluorMerge = { id: string; entry_id: string; user_id: string; name: string; data: FluorData };

export const DEFAULT_FLUOR: FluorData = {
  channels: [],
  umPerPx: null,
  colorblindSafe: false,
  profile: null,
  composite: null,
};

/** Guess the fluorophore from a file or page name, so "C2-GFP.tif" starts out green. */
export function guessFluor(name: string, index: number): FluorKey {
  const n = name.toLowerCase();
  if (/dapi|hoechst|nuc|blue|405/.test(n)) return "dapi";
  if (/gfp|fitc|488|green|yfp/.test(n)) return "gfp";
  if (/cherry|rfp|tritc|594|561|568|555|red|texas|mito/.test(n)) return "mcherry";
  if (/cy5|647|640|far.?red|633/.test(n)) return "cy5";
  return (["dapi", "gfp", "mcherry", "cy5"] as const)[index % 4];
}

// ---------- validation ----------

const text = (v: unknown, max = 100) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, lo = -1e9, hi = 1e9) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const arr = (v: unknown) => (Array.isArray(v) ? v : []);
const PATH = /^[0-9a-f-]{36}\/[\w-]+\/[\w.-]+$/i;
const HEX = /^#[0-9a-f]{6}$/i;

export function normalizeFluorData(input: unknown, ownerId?: string): FluorData {
  const d = obj(input);
  const okPath = (p: string) => PATH.test(p) && (!ownerId || p.split("/")[0] === ownerId);
  const channels = arr(d.channels)
    .slice(0, MAX_CHANNELS)
    .flatMap((c): FluorChannel[] => {
      const o = obj(c);
      const path = text(o.path, 300);
      if (!okPath(path)) return [];
      const fluor = (FLUOR_KEYS as readonly string[]).includes(o.fluor as string) ? (o.fluor as FluorKey) : "gray";
      const bitDepth = o.bitDepth === 8 ? 8 : 16;
      const top = bitDepth === 8 ? 255 : 65535;
      const min = num(o.min, 0, top) ?? 0;
      const max = num(o.max, 0, top) ?? top;
      return [
        {
          id: text(o.id, 40) || crypto.randomUUID(),
          path,
          name: text(o.name, 120),
          fluor,
          color: HEX.test(text(o.color, 7)) ? text(o.color, 7) : FLUORS[fluor].color,
          min: Math.min(min, max - 1),
          max: Math.max(max, min + 1),
          visible: o.visible !== false,
          bitDepth,
          width: num(o.width, 1, 50000) ?? 1,
          height: num(o.height, 1, 50000) ?? 1,
        },
      ];
    });
  const p = obj(d.profile);
  const profileNums = [p.x0, p.y0, p.x1, p.y1].map((v) => num(v, 0, 50000));
  const composite = text(d.composite, 300);
  return {
    channels,
    umPerPx: num(d.umPerPx, 1e-6, 1e5),
    colorblindSafe: d.colorblindSafe === true,
    profile: profileNums.every((v) => v !== null)
      ? { x0: profileNums[0]!, y0: profileNums[1]!, x1: profileNums[2]!, y1: profileNums[3]! }
      : null,
    composite: composite && okPath(composite) ? composite : null,
  };
}

/** Every storage path a merge references (channel files and the composite). */
export function fluorPaths(data: FluorData) {
  return [...new Set([...data.channels.map((c) => c.path), ...(data.composite ? [data.composite] : [])])];
}
