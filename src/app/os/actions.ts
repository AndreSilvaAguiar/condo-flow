"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recordAuditLog } from "@/modules/tenancy/audit";
import {
  buildTenantStoragePath,
  validateUploadFile,
} from "@/modules/files/storage";
import {
  createProviderSessionToken,
  MAX_PROVIDER_PIN_ATTEMPTS,
  PROVIDER_LOCK_MINUTES,
  PROVIDER_SESSION_COOKIE,
  verifyProviderPin,
  verifyProviderSessionToken,
} from "@/modules/work-orders/provider-auth";
import {
  providerFinalizeWorkOrderSchema,
  providerLoginSchema,
  type WorkOrderAttachmentMeta,
} from "@/modules/work-orders/schemas";

export interface ProviderActionState {
  error?: string;
  success?: string;
}

export async function providerLoginAction(
  _prev: ProviderActionState,
  formData: FormData
): Promise<ProviderActionState> {
  const parsed = providerLoginSchema.safeParse({
    code: formData.get("code"),
    pin: formData.get("pin"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Informe código e senha da OS." };
  }

  const normalizedCode = parsed.data.code.trim().toUpperCase();
  const admin = createSupabaseAdminClient();

  const { data: wo } = await admin
    .from("work_orders")
    .select(
      `
      id,
      condominium_id,
      code,
      status,
      provider_access_enabled,
      provider_access_pin_hash,
      provider_access_salt,
      provider_access_failed_attempts,
      provider_access_locked_until
    `
    )
    .ilike("code", normalizedCode)
    .maybeSingle();

  if (!wo || !wo.provider_access_pin_hash || !wo.provider_access_salt) {
    return { error: "Código da OS ou senha inválidos." };
  }

  if (!wo.provider_access_enabled && wo.status !== "completed") {
    return {
      error: "O acesso do prestador para esta OS está desativado. Solicite um novo link ao síndico.",
    };
  }

  if (
    wo.provider_access_locked_until &&
    new Date(wo.provider_access_locked_until).getTime() > Date.now()
  ) {
    return {
      error: `Muitas tentativas incorretas. Aguarde ${PROVIDER_LOCK_MINUTES} minutos ou peça uma nova senha ao síndico.`,
    };
  }

  const validPin = verifyProviderPin(
    parsed.data.pin,
    wo.provider_access_salt,
    wo.provider_access_pin_hash
  );

  if (!validPin) {
    const nextAttempts = (wo.provider_access_failed_attempts ?? 0) + 1;
    const lockedUntil =
      nextAttempts >= MAX_PROVIDER_PIN_ATTEMPTS
        ? new Date(Date.now() + PROVIDER_LOCK_MINUTES * 60 * 1000).toISOString()
        : null;

    await admin
      .from("work_orders")
      .update({
        provider_access_failed_attempts: nextAttempts,
        provider_access_locked_until: lockedUntil,
      })
      .eq("id", wo.id);

    return {
      error: lockedUntil
        ? `Senha incorreta. Acesso bloqueado por ${PROVIDER_LOCK_MINUTES} minutos por segurança.`
        : "Código da OS ou senha inválidos.",
    };
  }

  await admin
    .from("work_orders")
    .update({
      provider_access_failed_attempts: 0,
      provider_access_locked_until: null,
    })
    .eq("id", wo.id);

  const sessionToken = createProviderSessionToken({
    workOrderId: wo.id,
    code: wo.code,
    pinHash: wo.provider_access_pin_hash,
  });

  const cookieStore = await cookies();
  cookieStore.set(PROVIDER_SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 24 * 60 * 60,
  });

  await recordAuditLog({
    condominiumId: wo.condominium_id,
    actorId: null,
    action: "work_order.provider_authenticated",
    entityType: "work_order",
    entityId: wo.id,
    metadata: { code: wo.code },
  });

  redirect(`/os/${encodeURIComponent(wo.code)}`);
}

export async function providerLogoutAction(code: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(PROVIDER_SESSION_COOKIE);
  redirect(`/os/${encodeURIComponent(code)}`);
}

export async function providerFinalizeWorkOrderAction(
  code: string,
  _prev: ProviderActionState,
  formData: FormData
): Promise<ProviderActionState> {
  const cookieStore = await cookies();
  const session = verifyProviderSessionToken(cookieStore.get(PROVIDER_SESSION_COOKIE)?.value);

  if (!session || session.code !== code.trim().toUpperCase()) {
    return { error: "Sua sessão expirou. Faça login novamente com o código e a senha da OS." };
  }

  const parsed = providerFinalizeWorkOrderSchema.safeParse({
    attendantName: formData.get("attendantName"),
    providerCompanyName: formData.get("providerCompanyName")?.toString() ?? "",
    recordedAt: formData.get("recordedAt"),
    completionNotes: formData.get("completionNotes"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os campos obrigatórios." };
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

  for (const file of [...beforeFiles, ...afterFiles]) {
    const check = validateUploadFile("condo-work-orders", file);
    if (!check.ok) return { error: check.error };
  }

  const admin = createSupabaseAdminClient();
  const { data: wo } = await admin
    .from("work_orders")
    .select(
      `
      id,
      condominium_id,
      code,
      status,
      created_by,
      assigned_provider_id,
      before_photo_paths,
      after_photo_paths,
      provider_access_enabled,
      provider_access_pin_hash,
      condominium:condominiums(slug, status),
      assigned_provider:service_providers(company_name)
    `
    )
    .eq("id", session.workOrderId)
    .single();

  if (!wo || !wo.provider_access_pin_hash) {
    return { error: "Ordem de serviço não encontrada." };
  }

  if (wo.provider_access_pin_hash.slice(0, 16) !== session.pinHashPrefix) {
    return { error: "A senha desta OS foi alterada pelo síndico. Entre novamente." };
  }

  if (wo.status === "completed") {
    return { error: "Esta Ordem de Serviço já foi finalizada." };
  }
  if (wo.status === "canceled" || !wo.provider_access_enabled) {
    return { error: "Esta Ordem de Serviço não está mais aberta para finalização." };
  }

  const condoObj = Array.isArray(wo.condominium) ? wo.condominium[0] : wo.condominium;
  if (condoObj?.status === "suspended") {
    return { error: "Condomínio temporariamente suspenso." };
  }

  const assignedProviderObj = Array.isArray(wo.assigned_provider)
    ? wo.assigned_provider[0]
    : wo.assigned_provider;
  const assignedProviderName =
    typeof assignedProviderObj?.company_name === "string" &&
    assignedProviderObj.company_name.trim().length > 0
      ? assignedProviderObj.company_name.trim()
      : null;

  const submittedCompanyName = (parsed.data.providerCompanyName ?? "").trim();
  if (!assignedProviderName && submittedCompanyName.length < 2) {
    return {
      error: "Informe o nome da empresa ou prestador responsável pelo atendimento.",
    };
  }

  const officialCompanyName = assignedProviderName ?? submittedCompanyName;
  const attendantName = parsed.data.attendantName.trim();
  const storedCompletedByName = assignedProviderName
    ? attendantName
    : `${officialCompanyName} — Técnico: ${attendantName}`;

  const uploadedBefore: WorkOrderAttachmentMeta[] = [];
  const uploadedAfter: WorkOrderAttachmentMeta[] = [];

  try {
    for (const file of beforeFiles) {
      const storagePath = buildTenantStoragePath({
        condominiumId: wo.condominium_id,
        entityId: wo.id,
        fileName: `antes-${file.name}`,
      });
      const buffer = Buffer.from(await file.arrayBuffer());
      const { error } = await admin.storage
        .from("condo-work-orders")
        .upload(storagePath, buffer, { contentType: file.type, upsert: false });
      if (error) throw new Error(`Erro ao enviar foto de Antes: ${error.message}`);
      uploadedBefore.push({ path: storagePath, name: file.name, size: file.size });
    }

    for (const file of afterFiles) {
      const storagePath = buildTenantStoragePath({
        condominiumId: wo.condominium_id,
        entityId: wo.id,
        fileName: `depois-${file.name}`,
      });
      const buffer = Buffer.from(await file.arrayBuffer());
      const { error } = await admin.storage
        .from("condo-work-orders")
        .upload(storagePath, buffer, { contentType: file.type, upsert: false });
      if (error) throw new Error(`Erro ao enviar foto de Depois: ${error.message}`);
      uploadedAfter.push({ path: storagePath, name: file.name, size: file.size });
    }
  } catch (err) {
    const cleanup = [...uploadedBefore, ...uploadedAfter].map((p) => p.path);
    if (cleanup.length > 0) {
      await admin.storage.from("condo-work-orders").remove(cleanup);
    }
    return { error: err instanceof Error ? err.message : "Erro ao enviar fotos." };
  }

  const existingBefore = Array.isArray(wo.before_photo_paths)
    ? (wo.before_photo_paths as WorkOrderAttachmentMeta[])
    : [];
  const existingAfter = Array.isArray(wo.after_photo_paths)
    ? (wo.after_photo_paths as WorkOrderAttachmentMeta[])
    : [];

  const recordedDate = new Date(parsed.data.recordedAt);
  const recordedIso = Number.isNaN(recordedDate.getTime())
    ? new Date().toISOString()
    : recordedDate.toISOString();

  const { error: updErr } = await admin
    .from("work_orders")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
      provider_recorded_at: recordedIso,
      provider_completion_notes: parsed.data.completionNotes,
      provider_completed_by_name: storedCompletedByName,
      provider_access_enabled: false,
      before_photo_paths: [...existingBefore, ...uploadedBefore],
      after_photo_paths: [...existingAfter, ...uploadedAfter],
    })
    .eq("id", wo.id);

  if (updErr) {
    return { error: updErr.message };
  }

  await admin.from("work_order_updates").insert({
    condominium_id: wo.condominium_id,
    work_order_id: wo.id,
    author_id: wo.created_by,
    previous_status: wo.status,
    new_status: "completed",
    note: `[Finalizado pelo prestador: ${officialCompanyName} | Funcionário: ${attendantName}] ${parsed.data.completionNotes}`,
    attachment_paths: [...uploadedBefore, ...uploadedAfter],
  });

  await recordAuditLog({
    condominiumId: wo.condominium_id,
    actorId: null,
    action: "work_order.provider_completed",
    entityType: "work_order",
    entityId: wo.id,
    metadata: {
      code: wo.code,
      provider_company_name: officialCompanyName,
      attendant_name: attendantName,
      completed_by_name: storedCompletedByName,
      recorded_at: recordedIso,
      before_photos: uploadedBefore.length,
      after_photos: uploadedAfter.length,
    },
  });

  revalidatePath(`/os/${encodeURIComponent(wo.code)}`);
  revalidatePath("/work-orders");
  if (condoObj?.slug) {
    revalidatePath(`/c/${condoObj.slug}/work-orders`);
    revalidatePath(`/c/${condoObj.slug}/notices`);
  }

  return { success: "Ordem de Serviço finalizada com sucesso! O síndico já pode ver o registro." };
}
