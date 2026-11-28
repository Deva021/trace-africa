// Initializes the deployed TraceAfrica program on devnet and writes the deployment record.
//
//   node scripts/chain-initialize.mjs --admin <PLATFORM_ADMIN_WALLET> [--fee <lamports>] [--rpc <url>]
//
// Signs with the deployer keypair (ANCHOR_WALLET or ~/.config/solana/id.json), which must be
// the program's upgrade authority. Safe to re-run: initialization is skipped when the
// PlatformConfig already exists. Every value in the record is fetched from the chain.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { BN, Program } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";

const root = new URL("../", import.meta.url);
const UPGRADEABLE_LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, i, all) => (value.startsWith("--") ? [...pairs, [value.slice(2), all[i + 1]]] : pairs), []),
);
if (!args.admin) {
  console.error("usage: node scripts/chain-initialize.mjs --admin <PLATFORM_ADMIN_WALLET> [--fee <lamports>] [--rpc <url>]");
  process.exit(1);
}

const idl = JSON.parse(readFileSync(new URL("apps/web/src/lib/solana/idl/traceafrica.json", root), "utf8"));
const programId = new PublicKey(idl.address);
const admin = new PublicKey(args.admin);
const rpc = args.rpc ?? "https://api.devnet.solana.com";
const walletPath = process.env.ANCHOR_WALLET ?? `${homedir()}/.config/solana/id.json`;
const deployer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(walletPath, "utf8"))));
const connection = new Connection(rpc, "confirmed");
const program = new Program(idl, { connection });

const [platformConfig] = PublicKey.findProgramAddressSync([Buffer.from("platform_config")], programId);
const [programData] = PublicKey.findProgramAddressSync([programId.toBuffer()], UPGRADEABLE_LOADER);

async function oldestSignature(address) {
  let before;
  let oldest;
  for (;;) {
    const page = await connection.getSignaturesForAddress(address, { before, limit: 1000 }, "confirmed");
    if (page.length === 0) return oldest;
    oldest = page[page.length - 1];
    before = oldest.signature;
  }
}

const programAccount = await connection.getAccountInfo(programId, "confirmed");
if (!programAccount?.executable) {
  console.error(`Program ${programId.toBase58()} is not deployed on ${rpc}. Run: anchor deploy --provider.cluster devnet`);
  process.exit(1);
}
const programDataAccount = await connection.getAccountInfo(programData, "confirmed");
// ProgramData header: u32 variant, u64 slot, Option<Pubkey> upgrade authority.
const upgradeAuthority = programDataAccount.data[12] === 1 ? new PublicKey(programDataAccount.data.subarray(13, 45)) : null;
if (!upgradeAuthority?.equals(deployer.publicKey)) {
  console.error(`The deployer ${deployer.publicKey.toBase58()} is not the program's upgrade authority (${upgradeAuthority?.toBase58() ?? "none"}).`);
  process.exit(1);
}

let initializeSignature;
const existing = await program.account.platformConfig.fetchNullable(platformConfig);
if (existing) {
  console.log(`PlatformConfig already initialized (admin ${existing.admin.toBase58()}); skipping initialization.`);
  initializeSignature = (await oldestSignature(platformConfig))?.signature;
} else {
  const ix = await program.methods
    .initializePlatform(admin, new BN(args.fee ?? "0"))
    .accountsStrict({
      platformConfig,
      payer: deployer.publicKey,
      programData,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  initializeSignature = await sendAndConfirmTransaction(connection, new Transaction().add(ix), [deployer], { commitment: "confirmed" });
  console.log(`initialize_platform: ${initializeSignature}`);
}

const config = await program.account.platformConfig.fetch(platformConfig);
const deploy = await oldestSignature(programId);
const record = {
  network: "devnet",
  rpc,
  programId: programId.toBase58(),
  programDataAddress: programData.toBase58(),
  upgradeAuthority: upgradeAuthority.toBase58(),
  deploySignature: deploy.signature,
  deploySlot: deploy.slot,
  platformConfig: platformConfig.toBase58(),
  platformAdmin: config.admin.toBase58(),
  initializeSignature,
  recordedAt: new Date().toISOString(),
  explorer: `https://explorer.solana.com/address/${programId.toBase58()}?cluster=devnet`,
};
mkdirSync(new URL("programs/traceafrica/deployments/", root), { recursive: true });
writeFileSync(new URL("programs/traceafrica/deployments/devnet.json", root), `${JSON.stringify(record, null, 2)}\n`);
console.log("Wrote programs/traceafrica/deployments/devnet.json");
console.log(record);
