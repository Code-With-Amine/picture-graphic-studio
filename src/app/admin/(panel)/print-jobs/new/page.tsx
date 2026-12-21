import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewJobForm } from "@/components/admin/production/jobs/NewJobForm";
import { Notice, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getPrintSettingsRow, listJobProducts } from "@/lib/print/queries";

export const metadata: Metadata = { title: "New print job" };

export default function NewPrintJobPage() {
  return (
    <>
      <PageHeader title="New print job" subtitle="Name the order and list what was bought. The files are built on the next page." actions={<Link href="/admin/print-jobs" className="text-sm font-semibold underline underline-offset-2">All print jobs</Link>} />
      <Suspense fallback={<PanelSkeleton />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  await requireAdmin();
  const [products, settings] = await Promise.all([listJobProducts(), getPrintSettingsRow()]);
  if (!products.available) return <Notice tone="warn">{products.reason}</Notice>;
  return <NewJobForm products={products.products} defaultSheet={settings.available ? settings.settings.defaultSheet : "auto"} />;
}
