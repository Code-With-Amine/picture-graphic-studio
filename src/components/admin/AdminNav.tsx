"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin", label: "Dashboard", exact: true },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/collections", label: "Collections" },
  { href: "/admin/print-jobs", label: "Print jobs" },
  { href: "/admin/settings", label: "Settings" },
];

function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Admin" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
      {ITEMS.map((item) => {
        const active = pathname !== null && (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
              active ? "bg-ink text-paper" : "text-ink-soft hover:bg-ink/6"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Highlights the current section. Reads the URL, so it sits behind <Suspense>. */
export function AdminNav() {
  return <NavLinks pathname={usePathname()} />;
}

/** The same links without the highlight: what shows while the URL isn't known yet. */
export function AdminNavFallback() {
  return <NavLinks pathname={null} />;
}
