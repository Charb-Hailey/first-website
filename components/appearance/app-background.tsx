"use client";

import { CHANGE_EVENT, DEFAULT_APPEARANCE, STORAGE_KEY, applyAppearance, readAppearance, type Appearance } from "@/lib/appearance";
import { paintBackground } from "@/lib/backgrounds";
import { useEffect, useRef, useSyncExternalStore } from "react";

let cache: { raw: string | null; value: Appearance } = { raw: "\u0000", value: DEFAULT_APPEARANCE };

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && onChange();
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function snapshot(): Appearance {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw !== cache.raw) cache = { raw, value: readAppearance() };
  return cache.value;
}

/** Current appearance settings (defaults on the server). */
export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_APPEARANCE);
}

/** Canvas that holds one painted background and repaints when the window size really changes. */
export function PaintedCanvas({ id, k = 1, className }: { id: string; k?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let last = { w: 0, h: 0 };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const paint = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      // Phones resize a little as the address bar shows/hides: ignore small height changes.
      if (w === last.w && Math.abs(h - last.h) < 120) return;
      last = { w, h };
      paintBackground(canvas, id, k);
    };
    paint();
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(paint, 150);
    });
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      clearTimeout(timer);
    };
  }, [id, k]);
  return <canvas ref={ref} className={className} aria-hidden="true" />;
}

/** The page background chosen in Customize, fixed behind everything. */
export function AppBackground() {
  const a = useAppearance();
  // Settings changed in another tab: apply them here too.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && applyAppearance(readAppearance());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  if (a.background === "plain" || (a.background === "image" && !a.image)) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0" style={{ filter: a.blur ? `blur(${a.blur}px)` : undefined, transform: a.blur ? "scale(1.04)" : undefined }}>
        {a.background === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local data URL, nothing to optimize
          <img src={a.image} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <PaintedCanvas id={a.background} className="absolute inset-0 h-full w-full" />
        )}
      </div>
      <div className="absolute inset-0 bg-background" style={{ opacity: a.dim }} />
    </div>
  );
}
