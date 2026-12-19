import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, Notice, PageHeader, PanelSkeleton, StatCard, StatusBadge } from "@/components/admin/ui";
import { ButtonLink } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
import { adminDashboard } from "@/lib/admin/queries";
import { formatMAD } from "@/lib/money";
import { formatWhatsappNumber } from "@/lib/whatsapp";

export const metadata: Metadata = { title: "Dashboard" };

function Step({ done, title, children, href, cta }: { done: boolean; title: string; children: React.ReactNode; href?: string; cta?: string }) {
  return (
    <li className="flex gap-4 py-4">
      <span
        className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? "bg-gold text-ink" : "border-2 border-paper-line text-transparent"}`}
        aria-hidden="true"
      >
        <CheckIcon size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {title} <span className="sr-only">{done ? "(done)" : "(to do)"}</span>
        </p>
        <p className="mt-0.5 text-sm leading-relaxed text-ink-muted">{children}</p>
      </div>
      {!done && href && cta && (
        <Link href={href} className="h-fit shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-ink-soft">
          {cta}
        </Link>
      )}
    </li>
  );
}

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Everything here is live data from your Supabase database."
        actions={
          <ButtonLink href="/admin/products/new" size="md">
            Add a product
          </ButtonLink>
        }
      />
      <Suspense fallback={<PanelSkeleton />}>
        <DashboardContent />
      </Suspense>
    </>
  );
}

async function DashboardContent() {
  const d = await adminDashboard();
  const whatsappOk = !!d.settings?.whatsapp_number;

  return (
    <>
      {d.signupsOpen === true && (
        <div className="mb-6">
          <Notice tone="warn">
            <strong>Public sign-ups are switched on for your Supabase project.</strong> Strangers can&apos;t become administrators (only the first claim can, and
            you&apos;ve made it), but there&apos;s no reason to allow them. In the Supabase dashboard open <em>Authentication → Sign In / Providers</em> and turn off{" "}
            <em>Allow new users to sign up</em>.
          </Notice>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Products" value={d.products.total} hint={`${d.products.published} published · ${d.products.drafts} drafts`} />
        <StatCard label="Featured" value={d.products.featured} hint="Shown on the home page" />
        <StatCard label="Categories" value={d.categories} />
        <StatCard label="Collections" value={d.collections} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card title="Get your shop ready" description="Tick these off and your shop is ready for customers.">
          <ul className="divide-y divide-paper-line">
            <Step done={whatsappOk} title="Add your WhatsApp number" href="/admin/settings" cta="Open settings">
              {whatsappOk
                ? `Orders go to ${formatWhatsappNumber(d.settings!.whatsapp_number!)}.`
                : "Customers can't send their cart until you add the number orders should go to."}
            </Step>
            <Step done={d.categories > 0} title="Create a category" href="/admin/categories" cta="Add category">
              Categories (for example “Nature” or “Typography”) help customers filter the shop.
            </Step>
            <Step done={d.products.total > 0} title="Upload your first product" href="/admin/products/new" cta="Add product">
              Photos, sizes, materials and prices in MAD.
            </Step>
            <Step done={d.products.published > 0} title="Publish a product" href="/admin/products" cta="Open products">
              Drafts are invisible to customers until you publish them.
            </Step>
            <Step done={d.signupsOpen === false} title="Turn off public sign-ups" href="https://supabase.com/dashboard/project/_/auth/providers" cta="Open Supabase">
              {d.signupsOpen === null ? "We couldn't check this setting automatically." : "Your project doesn't accept new sign-ups."}
            </Step>
          </ul>
        </Card>

        <Card title="Recently edited" description="Your five latest changes.">
          {d.recent.length === 0 ? (
            <p className="text-sm text-ink-muted">Nothing yet — add your first product.</p>
          ) : (
            <ul className="divide-y divide-paper-line">
              {d.recent.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/admin/products/${p.id}`} className="block truncate font-semibold hover:underline">
                      {p.name}
                    </Link>
                    <p className="text-xs text-ink-muted">
                      {p.variantCount > 0 ? `From ${formatMAD(p.priceFromCents)}` : "No sizes yet"}
                    </p>
                  </div>
                  <StatusBadge tone={p.isPublished && !p.isCustomTemplate ? "live" : "draft"}>{!p.isPublished ? "Draft" : p.isCustomTemplate ? "Template" : "Live"}</StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
