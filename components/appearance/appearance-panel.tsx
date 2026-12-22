"use client";

import { PaintedCanvas, useAppearance } from "@/components/appearance/app-background";
import { Button } from "@/components/ui/button";
import {
  ACCENTS,
  BACKGROUNDS,
  DEFAULT_APPEARANCE,
  FONTS,
  writeAppearance,
  type Appearance,
  type BackgroundId,
} from "@/lib/appearance";
import { cn } from "@/lib/utils";
import { Paintbrush, Upload, X } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";

const LOOKS = [
  { value: "journal", label: "Journal" },
  { value: "dark", label: "Dark field" },
  { value: "light", label: "Brightfield" },
  { value: "classic", label: "Classic" },
];

/** Shrink an uploaded picture so it fits in browser storage (about 1920 px wide, JPEG). */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("That file isn't an image the browser can open."));
      i.src = url;
    });
    const s = Math.min(1, 1920 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  show,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  show: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between text-xs text-muted-foreground">
        {label}
        <span className="tabular-nums text-foreground">{show}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[hsl(var(--primary))]" />
    </label>
  );
}

function Thumb({ id }: { id: BackgroundId }) {
  if (id === "plain") return <span className="block h-full w-full bg-background" />;
  if (id === "image") return <span className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground"><Upload size={16} /></span>;
  return <PaintedCanvas id={id} k={0.4} className="block h-full w-full" />;
}

export function AppearanceButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" className="gap-1.5 px-2 text-muted-foreground hover:text-foreground" onClick={() => setOpen(true)} aria-label="Customize appearance" title="Customize">
        <Paintbrush size={16} />
        <span className="hidden md:inline">Customize</span>
      </Button>
      {open && <AppearancePanel onClose={() => setOpen(false)} />}
    </>
  );
}

function AppearancePanel({ onClose }: { onClose: () => void }) {
  const a = useAppearance();
  const { theme, setTheme } = useTheme();
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Appearance>) => {
    const err = writeAppearance({ ...a, ...patch });
    setError(err ?? "");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const section = "flex flex-col gap-2.5";
  const heading = "text-xs font-semibold uppercase tracking-wider text-muted-foreground";

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Customize appearance">
      <button type="button" className="absolute inset-0 bg-black/30" onClick={onClose} aria-label="Close" />
      <aside className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col overflow-y-auto border-l bg-popover p-5 text-popover-foreground shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold">Customize</h2>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-7 text-sm">
          <div className={section}>
            <h3 className={heading}>Look</h3>
            <div className="grid grid-cols-2 gap-2">
              {LOOKS.map((l) => (
                <button
                  key={l.value}
                  type="button"
                  onClick={() => setTheme(l.value)}
                  aria-pressed={theme === l.value}
                  className={cn("rounded-md border px-2 py-2 text-xs font-medium", theme === l.value ? "border-foreground bg-accent" : "text-muted-foreground hover:bg-accent")}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div className={section}>
            <h3 className={heading}>Background</h3>
            <div className="grid grid-cols-2 gap-2">
              {BACKGROUNDS.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => (b.id === "image" && !a.image ? fileRef.current?.click() : set({ background: b.id, dim: b.dim }))}
                  aria-pressed={a.background === b.id}
                  title={b.hint}
                  className={cn(
                    "overflow-hidden rounded-lg border text-left transition-shadow",
                    a.background === b.id ? "ring-2 ring-foreground ring-offset-2 ring-offset-popover" : "hover:border-foreground/40",
                  )}
                >
                  <span className="block h-14 w-full overflow-hidden">
                    <Thumb id={b.id} />
                  </span>
                  <span className="block px-2 py-1.5 text-xs font-medium">{b.label}</span>
                </button>
              ))}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  set({ image: await shrinkImage(f), background: "image", dim: 0.4 });
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            />
            {a.background === "image" && (
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <Upload size={14} /> Choose a different image
              </Button>
            )}
            {a.background !== "plain" && (
              <>
                <Slider label="Fade background" value={a.dim} min={0} max={0.95} step={0.05} show={`${Math.round(a.dim * 100)}%`} onChange={(dim) => set({ dim })} />
                <Slider label="Blur background" value={a.blur} min={0} max={20} step={1} show={`${a.blur}px`} onChange={(blur) => set({ blur })} />
                <Slider label="Box opacity" value={a.cardAlpha} min={0.6} max={1} step={0.05} show={`${Math.round(a.cardAlpha * 100)}%`} onChange={(cardAlpha) => set({ cardAlpha })} />
              </>
            )}
            {theme === "dark" && BACKGROUNDS.find((b) => b.id === a.background)?.light && (
              <p className="text-xs text-muted-foreground">
                Tip: this is a bright scene, so it reads best with the{" "}
                <button type="button" className="underline hover:text-foreground" onClick={() => setTheme("light")}>
                  Brightfield
                </button>{" "}
                look.
              </p>
            )}
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          <div className={section}>
            <h3 className={heading}>Accent color</h3>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((c) => (
                <button
                  key={c.hue}
                  type="button"
                  onClick={() => set({ accent: c.hue })}
                  aria-pressed={a.accent === c.hue}
                  title={c.label}
                  aria-label={c.label}
                  className={cn("h-8 w-8 rounded-full border-2", a.accent === c.hue ? "border-foreground" : "border-transparent")}
                  style={{ background: c.hue < 0 ? "linear-gradient(135deg, hsl(var(--foreground)) 50%, hsl(var(--background)) 50%)" : `hsl(${c.hue} 85% 58%)` }}
                />
              ))}
            </div>
            <Slider
              label="Custom hue"
              value={a.accent < 0 ? 200 : a.accent}
              min={0}
              max={360}
              step={1}
              show={a.accent < 0 ? "default" : `${a.accent}°`}
              onChange={(accent) => set({ accent })}
            />
          </div>

          <div className={section}>
            <h3 className={heading}>Font</h3>
            <div className="flex flex-col gap-1">
              {FONTS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => set({ font: f.id })}
                  aria-pressed={a.font === f.id}
                  style={{ fontFamily: f.css }}
                  className={cn("rounded-md border px-3 py-2 text-left", a.font === f.id ? "border-foreground bg-accent" : "border-transparent hover:bg-accent")}
                >
                  {f.label} <span className="text-muted-foreground">· 0.1 µM, Il1O</span>
                </button>
              ))}
            </div>
            <Slider label="Text size" value={a.scale} min={0.85} max={1.3} step={0.05} show={`${Math.round(a.scale * 100)}%`} onChange={(scale) => set({ scale })} />
          </div>

          <div className={section}>
            <h3 className={heading}>Shape</h3>
            <Slider label="Corner roundness" value={a.radius} min={0} max={1.25} step={0.125} show={a.radius === 0.5 ? "look's own" : a.radius === 0 ? "square" : `${a.radius} rem`} onChange={(radius) => set({ radius })} />
          </div>

          <div className="flex items-center justify-between border-t pt-4">
            <span className="text-xs text-muted-foreground">Saved in this browser only.</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => set({ ...DEFAULT_APPEARANCE })}>
              Reset all
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
