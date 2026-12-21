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
  { href: "/create", label: "Creator Studio" },
  { href: "/preview", label: "Try it in your space" },
  { href: "/cart", label: "Your cart" },
];

/** The orbit motif, in its quietest form: a pearl sphere, a gold orbit passing in front of it, a charcoal one behind. */
function FooterOrbit({ className = "" }: { className?: string }) {
  const c = { x: 380, y: 200 };
  const gold = { rx: 260, ry: 74, rot: -13 };
  const ink = { rx: 236, ry: 58, rot: 21 };
  const half = (rx: number, ry: number, front: boolean) =>
    front ? `M${c.x + rx} ${c.y}A${rx} ${ry} 0 0 1 ${c.x - rx} ${c.y}` : `M${c.x - rx} ${c.y}A${rx} ${ry} 0 0 1 ${c.x + rx} ${c.y}`;
  return (
    <svg viewBox="0 0 680 400" className={className} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="footer-pearl" cx="36%" cy="30%" r="78%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.42" stopColor="#f4eee4" />
          <stop offset="1" stopColor="#cdbc9c" />
        </radialGradient>
        <linearGradient id="footer-iris" x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#f4ddd7" />
          <stop offset="0.3" stopColor="#e6def3" />
          <stop offset="0.55" stopColor="#dae4f5" />
          <stop offset="0.78" stopColor="#ddefe6" />
          <stop offset="1" stopColor="#f3e6c7" />
        </linearGradient>
        <radialGradient id="footer-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#4a3818" stopOpacity="0.22" />
          <stop offset="1" stopColor="#4a3818" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={c.x + 24} cy={c.y + 150} rx="150" ry="22" fill="url(#footer-shadow)" />
      <g transform={`rotate(${ink.rot} ${c.x} ${c.y})`}>
        <path className="sd-draw" pathLength={1} d={half(ink.rx, ink.ry, false)} fill="none" stroke="#17191e" strokeOpacity="0.55" strokeWidth="1" />
      </g>
      <g transform={`rotate(${gold.rot} ${c.x} ${c.y})`}>
        <path className="sd-draw" pathLength={1} d={half(gold.rx, gold.ry, false)} fill="none" stroke="#d9b978" strokeWidth="2" />
      </g>
      <circle cx={c.x} cy={c.y} r="96" fill="url(#footer-pearl)" />
      <circle cx={c.x} cy={c.y} r="96" fill="url(#footer-iris)" opacity="0.72" style={{ mixBlendMode: "multiply" }} />
      <ellipse cx={c.x - 30} cy={c.y - 44} rx="30" ry="16" fill="#fff" opacity="0.55" transform={`rotate(-28 ${c.x - 30} ${c.y - 44})`} />
      <g transform={`rotate(${ink.rot} ${c.x} ${c.y})`}>
        <path className="sd-draw" pathLength={1} d={half(ink.rx, ink.ry, true)} fill="none" stroke="#17191e" strokeOpacity="0.55" strokeWidth="1" />
      </g>
      <g transform={`rotate(${gold.rot} ${c.x} ${c.y})`}>
        <path className="sd-draw" pathLength={1} d={half(gold.rx, gold.ry, true)} fill="none" stroke="#d9b978" strokeWidth="2" />
        <circle cx={c.x - 172} cy={c.y + 55} r="9" fill="#e78b83" />
      </g>
      <path d="M588 70Q588 86 604 86Q588 86 588 102Q588 86 572 86Q588 86 588 70Z" fill="#c9a45c" />
    </svg>
  );
}

export async function Footer() {
  const s = await getStoreSettings();
  const socials = [
    { href: s.instagramUrl, label: "Instagram", Icon: InstagramIcon },
    { href: s.tiktokUrl, label: "TikTok", Icon: TikTokIcon },
    { href: s.facebookUrl, label: "Facebook", Icon: FacebookIcon },
  ].filter((x): x is { href: string; label: string; Icon: typeof InstagramIcon } => !!x.href);
  const linkClass = "text-[15px] text-ink-soft transition hover:text-ink hover:underline hover:decoration-gold hover:decoration-2 hover:underline-offset-4";

  return (
    <footer className="relative mt-24 overflow-hidden border-t border-ink/[0.07] bg-[#efe8da] text-ink">
      <div className="grain pointer-events-none absolute inset-0 opacity-80" aria-hidden="true" />
      <FooterOrbit className="pointer-events-none absolute -right-48 -top-14 w-[34rem] max-w-none opacity-90 sm:-right-10 sm:top-6 sm:w-[22rem] lg:-right-32 lg:-top-10 lg:w-[40rem] xl:-right-16 xl:w-[46rem]" />

      <div className="container-page relative pb-12 pt-16 sm:pt-20">
        <Logo variant="badge" name={s.storeName} logoUrl={s.logoUrl} />
        <p className="h-display mt-8 max-w-[15ch] text-[2.5rem] leading-[1.02] sm:text-6xl lg:text-[4.4rem]">
          {s.storeName} <span className="text-gold">—</span> <span className="text-ink/55">{s.tagline}</span>
        </p>
        {s.deliveryNote && <p className="mt-5 max-w-md text-[15px] leading-relaxed text-ink-muted text-pretty">{s.deliveryNote}</p>}

        <div className="mt-14 grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:max-w-3xl">
          <nav aria-label="Shop">
            <h2 className="eyebrow">Shop</h2>
            <ul className="mt-4 space-y-2.5">
              {SHOP_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Studio">
            <h2 className="eyebrow">Studio</h2>
            <ul className="mt-4 space-y-2.5">
              {STUDIO_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={linkClass}>
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="col-span-2 sm:col-span-1">
            <h2 className="eyebrow">Talk to us</h2>
            <ul className="mt-4 space-y-3 text-[15px]">
              {s.whatsappNumber && (
                <li>
                  <a href={`https://wa.me/${s.whatsappNumber}`} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-8 items-center gap-2 ${linkClass}`}>
                    <WhatsAppIcon size={18} /> WhatsApp
                  </a>
                </li>
              )}
              {s.contactEmail && (
                <li>
                  <a href={`mailto:${s.contactEmail}`} className={`break-all ${linkClass}`}>
                    {s.contactEmail}
                  </a>
                </li>
              )}
              {!s.whatsappNumber && !s.contactEmail && <li className="text-ink-muted">Orders are confirmed in a WhatsApp chat.</li>}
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
                      className="inline-flex size-10 items-center justify-center rounded-full bg-paper-white/80 text-ink ring-1 ring-ink/10 transition hover:-translate-y-0.5 hover:bg-ink hover:text-paper motion-reduce:hover:translate-y-0"
                    >
                      <Icon size={18} />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="relative border-t border-ink/[0.08]">
        <div className="container-page flex flex-col gap-3 py-6 text-[13px] text-ink-muted sm:flex-row sm:items-center sm:justify-between">
          <p className="text-pretty">
            © {s.storeName}. Prices are in Moroccan dirhams (MAD). Your cart stays in this browser — there are no accounts and no card payments on this site.
          </p>
          <a href="#top" className="inline-flex min-h-9 shrink-0 items-center font-medium text-ink-soft transition hover:text-ink">
            Back to top ↑
          </a>
        </div>
      </div>
    </footer>
  );
}

export function FooterSkeleton() {
  return <footer className="mt-24 h-[36rem] border-t border-ink/[0.07] bg-[#efe8da]" aria-hidden="true" />;
}
