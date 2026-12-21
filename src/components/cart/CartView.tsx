"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import { CheckIcon, CopyIcon, ImageIcon, MinusIcon, PlusIcon, SparkleIcon, TrashIcon, WhatsAppIcon } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/section";
import { customerStore, useCustomer, validateCustomer, type CustomerErrors } from "@/lib/cart/customer";
import { fetchLiveCartData } from "@/lib/cart/live";
import { reconcileCart, type PriceChange } from "@/lib/cart/reconcile";
import { useCart } from "@/lib/cart/store";
import type { CartLine } from "@/lib/cart/types";
import { MAX_QUANTITY } from "@/lib/cart/types";
import { formatMAD } from "@/lib/money";
import { useHydrated } from "@/lib/useHydrated";
import { buildOrderLink, buildOrderMessage, type OrderMessageInput } from "@/lib/whatsapp";

interface Prepared {
  url: string;
  message: string;
  compact: boolean;
  signature: string;
}

interface Notice {
  priceChanges: PriceChange[];
  unavailable: CartLine[];
}

const field =
  "h-12 w-full rounded-xl border bg-paper-white px-4 text-[15px] outline-none transition placeholder:text-ink-muted/60 focus:border-ink aria-[invalid=true]:border-blush-deep";

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-blush-deep">
          {error}
        </p>
      )}
    </div>
  );
}

function LineImage({ line }: { line: CartLine }) {
  return (
    <div className="relative aspect-[4/5] w-20 shrink-0 overflow-hidden rounded-xl bg-paper-deep ring-1 ring-ink/5 sm:w-24">
      {line.imageUrl ? (
        <Image src={line.imageUrl} alt="" fill sizes="96px" quality={60} className="object-cover" />
      ) : (
        <div className="flex size-full items-center justify-center text-ink/30">
          {line.custom ? <SparkleIcon size={28} /> : <ImageIcon size={28} />}
        </div>
      )}
    </div>
  );
}

export function CartView() {
  const hydrated = useHydrated();
  const { lines, count, subtotalCents, hasPriceOnRequest, dispatch } = useCart();
  const customer = useCustomer();

  const [notes, setNotes] = useState("");
  const [touched, setTouched] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [opened, setOpened] = useState(false);
  const [copied, setCopied] = useState(false);

  const errors: CustomerErrors = useMemo(() => validateCustomer(customer), [customer]);
  const showErrors = touched ? errors : {};
  const signature = useMemo(
    () => JSON.stringify([lines.map((l) => [l.key, l.quantity, l.unitPriceCents, l.previewUrl ?? null]), customer, notes]),
    [lines, customer, notes],
  );
  const current = prepared && prepared.signature === signature ? prepared : null;
  const outdated = prepared && !current;

  // The cart lives in this browser's storage, so it can only be drawn after hydration. Both this placeholder and the
  // empty state reserve the same viewport-relative height, which keeps the footer below the fold (no layout shift).
  if (!hydrated) {
    return (
      <div className="min-h-[60svh] space-y-4" aria-hidden="true">
        <div className="skeleton h-32 rounded-2xl" />
        <div className="skeleton h-32 rounded-2xl" />
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="min-h-[60svh]">
        <EmptyState
          title="Your cart is empty"
          icon={<WhatsAppIcon size={22} />}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <ButtonLink href="/products">Browse the shop</ButtonLink>
              <ButtonLink href="/create" variant="outline">
                Create your own artwork
              </ButtonLink>
            </div>
          }
        >
          Add a poster or sticker and your cart appears here. There&apos;s no account to create — when you&apos;re ready, you send it to us on WhatsApp.
        </EmptyState>
      </div>
    );
  }

  async function prepare() {
    setTouched(true);
    setError(null);
    setNotice(null);
    setPrepared(null);
    setOpened(false);

    const found = validateCustomer(customer);
    const firstInvalid = (["name", "phone", "city", "address"] as const).find((k) => found[k]);
    if (firstInvalid) {
      document.getElementById(`cust-${firstInvalid}`)?.focus();
      return;
    }

    setChecking(true);
    try {
      const live = await fetchLiveCartData(lines.filter((l) => !l.priceOnRequest).map((l) => l.variantId));
      if (!live.store.whatsappNumber) {
        setError("Ordering on WhatsApp isn't switched on yet — the shop hasn't added its WhatsApp number. Please check back soon.");
        return;
      }
      const reconciled = reconcileCart(lines, live.variants);
      if (!reconciled.clean) {
        dispatch({ type: "replaceAll", lines: reconciled.lines });
        setNotice({ priceChanges: reconciled.priceChanges, unavailable: reconciled.unavailable });
        return;
      }

      const origin = window.location.origin;
      const input: OrderMessageInput = {
        storeName: live.store.storeName,
        greeting: live.store.greeting,
        lines: lines.map((l) => ({
          name: l.name,
          variantLabel: [l.sizeLabel, l.material].filter(Boolean).join(" · "),
          quantity: l.quantity,
          unitPriceCents: l.unitPriceCents,
          priceOnRequest: l.priceOnRequest,
          url: l.slug && !l.custom ? `${origin}/products/${l.slug}` : undefined,
          personalised: l.custom
            ? { kind: l.custom.type, note: l.custom.note, artworkUrl: l.custom.artworkUrl ?? undefined }
            : undefined,
          previewUrl: l.previewUrl ?? undefined,
        })),
        customer: { ...customer, notes },
      };
      const link = buildOrderLink(live.store.whatsappNumber, input);
      setPrepared({ url: link.url, message: buildOrderMessage(input, { compact: link.compact }), compact: link.compact, signature });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong while preparing your message. Please try again.");
    } finally {
      setChecking(false);
    }
  }

  async function copyMessage() {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      document.getElementById("order-message")?.focus();
    }
  }

  const invalid = (k: keyof CustomerErrors) => (showErrors[k] ? true : undefined);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_26rem] lg:items-start">
      {/* ------------------------------------------------ items */}
      <section aria-labelledby="cart-items">
        <h2 id="cart-items" className="sr-only">
          Items in your cart
        </h2>
        <ul className="mat-paper divide-y divide-ink/[0.07] rounded-[1.75rem] px-4 ring-1 ring-ink/[0.06] sm:px-6">
          {lines.map((line) => (
            <li key={line.key} className="flex gap-4 py-5 sm:gap-5">
              <LineImage line={line} />
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-[17px] font-bold leading-snug tracking-tight">
                      {line.slug && !line.custom ? (
                        <Link href={`/products/${line.slug}`} className="hover:underline">
                          {line.name}
                        </Link>
                      ) : (
                        line.name
                      )}
                    </h3>
                    <p className="mt-0.5 text-sm text-ink-muted">{[line.sizeLabel, line.material].filter(Boolean).join(" · ")}</p>
                    {line.custom && (
                      <p className="mt-1.5 text-sm text-ink-soft">
                        <span className="rounded-full bg-gold/40 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide">Personalised {line.custom.type}</span>
                        {line.custom.note && <span className="mt-1.5 block line-clamp-2 text-ink-muted">“{line.custom.note}”</span>}
                      </p>
                    )}
                    {line.previewUrl && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
                        <ImageIcon size={15} />
                        <a href={line.previewUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
                          Your room picture is shared with this order
                        </a>
                        <button
                          type="button"
                          onClick={() => dispatch({ type: "setPreview", key: line.key, url: null })}
                          className="rounded-full px-2 py-1 text-[13px] font-semibold text-ink underline-offset-4 hover:underline"
                          aria-label={`Don't share the room picture for ${line.name}`}
                        >
                          Don&apos;t share
                        </button>
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 text-right font-display text-[17px] font-bold tabular-nums">
                    {line.priceOnRequest ? <span className="text-sm font-semibold text-ink-muted">Price in chat</span> : formatMAD(line.unitPriceCents * line.quantity)}
                  </p>
                </div>

                <div className="mt-auto flex items-center justify-between pt-3">
                  <div className="inline-flex h-10 items-center rounded-full border border-paper-line" role="group" aria-label={`Quantity for ${line.name}`}>
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "setQuantity", key: line.key, quantity: line.quantity - 1 })}
                      disabled={line.quantity <= 1}
                      className="inline-flex size-10 items-center justify-center rounded-full transition hover:bg-ink/6 disabled:opacity-40"
                      aria-label="Decrease quantity"
                    >
                      <MinusIcon size={16} />
                    </button>
                    <span className="min-w-7 text-center text-sm font-semibold tabular-nums" aria-live="polite">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "setQuantity", key: line.key, quantity: line.quantity + 1 })}
                      disabled={line.quantity >= MAX_QUANTITY}
                      className="inline-flex size-10 items-center justify-center rounded-full transition hover:bg-ink/6 disabled:opacity-40"
                      aria-label="Increase quantity"
                    >
                      <PlusIcon size={16} />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "remove", key: line.key })}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium text-ink-muted transition hover:bg-ink/6 hover:text-blush-deep"
                    aria-label={`Remove ${line.name} from cart`}
                  >
                    <TrashIcon size={16} /> Remove
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <p className="mt-5 text-sm text-ink-muted">
          Your cart is saved in this browser only.{" "}
          <button type="button" onClick={() => dispatch({ type: "clear" })} className="font-medium underline underline-offset-4 hover:text-ink">
            Empty cart
          </button>
        </p>
      </section>

      {/* ------------------------------------------------ order panel */}
      <aside className="space-y-6 lg:sticky lg:top-28" aria-label="Order summary">
        <div className="mat-paper rounded-[1.75rem] p-6 ring-1 ring-ink/[0.06]">
          <h2 className="h-section text-2xl">Order summary</h2>
          <dl className="mt-4 space-y-2 text-[15px]">
            <div className="flex justify-between">
              <dt className="text-ink-muted">
                Items ({count})
              </dt>
              <dd className="font-semibold tabular-nums">{formatMAD(subtotalCents)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-muted">Delivery &amp; payment</dt>
              <dd className="text-right text-ink-muted">Agreed in the chat</dd>
            </div>
          </dl>
          <p className="mt-4 flex items-baseline justify-between border-t border-ink/[0.08] pt-4">
            <span className="font-semibold">Items total</span>
            <span className="font-display text-2xl font-extrabold tabular-nums">{formatMAD(subtotalCents)}</span>
          </p>
          {hasPriceOnRequest && <p className="mt-3 text-sm text-ink-muted">Personalised pieces are priced in the chat, so they aren&apos;t included in this total.</p>}
        </div>

        <form
          className="mat-paper rounded-[1.75rem] p-6 ring-1 ring-ink/[0.06]"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void prepare();
          }}
        >
          <h2 className="h-section text-2xl">Delivery details</h2>
          <p className="mt-1 text-sm text-ink-muted">Saved on this device only, so your next order is quicker.</p>

          <div className="mt-5 space-y-4">
            <Field id="cust-name" label="Full name" error={showErrors.name}>
              <input
                id="cust-name"
                className={`${field} border-paper-line`}
                autoComplete="name"
                value={customer.name}
                onChange={(e) => customerStore.update({ name: e.target.value })}
                aria-invalid={invalid("name")}
                aria-describedby={showErrors.name ? "cust-name-error" : undefined}
                maxLength={80}
              />
            </Field>
            <Field id="cust-phone" label="Phone number" error={showErrors.phone}>
              <input
                id="cust-phone"
                className={`${field} border-paper-line`}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+212 6…"
                value={customer.phone}
                onChange={(e) => customerStore.update({ phone: e.target.value })}
                aria-invalid={invalid("phone")}
                aria-describedby={showErrors.phone ? "cust-phone-error" : undefined}
                maxLength={30}
              />
            </Field>
            <Field id="cust-city" label="City" error={showErrors.city}>
              <input
                id="cust-city"
                className={`${field} border-paper-line`}
                autoComplete="address-level2"
                value={customer.city}
                onChange={(e) => customerStore.update({ city: e.target.value })}
                aria-invalid={invalid("city")}
                aria-describedby={showErrors.city ? "cust-city-error" : undefined}
                maxLength={80}
              />
            </Field>
            <Field id="cust-address" label="Delivery address" error={showErrors.address}>
              <input
                id="cust-address"
                className={`${field} border-paper-line`}
                autoComplete="street-address"
                value={customer.address}
                onChange={(e) => customerStore.update({ address: e.target.value })}
                aria-invalid={invalid("address")}
                aria-describedby={showErrors.address ? "cust-address-error" : undefined}
                maxLength={200}
              />
            </Field>
            <Field id="cust-notes" label="Notes for us (optional)">
              <textarea
                id="cust-notes"
                rows={3}
                className="w-full rounded-xl border border-paper-line bg-paper-white px-4 py-3 text-[15px] outline-none transition placeholder:text-ink-muted/60 focus:border-ink"
                placeholder="Delivery time, gift message…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={300}
              />
            </Field>
          </div>

          {notice && (
            <div role="alert" className="mt-5 rounded-2xl bg-gold/30 p-4 text-sm leading-relaxed">
              <p className="font-semibold">We refreshed your cart from the live shop — please review it.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {notice.priceChanges.map((c) => (
                  <li key={c.key}>
                    {c.name}: {formatMAD(c.oldCents)} → <strong>{formatMAD(c.newCents)}</strong>
                  </li>
                ))}
                {notice.unavailable.map((l) => (
                  <li key={l.key}>
                    {l.name} ({[l.sizeLabel, l.material].filter(Boolean).join(" · ")}) is no longer available and was removed.
                  </li>
                ))}
              </ul>
              <p className="mt-2">Press the button again when you&apos;re happy with the cart.</p>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-5 rounded-2xl bg-blush/25 p-4 text-sm font-medium leading-relaxed text-ink">
              {error}
            </p>
          )}

          <Button type="submit" size="lg" variant="whatsapp" className="mt-6 w-full" disabled={checking}>
            <WhatsAppIcon size={20} /> {checking ? "Checking prices…" : current ? "Prepare the message again" : "Prepare my WhatsApp order"}
          </Button>
          <p className="mt-3 text-center text-xs leading-relaxed text-ink-muted">
            Nothing is sent from this page. We&apos;ll build your message — you open WhatsApp and press Send.
          </p>
        </form>

        {outdated && (
          <p role="status" className="rounded-2xl bg-paper-deep p-4 text-sm">
            Your cart or details changed after the message was prepared. Press the button above to prepare it again.
          </p>
        )}

        {current && (
          <section aria-labelledby="ready-title" className="relative overflow-hidden rounded-[1.75rem] bg-paper-white p-6 shadow-float ring-1 ring-gold/45">
            <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[image:var(--iris)]" />
            <h2 id="ready-title" className="h-section flex items-center gap-2.5 text-2xl">
              <span aria-hidden="true" className="inline-flex size-7 items-center justify-center rounded-full bg-gold text-ink">
                <CheckIcon size={15} />
              </span>
              Your message is ready
            </h2>
            <label htmlFor="order-message" className="mt-4 block text-sm font-medium text-ink-muted">
              This is exactly what will appear in WhatsApp:
            </label>
            <textarea
              id="order-message"
              readOnly
              rows={Math.min(14, current.message.split("\n").length + 1)}
              value={current.message}
              onFocus={(e) => e.currentTarget.select()}
              className="mt-2 w-full resize-y rounded-2xl border border-ink/10 bg-paper/70 p-3 font-mono text-[12.5px] leading-relaxed text-ink outline-none focus:border-gold-deep"
            />
            {current.compact && <p className="mt-2 text-xs text-ink-muted">Your cart is large, so product links were left out to keep the message short.</p>}

            <a
              href={current.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpened(true)}
              className={buttonClass({ variant: "gold", size: "lg", className: "mt-4 w-full" })}
            >
              <WhatsAppIcon size={20} /> Open WhatsApp
            </a>
            <button
              type="button"
              onClick={copyMessage}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-ink/15 py-3 text-sm font-semibold transition hover:bg-ink/5"
            >
              {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />} {copied ? "Copied" : "Copy the message instead"}
            </button>

            <p className="mt-4 text-sm leading-relaxed text-ink-muted">
              <strong className="text-ink">Your order is not placed yet.</strong> In WhatsApp, press <strong className="text-ink">Send</strong>. We&apos;ll reply to
              confirm availability, delivery and payment — your order only counts once we&apos;ve confirmed it with you in the chat.
            </p>

            {opened && (
              <div className="mt-5 rounded-2xl bg-paper-deep/70 p-4 text-sm ring-1 ring-ink/[0.06]" role="status">
                <p className="font-semibold">Did you press Send in WhatsApp?</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: "clear" });
                      setPrepared(null);
                      setOpened(false);
                      setNotes("");
                    }}
                    className="rounded-full bg-gold px-4 py-2 font-semibold text-ink transition hover:bg-[#e4c88f]"
                  >
                    Yes — empty my cart
                  </button>
                  <button type="button" onClick={() => setOpened(false)} className="rounded-full border border-ink/15 px-4 py-2 font-semibold transition hover:bg-ink/5">
                    Not yet — keep it
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}
