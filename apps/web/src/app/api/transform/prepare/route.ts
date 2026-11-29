import { z } from "zod";
import { prepareTransformSchema, prepareTransformation, resumeTransformation } from "@/features/lineage/server/transform";
import { handleJson } from "@/lib/api-route";

const resumeSchema = z.object({ organizationId: z.uuid(), resumeBatchId: z.uuid() });

export async function POST(request: Request) {
  const body = await request.clone().json().catch(() => null);
  if (body && typeof body === "object" && "resumeBatchId" in body) {
    return handleJson(request, resumeSchema, (input) => resumeTransformation(input.organizationId, input.resumeBatchId));
  }
  return handleJson(request, prepareTransformSchema, prepareTransformation);
}
