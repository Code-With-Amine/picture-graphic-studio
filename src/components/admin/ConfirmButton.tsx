"use client";

import type { ComponentProps } from "react";

/** A submit button that asks "are you sure?" first (used for destructive Server Actions). */
export function ConfirmButton({ message, onClick, ...rest }: ComponentProps<"button"> & { message: string }) {
  return (
    <button
      {...rest}
      type="submit"
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented && !window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
