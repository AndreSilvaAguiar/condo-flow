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
  createNoticeSchema,
  type NoticeAttachmentMeta,
} from "@/modules/notices/schemas";

export interface NoticeActionState {
  error?: string;
  success?: string;
}

export async function createNoticeAction(
  condoSlug: string,
  _prev: NoticeActionState,
  formData: FormData
): Promise<NoticeActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode publicar comunicados." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createNoticeSchema.safeParse({
    title: formData.get("title"),
    body: formData.get("body"),
    category: formData.get("category")?.toString() || "geral",
    isPinned: formData.get("isPinned") === "true",
    requireReadConfirmation: formData.get("requireReadConfirmation") === "true",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os campos do comunicado." };
  }

  const rawFiles = formData
    .getAll("attachments")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (rawFiles.length > 3) {
    return { error: "Você pode anexar no máximo 3 arquivos por comunicado." };
  }

  for (const file of rawFiles) {
    const check = validateUploadFile("condo-notices", file);
    if (!check.ok) return { error: check.error };
  }

  const noticeId = crypto.randomUUID();
  const supabase = await createSupabaseServerClient();
  const uploadedAttachments: NoticeAttachmentMeta[] = [];

  for (const file of rawFiles) {
    const storagePath = buildTenantStoragePath({
      condominiumId: ctx.condominium.id,
      entityId: noticeId,
      fileName: file.name,
    });

    const buffer = Buffer.from(await file.arrayBuffer());
    const { error: uploadErr } = await supabase.storage
      .from("condo-notices")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      // Limpa uploads anteriores em caso de falha parcial
      if (uploadedAttachments.length > 0) {
        await supabase.storage
          .from("condo-notices")
          .remove(uploadedAttachments.map((a) => a.path));
      }
      return { error: `Falha ao enviar anexo "${file.name}": ${uploadErr.message}` };
    }

    uploadedAttachments.push({
      path: storagePath,
      name: file.name,
      size: file.size,
    });
  }

  const { error: insertErr } = await supabase.from("notices").insert({
    id: noticeId,
    condominium_id: ctx.condominium.id,
    author_id: ctx.user.id,
    title: parsed.data.title,
    body: parsed.data.body,
    category: parsed.data.category,
    is_pinned: parsed.data.isPinned,
    require_read_confirmation: parsed.data.requireReadConfirmation,
    attachment_paths: uploadedAttachments,
  });

  if (insertErr) {
    if (uploadedAttachments.length > 0) {
      await supabase.storage
        .from("condo-notices")
        .remove(uploadedAttachments.map((a) => a.path));
    }
    return { error: insertErr.message };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "notice.created",
    entityType: "notice",
    entityId: noticeId,
    metadata: {
      title: parsed.data.title,
      category: parsed.data.category,
      require_read_confirmation: parsed.data.requireReadConfirmation,
      attachments_count: uploadedAttachments.length,
    },
  });

  revalidatePath(`/c/${condoSlug}/notices`);
  revalidatePath(`/c/${condoSlug}/dashboard`);
  return { success: "Comunicado publicado com sucesso." };
}

export async function togglePinNoticeAction(condoSlug: string, formData: FormData): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin || !ctx.isWritable) return;

  const noticeId = formData.get("noticeId")?.toString();
  const nextPinned = formData.get("nextPinned") === "true";
  if (!noticeId) return;

  const supabase = await createSupabaseServerClient();
  await supabase
    .from("notices")
    .update({ is_pinned: nextPinned })
    .eq("id", noticeId)
    .eq("condominium_id", ctx.condominium.id);

  revalidatePath(`/c/${condoSlug}/notices`);
}

export async function deleteNoticeAction(condoSlug: string, formData: FormData): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin || !ctx.isWritable) return;

  const noticeId = formData.get("noticeId")?.toString();
  if (!noticeId) return;

  const supabase = await createSupabaseServerClient();
  const { data: notice } = await supabase
    .from("notices")
    .select("id, title, attachment_paths")
    .eq("id", noticeId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!notice) return;

  const attachments = Array.isArray(notice.attachment_paths)
    ? (notice.attachment_paths as NoticeAttachmentMeta[])
    : [];

  if (attachments.length > 0) {
    await supabase.storage
      .from("condo-notices")
      .remove(attachments.map((a) => a.path).filter(Boolean));
  }

  await supabase
    .from("notices")
    .delete()
    .eq("id", notice.id)
    .eq("condominium_id", ctx.condominium.id);

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "notice.deleted",
    entityType: "notice",
    entityId: notice.id,
    metadata: { title: notice.title },
  });

  revalidatePath(`/c/${condoSlug}/notices`);
}

export async function confirmNoticeReadAction(
  condoSlug: string,
  formData: FormData
): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isWritable) return;

  const noticeId = formData.get("noticeId")?.toString();
  if (!noticeId) return;

  const primaryUnitId = ctx.userUnits[0]?.unit_id ?? null;
  const supabase = await createSupabaseServerClient();

  await supabase.from("notice_reads").upsert(
    {
      condominium_id: ctx.condominium.id,
      notice_id: noticeId,
      user_id: ctx.user.id,
      unit_id: primaryUnitId,
      read_at: new Date().toISOString(),
    },
    { onConflict: "notice_id,user_id" }
  );

  revalidatePath(`/c/${condoSlug}/notices`);
}
