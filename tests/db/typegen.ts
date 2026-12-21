/**
 * Reads the migrated schema back out of Postgres and turns it into the shapes the
 * Supabase type generator produces for `src/lib/supabase/database.types.ts`.
 * Used to (a) write the entries for tables added since the last `npm run db:types`
 * and (b) prove, in a test, that the checked-in types still match the migrations.
 */
import type { PGlite } from "@electric-sql/pglite";

export interface ColumnFacts {
  name: string;
  ts: string;
  nullable: boolean;
  hasDefault: boolean;
}
export interface ForeignKeyFacts {
  name: string;
  columns: string[];
  oneToOne: boolean;
  refTable: string;
  refColumns: string[];
}
export interface TableFacts {
  name: string;
  columns: ColumnFacts[];
  foreignKeys: ForeignKeyFacts[];
}

const SCALARS: Record<string, string> = {
  uuid: "string",
  text: "string",
  "character varying": "string",
  "timestamp with time zone": "string",
  date: "string",
  integer: "number",
  smallint: "number",
  bigint: "number",
  numeric: "number",
  "double precision": "number",
  real: "number",
  boolean: "boolean",
  jsonb: "Json",
  json: "Json",
};

function tsType(dataType: string, udt: string): string {
  if (dataType === "ARRAY") {
    const base = udt.replace(/^_/, "");
    const element = { text: "string", uuid: "string", int4: "number", int8: "number", numeric: "number", bool: "boolean" }[base];
    if (!element) throw new Error(`typegen: no TypeScript type for array of ${udt}`);
    return `${element}[]`;
  }
  const ts = SCALARS[dataType];
  if (!ts) throw new Error(`typegen: no TypeScript type for ${dataType}`);
  return ts;
}

export async function readSchema(db: PGlite): Promise<TableFacts[]> {
  const cols = await db.query<{ table_name: string; column_name: string; data_type: string; udt_name: string; is_nullable: string; column_default: string | null; is_generated: string }>(`
    select c.table_name, c.column_name, c.data_type, c.udt_name, c.is_nullable, c.column_default, c.is_generated
      from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
     where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
     order by c.table_name, c.column_name`);
  const fks = await db.query<{ conname: string; tbl: string; ref: string; cols: string[]; refcols: string[]; one_to_one: boolean }>(`
    select c.conname,
           (select relname from pg_class where oid = c.conrelid) as tbl,
           (select relname from pg_class where oid = c.confrelid) as ref,
           (select array_agg(a.attname order by k.ord) from unnest(c.conkey) with ordinality as k(attnum, ord)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as cols,
           (select array_agg(a.attname order by k.ord) from unnest(c.confkey) with ordinality as k(attnum, ord)
              join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.attnum) as refcols,
           exists (select 1 from pg_constraint u where u.conrelid = c.conrelid and u.contype in ('p', 'u') and u.conkey = c.conkey) as one_to_one
      from pg_constraint c
     where c.contype = 'f'
       and c.connamespace = 'public'::regnamespace
       and c.confrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)
     order by c.conname`);

  const tables = new Map<string, TableFacts>();
  for (const r of cols.rows) {
    const t = tables.get(r.table_name) ?? { name: r.table_name, columns: [], foreignKeys: [] };
    t.columns.push({
      name: r.column_name,
      ts: tsType(r.data_type, r.udt_name),
      nullable: r.is_nullable === "YES",
      hasDefault: r.column_default !== null || r.is_generated === "ALWAYS",
    });
    tables.set(r.table_name, t);
  }
  for (const f of fks.rows) {
    tables.get(f.tbl)?.foreignKeys.push({ name: f.conname, columns: f.cols, oneToOne: f.one_to_one, refTable: f.ref, refColumns: f.refcols });
  }
  return [...tables.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const fieldLine = (indent: string, name: string, ts: string, nullable: boolean, optional: boolean) =>
  `${indent}${name}${optional ? "?" : ""}: ${ts}${nullable ? " | null" : ""}`;

/** The entry for one table, formatted like the generator's output. */
export function renderTable(t: TableFacts): string {
  const row = t.columns.map((c) => fieldLine("          ", c.name, c.ts, c.nullable, false));
  const insert = t.columns.map((c) => fieldLine("          ", c.name, c.ts, c.nullable, c.hasDefault || c.nullable));
  const update = t.columns.map((c) => fieldLine("          ", c.name, c.ts, c.nullable, true));
  const rel = t.foreignKeys.length
    ? [
        "        Relationships: [",
        ...t.foreignKeys.flatMap((f) => [
          "          {",
          `            foreignKeyName: "${f.name}"`,
          `            columns: [${f.columns.map((c) => `"${c}"`).join(", ")}]`,
          `            isOneToOne: ${f.oneToOne}`,
          `            referencedRelation: "${f.refTable}"`,
          `            referencedColumns: [${f.refColumns.map((c) => `"${c}"`).join(", ")}]`,
          "          },",
        ]),
        "        ]",
      ]
    : ["        Relationships: []"];
  return [
    `      ${t.name}: {`,
    "        Row: {",
    ...row,
    "        }",
    "        ComputedFields: never",
    "        Insert: {",
    ...insert,
    "        }",
    "        Update: {",
    ...update,
    "        }",
    ...rel,
    "      }",
  ].join("\n");
}

export interface ParsedField {
  ts: string;
  nullable: boolean;
  optional: boolean;
}
export type ParsedTables = Record<string, { Row: Record<string, ParsedField>; Insert: Record<string, ParsedField>; Update: Record<string, ParsedField> }>;

/** Reads the `Tables` section of a generated types file back into plain data. */
export function parseTypesFile(source: string): ParsedTables {
  const start = source.indexOf("    Tables: {");
  const end = source.indexOf("    Views: {");
  if (start < 0 || end < 0) throw new Error("typegen: could not find the Tables section");
  const lines = source.slice(start, end).split(/\r?\n/);
  const out: ParsedTables = {};
  let table: string | null = null;
  let section: "Row" | "Insert" | "Update" | null = null;
  for (const line of lines) {
    const t = /^ {6}([a-z_0-9]+): \{$/.exec(line);
    if (t) {
      table = t[1];
      out[table] = { Row: {}, Insert: {}, Update: {} };
      section = null;
      continue;
    }
    const s = /^ {8}(Row|Insert|Update): \{$/.exec(line);
    if (s && table) {
      section = s[1] as "Row" | "Insert" | "Update";
      continue;
    }
    if (/^ {8}\}$/.test(line)) {
      section = null;
      continue;
    }
    const f = /^ {10}([a-z_0-9]+)(\?)?: (.+)$/.exec(line);
    if (f && table && section) {
      const nullable = /\| null$/.test(f[3]);
      // The Supabase CLI writes NOT NULL json columns as NonNullable<Json>; nullability is compared on its own.
      out[table][section][f[1]] = { ts: f[3].replace(/ \| null$/, "").replace(/^NonNullable<(.+)>$/, "$1"), nullable, optional: !!f[2] };
    }
  }
  return out;
}
