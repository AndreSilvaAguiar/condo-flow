import Link from "next/link";
import { AlertTriangle, Building2, Wrench } from "lucide-react";
import { BRAND } from "@/config/brand";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hashInviteToken, isInvitationExpired } from "@/modules/tenancy/invitations";
import {
  WORK_ORDER_CATEGORY_LABELS,
  type WorkOrderCategory,
} from "@/modules/work-orders/workflow";
import {
  ActivateProviderForm,
  type ProviderInviteFormMode,
} from "@/app/provider-invite/[token]/activate-provider-form";
import { AuthSplitLayout } from "@/components/layout/auth-split-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function ProviderInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const tokenHash = hashInviteToken(token);
  const admin = createSupabaseAdminClient();

  const { data: invite } = await admin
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
      provider:service_providers(id, company_name, contact_name, specialty, active, user_id)
    `
    )
    .eq("token_hash", tokenHash)
    .maybeSingle();

  const condo = invite
    ? Array.isArray(invite.condominium)
      ? invite.condominium[0]
      : invite.condominium
    : null;
  const provider = invite
    ? Array.isArray(invite.provider)
      ? invite.provider[0]
      : invite.provider
    : null;

  const isInvalid = !invite || !condo || !provider;
  const isUsed = Boolean(invite?.accepted_at);
  const expired = invite ? isInvitationExpired(invite.expires_at) : false;
  const isCondoSuspended = condo?.status === "suspended";
  const isProviderInactive = provider ? !provider.active : false;

  const inviteEmail = invite ? String(invite.email ?? "").trim().toLowerCase() : "";

  let mode: ProviderInviteFormMode = "create_account";
  let signedInEmail: string | null = null;
  let extraCondosCount = 0;

  if (!isInvalid && !isUsed && !expired && !isCondoSuspended && !isProviderInactive) {
    const supabase = await createSupabaseServerClient();
    const [{ data: userData }, { data: existingProfile }, { data: matchingRows }] =
      await Promise.all([
        supabase.auth.getUser(),
        admin
          .from("profiles")
          .select("id, email")
          .ilike("email", inviteEmail)
          .maybeSingle(),
        admin
          .from("service_providers")
          .select("id, condominium_id, email")
          .eq("active", true)
          .is("user_id", null)
          .ilike("email", `%${inviteEmail}%`),
      ]);

    const currentUser = userData.user;
    signedInEmail = currentUser?.email ?? null;

    if (currentUser) {
      const normalizedCurrent = (currentUser.email ?? "").trim().toLowerCase();
      mode = normalizedCurrent === inviteEmail ? "signed_in_match" : "signed_in_mismatch";
    } else if (existingProfile) {
      mode = "existing_account";
    } else {
      mode = "create_account";
    }

    const otherCondoIds = new Set<string>();
    for (const row of matchingRows ?? []) {
      const rowEmail = String(row.email ?? "").trim().toLowerCase();
      if (rowEmail === inviteEmail && row.condominium_id !== invite.condominium_id) {
        otherCondoIds.add(row.condominium_id as string);
      }
    }
    extraCondosCount = otherCondoIds.size;
  }

  const specialtyLabel = provider
    ? WORK_ORDER_CATEGORY_LABELS[provider.specialty as WorkOrderCategory] ?? provider.specialty
    : "";

  return (
    <AuthSplitLayout
      eyebrow="Portal do Prestador"
      headline="Gerencie orçamentos e ordens de serviço pelo celular."
      subtitle="Receba solicitações dos condomínios vinculados, envie propostas em minutos e registre fotos de antes e depois sem burocracia."
    >
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/20">
            <Wrench className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Portal do Prestador {BRAND.name}</CardTitle>
          <CardDescription>
            Ative seu acesso para enviar orçamentos, acompanhar e finalizar Ordens de Serviço pelo
            celular.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {isInvalid || isUsed || expired || isCondoSuspended || isProviderInactive ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {isInvalid
                  ? "Este link de convite é inválido ou não existe."
                  : isUsed
                    ? "Este convite já foi aceito anteriormente. Faça login para acessar o portal."
                    : expired
                      ? "Este convite expirou. Solicite um novo link de ativação ao síndico."
                      : isCondoSuspended
                        ? "Este condomínio está temporariamente suspenso."
                        : "Este cadastro de prestador está inativo. Contate o síndico."}
              </p>
              <Link href="/login" className="block">
                <Button variant="outline" className="w-full">
                  Ir para o login
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-white/10 dark:bg-[#0F1623]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                    <Building2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                    Condomínio
                  </span>
                  <span className="text-right font-semibold text-slate-900 dark:text-slate-50">
                    {condo.name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Empresa / Prestador</span>
                  <span className="text-right font-medium text-slate-900 dark:text-slate-100">
                    {provider.company_name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Especialidade</span>
                  <Badge variant="secondary">{specialtyLabel}</Badge>
                </div>
              </div>

              {extraCondosCount > 0 && (
                <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-900 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
                  Ao ativar este convite, sua conta também será vinculada automaticamente a{" "}
                  <strong>
                    +{extraCondosCount}{" "}
                    {extraCondosCount === 1 ? "outro condomínio" : "outros condomínios"}
                  </strong>{" "}
                  onde o e-mail <strong>{inviteEmail}</strong> está cadastrado.
                </div>
              )}

              <ActivateProviderForm
                token={token}
                inviteEmail={inviteEmail}
                defaultFullName={provider.contact_name || provider.company_name || ""}
                mode={mode}
                signedInEmail={signedInEmail}
              />
            </>
          )}
        </CardContent>
      </Card>
    </AuthSplitLayout>
  );
}
