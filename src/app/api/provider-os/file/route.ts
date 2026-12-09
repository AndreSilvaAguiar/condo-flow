import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  PROVIDER_SESSION_COOKIE,
  verifyProviderSessionToken,
} from "@/modules/work-orders/provider-auth";
import type { WorkOrderAttachmentMeta } from "@/modules/work-orders/schemas";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const token = request.cookies.get(PROVIDER_SESSION_COOKIE)?.value;
  const session = verifyProviderSessionToken(token);
  if (!session) {
    return NextResponse.json({ error: "Sessão do prestador inválida ou expirada." }, { status: 401 });
  }

  const filePath = request.nextUrl.searchParams.get("path") ?? "";
  if (!filePath || filePath.includes("..")) {
    return NextResponse.json({ error: "Arquivo inválido." }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: wo } = await admin
    .from("work_orders")
    .select("id, provider_access_pin_hash, before_photo_paths, after_photo_paths")
    .eq("id", session.workOrderId)
    .single();

  if (!wo || !wo.provider_access_pin_hash) {
    return NextResponse.json({ error: "Ordem de serviço não encontrada." }, { status: 404 });
  }

  if (wo.provider_access_pin_hash.slice(0, 16) !== session.pinHashPrefix) {
    return NextResponse.json({ error: "Senha revogada pelo síndico." }, { status: 401 });
  }

  // Permite apenas fotos registradas em before_photo_paths ou after_photo_paths desta OS (NUNCA orçamentos)
  const allowedPaths = new Set<string>([
    ...(Array.isArray(wo.before_photo_paths)
      ? (wo.before_photo_paths as WorkOrderAttachmentMeta[]).map((p) => p.path)
      : []),
    ...(Array.isArray(wo.after_photo_paths)
      ? (wo.after_photo_paths as WorkOrderAttachmentMeta[]).map((p) => p.path)
      : []),
  ]);

  if (!allowedPaths.has(filePath)) {
    return NextResponse.json({ error: "Acesso negado a este arquivo." }, { status: 403 });
  }

  const { data, error } = await admin.storage
    .from("condo-work-orders")
    .createSignedUrl(filePath, 120);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "Arquivo indisponível." }, { status: 404 });
  }

  return NextResponse.redirect(data.signedUrl);
}
