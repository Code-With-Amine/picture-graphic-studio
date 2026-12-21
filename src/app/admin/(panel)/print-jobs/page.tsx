import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card, Notice, PageHeader, PanelSkeleton, StatusBadge } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin/auth";
import { listPrintJobs } from "@/lib/print/queries";

export const metadata: Metadata = { title: "Print jobs" };

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const tone = (s: string) => (s === "ready" || s === "printed" ? "live" : s === "cancelled" ? "warn" : "draft");

export default function PrintJobsPage() {
  return (
    <>
      <PageHeader
        title="Print jobs"
        subtitle="Turn an order into print-ready sticker sheets and poster PDFs, laid out at their real size with the cut lines on their own layer."
        actions={
          <>
            <Link href="/admin/print-jobs/settings" className={buttonClass({ variant: "outline", size: "md" })}>Print settings</Link>
            <Link href="/admin/print-jobs/new" className={buttonClass({ variant: "primary", size: "md" })}>New print job</Link>
          </>
        }
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Jobs />
      </Suspense>
    </>
  );
}

async function Jobs() {
  await requireAdmin();
  const result = await listPrintJobs();
  if (!result.available) return <Notice tone="warn">{result.reason}</Notice>;
  if (!result.jobs.length) {
    return (
      <Card>
        <p className="text-sm leading-relaxed text-ink-muted">
          No print jobs yet. When an order arrives, create a job from it: paste the customer&rsquo;s message or add the items by hand, then build the files and check them before they go to the printer.
        </p>
      </Card>
    );
  }
  return (
    <div className="overflow-x-auto rounded-3xl bg-paper-white ring-1 ring-ink/5">
      <table className="w-full min-w-[40rem] text-left text-sm">
        <thead className="text-xs text-ink-muted">
          <tr><th className="px-5 py-3">Order</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Items</th><th className="px-5 py-3">Sheets</th><th className="px-5 py-3">Files</th><th className="px-5 py-3">Created</th></tr>
        </thead>
        <tbody>
          {result.jobs.map((j) => (
            <tr key={j.id} className="border-t border-paper-line">
              <td className="px-5 py-3"><Link href={`/admin/print-jobs/${j.id}`} className="font-semibold underline-offset-2 hover:underline">{j.reference}</Link></td>
              <td className="px-5 py-3"><StatusBadge tone={tone(j.status)}>{j.status}</StatusBadge></td>
              <td className="px-5 py-3">{j.lines} · {j.copies} copies{j.unresolved > 0 && <span className="ml-2 font-semibold text-blush-deep">{j.unresolved} need attention</span>}</td>
              <td className="px-5 py-3">{j.sheetChoice === "auto" ? "Automatic" : j.sheetChoice}</td>
              <td className="px-5 py-3">{j.files === 0 ? <span className="text-ink-muted">not built</span> : j.filesValid ? `${j.files} · checked ✓` : <span className="font-semibold text-blush-deep">{j.files} · failed checks</span>}</td>
              <td className="px-5 py-3 text-ink-muted">{when.format(new Date(j.createdAt))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
