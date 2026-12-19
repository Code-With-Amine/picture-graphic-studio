"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckIcon, SparkleIcon } from "@/components/ui/icons";
import type { StudioGraphic } from "@/lib/creator/graphic";
import { newCustomKey, useCart } from "@/lib/cart/store";
import type { CartProductType, NewCartLine } from "@/lib/cart/types";
import { renderShareable } from "@/lib/create/share";
import { MAX_CUSTOMER_UPLOAD_BYTES, uploadCustomerImage } from "@/lib/customer-previews";
import type { CustomTemplate } from "@/lib/data/types";
import { exportGraphic } from "@/lib/export/exporters";
import { formatMAD } from "@/lib/money";

export type Templates = Record<CartProductType, CustomTemplate | null>;

const NOTE_MAX = 400;
const SIZE_MAX = 80;

const field =
  "w-full rounded-xl border bg-paper px-4 text-[15px] outline-none transition placeholder:text-ink-muted/60 focus:border-ink";

type Message = { tone: "ok" | "warn"; text: string };

/**
 * "Order it as a personalised print" — sits under the vector studio. Sizes and prices come from the
 * template product the owner sets up in the admin; without one, the request is added as "price in chat".
 * Nothing is sent anywhere from here: it adds a line to the browser cart, and the customer places the
 * order by pressing Send in WhatsApp themselves.
 */
export function PersonalOrder({ graphic, templates, embedded = false }: { graphic: StudioGraphic | null; templates: Templates; embedded?: boolean }) {
  const { dispatch } = useCart();
  const ids = { size: useId(), sizeText: useId(), note: useId(), noteHint: useId() };

  const [type, setType] = useState<CartProductType>(templates.poster || !templates.sticker ? "poster" : "sticker");
  const [chosen, setChosen] = useState<Record<CartProductType, string>>({ poster: "", sticker: "" });
  const [sizeText, setSizeText] = useState("");
  const [note, setNote] = useState("");
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);

  const template = templates[type];
  const variant = template?.variants.find((v) => v.id === chosen[type]) ?? template?.variants[0] ?? null;
  const priced = template !== null && variant !== null;

  async function addToCart() {
    if (busy) return;
    setBusy(true);
    setMessage(null);

    let artworkUrl: string | null = null;
    let warning: string | null = null;
    if (share && graphic) {
      try {
        const blob = await renderShareable(
          (attempt) => exportGraphic(graphic.svg, graphic.width, graphic.height, { ...attempt, jpegBackground: graphic.background }),
          MAX_CUSTOMER_UPLOAD_BYTES,
        );
        artworkUrl = await uploadCustomerImage(blob, "artwork");
      } catch (e) {
        warning = e instanceof Error ? e.message : "We couldn't share the picture.";
      }
    }

    const custom = { type, note: note.trim(), artworkUrl };
    const line: NewCartLine =
      template && variant
        ? {
            productId: template.productId,
            slug: template.slug,
            name: `Custom ${type}`,
            variantId: variant.id,
            sizeLabel: variant.sizeLabel,
            material: variant.material,
            unitPriceCents: variant.priceCents,
            imageUrl: artworkUrl,
            custom,
          }
        : {
            productId: `custom-${type}`,
            slug: "",
            name: `Custom ${type}`,
            variantId: `custom-${type}`,
            sizeLabel: sizeText.trim() || "Size to be agreed",
            material: "",
            unitPriceCents: 0,
            priceOnRequest: true,
            imageUrl: artworkUrl,
            custom,
          };
    dispatch({ type: "add", line, newKey: newCustomKey() });

    const where = "It's in your cart — nothing has been sent yet. Open the cart when you're ready to send it to us on WhatsApp.";
    setMessage(
      warning
        ? { tone: "warn", text: `Added to your cart, but we couldn't share your graphic: ${warning} ${where}` }
        : { tone: "ok", text: `Added to your cart${artworkUrl ? ", with a link to your graphic" : ""}. ${where}` },
    );
    setBusy(false);
  }

  return (
    <section aria-labelledby="print-heading" className={embedded ? "bg-paper-white p-5 sm:p-8" : "mt-8 rounded-3xl bg-paper-white p-5 ring-1 ring-ink/5 sm:p-8"}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-12">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-deep">Make it real</p>
          <h2 id="print-heading" className="h-section mt-2 text-3xl text-balance sm:text-4xl">
            Order it as a personalised print
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted text-pretty">
            Love your graphic? We can print it as a poster or a sticker. Choose a size, add the request to your cart and send it to us on WhatsApp — we confirm everything with you in the chat before
            anything is printed.
          </p>

          <div className="mt-6 overflow-hidden rounded-2xl bg-paper-deep ring-1 ring-ink/5">
            {graphic ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={graphic.url}
                alt="Your finished vector graphic"
                width={graphic.width}
                height={graphic.height}
                className="mx-auto max-h-72 w-full object-contain"
                draggable={false}
              />
            ) : (
              <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 px-6 text-center text-sm text-ink-muted">
                <SparkleIcon size={22} />
                <p>Your finished graphic appears here once the studio above has made one.</p>
              </div>
            )}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void addToCart();
          }}
          className="space-y-6"
        >
          <fieldset>
            <legend className="text-sm font-semibold">What would you like?</legend>
            <div className="mt-2 inline-flex rounded-full bg-paper p-1" role="radiogroup" aria-label="Poster or sticker">
              {(["poster", "sticker"] as const).map((t) => (
                <label key={t} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="print-type"
                    value={t}
                    checked={type === t}
                    onChange={() => {
                      setType(t);
                      setMessage(null);
                    }}
                    className="peer sr-only"
                  />
                  <span className="block rounded-full px-6 py-2 text-sm font-semibold capitalize transition peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-deep">
                    {t}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {priced ? (
            <div>
              <label htmlFor={ids.size} className="text-sm font-semibold">
                Size &amp; material
              </label>
              <select
                id={ids.size}
                value={variant.id}
                onChange={(e) => setChosen((c) => ({ ...c, [type]: e.target.value }))}
                className={`${field} mt-1.5 h-12`}
              >
                {template.variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {[v.sizeLabel, v.material].filter(Boolean).join(" · ")} — {formatMAD(v.priceCents)}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label htmlFor={ids.sizeText} className="text-sm font-semibold">
                Size you have in mind <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <input
                id={ids.sizeText}
                value={sizeText}
                onChange={(e) => setSizeText(e.target.value.slice(0, SIZE_MAX))}
                maxLength={SIZE_MAX}
                placeholder={type === "poster" ? "e.g. A3, or 50 × 70 cm" : "e.g. 8 cm wide"}
                className={`${field} mt-1.5 h-12`}
              />
              <p className="mt-1.5 text-sm text-ink-muted">Prices for personalised {type}s are confirmed with you in the WhatsApp chat.</p>
            </div>
          )}

          <div>
            <label htmlFor={ids.note} className="text-sm font-semibold">
              Anything we should know? <span className="font-normal text-ink-muted">(optional)</span>
            </label>
            <textarea
              id={ids.note}
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))}
              maxLength={NOTE_MAX}
              rows={3}
              aria-describedby={ids.noteHint}
              placeholder="Colours to keep, text to add, finish, when you need it…"
              className={`${field} mt-1.5 resize-y py-3 leading-relaxed`}
            />
            <p id={ids.noteHint} className="mt-1 text-right text-xs text-ink-muted tabular-nums">
              {note.length}/{NOTE_MAX}
            </p>
          </div>

          <label className={`flex items-start gap-3 text-sm leading-relaxed ${graphic ? "cursor-pointer" : "opacity-60"}`}>
            <input
              type="checkbox"
              checked={share && !!graphic}
              disabled={!graphic}
              onChange={(e) => setShare(e.target.checked)}
              className="mt-1 size-4 shrink-0 accent-ink"
            />
            <span>
              <strong className="font-semibold">Send StreamSphere a picture of my graphic with this request.</strong>{" "}
              <span className="text-ink-muted">
                It uploads a picture of the finished graphic above — not your original photo — and adds a link to your WhatsApp message. Anyone with the link can open it. Leave this off and nothing
                leaves your device: export the graphic above and attach it in the chat yourself.
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="lg" disabled={busy}>
              {busy ? "Adding…" : priced ? `Add to cart — ${formatMAD(variant.priceCents)}` : "Add request to cart"}
            </Button>
            {message && (
              <Link href="/cart" className="inline-flex h-13 items-center rounded-full border border-ink/30 px-6 text-sm font-semibold transition hover:border-ink hover:bg-ink hover:text-paper">
                View cart
              </Link>
            )}
          </div>

          <div role="status" aria-live="polite" className="min-h-0">
            {message && (
              <p
                className={`flex items-start gap-2 rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  message.tone === "ok" ? "bg-gold/25 text-ink" : "bg-blush/25 text-ink"
                }`}
              >
                <CheckIcon size={18} className="mt-0.5 shrink-0" />
                <span>{message.text}</span>
              </p>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
