import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import {
  ArtAtlas,
  ArtBloom,
  ArtDune,
  ArtTide,
  LeafShadow,
  Sparkle,
  StickerHolo,
  StickerMorocco,
  StickerSpark,
  StickerWave,
} from "@/components/brand/artworks";
import { Orb, OrbFallback } from "@/components/brand/Orb";
import { Print } from "@/components/brand/Print";
import { Logo, LogoMark } from "@/components/shop/Logo";
import { SectionHeading } from "@/components/ui/section";
import { getStoreSettings } from "@/lib/data/catalog";

export const metadata: Metadata = {
  title: "Brand kit",
  description: "Colour, type, materials, light and layout rules for StreamSphere posts, Reels, stories and packaging.",
  robots: { index: false, follow: false },
};

const SECTIONS = [
  ["colour", "Colour"],
  ["type", "Type"],
  ["materials", "Materials"],
  ["light", "Light & shadow"],
  ["objects", "3D objects"],
  ["edges", "Gradients & borders"],
  ["formats", "Formats"],
  ["logo", "Logo"],
  ["rules", "Do & don’t"],
] as const;

const SWATCHES = [
  { name: "Cream", hex: "#F5F1E8", role: "Background", note: "Dominant. Every frame starts here.", dark: false },
  { name: "Paper white", hex: "#FBF9F4", role: "Surfaces", note: "Cards and panels. Print mounts use #FFFDF8.", dark: false },
  { name: "Charcoal", hex: "#17191E", role: "Text and ink", note: "15.6 : 1 on cream. Primary buttons.", dark: true },
  { name: "Soft gold", hex: "#D9B978", role: "Highlights and details", note: "Rules, rings, borders: shapes only (1.7 : 1). Text variant #76571A, 5.9 : 1.", dark: false },
  { name: "Muted blue", hex: "#7896D4", role: "Interactive, technology", note: "Shapes only (2.6 : 1). Text variant #3F5FA6, 5.5 : 1.", dark: false },
  { name: "Soft coral", hex: "#E78B83", role: "One warm accent", note: "A dot or a spark. Shapes only (2.2 : 1). Text variant #B8443B, 4.7 : 1.", dark: false },
] as const;

const MIX = [
  ["Cream & paper", "60 %", "#F5F1E8"],
  ["Charcoal", "25 %", "#17191E"],
  ["Gold", "8 %", "#D9B978"],
  ["Blue", "4 %", "#7896D4"],
  ["Coral", "3 %", "#E78B83"],
] as const;

const DOS = [
  "Lead with cream, charcoal and one gold detail.",
  "Let the artwork be the hero; the 3D objects support it.",
  "Use warm brown shadows, three layers deep.",
  "Show the real product at a believable scale, in believable light.",
  "Say what the product is and does, in plain words.",
  "Keep margins and the logo position the same across a series.",
];
const DONTS = [
  "No rainbow-gradient backgrounds, and no text on iridescent surfaces.",
  "No dark scenes, neon, hard spotlights, lens flares or black shadows.",
  "No more than one iridescent hero per frame.",
  "No stacked serif sizes, and no serif body copy.",
  "No “museum quality”, “archival” or “waterproof” unless the printer confirmed it, and no “print-ready” for a Studio export.",
  "No invented reviews, stock counts, discounts or delivery times. Never recolour, outline or stretch the logo.",
];

function Card({ title, note, children, className = "" }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`mat-paper rounded-[1.75rem] p-6 ring-1 ring-ink/[0.06] sm:p-7 ${className}`}>
      <h3 className="h-section text-2xl">{title}</h3>
      {note && <p className="mt-1.5 text-sm leading-relaxed text-ink-muted text-pretty">{note}</p>}
      <div className="mt-5">{children}</div>
    </div>
  );
}

function Block({ id, eyebrow, title, subtitle, children }: { id: string; eyebrow: string; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section id={id} className="container-page py-12 sm:py-16" aria-labelledby={`${id}-title`}>
      <SectionHeading id={`${id}-title`} eyebrow={eyebrow} title={title} subtitle={subtitle} />
      <div className="mt-9">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ colour */

function Colour() {
  return (
    <Block
      id="colour"
      eyebrow="01"
      title="Colour"
      subtitle="Warm cream is the room, charcoal is the ink. Gold, blue and coral are details on an object, never the main event."
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SWATCHES.map((s) => (
          <li key={s.name} className="mat-paper overflow-hidden rounded-[1.5rem] ring-1 ring-ink/[0.06]">
            <div className={`flex h-28 items-end justify-between p-4 ${s.dark ? "text-paper" : "text-ink"}`} style={{ background: s.hex }}>
              <span className="font-serif text-2xl leading-none">{s.name}</span>
              <span className="font-mono text-xs tracking-wide">{s.hex}</span>
            </div>
            <div className="p-4">
              <p className="text-sm font-semibold">{s.role}</p>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-muted text-pretty">{s.note}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <Card title="Proportions" note="In any composition: cream and paper about 60 %, charcoal 25 %, gold 8 %, blue 4 %, coral 3 %.">
          <div className="flex h-6 overflow-hidden rounded-full ring-1 ring-ink/15" aria-hidden="true">
            <span style={{ width: "60%", background: "#F5F1E8" }} />
            <span style={{ width: "25%", background: "#17191E" }} />
            <span style={{ width: "8%", background: "#D9B978" }} />
            <span style={{ width: "4%", background: "#7896D4" }} />
            <span style={{ width: "3%", background: "#E78B83" }} />
          </div>
          <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            {MIX.map(([name, share, hex]) => (
              <li key={name} className="flex items-center gap-2.5">
                <span aria-hidden="true" className="size-3.5 shrink-0 rounded-full ring-1 ring-ink/15" style={{ background: hex }} />
                <span className="font-semibold">{share}</span>
                <span className="text-ink-muted">{name}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Iridescence stays secondary" note="One iridescent hero per frame, plus free 1 px pearl edges. A small holographic sticker may sit beside the orb as the single foil detail. Never a whole background, never behind text.">
          <div className="space-y-3">
            <div className="h-6 rounded-full ring-1 ring-ink/10" style={{ background: "var(--iris)" }} role="img" aria-label="Pearl gradient: soft rose, lilac, sky, mint, gold" />
            <p className="text-[13px] text-ink-muted">Pearl — edges, foils, highlights.</p>
            <div className="h-6 rounded-full ring-1 ring-ink/10" style={{ background: "var(--holo)" }} role="img" aria-label="Holographic gradient, stronger than pearl" />
            <p className="text-[13px] text-ink-muted">Holo — small details only: a sticker, a badge edge.</p>
          </div>
        </Card>
      </div>
    </Block>
  );
}

/* -------------------------------------------------------------------- type */

function TypeSpecimen() {
  return (
    <Block id="type" eyebrow="02" title="Type" subtitle="A soft, high-contrast serif for the big idea; a clear, friendly sans for everything you have to read or tap.">
      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="mat-paper rounded-[1.75rem] p-7 ring-1 ring-ink/[0.06] sm:p-10">
          <p className="eyebrow eyebrow-rule">Fraunces · display</p>
          <p className="h-display mt-4 text-[2.8rem] sm:text-7xl">
            Your world.
            <br />
            <span className="text-ink/60">Your creativity.</span>
          </p>
          <p className="eyebrow eyebrow-rule mt-10">Fraunces · section</p>
          <p className="h-section mt-3 text-3xl sm:text-4xl">Everything orbits around you.</p>
          <p className="eyebrow eyebrow-rule mt-10">Manrope · body</p>
          <p className="mt-3 max-w-lg text-[17px] leading-relaxed text-ink-soft text-pretty">
            Discover inspiring art, create something unique, and bring your ideas to life. Wall art and stickers, chosen with care, with every size and price on the product page.
          </p>
        </div>

        <div className="space-y-6">
          <Card title="The scale">
            <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-3 text-sm">
              <dt className="font-semibold">Display</dt>
              <dd className="text-ink-muted">Fraunces 430 · −0.032 em · line 0.96</dd>
              <dt className="font-semibold">Section</dt>
              <dd className="text-ink-muted">Fraunces 450 · −0.024 em · line 1.04</dd>
              <dt className="font-semibold">Body</dt>
              <dd className="text-ink-muted">Manrope 400 · 16–17 px · line 1.6</dd>
              <dt className="font-semibold">Interface</dt>
              <dd className="text-ink-muted">Manrope 600</dd>
              <dt className="font-semibold">Eyebrow</dt>
              <dd className="text-ink-muted">Manrope 700 · 0.72 rem · +0.2 em · caps · gold deep</dd>
            </dl>
            <p className="mt-5 text-[13px] leading-relaxed text-ink-muted text-pretty">
              In social frames, size type from the width: headline 8–10 %, supporting line 3.2–3.8 %, eyebrow 2.2–2.6 %.
            </p>
          </Card>
          <Card title="Arabic" note="Cairo, right to left, wherever the copy is in Arabic.">
            <p lang="ar" dir="rtl" className="text-3xl leading-relaxed">
              أبجد هوز حطي كلمن
            </p>
          </Card>
        </div>
      </div>
    </Block>
  );
}

/* --------------------------------------------------------------- materials */

function Materials() {
  const tiles: { name: string; cls: string; tile: string; note: string; body?: ReactNode }[] = [
    { name: "Matte paper", cls: ".mat-paper", tile: "mat-paper rounded-[1.4rem]", note: "Warm white with grain and a lifted shadow. Cards, panels, mounts." },
    { name: "Frosted glass", cls: ".mat-frost", tile: "mat-frost rounded-[1.4rem]", note: "Cream glass, 18 px blur, bright top edge. Headers, floating toolbars." },
    { name: "Satin", cls: ".mat-satin", tile: "mat-satin rounded-[1.4rem]", note: "A quiet vertical sheen. Chips and icon wells." },
    { name: "Pearl edge", cls: ".edge-pearl", tile: "edge-pearl relative rounded-[1.4rem] bg-paper-white", note: "A 1 px iridescent border. One hero surface, not everything." },
    { name: "Holographic foil", cls: ".foil-holo", tile: "foil-holo rounded-[1.4rem]", note: "Stronger sweep that shifts on hover. Small details only." },
    {
      name: "Gold foil text",
      cls: ".text-gold-foil",
      tile: "mat-paper rounded-[1.4rem]",
      note: "Large numerals only.",
      body: <span className="text-gold-foil font-serif text-6xl font-[350] leading-none">01</span>,
    },
  ];
  return (
    <Block id="materials" eyebrow="03" title="Materials" subtitle="Everything is made of something: matte paper, frosted glass, satin, pearl or gold. Pick the material, then the colour.">
      <div className="relative isolate overflow-hidden rounded-[2rem] bg-paper-deep/50 p-5 ring-1 ring-ink/[0.06] sm:p-9">
        <span aria-hidden="true" className="absolute -left-10 top-10 -z-10 size-56 rounded-full bg-sky/45 blur-2xl" />
        <span aria-hidden="true" className="absolute -top-12 right-16 -z-10 size-60 rounded-full bg-gold/50 blur-2xl" />
        <span aria-hidden="true" className="absolute bottom-0 left-1/3 -z-10 size-52 rounded-full bg-blush/40 blur-2xl" />
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t) => (
            <li key={t.name}>
              <div className={`flex h-32 items-center justify-center ${t.tile}`}>{t.body}</div>
              <h3 className="mt-4 text-[15px] font-semibold">
                {t.name} <code className="ml-1 rounded bg-ink/[0.05] px-1.5 py-0.5 font-mono text-[11.5px] font-normal text-ink-muted">{t.cls}</code>
              </h3>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-muted text-pretty">{t.note}</p>
            </li>
          ))}
        </ul>
      </div>
    </Block>
  );
}

/* ----------------------------------------------------------- light, shadow */

const LIGHT_KEY = [
  ["bg-gold", "Key light", "upper left, large and soft"],
  ["bg-blush", "Warm bounce", "lower right, never cool"],
  ["bg-[#4a3818]/60", "Shadow", "warm brown, never black"],
] as const;

function LightDiagram() {
  return (
    <div>
      <svg
        viewBox="0 0 360 220"
        className="w-full"
        role="img"
        aria-label="A pearl sphere lit softly from the upper left by gold rays, a warm bounce light from the lower right in coral, and a soft brown shadow beneath it."
      >
        <defs>
          <radialGradient id="bk-sphere" cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#f4eee4" />
            <stop offset="1" stopColor="#cdbc9c" />
          </radialGradient>
          <radialGradient id="bk-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#4a3818" stopOpacity="0.3" />
            <stop offset="1" stopColor="#4a3818" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="214" cy="190" rx="84" ry="11" fill="url(#bk-shadow)" />
        <circle cx="206" cy="104" r="70" fill="url(#bk-sphere)" />
        <ellipse cx="182" cy="76" rx="19" ry="10" fill="#fff" opacity="0.65" transform="rotate(-28 182 76)" />
        <g stroke="#d9b978" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1 8" fill="none">
          <path d="M44 14 L126 56" />
          <path d="M34 46 L112 88" />
          <path d="M82 4 L158 42" />
        </g>
        <g stroke="#e78b83" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1 8" fill="none">
          <path d="M340 214 L290 162" />
          <path d="M318 218 L274 176" />
        </g>
        <path d="M22 14Q22 24 32 24Q22 24 22 34Q22 24 12 24Q22 24 22 14Z" fill="#c9a45c" />
      </svg>
      <ul className="mt-4 grid gap-3 text-[13px] leading-snug text-ink-muted sm:grid-cols-3">
        {LIGHT_KEY.map(([dot, name, note]) => (
          <li key={name} className="flex items-start gap-2.5">
            <span aria-hidden="true" className={`mt-1 size-2.5 shrink-0 rounded-full ${dot}`} />
            <span>
              <strong className="block text-[13.5px] text-ink">{name}</strong>
              {note}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Light() {
  return (
    <Block id="light" eyebrow="04" title="Light & shadow" subtitle="One soft studio light, like a north-facing window. Shadows are warm brown and always built in three layers.">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="The key light" note="Large and diffuse from the upper left; warm fill from the lower right. No rim lights, spotlights, flares or neon glow.">
          <LightDiagram />
        </Card>
        <Card title="Three layers" note="A tight contact shadow, a mid shadow and a long soft one. One layer looks like a web card, not an object.">
          <div className="grid grid-cols-2 gap-6 rounded-[1.4rem] bg-paper-deep/40 p-6 sm:p-8">
            <div>
              <div className="aspect-[4/5] rounded-xl bg-[#fffdf8] shadow-paper" />
              <p className="mt-4 font-mono text-[12.5px] font-semibold">--shadow-paper</p>
              <p className="text-xs text-ink-muted">Resting on a surface</p>
            </div>
            <div>
              <div className="aspect-[4/5] rounded-xl bg-[#fffdf8] shadow-float" />
              <p className="mt-4 font-mono text-[12.5px] font-semibold">--shadow-float</p>
              <p className="text-xs text-ink-muted">Floating, hovered</p>
            </div>
          </div>
          <p className="mt-4 font-mono text-[11.5px] leading-relaxed text-ink-muted">shadow colour: rgb(74 56 24) — warm brown</p>
        </Card>
      </div>
    </Block>
  );
}

/* -------------------------------------------------------------- 3D objects */

function Objects() {
  return (
    <Block
      id="objects"
      eyebrow="05"
      title="3D objects"
      subtitle="Everything floats a little and is made of a real material. One hero per frame, the rest supports it."
    >
      <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr]">
        <Card title="The Orb" note="Pearl glass, a clear ribbon, a gold ring, a hairline charcoal ring and a coral satellite. The signature object: one per frame, rings tilted, never face-on.">
          <div className="relative mx-auto aspect-square w-full max-w-[28rem]">
            <Orb variant="hero" className="absolute inset-0" />
          </div>
        </Card>

        <div className="space-y-6">
          <Card title="Prints" note="Matte sheets, framed in oak, ink or white. The artwork stays the focus; stack two or three at different depths, never in a row.">
            <div className="relative flex items-end justify-center gap-4 rounded-[1.4rem] bg-paper-deep/40 px-5 pb-6 pt-8">
              <Print className="w-[26%] -rotate-3">
                <ArtTide />
              </Print>
              <Print frame="ink" className="w-[34%]">
                <ArtAtlas />
              </Print>
              <Print frame="oak" className="w-[26%] rotate-2">
                <ArtBloom />
              </Print>
              <LeafShadow className="pointer-events-none absolute -right-6 -top-8 h-40 w-56 opacity-[0.09] mix-blend-multiply" />
            </div>
          </Card>
          <Card title="Stickers & sparkles" note="Die-cut with a white outline and a soft shadow, tilted ±12°. The holographic one is the single foil detail; sparkles are small and never over the artwork.">
            <div className="relative flex flex-wrap items-center gap-5">
              <StickerSpark className="w-20 -rotate-6" />
              <StickerHolo className="w-24 rotate-6" />
              <StickerMorocco className="w-28 -rotate-3" />
              <StickerWave className="w-20 rotate-[8deg]" />
              <Sparkle className="w-6 text-gold" />
              <Sparkle className="w-4 text-blush" />
            </div>
          </Card>
        </div>
      </div>
      <p className="mt-6 max-w-3xl text-sm leading-relaxed text-ink-muted text-pretty">
        Scale: hero ≈ 40–55 % of the frame’s short side, supporting prints 25–35 %, stickers 12–20 %, sparkles 3–6 %. The Creator Studio has no 3D over the canvas, only flat light panels with soft depth.
      </p>
    </Block>
  );
}

/* ------------------------------------------------------ gradients, borders */

function Edges() {
  const radii = [
    ["Cards", "1.4rem", "rounded-[1.4rem]"],
    ["Panels", "1.75rem", "rounded-[1.75rem]"],
    ["Features", "2rem", "rounded-[2rem]"],
    ["Buttons, chips", "full", "rounded-full"],
  ] as const;
  return (
    <Block id="edges" eyebrow="06" title="Gradients & borders" subtitle="Quiet edges, one bright highlight on top, and soft glows instead of banded gradients.">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Borders">
          <ul className="space-y-5 text-sm">
            <li className="flex items-center gap-4">
              <span className="h-12 w-24 shrink-0 rounded-xl bg-paper-white ring-1 ring-ink/10" />
              <span>
                <strong>Hairline</strong> — ink at 7–12 % on cream.
              </span>
            </li>
            <li className="flex items-center gap-4">
              <span className="flex h-12 w-24 shrink-0 items-center">
                <span className="h-px w-full bg-gradient-to-r from-gold to-transparent" />
              </span>
              <span>
                <strong>Gold rule</strong> — fades from gold to nothing, before an eyebrow or under a heading.
              </span>
            </li>
            <li className="flex items-center gap-4">
              <span className="edge-pearl relative h-12 w-24 shrink-0 rounded-xl bg-paper-white" />
              <span>
                <strong>Pearl edge</strong> — 1 px iridescent border on one hero surface.
              </span>
            </li>
            <li className="flex items-center gap-4">
              <span className="mat-satin h-12 w-24 shrink-0 rounded-full" />
              <span>
                <strong>Lit top edge</strong> — a 1 px white inner highlight on buttons, chips and satin.
              </span>
            </li>
          </ul>
        </Card>
        <Card title="Radii" note="Prints themselves keep small corners (2–4 px): paper is not rounded.">
          <ul className="grid grid-cols-2 gap-4">
            {radii.map(([name, value, cls]) => (
              <li key={name}>
                <div className={`h-16 bg-paper-white shadow-paper ring-1 ring-ink/[0.06] ${cls}`} />
                <p className="mt-2 text-sm font-semibold">{name}</p>
                <p className="font-mono text-xs text-ink-muted">{value}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Block>
  );
}

/* ----------------------------------------------------------------- formats */

function Frame({ ratio, label, spec, note, children }: { ratio: string; label: string; spec: string; note: string; children: ReactNode }) {
  return (
    <figure>
      <div className={`relative isolate overflow-hidden rounded-[1rem] bg-paper shadow-float ring-1 ring-ink/[0.07] ${ratio}`} style={{ containerType: "inline-size" }}>
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[radial-gradient(60%_45%_at_8%_0%,rgb(217_185_120/0.24),transparent_70%),radial-gradient(55%_40%_at_100%_8%,rgb(120_150_212/0.17),transparent_70%),radial-gradient(50%_40%_at_70%_105%,rgb(231_139_131/0.15),transparent_70%)]"
        />
        <div aria-hidden="true" className="grain pointer-events-none absolute inset-0 -z-10 opacity-60" />
        {children}
      </div>
      <figcaption className="mt-4 text-sm">
        <span className="font-semibold">{label}</span> <span className="text-ink-muted">· {spec}</span>
        <span className="mt-1 block text-[13px] leading-relaxed text-ink-muted text-pretty">{note}</span>
      </figcaption>
    </figure>
  );
}

/** A dashed guide drawn over a frame. Annotation only: it is not part of the design. */
function Guide({ className, label }: { className: string; label?: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute z-30 border-dashed border-blush-deep/55 ${className}`}>
      {label && <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-paper/90 px-[1.6cqw] py-[0.5cqw] text-[2.2cqw] font-semibold uppercase tracking-[0.14em] text-blush-deep">{label}</span>}
    </div>
  );
}

function Coin({ size }: { size: string }) {
  return (
    <span className="inline-block shrink-0 [&>svg]:size-full" style={{ width: size, height: size }}>
      <LogoMark size={64} />
    </span>
  );
}

function Formats() {
  return (
    <Block
      id="formats"
      eyebrow="07"
      title="Formats"
      subtitle="Design on a 1080 px canvas. Three formats cover almost everything; the dashed lines mark the margins to respect (guides only, not part of the design)."
    >
      <div className="grid items-start gap-10 lg:grid-cols-[1fr_0.8fr_0.5625fr] lg:gap-8">
        <Frame ratio="aspect-square" label="Square post" spec="1080 × 1080" note="One product, one line. Keep the subject and text in the central 75 % of the width.">
          <LeafShadow className="absolute -right-[10%] -top-[8%] h-[60%] w-[70%] opacity-[0.1] mix-blend-multiply" />
          <div className="absolute left-[8%] top-[10%] w-[50%]">
            <p className="eyebrow text-[2.4cqw]">New in the shop</p>
            <p className="h-display mt-[2.4cqw] text-[9.4cqw]">Art that feels like you.</p>
          </div>
          <Print frame="oak" className="absolute bottom-[9%] right-[10%] w-[34%] rotate-[4deg]">
            <ArtDune />
          </Print>
          <StickerHolo className="absolute bottom-[8%] right-[35%] w-[15%] -rotate-[10deg]" />
          <Sparkle className="absolute right-[12%] top-[16%] w-[4.5%] text-gold" />
          <div className="absolute bottom-[8%] left-[8%] flex items-center gap-[2cqw]">
            <Coin size="6.5cqw" />
            <span className="text-[3.2cqw] font-semibold tracking-[-0.015em]">StreamSphere</span>
          </div>
          <Guide className="inset-[6%] rounded-[1cqw] border" />
          <Guide className="inset-y-0 left-[12.5%] right-[12.5%] border-x" />
        </Frame>

        <Frame ratio="aspect-[4/5]" label="Portrait post" spec="1080 × 1350" note="The default feed post. Margins 6 % all round; the logo sits bottom-left.">
          <LeafShadow className="absolute -left-[12%] -top-[6%] h-[48%] w-[70%] opacity-[0.1] mix-blend-multiply" />
          <Print frame="ink" className="absolute left-1/2 top-[8%] w-[44%] -translate-x-1/2 -rotate-[2deg]">
            <ArtAtlas />
          </Print>
          <StickerSpark className="absolute right-[13%] top-[44%] w-[16%] rotate-[8deg]" />
          <Sparkle className="absolute left-[16%] top-[30%] w-[5%] text-gold" />
          <p className="h-section absolute inset-x-[12%] top-[66%] text-center text-[6.2cqw]">See it on your wall before you order.</p>
          <div className="absolute bottom-[6%] left-[8%] flex items-center gap-[2cqw]">
            <Coin size="6.5cqw" />
            <span className="text-[3cqw] font-semibold tracking-[-0.015em]">StreamSphere</span>
          </div>
          <span className="absolute bottom-[6.2%] right-[8%] rounded-full bg-ink px-[3.4cqw] py-[1.7cqw] text-[3cqw] font-semibold text-paper">Try it in your space</span>
          <Guide className="inset-[6%] rounded-[1cqw] border" />
        </Frame>

        <Frame ratio="aspect-[9/16]" label="Story or Reel" spec="1080 × 1920" note="The app draws over the top and bottom. Keep everything important between about 14 % and 80 % of the height.">
          <div className="absolute -left-[5.5%] top-[3.8%] aspect-square w-[111%]">
            <OrbFallback />
          </div>
          <div className="absolute inset-x-0 top-[15%] flex items-center justify-center gap-[2cqw]">
            <Coin size="7cqw" />
            <span className="text-[3.8cqw] font-semibold tracking-[-0.015em]">StreamSphere</span>
          </div>
          <StickerSpark className="absolute right-[11%] top-[43%] w-[19%] rotate-[10deg]" />
          <Sparkle className="absolute left-[12%] top-[42%] w-[6%] text-gold" />
          <p className="h-display absolute inset-x-[8%] top-[59%] text-center text-[11.5cqw]">Your world. Your creativity.</p>
          <span className="absolute left-1/2 top-[74%] -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-[5cqw] py-[2.6cqw] text-[4cqw] font-semibold text-paper">Explore the collection</span>
          <Guide className="inset-x-0 top-0 h-[14%] border-b bg-ink/[0.04]" label="Platform UI" />
          <Guide className="inset-x-0 bottom-0 h-[20%] border-t bg-ink/[0.04]" label="Platform UI" />
          <Guide className="inset-y-0 left-[6%] right-[6%] border-x" />
        </Frame>
      </div>
      <p className="mt-8 max-w-3xl text-sm leading-relaxed text-ink-muted text-pretty">
        Recipe for any format: cream with one or two soft glows and a leaf shadow; one hero object slightly off-centre; one sticker over a print’s corner and a sparkle; a four-to-eight-word Fraunces headline; the logo in the same corner all series long; one call to action at most. Platforms change their interface, so check a test post before a campaign.
      </p>
    </Block>
  );
}

/* -------------------------------------------------------------------- logo */

async function LogoLockups() {
  const s = await getStoreSettings();
  return <LogoCards name={s.storeName} logoUrl={s.logoUrl} />;
}

function LogoCards({ name, logoUrl }: { name?: string; logoUrl?: string | null }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <Card title="Compact lockup" note="Header, menus, anything under about 120 px tall: the sphere in a cream coin, the name in live text.">
        <Logo variant="header" name={name} logoUrl={logoUrl} />
      </Card>
      <Card title="Full logo" note="Footer, packaging labels, end cards: always on cream, never on a busy image.">
        <Logo variant="badge" name={name} logoUrl={logoUrl} />
      </Card>
    </div>
  );
}

function LogoRules() {
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-3">
      <Card title="Clear space" note="Half the sphere’s diameter on every side. Nothing enters it.">
        <div className="mx-auto w-fit border border-dashed border-gold-deep/45 bg-[repeating-linear-gradient(45deg,rgb(217_185_120/0.28)_0_1px,transparent_1px_7px)] p-9">
          <div className="rounded-full bg-paper-white p-0 shadow-paper">
            <LogoMark size={72} />
          </div>
        </div>
      </Card>
      <Card title="Minimum size" note="Coin 24 px on screen, 8 mm in print. Full logo 72 px, 22 mm.">
        <div className="flex items-end gap-6">
          <div className="text-center">
            <LogoMark size={24} />
            <p className="mt-2 font-mono text-xs text-ink-muted">24 px</p>
          </div>
          <div className="text-center">
            <LogoMark size={40} />
            <p className="mt-2 font-mono text-xs text-ink-muted">40 px</p>
          </div>
          <div className="text-center">
            <LogoMark size={64} />
            <p className="mt-2 font-mono text-xs text-ink-muted">64 px</p>
          </div>
        </div>
      </Card>
      <Card title="Where it sits" note="Bottom-left on feed posts, top-centre inside the safe zone on stories, centred on end cards.">
        <div className="flex items-end gap-4">
          <div className="relative aspect-[4/5] w-1/3 rounded-lg bg-paper-deep/60 ring-1 ring-ink/10">
            <span className="absolute bottom-[8%] left-[10%] aspect-square w-[18%] [&>svg]:size-full">
              <LogoMark size={64} />
            </span>
          </div>
          <div className="relative aspect-[9/16] w-1/4 rounded-lg bg-paper-deep/60 ring-1 ring-ink/10">
            <span className="absolute left-1/2 top-[15.5%] aspect-square w-[22%] -translate-x-1/2 [&>svg]:size-full">
              <LogoMark size={64} />
            </span>
          </div>
          <div className="relative aspect-square w-1/3 rounded-lg bg-paper-deep/60 ring-1 ring-ink/10">
            <span className="absolute left-1/2 top-1/2 aspect-square w-[24%] -translate-x-1/2 -translate-y-1/2 [&>svg]:size-full">
              <LogoMark size={64} />
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
}

function LogoSection() {
  return (
    <Block
      id="logo"
      eyebrow="08"
      title="Logo"
      subtitle="A quartered sphere with a gold and a charcoal orbit and a gold spark. On dark or busy artwork it goes inside its cream coin. Never recolour, outline, glow or stretch it."
    >
      <Suspense fallback={<LogoCards />}>
        <LogoLockups />
      </Suspense>
      <LogoRules />
    </Block>
  );
}

/* ------------------------------------------------------------------- rules */

function Rules() {
  return (
    <Block id="rules" eyebrow="09" title="Do & don’t" subtitle="When in doubt: lighter, warmer, quieter, truer.">
      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Do">
          <ul className="space-y-3 text-[15px] leading-relaxed">
            {DOS.map((t) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-gold" />
                {t}
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Don’t">
          <ul className="space-y-3 text-[15px] leading-relaxed">
            {DONTS.map((t) => (
              <li key={t} className="flex gap-3">
                <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-blush" />
                {t}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <p className="mt-8 text-sm text-ink-muted">
        The written guide, with every value on this page, is in the project at <code className="rounded bg-ink/[0.05] px-1.5 py-0.5 font-mono text-[12px]">docs/brand-guidelines.md</code>.
      </p>
    </Block>
  );
}

/* -------------------------------------------------------------------- page */

export default function BrandPage() {
  return (
    <>
      <header className="container-page pb-4 pt-10 sm:pt-14">
        <p className="eyebrow eyebrow-rule mb-3">Brand kit</p>
        <h1 className="h-display max-w-[14ch] text-[2.6rem] leading-[1.02] sm:text-6xl">Art that feels like you.</h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-muted text-pretty">
          The rules that keep the website, posts, Reels, stories and packaging looking like one studio. Everything below is built with the site’s own components, so if it looks right here it matches the site.
        </p>
        <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-2">
          {SECTIONS.map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="rounded-full bg-paper-white/70 px-4 py-2 text-sm font-medium ring-1 ring-ink/10 transition duration-300 ease-soft hover:-translate-y-px hover:bg-paper-white hover:ring-ink/25 motion-reduce:hover:translate-y-0"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <Colour />
      <TypeSpecimen />
      <Materials />
      <Light />
      <Objects />
      <Edges />
      <Formats />
      <LogoSection />
      <Rules />
    </>
  );
}
