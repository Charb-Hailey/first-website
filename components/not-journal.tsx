"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

/** Renders the live specimen only in the looks that show it, so the Journal look never runs WebGL. */
export function NotJournal({ children }: { children: React.ReactNode }) {
  const { theme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return mounted && theme !== "journal" ? <>{children}</> : null;
}
