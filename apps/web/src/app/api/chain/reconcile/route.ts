import { NextResponse } from "next/server";
import { reconcileBatchChainSchema } from "@/features/batches/schemas";
import { reconcileBatchChainRegistration } from "@/features/batches/server/batch-registration";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, status: "failed", code: "VALIDATION_ERROR", message: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsed = reconcileBatchChainSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        status: "failed",
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid reconciliation payload.",
      },
      { status: 400 },
    );
  }

  const result = await reconcileBatchChainRegistration(parsed.data);
  return NextResponse.json(result, { status: result.ok ? 200 : result.httpStatus });
}
