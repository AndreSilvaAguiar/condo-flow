import { z } from "zod";
import { TICKET_CATEGORIES, TICKET_STATUSES } from "@/modules/tickets/workflow";

export const ticketCategorySchema = z.enum(TICKET_CATEGORIES);
export const ticketStatusSchema = z.enum(TICKET_STATUSES);

export const createTicketSchema = z.object({
  unitId: z.string().uuid("Selecione a unidade vinculada à ocorrência."),
  title: z
    .string()
    .trim()
    .min(3, "Informe um título resumido (mínimo 3 caracteres).")
    .max(140),
  description: z
    .string()
    .trim()
    .min(10, "Descreva a ocorrência com detalhes (mínimo 10 caracteres).")
    .max(4000),
  category: ticketCategorySchema.default("manutencao"),
  location: z.string().trim().max(120).optional().or(z.literal("")),
});

export const addTicketMessageSchema = z.object({
  ticketId: z.string().uuid(),
  message: z
    .string()
    .trim()
    .min(2, "Digite uma mensagem (mínimo 2 caracteres).")
    .max(3000),
  isInternalNote: z.boolean().default(false),
});

export const updateTicketSchema = z.object({
  ticketId: z.string().uuid(),
  status: ticketStatusSchema,
  assignedTo: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v : null))
    .refine((v) => v === null || z.string().uuid().safeParse(v).success, {
      message: "Responsável inválido.",
    }),
  isPublicMaintenance: z.boolean().optional(),
  publicSummary: z.string().trim().max(300).optional().or(z.literal("")),
  statusNote: z.string().trim().max(1000).optional().or(z.literal("")),
});

export interface TicketAttachmentMeta {
  path: string;
  name: string;
  size: number;
}
