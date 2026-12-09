import { z } from "zod";
import {
  WORK_ORDER_CATEGORIES,
  WORK_ORDER_DISPATCH_MODES,
  WORK_ORDER_PRIORITIES,
  WORK_ORDER_STATUSES,
} from "@/modules/work-orders/workflow";

export const workOrderCategorySchema = z.enum(WORK_ORDER_CATEGORIES);
export const workOrderPrioritySchema = z.enum(WORK_ORDER_PRIORITIES);
export const workOrderDispatchModeSchema = z.enum(WORK_ORDER_DISPATCH_MODES);
export const workOrderStatusSchema = z.enum(WORK_ORDER_STATUSES);

const optionalEmail = z
  .string()
  .trim()
  .email("E-mail inválido.")
  .optional()
  .or(z.literal(""));

export const createProviderSchema = z.object({
  companyName: z.string().trim().min(2, "Informe o nome da empresa ou prestador.").max(120),
  contactName: z.string().trim().max(100).optional().or(z.literal("")),
  specialty: workOrderCategorySchema.default("predial"),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: optionalEmail,
  documentNumber: z.string().trim().max(24).optional().or(z.literal("")),
  notes: z.string().trim().max(600).optional().or(z.literal("")),
});

export const updateProviderSchema = createProviderSchema.extend({
  providerId: z.string().uuid("Prestador inválido."),
});

export const createWorkOrderSchema = z.object({
  title: z.string().trim().min(3, "Informe um título claro para a OS.").max(140),
  description: z.string().trim().min(8, "Descreva o serviço necessário.").max(4000),
  category: workOrderCategorySchema.default("predial"),
  location: z.string().trim().max(120).optional().or(z.literal("")),
  priority: workOrderPrioritySchema.default("medium"),
  dispatchMode: workOrderDispatchModeSchema.default("directed"),
  providerId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v : null))
    .refine((v) => v === null || z.string().uuid().safeParse(v).success, {
      message: "Prestador inválido.",
    }),
  dispatchNow: z.boolean().default(false),
  dueDate: z.string().trim().optional().or(z.literal("")),
  estimatedCostRaw: z.string().trim().optional().or(z.literal("")),
  isPublicToResidents: z.boolean().default(false),
  publicSummary: z.string().trim().max(300).optional().or(z.literal("")),
});

export const updateWorkOrderStatusSchema = z.object({
  workOrderId: z.string().uuid(),
  nextStatus: workOrderStatusSchema,
  note: z.string().trim().min(2, "Adicione uma observação sobre esta atualização.").max(1500),
  scheduledFor: z.string().trim().optional().or(z.literal("")),
  finalCostRaw: z.string().trim().optional().or(z.literal("")),
  isPublicToResidents: z.boolean().optional(),
  publicSummary: z.string().trim().max(300).optional().or(z.literal("")),
});

export const dispatchWorkOrderSchema = z.object({
  workOrderId: z.string().uuid(),
  dispatchMode: workOrderDispatchModeSchema,
  providerId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v : null))
    .refine((v) => v === null || z.string().uuid().safeParse(v).success, {
      message: "Selecione um prestador válido.",
    }),
});

export const respondOfferSchema = z.object({
  offerId: z.string().uuid(),
  decision: z.enum(["accepted", "declined"]),
  proposedCostRaw: z.string().trim().optional().or(z.literal("")),
  proposedDate: z.string().trim().optional().or(z.literal("")),
  providerNotes: z.string().trim().max(600).optional().or(z.literal("")),
});

export const addQuoteSchema = z.object({
  workOrderId: z.string().uuid(),
  supplierName: z
    .string()
    .trim()
    .min(2, "Informe o nome da empresa/fornecedor do orçamento.")
    .max(120),
  amountRaw: z.string().trim().optional().or(z.literal("")),
  notes: z.string().trim().max(400).optional().or(z.literal("")),
  isSelected: z.boolean().default(false),
});

export const selectWinningQuoteSchema = z.object({
  quoteId: z.string().uuid("Orçamento inválido."),
});

export const startExecutionSchema = z.object({
  workOrderId: z.string().uuid(),
  quoteWaiverReason: z.string().trim().max(800).optional().or(z.literal("")),
  assignedProviderId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v : null))
    .refine((v) => v === null || z.string().uuid().safeParse(v).success, {
      message: "Prestador inválido.",
    }),
  generateProviderPin: z.boolean().default(true),
});

export const providerLoginSchema = z.object({
  code: z.string().trim().min(4, "Informe o código da OS.").max(32),
  pin: z.string().trim().min(4, "Informe a senha da OS.").max(16),
});

export const providerFinalizeWorkOrderSchema = z.object({
  attendantName: z
    .string()
    .trim()
    .min(2, "Informe o nome do funcionário/técnico que realizou o atendimento.")
    .max(120),
  providerCompanyName: z
    .string()
    .trim()
    .max(120)
    .optional()
    .or(z.literal("")),
  recordedAt: z.string().trim().min(8, "Informe a data e hora do registro."),
  completionNotes: z
    .string()
    .trim()
    .min(10, "Descreva o trabalho realizado (mínimo 10 caracteres).")
    .max(4000),
});

export interface WorkOrderAttachmentMeta {
  path: string;
  name: string;
  size: number;
}
