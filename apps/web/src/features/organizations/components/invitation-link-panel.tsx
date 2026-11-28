"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import type { OrgRole } from "@/lib/types/domain";
import { formatDateTime } from "../format";
import { buildInvitationUrl } from "../invitation-link";
import { ORGANIZATION_ROLE_LABELS } from "../permissions";

export type CreatedInvitation = { token: string; email: string; role: OrgRole; expiresAt: string };

/**
 * Shows a freshly created invitation link once. The token exists only in this
 * browser's memory (it is stored hashed in the database), so the Owner must copy
 * it now. No email is sent by TraceAfrica yet.
 */
export function InvitationLinkPanel({ invitation }: { invitation: CreatedInvitation }) {
  const [copied, setCopied] = React.useState<"idle" | "copied" | "failed">("idle");
  const inputId = React.useId();
  const url = buildInvitationUrl(window.location.origin, invitation.token);

  return (
    <div role="status" className="space-y-3 rounded-xl border border-[#b7dfd1] bg-[#ebf7f2] p-4 text-sm text-[#0b5a43]">
      <p className="font-semibold">
        Invitation created for {invitation.email} as {ORGANIZATION_ROLE_LABELS[invitation.role]}.
      </p>
      <p className="text-[#145345]">
        <strong>No email was sent.</strong> Copy this link and share it with them privately (for example in a direct
        message). Anyone can see the link, but only someone signed in with <strong>{invitation.email}</strong> can accept
        it. It expires {formatDateTime(invitation.expiresAt)} and is shown only once.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={inputId} className="sr-only">
          Invitation link
        </label>
        <input
          id={inputId}
          readOnly
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          className="h-10 min-w-0 flex-1 rounded-lg border border-[#b7dfd1] bg-white px-3 font-mono text-xs text-[#102325]"
        />
        <Button
          variant="primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied("copied");
            } catch {
              setCopied("failed");
            }
          }}
        >
          {copied === "copied" ? "Copied" : "Copy link"}
        </Button>
      </div>
      <p aria-live="polite" className="text-xs">
        {copied === "copied" ? "Link copied to the clipboard." : copied === "failed" ? "Copy failed. Select the link and copy it manually." : ""}
      </p>
    </div>
  );
}
