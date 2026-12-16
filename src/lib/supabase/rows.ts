import type { Database } from "./database.types";

/**
 * Row types derived from the generated `Database` type, so `npm run db:types`
 * can overwrite database.types.ts without touching the rest of the code.
 */
type Tables = Database["public"]["Tables"];

export type ProductRow = Tables["products"]["Row"];
export type ProductVariantRow = Tables["product_variants"]["Row"];
export type ProductImageRow = Tables["product_images"]["Row"];
export type ProductFileRow = Tables["product_files"]["Row"];
export type CategoryRow = Tables["categories"]["Row"];
export type CollectionRow = Tables["collections"]["Row"];
export type StoreSettingsRow = Tables["store_settings"]["Row"];
export type AdminProfileRow = Tables["admin_profiles"]["Row"];

export type ProductType = ProductRow["product_type"];
