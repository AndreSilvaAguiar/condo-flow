"use client";

import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import type { OccupancyStatus, UnitResidentRole } from "@/types/domain";
import { formatPhoneMask } from "@/lib/input-masks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form-fields";

export interface EditableResidentRow {
  localKey: string;
  fullName: string;
  email: string;
  phone: string;
  relationship: UnitResidentRole;
  isResponsible: boolean;
}

export function createEmptyResidentRow(
  occupancyStatus: OccupancyStatus,
  isResponsible: boolean
): EditableResidentRow {
  return {
    localKey: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fullName: "",
    email: "",
    phone: "",
    relationship: occupancyStatus === "rented" ? "inquilino" : "familiar",
    isResponsible,
  };
}

export function UnitResidentsEditor({
  occupancyStatus,
  ownerName,
  residents,
  onChange,
  disabled,
  radioGroupName,
}: {
  occupancyStatus: OccupancyStatus;
  ownerName: string;
  residents: EditableResidentRow[];
  onChange: (next: EditableResidentRow[]) => void;
  disabled: boolean;
  radioGroupName: string;
}) {
  const isRented = occupancyStatus === "rented";
  const isOwnerOccupied = occupancyStatus === "owner_occupied";

  function handleAdd() {
    const shouldBeResponsible = isRented && !residents.some((r) => r.isResponsible);
    onChange([...residents, createEmptyResidentRow(occupancyStatus, shouldBeResponsible)]);
  }

  function handleUpdate(localKey: string, patch: Partial<EditableResidentRow>) {
    onChange(
      residents.map((r) => (r.localKey === localKey ? { ...r, ...patch } : r))
    );
  }

  function handleSetResponsible(localKey: string) {
    onChange(
      residents.map((r) => ({
        ...r,
        isResponsible: r.localKey === localKey,
      }))
    );
  }

  function handleRemove(localKey: string) {
    const remaining = residents.filter((r) => r.localKey !== localKey);
    if (isRented && remaining.length > 0 && !remaining.some((r) => r.isResponsible)) {
      remaining[0] = { ...remaining[0]!, isResponsible: true };
    }
    onChange(remaining);
  }

  // Serializa apenas linhas preenchidas (ou todas se rented, para validação server-side)
  const serialized = JSON.stringify(
    residents
      .filter((r) => r.fullName.trim().length > 0 || isRented)
      .map((r) => ({
        fullName: r.fullName,
        email: r.email,
        phone: r.phone,
        relationship: r.relationship,
        isResponsible: isRented ? r.isResponsible : false,
      }))
  );

  if (occupancyStatus === "vacant") {
    return (
      <>
        <input type="hidden" name="residentsJson" value="[]" />
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-400">
          Imóvel marcado como <strong className="text-slate-900 dark:text-slate-100">vago</strong>{" "}
          — nenhum morador ativo vinculado.
        </div>
      </>
    );
  }

  return (
    <div
      className={
        isRented
          ? "space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10"
          : "space-y-3 rounded-lg border border-teal-200 bg-teal-50/40 p-3.5 dark:border-teal-500/30 dark:bg-teal-500/10"
      }
    >
      <input type="hidden" name="residentsJson" value={serialized} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p
            className={
              isRented
                ? "text-xs font-semibold uppercase tracking-wider text-amber-900 dark:text-amber-300"
                : "text-xs font-semibold uppercase tracking-wider text-teal-900 dark:text-teal-300"
            }
          >
            {isRented
              ? `Moradores atuais (${residents.length}) — selecione 1 responsável`
              : `Moradores da unidade (${residents.length + 1})`}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {isOwnerOccupied
              ? "Como o proprietário reside no imóvel, ele é automaticamente o responsável."
              : "Você pode cadastrar vários moradores e marcar qual deles é o responsável pela unidade."}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleAdd}
          disabled={disabled}
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar morador
        </Button>
      </div>

      {/* Proprietário fixo como responsável quando owner_occupied */}
      {isOwnerOccupied && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-white px-3 py-2.5 text-xs dark:border-teal-500/30 dark:bg-[#131A26]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {ownerName.trim() || "Proprietário (preencha o nome acima)"}
            </span>
          </div>
          <Badge variant="default">Responsável (Proprietário)</Badge>
        </div>
      )}

      {/* Lista dinâmica de moradores */}
      {residents.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {isOwnerOccupied
            ? 'Nenhum outro morador adicional (cônjuge, filhos ou dependentes). Clique em "Adicionar morador" se houver.'
            : 'Clique em "Adicionar morador" para cadastrar os moradores deste imóvel alugado.'}
        </p>
      ) : (
        <div className="space-y-3">
          {residents.map((res, idx) => (
            <div
              key={res.localKey}
              className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#131A26]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {isOwnerOccupied ? `Outro morador #${idx + 1}` : `Morador #${idx + 1}`}
                  </span>
                  {isRented && res.isResponsible && (
                    <Badge variant="warning">Responsável</Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {isRented && (
                    <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-200 dark:hover:bg-white/[0.06]">
                      <input
                        type="radio"
                        name={radioGroupName}
                        checked={res.isResponsible}
                        onChange={() => handleSetResponsible(res.localKey)}
                        disabled={disabled}
                        className="accent-teal-700 dark:accent-teal-400"
                      />
                      Responsável
                    </label>
                  )}
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                    onClick={() => handleRemove(res.localKey)}
                    disabled={disabled || (isRented && residents.length === 1)}
                    title="Remover morador"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="sm:col-span-2 lg:col-span-1">
                  <Label className="text-xs">Nome completo *</Label>
                  <Input
                    value={res.fullName}
                    onChange={(e) => handleUpdate(res.localKey, { fullName: e.target.value })}
                    placeholder="Ex.: Fernanda Souza"
                    required
                    disabled={disabled}
                  />
                </div>
                <div>
                  <Label className="text-xs">Vínculo</Label>
                  <Select
                    value={res.relationship}
                    onChange={(e) =>
                      handleUpdate(res.localKey, {
                        relationship: e.target.value as UnitResidentRole,
                      })
                    }
                    disabled={disabled}
                  >
                    {isRented && <option value="inquilino">Inquilino</option>}
                    <option value="familiar">Familiar / Cônjuge</option>
                    <option value="dependente">Dependente</option>
                    <option value="morador">Morador</option>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Telefone / WhatsApp</Label>
                  <Input
                    type="tel"
                    inputMode="tel"
                    value={res.phone}
                    onChange={(e) =>
                      handleUpdate(res.localKey, { phone: formatPhoneMask(e.target.value) })
                    }
                    placeholder="(11) 98888-8888"
                    disabled={disabled}
                  />
                </div>
                <div>
                  <Label className="text-xs">E-mail (opcional)</Label>
                  <Input
                    type="email"
                    value={res.email}
                    onChange={(e) => handleUpdate(res.localKey, { email: e.target.value })}
                    placeholder="morador@exemplo.com"
                    disabled={disabled}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
