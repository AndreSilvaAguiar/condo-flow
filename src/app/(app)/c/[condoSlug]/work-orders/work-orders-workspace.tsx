"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileSpreadsheet,
  KeyRound,
  MessageCircle,
  Paperclip,
  Play,
  Plus,
  Search,
  Settings2,
  Trash2,
} from "lucide-react";
import {
  addWorkOrderQuoteAction,
  createProviderAction,
  createWorkOrderAction,
  deleteWorkOrderAction,
  deleteWorkOrderQuoteAction,
  generateProviderPinAction,
  startWorkOrderExecutionAction,
  toggleProviderActiveAction,
  updateWorkOrderStatusAction,
  type WorkOrderActionState,
} from "@/app/(app)/c/[condoSlug]/work-orders/actions";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import {
  ALLOWED_WORK_ORDER_TRANSITIONS,
  formatCentsBRL,
  REQUIRED_QUOTES_COUNT,
  WORK_ORDER_CATEGORIES,
  WORK_ORDER_CATEGORY_LABELS,
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderCategory,
  type WorkOrderDispatchMode,
  type WorkOrderPriority,
  type WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import { buildSignedFileUrl, formatFileSize } from "@/modules/files/storage";
import { cn, formatDateTimeBR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Input, Label, Select, Textarea } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface ProviderItem {
  id: string;
  companyName: string;
  contactName: string | null;
  specialty: WorkOrderCategory;
  phone: string | null;
  email: string | null;
  documentNumber: string | null;
  notes: string | null;
  active: boolean;
}

export interface WorkOrderQuoteItem {
  id: string;
  supplierName: string;
  amountCents: number | null;
  filePath: string;
  fileName: string;
  fileSize: number;
  isSelected: boolean;
  notes: string | null;
  createdAt: string;
}

export interface WorkOrderUpdateItem {
  id: string;
  authorName: string;
  previousStatus: WorkOrderStatus | null;
  newStatus: WorkOrderStatus | null;
  note: string;
  attachments: WorkOrderAttachmentMeta[];
  createdAt: string;
}

export interface WorkOrderListItem {
  id: string;
  condominiumId: string;
  condoSlug: string;
  condoName: string;
  code: string;
  title: string;
  description: string;
  category: WorkOrderCategory;
  location: string | null;
  priority: WorkOrderPriority;
  dispatchMode: WorkOrderDispatchMode;
  assignedProviderId: string | null;
  assignedProviderName: string | null;
  assignedProviderPhone: string | null;
  status: WorkOrderStatus;
  scheduledFor: string | null;
  dueDate: string | null;
  estimatedCostCents: number | null;
  finalCostCents: number | null;
  beforePhotos: WorkOrderAttachmentMeta[];
  afterPhotos: WorkOrderAttachmentMeta[];
  isPublicToResidents: boolean;
  publicSummary: string | null;
  quoteWaiverReason: string | null;
  providerAccessEnabled: boolean;
  providerCompletionNotes: string | null;
  providerRecordedAt: string | null;
  providerCompletedByName: string | null;
  createdAt: string;
  quotes: WorkOrderQuoteItem[];
  updates: WorkOrderUpdateItem[];
}

export function priorityBadgeVariant(p: WorkOrderPriority) {
  if (p === "urgent") return "destructive" as const;
  if (p === "high") return "warning" as const;
  if (p === "medium") return "default" as const;
  return "secondary" as const;
}

export function statusBadgeVariant(s: WorkOrderStatus) {
  if (s === "completed") return "success" as const;
  if (s === "canceled" || s === "declined") return "destructive" as const;
  if (s === "in_progress" || s === "offered") return "warning" as const;
  return "default" as const;
}

export function QuotesProgressBadge({ wo }: { wo: WorkOrderListItem }) {
  if (wo.quotes.length >= REQUIRED_QUOTES_COUNT) {
    return (
      <Badge variant="success">
        {wo.quotes.length}/{REQUIRED_QUOTES_COUNT} orçamentos
      </Badge>
    );
  }
  if (wo.quoteWaiverReason) {
    return <Badge variant="default">Dispensa justificada</Badge>;
  }
  return (
    <Badge variant="secondary">
      {wo.quotes.length}/{REQUIRED_QUOTES_COUNT} orçamentos
    </Badge>
  );
}

export function ManageWorkOrderModalBody({
  condoSlug,
  wo,
  providers,
  isAdmin,
  isWritable,
  onClose,
}: {
  condoSlug: string;
  wo: WorkOrderListItem;
  providers: ProviderItem[];
  isAdmin: boolean;
  isWritable: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [section, setSection] = useState<"quotes" | "provider" | "status" | "timeline">(
    wo.status === "open" ? "quotes" : "provider"
  );

  // Estado: Anexar orçamento
  const [supplierName, setSupplierName] = useState("");
  const [quoteAmount, setQuoteAmount] = useState("");
  const [quoteSelected, setQuoteSelected] = useState(false);
  const [quoteState, setQuoteState] = useState<WorkOrderActionState>({});
  const [quotePending, startQuoteTransition] = useTransition();

  // Estado: Iniciar execução (3 orçamentos ou dispensa)
  const activeProviders = providers.filter((p) => p.active);
  const [waiverReason, setWaiverReason] = useState(wo.quoteWaiverReason ?? "");
  const [execProviderId, setExecProviderId] = useState(wo.assignedProviderId ?? "");
  const [execState, setExecState] = useState<WorkOrderActionState>({});
  const [execPending, startExecTransition] = useTransition();

  // Estado: Senha + WhatsApp do prestador
  const [whatsappPhone, setWhatsappPhone] = useState(wo.assignedProviderPhone ?? "");
  const [pinState, setPinState] = useState<WorkOrderActionState>({});
  const [pinPending, startPinTransition] = useTransition();

  // Estado: Status manual & mural
  const allowedNext = [wo.status, ...ALLOWED_WORK_ORDER_TRANSITIONS[wo.status]];
  const [nextStatus, setNextStatus] = useState<WorkOrderStatus>(wo.status);
  const [note, setNote] = useState("");
  const [finalCost, setFinalCost] = useState(
    wo.finalCostCents !== null ? (wo.finalCostCents / 100).toFixed(2).replace(".", ",") : ""
  );
  const [isPublic, setIsPublic] = useState(wo.isPublicToResidents);
  const [publicSummary, setPublicSummary] = useState(wo.publicSummary ?? "");
  const [statusState, setStatusState] = useState<WorkOrderActionState>({});
  const [statusPending, startStatusTransition] = useTransition();

  const activeCredentials = pinState.generatedPin
    ? pinState
    : execState.generatedPin
      ? execState
      : null;

  function handleAddQuote(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("workOrderId", wo.id);
    formData.set("isSelected", quoteSelected ? "true" : "false");

    startQuoteTransition(async () => {
      const res = await addWorkOrderQuoteAction(condoSlug, {}, formData);
      setQuoteState(res);
      if (res.success) {
        setSupplierName("");
        setQuoteAmount("");
        setQuoteSelected(false);
        router.refresh();
      }
    });
  }

  function handleStartExecution(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("workOrderId", wo.id);

    startExecTransition(async () => {
      const res = await startWorkOrderExecutionAction(condoSlug, {}, formData);
      setExecState(res);
      if (res.success) {
        setSection("provider");
        router.refresh();
      }
    });
  }

  function handleGeneratePin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("workOrderId", wo.id);

    startPinTransition(async () => {
      const res = await generateProviderPinAction(condoSlug, {}, formData);
      setPinState(res);
      if (res.success) router.refresh();
    });
  }

  function handleUpdateStatus(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("workOrderId", wo.id);
    if (isAdmin) {
      formData.set("isPublicToResidents", isPublic ? "true" : "false");
    }

    startStatusTransition(async () => {
      const res = await updateWorkOrderStatusAction(condoSlug, {}, formData);
      setStatusState(res);
      if (res.success) {
        setNote("");
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho resumido da OS */}
      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-white px-2 py-0.5 font-mono font-semibold text-slate-800">
            {wo.code}
          </code>
          <Badge variant="secondary">{wo.condoName}</Badge>
          <Badge variant={statusBadgeVariant(wo.status)}>
            {WORK_ORDER_STATUS_LABELS[wo.status]}
          </Badge>
          <Badge variant={priorityBadgeVariant(wo.priority)}>
            Prioridade {WORK_ORDER_PRIORITY_LABELS[wo.priority]}
          </Badge>
          <QuotesProgressBadge wo={wo} />
        </div>
        <p className="pt-1 text-sm font-semibold text-slate-900">{wo.title}</p>
        <p className="whitespace-pre-line text-slate-700">{wo.description}</p>
        <div className="flex flex-wrap gap-4 pt-1 text-slate-500">
          {wo.location && <span>Local: <strong>{wo.location}</strong></span>}
          <span>Valor estipulado: <strong>{formatCentsBRL(wo.estimatedCostCents)}</strong></span>
          {wo.finalCostCents !== null && (
            <span>Valor final: <strong>{formatCentsBRL(wo.finalCostCents)}</strong></span>
          )}
          <span>Prestador: <strong>{wo.assignedProviderName || "Não definido"}</strong></span>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSection("quotes")}
            className={cn(
              "border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer",
              section === "quotes"
                ? "border-teal-700 text-teal-800"
                : "border-transparent text-slate-500 hover:text-slate-800"
            )}
          >
            Orçamentos & Execução ({wo.quotes.length}/{REQUIRED_QUOTES_COUNT})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSection("provider")}
          className={cn(
            "border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer",
            section === "provider"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          Prestador & Finalização
        </button>
        <button
          type="button"
          onClick={() => setSection("status")}
          className={cn(
            "border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer",
            section === "status"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          Status & Mural
        </button>
        <button
          type="button"
          onClick={() => setSection("timeline")}
          className={cn(
            "border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer",
            section === "timeline"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          Histórico ({wo.updates.length})
        </button>
      </div>

      {/* ABA 1: Orçamentos + Liberação para Em Execução (RF1) */}
      {section === "quotes" && isAdmin && (
        <div className="space-y-4">
          {/* Lista de orçamentos anexados */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Orçamentos anexados ({wo.quotes.length} de {REQUIRED_QUOTES_COUNT})
              </p>
              {wo.quoteWaiverReason && (
                <Badge variant="default">Dispensa registrada</Badge>
              )}
            </div>

            {wo.quotes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">
                Nenhum orçamento anexado ainda. Anexe 3 orçamentos ou informe a justificativa de
                dispensa abaixo para avançar para <strong>Em Execução</strong>.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {wo.quotes.map((q) => (
                  <div
                    key={q.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{q.supplierName}</span>
                        {q.isSelected && <Badge variant="success">Escolhido</Badge>}
                      </div>
                      <p className="text-slate-500">
                        Valor: <strong>{formatCentsBRL(q.amountCents)}</strong> • {q.fileName} (
                        {formatFileSize(q.fileSize)})
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={buildSignedFileUrl("condo-work-orders", q.filePath)}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Button type="button" size="sm" variant="outline">
                          <Paperclip className="h-3.5 w-3.5" />
                          Ver arquivo
                        </Button>
                      </a>
                      <form action={deleteWorkOrderQuoteAction.bind(null, condoSlug)}>
                        <input type="hidden" name="quoteId" value={q.id} />
                        <Button
                          type="submit"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-red-600 hover:bg-red-50"
                          disabled={!isWritable}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </form>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Formulário de novo orçamento */}
          <form
            onSubmit={handleAddQuote}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <FileSpreadsheet className="h-4 w-4 text-teal-700" />
              Anexar orçamento (PDF ou imagem)
            </p>
            {quoteState.error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {quoteState.error}
              </div>
            )}
            {quoteState.success && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                {quoteState.success}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="quote-supplier" className="text-xs">Fornecedor / Empresa *</Label>
                <Input
                  id="quote-supplier"
                  name="supplierName"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Ex.: EletroPredial"
                  required
                  disabled={!isWritable}
                />
              </div>
              <div>
                <Label htmlFor="quote-amount" className="text-xs">Valor do orçamento (R$)</Label>
                <Input
                  id="quote-amount"
                  name="amount"
                  value={quoteAmount}
                  onChange={(e) => setQuoteAmount(e.target.value)}
                  placeholder="Ex.: 1.250,00"
                  disabled={!isWritable}
                />
              </div>
              <div>
                <Label htmlFor="quote-file" className="text-xs">Arquivo (PDF/imagem) *</Label>
                <Input
                  id="quote-file"
                  name="quoteFile"
                  type="file"
                  required
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="h-auto bg-white py-1.5 text-xs"
                  disabled={!isWritable}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={quoteSelected}
                  onChange={(e) => setQuoteSelected(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
                <span>Marcar como orçamento vencedor</span>
              </label>
              <Button type="submit" size="sm" variant="secondary" disabled={!isWritable || quotePending}>
                <Plus className="h-3.5 w-3.5" />
                {quotePending ? "Anexando..." : "Anexar orçamento"}
              </Button>
            </div>
          </form>

          {/* Ação: Avançar para "2 - Em Execução" + Gerar Senha do Prestador */}
          {wo.status !== "in_progress" && wo.status !== "completed" && (
            <form
              onSubmit={handleStartExecution}
              className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4"
            >
              <p className="text-xs font-semibold text-teal-900">
                Avançar para &ldquo;2 - Em Execução&rdquo; e liberar acesso do prestador
              </p>

              {execState.error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {execState.error}
                </div>
              )}

              {activeProviders.length > 0 && (
                <div>
                  <Label htmlFor="exec-provider" className="text-xs">
                    Prestador escolhido (opcional — puxa o WhatsApp automaticamente)
                  </Label>
                  <Select
                    id="exec-provider"
                    name="assignedProviderId"
                    value={execProviderId}
                    onChange={(e) => setExecProviderId(e.target.value)}
                    disabled={!isWritable}
                  >
                    <option value="">Selecionar depois / prestador avulso</option>
                    {activeProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.companyName} {p.phone ? `(${p.phone})` : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {wo.quotes.length < REQUIRED_QUOTES_COUNT && (
                <div>
                  <Label htmlFor="waiver-reason" className="text-xs">
                    Justificativa de dispensa dos 3 orçamentos (obrigatória enquanto houver{" "}
                    {wo.quotes.length}/{REQUIRED_QUOTES_COUNT} orçamentos)
                  </Label>
                  <Textarea
                    id="waiver-reason"
                    name="quoteWaiverReason"
                    value={waiverReason}
                    onChange={(e) => setWaiverReason(e.target.value)}
                    rows={2}
                    placeholder="Ex.: Serviço emergencial de vazamento no prumada principal — risco de alagamento."
                    disabled={!isWritable}
                  />
                </div>
              )}

              <Button type="submit" size="sm" disabled={!isWritable || execPending}>
                <Play className="h-3.5 w-3.5" />
                {execPending
                  ? "Iniciando execução..."
                  : "Iniciar Execução + Gerar Senha para WhatsApp"}
              </Button>
            </form>
          )}
        </div>
      )}

      {/* ABA 2: Acesso do Prestador (WhatsApp + PIN) & Relatório de Finalização (RF3/RF4) */}
      {section === "provider" && (
        <div className="space-y-4">
          {/* Card com credenciais recém-geradas (aparece imediatamente após iniciar execução ou gerar nova senha) */}
          {activeCredentials?.generatedPin && (
            <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950">
              <p className="font-semibold text-emerald-900">{activeCredentials.success}</p>
              <div className="grid gap-2 rounded-lg bg-white p-3 sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Código da OS:</span>
                  <p className="font-mono text-sm font-bold text-slate-900">{wo.code}</p>
                </div>
                <div>
                  <span className="text-slate-500">Senha exclusiva desta OS:</span>
                  <p className="font-mono text-sm font-bold tracking-widest text-teal-800">
                    {activeCredentials.generatedPin}
                  </p>
                </div>
                {activeCredentials.providerLink && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Link direto para o prestador:</span>
                    <p className="truncate font-mono text-xs text-slate-800">
                      {activeCredentials.providerLink}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {activeCredentials.whatsappUrl && (
                  <a
                    href={activeCredentials.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button type="button" size="sm" className="bg-emerald-600 hover:bg-emerald-700">
                      <MessageCircle className="h-4 w-4" />
                      Enviar pelo WhatsApp
                    </Button>
                  </a>
                )}
                {activeCredentials.whatsappMessage && (
                  <CopyButton
                    value={activeCredentials.whatsappMessage}
                    label="Copiar mensagem completa"
                  />
                )}
              </div>
            </div>
          )}

          {/* Gerar / Regenerar senha da OS para enviar no WhatsApp */}
          {isAdmin && wo.status !== "completed" && wo.status !== "canceled" && (
            <form
              onSubmit={handleGeneratePin}
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <KeyRound className="h-4 w-4 text-teal-700" />
                  Acesso do Prestador (Link + Código + Senha)
                </p>
                <Badge variant={wo.providerAccessEnabled ? "success" : "secondary"}>
                  {wo.providerAccessEnabled ? "Senha ativa" : "Sem senha ativa"}
                </Badge>
              </div>
              <p className="text-xs text-slate-600">
                Gere uma senha exclusiva para esta OS e envie pelo WhatsApp. Por segurança, a senha é
                exibida apenas no momento da geração.
              </p>

              {pinState.error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {pinState.error}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[200px] flex-1">
                  <Label htmlFor="wa-phone" className="text-xs">
                    WhatsApp do prestador (opcional — com DDD)
                  </Label>
                  <Input
                    id="wa-phone"
                    name="whatsappPhone"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="Ex.: (11) 99999-9999"
                    disabled={!isWritable}
                  />
                </div>
                <Button type="submit" size="sm" disabled={!isWritable || pinPending}>
                  <KeyRound className="h-3.5 w-3.5" />
                  {pinPending
                    ? "Gerando..."
                    : wo.providerAccessEnabled
                      ? "Gerar nova senha + WhatsApp"
                      : "Gerar senha + WhatsApp"}
                </Button>
              </div>
            </form>
          )}

          {/* Relatório de Finalização & Fotos Antes/Depois (RF4) */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 font-semibold text-slate-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Registro de Execução e Fotos (Antes / Depois)
              </p>
              {wo.providerRecordedAt && (
                <span className="text-slate-500">
                  Registrado em {formatDateTimeBR(wo.providerRecordedAt)}
                </span>
              )}
            </div>

            {wo.providerCompletedByName && (
              <p className="text-slate-700">
                <strong>Finalizado por:</strong> {wo.providerCompletedByName}
              </p>
            )}

            {wo.providerCompletionNotes ? (
              <div className="rounded-lg bg-emerald-50/60 p-3 text-slate-800">
                <p className="mb-1 font-semibold text-emerald-900">Descrição do que foi feito:</p>
                <p className="whitespace-pre-line">{wo.providerCompletionNotes}</p>
              </div>
            ) : (
              <p className="text-slate-500">
                Aguardando finalização e envio das fotos de Antes e Depois pelo prestador.
              </p>
            )}

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="font-semibold uppercase text-slate-500">
                  Fotos de ANTES ({wo.beforePhotos.length})
                </p>
                {wo.beforePhotos.length === 0 ? (
                  <p className="text-slate-400">Nenhuma foto anexada.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {wo.beforePhotos.map((p) => (
                      <a
                        key={p.path}
                        href={buildSignedFileUrl("condo-work-orders", p.path)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-500"
                      >
                        <Paperclip className="h-3 w-3" /> {p.name}
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold uppercase text-emerald-700">
                  Fotos de DEPOIS ({wo.afterPhotos.length})
                </p>
                {wo.afterPhotos.length === 0 ? (
                  <p className="text-slate-400">Nenhuma foto anexada.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {wo.afterPhotos.map((p) => (
                      <a
                        key={p.path}
                        href={buildSignedFileUrl("condo-work-orders", p.path)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:border-emerald-500"
                      >
                        <Paperclip className="h-3 w-3" /> {p.name}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 3: Status Manual & Mural de Transparência */}
      {section === "status" && (
        <form onSubmit={handleUpdateStatus} className="space-y-3">
          {statusState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {statusState.error}
            </div>
          )}
          {statusState.success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {statusState.success}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wo-next-status">Status da OS</Label>
              <Select
                id="wo-next-status"
                name="nextStatus"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as WorkOrderStatus)}
                disabled={!isWritable}
              >
                {allowedNext.map((st) => (
                  <option key={st} value={st} disabled={st === "canceled" && !isAdmin}>
                    {WORK_ORDER_STATUS_LABELS[st]}
                  </option>
                ))}
              </Select>
            </div>
            {isAdmin && (
              <div>
                <Label htmlFor="wo-final-cost">Valor final pago (R$)</Label>
                <Input
                  id="wo-final-cost"
                  name="finalCost"
                  value={finalCost}
                  onChange={(e) => setFinalCost(e.target.value)}
                  placeholder="Ex.: 1.250,00"
                  disabled={!isWritable}
                />
              </div>
            )}
          </div>

          <div>
            <Label htmlFor="wo-note">Observação *</Label>
            <Textarea
              id="wo-note"
              name="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              required
              placeholder="Registre uma observação administrativa ou motivo de reabertura..."
              disabled={!isWritable}
            />
          </div>

          {isAdmin && (
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
                <span>Exibir no mural de transparência para moradores (sem custos/prestador)</span>
              </label>
              {isPublic && (
                <Input
                  name="publicSummary"
                  value={publicSummary}
                  onChange={(e) => setPublicSummary(e.target.value)}
                  placeholder="Resumo amigável para os moradores"
                />
              )}
            </div>
          )}

          <div className="flex justify-between gap-2 border-t border-slate-100 pt-3">
            {isAdmin ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-red-600 hover:bg-red-50 hover:text-red-700"
                disabled={!isWritable}
                onClick={async () => {
                  const fd = new FormData();
                  fd.set("workOrderId", wo.id);
                  await deleteWorkOrderAction(condoSlug, fd);
                  router.refresh();
                  onClose();
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Excluir OS
              </Button>
            ) : (
              <span />
            )}

            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Fechar
              </Button>
              <Button type="submit" size="sm" disabled={!isWritable || statusPending}>
                {statusPending ? "Salvando..." : "Salvar status"}
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* ABA 4: Histórico */}
      {section === "timeline" && (
        <div className="space-y-2.5">
          {wo.updates.length === 0 ? (
            <p className="text-xs text-slate-500">Nenhuma atualização registrada ainda.</p>
          ) : (
            wo.updates.map((upd) => (
              <div
                key={upd.id}
                className="space-y-1 rounded-lg border border-slate-200 bg-white p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{upd.authorName}</span>
                  <span className="text-slate-400">{formatDateTimeBR(upd.createdAt)}</span>
                </div>
                {upd.newStatus && (
                  <p className="text-[11px] text-teal-700">
                    Status:{" "}
                    {upd.previousStatus
                      ? `${WORK_ORDER_STATUS_LABELS[upd.previousStatus]} → `
                      : ""}
                    <strong>{WORK_ORDER_STATUS_LABELS[upd.newStatus]}</strong>
                  </p>
                )}
                <p className="text-slate-700">{upd.note}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function WorkOrdersWorkspace({
  condoSlug,
  isAdmin,
  isWritable,
  workOrders,
  providers,
}: {
  condoSlug: string;
  isAdmin: boolean;
  isWritable: boolean;
  workOrders: WorkOrderListItem[];
  providers: ProviderItem[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"orders" | "providers">("orders");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | WorkOrderStatus>("all");

  const [createWoOpen, setCreateWoOpen] = useState(false);
  const [createProvOpen, setCreateProvOpen] = useState(false);
  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);

  // Estado Modal "+ Nova OS"
  const [woTitle, setWoTitle] = useState("");
  const [woDesc, setWoDesc] = useState("");
  const [woCategory, setWoCategory] = useState<WorkOrderCategory>("predial");
  const [woLocation, setWoLocation] = useState("");
  const [woPriority, setWoPriority] = useState<WorkOrderPriority>("medium");
  const [woEstimatedCost, setWoEstimatedCost] = useState("");
  const [woDueDate, setWoDueDate] = useState("");
  const [woPublic, setWoPublic] = useState(false);
  const [woPublicSummary, setWoPublicSummary] = useState("");
  const [woState, setWoState] = useState<WorkOrderActionState>({});
  const [woPending, startWoTransition] = useTransition();

  // Estado Modal "+ Novo Prestador"
  const [provCompany, setProvCompany] = useState("");
  const [provContact, setProvContact] = useState("");
  const [provSpecialty, setProvSpecialty] = useState<WorkOrderCategory>("eletrica");
  const [provPhone, setProvPhone] = useState("");
  const [provEmail, setProvEmail] = useState("");
  const [provDoc, setProvDoc] = useState("");
  const [provNotes, setProvNotes] = useState("");
  const [provState, setProvState] = useState<WorkOrderActionState>({});
  const [provPending, startProvTransition] = useTransition();

  const selectedWo = workOrders.find((w) => w.id === selectedWoId) ?? null;

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((wo) => {
      if (statusFilter !== "all" && wo.status !== statusFilter) return false;
      if (!q) return true;
      return `${wo.code} ${wo.title} ${wo.location ?? ""} ${wo.assignedProviderName ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [workOrders, search, statusFilter]);

  function handleCreateWoSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("dispatchMode", "directed");
    formData.set("dispatchNow", "false");
    formData.set("isPublicToResidents", woPublic ? "true" : "false");

    startWoTransition(async () => {
      const res = await createWorkOrderAction(condoSlug, {}, formData);
      setWoState(res);
      if (res.success) {
        setWoTitle("");
        setWoDesc("");
        setWoLocation("");
        setWoEstimatedCost("");
        setWoDueDate("");
        setWoPublic(false);
        setWoPublicSummary("");
        router.refresh();
        setCreateWoOpen(false);
      }
    });
  }

  function handleCreateProviderSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startProvTransition(async () => {
      const res = await createProviderAction(condoSlug, {}, formData);
      setProvState(res);
      if (res.success) {
        setProvCompany("");
        setProvContact("");
        setProvPhone("");
        setProvEmail("");
        setProvDoc("");
        setProvNotes("");
        router.refresh();
        setCreateProvOpen(false);
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Ordens de Serviço
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Fluxo em 3 etapas: <strong>1. Em Aberto</strong> →{" "}
            <strong>2. Em Execução</strong> (3 orçamentos ou dispensa + WhatsApp do prestador) →{" "}
            <strong>3. Finalizada</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setProvState({});
                setCreateProvOpen(true);
              }}
              disabled={!isWritable}
            >
              <Briefcase className="h-4 w-4" />
              Novo prestador
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setWoState({});
              setCreateWoOpen(true);
            }}
            disabled={!isWritable}
          >
            <Plus className="h-4 w-4" />
            Nova OS
          </Button>
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("orders")}
          className={cn(
            "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium cursor-pointer",
            tab === "orders"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          <ClipboardList className="h-4 w-4" />
          Ordens de Serviço
          <Badge variant="secondary">{workOrders.length}</Badge>
        </button>

        <button
          type="button"
          onClick={() => setTab("providers")}
          className={cn(
            "flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium cursor-pointer",
            tab === "providers"
              ? "border-teal-700 text-teal-800"
              : "border-transparent text-slate-500 hover:text-slate-800"
          )}
        >
          <Briefcase className="h-4 w-4" />
          Prestadores
          <Badge variant="secondary">{providers.length}</Badge>
        </button>
      </div>

      {tab === "orders" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por código OS, título, local ou prestador..."
                  className="pl-9"
                />
              </div>

              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | WorkOrderStatus)}
                className="w-48"
                aria-label="Filtrar por status"
              >
                <option value="all">Todos os status</option>
                <option value="open">1 - Em Aberto</option>
                <option value="in_progress">2 - Em Execução</option>
                <option value="completed">3 - Finalizada</option>
                <option value="canceled">Cancelada</option>
              </Select>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-0">
              {filteredOrders.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <ClipboardList className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                  <p className="text-sm font-medium text-slate-800">
                    Nenhuma Ordem de Serviço encontrada
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Clique em <strong>Nova OS</strong> para cadastrar um serviço.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="px-5 py-3">OS / Serviço</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Orçamentos</th>
                        <th className="px-4 py-3">Valor Estipulado</th>
                        <th className="px-4 py-3">Prestador</th>
                        <th className="px-5 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOrders.map((wo) => (
                        <tr key={wo.id} className="hover:bg-slate-50/60">
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                                {wo.code}
                              </code>
                              <Badge variant="secondary">
                                {WORK_ORDER_CATEGORY_LABELS[wo.category]}
                              </Badge>
                              {wo.isPublicToResidents && (
                                <Badge variant="default" className="gap-1">
                                  <Eye className="h-3 w-3" /> Mural
                                </Badge>
                              )}
                            </div>
                            <p className="mt-1 font-semibold text-slate-900">{wo.title}</p>
                            {wo.location && (
                              <p className="text-xs text-slate-500">Local: {wo.location}</p>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            <Badge variant={statusBadgeVariant(wo.status)}>
                              {WORK_ORDER_STATUS_LABELS[wo.status]}
                            </Badge>
                          </td>
                          <td className="px-4 py-3.5">
                            <QuotesProgressBadge wo={wo} />
                          </td>
                          <td className="px-4 py-3.5 text-xs font-medium text-slate-800">
                            {formatCentsBRL(wo.estimatedCostCents)}
                          </td>
                          <td className="px-4 py-3.5 text-xs">
                            <p className="font-medium text-slate-800">
                              {wo.assignedProviderName || "A definir"}
                            </p>
                            {wo.providerAccessEnabled && (
                              <span className="text-[11px] text-emerald-700">
                                Senha WhatsApp ativa
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedWoId(wo.id)}
                            >
                              <Settings2 className="h-3.5 w-3.5" />
                              Abrir detalhes
                            </Button>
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

      {tab === "providers" && (
        <Card>
          <CardContent className="p-0">
            {providers.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <Briefcase className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-sm font-medium text-slate-800">
                  Nenhum prestador cadastrado ainda
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Empresa / Prestador</th>
                      <th className="px-4 py-3">Especialidade</th>
                      <th className="px-4 py-3">WhatsApp / E-mail</th>
                      <th className="px-4 py-3">Status</th>
                      {isAdmin && <th className="px-5 py-3 text-right">Ação</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {providers.map((p) => (
                      <tr key={p.id}>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{p.companyName}</p>
                          {p.contactName && (
                            <p className="text-xs text-slate-500">Contato: {p.contactName}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant="secondary">
                            {WORK_ORDER_CATEGORY_LABELS[p.specialty]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {[p.phone, p.email].filter(Boolean).join(" • ") || "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant={p.active ? "success" : "secondary"}>
                            {p.active ? "Ativo" : "Inativo"}
                          </Badge>
                        </td>
                        {isAdmin && (
                          <td className="px-5 py-3.5 text-right">
                            <form action={toggleProviderActiveAction.bind(null, condoSlug)}>
                              <input type="hidden" name="providerId" value={p.id} />
                              <input
                                type="hidden"
                                name="nextActive"
                                value={p.active ? "false" : "true"}
                              />
                              <Button
                                type="submit"
                                size="sm"
                                variant="outline"
                                disabled={!isWritable}
                              >
                                {p.active ? "Desativar" : "Reativar"}
                              </Button>
                            </form>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modal: Nova OS */}
      <Modal
        open={createWoOpen}
        onClose={() => setCreateWoOpen(false)}
        title="Nova Ordem de Serviço (Em Aberto)"
        description="A OS inicia Em Aberto. Depois anexe os 3 orçamentos (ou justificativa de dispensa) para iniciar a execução."
        size="xl"
      >
        <form onSubmit={handleCreateWoSubmit} className="space-y-4">
          {woState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {woState.error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="wo-title">Título do serviço *</Label>
              <Input
                id="wo-title"
                name="title"
                value={woTitle}
                onChange={(e) => setWoTitle(e.target.value)}
                placeholder="Ex.: Impermeabilização da laje do bloco A"
                required
              />
            </div>
            <div>
              <Label htmlFor="wo-category">Especialidade *</Label>
              <Select
                id="wo-category"
                name="category"
                value={woCategory}
                onChange={(e) => setWoCategory(e.target.value as WorkOrderCategory)}
              >
                {WORK_ORDER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {WORK_ORDER_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="wo-desc">Descrição do serviço *</Label>
            <Textarea
              id="wo-desc"
              name="description"
              value={woDesc}
              onChange={(e) => setWoDesc(e.target.value)}
              rows={3}
              required
              placeholder="Descreva o serviço necessário e orientações técnicas..."
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label htmlFor="wo-location">Local</Label>
              <Input
                id="wo-location"
                name="location"
                value={woLocation}
                onChange={(e) => setWoLocation(e.target.value)}
                placeholder="Ex.: Cobertura Bloco A"
              />
            </div>
            <div>
              <Label htmlFor="wo-priority">Prioridade</Label>
              <Select
                id="wo-priority"
                name="priority"
                value={woPriority}
                onChange={(e) => setWoPriority(e.target.value as WorkOrderPriority)}
              >
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="wo-est">Valor estipulado (R$)</Label>
              <Input
                id="wo-est"
                name="estimatedCost"
                value={woEstimatedCost}
                onChange={(e) => setWoEstimatedCost(e.target.value)}
                placeholder="Ex.: 2.500,00"
              />
            </div>
            <div>
              <Label htmlFor="wo-due">Prazo desejado</Label>
              <Input
                id="wo-due"
                name="dueDate"
                type="date"
                value={woDueDate}
                onChange={(e) => setWoDueDate(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="wo-before-photos">
              Fotos iniciais (opcional — até 3 imagens/PDF, máx. 5 MB)
            </Label>
            <Input
              id="wo-before-photos"
              name="beforePhotos"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="h-auto py-2"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={woPublic}
                onChange={(e) => setWoPublic(e.target.checked)}
                className="h-4 w-4 accent-teal-700"
              />
              <span>Exibir no mural de transparência para moradores (sem custos nem prestador)</span>
            </label>
            {woPublic && (
              <Input
                name="publicSummary"
                value={woPublicSummary}
                onChange={(e) => setWoPublicSummary(e.target.value)}
                placeholder="Resumo público (opcional)"
              />
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setCreateWoOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || woPending}>
              <Plus className="h-4 w-4" />
              {woPending ? "Salvando..." : "Criar OS Em Aberto"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Novo Prestador */}
      <Modal
        open={createProvOpen}
        onClose={() => setCreateProvOpen(false)}
        title="Cadastrar prestador de serviço"
        size="md"
      >
        <form onSubmit={handleCreateProviderSubmit} className="space-y-4">
          {provState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {provState.error}
            </div>
          )}

          <div>
            <Label htmlFor="prov-company">Empresa ou nome do prestador *</Label>
            <Input
              id="prov-company"
              name="companyName"
              value={provCompany}
              onChange={(e) => setProvCompany(e.target.value)}
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="prov-specialty">Especialidade *</Label>
              <Select
                id="prov-specialty"
                name="specialty"
                value={provSpecialty}
                onChange={(e) => setProvSpecialty(e.target.value as WorkOrderCategory)}
              >
                {WORK_ORDER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {WORK_ORDER_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="prov-contact">Contato</Label>
              <Input
                id="prov-contact"
                name="contactName"
                value={provContact}
                onChange={(e) => setProvContact(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="prov-phone">WhatsApp / Telefone</Label>
              <Input
                id="prov-phone"
                name="phone"
                value={provPhone}
                onChange={(e) => setProvPhone(e.target.value)}
                placeholder="(11) 99999-9999"
              />
            </div>
            <div>
              <Label htmlFor="prov-email">E-mail</Label>
              <Input
                id="prov-email"
                name="email"
                type="email"
                value={provEmail}
                onChange={(e) => setProvEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="prov-doc">CPF / CNPJ (opcional)</Label>
            <Input
              id="prov-doc"
              name="documentNumber"
              value={provDoc}
              onChange={(e) => setProvDoc(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="prov-notes">Observações</Label>
            <Textarea
              id="prov-notes"
              name="notes"
              value={provNotes}
              onChange={(e) => setProvNotes(e.target.value)}
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
            <Button type="button" variant="outline" onClick={() => setCreateProvOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || provPending}>
              <Plus className="h-4 w-4" />
              {provPending ? "Cadastrando..." : "Salvar prestador"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Detalhes / Gestão da OS */}
      <Modal
        open={Boolean(selectedWo)}
        onClose={() => setSelectedWoId(null)}
        title={selectedWo ? `Detalhes da ${selectedWo.code}` : "Ordem de Serviço"}
        size="xl"
      >
        {selectedWo && (
          <ManageWorkOrderModalBody
            key={`${selectedWo.id}-${selectedWo.status}-${selectedWo.quotes.length}-${selectedWo.updates.length}`}
            condoSlug={condoSlug}
            wo={selectedWo}
            providers={providers}
            isAdmin={isAdmin}
            isWritable={isWritable}
            onClose={() => setSelectedWoId(null)}
          />
        )}
      </Modal>
    </div>
  );
}
