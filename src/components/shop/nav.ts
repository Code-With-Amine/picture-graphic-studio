/** The main navigation: the four places in the StreamSphere world (the cart sits beside it). */
export const NAV_LINKS = [
  { href: "/#discover", label: "Discover", activeOn: "/" },
  { href: "/products", label: "Shop", activeOn: "/products" },
  { href: "/create", label: "Create", activeOn: "/create" },
  { href: "/collections", label: "Collections", activeOn: "/collections" },
] as const;

/** The mobile menu has room for the shortcuts too. */
export const MENU_LINKS = [
  { href: "/#discover", label: "Discover", note: "The StreamSphere world" },
  { href: "/products", label: "Shop", note: "Every poster and sticker" },
  { href: "/products?type=poster", label: "Posters", note: "Wall art, printed to order" },
  { href: "/products?type=sticker", label: "Stickers", note: "For laptops, phones and bottles" },
  { href: "/collections", label: "Collections", note: "Pieces that belong together" },
  { href: "/create", label: "Create", note: "Creator Studio" },
  { href: "/preview", label: "Try in your space", note: "See it on your wall first" },
] as const;

/** Is `pathname` inside the section a nav link points to? */
export function isActive(pathname: string, activeOn: string) {
  if (activeOn === "/") return pathname === "/";
  return pathname === activeOn || pathname.startsWith(`${activeOn}/`);
}
