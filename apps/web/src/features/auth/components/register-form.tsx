"use client";

import Link from "next/link";
import { useActionState } from "react";
import { registerAction, type AuthFormState } from "../actions";
import { DEFAULT_AUTHENTICATED_PATH } from "../redirect";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../schemas";
import { AuthField, FormAlert } from "./auth-field";

const initialState: AuthFormState = { status: "idle" };

export function RegisterForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(registerAction, initialState);

  if (state.status === "check-email") {
    return (
      <div className="space-y-4">
        <FormAlert tone="success">
          <p className="font-semibold">Check your inbox</p>
          <p className="mt-1">
            If <strong>{state.email}</strong> can be registered, we sent a confirmation link to it. Open the link to
            activate your account, then sign in.
          </p>
        </FormAlert>
        <p className="text-center text-sm text-slate-600">
          Already confirmed?{" "}
          <Link href="/login" className="font-semibold text-emerald-800 underline-offset-2 hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      {state.status === "error" && state.message ? <FormAlert tone="error">{state.message}</FormAlert> : null}
      <AuthField
        id="register-email"
        name="email"
        type="email"
        label="Email"
        autoComplete="email"
        defaultValue={state.email}
        error={state.fieldErrors?.email}
      />
      <AuthField
        id="register-password"
        name="password"
        type="password"
        label="Password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={PASSWORD_MAX_LENGTH}
        hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        error={state.fieldErrors?.password}
      />
      <AuthField
        id="register-confirm-password"
        name="confirmPassword"
        type="password"
        label="Repeat password"
        autoComplete="new-password"
        maxLength={PASSWORD_MAX_LENGTH}
        error={state.fieldErrors?.confirmPassword}
      />
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-emerald-800 px-4 py-2.5 font-semibold text-white hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Creating account…" : "Create account"}
      </button>
      <p className="text-center text-sm text-slate-600">
        Already have an account?{" "}
        <Link
          href={next === DEFAULT_AUTHENTICATED_PATH ? "/login" : `/login?next=${encodeURIComponent(next)}`}
          className="font-semibold text-emerald-800 underline-offset-2 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
