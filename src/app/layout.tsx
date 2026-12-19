import type { Metadata, Viewport } from "next";
import { Cairo, Fraunces, Manrope } from "next/font/google";
import { getSiteUrl } from "@/lib/env";
import "./globals.css";

// Manrope carries the interface and body copy; Fraunces (with its soft, rounded "SOFT" axis and
// optical sizes) is reserved for editorial headlines. Both are variable fonts, so one file each.
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap", axes: ["SOFT", "opsz"] });
// Arabic product names and descriptions (name_ar / description_ar) render in Cairo. Only a few
// pages show Arabic, so it is not preloaded everywhere.
const cairo = Cairo({ subsets: ["arabic", "latin"], variable: "--font-cairo", display: "swap", preload: false });

const DESCRIPTION =
  "StreamSphere — art that feels like you. Posters and stickers printed in Morocco, with a free “Try it in your space” preview and a studio that turns your photos into vector art. Order on WhatsApp.";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: { default: "StreamSphere — Art that feels like you.", template: "%s · StreamSphere" },
  description: DESCRIPTION,
  applicationName: "StreamSphere",
  openGraph: {
    type: "website",
    siteName: "StreamSphere",
    title: "StreamSphere — Art that feels like you.",
    description: DESCRIPTION,
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#F5F1E8",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${manrope.variable} ${fraunces.variable} ${cairo.variable} antialiased`}>
      <body className="min-h-dvh bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
