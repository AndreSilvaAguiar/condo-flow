import type { ReactNode } from "react";
import { Building2, ClipboardCheck, Smartphone } from "lucide-react";
import { BRAND } from "@/config/brand";
import { ThemeToggle } from "@/components/theme/theme-toggle";

interface AuthSplitLayoutProps {
  children: ReactNode;
  eyebrow?: string;
  headline?: string;
  subtitle?: string;
}

const HIGHLIGHTS = [
  {
    icon: Building2,
    title: "Gestão multi-condomínio",
    description:
      "Alterne entre condomínios, unidades e perfis com uma única conta protegida.",
  },
  {
    icon: ClipboardCheck,
    title: "Transparência com 3 orçamentos",
    description:
      "Compare propostas, aprove dispensa formal e acompanhe cada ordem de serviço.",
  },
  {
    icon: Smartphone,
    title: "Portal mobile do prestador",
    description:
      "Orçamentos, agendamentos e comprovação com fotos direto pelo celular.",
  },
];

export function AuthSplitLayout({
  children,
  eyebrow = "Plataforma de gestão condominial",
  headline = "Administração moderna, transparente e sem ruído.",
  subtitle = "Centralize ordens de serviço, orçamentos, moradores, avisos e documentos em um único painel executivo.",
}: AuthSplitLayoutProps) {
  return (
    <div className="min-h-screen bg-slate-100 lg:grid lg:grid-cols-12 dark:bg-[#0B0F17]">
      {/* Cabeçalho compacto mobile */}
      <header className="relative overflow-hidden border-b border-white/10 bg-[#0F172A] px-4 py-4 text-slate-100 lg:hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(20,184,166,0.22),_transparent_65%)]"
        />
        <div className="relative mx-auto flex max-w-md items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/40">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold text-white">{BRAND.name}</p>
              <p className="truncate text-xs text-slate-400">{eyebrow}</p>
            </div>
          </div>
          <ThemeToggle variant="navy" />
        </div>
      </header>

      {/* Painel Hero Arquitetônico Desktop (5 colunas) */}
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-slate-800/80 bg-[#0F172A] p-10 text-slate-100 lg:col-span-5 lg:flex xl:p-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_rgba(20,184,166,0.22),_transparent_58%),radial-gradient(ellipse_at_bottom_right,_rgba(16,185,129,0.14),_transparent_55%)]"
        />

        {/* Marca */}
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-lg shadow-teal-950/50">
            <Building2 className="h-6 w-6" />
          </div>
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-white">{BRAND.name}</p>
            <p className="text-xs font-medium text-teal-300/90">{eyebrow}</p>
          </div>
        </div>

        {/* Proposta de valor + 3 destaques */}
        <div className="relative my-10 space-y-8">
          <div className="space-y-3">
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
              {headline}
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">{subtitle}</p>
          </div>

          <ul className="space-y-4">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] p-3.5 backdrop-blur-xs"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/15 text-teal-300 ring-1 ring-teal-400/20">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Rodapé institucional */}
        <div className="relative flex items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-400">
          <span>© {new Date().getFullYear()} {BRAND.name}</span>
          <span>Conformidade LGPD • v{BRAND.termsVersion}</span>
        </div>
      </aside>

      {/* Coluna do Formulário (7 colunas) */}
      <main className="relative flex flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6 lg:col-span-7 lg:min-h-screen lg:px-10 lg:py-12">
        <div className="absolute right-6 top-6 hidden lg:block">
          <ThemeToggle variant="surface" />
        </div>
        <div className="flex w-full justify-center">{children}</div>
      </main>
    </div>
  );
}
