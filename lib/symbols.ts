/** Turning plain typing into lab symbols: which text before the cursor could be a symbol instead. */

export type SymbolMatch = { start: number; end: number; symbol: string; name: string };

/** What can follow the "u" of a micro unit. Lowercase "l" and "m" are how most people type µL and µM. */
const MICRO_UNITS = new Set(["", "l", "L", "m", "M", "g", "s", "A", "V", "W", "F", "J", "N", "mo", "mol", "C", "Ci", "Mo", "Mol", "Pa", "P", "U", "in"]);

const WORDS: Record<string, [string, string]> = {
  alpha: ["α", "alpha"],
  beta: ["β", "beta"],
  gamma: ["γ", "gamma"],
  delta: ["δ", "delta"],
  Delta: ["Δ", "Delta"],
  epsilon: ["ε", "epsilon"],
  kappa: ["κ", "kappa"],
  lambda: ["λ", "lambda"],
  Omega: ["Ω", "ohm"],
  degC: ["°C", "degrees C"],
  "+-": ["±", "plus or minus"],
  "+/-": ["±", "plus or minus"],
};

/** The symbol to offer for the text just before `caret`, if any. */
export function matchSymbol(text: string, caret: number): SymbolMatch | null {
  // Mid-word typing is never a symbol.
  if (/[\p{L}\d]/u.test(text.charAt(caret))) return null;
  const before = text.slice(Math.max(0, caret - 24), caret);

  const pm = before.match(/\+\/?-$/);
  const word = before.match(/\p{L}+$/u)?.[0] ?? "";
  const hit = pm ? WORDS[pm[0]] : Object.hasOwn(WORDS, word) ? WORDS[word] : undefined;
  if (hit) return { start: caret - (pm ? pm[0] : word).length, end: caret, symbol: hit[0], name: hit[1] };

  // "u" at the start of a word: "10 u", "5uL", "ng/uL", "um".
  if (word.startsWith("u") && MICRO_UNITS.has(word.slice(1))) {
    const start = caret - word.length;
    return { start, end: start + 1, symbol: "µ", name: "micro" };
  }
  return null;
}
