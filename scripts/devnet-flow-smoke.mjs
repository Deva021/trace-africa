// Devnet smoke test for the deployed T2.3 / T2.5 instructions with throwaway keypairs.
//
//   node scripts/devnet-flow-smoke.mjs [--rpc <url>]
//
// Funds two fresh org-authority keypairs from the deployer (ANCHOR_WALLET or
// ~/.config/solana/id.json), registers two TEST organizations with random ids (they do
// not exist in Supabase), registers two source lots, transforms them 2 -> 1, transfers
// the output to the second org, and checks that duplicate, consumed-input and wrong-wallet
// attempts are rejected by the program. Prints every real transaction signature.
// Sales/payments need the platform admin to verify orgs on chain, so they are covered by
// the LiteSVM tests (programs/traceafrica/tests/flows.rs) instead.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { randomUUID } from "node:crypto";
import { BN, Program } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";

const root = new URL("../", import.meta.url);
const args = Object.fromEntries(
  process.argv.slice(2).reduce((p, v, i, all) => (v.startsWith("--") ? [...p, [v.slice(2), all[i + 1]]] : p), []),
);
const idl = JSON.parse(readFileSync(new URL("apps/web/src/lib/solana/idl/traceafrica.json", root), "utf8"));
const programId = new PublicKey(idl.address);
const connection = new Connection(args.rpc ?? "https://api.devnet.solana.com", "confirmed");
const program = new Program(idl, { connection });
const deployer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(process.env.ANCHOR_WALLET ?? `${homedir()}/.config/solana/id.json`, "utf8"))),
);

const enc = new TextEncoder();
const uuidBytes = (u) => Array.from(Buffer.from(u.replace(/-/g, ""), "hex"));
const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
const platformConfig = pda(enc.encode("platform_config"));
const orgPda = (id) => pda(enc.encode("organization"), Uint8Array.from(uuidBytes(id)));
const batchPda = (id) => pda(enc.encode("batch"), Uint8Array.from(uuidBytes(id)));
const transferPda = (id) => pda(enc.encode("transfer"), Uint8Array.from(uuidBytes(id)));
const KG = [107, 103, 0, 0, 0, 0, 0, 0];
const hash = (b) => Array(32).fill(b);
const explorer = (sig) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;

async function send(label, ixPromise, signer) {
  const tx = new Transaction().add(await ixPromise);
  const sig = await sendAndConfirmTransaction(connection, tx, [signer], { commitment: "confirmed" });
  console.log(`PASS ${label}\n     ${explorer(sig)}`);
  return sig;
}
async function expectReject(label, ixPromise, signer, pattern) {
  try {
    const tx = new Transaction().add(await ixPromise);
    await sendAndConfirmTransaction(connection, tx, [signer], { commitment: "confirmed" });
  } catch (error) {
    const text = `${error.message} ${(error.logs ?? []).join(" ")} ${error.transactionLogs?.join(" ") ?? ""}`;
    if (pattern.test(text)) {
      console.log(`PASS ${label} (rejected: ${pattern})`);
      return;
    }
    throw new Error(`${label}: rejected for an unexpected reason: ${text.slice(0, 400)}`);
  }
  throw new Error(`FAIL ${label}: transaction was accepted`);
}

const a = Keypair.generate();
const b = Keypair.generate();
const attacker = Keypair.generate();
const [orgA, orgB] = [randomUUID(), randomUUID()];
const [lot1, lot2, out] = [randomUUID(), randomUUID(), randomUUID()];
console.log(`program ${programId.toBase58()}\ntest org A ${orgA} (authority ${a.publicKey.toBase58()})\ntest org B ${orgB} (authority ${b.publicKey.toBase58()})`);

await sendAndConfirmTransaction(
  connection,
  new Transaction().add(
    ...[a, b, attacker].map((k) => SystemProgram.transfer({ fromPubkey: deployer.publicKey, toPubkey: k.publicKey, lamports: 60_000_000 })),
  ),
  [deployer],
);

const m = program.methods;
for (const [k, id, name] of [[a, orgA, "A"], [b, orgB, "B"]]) {
  await send(`register_organization ${name}`, m.registerOrganization(uuidBytes(id), null).accountsStrict({
    platformConfig, organization: orgPda(id), authority: k.publicKey, systemProgram: SystemProgram.programId,
  }).instruction(), k);
}
for (const [lot, label] of [[lot1, "1"], [lot2, "2"]]) {
  await send(`register_batch source lot ${label}`, m.registerBatch(uuidBytes(lot), new BN(1_000_000), KG, hash(0x11)).accountsStrict({
    platformConfig, organization: orgPda(orgA), batch: batchPda(lot), authority: a.publicKey, systemProgram: SystemProgram.programId,
  }).instruction(), a);
}

const transform = (signer, orgId, x, y, o) =>
  m.transformBatches(uuidBytes(o), new BN(1_500_000), KG, hash(0x22)).accountsStrict({
    platformConfig, organization: orgPda(orgId), inputA: batchPda(x), inputB: batchPda(y), output: batchPda(o),
    authority: signer.publicKey, systemProgram: SystemProgram.programId,
  }).instruction();

await expectReject("transform with the same lot twice", transform(a, orgA, lot1, lot1, out), a, /2040|ConstraintDuplicateMutableAccount|0x7f8/);
await expectReject("transform signed by another org's wallet", transform(b, orgA, lot1, lot2, out), b, /Unauthorized|0x1770/);
await send("transform_batches 2 -> 1 (atomic)", transform(a, orgA, lot1, lot2, out), a);

const fetchBatch = (id) => program.account.batchAccount.fetch(batchPda(id), "confirmed");
const [b1, b2, bo] = await Promise.all([fetchBatch(lot1), fetchBatch(lot2), fetchBatch(out)]);
const hex = (arr) => Buffer.from(arr).toString("hex");
if (!("consumed" in b1.lifecycleStatus) || !("consumed" in b2.lifecycleStatus)) throw new Error("FAIL inputs not consumed");
if (hex(bo.parentA) !== lot1.replace(/-/g, "") || hex(bo.parentB) !== lot2.replace(/-/g, "")) throw new Error("FAIL output parents");
console.log("PASS on-chain state: both inputs consumed, output records both parents");
await expectReject("re-transform consumed inputs", transform(a, orgA, lot1, lot2, randomUUID()), a, /BatchNotAvailable|0x177b/);

const initiate = (signer) => m.initiateTransfer().accountsStrict({
  platformConfig, fromOrg: orgPda(orgA), toOrg: orgPda(orgB), batch: batchPda(out), transfer: transferPda(out),
  sale: null, authority: signer.publicKey, systemProgram: SystemProgram.programId,
}).instruction();
const accept = (signer) => m.acceptTransfer().accountsStrict({
  toOrg: orgPda(orgB), batch: batchPda(out), transfer: transferPda(out), fromAuthority: a.publicKey, sale: null, authority: signer.publicKey,
}).instruction();

await send("initiate_transfer A -> B (non-sale)", initiate(a), a);
const pending = await fetchBatch(out);
if (hex(pending.currentCustodianOrg) !== orgA.replace(/-/g, "")) throw new Error("FAIL custody moved before acceptance");
console.log("PASS custody still with A while transfer is pending");
await expectReject("duplicate initiate_transfer", initiate(a), a, /already in use|0x0/);
await expectReject("accept by a random wallet", accept(attacker), attacker, /Unauthorized|0x1770/);
await expectReject("accept by the sender's wallet", accept(a), a, /Unauthorized|0x1770/);
await send("accept_transfer signed by B's authority", accept(b), b);
const moved = await fetchBatch(out);
if (hex(moved.currentCustodianOrg) !== orgB.replace(/-/g, "") || !moved.currentCustodian.equals(b.publicKey)) throw new Error("FAIL custody not moved");
console.log("PASS custody is now B on chain");
console.log("ALL DEVNET CHECKS PASSED");
