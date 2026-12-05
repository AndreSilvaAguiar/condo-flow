-- ============================================================================
-- Migration 0006: Ficha cadastral da unidade (ocupação, proprietário e morador)
-- Permite ao síndico registrar proprietário, situação (próprio/alugado/vago)
-- e morador atual mesmo antes de o morador criar conta no app.
-- ============================================================================

alter table public.units
  add column if not exists occupancy_status text not null default 'owner_occupied'
    check (occupancy_status in ('owner_occupied', 'rented', 'vacant')),
  add column if not exists owner_name text,
  add column if not exists owner_email text,
  add column if not exists owner_phone text,
  add column if not exists resident_name text,
  add column if not exists resident_email text,
  add column if not exists resident_phone text;

comment on column public.units.occupancy_status is
  'owner_occupied = morador é o proprietário | rented = alugado para inquilino | vacant = imóvel vago';
