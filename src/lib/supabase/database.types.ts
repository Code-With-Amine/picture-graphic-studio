/**
 * Database types for the StreamSphere schema (supabase/migrations/*).
 *
 * Regenerate from the live project with:
 *   npm run db:types
 * (requires `npx supabase login`). Until then this file mirrors the migrations.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Rel<Col extends string, Target extends string, Name extends string> = {
  foreignKeyName: Name;
  columns: [Col];
  isOneToOne: false;
  referencedRelation: Target;
  referencedColumns: ["id"];
};

/** Builds the Row/Insert/Update triple the Supabase client expects. */
type TableDef<Row, Required extends keyof Row, Relationships extends unknown[] = []> = {
  Row: Row;
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required>>;
  Update: Partial<Row>;
  Relationships: Relationships;
};

type TaxonomyRow = {
  id: string;
  slug: string;
  name: string;
  name_ar: string | null;
  description: string | null;
  image_path: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  name_ar: string | null;
  tagline: string | null;
  description: string | null;
  description_ar: string | null;
  product_type: "poster" | "sticker";
  category_id: string | null;
  is_published: boolean;
  is_featured: boolean;
  is_custom_template: boolean;
  published_at: string | null;
  artwork_path: string | null;
  price_from_cents: number;
  sort_order: number;
  seo_title: string | null;
  seo_description: string | null;
  created_at: string;
  updated_at: string;
};

type ProductVariantRow = {
  id: string;
  product_id: string;
  size_label: string;
  material: string;
  width_mm: number | null;
  height_mm: number | null;
  price_cents: number;
  compare_at_price_cents: number | null;
  sku: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  path: string;
  alt_text: string | null;
  sort_order: number;
  created_at: string;
};

type ProductFileRow = {
  id: string;
  product_id: string;
  path: string;
  original_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  note: string | null;
  created_at: string;
};

type StoreSettingsRow = {
  id: boolean;
  store_name: string;
  tagline: string;
  whatsapp_number: string | null;
  whatsapp_greeting: string;
  logo_path: string | null;
  hero_image_path: string | null;
  hero_eyebrow: string | null;
  hero_title: string | null;
  hero_subtitle: string | null;
  announcement: string | null;
  delivery_note: string | null;
  contact_email: string | null;
  instagram_url: string | null;
  tiktok_url: string | null;
  facebook_url: string | null;
  updated_at: string;
  updated_by: string | null;
};

type AdminProfileRow = {
  user_id: string;
  display_name: string | null;
  role: "owner" | "admin";
  created_at: string;
};

type CategoryRow = TaxonomyRow;
type CollectionRow = TaxonomyRow;

export type Database = {
  public: {
    Tables: {
      admin_profiles: TableDef<AdminProfileRow, "user_id">;
      categories: TableDef<CategoryRow, "slug" | "name">;
      collections: TableDef<CollectionRow, "slug" | "name">;
      products: TableDef<
        ProductRow,
        "slug" | "name" | "product_type",
        [Rel<"category_id", "categories", "products_category_id_fkey">]
      >;
      product_collections: {
        Row: { product_id: string; collection_id: string; created_at: string };
        Insert: { product_id: string; collection_id: string; created_at?: string };
        Update: { product_id?: string; collection_id?: string; created_at?: string };
        Relationships: [
          Rel<"product_id", "products", "product_collections_product_id_fkey">,
          Rel<"collection_id", "collections", "product_collections_collection_id_fkey">,
        ];
      };
      product_variants: TableDef<
        ProductVariantRow,
        "product_id" | "size_label" | "material" | "price_cents",
        [Rel<"product_id", "products", "product_variants_product_id_fkey">]
      >;
      product_images: TableDef<
        ProductImageRow,
        "product_id" | "path",
        [Rel<"product_id", "products", "product_images_product_id_fkey">]
      >;
      product_files: TableDef<
        ProductFileRow,
        "product_id" | "path",
        [Rel<"product_id", "products", "product_files_product_id_fkey">]
      >;
      store_settings: TableDef<StoreSettingsRow, never>;
    };
    Views: { [_ in never]: never };
    Functions: {
      admin_delete_product: { Args: { p_id: string }; Returns: Json };
      admin_setup_status: { Args: Record<string, never>; Returns: Json };
      admin_upsert_product: { Args: { p: Json }; Returns: Json };
      claim_first_admin: { Args: { p_code: string }; Returns: undefined };
      is_admin: { Args: Record<string, never>; Returns: boolean };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
