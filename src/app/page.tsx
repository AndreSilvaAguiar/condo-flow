import Link from "next/link";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
import { Building2, ShieldCheck, Smartphone, Users } from "lucide-react";
import { BRAND } from "@/config/brand";
import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserActiveProviderLinks } from "@/modules/work-orders/provider-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default async function HomePage() {
  const configured = isSupabaseConfigured();

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const [profileRes, membershipsRes, providerLinks] = await Promise.all([
        supabase.from("profiles").select("is_superadmin").eq("id", user.id).maybeSingle(),
        supabase
          .from("condominium_memberships")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id)
          .eq("status", "active"),
        getUserActiveProviderLinks(user.id),
      ]);

      const isSuperadmin = Boolean(profileRes.data?.is_superadmin);
      const hasCondoMemberships = (membershipsRes.count ?? 0) > 0;

      if (!isSuperadmin && !hasCondoMemberships && providerLinks.length > 0) {
        redirect("/provider");
      }

      redirect("/select-context");
    }
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-teal-50/70 via-slate-50 to-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
            <Building2 className="h-5 w-5" />
          </div>
          <span className="text-lg font-bold tracking-tight text-slate-900">{BRAND.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/join">
            <Button variant="ghost" size="sm">Entrar com código</Button>
          </Link>
          <Link href="/login">
            <Button size="sm">Acessar</Button>
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-4 py-12 md:py-20">
        {!configured && (
          <div className="mb-8 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Configuração pendente do Supabase Cloud</p>
            <p className="mt-1 text-amber-800">
              Copie <code className="rounded bg-amber-100 px-1 py-0.5">.env.example</code> para{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">.env.local</code>, adicione as chaves
              do seu projeto Supabase e aplique as migrations em{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5">supabase/migrations/</code> para
              habilitar login e persistência.
            </p>
          </div>
        )}

        <div className="max-w-2xl">
          <Badge className="mb-4">SaaS Multi-Condomínio • PWA Instalável</Badge>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-5xl">
            {BRAND.tagline}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 md:text-lg">
            Centralize comunicados com confirmação de leitura, ocorrências, reservas de áreas comuns
            e prestação de contas em um só lugar — com experiência mobile para moradores e painel
            completo para síndicos.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/login">
              <Button size="lg">Entrar na plataforma</Button>
            </Link>
            <Link href="/signup">
              <Button size="lg" variant="outline">Criar minha conta</Button>
            </Link>
            <Link href="/join">
              <Button size="lg" variant="secondary">Tenho código do condomínio</Button>
            </Link>
          </div>
        </div>

        <div className="mt-14 grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <ShieldCheck className="mb-2 h-6 w-6 text-teal-700" />
              <CardTitle>Isolamento Multi-Tenant (RLS)</CardTitle>
              <CardDescription>
                Dados de condomínios e boletos de cada unidade protegidos no nível do PostgreSQL.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Users className="mb-2 h-6 w-6 text-teal-700" />
              <CardTitle>Multi-Condomínio e Multi-Unidade</CardTitle>
              <CardDescription>
                Síndicos profissionais e proprietários alternam de contexto sem trocar de conta.
              </CardDescription>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader>
              <Smartphone className="mb-2 h-6 w-6 text-teal-700" />
              <CardTitle>Mobile-first + Painel Desktop</CardTitle>
              <CardDescription>
                PWA instalável no celular para moradores e gestão em lote no computador para síndicos.
              </CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        </div>
      </section>
    </main>
  );
}
