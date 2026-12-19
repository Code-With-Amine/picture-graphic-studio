"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";

export default function ShopError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <p className="eyebrow">A small hiccup</p>
      <h1 className="h-display mt-3 text-4xl sm:text-5xl">Something went wrong</h1>
      <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-muted text-pretty">The shop couldn&apos;t load this page just now. Please try again — your cart is safe in this browser.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        <ButtonLink href="/" variant="outline">
          Back to home
        </ButtonLink>
      </div>
    </div>
  );
}
