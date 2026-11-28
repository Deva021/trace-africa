// CI guard: after `anchor build`, the committed IDL/types in the web app must match the
// freshly generated ones, so the app never talks to the program with a stale interface.
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const pairs = [
  ["target/idl/traceafrica.json", "apps/web/src/lib/solana/idl/traceafrica.json"],
  ["target/types/traceafrica.ts", "apps/web/src/lib/solana/idl/traceafrica.ts"],
];

let drift = false;
for (const [built, committed] of pairs) {
  const a = readFileSync(new URL(built, root), "utf8");
  const b = readFileSync(new URL(committed, root), "utf8");
  if (a !== b) {
    console.error(`${committed} is out of date with ${built}. Run: anchor build && npm run chain:sync-idl`);
    drift = true;
  }
}
if (drift) process.exit(1);
console.log("Committed IDL and types match the built program.");
