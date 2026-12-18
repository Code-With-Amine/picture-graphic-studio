"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** false while rendering on the server and during hydration, true afterwards. Avoids "flash of empty cart". */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
