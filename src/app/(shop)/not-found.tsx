import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
      <p className="font-display text-7xl font-extrabold tracking-tight text-gold">404</p>
      <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight">We can&apos;t find that page</h1>
      <p className="mt-3 max-w-md text-ink-muted">The link may be old, or the piece you&apos;re looking for is no longer available.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/products">Browse the shop</ButtonLink>
        <ButtonLink href="/" variant="outline">
          Back to home
        </ButtonLink>
      </div>
    </div>
  );
}
