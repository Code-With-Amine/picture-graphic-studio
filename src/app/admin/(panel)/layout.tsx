import { Suspense } from "react";
import { AdminShell, AdminShellSkeleton } from "@/components/admin/AdminShell";
import { requireAdmin } from "@/lib/admin/auth";

/**
 * Everything under /admin except the sign-in and setup pages. The check runs on
 * the server for every request; a visitor who is not the administrator is
 * redirected before any admin UI or data is produced. (Pages and Server Actions
 * repeat the check — a layout alone is not a security boundary.)
 */
async function Gate({ children }: { children: React.ReactNode }) {
  const { user } = await requireAdmin();
  return <AdminShell email={user.email ?? "administrator"}>{children}</AdminShell>;
}

export default function PanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<AdminShellSkeleton />}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
