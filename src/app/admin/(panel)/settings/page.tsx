import type { Metadata } from "next";
import { Suspense } from "react";
import { Notice, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { adminGetSettings } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" subtitle="WhatsApp ordering, branding and the words on your home page." />
      <Suspense fallback={<PanelSkeleton />}>
        <Settings />
      </Suspense>
    </>
  );
}

async function Settings() {
  const settings = await adminGetSettings();
  return settings ? (
    <SettingsForm settings={settings} />
  ) : (
    <Notice tone="error">The settings row is missing from the database. Re-run the migrations with <code className="font-mono">npm run db:push</code>.</Notice>
  );
}
