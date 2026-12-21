import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "./harness";
import { parseTypesFile, readSchema, type TableFacts } from "./typegen";

/**
 * src/lib/supabase/database.types.ts is what the app is type-checked against. If a migration adds,
 * removes or changes a column and the types are not regenerated, the app compiles against a schema
 * that no longer exists. This reads the real migrated schema and compares it, column by column.
 */
let db: PGlite;
let facts: TableFacts[];
const source = readFileSync(join(process.cwd(), "src", "lib", "supabase", "database.types.ts"), "utf8");

beforeAll(async () => {
  db = await createDb();
  facts = await readSchema(db);
}, 120000);

afterAll(async () => {
  await db?.close();
});

describe("database.types.ts matches the migrations", () => {
  it("lists exactly the tables the migrations create", () => {
    expect(Object.keys(parseTypesFile(source)).sort()).toEqual(facts.map((t) => t.name).sort());
  });

  it("matches every column: name, type, nullability and whether an insert may omit it", () => {
    const parsed = parseTypesFile(source);
    const problems: string[] = [];
    for (const t of facts) {
      const entry = parsed[t.name];
      if (!entry) continue;
      const names = t.columns.map((c) => c.name).sort();
      for (const section of ["Row", "Insert", "Update"] as const) {
        const have = Object.keys(entry[section]).sort();
        if (have.join() !== names.join()) problems.push(`${t.name}.${section}: columns ${have.join(",")} ≠ ${names.join(",")}`);
      }
      for (const c of t.columns) {
        const row = entry.Row[c.name];
        const ins = entry.Insert[c.name];
        const upd = entry.Update[c.name];
        if (!row || !ins || !upd) continue;
        if (row.ts !== c.ts || row.nullable !== c.nullable || row.optional) problems.push(`${t.name}.${c.name}: Row is ${row.ts}${row.nullable ? " | null" : ""}, database says ${c.ts}${c.nullable ? " | null" : ""}`);
        const mayOmit = c.hasDefault || c.nullable;
        if (ins.ts !== c.ts || ins.nullable !== c.nullable || ins.optional !== mayOmit) problems.push(`${t.name}.${c.name}: Insert should be ${mayOmit ? "optional" : "required"}`);
        if (upd.ts !== c.ts || !upd.optional) problems.push(`${t.name}.${c.name}: Update should be optional`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("declares the admin functions the app calls", async () => {
    const fns = await db.query<{ proname: string }>(`select proname from pg_proc where pronamespace = 'public'::regnamespace and (proname like 'admin\\_%' or proname in ('is_admin', 'claim_first_admin')) order by 1`);
    for (const { proname } of fns.rows) expect(source, proname).toMatch(new RegExp(`${proname}: \\{\\s*Args:`));
  });
});
