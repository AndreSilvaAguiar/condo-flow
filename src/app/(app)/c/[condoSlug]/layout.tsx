import { requireCondoContext } from "@/modules/tenancy/context";
import { CondoShell } from "@/components/layout/condo-shell";

export const dynamic = "force-dynamic";

export default async function CondoLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ condoSlug: string }>;
}) {
  const { condoSlug } = await params;
  const ctx = await requireCondoContext(condoSlug);

  const unitLabels = ctx.userUnits.map((um) =>
    um.unit.block ? `${um.unit.block.name} ${um.unit.identifier}` : um.unit.identifier
  );

  return (
    <CondoShell
      condoName={ctx.condominium.name}
      condoSlug={ctx.condominium.slug}
      condoStatus={ctx.condominium.status}
      primaryRole={ctx.primaryRole}
      isAdmin={ctx.isAdmin}
      isSuperadmin={ctx.profile.is_superadmin}
      userName={ctx.profile.full_name || ctx.user.email || "Usuário"}
      unitLabels={unitLabels}
    >
      {children}
    </CondoShell>
  );
}
