import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import {
  DocumentsWorkspace,
  type DocumentListItem,
} from "@/app/(app)/c/[condoSlug]/documents/documents-workspace";
import type { DocumentCategory } from "@/modules/documents/schemas";

export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ condoSlug: string }>;
}) {
  const { condoSlug } = await params;
  const ctx = await requireCondoContext(condoSlug);
  const supabase = await createSupabaseServerClient();

  const { data: rows } = await supabase
    .from("documents")
    .select(
      `
      id,
      category,
      title,
      description,
      version_label,
      file_path,
      mime_type,
      file_size,
      created_at,
      uploader:profiles!documents_uploaded_by_fkey(full_name, email)
    `
    )
    .eq("condominium_id", ctx.condominium.id)
    .order("created_at", { ascending: false })
    .limit(100);

  const documents: DocumentListItem[] = (rows ?? []).map((row) => {
    const uploader = Array.isArray(row.uploader) ? row.uploader[0] : row.uploader;
    return {
      id: row.id as string,
      category: (row.category as DocumentCategory) ?? "outros",
      title: row.title as string,
      description: (row.description as string | null) ?? null,
      versionLabel: (row.version_label as string) ?? "1.0",
      filePath: row.file_path as string,
      mimeType: row.mime_type as string,
      fileSize: Number(row.file_size ?? 0),
      uploadedByName: uploader?.full_name || uploader?.email || "Administração",
      createdAt: row.created_at as string,
    };
  });

  return (
    <DocumentsWorkspace
      condoSlug={condoSlug}
      isAdmin={ctx.isAdmin}
      isWritable={ctx.isWritable}
      documents={documents}
    />
  );
}
