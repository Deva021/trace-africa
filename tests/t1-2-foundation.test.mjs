import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));

test("all three route areas wire layouts, loading, error, and not-found boundaries", () => {
  const areaExpectations = [
    ["(public)", "PublicShell"],
    ["(organization)", "OrganizationShell"],
    ["(admin)", "AdminShell"],
  ];

  for (const [group, shellName] of areaExpectations) {
    const layoutPath = `apps/web/src/app/${group}/layout.tsx`;
    assert.ok(exists(layoutPath), `${layoutPath} must exist`);
    assert.match(read(layoutPath), new RegExp(shellName));

    for (const boundary of ["loading.tsx", "error.tsx", "not-found.tsx"]) {
      const boundaryPath = `apps/web/src/app/${group}/${boundary}`;
      assert.ok(exists(boundaryPath), `${boundaryPath} must exist`);
    }
  }
});

test("reusable UI primitives and shared business UI components exist", () => {
  const uiFiles = [
    "apps/web/src/components/ui/button.tsx",
    "apps/web/src/components/ui/badge.tsx",
    "apps/web/src/components/ui/card.tsx",
    "apps/web/src/components/ui/dialog.tsx",
    "apps/web/src/components/ui/form-fields.tsx",
    "apps/web/src/components/ui/states.tsx",
    "apps/web/src/components/ui/stepper.tsx",
    "apps/web/src/components/ui/table.tsx",
    "apps/web/src/components/ui/index.ts",
    "apps/web/src/components/shared/organization-switcher.tsx",
    "apps/web/src/components/shared/wallet-status.tsx",
    "apps/web/src/components/shared/verification-badge.tsx",
    "apps/web/src/components/shared/transaction-progress.tsx",
    "apps/web/src/components/shared/index.ts",
    "apps/web/src/components/layouts/public-shell.tsx",
    "apps/web/src/components/layouts/organization-shell.tsx",
    "apps/web/src/components/layouts/admin-shell.tsx",
  ];

  for (const file of uiFiles) {
    assert.ok(exists(file), `${file} must exist`);
  }
});

test("all eleven feature folders expose typed entry points", () => {
  const features = [
    "administration",
    "auditing",
    "auth",
    "batches",
    "commodities",
    "custody",
    "lineage",
    "organizations",
    "passports",
    "payments",
    "sales",
  ];

  for (const feature of features) {
    const entryPath = `apps/web/src/features/${feature}/index.ts`;
    assert.ok(exists(entryPath), `${entryPath} must exist`);
  }
});
