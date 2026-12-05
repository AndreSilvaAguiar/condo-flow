import { describe, expect, it } from "vitest";
import { parseUnitsCsv, validateUnitQuota } from "@/modules/tenancy/csv-parser";
import {
  generateInviteToken,
  generateJoinCode,
  hashInviteToken,
  isInvitationExpired,
} from "@/modules/tenancy/invitations";
import {
  createInvitationSchema,
  createUnitSchema,
  normalizeUnitResidents,
  signupSchema,
} from "@/modules/tenancy/schemas";

describe("parseUnitsCsv", () => {
  it("parses CSV with header, blocks, and optional block rows", () => {
    const csv = [
      "bloco,unidade,andar",
      "Torre A,101,1º",
      "Torre A,102,1º",
      ",Casa 01,Térreo",
    ].join("\n");

    const result = parseUnitsCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toEqual([
      { lineNumber: 2, blockName: "Torre A", identifier: "101", floor: "1º" },
      { lineNumber: 3, blockName: "Torre A", identifier: "102", floor: "1º" },
      { lineNumber: 4, blockName: null, identifier: "Casa 01", floor: "Térreo" },
    ]);
  });

  it("supports semicolon delimiter and detects duplicates case-insensitively", () => {
    const csv = [
      "bloco;unidade;andar",
      "Torre A;101;1",
      "torre a;101;1",
      "Torre A;;2",
    ].join("\n");

    const result = parseUnitsCsv(csv);
    expect(result.rows).toHaveLength(1);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0]?.reason).toContain("duplicada");
    expect(result.errors[1]?.reason).toContain("ausente");
  });
});

describe("validateUnitQuota", () => {
  it("blocks imports exceeding plan limit", () => {
    const check = validateUnitQuota({
      existingUnitsCount: 28,
      incomingCount: 5,
      maxUnits: 30,
    });
    expect(check.allowed).toBe(false);
    expect(check.remaining).toBe(2);
    expect(check.message).toContain("30 unidades");
  });

  it("allows imports within remaining quota", () => {
    const check = validateUnitQuota({
      existingUnitsCount: 10,
      incomingCount: 5,
      maxUnits: 30,
    });
    expect(check.allowed).toBe(true);
    expect(check.remaining).toBe(15);
  });
});

describe("invitations helpers", () => {
  it("hashes tokens deterministically and checks expiration", () => {
    const { rawToken, tokenHash } = generateInviteToken();
    expect(rawToken.length).toBeGreaterThanOrEqual(24);
    expect(hashInviteToken(rawToken)).toBe(tokenHash);

    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 60_000).toISOString();
    expect(isInvitationExpired(past)).toBe(true);
    expect(isInvitationExpired(future)).toBe(false);
  });

  it("generates uppercase join codes with normalized prefix", () => {
    const code = generateJoinCode("Residencial São João");
    expect(code).toMatch(/^[A-Z0-9]{4,6}-[A-F0-9]{4}$/);
  });
});

describe("tenancy zod schemas", () => {
  it("requires LGPD terms acceptance on signup", () => {
    const res = signupSchema.safeParse({
      fullName: "Ana Paula",
      email: "ana@example.com",
      password: "Password123",
      acceptTerms: undefined,
    });
    expect(res.success).toBe(false);
  });

  it("requires unitId and relationship when inviting a morador", () => {
    const invalidMorador = createInvitationSchema.safeParse({
      condominiumId: "11111111-1111-4111-8111-111111111111",
      email: "morador@example.com",
      role: "morador",
      unitId: "",
      relationship: "",
    });
    expect(invalidMorador.success).toBe(false);

    const validZelador = createInvitationSchema.safeParse({
      condominiumId: "11111111-1111-4111-8111-111111111111",
      email: "zelador@example.com",
      role: "zelador",
      unitId: "",
      relationship: "",
    });
    expect(validZelador.success).toBe(true);
  });

  it("validates multiple residents and single-responsible rule for rented and owner_occupied units", () => {
    const missingTenants = createUnitSchema.safeParse({
      condominiumId: "11111111-1111-4111-8111-111111111111",
      identifier: "101",
      occupancyStatus: "rented",
      ownerName: "Carlos Eduardo",
      residents: [],
    });
    expect(missingTenants.success).toBe(false);

    const twoResponsibles = createUnitSchema.safeParse({
      condominiumId: "11111111-1111-4111-8111-111111111111",
      identifier: "101",
      occupancyStatus: "rented",
      ownerName: "Carlos Eduardo",
      residents: [
        { fullName: "Fernanda Souza", relationship: "inquilino", isResponsible: true },
        { fullName: "Marcos Lima", relationship: "inquilino", isResponsible: true },
      ],
    });
    expect(twoResponsibles.success).toBe(false);

    const validRentedMulti = createUnitSchema.safeParse({
      condominiumId: "11111111-1111-4111-8111-111111111111",
      identifier: "101",
      occupancyStatus: "rented",
      ownerName: "Carlos Eduardo",
      residents: [
        { fullName: "Fernanda Souza", relationship: "inquilino", isResponsible: true },
        { fullName: "Marcos Lima", relationship: "familiar", isResponsible: false },
      ],
    });
    expect(validRentedMulti.success).toBe(true);

    // Quando proprietário reside, o próprio proprietário é o responsável;
    // demais moradores são normalizados com isResponsible = false.
    const normalizedOwner = normalizeUnitResidents("owner_occupied", [
      { fullName: "Ana Silva", relationship: "familiar", isResponsible: true },
      { fullName: "Pedro Silva", relationship: "dependente", isResponsible: false },
    ]);
    expect(normalizedOwner.every((r) => r.isResponsible === false)).toBe(true);
    expect(normalizeUnitResidents("vacant", normalizedOwner)).toEqual([]);
  });
});
