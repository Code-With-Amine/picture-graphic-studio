"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { saveSettings } from "@/app/admin/_actions/settings";
import { Button } from "@/components/ui/button";
import { ExternalIcon, ImageIcon, UploadIcon, WhatsAppIcon } from "@/components/ui/icons";
import { fieldErrors, settingsSchema } from "@/lib/admin/schemas";
import { IMAGE_ACCEPT, checkImageFile, removeObjects, uploadImage } from "@/lib/admin/upload";
import { BUCKETS, publicUrl } from "@/lib/storage";
import type { StoreSettingsRow } from "@/lib/supabase/rows";
import { formatWhatsappNumber, normalizeWhatsappNumber } from "@/lib/whatsapp";
import { Card, Field, inputClass, textareaClass } from "./ui";

interface Values {
  storeName: string;
  tagline: string;
  whatsappNumber: string;
  whatsappGreeting: string;
  logoPath: string | null;
  heroImagePath: string | null;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  announcement: string;
  deliveryNote: string;
  contactEmail: string;
  instagramUrl: string;
  tiktokUrl: string;
  facebookUrl: string;
}

const toValues = (s: StoreSettingsRow): Values => ({
  storeName: s.store_name,
  tagline: s.tagline,
  whatsappNumber: s.whatsapp_number ? formatWhatsappNumber(s.whatsapp_number) : "",
  whatsappGreeting: s.whatsapp_greeting,
  logoPath: s.logo_path,
  heroImagePath: s.hero_image_path,
  heroEyebrow: s.hero_eyebrow ?? "",
  heroTitle: s.hero_title ?? "",
  heroSubtitle: s.hero_subtitle ?? "",
  announcement: s.announcement ?? "",
  deliveryNote: s.delivery_note ?? "",
  contactEmail: s.contact_email ?? "",
  instagramUrl: s.instagram_url ?? "",
  tiktokUrl: s.tiktok_url ?? "",
  facebookUrl: s.facebook_url ?? "",
});

function ImagePicker({
  label,
  hint,
  currentUrl,
  allowSvg,
  onPick,
  onClear,
  wide,
}: {
  label: string;
  hint: string;
  currentUrl: string | null;
  allowSvg?: boolean;
  onPick: (file: File) => void;
  onClear: () => void;
  wide?: boolean;
}) {
  return (
    <div>
      <p className="text-sm font-semibold">{label}</p>
      <div className="mt-1.5 flex items-center gap-4">
        <div className={`relative shrink-0 overflow-hidden rounded-xl bg-paper-deep ring-1 ring-ink/5 ${wide ? "h-24 w-40" : "size-24"}`}>
          {currentUrl ? (
            <Image src={currentUrl} alt="" fill sizes="160px" unoptimized={currentUrl.startsWith("blob:") || currentUrl.endsWith(".svg")} className="object-contain" />
          ) : (
            <span className="flex size-full items-center justify-center text-ink/30">
              <ImageIcon size={26} />
            </span>
          )}
        </div>
        <div className="space-y-2">
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-paper-line px-4 text-sm font-semibold hover:border-ink">
            <UploadIcon size={16} /> {currentUrl ? "Replace" : "Choose image"}
            <input
              type="file"
              accept={allowSvg ? `${IMAGE_ACCEPT},image/svg+xml` : IMAGE_ACCEPT}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) onPick(f);
              }}
            />
          </label>
          {currentUrl && (
            <button type="button" onClick={onClear} className="block text-sm font-semibold text-ink-muted hover:text-blush-deep">
              Remove
            </button>
          )}
          <p className="max-w-64 text-xs leading-relaxed text-ink-muted">{hint}</p>
        </div>
      </div>
    </div>
  );
}

export function SettingsForm({ settings }: { settings: StoreSettingsRow }) {
  const router = useRouter();
  const [v, setV] = useState<Values>(() => toValues(settings));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [heroFile, setHeroFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [heroPreview, setHeroPreview] = useState<string | null>(null);
  const urls = useRef<Set<string>>(new Set());
  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const set = (patch: Partial<Values>) => setV((p) => ({ ...p, ...patch }));
  const digits = v.whatsappNumber.trim() ? normalizeWhatsappNumber(v.whatsappNumber) : null;

  function pick(kind: "logo" | "hero", file: File) {
    const isSvg = file.type === "image/svg+xml";
    const problem = isSvg && kind === "logo" ? (file.size > 1024 * 1024 ? "SVG logos must be under 1 MB." : null) : checkImageFile(file);
    if (problem) return setMessage({ tone: "error", text: problem });
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    if (kind === "logo") {
      setLogoFile(file);
      setLogoPreview(url);
    } else {
      setHeroFile(file);
      setHeroPreview(url);
    }
  }

  async function uploadBrand(kind: "logo" | "hero", file: File): Promise<string> {
    if (file.type === "image/svg+xml") {
      const path = `logo/${crypto.randomUUID()}.svg`;
      const { createClient } = await import("@/lib/supabase/client");
      const { error } = await createClient().storage.from(BUCKETS.brandAssets).upload(path, file, { contentType: "image/svg+xml", cacheControl: "31536000" });
      if (error) throw new Error(`Upload failed: ${error.message}`);
      return path;
    }
    return uploadImage(BUCKETS.brandAssets, kind, file, kind === "logo" ? { maxEdge: 800, quality: 0.92 } : { maxEdge: 2000, quality: 0.86 });
  }

  async function submit() {
    if (busy) return;
    setMessage(null);
    const draft = {
      store_name: v.storeName,
      tagline: v.tagline,
      whatsapp_number: v.whatsappNumber,
      whatsapp_greeting: v.whatsappGreeting,
      logo_path: v.logoPath,
      hero_image_path: v.heroImagePath,
      hero_eyebrow: v.heroEyebrow,
      hero_title: v.heroTitle,
      hero_subtitle: v.heroSubtitle,
      announcement: v.announcement,
      delivery_note: v.deliveryNote,
      contact_email: v.contactEmail,
      instagram_url: v.instagramUrl,
      tiktok_url: v.tiktokUrl,
      facebook_url: v.facebookUrl,
    };
    const parsed = settingsSchema.safeParse(draft);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setMessage({ tone: "error", text: "Please fix the highlighted fields." });
      return;
    }
    setErrors({});
    setBusy(true);
    const uploaded: string[] = [];
    try {
      let logoPath = v.logoPath;
      let heroPath = v.heroImagePath;
      if (logoFile) uploaded.push((logoPath = await uploadBrand("logo", logoFile)));
      if (heroFile) uploaded.push((heroPath = await uploadBrand("hero", heroFile)));

      const result = await saveSettings({ ...draft, logo_path: logoPath, hero_image_path: heroPath });
      if (!result.ok) {
        await removeObjects(BUCKETS.brandAssets, uploaded).catch(() => {});
        setErrors(result.fieldErrors ?? {});
        setMessage({ tone: "error", text: result.error });
        return;
      }
      setLogoFile(null);
      setHeroFile(null);
      setMessage({
        tone: "ok",
        text: result.whatsappNumber
          ? `Saved. Orders will be sent to ${formatWhatsappNumber(result.whatsappNumber)}.`
          : "Saved. No WhatsApp number is set, so customers can't send orders yet.",
      });
      set({ logoPath, heroImagePath: heroPath, whatsappNumber: result.whatsappNumber ? formatWhatsappNumber(result.whatsappNumber) : "" });
      router.refresh();
    } catch (e) {
      await removeObjects(BUCKETS.brandAssets, uploaded).catch(() => {});
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Could not save. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  const e = (k: string) => errors[k];
  const logoUrl = logoPreview ?? publicUrl(BUCKETS.brandAssets, v.logoPath);
  const heroUrl = heroPreview ?? publicUrl(BUCKETS.brandAssets, v.heroImagePath);

  return (
    <form
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        void submit();
      }}
      className="space-y-6 pb-28"
    >
      {message && (
        <div role={message.tone === "error" ? "alert" : "status"} className={`rounded-2xl px-5 py-4 text-sm font-medium leading-relaxed ${message.tone === "ok" ? "bg-gold/35" : "bg-blush/30"}`}>
          {message.text}
        </div>
      )}

      <Card
        title="WhatsApp ordering"
        description="Customers build a cart on the site, and the prepared message opens in WhatsApp to this number. They always press Send themselves — nothing is delivered until they do."
      >
        <div className="grid gap-5 md:grid-cols-2">
          <Field
            id="s-whatsapp"
            label="Your WhatsApp number"
            error={e("whatsapp_number")}
            hint="International format with the country code, e.g. +212 6 12 34 56 78. Leave empty to switch ordering off."
          >
            <input
              id="s-whatsapp"
              type="tel"
              inputMode="tel"
              value={v.whatsappNumber}
              onChange={(ev) => set({ whatsappNumber: ev.target.value })}
              aria-invalid={e("whatsapp_number") ? true : undefined}
              className={inputClass}
              placeholder="+212 6 00 00 00 00"
            />
            {digits && (
              <a
                href={`https://wa.me/${digits}?text=${encodeURIComponent("Test message from my StreamSphere admin")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
              >
                <WhatsAppIcon size={16} /> Open a chat with {formatWhatsappNumber(digits)} to test <ExternalIcon size={14} />
              </a>
            )}
          </Field>
          <Field id="s-greeting" label="First line of every order message" error={e("whatsapp_greeting")}>
            <input id="s-greeting" value={v.whatsappGreeting} maxLength={200} onChange={(ev) => set({ whatsappGreeting: ev.target.value })} className={inputClass} />
          </Field>
          <Field id="s-delivery" label="Delivery & payment note (optional)" hint="Shown in the site footer, e.g. “Delivery across Morocco. Payment on delivery, confirmed on WhatsApp.”" error={e("delivery_note")} className="md:col-span-2">
            <textarea id="s-delivery" value={v.deliveryNote} rows={2} maxLength={300} onChange={(ev) => set({ deliveryNote: ev.target.value })} className={textareaClass} />
          </Field>
        </div>
      </Card>

      <Card title="Store identity">
        <div className="grid gap-5 md:grid-cols-2">
          <Field id="s-name" label="Store name" error={e("store_name")}>
            <input id="s-name" value={v.storeName} maxLength={60} onChange={(ev) => set({ storeName: ev.target.value })} aria-invalid={e("store_name") ? true : undefined} className={inputClass} />
          </Field>
          <Field id="s-tagline" label="Tagline" error={e("tagline")}>
            <input id="s-tagline" value={v.tagline} maxLength={120} onChange={(ev) => set({ tagline: ev.target.value })} aria-invalid={e("tagline") ? true : undefined} className={inputClass} />
          </Field>
          <ImagePicker
            label="Logo"
            hint="Replaces the built-in StreamSphere mark in the header and footer. PNG, WebP, JPEG or SVG; a wide logo on a transparent background works best."
            currentUrl={logoUrl}
            allowSvg
            wide
            onPick={(f) => pick("logo", f)}
            onClear={() => {
              setLogoFile(null);
              setLogoPreview(null);
              set({ logoPath: null });
            }}
          />
          <Field id="s-email" label="Contact email (optional)" error={e("contact_email")}>
            <input id="s-email" type="email" value={v.contactEmail} maxLength={120} onChange={(ev) => set({ contactEmail: ev.target.value })} aria-invalid={e("contact_email") ? true : undefined} className={inputClass} />
          </Field>
          <Field id="s-instagram" label="Instagram link" error={e("instagram_url")}>
            <input id="s-instagram" type="url" value={v.instagramUrl} placeholder="https://instagram.com/…" onChange={(ev) => set({ instagramUrl: ev.target.value })} aria-invalid={e("instagram_url") ? true : undefined} className={inputClass} />
          </Field>
          <Field id="s-tiktok" label="TikTok link" error={e("tiktok_url")}>
            <input id="s-tiktok" type="url" value={v.tiktokUrl} placeholder="https://tiktok.com/@…" onChange={(ev) => set({ tiktokUrl: ev.target.value })} aria-invalid={e("tiktok_url") ? true : undefined} className={inputClass} />
          </Field>
          <Field id="s-facebook" label="Facebook link" error={e("facebook_url")}>
            <input id="s-facebook" type="url" value={v.facebookUrl} placeholder="https://facebook.com/…" onChange={(ev) => set({ facebookUrl: ev.target.value })} aria-invalid={e("facebook_url") ? true : undefined} className={inputClass} />
          </Field>
        </div>
      </Card>

      <Card title="Home page" description="All optional. Anything you leave empty falls back to the default StreamSphere wording.">
        <div className="grid gap-5 md:grid-cols-2">
          <Field id="s-announcement" label="Announcement bar" hint="One line at the very top of every page — shipping news, a promo… Empty hides the bar." error={e("announcement")} className="md:col-span-2">
            <input id="s-announcement" value={v.announcement} maxLength={200} onChange={(ev) => set({ announcement: ev.target.value })} className={inputClass} />
          </Field>
          <Field id="s-eyebrow" label="Hero label" error={e("hero_eyebrow")}>
            <input id="s-eyebrow" value={v.heroEyebrow} maxLength={80} onChange={(ev) => set({ heroEyebrow: ev.target.value })} className={inputClass} />
          </Field>
          <Field id="s-herotitle" label="Hero headline" error={e("hero_title")}>
            <input id="s-herotitle" value={v.heroTitle} maxLength={100} onChange={(ev) => set({ heroTitle: ev.target.value })} className={inputClass} placeholder={v.tagline} />
          </Field>
          <Field id="s-herosub" label="Hero text" error={e("hero_subtitle")} className="md:col-span-2">
            <textarea id="s-herosub" value={v.heroSubtitle} rows={2} maxLength={300} onChange={(ev) => set({ heroSubtitle: ev.target.value })} className={textareaClass} />
          </Field>
          <div className="md:col-span-2">
            <ImagePicker
              label="Hero image"
              hint="Optional. When set it replaces the illustrated poster stack. Portrait photos work best."
              currentUrl={heroUrl}
              onPick={(f) => pick("hero", f)}
              onClear={() => {
                setHeroFile(null);
                setHeroPreview(null);
                set({ heroImagePath: null });
              }}
            />
          </div>
        </div>
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-paper-line bg-paper-white/95 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-end gap-3 px-4 py-3 sm:px-8">
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Save settings"}
          </Button>
        </div>
      </div>
    </form>
  );
}
