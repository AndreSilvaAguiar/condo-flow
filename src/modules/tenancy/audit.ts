import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AuditLogInput {
  condominiumId?: string | null;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Grava evento imutável em audit_logs.
 * Usa o cliente admin para garantir registro mesmo em fluxos de sistema/Superadmin
 * sem depender de permissões relaxadas de INSERT.
 */
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      condominium_id: input.condominiumId ?? null,
      actor_id: input.actorId,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      metadata: input.metadata ?? {},
    });
  } catch (err) {
    console.error("[audit_logs] Falha ao registrar log de auditoria:", err);
  }
}
