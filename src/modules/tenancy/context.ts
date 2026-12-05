import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  CondoMembershipWithCondo,
  CondoRole,
  Condominium,
  Profile,
  UnitMembershipRecord,
  UnitRecord,
} from "@/types/domain";

export interface ActiveCondoContext {
  user: { id: string; email: string | null };
  profile: Profile;
  condominium: Condominium;
  roles: CondoRole[];
  primaryRole: CondoRole;
  isAdmin: boolean;
  isStaff: boolean;
  isWritable: boolean;
  allCondoMemberships: CondoMembershipWithCondo[];
  userUnits: Array<UnitMembershipRecord & { unit: UnitRecord }>;
}

const ROLE_PRIORITY: Record<CondoRole, number> = {
  sindico: 1,
  subsindico: 2,
  zelador: 3,
  morador: 4,
};

export function pickPrimaryRole(roles: CondoRole[]): CondoRole {
  return [...roles].sort((a, b) => ROLE_PRIORITY[a] - ROLE_PRIORITY[b])[0] ?? "morador";
}

export async function requireAuthenticatedUser() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Profile>();

  if (!profile) {
    redirect("/login");
  }

  return { supabase, user, profile };
}

export async function requireSuperadmin() {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.profile.is_superadmin) {
    redirect("/select-context");
  }
  return ctx;
}

export async function getUserActiveCondoMemberships(userId: string): Promise<CondoMembershipWithCondo[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("condominium_memberships")
    .select(
      `
      id,
      condominium_id,
      user_id,
      role,
      status,
      condominium:condominiums (*)
    `
    )
    .eq("user_id", userId)
    .eq("status", "active");

  if (error || !data) return [];

  return data
    .map((row) => {
      const condo = Array.isArray(row.condominium) ? row.condominium[0] : row.condominium;
      if (!condo) return null;
      return {
        id: row.id as string,
        condominium_id: row.condominium_id as string,
        user_id: row.user_id as string,
        role: row.role as CondoRole,
        status: row.status,
        condominium: condo as Condominium,
      };
    })
    .filter((item): item is CondoMembershipWithCondo => item !== null);
}

export async function requireCondoContext(condoSlug: string): Promise<ActiveCondoContext> {
  const { supabase, user, profile } = await requireAuthenticatedUser();
  const memberships = await getUserActiveCondoMemberships(user.id);

  const matching = memberships.filter((m) => m.condominium.slug === condoSlug);

  if (matching.length === 0) {
    // Superadmin pode inspecionar qualquer condomínio em modo suporte
    if (profile.is_superadmin) {
      const { data: condo } = await supabase
        .from("condominiums")
        .select("*")
        .eq("slug", condoSlug)
        .single<Condominium>();

      if (condo) {
        return {
          user: { id: user.id, email: user.email ?? null },
          profile,
          condominium: condo,
          roles: ["sindico"],
          primaryRole: "sindico",
          isAdmin: true,
          isStaff: true,
          isWritable: true,
          allCondoMemberships: memberships,
          userUnits: [],
        };
      }
    }
    redirect("/select-context");
  }

  const condominium = matching[0]!.condominium;
  const roles = matching.map((m) => m.role);
  const primaryRole = pickPrimaryRole(roles);
  const isAdmin = roles.includes("sindico") || roles.includes("subsindico");
  const isStaff = isAdmin || roles.includes("zelador");
  const isWritable = condominium.status === "trial" || condominium.status === "active";

  const { data: unitRows } = await supabase
    .from("unit_memberships")
    .select(
      `
      *,
      unit:units (
        id,
        condominium_id,
        block_id,
        identifier,
        floor,
        active,
        block:blocks (id, name)
      )
    `
    )
    .eq("condominium_id", condominium.id)
    .eq("user_id", user.id)
    .eq("status", "active");

  const userUnits: Array<UnitMembershipRecord & { unit: UnitRecord }> = [];
  for (const row of unitRows ?? []) {
    const unitObj = Array.isArray(row.unit) ? row.unit[0] : row.unit;
    if (!unitObj) continue;
    const blockObj = Array.isArray(unitObj.block) ? unitObj.block[0] : unitObj.block;
    userUnits.push({
      ...(row as unknown as UnitMembershipRecord),
      unit: {
        ...(unitObj as unknown as UnitRecord),
        block: blockObj ?? null,
      },
    });
  }

  return {
    user: { id: user.id, email: user.email ?? null },
    profile,
    condominium,
    roles,
    primaryRole,
    isAdmin,
    isStaff,
    isWritable,
    allCondoMemberships: memberships,
    userUnits,
  };
}
