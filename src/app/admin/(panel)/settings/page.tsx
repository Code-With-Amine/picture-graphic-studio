import type { Metadata } from "next";
import { Notice, PageHeader } from "@/components/admin/ui";
import { SettingsForm } from "@/components/admin/SettingsForm";
import { adminGetSettings } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const settings = await adminGetSettings();
  return (
    <>
      <PageHeader title="Settings" subtitle="WhatsApp ordering, branding and the words on your home page." />
      {settings ? (
        <SettingsForm settings={settings} />
      ) : (
        <Notice tone="error">The settings row is missing from the database. Re-run the migrations with <code className="font-mono">npm run db:push</code>.</Notice>
      )}
    </>
  );
}
