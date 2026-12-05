"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireSuperadmin } from "@/modules/tenancy/context";
import {
  createCondominiumSchema,
  updateCondominiumStatusSchema,
} from "@/modules/tenancy/schemas";
import { generateInviteToken, generateJoinCode } from "@/modules/tenancy/invitations";
import { recordAuditLog } from "@/modules/tenancy/audit";
import { slugify } from "@/lib/utils";
import { getPublicEnv } from "@/lib/env";

export interface SuperadminActionState {
  error?: string;
  success?: string;
  inviteLink?: string;
}

export async function createCondominiumAction(
  _prevState: SuperadminActionState,
  formData: FormData
): Promise<SuperadminActionState> {
  const { supabase, user } = await requireSuperadmin();

  const parsed = createCondominiumSchema.safeParse({
    name: formData.get("name"),
    cnpj: formData.get("cnpj"),
    planId: formData.get("planId"),
    status: formData.get("status") || "trial",
    maxUnitsOverride: formData.get("maxUnitsOverride")?.toString() ?? "",
    initialSindicoEmail: formData.get("initialSindicoEmail")?.toString() ?? "",
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados do condomínio." };
  }

  const baseSlug = slugify(parsed.data.name) || "condominio";
  const joinCode = generateJoinCode(parsed.data.name);
  const slug = `${baseSlug}-${joinCode.slice(-4).toLowerCase()}`;

  const { data: condo, error } = await supabase
    .from("condominiums")
    .insert({
      name: parsed.data.name,
      cnpj: parsed.data.cnpj || null,
      plan_id: parsed.data.planId,
      slug,
      join_code: joinCode,
      status: parsed.data.status,
      max_units_override: parsed.data.maxUnitsOverride,
    })
    .select("id, name, slug, join_code")
    .single();

  if (error || !condo) {
    return { error: error?.message ?? "Não foi possível criar o condomínio." };
  }

  await recordAuditLog({
    condominiumId: condo.id,
    actorId: user.id,
    action: "condominium.created",
    entityType: "condominium",
    entityId: condo.id,
    metadata: {
      name: condo.name,
      status: parsed.data.status,
      plan_id: parsed.data.planId,
      max_units_override: parsed.data.maxUnitsOverride,
    },
  });

  let inviteLink: string | undefined;
  const assignSelfAsSindico = formData.get("assignSelfAsSindico") === "on";
  const adminClient = createSupabaseAdminClient();

  if (assignSelfAsSindico) {
    await adminClient.from("condominium_memberships").upsert(
      {
        condominium_id: condo.id,
        user_id: user.id,
        role: "sindico",
        status: "active",
      },
      { onConflict: "condominium_id,user_id,role" }
    );
  }

  if (parsed.data.initialSindicoEmail) {
    const targetEmail = parsed.data.initialSindicoEmail.toLowerCase();
    const { data: existingProfile } = await adminClient
      .from("profiles")
      .select("id")
      .ilike("email", targetEmail)
      .maybeSingle();

    if (existingProfile?.id) {
      await adminClient.from("condominium_memberships").upsert(
        {
          condominium_id: condo.id,
          user_id: existingProfile.id,
          role: "sindico",
          status: "active",
        },
        { onConflict: "condominium_id,user_id,role" }
      );

      await recordAuditLog({
        condominiumId: condo.id,
        actorId: user.id,
        action: "condominium_membership.sindico_assigned",
        entityType: "condominium_membership",
        metadata: { target_user_id: existingProfile.id, email: targetEmail },
      });
    } else {
      const { rawToken, tokenHash } = generateInviteToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const { data: invite } = await supabase
        .from("invitations")
        .insert({
          condominium_id: condo.id,
          email: targetEmail,
          role: "sindico",
          token_hash: tokenHash,
          expires_at: expiresAt,
          created_by: user.id,
        })
        .select("id")
        .single();

      if (invite) {
        const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
        inviteLink = `${appUrl}/invite/${rawToken}`;

        await recordAuditLog({
          condominiumId: condo.id,
          actorId: user.id,
          action: "invitation.created",
          entityType: "invitation",
          entityId: invite.id,
          metadata: { email: targetEmail, role: "sindico" },
        });
      }
    }
  }

  revalidatePath("/admin");
  revalidatePath("/select-context");

  return {
    success: `Condomínio "${condo.name}" criado (código de entrada: ${condo.join_code}).`,
    inviteLink,
  };
}

export async function assignSelfAsSindicoAction(formData: FormData): Promise<void> {
  const { user } = await requireSuperadmin();
  const condominiumId = formData.get("condominiumId")?.toString();
  if (!condominiumId) return;

  const adminClient = createSupabaseAdminClient();
  await adminClient.from("condominium_memberships").upsert(
    {
      condominium_id: condominiumId,
      user_id: user.id,
      role: "sindico",
      status: "active",
    },
    { onConflict: "condominium_id,user_id,role" }
  );

  await recordAuditLog({
    condominiumId,
    actorId: user.id,
    action: "condominium_membership.sindico_assigned",
    entityType: "condominium_membership",
    metadata: { target_user_id: user.id, self_assigned: true },
  });

  revalidatePath("/select-context");
  revalidatePath("/admin");
}

export async function updateCondominiumStatusAction(formData: FormData): Promise<void> {
  const { supabase, user } = await requireSuperadmin();

  const parsed = updateCondominiumStatusSchema.safeParse({
    condominiumId: formData.get("condominiumId"),
    status: formData.get("status"),
    planId: formData.get("planId") || undefined,
    maxUnitsOverride: formData.get("maxUnitsOverride")?.toString(),
  });

  if (!parsed.success) return;

  const updatePayload: Record<string, unknown> = {
    status: parsed.data.status,
  };
  if (parsed.data.planId) updatePayload.plan_id = parsed.data.planId;
  if (formData.has("maxUnitsOverride")) {
    updatePayload.max_units_override = parsed.data.maxUnitsOverride;
  }

  await supabase
    .from("condominiums")
    .update(updatePayload)
    .eq("id", parsed.data.condominiumId);

  await recordAuditLog({
    condominiumId: parsed.data.condominiumId,
    actorId: user.id,
    action: "condominium.updated",
    entityType: "condominium",
    entityId: parsed.data.condominiumId,
    metadata: updatePayload,
  });

  revalidatePath("/admin");
}
