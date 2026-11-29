"use client";

import * as React from "react";
import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormAlert } from "@/features/auth/components/auth-field";
import {
  acceptInvitationAction,
  previewInvitationAction,
  type AcceptInvitationState,
  type InvitationPreview,
} from "../actions";
import { formatDateTime } from "../format";
import { INVITATION_PATH, parseInvitationFragment } from "../invitation-link";
import { ORGANIZATION_ROLE_DESCRIPTIONS, ORGANIZATION_ROLE_LABELS } from "../permissions";

// The token is kept in this tab's sessionStorage only while the invitee signs in
// or registers, so they return here without the link being copied into a URL
// query string (which servers would log).
const STORAGE_KEY = "traceafrica.invitation-token";

function readStoredToken(): string | null {
  try {
    return parseInvitationFragment(`token=${window.sessionStorage.getItem(STORAGE_KEY) ?? ""}`);
  } catch {
    return null;
  }
}

function storeToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(STORAGE_KEY, token);
    else window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the link still works in this page.
  }
}

const idle: AcceptInvitationState = { status: "idle" };
const nextParam = encodeURIComponent(INVITATION_PATH);

export function AcceptInvitation({ signedIn, email }: { signedIn: boolean; email: string | null }) {
  const [token, setToken] = React.useState<string | null | undefined>(undefined);
  const [preview, setPreview] = React.useState<InvitationPreview | null>(null);
  const [state, formAction, pending] = useActionState(acceptInvitationAction, idle);

  // Read the token from the fragment once, then strip it from the address bar.
  React.useEffect(() => {
    const fromHash = parseInvitationFragment(window.location.hash);
    if (fromHash) {
      storeToken(fromHash);
      window.history.replaceState(null, "", INVITATION_PATH);
    }
    // Reading browser-only state after hydration is the purpose of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(fromHash ?? readStoredToken());
  }, []);

  React.useEffect(() => {
    if (!token || !signedIn) return;
    let cancelled = false;
    previewInvitationAction(token)
      .then((result) => {
        if (cancelled) return;
        setPreview(result);
        if (["not_found", "invalid", "revoked", "accepted", "expired", "already_member"].includes(result.status)) {
          storeToken(null);
        }
      })
      .catch(() => {
        if (!cancelled) setPreview({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [token, signedIn]);

  if (token === undefined) {
    return <p role="status" className="text-sm text-[#4F5A56]">Reading invitation…</p>;
  }

  if (token === null) {
    return (
      <FormAlert tone="error">
        This page needs a complete invitation link. Open the link the organization Owner shared with you again. If you
        just confirmed your email in another tab, open the invitation link again here.
      </FormAlert>
    );
  }

  if (!signedIn) {
    return (
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          Sign in with the email address the invitation was sent to. If you don&apos;t have a TraceAfrica account yet,
          create one with that address first.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href={`/login?next=${nextParam}`} className={buttonVariants()}>
            Sign in to continue
          </Link>
          <Link href={`/register?next=${nextParam}`} className={buttonVariants({ variant: "outline" })}>
            Create an account
          </Link>
        </div>
        <p className="text-xs leading-relaxed text-[#66726E]">
          If you register and confirm your email in a new tab, open the invitation link again afterwards.
        </p>
      </div>
    );
  }

  if (!preview) {
    return <p role="status" className="text-sm text-[#4F5A56]">Checking invitation…</p>;
  }

  const workspaceLink = preview.organizationId ? (
    <Link href={`/org/${preview.organizationId}`} className={buttonVariants()}>
      Open organization workspace
    </Link>
  ) : null;

  switch (preview.status) {
    case "pending":
      return (
        <div className="space-y-5">
          <div className="rounded-xl border border-[#DDD5C3] bg-[#F7F3E9] p-4">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
              You have been invited to join
            </p>
            <p className="mt-1 text-lg font-semibold tracking-[-0.02em] text-[#202725]">
              {preview.organizationName}
            </p>
            {preview.role ? (
              <p className="mt-2 text-sm text-[#202725]">
                as <strong className="text-[#143D32]">{ORGANIZATION_ROLE_LABELS[preview.role]}</strong>:{" "}
                {ORGANIZATION_ROLE_DESCRIPTIONS[preview.role]}
              </p>
            ) : null}
            {preview.expiresAt ? (
              <p className="mt-2 font-mono text-xs text-[#66726E]">
                Expires {formatDateTime(preview.expiresAt)}
              </p>
            ) : null}
          </div>
          {state.status === "error" && state.message ? <FormAlert tone="error">{state.message}</FormAlert> : null}
          <form action={formAction} onSubmit={() => storeToken(null)} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="token" value={token} />
            <Button type="submit" loading={pending} disabled={pending}>
              {pending ? "Joining…" : "Accept invitation"}
            </Button>
            <Link href="/account" className="text-sm font-medium text-[#4F5A56] underline-offset-4 hover:underline">
              Not now
            </Link>
          </form>
          <p className="text-xs text-[#66726E]">Signed in as {email ?? "your account"}.</p>
        </div>
      );
    case "email_mismatch":
      return (
        <FormAlert tone="error">
          This invitation was issued for a different email address. You are signed in as <strong>{email}</strong>. Sign
          out, then sign in with the invited address and open the link again.
        </FormAlert>
      );
    case "email_unverified":
      return <FormAlert tone="error">Confirm your email address first using the link we sent you, then open the invitation again.</FormAlert>;
    case "accepted":
      return (
        <div className="space-y-4">
          <FormAlert tone="info">This invitation has already been accepted{preview.organizationName ? ` (${preview.organizationName})` : ""}.</FormAlert>
          {workspaceLink}
        </div>
      );
    case "already_member":
      return (
        <div className="space-y-4">
          <FormAlert tone="info">You are already a member of {preview.organizationName}.</FormAlert>
          {workspaceLink}
        </div>
      );
    case "expired":
      return <FormAlert tone="error">This invitation has expired. Ask an Owner of {preview.organizationName ?? "the organization"} for a new link.</FormAlert>;
    case "revoked":
      return <FormAlert tone="error">This invitation was revoked or replaced by a newer one. Ask the organization Owner for a new link.</FormAlert>;
    case "organization_unavailable":
      return <FormAlert tone="error">{preview.organizationName ?? "This organization"} is not active right now, so it cannot accept new members.</FormAlert>;
    case "error":
      return <FormAlert tone="error">The invitation could not be checked. Check your connection and reload the page.</FormAlert>;
    default:
      return <FormAlert tone="error">This invitation link is not valid. Ask the organization Owner for a new invitation.</FormAlert>;
  }
}
