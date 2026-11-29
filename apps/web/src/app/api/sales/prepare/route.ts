import { prepareSale, prepareSaleSchema } from "@/features/sales/server/sales";
import { handleJson } from "@/lib/api-route";

export async function POST(request: Request) {
  return handleJson(request, prepareSaleSchema, prepareSale);
}
