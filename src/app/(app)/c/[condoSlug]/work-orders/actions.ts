"use server";

import crypto from "crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import { recordAuditLog } from "@/modules/tenancy/audit";
import {
  buildTenantStoragePath,
  validateUploadFile,
} from "@/modules/files/storage";
import {
  addQuoteSchema,
  createProviderSchema,
  createWorkOrderSchema,
  dispatchWorkOrderSchema,
  respondOfferSchema,
  selectWinningQuoteSchema,
  startExecutionSchema,
  updateProviderSchema,
  updateWorkOrderStatusSchema,
  type WorkOrderAttachmentMeta,
} from "@/modules/work-orders/schemas";
import {
  buildProviderWhatsAppUrl,
  canMoveWorkOrderToExecution,
  canTransitionWorkOrder,
  generateWorkOrderCode,
  MAX_BRL_CENTS,
  normalizeBrazilianPhoneForWhatsApp,
  parseBrlToCents,
  resolveWorkOrderUploadMimeType,
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import { createPinCredentials } from "@/modules/work-orders/provider-auth";
import { hashInviteToken } from "@/modules/tenancy/invitations";
import { BRAND } from "@/config/brand";
import { getPublicEnv } from "@/lib/env";

export interface WorkOrderActionState {
  error?: string;
  success?: string;
  generatedPin?: string;
  providerLink?: string;
  whatsappUrl?: string;
  whatsappMessage?: string;
}

export async function createProviderAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode cadastrar prestadores." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createProviderSchema.safeParse({
    companyName: formData.get("companyName"),
    contactName: formData.get("contactName")?.toString() ?? "",
    specialty: formData.get("specialty")?.toString() || "predial",
    phone: formData.get("phone")?.toString() ?? "",
    email: formData.get("email")?.toString() ?? "",
    documentNumber: formData.get("documentNumber")?.toString() ?? "",
    notes: formData.get("notes")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados do prestador." };
  }

  const supabase = await createSupabaseServerClient();
  const normalizedEmail = parsed.data.email ? parsed.data.email.trim().toLowerCase() : null;

  // Se o e-mail já pertence a uma conta CondoFlow (e ainda não está vinculado a outro prestador neste condomínio), vincula automaticamente
  let autoLinkedUserId: string | null = null;
  if (normalizedEmail) {
    const admin = createSupabaseAdminClient();
    const { data: existingProfile } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", normalizedEmail)
      .maybeSingle();

    if (existingProfile?.id) {
      const { data: duplicate } = await supabase
        .from("service_providers")
        .select("id")
        .eq("condominium_id", ctx.condominium.id)
        .eq("user_id", existingProfile.id)
        .maybeSingle();

      if (!duplicate) {
        autoLinkedUserId = existingProfile.id as string;
      }
    }
  }

  const { data: provider, error } = await supabase
    .from("service_providers")
    .insert({
      condominium_id: ctx.condominium.id,
      user_id: autoLinkedUserId,
      company_name: parsed.data.companyName,
      contact_name: parsed.data.contactName || null,
      specialty: parsed.data.specialty,
      phone: parsed.data.phone || null,
      email: normalizedEmail,
      document_number: parsed.data.documentNumber || null,
      notes: parsed.data.notes || null,
    })
    .select("id, company_name")
    .single();

  if (error || !provider) {
    return { error: error?.message ?? "Não foi possível cadastrar o prestador." };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "service_provider.created",
    entityType: "service_provider",
    entityId: provider.id,
    metadata: {
      company_name: provider.company_name,
      specialty: parsed.data.specialty,
      portal_auto_linked: Boolean(autoLinkedUserId),
    },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath("/work-orders");
  return {
    success: autoLinkedUserId
      ? `Prestador "${provider.company_name}" cadastrado e vinculado automaticamente ao Portal do Prestador.`
      : `Prestador "${provider.company_name}" cadastrado.`,
  };
}

export async function inviteOrLinkProviderAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) {
    return { error: "Apenas síndico ou subsíndico pode liberar ou convidar prestadores." };
  }
  if (!ctx.isWritable) {
    return { error: "Condomínio suspenso: escrita bloqueada." };
  }

  const providerId = formData.get("providerId")?.toString().trim() ?? "";
  if (!providerId) {
    return { error: "Prestador inválido." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: provider, error: provErr } = await supabase
    .from("service_providers")
    .select("id, company_name, contact_name, email, phone, active, user_id")
    .eq("id", providerId)
    .eq("condominium_id", ctx.condominium.id)
    .maybeSingle();

  if (provErr || !provider) {
    return { error: "Prestador não encontrado neste condomínio." };
  }

  if (!provider.active) {
    return { error: "Reative o prestador antes de liberar acesso ao Portal do Prestador." };
  }

  if (provider.user_id) {
    return {
      success: `O prestador "${provider.company_name}" já possui acesso ativo ao Portal do Prestador.`,
    };
  }

  const normalizedEmail = (provider.email ?? "").trim().toLowerCase();
  if (!normalizedEmail) {
    return {
      error:
        "Este prestador ainda não tem e-mail cadastrado. Clique em Editar, informe o e-mail e tente novamente.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, email")
    .ilike("email", normalizedEmail)
    .maybeSingle();

  if (existingProfile?.id) {
    const { data: duplicate } = await supabase
      .from("service_providers")
      .select("id, company_name")
      .eq("condominium_id", ctx.condominium.id)
      .eq("user_id", existingProfile.id)
      .neq("id", provider.id)
      .maybeSingle();

    if (duplicate) {
      return {
        error: `A conta (${normalizedEmail}) já está vinculada ao prestador "${duplicate.company_name}" neste condomínio.`,
      };
    }

    const { error: linkErr } = await supabase
      .from("service_providers")
      .update({ user_id: existingProfile.id })
      .eq("id", provider.id)
      .eq("condominium_id", ctx.condominium.id);

    if (linkErr) {
      if (linkErr.code === "23505") {
        return { error: "Esta conta já está vinculada a outro prestador neste condomínio." };
      }
      return { error: `Não foi possível vincular a conta do prestador: ${linkErr.message}` };
    }

    await recordAuditLog({
      condominiumId: ctx.condominium.id,
      actorId: ctx.user.id,
      action: "service_provider.portal_linked",
      entityType: "service_provider",
      entityId: provider.id,
      metadata: {
        email: normalizedEmail,
        linked_user_id: existingProfile.id,
      },
    });

    revalidatePath(`/c/${condoSlug}/work-orders`);
    revalidatePath("/work-orders");
    return {
      success:
        "Conta encontrada no CondoFlow e vinculada automaticamente ao condomínio! O prestador já pode acessar em /provider.",
    };
  }

  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashInviteToken(rawToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const { data: invitation, error: invErr } = await supabase
    .from("provider_invitations")
    .insert({
      condominium_id: ctx.condominium.id,
      provider_id: provider.id,
      email: normalizedEmail,
      token_hash: tokenHash,
      expires_at: expiresAt,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();

  if (invErr || !invitation) {
    return {
      error: invErr?.message ?? "Não foi possível gerar o convite de ativação do prestador.",
    };
  }

  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || (host?.startsWith("localhost") ? "http" : "https");
  const appUrl = host ? `${proto}://${host}` : getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const inviteLink = `${appUrl}/provider-invite/${rawToken}`;
  const whatsappMessage = [
    `Olá${provider.contact_name ? `, ${provider.contact_name}` : ""}!`,
    `O condomínio *${ctx.condominium.name}* liberou seu acesso ao *Portal do Prestador ${BRAND.name}*.`,
    "",
    "Por lá você acompanha Ordens de Serviço da sua especialidade, envia orçamentos e finaliza atendimentos direto pelo celular.",
    "",
    "Ative sua conta pelo link abaixo (válido por 7 dias):",
    inviteLink,
  ].join("\n");

  const waPhone = normalizeBrazilianPhoneForWhatsApp(provider.phone);
  const encodedMsg = encodeURIComponent(whatsappMessage);
  const whatsappUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${encodedMsg}`
    : `https://wa.me/?text=${encodedMsg}`;

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "service_provider.portal_invited",
    entityType: "service_provider",
    entityId: provider.id,
    metadata: {
      invitation_id: invitation.id,
      email: normalizedEmail,
      expires_at: expiresAt,
    },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath("/work-orders");

  return {
    success: `Convite de ativação gerado para "${provider.company_name}" (válido por 7 dias). Envie pelo WhatsApp ou copie o link abaixo.`,
    providerLink: inviteLink,
    whatsappUrl,
    whatsappMessage,
  };
}

export async function updateProviderAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode editar prestadores." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = updateProviderSchema.safeParse({
    providerId: formData.get("providerId")?.toString() ?? "",
    companyName: formData.get("companyName"),
    contactName: formData.get("contactName")?.toString() ?? "",
    specialty: formData.get("specialty")?.toString() || "predial",
    phone: formData.get("phone")?.toString() ?? "",
    email: formData.get("email")?.toString() ?? "",
    documentNumber: formData.get("documentNumber")?.toString() ?? "",
    notes: formData.get("notes")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados do prestador." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: provider, error } = await supabase
    .from("service_providers")
    .update({
      company_name: parsed.data.companyName,
      contact_name: parsed.data.contactName || null,
      specialty: parsed.data.specialty,
      phone: parsed.data.phone || null,
      email: parsed.data.email ? parsed.data.email.toLowerCase() : null,
      document_number: parsed.data.documentNumber || null,
      notes: parsed.data.notes || null,
    })
    .eq("id", parsed.data.providerId)
    .eq("condominium_id", ctx.condominium.id)
    .select("id, company_name")
    .maybeSingle();

  if (error) {
    return { error: error.message };
  }
  if (!provider) {
    return { error: "Prestador não encontrado ou sem permissão para edição." };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "service_provider.updated",
    entityType: "service_provider",
    entityId: provider.id,
    metadata: { company_name: provider.company_name, specialty: parsed.data.specialty },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath("/work-orders");
  return { success: `Prestador "${provider.company_name}" atualizado.` };
}

export async function toggleProviderActiveAction(
  condoSlug: string,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode alterar prestadores." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const providerId = formData.get("providerId")?.toString();
  const nextActive = formData.get("nextActive") === "true";
  if (!providerId) return { error: "Prestador inválido." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("service_providers")
    .update({ active: nextActive })
    .eq("id", providerId)
    .eq("condominium_id", ctx.condominium.id);

  if (error) return { error: error.message };

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath("/work-orders");
  return { success: nextActive ? "Prestador reativado." : "Prestador desativado." };
}

async function uploadWorkOrderFiles(
  condominiumId: string,
  workOrderId: string,
  files: File[],
  useAdminStorage = false
): Promise<{ ok: true; uploaded: WorkOrderAttachmentMeta[] } | { ok: false; error: string }> {
  if (files.length === 0) {
    return { ok: true, uploaded: [] };
  }
  if (files.length > 3) {
    return { ok: false, error: "Envie no máximo 3 fotos/arquivos por vez." };
  }
  const resolvedFiles = files.map((file) => ({
    file,
    fileName: file.name || "arquivo",
    contentType: resolveWorkOrderUploadMimeType(file.name || "arquivo", file.type),
  }));

  for (const item of resolvedFiles) {
    const check = validateUploadFile("condo-work-orders", {
      name: item.fileName,
      type: item.contentType,
      size: item.file.size,
    });
    if (!check.ok) return { ok: false, error: check.error };
  }

  const storageClient = useAdminStorage
    ? createSupabaseAdminClient()
    : await createSupabaseServerClient();

  const results = await Promise.allSettled(
    resolvedFiles.map(async (item): Promise<WorkOrderAttachmentMeta> => {
      const storagePath = buildTenantStoragePath({
        condominiumId,
        entityId: workOrderId,
        fileName: item.fileName,
      });
      const buffer = Buffer.from(await item.file.arrayBuffer());
      const { error } = await storageClient.storage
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
      await storageClient.storage
        .from("condo-work-orders")
        .remove(uploaded.map((u) => u.path));
    }
    return { ok: false, error: firstError };
  }

  return { ok: true, uploaded };
}

export async function createWorkOrderAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isStaff) return { error: "Apenas síndico, subsíndico ou zelador pode abrir OS." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createWorkOrderSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description"),
    category: formData.get("category")?.toString() || "predial",
    location: formData.get("location")?.toString() ?? "",
    priority: formData.get("priority")?.toString() || "medium",
    dispatchMode: formData.get("dispatchMode")?.toString() || "directed",
    providerId: formData.get("providerId")?.toString() ?? "",
    dispatchNow: formData.get("dispatchNow") === "true",
    dueDate: formData.get("dueDate")?.toString() ?? "",
    estimatedCostRaw: formData.get("estimatedCost")?.toString() ?? "",
    isPublicToResidents: formData.get("isPublicToResidents") === "true",
    publicSummary: formData.get("publicSummary")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados da OS." };
  }

  const rawFiles = formData
    .getAll("beforePhotos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  const estimatedCostCents = parseBrlToCents(parsed.data.estimatedCostRaw);
  if (estimatedCostCents !== null && estimatedCostCents > MAX_BRL_CENTS) {
    return { error: "Valor estipulado excede o limite suportado." };
  }

  const supabase = await createSupabaseServerClient();

  let verifiedProviderId: string | null = null;
  if (parsed.data.providerId) {
    const { data: existingProvider } = await supabase
      .from("service_providers")
      .select("id")
      .eq("id", parsed.data.providerId)
      .eq("condominium_id", ctx.condominium.id)
      .maybeSingle();

    if (!existingProvider) {
      return { error: "Prestador selecionado não encontrado neste condomínio." };
    }
    verifiedProviderId = existingProvider.id as string;
  }

  const workOrderId = crypto.randomUUID();
  const uploadRes = await uploadWorkOrderFiles(
    ctx.condominium.id,
    workOrderId,
    rawFiles,
    ctx.profile.is_superadmin
  );
  if (!uploadRes.ok) return { error: uploadRes.error };

  const code = generateWorkOrderCode();

  // Determina prestadores alvo caso dispatchNow esteja ativo (somente síndico/subsíndico cria ofertas)
  let targetProviderIds: string[] = [];
  if (parsed.data.dispatchNow && ctx.isAdmin) {
    if (parsed.data.dispatchMode === "directed" && verifiedProviderId) {
      targetProviderIds = [verifiedProviderId];
    } else if (parsed.data.dispatchMode === "open_pool") {
      const { data: matchingProviders } = await supabase
        .from("service_providers")
        .select("id")
        .eq("condominium_id", ctx.condominium.id)
        .eq("specialty", parsed.data.category)
        .eq("active", true);
      targetProviderIds = (matchingProviders ?? []).map((p) => p.id as string);
    }
  }

  const initialStatus: WorkOrderStatus = targetProviderIds.length > 0 ? "offered" : "open";

  const { error: insertErr } = await supabase.from("work_orders").insert({
    id: workOrderId,
    condominium_id: ctx.condominium.id,
    code,
    title: parsed.data.title,
    description: parsed.data.description,
    category: parsed.data.category,
    location: parsed.data.location || null,
    priority: parsed.data.priority,
    dispatch_mode: parsed.data.dispatchMode,
    assigned_provider_id: verifiedProviderId,
    status: initialStatus,
    due_date: parsed.data.dueDate || null,
    estimated_cost_cents: estimatedCostCents,
    before_photo_paths: uploadRes.uploaded,
    is_public_to_residents: parsed.data.isPublicToResidents,
    public_summary: parsed.data.publicSummary || null,
    created_by: ctx.user.id,
    updated_by: ctx.user.id,
  });

  if (insertErr) {
    if (uploadRes.uploaded.length > 0) {
      const cleanupClient = ctx.profile.is_superadmin ? createSupabaseAdminClient() : supabase;
      await cleanupClient.storage
        .from("condo-work-orders")
        .remove(uploadRes.uploaded.map((u) => u.path));
    }
    return { error: insertErr.message };
  }

  if (targetProviderIds.length > 0) {
    await supabase.from("work_order_offers").insert(
      targetProviderIds.map((pid) => ({
        condominium_id: ctx.condominium.id,
        work_order_id: workOrderId,
        provider_id: pid,
        status: "pending",
        created_by: ctx.user.id,
      }))
    );
  }

  await supabase.from("work_order_updates").insert({
    condominium_id: ctx.condominium.id,
    work_order_id: workOrderId,
    author_id: ctx.user.id,
    previous_status: null,
    new_status: initialStatus,
    note:
      targetProviderIds.length > 0
        ? `Ordem de serviço aberta e disponibilizada para ${targetProviderIds.length} prestador(es).`
        : "Ordem de serviço aberta.",
  });

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order.created",
    entityType: "work_order",
    entityId: workOrderId,
    metadata: {
      code,
      category: parsed.data.category,
      priority: parsed.data.priority,
      dispatch_mode: parsed.data.dispatchMode,
      assigned_provider_id: verifiedProviderId,
      offers_dispatched: targetProviderIds.length,
    },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  revalidatePath(`/c/${condoSlug}/notices`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
  return { success: `Ordem de serviço ${code} criada com sucesso.` };
}

export async function dispatchWorkOrderAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode disponibilizar OS." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = dispatchWorkOrderSchema.safeParse({
    workOrderId: formData.get("workOrderId"),
    dispatchMode: formData.get("dispatchMode"),
    providerId: formData.get("providerId")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos para disponibilização." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: wo } = await supabase
    .from("work_orders")
    .select("id, code, category, status")
    .eq("id", parsed.data.workOrderId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!wo) return { error: "Ordem de serviço não encontrada." };

  let providerIds: string[] = [];
  if (parsed.data.dispatchMode === "directed") {
    if (!parsed.data.providerId) {
      return { error: "Selecione um prestador para disponibilizar a OS direcionada." };
    }
    providerIds = [parsed.data.providerId];
  } else {
    const { data: matching } = await supabase
      .from("service_providers")
      .select("id")
      .eq("condominium_id", ctx.condominium.id)
      .eq("specialty", wo.category)
      .eq("active", true);
    providerIds = (matching ?? []).map((p) => p.id as string);
    if (providerIds.length === 0) {
      return {
        error:
          "Nenhum prestador ativo cadastrado nesta especialidade. Cadastre um prestador na aba Prestadores primeiro.",
      };
    }
  }

  const { error: offerErr } = await supabase.from("work_order_offers").upsert(
    providerIds.map((pid) => ({
      condominium_id: ctx.condominium.id,
      work_order_id: wo.id,
      provider_id: pid,
      status: "pending",
      responded_at: null,
      created_by: ctx.user.id,
    })),
    { onConflict: "work_order_id,provider_id" }
  );

  if (offerErr) return { error: offerErr.message };

  await supabase
    .from("work_orders")
    .update({
      dispatch_mode: parsed.data.dispatchMode,
      status: "offered",
      updated_by: ctx.user.id,
    })
    .eq("id", wo.id)
    .eq("condominium_id", ctx.condominium.id);

  await supabase.from("work_order_updates").insert({
    condominium_id: ctx.condominium.id,
    work_order_id: wo.id,
    author_id: ctx.user.id,
    previous_status: wo.status,
    new_status: "offered",
    note:
      parsed.data.dispatchMode === "directed"
        ? "OS disponibilizada para o prestador selecionado."
        : `OS disponibilizada em modo aberto para ${providerIds.length} prestador(es) da especialidade.`,
  });

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order.dispatched",
    entityType: "work_order",
    entityId: wo.id,
    metadata: { dispatch_mode: parsed.data.dispatchMode, provider_count: providerIds.length },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath("/work-orders");
  revalidatePath(`/c/${condoSlug}/notices`);
  return { success: `OS ${wo.code} disponibilizada para ${providerIds.length} prestador(es).` };
}

export async function respondOfferAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode registrar resposta." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = respondOfferSchema.safeParse({
    offerId: formData.get("offerId"),
    decision: formData.get("decision"),
    proposedCostRaw: formData.get("proposedCost")?.toString() ?? "",
    proposedDate: formData.get("proposedDate")?.toString() ?? "",
    providerNotes: formData.get("providerNotes")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados da resposta inválidos." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: offer } = await supabase
    .from("work_order_offers")
    .select(
      "id, work_order_id, provider_id, status, provider:service_providers(company_name), work_order:work_orders(status)"
    )
    .eq("id", parsed.data.offerId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!offer) return { error: "Oferta não encontrada." };

  const providerObj = Array.isArray(offer.provider) ? offer.provider[0] : offer.provider;
  const woObj = Array.isArray(offer.work_order) ? offer.work_order[0] : offer.work_order;
  const proposedCostCents = parseBrlToCents(parsed.data.proposedCostRaw);
  const nowIso = new Date().toISOString();

  if (parsed.data.decision === "accepted") {
    // Expira outras ofertas pendentes antes de aceitar
    await supabase
      .from("work_order_offers")
      .update({ status: "expired" })
      .eq("work_order_id", offer.work_order_id)
      .eq("condominium_id", ctx.condominium.id)
      .neq("id", offer.id)
      .eq("status", "pending");

    const { error: accErr } = await supabase
      .from("work_order_offers")
      .update({
        status: "accepted",
        proposed_cost_cents: proposedCostCents,
        proposed_date: parsed.data.proposedDate || null,
        provider_notes: parsed.data.providerNotes || null,
        responded_at: nowIso,
      })
      .eq("id", offer.id)
      .eq("condominium_id", ctx.condominium.id);

    if (accErr) {
      if (accErr.code === "23505") {
        return { error: "Já existe outro prestador aceito para esta Ordem de Serviço." };
      }
      return { error: accErr.message };
    }

    const woPatch: Record<string, unknown> = {
      assigned_provider_id: offer.provider_id,
      status: "accepted",
      updated_by: ctx.user.id,
    };
    if (proposedCostCents !== null) woPatch.estimated_cost_cents = proposedCostCents;
    if (parsed.data.proposedDate) woPatch.scheduled_for = `${parsed.data.proposedDate}T09:00:00Z`;

    await supabase
      .from("work_orders")
      .update(woPatch)
      .eq("id", offer.work_order_id)
      .eq("condominium_id", ctx.condominium.id);

    await supabase.from("work_order_updates").insert({
      condominium_id: ctx.condominium.id,
      work_order_id: offer.work_order_id,
      author_id: ctx.user.id,
      previous_status: woObj?.status ?? "offered",
      new_status: "accepted",
      note: `OS aceita pelo prestador ${providerObj?.company_name ?? ""}. ${parsed.data.providerNotes || ""}`.trim(),
    });
  } else {
    await supabase
      .from("work_order_offers")
      .update({
        status: "declined",
        provider_notes: parsed.data.providerNotes || null,
        responded_at: nowIso,
      })
      .eq("id", offer.id)
      .eq("condominium_id", ctx.condominium.id);

    // Se não restam ofertas pendentes/aceitas, marca OS como recusada
    const { count: remainingPending } = await supabase
      .from("work_order_offers")
      .select("id", { count: "exact", head: true })
      .eq("work_order_id", offer.work_order_id)
      .in("status", ["pending", "accepted"]);

    if ((remainingPending ?? 0) === 0) {
      await supabase
        .from("work_orders")
        .update({ status: "declined", updated_by: ctx.user.id })
        .eq("id", offer.work_order_id)
        .eq("condominium_id", ctx.condominium.id);
    }

    await supabase.from("work_order_updates").insert({
      condominium_id: ctx.condominium.id,
      work_order_id: offer.work_order_id,
      author_id: ctx.user.id,
      previous_status: woObj?.status ?? "offered",
      new_status: (remainingPending ?? 0) === 0 ? "declined" : (woObj?.status ?? "offered"),
      note: `Oferta recusada por ${providerObj?.company_name ?? "prestador"}. ${parsed.data.providerNotes || ""}`.trim(),
    });
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: `work_order_offer.${parsed.data.decision}`,
    entityType: "work_order_offer",
    entityId: offer.id,
    metadata: { work_order_id: offer.work_order_id, provider_id: offer.provider_id },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath("/work-orders");
  revalidatePath(`/c/${condoSlug}/notices`);
  return {
    success:
      parsed.data.decision === "accepted"
        ? "Aceite do prestador registrado e atribuído à OS."
        : "Recusa registrada.",
  };
}

export async function updateWorkOrderStatusAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isStaff) return { error: "Sem permissão para atualizar Ordens de Serviço." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = updateWorkOrderStatusSchema.safeParse({
    workOrderId: formData.get("workOrderId"),
    nextStatus: formData.get("nextStatus"),
    note: formData.get("note"),
    scheduledFor: formData.get("scheduledFor")?.toString() ?? "",
    finalCostRaw: formData.get("finalCost")?.toString() ?? "",
    isPublicToResidents: formData.has("isPublicToResidents")
      ? formData.get("isPublicToResidents") === "true"
      : undefined,
    publicSummary: formData.get("publicSummary")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados da atualização." };
  }

  if (parsed.data.nextStatus === "canceled" && !ctx.isAdmin) {
    return { error: "Apenas síndico ou subsíndico pode cancelar uma Ordem de Serviço." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: wo } = await supabase
    .from("work_orders")
    .select("id, status, after_photo_paths, started_at, quote_waiver_reason")
    .eq("id", parsed.data.workOrderId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!wo) return { error: "Ordem de serviço não encontrada." };

  const currentStatus = wo.status as WorkOrderStatus;
  if (!canTransitionWorkOrder(currentStatus, parsed.data.nextStatus)) {
    return {
      error: `Transição de "${WORK_ORDER_STATUS_LABELS[currentStatus]}" para "${WORK_ORDER_STATUS_LABELS[parsed.data.nextStatus]}" não permitida.`,
    };
  }

  // Impõe a Regra dos 3 Orçamentos ou Dispensa ao avançar de Em Aberto -> Em Execução
  if (
    parsed.data.nextStatus === "in_progress" &&
    currentStatus !== "in_progress" &&
    currentStatus !== "completed"
  ) {
    const { count: quotesCount } = await supabase
      .from("work_order_quotes")
      .select("id", { count: "exact", head: true })
      .eq("work_order_id", wo.id)
      .eq("condominium_id", ctx.condominium.id);

    const gate = canMoveWorkOrderToExecution({
      quotesCount: quotesCount ?? 0,
      quoteWaiverReason: wo.quote_waiver_reason,
    });
    if (!gate.ok) {
      return { error: gate.error };
    }
  }

  const rawFiles = formData
    .getAll("afterPhotos")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  const uploadRes = await uploadWorkOrderFiles(
    ctx.condominium.id,
    wo.id,
    rawFiles,
    ctx.profile.is_superadmin
  );
  if (!uploadRes.ok) return { error: uploadRes.error };

  const existingAfter = Array.isArray(wo.after_photo_paths)
    ? (wo.after_photo_paths as WorkOrderAttachmentMeta[])
    : [];

  const patch: Record<string, unknown> = {
    status: parsed.data.nextStatus,
    updated_by: ctx.user.id,
  };

  if (uploadRes.uploaded.length > 0) {
    patch.after_photo_paths = [...existingAfter, ...uploadRes.uploaded];
  }
  if (parsed.data.scheduledFor) {
    patch.scheduled_for = new Date(parsed.data.scheduledFor).toISOString();
  }
  if (ctx.isAdmin) {
    const finalCents = parseBrlToCents(parsed.data.finalCostRaw);
    if (finalCents !== null && finalCents > MAX_BRL_CENTS) {
      return { error: "Valor final excede o limite suportado." };
    }
    if (finalCents !== null) patch.final_cost_cents = finalCents;
    if (parsed.data.isPublicToResidents !== undefined) {
      patch.is_public_to_residents = parsed.data.isPublicToResidents;
      patch.public_summary = parsed.data.publicSummary || null;
    }
  }
  if (parsed.data.nextStatus === "in_progress" && !wo.started_at) {
    patch.started_at = new Date().toISOString();
  }
  if (parsed.data.nextStatus === "completed") {
    patch.completed_at = new Date().toISOString();
  }

  const { error: updErr } = await supabase
    .from("work_orders")
    .update(patch)
    .eq("id", wo.id)
    .eq("condominium_id", ctx.condominium.id);

  if (updErr) return { error: updErr.message };

  await supabase.from("work_order_updates").insert({
    condominium_id: ctx.condominium.id,
    work_order_id: wo.id,
    author_id: ctx.user.id,
    previous_status: currentStatus,
    new_status: parsed.data.nextStatus,
    note: parsed.data.note,
    attachment_paths: uploadRes.uploaded,
  });

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order.status_updated",
    entityType: "work_order",
    entityId: wo.id,
    metadata: { from: currentStatus, to: parsed.data.nextStatus },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  revalidatePath(`/c/${condoSlug}/notices`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
  return { success: "Ordem de serviço atualizada." };
}

export async function addWorkOrderQuoteAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode anexar orçamentos." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = addQuoteSchema.safeParse({
    workOrderId: formData.get("workOrderId"),
    supplierName: formData.get("supplierName"),
    amountRaw: formData.get("amount")?.toString() ?? "",
    notes: formData.get("notes")?.toString() ?? "",
    isSelected: formData.get("isSelected") === "true",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados do orçamento." };
  }

  const file = formData.get("quoteFile");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Anexe o arquivo do orçamento (PDF ou imagem até 5 MB)." };
  }

  const fileName = file.name || "orcamento";
  const contentType = resolveWorkOrderUploadMimeType(fileName, file.type);
  const check = validateUploadFile("condo-work-orders", {
    name: fileName,
    type: contentType,
    size: file.size,
  });
  if (!check.ok) return { error: check.error };

  const amountCents = parseBrlToCents(parsed.data.amountRaw);
  if (amountCents !== null && amountCents > MAX_BRL_CENTS) {
    return { error: "Valor do orçamento excede o limite suportado." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: wo } = await supabase
    .from("work_orders")
    .select("id")
    .eq("id", parsed.data.workOrderId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!wo) return { error: "Ordem de serviço não encontrada." };

  const quoteId = crypto.randomUUID();
  const storagePath = buildTenantStoragePath({
    condominiumId: ctx.condominium.id,
    entityId: `${wo.id}/quotes/${quoteId}`,
    fileName,
  });

  const buffer = Buffer.from(await file.arrayBuffer());
  const storageClient = ctx.profile.is_superadmin ? createSupabaseAdminClient() : supabase;
  const { error: uploadErr } = await storageClient.storage
    .from("condo-work-orders")
    .upload(storagePath, buffer, { contentType, upsert: false });

  if (uploadErr) {
    return { error: `Falha ao enviar orçamento: ${uploadErr.message}` };
  }

  let previousSelectedIds: string[] = [];
  if (parsed.data.isSelected) {
    const { data: prevSelected } = await supabase
      .from("work_order_quotes")
      .select("id")
      .eq("work_order_id", wo.id)
      .eq("condominium_id", ctx.condominium.id)
      .eq("is_selected", true);

    previousSelectedIds = (prevSelected ?? []).map((row) => row.id as string);

    if (previousSelectedIds.length > 0) {
      const { error: unsetErr } = await supabase
        .from("work_order_quotes")
        .update({ is_selected: false })
        .eq("work_order_id", wo.id)
        .eq("condominium_id", ctx.condominium.id)
        .eq("is_selected", true);

      if (unsetErr) {
        await storageClient.storage.from("condo-work-orders").remove([storagePath]);
        return {
          error: `Não foi possível desmarcar o orçamento vencedor anterior: ${unsetErr.message}`,
        };
      }
    }
  }

  const insertPayload = {
    id: quoteId,
    condominium_id: ctx.condominium.id,
    work_order_id: wo.id,
    supplier_name: parsed.data.supplierName,
    amount_cents: amountCents,
    file_path: storagePath,
    file_name: fileName,
    file_size: file.size,
    is_selected: parsed.data.isSelected,
    notes: parsed.data.notes || null,
    uploaded_by: ctx.user.id,
  };

  let { data: quote, error: insertErr } = await supabase
    .from("work_order_quotes")
    .insert(insertPayload)
    .select("id")
    .single();

  // Em caso de corrida no índice único uq_work_order_quotes_single_selected, limpa vencedor e tenta 1 vez
  if (insertErr?.code === "23505" && parsed.data.isSelected) {
    const { error: retryUnsetErr } = await supabase
      .from("work_order_quotes")
      .update({ is_selected: false })
      .eq("work_order_id", wo.id)
      .eq("condominium_id", ctx.condominium.id)
      .eq("is_selected", true);

    if (!retryUnsetErr) {
      const retry = await supabase
        .from("work_order_quotes")
        .insert(insertPayload)
        .select("id")
        .single();
      quote = retry.data;
      insertErr = retry.error;
    }
  }

  if (insertErr || !quote) {
    if (previousSelectedIds.length > 0) {
      await supabase
        .from("work_order_quotes")
        .update({ is_selected: true })
        .eq("id", previousSelectedIds[0]!)
        .eq("condominium_id", ctx.condominium.id);
    }
    await storageClient.storage.from("condo-work-orders").remove([storagePath]);
    if (insertErr?.code === "23505") {
      return {
        error:
          "Já existe outro orçamento marcado como vencedor para esta OS. Desmarque ou tente novamente.",
      };
    }
    return { error: insertErr?.message ?? "Não foi possível salvar o orçamento." };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order_quote.added",
    entityType: "work_order_quote",
    entityId: quote.id,
    metadata: {
      work_order_id: wo.id,
      supplier_name: parsed.data.supplierName,
      amount_cents: amountCents,
      is_selected: parsed.data.isSelected,
    },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  return { success: `Orçamento de "${parsed.data.supplierName}" anexado.` };
}

export async function selectWinningQuoteAction(
  condoSlug: string,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) {
    return { error: "Apenas síndico ou subsíndico pode definir o orçamento vencedor." };
  }
  if (!ctx.isWritable) {
    return { error: "Condomínio suspenso: escrita bloqueada." };
  }

  const parsed = selectWinningQuoteSchema.safeParse({
    quoteId: formData.get("quoteId")?.toString() ?? "",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Orçamento inválido." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: quote, error: fetchErr } = await supabase
    .from("work_order_quotes")
    .select("id, work_order_id, supplier_name, is_selected, provider_id")
    .eq("id", parsed.data.quoteId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (fetchErr || !quote) {
    return { error: "Orçamento não encontrado ou sem permissão." };
  }

  if (quote.is_selected) {
    return { success: `Orçamento de "${quote.supplier_name}" já está marcado como vencedor.` };
  }

  const { data: prevSelected } = await supabase
    .from("work_order_quotes")
    .select("id")
    .eq("work_order_id", quote.work_order_id)
    .eq("condominium_id", ctx.condominium.id)
    .eq("is_selected", true);

  const previousSelectedIds = (prevSelected ?? [])
    .map((row) => row.id as string)
    .filter((id) => id !== quote.id);

  if (previousSelectedIds.length > 0) {
    const { error: unsetErr } = await supabase
      .from("work_order_quotes")
      .update({ is_selected: false })
      .eq("work_order_id", quote.work_order_id)
      .eq("condominium_id", ctx.condominium.id)
      .eq("is_selected", true);

    if (unsetErr) {
      return {
        error: `Não foi possível desmarcar o orçamento vencedor anterior: ${unsetErr.message}`,
      };
    }
  }

  const { error: selectErr } = await supabase
    .from("work_order_quotes")
    .update({ is_selected: true })
    .eq("id", quote.id)
    .eq("condominium_id", ctx.condominium.id);

  if (selectErr) {
    if (previousSelectedIds.length > 0) {
      await supabase
        .from("work_order_quotes")
        .update({ is_selected: true })
        .eq("id", previousSelectedIds[0]!)
        .eq("condominium_id", ctx.condominium.id);
    }
    if (selectErr.code === "23505") {
      return {
        error: "Outro orçamento foi marcado como vencedor simultaneamente. Tente novamente.",
      };
    }
    return { error: `Não foi possível marcar o orçamento como vencedor: ${selectErr.message}` };
  }

  if (quote.provider_id) {
    await supabase
      .from("work_orders")
      .update({
        assigned_provider_id: quote.provider_id,
        updated_by: ctx.user.id,
      })
      .eq("id", quote.work_order_id)
      .eq("condominium_id", ctx.condominium.id)
      .is("assigned_provider_id", null);
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order_quote.selected",
    entityType: "work_order_quote",
    entityId: quote.id,
    metadata: {
      work_order_id: quote.work_order_id,
      supplier_name: quote.supplier_name,
      provider_id: quote.provider_id ?? null,
      previous_selected_quote_ids: previousSelectedIds,
    },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  return { success: `Orçamento de "${quote.supplier_name}" marcado como vencedor.` };
}

export async function deleteWorkOrderQuoteAction(
  condoSlug: string,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode excluir orçamentos." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const quoteId = formData.get("quoteId")?.toString();
  if (!quoteId) return { error: "Orçamento inválido." };

  const supabase = await createSupabaseServerClient();
  const { data: quote, error: fetchErr } = await supabase
    .from("work_order_quotes")
    .select("id, file_path, supplier_name")
    .eq("id", quoteId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (fetchErr || !quote) {
    return { error: "Orçamento não encontrado ou sem permissão para exclusão." };
  }

  const { error: deleteErr } = await supabase
    .from("work_order_quotes")
    .delete()
    .eq("id", quote.id)
    .eq("condominium_id", ctx.condominium.id);

  if (deleteErr) {
    return { error: `Não foi possível excluir o orçamento: ${deleteErr.message}` };
  }

  const storageClient = ctx.profile.is_superadmin ? createSupabaseAdminClient() : supabase;
  await storageClient.storage.from("condo-work-orders").remove([quote.file_path]);

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order_quote.deleted",
    entityType: "work_order_quote",
    entityId: quote.id,
    metadata: { supplier_name: quote.supplier_name },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  return { success: `Orçamento de "${quote.supplier_name}" removido.` };
}

export async function deleteWorkOrderPhotoAction(
  condoSlug: string,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode remover arquivos da OS." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const workOrderId = formData.get("workOrderId")?.toString();
  const kind = formData.get("kind")?.toString();
  const filePath = formData.get("filePath")?.toString();

  if (!workOrderId || !filePath || (kind !== "before" && kind !== "after")) {
    return { error: "Dados inválidos para remoção do arquivo." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: wo, error: fetchErr } = await supabase
    .from("work_orders")
    .select("id, before_photo_paths, after_photo_paths")
    .eq("id", workOrderId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (fetchErr || !wo) return { error: "Ordem de serviço não encontrada." };

  const column = kind === "before" ? "before_photo_paths" : "after_photo_paths";
  const currentList = Array.isArray(wo[column]) ? (wo[column] as WorkOrderAttachmentMeta[]) : [];
  const exists = currentList.some((item) => item.path === filePath);
  if (!exists) return { error: "Arquivo não encontrado nesta OS." };

  const nextList = currentList.filter((item) => item.path !== filePath);
  const { error: updErr } = await supabase
    .from("work_orders")
    .update({ [column]: nextList, updated_by: ctx.user.id })
    .eq("id", wo.id)
    .eq("condominium_id", ctx.condominium.id);

  if (updErr) {
    return { error: `Não foi possível remover o arquivo: ${updErr.message}` };
  }

  const storageClient = ctx.profile.is_superadmin ? createSupabaseAdminClient() : supabase;
  await storageClient.storage.from("condo-work-orders").remove([filePath]);

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order.photo_deleted",
    entityType: "work_order",
    entityId: wo.id,
    metadata: { kind, file_path: filePath },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  return { success: "Arquivo removido com sucesso." };
}

export async function startWorkOrderExecutionAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode iniciar a execução." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = startExecutionSchema.safeParse({
    workOrderId: formData.get("workOrderId"),
    quoteWaiverReason: formData.get("quoteWaiverReason")?.toString() ?? "",
    assignedProviderId: formData.get("assignedProviderId")?.toString() ?? "",
    generateProviderPin: formData.get("generateProviderPin") !== "false",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: wo } = await supabase
    .from("work_orders")
    .select(
      "id, code, title, location, status, quote_waiver_reason, assigned_provider_id, assigned_provider:service_providers(phone)"
    )
    .eq("id", parsed.data.workOrderId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!wo) return { error: "Ordem de serviço não encontrada." };

  const { count: quotesCount } = await supabase
    .from("work_order_quotes")
    .select("id", { count: "exact", head: true })
    .eq("work_order_id", wo.id)
    .eq("condominium_id", ctx.condominium.id);

  const effectiveWaiver = parsed.data.quoteWaiverReason || wo.quote_waiver_reason || "";
  const gate = canMoveWorkOrderToExecution({
    quotesCount: quotesCount ?? 0,
    quoteWaiverReason: effectiveWaiver,
  });

  if (!gate.ok) {
    return { error: gate.error };
  }

  const creds = createPinCredentials();
  const providerIdToUse = parsed.data.assignedProviderId ?? wo.assigned_provider_id;
  let providerPhone: string | null = null;

  if (providerIdToUse) {
    const { data: prov } = await supabase
      .from("service_providers")
      .select("phone")
      .eq("id", providerIdToUse)
      .eq("condominium_id", ctx.condominium.id)
      .maybeSingle();
    providerPhone = prov?.phone ?? null;
  }

  const { error: updErr } = await supabase
    .from("work_orders")
    .update({
      status: "in_progress",
      started_at: new Date().toISOString(),
      quote_waiver_reason: gate.via === "waiver" ? effectiveWaiver.trim() : wo.quote_waiver_reason,
      assigned_provider_id: providerIdToUse,
      provider_access_enabled: true,
      provider_access_pin_hash: creds.hash,
      provider_access_salt: creds.salt,
      provider_access_failed_attempts: 0,
      provider_access_locked_until: null,
      updated_by: ctx.user.id,
    })
    .eq("id", wo.id)
    .eq("condominium_id", ctx.condominium.id);

  if (updErr) return { error: updErr.message };

  await supabase.from("work_order_updates").insert({
    condominium_id: ctx.condominium.id,
    work_order_id: wo.id,
    author_id: ctx.user.id,
    previous_status: wo.status,
    new_status: "in_progress",
    note:
      gate.via === "quotes"
        ? `OS liberada para Em Execução com ${quotesCount} orçamento(s) anexado(s) e senha do prestador gerada.`
        : `OS liberada para Em Execução com dispensa de 3 orçamentos (${effectiveWaiver.trim()}) e senha do prestador gerada.`,
  });

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order.execution_started",
    entityType: "work_order",
    entityId: wo.id,
    metadata: {
      unlocked_via: gate.via,
      quotes_count: quotesCount ?? 0,
      waiver_reason: gate.via === "waiver" ? effectiveWaiver.trim() : null,
    },
  });

  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const providerLink = `${appUrl}/os/${encodeURIComponent(wo.code)}`;
  const wa = buildProviderWhatsAppUrl({
    phone: providerPhone,
    condoName: ctx.condominium.name,
    location: wo.location,
    title: wo.title,
    code: wo.code,
    pin: creds.rawPin,
    accessLink: providerLink,
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  revalidatePath(`/c/${condoSlug}/notices`);

  return {
    success: `OS ${wo.code} agora está Em Execução! Envie o link e a senha abaixo pelo WhatsApp ao prestador.`,
    generatedPin: creds.rawPin,
    providerLink,
    whatsappUrl: wa.url,
    whatsappMessage: wa.message,
  };
}

export async function generateProviderPinAction(
  condoSlug: string,
  _prev: WorkOrderActionState,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode gerar senha da OS." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const workOrderId = formData.get("workOrderId")?.toString();
  const customPhone = formData.get("whatsappPhone")?.toString() ?? "";
  if (!workOrderId) return { error: "OS inválida." };

  const supabase = await createSupabaseServerClient();
  const { data: wo } = await supabase
    .from("work_orders")
    .select(
      "id, code, title, location, status, assigned_provider:service_providers(phone)"
    )
    .eq("id", workOrderId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!wo) return { error: "Ordem de serviço não encontrada." };

  const creds = createPinCredentials();
  const { error: updErr } = await supabase
    .from("work_orders")
    .update({
      provider_access_enabled: true,
      provider_access_pin_hash: creds.hash,
      provider_access_salt: creds.salt,
      provider_access_failed_attempts: 0,
      provider_access_locked_until: null,
      updated_by: ctx.user.id,
    })
    .eq("id", wo.id)
    .eq("condominium_id", ctx.condominium.id);

  if (updErr) return { error: updErr.message };

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order.provider_pin_generated",
    entityType: "work_order",
    entityId: wo.id,
    metadata: { code: wo.code },
  });

  const provObj = Array.isArray(wo.assigned_provider)
    ? wo.assigned_provider[0]
    : wo.assigned_provider;
  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const providerLink = `${appUrl}/os/${encodeURIComponent(wo.code)}`;
  const wa = buildProviderWhatsAppUrl({
    phone: customPhone || provObj?.phone || null,
    condoName: ctx.condominium.name,
    location: wo.location,
    title: wo.title,
    code: wo.code,
    pin: creds.rawPin,
    accessLink: providerLink,
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);

  return {
    success: "Nova senha da OS gerada (qualquer senha anterior foi invalidada).",
    generatedPin: creds.rawPin,
    providerLink,
    whatsappUrl: wa.url,
    whatsappMessage: wa.message,
  };
}

export async function deleteWorkOrderAction(
  condoSlug: string,
  formData: FormData
): Promise<WorkOrderActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode excluir OS." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const workOrderId = formData.get("workOrderId")?.toString();
  if (!workOrderId) return { error: "OS inválida." };

  const supabase = await createSupabaseServerClient();
  const [{ data: wo }, { data: quotes }] = await Promise.all([
    supabase
      .from("work_orders")
      .select("id, code, before_photo_paths, after_photo_paths")
      .eq("id", workOrderId)
      .eq("condominium_id", ctx.condominium.id)
      .single(),
    supabase
      .from("work_order_quotes")
      .select("file_path")
      .eq("work_order_id", workOrderId)
      .eq("condominium_id", ctx.condominium.id),
  ]);

  if (!wo) return { error: "Ordem de serviço não encontrada." };

  const { error: deleteErr } = await supabase
    .from("work_orders")
    .delete()
    .eq("id", wo.id)
    .eq("condominium_id", ctx.condominium.id);

  if (deleteErr) return { error: `Não foi possível excluir a OS: ${deleteErr.message}` };

  const allPaths = [
    ...(Array.isArray(wo.before_photo_paths) ? (wo.before_photo_paths as WorkOrderAttachmentMeta[]) : []),
    ...(Array.isArray(wo.after_photo_paths) ? (wo.after_photo_paths as WorkOrderAttachmentMeta[]) : []),
    ...(quotes ?? []).map((q) => q.file_path as string),
  ]
    .map((p) => (typeof p === "string" ? p : p.path))
    .filter(Boolean);

  if (allPaths.length > 0) {
    const storageClient = ctx.profile.is_superadmin ? createSupabaseAdminClient() : supabase;
    await storageClient.storage.from("condo-work-orders").remove(allPaths);
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "work_order.deleted",
    entityType: "work_order",
    entityId: wo.id,
    metadata: { code: wo.code },
  });

  revalidatePath(`/c/${condoSlug}/work-orders`);
  revalidatePath(`/work-orders`);
  revalidatePath(`/c/${condoSlug}/notices`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
  return { success: `OS ${wo.code} excluída.` };
}
