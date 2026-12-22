"use client";

import { Button } from "@/components/ui/button";
import type { BlotPlan } from "@/lib/blots";
import { useMemo, useRef } from "react";

/** Standard prestained ladder (kDa), like Bio-Rad Precision Plus. */
const LADDER = [250, 150, 100, 75, 50, 37, 25, 20, 15, 10];

const LANE_W = 34;
const STRIP_H = 46;
const STRIP_GAP = 14;
const LEFT = 44; // kDa labels
const FONT = 11;

type Strip = { target: string; kda: number | null; marks: { kda: number; y: number }[] };

/** Where a size sits in a strip: the strip shows ~0.6×–1.7× the target size on a log scale. */
function stripMarks(kda: number | null): Strip["marks"] {
  if (!kda) return [];
  const lo = Math.log10(kda / 1.7);
  const hi = Math.log10(kda * 1.7);
  return LADDER.filter((m) => Math.log10(m) > lo && Math.log10(m) < hi).map((m) => ({
    kda: m,
    // Rounded so the server and the browser render identical numbers.
    y: Math.round((STRIP_H / 2 + ((Math.log10(kda) - Math.log10(m)) / (hi - lo)) * STRIP_H) * 100) / 100,
  }));
}

/**
 * A drawn western: lane labels, replicate-group brackets and one membrane strip per antibody,
 * with bands where the plan expects them. Band darkness follows the protein loaded in each lane.
 */
export function BlotSchematic({ plan, name }: { plan: BlotPlan; name: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const lanes = plan.lanes;
  const strips: Strip[] = plan.antibodies
    .filter((a) => a.target.trim())
    .map((a) => ({ target: a.target.trim(), kda: a.kda, marks: stripMarks(a.kda) }));
  const ready = strips.length > 0 && lanes.some((l) => !l.ladder && l.sample.trim());

  const geo = useMemo(() => {
    const labels = lanes.map((l, i) => (l.ladder ? "Ladder" : l.sample.trim() || `Lane ${i + 1}`));
    const longest = Math.max(...labels.map((s) => s.length), 4);
    const labelH = Math.min(140, longest * 6.2 * 0.72 + 14);
    // Replicate groups: runs of neighbouring lanes with the same group name.
    const groups: { name: string; from: number; to: number }[] = [];
    lanes.forEach((l, i) => {
      const g = l.ladder ? "" : l.group.trim();
      const last = groups.at(-1);
      if (g && last && last.name === g && last.to === i - 1) last.to = i;
      else if (g) groups.push({ name: g, from: i, to: i });
    });
    const groupH = groups.length ? 26 : 0;
    const top = labelH + groupH + 8;
    const longestTarget = Math.max(...strips.map((s) => s.target.length + (s.kda ? 8 : 0)), 6);
    // At least wide enough for the caption under the strips.
    const width = Math.max(LEFT + lanes.length * LANE_W + 14 + longestTarget * 6.6 + 8, LEFT + 340);
    const loads = lanes.map((l) => (l.ladder ? 0 : (l.load ?? plan.loadUg) || 0));
    const maxLoad = Math.max(...loads, 1);
    const height = top + strips.length * (STRIP_H + STRIP_GAP) + 22;
    return { labels, labelH, groups, groupH, top, width, height, loads, maxLoad };
  }, [lanes, strips, plan.loadUg]);

  if (!ready) {
    return (
      <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
        Name your samples and antibody targets below, and a drawing of the expected blot appears here.
      </p>
    );
  }

  const { labels, groups, groupH, top, width, height, loads, maxLoad } = geo;
  const laneX = (i: number) => LEFT + i * LANE_W;
  const membraneW = lanes.length * LANE_W;

  function svgText() {
    const svg = svgRef.current!.cloneNode(true) as SVGSVGElement;
    svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    svg.style.color = "#111";
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("width", "100%");
    bg.setAttribute("height", "100%");
    bg.setAttribute("fill", "#fff");
    svg.insertBefore(bg, svg.firstChild);
    return new XMLSerializer().serializeToString(svg);
  }
  const file = (name.replace(/[^\w\- ]+/g, "").trim() || "western") + " schematic";
  function save(blob: Blob, ext: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${file}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function png() {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText())}`;
    await img.decode();
    const k = 3;
    const c = document.createElement("canvas");
    c.width = width * k;
    c.height = height * k;
    const ctx = c.getContext("2d")!;
    ctx.scale(k, k);
    ctx.drawImage(img, 0, 0, width, height);
    c.toBlob((b) => b && save(b, "png"), "image/png");
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg border bg-white/95 p-3 dark:bg-white/90">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          width={Math.round(width * 1.35)}
          className="h-auto max-w-full"
          style={{ color: "#111", fontFamily: "system-ui, sans-serif" }}
          role="img"
          aria-label={`Expected western blot: ${strips.map((s) => s.target).join(", ")}`}
        >
          <defs>
            <linearGradient id="membrane" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f7f8fa" />
              <stop offset="1" stopColor="#e8ebef" />
            </linearGradient>
            <filter id="band-soft" x="-20%" y="-80%" width="140%" height="260%">
              <feGaussianBlur stdDeviation="1.1 0.9" />
            </filter>
          </defs>

          {/* Lane labels, angled like a journal figure */}
          {labels.map((label, i) => (
            <text
              key={i}
              transform={`translate(${laneX(i) + LANE_W / 2 + 3} ${geo.labelH}) rotate(-45)`}
              fontSize={FONT}
              fill="currentColor"
              fontStyle={lanes[i].ladder ? "italic" : undefined}
              opacity={lanes[i].ladder ? 0.6 : 1}
            >
              {label}
            </text>
          ))}

          {/* Replicate group brackets */}
          {groups.map((g) => {
            const x0 = laneX(g.from) + 4;
            const x1 = laneX(g.to) + LANE_W - 4;
            const y = geo.labelH + groupH - 6;
            return (
              <g key={`${g.name}-${g.from}`}>
                <path d={`M ${x0} ${y + 4} V ${y} H ${x1} V ${y + 4}`} fill="none" stroke="currentColor" strokeWidth={1.2} />
                <text x={(x0 + x1) / 2} y={y - 5} textAnchor="middle" fontSize={FONT} fontWeight={600} fill="currentColor">
                  {g.name}
                </text>
              </g>
            );
          })}

          {/* One strip per antibody */}
          {strips.map((s, si) => {
            const y0 = top + si * (STRIP_H + STRIP_GAP);
            const bandY = y0 + STRIP_H / 2;
            return (
              <g key={`${s.target}-${si}`}>
                <rect x={LEFT} y={y0} width={membraneW} height={STRIP_H} rx={3} fill="url(#membrane)" stroke="#c9ced6" />
                {lanes.map((l, i) => {
                  const cx = laneX(i) + LANE_W / 2;
                  if (l.ladder) {
                    return s.marks.map((m) => (
                      <rect key={`${i}-${m.kda}`} x={cx - LANE_W * 0.36} y={y0 + m.y - 1.6} width={LANE_W * 0.72} height={3.2} rx={1.6} fill="#3b5bdb" opacity={0.75} />
                    ));
                  }
                  if (!l.sample.trim()) return null;
                  const amt = 0.35 + 0.65 * (loads[i] / maxLoad);
                  return (
                    <g key={i} filter="url(#band-soft)">
                      <rect x={cx - LANE_W * 0.38} y={bandY - 3.6} width={LANE_W * 0.76} height={7.2} rx={3.6} fill="#15171b" opacity={amt} />
                      {/* a faint "smile" under each band, as real gels have */}
                      <path d={`M ${cx - LANE_W * 0.34} ${bandY + 3} Q ${cx} ${bandY + 5.5} ${cx + LANE_W * 0.34} ${bandY + 3}`} stroke="#15171b" strokeOpacity={amt * 0.35} strokeWidth={1.5} fill="none" />
                    </g>
                  );
                })}
                {/* kDa marks on the left */}
                {s.marks.map((m) => (
                  <g key={m.kda}>
                    <line x1={LEFT - 6} x2={LEFT} y1={y0 + m.y} y2={y0 + m.y} stroke="currentColor" />
                    <text x={LEFT - 9} y={y0 + m.y + 3.5} textAnchor="end" fontSize={FONT - 1} fill="currentColor">
                      {m.kda}
                    </text>
                  </g>
                ))}
                {/* Target on the right */}
                <text x={LEFT + membraneW + 10} y={bandY + 4} fontSize={FONT + 1} fontWeight={600} fill="currentColor">
                  {s.target}
                  {s.kda ? (
                    <tspan fontWeight={400} opacity={0.6}>
                      {" "}
                      {s.kda} kDa
                    </tspan>
                  ) : null}
                </text>
              </g>
            );
          })}
          {strips.some((s) => s.marks.length) && (
            <text x={LEFT - 9} y={top - 4} textAnchor="end" fontSize={FONT - 1} fill="currentColor" opacity={0.6}>
              kDa
            </text>
          )}
          <text x={LEFT} y={height - 6} fontSize={FONT - 1} fill="currentColor" opacity={0.55}>
            Expected pattern from the plan · band darkness follows µg loaded
          </text>
        </svg>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => save(new Blob([svgText()], { type: "image/svg+xml" }), "svg")}>
          Download SVG
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={png}>
          Download PNG
        </Button>
      </div>
    </div>
  );
}
