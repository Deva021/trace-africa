// Static safety checks over supabase/migrations. These run offline in CI and guard
// every future migration, not only T1.3's. They complement (not replace) the live
// RLS tests in tests/supabase/.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const dir = new URL("../supabase/migrations/", import.meta.url);
const files = readdirSync(dir).filter((name) => name.endsWith(".sql")).sort();
const stripComments = (sql) => sql.replace(/--[^\n]*/g, "");
const migrations = files.map((name) => ({ name, raw: readFileSync(new URL(name, dir), "utf8") }))
  .map((m) => ({ ...m, sql: stripComments(m.raw).toLowerCase() }));
const allSql = migrations.map((m) => m.sql).join("\n");

test("migration files are timestamped, uniquely versioned and present", () => {
  assert.ok(files.length > 0, "expected at least one migration");
  const versions = new Set();
  for (const name of files) {
    assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/, `${name} must be <YYYYMMDDHHMMSS>_<snake_case>.sql`);
    const version = name.slice(0, 14);
    assert.ok(!versions.has(version), `duplicate migration version ${version}`);
    versions.add(version);
  }
});

test("migrations contain no destructive statements unless explicitly approved", () => {
  const destructive = /\b(drop\s+(table|schema|column|type|policy|function)|truncate\b|alter\s+table\s+[\w."]+\s+drop\b|disable\s+row\s+level\s+security|delete\s+from)\b/;
  for (const { name, raw, sql } of migrations) {
    if (/--\s*approved-destructive:/i.test(raw)) continue;
    assert.doesNotMatch(sql, destructive, `${name} contains a destructive statement; add "-- approved-destructive: <issue/reviewer>" only after team approval`);
  }
});

test("every public table has row level security enabled", () => {
  const tables = [...allSql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)/g)].map((m) => m[1]);
  assert.ok(tables.length > 0);
  for (const table of tables) {
    assert.match(allSql, new RegExp(`alter\\s+table\\s+public\\.${table}\\s+enable\\s+row\\s+level\\s+security`), `public.${table} must enable RLS`);
  }
});

test("security definer functions pin an empty search_path", () => {
  const functions = [...allSql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(([\s\S]*?)\bas\s+\$\$/g)];
  assert.ok(functions.length > 0);
  for (const [, name, header] of functions) {
    if (/security\s+definer/.test(header)) {
      assert.match(header, /set\s+search_path\s*=\s*''/, `${name} is SECURITY DEFINER and must set search_path = ''`);
    }
  }
});

test("anon is never granted table or function privileges", () => {
  assert.doesNotMatch(allSql, /\bgrant\b[^;]*\bto\b[^;]*\banon\b/, "grants to anon are not allowed in tenant migrations");
});

test("storage buckets created by migrations are private", () => {
  const bucketInserts = [...allSql.matchAll(/insert\s+into\s+storage\.buckets[\s\S]*?;/g)].map((m) => m[0]);
  for (const statement of bucketInserts) {
    assert.match(statement, /\bfalse\b/, "bucket must be created with public = false");
    assert.doesNotMatch(statement, /public\s*=\s*true/);
  }
});

test("identity foundation tables required by T1.3 exist", () => {
  for (const table of ["profiles", "organizations", "organization_members", "organization_wallets", "organization_verifications", "platform_admins"]) {
    assert.match(allSql, new RegExp(`create\\s+table\\s+public\\.${table}\\b`), `missing public.${table}`);
  }
});

test("wallet table stores no key material", () => {
  const walletTable = allSql.match(/create\s+table\s+public\.organization_wallets\s*\(([\s\S]*?)\n\);/);
  assert.ok(walletTable, "organization_wallets definition not found");
  assert.doesNotMatch(walletTable[1], /private_key|secret|seed|mnemonic|keypair/);
});

test("T1.4: invitations store only token hashes", () => {
  const table = allSql.match(/create\s+table\s+public\.organization_invitations\s*\(([\s\S]*?)\n\);/);
  assert.ok(table, "organization_invitations definition not found");
  assert.match(table[1], /\btoken_hash\s+bytea\s+not\s+null/);
  assert.doesNotMatch(table[1], /^\s*token\s/m, "plaintext token column");
  assert.match(table[1], /\bexpires_at\b/);
  assert.match(table[1], /\brevoked_at\b/);
  assert.match(table[1], /\baccepted_at\b/);
});

test("T1.4: clients cannot insert memberships directly after the invitation migration", () => {
  const statements = allSql.split(";").map((s) => s.trim());
  const lastGrant = statements.findLastIndex((s) => /^grant\s+insert\b[\s\S]*\bon\s+public\.organization_members\b[\s\S]*\bto\b[\s\S]*\bauthenticated\b/.test(s));
  const lastRevoke = statements.findLastIndex((s) => /^revoke\s+insert\b[\s\S]*\bon\s+(table\s+)?public\.organization_members\b[\s\S]*\bfrom\b[\s\S]*\bauthenticated\b/.test(s));
  assert.ok(lastRevoke > lastGrant, "organization_members INSERT is granted to authenticated after the last revoke");
  assert.match(allSql, /alter\s+policy\s+"organization_members: no direct client inserts"\s+on\s+public\.organization_members\s+with\s+check\s+\(false\)/);
});

test("T1.4: invitation RPCs are not executable by anon", () => {
  for (const fn of ["accept_organization_invitation", "create_organization_invitation", "preview_organization_invitation", "create_organization_idempotent"]) {
    assert.match(allSql, new RegExp(`revoke\\s+all\\s+on\\s+function[\\s\\S]*?public\\.${fn}\\([^)]*\\)[\\s\\S]*?from\\s+public,\\s*anon;`), `${fn} must be revoked from anon`);
  }
});

test("fix: verification requests can no longer be inserted directly by clients", () => {
  const statements = allSql.split(";").map((s) => s.trim());
  const lastGrant = statements.findLastIndex((s) => /^grant\s+insert\b[\s\S]*\bon\s+(table\s+)?public\.organization_verifications\b[\s\S]*\bto\b[\s\S]*\bauthenticated\b/.test(s));
  const lastRevoke = statements.findLastIndex((s) => /^revoke\s+insert\b[\s\S]*\bon\s+(table\s+)?public\.organization_verifications\b[\s\S]*\bfrom\b[\s\S]*\bauthenticated\b/.test(s));
  assert.ok(lastRevoke > lastGrant, "organization_verifications INSERT is granted to authenticated after the last revoke");
  assert.match(allSql, /alter\s+policy\s+"organization_verifications: owners submit"\s+on\s+public\.organization_verifications\s+with\s+check\s+\(false\)/);
});

test("fix: wallet binding and on-chain recording RPCs are not executable by authenticated users", () => {
  for (const fn of ["bind_organization_wallet\\(uuid, text, uuid\\)", "record_organization_onchain_state\\([^)]*\\)"]) {
    assert.match(allSql, new RegExp(`revoke\\s+all\\s+on\\s+function\\s+public\\.${fn}\\s+from\\s+public,\\s*anon,\\s*authenticated;`));
    assert.doesNotMatch(allSql, new RegExp(`grant\\s+execute\\s+on\\s+function\\s+public\\.${fn}\\s+to\\s+[^;]*authenticated`));
  }
});
