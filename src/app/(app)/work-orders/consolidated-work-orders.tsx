"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  ClipboardList,
  ExternalLink,
  KeyRound,
  LogOut,
  Search,
  Settings2,
  Shield,
} from "lucide-react";
import { BRAND } from "@/config/brand";
import { logoutAction } from "@/app/(auth)/actions";
import {
  ManageWorkOrderModalBody,
  QuotesProgressBadge,
  priorityBadgeVariant,
  statusBadgeVariant,
  type ProviderItem,
  type WorkOrderListItem,
} from "@/app/(app)/c/[condoSlug]/work-orders/work-orders-workspace";
import {
  formatCentsBRL,
  WORK_ORDER_CATEGORY_LABELS,
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import { CONDO_STATUS_LABELS, type CondoStatus } from "@/types/domain";
import { cn, formatDateTimeBR } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface ConsolidatedCondoItem {
  id: string;
  slug: string;
  name: string;
  status: CondoStatus;
  isWritable: boolean;
}

interface ConsolidatedWorkOrdersClientProps {
  userName: string;
  isSuperadmin: boolean;
  condos: ConsolidatedCondoItem[];
  workOrders: WorkOrderListItem[];
  providersByCondo: Record<string, ProviderItem[]>;
}

function WorkOrderSummaryRow({
  wo,
  showCondoBadge,
  onSelect,
}: {
  wo: WorkOrderListItem;
  showCondoBadge: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir detalhes da ${wo.code} — ${wo.title}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className="group flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-teal-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:flex-row sm:items-center dark:border-white/10 dark:bg-[#131A26] dark:hover:border-teal-400/60"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:bg-white/10 dark:text-teal-300">
            {wo.code}
          </code>
          <Badge variant={statusBadgeVariant(wo.status)}>
            {WORK_ORDER_STATUS_LABELS[wo.status]}
          </Badge>
          <Badge variant={priorityBadgeVariant(wo.priority)}>
            {WORK_ORDER_PRIORITY_LABELS[wo.priority]}
          </Badge>
          <Badge variant="secondary">{WORK_ORDER_CATEGORY_LABELS[wo.category]}</Badge>
          <QuotesProgressBadge wo={wo} />
          {wo.providerAccessEnabled && (
            <Badge variant="default" className="gap-1">
              <KeyRound className="h-3 w-3" />
              PIN ativo
            </Badge>
          )}
          {showCondoBadge && (
            <Badge variant="secondary" className="gap-1">
              <Building2 className="h-3 w-3" />
              {wo.condoName}
            </Badge>
          )}
        </div>

        <h3 className="truncate text-sm font-semibold text-slate-900 group-hover:text-teal-700 dark:text-slate-50 dark:group-hover:text-teal-300">
          {wo.title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Valor estimado:{" "}
            <strong className="text-slate-700 dark:text-slate-200">
              {formatCentsBRL(wo.estimatedCostCents)}
            </strong>
          </span>
          {wo.assignedProviderName && (
            <span>
              • Prestador:{" "}
              <strong className="text-slate-700 dark:text-slate-200">
                {wo.assignedProviderName}
              </strong>
            </span>
          )}
          {wo.location && <span>• Local: {wo.location}</span>}
          <span>• Criada em {formatDateTimeBR(wo.createdAt)}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Settings2 className="h-3.5 w-3.5" />
          Detalhar
        </Button>
      </div>
    </div>
  );
}

export function ConsolidatedWorkOrdersClient({
  userName,
  isSuperadmin,
  condos,
  workOrders,
  providersByCondo,
}: ConsolidatedWorkOrdersClientProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [condoFilter, setCondoFilter] = useState<string>("all");
  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);

  const hasMultipleCondos = condos.length > 1;
  const condoById = useMemo(() => new Map(condos.map((c) => [c.id, c])), [condos]);

  const counts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let completed = 0;
    for (const wo of workOrders) {
      if (wo.status === "open" || wo.status === "offered" || wo.status === "accepted") {
        open += 1;
      } else if (wo.status === "in_progress") {
        inProgress += 1;
      } else if (wo.status === "completed") {
        completed += 1;
      }
    }
    return { total: workOrders.length, open, inProgress, completed };
  }, [workOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((wo) => {
      if (condoFilter !== "all" && wo.condominiumId !== condoFilter) return false;
      if (statusFilter !== "all") {
        if (statusFilter === "open_group") {
          if (wo.status !== "open" && wo.status !== "offered" && wo.status !== "accepted") {
            return false;
          }
        } else if (wo.status !== statusFilter) {
          return false;
        }
      }
      if (!q) return true;
      return (
        wo.code.toLowerCase().includes(q) ||
        wo.title.toLowerCase().includes(q) ||
        wo.description.toLowerCase().includes(q) ||
        wo.condoName.toLowerCase().includes(q) ||
        (wo.location ?? "").toLowerCase().includes(q) ||
        (wo.assignedProviderName ?? "").toLowerCase().includes(q)
      );
    });
  }, [workOrders, condoFilter, statusFilter, search]);

  const hasActiveFilter = search.trim().length > 0 || statusFilter !== "all";

  const groupedByCondo = useMemo(() => {
    const map = new Map<string, WorkOrderListItem[]>();
    for (const c of condos) {
      map.set(c.id, []);
    }
    for (const wo of filteredOrders) {
      const list = map.get(wo.condominiumId) ?? [];
      list.push(wo);
      map.set(wo.condominiumId, list);
    }
    return condos
      .map((condo) => ({
        condo,
        orders: map.get(condo.id) ?? [],
      }))
      .filter((group) => !hasActiveFilter || group.orders.length > 0);
  }, [condos, filteredOrders, hasActiveFilter]);

  const selectedWo = useMemo(
    () => workOrders.find((wo) => wo.id === selectedWoId) ?? null,
    [workOrders, selectedWoId]
  );
  const selectedCondo = selectedWo ? condoById.get(selectedWo.condominiumId) ?? null : null;

  return (
    <main className="min-h-screen bg-slate-100 pb-12 dark:bg-[#0B0F17]">
      {/* Cabeçalho Navy */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0F172A] text-slate-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/40">
              <ClipboardList className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-400">
                {BRAND.name} • {userName}
              </p>
              <h1 className="text-lg font-bold tracking-tight text-white md:text-xl">
                Ordens de Serviço — Visão Consolidada
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/select-context"
              prefetch={false}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4 text-slate-300" />
              Meus condomínios
            </Link>
            {isSuperadmin && (
              <Link
                href="/admin"
                prefetch={false}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-teal-400/25 bg-teal-500/15 px-3 text-xs font-medium text-teal-200 transition-colors hover:bg-teal-500/25 hover:text-white"
              >
                <Shield className="h-4 w-4 text-teal-400" />
                Superadmin
              </Link>
            )}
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

      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-6 md:px-6 md:pt-8">
        {/* Subtítulo informativo */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600 dark:text-slate-400">
          <p>
            {hasMultipleCondos
              ? `Você administra ${condos.length} condomínios. As OS abaixo são classificadas por condomínio antes de listar cada resumo.`
              : `Exibindo as ordens de serviço de ${condos[0]?.name ?? "seu condomínio"}.`}
          </p>
          {condos.length === 1 && condos[0] && (
            <Link href={`/c/${condos[0].slug}/work-orders`} prefetch={false}>
              <Button size="sm">
                Abrir painel / Nova OS
                <ExternalLink className="h-3.5 w-3.5" />
              </Button>
            </Link>
          )}
        </div>

        {/* Cards de resumo clicáveis */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            {
              key: "all",
              label: "Total de OS",
              value: counts.total,
              accent: "border-l-slate-500 dark:border-l-slate-400",
              tone: "text-slate-900 dark:text-slate-50",
            },
            {
              key: "open_group",
              label: "1 - Em Aberto",
              value: counts.open,
              accent: "border-l-teal-500 dark:border-l-teal-400",
              tone: "text-teal-700 dark:text-teal-400",
            },
            {
              key: "in_progress",
              label: "2 - Em Execução",
              value: counts.inProgress,
              accent: "border-l-amber-500 dark:border-l-amber-400",
              tone: "text-amber-700 dark:text-amber-400",
            },
            {
              key: "completed",
              label: "3 - Finalizada",
              value: counts.completed,
              accent: "border-l-emerald-500 dark:border-l-emerald-400",
              tone: "text-emerald-700 dark:text-emerald-400",
            },
          ].map((kpi) => {
            const active = statusFilter === kpi.key;
            return (
              <button
                key={kpi.key}
                type="button"
                onClick={() => setStatusFilter(kpi.key)}
                className={cn(
                  "cursor-pointer rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:shadow-md dark:bg-[#131A26]",
                  active
                    ? "border-teal-500 ring-2 ring-teal-500/30 dark:border-teal-400 dark:ring-teal-400/25"
                    : "border-slate-200/90 hover:border-teal-400/80 dark:border-white/10 dark:hover:border-teal-400/50",
                  "border-l-4",
                  kpi.accent
                )}
              >
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {kpi.label}
                </p>
                <p className={cn("mt-1 text-2xl font-bold tabular-nums", kpi.tone)}>
                  {kpi.value}
                </p>
              </button>
            );
          })}
        </div>

        {/* Barra de filtros */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por código, título, condomínio, local ou prestador..."
                className="pl-9"
              />
            </div>

            {hasMultipleCondos && (
              <Select
                aria-label="Filtrar por condomínio"
                value={condoFilter}
                onChange={(e) => setCondoFilter(e.target.value)}
                className="sm:w-64"
              >
                <option value="all">Todos os condomínios (agrupados)</option>
                {condos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}

            <Select
              aria-label="Filtrar por status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="sm:w-48"
            >
              <option value="all">Todos os status</option>
              <option value="open_group">1 - Em Aberto</option>
              <option value="in_progress">2 - Em Execução</option>
              <option value="completed">3 - Finalizada</option>
              <option value="canceled">Cancelada</option>
            </Select>
          </CardContent>
        </Card>

        {/* Lista de OS: classificada por condomínio quando > 1 condomínio */}
        {hasMultipleCondos && condoFilter === "all" ? (
          groupedByCondo.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma ordem de serviço encontrada com os filtros selecionados.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              {groupedByCondo.map(({ condo, orders }) => {
                const openCount = orders.filter(
                  (o) => o.status === "open" || o.status === "offered" || o.status === "accepted"
                ).length;
                const execCount = orders.filter((o) => o.status === "in_progress").length;
                const doneCount = orders.filter((o) => o.status === "completed").length;

                return (
                  <section key={condo.id} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#131A26]">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                          <Building2 className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                              {condo.name}
                            </h2>
                            <Badge
                              variant={
                                condo.status === "active"
                                  ? "success"
                                  : condo.status === "suspended"
                                    ? "destructive"
                                    : "warning"
                              }
                            >
                              {CONDO_STATUS_LABELS[condo.status]}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {orders.length} OS • {openCount} em aberto • {execCount} em execução •{" "}
                            {doneCount} finalizadas
                          </p>
                        </div>
                      </div>

                      <Link href={`/c/${condo.slug}/work-orders`} prefetch={false}>
                        <Button variant="outline" size="sm">
                          Abrir condomínio / Nova OS
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </div>

                    {orders.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-[#131A26]/60 dark:text-slate-400">
                        Nenhuma ordem de serviço cadastrada neste condomínio ainda.
                      </div>
                    ) : (
                      <div className="space-y-2.5 pl-0 sm:pl-2">
                        {orders.map((wo) => (
                          <WorkOrderSummaryRow
                            key={wo.id}
                            wo={wo}
                            showCondoBadge={false}
                            onSelect={() => setSelectedWoId(wo.id)}
                          />
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )
        ) : filteredOrders.length === 0 ? (
          <Card>
            <CardContent className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Nenhuma ordem de serviço encontrada com os filtros selecionados.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {condoFilter !== "all" && condoById.get(condoFilter) && (
              <div className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#131A26]">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    {condoById.get(condoFilter)!.name}
                  </span>
                </div>
                <Link href={`/c/${condoById.get(condoFilter)!.slug}/work-orders`} prefetch={false}>
                  <Button variant="outline" size="sm">
                    Abrir condomínio / Nova OS
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            )}
            {filteredOrders.map((wo) => (
              <WorkOrderSummaryRow
                key={wo.id}
                wo={wo}
                showCondoBadge={false}
                onSelect={() => setSelectedWoId(wo.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modal de Detalhamento e Gestão completa da OS */}
      <Modal
        open={Boolean(selectedWo)}
        onClose={() => setSelectedWoId(null)}
        title={selectedWo ? `${selectedWo.code} — ${selectedWo.title}` : "Detalhes da OS"}
        description={
          selectedWo
            ? `${selectedWo.condoName} • ${WORK_ORDER_STATUS_LABELS[selectedWo.status as WorkOrderStatus]}`
            : undefined
        }
        size="xl"
      >
        {selectedWo && (
          <ManageWorkOrderModalBody
            key={selectedWo.id}
            condoSlug={selectedWo.condoSlug}
            wo={selectedWo}
            providers={providersByCondo[selectedWo.condominiumId] ?? []}
            isAdmin={true}
            isWritable={selectedCondo?.isWritable ?? false}
            onClose={() => setSelectedWoId(null)}
          />
        )}
      </Modal>
    </main>
  );
}
