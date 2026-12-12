import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  ProviderPortalDetailsResponse,
  ProviderPortalQuoteItem,
  ProviderPortalUpdateItem,
} from "@/modules/work-orders/provider-portal-schemas";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import type { WorkOrderStatus } from "@/modules/work-orders/workflow";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ workOrderId: string }> }
) {
  const { workOrderId } = await params;

  if (!UUID_REGEX.test(workOrderId)) {
    return NextResponse.json(
      { error: "Identificador de ordem de serviço inválido." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "Não autenticado." },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  // Verificação estrita via RLS (NUNCA selecionar colunas comerciais/PIN)
  const { data: workOrder, error: woError } = await supabase
    .from("work_orders")
    .select("id, assigned_provider_id, condominium_id")
    .eq("id", workOrderId)
    .maybeSingle();

  if (woError || !workOrder) {
    return NextResponse.json(
      { error: "Ordem de serviço não encontrada ou sem permissão." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  // Identifica o vínculo ativo do prestador autenticado neste condomínio via RLS
  const { data: myProvider, error: provError } = await supabase
    .from("service_providers")
    .select("id, company_name")
    .eq("condominium_id", workOrder.condominium_id)
    .eq("user_id", user.id)
    .eq("active", true)
    .maybeSingle();

  if (provError || !myProvider) {
    return NextResponse.json(
      { error: "Acesso restrito a prestadores ativos vinculados a este condomínio." },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const isAssignedProvider = workOrder.assigned_provider_id === myProvider.id;

  const [updatesRes, myQuoteRes] = await Promise.all([
    isAssignedProvider
      ? supabase
          .from("work_order_updates")
          .select(
            `
            id,
            author_id,
            previous_status,
            new_status,
            note,
            attachment_paths,
            created_at,
            author:profiles!work_order_updates_author_id_fkey(full_name)
          `
          )
          .eq("work_order_id", workOrderId)
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
    // RLS + filtro explícito por provider_id garantem retorno APENAS do próprio orçamento
    supabase
      .from("work_order_quotes")
      .select(
        "id, provider_id, supplier_name, amount_cents, file_path, file_name, file_size, is_selected, notes, created_at"
      )
      .eq("work_order_id", workOrderId)
      .eq("provider_id", myProvider.id)
      .limit(1)
      .maybeSingle(),
  ]);

  if (updatesRes.error) {
    return NextResponse.json(
      { error: "Não foi possível carregar o histórico da ordem de serviço." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  if (myQuoteRes.error) {
    return NextResponse.json(
      { error: "Não foi possível carregar o seu orçamento." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const updates: ProviderPortalUpdateItem[] = (updatesRes.data ?? []).map((row) => {
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    const isOwnUpdate = row.author_id === user.id;
    return {
      id: row.id as string,
      authorName:
        author?.full_name ||
        (isOwnUpdate ? (myProvider.company_name as string) : "Administração do condomínio"),
      isOwnUpdate,
      previousStatus: (row.previous_status as WorkOrderStatus | null) ?? null,
      newStatus: (row.new_status as WorkOrderStatus | null) ?? null,
      note: row.note as string,
      attachments: Array.isArray(row.attachment_paths)
        ? (row.attachment_paths as WorkOrderAttachmentMeta[])
        : [],
      createdAt: row.created_at as string,
    };
  });

  const q = myQuoteRes.data;
  const myQuote: ProviderPortalQuoteItem | null = q
    ? {
        id: q.id as string,
        providerId: (q.provider_id as string | null) ?? null,
        supplierName: q.supplier_name as string,
        amountCents: (q.amount_cents as number | null) ?? null,
        filePath: q.file_path as string,
        fileName: q.file_name as string,
        fileSize: Number(q.file_size ?? 0),
        isSelected: Boolean(q.is_selected),
        notes: (q.notes as string | null) ?? null,
        createdAt: q.created_at as string,
      }
    : null;

  const payload: ProviderPortalDetailsResponse = { updates, myQuote };
  return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
}
