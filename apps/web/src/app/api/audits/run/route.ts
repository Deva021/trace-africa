import { handleJson } from "@/lib/api-route";
import { runAuditSchema, runBatchSupplyChainAudit } from "@/features/auditing/server/audits";

export async function POST(request: Request) {
  return handleJson(request, runAuditSchema, (input) => runBatchSupplyChainAudit(input));
}
