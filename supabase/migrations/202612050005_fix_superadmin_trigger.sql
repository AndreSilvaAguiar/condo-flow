-- ============================================================================
-- Migration 0005: Corrige verificação do trigger prevent_superadmin_self_escalation
-- Permite promoção via SQL Editor (postgres/none) e service_role, bloqueando
-- 100% das tentativas vindas de sessões authenticated ou anon.
-- ============================================================================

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
