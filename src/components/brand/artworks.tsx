import { useId, type CSSProperties } from "react";

/**
 * Original, procedural artworks for StreamSphere's brand compositions — no stock, no AI images,
 * no downloads. Posters use the A-series ratio (1 : 1.414, viewBox 300 × 424) so they read as real
 * prints. Every piece is built only from the brand palette. These are illustrations of the brand,
 * never presented as products for sale.
 */

const INK = "#17191E";
const PAPER = "#F5F1E8";
const GOLD = "#D9B978";
const SKY = "#7896D4";
const BLUSH = "#E78B83";

type ArtProps = { className?: string };
const svgProps = { viewBox: "0 0 300 424", preserveAspectRatio: "xMidYMid slice", "aria-hidden": true, focusable: false } as const;

/** Warm dunes under a low coral sun. */
export function ArtDune({ className = "size-full" }: ArtProps) {
  const id = useId();
  return (
    <svg {...svgProps} className={className}>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F3E6C7" />
          <stop offset="0.62" stopColor="#F6D3CE" />
          <stop offset="1" stopColor="#EFC2B6" />
        </linearGradient>
      </defs>
      <rect width="300" height="424" fill={`url(#${id}s)`} />
      <circle cx="176" cy="214" r="74" fill={BLUSH} />
      <path d="M0 258 C 60 226 110 232 160 252 S 250 270 300 236 V424 H0Z" fill={GOLD} />
      <path d="M0 300 C 70 270 120 286 178 304 S 262 316 300 296 V424 H0Z" fill="#C9A35F" />
      <path d="M0 336 C 80 312 150 324 210 344 S 280 352 300 346 V424 H0Z" fill={PAPER} />
      <path d="M0 336 C 80 312 150 324 210 344 S 280 352 300 346" fill="none" stroke={INK} strokeWidth="1.2" />
      <path d="M118 150 l7 -5 l7 5 M140 136 l5 -4 l5 4" fill="none" stroke={INK} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <text x="24" y="398" fill={INK} fontSize="9.5" letterSpacing="3" style={{ fontFamily: "var(--font-manrope)", fontWeight: 700 }}>
        DUNE — N°01
      </text>
    </svg>
  );
}

/** Stacked tide lines on muted blue, with a gold sun. */
export function ArtTide({ className = "size-full" }: ArtProps) {
  const waves = Array.from({ length: 9 }, (_, i) => 196 + i * 22);
  return (
    <svg {...svgProps} className={className}>
      <rect width="300" height="424" fill={SKY} />
      <circle cx="206" cy="112" r="46" fill={GOLD} />
      <circle cx="84" cy="150" r="9" fill={BLUSH} />
      {waves.map((y, i) => (
        <path
          key={y}
          d={`M-10 ${y} q 20 -14 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0`}
          fill="none"
          stroke={PAPER}
          strokeOpacity={1 - i * 0.07}
          strokeWidth="3.2"
          strokeLinecap="round"
          transform={`translate(${(i % 2) * -20} 0)`}
        />
      ))}
      <text x="24" y="398" fill={PAPER} fontSize="9.5" letterSpacing="3" style={{ fontFamily: "var(--font-manrope)", fontWeight: 700 }}>
        TIDE — N°02
      </text>
    </svg>
  );
}

/** An abstract bloom of overlapping petals. */
export function ArtBloom({ className = "size-full" }: ArtProps) {
  const petals = [0, 60, 120, 180, 240, 300];
  const fills = [BLUSH, GOLD, "#F6D3CE", BLUSH, "#EEDFBA", "#F2A79F"];
  return (
    <svg {...svgProps} className={className}>
      <rect width="300" height="424" fill="#FBF9F4" />
      <path d="M150 232 C 146 290 158 330 150 424" fill="none" stroke={INK} strokeWidth="2.2" />
      <path d="M151 318 C 120 300 96 306 80 326 C 108 336 132 334 151 318Z" fill={SKY} />
      <path d="M152 286 C 180 266 206 270 222 288 C 196 300 172 300 152 286Z" fill={SKY} opacity="0.75" />
      <g transform="translate(150 176)">
        {petals.map((deg, i) => (
          <ellipse key={deg} cx="0" cy="-44" rx="30" ry="50" fill={fills[i]} opacity="0.88" transform={`rotate(${deg})`} style={{ mixBlendMode: "multiply" }} />
        ))}
        <circle r="17" fill={INK} />
        <circle r="5" cx="-4" cy="-4" fill={GOLD} />
      </g>
      <text x="24" y="398" fill={INK} fontSize="9.5" letterSpacing="3" style={{ fontFamily: "var(--font-manrope)", fontWeight: 700 }}>
        BLOOM — N°03
      </text>
    </svg>
  );
}

/** A horseshoe arch over the Atlas at dusk, with an eight-point star band. */
export function ArtAtlas({ className = "size-full" }: ArtProps) {
  const id = useId();
  const stars = [30, 90, 150, 210, 270];
  return (
    <svg {...svgProps} className={className}>
      <defs>
        <linearGradient id={`${id}k`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#DAE4F5" />
          <stop offset="0.55" stopColor="#F6D3CE" />
          <stop offset="1" stopColor="#EEDFBA" />
        </linearGradient>
        <clipPath id={`${id}a`}>
          <path d="M70 360 V 168 C 70 96 104 58 150 58 C 196 58 230 96 230 168 V 360Z" />
        </clipPath>
      </defs>
      <rect width="300" height="424" fill={PAPER} />
      <g clipPath={`url(#${id}a)`}>
        <rect width="300" height="424" fill={`url(#${id}k)`} />
        <circle cx="150" cy="232" r="34" fill={BLUSH} />
        <path d="M60 300 L 104 248 L 128 270 L 164 226 L 206 278 L 240 252 V 360 H 60Z" fill={SKY} opacity="0.85" />
        <path d="M60 320 L 96 292 L 140 318 L 186 286 L 240 316 V 360 H 60Z" fill="#5C79B8" />
      </g>
      <path d="M70 360 V 168 C 70 96 104 58 150 58 C 196 58 230 96 230 168 V 360" fill="none" stroke={INK} strokeWidth="2.4" />
      <rect x="0" y="360" width="300" height="64" fill={INK} />
      {stars.map((x) => (
        <g key={x} transform={`translate(${x} 392)`}>
          <rect x="-11" y="-11" width="22" height="22" fill={GOLD} />
          <rect x="-11" y="-11" width="22" height="22" fill={GOLD} transform="rotate(45)" />
          <circle r="5" fill={INK} />
        </g>
      ))}
    </svg>
  );
}

/** Typographic: the tagline set large on soft gold. */
export function ArtWords({ className = "size-full" }: ArtProps) {
  return (
    <svg {...svgProps} className={className}>
      <rect width="300" height="424" fill={GOLD} />
      <g style={{ fontFamily: "var(--font-fraunces), Georgia, serif", fontVariationSettings: '"SOFT" 100' }} fill={INK}>
        <text x="26" y="150" fontSize="58" fontWeight="450" letterSpacing="-2">
          Art that
        </text>
        <text x="26" y="208" fontSize="58" fontWeight="450" letterSpacing="-2">
          feels like
        </text>
        <text x="26" y="266" fontSize="58" fontWeight="450" letterSpacing="-2">
          you.
        </text>
      </g>
      <g transform="translate(232 340)" fill="none" stroke={INK} strokeWidth="1.6">
        <circle r="17" fill={PAPER} />
        <ellipse rx="34" ry="10" transform="rotate(-22)" />
      </g>
      <text x="26" y="398" fill={INK} fontSize="9.5" letterSpacing="3" style={{ fontFamily: "var(--font-manrope)", fontWeight: 700 }}>
        STREAMSPHERE
      </text>
    </svg>
  );
}

/** Gold line-work leaves under a cream moon, on charcoal. */
export function ArtNight({ className = "size-full" }: ArtProps) {
  const leaves = [
    [118, 300, -38],
    [178, 268, 34],
    [110, 236, -44],
    [184, 206, 40],
    [122, 176, -30],
    [170, 150, 28],
  ] as const;
  return (
    <svg {...svgProps} className={className}>
      <rect width="300" height="424" fill={INK} />
      <circle cx="208" cy="96" r="34" fill={PAPER} />
      <circle cx="222" cy="88" r="30" fill={INK} />
      <path d="M150 424 C 146 340 160 260 146 130" fill="none" stroke={GOLD} strokeWidth="1.8" />
      {leaves.map(([x, y, r]) => (
        <path key={`${x}-${y}`} d="M0 0 C 14 -18 40 -20 56 -6 C 40 8 14 10 0 0Z" fill="none" stroke={GOLD} strokeWidth="1.6" transform={`translate(${x < 150 ? 148 : 150} ${y}) rotate(${x < 150 ? 180 - r : r})`} />
      ))}
      <circle cx="96" cy="330" r="5" fill={BLUSH} />
      <circle cx="108" cy="342" r="4" fill={BLUSH} />
      <circle cx="210" cy="300" r="4.5" fill={BLUSH} />
      <text x="24" y="398" fill={GOLD} fontSize="9.5" letterSpacing="3" style={{ fontFamily: "var(--font-manrope)", fontWeight: 700 }}>
        NIGHT GARDEN — N°05
      </text>
    </svg>
  );
}

/** The logo's sphere-and-orbit as a print. */
export function ArtOrbit({ className = "size-full" }: ArtProps) {
  const id = useId();
  return (
    <svg {...svgProps} className={className}>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#DAE4F5" />
          <stop offset="1" stopColor={PAPER} />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <circle cx="150" cy="196" r="70" />
        </clipPath>
      </defs>
      <rect width="300" height="424" fill={`url(#${id}b)`} />
      <g clipPath={`url(#${id}c)`}>
        <rect x="80" y="126" width="140" height="140" fill={PAPER} />
        <rect x="80" y="126" width="70" height="70" fill={INK} />
        <rect x="150" y="196" width="70" height="70" fill={INK} />
        <circle cx="150" cy="196" r="26" fill={INK} />
        <path d="M150 170 A 26 26 0 0 1 176 196 H 150Z M150 222 A 26 26 0 0 1 124 196 H 150Z" fill={PAPER} />
      </g>
      <ellipse cx="150" cy="196" rx="118" ry="34" transform="rotate(-18 150 196)" fill="none" stroke={GOLD} strokeWidth="2.4" />
      <ellipse cx="150" cy="196" rx="104" ry="30" transform="rotate(24 150 196)" fill="none" stroke={INK} strokeWidth="1.4" />
      <path d="M232 112 l3.5 9 l9 3.5 l-9 3.5 l-3.5 9 l-3.5 -9 l-9 -3.5 l9 -3.5Z" fill={GOLD} />
      <circle cx="62" cy="248" r="6" fill={BLUSH} />
      <text x="24" y="398" fill={INK} fontSize="9.5" letterSpacing="3" style={{ fontFamily: "var(--font-manrope)", fontWeight: 700 }}>
        ORBIT — N°04
      </text>
    </svg>
  );
}

export const ARTWORKS = { dune: ArtDune, tide: ArtTide, bloom: ArtBloom, atlas: ArtAtlas, words: ArtWords, night: ArtNight, orbit: ArtOrbit } as const;
export type ArtworkName = keyof typeof ARTWORKS;

/* ---------------- Die-cut stickers ----------------
   A thick white outline (the die-cut margin) under the colour shape, and a soft drop shadow so
   each sticker sits just above the surface. */

const stickerShadow = { filter: "drop-shadow(0 1px 1px rgb(74 56 24 / 0.18)) drop-shadow(0 8px 10px rgb(74 56 24 / 0.22))" };

/** The logo's gold spark, as a sticker. */
export function StickerSpark({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const d = "M50 6 C 55 36 64 45 94 50 C 64 55 55 64 50 94 C 45 64 36 55 6 50 C 36 45 45 36 50 6Z";
  return (
    <svg viewBox="0 0 100 100" className={className} style={{ ...stickerShadow, ...style }} aria-hidden="true" focusable="false">
      <path d={d} fill="#fff" stroke="#fff" strokeWidth="12" strokeLinejoin="round" />
      <path d={d} fill={BLUSH} />
      <path d="M50 22 C 52 40 58 46 74 50" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** A holographic foil badge with the tagline around it. */
export function StickerHolo({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const id = useId();
  return (
    <svg viewBox="0 0 120 120" className={className} style={{ ...stickerShadow, ...style }} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F2B8B1" />
          <stop offset="0.25" stopColor="#C9B6F0" />
          <stop offset="0.5" stopColor="#9FB8E8" />
          <stop offset="0.72" stopColor="#A9E0D2" />
          <stop offset="1" stopColor="#EAD08F" />
        </linearGradient>
        <path id={`${id}p`} d="M60 60 m -38 0 a 38 38 0 1 1 76 0 a 38 38 0 1 1 -76 0" />
      </defs>
      <circle cx="60" cy="60" r="56" fill="#fff" />
      <circle cx="60" cy="60" r="50" fill={`url(#${id}h)`} />
      <circle cx="60" cy="60" r="50" fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1" />
      <text fontSize="9.2" letterSpacing="2.4" fill={INK} style={{ fontFamily: "var(--font-manrope)", fontWeight: 800 }}>
        <textPath href={`#${id}p`}>ART THAT FEELS LIKE YOU · ART THAT FEELS LIKE YOU ·</textPath>
      </text>
      <circle cx="60" cy="60" r="14" fill={INK} />
      <ellipse cx="60" cy="60" rx="25" ry="7.5" transform="rotate(-20 60 60)" fill="none" stroke={INK} strokeWidth="1.6" />
      <circle cx="55" cy="55" r="4" fill="#fff" fillOpacity="0.7" />
    </svg>
  );
}

/** "Printed in Morocco" badge with an eight-point star. */
export function StickerMorocco({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const id = useId();
  return (
    <svg viewBox="0 0 140 84" className={className} style={{ ...stickerShadow, ...style }} aria-hidden="true" focusable="false">
      <defs>
        <path id={`${id}r`} d="M8 42 a 34 34 0 0 1 34 -34 h 56 a 34 34 0 0 1 0 68 h -56 a 34 34 0 0 1 -34 -34Z" />
      </defs>
      <use href={`#${id}r`} fill="#fff" stroke="#fff" strokeWidth="10" strokeLinejoin="round" />
      <use href={`#${id}r`} fill={INK} />
      <g transform="translate(36 42)">
        <rect x="-12" y="-12" width="24" height="24" fill={GOLD} />
        <rect x="-12" y="-12" width="24" height="24" fill={GOLD} transform="rotate(45)" />
        <circle r="5.5" fill={INK} />
      </g>
      {/* The pill's right edge curves in, so the words must end by x≈124; textLength keeps them inside whatever font loads. */}
      <text x="58" y="38.5" fill={PAPER} fontSize="8.4" letterSpacing="0.8" style={{ fontFamily: "var(--font-manrope)", fontWeight: 800 }}>
        PRINTED
      </text>
      <text x="58" y="51" fill={GOLD} fontSize="8.4" letterSpacing="0.8" textLength="66" lengthAdjust="spacing" style={{ fontFamily: "var(--font-manrope)", fontWeight: 800 }}>
        IN MOROCCO
      </text>
    </svg>
  );
}

/** A sky-blue wave blob with a cream line. */
export function StickerWave({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const d = "M14 52 C 10 26 34 10 58 16 C 80 6 108 18 106 44 C 116 66 96 92 68 88 C 44 98 16 84 14 52Z";
  return (
    <svg viewBox="0 0 120 104" className={className} style={{ ...stickerShadow, ...style }} aria-hidden="true" focusable="false">
      <path d={d} fill="#fff" stroke="#fff" strokeWidth="12" strokeLinejoin="round" />
      <path d={d} fill={SKY} />
      <path d="M26 56 q 10 -9 20 0 t 20 0 t 20 0 t 16 -2" fill="none" stroke={PAPER} strokeWidth="4" strokeLinecap="round" />
      <circle cx="80" cy="34" r="8" fill={GOLD} />
    </svg>
  );
}

/** The logo's four-point gold star, as a small accent. */
export function Sparkle({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden="true" focusable="false">
      <path d="M12 1.5 C 12.9 8.4 15.6 11.1 22.5 12 C 15.6 12.9 12.9 15.6 12 22.5 C 11.1 15.6 8.4 12.9 1.5 12 C 8.4 11.1 11.1 8.4 12 1.5Z" fill="currentColor" />
    </svg>
  );
}

/** Dappled sunlight through leaves: a soft, slowly swaying shadow laid over a surface. */
export function LeafShadow({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const leaves: [number, number, number, number][] = [
    [120, 60, 28, -30],
    [190, 96, 32, 20],
    [80, 140, 30, -50],
    [240, 150, 26, 35],
    [150, 190, 34, -10],
    [60, 230, 24, -60],
    [220, 236, 30, 40],
    [130, 270, 26, -25],
    [300, 90, 24, 50],
    [320, 200, 28, 10],
    [30, 90, 22, -20],
  ];
  return (
    <div className={`pointer-events-none ${className}`} style={style} aria-hidden="true">
      <svg viewBox="0 0 360 320" className="size-full origin-top animate-sway" style={{ filter: "blur(7px)" }}>
        <g fill="rgb(92 70 36)">
          <path d="M-20 10 C 80 60 160 120 220 200 C 260 250 300 280 380 300" fill="none" stroke="rgb(92 70 36)" strokeWidth="6" />
          {leaves.map(([x, y, s, r]) => (
            <ellipse key={`${x}-${y}`} cx={x} cy={y} rx={s} ry={s * 0.42} transform={`rotate(${r} ${x} ${y})`} />
          ))}
        </g>
      </svg>
    </div>
  );
}
