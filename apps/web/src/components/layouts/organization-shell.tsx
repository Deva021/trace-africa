"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { getOrganizationNavItems } from "@/lib/config/navigation";
import { Badge } from "@/components/ui/badge";
import { OrganizationSwitcher } from "@/components/shared/organization-switcher";
import { WalletStatus } from "@/components/shared/wallet-status";
import { SignOutButton } from "@/features/auth/components/sign-out-button";
import type {
  OrganizationSummary,
  WalletConnectionSummary,
} from "@/lib/types/domain";

export interface OrganizationShellProps {
  children: React.ReactNode;
  /** Active memberships of the signed-in user, loaded on the server. */
  organizations?: readonly OrganizationSummary[];
  wallet?: WalletConnectionSummary;
  user?: { email: string | null } | null;
}

/** Responsive B2B tenant workspace shell centered on batch lifecycle and wallet separation. */
export function OrganizationShell({
  children,
  organizations = [],
  wallet = { state: "unlinked" },
  user = null,
}: OrganizationShellProps) {
  const pathname = usePathname();
  const params = useParams<{ orgId?: string }>();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  // The URL only selects among the user's own memberships; an unknown id selects
  // nothing (and the page itself responds 404).
  const activeOrg = organizations.find((org) => org.id === params?.orgId) ?? null;
  const navItems = getOrganizationNavItems(activeOrg?.id ?? null, activeOrg?.role ?? null);

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f9f8] text-[#102325]">
      <header className="sticky top-0 z-30 border-b border-[#dce4e0] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-expanded={sidebarOpen}
              aria-controls="org-sidebar"
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="inline-flex h-9 items-center rounded-lg border border-[#dce4e0] bg-white px-3 text-xs font-medium text-[#102325] lg:hidden"
            >
              {sidebarOpen ? "Close Nav" : "Workspace Menu"}
            </button>
            <Link
              href="/"
              className="flex items-center gap-2 text-base font-bold tracking-tight text-[#102325]"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#0d6e52] text-xs font-bold text-white"
              >
                TA
              </span>
              <span>TraceAfrica</span>
            </Link>
            <Badge variant="neutral" className="hidden sm:inline-flex">
              Organization Portal
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <OrganizationSwitcher
              organizations={organizations}
              activeOrgId={activeOrg?.id ?? null}
            />
            <WalletStatus wallet={wallet} />
            {user ? <SignOutButton /> : null}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <aside
          id="org-sidebar"
          aria-label="Organization navigation"
          className={cn(
            "w-64 shrink-0 border-r border-[#dce4e0] bg-white px-4 py-5",
            sidebarOpen ? "block" : "hidden lg:block",
          )}
        >
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#546869]">
            Traceability Operations
          </p>
          <nav className="mt-3 space-y-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              if (item.disabled) {
                return (
                  <span
                    key={item.id}
                    aria-disabled="true"
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-[#7c8e8f]"
                  >
                    <span>{item.label}</span>
                    <span className="text-[10px] uppercase tracking-wide text-[#94a3b8]">
                      Soon
                    </span>
                  </span>
                );
              }
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={cn(
                    "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-[#ebf7f2] text-[#0d6e52]"
                      : "text-[#36494a] hover:bg-[#f2f5f3]",
                  )}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 rounded-xl border border-[#e2d4be] bg-[#faf5ec] p-3 text-xs text-[#6d491d]">
            <p className="font-semibold">Authority boundary</p>
            <p className="mt-1 leading-relaxed">
              Web role controls workspace edits; on-chain batch, transform, and
              custody actions require the bound Solana authority wallet.
            </p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
