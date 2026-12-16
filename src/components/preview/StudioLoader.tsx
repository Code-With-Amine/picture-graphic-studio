"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

export function StudioSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_25rem]" aria-busy="true" aria-live="polite">
      <div className="flex min-h-[26rem] animate-pulse flex-col items-center justify-center rounded-3xl border-2 border-dashed border-paper-line bg-paper-white px-6 text-center">
        <div className="size-16 rounded-full bg-paper-deep" />
        <p className="mt-5 text-sm font-semibold text-ink-muted">Opening the studio…</p>
      </div>
      <div className="hidden h-[26rem] animate-pulse rounded-3xl bg-paper-white ring-1 ring-ink/5 lg:block" />
    </div>
  );
}

// The studio uses canvas and pointer APIs, so it only ever runs in the browser.
const PreviewStudio = dynamic(() => import("./PreviewStudio"), { ssr: false, loading: () => <StudioSkeleton /> });

export function StudioLoader(props: ComponentProps<typeof PreviewStudio>) {
  return <PreviewStudio {...props} />;
}
