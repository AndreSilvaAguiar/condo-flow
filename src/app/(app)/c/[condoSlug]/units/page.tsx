import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import {
  UnitsWorkspace,
  type UnitTableItem,
  type UnitTableResident,
} from "@/app/(app)/c/[condoSlug]/units/units-workspace";
import type { OccupancyStatus, UnitResidentRole } from "@/types/domain";

export default async function UnitsPage({
  params,
}: {
  params: Promise<{ condoSlug: string }>;
}) {
  const { condoSlug } = await params;
  const ctx = await requireCondoContext(condoSlug);

  if (!ctx.isAdmin) {
    redirect(`/c/${condoSlug}/dashboard`);
  }

  const supabase = await createSupabaseServerClient();

  const [blocksRes, unitsRes, unitResidentsRes, activeAccountsRes, maxUnitsRes] =
    await Promise.all([
      supabase
        .from("blocks")
        .select("id, name")
        .eq("condominium_id", ctx.condominium.id)
        .order("name", { ascending: true }),
      supabase
        .from("units")
        .select(
          `
          id,
          block_id,
          identifier,
          floor,
          active,
          occupancy_status,
          owner_name,
          owner_email,
          owner_phone,
          block:blocks(id, name)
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
        .select("unit_id")
        .eq("condominium_id", ctx.condominium.id)
        .eq("status", "active"),
      supabase.rpc("get_condo_max_units", { p_condo_id: ctx.condominium.id }),
    ]);

  const blocks = (blocksRes.data ?? []) as Array<{ id: string; name: string }>;

  const activeCountByUnit = new Map<string, number>();
  for (const r of activeAccountsRes.data ?? []) {
    const uid = r.unit_id as string;
    activeCountByUnit.set(uid, (activeCountByUnit.get(uid) ?? 0) + 1);
  }

  const residentsByUnit = new Map<string, UnitTableResident[]>();
  for (const r of unitResidentsRes.data ?? []) {
    const uid = r.unit_id as string;
    const list = residentsByUnit.get(uid) ?? [];
    list.push({
      id: r.id as string,
      fullName: r.full_name as string,
      email: (r.email as string | null) ?? null,
      phone: (r.phone as string | null) ?? null,
      relationship: (r.relationship as UnitResidentRole) ?? "morador",
      isResponsible: Boolean(r.is_responsible),
    });
    residentsByUnit.set(uid, list);
  }

  const formattedUnits: UnitTableItem[] = (unitsRes.data ?? []).map((u) => {
    const blockObj = Array.isArray(u.block) ? u.block[0] : u.block;
    return {
      id: u.id as string,
      blockId: (u.block_id as string | null) ?? null,
      blockName: blockObj?.name ?? null,
      identifier: u.identifier as string,
      floor: (u.floor as string | null) ?? null,
      label: blockObj ? `${blockObj.name} — ${u.identifier}` : String(u.identifier),
      occupancyStatus: (u.occupancy_status as OccupancyStatus | null) ?? "owner_occupied",
      ownerName: (u.owner_name as string | null) ?? null,
      ownerEmail: (u.owner_email as string | null) ?? null,
      ownerPhone: (u.owner_phone as string | null) ?? null,
      residents: residentsByUnit.get(u.id as string) ?? [],
      activeAccountsCount: activeCountByUnit.get(u.id as string) ?? 0,
    };
  });

  const maxUnits = typeof maxUnitsRes.data === "number" ? maxUnitsRes.data : 30;

  return (
    <UnitsWorkspace
      condoSlug={condoSlug}
      units={formattedUnits}
      blocks={blocks}
      maxUnits={maxUnits}
      isWritable={ctx.isWritable}
    />
  );
}
