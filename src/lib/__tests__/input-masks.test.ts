import { describe, expect, it } from "vitest";
import {
  digitsOnly,
  formatCepMask,
  formatCnpjMask,
  formatCpfCnpjMask,
  formatPhoneMask,
} from "@/lib/input-masks";

function simulateBackspaceToEmpty(
  initial: string,
  maskFn: (raw: string) => string
): string[] {
  const steps: string[] = [initial];
  let current = initial;
  for (let i = 0; i < 40 && current.length > 0; i++) {
    const next = maskFn(current.slice(0, -1));
    expect(next.length).toBeLessThan(current.length);
    current = next;
    steps.push(current);
  }
  expect(current).toBe("");
  return steps;
}

describe("digitsOnly", () => {
  it("strips all non-numeric characters", () => {
    expect(digitsOnly("+55 (11) 98765-4321")).toBe("5511987654321");
    expect(digitsOnly("12.345.678/0001-95")).toBe("12345678000195");
    expect(digitsOnly("abc-xyz!@#")).toBe("");
    expect(digitsOnly("")).toBe("");
  });
});

describe("formatPhoneMask", () => {
  it("handles progressive typing from 0 to 11 digits in (DD) 9 XXXX-XXXX format", () => {
    const expectedSteps: Array<[string, string]> = [
      ["", ""],
      ["1", "(1"],
      ["11", "(11"],
      ["119", "(11) 9"],
      ["1198", "(11) 9 8"],
      ["11987", "(11) 9 87"],
      ["119876", "(11) 9 876"],
      ["1198765", "(11) 9 8765"],
      ["11987654", "(11) 9 8765-4"],
      ["119876543", "(11) 9 8765-43"],
      ["1198765432", "(11) 9 8765-432"],
      ["11987654321", "(11) 9 8765-4321"],
    ];

    for (const [input, expected] of expectedSteps) {
      expect(formatPhoneMask(input)).toBe(expected);
    }

    // Typing character-by-character into the already-formatted string
    let live = "";
    for (const ch of "11987654321") {
      live = formatPhoneMask(live + ch);
    }
    expect(live).toBe("(11) 9 8765-4321");
  });

  it("formats 10-digit landlines and 11-digit mobile numbers", () => {
    expect(formatPhoneMask("1133334444")).toBe("(11) 3333-4444");
    expect(formatPhoneMask("11999998888")).toBe("(11) 9 9999-8888");
  });

  it("strips leading Brazil country code +55 / 55 when pasting 12-13 digit numbers", () => {
    expect(formatPhoneMask("+55 11 98765-4321")).toBe("(11) 9 8765-4321");
    expect(formatPhoneMask("+55 (11) 3333-4444")).toBe("(11) 3333-4444");
    expect(formatPhoneMask("5511987654321")).toBe("(11) 9 8765-4321");
    expect(formatPhoneMask("551133334444")).toBe("(11) 3333-4444");
    expect(formatPhoneMask("+55 55 98765-4321")).toBe("(55) 9 8765-4321");
  });

  it("does not drop DDD 55 when typing an extra digit into an already-masked phone", () => {
    expect(formatPhoneMask("(55) 9 8765-43210")).toBe("(55) 9 8765-4321");
  });

  it("truncates excess digits and ignores non-numeric input", () => {
    expect(formatPhoneMask("119876543219999")).toBe("(11) 9 8765-4321");
    expect(formatPhoneMask("abc() -")).toBe("");
  });

  it("supports clean Backspace deletion down to empty string without getting stuck", () => {
    const steps = simulateBackspaceToEmpty("(11) 9 8765-4321", formatPhoneMask);
    expect(steps).toContain("(11) 9 8765-432");
    expect(steps).toContain("(11) 9 8765");
    expect(steps).toContain("(11) 9");
    expect(steps).toContain("(11");
    expect(steps).toContain("(1");
    expect(steps[steps.length - 1]).toBe("");
  });
});

describe("formatCpfCnpjMask", () => {
  it("formats CPF progressively up to 11 digits", () => {
    expect(formatCpfCnpjMask("")).toBe("");
    expect(formatCpfCnpjMask("123")).toBe("123");
    expect(formatCpfCnpjMask("1234")).toBe("123.4");
    expect(formatCpfCnpjMask("123456")).toBe("123.456");
    expect(formatCpfCnpjMask("1234567")).toBe("123.456.7");
    expect(formatCpfCnpjMask("123456789")).toBe("123.456.789");
    expect(formatCpfCnpjMask("1234567890")).toBe("123.456.789-0");
    expect(formatCpfCnpjMask("12345678901")).toBe("123.456.789-01");
  });

  it("switches smoothly from CPF to CNPJ on the 12th digit and caps at 14 digits", () => {
    expect(formatCpfCnpjMask("123456780001")).toBe("12.345.678/0001");
    expect(formatCpfCnpjMask("1234567800019")).toBe("12.345.678/0001-9");
    expect(formatCpfCnpjMask("12345678000195")).toBe("12.345.678/0001-95");
    expect(formatCpfCnpjMask("12345678000195999")).toBe("12.345.678/0001-95");
  });

  it("supports clean Backspace from full CNPJ back through CPF to empty string", () => {
    const steps = simulateBackspaceToEmpty("12.345.678/0001-95", formatCpfCnpjMask);
    expect(steps).toContain("12.345.678/0001");
    expect(steps).toContain("123.456.780-00");
    expect(steps).toContain("123.456.780");
    expect(steps).toContain("123.456");
    expect(steps).toContain("123");
    expect(steps[steps.length - 1]).toBe("");
  });
});

describe("formatCnpjMask", () => {
  it("formats CNPJ progressively and caps at 14 digits", () => {
    expect(formatCnpjMask("")).toBe("");
    expect(formatCnpjMask("12")).toBe("12");
    expect(formatCnpjMask("123")).toBe("12.3");
    expect(formatCnpjMask("12345")).toBe("12.345");
    expect(formatCnpjMask("123456")).toBe("12.345.6");
    expect(formatCnpjMask("12345678")).toBe("12.345.678");
    expect(formatCnpjMask("123456780")).toBe("12.345.678/0");
    expect(formatCnpjMask("123456780001")).toBe("12.345.678/0001");
    expect(formatCnpjMask("12345678000195")).toBe("12.345.678/0001-95");
    expect(formatCnpjMask("12345678000195123")).toBe("12.345.678/0001-95");
  });

  it("supports clean Backspace down to empty string", () => {
    const steps = simulateBackspaceToEmpty("12.345.678/0001-95", formatCnpjMask);
    expect(steps).toContain("12.345.678/0001");
    expect(steps).toContain("12.345.678");
    expect(steps).toContain("12.345");
    expect(steps).toContain("12");
    expect(steps[steps.length - 1]).toBe("");
  });
});

describe("formatCepMask", () => {
  it("formats CEP progressively and caps at 8 digits", () => {
    expect(formatCepMask("")).toBe("");
    expect(formatCepMask("01310")).toBe("01310");
    expect(formatCepMask("013101")).toBe("01310-1");
    expect(formatCepMask("01310100")).toBe("01310-100");
    expect(formatCepMask("01310100999")).toBe("01310-100");
  });

  it("supports clean Backspace down to empty string", () => {
    const steps = simulateBackspaceToEmpty("01310-100", formatCepMask);
    expect(steps).toContain("01310-1");
    expect(steps).toContain("01310");
    expect(steps[steps.length - 1]).toBe("");
  });
});
