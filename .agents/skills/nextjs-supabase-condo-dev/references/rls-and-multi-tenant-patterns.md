# Padrões de Multi-Tenancy, RLS e Integridade (Supabase + PostgreSQL)

## 1. Funções Auxiliares de Autorização

Crie estas funções na migration fundacional com `SECURITY DEFINER` e `SET search_path = public` para evitar recursão de RLS e garantir performance:

```sql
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
```

## 2. Trava de Condomínio Ativo para Escrita

Inclua checagem para impedir mutações de moradores/síndicos quando o condomínio estiver suspenso:

```sql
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
```

## 3. Exemplo de Política RLS por Unidade (`bills`)

```sql
alter table public.bills enable row level security;

create policy "bills_select_sindico_or_unit_member"
on public.bills
for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  or public.is_unit_member(unit_id)
);

create policy "bills_write_sindico_only"
on public.bills
for all
using (
  public.is_condo_writable(condominium_id)
  and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
)
with check (
  public.is_condo_writable(condominium_id)
  and public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
);
```

## 4. Prevenção de Conflito de Reservas (Double Booking)

```sql
create extension if not exists btree_gist;

alter table public.reservations
add column if not exists slot_range tsrange
  generated always as (
    tsrange(
      (reservation_date + start_time),
      (reservation_date + end_time),
      '[)'
    )
  ) stored;

alter table public.reservations
add constraint reservations_no_overlap
exclude using gist (
  common_area_id with =,
  slot_range with &&
)
where (status in ('pending', 'approved'));
```

## 5. Views Anonimizadas (LGPD)

Para dados que moradores podem visualizar sem saber *quem* solicitou:

- **`public_reservation_slots`**: retorna apenas `condominium_id`, `common_area_id`, `reservation_date`, `start_time`, `end_time`, `status` (sem `unit_id`, `requested_by`, `inspection_notes`).
- **`public_maintenance_board`**: retorna apenas `id`, `condominium_id`, `title`, `public_summary`, `category`, `location`, `status`, `updated_at` onde `is_public_maintenance = true` (sem `unit_id`, `created_by`, `description` privada).

## 6. Preparação B2B (`organizations`)

- Mantenha `condominiums.organization_id uuid references public.organizations(id) null`.
- Evite acoplar a UI diretamente a `organization_id` no MVP, mas nunca assuma que 1 usuário só pertence a 1 condomínio.
