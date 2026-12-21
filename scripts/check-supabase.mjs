#!/usr/bin/env node
/**
 * Checks the REAL Supabase project using only the public (publishable) key:
 *   npm run db:check
 *
 * It never prints a key, never writes data and never needs a secret. Every
 * probe is something an anonymous visitor could do. Exit code 1 = a problem.
 */
import { color, requireEnv } from "./_shared.mjs";

const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
const key = requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const headers = { apikey: key, "Content-Type": "application/json" };

const results = [];
const record = (status, title, detail = "") => results.push({ status, title, detail });
const ok = (t, d) => record("ok", t, d);
const warn = (t, d) => record("warn", t, d);
const bad = (t, d) => record("bad", t, d);
// A slow or unreachable project ends with a report of what was checked, not a stack trace.
const giveUp = (error) => {
  bad("Supabase answers in time", `${error.name}: ${error.message}. The checks after this point did not run; run the check again.`);
  report();
};
process.on("uncaughtException", giveUp);
process.on("unhandledRejection", giveUp);

async function call(path, init = {}) {
  const res = await fetch(`${url}${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

const hasCode = (body, code) => body && typeof body === "object" && body.code === code;
const message = (body) => (typeof body === "string" ? body : (body?.message ?? body?.error ?? ""));

// 1. Auth service reachable ---------------------------------------------------
try {
  const health = await call("/auth/v1/health");
  if (health.status === 200) ok("Auth service reachable", `GoTrue ${health.body?.version ?? ""}`.trim());
  else bad("Auth service reachable", `HTTP ${health.status}`);

  const settings = await call("/auth/v1/settings");
  if (settings.status === 200) {
    if (settings.body?.disable_signup === false) {
      warn(
        "Public sign-ups are enabled",
        "Anyone can create an auth user. They cannot become admin (only your single claim can), but switch sign-ups off: Dashboard → Authentication → Sign In / Providers → turn off “Allow new users to sign up”, after you created your own user.",
      );
    } else ok("Public sign-ups are disabled");
  }
} catch (error) {
  bad("Supabase is reachable", `${error.name}: ${error.message}`);
  report();
}

// 2. Tables exist and answer to anonymous visitors ----------------------------
const publicTables = ["store_settings", "categories", "collections", "products", "product_variants", "product_images"];
let schemaApplied = true;
for (const table of publicTables) {
  const res = await call(`/rest/v1/${table}?select=*&limit=1`);
  if (res.status === 200) ok(`Table ${table}`, "readable by visitors");
  else if (hasCode(res.body, "PGRST205")) {
    schemaApplied = false;
    bad(`Table ${table}`, "not found — migrations are not applied yet (npm run db:push)");
  } else bad(`Table ${table}`, `HTTP ${res.status} ${message(res.body)}`);
}

// 3. Private tables stay private ----------------------------------------------
if (schemaApplied) {
  for (const table of ["product_files", "admin_profiles"]) {
    const res = await call(`/rest/v1/${table}?select=*&limit=1`);
    const leaked = res.status === 200 && Array.isArray(res.body) && res.body.length > 0;
    if (leaked) bad(`Table ${table}`, "ANONYMOUS VISITORS CAN READ ROWS — fix RLS immediately");
    else ok(`Table ${table}`, res.status === 200 ? "no rows visible to visitors" : "denied to visitors");
  }

  const draft = await call("/rest/v1/products?select=id&is_published=eq.false&limit=1");
  if (draft.status === 200 && draft.body?.length) bad("Draft products", "VISIBLE TO VISITORS — fix RLS immediately");
  else ok("Draft products are hidden from visitors");

  const write = await call("/rest/v1/products", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ slug: "__probe__", name: "__probe__", product_type: "poster" }),
  });
  if (write.status >= 200 && write.status < 300) bad("Anonymous writes", "A VISITOR COULD INSERT A PRODUCT — fix RLS immediately");
  else ok("Anonymous writes are rejected", `HTTP ${write.status}`);

  const setup = await call("/rest/v1/rpc/admin_setup_status", { method: "POST", body: "{}" });
  if (setup.status === 200) {
    const { has_admin: hasAdmin, armed } = setup.body ?? {};
    ok("Administrator setup", hasAdmin ? "an administrator exists" : armed ? "no administrator yet — setup code is armed" : "no administrator yet — run `npm run admin:arm`");
  } else bad("Administrator setup", `HTTP ${setup.status} ${message(setup.body)}`);

  const claim = await call("/rest/v1/rpc/claim_first_admin", { method: "POST", body: JSON.stringify({ p_code: "x".repeat(24) }) });
  if (claim.status === 401 || claim.status === 403) ok("Anonymous visitors cannot claim admin", `HTTP ${claim.status}`);
  else bad("Anonymous visitors cannot claim admin", `unexpected HTTP ${claim.status}`);
}

// 3b. Print production (migration 20261220120000) ------------------------------
// Administrator-only tables: a visitor may be refused or see an empty list, never rows. A table that
// does not exist yet means `npm run db:push` has not been run since that migration was added.
const printTables = ["print_settings", "product_artwork_versions", "print_jobs", "print_job_lines", "print_job_files"];
for (const table of printTables) {
  const res = await call(`/rest/v1/${table}?select=*&limit=1`);
  if (hasCode(res.body, "PGRST205")) bad(`Table ${table}`, "not found — the print production migration is not applied yet (npm run db:push)");
  else if (res.status === 200 && Array.isArray(res.body) && res.body.length > 0) bad(`Table ${table}`, "ANONYMOUS VISITORS CAN READ ROWS — fix RLS immediately");
  else ok(`Table ${table}`, res.status === 200 ? "no rows visible to visitors" : "denied to visitors");
}

// 4. Storage buckets exist and are protected ------------------------------------
// An anonymous upload to an invalid path must fail for a protected bucket that
// exists ("row-level security" / mime / size), and says "Bucket not found"
// otherwise. Nothing can be created by this probe.
for (const bucket of ["product-images", "product-designs", "brand-assets", "customer-previews", "print-production"]) {
  const res = await call(`/storage/v1/object/${bucket}/__probe__/probe.txt`, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: "x",
  });
  const text = `${message(res.body)} ${res.body?.error ?? ""}`;
  if (res.status >= 200 && res.status < 300) bad(`Storage ${bucket}`, "AN ANONYMOUS UPLOAD SUCCEEDED — fix storage policies immediately");
  else if (/bucket not found/i.test(text)) bad(`Storage ${bucket}`, "bucket does not exist — migrations are not applied yet");
  else ok(`Storage ${bucket}`, "exists; anonymous upload to an arbitrary path is refused");
}

report();

function report() {
  const icon = { ok: color.ok("✓"), warn: color.warn("!"), bad: color.bad("✗") };
  console.log(`\nSupabase project ${new URL(url).hostname}\n`);
  for (const r of results) console.log(`  ${icon[r.status]} ${r.title}${r.detail ? color.dim("  " + r.detail) : ""}`);
  const failed = results.filter((r) => r.status === "bad").length;
  const warned = results.filter((r) => r.status === "warn").length;
  console.log(
    `\n${failed ? color.bad(`${failed} problem${failed > 1 ? "s" : ""}`) : color.ok("No problems")}${warned ? color.warn(`, ${warned} warning${warned > 1 ? "s" : ""}`) : ""}.\n`,
  );
  process.exit(failed ? 1 : 0);
}
