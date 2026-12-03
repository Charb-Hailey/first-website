"use client";

/**
 * The live specimen: a WebGL microscope (lib/specimen-gl.ts) with focus you can rack through two
 * focal planes, stain channels you can switch, and a pointer that bleaches signal (FRAP).
 * Falls back to the Canvas 2D field when WebGL isn't available.
 *
 * <SpecimenProvider> holds the shared controls; <SpecimenCanvas> draws; <SpecimenControls> is the
 * legend / focus panel. They can sit anywhere inside the provider.
 */

import { CellField } from "@/components/cell-field";
import { FIELD_UM_PER_PX } from "@/lib/field";
import { SpecimenRenderer, type SpecimenCell, type SpecimenLook, type SpecimenSprite } from "@/lib/specimen-gl";
import { SPRITE, makeCell, makeMitoticCell, mulberry32, type Palette } from "@/lib/specimen-sprites";
import { cn } from "@/lib/utils";
import { useTheme } from "next-themes";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

const CHANNELS: Palette = { nuc: [255, 0, 0], actin: [0, 255, 0], mito: [0, 0, 255] };
const DEFAULT_FOCUS = 0.1;
/** Distance between the two simulated focal planes. */
const PLANE_GAP_UM = 6;

type Ctx = {
  look: SpecimenLook;
  hasImage: boolean;
  channels: [boolean, boolean, boolean];
  toggle: (i: number) => void;
  focus: number;
  setFocus: (v: number) => void;
  live: React.MutableRefObject<{ channels: [boolean, boolean, boolean]; focus: number }>;
};

const SpecimenContext = createContext<Ctx | null>(null);

function useSpecimen() {
  const ctx = useContext(SpecimenContext);
  if (!ctx) throw new Error("Specimen components must sit inside <SpecimenProvider>");
  return ctx;
}

export function SpecimenProvider({ hasImage = false, children }: { hasImage?: boolean; children: React.ReactNode }) {
  const { resolvedTheme } = useTheme();
  const look: SpecimenLook = hasImage || resolvedTheme === "dark" || !resolvedTheme ? "fluor" : "stain";
  const [channels, setChannels] = useState<[boolean, boolean, boolean]>([true, true, true]);
  const [focus, setFocusState] = useState(DEFAULT_FOCUS);
  const live = useRef({ channels, focus });

  const toggle = useCallback((i: number) => {
    setChannels((prev) => {
      const next = [...prev] as [boolean, boolean, boolean];
      next[i] = !next[i];
      // Keep at least one channel on, as a scope's filter wheel always has one cube in the path.
      if (!next.some(Boolean)) return prev;
      live.current.channels = next;
      return next;
    });
  }, []);

  const setFocus = useCallback((v: number) => {
    live.current.focus = v;
    setFocusState(v);
  }, []);

  const value = useMemo(
    () => ({ look, hasImage, channels, toggle, focus, setFocus, live }),
    [look, hasImage, channels, toggle, focus, setFocus],
  );
  return <SpecimenContext.Provider value={value}>{children}</SpecimenContext.Provider>;
}

function buildAtlas(look: SpecimenLook) {
  const T = 384;
  const cols = 4;
  const rows = 3;
  const atlas = document.createElement("canvas");
  atlas.width = cols * T;
  atlas.height = rows * T;
  const ctx = atlas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, atlas.width, atlas.height);
  ctx.globalCompositeOperation = "lighter";
  const sprites: SpecimenSprite[] = [];
  const seed0 = 20261203;
  const mode = look === "fluor" ? "fluor" : "stain";
  for (let i = 0; i < 10; i++) {
    const cv =
      i === 9 ? makeMitoticCell(seed0 + 31, mode, T / SPRITE, CHANNELS) : makeCell(seed0 + i * 977, mode, T / SPRITE, CHANNELS);
    const cx = (i % cols) * T;
    const cy = Math.floor(i / cols) * T;
    ctx.drawImage(cv, cx, cy, T, T);
    // Half-texel inset so neighbours never bleed in.
    sprites.push({
      u0: (cx + 0.5) / atlas.width,
      v0: (cy + 0.5) / atlas.height,
      u1: (cx + T - 0.5) / atlas.width,
      v1: (cy + T - 0.5) / atlas.height,
    });
  }
  return { atlas, sprites };
}

type Moving = SpecimenCell & { vx: number; vy: number; vrot: number };

export function SpecimenCanvas({
  imageUrl,
  className,
  seed = 0,
  density = 1,
  intro = true,
  cellScale = 1,
}: {
  imageUrl?: string | null;
  className?: string;
  /** Different seeds give different fields of cells. */
  seed?: number;
  /** Multiplier on how many cells fill the area. */
  density?: number;
  /** Arrive defocused and rack into focus. */
  intro?: boolean;
  /** Cell size multiplier (smaller cells = a lower-magnification view). */
  cellScale?: number;
}) {
  const { look, live } = useSpecimen();
  const { resolvedTheme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [glFailed, setGlFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host || glFailed) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: SpecimenRenderer;
    try {
      const { atlas, sprites } = buildAtlas(look);
      renderer = new SpecimenRenderer(canvas, atlas, sprites);
    } catch {
      setGlFailed(true);
      return;
    }
    const onLost = (e: Event) => {
      e.preventDefault();
      setGlFailed(true);
    };
    canvas.addEventListener("webglcontextlost", onLost);

    const paper: [number, number, number] = resolvedTheme === "classic" ? [1, 1, 1] : [0.961, 0.969, 0.973];
    const SP = SPRITE;

    let W = 1;
    let H = 1;
    let dpr = 1;
    let cells: Moving[] = [];
    const G = 8;
    let gw = 1;
    let gh = 1;
    let bleach = new Float32Array(1);
    let next = new Float32Array(1);
    let bleachActive = false;

    const layout = () => {
      const r = host.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width));
      H = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const budget = 5_000_000;
      if (W * H * dpr * dpr > budget) dpr = Math.sqrt(budget / (W * H));
      gw = Math.ceil(W / G) + 1;
      gh = Math.ceil(H / G) + 1;
      bleach = new Float32Array(gw * gh);
      next = new Float32Array(gw * gh);
      bleachActive = false;

      const rng = mulberry32(20261203 + seed * 7919 + W * 7 + H);
      const cell = 240 * cellScale;
      const near = Math.max(3, Math.min(40, Math.round(((W * H) / (cell * cell)) * 0.62 * density)));
      cells = [];
      for (let i = 0; i < near; i++) {
        let best: [number, number] = [0, 0];
        let bestD = -1;
        for (let k = 0; k < 14; k++) {
          const x = rng() * W;
          const y = rng() * H;
          let d = Infinity;
          for (const c of cells) if (c.plane === 0) d = Math.min(d, Math.hypot(c.x - x, c.y - y));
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
          scale: (0.85 + rng() * 0.3) * cellScale,
          sprite: i === 2 ? 9 : Math.floor(rng() * 9),
          plane: 0,
          gain: 1.15,
        });
      }
      const deep = Math.round(near * 0.7);
      for (let i = 0; i < deep; i++) {
        const speed = reduceMotion ? 0 : 0.6 + rng() * 1.2;
        const dir = rng() * Math.PI * 2;
        cells.push({
          x: rng() * W,
          y: rng() * H,
          vx: Math.cos(dir) * speed,
          vy: Math.sin(dir) * speed,
          rot: rng() * Math.PI * 2,
          vrot: reduceMotion ? 0 : (rng() - 0.5) * 0.01,
          scale: (1.1 + rng() * 0.4) * cellScale,
          sprite: Math.floor(rng() * 9),
          plane: 1,
          gain: 0.9,
        });
      }
    };

    let image: { scale: number } | null = null;
    let img: HTMLImageElement | null = null;
    if (imageUrl) {
      img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        renderer.setImage(img);
        image = { scale: 1.04 };
      };
      img.src = imageUrl;
    }

    let pointer: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onLeave = () => {
      pointer = null;
    };
    const bleachable = look === "fluor";
    if (bleachable) {
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerdown", onMove);
      host.addEventListener("pointerleave", onLeave);
    }

    const stepBleach = (dt: number) => {
      if (pointer) {
        const sigma = 28;
        const reach = Math.ceil((sigma * 2.6) / G);
        const cx = pointer.x / G;
        const cy = pointer.y / G;
        const rate = 1 - Math.exp(-dt * 3.4);
        for (let j = Math.max(0, Math.floor(cy - reach)); j < Math.min(gh, Math.ceil(cy + reach)); j++) {
          for (let i = Math.max(0, Math.floor(cx - reach)); i < Math.min(gw, Math.ceil(cx + reach)); i++) {
            const d2 = ((i - cx) * G) ** 2 + ((j - cy) * G) ** 2;
            const idx = j * gw + i;
            bleach[idx] += (1 - bleach[idx]) * Math.exp(-d2 / (2 * sigma * sigma)) * rate;
          }
        }
        bleachActive = true;
      }
      if (!bleachActive) return false;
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
        return true; // one last upload of the cleared map
      }
      return true;
    };

    // Focus: the page arrives slightly defocused on the deep plane and racks to the near plane;
    // scrolling past the hero racks down through the specimen.
    const scrollHost = host.closest<HTMLElement>("[data-specimen-scroll]");
    // Live focal-depth readouts in the controls (updated directly, not through React, every frame).
    const readouts = Array.from((scrollHost ?? host).querySelectorAll<HTMLElement>("[data-specimen-z]"));
    let lastZ = "";
    let lastRack = -1;
    const start = performance.now();
    let shownFocus = reduceMotion || !intro ? DEFAULT_FOCUS : 1;
    const shownCh: [number, number, number] = [1, 1, 1];
    let last = start;
    let raf = 0;
    let running = false;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const c of cells) {
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vrot * dt;
        const half = (SP * c.scale) / 2;
        if (c.x < -half) c.x += W + half * 2;
        if (c.x > W + half) c.x -= W + half * 2;
        if (c.y < -half) c.y += H + half * 2;
        if (c.y > H + half) c.y -= H + half * 2;
      }

      let progress: number;
      if (scrollHost) {
        const r = scrollHost.getBoundingClientRect();
        progress = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - window.innerHeight)));
        if (Math.abs(progress - lastRack) > 0.002) {
          scrollHost.style.setProperty("--rack", progress.toFixed(3));
          lastRack = progress;
        }
      } else {
        const r = host.getBoundingClientRect();
        progress = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
      }
      const introT = reduceMotion || !intro ? 1 : Math.min(1, Math.max(0, (now - start - 250) / 2100));
      const eased = 1 - Math.pow(1 - introT, 3);
      const base = live.current.focus;
      const introFocus = 1 + (base - 1) * eased;
      const target = introFocus + (1 - introFocus) * Math.min(1, progress * 1.15);
      shownFocus += (target - shownFocus) * (introT < 1 ? 1 : 1 - Math.exp(-dt * 7));
      for (let i = 0; i < 3; i++) {
        const t = live.current.channels[i] ? 1 : 0;
        shownCh[i] += (t - shownCh[i]) * (1 - Math.exp(-dt * 9));
      }

      const z = (shownFocus * PLANE_GAP_UM).toFixed(1);
      if (z !== lastZ) {
        lastZ = z;
        for (const el of readouts) el.textContent = `${z} µm`;
      }

      const uploaded = bleachable ? stepBleach(dt) : false;
      if (image && !reduceMotion) image.scale = 1.04 + 0.04 * (0.5 - 0.5 * Math.cos(((now - start) / 60000) * Math.PI * 2));

      renderer.render({
        width: W,
        height: H,
        dpr,
        cells,
        spritePx: SP,
        focus: shownFocus,
        channels: shownCh,
        bleach: uploaded ? bleach : null,
        bleachW: gw,
        bleachH: gh,
        bleachCell: G,
        time: reduceMotion ? 0 : (now - start) / 1000,
        look,
        paper,
        image,
      });
      raf = requestAnimationFrame(frame);
    };

    const play = () => {
      if (running) return;
      running = true;
      last = performance.now();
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
      canvas.removeEventListener("webglcontextlost", onLost);
      renderer.destroy();
    };
  }, [look, imageUrl, resolvedTheme, glFailed, live, seed, density, intro, cellScale]);

  if (glFailed) return <CellField imageUrl={imageUrl} className={className} />;
  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}

const SCALE_UM = 20;

/** Legend that doubles as the filter wheel, a focus knob, and a true scale bar. */
export function SpecimenControls({ className }: { className?: string }) {
  const { look, channels, toggle, focus, setFocus } = useSpecimen();
  const rows =
    look === "fluor"
      ? [
          { i: 0, name: "DAPI", what: "nuclei", color: "hsl(218 100% 65%)" },
          { i: 1, name: "Phalloidin", what: "actin", color: "hsl(145 73% 54%)" },
          { i: 2, name: "MitoTracker", what: "mitochondria", color: "hsl(5 100% 61%)" },
        ]
      : [
          { i: 0, name: "Hematoxylin", what: "nuclei", color: "rgb(70 58 150)" },
          { i: 1, name: "Eosin", what: "cytoplasm", color: "rgb(214 92 140)" },
        ];

  return (
    <div className={cn("specimen-panel w-[17.5rem] rounded-xl p-4 text-sm", className)}>
      <p className="sr-only">Specimen controls. These change the simulated image only.</p>
      <ul className="flex flex-col gap-0.5" aria-label="Channels">
        {rows.map((row) => {
          const on = look === "fluor" ? channels[row.i] : row.i === 0 ? channels[0] : channels[1] || channels[2];
          return (
            <li key={row.name}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  if (look === "fluor" || row.i === 0) toggle(row.i);
                  else {
                    toggle(1);
                    toggle(2);
                  }
                }}
                className="group flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-foreground/[0.06]"
              >
                <span
                  aria-hidden="true"
                  className="relative size-2.5 rounded-full border transition-all duration-300"
                  style={{
                    borderColor: row.color,
                    background: on ? row.color : "transparent",
                    boxShadow: on && look === "fluor" ? `0 0 10px ${row.color}, 0 0 2px ${row.color}` : "none",
                  }}
                />
                <span className={cn("font-semibold transition-opacity", on ? "opacity-100" : "opacity-45")}>{row.name}</span>
                <span className={cn("text-muted-foreground transition-opacity", on ? "opacity-100" : "opacity-45")}>{row.what}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <label className="mt-3 block px-2">
        <span className="flex items-baseline justify-between text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Focus</span>
          <span>
            Z <span data-specimen-z className="font-data text-foreground">{(focus * PLANE_GAP_UM).toFixed(1)} µm</span>
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(focus * 100)}
          onChange={(e) => setFocus(Number(e.target.value) / 100)}
          className="focus-knob mt-2 w-full"
          aria-label="Focus depth"
        />
      </label>

      <div className="mt-4 flex items-center justify-between gap-3 px-2">
        <span aria-hidden="true" className="block h-[3px] rounded-[1px] bg-foreground" style={{ width: SCALE_UM / FIELD_UM_PER_PX }} />
        <span className="font-data text-xs">{SCALE_UM} µm</span>
      </div>
    </div>
  );
}
