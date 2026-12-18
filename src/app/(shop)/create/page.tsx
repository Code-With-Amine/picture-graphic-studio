import type { Metadata } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Suspense } from "react";
import { CreateWorkspace } from "@/components/create/CreateWorkspace";
import { getCustomTemplate } from "@/lib/data/catalog";

export const metadata: Metadata = {
  title: "Create your own artwork",
  description:
    "Turn a rough, pixelated or low-resolution picture into a clean vector graphic — right in your browser — then download it as SVG, PDF, PNG or JPEG, or order it as a personalised poster or sticker.",
  alternates: { canonical: "/create" },
};

const steps = [
  { title: "Add a picture", text: "Drop in a photo, a screenshot or a rough sketch. It's processed on your device." },
  { title: "Shape the look", text: "Choose the frame and colours, and compare before and after with the slider." },
  { title: "Keep it or print it", text: "Download SVG, PDF, PNG or JPEG — or request it as a personalised poster or sticker." },
];

export default function CreatePage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <header className="mb-8 max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold-deep">Create your own artwork</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">Turn any picture into clean vector art</h1>
        <p className="mt-3 text-lg leading-relaxed text-ink-muted text-pretty">
          Rough, pixelated or low-resolution images become crisp vector graphics that keep the subject, the composition and the colours. Everything happens in your browser — nothing is
          uploaded unless you choose to share it with your order.
        </p>
        <ol className="mt-6 grid gap-3 sm:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.title} className="rounded-2xl bg-paper-white p-4 ring-1 ring-ink/5">
              <span className="flex size-7 items-center justify-center rounded-full bg-gold text-sm font-bold text-ink" aria-hidden="true">
                {i + 1}
              </span>
              <p className="mt-3 font-display text-base font-bold">{s.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </header>

      {/* The studio is a dark tool with its own font; Geist is loaded for this page only. */}
      <div className={`${GeistSans.variable} ${GeistMono.variable}`}>
        <Suspense fallback={<WorkspaceSkeleton />}>
          <Workspace />
        </Suspense>
      </div>
    </div>
  );
}

async function Workspace() {
  const [poster, sticker] = await Promise.all([getCustomTemplate("poster"), getCustomTemplate("sticker")]);
  return <CreateWorkspace templates={{ poster, sticker }} />;
}

function WorkspaceSkeleton() {
  return <div className="skeleton h-[34rem] rounded-3xl" aria-hidden="true" />;
}
