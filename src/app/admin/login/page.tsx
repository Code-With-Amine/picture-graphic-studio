import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LoginForm, SignOutButton } from "@/components/admin/AuthForms";
import { Logo } from "@/components/shop/Logo";
import { getAdminContext, getSetupStatus, safeAdminPath } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Sign in" };

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-8 flex justify-center" aria-label="StreamSphere — back to the shop">
          <Logo />
        </Link>
        <div className="rounded-3xl bg-paper-white p-8 shadow-card ring-1 ring-ink/5">{children}</div>
        <p className="mt-6 text-center text-sm text-ink-muted">
          <Link href="/" className="underline underline-offset-4 hover:text-ink">
            Back to the shop
          </Link>
        </p>
      </div>
    </main>
  );
}

async function LoginContent({ searchParams }: { searchParams: PageProps<"/admin/login">["searchParams"] }) {
  const params = await searchParams;
  const next = safeAdminPath(params.next, "");
  const { user, isAdmin, supabase } = await getAdminContext();

  if (user && isAdmin) redirect(next || "/admin");

  // Signed in, but not the administrator.
  if (user) {
    const status = await getSetupStatus(supabase);
    return (
      <Card>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">This account isn&apos;t an administrator</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          You&apos;re signed in as <strong className="text-ink">{user.email}</strong>, which doesn&apos;t have access to the admin area.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {status && !status.hasAdmin && (
            <Link href="/admin/setup" className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper hover:bg-ink-soft">
              Set up this shop
            </Link>
          )}
          <SignOutButton>Sign out and use another account</SignOutButton>
        </div>
      </Card>
    );
  }

  const status = await getSetupStatus(supabase);
  return (
    <Card>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Admin sign in</h1>
      <p className="mt-2 text-[15px] text-ink-muted">For the shop owner. Customers never need an account.</p>
      <div className="mt-7">
        <LoginForm next={next || undefined} />
      </div>
      {status && !status.hasAdmin && (
        <div className="mt-7 rounded-2xl bg-gold/25 p-4 text-sm leading-relaxed">
          <p className="font-semibold">First time here?</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>
              In your Supabase dashboard open <em>Authentication → Users → Add user</em> and create your own user (tick <em>Auto Confirm User</em>).
            </li>
            <li>Sign in here with that email and password.</li>
            <li>Enter the one-time setup code from <code className="font-mono">npm run admin:arm</code> to become the administrator.</li>
          </ol>
        </div>
      )}
    </Card>
  );
}

export default function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  return (
    <Suspense fallback={<Card><div className="skeleton h-72 rounded-2xl" /></Card>}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
