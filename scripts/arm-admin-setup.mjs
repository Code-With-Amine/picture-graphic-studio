#!/usr/bin/env node
/**
 * Arms the one-time "claim the first administrator" step.   npm run admin:arm
 *
 *   1. You create YOUR user in the Supabase dashboard (Authentication → Users →
 *      Add user → Auto Confirm). The app has no public sign-up.
 *   2. You run this script. It makes a random setup code, stores ONLY its
 *      SHA-256 hash in the database (private.admin_setup) and shows you the
 *      code once. It is also saved in .env.local as ADMIN_SETUP_CODE so you can
 *      look it up again — the web app never reads that variable.
 *   3. You sign in at /admin/login; the app sends you to /admin/setup where you
 *      type the code. The database checks it, burns it and makes you the owner.
 *
 * Requires `npx supabase login` first (the CLI writes the hash with your own
 * access token). Running it again replaces an unused code. Nothing happens once
 * an administrator exists.
 *
 *   npm run admin:arm              show the code and save it
 *   npm run admin:arm -- --quiet   save it to .env.local without printing it
 */
import { createHash, randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { color, projectRef, requireEnv, runSupabase } from "./_shared.mjs";

const quiet = process.argv.includes("--quiet");
const ref = projectRef();
const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
const key = requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");

// Is there anything to arm?
const status = await fetch(`${url}/rest/v1/rpc/admin_setup_status`, {
  method: "POST",
  headers: { apikey: key, "Content-Type": "application/json" },
  body: "{}",
  signal: AbortSignal.timeout(20_000),
});
if (!status.ok) {
  console.error(color.bad("The database is not ready (admin_setup_status failed). Run `npm run db:push` first."));
  process.exit(1);
}
const { has_admin: hasAdmin } = await status.json();
if (hasAdmin) {
  console.log(color.ok("An administrator already exists — nothing to arm."));
  process.exit(0);
}

// 20 characters from an alphabet without look-alikes (≈ 99 bits).
const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const group = () => Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join("");
const code = [group(), group(), group(), group()].join("-");
const hash = createHash("sha256").update(code, "utf8").digest("hex");

// Only the hash leaves this machine.
const dir = mkdtempSync(join(tmpdir(), "streamsphere-arm-"));
const file = join(dir, "arm.sql");
writeFileSync(
  file,
  `update private.admin_setup set code_hash = '${hash}', armed_at = now() where id and claimed_at is null;\n` +
    `select (select count(*) from private.admin_setup where code_hash = '${hash}') as armed;\n`,
);
//const result = runSupabase(["db", "query", `--remote=${ref}`, "--file", file], { inherit: false });
const result = runSupabase(["db", "query", `--remote=${ref}`, "--yes", "--file", file], { inherit: false });
rmSync(dir, { recursive: true, force: true });

const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
if (result.status !== 0 || !/\b1\b/.test(output)) {
  console.error(color.bad("Could not arm the setup code."));
  console.error(output.replaceAll(hash, "<hash>").trim());
  console.error("\nSign in to the Supabase CLI first:  npx supabase login");
  process.exit(1);
}

// Keep a copy for the owner in the git-ignored .env.local.
const envPath = ".env.local";
const current = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const line = `ADMIN_SETUP_CODE=${code}`;
const next = /^ADMIN_SETUP_CODE=.*$/m.test(current)
  ? current.replace(/^ADMIN_SETUP_CODE=.*$/m, line)
  : `${current}${current && !current.endsWith("\n") ? "\n" : ""}\n# One-time admin setup code (the web app never reads this; safe to delete once /admin/setup is done)\n${line}\n`;
writeFileSync(envPath, next);

console.log(color.ok("\nSetup code armed.\n"));
if (quiet) console.log("It was saved to .env.local as ADMIN_SETUP_CODE.");
else {
  console.log(`  Your one-time setup code:  ${code}\n`);
  console.log("  (also saved in .env.local as ADMIN_SETUP_CODE)");
}
console.log(`
Next:
  1. Make sure your user exists in the Supabase dashboard (Authentication → Users).
  2. Open /admin/login, sign in, and enter the code on /admin/setup.
  3. After that, turn off public sign-ups: Authentication → Sign In / Providers.
`);
