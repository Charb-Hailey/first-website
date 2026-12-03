export const PROTOCOL_BUCKET = "protocols";
export const MAX_PROTOCOL_BYTES = 50 * 1024 * 1024; // must match the bucket's file_size_limit

// Must match allowed_mime_types on the storage bucket (supabase/migrations/0005_protocols.sql).
export const ALLOWED_PROTOCOL_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "Word",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/vnd.ms-excel": "Excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
  "application/vnd.ms-powerpoint": "PowerPoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint",
  "text/plain": "Text",
  "text/markdown": "Markdown",
  "text/csv": "CSV",
  "image/png": "Image",
  "image/jpeg": "Image",
  "image/gif": "Image",
  "image/webp": "Image",
};

// Some browsers report an empty or generic type for these, so fall back to the extension.
const EXTENSION_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};

export const PROTOCOL_ACCEPT = Object.keys(EXTENSION_TYPES)
  .map((e) => `.${e}`)
  .join(",");

export function resolveMimeType(fileName: string, reported: string): string | null {
  if (reported && reported in ALLOWED_PROTOCOL_TYPES) return reported;
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[ext] ?? null;
}

export function fileKind(mime: string) {
  return ALLOWED_PROTOCOL_TYPES[mime] ?? "File";
}

/** Storage-safe version of a file name: "Western blot (v3).pdf" -> "Western_blot_v3_.pdf" */
export function safeFileName(name: string) {
  const cleaned = name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_");
  return cleaned.slice(-120) || "file";
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Title suggestion from a file name: "western_blot-v3.pdf" -> "western blot v3" */
export function titleFromFileName(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[_\-]+/g, " ").trim().slice(0, 200);
}
