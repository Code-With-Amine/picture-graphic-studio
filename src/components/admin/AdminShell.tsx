import Link from "next/link";
import { Suspense } from "react";
import { ExternalIcon } from "@/components/ui/icons";
import { LogoMark } from "@/components/shop/Logo";
import { AdminAccount } from "./AdminAccount";
import { AdminNav, AdminNavFallback } from "./AdminNav";

/**
 * Frame for every page behind the administrator gate. Everything in it can be
 * shown immediately; only the parts that need the session (the nav highlight and
 * "Signed in as …") wait behind their own <Suspense>, so the sidebar and the page
 * header are on screen as soon as you click a link.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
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

          <Suspense fallback={<AdminNavFallback />}>
            <AdminNav />
          </Suspense>

          <div className="mt-auto hidden space-y-3 lg:block">
            <Link
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-ink-soft hover:bg-ink/6"
            >
              View the shop <ExternalIcon size={16} />
            </Link>
            <Suspense fallback={<div className="skeleton h-28 rounded-2xl" aria-hidden="true" />}>
              <AdminAccount variant="card" />
            </Suspense>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 sm:py-10">{children}</div>
        <div className="border-t border-paper-line px-4 py-4 sm:px-8 lg:hidden">
          <Suspense fallback={<div className="skeleton h-16 rounded-xl" aria-hidden="true" />}>
            <AdminAccount variant="line" />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
