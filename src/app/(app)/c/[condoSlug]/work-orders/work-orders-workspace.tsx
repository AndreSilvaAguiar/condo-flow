"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Briefcase,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileSpreadsheet,
  KeyRound,
  MessageCircle,
  Paperclip,
  Pencil,
  Play,
  Plus,
  Search,
  Settings2,
  Trash2,
  Trophy,
  UserPlus,
  Wrench,
  X,
} from "lucide-react";
import {
  addWorkOrderQuoteAction,
  createProviderAction,
  createWorkOrderAction,
  deleteWorkOrderAction,
  deleteWorkOrderPhotoAction,
  deleteWorkOrderQuoteAction,
  generateProviderPinAction,
  inviteOrLinkProviderAction,
  selectWinningQuoteAction,
  startWorkOrderExecutionAction,
  toggleProviderActiveAction,
  updateProviderAction,
  updateWorkOrderStatusAction,
  type WorkOrderActionState,
} from "@/app/(app)/c/[condoSlug]/work-orders/actions";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import {
  ALLOWED_WORK_ORDER_TRANSITIONS,
  formatBrlInputMask,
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
import {
  prepareUploadFile,
  prepareUploadFiles,
  validateTotalUploadPayload,
} from "@/lib/client-image";
import { cn, formatDateTimeBR } from "@/lib/utils";
import { formatCpfCnpjMask, formatPhoneMask } from "@/lib/input-masks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { Input, Label, Select, Textarea } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface WorkOrderLocationOptions {
  blocks: string[];
  units: string[];
  commonAreas: string[];
}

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
  hasPortalAccount?: boolean;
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
  providerId?: string | null;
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

function parseProviderReceiptInfo(
  assignedProviderName: string | null,
  providerCompletedByName: string | null
): { companyName: string | null; attendantName: string | null } {
  const completedRaw = providerCompletedByName?.trim() || null;
  if (assignedProviderName) {
    return {
      companyName: assignedProviderName,
      attendantName: completedRaw,
    };
  }
  if (completedRaw) {
    const sep = " — Técnico: ";
    const idx = completedRaw.indexOf(sep);
    if (idx !== -1) {
      const company = completedRaw.slice(0, idx).trim() || null;
      const attendant = completedRaw.slice(idx + sep.length).trim() || null;
      return { companyName: company, attendantName: attendant };
    }
    return { companyName: null, attendantName: completedRaw };
  }
  return { companyName: null, attendantName: null };
}

function BrlCurrencyInput({
  id,
  name,
  value,
  onValueChange,
  disabled,
  placeholder = "0,00",
}: {
  id: string;
  name: string;
  value: string;
  onValueChange: (masked: string) => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  function applyMask(raw: string, inputEl?: HTMLInputElement | null) {
    const masked = formatBrlInputMask(raw);
    if (inputEl && inputEl.value !== masked) {
      inputEl.value = masked;
    }
    onValueChange(masked);
  }

  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400 dark:text-slate-500">
        R$
      </span>
      <Input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "Backspace") {
            const digits = value.replace(/\D/g, "");
            if (digits.length <= 1 || Number.parseInt(digits, 10) === 0) {
              e.preventDefault();
              applyMask("", e.currentTarget);
              return;
            }
            const { selectionStart, selectionEnd } = e.currentTarget;
            if (selectionStart === selectionEnd && selectionStart === value.length) {
              e.preventDefault();
              const nextDigits = digits.slice(0, -1);
              applyMask(
                !nextDigits || Number.parseInt(nextDigits, 10) === 0 ? "" : nextDigits,
                e.currentTarget
              );
            }
            return;
          }
          const allowedKeys = new Set([
            "Delete",
            "Tab",
            "Escape",
            "Enter",
            "ArrowLeft",
            "ArrowRight",
            "ArrowUp",
            "ArrowDown",
            "Home",
            "End",
          ]);
          if (allowedKeys.has(e.key) || /^\d$/.test(e.key)) return;
          if (e.key.length === 1) {
            e.preventDefault();
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          const pasted = e.clipboardData.getData("text");
          applyMask(pasted, e.currentTarget);
        }}
        onChange={(e) => {
          applyMask(e.target.value, e.currentTarget);
        }}
        placeholder={placeholder}
        className="pl-9 tabular-nums"
        disabled={disabled}
      />
    </div>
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
  const [section, setSection] = useState<"quotes" | "provider" | "status" | "timeline">(
    wo.status === "open" ? "quotes" : "provider"
  );

  // Carregamento sob demanda de histórico (updates) e sincronização de orçamentos
  const [updates, setUpdates] = useState<WorkOrderUpdateItem[]>(wo.updates);
  const [quotes, setQuotes] = useState<WorkOrderQuoteItem[]>(wo.quotes);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsLoaded, setDetailsLoaded] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const detailsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setQuotes(wo.quotes);
  }, [wo.quotes]);

  const loadDetails = useCallback(
    async (options?: { silent?: boolean }) => {
      detailsAbortRef.current?.abort();
      const controller = new AbortController();
      detailsAbortRef.current = controller;

      if (!options?.silent) {
        setDetailsLoading(true);
      }
      setDetailsError(null);

      try {
        const response = await fetch(`/api/work-orders/${encodeURIComponent(wo.id)}/details`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error("Não foi possível carregar o histórico da OS.");
        }
        const data = (await response.json()) as {
          updates?: WorkOrderUpdateItem[];
          quotes?: WorkOrderQuoteItem[];
        };
        if (controller.signal.aborted) return;
        if (Array.isArray(data.updates)) {
          setUpdates(data.updates);
        }
        if (isAdmin && Array.isArray(data.quotes)) {
          setQuotes((prev) => {
            const prevProviderById = new Map(prev.map((item) => [item.id, item.providerId ?? null]));
            return data.quotes!.map((item) => ({
              ...item,
              providerId:
                item.providerId !== undefined
                  ? item.providerId
                  : (prevProviderById.get(item.id) ?? null),
            }));
          });
        }
        setDetailsLoaded(true);
      } catch (err) {
        if (controller.signal.aborted) return;
        setDetailsError(
          err instanceof Error ? err.message : "Erro ao carregar o histórico da OS."
        );
      } finally {
        if (!controller.signal.aborted) {
          setDetailsLoading(false);
        }
      }
    },
    [wo.id, isAdmin]
  );

  useEffect(() => {
    void loadDetails();
    return () => {
      detailsAbortRef.current?.abort();
    };
  }, [loadDetails]);

  // Estado: Anexar / excluir orçamento
  const sortedProviders = useMemo(() => {
    return [...providers].sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.companyName.localeCompare(b.companyName, "pt-BR");
    });
  }, [providers]);
  const hasRegisteredProviders = sortedProviders.length > 0;

  const quoteFileInputRef = useRef<HTMLInputElement>(null);
  const [quoteFileInputKey, setQuoteFileInputKey] = useState(0);
  const [supplierChoice, setSupplierChoice] = useState(
    providers.length > 0 ? "" : "__custom__"
  );
  const [customSupplierName, setCustomSupplierName] = useState("");
  const [quoteAmount, setQuoteAmount] = useState("");
  const [quoteSelected, setQuoteSelected] = useState(false);
  const [selectedQuoteFile, setSelectedQuoteFile] = useState<File | null>(null);
  const [quoteState, setQuoteState] = useState<WorkOrderActionState>({});
  const [quotePending, startQuoteTransition] = useTransition();
  const [deletingQuoteId, setDeletingQuoteId] = useState<string | null>(null);
  const [selectingQuoteId, setSelectingQuoteId] = useState<string | null>(null);

  // Estado: Remover fotos Antes/Depois
  const [photoState, setPhotoState] = useState<WorkOrderActionState>({});
  const [deletingPhotoPath, setDeletingPhotoPath] = useState<string | null>(null);

  // Estado: Iniciar execução (3 orçamentos ou dispensa)
  const activeProviders = providers.filter((p) => p.active);
  const [waiverReason, setWaiverReason] = useState(wo.quoteWaiverReason ?? "");
  const [execProviderId, setExecProviderId] = useState(wo.assignedProviderId ?? "");
  const [execState, setExecState] = useState<WorkOrderActionState>({});
  const [execPending, startExecTransition] = useTransition();

  useEffect(() => {
    if (wo.assignedProviderId) {
      setExecProviderId(wo.assignedProviderId);
    }
  }, [wo.assignedProviderId]);

  // Estado: Senha + WhatsApp do prestador
  const [whatsappPhone, setWhatsappPhone] = useState(
    wo.assignedProviderPhone ? formatPhoneMask(wo.assignedProviderPhone) : ""
  );
  const [pinState, setPinState] = useState<WorkOrderActionState>({});
  const [pinPending, startPinTransition] = useTransition();

  const receiptInfo = parseProviderReceiptInfo(
    wo.assignedProviderName,
    wo.providerCompletedByName
  );

  // Estado: Status manual & mural
  const allowedNext = [wo.status, ...ALLOWED_WORK_ORDER_TRANSITIONS[wo.status]];
  const [nextStatus, setNextStatus] = useState<WorkOrderStatus>(wo.status);

  useEffect(() => {
    setNextStatus(wo.status);
  }, [wo.status]);
  const [note, setNote] = useState("");
  const [finalCost, setFinalCost] = useState(
    wo.finalCostCents !== null ? formatBrlInputMask(String(wo.finalCostCents)) : ""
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
    if (quotePending) return;

    const rawFile = selectedQuoteFile ?? quoteFileInputRef.current?.files?.[0] ?? null;
    if (!rawFile || rawFile.size === 0) {
      setQuoteState({ error: "Selecione um arquivo PDF ou imagem para anexar o orçamento." });
      return;
    }

    const currentSupplierName =
      !hasRegisteredProviders || supplierChoice === "__custom__"
        ? customSupplierName.trim()
        : (providers.find((p) => p.id === supplierChoice)?.companyName ?? "").trim();

    if (!currentSupplierName) {
      setQuoteState({
        error: "Selecione um fornecedor cadastrado ou informe o nome do fornecedor.",
      });
      return;
    }

    const currentQuoteAmount = quoteAmount;
    const currentQuoteSelected = quoteSelected;
    setQuoteState({});

    startQuoteTransition(async () => {
      try {
        const preparedFile = await prepareUploadFile(rawFile);
        const payloadErr = validateTotalUploadPayload([preparedFile]);
        if (payloadErr) {
          setQuoteState({ error: payloadErr });
          return;
        }

        const formData = new FormData();
        formData.set("workOrderId", wo.id);
        formData.set("supplierName", currentSupplierName);
        formData.set("amount", currentQuoteAmount);
        formData.set("isSelected", currentQuoteSelected ? "true" : "false");
        formData.set("quoteFile", preparedFile);

        const res = await addWorkOrderQuoteAction(condoSlug, {}, formData);
        setQuoteState(res);
        if (res.success) {
          setSupplierChoice(hasRegisteredProviders ? "" : "__custom__");
          setCustomSupplierName("");
          setQuoteAmount("");
          setQuoteSelected(false);
          setSelectedQuoteFile(null);
          if (quoteFileInputRef.current) {
            quoteFileInputRef.current.value = "";
          }
          setQuoteFileInputKey((k) => k + 1);
          void loadDetails({ silent: true });
        }
      } catch (err) {
        setQuoteState({
          error:
            err instanceof Error
              ? `Falha ao enviar o orçamento: ${err.message}`
              : "Não foi possível enviar o arquivo. Verifique se o tamanho é menor que 4 MB e tente novamente.",
        });
      }
    });
  }

  function handleDeleteQuote(quoteId: string) {
    if (quotePending) return;
    setDeletingQuoteId(quoteId);
    setQuoteState({});
    startQuoteTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("quoteId", quoteId);
        const res = await deleteWorkOrderQuoteAction(condoSlug, fd);
        setQuoteState(res);
        if (res.success) {
          void loadDetails({ silent: true });
        }
      } catch (err) {
        setQuoteState({
          error:
            err instanceof Error
              ? `Erro ao excluir orçamento: ${err.message}`
              : "Não foi possível excluir o orçamento.",
        });
      } finally {
        setDeletingQuoteId(null);
      }
    });
  }

  function handleSelectWinningQuote(quoteId: string) {
    if (quotePending) return;
    setSelectingQuoteId(quoteId);
    setQuoteState({});
    startQuoteTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("quoteId", quoteId);
        const res = await selectWinningQuoteAction(condoSlug, fd);
        setQuoteState(res);
        if (res.success) {
          void loadDetails({ silent: true });
        }
      } catch (err) {
        setQuoteState({
          error:
            err instanceof Error
              ? `Erro ao marcar orçamento vencedor: ${err.message}`
              : "Não foi possível marcar o orçamento vencedor.",
        });
      } finally {
        setSelectingQuoteId(null);
      }
    });
  }

  function handleDeletePhoto(kind: "before" | "after", filePath: string) {
    setDeletingPhotoPath(filePath);
    setPhotoState({});
    startStatusTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("workOrderId", wo.id);
        fd.set("kind", kind);
        fd.set("filePath", filePath);
        const res = await deleteWorkOrderPhotoAction(condoSlug, fd);
        setPhotoState(res);
      } catch (err) {
        setPhotoState({
          error:
            err instanceof Error
              ? `Erro ao remover arquivo: ${err.message}`
              : "Não foi possível remover o arquivo.",
        });
      } finally {
        setDeletingPhotoPath(null);
      }
    });
  }

  function handleStartExecution(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("workOrderId", wo.id);

    startExecTransition(async () => {
      try {
        const res = await startWorkOrderExecutionAction(condoSlug, {}, formData);
        setExecState(res);
        if (res.success) {
          setSection("provider");
          void loadDetails({ silent: true });
        }
      } catch (err) {
        setExecState({
          error:
            err instanceof Error
              ? `Erro ao iniciar execução: ${err.message}`
              : "Não foi possível iniciar a execução.",
        });
      }
    });
  }

  function handleGeneratePin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("workOrderId", wo.id);

    startPinTransition(async () => {
      try {
        const res = await generateProviderPinAction(condoSlug, {}, formData);
        setPinState(res);
      } catch (err) {
        setPinState({
          error:
            err instanceof Error
              ? `Erro ao gerar senha: ${err.message}`
              : "Não foi possível gerar a senha da OS.",
        });
      }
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
      try {
        const res = await updateWorkOrderStatusAction(condoSlug, {}, formData);
        setStatusState(res);
        if (res.success) {
          setNote("");
          void loadDetails({ silent: true });
        }
      } catch (err) {
        setStatusState({
          error:
            err instanceof Error
              ? `Erro ao atualizar status: ${err.message}`
              : "Não foi possível atualizar o status da OS.",
        });
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho resumido da OS */}
      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-white/10 dark:bg-[#0F1623]">
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-white px-2 py-0.5 font-mono font-semibold text-slate-800 ring-1 ring-slate-200/80 dark:bg-white/10 dark:text-teal-300 dark:ring-white/10">
            {wo.code}
          </code>
          <Badge variant="secondary">{wo.condoName}</Badge>
          <Badge variant={statusBadgeVariant(wo.status)}>
            {WORK_ORDER_STATUS_LABELS[wo.status]}
          </Badge>
          <Badge variant={priorityBadgeVariant(wo.priority)}>
            Prioridade {WORK_ORDER_PRIORITY_LABELS[wo.priority]}
          </Badge>
          <QuotesProgressBadge wo={{ ...wo, quotes }} />
        </div>
        <p className="pt-1 text-sm font-semibold text-slate-900 dark:text-slate-50">{wo.title}</p>
        <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">{wo.description}</p>
        <div className="flex flex-wrap gap-4 pt-1 text-slate-500 dark:text-slate-400">
          {wo.location && (
            <span>
              Local: <strong className="text-slate-800 dark:text-slate-200">{wo.location}</strong>
            </span>
          )}
          <span>
            Valor estipulado:{" "}
            <strong className="text-slate-800 dark:text-slate-200">
              {formatCentsBRL(wo.estimatedCostCents)}
            </strong>
          </span>
          {wo.finalCostCents !== null && (
            <span>
              Valor final:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {formatCentsBRL(wo.finalCostCents)}
              </strong>
            </span>
          )}
          <span>
            Prestador:{" "}
            <strong className="text-slate-800 dark:text-slate-200">
              {wo.assignedProviderName || "Não definido"}
            </strong>
          </span>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10">
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSection("quotes")}
            className={cn(
              "cursor-pointer border-b-2 px-3 py-2 text-xs font-semibold transition-colors",
              section === "quotes"
                ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
            )}
          >
            Orçamentos & Execução ({quotes.length}/{REQUIRED_QUOTES_COUNT})
          </button>
        )}
        <button
          type="button"
          onClick={() => setSection("provider")}
          className={cn(
            "cursor-pointer border-b-2 px-3 py-2 text-xs font-semibold transition-colors",
            section === "provider"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          Prestador & Finalização
        </button>
        <button
          type="button"
          onClick={() => setSection("status")}
          className={cn(
            "cursor-pointer border-b-2 px-3 py-2 text-xs font-semibold transition-colors",
            section === "status"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          Status & Mural
        </button>
        <button
          type="button"
          onClick={() => setSection("timeline")}
          className={cn(
            "cursor-pointer border-b-2 px-3 py-2 text-xs font-semibold transition-colors",
            section === "timeline"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          Histórico{" "}
          {detailsLoading && !detailsLoaded && updates.length === 0
            ? "(...)"
            : `(${updates.length})`}
        </button>
      </div>

      {/* ABA 1: Orçamentos + Liberação para Em Execução (RF1) */}
      {section === "quotes" && isAdmin && (
        <div className="space-y-4">
          {/* Lista de orçamentos anexados */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Orçamentos anexados ({quotes.length} de {REQUIRED_QUOTES_COUNT})
              </p>
              {wo.quoteWaiverReason && (
                <Badge variant="default">Dispensa registrada</Badge>
              )}
            </div>

            {quotes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
                Nenhum orçamento anexado ainda. Anexe 3 orçamentos ou informe a justificativa de
                dispensa abaixo para avançar para{" "}
                <strong className="text-slate-800 dark:text-slate-200">Em Execução</strong>.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white dark:divide-white/[0.06] dark:border-white/10 dark:bg-[#131A26]">
                {quotes.map((q) => (
                  <div
                    key={q.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-2 p-3 text-xs",
                      q.isSelected && "bg-emerald-50/50 dark:bg-emerald-500/10"
                    )}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {q.supplierName}
                        </span>
                        {q.providerId && (
                          <Badge variant="secondary" className="gap-1">
                            <Wrench className="h-3 w-3 text-teal-700 dark:text-teal-400" />
                            Enviado pelo prestador
                          </Badge>
                        )}
                        {q.isSelected && (
                          <Badge variant="success" className="gap-1">
                            <Trophy className="h-3 w-3" />
                            Vencedor
                          </Badge>
                        )}
                      </div>
                      <p className="text-slate-500 dark:text-slate-400">
                        Valor:{" "}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {formatCentsBRL(q.amountCents)}
                        </strong>{" "}
                        • {q.fileName} ({formatFileSize(q.fileSize)})
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!q.isSelected && isAdmin && isWritable && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="border-emerald-300 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-900 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-200"
                          disabled={
                            quotePending ||
                            selectingQuoteId === q.id ||
                            deletingQuoteId === q.id
                          }
                          onClick={() => handleSelectWinningQuote(q.id)}
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          {selectingQuoteId === q.id ? "Salvando..." : "Marcar vencedor"}
                        </Button>
                      )}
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
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Excluir orçamento de ${q.supplierName}`}
                        title="Excluir orçamento"
                        className="h-8 w-8 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                        disabled={
                          !isWritable ||
                          quotePending ||
                          deletingQuoteId === q.id ||
                          selectingQuoteId === q.id
                        }
                        onClick={() => handleDeleteQuote(q.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {quoteState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {quoteState.error}
            </div>
          )}
          {quoteState.success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              {quoteState.success}
            </div>
          )}

          {/* Formulário de novo orçamento */}
          <form
            onSubmit={handleAddQuote}
            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-[#0F1623]"
          >
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <FileSpreadsheet className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              Anexar orçamento (PDF ou imagem)
            </p>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="quote-supplier" className="text-xs">
                  Fornecedor / Empresa *
                </Label>
                {hasRegisteredProviders ? (
                  <div className="space-y-2">
                    <Select
                      id="quote-supplier"
                      value={supplierChoice}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSupplierChoice(val);
                        if (val !== "__custom__") {
                          setCustomSupplierName("");
                        }
                      }}
                      required
                      disabled={!isWritable || quotePending}
                    >
                      <option value="">Selecione um fornecedor cadastrado...</option>
                      {sortedProviders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.companyName}
                          {p.active ? "" : " (inativo)"}
                        </option>
                      ))}
                      <option value="__custom__">
                        Outro fornecedor (sem cadastro — digitar)...
                      </option>
                    </Select>
                    {supplierChoice === "__custom__" && (
                      <Input
                        id="quote-supplier-custom"
                        name="supplierName"
                        value={customSupplierName}
                        onChange={(e) => setCustomSupplierName(e.target.value)}
                        placeholder="Digite o nome do fornecedor terceiro"
                        required
                        disabled={!isWritable || quotePending}
                      />
                    )}
                  </div>
                ) : (
                  <Input
                    id="quote-supplier"
                    name="supplierName"
                    value={customSupplierName}
                    onChange={(e) => setCustomSupplierName(e.target.value)}
                    placeholder="Ex.: EletroPredial"
                    required
                    disabled={!isWritable || quotePending}
                  />
                )}
              </div>
              <div>
                <Label htmlFor="quote-amount" className="text-xs">Valor do orçamento (R$)</Label>
                <BrlCurrencyInput
                  id="quote-amount"
                  name="amount"
                  value={quoteAmount}
                  onValueChange={setQuoteAmount}
                  disabled={!isWritable || quotePending}
                />
              </div>
              <div>
                <Label htmlFor="quote-file" className="text-xs">Arquivo (PDF/imagem até 4 MB) *</Label>
                <Input
                  key={quoteFileInputKey}
                  ref={quoteFileInputRef}
                  id="quote-file"
                  name="quoteFile"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setSelectedQuoteFile(e.target.files?.[0] ?? null)}
                  className="h-auto bg-white py-1.5 text-xs dark:bg-[#131A26]"
                  disabled={!isWritable || quotePending}
                />
                {selectedQuoteFile && (
                  <div className="mt-1 flex items-center justify-between gap-2 rounded border border-slate-200/80 bg-white px-2 py-1 text-[11px] text-slate-600 dark:border-white/10 dark:bg-[#131A26] dark:text-slate-300">
                    <span className="truncate">
                      {selectedQuoteFile.name} ({formatFileSize(selectedQuoteFile.size)})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedQuoteFile(null);
                        if (quoteFileInputRef.current) quoteFileInputRef.current.value = "";
                        setQuoteFileInputKey((k) => k + 1);
                      }}
                      className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                      aria-label="Remover arquivo selecionado"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={quoteSelected}
                  onChange={(e) => setQuoteSelected(e.target.checked)}
                  disabled={!isWritable || quotePending}
                  className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
                />
                <span>Marcar como orçamento vencedor</span>
              </label>
              <Button type="submit" size="sm" variant="secondary" disabled={!isWritable || quotePending}>
                <Plus className="h-3.5 w-3.5" />
                {quotePending && !deletingQuoteId && !selectingQuoteId
                  ? "Anexando..."
                  : "Anexar orçamento"}
              </Button>
            </div>
          </form>

          {/* Ação: Avançar para "2 - Em Execução" + Gerar Senha do Prestador */}
          {wo.status !== "in_progress" && wo.status !== "completed" && (
            <form
              onSubmit={handleStartExecution}
              className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-4 dark:border-teal-500/30 dark:bg-teal-500/10"
            >
              <p className="text-xs font-semibold text-teal-900 dark:text-teal-200">
                Avançar para &ldquo;2 - Em Execução&rdquo; e liberar acesso do prestador
              </p>

              {execState.error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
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
                        {p.companyName} {p.phone ? `(${formatPhoneMask(p.phone)})` : ""}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {quotes.length < REQUIRED_QUOTES_COUNT && (
                <div>
                  <Label htmlFor="waiver-reason" className="text-xs">
                    Justificativa de dispensa dos 3 orçamentos (obrigatória enquanto houver{" "}
                    {quotes.length}/{REQUIRED_QUOTES_COUNT} orçamentos)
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
            <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
              <p className="font-semibold text-emerald-900 dark:text-emerald-300">
                {activeCredentials.success}
              </p>
              <div className="grid gap-2 rounded-lg border border-emerald-200/70 bg-white p-3 sm:grid-cols-2 dark:border-white/10 dark:bg-[#0F1623]">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">Código da OS:</span>
                  <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                    {wo.code}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    Senha exclusiva desta OS:
                  </span>
                  <p className="font-mono text-sm font-bold tracking-widest text-teal-800 dark:text-teal-300">
                    {activeCredentials.generatedPin}
                  </p>
                </div>
                {activeCredentials.providerLink && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Link direto para o prestador:
                    </span>
                    <p className="truncate font-mono text-xs text-slate-800 dark:text-slate-200">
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
              className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-[#0F1623]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <KeyRound className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  Acesso do Prestador (Link + Código + Senha)
                </p>
                <Badge variant={wo.providerAccessEnabled ? "success" : "secondary"}>
                  {wo.providerAccessEnabled ? "Senha ativa" : "Sem senha ativa"}
                </Badge>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Gere uma senha exclusiva para esta OS e envie pelo WhatsApp. Por segurança, a senha é
                exibida apenas no momento da geração.
              </p>

              {pinState.error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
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
                    type="tel"
                    inputMode="tel"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(formatPhoneMask(e.target.value))}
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
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-white/10 dark:bg-[#131A26]">
            <div className="flex items-center justify-between">
              <p className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Registro de Execução e Fotos (Antes / Depois)
              </p>
              {wo.providerRecordedAt && (
                <span className="text-slate-500 dark:text-slate-400">
                  Registrado em {formatDateTimeBR(wo.providerRecordedAt)}
                </span>
              )}
            </div>

            {(receiptInfo.companyName || receiptInfo.attendantName) && (
              <div className="space-y-1 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-slate-700 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-300">
                {receiptInfo.companyName && (
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">
                      Prestador / Empresa:
                    </strong>{" "}
                    {receiptInfo.companyName}
                  </p>
                )}
                {receiptInfo.attendantName && (
                  <p>
                    <strong className="text-slate-900 dark:text-slate-100">
                      Funcionário que atendeu:
                    </strong>{" "}
                    {receiptInfo.attendantName}
                  </p>
                )}
              </div>
            )}

            {wo.providerCompletionNotes ? (
              <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/60 p-3 text-slate-800 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-slate-200">
                <p className="mb-1 font-semibold text-emerald-900 dark:text-emerald-300">
                  Descrição do que foi feito:
                </p>
                <p className="whitespace-pre-line">{wo.providerCompletionNotes}</p>
              </div>
            ) : (
              <p className="text-slate-500 dark:text-slate-400">
                Aguardando finalização e envio das fotos de Antes e Depois pelo prestador.
              </p>
            )}

            {photoState.error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                {photoState.error}
              </div>
            )}
            {photoState.success && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                {photoState.success}
              </div>
            )}

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <div className="space-y-1.5">
                <p className="font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Fotos de ANTES ({wo.beforePhotos.length})
                </p>
                {wo.beforePhotos.length === 0 ? (
                  <p className="text-slate-400 dark:text-slate-500">Nenhuma foto anexada.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {wo.beforePhotos.map((p) => (
                      <div
                        key={p.path}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
                      >
                        <a
                          href={buildSignedFileUrl("condo-work-orders", p.path)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:text-teal-700 hover:underline dark:hover:text-teal-300"
                        >
                          <Paperclip className="h-3 w-3" /> {p.name}
                        </a>
                        {isAdmin && isWritable && (
                          <button
                            type="button"
                            title="Remover arquivo"
                            aria-label={`Remover ${p.name}`}
                            disabled={deletingPhotoPath === p.path}
                            onClick={() => handleDeletePhoto("before", p.path)}
                            className="ml-1 rounded p-0.5 text-red-600 hover:bg-red-100 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-500/20"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Fotos de DEPOIS ({wo.afterPhotos.length})
                </p>
                {wo.afterPhotos.length === 0 ? (
                  <p className="text-slate-400 dark:text-slate-500">Nenhuma foto anexada.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {wo.afterPhotos.map((p) => (
                      <div
                        key={p.path}
                        className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                      >
                        <a
                          href={buildSignedFileUrl("condo-work-orders", p.path)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:underline"
                        >
                          <Paperclip className="h-3 w-3" /> {p.name}
                        </a>
                        {isAdmin && isWritable && (
                          <button
                            type="button"
                            title="Remover arquivo"
                            aria-label={`Remover ${p.name}`}
                            disabled={deletingPhotoPath === p.path}
                            onClick={() => handleDeletePhoto("after", p.path)}
                            className="ml-1 rounded p-0.5 text-red-600 hover:bg-red-100 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-500/20"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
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
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {statusState.error}
            </div>
          )}
          {statusState.success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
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
                <BrlCurrencyInput
                  id="wo-final-cost"
                  name="finalCost"
                  value={finalCost}
                  onValueChange={setFinalCost}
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
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-[#0F1623]">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={isPublic}
                  onChange={(e) => setIsPublic(e.target.checked)}
                  className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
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

          <div className="flex justify-between gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            {isAdmin ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                disabled={!isWritable}
                onClick={() => {
                  startStatusTransition(async () => {
                    try {
                      const fd = new FormData();
                      fd.set("workOrderId", wo.id);
                      const res = await deleteWorkOrderAction(condoSlug, fd);
                      if (res.error) {
                        setStatusState(res);
                        return;
                      }
                      onClose();
                    } catch (err) {
                      setStatusState({
                        error:
                          err instanceof Error
                            ? `Erro ao excluir OS: ${err.message}`
                            : "Não foi possível excluir a OS.",
                      });
                    }
                  });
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
          {detailsError && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              <span>{detailsError}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void loadDetails()}
              >
                Tentar novamente
              </Button>
            </div>
          )}

          {detailsLoading && !detailsLoaded && updates.length === 0 ? (
            <div className="space-y-2.5" role="status" aria-label="Carregando histórico da OS">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#131A26]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="h-3.5 w-32 animate-pulse rounded-xl bg-slate-200 dark:bg-white/10" />
                    <div className="h-3 w-24 animate-pulse rounded-xl bg-slate-200 dark:bg-white/10" />
                  </div>
                  <div className="h-3 w-4/5 animate-pulse rounded-xl bg-slate-200 dark:bg-white/10" />
                </div>
              ))}
            </div>
          ) : updates.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nenhuma atualização registrada ainda.
            </p>
          ) : (
            updates.map((upd) => (
              <div
                key={upd.id}
                className="space-y-1 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#131A26]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {upd.authorName}
                  </span>
                  <span className="text-slate-400 dark:text-slate-500">
                    {formatDateTimeBR(upd.createdAt)}
                  </span>
                </div>
                {upd.newStatus && (
                  <p className="text-[11px] text-teal-700 dark:text-teal-400">
                    Status:{" "}
                    {upd.previousStatus
                      ? `${WORK_ORDER_STATUS_LABELS[upd.previousStatus]} → `
                      : ""}
                    <strong>{WORK_ORDER_STATUS_LABELS[upd.newStatus]}</strong>
                  </p>
                )}
                <p className="text-slate-700 dark:text-slate-300">{upd.note}</p>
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
  locationOptions,
}: {
  condoSlug: string;
  isAdmin: boolean;
  isWritable: boolean;
  workOrders: WorkOrderListItem[];
  providers: ProviderItem[];
  locationOptions: WorkOrderLocationOptions;
}) {
  const [tab, setTab] = useState<"orders" | "providers">("orders");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending_quotes" | WorkOrderStatus>(
    "all"
  );

  const [createWoOpen, setCreateWoOpen] = useState(false);
  const [createProvOpen, setCreateProvOpen] = useState(false);
  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);

  // Estado Modal "+ Nova OS"
  const beforePhotosInputRef = useRef<HTMLInputElement>(null);
  const hasRegisteredLocations =
    locationOptions.blocks.length > 0 ||
    locationOptions.units.length > 0 ||
    locationOptions.commonAreas.length > 0;
  const [woTitle, setWoTitle] = useState("");
  const [woDesc, setWoDesc] = useState("");
  const [woCategory, setWoCategory] = useState<WorkOrderCategory>("predial");
  const [woLocationChoice, setWoLocationChoice] = useState(
    hasRegisteredLocations ? "" : "__custom__"
  );
  const [woCustomLocation, setWoCustomLocation] = useState("");
  const [woPriority, setWoPriority] = useState<WorkOrderPriority>("medium");
  const [woEstimatedCost, setWoEstimatedCost] = useState("");
  const [woProviderId, setWoProviderId] = useState("");
  const [woDueDate, setWoDueDate] = useState("");
  const [woBeforeFiles, setWoBeforeFiles] = useState<File[]>([]);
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
  const [togglingProviderId, setTogglingProviderId] = useState<string | null>(null);

  // Estado Modal "Editar Prestador"
  const [editingProviderId, setEditingProviderId] = useState<string | null>(null);
  const [editProvCompany, setEditProvCompany] = useState("");
  const [editProvContact, setEditProvContact] = useState("");
  const [editProvSpecialty, setEditProvSpecialty] = useState<WorkOrderCategory>("eletrica");
  const [editProvPhone, setEditProvPhone] = useState("");
  const [editProvEmail, setEditProvEmail] = useState("");
  const [editProvDoc, setEditProvDoc] = useState("");
  const [editProvNotes, setEditProvNotes] = useState("");
  const [editProvState, setEditProvState] = useState<WorkOrderActionState>({});
  const [editProvPending, startEditProvTransition] = useTransition();

  // Estado Modal "Liberar / Convidar Portal do Prestador"
  const [portalInviteProvider, setPortalInviteProvider] = useState<ProviderItem | null>(null);
  const [portalInviteState, setPortalInviteState] = useState<WorkOrderActionState>({});
  const [portalInvitePending, startPortalInviteTransition] = useTransition();

  const activeProviders = useMemo(() => providers.filter((p) => p.active), [providers]);

  const selectedWo = workOrders.find((w) => w.id === selectedWoId) ?? null;

  const kpiStats = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let pendingQuotes = 0;
    let completed = 0;
    for (const wo of workOrders) {
      if (wo.status === "open") {
        open += 1;
        if (wo.quotes.length < REQUIRED_QUOTES_COUNT && !wo.quoteWaiverReason) {
          pendingQuotes += 1;
        }
      } else if (wo.status === "in_progress") {
        inProgress += 1;
      } else if (wo.status === "completed") {
        completed += 1;
      }
    }
    return { open, inProgress, pendingQuotes, completed };
  }, [workOrders]);

  function handleKpiClick(targetFilter: "open" | "in_progress" | "pending_quotes" | "completed") {
    setTab("orders");
    setStatusFilter((prev) => (prev === targetFilter ? "all" : targetFilter));
  }

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((wo) => {
      if (statusFilter === "pending_quotes") {
        if (
          wo.status !== "open" ||
          wo.quotes.length >= REQUIRED_QUOTES_COUNT ||
          Boolean(wo.quoteWaiverReason)
        ) {
          return false;
        }
      } else if (statusFilter !== "all" && wo.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return `${wo.code} ${wo.title} ${wo.location ?? ""} ${wo.assignedProviderName ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [workOrders, search, statusFilter]);

  function handleBeforeFilesChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    setWoBeforeFiles((prev) => {
      const merged = [...prev, ...picked].slice(0, 3);
      return merged;
    });
    e.target.value = "";
  }

  function handleCreateWoSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const resolvedLocation =
      woLocationChoice === "__custom__" ? woCustomLocation.trim() : woLocationChoice;

    startWoTransition(async () => {
      try {
        const preparedFiles = await prepareUploadFiles(woBeforeFiles);
        const payloadErr = validateTotalUploadPayload(preparedFiles);
        if (payloadErr) {
          setWoState({ error: payloadErr });
          return;
        }

        const formData = new FormData();
        formData.set("title", woTitle);
        formData.set("description", woDesc);
        formData.set("category", woCategory);
        formData.set("location", resolvedLocation);
        formData.set("priority", woPriority);
        formData.set("estimatedCost", woEstimatedCost);
        formData.set("providerId", woProviderId);
        formData.set("dueDate", woDueDate);
        formData.set("dispatchMode", "directed");
        formData.set("dispatchNow", "false");
        formData.set("isPublicToResidents", woPublic ? "true" : "false");
        formData.set("publicSummary", woPublicSummary);
        for (const f of preparedFiles) {
          formData.append("beforePhotos", f);
        }

        const res = await createWorkOrderAction(condoSlug, {}, formData);
        setWoState(res);
        if (res.success) {
          setWoTitle("");
          setWoDesc("");
          setWoLocationChoice(hasRegisteredLocations ? "" : "__custom__");
          setWoCustomLocation("");
          setWoEstimatedCost("");
          setWoProviderId("");
          setWoDueDate("");
          setWoBeforeFiles([]);
          if (beforePhotosInputRef.current) beforePhotosInputRef.current.value = "";
          setWoPublic(false);
          setWoPublicSummary("");
          setCreateWoOpen(false);
        }
      } catch (err) {
        setWoState({
          error:
            err instanceof Error
              ? `Falha ao criar OS: ${err.message}`
              : "Não foi possível salvar a OS. Verifique o tamanho dos arquivos e tente novamente.",
        });
      }
    });
  }

  function handleCreateProviderSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startProvTransition(async () => {
      try {
        const res = await createProviderAction(condoSlug, {}, formData);
        setProvState(res);
        if (res.success) {
          setProvCompany("");
          setProvContact("");
          setProvPhone("");
          setProvEmail("");
          setProvDoc("");
          setProvNotes("");
          setCreateProvOpen(false);
        }
      } catch (err) {
        setProvState({
          error:
            err instanceof Error
              ? `Erro ao cadastrar prestador: ${err.message}`
              : "Não foi possível cadastrar o prestador.",
        });
      }
    });
  }

  function handleToggleProvider(providerId: string, nextActive: boolean) {
    setTogglingProviderId(providerId);
    startProvTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("providerId", providerId);
        fd.set("nextActive", nextActive ? "true" : "false");
        await toggleProviderActiveAction(condoSlug, fd);
      } finally {
        setTogglingProviderId(null);
      }
    });
  }

  function openEditProviderModal(provider: ProviderItem) {
    setEditingProviderId(provider.id);
    setEditProvCompany(provider.companyName);
    setEditProvContact(provider.contactName ?? "");
    setEditProvSpecialty(provider.specialty);
    setEditProvPhone(provider.phone ? formatPhoneMask(provider.phone) : "");
    setEditProvEmail(provider.email ?? "");
    setEditProvDoc(provider.documentNumber ? formatCpfCnpjMask(provider.documentNumber) : "");
    setEditProvNotes(provider.notes ?? "");
    setEditProvState({});
  }

  function handleUpdateProviderSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingProviderId || editProvPending) return;

    const formData = new FormData();
    formData.set("providerId", editingProviderId);
    formData.set("companyName", editProvCompany);
    formData.set("contactName", editProvContact);
    formData.set("specialty", editProvSpecialty);
    formData.set("phone", editProvPhone);
    formData.set("email", editProvEmail);
    formData.set("documentNumber", editProvDoc);
    formData.set("notes", editProvNotes);

    startEditProvTransition(async () => {
      try {
        const res = await updateProviderAction(condoSlug, {}, formData);
        setEditProvState(res);
        if (res.success) {
          setEditingProviderId(null);
        }
      } catch (err) {
        setEditProvState({
          error:
            err instanceof Error
              ? `Erro ao atualizar prestador: ${err.message}`
              : "Não foi possível atualizar o prestador.",
        });
      }
    });
  }

  function openPortalInviteModal(provider: ProviderItem) {
    setPortalInviteProvider(provider);
    setPortalInviteState({});
  }

  function handleInviteOrLinkProvider(provider: ProviderItem) {
    if (portalInvitePending) return;
    setPortalInviteState({});
    startPortalInviteTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("providerId", provider.id);
        const res = await inviteOrLinkProviderAction(condoSlug, {}, fd);
        setPortalInviteState(res);
      } catch (err) {
        setPortalInviteState({
          error:
            err instanceof Error
              ? `Erro ao liberar portal: ${err.message}`
              : "Não foi possível liberar ou gerar o convite do portal.",
        });
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Ordens de Serviço
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Fluxo em 3 etapas:{" "}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              1. Em Aberto
            </strong>{" "}
            →{" "}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              2. Em Execução
            </strong>{" "}
            (3 orçamentos ou dispensa + WhatsApp do prestador) →{" "}
            <strong className="font-semibold text-slate-800 dark:text-slate-200">
              3. Finalizada
            </strong>
            .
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

      {/* 4 KPI Summary Cards (clickable filters) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => handleKpiClick("open")}
          aria-pressed={tab === "orders" && statusFilter === "open"}
          className={cn(
            "group cursor-pointer rounded-xl border border-slate-200/90 border-l-4 border-l-teal-600 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:border-l-teal-500 dark:bg-[#131A26]",
            tab === "orders" &&
              statusFilter === "open" &&
              "ring-2 ring-teal-500/40 dark:ring-teal-400/40"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Em Aberto
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                {kpiStats.open}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Aguardando início
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
              <ClipboardList className="h-4.5 w-4.5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleKpiClick("in_progress")}
          aria-pressed={tab === "orders" && statusFilter === "in_progress"}
          className={cn(
            "group cursor-pointer rounded-xl border border-slate-200/90 border-l-4 border-l-amber-500 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:border-l-amber-400 dark:bg-[#131A26]",
            tab === "orders" &&
              statusFilter === "in_progress" &&
              "ring-2 ring-amber-500/40 dark:ring-amber-400/40"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Em Execução
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                {kpiStats.inProgress}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Serviços em andamento
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <Wrench className="h-4.5 w-4.5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleKpiClick("pending_quotes")}
          aria-pressed={tab === "orders" && statusFilter === "pending_quotes"}
          className={cn(
            "group cursor-pointer rounded-xl border border-slate-200/90 border-l-4 border-l-indigo-500 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:border-l-indigo-400 dark:bg-[#131A26]",
            tab === "orders" &&
              statusFilter === "pending_quotes" &&
              "ring-2 ring-indigo-500/40 dark:ring-indigo-400/40"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Orçamentos Pendentes
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                {kpiStats.pendingQuotes}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Abertas com &lt; {REQUIRED_QUOTES_COUNT} orçamentos
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              <FileSpreadsheet className="h-4.5 w-4.5" />
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleKpiClick("completed")}
          aria-pressed={tab === "orders" && statusFilter === "completed"}
          className={cn(
            "group cursor-pointer rounded-xl border border-slate-200/90 border-l-4 border-l-emerald-600 bg-white p-4 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:border-l-emerald-500 dark:bg-[#131A26]",
            tab === "orders" &&
              statusFilter === "completed" &&
              "ring-2 ring-emerald-500/40 dark:ring-emerald-400/40"
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Finalizadas
              </p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-50">
                {kpiStats.completed}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Concluídas e auditadas
              </p>
            </div>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <CheckCircle2 className="h-4.5 w-4.5" />
            </span>
          </div>
        </button>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setTab("orders")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "orders"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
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
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "providers"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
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
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por código OS, título, local ou prestador..."
                  className="pl-9"
                />
              </div>

              <Select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "all" | "pending_quotes" | WorkOrderStatus)
                }
                className="w-56"
                aria-label="Filtrar por status"
              >
                <option value="all">Todos os status</option>
                <option value="open">1 - Em Aberto</option>
                <option value="pending_quotes">Orçamentos pendentes (&lt; 3)</option>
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
                  <ClipboardList className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Nenhuma Ordem de Serviço encontrada
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Clique em{" "}
                    <strong className="text-slate-800 dark:text-slate-200">Nova OS</strong> para
                    cadastrar um serviço.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3">OS / Serviço</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Orçamentos</th>
                        <th className="px-4 py-3">Valor Estipulado</th>
                        <th className="px-4 py-3">Prestador</th>
                        <th className="px-5 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {filteredOrders.map((wo) => (
                        <tr
                          key={wo.id}
                          role="button"
                          tabIndex={0}
                          aria-label={`Abrir detalhes da ${wo.code} — ${wo.title}`}
                          onClick={() => setSelectedWoId(wo.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setSelectedWoId(wo.id);
                            }
                          }}
                          className="group cursor-pointer transition-colors hover:bg-teal-50/40 focus-visible:bg-teal-50/50 focus-visible:outline-none dark:hover:bg-white/[0.04] dark:focus-visible:bg-white/[0.06]"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-800 dark:bg-white/10 dark:text-teal-300">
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
                            <p className="mt-1 font-semibold text-slate-900 group-hover:text-teal-800 dark:text-slate-100 dark:group-hover:text-teal-300">
                              {wo.title}
                            </p>
                            {wo.location && (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Local: {wo.location}
                              </p>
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
                          <td className="px-4 py-3.5 text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200">
                            {formatCentsBRL(wo.estimatedCostCents)}
                          </td>
                          <td className="px-4 py-3.5 text-xs">
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {wo.assignedProviderName || "A definir"}
                            </p>
                            {wo.providerAccessEnabled && (
                              <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                Senha WhatsApp ativa
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedWoId(wo.id);
                              }}
                              onKeyDown={(e) => e.stopPropagation()}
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
                <Briefcase className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Nenhum prestador cadastrado ainda
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Empresa / Prestador</th>
                      <th className="px-4 py-3">Especialidade</th>
                      <th className="px-4 py-3">WhatsApp / E-mail</th>
                      <th className="px-4 py-3">Status</th>
                      {isAdmin && <th className="px-5 py-3 text-right">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                    {providers.map((p) => (
                      <tr
                        key={p.id}
                        className="transition-colors hover:bg-teal-50/40 dark:hover:bg-white/[0.04]"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {p.companyName}
                          </p>
                          {p.contactName && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Contato: {p.contactName}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant="secondary">
                            {WORK_ORDER_CATEGORY_LABELS[p.specialty]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                          {[p.phone ? formatPhoneMask(p.phone) : null, p.email]
                            .filter(Boolean)
                            .join(" • ") || "—"}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={p.active ? "success" : "secondary"}>
                              {p.active ? "Ativo" : "Inativo"}
                            </Badge>
                            <Badge variant={p.hasPortalAccount ? "success" : "secondary"}>
                              {p.hasPortalAccount ? "Portal ativo" : "Avulso (sem login)"}
                            </Badge>
                          </div>
                        </td>
                        {isAdmin && (
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {!p.hasPortalAccount && isWritable && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="default"
                                  disabled={!p.active || togglingProviderId === p.id}
                                  onClick={() => openPortalInviteModal(p)}
                                >
                                  <UserPlus className="h-3.5 w-3.5" />
                                  Liberar / Convidar portal
                                </Button>
                              )}
                              {isWritable && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={togglingProviderId === p.id}
                                  onClick={() => openEditProviderModal(p)}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  Editar
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!isWritable || togglingProviderId === p.id}
                                onClick={() => handleToggleProvider(p.id, !p.active)}
                              >
                                {togglingProviderId === p.id
                                  ? "Salvando..."
                                  : p.active
                                    ? "Desativar"
                                    : "Reativar"}
                              </Button>
                            </div>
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
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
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
            <div className="sm:col-span-2">
              <Label htmlFor="wo-location">Local (Blocos / Unidades / Áreas)</Label>
              {hasRegisteredLocations ? (
                <div className="space-y-2">
                  <Select
                    id="wo-location"
                    value={woLocationChoice}
                    onChange={(e) => setWoLocationChoice(e.target.value)}
                  >
                    <option value="">Selecione um local cadastrado...</option>
                    {locationOptions.blocks.length > 0 && (
                      <optgroup label="Blocos">
                        {locationOptions.blocks.map((blk) => (
                          <option key={`blk-${blk}`} value={blk}>
                            {blk}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {locationOptions.units.length > 0 && (
                      <optgroup label="Unidades / Apartamentos">
                        {locationOptions.units.map((unitLabel) => (
                          <option key={`unit-${unitLabel}`} value={unitLabel}>
                            {unitLabel}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {locationOptions.commonAreas.length > 0 && (
                      <optgroup label="Áreas Comuns">
                        {locationOptions.commonAreas.map((area) => (
                          <option key={`area-${area}`} value={area}>
                            {area}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <option value="__custom__">Outro local (digitar manualmente)...</option>
                  </Select>
                  {woLocationChoice === "__custom__" && (
                    <Input
                      id="wo-location-custom"
                      value={woCustomLocation}
                      onChange={(e) => setWoCustomLocation(e.target.value)}
                      placeholder="Ex.: Casa de bombas, Portaria, Garagem G1"
                    />
                  )}
                </div>
              ) : (
                <Input
                  id="wo-location"
                  value={woCustomLocation}
                  onChange={(e) => setWoCustomLocation(e.target.value)}
                  placeholder="Ex.: Cobertura Bloco A"
                />
              )}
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
              <BrlCurrencyInput
                id="wo-est"
                name="estimatedCost"
                value={woEstimatedCost}
                onValueChange={setWoEstimatedCost}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="wo-provider">Prestador designado (opcional)</Label>
              <Select
                id="wo-provider"
                name="providerId"
                value={woProviderId}
                onChange={(e) => setWoProviderId(e.target.value)}
              >
                <option value="">
                  {activeProviders.length > 0
                    ? "Definir depois (nenhum prestador designado)"
                    : "Nenhum prestador ativo cadastrado (definir depois)"}
                </option>
                {activeProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.companyName} — {WORK_ORDER_CATEGORY_LABELS[p.specialty]}
                  </option>
                ))}
              </Select>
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
              Fotos iniciais (opcional — até 3 imagens/PDF, máx. 4 MB no total)
            </Label>
            <Input
              ref={beforePhotosInputRef}
              id="wo-before-photos"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleBeforeFilesChange}
              className="h-auto py-2"
            />
            {woBeforeFiles.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {woBeforeFiles.map((file, idx) => (
                  <span
                    key={`${file.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200"
                  >
                    <Paperclip className="h-3 w-3 text-slate-400 dark:text-slate-500" />
                    <span className="max-w-[180px] truncate">{file.name}</span>
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      ({formatFileSize(file.size)})
                    </span>
                    <button
                      type="button"
                      aria-label={`Remover ${file.name}`}
                      onClick={() =>
                        setWoBeforeFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded p-0.5 text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-500/20"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-white/10 dark:bg-[#0F1623]">
            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={woPublic}
                onChange={(e) => setWoPublic(e.target.checked)}
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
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

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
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
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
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
                type="tel"
                inputMode="tel"
                value={provPhone}
                onChange={(e) => setProvPhone(formatPhoneMask(e.target.value))}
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
              inputMode="numeric"
              value={provDoc}
              onChange={(e) => setProvDoc(formatCpfCnpjMask(e.target.value))}
              placeholder="000.000.000-00 ou 00.000.000/0000-00"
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

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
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

      {/* Modal: Editar Prestador */}
      <Modal
        open={Boolean(editingProviderId)}
        onClose={() => setEditingProviderId(null)}
        title="Editar prestador de serviço"
        size="md"
      >
        <form onSubmit={handleUpdateProviderSubmit} className="space-y-4">
          {editProvState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {editProvState.error}
            </div>
          )}

          <div>
            <Label htmlFor="edit-prov-company">Empresa ou nome do prestador *</Label>
            <Input
              id="edit-prov-company"
              name="companyName"
              value={editProvCompany}
              onChange={(e) => setEditProvCompany(e.target.value)}
              required
              disabled={!isWritable || editProvPending}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-prov-specialty">Especialidade *</Label>
              <Select
                id="edit-prov-specialty"
                name="specialty"
                value={editProvSpecialty}
                onChange={(e) => setEditProvSpecialty(e.target.value as WorkOrderCategory)}
                disabled={!isWritable || editProvPending}
              >
                {WORK_ORDER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {WORK_ORDER_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-prov-contact">Contato</Label>
              <Input
                id="edit-prov-contact"
                name="contactName"
                value={editProvContact}
                onChange={(e) => setEditProvContact(e.target.value)}
                disabled={!isWritable || editProvPending}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-prov-phone">WhatsApp / Telefone</Label>
              <Input
                id="edit-prov-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                value={editProvPhone}
                onChange={(e) => setEditProvPhone(formatPhoneMask(e.target.value))}
                placeholder="(11) 99999-9999"
                disabled={!isWritable || editProvPending}
              />
            </div>
            <div>
              <Label htmlFor="edit-prov-email">E-mail</Label>
              <Input
                id="edit-prov-email"
                name="email"
                type="email"
                value={editProvEmail}
                onChange={(e) => setEditProvEmail(e.target.value)}
                disabled={!isWritable || editProvPending}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="edit-prov-doc">CPF / CNPJ (opcional)</Label>
            <Input
              id="edit-prov-doc"
              name="documentNumber"
              inputMode="numeric"
              value={editProvDoc}
              onChange={(e) => setEditProvDoc(formatCpfCnpjMask(e.target.value))}
              placeholder="000.000.000-00 ou 00.000.000/0000-00"
              disabled={!isWritable || editProvPending}
            />
          </div>

          <div>
            <Label htmlFor="edit-prov-notes">Observações</Label>
            <Textarea
              id="edit-prov-notes"
              name="notes"
              value={editProvNotes}
              onChange={(e) => setEditProvNotes(e.target.value)}
              rows={2}
              disabled={!isWritable || editProvPending}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingProviderId(null)}
              disabled={editProvPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || editProvPending}>
              {editProvPending ? "Salvando..." : "Salvar alterações"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Liberar / Convidar Portal do Prestador */}
      <Modal
        open={Boolean(portalInviteProvider)}
        onClose={() => {
          setPortalInviteProvider(null);
          setPortalInviteState({});
        }}
        title="Portal do Prestador"
        description={
          portalInviteProvider
            ? `Libere o acesso de "${portalInviteProvider.companyName}" para enviar orçamentos e gerenciar suas OS.`
            : undefined
        }
        size="md"
      >
        {portalInviteProvider && (
          <div className="space-y-4">
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-white/10 dark:bg-[#0F1623]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Empresa / Prestador</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {portalInviteProvider.companyName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">E-mail</span>
                <span className="font-medium text-slate-900 dark:text-slate-200">
                  {portalInviteProvider.email || "Não informado"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">WhatsApp</span>
                <span className="font-medium text-slate-900 dark:text-slate-200">
                  {portalInviteProvider.phone
                    ? formatPhoneMask(portalInviteProvider.phone)
                    : "Não informado"}
                </span>
              </div>
            </div>

            {!portalInviteProvider.email ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  Para liberar ou convidar este prestador para o portal, informe primeiro um{" "}
                  <strong>e-mail</strong> no cadastro dele.
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPortalInviteProvider(null);
                      setPortalInviteState({});
                    }}
                  >
                    Fechar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const target = portalInviteProvider;
                      setPortalInviteProvider(null);
                      setPortalInviteState({});
                      openEditProviderModal(target);
                    }}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar prestador
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {portalInviteState.error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                    {portalInviteState.error}
                  </div>
                )}

                {portalInviteState.success && (
                  <div className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100">
                    <p className="font-semibold text-emerald-900 dark:text-emerald-300">
                      {portalInviteState.success}
                    </p>

                    {portalInviteState.providerLink && (
                      <div className="space-y-1 rounded-lg border border-emerald-200/70 bg-white p-3 dark:border-white/10 dark:bg-[#0F1623]">
                        <span className="text-slate-500 dark:text-slate-400">
                          Link de ativação (válido por 7 dias):
                        </span>
                        <p className="break-all font-mono text-xs text-slate-800 dark:text-teal-300">
                          {portalInviteState.providerLink}
                        </p>
                      </div>
                    )}

                    {(portalInviteState.whatsappUrl ||
                      portalInviteState.providerLink ||
                      portalInviteState.whatsappMessage) && (
                      <div className="flex flex-wrap gap-2">
                        {portalInviteState.whatsappUrl && (
                          <a
                            href={portalInviteState.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button
                              type="button"
                              size="sm"
                              className="bg-emerald-600 hover:bg-emerald-700"
                            >
                              <MessageCircle className="h-4 w-4" />
                              Enviar pelo WhatsApp
                            </Button>
                          </a>
                        )}
                        {portalInviteState.providerLink && (
                          <CopyButton
                            value={portalInviteState.providerLink}
                            label="Copiar link"
                          />
                        )}
                        {portalInviteState.whatsappMessage && (
                          <CopyButton
                            value={portalInviteState.whatsappMessage}
                            label="Copiar mensagem"
                          />
                        )}
                      </div>
                    )}
                  </div>
                )}

                {!portalInviteState.success && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Se já existir uma conta CondoFlow com o e-mail{" "}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {portalInviteProvider.email}
                    </strong>
                    , ela será vinculada automaticamente. Caso contrário, geraremos um link de
                    ativação válido por 7 dias para enviar pelo WhatsApp.
                  </p>
                )}

                <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPortalInviteProvider(null);
                      setPortalInviteState({});
                    }}
                  >
                    Fechar
                  </Button>
                  {!portalInviteState.success && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={!isWritable || portalInvitePending}
                      onClick={() => handleInviteOrLinkProvider(portalInviteProvider)}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      {portalInvitePending ? "Processando..." : "Liberar / Gerar convite"}
                    </Button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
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
            key={selectedWo.id}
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
