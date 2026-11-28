"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { authErrorMessage } from "./errors";
import { DEFAULT_AUTHENTICATED_PATH, safeRedirectPath } from "./redirect";
import { firstFieldErrors, registerSchema, signInSchema, type AuthField } from "./schemas";

export type AuthFormState = {
  status: "idle" | "error" | "check-email";
  message?: string;
  fieldErrors?: Partial<Record<AuthField, string>>;
  email?: string;
};

function formString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

async function requestOrigin(): Promise<string> {
  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  if (origin && /^https?:\/\/[^/\s]+$/.test(origin)) {
    return origin;
  }
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") === "https" ? "https" : "http";
  return host ? `${protocol}://${host}` : "http://localhost:3000";
}

export async function signInAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = formString(formData, "email");
  const parsed = signInSchema.safeParse({ email, password: formString(formData, "password") });
  if (!parsed.success) {
    return { status: "error", fieldErrors: firstFieldErrors(parsed.error), email };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return { status: "error", message: authErrorMessage(error.code), email: parsed.data.email };
  }

  redirect(safeRedirectPath(formString(formData, "next")));
}

export async function registerAction(_previous: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const email = formString(formData, "email");
  const parsed = registerSchema.safeParse({
    email,
    password: formString(formData, "password"),
    confirmPassword: formString(formData, "confirmPassword"),
  });
  if (!parsed.success) {
    return { status: "error", fieldErrors: firstFieldErrors(parsed.error), email };
  }

  const next = safeRedirectPath(formString(formData, "next"));
  const origin = await requestOrigin();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    return { status: "error", message: authErrorMessage(error.code), email: parsed.data.email };
  }

  // Email confirmation disabled: Supabase returns a session immediately.
  if (data.session) {
    redirect(next);
  }

  // Email confirmation enabled (or the address is already registered: Supabase
  // deliberately returns the same response so accounts cannot be enumerated).
  return { status: "check-email", email: parsed.data.email };
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  // "local" revokes this session's refresh token and clears its cookies; other
  // devices stay signed in.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    redirect(`${DEFAULT_AUTHENTICATED_PATH}?signOutError=1`);
  }
  redirect("/login?signedOut=1");
}
