import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asRole as runAs, createDb, expectError, type Identity } from "./harness";

/**
 * Print production: who can touch it, what an approval guarantees, and that an order's
 * lines stay tied to the artwork that was approved when the order was made.
 */

const OWNER = "11111111-1111-4111-8111-111111111111";
const SHOPPER = "22222222-2222-4222-8222-222222222222";
const STICKER = "aaaaaaaa-0000-4000-8000-000000000001";
const POSTER = "aaaaaaaa-0000-4000-8000-000000000002";
const OTHER = "aaaaaaaa-0000-4000-8000-000000000003";
const V_SMALL = "bbbbbbbb-0000-4000-8000-000000000001";
const V_NODIM = "bbbbbbbb-0000-4000-8000-000000000002";

const owner = { role: "authenticated", sub: OWNER } as const;
const shopper = { role: "authenticated", sub: SHOPPER } as const;
const anon = { role: "anon" } as const;

let db: PGlite;
const asRole = <T>(who: Identity, fn: (tx: Transaction) => Promise<T>, opts?: { commit?: boolean }) => runAs(db, who, fn, opts);

const SHA = "a".repeat(64);
const FINGERPRINT = "f".repeat(32);
const uuid = (n: number) => `cccccccc-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** A complete sticker draft whose files live in its own folder. */
function stickerDraft(id: string, product = STICKER, extra: Record<string, unknown> = {}) {
  const folder = `${product}/${id}`;
  return {
    id,
    product_id: product,
    source_kind: "transparent",
    processing: "vectorized",
    original_path: `${folder}/original.png`,
    prepared_path: `${folder}/prepared.png`,
    prepared_sha256: SHA,
    prepared_width_px: 800,
    prepared_height_px: 800,
    vector_path: `${folder}/vector.svg`,
    print_mode: "vector",
    cutline_path: `${folder}/cutline.svg`,
    outline_algorithm: 1,
    outline_fingerprint: FINGERPRINT,
    width_mm: 60,
    height_mm: 60,
    config: { schema: 1, kind: "sticker" },
    ...extra,
  };
}

async function insertVersion(tx: Transaction, row: Record<string, unknown>) {
  const cols = Object.keys(row);
  const vals = cols.map((c) => (typeof row[c] === "object" && row[c] !== null ? JSON.stringify(row[c]) : row[c]));
  const res = await tx.query<{ id: string; version: number }>(
    `insert into public.product_artwork_versions (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id, version`,
    vals,
  );
  return res.rows[0];
}

const approve = (tx: Transaction, id: string) => tx.query<{ r: Record<string, unknown> }>(`select public.admin_approve_artwork_version($1) as r`, [id]);
const statusOf = async (id: string) => (await db.query<{ status: string }>(`select status from public.product_artwork_versions where id = $1`, [id])).rows[0]?.status;

beforeAll(async () => {
  db = await createDb();
  await db.exec(`
    insert into auth.users (id, email) values ('${OWNER}', 'owner@example.test'), ('${SHOPPER}', 'shopper@example.test');
    insert into public.admin_profiles (user_id, role) values ('${OWNER}', 'owner');
    insert into public.products (id, slug, name, product_type) values
      ('${STICKER}', 'gold-star', 'Gold star sticker', 'sticker'),
      ('${POSTER}', 'sunrise', 'Sunrise poster', 'poster'),
      ('${OTHER}', 'plain-sticker', 'Plain sticker', 'sticker');
    insert into public.product_variants (id, product_id, size_label, material, width_mm, height_mm, price_cents) values
      ('${V_SMALL}', '${STICKER}', '6 cm', 'Vinyl', 60, 60, 1500),
      ('${V_NODIM}', '${STICKER}', 'Custom', 'Vinyl', null, null, 2500);
  `);
});

afterAll(async () => {
  await db?.close();
});

describe("who can reach print production", () => {
  it("keeps every table and function away from visitors and signed-in non-admins", async () => {
    const tables = ["product_artwork_versions", "print_jobs", "print_job_lines", "print_job_files", "print_settings"];
    for (const t of tables) {
      const visitor = await expectError(() => asRole(anon, (tx) => tx.query(`select * from public.${t}`)));
      expect(visitor, t).toMatch(/permission denied/i);
      const shopperRows = await asRole(shopper, (tx) => tx.query(`select * from public.${t}`));
      expect(shopperRows.rows.length, t).toBe(0);
    }
    const write = await expectError(() =>
      asRole(shopper, (tx) => tx.query(`insert into public.print_jobs (reference) values ('Order-1')`)),
    );
    expect(write).toMatch(/row-level security/i);
    const rpc = await expectError(() => asRole(shopper, (tx) => approve(tx, uuid(1))));
    expect(rpc).toMatch(/Administrator access required/);
    const create = await expectError(() =>
      asRole(shopper, (tx) => tx.query(`select public.admin_create_print_job('{"reference":"Order-9","lines":[{"quantity":1}]}'::jsonb)`)),
    );
    expect(create).toMatch(/Administrator access required/);
    const anonRpc = await expectError(() => asRole(anon, (tx) => approve(tx, uuid(1))));
    expect(anonRpc).toMatch(/permission denied/i);
  });

  it("keeps the print-production bucket private and administrators only", async () => {
    const b = await db.query<{ public: boolean; file_size_limit: number }>(`select public, file_size_limit from storage.buckets where id = 'print-production'`);
    expect(b.rows[0].public).toBe(false);
    await asRole(owner, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('print-production', '${STICKER}/${uuid(1)}/prepared.png')`));
    for (const who of [anon, shopper]) {
      const msg = await expectError(() =>
        asRole(who, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('print-production', 'x/y.png')`)),
      );
      expect(msg).toMatch(/row-level security/i);
    }
    await db.exec(`insert into storage.objects (bucket_id, name) values ('print-production', 'seed/secret.pdf')`);
    const peek = await asRole(shopper, (tx) => tx.query(`select name from storage.objects where bucket_id = 'print-production'`));
    expect(peek.rows).toEqual([]);
    const anonPeek = await asRole(anon, (tx) => tx.query(`select name from storage.objects where bucket_id = 'print-production'`));
    expect(anonPeek.rows).toEqual([]);
  });

  it("keeps exactly one settings row, with the documented defaults", async () => {
    const res = await asRole(owner, (tx) => tx.query<Record<string, unknown>>(`select * from public.print_settings`));
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0]).toMatchObject({ default_sheet: "auto", allow_rotation: true, rotation_step_deg: 90, max_dpi: 600, job_slug: true });
    expect(Number(res.rows[0].margin_mm)).toBe(10);
    expect(Number(res.rows[0].min_spacing_mm)).toBe(3);
    expect(res.rows[0].cutline).toMatchObject({ mode: "spot", spotName: "CutContour", layerName: "CutContour" });
    const second = await expectError(() => asRole(owner, (tx) => tx.query(`insert into public.print_settings (id) values (false)`)));
    expect(second).toMatch(/check constraint|violates/i);
    const del = await expectError(() => asRole(owner, (tx) => tx.query(`delete from public.print_settings`)));
    expect(del).toMatch(/permission denied/i);
    await asRole(owner, async (tx) => {
      await tx.query(`update public.print_settings set margin_mm = 12, min_spacing_mm = 4`);
      const after = await tx.query<{ updated_by: string }>(`select updated_by from public.print_settings`);
      expect(after.rows[0].updated_by).toBe(OWNER);
    });
    const bad = await expectError(() => asRole(owner, (tx) => tx.query(`update public.print_settings set min_spacing_mm = 0`)));
    expect(bad).toMatch(/check constraint|violates/i);
  });
});

describe("artwork versions", () => {
  it("numbers versions per product and takes the kind from the product", async () => {
    const [a, b, poster] = await asRole(
      owner,
      async (tx) => [
        await insertVersion(tx, { id: uuid(10), product_id: STICKER }),
        await insertVersion(tx, { id: uuid(11), product_id: STICKER, kind: "poster" }),
        await insertVersion(tx, { id: uuid(12), product_id: POSTER }),
      ],
      { commit: true },
    );
    expect(a.version).toBe(1);
    expect(b.version).toBe(2);
    expect(poster.version).toBe(1);
    const kinds = await db.query<{ id: string; kind: string }>(`select id, kind from public.product_artwork_versions where id in ($1, $2, $3) order by id`, [uuid(10), uuid(11), uuid(12)]);
    expect(kinds.rows).toEqual([
      { id: uuid(10), kind: "sticker" },
      { id: uuid(11), kind: "sticker" }, // a client cannot claim another kind
      { id: uuid(12), kind: "poster" },
    ]);
  });

  it("only ever starts a version as a draft", async () => {
    const msg = await expectError(() => asRole(owner, (tx) => insertVersion(tx, { id: uuid(13), product_id: STICKER, status: "approved" })));
    expect(msg).toMatch(/starts as a draft/);
  });

  it("refuses to approve through a plain UPDATE", async () => {
    const msg = await expectError(() =>
      asRole(owner, async (tx) => {
        await insertVersion(tx, stickerDraft(uuid(14)));
        await tx.query(`update public.product_artwork_versions set status = 'approved', approved_at = now() where id = $1`, [uuid(14)]);
      }),
    );
    expect(msg).toMatch(/admin_approve_artwork_version/);
  });

  it("will not approve a draft that is not ready, and says why", async () => {
    const cases: Array<[string, Record<string, unknown>, RegExp]> = [
      ["no prepared file", { prepared_path: null, prepared_sha256: null }, /Prepare the artwork/],
      ["no print mode", { print_mode: null }, /Choose how the artwork is carried/],
      ["vector without a vector file", { vector_path: null }, /needs a vectorised file/],
      ["sticker without a cut path", { outline_fingerprint: null }, /size and a cut path/],
      ["sticker without a size", { width_mm: null }, /size and a cut path/],
      ["failed processing", { processing: "failed" }, /failed processing/],
    ];
    let n = 20;
    for (const [label, patch, expected] of cases) {
      const id = uuid(n++);
      const msg = await expectError(() =>
        asRole(owner, async (tx) => {
          await insertVersion(tx, stickerDraft(id, OTHER, patch));
          await approve(tx, id);
        }),
      );
      expect(msg, label).toMatch(expected);
    }
  });

  it("approves a complete draft, and only one version per product is ever approved", async () => {
    const v1 = uuid(30);
    const v2 = uuid(31);
    await asRole(owner, async (tx) => {
      await insertVersion(tx, stickerDraft(v1));
      const r = await approve(tx, v1);
      expect(r.rows[0].r).toMatchObject({ id: v1, superseded: null });
    }, { commit: true });
    expect(await statusOf(v1)).toBe("approved");
    const row = await db.query<{ processing: string; approved_by: string; approved_at: string }>(`select processing, approved_by, approved_at from public.product_artwork_versions where id = $1`, [v1]);
    expect(row.rows[0]).toMatchObject({ processing: "ready", approved_by: OWNER });
    expect(row.rows[0].approved_at).toBeTruthy();

    // a second approval replaces the first, atomically
    await asRole(owner, async (tx) => {
      await insertVersion(tx, stickerDraft(v2));
      const r = await approve(tx, v2);
      expect(r.rows[0].r).toMatchObject({ id: v2, superseded: v1 });
    }, { commit: true });
    expect(await statusOf(v1)).toBe("superseded");
    expect(await statusOf(v2)).toBe("approved");
    const approved = await db.query<{ n: number }>(`select count(*)::int as n from public.product_artwork_versions where product_id = $1 and status = 'approved'`, [STICKER]);
    expect(approved.rows[0].n).toBe(1);

    // the database itself refuses a second approved row for the product
    const dup = await expectError(() => db.exec(`update public.product_artwork_versions set status = 'approved' where id = '${v1}'`));
    expect(dup).toBeTruthy();
    // approving again is harmless
    const again = await asRole(owner, (tx) => approve(tx, v2));
    expect(again.rows[0].r).toMatchObject({ already_approved: true });
  });

  it("freezes approved versions: nothing about them can be edited", async () => {
    const approvedId = uuid(31);
    for (const patch of [
      `prepared_path = '${STICKER}/${approvedId}/other.png'`,
      `width_mm = 99`,
      `config = '{"x":1}'::jsonb`,
      `print_mode = 'raster'`,
      `mockups = '[]'::jsonb, review_note = 'edited'`,
    ]) {
      const msg = await expectError(() => asRole(owner, (tx) => tx.query(`update public.product_artwork_versions set ${patch} where id = $1`, [approvedId])));
      expect(msg, patch).toMatch(/cannot be changed/);
    }
    // superseded versions are history too
    const old = await expectError(() => asRole(owner, (tx) => tx.query(`update public.product_artwork_versions set review_note = 'x' where id = $1`, [uuid(30)])));
    expect(old).toMatch(/cannot be changed/);
  });

  it("keeps a draft editable, but not its product, version number or kind", async () => {
    await asRole(
      owner,
      async (tx) => {
        await insertVersion(tx, { id: uuid(40), product_id: OTHER });
        await tx.query(`update public.product_artwork_versions set width_mm = 80, config = '{"a":1}'::jsonb where id = $1`, [uuid(40)]);
        const row = await tx.query<{ width_mm: string }>(`select width_mm from public.product_artwork_versions where id = $1`, [uuid(40)]);
        expect(Number(row.rows[0].width_mm)).toBe(80);
      },
      { commit: true },
    );
    const renumber = await expectError(() => asRole(owner, (tx) => tx.query(`update public.product_artwork_versions set version = 9 where id = $1`, [uuid(40)])));
    expect(renumber).toMatch(/cannot change/);
    const move = await expectError(() => asRole(owner, (tx) => tx.query(`update public.product_artwork_versions set product_id = $2 where id = $1`, [uuid(40), STICKER])));
    expect(move).toMatch(/cannot change/);
    const retype = await expectError(() => asRole(owner, (tx) => tx.query(`update public.product_artwork_versions set kind = 'poster' where id = $1`, [uuid(40)])));
    expect(retype).toMatch(/cannot change/);
  });

  it("keeps stored files inside the version's own folder", async () => {
    const id = uuid(50);
    const bad: Array<[string, Record<string, unknown>]> = [
      ["another product's folder", { prepared_path: `${POSTER}/${id}/prepared.png` }],
      ["another version's folder", { prepared_path: `${STICKER}/${uuid(51)}/prepared.png` }],
      ["a path that climbs out", { original_path: `${STICKER}/${id}/../x.png` }],
      ["no folder at all", { vector_path: "vector.svg" }],
      ["odd characters", { cutline_path: `${STICKER}/${id}/cut line.svg` }],
    ];
    for (const [label, patch] of bad) {
      const msg = await expectError(() => asRole(owner, (tx) => insertVersion(tx, { id, product_id: STICKER, ...patch })));
      expect(msg, label).toMatch(/own folder/);
    }
  });

  it("checks every mockup entry", async () => {
    const id = uuid(60);
    const good = { kind: "laptop", path: `${STICKER}/${id}/mockup-laptop.png`, width: 1600, height: 1200 };
    await asRole(owner, (tx) => insertVersion(tx, { id, product_id: STICKER, mockups: [good, { ...good, kind: "wall", path: `${STICKER}/${id}/mockup-wall.png` }] }));
    for (const [label, entry] of [
      ["unknown kind", { ...good, kind: "billboard" }],
      ["outside the folder", { ...good, path: `${STICKER}/${uuid(61)}/mockup.png` }],
      ["no path", { kind: "phone" }],
      ["not an object", "laptop"],
    ] as const) {
      const msg = await expectError(() => asRole(owner, (tx) => insertVersion(tx, { id: uuid(62), product_id: STICKER, mockups: [entry] })));
      expect(msg, label).toMatch(/mockup/);
    }
  });
});

describe("print jobs pin their lines to the approved artwork", () => {
  const job = (reference: string, lines: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ reference, sheet_choice: "auto", lines, ...extra });
  const create = (tx: Transaction, payload: string) => tx.query<{ r: { id: string; lines: number; unresolved: number } }>(`select public.admin_create_print_job($1::jsonb) as r`, [payload]);

  it("creates a job, pins matched lines and records the ones it cannot place", async () => {
    // STICKER has an approved version (uuid 31); POSTER and OTHER have none.
    const res = await asRole(
      owner,
      (tx) =>
        create(
          tx,
          job("Order-1234", [
            { product_id: STICKER, variant_id: V_SMALL, quantity: 8 },
            { product_id: STICKER, variant_id: V_NODIM, quantity: 2 },
            { product_id: STICKER, variant_id: V_NODIM, quantity: 3, width_mm: 45, height_mm: 45 },
            { product_id: POSTER, product_name: "ignored", quantity: 1, width_mm: 300, height_mm: 400 },
            { product_name: "Mystery sticker", kind: "sticker", quantity: 5 },
            { product_id: uuid(999), product_name: "Deleted thing", quantity: 1 },
          ]),
        ),
      { commit: true },
    );
    expect(res.rows[0].r).toMatchObject({ reference: "Order-1234", lines: 6, unresolved: 4 });
    const jobId = res.rows[0].r.id;

    const lines = await db.query<Record<string, unknown>>(`select line_no, product_name, kind, size_label, material, width_mm, height_mm, quantity, artwork_version_id, problem from public.print_job_lines where job_id = $1 order by line_no`, [jobId]);
    const [l1, l2, l3, l4, l5, l6] = lines.rows;
    // 1: pinned, size and name come from the database, not the client
    expect(l1).toMatchObject({ product_name: "Gold star sticker", kind: "sticker", size_label: "6 cm", material: "Vinyl", quantity: 8, artwork_version_id: uuid(31), problem: null });
    expect(Number(l1.width_mm)).toBe(60);
    // 2: a size without dimensions cannot be laid out
    expect(l2).toMatchObject({ artwork_version_id: uuid(31) });
    expect(String(l2.problem)).toMatch(/no physical dimensions/);
    // 3: …unless the admin typed them in
    expect(l3).toMatchObject({ artwork_version_id: uuid(31), problem: null });
    expect(Number(l3.width_mm)).toBe(45);
    // 4: a product with nothing approved
    expect(l4).toMatchObject({ product_name: "Sunrise poster", kind: "poster", artwork_version_id: null });
    expect(String(l4.problem)).toMatch(/No approved production artwork/);
    // 5, 6: not a product / a product that no longer exists
    expect(l5).toMatchObject({ product_name: "Mystery sticker", artwork_version_id: null });
    expect(String(l5.problem)).toMatch(/Not matched/);
    expect(String(l6.problem)).toMatch(/no longer exists/);
    expect(l6.artwork_version_id).toBeNull();
  });

  it("keeps a line on the version it was created with when a newer one is approved", async () => {
    const jobId = (await db.query<{ id: string }>(`select id from public.print_jobs where reference = 'Order-1234'`)).rows[0].id;
    const v3 = uuid(70);
    await asRole(owner, async (tx) => {
      await insertVersion(tx, stickerDraft(v3));
      await approve(tx, v3);
    }, { commit: true });
    expect(await statusOf(v3)).toBe("approved");
    expect(await statusOf(uuid(31))).toBe("superseded");
    const pinned = await db.query<{ artwork_version_id: string }>(`select artwork_version_id from public.print_job_lines where job_id = $1 and line_no = 1`, [jobId]);
    expect(pinned.rows[0].artwork_version_id).toBe(uuid(31));

    // the pin cannot be moved by an update …
    const move = await expectError(() => asRole(owner, (tx) => tx.query(`update public.print_job_lines set artwork_version_id = $1 where job_id = $2 and line_no = 1`, [v3, jobId])));
    expect(move).toMatch(/stays pinned/);
    // … nor re-pinned through the function
    const line = (await db.query<{ id: string }>(`select id from public.print_job_lines where job_id = $1 and line_no = 1`, [jobId])).rows[0].id;
    const repin = await expectError(() => asRole(owner, (tx) => tx.query(`select public.admin_pin_print_job_line($1)`, [line])));
    expect(repin).toMatch(/already pinned/);
    // and a later job gets the new version
    const next = await asRole(owner, (tx) => create(tx, job("Order-1235", [{ product_id: STICKER, variant_id: V_SMALL, quantity: 1 }])), { commit: true });
    const nextLine = await db.query<{ artwork_version_id: string }>(`select artwork_version_id from public.print_job_lines where job_id = $1`, [next.rows[0].r.id]);
    expect(nextLine.rows[0].artwork_version_id).toBe(v3);
  });

  it("lets an administrator pin a line once its product has approved artwork", async () => {
    const jobId = (await db.query<{ id: string }>(`select id from public.print_jobs where reference = 'Order-1234'`)).rows[0].id;
    const posterLine = (await db.query<{ id: string }>(`select id from public.print_job_lines where job_id = $1 and line_no = 4`, [jobId])).rows[0].id;
    const early = await expectError(() => asRole(owner, (tx) => tx.query(`select public.admin_pin_print_job_line($1)`, [posterLine])));
    expect(early).toMatch(/no approved production artwork yet/);
    const unmatched = (await db.query<{ id: string }>(`select id from public.print_job_lines where job_id = $1 and line_no = 5`, [jobId])).rows[0].id;
    const notAProduct = await expectError(() => asRole(owner, (tx) => tx.query(`select public.admin_pin_print_job_line($1)`, [unmatched])));
    expect(notAProduct).toMatch(/not matched to a product/);

    const posterVersion = uuid(12);
    const folder = `${POSTER}/${posterVersion}`;
    await asRole(owner, async (tx) => {
      await tx.query(
        `update public.product_artwork_versions set prepared_path = $2, prepared_sha256 = $3, print_mode = 'raster', source_kind = 'poster' where id = $1`,
        [posterVersion, `${folder}/prepared.png`, SHA],
      );
      await approve(tx, posterVersion);
      await tx.query(`select public.admin_pin_print_job_line($1)`, [posterLine]);
    }, { commit: true });
    const after = await db.query<{ artwork_version_id: string; problem: string | null }>(`select artwork_version_id, problem from public.print_job_lines where id = $1`, [posterLine]);
    expect(after.rows[0]).toEqual({ artwork_version_id: posterVersion, problem: null });
  });

  it("needs a unique, file-safe reference and at least one sensible line", async () => {
    const dup = await expectError(() => asRole(owner, (tx) => create(tx, job("Order-1234", [{ product_id: STICKER, quantity: 1 }]))));
    expect(dup).toMatch(/unique|duplicate/i);
    for (const bad of ["", "has space", "../escape", "-leading"]) {
      const msg = await expectError(() => asRole(owner, (tx) => create(tx, job(bad, [{ product_id: STICKER, quantity: 1 }]))));
      expect(msg, bad).toMatch(/check constraint|violates/i);
    }
    const none = await expectError(() => asRole(owner, (tx) => create(tx, job("Order-2", []))));
    expect(none).toMatch(/at least one line/);
    const qty = await expectError(() => asRole(owner, (tx) => create(tx, job("Order-3", [{ product_id: STICKER, quantity: 0 }]))));
    expect(qty).toMatch(/check constraint|violates/i);
    // a failed job leaves nothing behind
    const left = await db.query<{ n: number }>(`select count(*)::int as n from public.print_jobs where reference in ('Order-2', 'Order-3', '')`);
    expect(left.rows[0].n).toBe(0);
  });

  it("will not delete a product (or a version) that an order depends on", async () => {
    const product = await expectError(() => asRole(owner, (tx) => tx.query(`select public.admin_delete_product($1)`, [STICKER])));
    expect(product).toMatch(/foreign key|violates|23503/i);
    const version = await expectError(() => asRole(owner, (tx) => tx.query(`delete from public.product_artwork_versions where id = $1`, [uuid(31)])));
    expect(version).toMatch(/foreign key|violates/i);
    // the product is still there, with all its versions
    const n = await db.query<{ n: number }>(`select count(*)::int as n from public.product_artwork_versions where product_id = $1`, [STICKER]);
    expect(n.rows[0].n).toBeGreaterThanOrEqual(3);
  });

  it("deletes a product nobody ordered, taking its versions with it", async () => {
    await asRole(owner, async (tx) => {
      await tx.query(`select public.admin_delete_product($1)`, [OTHER]);
      const left = await tx.query<{ n: number }>(`select count(*)::int as n from public.product_artwork_versions where product_id = $1`, [OTHER]);
      expect(left.rows[0].n).toBe(0);
    });
  });
});

describe("generated job files", () => {
  const file = (jobId: string, name: string, extra: Record<string, unknown> = {}) => ({
    job_id: jobId,
    name,
    kind: "stickers",
    format: "A4",
    path: `jobs/${jobId}/${name}`,
    mime_type: "application/pdf",
    size_bytes: 1234,
    sha256: SHA,
    pages: 1,
    valid: true,
    validation: { ok: true },
    ...extra,
  });
  const insertFile = (tx: Transaction, row: Record<string, unknown>) => {
    const cols = Object.keys(row);
    return tx.query(
      `insert into public.print_job_files (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
      cols.map((c) => (typeof row[c] === "object" && row[c] !== null ? JSON.stringify(row[c]) : row[c])),
    );
  };

  it("accepts a file stored under its job, once per name", async () => {
    const jobId = (await db.query<{ id: string }>(`select id from public.print_jobs where reference = 'Order-1234'`)).rows[0].id;
    await asRole(owner, (tx) => insertFile(tx, file(jobId, "Order-1234-Stickers-A4.pdf")), { commit: true });
    const dup = await expectError(() => asRole(owner, (tx) => insertFile(tx, file(jobId, "Order-1234-Stickers-A4.pdf", { path: `jobs/${jobId}/Order-1234-Stickers-A4.pdf` }))));
    expect(dup).toMatch(/unique|duplicate/i);
  });

  it("rejects a path outside the job's folder, unsafe names and a bad hash", async () => {
    const jobId = (await db.query<{ id: string }>(`select id from public.print_jobs where reference = 'Order-1234'`)).rows[0].id;
    const otherJob = (await db.query<{ id: string }>(`select id from public.print_jobs where reference = 'Order-1235'`)).rows[0].id;
    for (const [label, row] of [
      ["another job's folder", file(jobId, "a.pdf", { path: `jobs/${otherJob}/a.pdf` })],
      ["a name with a slash", file(jobId, "x/y.pdf", { path: `jobs/${jobId}/x/y.pdf` })],
      ["a name that climbs", file(jobId, "..pdf")],
      ["a bad hash", file(jobId, "b.pdf", { sha256: "nope" })],
      ["an unknown kind", file(jobId, "c.pdf", { kind: "mockup" })],
      ["an unknown sheet format", file(jobId, "d.pdf", { format: "A5" })],
    ] as const) {
      const msg = await expectError(() => asRole(owner, (tx) => insertFile(tx, row as Record<string, unknown>)));
      expect(msg, label).toMatch(/check constraint|violates/i);
    }
  });

  it("removes a job's files and lines with the job", async () => {
    await asRole(owner, async (tx) => {
      const id = (await tx.query<{ id: string }>(`select id from public.print_jobs where reference = 'Order-1235'`)).rows[0].id;
      await tx.query(`delete from public.print_jobs where id = $1`, [id]);
      const lines = await tx.query<{ n: number }>(`select count(*)::int as n from public.print_job_lines where job_id = $1`, [id]);
      expect(lines.rows[0].n).toBe(0);
    });
  });
});
