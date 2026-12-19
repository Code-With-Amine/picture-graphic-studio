import Image from "next/image";
import { ArtAtlas, ArtDune, ArtTide, LeafShadow, Sparkle, StickerHolo, StickerSpark } from "@/components/brand/artworks";
import { Orb } from "@/components/brand/Orb";
import { PointerField } from "@/components/brand/PointerField";
import { Print } from "@/components/brand/Print";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/ui/icons";
import { getStoreSettings, listProducts } from "@/lib/data/catalog";
import type { StoreSettings } from "@/lib/data/types";

type HeroImage = { url: string; alt: string };

function ProductArt({ image, priority = false }: { image: HeroImage; priority?: boolean }) {
  return <Image src={image.url} alt="" fill preload={priority} fetchPriority={priority ? "high" : undefined} sizes="(min-width: 1024px) 240px, 40vw" quality={80} className="object-cover" />;
}

/**
 * The hero stage: the orb (sphere, glass stream, gold orbit) with prints floating at different
 * depths around it. Prints behind the orb sit under its canvas, so the glass ribbon passes in
 * front of them; the framed print in front overlaps the ribbon. Each layer drifts with the pointer
 * (`translate`) and opens out as the page scrolls (`transform`, scroll-driven CSS).
 */
function HeroStage({ heroImage, images }: { heroImage: HeroImage | null; images: HeroImage[] }) {
  const front = heroImage ?? images[0] ?? null;
  const back = heroImage ? images : images.slice(1);
  return (
    <PointerField className="relative mx-auto aspect-square w-full max-w-[40rem] [--mx:0] [--my:0]">
      {/* Soft studio glow and dappled window light. */}
      <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(closest-side,rgb(243_230_199/0.9),rgb(244_221_215/0.55)_55%,transparent)] blur-2xl" aria-hidden="true" />
      <LeafShadow className="absolute -right-[12%] -top-[10%] h-[70%] w-[85%] opacity-[0.09] mix-blend-multiply" />

      {/* Back prints. */}
      <div className="sd-hero-a absolute left-[3%] top-[13%] w-[33%]" style={{ translate: "calc(var(--mx) * -10px) calc(var(--my) * -8px)" }}>
        <Print className="-rotate-[9deg]">{back[0] ? <ProductArt image={back[0]} /> : <ArtDune />}</Print>
      </div>
      <div className="sd-hero-c absolute right-[5%] top-[4%] w-[27%]" style={{ translate: "calc(var(--mx) * -6px) calc(var(--my) * -5px)" }}>
        <Print className="rotate-[8deg]">{back[1] ? <ProductArt image={back[1]} /> : <ArtTide />}</Print>
      </div>

      {/* Contact shadow and a faint caustic under the sphere. */}
      <div
        className="absolute bottom-[11%] left-1/2 h-[9%] w-[46%] -translate-x-1/2 rounded-[50%] blur-md"
        style={{ background: "radial-gradient(closest-side, rgb(74 56 24 / 0.2), rgb(231 139 131 / 0.08) 60%, transparent)" }}
        aria-hidden="true"
      />

      <Orb className="absolute -inset-[3%] z-10" />

      {/* Front print, overlapping the stream. */}
      <div className="sd-hero-b absolute bottom-[3%] right-[3%] z-20 w-[28%]" style={{ translate: "calc(var(--mx) * 14px) calc(var(--my) * 10px)" }}>
        <Print frame="ink" className="rotate-[5deg]">
          {front ? <ProductArt image={front} priority /> : <ArtAtlas />}
        </Print>
        <StickerHolo className="absolute -right-[14%] -top-[11%] w-[44%] rotate-12" />
      </div>

      <div className="sd-hero-d absolute left-[14%] top-[58%] z-20 w-[11%]" style={{ translate: "calc(var(--mx) * 18px) calc(var(--my) * 14px)" }}>
        <StickerSpark className="w-full rotate-12" />
      </div>
      <Sparkle className="absolute right-[30%] top-[20%] z-20 w-[4.5%] animate-twinkle text-gold" />
      <Sparkle className="absolute bottom-[30%] left-[36%] z-20 w-[2.6%] animate-twinkle text-gold [animation-delay:-2.2s]" />
    </PointerField>
  );
}

const DEFAULT_SUBTITLE = "Discover inspiring art, create something unique, and bring your ideas to life.";

export function Hero({ settings, images = [] }: { settings: StoreSettings; images?: HeroImage[] }) {
  // The owner's own hero texts (Admin → Store settings) win; otherwise the brand line.
  const custom = settings.heroTitle?.trim();
  const heroImage = settings.heroImageUrl ? { url: settings.heroImageUrl, alt: "" } : null;
  return (
    <section className="relative isolate overflow-hidden" aria-labelledby="hero-title">
      <div className="grain absolute inset-0 -z-10 opacity-70" aria-hidden="true" />
      <div className="container-page grid items-center gap-6 pb-10 pt-10 sm:pt-14 lg:min-h-[calc(100svh-4.5rem)] lg:grid-cols-[1fr_1.08fr] lg:gap-4 lg:py-12">
        <div className="sd-hero-copy relative z-10">
          <div className="animate-fade-up">
          <p className="mat-frost mb-7 inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-ink-soft">
            <Sparkle className="size-3.5 text-gold" /> {settings.heroEyebrow || "Posters · Stickers · Creator Studio"}
          </p>
          <h1 id="hero-title" className="h-display text-[3.2rem] sm:text-7xl xl:text-[5.6rem]">
            {custom ? (
              custom
            ) : (
              <>
                Your world.
                <span className="mt-1 block font-[330] text-ink/85">
                  Your <span className="relative whitespace-nowrap">creativity.<OrbitUnderline /></span>
                </span>
              </>
            )}
          </h1>
          <p className="mt-7 max-w-md text-lg leading-relaxed text-ink-muted text-pretty sm:text-xl">{settings.heroSubtitle || DEFAULT_SUBTITLE}</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <ButtonLink href="/products" size="lg">
              Explore the collection <ArrowRightIcon size={18} />
            </ButtonLink>
            <ButtonLink href="/create" size="lg" variant="outline">
              Start creating
            </ButtonLink>
          </div>
          <ul className="mt-10 flex flex-wrap gap-2 text-[13px] font-medium text-ink-soft">
            {["No account needed", "Prices in MAD", "Order on WhatsApp"].map((t) => (
              <li key={t} className="mat-satin rounded-full px-3 py-1.5">
                {t}
              </li>
            ))}
          </ul>
          </div>
        </div>
        <HeroStage heroImage={heroImage} images={images} />
      </div>
    </section>
  );
}

/** A hand-drawn gold orbit under the last word. */
function OrbitUnderline() {
  return (
    <svg className="absolute -bottom-[0.14em] left-[-4%] h-[0.32em] w-[108%] overflow-visible" viewBox="0 0 200 20" preserveAspectRatio="none" aria-hidden="true">
      <path d="M4 13 C 50 3 140 2 196 9 C 150 16 70 18 30 15" fill="none" stroke="#D9B978" strokeWidth="2.4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Reads the owner's hero texts/image; without a hero image it borrows featured posters' photos. */
export async function HeroWithData() {
  const settings = await getStoreSettings();
  const featured = await listProducts({ featuredOnly: true, type: "poster", pageSize: 3 });
  const images = featured.items.flatMap((p) => (p.imageUrl ? [{ url: p.imageUrl, alt: p.imageAlt }] : []));
  return <Hero settings={settings} images={images} />;
}
