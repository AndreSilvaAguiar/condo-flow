import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getUserActiveCondoMemberships,
  requireAuthenticatedUser,
} from "@/modules/tenancy/context";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import type {
  WorkOrderCategory,
  WorkOrderDispatchMode,
  WorkOrderPriority,
  WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import type {
  ProviderItem,
  WorkOrderListItem,
  WorkOrderQuoteItem,
  WorkOrderUpdateItem,
} from "@/app/(app)/c/[condoSlug]/work-orders/work-orders-workspace";
import {
  ConsolidatedWorkOrdersClient,
  type ConsolidatedCondoItem,
} from "@/app/(app)/work-orders/consolidated-work-orders";
import type { Condominium } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function ConsolidatedWorkOrdersPage() {
  const { supabase, user, profile } = await requireAuthenticatedUser();
  const activeMemberships = await getUserActiveCondoMemberships(user.id);

  // Coleta todos os condomínios onde o usuário é Síndico ou Subsíndico
  const condoMap = new Map<string, Condominium>();
  for (const m of activeMemberships) {
    if (m.role === "sindico" || m.role === "subsindico") {
      condoMap.set(m.condominium.id, m.condominium);
    }
  }

  // Superadmin enxerga todos os condomínios da plataforma
  if (profile.is_superadmin) {
    const { data: allCondos } = await supabase
      .from("condominiums")
      .select("*")
      .order("name", { ascending: true });
    for (const c of (allCondos ?? []) as Condominium[]) {
      if (!condoMap.has(c.id)) {
        condoMap.set(c.id, c);
      }
    }
  }

  const managedCondos = Array.from(condoMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "pt-BR")
  );

  if (managedCondos.length === 0) {
    redirect("/select-context");
  }

  const managedCondoIds = managedCondos.map((c) => c.id);
  const condoById = new Map(managedCondos.map((c) => [c.id, c]));

  const serverSupabase = await createSupabaseServerClient();
  const [ordersRes, providersRes, quotesRes, updatesRes] = await Promise.all([
    serverSupabase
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
        dispatch_mode,
        assigned_provider_id,
        status,
        scheduled_for,
        due_date,
        estimated_cost_cents,
        final_cost_cents,
        before_photo_paths,
        after_photo_paths,
        is_public_to_residents,
        public_summary,
        quote_waiver_reason,
        provider_access_enabled,
        provider_completion_notes,
        provider_recorded_at,
        provider_completed_by_name,
        created_at,
        assigned_provider:service_providers(company_name, phone)
      `
      )
      .in("condominium_id", managedCondoIds)
      .order("created_at", { ascending: false }),
    serverSupabase
      .from("service_providers")
      .select(
        "id, condominium_id, company_name, contact_name, specialty, phone, email, document_number, notes, active"
      )
      .in("condominium_id", managedCondoIds)
      .order("company_name", { ascending: true }),
    serverSupabase
      .from("work_order_quotes")
      .select(
        "id, work_order_id, supplier_name, amount_cents, file_path, file_name, file_size, is_selected, notes, created_at"
      )
      .in("condominium_id", managedCondoIds)
      .order("created_at", { ascending: false }),
    serverSupabase
      .from("work_order_updates")
      .select(
        `
        id,
        work_order_id,
        previous_status,
        new_status,
        note,
        attachment_paths,
        created_at,
        author:profiles!work_order_updates_author_id_fkey(full_name, email)
      `
      )
      .in("condominium_id", managedCondoIds)
      .order("created_at", { ascending: false }),
  ]);

  const providersByCondo: Record<string, ProviderItem[]> = {};
  for (const p of providersRes.data ?? []) {
    const cid = p.condominium_id as string;
    if (!providersByCondo[cid]) {
      providersByCondo[cid] = [];
    }
    providersByCondo[cid].push({
      id: p.id as string,
      companyName: p.company_name as string,
      contactName: (p.contact_name as string | null) ?? null,
      specialty: (p.specialty as WorkOrderCategory) ?? "predial",
      phone: (p.phone as string | null) ?? null,
      email: (p.email as string | null) ?? null,
      documentNumber: (p.document_number as string | null) ?? null,
      notes: (p.notes as string | null) ?? null,
      active: Boolean(p.active),
    });
  }

  const quotesByWo = new Map<string, WorkOrderQuoteItem[]>();
  for (const q of quotesRes.data ?? []) {
    const woId = q.work_order_id as string;
    const list = quotesByWo.get(woId) ?? [];
    list.push({
      id: q.id as string,
      supplierName: q.supplier_name as string,
      amountCents: (q.amount_cents as number | null) ?? null,
      filePath: q.file_path as string,
      fileName: q.file_name as string,
      fileSize: Number(q.file_size ?? 0),
      isSelected: Boolean(q.is_selected),
      notes: (q.notes as string | null) ?? null,
      createdAt: q.created_at as string,
    });
    quotesByWo.set(woId, list);
  }

  const updatesByWo = new Map<string, WorkOrderUpdateItem[]>();
  for (const row of updatesRes.data ?? []) {
    const woId = row.work_order_id as string;
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    const list = updatesByWo.get(woId) ?? [];
    list.push({
      id: row.id as string,
      authorName: author?.full_name || author?.email || "Equipe",
      previousStatus: (row.previous_status as WorkOrderStatus | null) ?? null,
      newStatus: (row.new_status as WorkOrderStatus | null) ?? null,
      note: row.note as string,
      attachments: Array.isArray(row.attachment_paths)
        ? (row.attachment_paths as WorkOrderAttachmentMeta[])
        : [],
      createdAt: row.created_at as string,
    });
    updatesByWo.set(woId, list);
  }

  const workOrders: WorkOrderListItem[] = (ordersRes.data ?? [])
    .map((wo) => {
      const condo = condoById.get(wo.condominium_id as string);
      if (!condo) return null;
      const prov = Array.isArray(wo.assigned_provider)
        ? wo.assigned_provider[0]
        : wo.assigned_provider;
      return {
        id: wo.id as string,
        condominiumId: wo.condominium_id as string,
        condoSlug: condo.slug,
        condoName: condo.name,
        code: wo.code as string,
        title: wo.title as string,
        description: wo.description as string,
        category: (wo.category as WorkOrderCategory) ?? "predial",
        location: (wo.location as string | null) ?? null,
        priority: (wo.priority as WorkOrderPriority) ?? "medium",
        dispatchMode: (wo.dispatch_mode as WorkOrderDispatchMode) ?? "directed",
        assignedProviderId: (wo.assigned_provider_id as string | null) ?? null,
        assignedProviderName: prov?.company_name ?? null,
        assignedProviderPhone: prov?.phone ?? null,
        status: (wo.status as WorkOrderStatus) ?? "open",
        scheduledFor: (wo.scheduled_for as string | null) ?? null,
        dueDate: (wo.due_date as string | null) ?? null,
        estimatedCostCents: (wo.estimated_cost_cents as number | null) ?? null,
        finalCostCents: (wo.final_cost_cents as number | null) ?? null,
        beforePhotos: Array.isArray(wo.before_photo_paths)
          ? (wo.before_photo_paths as WorkOrderAttachmentMeta[])
          : [],
        afterPhotos: Array.isArray(wo.after_photo_paths)
          ? (wo.after_photo_paths as WorkOrderAttachmentMeta[])
          : [],
        isPublicToResidents: Boolean(wo.is_public_to_residents),
        publicSummary: (wo.public_summary as string | null) ?? null,
        quoteWaiverReason: (wo.quote_waiver_reason as string | null) ?? null,
        providerAccessEnabled: Boolean(wo.provider_access_enabled),
        providerCompletionNotes: (wo.provider_completion_notes as string | null) ?? null,
        providerRecordedAt: (wo.provider_recorded_at as string | null) ?? null,
        providerCompletedByName: (wo.provider_completed_by_name as string | null) ?? null,
        createdAt: wo.created_at as string,
        quotes: quotesByWo.get(wo.id as string) ?? [],
        updates: updatesByWo.get(wo.id as string) ?? [],
      } satisfies WorkOrderListItem;
    })
    .filter((item): item is WorkOrderListItem => item !== null);

  const condos: ConsolidatedCondoItem[] = managedCondos.map((c) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    status: c.status,
    isWritable: c.status !== "suspended",
  }));

  return (
    <ConsolidatedWorkOrdersClient
      userName={profile.full_name || user.email || "Síndico"}
      isSuperadmin={profile.is_superadmin}
      condos={condos}
      workOrders={workOrders}
      providersByCondo={providersByCondo}
    />
  );
}
