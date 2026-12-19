import type { Metadata } from "next";
import Link from "next/link";
import { NotFoundView } from "@/components/brand/NotFound";
import { LogoMark } from "@/components/shop/Logo";

export const metadata: Metadata = { title: "Page not found" };

/**
 * For URLs that match no route at all. This file ships with every page of the app, so it stays
 * a light Server Component: a home link and the message, without the shop's interactive header.
 */
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="container-page flex h-[4.5rem] items-center">
        <Link href="/" className="flex items-center gap-2.5 rounded-full" aria-label="StreamSphere — home">
          <LogoMark size={40} />
          <span className="text-[1.13rem] font-semibold tracking-[-0.015em]">StreamSphere</span>
        </Link>
      </header>
      <main id="main" className="flex-1">
        <NotFoundView />
      </main>
    </div>
  );
}
