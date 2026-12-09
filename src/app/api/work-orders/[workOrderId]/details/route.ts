import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  WorkOrderQuoteItem,
  WorkOrderUpdateItem,
} from "@/app/(app)/c/[condoSlug]/work-orders/work-orders-workspace";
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

  // Verificação estrita via RLS: só retorna a linha se o usuário tiver permissão de leitura nesta OS
  const { data: workOrder, error: woError } = await supabase
    .from("work_orders")
    .select("id")
    .eq("id", workOrderId)
    .maybeSingle();

  if (woError || !workOrder) {
    return NextResponse.json(
      { error: "Ordem de serviço não encontrada ou sem permissão." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  const [updatesRes, quotesRes] = await Promise.all([
    supabase
      .from("work_order_updates")
      .select(
        `
        id,
        previous_status,
        new_status,
        note,
        attachment_paths,
        created_at,
        author:profiles!work_order_updates_author_id_fkey(full_name, email)
      `
      )
      .eq("work_order_id", workOrderId)
      .order("created_at", { ascending: false })
      .limit(100),
    // RLS retorna orçamentos apenas para sindico/subsindico/superadmin (e vazio para zelador)
    supabase
      .from("work_order_quotes")
      .select(
        "id, supplier_name, amount_cents, file_path, file_name, file_size, is_selected, notes, created_at"
      )
      .eq("work_order_id", workOrderId)
      .order("created_at", { ascending: false }),
  ]);

  if (updatesRes.error) {
    return NextResponse.json(
      { error: "Não foi possível carregar o histórico da ordem de serviço." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const updates: WorkOrderUpdateItem[] = (updatesRes.data ?? []).map((row) => {
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    return {
      id: row.id as string,
      authorName: author?.full_name || author?.email || "Equipe",
      previousStatus: (row.previous_status as WorkOrderStatus | null) ?? null,
      newStatus: (row.new_status as WorkOrderStatus | null) ?? null,
      note: row.note as string,
      attachments: Array.isArray(row.attachment_paths)
        ? (row.attachment_paths as WorkOrderAttachmentMeta[])
        : [],
      createdAt: row.created_at as string,
    };
  });

  const quotes: WorkOrderQuoteItem[] = (quotesRes.data ?? []).map((q) => ({
    id: q.id as string,
    supplierName: q.supplier_name as string,
    amountCents: (q.amount_cents as number | null) ?? null,
    filePath: q.file_path as string,
    fileName: q.file_name as string,
    fileSize: Number(q.file_size ?? 0),
    isSelected: Boolean(q.is_selected),
    notes: (q.notes as string | null) ?? null,
    createdAt: q.created_at as string,
  }));

  return NextResponse.json({ updates, quotes }, { headers: NO_STORE_HEADERS });
}
