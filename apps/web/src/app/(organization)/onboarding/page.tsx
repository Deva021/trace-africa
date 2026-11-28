import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/features/auth/server/session";
import { OrganizationProfileForm } from "@/features/organizations/components/organization-profile-form";
import { buildCountryOptions } from "@/features/organizations/countries";

export const metadata: Metadata = { title: "Create an organization" };

export default async function OnboardingPage() {
  await requireUser("/onboarding");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">Organization onboarding</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#102325]">Create your organization</h1>
        <p className="mt-2 text-sm text-[#4a5d5e]">
          Register the cooperative, collector, processor, exporter or importer you work for. You will become its first
          Owner and can invite your team afterwards.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Organization details</CardTitle>
          <CardDescription>
            New organizations start as <strong>self-registered</strong> (not verified). Platform verification is a
            separate review step, and no Solana wallet is needed to get started.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* A fresh id per page load: resubmitting the same form returns the same organization. */}
          <OrganizationProfileForm mode="create" requestId={randomUUID()} countryOptions={buildCountryOptions()} />
        </CardContent>
      </Card>
    </div>
  );
}
