import { Suspense } from "react";
import { AnnouncementBar } from "@/components/shop/AnnouncementBar";
import { Footer, FooterSkeleton } from "@/components/shop/Footer";
import { Header } from "@/components/shop/Header";

export default function ShopLayout({ children }: LayoutProps<"/">) {
  return (
    <div id="top" className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only z-[60] rounded-full bg-ink px-5 py-3 text-sm font-semibold text-paper focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <Suspense fallback={null}>
        <AnnouncementBar />
      </Suspense>
      <Header />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Suspense fallback={<FooterSkeleton />}>
        <Footer />
      </Suspense>
    </div>
  );
}
