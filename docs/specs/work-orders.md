# Feature Spec — Ordens de Serviço e Prestadores

- **ID / Módulo:** `work-orders` (RF-19 a RF-22)
- **Fase:** `MVP — Entregável 2` (com schema pronto para Fase 2: Portal do Prestador)
- **Status:** `Aprovado`

---

## 1. Problema e Objetivo
Síndicos e zeladores precisam controlar serviços de manutenção preventiva e corretiva (elétrica, hidráulica, elevador, jardinagem, pintura etc.) sem perder histórico, custos ou evidências fotográficas em conversas informais. O módulo organiza todas as Ordens de Serviço (OS) por condomínio e já estrutura o modelo de prestadores e ofertas para que, futuramente, prestadores façam login no app e aceitem ou recusem OS disponibilizadas.

## 2. Escopo e Não-Escopo
### Incluído (Entregável 2)
- Cadastro de prestadores de serviço por condomínio (`service_providers`).
- Abertura, edição, filtros, timeline de andamento e fotos antes/depois de Ordens de Serviço (`work_orders`, `work_order_updates`).
- Disponibilização da OS em modo **direcionado** (1 prestador) ou **aberto por especialidade** (`work_order_offers`), com registro de aceite/recusa e proposta de valor/data.
- Flag opcional `is_public_to_residents` exibindo resumo anonimizado no mural de transparência para moradores (via RPC `get_public_work_orders`).

### Explicitamente Fora de Escopo (Fase Futura)
- Login próprio e painel exclusivo do papel `prestador` (schema já pronto via `service_providers.user_id` e `work_order_offers`).
- Pagamento direto ao prestador ou emissão de nota fiscal dentro do app.
- Marketplace público cross-condomínio de prestadores.

## 3. Matriz de Permissões (RBAC)

| Ação | Morador | Zelador | Síndico / Subsíndico | Superadmin |
| :--- | :---: | :---: | :---: | :---: |
| Ver OS completas (valores/prestador) | Não | Sim | Sim | Sim |
| Ver OS públicas no mural (sem custos/prestador) | Sim (via RPC) | Sim | Sim | Sim |
| Abrir OS / atualizar andamento e fotos | Não | Sim | Sim | Sim |
| Gerir prestadores e ofertas/aceite | Não | Leitura | Sim | Sim |
| Excluir / cancelar OS | Não | Não | Sim | Sim |

## 4. Regras de Negócio e Casos de Borda
- **RN-01 (Regra dos 3 Orçamentos / Dispensa — RF1):** Uma OS só pode passar de **Em Aberto** (`open`) para **Em Execução** (`in_progress`) se possuir **pelo menos 3 orçamentos anexados** (`work_order_quotes`) **OU** uma **justificativa explícita de dispensa** (`quote_waiver_reason` com no mínimo 10 caracteres, auditada em `audit_logs`).
- **RN-02 (Visão Consolidada Multi-Condomínio — RF2):** Síndicos que administram mais de 1 condomínio acessam `/work-orders` com todas as OS classificadas/agrupadas por condomínio primeiro, mostrando resumo rápido e detalhamento ao abrir.
- **RN-03 (Portal Mobile do Prestador — RF3 e RF4):** Acesso via `/os/[code]` com Código da OS + Senha exclusiva (armazenada com hash `scrypt` + salt + bloqueio de 15 min após 5 erros), enviada via link WhatsApp (`wa.me`). O prestador vê apenas o escopo técnico (sem valor estipulado nem orçamentos de concorrentes) e finaliza obrigatoriamente com foto(s) de Antes, foto(s) de Depois, data/hora do registro e descrição do trabalho realizado.
- **RN-04 (Aceite único):** Apenas 1 oferta pode ter `status = 'accepted'` por OS (garantido por índice único parcial no PostgreSQL).
- **RN-05 (Condomínio suspenso):** Bloqueia criação/edição/ofertas via RLS (`is_condo_writable`).
- **RN-06 (Anonimização LGPD/Comercial):** A função `get_public_work_orders` jamais retorna `estimated_cost_cents`, `final_cost_cents`, `assigned_provider_id`, `created_by`, `provider_access_pin_hash` ou dados de `service_providers`/`work_order_quotes`.

## 5. Critérios de Aceite
1. Morador recebe 0 linhas ao consultar `work_orders` ou `service_providers` diretamente via RLS.
2. Morador visualiza OS marcada com `is_public_to_residents = true` via `get_public_work_orders`, sem ver valores nem prestador.
3. Síndico consegue disponibilizar uma OS para 1 prestador ou para todos os prestadores ativos da especialidade, registrar aceite e acompanhar fotos antes/depois via Signed URLs.
4. Zelador consegue abrir OS e registrar andamento/fotos, mas não consegue criar avisos ou documentos.
