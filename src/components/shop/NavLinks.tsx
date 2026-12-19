"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActive, NAV_LINKS } from "./nav";

/** The desktop nav pill. Without `pathname` (the prerendered shell) no link is marked current. */
export function NavList({ pathname }: { pathname?: string }) {
  return (
    <ul className="flex items-center gap-0.5 rounded-full bg-paper-white/55 p-1 ring-1 ring-ink/[0.07] backdrop-blur-sm">
      {NAV_LINKS.map((link) => {
        const current = pathname !== undefined && isActive(pathname, link.activeOn);
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              aria-current={current ? "page" : undefined}
              className={`relative inline-flex h-9 items-center rounded-full px-4 text-[14.5px] font-medium transition duration-300 ease-soft ${
                current
                  ? "bg-paper-white text-ink shadow-[0_1px_0_rgb(255_255_255/0.9)_inset,0_4px_12px_-6px_rgb(74_56_24/0.35)] ring-1 ring-ink/[0.06]"
                  : "text-ink-soft hover:bg-paper-white/70 hover:text-ink"
              }`}
            >
              {link.label}
              {current && <span aria-hidden="true" className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-gold" />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function NavLinks() {
  return <NavList pathname={usePathname()} />;
}
