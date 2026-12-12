"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import {
  createBlockSchema,
  createInvitationSchema,
  createUnitSchema,
  normalizeUnitResidents,
  reviewUnitRequestSchema,
  updateUnitSchema,
} from "@/modules/tenancy/schemas";
import { parseUnitsCsv, validateUnitQuota } from "@/modules/tenancy/csv-parser";
import { generateInviteToken } from "@/modules/tenancy/invitations";
import { recordAuditLog } from "@/modules/tenancy/audit";
import { getPublicEnv } from "@/lib/env";

export interface UnitsActionState {
  error?: string;
  success?: string;
  inviteLink?: string;
  details?: string[];
}

async function getCondoQuota(condominiumId: string) {
  const supabase = await createSupabaseServerClient();
  const [{ count }, { data: maxUnits }] = await Promise.all([
    supabase
      .from("units")
      .select("id", { count: "exact", head: true })
      .eq("condominium_id", condominiumId)
      .eq("active", true),
    supabase.rpc("get_condo_max_units", { p_condo_id: condominiumId }),
  ]);

  return {
    existingUnitsCount: count ?? 0,
    maxUnits: typeof maxUnits === "number" ? maxUnits : 30,
  };
}

export async function createBlockAction(
  condoSlug: string,
  _prev: UnitsActionState,
  formData: FormData
): Promise<UnitsActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode criar blocos." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createBlockSchema.safeParse({
    condominiumId: ctx.condominium.id,
    name: formData.get("name"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Nome do bloco inválido." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("blocks").insert({
    condominium_id: ctx.condominium.id,
    name: parsed.data.name,
  });

  if (error) {
    if (error.code === "23505") return { error: "Já existe um bloco com este nome." };
    return { error: error.message };
  }

  revalidatePath(`/c/${condoSlug}/units`);
  return { success: `Bloco "${parsed.data.name}" criado.` };
}

function parseResidentsJsonField(raw: FormDataEntryValue | null): unknown[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function createUnitAction(
  condoSlug: string,
  _prev: UnitsActionState,
  formData: FormData
): Promise<UnitsActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode cadastrar unidades." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createUnitSchema.safeParse({
    condominiumId: ctx.condominium.id,
    blockId: formData.get("blockId")?.toString() ?? "",
    identifier: formData.get("identifier"),
    floor: formData.get("floor")?.toString() ?? "",
    occupancyStatus: formData.get("occupancyStatus")?.toString() || "owner_occupied",
    ownerName: formData.get("ownerName")?.toString() ?? "",
    ownerEmail: formData.get("ownerEmail")?.toString() ?? "",
    ownerPhone: formData.get("ownerPhone")?.toString() ?? "",
    residents: parseResidentsJsonField(formData.get("residentsJson")),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados da unidade inválidos." };
  }

  const quota = await getCondoQuota(ctx.condominium.id);
  const check = validateUnitQuota({
    existingUnitsCount: quota.existingUnitsCount,
    incomingCount: 1,
    maxUnits: quota.maxUnits,
  });
  if (!check.allowed) {
    return { error: check.message };
  }

  const normalizedResidents = normalizeUnitResidents(
    parsed.data.occupancyStatus,
    parsed.data.residents
  );
  const responsibleResident = normalizedResidents.find((r) => r.isResponsible) ?? null;

  const supabase = await createSupabaseServerClient();
  const { data: unit, error } = await supabase
    .from("units")
    .insert({
      condominium_id: ctx.condominium.id,
      block_id: parsed.data.blockId,
      identifier: parsed.data.identifier,
      floor: parsed.data.floor || null,
      occupancy_status: parsed.data.occupancyStatus,
      owner_name: parsed.data.ownerName || null,
      owner_email: parsed.data.ownerEmail ? parsed.data.ownerEmail.toLowerCase() : null,
      owner_phone: parsed.data.ownerPhone || null,
      resident_name: responsibleResident?.fullName || null,
      resident_email: responsibleResident?.email ? responsibleResident.email.toLowerCase() : null,
      resident_phone: responsibleResident?.phone || null,
    })
    .select("id, identifier")
    .single();

  if (error || !unit) {
    if (error?.code === "23505") return { error: "Esta unidade já existe neste bloco." };
    return { error: error?.message ?? "Não foi possível cadastrar a unidade." };
  }

  if (normalizedResidents.length > 0) {
    const { error: resErr } = await supabase.from("unit_residents").insert(
      normalizedResidents.map((r) => ({
        condominium_id: ctx.condominium.id,
        unit_id: unit.id,
        full_name: r.fullName,
        email: r.email ? r.email.toLowerCase() : null,
        phone: r.phone || null,
        relationship: r.relationship,
        is_responsible: r.isResponsible,
      }))
    );

    if (resErr) {
      return {
        error: `Unidade criada, mas houve erro ao salvar os moradores: ${resErr.message}`,
      };
    }
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "unit.created",
    entityType: "unit",
    entityId: unit.id,
    metadata: {
      identifier: unit.identifier,
      block_id: parsed.data.blockId,
      occupancy_status: parsed.data.occupancyStatus,
      residents_count: normalizedResidents.length,
    },
  });

  revalidatePath(`/c/${condoSlug}/units`);
  revalidatePath(`/c/${condoSlug}/residents`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
  return { success: `Unidade "${unit.identifier}" cadastrada.` };
}

export async function updateUnitAction(
  condoSlug: string,
  _prev: UnitsActionState,
  formData: FormData
): Promise<UnitsActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode editar unidades." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = updateUnitSchema.safeParse({
    condominiumId: ctx.condominium.id,
    unitId: formData.get("unitId"),
    blockId: formData.get("blockId")?.toString() ?? "",
    identifier: formData.get("identifier"),
    floor: formData.get("floor")?.toString() ?? "",
    occupancyStatus: formData.get("occupancyStatus")?.toString() || "owner_occupied",
    ownerName: formData.get("ownerName")?.toString() ?? "",
    ownerEmail: formData.get("ownerEmail")?.toString() ?? "",
    ownerPhone: formData.get("ownerPhone")?.toString() ?? "",
    residents: parseResidentsJsonField(formData.get("residentsJson")),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados da unidade." };
  }

  const normalizedResidents = normalizeUnitResidents(
    parsed.data.occupancyStatus,
    parsed.data.residents
  );
  const responsibleResident = normalizedResidents.find((r) => r.isResponsible) ?? null;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("units")
    .update({
      block_id: parsed.data.blockId,
      identifier: parsed.data.identifier,
      floor: parsed.data.floor || null,
      occupancy_status: parsed.data.occupancyStatus,
      owner_name: parsed.data.ownerName || null,
      owner_email: parsed.data.ownerEmail ? parsed.data.ownerEmail.toLowerCase() : null,
      owner_phone: parsed.data.ownerPhone || null,
      resident_name: responsibleResident?.fullName || null,
      resident_email: responsibleResident?.email ? responsibleResident.email.toLowerCase() : null,
      resident_phone: responsibleResident?.phone || null,
    })
    .eq("id", parsed.data.unitId)
    .eq("condominium_id", ctx.condominium.id);

  if (error) {
    if (error.code === "23505") return { error: "Já existe outra unidade com esta identificação neste bloco." };
    return { error: error.message };
  }

  // Substitui a lista de moradores cadastrais da unidade de forma limpa
  const { error: delErr } = await supabase
    .from("unit_residents")
    .delete()
    .eq("unit_id", parsed.data.unitId)
    .eq("condominium_id", ctx.condominium.id);

  if (delErr) {
    return { error: `Erro ao atualizar moradores da unidade: ${delErr.message}` };
  }

  if (normalizedResidents.length > 0) {
    const { error: insErr } = await supabase.from("unit_residents").insert(
      normalizedResidents.map((r) => ({
        condominium_id: ctx.condominium.id,
        unit_id: parsed.data.unitId,
        full_name: r.fullName,
        email: r.email ? r.email.toLowerCase() : null,
        phone: r.phone || null,
        relationship: r.relationship,
        is_responsible: r.isResponsible,
      }))
    );

    if (insErr) {
      return { error: `Erro ao salvar novos moradores: ${insErr.message}` };
    }
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "unit.updated",
    entityType: "unit",
    entityId: parsed.data.unitId,
    metadata: {
      identifier: parsed.data.identifier,
      occupancy_status: parsed.data.occupancyStatus,
      owner_name: parsed.data.ownerName || null,
      residents_count: normalizedResidents.length,
      responsible_resident:
        parsed.data.occupancyStatus === "owner_occupied"
          ? parsed.data.ownerName || "owner"
          : responsibleResident?.fullName || null,
    },
  });

  revalidatePath(`/c/${condoSlug}/units`);
  revalidatePath(`/c/${condoSlug}/residents`);
  return { success: `Ficha da unidade "${parsed.data.identifier}" atualizada.` };
}

export async function importUnitsCsvAction(
  condoSlug: string,
  _prev: UnitsActionState,
  formData: FormData
): Promise<UnitsActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode importar unidades." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const csvText = formData.get("csvText")?.toString() ?? "";
  if (!csvText.trim()) {
    return { error: "Cole o conteúdo CSV antes de importar." };
  }

  const parsed = parseUnitsCsv(csvText);
  if (parsed.rows.length === 0) {
    return {
      error: "Nenhuma unidade válida encontrada no CSV.",
      details: parsed.errors.map((e) => `Linha ${e.lineNumber}: ${e.reason}`),
    };
  }

  const quota = await getCondoQuota(ctx.condominium.id);
  const check = validateUnitQuota({
    existingUnitsCount: quota.existingUnitsCount,
    incomingCount: parsed.rows.length,
    maxUnits: quota.maxUnits,
  });

  if (!check.allowed) {
    return { error: check.message };
  }

  const supabase = await createSupabaseServerClient();

  // Mapeia/cria blocos necessários automaticamente
  const { data: existingBlocks } = await supabase
    .from("blocks")
    .select("id, name")
    .eq("condominium_id", ctx.condominium.id);

  const blockMap = new Map<string, string>();
  for (const b of existingBlocks ?? []) {
    blockMap.set((b.name as string).trim().toLowerCase(), b.id as string);
  }

  const uniqueNewBlocks = new Set<string>();
  for (const row of parsed.rows) {
    if (row.blockName && !blockMap.has(row.blockName.toLowerCase())) {
      uniqueNewBlocks.add(row.blockName);
    }
  }

  if (uniqueNewBlocks.size > 0) {
    const { data: createdBlocks, error: blockErr } = await supabase
      .from("blocks")
      .insert(
        Array.from(uniqueNewBlocks).map((name) => ({
          condominium_id: ctx.condominium.id,
          name,
        }))
      )
      .select("id, name");

    if (blockErr) {
      return { error: `Erro ao criar blocos do CSV: ${blockErr.message}` };
    }
    for (const b of createdBlocks ?? []) {
      blockMap.set((b.name as string).trim().toLowerCase(), b.id as string);
    }
  }

  const payload = parsed.rows.map((row) => ({
    condominium_id: ctx.condominium.id,
    block_id: row.blockName ? (blockMap.get(row.blockName.toLowerCase()) ?? null) : null,
    identifier: row.identifier,
    floor: row.floor,
  }));

  const { error: insertErr } = await supabase.from("units").insert(payload);

  if (insertErr) {
    if (insertErr.code === "23505") {
      return {
        error:
          "Alguma unidade do CSV já estava cadastrada neste condomínio. Remova duplicadas e tente novamente.",
      };
    }
    return { error: insertErr.message };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "unit.batch_imported",
    entityType: "unit",
    metadata: { imported_count: payload.length, ignored_errors: parsed.errors.length },
  });

  revalidatePath(`/c/${condoSlug}/units`);
  revalidatePath(`/c/${condoSlug}/dashboard`);

  return {
    success: `${payload.length} unidades importadas com sucesso.`,
    details:
      parsed.errors.length > 0
        ? parsed.errors.map((e) => `Ignorada linha ${e.lineNumber}: ${e.reason}`)
        : undefined,
  };
}

export async function createInvitationAction(
  condoSlug: string,
  _prev: UnitsActionState,
  formData: FormData
): Promise<UnitsActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode enviar convites." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createInvitationSchema.safeParse({
    condominiumId: ctx.condominium.id,
    email: formData.get("email"),
    role: formData.get("role"),
    unitId: formData.get("unitId")?.toString() ?? "",
    relationship: formData.get("relationship")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os campos do convite." };
  }

  const { rawToken, tokenHash } = generateInviteToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const supabase = await createSupabaseServerClient();
  const { data: invite, error } = await supabase
    .from("invitations")
    .insert({
      condominium_id: ctx.condominium.id,
      email: parsed.data.email.toLowerCase(),
      role: parsed.data.role,
      unit_id: parsed.data.unitId,
      relationship: parsed.data.relationship,
      token_hash: tokenHash,
      expires_at: expiresAt,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();

  if (error || !invite) {
    return { error: error?.message ?? "Não foi possível gerar o convite." };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "invitation.created",
    entityType: "invitation",
    entityId: invite.id,
    metadata: {
      email: parsed.data.email.toLowerCase(),
      role: parsed.data.role,
      unit_id: parsed.data.unitId,
      relationship: parsed.data.relationship,
    },
  });

  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || (host?.startsWith("localhost") ? "http" : "https");
  const appUrl = host ? `${proto}://${host}` : getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  revalidatePath(`/c/${condoSlug}/units`);
  revalidatePath(`/c/${condoSlug}/residents`);

  return {
    success: `Convite gerado para ${parsed.data.email}. Compartilhe o link abaixo:`,
    inviteLink: `${appUrl}/invite/${rawToken}`,
  };
}

export async function reviewUnitRequestAction(condoSlug: string, formData: FormData): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin || !ctx.isWritable) return;

  const parsed = reviewUnitRequestSchema.safeParse({
    condominiumId: ctx.condominium.id,
    membershipId: formData.get("membershipId"),
    decision: formData.get("decision"),
    rejectionReason: formData.get("rejectionReason")?.toString() ?? "",
  });

  if (!parsed.success) return;

  const supabase = await createSupabaseServerClient();
  const { data: reqRow } = await supabase
    .from("unit_memberships")
    .select("id, user_id, unit_id, relationship")
    .eq("id", parsed.data.membershipId)
    .eq("condominium_id", ctx.condominium.id)
    .eq("status", "pending")
    .single();

  if (!reqRow) return;

  if (parsed.data.decision === "approve") {
    await supabase
      .from("unit_memberships")
      .update({
        status: "active",
        approved_by: ctx.user.id,
        approved_at: new Date().toISOString(),
        rejection_reason: null,
      })
      .eq("id", reqRow.id);

    await supabase.from("condominium_memberships").upsert(
      {
        condominium_id: ctx.condominium.id,
        user_id: reqRow.user_id,
        role: "morador",
        status: "active",
      },
      { onConflict: "condominium_id,user_id,role" }
    );

    await recordAuditLog({
      condominiumId: ctx.condominium.id,
      actorId: ctx.user.id,
      action: "unit_membership.approved",
      entityType: "unit_membership",
      entityId: reqRow.id,
      metadata: { target_user_id: reqRow.user_id, unit_id: reqRow.unit_id, relationship: reqRow.relationship },
    });
  } else {
    await supabase
      .from("unit_memberships")
      .update({
        status: "rejected",
        approved_by: ctx.user.id,
        approved_at: new Date().toISOString(),
        rejection_reason: parsed.data.rejectionReason || "Solicitação recusada pelo síndico.",
      })
      .eq("id", reqRow.id);

    await recordAuditLog({
      condominiumId: ctx.condominium.id,
      actorId: ctx.user.id,
      action: "unit_membership.rejected",
      entityType: "unit_membership",
      entityId: reqRow.id,
      metadata: { target_user_id: reqRow.user_id, reason: parsed.data.rejectionReason },
    });
  }

  revalidatePath(`/c/${condoSlug}/units`);
  revalidatePath(`/c/${condoSlug}/residents`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
}

export async function revokeUnitMembershipAction(condoSlug: string, formData: FormData): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin || !ctx.isWritable) return;

  const membershipId = formData.get("membershipId")?.toString();
  if (!membershipId) return;

  const supabase = await createSupabaseServerClient();
  const { data: row } = await supabase
    .from("unit_memberships")
    .select("id, user_id, unit_id")
    .eq("id", membershipId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!row) return;

  await supabase
    .from("unit_memberships")
    .update({ status: "revoked" })
    .eq("id", row.id);

  // Se o morador não tem mais nenhuma unidade ativa neste condomínio, revoga o papel morador
  const { count: remainingUnits } = await supabase
    .from("unit_memberships")
    .select("id", { count: "exact", head: true })
    .eq("condominium_id", ctx.condominium.id)
    .eq("user_id", row.user_id)
    .eq("status", "active");

  if ((remainingUnits ?? 0) === 0) {
    await supabase
      .from("condominium_memberships")
      .update({ status: "revoked" })
      .eq("condominium_id", ctx.condominium.id)
      .eq("user_id", row.user_id)
      .eq("role", "morador");
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "unit_membership.revoked",
    entityType: "unit_membership",
    entityId: row.id,
    metadata: { target_user_id: row.user_id, unit_id: row.unit_id },
  });

  revalidatePath(`/c/${condoSlug}/units`);
  revalidatePath(`/c/${condoSlug}/residents`);
}
