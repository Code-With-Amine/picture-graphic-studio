"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { CloseIcon, MenuIcon, SearchIcon } from "@/components/ui/icons";
import { NAV_LINKS } from "./nav";

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  // Escape closes the menu, and the page behind it does not scroll while it is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        className="inline-flex size-11 items-center justify-center rounded-full text-ink transition hover:bg-ink/6"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <CloseIcon size={22} /> : <MenuIcon size={22} />}
      </button>

      {open && (
        <div
          id={panelId}
          className="fixed inset-x-0 bottom-0 top-[var(--header-h,4.5rem)] z-40 overflow-y-auto bg-paper px-4 pb-10 pt-4 sm:px-6"
        >
          <form action="/products" role="search" className="relative mb-6">
            <label htmlFor={`${panelId}-q`} className="sr-only">
              Search products
            </label>
            <input
              id={`${panelId}-q`}
              name="q"
              type="search"
              placeholder="Search posters & stickers"
              className="h-12 w-full rounded-full border border-paper-line bg-paper-white pl-5 pr-12 text-[15px] outline-none placeholder:text-ink-muted/70 focus:border-ink"
            />
            <button type="submit" className="absolute right-1.5 top-1.5 inline-flex size-9 items-center justify-center rounded-full bg-ink text-paper" aria-label="Search">
              <SearchIcon size={18} />
            </button>
          </form>
          <nav aria-label="Main">
            <ul className="divide-y divide-paper-line border-y border-paper-line">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between py-4 font-display text-xl font-bold tracking-tight"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      )}
    </div>
  );
}
