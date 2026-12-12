"use client";

import { useMemo, useState, useTransition } from "react";
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  Eye,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  confirmNoticeReadAction,
  createNoticeAction,
  deleteNoticeAction,
  togglePinNoticeAction,
  type NoticeActionState,
} from "@/app/(app)/c/[condoSlug]/notices/actions";
import {
  NOTICE_CATEGORY_LABELS,
  type NoticeAttachmentMeta,
  type NoticeCategory,
} from "@/modules/notices/schemas";
import {
  WORK_ORDER_CATEGORY_LABELS,
  WORK_ORDER_STATUS_LABELS,
  type WorkOrderCategory,
  type WorkOrderStatus,
} from "@/modules/work-orders/workflow";
import { buildSignedFileUrl, formatFileSize } from "@/modules/files/storage";
import { cn, formatDateTimeBR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface NoticeReadReceiptItem {
  userId: string;
  userName: string;
  unitId: string | null;
  unitLabel: string | null;
  readAt: string;
}

export interface NoticeListItem {
  id: string;
  title: string;
  body: string;
  category: NoticeCategory;
  isPinned: boolean;
  requireReadConfirmation: boolean;
  attachments: NoticeAttachmentMeta[];
  authorName: string;
  publishedAt: string;
  myReadAt: string | null;
  reads: NoticeReadReceiptItem[];
  confirmedUnitsCount: number;
}

export interface PublicWorkOrderItem {
  id: string;
  code: string;
  title: string;
  publicSummary: string;
  category: WorkOrderCategory;
  location: string | null;
  status: WorkOrderStatus;
  scheduledFor: string | null;
  updatedAt: string;
}

export function NoticesWorkspace({
  condoSlug,
  isAdmin,
  isWritable,
  totalActiveUnits,
  allUnits,
  notices,
  publicWorkOrders,
}: {
  condoSlug: string;
  isAdmin: boolean;
  isWritable: boolean;
  totalActiveUnits: number;
  allUnits: Array<{ id: string; label: string }>;
  notices: NoticeListItem[];
  publicWorkOrders: PublicWorkOrderItem[];
}) {
  const [tab, setTab] = useState<"notices" | "maintenance">("notices");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | NoticeCategory>("all");

  const [createOpen, setCreateOpen] = useState(false);
  const [inspectNotice, setInspectNotice] = useState<NoticeListItem | null>(null);

  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<NoticeCategory>("geral");
  const [isPinned, setIsPinned] = useState(false);
  const [requireReadConfirmation, setRequireReadConfirmation] = useState(false);
  const [formState, setFormState] = useState<NoticeActionState>({});
  const [pending, startTransition] = useTransition();

  const filteredNotices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notices.filter((n) => {
      if (categoryFilter !== "all" && n.category !== categoryFilter) return false;
      if (!q) return true;
      return `${n.title} ${n.body}`.toLowerCase().includes(q);
    });
  }, [notices, search, categoryFilter]);

  function handleCreateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("isPinned", isPinned ? "true" : "false");
    formData.set("requireReadConfirmation", requireReadConfirmation ? "true" : "false");

    startTransition(async () => {
      const result = await createNoticeAction(condoSlug, {}, formData);
      setFormState(result);
      if (result.success) {
        setTitle("");
        setBody("");
        setCategory("geral");
        setIsPinned(false);
        setRequireReadConfirmation(false);
        setCreateOpen(false);
      }
    });
  }

  function categoryBadgeVariant(cat: NoticeCategory) {
    if (cat === "urgente") return "destructive" as const;
    if (cat === "manutencao") return "warning" as const;
    if (cat === "financeiro") return "default" as const;
    return "secondary" as const;
  }

  const confirmedUnitIds = new Set(
    (inspectNotice?.reads ?? []).map((r) => r.unitId).filter((id): id is string => Boolean(id))
  );
  const pendingUnits = inspectNotice
    ? allUnits.filter((u) => !confirmedUnitIds.has(u.id))
    : [];

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Comunicação e Avisos
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Comunicados oficiais do condomínio com confirmação de leitura e mural de manutenções.
          </p>
        </div>

        {isAdmin && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setFormState({});
              setCreateOpen(true);
            }}
            disabled={!isWritable}
          >
            <Plus className="h-4 w-4" />
            Novo comunicado
          </Button>
        )}
      </div>

      {/* Abas: Comunicados vs Mural Público de Manutenções */}
      <div className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10">
        <button
          type="button"
          onClick={() => setTab("notices")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "notices"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          <Bell className="h-4 w-4" />
          Comunicados
          <Badge variant="secondary">{notices.length}</Badge>
        </button>

        <button
          type="button"
          onClick={() => setTab("maintenance")}
          className={cn(
            "flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
            tab === "maintenance"
              ? "border-teal-600 text-teal-700 dark:border-teal-400 dark:text-teal-300"
              : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          )}
        >
          <ClipboardList className="h-4 w-4" />
          Manutenções Públicas
          <Badge variant="secondary">{publicWorkOrders.length}</Badge>
        </button>
      </div>

      {tab === "notices" && (
        <div className="space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar comunicados por título ou conteúdo..."
                  className="pl-9"
                />
              </div>

              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as "all" | NoticeCategory)}
                className="w-44"
                aria-label="Filtrar por categoria"
              >
                <option value="all">Todas as categorias</option>
                <option value="urgente">Urgente</option>
                <option value="manutencao">Manutenção</option>
                <option value="financeiro">Financeiro</option>
                <option value="geral">Geral</option>
              </Select>
            </CardContent>
          </Card>

          {filteredNotices.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-14 text-center">
                <Bell className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Nenhum comunicado encontrado
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? 'Clique em "Novo comunicado" para publicar o primeiro aviso aos moradores.'
                    : "Quando o síndico publicar um aviso oficial, ele aparecerá aqui."}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredNotices.map((notice) => (
                <Card
                  key={notice.id}
                  className={cn(
                    notice.category === "urgente" &&
                      "border-red-200 border-l-4 border-l-red-500 dark:border-red-500/30 dark:border-l-red-400",
                    notice.isPinned &&
                      notice.category !== "urgente" &&
                      "border-l-4 border-l-teal-600 ring-1 ring-teal-600/15 dark:border-l-teal-400 dark:ring-teal-400/20",
                    notice.isPinned &&
                      notice.category === "urgente" &&
                      "ring-1 ring-red-500/20 dark:ring-red-400/25"
                  )}
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={categoryBadgeVariant(notice.category)}>
                            {NOTICE_CATEGORY_LABELS[notice.category]}
                          </Badge>
                          {notice.isPinned && (
                            <Badge variant="default" className="gap-1">
                              <Pin className="h-3 w-3" />
                              Fixado
                            </Badge>
                          )}
                          {notice.requireReadConfirmation && (
                            <Badge variant="warning">Exige confirmação de leitura</Badge>
                          )}
                        </div>
                        <CardTitle className="text-lg">{notice.title}</CardTitle>
                        <CardDescription>
                          Publicado por {notice.authorName} em {formatDateTimeBR(notice.publishedAt)}
                        </CardDescription>
                      </div>

                      {isAdmin && (
                        <div className="flex items-center gap-1">
                          <form action={togglePinNoticeAction.bind(null, condoSlug)}>
                            <input type="hidden" name="noticeId" value={notice.id} />
                            <input
                              type="hidden"
                              name="nextPinned"
                              value={notice.isPinned ? "false" : "true"}
                            />
                            <Button
                              type="submit"
                              size="icon"
                              variant="ghost"
                              disabled={!isWritable}
                              title={notice.isPinned ? "Desafixar" : "Fixar no topo"}
                            >
                              {notice.isPinned ? (
                                <PinOff className="h-4 w-4 text-teal-700 dark:text-teal-300" />
                              ) : (
                                <Pin className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                              )}
                            </Button>
                          </form>
                          <form action={deleteNoticeAction.bind(null, condoSlug)}>
                            <input type="hidden" name="noticeId" value={notice.id} />
                            <Button
                              type="submit"
                              size="icon"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                              disabled={!isWritable}
                              title="Excluir comunicado"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </form>
                        </div>
                      )}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {notice.body}
                    </p>

                    {notice.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-white/[0.06]">
                        {notice.attachments.map((att) => (
                          <a
                            key={att.path}
                            href={buildSignedFileUrl("condo-notices", att.path)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-teal-500 hover:text-teal-800 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-teal-400 dark:hover:text-teal-300"
                          >
                            <Paperclip className="h-3.5 w-3.5" />
                            <span className="max-w-[200px] truncate">{att.name}</span>
                            <span className="text-slate-400 dark:text-slate-500">
                              ({formatFileSize(att.size)})
                            </span>
                          </a>
                        ))}
                      </div>
                    )}

                    {/* Rodapé: Confirmação de leitura + Painel de leituras do Síndico */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-white/[0.06]">
                      <div>
                        {notice.myReadAt ? (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            <CheckCircle2 className="h-4 w-4" />
                            Leitura confirmada em {formatDateTimeBR(notice.myReadAt)}
                          </span>
                        ) : notice.requireReadConfirmation ? (
                          <form action={confirmNoticeReadAction.bind(null, condoSlug)}>
                            <input type="hidden" name="noticeId" value={notice.id} />
                            <Button type="submit" size="sm" disabled={!isWritable}>
                              <CheckCircle2 className="h-4 w-4" />
                              Confirmar leitura
                            </Button>
                          </form>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            Comunicado informativo
                          </span>
                        )}
                      </div>

                      {isAdmin && notice.requireReadConfirmation && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setInspectNotice(notice)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Leituras: {notice.confirmedUnitsCount}/{totalActiveUnits} unidades (
                          {notice.reads.length} pessoa(s))
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "maintenance" && (
        <div className="space-y-3">
          {publicWorkOrders.length === 0 ? (
            <Card>
              <CardContent className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Nenhuma manutenção ou ordem de serviço marcada para exibição pública no momento.
              </CardContent>
            </Card>
          ) : (
            publicWorkOrders.map((wo) => (
              <Card key={wo.id}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-800 dark:bg-white/10 dark:text-teal-300">
                        {wo.code}
                      </code>
                      <Badge variant="secondary">
                        {WORK_ORDER_CATEGORY_LABELS[wo.category] ?? wo.category}
                      </Badge>
                    </div>
                    <Badge
                      variant={
                        wo.status === "completed"
                          ? "success"
                          : wo.status === "in_progress"
                            ? "warning"
                            : "default"
                      }
                    >
                      {WORK_ORDER_STATUS_LABELS[wo.status] ?? wo.status}
                    </Badge>
                  </div>
                  <CardTitle className="pt-1 text-base">{wo.title}</CardTitle>
                  <CardDescription>
                    {wo.location ? `Local: ${wo.location} • ` : ""}
                    Atualizado em {formatDateTimeBR(wo.updatedAt)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
                  <p>{wo.publicSummary}</p>
                  {wo.scheduledFor && (
                    <p className="text-xs text-teal-800 dark:text-teal-300">
                      Previsão / agendamento: <strong>{formatDateTimeBR(wo.scheduledFor)}</strong>
                    </p>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Modal: Novo Comunicado */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Publicar novo comunicado"
        description="O comunicado ficará visível no mural para todos os moradores deste condomínio."
        size="lg"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {formState.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {formState.error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label htmlFor="notice-title">Título *</Label>
              <Input
                id="notice-title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Limpeza semestral da caixa d'água"
                required
              />
            </div>
            <div>
              <Label htmlFor="notice-category">Categoria</Label>
              <Select
                id="notice-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as NoticeCategory)}
              >
                <option value="geral">Geral</option>
                <option value="manutencao">Manutenção</option>
                <option value="financeiro">Financeiro</option>
                <option value="urgente">Urgente</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="notice-body">Mensagem *</Label>
            <Textarea
              id="notice-body"
              name="body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={5}
              required
              placeholder="Escreva todos os detalhes, datas e orientações aos moradores..."
            />
          </div>

          <div>
            <Label htmlFor="notice-attachments">
              Anexos opcionais (até 3 arquivos PDF ou imagem, máx. 10 MB cada)
            </Label>
            <Input
              id="notice-attachments"
              name="attachments"
              type="file"
              multiple
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="h-auto py-2"
            />
          </div>

          <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-300">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={isPinned}
                onChange={(e) => setIsPinned(e.target.checked)}
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
              <span>Fixar no topo do mural</span>
            </label>

            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={requireReadConfirmation}
                onChange={(e) => setRequireReadConfirmation(e.target.checked)}
                className="h-4 w-4 accent-teal-700 dark:accent-teal-400"
              />
              <span>Exigir confirmação de leitura dos moradores</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || pending}>
              <Plus className="h-4 w-4" />
              {pending ? "Publicando..." : "Publicar comunicado"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Detalhes de Confirmação de Leitura (Síndico) */}
      <Modal
        open={Boolean(inspectNotice)}
        onClose={() => setInspectNotice(null)}
        title={inspectNotice ? `Confirmações de leitura — ${inspectNotice.title}` : "Leituras"}
        description={
          inspectNotice
            ? `${inspectNotice.confirmedUnitsCount} de ${totalActiveUnits} unidades confirmaram leitura.`
            : undefined
        }
        size="lg"
      >
        {inspectNotice && (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Confirmaram leitura ({inspectNotice.reads.length})
              </p>
              {inspectNotice.reads.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nenhuma confirmação registrada ainda.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white dark:divide-white/[0.06] dark:border-white/10 dark:bg-[#0F1623]">
                  {inspectNotice.reads.map((r) => (
                    <li key={`${r.userId}-${r.readAt}`} className="px-3 py-2 text-xs">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {r.userName} {r.unitLabel ? `(${r.unitLabel})` : ""}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {formatDateTimeBR(r.readAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Unidades pendentes ({pendingUnits.length})
              </p>
              {pendingUnits.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Todas as unidades confirmaram!
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0F1623]">
                  {pendingUnits.map((u) => (
                    <Badge key={u.id} variant="secondary">
                      {u.label}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
