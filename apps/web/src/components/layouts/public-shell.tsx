"use client";

import * as React from "react";
import Link from "next/link";
import { PUBLIC_NAV_ITEMS } from "@/lib/config/navigation";
import { Badge } from "@/components/ui/badge";
import { SignOutButton } from "@/features/auth/components/sign-out-button";

export interface PublicShellProps {
  children: React.ReactNode;
  user?: { email: string | null } | null;
}

/** Responsive public shell for landing pages and anonymous QR product passports. */
export function PublicShell({ children, user = null }: PublicShellProps) {
  const [menuOpen, setMenuOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f9f8] text-[#102325]">
      <header className="sticky top-0 z-30 border-b border-[#dce4e0] bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 text-lg font-bold tracking-tight text-[#102325]"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#102325] text-xs font-bold text-[#4ade80]"
              >
                TA
              </span>
              <span>
                TraceAfrica<span className="text-[#c4965a]">.</span>
              </span>
            </Link>
            <Badge variant="available" className="hidden sm:inline-flex">
              Public · Devnet Foundation
            </Badge>
          </div>

          <nav aria-label="Public navigation" className="hidden items-center gap-6 md:flex">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="text-sm font-medium text-[#36494a] transition-colors hover:text-[#0d6e52]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/api/health"
              className="hidden rounded-lg border border-[#dce4e0] bg-white px-3 py-1.5 text-xs font-medium text-[#102325] hover:bg-[#f2f5f3] sm:inline-flex"
            >
              System Health
            </Link>
            {user ? (
              <>
                <Link
                  href="/account"
                  className="hidden max-w-[180px] truncate rounded-lg bg-[#ebf7f2] px-3 py-1.5 text-xs font-semibold text-[#0d6e52] hover:bg-[#dcf2e8] sm:inline-flex"
                  title={user.email ?? "Account"}
                >
                  {user.email ?? "Account"}
                </Link>
                <div className="hidden sm:block">
                  <SignOutButton />
                </div>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden rounded-lg border border-[#dce4e0] bg-white px-3 py-1.5 text-xs font-medium text-[#102325] hover:bg-[#f2f5f3] sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="hidden rounded-lg bg-[#0d6e52] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0a5741] sm:inline-flex"
                >
                  Register
                </Link>
              </>
            )}
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="public-mobile-nav"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="inline-flex h-9 items-center rounded-lg border border-[#dce4e0] bg-white px-3 text-xs font-medium text-[#102325] md:hidden"
            >
              {menuOpen ? "Close" : "Menu"}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            id="public-mobile-nav"
            aria-label="Mobile public navigation"
            className="border-t border-[#eef2ef] bg-white px-4 py-3 md:hidden"
          >
            <ul className="flex flex-col gap-2">
              {PUBLIC_NAV_ITEMS.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-lg px-3 py-2 text-sm font-medium text-[#102325] hover:bg-[#f2f5f3]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
              {user ? (
                <li className="mt-1 flex items-center justify-between gap-2 border-t border-[#eef2ef] pt-2">
                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className="truncate rounded-lg bg-[#ebf7f2] px-3 py-2 text-xs font-semibold text-[#0d6e52]"
                  >
                    {user.email ?? "Account"}
                  </Link>
                  <SignOutButton className="px-3 py-2 text-sm" />
                </li>
              ) : (
                <li className="mt-1 flex gap-2 border-t border-[#eef2ef] pt-2">
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="flex-1 rounded-lg border border-[#dce4e0] bg-white px-3 py-2 text-center text-sm font-medium text-[#102325] hover:bg-[#f2f5f3]"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/register"
                    onClick={() => setMenuOpen(false)}
                    className="flex-1 rounded-lg bg-[#0d6e52] px-3 py-2 text-center text-sm font-semibold text-white hover:bg-[#0a5741]"
                  >
                    Register
                  </Link>
                </li>
              )}
            </ul>
          </nav>
        ) : null}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#dce4e0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-3 px-4 py-6 text-xs text-[#4a5d5e] sm:flex-row sm:items-center sm:px-6">
          <p>
            <strong className="font-semibold text-[#102325]">TraceAfrica</strong> ·
            Verifiable origin. Shared custody. Trusted trade.
          </p>
          <p>
            MIT Open Source · Solana Devnet Hackathon Foundation · No private
            keys or unverified claims published
          </p>
        </div>
      </footer>
    </div>
  );
}
