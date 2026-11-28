// Re-checks programs/traceafrica/deployments/devnet.json against the live chain.
// Every claim in the record must be true on devnet, so a fabricated record fails.
//
//   npm run chain:verify-deployment
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { Program } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";

const root = new URL("../", import.meta.url);
const recordUrl = new URL("programs/traceafrica/deployments/devnet.json", root);
if (!existsSync(recordUrl)) {
  console.error("BLOCKED: no deployment record. Deploy, then run scripts/chain-initialize.mjs.");
  process.exit(1);
}
const record = JSON.parse(readFileSync(recordUrl, "utf8"));
const idl = JSON.parse(readFileSync(new URL("apps/web/src/lib/solana/idl/traceafrica.json", root), "utf8"));
const connection = new Connection(record.rpc ?? "https://api.devnet.solana.com", "confirmed");
const failures = [];
const check = (ok, label) => {
  console.log(`${ok ? "OK  " : "FAIL"} ${label}`);
  if (!ok) failures.push(label);
};

const programId = new PublicKey(record.programId);
check(record.programId === idl.address, `record program id matches the committed IDL (${idl.address})`);

const programAccount = await connection.getAccountInfo(programId, "confirmed");
check(Boolean(programAccount?.executable), "program account exists on devnet and is executable");
check(programAccount?.owner.toBase58() === "BPFLoaderUpgradeab1e11111111111111111111111", "program is owned by the upgradeable loader");
const programDataAddress = programAccount ? new PublicKey(programAccount.data.subarray(4, 36)) : null;
check(programDataAddress?.toBase58() === record.programDataAddress, "program points to the recorded ProgramData account");

const programData = programDataAddress ? await connection.getAccountInfo(programDataAddress, "confirmed") : null;
const authority = programData && programData.data[12] === 1 ? new PublicKey(programData.data.subarray(13, 45)).toBase58() : null;
check(authority === record.upgradeAuthority, `upgrade authority is ${record.upgradeAuthority}`);

const { value: statuses } = await connection.getSignatureStatuses([record.deploySignature, record.initializeSignature], { searchTransactionHistory: true });
check(statuses[0] && !statuses[0].err, "deploy transaction exists and succeeded");
check(statuses[1] && !statuses[1].err, "initialize_platform transaction exists and succeeded");

const config = await new Program(idl, { connection }).account.platformConfig.fetchNullable(new PublicKey(record.platformConfig));
check(Boolean(config), "PlatformConfig account exists and decodes with the IDL");
check(config?.admin.toBase58() === record.platformAdmin, `platform admin is ${record.platformAdmin}`);

// Informational: does the deployed bytecode equal this machine's build? (Builds are only
// bit-identical with the same toolchain, so a mismatch elsewhere is not a failure.)
const localSo = new URL("target/deploy/traceafrica.so", root);
if (programData && existsSync(localSo)) {
  const local = readFileSync(localSo);
  const deployed = programData.data.subarray(45, 45 + local.length);
  const same = createHash("sha256").update(local).digest("hex") === createHash("sha256").update(deployed).digest("hex");
  console.log(`INFO deployed bytecode ${same ? "matches" : "differs from"} target/deploy/traceafrica.so`);
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nDeployment verified on devnet.");
