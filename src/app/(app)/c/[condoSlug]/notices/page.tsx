import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import {
  NoticesWorkspace,
  type NoticeListItem,
  type NoticeReadReceiptItem,
  type PublicWorkOrderItem,
} from "@/app/(app)/c/[condoSlug]/notices/notices-workspace";
import type { NoticeAttachmentMeta, NoticeCategory } from "@/modules/notices/schemas";
import type { WorkOrderCategory, WorkOrderStatus } from "@/modules/work-orders/workflow";

export default async function NoticesPage({
  params,
}: {
  params: Promise<{ condoSlug: string }>;
}) {
  const { condoSlug } = await params;
  const ctx = await requireCondoContext(condoSlug);
  const supabase = await createSupabaseServerClient();

  const [noticesRes, unitsRes, publicWoRes] = await Promise.all([
    supabase
      .from("notices")
      .select(
        `
        id,
        title,
        body,
        category,
        is_pinned,
        require_read_confirmation,
        attachment_paths,
        published_at,
        author:profiles!notices_author_id_fkey(full_name, email)
      `
      )
      .eq("condominium_id", ctx.condominium.id)
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(50),
    ctx.isAdmin
      ? supabase
          .from("units")
          .select("id, identifier, block:blocks(name)")
          .eq("condominium_id", ctx.condominium.id)
          .eq("active", true)
          .order("identifier", { ascending: true })
      : Promise.resolve({ data: [] }),
    supabase.rpc("get_public_work_orders", { p_condo_id: ctx.condominium.id }),
  ]);

  const noticeIds = (noticesRes.data ?? []).map((n) => n.id as string);
  const readsByNotice = new Map<string, NoticeReadReceiptItem[]>();
  const myReadAtByNotice = new Map<string, string>();

  if (noticeIds.length > 0) {
    if (ctx.isAdmin) {
      const { data: adminReads } = await supabase
        .from("notice_reads")
        .select(
          `
          notice_id,
          user_id,
          unit_id,
          read_at,
          profile:profiles!notice_reads_user_id_fkey(full_name, email),
          unit:units(identifier, block:blocks(name))
        `
        )
        .eq("condominium_id", ctx.condominium.id)
        .in("notice_id", noticeIds)
        .order("read_at", { ascending: false });

      for (const r of adminReads ?? []) {
        const noticeId = r.notice_id as string;
        const userId = r.user_id as string;
        const readAt = r.read_at as string;
        if (userId === ctx.user.id) {
          myReadAtByNotice.set(noticeId, readAt);
        }

        const prof = Array.isArray(r.profile) ? r.profile[0] : r.profile;
        const unitObj = Array.isArray(r.unit) ? r.unit[0] : r.unit;
        const rawBlock = unitObj?.block;
        const blockObj = Array.isArray(rawBlock) ? rawBlock[0] : rawBlock;
        const unitLabel = unitObj
          ? blockObj?.name
            ? `${blockObj.name} — ${unitObj.identifier}`
            : String(unitObj.identifier)
          : null;

        const list = readsByNotice.get(noticeId) ?? [];
        list.push({
          userId,
          userName: prof?.full_name || prof?.email || "Morador",
          unitId: (r.unit_id as string | null) ?? null,
          unitLabel,
          readAt,
        });
        readsByNotice.set(noticeId, list);
      }
    } else {
      const { data: myReads } = await supabase
        .from("notice_reads")
        .select("notice_id, read_at")
        .eq("user_id", ctx.user.id)
        .in("notice_id", noticeIds);

      for (const r of myReads ?? []) {
        myReadAtByNotice.set(r.notice_id as string, r.read_at as string);
      }
    }
  }

  const formattedNotices: NoticeListItem[] = (noticesRes.data ?? []).map((n) => {
    const author = Array.isArray(n.author) ? n.author[0] : n.author;
    const noticeId = n.id as string;
    const reads = ctx.isAdmin ? (readsByNotice.get(noticeId) ?? []) : [];
    const distinctUnits = new Set(
      reads.map((r) => r.unitId).filter((id): id is string => Boolean(id))
    );

    return {
      id: noticeId,
      title: n.title as string,
      body: n.body as string,
      category: (n.category as NoticeCategory) ?? "geral",
      isPinned: Boolean(n.is_pinned),
      requireReadConfirmation: Boolean(n.require_read_confirmation),
      attachments: Array.isArray(n.attachment_paths)
        ? (n.attachment_paths as NoticeAttachmentMeta[])
        : [],
      authorName: author?.full_name || author?.email || "Administração",
      publishedAt: n.published_at as string,
      myReadAt: myReadAtByNotice.get(noticeId) ?? null,
      reads,
      confirmedUnitsCount: distinctUnits.size,
    };
  });

  const allUnits = (unitsRes.data ?? []).map((u) => {
    const blockObj = Array.isArray(u.block) ? u.block[0] : u.block;
    return {
      id: u.id as string,
      label: blockObj?.name ? `${blockObj.name} — ${u.identifier}` : String(u.identifier),
    };
  });

  const publicWorkOrders: PublicWorkOrderItem[] = Array.isArray(publicWoRes.data)
    ? publicWoRes.data.map((wo: Record<string, unknown>) => ({
        id: String(wo.id),
        code: String(wo.code),
        title: String(wo.title),
        publicSummary: String(wo.public_summary ?? wo.title),
        category: (wo.category as WorkOrderCategory) ?? "predial",
        location: (wo.location as string | null) ?? null,
        status: (wo.status as WorkOrderStatus) ?? "open",
        scheduledFor: (wo.scheduled_for as string | null) ?? null,
        updatedAt: String(wo.updated_at),
      }))
    : [];

  return (
    <NoticesWorkspace
      condoSlug={condoSlug}
      isAdmin={ctx.isAdmin}
      isWritable={ctx.isWritable}
      totalActiveUnits={allUnits.length}
      allUnits={allUnits}
      notices={formattedNotices}
      publicWorkOrders={publicWorkOrders}
    />
  );
}
