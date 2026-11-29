"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { getOrganizationNavItems } from "@/lib/config/navigation";
import { BrandLogo } from "@/components/shared/brand-logo";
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
  wallet,
  user = null,
}: OrganizationShellProps) {
  const pathname = usePathname();
  const params = useParams<{ orgId?: string }>();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  const activeOrg = organizations.find((org) => org.id === params?.orgId) ?? null;
  const navItems = getOrganizationNavItems(activeOrg?.id ?? null, activeOrg?.role ?? null);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F3E9] text-[#202725]">
      <header className="sticky top-0 z-30 border-b border-[#DDD5C3] bg-[#F7F3E9]/92 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-expanded={sidebarOpen}
              aria-controls="org-sidebar"
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-[#DDD5C3] bg-[#FCFBF7] px-3 text-xs font-medium text-[#202725] transition-colors hover:bg-[#EFE9DA] lg:hidden"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                {sidebarOpen ? (
                  <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" strokeLinecap="round" />
                ) : (
                  <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" strokeLinecap="round" />
                )}
              </svg>
              <span>{sidebarOpen ? "Close" : "Menu"}</span>
            </button>

            <Link
              href="/"
              className="flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#143D32]"
            >
              <BrandLogo surface="light" size="md" />
            </Link>

            <span aria-hidden="true" className="hidden text-[#C4965A] sm:inline">
              /
            </span>
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.09em] text-[#4F5A56] sm:inline">
              Workspace
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <OrganizationSwitcher
              organizations={organizations}
              activeOrgId={activeOrg?.id ?? null}
            />
            {wallet ? <WalletStatus wallet={wallet} /> : null}
            {user ? <SignOutButton /> : null}
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        <div aria-hidden="true" className="ta-hatch-rail hidden flex-1 lg:block" />

        <div className="flex w-full max-w-[1240px] flex-col border-[#DDD5C3] lg:border-x">
          <div
            aria-hidden="true"
            className="ta-ruler-band h-3 w-full border-b border-[#DDD5C3] bg-[#FCFBF7]"
          />

          <div className="flex flex-1 flex-col lg:flex-row">
            <aside
              id="org-sidebar"
              aria-label="Organization navigation"
              className={cn(
                "w-full shrink-0 border-b border-[#DDD5C3] bg-[#FAF6EC] px-4 py-6 lg:w-64 lg:border-r lg:border-b-0",
                sidebarOpen ? "block" : "hidden lg:block",
              )}
            >
          <div className="flex items-center gap-2 px-2.5">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[1px] bg-[#C4965A]" />
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-[#4F5A56]">
              Operations
            </p>
          </div>

          <nav className="mt-3 space-y-1">
            {navItems.map((item) => {
              const active =
                item.href === "/account"
                  ? pathname === "/account"
                  : item.href === `/org/${activeOrg?.id}`
                    ? pathname === item.href
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);

              if (item.disabled) {
                return (
                  <span
                    key={item.id}
                    aria-disabled="true"
                    className="flex min-h-[38px] items-center justify-between rounded-md px-3 py-2 text-sm text-[#858F8B]"
                  >
                    <span>{item.label}</span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9A9587]">
                      Planned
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
                    "flex min-h-[38px] items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150",
                    active
                      ? "bg-[#143D32] text-[#F7F3E9] shadow-[0_1px_2px_rgba(20,61,50,0.18)]"
                      : "text-[#3C4643] hover:bg-[#EFE9DA] hover:text-[#202725]",
                  )}
                >
                  <span>{item.label}</span>
                  {active ? (
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-[1px] bg-[#C4965A]" />
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 rounded-lg border border-[#DDD5C3] bg-[#FCFBF7] p-3.5 text-xs text-[#4F5A56]">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.09em] text-[#8C6330]">
              Signing Boundary
            </p>
            <p className="mt-1.5 leading-relaxed">
              Web roles control workspace access; on-chain actions require the bound Solana authority wallet.
            </p>
          </div>
        </aside>

            <main className="min-w-0 flex-1 bg-[#F7F3E9] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
              {children}
            </main>
          </div>
        </div>

        <div aria-hidden="true" className="ta-hatch-rail hidden flex-1 lg:block" />
      </div>
    </div>
  );
}
