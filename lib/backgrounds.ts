/**
 * Procedural science backgrounds, painted once onto a 2D canvas (no image files, nothing downloaded).
 * Each painter takes the canvas size in CSS pixels and a `k` size factor (1 = full page, smaller for thumbnails).
 */

import { mulberry32 } from "@/lib/specimen-sprites";

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number, k: number, seed: number) => void;

const TAU = Math.PI * 2;

/* ---------- Neurons: MAP2 dendrites (green), Tau axons (magenta), DAPI nuclei ---------- */

const neurons: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed);
  ctx.fillStyle = "#020307";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Each branch is one path: a wide faint stroke for the glow, then a thin bright core.
  // (Canvas shadowBlur looks similar but is far too slow on a full-screen canvas.)
  function branch(x: number, y: number, a: number, len: number, width: number, depth: number, rgb: string) {
    const pts: [number, number][] = [[x, y]];
    const kids: [number, number, number][] = [];
    const steps = Math.max(3, Math.round(len / (7 * k)));
    let px = x;
    let py = y;
    for (let i = 0; i < steps; i++) {
      a += (rnd() - 0.5) * 0.35;
      px += Math.cos(a) * 7 * k;
      py += Math.sin(a) * 7 * k;
      pts.push([px, py]);
      if (depth > 0 && rnd() < 0.07) kids.push([px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.6)]);
    }
    for (const [lw, alpha] of [
      [width * 4, 0.07],
      [width * 2, 0.16],
      [width, 0.6],
    ] as const) {
      ctx.strokeStyle = `rgba(${rgb},${alpha})`;
      ctx.lineWidth = Math.max(0.6, lw);
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const [qx, qy] of pts) ctx.lineTo(qx, qy);
      ctx.stroke();
    }
    if (depth > 0) {
      for (const [kx, ky, ka] of kids) branch(kx, ky, ka, len * 0.55, width * 0.7, depth - 1, rgb);
      branch(px, py, a - 0.35 - rnd() * 0.3, len * 0.6, width * 0.65, depth - 1, rgb);
      branch(px, py, a + 0.35 + rnd() * 0.3, len * 0.6, width * 0.65, depth - 1, rgb);
    }
  }

  function glow(x: number, y: number, r: number, rgb: string, alpha: number) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // Scattered glial / out-of-focus nuclei.
  const nNuc = Math.round((w * h) / (5200 * k * k));
  for (let i = 0; i < nNuc; i++) glow(rnd() * w, rnd() * h, (6 + rnd() * 6) * k, "70,110,255", 0.35 + rnd() * 0.35);

  const n = Math.max(4, Math.round((w * h) / (70000 * k * k)));
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    // Axon: long, thin, magenta (Tau).
    branch(x, y, rnd() * TAU, (260 + rnd() * 260) * k, 1.1 * k, 1, "255,70,200");
    // Dendrites: thicker, green (MAP2), tapering at each fork.
    const dend = 4 + Math.floor(rnd() * 4);
    for (let d = 0; d < dend; d++) branch(x, y, (d / dend) * TAU + rnd() * 0.6, (60 + rnd() * 70) * k, 3 * k, 3, "70,255,150");
    // Soma and nucleus.
    const r = (11 + rnd() * 5) * k;
    glow(x, y, r * 2.6, "60,255,140", 0.35);
    glow(x, y, r * 1.2, "150,255,190", 0.9);
    glow(x, y, r * 0.75, "80,120,255", 0.95);
  }
  ctx.globalCompositeOperation = "source-over";
};

/* ---------- Tissue: H&E-stained glands in stroma ---------- */

const tissue: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed);
  ctx.fillStyle = "#f2c9d8";
  ctx.fillRect(0, 0, w, h);
  // Stroma: wavy eosin fibers.
  const fibers = Math.round((w * h) / (900 * k * k));
  for (let i = 0; i < fibers; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const a = rnd() * TAU;
    const L = (20 + rnd() * 50) * k;
    ctx.strokeStyle = `rgba(${200 + rnd() * 40},${70 + rnd() * 60},${120 + rnd() * 50},${0.12 + rnd() * 0.2})`;
    ctx.lineWidth = (1 + rnd() * 2.5) * k;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a + 0.5) * L * 0.5, y + Math.sin(a + 0.5) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L);
    ctx.stroke();
  }
  // Glands: white lumen, pink cytoplasm ring, purple nuclei lined up around it.
  const glands = Math.max(3, Math.round((w * h) / (60000 * k * k)));
  for (let g = 0; g < glands; g++) {
    const cx = rnd() * w;
    const cy = rnd() * h;
    const rx = (40 + rnd() * 50) * k;
    const ry = rx * (0.55 + rnd() * 0.4);
    const rot = rnd() * TAU;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = "rgba(226,120,170,0.55)";
    ctx.beginPath();
    ctx.ellipse(0, 0, rx + 16 * k, ry + 16 * k, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fbf2f6";
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 0.72, ry * 0.62, 0, 0, TAU);
    ctx.fill();
    const count = Math.round(((rx + ry) * 2.2) / (6 * k));
    for (let i = 0; i < count; i++) {
      const t = (i / count) * TAU + rnd() * 0.04;
      const px = Math.cos(t) * (rx + 6 * k);
      const py = Math.sin(t) * (ry + 6 * k);
      ctx.fillStyle = `rgba(${70 + rnd() * 40},${40 + rnd() * 30},${130 + rnd() * 40},${0.75 + rnd() * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(px, py, 5.5 * k, 2.4 * k, Math.atan2(py * rx, px * ry), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  // Stromal fibroblasts (spindles), lymphocytes (dots), red blood cells.
  const cells = Math.round((w * h) / (1400 * k * k));
  for (let i = 0; i < cells; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = rnd();
    if (r < 0.55) {
      ctx.fillStyle = `rgba(90,50,140,${0.45 + rnd() * 0.35})`;
      ctx.beginPath();
      ctx.ellipse(x, y, (4 + rnd() * 4) * k, 1.4 * k, rnd() * TAU, 0, TAU);
      ctx.fill();
    } else if (r < 0.85) {
      ctx.fillStyle = `rgba(60,30,110,${0.7 + rnd() * 0.25})`;
      ctx.beginPath();
      ctx.arc(x, y, (2 + rnd()) * k, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(230,60,70,${0.55 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.arc(x, y, 3 * k, 0, TAU);
      ctx.fill();
    }
  }
};

/* ---------- Agar plate with blue-white screening colonies ---------- */

const colonies: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed);
  const bg = ctx.createRadialGradient(w * 0.4, h * 0.35, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
  bg.addColorStop(0, "#f1d9a2");
  bg.addColorStop(1, "#d2a65d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // Faint agar texture.
  for (let i = 0; i < (w * h) / (300 * k * k); i++) {
    ctx.fillStyle = `rgba(255,255,255,${rnd() * 0.05})`;
    ctx.fillRect(rnd() * w, rnd() * h, 2 * k, 2 * k);
  }
  const n = Math.round((w * h) / (2600 * k * k));
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (2.5 + Math.pow(rnd(), 2) * 12) * k;
    const blue = rnd() < 0.18;
    ctx.fillStyle = "rgba(90,60,10,0.18)";
    ctx.beginPath();
    ctx.arc(x + r * 0.15, y + r * 0.2, r * 1.05, 0, TAU);
    ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    if (blue) {
      g.addColorStop(0, "#9fb4ff");
      g.addColorStop(0.5, "#3552c8");
      g.addColorStop(1, "#24358c");
    } else {
      g.addColorStop(0, "#fffdf5");
      g.addColorStop(0.7, "#f6ead0");
      g.addColorStop(1, "#e2cfa6");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
};

/* ---------- Agarose gel under UV ---------- */

const gel: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed);
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#120814");
  bg.addColorStop(1, "#07040a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const laneW = 34 * k;
  const gap = 16 * k;
  const lanes = Math.floor((w - gap) / (laneW + gap));
  const left = (w - lanes * (laneW + gap) + gap) / 2;
  const top = 40 * k;
  const run = h - top - 30 * k;
  // A real ladder: sizes in bp, migration ~ log(size).
  const ladder = [10000, 8000, 6000, 5000, 4000, 3000, 2000, 1500, 1000, 750, 500, 250];
  const pos = (bp: number) => top + run * (1 - (Math.log10(bp) - 2.2) / (4.1 - 2.2));
  ctx.globalCompositeOperation = "lighter";
  for (let l = 0; l < lanes; l++) {
    const x = left + l * (laneW + gap);
    // Well
    ctx.fillStyle = "rgba(255,140,90,0.10)";
    ctx.fillRect(x, top - 14 * k, laneW, 6 * k);
    const isLadder = l % 7 === 0;
    const bands: { bp: number; amt: number }[] = isLadder
      ? ladder.map((bp) => ({ bp, amt: bp === 3000 || bp === 1000 ? 1 : 0.6 }))
      : Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({ bp: Math.pow(10, 2.4 + rnd() * 1.5), amt: 0.35 + rnd() * 0.65 }));
    // Smear in some lanes (degraded RNA / genomic DNA).
    if (!isLadder && rnd() < 0.2) {
      const s = ctx.createLinearGradient(0, top, 0, top + run);
      s.addColorStop(0, "rgba(255,150,90,0.25)");
      s.addColorStop(1, "rgba(255,150,90,0)");
      ctx.fillStyle = s;
      ctx.fillRect(x + 2 * k, top, laneW - 4 * k, run);
    }
    for (const b of bands) {
      const y = pos(b.bp);
      const halo = ctx.createLinearGradient(0, y - 9 * k, 0, y + 9 * k);
      halo.addColorStop(0, "rgba(255,110,60,0)");
      halo.addColorStop(0.5, `rgba(255,110,60,${0.3 * b.amt})`);
      halo.addColorStop(1, "rgba(255,110,60,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(x - 4 * k, y - 9 * k, laneW + 8 * k, 18 * k);
      ctx.fillStyle = `rgba(255,${170 + b.amt * 60},${120 + b.amt * 80},${0.35 + b.amt * 0.55})`;
      ctx.beginPath();
      ctx.roundRect(x, y - 2.5 * k, laneW, 5 * k, 2.5 * k);
      ctx.fill();
    }
  }
  ctx.globalCompositeOperation = "source-over";
};

/* ---------- Notebook graph paper ---------- */

const grid: Painter = (ctx, w, h, k) => {
  ctx.fillStyle = "#fbf9f1";
  ctx.fillRect(0, 0, w, h);
  const step = 20 * k;
  for (let x = 0; x < w; x += step) {
    ctx.fillStyle = Math.round(x / step) % 5 === 0 ? "rgba(70,130,200,0.35)" : "rgba(70,130,200,0.16)";
    ctx.fillRect(Math.round(x), 0, 1, h);
  }
  for (let y = 0; y < h; y += step) {
    ctx.fillStyle = Math.round(y / step) % 5 === 0 ? "rgba(70,130,200,0.35)" : "rgba(70,130,200,0.16)";
    ctx.fillRect(0, Math.round(y), w, 1);
  }
  ctx.fillStyle = "rgba(220,60,70,0.45)";
  ctx.fillRect(Math.round(72 * k), 0, Math.max(1, 1.5 * k), h);
};

/* ---------- Shared helpers for the fluorescence scenes ---------- */

function softDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** Stroke the current path three times (wide+faint → thin+bright) for a glow without shadowBlur. */
function glowStroke(ctx: CanvasRenderingContext2D, rgb: string, width: number, strength = 1) {
  for (const [m, a] of [
    [4, 0.06],
    [2, 0.14],
    [1, 0.55],
  ] as const) {
    ctx.strokeStyle = `rgba(${rgb},${a * strength})`;
    ctx.lineWidth = Math.max(0.5, width * m);
    ctx.stroke();
  }
}

/** An irregular, smooth closed outline (a cell or nucleus). */
function blob(ctx: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, rx: number, ry: number, rot: number, wobble = 0.22, n = 12) {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    const f = 1 - wobble / 2 + rnd() * wobble;
    const px = Math.cos(t) * rx * f;
    const py = Math.sin(t) * ry * f;
    pts.push([x + px * Math.cos(rot) - py * Math.sin(rot), y + px * Math.sin(rot) + py * Math.cos(rot)]);
  }
  ctx.beginPath();
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  ctx.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  ctx.closePath();
}

type CellSpot = { x: number; y: number; r: number; rot: number };

/** Spread cells over the area without too much overlap. */
function placeCells(rnd: () => number, w: number, h: number, r0: number, r1: number, perArea: number): CellSpot[] {
  const want = Math.max(5, Math.round((w * h) / perArea));
  const out: CellSpot[] = [];
  for (let tries = 0; out.length < want && tries < want * 30; tries++) {
    const r = r0 + rnd() * (r1 - r0);
    const x = rnd() * w;
    const y = rnd() * h;
    if (out.some((c) => Math.hypot(c.x - x, c.y - y) < (c.r + r) * 0.8)) continue;
    out.push({ x, y, r, rot: rnd() * TAU });
  }
  return out;
}

function nucleus(ctx: CanvasRenderingContext2D, rnd: () => number, x: number, y: number, r: number, rot: number) {
  ctx.globalCompositeOperation = "lighter";
  softDot(ctx, x, y, r * 1.6, "60,100,255", 0.25);
  blob(ctx, rnd, x, y, r, r * (0.75 + rnd() * 0.2), rot, 0.18, 10);
  const g = ctx.createRadialGradient(x - r * 0.2, y - r * 0.2, 0, x, y, r * 1.1);
  g.addColorStop(0, "rgba(150,180,255,0.95)");
  g.addColorStop(1, "rgba(60,95,255,0.75)");
  ctx.fillStyle = g;
  ctx.fill();
  // Nucleoli: darker spots inside.
  ctx.globalCompositeOperation = "source-over";
  for (let i = 0; i < 2 + Math.floor(rnd() * 2); i++) {
    const a = rnd() * TAU;
    const d = rnd() * r * 0.45;
    ctx.fillStyle = "rgba(15,25,80,0.45)";
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.1 + rnd() * 0.08), 0, TAU);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "lighter";
}

/* ---------- IF cancer cells: DAPI, phalloidin (actin, red), α-tubulin (green) ---------- */

const cells: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed + 3);
  ctx.fillStyle = "#010205";
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const c of placeCells(rnd, w, h, 50 * k, 85 * k, 20000 * k * k)) {
    ctx.globalCompositeOperation = "lighter";
    const mitotic = rnd() < 0.08;
    const r = mitotic ? c.r * 0.6 : c.r;
    const ry = mitotic ? r : r * (0.6 + rnd() * 0.3);
    // Cytoplasm haze + cortical actin outline.
    blob(ctx, rnd, c.x, c.y, r, ry, c.rot, mitotic ? 0.08 : 0.35, 14);
    ctx.fillStyle = "rgba(255,60,50,0.12)";
    ctx.fill();
    glowStroke(ctx, "255,70,55", 1.3 * k);
    if (!mitotic) {
      // Microtubules radiating from the centrosome (near the nucleus).
      const cx = c.x + Math.cos(c.rot) * r * 0.15;
      const cy = c.y + Math.sin(c.rot) * r * 0.15;
      for (let i = 0; i < 26; i++) {
        let a = rnd() * TAU;
        let px = cx;
        let py = cy;
        ctx.beginPath();
        ctx.moveTo(px, py);
        const steps = 8 + Math.floor(rnd() * 6);
        const reach = Math.min(r, ry) * (0.75 + rnd() * 0.35);
        for (let sI = 0; sI < steps; sI++) {
          a += (rnd() - 0.5) * 0.3;
          px += (Math.cos(a) * reach) / steps;
          py += (Math.sin(a) * reach) / steps;
          ctx.lineTo(px, py);
        }
        glowStroke(ctx, "60,255,120", 0.6 * k, 0.55);
      }
      // Actin stress fibers: straight chords across the cell.
      for (let i = 0; i < 7; i++) {
        const a = c.rot + (rnd() - 0.5) * 0.6;
        const off = (rnd() - 0.5) * ry * 1.1;
        const len = r * (0.9 + rnd() * 0.5);
        const ox = -Math.sin(a) * off;
        const oy = Math.cos(a) * off;
        ctx.beginPath();
        ctx.moveTo(c.x + ox - (Math.cos(a) * len) / 2, c.y + oy - (Math.sin(a) * len) / 2);
        ctx.lineTo(c.x + ox + (Math.cos(a) * len) / 2, c.y + oy + (Math.sin(a) * len) / 2);
        glowStroke(ctx, "255,80,60", 0.7 * k, 0.5);
      }
      nucleus(ctx, rnd, c.x, c.y, Math.min(r, ry) * (0.42 + rnd() * 0.12), c.rot);
    } else {
      // Metaphase: condensed chromosomes lined up on a plate, spindle in green.
      for (let i = 0; i < 14; i++) {
        const t = (i / 13 - 0.5) * r * 1.0;
        const px = c.x + Math.cos(c.rot + Math.PI / 2) * t;
        const py = c.y + Math.sin(c.rot + Math.PI / 2) * t;
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(c.rot) * 4 * k, py - Math.sin(c.rot) * 4 * k);
        ctx.lineTo(px + Math.cos(c.rot) * 4 * k, py + Math.sin(c.rot) * 4 * k);
        glowStroke(ctx, "110,150,255", 2 * k, 1);
      }
      for (const side of [-1, 1]) {
        const px = c.x + Math.cos(c.rot) * r * 0.8 * side;
        const py = c.y + Math.sin(c.rot) * r * 0.8 * side;
        for (let i = 0; i < 9; i++) {
          const t = (i / 8 - 0.5) * r * 1.0;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(c.x + Math.cos(c.rot + Math.PI / 2) * t, c.y + Math.sin(c.rot + Math.PI / 2) * t);
          glowStroke(ctx, "60,255,120", 0.5 * k, 0.6);
        }
      }
    }
  }
  ctx.globalCompositeOperation = "source-over";
};

/* ---------- Mitochondria (MitoTracker, orange-red) around DAPI nuclei ---------- */

const mito: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed + 5);
  ctx.fillStyle = "#020104";
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = "round";
  for (const c of placeCells(rnd, w, h, 55 * k, 90 * k, 30000 * k * k)) {
    ctx.globalCompositeOperation = "lighter";
    const ry = c.r * (0.65 + rnd() * 0.3);
    const tubes = 70;
    for (let i = 0; i < tubes; i++) {
      // Denser near the nucleus, thinning toward the edge.
      const a = rnd() * TAU;
      const d = (0.35 + Math.pow(rnd(), 0.8) * 0.6) * 1;
      let px = c.x + Math.cos(a) * c.r * d * Math.cos(c.rot) - Math.sin(a) * ry * d * Math.sin(c.rot);
      let py = c.y + Math.cos(a) * c.r * d * Math.sin(c.rot) + Math.sin(a) * ry * d * Math.cos(c.rot);
      let dir = a + Math.PI / 2 + (rnd() - 0.5);
      ctx.beginPath();
      ctx.moveTo(px, py);
      const n = 3 + Math.floor(rnd() * 5);
      for (let j = 0; j < n; j++) {
        dir += (rnd() - 0.5) * 0.9;
        px += Math.cos(dir) * 4 * k;
        py += Math.sin(dir) * 4 * k;
        ctx.lineTo(px, py);
      }
      glowStroke(ctx, "255,110,40", 1.4 * k, 0.75);
    }
    nucleus(ctx, rnd, c.x, c.y, Math.min(c.r, ry) * 0.38, c.rot);
  }
  ctx.globalCompositeOperation = "source-over";
};

/* ---------- Microtubules (α-tubulin) radiating from centrosomes ---------- */

const cytoskeleton: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed + 9);
  ctx.fillStyle = "#010303";
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = "round";
  for (const c of placeCells(rnd, w, h, 70 * k, 110 * k, 40000 * k * k)) {
    ctx.globalCompositeOperation = "lighter";
    const ry = c.r * (0.7 + rnd() * 0.3);
    for (let i = 0; i < 70; i++) {
      let a = (i / 70) * TAU + rnd() * 0.1;
      let px = c.x;
      let py = c.y;
      ctx.beginPath();
      ctx.moveTo(px, py);
      const reach = (c.r + ry) / 2 * (0.7 + rnd() * 0.4);
      for (let j = 0; j < 12; j++) {
        a += (rnd() - 0.5) * 0.22;
        px += (Math.cos(a) * reach) / 12;
        py += (Math.sin(a) * reach) / 12;
        ctx.lineTo(px, py);
      }
      glowStroke(ctx, "90,255,200", 0.55 * k, 0.6);
    }
    softDot(ctx, c.x, c.y, 9 * k, "200,255,240", 0.9); // centrosome
    nucleus(ctx, rnd, c.x + Math.cos(c.rot) * c.r * 0.3, c.y + Math.sin(c.rot) * c.r * 0.3, c.r * 0.3, c.rot);
  }
  ctx.globalCompositeOperation = "source-over";
};

/* ---------- Metaphase chromosome spread with FISH probes ---------- */

const chromosomes: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed + 13);
  ctx.fillStyle = "#020308";
  ctx.fillRect(0, 0, w, h);
  ctx.lineCap = "round";
  ctx.globalCompositeOperation = "lighter";
  // Interphase nuclei scattered around.
  for (let i = 0; i < (w * h) / (90000 * k * k); i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    blob(ctx, rnd, x, y, (28 + rnd() * 14) * k, (24 + rnd() * 10) * k, rnd() * TAU, 0.12, 10);
    ctx.fillStyle = "rgba(70,110,255,0.45)";
    ctx.fill();
    if (rnd() < 0.7) {
      softDot(ctx, x + (rnd() - 0.5) * 20 * k, y + (rnd() - 0.5) * 20 * k, 4 * k, "255,60,60", 0.95);
      softDot(ctx, x + (rnd() - 0.5) * 20 * k, y + (rnd() - 0.5) * 20 * k, 4 * k, "60,255,90", 0.95);
    }
  }
  // Spreads: ~46 X-shaped chromosomes each.
  const spreads = Math.max(3, Math.round((w * h) / (120000 * k * k)));
  for (let sI = 0; sI < spreads; sI++) {
    const cx = rnd() * w;
    const cy = rnd() * h;
    const R = (110 + rnd() * 50) * k;
    for (let i = 0; i < 46; i++) {
      const a = rnd() * TAU;
      const d = Math.sqrt(rnd()) * R;
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const len = (10 + rnd() * 16) * k;
      const rot = rnd() * TAU;
      const cen = (0.25 + rnd() * 0.25) * len; // centromere position
      for (const side of [-1, 1]) {
        const ox = Math.cos(rot + Math.PI / 2) * 1.6 * k * side;
        const oy = Math.sin(rot + Math.PI / 2) * 1.6 * k * side;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(rot) * cen + ox * 1.6, y - Math.sin(rot) * cen + oy * 1.6);
        ctx.quadraticCurveTo(x + ox * 0.3, y + oy * 0.3, x + Math.cos(rot) * (len - cen) + ox * 1.6, y + Math.sin(rot) * (len - cen) + oy * 1.6);
        glowStroke(ctx, "130,170,255", 2.2 * k, 1);
      }
      if (rnd() < 0.08) softDot(ctx, x + Math.cos(rot) * len * 0.4, y + Math.sin(rot) * len * 0.4, 3.5 * k, rnd() < 0.5 ? "255,60,60" : "60,255,90", 1);
    }
  }
  ctx.globalCompositeOperation = "source-over";
};

/* ---------- Blood smear (Wright-Giemsa) ---------- */

const blood: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed + 17);
  ctx.fillStyle = "#f4e6e4";
  ctx.fillRect(0, 0, w, h);
  const n = Math.round((w * h) / (520 * k * k));
  for (let i = 0; i < n; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = (8 + rnd() * 2) * k;
    // Biconcave red cell: deeper rim, pale center.
    const g = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    g.addColorStop(0, "rgba(246,200,200,0.55)");
    g.addColorStop(0.55, "rgba(226,120,125,0.6)");
    g.addColorStop(0.9, "rgba(196,72,85,0.75)");
    g.addColorStop(1, "rgba(196,72,85,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.92 + rnd() * 0.08), rnd() * TAU, 0, TAU);
    ctx.fill();
  }
  const wbc = Math.max(3, Math.round((w * h) / (90000 * k * k)));
  for (let i = 0; i < wbc; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const neut = rnd() < 0.65;
    const r = (neut ? 15 : 11) * k;
    ctx.fillStyle = neut ? "rgba(236,206,226,0.95)" : "rgba(196,206,240,0.95)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(92,48,140,0.9)";
    if (neut) {
      // 3–4 connected lobes.
      const lobes = 3 + Math.floor(rnd() * 2);
      const a0 = rnd() * TAU;
      for (let l = 0; l < lobes; l++) {
        const a = a0 + (l / lobes) * Math.PI * 1.3;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42, r * 0.32, r * 0.24, a, 0, TAU);
        ctx.fill();
      }
    } else {
      ctx.beginPath();
      ctx.arc(x + r * 0.08, y, r * 0.8, 0, TAU);
      ctx.fill();
    }
  }
  // Platelets.
  for (let i = 0; i < n / 8; i++) {
    ctx.fillStyle = "rgba(120,70,160,0.7)";
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, 1.6 * k, 0, TAU);
    ctx.fill();
  }
};

/* ---------- Gram stain: purple cocci clusters, pink rods ---------- */

const gram: Painter = (ctx, w, h, k, seed) => {
  const rnd = mulberry32(seed + 21);
  ctx.fillStyle = "#f7eef0";
  ctx.fillRect(0, 0, w, h);
  // Faint pink background debris.
  for (let i = 0; i < (w * h) / (900 * k * k); i++) {
    ctx.fillStyle = `rgba(220,120,150,${rnd() * 0.08})`;
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, (2 + rnd() * 6) * k, 0, TAU);
    ctx.fill();
  }
  const clusters = Math.round((w * h) / (7000 * k * k));
  for (let c = 0; c < clusters; c++) {
    const x = rnd() * w;
    const y = rnd() * h;
    if (rnd() < 0.5) {
      // Gram-positive cocci in grape-like clusters (Staphylococcus-like).
      for (let i = 0; i < 6 + rnd() * 14; i++) {
        const a = rnd() * TAU;
        const d = rnd() * 10 * k;
        ctx.fillStyle = `rgba(${70 + rnd() * 30},${30 + rnd() * 20},${120 + rnd() * 30},0.9)`;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 2.6 * k, 0, TAU);
        ctx.fill();
      }
    } else {
      // Gram-negative rods (E. coli-like), scattered.
      for (let i = 0; i < 3 + rnd() * 6; i++) {
        const px = x + (rnd() - 0.5) * 40 * k;
        const py = y + (rnd() - 0.5) * 40 * k;
        const a = rnd() * TAU;
        ctx.strokeStyle = `rgba(${215 + rnd() * 25},${70 + rnd() * 40},${110 + rnd() * 30},0.85)`;
        ctx.lineWidth = 3.4 * k;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(a) * 4 * k, py - Math.sin(a) * 4 * k);
        ctx.lineTo(px + Math.cos(a) * 4 * k, py + Math.sin(a) * 4 * k);
        ctx.stroke();
      }
    }
  }
};

export const PAINTERS: Partial<Record<string, Painter>> = { cells, mito, cytoskeleton, chromosomes, neurons, tissue, blood, gram, colonies, gel, grid };

/** Paint `id` onto a canvas filling its CSS size (sharp on high-density screens). */
export function paintBackground(canvas: HTMLCanvasElement, id: string, k = 1, seed = 7) {
  const painter = PAINTERS[id];
  if (!painter) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  painter(ctx, w, h, k, seed);
}
