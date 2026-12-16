-- =============================================================================
-- StreamSphere — 4/4 — administrator functions
--
--   admin_setup_status()      public   — is there an admin? is setup armed?
--   claim_first_admin(code)   signed-in — one-time, code-protected bootstrap
--   admin_upsert_product(p)   admin    — atomic product + variants + images
--   admin_delete_product(id)  admin    — delete and report files to purge
--
-- The write functions are SECURITY INVOKER: Row Level Security still applies,
-- and each one also checks public.is_admin() explicitly (defence in depth).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- First-administrator setup
-- -----------------------------------------------------------------------------
create or replace function public.admin_setup_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'has_admin', exists (select 1 from public.admin_profiles),
    'armed',     exists (select 1 from private.admin_setup s
                          where s.code_hash is not null and s.claimed_at is null)
  );
$$;

revoke all on function public.admin_setup_status() from public;
grant execute on function public.admin_setup_status() to anon, authenticated, service_role;

create or replace function public.claim_first_admin(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_hash text;
begin
  if v_uid is null then
    raise exception 'Sign in before claiming administrator access'
      using errcode = '28000';
  end if;

  if exists (select 1 from public.admin_profiles) then
    raise exception 'An administrator has already been set up'
      using errcode = '42501';
  end if;

  select s.code_hash
    into v_hash
    from private.admin_setup s
   where s.id and s.claimed_at is null;

  -- Same generic error whether setup is unarmed or the code is wrong, and a
  -- delay on every failure so the code cannot be guessed quickly.
  if v_hash is null
     or p_code is null
     or length(p_code) < 16
     or encode(extensions.digest(p_code, 'sha256'), 'hex') <> v_hash then
    perform pg_sleep(1.5);
    raise exception 'Invalid or missing setup code'
      using errcode = '42501';
  end if;

  -- Burn the code first; if two claims race, only one gets past this update.
  update private.admin_setup
     set code_hash = null, claimed_by = v_uid, claimed_at = now()
   where id and claimed_at is null and code_hash = v_hash;
  if not found then
    raise exception 'The setup code was already used'
      using errcode = '42501';
  end if;

  insert into public.admin_profiles (user_id, display_name, role)
  select u.id, nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'owner'
    from auth.users u
   where u.id = v_uid;
end;
$$;

revoke all on function public.claim_first_admin(text) from public, anon;
grant execute on function public.claim_first_admin(text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- admin_upsert_product — one atomic write for a whole product
--
-- p = {
--   id?, slug, name, name_ar?, tagline?, description?, description_ar?,
--   product_type, category_id?, is_published, is_featured, is_custom_template,
--   artwork_path?, sort_order?, seo_title?, seo_description?,
--   variants:       [{ id?, size_label, material, width_mm?, height_mm?,
--                      price_cents, compare_at_price_cents?, sku?, is_active, sort_order }],
--   images:         [{ id?, path, alt_text?, sort_order }],
--   collection_ids: [uuid]
-- }
-- Returns { id, removed_image_paths } so the caller can purge orphaned files.
-- -----------------------------------------------------------------------------
create or replace function public.admin_upsert_product(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id            uuid;
  v_item          jsonb;
  v_keep_variants uuid[];
  v_keep_images   uuid[];
  v_keep_colls    uuid[];
  v_old_paths     text[];
  v_removed       text[];
  v_old_artwork   text;
  v_new_artwork   text;
begin
  if not (select public.is_admin()) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  v_id := coalesce(nullif(p->>'id', '')::uuid, gen_random_uuid());
  v_new_artwork := nullif(p->>'artwork_path', '');

  select coalesce(array_agg(pi.path), '{}') into v_old_paths
    from public.product_images pi where pi.product_id = v_id;
  select pr.artwork_path into v_old_artwork
    from public.products pr where pr.id = v_id;

  insert into public.products as pr (
    id, slug, name, name_ar, tagline, description, description_ar, product_type,
    category_id, is_published, is_featured, is_custom_template, artwork_path,
    sort_order, seo_title, seo_description
  ) values (
    v_id,
    p->>'slug',
    p->>'name',
    nullif(p->>'name_ar', ''),
    nullif(p->>'tagline', ''),
    nullif(p->>'description', ''),
    nullif(p->>'description_ar', ''),
    p->>'product_type',
    nullif(p->>'category_id', '')::uuid,
    coalesce((p->>'is_published')::boolean, false),
    coalesce((p->>'is_featured')::boolean, false),
    coalesce((p->>'is_custom_template')::boolean, false),
    v_new_artwork,
    coalesce((p->>'sort_order')::integer, 0),
    nullif(p->>'seo_title', ''),
    nullif(p->>'seo_description', '')
  )
  on conflict (id) do update set
    slug               = excluded.slug,
    name               = excluded.name,
    name_ar            = excluded.name_ar,
    tagline            = excluded.tagline,
    description        = excluded.description,
    description_ar     = excluded.description_ar,
    product_type       = excluded.product_type,
    category_id        = excluded.category_id,
    is_published       = excluded.is_published,
    is_featured        = excluded.is_featured,
    is_custom_template = excluded.is_custom_template,
    artwork_path       = excluded.artwork_path,
    sort_order         = excluded.sort_order,
    seo_title          = excluded.seo_title,
    seo_description    = excluded.seo_description;

  -- Variants ------------------------------------------------------------------
  select coalesce(array_agg((e->>'id')::uuid), '{}') into v_keep_variants
    from jsonb_array_elements(coalesce(p->'variants', '[]'::jsonb)) e
   where nullif(e->>'id', '') is not null;

  delete from public.product_variants
   where product_id = v_id and not (id = any (v_keep_variants));

  for v_item in select * from jsonb_array_elements(coalesce(p->'variants', '[]'::jsonb)) loop
    insert into public.product_variants as pv (
      id, product_id, size_label, material, width_mm, height_mm,
      price_cents, compare_at_price_cents, sku, is_active, sort_order
    ) values (
      coalesce(nullif(v_item->>'id', '')::uuid, gen_random_uuid()),
      v_id,
      v_item->>'size_label',
      v_item->>'material',
      nullif(v_item->>'width_mm', '')::integer,
      nullif(v_item->>'height_mm', '')::integer,
      (v_item->>'price_cents')::integer,
      nullif(v_item->>'compare_at_price_cents', '')::integer,
      nullif(v_item->>'sku', ''),
      coalesce((v_item->>'is_active')::boolean, true),
      coalesce((v_item->>'sort_order')::integer, 0)
    )
    on conflict (id) do update set
      size_label             = excluded.size_label,
      material               = excluded.material,
      width_mm               = excluded.width_mm,
      height_mm              = excluded.height_mm,
      price_cents            = excluded.price_cents,
      compare_at_price_cents = excluded.compare_at_price_cents,
      sku                    = excluded.sku,
      is_active              = excluded.is_active,
      sort_order             = excluded.sort_order
    where pv.product_id = v_id;
  end loop;

  -- Gallery images --------------------------------------------------------------
  select coalesce(array_agg((e->>'id')::uuid), '{}') into v_keep_images
    from jsonb_array_elements(coalesce(p->'images', '[]'::jsonb)) e
   where nullif(e->>'id', '') is not null;

  delete from public.product_images
   where product_id = v_id and not (id = any (v_keep_images));

  for v_item in select * from jsonb_array_elements(coalesce(p->'images', '[]'::jsonb)) loop
    insert into public.product_images as pi (id, product_id, path, alt_text, sort_order)
    values (
      coalesce(nullif(v_item->>'id', '')::uuid, gen_random_uuid()),
      v_id,
      v_item->>'path',
      nullif(v_item->>'alt_text', ''),
      coalesce((v_item->>'sort_order')::integer, 0)
    )
    on conflict (id) do update set
      alt_text   = excluded.alt_text,
      sort_order = excluded.sort_order
    where pi.product_id = v_id;
  end loop;

  -- Collections -----------------------------------------------------------------
  select coalesce(array_agg(c::uuid), '{}') into v_keep_colls
    from jsonb_array_elements_text(coalesce(p->'collection_ids', '[]'::jsonb)) c;

  delete from public.product_collections
   where product_id = v_id and not (collection_id = any (v_keep_colls));

  insert into public.product_collections (product_id, collection_id)
  select v_id, unnest(v_keep_colls)
  on conflict do nothing;

  -- Files that are no longer referenced and should leave Storage ------------------
  select coalesce(array_agg(o), '{}') into v_removed
    from unnest(
           v_old_paths
           || case when v_old_artwork is not null and v_old_artwork is distinct from v_new_artwork
                   then array[v_old_artwork] else '{}'::text[] end
         ) o
   where o not in (select pi.path from public.product_images pi where pi.product_id = v_id)
     and o is distinct from v_new_artwork;

  return jsonb_build_object('id', v_id, 'removed_image_paths', to_jsonb(v_removed));
end;
$$;

revoke all on function public.admin_upsert_product(jsonb) from public, anon;
grant execute on function public.admin_upsert_product(jsonb) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- admin_delete_product — returns every Storage path that must now be purged
-- -----------------------------------------------------------------------------
create or replace function public.admin_delete_product(p_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_images  text[];
  v_designs text[];
  v_artwork text;
begin
  if not (select public.is_admin()) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  select pr.artwork_path into v_artwork from public.products pr where pr.id = p_id;
  if not found then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(pi.path), '{}') into v_images
    from public.product_images pi where pi.product_id = p_id;
  select coalesce(array_agg(pf.path), '{}') into v_designs
    from public.product_files pf where pf.product_id = p_id;

  delete from public.products where id = p_id;

  return jsonb_build_object(
    'image_paths',
      to_jsonb(case when v_artwork is not null and not (v_artwork = any (v_images))
                    then v_images || array[v_artwork] else v_images end),
    'design_paths', to_jsonb(v_designs)
  );
end;
$$;

revoke all on function public.admin_delete_product(uuid) from public, anon;
grant execute on function public.admin_delete_product(uuid) to authenticated, service_role;
