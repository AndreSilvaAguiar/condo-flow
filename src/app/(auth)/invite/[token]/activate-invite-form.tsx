"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { BRAND } from "@/config/brand";
import {
  activateInvitationWithNewAccountAction,
  type AuthActionState,
} from "@/app/(auth)/actions";
import { formatPhoneMask } from "@/lib/input-masks";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-fields";

export function ActivateInviteForm({
  token,
  invitedEmail,
}: {
  token: string;
  invitedEmail: string;
}) {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [state, setState] = useState<AuthActionState>({});
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("fullName", fullName);
    fd.set("phone", phone);
    fd.set("password", password);
    if (acceptTerms) fd.set("acceptTerms", "on");

    startTransition(async () => {
      try {
        const res = await activateInvitationWithNewAccountAction(token, {}, fd);
        if (res?.error) setState(res);
      } catch (err) {
        if (err instanceof Error && err.message.includes("NEXT_REDIRECT")) throw err;
        setState({ error: "Não foi possível ativar o convite. Tente novamente." });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      {state.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {state.error}
        </div>
      )}

      <div>
        <Label htmlFor="inv-email">E-mail convidado</Label>
        <Input
          id="inv-email"
          value={invitedEmail}
          readOnly
          className="bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-400"
        />
      </div>

      <div>
        <Label htmlFor="inv-name">Seu nome completo *</Label>
        <Input
          id="inv-name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Ex.: Maria Oliveira"
          required
        />
      </div>

      <div>
        <Label htmlFor="inv-phone">WhatsApp / Telefone (opcional)</Label>
        <Input
          id="inv-phone"
          type="tel"
          inputMode="tel"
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
        <Label htmlFor="inv-pass">Crie sua senha (mínimo 8 caracteres) *</Label>
        <Input
          id="inv-pass"
          type="password"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          required
        />
      </div>

      <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-300">
        <input
          type="checkbox"
          checked={acceptTerms}
          onChange={(e) => setAcceptTerms(e.target.checked)}
          required
          className="mt-0.5 h-4 w-4 accent-teal-600 dark:accent-teal-400"
        />
        <span>
          Concordo com os Termos de Uso e Política de Privacidade (LGPD — v{BRAND.termsVersion}).
        </span>
      </label>

      <Button type="submit" className="w-full" disabled={pending}>
        <CheckCircle2 className="h-4 w-4" />
        {pending ? "Ativando conta..." : "Criar conta e aceitar convite"}
      </Button>

      <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="block">
        <Button type="button" variant="outline" className="w-full">
          Já tenho conta — Entrar
        </Button>
      </Link>
    </form>
  );
}
