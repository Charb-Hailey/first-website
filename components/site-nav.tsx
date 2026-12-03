import { AuthButton } from "@/components/auth-button";
import { EnvVarWarning } from "@/components/env-var-warning";
import { hasEnvVars } from "@/lib/utils";
import Link from "next/link";
import { Suspense } from "react";

export function SiteNav() {
  return (
    <nav className="w-full flex justify-center border-b border-b-foreground/10 h-16">
      <div className="w-full max-w-5xl flex justify-between items-center p-3 px-5 text-sm">
        <div className="flex flex-wrap gap-x-4 gap-y-1 sm:gap-x-6 items-center">
          <Link href="/" className="font-semibold hidden sm:inline">
            Lab Notebook
          </Link>
          <Link href="/notebook" className="text-foreground/70 hover:text-foreground">
            Notebook
          </Link>
          <Link href="/ideas" className="text-foreground/70 hover:text-foreground">
            Ideas
          </Link>
          <Link href="/protocols" className="text-foreground/70 hover:text-foreground">
            Protocols
          </Link>
          <Link href="/calendar" className="text-foreground/70 hover:text-foreground">
            Calendar
          </Link>
          <Link href="/friends" className="text-foreground/70 hover:text-foreground">
            Friends
          </Link>
        </div>
        {!hasEnvVars ? (
          <EnvVarWarning />
        ) : (
          <Suspense>
            <AuthButton />
          </Suspense>
        )}
      </div>
    </nav>
  );
}
