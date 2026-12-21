import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asRole as runAs, createDb, expectError, type Identity } from "./harness";

/**
 * Applies the real migrations to a throw-away Postgres and proves the security
 * model: who can read, who can write, and that the first-admin bootstrap cannot
 * be abused. Every assertion below is something the hosted database must also do.
 */

const OWNER = "11111111-1111-4111-8111-111111111111";
const SHOPPER = "22222222-2222-4222-8222-222222222222";
const INTRUDER = "33333333-3333-4333-8333-333333333333";
const SETUP_CODE = "correct-horse-battery-staple-0123456789";

const owner = { role: "authenticated", sub: OWNER } as const;
const shopper = { role: "authenticated", sub: SHOPPER } as const;
const intruder = { role: "authenticated", sub: INTRUDER } as const;
const anon = { role: "anon" } as const;

let db: PGlite;

/** Runs `fn` as the given Supabase identity; always rolls back unless `commit` is set. */
const asRole = <T>(who: Identity, fn: (tx: Transaction) => Promise<T>, opts?: { commit?: boolean }) =>
  runAs(db, who, fn, opts);

const upsert =(tx: Transaction, payload: unknown) =>
  tx.query<{ r: { id: string; removed_image_paths: string[] } }>(
    "select public.admin_upsert_product($1::jsonb) as r",
    [JSON.stringify(payload)],
  );

const sqlHash = (code: string) => `encode(extensions.digest('${code}', 'sha256'), 'hex')`;

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into auth.users (id, email) values
      ('${OWNER}', 'owner@example.test'),
      ('${SHOPPER}', 'shopper@example.test'),
      ('${INTRUDER}', 'intruder@example.test');
  `);
});

afterAll(async () => {
  await db?.close();
});

describe("migrations", () => {
  it("create every table, the single settings row and the five buckets", async () => {
    const tables = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' order by 1`,
    );
    const PRINT_TABLES = ["print_job_files", "print_job_lines", "print_jobs", "print_settings", "product_artwork_versions"];
    expect(tables.rows.map((r) => r.table_name).filter((n) => !PRINT_TABLES.includes(n))).toEqual([
      "admin_profiles",
      "categories",
      "collections",
      "product_collections",
      "product_files",
      "product_images",
      "product_variants",
      "products",
      "store_settings",
    ]);
    const settings = await db.query(`select count(*)::int as n from public.store_settings`);
    expect((settings.rows[0] as { n: number }).n).toBe(1);
    const buckets = await db.query<{ id: string; public: boolean }>(
      `select id, public from storage.buckets order by id`,
    );
    expect(buckets.rows).toEqual([
      { id: "brand-assets", public: true },
      { id: "customer-previews", public: true },
      { id: "print-production", public: false },
      { id: "product-designs", public: false },
      { id: "product-images", public: true },
    ]);
  });

  it("enable Row Level Security on every table", async () => {
    const res = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' order by 1`,
    );
    expect(res.rows.length).toBe(14);
    expect(res.rows.filter((r) => !r.relrowsecurity)).toEqual([]);
  });
});

describe("first-administrator setup", () => {
  it("starts with no administrator and setup not armed", async () => {
    const res = await asRole(anon, async (tx) => tx.query<{ s: unknown }>(`select public.admin_setup_status() as s`));
    expect(res.rows[0].s).toEqual({ has_admin: false, armed: false });
  });

  it("refuses a claim while setup is not armed", async () => {
    const msg = await expectError(() =>
      asRole(owner, (tx) => tx.query(`select public.claim_first_admin($1)`, [SETUP_CODE])),
    );
    expect(msg).toMatch(/Invalid or missing setup code/);
  });

  it("is armed by the project owner with plain SQL (only a hash is stored)", async () => {
    await db.exec(`update private.admin_setup set code_hash = ${sqlHash(SETUP_CODE)}, armed_at = now()`);
    const res = await asRole(anon, (tx) => tx.query<{ s: unknown }>(`select public.admin_setup_status() as s`));
    expect(res.rows[0].s).toEqual({ has_admin: false, armed: true });
    const stored = await db.query<{ code_hash: string }>(`select code_hash from private.admin_setup`);
    expect(stored.rows[0].code_hash).not.toContain(SETUP_CODE);
  });

  it("rejects visitors who are not signed in", async () => {
    const msg = await expectError(() => asRole(anon, (tx) => tx.query(`select public.claim_first_admin($1)`, [SETUP_CODE])));
    expect(msg).toMatch(/permission denied/i);
  });

  it("rejects a wrong setup code", async () => {
    const msg = await expectError(() =>
      asRole(intruder, (tx) => tx.query(`select public.claim_first_admin($1)`, ["not-the-code-at-all-0123456789"])),
    );
    expect(msg).toMatch(/Invalid or missing setup code/);
  });

  it("rejects a code that is too short", async () => {
    const msg = await expectError(() => asRole(intruder, (tx) => tx.query(`select public.claim_first_admin($1)`, ["abc"])));
    expect(msg).toMatch(/Invalid or missing setup code/);
  });

  it("lets the owner claim with the right code, once", async () => {
    await asRole(owner, (tx) => tx.query(`select public.claim_first_admin($1)`, [SETUP_CODE]), { commit: true });

    const admins = await db.query<{ user_id: string; role: string }>(`select user_id, role from public.admin_profiles`);
    expect(admins.rows).toEqual([{ user_id: OWNER, role: "owner" }]);

    const burned = await db.query<{ code_hash: string | null; claimed_by: string }>(
      `select code_hash, claimed_by from private.admin_setup`,
    );
    expect(burned.rows[0]).toEqual({ code_hash: null, claimed_by: OWNER });

    const status = await asRole(anon, (tx) => tx.query<{ s: unknown }>(`select public.admin_setup_status() as s`));
    expect(status.rows[0].s).toEqual({ has_admin: true, armed: false });
  });

  it("never lets a second person become administrator", async () => {
    const reuse = await expectError(() =>
      asRole(intruder, (tx) => tx.query(`select public.claim_first_admin($1)`, [SETUP_CODE])),
    );
    expect(reuse).toMatch(/already been set up/);
  });

  it("does not allow writing admin_profiles through the API, even for the owner", async () => {
    const asOwner = await expectError(() =>
      asRole(owner, (tx) => tx.query(`insert into public.admin_profiles (user_id, role) values ('${SHOPPER}', 'admin')`)),
    );
    expect(asOwner).toMatch(/permission denied/i);
    const asShopper = await expectError(() =>
      asRole(shopper, (tx) => tx.query(`insert into public.admin_profiles (user_id, role) values ('${SHOPPER}', 'owner')`)),
    );
    expect(asShopper).toMatch(/permission denied/i);
  });

  it("keeps the private setup table out of reach of the API roles", async () => {
    const msg = await expectError(() => asRole(anon, (tx) => tx.query(`select * from private.admin_setup`)));
    expect(msg).toMatch(/permission denied/i);
  });

  it("only exposes admin identity to the person it belongs to", async () => {
    const own = await asRole(owner, (tx) => tx.query(`select user_id from public.admin_profiles`));
    expect(own.rows.length).toBe(1);
    const other = await asRole(shopper, (tx) => tx.query(`select user_id from public.admin_profiles`));
    expect(other.rows.length).toBe(0);
  });
});

describe("catalogue Row Level Security", () => {
  const CATEGORY = "aaaaaaaa-0000-4000-8000-000000000001";
  const COLLECTION = "bbbbbbbb-0000-4000-8000-000000000001";
  const PUBLISHED = "cccccccc-0000-4000-8000-000000000001";
  const DRAFT = "cccccccc-0000-4000-8000-000000000002";
  const V_A3 = "dddddddd-0000-4000-8000-000000000001";
  const V_A2 = "dddddddd-0000-4000-8000-000000000002";
  const V_OFF = "dddddddd-0000-4000-8000-000000000003";
  const IMG = "eeeeeeee-0000-4000-8000-000000000001";

  beforeAll(async () => {
    await asRole(
      owner,
      async (tx) => {
        await tx.query(
          `insert into public.categories (id, slug, name) values ($1, 'minimal', 'Minimal')`,
          [CATEGORY],
        );
        await tx.query(
          `insert into public.collections (id, slug, name) values ($1, 'summer-drop', 'Summer drop')`,
          [COLLECTION],
        );
        await upsert(tx, {
          id: PUBLISHED,
          slug: "desert-dusk",
          name: "Desert Dusk",
          product_type: "poster",
          category_id: CATEGORY,
          is_published: true,
          is_featured: true,
          artwork_path: `products/${PUBLISHED}/art.webp`,
          variants: [
            { id: V_A3, size_label: "A3", material: "Matte 250g", width_mm: 297, height_mm: 420, price_cents: 15000, sort_order: 1 },
            { id: V_A2, size_label: "A2", material: "Matte 250g", width_mm: 420, height_mm: 594, price_cents: 24000, sort_order: 2 },
            { id: V_OFF, size_label: "A1", material: "Matte 250g", price_cents: 100, is_active: false, sort_order: 3 },
          ],
          images: [{ id: IMG, path: `products/${PUBLISHED}/cover.webp`, alt_text: "Cover", sort_order: 0 }],
          collection_ids: [COLLECTION],
        });
        await upsert(tx, {
          id: DRAFT,
          slug: "secret-draft",
          name: "Secret Draft",
          product_type: "sticker",
          is_published: false,
          variants: [{ size_label: "5 cm", material: "Vinyl", price_cents: 2500 }],
        });
        await tx.query(
          `insert into public.product_files (product_id, path, original_name) values ($1, $2, 'print.pdf')`,
          [PUBLISHED, `products/${PUBLISHED}/print.pdf`],
        );
      },
      { commit: true },
    );
  });

  it("lets visitors see published products but never drafts", async () => {
    const res = await asRole(anon, (tx) => tx.query<{ slug: string }>(`select slug from public.products order by slug`));
    expect(res.rows.map((r) => r.slug)).toEqual(["desert-dusk"]);
  });

  it("treats signed-in non-admins exactly like visitors", async () => {
    const res = await asRole(shopper, (tx) => tx.query<{ slug: string }>(`select slug from public.products`));
    expect(res.rows.map((r) => r.slug)).toEqual(["desert-dusk"]);
  });

  it("shows administrators drafts as well", async () => {
    const res = await asRole(owner, (tx) => tx.query<{ slug: string }>(`select slug from public.products order by slug`));
    expect(res.rows.map((r) => r.slug)).toEqual(["desert-dusk", "secret-draft"]);
  });

  it("keeps the price-from column in sync with the cheapest ACTIVE variant", async () => {
    const res = await asRole(anon, (tx) =>
      tx.query<{ price_from_cents: number }>(`select price_from_cents from public.products where slug = 'desert-dusk'`),
    );
    expect(res.rows[0].price_from_cents).toBe(15000);
  });

  it("hides inactive variants and variants of drafts from visitors", async () => {
    const res = await asRole(anon, (tx) =>
      tx.query<{ size_label: string }>(`select size_label from public.product_variants order by size_label`),
    );
    expect(res.rows.map((r) => r.size_label)).toEqual(["A2", "A3"]);
  });

  it("returns images and collection links only for published products", async () => {
    const imgs = await asRole(anon, (tx) => tx.query(`select path from public.product_images`));
    expect(imgs.rows.length).toBe(1);
    const links = await asRole(anon, (tx) => tx.query(`select 1 from public.product_collections`));
    expect(links.rows.length).toBe(1);
  });

  it("denies visitors any access to the original print files", async () => {
    const asVisitor = await expectError(() => asRole(anon, (tx) => tx.query(`select * from public.product_files`)));
    expect(asVisitor).toMatch(/permission denied/i);
    const asShopper = await asRole(shopper, (tx) => tx.query(`select * from public.product_files`));
    expect(asShopper.rows.length).toBe(0);
    const asOwner = await asRole(owner, (tx) => tx.query(`select * from public.product_files`));
    expect(asOwner.rows.length).toBe(1);
  });

  it("blocks visitors from changing the catalogue", async () => {
    for (const sql of [
      `insert into public.products (slug, name, product_type) values ('x', 'X', 'poster')`,
      `update public.products set name = 'hacked'`,
      `delete from public.products`,
      `insert into public.categories (slug, name) values ('x', 'X')`,
      `update public.store_settings set store_name = 'hacked'`,
    ]) {
      const msg = await expectError(() => asRole(anon, (tx) => tx.query(sql)));
      expect(msg, sql).toMatch(/permission denied/i);
    }
  });

  it("blocks signed-in non-admins from changing the catalogue (RLS, not grants)", async () => {
    const insert = await expectError(() =>
      asRole(shopper, (tx) => tx.query(`insert into public.products (slug, name, product_type) values ('x', 'X', 'poster')`)),
    );
    expect(insert).toMatch(/row-level security/i);

    const update = await asRole(shopper, (tx) => tx.query(`update public.products set name = 'hacked'`));
    expect(update.affectedRows).toBe(0);
    const del = await asRole(shopper, (tx) => tx.query(`delete from public.products`));
    expect(del.affectedRows).toBe(0);

    const stillThere = await db.query<{ name: string }>(`select name from public.products where slug = 'desert-dusk'`);
    expect(stillThere.rows[0].name).toBe("Desert Dusk");
  });

  it("refuses the admin RPCs to anyone who is not an administrator", async () => {
    const msg = await expectError(() =>
      asRole(shopper, (tx) => upsert(tx, { slug: "x", name: "X", product_type: "poster" })),
    );
    expect(msg).toMatch(/Administrator access required/);
    const del = await expectError(() =>
      asRole(shopper, (tx) => tx.query(`select public.admin_delete_product($1)`, [PUBLISHED])),
    );
    expect(del).toMatch(/Administrator access required/);
    const visitor = await expectError(() => asRole(anon, (tx) => upsert(tx, { slug: "x", name: "X", product_type: "poster" })));
    expect(visitor).toMatch(/permission denied/i);
  });

  it("rolls the whole product back when any part of it is invalid", async () => {
    const msg = await expectError(() =>
      asRole(owner, (tx) =>
        upsert(tx, {
          slug: "half-saved",
          name: "Half saved",
          product_type: "poster",
          variants: [{ size_label: "A3", material: "Matte", price_cents: -5 }],
        }),
      ),
    );
    expect(msg).toMatch(/check constraint|violates/i);
    const res = await db.query(`select 1 from public.products where slug = 'half-saved'`);
    expect(res.rows.length).toBe(0);
  });

  it("updates in place, removes dropped variants/images and reports files to purge", async () => {
    // Committed on purpose: the delete test below continues from this state.
    const out = await asRole(
      owner,
      async (tx) => {
      const r = await upsert(tx, {
        id: PUBLISHED,
        slug: "desert-dusk",
        name: "Desert Dusk (renamed)",
        product_type: "poster",
        category_id: CATEGORY,
        is_published: true,
        artwork_path: `products/${PUBLISHED}/art-v2.webp`,
        variants: [{ id: V_A3, size_label: "A3", material: "Matte 250g", price_cents: 13000, sort_order: 1 }],
        images: [{ path: `products/${PUBLISHED}/second.webp`, sort_order: 0 }],
        collection_ids: [],
      });
      const variants = await tx.query<{ size_label: string }>(
        `select size_label from public.product_variants where product_id = $1`,
        [PUBLISHED],
      );
      const from = await tx.query<{ price_from_cents: number; name: string }>(
        `select price_from_cents, name from public.products where id = $1`,
        [PUBLISHED],
      );
      const links = await tx.query(`select 1 from public.product_collections where product_id = $1`, [PUBLISHED]);
      return { removed: r.rows[0].r.removed_image_paths.sort(), variants: variants.rows, from: from.rows[0], links: links.rows.length };
      },
      { commit: true },
    );
    expect(out.variants).toEqual([{ size_label: "A3" }]);
    expect(out.from).toEqual({ price_from_cents: 13000, name: "Desert Dusk (renamed)" });
    expect(out.links).toBe(0);
    expect(out.removed).toEqual([`products/${PUBLISHED}/art.webp`, `products/${PUBLISHED}/cover.webp`].sort());
  });

  it("records when a product first went live", async () => {
    const res = await db.query<{ published_at: string | null; slug: string }>(
      `select slug, published_at from public.products order by slug`,
    );
    expect(res.rows.find((r) => r.slug === "desert-dusk")?.published_at).not.toBeNull();
    expect(res.rows.find((r) => r.slug === "secret-draft")?.published_at).toBeNull();
  });

  it("deletes a product and reports every file to purge", async () => {
    const out = await asRole(owner, async (tx) => {
      const r = await tx.query<{ r: { image_paths: string[]; design_paths: string[] } }>(
        `select public.admin_delete_product($1) as r`,
        [PUBLISHED],
      );
      const left = await tx.query(`select 1 from public.product_files where product_id = $1`, [PUBLISHED]);
      return { r: r.rows[0].r, filesLeft: left.rows.length };
    });
    expect(out.filesLeft).toBe(0);
    expect(out.r.design_paths).toEqual([`products/${PUBLISHED}/print.pdf`]);
    expect(out.r.image_paths.sort()).toEqual(
      [`products/${PUBLISHED}/art-v2.webp`, `products/${PUBLISHED}/second.webp`].sort(),
    );
  });
});

describe("data constraints", () => {
  const bad: [string, string][] = [
    ["a slug with spaces or capitals", `insert into public.categories (slug, name) values ('Bad Slug', 'x')`],
    ["an empty product name", `insert into public.products (slug, name, product_type) values ('empty-name', '   ', 'poster')`],
    ["an unknown product type", `insert into public.products (slug, name, product_type) values ('weird', 'Weird', 'mug')`],
    ["a negative price", `insert into public.product_variants (product_id, size_label, material, price_cents)
        select id, 'A3', 'Matte', -1 from public.products limit 1`],
  ];
  it.each(bad)("rejects %s", async (_label, sql) => {
    await db.exec(`insert into public.products (slug, name, product_type) values ('anchor', 'Anchor', 'poster') on conflict do nothing`);
    const msg = await expectError(() => asRole(owner, (tx) => tx.query(sql)));
    expect(msg).toMatch(/violates|check constraint/i);
  });

  it("rejects a compare-at price that is not higher than the price", async () => {
    await db.exec(`insert into public.products (slug, name, product_type) values ('anchor2', 'Anchor 2', 'poster') on conflict do nothing`);
    const msg = await expectError(() =>
      asRole(owner, (tx) =>
        tx.query(
          `insert into public.product_variants (product_id, size_label, material, price_cents, compare_at_price_cents)
           select id, 'A4', 'Matte', 5000, 5000 from public.products where slug = 'anchor2'`,
        ),
      ),
    );
    expect(msg).toMatch(/violates|check constraint/i);
  });

  it("only accepts a WhatsApp number written as digits in international format", async () => {
    for (const value of ["+212600000000", "0612345678", "212 600 000 000", "abc", "12345"]) {
      const msg = await expectError(() =>
        asRole(owner, (tx) => tx.query(`update public.store_settings set whatsapp_number = $1`, [value])),
      );
      expect(msg, value).toMatch(/violates|check constraint/i);
    }
    const ok = await asRole(owner, async (tx) => {
      await tx.query(`update public.store_settings set whatsapp_number = '212600000000'`);
      return tx.query<{ whatsapp_number: string; updated_by: string }>(
        `select whatsapp_number, updated_by from public.store_settings`,
      );
    });
    expect(ok.rows[0]).toEqual({ whatsapp_number: "212600000000", updated_by: OWNER });
  });

  it("keeps store settings readable by visitors but writable only by the administrator", async () => {
    const read = await asRole(anon, (tx) => tx.query(`select store_name, tagline from public.store_settings`));
    expect(read.rows[0]).toEqual({ store_name: "StreamSphere", tagline: "Art that feels like you." });
    const write = await asRole(shopper, (tx) => tx.query(`update public.store_settings set store_name = 'Hacked'`));
    expect(write.affectedRows).toBe(0);
    const del = await expectError(() => asRole(owner, (tx) => tx.query(`delete from public.store_settings`)));
    expect(del).toMatch(/permission denied/i);
  });
});

describe("storage policies", () => {
  const folder = "0f3c1b52-7d0e-4d0b-9a64-3f8f2a6f1c11";

  it("lets visitors add a preview image inside a random folder", async () => {
    await asRole(anon, (tx) =>
      tx.query(`insert into storage.objects (bucket_id, name) values ('customer-previews', '${folder}/room.webp')`),
    );
  });

  it("rejects previews outside the uuid-folder / image-extension pattern", async () => {
    for (const name of ["room.webp", "not-a-uuid/room.webp", `${folder}/deeper/room.webp`, `${folder}/script.svg`, `${folder}/payload.html`]) {
      const msg = await expectError(() =>
        asRole(anon, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('customer-previews', '${name}')`)),
      );
      expect(msg, name).toMatch(/row-level security/i);
    }
  });

  it("does not let visitors upload to any other bucket", async () => {
    for (const bucket of ["product-images", "product-designs", "brand-assets"]) {
      const msg = await expectError(() =>
        asRole(anon, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('${bucket}', 'x/y.png')`)),
      );
      expect(msg, bucket).toMatch(/row-level security/i);
    }
  });

  it("does not let visitors list, replace or delete previews", async () => {
    await db.exec(`insert into storage.objects (bucket_id, name) values ('customer-previews', '${folder}/seed.webp')`);
    const list = await asRole(anon, (tx) => tx.query(`select name from storage.objects`));
    expect(list.rows.length).toBe(0);
    const upd = await asRole(anon, (tx) => tx.query(`update storage.objects set name = 'x/y.webp'`));
    expect(upd.affectedRows).toBe(0);
    const del = await asRole(anon, (tx) => tx.query(`delete from storage.objects`));
    expect(del.affectedRows).toBe(0);
  });

  it("gives the administrator full control, and non-admins nothing", async () => {
    await asRole(owner, async (tx) => {
      await tx.query(`insert into storage.objects (bucket_id, name) values ('product-designs', 'products/p/print.pdf')`);
      await tx.query(`insert into storage.objects (bucket_id, name) values ('product-images', 'products/p/cover.webp')`);
      const all = await tx.query(`select name from storage.objects where bucket_id = 'product-designs'`);
      expect(all.rows.length).toBe(1);
    });
    const msg = await expectError(() =>
      asRole(shopper, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('product-designs', 'x/y.pdf')`)),
    );
    expect(msg).toMatch(/row-level security/i);
    const peek = await asRole(shopper, (tx) => tx.query(`select name from storage.objects where bucket_id = 'product-designs'`));
    expect(peek.rows.length).toBe(0);
  });
});
