import { reconcileTransformSchema, reconcileTransformation } from "@/features/lineage/server/transform";
import { handleJson } from "@/lib/api-route";

export async function POST(request: Request) {
  return handleJson(request, reconcileTransformSchema, reconcileTransformation);
}
