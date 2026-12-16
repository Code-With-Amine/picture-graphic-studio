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
      className="relative inline-flex size-11 items-center justify-center rounded-full text-ink transition hover:bg-ink/6"
      aria-label={count > 0 ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart, empty"}
    >
      <BagIcon size={22} />
      {count > 0 && (
        <span
          className="absolute right-0.5 top-0.5 flex min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[11px] font-bold leading-5 text-ink ring-2 ring-paper"
          aria-hidden="true"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
