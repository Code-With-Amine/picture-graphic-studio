import Link from "next/link";
import type { ComponentProps } from "react";

export type ButtonVariant = "primary" | "gold" | "outline" | "ghost" | "danger" | "whatsapp";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold " +
  "transition-[background-color,color,border-color,box-shadow,transform] duration-300 ease-soft active:translate-y-px motion-reduce:transform-none " +
  "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

// Charcoal and gold buttons carry a bright top edge and a warm shadow, and rise slightly on hover,
// like a satin object under studio light. The outline button is frosted cream glass.
const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-[linear-gradient(180deg,#2c2f37,#17191e)] text-paper shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_10px_24px_-12px_rgb(23_25_30/0.55)] " +
    "hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.16),0_0_0_4px_rgb(217_185_120/0.28),0_16px_30px_-14px_rgb(23_25_30/0.55)]",
  gold:
    "bg-[linear-gradient(180deg,#e8cf99,#d9b978)] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.5),0_10px_22px_-12px_rgb(118_87_26/0.6)] " +
    "hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.55),0_0_0_4px_rgb(217_185_120/0.3),0_16px_28px_-14px_rgb(118_87_26/0.6)]",
  outline:
    "border border-ink/15 bg-paper-white/70 text-ink shadow-[inset_0_1px_0_#fff,0_1px_2px_rgb(74_56_24/0.08)] backdrop-blur-sm " +
    "hover:-translate-y-0.5 hover:border-ink/35 hover:bg-white hover:shadow-[inset_0_1px_0_#fff,0_12px_24px_-14px_rgb(74_56_24/0.4)]",
  ghost: "text-ink hover:bg-ink/6",
  danger: "bg-blush-deep text-white hover:bg-[#a23a32]",
  // WhatsApp's own green is not a brand colour of ours; ink + gold keeps the page coherent.
  whatsapp:
    "bg-[linear-gradient(180deg,#2c2f37,#17191e)] text-gold shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_10px_24px_-12px_rgb(23_25_30/0.55)] hover:-translate-y-0.5",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-[13px]",
  md: "h-11 px-6 text-sm",
  lg: "h-13 px-8 text-[15px]",
};

export function buttonClass({
  variant = "primary",
  size = "md",
  className = "",
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return `${base} ${variants[variant]} ${sizes[size]} ${className}`.trim();
}

type ButtonProps = ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize };

export function Button({ variant, size, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass({ variant, size, className })} {...rest} />;
}

type ButtonLinkProps = ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize };

export function ButtonLink({ variant, size, className, ...rest }: ButtonLinkProps) {
  return <Link className={buttonClass({ variant, size, className })} {...rest} />;
}
