import { z } from "zod";

export const noticeCategorySchema = z.enum([
  "geral",
  "manutencao",
  "financeiro",
  "urgente",
]);

export type NoticeCategory = z.infer<typeof noticeCategorySchema>;

export const NOTICE_CATEGORY_LABELS: Record<NoticeCategory, string> = {
  geral: "Geral",
  manutencao: "Manutenção",
  financeiro: "Financeiro",
  urgente: "Urgente",
};

export const createNoticeSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Informe um título com no mínimo 3 caracteres.")
    .max(140, "O título deve ter no máximo 140 caracteres."),
  body: z
    .string()
    .trim()
    .min(10, "Escreva o conteúdo do comunicado (mínimo 10 caracteres).")
    .max(6000),
  category: noticeCategorySchema.default("geral"),
  isPinned: z.boolean().default(false),
  requireReadConfirmation: z.boolean().default(false),
});

export interface NoticeAttachmentMeta {
  path: string;
  name: string;
  size: number;
}
