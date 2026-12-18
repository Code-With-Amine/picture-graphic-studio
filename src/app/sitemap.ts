import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/env";
import { listSitemapEntries } from "@/lib/data/catalog";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = getSiteUrl();
  const { products, collections } = await listSitemapEntries();

  return [
    { url: `${site}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${site}/products`, changeFrequency: "daily", priority: 0.9 },
    { url: `${site}/collections`, changeFrequency: "weekly", priority: 0.7 },
    ...collections.map((c) => ({ url: `${site}/collections/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...products.map((p) => ({
      url: `${site}/products/${p.slug}`,
      lastModified: new Date(p.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
