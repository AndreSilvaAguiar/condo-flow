# Arquitetura Técnica — Plataforma SaaS de Gestão Condominial

> **Stack:** Next.js (App Router, TypeScript, Tailwind CSS + shadcn/ui) + Supabase (PostgreSQL + RLS, Auth, Storage) + Resend (E-mail) + Web Push (PWA)  
> **Modelo de tenancy:** Domínio único (`app.<dominio>`) com multi-condomínio, multi-unidade e camada opcional de Organização (B2B)

---

## 1. Visão Geral da Arquitetura

```mermaid
flowchart TB
  subgraph Client["Cliente (Web Responsiva / PWA)"]
    M["Morador / Zelador (Mobile-first PWA)"]
    S["Síndico / Superadmin (Desktop Dashboard)"]
    SW["Service Worker (Web Push + Cache Shell)"]
  end

  subgraph Next["Next.js App Router (TypeScript)"]
    MW["Middleware (Auth Session + Active Context)"]
    SC["Server Components & Server Actions"]
    API["Route Handlers (Webhooks, Batch Upload, Push, Signed URLs)"]
    VAL["Camada de Domínio + Validação (Zod)"]
  end

  subgraph Supa["Supabase"]
    AUTH["Supabase Auth (JWT / Sessão)"]
    DB["PostgreSQL + Row Level Security (RLS)"]
    ST["Supabase Storage (Buckets Privados)"]
  end

  subgraph Ext["Serviços Externos"]
    RES["Resend (E-mail Transacional)"]
    PUSH["Web Push Protocol (VAPID)"]
  end

  M --> MW
  S --> MW
  M -.-> SW
  MW --> SC
  MW --> API
  SC --> VAL
  API --> VAL
  VAL --> AUTH
  VAL --> DB
  VAL --> ST
  API --> RES
  API --> PUSH
  PUSH -.-> SW
```

### Princípios Arquiteturais
1. **Defesa em Profundidade (RLS + Validação no Servidor):** Nunca confiar apenas no cliente. Regras de autorização são aplicadas tanto nas Server Actions/Route Handlers (Zod + checagem de contexto) quanto no PostgreSQL via **Row Level Security (RLS)**.
2. **Pronto para B2B sem Complexidade Prematura:** `condominiums.organization_id` é opcional (`NULL` no MVP para condomínios independentes), permitindo plugar Administradoras B2B na Fase 2 sem migrar tabelas de negócio.
3. **Fronteiras Prontas para App Mobile Futuro:** Regras de negócio vivem em módulos de serviço desacoplados da UI (`src/modules/<dominio>/`), facilitando expor endpoints REST/RPC para apps nativos na Fase 3.
4. **Zero Exposição Pública de Arquivos Privados:** Boletos, comprovantes e fotos de ocorrências ficam em buckets privados e só são entregues via *Signed URL* gerada após validar a posse/permissão.

---

## 2. Estrutura de Diretórios Recomendada (Next.js)

```text
src/
├── app/
│   ├── (auth)/                   # login, cadastro, aceitar-convite, solicitar-acesso
│   ├── (superadmin)/admin/       # gestão de condomínios, planos e status
│   ├── (app)/
│   │   ├── select-context/       # seleção de condomínio/unidade quando há múltiplos vínculos
│   │   └── c/[condoSlug]/        # rotas isoladas pelo condomínio ativo
│   │       ├── dashboard/
│   │       ├── notices/          # comunicados e mural de manutenções
│   │       ├── documents/        # regimento, convenção e atas
│   │       ├── tickets/          # ocorrências e manutenção
│   │       ├── reservations/     # espaços e calendário de reservas
│   │       ├── finance/          # boletos e prestação de contas
│   │       ├── units/            # blocos, unidades e moradores (síndico)
│   │       └── settings/         # configurações do condomínio e notificações
│   └── api/
│       ├── files/signed-url/     # emissão controlada de signed URLs
│       ├── push/subscribe/       # registro de subscription Web Push
│       └── cron/overdue-bills/   # marcação diária de boletos vencidos
├── modules/                      # regras de negócio, schemas Zod e queries por domínio
│   ├── tenancy/
│   ├── notices/
│   ├── documents/
│   ├── tickets/
│   ├── reservations/
│   ├── finance/
│   ├── notifications/
│   └── audit/
├── lib/
│   ├── supabase/                 # client.ts, server.ts, admin.ts (service_role restrito)
│   ├── auth/                     # helpers de contexto ativo e verificação de papel
│   ├── email/                    # templates e cliente Resend
│   └── push/                     # envio Web Push (web-push + VAPID)
└── components/
    ├── ui/                       # shadcn/ui
    └── layout/                   # sidebar desktop (síndico) + bottom-nav mobile (morador)
supabase/
├── migrations/                   # SQL versionado (schema, indexes, constraints, RLS)
└── seed.sql                      # dados de desenvolvimento/testes com 2 condomínios
```

---

## 3. Modelo de Dados Relacional (Multi-Tenant + Futuro B2B)

```mermaid
erDiagram
  organizations ||--o{ condominiums : "groups (Fase 2 B2B)"
  plans ||--o{ condominiums : "limits"
  profiles ||--o{ condominium_memberships : "belongs to"
  condominiums ||--o{ condominium_memberships : "has"
  condominiums ||--o{ blocks : "has"
  blocks ||--o{ units : "contains"
  units ||--o{ unit_memberships : "linked to"
  profiles ||--o{ unit_memberships : "resides/owns"
  condominiums ||--o{ notices : "publishes"
  notices ||--o{ notice_reads : "confirmed by"
  condominiums ||--o{ documents : "stores"
  condominiums ||--o{ tickets : "tracks"
  units ||--o{ tickets : "opens"
  tickets ||--o{ ticket_messages : "has"
  condominiums ||--o{ common_areas : "offers"
  common_areas ||--o{ reservations : "booked in"
  units ||--o{ reservations : "requests"
  condominiums ||--o{ bills : "issues"
  units ||--o{ bills : "receives"
  condominiums ||--o{ financial_reports : "publishes"
  financial_reports ||--o{ financial_entries : "details"
```

### Principais Tabelas e Colunas-Chave

#### 3.1. Plataforma, Tenancy e Identidade
- **`profiles`**: `id (uuid, FK auth.users)`, `full_name`, `phone`, `avatar_url`, `is_superadmin (boolean default false)`, `terms_accepted_at`, `terms_version`, `created_at`.
- **`plans`**: `id`, `code`, `name`, `max_units`, `max_storage_mb`, `active`.
- **`organizations`** *(pronta para Fase 2 B2B)*: `id`, `name`, `cnpj`, `status`, `created_at`.
- **`condominiums`**: `id`, `organization_id (nullable FK)`, `plan_id`, `slug (unique)`, `name`, `cnpj`, `address_json`, `join_code (unique)`, `status ('trial' | 'active' | 'suspended')`, `max_units_override`, `created_at`.
- **`condominium_memberships`**: `id`, `condominium_id`, `user_id`, `role ('sindico' | 'subsindico' | 'zelador' | 'morador')`, `status ('pending' | 'active' | 'rejected' | 'revoked')`, `created_at`. *(Unique parcial em `(condominium_id, user_id, role)` ou papel principal por condomínio).*
- **`blocks`**: `id`, `condominium_id`, `name` (ex.: `Torre A`, `Bloco Único`).
- **`units`**: `id`, `condominium_id`, `block_id (nullable)`, `identifier` (ex.: `101`, `Casa 12`), `floor`, `occupancy_status ('owner_occupied' | 'rented' | 'vacant')`, `owner_name`, `owner_email`, `owner_phone`, `active`. *(Unique parcial em `(condominium_id, coalesce(block_id, ...), lower(identifier))`).*
- **`unit_residents`**: `id`, `condominium_id`, `unit_id`, `full_name`, `email`, `phone`, `relationship ('inquilino' | 'familiar' | 'dependente' | 'morador')`, `is_responsible (boolean)`. *(Unique parcial em `(unit_id) WHERE (is_responsible = true)` garantindo no máximo 1 responsável em imóveis alugados; quando `owner_occupied`, o próprio proprietário é o responsável).*
- **`unit_memberships`**: `id`, `condominium_id`, `unit_id`, `user_id`, `relationship ('proprietario' | 'inquilino' | 'dependente')`, `status ('pending' | 'active' | 'rejected' | 'revoked')`, `approved_by`, `approved_at`.
- **`invitations`**: `id`, `condominium_id`, `unit_id (nullable)`, `email`, `role`, `relationship (nullable)`, `token_hash`, `expires_at`, `accepted_at`, `created_by`.

#### 3.2. Comunicação e Documentos
- **`notices`**: `id`, `condominium_id`, `author_id`, `title`, `body`, `category ('geral' | 'manutencao' | 'financeiro' | 'urgente')`, `is_pinned`, `require_read_confirmation`, `attachment_paths (jsonb)`, `published_at`.
- **`notice_reads`**: `id`, `condominium_id`, `notice_id`, `user_id`, `unit_id (nullable)`, `read_at`. *(Unique `(notice_id, user_id)`).*
- **`documents`**: `id`, `condominium_id`, `category ('regimento_interno' | 'convencao' | 'atas' | 'contratos' | 'outros')`, `title`, `description`, `version_label`, `file_path`, `mime_type`, `file_size`, `uploaded_by`, `created_at`.

#### 3.3. Ocorrências e Manutenção
- **`tickets`**: `id`, `condominium_id`, `unit_id`, `created_by`, `assigned_to (nullable FK profiles)`, `title`, `description`, `category`, `location`, `status ('open' | 'in_progress' | 'waiting_resident' | 'resolved' | 'closed' | 'canceled')`, `is_public_maintenance (boolean default false)`, `public_summary (nullable text)`, `first_response_at`, `resolved_at`, `created_at`.
- **`ticket_messages`**: `id`, `condominium_id`, `ticket_id`, `author_id`, `message`, `attachment_paths (jsonb)`, `is_internal_note (boolean default false)`, `created_at`.

#### 3.4. Reserva de Áreas Comuns
- **`common_areas`**: `id`, `condominium_id`, `name`, `description`, `capacity`, `photo_paths (jsonb)`, `min_advance_days`, `max_advance_days`, `max_reservations_per_unit_month`, `cancel_deadline_hours`, `approval_mode ('automatic' | 'manual')`, `terms_text`, `terms_version`, `active`.
- **`reservations`**: `id`, `condominium_id`, `common_area_id`, `unit_id`, `requested_by`, `reservation_date`, `start_time`, `end_time`, `status ('pending' | 'approved' | 'rejected' | 'canceled')`, `terms_accepted_at`, `terms_version`, `decision_by`, `decision_reason`, `inspection_notes`.
  - **Integridade de Concorrência:** Criar `EXCLUDE USING gist` (com extensão `btree_gist`) em `(common_area_id WITH =, tsrange(...) WITH &&) WHERE (status IN ('pending', 'approved'))` para impedir conflito de horário no nível do PostgreSQL.

#### 3.5. Financeiro Básico
- **`bills`**: `id`, `condominium_id`, `unit_id`, `competence (char(7), 'YYYY-MM')`, `description`, `amount_cents (integer)`, `due_date`, `digitable_line`, `pix_copy_paste (nullable)`, `file_path`, `status ('pending' | 'paid' | 'overdue' | 'canceled')`, `paid_at`, `created_by`, `created_at`.
- **`financial_reports`**: `id`, `condominium_id`, `competence (char(7), 'YYYY-MM')`, `opening_balance_cents`, `closing_balance_cents`, `summary_notes`, `consolidated_file_path (nullable)`, `status ('draft' | 'published')`, `published_at`, `published_by`. *(Unique `(condominium_id, competence)`).*
- **`financial_entries`**: `id`, `condominium_id`, `report_id`, `type ('income' | 'expense')`, `category`, `description`, `amount_cents`, `entry_date`, `receipt_file_path (nullable)`.

#### 3.6. Ordens de Serviço e Prestadores (Entregável 2 + Futuro Portal de Prestadores)
- **`service_providers`**: `id`, `condominium_id`, `user_id (nullable FK profiles)`, `company_name`, `contact_name`, `specialty`, `phone`, `email`, `document_number`, `notes`, `active`.
- **`work_orders`**: `id`, `condominium_id`, `code`, `title`, `description`, `category`, `location`, `priority`, `dispatch_mode ('directed' | 'open_pool')`, `assigned_provider_id (nullable)`, `ticket_id (nullable)`, `status ('open' | 'offered' | 'accepted' | 'declined' | 'scheduled' | 'in_progress' | 'completed' | 'canceled')`, `scheduled_for`, `due_date`, `started_at`, `completed_at`, `estimated_cost_cents`, `final_cost_cents`, `before_photo_paths`, `after_photo_paths`, `is_public_to_residents`, `public_summary`, `created_by`, `updated_by`.
- **`work_order_offers`**: `id`, `condominium_id`, `work_order_id`, `provider_id`, `status ('pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired')`, `proposed_cost_cents`, `proposed_date`, `provider_notes`, `responded_at`. *(Unique parcial em `(work_order_id) WHERE (status = 'accepted')`).*
- **`work_order_updates`**: `id`, `condominium_id`, `work_order_id`, `author_id`, `previous_status`, `new_status`, `note`, `attachment_paths`, `created_at`.

#### 3.7. Notificações, Push e Auditoria
- **`notifications`**: `id`, `condominium_id`, `user_id`, `type`, `title`, `body`, `action_url`, `read_at`, `created_at`.
- **`push_subscriptions`**: `id`, `user_id`, `endpoint (unique)`, `p256dh`, `auth`, `user_agent`, `created_at`.
- **`audit_logs`**: `id`, `condominium_id (nullable)`, `actor_id`, `action`, `entity_type`, `entity_id`, `metadata (jsonb)`, `created_at`. *(Append-only via RLS/triggers).*

---

## 4. Estratégia de Segurança e RLS (Supabase)

### Funções Auxiliares SQL (`SECURITY DEFINER` com `search_path = public`)
Para manter políticas RLS rápidas, legíveis e sem recursão:

- `is_superadmin()` → verifica `profiles.is_superadmin` para `auth.uid()`.
- `has_condo_role(p_condo_id uuid, p_roles text[])` → verifica vínculo `active` em `condominium_memberships` para `auth.uid()`.
- `is_condo_member(p_condo_id uuid)` → verifica qualquer vínculo `active` em `condominium_memberships`.
- `is_unit_member(p_unit_id uuid)` → verifica vínculo `active` em `unit_memberships` para `auth.uid()`.

### Matriz Resumida de Acesso (RLS)

| Recurso | Morador | Zelador | Síndico / Subsíndico | Superadmin |
| :--- | :--- | :--- | :--- | :--- |
| `condominiums` | Leitura dos seus | Leitura dos seus | Leitura + edição parcial do seu | CRUD total |
| `notices` / `documents` | Leitura do seu condomínio | Leitura do seu condomínio | CRUD no seu condomínio | Leitura/Suporte |
| `tickets` | CRUD apenas da própria unidade (+ leitura de `is_public_maintenance` via view segura sem `unit_id`/`created_by`) | Leitura/atualização de ocorrências do condomínio (sem notas sigilosas se houver) | CRUD total no condomínio | Leitura/Suporte |
| `reservations` | Leitura de slots ocupados (view anonimizada) + CRUD das próprias unidades | Leitura da agenda + notas de vistoria | CRUD e aprovação no condomínio | Leitura/Suporte |
| `bills` | Leitura apenas das próprias unidades | Sem acesso | CRUD total no condomínio | Leitura/Suporte |
| `financial_reports` / `entries` | Leitura apenas se `status = 'published'` | Sem acesso | CRUD completo no condomínio | Leitura/Suporte |

> **Atenção à anonimização via SQL View:** Para evitar expor `unit_id` ou `requested_by` ao morador no calendário de reservas ou no mural público de manutenções, expor `public_reservation_slots` e `public_maintenance_board` (com `security_invoker` ou RPC segura) retornando apenas os campos públicos necessários.

---

## 5. Storage Privado e Política de Arquivos

Buckets privados no Supabase Storage com convenção de prefixo por tenant:

- `condo-documents/{condominium_id}/{document_id}/{filename}`
- `condo-notices/{condominium_id}/{notice_id}/{filename}`
- `condo-tickets/{condominium_id}/{ticket_id}/{filename}`
- `condo-work-orders/{condominium_id}/{work_order_id}/{filename}`
- `condo-finance/{condominium_id}/bills/{competence}/{unit_id}/{filename}`
- `condo-finance/{condominium_id}/receipts/{competence}/{filename}`

**Regras:**
- Validação de MIME type (`application/pdf`, `image/jpeg`, `image/png`, `image/webp`) e tamanho máximo (ex.: 10 MB para PDFs, 5 MB por imagem) no cliente e no servidor.
- Todos os downloads passam por rota autenticada (`/api/files/signed-url`) que verifica permissão de banco/RLS antes de emitir Signed URL de 120 segundos.

---

## 6. Fluxo de Notificações (In-App + Resend + Web Push)

1. Ação de domínio ocorre (ex.: síndico publica boletos da competência `2026-12` ou responde a uma ocorrência).
2. Serviço `modules/notifications/dispatch.ts` grava o registro em `notifications` (in-app).
3. Em paralelo (non-blocking ou fila leve), consulta preferências do usuário:
   - Envia e-mail transacional via **Resend** (para eventos de alta prioridade: convite, aprovação, novo boleto, comunicado urgente, decisão de reserva).
   - Envia **Web Push** para todas as `push_subscriptions` ativas do usuário (removendo automaticamente endpoints que retornarem `404`/`410`).

---

## 7. Plano Macro de Implementação (Fases do MVP)

1. **Fundação:** Setup Next.js + shadcn/ui + Supabase, migrations iniciais (`profiles`, `plans`, `organizations`, `condominiums`, `memberships`, `blocks`, `units`, `audit_logs`), Auth, seletor de contexto e testes de RLS.
2. **Onboarding & Superadmin:** Painel Superadmin (condomínios/planos/status), cadastro de unidades (manual + CSV) e onboarding híbrido de moradores (convite + aprovação).
3. **Comunicação & Documentos:** Mural de avisos com confirmação de leitura + repositório de documentos com Signed URLs.
4. **Ocorrências & Manutenção:** Fluxo de chamados privados com fotos, SLA, atuação do zelador e mural público de manutenções.
5. **Reserva de Áreas Comuns:** Configuração de espaços/regras, calendário anonimizado, trava anti-conflito no Postgres e fluxo de aprovação/cancelamento.
6. **Financeiro Básico:** Upload individual e em lote de boletos, controle manual de status e prestação de contas mensal com comprovantes.
7. **Notificações, PWA & Hardening:** Resend, Web Push + Service Worker, checklist LGPD e suíte completa de testes de isolamento multi-tenant.
