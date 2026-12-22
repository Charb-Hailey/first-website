/**
 * Personal appearance settings (like BetterCanvas): background, accent color, font, text size,
 * card transparency and corner roundness. Kept in this browser's localStorage only.
 * The light/dark "look" itself stays with next-themes.
 */

export type BackgroundId =
  | "plain"
  | "cells"
  | "mito"
  | "cytoskeleton"
  | "chromosomes"
  | "neurons"
  | "tissue"
  | "blood"
  | "gram"
  | "colonies"
  | "gel"
  | "grid"
  | "image";
/** "atkinson" is the stored id for "whatever the look uses"; "hyper" is Atkinson chosen on purpose. */
export type FontId = "atkinson" | "hyper" | "geist" | "system" | "serif" | "rounded" | "mono" | "hand";

export type Appearance = {
  background: BackgroundId;
  /** 0–0.95: how much the page color is laid over the background, so text stays readable. */
  dim: number;
  /** px of blur on the background. */
  blur: number;
  /** Uploaded background, as a downscaled JPEG data URL. */
  image: string;
  /** Accent hue (0–360), or -1 for the look's own accent. */
  accent: number;
  font: FontId;
  /** Text size multiplier, 0.85–1.3. */
  scale: number;
  /** Card opacity over a background, 0.6–1. */
  cardAlpha: number;
  /** Settings version: 3 came with the Journal look, and starts everyone on its plain page. */
  v: number;
  /** Corner radius in rem. */
  radius: number;
};

export const DEFAULT_APPEARANCE: Appearance = {
  background: "plain",
  dim: 0.55,
  blur: 0,
  image: "",
  accent: -1,
  font: "atkinson",
  scale: 1,
  cardAlpha: 0.94,
  radius: 0.5,
  v: 3,
};

export const STORAGE_KEY = "lab-notebook-appearance";
export const CHANGE_EVENT = "lab-notebook-appearance";

/** `light`: a bright scene, which reads best with the Brightfield look. `dim`: the fade it starts with. */
export const BACKGROUNDS: { id: BackgroundId; label: string; hint: string; light?: boolean; dim: number }[] = [
  { id: "plain", label: "Plain", hint: "The look's own background", dim: 0.55 },
  { id: "cells", label: "Cancer cells (IF)", hint: "DAPI nuclei, phalloidin actin, tubulin", dim: 0.2 },
  { id: "mito", label: "Mitochondria", hint: "MitoTracker network around DAPI nuclei", dim: 0.2 },
  { id: "cytoskeleton", label: "Microtubules", hint: "α-tubulin radiating from centrosomes", dim: 0.2 },
  { id: "chromosomes", label: "Metaphase spread", hint: "Chromosomes with FISH probes", dim: 0.2 },
  { id: "neurons", label: "Neurons", hint: "Cultured neurons, MAP2 + Tau + DAPI", dim: 0.25 },
  { id: "tissue", label: "Tissue section", hint: "H&E-stained glands", light: true, dim: 0.35 },
  { id: "blood", label: "Blood smear", hint: "Wright-Giemsa: RBCs, neutrophils, lymphocytes", light: true, dim: 0.3 },
  { id: "gram", label: "Gram stain", hint: "Gram-positive cocci, Gram-negative rods", light: true, dim: 0.3 },
  { id: "colonies", label: "Agar plate", hint: "Blue-white screening colonies", light: true, dim: 0.35 },
  { id: "gel", label: "Agarose gel", hint: "DNA bands under UV", dim: 0.25 },
  { id: "grid", label: "Notebook paper", hint: "Graph-paper grid", light: true, dim: 0.2 },
  { id: "image", label: "Your own image", hint: "Upload a micrograph or photo", dim: 0.4 },
];

export const FONTS: { id: FontId; label: string; css: string }[] = [
  { id: "atkinson", label: "The look's own font", css: "var(--font-ui)" },
  { id: "hyper", label: "Atkinson Hyperlegible", css: "var(--font-atkinson)" },
  { id: "geist", label: "Geist", css: "var(--font-geist)" },
  { id: "system", label: "System", css: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif" },
  { id: "serif", label: "Serif (Lora)", css: "var(--font-lora), ui-serif, Georgia, serif" },
  { id: "rounded", label: "Rounded (Nunito)", css: "var(--font-nunito), ui-rounded, sans-serif" },
  { id: "mono", label: "Monospace", css: "var(--font-atkinson-mono), ui-monospace, monospace" },
  { id: "hand", label: "Handwritten (Caveat)", css: "var(--font-caveat), cursive" },
];

export const ACCENTS: { hue: number; label: string }[] = [
  { hue: -1, label: "Default" },
  { hue: 218, label: "DAPI blue" },
  { hue: 145, label: "GFP green" },
  { hue: 5, label: "mCherry red" },
  { hue: 291, label: "Cy5 magenta" },
  { hue: 45, label: "YFP gold" },
  { hue: 185, label: "Cyan" },
];

const clamp = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;

export function normalizeAppearance(input: unknown): Appearance {
  const saved = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  // Settings from before the Journal look: keep the text size and uploaded picture, start fresh on the rest.
  const r: Record<string, unknown> = saved.v === 3 ? saved : { scale: saved.scale, image: saved.image };
  const d = DEFAULT_APPEARANCE;
  return {
    background: BACKGROUNDS.some((b) => b.id === r.background) ? (r.background as BackgroundId) : d.background,
    dim: clamp(r.dim, 0, 0.95, d.dim),
    blur: clamp(r.blur, 0, 20, d.blur),
    image: typeof r.image === "string" && r.image.startsWith("data:image/") ? r.image : "",
    accent: r.accent === -1 ? -1 : clamp(r.accent, 0, 360, d.accent),
    font: FONTS.some((f) => f.id === r.font) ? (r.font as FontId) : d.font,
    scale: clamp(r.scale, 0.85, 1.3, d.scale),
    cardAlpha: clamp(r.cardAlpha, 0.6, 1, d.cardAlpha),
    radius: clamp(r.radius, 0, 1.25, d.radius),
    v: 3,
  };
}

export function readAppearance(): Appearance {
  try {
    return normalizeAppearance(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function writeAppearance(a: Appearance): string | null {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
  } catch {
    return "Your browser couldn't save that (the image may be too big).";
  }
  applyAppearance(a);
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return null;
}

/** Put the settings on <html> as CSS variables / attributes. Mirrors APPEARANCE_SCRIPT below. */
export function applyAppearance(a: Appearance) {
  const el = document.documentElement;
  const font = FONTS.find((f) => f.id === a.font);
  el.style.setProperty("--font-scale", String(a.scale));
  // 0.5 is "the look's own corners".
  if (a.radius === DEFAULT_APPEARANCE.radius) el.style.removeProperty("--radius");
  else el.style.setProperty("--radius", `${a.radius}rem`);
  el.style.setProperty("--card-alpha", String(a.cardAlpha));
  if (a.font !== "atkinson" && font) el.style.setProperty("--font-ui", font.css);
  else el.style.removeProperty("--font-ui");
  if (a.accent >= 0) el.style.setProperty("--accent-hue", String(a.accent));
  else el.style.removeProperty("--accent-hue");
  el.toggleAttribute("data-accent", a.accent >= 0);
  el.dataset.bg = a.background;
  el.dataset.font = a.font;
}

/**
 * Runs in <head> before the page paints, so there's no flash of the default look.
 * Kept tiny and dependency-free; it applies the same things as applyAppearance.
 */
export const APPEARANCE_SCRIPT = `(function(){try{var a=JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY)})||"{}"),e=document.documentElement,s=e.style,f=${JSON.stringify(
  Object.fromEntries(FONTS.map((f) => [f.id, f.css])),
)};if(a.v!==3)a={scale:a.scale};if(typeof a.scale=="number")s.setProperty("--font-scale",Math.min(1.3,Math.max(.85,a.scale)));if(typeof a.radius=="number"&&a.radius!==.5)s.setProperty("--radius",a.radius+"rem");if(typeof a.cardAlpha=="number")s.setProperty("--card-alpha",Math.max(.6,a.cardAlpha));if(a.font&&a.font!=="atkinson"&&f[a.font])s.setProperty("--font-ui",f[a.font]);if(typeof a.accent=="number"&&a.accent>=0){s.setProperty("--accent-hue",a.accent);e.setAttribute("data-accent","")}e.dataset.bg=a.background||"plain";e.dataset.font=a.font||"atkinson"}catch(_){}})()`;
