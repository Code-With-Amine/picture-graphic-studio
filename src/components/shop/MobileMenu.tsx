"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRightIcon, CloseIcon, MenuIcon, SearchIcon } from "@/components/ui/icons";
import { MENU_LINKS } from "./nav";

export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(72);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const toggle = () => {
    if (!open) {
      // The panel opens right under the header, wherever the header sits (an announcement bar can push it down).
      const header = buttonRef.current?.closest("header");
      setTop(Math.max(0, Math.round(header?.getBoundingClientRect().bottom ?? 72)));
    }
    setOpen((v) => !v);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    // The page behind does not scroll, and is out of reach for keyboard and screen readers, while the menu is open.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const behind = [...document.querySelectorAll<HTMLElement>("#main, body footer")];
    behind.forEach((el) => el.setAttribute("inert", ""));
    // Growing the window to desktop width closes the menu (the desktop nav takes over).
    const wide = window.matchMedia("(min-width: 64rem)");
    const onWide = () => wide.matches && setOpen(false);
    wide.addEventListener("change", onWide);
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      behind.forEach((el) => el.removeAttribute("inert"));
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        ref={buttonRef}
        type="button"
        className="inline-flex size-10 items-center justify-center rounded-full bg-paper-white/65 text-ink ring-1 ring-ink/10 backdrop-blur-sm transition hover:bg-paper-white"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={toggle}
      >
        {open ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
      </button>

      {open &&
        createPortal(
          <div
            id={panelId}
            ref={panelRef}
            tabIndex={-1}
            aria-label="Menu"
            style={{ top }}
            className="fixed inset-x-0 bottom-0 z-40 overflow-y-auto overscroll-contain bg-paper/95 outline-none backdrop-blur-xl animate-menu-in motion-reduce:animate-none lg:hidden"
          >
            <div className="grain pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
            <div className="container-page relative flex min-h-full flex-col pb-10 pt-5">
              <form action="/products" role="search" className="relative mb-4">
                <label htmlFor={`${panelId}-q`} className="sr-only">
                  Search products
                </label>
                <input
                  id={`${panelId}-q`}
                  name="q"
                  type="search"
                  placeholder="Search posters & stickers"
                  className="h-12 w-full rounded-full border border-ink/10 bg-paper-white/80 pl-5 pr-12 text-[15px] outline-none placeholder:text-ink-muted/75 focus:border-ink/40 focus:bg-paper-white"
                />
                <button
                  type="submit"
                  className="absolute right-1.5 top-1.5 inline-flex size-9 items-center justify-center rounded-full bg-ink text-paper"
                  aria-label="Search"
                >
                  <SearchIcon size={17} />
                </button>
              </form>

              <nav aria-label="Main">
                <ul>
                  {MENU_LINKS.map((link, i) => (
                    <li
                      key={link.href}
                      className="animate-menu-item border-b border-ink/[0.08] motion-reduce:animate-none"
                      style={{ animationDelay: `${60 + i * 35}ms` }}
                    >
                      <Link href={link.href} onClick={() => setOpen(false)} className="group flex items-center gap-4 py-4">
                        <span className="min-w-0 flex-1">
                          <span className="block font-serif text-[1.75rem] leading-tight tracking-[-0.01em]">{link.label}</span>
                          <span className="mt-0.5 block text-[13px] text-ink-muted">{link.note}</span>
                        </span>
                        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full ring-1 ring-ink/10 transition group-hover:bg-ink group-hover:text-paper">
                          <ArrowRightIcon size={16} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>

              <div className="mt-auto flex items-center gap-3 pt-10 text-ink-muted" aria-hidden="true">
                <span className="relative size-7 shrink-0 rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff,#efe6d6_55%,#d8c8ad)] shadow-[0_4px_10px_-4px_rgb(74_56_24/0.5)]">
                  <span className="absolute -inset-x-1.5 top-1/2 h-2.5 -translate-y-1/2 -rotate-12 rounded-[50%] border border-gold" />
                </span>
                <span className="font-serif text-lg">Art that feels like you.</span>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
