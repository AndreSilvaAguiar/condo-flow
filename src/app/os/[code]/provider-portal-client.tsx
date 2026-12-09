"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Paperclip,
  X,
} from "lucide-react";
import { BRAND } from "@/config/brand";
import {
  providerFinalizeWorkOrderAction,
  providerLoginAction,
  providerLogoutAction,
  type ProviderActionState,
} from "@/app/os/actions";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import {
  WORK_ORDER_CATEGORY_LABELS,
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderCategory,
  type WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import { formatFileSize } from "@/modules/files/storage";
import { prepareUploadFiles, validateTotalUploadPayload } from "@/lib/client-image";
import { formatDateTimeBR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/form-fields";

export function ProviderLoginCard({ initialCode = "" }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [pin, setPin] = useState("");
  const [state, setState] = useState<ProviderActionState>({});
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        const res = await providerLoginAction({}, fd);
        if (res?.error) setState(res);
      } catch (err) {
        // Next.js redirect() throws NEXT_REDIRECT, which is expected on successful login
        if (err instanceof Error && err.message.includes("NEXT_REDIRECT")) throw err;
        setState({ error: "Não foi possível validar o acesso. Tente novamente." });
      }
    });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-white">
            <KeyRound className="h-6 w-6" />
          </div>
          <CardTitle className="text-xl">{BRAND.name} — Portal da OS</CardTitle>
          <CardDescription>
            Informe o <strong>Código da OS</strong> e a <strong>Senha</strong> enviados pelo síndico
            no WhatsApp.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {state.error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                {state.error}
              </div>
            )}

            <div>
              <Label htmlFor="provider-code">Código da OS</Label>
              <Input
                id="provider-code"
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Ex.: OS-2026-A1B2"
                required
                className="h-12 font-mono text-base uppercase tracking-wider"
              />
            </div>

            <div>
              <Label htmlFor="provider-pin">Senha da OS</Label>
              <Input
                id="provider-pin"
                name="pin"
                value={pin}
                onChange={(e) => setPin(e.target.value.toUpperCase())}
                placeholder="Ex.: K7M9P2"
                required
                autoComplete="one-time-code"
                className="h-12 font-mono text-base uppercase tracking-widest"
              />
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={pending}>
              {pending ? "Verificando..." : "Acessar Ordem de Serviço"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}

export interface ProviderWorkOrderView {
  id: string;
  code: string;
  condoName: string;
  assignedProviderName: string | null;
  title: string;
  description: string;
  category: WorkOrderCategory;
  location: string | null;
  status: WorkOrderStatus;
  beforePhotos: WorkOrderAttachmentMeta[];
  afterPhotos: WorkOrderAttachmentMeta[];
  completedAt: string | null;
  providerRecordedAt: string | null;
  providerCompletionNotes: string | null;
  providerCompletedByName: string | null;
}

function getLocalDateTimeValue(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function ProviderWorkOrderClient({ wo }: { wo: ProviderWorkOrderView }) {
  const router = useRouter();
  const [providerCompanyName, setProviderCompanyName] = useState("");
  const [attendantName, setAttendantName] = useState("");
  const [recordedAt, setRecordedAt] = useState(getLocalDateTimeValue);
  const [completionNotes, setCompletionNotes] = useState("");
  const [beforeFiles, setBeforeFiles] = useState<File[]>([]);
  const [afterFiles, setAfterFiles] = useState<File[]>([]);
  const [state, setState] = useState<ProviderActionState>({});
  const [pending, startTransition] = useTransition();

  const isCompleted = wo.status === "completed";
  const avulsoSeparator = " — Técnico: ";
  const parsedAvulso =
    !wo.assignedProviderName &&
    wo.providerCompletedByName &&
    wo.providerCompletedByName.includes(avulsoSeparator)
      ? {
          company: wo.providerCompletedByName.split(avulsoSeparator)[0]?.trim() || null,
          attendant:
            wo.providerCompletedByName
              .split(avulsoSeparator)
              .slice(1)
              .join(avulsoSeparator)
              .trim() || null,
        }
      : null;
  const receiptCompanyName = wo.assignedProviderName ?? parsedAvulso?.company ?? null;
  const receiptAttendantName = wo.assignedProviderName
    ? wo.providerCompletedByName
    : parsedAvulso?.attendant ?? wo.providerCompletedByName;

  function handlePickFiles(
    setter: React.Dispatch<React.SetStateAction<File[]>>,
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    setter((prev) => [...prev, ...picked].slice(0, 3));
    e.target.value = "";
  }

  function handleFinalize(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (beforeFiles.length === 0) {
      setState({ error: "Anexe pelo menos 1 foto de ANTES do trabalho." });
      return;
    }
    if (afterFiles.length === 0) {
      setState({ error: "Anexe pelo menos 1 foto de DEPOIS do trabalho." });
      return;
    }

    startTransition(async () => {
      try {
        const [preparedBefore, preparedAfter] = await Promise.all([
          prepareUploadFiles(beforeFiles),
          prepareUploadFiles(afterFiles),
        ]);
        const payloadErr = validateTotalUploadPayload([...preparedBefore, ...preparedAfter]);
        if (payloadErr) {
          setState({ error: payloadErr });
          return;
        }

        const formData = new FormData();
        formData.set("attendantName", attendantName);
        if (!wo.assignedProviderName) {
          formData.set("providerCompanyName", providerCompanyName);
        }
        formData.set("recordedAt", recordedAt);
        formData.set("completionNotes", completionNotes);
        for (const f of preparedBefore) formData.append("beforePhotos", f);
        for (const f of preparedAfter) formData.append("afterPhotos", f);

        const res = await providerFinalizeWorkOrderAction(wo.code, {}, formData);
        setState(res);
        if (res.success) {
          router.refresh();
        }
      } catch (err) {
        setState({
          error:
            err instanceof Error
              ? `Falha ao enviar finalização: ${err.message}`
              : "Não foi possível enviar as fotos. Tente enviar fotos menores ou menos arquivos por vez.",
        });
      }
    });
  }

  function handleLogout() {
    startTransition(async () => {
      await providerLogoutAction(wo.code);
    });
  }

  return (
    <main className="min-h-screen bg-slate-50 pb-12">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{wo.condoName}</p>
              <p className="font-mono text-xs text-slate-500">{wo.code}</p>
            </div>
          </div>

          <Button type="button" size="sm" variant="ghost" onClick={handleLogout} disabled={pending}>
            <LogOut className="h-4 w-4" />
            Sair
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-2xl space-y-5 px-4 pt-5">
        {/* Escopo Técnico da OS (sem valores nem orçamentos) */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isCompleted ? "success" : "warning"}>
                {WORK_ORDER_STATUS_LABELS[wo.status]}
              </Badge>
              <Badge variant="secondary">
                {WORK_ORDER_CATEGORY_LABELS[wo.category] ?? wo.category}
              </Badge>
            </div>
            <CardTitle className="pt-1 text-lg">{wo.title}</CardTitle>
            {wo.location && (
              <CardDescription className="flex items-center gap-1 pt-0.5">
                <MapPin className="h-3.5 w-3.5" />
                Local: {wo.location}
              </CardDescription>
            )}
            {wo.assignedProviderName && (
              <CardDescription className="flex items-center gap-1 pt-0.5 text-teal-800">
                <Building2 className="h-3.5 w-3.5" />
                Prestador designado: <strong className="font-semibold">{wo.assignedProviderName}</strong>
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {wo.description}
            </p>

            {wo.beforePhotos.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-100 pt-3">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Fotos registradas (Antes)
                </p>
                <div className="flex flex-wrap gap-2">
                  {wo.beforePhotos.map((p) => (
                    <a
                      key={p.path}
                      href={`/api/provider-os/file?path=${encodeURIComponent(p.path)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-500"
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                      {p.name}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Se já foi finalizada: exibe comprovante */}
        {isCompleted ? (
          <Card className="border-emerald-300 bg-emerald-50/60">
            <CardHeader>
              <div className="flex items-center gap-2 text-emerald-800">
                <CheckCircle2 className="h-6 w-6" />
                <CardTitle className="text-lg">Ordem de Serviço Finalizada</CardTitle>
              </div>
              <CardDescription className="text-emerald-900/80">
                Registro concluído e enviado automaticamente para o síndico do condomínio.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-slate-800">
              {receiptCompanyName && (
                <p>
                  <strong>Prestador / Empresa:</strong> {receiptCompanyName}
                </p>
              )}
              {receiptAttendantName && (
                <p>
                  <strong>Funcionário que atendeu:</strong> {receiptAttendantName}
                </p>
              )}
              <p>
                <strong>Data do registro:</strong>{" "}
                {formatDateTimeBR(wo.providerRecordedAt || wo.completedAt)}
              </p>
              {wo.providerCompletionNotes && (
                <div>
                  <p className="font-semibold">Descrição do serviço realizado:</p>
                  <p className="mt-1 whitespace-pre-line rounded-lg bg-white p-3 text-slate-700">
                    {wo.providerCompletionNotes}
                  </p>
                </div>
              )}

              {wo.afterPhotos.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <p className="text-xs font-semibold uppercase text-emerald-800">
                    Fotos de Depois anexadas
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {wo.afterPhotos.map((p) => (
                      <a
                        key={p.path}
                        href={`/api/provider-os/file?path=${encodeURIComponent(p.path)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800"
                      >
                        <Paperclip className="h-3.5 w-3.5" />
                        {p.name}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ) : (
          /* Formulário Mobile-First de Finalização (RF4) */
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Camera className="h-5 w-5 text-teal-700" />
                Finalizar Ordem de Serviço
              </CardTitle>
              <CardDescription>
                Para concluir, anexe foto de <strong>Antes</strong> e foto de <strong>Depois</strong>,
                confirme a data e descreva o que foi feito.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleFinalize} className="space-y-4">
                {state.error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                    {state.error}
                  </div>
                )}
                {state.success && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                    {state.success}
                  </div>
                )}

                {wo.assignedProviderName ? (
                  <div>
                    <Label
                      htmlFor="assignedProviderName"
                      className="flex items-center justify-between gap-2"
                    >
                      <span>Prestador / Empresa designado</span>
                      <span className="inline-flex items-center gap-1 text-xs font-normal text-slate-500">
                        <Lock className="h-3 w-3" />
                        Definido na OS
                      </span>
                    </Label>
                    <Input
                      id="assignedProviderName"
                      value={wo.assignedProviderName}
                      readOnly
                      aria-readonly="true"
                      tabIndex={-1}
                      className="h-11 cursor-not-allowed bg-slate-100 font-medium text-slate-700"
                    />
                  </div>
                ) : (
                  <div>
                    <Label htmlFor="providerCompanyName">Empresa / Prestador *</Label>
                    <Input
                      id="providerCompanyName"
                      name="providerCompanyName"
                      value={providerCompanyName}
                      onChange={(e) => setProviderCompanyName(e.target.value)}
                      placeholder="Ex.: EletroPredial Manutenções"
                      required
                      className="h-11"
                    />
                  </div>
                )}

                <div>
                  <Label htmlFor="attendantName">
                    Funcionário / técnico que realizou o atendimento *
                  </Label>
                  <Input
                    id="attendantName"
                    name="attendantName"
                    value={attendantName}
                    onChange={(e) => setAttendantName(e.target.value)}
                    placeholder="Ex.: Carlos Silva"
                    required
                    className="h-11"
                  />
                </div>

                <div>
                  <Label htmlFor="recordedAt">Data e hora do registro *</Label>
                  <Input
                    id="recordedAt"
                    name="recordedAt"
                    type="datetime-local"
                    value={recordedAt}
                    onChange={(e) => setRecordedAt(e.target.value)}
                    required
                    className="h-11"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                  <Label htmlFor="beforePhotos" className="mb-0">
                    Foto(s) de ANTES do trabalho * (até 3 imagens)
                  </Label>
                  <p className="text-xs text-slate-500">
                    Toque abaixo para tirar foto com a câmera do celular ou escolher da galeria.
                  </p>
                  <Input
                    id="beforePhotos"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    multiple
                    onChange={(e) => handlePickFiles(setBeforeFiles, e)}
                    className="h-auto bg-white py-2.5"
                  />
                  {beforeFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {beforeFiles.map((f, idx) => (
                        <span
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                        >
                          <Paperclip className="h-3 w-3 text-slate-400" />
                          <span className="max-w-[160px] truncate">{f.name}</span>
                          <span className="text-[11px] text-slate-400">
                            ({formatFileSize(f.size)})
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${f.name}`}
                            onClick={() =>
                              setBeforeFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-0.5 text-red-600 hover:bg-red-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2">
                  <Label htmlFor="afterPhotos" className="mb-0">
                    Foto(s) de DEPOIS do trabalho * (até 3 imagens)
                  </Label>
                  <p className="text-xs text-slate-500">
                    Mostre o serviço finalizado com clareza para registro do condomínio.
                  </p>
                  <Input
                    id="afterPhotos"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    multiple
                    onChange={(e) => handlePickFiles(setAfterFiles, e)}
                    className="h-auto bg-white py-2.5"
                  />
                  {afterFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {afterFiles.map((f, idx) => (
                        <span
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-white px-2 py-1 text-xs text-emerald-800"
                        >
                          <Paperclip className="h-3 w-3 text-emerald-600" />
                          <span className="max-w-[160px] truncate">{f.name}</span>
                          <span className="text-[11px] text-emerald-600">
                            ({formatFileSize(f.size)})
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${f.name}`}
                            onClick={() =>
                              setAfterFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-0.5 text-red-600 hover:bg-red-100"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <Label htmlFor="completionNotes">Descrição do que foi feito *</Label>
                  <Textarea
                    id="completionNotes"
                    name="completionNotes"
                    value={completionNotes}
                    onChange={(e) => setCompletionNotes(e.target.value)}
                    rows={4}
                    required
                    placeholder="Ex.: Substituído o disjuntor de 40A e refeita a conexão elétrica da bomba 2. Testado e operando normalmente."
                  />
                </div>

                <Button type="submit" size="lg" className="w-full" disabled={pending}>
                  <CheckCircle2 className="h-5 w-5" />
                  {pending ? "Enviando fotos e finalizando..." : "Finalizar Ordem de Serviço"}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
