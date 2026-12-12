import { z } from "zod";
import { MAX_BRL_CENTS, parseBrlToCents, type WorkOrderStatus } from "@/modules/work-orders/workflow";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";

const ISO_OR_LOCAL_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function isValidProviderDateTime(value: string): boolean {
  const trimmed = value.trim();
  const match = ISO_OR_LOCAL_DATETIME_REGEX.exec(trimmed);
  if (!match) return false;

  const year = Number.parseInt(match[1] ?? "", 10);
  const month = Number.parseInt(match[2] ?? "", 10);
  const day = Number.parseInt(match[3] ?? "", 10);
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return false;

  const calendarCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    return false;
  }

  const parsed = new Date(trimmed);
  return !Number.isNaN(parsed.getTime());
}

export const providerSubmitQuoteSchema = z.object({
  workOrderId: z.string().uuid("Ordem de serviço inválida."),
  amountRaw: z
    .string()
    .trim()
    .min(1, "Informe o valor do orçamento.")
    .superRefine((val, ctx) => {
      const cents = parseBrlToCents(val);
      if (cents === null || cents < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Informe um valor de orçamento válido em reais.",
        });
        return;
      }
      if (cents > MAX_BRL_CENTS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Valor do orçamento excede o limite suportado.",
        });
      }
    }),
  notes: z
    .string()
    .trim()
    .max(1000, "Observações devem ter no máximo 1000 caracteres.")
    .optional()
    .or(z.literal("")),
});

export const providerDeleteQuoteSchema = z.object({
  quoteId: z.string().uuid("Orçamento inválido."),
});

export const providerUpdateScheduleSchema = z.object({
  workOrderId: z.string().uuid("Ordem de serviço inválida."),
  scheduledFor: z
    .string()
    .trim()
    .min(8, "Informe a data e hora do agendamento.")
    .refine(isValidProviderDateTime, {
      message: "Data e hora de agendamento inválidas.",
    }),
  note: z
    .string()
    .trim()
    .max(500, "Observação deve ter no máximo 500 caracteres.")
    .optional()
    .or(z.literal("")),
});

export const providerAddProgressUpdateSchema = z.object({
  workOrderId: z.string().uuid("Ordem de serviço inválida."),
  note: z
    .string()
    .trim()
    .min(3, "Descreva a atualização com pelo menos 3 caracteres.")
    .max(2000, "A atualização deve ter no máximo 2000 caracteres."),
});

export const providerCompleteWorkOrderSchema = z.object({
  workOrderId: z.string().uuid("Ordem de serviço inválida."),
  attendantName: z
    .string()
    .trim()
    .min(2, "Informe o nome do funcionário/técnico que realizou o atendimento.")
    .max(120, "O nome do funcionário deve ter no máximo 120 caracteres."),
  recordedAt: z
    .string()
    .trim()
    .min(8, "Informe a data e hora do registro.")
    .refine(isValidProviderDateTime, {
      message: "Data e hora do registro inválidas.",
    }),
  completionNotes: z
    .string()
    .trim()
    .min(5, "Descreva o trabalho realizado (mínimo 5 caracteres).")
    .max(3000, "A descrição deve ter no máximo 3000 caracteres."),
});

export interface ProviderPortalUpdateItem {
  id: string;
  authorName: string;
  isOwnUpdate: boolean;
  previousStatus: WorkOrderStatus | null;
  newStatus: WorkOrderStatus | null;
  note: string;
  attachments: WorkOrderAttachmentMeta[];
  createdAt: string;
}

export interface ProviderPortalQuoteItem {
  id: string;
  providerId: string | null;
  supplierName: string;
  amountCents: number | null;
  filePath: string;
  fileName: string;
  fileSize: number;
  isSelected: boolean;
  notes: string | null;
  createdAt: string;
}

export interface ProviderPortalDetailsResponse {
  updates: ProviderPortalUpdateItem[];
  myQuote: ProviderPortalQuoteItem | null;
}
