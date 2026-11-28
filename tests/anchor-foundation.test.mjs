// Automated tests for T1.6 — Anchor program foundation and Devnet deployment.
// Validates Anchor workspace, Cargo structure, program instructions, compiled IDL,
// Devnet deployment records, and web PDA client helpers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));

test("Anchor workspace and toolchain configuration exists", () => {
  assert.ok(exists("Anchor.toml"), "Anchor.toml must exist at repo root");
  const anchorToml = read("Anchor.toml");

  assert.match(anchorToml, /\[toolchain\]/);
  assert.match(anchorToml, /anchor_version\s*=\s*"1\.1\.2"/);
  assert.match(anchorToml, /solana_version\s*=\s*"3\.1\.10"/);

  assert.match(anchorToml, /\[programs\.localnet\]/);
  assert.match(anchorToml, /\[programs\.devnet\]/);
  assert.match(
    anchorToml,
    /traceafrica\s*=\s*"[1-9A-HJ-NP-Za-km-z]{32,44}"/,
    "Program ID must be a valid Solana base58 address"
  );
});

test("Cargo workspace and crate dependencies are pinned", () => {
  assert.ok(exists("Cargo.toml"), "Root workspace Cargo.toml must exist");
  const rootCargo = read("Cargo.toml");
  assert.match(rootCargo, /members\s*=\s*\[[\s\S]*"programs\/traceafrica"[\s\S]*\]/);

  assert.ok(
    exists("programs/traceafrica/Cargo.toml"),
    "Program Cargo.toml must exist"
  );
  const progCargo = read("programs/traceafrica/Cargo.toml");
  assert.match(progCargo, /name\s*=\s*"traceafrica"/);
  assert.match(progCargo, /crate-type\s*=\s*\[.*"cdylib".*\]/);
  assert.match(progCargo, /anchor-lang\s*=\s*"0\.30\.1"/);

  assert.ok(exists("Cargo.lock"), "Cargo.lock must exist and pin dependency graph");
  const lock = read("Cargo.lock");
  assert.match(lock, /name\s*=\s*"traceafrica"/);
  assert.match(lock, /name\s*=\s*"anchor-lang"/);
});

test("Anchor Rust program defines required instructions, state and error codes", () => {
  const libRs = "programs/traceafrica/src/lib.rs";
  assert.ok(exists(libRs), `${libRs} must exist`);
  const libContent = read(libRs);

  const expectedInstructions = [
    "initialize_platform",
    "update_platform_admin",
    "set_platform_paused",
    "register_organization",
    "update_organization_authority",
    "set_organization_verification",
    "verify_organization",
    "set_organization_active",
  ];

  for (const ix of expectedInstructions) {
    assert.match(
      libContent,
      new RegExp(`pub fn ${ix}\\b`),
      `lib.rs must export instruction ${ix}`
    );
  }

  const stateRs = "programs/traceafrica/src/state.rs";
  assert.ok(exists(stateRs), `${stateRs} must exist`);
  const stateContent = read(stateRs);
  assert.match(stateContent, /pub struct PlatformConfig/);
  assert.match(stateContent, /pub struct OrganizationAccount/);
  assert.match(stateContent, /pub org_id:\s*\[u8;\s*16\]/);
  assert.match(stateContent, /pub authority:\s*Pubkey/);
  assert.match(stateContent, /pub settlement_wallet:\s*Pubkey/);
  assert.match(stateContent, /pub verification_status:\s*u8/);

  // Seven logical account types from Blueprint Section 13
  for (const acct of [
    "PlatformConfig",
    "OrganizationAccount",
    "BatchAccount",
    "TransformationAccount",
    "TransferAccount",
    "SaleAccount",
    "RevisionAccount",
  ]) {
    assert.match(
      stateContent,
      new RegExp(`pub struct ${acct}\\b`),
      `state.rs must define ${acct} from Blueprint Section 13`
    );
  }

  const constantsRs = "programs/traceafrica/src/constants.rs";
  assert.ok(exists(constantsRs), `${constantsRs} must exist`);
  const constantsContent = read(constantsRs);
  assert.match(constantsContent, /PLATFORM_CONFIG_SEED.*b"platform_config"/);
  assert.match(constantsContent, /ORGANIZATION_SEED.*b"organization"/);

  const errorsRs = "programs/traceafrica/src/errors.rs";
  assert.ok(exists(errorsRs), `${errorsRs} must exist`);
  const errorsContent = read(errorsRs);
  assert.match(errorsContent, /enum TraceAfricaError/);
  assert.match(errorsContent, /Unauthorized/);
  assert.match(errorsContent, /PlatformPaused/);
  assert.match(errorsContent, /InvalidVerificationStatus/);
});

test("Compiled IDL exists and matches instructions, accounts and events", () => {
  const idlPaths = [
    "programs/traceafrica/idl/traceafrica.json",
    "apps/web/src/lib/solana/idl/traceafrica.json",
  ];
  if (exists("target/idl/traceafrica.json")) {
    idlPaths.push("target/idl/traceafrica.json");
  }

  for (const path of idlPaths) {
    assert.ok(exists(path), `${path} must exist`);
    const idl = JSON.parse(read(path));
    assert.equal(idl.metadata.name, "traceafrica");
    assert.match(idl.address, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);

    const ixNames = idl.instructions.map((i) => i.name);
    assert.ok(ixNames.includes("initialize_platform"));
    assert.ok(ixNames.includes("register_organization"));
    assert.ok(ixNames.includes("update_organization_authority"));
    assert.ok(ixNames.includes("verify_organization"));

    const accountNames = idl.accounts.map((a) => a.name);
    assert.ok(accountNames.includes("PlatformConfig"));
    assert.ok(accountNames.includes("OrganizationAccount"));

    const errorNames = idl.errors.map((e) => e.name);
    assert.ok(errorNames.includes("Unauthorized"));
    assert.ok(errorNames.includes("PlatformPaused"));
  }
});

test("Devnet deployment metadata documents program ID and successful transactions", () => {
  const deployPath = "programs/traceafrica/deployments/devnet.json";
  assert.ok(exists(deployPath), `${deployPath} must exist`);

  const deploy = JSON.parse(read(deployPath));
  assert.equal(deploy.network, "devnet");
  assert.match(deploy.program.programId, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  assert.match(deploy.program.deployTxSignature, /^[1-9A-HJ-NP-Za-km-z]{64,88}$/);
  assert.ok(deploy.program.deploySlot > 0);
  assert.match(deploy.program.explorerUrl, /explorer\.solana\.com/);

  // Platform initialization transaction
  assert.equal(deploy.initialization.instruction, "initialize_platform");
  assert.match(deploy.initialization.txSignature, /^[1-9A-HJ-NP-Za-km-z]{64,88}$/);
  assert.match(deploy.initialization.platformConfigPda, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);

  // Sample organization registration transaction
  assert.equal(deploy.sampleRegistration.instruction, "register_organization");
  assert.match(deploy.sampleRegistration.txSignature, /^[1-9A-HJ-NP-Za-km-z]{64,88}$/);
  assert.match(deploy.sampleRegistration.organizationPda, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  assert.match(
    deploy.sampleRegistration.orgId,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  );
});

test("Web Solana client exposes typed constants and deterministic PDA derivation", async () => {
  const {
    TRACEAFRICA_PROGRAM_ID,
    PLATFORM_CONFIG_SEED,
    ORGANIZATION_SEED,
    getPlatformConfigPda,
    getOrganizationPda,
    uuidToBytes,
  } = await import("../apps/web/src/lib/solana/pda.ts");

  assert.match(TRACEAFRICA_PROGRAM_ID, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  assert.equal(PLATFORM_CONFIG_SEED, "platform_config");
  assert.equal(ORGANIZATION_SEED, "organization");

  const configPda = getPlatformConfigPda();
  assert.ok(configPda.address);
  assert.ok(configPda.bump >= 0 && configPda.bump <= 255);

  const testOrgId = "a8e33956-e40f-4ea7-9c74-4efc6ce3afde";
  const bytes = uuidToBytes(testOrgId);
  assert.equal(bytes.length, 16);

  const orgPda = getOrganizationPda(testOrgId);
  assert.ok(orgPda.address);
  assert.ok(orgPda.bump >= 0 && orgPda.bump <= 255);
});
