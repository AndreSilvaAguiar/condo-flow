"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { recordAuditLog } from "@/modules/tenancy/audit";
import { buildTenantStoragePath, validateUploadFile } from "@/modules/files/storage";
import { requireProviderUser } from "@/modules/work-orders/provider-context";
import {
  providerAddProgressUpdateSchema,
  providerCompleteWorkOrderSchema,
  providerDeleteQuoteSchema,
  providerSubmitQuoteSchema,
  providerUpdateScheduleSchema,
} from "@/modules/work-orders/provider-portal-schemas";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import {
  MAX_BRL_CENTS,
  parseBrlToCents,
  resolveWorkOrderUploadMimeType,
  type WorkOrderStatus,
} from "@/modules/work-orders/workflow";

export interface ProviderPortalActionState {
  error?: string;
  success?: string;
}

const IMAGE_ONLY_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const COMPLETABLE_STATUSES: readonly WorkOrderStatus[] = ["in_progress", "accepted", "scheduled"];

async function uploadProviderFiles(params: {
  supabase: Awaited<ReturnType<typeof requireProviderUser>>["supabase"];
  condominiumId: string;
  entityPath: string;
  files: File[];
  fileNamePrefix?: string;
  imagesOnly?: boolean;
  maxFiles?: number;
}): Promise<{ ok: true; uploaded: WorkOrderAttachmentMeta[] } | { ok: false; error: string }> {
  const {
    supabase,
    condominiumId,
    entityPath,
    files,
    fileNamePrefix = "",
    imagesOnly = false,
    maxFiles = 3,
  } = params;

  if (files.length === 0) {
    return { ok: true, uploaded: [] };
  }

  if (files.length > maxFiles) {
    return { ok: false, error: `Envie no máximo ${maxFiles} arquivos por vez.` };
  }

  const resolvedFiles = files.map((file) => {
    const fileName = file.name || "arquivo";
    const contentType = resolveWorkOrderUploadMimeType(fileName, file.type);
    return { file, fileName, contentType };
  });

  for (const item of resolvedFiles) {
    const check = validateUploadFile("condo-work-orders", {
      name: item.fileName,
      type: item.contentType,
      size: item.file.size,
    });
    if (!check.ok) return { ok: false, error: check.error };

    if (imagesOnly && !IMAGE_ONLY_MIMES.has(item.contentType)) {
      return {
        ok: false,
        error: `O arquivo "${item.fileName}" deve ser uma imagem JPG, PNG ou WebP.`,
      };
    }
  }

  const results = await Promise.allSettled(
    resolvedFiles.map(async (item): Promise<WorkOrderAttachmentMeta> => {
      const storagePath = buildTenantStoragePath({
        condominiumId,
        entityId: entityPath,
        fileName: fileNamePrefix ? `${fileNamePrefix}${item.fileName}` : item.fileName,
      });
      const buffer = Buffer.from(await item.file.arrayBuffer());
      const { error } = await supabase.storage
        .from("condo-work-orders")
        .upload(storagePath, buffer, { contentType: item.contentType, upsert: false });

      if (error) {
        throw new Error(`Falha ao enviar "${item.fileName}": ${error.message}`);
      }

      return { path: storagePath, name: item.fileName, size: item.file.size };
    })
  );

  const uploaded: WorkOrderAttachmentMeta[] = [];
  let firstError: string | null = null;

  for (const result of results) {
    if (result.status === "fulfilled") {
      uploaded.push(result.value);
    } else if (!firstError) {
      firstError =
        result.reason instanceof Error
          ? result.reason.message
          : "Falha ao enviar um ou mais arquivos.";
    }
  }

  if (firstError) {
    if (uploaded.length > 0) {
      await supabase.storage
        .from("condo-work-orders")
        .remove(uploaded.map((item) => item.path));
    }
    return { ok: false, error: firstError };
  }

  return { ok: true, uploaded };
}

export async function providerSubmitOrUpdateQuoteAction(
  _prev: ProviderPortalActionState,
  formData: FormData
): Promise<ProviderPortalActionState> {
  const { supabase, user, providerLinks } = await requireProviderUser();

  const amountInput =
    formData.get("amount")?.toString() ?? formData.get("amountRaw")?.toString() ?? "";

  const parsed = providerSubmitQuoteSchema.safeParse({
    workOrderId: formData.get("workOrderId")?.toString() ?? "",
    amountRaw: amountInput,
    notes: formData.get("notes")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados do orçamento." };
  }

  const amountCents = parseBrlToCents(parsed.data.amountRaw);
  if (amountCents === null || amountCents < 0 || amountCents > MAX_BRL_CENTS) {
    return { error: "Informe um valor de orçamento válido em reais." };
  }

  // Seleção estrita de colunas operacionais (NUNCA selecionar colunas comerciais/PIN)
  const { data: wo, error: woErr } = await supabase
    .from("work_orders")
    .select("id, condominium_id, code, category, status, assigned_provider_id")
    .eq("id", parsed.data.workOrderId)
    .maybeSingle();

  if (woErr || !wo) {
    return { error: "Ordem de serviço não encontrada ou sem permissão de acesso." };
  }

  const link = providerLinks.find((item) => item.condominiumId === wo.condominium_id);
  if (!link) {
    return { error: "Você não possui vínculo ativo de prestador neste condomínio." };
  }
  if (!link.isWritable) {
    return { error: "Condomínio temporariamente suspenso: envio de orçamento bloqueado." };
  }

  if (wo.status !== "open") {
    return {
      error: "Orçamentos só podem ser enviados ou editados enquanto a OS estiver Em Aberto.",
    };
  }

  const isEligible =
    wo.assigned_provider_id === link.providerId ||
    (wo.assigned_provider_id === null && wo.category === link.specialty);

  if (!isEligible) {
    return {
      error: "Esta Ordem de Serviço não está disponível para o seu perfil ou especialidade.",
    };
  }

  const { data: existingQuote, error: existingErr } = await supabase
    .from("work_order_quotes")
    .select("id, file_path, file_name, file_size, is_selected")
    .eq("work_order_id", wo.id)
    .eq("condominium_id", wo.condominium_id)
    .eq("provider_id", link.providerId)
    .maybeSingle();

  if (existingErr) {
    return { error: `Não foi possível verificar orçamento existente: ${existingErr.message}` };
  }

  if (existingQuote?.is_selected) {
    return {
      error: "Seu orçamento já foi selecionado como vencedor e não pode mais ser editado.",
    };
  }

  const rawFile = formData.get("quoteFile");
  const hasNewFile = rawFile instanceof File && rawFile.size > 0;

  if (!existingQuote && !hasNewFile) {
    return { error: "Anexe o arquivo do orçamento (PDF ou imagem até 5 MB)." };
  }

  const quoteId = existingQuote ? (existingQuote.id as string) : crypto.randomUUID();
  let uploadedPath: string | null = null;
  let uploadedFileName: string | null = null;
  let uploadedFileSize: number | null = null;

  if (hasNewFile) {
    const fileName = rawFile.name || "orcamento";
    const contentType = resolveWorkOrderUploadMimeType(fileName, rawFile.type);
    const check = validateUploadFile("condo-work-orders", {
      name: fileName,
      type: contentType,
      size: rawFile.size,
    });
    if (!check.ok) {
      return { error: check.error };
    }

    const storagePath = buildTenantStoragePath({
      condominiumId: wo.condominium_id as string,
      entityId: `${wo.id}/quotes/${quoteId}`,
      fileName,
    });

    const buffer = Buffer.from(await rawFile.arrayBuffer());
    const { error: uploadErr } = await supabase.storage
      .from("condo-work-orders")
      .upload(storagePath, buffer, { contentType, upsert: false });

    if (uploadErr) {
      return { error: `Falha ao enviar arquivo do orçamento: ${uploadErr.message}` };
    }

    uploadedPath = storagePath;
    uploadedFileName = fileName;
    uploadedFileSize = rawFile.size;
  }

  if (existingQuote) {
    const updatePatch: Record<string, unknown> = {
      supplier_name: link.companyName,
      amount_cents: amountCents,
      notes: parsed.data.notes || null,
    };

    if (uploadedPath && uploadedFileName && uploadedFileSize !== null) {
      updatePatch.file_path = uploadedPath;
      updatePatch.file_name = uploadedFileName;
      updatePatch.file_size = uploadedFileSize;
    }

    const { error: updateErr } = await supabase
      .from("work_order_quotes")
      .update(updatePatch)
      .eq("id", quoteId)
      .eq("condominium_id", wo.condominium_id)
      .eq("provider_id", link.providerId)
      .eq("is_selected", false);

    if (updateErr) {
      if (uploadedPath) {
        await supabase.storage.from("condo-work-orders").remove([uploadedPath]);
      }
      return { error: `Não foi possível atualizar o orçamento: ${updateErr.message}` };
    }

    if (uploadedPath && existingQuote.file_path && existingQuote.file_path !== uploadedPath) {
      await supabase.storage
        .from("condo-work-orders")
        .remove([existingQuote.file_path as string]);
    }
  } else {
    const { error: insertErr } = await supabase.from("work_order_quotes").insert({
      id: quoteId,
      condominium_id: wo.condominium_id,
      work_order_id: wo.id,
      provider_id: link.providerId,
      supplier_name: link.companyName,
      amount_cents: amountCents,
      file_path: uploadedPath!,
      file_name: uploadedFileName!,
      file_size: uploadedFileSize!,
      is_selected: false,
      notes: parsed.data.notes || null,
      uploaded_by: user.id,
    });

    if (insertErr) {
      if (uploadedPath) {
        await supabase.storage.from("condo-work-orders").remove([uploadedPath]);
      }
      if (insertErr.code === "23505") {
        return {
          error: "Você já enviou um orçamento para esta OS. Recarregue a página para editá-lo.",
        };
      }
      return { error: `Não foi possível salvar o orçamento: ${insertErr.message}` };
    }
  }

  await recordAuditLog({
    condominiumId: wo.condominium_id as string,
    actorId: user.id,
    action: "work_order_quote.provider_submitted",
    entityType: "work_order_quote",
    entityId: quoteId,
    metadata: {
      work_order_id: wo.id,
      work_order_code: wo.code,
      provider_id: link.providerId,
      company_name: link.companyName,
      amount_cents: amountCents,
      is_update: Boolean(existingQuote),
    },
  });

  revalidatePath("/provider");
  revalidatePath("/work-orders");
  revalidatePath(`/c/${link.condoSlug}/work-orders`);

  return {
    success: existingQuote
      ? "Orçamento atualizado com sucesso."
      : "Orçamento enviado com sucesso ao condomínio.",
  };
}

export async function providerDeleteOwnQuoteAction(
  formData: FormData
): Promise<ProviderPortalActionState> {
  const { supabase, user, providerLinks } = await requireProviderUser();

  const parsed = providerDeleteQuoteSchema.safeParse({
    quoteId: formData.get("quoteId")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Orçamento inválido." };
  }

  const { data: quote, error: fetchErr } = await supabase
    .from("work_order_quotes")
    .select("id, condominium_id, work_order_id, provider_id, file_path, is_selected")
    .eq("id", parsed.data.quoteId)
    .maybeSingle();

  if (fetchErr || !quote) {
    return { error: "Orçamento não encontrado ou sem permissão para exclusão." };
  }

  const link = providerLinks.find(
    (item) => item.condominiumId === quote.condominium_id && item.providerId === quote.provider_id
  );
  if (!link) {
    return { error: "Você não tem permissão para excluir este orçamento." };
  }
  if (!link.isWritable) {
    return { error: "Condomínio temporariamente suspenso: exclusão bloqueada." };
  }
  if (quote.is_selected) {
    return { error: "Orçamento já escolhido como vencedor não pode ser removido." };
  }

  const { data: wo, error: woErr } = await supabase
    .from("work_orders")
    .select("id, code, status")
    .eq("id", quote.work_order_id)
    .eq("condominium_id", quote.condominium_id)
    .maybeSingle();

  if (woErr || !wo) {
    return { error: "Ordem de serviço associada não encontrada." };
  }
  if (wo.status !== "open") {
    return { error: "Só é possível remover o orçamento enquanto a OS estiver Em Aberto." };
  }

  const { error: deleteErr } = await supabase
    .from("work_order_quotes")
    .delete()
    .eq("id", quote.id)
    .eq("condominium_id", quote.condominium_id)
    .eq("provider_id", link.providerId)
    .eq("is_selected", false);

  if (deleteErr) {
    return { error: `Não foi possível excluir o orçamento: ${deleteErr.message}` };
  }

  if (quote.file_path) {
    await supabase.storage.from("condo-work-orders").remove([quote.file_path as string]);
  }

  await recordAuditLog({
    condominiumId: quote.condominium_id as string,
    actorId: user.id,
    action: "work_order_quote.provider_deleted",
    entityType: "work_order_quote",
    entityId: quote.id as string,
    metadata: {
      work_order_id: wo.id,
      work_order_code: wo.code,
      provider_id: link.providerId,
      company_name: link.companyName,
    },
  });

  revalidatePath("/provider");
  revalidatePath("/work-orders");
  revalidatePath(`/c/${link.condoSlug}/work-orders`);

  return { success: "Seu orçamento foi removido com sucesso." };
}

export async function providerUpdateScheduleAction(
  _prev: ProviderPortalActionState,
  formData: FormData
): Promise<ProviderPortalActionState> {
  const { supabase, user, providerLinks } = await requireProviderUser();

  const parsed = providerUpdateScheduleSchema.safeParse({
    workOrderId: formData.get("workOrderId")?.toString() ?? "",
    scheduledFor: formData.get("scheduledFor")?.toString() ?? "",
    note: formData.get("note")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique a data do agendamento." };
  }

  const { data: wo, error: woErr } = await supabase
    .from("work_orders")
    .select("id, condominium_id, code, status, assigned_provider_id")
    .eq("id", parsed.data.workOrderId)
    .maybeSingle();

  if (woErr || !wo) {
    return { error: "Ordem de serviço não encontrada ou sem permissão." };
  }

  const link = providerLinks.find((item) => item.condominiumId === wo.condominium_id);
  if (!link || wo.assigned_provider_id !== link.providerId) {
    return { error: "Apenas o prestador atribuído à OS pode atualizar o agendamento." };
  }
  if (!link.isWritable) {
    return { error: "Condomínio temporariamente suspenso: alteração bloqueada." };
  }
  if (wo.status === "completed" || wo.status === "canceled") {
    return { error: "Não é possível agendar uma OS finalizada ou cancelada." };
  }

  const scheduledDate = new Date(parsed.data.scheduledFor);
  if (Number.isNaN(scheduledDate.getTime())) {
    return { error: "Data e hora de agendamento inválidas." };
  }
  const scheduledIso = scheduledDate.toISOString();

  const { error: updateErr } = await supabase
    .from("work_orders")
    .update({
      scheduled_for: scheduledIso,
      updated_by: user.id,
    })
    .eq("id", wo.id)
    .eq("condominium_id", wo.condominium_id);

  if (updateErr) {
    return { error: `Não foi possível atualizar o agendamento: ${updateErr.message}` };
  }

  const formattedSchedule = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(scheduledDate);

  const noteSuffix = parsed.data.note ? ` — ${parsed.data.note}` : "";

  await supabase.from("work_order_updates").insert({
    condominium_id: wo.condominium_id,
    work_order_id: wo.id,
    author_id: user.id,
    previous_status: wo.status,
    new_status: wo.status,
    note: `Agendamento definido por ${link.companyName} para ${formattedSchedule}${noteSuffix}`,
    attachment_paths: [],
  });

  await recordAuditLog({
    condominiumId: wo.condominium_id as string,
    actorId: user.id,
    action: "work_order.provider_scheduled",
    entityType: "work_order",
    entityId: wo.id as string,
    metadata: {
      code: wo.code,
      provider_id: link.providerId,
      company_name: link.companyName,
      scheduled_for: scheduledIso,
    },
  });

  revalidatePath("/provider");
  revalidatePath("/work-orders");
  revalidatePath(`/c/${link.condoSlug}/work-orders`);

  return { success: "Data de agendamento atualizada com sucesso." };
}

export async function providerAddProgressUpdateAction(
  _prev: ProviderPortalActionState,
  formData: FormData
): Promise<ProviderPortalActionState> {
  const { supabase, user, providerLinks } = await requireProviderUser();

  const parsed = providerAddProgressUpdateSchema.safeParse({
    workOrderId: formData.get("workOrderId")?.toString() ?? "",
    note: formData.get("note")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados da atualização." };
  }

  const { data: wo, error: woErr } = await supabase
    .from("work_orders")
    .select("id, condominium_id, code, status, assigned_provider_id")
    .eq("id", parsed.data.workOrderId)
    .maybeSingle();

  if (woErr || !wo) {
    return { error: "Ordem de serviço não encontrada ou sem permissão." };
  }

  const link = providerLinks.find((item) => item.condominiumId === wo.condominium_id);
  if (!link || wo.assigned_provider_id !== link.providerId) {
    return { error: "Apenas o prestador atribuído à OS pode registrar atualizações." };
  }
  if (!link.isWritable) {
    return { error: "Condomínio temporariamente suspenso: atualização bloqueada." };
  }
  if (wo.status === "completed" || wo.status === "canceled") {
    return { error: "Não é possível adicionar atualizações em uma OS finalizada ou cancelada." };
  }

  const attachmentFiles = formData
    .getAll("attachments")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  const uploadRes = await uploadProviderFiles({
    supabase,
    condominiumId: wo.condominium_id as string,
    entityPath: `${wo.id}/updates`,
    files: attachmentFiles,
    imagesOnly: false,
    maxFiles: 3,
  });

  if (!uploadRes.ok) {
    return { error: uploadRes.error };
  }

  const { error: insertErr } = await supabase.from("work_order_updates").insert({
    condominium_id: wo.condominium_id,
    work_order_id: wo.id,
    author_id: user.id,
    previous_status: wo.status,
    new_status: wo.status,
    note: parsed.data.note,
    attachment_paths: uploadRes.uploaded,
  });

  if (insertErr) {
    if (uploadRes.uploaded.length > 0) {
      await supabase.storage
        .from("condo-work-orders")
        .remove(uploadRes.uploaded.map((item) => item.path));
    }
    return { error: `Não foi possível registrar o andamento: ${insertErr.message}` };
  }

  await recordAuditLog({
    condominiumId: wo.condominium_id as string,
    actorId: user.id,
    action: "work_order.provider_update",
    entityType: "work_order",
    entityId: wo.id as string,
    metadata: {
      code: wo.code,
      provider_id: link.providerId,
      company_name: link.companyName,
      attachments_count: uploadRes.uploaded.length,
    },
  });

  revalidatePath("/provider");
  revalidatePath("/work-orders");
  revalidatePath(`/c/${link.condoSlug}/work-orders`);

  return { success: "Atualização de andamento registrada na linha do tempo." };
}

export async function providerCompleteWorkOrderAction(
  _prev: ProviderPortalActionState,
  formData: FormData
): Promise<ProviderPortalActionState> {
  const { supabase, user, providerLinks } = await requireProviderUser();

  const parsed = providerCompleteWorkOrderSchema.safeParse({
    workOrderId: formData.get("workOrderId")?.toString() ?? "",
    attendantName: formData.get("attendantName")?.toString() ?? "",
    recordedAt: formData.get("recordedAt")?.toString() ?? "",
    completionNotes: formData.get("completionNotes")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os campos de finalização." };
  }

  const beforeFiles = formData
    .getAll("beforePhotos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);
  const afterFiles = formData
    .getAll("afterPhotos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (beforeFiles.length === 0) {
    return { error: "Anexe pelo menos 1 foto de ANTES do trabalho." };
  }
  if (afterFiles.length === 0) {
    return { error: "Anexe pelo menos 1 foto de DEPOIS do trabalho." };
  }
  if (beforeFiles.length > 3 || afterFiles.length > 3) {
    return { error: "Envie no máximo 3 fotos de Antes e 3 fotos de Depois." };
  }

  // Seleção estrita de colunas operacionais (NUNCA selecionar colunas comerciais/PIN)
  const { data: wo, error: woErr } = await supabase
    .from("work_orders")
    .select(
      "id, condominium_id, code, status, assigned_provider_id, before_photo_paths, after_photo_paths"
    )
    .eq("id", parsed.data.workOrderId)
    .maybeSingle();

  if (woErr || !wo) {
    return { error: "Ordem de serviço não encontrada ou sem permissão." };
  }

  const link = providerLinks.find((item) => item.condominiumId === wo.condominium_id);
  if (!link || wo.assigned_provider_id !== link.providerId) {
    return { error: "Apenas o prestador atribuído à OS pode finalizá-la." };
  }
  if (!link.isWritable) {
    return { error: "Condomínio temporariamente suspenso: finalização bloqueada." };
  }

  const currentStatus = wo.status as WorkOrderStatus;
  if (currentStatus === "completed") {
    return { error: "Esta Ordem de Serviço já foi finalizada." };
  }
  if (currentStatus === "canceled") {
    return { error: "Esta Ordem de Serviço está cancelada e não pode ser finalizada." };
  }
  if (!COMPLETABLE_STATUSES.includes(currentStatus)) {
    return {
      error:
        "Esta OS ainda aguarda aprovação e liberação do síndico para Em Execução antes da finalização.",
    };
  }

  const [beforeUpload, afterUpload] = await Promise.all([
    uploadProviderFiles({
      supabase,
      condominiumId: wo.condominium_id as string,
      entityPath: wo.id as string,
      files: beforeFiles,
      fileNamePrefix: "antes-",
      imagesOnly: true,
      maxFiles: 3,
    }),
    uploadProviderFiles({
      supabase,
      condominiumId: wo.condominium_id as string,
      entityPath: wo.id as string,
      files: afterFiles,
      fileNamePrefix: "depois-",
      imagesOnly: true,
      maxFiles: 3,
    }),
  ]);

  if (!beforeUpload.ok || !afterUpload.ok) {
    const cleanupPaths = [
      ...(beforeUpload.ok ? beforeUpload.uploaded.map((item) => item.path) : []),
      ...(afterUpload.ok ? afterUpload.uploaded.map((item) => item.path) : []),
    ];
    if (cleanupPaths.length > 0) {
      await supabase.storage.from("condo-work-orders").remove(cleanupPaths);
    }
    return {
      error: !beforeUpload.ok ? beforeUpload.error : (!afterUpload.ok ? afterUpload.error : "Erro ao enviar fotos."),
    };
  }

  const existingBefore = Array.isArray(wo.before_photo_paths)
    ? (wo.before_photo_paths as WorkOrderAttachmentMeta[])
    : [];
  const existingAfter = Array.isArray(wo.after_photo_paths)
    ? (wo.after_photo_paths as WorkOrderAttachmentMeta[])
    : [];

  const nowIso = new Date().toISOString();
  const recordedDate = new Date(parsed.data.recordedAt);
  const recordedIso = Number.isNaN(recordedDate.getTime()) ? nowIso : recordedDate.toISOString();

  const { error: updErr } = await supabase
    .from("work_orders")
    .update({
      status: "completed",
      completed_at: nowIso,
      provider_access_enabled: false,
      before_photo_paths: [...existingBefore, ...beforeUpload.uploaded],
      after_photo_paths: [...existingAfter, ...afterUpload.uploaded],
      provider_completion_notes: parsed.data.completionNotes,
      provider_recorded_at: recordedIso,
      provider_completed_by_name: parsed.data.attendantName,
      updated_by: user.id,
    })
    .eq("id", wo.id)
    .eq("condominium_id", wo.condominium_id);

  if (updErr) {
    const cleanupPaths = [
      ...beforeUpload.uploaded.map((item) => item.path),
      ...afterUpload.uploaded.map((item) => item.path),
    ];
    if (cleanupPaths.length > 0) {
      await supabase.storage.from("condo-work-orders").remove(cleanupPaths);
    }
    return { error: `Não foi possível finalizar a OS: ${updErr.message}` };
  }

  await supabase.from("work_order_updates").insert({
    condominium_id: wo.condominium_id,
    work_order_id: wo.id,
    author_id: user.id,
    previous_status: currentStatus,
    new_status: "completed",
    note: `[Finalizado pelo prestador: ${link.companyName} — Técnico: ${parsed.data.attendantName}] ${parsed.data.completionNotes}`,
    attachment_paths: [...beforeUpload.uploaded, ...afterUpload.uploaded],
  });

  await recordAuditLog({
    condominiumId: wo.condominium_id as string,
    actorId: user.id,
    action: "work_order.completed_by_provider_portal",
    entityType: "work_order",
    entityId: wo.id as string,
    metadata: {
      code: wo.code,
      provider_id: link.providerId,
      company_name: link.companyName,
      attendant_name: parsed.data.attendantName,
      recorded_at: recordedIso,
      before_photos: beforeUpload.uploaded.length,
      after_photos: afterUpload.uploaded.length,
    },
  });

  revalidatePath("/provider");
  revalidatePath("/work-orders");
  revalidatePath(`/c/${link.condoSlug}/work-orders`);
  revalidatePath(`/c/${link.condoSlug}/notices`);

  return {
    success: `Ordem de Serviço ${wo.code} finalizada com sucesso! O síndico já pode consultar as fotos e o relato.`,
  };
}
