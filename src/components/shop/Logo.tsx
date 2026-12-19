import Image from "next/image";

/**
 * The built-in StreamSphere mark, drawn after the owner's logo: a quartered sphere inside a
 * cream coin, crossed by a gold and a charcoal orbit, with a small gold spark. It shows
 * wherever no logo has been uploaded yet, and while the uploaded one loads.
 */
export function LogoMark({ size = 32, bare = false }: { size?: number; bare?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      {!bare && <circle cx="16" cy="16" r="15.5" fill="#F7F2E8" stroke="#17191E" strokeOpacity=".12" />}
      <circle cx="16" cy="16" r="7.4" fill="#F7F2E8" />
      <path d="M16 16V8.6A7.4 7.4 0 0 0 8.6 16Z M16 16v7.4a7.4 7.4 0 0 0 7.4-7.4Z" fill="#17191E" />
      <circle cx="16" cy="16" r="3.3" fill="#F7F2E8" />
      <path d="M16 16v-3.3a3.3 3.3 0 0 1 3.3 3.3Z M16 16v3.3a3.3 3.3 0 0 1-3.3-3.3Z" fill="#17191E" />
      <circle cx="16" cy="16" r="7.4" fill="none" stroke="#17191E" strokeWidth=".9" />
      <ellipse cx="16" cy="16" rx="12.4" ry="4.4" transform="rotate(-24 16 16)" fill="none" stroke="#D9B978" strokeWidth="1.15" />
      <ellipse cx="16" cy="16" rx="11.8" ry="3.8" transform="rotate(30 16 16)" fill="none" stroke="#17191E" strokeWidth=".7" />
      <path d="M22.2 7.6Q22.2 9.9 24.5 9.9Q22.2 9.9 22.2 12.2Q22.2 9.9 19.9 9.9Q22.2 9.9 22.2 7.6Z" fill="#C9A45C" />
    </svg>
  );
}

/*
 * The uploaded logo is a square lockup: the orbit sphere on top, the "StreamSphere" wordmark
 * underneath. At header size that wordmark would be a few pixels tall, so the header shows the
 * sphere alone in a round coin (the crop below centres it) and sets the name as live text next
 * to it. If a logo with a different layout is uploaded, adjust these numbers (percentages of
 * the coin) or use variant="inline".
 */
const COIN_CROP = { size: "226%", left: "-62.85%", top: "-48.6%" } as const;

function LogoCoin({ logoUrl, size }: { logoUrl?: string | null; size: number }) {
  return (
    <span
      className="relative inline-block shrink-0 overflow-hidden rounded-full bg-[#f6f1e7] shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_6px_14px_-8px_rgb(74_56_24/0.5)] ring-1 ring-ink/10"
      style={{ width: size, height: size }}
    >
      {logoUrl ? (
        <span className="absolute" style={{ width: COIN_CROP.size, height: COIN_CROP.size, left: COIN_CROP.left, top: COIN_CROP.top }}>
          <Image src={logoUrl} alt="" fill sizes={`${Math.ceil(size * 2.26)}px`} className="object-contain" loading="eager" />
        </span>
      ) : (
        <LogoMark size={size} bare />
      )}
    </span>
  );
}

type LogoProps = {
  name?: string;
  logoUrl?: string | null;
  light?: boolean;
  /**
   * inline: the uploaded logo as is (admin screens).
   * header: sphere coin + the name as text, for the site header and menus.
   * badge: the full square logo on a paper tile, for the footer and brand pages.
   */
  variant?: "inline" | "header" | "badge";
};

/** Brand lockup. When the owner uploads a logo in the admin it is used; otherwise the built-in mark. */
export function Logo({ name = "StreamSphere", logoUrl, light = false, variant = "inline" }: LogoProps) {
  if (variant === "header") {
    return (
      <span className="flex items-center gap-2.5">
        <LogoCoin logoUrl={logoUrl} size={40} />
        <span className={`text-[1.13rem] font-semibold tracking-[-0.015em] ${light ? "text-paper" : "text-ink"}`}>{name}</span>
      </span>
    );
  }
  if (variant === "badge") {
    return logoUrl ? (
      <span className="relative block size-24 overflow-hidden rounded-[1.4rem] bg-[#f6f1e7] shadow-paper ring-1 ring-ink/8">
        <Image src={logoUrl} alt={name} fill sizes="96px" className="object-cover" />
      </span>
    ) : (
      <span className="flex items-center gap-3">
        <LogoMark size={56} />
        <span className="text-2xl font-semibold tracking-[-0.015em] text-ink">{name}</span>
      </span>
    );
  }
  if (logoUrl) {
    return <Image src={logoUrl} alt={name} width={160} height={40} className="h-9 w-auto object-contain" loading="eager" />;
  }
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={34} />
      <span className={`text-[19px] font-semibold tracking-[-0.015em] ${light ? "text-paper" : "text-ink"}`}>{name}</span>
    </span>
  );
}
