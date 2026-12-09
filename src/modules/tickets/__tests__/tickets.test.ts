import { describe, expect, it } from "vitest";
import {
  extractEntityIdFromStoragePath,
  validateUploadFile,
} from "@/modules/files/storage";
import {
  canTransitionTicket,
  computeTicketSla,
  mapTicketCategoryToWorkOrderCategory,
} from "@/modules/tickets/workflow";
import {
  addTicketMessageSchema,
  createTicketSchema,
} from "@/modules/tickets/schemas";

describe("tickets workflow, SLA & schemas", () => {
  it("enforces valid ticket status transitions", () => {
    expect(canTransitionTicket("open", "in_progress")).toBe(true);
    expect(canTransitionTicket("in_progress", "resolved")).toBe(true);
    expect(canTransitionTicket("resolved", "closed")).toBe(true);
    expect(canTransitionTicket("canceled", "resolved")).toBe(false);
    expect(canTransitionTicket("closed", "canceled")).toBe(false);
  });

  it("computes SLA within 24h and detects >24h breach", () => {
    const created = "2026-12-01T10:00:00.000Z";

    const okResp = computeTicketSla({
      createdAt: created,
      firstResponseAt: "2026-12-01T13:00:00.000Z",
      resolvedAt: "2026-12-02T10:00:00.000Z",
      status: "resolved",
    });
    expect(okResp.firstResponseBreached).toBe(false);
    expect(okResp.firstResponseLabel).toContain("3h");
    expect(okResp.resolutionLabel).toContain("1d");

    const breached = computeTicketSla({
      createdAt: created,
      firstResponseAt: null,
      resolvedAt: null,
      status: "open",
      now: new Date("2026-12-03T10:00:00.000Z"),
    });
    expect(breached.firstResponseBreached).toBe(true);
    expect(breached.firstResponseLabel).toContain("SLA > 24h");
  });

  it("maps ticket categories cleanly to work order categories", () => {
    expect(mapTicketCategoryToWorkOrderCategory("manutencao")).toBe("predial");
    expect(mapTicketCategoryToWorkOrderCategory("limpeza")).toBe("limpeza");
    expect(mapTicketCategoryToWorkOrderCategory("seguranca")).toBe("seguranca");
    expect(mapTicketCategoryToWorkOrderCategory("barulho")).toBe("outros");
  });

  it("validates ticket schemas and condo-tickets storage rules", () => {
    expect(
      createTicketSchema.safeParse({
        unitId: "11111111-1111-4111-8111-111111111111",
        title: "Infiltração no teto da garagem",
        description: "Água pingando próximo à vaga 12 desde ontem à noite.",
        category: "manutencao",
        location: "Garagem G1",
      }).success
    ).toBe(true);

    expect(
      addTicketMessageSchema.safeParse({
        ticketId: "22222222-2222-4222-8222-222222222222",
        message: "Zelador verificou e isolou a área.",
        isInternalNote: true,
      }).success
    ).toBe(true);

    const entityId = extractEntityIdFromStoragePath(
      "11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/foto.jpg"
    );
    expect(entityId).toBe("22222222-2222-4222-8222-222222222222");

    expect(
      validateUploadFile("condo-tickets", {
        name: "foto.jpg",
        type: "image/jpeg",
        size: 500_000,
      }).ok
    ).toBe(true);

    expect(
      validateUploadFile("condo-tickets", {
        name: "doc.pdf",
        type: "application/pdf",
        size: 500_000,
      }).ok
    ).toBe(false);
  });
});
