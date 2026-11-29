"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { hasOrganizationPermission, ORGANIZATION_ROLE_LABELS } from "@/features/organizations/permissions";
import { ORGANIZATION_VERIFICATION_META } from "@/features/organizations/verification-status";
import type { OrganizationSummary } from "@/lib/types/domain";

export interface OrganizationSwitcherProps {
  /** Active memberships loaded on the server for the signed-in user. */
  organizations: readonly OrganizationSummary[];
  activeOrgId?: string | null;
}

const CREATE_VALUE = "__create__";

/** Sections that keep their place when switching, if the target role may open them. */
const OWNER_SECTIONS = new Set(["members", "settings"]);

function destinationFor(pathname: string, target: OrganizationSummary): string {
  const section = pathname.match(/^\/org\/[^/]+\/([^/?#]+)/)?.[1];
  if (section && OWNER_SECTIONS.has(section) && hasOrganizationPermission(target.role, "members.manage")) {
    return `/org/${target.id}/${section}`;
  }
  return `/org/${target.id}`;
}

/**
 * Tenant workspace switcher. It lists only the server-provided memberships, so it
 * can only navigate to organizations the user belongs to; every /org/[orgId]
 * route re-checks membership on the server regardless.
 */
export function OrganizationSwitcher({ organizations, activeOrgId }: OrganizationSwitcherProps) {
  const router = useRouter();
  const pathname = usePathname();
  const activeOrg = organizations.find((org) => org.id === activeOrgId) ?? null;

  if (organizations.length === 0) {
    return (
      <div className="inline-flex items-center gap-2 rounded-md border border-dashed border-[#CFC6B2] bg-[#F7F3E9] px-3 py-1.5 text-xs text-[#4F5A56]">
        <span>No organization yet</span>
        <Link href="/onboarding" className="font-semibold text-[#143D32] underline-offset-2 hover:underline">
          Create one
        </Link>
      </div>
    );
  }

  const meta = activeOrg ? ORGANIZATION_VERIFICATION_META[activeOrg.verificationStatus] : null;

  return (
    <div className="inline-flex max-w-full flex-wrap items-center gap-2">
      <label htmlFor="org-switcher" className="sr-only">
        Switch organization
      </label>
      <select
        id="org-switcher"
        value={activeOrg?.id ?? ""}
        onChange={(event) => {
          const value = event.target.value;
          if (value === CREATE_VALUE) {
            router.push("/onboarding");
            return;
          }
          const target = organizations.find((org) => org.id === value);
          if (target) {
            router.push(destinationFor(pathname, target));
          }
        }}
        className="h-9 max-w-[15rem] truncate rounded-md border border-[#D4CCB8] bg-white px-3 text-xs font-medium text-[#202725] transition-colors focus:border-[#143D32] focus:outline-none focus:ring-2 focus:ring-[#143D32]/15"
      >
        {activeOrg ? null : (
          <option value="" disabled>
            Select organization…
          </option>
        )}
        {organizations.map((org) => (
          <option key={org.id} value={org.id}>
            {org.name} · {ORGANIZATION_ROLE_LABELS[org.role]}
          </option>
        ))}
        <option value={CREATE_VALUE}>+ Create organization</option>
      </select>
      {activeOrg && meta ? (
        <Badge variant={meta.variant} dot title={meta.description} className="hidden sm:inline-flex">
          {meta.label}
        </Badge>
      ) : null}
    </div>
  );
}
