"use client";

import { deleteFluor, saveFluor } from "@/app/notebook/fluor-actions";
import { ChannelStrip } from "@/components/fluor/channel-strip";
import { FluorAnalysis } from "@/components/fluor/fluor-analysis";
import { MergeStage } from "@/components/fluor/merge-stage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  FLUOR_BUCKET,
  FLUOR_FILE_TYPES,
  MAX_CHANNELS,
  MAX_FLUOR_FILE_BYTES,
  fluorColor,
  guessFluor,
  type FluorChannel,
  type FluorData,
  type FluorMerge,
} from "@/lib/fluor";
import {
  autoRange,
  canvasToBlob,
  composeFigure,
  decodeImageFile,
  downloadBlob,
  downsample,
  drawScaleBar,
  encodeGrayTiff,
  isTiff,
  mergeToCanvas,
  planeStats,
  safeFileName,
  saturationMask,
  type Plane,
  type PlaneStats,
} from "@/lib/fluor-image";
import { createClient } from "@/lib/supabase/client";
import { ImagePlus, Ruler } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

const PREVIEW_EDGE = 1600;
const COMPOSITE_EDGE = 2048;

type Loaded = { plane: Plane; stats: PlaneStats; preview: Plane; step: number; satMask: Uint8Array | null; thumb: Plane };

function prepare(plane: Plane): Loaded {
  const stats = planeStats(plane);
  const { plane: preview, step } = downsample(plane, PREVIEW_EDGE);
  const satMask =
    stats.satValue !== null && stats.satCount > 0
      ? saturationMask(plane, stats.satValue, step, preview.width, preview.height)
      : null;
  return { plane, stats, preview, step, satMask, thumb: downsample(preview, 112).plane };
}

const ACCEPT = [...FLUOR_FILE_TYPES, ".tif", ".tiff"].join(",");

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 cursor-pointer accent-foreground"
      />
      {children}
    </label>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-input p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-7 rounded-[4px] px-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${value === o.value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function FluorEditor({
  merge,
  readOnly = false,
  offline = false,
  initialFiles,
  defaultShowSaturation = false,
}: {
  merge: FluorMerge;
  /** Friends' view: nothing can be saved. */
  readOnly?: boolean;
  /** Local preview: files are never uploaded or saved. */
  offline?: boolean;
  initialFiles?: File[];
  defaultShowSaturation?: boolean;
}) {
  const [name, setName] = useState(merge.name);
  const [data, setData] = useState<FluorData>(merge.data);
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ ok?: string; error?: string }>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const [showSat, setShowSat] = useState(defaultShowSaturation);
  const [measureTouch, setMeasureTouch] = useState(false);
  const [figureMode, setFigureMode] = useState<"gray" | "color">("gray");
  const [dragOver, setDragOver] = useState(false);
  const [saving, startSaving] = useTransition();
  const [deleting, startDeleting] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const requested = useRef(new Set<string>());
  const started = useRef(false);
  const canSave = !readOnly && !offline;

  // ---------- load saved channel files ----------
  useEffect(() => {
    if (offline) return;
    for (const ch of merge.data.channels) {
      if (!ch.path || requested.current.has(ch.id)) continue;
      requested.current.add(ch.id);
      createClient()
        .storage.from(FLUOR_BUCKET)
        .download(ch.path)
        .then(async ({ data: blob, error: err }) => {
          if (err || !blob) throw new Error(err?.message || "Couldn't download this image.");
          const res = await decodeImageFile(blob, ch.path.split("/").pop() ?? ch.name);
          setLoaded((prev) => ({ ...prev, [ch.id]: prepare(res.planes[0]) }));
        })
        .catch((e: Error) => setLoadErrors((prev) => ({ ...prev, [ch.id]: e.message })));
    }
  }, [merge.data.channels, offline]);

  // ---------- saving ----------
  const persist = useCallback(
    (next: FluorData, nextName: string, planes: Record<string, Loaded>) => {
      if (!canSave) return;
      startSaving(async () => {
        let composite = next.composite;
        const shown = next.channels.filter((c) => c.visible && planes[c.id]);
        const allLoaded = next.channels.every((c) => planes[c.id]);
        if (allLoaded && shown.length) {
          try {
            const small = shown.map((c) => downsample(planes[c.id].plane, COMPOSITE_EDGE).plane);
            const blob = await canvasToBlob(mergeToCanvas(small, shown));
            const path = `${merge.user_id}/${merge.id}/composite.png`;
            const { error: upErr } = await createClient()
              .storage.from(FLUOR_BUCKET)
              .upload(path, blob, { upsert: true, contentType: "image/png" });
            if (!upErr) composite = path;
          } catch {
            // The merge itself still saves; only the preview image is skipped.
          }
        }
        const res = await saveFluor(merge.id, { name: nextName, data: { ...next, composite } });
        if (res.error) setStatus({ error: res.error });
        else {
          setData((d) => ({ ...d, composite }));
          setDirty(false);
          setStatus({ ok: `Saved at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` });
        }
      });
    },
    [canSave, merge.id, merge.user_id],
  );

  function update(next: FluorData, opts?: { saveNow?: boolean; planes?: Record<string, Loaded> }) {
    setData(next);
    setStatus({});
    if (opts?.saveNow && canSave) persist(next, name, opts.planes ?? loaded);
    else if (!readOnly) setDirty(true);
  }

  function patchChannel(id: string, patch: Partial<FluorChannel>) {
    update({ ...data, channels: data.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  }

  // ---------- adding channels ----------
  async function addFiles(files: File[]) {
    setError("");
    setNotes([]);
    const room = MAX_CHANNELS - data.channels.length;
    if (room <= 0) return setError("A merge holds up to 4 channels. Remove one first.");
    if (!files.length) return;
    setBusy("Reading images…");
    const uploaded: string[] = [];
    try {
      const found: { plane: Plane; file: File; multi: boolean }[] = [];
      const newNotes: string[] = [];
      let um: number | null = null;
      for (const f of files) {
        if (f.size > MAX_FLUOR_FILE_BYTES) throw new Error(`${f.name} is over 60 MB. Save a smaller copy or crop it in Fiji first.`);
        const res = await decodeImageFile(f, f.name);
        newNotes.push(...res.notes);
        um ??= res.umPerPx;
        for (const p of res.planes) found.push({ plane: p, file: f, multi: res.multiPage });
      }
      if (found.length > room) {
        newNotes.push(`Only ${room} more channel${room === 1 ? "" : "s"} fit, so the first ${room} were used.`);
        found.length = room;
      }
      const existing = data.channels.map((c) => loaded[c.id]?.plane).find(Boolean);
      const ref = existing ?? found[0].plane;
      const bad = found.find((d) => d.plane.width !== ref.width || d.plane.height !== ref.height);
      if (bad) {
        throw new Error(
          `All channels must be the same size: ${bad.plane.name} is ${bad.plane.width}×${bad.plane.height} pixels but the others are ${ref.width}×${ref.height}.`,
        );
      }

      const newLoaded: Record<string, Loaded> = {};
      const newChannels: FluorChannel[] = found.map((d, i) => {
        const id = crypto.randomUUID();
        const L = prepare(d.plane);
        newLoaded[id] = L;
        const fluor = guessFluor(d.plane.name, data.channels.length + i);
        return {
          id,
          path: "",
          name: d.plane.name,
          fluor,
          color: fluorColor(fluor, data.colorblindSafe),
          ...autoRange(L.stats),
          visible: true,
          bitDepth: d.plane.bitDepth,
          width: d.plane.width,
          height: d.plane.height,
        };
      });

      if (canSave) {
        setBusy("Uploading…");
        const supabase = createClient();
        for (let i = 0; i < found.length; i++) {
          const { plane, file, multi } = found[i];
          const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
          const keepOriginal = !multi && (isTiff(head) || ["image/png", "image/jpeg", "image/webp"].includes(file.type));
          const type = keepOriginal ? (isTiff(head) ? "image/tiff" : file.type) : "image/tiff";
          const ext = { "image/tiff": "tif", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" }[type] ?? "tif";
          const blob = keepOriginal ? file : encodeGrayTiff(plane, um);
          const path = `${merge.user_id}/${merge.id}/${newChannels[i].id}.${ext}`;
          const { error: upErr } = await supabase.storage.from(FLUOR_BUCKET).upload(path, blob, { contentType: type });
          if (upErr) throw new Error(`Upload failed: ${upErr.message}`);
          uploaded.push(path);
          newChannels[i].path = path;
        }
      }

      const planes = { ...loaded, ...newLoaded };
      setLoaded(planes);
      setNotes(newNotes);
      update(
        { ...data, channels: [...data.channels, ...newChannels], umPerPx: data.umPerPx ?? um },
        { saveNow: true, planes },
      );
    } catch (e) {
      setError((e as Error).message);
      if (uploaded.length) await createClient().storage.from(FLUOR_BUCKET).remove(uploaded);
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  useEffect(() => {
    if (!offline || !initialFiles?.length || started.current) return;
    started.current = true;
    addFiles(initialFiles);
    // Runs once for the local preview's sample files.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles, offline]);

  async function removeChannel(ch: FluorChannel) {
    if (!confirm(`Remove channel "${ch.name}"? Its image file will be deleted.`)) return;
    if (canSave && ch.path) await createClient().storage.from(FLUOR_BUCKET).remove([ch.path]);
    const channels = data.channels.filter((c) => c.id !== ch.id);
    update({ ...data, channels, profile: channels.length ? data.profile : null }, { saveNow: true });
  }

  function remove() {
    if (!confirm(`Delete merge "${name}" and its images? This can't be undone.`)) return;
    startDeleting(() => deleteFluor(merge.id, merge.entry_id));
  }

  // ---------- derived ----------
  const ready = useMemo(() => data.channels.filter((c) => loaded[c.id]), [data.channels, loaded]);
  const first = ready[0] ? loaded[ready[0].id] : null;
  const previews = useMemo(() => ready.map((c) => loaded[c.id].preview), [ready, loaded]);
  const satMasks = useMemo(() => ready.map((c) => loaded[c.id].satMask), [ready, loaded]);
  const shown = useMemo(
    () => ready.filter((c) => c.visible).map((c) => ({ channel: c, plane: loaded[c.id].plane })),
    [ready, loaded],
  );
  const anySat = ready.some((c) => (loaded[c.id].stats.satCount ?? 0) > 0);
  const waiting = data.channels.length > ready.length;

  // ---------- exports ----------
  function downloadMerge() {
    if (!shown.length) return;
    const canvas = mergeToCanvas(
      shown.map((s) => s.plane),
      shown.map((s) => s.channel),
    );
    if (data.umPerPx) drawScaleBar(canvas.getContext("2d")!, canvas.width, canvas.height, data.umPerPx);
    canvasToBlob(canvas).then((b) => downloadBlob(b, `${safeFileName(name)}-merge.png`));
  }

  function downloadFigure() {
    if (!shown.length) return;
    const canvas = composeFigure(
      shown.map((s) => s.plane),
      shown.map((s) => s.channel),
      { mode: figureMode, umPerPx: data.umPerPx },
    );
    canvasToBlob(canvas).then((b) => downloadBlob(b, `${safeFileName(name)}-figure.png`));
  }

  // ---------- render ----------
  const dropProps = readOnly
    ? {}
    : {
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault();
          setDragOver(true);
        },
        onDragLeave: () => setDragOver(false),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          setDragOver(false);
          addFiles(Array.from(e.dataTransfer.files));
        },
      };

  return (
    <section className="glass flex flex-col gap-5 rounded-xl border bg-card p-4 sm:p-6" {...dropProps}>
      <style>{`@keyframes fluor-sat{0%,100%{opacity:1}50%{opacity:.08}}.fluor-sat{animation:fluor-sat 1.1s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.fluor-sat{animation:none}}`}</style>

      <div className="flex flex-wrap items-center gap-3">
        {readOnly ? (
          <h3 className="font-semibold">{name}</h3>
        ) : (
          <Input
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
              setStatus({});
            }}
            maxLength={200}
            className="max-w-sm font-semibold"
            aria-label="Merge name"
          />
        )}
        <div className="ml-auto flex items-center gap-3">
          {offline && <span className="text-xs text-muted-foreground">Local preview: nothing is saved</span>}
          {status.ok && !dirty && <span className="text-xs text-muted-foreground">{status.ok}</span>}
          {status.error && <span className="text-xs text-destructive">{status.error}</span>}
          {canSave && dirty && <span className="text-xs text-amber-700 dark:text-amber-300">Unsaved changes</span>}
          {canSave && (
            <Button size="sm" onClick={() => persist(data, name, loaded)} disabled={saving || !dirty || waiting}>
              {saving ? "Saving…" : "Save"}
            </Button>
          )}
        </div>
      </div>

      {!data.channels.length ? (
        <div
          className={`relative grid aspect-[16/9] w-full place-items-center rounded-md bg-black px-6 text-center ring-1 transition-[box-shadow] ${dragOver ? "ring-2 ring-white/60" : "ring-white/10"}`}
        >
          <div className="flex max-w-md flex-col items-center gap-3">
            <p className="text-base font-semibold text-white">
              {readOnly ? "No channel images in this merge." : "Drop your channel images here"}
            </p>
            {!readOnly && (
              <>
                <p className="text-sm leading-relaxed text-white/60">
                  One grayscale image per channel, straight from the microscope or Fiji: TIFF (8- or 16-bit, multi-page
                  works too), PNG or JPEG. Up to 4 channels, all the same size.
                </p>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => fileRef.current?.click()}
                  className="mt-1 inline-flex h-9 items-center gap-2 rounded-md bg-white px-4 text-sm font-semibold text-black hover:bg-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black disabled:opacity-60"
                >
                  <ImagePlus size={16} /> {busy || "Choose images"}
                </button>
              </>
            )}
          </div>
        </div>
      ) : first ? (
        <div className="flex flex-col gap-3">
          <MergeStage
            previews={previews}
            channels={ready}
            satMasks={satMasks}
            showSat={showSat}
            fullW={first.plane.width}
            fullH={first.plane.height}
            umPerPx={data.umPerPx}
            profile={data.profile}
            onProfile={(profile) => update({ ...data, profile })}
            measureTouch={measureTouch}
          />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className="mr-auto text-xs text-muted-foreground">
              {data.profile ? (
                <>
                  Drag the ends to move the line.{" "}
                  <button type="button" onClick={() => update({ ...data, profile: null })} className="font-semibold text-foreground underline underline-offset-2">
                    Clear line
                  </button>
                </>
              ) : (
                "Drag across the image to measure a line profile."
              )}
            </p>
            <button
              type="button"
              onClick={() => setMeasureTouch((v) => !v)}
              aria-pressed={measureTouch}
              className={`inline-flex items-center gap-1.5 text-xs sm:hidden ${measureTouch ? "font-semibold text-foreground" : "text-muted-foreground"}`}
            >
              <Ruler size={14} /> {measureTouch ? "Drawing on (tap to scroll)" : "Draw a line"}
            </button>
            {anySat && (
              <Toggle checked={showSat} onChange={setShowSat}>
                Flash maxed-out pixels
              </Toggle>
            )}
            <Toggle checked={data.colorblindSafe} onChange={(safe) =>
              update({ ...data, colorblindSafe: safe, channels: data.channels.map((c) => ({ ...c, color: fluorColor(c.fluor, safe) })) })
            }>
              Colorblind-safe colors (red shows as magenta)
            </Toggle>
          </div>
        </div>
      ) : (
        <div className="grid aspect-[16/9] w-full place-items-center rounded-md bg-black text-sm text-white/60 ring-1 ring-white/10">
          {Object.keys(loadErrors).length ? "Some images couldn't be loaded." : "Loading images…"}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {Object.entries(loadErrors).map(([id, msg]) => (
        <p key={id} className="text-sm text-destructive">
          Couldn&apos;t load {data.channels.find((c) => c.id === id)?.name ?? "a channel"}: {msg}
        </p>
      ))}
      {notes.map((n) => (
        <p key={n} className="text-xs text-muted-foreground">
          {n}
        </p>
      ))}

      <input
        ref={fileRef}
        type="file"
        multiple
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => e.target.files && addFiles(Array.from(e.target.files))}
      />

      {data.channels.length > 0 && (
        <div className="grid gap-x-8 gap-y-2 md:grid-cols-2">
          {data.channels.map((ch) => {
            const L = loaded[ch.id];
            return (
              <ChannelStrip
                key={ch.id}
                channel={ch}
                stats={L?.stats ?? null}
                thumb={L?.thumb ?? null}
                colorblindSafe={data.colorblindSafe}
                readOnly={readOnly}
                onChange={(patch) => patchChannel(ch.id, patch)}
                onRemove={readOnly ? undefined : () => removeChannel(ch)}
                onShowSaturation={() => setShowSat(true)}
              />
            );
          })}
          {!readOnly && data.channels.length < MAX_CHANNELS && (
            <div className="self-start border-t pt-4 md:col-span-1">
              <button
                type="button"
                disabled={!!busy}
                onClick={() => fileRef.current?.click()}
                className="flex h-16 w-full items-center justify-center gap-2 rounded-md border border-dashed text-sm text-muted-foreground hover:border-foreground/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:h-[72px]"
              >
                <ImagePlus size={16} /> {busy || "Add a channel"}
              </button>
            </div>
          )}
        </div>
      )}

      {ready.length > 0 && (
        <div className="flex flex-col gap-4 border-t pt-5">
          <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`px-${merge.id}`} className="text-xs text-muted-foreground">
                Pixel size (µm per pixel)
              </label>
              <input
                id={`px-${merge.id}`}
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                placeholder="e.g. 0.1625"
                disabled={readOnly}
                value={data.umPerPx ?? ""}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  update({ ...data, umPerPx: Number.isFinite(v) && v > 0 ? v : null });
                }}
                className="font-data h-9 w-36 rounded-md border border-input bg-transparent px-3 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-80"
              />
            </div>
            <p className="max-w-xs flex-1 text-xs leading-relaxed text-muted-foreground">
              {data.umPerPx
                ? "Used for the scale bar and line lengths."
                : "Add it for a true scale bar. Find it in Fiji under Image > Properties, or in your microscope's settings."}
            </p>
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <Segmented
                label="Single-channel panels"
                value={figureMode}
                onChange={setFigureMode}
                options={[
                  { value: "gray", label: "Gray panels" },
                  { value: "color", label: "Color panels" },
                ]}
              />
              <Button size="sm" variant="outline" onClick={downloadFigure} disabled={!shown.length}>
                Download figure (PNG)
              </Button>
              <Button size="sm" variant="outline" onClick={downloadMerge} disabled={!shown.length}>
                Download merge (PNG)
              </Button>
            </div>
          </div>
        </div>
      )}

      {ready.length > 0 && <FluorAnalysis shown={shown} profile={data.profile} umPerPx={data.umPerPx} />}

      {canSave && (
        <div className="flex border-t pt-4">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={remove}
            disabled={deleting}
            className="ml-auto text-destructive hover:text-destructive"
          >
            {deleting ? "Deleting…" : "Delete merge"}
          </Button>
        </div>
      )}
    </section>
  );
}

export function FluorView({ merge }: { merge: FluorMerge }) {
  return <FluorEditor merge={merge} readOnly />;
}
