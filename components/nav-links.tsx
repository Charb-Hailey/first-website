"use client";

import { cn } from "@/lib/utils";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/notebook", label: "Notebook" },
  { href: "/ideas", label: "Ideas" },
  { href: "/protocols", label: "Protocols" },
  { href: "/calendar", label: "Calendar" },
  { href: "/calculators", label: "Calculators" },
  { href: "/friends", label: "Friends" },
];

/** Links with the current section lit. Reads the URL, so it renders inside <Suspense>. */
export function NavLinks() {
  return <NavList pathname={usePathname()} />;
}

/** Same links with nothing lit: the prerendered fallback until the URL is known. */
export function NavList({ pathname = "" }: { pathname?: string }) {
  return (
    <ul className="nav-places flex w-max items-center gap-0.5 rounded-full p-1">
      {LINKS.map(({ href, label }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "nav-place block rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-[color,background-color,box-shadow] duration-200",
                active ? "text-background" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
