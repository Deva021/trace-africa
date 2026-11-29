"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import type { CountryOptions } from "@/features/organizations/countries";
import { createSourceLotAction, updateSourceLotAction, type SourceLotFormState } from "../actions";
import {
  COFFEE_FORM_LABELS,
  COFFEE_FORMS,
  COFFEE_PROCESSING_LABELS,
  COFFEE_PROCESSING_METHODS,
  COFFEE_SPECIES,
  COFFEE_SPECIES_LABELS,
  COMMODITY_CATALOG,
  MAX_DECLARED_SOURCES,
  MINERAL_FORM_LABELS,
  MINERAL_PHYSICAL_FORMS,
  MINERAL_TYPE_SUGGESTIONS,
  QUANTITY_UNIT_LABELS,
  SOURCE_TYPE_LABELS,
  SOURCE_TYPES_BY_COMMODITY,
  type DeclaredSourceType,
  type LotCommodityCode,
} from "../catalog";
import {
  sourceLotFieldErrors,
  sourceLotFormToInput,
  sourceLotInputSchema,
  type SourceLotFormField,
  type SourceLotFormValues,
} from "../schemas";

export type SourceRow = {
  key: string;
  id?: string;
  source_type: DeclaredSourceType | "";
  name: string;
  country_code: string;
  region: string;
  locality: string;
  external_reference: string;
  notes: string;
};

type Props =
  | { mode: "create"; organizationId: string; requestId: string; countryOptions: CountryOptions }
  | {
      mode: "edit";
      organizationId: string;
      batchId: string;
      expectedUpdatedAt: string;
      commodityCode: LotCommodityCode;
      countryOptions: CountryOptions;
      initialValues: SourceLotFormValues;
      initialSources: SourceRow[];
    };

const emptySource = (key: string): SourceRow => ({
  key,
  source_type: "",
  name: "",
  country_code: "",
  region: "",
  locality: "",
  external_reference: "",
  notes: "",
});

function CountrySelect({ id, name, value, defaultValue, onChange, options, error, emptyLabel }: {
  id: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  options: CountryOptions;
  error?: string;
  emptyLabel: string;
}) {
  return (
    <Select
      id={id}
      name={name}
      value={value}
      defaultValue={defaultValue}
      onChange={onChange ? (event) => onChange(event.target.value) : undefined}
      hasError={Boolean(error)}
      aria-describedby={error ? `${id}-error` : undefined}
    >
      <option value="">{emptyLabel}</option>
      <optgroup label="Africa">
        {options.africa.map((country) => (
          <option key={country.code} value={country.code}>
            {country.name}
          </option>
        ))}
      </optgroup>
      <optgroup label="Other countries">
        {options.other.map((country) => (
          <option key={country.code} value={country.code}>
            {country.name}
          </option>
        ))}
      </optgroup>
    </Select>
  );
}

/**
 * Create/edit form for a source lot. Everything entered here is recorded as the
 * organization's declaration; the copy never calls it verified.
 */
export function SourceLotForm(props: Props) {
  const action = props.mode === "create" ? createSourceLotAction : updateSourceLotAction;
  const initialValues = props.mode === "edit" ? props.initialValues : {};
  const [state, formAction, pending] = useActionState(action, { status: "idle", values: initialValues } as SourceLotFormState);
  const [commodity, setCommodity] = React.useState<LotCommodityCode | "">(props.mode === "edit" ? props.commodityCode : "");
  const [sources, setSources] = React.useState<SourceRow[]>(props.mode === "edit" ? props.initialSources : []);
  const [clientErrors, setClientErrors] = React.useState<Record<string, string> | null>(null);
  const nextKey = React.useRef(0);

  const errors = clientErrors ?? state.fieldErrors ?? {};
  const values = state.values ?? initialValues;
  const v = (field: SourceLotFormField) => values[field] ?? "";
  const err = (field: string) => errors[field];
  const describedBy = (id: string, field: string) => (err(field) ? `${id}-error` : undefined);

  const serializedSources = JSON.stringify(
    sources.map((row) =>
      Object.fromEntries(Object.entries(row).filter(([field, value]) => field !== "key" && value !== "" && value !== undefined)),
    ),
  );

  const updateSource = (key: string, patch: Partial<SourceRow>) =>
    setSources((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  return (
    <form
      action={formAction}
      noValidate
      className="space-y-8"
      onSubmit={(event) => {
        const data = new FormData(event.currentTarget);
        const flat: SourceLotFormValues = {};
        data.forEach((value, key) => {
          if (typeof value === "string") flat[key as SourceLotFormField] = value;
        });
        if (props.mode === "edit") flat.commodityCode = props.commodityCode;
        const parsed = sourceLotInputSchema.safeParse(sourceLotFormToInput(props.organizationId, flat));
        if (!parsed.success) {
          event.preventDefault();
          setClientErrors(sourceLotFieldErrors(parsed.error));
        } else {
          setClientErrors(null);
        }
      }}
    >
      <input type="hidden" name="organizationId" value={props.organizationId} />
      <input type="hidden" name="sources" value={serializedSources} />
      {props.mode === "create" ? (
        <input type="hidden" name="requestId" value={props.requestId} />
      ) : (
        <>
          <input type="hidden" name="batchId" value={props.batchId} />
          <input type="hidden" name="expectedUpdatedAt" value={props.expectedUpdatedAt} />
        </>
      )}

      {state.status === "error" && state.message ? <FormAlert tone="error">{state.message}</FormAlert> : null}
      {clientErrors && Object.keys(clientErrors).length > 0 ? (
        <FormAlert tone="error">Check the highlighted fields.</FormAlert>
      ) : null}

      {/* ---------------------------------------------------------------- commodity */}
      <fieldset className="space-y-3">
        <legend className="text-base font-semibold text-[#202725]">
          Commodity <span className="text-[#B91C1C]">*</span>
        </legend>
        {props.mode === "edit" ? (
          <>
            <input type="hidden" name="commodityCode" value={props.commodityCode} />
            <p className="text-sm text-[#4F5A56]">
              {COMMODITY_CATALOG[props.commodityCode].label}. The commodity of a lot cannot be changed.
            </p>
          </>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {(["coffee", "mineral", "sesame"] as const).map((code) => {
              const definition = COMMODITY_CATALOG[code];
              const enabled = definition.lotCreationEnabled;
              return (
                <label
                  key={code}
                  className={
                    enabled
                      ? "flex cursor-pointer gap-2 rounded-lg border border-[#DDD5C3] bg-white p-3 text-sm has-[:checked]:border-[#143D32] has-[:checked]:bg-[#EAF4EF]"
                      : "flex cursor-not-allowed gap-2 rounded-lg border border-dashed border-[#DDD5C3] bg-[#F7F3E9] p-3 text-sm text-[#66726E]"
                  }
                >
                  <input
                    type="radio"
                    name="commodityCode"
                    value={code}
                    disabled={!enabled}
                    checked={commodity === code}
                    onChange={() => {
                      if (code === "sesame") return;
                      setCommodity(code);
                      setSources((rows) =>
                        rows.map((row) =>
                          row.source_type && !SOURCE_TYPES_BY_COMMODITY[code].includes(row.source_type)
                            ? { ...row, source_type: "" }
                            : row,
                        ),
                      );
                    }}
                    className="mt-0.5 accent-[#143D32]"
                  />
                  <span>
                    <span className="block font-semibold">{definition.label}</span>
                    <span className="block text-xs">{enabled ? definition.description : "Coming later. Detailed sesame fields are not available yet."}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {err("commodityCode") ? (
          <p role="alert" className="text-xs font-medium text-[#B91C1C]">
            {err("commodityCode")}
          </p>
        ) : null}
      </fieldset>

      {commodity === "" ? (
        <p className="rounded-lg border border-dashed border-[#DDD5C3] bg-[#F7F3E9] p-4 text-sm text-[#4F5A56]">
          Choose a commodity to see the fields for that kind of lot.
        </p>
      ) : (
        <>
          {/* ---------------------------------------------------------------- lot */}
          <fieldset className="space-y-4">
            <legend className="text-base font-semibold text-[#202725]">Lot</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="lot-name" label="Lot name" required error={err("name")} hint="A short description you will recognize.">
                <Input id="lot-name" name="name" defaultValue={v("name")} maxLength={200} hasError={Boolean(err("name"))} aria-describedby={describedBy("lot-name", "name")} />
              </Field>
              <Field id="lot-reference" label="Your reference" error={err("reference")} hint="Optional, unique within your organization. Generated if left empty.">
                <Input id="lot-reference" name="reference" defaultValue={v("reference")} maxLength={64} hasError={Boolean(err("reference"))} aria-describedby={describedBy("lot-reference", "reference")} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,14rem)]">
              <Field id="lot-quantity" label="Quantity" required error={err("quantity")} hint="Exact amount, up to 6 decimal places. Use a dot as the decimal separator.">
                <Input id="lot-quantity" name="quantity" inputMode="decimal" defaultValue={v("quantity")} hasError={Boolean(err("quantity"))} aria-describedby={describedBy("lot-quantity", "quantity")} />
              </Field>
              <Field id="lot-unit" label="Unit" required error={err("quantityUnit")} hint="Stored exactly as chosen; never converted.">
                <Select id="lot-unit" name="quantityUnit" defaultValue={v("quantityUnit") || COMMODITY_CATALOG[commodity].allowedUnits[0]} key={commodity} hasError={Boolean(err("quantityUnit"))}>
                  {COMMODITY_CATALOG[commodity].allowedUnits.map((unit) => (
                    <option key={unit} value={unit}>
                      {QUANTITY_UNIT_LABELS[unit]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </fieldset>

          {/* ---------------------------------------------------------------- origin */}
          <fieldset className="space-y-4">
            <legend className="text-base font-semibold text-[#202725]">Declared origin</legend>
            <p className="text-xs text-[#4F5A56]">
              Where your organization states the {commodity === "coffee" ? "coffee was grown" : "material was extracted or collected"}. Recorded as your
              declaration, not as verified information. Avoid exact coordinates of individual farms or sites.
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field id="lot-origin-country" label="Country" required error={err("originCountryCode")}>
                <CountrySelect id="lot-origin-country" name="originCountryCode" defaultValue={v("originCountryCode")} options={props.countryOptions} error={err("originCountryCode")} emptyLabel="Choose a country" />
              </Field>
              <Field id="lot-origin-region" label="Region" error={err("originRegion")}>
                <Input id="lot-origin-region" name="originRegion" defaultValue={v("originRegion")} maxLength={200} hasError={Boolean(err("originRegion"))} />
              </Field>
              <Field id="lot-origin-locality" label="Locality" error={err("originLocality")}>
                <Input id="lot-origin-locality" name="originLocality" defaultValue={v("originLocality")} maxLength={200} hasError={Boolean(err("originLocality"))} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="lot-period-start"
                label={commodity === "coffee" ? "Harvest started" : "Extraction / collection started"}
                error={err("productionPeriodStart")}
              >
                <Input id="lot-period-start" name="productionPeriodStart" type="date" defaultValue={v("productionPeriodStart")} hasError={Boolean(err("productionPeriodStart"))} />
              </Field>
              <Field
                id="lot-period-end"
                label={commodity === "coffee" ? "Harvest ended" : "Extraction / collection ended"}
                error={err("productionPeriodEnd")}
              >
                <Input id="lot-period-end" name="productionPeriodEnd" type="date" defaultValue={v("productionPeriodEnd")} hasError={Boolean(err("productionPeriodEnd"))} />
              </Field>
            </div>
          </fieldset>

          {/* ---------------------------------------------------------------- details */}
          {commodity === "coffee" ? (
            <fieldset className="space-y-4">
              <legend className="text-base font-semibold text-[#202725]">Coffee details</legend>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field id="coffee-form" label="Coffee form" required error={err("coffeeForm")}>
                  <Select id="coffee-form" name="coffeeForm" defaultValue={v("coffeeForm")} hasError={Boolean(err("coffeeForm"))}>
                    <option value="">Choose…</option>
                    {COFFEE_FORMS.map((form) => (
                      <option key={form} value={form}>
                        {COFFEE_FORM_LABELS[form]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id="coffee-processing" label="Processing method" required error={err("processingMethod")}>
                  <Select id="coffee-processing" name="processingMethod" defaultValue={v("processingMethod")} hasError={Boolean(err("processingMethod"))}>
                    <option value="">Choose…</option>
                    {COFFEE_PROCESSING_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {COFFEE_PROCESSING_LABELS[method]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id="coffee-harvest-year" label="Harvest year" required error={err("harvestYear")}>
                  <Input id="coffee-harvest-year" name="harvestYear" inputMode="numeric" defaultValue={v("harvestYear")} hasError={Boolean(err("harvestYear"))} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field id="coffee-species" label="Species" error={err("species")}>
                  <Select id="coffee-species" name="species" defaultValue={v("species")}>
                    <option value="">Not specified</option>
                    {COFFEE_SPECIES.map((species) => (
                      <option key={species} value={species}>
                        {COFFEE_SPECIES_LABELS[species]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field id="coffee-variety" label="Variety / cultivar" error={err("variety")} hint="If known, e.g. Ethiopian heirloom, 74110.">
                  <Input id="coffee-variety" name="variety" defaultValue={v("variety")} maxLength={100} hasError={Boolean(err("variety"))} />
                </Field>
                <Field id="coffee-grade" label="Quality grade (declared)" error={err("qualityGrade")}>
                  <Input id="coffee-grade" name="qualityGrade" defaultValue={v("qualityGrade")} maxLength={50} hasError={Boolean(err("qualityGrade"))} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="coffee-alt-min" label="Altitude from (metres)" error={err("altitudeMin")}>
                  <Input id="coffee-alt-min" name="altitudeMin" inputMode="numeric" defaultValue={v("altitudeMin")} hasError={Boolean(err("altitudeMin"))} />
                </Field>
                <Field id="coffee-alt-max" label="Altitude to (metres)" error={err("altitudeMax")}>
                  <Input id="coffee-alt-max" name="altitudeMax" inputMode="numeric" defaultValue={v("altitudeMax")} hasError={Boolean(err("altitudeMax"))} />
                </Field>
              </div>
              <Field id="coffee-certifications" label="Certifications (declared)" error={err("certifications")} hint="Comma-separated. Listed as claims; attach certificates as evidence to support them.">
                <Input id="coffee-certifications" name="certifications" defaultValue={v("certifications")} hasError={Boolean(err("certifications"))} />
              </Field>
              <Field id="coffee-processing-notes" label="Processing notes" error={err("processingNotes")}>
                <Textarea id="coffee-processing-notes" name="processingNotes" defaultValue={v("processingNotes")} maxLength={1000} hasError={Boolean(err("processingNotes"))} />
              </Field>
            </fieldset>
          ) : (
            <fieldset className="space-y-4">
              <legend className="text-base font-semibold text-[#202725]">Mineral details</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="mineral-type" label="Mineral / material" required error={err("mineralType")} hint="For example gold, cassiterite, opal.">
                  <Input id="mineral-type" name="mineralType" list="mineral-type-suggestions" defaultValue={v("mineralType")} maxLength={100} hasError={Boolean(err("mineralType"))} />
                </Field>
                <datalist id="mineral-type-suggestions">
                  {MINERAL_TYPE_SUGGESTIONS.map((suggestion) => (
                    <option key={suggestion} value={suggestion} />
                  ))}
                </datalist>
                <Field id="mineral-form" label="Physical form" required error={err("physicalForm")}>
                  <Select id="mineral-form" name="physicalForm" defaultValue={v("physicalForm")} hasError={Boolean(err("physicalForm"))}>
                    <option value="">Choose…</option>
                    {MINERAL_PHYSICAL_FORMS.map((form) => (
                      <option key={form} value={form}>
                        {MINERAL_FORM_LABELS[form]}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="mineral-grade" label="Grade / purity (declared)" error={err("gradeOrPurity")}>
                  <Input id="mineral-grade" name="gradeOrPurity" defaultValue={v("gradeOrPurity")} maxLength={100} hasError={Boolean(err("gradeOrPurity"))} />
                </Field>
                <Field id="mineral-license" label="License / permit reference (declared)" error={err("licenseReference")} hint="Recorded as entered; TraceAfrica does not validate licenses.">
                  <Input id="mineral-license" name="licenseReference" defaultValue={v("licenseReference")} maxLength={100} hasError={Boolean(err("licenseReference"))} />
                </Field>
              </div>
              <div className="rounded-lg border border-[#EAE4D5] p-4">
                <p className="text-sm font-medium text-[#202725]">Assay / test (optional)</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <Field id="assay-lab" label="Laboratory" error={err("assayLaboratory")}>
                    <Input id="assay-lab" name="assayLaboratory" defaultValue={v("assayLaboratory")} maxLength={200} />
                  </Field>
                  <Field id="assay-ref" label="Report reference" error={err("assayReportReference")}>
                    <Input id="assay-ref" name="assayReportReference" defaultValue={v("assayReportReference")} maxLength={100} />
                  </Field>
                  <Field id="assay-date" label="Assay date" error={err("assayDate")}>
                    <Input id="assay-date" name="assayDate" type="date" defaultValue={v("assayDate")} hasError={Boolean(err("assayDate"))} />
                  </Field>
                </div>
                <div className="mt-4">
                  <Field id="assay-summary" label="Result summary" error={err("assayResultSummary")}>
                    <Textarea id="assay-summary" name="assayResultSummary" defaultValue={v("assayResultSummary")} maxLength={1000} />
                  </Field>
                </div>
              </div>
              <Field id="mineral-handling" label="Geological / handling notes" error={err("handlingNotes")}>
                <Textarea id="mineral-handling" name="handlingNotes" defaultValue={v("handlingNotes")} maxLength={2000} />
              </Field>
            </fieldset>
          )}

          {/* ---------------------------------------------------------------- sources */}
          <fieldset className="space-y-4">
            <legend className="text-base font-semibold text-[#202725]">Declared sources (optional)</legend>
            <p className="text-xs text-[#4F5A56]">
              Add the {commodity === "coffee" ? "farms, cooperatives or washing stations" : "mines, sites or suppliers"} your organization can name.
              Leave this empty if the source is unknown or not disclosed. Never add sources you cannot substantiate.
            </p>
            {err("sources") ? (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {err("sources")}
              </p>
            ) : null}
            {sources.map((row, index) => {
              const id = `source-${row.key}`;
              return (
                <div key={row.key} className="space-y-3 rounded-lg border border-[#DDD5C3] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[#202725]">Source {index + 1}</p>
                    <Button variant="ghost" size="sm" onClick={() => setSources((rows) => rows.filter((item) => item.key !== row.key))}>
                      Remove
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field id={`${id}-type`} label="Type" required error={err(`sources.${index}.source_type`)}>
                      <Select
                        id={`${id}-type`}
                        value={row.source_type}
                        onChange={(event) => updateSource(row.key, { source_type: event.target.value as DeclaredSourceType })}
                        hasError={Boolean(err(`sources.${index}.source_type`))}
                      >
                        <option value="">Choose…</option>
                        {SOURCE_TYPES_BY_COMMODITY[commodity].map((type) => (
                          <option key={type} value={type}>
                            {SOURCE_TYPE_LABELS[type]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field id={`${id}-name`} label="Name" required error={err(`sources.${index}.name`)}>
                      <Input id={`${id}-name`} value={row.name} maxLength={200} onChange={(event) => updateSource(row.key, { name: event.target.value })} hasError={Boolean(err(`sources.${index}.name`))} />
                    </Field>
                    <Field id={`${id}-country`} label="Country" error={err(`sources.${index}.country_code`)}>
                      <CountrySelect id={`${id}-country`} value={row.country_code} onChange={(value) => updateSource(row.key, { country_code: value })} options={props.countryOptions} emptyLabel="Not specified" />
                    </Field>
                    <Field id={`${id}-region`} label="Region" error={err(`sources.${index}.region`)}>
                      <Input id={`${id}-region`} value={row.region} maxLength={200} onChange={(event) => updateSource(row.key, { region: event.target.value })} />
                    </Field>
                    <Field id={`${id}-locality`} label="Locality" error={err(`sources.${index}.locality`)}>
                      <Input id={`${id}-locality`} value={row.locality} maxLength={200} onChange={(event) => updateSource(row.key, { locality: event.target.value })} />
                    </Field>
                    <Field id={`${id}-ref`} label="External reference" error={err(`sources.${index}.external_reference`)} hint="e.g. registry or license number, as declared.">
                      <Input id={`${id}-ref`} value={row.external_reference} maxLength={200} onChange={(event) => updateSource(row.key, { external_reference: event.target.value })} />
                    </Field>
                  </div>
                  <Field id={`${id}-notes`} label="Notes" error={err(`sources.${index}.notes`)}>
                    <Textarea id={`${id}-notes`} value={row.notes} maxLength={2000} onChange={(event) => updateSource(row.key, { notes: event.target.value })} />
                  </Field>
                </div>
              );
            })}
            {sources.length < MAX_DECLARED_SOURCES ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  nextKey.current += 1;
                  setSources((rows) => [...rows, emptySource(`new-${nextKey.current}`)]);
                }}
              >
                + Add a declared source
              </Button>
            ) : null}
          </fieldset>

          <Field id="lot-notes" label="Notes" error={err("notes")}>
            <Textarea id="lot-notes" name="notes" defaultValue={v("notes")} maxLength={4000} />
          </Field>

          <div className="flex flex-wrap items-center gap-3 border-t border-[#EAE4D5] pt-5">
            <Button type="submit" loading={pending} disabled={pending}>
              {pending ? "Saving…" : props.mode === "create" ? "Save draft lot" : "Save changes"}
            </Button>
            <p className="text-xs text-[#4F5A56]">
              {props.mode === "create"
                ? "Saved as a draft in TraceAfrica. You can attach evidence on the next page. Nothing is registered on-chain yet."
                : "Only draft lots can be edited."}
            </p>
          </div>
        </>
      )}
    </form>
  );
}
