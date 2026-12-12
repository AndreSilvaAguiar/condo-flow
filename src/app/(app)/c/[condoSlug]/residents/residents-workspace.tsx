"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Crown,
  Home,
  MailPlus,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import {
  createInvitationAction,
  reviewUnitRequestAction,
  revokeUnitMembershipAction,
  type UnitsActionState,
} from "@/app/(app)/c/[condoSlug]/units/actions";
import {
  addResidentToUnitAction,
  removeResidentFromUnitAction,
  setResponsibleResidentAction,
  transferSindicoAction,
  type ResidentActionState,
} from "@/app/(app)/c/[condoSlug]/residents/actions";
import {
  RELATIONSHIP_LABELS,
  ROLE_LABELS,
  type CondoRole,
  type OccupancyStatus,
  type UnitRelationship,
  type UnitResidentRole,
} from "@/types/domain";
import { cn, formatDateTimeBR } from "@/lib/utils";
import { formatPhoneMask } from "@/lib/input-masks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Input, Label, Select } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface ResidentUnitOption {
  id: string;
  label: string;
  occupancyStatus: OccupancyStatus;
}

export interface DirectoryResidentItem {
  key: string;
  residentId: string | null; // null quando é o próprio proprietário (owner_occupied)
  unitId: string;
  unitLabel: string;
  occupancyStatus: OccupancyStatus;
  fullName: string;
  email: string | null;
  phone: string | null;
  roleLabel: string;
  isOwnerResponsible: boolean;
  isResponsible: boolean;
}

export interface ActiveAccountItem {
  id: string;
  userId: string;
  fullName: string;
  email: string | null;
  unitLabel: string;
  relationship: UnitRelationship;
  roles: CondoRole[];
}

export interface SindicoCandidateItem {
  userId: string;
  fullName: string;
  email: string | null;
  unitLabels: string[];
  roles: CondoRole[];
}

export interface PendingRequestItem {
  id: string;
  fullName: string;
  email: string | null;
  unitLabel: string;
  relationship: UnitRelationship;
  createdAt: string;
}

type ActiveTab = "residents" | "accounts" | "pending";

export function ResidentsWorkspace({
  condoSlug,
  joinCode,
  joinUrl,
  isWritable,
  canTransferSindico,
  initialTab,
  units,
  residents,
  activeAccounts,
  pendingRequests,
  currentSindicos,
  sindicoCandidates,
}: {
  condoSlug: string;
  joinCode: string;
  joinUrl: string;
  isWritable: boolean;
  canTransferSindico: boolean;
  initialTab: ActiveTab;
  units: ResidentUnitOption[];
  residents: DirectoryResidentItem[];
  activeAccounts: ActiveAccountItem[];
  pendingRequests: PendingRequestItem[];
  currentSindicos: SindicoCandidateItem[];
  sindicoCandidates: SindicoCandidateItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<ActiveTab>(initialTab);
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("all");
  const [expandedUnitIds, setExpandedUnitIds] = useState<Set<string>>(() => new Set());

  const [addResidentOpen, setAddResidentOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [transferSindicoOpen, setTransferSindicoOpen] = useState(false);
  const [bannerState, setBannerState] = useState<ResidentActionState>({});
  const [actionPending, startActionTransition] = useTransition();

  // Estado do modal "Alterar Síndico"
  const [targetSindicoUserId, setTargetSindicoUserId] = useState("");
  const [transferState, setTransferState] = useState<ResidentActionState>({});
  const [transferPending, startTransferTransition] = useTransition();

  // Estado do modal "+ Novo morador"
  const [selectedUnitId, setSelectedUnitId] = useState(units[0]?.id ?? "");
  const [resName, setResName] = useState("");
  const [resPhone, setResPhone] = useState("");
  const [resEmail, setResEmail] = useState("");
  const [resRole, setResRole] = useState<UnitResidentRole>("morador");
  const [resResponsible, setResResponsible] = useState(false);
  const [resState, setResState] = useState<ResidentActionState>({});
  const [resPending, startResTransition] = useTransition();

  // Estado do modal "+ Convidar para o app"
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("morador");
  const [inviteUnitId, setInviteUnitId] = useState("");
  const [inviteRel, setInviteRel] = useState("proprietario");
  const [inviteState, setInviteState] = useState<UnitsActionState>({});
  const [invitePending, startInviteTransition] = useTransition();

  const effectiveUnitId =
    selectedUnitId && units.some((u) => u.id === selectedUnitId)
      ? selectedUnitId
      : (units[0]?.id ?? "");
  const selectedUnitObj = units.find((u) => u.id === effectiveUnitId);

  const groupedUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    const residentsByUnit = new Map<string, DirectoryResidentItem[]>();
    for (const r of residents) {
      const list = residentsByUnit.get(r.unitId) ?? [];
      list.push(r);
      residentsByUnit.set(r.unitId, list);
    }

    return units
      .filter((u) => unitFilter === "all" || u.id === unitFilter)
      .map((u) => {
        const allForUnit = residentsByUnit.get(u.id) ?? [];
        if (!q) {
          return { unit: u, residents: allForUnit, totalCount: allForUnit.length };
        }
        const unitMatches = u.label.toLowerCase().includes(q);
        const matchingResidents = unitMatches
          ? allForUnit
          : allForUnit.filter((r) =>
              `${r.fullName} ${r.email ?? ""} ${r.phone ?? ""} ${r.roleLabel}`
                .toLowerCase()
                .includes(q)
            );
        return {
          unit: u,
          residents: matchingResidents,
          totalCount: allForUnit.length,
          matches: unitMatches || matchingResidents.length > 0,
        };
      })
      .filter((g) => !q || g.matches);
  }, [units, residents, search, unitFilter]);

  const autoExpandAll = search.trim().length > 0 || unitFilter !== "all";
  const allExpanded =
    groupedUnits.length > 0 &&
    groupedUnits.every((g) => autoExpandAll || expandedUnitIds.has(g.unit.id));

  function toggleUnitExpanded(unitId: string) {
    setExpandedUnitIds((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) {
        next.delete(unitId);
      } else {
        next.add(unitId);
      }
      return next;
    });
  }

  function toggleAllUnits() {
    if (allExpanded) {
      setExpandedUnitIds(new Set());
    } else {
      setExpandedUnitIds(new Set(groupedUnits.map((g) => g.unit.id)));
    }
  }

  function handleAddResidentSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("unitId", effectiveUnitId);
    formData.set("isResponsible", resResponsible ? "true" : "false");

    startResTransition(async () => {
      try {
        const result = await addResidentToUnitAction(condoSlug, {}, formData);
        setResState(result);
        if (result.success) {
          setBannerState(result);
          setExpandedUnitIds((prev) => new Set(prev).add(effectiveUnitId));
          setResName("");
          setResPhone("");
          setResEmail("");
          setResResponsible(false);
          setAddResidentOpen(false);
          router.refresh();
        }
      } catch (err) {
        setResState({
          error:
            err instanceof Error
              ? `Erro ao cadastrar morador: ${err.message}`
              : "Não foi possível cadastrar o morador.",
        });
      }
    });
  }

  function handleInviteSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startInviteTransition(async () => {
      try {
        const result = await createInvitationAction(condoSlug, {}, formData);
        setInviteState(result);
        if (result.success) {
          setInviteEmail("");
        }
      } catch (err) {
        setInviteState({
          error:
            err instanceof Error
              ? `Erro ao gerar convite: ${err.message}`
              : "Não foi possível gerar o convite.",
        });
      }
    });
  }

  function handleTransferSindico(targetUserId: string) {
    if (!targetUserId) {
      setTransferState({ error: "Selecione um morador/membro para assumir como síndico." });
      return;
    }
    const fd = new FormData();
    fd.set("targetUserId", targetUserId);

    startTransferTransition(async () => {
      try {
        const result = await transferSindicoAction(condoSlug, {}, fd);
        setTransferState(result);
        if (result.success) {
          setBannerState(result);
          setTransferSindicoOpen(false);
          router.refresh();
        }
      } catch (err) {
        setTransferState({
          error:
            err instanceof Error
              ? `Erro ao alterar síndico: ${err.message}`
              : "Não foi possível alterar o síndico.",
        });
      }
    });
  }

  function handleSetResponsible(residentId: string) {
    const fd = new FormData();
    fd.set("residentId", residentId);
    startActionTransition(async () => {
      try {
        const res = await setResponsibleResidentAction(condoSlug, fd);
        setBannerState(res);
      } catch {
        setBannerState({ error: "Não foi possível atualizar o responsável." });
      }
    });
  }

  function handleRemoveResident(residentId: string) {
    const fd = new FormData();
    fd.set("residentId", residentId);
    startActionTransition(async () => {
      try {
        const res = await removeResidentFromUnitAction(condoSlug, fd);
        setBannerState(res);
      } catch {
        setBannerState({ error: "Não foi possível remover o morador." });
      }
    });
  }

  function handleRevokeAccount(membershipId: string) {
    const fd = new FormData();
    fd.set("membershipId", membershipId);
    startActionTransition(async () => {
      try {
        await revokeUnitMembershipAction(condoSlug, fd);
        setBannerState({ success: "Vínculo de conta revogado." });
      } catch {
        setBannerState({ error: "Não foi possível desvincular a conta." });
      }
    });
  }

  function handleReviewRequest(membershipId: string, decision: "approve" | "reject") {
    const fd = new FormData();
    fd.set("membershipId", membershipId);
    fd.set("decision", decision);
    startActionTransition(async () => {
      try {
        await reviewUnitRequestAction(condoSlug, fd);
        setBannerState({
          success: decision === "approve" ? "Solicitação aprovada." : "Solicitação recusada.",
        });
      } catch {
        setBannerState({ error: "Não foi possível processar a solicitação." });
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header limpo com ações em modal */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Moradores & Acessos
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Cadastre moradores e inquilinos, defina o responsável e gerencie acessos ao app.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-white/10 dark:bg-[#131A26]">
            <span className="text-slate-500 dark:text-slate-400">Código:</span>
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-teal-800 dark:bg-white/10 dark:text-teal-300">
              {joinCode}
            </code>
            <CopyButton value={joinUrl} label="Link" />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setResState({});
              if (units[0]) setSelectedUnitId(units[0].id);
              setAddResidentOpen(true);
            }}
            disabled={!isWritable || units.length === 0}
            title={
              units.length === 0
                ? "Cadastre ao menos 1 unidade em Unidades antes de adicionar moradores"
                : undefined
            }
          >
            <Plus className="h-4 w-4" />
            Novo morador
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => {
              setInviteState({});
              setInviteOpen(true);
            }}
            disabled={!isWritable}
          >
            <MailPlus className="h-4 w-4" />
            Convidar para o app
          </Button>
        </div>
      </div>

      {/* Feedback global de ações */}
      {bannerState.error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {bannerState.error}
        </div>
      )}
      {bannerState.success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {bannerState.success}
        </div>
      )}

      {/* Aviso quando ainda não existem unidades cadastradas */}
      {units.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              Cadastre ao menos <strong>1 unidade</strong> antes de adicionar moradores ou vincular
              contas a apartamentos.
            </span>
          </div>
          <Link href={`/c/${condoSlug}/units`} prefetch={false}>
            <Button size="sm" variant="outline">
              <Building2 className="h-4 w-4" />
              Ir para Unidades
            </Button>
          </Link>
        </div>
      )}

      {/* Card: Síndico Atual & Troca de Síndico */}
      <Card className="border-l-4 border-l-teal-600 dark:border-l-teal-500">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                Síndico Atual do Condomínio
              </p>
              {currentSindicos.length > 0 ? (
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  {currentSindicos.map((s) => (
                    <span
                      key={s.userId}
                      className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {s.fullName}
                      {s.email ? (
                        <span className="ml-1 text-xs font-normal text-slate-500 dark:text-slate-400">
                          ({s.email})
                        </span>
                      ) : null}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
                  Nenhum síndico vinculado ainda — use{" "}
                  <strong className="text-slate-800 dark:text-slate-200">
                    Convidar para o app
                  </strong>{" "}
                  ou{" "}
                  <strong className="text-slate-800 dark:text-slate-200">Alterar Síndico</strong>.
                </p>
              )}
            </div>
          </div>

          {canTransferSindico && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isWritable || sindicoCandidates.length === 0}
              onClick={() => {
                setTransferState({});
                const firstNonSindico = sindicoCandidates.find(
                  (c) => !c.roles.includes("sindico")
                );
                setTargetSindicoUserId(
                  firstNonSindico?.userId ?? sindicoCandidates[0]?.userId ?? ""
                );
                setTransferSindicoOpen(true);
              }}
            >
              <ArrowLeftRight className="h-4 w-4" />
              Alterar Síndico
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Navegação por Abas */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setTab("residents")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "residents"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          <Users className="h-4 w-4" />
          Moradores & Inquilinos
          <Badge variant="secondary">{residents.length}</Badge>
        </button>

        <button
          type="button"
          onClick={() => setTab("accounts")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "accounts"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          <ShieldCheck className="h-4 w-4" />
          Contas no App
          <Badge variant="secondary">{activeAccounts.length}</Badge>
        </button>

        <button
          type="button"
          onClick={() => setTab("pending")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "pending"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          <Clock className="h-4 w-4" />
          Solicitações Pendentes
          <Badge variant={pendingRequests.length > 0 ? "warning" : "secondary"}>
            {pendingRequests.length}
          </Badge>
        </button>
      </div>

      {/* ABA 1: Moradores & Inquilinos */}
      {tab === "residents" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome, apartamento, telefone ou e-mail..."
                  className="pl-9"
                />
              </div>

              <Select
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="w-52"
                aria-label="Filtrar por unidade"
              >
                <option value="all">Todas as unidades</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </Select>

              {groupedUnits.length > 0 && !autoExpandAll && (
                <Button type="button" variant="outline" size="sm" onClick={toggleAllUnits}>
                  {allExpanded ? "Recolher todos" : "Expandir todos"}
                </Button>
              )}
            </CardContent>
          </Card>

          {groupedUnits.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                {units.length === 0
                  ? "Nenhuma unidade cadastrada ainda. Cadastre as unidades para gerenciar os moradores."
                  : "Nenhum apartamento ou morador encontrado com os filtros atuais."}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2.5">
              {groupedUnits.map(({ unit, residents: unitResidents }) => {
                const isExpanded = autoExpandAll || expandedUnitIds.has(unit.id);
                const responsible = unitResidents.find((r) => r.isResponsible) ?? null;
                const occupancyLabel =
                  unit.occupancyStatus === "owner_occupied"
                    ? "Proprietário reside"
                    : unit.occupancyStatus === "rented"
                      ? "Alugado"
                      : "Vago";

                return (
                  <Card key={unit.id} className="overflow-hidden">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleUnitExpanded(unit.id)}
                      className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.04]"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                              <Home className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                              Apartamento {unit.label}
                            </span>
                            <Badge variant="secondary">{occupancyLabel}</Badge>
                            <Badge variant={unitResidents.length > 0 ? "default" : "secondary"}>
                              {unitResidents.length}{" "}
                              {unitResidents.length === 1 ? "morador" : "moradores"}
                            </Badge>
                          </div>
                          {responsible && (
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              Responsável:{" "}
                              <strong className="font-medium text-slate-700 dark:text-slate-200">
                                {responsible.fullName}
                              </strong>
                            </p>
                          )}
                        </div>
                      </div>

                      <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                        {isExpanded ? "Ocultar moradores" : "Ver moradores"}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="border-t border-slate-200 bg-slate-50/40 dark:border-white/10 dark:bg-[#0F1623]">
                        {unitResidents.length === 0 ? (
                          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                            <span>Nenhum morador cadastrado neste apartamento ainda.</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!isWritable}
                              onClick={() => {
                                setResState({});
                                setSelectedUnitId(unit.id);
                                setAddResidentOpen(true);
                              }}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Adicionar morador
                            </Button>
                          </div>
                        ) : (
                          <>
                            <div className="divide-y divide-slate-100 bg-white dark:divide-white/[0.06] dark:bg-[#131A26]">
                              {unitResidents.map((item) => (
                                <div
                                  key={item.key}
                                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm transition-colors hover:bg-teal-50/40 dark:hover:bg-white/[0.04]"
                                >
                                  <div className="space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                                        {item.fullName}
                                      </span>
                                      <Badge variant="secondary">{item.roleLabel}</Badge>
                                      {item.isResponsible && (
                                        <Badge
                                          variant={item.isOwnerResponsible ? "default" : "warning"}
                                        >
                                          Responsável
                                        </Badge>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                      {[item.phone, item.email].filter(Boolean).join(" • ") ||
                                        "Sem contato informado"}
                                    </p>
                                  </div>

                                  <div>
                                    {item.residentId ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        {item.occupancyStatus === "rented" && !item.isResponsible && (
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={!isWritable || actionPending}
                                            onClick={() => handleSetResponsible(item.residentId!)}
                                          >
                                            Tornar responsável
                                          </Button>
                                        )}
                                        <Button
                                          type="button"
                                          size="icon"
                                          variant="ghost"
                                          className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                                          disabled={!isWritable || actionPending}
                                          title="Remover morador"
                                          onClick={() => handleRemoveResident(item.residentId!)}
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400 dark:text-slate-500">
                                        Editar na aba Unidades
                                      </span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>

                            <div className="flex justify-end border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 dark:border-white/[0.06] dark:bg-[#0F1623]">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={!isWritable}
                                onClick={() => {
                                  setResState({});
                                  setSelectedUnitId(unit.id);
                                  setAddResidentOpen(true);
                                }}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Adicionar morador neste apartamento
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 2: Contas Ativas no App */}
      {tab === "accounts" && (
        <Card>
          <CardContent className="p-0">
            {activeAccounts.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhum morador criou conta vinculada ainda. Use{" "}
                <strong className="text-slate-800 dark:text-slate-200">Convidar para o app</strong>{" "}
                ou compartilhe o código{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-800 dark:bg-white/10 dark:text-teal-300">
                  {joinCode}
                </code>
                .
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Usuário</th>
                      <th className="px-4 py-3">Unidade</th>
                      <th className="px-4 py-3">Vínculo de acesso</th>
                      <th className="px-5 py-3 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {activeAccounts.map((acc) => (
                      <tr
                        key={acc.id}
                        className="transition-colors hover:bg-teal-50/40 dark:hover:bg-white/[0.04]"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {acc.fullName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{acc.email}</p>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-800 dark:text-slate-200">
                          {acc.unitLabel}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="secondary">
                              {RELATIONSHIP_LABELS[acc.relationship]}
                            </Badge>
                            {acc.roles
                              .filter((r) => r !== "morador")
                              .map((r) => (
                                <Badge key={r} variant={r === "sindico" ? "success" : "default"}>
                                  {ROLE_LABELS[r]}
                                </Badge>
                              ))}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canTransferSindico && !acc.roles.includes("sindico") && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!isWritable || transferPending}
                                onClick={() => handleTransferSindico(acc.userId)}
                              >
                                <Crown className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                                Tornar Síndico
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                              disabled={!isWritable || actionPending}
                              onClick={() => handleRevokeAccount(acc.id)}
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              Desvincular
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ABA 3: Solicitações Pendentes */}
      {tab === "pending" && (
        <Card>
          <CardContent className="p-0">
            {pendingRequests.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma solicitação pendente de aprovação no momento.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-teal-50/40 dark:hover:bg-white/[0.04]"
                  >
                    <div className="text-sm">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {req.fullName}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {req.email} •{" "}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {req.unitLabel}
                        </strong>{" "}
                        • {RELATIONSHIP_LABELS[req.relationship]} •{" "}
                        {formatDateTimeBR(req.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={!isWritable || actionPending}
                        onClick={() => handleReviewRequest(req.id, "approve")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Aprovar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!isWritable || actionPending}
                        onClick={() => handleReviewRequest(req.id, "reject")}
                      >
                        <X className="h-3.5 w-3.5" />
                        Recusar
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modal: + Novo Morador */}
      <Modal
        open={addResidentOpen}
        onClose={() => setAddResidentOpen(false)}
        title="Adicionar morador / inquilino"
        description="Vincule um novo morador a um apartamento existente."
        size="md"
      >
        <form onSubmit={handleAddResidentSubmit} className="space-y-4">
          {resState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {resState.error}
            </div>
          )}

          <div>
            <Label htmlFor="add-res-unit">Unidade *</Label>
            <Select
              id="add-res-unit"
              name="unitId"
              value={effectiveUnitId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedUnitId(nextId);
                const nextUnit = units.find((u) => u.id === nextId);
                if (nextUnit?.occupancyStatus === "rented") {
                  setResRole("inquilino");
                } else {
                  setResRole("familiar");
                  setResResponsible(false);
                }
              }}
              required
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label} (
                  {u.occupancyStatus === "owner_occupied"
                    ? "Proprietário reside"
                    : u.occupancyStatus === "rented"
                      ? "Alugado"
                      : "Vago"}
                  )
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="add-res-name">Nome completo *</Label>
            <Input
              id="add-res-name"
              name="fullName"
              value={resName}
              onChange={(e) => setResName(e.target.value)}
              placeholder="Ex.: Fernanda Souza"
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="add-res-role">Vínculo</Label>
              <Select
                id="add-res-role"
                name="relationship"
                value={resRole}
                onChange={(e) => setResRole(e.target.value as UnitResidentRole)}
              >
                {selectedUnitObj?.occupancyStatus !== "owner_occupied" && (
                  <option value="inquilino">Inquilino</option>
                )}
                <option value="familiar">Familiar / Cônjuge</option>
                <option value="dependente">Dependente</option>
                <option value="morador">Morador</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="add-res-phone">Telefone / WhatsApp</Label>
              <Input
                id="add-res-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                value={resPhone}
                onChange={(e) => setResPhone(formatPhoneMask(e.target.value))}
                placeholder="(11) 98888-8888"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="add-res-email">E-mail (opcional)</Label>
            <Input
              id="add-res-email"
              name="email"
              type="email"
              value={resEmail}
              onChange={(e) => setResEmail(e.target.value)}
              placeholder="morador@exemplo.com"
            />
          </div>

          {selectedUnitObj?.occupancyStatus === "rented" ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <input
                type="checkbox"
                checked={resResponsible}
                onChange={(e) => setResResponsible(e.target.checked)}
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
              <span>
                Definir como <strong>responsável</strong> por esta unidade alugada
              </span>
            </label>
          ) : selectedUnitObj?.occupancyStatus === "owner_occupied" ? (
            <p className="rounded-lg border border-teal-200/70 bg-teal-50 px-3 py-2 text-xs text-teal-800 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-300">
              Neste apartamento o próprio proprietário já é o responsável automaticamente.
            </p>
          ) : (
            <p className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-300">
              Esta unidade está vaga — ao adicionar o morador, ela passará para{" "}
              <strong className="text-slate-900 dark:text-slate-100">Alugado</strong> com este
              morador como responsável.
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            <Button type="button" variant="outline" onClick={() => setAddResidentOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || resPending}>
              <Plus className="h-4 w-4" />
              {resPending ? "Salvando..." : "Adicionar morador"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: + Convidar para o app */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Convidar para criar conta no app"
        description="Gere um link de convite com ativação automática para morador ou equipe."
        size="md"
      >
        <form onSubmit={handleInviteSubmit} className="space-y-4">
          {inviteState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {inviteState.error}
            </div>
          )}
          {inviteState.success && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <p className="font-medium">{inviteState.success}</p>
              {inviteState.inviteLink && (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="max-w-full truncate rounded bg-white px-2 py-1 font-mono text-slate-800 dark:bg-[#0F1623] dark:text-teal-300">
                    {inviteState.inviteLink}
                  </code>
                  <CopyButton value={inviteState.inviteLink} label="Copiar link" />
                </div>
              )}
            </div>
          )}

          <div>
            <Label htmlFor="modal-invite-email">E-mail *</Label>
            <Input
              id="modal-invite-email"
              name="email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
              placeholder="morador@exemplo.com"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="modal-invite-role">Papel *</Label>
              <Select
                id="modal-invite-role"
                name="role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
              >
                <option value="morador">Morador</option>
                <option value="subsindico">Subsíndico</option>
                <option value="zelador">Zelador</option>
                <option value="sindico">Síndico</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="modal-invite-unit">
                Unidade {inviteRole === "morador" ? "*" : "(opcional)"}
              </Label>
              <Select
                id="modal-invite-unit"
                name="unitId"
                value={inviteUnitId}
                onChange={(e) => setInviteUnitId(e.target.value)}
                required={inviteRole === "morador"}
              >
                <option value="">Sem unidade</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {inviteRole === "morador" && (
            <div>
              <Label htmlFor="modal-invite-rel">Vínculo de acesso *</Label>
              <Select
                id="modal-invite-rel"
                name="relationship"
                value={inviteRel}
                onChange={(e) => setInviteRel(e.target.value)}
                required
              >
                <option value="proprietario">Proprietário (vê boletos e ocorrências)</option>
                <option value="inquilino">Inquilino (vê boletos e ocorrências)</option>
                <option value="dependente">Dependente (sem acesso a boletos)</option>
              </Select>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
              Fechar
            </Button>
            <Button type="submit" disabled={!isWritable || invitePending}>
              <MailPlus className="h-4 w-4" />
              {invitePending ? "Gerando..." : "Gerar link de convite"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Alterar Síndico */}
      <Modal
        open={transferSindicoOpen}
        onClose={() => setTransferSindicoOpen(false)}
        title="Alterar Síndico do Condomínio"
        description="Escolha outro morador ou membro com conta ativa neste condomínio. O síndico anterior mantém seu vínculo de morador, se houver."
        size="md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleTransferSindico(targetSindicoUserId);
          }}
          className="space-y-4"
        >
          {transferState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {transferState.error}
            </div>
          )}

          <div>
            <Label htmlFor="transfer-sindico-select">Novo Síndico *</Label>
            <Select
              id="transfer-sindico-select"
              value={targetSindicoUserId}
              onChange={(e) => setTargetSindicoUserId(e.target.value)}
              required
            >
              <option value="">Selecione um morador/membro...</option>
              {sindicoCandidates.map((c) => (
                <option key={c.userId} value={c.userId}>
                  {c.fullName}
                  {c.unitLabels.length > 0 ? ` — ${c.unitLabels.join(", ")}` : ""}
                  {c.roles.includes("sindico") ? " (Síndico atual)" : ""}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTransferSindicoOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || transferPending || !targetSindicoUserId}>
              <Crown className="h-4 w-4" />
              {transferPending ? "Transferindo..." : "Confirmar novo Síndico"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
