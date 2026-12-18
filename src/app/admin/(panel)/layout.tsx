import { AdminShell } from "@/components/admin/AdminShell";

/**
 * The frame around every admin page except sign-in and setup. It always renders
 * its children and never waits for the database: each page streams its own
 * content behind a <Suspense> boundary, and the administrator check happens
 * where the data is read. Every page's queries, every Server Action and the
 * "Signed in as" block call requireAdmin() themselves — a layout alone is not a
 * security boundary — and Row Level Security enforces it again in Postgres.
 */
export default function PanelLayout({ children }: LayoutProps<"/admin">) {
  return <AdminShell>{children}</AdminShell>;
}
