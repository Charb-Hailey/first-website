import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Mono, Atkinson_Hyperlegible_Next, Geist } from "next/font/google";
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${atkinson.variable} ${atkinsonMono.variable} ${geist.variable}`}
    >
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
