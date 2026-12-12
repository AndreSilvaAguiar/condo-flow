import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Building2,
  ClipboardList,
  Clock,
  Home,
  LogOut,
  PlusCircle,
  Shield,
  UserCheck,
  Wrench,
} from "lucide-react";
import { BRAND } from "@/config/brand";
import {
  getUserActiveCondoMemberships,
  requireAuthenticatedUser,
} from "@/modules/tenancy/context";
import { getUserActiveProviderLinks } from "@/modules/work-orders/provider-context";
import { WORK_ORDER_CATEGORY_LABELS } from "@/modules/work-orders/workflow";
import { logoutAction } from "@/app/(auth)/actions";
import { assignSelfAsSindicoAction } from "@/app/(superadmin)/admin/actions";
import {
  CONDO_STATUS_LABELS,
  RELATIONSHIP_LABELS,
  ROLE_LABELS,
  type CondoRole,
  type Condominium,
  type UnitRelationship,
} from "@/types/domain";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function SelectContextPage({
  searchParams,
}: {
  searchParams: Promise<{ requested?: string }>;
}) {
  const params = await searchParams;
  const { supabase, user, profile } = await requireAuthenticatedUser();

  const [
    activeMemberships,
    userUnitMembershipsRes,
    pendingRequestsRes,
    allCondosRes,
    providerLinks,
  ] = await Promise.all([
    getUserActiveCondoMemberships(user.id),
    supabase
      .from("unit_memberships")
      .select("id, condominium_id, relationship, unit:units(identifier, block:blocks(name))")
      .eq("user_id", user.id)
      .eq("status", "active"),
    supabase
      .from("unit_memberships")
      .select("id, relationship, created_at, condominium:condominiums(name), unit:units(identifier)")
      .eq("user_id", user.id)
      .eq("status", "pending"),
    profile.is_superadmin
      ? supabase.from("condominiums").select("*").order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    getUserActiveProviderLinks(user.id),
  ]);

  // Agrupa papéis por condomínio
  const condosMap = new Map<string, { condominium: Condominium; roles: CondoRole[] }>();
  for (const m of activeMemberships) {
    const existing = condosMap.get(m.condominium_id);
    if (existing) {
      existing.roles.push(m.role);
    } else {
      condosMap.set(m.condominium_id, {
        condominium: m.condominium,
        roles: [m.role],
      });
    }
  }

  // Unidades do usuário agrupadas por condomínio (para visão de morador)
  const unitsByCondo = new Map<string, Array<{ label: string; relationship: UnitRelationship }>>();
  for (const um of userUnitMembershipsRes.data ?? []) {
    const cid = um.condominium_id as string;
    const unitObj = Array.isArray(um.unit) ? um.unit[0] : um.unit;
    const rawBlock = unitObj?.block;
    const blockObj = Array.isArray(rawBlock) ? rawBlock[0] : rawBlock;
    const label = unitObj
      ? blockObj?.name
        ? `${blockObj.name} — ${unitObj.identifier}`
        : String(unitObj.identifier)
      : "Unidade";
    const list = unitsByCondo.get(cid) ?? [];
    list.push({ label, relationship: um.relationship as UnitRelationship });
    unitsByCondo.set(cid, list);
  }

  const allLinked = Array.from(condosMap.values());
  const managedCondos = allLinked.filter((item) =>
    item.roles.some((r) => r === "sindico" || r === "subsindico" || r === "zelador")
  );
  const canViewConsolidatedOs =
    profile.is_superadmin ||
    allLinked.some((item) => item.roles.some((r) => r === "sindico" || r === "subsindico"));
  const residentCondos = allLinked.filter((item) => item.roles.includes("morador"));

  // Condomínios da plataforma ainda não vinculados diretamente ao Superadmin
  const managedIds = new Set(managedCondos.map((c) => c.condominium.id));
  const superadminPlatformCondos = ((allCondosRes.data ?? []) as Condominium[]).filter(
    (c) => !managedIds.has(c.id)
  );

  const pendingRequests = pendingRequestsRes.data ?? [];
  const hasAnyCondo =
    managedCondos.length > 0 ||
    residentCondos.length > 0 ||
    superadminPlatformCondos.length > 0;

  if (!hasAnyCondo && pendingRequests.length === 0 && !profile.is_superadmin && providerLinks.length > 0) {
    redirect("/provider");
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-12 dark:bg-[#0B0F17]">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0F172A] text-slate-100">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/40">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">{BRAND.name}</h1>
              <p className="text-xs text-slate-400">
                Olá, {profile.full_name || user.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canViewConsolidatedOs && (
              <Link
                href="/work-orders"
                prefetch={false}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-teal-600 px-3 text-xs font-semibold text-white shadow-sm shadow-teal-950/30 transition-colors hover:bg-teal-500"
              >
                <ClipboardList className="h-4 w-4" />
                Todas as OS
              </Link>
            )}
            {providerLinks.length > 0 && (
              <Link
                href="/provider"
                prefetch={false}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/10"
              >
                <Wrench className="h-4 w-4 text-teal-400" />
                Portal do Prestador
              </Link>
            )}
            {profile.is_superadmin && (
              <Link
                href="/admin"
                prefetch={false}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-teal-400/25 bg-teal-500/15 px-3 text-xs font-medium text-teal-200 transition-colors hover:bg-teal-500/25 hover:text-white"
              >
                <Shield className="h-4 w-4 text-teal-400" />
                Painel Superadmin
              </Link>
            )}
            <Link
              href="/join"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/10"
            >
              <PlusCircle className="h-4 w-4 text-slate-300" />
              Entrar com código
            </Link>
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                Sair
              </button>
            </form>
            <ThemeToggle variant="navy" />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-4xl space-y-8 px-4 pt-8">
        {params.requested === "1" && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            Solicitação enviada! Assim que o síndico aprovar seu vínculo, o condomínio aparecerá
            disponível abaixo.
          </div>
        )}

        {/* SEÇÃO 1: Condomínios onde o usuário é Síndico / Gestão */}
        {managedCondos.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Condomínios onde você é Síndico / Gestão ({managedCondos.length})
                </h2>
              </div>
              {canViewConsolidatedOs && (
                <Link
                  href="/work-orders"
                  prefetch={false}
                  className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
                >
                  Ver todas as OS consolidadas →
                </Link>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {managedCondos.map(({ condominium, roles }) => {
                const staffRoles = roles.filter((r) => r !== "morador");
                return (
                  <Link key={`mgr-${condominium.id}`} href={`/c/${condominium.slug}/dashboard`} prefetch={false}>
                    <Card className="h-full transition hover:border-teal-500 hover:shadow-md dark:hover:border-teal-400/60">
                      <CardHeader>
                        <div className="flex items-start justify-between gap-2">
                          <CardTitle className="text-base">{condominium.name}</CardTitle>
                          <Badge
                            variant={
                              condominium.status === "active"
                                ? "success"
                                : condominium.status === "suspended"
                                  ? "destructive"
                                  : "warning"
                            }
                          >
                            {CONDO_STATUS_LABELS[condominium.status]}
                          </Badge>
                        </div>
                        <CardDescription>
                          Acesso administrativo • código{" "}
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-800 dark:bg-white/10 dark:text-teal-300">
                            {condominium.join_code}
                          </code>
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-wrap gap-1.5">
                        {staffRoles.map((r) => (
                          <Badge key={r} variant="default">
                            {ROLE_LABELS[r]}
                          </Badge>
                        ))}
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* SEÇÃO 2: Visão de Morador (condomínios e unidades onde você mora) */}
        {residentCondos.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Home className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Condomínios onde você é Morador ({residentCondos.length})
              </h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {residentCondos.map(({ condominium }) => {
                const myUnits = unitsByCondo.get(condominium.id) ?? [];
                return (
                  <Link key={`res-${condominium.id}`} href={`/c/${condominium.slug}/dashboard`} prefetch={false}>
                    <Card className="h-full transition hover:border-teal-500 hover:shadow-md dark:hover:border-teal-400/60">
                      <CardHeader>
                        <div className="flex items-start justify-between gap-2">
                          <CardTitle className="text-base">{condominium.name}</CardTitle>
                          <Badge
                            variant={
                              condominium.status === "active"
                                ? "success"
                                : condominium.status === "suspended"
                                  ? "destructive"
                                  : "warning"
                            }
                          >
                            {CONDO_STATUS_LABELS[condominium.status]}
                          </Badge>
                        </div>
                        <CardDescription>Visão de morador</CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-wrap gap-1.5">
                        {myUnits.length > 0 ? (
                          myUnits.map((u, idx) => (
                            <Badge key={idx} variant="secondary">
                              {u.label} ({RELATIONSHIP_LABELS[u.relationship]})
                            </Badge>
                          ))
                        ) : (
                          <Badge variant="secondary">Morador</Badge>
                        )}
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* SEÇÃO 3 (Superadmin): Condomínios cadastrados na plataforma ainda sem vínculo de síndico */}
        {profile.is_superadmin && superadminPlatformCondos.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Condomínios da plataforma — Acesso Superadmin ({superadminPlatformCondos.length})
              </h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {superadminPlatformCondos.map((condominium) => (
                <Card key={`sa-${condominium.id}`} className="flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="text-base">{condominium.name}</CardTitle>
                      <Badge
                        variant={
                          condominium.status === "active"
                            ? "success"
                            : condominium.status === "suspended"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {CONDO_STATUS_LABELS[condominium.status]}
                      </Badge>
                    </div>
                    <CardDescription>
                      Código:{" "}
                      <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800 dark:bg-white/10 dark:text-teal-300">
                        {condominium.join_code}
                      </code>
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-2">
                    <Link href={`/c/${condominium.slug}/dashboard`} prefetch={false}>
                      <Button size="sm">Abrir condomínio</Button>
                    </Link>
                    <form action={assignSelfAsSindicoAction}>
                      <input type="hidden" name="condominiumId" value={condominium.id} />
                      <Button type="submit" size="sm" variant="outline">
                        Me vincular como Síndico
                      </Button>
                    </form>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* SEÇÃO 4: Portal do Prestador (quando usuário possui vínculos ativos como prestador) */}
        {providerLinks.length > 0 && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Portal do Prestador ({providerLinks.length}{" "}
                  {providerLinks.length === 1 ? "condomínio" : "condomínios"})
                </h2>
              </div>
              <Link
                href="/provider"
                prefetch={false}
                className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Abrir Portal do Prestador →
              </Link>
            </div>

            <Card className="border-teal-200 bg-gradient-to-br from-teal-50/50 to-white dark:border-teal-500/25 dark:from-teal-950/30 dark:to-[#131A26]">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">Acesso para Prestador de Serviço</CardTitle>
                    <CardDescription>
                      Visualize OS disponíveis para orçamento, gerencie agendamentos e finalize
                      serviços em execução.
                    </CardDescription>
                  </div>
                  <Link href="/provider" prefetch={false}>
                    <Button size="sm">
                      <Wrench className="h-4 w-4" />
                      Acessar portal
                    </Button>
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="grid gap-2.5 sm:grid-cols-2">
                {providerLinks.map((link) => (
                  <Link
                    key={`prov-${link.providerId}`}
                    href="/provider"
                    prefetch={false}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-teal-500 hover:shadow-xs dark:border-white/10 dark:bg-[#0F1623] dark:hover:border-teal-400/60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                          {link.condoName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {link.companyName}
                        </p>
                      </div>
                      <Badge
                        variant={
                          link.condoStatus === "active"
                            ? "success"
                            : link.condoStatus === "suspended"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {CONDO_STATUS_LABELS[link.condoStatus]}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="secondary">
                        {WORK_ORDER_CATEGORY_LABELS[link.specialty] ?? link.specialty}
                      </Badge>
                    </div>
                  </Link>
                ))}
              </CardContent>
            </Card>
          </section>
        )}

        {/* Estado vazio quando realmente não há nenhum condomínio */}
        {!hasAnyCondo && providerLinks.length === 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Nenhum condomínio vinculado ainda</CardTitle>
              <CardDescription>
                Use um link de convite enviado pelo síndico ou informe o código do seu condomínio
                para solicitar acesso à sua unidade.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              <Link href="/join">
                <Button>Informar código do condomínio</Button>
              </Link>
              {profile.is_superadmin && (
                <Link href="/admin" prefetch={false}>
                  <Button variant="outline">Cadastrar condomínio (Superadmin)</Button>
                </Link>
              )}
            </CardContent>
          </Card>
        )}

        {/* Solicitações aguardando aprovação */}
        {pendingRequests.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Solicitações aguardando aprovação
            </h2>
            <div className="space-y-2">
              {pendingRequests.map((req) => {
                const condo = Array.isArray(req.condominium) ? req.condominium[0] : req.condominium;
                const unit = Array.isArray(req.unit) ? req.unit[0] : req.unit;
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm dark:border-amber-500/30 dark:bg-amber-500/10"
                  >
                    <div className="flex items-center gap-3">
                      <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                      <div>
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {condo?.name ?? "Condomínio"} — Unidade {unit?.identifier ?? ""}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Aguardando aprovação do síndico ({req.relationship})
                        </p>
                      </div>
                    </div>
                    <Badge variant="warning">Pendente</Badge>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
