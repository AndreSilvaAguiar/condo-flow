import Link from "next/link";
import { Bell, CalendarDays, ClipboardList, FileText, Receipt, Users, Wrench } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireCondoContext } from "@/modules/tenancy/context";
import { RELATIONSHIP_LABELS, ROLE_LABELS } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";

export default async function CondoDashboardPage({
  params,
}: {
  params: Promise<{ condoSlug: string }>;
}) {
  const { condoSlug } = await params;
  const ctx = await requireCondoContext(condoSlug);
  const supabase = await createSupabaseServerClient();

  const [unitsCountRes, pendingReqRes, planRes] = await Promise.all([
    supabase
      .from("units")
      .select("id", { count: "exact", head: true })
      .eq("condominium_id", ctx.condominium.id)
      .eq("active", true),
    ctx.isAdmin
      ? supabase
          .from("unit_memberships")
          .select("id", { count: "exact", head: true })
          .eq("condominium_id", ctx.condominium.id)
          .eq("status", "pending")
      : Promise.resolve({ count: 0 }),
    supabase
      .from("plans")
      .select("name, max_units")
      .eq("id", ctx.condominium.plan_id)
      .single(),
  ]);

  const activeUnitsCount = unitsCountRes.count ?? 0;
  const pendingCount = pendingReqRes.count ?? 0;
  const maxUnits = ctx.condominium.max_units_override ?? planRes.data?.max_units ?? 0;
  const base = `/c/${ctx.condominium.slug}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Bem-vindo, {ctx.profile.full_name.split(" ")[0] || "Morador"}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {ctx.condominium.name} • Acesso como <strong>{ROLE_LABELS[ctx.primaryRole]}</strong>
          </p>
        </div>

        {ctx.isAdmin && (
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
            <span className="text-slate-500">Código p/ moradores:</span>
            <code className="font-mono font-semibold text-teal-800">{ctx.condominium.join_code}</code>
            <CopyButton value={ctx.condominium.join_code} label="Copiar" />
          </div>
        )}
      </div>

      {/* Cards de resumo para Síndico / Subsíndico */}
      {ctx.isAdmin && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Unidades cadastradas</CardDescription>
              <CardTitle className="text-2xl">
                {activeUnitsCount} <span className="text-sm font-normal text-slate-500">/ {maxUnits}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-500">Plano: {planRes.data?.name ?? "Padrão"}</p>
              <Link href={`${base}/units`} prefetch={false}>
                <Button size="sm" variant="outline">Gerir unidades</Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Solicitações pendentes</CardDescription>
              <CardTitle className="text-2xl">{pendingCount}</CardTitle>
            </CardHeader>
            <CardContent>
              <Link href={`${base}/residents?tab=pending`} prefetch={false}>
                <Button size="sm" variant={pendingCount > 0 ? "default" : "outline"}>
                  {pendingCount > 0 ? "Revisar aprovações" : "Ver acessos"}
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>Moradores & Inquilinos</CardDescription>
              <CardTitle className="text-base">Gestão e convites</CardTitle>
            </CardHeader>
            <CardContent>
              <Link href={`${base}/residents`} prefetch={false}>
                <Button size="sm" variant="secondary">
                  <Users className="h-4 w-4" />
                  Moradores & Acessos
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Unidades vinculadas ao usuário */}
      {ctx.userUnits.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Suas unidades neste condomínio</CardTitle>
            <CardDescription>
              Boletos e ocorrências são exibidos conforme o seu tipo de vínculo em cada unidade.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {ctx.userUnits.map((um) => (
              <div
                key={um.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
              >
                <span className="font-semibold text-slate-900">
                  {um.unit.block ? `${um.unit.block.name} — ${um.unit.identifier}` : um.unit.identifier}
                </span>
                <Badge variant="secondary">{RELATIONSHIP_LABELS[um.relationship]}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Atalhos dos Módulos do MVP */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
          Módulos do condomínio
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link href={`${base}/notices`} prefetch={false}>
            <Card className="h-full transition hover:border-teal-500">
              <CardHeader>
                <Bell className="mb-1 h-5 w-5 text-teal-700" />
                <CardTitle>Comunicação</CardTitle>
                <CardDescription>Mural de avisos com confirmação de leitura.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`${base}/documents`} prefetch={false}>
            <Card className="h-full transition hover:border-teal-500">
              <CardHeader>
                <FileText className="mb-1 h-5 w-5 text-teal-700" />
                <CardTitle>Documentos</CardTitle>
                <CardDescription>Regimento interno, convenção e atas oficiais.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`${base}/tickets`} prefetch={false}>
            <Card className="h-full transition hover:border-teal-500">
              <CardHeader>
                <Wrench className="mb-1 h-5 w-5 text-teal-700" />
                <CardTitle>Ocorrências</CardTitle>
                <CardDescription>Chamados com fotos, SLA e mural de manutenções.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          {ctx.isStaff && (
            <Link href={`${base}/work-orders`} prefetch={false}>
              <Card className="h-full transition hover:border-teal-500">
                <CardHeader>
                  <ClipboardList className="mb-1 h-5 w-5 text-teal-700" />
                  <CardTitle>Ordens de Serviço</CardTitle>
                  <CardDescription>
                    Gestão de OS, prestadores, aceite de ofertas e fotos antes/depois.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}

          <Link href={`${base}/reservations`} prefetch={false}>
            <Card className="h-full transition hover:border-teal-500">
              <CardHeader>
                <CalendarDays className="mb-1 h-5 w-5 text-teal-700" />
                <CardTitle>Áreas Comuns</CardTitle>
                <CardDescription>Calendário, regras por espaço e reservas.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          {ctx.primaryRole !== "zelador" && (
            <Link href={`${base}/finance`} prefetch={false}>
              <Card className="h-full transition hover:border-teal-500">
                <CardHeader>
                  <Receipt className="mb-1 h-5 w-5 text-teal-700" />
                  <CardTitle>Financeiro</CardTitle>
                  <CardDescription>Boletos da unidade e prestação de contas mensal.</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
