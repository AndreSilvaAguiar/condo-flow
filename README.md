# CondoFlow — Plataforma SaaS de Gestão Condominial

Plataforma Web responsiva (**PWA instalável**) em **Next.js (App Router, TypeScript, Tailwind CSS)** + **Supabase (PostgreSQL com RLS, Auth e Storage)** para condomínios residenciais pequenos e médios, com arquitetura preparada para evolução B2B (Administradoras).

## Documentação e Skills do Projeto

- [PRD do Produto](./docs/PRD.md)
- [Arquitetura Técnica](./docs/ARCHITECTURE.md)
- Skills customizadas do Antigravity em `.agents/skills/`:
  - `condo-requirements-prd`
  - `nextjs-supabase-condo-dev`
  - `condo-qa-rls-security`

## Como Conectar ao Supabase Cloud e Rodar Localmente

1. **Instale as dependências:**
   ```bash
   pnpm install
   ```

2. **Crie um projeto gratuito no [Supabase](https://supabase.com/) e configure o `.env.local`:**
   ```bash
   cp .env.example .env.local
   ```
   Preencha `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`.

3. **Aplique as migrations SQL no Supabase Cloud** (via SQL Editor ou `npx supabase db push`) na ordem:
   1. `supabase/migrations/202612050001_foundation_tenancy.sql`
   2. `supabase/migrations/202612050002_mvp_modules_schema.sql`
   3. `supabase/migrations/202612050003_storage_buckets.sql`
   4. `supabase/migrations/202612050004_table_grants.sql`
   5. `supabase/migrations/202612050005_fix_superadmin_trigger.sql`
   6. `supabase/migrations/202612050006_unit_occupancy_and_contacts.sql`
   7. `supabase/migrations/202612050007_unit_residents.sql`
   8. `supabase/migrations/202612050008_work_orders.sql`
   9. `supabase/migrations/202612050009_work_orders_quotes_and_provider_access.sql`
   10. `supabase/migrations/202612080010_performance_indexes_and_rls.sql`
   11. `supabase/migrations/202612120011_provider_portal_auth_and_rls.sql`

4. **Promova seu primeiro usuário a Superadmin** (após criar sua conta em `/signup`):
   ```sql
   update public.profiles
   set is_superadmin = true
   where email = 'seu-email@exemplo.com';
   ```

5. **Inicie o servidor de desenvolvimento:**
   ```bash
   pnpm dev
   ```

## Comandos de Verificação

- `pnpm typecheck` — verificação estrita de TypeScript
- `pnpm lint` — ESLint (Next.js core-web-vitals + TypeScript)
- `pnpm test` — testes unitários (Vitest) + auditoria estática de SQL/RLS
- `pnpm test:rls` — testes de isolamento multi-tenant e por unidade contra o Supabase Cloud
- `pnpm build` — build de produção do Next.js
