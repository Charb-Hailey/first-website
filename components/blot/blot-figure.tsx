"use client";

import { BLOT_BUCKET, laneBoxes, type BlotImage, type BlotPlan } from "@/lib/blots";
import { createClient } from "@/lib/supabase/client";
import { useEffect, useState } from "react";

// ---------- loading images from private storage ----------

const urlCache = new Map<string, Promise<string>>();

export function blotImageUrl(path: string) {
  let p = urlCache.get(path);
  if (!p) {
    p = createClient()
      .storage.from(BLOT_BUCKET)
      .download(path)
      .then(({ data, error }) => {
        if (error || !data) throw new Error(error?.message || "Couldn't load image");
        return URL.createObjectURL(data);
      });
    p.catch(() => urlCache.delete(path));
    urlCache.set(path, p);
  }
  return p;
}

/** Use an already-loaded copy (e.g. the file just uploaded) instead of downloading it again. */
export function primeBlotImageUrl(path: string, url: string) {
  urlCache.set(path, Promise.resolve(url));
}

export function useBlotImageUrl(path: string) {
  const [state, setState] = useState<{ path: string; url?: string; error?: string }>({ path });
  useEffect(() => {
    let live = true;
    blotImageUrl(path).then(
      (url) => live && setState({ path, url }),
      (e: Error) => live && setState({ path, error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [path]);
  return state.path === path ? state : { path };
}

export function loadImageElement(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Couldn't read image"));
    img.src = url;
  });
}

/** Grayscale pixels (0–255). Very large images are scaled down; `scale` maps image px → returned px. */
const grayCache = new Map<string, Promise<{ gray: Uint8ClampedArray; w: number; h: number; scale: number }>>();
export function blotGray(path: string) {
  let p = grayCache.get(path);
  if (!p) {
    p = blotImageUrl(path).then(async (url) => {
      const img = await loadImageElement(url);
      const scale = Math.min(1, Math.sqrt(16e6 / (img.naturalWidth * img.naturalHeight)));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, w, h);
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const gray = new Uint8ClampedArray(w * h);
      for (let i = 0; i < w * h; i++) gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
      return { gray, w, h, scale };
    });
    p.catch(() => grayCache.delete(path));
    grayCache.set(path, p);
  }
  return p;
}

// ---------- figure layout (shared by the on-screen SVG and the PNG export) ----------

const FONT = 13;

function layout(img: BlotImage, plan: BlotPlan, imgW: number) {
  const { crop } = img;
  const s = imgW / crop.w;
  const imgH = crop.h * s;
  const lanes = laneBoxes(img, plan.lanes.length)
    .map((b, i) => ({ x: (b.cx - crop.x) * s, label: plan.lanes[i].sample || (plan.lanes[i].ladder ? "Ladder" : `${i + 1}`) }))
    .filter((l) => l.x >= 0 && l.x <= imgW);
  const markers = img.markers
    .filter((m) => m.y >= crop.y && m.y <= crop.y + crop.h && m.label)
    .map((m) => ({ y: (m.y - crop.y) * s, label: m.label }));
  const bands = img.bands
    .filter((b) => b.target && (b.y0 + b.y1) / 2 >= crop.y && (b.y0 + b.y1) / 2 <= crop.y + crop.h)
    .map((b) => ({ y: ((b.y0 + b.y1) / 2 - crop.y) * s, label: b.target }));
  const longest = Math.max(0, ...lanes.map((l) => l.label.length));
  const top = lanes.length ? Math.min(140, 14 + longest * FONT * 0.42) : 8;
  const left = markers.length ? 14 + Math.max(...markers.map((m) => m.label.length)) * FONT * 0.6 + 12 : 8;
  const right = bands.length ? 14 + Math.max(...bands.map((b) => b.label.length)) * FONT * 0.62 : 8;
  return { s, imgW, imgH, top, left, right, width: left + imgW + right, height: top + imgH + 8, lanes, markers, bands };
}

export function BlotFigure({ img, plan, url }: { img: BlotImage; plan: BlotPlan; url?: string }) {
  const L = layout(img, plan, 480);
  const { crop } = img;
  return (
    <svg viewBox={`0 0 ${L.width} ${L.height}`} width={L.width} className="h-auto max-w-full text-foreground" style={{ fontFamily: "system-ui, sans-serif" }}>
      {L.lanes.map((l, i) => (
        <text key={i} transform={`translate(${L.left + l.x + 4},${L.top - 6}) rotate(-45)`} fontSize={FONT} fill="currentColor">
          {l.label}
        </text>
      ))}
      <svg x={L.left} y={L.top} width={L.imgW} height={L.imgH} viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} preserveAspectRatio="none">
        {url ? <image href={url} width={img.width} height={img.height} /> : <rect width={img.width} height={img.height} fill="#ddd" />}
      </svg>
      <rect x={L.left} y={L.top} width={L.imgW} height={L.imgH} fill="none" stroke="currentColor" strokeOpacity={0.4} />
      {L.markers.map((m, i) => (
        <g key={i}>
          <line x1={L.left - 8} x2={L.left - 2} y1={L.top + m.y} y2={L.top + m.y} stroke="currentColor" />
          <text x={L.left - 11} y={L.top + m.y + 4} textAnchor="end" fontSize={FONT - 1} fill="currentColor">
            {m.label}
          </text>
        </g>
      ))}
      {L.bands.map((b, i) => (
        <g key={i}>
          <line x1={L.left + L.imgW + 2} x2={L.left + L.imgW + 9} y1={L.top + b.y} y2={L.top + b.y} stroke="currentColor" />
          <text x={L.left + L.imgW + 12} y={L.top + b.y + 4} fontSize={FONT} fill="currentColor">
            {b.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Draw the same figure onto a canvas and download it as a PNG (2× resolution). */
export async function downloadBlotPng(img: BlotImage, plan: BlotPlan, fileName: string) {
  const url = await blotImageUrl(img.path);
  const el = await loadImageElement(url);
  const L = layout(img, plan, Math.min(1200, Math.max(480, img.crop.w)));
  const k = 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(L.width * k);
  canvas.height = Math.round(L.height * k);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(k, k);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, L.width, L.height);
  ctx.drawImage(el, img.crop.x, img.crop.y, img.crop.w, img.crop.h, L.left, L.top, L.imgW, L.imgH);
  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.strokeRect(L.left, L.top, L.imgW, L.imgH);
  ctx.fillStyle = "#111";
  ctx.strokeStyle = "#111";
  ctx.font = `${FONT}px system-ui, sans-serif`;
  for (const l of L.lanes) {
    ctx.save();
    ctx.translate(L.left + l.x + 4, L.top - 6);
    ctx.rotate(-Math.PI / 4);
    ctx.fillText(l.label, 0, 0);
    ctx.restore();
  }
  ctx.textAlign = "right";
  ctx.font = `${FONT - 1}px system-ui, sans-serif`;
  for (const m of L.markers) {
    ctx.beginPath();
    ctx.moveTo(L.left - 8, L.top + m.y);
    ctx.lineTo(L.left - 2, L.top + m.y);
    ctx.stroke();
    ctx.fillText(m.label, L.left - 11, L.top + m.y + 4);
  }
  ctx.textAlign = "left";
  ctx.font = `${FONT}px system-ui, sans-serif`;
  for (const b of L.bands) {
    ctx.beginPath();
    ctx.moveTo(L.left + L.imgW + 2, L.top + b.y);
    ctx.lineTo(L.left + L.imgW + 9, L.top + b.y);
    ctx.stroke();
    ctx.fillText(b.label, L.left + L.imgW + 12, L.top + b.y + 4);
  }
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${fileName.replace(/[^\w\- ]+/g, "").trim() || "western"}.png`;
  a.click();
  URL.revokeObjectURL(a.href);
}
