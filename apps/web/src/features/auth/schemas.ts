import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
// Supabase Auth hashes passwords with bcrypt, which only uses the first 72 bytes.
export const PASSWORD_MAX_LENGTH = 72;

const emailField = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(254, { error: "Email address is too long." }));

export const signInSchema = z.object({
  email: emailField,
  password: z.string({ error: "Enter your password." }).min(1, { error: "Enter your password." }),
});

export const registerSchema = z
  .object({
    email: emailField,
    password: z
      .string({ error: "Choose a password." })
      .min(PASSWORD_MIN_LENGTH, { error: `Use at least ${PASSWORD_MIN_LENGTH} characters.` })
      .max(PASSWORD_MAX_LENGTH, { error: `Use at most ${PASSWORD_MAX_LENGTH} characters.` }),
    confirmPassword: z.string({ error: "Repeat your password." }),
  })
  .refine((values) => values.password === values.confirmPassword, {
    error: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export type AuthField = "email" | "password" | "confirmPassword";

export function firstFieldErrors(error: z.ZodError): Partial<Record<AuthField, string>> {
  const { fieldErrors } = z.flattenError(error) as { fieldErrors: Partial<Record<AuthField, string[]>> };
  const result: Partial<Record<AuthField, string>> = {};
  for (const field of ["email", "password", "confirmPassword"] as const) {
    const message = fieldErrors[field]?.[0];
    if (message) {
      result[field] = message;
    }
  }
  return result;
}
