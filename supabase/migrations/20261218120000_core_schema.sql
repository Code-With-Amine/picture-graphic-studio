-- =============================================================================
-- StreamSphere — 1/4 — core schema
--
-- Tables : admin_profiles, categories, collections, products,
--          product_collections, product_variants, product_images,
--          product_files, store_settings
-- Money  : integer centimes (1 MAD = 100). Currency is always MAD.
-- Safety : every constraint a client could violate is enforced here, not only
--          in the UI. Row Level Security is added in the next migration.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm  with schema extensions;

-- Internal helpers live in a schema that is NOT exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public;

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- admin_profiles — who is an administrator. Rows are created ONLY by
-- public.claim_first_admin() (one-time, setup-code protected) or by the project
-- owner in the Supabase SQL editor. There is no public registration path.
-- -----------------------------------------------------------------------------
create table public.admin_profiles (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or length(display_name) <= 80),
  role         text not null default 'owner' check (role in ('owner', 'admin')),
  created_at   timestamptz not null default now()
);

comment on table public.admin_profiles is
  'Users allowed to manage the store. Written only by claim_first_admin() or by the project owner via SQL.';

-- There can only ever be ONE owner. Even if two claims raced, the second fails.
create unique index admin_profiles_single_owner_idx
  on public.admin_profiles ((true)) where role = 'owner';

-- Returns true when the calling user is an administrator. SECURITY DEFINER so
-- that RLS policies can call it without recursing into admin_profiles RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_profiles ap where ap.user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- categories & collections
-- -----------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique
              check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name        text not null check (length(btrim(name)) between 1 and 80),
  name_ar     text check (name_ar is null or length(name_ar) <= 80),
  description text check (description is null or length(description) <= 600),
  image_path  text check (image_path is null or length(image_path) <= 300),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index categories_active_sort_idx on public.categories (is_active, sort_order, name);
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function private.set_updated_at();

create table public.collections (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique
              check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name        text not null check (length(btrim(name)) between 1 and 80),
  name_ar     text check (name_ar is null or length(name_ar) <= 80),
  description text check (description is null or length(description) <= 600),
  image_path  text check (image_path is null or length(image_path) <= 300),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index collections_active_sort_idx on public.collections (is_active, sort_order, name);
create trigger collections_set_updated_at
  before update on public.collections
  for each row execute function private.set_updated_at();

-- -----------------------------------------------------------------------------
-- products
-- -----------------------------------------------------------------------------
create table public.products (
  id                 uuid primary key default gen_random_uuid(),
  slug               text not null unique
                     check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 100),
  name               text not null check (length(btrim(name)) between 1 and 120),
  name_ar            text check (name_ar is null or length(name_ar) <= 120),
  tagline            text check (tagline is null or length(tagline) <= 160),
  description        text check (description is null or length(description) <= 5000),
  description_ar     text check (description_ar is null or length(description_ar) <= 5000),
  product_type       text not null check (product_type in ('poster', 'sticker')),
  category_id        uuid references public.categories (id) on delete set null,
  is_published       boolean not null default false,
  is_featured        boolean not null default false,
  -- A "template" product has no artwork of its own: the customer supplies the
  -- artwork through Create Your Own Artwork (personalised poster / sticker).
  is_custom_template boolean not null default false,
  published_at       timestamptz,
  -- Flat, front-on artwork (product-images bucket) used by the preview studio.
  -- The ORIGINAL print files are kept separately in product_files / product-designs.
  artwork_path       text check (artwork_path is null or length(artwork_path) <= 300),
  -- Cheapest active variant, maintained by trigger; used for sorting/filtering.
  price_from_cents   integer not null default 0 check (price_from_cents >= 0),
  sort_order         integer not null default 0,
  seo_title          text check (seo_title is null or length(seo_title) <= 120),
  seo_description    text check (seo_description is null or length(seo_description) <= 300),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index products_public_idx
  on public.products (is_published, is_custom_template, published_at desc);
create index products_featured_idx
  on public.products (is_featured, sort_order) where is_published;
create index products_category_idx on public.products (category_id);
create index products_type_idx on public.products (product_type);
create index products_price_idx on public.products (price_from_cents);
create index products_name_trgm_idx
  on public.products using gin (name extensions.gin_trgm_ops);
create index products_name_ar_trgm_idx
  on public.products using gin (name_ar extensions.gin_trgm_ops);

create or replace function private.products_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Remember when the product first went live ("new arrivals").
  if new.is_published and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger products_before_write
  before insert or update on public.products
  for each row execute function private.products_before_write();
create trigger products_set_updated_at
  before update on public.products
  for each row execute function private.set_updated_at();

create table public.product_collections (
  product_id    uuid not null references public.products (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (product_id, collection_id)
);
create index product_collections_collection_idx on public.product_collections (collection_id);

-- -----------------------------------------------------------------------------
-- product_variants — size + material + price (MAD centimes)
-- -----------------------------------------------------------------------------
create table public.product_variants (
  id                     uuid primary key default gen_random_uuid(),
  product_id             uuid not null references public.products (id) on delete cascade,
  size_label             text not null check (length(btrim(size_label)) between 1 and 60),
  material               text not null check (length(btrim(material)) between 1 and 80),
  -- Physical size, used by the preview studio to show the print to scale.
  width_mm               integer check (width_mm is null or width_mm between 1 and 5000),
  height_mm              integer check (height_mm is null or height_mm between 1 and 5000),
  price_cents            integer not null check (price_cents >= 0),
  compare_at_price_cents integer check (compare_at_price_cents is null or compare_at_price_cents > price_cents),
  sku                    text unique check (sku is null or length(sku) between 1 and 64),
  is_active              boolean not null default true,
  sort_order             integer not null default 0,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (product_id, size_label, material)
);
create index product_variants_product_idx
  on public.product_variants (product_id, is_active, sort_order);
create trigger product_variants_set_updated_at
  before update on public.product_variants
  for each row execute function private.set_updated_at();

create or replace function private.refresh_product_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product uuid;
begin
  v_product := case when tg_op = 'DELETE' then old.product_id else new.product_id end;

  update public.products p
     set price_from_cents = coalesce(
           (select min(v.price_cents)
              from public.product_variants v
             where v.product_id = p.id and v.is_active), 0)
   where p.id = v_product;

  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    update public.products p
       set price_from_cents = coalesce(
             (select min(v.price_cents)
                from public.product_variants v
               where v.product_id = p.id and v.is_active), 0)
     where p.id = old.product_id;
  end if;

  return null;
end;
$$;

create trigger product_variants_refresh_price
  after insert or update or delete on public.product_variants
  for each row execute function private.refresh_product_price();

-- -----------------------------------------------------------------------------
-- product_images — public gallery (product-images bucket)
-- product_files  — ORIGINAL print files (product-designs bucket, private)
-- -----------------------------------------------------------------------------
create table public.product_images (
  id         uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  path       text not null unique check (length(path) between 1 and 300),
  alt_text   text check (alt_text is null or length(alt_text) <= 200),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, sort_order);

create table public.product_files (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id) on delete cascade,
  path          text not null unique check (length(path) between 1 and 300),
  original_name text check (original_name is null or length(original_name) <= 200),
  mime_type     text check (mime_type is null or length(mime_type) <= 120),
  size_bytes    bigint check (size_bytes is null or size_bytes >= 0),
  note          text check (note is null or length(note) <= 300),
  created_at    timestamptz not null default now()
);
create index product_files_product_idx on public.product_files (product_id);

-- -----------------------------------------------------------------------------
-- store_settings — exactly one row (id is always true)
-- Everything in this table is PUBLIC (it feeds the storefront and the WhatsApp
-- link). Never store secrets here.
-- -----------------------------------------------------------------------------
create table public.store_settings (
  id                boolean primary key default true check (id),
  store_name        text not null default 'StreamSphere'
                    check (length(btrim(store_name)) between 1 and 60),
  tagline           text not null default 'Art that feels like you.'
                    check (length(tagline) <= 120),
  -- Digits only, international format without "+" or leading zeros (wa.me style).
  whatsapp_number   text check (whatsapp_number is null or whatsapp_number ~ '^[1-9][0-9]{7,14}$'),
  whatsapp_greeting text not null default 'Hello! I would like to place an order.'
                    check (length(whatsapp_greeting) <= 200),
  logo_path         text check (logo_path is null or length(logo_path) <= 300),
  hero_image_path   text check (hero_image_path is null or length(hero_image_path) <= 300),
  hero_eyebrow      text check (hero_eyebrow is null or length(hero_eyebrow) <= 60),
  hero_title        text check (hero_title is null or length(hero_title) <= 120),
  hero_subtitle     text check (hero_subtitle is null or length(hero_subtitle) <= 280),
  announcement      text check (announcement is null or length(announcement) <= 200),
  delivery_note     text check (delivery_note is null or length(delivery_note) <= 400),
  contact_email     text check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  instagram_url     text check (instagram_url is null or instagram_url ~* '^https://'),
  tiktok_url        text check (tiktok_url is null or tiktok_url ~* '^https://'),
  facebook_url      text check (facebook_url is null or facebook_url ~* '^https://'),
  updated_at        timestamptz not null default now(),
  updated_by        uuid references auth.users (id) on delete set null
);

create or replace function private.store_settings_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger store_settings_before_write
  before update on public.store_settings
  for each row execute function private.store_settings_before_write();

insert into public.store_settings (id) values (true) on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- First-administrator setup state (private; never exposed through the API).
-- code_hash is the SHA-256 of a one-time setup code that only the project owner
-- knows. It is armed with `npm run admin:arm` and wiped as soon as it is used.
-- -----------------------------------------------------------------------------
create table private.admin_setup (
  id         boolean primary key default true check (id),
  code_hash  text,
  armed_at   timestamptz,
  claimed_by uuid references auth.users (id) on delete set null,
  claimed_at timestamptz
);
alter table private.admin_setup enable row level security;
insert into private.admin_setup (id) values (true) on conflict (id) do nothing;
