import { getUserActiveCondoMemberships } from "@/modules/tenancy/context";
import { requireProviderUser } from "@/modules/work-orders/provider-context";
import type { ProviderPortalQuoteItem } from "@/modules/work-orders/provider-portal-schemas";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import type {
  WorkOrderCategory,
  WorkOrderPriority,
  WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import {
  ProviderWorkspace,
  type ProviderPortalCondoLink,
  type ProviderPortalWorkOrderItem,
} from "@/app/(app)/provider/provider-workspace";

export const dynamic = "force-dynamic";

export default async function ProviderPortalPage() {
  const { supabase, user, profile, providerLinks } = await requireProviderUser();

  const condoIds = Array.from(new Set(providerLinks.map((link) => link.condominiumId)));
  const providerIds = providerLinks.map((link) => link.providerId);

  // CRITICAL COMMERCIAL PRIVACY:
  // Explicitly select ONLY technical/operational columns on work_orders.
  // NEVER select estimated_cost_cents, final_cost_cents, quote_waiver_reason,
  // provider_access_pin_hash, or provider_access_salt.
  const [memberships, ordersRes, quotesRes] = await Promise.all([
    getUserActiveCondoMemberships(user.id),
    supabase
      .from("work_orders")
      .select(
        `
        id,
        condominium_id,
        code,
        title,
        description,
        category,
        location,
        priority,
        assigned_provider_id,
        status,
        scheduled_for,
        due_date,
        before_photo_paths,
        after_photo_paths,
        provider_completion_notes,
        provider_recorded_at,
        provider_completed_by_name,
        completed_at,
        created_at
      `
      )
      .in("condominium_id", condoIds)
      .order("created_at", { ascending: false })
      .limit(150),
    supabase
      .from("work_order_quotes")
      .select(
        `
        id,
        work_order_id,
        provider_id,
        supplier_name,
        amount_cents,
        file_path,
        file_name,
        file_size,
        is_selected,
        notes,
        created_at
      `
      )
      .in("provider_id", providerIds)
      .order("created_at", { ascending: false }),
  ]);

  const hasOtherContexts = memberships.length > 0 || profile.is_superadmin;

  const myQuoteByWorkOrderId = new Map<string, ProviderPortalQuoteItem>();
  for (const row of quotesRes.data ?? []) {
    const workOrderId = row.work_order_id as string;
    if (!myQuoteByWorkOrderId.has(workOrderId)) {
      myQuoteByWorkOrderId.set(workOrderId, {
        id: row.id as string,
        providerId: (row.provider_id as string | null) ?? null,
        supplierName: row.supplier_name as string,
        amountCents: (row.amount_cents as number | null) ?? null,
        filePath: row.file_path as string,
        fileName: row.file_name as string,
        fileSize: Number(row.file_size ?? 0),
        isSelected: Boolean(row.is_selected),
        notes: (row.notes as string | null) ?? null,
        createdAt: row.created_at as string,
      });
    }
  }

  const workOrders: ProviderPortalWorkOrderItem[] = (ordersRes.data ?? [])
    .map((wo): ProviderPortalWorkOrderItem | null => {
      const condoId = wo.condominium_id as string;
      const assignedProviderId = (wo.assigned_provider_id as string | null) ?? null;
      const category = (wo.category as WorkOrderCategory) ?? "predial";
      const status = (wo.status as WorkOrderStatus) ?? "open";
      const myQuote = myQuoteByWorkOrderId.get(wo.id as string) ?? null;

      const matchedLink =
        (assignedProviderId
          ? providerLinks.find(
              (l) => l.condominiumId === condoId && l.providerId === assignedProviderId
            )
          : undefined) ??
        (myQuote?.providerId
          ? providerLinks.find(
              (l) => l.condominiumId === condoId && l.providerId === myQuote.providerId
            )
          : undefined) ??
        providerLinks.find((l) => l.condominiumId === condoId && l.specialty === category);

      if (!matchedLink) return null;

      const isAssignedToMe = Boolean(
        assignedProviderId && matchedLink.providerId === assignedProviderId
      );
      const isAvailableForMe =
        status === "open" && assignedProviderId === null && category === matchedLink.specialty;

      // Garante isolamento estrito da visão de prestador mesmo para usuários multi-perfil (ex.: Síndico + Prestador)
      if (!isAssignedToMe && !isAvailableForMe && myQuote === null) {
        return null;
      }

      return {
        id: wo.id as string,
        condominiumId: condoId,
        condoName: matchedLink.condoName,
        condoSlug: matchedLink.condoSlug,
        condoStatus: matchedLink.condoStatus,
        isWritable: matchedLink.isWritable,
        myProviderId: matchedLink.providerId,
        myCompanyName: matchedLink.companyName,
        isAssignedToMe,
        isAvailableForMe,
        code: wo.code as string,
        title: wo.title as string,
        description: wo.description as string,
        category,
        location: (wo.location as string | null) ?? null,
        priority: (wo.priority as WorkOrderPriority) ?? "medium",
        status,
        scheduledFor: (wo.scheduled_for as string | null) ?? null,
        dueDate: (wo.due_date as string | null) ?? null,
        beforePhotos: Array.isArray(wo.before_photo_paths)
          ? (wo.before_photo_paths as WorkOrderAttachmentMeta[])
          : [],
        afterPhotos: Array.isArray(wo.after_photo_paths)
          ? (wo.after_photo_paths as WorkOrderAttachmentMeta[])
          : [],
        providerCompletionNotes: (wo.provider_completion_notes as string | null) ?? null,
        providerRecordedAt: (wo.provider_recorded_at as string | null) ?? null,
        providerCompletedByName: (wo.provider_completed_by_name as string | null) ?? null,
        completedAt: (wo.completed_at as string | null) ?? null,
        createdAt: wo.created_at as string,
        myQuote,
      };
    })
    .filter((item): item is ProviderPortalWorkOrderItem => item !== null);

  const clientProviderLinks: ProviderPortalCondoLink[] = providerLinks.map((link) => ({
    providerId: link.providerId,
    condominiumId: link.condominiumId,
    condoSlug: link.condoSlug,
    condoName: link.condoName,
    condoStatus: link.condoStatus,
    isWritable: link.isWritable,
    companyName: link.companyName,
    specialty: link.specialty,
    phone: link.phone,
    email: link.email,
  }));

  return (
    <ProviderWorkspace
      providerLinks={clientProviderLinks}
      workOrders={workOrders}
      userName={profile.full_name || user.email || "Prestador"}
      hasOtherContexts={hasOtherContexts}
    />
  );
}
