import { SiteNav } from "@/components/site-nav";
import { ThemeSwitcher } from "@/components/theme-switcher";

/** Page frame for signed-in sections: nav bar, centered content, footer. */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen flex flex-col items-center">
      <SiteNav />
      <div className="flex-1 w-full max-w-4xl p-5 py-10">{children}</div>
      <footer className="w-full flex items-center justify-center border-t text-xs gap-8 py-8">
        <ThemeSwitcher />
      </footer>
    </main>
  );
}
