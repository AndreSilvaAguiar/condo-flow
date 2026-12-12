import Link from "next/link";
import { ArrowLeft, Building2, ExternalLink, Shield } from "lucide-react";

export const dynamic = "force-dynamic";
import { BRAND } from "@/config/brand";
import { requireSuperadmin } from "@/modules/tenancy/context";
import { updateCondominiumStatusAction } from "@/app/(superadmin)/admin/actions";
import { CreateCondoForm } from "@/app/(superadmin)/admin/create-condo-form";
import { CONDO_STATUS_LABELS, type CondoStatus, type Plan } from "@/types/domain";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Select } from "@/components/ui/form-fields";

export default async function SuperadminPage() {
  const { supabase, profile } = await requireSuperadmin();

  const [plansRes, condosRes, unitsRes] = await Promise.all([
    supabase
      .from("plans")
      .select("id, code, name, max_units, max_storage_mb, active")
      .order("max_units", { ascending: true }),
    supabase
      .from("condominiums")
      .select(
        "id, name, slug, join_code, status, plan_id, max_units_override, plan:plans(id, name, max_units)"
      )
      .order("created_at", { ascending: false }),
    supabase.from("units").select("condominium_id").eq("active", true),
  ]);

  const plans = (plansRes.data ?? []) as Plan[];
  const unitCounts = new Map<string, number>();
  for (const row of unitsRes.data ?? []) {
    const cid = row.condominium_id as string;
    unitCounts.set(cid, (unitCounts.get(cid) ?? 0) + 1);
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-12 dark:bg-[#0B0F17]">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0F172A] text-slate-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/40">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white md:text-xl">
                {BRAND.name} — Painel Superadmin
              </h1>
              <p className="text-xs text-slate-400">
                Operador: {profile.full_name} ({profile.email})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/select-context"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4 text-slate-300" />
              Voltar aos meus condomínios
            </Link>
            <ThemeToggle variant="navy" />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-6 md:px-6 md:pt-8">
        <CreateCondoForm plans={plans} />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-teal-600 dark:text-teal-400" />
              Condomínios cadastrados ({condosRes.data?.length ?? 0})
            </CardTitle>
            <CardDescription>
              Controle manual de planos, limite de unidades e status comercial (trial, ativo ou suspenso).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!condosRes.data || condosRes.data.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhum condomínio cadastrado ainda. Use o formulário acima para criar o primeiro.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-xs uppercase text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-3 pr-4">Condomínio</th>
                      <th className="py-3 pr-4">Código</th>
                      <th className="py-3 pr-4">Unidades</th>
                      <th className="py-3 pr-4">Status / Plano</th>
                      <th className="px-3 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {condosRes.data.map((condo) => {
                      const planObj = Array.isArray(condo.plan) ? condo.plan[0] : condo.plan;
                      const used = unitCounts.get(condo.id as string) ?? 0;
                      const max = (condo.max_units_override as number | null) ?? planObj?.max_units ?? 0;
                      const status = condo.status as CondoStatus;

                      return (
                        <tr
                          key={condo.id as string}
                          className="align-middle transition-colors hover:bg-teal-50/40 dark:hover:bg-white/[0.04]"
                        >
                          <td className="px-3 py-3.5 pr-4">
                            <p className="font-semibold text-slate-900 dark:text-slate-50">
                              {condo.name as string}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              /{condo.slug as string}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4">
                            <div className="flex items-center gap-1.5">
                              <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-800 dark:bg-white/10 dark:text-teal-300">
                                {condo.join_code as string}
                              </code>
                              <CopyButton value={condo.join_code as string} label="" />
                            </div>
                          </td>
                          <td className="py-3.5 pr-4">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {used}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400"> / {max}</span>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {planObj?.name ?? "—"}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4">
                            <form
                              action={updateCondominiumStatusAction}
                              className="flex flex-wrap items-center gap-2"
                            >
                              <input type="hidden" name="condominiumId" value={condo.id as string} />
                              <Badge
                                variant={
                                  status === "active"
                                    ? "success"
                                    : status === "suspended"
                                      ? "destructive"
                                      : "warning"
                                }
                              >
                                {CONDO_STATUS_LABELS[status]}
                              </Badge>
                              <Select
                                name="status"
                                defaultValue={status}
                                className="h-8 w-28 text-xs"
                                aria-label="Alterar status"
                              >
                                <option value="trial">Trial</option>
                                <option value="active">Ativo</option>
                                <option value="suspended">Suspenso</option>
                              </Select>
                              <Select
                                name="planId"
                                defaultValue={condo.plan_id as string}
                                className="h-8 w-40 text-xs"
                                aria-label="Alterar plano"
                              >
                                {plans.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </Select>
                              <Button type="submit" size="sm" variant="outline">
                                Salvar
                              </Button>
                            </form>
                          </td>
                          <td className="px-3 py-3.5 text-right">
                            <Link href={`/c/${condo.slug as string}/dashboard`}>
                              <Button size="sm" variant="ghost">
                                Abrir <ExternalLink className="h-3.5 w-3.5" />
                              </Button>
                            </Link>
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
      </div>
    </main>
  );
}
