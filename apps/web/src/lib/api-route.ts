import { NextResponse } from "next/server";
import type { z } from "zod";

/** Parses a JSON body with a zod schema and maps `{ ok, status }` results to HTTP responses. */
export async function handleJson<S extends z.ZodType>(
  request: Request,
  schema: S,
  run: (input: z.output<S>) => Promise<{ ok: boolean; status?: number } & Record<string, unknown>>,
) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, code: "VALIDATION_ERROR", message: "Invalid JSON payload." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 },
    );
  }
  try {
    const result = await run(parsed.data);
    return NextResponse.json(result, { status: result.ok ? 200 : (result.status ?? 400) });
  } catch (error) {
    return NextResponse.json(
      { ok: false, code: "INTERNAL_ERROR", message: error instanceof Error ? error.message : "Unexpected error." },
      { status: 500 },
    );
  }
}
