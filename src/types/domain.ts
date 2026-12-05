export type CondoStatus = "trial" | "active" | "suspended";
export type CondoRole = "sindico" | "subsindico" | "zelador" | "morador";
export type MembershipStatus = "pending" | "active" | "rejected" | "revoked";
export type UnitRelationship = "proprietario" | "inquilino" | "dependente";
export type OccupancyStatus = "owner_occupied" | "rented" | "vacant";
export type UnitResidentRole = "inquilino" | "familiar" | "dependente" | "morador";

export interface UnitResidentRecord {
  id: string;
  condominium_id: string;
  unit_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  relationship: UnitResidentRole;
  is_responsible: boolean;
  created_at: string;
}

export interface Profile {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  is_superadmin: boolean;
  terms_accepted_at: string | null;
  terms_version: string | null;
  created_at: string;
}

export interface Plan {
  id: string;
  code: string;
  name: string;
  max_units: number;
  max_storage_mb: number;
  active: boolean;
}

export interface Condominium {
  id: string;
  organization_id: string | null;
  plan_id: string;
  slug: string;
  name: string;
  cnpj: string | null;
  join_code: string;
  status: CondoStatus;
  max_units_override: number | null;
  created_at: string;
}

export interface CondoMembershipWithCondo {
  id: string;
  condominium_id: string;
  user_id: string;
  role: CondoRole;
  status: MembershipStatus;
  condominium: Condominium;
}

export interface UnitRecord {
  id: string;
  condominium_id: string;
  block_id: string | null;
  identifier: string;
  floor: string | null;
  active: boolean;
  occupancy_status?: OccupancyStatus;
  owner_name?: string | null;
  owner_email?: string | null;
  owner_phone?: string | null;
  resident_name?: string | null;
  resident_email?: string | null;
  resident_phone?: string | null;
  block?: { id: string; name: string } | null;
}

export interface UnitMembershipRecord {
  id: string;
  condominium_id: string;
  unit_id: string;
  user_id: string;
  relationship: UnitRelationship;
  status: MembershipStatus;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export const ROLE_LABELS: Record<CondoRole, string> = {
  sindico: "Síndico",
  subsindico: "Subsíndico",
  zelador: "Zelador",
  morador: "Morador",
};

export const RELATIONSHIP_LABELS: Record<UnitRelationship, string> = {
  proprietario: "Proprietário",
  inquilino: "Inquilino",
  dependente: "Dependente",
};

export const CONDO_STATUS_LABELS: Record<CondoStatus, string> = {
  trial: "Trial",
  active: "Ativo",
  suspended: "Suspenso",
};

export const OCCUPANCY_STATUS_LABELS: Record<OccupancyStatus, string> = {
  owner_occupied: "Proprietário reside",
  rented: "Alugado (inquilino)",
  vacant: "Vago / Desocupado",
};

export const UNIT_RESIDENT_ROLE_LABELS: Record<UnitResidentRole, string> = {
  inquilino: "Inquilino",
  familiar: "Familiar / Cônjuge",
  dependente: "Dependente",
  morador: "Morador",
};
