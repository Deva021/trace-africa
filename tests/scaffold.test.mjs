import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
test("all three app areas exist and sensitive portals default to notFound", () => {
  assert.ok(existsSync(new URL("../apps/web/src/app/(public)/page.tsx", import.meta.url)));
  for (const path of ["apps/web/src/app/(organization)/org/[orgId]/page.tsx","apps/web/src/app/(admin)/admin/page.tsx"]) assert.match(read(path), /notFound\(\)/);
});
test("no unpinned direct JavaScript dependencies", () => {
  const p = JSON.parse(read("apps/web/package.json"));
  for (const [name,version] of Object.entries({...p.dependencies,...p.devDependencies})) {
    assert.match(version, /^\d+\.\d+\.\d+$/, `${name} must be exact`);
  }
});
test("Rust, Node, npm and Solana pins exist", () => {
  assert.match(read(".nvmrc"), /^24\.22\.3/);
  assert.match(read("rust-toolchain.toml"), /1\.100\.1/);
  assert.match(read("toolchains/solana.env"), /ANCHOR_VERSION=/);
});
