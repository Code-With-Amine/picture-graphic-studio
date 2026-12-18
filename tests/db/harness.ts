/**
 * Local Postgres harness for the StreamSphere migrations.
 *
 * It boots PGlite (real Postgres compiled to WASM), recreates the small slice of
 * Supabase the migrations depend on (roles, auth.users/auth.uid(), the storage
 * schema and its helper functions) and then applies the REAL migration files
 * from supabase/migrations in order. Nothing here touches the hosted project.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");

/** The parts of Supabase that migrations expect to already exist. */
const SUPABASE_PRELUDE = /* sql */ `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema extensions;
  grant usage on schema extensions to anon, authenticated, service_role;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  create schema storage;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[],
    created_at timestamptz default now(),
    updated_at timestamptz default now()
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid,
    metadata jsonb,
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language plpgsql as $$
  declare _parts text[];
  begin
    select string_to_array(name, '/') into _parts;
    return _parts[1:array_length(_parts, 1) - 1];
  end $$;
  create function storage.extension(name text) returns text language plpgsql as $$
  declare _parts text[]; _filename text;
  begin
    select string_to_array(name, '/') into _parts;
    select _parts[array_length(_parts, 1)] into _filename;
    return reverse(split_part(reverse(_filename), '.', 1));
  end $$;
  grant usage on schema storage to anon, authenticated, service_role;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
  grant execute on function storage.foldername(text), storage.extension(text)
    to anon, authenticated, service_role;

  -- Supabase grants new public objects to the API roles by default; mirror that
  -- so the migrations' explicit REVOKEs are what is actually being tested.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
`;

export async function createDb(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto } });
  await db.exec(SUPABASE_PRELUDE);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
    } catch (err) {
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    }
  }
  return db;
}

export type Identity = { role: "anon" } | { role: "authenticated"; sub: string } | { role: "service_role" };

/**
 * Runs `fn` inside a transaction as the given Supabase identity and ALWAYS rolls
 * back, so tests never leak state into each other.
 */
export async function asRole<T>(
  db: PGlite,
  who: Identity,
  fn: (tx: Transaction) => Promise<T>,
  opts: { commit?: boolean } = {},
): Promise<T> {
  let result!: T;
  let failure: unknown;
  try {
    await db.transaction(async (tx) => {
      await tx.exec(`set local role ${who.role}`);
      const sub = who.role === "authenticated" ? who.sub : "";
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub]);
      result = await fn(tx);
      if (!opts.commit) await tx.rollback();
    });
  } catch (err) {
    failure = err;
  }
  if (failure) throw failure;
  return result;
}

/** Runs a query and returns the resulting error message instead of throwing. */
export async function expectError(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (err) {
    return (err as Error).message;
  }
  throw new Error("Expected the statement to fail, but it succeeded");
}
