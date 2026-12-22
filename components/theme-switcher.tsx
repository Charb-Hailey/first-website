"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

const LOOKS = [
  { value: "journal", label: "Journal", hint: "Black ink on white, like a printed paper" },
  { value: "dark", label: "Dark field", hint: "Fluorescence on black" },
  { value: "light", label: "Brightfield", hint: "Light background, stain colors" },
  { value: "classic", label: "Classic", hint: "The original look" },
];

/** Little swatch that previews each look: its background with its three data colors. */
function Swatch({ look }: { look: string }) {
  return (
    <span className={`${look} inline-flex h-4 w-7 shrink-0 items-center justify-center gap-[2px] rounded-sm border bg-background`}>
      <span className="size-1.5 rounded-full bg-data-1" />
      <span className="size-1.5 rounded-full bg-data-2" />
      <span className="size-1.5 rounded-full bg-data-3" />
    </span>
  );
}

const ThemeSwitcher = () => {
  const [mounted, setMounted] = useState(false);
  const { theme, setTheme } = useTheme();

  // useEffect only runs on the client, so now we can safely show the UI
  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="h-8 w-32" aria-hidden="true" />;
  }

  const current = LOOKS.find((l) => l.value === theme) ?? LOOKS[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-2 text-muted-foreground hover:text-foreground">
          <Swatch look={current.value} />
          {current.label}
          <ChevronDown className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64" align="end">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Look</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={current.value} onValueChange={(v) => setTheme(v)}>
          {LOOKS.map((l) => (
            <DropdownMenuRadioItem key={l.value} value={l.value} className="gap-3 py-2">
              <Swatch look={l.value} />
              <span className="flex flex-col">
                <span>{l.label}</span>
                <span className="text-xs text-muted-foreground">{l.hint}</span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export { ThemeSwitcher };
