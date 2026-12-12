import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type {
  CondoMembershipWithCondo,
  CondoRole,
  Condominium,
  MembershipStatus,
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

const PROFILE_COLUMNS =
  "id, email, full_name, phone, avatar_url, is_superadmin, terms_accepted_at, terms_version, created_at";

const CONDOMINIUM_COLUMNS =
  "id, organization_id, plan_id, slug, name, cnpj, join_code, status, max_units_override, created_at";

const UNIT_MEMBERSHIP_COLUMNS =
  "id, condominium_id, unit_id, user_id, relationship, status, approved_by, approved_at, rejection_reason, created_at";

const ROLE_PRIORITY: Record<CondoRole, number> = {
  sindico: 1,
  subsindico: 2,
  zelador: 3,
  morador: 4,
};

export function pickPrimaryRole(roles: CondoRole[]): CondoRole {
  return [...roles].sort((a, b) => ROLE_PRIORITY[a] - ROLE_PRIORITY[b])[0] ?? "morador";
}

const getRequestSupabaseClient = cache(async () => createSupabaseServerClient());

const getAuthenticatedSession = cache(async () => {
  const supabase = await getRequestSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return { supabase, user };
});

export const requireAuthenticatedUser = cache(async () => {
  const { supabase, user } = await getAuthenticatedSession();

  const { data: profile } = await supabase
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", user.id)
    .single<Profile>();

  if (!profile) {
    redirect("/login");
  }

  return { supabase, user, profile };
});

export const requireSuperadmin = cache(async () => {
  const ctx = await requireAuthenticatedUser();
  if (!ctx.profile.is_superadmin) {
    redirect("/select-context");
  }
  return ctx;
});

export const getUserActiveCondoMemberships = cache(
  async (userId: string): Promise<CondoMembershipWithCondo[]> => {
    const supabase = await getRequestSupabaseClient();
    const { data, error } = await supabase
      .from("condominium_memberships")
      .select(
        `
        id,
        condominium_id,
        user_id,
        role,
        status,
        condominium:condominiums (${CONDOMINIUM_COLUMNS})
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
          status: row.status as MembershipStatus,
          condominium: condo as Condominium,
        };
      })
      .filter((item): item is CondoMembershipWithCondo => item !== null);
  }
);

export const requireCondoContext = cache(async (condoSlug: string): Promise<ActiveCondoContext> => {
  // Roundtrip 1: sessão autenticada (reutilizada em cache por toda a requisição)
  const { supabase, user } = await getAuthenticatedSession();

  // Roundtrip 2: perfil, condomínio alvo, vínculos de papel e unidades em paralelo
  const [authCtx, condoRes, membershipsRes, unitMembershipsRes] = await Promise.all([
    requireAuthenticatedUser(),
    supabase
      .from("condominiums")
      .select(CONDOMINIUM_COLUMNS)
      .eq("slug", condoSlug)
      .maybeSingle<Condominium>(),
    supabase
      .from("condominium_memberships")
      .select("id, condominium_id, user_id, role, status")
      .eq("user_id", user.id)
      .eq("status", "active"),
    supabase
      .from("unit_memberships")
      .select(
        `
        ${UNIT_MEMBERSHIP_COLUMNS},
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
      .eq("user_id", user.id)
      .eq("status", "active"),
  ]);

  const { profile } = authCtx;
  const condominium = condoRes.data;

  if (!condominium) {
    redirect("/select-context");
  }

  const matchingMemberships: CondoMembershipWithCondo[] = (membershipsRes.data ?? [])
    .filter((m) => m.condominium_id === condominium.id)
    .map((m) => ({
      id: m.id as string,
      condominium_id: m.condominium_id as string,
      user_id: m.user_id as string,
      role: m.role as CondoRole,
      status: m.status as MembershipStatus,
      condominium,
    }));

  if (matchingMemberships.length === 0) {
    // Superadmin pode inspecionar qualquer condomínio em modo suporte
    if (profile.is_superadmin) {
      return {
        user: { id: user.id, email: user.email ?? null },
        profile,
        condominium,
        roles: ["sindico"],
        primaryRole: "sindico",
        isAdmin: true,
        isStaff: true,
        isWritable: true,
        allCondoMemberships: [],
        userUnits: [],
      };
    }
    redirect("/select-context");
  }

  const roles = matchingMemberships.map((m) => m.role);
  const primaryRole = profile.is_superadmin
    ? "sindico"
    : pickPrimaryRole(roles);
  const isAdmin =
    profile.is_superadmin || roles.includes("sindico") || roles.includes("subsindico");
  const isStaff = isAdmin || roles.includes("zelador");
  const isWritable =
    profile.is_superadmin || condominium.status === "trial" || condominium.status === "active";

  const userUnits: Array<UnitMembershipRecord & { unit: UnitRecord }> = [];
  for (const row of unitMembershipsRes.data ?? []) {
    if (row.condominium_id !== condominium.id) continue;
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
    allCondoMemberships: matchingMemberships,
    userUnits,
  };
});
