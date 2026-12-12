"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileSpreadsheet,
  Lock,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Trophy,
  Wrench,
  X,
} from "lucide-react";
import { BRAND } from "@/config/brand";
import { logoutAction } from "@/app/(auth)/actions";
import {
  providerAddProgressUpdateAction,
  providerCompleteWorkOrderAction,
  providerDeleteOwnQuoteAction,
  providerSubmitOrUpdateQuoteAction,
  providerUpdateScheduleAction,
  type ProviderPortalActionState,
} from "@/app/(app)/provider/actions";
import type {
  ProviderPortalDetailsResponse,
  ProviderPortalQuoteItem,
  ProviderPortalUpdateItem,
} from "@/modules/work-orders/provider-portal-schemas";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";
import {
  formatBrlInputMask,
  formatCentsBRL,
  WORK_ORDER_CATEGORY_LABELS,
  WORK_ORDER_PRIORITY_LABELS,
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderCategory,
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
import { CONDO_STATUS_LABELS, type CondoStatus } from "@/types/domain";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface ProviderPortalCondoLink {
  providerId: string;
  condominiumId: string;
  condoSlug: string;
  condoName: string;
  condoStatus: CondoStatus;
  isWritable: boolean;
  companyName: string;
  specialty: WorkOrderCategory;
  phone: string | null;
  email: string | null;
}

export interface ProviderPortalWorkOrderItem {
  id: string;
  condominiumId: string;
  condoName: string;
  condoSlug: string;
  condoStatus: CondoStatus;
  isWritable: boolean;
  myProviderId: string;
  myCompanyName: string;
  isAssignedToMe: boolean;
  isAvailableForMe: boolean;
  code: string;
  title: string;
  description: string;
  category: WorkOrderCategory;
  location: string | null;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  scheduledFor: string | null;
  dueDate: string | null;
  beforePhotos: WorkOrderAttachmentMeta[];
  afterPhotos: WorkOrderAttachmentMeta[];
  providerCompletionNotes: string | null;
  providerRecordedAt: string | null;
  providerCompletedByName: string | null;
  completedAt: string | null;
  createdAt: string;
  myQuote: ProviderPortalQuoteItem | null;
}

interface ProviderWorkspaceProps {
  providerLinks: ProviderPortalCondoLink[];
  workOrders: ProviderPortalWorkOrderItem[];
  userName: string;
  hasOtherContexts: boolean;
}

type PortalTab = "mine" | "available";
type MineStatusFilter = "all" | "open" | "in_progress" | "scheduled" | "accepted" | "completed" | "canceled";
type ModalSubTab = "quote" | "progress" | "complete";

const EXECUTING_STATUSES: readonly WorkOrderStatus[] = ["in_progress", "accepted", "scheduled"];

function isExecutingStatus(status: WorkOrderStatus): boolean {
  return EXECUTING_STATUSES.includes(status);
}

function priorityBadgeVariant(p: WorkOrderPriority) {
  if (p === "urgent") return "destructive" as const;
  if (p === "high") return "warning" as const;
  if (p === "medium") return "default" as const;
  return "secondary" as const;
}

function statusBadgeVariant(s: WorkOrderStatus) {
  if (s === "completed") return "success" as const;
  if (s === "canceled" || s === "declined") return "destructive" as const;
  if (s === "in_progress" || s === "offered") return "warning" as const;
  return "default" as const;
}

function condoStatusBadgeVariant(status: CondoStatus) {
  if (status === "active") return "success" as const;
  if (status === "suspended") return "destructive" as const;
  return "warning" as const;
}

function formatDateBR(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(date);
}

function getLocalDateTimeValue(isoOrNull?: string | null): string {
  const base = isoOrNull ? new Date(isoOrNull) : new Date();
  const date = Number.isNaN(base.getTime()) ? new Date() : base;
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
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
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">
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

function ProviderWorkOrderRow({
  wo,
  showCondoBadge,
  onSelect,
}: {
  wo: ProviderPortalWorkOrderItem;
  showCondoBadge: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Abrir detalhes da ${wo.code} — ${wo.title}`}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className="group flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm transition hover:border-teal-400 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:flex-row sm:items-center dark:border-white/10 dark:bg-[#131A26] dark:hover:border-teal-400/60"
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 dark:bg-white/10 dark:text-teal-300">
            {wo.code}
          </code>
          <Badge variant={statusBadgeVariant(wo.status)}>
            {WORK_ORDER_STATUS_LABELS[wo.status]}
          </Badge>
          <Badge variant={priorityBadgeVariant(wo.priority)}>
            {WORK_ORDER_PRIORITY_LABELS[wo.priority]}
          </Badge>
          <Badge variant="secondary">
            {WORK_ORDER_CATEGORY_LABELS[wo.category] ?? wo.category}
          </Badge>

          {wo.isAssignedToMe && (
            <Badge variant="default" className="gap-1">
              <Wrench className="h-3 w-3" />
              Designada
            </Badge>
          )}

          {wo.myQuote?.isSelected ? (
            <Badge variant="success" className="gap-1">
              <Trophy className="h-3 w-3" />
              Orçamento escolhido
              {wo.myQuote.amountCents !== null && ` • ${formatCentsBRL(wo.myQuote.amountCents)}`}
            </Badge>
          ) : wo.myQuote ? (
            <Badge variant="default" className="gap-1">
              <FileSpreadsheet className="h-3 w-3" />
              Orçamento enviado
              {wo.myQuote.amountCents !== null && ` • ${formatCentsBRL(wo.myQuote.amountCents)}`}
            </Badge>
          ) : null}

          {showCondoBadge && (
            <Badge variant="secondary" className="gap-1">
              <Building2 className="h-3 w-3" />
              {wo.condoName}
            </Badge>
          )}
        </div>

        <h3 className="truncate text-sm font-semibold text-slate-900 group-hover:text-teal-700 dark:text-slate-50 dark:group-hover:text-teal-300">
          {wo.title}
        </h3>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          {wo.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3 w-3 text-slate-400 dark:text-slate-500" />
              {wo.location}
            </span>
          )}
          {wo.scheduledFor && (
            <span className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400">
              <Calendar className="h-3 w-3" />
              Agendada: {formatDateTimeBR(wo.scheduledFor)}
            </span>
          )}
          {wo.dueDate && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-slate-400 dark:text-slate-500" />
              Prazo: {formatDateBR(wo.dueDate)}
            </span>
          )}
          <span>Criada em {formatDateTimeBR(wo.createdAt)}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation();
            onSelect();
          }}
          onKeyDown={(e) => e.stopPropagation()}
        >
          Abrir OS
        </Button>
      </div>
    </div>
  );
}

function ManageProviderWorkOrderModal({
  wo,
  onClose,
}: {
  wo: ProviderPortalWorkOrderItem;
  onClose: () => void;
}) {
  const router = useRouter();

  const showQuoteTab = wo.status === "open" || wo.myQuote !== null;
  const showAssignedTabs = wo.isAssignedToMe;

  const getDefaultTab = (): ModalSubTab => {
    if (wo.status === "open" && showQuoteTab) return "quote";
    if (showAssignedTabs && wo.status === "completed") return "complete";
    if (showAssignedTabs) return "progress";
    return "quote";
  };

  const [activeTab, setActiveTab] = useState<ModalSubTab>(getDefaultTab);

  // Detalhes sob demanda (timeline + meu orçamento atualizado)
  const [updates, setUpdates] = useState<ProviderPortalUpdateItem[]>([]);
  const [myQuote, setMyQuote] = useState<ProviderPortalQuoteItem | null>(wo.myQuote);
  const [detailsLoading, setDetailsLoading] = useState(true);
  const [detailsLoaded, setDetailsLoaded] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const detailsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setMyQuote(wo.myQuote);
  }, [wo.myQuote]);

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
        const res = await fetch(
          `/api/provider-portal/work-orders/${encodeURIComponent(wo.id)}/details`,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );
        if (!res.ok) {
          throw new Error("Não foi possível carregar os detalhes da OS.");
        }
        const data = (await res.json()) as ProviderPortalDetailsResponse;
        if (controller.signal.aborted) return;
        if (Array.isArray(data.updates)) {
          setUpdates(data.updates);
        }
        if ("myQuote" in data) {
          setMyQuote(data.myQuote ?? null);
        }
        setDetailsLoaded(true);
      } catch (err) {
        if (controller.signal.aborted) return;
        setDetailsError(
          err instanceof Error ? err.message : "Erro ao carregar histórico da OS."
        );
      } finally {
        if (!controller.signal.aborted) {
          setDetailsLoading(false);
        }
      }
    },
    [wo.id]
  );

  useEffect(() => {
    void loadDetails();
    return () => {
      detailsAbortRef.current?.abort();
    };
  }, [loadDetails]);

  // --- Estado: Meu Orçamento ---
  const [editingQuote, setEditingQuote] = useState<boolean>(!wo.myQuote);
  const [confirmDeleteQuote, setConfirmDeleteQuote] = useState(false);
  const [quoteAmount, setQuoteAmount] = useState(
    wo.myQuote?.amountCents !== null && wo.myQuote?.amountCents !== undefined
      ? formatBrlInputMask(String(wo.myQuote.amountCents))
      : ""
  );
  const [quoteNotes, setQuoteNotes] = useState(wo.myQuote?.notes ?? "");
  const [quoteFile, setQuoteFile] = useState<File | null>(null);
  const [quoteFileKey, setQuoteFileKey] = useState(0);
  const [quoteState, setQuoteState] = useState<ProviderPortalActionState>({});
  const [quotePending, startQuoteTransition] = useTransition();
  const [deleteQuotePending, startDeleteQuoteTransition] = useTransition();

  // --- Estado: Agendamento ---
  const [scheduledFor, setScheduledFor] = useState(
    wo.scheduledFor ? getLocalDateTimeValue(wo.scheduledFor) : ""
  );
  const [scheduleNote, setScheduleNote] = useState("");
  const [scheduleState, setScheduleState] = useState<ProviderPortalActionState>({});
  const [schedulePending, startScheduleTransition] = useTransition();

  useEffect(() => {
    setScheduledFor(wo.scheduledFor ? getLocalDateTimeValue(wo.scheduledFor) : "");
  }, [wo.scheduledFor]);

  // --- Estado: Andamento (Progress Update) ---
  const [progressNote, setProgressNote] = useState("");
  const [progressFiles, setProgressFiles] = useState<File[]>([]);
  const [progressState, setProgressState] = useState<ProviderPortalActionState>({});
  const [progressPending, startProgressTransition] = useTransition();

  // --- Estado: Finalizar OS ---
  const [attendantName, setAttendantName] = useState("");
  const [recordedAt, setRecordedAt] = useState(() => getLocalDateTimeValue());
  const [completionNotes, setCompletionNotes] = useState("");
  const [beforeFiles, setBeforeFiles] = useState<File[]>([]);
  const [afterFiles, setAfterFiles] = useState<File[]>([]);
  const [completeState, setCompleteState] = useState<ProviderPortalActionState>({});
  const [completePending, startCompleteTransition] = useTransition();

  function handlePickMultiFiles(
    setter: React.Dispatch<React.SetStateAction<File[]>>,
    e: React.ChangeEvent<HTMLInputElement>,
    maxFiles = 3
  ) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    setter((prev) => [...prev, ...picked].slice(0, maxFiles));
    e.target.value = "";
  }

  function handleStartEditQuote() {
    setQuoteAmount(
      myQuote?.amountCents !== null && myQuote?.amountCents !== undefined
        ? formatBrlInputMask(String(myQuote.amountCents))
        : ""
    );
    setQuoteNotes(myQuote?.notes ?? "");
    setQuoteFile(null);
    setQuoteFileKey((k) => k + 1);
    setQuoteState({});
    setConfirmDeleteQuote(false);
    setEditingQuote(true);
  }

  function handleSubmitQuote(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (quotePending) return;

    if (!quoteAmount.trim()) {
      setQuoteState({ error: "Informe o valor do orçamento em reais." });
      return;
    }

    if (!myQuote && !quoteFile) {
      setQuoteState({ error: "Anexe o arquivo do orçamento (PDF ou imagem até 5 MB)." });
      return;
    }

    startQuoteTransition(async () => {
      try {
        let preparedFile: File | null = null;
        if (quoteFile) {
          preparedFile = await prepareUploadFile(quoteFile);
          const payloadErr = validateTotalUploadPayload([preparedFile]);
          if (payloadErr) {
            setQuoteState({ error: payloadErr });
            return;
          }
        }

        const fd = new FormData();
        fd.set("workOrderId", wo.id);
        fd.set("amount", quoteAmount.trim());
        fd.set("notes", quoteNotes.trim());
        if (preparedFile) {
          fd.set("quoteFile", preparedFile);
        }

        const res = await providerSubmitOrUpdateQuoteAction({}, fd);
        setQuoteState(res);
        if (res.success) {
          setQuoteFile(null);
          setQuoteFileKey((k) => k + 1);
          setEditingQuote(false);
          router.refresh();
          await loadDetails({ silent: true });
        }
      } catch (err) {
        setQuoteState({
          error:
            err instanceof Error
              ? `Falha ao enviar orçamento: ${err.message}`
              : "Não foi possível enviar o orçamento. Tente novamente.",
        });
      }
    });
  }

  function handleDeleteQuote() {
    if (!myQuote || deleteQuotePending) return;
    const quoteId = myQuote.id;
    startDeleteQuoteTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("quoteId", quoteId);
        const res = await providerDeleteOwnQuoteAction(fd);
        setQuoteState(res);
        if (res.success) {
          setConfirmDeleteQuote(false);
          setMyQuote(null);
          setQuoteAmount("");
          setQuoteNotes("");
          setQuoteFile(null);
          setQuoteFileKey((k) => k + 1);
          setEditingQuote(true);
          router.refresh();
          await loadDetails({ silent: true });
        }
      } catch (err) {
        setQuoteState({
          error:
            err instanceof Error
              ? `Falha ao excluir orçamento: ${err.message}`
              : "Não foi possível excluir o orçamento. Tente novamente.",
        });
      }
    });
  }

  function handleUpdateSchedule(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (schedulePending) return;
    if (!scheduledFor.trim()) {
      setScheduleState({ error: "Informe a data e hora do agendamento." });
      return;
    }

    startScheduleTransition(async () => {
      try {
        const fd = new FormData();
        fd.set("workOrderId", wo.id);
        fd.set("scheduledFor", scheduledFor);
        fd.set("note", scheduleNote.trim());
        const res = await providerUpdateScheduleAction({}, fd);
        setScheduleState(res);
        if (res.success) {
          setScheduleNote("");
          router.refresh();
          await loadDetails({ silent: true });
        }
      } catch (err) {
        setScheduleState({
          error:
            err instanceof Error
              ? `Falha ao salvar agendamento: ${err.message}`
              : "Não foi possível atualizar o agendamento.",
        });
      }
    });
  }

  function handleAddProgressUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (progressPending) return;
    if (progressNote.trim().length < 3) {
      setProgressState({ error: "Descreva a atualização com pelo menos 3 caracteres." });
      return;
    }

    startProgressTransition(async () => {
      try {
        const prepared =
          progressFiles.length > 0 ? await prepareUploadFiles(progressFiles) : [];
        if (prepared.length > 0) {
          const payloadErr = validateTotalUploadPayload(prepared);
          if (payloadErr) {
            setProgressState({ error: payloadErr });
            return;
          }
        }

        const fd = new FormData();
        fd.set("workOrderId", wo.id);
        fd.set("note", progressNote.trim());
        for (const file of prepared) {
          fd.append("attachments", file);
        }

        const res = await providerAddProgressUpdateAction({}, fd);
        setProgressState(res);
        if (res.success) {
          setProgressNote("");
          setProgressFiles([]);
          router.refresh();
          await loadDetails({ silent: true });
        }
      } catch (err) {
        setProgressState({
          error:
            err instanceof Error
              ? `Falha ao registrar andamento: ${err.message}`
              : "Não foi possível enviar a atualização. Tente novamente.",
        });
      }
    });
  }

  function handleCompleteWorkOrder(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (completePending) return;

    if (beforeFiles.length === 0) {
      setCompleteState({ error: "Anexe pelo menos 1 foto de ANTES do trabalho." });
      return;
    }
    if (afterFiles.length === 0) {
      setCompleteState({ error: "Anexe pelo menos 1 foto de DEPOIS do trabalho." });
      return;
    }

    startCompleteTransition(async () => {
      try {
        const [preparedBefore, preparedAfter] = await Promise.all([
          prepareUploadFiles(beforeFiles),
          prepareUploadFiles(afterFiles),
        ]);
        const payloadErr = validateTotalUploadPayload([...preparedBefore, ...preparedAfter]);
        if (payloadErr) {
          setCompleteState({ error: payloadErr });
          return;
        }

        const fd = new FormData();
        fd.set("workOrderId", wo.id);
        fd.set("attendantName", attendantName.trim());
        fd.set("recordedAt", recordedAt);
        fd.set("completionNotes", completionNotes.trim());
        for (const file of preparedBefore) fd.append("beforePhotos", file);
        for (const file of preparedAfter) fd.append("afterPhotos", file);

        const res = await providerCompleteWorkOrderAction({}, fd);
        setCompleteState(res);
        if (res.success) {
          setBeforeFiles([]);
          setAfterFiles([]);
          router.refresh();
          await loadDetails({ silent: true });
        }
      } catch (err) {
        setCompleteState({
          error:
            err instanceof Error
              ? `Falha ao finalizar OS: ${err.message}`
              : "Não foi possível enviar as fotos. Tente fotos menores ou menos arquivos por vez.",
        });
      }
    });
  }

  const canEditOwnQuote =
    (wo.isAssignedToMe || wo.isAvailableForMe) &&
    wo.status === "open" &&
    wo.isWritable &&
    !myQuote?.isSelected;
  const canUpdateExecution =
    wo.isAssignedToMe && wo.isWritable && wo.status !== "completed" && wo.status !== "canceled";
  const canFinalizeNow = wo.isAssignedToMe && wo.isWritable && isExecutingStatus(wo.status);

  return (
    <div className="space-y-5">
      {/* Resumo Técnico da OS (ZERO dados comerciais ou orçamentos concorrentes) */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-[#0F1623]">
        <div className="flex flex-wrap items-center gap-1.5">
          <code className="rounded bg-white px-2 py-0.5 font-mono text-xs font-semibold text-slate-800 ring-1 ring-slate-200 dark:bg-white/10 dark:text-teal-300 dark:ring-white/10">
            {wo.code}
          </code>
          <Badge variant={statusBadgeVariant(wo.status)}>
            {WORK_ORDER_STATUS_LABELS[wo.status]}
          </Badge>
          <Badge variant={priorityBadgeVariant(wo.priority)}>
            Prioridade: {WORK_ORDER_PRIORITY_LABELS[wo.priority]}
          </Badge>
          <Badge variant="secondary">
            {WORK_ORDER_CATEGORY_LABELS[wo.category] ?? wo.category}
          </Badge>
          <Badge variant="secondary" className="gap-1">
            <Building2 className="h-3 w-3" />
            {wo.condoName}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-4 dark:text-slate-300">
          <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200/80 dark:bg-[#131A26] dark:ring-white/10">
            <p className="text-[11px] text-slate-400 dark:text-slate-400">Local do serviço</p>
            <p className="font-medium text-slate-800 dark:text-slate-100">
              {wo.location || "Não informado"}
            </p>
          </div>
          <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200/80 dark:bg-[#131A26] dark:ring-white/10">
            <p className="text-[11px] text-slate-400 dark:text-slate-400">Prazo desejado</p>
            <p className="font-medium text-slate-800 dark:text-slate-100">
              {formatDateBR(wo.dueDate)}
            </p>
          </div>
          <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200/80 dark:bg-[#131A26] dark:ring-white/10">
            <p className="text-[11px] text-slate-400 dark:text-slate-400">Agendamento</p>
            <p className="font-medium text-teal-700 dark:text-teal-400">
              {wo.scheduledFor ? formatDateTimeBR(wo.scheduledFor) : "Ainda não agendado"}
            </p>
          </div>
          <div className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200/80 dark:bg-[#131A26] dark:ring-white/10">
            <p className="text-[11px] text-slate-400 dark:text-slate-400">Sua empresa vinculada</p>
            <p className="truncate font-medium text-slate-800 dark:text-slate-100">
              {wo.myCompanyName}
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-white p-3 ring-1 ring-slate-200/80 dark:bg-[#131A26] dark:ring-white/10">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-400">
            Escopo técnico
          </p>
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
            {wo.description}
          </p>
        </div>

        {wo.beforePhotos.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Fotos iniciais / Antes ({wo.beforePhotos.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {wo.beforePhotos.map((p) => (
                <a
                  key={p.path}
                  href={buildSignedFileUrl("condo-work-orders", p.path)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-500 hover:text-teal-800 dark:border-white/10 dark:bg-[#131A26] dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-300"
                >
                  <Paperclip className="h-3.5 w-3.5 text-slate-400" />
                  <span className="max-w-[180px] truncate">{p.name}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sub-abas da OS */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-white/10">
        {showQuoteTab && (
          <button
            type="button"
            onClick={() => setActiveTab("quote")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition",
              activeTab === "quote"
                ? "bg-teal-600 text-white shadow-xs dark:bg-teal-500 dark:text-slate-950"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
            )}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Meu Orçamento
            {myQuote && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px]",
                  activeTab === "quote"
                    ? "bg-teal-700 text-white dark:bg-slate-950/20 dark:text-slate-950"
                    : "bg-white text-teal-800 dark:bg-white/10 dark:text-teal-300"
                )}
              >
                {myQuote.isSelected ? "Escolhido" : "Enviado"}
              </span>
            )}
          </button>
        )}

        {showAssignedTabs && (
          <button
            type="button"
            onClick={() => setActiveTab("progress")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition",
              activeTab === "progress"
                ? "bg-teal-600 text-white shadow-xs dark:bg-teal-500 dark:text-slate-950"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
            )}
          >
            <Calendar className="h-3.5 w-3.5" />
            Agendamento &amp; Andamento
            {updates.length > 0 && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px]",
                  activeTab === "progress"
                    ? "bg-teal-700 text-white dark:bg-slate-950/20 dark:text-slate-950"
                    : "bg-white text-slate-700 dark:bg-white/10 dark:text-slate-200"
                )}
              >
                {updates.length}
              </span>
            )}
          </button>
        )}

        {showAssignedTabs && (
          <button
            type="button"
            onClick={() => setActiveTab("complete")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition",
              activeTab === "complete"
                ? "bg-teal-600 text-white shadow-xs dark:bg-teal-500 dark:text-slate-950"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
            )}
          >
            <Camera className="h-3.5 w-3.5" />
            {wo.status === "completed" ? "Comprovante de Finalização" : "Finalizar OS"}
          </button>
        )}
      </div>

      {/* SUB-ABA 1: MEU ORÇAMENTO */}
      {activeTab === "quote" && showQuoteTab && (
        <div className="space-y-4">
          {quoteState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {quoteState.error}
            </div>
          )}
          {quoteState.success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              {quoteState.success}
            </div>
          )}

          {myQuote && (
            <div
              className={cn(
                "space-y-3 rounded-xl border p-4",
                myQuote.isSelected
                  ? "border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                  : "border-slate-200 bg-white dark:border-white/10 dark:bg-[#0F1623]"
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                      Seu orçamento enviado
                    </p>
                    {myQuote.isSelected ? (
                      <Badge variant="success" className="gap-1">
                        <Trophy className="h-3 w-3" />
                        Orçamento escolhido
                      </Badge>
                    ) : (
                      <Badge variant="default">Aguardando análise do síndico</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-50">
                    {formatCentsBRL(myQuote.amountCents)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Enviado em {formatDateTimeBR(myQuote.createdAt)} • Empresa:{" "}
                    {myQuote.supplierName}
                  </p>
                </div>

                {canEditOwnQuote && (
                  <div className="flex flex-wrap items-center gap-2">
                    {!editingQuote && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleStartEditQuote}
                        disabled={deleteQuotePending}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar orçamento
                      </Button>
                    )}

                    {!confirmDeleteQuote ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                        onClick={() => setConfirmDeleteQuote(true)}
                        disabled={deleteQuotePending || quotePending}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir
                      </Button>
                    ) : (
                      <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 dark:border-red-500/30 dark:bg-red-500/15">
                        <span className="text-xs font-medium text-red-700 dark:text-red-300">
                          Remover?
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          className="h-7 px-2 text-xs"
                          onClick={handleDeleteQuote}
                          disabled={deleteQuotePending}
                        >
                          {deleteQuotePending ? "Removendo..." : "Sim"}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() => setConfirmDeleteQuote(false)}
                          disabled={deleteQuotePending}
                        >
                          Não
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={buildSignedFileUrl("condo-work-orders", myQuote.filePath)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 transition hover:border-teal-500 dark:border-white/10 dark:bg-[#131A26] dark:text-teal-300 dark:hover:border-teal-400"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                  <span className="max-w-[220px] truncate">{myQuote.fileName}</span>
                  <span className="text-[11px] text-slate-400">
                    ({formatFileSize(myQuote.fileSize)})
                  </span>
                </a>
              </div>

              {myQuote.notes && (
                <div className="rounded-lg bg-white/90 p-3 text-xs text-slate-700 ring-1 ring-slate-200/70 dark:bg-[#131A26] dark:text-slate-300 dark:ring-white/10">
                  <p className="font-semibold text-slate-600 dark:text-slate-300">
                    Observações enviadas:
                  </p>
                  <p className="mt-1 whitespace-pre-line">{myQuote.notes}</p>
                </div>
              )}

              {wo.status !== "open" && !myQuote.isSelected && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Esta OS não está mais Em Aberto, portanto o orçamento não pode mais ser alterado.
                </p>
              )}
            </div>
          )}

          {!wo.isWritable && wo.status === "open" && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Este condomínio está temporariamente suspenso. O envio ou edição de orçamentos está
              bloqueado no momento.
            </div>
          )}

          {canEditOwnQuote && (!myQuote || editingQuote) && (
            <form
              onSubmit={handleSubmitQuote}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#0F1623]"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    {myQuote ? "Atualizar meu orçamento" : "Enviar orçamento para esta OS"}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Seu orçamento será encaminhado diretamente ao síndico de{" "}
                    <strong className="text-slate-700 dark:text-slate-200">{wo.condoName}</strong> em
                    nome de{" "}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {wo.myCompanyName}
                    </strong>
                    .
                  </p>
                </div>
                {myQuote && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditingQuote(false)}
                    disabled={quotePending}
                  >
                    Cancelar
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="provider-quote-amount">Valor total do orçamento *</Label>
                  <BrlCurrencyInput
                    id="provider-quote-amount"
                    name="amount"
                    value={quoteAmount}
                    onValueChange={setQuoteAmount}
                    disabled={quotePending}
                    placeholder="0,00"
                  />
                </div>

                <div>
                  <Label htmlFor="provider-quote-file">
                    {myQuote
                      ? "Substituir arquivo do orçamento (opcional)"
                      : "Arquivo do orçamento (PDF ou imagem até 5 MB) *"}
                  </Label>
                  <Input
                    key={quoteFileKey}
                    id="provider-quote-file"
                    type="file"
                    accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
                    disabled={quotePending}
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      setQuoteFile(picked);
                    }}
                    className="h-auto py-2"
                  />
                  {quoteFile && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-[#131A26] dark:text-slate-200">
                      <Paperclip className="h-3 w-3 text-slate-400" />
                      <span className="max-w-[180px] truncate">{quoteFile.name}</span>
                      <span className="text-[11px] text-slate-400">
                        ({formatFileSize(quoteFile.size)})
                      </span>
                      <button
                        type="button"
                        aria-label={`Remover ${quoteFile.name}`}
                        onClick={() => {
                          setQuoteFile(null);
                          setQuoteFileKey((k) => k + 1);
                        }}
                        className="rounded p-0.5 text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-500/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <Label htmlFor="provider-quote-notes">
                  Observações / prazo de execução / condições (opcional)
                </Label>
                <Textarea
                  id="provider-quote-notes"
                  value={quoteNotes}
                  onChange={(e) => setQuoteNotes(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  disabled={quotePending}
                  placeholder="Ex.: Inclui mão de obra e peças. Prazo de 2 dias úteis após aprovação."
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={quotePending}>
                  <Send className="h-4 w-4" />
                  {quotePending
                    ? "Enviando..."
                    : myQuote
                      ? "Salvar alterações do orçamento"
                      : "Enviar orçamento"}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* SUB-ABA 2: AGENDAMENTO & ANDAMENTO */}
      {activeTab === "progress" && showAssignedTabs && (
        <div className="space-y-5">
          {!wo.isWritable && wo.status !== "completed" && wo.status !== "canceled" && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Este condomínio está temporariamente suspenso. Agendamentos e novas atualizações estão
              bloqueados no momento.
            </div>
          )}

          {canUpdateExecution && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Agendamento */}
              <form
                onSubmit={handleUpdateSchedule}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#0F1623]"
              >
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Data e hora agendada
                  </h3>
                </div>

                {scheduleState.error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                    {scheduleState.error}
                  </div>
                )}
                {scheduleState.success && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {scheduleState.success}
                  </div>
                )}

                <div>
                  <Label htmlFor="provider-scheduled-for">Previsão da visita / execução *</Label>
                  <Input
                    id="provider-scheduled-for"
                    type="datetime-local"
                    value={scheduledFor}
                    onChange={(e) => setScheduledFor(e.target.value)}
                    required
                    disabled={schedulePending}
                    className="h-10"
                  />
                </div>

                <div>
                  <Label htmlFor="provider-schedule-note">Observação (opcional)</Label>
                  <Input
                    id="provider-schedule-note"
                    value={scheduleNote}
                    onChange={(e) => setScheduleNote(e.target.value)}
                    maxLength={500}
                    disabled={schedulePending}
                    placeholder="Ex.: Técnico chegará pela portaria de serviço"
                  />
                </div>

                <Button type="submit" size="sm" variant="outline" disabled={schedulePending}>
                  <Calendar className="h-3.5 w-3.5" />
                  {schedulePending ? "Salvando..." : "Salvar agendamento"}
                </Button>
              </form>

              {/* Registro de Andamento */}
              <form
                onSubmit={handleAddProgressUpdate}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#0F1623]"
              >
                <div className="flex items-center gap-2">
                  <MessageSquarePlus className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                    Registrar atualização de andamento
                  </h3>
                </div>

                {progressState.error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                    {progressState.error}
                  </div>
                )}
                {progressState.success && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    {progressState.success}
                  </div>
                )}

                <div>
                  <Label htmlFor="provider-progress-note">Comentário / atualização *</Label>
                  <Textarea
                    id="provider-progress-note"
                    value={progressNote}
                    onChange={(e) => setProgressNote(e.target.value)}
                    minLength={3}
                    maxLength={2000}
                    rows={3}
                    required
                    disabled={progressPending}
                    placeholder="Ex.: Peça substituída, aguardando secagem para teste final..."
                  />
                </div>

                <div>
                  <Label htmlFor="provider-progress-files">
                    Anexos (opcional — até 3 fotos ou PDFs)
                  </Label>
                  <Input
                    id="provider-progress-files"
                    type="file"
                    accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
                    multiple
                    disabled={progressPending}
                    onChange={(e) => handlePickMultiFiles(setProgressFiles, e, 3)}
                    className="h-auto py-2"
                  />
                  {progressFiles.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {progressFiles.map((file, idx) => (
                        <span
                          key={`${file.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-[#131A26] dark:text-slate-200"
                        >
                          <Paperclip className="h-3 w-3 text-slate-400" />
                          <span className="max-w-[140px] truncate">{file.name}</span>
                          <span className="text-[11px] text-slate-400">
                            ({formatFileSize(file.size)})
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${file.name}`}
                            onClick={() =>
                              setProgressFiles((prev) => prev.filter((_, i) => i !== idx))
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

                <Button type="submit" size="sm" disabled={progressPending}>
                  <Send className="h-3.5 w-3.5" />
                  {progressPending ? "Registrando..." : "Publicar atualização"}
                </Button>
              </form>
            </div>
          )}

          {/* Linha do tempo */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Histórico de atualizações
              </h3>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void loadDetails()}
                disabled={detailsLoading}
              >
                <RefreshCw className={cn("h-3.5 w-3.5", detailsLoading && "animate-spin")} />
                Atualizar
              </Button>
            </div>

            {detailsLoading && !detailsLoaded ? (
              <div className="space-y-2.5" role="status" aria-label="Carregando histórico">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-white/10 dark:bg-[#0F1623]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="h-3.5 w-36 animate-pulse rounded bg-slate-200/80 dark:bg-white/10" />
                      <div className="h-3 w-24 animate-pulse rounded bg-slate-200/80 dark:bg-white/10" />
                    </div>
                    <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200/80 dark:bg-white/10" />
                  </div>
                ))}
              </div>
            ) : detailsError ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                <span>{detailsError}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => void loadDetails()}>
                  Tentar novamente
                </Button>
              </div>
            ) : updates.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-400">
                Nenhuma atualização registrada nesta ordem de serviço ainda.
              </div>
            ) : (
              <div className="space-y-2.5">
                {updates.map((upd) => (
                  <div
                    key={upd.id}
                    className={cn(
                      "space-y-2 rounded-xl border p-3.5",
                      upd.isOwnUpdate
                        ? "border-teal-200 bg-teal-50/40 dark:border-teal-500/30 dark:bg-teal-500/10"
                        : "border-slate-200 bg-white dark:border-white/10 dark:bg-[#0F1623]"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {upd.authorName}
                        </span>
                        {upd.isOwnUpdate && <Badge variant="default">Você</Badge>}
                        {upd.newStatus && upd.newStatus !== upd.previousStatus && (
                          <Badge variant={statusBadgeVariant(upd.newStatus)}>
                            {WORK_ORDER_STATUS_LABELS[upd.newStatus]}
                          </Badge>
                        )}
                      </div>
                      <span className="text-slate-400 dark:text-slate-500">
                        {formatDateTimeBR(upd.createdAt)}
                      </span>
                    </div>

                    <p className="whitespace-pre-line text-sm text-slate-700 dark:text-slate-300">
                      {upd.note}
                    </p>

                    {upd.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {upd.attachments.map((att) => (
                          <a
                            key={att.path}
                            href={buildSignedFileUrl("condo-work-orders", att.path)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 hover:border-teal-500 dark:border-white/10 dark:bg-[#131A26] dark:text-teal-300 dark:hover:border-teal-400"
                          >
                            <Paperclip className="h-3 w-3" />
                            <span className="max-w-[180px] truncate">{att.name}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-ABA 3: FINALIZAR OS */}
      {activeTab === "complete" && showAssignedTabs && (
        <div className="space-y-4">
          {wo.status === "completed" ? (
            <div className="space-y-4 rounded-xl border border-emerald-300 bg-emerald-50/60 p-5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <div className="flex items-start gap-2.5 text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" />
                <div>
                  <h3 className="text-base font-bold">Ordem de Serviço Finalizada</h3>
                  <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80">
                    Registro concluído e disponibilizado ao síndico do condomínio.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 text-sm text-slate-800 sm:grid-cols-3 dark:text-slate-100">
                <div className="rounded-lg bg-white/90 p-3 ring-1 ring-emerald-200 dark:bg-[#0F1623] dark:ring-emerald-500/25">
                  <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                    Empresa / Prestador
                  </p>
                  <p className="mt-0.5 font-semibold">{wo.myCompanyName}</p>
                </div>
                <div className="rounded-lg bg-white/90 p-3 ring-1 ring-emerald-200 dark:bg-[#0F1623] dark:ring-emerald-500/25">
                  <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                    Funcionário que atendeu
                  </p>
                  <p className="mt-0.5 font-semibold">{wo.providerCompletedByName || "—"}</p>
                </div>
                <div className="rounded-lg bg-white/90 p-3 ring-1 ring-emerald-200 dark:bg-[#0F1623] dark:ring-emerald-500/25">
                  <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                    Data do registro
                  </p>
                  <p className="mt-0.5 font-semibold">
                    {formatDateTimeBR(wo.providerRecordedAt || wo.completedAt)}
                  </p>
                </div>
              </div>

              {wo.providerCompletionNotes && (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900 dark:text-emerald-300">
                    Descrição do serviço realizado
                  </p>
                  <p className="mt-1 whitespace-pre-line rounded-lg bg-white p-3 text-sm text-slate-700 ring-1 ring-emerald-200 dark:bg-[#0F1623] dark:text-slate-200 dark:ring-emerald-500/25">
                    {wo.providerCompletionNotes}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {wo.beforePhotos.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase text-emerald-800 dark:text-emerald-300">
                      Fotos de Antes ({wo.beforePhotos.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {wo.beforePhotos.map((p) => (
                        <a
                          key={p.path}
                          href={buildSignedFileUrl("condo-work-orders", p.path)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900 hover:border-emerald-400 dark:border-emerald-500/30 dark:bg-[#0F1623] dark:text-emerald-300"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          <span className="max-w-[160px] truncate">{p.name}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {wo.afterPhotos.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase text-emerald-800 dark:text-emerald-300">
                      Fotos de Depois ({wo.afterPhotos.length})
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {wo.afterPhotos.map((p) => (
                        <a
                          key={p.path}
                          href={buildSignedFileUrl("condo-work-orders", p.path)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-900 hover:border-emerald-400 dark:border-emerald-500/30 dark:bg-[#0F1623] dark:text-emerald-300"
                        >
                          <Paperclip className="h-3.5 w-3.5" />
                          <span className="max-w-[160px] truncate">{p.name}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : wo.status === "open" || wo.status === "offered" || wo.status === "declined" ? (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-sm text-teal-900 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
              <p className="font-semibold">Aguardando liberação do síndico para execução</p>
              <p className="mt-1 text-xs leading-relaxed text-teal-800 dark:text-teal-300/90">
                Assim que o síndico aprovar os orçamentos (ou registrar a dispensa) e mover esta OS
                para <strong>Em Execução</strong>, o formulário de finalização com fotos de{" "}
                <strong>Antes</strong> e <strong>Depois</strong> será liberado aqui.
              </p>
            </div>
          ) : wo.status === "canceled" ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              Esta Ordem de Serviço foi cancelada e não pode ser finalizada.
            </div>
          ) : !wo.isWritable ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Este condomínio está temporariamente suspenso. A finalização está bloqueada no
              momento.
            </div>
          ) : canFinalizeNow ? (
            <form
              onSubmit={handleCompleteWorkOrder}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#0F1623]"
            >
              <div>
                <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-50">
                  <Camera className="h-5 w-5 text-teal-600 dark:text-teal-400" />
                  Finalizar Ordem de Serviço
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Anexe foto(s) de <strong>Antes</strong> e <strong>Depois</strong>, informe quem
                  realizou o atendimento e descreva o serviço executado.
                </p>
              </div>

              {completeState.error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  {completeState.error}
                </div>
              )}
              {completeState.success && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                  {completeState.success}
                </div>
              )}

              <div>
                <Label
                  htmlFor="provider-locked-company"
                  className="flex items-center justify-between gap-2"
                >
                  <span>Empresa / Prestador designado</span>
                  <span className="inline-flex items-center gap-1 text-xs font-normal text-slate-500 dark:text-slate-400">
                    <Lock className="h-3 w-3" />
                    Definido na OS
                  </span>
                </Label>
                <Input
                  id="provider-locked-company"
                  value={wo.myCompanyName}
                  readOnly
                  aria-readonly="true"
                  tabIndex={-1}
                  className="h-11 cursor-not-allowed bg-slate-100 font-medium text-slate-700 dark:bg-white/5 dark:text-slate-300"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="provider-attendant-name">
                    Funcionário / técnico que realizou o atendimento *
                  </Label>
                  <Input
                    id="provider-attendant-name"
                    value={attendantName}
                    onChange={(e) => setAttendantName(e.target.value)}
                    placeholder="Ex.: Carlos Silva"
                    required
                    minLength={2}
                    maxLength={120}
                    disabled={completePending}
                    className="h-11"
                  />
                </div>

                <div>
                  <Label htmlFor="provider-recorded-at">Data e hora do registro *</Label>
                  <Input
                    id="provider-recorded-at"
                    type="datetime-local"
                    value={recordedAt}
                    onChange={(e) => setRecordedAt(e.target.value)}
                    required
                    disabled={completePending}
                    className="h-11"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-[#131A26]">
                  <Label htmlFor="provider-before-photos" className="mb-0">
                    Foto(s) de ANTES * (até 3 imagens)
                  </Label>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tire foto com a câmera do celular ou escolha da galeria.
                  </p>
                  <Input
                    id="provider-before-photos"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    multiple
                    disabled={completePending}
                    onChange={(e) => handlePickMultiFiles(setBeforeFiles, e, 3)}
                    className="h-auto bg-white py-2.5 dark:bg-[#0F1623]"
                  />
                  {beforeFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {beforeFiles.map((f, idx) => (
                        <span
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-200"
                        >
                          <Paperclip className="h-3 w-3 text-slate-400" />
                          <span className="max-w-[140px] truncate">{f.name}</span>
                          <span className="text-[11px] text-slate-400">
                            ({formatFileSize(f.size)})
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${f.name}`}
                            onClick={() =>
                              setBeforeFiles((prev) => prev.filter((_, i) => i !== idx))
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

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-[#131A26]">
                  <Label htmlFor="provider-after-photos" className="mb-0">
                    Foto(s) de DEPOIS * (até 3 imagens)
                  </Label>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Registre o resultado concluído do serviço executado.
                  </p>
                  <Input
                    id="provider-after-photos"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    multiple
                    disabled={completePending}
                    onChange={(e) => handlePickMultiFiles(setAfterFiles, e, 3)}
                    className="h-auto bg-white py-2.5 dark:bg-[#0F1623]"
                  />
                  {afterFiles.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {afterFiles.map((f, idx) => (
                        <span
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-200"
                        >
                          <Paperclip className="h-3 w-3 text-slate-400" />
                          <span className="max-w-[140px] truncate">{f.name}</span>
                          <span className="text-[11px] text-slate-400">
                            ({formatFileSize(f.size)})
                          </span>
                          <button
                            type="button"
                            aria-label={`Remover ${f.name}`}
                            onClick={() =>
                              setAfterFiles((prev) => prev.filter((_, i) => i !== idx))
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
              </div>

              <div>
                <Label htmlFor="provider-completion-notes">Descrição do que foi feito *</Label>
                <Textarea
                  id="provider-completion-notes"
                  value={completionNotes}
                  onChange={(e) => setCompletionNotes(e.target.value)}
                  minLength={5}
                  maxLength={3000}
                  rows={4}
                  required
                  disabled={completePending}
                  placeholder="Descreva o serviço executado, peças trocadas e testes realizados..."
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" onClick={onClose} disabled={completePending}>
                  Fechar
                </Button>
                <Button type="submit" size="lg" disabled={completePending}>
                  <CheckCircle2 className="h-4 w-4" />
                  {completePending ? "Enviando finalização..." : "Concluir e finalizar OS"}
                </Button>
              </div>
            </form>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function ProviderWorkspace({
  providerLinks,
  workOrders,
  userName,
  hasOtherContexts,
}: ProviderWorkspaceProps) {
  const initialMineCount = workOrders.filter((wo) => wo.isAssignedToMe).length;
  const initialAvailableCount = workOrders.filter((wo) => wo.isAvailableForMe).length;

  const [activeTab, setActiveTab] = useState<PortalTab>(
    initialMineCount === 0 && initialAvailableCount > 0 ? "available" : "mine"
  );
  const [search, setSearch] = useState("");
  const [condoFilter, setCondoFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<MineStatusFilter>("all");
  const [selectedWoId, setSelectedWoId] = useState<string | null>(null);

  // Consolida condomínios únicos (preservando especialidades e contagem de OS em aberto)
  const linkedCondos = useMemo(() => {
    const map = new Map<
      string,
      {
        condominiumId: string;
        condoName: string;
        condoSlug: string;
        condoStatus: CondoStatus;
        isWritable: boolean;
        specialties: WorkOrderCategory[];
        companyNames: string[];
        availableCount: number;
        assignedCount: number;
      }
    >();
    for (const link of providerLinks) {
      const existing = map.get(link.condominiumId);
      if (existing) {
        if (!existing.specialties.includes(link.specialty)) {
          existing.specialties.push(link.specialty);
        }
        if (!existing.companyNames.includes(link.companyName)) {
          existing.companyNames.push(link.companyName);
        }
      } else {
        map.set(link.condominiumId, {
          condominiumId: link.condominiumId,
          condoName: link.condoName,
          condoSlug: link.condoSlug,
          condoStatus: link.condoStatus,
          isWritable: link.isWritable,
          specialties: [link.specialty],
          companyNames: [link.companyName],
          availableCount: 0,
          assignedCount: 0,
        });
      }
    }
    for (const wo of workOrders) {
      const item = map.get(wo.condominiumId);
      if (!item) continue;
      if (wo.isAvailableForMe) item.availableCount += 1;
      if (wo.isAssignedToMe) item.assignedCount += 1;
    }
    return Array.from(map.values()).sort((a, b) => a.condoName.localeCompare(b.condoName, "pt-BR"));
  }, [providerLinks, workOrders]);

  const hasMultipleCondos = linkedCondos.length > 1;
  const showCondoSelector = linkedCondos.length > 1;
  const selectedCondoCard =
    condoFilter !== "all"
      ? linkedCondos.find((c) => c.condominiumId === condoFilter) ?? null
      : null;

  // Contagens KPI & Abas
  const kpiCounts = useMemo(() => {
    let executing = 0;
    let available = 0;
    let quoted = 0;
    let completed = 0;
    let mineTotal = 0;

    for (const wo of workOrders) {
      if (wo.isAssignedToMe) {
        mineTotal += 1;
      }
      if (wo.isAssignedToMe && isExecutingStatus(wo.status)) {
        executing += 1;
      }
      if (wo.isAvailableForMe) {
        available += 1;
      }
      if (wo.myQuote !== null) {
        quoted += 1;
      }
      if (wo.isAssignedToMe && wo.status === "completed") {
        completed += 1;
      }
    }

    return { executing, available, quoted, completed, mineTotal };
  }, [workOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();

    return workOrders.filter((wo) => {
      if (activeTab === "mine") {
        if (!wo.isAssignedToMe) return false;
      } else {
        if (!wo.isAvailableForMe) return false;
      }

      if (condoFilter !== "all" && wo.condominiumId !== condoFilter) {
        return false;
      }

      if (activeTab === "mine" && statusFilter !== "all") {
        if (wo.status !== statusFilter) {
          return false;
        }
      }

      if (!q) return true;
      return (
        wo.code.toLowerCase().includes(q) ||
        wo.title.toLowerCase().includes(q) ||
        wo.description.toLowerCase().includes(q) ||
        wo.condoName.toLowerCase().includes(q) ||
        (wo.location ?? "").toLowerCase().includes(q) ||
        wo.myCompanyName.toLowerCase().includes(q)
      );
    });
  }, [workOrders, activeTab, condoFilter, statusFilter, search]);

  const hasActiveFilter =
    search.trim().length > 0 || (activeTab === "mine" && statusFilter !== "all");

  const groupedByCondo = useMemo(() => {
    const map = new Map<string, ProviderPortalWorkOrderItem[]>();
    for (const condo of linkedCondos) {
      map.set(condo.condominiumId, []);
    }
    for (const wo of filteredOrders) {
      const list = map.get(wo.condominiumId) ?? [];
      list.push(wo);
      map.set(wo.condominiumId, list);
    }
    return linkedCondos
      .map((condo) => ({
        condo,
        orders: map.get(condo.condominiumId) ?? [],
      }))
      .filter((group) => !hasActiveFilter || group.orders.length > 0);
  }, [linkedCondos, filteredOrders, hasActiveFilter]);

  const selectedWo = useMemo(
    () => workOrders.find((wo) => wo.id === selectedWoId) ?? null,
    [workOrders, selectedWoId]
  );

  function handleCondoCardClick(condominiumId: string) {
    if (condoFilter === condominiumId && activeTab === "available") {
      setCondoFilter("all");
      return;
    }
    setCondoFilter(condominiumId);
    setActiveTab("available");
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-12 dark:bg-[#0B0F17]">
      {/* Cabeçalho Navy (sem badge de quantidade de condomínios) */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0F172A] text-slate-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/40">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-400">
                {BRAND.name} • {userName}
              </p>
              <h1 className="text-lg font-bold tracking-tight text-white md:text-xl">
                Portal do Prestador
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasOtherContexts && (
              <Link
                href="/select-context"
                prefetch={false}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-white/10"
              >
                <ArrowLeftRight className="h-4 w-4 text-slate-300" />
                Trocar perfil
              </Link>
            )}
            <form action={logoutAction}>
              <button
                type="submit"
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
                Sair
              </button>
            </form>
            <ThemeToggle variant="navy" />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-6 px-4 pt-6 md:px-6 md:pt-8">
        {/* Card de Condomínios Vinculados — clicar exibe as OS em aberto do condomínio */}
        <Card>
          <CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Condomínios vinculados
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  • clique em um condomínio para ver as OS em aberto
                </span>
              </div>
              {selectedCondoCard && (
                <button
                  type="button"
                  onClick={() => setCondoFilter("all")}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 dark:bg-teal-500/15 dark:text-teal-300 dark:hover:bg-teal-500/25"
                >
                  Filtrando: {selectedCondoCard.condoName}
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {linkedCondos.map((condo) => {
                const isSelected = condoFilter === condo.condominiumId;
                return (
                  <button
                    key={condo.condominiumId}
                    type="button"
                    onClick={() => handleCondoCardClick(condo.condominiumId)}
                    className={cn(
                      "flex cursor-pointer flex-col justify-between gap-2 rounded-xl border p-3.5 text-left transition hover:border-teal-400 hover:shadow-xs dark:hover:border-teal-400/60",
                      isSelected
                        ? "border-teal-600 bg-teal-50/50 ring-1 ring-teal-600 dark:border-teal-400 dark:bg-teal-500/10 dark:ring-teal-400/50"
                        : "border-slate-200 bg-white dark:border-white/10 dark:bg-[#0F1623]"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                        {condo.condoName}
                      </p>
                      <Badge variant={condoStatusBadgeVariant(condo.condoStatus)}>
                        {CONDO_STATUS_LABELS[condo.condoStatus]}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <div className="flex flex-wrap gap-1">
                        {condo.specialties.map((spec) => (
                          <Badge key={spec} variant="secondary">
                            {WORK_ORDER_CATEGORY_LABELS[spec] ?? spec}
                          </Badge>
                        ))}
                      </div>
                      <span className="font-medium text-teal-700 dark:text-teal-400">
                        {condo.availableCount}{" "}
                        {condo.availableCount === 1 ? "OS em aberto" : "OS em aberto"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Abas principais: OS Assumidas (com filtro por situação) e OS Disponíveis */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("mine")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition",
              activeTab === "mine"
                ? "bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                : "border border-slate-200/90 bg-white text-slate-700 hover:border-teal-400 dark:border-white/10 dark:bg-[#131A26] dark:text-slate-300 dark:hover:border-teal-400/60"
            )}
          >
            <ClipboardList className="h-4 w-4" />
            OS Assumidas
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs",
                activeTab === "mine"
                  ? "bg-teal-700 text-white dark:bg-slate-950/20 dark:text-slate-950"
                  : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200"
              )}
            >
              {kpiCounts.mineTotal}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("available")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition",
              activeTab === "available"
                ? "bg-teal-600 text-white shadow-sm dark:bg-teal-500 dark:text-slate-950"
                : "border border-slate-200/90 bg-white text-slate-700 hover:border-teal-400 dark:border-white/10 dark:bg-[#131A26] dark:text-slate-300 dark:hover:border-teal-400/60"
            )}
          >
            <FileSpreadsheet className="h-4 w-4" />
            OS Disponíveis
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-xs",
                activeTab === "available"
                  ? "bg-teal-700 text-white dark:bg-slate-950/20 dark:text-slate-950"
                  : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200"
              )}
            >
              {kpiCounts.available}
            </span>
          </button>
        </div>

        {/* Barra de filtros */}
        <Card>
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por código, título, local ou condomínio..."
                className="pl-9"
              />
            </div>

            {showCondoSelector && (
              <Select
                aria-label="Filtrar por condomínio"
                value={condoFilter}
                onChange={(e) => setCondoFilter(e.target.value)}
                className="sm:w-64"
              >
                <option value="all">Todos os condomínios</option>
                {linkedCondos.map((c) => (
                  <option key={c.condominiumId} value={c.condominiumId}>
                    {c.condoName}
                  </option>
                ))}
              </Select>
            )}

            {activeTab === "mine" && (
              <Select
                aria-label="Filtrar por situação"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as MineStatusFilter)}
                className="sm:w-52"
              >
                <option value="all">Todas as situações</option>
                <option value="open">Em Aberto</option>
                <option value="in_progress">Em Execução</option>
                <option value="scheduled">Agendada</option>
                <option value="accepted">Aceita</option>
                <option value="completed">Finalizada</option>
                <option value="canceled">Cancelada</option>
              </Select>
            )}
          </CardContent>
        </Card>

        {/* Lista de OS (agrupada por condomínio quando >1 condomínio e condoFilter === "all") */}
        {hasMultipleCondos && condoFilter === "all" ? (
          groupedByCondo.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                {activeTab === "available"
                  ? "Nenhuma OS disponível encontrada para sua especialidade com os filtros atuais."
                  : "Nenhuma ordem de serviço encontrada com os filtros selecionados."}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-6">
              {groupedByCondo.map(({ condo, orders }) => (
                <section key={condo.condominiumId} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-sm dark:border-white/10 dark:bg-[#131A26]">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                            {condo.condoName}
                          </h2>
                          {condo.specialties.map((spec) => (
                            <Badge key={spec} variant="secondary">
                              {WORK_ORDER_CATEGORY_LABELS[spec] ?? spec}
                            </Badge>
                          ))}
                          <Badge variant={condoStatusBadgeVariant(condo.condoStatus)}>
                            {CONDO_STATUS_LABELS[condo.condoStatus]}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {orders.length}{" "}
                          {orders.length === 1 ? "ordem de serviço" : "ordens de serviço"} nesta
                          visualização
                        </p>
                      </div>
                    </div>
                  </div>

                  {orders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-white/70 px-4 py-6 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-[#131A26]/60 dark:text-slate-400">
                      {activeTab === "available"
                        ? "Nenhuma OS disponível para orçamento neste condomínio no momento."
                        : "Nenhuma ordem de serviço sua neste condomínio ainda."}
                    </div>
                  ) : (
                    <div className="space-y-2.5 pl-0 sm:pl-2">
                      {orders.map((wo) => (
                        <ProviderWorkOrderRow
                          key={wo.id}
                          wo={wo}
                          showCondoBadge={false}
                          onSelect={() => setSelectedWoId(wo.id)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              ))}
            </div>
          )
        ) : filteredOrders.length === 0 ? (
          <Card>
            <CardContent className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {activeTab === "available"
                ? "Nenhuma OS aberta disponível para a sua especialidade no momento."
                : "Nenhuma ordem de serviço encontrada com os filtros selecionados."}
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {filteredOrders.map((wo) => (
              <ProviderWorkOrderRow
                key={wo.id}
                wo={wo}
                showCondoBadge={false}
                onSelect={() => setSelectedWoId(wo.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Modal de Detalhamento da OS */}
      <Modal
        open={Boolean(selectedWo)}
        onClose={() => setSelectedWoId(null)}
        title={selectedWo ? `${selectedWo.code} — ${selectedWo.title}` : "Detalhes da OS"}
        description={
          selectedWo
            ? `${selectedWo.condoName} • ${WORK_ORDER_STATUS_LABELS[selectedWo.status]}`
            : undefined
        }
        size="xl"
      >
        {selectedWo && (
          <ManageProviderWorkOrderModal
            key={selectedWo.id}
            wo={selectedWo}
            onClose={() => setSelectedWoId(null)}
          />
        )}
      </Modal>
    </main>
  );
}
