"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, LogIn, LogOut, ShieldCheck } from "lucide-react";
import { BRAND } from "@/config/brand";
import {
  activateProviderInviteAction,
  signOutAndReturnToProviderInviteAction,
  type ActivateProviderInviteState,
} from "@/app/provider-invite/actions";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-fields";

export type ProviderInviteFormMode =
  | "create_account"
  | "existing_account"
  | "signed_in_match"
  | "signed_in_mismatch";

interface ActivateProviderFormProps {
  token: string;
  inviteEmail: string;
  defaultFullName: string;
  mode: ProviderInviteFormMode;
  signedInEmail?: string | null;
}

export function ActivateProviderForm({
  token,
  inviteEmail,
  defaultFullName,
  mode,
  signedInEmail,
}: ActivateProviderFormProps) {
  const [fullName, setFullName] = useState(defaultFullName);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [state, setState] = useState<ActivateProviderInviteState>({});
  const [pending, startTransition] = useTransition();

  const loginUrl = `/login?next=${encodeURIComponent(`/provider-invite/${token}`)}`;

  function handleActivateSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;

    if (mode === "create_account") {
      if (password.length < 8) {
        setState({ error: "A senha deve ter pelo menos 8 caracteres." });
        return;
      }
      if (password !== confirmPassword) {
        setState({ error: "A confirmação de senha não confere." });
        return;
      }
      if (!acceptTerms) {
        setState({
          error: "Você precisa aceitar os Termos de Uso e a Política de Privacidade (LGPD).",
        });
        return;
      }
    }

    setState({});
    startTransition(async () => {
      try {
        const formData = new FormData();
        if (mode === "create_account") {
          formData.set("fullName", fullName.trim());
          formData.set("password", password);
          formData.set("confirmPassword", confirmPassword);
          formData.set("acceptTerms", acceptTerms ? "true" : "false");
        }
        const res = await activateProviderInviteAction(token, {}, formData);
        if (res) {
          setState(res);
        }
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "digest" in err &&
          String((err as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")
        ) {
          throw err;
        }
        setState({
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível ativar o convite. Tente novamente.",
        });
      }
    });
  }

  function handleSignOutSwitch() {
    if (pending) return;
    setState({});
    startTransition(async () => {
      try {
        await signOutAndReturnToProviderInviteAction(token);
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "digest" in err &&
          String((err as { digest?: unknown }).digest).startsWith("NEXT_REDIRECT")
        ) {
          throw err;
        }
        setState({
          error:
            err instanceof Error
              ? err.message
              : "Não foi possível sair da conta atual. Tente novamente.",
        });
      }
    });
  }

  if (mode === "signed_in_mismatch") {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          Você está conectado como <strong>{signedInEmail}</strong>, mas este convite foi enviado
          para <strong>{inviteEmail}</strong>. Saia da conta atual para ativar ou entrar com o
          e-mail convidado.
        </div>

        {state.error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {state.error}
          </div>
        )}

        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={pending}
          onClick={handleSignOutSwitch}
        >
          <LogOut className="h-4 w-4" />
          {pending ? "Saindo..." : "Sair e trocar de conta"}
        </Button>
      </div>
    );
  }

  if (mode === "existing_account" || state.requiresLogin) {
    return (
      <div className="space-y-4">
        {state.error ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            {state.error}
          </div>
        ) : (
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-3 text-sm text-teal-900 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
            Encontramos uma conta {BRAND.name} já cadastrada para{" "}
            <strong>{inviteEmail}</strong>. Faça login com sua senha atual para concluir o vínculo
            ao Portal do Prestador.
          </div>
        )}

        <Link href={loginUrl} className="block">
          <Button type="button" className="w-full">
            <LogIn className="h-4 w-4" />
            Entrar e vincular minha conta
          </Button>
        </Link>
      </div>
    );
  }

  if (mode === "signed_in_match") {
    return (
      <form onSubmit={handleActivateSubmit} className="space-y-4">
        {state.error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {state.error}
          </div>
        )}

        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          Você já está logado com o e-mail <strong>{inviteEmail}</strong>. Clique abaixo para
          ativar seu acesso ao Portal do Prestador.
        </div>

        <Button type="submit" className="w-full" disabled={pending}>
          <CheckCircle2 className="h-4 w-4" />
          {pending ? "Vinculando..." : "Vincular conta e acessar o portal"}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={handleActivateSubmit} className="space-y-4">
      {state.error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {state.error}
        </div>
      )}

      <div>
        <Label htmlFor="invite-email">E-mail de acesso</Label>
        <Input
          id="invite-email"
          type="email"
          value={inviteEmail}
          readOnly
          disabled
          className="bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-400"
        />
      </div>

      <div>
        <Label htmlFor="provider-full-name">Seu nome completo *</Label>
        <Input
          id="provider-full-name"
          name="fullName"
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Ex.: Carlos Eduardo Silva"
          required
          minLength={2}
          autoComplete="name"
          disabled={pending}
        />
      </div>

      <div>
        <Label htmlFor="provider-password">Crie sua senha (mínimo 8 caracteres) *</Label>
        <Input
          id="provider-password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          required
          minLength={8}
          autoComplete="new-password"
          disabled={pending}
        />
      </div>

      <div>
        <Label htmlFor="provider-confirm-password">Confirme sua senha *</Label>
        <Input
          id="provider-confirm-password"
          name="confirmPassword"
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="••••••••"
          required
          minLength={8}
          autoComplete="new-password"
          disabled={pending}
        />
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 dark:border-white/10 dark:bg-[#0F1623] dark:text-slate-300">
        <input
          type="checkbox"
          name="acceptTerms"
          checked={acceptTerms}
          onChange={(e) => setAcceptTerms(e.target.checked)}
          required
          disabled={pending}
          className="mt-0.5 h-4 w-4 accent-teal-600 dark:accent-teal-400"
        />
        <span>
          Li e concordo com os <strong>Termos de Uso</strong> e a{" "}
          <strong>Política de Privacidade (LGPD)</strong> — versão {BRAND.termsVersion}. Meus
          dados serão usados exclusivamente para gestão de Ordens de Serviço nos condomínios
          vinculados.
        </span>
      </label>

      <Button type="submit" className="w-full" disabled={pending}>
        <ShieldCheck className="h-4 w-4" />
        {pending ? "Ativando portal..." : "Ativar conta e acessar o portal"}
      </Button>

      <div className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
        Já possui conta no {BRAND.name}?{" "}
        <Link href={loginUrl} className="font-medium text-teal-700 hover:underline dark:text-teal-400">
          Entrar com minha senha
        </Link>
      </div>
    </form>
  );
}
