"use client";

import Image from "next/image";
import { useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon, ImageIcon } from "@/components/ui/icons";
import type { ProductImage } from "@/lib/data/types";

export function ProductGallery({ images, name }: { images: ProductImage[]; name: string }) {
  const [index, setIndex] = useState(0);
  const count = images.length;
  const current = images[Math.min(index, Math.max(count - 1, 0))];

  if (count === 0) {
    return (
      <div className="grain flex aspect-[4/5] items-center justify-center rounded-[1.75rem] bg-gradient-to-br from-paper-deep via-paper to-gold/30 text-ink/30 shadow-paper ring-[6px] ring-[#fffdf8]">
        <ImageIcon size={56} />
        <span className="sr-only">No photo available for {name}</span>
      </div>
    );
  }

  // Generated pictures are exactly 4:5 and fill the frame. A picture uploaded as it is keeps its own shape: it is
  // shown whole on a paper-coloured mat, never cropped.
  const fit = (img: ProductImage) => (img.generated ? "object-cover" : "object-contain p-4");
  const go = (delta: number) => setIndex((i) => (i + delta + count) % count);

  return (
    <div className="space-y-3" role="group" aria-roledescription="carousel" aria-label={`${name} photos`}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[1.75rem] bg-paper-deep shadow-float ring-[6px] ring-[#fffdf8] outline outline-1 outline-ink/[0.06]">
        {!current.generated && (
          // a picture of its own shape sits whole on a soft blur of itself, so the frame is never an empty box
          <Image src={current.url} alt="" aria-hidden fill sizes="64px" quality={60} unoptimized={current.url.startsWith("blob:") || current.generated} className="scale-125 object-cover opacity-60 blur-2xl" />
        )}
        <Image
          key={current.id}
          src={current.url}
          alt={current.alt}
          unoptimized={current.url.startsWith("blob:") || current.generated}
          fill
          preload
          fetchPriority="high"
          sizes="(min-width: 1024px) 46vw, 94vw"
          quality={85}
          className={`animate-fade-up ${fit(current)}`}
        />
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              className="absolute left-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-paper/90 text-ink shadow-card backdrop-blur transition hover:bg-paper"
              aria-label="Previous photo"
            >
              <ArrowLeftIcon size={20} />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              className="absolute right-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-paper/90 text-ink shadow-card backdrop-blur transition hover:bg-paper"
              aria-label="Next photo"
            >
              <ArrowRightIcon size={20} />
            </button>
            <p className="absolute bottom-3 right-3 rounded-full bg-paper-white/85 px-3 py-1 text-xs font-semibold text-ink ring-1 ring-ink/10 backdrop-blur" aria-live="polite">
              {index + 1} / {count}
            </p>
          </>
        )}
      </div>

      {count > 1 && (
        <ul className="flex gap-2.5 overflow-x-auto pb-1">
          {images.map((img, i) => (
            <li key={img.id} className="shrink-0">
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Show photo ${i + 1} of ${count}`}
                aria-current={i === index}
                className={`relative block size-20 overflow-hidden rounded-xl bg-paper-deep ring-2 transition ${
                  i === index ? "ring-ink" : "ring-transparent opacity-75 hover:opacity-100"
                }`}
              >
                <Image src={img.url} alt="" fill sizes="80px" quality={60} unoptimized={img.url.startsWith("blob:") || img.generated} className={img.generated ? "object-cover" : "object-contain p-1"} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
