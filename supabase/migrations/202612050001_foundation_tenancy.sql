-- ============================================================================
-- Migration 0001: Fundação Multi-Tenant, RBAC, Unidades, Convites e Auditoria
-- CondoFlow SaaS — PostgreSQL + Supabase RLS
-- ============================================================================

create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ----------------------------------------------------------------------------
-- Trigger genérico de updated_at
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Perfis de Usuário (espelho de auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  phone text,
  avatar_url text,
  is_superadmin boolean not null default false,
  terms_accepted_at timestamptz,
  terms_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- Impede auto-escalação de privilégio para is_superadmin por usuários da API (authenticated/anon)
create or replace function public.prevent_superadmin_self_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_superadmin is distinct from old.is_superadmin then
    if coalesce(current_setting('role', true), '') in ('authenticated', 'anon')
       or coalesce(auth.role(), '') in ('authenticated', 'anon') then
      raise exception 'Alteração de is_superadmin não permitida para este usuário';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_profiles_guard_superadmin
before update on public.profiles
for each row execute function public.prevent_superadmin_self_escalation();

-- Cria perfil automaticamente ao cadastrar usuário no Supabase Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    email,
    full_name,
    phone,
    terms_accepted_at,
    terms_version
  )
  values (
    new.id,
    new.email,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1)),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone', '')), ''),
    case
      when new.raw_user_meta_data ->> 'terms_accepted_at' is not null
      then (new.raw_user_meta_data ->> 'terms_accepted_at')::timestamptz
      else null
    end,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'terms_version', '')), '')
  )
  on conflict (id) do update
    set email = excluded.email,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Planos SaaS e Organizações (camada B2B preparada para Fase 2/3)
-- ----------------------------------------------------------------------------
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  max_units integer not null check (max_units > 0),
  max_storage_mb integer not null check (max_storage_mb > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.plans (code, name, max_units, max_storage_mb)
values
  ('starter', 'Starter (até 30 unidades)', 30, 1024),
  ('growth', 'Growth (até 100 unidades)', 100, 5120),
  ('pro', 'Pro (até 300 unidades)', 300, 15360)
on conflict (code) do nothing;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cnpj text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_organizations_updated_at
before update on public.organizations
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Condomínios e Vínculos de Papel (Multi-Tenant)
-- ----------------------------------------------------------------------------
create table if not exists public.condominiums (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete set null,
  plan_id uuid not null references public.plans(id),
  slug text not null unique,
  name text not null,
  cnpj text,
  address_json jsonb not null default '{}'::jsonb,
  join_code text not null unique,
  status text not null default 'trial' check (status in ('trial', 'active', 'suspended')),
  max_units_override integer check (max_units_override is null or max_units_override > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_condominiums_org on public.condominiums (organization_id);
create index if not exists idx_condominiums_status on public.condominiums (status);

create trigger trg_condominiums_updated_at
before update on public.condominiums
for each row execute function public.set_updated_at();

create table if not exists public.condominium_memberships (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('sindico', 'subsindico', 'zelador', 'morador')),
  status text not null default 'active' check (status in ('pending', 'active', 'rejected', 'revoked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (condominium_id, user_id, role)
);

create index if not exists idx_condo_memberships_condo_user
  on public.condominium_memberships (condominium_id, user_id, status);
create index if not exists idx_condo_memberships_user
  on public.condominium_memberships (user_id, status);

create trigger trg_condo_memberships_updated_at
before update on public.condominium_memberships
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Blocos (opcional), Unidades e Vínculos de Unidade
-- ----------------------------------------------------------------------------
create table if not exists public.blocks (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_blocks_condo_name
  on public.blocks (condominium_id, lower(trim(name)));

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  block_id uuid references public.blocks(id) on delete set null,
  identifier text not null,
  floor text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_units_condo on public.units (condominium_id, active);
create unique index if not exists uq_units_condo_block_identifier
  on public.units (
    condominium_id,
    coalesce(block_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(trim(identifier))
  );

create trigger trg_units_updated_at
before update on public.units
for each row execute function public.set_updated_at();

create table if not exists public.unit_memberships (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  relationship text not null check (relationship in ('proprietario', 'inquilino', 'dependente')),
  status text not null default 'pending' check (status in ('pending', 'active', 'rejected', 'revoked')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_unit_memberships_condo_status
  on public.unit_memberships (condominium_id, status);
create index if not exists idx_unit_memberships_user_unit
  on public.unit_memberships (user_id, unit_id, status);
create unique index if not exists uq_unit_memberships_active_pending
  on public.unit_memberships (unit_id, user_id)
  where (status in ('pending', 'active'));

create trigger trg_unit_memberships_updated_at
before update on public.unit_memberships
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Convites e Logs de Auditoria
-- ----------------------------------------------------------------------------
create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  unit_id uuid references public.units(id) on delete set null,
  email text not null,
  role text not null check (role in ('sindico', 'subsindico', 'zelador', 'morador')),
  relationship text check (relationship is null or relationship in ('proprietario', 'inquilino', 'dependente')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_invitations_condo on public.invitations (condominium_id, accepted_at);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid references public.condominiums(id) on delete set null,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_condo_created
  on public.audit_logs (condominium_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 6. Funções Auxiliares de Autorização (SECURITY DEFINER sem recursão RLS)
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
    where p.id = auth.uid()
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
      and cm.user_id = auth.uid()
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
      and cm.user_id = auth.uid()
      and cm.status = 'active'
  );
$$;

create or replace function public.is_condo_writable(p_condo_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.condominiums c
    where c.id = p_condo_id
      and c.status in ('trial', 'active')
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
      and um.user_id = auth.uid()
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
      and um.user_id = auth.uid()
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
    where admin_cm.user_id = auth.uid()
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

create or replace function public.get_condo_max_units(p_condo_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(c.max_units_override, p.max_units)
  from public.condominiums c
  join public.plans p on p.id = c.plan_id
  where c.id = p_condo_id;
$$;

-- ----------------------------------------------------------------------------
-- 7. Ativação de Row Level Security (RLS) e Políticas Fundacionais
-- ----------------------------------------------------------------------------

-- profiles
alter table public.profiles enable row level security;

create policy "profiles_select_self_or_condo_staff_or_superadmin"
on public.profiles for select
using (
  id = auth.uid()
  or public.is_superadmin()
  or public.can_admin_view_profile(id)
);

create policy "profiles_update_self_or_superadmin"
on public.profiles for update
using (id = auth.uid() or public.is_superadmin())
with check (id = auth.uid() or public.is_superadmin());

-- plans
alter table public.plans enable row level security;

create policy "plans_select_authenticated"
on public.plans for select
using (auth.uid() is not null);

create policy "plans_write_superadmin"
on public.plans for all
using (public.is_superadmin())
with check (public.is_superadmin());

-- organizations
alter table public.organizations enable row level security;

create policy "organizations_superadmin_all"
on public.organizations for all
using (public.is_superadmin())
with check (public.is_superadmin());

-- condominiums
alter table public.condominiums enable row level security;

create policy "condominiums_select_member_or_superadmin"
on public.condominiums for select
using (
  public.is_superadmin()
  or public.is_condo_member(id)
  or exists (
    select 1
    from public.unit_memberships um
    where um.condominium_id = id
      and um.user_id = auth.uid()
      and um.status = 'pending'
  )
);

create policy "condominiums_insert_superadmin"
on public.condominiums for insert
with check (public.is_superadmin());

create policy "condominiums_update_superadmin_or_sindico"
on public.condominiums for update
using (
  public.is_superadmin()
  or (
    public.is_condo_writable(id)
    and public.has_condo_role(id, array['sindico'])
  )
)
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(id)
    and public.has_condo_role(id, array['sindico'])
  )
);

create policy "condominiums_delete_superadmin"
on public.condominiums for delete
using (public.is_superadmin());

-- condominium_memberships
alter table public.condominium_memberships enable row level security;

create policy "condo_memberships_select"
on public.condominium_memberships for select
using (
  public.is_superadmin()
  or user_id = auth.uid()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
);

create policy "condo_memberships_insert_admin"
on public.condominium_memberships for insert
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

create policy "condo_memberships_update_admin"
on public.condominium_memberships for update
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

create policy "condo_memberships_delete_superadmin"
on public.condominium_memberships for delete
using (public.is_superadmin());

-- blocks
alter table public.blocks enable row level security;

create policy "blocks_select_member"
on public.blocks for select
using (
  public.is_superadmin()
  or public.is_condo_member(condominium_id)
);

create policy "blocks_write_sindico"
on public.blocks for all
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

-- units
alter table public.units enable row level security;

create policy "units_select_member_or_own_unit"
on public.units for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  or exists (
    select 1
    from public.unit_memberships um
    where um.unit_id = id
      and um.user_id = auth.uid()
      and um.status in ('pending', 'active')
  )
);

create policy "units_write_sindico"
on public.units for all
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

-- unit_memberships
alter table public.unit_memberships enable row level security;

create policy "unit_memberships_select"
on public.unit_memberships for select
using (
  public.is_superadmin()
  or user_id = auth.uid()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
);

create policy "unit_memberships_insert_request_or_admin"
on public.unit_memberships for insert
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and (
      public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
      or (user_id = auth.uid() and status = 'pending')
    )
  )
);

create policy "unit_memberships_update_admin"
on public.unit_memberships for update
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

create policy "unit_memberships_delete_superadmin"
on public.unit_memberships for delete
using (public.is_superadmin());

-- invitations
alter table public.invitations enable row level security;

create policy "invitations_select_admin"
on public.invitations for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
);

create policy "invitations_insert_admin"
on public.invitations for insert
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

create policy "invitations_update_admin"
on public.invitations for update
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

-- audit_logs (append-only)
alter table public.audit_logs enable row level security;

create policy "audit_logs_select_admin"
on public.audit_logs for select
using (
  public.is_superadmin()
  or (
    condominium_id is not null
    and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

create policy "audit_logs_insert_authenticated"
on public.audit_logs for insert
with check (
  auth.uid() is not null
  and (actor_id is null or actor_id = auth.uid())
  and (
    public.is_superadmin()
    or (condominium_id is not null and public.is_condo_member(condominium_id))
  )
);
