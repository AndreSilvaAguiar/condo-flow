import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/lib/env";

/**
 * Cliente administrativo com service_role.
 * NUNCA importar em rotas de morador/síndico comuns para driblar RLS.
 * Uso restrito a fluxos controlados: Superadmin, validação de convite por token,
 * lookup controlado por join_code no onboarding e rotinas de sistema.
 */
export function createSupabaseAdminClient() {
  const env = getServerEnv();
  return createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
