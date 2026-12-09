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
import { createDocumentSchema } from "@/modules/documents/schemas";

export interface DocumentActionState {
  error?: string;
  success?: string;
}

export async function uploadDocumentAction(
  condoSlug: string,
  _prev: DocumentActionState,
  formData: FormData
): Promise<DocumentActionState> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin) return { error: "Apenas síndico ou subsíndico pode publicar documentos." };
  if (!ctx.isWritable) return { error: "Condomínio suspenso: escrita bloqueada." };

  const parsed = createDocumentSchema.safeParse({
    title: formData.get("title"),
    category: formData.get("category"),
    versionLabel: formData.get("versionLabel")?.toString() || "1.0",
    description: formData.get("description")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados do documento." };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecione um arquivo PDF ou imagem para publicar." };
  }

  const fileCheck = validateUploadFile("condo-documents", file);
  if (!fileCheck.ok) {
    return { error: fileCheck.error };
  }

  const documentId = crypto.randomUUID();
  const storagePath = buildTenantStoragePath({
    condominiumId: ctx.condominium.id,
    entityId: documentId,
    fileName: file.name,
  });

  const supabase = await createSupabaseServerClient();
  const buffer = Buffer.from(await file.arrayBuffer());

  const { error: uploadErr } = await supabase.storage
    .from("condo-documents")
    .upload(storagePath, buffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return { error: `Falha ao enviar arquivo: ${uploadErr.message}` };
  }

  const { error: insertErr } = await supabase.from("documents").insert({
    id: documentId,
    condominium_id: ctx.condominium.id,
    category: parsed.data.category,
    title: parsed.data.title,
    description: parsed.data.description || null,
    version_label: parsed.data.versionLabel,
    file_path: storagePath,
    mime_type: file.type,
    file_size: file.size,
    uploaded_by: ctx.user.id,
  });

  if (insertErr) {
    await supabase.storage.from("condo-documents").remove([storagePath]);
    return { error: insertErr.message };
  }

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "document.uploaded",
    entityType: "document",
    entityId: documentId,
    metadata: {
      title: parsed.data.title,
      category: parsed.data.category,
      version_label: parsed.data.versionLabel,
      file_size: file.size,
    },
  });

  revalidatePath(`/c/${condoSlug}/documents`);
  return { success: "Documento publicado com sucesso." };
}

export async function deleteDocumentAction(condoSlug: string, formData: FormData): Promise<void> {
  const ctx = await requireCondoContext(condoSlug);
  if (!ctx.isAdmin || !ctx.isWritable) return;

  const documentId = formData.get("documentId")?.toString();
  if (!documentId) return;

  const supabase = await createSupabaseServerClient();
  const { data: doc } = await supabase
    .from("documents")
    .select("id, title, file_path")
    .eq("id", documentId)
    .eq("condominium_id", ctx.condominium.id)
    .single();

  if (!doc) return;

  await supabase.storage.from("condo-documents").remove([doc.file_path]);
  await supabase
    .from("documents")
    .delete()
    .eq("id", doc.id)
    .eq("condominium_id", ctx.condominium.id);

  await recordAuditLog({
    condominiumId: ctx.condominium.id,
    actorId: ctx.user.id,
    action: "document.deleted",
    entityType: "document",
    entityId: doc.id,
    metadata: { title: doc.title },
  });

  revalidatePath(`/c/${condoSlug}/documents`);
}
