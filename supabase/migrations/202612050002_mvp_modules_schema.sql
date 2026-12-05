-- ============================================================================
-- Migration 0002: Módulos do MVP (Comunicação, Ocorrências, Reservas,
-- Financeiro Básico, Notificações) + RLS + Views Anonimizadas (LGPD)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Comunicação e Documentos
-- ----------------------------------------------------------------------------
create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  title text not null,
  body text not null,
  category text not null default 'geral' check (category in ('geral', 'manutencao', 'financeiro', 'urgente')),
  is_pinned boolean not null default false,
  require_read_confirmation boolean not null default false,
  attachment_paths jsonb not null default '[]'::jsonb,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notices_condo_published
  on public.notices (condominium_id, is_pinned desc, published_at desc);

create trigger trg_notices_updated_at
before update on public.notices
for each row execute function public.set_updated_at();

create table if not exists public.notice_reads (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  notice_id uuid not null references public.notices(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  unit_id uuid references public.units(id) on delete set null,
  read_at timestamptz not null default now(),
  unique (notice_id, user_id)
);

create index if not exists idx_notice_reads_condo_notice
  on public.notice_reads (condominium_id, notice_id);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  category text not null check (category in ('regimento_interno', 'convencao', 'atas', 'contratos', 'outros')),
  title text not null,
  description text,
  version_label text not null default '1.0',
  file_path text not null,
  mime_type text not null,
  file_size integer not null check (file_size > 0),
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_documents_condo_category
  on public.documents (condominium_id, category, created_at desc);

-- ----------------------------------------------------------------------------
-- 2. Ocorrências e Manutenção
-- ----------------------------------------------------------------------------
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete restrict,
  assigned_to uuid references public.profiles(id) on delete set null,
  title text not null,
  description text not null,
  category text not null check (category in ('manutencao', 'barulho', 'limpeza', 'seguranca', 'financeiro', 'outros')),
  location text,
  attachment_paths jsonb not null default '[]'::jsonb,
  status text not null default 'open' check (status in ('open', 'in_progress', 'waiting_resident', 'resolved', 'closed', 'canceled')),
  is_public_maintenance boolean not null default false,
  public_summary text,
  first_response_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tickets_condo_status
  on public.tickets (condominium_id, status, created_at desc);
create index if not exists idx_tickets_unit
  on public.tickets (unit_id, created_at desc);

create trigger trg_tickets_updated_at
before update on public.tickets
for each row execute function public.set_updated_at();

create table if not exists public.ticket_messages (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete restrict,
  message text not null,
  attachment_paths jsonb not null default '[]'::jsonb,
  is_internal_note boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_ticket_messages_ticket
  on public.ticket_messages (ticket_id, created_at asc);

-- ----------------------------------------------------------------------------
-- 3. Reserva de Áreas Comuns (com prevenção de double booking no Postgres)
-- ----------------------------------------------------------------------------
create table if not exists public.common_areas (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  name text not null,
  description text,
  capacity integer check (capacity is null or capacity > 0),
  photo_paths jsonb not null default '[]'::jsonb,
  min_advance_days integer not null default 1 check (min_advance_days >= 0),
  max_advance_days integer not null default 60 check (max_advance_days >= min_advance_days),
  max_reservations_per_unit_month integer not null default 2 check (max_reservations_per_unit_month > 0),
  cancel_deadline_hours integer not null default 24 check (cancel_deadline_hours >= 0),
  approval_mode text not null default 'automatic' check (approval_mode in ('automatic', 'manual')),
  terms_text text not null default '',
  terms_version text not null default '1.0',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_common_areas_condo
  on public.common_areas (condominium_id, active);

create trigger trg_common_areas_updated_at
before update on public.common_areas
for each row execute function public.set_updated_at();

create table if not exists public.reservations (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  common_area_id uuid not null references public.common_areas(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  requested_by uuid not null references public.profiles(id) on delete restrict,
  reservation_date date not null,
  start_time time not null,
  end_time time not null,
  slot_range tsrange generated always as (
    tsrange((reservation_date + start_time), (reservation_date + end_time), '[)')
  ) stored,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'canceled')),
  terms_accepted_at timestamptz not null default now(),
  terms_version text not null,
  decision_by uuid references public.profiles(id) on delete set null,
  decision_reason text,
  inspection_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);

alter table public.reservations
  drop constraint if exists reservations_no_overlap;

alter table public.reservations
  add constraint reservations_no_overlap
  exclude using gist (
    common_area_id with =,
    slot_range with &&
  )
  where (status in ('pending', 'approved'));

create index if not exists idx_reservations_condo_date
  on public.reservations (condominium_id, reservation_date);
create index if not exists idx_reservations_unit
  on public.reservations (unit_id, reservation_date desc);

create trigger trg_reservations_updated_at
before update on public.reservations
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Financeiro Básico (Boletos e Prestação de Contas)
-- ----------------------------------------------------------------------------
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  competence char(7) not null check (competence ~ '^[0-9]{4}-[0-9]{2}$'),
  description text not null default 'Taxa Condominial',
  amount_cents integer not null check (amount_cents > 0),
  due_date date not null,
  digitable_line text,
  pix_copy_paste text,
  file_path text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue', 'canceled')),
  paid_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bills_condo_competence
  on public.bills (condominium_id, competence desc, status);
create index if not exists idx_bills_unit_due
  on public.bills (unit_id, due_date desc);

create trigger trg_bills_updated_at
before update on public.bills
for each row execute function public.set_updated_at();

create table if not exists public.financial_reports (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  competence char(7) not null check (competence ~ '^[0-9]{4}-[0-9]{2}$'),
  opening_balance_cents integer not null default 0,
  closing_balance_cents integer not null default 0,
  summary_notes text,
  consolidated_file_path text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  published_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (condominium_id, competence)
);

create index if not exists idx_financial_reports_condo_status
  on public.financial_reports (condominium_id, status, competence desc);

create trigger trg_financial_reports_updated_at
before update on public.financial_reports
for each row execute function public.set_updated_at();

create table if not exists public.financial_entries (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  report_id uuid not null references public.financial_reports(id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  category text not null,
  description text not null,
  amount_cents integer not null check (amount_cents > 0),
  entry_date date not null,
  receipt_file_path text,
  created_at timestamptz not null default now()
);

create index if not exists idx_financial_entries_report
  on public.financial_entries (condominium_id, report_id, entry_date desc);

-- ----------------------------------------------------------------------------
-- 5. Notificações In-App e Web Push
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  condominium_id uuid not null references public.condominiums(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  action_url text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, read_at, created_at desc);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_user
  on public.push_subscriptions (user_id);

-- ----------------------------------------------------------------------------
-- 6. RLS dos Módulos do MVP
-- ----------------------------------------------------------------------------

-- notices
alter table public.notices enable row level security;

create policy "notices_select_member"
on public.notices for select
using (public.is_superadmin() or public.is_condo_member(condominium_id));

create policy "notices_write_sindico"
on public.notices for all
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

-- notice_reads
alter table public.notice_reads enable row level security;

create policy "notice_reads_select"
on public.notice_reads for select
using (
  public.is_superadmin()
  or user_id = auth.uid()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
);

create policy "notice_reads_insert_member"
on public.notice_reads for insert
with check (
  user_id = auth.uid()
  and public.is_condo_writable(condominium_id)
  and public.is_condo_member(condominium_id)
);

-- documents
alter table public.documents enable row level security;

create policy "documents_select_member"
on public.documents for select
using (public.is_superadmin() or public.is_condo_member(condominium_id));

create policy "documents_write_sindico"
on public.documents for all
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

-- tickets (proprietario/inquilino veem da unidade; dependente só vê os que abriu)
alter table public.tickets enable row level security;

create policy "tickets_select_scoped"
on public.tickets for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  or created_by = auth.uid()
  or public.is_unit_holder(unit_id)
);

create policy "tickets_insert_unit_member"
on public.tickets for insert
with check (
  created_by = auth.uid()
  and public.is_condo_writable(condominium_id)
  and (
    public.is_unit_member(unit_id)
    or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  )
);

create policy "tickets_update_staff_or_author"
on public.tickets for update
using (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and (
      public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
      or created_by = auth.uid()
      or public.is_unit_holder(unit_id)
    )
  )
)
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and (
      public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
      or created_by = auth.uid()
      or public.is_unit_holder(unit_id)
    )
  )
);

-- ticket_messages (notas internas ocultas de moradores)
alter table public.ticket_messages enable row level security;

create policy "ticket_messages_select_scoped"
on public.ticket_messages for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  or (
    is_internal_note = false
    and exists (
      select 1
      from public.tickets t
      where t.id = ticket_id
        and (t.created_by = auth.uid() or public.is_unit_holder(t.unit_id))
    )
  )
);

create policy "ticket_messages_insert_scoped"
on public.ticket_messages for insert
with check (
  author_id = auth.uid()
  and public.is_condo_writable(condominium_id)
  and (
    public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
    or (
      is_internal_note = false
      and exists (
        select 1
        from public.tickets t
        where t.id = ticket_id
          and t.condominium_id = condominium_id
          and (t.created_by = auth.uid() or public.is_unit_holder(t.unit_id))
      )
    )
  )
);

-- common_areas
alter table public.common_areas enable row level security;

create policy "common_areas_select_member"
on public.common_areas for select
using (public.is_superadmin() or public.is_condo_member(condominium_id));

create policy "common_areas_write_sindico"
on public.common_areas for all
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

-- reservations
alter table public.reservations enable row level security;

create policy "reservations_select_scoped"
on public.reservations for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
  or requested_by = auth.uid()
  or public.is_unit_member(unit_id)
);

create policy "reservations_insert_unit_member"
on public.reservations for insert
with check (
  requested_by = auth.uid()
  and public.is_condo_writable(condominium_id)
  and (
    public.is_unit_member(unit_id)
    or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  )
);

create policy "reservations_update_scoped"
on public.reservations for update
using (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and (
      public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
      or requested_by = auth.uid()
      or public.is_unit_holder(unit_id)
    )
  )
)
with check (
  public.is_superadmin()
  or (
    public.is_condo_writable(condominium_id)
    and (
      public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
      or requested_by = auth.uid()
      or public.is_unit_holder(unit_id)
    )
  )
);

-- bills (apenas sindico/subsindico, superadmin ou proprietario/inquilino ativo da unidade)
alter table public.bills enable row level security;

create policy "bills_select_holder_or_sindico"
on public.bills for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  or public.is_unit_holder(unit_id)
);

create policy "bills_write_sindico"
on public.bills for all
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

-- financial_reports (zelador não acessa; morador só vê published)
alter table public.financial_reports enable row level security;

create policy "financial_reports_select_scoped"
on public.financial_reports for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  or (
    status = 'published'
    and public.has_condo_role(condominium_id, array['morador'])
  )
);

create policy "financial_reports_write_sindico"
on public.financial_reports for all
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

-- financial_entries (segue visibilidade do report)
alter table public.financial_entries enable row level security;

create policy "financial_entries_select_scoped"
on public.financial_entries for select
using (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico'])
  or (
    public.has_condo_role(condominium_id, array['morador'])
    and exists (
      select 1
      from public.financial_reports fr
      where fr.id = report_id
        and fr.status = 'published'
    )
  )
);

create policy "financial_entries_write_sindico"
on public.financial_entries for all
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

-- notifications
alter table public.notifications enable row level security;

create policy "notifications_select_own"
on public.notifications for select
using (user_id = auth.uid() or public.is_superadmin());

create policy "notifications_update_own"
on public.notifications for update
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "notifications_insert_condo_staff"
on public.notifications for insert
with check (
  public.is_superadmin()
  or public.has_condo_role(condominium_id, array['sindico', 'subsindico', 'zelador'])
);

-- push_subscriptions
alter table public.push_subscriptions enable row level security;

create policy "push_subscriptions_own_all"
on public.push_subscriptions for all
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 7. Funções/Views Anonimizadas para LGPD (sem expor PII ou unit_id)
-- ----------------------------------------------------------------------------
create or replace function public.get_public_reservation_slots(
  p_condo_id uuid,
  p_area_id uuid,
  p_from date,
  p_to date
)
returns table (
  common_area_id uuid,
  reservation_date date,
  start_time time,
  end_time time,
  status text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    r.common_area_id,
    r.reservation_date,
    r.start_time,
    r.end_time,
    r.status
  from public.reservations r
  where r.condominium_id = p_condo_id
    and r.common_area_id = p_area_id
    and r.reservation_date between p_from and p_to
    and r.status in ('pending', 'approved')
    and (public.is_superadmin() or public.is_condo_member(p_condo_id))
  order by r.reservation_date asc, r.start_time asc;
$$;

create or replace function public.get_public_maintenance_board(p_condo_id uuid)
returns table (
  id uuid,
  title text,
  public_summary text,
  category text,
  location text,
  status text,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    t.id,
    t.title,
    coalesce(t.public_summary, t.title) as public_summary,
    t.category,
    t.location,
    t.status,
    t.updated_at
  from public.tickets t
  where t.condominium_id = p_condo_id
    and t.is_public_maintenance = true
    and (public.is_superadmin() or public.is_condo_member(p_condo_id))
  order by t.updated_at desc;
$$;
