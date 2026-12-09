-- ============================================================================
-- Migration 0008: Ordens de Serviço, Prestadores, Ofertas (Aceite/Recusa),
-- Timeline de Andamento, RPC Anonimizada e Bucket Privado condo-work-orders
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Prestadores de Serviço (por condomínio; user_id opcional p/ Portal futuro)
-- ----------------------------------------------------------------------------
create table if not exists public.service_providers (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  company_name text not null,
  contact_name text,
  specialty text not null default 'predial'
    check (specialty in (
      'eletrica', 'hidraulica', 'elevador', 'limpeza',
      'jardinagem', 'pintura', 'seguranca', 'predial', 'outros'
    )),
  phone text,
  email text,
  document_number text,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_service_providers_condo_specialty
  on public.service_providers (condominium_id, specialty, active);
create index if not exists idx_service_providers_user
  on public.service_providers (user_id)
  where (user_id is not null);

create trigger trg_service_providers_updated_at
before update on public.service_providers
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Ordens de Serviço (OS)
-- ----------------------------------------------------------------------------
create table if not exists public.work_orders (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  code text not null,
  title text not null,
  description text not null,
  category text not null default 'predial'
    check (category in (
      'eletrica', 'hidraulica', 'elevador', 'limpeza',
      'jardinagem', 'pintura', 'seguranca', 'predial', 'outros'
    )),
  location text,
  priority text not null default 'medium'
    check (priority in ('low', 'medium', 'high', 'urgent')),
  dispatch_mode text not null default 'directed'
    check (dispatch_mode in ('directed', 'open_pool')),
  assigned_provider_id uuid references public.service_providers(id) on delete set null,
  ticket_id uuid references public.tickets(id) on delete set null,
  status text not null default 'open'
    check (status in (
      'open', 'offered', 'accepted', 'declined',
      'scheduled', 'in_progress', 'completed', 'canceled'
    )),
  scheduled_for timestamptz,
  due_date date,
  started_at timestamptz,
  completed_at timestamptz,
  estimated_cost_cents integer check (estimated_cost_cents is null or estimated_cost_cents >= 0),
  final_cost_cents integer check (final_cost_cents is null or final_cost_cents >= 0),
  before_photo_paths jsonb not null default '[]'::jsonb,
  after_photo_paths jsonb not null default '[]'::jsonb,
  is_public_to_residents boolean not null default false,
  public_summary text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (condominium_id, code)
);

create index if not exists idx_work_orders_condo_status
  on public.work_orders (condominium_id, status, priority, created_at desc);
create index if not exists idx_work_orders_provider
  on public.work_orders (assigned_provider_id)
  where (assigned_provider_id is not null);

create trigger trg_work_orders_updated_at
before update on public.work_orders
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Ofertas / Disponibilização da OS para Prestadores (Aceite / Recusa)
-- ----------------------------------------------------------------------------
create table if not exists public.work_order_offers (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  provider_id uuid not null references public.service_providers(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'expired')),
  proposed_cost_cents integer check (proposed_cost_cents is null or proposed_cost_cents >= 0),
  proposed_date date,
  provider_notes text,
  responded_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (work_order_id, provider_id)
);

create index if not exists idx_work_order_offers_condo_wo
  on public.work_order_offers (condominium_id, work_order_id, status);

-- Garante no banco que no máximo 1 prestador aceite a mesma OS
create unique index if not exists uq_work_order_offers_single_accepted
  on public.work_order_offers (work_order_id)
  where (status = 'accepted');

create trigger trg_work_order_offers_updated_at
before update on public.work_order_offers
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Timeline de Atualizações da OS
-- ----------------------------------------------------------------------------
create table if not exists public.work_order_updates (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  previous_status text,
  new_status text,
  note text not null,
  attachment_paths jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_work_order_updates_wo
  on public.work_order_updates (work_order_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ----------------------------------------------------------------------------

-- service_providers
alter table public.service_providers enable row level security;

create policy "service_providers_select_staff"
on public.service_providers for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
);

create policy "service_providers_write_sindico"
on public.service_providers for all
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

-- work_orders
alter table public.work_orders enable row level security;

create policy "work_orders_select_staff"
on public.work_orders for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
);

create policy "work_orders_insert_staff"
on public.work_orders for insert
with check (
  created_by = auth.uid()
  and (
    public.is_superadmin()
    or (
      public.is_condo_writable(condominium_id)
      and public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
    )
  )
);

create policy "work_orders_update_staff"
on public.work_orders for update
using (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  )
)
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  )
);

create policy "work_orders_delete_sindico"
on public.work_orders for delete
using (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

-- work_order_offers
alter table public.work_order_offers enable row level security;

create policy "work_order_offers_select_staff"
on public.work_order_offers for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
);

create policy "work_order_offers_write_sindico"
on public.work_order_offers for all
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

-- work_order_updates
alter table public.work_order_updates enable row level security;

create policy "work_order_updates_select_staff"
on public.work_order_updates for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
);

create policy "work_order_updates_insert_staff"
on public.work_order_updates for insert
with check (
  author_id = auth.uid()
  and (
    public.is_superadmin()
    or (
      public.is_condo_writable(condominium_id)
      and public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
    )
  )
);

-- ----------------------------------------------------------------------------
-- 6. RPC Anonimizada de Transparência para Moradores (ZERO custos/prestador)
-- ----------------------------------------------------------------------------
create or replace function public.get_public_work_orders(p_condo_id uuid)
returns table (
  id uuid,
  code text,
  title text,
  public_summary text,
  category text,
  location text,
  status text,
  scheduled_for timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    wo.id,
    wo.code,
    wo.title,
    coalesce(nullif(trim(wo.public_summary), ''), wo.title) as public_summary,
    wo.category,
    wo.location,
    wo.status,
    wo.scheduled_for,
    wo.updated_at
  from public.work_orders wo
  where wo.condominium_id = p_condo_id
    and wo.is_public_to_residents = true
    and wo.status <> 'canceled'
    and (public.is_superadmin() or public.is_condo_member(p_condo_id))
  order by wo.updated_at desc;
$$;

-- ----------------------------------------------------------------------------
-- 7. Bucket Privado condo-work-orders + Políticas de Storage
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'condo-work-orders',
  'condo-work-orders',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do nothing;

create policy "storage_work_orders_select_staff"
on storage.objects for select
using (
  bucket_id = 'condo-work-orders'
  and (
    public.is_superadmin()
    or public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico', 'zelador'])
  )
);

create policy "storage_work_orders_insert_staff"
on storage.objects for insert
with check (
  bucket_id = 'condo-work-orders'
  and public.is_condo_writable(public.storage_path_condo_id(name))
  and public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico', 'zelador'])
);

create policy "storage_work_orders_delete_sindico"
on storage.objects for delete
using (
  bucket_id = 'condo-work-orders'
  and public.is_condo_writable(public.storage_path_condo_id(name))
  and public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico'])
);

-- ----------------------------------------------------------------------------
-- 8. Grants Explícitos para PostgREST
-- ----------------------------------------------------------------------------
grant all privileges on public.service_providers, public.work_orders, public.work_order_offers, public.work_order_updates to service_role;
grant select, insert, update, delete on public.service_providers, public.work_orders, public.work_order_offers, public.work_order_updates to authenticated;
grant execute on function public.get_public_work_orders(uuid) to authenticated, service_role;
