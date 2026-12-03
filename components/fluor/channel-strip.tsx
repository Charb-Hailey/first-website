"use client";

import { FLUOR_KEYS, FLUORS, fluorColor, type FluorChannel, type FluorKey } from "@/lib/fluor";
import { autoRange, channelLut, displayHistogram, renderMerge, type Plane, type PlaneStats } from "@/lib/fluor-image";
import { Eye, EyeOff, Wand2, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef } from "react";

const fmt = (n: number) => n.toLocaleString();

function Thumb({ plane, channel }: { plane: Plane; channel: FluorChannel }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(plane.width, plane.height);
    renderMerge([plane], [channelLut(channel.min, channel.max, channel.color, plane.bitDepth)], img.data);
    ctx.putImageData(img, 0, 0);
  }, [plane, channel.min, channel.max, channel.color]);
  return (
    <canvas
      ref={ref}
      width={plane.width}
      height={plane.height}
      className={`h-16 w-16 shrink-0 rounded-[3px] bg-black object-cover ring-1 transition-opacity sm:h-[72px] sm:w-[72px] ${channel.visible ? "ring-white/15" : "opacity-30 ring-white/5"}`}
      aria-hidden
    />
  );
}

function Histogram({ stats, channel }: { stats: PlaneStats; channel: FluorChannel }) {
  const h = useMemo(() => displayHistogram(stats, 120), [stats]);
  const W = 240;
  const H = 40;
  const logs = h.counts.map((c) => (c ? Math.log10(c + 1) : 0));
  const peak = Math.max(1e-9, ...logs);
  const path =
    `M0 ${H} ` +
    logs.map((v, i) => `L${((i + 0.5) / logs.length) * W} ${H - (v / peak) * (H - 3)}`).join(" ") +
    ` L${W} ${H} Z`;
  const span = Math.max(1, h.to - h.from);
  const xOf = (v: number) => Math.min(W, Math.max(0, ((v - h.from) / span) * W));
  const x0 = xOf(channel.min);
  const x1 = xOf(channel.max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-10 w-full rounded-[3px] bg-black" aria-hidden>
      <path d={path} fill={channel.color} fillOpacity={0.9} />
      <rect x={0} y={0} width={x0} height={H} fill="black" fillOpacity={0.6} />
      <rect x={x1} y={0} width={W - x1} height={H} fill="black" fillOpacity={0.6} />
      <line x1={x0} x2={x0} y1={0} y2={H} stroke="white" strokeOpacity={0.7} vectorEffect="non-scaling-stroke" />
      <line x1={x1} x2={x1} y1={0} y2={H} stroke="white" strokeOpacity={0.7} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function RangeRow({
  label,
  value,
  lo,
  hi,
  color,
  onChange,
  readOnly,
}: {
  label: string;
  value: number;
  lo: number;
  hi: number;
  color: string;
  onChange: (v: number) => void;
  readOnly?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid grid-cols-[5.5rem_1fr_5.5rem] items-center gap-3">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <input
        id={id}
        type="range"
        min={lo}
        max={hi}
        step={1}
        value={Math.min(hi, Math.max(lo, value))}
        disabled={readOnly}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-5 w-full cursor-pointer disabled:cursor-default"
        style={{ accentColor: color }}
      />
      <input
        type="number"
        aria-label={`${label} value`}
        value={value}
        min={0}
        disabled={readOnly}
        onChange={(e) => e.target.value !== "" && onChange(Number(e.target.value))}
        className="font-data h-7 w-full rounded-md border border-input bg-transparent px-2 text-right text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:border-transparent disabled:opacity-80"
      />
    </div>
  );
}

export function ChannelStrip({
  channel,
  stats,
  thumb,
  colorblindSafe,
  readOnly,
  onChange,
  onRemove,
  onShowSaturation,
}: {
  channel: FluorChannel;
  stats: PlaneStats | null;
  thumb: Plane | null;
  colorblindSafe: boolean;
  readOnly?: boolean;
  onChange: (patch: Partial<FluorChannel>) => void;
  onRemove?: () => void;
  onShowSaturation: () => void;
}) {
  const selectId = useId();
  const lo = stats?.lo ?? 0;
  const hi = Math.max(stats?.hi ?? (channel.bitDepth === 8 ? 255 : 65535), lo + 1);
  const pct = stats && stats.satCount ? (stats.satCount / stats.total) * 100 : 0;

  return (
    <div className="flex min-w-0 flex-col gap-3 border-t pt-4">
      <div className="flex items-start gap-3">
        {thumb ? <Thumb plane={thumb} channel={channel} /> : <div className="h-16 w-16 shrink-0 rounded-[3px] bg-black sm:h-[72px] sm:w-[72px]" />}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center gap-1">
            {readOnly ? (
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{channel.name}</span>
            ) : (
              <input
                value={channel.name}
                onChange={(e) => onChange({ name: e.target.value.slice(0, 120) })}
                aria-label="Channel name"
                className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-sm font-semibold hover:border-input focus-visible:border-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            )}
            <button
              type="button"
              onClick={() => onChange({ visible: !channel.visible })}
              aria-pressed={channel.visible}
              aria-label={channel.visible ? `Hide ${channel.name}` : `Show ${channel.name}`}
              title={channel.visible ? "Hide in merge" : "Show in merge"}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {channel.visible ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                aria-label={`Remove ${channel.name}`}
                title="Remove channel"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: channel.color }} aria-hidden />
            <label htmlFor={selectId} className="sr-only">
              Fluorophore color for {channel.name}
            </label>
            <select
              id={selectId}
              value={channel.fluor}
              disabled={readOnly}
              onChange={(e) => {
                const fluor = e.target.value as FluorKey;
                onChange({ fluor, color: fluorColor(fluor, colorblindSafe) });
              }}
              className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-80"
            >
              {FLUOR_KEYS.map((k) => (
                <option key={k} value={k}>
                  {FLUORS[k].hint}
                </option>
              ))}
            </select>
            {!readOnly && stats && (
              <button
                type="button"
                onClick={() => onChange(autoRange(stats))}
                title="Set black and white points automatically (like Fiji's Auto)"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-input px-2.5 text-xs font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Wand2 size={13} /> Auto
              </button>
            )}
          </div>
        </div>
      </div>

      {stats && <Histogram stats={stats} channel={channel} />}

      {stats && (
        <div className="flex flex-col gap-1">
          <RangeRow
            label="Black point"
            value={channel.min}
            lo={lo}
            hi={hi}
            color={channel.color}
            readOnly={readOnly}
            onChange={(v) => onChange({ min: Math.max(0, Math.min(v, channel.max - 1)) })}
          />
          <RangeRow
            label="White point"
            value={channel.max}
            lo={lo}
            hi={hi}
            color={channel.color}
            readOnly={readOnly}
            onChange={(v) => onChange({ max: Math.max(v, channel.min + 1) })}
          />
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {channel.bitDepth}-bit image, pixel values {fmt(stats.lo)} to {fmt(stats.hi)}
          </p>
        </div>
      )}

      {stats && stats.satCount > 0 && (
        <div className="text-xs leading-relaxed tabular-nums text-amber-700 dark:text-amber-300">
          {fmt(stats.satCount)} pixels ({pct < 0.01 ? "under 0.01" : pct.toFixed(2)}%) are maxed out at{" "}
          {fmt(stats.satValue ?? 0)}, so their true brightness is unknown. Lower the exposure or laser power next
          time.{" "}
          <button type="button" onClick={onShowSaturation} className="font-semibold underline underline-offset-2">
            Show them
          </button>
        </div>
      )}
    </div>
  );
}
