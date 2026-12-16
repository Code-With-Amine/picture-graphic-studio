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
