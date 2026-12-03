"use client";

/**
 * The home page's living specimen.
 *
 * Dark field: simulated cells stained like a three-color immunofluorescence (DAPI nuclei, phalloidin
 * actin, MitoTracker mitochondria), composited additively the way a merge is. The pointer is a
 * bleaching laser: signal under it fades, then recovers as unbleached molecules diffuse back in,
 * like a FRAP experiment.
 * Brightfield / Classic: the same cells drawn as an H&E-style stain on a light field.
 * With `imageUrl`, her own saved merge replaces the simulated cells.
 */

import { useTheme } from "next-themes";
import { useEffect, useRef } from "react";
import { SPRITE, makeCell, makeMitoticCell, mulberry32, type Mode } from "@/lib/specimen-sprites";

type Cell = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  scale: number;
  sprite: number;
  /** Out-of-focus cell in another plane: blurred, dimmer, drawn underneath. */
  deep: boolean;
};

/** Cheap, portable blur: shrink then enlarge with smoothing (works where ctx.filter doesn't). */
function defocus(src: HTMLCanvasElement, factor: number): HTMLCanvasElement {
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(src.width / factor));
  small.height = Math.max(1, Math.round(src.height / factor));
  const sctx = small.getContext("2d")!;
  sctx.imageSmoothingQuality = "high";
  sctx.drawImage(src, 0, 0, small.width, small.height);
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const octx = out.getContext("2d")!;
  octx.imageSmoothingQuality = "high";
  octx.drawImage(small, 0, 0, out.width, out.height);
  return out;
}

export function CellField({ imageUrl, className }: { imageUrl?: string | null; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { resolvedTheme } = useTheme();
  const mode: Mode = imageUrl || resolvedTheme === "dark" || !resolvedTheme ? "fluor" : "stain";

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Dark field paints its own black; the stain looks leave the canvas clear so the page's light shows through.
    const bgFill = mode === "fluor" ? "#020304" : null;

    // Sprites: a handful of unique cells, reused with rotation.
    const sprites: HTMLCanvasElement[] = [];
    const seed0 = 20261203;
    for (let i = 0; i < 9; i++) sprites.push(makeCell(seed0 + i * 977, mode, dpr));
    sprites.push(makeMitoticCell(seed0 + 31, mode, dpr));
    const blurred = sprites.map((sp) => defocus(sp, 7));

    // Camera noise tile (shot noise flickers frame to frame by shifting the tile).
    const noise = document.createElement("canvas");
    noise.width = noise.height = 192;
    {
      const nctx = noise.getContext("2d")!;
      const img = nctx.createImageData(192, 192);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() < 0.985 ? Math.random() * 60 : 120 + Math.random() * 135; // rare hot pixels
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      nctx.putImageData(img, 0, 0);
    }
    const noisePattern = ctx.createPattern(noise, "repeat");

    let W = 0;
    let H = 0;
    let cells: Cell[] = [];

    // Bleach map on a coarse grid (8 css px per cell): 0 = full signal, 1 = fully bleached.
    const G = 8;
    let gw = 0;
    let gh = 0;
    let bleach = new Float32Array(0);
    let next = new Float32Array(0);
    const bleachCanvas = document.createElement("canvas");
    const bctx = bleachCanvas.getContext("2d")!;
    let bleachImg: ImageData | null = null;
    let bleachActive = false;

    const layout = () => {
      const rect = host.getBoundingClientRect();
      W = Math.max(1, Math.round(rect.width));
      H = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      gw = Math.ceil(W / G) + 1;
      gh = Math.ceil(H / G) + 1;
      bleach = new Float32Array(gw * gh);
      next = new Float32Array(gw * gh);
      bleachCanvas.width = gw;
      bleachCanvas.height = gh;
      bleachImg = bctx.createImageData(gw, gh);

      // Scatter cells with best-candidate sampling so they don't pile up.
      const rng = mulberry32(seed0 + W * 7 + H);
      const count = Math.max(5, Math.min(22, Math.round(((W * H) / (240 * 240)) * 0.62)));
      cells = [];
      for (let i = 0; i < count; i++) {
        let best: [number, number] = [0, 0];
        let bestD = -1;
        for (let k = 0; k < 14; k++) {
          const x = rng() * W;
          const y = rng() * H;
          let d = Infinity;
          for (const c of cells) d = Math.min(d, Math.hypot(c.x - x, c.y - y));
          if (d > bestD) {
            bestD = d;
            best = [x, y];
          }
        }
        const speed = reduceMotion ? 0 : 1.2 + rng() * 2.6;
        const dir = rng() * Math.PI * 2;
        cells.push({
          x: best[0],
          y: best[1],
          vx: Math.cos(dir) * speed,
          vy: Math.sin(dir) * speed,
          rot: rng() * Math.PI * 2,
          vrot: reduceMotion ? 0 : (rng() - 0.5) * 0.02,
          scale: 0.85 + rng() * 0.3,
          sprite: i === 2 ? sprites.length - 1 : Math.floor(rng() * (sprites.length - 1)),
          deep: false,
        });
      }
      // A second, out-of-focus plane underneath.
      const deepCount = Math.round(count * 0.55);
      for (let i = 0; i < deepCount; i++) {
        const speed = reduceMotion ? 0 : 0.6 + rng() * 1.2;
        const dir = rng() * Math.PI * 2;
        cells.unshift({
          x: rng() * W,
          y: rng() * H,
          vx: Math.cos(dir) * speed,
          vy: Math.sin(dir) * speed,
          rot: rng() * Math.PI * 2,
          vrot: reduceMotion ? 0 : (rng() - 0.5) * 0.01,
          scale: 1.15 + rng() * 0.35,
          sprite: Math.floor(rng() * (sprites.length - 1)),
          deep: true,
        });
      }
    };

    // Her own merge, if there is one.
    let image: HTMLImageElement | null = null;
    if (imageUrl) {
      image = new Image();
      image.decoding = "async";
      image.src = imageUrl;
      image.onerror = () => {
        image = null;
      };
    }

    // Pointer = bleaching laser.
    let pointer: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onLeave = () => {
      pointer = null;
    };
    if (mode === "fluor") {
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerdown", onMove);
      host.addEventListener("pointerleave", onLeave);
    }

    const stepBleach = (dt: number) => {
      if (pointer) {
        const sigma = 26;
        const reach = Math.ceil((sigma * 2.6) / G);
        const cx = pointer.x / G;
        const cy = pointer.y / G;
        const rate = 1 - Math.exp(-dt * 3.2);
        for (let j = Math.max(0, Math.floor(cy - reach)); j < Math.min(gh, Math.ceil(cy + reach)); j++) {
          for (let i = Math.max(0, Math.floor(cx - reach)); i < Math.min(gw, Math.ceil(cx + reach)); i++) {
            const d2 = ((i - cx) * G) ** 2 + ((j - cy) * G) ** 2;
            const k = Math.exp(-d2 / (2 * sigma * sigma)) * rate;
            const idx = j * gw + i;
            bleach[idx] += (1 - bleach[idx]) * k;
          }
        }
        bleachActive = true;
      }
      if (!bleachActive) return;
      // Diffusion (unbleached molecules move in from the edges) plus slow exchange recovery.
      const D = Math.min(0.24, dt * 4.5);
      const decay = Math.exp(-dt / 5.5);
      let max = 0;
      for (let j = 0; j < gh; j++) {
        for (let i = 0; i < gw; i++) {
          const idx = j * gw + i;
          const c = bleach[idx];
          const l = i > 0 ? bleach[idx - 1] : 0;
          const r = i < gw - 1 ? bleach[idx + 1] : 0;
          const u = j > 0 ? bleach[idx - gw] : 0;
          const d = j < gh - 1 ? bleach[idx + gw] : 0;
          const v = (c + D * (l + r + u + d - 4 * c)) * decay;
          next[idx] = v;
          if (v > max) max = v;
        }
      }
      [bleach, next] = [next, bleach];
      if (max < 0.003 && !pointer) {
        bleach.fill(0);
        bleachActive = false;
      }
    };

    const drawBleach = () => {
      if (!bleachActive || !bleachImg) return;
      const data = bleachImg.data;
      for (let i = 0; i < bleach.length; i++) {
        data[i * 4 + 3] = Math.min(255, bleach[i] * 0.94 * 255);
      }
      bctx.putImageData(bleachImg, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bleachCanvas, 0, 0, gw * G, gh * G);
      ctx.restore();
    };

    let t0 = performance.now();
    const start = t0;
    let raf = 0;
    let running = false;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - t0) / 1000);
      t0 = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      if (bgFill) {
        ctx.fillStyle = bgFill;
        ctx.fillRect(0, 0, W, H);
      } else {
        ctx.clearRect(0, 0, W, H);
      }

      if (image && image.complete && image.naturalWidth) {
        // Cover-fit her merge with a very slow push-in.
        const k = reduceMotion ? 1.04 : 1.04 + 0.04 * (0.5 - 0.5 * Math.cos(((now - start) / 60000) * Math.PI * 2));
        const s = Math.max(W / image.naturalWidth, H / image.naturalHeight) * k;
        const iw = image.naturalWidth * s;
        const ih = image.naturalHeight * s;
        ctx.drawImage(image, (W - iw) / 2, (H - ih) / 2, iw, ih);
      } else {
        ctx.globalCompositeOperation = mode === "fluor" ? "lighter" : "source-over";
        const half = SPRITE / 2;
        for (const c of cells) {
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.rot += c.vrot * dt;
          if (c.x < -half) c.x += W + SPRITE;
          if (c.x > W + half) c.x -= W + SPRITE;
          if (c.y < -half) c.y += H + SPRITE;
          if (c.y > H + half) c.y -= H + SPRITE;
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.scale(c.scale, c.scale);
          ctx.globalAlpha = c.deep ? (mode === "fluor" ? 0.42 : 0.35) : 1;
          ctx.drawImage(c.deep ? blurred[c.sprite] : sprites[c.sprite], -half, -half, SPRITE, SPRITE);
          ctx.restore();
        }
      }

      if (mode === "fluor") {
        stepBleach(dt);
        drawBleach();
        if (noisePattern) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.07;
          const ox = reduceMotion ? 0 : Math.floor(Math.random() * 192);
          const oy = reduceMotion ? 0 : Math.floor(Math.random() * 192);
          ctx.translate(-ox, -oy);
          ctx.fillStyle = noisePattern;
          ctx.fillRect(0, 0, W + 192, H + 192);
          ctx.restore();
        }
      }

      raf = requestAnimationFrame(frame);
    };

    const play = () => {
      if (running) return;
      running = true;
      t0 = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const pause = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    layout();
    const ro = new ResizeObserver(() => layout());
    ro.observe(host);
    let onScreen = true;
    const io = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen && !document.hidden) play();
      else pause();
    });
    io.observe(host);
    const onVisibility = () => (document.hidden || !onScreen ? pause() : play());
    document.addEventListener("visibilitychange", onVisibility);
    play();

    return () => {
      pause();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerdown", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, [mode, imageUrl]);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}
