import { z } from "zod";

const supabasePublicEnvSchema = z.object({
  url: z.url({ protocol: /^https?$/ }),
  publishableKey: z
    .string()
    .trim()
    .min(1)
    .refine((key) => !key.startsWith("sb_secret_"), {
      error: "A secret key was supplied as the publishable key. Secret keys must never reach the browser.",
    }),
});

export type SupabasePublicEnv = z.infer<typeof supabasePublicEnvSchema>;

/**
 * Public Supabase settings. NEXT_PUBLIC_* values are inlined into browser bundles,
 * so they are referenced literally here and must only ever hold the project URL and
 * the publishable (anon) key. Returns null when Supabase is not configured so public
 * pages keep working on a fresh clone.
 */
export function readSupabasePublicEnv(): SupabasePublicEnv | null {
  const parsed = supabasePublicEnvSchema.safeParse({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return parsed.success ? parsed.data : null;
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const env = readSupabasePublicEnv();
  if (!env) {
    throw new Error(
      "Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in apps/web/.env.local (see apps/web/.env.example).",
    );
  }
  return env;
}
