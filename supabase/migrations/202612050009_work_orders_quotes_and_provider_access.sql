-- ============================================================================
-- Migration 0009: Orçamentos de OS (Regra dos 3 Orçamentos ou Dispensa),
-- Acesso do Prestador por Código + Senha (hash + bloqueio anti-força-bruta)
-- e Finalização com Fotos Antes/Depois + Relato Técnico
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Novas colunas em public.work_orders
-- ----------------------------------------------------------------------------
alter table public.work_orders
  add column if not exists quote_waiver_reason text,
  add column if not exists provider_access_enabled boolean not null default false,
  add column if not exists provider_access_pin_hash text,
  add column if not exists provider_access_salt text,
  add column if not exists provider_access_failed_attempts integer not null default 0,
  add column if not exists provider_access_locked_until timestamptz,
  add column if not exists provider_completion_notes text,
  add column if not exists provider_recorded_at timestamptz,
  add column if not exists provider_completed_by_name text;

create index if not exists idx_work_orders_code_lookup
  on public.work_orders (upper(code));

-- ----------------------------------------------------------------------------
-- 2. Orçamentos anexados à Ordem de Serviço (RF1)
-- ----------------------------------------------------------------------------
create table if not exists public.work_order_quotes (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  supplier_name text not null,
  amount_cents integer check (amount_cents is null or amount_cents >= 0),
  file_path text not null,
  file_name text not null,
  file_size integer not null check (file_size > 0),
  is_selected boolean not null default false,
  notes text,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_work_order_quotes_condo_wo
  on public.work_order_quotes (condominium_id, work_order_id, created_at desc);

-- Garante no máximo 1 orçamento marcado como vencedor por OS
create unique index if not exists uq_work_order_quotes_single_selected
  on public.work_order_quotes (work_order_id)
  where (is_selected = true);

-- ----------------------------------------------------------------------------
-- 3. RLS estrito em public.work_order_quotes (somente Síndico/Subsíndico/Superadmin)
-- Moradores e Zelador NÃO visualizam valores de orçamentos comerciais.
-- ----------------------------------------------------------------------------
alter table public.work_order_quotes enable row level security;

create policy "work_order_quotes_select_sindico"
on public.work_order_quotes for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
);

create policy "work_order_quotes_write_sindico"
on public.work_order_quotes for all
using (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
)
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

-- ----------------------------------------------------------------------------
-- 4. Grants explícitos para PostgREST
-- ----------------------------------------------------------------------------
grant all privileges on public.work_order_quotes to service_role;
grant select, insert, update, delete on public.work_order_quotes to authenticated;
