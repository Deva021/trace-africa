import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { PageContainer } from "@/components/layouts/page-container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Eyebrow } from "@/components/ui/eyebrow";
import { requireUser } from "@/features/auth/server/session";
import { OrganizationProfileForm } from "@/features/organizations/components/organization-profile-form";
import { buildCountryOptions } from "@/features/organizations/countries";

export const metadata: Metadata = { title: "Create an organization" };

export default async function OnboardingPage() {
  await requireUser("/onboarding");

  return (
    <PageContainer width="narrow">
      <header className="space-y-2 border-b border-[#DDD5C3] pb-6">
        <Link
          href="/account"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#143D32] underline-offset-4 hover:underline"
        >
          ← Back to account
        </Link>
        <div className="pt-1">
          <Eyebrow tone="copper">Organization Onboarding</Eyebrow>
        </div>
        <h1 className="pt-1 text-3xl font-medium tracking-[-0.03em] text-[#202725]">
          Create your organization
        </h1>
        <p className="text-sm leading-relaxed text-[#4F5A56]">
          Register the cooperative, collector, processor, exporter, or importer you work for. You will become its first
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
    </PageContainer>
  );
}
