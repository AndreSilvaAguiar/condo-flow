"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import { unitResidentRoleSchema } from "@/modules/tenancy/schemas";
import { recordAuditLog } from "@/modules/tenancy/audit";

export interface ResidentActionState {
  error?: string;
  success?: string;
}

const addResidentSchema = z.object({
  unitId: z.string().uuid("Selecione uma unidade válida."),
  fullName: z.string().trim().min(2, "Informe o nome do morador (mínimo 2 caracteres).").max(120),
  email: z.string().trim().email("E-mail inválido.").optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  relationship: unitResidentRoleSchema.default("morador"),
  isResponsible: z.boolean().default(false),
});

export async function addResidentToUnitAction(
  condoSlug: string,
  _prev: ResidentActionState,
  formData: FormData
): Promise<ResidentActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode cadastrar moradores." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = addResidentSchema.safeParse({
    unitId: formData.get("unitId"),
    fullName: formData.get("fullName"),
    email: formData.get("email")?.toString() ?? "",
    phone: formData.get("phone")?.toString() ?? "",
    relationship: formData.get("relationship")?.toString() || "morador",
    isResponsible: formData.get("isResponsible") === "true",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados do morador." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: unit } = await supabase
    .from("units")
    .select("id, occupancy_status")
    .eq("id", parsed.data.unitId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!unit) return { error: "Unidade não encontrada neste condomínio." };

  let effectiveOccupancy = unit.occupancy_status as "owner_occupied" | "rented" | "vacant";
  let shouldBeResponsible = false;

  if (effectiveOccupancy === "vacant") {
    // Se estava vago e o síndico adicionou um morador/inquilino, muda automaticamente para alugado
    await supabase
      .from("units")
      .update({ occupancy_status: "rented" })
      .eq("id", unit.id)
      .eq("condominium_id", ctx.condominium.id);
    effectiveOccupancy = "rented";
    shouldBeResponsible = true;
  } else if (effectiveOccupancy === "rented") {
    const { count: existingCount } = await supabase
      .from("unit_residents")
      .select("id", { count: "exact", head: true })
      .eq("unit_id", unit.id);

    shouldBeResponsible = parsed.data.isResponsible || (existingCount ?? 0) === 0;
  } else {
    // owner_occupied -> o próprio proprietário é o responsável
    shouldBeResponsible = false;
  }

  if (shouldBeResponsible) {
    await supabase
      .from("unit_residents")
      .update({ is_responsible: false })
      .eq("unit_id", unit.id)
      .eq("condominium_id", ctx.condominium.id)
      .eq("is_responsible", true);
  }

  const relationship =
    effectiveOccupancy !== "rented" && parsed.data.relationship === "inquilino"
      ? "morador"
      : parsed.data.relationship;

  const { data: created, error } = await supabase
    .from("unit_residents")
    .insert({
      condominium_id: ctx.condominium.id,
      unit_id: unit.id,
      full_name: parsed.data.fullName,
      email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
      phone: parsed.data.phone || null,
      relationship,
      is_responsible: shouldBeResponsible,
    })
    .select("id")
    .single();

  if (error || !created) {
    return { error: error?.message ?? "Não foi possível cadastrar o morador." };
  }

  if (shouldBeResponsible) {
    await supabase
      .from("units")
      .update({
        resident_name: parsed.data.fullName,
        resident_email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
        resident_phone: parsed.data.phone || null,
      })
      .eq("id", unit.id)
      .eq("condominium_id", ctx.condominium.id);
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "unit_resident.created",
    entityType: "unit_resident",
    entityId: created.id,
    metadata: {
      unit_id: unit.id,
      full_name: parsed.data.fullName,
      relationship,
      is_responsible: shouldBeResponsible,
    },
  });

  revalidatePath(`/c/${condoSlug}/residents`);
  revalidatePath(`/c/${condoSlug}/units`);
  return { success: `Morador "${parsed.data.fullName}" cadastrado na unidade.` };
}

export async function setResponsibleResidentAction(
  condoSlug: string,
  formData: FormData
): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin || !ctx.isWritable) return;

  const residentId = formData.get("residentId")?.toString();
  if (!residentId) return;

  const supabase = await createSupabaseServerClient();
  const { data: target } = await supabase
    .from("unit_residents")
    .select("id, unit_id, full_name, email, phone")
    .eq("id", residentId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!target) return;

  const { data: unit } = await supabase
    .from("units")
    .select("occupancy_status")
    .eq("id", target.unit_id)
    .single();

  if (!unit || unit.occupancy_status !== "rented") return;

  await supabase
    .from("unit_residents")
    .update({ is_responsible: false })
    .eq("unit_id", target.unit_id)
    .eq("condominium_id", ctx.condominium.id)
    .eq("is_responsible", true);

  await supabase
    .from("unit_residents")
    .update({ is_responsible: true })
    .eq("id", target.id)
    .eq("condominium_id", ctx.condominium.id);

  await supabase
    .from("units")
    .update({
      resident_name: target.full_name,
      resident_email: target.email,
      resident_phone: target.phone,
    })
    .eq("id", target.unit_id)
    .eq("condominium_id", ctx.condominium.id);

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "unit_resident.responsible_changed",
    entityType: "unit_resident",
    entityId: target.id,
    metadata: { unit_id: target.unit_id, full_name: target.full_name },
  });

  revalidatePath(`/c/${condoSlug}/residents`);
  revalidatePath(`/c/${condoSlug}/units`);
}

export async function removeResidentFromUnitAction(
  condoSlug: string,
  formData: FormData
): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin || !ctx.isWritable) return;

  const residentId = formData.get("residentId")?.toString();
  if (!residentId) return;

  const supabase = await createSupabaseServerClient();
  const { data: target } = await supabase
    .from("unit_residents")
    .select("id, unit_id, full_name, is_responsible")
    .eq("id", residentId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!target) return;

  await supabase
    .from("unit_residents")
    .delete()
    .eq("id", target.id)
    .eq("condominium_id", ctx.condominium.id);

  // Se era o responsável de um imóvel alugado, promove automaticamente o próximo morador restante
  if (target.is_responsible) {
    const { data: nextRes } = await supabase
      .from("unit_residents")
      .select("id, full_name, email, phone")
      .eq("unit_id", target.unit_id)
      .eq("condominium_id", ctx.condominium.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (nextRes) {
      await supabase
        .from("unit_residents")
        .update({ is_responsible: true })
        .eq("id", nextRes.id);

      await supabase
        .from("units")
        .update({
          resident_name: nextRes.full_name,
          resident_email: nextRes.email,
          resident_phone: nextRes.phone,
        })
        .eq("id", target.unit_id);
    } else {
      await supabase
        .from("units")
        .update({ resident_name: null, resident_email: null, resident_phone: null })
        .eq("id", target.unit_id);
    }
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "unit_resident.removed",
    entityType: "unit_resident",
    entityId: target.id,
    metadata: { unit_id: target.unit_id, full_name: target.full_name },
  });

  revalidatePath(`/c/${condoSlug}/residents`);
  revalidatePath(`/c/${condoSlug}/units`);
}
