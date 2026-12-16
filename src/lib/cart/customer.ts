"use client";

import { useSyncExternalStore } from "react";

/**
 * Delivery details the customer typed on this device, remembered in
 * localStorage so a second order does not need retyping. They never leave the
 * browser except inside the WhatsApp message the customer chooses to send.
 */
export interface SavedCustomer {
  name: string;
  phone: string;
  city: string;
  address: string;
}

const KEY = "streamsphere.customer.v1";
const EMPTY: SavedCustomer = { name: "", phone: "", city: "", address: "" };

let state: SavedCustomer = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

const asText = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function parseSavedCustomer(raw: string | null): SavedCustomer {
  if (!raw) return EMPTY;
  try {
    const json = JSON.parse(raw) as Record<string, unknown>;
    if (!json || typeof json !== "object") return EMPTY;
    return { name: asText(json.name, 80), phone: asText(json.phone, 30), city: asText(json.city, 80), address: asText(json.address, 200) };
  } catch {
    return EMPTY;
  }
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    state = parseSavedCustomer(window.localStorage.getItem(KEY));
  } catch {
    state = EMPTY;
  }
}

export const customerStore = {
  getSnapshot(): SavedCustomer {
    load();
    return state;
  },
  getServerSnapshot(): SavedCustomer {
    return EMPTY;
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  update(patch: Partial<SavedCustomer>) {
    load();
    state = { ...state, ...patch };
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* storage blocked: the form still works for this visit */
    }
    listeners.forEach((l) => l());
  },
  forget() {
    state = EMPTY;
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    listeners.forEach((l) => l());
  },
};

export function useCustomer() {
  return useSyncExternalStore(customerStore.subscribe, customerStore.getSnapshot, customerStore.getServerSnapshot);
}

export interface CustomerErrors {
  name?: string;
  phone?: string;
  city?: string;
  address?: string;
}

/** Light-touch validation: enough to make the WhatsApp message useful, no more. */
export function validateCustomer(c: SavedCustomer): CustomerErrors {
  const errors: CustomerErrors = {};
  if (c.name.trim().length < 2) errors.name = "Please enter your name.";
  const digits = c.phone.replace(/\D/g, "");
  if (!/^[+\d\s().-]{6,30}$/.test(c.phone.trim()) || digits.length < 6) errors.phone = "Enter a phone number we can reach you on.";
  if (c.city.trim().length < 2) errors.city = "Please enter your city.";
  if (c.address.trim().length < 5) errors.address = "Please enter your delivery address.";
  return errors;
}
