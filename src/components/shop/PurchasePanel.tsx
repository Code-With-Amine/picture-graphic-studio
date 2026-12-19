"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { CheckIcon, EyeIcon, MinusIcon, PlusIcon } from "@/components/ui/icons";
import { MAX_QUANTITY } from "@/lib/cart/types";
import { useCart } from "@/lib/cart/store";
import type { ProductType, ProductVariant } from "@/lib/data/types";
import { Price } from "./Price";

export interface PurchaseProduct {
  id: string;
  slug: string;
  name: string;
  productType: ProductType;
  imageUrl: string | null;
  variants: ProductVariant[];
}

const mmToCm = (mm: number) => `${Number((mm / 10).toFixed(1))}`;

const pill =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-ink/10 bg-paper-white/80 px-4 text-sm font-semibold " +
  "shadow-[inset_0_1px_0_rgb(255_255_255/0.9)] transition duration-300 ease-soft hover:-translate-y-px hover:border-ink/35 hover:bg-paper-white motion-reduce:hover:translate-y-0 " +
  "peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-checked:shadow-[0_8px_18px_-10px_rgb(23_25_30/0.55)] " +
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-deep";

export function PurchasePanel({ product }: { product: PurchaseProduct }) {
  const { dispatch } = useCart();
  const { variants } = product;
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [addedCount, setAddedCount] = useState(0);

  const selected = variants.find((v) => v.id === variantId) ?? variants[0];
  const sizes = useMemo(() => [...new Set(variants.map((v) => v.sizeLabel))], [variants]);
  const materials = useMemo(
    () => (selected ? variants.filter((v) => v.sizeLabel === selected.sizeLabel) : []),
    [variants, selected],
  );

  // The "added" confirmation fades after a few seconds.
  useEffect(() => {
    if (addedCount === 0) return;
    const t = window.setTimeout(() => setAddedCount(0), 7000);
    return () => window.clearTimeout(t);
  }, [addedCount]);

  if (!selected) {
    return (
      <p className="mt-8 rounded-2xl bg-paper-deep/70 px-5 py-4 text-[15px] text-ink-soft ring-1 ring-ink/[0.06]">
        This piece can&apos;t be ordered yet — it has no available size. Check back soon.
      </p>
    );
  }

  const pickSize = (size: string) => {
    const sameMaterial = variants.find((v) => v.sizeLabel === size && v.material === selected.material);
    const next = sameMaterial ?? variants.find((v) => v.sizeLabel === size);
    if (next) setVariantId(next.id);
  };

  const addToCart = () => {
    dispatch({
      type: "add",
      line: {
        productId: product.id,
        slug: product.slug,
        name: product.name,
        variantId: selected.id,
        sizeLabel: selected.sizeLabel,
        material: selected.material,
        unitPriceCents: selected.priceCents,
        imageUrl: product.imageUrl,
        quantity,
      },
    });
    setAddedCount(quantity);
  };

  const dimensions =
    selected.widthMm && selected.heightMm ? `${mmToCm(selected.widthMm)} × ${mmToCm(selected.heightMm)} cm` : null;

  return (
    <div className="mt-6">
      <Price cents={selected.priceCents} compareAtCents={selected.compareAtPriceCents} size="lg" />
      <p className="mt-1 text-sm text-ink-muted">
        {selected.sizeLabel}
        {selected.material ? ` · ${selected.material}` : ""}
        {dimensions ? ` · ${dimensions}` : ""}
      </p>

      {sizes.length > 1 && (
        <fieldset className="mt-7">
          <legend className="text-sm font-semibold">Size</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {sizes.map((size) => (
              <label key={size} className="relative">
                <input
                  type="radio"
                  name="size"
                  value={size}
                  checked={selected.sizeLabel === size}
                  onChange={() => pickSize(size)}
                  className="peer sr-only"
                />
                <span className={pill}>{size}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {materials.length > 1 && (
        <fieldset className="mt-6">
          <legend className="text-sm font-semibold">Material</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {materials.map((v) => (
              <label key={v.id} className="relative">
                <input
                  type="radio"
                  name="material"
                  value={v.id}
                  checked={selected.id === v.id}
                  onChange={() => setVariantId(v.id)}
                  className="peer sr-only"
                />
                <span className={pill}>
                  {v.material || "Standard"}
                  {v.priceCents !== selected.priceCents && (
                    <span className="ml-2 text-xs font-medium opacity-70">
                      {v.priceCents > selected.priceCents ? "+" : "−"}
                      {Math.abs(Math.round((v.priceCents - selected.priceCents) / 100))}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="inline-flex h-12 items-center rounded-full border border-ink/10 bg-paper-white/80 shadow-[inset_0_1px_0_rgb(255_255_255/0.9)]" role="group" aria-label="Quantity">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            disabled={quantity <= 1}
            className="inline-flex size-12 items-center justify-center rounded-full transition hover:bg-ink/6 disabled:opacity-40"
            aria-label="Decrease quantity"
          >
            <MinusIcon size={18} />
          </button>
          <span className="min-w-8 text-center text-[15px] font-semibold tabular-nums" aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(MAX_QUANTITY, q + 1))}
            disabled={quantity >= MAX_QUANTITY}
            className="inline-flex size-12 items-center justify-center rounded-full transition hover:bg-ink/6 disabled:opacity-40"
            aria-label="Increase quantity"
          >
            <PlusIcon size={18} />
          </button>
        </div>
        <Button size="lg" onClick={addToCart} className="min-w-44 flex-1 sm:flex-none">
          Add to cart
        </Button>
      </div>

      <div className="min-h-7" role="status" aria-live="polite">
        {addedCount > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-x-3 text-sm font-medium text-gold-deep">
            <span className="inline-flex items-center gap-1.5">
              <CheckIcon size={16} /> Added {addedCount > 1 ? `${addedCount} items` : "to your cart"}
            </span>
            <Link href="/cart" className="underline underline-offset-4 hover:text-ink">
              View cart &amp; order on WhatsApp
            </Link>
          </p>
        )}
      </div>

      <ButtonLink
        href={`/preview?product=${encodeURIComponent(product.slug)}&variant=${encodeURIComponent(selected.id)}`}
        variant="outline"
        size="lg"
        className="mt-4 w-full"
      >
        <EyeIcon size={18} /> Try it in your space
      </ButtonLink>
      <p className="mt-3 text-center text-xs text-ink-muted">Upload a photo of your wall, laptop or phone and see how it looks — free, in your browser.</p>
    </div>
  );
}
