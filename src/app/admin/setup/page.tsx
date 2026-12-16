import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ClaimForm, SignOutButton } from "@/components/admin/AuthForms";
import { Logo } from "@/components/shop/Logo";
import { getAdminContext, getSetupStatus } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Set up your shop" };

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        <Link href="/" className="mb-8 flex justify-center" aria-label="StreamSphere — back to the shop">
          <Logo />
        </Link>
        <div className="rounded-3xl bg-paper-white p-8 shadow-card ring-1 ring-ink/5">{children}</div>
      </div>
    </main>
  );
}

async function SetupContent() {
  const { user, isAdmin, supabase } = await getAdminContext();
  if (!user) redirect("/admin/login?next=/admin/setup");
  if (isAdmin) redirect("/admin");

  const status = await getSetupStatus(supabase);

  if (!status) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">The database isn&apos;t ready yet</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          The shop&apos;s database tables haven&apos;t been created. Run <code className="font-mono">npm run db:push</code> in the project folder (after{" "}
          <code className="font-mono">npx supabase login</code>), then reload this page.
        </p>
        <div className="mt-6">
          <SignOutButton />
        </div>
      </Card>
    );
  }

  if (status.hasAdmin) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">This shop already has an administrator</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          You&apos;re signed in as <strong className="text-ink">{user.email}</strong>, which isn&apos;t that administrator. Sign out and use the owner&apos;s account.
        </p>
        <div className="mt-6">
          <SignOutButton />
        </div>
      </Card>
    );
  }

  if (!status.armed) {
    return (
      <Card>
        <h1 className="font-display text-2xl font-extrabold tracking-tight">One more step on your computer</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
          To make sure only the real owner can claim this shop, setup needs a one-time code that only someone with access to the project can create. In the
          project folder run:
        </p>
        <pre className="mt-4 overflow-x-auto rounded-xl bg-ink p-4 font-mono text-sm text-gold">npm run admin:arm</pre>
        <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">It prints your code once. Come back to this page, reload it and enter the code.</p>
        <div className="mt-6">
          <SignOutButton />
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Claim your shop</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
        You&apos;re signed in as <strong className="text-ink">{user.email}</strong>. Enter the one-time setup code from <code className="font-mono">npm run admin:arm</code> to
        become the administrator. The code stops working the moment it&apos;s used.
      </p>
      <div className="mt-7">
        <ClaimForm />
      </div>
      <div className="mt-6 flex justify-end">
        <SignOutButton variant="ghost">Use another account</SignOutButton>
      </div>
    </Card>
  );
}

export default function AdminSetupPage() {
  return (
    <Suspense fallback={<Card><div className="skeleton h-64 rounded-2xl" /></Card>}>
      <SetupContent />
    </Suspense>
  );
}
