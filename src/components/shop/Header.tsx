import Link from "next/link";
import { Suspense } from "react";
import { SearchIcon } from "@/components/ui/icons";
import { getStoreSettings } from "@/lib/data/catalog";
import { CartLink } from "./CartLink";
import { Logo } from "./Logo";
import { MobileMenu } from "./MobileMenu";
import { NAV_LINKS } from "./nav";

/** The brand lockup reads the owner's logo/name; until then the built-in one shows. */
async function BrandLink() {
  const settings = await getStoreSettings();
  return <Logo name={settings.storeName} logoUrl={settings.logoUrl} />;
}

export function Header() {
  return (
    <header
      className="sticky top-0 z-50 border-b border-paper-line/80 bg-paper/90 backdrop-blur-md supports-[backdrop-filter]:bg-paper/80"
      style={{ ["--header-h" as string]: "4.5rem" }}
    >
      <div className="container-page flex h-[4.5rem] items-center gap-4">
        <Link href="/" aria-label="StreamSphere — home" className="mr-2 shrink-0 rounded-lg">
          <Suspense fallback={<Logo />}>
            <BrandLink />
          </Suspense>
        </Link>

        <nav aria-label="Main" className="hidden flex-1 items-center justify-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 text-sm font-medium text-ink-soft transition hover:bg-ink/6 hover:text-ink"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <form action="/products" role="search" className="relative mr-1 hidden xl:block">
            <label htmlFor="header-search" className="sr-only">
              Search products
            </label>
            <input
              id="header-search"
              name="q"
              type="search"
              placeholder="Search"
              className="h-10 w-44 rounded-full border border-paper-line bg-paper-white pl-4 pr-10 text-sm outline-none transition-[width,border-color] placeholder:text-ink-muted/70 focus:w-60 focus:border-ink"
            />
            <button type="submit" className="absolute right-1 top-1 inline-flex size-8 items-center justify-center rounded-full text-ink-muted hover:text-ink" aria-label="Search">
              <SearchIcon size={18} />
            </button>
          </form>
          <Link
            href="/products"
            className="inline-flex size-11 items-center justify-center rounded-full text-ink transition hover:bg-ink/6 xl:hidden"
            aria-label="Search products"
          >
            <SearchIcon size={21} />
          </Link>
          <CartLink />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
