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
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar Desktop (Síndico / Superadmin / Morador em desktop) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-200 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{condoName}</p>
            <p className="truncate text-xs text-slate-500">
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
                    ? "bg-teal-50 text-teal-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-200 p-3">
          {isAdmin && (
            <Link href="/work-orders" prefetch={false} className="block">
              <Button variant="outline" size="sm" className="w-full justify-start">
                <ClipboardList className="h-4 w-4 text-teal-700" />
                Todas as minhas OS
              </Button>
            </Link>
          )}
          <Link href="/select-context" prefetch={false} className="block">
            <Button variant="outline" size="sm" className="w-full justify-start">
              <ArrowLeftRight className="h-4 w-4" />
              Trocar condomínio
            </Button>
          </Link>
          {isSuperadmin && (
            <Link href="/admin" prefetch={false} className="block">
              <Button variant="secondary" size="sm" className="w-full justify-start">
                <Shield className="h-4 w-4 text-teal-700" />
                Superadmin
              </Button>
            </Link>
          )}
          <form action={logoutAction}>
            <Button variant="ghost" size="sm" type="submit" className="w-full justify-start text-slate-600">
              <LogOut className="h-4 w-4" />
              Sair ({userName.split(" ")[0]})
            </Button>
          </form>
        </div>
      </aside>

      {/* Área Principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar Mobile + Status Desktop */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur md:h-16 md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white md:hidden">
              <Building2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 md:hidden">{condoName}</p>
              <div className="hidden items-center gap-2 md:flex">
                <span className="text-sm font-medium text-slate-500">{BRAND.name}</span>
                <span className="text-slate-300">/</span>
                <span className="text-sm font-semibold text-slate-900">{condoName}</span>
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
                <p className="truncate text-xs text-slate-500 md:hidden">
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
          </div>
        </header>

        {condoStatus === "suspended" && (
          <div className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800 md:px-6">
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
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white md:hidden">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={false}
              className={cn(
                "flex flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium",
                active ? "text-teal-700" : "text-slate-500"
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
