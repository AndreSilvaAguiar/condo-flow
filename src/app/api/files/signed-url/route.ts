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

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_superadmin")
    .eq("id", user.id)
    .single();

  let authorized = Boolean(profile?.is_superadmin);

  if (!authorized) {
    const { data: memberships } = await supabase
      .from("condominium_memberships")
      .select("role")
      .eq("condominium_id", condominiumId)
      .eq("user_id", user.id)
      .eq("status", "active");

    const roles = (memberships ?? []).map((m) => m.role as string);

    if (bucket === "condo-documents" || bucket === "condo-notices") {
      authorized = roles.length > 0;
    } else if (bucket === "condo-work-orders") {
      // Orçamentos (/quotes/) são restritos a síndico/subsíndico; demais fotos incluem zelador
      const isQuoteFile = filePath.includes("/quotes/");
      authorized = isQuoteFile
        ? roles.some((r) => r === "sindico" || r === "subsindico")
        : roles.some((r) => r === "sindico" || r === "subsindico" || r === "zelador");
    } else if (bucket === "condo-tickets") {
      const ticketId = extractEntityIdFromStoragePath(filePath);
      if (ticketId) {
        // Usa o cliente autenticado (RLS): só retorna a linha se o usuário puder ler a ocorrência
        const { data: ticket } = await supabase
          .from("tickets")
          .select("id")
          .eq("id", ticketId)
          .eq("condominium_id", condominiumId)
          .maybeSingle();
        authorized = Boolean(ticket?.id);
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
