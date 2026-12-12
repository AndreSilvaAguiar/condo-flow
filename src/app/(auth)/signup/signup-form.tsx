"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { BRAND } from "@/config/brand";
import { signupAction, type AuthActionState } from "@/app/(auth)/actions";
import { formatPhoneMask } from "@/lib/input-masks";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/form-fields";

const initialState: AuthActionState = {};

export function SignupForm({ nextPath }: { nextPath?: string }) {
  const [state, formAction, pending] = useActionState(signupAction, initialState);
  const [phone, setPhone] = useState("");

  return (
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-950/20">
          <Building2 className="h-6 w-6" />
        </div>
        <CardTitle className="text-xl">Criar conta no {BRAND.name}</CardTitle>
        <CardDescription>
          Sua conta permite acessar um ou mais condomínios com segurança.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="space-y-4">
          {nextPath && <input type="hidden" name="next" value={nextPath} />}

          {state.error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
              {state.error}
            </div>
          )}

          {state.success && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              {state.success}
            </div>
          )}

          <div>
            <Label htmlFor="fullName">Nome completo</Label>
            <Input id="fullName" name="fullName" required placeholder="Ex.: Maria Oliveira" />
          </div>

          <div>
            <Label htmlFor="phone">WhatsApp / Telefone (opcional)</Label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={16}
              value={phone}
              onChange={(e) => {
                const masked = formatPhoneMask(e.target.value);
                e.currentTarget.value = masked;
                setPhone(masked);
              }}
              onPaste={(e) => {
                e.preventDefault();
                const masked = formatPhoneMask(e.clipboardData.getData("text"));
                e.currentTarget.value = masked;
                setPhone(masked);
              }}
              placeholder="(11) 9 9999-9999"
            />
          </div>

          <div>
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" placeholder="voce@exemplo.com" />
          </div>

          <div>
            <Label htmlFor="password">Senha (mínimo 8 caracteres)</Label>
            <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" placeholder="••••••••" />
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-300">
            <input type="checkbox" name="acceptTerms" required className="mt-0.5 h-4 w-4 accent-teal-600 dark:accent-teal-400" />
            <span>
              Li e concordo com os <strong>Termos de Uso</strong> e a{" "}
              <strong>Política de Privacidade (LGPD)</strong> — versão {BRAND.termsVersion}. Meus
              dados serão usados exclusivamente para gestão condominial.
            </span>
          </label>

          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Criando conta..." : "Criar conta"}
          </Button>

          <div className="pt-2 text-center text-sm text-slate-600 dark:text-slate-400">
            Já possui conta?{" "}
            <Link
              href={nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login"}
              className="font-medium text-teal-700 hover:underline dark:text-teal-400"
            >
              Fazer login
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
