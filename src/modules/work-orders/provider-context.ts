import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireAuthenticatedUser } from "@/modules/tenancy/context";
import type { CondoStatus } from "@/types/domain";
import type { WorkOrderCategory } from "@/modules/work-orders/workflow";

export interface ProviderCondoLink {
  providerId: string;
  condominiumId: string;
  condoSlug: string;
  condoName: string;
  condoStatus: CondoStatus;
  isWritable: boolean;
  companyName: string;
  specialty: WorkOrderCategory;
  phone: string | null;
  email: string | null;
}

const getRequestSupabaseClient = cache(async () => createSupabaseServerClient());

export const getUserActiveProviderLinks = cache(
  async (userId: string): Promise<ProviderCondoLink[]> => {
    const supabase = await getRequestSupabaseClient();
    const { data, error } = await supabase
      .from("service_providers")
      .select(
        `
        id,
        condominium_id,
        company_name,
        specialty,
        phone,
        email,
        condominium:condominiums (
          id,
          slug,
          name,
          status
        )
      `
      )
      .eq("user_id", userId)
      .eq("active", true);

    if (error || !data) return [];

    return data
      .map((row): ProviderCondoLink | null => {
        const condo = Array.isArray(row.condominium) ? row.condominium[0] : row.condominium;
        if (!condo) return null;

        const condoStatus = condo.status as CondoStatus;
        return {
          providerId: row.id as string,
          condominiumId: row.condominium_id as string,
          condoSlug: condo.slug as string,
          condoName: condo.name as string,
          condoStatus,
          isWritable: condoStatus === "trial" || condoStatus === "active",
          companyName: row.company_name as string,
          specialty: row.specialty as WorkOrderCategory,
          phone: (row.phone as string | null) ?? null,
          email: (row.email as string | null) ?? null,
        };
      })
      .filter((item): item is ProviderCondoLink => item !== null)
      .sort((a, b) => a.condoName.localeCompare(b.condoName, "pt-BR"));
  }
);

export const requireProviderUser = cache(async () => {
  const { supabase, user, profile } = await requireAuthenticatedUser();
  const providerLinks = await getUserActiveProviderLinks(user.id);

  if (providerLinks.length === 0) {
    redirect("/select-context");
  }

  return {
    supabase,
    user,
    profile,
    providerLinks,
  };
});
