import Link from "next/link";
import { Suspense } from "react";
import { SearchIcon } from "@/components/ui/icons";
import { getStoreSettings } from "@/lib/data/catalog";
import { CartLink } from "./CartLink";
import { Logo } from "./Logo";
import { MobileMenu } from "./MobileMenu";
import { NavLinks, NavList } from "./NavLinks";

/** The brand lockup reads the owner's logo/name; until then the built-in one shows. */
async function BrandLink() {
  const settings = await getStoreSettings();
  return <Logo variant="header" name={settings.storeName} logoUrl={settings.logoUrl} />;
}

/**
 * Frosted cream bar. At the very top of a page it is clear; as you scroll it settles into
 * frosted glass with a hairline and a soft shadow (a CSS scroll timeline, see .site-header).
 */
export function Header() {
  return (
    <header className="site-header sticky top-0 z-50" style={{ ["--header-h" as string]: "4.5rem" }}>
      <div className="container-page flex h-[4.5rem] items-center gap-3">
        <Link href="/" aria-label="StreamSphere — home" className="mr-1 shrink-0 rounded-full">
          <Suspense fallback={<Logo variant="header" />}>
            <BrandLink />
          </Suspense>
        </Link>

        <nav aria-label="Main" className="hidden flex-1 justify-center lg:flex">
          <Suspense fallback={<NavList />}>
            <NavLinks />
          </Suspense>
        </nav>

        <div className="ml-auto flex items-center gap-1.5 lg:ml-0">
          <form action="/products" role="search" className="relative hidden xl:block">
            <label htmlFor="header-search" className="sr-only">
              Search products
            </label>
            <input
              id="header-search"
              name="q"
              type="search"
              placeholder="Search"
              className="h-10 w-40 rounded-full border border-ink/10 bg-paper-white/60 pl-4 pr-10 text-sm outline-none backdrop-blur-sm transition-[width,border-color,background-color] duration-300 ease-soft placeholder:text-ink-muted/75 hover:bg-paper-white/85 focus:w-56 focus:border-ink/40 focus:bg-paper-white"
            />
            <button
              type="submit"
              className="absolute right-1 top-1 inline-flex size-8 items-center justify-center rounded-full text-ink-muted transition hover:text-ink"
              aria-label="Search"
            >
              <SearchIcon size={17} />
            </button>
          </form>
          <Link
            href="/products"
            className="inline-flex size-10 items-center justify-center rounded-full text-ink transition hover:bg-paper-white/80 xl:hidden"
            aria-label="Search products"
          >
            <SearchIcon size={20} />
          </Link>
          <CartLink />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
