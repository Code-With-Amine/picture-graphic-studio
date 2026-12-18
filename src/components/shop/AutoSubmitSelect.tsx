"use client";

import type { ComponentProps } from "react";

/** A <select> that submits its form as soon as the choice changes (the form still works without JS via its Apply button). */
export function AutoSubmitSelect({ onChange, ...rest }: ComponentProps<"select">) {
  return (
    <select
      {...rest}
      onChange={(e) => {
        onChange?.(e);
        e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
