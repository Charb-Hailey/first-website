"use client";

import { matchSymbol, type SymbolMatch } from "@/lib/symbols";
import { useCallback, useEffect, useRef, useState } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement;
type Offer = SymbolMatch & { x: number; y: number };

const TEXT_TYPES = new Set(["text", "search", ""]);

function textField(t: EventTarget | null): Field | null {
  if (t instanceof HTMLTextAreaElement) return t.readOnly ? null : t;
  if (!(t instanceof HTMLInputElement) || t.readOnly) return null;
  // Usernames are plain letters, so there is nothing to offer there.
  return TEXT_TYPES.has(t.type) && t.name !== "username" && !t.dataset.plain ? t : null;
}

const COPIED = [
  "boxSizing", "width", "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textTransform", "textIndent", "wordSpacing", "tabSize",
  "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "textAlign",
] as const;

/** Where a character sits on screen: lay the same text out in a hidden copy of the field. */
function caretPoint(el: Field, index: number) {
  const cs = getComputedStyle(el);
  const copy = document.createElement("div");
  for (const p of COPIED) copy.style[p] = cs[p];
  copy.style.position = "absolute";
  copy.style.visibility = "hidden";
  copy.style.left = "0";
  copy.style.top = "0";
  copy.style.borderStyle = "solid";
  copy.style.whiteSpace = el instanceof HTMLTextAreaElement ? "pre-wrap" : "pre";
  copy.style.overflowWrap = "break-word";
  copy.textContent = el.value.slice(0, index);
  const mark = document.createElement("span");
  mark.textContent = el.value.slice(index, index + 1) || ".";
  copy.appendChild(mark);
  document.body.appendChild(copy);
  const box = el.getBoundingClientRect();
  const lineH = mark.offsetHeight;
  const x = box.left + mark.offsetLeft - el.scrollLeft;
  // Single-line inputs center their text, so hang the hint off the field itself.
  const y = el instanceof HTMLTextAreaElement ? box.top + mark.offsetTop + lineH - el.scrollTop : box.bottom;
  copy.remove();
  return { x: Math.max(8, Math.min(x, window.innerWidth - 190)), y: y + 48 > window.innerHeight ? y - lineH - 46 : y + 4 };
}

/**
 * Offers a scientific symbol while typing in any text field: "u" gives µ, "alpha" gives α, "+-" gives ±.
 * Tab (or a click) accepts it; anything else, and it goes away.
 */
export function SymbolSuggest() {
  const [offer, setOffer] = useState<Offer | null>(null);
  const live = useRef<{ el: Field; match: SymbolMatch } | null>(null);

  const close = useCallback(() => {
    live.current = null;
    setOffer(null);
  }, []);

  const accept = useCallback(() => {
    const now = live.current;
    close();
    if (!now) return;
    const { el, match } = now;
    const caret = el.selectionStart ?? match.end;
    el.focus();
    el.setSelectionRange(match.start, match.end);
    // execCommand keeps undo working and tells React about the change.
    if (!document.execCommand("insertText", false, match.symbol)) {
      el.setRangeText(match.symbol, match.start, match.end, "end");
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText" }));
    }
    const after = caret + match.symbol.length - (match.end - match.start);
    el.setSelectionRange(after, after);
  }, [close]);

  useEffect(() => {
    let accepting = false;
    const onInput = (e: Event) => {
      const el = textField(e.target);
      const typed = e instanceof InputEvent && e.inputType === "insertText" && !e.isComposing;
      if (accepting || !el || !typed || el.selectionStart === null) return close();
      const match = matchSymbol(el.value, el.selectionStart);
      if (!match) return close();
      live.current = { el, match };
      setOffer({ ...match, ...caretPoint(el, match.start) });
    };
    // Capture phase: runs before a table cell or editor sees the key.
    const onKey = (e: KeyboardEvent) => {
      if (!live.current || e.target !== live.current.el) return;
      if (e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        accepting = true;
        accept();
        accepting = false;
      } else if (e.key === "Escape") {
        e.stopPropagation();
        close();
      } else if (e.key.startsWith("Arrow") || e.key === "Home" || e.key === "End") close();
    };
    const onAway = (e: Event) => {
      if (live.current && !(e.target instanceof Element && e.target.closest("[data-symbol-offer]"))) close();
    };
    document.addEventListener("input", onInput);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onAway, true);
    document.addEventListener("focusout", onAway);
    window.addEventListener("scroll", onAway, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("input", onInput);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onAway, true);
      document.removeEventListener("focusout", onAway);
      window.removeEventListener("scroll", onAway, true);
      window.removeEventListener("resize", close);
    };
  }, [accept, close]);

  return (
    <>
      <span className="sr-only" aria-live="polite">
        {offer ? `Press Tab for ${offer.name}` : ""}
      </span>
      {offer && (
        <button
          type="button"
          tabIndex={-1}
          data-symbol-offer
          // Keep the cursor in the text field.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={accept}
          style={{ left: offer.x, top: offer.y }}
          className="fixed z-[60] flex min-h-9 items-center gap-2 rounded-md border border-foreground/40 bg-popover px-2.5 text-sm text-popover-foreground hover:bg-accent"
        >
          <span className="text-lg leading-none">{offer.symbol}</span>
          <span className="text-muted-foreground">{offer.name}</span>
          <kbd className="rounded-sm border px-1.5 py-0.5 text-xs">Tab</kbd>
        </button>
      )}
    </>
  );
}
