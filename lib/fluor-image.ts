// Image math for fluorescence channel merges. Browser-only (uses canvas), no React.
//
// Every channel is kept as raw pixel values in a Uint16Array (8-bit images keep 0–255,
// 16-bit images keep 0–65535). Display settings never change those values.

export type Plane = {
  data: Uint16Array;
  width: number;
  height: number;
  bitDepth: 8 | 16;
  name: string;
  /** Converted from a 32-bit float image, so "maxed out" can't be detected. */
  rescaled?: boolean;
};

export type DecodeResult = {
  planes: Plane[];
  umPerPx: number | null;
  notes: string[];
  /** True when the file had several image pages (each page becomes its own channel). */
  multiPage: boolean;
};

// ---------- decoding ----------

export function isTiff(bytes: Uint8Array) {
  return (
    bytes.length > 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 42 && bytes[3] === 0) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0 && bytes[3] === 42))
  );
}

type Ifd = {
  [tag: string]: unknown;
  data: Uint8Array;
  width: number;
  height: number;
  isLE?: boolean;
};

const tagNum = (ifd: Ifd, tag: number, fallback: number) => {
  const v = ifd[`t${tag}`];
  return Array.isArray(v) && typeof v[0] === "number" ? v[0] : fallback;
};
const tagText = (ifd: Ifd, tag: number) => {
  const v = ifd[`t${tag}`];
  return Array.isArray(v) && typeof v[0] === "string" ? v[0] : "";
};

/** Microns per pixel from ImageJ, OME-TIFF or plain TIFF resolution tags, when the file says. */
export function umPerPxFromTiff(ifd: Ifd): number | null {
  const desc = tagText(ifd, 270);
  // Rounded to 5 significant digits: TIFF stores pixel size as a fraction, so 0.1625 comes back as 0.16250000400…
  const sane = (v: number) => (Number.isFinite(v) && v >= 0.0005 && v <= 500 ? Number(v.toPrecision(5)) : null);

  const ome = desc.match(/PhysicalSizeX="([\d.eE+-]+)"/);
  if (ome) {
    const unit = (desc.match(/PhysicalSizeXUnit="([^"]+)"/)?.[1] ?? "um").replace(/[µμ]/g, "u");
    const factor: Record<string, number> = { um: 1, nm: 0.001, mm: 1000 };
    return factor[unit] ? sane(parseFloat(ome[1]) * factor[unit]) : null;
  }

  const xr = ifd.t282;
  const rational = Array.isArray(xr) && Array.isArray(xr[0]) ? (xr[0] as number[]) : null;
  const pxPerUnit = rational && rational[1] ? rational[0] / rational[1] : 0;
  if (!(pxPerUnit > 0)) return null;

  const unit = desc
    .match(/(?:^|\n)unit=([^\n]+)/)?.[1]
    ?.trim()
    .toLowerCase()
    .replace(/\\u00b5|[µμ]/g, "u");
  if (unit) {
    if (["micron", "microns", "um"].includes(unit)) return sane(1 / pxPerUnit);
    if (unit === "nm") return sane(0.001 / pxPerUnit);
    if (unit === "mm") return sane(1000 / pxPerUnit);
    return null;
  }
  // ResolutionUnit 3 = centimeter. (Inches are almost always a meaningless 72 dpi default.)
  if (tagNum(ifd, 296, 2) === 3) return sane(10000 / pxPerUnit);
  return null;
}

function planeFromIfd(UTIF: typeof import("utif2"), ifd: Ifd, name: string, notes: string[]): Plane {
  const w = ifd.width;
  const h = ifd.height;
  const n = w * h;
  const bps = tagNum(ifd, 258, 1);
  const spp = tagNum(ifd, 277, 1);
  const format = tagNum(ifd, 339, 1); // 1 unsigned, 2 signed, 3 float
  const whiteIsZero = tagNum(ifd, 262, 1) === 0;
  const raw = ifd.data;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);

  if (spp === 1 && bps === 16 && raw.byteLength >= n * 2) {
    // utif2 already converts 16-bit samples to little-endian.
    const data = new Uint16Array(n);
    if (format === 2) for (let i = 0; i < n; i++) data[i] = view.getInt16(2 * i, true) + 32768;
    else for (let i = 0; i < n; i++) data[i] = view.getUint16(2 * i, true);
    if (whiteIsZero) for (let i = 0; i < n; i++) data[i] = 65535 - data[i];
    return { data, width: w, height: h, bitDepth: 16, name };
  }

  if (spp === 1 && bps === 8 && raw.byteLength >= n) {
    const data = new Uint16Array(n);
    for (let i = 0; i < n; i++) data[i] = whiteIsZero ? 255 - raw[i] : raw[i];
    return { data, width: w, height: h, bitDepth: 8, name };
  }

  if (spp === 1 && bps === 32 && raw.byteLength >= n * 4) {
    const le = ifd.isLE !== false;
    const vals = new Float64Array(n);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) {
      const v = format === 3 ? view.getFloat32(4 * i, le) : view.getUint32(4 * i, le);
      vals[i] = Number.isFinite(v) ? v : 0;
      if (vals[i] < lo) lo = vals[i];
      if (vals[i] > hi) hi = vals[i];
    }
    const scale = hi > lo ? 65535 / (hi - lo) : 0;
    const data = new Uint16Array(n);
    for (let i = 0; i < n; i++) data[i] = Math.round((vals[i] - lo) * scale);
    notes.push(`${name}: 32-bit image rescaled to 16-bit for display.`);
    return { data, width: w, height: h, bitDepth: 16, name, rescaled: true };
  }

  // Color or unusual layouts: take the brightest of R, G, B per pixel.
  const rgba = UTIF.toRGBA8(ifd as unknown as Parameters<typeof UTIF.toRGBA8>[0]);
  const data = new Uint16Array(n);
  for (let i = 0; i < n; i++) data[i] = Math.max(rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]);
  if (spp > 1) notes.push(`${name}: color image read as grayscale (brightest of red, green, blue).`);
  return { data, width: w, height: h, bitDepth: 8, name };
}

async function decodeTiff(buf: ArrayBuffer, baseName: string): Promise<DecodeResult> {
  const mod = await import("utif2");
  const UTIF = ((mod as unknown as { default?: typeof import("utif2") }).default ?? mod) as typeof import("utif2");
  const notes: string[] = [];
  let ifds: Ifd[];
  try {
    ifds = UTIF.decode(buf) as unknown as Ifd[];
  } catch {
    throw new Error(`${baseName}: this TIFF couldn't be read. Try saving a copy from Fiji (File > Save As > Tiff).`);
  }
  // Skip thumbnails / reduced-resolution pages.
  const pages = ifds.filter((ifd) => ifd.t256 && ifd.t257 && !(tagNum(ifd, 254, 0) & 1));
  if (!pages.length) throw new Error(`${baseName}: no image found in this TIFF.`);
  const used = pages.slice(0, 4);
  if (pages.length > 4) notes.push(`${baseName} has ${pages.length} pages; used the first 4 as channels.`);
  const planes = used.map((ifd, i) => {
    UTIF.decodeImage(buf, ifd as unknown as Parameters<typeof UTIF.decodeImage>[1]);
    const name = used.length > 1 ? `${baseName} (page ${i + 1})` : baseName;
    return planeFromIfd(UTIF, ifd, name, notes);
  });
  return { planes, umPerPx: umPerPxFromTiff(pages[0]), notes, multiPage: used.length > 1 };
}

async function decodeBitmap(blob: Blob, baseName: string): Promise<DecodeResult> {
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    throw new Error(`${baseName}: this file couldn't be opened as an image.`);
  }
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
  const n = bmp.width * bmp.height;
  const data = new Uint16Array(n);
  let colored = false;
  for (let i = 0; i < n; i++) {
    const r = px[4 * i];
    const g = px[4 * i + 1];
    const b = px[4 * i + 2];
    if (!colored && (r !== g || g !== b)) colored = true;
    data[i] = Math.max(r, g, b);
  }
  const notes = colored ? [`${baseName}: color image read as grayscale (brightest of red, green, blue).`] : [];
  return { planes: [{ data, width: bmp.width, height: bmp.height, bitDepth: 8, name: baseName }], umPerPx: null, notes, multiPage: false };
}

/** Decode a TIFF (8/16/32-bit, multi-page), PNG, JPEG or WebP into raw channel planes. */
export async function decodeImageFile(file: Blob, fileName: string): Promise<DecodeResult> {
  const baseName = fileName.replace(/\.[^.]+$/, "").slice(0, 120) || "Channel";
  const buf = await file.arrayBuffer();
  if (isTiff(new Uint8Array(buf, 0, Math.min(8, buf.byteLength)))) return decodeTiff(buf, baseName);
  return decodeBitmap(file, baseName);
}

// ---------- statistics ----------

export type PlaneStats = {
  hist: Uint32Array; // one bin per raw value
  lo: number; // darkest value present
  hi: number; // brightest value present
  total: number;
  satValue: number | null; // the camera's ceiling, when pixels sit on it
  satCount: number;
};

/**
 * Detector ceilings. 12- and 14-bit cameras save into 16-bit files, so a 16-bit image whose
 * brightest pixels sit exactly at 4095 or 16383 is maxed out too.
 */
const CEILINGS_16 = [4095, 16383, 65535];

export function planeStats(p: Plane): PlaneStats {
  const top = p.bitDepth === 8 ? 255 : 65535;
  const hist = new Uint32Array(top + 1);
  const d = p.data;
  for (let i = 0; i < d.length; i++) hist[d[i]]++;
  let lo = 0;
  while (lo < top && hist[lo] === 0) lo++;
  let hi = top;
  while (hi > 0 && hist[hi] === 0) hi--;
  let satValue: number | null = null;
  if (!p.rescaled) {
    if (p.bitDepth === 8 && hi === 255) satValue = 255;
    if (p.bitDepth === 16 && CEILINGS_16.includes(hi)) satValue = hi;
  }
  return { hist, lo, hi, total: d.length, satValue, satCount: satValue === null ? 0 : hist[satValue] };
}

/** Fiji-style auto contrast: let `saturated`% of pixels clip, split between both ends. */
export function autoRange(s: PlaneStats, saturated = 0.35): { min: number; max: number } {
  const threshold = (s.total * saturated) / 200;
  let count = 0;
  let min = s.lo;
  for (let i = s.lo; i <= s.hi; i++) {
    count += s.hist[i];
    if (count > threshold) {
      min = i;
      break;
    }
  }
  count = 0;
  let max = s.hi;
  for (let i = s.hi; i >= s.lo; i--) {
    count += s.hist[i];
    if (count > threshold) {
      max = i;
      break;
    }
  }
  if (max <= min) {
    min = s.lo;
    max = Math.max(s.hi, s.lo + 1);
  }
  return { min, max };
}

/** A small histogram for display: `bins` buckets spanning the values present. */
export function displayHistogram(s: PlaneStats, bins = 96) {
  const from = s.lo;
  const to = Math.max(s.hi, s.lo + 1);
  const counts = new Array<number>(bins).fill(0);
  const width = (to - from + 1) / bins;
  for (let v = from; v <= to; v++) {
    const c = s.hist[v];
    if (c) counts[Math.min(bins - 1, Math.floor((v - from) / width))] += c;
  }
  return { counts, from, to };
}

// ---------- preview downscaling ----------

/** Box-average a plane so its long edge is at most `maxEdge`. Returns the step used. */
export function downsample(p: Plane, maxEdge: number): { plane: Plane; step: number } {
  const step = Math.max(1, Math.ceil(Math.max(p.width, p.height) / maxEdge));
  if (step === 1) return { plane: p, step: 1 };
  const w = Math.floor(p.width / step);
  const h = Math.floor(p.height / step);
  const out = new Uint16Array(w * h);
  const area = step * step;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < step; dy++) {
        const row = (y * step + dy) * p.width + x * step;
        for (let dx = 0; dx < step; dx++) sum += p.data[row + dx];
      }
      out[y * w + x] = Math.round(sum / area);
    }
  }
  return { plane: { ...p, data: out, width: w, height: h }, step };
}

/** Which preview pixels contain at least one maxed-out full-resolution pixel. */
export function saturationMask(p: Plane, satValue: number, step: number, w: number, h: number) {
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h * step && y < p.height; y++) {
    const row = y * p.width;
    const my = Math.floor(y / step) * w;
    for (let x = 0; x < w * step && x < p.width; x++) {
      if (p.data[row + x] === satValue) mask[my + Math.floor(x / step)] = 1;
    }
  }
  return mask;
}

// ---------- rendering ----------

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [230, 230, 230];
}

export type ChannelLut = { r: Uint8Array; g: Uint8Array; b: Uint8Array };

/** Lookup tables mapping a raw value to that channel's red, green and blue contribution. */
export function channelLut(min: number, max: number, color: string, bitDepth: 8 | 16): ChannelLut {
  const top = bitDepth === 8 ? 255 : 65535;
  const [cr, cg, cb] = hexToRgb(color);
  const r = new Uint8Array(top + 1);
  const g = new Uint8Array(top + 1);
  const b = new Uint8Array(top + 1);
  const span = Math.max(1, max - min);
  for (let v = 0; v <= top; v++) {
    const t = v <= min ? 0 : v >= max ? 1 : (v - min) / span;
    r[v] = Math.round(t * cr);
    g[v] = Math.round(t * cg);
    b[v] = Math.round(t * cb);
  }
  return { r, g, b };
}

/** Additive merge (like light): each channel adds its color, clipped at white. */
export function renderMerge(planes: Plane[], luts: ChannelLut[], out: Uint8ClampedArray) {
  const n = out.length / 4;
  for (let i = 0; i < n; i++) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let c = 0; c < planes.length; c++) {
      const v = planes[c].data[i];
      const l = luts[c];
      r += l.r[v];
      g += l.g[v];
      b += l.b[v];
    }
    const o = 4 * i;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = 255;
  }
}

export function mergeToCanvas(planes: Plane[], settings: { min: number; max: number; color: string }[]) {
  const w = planes[0]?.width ?? 1;
  const h = planes[0]?.height ?? 1;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  renderMerge(
    planes,
    planes.map((p, i) => channelLut(settings[i].min, settings[i].max, settings[i].color, p.bitDepth)),
    img.data,
  );
  ctx.putImageData(img, 0, 0);
  return canvas;
}

// ---------- measurements ----------

const otsuCache = new WeakMap<Uint16Array, number>();

/**
 * Background cut-off by Otsu's method: the intensity that best splits a channel into background and
 * signal. Used so colocalization isn't swamped by empty space before anyone touches a slider.
 */
export function backgroundThreshold(p: Plane): number {
  const cached = otsuCache.get(p.data);
  if (cached !== undefined) return cached;
  const top = p.bitDepth === 8 ? 255 : 65535;
  // 1024 bins is plenty to place the cut and keeps this fast on 16-bit data.
  const bins = Math.min(1024, top + 1);
  const scale = bins / (top + 1);
  const hist = new Float64Array(bins);
  const d = p.data;
  for (let i = 0; i < d.length; i++) hist[Math.floor(d[i] * scale)]++;
  const total = d.length;
  let sumAll = 0;
  for (let i = 0; i < bins; i++) sumAll += i * hist[i];
  let wB = 0;
  let sumB = 0;
  let best = 0;
  let bestVar = -1;
  for (let t = 0; t < bins; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      best = t;
    }
  }
  const value = Math.round((best + 1) / scale);
  otsuCache.set(p.data, value);
  return value;
}

/**
 * Pearson's r between two channels, counting only pixels brighter than the given cut-off in both.
 * Two passes (means first) so 16-bit sums stay exact.
 */
export function pearson(a: Uint16Array, b: Uint16Array, minA: number, minB: number): { r: number | null; n: number } {
  let n = 0;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > minA && b[i] > minB) {
      n++;
      sa += a[i];
      sb += b[i];
    }
  }
  if (n < 10) return { r: null, n };
  const ma = sa / n;
  const mb = sb / n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > minA && b[i] > minB) {
      const da = a[i] - ma;
      const db = b[i] - mb;
      cov += da * db;
      va += da * da;
      vb += db * db;
    }
  }
  if (va === 0 || vb === 0) return { r: null, n };
  return { r: cov / Math.sqrt(va * vb), n };
}

/** Raw values along a line (bilinear), one sample per pixel of length. */
export function sampleLine(p: Plane, x0: number, y0: number, x1: number, y1: number) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const count = Math.min(4096, Math.max(2, Math.round(len) + 1));
  const out = new Array<number>(count);
  const at = (x: number, y: number) => p.data[y * p.width + x];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = Math.min(p.width - 1, Math.max(0, x0 + (x1 - x0) * t));
    const y = Math.min(p.height - 1, Math.max(0, y0 + (y1 - y0) * t));
    const xi = Math.min(p.width - 2, Math.floor(x));
    const yi = Math.min(p.height - 2, Math.floor(y));
    const fx = x - xi;
    const fy = y - yi;
    out[i] =
      at(xi, yi) * (1 - fx) * (1 - fy) +
      at(xi + 1, yi) * fx * (1 - fy) +
      at(xi, yi + 1) * (1 - fx) * fy +
      at(xi + 1, yi + 1) * fx * fy;
  }
  return { values: out, length: len };
}

const NICE_UM = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];

/** A round scale-bar length close to a fifth of the image width. */
export function niceScaleBar(widthPx: number, umPerPx: number) {
  const target = widthPx * umPerPx * 0.2;
  let um = NICE_UM[0];
  for (const v of NICE_UM) if (v <= target) um = v;
  return { um, px: um / umPerPx, label: `${um} µm` };
}

/** White scale bar with its length printed above, bottom-right. */
export function drawScaleBar(ctx: CanvasRenderingContext2D, w: number, h: number, umPerPx: number, ox = 0, oy = 0) {
  const bar = niceScaleBar(w, umPerPx);
  const thick = Math.max(2, Math.round(Math.min(w, h) * 0.012));
  const margin = Math.round(Math.min(w, h) * 0.045);
  const x1 = ox + w - margin;
  const x0 = x1 - bar.px;
  const y = oy + h - margin - thick;
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(Math.round(x0), y, Math.round(bar.px), thick);
  const size = Math.max(11, Math.round(Math.min(w, h) * 0.04));
  ctx.font = `600 ${size}px "Atkinson Hyperlegible Next", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(bar.label, (x0 + x1) / 2, y - Math.round(thick * 0.9));
  ctx.restore();
}

// ---------- figure export ----------

export type FigureChannel = { name: string; color: string; min: number; max: number };

/**
 * Journal-style figure: each channel as its own panel (grayscale or in its color) plus the merge,
 * names above, scale bar on the merge. Panels are capped at `maxEdge` pixels on the long edge.
 */
export function composeFigure(
  planes: Plane[],
  channels: FigureChannel[],
  opts: { mode: "gray" | "color"; umPerPx: number | null; maxEdge?: number },
) {
  const scaled = planes.map((p) => downsample(p, opts.maxEdge ?? 2048));
  const step = scaled[0].step;
  const small = scaled.map((s) => s.plane);
  const w = small[0].width;
  const h = small[0].height;
  const panels = channels.length + 1;
  const gap = Math.max(8, Math.round(w * 0.025));
  const labelH = Math.max(28, Math.round(h * 0.085));
  const canvas = document.createElement("canvas");
  canvas.width = panels * w + (panels - 1) * gap;
  canvas.height = labelH + h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const fontSize = Math.round(labelH * 0.5);
  ctx.font = `600 ${fontSize}px "Atkinson Hyperlegible Next", system-ui, sans-serif`;
  ctx.textBaseline = "middle";

  const label = (text: string, x: number, colors: string[]) => {
    const sw = Math.round(fontSize * 0.7);
    const textW = ctx.measureText(text).width;
    const total = colors.length * (sw + 4) + (colors.length ? 6 : 0) + textW;
    let cx = x + (w - total) / 2;
    const cy = labelH / 2;
    for (const c of colors) {
      ctx.fillStyle = c;
      ctx.fillRect(cx, cy - sw / 2, sw, sw);
      cx += sw + 4;
    }
    if (colors.length) cx += 6;
    ctx.fillStyle = "#111111";
    ctx.textAlign = "left";
    ctx.fillText(text, cx, cy);
  };

  small.forEach((p, i) => {
    const ch = channels[i];
    const color = opts.mode === "gray" ? "#ffffff" : ch.color;
    const img = ctx.createImageData(w, h);
    renderMerge([p], [channelLut(ch.min, ch.max, color, p.bitDepth)], img.data);
    const x = i * (w + gap);
    ctx.putImageData(img, x, labelH);
    label(ch.name, x, [ch.color]);
  });

  const mx = channels.length * (w + gap);
  const merge = ctx.createImageData(w, h);
  renderMerge(
    small,
    small.map((p, i) => channelLut(channels[i].min, channels[i].max, channels[i].color, p.bitDepth)),
    merge.data,
  );
  ctx.putImageData(merge, mx, labelH);
  label("Merge", mx, []);
  if (opts.umPerPx) drawScaleBar(ctx, w, h, opts.umPerPx * step, mx, labelH);
  return canvas;
}

// ---------- writing TIFFs (used to store each page of a multi-page file as its own channel) ----------

/** Minimal uncompressed grayscale TIFF (little-endian), keeping raw values and µm/px. */
export function encodeGrayTiff(p: Plane, umPerPx: number | null): Blob {
  const bytesPerPx = p.bitDepth === 8 ? 1 : 2;
  const pixelBytes = p.width * p.height * bytesPerPx;
  const desc = umPerPx ? "ImageJ=1.54f\nunit=micron\n\0" : "";
  const tags: [number, number, number, number | number[]][] = [
    [256, 4, 1, p.width],
    [257, 4, 1, p.height],
    [258, 3, 1, p.bitDepth],
    [259, 3, 1, 1],
    [262, 3, 1, 1],
    [273, 4, 1, 0], // strip offset, patched below
    [277, 3, 1, 1],
    [278, 4, 1, p.height],
    [279, 4, 1, pixelBytes],
  ];
  if (desc) tags.push([270, 2, desc.length, 0]);
  if (umPerPx) {
    tags.push([282, 5, 1, 0], [283, 5, 1, 0], [296, 3, 1, 1]);
  }
  tags.sort((a, b) => a[0] - b[0]);

  const ifdOffset = 8;
  const ifdSize = 2 + tags.length * 12 + 4;
  let extra = ifdOffset + ifdSize;
  const descOffset = extra;
  if (desc) extra += desc.length + (desc.length % 2);
  const resOffset = extra;
  if (umPerPx) extra += 16;
  const dataOffset = extra;

  const buf = new ArrayBuffer(dataOffset + pixelBytes);
  const dv = new DataView(buf);
  dv.setUint16(0, 0x4949, true);
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifdOffset, true);
  dv.setUint16(ifdOffset, tags.length, true);
  const den = 1_000_000;
  const numPerUnit = umPerPx ? Math.round((1 / umPerPx) * den) : 0;
  tags.forEach(([tag, type, count, value], i) => {
    const o = ifdOffset + 2 + i * 12;
    dv.setUint16(o, tag, true);
    dv.setUint16(o + 2, type, true);
    dv.setUint32(o + 4, count, true);
    let v = value as number;
    if (tag === 273) v = dataOffset;
    if (tag === 270) v = descOffset;
    if (tag === 282) v = resOffset;
    if (tag === 283) v = resOffset + 8;
    if (type === 3 && count === 1) dv.setUint16(o + 8, v, true);
    else dv.setUint32(o + 8, v, true);
  });
  dv.setUint32(ifdOffset + 2 + tags.length * 12, 0, true);
  if (desc) for (let i = 0; i < desc.length; i++) dv.setUint8(descOffset + i, desc.charCodeAt(i));
  if (umPerPx) {
    dv.setUint32(resOffset, numPerUnit, true);
    dv.setUint32(resOffset + 4, den, true);
    dv.setUint32(resOffset + 8, numPerUnit, true);
    dv.setUint32(resOffset + 12, den, true);
  }
  if (p.bitDepth === 8) {
    const out = new Uint8Array(buf, dataOffset, pixelBytes);
    for (let i = 0; i < p.data.length; i++) out[i] = p.data[i];
  } else {
    for (let i = 0; i < p.data.length; i++) dv.setUint16(dataOffset + 2 * i, p.data[i], true);
  }
  return new Blob([buf], { type: "image/tiff" });
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png"): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't create the image."))), type),
  );
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeFileName(name: string) {
  return (name.trim() || "merge").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").slice(0, 80);
}
