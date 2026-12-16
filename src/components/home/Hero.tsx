import Image from "next/image";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon, EyeIcon, SparkleIcon } from "@/components/ui/icons";
import { listProducts, getStoreSettings } from "@/lib/data/catalog";
import { STORE_DEFAULTS } from "@/lib/data/mappers";
import type { StoreSettings } from "@/lib/data/types";
import { ArtSphere, ArtSunset, ArtWaves } from "./art";

const ARTS = [ArtSphere, ArtSunset, ArtWaves];
const FRAMES = [
  "left-[2%] top-[8%] w-[46%] -rotate-6",
  "left-[27%] top-[22%] z-10 w-[50%] rotate-2",
  "right-[2%] top-[5%] w-[44%] rotate-[8deg]",
];

function HeroVisual({ heroImageUrl, images }: { heroImageUrl: string | null; images: { url: string; alt: string }[] }) {
  if (heroImageUrl) {
    return (
      <div className="relative mx-auto aspect-[4/5] w-full max-w-[460px] overflow-hidden rounded-[2rem] shadow-lift ring-1 ring-ink/10">
        <Image src={heroImageUrl} alt="" fill priority sizes="(min-width: 1024px) 460px, 90vw" quality={85} className="object-cover" />
      </div>
    );
  }
  return (
    <div className="relative mx-auto aspect-[5/6] w-full max-w-[520px]" aria-hidden="true">
      <div className="absolute inset-[6%] rounded-full bg-gold/25 blur-3xl" />
      {FRAMES.map((cls, i) => {
        const Art = ARTS[i];
        const image = images[i];
        return (
          <div key={cls} className={`absolute aspect-[4/5] overflow-hidden rounded-xl bg-paper-white shadow-lift ring-4 ring-paper-white ${cls}`}>
            {image ? (
              <Image src={image.url} alt="" fill priority={i === 1} sizes="(min-width: 1024px) 260px, 45vw" quality={75} className="object-cover" />
            ) : (
              <Art />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Hero({ settings, images = [] }: { settings: StoreSettings; images?: { url: string; alt: string }[] }) {
  const title = settings.heroTitle || settings.tagline || STORE_DEFAULTS.tagline;
  const subtitle =
    settings.heroSubtitle ||
    "Posters and stickers for your walls, laptops and phones. See any piece in your own space before you order — then send your cart on WhatsApp.";
  return (
    <section className="relative overflow-hidden">
      <div className="grain absolute inset-0 -z-10" aria-hidden="true" />
      <div className="container-page grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:py-24">
        <div className="animate-fade-up">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-gold">
            <SparkleIcon size={14} /> {settings.heroEyebrow || "Posters · Stickers · Made to personalise"}
          </p>
          <h1 className="font-display text-[2.75rem] font-extrabold leading-[1.02] tracking-tight text-balance sm:text-6xl lg:text-7xl">{title}</h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-muted text-pretty">{subtitle}</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <ButtonLink href="/products" size="lg">
              Shop the collection <ArrowRightIcon size={18} />
            </ButtonLink>
            <ButtonLink href="/preview" size="lg" variant="outline">
              <EyeIcon size={18} /> Try it in your space
            </ButtonLink>
          </div>
          <ul className="mt-10 flex flex-wrap gap-x-7 gap-y-2 text-sm text-ink-muted">
            <li>No account needed</li>
            <li>Prices in MAD</li>
            <li>Order through a WhatsApp chat</li>
          </ul>
        </div>
        <HeroVisual heroImageUrl={settings.heroImageUrl} images={images} />
      </div>
    </section>
  );
}

/** Reads the owner's hero texts/image and, when there is no hero image, borrows featured products. */
export async function HeroWithData() {
  const settings = await getStoreSettings();
  const featured = settings.heroImageUrl ? null : await listProducts({ featuredOnly: true, pageSize: 3 });
  const images = (featured?.items ?? []).flatMap((p) => (p.imageUrl ? [{ url: p.imageUrl, alt: p.imageAlt }] : []));
  return <Hero settings={settings} images={images} />;
}
