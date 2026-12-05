import { z } from "zod";

export const condoStatusSchema = z.enum(["trial", "active", "suspended"]);
export const condoRoleSchema = z.enum(["sindico", "subsindico", "zelador", "morador"]);
export const unitRelationshipSchema = z.enum(["proprietario", "inquilino", "dependente"]);
export const occupancyStatusSchema = z.enum(["owner_occupied", "rented", "vacant"]);
export const unitResidentRoleSchema = z.enum(["inquilino", "familiar", "dependente", "morador"]);

export const signupSchema = z.object({
  fullName: z.string().trim().min(3, "Informe seu nome completo (mínimo 3 caracteres).").max(120),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(8, "A senha deve ter no mínimo 8 caracteres.").max(72),
  acceptTerms: z.literal("on", {
    errorMap: () => ({ message: "Você precisa aceitar os Termos de Uso e a Política de Privacidade (LGPD)." }),
  }),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe sua senha."),
});

export const createCondominiumSchema = z.object({
  name: z.string().trim().min(3, "Informe o nome do condomínio.").max(120),
  cnpj: z.string().trim().max(24).optional().or(z.literal("")),
  planId: z.string().uuid("Selecione um plano válido."),
  status: condoStatusSchema.default("trial"),
  maxUnitsOverride: z
    .string()
    .optional()
    .transform((val) => {
      if (!val || val.trim() === "") return null;
      const parsed = Number.parseInt(val, 10);
      return Number.isNaN(parsed) ? null : parsed;
    })
    .refine((v) => v === null || (Number.isInteger(v) && v > 0), {
      message: "O limite customizado deve ser um número inteiro maior que zero.",
    }),
  initialSindicoEmail: z
    .string()
    .trim()
    .email("E-mail do síndico inválido.")
    .optional()
    .or(z.literal("")),
});

export const updateCondominiumStatusSchema = z.object({
  condominiumId: z.string().uuid(),
  status: condoStatusSchema,
  planId: z.string().uuid().optional(),
  maxUnitsOverride: z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val.trim() === "") return null;
      const parsed = Number.parseInt(val, 10);
      return Number.isNaN(parsed) ? null : parsed;
    })
    .refine((v) => v === null || (Number.isInteger(v) && v > 0), {
      message: "Limite customizado inválido.",
    }),
});

export const createBlockSchema = z.object({
  condominiumId: z.string().uuid(),
  name: z.string().trim().min(1, "Informe o nome do bloco/torre.").max(60),
});

const optionalEmailField = z
  .string()
  .trim()
  .email("Informe um e-mail válido.")
  .optional()
  .or(z.literal(""));

export const unitResidentInputSchema = z.object({
  id: z.string().uuid().optional(),
  fullName: z.string().trim().min(2, "Informe o nome do morador (mínimo 2 caracteres).").max(120),
  email: optionalEmailField,
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  relationship: unitResidentRoleSchema.default("morador"),
  isResponsible: z.boolean().default(false),
});

export type UnitResidentInput = z.infer<typeof unitResidentInputSchema>;

const unitBaseSchema = z.object({
  condominiumId: z.string().uuid(),
  blockId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v : null))
    .refine((v) => v === null || z.string().uuid().safeParse(v).success, {
      message: "Bloco inválido.",
    }),
  identifier: z.string().trim().min(1, "Informe a identificação da unidade (ex.: 101, Casa 02).").max(40),
  floor: z.string().trim().max(20).optional().or(z.literal("")),
  occupancyStatus: occupancyStatusSchema.default("owner_occupied"),
  ownerName: z.string().trim().max(120).optional().or(z.literal("")),
  ownerEmail: optionalEmailField,
  ownerPhone: z.string().trim().max(30).optional().or(z.literal("")),
  residents: z.array(unitResidentInputSchema).default([]),
});

function validateUnitOccupancyAndResponsibility(
  data: z.infer<typeof unitBaseSchema>,
  ctx: z.RefinementCtx
) {
  if (data.occupancyStatus === "rented") {
    if (data.residents.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["residents"],
        message: "Quando a unidade estiver alugada, cadastre pelo menos 1 morador e indique o responsável.",
      });
      return;
    }
    const responsibleCount = data.residents.filter((r) => r.isResponsible).length;
    if (responsibleCount !== 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["residents"],
        message: "Em imóveis alugados, selecione exatamente 1 morador como responsável pela unidade.",
      });
    }
  }
}

export const createUnitSchema = unitBaseSchema.superRefine(validateUnitOccupancyAndResponsibility);

export const updateUnitSchema = unitBaseSchema
  .extend({
    unitId: z.string().uuid(),
  })
  .superRefine(validateUnitOccupancyAndResponsibility);

/**
 * Normaliza a lista de moradores conforme a regra de responsabilidade:
 * - owner_occupied: o próprio proprietário é o responsável -> todos os demais moradores ficam isResponsible = false.
 * - rented: exatamente 1 morador tem isResponsible = true.
 * - vacant: sem moradores ativos.
 */
export function normalizeUnitResidents(
  occupancyStatus: "owner_occupied" | "rented" | "vacant",
  residents: UnitResidentInput[]
): UnitResidentInput[] {
  if (occupancyStatus === "vacant") return [];
  if (occupancyStatus === "owner_occupied") {
    return residents.map((r) => ({ ...r, isResponsible: false }));
  }
  return residents;
}

export const createInvitationSchema = z.object({
  condominiumId: z.string().uuid(),
  email: z.string().trim().email("Informe um e-mail válido."),
  role: condoRoleSchema,
  unitId: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v : null))
    .refine((v) => v === null || z.string().uuid().safeParse(v).success, {
      message: "Unidade inválida.",
    }),
  relationship: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v : null))
    .refine((v) => v === null || unitRelationshipSchema.safeParse(v).success, {
      message: "Tipo de vínculo inválido.",
    }),
}).refine(
  (data) => data.role !== "morador" || (data.unitId !== null && data.relationship !== null),
  {
    message: "Para convidar um morador, selecione a unidade e o tipo de vínculo.",
    path: ["unitId"],
  }
);

export const joinRequestSchema = z.object({
  joinCode: z.string().trim().min(4, "Informe o código do condomínio.").max(32),
  unitId: z.string().uuid("Selecione sua unidade."),
  relationship: unitRelationshipSchema,
});

export const reviewUnitRequestSchema = z.object({
  condominiumId: z.string().uuid(),
  membershipId: z.string().uuid(),
  decision: z.enum(["approve", "reject"]),
  rejectionReason: z.string().trim().max(300).optional().or(z.literal("")),
});
