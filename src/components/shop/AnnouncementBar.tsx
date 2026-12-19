import { getStoreSettings } from "@/lib/data/catalog";

/** One-line message the owner sets in Admin → Settings (shipping notice, promo…). */
export async function AnnouncementBar() {
  const { announcement } = await getStoreSettings();
  if (!announcement) return null;
  return (
    <div className="border-b border-gold/30 bg-gold-soft/70 px-4 py-2 text-center text-[13px] font-medium text-ink">
      <p className="mx-auto max-w-3xl text-balance">{announcement}</p>
    </div>
  );
}
