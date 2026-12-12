-- ============================================================================
-- Script SQL para limpar TODOS os dados de teste no Supabase SQL Editor,
-- preservando 100% os usuários Superadmin (auth.users + public.profiles)
-- e os planos da plataforma (public.plans).
--
-- ATENÇÃO:
--   1. Execute no Supabase SQL Editor SOMENTE quando quiser zerar dados de teste.
--   2. Este script NÃO apaga arquivos dos buckets de Storage (o Supabase bloqueia
--      DELETE direto em storage.objects). Para limpar banco + Auth + Storage de
--      uma só vez, prefira rodar localmente:
--        node scripts/reset-test-data.mjs --confirm
-- ============================================================================

begin;

-- Trava de segurança: aborta se não existir nenhum superadmin cadastrado
do $$
declare
  v_superadmin_count integer;
begin
  select count(*) into v_superadmin_count
  from public.profiles
  where is_superadmin = true;

  if v_superadmin_count = 0 then
    raise exception 'ABORTADO: nenhum usuário com is_superadmin = true encontrado em public.profiles.';
  end if;
end $$;

-- 1. Remove todos os condomínios (cascateia todas as tabelas operacionais vinculadas:
--    blocks, units, unit_residents, unit_memberships, condominium_memberships,
--    invitations, notices, notice_reads, documents, tickets, ticket_messages,
--    common_areas, reservations, bills, financial_reports, financial_entries,
--    notifications, service_providers, work_orders, work_order_offers,
--    work_order_updates e work_order_quotes)
delete from public.condominiums;

-- 2. Remove organizações e logs de auditoria de teste
delete from public.organizations;
delete from public.audit_logs;

-- 3. Remove push_subscriptions de usuários que NÃO são superadmin
delete from public.push_subscriptions
where user_id not in (
  select id from public.profiles where is_superadmin = true
);

-- 4. Remove contas de teste em auth.users (cascateia public.profiles não-superadmin)
delete from auth.users
where id not in (
  select id from public.profiles where is_superadmin = true
);

-- 5. Segurança extra para eventuais perfis órfãos não-superadmin
delete from public.profiles
where is_superadmin = false;

commit;

-- Conferência final (deve exibir apenas os superadmins e os 3 planos)
select
  (select count(*) from public.profiles where is_superadmin = true) as superadmins_preservados,
  (select count(*) from auth.users) as total_auth_users,
  (select count(*) from public.plans) as planos_preservados,
  (select count(*) from public.condominiums) as condominios_restantes,
  (select count(*) from public.audit_logs) as audit_logs_restantes;
