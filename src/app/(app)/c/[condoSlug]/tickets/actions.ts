"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import { recordAuditLog } from "@/modules/tenancy/audit";
import {
  buildTenantStoragePath,
  validateUploadFile,
} from "@/modules/files/storage";
import {
  addTicketMessageSchema,
  createTicketSchema,
  updateTicketSchema,
  type TicketAttachmentMeta,
} from "@/modules/tickets/schemas";
import {
  canTransitionTicket,
  mapTicketCategoryToWorkOrderCategory,
  TICKET_STATUS_LABELS,
  type TicketCategory,
  type TicketStatus,
} from "@/modules/tickets/workflow";
import { generateWorkOrderCode } from "@/modules/work-orders/workflow";

export interface TicketActionState {
  error?: string;
  success?: string;
}

async function uploadTicketPhotos(
  condominiumId: string,
  ticketId: string,
  files: File[],
  maxFiles: number
): Promise<{ ok: true; uploaded: TicketAttachmentMeta[] } | { ok: false; error: string }> {
  if (files.length > maxFiles) {
    return { ok: false, error: `Envie no máximo ${maxFiles} fotos por vez.` };
  }
  for (const file of files) {
    const check = validateUploadFile("condo-tickets", file);
    if (!check.ok) return { ok: false, error: check.error };
  }

  const supabase = await createSupabaseServerClient();
  const uploaded: TicketAttachmentMeta[] = [];

  for (const file of files) {
    const storagePath = buildTenantStoragePath({
      condominiumId,
      entityId: ticketId,
      fileName: file.name,
    });
    const buffer = Buffer.from(await file.arrayBuffer());
    const { error } = await supabase.storage
      .from("condo-tickets")
      .upload(storagePath, buffer, { contentType: file.type, upsert: false });

    if (error) {
      if (uploaded.length > 0) {
        await supabase.storage
          .from("condo-tickets")
          .remove(uploaded.map((u) => u.path));
      }
      return { ok: false, error: `Falha ao enviar foto "${file.name}": ${error.message}` };
    }

    uploaded.push({ path: storagePath, name: file.name, size: file.size });
  }

  return { ok: true, uploaded };
}

export async function createTicketAction(
  condoSlug: string,
  _prev: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createTicketSchema.safeParse({
    unitId: formData.get("unitId"),
    title: formData.get("title"),
    description: formData.get("description"),
    category: formData.get("category")?.toString() || "manutencao",
    location: formData.get("location")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os campos da ocorrência." };
  }

  if (!ctx.isStaff) {
    const ownsUnit = ctx.userUnits.some((u) => u.unit_id === parsed.data.unitId);
    if (!ownsUnit) {
      return { error: "Você só pode abrir ocorrências para unidades vinculadas à sua conta." };
    }
  }

  const rawFiles = formData
    .getAll("photos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  const ticketId = crypto.randomUUID();
  const uploadRes = await uploadTicketPhotos(ctx.condominium.id, ticketId, rawFiles, 5);
  if (!uploadRes.ok) return { error: uploadRes.error };

  const supabase = await createSupabaseServerClient();
  const { error: insertErr } = await supabase.from("tickets").insert({
    id: ticketId,
    condominium_id: ctx.condominium.id,
    unit_id: parsed.data.unitId,
    created_by: ctx.user.id,
    title: parsed.data.title,
    description: parsed.data.description,
    category: parsed.data.category,
    location: parsed.data.location || null,
    attachment_paths: uploadRes.uploaded,
    status: "open",
  });

  if (insertErr) {
    if (uploadRes.uploaded.length > 0) {
      await supabase.storage
        .from("condo-tickets")
        .remove(uploadRes.uploaded.map((u) => u.path));
    }
    return { error: insertErr.message };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "ticket.created",
    entityType: "ticket",
    entityId: ticketId,
    metadata: {
      unit_id: parsed.data.unitId,
      category: parsed.data.category,
      photos_count: uploadRes.uploaded.length,
    },
  });

  revalidatePath(`/c/${condoSlug}/tickets`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
  return { success: "Ocorrência registrada com sucesso." };
}

export async function addTicketMessageAction(
  condoSlug: string,
  _prev: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = addTicketMessageSchema.safeParse({
    ticketId: formData.get("ticketId"),
    message: formData.get("message"),
    isInternalNote: ctx.isStaff && formData.get("isInternalNote") === "true",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Mensagem inválida." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: ticket } = await supabase
    .from("tickets")
    .select("id, status, first_response_at")
    .eq("id", parsed.data.ticketId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!ticket) return { error: "Ocorrência não encontrada ou sem permissão." };

  const rawFiles = formData
    .getAll("photos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  const uploadRes = await uploadTicketPhotos(ctx.condominium.id, ticket.id, rawFiles, 3);
  if (!uploadRes.ok) return { error: uploadRes.error };

  const { error: msgErr } = await supabase.from("ticket_messages").insert({
    condominium_id: ctx.condominium.id,
    ticket_id: ticket.id,
    author_id: ctx.user.id,
    message: parsed.data.message,
    attachment_paths: uploadRes.uploaded,
    is_internal_note: parsed.data.isInternalNote,
  });

  if (msgErr) {
    if (uploadRes.uploaded.length > 0) {
      await supabase.storage
        .from("condo-tickets")
        .remove(uploadRes.uploaded.map((u) => u.path));
    }
    return { error: msgErr.message };
  }

  // SLA: grava primeira resposta automática quando equipe envia 1ª resposta pública ao morador
  if (ctx.isStaff && !parsed.data.isInternalNote && !ticket.first_response_at) {
    await supabase
      .from("tickets")
      .update({ first_response_at: new Date().toISOString() })
      .eq("id", ticket.id)
      .eq("condominium_id", ctx.condominium.id);
  }

  revalidatePath(`/c/${condoSlug}/tickets`);
  return { success: parsed.data.isInternalNote ? "Nota interna adicionada." : "Resposta enviada." };
}

export async function updateTicketAction(
  condoSlug: string,
  _prev: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = updateTicketSchema.safeParse({
    ticketId: formData.get("ticketId"),
    status: formData.get("status"),
    assignedTo: formData.get("assignedTo")?.toString() ?? "",
    isPublicMaintenance: formData.has("isPublicMaintenance")
      ? formData.get("isPublicMaintenance") === "true"
      : undefined,
    publicSummary: formData.get("publicSummary")?.toString() ?? "",
    statusNote: formData.get("statusNote")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados da atualização." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: ticket } = await supabase
    .from("tickets")
    .select("id, status, first_response_at, resolved_at")
    .eq("id", parsed.data.ticketId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!ticket) return { error: "Ocorrência não encontrada ou sem permissão." };

  const currentStatus = ticket.status as TicketStatus;

  // Morador só pode cancelar ocorrência aberta, encerrar resolvida ou reabrir resolvida
  if (!ctx.isStaff) {
    const allowedResident =
      (currentStatus === "open" && parsed.data.status === "canceled") ||
      (currentStatus === "resolved" &&
        (parsed.data.status === "closed" || parsed.data.status === "open"));
    if (!allowedResident) {
      return { error: "Você não tem permissão para alterar para este status." };
    }
  } else if (!canTransitionTicket(currentStatus, parsed.data.status)) {
    return {
      error: `Transição de "${TICKET_STATUS_LABELS[currentStatus]}" para "${TICKET_STATUS_LABELS[parsed.data.status]}" não permitida.`,
    };
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    status: parsed.data.status,
  };

  if (ctx.isStaff) {
    patch.assigned_to = parsed.data.assignedTo;
    if (!ticket.first_response_at && parsed.data.status !== "open") {
      patch.first_response_at = nowIso;
    }
    if (
      (parsed.data.status === "resolved" || parsed.data.status === "closed") &&
      !ticket.resolved_at
    ) {
      patch.resolved_at = nowIso;
    }
    if (ctx.isAdmin && parsed.data.isPublicMaintenance !== undefined) {
      patch.is_public_maintenance = parsed.data.isPublicMaintenance;
      patch.public_summary = parsed.data.publicSummary || null;
    }
  }

  const { error: updErr } = await supabase
    .from("tickets")
    .update(patch)
    .eq("id", ticket.id)
    .eq("condominium_id", ctx.condominium.id);

  if (updErr) return { error: updErr.message };

  if (currentStatus !== parsed.data.status || parsed.data.statusNote) {
    const autoText =
      currentStatus !== parsed.data.status
        ? `Status alterado de "${TICKET_STATUS_LABELS[currentStatus]}" para "${TICKET_STATUS_LABELS[parsed.data.status]}".`
        : "";
    const noteBody = [autoText, parsed.data.statusNote].filter(Boolean).join(" ");

    if (noteBody) {
      await supabase.from("ticket_messages").insert({
        condominium_id: ctx.condominium.id,
        ticket_id: ticket.id,
        author_id: ctx.user.id,
        message: noteBody,
        is_internal_note: false,
      });
    }
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "ticket.updated",
    entityType: "ticket",
    entityId: ticket.id,
    metadata: {
      from: currentStatus,
      to: parsed.data.status,
      is_public_maintenance: patch.is_public_maintenance,
    },
  });

  revalidatePath(`/c/${condoSlug}/tickets`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
  return { success: "Ocorrência atualizada com sucesso." };
}

export async function convertTicketToWorkOrderAction(
  condoSlug: string,
  _prev: TicketActionState,
  formData: FormData
): Promise<TicketActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isStaff) return { error: "Apenas a gestão/zeladoria pode gerar Ordens de Serviço." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const ticketId = formData.get("ticketId")?.toString();
  if (!ticketId) return { error: "Ocorrência inválida." };

  const supabase = await createSupabaseServerClient();
  const { data: ticket } = await supabase
    .from("tickets")
    .select("id, title, description, category, location, status, first_response_at")
    .eq("id", ticketId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!ticket) return { error: "Ocorrência não encontrada." };

  const { data: existingWo } = await supabase
    .from("work_orders")
    .select("id, code")
    .eq("ticket_id", ticket.id)
    .eq("condominium_id", ctx.condominium.id)
    .maybeSingle();

  if (existingWo) {
    return { error: `Já existe a Ordem de Serviço ${existingWo.code} vinculada a esta ocorrência.` };
  }

  const code = generateWorkOrderCode();
  const woCategory = mapTicketCategoryToWorkOrderCategory(ticket.category as TicketCategory);

  const { data: createdWo, error: woErr } = await supabase
    .from("work_orders")
    .insert({
      condominium_id: ctx.condominium.id,
      code,
      title: ticket.title,
      description: ticket.description,
      category: woCategory,
      location: ticket.location,
      priority: "medium",
      dispatch_mode: "directed",
      ticket_id: ticket.id,
      status: "open",
      created_by: ctx.user.id,
      updated_by: ctx.user.id,
    })
    .select("id, code")
    .single();

  if (woErr || !createdWo) {
    return { error: woErr?.message ?? "Não foi possível gerar a Ordem de Serviço." };
  }

  await supabase.from("work_order_updates").insert({
    condominium_id: ctx.condominium.id,
    work_order_id: createdWo.id,
    author_id: ctx.user.id,
    previous_status: null,
    new_status: "open",
    note: `OS gerada automaticamente a partir da ocorrência "${ticket.title}".`,
  });

  if (ticket.status === "open") {
    await supabase
      .from("tickets")
      .update({
        status: "in_progress",
        first_response_at: ticket.first_response_at ?? new Date().toISOString(),
      })
      .eq("id", ticket.id)
      .eq("condominium_id", ctx.condominium.id);
  }

  await supabase.from("ticket_messages").insert({
    condominium_id: ctx.condominium.id,
    ticket_id: ticket.id,
    author_id: ctx.user.id,
    message: `Ordem de Serviço ${createdWo.code} aberta para atendimento técnico desta ocorrência.`,
    is_internal_note: false,
  });

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "ticket.converted_to_work_order",
    entityType: "ticket",
    entityId: ticket.id,
    metadata: { work_order_id: createdWo.id, work_order_code: createdWo.code },
  });

  revalidatePath(`/c/${condoSlug}/tickets`);
  revalidatePath(`/c/${condoSlug}/work-orders`);
  return { success: `Ordem de Serviço ${createdWo.code} gerada e vinculada!` };
}
