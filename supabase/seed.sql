-- ============================================================================
-- Seed de Desenvolvimento (Condo A e Condo B)
-- Execute opcionalmente no SQL Editor do Supabase Cloud após aplicar as migrations.
-- ============================================================================

do $$
declare
  v_starter_id uuid;
  v_growth_id uuid;
  v_condo_a uuid := '11111111-1111-4111-8111-111111111111';
  v_condo_b uuid := '22222222-2222-4222-8222-222222222222';
  v_block_a uuid := '11111111-1111-4111-8111-aaaaaaaaaaaa';
begin
  select id into v_starter_id from public.plans where code = 'starter';
  select id into v_growth_id from public.plans where code = 'growth';

  insert into public.condominiums (id, plan_id, slug, name, join_code, status)
  values
    (v_condo_a, v_growth_id, 'residencial-aurora', 'Residencial Aurora', 'AURORA-2026', 'active'),
    (v_condo_b, v_starter_id, 'vila-das-palmeiras', 'Vila das Palmeiras', 'PALMEIRAS-26', 'active')
  on conflict (id) do nothing;

  insert into public.blocks (id, condominium_id, name, sort_order)
  values (v_block_a, v_condo_a, 'Torre A', 1)
  on conflict (id) do nothing;

  insert into public.units (condominium_id, block_id, identifier, floor)
  values
    (v_condo_a, v_block_a, '101', '1º'),
    (v_condo_a, v_block_a, '102', '1º'),
    (v_condo_b, null, 'Casa 01', 'Térreo')
  on conflict do nothing;
end;
$$;
