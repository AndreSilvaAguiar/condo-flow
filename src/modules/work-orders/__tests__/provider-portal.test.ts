import { describe, expect, it } from "vitest";
import {
  isValidProviderDateTime,
  providerAddProgressUpdateSchema,
  providerCompleteWorkOrderSchema,
  providerDeleteQuoteSchema,
  providerSubmitQuoteSchema,
  providerUpdateScheduleSchema,
} from "@/modules/work-orders/provider-portal-schemas";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("provider-portal schemas", () => {
  describe("isValidProviderDateTime", () => {
    it("accepts valid datetime-local, ISO 8601, and YYYY-MM-DD strings", () => {
      expect(isValidProviderDateTime("2026-12-15T14:30")).toBe(true);
      expect(isValidProviderDateTime("2026-12-15T14:30:00Z")).toBe(true);
      expect(isValidProviderDateTime("2026-12-15T14:30:00-03:00")).toBe(true);
      expect(isValidProviderDateTime("2026-12-15 09:00")).toBe(true);
      expect(isValidProviderDateTime("2026-12-15")).toBe(true);
    });

    it("rejects empty, malformed, and impossible calendar dates", () => {
      expect(isValidProviderDateTime("")).toBe(false);
      expect(isValidProviderDateTime("not-a-date")).toBe(false);
      expect(isValidProviderDateTime("12345678")).toBe(false);
      expect(isValidProviderDateTime("2026-13-01T10:00")).toBe(false);
      expect(isValidProviderDateTime("2026-02-30T10:00")).toBe(false);
    });
  });

  describe("providerSubmitQuoteSchema", () => {
    it("accepts valid quote payload with BRL currency and optional notes", () => {
      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "1.450,50",
          notes: "Inclui mão de obra e garantia de 90 dias.",
        }).success
      ).toBe(true);

      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "0,00",
          notes: "",
        }).success
      ).toBe(true);

      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "R$ 320,00",
        }).success
      ).toBe(true);
    });

    it("rejects missing/invalid UUID, empty/invalid/negative/overflow currency, and oversized notes", () => {
      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: "invalid-id",
          amountRaw: "500,00",
        }).success
      ).toBe(false);

      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "",
        }).success
      ).toBe(false);

      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "abc",
        }).success
      ).toBe(false);

      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "-150,00",
        }).success
      ).toBe(false);

      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "99.999.999,99",
        }).success
      ).toBe(false);

      expect(
        providerSubmitQuoteSchema.safeParse({
          workOrderId: VALID_UUID,
          amountRaw: "500,00",
          notes: "a".repeat(1001),
        }).success
      ).toBe(false);
    });
  });

  describe("providerDeleteQuoteSchema", () => {
    it("accepts valid UUID and rejects invalid quoteId", () => {
      expect(providerDeleteQuoteSchema.safeParse({ quoteId: VALID_UUID }).success).toBe(true);
      expect(providerDeleteQuoteSchema.safeParse({ quoteId: "bad-id" }).success).toBe(false);
    });
  });

  describe("providerUpdateScheduleSchema", () => {
    it("accepts valid datetime-local/ISO scheduledFor and optional note", () => {
      expect(
        providerUpdateScheduleSchema.safeParse({
          workOrderId: VALID_UUID,
          scheduledFor: "2026-12-20T09:30",
          note: "Equipe chegará pela portaria de serviço.",
        }).success
      ).toBe(true);

      expect(
        providerUpdateScheduleSchema.safeParse({
          workOrderId: VALID_UUID,
          scheduledFor: "2026-12-20T09:30:00Z",
          note: "",
        }).success
      ).toBe(true);
    });

    it("rejects invalid UUID, missing/invalid scheduledFor, and note > 500 chars", () => {
      expect(
        providerUpdateScheduleSchema.safeParse({
          workOrderId: "not-uuid",
          scheduledFor: "2026-12-20T09:30",
        }).success
      ).toBe(false);

      expect(
        providerUpdateScheduleSchema.safeParse({
          workOrderId: VALID_UUID,
          scheduledFor: "",
        }).success
      ).toBe(false);

      expect(
        providerUpdateScheduleSchema.safeParse({
          workOrderId: VALID_UUID,
          scheduledFor: "2026-02-31T09:30",
        }).success
      ).toBe(false);

      expect(
        providerUpdateScheduleSchema.safeParse({
          workOrderId: VALID_UUID,
          scheduledFor: "2026-12-20T09:30",
          note: "x".repeat(501),
        }).success
      ).toBe(false);
    });
  });

  describe("providerAddProgressUpdateSchema", () => {
    it("accepts valid progress update note within 3..2000 chars", () => {
      expect(
        providerAddProgressUpdateSchema.safeParse({
          workOrderId: VALID_UUID,
          note: "Peça substituída, aguardando teste de carga.",
        }).success
      ).toBe(true);
    });

    it("rejects invalid UUID, too-short note, and note > 2000 chars", () => {
      expect(
        providerAddProgressUpdateSchema.safeParse({
          workOrderId: "bad",
          note: "Tudo certo",
        }).success
      ).toBe(false);

      expect(
        providerAddProgressUpdateSchema.safeParse({
          workOrderId: VALID_UUID,
          note: "ok",
        }).success
      ).toBe(false);

      expect(
        providerAddProgressUpdateSchema.safeParse({
          workOrderId: VALID_UUID,
          note: "z".repeat(2001),
        }).success
      ).toBe(false);
    });
  });

  describe("providerCompleteWorkOrderSchema", () => {
    it("accepts valid completion payload", () => {
      expect(
        providerCompleteWorkOrderSchema.safeParse({
          workOrderId: VALID_UUID,
          attendantName: "João Pereira",
          recordedAt: "2026-12-20T16:45",
          completionNotes: "Substituído relé de sobrecarga e testado motor do portão.",
        }).success
      ).toBe(true);
    });

    it("rejects invalid UUID, short/long attendantName, invalid recordedAt, and short/long completionNotes", () => {
      expect(
        providerCompleteWorkOrderSchema.safeParse({
          workOrderId: "not-a-uuid",
          attendantName: "João Pereira",
          recordedAt: "2026-12-20T16:45",
          completionNotes: "Serviço concluído.",
        }).success
      ).toBe(false);

      expect(
        providerCompleteWorkOrderSchema.safeParse({
          workOrderId: VALID_UUID,
          attendantName: "J",
          recordedAt: "2026-12-20T16:45",
          completionNotes: "Serviço concluído.",
        }).success
      ).toBe(false);

      expect(
        providerCompleteWorkOrderSchema.safeParse({
          workOrderId: VALID_UUID,
          attendantName: "a".repeat(121),
          recordedAt: "2026-12-20T16:45",
          completionNotes: "Serviço concluído.",
        }).success
      ).toBe(false);

      expect(
        providerCompleteWorkOrderSchema.safeParse({
          workOrderId: VALID_UUID,
          attendantName: "João Pereira",
          recordedAt: "invalid-date",
          completionNotes: "Serviço concluído.",
        }).success
      ).toBe(false);

      expect(
        providerCompleteWorkOrderSchema.safeParse({
          workOrderId: VALID_UUID,
          attendantName: "João Pereira",
          recordedAt: "2026-12-20T16:45",
          completionNotes: "ok",
        }).success
      ).toBe(false);

      expect(
        providerCompleteWorkOrderSchema.safeParse({
          workOrderId: VALID_UUID,
          attendantName: "João Pereira",
          recordedAt: "2026-12-20T16:45",
          completionNotes: "b".repeat(3001),
        }).success
      ).toBe(false);
    });
  });
});
