import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Caveat, Geist, Lora, Nunito } from "next/font/google";
import { APPEARANCE_SCRIPT } from "@/lib/appearance";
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
  themeColor: [{ color: "#030405" }],
};

// Atkinson Hyperlegible was drawn for low-vision readers: 0/O, 1/l/I and 5/S never get mixed up,
// which matters when you're reading 0.1 µM off a page.
const atkinson = Atkinson_Hyperlegible_Next({
  adjustFontFallback: false,
  variable: "--font-atkinson",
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
      className={`${atkinson.variable} ${atkinsonMono.variable} ${geist.variable} ${lora.variable} ${nunito.variable} ${caveat.variable}`}
    >
      <head>
        {/* Applies saved Customize settings before the first paint. */}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body className="antialiased">
        <ThemeProvider
          attribute="class"
          themes={["dark", "light", "classic"]}
          defaultTheme="dark"
          enableSystem={false}
          storageKey="lab-notebook-look"
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
