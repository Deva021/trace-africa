import { z } from "zod";

// Shared by Client Components (instant feedback) and Server Actions (authoritative).
// Limits mirror the CHECK constraints on public.organizations and
// public.organization_invitations, which remain the final authority.

/** ISO 3166-1 alpha-2 country codes (249 officially assigned). */
export const ISO_COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO " +
  "JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR " +
  "MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO " +
  "RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV " +
  "TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

const COUNTRY_CODES = new Set(ISO_COUNTRY_CODES);

export function isIsoCountryCode(value: string): boolean {
  return COUNTRY_CODES.has(value);
}

/** Trims; empty input becomes undefined, otherwise it must satisfy `inner`. */
function optionalText(inner: z.ZodType<string, string>) {
  return z
    .string()
    .optional()
    .transform((value) => {
      const trimmed = (value ?? "").trim();
      return trimmed.length === 0 ? undefined : trimmed;
    })
    .pipe(inner.optional());
}

export const organizationProfileSchema = z.object({
  name: z
    .string({ error: "Enter the organization name." })
    .trim()
    .min(2, { error: "Use at least 2 characters." })
    .max(200, { error: "Use at most 200 characters." }),
  legalName: optionalText(
    z.string().min(2, { error: "Use at least 2 characters, or leave it empty." }).max(300, { error: "Use at most 300 characters." }),
  ),
  countryCode: optionalText(
    z
      .string()
      .transform((value) => value.toUpperCase())
      .refine(isIsoCountryCode, { error: "Choose a country from the list." }),
  ),
  registrationNumber: optionalText(z.string().max(100, { error: "Use at most 100 characters." })),
});

export type OrganizationProfileInput = z.input<typeof organizationProfileSchema>;
export type OrganizationProfile = z.output<typeof organizationProfileSchema>;
export type OrganizationProfileField = keyof OrganizationProfileInput;

export const organizationRoleSchema = z.enum(["owner", "editor", "viewer"], { error: "Choose a role." });
export const membershipStatusSchema = z.enum(["active", "suspended", "removed"]);

const emailField = z
  .string({ error: "Enter an email address." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(254, { error: "Email address is too long." }));

export const invitationSchema = z
  .object({
    organizationId: z.uuid({ error: "Unknown organization." }),
    email: emailField,
    role: organizationRoleSchema,
    confirmOwner: z.boolean(),
  })
  .refine((value) => value.role !== "owner" || value.confirmOwner, {
    error: "Confirm that this person should get full Owner control.",
    path: ["confirmOwner"],
  });

export type InvitationField = "email" | "role" | "confirmOwner";

/** 32 random bytes, base64url without padding: exactly 43 characters. */
export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, { error: "This invitation link is not valid." });

const memberTarget = {
  organizationId: z.uuid(),
  membershipId: z.uuid(),
};

export const memberActionSchema = z.discriminatedUnion("intent", [
  z
    .object({ intent: z.literal("change_role"), ...memberTarget, role: organizationRoleSchema, confirmOwner: z.boolean() })
    .refine((value) => value.role !== "owner" || value.confirmOwner, {
      error: "Confirm that this member should get full Owner control.",
      path: ["confirmOwner"],
    }),
  z.object({ intent: z.literal("suspend"), ...memberTarget }),
  z.object({ intent: z.literal("reactivate"), ...memberTarget }),
  z.object({ intent: z.literal("remove"), ...memberTarget }),
]);

export type MemberAction = z.output<typeof memberActionSchema>;

/** First error message per field, for inline form feedback. */
export function fieldErrors<Field extends string>(error: z.ZodError, fields: readonly Field[]): Partial<Record<Field, string>> {
  const flattened = z.flattenError(error) as { fieldErrors: Partial<Record<string, string[]>> };
  const result: Partial<Record<Field, string>> = {};
  for (const field of fields) {
    const message = flattened.fieldErrors[field]?.[0];
    if (message) {
      result[field] = message;
    }
  }
  return result;
}

export const ORGANIZATION_PROFILE_FIELDS = ["name", "legalName", "countryCode", "registrationNumber"] as const;
export const INVITATION_FIELDS = ["email", "role", "confirmOwner"] as const;
