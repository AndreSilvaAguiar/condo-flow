import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import {
  WorkOrdersWorkspace,
  type ProviderItem,
  type WorkOrderListItem,
  type WorkOrderLocationOptions,
  type WorkOrderQuoteItem,
  type WorkOrderUpdateItem,
} from "@/app/(app)/c/[condoSlug]/work-orders/work-orders-workspace";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import {
  WORK_ORDER_CATEGORY_LABELS,
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderCategory,
  type WorkOrderDispatchMode,
  type WorkOrderPriority,
  type WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import { formatDateTimeBR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function WorkOrdersPage({
  params,
}: {
  params: Promise<{ condoSlug: string }>;
}) {
  const { condoSlug } = await params;
  const ctx = await requireCondoContext(condoSlug);
  const supabase = await createSupabaseServerClient();

  if (!ctx.isStaff) {
    const { data: publicRows } = await supabase.rpc("get_public_work_orders", {
      p_condo_id: ctx.condominium.id,
    });
    const items = Array.isArray(publicRows) ? publicRows : [];

    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Manutenções do Condomínio
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Acompanhe o andamento das ordens de serviço publicadas pela administração.
          </p>
        </div>

        {items.length === 0 ? (
          <Card>
            <CardContent className="px-6 py-12 text-center text-sm text-slate-500">
              Nenhuma manutenção pública em andamento no momento.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {items.map((wo: Record<string, unknown>) => {
              const cat = (wo.category as WorkOrderCategory) ?? "predial";
              const st = (wo.status as WorkOrderStatus) ?? "open";
              return (
                <Card key={String(wo.id)}>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs">
                          {String(wo.code)}
                        </code>
                        <Badge variant="secondary">{WORK_ORDER_CATEGORY_LABELS[cat] ?? cat}</Badge>
                      </div>
                      <Badge variant={st === "completed" ? "success" : "default"}>
                        {WORK_ORDER_STATUS_LABELS[st] ?? st}
                      </Badge>
                    </div>
                    <CardTitle className="pt-1 text-base">{String(wo.title)}</CardTitle>
                    <CardDescription>
                      {wo.location ? `Local: ${String(wo.location)} • ` : ""}
                      Atualizado em {formatDateTimeBR(String(wo.updated_at))}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="text-sm text-slate-700">
                    {String(wo.public_summary ?? wo.title)}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const [ordersRes, providersRes, quotesRes, updatesRes, blocksRes, unitsRes, commonAreasRes] =
    await Promise.all([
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
      .eq("condominium_id", ctx.condominium.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("service_providers")
      .select("id, company_name, contact_name, specialty, phone, email, document_number, notes, active")
      .eq("condominium_id", ctx.condominium.id)
      .order("company_name", { ascending: true }),
    ctx.isAdmin
      ? supabase
          .from("work_order_quotes")
          .select("id, work_order_id, supplier_name, amount_cents, file_path, file_name, file_size, is_selected, notes, created_at")
          .eq("condominium_id", ctx.condominium.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    supabase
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
      .eq("condominium_id", ctx.condominium.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("blocks")
      .select("id, name")
      .eq("condominium_id", ctx.condominium.id)
      .order("name", { ascending: true }),
    supabase
      .from("units")
      .select("id, identifier, block:blocks(name)")
      .eq("condominium_id", ctx.condominium.id)
      .order("identifier", { ascending: true }),
    supabase
      .from("common_areas")
      .select("id, name")
      .eq("condominium_id", ctx.condominium.id)
      .eq("active", true)
      .order("name", { ascending: true }),
  ]);

  const locationOptions: WorkOrderLocationOptions = {
    blocks: (blocksRes.data ?? []).map((b) => String(b.name)),
    units: (unitsRes.data ?? [])
      .map((u) => {
        const blockObj = Array.isArray(u.block) ? u.block[0] : u.block;
        return blockObj?.name
          ? `${String(blockObj.name)} — Unidade ${String(u.identifier)}`
          : `Unidade ${String(u.identifier)}`;
      })
      .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })),
    commonAreas: (commonAreasRes.data ?? []).map((a) => String(a.name)),
  };

  const providers: ProviderItem[] = (providersRes.data ?? []).map((p) => ({
    id: p.id as string,
    companyName: p.company_name as string,
    contactName: (p.contact_name as string | null) ?? null,
    specialty: (p.specialty as WorkOrderCategory) ?? "predial",
    phone: (p.phone as string | null) ?? null,
    email: (p.email as string | null) ?? null,
    documentNumber: (p.document_number as string | null) ?? null,
    notes: (p.notes as string | null) ?? null,
    active: Boolean(p.active),
  }));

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

  const workOrders: WorkOrderListItem[] = (ordersRes.data ?? []).map((wo) => {
    const prov = Array.isArray(wo.assigned_provider)
      ? wo.assigned_provider[0]
      : wo.assigned_provider;
    return {
      id: wo.id as string,
      condominiumId: wo.condominium_id as string,
      condoSlug: ctx.condominium.slug,
      condoName: ctx.condominium.name,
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
    };
  });

  return (
    <WorkOrdersWorkspace
      condoSlug={condoSlug}
      isAdmin={ctx.isAdmin}
      isWritable={ctx.isWritable}
      workOrders={workOrders}
      providers={providers}
      locationOptions={locationOptions}
    />
  );
}
