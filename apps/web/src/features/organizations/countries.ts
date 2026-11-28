import { ISO_COUNTRY_CODES } from "./schemas";

/** African Union member states plus Western Sahara, listed first in country pickers. */
export const AFRICAN_COUNTRY_CODES: readonly string[] = (
  "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE " +
  "NG RW EH ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW"
).split(" ");

export type CountryOption = { code: string; name: string };
export type CountryOptions = { africa: CountryOption[]; other: CountryOption[] };

/** English country names for a picker, Africa first. Call on the server so SSR and hydration match. */
export function buildCountryOptions(locale = "en"): CountryOptions {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  const toOption = (code: string): CountryOption => ({ code, name: names.of(code) ?? code });
  const byName = (a: CountryOption, b: CountryOption) => a.name.localeCompare(b.name, locale);
  const african = new Set(AFRICAN_COUNTRY_CODES);
  return {
    africa: AFRICAN_COUNTRY_CODES.map(toOption).sort(byName),
    other: ISO_COUNTRY_CODES.filter((code) => !african.has(code)).map(toOption).sort(byName),
  };
}

export function countryName(code: string | null | undefined, locale = "en"): string | null {
  if (!code) return null;
  return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
}
