"use client";

import { useMemo, useState, useTransition } from "react";
import { Download, FileText, Plus, Search, Trash2, Upload } from "lucide-react";
import {
  deleteDocumentAction,
  uploadDocumentAction,
  type DocumentActionState,
} from "@/app/(app)/c/[condoSlug]/documents/actions";
import {
  DOCUMENT_CATEGORY_LABELS,
  type DocumentCategory,
} from "@/modules/documents/schemas";
import { buildSignedFileUrl, formatFileSize } from "@/modules/files/storage";
import { formatDateTimeBR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/form-fields";
import { Modal } from "@/components/ui/modal";

export interface DocumentListItem {
  id: string;
  category: DocumentCategory;
  title: string;
  description: string | null;
  versionLabel: string;
  filePath: string;
  mimeType: string;
  fileSize: number;
  uploadedByName: string;
  createdAt: string;
}

export function DocumentsWorkspace({
  condoSlug,
  isAdmin,
  isWritable,
  documents,
}: {
  condoSlug: string;
  isAdmin: boolean;
  isWritable: boolean;
  documents: DocumentListItem[];
}) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | DocumentCategory>("all");
  const [uploadOpen, setUploadOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<DocumentCategory>("regimento_interno");
  const [versionLabel, setVersionLabel] = useState("1.0");
  const [description, setDescription] = useState("");
  const [state, setState] = useState<DocumentActionState>({});
  const [pending, startTransition] = useTransition();

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (categoryFilter !== "all" && d.category !== categoryFilter) return false;
      if (!q) return true;
      return `${d.title} ${d.description ?? ""}`.toLowerCase().includes(q);
    });
  }, [documents, search, categoryFilter]);

  function handleUploadSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const result = await uploadDocumentAction(condoSlug, {}, formData);
      setState(result);
      if (result.success) {
        setTitle("");
        setVersionLabel("1.0");
        setDescription("");
        setUploadOpen(false);
      }
    });
  }

  function categoryBadgeVariant(cat: DocumentCategory) {
    if (cat === "regimento_interno") return "default" as const;
    if (cat === "convencao") return "success" as const;
    if (cat === "atas") return "warning" as const;
    return "secondary" as const;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Documentos Oficiais
          </h1>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">
            Regimento interno, convenção, atas e contratos com acesso seguro exclusivo a membros do
            condomínio.
          </p>
        </div>

        {isAdmin && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setState({});
              setUploadOpen(true);
            }}
            disabled={!isWritable}
          >
            <Plus className="h-4 w-4" />
            Publicar documento
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar documento por título ou descrição..."
              className="pl-9"
            />
          </div>

          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as "all" | DocumentCategory)}
            className="w-52"
            aria-label="Filtrar por categoria"
          >
            <option value="all">Todas as categorias</option>
            <option value="regimento_interno">Regimento Interno</option>
            <option value="convencao">Convenção</option>
            <option value="atas">Atas de Assembleia</option>
            <option value="contratos">Contratos</option>
            <option value="outros">Outros</option>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {filteredDocs.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <FileText className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Nenhum documento publicado
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isAdmin
                  ? 'Clique em "Publicar documento" para disponibilizar o regimento ou atas.'
                  : "Os documentos oficiais publicados pelo síndico aparecerão aqui."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Documento</th>
                    <th className="px-4 py-3">Categoria</th>
                    <th className="px-4 py-3">Versão / Tamanho</th>
                    <th className="px-4 py-3">Publicado em</th>
                    <th className="px-5 py-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredDocs.map((doc) => (
                    <tr
                      key={doc.id}
                      className="transition-colors hover:bg-teal-50/40 dark:hover:bg-white/[0.04]"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {doc.title}
                        </p>
                        {doc.description && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {doc.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={categoryBadgeVariant(doc.category)}>
                          {DOCUMENT_CATEGORY_LABELS[doc.category]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-medium text-slate-800 dark:bg-white/10 dark:text-teal-300">
                          v{doc.versionLabel}
                        </span>{" "}
                        • {formatFileSize(doc.fileSize)}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        <p>{formatDateTimeBR(doc.createdAt)}</p>
                        <p className="text-slate-400 dark:text-slate-500">{doc.uploadedByName}</p>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={buildSignedFileUrl("condo-documents", doc.filePath)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button type="button" size="sm" variant="outline">
                              <Download className="h-3.5 w-3.5" />
                              Abrir
                            </Button>
                          </a>
                          {isAdmin && (
                            <form action={deleteDocumentAction.bind(null, condoSlug)}>
                              <input type="hidden" name="documentId" value={doc.id} />
                              <Button
                                type="submit"
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300"
                                disabled={!isWritable}
                                title="Excluir documento"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Publicar documento oficial"
        description="O arquivo ficará armazenado em bucket privado, acessível apenas via link temporário."
        size="lg"
      >
        <form onSubmit={handleUploadSubmit} className="space-y-4">
          {state.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {state.error}
            </div>
          )}

          <div>
            <Label htmlFor="doc-title">Título *</Label>
            <Input
              id="doc-title"
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Regimento Interno Atualizado 2026"
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="doc-category">Categoria *</Label>
              <Select
                id="doc-category"
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
              >
                <option value="regimento_interno">Regimento Interno</option>
                <option value="convencao">Convenção</option>
                <option value="atas">Atas de Assembleia</option>
                <option value="contratos">Contratos</option>
                <option value="outros">Outros</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="doc-version">Versão *</Label>
              <Input
                id="doc-version"
                name="versionLabel"
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                placeholder="1.0"
                required
              />
            </div>
          </div>

          <div>
            <Label htmlFor="doc-description">Observação / resumo (opcional)</Label>
            <Textarea
              id="doc-description"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Ex.: Aprovado na AGO de novembro/2026."
            />
          </div>

          <div>
            <Label htmlFor="doc-file">Arquivo (PDF ou imagem até 10 MB) *</Label>
            <Input
              id="doc-file"
              name="file"
              type="file"
              required
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="h-auto py-2"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-white/10">
            <Button type="button" variant="outline" onClick={() => setUploadOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!isWritable || pending}>
              <Upload className="h-4 w-4" />
              {pending ? "Enviando..." : "Publicar documento"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
