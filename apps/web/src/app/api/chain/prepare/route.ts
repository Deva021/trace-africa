import { NextResponse } from "next/server";
import { prepareBatchChainSchema } from "@/features/batches/schemas";
import { prepareBatchChainRegistration } from "@/features/batches/server/batch-registration";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", message: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsed = prepareBatchChainSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid batch registration payload.",
      },
      { status: 400 },
    );
  }

  const result = await prepareBatchChainRegistration(parsed.data);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, code: result.code, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json(result, { status: 200 });
}
