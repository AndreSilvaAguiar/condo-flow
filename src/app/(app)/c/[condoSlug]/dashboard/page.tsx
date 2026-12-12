import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  Clock,
  FileText,
  Home,
  Receipt,
  Users,
  Wrench,
} from "lucide-react";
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
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
            Visão Geral do Condomínio
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Bem-vindo, {ctx.profile.full_name.split(" ")[0] || "Morador"}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {ctx.condominium.name} • Acesso como{" "}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              {ROLE_LABELS[ctx.primaryRole]}
            </strong>
          </p>
        </div>

        {ctx.isAdmin && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs shadow-xs dark:border-white/10 dark:bg-[#131A26]">
            <span className="text-slate-500 dark:text-slate-400">Código p/ moradores:</span>
            <code className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-teal-800 dark:bg-white/10 dark:text-teal-300">
              {ctx.condominium.join_code}
            </code>
            <CopyButton value={ctx.condominium.join_code} label="Copiar" />
          </div>
        )}
      </div>

      {/* Cards de resumo para Síndico / Subsíndico */}
      {ctx.isAdmin && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card className="border-l-4 border-l-teal-600 dark:border-l-teal-500">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                    Unidades cadastradas
                  </CardDescription>
                  <CardTitle className="mt-1.5 text-2xl font-bold tabular-nums">
                    {activeUnitsCount}{" "}
                    <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                      / {maxUnits}
                    </span>
                  </CardTitle>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                  <Building2 className="h-4.5 w-4.5" />
                </span>
              </div>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-2 pt-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Plano: {planRes.data?.name ?? "Padrão"}
              </p>
              <Link href={`${base}/units`} prefetch={false}>
                <Button size="sm" variant="outline">
                  Gerir unidades
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-amber-500 dark:border-l-amber-400">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                    Solicitações pendentes
                  </CardDescription>
                  <CardTitle className="mt-1.5 text-2xl font-bold tabular-nums">
                    {pendingCount}
                  </CardTitle>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  <Clock className="h-4.5 w-4.5" />
                </span>
              </div>
            </CardHeader>
            <CardContent className="pt-2">
              <Link href={`${base}/residents?tab=pending`} prefetch={false}>
                <Button size="sm" variant={pendingCount > 0 ? "default" : "outline"}>
                  {pendingCount > 0 ? "Revisar aprovações" : "Ver acessos"}
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-indigo-500 dark:border-l-indigo-400">
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardDescription className="text-xs font-semibold uppercase tracking-wider">
                    Moradores & Inquilinos
                  </CardDescription>
                  <CardTitle className="mt-1.5 text-base font-bold">
                    Gestão e convites
                  </CardTitle>
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  <Users className="h-4.5 w-4.5" />
                </span>
              </div>
            </CardHeader>
            <CardContent className="pt-2">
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
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-white/10 dark:bg-[#0F1623]"
              >
                <Home className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                <span className="font-semibold text-slate-900 dark:text-slate-100">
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
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Módulos do condomínio
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Link href={`${base}/notices`} prefetch={false} className="group block">
            <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-teal-500/70 hover:shadow-md dark:hover:border-teal-400/50">
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                    <Bell className="h-4.5 w-4.5" />
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-teal-600 dark:text-slate-500 dark:group-hover:text-teal-400" />
                </div>
                <CardTitle>Comunicação</CardTitle>
                <CardDescription>Mural de avisos com confirmação de leitura.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`${base}/documents`} prefetch={false} className="group block">
            <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-500/70 hover:shadow-md dark:hover:border-indigo-400/50">
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                    <FileText className="h-4.5 w-4.5" />
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-600 dark:text-slate-500 dark:group-hover:text-indigo-400" />
                </div>
                <CardTitle>Documentos</CardTitle>
                <CardDescription>Regimento interno, convenção e atas oficiais.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          <Link href={`${base}/tickets`} prefetch={false} className="group block">
            <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-amber-500/70 hover:shadow-md dark:hover:border-amber-400/50">
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                    <Wrench className="h-4.5 w-4.5" />
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-amber-600 dark:text-slate-500 dark:group-hover:text-amber-400" />
                </div>
                <CardTitle>Ocorrências</CardTitle>
                <CardDescription>Chamados com fotos, SLA e mural de manutenções.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          {ctx.isStaff && (
            <Link href={`${base}/work-orders`} prefetch={false} className="group block">
              <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-teal-500/70 hover:shadow-md dark:hover:border-teal-400/50">
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                      <ClipboardList className="h-4.5 w-4.5" />
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-teal-600 dark:text-slate-500 dark:group-hover:text-teal-400" />
                  </div>
                  <CardTitle>Ordens de Serviço</CardTitle>
                  <CardDescription>
                    Gestão de OS, prestadores, aceite de ofertas e fotos antes/depois.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )}

          <Link href={`${base}/reservations`} prefetch={false} className="group block">
            <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-indigo-500/70 hover:shadow-md dark:hover:border-indigo-400/50">
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                    <CalendarDays className="h-4.5 w-4.5" />
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-indigo-600 dark:text-slate-500 dark:group-hover:text-indigo-400" />
                </div>
                <CardTitle>Áreas Comuns</CardTitle>
                <CardDescription>Calendário, regras por espaço e reservas.</CardDescription>
              </CardHeader>
            </Card>
          </Link>

          {ctx.primaryRole !== "zelador" && (
            <Link href={`${base}/finance`} prefetch={false} className="group block">
              <Card className="h-full transition-all duration-150 hover:-translate-y-0.5 hover:border-emerald-500/70 hover:shadow-md dark:hover:border-emerald-400/50">
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      <Receipt className="h-4.5 w-4.5" />
                    </span>
                    <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-emerald-600 dark:text-slate-500 dark:group-hover:text-emerald-400" />
                  </div>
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
