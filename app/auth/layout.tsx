import { BrandMark } from "@/components/brand-mark";
import { NotJournal } from "@/components/not-journal";
import { SpecimenCanvas, SpecimenProvider } from "@/components/specimen";
import Link from "next/link";

/** Sign-in, sign-up and password pages: the specimen on one side, the form on the other. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r lg:block">
        <NotJournal>
        <SpecimenProvider>
          <SpecimenCanvas className="absolute inset-0 h-full w-full" />
        </SpecimenProvider>
        </NotJournal>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 journal:hidden [background:linear-gradient(to_bottom,hsl(var(--background)/0.75)_0%,transparent_22%,transparent_70%,hsl(var(--background)/0.85)_100%)]"
        />
        <Link href="/" className="absolute left-8 top-7 flex items-center gap-2.5 rounded-md text-[15px] font-bold journal:font-serif journal:text-3xl journal:font-semibold">
          <BrandMark className="journal:hidden" />
          Lab Notebook
        </Link>
        <p className="absolute bottom-8 left-8 max-w-[34ch] text-sm leading-relaxed text-muted-foreground journal:bottom-auto journal:top-1/3 journal:font-serif journal:text-3xl journal:leading-snug journal:text-foreground">
          Notes, data, analysis and figures for every experiment, in one place.
        </p>
      </div>
      <div className="relative">
        <Link
          href="/"
          className="absolute left-6 top-6 flex items-center gap-2.5 rounded-md text-[15px] font-bold journal:font-serif journal:text-3xl journal:font-semibold lg:hidden"
        >
          <BrandMark className="journal:hidden" />
          Lab Notebook
        </Link>
        {children}
      </div>
    </div>
  );
}
