import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ArtAtlas, ArtBloom, ArtDune, ArtNight, ArtOrbit, ArtTide, LeafShadow, Sparkle, StickerHolo, StickerMorocco, StickerSpark, StickerWave } from "@/components/brand/artworks";
import { Orb } from "@/components/brand/Orb";
import { Print } from "@/components/brand/Print";
import { CollectionGallery } from "@/components/shop/CollectionCards";
import { ProductCard, ProductGridSkeleton } from "@/components/shop/ProductCard";
import { ButtonLink } from "@/components/ui/button";
import { ArrowRightIcon, EyeIcon, SparkleIcon } from "@/components/ui/icons";
import { EmptyState, SectionHeading } from "@/components/ui/section";
import { listCollections, listProducts } from "@/lib/data/catalog";
import { CompareSlider } from "./CompareSlider";
import { PixelScene, VectorScene } from "./VectorDemo";

/* =========================================================================
   The world: six ways in, strung along an orbit.
   ========================================================================= */

const PILLARS = [
  { name: "Discover", text: "Posters and stickers worth a second look.", href: "/products", sphere: "gold" },
  { name: "Create", text: "Turn a photo into clean vector art.", href: "/create", sphere: "sky" },
  { name: "Share", text: "Export framed for posts, stories and Reels.", href: "/create", sphere: "blush" },
  { name: "Connect", text: "Order through a real WhatsApp chat.", href: "/cart", sphere: "pearl" },
  { name: "Experience", text: "Try any piece on your own wall first.", href: "/preview", sphere: "sky" },
  { name: "Own", text: "Real prints and stickers, made to keep.", href: "/products", sphere: "gold" },
] as const;

const SPHERES: Record<(typeof PILLARS)[number]["sphere"], string> = {
  gold: "radial-gradient(circle at 34% 30%, #fff 0 7%, #f3e6c7 26%, #d9b978 66%, #a8813a)",
  sky: "radial-gradient(circle at 34% 30%, #fff 0 7%, #dae4f5 26%, #7896d4 68%, #4d68a8)",
  blush: "radial-gradient(circle at 34% 30%, #fff 0 7%, #f6d3ce 26%, #e78b83 68%, #b9584f)",
  pearl: "radial-gradient(circle at 34% 30%, #fff 0 9%, transparent 30%), conic-gradient(from 200deg, #f2b8b1, #c9b6f0, #9fb8e8, #a9e0d2, #ead08f, #f2b8b1)",
};

// The six spheres sit on a parabola that peaks in the middle; the line is drawn through them.
const ARC_OFFSETS = [36, 12, 0, 0, 12, 36];
const ARC_PATH = (() => {
  const y = (x: number) => 22 + 0.000144 * (x - 600) ** 2;
  let d = `M-20 ${y(-20).toFixed(1)}`;
  for (let x = 30; x <= 1220; x += 50) d += ` L${x} ${y(x).toFixed(1)}`;
  return d;
})();

export function Pillars() {
  return (
    <section className="relative py-16 sm:py-24" aria-labelledby="pillars-title">
      <div className="container-page">
        <div className="mx-auto max-w-2xl text-center">
          <p className="eyebrow">The StreamSphere world</p>
          <h2 id="pillars-title" className="h-section mt-3 text-[2.15rem] sm:text-5xl">
            Everything orbits around you.
          </h2>
        </div>
        <div className="relative mt-14">
          <svg className="pointer-events-none absolute inset-x-0 top-0 hidden h-24 w-full lg:block" viewBox="0 0 1200 96" preserveAspectRatio="none" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="pillar-orbit" x1="0" x2="1" y1="0" y2="0">
                <stop offset="0" stopColor="#D9B978" stopOpacity="0" />
                <stop offset="0.2" stopColor="#D9B978" />
                <stop offset="0.5" stopColor="#E78B83" stopOpacity="0.8" />
                <stop offset="0.8" stopColor="#7896D4" stopOpacity="0.8" />
                <stop offset="1" stopColor="#7896D4" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path className="sd-draw" pathLength={1} d={ARC_PATH} stroke="url(#pillar-orbit)" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
          </svg>
          <ul className="relative grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
            {PILLARS.map((p, i) => (
              <li key={p.name} className="sd-rise" style={{ "--arc": `${ARC_OFFSETS[i]}px` } as CSSProperties}>
                <Link href={p.href} className="group flex flex-col items-center rounded-2xl px-2 pb-2 text-center lg:pt-[var(--arc)]">
                  <span
                    className="size-11 rounded-full shadow-[0_10px_18px_-8px_rgb(74_56_24/0.5)] transition-transform duration-500 ease-spring group-hover:-translate-y-1.5 group-hover:scale-110 motion-reduce:transform-none"
                    style={{ background: SPHERES[p.sphere] }}
                    aria-hidden="true"
                  />
                  <span className="h-section mt-4 text-2xl transition-colors group-hover:text-sky-deep">{p.name}</span>
                  <span className="mt-1.5 max-w-[12rem] text-sm leading-snug text-ink-muted text-pretty">{p.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* =========================================================================
   Discover: an editorial, asymmetric gallery — type tiles, then real products.
   ========================================================================= */

function PosterTile({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/products?type=poster"
      className={`sd-depth group lift relative isolate flex min-h-[24rem] flex-col overflow-hidden rounded-[2rem] p-7 shadow-paper ring-1 ring-ink/5 sm:min-h-[27rem] sm:p-9 ${className}`}
      style={{ background: "linear-gradient(172deg, #f1e9d8, #e5dac2)" }}
    >
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(60%_55%_at_72%_18%,rgb(255_255_255/0.6),transparent)]" aria-hidden="true" />
      <LeafShadow className="absolute -right-[8%] -top-[18%] -z-10 h-[85%] w-[75%] opacity-[0.17] mix-blend-multiply" />
      <div className="relative z-10 max-w-[15rem]">
        <p className="eyebrow">Wall art</p>
        <span className="h-section mt-2 block text-5xl">Posters</span>
        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft">
          Browse posters <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-1" />
        </span>
      </div>
      {/* Prints leaning on a picture ledge. */}
      <div className="absolute bottom-[21%] left-[30%] w-[31%] transition-transform duration-700 ease-soft group-hover:-translate-y-2" aria-hidden="true">
        <Print frame="oak" className="origin-bottom -rotate-[2.5deg]">
          <ArtBloom />
        </Print>
      </div>
      <div className="absolute bottom-[21%] left-[63%] w-[24%] transition-transform delay-75 duration-700 ease-soft group-hover:-translate-y-1.5" aria-hidden="true">
        <Print className="origin-bottom rotate-[3deg]">
          <ArtNight />
        </Print>
      </div>
      <div className="absolute bottom-[21%] left-[87%] w-[14%] transition-transform delay-150 duration-700 ease-soft group-hover:-translate-y-1" aria-hidden="true">
        <Print frame="white" className="origin-bottom rotate-[1deg]">
          <ArtTide />
        </Print>
      </div>
      <div
        className="absolute bottom-[17.5%] left-[24%] right-[-2%] h-[3.6%] rounded-[3px] shadow-[0_12px_18px_-8px_rgb(74_56_24/0.45)]"
        style={{ background: "linear-gradient(180deg, #e2c590, #b8935a)" }}
        aria-hidden="true"
      />
    </Link>
  );
}

function StickerTile({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/products?type=sticker"
      className={`sd-depth group lift relative isolate flex min-h-[19rem] flex-col overflow-hidden rounded-[2rem] p-7 shadow-paper ring-1 ring-ink/5 sm:p-9 ${className}`}
      style={{ background: "linear-gradient(158deg, #dde6f5, #edf0f5 58%, #f4ddd7)" }}
    >
      <div className="relative z-10 max-w-[12rem]">
        <p className="eyebrow !text-sky-deep">Laptops · phones · bottles</p>
        <span className="h-section mt-2 block text-5xl">Stickers</span>
        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft">
          Browse stickers <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-1" />
        </span>
      </div>
      <div aria-hidden="true">
        <StickerWave className="absolute bottom-[10%] right-[30%] w-[30%] -rotate-[10deg] transition-transform duration-700 ease-spring group-hover:-translate-y-2 group-hover:-rotate-[14deg]" />
        <StickerHolo className="absolute right-[6%] top-[10%] w-[30%] rotate-[8deg] transition-transform duration-700 ease-spring group-hover:-translate-y-3 group-hover:rotate-[14deg]" />
        <StickerSpark className="absolute bottom-[38%] right-[8%] w-[15%] rotate-12 transition-transform duration-700 ease-spring group-hover:-translate-y-2" />
        <StickerMorocco className="absolute bottom-[7%] right-[2%] w-[30%] rotate-[4deg] transition-transform duration-700 ease-spring group-hover:-translate-y-1" />
      </div>
    </Link>
  );
}

function CollectionsTile({ className = "" }: { className?: string }) {
  return (
    <Link href="/collections" className={`sd-depth group lift mat-paper relative isolate flex min-h-[15rem] flex-col overflow-hidden rounded-[2rem] p-7 ring-1 ring-ink/5 sm:p-9 ${className}`}>
      <div className="relative z-10 max-w-[12rem]">
        <p className="eyebrow">Curated sets</p>
        <span className="h-section mt-2 block text-4xl">Collections</span>
        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft">
          Pieces that belong together <ArrowRightIcon size={16} className="transition-transform group-hover:translate-x-1" />
        </span>
      </div>
      <div className="absolute bottom-[-8%] right-[10%] w-[30%]" aria-hidden="true">
        <Print className="absolute inset-x-0 bottom-0 origin-bottom -rotate-[14deg] transition-transform duration-700 ease-soft group-hover:-rotate-[20deg]">
          <ArtTide />
        </Print>
        <Print className="absolute inset-x-0 bottom-0 origin-bottom rotate-[12deg] transition-transform duration-700 ease-soft group-hover:rotate-[19deg]">
          <ArtDune />
        </Print>
        <Print className="relative origin-bottom transition-transform duration-700 ease-soft group-hover:-translate-y-2">
          <ArtOrbit />
        </Print>
      </div>
    </Link>
  );
}

export async function DiscoverGallery() {
  const [featured, latest] = await Promise.all([listProducts({ featuredOnly: true, sort: "featured", pageSize: 6 }), listProducts({ sort: "newest", pageSize: 6 })]);
  const seen = new Set<string>();
  const picks = [...featured.items, ...latest.items].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true))).slice(0, 6);
  return (
    <section id="discover" className="container-page scroll-mt-24 py-16 sm:py-24" aria-labelledby="discover-title">
      <SectionHeading
        id="discover-title"
        eyebrow="Discover"
        title="Find the piece that feels like you."
        subtitle="Wall art and stickers, chosen with care. Every size, material and price is on the product page."
        action={
          <ButtonLink href="/products" variant="outline" size="sm">
            Shop everything <ArrowRightIcon size={15} />
          </ButtonLink>
        }
      />
      <div className="mt-12 grid gap-5 lg:grid-cols-12">
        <PosterTile className="lg:col-span-7 lg:row-span-2" />
        <StickerTile className="lg:col-span-5" />
        <CollectionsTile className="lg:col-span-5" />
      </div>
      {picks.length > 0 && (
        <div className="mt-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h3 className="h-section text-3xl sm:text-4xl">{featured.items.length > 0 ? "Featured and new" : "New in the shop"}</h3>
            <Link href="/products?sort=newest" className="inline-flex min-h-9 items-center gap-1.5 rounded-full text-sm font-semibold text-ink-soft hover:text-ink">
              View all new pieces <ArrowRightIcon size={15} />
            </Link>
          </div>
          <ul className="mt-9 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3 lg:gap-x-8">
            {picks.map((p, i) => (
              <li key={p.id} className={`sd-depth ${i % 3 === 1 ? "lg:mt-16" : ""}`}>
                <ProductCard product={p} priority={i < 2} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Placeholder for a row of product cards (used under a product page while related pieces load). */
export function ShelfSkeleton() {
  return (
    <section className="container-page py-16 sm:py-20" aria-hidden="true">
      <div className="skeleton h-9 w-72 rounded-full" />
      <div className="mt-9">
        <ProductGridSkeleton count={4} />
      </div>
    </section>
  );
}

export function DiscoverSkeleton() {
  return (
    <section className="container-page py-16 sm:py-24" aria-hidden="true">
      <div className="skeleton h-10 w-80 max-w-full rounded-lg" />
      <div className="mt-12 grid gap-5 lg:grid-cols-12">
        <div className="skeleton min-h-[27rem] rounded-[2rem] lg:col-span-7 lg:row-span-2" />
        <div className="skeleton min-h-[19rem] rounded-[2rem] lg:col-span-5" />
        <div className="skeleton min-h-[15rem] rounded-[2rem] lg:col-span-5" />
      </div>
      <div className="mt-20">
        <ProductGridSkeleton count={3} />
      </div>
    </section>
  );
}

/** Shown only while the catalogue has no published product at all. */
export async function EmptyCatalogNotice() {
  const { total } = await listProducts({ pageSize: 1 });
  if (total > 0) return null;
  return (
    <section className="container-page pb-16">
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

/* =========================================================================
   Posters & stickers: a flat artwork becomes a dimensional print, then stickers.
   Pinned and scroll-driven on large screens; a still composition everywhere else.
   ========================================================================= */

const STORY_STEPS = [
  { title: "Choose a piece", text: "Browse the collection — or bring your own artwork from Creator Studio." },
  { title: "Printed as a real poster", text: "Pick the size and material on the product page. Every option shows its price before you add it." },
  { title: "Or cut into stickers", text: "For laptops, phones, bottles and notebooks — wherever you want a little colour." },
];

type StickerVars = CSSProperties & { "--r": string; "--fx": string; "--fy": string; "--fr": string };
const STORY_STICKERS: { el: (cls: string, style: StickerVars) => ReactNode; cls: string; vars: StickerVars }[] = [
  { el: (c, s) => <StickerMorocco className={c} style={s} />, cls: "left-[2%] top-[10%] w-[27%]", vars: { "--r": "-8deg", "--fx": "-120px", "--fy": "-70px", "--fr": "-40deg" } },
  { el: (c, s) => <StickerSpark className={c} style={s} />, cls: "right-[6%] top-[6%] w-[14%]", vars: { "--r": "14deg", "--fx": "110px", "--fy": "-80px", "--fr": "70deg" } },
  { el: (c, s) => <StickerWave className={c} style={s} />, cls: "left-[4%] bottom-[12%] w-[23%]", vars: { "--r": "-10deg", "--fx": "-110px", "--fy": "90px", "--fr": "-30deg" } },
  { el: (c, s) => <StickerHolo className={c} style={s} />, cls: "right-[4%] bottom-[10%] w-[24%]", vars: { "--r": "9deg", "--fx": "120px", "--fy": "100px", "--fr": "50deg" } },
];

export function PrintStory() {
  return (
    <section className="sd-story relative" aria-labelledby="story-title">
      <div className="sd-story-pin flex items-center py-16 sm:py-24">
        <div className="container-page grid items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <p className="eyebrow eyebrow-rule">Posters & stickers</p>
            <h2 id="story-title" className="h-section mt-3 text-[2.15rem] sm:text-5xl">
              From screen to something you can hold.
            </h2>
            <ol className="mt-10 space-y-7">
              {STORY_STEPS.map((s, i) => (
                <li key={s.title} className="sd-story-step flex gap-5">
                  <span className="font-serif text-3xl font-[350] leading-none text-gold-deep" aria-hidden="true">
                    0{i + 1}
                  </span>
                  <span>
                    <span className="block font-display text-lg font-semibold">{s.title}</span>
                    <span className="mt-1 block max-w-sm text-[15px] leading-relaxed text-ink-muted text-pretty">{s.text}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="mt-10 flex flex-wrap gap-3">
              <ButtonLink href="/products?type=poster">
                Shop posters <ArrowRightIcon size={16} />
              </ButtonLink>
              <ButtonLink href="/products?type=sticker" variant="outline">
                Shop stickers
              </ButtonLink>
            </div>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[34rem]" aria-hidden="true">
            <div className="absolute inset-[4%] rounded-full bg-[radial-gradient(closest-side,rgb(243_230_199/0.85),rgb(218_228_245/0.35)_65%,transparent)] blur-xl" />
            {/* The print's shadow on the wall appears as it becomes an object. */}
            <div className="sd-story-shadow absolute left-[30%] top-[20%] h-[62%] w-[44%] rounded-sm bg-[rgb(74_56_24/0.3)] blur-2xl" style={{ translate: "8% 8%" }} />
            <div className="absolute left-[27%] top-[12%] w-[46%]">
              <div className="sd-story-art relative [transform-style:preserve-3d]" style={{ transform: "perspective(1400px) rotateY(-22deg) rotateX(6deg) translateZ(40px)" }}>
                <div className="sd-story-frame absolute -inset-[8%] rounded-[4px] shadow-float" style={{ background: "linear-gradient(135deg, #ecd8ab, #c9a466 42%, #e5c993 70%, #b8935a)" }}>
                  <div className="absolute inset-[5.5%] bg-[#fffdf8] shadow-[inset_0_1px_3px_rgb(74_56_24/0.3)]" />
                </div>
                <div className="relative aspect-[300/424] overflow-hidden bg-[#fffdf8]">
                  <ArtAtlas />
                  <div className="pointer-events-none absolute inset-0 mix-blend-soft-light" style={{ background: "linear-gradient(118deg, rgb(255 255 255 / 0.45), transparent 36%, transparent 64%, rgb(255 255 255 / 0.16))" }} />
                </div>
                {/* While it is still "on screen": a pixel grid and a selection box. */}
                <div className="sd-story-flat absolute inset-0 opacity-0">
                  <div className="absolute inset-0 bg-[repeating-linear-gradient(0deg,rgb(23_25_30/0.06)_0_1px,transparent_1px_4px),repeating-linear-gradient(90deg,rgb(23_25_30/0.06)_0_1px,transparent_1px_4px)]" />
                  <div className="absolute -inset-1.5 border border-dashed border-sky-deep" />
                  {["-left-2.5 -top-2.5", "-right-2.5 -top-2.5", "-bottom-2.5 -left-2.5", "-bottom-2.5 -right-2.5"].map((p) => (
                    <span key={p} className={`absolute size-3 rounded-[3px] border-2 border-sky-deep bg-paper-white ${p}`} />
                  ))}
                </div>
              </div>
            </div>
            {STORY_STICKERS.map((s, i) => (
              <div key={i} className={`absolute ${s.cls}`}>
                {s.el("sd-story-stk w-full", { ...s.vars, transform: "rotate(var(--r))" })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================================
   Creator Studio
   ========================================================================= */

const STUDIO_FEATURES = [
  "Detail, colour and smoothness controls, with ready-made presets",
  "Before / after comparison and background removal",
  "Frames for posts, stories, Reels and print sizes",
  "Export as SVG, PDF, PNG or JPEG — or order it as a personalised print",
];

export function StudioIntro() {
  return (
    <section className="container-page py-16 sm:py-24" aria-labelledby="studio-title">
      <div className="relative isolate overflow-hidden rounded-[2.25rem] p-6 shadow-paper ring-1 ring-ink/5 sm:p-10 lg:p-14" style={{ background: "linear-gradient(160deg, #fbf9f4, #f1ece1)" }}>
        <div className="absolute -right-24 -top-24 -z-10 size-96 rounded-full bg-[radial-gradient(closest-side,rgb(214_224_243/0.9),transparent)] blur-2xl" aria-hidden="true" />
        <div className="absolute -bottom-32 -left-20 -z-10 size-96 rounded-full bg-[radial-gradient(closest-side,rgb(246_211_206/0.8),transparent)] blur-2xl" aria-hidden="true" />
        <div className="grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <p className="eyebrow eyebrow-rule !text-sky-deep">Creator Studio</p>
            <h2 id="studio-title" className="h-section mt-3 text-[2.15rem] sm:text-5xl">
              Your picture, rebuilt as clean vector art.
            </h2>
            <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-ink-muted text-pretty">
              Drop in a rough, pixelated or low-resolution image. Creator Studio traces it into crisp vector shapes that keep your subject, composition and colours.
            </p>
            <ul className="mt-7 space-y-3">
              {STUDIO_FEATURES.map((t) => (
                <li key={t} className="flex gap-3 text-[15px] text-ink-soft">
                  <Sparkle className="mt-1 size-3.5 shrink-0 text-sky" />
                  {t}
                </li>
              ))}
            </ul>
            <ButtonLink href="/create" size="lg" className="mt-9">
              Explore Creator Studio <ArrowRightIcon size={18} />
            </ButtonLink>
            <p className="mt-4 text-sm text-ink-muted">It all runs in your browser — nothing is uploaded unless you choose to share it with us.</p>
          </div>

          <div className="relative mx-auto w-full max-w-xl">
            <div className="absolute -inset-5 -z-10 rounded-[2.5rem] opacity-60 blur-2xl" style={{ background: "conic-gradient(from 180deg, #f4ddd7, #e6def3, #dae4f5, #ddefe6, #f3e6c7, #f4ddd7)" }} aria-hidden="true" />
            <div className="mat-frost rounded-[1.75rem] p-3 sm:p-4">
              <div className="flex items-center gap-2 px-1.5 pb-3" aria-hidden="true">
                <span className="size-2.5 rounded-full bg-blush/80" />
                <span className="size-2.5 rounded-full bg-gold/90" />
                <span className="size-2.5 rounded-full bg-sky/80" />
                <span className="ml-3 text-[11px] font-semibold tracking-wide text-ink-muted">Creator Studio</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                <CompareSlider before={<PixelScene />} after={<VectorScene />} />
                <div className="hidden flex-col gap-4 rounded-2xl bg-paper-white/85 p-3.5 ring-1 ring-ink/5 sm:flex" aria-hidden="true">
                  {[
                    ["Detail", "72%"],
                    ["Smoothness", "58%"],
                  ].map(([label, w]) => (
                    <div key={label}>
                      <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-muted">{label}</span>
                      <span className="mt-2 block h-1 rounded-full bg-ink/10">
                        <span className="block h-full rounded-full bg-[linear-gradient(90deg,#7896d4,#a58ae8,#e58bb8)]" style={{ width: w }} />
                      </span>
                    </div>
                  ))}
                  <div>
                    <span className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-muted">Colours</span>
                    <span className="mt-2 flex flex-wrap gap-1.5">
                      {["#DAE4F5", "#E78B83", "#D9B978", "#C9A35F", "#17191E", "#F5F1E8"].map((c) => (
                        <span key={c} className="size-4 rounded-full ring-1 ring-ink/10" style={{ background: c }} />
                      ))}
                    </span>
                  </div>
                  <div className="mt-auto grid grid-cols-2 gap-1.5">
                    {["SVG", "PDF", "PNG", "JPEG"].map((f, i) => (
                      <span key={f} className={`rounded-lg py-1 text-center text-[10.5px] font-bold ${i === 0 ? "bg-ink text-paper" : "bg-paper-deep text-ink-soft"}`}>
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================================
   Try it in your space
   ========================================================================= */

function Room() {
  return (
    <div className="relative mx-auto aspect-[4/3.15] w-full max-w-2xl overflow-hidden rounded-[2rem] shadow-float ring-1 ring-ink/5" aria-hidden="true">
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, #f0e7d5 0%, #e8ddc7 74%)" }} />
      {/* Sunlight through a window, crossing the wall as you scroll. */}
      <div className="sd-room-light absolute left-[6%] top-[4%] h-[66%] w-[40%]" style={{ transform: "skewX(-14deg)" }}>
        <div className="grid size-full grid-cols-2 gap-[5%] opacity-80 blur-[3px]">
          <div className="bg-[linear-gradient(180deg,rgb(255_251_240/0.85),rgb(255_251_240/0.3))]" />
          <div className="bg-[linear-gradient(180deg,rgb(255_251_240/0.85),rgb(255_251_240/0.3))]" />
        </div>
      </div>
      <LeafShadow className="absolute -left-[4%] -top-[6%] h-[72%] w-[58%] opacity-[0.22] mix-blend-multiply" />
      {/* Floor and skirting. */}
      <div className="absolute inset-x-0 bottom-0 h-[22%]" style={{ background: "linear-gradient(180deg, #d2b88f, #c0a274)" }} />
      <div className="absolute inset-x-0 bottom-[22%] h-[1.8%] bg-[#f8f2e6] shadow-[0_2px_5px_rgb(74_56_24/0.16)]" />
      {/* Sideboard with a vase and books. */}
      <div className="absolute bottom-[12%] left-[44%] h-[20%] w-[50%] rounded-md shadow-[0_18px_26px_-12px_rgb(74_56_24/0.5)]" style={{ background: "linear-gradient(180deg, #ddc195, #c49f68)" }}>
        <div className="absolute inset-x-[4%] top-[18%] h-px bg-[#a9844d]/50" />
        <div className="absolute left-[50%] top-[18%] h-[82%] w-px bg-[#a9844d]/50" />
      </div>
      <div className="absolute bottom-[8%] left-[47%] h-[5%] w-[1.6%] rounded-b-sm bg-[#a9844d]" />
      <div className="absolute bottom-[8%] left-[90%] h-[5%] w-[1.6%] rounded-b-sm bg-[#a9844d]" />
      <div className="absolute bottom-[32%] left-[50%] h-[13%] w-[7%] rounded-t-[45%] rounded-b-md shadow-[inset_-3px_0_6px_rgb(74_56_24/0.18)]" style={{ background: "linear-gradient(90deg, #fbf7ee, #e9dfcc)" }} />
      <svg className="absolute bottom-[43%] left-[46%] h-[26%] w-[16%]" viewBox="0 0 60 100" fill="none">
        <path d="M30 100 C 28 70 22 46 10 20 M30 70 C 36 50 44 36 54 26" stroke="#7a6a4f" strokeWidth="1.4" />
        {[[12, 26], [18, 40], [24, 56], [48, 30], [42, 42]].map(([x, y]) => (
          <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="6" ry="2.6" fill="#9db08a" transform={`rotate(${x < 30 ? -40 : 30} ${x} ${y})`} />
        ))}
      </svg>
      <div className="absolute bottom-[32%] left-[76%] h-[4%] w-[13%] rounded-[2px] bg-blush" />
      <div className="absolute bottom-[36%] left-[77%] h-[3.4%] w-[11%] rounded-[2px] bg-sky" />
      <div className="absolute bottom-[39.4%] left-[76.5%] h-[3.2%] w-[12%] rounded-[2px] bg-[#fbf7ee]" />
      {/* The print, landing on the wall. */}
      <div className="absolute left-[55%] top-[9%] w-[27%]">
        <div className="sd-room-poster relative bg-[#fffdf8] p-[6%]" style={{ boxShadow: "0 2px 3px rgb(60 40 15 / 0.18), 0 18px 30px -14px rgb(60 40 15 / 0.35)" }}>
          <div className="aspect-[300/424] overflow-hidden">
            <ArtBloom />
          </div>
          <div className="sd-room-handles absolute -inset-[6%] border-[1.5px] border-dashed border-sky-deep/80">
            {["-left-1.5 -top-1.5", "-right-1.5 -top-1.5", "-bottom-1.5 -left-1.5", "-bottom-1.5 -right-1.5"].map((p) => (
              <span key={p} className={`absolute size-3 rounded-full border-2 border-sky-deep bg-paper-white ${p}`} />
            ))}
          </div>
        </div>
      </div>
      <div className="mat-frost absolute bottom-[5%] left-[5%] flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold text-ink-soft">
        <span className="size-1.5 rounded-full bg-sky-deep" /> Drag · resize · perspective
      </div>
    </div>
  );
}

export function SpaceSection() {
  return (
    <section className="sd-room relative py-16 sm:py-24" aria-labelledby="space-title">
      <div className="container-page grid items-center gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
        <div>
          <p className="eyebrow eyebrow-rule">Try it in your space</p>
          <h2 id="space-title" className="h-section mt-3 text-[2.15rem] sm:text-5xl">
            See it on your wall before you order.
          </h2>
          <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-ink-muted text-pretty">
            Upload a photo of your wall, your laptop or your phone. We find the surface for you; you drag the poster or sticker into place — with perspective, shadows and lighting matched to
            your photo.
          </p>
          <ul className="mt-7 space-y-3 text-[15px] text-ink-soft">
            {["Runs in your browser — your photo never has to leave your device", "Place several pieces, resize, rotate and fix the perspective", "Optional real-size mode, so an A2 poster looks like an A2 poster"].map((t) => (
              <li key={t} className="flex gap-3">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />
                {t}
              </li>
            ))}
          </ul>
          <ButtonLink href="/preview" size="lg" className="mt-9">
            <EyeIcon size={18} /> Try it in your space
          </ButtonLink>
        </div>
        <Room />
      </div>
    </section>
  );
}

/* =========================================================================
   Collections, ordering, and the closing brand moment
   ========================================================================= */

export async function CollectionsStrip() {
  const collections = (await listCollections()).slice(0, 4);
  if (collections.length === 0) return null;
  return (
    <section className="container-page py-16 sm:py-24" aria-labelledby="collections-strip">
      <SectionHeading
        id="collections-strip"
        eyebrow="Curated"
        title="Collections"
        subtitle="Themed sets that look good together."
        action={
          <ButtonLink href="/collections" variant="outline" size="sm">
            All collections <ArrowRightIcon size={15} />
          </ButtonLink>
        }
      />
      <div className="mt-10">
        <CollectionGallery collections={collections} />
      </div>
    </section>
  );
}

export function OrderSteps() {
  const steps = [
    { title: "Pick your pieces", text: "Choose sizes and materials, add them to your cart and preview them in your space." },
    { title: "Send your cart on WhatsApp", text: "Your cart becomes a ready-to-send message with your items, prices and delivery details. You press Send." },
    { title: "We confirm in the chat", text: "We reply to confirm availability, delivery and payment. Nothing is ordered until we confirm with you." },
  ];
  return (
    <section className="container-page py-16 sm:py-24" aria-labelledby="how-it-works">
      <SectionHeading id="how-it-works" eyebrow="Ordering" title="No account. No checkout form. Just a chat." />
      <ol className="relative mt-12 grid gap-5 md:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.title} className={`sd-depth mat-paper relative rounded-[1.75rem] p-7 ring-1 ring-ink/5 sm:p-8 ${i === 1 ? "md:mt-10" : i === 2 ? "md:mt-20" : ""}`}>
            <span className="text-gold-foil block font-serif text-6xl font-[350] leading-none" aria-hidden="true">
              0{i + 1}
            </span>
            <h3 className="h-section mt-5 text-2xl">{s.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted text-pretty">{s.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The orb returns: the story closes where it began. */
export function BrandFinale() {
  return (
    <section className="relative isolate overflow-hidden pb-6 pt-16 sm:pt-24" aria-labelledby="finale-title">
      <div className="container-page grid items-center gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="relative z-10">
          <p className="eyebrow eyebrow-rule">StreamSphere</p>
          <h2 id="finale-title" className="h-display mt-4 text-[3rem] sm:text-7xl">
            Make your space
            <span className="block font-[330] text-ink/85">feel like you.</span>
          </h2>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-ink-muted text-pretty">Find a piece you love — or make one that is entirely yours.</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <ButtonLink href="/products" size="lg">
              Explore the collection <ArrowRightIcon size={18} />
            </ButtonLink>
            <ButtonLink href="/create" size="lg" variant="outline">
              Start creating
            </ButtonLink>
          </div>
        </div>
        <div className="relative mx-auto aspect-square w-full max-w-[34rem]">
          <div className="absolute inset-[10%] rounded-full bg-[radial-gradient(closest-side,rgb(243_230_199/0.9),rgb(230_222_243/0.5)_60%,transparent)] blur-2xl" aria-hidden="true" />
          <div
            className="absolute bottom-[12%] left-1/2 h-[8%] w-[44%] -translate-x-1/2 rounded-[50%] blur-md"
            style={{ background: "radial-gradient(closest-side, rgb(74 56 24 / 0.18), rgb(120 150 212 / 0.08) 60%, transparent)" }}
            aria-hidden="true"
          />
          <Orb variant="finale" className="absolute inset-0" />
          <Sparkle className="absolute left-[18%] top-[22%] w-[4%] animate-twinkle text-gold" />
        </div>
      </div>
    </section>
  );
}

