import type { Metadata } from "next";
import { Suspense } from "react";
import { CreatorStudio } from "@/components/creator/CreatorStudio";
import { getCustomTemplate } from "@/lib/data/catalog";

export const metadata: Metadata = {
  title: "Creator Studio",
  description:
    "Turn a rough, pixelated or low-resolution picture into clean vector art — right in your browser — then download it as SVG, PDF, PNG or JPEG, or order it as a personalised poster or sticker.",
  alternates: { canonical: "/create" },
};

export default function CreatePage() {
  return (
    <Suspense fallback={<StudioSkeleton />}>
      <Studio />
    </Suspense>
  );
}

async function Studio() {
  const [poster, sticker] = await Promise.all([getCustomTemplate("poster"), getCustomTemplate("sticker")]);
  return <CreatorStudio templates={{ poster, sticker }} />;
}

function StudioSkeleton() {
  return (
    <div className="cs flex h-dvh w-full flex-col" aria-busy="true" aria-label="Loading the Creator Studio">
      <div className="h-14 shrink-0 border-b border-cs-line bg-cs-surface/70" />
      <div className="flex flex-1 items-center justify-center">
        <span className="cs-spinner text-cs-violet" />
      </div>
    </div>
  );
}
