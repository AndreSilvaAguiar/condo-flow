import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  PROVIDER_SESSION_COOKIE,
  verifyProviderSessionToken,
} from "@/modules/work-orders/provider-auth";
import {
  ProviderLoginCard,
  ProviderWorkOrderClient,
} from "@/app/os/[code]/provider-portal-client";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import type { WorkOrderCategory, WorkOrderStatus } from "@/modules/work-orders/workflow";

export const dynamic = "force-dynamic";

export default async function ProviderWorkOrderPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code).trim().toUpperCase();

  const cookieStore = await cookies();
  const session = verifyProviderSessionToken(cookieStore.get(PROVIDER_SESSION_COOKIE)?.value);

  if (!session || session.code !== decodedCode) {
    return <ProviderLoginCard initialCode={decodedCode} />;
  }

  const admin = createSupabaseAdminClient();
  const { data: wo } = await admin
    .from("work_orders")
    .select(
      `
      id,
      code,
      title,
      description,
      category,
      location,
      status,
      before_photo_paths,
      after_photo_paths,
      completed_at,
      provider_recorded_at,
      provider_completion_notes,
      provider_completed_by_name,
      provider_access_pin_hash,
      condominium:condominiums(name),
      assigned_provider:service_providers(company_name)
    `
    )
    .eq("id", session.workOrderId)
    .single();

  if (
    !wo ||
    !wo.provider_access_pin_hash ||
    wo.provider_access_pin_hash.slice(0, 16) !== session.pinHashPrefix
  ) {
    return <ProviderLoginCard initialCode={decodedCode} />;
  }

  const condoObj = Array.isArray(wo.condominium) ? wo.condominium[0] : wo.condominium;
  const assignedProviderObj = Array.isArray(wo.assigned_provider)
    ? wo.assigned_provider[0]
    : wo.assigned_provider;

  return (
    <ProviderWorkOrderClient
      wo={{
        id: wo.id as string,
        code: wo.code as string,
        condoName: condoObj?.name ?? "Condomínio",
        assignedProviderName: (assignedProviderObj?.company_name as string | null) ?? null,
        title: wo.title as string,
        description: wo.description as string,
        category: (wo.category as WorkOrderCategory) ?? "predial",
        location: (wo.location as string | null) ?? null,
        status: (wo.status as WorkOrderStatus) ?? "in_progress",
        beforePhotos: Array.isArray(wo.before_photo_paths)
          ? (wo.before_photo_paths as WorkOrderAttachmentMeta[])
          : [],
        afterPhotos: Array.isArray(wo.after_photo_paths)
          ? (wo.after_photo_paths as WorkOrderAttachmentMeta[])
          : [],
        completedAt: (wo.completed_at as string | null) ?? null,
        providerRecordedAt: (wo.provider_recorded_at as string | null) ?? null,
        providerCompletionNotes: (wo.provider_completion_notes as string | null) ?? null,
        providerCompletedByName: (wo.provider_completed_by_name as string | null) ?? null,
      }}
    />
  );
}
