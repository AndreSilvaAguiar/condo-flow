/**
 * Script seguro para limpar TODOS os dados de teste do CondoFlow (Banco + Auth + Storage),
 * preservando 100% os usuários Superadmin (auth.users + public.profiles) e os planos (public.plans).
 *
 * Modos de uso:
 *   - Simulação (dry-run, NÃO apaga nada):
 *       pnpm db:reset-test-data
 *   - Execução real (APAGA os dados de teste):
 *       node scripts/reset-test-data.mjs --confirm
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const PRIVATE_BUCKETS = [
  "condo-documents",
  "condo-notices",
  "condo-tickets",
  "condo-work-orders",
  "condo-finance",
];

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const isConfirmed = process.argv.includes("--confirm");

if (!url || !serviceKey) {
  console.error(
    "Erro: defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY em .env.local."
  );
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function listAllAuthUsers() {
  const users = [];
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Falha ao listar auth.users: ${error.message}`);
    const batch = data?.users ?? [];
    users.push(...batch);
    if (batch.length < perPage) break;
    page += 1;
  }

  return users;
}

async function listBucketFilesRecursive(bucket, prefix = "") {
  const files = [];
  let offset = 0;
  const limit = 100;

  while (true) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, {
      limit,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) {
      // Bucket pode não existir em ambientes mais antigos
      if (error.message?.toLowerCase().includes("not found")) return [];
      throw new Error(`Falha ao listar bucket "${bucket}" (${prefix}): ${error.message}`);
    }

    const entries = data ?? [];
    for (const entry of entries) {
      if (!entry.name || entry.name === ".emptyFolderPlaceholder") continue;
      const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      // No Supabase Storage, pastas vêm com id === null
      if (entry.id === null) {
        const nested = await listBucketFilesRecursive(bucket, fullPath);
        files.push(...nested);
      } else {
        files.push(fullPath);
      }
    }

    if (entries.length < limit) break;
    offset += limit;
  }

  return files;
}

async function countTable(table) {
  const { count, error } = await admin.from(table).select("id", { count: "exact", head: true });
  if (error) return null;
  return count ?? 0;
}

async function run() {
  console.log("=================================================================");
  console.log(
    isConfirmed
      ? "  CONDOFLOW — LIMPEZA REAL DE DADOS DE TESTE (--confirm ativo)"
      : "  CONDOFLOW — SIMULAÇÃO DE LIMPEZA (DRY-RUN, nada será apagado)"
  );
  console.log("=================================================================");
  console.log(`Projeto Supabase: ${url}\n`);

  // 1. Identifica todos os Superadmins que DEVEM ser preservados
  const { data: superadmins, error: saErr } = await admin
    .from("profiles")
    .select("id, email, full_name")
    .eq("is_superadmin", true);

  if (saErr) throw new Error(`Erro ao consultar superadmins: ${saErr.message}`);
  if (!superadmins || superadmins.length === 0) {
    console.error(
      "ABORTADO POR SEGURANÇA: nenhum usuário com is_superadmin = true encontrado em public.profiles."
    );
    process.exit(1);
  }

  const superadminIds = new Set(superadmins.map((s) => s.id));
  console.log(`Superadmins que serão PRESERVADOS (${superadmins.length}):`);
  for (const sa of superadmins) {
    console.log(`  - ${sa.email || sa.id} (${sa.full_name || "sem nome"})`);
  }

  // 2. Mapeia usuários Auth, tabelas principais e arquivos de Storage
  const allAuthUsers = await listAllAuthUsers();
  const usersToDelete = allAuthUsers.filter((u) => !superadminIds.has(u.id));

  const [
    condosCount,
    orgsCount,
    unitsCount,
    workOrdersCount,
    ticketsCount,
    noticesCount,
    docsCount,
    auditCount,
    plansCount,
  ] = await Promise.all([
    countTable("condominiums"),
    countTable("organizations"),
    countTable("units"),
    countTable("work_orders"),
    countTable("tickets"),
    countTable("notices"),
    countTable("documents"),
    countTable("audit_logs"),
    countTable("plans"),
  ]);

  const bucketFilesMap = new Map();
  let totalStorageFiles = 0;
  for (const bucket of PRIVATE_BUCKETS) {
    const paths = await listBucketFilesRecursive(bucket);
    bucketFilesMap.set(bucket, paths);
    totalStorageFiles += paths.length;
  }

  console.log("\nResumo do que será REMOVIDO:");
  console.log(`  - Condomínios (e todos os dados vinculados via CASCADE): ${condosCount ?? "?"}`);
  console.log(`    (Unidades: ${unitsCount ?? "?"}, OS: ${workOrdersCount ?? "?"}, Ocorrências: ${ticketsCount ?? "?"}, Avisos: ${noticesCount ?? "?"}, Documentos: ${docsCount ?? "?"})`);
  console.log(`  - Organizações: ${orgsCount ?? "?"}`);
  console.log(`  - Logs de auditoria (audit_logs): ${auditCount ?? "?"}`);
  console.log(`  - Usuários não-superadmin (auth.users + profiles): ${usersToDelete.length}`);
  console.log(`  - Arquivos no Storage (${PRIVATE_BUCKETS.join(", ")}): ${totalStorageFiles}`);
  console.log(`\nPreservados: ${superadmins.length} superadmin(s) e ${plansCount ?? "?"} plano(s) em public.plans.`);

  if (!isConfirmed) {
    console.log("\nNenhuma alteração foi feita (modo simulação).");
    console.log("Para executar a limpeza definitiva, rode:");
    console.log("  node scripts/reset-test-data.mjs --confirm");
    return;
  }

  // 3. Limpa arquivos de Storage via API oficial
  console.log("\n1/5 Removendo arquivos dos buckets privados...");
  for (const [bucket, paths] of bucketFilesMap.entries()) {
    if (paths.length === 0) continue;
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { error } = await admin.storage.from(bucket).remove(chunk);
      if (error) {
        throw new Error(`Erro ao remover arquivos do bucket "${bucket}": ${error.message}`);
      }
    }
    console.log(`  - ${bucket}: ${paths.length} arquivo(s) removido(s)`);
  }

  // 4. Apaga todos os condomínios (cascateia blocos, unidades, vínculos, OS, orçamentos, ocorrências, avisos, docs, reservas, financeiro, notificações)
  console.log("2/5 Removendo condomínios e registros vinculados...");
  const { error: condosErr } = await admin
    .from("condominiums")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");
  if (condosErr) throw new Error(`Erro ao limpar condominiums: ${condosErr.message}`);

  // 5. Apaga organizações e audit_logs
  console.log("3/5 Removendo organizações e logs de auditoria...");
  const { error: orgsErr } = await admin
    .from("organizations")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");
  if (orgsErr) throw new Error(`Erro ao limpar organizations: ${orgsErr.message}`);

  const { error: auditErr } = await admin
    .from("audit_logs")
    .delete()
    .neq("id", "00000000-0000-0000-0000-000000000000");
  if (auditErr) throw new Error(`Erro ao limpar audit_logs: ${auditErr.message}`);

  // 6. Remove usuários não-superadmin no Supabase Auth (cascateia public.profiles e push_subscriptions)
  console.log(`4/5 Removendo ${usersToDelete.length} usuário(s) não-superadmin do Auth...`);
  for (const user of usersToDelete) {
    if (superadminIds.has(user.id)) continue; // dupla garantia
    const { error: delUserErr } = await admin.auth.admin.deleteUser(user.id);
    if (delUserErr) {
      throw new Error(`Erro ao remover usuário ${user.email || user.id}: ${delUserErr.message}`);
    }
  }

  // Garante limpeza de eventual profile órfão não-superadmin
  const { error: orphanProfilesErr } = await admin
    .from("profiles")
    .delete()
    .eq("is_superadmin", false);
  if (orphanProfilesErr) {
    throw new Error(`Erro ao limpar perfis não-superadmin: ${orphanProfilesErr.message}`);
  }

  // 7. Validação final
  console.log("5/5 Conferindo estado final do banco...");
  const [remCondos, remProfiles, remPlans] = await Promise.all([
    countTable("condominiums"),
    countTable("profiles"),
    countTable("plans"),
  ]);

  console.log("\nLIMPEZA CONCLUÍDA COM SUCESSO!");
  console.log(`  - Condomínios restantes: ${remCondos}`);
  console.log(`  - Perfis restantes (somente superadmins): ${remProfiles}`);
  console.log(`  - Planos preservados: ${remPlans}`);
}

run().catch((err) => {
  console.error("\nFALHA na limpeza:", err);
  process.exit(1);
});
