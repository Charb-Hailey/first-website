"use client";

import type { FluorChannel, FluorProfile } from "@/lib/fluor";
import { channelLut, niceScaleBar, renderMerge, type Plane } from "@/lib/fluor-image";
import { useEffect, useRef, useState } from "react";

const SAT_RGB: [number, number, number] = [255, 200, 0];

/** The merged image on true black, with the scale bar, saturation flashes and the line-profile tool. */
export function MergeStage({
  previews,
  channels,
  satMasks,
  showSat,
  fullW,
  fullH,
  umPerPx,
  profile,
  onProfile,
  measureTouch,
}: {
  previews: Plane[];
  channels: FluorChannel[];
  satMasks: (Uint8Array | null)[];
  showSat: boolean;
  fullW: number;
  fullH: number;
  umPerPx: number | null;
  profile: FluorProfile | null;
  onProfile?: (p: FluorProfile | null) => void;
  measureTouch: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const satRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<null | "new" | "a" | "b">(null);
  const [dragging, setDragging] = useState(false);
  const pw = previews[0]?.width ?? 1;
  const ph = previews[0]?.height ?? 1;

  // Draw the merge, at most once per animation frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !previews.length) return;
    const frame = requestAnimationFrame(() => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const img = ctx.createImageData(pw, ph);
      const shown = channels.map((c, i) => ({ c, p: previews[i] })).filter((x) => x.c.visible && x.p);
      if (shown.length) {
        renderMerge(
          shown.map((x) => x.p),
          shown.map((x) => channelLut(x.c.min, x.c.max, x.c.color, x.p.bitDepth)),
          img.data,
        );
      } else {
        for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      }
      ctx.putImageData(img, 0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [previews, channels, pw, ph]);

  // Maxed-out pixels of the visible channels, drawn on a separate layer that flashes.
  useEffect(() => {
    const canvas = satRef.current;
    if (!canvas || !showSat) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(pw, ph);
    const masks = satMasks.filter((m, i) => m && channels[i]?.visible) as Uint8Array[];
    for (let i = 0; i < pw * ph; i++) {
      if (masks.some((m) => m[i])) {
        img.data[4 * i] = SAT_RGB[0];
        img.data[4 * i + 1] = SAT_RGB[1];
        img.data[4 * i + 2] = SAT_RGB[2];
        img.data[4 * i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [satMasks, channels, showSat, pw, ph]);

  function toImage(e: React.PointerEvent) {
    const r = stageRef.current!.getBoundingClientRect();
    return {
      x: Math.min(fullW - 1, Math.max(0, ((e.clientX - r.left) / r.width) * fullW)),
      y: Math.min(fullH - 1, Math.max(0, ((e.clientY - r.top) / r.height) * fullH)),
      scale: fullW / r.width, // image pixels per screen pixel
    };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!onProfile || e.button > 0) return;
    if (e.pointerType === "touch" && !measureTouch) return;
    const pt = toImage(e);
    const near = (x: number, y: number) => Math.hypot(x - pt.x, y - pt.y) / pt.scale < 14;
    if (profile && near(profile.x0, profile.y0)) drag.current = "a";
    else if (profile && near(profile.x1, profile.y1)) drag.current = "b";
    else {
      drag.current = "new";
      onProfile({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
    }
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current || !onProfile || !profile) return;
    const pt = toImage(e);
    if (drag.current === "a") onProfile({ ...profile, x0: pt.x, y0: pt.y });
    else onProfile({ ...profile, x1: pt.x, y1: pt.y });
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    if (profile && onProfile) {
      const r = stageRef.current!.getBoundingClientRect();
      const screenLen = (Math.hypot(profile.x1 - profile.x0, profile.y1 - profile.y0) * r.width) / fullW;
      if (screenLen < 6) onProfile(null);
    }
    e.currentTarget.releasePointerCapture(e.pointerId);
  }

  const bar = umPerPx ? niceScaleBar(fullW, umPerPx) : null;
  const handleR = Math.max(fullW, fullH) * 0.009;

  return (
    <div
      ref={stageRef}
      className="relative mx-auto select-none overflow-hidden rounded-md bg-black ring-1 ring-white/10"
      style={{
        aspectRatio: `${fullW} / ${fullH}`,
        width: `min(100%, calc(72vh * ${fullW / fullH}))`,
        touchAction: measureTouch ? "none" : "auto",
        cursor: onProfile ? (dragging ? "grabbing" : "crosshair") : "default",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <canvas ref={canvasRef} width={pw} height={ph} className="absolute inset-0 h-full w-full" aria-label="Merged channels" role="img" />
      {showSat && (
        <canvas ref={satRef} width={pw} height={ph} className="fluor-sat pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
      )}
      {profile && (
        <svg
          viewBox={`0 0 ${fullW} ${fullH}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden
        >
          <line x1={profile.x0} y1={profile.y0} x2={profile.x1} y2={profile.y1} stroke="black" strokeOpacity={0.6} strokeWidth={4} vectorEffect="non-scaling-stroke" />
          <line x1={profile.x0} y1={profile.y0} x2={profile.x1} y2={profile.y1} stroke="white" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {[
            [profile.x0, profile.y0],
            [profile.x1, profile.y1],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={handleR} fill={i === 0 ? "white" : "black"} stroke="white" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      )}
      {bar && (
        <div
          className="pointer-events-none absolute flex flex-col items-center gap-1 text-white"
          style={{ right: "4.5%", bottom: "4.5%", width: `${(bar.px / fullW) * 100}%` }}
          aria-label={`Scale bar ${bar.label}`}
        >
          <span className="font-data whitespace-nowrap text-[11px] font-semibold leading-none sm:text-xs [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]">
            {bar.label}
          </span>
          <span className="block h-[3px] w-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.6)]" />
        </div>
      )}
    </div>
  );
}
