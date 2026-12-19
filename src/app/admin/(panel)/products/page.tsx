import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { deleteProduct, setFeatured, setPublished } from "@/app/admin/_actions/products";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { Notice, PageHeader, PanelSkeleton, StatusBadge } from "@/components/admin/ui";
import { Pagination } from "@/components/shop/Pagination";
import { ButtonLink } from "@/components/ui/button";
import { ImageIcon } from "@/components/ui/icons";
import { ADMIN_PAGE_SIZE, adminListProducts, type AdminProductRow } from "@/lib/admin/queries";
import { formatMAD } from "@/lib/money";

export const metadata: Metadata = { title: "Products" };

type Status = "all" | "published" | "draft";
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function href(q: string, status: Status, page = 1) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status !== "all") params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const s = params.toString();
  return s ? `/admin/products?${s}` : "/admin/products";
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Row({ p }: { p: AdminProductRow }) {
  const warn = p.isPublished && p.activeVariantCount === 0;
  const actionBtn = "rounded-full px-3 py-1.5 text-xs font-semibold transition hover:bg-ink/6";
  return (
    <tr className="border-t border-paper-line align-middle">
      <td className="py-3 pl-4 pr-3">
        <div className="flex items-center gap-3">
          <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-paper-deep ring-1 ring-ink/5">
            {p.imageUrl ? (
              <Image src={p.imageUrl} alt="" fill sizes="56px" quality={60} className="object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center text-ink/30">
                <ImageIcon size={22} />
              </span>
            )}
          </div>
          <div className="min-w-0">
            <Link href={`/admin/products/${p.id}`} className="block max-w-56 truncate font-semibold hover:underline">
              {p.name}
            </Link>
            <p className="max-w-56 truncate text-xs text-ink-muted">/{p.slug}</p>
          </div>
        </div>
      </td>
      <td className="px-3 text-sm capitalize">{p.productType}</td>
      <td className="px-3 text-sm text-ink-muted">{p.categoryName ?? "—"}</td>
      <td className="px-3 text-sm tabular-nums">
        {p.variantCount > 0 ? formatMAD(p.priceFromCents) : <span className="text-ink-muted">—</span>}
        <p className="text-xs text-ink-muted">
          {p.activeVariantCount}/{p.variantCount} sizes
        </p>
      </td>
      <td className="px-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge tone={p.isPublished ? "live" : "draft"}>{p.isPublished ? "Published" : "Draft"}</StatusBadge>
          {/* Templates feed "Create your own artwork" and are never listed in the shop, even when published. */}
          {p.isCustomTemplate && <StatusBadge tone="draft">Template · not in shop</StatusBadge>}
          {p.isFeatured && <StatusBadge tone="live">Featured</StatusBadge>}
          {warn && <StatusBadge tone="warn">No active size</StatusBadge>}
        </div>
      </td>
      <td className="whitespace-nowrap px-3 text-xs text-ink-muted">{dateFormat.format(new Date(p.updatedAt))}</td>
      <td className="py-3 pl-3 pr-4">
        <div className="flex flex-wrap items-center justify-end gap-0.5">
          <Link href={`/admin/products/${p.id}`} className={actionBtn}>
            Edit
          </Link>
          {p.isPublished && !p.isCustomTemplate && (
            <Link href={`/products/${p.slug}`} target="_blank" rel="noopener noreferrer" className={actionBtn}>
              View
            </Link>
          )}
          <form action={setPublished}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="publish" value={String(!p.isPublished)} />
            <button type="submit" className={actionBtn}>
              {p.isPublished ? "Unpublish" : "Publish"}
            </button>
          </form>
          <form action={setFeatured}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="feature" value={String(!p.isFeatured)} />
            <button type="submit" className={actionBtn}>
              {p.isFeatured ? "Unfeature" : "Feature"}
            </button>
          </form>
          <form action={deleteProduct}>
            <input type="hidden" name="id" value={p.id} />
            <ConfirmButton
              message={`Delete “${p.name}” for good? Its photos, sizes and print files will be removed and this can't be undone.`}
              className={`${actionBtn} text-blush-deep`}
            >
              Delete
            </ConfirmButton>
          </form>
        </div>
      </td>
    </tr>
  );
}

export default function AdminProductsPage({ searchParams }: PageProps<"/admin/products">) {
  return (
    <>
      <PageHeader
        title="Products"
        subtitle="Posters and stickers. Drafts are only visible here until you publish them."
        actions={<ButtonLink href="/admin/products/new">Add a product</ButtonLink>}
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Products searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Products({ searchParams }: Pick<PageProps<"/admin/products">, "searchParams">) {
  const sp = await searchParams;
  const q = (first(sp.q) ?? "").slice(0, 60);
  const statusParam = first(sp.status);
  const status: Status = statusParam === "published" || statusParam === "draft" ? statusParam : "all";
  const page = Math.max(1, Number.parseInt(first(sp.page) ?? "1", 10) || 1);
  const notice = first(sp.notice);

  const { rows, total } = await adminListProducts({ q, status, page });
  const pageCount = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));

  const tab = (value: Status, label: string) => (
    <Link
      href={href(q, value)}
      aria-current={status === value ? "page" : undefined}
      className={`rounded-full px-4 py-2 text-sm font-semibold transition ${status === value ? "bg-ink text-paper" : "hover:bg-ink/6"}`}
    >
      {label}
    </Link>
  );

  return (
    <>
      {notice && (
        <div className="mb-6">
          <Notice>{notice}</Notice>
        </div>
      )}

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by status" className="flex gap-1">
          {tab("all", "All")}
          {tab("published", "Published")}
          {tab("draft", "Drafts")}
        </nav>
        <form action="/admin/products" role="search" className="flex gap-2">
          {status !== "all" && <input type="hidden" name="status" value={status} />}
          <label htmlFor="admin-q" className="sr-only">
            Search products
          </label>
          <input
            id="admin-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Search by name"
            className="h-10 w-56 rounded-full border border-paper-line bg-paper-white px-4 text-sm outline-none focus:border-ink"
          />
          <button type="submit" className="h-10 rounded-full bg-ink px-5 text-sm font-semibold text-paper hover:bg-ink-soft">
            Search
          </button>
        </form>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-paper-line bg-paper-white/60 px-6 py-16 text-center">
          <p className="font-display text-xl font-bold">{q || status !== "all" ? "No products match" : "No products yet"}</p>
          <p className="mt-2 text-sm text-ink-muted">
            {q || status !== "all" ? "Try another search or filter." : "Add your first poster or sticker to start selling."}
          </p>
          {!q && status === "all" && (
            <div className="mt-6">
              <ButtonLink href="/admin/products/new">Add your first product</ButtonLink>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-3xl bg-paper-white ring-1 ring-ink/5">
          <table className="w-full min-w-[56rem] text-left">
            <caption className="sr-only">Products</caption>
            <thead>
              <tr className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-muted">
                <th scope="col" className="py-3.5 pl-4 pr-3">
                  Product
                </th>
                <th scope="col" className="px-3">
                  Type
                </th>
                <th scope="col" className="px-3">
                  Category
                </th>
                <th scope="col" className="px-3">
                  From
                </th>
                <th scope="col" className="px-3">
                  Status
                </th>
                <th scope="col" className="px-3">
                  Updated
                </th>
                <th scope="col" className="py-3.5 pl-3 pr-4 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <Row key={p.id} p={p} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} pageCount={pageCount} hrefFor={(n) => href(q, status, n)} />
    </>
  );
}
