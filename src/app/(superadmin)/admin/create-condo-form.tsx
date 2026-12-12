"use client";

import { useActionState, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { createCondominiumAction, type SuperadminActionState } from "@/app/(superadmin)/admin/actions";
import { formatCnpjMask } from "@/lib/input-masks";
import type { Plan } from "@/types/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form-fields";
import { CopyButton } from "@/components/ui/copy-button";

const initialState: SuperadminActionState = {};

export function CreateCondoForm({ plans }: { plans: Plan[] }) {
  const [state, formAction, pending] = useActionState(createCondominiumAction, initialState);
  const [cnpj, setCnpj] = useState("");

  useEffect(() => {
    if (state.success) {
      setCnpj("");
    }
  }, [state.success]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cadastrar novo condomínio</CardTitle>
        <CardDescription>
          Onboarding assistido: cria o tenant, gera código de entrada e opcionalmente o link de
          convite do síndico inicial.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="grid gap-4 md:grid-cols-2">
          {state.error && (
            <div className="md:col-span-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {state.error}
            </div>
          )}

          {state.success && (
            <div className="md:col-span-2 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
              <p className="font-medium">{state.success}</p>
              {state.inviteLink && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-emerald-800 dark:text-emerald-300">Link de convite do síndico:</span>
                  <code className="max-w-full truncate rounded bg-white px-2 py-1 text-xs text-slate-800 dark:bg-[#0F1623] dark:text-teal-300">
                    {state.inviteLink}
                  </code>
                  <CopyButton value={state.inviteLink} label="Copiar convite" />
                </div>
              )}
            </div>
          )}

          <div>
            <Label htmlFor="name">Nome do condomínio *</Label>
            <Input id="name" name="name" required placeholder="Ex.: Residencial Aurora" />
          </div>

          <div>
            <Label htmlFor="cnpj">CNPJ (opcional)</Label>
            <Input
              id="cnpj"
              name="cnpj"
              inputMode="numeric"
              value={cnpj}
              onChange={(e) => setCnpj(formatCnpjMask(e.target.value))}
              placeholder="00.000.000/0001-00"
            />
          </div>

          <div>
            <Label htmlFor="planId">Plano *</Label>
            <Select id="planId" name="planId" required defaultValue={plans[0]?.id ?? ""}>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="status">Status inicial</Label>
            <Select id="status" name="status" defaultValue="trial">
              <option value="trial">Trial</option>
              <option value="active">Ativo</option>
              <option value="suspended">Suspenso</option>
            </Select>
          </div>

          <div>
            <Label htmlFor="maxUnitsOverride">Limite customizado de unidades (opcional)</Label>
            <Input id="maxUnitsOverride" name="maxUnitsOverride" type="number" min={1} placeholder="Usa limite do plano se vazio" />
          </div>

          <div>
            <Label htmlFor="initialSindicoEmail">
              E-mail do síndico inicial (vincula na hora se já tiver conta, ou gera link de convite)
            </Label>
            <Input id="initialSindicoEmail" name="initialSindicoEmail" type="email" placeholder="sindico@exemplo.com" />
          </div>

          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                name="assignSelfAsSindico"
                defaultChecked
                className="h-4 w-4 accent-teal-600 dark:accent-teal-400"
              />
              <span>Vincular minha conta como <strong>Síndico</strong> deste condomínio</span>
            </label>
            <Button type="submit" disabled={pending}>
              <Plus className="h-4 w-4" />
              {pending ? "Cadastrando..." : "Criar condomínio"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
