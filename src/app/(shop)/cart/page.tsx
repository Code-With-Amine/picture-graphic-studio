import type { Metadata } from "next";
import { CartView } from "@/components/cart/CartView";

export const metadata: Metadata = {
  title: "Your cart",
  description: "Review your StreamSphere cart and send your order on WhatsApp.",
  robots: { index: false },
};

export default function CartPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <p className="eyebrow eyebrow-rule mb-3">Ordering</p>
      <h1 className="h-display text-[2.6rem] leading-[1.02] text-balance sm:text-6xl">Your cart</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-muted text-pretty">
        No account, no card form. Check your pieces, add your delivery details and we&apos;ll prepare a WhatsApp message for you to send.
      </p>
      <div className="mt-10">
        <CartView />
      </div>
    </div>
  );
}
