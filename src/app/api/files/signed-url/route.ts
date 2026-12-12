import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  extractCondoIdFromStoragePath,
  extractEntityIdFromStoragePath,
  isAllowedBucket,
} from "@/modules/files/storage";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const bucket = searchParams.get("bucket") ?? "";
  const filePath = searchParams.get("path") ?? "";
  const mode = searchParams.get("mode") ?? "redirect";

  if (!isAllowedBucket(bucket)) {
    return NextResponse.json({ error: "Bucket inválido." }, { status: 400 });
  }

  const condominiumId = extractCondoIdFromStoragePath(filePath);
  if (!condominiumId) {
    return NextResponse.json({ error: "Caminho de arquivo inválido." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  let authorized = false;

  if (bucket === "condo-tickets") {
    const ticketId = extractEntityIdFromStoragePath(filePath);
    const [profileRes, ticketRes] = await Promise.all([
      supabase.from("profiles").select("is_superadmin").eq("id", user.id).single(),
      ticketId
        ? supabase
            .from("tickets")
            .select("id")
            .eq("id", ticketId)
            .eq("condominium_id", condominiumId)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    // Superadmin ou usuário autorizado pela RLS da ocorrência
    authorized = Boolean(profileRes.data?.is_superadmin) || Boolean(ticketRes.data?.id);
  } else {
    const [profileRes, membershipsRes] = await Promise.all([
      supabase.from("profiles").select("is_superadmin").eq("id", user.id).single(),
      supabase
        .from("condominium_memberships")
        .select("role")
        .eq("condominium_id", condominiumId)
        .eq("user_id", user.id)
        .eq("status", "active"),
    ]);

    authorized = Boolean(profileRes.data?.is_superadmin);

    if (!authorized) {
      const roles = (membershipsRes.data ?? []).map((m) => m.role as string);

      if (bucket === "condo-documents" || bucket === "condo-notices") {
        authorized = roles.length > 0;
      } else if (bucket === "condo-work-orders") {
        // Orçamentos (/quotes/) são restritos a síndico/subsíndico; demais fotos incluem zelador
        const isQuoteFile = filePath.includes("/quotes/");
        authorized = isQuoteFile
          ? roles.some((r) => r === "sindico" || r === "subsindico")
          : roles.some((r) => r === "sindico" || r === "subsindico" || r === "zelador");

        // Prestadores autenticados ativos no condomínio:
        // - /quotes/: somente o próprio orçamento (RLS bloqueia orçamentos concorrentes)
        // - /updates/: somente se for o prestador atribuído à OS (espelhando RLS de work_order_updates)
        // - demais arquivos: somente OS visíveis ao prestador segundo RLS
        if (!authorized) {
          const { data: activeProvider } = await supabase
            .from("service_providers")
            .select("id")
            .eq("condominium_id", condominiumId)
            .eq("user_id", user.id)
            .eq("active", true)
            .maybeSingle();

          if (activeProvider?.id) {
            if (isQuoteFile) {
              const { data: ownQuote } = await supabase
                .from("work_order_quotes")
                .select("id")
                .eq("condominium_id", condominiumId)
                .eq("provider_id", activeProvider.id)
                .eq("file_path", filePath)
                .maybeSingle();
              authorized = Boolean(ownQuote?.id);
            } else {
              const workOrderId = extractEntityIdFromStoragePath(filePath);
              if (workOrderId) {
                const { data: allowedWo } = await supabase
                  .from("work_orders")
                  .select("id, assigned_provider_id")
                  .eq("id", workOrderId)
                  .eq("condominium_id", condominiumId)
                  .maybeSingle();
                const isUpdateFile = filePath.includes("/updates/");
                authorized = isUpdateFile
                  ? Boolean(allowedWo?.id) && allowedWo?.assigned_provider_id === activeProvider.id
                  : Boolean(allowedWo?.id);
              }
            }
          }
        }
      }
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: "Sem permissão para acessar este arquivo." }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.storage
    .from(bucket)
    .createSignedUrl(filePath, 120);

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: "Arquivo não encontrado ou indisponível." },
      { status: 404 }
    );
  }

  if (mode === "json") {
    return NextResponse.json({ url: data.signedUrl });
  }

  return NextResponse.redirect(data.signedUrl);
}
