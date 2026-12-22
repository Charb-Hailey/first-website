import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Caveat, Geist, Lora, Nunito, Source_Sans_3, Source_Serif_4 } from "next/font/google";
import { APPEARANCE_SCRIPT } from "@/lib/appearance";
import { SymbolSuggest } from "@/components/symbol-suggest";
import { ThemeProvider } from "next-themes";
import "./globals.css";

const defaultUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(defaultUrl),
  title: "Lab Notebook",
  description: "Notes, data, analysis and figures for every experiment, in one place.",
};

export const viewport: Viewport = {
  themeColor: [{ color: "#fdfdfe" }],
};

// The Journal look (default): a serif for headings and prose, its sans companion for everything else.
const sourceSerif = Source_Serif_4({ variable: "--font-source-serif", display: "swap", subsets: ["latin", "latin-ext", "greek"], axes: ["opsz"] });
const sourceSans = Source_Sans_3({ variable: "--font-source-sans", display: "swap", subsets: ["latin", "latin-ext", "greek"] });

// Atkinson Hyperlegible was drawn for low-vision readers: 0/O, 1/l/I and 5/S never get mixed up,
// which matters when you're reading 0.1 µM off a page.
const atkinson = Atkinson_Hyperlegible_Next({
  adjustFontFallback: false,
  variable: "--font-atkinson",
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
});

const atkinsonMono = Atkinson_Hyperlegible_Mono({
  adjustFontFallback: false,
  variable: "--font-atkinson-mono",
  display: "swap",
  subsets: ["latin", "latin-ext"],
});

// Kept for the "Classic" look.
const geist = Geist({
  variable: "--font-geist",
  display: "swap",
  subsets: ["latin"],
});

// Optional fonts from Customize: only downloaded when someone picks them.
const lora = Lora({ variable: "--font-lora", display: "swap", subsets: ["latin"], preload: false });
const nunito = Nunito({ variable: "--font-nunito", display: "swap", subsets: ["latin"], preload: false });
const caveat = Caveat({ variable: "--font-caveat", display: "swap", subsets: ["latin"], preload: false });

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${sourceSerif.variable} ${sourceSans.variable} ${atkinson.variable} ${atkinsonMono.variable} ${geist.variable} ${lora.variable} ${nunito.variable} ${caveat.variable}`}
    >
      <head>
        {/* Applies saved Customize settings before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body className="antialiased">
        <ThemeProvider
          attribute="class"
          themes={["journal", "dark", "light", "classic"]}
          defaultTheme="journal"
          enableSystem={false}
          storageKey="lab-notebook-look-2"
          disableTransitionOnChange
        >
          {children}
          <SymbolSuggest />
        </ThemeProvider>
      </body>
    </html>
  );
}
