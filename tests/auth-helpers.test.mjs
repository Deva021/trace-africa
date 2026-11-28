// Unit tests for pure auth helpers. Node strips TypeScript types natively, so the
// app's own source files are imported directly (no build step, no mocks).
import test from "node:test";
import assert from "node:assert/strict";
import { safeRedirectPath, DEFAULT_AUTHENTICATED_PATH } from "../apps/web/src/features/auth/redirect.ts";
import { registerSchema, signInSchema, firstFieldErrors } from "../apps/web/src/features/auth/schemas.ts";
import { authErrorMessage, GENERIC_AUTH_ERROR } from "../apps/web/src/features/auth/errors.ts";

test("safeRedirectPath keeps same-origin relative paths", () => {
  assert.equal(safeRedirectPath("/account"), "/account");
  assert.equal(safeRedirectPath("/org/123?tab=members#top"), "/org/123?tab=members#top");
});

test("safeRedirectPath rejects open-redirect payloads", () => {
  for (const payload of [
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "\\\\evil.test",
    "javascript:alert(1)",
    "evil.test/path",
    "",
    null,
    undefined,
    ["/account"],
    "/" + "a".repeat(3000),
  ]) {
    assert.equal(safeRedirectPath(payload), DEFAULT_AUTHENTICATED_PATH, `payload ${String(payload).slice(0, 40)}`);
  }
});

test("signInSchema normalizes email and requires a password", () => {
  const ok = signInSchema.safeParse({ email: "  Alice@Example.COM ", password: "x" });
  assert.ok(ok.success);
  assert.equal(ok.data.email, "alice@example.com");

  const bad = signInSchema.safeParse({ email: "not-an-email", password: "" });
  assert.ok(!bad.success);
  const errors = firstFieldErrors(bad.error);
  assert.match(errors.email ?? "", /valid email/i);
  assert.match(errors.password ?? "", /password/i);
});

test("registerSchema enforces password length and confirmation", () => {
  const short = registerSchema.safeParse({ email: "a@b.co", password: "short", confirmPassword: "short" });
  assert.ok(!short.success);
  assert.match(firstFieldErrors(short.error).password ?? "", /at least 8/);

  const tooLong = "p".repeat(73);
  const long = registerSchema.safeParse({ email: "a@b.co", password: tooLong, confirmPassword: tooLong });
  assert.ok(!long.success);
  assert.match(firstFieldErrors(long.error).password ?? "", /at most 72/);

  const mismatch = registerSchema.safeParse({ email: "a@b.co", password: "correct horse", confirmPassword: "battery staple" });
  assert.ok(!mismatch.success);
  assert.match(firstFieldErrors(mismatch.error).confirmPassword ?? "", /do not match/);

  assert.ok(registerSchema.safeParse({ email: "a@b.co", password: "correct horse", confirmPassword: "correct horse" }).success);
});

test("authErrorMessage maps known codes and hides unknown details", () => {
  assert.equal(authErrorMessage("invalid_credentials"), "Incorrect email or password.");
  assert.match(authErrorMessage("email_not_confirmed"), /confirm your email/i);
  assert.equal(authErrorMessage("some_internal_failure"), GENERIC_AUTH_ERROR);
  assert.equal(authErrorMessage(undefined), GENERIC_AUTH_ERROR);
});
