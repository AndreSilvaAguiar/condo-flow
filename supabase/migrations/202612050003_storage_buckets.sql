-- ============================================================================
-- Migration 0003: Buckets Privados no Supabase Storage + Políticas RLS
-- Convenção obrigatória de path: {condominium_id}/...
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'condo-documents',
    'condo-documents',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'condo-notices',
    'condo-notices',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'condo-tickets',
    'condo-tickets',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'condo-finance',
    'condo-finance',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  )
on conflict (id) do nothing;

-- Helper seguro para extrair o primeiro segmento UUID (condominium_id) do path
create or replace function public.storage_path_condo_id(p_name text)
returns uuid
language plpgsql
immutable
as $$
declare
  first_segment text;
begin
  first_segment := split_part(p_name, '/', 1);
  if first_segment ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return first_segment::uuid;
  end if;
  return null;
end;
$$;

-- Leitura de documentos e avisos: membros ativos do condomínio
create policy "storage_docs_notices_select_member"
on storage.objects for select
using (
  bucket_id in ('condo-documents', 'condo-notices')
  and (
    public.is_superadmin()
    or public.is_condo_member(public.storage_path_condo_id(name))
  )
);

-- Upload/Exclusão de documentos e avisos: apenas síndico/subsíndico com condomínio ativo
create policy "storage_docs_notices_write_sindico"
on storage.objects for insert
with check (
  bucket_id in ('condo-documents', 'condo-notices')
  and public.is_condo_writable(public.storage_path_condo_id(name))
  and public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico'])
);

create policy "storage_docs_notices_delete_sindico"
on storage.objects for delete
using (
  bucket_id in ('condo-documents', 'condo-notices')
  and public.is_condo_writable(public.storage_path_condo_id(name))
  and public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico'])
);

-- Upload de anexos de ocorrências: membros ativos do condomínio (leitura controlada via Signed URL)
create policy "storage_tickets_insert_member"
on storage.objects for insert
with check (
  bucket_id = 'condo-tickets'
  and public.is_condo_writable(public.storage_path_condo_id(name))
  and public.is_condo_member(public.storage_path_condo_id(name))
);

create policy "storage_tickets_select_staff"
on storage.objects for select
using (
  bucket_id = 'condo-tickets'
  and (
    public.is_superadmin()
    or public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico', 'zelador'])
  )
);

-- Financeiro (boletos e comprovantes): escrita/leitura direta apenas síndico/subsíndico;
-- moradores recebem acesso exclusivo via Signed URL validada no backend (/api/files/signed-url)
create policy "storage_finance_sindico_all"
on storage.objects for all
using (
  bucket_id = 'condo-finance'
  and (
    public.is_superadmin()
    or (
      public.is_condo_writable(public.storage_path_condo_id(name))
      and public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico'])
    )
  )
)
with check (
  bucket_id = 'condo-finance'
  and (
    public.is_superadmin()
    or (
      public.is_condo_writable(public.storage_path_condo_id(name))
      and public.has_condo_role(public.storage_path_condo_id(name), array['sindico', 'subsindico'])
    )
  )
);
