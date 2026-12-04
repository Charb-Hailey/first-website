import { AppearanceButton } from "@/components/appearance/appearance-panel";
import { AuthButton } from "@/components/auth-button";
import { BrandMark } from "@/components/brand-mark";
import { EnvVarWarning } from "@/components/env-var-warning";
import { NavLinks, NavList } from "@/components/nav-links";
import { cn } from "@/lib/utils";
import { hasEnvVars } from "@/lib/utils";
import Link from "next/link";
import { Suspense } from "react";

/** Top bar. `overlay` lays it over the home page's cell field instead of on a solid bar. */
export function SiteNav({ overlay = false }: { overlay?: boolean }) {
  return (
    <nav
      className={cn(
        "z-30 w-full",
        overlay
          ? "absolute inset-x-0 top-0"
          : "nav-bar sticky top-0 border-b",
      )}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 px-4 sm:h-14 sm:flex-nowrap sm:px-6">
        <Link href="/" className="flex h-14 shrink-0 items-center gap-2.5 rounded-md text-[15px] font-bold tracking-[-0.01em]">
          <BrandMark />
          <span className="hidden sm:inline">Lab Notebook</span>
        </Link>
        {/* On phones the section links get their own scrollable row under the brand and account. */}
        <div className="order-last -mx-1 w-[calc(100%+0.5rem)] min-w-0 overflow-x-auto pb-2 [scrollbar-width:none] sm:order-none sm:mx-0 sm:flex sm:w-auto sm:flex-1 sm:justify-center sm:pb-0">
          <Suspense fallback={<NavList />}>
            <NavLinks />
          </Suspense>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1 text-sm sm:ml-0">
          <AppearanceButton />
          {!hasEnvVars ? (
            <EnvVarWarning />
          ) : (
            <Suspense>
              <AuthButton />
            </Suspense>
          )}
        </div>
      </div>
    </nav>
  );
}
