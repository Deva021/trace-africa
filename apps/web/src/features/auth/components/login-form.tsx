"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { signInAction, type AuthFormState } from "../actions";
import { DEFAULT_AUTHENTICATED_PATH } from "../redirect";
import { AuthField, FormAlert } from "./auth-field";

const initialState: AuthFormState = { status: "idle" };

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(signInAction, initialState);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      {state.status === "error" && state.message ? <FormAlert tone="error">{state.message}</FormAlert> : null}

      <AuthField
        id="login-email"
        name="email"
        type="email"
        label="Email address"
        autoComplete="email"
        defaultValue={state.email}
        error={state.fieldErrors?.email}
      />
      <AuthField
        id="login-password"
        name="password"
        type="password"
        label="Password"
        autoComplete="current-password"
        error={state.fieldErrors?.password}
      />

      <Button type="submit" size="lg" loading={pending} disabled={pending} className="h-11 w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>

      <p className="border-t border-[#EAE4D5] pt-5 text-center text-sm text-[#4F5A56]">
        New to TraceAfrica?{" "}
        <Link
          href={next === DEFAULT_AUTHENTICATED_PATH ? "/register" : `/register?next=${encodeURIComponent(next)}`}
          className="font-semibold text-[#143D32] underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
