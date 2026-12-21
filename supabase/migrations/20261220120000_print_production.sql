-- =============================================================================
-- StreamSphere — 5/5 — print production
--
--   product_artwork_versions  versioned production artwork per product: the
--                             original, the prepared raster, the vector, the
--                             cut path reference, border/frame settings, the
--                             mockups, and who approved it when
--   print_jobs                one production run (an order's print files)
--   print_job_lines           what was ordered, PINNED to the artwork version
--                             that was approved when the job was made
--   print_job_files           the PDFs/CSV generated for a job
--   print_settings            sheet defaults and the supplier's cutline convention
--   print-production          PRIVATE bucket holding every file above
--
-- Everything here is for administrators only. Visitors cannot read, list or
-- write any of it, and nothing in this migration changes what they can see.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- print_settings — exactly one row (id is always true)
-- -----------------------------------------------------------------------------
create table public.print_settings (
  id                boolean primary key default true check (id),
  default_sheet     text not null default 'auto' check (default_sheet in ('auto', 'A4', 'A3')),
  -- Safe margin around every sheet, mm.
  margin_mm         numeric(5, 2) not null default 10 check (margin_mm between 0 and 50),
  -- Smallest distance between two cut paths, mm.
  min_spacing_mm    numeric(5, 2) not null default 3 check (min_spacing_mm between 0.5 and 30),
  allow_rotation    boolean not null default true,
  rotation_step_deg integer not null default 90 check (rotation_step_deg in (90, 45, 30, 15)),
  -- Images are never embedded above this resolution.
  max_dpi           integer not null default 600 check (max_dpi between 150 and 1200),
  -- Job information printed in the sheet margin (on a layer that does not print).
  job_slug          boolean not null default true,
  -- The SUPPLIER'S cutline convention (spot colour / layer name / stroke). There
  -- is no universal standard, so this is configuration, not an assumption.
  cutline           jsonb not null default
    '{"mode":"spot","spotName":"CutContour","layerName":"CutContour","alt":[0,1,0,0],"rgb":"#ff00ff","strokePt":0.25,"overprint":true}'::jsonb
    check (jsonb_typeof(cutline) = 'object' and octet_length(cutline::text) <= 1000),
  updated_at        timestamptz not null default now(),
  updated_by        uuid references auth.users (id) on delete set null
);

create trigger print_settings_before_write
  before update on public.print_settings
  for each row execute function private.store_settings_before_write();

insert into public.print_settings (id) values (true) on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- product_artwork_versions
--
-- A product can have many versions; at most ONE is approved. Printing always
-- uses the approved one, and an approved version can never be edited (create a
-- new version instead), so an order keeps meaning what it meant when placed.
-- -----------------------------------------------------------------------------
create table public.product_artwork_versions (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references public.products (id) on delete cascade,
  -- Allocated by the guard trigger (1, 2, 3 …) when 0 is supplied.
  version             integer not null default 0 check (version >= 1),
  -- Copied from the product's type on insert; part of the history.
  kind                text not null default 'sticker' check (kind in ('poster', 'sticker')),
  status              text not null default 'draft' check (status in ('draft', 'approved', 'superseded')),
  -- How far preparation got. 'ready' = every stage the admin needs is done.
  processing          text not null default 'uploaded'
                      check (processing in ('uploaded', 'prepared', 'vectorized', 'ready', 'failed')),
  processing_error    text check (processing_error is null or length(processing_error) <= 500),
  -- How the printable artwork was obtained (stickers) or 'poster'.
  source_kind         text check (source_kind is null or source_kind in ('transparent', 'background-removed', 'whole-image', 'poster')),

  -- 1. the ORIGINAL upload, untouched
  original_path       text check (original_path is null or length(original_path) <= 200),
  original_name       text check (original_name is null or length(original_name) <= 200),
  original_mime       text check (original_mime is null or length(original_mime) <= 120),
  original_bytes      bigint check (original_bytes is null or original_bytes >= 0),
  original_sha256     text check (original_sha256 is null or original_sha256 ~ '^[0-9a-f]{64}$'),
  original_width_px   integer check (original_width_px is null or original_width_px between 1 and 100000),
  original_height_px  integer check (original_height_px is null or original_height_px between 1 and 100000),
  has_alpha           boolean,

  -- 2. the PREPARED production raster (PNG; transparent for stickers)
  prepared_path       text check (prepared_path is null or length(prepared_path) <= 200),
  prepared_sha256     text check (prepared_sha256 is null or prepared_sha256 ~ '^[0-9a-f]{64}$'),
  prepared_width_px   integer check (prepared_width_px is null or prepared_width_px between 1 and 100000),
  prepared_height_px  integer check (prepared_height_px is null or prepared_height_px between 1 and 100000),

  -- 3. the VECTORISED version (SVG) and how the PDF should carry the artwork
  vector_path         text check (vector_path is null or length(vector_path) <= 200),
  vector_sha256       text check (vector_sha256 is null or vector_sha256 ~ '^[0-9a-f]{64}$'),
  vector_settings     jsonb check (vector_settings is null or jsonb_typeof(vector_settings) = 'object'),
  vector_stats        jsonb check (vector_stats is null or jsonb_typeof(vector_stats) = 'object'),
  print_mode          text check (print_mode is null or print_mode in ('vector', 'raster')),
  print_mode_reason   text check (print_mode_reason is null or length(print_mode_reason) <= 300),

  -- 4. sticker CUT PATH: a reference copy for the admin, and the fingerprint the
  -- job builder re-derives and compares before it trusts the artwork.
  cutline_path        text check (cutline_path is null or length(cutline_path) <= 200),
  outline_algorithm   integer check (outline_algorithm is null or outline_algorithm >= 1),
  outline_fingerprint text check (outline_fingerprint is null or outline_fingerprint ~ '^[0-9a-f]{32}$'),

  -- 5. physical size the approver looked at (stickers: the artwork box, mm)
  width_mm            numeric(8, 2) check (width_mm is null or width_mm between 5 and 5000),
  height_mm           numeric(8, 2) check (height_mm is null or height_mm between 5 and 5000),

  -- 6. border / cutline / poster-frame configuration, and the mockups
  config              jsonb not null default '{}'::jsonb
                      check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 20000),
  mockups             jsonb not null default '[]'::jsonb
                      check (jsonb_typeof(mockups) = 'array' and jsonb_array_length(mockups) <= 12),

  review_note         text check (review_note is null or length(review_note) <= 500),
  created_by          uuid references auth.users (id) on delete set null,
  approved_by         uuid references auth.users (id) on delete set null,
  approved_at         timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  unique (product_id, version),
  -- An approved version is complete.
  check (status <> 'approved' or (approved_at is not null and prepared_path is not null and prepared_sha256 is not null and print_mode is not null))
);

create index product_artwork_versions_product_idx
  on public.product_artwork_versions (product_id, version desc);
-- At most one approved version per product.
create unique index product_artwork_versions_one_approved_idx
  on public.product_artwork_versions (product_id) where status = 'approved';

comment on table public.product_artwork_versions is
  'Versioned production artwork. One approved version per product; approved rows are frozen.';

create or replace function private.artwork_versions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_type   text;
  v_prefix text;
  v_path   text;
  v_elem   jsonb;
begin
  if tg_op = 'INSERT' then
    select p.product_type into v_type from public.products p where p.id = new.product_id;
    if v_type is null then
      raise exception 'Product not found' using errcode = '23503';
    end if;
    new.kind := v_type;
    if new.status <> 'draft' then
      raise exception 'A new artwork version always starts as a draft' using errcode = '22023';
    end if;
    if new.version is null or new.version < 1 then
      select coalesce(max(v.version), 0) + 1 into new.version
        from public.product_artwork_versions v where v.product_id = new.product_id;
    end if;
    new.created_by := coalesce(new.created_by, (select auth.uid()));
  else
    if old.status = 'draft' then
      -- A draft may change freely, but only the approval function may approve it.
      if new.status = 'approved' and coalesce(current_setting('streamsphere.approving', true), '') <> 'on' then
        raise exception 'Use admin_approve_artwork_version() to approve a version' using errcode = '42501';
      end if;
      if new.status = 'superseded' then
        raise exception 'Only an approved version can be superseded' using errcode = '22023';
      end if;
      if new.kind <> old.kind or new.product_id <> old.product_id or new.version <> old.version then
        raise exception 'The product, version number and kind of a version cannot change' using errcode = '22023';
      end if;
    elsif old.status = 'approved' and new.status = 'superseded'
      and (to_jsonb(new) - 'status' - 'updated_at') = (to_jsonb(old) - 'status' - 'updated_at') then
      -- The only change an approved version accepts: being replaced by a newer one.
      new.updated_at := now();
      return new;
    else
      raise exception 'An approved artwork version cannot be changed. Create a new version instead.'
        using errcode = '23514';
    end if;
    new.updated_at := now();
  end if;

  -- Every stored file must live in this version's own folder: <product>/<version id>/<file>
  v_prefix := new.product_id::text || '/' || new.id::text || '/';
  foreach v_path in array array[new.original_path, new.prepared_path, new.vector_path, new.cutline_path] loop
    if v_path is not null and (left(v_path, length(v_prefix)) <> v_prefix
       or substr(v_path, length(v_prefix) + 1) !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$') then
      raise exception 'Production files must be stored in the version''s own folder' using errcode = '23514';
    end if;
  end loop;
  for v_elem in select e from jsonb_array_elements(new.mockups) as e loop
    v_path := v_elem ->> 'path';
    if jsonb_typeof(v_elem) <> 'object'
       or (v_elem ->> 'kind') is null or (v_elem ->> 'kind') not in ('laptop', 'phone', 'notebook', 'wall')
       or v_path is null or left(v_path, length(v_prefix)) <> v_prefix
       or substr(v_path, length(v_prefix) + 1) !~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$' then
      raise exception 'Every mockup needs a known kind and a file in the version''s own folder' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

create trigger product_artwork_versions_guard
  before insert or update on public.product_artwork_versions
  for each row execute function private.artwork_versions_guard();

-- -----------------------------------------------------------------------------
-- print_jobs / print_job_lines / print_job_files
-- -----------------------------------------------------------------------------
create table public.print_jobs (
  id           uuid primary key default gen_random_uuid(),
  -- File-name safe, e.g. "Order-1234". The generated files are named after it.
  reference    text not null unique check (reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
  sheet_choice text not null default 'auto' check (sheet_choice in ('auto', 'A4', 'A3')),
  status       text not null default 'draft' check (status in ('draft', 'ready', 'printed', 'cancelled')),
  -- The print settings this job was planned with, so regenerating gives the same files.
  settings     jsonb not null default '{}'::jsonb
               check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 4000),
  note         text check (note is null or length(note) <= 500),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index print_jobs_created_idx on public.print_jobs (created_at desc);
create trigger print_jobs_set_updated_at
  before update on public.print_jobs
  for each row execute function private.set_updated_at();

create table public.print_job_lines (
  id                 uuid primary key default gen_random_uuid(),
  job_id             uuid not null references public.print_jobs (id) on delete cascade,
  line_no            integer not null check (line_no >= 1),
  product_id         uuid references public.products (id) on delete set null,
  -- PINNED to the version approved when the job was created. RESTRICT: a product
  -- (or version) that an order depends on cannot be deleted from under it.
  artwork_version_id uuid references public.product_artwork_versions (id) on delete restrict,
  -- Informational only: variant ids change when a product is re-saved.
  variant_id         uuid,
  -- Snapshots, so the job still reads correctly if the product is edited later.
  product_name       text not null check (length(btrim(product_name)) between 1 and 200),
  kind               text not null check (kind in ('poster', 'sticker')),
  size_label         text not null default '' check (length(size_label) <= 80),
  material           text not null default '' check (length(material) <= 80),
  width_mm           numeric(8, 2) check (width_mm is null or width_mm between 5 and 5000),
  height_mm          numeric(8, 2) check (height_mm is null or height_mm between 5 and 5000),
  quantity           integer not null check (quantity between 1 and 10000),
  -- Why this line cannot be produced automatically (shown in the summary).
  problem            text check (problem is null or length(problem) <= 300),
  created_at         timestamptz not null default now(),
  unique (job_id, line_no)
);
create index print_job_lines_version_idx on public.print_job_lines (artwork_version_id);
create index print_job_lines_product_idx on public.print_job_lines (product_id);

-- Once a line is pinned it stays pinned; moving it is a deliberate act (admin_pin_print_job_line
-- only ever fills in a line that has no artwork yet).
create or replace function private.print_job_lines_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.artwork_version_id is not null and new.artwork_version_id is distinct from old.artwork_version_id then
    raise exception 'A print job line stays pinned to the artwork version it was created with'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger print_job_lines_guard
  before update on public.print_job_lines
  for each row execute function private.print_job_lines_guard();

create table public.print_job_files (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.print_jobs (id) on delete cascade,
  name       text not null check (name ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$'),
  kind       text not null check (kind in ('stickers', 'cutlines', 'poster', 'summary', 'summary-csv')),
  format     text check (format is null or format in ('A4', 'A3')),
  path       text not null unique,
  mime_type  text check (mime_type is null or length(mime_type) <= 120),
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  sha256     text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  pages      integer check (pages is null or pages >= 1),
  -- Did the file pass the independent PDF checks when it was generated?
  valid      boolean not null default false,
  validation jsonb check (validation is null or jsonb_typeof(validation) = 'object'),
  created_at timestamptz not null default now(),
  unique (job_id, name),
  check (path = 'jobs/' || job_id::text || '/' || name)
);
create index print_job_files_job_idx on public.print_job_files (job_id);

-- -----------------------------------------------------------------------------
-- Grants and Row Level Security: administrators only, nothing for visitors.
-- -----------------------------------------------------------------------------
revoke all on table
  public.print_settings, public.product_artwork_versions, public.print_jobs,
  public.print_job_lines, public.print_job_files
from anon, authenticated;

grant select, insert, update on table public.print_settings to authenticated;
grant select, insert, update, delete on table
  public.product_artwork_versions, public.print_jobs, public.print_job_lines, public.print_job_files
to authenticated;

alter table public.print_settings           enable row level security;
alter table public.product_artwork_versions enable row level security;
alter table public.print_jobs               enable row level security;
alter table public.print_job_lines          enable row level security;
alter table public.print_job_files          enable row level security;

create policy print_settings_select on public.print_settings
  for select to authenticated using ((select public.is_admin()));
create policy print_settings_insert on public.print_settings
  for insert to authenticated with check ((select public.is_admin()));
create policy print_settings_update on public.print_settings
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy product_artwork_versions_select on public.product_artwork_versions
  for select to authenticated using ((select public.is_admin()));
create policy product_artwork_versions_insert on public.product_artwork_versions
  for insert to authenticated with check ((select public.is_admin()));
create policy product_artwork_versions_update on public.product_artwork_versions
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy product_artwork_versions_delete on public.product_artwork_versions
  for delete to authenticated using ((select public.is_admin()));

create policy print_jobs_select on public.print_jobs
  for select to authenticated using ((select public.is_admin()));
create policy print_jobs_insert on public.print_jobs
  for insert to authenticated with check ((select public.is_admin()));
create policy print_jobs_update on public.print_jobs
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy print_jobs_delete on public.print_jobs
  for delete to authenticated using ((select public.is_admin()));

create policy print_job_lines_select on public.print_job_lines
  for select to authenticated using ((select public.is_admin()));
create policy print_job_lines_insert on public.print_job_lines
  for insert to authenticated with check ((select public.is_admin()));
create policy print_job_lines_update on public.print_job_lines
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy print_job_lines_delete on public.print_job_lines
  for delete to authenticated using ((select public.is_admin()));

create policy print_job_files_select on public.print_job_files
  for select to authenticated using ((select public.is_admin()));
create policy print_job_files_insert on public.print_job_files
  for insert to authenticated with check ((select public.is_admin()));
create policy print_job_files_update on public.print_job_files
  for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy print_job_files_delete on public.print_job_files
  for delete to authenticated using ((select public.is_admin()));

-- -----------------------------------------------------------------------------
-- Storage: a PRIVATE bucket, administrators only. Files are reached through
-- short-lived signed URLs; nothing here is ever public.
--   <product id>/<version id>/<file>   artwork, vector, cut path, mockups
--   jobs/<job id>/<file>               generated PDFs and summaries
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'print-production', 'print-production', false, 52428800,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'application/pdf', 'text/csv']
)
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "streamsphere admins manage production files"
  on storage.objects
  for all to authenticated
  using (bucket_id = 'print-production' and (select public.is_admin()))
  with check (bucket_id = 'print-production' and (select public.is_admin()));

-- -----------------------------------------------------------------------------
-- admin_approve_artwork_version — the ONLY way a version becomes approved.
-- Atomically supersedes the previously approved version of the same product.
-- -----------------------------------------------------------------------------
create or replace function public.admin_approve_artwork_version(p_version_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v        public.product_artwork_versions%rowtype;
  v_prev   uuid;
begin
  if not (select public.is_admin()) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  select * into v from public.product_artwork_versions a where a.id = p_version_id for update;
  if not found then
    raise exception 'Artwork version not found' using errcode = 'P0002';
  end if;
  if v.status = 'approved' then
    return jsonb_build_object('id', v.id, 'version', v.version, 'already_approved', true);
  end if;
  if v.status <> 'draft' then
    raise exception 'Only a draft can be approved' using errcode = '22023';
  end if;
  if v.prepared_path is null or v.prepared_sha256 is null then
    raise exception 'Prepare the artwork before approving it' using errcode = '22023';
  end if;
  if v.print_mode is null then
    raise exception 'Choose how the artwork is carried in the print file (vector or raster) before approving' using errcode = '22023';
  end if;
  if v.print_mode = 'vector' and v.vector_path is null then
    raise exception 'The vector print mode needs a vectorised file' using errcode = '22023';
  end if;
  if v.kind = 'sticker' and (v.width_mm is null or v.height_mm is null
       or v.outline_fingerprint is null or v.outline_algorithm is null) then
    raise exception 'Stickers need a size and a cut path before approval' using errcode = '22023';
  end if;
  if v.processing = 'failed' then
    raise exception 'This version failed processing and cannot be approved' using errcode = '22023';
  end if;

  select a.id into v_prev
    from public.product_artwork_versions a
   where a.product_id = v.product_id and a.status = 'approved';
  if v_prev is not null then
    update public.product_artwork_versions set status = 'superseded' where id = v_prev;
  end if;

  perform set_config('streamsphere.approving', 'on', true);
  update public.product_artwork_versions
     set status = 'approved', processing = 'ready',
         approved_at = now(), approved_by = (select auth.uid())
   where id = v.id;
  perform set_config('streamsphere.approving', 'off', true);

  return jsonb_build_object('id', v.id, 'version', v.version, 'superseded', v_prev);
end;
$$;

revoke all on function public.admin_approve_artwork_version(uuid) from public, anon;
grant execute on function public.admin_approve_artwork_version(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- admin_create_print_job — creates a job and PINS every line to the artwork
-- version that is approved right now. Lines that cannot be produced
-- automatically (no product, no approved artwork, no size) are still recorded,
-- with the reason, so the summary can report them.
--
-- p = {
--   "reference": "Order-1234", "sheet_choice": "auto" | "A4" | "A3", "note": "…",
--   "settings": { … },
--   "lines": [ { "product_id", "variant_id", "product_name", "kind", "size_label",
--                "material", "width_mm", "height_mm", "quantity" } ]
-- }
-- -----------------------------------------------------------------------------
create or replace function public.admin_create_print_job(p jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_job      uuid;
  v_ref      text := btrim(coalesce(p ->> 'reference', ''));
  v_item     jsonb;
  v_no       integer := 0;
  v_unpinned integer := 0;
  v_prod     public.products%rowtype;
  v_var      public.product_variants%rowtype;
  v_ver      uuid;
  v_ver_kind text;
  v_pid      uuid;
  v_vid      uuid;
  v_name     text;
  v_kind     text;
  v_size     text;
  v_material text;
  v_w        numeric;
  v_h        numeric;
  v_qty      integer;
  v_problem  text;
begin
  if not (select public.is_admin()) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' or jsonb_array_length(p -> 'lines') = 0 then
    raise exception 'A print job needs at least one line' using errcode = '22023';
  end if;
  if jsonb_array_length(p -> 'lines') > 200 then
    raise exception 'A print job can have at most 200 lines' using errcode = '22023';
  end if;

  insert into public.print_jobs (reference, sheet_choice, note, settings)
  values (
    v_ref,
    coalesce(nullif(p ->> 'sheet_choice', ''), 'auto'),
    nullif(btrim(coalesce(p ->> 'note', '')), ''),
    case when jsonb_typeof(p -> 'settings') = 'object' then p -> 'settings' else '{}'::jsonb end
  )
  returning id into v_job;

  for v_item in select e from jsonb_array_elements(p -> 'lines') as e loop
    v_no := v_no + 1;
    v_problem := null;
    v_ver := null;
    v_ver_kind := null;
    v_prod := null;
    v_var := null;
    v_pid := nullif(v_item ->> 'product_id', '')::uuid;
    v_vid := nullif(v_item ->> 'variant_id', '')::uuid;
    v_name := btrim(coalesce(v_item ->> 'product_name', ''));
    v_kind := coalesce(nullif(v_item ->> 'kind', ''), 'sticker');
    v_size := btrim(coalesce(v_item ->> 'size_label', ''));
    v_material := btrim(coalesce(v_item ->> 'material', ''));
    v_w := nullif(v_item ->> 'width_mm', '')::numeric;
    v_h := nullif(v_item ->> 'height_mm', '')::numeric;
    v_qty := (v_item ->> 'quantity')::integer;

    if v_pid is not null then
      select * into v_prod from public.products pr where pr.id = v_pid;
      if found then
        v_name := v_prod.name;
        v_kind := v_prod.product_type;
        if v_vid is not null then
          select * into v_var from public.product_variants pv where pv.id = v_vid and pv.product_id = v_pid;
          if found then
            v_size := v_var.size_label;
            v_material := v_var.material;
            v_w := coalesce(v_var.width_mm, v_w);
            v_h := coalesce(v_var.height_mm, v_h);
          end if;
        end if;
        select a.id, a.kind into v_ver, v_ver_kind
          from public.product_artwork_versions a
         where a.product_id = v_pid and a.status = 'approved';
        if v_ver is null then
          v_problem := 'No approved production artwork for this product';
        elsif v_ver_kind <> v_kind then
          v_problem := 'The product type changed after its artwork was approved: prepare it again';
          v_ver := null;
        end if;
      else
        v_pid := null;
        v_problem := 'The product no longer exists';
      end if;
    else
      v_problem := 'Not matched to a product';
    end if;

    if v_problem is null and (v_w is null or v_h is null) then
      v_problem := 'This size has no physical dimensions: set its width and height in mm';
    end if;
    if v_name = '' then
      v_name := 'Unnamed item';
    end if;
    if v_problem is not null then
      v_unpinned := v_unpinned + 1;
    end if;

    insert into public.print_job_lines (
      job_id, line_no, product_id, artwork_version_id, variant_id, product_name, kind,
      size_label, material, width_mm, height_mm, quantity, problem
    ) values (
      v_job, v_no, v_pid, v_ver, v_vid, v_name, v_kind,
      v_size, v_material, v_w, v_h, v_qty, v_problem
    );
  end loop;

  return jsonb_build_object('id', v_job, 'reference', v_ref, 'lines', v_no, 'unresolved', v_unpinned);
end;
$$;

revoke all on function public.admin_create_print_job(jsonb) from public, anon;
grant execute on function public.admin_create_print_job(jsonb) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- admin_pin_print_job_line — fills in a line that had no approved artwork when
-- the job was made, using the version that is approved NOW. A line that is
-- already pinned is never moved.
-- -----------------------------------------------------------------------------
create or replace function public.admin_pin_print_job_line(p_line_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  l      public.print_job_lines%rowtype;
  v_ver  uuid;
  v_kind text;
begin
  if not (select public.is_admin()) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  select * into l from public.print_job_lines x where x.id = p_line_id for update;
  if not found then
    raise exception 'Print job line not found' using errcode = 'P0002';
  end if;
  if l.artwork_version_id is not null then
    raise exception 'This line is already pinned to an artwork version' using errcode = '22023';
  end if;
  if l.product_id is null then
    raise exception 'This line is not matched to a product' using errcode = '22023';
  end if;
  select a.id, a.kind into v_ver, v_kind
    from public.product_artwork_versions a
   where a.product_id = l.product_id and a.status = 'approved';
  if v_ver is null then
    raise exception 'The product has no approved production artwork yet' using errcode = '22023';
  end if;
  if v_kind <> l.kind then
    raise exception 'The approved artwork is for a different kind of product' using errcode = '22023';
  end if;
  update public.print_job_lines
     set artwork_version_id = v_ver,
         problem = case when width_mm is null or height_mm is null
                        then 'This size has no physical dimensions: set its width and height in mm'
                        else null end
   where id = l.id;
  return jsonb_build_object('line', l.id, 'artwork_version_id', v_ver);
end;
$$;

revoke all on function public.admin_pin_print_job_line(uuid) from public, anon;
grant execute on function public.admin_pin_print_job_line(uuid) to authenticated, service_role;
