import Link from "next/link";
import { FacebookIcon, InstagramIcon, TikTokIcon, WhatsAppIcon } from "@/components/ui/icons";
import { getStoreSettings } from "@/lib/data/catalog";
import { Logo } from "./Logo";

const SHOP_LINKS = [
  { href: "/products", label: "All products" },
  { href: "/products?type=poster", label: "Posters" },
  { href: "/products?type=sticker", label: "Stickers" },
  { href: "/collections", label: "Collections" },
];
const STUDIO_LINKS = [
  { href: "/preview", label: "Try it in your space" },
  { href: "/create", label: "Create your own artwork" },
  { href: "/cart", label: "Your cart" },
];

export async function Footer() {
  const s = await getStoreSettings();
  const socials = [
    { href: s.instagramUrl, label: "Instagram", Icon: InstagramIcon },
    { href: s.tiktokUrl, label: "TikTok", Icon: TikTokIcon },
    { href: s.facebookUrl, label: "Facebook", Icon: FacebookIcon },
  ].filter((x): x is { href: string; label: string; Icon: typeof InstagramIcon } => !!x.href);

  return (
    <footer className="mt-24 bg-ink text-paper">
      <div className="container-page grid gap-12 py-16 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <Logo name={s.storeName} logoUrl={s.logoUrl} light />
          <p className="mt-5 max-w-xs font-display text-2xl font-bold leading-snug tracking-tight text-gold">{s.tagline}</p>
          {s.deliveryNote && <p className="mt-4 max-w-xs text-sm leading-relaxed text-paper/70 text-pretty">{s.deliveryNote}</p>}
        </div>

        <nav aria-label="Shop">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-paper/55">Shop</h2>
          <ul className="mt-4 space-y-2.5">
            {SHOP_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-[15px] text-paper/85 transition hover:text-gold">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Studio">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-paper/55">Studio</h2>
          <ul className="mt-4 space-y-2.5">
            {STUDIO_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-[15px] text-paper/85 transition hover:text-gold">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-paper/55">Talk to us</h2>
          <ul className="mt-4 space-y-3 text-[15px]">
            {s.whatsappNumber && (
              <li>
                <a
                  href={`https://wa.me/${s.whatsappNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-paper/85 transition hover:text-gold"
                >
                  <WhatsAppIcon size={18} /> WhatsApp
                </a>
              </li>
            )}
            {s.contactEmail && (
              <li>
                <a href={`mailto:${s.contactEmail}`} className="break-all text-paper/85 transition hover:text-gold">
                  {s.contactEmail}
                </a>
              </li>
            )}
            {!s.whatsappNumber && !s.contactEmail && <li className="text-paper/60">Orders are confirmed in a WhatsApp chat.</li>}
          </ul>
          {socials.length > 0 && (
            <ul className="mt-5 flex gap-2">
              {socials.map(({ href, label, Icon }) => (
                <li key={label}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="inline-flex size-10 items-center justify-center rounded-full bg-paper/10 text-paper transition hover:bg-gold hover:text-ink"
                  >
                    <Icon size={18} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="border-t border-paper/10">
        <p className="container-page py-5 text-xs text-paper/50">
          © {s.storeName}. Prices are in Moroccan dirhams (MAD). Your cart stays in this browser — there are no accounts and no card payments on this site.
        </p>
      </div>
    </footer>
  );
}

export function FooterSkeleton() {
  return <footer className="mt-24 h-72 bg-ink" aria-hidden="true" />;
}
