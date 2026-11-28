import { z } from "zod";
import { isIsoCountryCode } from "@/features/organizations/schemas";
import {
  COFFEE_FORMS,
  COFFEE_PROCESSING_METHODS,
  COFFEE_SPECIES,
  COMMODITY_CATALOG,
  DECLARED_SOURCE_TYPES,
  EVIDENCE_DOCUMENT_TYPES,
  MAX_DECLARED_SOURCES,
  MINERAL_PHYSICAL_FORMS,
  SOURCE_TYPES_BY_COMMODITY,
  type QuantityUnit,
} from "./catalog";

// Source-lot validation shared by the form (instant feedback) and the Server
// Actions (authoritative). The database repeats these rules in
// private.commodity_details_error and table constraints.

const MAX_YEAR = () => new Date().getUTCFullYear() + 1;
const todayUtc = () => new Date().toISOString().slice(0, 10);

/** Required trimmed text. */
const text = (min: number, max: number, label: string) =>
  z
    .string({ error: `Enter ${label}.` })
    .trim()
    .min(min, { error: min <= 1 ? `Enter ${label}.` : `Use at least ${min} characters.` })
    .max(max, { error: `Use at most ${max} characters.` });

/** Optional trimmed text: empty becomes undefined. */
const optionalText = (max: number) =>
  z
    .string()
    .optional()
    .transform((value) => {
      const trimmed = (value ?? "").trim();
      return trimmed.length === 0 ? undefined : trimmed;
    })
    .pipe(z.string().max(max, { error: `Use at most ${max} characters.` }).optional());

const countryCode = z
  .string({ error: "Choose a country." })
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(isIsoCountryCode, { error: "Choose a country from the list." });

const optionalCountryCode = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = (value ?? "").trim().toUpperCase();
    return trimmed.length === 0 ? undefined : trimmed;
  })
  .pipe(z.string().refine(isIsoCountryCode, { error: "Choose a country from the list." }).optional());

const pastDate = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = (value ?? "").trim();
    return trimmed.length === 0 ? undefined : trimmed;
  })
  .pipe(
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Use the format YYYY-MM-DD." })
      .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), { error: "Enter a real date." })
      .refine((value) => value >= "1900-01-01" && value <= todayUtc(), { error: "The date cannot be in the future." })
      .optional(),
  );

/**
 * Exact decimal quantity as a string: up to 9 integer and 6 fractional digits,
 * greater than zero. Strings avoid binary floating point end to end; the database
 * stores numeric(15,6) and quantity * 10^6 fits an on-chain u64.
 */
export const quantitySchema = z
  .string({ error: "Enter a quantity." })
  .trim()
  .regex(/^\d{1,9}(\.\d{1,6})?$/, { error: "Enter a number with at most 9 digits before and 6 after the decimal point." })
  .refine((value) => /[1-9]/.test(value), { error: "The quantity must be greater than zero." });

const optionalInt = (min: number, max: number, label: string) =>
  z
    .number({ error: `${label} must be a whole number.` })
    .int({ error: `${label} must be a whole number.` })
    .min(min, { error: `${label} must be at least ${min}.` })
    .max(max, { error: `${label} must be at most ${max}.` })
    .optional();

export const coffeeDetailsSchema = z
  .object({
    coffee_form: z.enum(COFFEE_FORMS, { error: "Choose the coffee form." }),
    processing_method: z.enum(COFFEE_PROCESSING_METHODS, { error: "Choose the processing method." }),
    harvest_year: z
      .number({ error: "Enter the harvest year." })
      .int({ error: "Enter the harvest year." })
      .min(1950, { error: "The harvest year must be 1950 or later." })
      .refine((year) => year <= MAX_YEAR(), { error: "The harvest year is too far in the future." }),
    species: z.enum(COFFEE_SPECIES).optional(),
    variety: optionalText(100),
    quality_grade: optionalText(50),
    altitude_min_m: optionalInt(0, 6000, "Minimum altitude"),
    altitude_max_m: optionalInt(0, 6000, "Maximum altitude"),
    certifications: z.array(text(1, 100, "a certification")).min(1).max(10, { error: "List at most 10 certifications." }).optional(),
    processing_notes: optionalText(1000),
  })
  .strict()
  .refine(
    (details) =>
      details.altitude_min_m === undefined || details.altitude_max_m === undefined || details.altitude_min_m <= details.altitude_max_m,
    { error: "The minimum altitude must not exceed the maximum.", path: ["altitude_max_m"] },
  );

const assaySchema = z
  .object({
    laboratory: optionalText(200),
    report_reference: optionalText(100),
    assay_date: pastDate,
    result_summary: optionalText(1000),
  })
  .strict()
  .transform((assay) => {
    const entries = Object.entries(assay).filter(([, value]) => value !== undefined);
    return entries.length === 0 ? undefined : (Object.fromEntries(entries) as typeof assay);
  });

export const mineralDetailsSchema = z
  .object({
    mineral_type: text(2, 100, "the mineral type"),
    physical_form: z.enum(MINERAL_PHYSICAL_FORMS, { error: "Choose the physical form." }),
    grade_or_purity: optionalText(100),
    assay: assaySchema.optional(),
    license_reference: optionalText(100),
    handling_notes: optionalText(2000),
  })
  .strict();

export const declaredSourceSchema = z
  .object({
    id: z.uuid().optional(),
    source_type: z.enum(DECLARED_SOURCE_TYPES, { error: "Choose the source type." }),
    name: text(1, 200, "the source name"),
    country_code: optionalCountryCode,
    region: optionalText(200),
    locality: optionalText(200),
    external_reference: optionalText(200),
    notes: optionalText(2000),
  })
  .strict();

export type DeclaredSourceInput = z.output<typeof declaredSourceSchema>;

const commonLotFields = {
  organizationId: z.uuid({ error: "Unknown organization." }),
  name: text(2, 200, "a lot name"),
  reference: z
    .string()
    .optional()
    .transform((value) => {
      const trimmed = (value ?? "").trim();
      return trimmed.length === 0 ? undefined : trimmed;
    })
    .pipe(
      z
        .string()
        .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/, {
          error: "Use up to 64 letters, digits, '.', '_', '/' or '-', starting with a letter or digit.",
        })
        .optional(),
    ),
  originCountryCode: countryCode,
  originRegion: optionalText(200),
  originLocality: optionalText(200),
  quantity: quantitySchema,
  productionPeriodStart: pastDate,
  productionPeriodEnd: pastDate,
  notes: optionalText(4000),
};

function unitEnum(units: readonly QuantityUnit[]) {
  return z.enum(units as [QuantityUnit, ...QuantityUnit[]], { error: "Choose a unit allowed for this commodity." });
}

function sourcesFor(commodity: "coffee" | "mineral") {
  const allowed: readonly string[] = SOURCE_TYPES_BY_COMMODITY[commodity];
  return z
    .array(
      declaredSourceSchema.refine((source) => allowed.includes(source.source_type), {
        error: "This source type does not apply to this commodity.",
        path: ["source_type"],
      }),
    )
    .max(MAX_DECLARED_SOURCES, { error: `Declare at most ${MAX_DECLARED_SOURCES} sources.` });
}

export const sourceLotInputSchema = z
  .discriminatedUnion("commodityCode", [
    z.object({
      commodityCode: z.literal("coffee"),
      ...commonLotFields,
      quantityUnit: unitEnum(COMMODITY_CATALOG.coffee.allowedUnits),
      details: coffeeDetailsSchema,
      sources: sourcesFor("coffee"),
    }),
    z.object({
      commodityCode: z.literal("mineral"),
      ...commonLotFields,
      quantityUnit: unitEnum(COMMODITY_CATALOG.mineral.allowedUnits),
      details: mineralDetailsSchema,
      sources: sourcesFor("mineral"),
    }),
  ], { error: "Choose coffee or mineral." })
  .refine(
    (lot) => !lot.productionPeriodStart || !lot.productionPeriodEnd || lot.productionPeriodStart <= lot.productionPeriodEnd,
    { error: "The end date must not be before the start date.", path: ["productionPeriodEnd"] },
  );

export type SourceLotInput = z.output<typeof sourceLotInputSchema>;

// ---------------------------------------------------------------- form mapping

/** Flat form field names used by the source-lot form. */
export const SOURCE_LOT_FORM_FIELDS = [
  "commodityCode", "name", "reference", "originCountryCode", "originRegion", "originLocality",
  "quantity", "quantityUnit", "productionPeriodStart", "productionPeriodEnd", "notes",
  "coffeeForm", "processingMethod", "harvestYear", "species", "variety", "qualityGrade",
  "altitudeMin", "altitudeMax", "certifications", "processingNotes",
  "mineralType", "physicalForm", "gradeOrPurity", "assayLaboratory", "assayReportReference",
  "assayDate", "assayResultSummary", "licenseReference", "handlingNotes", "sources",
] as const;
export type SourceLotFormField = (typeof SOURCE_LOT_FORM_FIELDS)[number];
export type SourceLotFormValues = Partial<Record<SourceLotFormField, string>>;

const DETAIL_FIELD_TO_FORM: Record<string, SourceLotFormField> = {
  coffee_form: "coffeeForm",
  processing_method: "processingMethod",
  harvest_year: "harvestYear",
  species: "species",
  variety: "variety",
  quality_grade: "qualityGrade",
  altitude_min_m: "altitudeMin",
  altitude_max_m: "altitudeMax",
  certifications: "certifications",
  processing_notes: "processingNotes",
  mineral_type: "mineralType",
  physical_form: "physicalForm",
  grade_or_purity: "gradeOrPurity",
  license_reference: "licenseReference",
  handling_notes: "handlingNotes",
};
const ASSAY_FIELD_TO_FORM: Record<string, SourceLotFormField> = {
  laboratory: "assayLaboratory",
  report_reference: "assayReportReference",
  assay_date: "assayDate",
  result_summary: "assayResultSummary",
};

/** "12" -> 12; anything else is passed through so validation reports it. */
function intOrRaw(value: string | undefined): number | string | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  return /^-?\d+$/.test(value.trim()) ? Number(value.trim()) : value;
}

function listOrUndefined(value: string | undefined): string[] | undefined {
  const items = (value ?? "").split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
  return items.length === 0 ? undefined : items;
}

function parseSources(raw: string | undefined): unknown {
  if (!raw || raw.trim() === "") return [];
  try {
    return JSON.parse(raw);
  } catch {
    return "invalid";
  }
}

/** Builds the validation input from flat form values (strings only). */
export function sourceLotFormToInput(organizationId: string, values: SourceLotFormValues): unknown {
  const v = (key: SourceLotFormField) => values[key];
  const commodityCode = v("commodityCode");
  const details =
    commodityCode === "coffee"
      ? {
          coffee_form: v("coffeeForm") || undefined,
          processing_method: v("processingMethod") || undefined,
          harvest_year: intOrRaw(v("harvestYear")),
          species: v("species") || undefined,
          variety: v("variety"),
          quality_grade: v("qualityGrade"),
          altitude_min_m: intOrRaw(v("altitudeMin")),
          altitude_max_m: intOrRaw(v("altitudeMax")),
          certifications: listOrUndefined(v("certifications")),
          processing_notes: v("processingNotes"),
        }
      : commodityCode === "mineral"
        ? {
            mineral_type: v("mineralType"),
            physical_form: v("physicalForm") || undefined,
            grade_or_purity: v("gradeOrPurity"),
            assay: {
              laboratory: v("assayLaboratory"),
              report_reference: v("assayReportReference"),
              assay_date: v("assayDate"),
              result_summary: v("assayResultSummary"),
            },
            license_reference: v("licenseReference"),
            handling_notes: v("handlingNotes"),
          }
        : {};
  return {
    commodityCode,
    organizationId,
    name: v("name"),
    reference: v("reference"),
    originCountryCode: v("originCountryCode"),
    originRegion: v("originRegion"),
    originLocality: v("originLocality"),
    quantity: v("quantity"),
    quantityUnit: v("quantityUnit"),
    productionPeriodStart: v("productionPeriodStart"),
    productionPeriodEnd: v("productionPeriodEnd"),
    notes: v("notes"),
    details: stripUndefined(details),
    sources: parseSources(v("sources")),
  };
}

function stripUndefined(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}

/** Maps validation issues to form field names ("sources.2.name" for source rows). */
export function sourceLotFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const [first, second, third] = issue.path;
    let field: string | undefined;
    if (first === "details" && typeof second === "string") {
      field = second === "assay" && typeof third === "string" ? ASSAY_FIELD_TO_FORM[third] : DETAIL_FIELD_TO_FORM[second];
      field ??= second === "assay" ? "assayLaboratory" : undefined;
    } else if (first === "sources") {
      field = typeof second === "number" ? `sources.${second}.${String(third ?? "name")}` : "sources";
    } else if (typeof first === "string") {
      field = first === "organizationId" ? undefined : first;
    }
    if (issue.path.length === 0 || (first === "details" && second === undefined)) {
      field = "commodityCode";
    }
    if (field && !result[field]) {
      result[field] = issue.message;
    }
  }
  return result;
}

/** Arguments for the create_source_lot / update_source_lot RPCs. */
export function toSourceLotRpcFields(lot: SourceLotInput) {
  return {
    p_name: lot.name,
    p_reference: lot.reference,
    p_origin_country_code: lot.originCountryCode,
    p_origin_region: lot.originRegion,
    p_origin_locality: lot.originLocality,
    p_quantity: lot.quantity,
    p_quantity_unit: lot.quantityUnit,
    p_production_period_start: lot.productionPeriodStart,
    p_production_period_end: lot.productionPeriodEnd,
    p_notes: lot.notes,
    // Optional fields that are undefined are omitted by JSON serialization.
    p_details: lot.details,
    p_sources: lot.sources,
  };
}

// ---------------------------------------------------------------- evidence

export const evidenceUploadSchema = z.object({
  organizationId: z.uuid(),
  batchId: z.uuid({ error: "Unknown lot." }),
  documentType: z.enum(EVIDENCE_DOCUMENT_TYPES, { error: "Choose the document type." }),
  description: optionalText(1000),
  sourceDeclarationId: z
    .string()
    .optional()
    .transform((value) => (value && value.trim() !== "" ? value.trim() : undefined))
    .pipe(z.uuid({ error: "Unknown declared source." }).optional()),
});

/** Stored lot → flat form values (for the edit form). */
export function sourceLotToFormValues(lot: {
  commodity_code: string;
  name: string;
  reference: string;
  origin_country_code: string;
  origin_region: string | null;
  origin_locality: string | null;
  quantity_text: string;
  quantity_unit: string;
  production_period_start: string | null;
  production_period_end: string | null;
  notes: string | null;
  details: unknown;
}): SourceLotFormValues {
  const d = (lot.details && typeof lot.details === "object" ? lot.details : {}) as Record<string, unknown>;
  const s = (value: unknown) => (value === undefined || value === null ? "" : String(value));
  const assay = (d.assay && typeof d.assay === "object" ? d.assay : {}) as Record<string, unknown>;
  return {
    commodityCode: lot.commodity_code,
    name: lot.name,
    reference: lot.reference,
    originCountryCode: lot.origin_country_code,
    originRegion: s(lot.origin_region),
    originLocality: s(lot.origin_locality),
    // numeric::text keeps trailing zeros ("12.500000"); show the shortest exact form.
    quantity: lot.quantity_text.includes(".") ? lot.quantity_text.replace(/0+$/, "").replace(/\.$/, "") : lot.quantity_text,
    quantityUnit: lot.quantity_unit,
    productionPeriodStart: s(lot.production_period_start),
    productionPeriodEnd: s(lot.production_period_end),
    notes: s(lot.notes),
    coffeeForm: s(d.coffee_form),
    processingMethod: s(d.processing_method),
    harvestYear: s(d.harvest_year),
    species: s(d.species),
    variety: s(d.variety),
    qualityGrade: s(d.quality_grade),
    altitudeMin: s(d.altitude_min_m),
    altitudeMax: s(d.altitude_max_m),
    certifications: Array.isArray(d.certifications) ? d.certifications.join(", ") : "",
    processingNotes: s(d.processing_notes),
    mineralType: s(d.mineral_type),
    physicalForm: s(d.physical_form),
    gradeOrPurity: s(d.grade_or_purity),
    assayLaboratory: s(assay.laboratory),
    assayReportReference: s(assay.report_reference),
    assayDate: s(assay.assay_date),
    assayResultSummary: s(assay.result_summary),
    licenseReference: s(d.license_reference),
    handlingNotes: s(d.handling_notes),
  };
}

/** "12.500000" → "12.5"; integers unchanged. Display/edit only; storage stays exact. */
export function formatQuantity(quantityText: string): string {
  return quantityText.includes(".") ? quantityText.replace(/0+$/, "").replace(/\.$/, "") : quantityText;
}
