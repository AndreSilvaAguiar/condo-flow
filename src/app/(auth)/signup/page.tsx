import { AuthSplitLayout } from "@/components/layout/auth-split-layout";
import { SignupForm } from "./signup-form";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  return (
    <AuthSplitLayout
      headline="Comece sua gestão condominial com clareza."
      subtitle="Crie sua conta uma única vez para acessar condomínios, unidades, avisos e ordens de serviço com total segurança."
    >
      <SignupForm nextPath={params.next} />
    </AuthSplitLayout>
  );
}
