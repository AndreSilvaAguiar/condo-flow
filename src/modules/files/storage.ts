export type PrivateBucket =
  | "condo-documents"
  | "condo-notices"
  | "condo-tickets"
  | "condo-work-orders";

export const BUCKET_RULES: Record<
  PrivateBucket,
  { maxBytes: number; allowedMimes: readonly string[]; label: string }
> = {
  "condo-documents": {
    maxBytes: 10 * 1024 * 1024, // 10 MB
    allowedMimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    label: "PDF ou imagem (até 10 MB)",
  },
  "condo-notices": {
    maxBytes: 10 * 1024 * 1024, // 10 MB
    allowedMimes: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    label: "PDF ou imagem (até 10 MB)",
  },
  "condo-tickets": {
    maxBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ["image/jpeg", "image/png", "image/webp"],
    label: "Imagem JPG, PNG ou WebP (até 5 MB)",
  },
  "condo-work-orders": {
    maxBytes: 5 * 1024 * 1024, // 5 MB
    allowedMimes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    label: "Imagem ou PDF (até 5 MB)",
  },
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isAllowedBucket(value: string): value is PrivateBucket {
  return value in BUCKET_RULES;
}

export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? "arquivo";
  const normalized = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (normalized || "arquivo").slice(0, 80);
}

function randomHexBytes(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function buildTenantStoragePath(params: {
  condominiumId: string;
  entityId: string;
  fileName: string;
}): string {
  const safeName = sanitizeFileName(params.fileName);
  const shortId = randomHexBytes(4);
  return `${params.condominiumId}/${params.entityId}/${shortId}-${safeName}`;
}

export function extractCondoIdFromStoragePath(storagePath: string): string | null {
  if (!storagePath || storagePath.includes("..") || storagePath.startsWith("/")) {
    return null;
  }
  const firstSegment = storagePath.split("/")[0] ?? "";
  return UUID_REGEX.test(firstSegment) ? firstSegment : null;
}

export function extractEntityIdFromStoragePath(storagePath: string): string | null {
  if (!storagePath || storagePath.includes("..") || storagePath.startsWith("/")) {
    return null;
  }
  const secondSegment = storagePath.split("/")[1] ?? "";
  return UUID_REGEX.test(secondSegment) ? secondSegment : null;
}

export function validateUploadFile(
  bucket: PrivateBucket,
  file: { name: string; type: string; size: number }
): { ok: true } | { ok: false; error: string } {
  const rules = BUCKET_RULES[bucket];
  if (file.size <= 0) {
    return { ok: false, error: `O arquivo "${file.name}" está vazio.` };
  }
  if (file.size > rules.maxBytes) {
    const maxMb = Math.round(rules.maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `O arquivo "${file.name}" excede o limite de ${maxMb} MB.`,
    };
  }
  if (!rules.allowedMimes.includes(file.type)) {
    return {
      ok: false,
      error: `Formato não permitido para "${file.name}". Aceitos: ${rules.label}.`,
    };
  }
  return { ok: true };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildSignedFileUrl(bucket: PrivateBucket, storagePath: string): string {
  const params = new URLSearchParams({ bucket, path: storagePath });
  return `/api/files/signed-url?${params.toString()}`;
}
