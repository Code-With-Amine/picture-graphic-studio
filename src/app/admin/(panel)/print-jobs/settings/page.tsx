import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PrintSettingsForm } from "@/components/admin/production/jobs/PrintSettingsForm";
import { Notice, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getPrintSettingsRow } from "@/lib/print/queries";

export const metadata: Metadata = { title: "Print settings" };

export default function PrintSettingsPage() {
  return (
    <>
      <PageHeader title="Print settings" subtitle="Sheet sizes, spacing and the cut-line convention your printing supplier expects." actions={<Link href="/admin/print-jobs" className="text-sm font-semibold underline underline-offset-2">All print jobs</Link>} />
      <Suspense fallback={<PanelSkeleton />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  await requireAdmin();
  const result = await getPrintSettingsRow();
  if (!result.available) return <Notice tone="warn">{result.reason}</Notice>;
  return <PrintSettingsForm initial={result.settings} />;
}
