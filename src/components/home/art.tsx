/**
 * Brand illustrations used while the shop has no photography of its own (and in
 * the promo sections). Purely decorative, so they are hidden from assistive tech.
 */

export const ArtSphere = () => (
  <svg viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true" focusable="false">
    <rect width="200" height="250" fill="#17191E" />
    <circle cx="100" cy="102" r="54" fill="#D9B978" />
    <path d="M-10 150C40 108 80 192 130 150s60-30 90-10v110H-10Z" fill="#7896D4" />
    <path d="M-10 188C40 152 90 226 140 188s50-22 80-8v70H-10Z" fill="#E78B83" />
  </svg>
);

export const ArtSunset = () => (
  <svg viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true" focusable="false">
    <rect width="200" height="250" fill="#E78B83" />
    <circle cx="100" cy="116" r="58" fill="#F5F1E8" />
    <rect y="116" width="200" height="134" fill="#17191E" />
    <rect y="138" width="200" height="5" fill="#D9B978" />
    <rect y="158" width="200" height="8" fill="#D9B978" />
    <rect y="182" width="200" height="12" fill="#D9B978" />
  </svg>
);

export const ArtWaves = () => (
  <svg viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice" className="size-full" aria-hidden="true" focusable="false">
    <rect width="200" height="250" fill="#7896D4" />
    <g fill="none" stroke="#F5F1E8" strokeWidth="5" strokeLinecap="round">
      <path d="M14 62q18-20 36 0t36 0 36 0 36 0" />
      <path d="M-4 88q18-20 36 0t36 0 36 0 36 0 36 0" />
      <path d="M14 114q18-20 36 0t36 0 36 0 36 0" />
    </g>
    <circle cx="146" cy="188" r="30" fill="#D9B978" />
    <circle cx="146" cy="188" r="30" fill="none" stroke="#17191E" strokeWidth="5" strokeDasharray="2 9" strokeLinecap="round" transform="rotate(-20 146 188) scale(1.28) translate(-40 -52)" />
  </svg>
);

/** A living-room sketch with a poster being positioned — the "Try it in your space" promise. */
export function RoomSketch() {
  return (
    <svg viewBox="0 0 480 330" className="h-auto w-full" role="img" aria-label="Illustration of a poster being placed on a living-room wall">
      <rect width="480" height="330" rx="22" fill="#E9E2D0" />
      <rect y="246" width="480" height="84" fill="#CDBE9C" />
      <rect y="240" width="480" height="8" fill="#B9A97F" />
      {/* sofa */}
      <rect x="92" y="196" width="296" height="74" rx="20" fill="#7896D4" />
      <rect x="76" y="214" width="46" height="62" rx="16" fill="#6785C4" />
      <rect x="358" y="214" width="46" height="62" rx="16" fill="#6785C4" />
      <rect x="116" y="232" width="248" height="34" rx="10" fill="#8CA8E0" />
      <circle cx="152" cy="226" r="16" fill="#E78B83" />
      <circle cx="334" cy="228" r="14" fill="#D9B978" />
      {/* lamp */}
      <path d="M432 250V120" stroke="#17191E" strokeWidth="4" strokeLinecap="round" />
      <path d="M414 120h36l-8-26h-20Z" fill="#17191E" />
      <ellipse cx="432" cy="252" rx="16" ry="4" fill="#17191E" />
      {/* the poster */}
      <rect x="166" y="36" width="148" height="166" rx="3" fill="#17191E" />
      <svg x="174" y="44" width="132" height="150" viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice">
        <rect width="200" height="250" fill="#E78B83" />
        <circle cx="100" cy="116" r="58" fill="#F5F1E8" />
        <rect y="116" width="200" height="134" fill="#17191E" />
        <rect y="138" width="200" height="5" fill="#D9B978" />
        <rect y="158" width="200" height="8" fill="#D9B978" />
        <rect y="182" width="200" height="12" fill="#D9B978" />
      </svg>
      {/* selection handles */}
      <rect x="158" y="28" width="164" height="182" rx="4" fill="none" stroke="#D9B978" strokeWidth="2" strokeDasharray="6 5" />
      {[
        [158, 28],
        [322, 28],
        [322, 210],
        [158, 210],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="7" fill="#F5F1E8" stroke="#D9B978" strokeWidth="3" />
      ))}
      {/* soft shadow under the frame */}
      <ellipse cx="240" cy="214" rx="76" ry="6" fill="#17191E" opacity=".12" />
    </svg>
  );
}

const GRID = 12;
const CELL = 14;
function pixelColor(x: number, y: number) {
  const d = Math.hypot(x - (GRID - 1) / 2, y - (GRID - 1) / 2);
  if (d < 2.5) return "#D9B978";
  if (d < 4.1) return "#E78B83";
  if (d < 5.4) return "#7896D4";
  return "#EBE5D6";
}

/** Rough pixels on the left, clean vector shapes on the right. */
export function PixelToVector() {
  const size = GRID * CELL;
  return (
    <svg viewBox={`0 0 ${size * 2 + 56} ${size}`} className="h-auto w-full" role="img" aria-label="A pixelated picture turning into smooth vector shapes">
      <g>
        {Array.from({ length: GRID * GRID }, (_, i) => {
          const x = i % GRID;
          const y = Math.floor(i / GRID);
          return <rect key={i} x={x * CELL} y={y * CELL} width={CELL} height={CELL} fill={pixelColor(x, y)} />;
        })}
      </g>
      <g stroke="#17191E" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d={`M${size + 14} ${size / 2}h28M${size + 32} ${size / 2 - 10}l10 10-10 10`} />
      </g>
      <g transform={`translate(${size + 56} 0)`}>
        <rect width={size} height={size} fill="#EBE5D6" />
        <circle cx={size / 2} cy={size / 2} r={5.4 * CELL} fill="#7896D4" />
        <circle cx={size / 2} cy={size / 2} r={4.1 * CELL} fill="#E78B83" />
        <circle cx={size / 2} cy={size / 2} r={2.5 * CELL} fill="#D9B978" />
      </g>
    </svg>
  );
}
