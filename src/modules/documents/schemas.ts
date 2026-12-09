import { z } from "zod";

export const documentCategorySchema = z.enum([
  "regimento_interno",
  "convencao",
  "atas",
  "contratos",
  "outros",
]);

export type DocumentCategory = z.infer<typeof documentCategorySchema>;

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  regimento_interno: "Regimento Interno",
  convencao: "Convenção",
  atas: "Atas de Assembleia",
  contratos: "Contratos",
  outros: "Outros",
};

export const createDocumentSchema = z.object({
  title: z.string().trim().min(3, "Informe o título do documento.").max(140),
  category: documentCategorySchema,
  versionLabel: z.string().trim().min(1, "Informe a versão (ex.: 1.0).").max(24).default("1.0"),
  description: z.string().trim().max(600).optional().or(z.literal("")),
});
