"use client";

import { useMemo, useState, useTransition } from "react";
import { Building, Building2, Layers, Pencil, Plus, Save, Search, Upload } from "lucide-react";
import {
  createBlockAction,
  createUnitAction,
  importUnitsCsvAction,
  updateUnitAction,
  type UnitsActionState,
} from "@/app/(app)/c/[condoSlug]/units/actions";
import {
  createEmptyResidentRow,
  UnitResidentsEditor,
  type EditableResidentRow,
} from "@/app/(app)/c/[condoSlug]/units/unit-residents-editor";
import {
  OCCUPANCY_STATUS_LABELS,
  type OccupancyStatus,
  type UnitResidentRole,
} from "@/types/domain";
import { formatPhoneMask } from "@/lib/input-masks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface UnitTableResident {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  relationship: UnitResidentRole;
  isResponsible: boolean;
}

export interface UnitTableItem {
  id: string;
  blockId: string | null;
  blockName: string | null;
  identifier: string;
  floor: string | null;
  label: string;
  occupancyStatus: OccupancyStatus;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  residents: UnitTableResident[];
  activeAccountsCount: number;
}

function mapResidentsForForm(
  occupancy: OccupancyStatus,
  residents: UnitTableResident[]
): EditableResidentRow[] {
  return residents.map((r) => ({
    localKey: r.id,
    fullName: r.fullName,
    email: r.email ?? "",
    phone: formatPhoneMask(r.phone ?? ""),
    relationship:
      occupancy !== "rented" && r.relationship === "inquilino" ? "morador" : r.relationship,
    isResponsible: occupancy === "rented" ? r.isResponsible : false,
  }));
}

function UnitFormModalContent({
  condoSlug,
  mode,
  unit,
  blocks,
  isWritable,
  onSuccess,
  onCancel,
}: {
  condoSlug: string;
  mode: "create" | "edit";
  unit?: UnitTableItem;
  blocks: Array<{ id: string; name: string }>;
  isWritable: boolean;
  onSuccess: () => void;
  onCancel: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<UnitsActionState>({});

  const [blockId, setBlockId] = useState(unit?.blockId ?? "");
  const [identifier, setIdentifier] = useState(unit?.identifier ?? "");
  const [floor, setFloor] = useState(unit?.floor ?? "");
  const [occupancy, setOccupancy] = useState<OccupancyStatus>(
    unit?.occupancyStatus ?? "owner_occupied"
  );
  const [ownerName, setOwnerName] = useState(unit?.ownerName ?? "");
  const [ownerPhone, setOwnerPhone] = useState(formatPhoneMask(unit?.ownerPhone ?? ""));
  const [ownerEmail, setOwnerEmail] = useState(unit?.ownerEmail ?? "");
  const [residents, setResidents] = useState<EditableResidentRow[]>(() =>
    unit ? mapResidentsForForm(unit.occupancyStatus, unit.residents) : []
  );

  function handleOccupancyChange(nextStatus: OccupancyStatus) {
    setOccupancy(nextStatus);
    if (nextStatus === "rented") {
      if (residents.length === 0) {
        setResidents([createEmptyResidentRow("rented", true)]);
      } else if (!residents.some((r) => r.isResponsible)) {
        setResidents(residents.map((r, i) => ({ ...r, isResponsible: i === 0 })));
      }
    } else if (nextStatus === "owner_occupied") {
      setResidents(
        residents.map((r) => ({
          ...r,
          relationship: r.relationship === "inquilino" ? "morador" : r.relationship,
          isResponsible: false,
        }))
      );
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const result =
        mode === "create"
          ? await createUnitAction(condoSlug, {}, formData)
          : await updateUnitAction(condoSlug, {}, formData);
      setState(result);
      if (result.success) {
        onSuccess();
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {mode === "edit" && unit && <input type="hidden" name="unitId" value={unit.id} />}

      {state.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {state.error}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <Label htmlFor="unit-modal-block">Bloco</Label>
          <Select
            id="unit-modal-block"
            name="blockId"
            value={blockId}
            onChange={(e) => setBlockId(e.target.value)}
            disabled={!isWritable}
          >
            <option value="">Sem bloco</option>
            {blocks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="unit-modal-id">Unidade *</Label>
          <Input
            id="unit-modal-id"
            name="identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Ex.: 101"
            required
            disabled={!isWritable}
          />
        </div>
        <div>
          <Label htmlFor="unit-modal-floor">Andar</Label>
          <Input
            id="unit-modal-floor"
            name="floor"
            value={floor}
            onChange={(e) => setFloor(e.target.value)}
            placeholder="Ex.: 1º"
            disabled={!isWritable}
          />
        </div>
        <div>
          <Label htmlFor="unit-modal-occ">Situação *</Label>
          <Select
            id="unit-modal-occ"
            name="occupancyStatus"
            value={occupancy}
            onChange={(e) => handleOccupancyChange(e.target.value as OccupancyStatus)}
            disabled={!isWritable}
          >
            <option value="owner_occupied">Proprietário reside</option>
            <option value="rented">Alugado (inquilino)</option>
            <option value="vacant">Vago / Desocupado</option>
          </Select>
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-[#0F1623]">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Proprietário
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="unit-modal-owner-name">Nome do proprietário</Label>
            <Input
              id="unit-modal-owner-name"
              name="ownerName"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Ex.: Carlos Eduardo"
              disabled={!isWritable}
            />
          </div>
          <div>
            <Label htmlFor="unit-modal-owner-phone">Telefone / WhatsApp</Label>
            <Input
              id="unit-modal-owner-phone"
              name="ownerPhone"
              type="tel"
              inputMode="tel"
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(formatPhoneMask(e.target.value))}
              placeholder="(11) 99999-9999"
              disabled={!isWritable}
            />
          </div>
          <div>
            <Label htmlFor="unit-modal-owner-email">E-mail (opcional)</Label>
            <Input
              id="unit-modal-owner-email"
              name="ownerEmail"
              type="email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="proprietario@exemplo.com"
              disabled={!isWritable}
            />
          </div>
        </div>
      </div>

      <UnitResidentsEditor
        occupancyStatus={occupancy}
        ownerName={ownerName}
        residents={residents}
        onChange={setResidents}
        disabled={!isWritable}
        radioGroupName={mode === "edit" && unit ? `modal-resp-${unit.id}` : "modal-resp-create"}
      />

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!isWritable || pending}>
          {mode === "create" ? <Plus className="h-4 w-4" /> : <Save className="h-4 w-4" />}
          {pending
            ? "Salvando..."
            : mode === "create"
              ? "Cadastrar unidade"
              : "Salvar alterações"}
        </Button>
      </div>
    </form>
  );
}

export function UnitsWorkspace({
  condoSlug,
  units,
  blocks,
  maxUnits,
  isWritable,
}: {
  condoSlug: string;
  units: UnitTableItem[];
  blocks: Array<{ id: string; name: string }>;
  maxUnits: number;
  isWritable: boolean;
}) {
  const [search, setSearch] = useState("");
  const [blockFilter, setBlockFilter] = useState("all");
  const [occupancyFilter, setOccupancyFilter] = useState<"all" | OccupancyStatus>("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitTableItem | null>(null);
  const [blocksOpen, setBlocksOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);

  const [blockName, setBlockName] = useState("");
  const [blockState, setBlockState] = useState<UnitsActionState>({});
  const [blockPending, startBlockTransition] = useTransition();

  const [csvText, setCsvText] = useState("");
  const [csvState, setCsvState] = useState<UnitsActionState>({});
  const [csvPending, startCsvTransition] = useTransition();

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((u) => {
      if (blockFilter !== "all") {
        if (blockFilter === "none" && u.blockId !== null) return false;
        if (blockFilter !== "none" && u.blockId !== blockFilter) return false;
      }
      if (occupancyFilter !== "all" && u.occupancyStatus !== occupancyFilter) return false;
      if (!q) return true;
      const haystack = [
        u.label,
        u.identifier,
        u.ownerName ?? "",
        ...u.residents.map((r) => r.fullName),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [units, search, blockFilter, occupancyFilter]);

  function handleCreateBlock(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startBlockTransition(async () => {
      const res = await createBlockAction(condoSlug, {}, formData);
      setBlockState(res);
      if (res.success) {
        setBlockName("");
      }
    });
  }

  function handleImportCsv(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startCsvTransition(async () => {
      const res = await importUnitsCsvAction(condoSlug, {}, formData);
      setCsvState(res);
      if (res.success) {
        setCsvText("");
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header limpo com ações sob demanda */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Unidades
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              {units.length}
            </strong>{" "}
            de{" "}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">{maxUnits}</strong>{" "}
            unidades cadastradas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setBlockState({});
              setBlocksOpen(true);
            }}
          >
            <Layers className="h-4 w-4" />
            Blocos ({blocks.length})
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setCsvState({});
              setCsvOpen(true);
            }}
            disabled={!isWritable}
          >
            <Upload className="h-4 w-4" />
            Importar CSV
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => setCreateOpen(true)}
            disabled={!isWritable}
          >
            <Plus className="h-4 w-4" />
            Nova unidade
          </Button>
        </div>
      </div>

      {/* Barra de filtros compacta */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por apartamento, proprietário ou morador..."
              className="pl-9"
            />
          </div>

          {blocks.length > 0 && (
            <Select
              value={blockFilter}
              onChange={(e) => setBlockFilter(e.target.value)}
              className="w-44"
              aria-label="Filtrar por bloco"
            >
              <option value="all">Todos os blocos</option>
              <option value="none">Sem bloco</option>
              {blocks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}

          <Select
            value={occupancyFilter}
            onChange={(e) => setOccupancyFilter(e.target.value as "all" | OccupancyStatus)}
            className="w-48"
            aria-label="Filtrar por situação"
          >
            <option value="all">Todas as situações</option>
            <option value="owner_occupied">Proprietário reside</option>
            <option value="rented">Alugado (inquilino)</option>
            <option value="vacant">Vago / Desocupado</option>
          </Select>
        </CardContent>
      </Card>

      {/* Tabela limpa de unidades */}
      <Card>
        <CardContent className="p-0">
          {filteredUnits.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <Building2 className="mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {units.length === 0
                  ? "Nenhuma unidade cadastrada ainda"
                  : "Nenhuma unidade encontrada para este filtro"}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {units.length === 0
                  ? 'Clique em "Nova unidade" ou "Importar CSV" no topo para começar.'
                  : "Tente limpar a busca ou alterar os filtros."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Unidade</th>
                    <th className="px-4 py-3">Situação</th>
                    <th className="px-4 py-3">Proprietário</th>
                    <th className="px-4 py-3">Responsável & Moradores</th>
                    <th className="px-4 py-3">App</th>
                    <th className="px-5 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredUnits.map((unit) => {
                    const responsibleTenant = unit.residents.find((r) => r.isResponsible);
                    const totalResidents =
                      unit.occupancyStatus === "vacant"
                        ? 0
                        : unit.occupancyStatus === "owner_occupied"
                          ? 1 + unit.residents.length
                          : unit.residents.length;

                    return (
                      <tr
                        key={unit.id}
                        className="transition-colors hover:bg-teal-50/40 dark:hover:bg-white/[0.04]"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {unit.label}
                          </p>
                          {unit.floor && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Andar: {unit.floor}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <Badge
                            variant={
                              unit.occupancyStatus === "owner_occupied"
                                ? "default"
                                : unit.occupancyStatus === "rented"
                                  ? "warning"
                                  : "secondary"
                            }
                          >
                            {OCCUPANCY_STATUS_LABELS[unit.occupancyStatus]}
                          </Badge>
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {unit.ownerName || (
                              <span className="text-slate-400 dark:text-slate-500">
                                Não informado
                              </span>
                            )}
                          </p>
                          {unit.ownerPhone && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {unit.ownerPhone}
                            </p>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          {unit.occupancyStatus === "vacant" ? (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              Imóvel vago
                            </span>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-medium text-slate-900 dark:text-slate-100">
                                  {unit.occupancyStatus === "owner_occupied"
                                    ? unit.ownerName || "Proprietário"
                                    : responsibleTenant?.fullName || "Sem responsável"}
                                </span>
                                <Badge
                                  variant={
                                    unit.occupancyStatus === "owner_occupied"
                                      ? "default"
                                      : "warning"
                                  }
                                >
                                  Responsável
                                </Badge>
                              </div>
                              {totalResidents > 1 && (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  + {totalResidents - 1} outro(s) morador(es)
                                </p>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          <Badge variant={unit.activeAccountsCount > 0 ? "success" : "secondary"}>
                            {unit.activeAccountsCount > 0
                              ? `${unit.activeAccountsCount} conta(s)`
                              : "Sem conta"}
                          </Badge>
                        </td>

                        <td className="px-5 py-3.5 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setEditingUnit(unit)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Editar
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal: Nova Unidade */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nova unidade"
        description="Cadastre o apartamento/casa, proprietário, situação de ocupação e moradores."
        size="xl"
      >
        <UnitFormModalContent
          condoSlug={condoSlug}
          mode="create"
          blocks={blocks}
          isWritable={isWritable}
          onSuccess={() => setCreateOpen(false)}
          onCancel={() => setCreateOpen(false)}
        />
      </Modal>

      {/* Modal: Editar Unidade */}
      <Modal
        open={Boolean(editingUnit)}
        onClose={() => setEditingUnit(null)}
        title={editingUnit ? `Editar unidade — ${editingUnit.label}` : "Editar unidade"}
        description="Atualize proprietário, ocupação, moradores e quem é o responsável."
        size="xl"
      >
        {editingUnit && (
          <UnitFormModalContent
            key={editingUnit.id}
            condoSlug={condoSlug}
            mode="edit"
            unit={editingUnit}
            blocks={blocks}
            isWritable={isWritable}
            onSuccess={() => setEditingUnit(null)}
            onCancel={() => setEditingUnit(null)}
          />
        )}
      </Modal>

      {/* Modal: Gerenciar Blocos */}
      <Modal
        open={blocksOpen}
        onClose={() => setBlocksOpen(false)}
        title="Blocos e Torres"
        description="Blocos são opcionais. Útil para condomínios com mais de uma torre."
        size="md"
      >
        <div className="space-y-4">
          <form onSubmit={handleCreateBlock} className="space-y-3">
            {blockState.error && (
              <p className="text-xs text-red-600 dark:text-red-400">{blockState.error}</p>
            )}
            {blockState.success && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                {blockState.success}
              </p>
            )}
            <Label htmlFor="modal-block-name">Adicionar novo bloco</Label>
            <div className="flex gap-2">
              <Input
                id="modal-block-name"
                name="name"
                value={blockName}
                onChange={(e) => setBlockName(e.target.value)}
                placeholder="Ex.: Torre A"
                required
                disabled={!isWritable}
              />
              <Button type="submit" disabled={!isWritable || blockPending}>
                <Plus className="h-4 w-4" />
                Criar
              </Button>
            </div>
          </form>

          <div className="border-t border-slate-100 pt-3 dark:border-white/10">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Blocos cadastrados ({blocks.length})
            </p>
            {blocks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nenhum bloco cadastrado (torre única).
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {blocks.map((b) => (
                  <Badge key={b.id} variant="secondary" className="gap-1.5 px-3 py-1">
                    <Building className="h-3 w-3" />
                    {b.name}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Modal: Importação CSV */}
      <Modal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Importar unidades em lote (CSV)"
        description="Cole linhas no formato bloco,unidade,andar (deixe o bloco vazio para torre única)."
        size="lg"
      >
        <form onSubmit={handleImportCsv} className="space-y-4">
          {csvState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {csvState.error}
            </div>
          )}
          {csvState.success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              {csvState.success}
            </div>
          )}
          {csvState.details && csvState.details.length > 0 && (
            <ul className="list-disc space-y-0.5 rounded-lg border border-amber-200 bg-amber-50/70 py-2 pl-7 pr-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              {csvState.details.slice(0, 6).map((d, idx) => (
                <li key={idx}>{d}</li>
              ))}
            </ul>
          )}

          <Textarea
            name="csvText"
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            disabled={!isWritable}
            placeholder={"bloco,unidade,andar\nTorre A,101,1º\nTorre A,102,1º\nTorre B,201,2º"}
            rows={7}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCsvOpen(false)}>
              Fechar
            </Button>
            <Button type="submit" disabled={!isWritable || csvPending}>
              <Upload className="h-4 w-4" />
              {csvPending ? "Importando..." : "Importar unidades"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
