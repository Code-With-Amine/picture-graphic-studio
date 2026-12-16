// Small helpers shared by the project scripts. Nothing here ever prints a key.
import { spawnSync } from "node:child_process";

export function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(
      `Missing ${name}.\n` +
        "Copy .env.example to .env.local and fill in the two public Supabase values (see the Supabase dashboard → Connect).",
    );
    process.exit(2);
  }
  return value;
}

/** The 20-character project ref taken from the public project URL. */
export function projectRef() {
  const url = new URL(requireEnv("NEXT_PUBLIC_SUPABASE_URL"));
  const match = url.hostname.match(/^([a-z0-9]{20})\.supabase\.(co|red)$/);
  if (!match) {
    console.error(`NEXT_PUBLIC_SUPABASE_URL does not look like a hosted Supabase project (${url.hostname}).`);
    process.exit(2);
  }
  return match[1];
}

/** Runs the Supabase CLI that is installed as a dev dependency. */
export function runSupabase(args, { inherit = true } = {}) {
  return spawnSync("npx", ["supabase", ...args], {
    stdio: inherit ? "inherit" : ["ignore", "pipe", "pipe"],
    shell: true,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

export const color = {
  ok: (s) => `\x1b[32m${s}\x1b[0m`,
  bad: (s) => `\x1b[31m${s}\x1b[0m`,
  warn: (s) => `\x1b[33m${s}\x1b[0m`,
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
};
