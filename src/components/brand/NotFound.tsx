import { ButtonLink } from "@/components/ui/button";

/** The orbit motif, with its little sphere gone wandering. */
function DriftingOrbit() {
  return (
    <svg viewBox="0 0 420 230" className="w-full max-w-[24rem]" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="nf-pearl" cx="36%" cy="30%" r="78%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#f3ece2" />
          <stop offset="1" stopColor="#cdbc9c" />
        </radialGradient>
        <linearGradient id="nf-iris" x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#f4ddd7" />
          <stop offset="0.3" stopColor="#e6def3" />
          <stop offset="0.55" stopColor="#dae4f5" />
          <stop offset="0.78" stopColor="#ddefe6" />
          <stop offset="1" stopColor="#f3e6c7" />
        </linearGradient>
        <radialGradient id="nf-shadow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#4a3818" stopOpacity="0.2" />
          <stop offset="1" stopColor="#4a3818" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="196" cy="206" rx="96" ry="13" fill="url(#nf-shadow)" />
      <path d="M26 132A172 50 -8 0 1 362 86" fill="none" stroke="#d9b978" strokeWidth="2" />
      <circle cx="190" cy="118" r="52" fill="url(#nf-pearl)" />
      <circle cx="190" cy="118" r="52" fill="url(#nf-iris)" opacity="0.7" style={{ mixBlendMode: "multiply" }} />
      <ellipse cx="172" cy="94" rx="16" ry="9" fill="#fff" opacity="0.6" transform="rotate(-28 172 94)" />
      <path d="M362 86A172 50 -8 0 1 26 132" fill="none" stroke="#d9b978" strokeWidth="2" strokeDasharray="1 8" strokeLinecap="round" />
      <path d="M318 150C344 136 364 112 382 82" fill="none" stroke="#e78b83" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" />
      <circle cx="388" cy="70" r="11" fill="#e78b83" />
      <path d="M86 28Q86 42 100 42Q86 42 86 56Q86 42 72 42Q86 42 86 28Z" fill="#c9a45c" />
    </svg>
  );
}

/** The 404 message (inside the shop frame, and on its own for URLs outside it). */
export function NotFoundView() {
  return (
    <div className="container-page flex min-h-[62vh] flex-col items-center justify-center py-16 text-center sm:py-24">
      <DriftingOrbit />
      <p className="eyebrow mt-8">Error 404</p>
      <h1 className="h-display mt-3 max-w-[16ch] text-[2.6rem] leading-[1.04] sm:text-6xl">This page drifted out of orbit.</h1>
      <p className="mt-4 max-w-md text-[17px] leading-relaxed text-ink-muted text-pretty">
        The link may be old, or the piece you&apos;re looking for is no longer available.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/products">Browse the shop</ButtonLink>
        <ButtonLink href="/" variant="outline">
          Back to home
        </ButtonLink>
      </div>
    </div>
  );
}
