-- =============================================================================
-- StreamSphere — 3/4 — storage buckets and policies
--
--   product-images     PUBLIC   gallery + preview artwork (web-sized)
--   product-designs    PRIVATE  ORIGINAL print files — administrators only
--   brand-assets       PUBLIC   logo, hero image, category/collection covers
--   customer-previews  PUBLIC   optional customer mockups (unguessable paths,
--                               insert-only for visitors, not listable)
--
-- "Public" buckets only mean objects can be fetched by URL; listing, uploading,
-- replacing and deleting still require the policies below.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images',    'product-images',    true,  10485760,
     array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  -- 50 MB matches the default project-wide upload limit. Raise it in the
  -- Supabase dashboard (Storage settings) if you need larger print files.
  ('product-designs',   'product-designs',   false, 52428800, null),
  ('brand-assets',      'brand-assets',      true,  5242880,
     array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('customer-previews', 'customer-previews', true,  5242880,
     array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Administrators: full control over every StreamSphere bucket.
create policy "streamsphere admins manage objects"
  on storage.objects
  for all to authenticated
  using (
    bucket_id in ('product-images', 'product-designs', 'brand-assets', 'customer-previews')
    and (select public.is_admin())
  )
  with check (
    bucket_id in ('product-images', 'product-designs', 'brand-assets', 'customer-previews')
    and (select public.is_admin())
  );

-- Visitors: may add ONE image into a random UUID folder of customer-previews.
-- No select/update/delete, so previews cannot be listed, overwritten or removed.
create policy "streamsphere visitors upload previews"
  on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'customer-previews'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1]
        ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and lower(storage.extension(name)) in ('png', 'jpg', 'jpeg', 'webp')
  );
