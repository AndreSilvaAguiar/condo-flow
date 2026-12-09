-- ============================================================================
-- Migration 0010: Índices Compostos de Performance e Otimização InitPlan RLS
-- CondoFlow SaaS — PostgreSQL + Supabase RLS (Performance Fase 2)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Índices Compostos e Parciais para Consultas Quentes
-- ----------------------------------------------------------------------------

-- Tenancy & Memberships
create index if not exists idx_unit_memberships_condo_user_status
  on public.unit_memberships (condominium_id, user_id, status);

create index if not exists idx_unit_memberships_user_status
  on public.unit_memberships (user_id, status);

create index if not exists idx_condo_memberships_user_status_condo
  on public.condominium_memberships (user_id, status, condominium_id);

-- Work Orders (Ordens de Serviço), Updates e Orçamentos
create index if not exists idx_work_orders_condo_created
  on public.work_orders (condominium_id, created_at desc);

create index if not exists idx_work_orders_condo_ticket
  on public.work_orders (condominium_id, ticket_id)
  where (ticket_id is not null);

create index if not exists idx_work_orders_condo_public_updated
  on public.work_orders (condominium_id, updated_at desc)
  where (is_public_to_residents = true and status <> 'canceled');

create index if not exists idx_work_order_updates_wo
  on public.work_order_updates (work_order_id, created_at desc);

create index if not exists idx_work_order_updates_condo_created
  on public.work_order_updates (condominium_id, created_at desc);

create index if not exists idx_work_order_quotes_wo_created
  on public.work_order_quotes (work_order_id, created_at desc);

create index if not exists idx_work_order_quotes_condo_created
  on public.work_order_quotes (condominium_id, created_at desc);

-- Tickets (Ocorrências) e Mensagens
create index if not exists idx_tickets_condo_created
  on public.tickets (condominium_id, created_at desc);

create index if not exists idx_tickets_condo_public_updated
  on public.tickets (condominium_id, updated_at desc)
  where (is_public_maintenance = true);

create index if not exists idx_ticket_messages_ticket
  on public.ticket_messages (ticket_id, created_at asc);

create index if not exists idx_ticket_messages_condo_created
  on public.ticket_messages (condominium_id, created_at asc);

-- Documentos, Prestadores e Avisos
create index if not exists idx_documents_condo_created
  on public.documents (condominium_id, created_at desc);

create index if not exists idx_service_providers_condo_name
  on public.service_providers (condominium_id, company_name asc);

create index if not exists idx_notices_condo_created
  on public.notices (condominium_id, created_at desc);

create index if not exists idx_notice_reads_notice_user
  on public.notice_reads (notice_id, user_id);

-- ----------------------------------------------------------------------------
-- 2. Otimização de Funções Auxiliares de RLS com (select auth.uid())
-- Permite que o planejador do PostgreSQL use InitPlan (cache por query)
-- em vez de reavaliar auth.uid() linha a linha. Semântica de segurança idêntica.
-- ----------------------------------------------------------------------------

create or replace function public.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.is_superadmin = true
  );
$$;

create or replace function public.has_condo_role(p_condo_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.condominium_memberships cm
    where cm.condominium_id = p_condo_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
      and cm.role = any(p_roles)
  );
$$;

create or replace function public.is_condo_member(p_condo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.condominium_memberships cm
    where cm.condominium_id = p_condo_id
      and cm.user_id = (select auth.uid())
      and cm.status = 'active'
  );
$$;

create or replace function public.is_unit_member(p_unit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.unit_memberships um
    where um.unit_id = p_unit_id
      and um.user_id = (select auth.uid())
      and um.status = 'active'
  );
$$;

-- Apenas proprietario ou inquilino ativo da unidade (exclui dependente)
create or replace function public.is_unit_holder(p_unit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.unit_memberships um
    where um.unit_id = p_unit_id
      and um.user_id = (select auth.uid())
      and um.status = 'active'
      and um.relationship in ('proprietario', 'inquilino')
  );
$$;

create or replace function public.can_admin_view_profile(p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.condominium_memberships admin_cm
    where admin_cm.user_id = (select auth.uid())
      and admin_cm.status = 'active'
      and admin_cm.role in ('sindico', 'subsindico', 'zelador')
      and (
        exists (
          select 1
          from public.condominium_memberships target_cm
          where target_cm.condominium_id = admin_cm.condominium_id
            and target_cm.user_id = p_target_user_id
        )
        or exists (
          select 1
          from public.unit_memberships target_um
          where target_um.condominium_id = admin_cm.condominium_id
            and target_um.user_id = p_target_user_id
        )
      )
  );
$$;
