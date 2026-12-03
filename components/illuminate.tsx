"use client";

import { cn } from "@/lib/utils";
import { useRef } from "react";

/** Wraps a list or panel so a soft excitation light follows the pointer across it. */
export function Illuminate({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={cn("illuminate", className)}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el || e.pointerType === "touch") return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
        el.style.setProperty("--illum", "1");
      }}
      onPointerLeave={() => ref.current?.style.setProperty("--illum", "0")}
    >
      {children}
    </div>
  );
}
