/**
 * Deterministic, live-typing-safe Brazilian input masks.
 * Zero Node.js dependencies — safe in both client components and server code.
 */

export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, "");
}

/**
 * Brazilian phone / WhatsApp mask:
 * - Landlines (10 digits, 3rd digit !== 9): `(11) 3333-4444`
 * - Mobile (11 digits / 3rd digit === 9): `(11) 9 9999-8888`
 * - Strips leading country code `55` when pasting 12–13 digit numbers (e.g. `+55 11 9 9999-8888`).
 * - Safe for progressive typing and Backspace deletion down to `""`.
 */
export function formatPhoneMask(raw: string): string {
  const trimmed = raw.trimStart();
  let digits = digitsOnly(raw);

  if (
    digits.startsWith("55") &&
    ((trimmed.startsWith("+55") && digits.length > 11) ||
      (!trimmed.startsWith("(") && digits.length >= 12 && digits.length <= 13))
  ) {
    digits = digits.slice(2);
  }

  digits = digits.slice(0, 11);

  if (digits.length === 0) return "";
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length === 3) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;

  const isMobile = digits[2] === "9" || digits.length === 11;
  if (isMobile) {
    if (digits.length <= 7) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 3)} ${digits.slice(3)}`;
    }
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 3)} ${digits.slice(3, 7)}-${digits.slice(7)}`;
  }

  if (digits.length <= 6) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
}

/**
 * Brazilian CNPJ-only mask (`00.000.000/0000-00`, max 14 digits).
 * Safe for progressive typing and Backspace deletion.
 */
export function formatCnpjMask(raw: string): string {
  const digits = digitsOnly(raw).slice(0, 14);

  if (digits.length === 0) return "";
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  if (digits.length <= 8) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
  }
  if (digits.length <= 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

/**
 * Brazilian CPF (<= 11 digits: `000.000.000-00`) & CNPJ (12–14 digits: `00.000.000/0000-00`) mask.
 * Switches smoothly between CPF and CNPJ as digits are typed or deleted.
 */
export function formatCpfCnpjMask(raw: string): string {
  const digits = digitsOnly(raw).slice(0, 14);

  if (digits.length === 0) return "";
  if (digits.length > 11) {
    return formatCnpjMask(digits);
  }
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

/**
 * Brazilian CEP mask (`00000-000`, max 8 digits).
 * Safe for progressive typing and Backspace deletion.
 */
export function formatCepMask(raw: string): string {
  const digits = digitsOnly(raw).slice(0, 8);

  if (digits.length === 0) return "";
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}
