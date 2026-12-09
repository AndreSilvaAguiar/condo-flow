import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import {
  TicketsWorkspace,
  type PublicMaintenanceItem,
  type TicketListItem,
  type TicketMessageItem,
} from "@/app/(app)/c/[condoSlug]/tickets/tickets-workspace";
import type { TicketAttachmentMeta } from "@/modules/tickets/schemas";
import type { TicketCategory, TicketStatus } from "@/modules/tickets/workflow";
import { ROLE_LABELS, type CondoRole } from "@/types/domain";

export default async function TicketsPage({
  params,
}: {
  params: Promise<{ condoSlug: string }>;
}) {
  const { condoSlug } = await params;
  const ctx = await requireCondoContext(condoSlug);
  const supabase = await createSupabaseServerClient();

  const [ticketsRes, messagesRes, unitsRes, staffRes, linkedWosRes, publicBoardRes] =
    await Promise.all([
      supabase
        .from("tickets")
        .select(
          `
          id,
          unit_id,
          created_by,
          assigned_to,
          title,
          description,
          category,
          location,
          attachment_paths,
          status,
          is_public_maintenance,
          public_summary,
          first_response_at,
          resolved_at,
          created_at,
          unit:units(identifier, block:blocks(name)),
          creator:profiles!tickets_created_by_fkey(full_name, email),
          assignee:profiles!tickets_assigned_to_fkey(full_name, email)
        `
        )
        .eq("condominium_id", ctx.condominium.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("ticket_messages")
        .select(
          `
          id,
          ticket_id,
          author_id,
          message,
          attachment_paths,
          is_internal_note,
          created_at,
          author:profiles!ticket_messages_author_id_fkey(full_name, email)
        `
        )
        .eq("condominium_id", ctx.condominium.id)
        .order("created_at", { ascending: true }),
      ctx.isStaff
        ? supabase
            .from("units")
            .select("id, identifier, block:blocks(name)")
            .eq("condominium_id", ctx.condominium.id)
            .eq("active", true)
            .order("identifier", { ascending: true })
        : Promise.resolve({ data: [] }),
      ctx.isStaff
        ? supabase
            .from("condominium_memberships")
            .select("user_id, role, profile:profiles!condominium_memberships_user_id_fkey(full_name, email)")
            .eq("condominium_id", ctx.condominium.id)
            .eq("status", "active")
            .in("role", ["sindico", "subsindico", "zelador"])
        : Promise.resolve({ data: [] }),
      ctx.isStaff
        ? supabase
            .from("work_orders")
            .select("ticket_id, code")
            .eq("condominium_id", ctx.condominium.id)
            .not("ticket_id", "is", null)
        : Promise.resolve({ data: [] }),
      supabase.rpc("get_public_maintenance_board", { p_condo_id: ctx.condominium.id }),
    ]);

  const messagesByTicket = new Map<string, TicketMessageItem[]>();
  for (const row of messagesRes.data ?? []) {
    const tid = row.ticket_id as string;
    const author = Array.isArray(row.author) ? row.author[0] : row.author;
    const list = messagesByTicket.get(tid) ?? [];
    list.push({
      id: row.id as string,
      authorId: row.author_id as string,
      authorName: author?.full_name || author?.email || "Usuário",
      message: row.message as string,
      attachments: Array.isArray(row.attachment_paths)
        ? (row.attachment_paths as TicketAttachmentMeta[])
        : [],
      isInternalNote: Boolean(row.is_internal_note),
      createdAt: row.created_at as string,
    });
    messagesByTicket.set(tid, list);
  }

  const woCodeByTicket = new Map<string, string>();
  for (const wo of linkedWosRes.data ?? []) {
    if (wo.ticket_id) {
      woCodeByTicket.set(wo.ticket_id as string, wo.code as string);
    }
  }

  const formattedTickets: TicketListItem[] = (ticketsRes.data ?? []).map((t) => {
    const unitObj = Array.isArray(t.unit) ? t.unit[0] : t.unit;
    const rawBlock = unitObj?.block;
    const blockObj = Array.isArray(rawBlock) ? rawBlock[0] : rawBlock;
    const unitLabel = unitObj
      ? blockObj?.name
        ? `${blockObj.name} — ${unitObj.identifier}`
        : String(unitObj.identifier)
      : "—";
    const creator = Array.isArray(t.creator) ? t.creator[0] : t.creator;
    const assignee = Array.isArray(t.assignee) ? t.assignee[0] : t.assignee;

    return {
      id: t.id as string,
      unitId: t.unit_id as string,
      unitLabel,
      createdBy: t.created_by as string,
      createdByName: creator?.full_name || creator?.email || "Morador",
      assignedTo: (t.assigned_to as string | null) ?? null,
      assignedToName: assignee ? assignee.full_name || assignee.email || null : null,
      title: t.title as string,
      description: t.description as string,
      category: (t.category as TicketCategory) ?? "outros",
      location: (t.location as string | null) ?? null,
      attachments: Array.isArray(t.attachment_paths)
        ? (t.attachment_paths as TicketAttachmentMeta[])
        : [],
      status: (t.status as TicketStatus) ?? "open",
      isPublicMaintenance: Boolean(t.is_public_maintenance),
      publicSummary: (t.public_summary as string | null) ?? null,
      firstResponseAt: (t.first_response_at as string | null) ?? null,
      resolvedAt: (t.resolved_at as string | null) ?? null,
      createdAt: t.created_at as string,
      linkedWorkOrderCode: woCodeByTicket.get(t.id as string) ?? null,
      messages: messagesByTicket.get(t.id as string) ?? [],
    };
  });

  const availableUnits = ctx.isStaff
    ? (unitsRes.data ?? []).map((u) => {
        const blockObj = Array.isArray(u.block) ? u.block[0] : u.block;
        return {
          id: u.id as string,
          label: blockObj?.name ? `${blockObj.name} — ${u.identifier}` : String(u.identifier),
        };
      })
    : ctx.userUnits.map((um) => ({
        id: um.unit_id,
        label: um.unit.block ? `${um.unit.block.name} — ${um.unit.identifier}` : um.unit.identifier,
      }));

  // Deduplica equipe por user_id para seletor de atribuição
  const staffMap = new Map<string, string>();
  for (const s of staffRes.data ?? []) {
    const uid = s.user_id as string;
    if (staffMap.has(uid)) continue;
    const prof = Array.isArray(s.profile) ? s.profile[0] : s.profile;
    const roleLabel = ROLE_LABELS[(s.role as CondoRole) ?? "zelador"];
    staffMap.set(uid, `${prof?.full_name || prof?.email || "Equipe"} (${roleLabel})`);
  }
  const staffOptions = Array.from(staffMap.entries()).map(([id, label]) => ({ id, label }));

  const publicBoard: PublicMaintenanceItem[] = Array.isArray(publicBoardRes.data)
    ? publicBoardRes.data.map((row: Record<string, unknown>) => ({
        id: String(row.id),
        title: String(row.title),
        publicSummary: String(row.public_summary ?? row.title),
        category: (row.category as TicketCategory) ?? "manutencao",
        location: (row.location as string | null) ?? null,
        status: (row.status as TicketStatus) ?? "open",
        updatedAt: String(row.updated_at),
      }))
    : [];

  return (
    <TicketsWorkspace
      condoSlug={condoSlug}
      isAdmin={ctx.isAdmin}
      isStaff={ctx.isStaff}
      isWritable={ctx.isWritable}
      availableUnits={availableUnits}
      staffOptions={staffOptions}
      tickets={formattedTickets}
      publicBoard={publicBoard}
    />
  );
}
