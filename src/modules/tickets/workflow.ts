import type { WorkOrderCategory } from "@/modules/work-orders/workflow";

export const TICKET_CATEGORIES = [
  "manutencao",
  "barulho",
  "limpeza",
  "seguranca",
  "financeiro",
  "outros",
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_STATUSES = [
  "open",
  "in_progress",
  "waiting_resident",
  "resolved",
  "closed",
  "canceled",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  manutencao: "Manutenção",
  barulho: "Barulho / Convivência",
  limpeza: "Limpeza",
  seguranca: "Segurança",
  financeiro: "Financeiro",
  outros: "Outros",
};

export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  waiting_resident: "Aguardando morador",
  resolved: "Resolvida",
  closed: "Encerrada",
  canceled: "Cancelada",
};

export const ALLOWED_TICKET_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  open: ["in_progress", "waiting_resident", "resolved", "canceled"],
  in_progress: ["waiting_resident", "resolved", "closed", "canceled"],
  waiting_resident: ["in_progress", "resolved", "closed", "canceled"],
  resolved: ["closed", "in_progress", "open"],
  closed: ["in_progress"],
  canceled: ["open"],
};

export function canTransitionTicket(from: TicketStatus, to: TicketStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TICKET_TRANSITIONS[from].includes(to);
}

export function mapTicketCategoryToWorkOrderCategory(
  category: TicketCategory
): WorkOrderCategory {
  if (category === "limpeza") return "limpeza";
  if (category === "seguranca") return "seguranca";
  if (category === "manutencao") return "predial";
  return "outros";
}

function formatDurationShort(ms: number): string {
  const totalMinutes = Math.max(1, Math.round(ms / 60_000));
  if (totalMinutes < 60) return `${totalMinutes}min`;
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export interface TicketSlaInfo {
  firstResponseLabel: string;
  firstResponseBreached: boolean;
  resolutionLabel: string | null;
}

const SLA_FIRST_RESPONSE_MS = 24 * 60 * 60 * 1000; // Meta PRD: <= 24h

export function computeTicketSla(params: {
  createdAt: string;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  status: TicketStatus;
  now?: Date;
}): TicketSlaInfo {
  const createdMs = new Date(params.createdAt).getTime();
  const nowMs = (params.now ?? new Date()).getTime();

  let firstResponseLabel: string;
  let firstResponseBreached = false;

  if (params.firstResponseAt) {
    const diff = Math.max(0, new Date(params.firstResponseAt).getTime() - createdMs);
    firstResponseBreached = diff > SLA_FIRST_RESPONSE_MS;
    firstResponseLabel = `1ª resp. em ${formatDurationShort(diff)}`;
  } else if (params.status === "canceled" || params.status === "closed" || params.status === "resolved") {
    firstResponseLabel = "Finalizada";
  } else {
    const elapsed = Math.max(0, nowMs - createdMs);
    firstResponseBreached = elapsed > SLA_FIRST_RESPONSE_MS;
    firstResponseLabel = firstResponseBreached
      ? `Sem 1ª resp. há ${formatDurationShort(elapsed)} (SLA > 24h)`
      : `Aguardando 1ª resp. (${formatDurationShort(elapsed)})`;
  }

  let resolutionLabel: string | null = null;
  if (params.resolvedAt) {
    const resDiff = Math.max(0, new Date(params.resolvedAt).getTime() - createdMs);
    resolutionLabel = `Resolvida em ${formatDurationShort(resDiff)}`;
  }

  return {
    firstResponseLabel,
    firstResponseBreached,
    resolutionLabel,
  };
}
