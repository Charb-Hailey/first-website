"use client";

import type { FluorChannel, FluorProfile } from "@/lib/fluor";
import { backgroundThreshold, pearson, sampleLine, type Plane } from "@/lib/fluor-image";
import * as Plot from "@observablehq/plot";
import { useEffect, useMemo, useRef, useState } from "react";

type Shown = { channel: FluorChannel; plane: Plane };

function ProfileChart({ shown, profile, umPerPx }: { shown: Shown[]; profile: FluorProfile; umPerPx: number | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rows = useMemo(() => {
    const out: { d: number; v: number; name: string; color: string }[] = [];
    for (const s of shown) {
      const { values, length } = sampleLine(s.plane, profile.x0, profile.y0, profile.x1, profile.y1);
      const scale = (umPerPx ?? 1) * (length / Math.max(1, values.length - 1));
      values.forEach((v, i) => out.push({ d: i * scale, v, name: s.channel.name, color: s.channel.color }));
    }
    return out;
  }, [shown, profile, umPerPx]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !width) return;
    const chart = Plot.plot({
      width,
      height: 200,
      marginLeft: 52,
      marginBottom: 36,
      style: { background: "transparent", color: "rgba(255,255,255,0.7)", fontSize: "11px" },
      x: { label: `Distance along line (${umPerPx ? "µm" : "pixels"})`, labelAnchor: "center", labelArrow: "none" },
      y: { label: "Intensity (raw values)", grid: true, labelArrow: "none" },
      marks: [Plot.line(rows, { x: "d", y: "v", z: "name", stroke: "color", strokeWidth: 1.6 })],
    });
    el.replaceChildren(chart);
    return () => chart.remove();
  }, [rows, width, umPerPx]);

  return <div ref={ref} className="w-full [&_svg]:max-w-full" role="img" aria-label="Intensity of each channel along the line" />;
}

/** Line profile and Pearson colocalization for the visible channels (full-resolution data). */
export function FluorAnalysis({
  shown,
  profile,
  umPerPx,
}: {
  shown: Shown[];
  profile: FluorProfile | null;
  umPerPx: number | null;
}) {
  const pairsKey = shown.map((s) => `${s.channel.id}:${s.channel.min}`).join("|");
  const [coloc, setColoc] = useState<{ key: string; rows: { a: FluorChannel; b: FluorChannel; r: number | null; n: number }[] }>({
    key: "",
    rows: [],
  });

  // Recompute after the sliders settle; full-resolution sums take a moment on big images.
  useEffect(() => {
    const t = setTimeout(() => {
      const rows: { a: FluorChannel; b: FluorChannel; r: number | null; n: number }[] = [];
      for (let i = 0; i < shown.length; i++)
        for (let j = i + 1; j < shown.length; j++) {
          // Cut-off: whichever is higher, the channel's automatic background level or its black point.
          const cutA = Math.max(backgroundThreshold(shown[i].plane), shown[i].channel.min);
          const cutB = Math.max(backgroundThreshold(shown[j].plane), shown[j].channel.min);
          const res = pearson(shown[i].plane.data, shown[j].plane.data, cutA, cutB);
          rows.push({ a: shown[i].channel, b: shown[j].channel, ...res });
        }
      setColoc({ key: pairsKey, rows });
    }, 220);
    return () => clearTimeout(t);
    // pairsKey captures which channels and black points are involved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairsKey]);

  const lengthUm = profile ? Math.hypot(profile.x1 - profile.x0, profile.y1 - profile.y0) * (umPerPx ?? 1) : 0;

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h4 className="text-sm font-semibold">Line profile</h4>
          {profile && (
            <span className="font-data text-xs text-muted-foreground">
              {lengthUm.toFixed(umPerPx ? 2 : 0)} {umPerPx ? "µm" : "px"}
            </span>
          )}
        </div>
        <div className="rounded-md bg-black p-3 ring-1 ring-white/10">
          {profile && shown.length ? (
            <>
              <ProfileChart shown={shown} profile={profile} umPerPx={umPerPx} />
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-white/75">
                {shown.map((s) => (
                  <li key={s.channel.id} className="flex items-center gap-1.5">
                    <span className="h-0.5 w-4 rounded-full" style={{ background: s.channel.color }} aria-hidden />
                    {s.channel.name}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="grid h-[200px] place-items-center px-6 text-center text-sm text-white/55">
              Drag across the merged image to see how bright each channel is along that line.
            </p>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <h4 className="text-sm font-semibold">Colocalization (Pearson&apos;s r)</h4>
        {shown.length < 2 ? (
          <p className="text-sm text-muted-foreground">Show at least two channels to compare them.</p>
        ) : (
          <ul className={`flex flex-col divide-y rounded-md border transition-opacity ${coloc.key === pairsKey ? "" : "opacity-50"}`}>
            {coloc.rows.map(({ a, b, r, n }) => (
              <li key={`${a.id}-${b.id}`} className="flex items-center gap-3 px-3 py-2.5">
                <span className="flex shrink-0 -space-x-1" aria-hidden>
                  <span className="h-3.5 w-3.5 rounded-full ring-2 ring-background" style={{ background: a.color }} />
                  <span className="h-3.5 w-3.5 rounded-full ring-2 ring-background" style={{ background: b.color }} />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">
                  {a.name} and {b.name}
                </span>
                <span className="text-right">
                  <span className="font-data block text-sm font-semibold tabular-nums">
                    {r === null ? "n/a" : `r = ${r.toFixed(2)}`}
                  </span>
                  <span className="font-data block text-[11px] text-muted-foreground tabular-nums">
                    {r === null ? "too few bright pixels" : `${n.toLocaleString()} px`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs leading-relaxed text-muted-foreground">
          Counts pixels that are signal in both channels: above each channel&apos;s automatic background level (Otsu),
          or above its black point if you&apos;ve set that higher. Near 1: the signals rise and fall together. Near 0:
          unrelated. Below 0: they avoid each other.
        </p>
      </div>
    </div>
  );
}
