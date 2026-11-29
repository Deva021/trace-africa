// Workspace UX: the "Next steps" guide logic, plain-language copy, and admin menu hiding.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildWorkspaceGuide } from "../apps/web/src/features/organizations/workspace-guide.ts";
import { formatQuantity } from "../apps/web/src/features/commodities/schemas.ts";

const base = {
  orgId: "org-1",
  isOwner: true,
  canEdit: true,
  walletBound: false,
  registeredOnChain: false,
  verified: false,
  lotCount: 0,
  publishedLotCount: 0,
  tradedOrTransferred: false,
  sales: [],
  incomingTransfers: [],
};
const sale = (over) => ({ id: "s1", role: "buyer", status: "proposed", method: "sol", counterparty: "Acme", lotName: "Lot A", shipped: false, bankSubmitted: false, ...over });

test("guide: a new organization starts at 'Connect a signing wallet' and nothing is waiting", () => {
  const g = buildWorkspaceGuide(base);
  assert.equal(g.setupComplete, false);
  assert.equal(g.steps.find((s) => !s.done).id, "wallet");
  assert.equal(g.actions.length, 0);
  assert.equal(g.steps.find((s) => s.id === "wallet").href, "/org/org-1/settings");
});

test("guide: steps complete in order and the panel disappears when everything is done", () => {
  const g = buildWorkspaceGuide({ ...base, walletBound: true, registeredOnChain: true, verified: true, lotCount: 2, publishedLotCount: 1 });
  assert.equal(g.steps.find((s) => !s.done).id, "trade");
  const done = buildWorkspaceGuide({ ...base, walletBound: true, registeredOnChain: true, verified: true, lotCount: 2, publishedLotCount: 1, tradedOrTransferred: true });
  assert.equal(done.setupComplete, true);
});

test("guide: non-owners are told who can do owner-only steps", () => {
  const g = buildWorkspaceGuide({ ...base, isOwner: false });
  assert.match(g.steps[0].detail, /Only an Owner can do this/);
});

test("guide: exactly the right party is asked to act at each sale stage", () => {
  const actionFor = (s) => buildWorkspaceGuide({ ...base, sales: [sale(s)] }).actions.map((a) => a.id);
  assert.deepEqual(actionFor({ role: "buyer", status: "proposed" }), ["accept-s1"]);
  assert.deepEqual(actionFor({ role: "seller", status: "proposed" }), []); // waiting on buyer
  assert.deepEqual(actionFor({ role: "seller", status: "accepted" }), ["ship-s1"]);
  assert.deepEqual(actionFor({ role: "seller", status: "accepted", shipped: true }), []); // waiting on buyer
  assert.deepEqual(actionFor({ role: "buyer", status: "accepted", shipped: false }), []); // waiting on seller
  assert.deepEqual(actionFor({ role: "buyer", status: "accepted", shipped: true }), ["pay-s1"]);
  assert.deepEqual(actionFor({ role: "buyer", status: "accepted", method: "bank" }), ["bank-s1"]);
  assert.deepEqual(actionFor({ role: "buyer", status: "accepted", method: "bank", bankSubmitted: true }), []); // waiting on platform
  assert.deepEqual(actionFor({ role: "buyer", status: "paid", shipped: true, method: "bank" }), ["receive-s1"]);
  assert.deepEqual(actionFor({ role: "seller", status: "paid", shipped: false }), ["ship-s1"]);
});

test("guide: viewers get no action buttons; sale-linked transfers are not listed twice", () => {
  assert.equal(buildWorkspaceGuide({ ...base, canEdit: false, sales: [sale({})] }).actions.length, 0);
  const g = buildWorkspaceGuide({
    ...base,
    incomingTransfers: [
      { id: "t1", from: "Coop", lotName: "Lot B", saleLinked: false },
      { id: "t2", from: "Coop", lotName: "Lot C", saleLinked: true },
    ],
  });
  assert.deepEqual(g.actions.map((a) => a.id), ["custody-t1"]);
  assert.equal(g.actions[0].href, "/org/org-1/transfers");
});

test("UX: quantities render without trailing zeros", () => {
  assert.equal(formatQuantity("12.000000"), "12");
  assert.equal(formatQuantity("12.500000"), "12.5");
  assert.equal(formatQuantity("600"), "600");
  for (const f of ["features/passports/components/passport-node.tsx", "features/custody/components/custody-workbench.tsx", "features/sales/components/sales-workbench.tsx"]) {
    assert.match(readFileSync(new URL(`../apps/web/src/${f}`, import.meta.url), "utf8"), /formatQuantity\(/, f);
  }
});

test("UX: page headers use plain language and the admin menu is hidden from non-admins", () => {
  const page = (p) => readFileSync(new URL(`../apps/web/src/app/${p}`, import.meta.url), "utf8");
  const all = ["sales", "transfers", "transform", "audits"].map((p) => page(`(organization)/org/[orgId]/${p}/page.tsx`)).join("\n");
  for (const jargon of ["Dual-Rail", "Bilateral Handoffs", "Atomic 2-to-1", "Cryptographic &amp; Provenance"]) {
    assert.ok(!all.includes(jargon), `jargon left: ${jargon}`);
  }
  assert.match(page("(admin)/layout.tsx"), /showNav=\{admin\.ok\}/);
  assert.match(page("(organization)/org/[orgId]/page.tsx"), /<WorkspaceGuidePanel/);
});
