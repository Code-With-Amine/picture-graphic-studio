import Image from "next/image";

/** The StreamSphere mark: a sphere with two flowing "streams" and a spark. */
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="16" fill="#17191E" />
      <path d="M5.2 19.8c3.3-6 7.6-8.7 12-6.7 3.1 1.4 5.4 1 9.6-3.3" stroke="#D9B978" strokeWidth="2.3" strokeLinecap="round" fill="none" />
      <path d="M6.4 24.6c3.7-3.7 7.4-4.7 10.7-3.2 2.7 1.2 5.2.9 8.8-1.7" stroke="#7896D4" strokeWidth="2.3" strokeLinecap="round" fill="none" />
      <circle cx="23.6" cy="8.6" r="2.3" fill="#E78B83" />
    </svg>
  );
}

/**
 * Brand lockup. When the owner uploads a logo in the admin it replaces the mark;
 * otherwise the built-in mark + wordmark is used.
 */
export function Logo({ name = "StreamSphere", logoUrl, light = false }: { name?: string; logoUrl?: string | null; light?: boolean }) {
  if (logoUrl) {
    return <Image src={logoUrl} alt={name} width={160} height={40} className="h-9 w-auto object-contain" priority />;
  }
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={34} />
      <span className={`font-display text-[19px] font-extrabold tracking-tight ${light ? "text-paper" : "text-ink"}`}>{name}</span>
    </span>
  );
}
