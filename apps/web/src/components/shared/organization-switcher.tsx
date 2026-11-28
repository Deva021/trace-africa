"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import type { OrganizationSummary } from "@/lib/types/domain";

export interface OrganizationSwitcherProps {
  organizations: readonly OrganizationSummary[];
  activeOrgId?: string;
}

/** Tenant workspace switcher shell; renders honest empty state until memberships load. */
export function OrganizationSwitcher({
  organizations,
  activeOrgId,
}: OrganizationSwitcherProps) {
  const router = useRouter();
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];

  if (organizations.length === 0) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-dashed border-[#c7d4cd] bg-[#f7f9f8] px-3 py-1.5 text-xs text-[#4a5d5e]">
        <span>No active organization workspace</span>
        <Badge variant="neutral">Pending Auth</Badge>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2">
      <label htmlFor="org-switcher" className="sr-only">
        Active organization
      </label>
      <select
        id="org-switcher"
        value={activeOrg?.id ?? ""}
        onChange={(event) => {
          const nextOrgId = event.target.value;
          if (nextOrgId) {
            router.push(`/org/${nextOrgId}`);
          }
        }}
        className="h-9 rounded-lg border border-[#dce4e0] bg-white px-3 text-xs font-medium text-[#102325] focus:border-[#0d6e52] focus:outline-2 focus:outline-[#0d6e52]/20"
      >
        {organizations.map((org) => (
          <option key={org.id} value={org.id}>
            {org.name} ({org.role})
          </option>
        ))}
      </select>
      {activeOrg ? (
        <Badge
          variant={
            activeOrg.verificationStatus === "verified" ? "available" : "draft"
          }
        >
          {activeOrg.verificationStatus === "verified"
            ? "Verified Org"
            : "Unverified Org"}
        </Badge>
      ) : null}
    </div>
  );
}
