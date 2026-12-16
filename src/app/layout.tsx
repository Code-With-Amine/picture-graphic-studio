import type { Metadata, Viewport } from "next";
import { Cairo, Inter, Manrope } from "next/font/google";
import { getSiteUrl } from "@/lib/env";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// Arabic product names and descriptions (name_ar / description_ar) render in Cairo.
const cairo = Cairo({ subsets: ["arabic", "latin"], variable: "--font-cairo", display: "swap" });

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
    <html lang="en" className={`${manrope.variable} ${inter.variable} ${cairo.variable} antialiased`}>
      <body className="min-h-dvh bg-paper font-sans text-ink">{children}</body>
    </html>
  );
}
