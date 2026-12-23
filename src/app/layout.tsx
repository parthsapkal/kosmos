import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://kosmosgeo.vercel.app"),
  title: {
    default: "KOSMOS — Understand the World. Connect the Dots.",
    template: "%s | KOSMOS",
  },
  description:
    "Geopolitical intelligence and global exploration platform connecting world events, trade dependencies, alliances, and historical context.",
  openGraph: {
    type: "website",
    siteName: "KOSMOS",
    title: "KOSMOS — Understand the World. Connect the Dots.",
    description:
      "Geopolitical intelligence and global exploration platform connecting world events, trade dependencies, alliances, and historical context.",
  },
  twitter: {
    card: "summary_large_image",
    title: "KOSMOS — Understand the World. Connect the Dots.",
    description:
      "Geopolitical intelligence and global exploration platform connecting world events, trade dependencies, alliances, and historical context.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${newsreader.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#070B14] text-slate-100 selection:bg-[#D4A359]/30 selection:text-slate-50">
        {children}
      </body>
    </html>
  );
}
