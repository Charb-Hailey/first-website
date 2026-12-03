/**
 * Procedural cells for the specimen views: an interphase cell (nucleus with chromatin and nucleoli,
 * stress fibers and cortical actin, mitochondria) and a metaphase cell. Drawn once per sprite with
 * Canvas 2D, then reused by the WebGL microscope (lib/specimen-gl.ts) and the 2D fallback.
 */

export type RGB = [number, number, number];
export type Mode = "fluor" | "stain";
export type Palette = { nuc: RGB; actin: RGB; mito: RGB };

export const FLUOR: Palette = { nuc: [76, 141, 255], actin: [52, 224, 122], mito: [255, 75, 58] };
export const STAIN: Palette = { nuc: [70, 58, 150], actin: [214, 92, 140], mito: [168, 52, 104] };

export const SPRITE = 280; // css px, sprite canvas side
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Closed, smooth, irregular outline: a cell spreading on glass. */
function cellOutline(rng: () => number, R: number, stretch: number) {
  const p = [rng() * 6.28, rng() * 6.28, rng() * 6.28, rng() * 6.28];
  const a = [0.16 + rng() * 0.1, 0.08 + rng() * 0.08, 0.05 + rng() * 0.05, 0.03 + rng() * 0.03];
  const pts: [number, number][] = [];
  const n = 72;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const r =
      R * (1 + a[0] * Math.sin(2 * t + p[0]) + a[1] * Math.sin(3 * t + p[1]) + a[2] * Math.sin(5 * t + p[2]) + a[3] * Math.sin(8 * t + p[3]));
    pts.push([Math.cos(t) * r * stretch, Math.sin(t) * r]);
  }
  return pts;
}

function tracePath(ctx: CanvasRenderingContext2D, pts: [number, number][]) {
  ctx.beginPath();
  const n = pts.length;
  const mid = (i: number) => [(pts[i][0] + pts[(i + 1) % n][0]) / 2, (pts[i][1] + pts[(i + 1) % n][1]) / 2];
  const m0 = mid(n - 1);
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(i);
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  ctx.closePath();
}

/** One interphase cell, pre-rendered once into its own canvas. */
export function makeCell(seed: number, mode: Mode, dpr: number, palette?: Palette): HTMLCanvasElement {
  const rng = mulberry32(seed);
  const C = palette ?? (mode === "fluor" ? FLUOR : STAIN);
  const glow = mode === "fluor" ? 1 : 0;
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.round(SPRITE * dpr);
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  ctx.translate(SPRITE / 2, SPRITE / 2);
  ctx.globalCompositeOperation = mode === "fluor" ? "lighter" : "source-over";

  const R = 72 + rng() * 26;
  const stretch = 0.85 + rng() * 0.55;
  const outline = cellOutline(rng, R, stretch);

  // Cytoplasm and actin.
  ctx.save();
  tracePath(ctx, outline);
  ctx.fillStyle = rgba(C.actin, mode === "fluor" ? 0.045 : 0.16);
  ctx.fill();
  ctx.clip();
  const fiberAngle = rng() * Math.PI;
  const fibers = 6 + Math.floor(rng() * 7);
  for (let i = 0; i < fibers; i++) {
    const ang = fiberAngle + (rng() - 0.5) * 0.45;
    const off = (rng() - 0.5) * R * 1.5;
    const along = (rng() - 0.5) * R * 0.6;
    const px = -Math.sin(ang);
    const py = Math.cos(ang);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const cx = px * off + dx * along;
    const cy = py * off + dy * along;
    const half = R * (0.45 + rng() * 0.6);
    const w = 0.7 + rng() * 1.3;
    // A spindle-shaped bundle: thick in the middle, tapering to points at the focal adhesions.
    ctx.beginPath();
    ctx.moveTo(cx - dx * half, cy - dy * half);
    ctx.quadraticCurveTo(cx + px * w, cy + py * w, cx + dx * half, cy + dy * half);
    ctx.quadraticCurveTo(cx - px * w, cy - py * w, cx - dx * half, cy - dy * half);
    ctx.fillStyle = rgba(C.actin, mode === "fluor" ? 0.22 + rng() * 0.38 : 0.14 + rng() * 0.16);
    ctx.shadowColor = rgba(C.actin, 0.8 * glow);
    ctx.shadowBlur = 3 * glow;
    ctx.fill();
  }
  ctx.restore();

  // Cortical actin along the membrane, and filopodia reaching out.
  ctx.save();
  ctx.lineCap = "round";
  ctx.shadowColor = rgba(C.actin, 0.9 * glow);
  ctx.shadowBlur = 8 * glow;
  const lead = rng() * outline.length;
  const segs = 18;
  const per = outline.length / segs;
  for (let k = 0; k < segs; k++) {
    const from = Math.floor(k * per);
    const to = Math.floor((k + 1) * per);
    const dist = Math.min(Math.abs(from - lead), outline.length - Math.abs(from - lead)) / (outline.length / 2);
    const bright = (1 - dist) ** 2; // brightest at the leading edge
    ctx.beginPath();
    ctx.moveTo(outline[from][0], outline[from][1]);
    for (let q = from + 1; q <= to; q++) ctx.lineTo(outline[q % outline.length][0], outline[q % outline.length][1]);
    ctx.strokeStyle = rgba(C.actin, (mode === "fluor" ? 0.18 : 0.14) + bright * (mode === "fluor" ? 0.55 : 0.25) + rng() * 0.08);
    ctx.lineWidth = 1 + bright * 2.6;
    ctx.stroke();
  }
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 26; i++) {
    const [x, y] = outline[Math.floor(rng() * outline.length)];
    const d = Math.hypot(x, y);
    const L = 5 + rng() * 16;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (x / d) * L + (rng() - 0.5) * 4, y + (y / d) * L + (rng() - 0.5) * 4);
    ctx.strokeStyle = rgba(C.actin, 0.25 + rng() * 0.3);
    ctx.stroke();
  }
  ctx.restore();

  // Nucleus position (slightly off-center, as in a migrating cell).
  const nx = (rng() - 0.5) * R * 0.35;
  const ny = (rng() - 0.5) * R * 0.3;
  const nrx = 22 + rng() * 9;
  const nry = 16 + rng() * 7;
  const nrot = rng() * Math.PI;

  // Mitochondria: short tubules in the cytoplasm, denser near the nucleus.
  ctx.save();
  tracePath(ctx, outline);
  ctx.clip();
  ctx.lineCap = "round";
  const mitos = 48 + Math.floor(rng() * 34);
  for (let i = 0; i < mitos; i++) {
    const t = rng() * Math.PI * 2;
    const rr = nrx * 1.15 + Math.pow(rng(), 2.2) * R * 0.8;
    const x = nx + Math.cos(t) * rr * stretch;
    const y = ny + Math.sin(t) * rr;
    const ang = t + Math.PI / 2 + (rng() - 0.5) * 1.4;
    const L = 4 + rng() * 11;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(ang) * L * 0.5, y - Math.sin(ang) * L * 0.5);
    ctx.quadraticCurveTo(
      x + (rng() - 0.5) * 5,
      y + (rng() - 0.5) * 5,
      x + Math.cos(ang) * L * 0.5,
      y + Math.sin(ang) * L * 0.5,
    );
    ctx.strokeStyle = rgba(C.mito, mode === "fluor" ? 0.4 + rng() * 0.5 : 0.3 + rng() * 0.3);
    ctx.lineWidth = 1.1 + rng() * 1.2;
    ctx.shadowColor = rgba(C.mito, 0.85 * glow);
    ctx.shadowBlur = 5 * glow;
    ctx.stroke();
  }
  ctx.restore();

  // Nucleus with chromatin texture and darker nucleoli.
  ctx.save();
  ctx.translate(nx, ny);
  ctx.rotate(nrot);
  ctx.beginPath();
  ctx.ellipse(0, 0, nrx, nry, 0, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(-nrx * 0.2, -nry * 0.2, 1, 0, 0, nrx);
  g.addColorStop(0, rgba(C.nuc, mode === "fluor" ? 0.95 : 0.8));
  g.addColorStop(1, rgba(C.nuc, mode === "fluor" ? 0.5 : 0.62));
  ctx.fillStyle = g;
  ctx.shadowColor = rgba(C.nuc, 0.9 * glow);
  ctx.shadowBlur = 14 * glow;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.clip();
  for (let i = 0; i < 70; i++) {
    ctx.beginPath();
    ctx.arc((rng() - 0.5) * nrx * 2, (rng() - 0.5) * nry * 2, 0.8 + rng() * 2.4, 0, Math.PI * 2);
    ctx.fillStyle = rgba(C.nuc, 0.12 + rng() * 0.22);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "destination-out";
  const nucleoli = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < nucleoli; i++) {
    ctx.beginPath();
    ctx.ellipse((rng() - 0.5) * nrx, (rng() - 0.5) * nry, 2.5 + rng() * 2.5, 2 + rng() * 2, rng() * 3, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fill();
  }
  ctx.restore();

  return cv;
}

/** A cell in metaphase: rounded up, chromosomes lined up on the plate, spindle fibers to the poles. */
export function makeMitoticCell(seed: number, mode: Mode, dpr: number, palette?: Palette): HTMLCanvasElement {
  const rng = mulberry32(seed);
  const C = palette ?? (mode === "fluor" ? FLUOR : STAIN);
  const glow = mode === "fluor" ? 1 : 0;
  const cv = document.createElement("canvas");
  cv.width = cv.height = Math.round(SPRITE * dpr);
  const ctx = cv.getContext("2d")!;
  ctx.scale(dpr, dpr);
  ctx.translate(SPRITE / 2, SPRITE / 2);
  ctx.globalCompositeOperation = mode === "fluor" ? "lighter" : "source-over";
  const R = 46;

  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fillStyle = rgba(C.actin, mode === "fluor" ? 0.08 : 0.16);
  ctx.fill();
  ctx.strokeStyle = rgba(C.actin, mode === "fluor" ? 0.7 : 0.35);
  ctx.lineWidth = 2.2;
  ctx.shadowColor = rgba(C.actin, glow);
  ctx.shadowBlur = 12 * glow;
  ctx.stroke();

  // Spindle (drawn in the actin channel's color, as if co-stained for tubulin).
  ctx.lineWidth = 0.8;
  for (let i = 0; i < 22; i++) {
    const yPlate = (i / 21 - 0.5) * 34;
    for (const pole of [-30, 30]) {
      ctx.beginPath();
      ctx.moveTo(pole, 0);
      ctx.quadraticCurveTo(pole * 0.45, yPlate * 0.9, 0, yPlate);
      ctx.strokeStyle = rgba(C.actin, 0.12 + rng() * 0.2);
      ctx.shadowBlur = 3 * glow;
      ctx.stroke();
    }
  }
  // Metaphase plate.
  for (let i = 0; i < 26; i++) {
    ctx.beginPath();
    ctx.ellipse((rng() - 0.5) * 6, (rng() - 0.5) * 36, 1.6 + rng() * 1.4, 2.6 + rng() * 2, rng() * 3, 0, Math.PI * 2);
    ctx.fillStyle = rgba(C.nuc, mode === "fluor" ? 0.65 + rng() * 0.35 : 0.6);
    ctx.shadowColor = rgba(C.nuc, glow);
    ctx.shadowBlur = 8 * glow;
    ctx.fill();
  }
  // Mitochondria scattered through the rounded cell.
  for (let i = 0; i < 26; i++) {
    const t = rng() * Math.PI * 2;
    const r = 14 + rng() * (R - 18);
    ctx.beginPath();
    ctx.arc(Math.cos(t) * r, Math.sin(t) * r, 1.2 + rng(), 0, Math.PI * 2);
    ctx.fillStyle = rgba(C.mito, 0.5 + rng() * 0.4);
    ctx.shadowColor = rgba(C.mito, glow);
    ctx.shadowBlur = 4 * glow;
    ctx.fill();
  }
  return cv;
}

