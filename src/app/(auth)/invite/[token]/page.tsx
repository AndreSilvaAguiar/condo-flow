import Link from "next/link";
import { Building2, CheckCircle2, AlertTriangle } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hashInviteToken, isInvitationExpired } from "@/modules/tenancy/invitations";
import { acceptInvitationAction } from "@/app/(auth)/actions";
import { ActivateInviteForm } from "@/app/(auth)/invite/[token]/activate-invite-form";
import { RELATIONSHIP_LABELS, ROLE_LABELS, type CondoRole, type UnitRelationship } from "@/types/domain";
import { AuthSplitLayout } from "@/components/layout/auth-split-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default async function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const tokenHash = hashInviteToken(token);
  const admin = createSupabaseAdminClient();

  const { data: invite } = await admin
    .from("invitations")
    .select(
      `
      id,
      email,
      role,
      relationship,
      expires_at,
      accepted_at,
      condominium:condominiums(name, status),
      unit:units(identifier, block:blocks(name))
    `
    )
    .eq("token_hash", tokenHash)
    .single();

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const condo = invite
    ? Array.isArray(invite.condominium)
      ? invite.condominium[0]
      : invite.condominium
    : null;
  const unit = invite
    ? Array.isArray(invite.unit)
      ? invite.unit[0]
      : invite.unit
    : null;
  const block = unit
    ? Array.isArray(unit.block)
      ? unit.block[0]
      : unit.block
    : null;

  const isInvalid = !invite || !condo;
  const isUsed = Boolean(invite?.accepted_at);
  const expired = invite ? isInvitationExpired(invite.expires_at) : false;

  async function handleAccept() {
    "use server";
    await acceptInvitationAction(token);
  }

  return (
    <AuthSplitLayout
      eyebrow="Convite oficial do condomínio"
      headline="Ative seu acesso ao condomínio com segurança."
      subtitle="Confirme seu vínculo e comece a acompanhar comunicados, documentos, reservas e solicitações imediatamente."
    >
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/20">
            <Building2 className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">Convite de acesso</CardTitle>
          <CardDescription>Confirme os detalhes abaixo para vincular sua conta.</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {isInvalid || isUsed || expired ? (
            <div className="space-y-4 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">
                {isInvalid
                  ? "Este link de convite é inválido ou não existe."
                  : isUsed
                    ? "Este convite já foi aceito anteriormente."
                    : "Este convite expirou. Solicite um novo link ao síndico."}
              </p>
              <Link href="/login" className="block">
                <Button variant="outline" className="w-full">Ir para o login</Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-white/10 dark:bg-[#0F1623]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Condomínio</span>
                  <span className="text-right font-semibold text-slate-900 dark:text-slate-50">
                    {condo.name}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Papel</span>
                  <Badge>{ROLE_LABELS[invite.role as CondoRole] ?? invite.role}</Badge>
                </div>
                {unit && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Unidade</span>
                    <span className="text-right font-medium text-slate-900 dark:text-slate-100">
                      {block ? `${block.name} — ${unit.identifier}` : unit.identifier}
                    </span>
                  </div>
                )}
                {invite.relationship && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Vínculo</span>
                    <span className="text-right font-medium text-slate-900 dark:text-slate-100">
                      {RELATIONSHIP_LABELS[invite.relationship as UnitRelationship] ?? invite.relationship}
                    </span>
                  </div>
                )}
              </div>

              {user ? (
                <form action={handleAccept} className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Logado como <strong className="text-slate-700 dark:text-slate-200">{user.email}</strong>.
                  </p>
                  <Button type="submit" className="w-full">
                    <CheckCircle2 className="h-4 w-4" />
                    Aceitar convite e entrar
                  </Button>
                </form>
              ) : (
                <ActivateInviteForm token={token} invitedEmail={invite.email} />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </AuthSplitLayout>
  );
}
