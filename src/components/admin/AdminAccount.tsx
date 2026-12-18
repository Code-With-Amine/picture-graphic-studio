import { requireAdmin } from "@/lib/admin/auth";
import { SignOutButton } from "./AuthForms";

/**
 * "Signed in as …" with the sign-out button. It needs the session, so it renders
 * behind <Suspense> and the rest of the admin frame never waits for it. It is
 * also one more administrator check: anyone who isn't the administrator is
 * redirected the moment it resolves (pages and queries check as well).
 */
export async function AdminAccount({ variant }: { variant: "card" | "line" }) {
  const { user } = await requireAdmin();
  const email = user.email ?? "administrator";

  if (variant === "line") {
    return (
      <>
        <p className="mb-2 truncate text-xs text-ink-muted">Signed in as {email}</p>
        <SignOutButton />
      </>
    );
  }

  return (
    <div className="rounded-2xl bg-paper p-3">
      <p className="truncate text-xs text-ink-muted">Signed in as</p>
      <p className="truncate text-sm font-semibold" title={email}>
        {email}
      </p>
      <div className="mt-3">
        <SignOutButton />
      </div>
    </div>
  );
}
