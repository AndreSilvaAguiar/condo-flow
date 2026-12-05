import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import {
  ResidentsWorkspace,
  type ActiveAccountItem,
  type DirectoryResidentItem,
  type PendingRequestItem,
  type ResidentUnitOption,
} from "@/app/(app)/c/[condoSlug]/residents/residents-workspace";
import {
  UNIT_RESIDENT_ROLE_LABELS,
  type OccupancyStatus,
  type UnitRelationship,
  type UnitResidentRole,
} from "@/types/domain";

export default async function ResidentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ condoSlug: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ condoSlug }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requireCondoContext(condoSlug);

  if (!ctx.isAdmin) {
    redirect(`/c/${condoSlug}/dashboard`);
  }

  const supabase = await createSupabaseServerClient();

  const [unitsRes, unitResidentsRes, membershipsRes] = await Promise.all([
    supabase
      .from("units")
      .select(
        `
        id,
        identifier,
        occupancy_status,
        owner_name,
        owner_email,
        owner_phone,
        block:blocks(name)
      `
      )
      .eq("condominium_id", ctx.condominium.id)
      .eq("active", true)
      .order("identifier", { ascending: true }),
    supabase
      .from("unit_residents")
      .select("id, unit_id, full_name, email, phone, relationship, is_responsible")
      .eq("condominium_id", ctx.condominium.id)
      .order("is_responsible", { ascending: false })
      .order("full_name", { ascending: true }),
    supabase
      .from("unit_memberships")
      .select(
        `
        id,
        unit_id,
        relationship,
        status,
        created_at,
        unit:units(id, identifier, block:blocks(name)),
        profile:profiles!unit_memberships_user_id_fkey(id, full_name, email, phone)
      `
      )
      .eq("condominium_id", ctx.condominium.id)
      .in("status", ["pending", "active"])
      .order("created_at", { ascending: false }),
  ]);

  const unitMap = new Map<
    string,
    {
      label: string;
      occupancyStatus: OccupancyStatus;
      ownerName: string | null;
      ownerEmail: string | null;
      ownerPhone: string | null;
    }
  >();

  const unitOptions: ResidentUnitOption[] = [];
  const directoryResidents: DirectoryResidentItem[] = [];

  for (const u of unitsRes.data ?? []) {
    const blockObj = Array.isArray(u.block) ? u.block[0] : u.block;
    const label = blockObj?.name ? `${blockObj.name} — ${u.identifier}` : String(u.identifier);
    const occupancyStatus = (u.occupancy_status as OccupancyStatus | null) ?? "owner_occupied";

    unitMap.set(u.id as string, {
      label,
      occupancyStatus,
      ownerName: (u.owner_name as string | null) ?? null,
      ownerEmail: (u.owner_email as string | null) ?? null,
      ownerPhone: (u.owner_phone as string | null) ?? null,
    });

    unitOptions.push({
      id: u.id as string,
      label,
      occupancyStatus,
    });

    // Quando o proprietário reside, ele aparece na lista de moradores como Responsável
    if (occupancyStatus === "owner_occupied" && u.owner_name) {
      directoryResidents.push({
        key: `owner-${u.id}`,
        residentId: null,
        unitId: u.id as string,
        unitLabel: label,
        occupancyStatus,
        fullName: u.owner_name as string,
        email: (u.owner_email as string | null) ?? null,
        phone: (u.owner_phone as string | null) ?? null,
        roleLabel: "Proprietário",
        isOwnerResponsible: true,
        isResponsible: true,
      });
    }
  }

  for (const r of unitResidentsRes.data ?? []) {
    const unitInfo = unitMap.get(r.unit_id as string);
    if (!unitInfo) continue;
    const rel = (r.relationship as UnitResidentRole) ?? "morador";

    directoryResidents.push({
      key: r.id as string,
      residentId: r.id as string,
      unitId: r.unit_id as string,
      unitLabel: unitInfo.label,
      occupancyStatus: unitInfo.occupancyStatus,
      fullName: r.full_name as string,
      email: (r.email as string | null) ?? null,
      phone: (r.phone as string | null) ?? null,
      roleLabel: UNIT_RESIDENT_ROLE_LABELS[rel],
      isOwnerResponsible: false,
      isResponsible: unitInfo.occupancyStatus === "rented" && Boolean(r.is_responsible),
    });
  }

  const activeAccounts: ActiveAccountItem[] = [];
  const pendingRequests: PendingRequestItem[] = [];

  for (const m of membershipsRes.data ?? []) {
    const prof = Array.isArray(m.profile) ? m.profile[0] : m.profile;
    const unitObj = Array.isArray(m.unit) ? m.unit[0] : m.unit;
    const rawBlock = unitObj?.block;
    const blockObj = Array.isArray(rawBlock) ? rawBlock[0] : rawBlock;
    const unitLabel = unitObj
      ? blockObj?.name
        ? `${blockObj.name} — ${unitObj.identifier}`
        : unitObj.identifier
      : "—";

    if (m.status === "active") {
      activeAccounts.push({
        id: m.id as string,
        fullName: prof?.full_name || "Sem nome",
        email: prof?.email ?? null,
        unitLabel,
        relationship: m.relationship as UnitRelationship,
      });
    } else if (m.status === "pending") {
      pendingRequests.push({
        id: m.id as string,
        fullName: prof?.full_name || prof?.email || "Usuário",
        email: prof?.email ?? null,
        unitLabel,
        relationship: m.relationship as UnitRelationship,
        createdAt: m.created_at as string,
      });
    }
  }

  const initialTab =
    sp.tab === "pending" ? "pending" : sp.tab === "accounts" ? "accounts" : "residents";
  const joinUrl = `${(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/join?code=${ctx.condominium.join_code}`;

  return (
    <ResidentsWorkspace
      condoSlug={condoSlug}
      joinCode={ctx.condominium.join_code}
      joinUrl={joinUrl}
      isWritable={ctx.isWritable}
      initialTab={initialTab}
      units={unitOptions}
      residents={directoryResidents}
      activeAccounts={activeAccounts}
      pendingRequests={pendingRequests}
    />
  );
}
