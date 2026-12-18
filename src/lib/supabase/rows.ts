import type { Database } from "./database.types";

/**
 * Row types derived from the generated `Database` type, so `npm run db:types`
 * can overwrite database.types.ts without touching the rest of the code.
 */
type Tables = Database["public"]["Tables"];

/**
 * products.product_type is `text` guarded by a CHECK constraint, which the type
 * generator can't express (it emits `string`). The database guarantees these two
 * values, so the row type narrows it here instead of in the generated file.
 */
export type ProductType = "poster" | "sticker";

export type ProductRow = Omit<Tables["products"]["Row"], "product_type"> & { product_type: ProductType };
export type ProductVariantRow = Tables["product_variants"]["Row"];
export type ProductImageRow = Tables["product_images"]["Row"];
export type ProductFileRow = Tables["product_files"]["Row"];
export type CategoryRow = Tables["categories"]["Row"];
export type CollectionRow = Tables["collections"]["Row"];
export type StoreSettingsRow = Tables["store_settings"]["Row"];
export type AdminProfileRow = Tables["admin_profiles"]["Row"];
