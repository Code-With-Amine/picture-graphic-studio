export type CartProductType = "poster" | "sticker";

/** A personalised print: the customer supplies the artwork (Create Your Own Artwork). */
export interface CustomRequest {
  type: CartProductType;
  note: string;
  /** Public URL of the customer's uploaded artwork preview, if they opted in. */
  artworkUrl: string | null;
}

export interface CartLine {
  /** Unique per line. Product lines are keyed by variant so repeats merge. */
  key: string;
  productId: string;
  slug: string;
  name: string;
  variantId: string;
  sizeLabel: string;
  material: string;
  /** Snapshot price in MAD centimes; re-checked against the live catalogue at checkout. */
  unitPriceCents: number;
  /** True when no price exists yet (personalised request without a priced template). */
  priceOnRequest: boolean;
  imageUrl: string | null;
  quantity: number;
  custom?: CustomRequest;
  /**
   * Link to a picture of this item in the customer's own room (from the preview studio), which the
   * customer chose to share. It is added to the WhatsApp message so the owner can see the idea.
   */
  previewUrl?: string | null;
}

export type NewCartLine = Omit<CartLine, "key" | "quantity" | "priceOnRequest"> & {
  quantity?: number;
  priceOnRequest?: boolean;
};

export const MAX_QUANTITY = 20;
export const MAX_LINES = 30;
