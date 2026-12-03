import { Hero } from "@/components/hero";
import { SiteNav } from "@/components/site-nav";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen flex flex-col items-center">
      <SiteNav />
      <div className="flex-1 flex flex-col items-center gap-10 max-w-5xl p-5 py-20">
        <Hero />
        <Button asChild size="lg">
          <Link href="/notebook">Open my notebook</Link>
        </Button>
      </div>
      <footer className="w-full flex items-center justify-center border-t text-xs gap-8 py-8">
        <ThemeSwitcher />
      </footer>
    </main>
  );
}
