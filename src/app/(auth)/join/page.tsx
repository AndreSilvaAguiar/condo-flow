import { isSupabaseConfigured } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AuthSplitLayout } from "@/components/layout/auth-split-layout";
import { JoinCondoForm } from "./join-form";

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = await searchParams;
  let isAuthenticated = false;

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isAuthenticated = Boolean(user);
  }

  return (
    <AuthSplitLayout
      eyebrow="Vínculo por código do condomínio"
      headline="Solicite acesso à sua unidade em segundos."
      subtitle="Informe o código fornecido pelo síndico, selecione seu apartamento ou casa e acompanhe a aprovação em tempo real."
    >
      <JoinCondoForm initialCode={params.code} isAuthenticated={isAuthenticated} />
    </AuthSplitLayout>
  );
}
