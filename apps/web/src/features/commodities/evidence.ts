/**
 * Pure helpers for lot evidence files. The bucket (`lot-evidence`), its size and
 * type limits and the object-name rules are defined in the T2.1 migration; these
 * helpers apply the same rules before anything is uploaded.
 */
export const LOT_EVIDENCE_BUCKET = "lot-evidence";
/** 10 MiB. Must match storage.buckets.file_size_limit and evidence_documents.size_bytes. */
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;

export const EVIDENCE_EXTENSIONS = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
export type EvidenceMimeType = keyof typeof EVIDENCE_EXTENSIONS;

export const EVIDENCE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

function startsWith(bytes: Uint8Array, signature: readonly number[], offset = 0): boolean {
  return bytes.length >= offset + signature.length && signature.every((byte, index) => bytes[offset + index] === byte);
}

/**
 * Identifies the file type from its first bytes. The browser-supplied type and
 * the file extension are never trusted on their own.
 */
export function sniffEvidenceMimeType(bytes: Uint8Array): EvidenceMimeType | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp"; // RIFF....WEBP
  return null;
}

/**
 * Display-only original filename: no directories, no control characters,
 * at most 255 characters. Falls back to "evidence.<ext>".
 */
export function sanitizeEvidenceFilename(name: string, mimeType: EvidenceMimeType): string {
  const base = (name.split(/[/\\]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const fallback = `evidence.${EVIDENCE_EXTENSIONS[mimeType]}`;
  if (base === "" || base === "." || base === "..") return fallback;
  if (base.length <= 255) return base;
  const dot = base.lastIndexOf(".");
  const extension = dot > 0 && base.length - dot <= 10 ? base.slice(dot) : "";
  return base.slice(0, 255 - extension.length) + extension;
}

/** <organization id>/<lot id>/<evidence id>.<ext> — the only object names the bucket accepts. */
export function evidenceObjectPath(organizationId: string, batchId: string, evidenceId: string, mimeType: EvidenceMimeType): string {
  return `${organizationId}/${batchId}/${evidenceId}.${EVIDENCE_EXTENSIONS[mimeType]}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
