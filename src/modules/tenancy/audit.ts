import "server-only";
import { after } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AuditLogInput {
  condominiumId?: string | null;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

async function persistAuditLog(input: AuditLogInput): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("audit_logs").insert({
      condominium_id: input.condominiumId ?? null,
      actor_id: input.actorId,
      action: input.action,
      entity_type: input.entityType,
      entity_id: input.entityId ?? null,
      metadata: input.metadata ?? {},
    });
    if (error) {
      console.error("[audit_logs] Falha ao registrar log de auditoria:", error);
    }
  } catch (err) {
    console.error("[audit_logs] Falha ao registrar log de auditoria:", err);
  }
}

/**
 * Grava evento imutável em audit_logs de forma não-bloqueante via Next.js `after()`.
 * Usa o cliente admin para garantir registro mesmo em fluxos de sistema/Superadmin
 * sem depender de permissões relaxadas de INSERT.
 */
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    if (typeof after === "function") {
      after(async () => {
        await persistAuditLog(input);
      });
      return;
    }
  } catch {
    // Fora de um escopo de request do Next.js (ex.: testes Vitest ou scripts): executa diretamente.
  }

  await persistAuditLog(input);
}
