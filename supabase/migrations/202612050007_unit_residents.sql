-- ============================================================================
-- Migration 0007: Múltiplos moradores por unidade + flag de responsável
-- Regra de negócio:
--   - Quando units.occupancy_status = 'owner_occupied', o próprio proprietário
--     é o responsável da unidade (demais moradores em unit_residents têm is_responsible = false).
--   - Quando units.occupancy_status = 'rented', exatamente 1 morador de
--     unit_residents é marcado com is_responsible = true.
-- ============================================================================

create table if not exists public.unit_residents (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  relationship text not null default 'morador'
    check (relationship in ('inquilino', 'familiar', 'dependente', 'morador')),
  is_responsible boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_unit_residents_condo_unit
  on public.unit_residents (condominium_id, unit_id);

-- Garante no nível do banco que no máximo 1 morador da tabela seja responsável por unidade
create unique index if not exists uq_unit_residents_single_responsible
  on public.unit_residents (unit_id)
  where (is_responsible = true);

create trigger trg_unit_residents_updated_at
before update on public.unit_residents
for each row execute function public.set_updated_at();

-- Migra eventuais moradores cadastrados anteriormente em units.resident_name
insert into public.unit_residents (
  condominium_id,
  unit_id,
  full_name,
  email,
  phone,
  relationship,
  is_responsible
)
select
  u.condominium_id,
  u.id,
  trim(u.resident_name),
  u.resident_email,
  u.resident_phone,
  'inquilino',
  (u.occupancy_status = 'rented')
from public.units u
where u.resident_name is not null
  and trim(u.resident_name) <> ''
  and not exists (
    select 1 from public.unit_residents ur where ur.unit_id = u.id
  );

-- RLS (Row Level Security)
alter table public.unit_residents enable row level security;

create policy "unit_residents_select_scoped"
on public.unit_residents for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  or public.is_unit_holder(unit_id)
);

create policy "unit_residents_write_sindico"
on public.unit_residents for all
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

-- Reforça grants explícitos para PostgREST
grant all privileges on public.unit_residents to service_role;
grant select, insert, update, delete on public.unit_residents to authenticated;
