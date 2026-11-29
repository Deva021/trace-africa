// Minimal typing for the `qrcode` package (only the API used by public passports).
declare module "qrcode" {
  export function toString(text: string, options?: { type?: "svg" | "utf8" | "terminal"; margin?: number; width?: number; errorCorrectionLevel?: "L" | "M" | "Q" | "H" }): Promise<string>;
}
