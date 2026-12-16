-- =============================================================================
-- StreamSphere — 2/4 — grants and Row Level Security
--
--   Visitors (anon)      : read ACTIVE catalogue data + public store settings.
--   Signed-in non-admins : exactly the same as visitors (no extra rights).
--   Administrators       : full control, decided by public.is_admin().
--   Print files          : administrators only. Never readable by visitors.
--
-- Every write policy re-checks public.is_admin(); the UI is never the guard.
-- =============================================================================

-- Start from zero on OUR tables (Supabase default privileges are generous).
revoke all on table
  public.admin_profiles, public.categories, public.collections, public.products,
  public.product_collections, public.product_variants, public.product_images,
  public.product_files, public.store_settings
from anon, authenticated;

-- Visitors: read-only on public catalogue tables.
grant select on table
  public.categories, public.collections, public.products, public.product_collections,
  public.product_variants, public.product_images, public.store_settings
to anon, authenticated;

-- Authenticated users may attempt writes; RLS below only lets administrators through.
grant insert, update, delete on table
  public.categories, public.collections, public.products, public.product_collections,
  public.product_variants, public.product_images
to authenticated;
grant select, insert, update, delete on table public.product_files to authenticated;
grant insert, update on table public.store_settings to authenticated;
grant select on table public.admin_profiles to authenticated;

alter table public.admin_profiles      enable row level security;
alter table public.categories          enable row level security;
alter table public.collections         enable row level security;
alter table public.products            enable row level security;
alter table public.product_collections enable row level security;
alter table public.product_variants    enable row level security;
alter table public.product_images      enable row level security;
alter table public.product_files       enable row level security;
alter table public.store_settings      enable row level security;

-- -----------------------------------------------------------------------------
-- admin_profiles: you can see your own row; admins can see all. No API writes.
-- -----------------------------------------------------------------------------
create policy admin_profiles_select on public.admin_profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- -----------------------------------------------------------------------------
-- categories / collections
-- -----------------------------------------------------------------------------
create policy categories_select on public.categories
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy categories_insert on public.categories
  for insert to authenticated with check ((select public.is_admin()));
create policy categories_update on public.categories
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy categories_delete on public.categories
  for delete to authenticated using ((select public.is_admin()));

create policy collections_select on public.collections
  for select to anon, authenticated
  using (is_active or (select public.is_admin()));
create policy collections_insert on public.collections
  for insert to authenticated with check ((select public.is_admin()));
create policy collections_update on public.collections
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy collections_delete on public.collections
  for delete to authenticated using ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- products: the public only sees published products
-- -----------------------------------------------------------------------------
create policy products_select on public.products
  for select to anon, authenticated
  using (is_published or (select public.is_admin()));
create policy products_insert on public.products
  for insert to authenticated with check ((select public.is_admin()));
create policy products_update on public.products
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy products_delete on public.products
  for delete to authenticated using ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- product_variants / product_images: visible only through a published product
-- -----------------------------------------------------------------------------
create policy product_variants_select on public.product_variants
  for select to anon, authenticated
  using (
    (select public.is_admin())
    or (
      is_active
      and exists (select 1 from public.products p where p.id = product_id and p.is_published)
    )
  );
create policy product_variants_insert on public.product_variants
  for insert to authenticated with check ((select public.is_admin()));
create policy product_variants_update on public.product_variants
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy product_variants_delete on public.product_variants
  for delete to authenticated using ((select public.is_admin()));

create policy product_images_select on public.product_images
  for select to anon, authenticated
  using (
    (select public.is_admin())
    or exists (select 1 from public.products p where p.id = product_id and p.is_published)
  );
create policy product_images_insert on public.product_images
  for insert to authenticated with check ((select public.is_admin()));
create policy product_images_update on public.product_images
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy product_images_delete on public.product_images
  for delete to authenticated using ((select public.is_admin()));

create policy product_collections_select on public.product_collections
  for select to anon, authenticated
  using (
    (select public.is_admin())
    or (
      exists (select 1 from public.products p where p.id = product_id and p.is_published)
      and exists (select 1 from public.collections c where c.id = collection_id and c.is_active)
    )
  );
create policy product_collections_insert on public.product_collections
  for insert to authenticated with check ((select public.is_admin()));
create policy product_collections_update on public.product_collections
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy product_collections_delete on public.product_collections
  for delete to authenticated using ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- product_files (original print files): administrators ONLY, nobody else.
-- -----------------------------------------------------------------------------
create policy product_files_select on public.product_files
  for select to authenticated using ((select public.is_admin()));
create policy product_files_insert on public.product_files
  for insert to authenticated with check ((select public.is_admin()));
create policy product_files_update on public.product_files
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy product_files_delete on public.product_files
  for delete to authenticated using ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- store_settings: public read (it feeds the storefront); only admins write.
-- No delete policy/grant: the single row can never be removed through the API.
-- -----------------------------------------------------------------------------
create policy store_settings_select on public.store_settings
  for select to anon, authenticated using (true);
create policy store_settings_insert on public.store_settings
  for insert to authenticated with check ((select public.is_admin()));
create policy store_settings_update on public.store_settings
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
