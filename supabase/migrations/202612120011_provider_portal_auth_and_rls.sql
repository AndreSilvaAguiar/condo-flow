-- ============================================================================
-- Migration 0011: Portal do Prestador — Autenticação, Convites, Vínculo de
-- Orçamentos por Prestador e Políticas RLS Aditivas de Isolamento Estrito
-- CondoFlow SaaS — PostgreSQL + Supabase RLS
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Índices em public.service_providers para vínculo único e busca por e-mail
-- ----------------------------------------------------------------------------
create unique index if not exists uq_service_providers_condo_user
  on public.service_providers (condominium_id, user_id)
  where (user_id is not null);

create index if not exists idx_service_providers_lower_email
  on public.service_providers (lower(trim(email)))
  where (email is not null and active = true);

-- ----------------------------------------------------------------------------
-- 2. Vínculo de prestador em public.work_order_quotes (1 orçamento por prestador/OS)
-- ----------------------------------------------------------------------------
alter table public.work_order_quotes
  add column if not exists provider_id uuid references public.service_providers(id) on delete set null;

create unique index if not exists uq_work_order_quotes_wo_provider
  on public.work_order_quotes (work_order_id, provider_id)
  where (provider_id is not null);

create index if not exists idx_work_order_quotes_provider
  on public.work_order_quotes (provider_id)
  where (provider_id is not null);

-- ----------------------------------------------------------------------------
-- 3. Convites de Acesso ao Portal do Prestador (public.provider_invitations)
-- ----------------------------------------------------------------------------
create table if not exists public.provider_invitations (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  provider_id uuid not null references public.service_providers(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_provider_invitations_condo_provider
  on public.provider_invitations (condominium_id, provider_id, accepted_at);

alter table public.provider_invitations enable row level security;

create policy "provider_invitations_select_admin"
on public.provider_invitations for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
);

create policy "provider_invitations_insert_admin"
on public.provider_invitations for insert
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

create policy "provider_invitations_update_admin"
on public.provider_invitations for update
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

create policy "provider_invitations_delete_admin"
on public.provider_invitations for delete
using (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

-- ----------------------------------------------------------------------------
-- 4. Funções Auxiliares SECURITY DEFINER (InitPlan via (select auth.uid()))
-- ----------------------------------------------------------------------------
create or replace function public.is_active_provider_in_condo(p_condo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.service_providers sp
    where sp.condominium_id = p_condo_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
  );
$$;

create or replace function public.can_provider_view_work_order(p_wo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.work_orders wo
    join public.service_providers sp
      on sp.condominium_id = wo.condominium_id
     and sp.user_id = (select auth.uid())
     and sp.active = true
    where wo.id = p_wo_id
      and (
        wo.assigned_provider_id = sp.id
        or (
          wo.status = 'open'
          and wo.assigned_provider_id is null
          and wo.category = sp.specialty
        )
        or exists (
          select 1
          from public.work_order_quotes q
          where q.work_order_id = wo.id
            and q.provider_id = sp.id
        )
      )
  );
$$;

create or replace function public.is_work_order_assigned_provider(p_wo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.work_orders wo
    join public.service_providers sp
      on sp.id = wo.assigned_provider_id
     and sp.condominium_id = wo.condominium_id
    where wo.id = p_wo_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
  );
$$;

-- ----------------------------------------------------------------------------
-- 5. Políticas RLS Aditivas para Prestadores Autenticados
-- (Nenhuma política existente é alterada ou enfraquecida)
-- ----------------------------------------------------------------------------

-- condominiums: prestador ativo vê apenas os condomínios aos quais está vinculado
create policy "condominiums_select_provider"
on public.condominiums for select
using (
  public.is_active_provider_in_condo(id)
);

-- service_providers: prestador vê apenas seu próprio cadastro ativo
create policy "service_providers_select_own"
on public.service_providers for select
using (
  user_id = (select auth.uid())
  and active = true
);

-- work_orders: prestador vê OS atribuídas, abertas da sua especialidade ou com orçamento próprio
create policy "work_orders_select_provider"
on public.work_orders for select
using (
  public.can_provider_view_work_order(id)
);

-- work_orders: prestador atribuído pode atualizar execução e finalizar (transição para completed)
create policy "work_orders_update_assigned_provider"
on public.work_orders for update
using (
  public.is_condo_writable(condominium_id)
  and public.is_work_order_assigned_provider(id)
  and status not in ('completed', 'canceled')
)
with check (
  public.is_condo_writable(condominium_id)
  and public.is_work_order_assigned_provider(id)
  and exists (
    select 1
    from public.service_providers sp
    where sp.id = work_orders.assigned_provider_id
      and sp.condominium_id = work_orders.condominium_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
  )
  and status <> 'canceled'
);

-- work_order_quotes: prestador vê EXCLUSIVAMENTE seus próprios orçamentos (nunca de concorrentes)
create policy "work_order_quotes_select_own_provider"
on public.work_order_quotes for select
using (
  provider_id is not null
  and exists (
    select 1
    from public.service_providers sp
    where sp.id = work_order_quotes.provider_id
      and sp.condominium_id = work_order_quotes.condominium_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
  )
);

create policy "work_order_quotes_insert_provider"
on public.work_order_quotes for insert
with check (
  uploaded_by = (select auth.uid())
  and is_selected = false
  and public.is_condo_writable(condominium_id)
  and provider_id is not null
  and exists (
    select 1
    from public.service_providers sp
    join public.work_orders wo
      on wo.id = work_order_quotes.work_order_id
     and wo.condominium_id = work_order_quotes.condominium_id
    where sp.id = work_order_quotes.provider_id
      and sp.condominium_id = work_order_quotes.condominium_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
      and wo.status = 'open'
      and (
        wo.assigned_provider_id = sp.id
        or (
          wo.assigned_provider_id is null
          and wo.category = sp.specialty
        )
      )
  )
);

create policy "work_order_quotes_update_own_provider"
on public.work_order_quotes for update
using (
  public.is_condo_writable(condominium_id)
  and is_selected = false
  and provider_id is not null
  and exists (
    select 1
    from public.service_providers sp
    join public.work_orders wo
      on wo.id = work_order_quotes.work_order_id
     and wo.condominium_id = work_order_quotes.condominium_id
    where sp.id = work_order_quotes.provider_id
      and sp.condominium_id = work_order_quotes.condominium_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
      and wo.status = 'open'
  )
)
with check (
  public.is_condo_writable(condominium_id)
  and is_selected = false
  and provider_id is not null
  and exists (
    select 1
    from public.service_providers sp
    join public.work_orders wo
      on wo.id = work_order_quotes.work_order_id
     and wo.condominium_id = work_order_quotes.condominium_id
    where sp.id = work_order_quotes.provider_id
      and sp.condominium_id = work_order_quotes.condominium_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
      and wo.status = 'open'
  )
);

create policy "work_order_quotes_delete_own_provider"
on public.work_order_quotes for delete
using (
  public.is_condo_writable(condominium_id)
  and is_selected = false
  and provider_id is not null
  and exists (
    select 1
    from public.service_providers sp
    join public.work_orders wo
      on wo.id = work_order_quotes.work_order_id
     and wo.condominium_id = work_order_quotes.condominium_id
    where sp.id = work_order_quotes.provider_id
      and sp.condominium_id = work_order_quotes.condominium_id
      and sp.user_id = (select auth.uid())
      and sp.active = true
      and wo.status = 'open'
  )
);

-- work_order_updates: somente prestador atribuído à OS lê e insere atualizações
create policy "work_order_updates_select_assigned_provider"
on public.work_order_updates for select
using (
  public.is_work_order_assigned_provider(work_order_id)
);

create policy "work_order_updates_insert_assigned_provider"
on public.work_order_updates for insert
with check (
  author_id = (select auth.uid())
  and public.is_condo_writable(condominium_id)
  and public.is_active_provider_in_condo(condominium_id)
  and public.is_work_order_assigned_provider(work_order_id)
);

-- storage.objects: leitura, upload e exclusão apenas dos próprios arquivos em condo-work-orders
-- (necessário para .remove() no Supabase Storage e rollback de uploads; arquivos de terceiros continuam inacessíveis)
create policy "storage_work_orders_select_provider_own"
on storage.objects for select
using (
  bucket_id = 'condo-work-orders'
  and owner = (select auth.uid())
  and public.is_active_provider_in_condo(public.storage_path_condo_id(name))
);

create policy "storage_work_orders_insert_provider"
on storage.objects for insert
with check (
  bucket_id = 'condo-work-orders'
  and public.is_condo_writable(public.storage_path_condo_id(name))
  and public.is_active_provider_in_condo(public.storage_path_condo_id(name))
);

create policy "storage_work_orders_delete_provider_own"
on storage.objects for delete
using (
  bucket_id = 'condo-work-orders'
  and owner = (select auth.uid())
  and public.is_condo_writable(public.storage_path_condo_id(name))
  and public.is_active_provider_in_condo(public.storage_path_condo_id(name))
);

-- ----------------------------------------------------------------------------
-- 6. Grants Explícitos para PostgREST e Funções Auxiliares
-- ----------------------------------------------------------------------------
grant all privileges on public.provider_invitations to service_role;
grant select, insert, update, delete on public.provider_invitations to authenticated;

grant execute on function public.is_active_provider_in_condo(uuid) to authenticated, service_role;
grant execute on function public.can_provider_view_work_order(uuid) to authenticated, service_role;
grant execute on function public.is_work_order_assigned_provider(uuid) to authenticated, service_role;
