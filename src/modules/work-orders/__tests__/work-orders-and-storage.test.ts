import { describe, expect, it } from "vitest";
import {
  buildTenantStoragePath,
  extractCondoIdFromStoragePath,
  sanitizeFileName,
  validateUploadFile,
} from "@/modules/files/storage";
import { createNoticeSchema } from "@/modules/notices/schemas";
import { createDocumentSchema } from "@/modules/documents/schemas";
import {
  buildProviderWhatsAppUrl,
  canMoveWorkOrderToExecution,
  canTransitionWorkOrder,
  formatBrlInputMask,
  formatCentsBRL,
  generateWorkOrderCode,
  MAX_BRL_CENTS,
  normalizeBrazilianPhoneForWhatsApp,
  parseBrlToCents,
  resolveWorkOrderUploadMimeType,
} from "@/modules/work-orders/workflow";
import {
  addQuoteSchema,
  createProviderSchema,
  createWorkOrderSchema,
  providerFinalizeWorkOrderSchema,
  providerLoginSchema,
  selectWinningQuoteSchema,
  startExecutionSchema,
  updateProviderSchema,
} from "@/modules/work-orders/schemas";
import {
  createPinCredentials,
  createProviderSessionToken,
  generateProviderPin,
  verifyProviderPin,
  verifyProviderSessionToken,
} from "@/modules/work-orders/provider-auth";

describe("files/storage helpers", () => {
  it("extracts valid tenant UUID and rejects path traversal", () => {
    const condoId = "11111111-1111-4111-8111-111111111111";
    expect(extractCondoIdFromStoragePath(`${condoId}/doc-1/regimento.pdf`)).toBe(condoId);
    expect(extractCondoIdFromStoragePath(`${condoId}/../other/file.pdf`)).toBeNull();
    expect(extractCondoIdFromStoragePath(`/etc/passwd`)).toBeNull();
    expect(extractCondoIdFromStoragePath(`invalid-id/file.pdf`)).toBeNull();
  });

  it("sanitizes filenames and prefixes storage path with condominiumId", () => {
    const condoId = "11111111-1111-4111-8111-111111111111";
    const entityId = "22222222-2222-4222-8222-222222222222";
    expect(sanitizeFileName("Ata Reunião 2026 (final).pdf")).toBe("Ata-Reuniao-2026-final-.pdf");
    const path = buildTenantStoragePath({
      condominiumId: condoId,
      entityId,
      fileName: "Regimento Interno.pdf",
    });
    expect(path.startsWith(`${condoId}/${entityId}/`)).toBe(true);
    expect(path.endsWith("-Regimento-Interno.pdf")).toBe(true);
  });

  it("validates MIME types and size limits per bucket", () => {
    expect(
      validateUploadFile("condo-documents", {
        name: "ata.pdf",
        type: "application/pdf",
        size: 1024,
      }).ok
    ).toBe(true);

    expect(
      validateUploadFile("condo-documents", {
        name: "script.exe",
        type: "application/x-msdownload",
        size: 1024,
      }).ok
    ).toBe(false);

    expect(
      validateUploadFile("condo-work-orders", {
        name: "huge.jpg",
        type: "image/jpeg",
        size: 6 * 1024 * 1024,
      }).ok
    ).toBe(false);
  });
});

describe("work-orders workflow & schemas", () => {
  it("enforces valid work order status transitions", () => {
    expect(canTransitionWorkOrder("open", "offered")).toBe(true);
    expect(canTransitionWorkOrder("offered", "accepted")).toBe(true);
    expect(canTransitionWorkOrder("accepted", "in_progress")).toBe(true);
    expect(canTransitionWorkOrder("in_progress", "completed")).toBe(true);
    expect(canTransitionWorkOrder("completed", "offered")).toBe(false);
    expect(canTransitionWorkOrder("canceled", "completed")).toBe(false);
  });

  it("parses, masks, and formats BRL values accurately", () => {
    expect(parseBrlToCents("1.250,50")).toBe(125050);
    expect(parseBrlToCents("R$ 350,00")).toBe(35000);
    expect(parseBrlToCents("49.90")).toBe(4990);
    expect(parseBrlToCents("1.250")).toBe(125000);
    expect(parseBrlToCents("1.000.000")).toBe(100000000);
    expect(parseBrlToCents("1250")).toBe(125000);
    expect(parseBrlToCents("0,00")).toBe(0);
    expect(parseBrlToCents("")).toBeNull();
    expect(parseBrlToCents("abc")).toBeNull();
    expect(parseBrlToCents("12abc")).toBeNull();
    expect(parseBrlToCents("-10,00")).toBeNull();
    expect(formatCentsBRL(125050)).toContain("1.250,50");

    // Live typing sequence ("125050" -> "1.250,50")
    expect(formatBrlInputMask("")).toBe("");
    expect(formatBrlInputMask("abc")).toBe("");
    expect(formatBrlInputMask("0")).toBe("");
    expect(formatBrlInputMask("0,00")).toBe("");
    expect(formatBrlInputMask("1")).toBe("0,01");
    expect(formatBrlInputMask("0,012")).toBe("0,12");
    expect(formatBrlInputMask("0,125")).toBe("1,25");
    expect(formatBrlInputMask("1,250")).toBe("12,50");
    expect(formatBrlInputMask("12,505")).toBe("125,05");
    expect(formatBrlInputMask("125,050")).toBe("1.250,50");

    // Backspace / deleting sequence clears cleanly to ""
    expect(formatBrlInputMask("1.250,5")).toBe("125,05");
    expect(formatBrlInputMask("0,1")).toBe("0,01");
    expect(formatBrlInputMask("0,0")).toBe("");

    // Pasting and max-digit cap (stays safely within Postgres int4 MAX_BRL_CENTS)
    expect(formatBrlInputMask("5")).toBe("0,05");
    expect(formatBrlInputMask("125050")).toBe("1.250,50");
    expect(formatBrlInputMask("R$ 2.500,00")).toBe("2.500,00");
    expect(formatBrlInputMask("999999999123")).toBe("9.999.999,99");
    expect(parseBrlToCents(formatBrlInputMask("999999999123"))).toBeLessThanOrEqual(MAX_BRL_CENTS);
    expect(parseBrlToCents(formatBrlInputMask("250000"))).toBe(250000);
  });

  it("resolves fallback MIME types for quote/work-order uploads when browser omits type", () => {
    expect(resolveWorkOrderUploadMimeType("orcamento.pdf", "")).toBe("application/pdf");
    expect(resolveWorkOrderUploadMimeType("ORCAMENTO.PDF", "application/octet-stream")).toBe(
      "application/pdf"
    );
    expect(resolveWorkOrderUploadMimeType("foto.jpeg", "")).toBe("image/jpeg");
    expect(resolveWorkOrderUploadMimeType("foto.png", "image/png")).toBe("image/png");
    expect(resolveWorkOrderUploadMimeType("foto.webp", null)).toBe("image/webp");
    expect(
      validateUploadFile("condo-work-orders", {
        name: "orcamento.pdf",
        type: resolveWorkOrderUploadMimeType("orcamento.pdf", ""),
        size: 2048,
      }).ok
    ).toBe(true);
    expect(
      validateUploadFile("condo-work-orders", {
        name: "script.exe",
        type: resolveWorkOrderUploadMimeType("script.exe", ""),
        size: 1024,
      }).ok
    ).toBe(false);
  });

  it("generates readable OS codes", () => {
    const code = generateWorkOrderCode(new Date("2026-12-05T12:00:00Z"));
    expect(code).toMatch(/^OS-2026-[A-F0-9]{4}$/);
  });

  it("validates notices, documents, providers, and work order schemas", () => {
    expect(
      createNoticeSchema.safeParse({
        title: "Aviso de manutenção",
        body: "A água será desligada amanhã das 09h às 11h.",
        category: "manutencao",
        requireReadConfirmation: true,
      }).success
    ).toBe(true);

    expect(
      createDocumentSchema.safeParse({
        title: "Regimento Interno",
        category: "regimento_interno",
        versionLabel: "2.0",
      }).success
    ).toBe(true);

    expect(
      createProviderSchema.safeParse({
        companyName: "HidroMax Manutenções",
        specialty: "hidraulica",
        email: "contato@hidromax.com",
      }).success
    ).toBe(true);

    expect(
      updateProviderSchema.safeParse({
        providerId: "11111111-1111-4111-8111-111111111111",
        companyName: "HidroMax Manutenções Ltda",
        contactName: "Marcos",
        specialty: "hidraulica",
        phone: "(11) 98765-4321",
        email: "contato@hidromax.com",
        documentNumber: "12.345.678/0001-99",
        notes: "Atende emergências 24h",
      }).success
    ).toBe(true);

    expect(
      updateProviderSchema.safeParse({
        providerId: "not-a-uuid",
        companyName: "HidroMax",
        specialty: "hidraulica",
      }).success
    ).toBe(false);

    expect(
      updateProviderSchema.safeParse({
        providerId: "11111111-1111-4111-8111-111111111111",
        companyName: "A",
        specialty: "hidraulica",
      }).success
    ).toBe(false);

    expect(
      createWorkOrderSchema.safeParse({
        title: "Conserto da bomba de recalque",
        description: "Bomba secundária apresentando vazamento no selo mecânico.",
        category: "hidraulica",
        priority: "urgent",
        dispatchMode: "open_pool",
        isPublicToResidents: true,
      }).success
    ).toBe(true);
  });

  it("enforces 3-quotes or waiver justification gate before moving OS to Em Execução (RF1)", () => {
    expect(canMoveWorkOrderToExecution({ quotesCount: 0, quoteWaiverReason: null }).ok).toBe(false);
    expect(canMoveWorkOrderToExecution({ quotesCount: 2, quoteWaiverReason: "curto" }).ok).toBe(false);
    expect(canMoveWorkOrderToExecution({ quotesCount: 3, quoteWaiverReason: null }).ok).toBe(true);
    expect(
      canMoveWorkOrderToExecution({
        quotesCount: 1,
        quoteWaiverReason: "Emergência hidráulica no reservatório superior.",
      }).ok
    ).toBe(true);
  });

  it("generates and verifies provider PIN credentials and signed session tokens (RF3)", () => {
    const pin = generateProviderPin(6);
    expect(pin).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);

    const creds = createPinCredentials("AB23CD");
    expect(verifyProviderPin("ab23cd", creds.salt, creds.hash)).toBe(true);
    expect(verifyProviderPin("WRONG1", creds.salt, creds.hash)).toBe(false);
    expect(verifyProviderPin("AB23CD", null, creds.hash)).toBe(false);

    const nowMs = 1_750_000_000_000;
    const token = createProviderSessionToken({
      workOrderId: "11111111-1111-4111-8111-111111111111",
      code: "os-2026-abcd",
      pinHash: creds.hash,
      nowMs,
    });
    const decoded = verifyProviderSessionToken(token, nowMs + 60_000);
    expect(decoded).not.toBeNull();
    expect(decoded?.code).toBe("OS-2026-ABCD");
    expect(decoded?.pinHashPrefix).toBe(creds.hash.slice(0, 16));

    // Rejeita token adulterado ou expirado
    expect(verifyProviderSessionToken(`${token}x`, nowMs + 60_000)).toBeNull();
    expect(verifyProviderSessionToken(token, nowMs + 25 * 60 * 60 * 1000)).toBeNull();
  });

  it("normalizes Brazilian phones and builds WhatsApp Click-to-Chat link (RF3)", () => {
    expect(normalizeBrazilianPhoneForWhatsApp("(11) 98765-4321")).toBe("5511987654321");
    expect(normalizeBrazilianPhoneForWhatsApp("+55 21 99999-0000")).toBe("5521999990000");
    expect(normalizeBrazilianPhoneForWhatsApp("123")).toBe("");

    const { url, message } = buildProviderWhatsAppUrl({
      phone: "(11) 98765-4321",
      condoName: "Residencial Jardins",
      code: "OS-2026-9A1F",
      title: "Troca do motor do portão",
      accessLink: "https://condoflow.app/os/OS-2026-9A1F",
      pin: "K7P4M2",
    });
    expect(url.startsWith("https://wa.me/5511987654321?text=")).toBe(true);
    expect(message).toContain("OS-2026-9A1F");
    expect(message).toContain("K7P4M2");
    expect(decodeURIComponent(url)).toContain("OS-2026-9A1F");

    const fallback = buildProviderWhatsAppUrl({
      phone: "123",
      condoName: "Residencial Jardins",
      code: "OS-2026-9A1F",
      title: "Troca do motor do portão",
      accessLink: "https://condoflow.app/os/OS-2026-9A1F",
      pin: "K7P4M2",
    });
    expect(fallback.url.startsWith("https://wa.me/?text=")).toBe(true);
  });

  it("validates quotes, execution, provider login, and provider finalization schemas (RF1/RF3/RF4)", () => {
    expect(
      addQuoteSchema.safeParse({
        workOrderId: "11111111-1111-4111-8111-111111111111",
        supplierName: "EletroPredial",
        amountRaw: "1.450,00",
        isSelected: true,
      }).success
    ).toBe(true);

    expect(
      selectWinningQuoteSchema.safeParse({
        quoteId: "22222222-2222-4222-8222-222222222222",
      }).success
    ).toBe(true);

    expect(
      selectWinningQuoteSchema.safeParse({
        quoteId: "not-a-uuid",
      }).success
    ).toBe(false);

    expect(
      startExecutionSchema.safeParse({
        workOrderId: "11111111-1111-4111-8111-111111111111",
        waiverReason: "Fornecedor exclusivo do elevador sob contrato.",
      }).success
    ).toBe(true);

    expect(
      providerLoginSchema.safeParse({
        code: "OS-2026-9A1F",
        pin: "K7P4M2",
      }).success
    ).toBe(true);

    expect(
      providerFinalizeWorkOrderSchema.safeParse({
        attendantName: "Carlos Silva",
        recordedAt: "2026-12-08T15:30",
        completionNotes: "Substituído capacitor e lubrificado trilho do portão social.",
      }).success
    ).toBe(true);

    expect(
      providerFinalizeWorkOrderSchema.safeParse({
        attendantName: "Carlos Silva",
        providerCompanyName: "EletroPredial Manutenções",
        recordedAt: "2026-12-08T15:30",
        completionNotes: "Substituído capacitor e lubrificado trilho do portão social.",
      }).success
    ).toBe(true);

    expect(
      providerFinalizeWorkOrderSchema.safeParse({
        attendantName: "A",
        recordedAt: "",
        completionNotes: "ok",
      }).success
    ).toBe(false);
  });
});
