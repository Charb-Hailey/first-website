// Statistical tests for column (grouped) data. Pure functions, no dependencies.
//
// Distributions use the regularized incomplete beta and gamma functions
// (continued-fraction / series methods, Numerical Recipes ch. 6).

// ---------- special functions ----------

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905,
  -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  x -= 1;
  let a = 0.99999999999980993;
  const t = x + 7.5;
  for (let i = 0; i < 8; i++) a += LANCZOS[i] / (x + i + 1);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function betaContinuedFraction(a: number, b: number, x: number) {
  const EPS = 3e-16;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 1000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2)
    ? (bt * betaContinuedFraction(a, b, x)) / a
    : 1 - (bt * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Regularized upper incomplete gamma Q(a, x). */
export function upperGamma(a: number, x: number): number {
  if (x <= 0) return 1;
  const gln = logGamma(a);
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 1000; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 3e-16) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - gln);
  }
  const FPMIN = 1e-300;
  let b = x + 1 - a;
  let c = 1 / FPMIN;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-16) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

/** Two-sided p-value for a t statistic. */
export function tTwoSidedP(t: number, df: number) {
  if (!Number.isFinite(t)) return 0;
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

/** Upper-tail p-value for an F statistic. */
export function fUpperP(f: number, df1: number, df2: number) {
  if (!Number.isFinite(f)) return 0;
  if (f <= 0) return 1;
  return incompleteBeta(df2 / (df2 + df1 * f), df2 / 2, df1 / 2);
}

/** Upper-tail p-value for a chi-square statistic. */
export function chiSquareUpperP(x: number, df: number) {
  return upperGamma(df / 2, x / 2);
}

/** Two-sided p-value for a standard normal z. */
export function normalTwoSidedP(z: number) {
  return upperGamma(0.5, (z * z) / 2);
}

// ---------- helpers ----------

function mean(xs: number[]) {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
function variance(xs: number[]) {
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);
}

/** Average ranks (1-based) with ties sharing the mean rank, plus the tie correction Σ(t³ − t). */
function rankAll(values: number[]) {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const ranks = new Array<number>(values.length);
  let tieSum = 0;
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    const r = (i + j + 2) / 2;
    for (let k = i; k <= j; k++) ranks[order[k][1]] = r;
    const t = j - i + 1;
    if (t > 1) tieSum += t ** 3 - t;
    i = j + 1;
  }
  return { ranks, tieSum };
}

/** Holm–Šidák step-down adjustment. */
export function holmSidak(ps: number[]) {
  const m = ps.length;
  const idx = ps.map((p, i) => [p, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(m);
  let running = 0;
  idx.forEach(([p, i], k) => {
    const adj = 1 - Math.pow(1 - p, m - k);
    running = Math.max(running, adj);
    out[i] = Math.min(1, running);
  });
  return out;
}

/** Bonferroni adjustment. */
export function bonferroni(ps: number[]) {
  return ps.map((p) => Math.min(1, p * ps.length));
}

// ---------- tests ----------

export type TwoGroupTest = "welch" | "student" | "paired" | "mannwhitney";
export type MultiGroupTest = "anova" | "kruskal";
export type StatsTest = "auto" | TwoGroupTest | MultiGroupTest | "none";
export type CompareMode = "all" | "control";

export const TEST_LABEL: Record<Exclude<StatsTest, "auto">, string> = {
  welch: "Unpaired t-test (Welch's, unequal variances)",
  student: "Unpaired t-test (equal variances)",
  paired: "Paired t-test",
  mannwhitney: "Mann–Whitney test (nonparametric)",
  anova: "One-way ANOVA + Holm–Šidák comparisons",
  kruskal: "Kruskal–Wallis + Dunn's comparisons (nonparametric)",
  none: "No test",
};

export type Comparison = {
  a: number; // column index
  b: number;
  diff: number; // mean(b) - mean(a), or median-free rank difference for nonparametric
  p: number; // adjusted where applicable
  stars: string;
};

export type StatsResult =
  | { ok: false; message: string }
  | {
      ok: true;
      test: Exclude<StatsTest, "auto" | "none">;
      summary: string; // e.g. "t(6.2) = 4.31, p = 0.0047"
      p: number;
      comparisons: Comparison[];
      sentence: string; // for the Methods section
    };

export function stars(p: number) {
  if (p < 0.0001) return "****";
  if (p < 0.001) return "***";
  if (p < 0.01) return "**";
  if (p < 0.05) return "*";
  return "ns";
}

export function formatP(p: number) {
  if (p < 0.0001) return "p < 0.0001";
  if (p >= 0.9999) return "p > 0.9999";
  return `p = ${p < 0.001 ? p.toFixed(4) : p.toFixed(p < 0.01 ? 4 : 3)}`;
}

function fmt(x: number, digits = 3) {
  return Number(x.toPrecision(digits)).toString();
}

function fmtDf(df: number) {
  return Number.isInteger(df) ? String(df) : df.toFixed(1);
}

export function resolveTest(test: StatsTest, groups: number): Exclude<StatsTest, "auto"> {
  if (test === "auto") return groups === 2 ? "welch" : groups > 2 ? "anova" : "none";
  const isTwo = test === "welch" || test === "student" || test === "paired" || test === "mannwhitney";
  if (groups === 2 && !isTwo && test !== "none") return "welch";
  if (groups > 2 && isTwo) return "anova";
  return test;
}

/** Mann–Whitney exact two-sided p (no ties, small samples) by counting U's distribution. */
function mannWhitneyExact(u: number, n1: number, n2: number) {
  const maxU = n1 * n2;
  // f(i, j) distribution for i from group1, j from group2 via recurrence f(i,j,u)=f(i-1,j,u-j)+f(i,j-1,u)
  const table: number[][][] = [];
  for (let i = 0; i <= n1; i++) {
    table[i] = [];
    for (let j = 0; j <= n2; j++) {
      const arr = new Array<number>(i * j + 1).fill(0);
      if (i === 0 || j === 0) arr[0] = 1;
      else {
        const a = table[i - 1][j];
        const b = table[i][j - 1];
        for (let k = 0; k < arr.length; k++) arr[k] = (k - j >= 0 && k - j < a.length ? a[k - j] : 0) + (k < b.length ? b[k] : 0);
      }
      table[i][j] = arr;
    }
  }
  const dist = table[n1][n2];
  const total = dist.reduce((s, x) => s + x, 0);
  const lo = Math.min(u, maxU - u);
  let tail = 0;
  for (let k = 0; k <= lo; k++) tail += dist[k];
  return Math.min(1, (2 * tail) / total);
}

export function runStats(
  columns: { name: string; values: (number | null)[] }[],
  test: StatsTest,
  compare: CompareMode,
): StatsResult {
  const groups = columns.map((c) => c.values.filter((v): v is number => v !== null));
  const named = columns.filter((_, i) => groups[i].length > 0);
  const used = groups.map((g, i) => ({ g, i })).filter((x) => x.g.length > 0);
  const k = used.length;
  if (k < 2) return { ok: false, message: "Enter data in at least two columns to run a test." };

  const chosen = resolveTest(test, k);
  if (chosen === "none") return { ok: false, message: "No test selected." };
  const names = named.map((c) => c.name);

  // ---- two groups ----
  if (chosen === "welch" || chosen === "student" || chosen === "paired" || chosen === "mannwhitney") {
    const [A, B] = used;
    const a = A.g;
    const b = B.g;
    if (chosen === "paired") {
      const pairs = columns[A.i].values
        .map((v, r) => [v, columns[B.i].values[r]] as const)
        .filter((p): p is readonly [number, number] => p[0] !== null && p[1] !== null);
      if (pairs.length < 2) return { ok: false, message: "A paired test needs at least 2 rows with values in both columns." };
      const d = pairs.map(([x, y]) => y - x);
      const n = d.length;
      const sd = Math.sqrt(variance(d));
      const t = sd === 0 ? (mean(d) === 0 ? 0 : Infinity) : mean(d) / (sd / Math.sqrt(n));
      const df = n - 1;
      const p = tTwoSidedP(Math.abs(t), df);
      return {
        ok: true,
        test: chosen,
        p,
        summary: `t(${df}) = ${fmt(Math.abs(t))}, ${formatP(p)}`,
        comparisons: [{ a: A.i, b: B.i, diff: mean(d), p, stars: stars(p) }],
        sentence: `${names[0]} and ${names[1]} were compared using a two-tailed paired t-test (t(${df}) = ${fmt(Math.abs(t))}, ${formatP(p)}, n = ${n} pairs).`,
      };
    }
    if (a.length < 2 || b.length < 2) return { ok: false, message: "Each group needs at least 2 values." };

    if (chosen === "mannwhitney") {
      const n1 = a.length;
      const n2 = b.length;
      const { ranks, tieSum } = rankAll([...a, ...b]);
      const r1 = ranks.slice(0, n1).reduce((s, r) => s + r, 0);
      const u1 = r1 - (n1 * (n1 + 1)) / 2;
      const u = Math.min(u1, n1 * n2 - u1);
      const N = n1 + n2;
      let p: number;
      let how: string;
      if (tieSum === 0 && n1 * n2 <= 400) {
        p = mannWhitneyExact(u, n1, n2);
        how = "exact";
      } else {
        const mu = (n1 * n2) / 2;
        const sigma = Math.sqrt(((n1 * n2) / 12) * (N + 1 - tieSum / (N * (N - 1))));
        const z = sigma === 0 ? 0 : Math.max(0, Math.abs(u1 - mu) - 0.5) / sigma;
        p = normalTwoSidedP(z);
        how = "normal approximation";
      }
      return {
        ok: true,
        test: chosen,
        p,
        summary: `U = ${fmt(u)}, ${formatP(p)} (${how})`,
        comparisons: [{ a: A.i, b: B.i, diff: mean(b) - mean(a), p, stars: stars(p) }],
        sentence: `${names[0]} and ${names[1]} were compared using a two-tailed Mann–Whitney test (U = ${fmt(u)}, ${formatP(p)}; n = ${n1} and ${n2}).`,
      };
    }

    const n1 = a.length;
    const n2 = b.length;
    const v1 = variance(a);
    const v2 = variance(b);
    const diff = mean(b) - mean(a);
    let t: number;
    let df: number;
    if (chosen === "welch") {
      const se2 = v1 / n1 + v2 / n2;
      t = se2 === 0 ? (diff === 0 ? 0 : Infinity) : diff / Math.sqrt(se2);
      df = se2 === 0 ? n1 + n2 - 2 : se2 ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1));
    } else {
      df = n1 + n2 - 2;
      const sp2 = ((n1 - 1) * v1 + (n2 - 1) * v2) / df;
      const se = Math.sqrt(sp2 * (1 / n1 + 1 / n2));
      t = se === 0 ? (diff === 0 ? 0 : Infinity) : diff / se;
    }
    const p = tTwoSidedP(Math.abs(t), df);
    const label = chosen === "welch" ? "an unpaired two-tailed t-test with Welch's correction" : "an unpaired two-tailed t-test";
    return {
      ok: true,
      test: chosen,
      p,
      summary: `t(${fmtDf(df)}) = ${fmt(Math.abs(t))}, ${formatP(p)}`,
      comparisons: [{ a: A.i, b: B.i, diff, p, stars: stars(p) }],
      sentence: `${names[0]} and ${names[1]} were compared using ${label} (t(${fmtDf(df)}) = ${fmt(Math.abs(t))}, ${formatP(p)}; n = ${n1} and ${n2}).`,
    };
  }

  // ---- three or more groups ----
  if (used.some((x) => x.g.length < 2)) return { ok: false, message: "Each group needs at least 2 values." };
  const pairsToCompare: [number, number][] = [];
  for (let x = 0; x < k; x++)
    for (let y = x + 1; y < k; y++) if (compare === "all" || x === 0) pairsToCompare.push([x, y]);
  const compareText = compare === "all" ? "all pairs of groups" : `each group with ${names[0]}`;

  if (chosen === "anova") {
    const all = used.flatMap((x) => x.g);
    const N = all.length;
    const grand = mean(all);
    const ssb = used.reduce((s, x) => s + x.g.length * (mean(x.g) - grand) ** 2, 0);
    const ssw = used.reduce((s, x) => s + x.g.reduce((q, v) => q + (v - mean(x.g)) ** 2, 0), 0);
    const df1 = k - 1;
    const df2 = N - k;
    const mse = ssw / df2;
    const F = mse === 0 ? (ssb === 0 ? 0 : Infinity) : ssb / df1 / mse;
    const p = fUpperP(F, df1, df2);

    const raw = pairsToCompare.map(([x, y]) => {
      const gx = used[x].g;
      const gy = used[y].g;
      const se = Math.sqrt(mse * (1 / gx.length + 1 / gy.length));
      const t = se === 0 ? (mean(gy) === mean(gx) ? 0 : Infinity) : (mean(gy) - mean(gx)) / se;
      return tTwoSidedP(Math.abs(t), df2);
    });
    const adj = holmSidak(raw);
    return {
      ok: true,
      test: chosen,
      p,
      summary: `F(${df1}, ${df2}) = ${fmt(F)}, ${formatP(p)}`,
      comparisons: pairsToCompare.map(([x, y], i) => ({
        a: used[x].i,
        b: used[y].i,
        diff: mean(used[y].g) - mean(used[x].g),
        p: adj[i],
        stars: stars(adj[i]),
      })),
      sentence: `Groups were compared by one-way ANOVA (F(${df1}, ${df2}) = ${fmt(F)}, ${formatP(p)}), followed by Holm–Šidák multiple comparisons of ${compareText}.`,
    };
  }

  // Kruskal–Wallis + Dunn's (Bonferroni-adjusted)
  const all = used.flatMap((x) => x.g);
  const N = all.length;
  const { ranks, tieSum } = rankAll(all);
  let offset = 0;
  const meanRanks = used.map((x) => {
    const r = ranks.slice(offset, offset + x.g.length);
    offset += x.g.length;
    return mean(r);
  });
  let H = (12 / (N * (N + 1))) * used.reduce((s, x, i) => s + x.g.length * meanRanks[i] ** 2, 0) - 3 * (N + 1);
  const correction = 1 - tieSum / (N ** 3 - N);
  if (correction > 0) H /= correction;
  const df = k - 1;
  const p = chiSquareUpperP(H, df);
  const varBase = (N * (N + 1)) / 12 - tieSum / (12 * (N - 1));
  const raw = pairsToCompare.map(([x, y]) => {
    const se = Math.sqrt(varBase * (1 / used[x].g.length + 1 / used[y].g.length));
    const z = se === 0 ? 0 : (meanRanks[y] - meanRanks[x]) / se;
    return normalTwoSidedP(z);
  });
  const adj = bonferroni(raw);
  return {
    ok: true,
    test: chosen,
    p,
    summary: `H(${df}) = ${fmt(H)}, ${formatP(p)}`,
    comparisons: pairsToCompare.map(([x, y], i) => ({
      a: used[x].i,
      b: used[y].i,
      diff: meanRanks[y] - meanRanks[x],
      p: adj[i],
      stars: stars(adj[i]),
    })),
    sentence: `Groups were compared by the Kruskal–Wallis test (H(${df}) = ${fmt(H)}, ${formatP(p)}), followed by Dunn's multiple comparisons of ${compareText}.`,
  };
}
