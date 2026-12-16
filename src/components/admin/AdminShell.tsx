import Link from "next/link";
import { ExternalIcon } from "@/components/ui/icons";
import { LogoMark } from "@/components/shop/Logo";
import { SignOutButton } from "./AuthForms";
import { AdminNav } from "./AdminNav";

/** Frame for every page behind the administrator gate. */
export function AdminShell({ email, children }: { email: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="border-b border-paper-line bg-paper-white lg:sticky lg:top-0 lg:h-dvh lg:border-b-0 lg:border-r">
        <div className="flex h-full flex-col gap-4 p-4 lg:p-5">
          <div className="flex items-center justify-between gap-3">
            <Link href="/admin" className="flex items-center gap-2.5">
              <LogoMark size={32} />
              <span className="font-display text-base font-extrabold leading-tight tracking-tight">
                StreamSphere
                <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Admin</span>
              </span>
            </Link>
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-ink-muted hover:bg-ink/6 hover:text-ink lg:hidden"
            >
              View shop <ExternalIcon size={14} />
            </Link>
          </div>

          <AdminNav />

          <div className="mt-auto hidden space-y-3 lg:block">
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-ink-soft hover:bg-ink/6"
            >
              View the shop <ExternalIcon size={16} />
            </Link>
            <div className="rounded-2xl bg-paper p-3">
              <p className="truncate text-xs text-ink-muted" title={email}>
                Signed in as
              </p>
              <p className="truncate text-sm font-semibold" title={email}>
                {email}
              </p>
              <div className="mt-3">
                <SignOutButton />
              </div>
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 sm:py-10">{children}</div>
        <div className="border-t border-paper-line px-4 py-4 sm:px-8 lg:hidden">
          <p className="mb-2 truncate text-xs text-ink-muted">Signed in as {email}</p>
          <SignOutButton />
        </div>
      </div>
    </div>
  );
}

export function AdminShellSkeleton() {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_1fr]" aria-hidden="true">
      <div className="hidden border-r border-paper-line bg-paper-white lg:block" />
      <div className="p-8">
        <div className="skeleton h-10 w-64 rounded" />
        <div className="skeleton mt-8 h-64 rounded-3xl" />
      </div>
    </div>
  );
}
