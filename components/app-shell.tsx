import { AppBackground } from "@/components/appearance/app-background";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";

/** Page frame for signed-in sections: nav bar, centered content, footer. */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-stage flex min-h-screen flex-col">
      <AppBackground />
      <SiteNav />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-20 pt-10 sm:px-6 sm:pt-14 journal:max-w-6xl journal:pt-8 sm:journal:pt-10">{children}</main>
      <SiteFooter />
    </div>
  );
}
