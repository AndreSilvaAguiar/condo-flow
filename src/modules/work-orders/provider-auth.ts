import crypto from "crypto";

export const PROVIDER_SESSION_COOKIE = "condoflow_os_session";
export const MAX_PROVIDER_PIN_ATTEMPTS = 5;
export const PROVIDER_LOCK_MINUTES = 15;

// Alfabeto sem caracteres ambíguos (sem 0, O, 1, I, L) — fácil de ler no WhatsApp
const PIN_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 horas

export function generateProviderPin(length = 6): string {
  const bytes = crypto.randomBytes(length);
  let pin = "";
  for (let i = 0; i < length; i++) {
    pin += PIN_ALPHABET[bytes[i]! % PIN_ALPHABET.length];
  }
  return pin;
}

export function hashProviderPin(pin: string, salt: string): string {
  const normalized = pin.trim().toUpperCase();
  return crypto.scryptSync(normalized, salt, 32).toString("hex");
}

export function createPinCredentials(customPin?: string): {
  rawPin: string;
  salt: string;
  hash: string;
} {
  const rawPin = (customPin ?? generateProviderPin()).trim().toUpperCase();
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = hashProviderPin(rawPin, salt);
  return { rawPin, salt, hash };
}

export function verifyProviderPin(
  rawPin: string,
  salt: string | null | undefined,
  expectedHash: string | null | undefined
): boolean {
  if (!salt || !expectedHash) return false;
  const computed = hashProviderPin(rawPin, salt);
  const a = Buffer.from(computed, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getSessionSigningKey(): Buffer {
  const seed =
    process.env.PROVIDER_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "condoflow-dev-fallback-secret";
  return crypto
    .createHash("sha256")
    .update(`condoflow-provider-os-session-v1:${seed}`)
    .digest();
}

export interface ProviderSessionPayload {
  workOrderId: string;
  code: string;
  pinHashPrefix: string;
  exp: number;
}

export function createProviderSessionToken(params: {
  workOrderId: string;
  code: string;
  pinHash: string;
  nowMs?: number;
}): string {
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const payload: ProviderSessionPayload = {
    workOrderId: params.workOrderId,
    code: params.code.trim().toUpperCase(),
    pinHashPrefix: params.pinHash.slice(0, 16),
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

export function verifyProviderSessionToken(
  token: string | undefined | null,
  nowMs?: number
): ProviderSessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(encodedPayload)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as ProviderSessionPayload;
    const nowSec = Math.floor((nowMs ?? Date.now()) / 1000);
    if (!decoded.workOrderId || !decoded.code || !decoded.pinHashPrefix) return null;
    if (typeof decoded.exp !== "number" || decoded.exp <= nowSec) return null;
    return decoded;
  } catch {
    return null;
  }
}
