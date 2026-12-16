import Image from "next/image";
import Link from "next/link";
import { ProductGrid, ProductGridSkeleton } from "@/components/shop/ProductCard";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon, EyeIcon, SparkleIcon } from "@/components/ui/icons";
import { EmptyState, SectionHeading } from "@/components/ui/section";
import { listCollections, listProducts } from "@/lib/data/catalog";
import type { ProductFilters } from "@/lib/data/types";
import { PixelToVector, RoomSketch } from "./art";

export function TypeTiles() {
  return (
    <section aria-label="Browse by type" className="container-page">
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/products?type=poster"
          className="group relative flex min-h-56 flex-col justify-between overflow-hidden rounded-3xl bg-ink p-7 text-paper transition-transform duration-300 hover:-translate-y-0.5"
        >
          <svg className="absolute -right-6 -top-6 size-48 text-gold/90 transition-transform duration-500 group-hover:rotate-6" viewBox="0 0 100 100" aria-hidden="true">
            <rect x="22" y="12" width="56" height="76" rx="4" fill="currentColor" />
            <rect x="30" y="20" width="40" height="46" rx="2" fill="#17191E" />
            <circle cx="50" cy="40" r="11" fill="#E78B83" />
          </svg>
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">Wall art</span>
          <span>
            <span className="block font-display text-4xl font-extrabold tracking-tight">Posters</span>
            <span className="mt-2 inline-flex items-center gap-1.5 text-sm text-paper/80">
              Browse posters <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-1" />
            </span>
          </span>
        </Link>
        <Link
          href="/products?type=sticker"
          className="group relative flex min-h-56 flex-col justify-between overflow-hidden rounded-3xl bg-gold p-7 text-ink transition-transform duration-300 hover:-translate-y-0.5"
        >
          <svg className="absolute -right-4 -top-4 size-48 text-ink transition-transform duration-500 group-hover:-rotate-6" viewBox="0 0 100 100" aria-hidden="true">
            <path d="M18 28a12 12 0 0 1 12-12h40a12 12 0 0 1 12 12v36a12 12 0 0 1-12 12H56L38 92V76H30a12 12 0 0 1-12-12V28Z" fill="currentColor" />
            <circle cx="50" cy="44" r="14" fill="#E78B83" />
            <circle cx="50" cy="44" r="6" fill="#F5F1E8" />
          </svg>
          <span className="text-xs font-semibold uppercase tracking-[0.18em] text-ink/70">Laptops · phones · bottles</span>
          <span>
            <span className="block font-display text-4xl font-extrabold tracking-tight">Stickers</span>
            <span className="mt-2 inline-flex items-center gap-1.5 text-sm text-ink/80">
              Browse stickers <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-1" />
            </span>
          </span>
        </Link>
      </div>
    </section>
  );
}

export async function ProductShelf({
  eyebrow,
  title,
  subtitle,
  filters,
  href,
  priorityCount = 0,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  filters: ProductFilters;
  href: string;
  priorityCount?: number;
}) {
  const { items } = await listProducts({ ...filters, pageSize: 8 });
  if (items.length === 0) return null;
  return (
    <section className="container-page py-16 sm:py-20" aria-labelledby={`shelf-${eyebrow}`}>
      <SectionHeading
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        action={
          <ButtonLink href={href} variant="outline" size="sm">
            View all <ArrowRightIcon size={15} />
          </ButtonLink>
        }
      />
      <div className="mt-9">
        <ProductGrid products={items} priorityCount={priorityCount} />
      </div>
    </section>
  );
}

export function ShelfSkeleton() {
  return (
    <section className="container-page py-16 sm:py-20" aria-hidden="true">
      <div className="skeleton h-9 w-72 rounded" />
      <div className="mt-9">
        <ProductGridSkeleton count={4} />
      </div>
    </section>
  );
}

/** Shown only while the catalogue has no published product at all. */
export async function EmptyCatalogNotice() {
  const { total } = await listProducts({ pageSize: 1 });
  if (total > 0) return null;
  return (
    <section className="container-page py-16">
      <EmptyState
        title="Our first pieces are on their way"
        icon={<SparkleIcon size={22} />}
        action={
          <ButtonLink href="/create" variant="gold">
            Create your own artwork
          </ButtonLink>
        }
      >
        The shop is being stocked right now. In the meantime you can turn one of your own photos into a clean vector graphic — and ask us to print it.
      </EmptyState>
    </section>
  );
}

export function PreviewPromo() {
  return (
    <section className="bg-ink py-16 text-paper sm:py-24" aria-labelledby="preview-promo">
      <div className="container-page grid items-center gap-12 lg:grid-cols-2">
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-gold">Try it in your space</p>
          <h2 id="preview-promo" className="font-display text-3xl font-extrabold tracking-tight text-balance sm:text-5xl">
            See it on your wall before you order.
          </h2>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-paper/75 text-pretty">
            Upload a photo of your bedroom wall, your laptop or your phone. We find the surface for you, you drag the poster or sticker into place — with
            perspective, shadows and lighting matched to your photo.
          </p>
          <ul className="mt-7 space-y-3 text-[15px] text-paper/85">
            {[
              "Runs in your browser — your photo never has to leave your device",
              "Place several pieces, resize, rotate and fix the perspective",
              "Optional real-size mode, so an A2 poster looks like an A2 poster",
            ].map((t) => (
              <li key={t} className="flex gap-3">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-gold" />
                {t}
              </li>
            ))}
          </ul>
          <ButtonLink href="/preview" variant="gold" size="lg" className="mt-9">
            <EyeIcon size={18} /> Open the preview studio
          </ButtonLink>
        </div>
        <div className="rounded-[2rem] bg-paper/5 p-3 ring-1 ring-paper/10">
          <RoomSketch />
        </div>
      </div>
    </section>
  );
}

export function CreatePromo() {
  return (
    <section className="container-page py-16 sm:py-24" aria-labelledby="create-promo">
      <div className="grid items-center gap-10 rounded-[2rem] bg-paper-white p-8 shadow-card ring-1 ring-ink/5 sm:p-12 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-gold-deep">Create your own artwork</p>
          <h2 id="create-promo" className="font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
            Turn your photo into clean vector art.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-ink-muted text-pretty">
            Drop in a rough, pixelated or low-resolution picture. Our studio rebuilds it as crisp vector shapes that keep your subject, composition and
            colours — ready to export as SVG, PDF, PNG or JPEG, or to print as a personalised poster or sticker.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <ButtonLink href="/create" size="lg">
              Open the studio <ArrowRightIcon size={18} />
            </ButtonLink>
          </div>
          <p className="mt-4 text-sm text-ink-muted">Everything runs in your browser. Nothing is uploaded unless you choose to share it with us.</p>
        </div>
        <div className="mx-auto w-full max-w-lg rounded-3xl bg-paper p-5 ring-1 ring-ink/5">
          <PixelToVector />
        </div>
      </div>
    </section>
  );
}

export async function CollectionsStrip() {
  const collections = (await listCollections()).slice(0, 4);
  if (collections.length === 0) return null;
  return (
    <section className="container-page pb-16 sm:pb-24" aria-labelledby="collections-strip">
      <SectionHeading
        eyebrow="Curated"
        title="Collections"
        subtitle="Themed sets that look good together."
        action={
          <ButtonLink href="/collections" variant="outline" size="sm">
            All collections <ArrowRightIcon size={15} />
          </ButtonLink>
        }
      />
      <ul className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {collections.map((c) => (
          <li key={c.id}>
            <Link
              href={`/collections/${c.slug}`}
              className="group relative flex aspect-[4/3] items-end overflow-hidden rounded-2xl bg-gradient-to-br from-sky/60 via-paper-deep to-gold/50 p-5 ring-1 ring-ink/5"
            >
              {c.imageUrl && <Image src={c.imageUrl} alt="" fill sizes="(min-width: 1024px) 22vw, 90vw" quality={75} className="object-cover transition duration-500 group-hover:scale-[1.04]" />}
              <span className="absolute inset-0 bg-gradient-to-t from-ink/70 via-ink/10 to-transparent" aria-hidden="true" />
              <span className="relative text-paper">
                <span className="block font-display text-xl font-bold tracking-tight">{c.name}</span>
                <span className="text-xs text-paper/80">
                  {c.productCount} {c.productCount === 1 ? "piece" : "pieces"}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OrderSteps() {
  const steps = [
    { n: 1, title: "Pick your pieces", text: "Choose sizes and materials, add them to your cart and preview them in your space." },
    { n: 2, title: "Send your cart on WhatsApp", text: "Your cart becomes a ready-to-send message with your items, prices and delivery details. You press Send." },
    { n: 3, title: "We confirm in the chat", text: "We reply to confirm availability, delivery and payment. Nothing is ordered until we confirm with you." },
  ];
  return (
    <section className="container-page pb-4" aria-labelledby="how-it-works">
      <SectionHeading eyebrow="Ordering" title="No account. No checkout form. Just a chat." as="h2" />
      <ol className="mt-9 grid gap-4 md:grid-cols-3">
        {steps.map((s) => (
          <li key={s.n} className="rounded-3xl bg-paper-white p-7 ring-1 ring-ink/5">
            <span className="flex size-10 items-center justify-center rounded-full bg-gold font-display text-lg font-extrabold">{s.n}</span>
            <h3 className="mt-5 font-display text-xl font-bold tracking-tight">{s.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted text-pretty">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
