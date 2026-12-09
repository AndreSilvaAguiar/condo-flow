"use client";

import { useMemo, useState, useTransition } from "react";
import {
  Check,
  Clock,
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
  type ResidentActionState,
} from "@/app/(app)/c/[condoSlug]/residents/actions";
import {
  RELATIONSHIP_LABELS,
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
  fullName: string;
  email: string | null;
  unitLabel: string;
  relationship: UnitRelationship;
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
  initialTab,
  units,
  residents,
  activeAccounts,
  pendingRequests,
}: {
  condoSlug: string;
  joinCode: string;
  joinUrl: string;
  isWritable: boolean;
  initialTab: ActiveTab;
  units: ResidentUnitOption[];
  residents: DirectoryResidentItem[];
  activeAccounts: ActiveAccountItem[];
  pendingRequests: PendingRequestItem[];
}) {
  const [tab, setTab] = useState<ActiveTab>(initialTab);
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("all");

  const [addResidentOpen, setAddResidentOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);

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

  const selectedUnitObj = units.find((u) => u.id === selectedUnitId);

  const filteredResidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return residents.filter((r) => {
      if (unitFilter !== "all" && r.unitId !== unitFilter) return false;
      if (!q) return true;
      return `${r.fullName} ${r.unitLabel} ${r.email ?? ""} ${r.phone ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [residents, search, unitFilter]);

  function handleAddResidentSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("isResponsible", resResponsible ? "true" : "false");

    startResTransition(async () => {
      const result = await addResidentToUnitAction(condoSlug, {}, formData);
      setResState(result);
      if (result.success) {
        setResName("");
        setResPhone("");
        setResEmail("");
        setResResponsible(false);
        setAddResidentOpen(false);
      }
    });
  }

  function handleInviteSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startInviteTransition(async () => {
      const result = await createInvitationAction(condoSlug, {}, formData);
      setInviteState(result);
      if (result.success) {
        setInviteEmail("");
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header limpo com ações em modal */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Moradores & Acessos
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Cadastre moradores e inquilinos, defina o responsável e gerencie acessos ao app.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <span className="text-slate-500">Código:</span>
            <code className="font-mono font-semibold text-teal-800">{joinCode}</code>
            <CopyButton value={joinUrl} label="Link" />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setResState({});
              setAddResidentOpen(true);
            }}
            disabled={!isWritable || units.length === 0}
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

      {/* Navegação por Abas */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("residents")}
          className={cn(
            "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer",
            tab === "residents"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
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
            "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer",
            tab === "accounts"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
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
            "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer",
            tab === "pending"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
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
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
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
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {filteredResidents.length === 0 ? (
                <div className="px-6 py-12 text-center text-sm text-slate-500">
                  Nenhum morador encontrado. Clique em <strong>Novo morador</strong> para cadastrar.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3">Morador</th>
                        <th className="px-4 py-3">Unidade</th>
                        <th className="px-4 py-3">Vínculo</th>
                        <th className="px-4 py-3">Contato</th>
                        <th className="px-5 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredResidents.map((item) => (
                        <tr key={item.key} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-900">{item.fullName}</span>
                              {item.isResponsible && (
                                <Badge variant={item.isOwnerResponsible ? "default" : "warning"}>
                                  Responsável
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-800">
                            {item.unitLabel}
                          </td>
                          <td className="px-4 py-3.5">
                            <Badge variant="secondary">{item.roleLabel}</Badge>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-slate-600">
                            {[item.phone, item.email].filter(Boolean).join(" • ") || "—"}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            {item.residentId ? (
                              <div className="inline-flex items-center gap-1.5">
                                {item.occupancyStatus === "rented" && !item.isResponsible && (
                                  <form
                                    action={setResponsibleResidentAction.bind(null, condoSlug)}
                                  >
                                    <input
                                      type="hidden"
                                      name="residentId"
                                      value={item.residentId}
                                    />
                                    <Button
                                      type="submit"
                                      size="sm"
                                      variant="outline"
                                      disabled={!isWritable}
                                    >
                                      Tornar responsável
                                    </Button>
                                  </form>
                                )}
                                <form action={removeResidentFromUnitAction.bind(null, condoSlug)}>
                                  <input
                                    type="hidden"
                                    name="residentId"
                                    value={item.residentId}
                                  />
                                  <Button
                                    type="submit"
                                    size="icon"
                                    variant="ghost"
                                    className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                                    disabled={!isWritable}
                                    title="Remover morador"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </form>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">
                                Editar na aba Unidades
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ABA 2: Contas Ativas no App */}
      {tab === "accounts" && (
        <Card>
          <CardContent className="p-0">
            {activeAccounts.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Nenhum morador criou conta vinculada ainda. Use{" "}
                <strong>Convidar para o app</strong> ou compartilhe o código{" "}
                <code className="font-mono font-semibold">{joinCode}</code>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Usuário</th>
                      <th className="px-4 py-3">Unidade</th>
                      <th className="px-4 py-3">Vínculo de acesso</th>
                      <th className="px-5 py-3 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeAccounts.map((acc) => (
                      <tr key={acc.id}>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{acc.fullName}</p>
                          <p className="text-xs text-slate-500">{acc.email}</p>
                        </td>
                        <td className="px-4 py-3.5 font-medium text-slate-800">{acc.unitLabel}</td>
                        <td className="px-4 py-3.5">
                          <Badge variant="secondary">
                            {RELATIONSHIP_LABELS[acc.relationship]}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <form action={revokeUnitMembershipAction.bind(null, condoSlug)}>
                            <input type="hidden" name="membershipId" value={acc.id} />
                            <Button
                              type="submit"
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                              disabled={!isWritable}
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              Desvincular
                            </Button>
                          </form>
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
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Nenhuma solicitação pendente de aprovação no momento.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                  >
                    <div className="text-sm">
                      <p className="font-semibold text-slate-900">{req.fullName}</p>
                      <p className="text-xs text-slate-600">
                        {req.email} • <strong>{req.unitLabel}</strong> •{" "}
                        {RELATIONSHIP_LABELS[req.relationship]} •{" "}
                        {formatDateTimeBR(req.createdAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <form action={reviewUnitRequestAction.bind(null, condoSlug)}>
                        <input type="hidden" name="membershipId" value={req.id} />
                        <input type="hidden" name="decision" value="approve" />
                        <Button type="submit" size="sm" disabled={!isWritable}>
                          <Check className="h-3.5 w-3.5" />
                          Aprovar
                        </Button>
                      </form>
                      <form action={reviewUnitRequestAction.bind(null, condoSlug)}>
                        <input type="hidden" name="membershipId" value={req.id} />
                        <input type="hidden" name="decision" value="reject" />
                        <Button type="submit" size="sm" variant="outline" disabled={!isWritable}>
                          <X className="h-3.5 w-3.5" />
                          Recusar
                        </Button>
                      </form>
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
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {resState.error}
            </div>
          )}

          <div>
            <Label htmlFor="add-res-unit">Unidade *</Label>
            <Select
              id="add-res-unit"
              name="unitId"
              value={selectedUnitId}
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
            <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              <input
                type="checkbox"
                checked={resResponsible}
                onChange={(e) => setResResponsible(e.target.checked)}
                className="h-4 w-4 accent-teal-700"
              />
              <span>Definir como <strong>responsável</strong> por esta unidade alugada</span>
            </label>
          ) : selectedUnitObj?.occupancyStatus === "owner_occupied" ? (
            <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">
              Neste apartamento o próprio proprietário já é o responsável automaticamente.
            </p>
          ) : (
            <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
              Esta unidade está vaga — ao adicionar o morador, ela passará para{" "}
              <strong>Alugado</strong> com este morador como responsável.
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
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
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
              {inviteState.error}
            </div>
          )}
          {inviteState.success && (
            <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <p className="font-medium">{inviteState.success}</p>
              {inviteState.inviteLink && (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="max-w-full truncate rounded bg-white px-2 py-1">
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

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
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
    </div>
  );
}
