"use client";

import { BlotFigure, downloadBlotPng, primeBlotImageUrl, useBlotImageUrl } from "@/components/blot/blot-figure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BLOT_BUCKET,
  BLOT_IMAGE_TYPES,
  laneBoxes,
  MAX_BLOT_IMAGE_BYTES,
  type Band,
  type BlotImage,
  type BlotPlan,
} from "@/lib/blots";
import { createClient } from "@/lib/supabase/client";
import { useRef, useState } from "react";

type Tool = "crop" | "lanes" | "band" | "marker";
const TOOL_HELP: Record<Tool, string> = {
  crop: "Drag a box around the part of the blot to show in the figure.",
  lanes: "Drag sideways from the left edge of lane 1 to the right edge of the last lane. The blue boxes should sit over each lane.",
  band: "Pick the target, then drag down over the band (top to bottom of the band) to mark it.",
  marker: "Type a ladder size (e.g. 50), then click on that ladder band to label it.",
};
const BAND_COLORS = ["#e11d48", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2"];

function Annotator({
  img,
  plan,
  url,
  onChange,
}: {
  img: BlotImage;
  plan: BlotPlan;
  url?: string;
  onChange: (next: BlotImage) => void;
}) {
  const [tool, setTool] = useState<Tool>("lanes");
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const targets = [...new Set(plan.antibodies.map((a) => a.target.trim()).filter(Boolean))];
  const [bandTarget, setBandTarget] = useState(targets[0] ?? "");
  const [markerLabel, setMarkerLabel] = useState("");
  const svgRef = useRef<SVGSVGElement>(null);
  const { crop } = img;
  const u = img.width / 120; // a "unit" so lines and text look the same on any image size

  function toImage(e: React.PointerEvent) {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.max(0, Math.min(img.width, p.x)), y: Math.max(0, Math.min(img.height, p.y)) };
  }

  function down(e: React.PointerEvent<SVGSVGElement>) {
    const p = toImage(e);
    if (tool === "marker") {
      if (!markerLabel.trim()) return;
      onChange({ ...img, markers: [...img.markers, { y: p.y, label: markerLabel.trim().slice(0, 20) }] });
      // Suggest the next label: leave empty so the person types it.
      setMarkerLabel("");
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  }

  function move(e: React.PointerEvent<SVGSVGElement>) {
    if (!drag) return;
    const p = toImage(e);
    setDrag({ ...drag, x1: p.x, y1: p.y });
  }

  function up() {
    if (!drag) return;
    const x0 = Math.min(drag.x0, drag.x1);
    const x1 = Math.max(drag.x0, drag.x1);
    const y0 = Math.min(drag.y0, drag.y1);
    const y1 = Math.max(drag.y0, drag.y1);
    setDrag(null);
    if (tool === "crop" && x1 - x0 > 5 && y1 - y0 > 5) {
      onChange({ ...img, crop: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
    } else if (tool === "lanes" && x1 - x0 > 5) {
      onChange({ ...img, lanes: { ...img.lanes, x0, x1 } });
    } else if (tool === "band" && y1 - y0 > 1) {
      const band: Band = { id: crypto.randomUUID().slice(0, 8), target: bandTarget, y0, y1 };
      onChange({ ...img, bands: [...img.bands, band] });
    }
  }

  const boxes = laneBoxes(img, plan.lanes.length);
  const preview = drag && {
    x: Math.min(drag.x0, drag.x1),
    y: Math.min(drag.y0, drag.y1),
    w: Math.abs(drag.x1 - drag.x0),
    h: Math.abs(drag.y1 - drag.y0),
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {(["crop", "lanes", "band", "marker"] as Tool[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTool(t)}
            className={`rounded-md border px-2.5 py-1 text-xs ${tool === t ? "bg-foreground text-background" : "hover:bg-accent"}`}
          >
            {t === "crop" ? "Crop" : t === "lanes" ? "Place lanes" : t === "band" ? "Mark band" : "Ladder marker"}
          </button>
        ))}
        {tool === "band" && (
          <>
            <Input
              value={bandTarget}
              onChange={(e) => setBandTarget(e.target.value.slice(0, 100))}
              list={`targets-${img.id}`}
              placeholder="Target, e.g. p-ERK"
              className="h-8 w-40"
              aria-label="Band target"
            />
            <datalist id={`targets-${img.id}`}>
              {targets.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </>
        )}
        {tool === "marker" && (
          <Input
            value={markerLabel}
            onChange={(e) => setMarkerLabel(e.target.value)}
            placeholder="e.g. 50"
            className="h-8 w-24"
            aria-label="Ladder size label"
          />
        )}
      </div>
      <p className="text-xs text-foreground/50">{TOOL_HELP[tool]}</p>

      <div className="overflow-hidden rounded-md border bg-neutral-100 dark:bg-neutral-900">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${img.width} ${img.height}`}
          className="block h-auto max-h-[70vh] w-full touch-none select-none"
          style={{ cursor: tool === "marker" ? "copy" : "crosshair" }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
        >
          {url && <image href={url} width={img.width} height={img.height} />}
          {/* dim outside the crop */}
          <path
            d={`M0 0H${img.width}V${img.height}H0Z M${crop.x} ${crop.y}v${crop.h}h${crop.w}v${-crop.h}Z`}
            fill="#000"
            fillOpacity={0.45}
            fillRule="evenodd"
          />
          <rect x={crop.x} y={crop.y} width={crop.w} height={crop.h} fill="none" stroke="#facc15" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          {boxes.map((b, i) => (
            <g key={i}>
              <rect
                x={b.xa}
                y={crop.y}
                width={b.xb - b.xa}
                height={crop.h}
                fill="#3b82f6"
                fillOpacity={plan.lanes[i]?.ladder ? 0.04 : 0.1}
                stroke="#3b82f6"
                strokeOpacity={0.7}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <text x={b.cx} y={crop.y + u * 2.6} textAnchor="middle" fontSize={u * 2.2} fill="#1d4ed8" stroke="#fff" strokeWidth={u * 0.35} paintOrder="stroke">
                {i + 1}
              </text>
            </g>
          ))}
          {img.bands.map((b, i) => (
            <g key={b.id}>
              <rect
                x={img.lanes.x0}
                y={b.y0}
                width={img.lanes.x1 - img.lanes.x0}
                height={Math.max(1, b.y1 - b.y0)}
                fill="none"
                stroke={BAND_COLORS[i % BAND_COLORS.length]}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
              <text x={img.lanes.x0} y={b.y0 - u * 0.5} fontSize={u * 2} fill={BAND_COLORS[i % BAND_COLORS.length]} stroke="#fff" strokeWidth={u * 0.35} paintOrder="stroke">
                {b.target || "Band"}
              </text>
            </g>
          ))}
          {img.markers.map((m, i) => (
            <g key={i}>
              <line x1={crop.x} x2={crop.x + crop.w} y1={m.y} y2={m.y} stroke="#f97316" strokeDasharray="6 4" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              <text x={crop.x + u * 0.5} y={m.y - u * 0.4} fontSize={u * 1.9} fill="#c2410c" stroke="#fff" strokeWidth={u * 0.35} paintOrder="stroke">
                {m.label}
              </text>
            </g>
          ))}
          {preview && (
            <rect
              x={tool === "band" ? img.lanes.x0 : preview.x}
              y={tool === "lanes" ? crop.y : preview.y}
              width={tool === "band" ? img.lanes.x1 - img.lanes.x0 : preview.w}
              height={tool === "lanes" ? crop.h : preview.h}
              fill="#facc15"
              fillOpacity={0.15}
              stroke="#facc15"
              strokeWidth={2}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      </div>

      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-xs">
            <span className="text-foreground/60">Lane width</span>
            <input
              type="range"
              min={20}
              max={100}
              value={img.lanes.widthPct}
              onChange={(e) => onChange({ ...img, lanes: { ...img.lanes, widthPct: Number(e.target.value) } })}
            />
            <span className="tabular-nums">{img.lanes.widthPct}%</span>
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={!img.darkBands} onChange={(e) => onChange({ ...img, darkBands: !e.target.checked })} />
            Bands are light on a dark background (fluorescent / un-inverted)
          </label>
          <p className="text-xs text-foreground/50">
            {plan.lanes.length} lanes come from the Plan tab. Add or remove lanes there.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {img.bands.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-foreground/60">Bands</span>
              {img.bands.map((b, i) => (
                <div key={b.id} className="flex items-center gap-2 text-xs">
                  <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: BAND_COLORS[i % BAND_COLORS.length] }} />
                  <input
                    value={b.target}
                    onChange={(e) => onChange({ ...img, bands: img.bands.map((x) => (x.id === b.id ? { ...x, target: e.target.value.slice(0, 100) } : x)) })}
                    list={`targets-${img.id}`}
                    className="h-7 min-w-0 flex-1 rounded border border-input bg-transparent px-2"
                    aria-label="Band target"
                  />
                  <button type="button" className="text-foreground/40 hover:text-destructive" onClick={() => onChange({ ...img, bands: img.bands.filter((x) => x.id !== b.id) })}>
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          {img.markers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-foreground/60">Ladder markers:</span>
              {[...img.markers]
                .sort((a, b) => a.y - b.y)
                .map((m) => (
                  <button
                    key={`${m.y}-${m.label}`}
                    type="button"
                    className="rounded border px-1.5 py-0.5 hover:bg-accent hover:line-through"
                    title="Remove this marker"
                    onClick={() => onChange({ ...img, markers: img.markers.filter((x) => x !== m) })}
                  >
                    {m.label}
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ImagePanel({
  img,
  plan,
  blotName,
  onChange,
  onRemove,
}: {
  img: BlotImage;
  plan: BlotPlan;
  blotName: string;
  onChange?: (next: BlotImage) => void;
  onRemove?: () => void;
}) {
  const { url, error } = useBlotImageUrl(img.path);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-4 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        {onChange ? (
          <Input
            value={img.name}
            onChange={(e) => onChange({ ...img, name: e.target.value.slice(0, 200) })}
            className="h-8 max-w-xs"
            aria-label="Image name"
            placeholder="e.g. p-ERK, 30 s exposure"
          />
        ) : (
          <span className="font-medium">{img.name}</span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!url || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await downloadBlotPng(img, plan, `${blotName} ${img.name}`);
              } finally {
                setBusy(false);
              }
            }}
          >
            Download figure (PNG)
          </Button>
          {onRemove && (
            <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={onRemove}>
              Remove image
            </Button>
          )}
        </div>
      </div>
      {error && <p className="text-sm text-destructive">Couldn&apos;t load this image: {error}</p>}
      {onChange && <Annotator img={img} plan={plan} url={url} onChange={onChange} />}
      <div className="flex flex-col gap-1">
        {onChange && <span className="text-xs text-foreground/60">Figure preview</span>}
        <div className="overflow-x-auto rounded-md bg-white p-3 text-neutral-900">
          <BlotFigure img={img} plan={plan} url={url} />
        </div>
      </div>
    </div>
  );
}

export function BlotImages({
  blotId,
  blotName,
  images,
  plan,
  onChange,
}: {
  blotId: string;
  blotName: string;
  images: BlotImage[];
  plan: BlotPlan;
  onChange?: (next: BlotImage[], opts?: { saveNow?: boolean }) => void; // omit for read-only
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const current = images[Math.min(active, images.length - 1)];

  async function upload(file: File) {
    setError("");
    if (!BLOT_IMAGE_TYPES.includes(file.type)) {
      return setError("Please upload a PNG, JPEG or WebP image. (For TIFF files, export or save a copy as PNG first.)");
    }
    if (file.size > MAX_BLOT_IMAGE_BYTES) return setError("That image is over 20 MB. Save a smaller PNG or JPEG copy.");
    setBusy(true);
    try {
      const local = URL.createObjectURL(file);
      const el = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error("That file couldn't be opened as an image."));
        i.src = local;
      });
      const supabase = createClient();
      const { data: claims } = await supabase.auth.getClaims();
      const userId = claims?.claims?.sub;
      if (!userId) throw new Error("You've been signed out. Please log in again.");
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const id = crypto.randomUUID();
      const path = `${userId}/${blotId}/${id}.${ext}`;
      const { error: upErr } = await supabase.storage.from(BLOT_BUCKET).upload(path, file, { contentType: file.type });
      if (upErr) {
        URL.revokeObjectURL(local);
        throw new Error(`Upload failed: ${upErr.message}`);
      }
      primeBlotImageUrl(path, local);
      const w = el.naturalWidth;
      const h = el.naturalHeight;
      const img: BlotImage = {
        id,
        path,
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 200),
        width: w,
        height: h,
        crop: { x: 0, y: 0, w, h },
        lanes: { x0: w * 0.05, x1: w * 0.95, widthPct: 80 },
        markers: [],
        bands: [],
        darkBands: true,
      };
      onChange?.([...images, img], { saveNow: true });
      setActive(images.length);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function remove(img: BlotImage) {
    if (!confirm(`Remove image "${img.name}"? The file will be deleted.`)) return;
    await createClient().storage.from(BLOT_BUCKET).remove([img.path]);
    onChange?.(images.filter((x) => x.id !== img.id), { saveNow: true });
    setActive(0);
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {images.map((im, i) => (
          <button
            key={im.id}
            type="button"
            onClick={() => setActive(i)}
            className={`rounded-md border px-2.5 py-1 text-xs ${current?.id === im.id ? "bg-foreground text-background" : "hover:bg-accent"}`}
          >
            {im.name || `Image ${i + 1}`}
          </button>
        ))}
        {onChange && images.length < 10 && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept={BLOT_IMAGE_TYPES.join(",")}
              className="hidden"
              onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            />
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? "Uploading…" : "+ Upload blot image"}
            </Button>
          </>
        )}
      </div>
      {error && <p className="text-destructive">{error}</p>}
      {!images.length && (
        <p className="rounded-lg border border-dashed p-6 text-center text-foreground/50">
          {onChange
            ? "Upload a blot image (PNG or JPEG). If you imaged the target and loading control separately, upload both."
            : "No images yet."}
        </p>
      )}
      {current && (
        <ImagePanel
          key={current.id}
          img={current}
          plan={plan}
          blotName={blotName}
          onChange={onChange ? (next) => onChange(images.map((x) => (x.id === next.id ? next : x))) : undefined}
          onRemove={onChange ? () => remove(current) : undefined}
        />
      )}
    </div>
  );
}
