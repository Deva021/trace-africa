import { syncCustodyFromChain, syncCustodySchema } from "@/features/custody/server/custody";
import { handleJson } from "@/lib/api-route";

export async function POST(request: Request) {
  return handleJson(request, syncCustodySchema, syncCustodyFromChain);
}
