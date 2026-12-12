"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Bell,
  Building2,
  CalendarDays,
  ClipboardList,
  FileText,
  Home,
  LogOut,
  Receipt,
  Shield,
  Users,
  Wrench,
} from "lucide-react";
import { BRAND } from "@/config/brand";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/(auth)/actions";
import { CONDO_STATUS_LABELS, ROLE_LABELS, type CondoRole, type CondoStatus } from "@/types/domain";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface CondoShellProps {
  condoName: string;
  condoSlug: string;
  condoStatus: CondoStatus;
  primaryRole: CondoRole;
  isAdmin: boolean;
  isSuperadmin: boolean;
  userName: string;
  unitLabels: string[];
  children: React.ReactNode;
}

export function CondoShell({
  condoName,
  condoSlug,
  condoStatus,
  primaryRole,
  isAdmin,
  isSuperadmin,
  userName,
  unitLabels,
  children,
}: CondoShellProps) {
  const pathname = usePathname();
  const base = `/c/${condoSlug}`;

  const navItems = [
    { href: `${base}/dashboard`, label: "Início", icon: Home, show: true },
    { href: `${base}/notices`, label: "Avisos", icon: Bell, show: true },
    { href: `${base}/documents`, label: "Documentos", icon: FileText, show: true },
    { href: `${base}/tickets`, label: "Ocorrências", icon: Wrench, show: true },
    {
      href: `${base}/work-orders`,
      label: "Ordens de Serviço",
      icon: ClipboardList,
      show: isAdmin || primaryRole === "zelador",
    },
    { href: `${base}/reservations`, label: "Reservas", icon: CalendarDays, show: true },
    {
      href: `${base}/finance`,
      label: "Financeiro",
      icon: Receipt,
      show: primaryRole !== "zelador",
    },
    {
      href: `${base}/units`,
      label: "Unidades",
      icon: Building2,
      show: isAdmin,
    },
    {
      href: `${base}/residents`,
      label: "Moradores & Acessos",
      icon: Users,
      show: isAdmin,
    },
  ].filter((item) => item.show);

  const mobileNavItems = navItems.slice(0, 5);

  return (
    <div className="flex min-h-screen bg-slate-100 dark:bg-[#0B0F17]">
      {/* Sidebar Desktop — Executivo Arquitetônico Navy */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800/80 bg-[#0F172A] text-slate-200 md:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/40">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-white">{condoName}</p>
            <p className="truncate text-xs text-slate-400">
              {ROLE_LABELS[primaryRole]}
              {unitLabels.length > 0 ? ` • ${unitLabels[0]}` : ""}
            </p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-teal-600 text-white shadow-sm shadow-teal-950/30"
                    : "text-slate-300 hover:bg-white/5 hover:text-white"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-1.5 border-t border-white/10 p-3">
          {isAdmin && (
            <Link
              href="/work-orders"
              prefetch={false}
              className="flex h-9 w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
            >
              <ClipboardList className="h-4 w-4 shrink-0 text-teal-400" />
              <span className="truncate">Todas as minhas OS</span>
            </Link>
          )}
          <Link
            href="/select-context"
            prefetch={false}
            className="flex h-9 w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <ArrowLeftRight className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate">Trocar condomínio</span>
          </Link>
          {isSuperadmin && (
            <Link
              href="/admin"
              prefetch={false}
              className="flex h-9 w-full items-center gap-2 rounded-lg border border-teal-500/25 bg-teal-500/10 px-3 text-xs font-medium text-teal-200 transition-colors hover:bg-teal-500/20 hover:text-white"
            >
              <Shield className="h-4 w-4 shrink-0 text-teal-400" />
              <span className="truncate">Superadmin</span>
            </Link>
          )}
          <div className="flex items-center gap-2 pt-1">
            <form action={logoutAction} className="min-w-0 flex-1">
              <button
                type="submit"
                className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="truncate">Sair ({userName.split(" ")[0]})</span>
              </button>
            </form>
            <ThemeToggle variant="navy" />
          </div>
        </div>
      </aside>

      {/* Área Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar Mobile + Status Desktop */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:h-16 md:px-6 dark:border-white/10 dark:bg-[#0F1623]/95">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-sm md:hidden">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 md:hidden dark:text-slate-50">
                {condoName}
              </p>
              <div className="hidden items-center gap-2 md:flex">
                <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                  {BRAND.name}
                </span>
                <span className="text-slate-300 dark:text-slate-600">/</span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {condoName}
                </span>
                <Badge
                  variant={
                    condoStatus === "active"
                      ? "success"
                      : condoStatus === "suspended"
                        ? "destructive"
                        : "warning"
                  }
                >
                  {CONDO_STATUS_LABELS[condoStatus]}
                </Badge>
              </div>
              {unitLabels.length > 0 && (
                <p className="truncate text-xs text-slate-500 md:hidden dark:text-slate-400">
                  {unitLabels.join(", ")}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <>
                <Link href={`${base}/units`} prefetch={false} className="md:hidden">
                  <Button variant="outline" size="sm">
                    <Building2 className="h-3.5 w-3.5" />
                    Unidades
                  </Button>
                </Link>
                <Link href={`${base}/residents`} prefetch={false} className="md:hidden">
                  <Button variant="outline" size="sm">
                    <Users className="h-3.5 w-3.5" />
                    Moradores
                  </Button>
                </Link>
              </>
            )}
            <Link href="/select-context" prefetch={false} className="md:hidden">
              <Button variant="ghost" size="icon" aria-label="Trocar condomínio">
                <ArrowLeftRight className="h-4 w-4" />
              </Button>
            </Link>
            <ThemeToggle variant="surface" />
          </div>
        </header>

        {condoStatus === "suspended" && (
          <div className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 md:px-6 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              Este condomínio está <strong>suspenso</strong>. As operações de escrita estão
              temporariamente bloqueadas; entre em contato com o suporte da plataforma.
            </span>
          </div>
        )}

        <main className="flex-1 px-4 py-6 pb-24 md:px-6 md:pb-8">{children}</main>
      </div>

      {/* Bottom Navigation Mobile (PWA) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white md:hidden dark:border-white/10 dark:bg-[#0F1623]">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors",
                active
                  ? "text-teal-600 dark:text-teal-400"
                  : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
