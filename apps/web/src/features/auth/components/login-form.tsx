"use client";

import Link from "next/link";
import { useActionState } from "react";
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
        label="Email"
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
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-emerald-800 px-4 py-2.5 font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <p className="text-center text-sm text-slate-600">
        New to TraceAfrica?{" "}
        <Link
          href={next === DEFAULT_AUTHENTICATED_PATH ? "/register" : `/register?next=${encodeURIComponent(next)}`}
          className="font-semibold text-emerald-800 underline-offset-2 hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
