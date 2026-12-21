/** Turns a PostgREST / Postgres error into something an administrator can act on. */
export interface DbErrorLike {
  code?: string;
  message: string;
  details?: string | null;
  hint?: string | null;
}

export interface ActionFailure {
  ok: false;
  error: string;
  fieldErrors?: Record<string, string>;
}

export function describeDbError(error: DbErrorLike, subject = "this item"): ActionFailure {
  const haystack = `${error.message} ${error.details ?? ""}`.toLowerCase();

  switch (error.code) {
    case "42501":
      return { ok: false, error: "Your session no longer has administrator access. Sign in again." };
    case "23505":
      if (haystack.includes("slug")) {
        return { ok: false, error: "That web address name is already taken.", fieldErrors: { slug: "Already used — pick another" } };
      }
      if (haystack.includes("sku")) {
        return { ok: false, error: "Two sizes share the same SKU.", fieldErrors: { variants: "SKUs must be unique" } };
      }
      return { ok: false, error: `Something with the same name already exists for ${subject}.` };
    case "23503":
      return { ok: false, error: "A linked category or collection no longer exists. Reload the page and try again." };
    case "23514":
    case "22003":
    case "22P02":
      return { ok: false, error: "One of the values is outside the allowed range. Check prices, sizes and links." };
    case "PGRST301":
    case "PGRST303":
      return { ok: false, error: "Your session expired. Sign in again." };
    default:
      return { ok: false, error: `Could not save ${subject}. ${error.message}`.trim() };
  }
}

// ---------------------------------------------------------------------------
// Print production
// ---------------------------------------------------------------------------

export const PRINT_MIGRATION_NOTICE =
  "Print production needs a one-time database update that has not been applied yet. Ask the site owner to run `npm run db:push`, then reload this page.";

/** True when the print-production tables do not exist in the connected database (migration not applied yet). */
export function isMissingPrintTables(error: DbErrorLike | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "PGRST205" || error.code === "42P01" || error.code === "PGRST202") return true;
  const text = `${error.message} ${error.details ?? ""}`.toLowerCase();
  return /could not find the (table|function)/.test(text) && /(product_artwork_versions|print_jobs|print_job_lines|print_job_files|print_settings|admin_approve_artwork_version|admin_create_print_job)/.test(text);
}

/**
 * Print-production database errors. The messages raised by our own functions and triggers were written for
 * administrators, so they are shown as they are; anything else falls back to a generic sentence.
 */
export function describePrintError(error: DbErrorLike, subject = "this item"): ActionFailure {
  if (isMissingPrintTables(error)) return { ok: false, error: PRINT_MIGRATION_NOTICE };
  const haystack = `${error.message} ${error.details ?? ""}`.toLowerCase();
  switch (error.code) {
    case "42501":
      return { ok: false, error: "Your session no longer has administrator access. Sign in again." };
    case "22023":
    case "P0002":
      return { ok: false, error: error.message };
    case "23514":
      // our own guards say what is wrong; a plain CHECK violation does not
      return /cannot be changed|stays pinned|cannot change|own folder|mockup/i.test(error.message)
        ? { ok: false, error: error.message }
        : { ok: false, error: "One of the values is outside the allowed range." };
    case "23505":
      if (haystack.includes("reference")) return { ok: false, error: "A print job with that reference already exists.", fieldErrors: { reference: "Already used: pick another reference" } };
      if (haystack.includes("one_approved")) return { ok: false, error: "Another version of this product was approved at the same moment. Reload and try again." };
      return { ok: false, error: `Something with the same name already exists for ${subject}.` };
    case "23503":
      return { ok: false, error: "This is still used by a print job, so it cannot be removed. Print jobs keep the exact artwork version they were made with." };
    case "PGRST301":
    case "PGRST303":
      return { ok: false, error: "Your session expired. Sign in again." };
    default:
      return { ok: false, error: `Could not save ${subject}. ${error.message}`.trim() };
  }
}
