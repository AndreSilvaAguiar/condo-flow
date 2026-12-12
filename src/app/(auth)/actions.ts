"use server";

import { redirect } from "next/navigation";
import { BRAND } from "@/config/brand";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  joinRequestSchema,
  loginSchema,
  signupSchema,
} from "@/modules/tenancy/schemas";
import { hashInviteToken, isInvitationExpired } from "@/modules/tenancy/invitations";
import { recordAuditLog } from "@/modules/tenancy/audit";
import { getUserActiveProviderLinks } from "@/modules/work-orders/provider-context";

export interface AuthActionState {
  error?: string;
  success?: string;
}

export async function loginAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return { error: "E-mail ou senha inválidos. Verifique suas credenciais." };
  }

  const nextPath = formData.get("next");
  if (typeof nextPath === "string" && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    redirect(nextPath);
  }

  if (data.user) {
    const [profileRes, membershipsRes, providerLinks] = await Promise.all([
      supabase.from("profiles").select("is_superadmin").eq("id", data.user.id).maybeSingle(),
      supabase
        .from("condominium_memberships")
        .select("id", { count: "exact", head: true })
        .eq("user_id", data.user.id)
        .eq("status", "active"),
      getUserActiveProviderLinks(data.user.id),
    ]);

    const isSuperadmin = Boolean(profileRes.data?.is_superadmin);
    const hasCondoMemberships = (membershipsRes.count ?? 0) > 0;

    if (!isSuperadmin && !hasCondoMemberships && providerLinks.length > 0) {
      redirect("/provider");
    }
  }

  redirect("/select-context");
}

export async function signupAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = signupSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    email: formData.get("email"),
    password: formData.get("password"),
    acceptTerms: formData.get("acceptTerms"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os campos preenchidos." };
  }

  const supabase = await createSupabaseServerClient();
  const nowIso = new Date().toISOString();

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        full_name: parsed.data.fullName,
        phone: parsed.data.phone || null,
        terms_accepted_at: nowIso,
        terms_version: BRAND.termsVersion,
      },
    },
  });

  if (error) {
    return { error: error.message || "Não foi possível criar a conta." };
  }

  const nextPath = formData.get("next");

  if (!data.session) {
    return {
      success:
        "Conta criada! Confirme seu e-mail para ativar o acesso e depois faça login.",
    };
  }

  if (typeof nextPath === "string" && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
    redirect(nextPath);
  }

  redirect("/select-context");
}

export async function logoutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function lookupCondoByJoinCodeAction(joinCodeRaw: string) {
  const joinCode = joinCodeRaw.trim().toUpperCase();
  if (joinCode.length < 4) {
    return { error: "Informe um código de condomínio válido." };
  }

  const admin = createSupabaseAdminClient();
  const { data: condo, error } = await admin
    .from("condominiums")
    .select("id, name, status, slug")
    .eq("join_code", joinCode)
    .single();

  if (error || !condo) {
    return { error: "Código de condomínio não encontrado. Confira com seu síndico." };
  }

  if (condo.status === "suspended") {
    return { error: "Este condomínio está temporariamente suspenso para novos cadastros." };
  }

  const { data: units } = await admin
    .from("units")
    .select("id, identifier, floor, block:blocks (id, name)")
    .eq("condominium_id", condo.id)
    .eq("active", true)
    .order("identifier", { ascending: true });

  const formattedUnits = (units ?? []).map((u) => {
    const blockObj = Array.isArray(u.block) ? u.block[0] : u.block;
    return {
      id: u.id as string,
      label: blockObj ? `${blockObj.name} — ${u.identifier}` : String(u.identifier),
    };
  });

  return {
    condo: { id: condo.id as string, name: condo.name as string },
    units: formattedUnits,
  };
}

export async function submitJoinRequestAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent("/join")}`);
  }

  const parsed = joinRequestSchema.safeParse({
    joinCode: formData.get("joinCode"),
    unitId: formData.get("unitId"),
    relationship: formData.get("relationship"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados informados." };
  }

  const admin = createSupabaseAdminClient();
  const { data: condo } = await admin
    .from("condominiums")
    .select("id, name, status")
    .eq("join_code", parsed.data.joinCode.toUpperCase())
    .single();

  if (!condo || condo.status === "suspended") {
    return { error: "Condomínio inválido ou suspenso." };
  }

  const { data: unit } = await admin
    .from("units")
    .select("id, condominium_id")
    .eq("id", parsed.data.unitId)
    .eq("condominium_id", condo.id)
    .eq("active", true)
    .single();

  if (!unit) {
    return { error: "A unidade selecionada não pertence a este condomínio." };
  }

  const { error: insertError } = await admin.from("unit_memberships").insert({
    condominium_id: condo.id,
    unit_id: unit.id,
    user_id: user.id,
    relationship: parsed.data.relationship,
    status: "pending",
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return { error: "Você já possui um vínculo ativo ou pendente para esta unidade." };
    }
    return { error: "Não foi possível registrar sua solicitação. Tente novamente." };
  }

  await recordAuditLog({
    condominiumId: condo.id,
    actorId: user.id,
    action: "unit_membership.requested",
    entityType: "unit_membership",
    metadata: { unit_id: unit.id, relationship: parsed.data.relationship },
  });

  redirect("/select-context?requested=1");
}

export async function acceptInvitationAction(rawToken: string): Promise<AuthActionState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/invite/${rawToken}`)}`);
  }

  const tokenHash = hashInviteToken(rawToken);
  const admin = createSupabaseAdminClient();

  const { data: invite } = await admin
    .from("invitations")
    .select("*, condominium:condominiums(id, slug, status)")
    .eq("token_hash", tokenHash)
    .single();

  if (!invite) {
    return { error: "Convite inválido ou não encontrado." };
  }

  if (invite.accepted_at) {
    return { error: "Este convite já foi utilizado." };
  }

  if (isInvitationExpired(invite.expires_at)) {
    return { error: "Este convite expirou. Peça um novo convite ao síndico." };
  }

  const condo = Array.isArray(invite.condominium) ? invite.condominium[0] : invite.condominium;
  if (!condo || condo.status === "suspended") {
    return { error: "Este condomínio está temporariamente suspenso." };
  }

  // Ativa papel no condomínio
  const { error: cmError } = await admin
    .from("condominium_memberships")
    .upsert(
      {
        condominium_id: invite.condominium_id,
        user_id: user.id,
        role: invite.role,
        status: "active",
      },
      { onConflict: "condominium_id,user_id,role" }
    );

  if (cmError) {
    return { error: "Erro ao ativar seu vínculo no condomínio." };
  }

  // Se o convite estiver associado a uma unidade, ativa o vínculo da unidade automaticamente
  if (invite.unit_id && invite.relationship) {
    await admin.from("unit_memberships").insert({
      condominium_id: invite.condominium_id,
      unit_id: invite.unit_id,
      user_id: user.id,
      relationship: invite.relationship,
      status: "active",
      approved_by: invite.created_by,
      approved_at: new Date().toISOString(),
    });
  }

  await admin
    .from("invitations")
    .update({
      accepted_at: new Date().toISOString(),
      accepted_by: user.id,
    })
    .eq("id", invite.id);

  await recordAuditLog({
    condominiumId: invite.condominium_id,
    actorId: user.id,
    action: "invitation.accepted",
    entityType: "invitation",
    entityId: invite.id,
    metadata: { role: invite.role, unit_id: invite.unit_id, relationship: invite.relationship },
  });

  redirect(`/c/${condo.slug}/dashboard`);
}

export async function activateInvitationWithNewAccountAction(
  rawToken: string,
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const tokenHash = hashInviteToken(rawToken);
  const admin = createSupabaseAdminClient();

  const { data: invite } = await admin
    .from("invitations")
    .select("*, condominium:condominiums(id, slug, status)")
    .eq("token_hash", tokenHash)
    .single();

  if (!invite) return { error: "Convite inválido ou não encontrado." };
  if (invite.accepted_at) return { error: "Este convite já foi utilizado." };
  if (isInvitationExpired(invite.expires_at)) {
    return { error: "Este convite expirou. Peça um novo convite ao síndico." };
  }

  const condo = Array.isArray(invite.condominium) ? invite.condominium[0] : invite.condominium;
  if (!condo || condo.status === "suspended") {
    return { error: "Este condomínio está temporariamente suspenso." };
  }

  const parsed = signupSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone"),
    email: invite.email,
    password: formData.get("password"),
    acceptTerms: formData.get("acceptTerms"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Verifique os dados preenchidos." };
  }

  const normalizedEmail = invite.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();

  // Verifica se já existe conta para este e-mail
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .ilike("email", normalizedEmail)
    .maybeSingle();

  if (existingProfile) {
    return {
      error:
        "Já existe uma conta cadastrada com este e-mail. Clique em \"Já tenho conta — Entrar\" para aceitar o convite.",
    };
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: normalizedEmail,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: {
      full_name: parsed.data.fullName,
      phone: parsed.data.phone || null,
      terms_accepted_at: nowIso,
      terms_version: BRAND.termsVersion,
    },
  });

  if (createErr || !created.user) {
    return { error: createErr?.message || "Não foi possível criar sua conta." };
  }

  const userId = created.user.id;

  const { error: cmError } = await admin.from("condominium_memberships").upsert(
    {
      condominium_id: invite.condominium_id,
      user_id: userId,
      role: invite.role,
      status: "active",
    },
    { onConflict: "condominium_id,user_id,role" }
  );

  if (cmError) {
    return { error: "Conta criada, mas houve erro ao ativar seu papel no condomínio." };
  }

  if (invite.unit_id && invite.relationship) {
    await admin.from("unit_memberships").insert({
      condominium_id: invite.condominium_id,
      unit_id: invite.unit_id,
      user_id: userId,
      relationship: invite.relationship,
      status: "active",
      approved_by: invite.created_by,
      approved_at: nowIso,
    });
  }

  await admin
    .from("invitations")
    .update({
      accepted_at: nowIso,
      accepted_by: userId,
    })
    .eq("id", invite.id);

  await recordAuditLog({
    condominiumId: invite.condominium_id,
    actorId: userId,
    action: "invitation.accepted",
    entityType: "invitation",
    entityId: invite.id,
    metadata: {
      role: invite.role,
      unit_id: invite.unit_id,
      relationship: invite.relationship,
      via: "invite_direct_activation",
    },
  });

  const supabase = await createSupabaseServerClient();
  await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password: parsed.data.password,
  });

  redirect(`/c/${condo.slug}/dashboard`);
}
