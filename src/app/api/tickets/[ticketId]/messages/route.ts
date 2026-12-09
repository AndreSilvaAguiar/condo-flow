import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { TicketMessageItem } from "@/app/(app)/c/[condoSlug]/tickets/tickets-workspace";
import type { TicketAttachmentMeta } from "@/modules/tickets/schemas";

export const dynamic = "force-dynamic";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  const { ticketId } = await params;

  if (!UUID_REGEX.test(ticketId)) {
    return NextResponse.json(
      { error: "Identificador de ocorrência inválido." },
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

  // Verificação estrita via RLS: só retorna a linha se o usuário tiver permissão de leitura nesta ocorrência
  const { data: ticket, error: ticketError } = await supabase
    .from("tickets")
    .select("id")
    .eq("id", ticketId)
    .maybeSingle();

  if (ticketError || !ticket) {
    return NextResponse.json(
      { error: "Ocorrência não encontrada ou sem permissão." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  // RLS oculta automaticamente is_internal_note = true para moradores
  const { data: rows, error: messagesError } = await supabase
    .from("ticket_messages")
    .select(
      `
      id,
      author_id,
      message,
      attachment_paths,
      is_internal_note,
      created_at,
      author:profiles!ticket_messages_author_id_fkey(full_name, email)
    `
    )
    .eq("ticket_id", ticketId)
    .order("created_at", { ascending: true })
    .limit(200);

  if (messagesError) {
    return NextResponse.json(
      { error: "Não foi possível carregar as mensagens da ocorrência." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const messages: TicketMessageItem[] = (rows ?? []).map((row) => {
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    return {
      id: row.id as string,
      authorId: row.author_id as string,
      authorName: author?.full_name || author?.email || "Usuário",
      message: row.message as string,
      attachments: Array.isArray(row.attachment_paths)
        ? (row.attachment_paths as TicketAttachmentMeta[])
        : [],
      isInternalNote: Boolean(row.is_internal_note),
      createdAt: row.created_at as string,
    };
  });

  return NextResponse.json({ messages }, { headers: NO_STORE_HEADERS });
}
