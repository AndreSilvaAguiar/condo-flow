/**
 * Script de Verificação Viva de Isolamento RLS contra Supabase Cloud.
 * Uso: preencha .env.local com as chaves do projeto Supabase (com as 3 migrations aplicadas)
 * e execute: pnpm test:rls
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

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
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error(
    "Defina NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY em .env.local para rodar pnpm test:rls."
  );
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function createTestUser(email, password, fullName) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !data.user) throw error ?? new Error("Falha ao criar usuário de teste");
  return data.user;
}

async function signInAs(email, password) {
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return client;
}

async function run() {
  const runId = Date.now();
  const pw = "RlsTest#2026!";
  const createdUserIds = [];
  const createdCondoIds = [];

  try {
    console.log("1. Provisionando fixtures temporárias (Condo A [101, 102] e Condo B [201])...");

    const { data: plan, error: planErr } = await admin.from("plans").select("id").eq("code", "starter").single();
    if (planErr) {
      throw new Error(`Erro ao consultar tabela plans: ${planErr.message} (code: ${planErr.code ?? "none"})`);
    }
    assert.ok(plan?.id, "Plano starter não encontrado (aplique a migration 0001).");

    const [uSindicoA, uProp101, uInq101, uDep101, uProp102, uZeladorA, uProp201B] =
      await Promise.all([
        createTestUser(`rls-sindico-a-${runId}@test.local`, pw, "Sindico A"),
        createTestUser(`rls-prop-101-${runId}@test.local`, pw, "Prop 101"),
        createTestUser(`rls-inq-101-${runId}@test.local`, pw, "Inq 101"),
        createTestUser(`rls-dep-101-${runId}@test.local`, pw, "Dep 101"),
        createTestUser(`rls-prop-102-${runId}@test.local`, pw, "Prop 102"),
        createTestUser(`rls-zelador-a-${runId}@test.local`, pw, "Zelador A"),
        createTestUser(`rls-prop-201b-${runId}@test.local`, pw, "Prop 201 B"),
      ]);

    createdUserIds.push(
      uSindicoA.id,
      uProp101.id,
      uInq101.id,
      uDep101.id,
      uProp102.id,
      uZeladorA.id,
      uProp201B.id
    );

    const { data: condoA } = await admin
      .from("condominiums")
      .insert({
        plan_id: plan.id,
        slug: `rls-condo-a-${runId}`,
        name: `Condo A ${runId}`,
        join_code: `RLSA-${String(runId).slice(-4)}`,
        status: "active",
      })
      .select()
      .single();

    const { data: condoB } = await admin
      .from("condominiums")
      .insert({
        plan_id: plan.id,
        slug: `rls-condo-b-${runId}`,
        name: `Condo B ${runId}`,
        join_code: `RLSB-${String(runId).slice(-4)}`,
        status: "active",
      })
      .select()
      .single();

    createdCondoIds.push(condoA.id, condoB.id);

    const { data: units } = await admin
      .from("units")
      .insert([
        { condominium_id: condoA.id, identifier: "101" },
        { condominium_id: condoA.id, identifier: "102" },
        { condominium_id: condoB.id, identifier: "201" },
      ])
      .select();

    const unit101 = units.find((u) => u.identifier === "101");
    const unit102 = units.find((u) => u.identifier === "102");
    const unit201 = units.find((u) => u.identifier === "201");

    await admin.from("condominium_memberships").insert([
      { condominium_id: condoA.id, user_id: uSindicoA.id, role: "sindico", status: "active" },
      { condominium_id: condoA.id, user_id: uProp101.id, role: "morador", status: "active" },
      { condominium_id: condoA.id, user_id: uInq101.id, role: "morador", status: "active" },
      { condominium_id: condoA.id, user_id: uDep101.id, role: "morador", status: "active" },
      { condominium_id: condoA.id, user_id: uProp102.id, role: "morador", status: "active" },
      { condominium_id: condoA.id, user_id: uZeladorA.id, role: "zelador", status: "active" },
      { condominium_id: condoB.id, user_id: uProp201B.id, role: "morador", status: "active" },
    ]);

    await admin.from("unit_memberships").insert([
      { condominium_id: condoA.id, unit_id: unit101.id, user_id: uProp101.id, relationship: "proprietario", status: "active" },
      { condominium_id: condoA.id, unit_id: unit101.id, user_id: uInq101.id, relationship: "inquilino", status: "active" },
      { condominium_id: condoA.id, unit_id: unit101.id, user_id: uDep101.id, relationship: "dependente", status: "active" },
      { condominium_id: condoA.id, unit_id: unit102.id, user_id: uProp102.id, relationship: "proprietario", status: "active" },
      { condominium_id: condoB.id, unit_id: unit201.id, user_id: uProp201B.id, relationship: "proprietario", status: "active" },
    ]);

    // Cria 1 boleto na 101 e 1 boleto na 102
    await admin.from("bills").insert([
      {
        condominium_id: condoA.id,
        unit_id: unit101.id,
        competence: "2026-12",
        amount_cents: 45000,
        due_date: "2026-12-10",
        created_by: uSindicoA.id,
      },
      {
        condominium_id: condoA.id,
        unit_id: unit102.id,
        competence: "2026-12",
        amount_cents: 48000,
        due_date: "2026-12-10",
        created_by: uSindicoA.id,
      },
    ]);

    const cProp101 = await signInAs(uProp101.email, pw);
    const cInq101 = await signInAs(uInq101.email, pw);
    const cDep101 = await signInAs(uDep101.email, pw);
    const cZeladorA = await signInAs(uZeladorA.email, pw);
    const cProp201B = await signInAs(uProp201B.email, pw);
    const cSindicoA = await signInAs(uSindicoA.email, pw);

    console.log("2. Validando isolamento de boletos (Proprietário/Inquilino vs Dependente/Zelador/Outra Unidade)...");
    const { data: prop101Bills } = await cProp101.from("bills").select("unit_id");
    assert.equal(prop101Bills.length, 1);
    assert.equal(prop101Bills[0].unit_id, unit101.id);

    const { data: inq101Bills } = await cInq101.from("bills").select("unit_id");
    assert.equal(inq101Bills.length, 1);
    assert.equal(inq101Bills[0].unit_id, unit101.id);

    const { data: dep101Bills } = await cDep101.from("bills").select("id");
    assert.equal(dep101Bills.length, 0, "Dependente não pode ver boletos");

    const { data: zeladorBills } = await cZeladorA.from("bills").select("id");
    assert.equal(zeladorBills.length, 0, "Zelador não pode ver boletos");

    console.log("3. Validando isolamento cross-tenant (Condo B não lê Condo A)...");
    const { data: condoBReadingA } = await cProp201B
      .from("condominiums")
      .select("id")
      .eq("id", condoA.id);
    assert.equal(condoBReadingA.length, 0);

    console.log("4. Validando bloqueio de escrita quando condomínio está suspenso...");
    await admin.from("condominiums").update({ status: "suspended" }).eq("id", condoA.id);
    const { error: suspendedInsertErr } = await cSindicoA.from("blocks").insert({
      condominium_id: condoA.id,
      name: "Bloco Bloqueado",
    });
    assert.ok(suspendedInsertErr, "Escrita em condomínio suspenso deve ser bloqueada pelo RLS");

    console.log("SUCESSO: Todos os checks de isolamento RLS passaram!");
  } finally {
    console.log("5. Limpando fixtures temporárias...");
    for (const condoId of createdCondoIds) {
      await admin.from("condominiums").delete().eq("id", condoId);
    }
    for (const userId of createdUserIds) {
      await admin.auth.admin.deleteUser(userId);
    }
  }
}

run().catch((err) => {
  console.error("FALHA na verificação RLS:", err);
  process.exit(1);
});
