"use client";

import Link from "next/link";
import { useCart } from "@/lib/cart/store";
import { BagIcon } from "@/components/ui/icons";

/** Header cart button with a live item count (the cart lives in this browser only). */
export function CartLink() {
  const { count } = useCart();
  return (
    <Link
      href="/cart"
      className="group relative inline-flex h-10 items-center gap-2 rounded-full bg-paper-white/65 pl-2.5 pr-2.5 text-ink ring-1 ring-ink/10 backdrop-blur-sm transition duration-300 ease-soft hover:-translate-y-px hover:bg-paper-white hover:shadow-[0_8px_18px_-10px_rgb(74_56_24/0.45)] motion-reduce:hover:translate-y-0 sm:pl-3 sm:pr-3.5"
      aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart, empty"}
    >
      <BagIcon size={19} />
      <span className="hidden text-[14.5px] font-medium sm:inline">Cart</span>
      {count > 0 && (
        <span
          className="flex min-w-5 items-center justify-center rounded-full bg-gold px-1.5 text-[11px] font-bold leading-5 text-ink"
          aria-hidden="true"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
