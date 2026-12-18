"use client";

import { useActionState } from "react";
import { claimAdmin, signIn, signOut, type FormState } from "@/app/admin/_actions/auth";
import { Button } from "@/components/ui/button";

const input =
  "h-12 w-full rounded-xl border border-paper-line bg-paper-white px-4 text-[15px] outline-none transition placeholder:text-ink-muted/60 focus:border-ink";

const initial: FormState = {};

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState(signIn, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor="email" className="text-sm font-semibold">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required autoFocus className={`${input} mt-1.5`} />
      </div>
      <div>
        <label htmlFor="password" className="text-sm font-semibold">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={`${input} mt-1.5`} />
      </div>
      {state.error && (
        <p role="alert" className="rounded-xl bg-blush/25 px-4 py-3 text-sm font-medium">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

export function ClaimForm() {
  const [state, action, pending] = useActionState(claimAdmin, initial);
  return (
    <form action={action} className="space-y-4" noValidate>
      <div>
        <label htmlFor="code" className="text-sm font-semibold">
          One-time setup code
        </label>
        <input
          id="code"
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
          className={`${input} mt-1.5 font-mono tracking-wider`}
        />
      </div>
      {state.error && (
        <p role="alert" className="rounded-xl bg-blush/25 px-4 py-3 text-sm font-medium">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "Checking…" : "Become the shop administrator"}
      </Button>
    </form>
  );
}

export function SignOutButton({ variant = "outline", children = "Sign out" }: { variant?: "outline" | "ghost"; children?: React.ReactNode }) {
  return (
    <form action={signOut}>
      <Button type="submit" variant={variant} size="sm">
        {children}
      </Button>
    </form>
  );
}
