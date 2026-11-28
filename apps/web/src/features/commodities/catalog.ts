/**
 * Commodity catalog and controlled vocabularies (T2.1).
 *
 * The database is authoritative: `public.commodities` and the enums in
 * supabase/migrations/20261129090000_commodity_source_lots_evidence.sql. These
 * constants mirror them for forms and validation, and tests/commodities.test.mjs
 * fails if the two drift apart.
 *
 * Extending: add a commodity row + details schema in a new migration
 * (`private.commodity_details_error`), then add its entry and Zod schema here.
 * Adding a controlled value (e.g. a processing method) needs both the SQL list and
 * the array below.
 */

export const COMMODITY_CODES = ["coffee", "mineral", "sesame"] as const;
export type CommodityCategory = (typeof COMMODITY_CODES)[number];

/** Categories with a validated details schema that lots can be created for. */
export const LOT_COMMODITY_CODES = ["coffee", "mineral"] as const;
export type LotCommodityCode = (typeof LOT_COMMODITY_CODES)[number];

export const QUANTITY_UNITS = ["kg", "g", "t", "lb", "ct"] as const;
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

export const QUANTITY_UNIT_LABELS: Record<QuantityUnit, string> = {
  kg: "kilograms (kg)",
  g: "grams (g)",
  t: "metric tonnes (t)",
  lb: "pounds (lb)",
  ct: "carats (ct)",
};

export type CommodityDefinition = {
  code: CommodityCategory;
  label: string;
  commodityClass: "agricultural" | "mineral";
  description: string;
  allowedUnits: readonly QuantityUnit[];
  lotCreationEnabled: boolean;
  detailsSchemaVersion: number;
};

export const COMMODITY_CATALOG: Record<CommodityCategory, CommodityDefinition> = {
  coffee: {
    code: "coffee",
    label: "Coffee",
    commodityClass: "agricultural",
    description: "Coffee lots: cherry, parchment, green or roasted.",
    allowedUnits: ["kg", "t", "lb"],
    lotCreationEnabled: true,
    detailsSchemaVersion: 1,
  },
  mineral: {
    code: "mineral",
    label: "Mineral / gemstone",
    commodityClass: "mineral",
    description: "Ores, concentrates, metals and gemstones.",
    allowedUnits: ["kg", "g", "t", "ct"],
    lotCreationEnabled: true,
    detailsSchemaVersion: 1,
  },
  sesame: {
    code: "sesame",
    label: "Sesame",
    commodityClass: "agricultural",
    description: "Sesame seed lots. The detailed record format is planned; creating sesame lots is not enabled yet.",
    allowedUnits: ["kg", "t"],
    lotCreationEnabled: false,
    detailsSchemaVersion: 1,
  },
};

export function isLotCommodityCode(value: unknown): value is LotCommodityCode {
  return typeof value === "string" && (LOT_COMMODITY_CODES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------- coffee
export const COFFEE_FORMS = ["fresh_cherry", "dried_cherry", "parchment", "green", "roasted"] as const;
export const COFFEE_FORM_LABELS: Record<(typeof COFFEE_FORMS)[number], string> = {
  fresh_cherry: "Fresh cherry",
  dried_cherry: "Dried cherry",
  parchment: "Parchment",
  green: "Green (exportable)",
  roasted: "Roasted",
};

export const COFFEE_PROCESSING_METHODS = ["washed", "natural", "honey", "semi_washed", "wet_hulled", "anaerobic", "other"] as const;
export const COFFEE_PROCESSING_LABELS: Record<(typeof COFFEE_PROCESSING_METHODS)[number], string> = {
  washed: "Washed",
  natural: "Natural (sun-dried)",
  honey: "Honey / pulped natural",
  semi_washed: "Semi-washed",
  wet_hulled: "Wet-hulled",
  anaerobic: "Anaerobic fermentation",
  other: "Other",
};

export const COFFEE_SPECIES = ["arabica", "robusta", "liberica", "excelsa", "other"] as const;
export const COFFEE_SPECIES_LABELS: Record<(typeof COFFEE_SPECIES)[number], string> = {
  arabica: "Arabica",
  robusta: "Robusta",
  liberica: "Liberica",
  excelsa: "Excelsa",
  other: "Other",
};

// ---------------------------------------------------------------- mineral
export const MINERAL_PHYSICAL_FORMS = ["ore", "concentrate", "alluvial", "rough", "cut_polished", "dore", "refined_metal", "powder", "other"] as const;
export const MINERAL_FORM_LABELS: Record<(typeof MINERAL_PHYSICAL_FORMS)[number], string> = {
  ore: "Ore",
  concentrate: "Concentrate",
  alluvial: "Alluvial material",
  rough: "Rough stone",
  cut_polished: "Cut and polished",
  dore: "Doré bar",
  refined_metal: "Refined metal",
  powder: "Powder",
  other: "Other",
};

/** Suggestions only; mineral_type accepts any declared name. */
export const MINERAL_TYPE_SUGGESTIONS = ["Gold", "Tantalum (coltan)", "Tin (cassiterite)", "Tungsten (wolframite)", "Copper", "Cobalt", "Opal", "Emerald", "Sapphire"] as const;

// ---------------------------------------------------------------- declared sources
export const DECLARED_SOURCE_TYPES = ["farm", "producer", "cooperative", "washing_station", "collector", "supplier", "mine", "mining_site", "trader", "other"] as const;
export type DeclaredSourceType = (typeof DECLARED_SOURCE_TYPES)[number];

export const SOURCE_TYPES_BY_COMMODITY: Record<LotCommodityCode, readonly DeclaredSourceType[]> = {
  coffee: ["farm", "producer", "cooperative", "washing_station", "collector", "supplier", "other"],
  mineral: ["mine", "mining_site", "collector", "supplier", "trader", "other"],
};

export const SOURCE_TYPE_LABELS: Record<DeclaredSourceType, string> = {
  farm: "Farm",
  producer: "Producer / farmer group",
  cooperative: "Cooperative",
  washing_station: "Washing station",
  collector: "Collector",
  supplier: "Supplier",
  mine: "Mine",
  mining_site: "Artisanal mining site",
  trader: "Trader",
  other: "Other",
};

export const MAX_DECLARED_SOURCES = 20;

// ---------------------------------------------------------------- evidence
export const EVIDENCE_DOCUMENT_TYPES = [
  "quality_report",
  "producer_document",
  "assay_report",
  "origin_declaration",
  "supplier_document",
  "license_permit",
  "certificate",
  "photo",
  "other",
] as const;
export type EvidenceDocumentType = (typeof EVIDENCE_DOCUMENT_TYPES)[number];

export const EVIDENCE_DOCUMENT_TYPE_LABELS: Record<EvidenceDocumentType, string> = {
  quality_report: "Quality report",
  producer_document: "Farm / producer document",
  assay_report: "Assay report",
  origin_declaration: "Origin declaration",
  supplier_document: "Supplier document",
  license_permit: "License / permit",
  certificate: "Certificate",
  photo: "Photo",
  other: "Other document",
};

export const LIFECYCLE_LABELS = {
  draft: "Draft",
  available: "Available",
  transfer_pending: "Transfer pending",
  consumed: "Consumed",
} as const;
