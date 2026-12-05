# Checklist de Segurança, RLS e LGPD (MVP)

## 1. Isolamento Multi-Tenant (Condomínio A vs Condomínio B)
- [ ] Todas as tabelas de domínio possuem `condominium_id NOT NULL` + índice.
- [ ] RLS ativado em 100% das tabelas expostas no schema `public`.
- [ ] Nenhuma Server Action ou Route Handler confia em `condominium_id` vindo do body/query sem validar vínculo ativo do usuário autenticado.
- [ ] Cliente `service_role` (`admin.ts`) não é importado em rotas de morador/síndico comuns.
- [ ] Condomínio com `status = 'suspended'` bloqueia mutações de síndico, zelador e morador.

## 2. Isolamento por Unidade e Papel (RBAC)
- [ ] Morador da Unidade 101 não consegue listar nem abrir boletos (`bills`) da Unidade 102.
- [ ] Morador da Unidade 101 não consegue ler nem comentar ocorrências (`tickets`) privadas da Unidade 102.
- [ ] Zelador não acessa `bills`, `financial_reports` nem `financial_entries`.
- [ ] Morador não vê `financial_reports` com `status = 'draft'`.
- [ ] Morador com vínculo `pending`, `rejected` ou `revoked` não acessa dados do condomínio/unidade.
- [ ] Usuário com 2 condomínios não sofre vazamento de estado em cache/cookies ao trocar no seletor de contexto.

## 3. Arquivos Privados (Supabase Storage)
- [ ] Buckets `condo-documents`, `condo-notices`, `condo-tickets` e `condo-finance` estão configurados como **privados**.
- [ ] Paths seguem estritamente o prefixo `{condominium_id}/...`.
- [ ] Upload valida MIME type permitido e limite de tamanho no servidor.
- [ ] Downloads usam Signed URL temporária (60–300s) emitida somente após validar permissão do solicitante.

## 4. LGPD e Anonimização
- [ ] Aceite de Termos de Uso e Política de Privacidade gravado com `terms_accepted_at` e `terms_version`.
- [ ] Calendário de reservas visível ao morador oculta nome, telefone e unidade de quem reservou.
- [ ] Mural público de manutenções (`is_public_maintenance = true`) oculta `unit_id`, `created_by` e comentários privados.
- [ ] Desvinculação de morador (`revoked`) corta acesso imediato sem apagar histórico contábil da unidade.

## 5. Concorrência e Auditoria
- [ ] Constraint `EXCLUDE USING gist` impede duas reservas sobrepostas (`pending`/`approved`) no mesmo espaço.
- [ ] Limite de unidades do plano (`plans.max_units` / `max_units_override`) é validado no servidor ao criar/importar unidades.
- [ ] `audit_logs` é append-only (sem `UPDATE`/`DELETE` para usuários comuns) e registra:
  - Criação/alteração de status de condomínio e plano
  - Aprovação, rejeição e desvinculação de morador
  - Alteração de papel (`sindico`, `subsindico`, `zelador`)
  - Criação, alteração de status e cancelamento de boleto
  - Publicação de prestação de contas
  - Cancelamento administrativo de reserva
