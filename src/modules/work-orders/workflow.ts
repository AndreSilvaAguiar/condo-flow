export const WORK_ORDER_CATEGORIES = [
  "eletrica",
  "hidraulica",
  "elevador",
  "limpeza",
  "jardinagem",
  "pintura",
  "seguranca",
  "predial",
  "outros",
] as const;

export type WorkOrderCategory = (typeof WORK_ORDER_CATEGORIES)[number];

export const WORK_ORDER_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type WorkOrderPriority = (typeof WORK_ORDER_PRIORITIES)[number];

export const WORK_ORDER_DISPATCH_MODES = ["directed", "open_pool"] as const;
export type WorkOrderDispatchMode = (typeof WORK_ORDER_DISPATCH_MODES)[number];

export const WORK_ORDER_STATUSES = [
  "open",
  "offered",
  "accepted",
  "declined",
  "scheduled",
  "in_progress",
  "completed",
  "canceled",
] as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

export const WORK_ORDER_OFFER_STATUSES = [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
  "expired",
] as const;

export type WorkOrderOfferStatus = (typeof WORK_ORDER_OFFER_STATUSES)[number];

export const WORK_ORDER_CATEGORY_LABELS: Record<WorkOrderCategory, string> = {
  eletrica: "Elétrica",
  hidraulica: "Hidráulica",
  elevador: "Elevador",
  limpeza: "Limpeza",
  jardinagem: "Jardinagem",
  pintura: "Pintura",
  seguranca: "Segurança / CFTV",
  predial: "Manutenção Predial",
  outros: "Outros",
};

export const WORK_ORDER_PRIORITY_LABELS: Record<WorkOrderPriority, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
  urgent: "Urgente",
};

export const WORK_ORDER_DISPATCH_LABELS: Record<WorkOrderDispatchMode, string> = {
  directed: "Direcionada a 1 prestador",
  open_pool: "Aberta p/ especialidade",
};

export const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  open: "Em Aberto",
  offered: "Disponibilizada",
  accepted: "Aceita",
  declined: "Recusada",
  scheduled: "Agendada",
  in_progress: "Em Execução",
  completed: "Finalizada",
  canceled: "Cancelada",
};

export const PRIMARY_WORK_ORDER_STATUSES: readonly WorkOrderStatus[] = [
  "open",
  "in_progress",
  "completed",
];

export const REQUIRED_QUOTES_COUNT = 3;
export const MIN_WAIVER_REASON_LENGTH = 10;

export function canMoveWorkOrderToExecution(params: {
  quotesCount: number;
  quoteWaiverReason?: string | null;
}): { ok: true; via: "quotes" | "waiver" } | { ok: false; error: string } {
  if (params.quotesCount >= REQUIRED_QUOTES_COUNT) {
    return { ok: true, via: "quotes" };
  }
  const reason = (params.quoteWaiverReason ?? "").trim();
  if (reason.length >= MIN_WAIVER_REASON_LENGTH) {
    return { ok: true, via: "waiver" };
  }
  return {
    ok: false,
    error: `Para iniciar a execução da OS, anexe pelo menos ${REQUIRED_QUOTES_COUNT} orçamentos (atual: ${params.quotesCount}/${REQUIRED_QUOTES_COUNT}) ou informe uma justificativa de dispensa com no mínimo ${MIN_WAIVER_REASON_LENGTH} caracteres.`,
  };
}

export function normalizeBrazilianPhoneForWhatsApp(phone: string | null | undefined): string {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10) return "";
  if (digits.startsWith("55") && digits.length >= 12) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function buildProviderWhatsAppMessage(params: {
  condoName: string;
  location?: string | null;
  title: string;
  code: string;
  pin: string;
  accessLink: string;
}): string {
  const lines = [
    `Olá! Segue a Ordem de Serviço do *${params.condoName}*:`,
    "",
    `*Serviço:* ${params.title}`,
    params.location ? `*Local:* ${params.location}` : null,
    `*Código da OS:* ${params.code}`,
    `*Senha de acesso:* ${params.pin}`,
    "",
    `Acesse pelo celular para visualizar os detalhes e finalizar com as fotos de *Antes* e *Depois*:`,
    params.accessLink,
  ].filter((line): line is string => line !== null);

  return lines.join("\n");
}

export function buildProviderWhatsAppUrl(params: {
  phone?: string | null;
  condoName: string;
  location?: string | null;
  title: string;
  code: string;
  pin: string;
  accessLink: string;
}): { url: string; message: string } {
  const message = buildProviderWhatsAppMessage(params);
  const waPhone = normalizeBrazilianPhoneForWhatsApp(params.phone);
  const encoded = encodeURIComponent(message);
  const url = waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  return { url, message };
}

export const WORK_ORDER_OFFER_STATUS_LABELS: Record<WorkOrderOfferStatus, string> = {
  pending: "Aguardando resposta",
  accepted: "Aceita",
  declined: "Recusada",
  withdrawn: "Retirada",
  expired: "Expirada",
};

export const ALLOWED_WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, readonly WorkOrderStatus[]> = {
  open: ["offered", "accepted", "scheduled", "in_progress", "canceled"],
  offered: ["accepted", "declined", "scheduled", "in_progress", "canceled"],
  declined: ["open", "offered", "accepted", "canceled"],
  accepted: ["scheduled", "in_progress", "completed", "canceled"],
  scheduled: ["in_progress", "completed", "canceled"],
  in_progress: ["completed", "scheduled", "canceled"],
  completed: ["in_progress"],
  canceled: ["open"],
};

export function canTransitionWorkOrder(from: WorkOrderStatus, to: WorkOrderStatus): boolean {
  if (from === to) return true;
  return ALLOWED_WORK_ORDER_TRANSITIONS[from].includes(to);
}

export function generateWorkOrderCode(now: Date = new Date()): string {
  const year = now.getFullYear();
  const bytes = new Uint8Array(2);
  globalThis.crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return `OS-${year}-${suffix}`;
}

export const MAX_BRL_CENTS = 2_147_483_647;
const MAX_BRL_MASK_DIGITS = 9;

const WORK_ORDER_EXTENSION_MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

export function resolveWorkOrderUploadMimeType(fileName: string, rawType?: string | null): string {
  const normalizedType = (rawType ?? "").trim().toLowerCase();
  if (normalizedType && normalizedType !== "application/octet-stream") {
    return normalizedType;
  }
  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx === -1) return normalizedType;
  const ext = fileName.slice(dotIdx).toLowerCase();
  return WORK_ORDER_EXTENSION_MIME_MAP[ext] ?? normalizedType;
}

export function formatBrlInputMask(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_BRL_MASK_DIGITS);
  if (!digits) return "";
  const cents = Number.parseInt(digits, 10);
  if (Number.isNaN(cents) || cents <= 0) return "";
  const intPart = Math.floor(cents / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const decPart = String(cents % 100).padStart(2, "0");
  return `${intPart},${decPart}`;
}

export function parseBrlToCents(raw: string | null | undefined): number | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = raw.replace(/[R$\s]/g, "").trim();
  if (!cleaned) return null;

  // Suporta formatos "1.250,50", "1250,50", "1.250" (milhar), "1250.50" e "1250"
  let normalized = cleaned;
  if (cleaned.includes(",") && cleaned.includes(".")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (cleaned.includes(",")) {
    normalized = cleaned.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "");
  }

  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;

  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  const cents = Math.round(parsed * 100);
  if (!Number.isSafeInteger(cents)) return null;
  return cents;
}

export function formatCentsBRL(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "—";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}
