"use client";

import { useSyncExternalStore } from "react";
import { z } from "zod";
import { uuid } from "@/lib/uuid";
import { cartCount, cartReducer, cartSubtotalCents, hasPriceOnRequest, type CartAction } from "./reducer";
import { MAX_LINES, MAX_QUANTITY, type CartLine } from "./types";

/**
 * Browser-only cart. Persisted to localStorage so it survives reloads and is
 * shared between tabs. No account, no server round-trip, no tracking.
 */
const STORAGE_KEY = "streamsphere.cart.v1";
const EMPTY: CartLine[] = [];

const lineSchema = z.object({
  key: z.string().min(1).max(120),
  productId: z.string().min(1).max(80),
  slug: z.string().max(120),
  name: z.string().min(1).max(160),
  variantId: z.string().min(1).max(80),
  sizeLabel: z.string().max(80),
  material: z.string().max(100),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
  priceOnRequest: z.boolean().default(false),
  imageUrl: z.string().max(600).nullable(),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  // Rendered as a link, so only ever http(s) — never `javascript:` or `data:`.
  previewUrl: z.string().max(600).regex(/^https?:\/\//i).nullable().optional(),
  custom: z
    .object({
      type: z.enum(["poster", "sticker"]),
      note: z.string().max(400),
      artworkUrl: z.string().max(600).regex(/^https?:\/\//i).nullable(),
    })
    .optional(),
});

/** localStorage is untrusted input (other tabs, old versions, manual edits). */
export function parseStoredCart(raw: string | null): CartLine[] {
  if (!raw) return EMPTY;
  try {
    const json: unknown = JSON.parse(raw);
    if (!Array.isArray(json)) return EMPTY;
    const lines: CartLine[] = [];
    for (const item of json) {
      const parsed = lineSchema.safeParse(item);
      if (parsed.success) lines.push(parsed.data as CartLine);
      if (lines.length >= MAX_LINES) break;
    }
    return lines.length ? lines : EMPTY;
  } catch {
    return EMPTY;
  }
}

let state: CartLine[] = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    state = parseStoredCart(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    state = EMPTY; // storage blocked (private mode, disabled cookies)
  }
}

function persist() {
  try {
    if (state.length) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* quota or blocked storage: the in-memory cart still works for this visit */
  }
}

function emit() {
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = parseStoredCart(e.newValue);
    emit();
  });
}

export const cartStore = {
  getSnapshot(): CartLine[] {
    load();
    return state;
  },
  getServerSnapshot(): CartLine[] {
    return EMPTY;
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  dispatch(action: CartAction) {
    load();
    const next = cartReducer(state, action);
    if (next === state) return;
    state = next;
    persist();
    emit();
  },
};

/** Unique key for a personalised line (these are never merged with each other). */
export function newCustomKey(): string {
  return `c:${uuid()}`;
}

export function useCart() {
  const lines = useSyncExternalStore(cartStore.subscribe, cartStore.getSnapshot, cartStore.getServerSnapshot);
  return {
    lines,
    count: cartCount(lines),
    subtotalCents: cartSubtotalCents(lines),
    hasPriceOnRequest: hasPriceOnRequest(lines),
    dispatch: cartStore.dispatch,
  };
}
