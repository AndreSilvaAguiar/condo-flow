"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { BRAND } from "@/config/brand";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashInviteToken, isInvitationExpired } from "@/modules/tenancy/invitations";
import { recordAuditLog } from "@/modules/tenancy/audit";

export interface ActivateProviderInviteState {
  error?: string;
  success?: string;
  requiresLogin?: boolean;
}

const createProviderAccountSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Informe seu nome completo (mínimo 2 caracteres).")
      .max(120, "Nome muito longo."),
    password: z
      .string()
      .min(8, "A senha deve ter pelo menos 8 caracteres.")
      .max(128, "Senha muito longa."),
    confirmPassword: z.string(),
    acceptTerms: z.boolean().refine((v) => v === true, {
      message: "Você precisa aceitar os Termos de Uso e a Política de Privacidade (LGPD).",
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "A confirmação de senha não confere.",
    path: ["confirmPassword"],
  });

export async function activateProviderInviteAction(
  token: string,
  _prev: ActivateProviderInviteState,
  formData: FormData
): Promise<ActivateProviderInviteState> {
  const rawToken = token.trim();
  if (!rawToken) {
    return { error: "Link de convite inválido." };
  }

  const tokenHash = hashInviteToken(rawToken);
  const admin = createSupabaseAdminClient();

  const { data: invite, error: inviteErr } = await admin
    .from("provider_invitations")
    .select(
      `
      id,
      condominium_id,
      provider_id,
      email,
      expires_at,
      accepted_at,
      condominium:condominiums(id, name, status),
      provider:service_providers(id, company_name, phone, user_id, active)
    `
    )
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (inviteErr || !invite) {
    return { error: "Convite inválido ou não encontrado." };
  }

  if (invite.accepted_at) {
    return { error: "Este convite já foi utilizado anteriormente." };
  }

  if (isInvitationExpired(invite.expires_at)) {
    return { error: "Este convite expirou. Solicite um novo link ao síndico." };
  }

  const condo = Array.isArray(invite.condominium) ? invite.condominium[0] : invite.condominium;
  const invitedProvider = Array.isArray(invite.provider) ? invite.provider[0] : invite.provider;

  if (!condo || condo.status === "suspended") {
    return { error: "Este condomínio está temporariamente suspenso." };
  }

  if (!invitedProvider) {
    return { error: "Cadastro do prestador não encontrado para este convite." };
  }

  if (!invitedProvider.active) {
    return {
      error: "Este cadastro de prestador está inativo. Peça ao síndico para reativá-lo.",
    };
  }

  const inviteEmail = String(invite.email ?? "").trim().toLowerCase();
  if (!inviteEmail) {
    return { error: "Convite sem e-mail válido associado." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user: currentUser },
  } = await supabase.auth.getUser();

  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, email")
    .ilike("email", inviteEmail)
    .maybeSingle();

  let userId: string;

  if (currentUser) {
    const signedEmail = (currentUser.email ?? "").trim().toLowerCase();
    if (signedEmail !== inviteEmail) {
      return {
        error: `Você está logado como ${currentUser.email}. Saia desta conta para ativar o convite enviado para ${inviteEmail}.`,
      };
    }
    userId = currentUser.id;
  } else if (existingProfile) {
    return {
      error:
        "Já existe uma conta CondoFlow cadastrada com este e-mail. Faça login com sua senha atual para vincular seu acesso ao Portal do Prestador.",
      requiresLogin: true,
    };
  } else {
    const acceptTermsRaw = formData.get("acceptTerms");
    const acceptTerms = acceptTermsRaw === "on" || acceptTermsRaw === "true";

    const parsed = createProviderAccountSchema.safeParse({
      fullName: formData.get("fullName")?.toString() ?? "",
      password: formData.get("password")?.toString() ?? "",
      confirmPassword: formData.get("confirmPassword")?.toString() ?? "",
      acceptTerms,
    });

    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." };
    }

    const nowIso = new Date().toISOString();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: inviteEmail,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: {
        full_name: parsed.data.fullName,
        phone: invitedProvider.phone || null,
        terms_accepted_at: nowIso,
        terms_version: BRAND.termsVersion,
      },
    });

    if (createErr || !created.user) {
      const msg = (createErr?.message ?? "").toLowerCase();
      if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
        return {
          error:
            "Já existe uma conta cadastrada com este e-mail. Faça login para vincular seu acesso.",
          requiresLogin: true,
        };
      }
      return {
        error: createErr?.message || "Não foi possível criar sua conta. Tente novamente.",
      };
    }

    userId = created.user.id;

    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: inviteEmail,
      password: parsed.data.password,
    });

    if (signInErr) {
      return {
        error:
          "Sua conta foi criada, mas não foi possível iniciar a sessão automaticamente. Faça login com seu e-mail e senha.",
        requiresLogin: true,
      };
    }
  }

  if (invitedProvider.user_id && invitedProvider.user_id !== userId) {
    return {
      error: "Este cadastro de prestador já está vinculado a outra conta.",
    };
  }

  // Condomínios onde este usuário já possui um vínculo de prestador (evita colisão no índice único)
  const { data: alreadyLinkedRows } = await admin
    .from("service_providers")
    .select("id, condominium_id")
    .eq("user_id", userId);

  const alreadyLinkedCondos = new Set<string>(
    (alreadyLinkedRows ?? []).map((r) => r.condominium_id as string)
  );

  const linkedProviderIds: string[] = [];
  const linkedCondoIds = new Set<string>();

  // 1) Vincula o prestador explicitamente convidado
  if (invitedProvider.user_id === userId) {
    linkedProviderIds.push(invitedProvider.id as string);
    linkedCondoIds.add(invite.condominium_id as string);
  } else if (!alreadyLinkedCondos.has(invite.condominium_id as string)) {
    const { error: linkInvitedErr } = await admin
      .from("service_providers")
      .update({ user_id: userId })
      .eq("id", invite.provider_id)
      .is("user_id", null);

    if (linkInvitedErr && linkInvitedErr.code !== "23505") {
      return { error: "Não foi possível vincular sua conta ao cadastro do prestador." };
    }

    alreadyLinkedCondos.add(invite.condominium_id as string);
    linkedProviderIds.push(invite.provider_id as string);
    linkedCondoIds.add(invite.condominium_id as string);
  }

  // 2) Auto-vinculação multi-condomínio: vincula TODOS os service_providers ativos sem user_id com o mesmo e-mail
  const { data: matchingUnlinked } = await admin
    .from("service_providers")
    .select("id, condominium_id, email")
    .eq("active", true)
    .is("user_id", null)
    .ilike("email", `%${inviteEmail}%`);

  for (const row of matchingUnlinked ?? []) {
    const rowEmail = String(row.email ?? "").trim().toLowerCase();
    if (rowEmail !== inviteEmail) continue;
    const cid = row.condominium_id as string;
    if (alreadyLinkedCondos.has(cid)) continue;

    const { error: autoLinkErr } = await admin
      .from("service_providers")
      .update({ user_id: userId })
      .eq("id", row.id)
      .is("user_id", null);

    if (!autoLinkErr) {
      alreadyLinkedCondos.add(cid);
      linkedProviderIds.push(row.id as string);
      linkedCondoIds.add(cid);
    }
  }

  // Marca o convite como aceito
  await admin
    .from("provider_invitations")
    .update({
      accepted_at: new Date().toISOString(),
      accepted_by: userId,
    })
    .eq("id", invite.id);

  await recordAuditLog({
    condominiumId: invite.condominium_id as string,
    actorId: userId,
    action: "service_provider.portal_activated",
    entityType: "service_provider",
    entityId: invite.provider_id as string,
    metadata: {
      invitation_id: invite.id,
      email: inviteEmail,
      linked_provider_ids: linkedProviderIds,
      linked_condos_count: linkedCondoIds.size,
    },
  });

  redirect("/provider");
}

export async function signOutAndReturnToProviderInviteAction(token: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect(`/provider-invite/${encodeURIComponent(token)}`);
}
