"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Building2, Search } from "lucide-react";
import {
  lookupCondoByJoinCodeAction,
  submitJoinRequestAction,
  type AuthActionState,
} from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/form-fields";

const initialState: AuthActionState = {};

export function JoinCondoForm({
  initialCode,
  isAuthenticated,
}: {
  initialCode?: string;
  isAuthenticated: boolean;
}) {
  const [joinCode, setJoinCode] = useState(initialCode ?? "");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [foundCondo, setFoundCondo] = useState<{
    condo: { id: string; name: string };
    units: Array<{ id: string; label: string }>;
  } | null>(null);
  const [isLookingUp, startLookup] = useTransition();
  const [state, formAction, pending] = useActionState(submitJoinRequestAction, initialState);

  function handleLookup() {
    setLookupError(null);
    startLookup(async () => {
      const res = await lookupCondoByJoinCodeAction(joinCode);
      if ("error" in res && res.error) {
        setFoundCondo(null);
        setLookupError(res.error);
      } else if ("condo" in res && res.condo) {
        setFoundCondo({ condo: res.condo, units: res.units ?? [] });
      }
    });
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/20">
          <Building2 className="h-6 w-6" />
        </div>
        <CardTitle className="text-xl">Solicitar acesso ao condomínio</CardTitle>
        <CardDescription>
          Digite o código fornecido pelo síndico, escolha sua unidade e aguarde a aprovação.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!isAuthenticated && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            Para enviar a solicitação, primeiro{" "}
            <Link
              href={`/login?next=${encodeURIComponent(joinCode ? `/join?code=${joinCode}` : "/join")}`}
              className="font-semibold underline"
            >
              entre na sua conta
            </Link>{" "}
            ou{" "}
            <Link
              href={`/signup?next=${encodeURIComponent(joinCode ? `/join?code=${joinCode}` : "/join")}`}
              className="font-semibold underline"
            >
              crie um cadastro
            </Link>
            .
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="joinCodeInput">Código do condomínio</Label>
          <div className="flex gap-2">
            <Input
              id="joinCodeInput"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Ex.: AURORA-2026"
            />
            <Button type="button" variant="secondary" onClick={handleLookup} disabled={isLookingUp}>
              <Search className="h-4 w-4" />
              {isLookingUp ? "Buscando..." : "Buscar"}
            </Button>
          </div>
          {lookupError && <p className="text-xs text-red-600 dark:text-red-400">{lookupError}</p>}
        </div>

        {foundCondo && (
          <form action={formAction} className="space-y-4 border-t border-slate-200 pt-4 dark:border-white/10">
            <input type="hidden" name="joinCode" value={joinCode} />

            <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-900 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
              Condomínio encontrado: <strong>{foundCondo.condo.name}</strong>
            </div>

            {state.error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                {state.error}
              </div>
            )}

            {foundCondo.units.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Este condomínio ainda não possui unidades cadastradas. Entre em contato com o síndico.
              </p>
            ) : (
              <>
                <div>
                  <Label htmlFor="unitId">Sua unidade</Label>
                  <Select id="unitId" name="unitId" required defaultValue="">
                    <option value="" disabled>
                      Selecione sua unidade...
                    </option>
                    {foundCondo.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.label}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="relationship">Tipo de vínculo</Label>
                  <Select id="relationship" name="relationship" required defaultValue="proprietario">
                    <option value="proprietario">Proprietário</option>
                    <option value="inquilino">Inquilino</option>
                    <option value="dependente">Dependente (sem acesso a boletos)</option>
                  </Select>
                </div>

                <Button type="submit" className="w-full" disabled={pending || !isAuthenticated}>
                  {pending ? "Enviando..." : "Enviar solicitação para aprovação"}
                </Button>
              </>
            )}
          </form>
        )}

        <div className="text-center text-sm text-slate-600 dark:text-slate-400">
          <Link href="/select-context" className="font-medium text-teal-700 hover:underline dark:text-teal-400">
            Voltar para meus condomínios
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
