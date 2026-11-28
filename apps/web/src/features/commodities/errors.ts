/**
 * Safe messages for errors raised by the T2.1 schema
 * (supabase/migrations/20261129090000_commodity_source_lots_evidence.sql) and by
 * Supabase Storage. Unknown errors map to a generic message.
 */
export const SOURCE_LOT_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  "42501": "You do not have permission to change lots in this organization.",
  "22023": "Some of the information is not valid. Check the form and try again.",
  "22P02": "Some of the information is not valid. Check the form and try again.",
  "23514": "Some of the information is not valid. Check the form and try again.",
  "23505": "Another lot in this organization already uses this reference. Choose a different reference.",
  "23503": "A referenced record does not belong to this lot.",
  TA101: "The lot's organization, commodity and creator cannot be changed.",
  TA102: "Lots of this commodity cannot be created yet.",
  TA103: "That unit is not allowed for this commodity.",
  TA104: "Dates must be between 1900 and today.",
  TA105: "The commodity details are incomplete or do not match the selected commodity.",
  TA106: "Only draft lots can be changed.",
  TA107: "The evidence file was not stored, so it was not attached. Try the upload again.",
  TA108: "The stored file does not match its details, so it was not attached. Try the upload again.",
  TA109: "A declared source is not valid for this commodity, or there are too many sources.",
  TA110: "Lot not found, or it can no longer be edited.",
  TA111: "Someone else changed this lot since you opened it. Reload the page and apply your changes again.",
  TA112: "Enter a quantity greater than zero with at most 9 digits before and 6 after the decimal point.",
};

export const GENERIC_SOURCE_LOT_ERROR = "Something went wrong and nothing was saved. Check your connection and try again.";

export function sourceLotErrorMessage(error: { code?: string | null } | null | undefined): string {
  return (error?.code && SOURCE_LOT_ERROR_MESSAGES[error.code]) || GENERIC_SOURCE_LOT_ERROR;
}
