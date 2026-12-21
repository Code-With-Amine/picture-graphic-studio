import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JobWorkbench } from "@/components/admin/production/jobs/JobWorkbench";
import { Notice, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getPrintJob } from "@/lib/print/queries";

export const metadata: Metadata = { title: "Print job" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = PageProps<"/admin/print-jobs/[id]">;

export default function PrintJobPage({ params }: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Job params={params} />
    </Suspense>
  );
}

async function Job({ params }: Pick<Props, "params">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const result = await getPrintJob(id);
  if (!result.available) {
    return (
      <>
        <PageHeader title="Print job" />
        <Notice tone="warn">{result.reason}</Notice>
      </>
    );
  }
  if ("notFound" in result && result.notFound) notFound();
  const { job, lines, files, settings } = result as Extract<typeof result, { job: unknown }>;
  const copies = lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <>
      <PageHeader
        title={job.reference}
        subtitle={`${lines.length} item${lines.length === 1 ? "" : "s"} · ${copies} ${copies === 1 ? "copy" : "copies"} · ${job.sheet_choice === "auto" ? "sheet size chosen automatically" : `${job.sheet_choice} sheets`}${job.note ? ` · ${job.note}` : ""}`}
        actions={<Link href="/admin/print-jobs" className="text-sm font-semibold underline underline-offset-2">All print jobs</Link>}
      />
      <JobWorkbench job={job} lines={lines} files={files} settings={settings} />
    </>
  );
}
