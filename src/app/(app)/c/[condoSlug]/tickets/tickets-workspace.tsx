"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ClipboardList,
  Clock,
  Eye,
  Lock,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Wrench,
} from "lucide-react";
import {
  addTicketMessageAction,
  convertTicketToWorkOrderAction,
  createTicketAction,
  updateTicketAction,
  type TicketActionState,
} from "@/app/(app)/c/[condoSlug]/tickets/actions";
import type { TicketAttachmentMeta } from "@/modules/tickets/schemas";
import {
  ALLOWED_TICKET_TRANSITIONS,
  computeTicketSla,
  TICKET_CATEGORIES,
  TICKET_CATEGORY_LABELS,
  TICKET_STATUS_LABELS,
  type TicketCategory,
  type TicketStatus,
} from "@/modules/tickets/workflow";
import { buildSignedFileUrl } from "@/modules/files/storage";
import { cn, formatDateTimeBR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface TicketMessageItem {
  id: string;
  authorId: string;
  authorName: string;
  message: string;
  attachments: TicketAttachmentMeta[];
  isInternalNote: boolean;
  createdAt: string;
}

export interface TicketListItem {
  id: string;
  unitId: string;
  unitLabel: string;
  createdBy: string;
  createdByName: string;
  assignedTo: string | null;
  assignedToName: string | null;
  title: string;
  description: string;
  category: TicketCategory;
  location: string | null;
  attachments: TicketAttachmentMeta[];
  status: TicketStatus;
  isPublicMaintenance: boolean;
  publicSummary: string | null;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  linkedWorkOrderCode: string | null;
  messages: TicketMessageItem[];
}

export interface PublicMaintenanceItem {
  id: string;
  title: string;
  publicSummary: string;
  category: TicketCategory;
  location: string | null;
  status: TicketStatus;
  updatedAt: string;
}

function ticketStatusVariant(status: TicketStatus) {
  if (status === "resolved" || status === "closed") return "success" as const;
  if (status === "canceled") return "destructive" as const;
  if (status === "waiting_resident" || status === "in_progress") return "warning" as const;
  return "default" as const;
}

function TicketDetailModalBody({
  condoSlug,
  ticket,
  staffOptions,
  isAdmin,
  isStaff,
  isWritable,
  onMessagesLoaded,
}: {
  condoSlug: string;
  ticket: TicketListItem;
  staffOptions: Array<{ id: string; label: string }>;
  isAdmin: boolean;
  isStaff: boolean;
  isWritable: boolean;
  onMessagesLoaded?: (ticketId: string, count: number) => void;
}) {
  const sla = computeTicketSla({
    createdAt: ticket.createdAt,
    firstResponseAt: ticket.firstResponseAt,
    resolvedAt: ticket.resolvedAt,
    status: ticket.status,
  });

  // Carregamento sob demanda do histórico de mensagens
  const [messages, setMessages] = useState<TicketMessageItem[]>(ticket.messages);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [messagesLoaded, setMessagesLoaded] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const messagesAbortRef = useRef<AbortController | null>(null);
  const [replyFileKey, setReplyFileKey] = useState(0);

  const loadMessages = useCallback(
    async (options?: { silent?: boolean }) => {
      messagesAbortRef.current?.abort();
      const controller = new AbortController();
      messagesAbortRef.current = controller;

      if (!options?.silent) {
        setMessagesLoading(true);
      }
      setMessagesError(null);

      try {
        const response = await fetch(`/api/tickets/${encodeURIComponent(ticket.id)}/messages`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error("Não foi possível carregar as mensagens da ocorrência.");
        }
        const data = (await response.json()) as { messages?: TicketMessageItem[] };
        if (controller.signal.aborted) return;
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
          onMessagesLoaded?.(ticket.id, data.messages.length);
        }
        setMessagesLoaded(true);
      } catch (err) {
        if (controller.signal.aborted) return;
        setMessagesError(
          err instanceof Error ? err.message : "Erro ao carregar as mensagens da ocorrência."
        );
      } finally {
        if (!controller.signal.aborted) {
          setMessagesLoading(false);
        }
      }
    },
    [ticket.id, onMessagesLoaded]
  );

  useEffect(() => {
    void loadMessages();
    return () => {
      messagesAbortRef.current?.abort();
    };
  }, [loadMessages]);

  // Estado da gestão de status/atribuição
  const allowedNext = [ticket.status, ...ALLOWED_TICKET_TRANSITIONS[ticket.status]];
  const [status, setStatus] = useState<TicketStatus>(ticket.status);
  const [assignedTo, setAssignedTo] = useState(ticket.assignedTo ?? "");
  const [isPublic, setIsPublic] = useState(ticket.isPublicMaintenance);
  const [publicSummary, setPublicSummary] = useState(ticket.publicSummary ?? "");
  const [statusNote, setStatusNote] = useState("");
  const [updateState, setUpdateState] = useState<TicketActionState>({});
  const [updatePending, startUpdateTransition] = useTransition();

  useEffect(() => {
    setStatus(ticket.status);
  }, [ticket.status]);

  useEffect(() => {
    setAssignedTo(ticket.assignedTo ?? "");
  }, [ticket.assignedTo]);

  useEffect(() => {
    setIsPublic(ticket.isPublicMaintenance);
    setPublicSummary(ticket.publicSummary ?? "");
  }, [ticket.isPublicMaintenance, ticket.publicSummary]);

  // Estado do chat / mensagem
  const [replyText, setReplyText] = useState("");
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [msgState, setMsgState] = useState<TicketActionState>({});
  const [msgPending, startMsgTransition] = useTransition();

  // Conversão para OS
  const [woState, setWoState] = useState<TicketActionState>({});
  const [woPending, startWoTransition] = useTransition();

  function handleUpdateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("ticketId", ticket.id);
    if (isAdmin) {
      formData.set("isPublicMaintenance", isPublic ? "true" : "false");
    }

    startUpdateTransition(async () => {
      const res = await updateTicketAction(condoSlug, {}, formData);
      setUpdateState(res);
      if (res.success) {
        setStatusNote("");
        void loadMessages({ silent: true });
      }
    });
  }

  function handleQuickResidentStatus(nextStatus: TicketStatus, note: string) {
    const fd = new FormData();
    fd.set("ticketId", ticket.id);
    fd.set("status", nextStatus);
    fd.set("statusNote", note);
    startUpdateTransition(async () => {
      const res = await updateTicketAction(condoSlug, {}, fd);
      setUpdateState(res);
      if (res.success) {
        void loadMessages({ silent: true });
      }
    });
  }

  function handleReplySubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("ticketId", ticket.id);
    formData.set("isInternalNote", isStaff && isInternalNote ? "true" : "false");

    startMsgTransition(async () => {
      const res = await addTicketMessageAction(condoSlug, {}, formData);
      setMsgState(res);
      if (res.success) {
        setReplyText("");
        setIsInternalNote(false);
        setReplyFileKey((k) => k + 1);
        void loadMessages({ silent: true });
      }
    });
  }

  function handleConvertToWorkOrder() {
    const fd = new FormData();
    fd.set("ticketId", ticket.id);
    startWoTransition(async () => {
      const res = await convertTicketToWorkOrderAction(condoSlug, {}, fd);
      setWoState(res);
      if (res.success) {
        void loadMessages({ silent: true });
      }
    });
  }

  return (
    <div className="space-y-5">
      {/* Resumo da Ocorrência */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-white/10 dark:bg-[#0F1623]">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={ticketStatusVariant(ticket.status)}>
            {TICKET_STATUS_LABELS[ticket.status]}
          </Badge>
          <Badge variant="secondary">{TICKET_CATEGORY_LABELS[ticket.category]}</Badge>
          <Badge
            variant="secondary"
            className="border border-slate-200 bg-white text-slate-700 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200"
          >
            Unidade {ticket.unitLabel}
          </Badge>
          <Badge variant={sla.firstResponseBreached ? "destructive" : "secondary"} className="gap-1">
            <Clock className="h-3 w-3" />
            {sla.firstResponseLabel}
          </Badge>
          {sla.resolutionLabel && <Badge variant="success">{sla.resolutionLabel}</Badge>}
          {ticket.isPublicMaintenance && (
            <Badge variant="default" className="gap-1">
              <Eye className="h-3 w-3" /> No mural público
            </Badge>
          )}
        </div>

        <p className="pt-1 text-sm font-semibold text-slate-900 dark:text-slate-50">
          {ticket.title}
        </p>
        <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">
          {ticket.description}
        </p>

        <div className="flex flex-wrap gap-4 pt-1 text-slate-500 dark:text-slate-400">
          <span>
            Aberto por:{" "}
            <strong className="text-slate-800 dark:text-slate-200">{ticket.createdByName}</strong>
          </span>
          <span>
            Em:{" "}
            <strong className="text-slate-800 dark:text-slate-200">
              {formatDateTimeBR(ticket.createdAt)}
            </strong>
          </span>
          {ticket.location && (
            <span>
              Local:{" "}
              <strong className="text-slate-800 dark:text-slate-200">{ticket.location}</strong>
            </span>
          )}
          {ticket.assignedToName && (
            <span>
              Responsável:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {ticket.assignedToName}
              </strong>
            </span>
          )}
        </div>

        {ticket.attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-2">
            {ticket.attachments.map((att) => (
              <a
                key={att.path}
                href={buildSignedFileUrl("condo-tickets", att.path)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:border-teal-500 hover:text-teal-800 dark:border-white/10 dark:bg-[#131A26] dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-300"
              >
                <Paperclip className="h-3 w-3" />
                {att.name}
              </a>
            ))}
          </div>
        )}

        {/* Vínculo / Conversão em Ordem de Serviço (equipe) */}
        {isStaff && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 dark:border-white/10">
            {ticket.linkedWorkOrderCode ? (
              <div className="flex items-center gap-2 text-teal-800 dark:text-teal-300">
                <ClipboardList className="h-4 w-4" />
                <span>
                  Ordem de Serviço vinculada:{" "}
                  <Link
                    href={`/c/${condoSlug}/work-orders`}
                    prefetch={false}
                    className="rounded bg-teal-50 px-1.5 py-0.5 font-mono font-semibold underline dark:bg-teal-500/15"
                  >
                    {ticket.linkedWorkOrderCode}
                  </Link>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleConvertToWorkOrder}
                  disabled={!isWritable || woPending}
                >
                  <ClipboardList className="h-3.5 w-3.5" />
                  {woPending ? "Gerando OS..." : "Gerar Ordem de Serviço"}
                </Button>
                {woState.error && (
                  <span className="text-red-600 dark:text-red-400">{woState.error}</span>
                )}
                {woState.success && (
                  <span className="text-emerald-700 dark:text-emerald-400">{woState.success}</span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Ações rápidas do morador */}
      {!isStaff && (ticket.status === "open" || ticket.status === "resolved") && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#131A26]">
          {ticket.status === "open" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                handleQuickResidentStatus("canceled", "Ocorrência cancelada pelo morador.")
              }
              disabled={!isWritable || updatePending}
            >
              Cancelar ocorrência
            </Button>
          )}
          {ticket.status === "resolved" && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  handleQuickResidentStatus("closed", "Solução confirmada pelo morador.")
                }
                disabled={!isWritable || updatePending}
              >
                Confirmar solução e encerrar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  handleQuickResidentStatus("open", "Ocorrência reaberta pelo morador.")
                }
                disabled={!isWritable || updatePending}
              >
                Problema persiste — Reabrir
              </Button>
            </>
          )}
          {updateState.error && (
            <span className="text-red-600 dark:text-red-400">{updateState.error}</span>
          )}
          {updateState.success && (
            <span className="text-emerald-700 dark:text-emerald-400">{updateState.success}</span>
          )}
        </div>
      )}

      {/* Painel de Gestão (Síndico / Subsíndico / Zelador) */}
      {isStaff && (
        <form
          onSubmit={handleUpdateSubmit}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-[#131A26]"
        >
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Gestão de Status e Visibilidade
          </p>
          {updateState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {updateState.error}
            </div>
          )}
          {updateState.success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              {updateState.success}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ticket-status" className="text-xs">Status</Label>
              <Select
                id="ticket-status"
                name="status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TicketStatus)}
                disabled={!isWritable}
              >
                {allowedNext.map((st) => (
                  <option key={st} value={st}>
                    {TICKET_STATUS_LABELS[st]}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ticket-assignee" className="text-xs">Atribuir responsável</Label>
              <Select
                id="ticket-assignee"
                name="assignedTo"
                value={assignedTo}
                onChange={(e) => setAssignedTo(e.target.value)}
                disabled={!isWritable}
              >
                <option value="">Sem responsável</option>
                {staffOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="ticket-status-note" className="text-xs">
              Observação da atualização (opcional — aparece para o morador)
            </Label>
            <Input
              id="ticket-status-note"
              name="statusNote"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Ex.: Zelador agendou vistoria para hoje às 15h"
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
                <span>
                  Publicar no Mural Público de Manutenções (oculta morador e unidade — LGPD)
                </span>
              </label>
              {isPublic && (
                <Input
                  name="publicSummary"
                  value={publicSummary}
                  onChange={(e) => setPublicSummary(e.target.value)}
                  placeholder="Descrição sanitizada para todos os moradores (ex.: Elevador social em manutenção)"
                />
              )}
            </div>
          )}

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!isWritable || updatePending}>
              {updatePending ? "Salvando..." : "Atualizar ocorrência"}
            </Button>
          </div>
        </form>
      )}

      {/* Timeline de Mensagens & Respostas */}
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Histórico e Mensagens{" "}
          {messagesLoading && !messagesLoaded && messages.length === 0
            ? "(...)"
            : `(${messages.length})`}
        </p>

        {messagesError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <span>{messagesError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadMessages()}
            >
              Tentar novamente
            </Button>
          </div>
        )}

        {messagesLoading && !messagesLoaded && messages.length === 0 ? (
          <div className="space-y-2.5" role="status" aria-label="Carregando mensagens">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#131A26]"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="h-3.5 w-32 animate-pulse rounded-xl bg-slate-200 dark:bg-white/10" />
                  <div className="h-3 w-24 animate-pulse rounded-xl bg-slate-200 dark:bg-white/10" />
                </div>
                <div className="h-3 w-5/6 animate-pulse rounded-xl bg-slate-200 dark:bg-white/10" />
              </div>
            ))}
          </div>
        ) : messages.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nenhuma mensagem registrada ainda.
          </p>
        ) : (
          <div className="space-y-2.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "space-y-1.5 rounded-lg border p-3 text-xs",
                  m.isInternalNote
                    ? "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10"
                    : "border-slate-200 bg-white dark:border-white/10 dark:bg-[#131A26]"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {m.authorName}
                    </span>
                    {m.isInternalNote && (
                      <Badge variant="warning" className="gap-1">
                        <Lock className="h-3 w-3" /> Nota interna
                      </Badge>
                    )}
                  </div>
                  <span className="text-slate-400 dark:text-slate-500">
                    {formatDateTimeBR(m.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-line text-slate-700 dark:text-slate-300">
                  {m.message}
                </p>
                {m.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {m.attachments.map((att) => (
                      <a
                        key={att.path}
                        href={buildSignedFileUrl("condo-tickets", att.path)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-teal-500 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-teal-400"
                      >
                        <Paperclip className="h-3 w-3" />
                        {att.name}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Formulário de Nova Mensagem */}
        <form
          onSubmit={handleReplySubmit}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-white/10 dark:bg-[#0F1623]"
        >
          {msgState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {msgState.error}
            </div>
          )}

          <Textarea
            name="message"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            rows={2}
            required
            placeholder={
              isInternalNote
                ? "Escreva uma nota interna (oculta dos moradores)..."
                : "Escreva uma resposta ou atualização..."
            }
            disabled={!isWritable}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <input
                key={replyFileKey}
                name="photos"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                className="text-xs text-slate-600 file:mr-2 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-2.5 file:py-1 file:text-xs file:font-medium hover:file:bg-slate-50 dark:text-slate-300 dark:file:border-white/15 dark:file:bg-[#131A26] dark:file:text-slate-200 dark:hover:file:bg-white/[0.06]"
                disabled={!isWritable}
              />

              {isStaff && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-amber-900 dark:text-amber-300">
                  <input
                    type="checkbox"
                    checked={isInternalNote}
                    onChange={(e) => setIsInternalNote(e.target.checked)}
                    className="h-4 w-4 accent-amber-600 dark:accent-amber-400"
                  />
                  <Lock className="h-3.5 w-3.5" />
                  <span>Nota interna (só gestão/zelador)</span>
                </label>
              )}
            </div>

            <Button type="submit" size="sm" disabled={!isWritable || msgPending}>
              <Send className="h-3.5 w-3.5" />
              {msgPending ? "Enviando..." : "Enviar"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function TicketsWorkspace({
  condoSlug,
  isAdmin,
  isStaff,
  isWritable,
  availableUnits,
  staffOptions,
  tickets,
  publicBoard,
}: {
  condoSlug: string;
  isAdmin: boolean;
  isStaff: boolean;
  isWritable: boolean;
  availableUnits: Array<{ id: string; label: string }>;
  staffOptions: Array<{ id: string; label: string }>;
  tickets: TicketListItem[];
  publicBoard: PublicMaintenanceItem[];
}) {
  const [tab, setTab] = useState<"tickets" | "public_board">("tickets");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TicketStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | TicketCategory>("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [loadedMessageCounts, setLoadedMessageCounts] = useState<Record<string, number>>({});

  const handleTicketMessagesLoaded = useCallback((ticketId: string, count: number) => {
    setLoadedMessageCounts((prev) =>
      prev[ticketId] === count ? prev : { ...prev, [ticketId]: count }
    );
  }, []);

  // Estado Modal "+ Nova Ocorrência"
  const [unitId, setUnitId] = useState(availableUnits[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TicketCategory>("manutencao");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [createState, setCreateState] = useState<TicketActionState>({});
  const [createPending, startCreateTransition] = useTransition();

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) ?? null;

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (!q) return true;
      return `${t.title} ${t.description} ${t.unitLabel} ${t.location ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [tickets, search, statusFilter, categoryFilter]);

  function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startCreateTransition(async () => {
      const res = await createTicketAction(condoSlug, {}, formData);
      setCreateState(res);
      if (res.success) {
        setTitle("");
        setLocation("");
        setDescription("");
        setCreateOpen(false);
      }
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Ocorrências e Manutenção
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            {isStaff
              ? "Atenda chamados das unidades com controle de SLA, fotos, notas internas e geração de OS."
              : "Abra chamados privados da sua unidade com fotos e acompanhe o andamento."}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={() => {
            setCreateState({});
            setCreateOpen(true);
          }}
          disabled={!isWritable || availableUnits.length === 0}
        >
          <Plus className="h-4 w-4" />
          Nova ocorrência
        </Button>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setTab("tickets")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "tickets"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          <Wrench className="h-4 w-4" />
          {isStaff ? "Todos os Chamados" : "Meus Chamados"}
          <Badge variant="secondary">{tickets.length}</Badge>
        </button>

        <button
          type="button"
          onClick={() => setTab("public_board")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "public_board"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          <Eye className="h-4 w-4" />
          Mural de Manutenções
          <Badge variant="secondary">{publicBoard.length}</Badge>
        </button>
      </div>

      {/* ABA 1: Ocorrências Privadas */}
      {tab === "tickets" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por título, descrição, unidade ou local..."
                  className="pl-9"
                />
              </div>

              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | TicketStatus)}
                className="w-44"
                aria-label="Filtrar por status"
              >
                <option value="all">Todos os status</option>
                {Object.entries(TICKET_STATUS_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>

              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as "all" | TicketCategory)}
                className="w-44"
                aria-label="Filtrar por categoria"
              >
                <option value="all">Todas categorias</option>
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {TICKET_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </CardContent>
          </Card>

          {filteredTickets.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-14 text-center">
                <Wrench className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Nenhuma ocorrência encontrada
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {availableUnits.length === 0
                    ? "É necessário ter ao menos uma unidade cadastrada para registrar ocorrências."
                    : 'Clique em "Nova ocorrência" para registrar um chamado com fotos.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredTickets.map((ticket) => {
                const sla = computeTicketSla({
                  createdAt: ticket.createdAt,
                  firstResponseAt: ticket.firstResponseAt,
                  resolvedAt: ticket.resolvedAt,
                  status: ticket.status,
                });

                return (
                  <Card
                    key={ticket.id}
                    className={cn(
                      "transition-colors hover:border-teal-400 dark:hover:border-teal-400/50",
                      sla.firstResponseBreached && "border-l-4 border-l-red-500 dark:border-l-red-400"
                    )}
                  >
                    <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={ticketStatusVariant(ticket.status)}>
                            {TICKET_STATUS_LABELS[ticket.status]}
                          </Badge>
                          <Badge variant="secondary">
                            {TICKET_CATEGORY_LABELS[ticket.category]}
                          </Badge>
                          <Badge variant="secondary">Unidade {ticket.unitLabel}</Badge>
                          {ticket.linkedWorkOrderCode && (
                            <Badge variant="default" className="font-mono">
                              {ticket.linkedWorkOrderCode}
                            </Badge>
                          )}
                          {ticket.isPublicMaintenance && (
                            <Badge variant="default" className="gap-1">
                              <Eye className="h-3 w-3" /> Mural
                            </Badge>
                          )}
                        </div>

                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {ticket.title}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                          <span>{formatDateTimeBR(ticket.createdAt)}</span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1",
                              sla.firstResponseBreached &&
                                "font-medium text-red-600 dark:text-red-400"
                            )}
                          >
                            {sla.firstResponseBreached ? (
                              <AlertCircle className="h-3.5 w-3.5" />
                            ) : (
                              <Clock className="h-3.5 w-3.5" />
                            )}
                            {sla.firstResponseLabel}
                          </span>
                          {(loadedMessageCounts[ticket.id] !== undefined ||
                            ticket.messages.length > 0) && (
                            <span className="inline-flex items-center gap-1">
                              <MessageSquare className="h-3.5 w-3.5" />
                              {loadedMessageCounts[ticket.id] ?? ticket.messages.length}
                            </span>
                          )}
                          {ticket.attachments.length > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Paperclip className="h-3.5 w-3.5" />
                              {ticket.attachments.length} foto(s)
                            </span>
                          )}
                        </div>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedTicketId(ticket.id)}
                      >
                        {isStaff ? "Atender" : "Acompanhar"}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ABA 2: Mural Público de Manutenções (Anonimizado — LGPD) */}
      {tab === "public_board" && (
        <div className="space-y-3">
          {publicBoard.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma ocorrência de área comum publicada no mural no momento.
              </CardContent>
            </Card>
          ) : (
            publicBoard.map((item) => (
              <Card key={item.id}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge variant="secondary">
                      {TICKET_CATEGORY_LABELS[item.category] ?? item.category}
                    </Badge>
                    <Badge variant={ticketStatusVariant(item.status)}>
                      {TICKET_STATUS_LABELS[item.status] ?? item.status}
                    </Badge>
                  </div>
                  <CardTitle className="pt-1 text-base">{item.title}</CardTitle>
                  <CardDescription>
                    {item.location ? `Local: ${item.location} • ` : ""}
                    Atualizado em {formatDateTimeBR(item.updatedAt)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-sm text-slate-700 dark:text-slate-300">
                  {item.publicSummary}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Modal: Nova Ocorrência */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Abrir nova ocorrência"
        description="Ocorrências são privadas por padrão (visíveis apenas para sua unidade e administração)."
        size="lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {createState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {createState.error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="new-ticket-unit">Unidade *</Label>
              <Select
                id="new-ticket-unit"
                name="unitId"
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                required
              >
                {availableUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="new-ticket-cat">Categoria *</Label>
              <Select
                id="new-ticket-cat"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {TICKET_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="new-ticket-title">Assunto *</Label>
              <Input
                id="new-ticket-title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Vazamento no corredor do 3º andar"
                required
              />
            </div>
            <div>
              <Label htmlFor="new-ticket-location">Local (opcional)</Label>
              <Input
                id="new-ticket-location"
                name="location"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Ex.: Hall 3º andar"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="new-ticket-desc">Descrição detalhada *</Label>
            <Textarea
              id="new-ticket-desc"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              required
              placeholder="Explique o ocorrido, horário e detalhes que ajudem no atendimento..."
            />
          </div>

          <div>
            <Label htmlFor="new-ticket-photos">
              Fotos (opcional — até 5 imagens JPG/PNG/WebP, máx. 5 MB cada)
            </Label>
            <Input
              id="new-ticket-photos"
              name="photos"
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="h-auto py-2"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || createPending}>
              <Plus className="h-4 w-4" />
              {createPending ? "Registrando..." : "Abrir ocorrência"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Detalhes / Atendimento da Ocorrência */}
      <Modal
        open={Boolean(selectedTicket)}
        onClose={() => setSelectedTicketId(null)}
        title={selectedTicket ? selectedTicket.title : "Ocorrência"}
        size="xl"
      >
        {selectedTicket && (
          <TicketDetailModalBody
            key={selectedTicket.id}
            condoSlug={condoSlug}
            ticket={selectedTicket}
            staffOptions={staffOptions}
            isAdmin={isAdmin}
            isStaff={isStaff}
            isWritable={isWritable}
            onMessagesLoaded={handleTicketMessagesLoaded}
          />
        )}
      </Modal>
    </div>
  );
}
