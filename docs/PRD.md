# PRD — Plataforma SaaS de Gestão Condominial (MVP)

> **Status:** Aprovado no alinhamento inicial (`/grill-me`)  
> **Público-alvo inicial:** Condomínios residenciais pequenos e médios (síndico orgânico ou profissional)  
> **Evolução estratégica:** Arquitetura preparada para expansão B2B (Administradoras multi-condomínio)

---

## 1. Visão do Produto e Problema

Condomínios residenciais pequenos e médios frequentemente operam com processos espalhados entre grupos de WhatsApp, planilhas soltas, pastas no Google Drive e avisos impressos no elevador. Isso gera:

- **Falta de rastreabilidade:** avisos importantes se perdem e não há comprovação de leitura.
- **Sobrecarga do síndico:** ocorrências, pedidos de reserva e segundas vias de boleto chegam por mensagens informais fora de horário.
- **Baixa transparência financeira:** moradores têm dificuldade para acessar boletos e prestação de contas organizada.
- **Fricção para síndicos profissionais:** gerenciar mais de um condomínio exige trocar de ferramentas ou contas separadas.

### Proposta de Valor
Oferecer uma **plataforma Web responsiva (PWA instalável)** simples, transparente e multi-condomínio que centraliza comunicação oficial, ocorrências, reservas de áreas comuns e financeiro básico, com experiência **mobile-first para moradores** e **painel desktop produtivo para síndicos e Superadmin**.

---

## 2. Objetivos do MVP e Métricas de Sucesso

| Objetivo | Indicador (KPI) | Meta inicial (piloto) |
| :--- | :--- | :--- |
| Adoção rápida pelos moradores | % de unidades com ao menos 1 morador ativo | >= 70% em 30 dias |
| Redução de ruído operacional | % de comunicados oficiais com leitura confirmada em 48h | >= 65% |
| Organização de manutenção | Tempo médio de primeira resposta em ocorrências (SLA) | <= 24h úteis |
| Transparência financeira | Publicação mensal da prestação de contas e boletos | 100% dos condomínios ativos |
| Prontidão para escala B2B | 0 vazamentos entre tenants nos testes de isolamento RLS | 100% de isolamento |

---

## 3. Personas e Papéis (RBAC)

Uma mesma conta de usuário (e-mail único) pode atuar em **múltiplos condomínios** e/ou **múltiplas unidades** através de um **seletor de contexto**.

| Papel | Escopo | Principais Responsabilidades |
| :--- | :--- | :--- |
| **Superadmin** | Plataforma (global) | Cadastrar/ativar/suspender condomínios, configurar planos e limites de unidades, designar síndico inicial, acompanhar uso. |
| **Síndico / Subsíndico** | Condomínio | Gerir blocos/unidades, aprovar ou convidar moradores, publicar comunicados e documentos, gerir ocorrências, configurar e aprovar reservas, subir boletos e publicar prestação de contas. |
| **Zelador** *(opcional por condomínio)* | Condomínio | Visualizar e atualizar status/andamento de ocorrências atribuídas, consultar agenda de reservas para apoio/vistoria. Sem acesso ao financeiro. |
| **Morador** (`proprietario` / `inquilino`) | Unidade(s) vinculada(s) | Ler comunicados e confirmar ciência, acessar documentos, abrir e acompanhar ocorrências da própria unidade, solicitar reservas de áreas comuns, consultar seus boletos e a prestação de contas do condomínio. |

> **Preparação B2B (Fase 2):** O modelo de dados já prevê a entidade opcional `organizations` (Administradoras) acima de `condominiums` e o futuro papel `org_admin`, evitando retrabalho estrutural.

---

## 4. Escopo Funcional do MVP

### 4.1. Onboarding, Acesso e Multi-Contexto (RF-01 a RF-04)

- **RF-01 — Gestão de Condomínios e Planos (Superadmin):**
  - Cadastrar condomínio (nome, CNPJ opcional, endereço, estrutura de blocos/unidades, plano e limite de unidades).
  - Controlar status comercial manualmente (`trial`, `active`, `suspended`). Condomínio suspenso exibe tela informativa e bloqueia operações de escrita.
  - Convidar/designar o primeiro Síndico do condomínio.
- **RF-02 — Cadastro de Unidades e Ficha Cadastral:**
  - Síndico cadastra blocos/torres (opcionais) e unidades manualmente ou via importação em lote (CSV/planilha simples).
  - Cada unidade mantém sua ficha cadastral administrativa — mesmo antes de o morador criar conta no app — com **situação de ocupação** (`owner_occupied` = proprietário reside, `rented` = alugado para inquilino, `vacant` = vago), **dados do proprietário** (nome, telefone, e-mail) e **lista de múltiplos moradores da unidade** (`unit_residents`) com **flag de responsável (`is_responsible`)**:
    - Se o imóvel for ocupado pelo proprietário (`owner_occupied`), o **próprio proprietário é automaticamente o responsável**, podendo adicionar cônjuge/familiares/dependentes como demais moradores.
    - Se o imóvel for alugado (`rented`), podem existir vários moradores e **exatamente 1** deve ser marcado como **Responsável** pela unidade.
  - Respeitar o limite de unidades do plano configurado pelo Superadmin.
- **RF-03 — Onboarding Híbrido de Moradores:**
  - **Fluxo A (Convite/Importação):** Síndico convida morador por e-mail/link (individual ou CSV) já associado à unidade e tipo (`proprietario` ou `inquilino`).
  - **Fluxo B (Solicitação com aprovação):** Morador acessa link/código do condomínio, informa bloco, unidade e vínculo, e aguarda aprovação manual do síndico na fila de pendências.
  - Síndico pode aprovar, rejeitar (com motivo) ou desvincular moradores (ex.: mudança de inquilino).
- **RF-04 — Seletor de Contexto (Multi-Condomínio / Multi-Unidade):**
  - Usuários com mais de um vínculo escolhem o condomínio e/ou unidade ativa no topo da aplicação sem precisar fazer logout.
  - Todas as consultas, ações e notificações respeitam estritamente o contexto ativo.

### 4.2. Comunicação e Documentos (RF-05 a RF-07)

- **RF-05 — Mural de Avisos e Comunicados:**
  - Síndico cria comunicados com título, conteúdo formatado, categoria (`geral`, `manutencao`, `financeiro`, `urgente`), anexos (PDF/imagem) e opção de fixar no topo.
  - Comunicados podem exigir **confirmação de leitura** explícita.
- **RF-06 — Rastreio de Confirmação de Leitura:**
  - Morador visualiza o comunicado e confirma leitura (registrando usuário, unidade e data/hora).
  - Síndico visualiza taxa de leitura (ex.: `34/48 unidades confirmaram`) e lista de unidades pendentes.
- **RF-07 — Repositório de Documentos Oficiais:**
  - Síndico publica e organiza documentos em categorias (`regimento_interno`, `convencao`, `atas`, `contratos`, `outros`) com controle de versão simples (data de publicação e observação).
  - Moradores e zelador podem visualizar e baixar documentos via URL assinada.

### 4.3. Ocorrências e Manutenção (RF-08 a RF-10)

- **RF-08 — Abertura de Chamados pelo Morador:**
  - Morador abre ocorrência informando título, categoria (`manutencao`, `barulho`, `limpeza`, `seguranca`, `financeiro`, `outros`), descrição, local e até 5 fotos.
  - Ocorrência é **privada por padrão** (visível apenas para moradores da unidade solicitante, síndico/subsíndico e zelador quando atribuído).
- **RF-09 — Gestão de Status, SLA e Histórico:**
  - Fluxo de status: `open` → `in_progress` → `waiting_resident` → `resolved` → `closed` (ou `canceled`).
  - Timeline de comentários e atualizações com fotos (ex.: foto do reparo concluído pelo zelador/síndico).
  - Registro automático de data de primeira resposta e data de resolução para acompanhamento de SLA.
- **RF-10 — Publicação no Mural de Manutenções:**
  - Para problemas em áreas comuns (ex.: elevador parado, bomba d'água), o síndico pode marcar uma ocorrência (ou criar um aviso vinculado) para exibição no **Mural Público de Manutenções**, mostrando apenas título, descrição sanitizada e status — **nunca expondo o nome ou a unidade do morador solicitante**.

### 4.4. Reserva de Áreas Comuns (RF-11 a RF-13)

- **RF-11 — Configuração de Espaços e Regras (Síndico):**
  - Cadastrar espaços (ex.: Salão de Festas, Churrasqueira, Quadra) com descrição, capacidade, fotos, dias/horários disponíveis e **termo de uso**.
  - Configurar regras por espaço:
    - Antecedência mínima e máxima (em dias).
    - Limite de reservas por unidade por mês.
    - Prazo limite para cancelamento pelo morador.
    - Modo de confirmação: `automatic` ou `manual_approval` (pelo síndico).
- **RF-12 — Solicitação e Calendário de Reservas (Morador):**
  - Calendário mostra dias/horários livres e ocupados (sem expor dados pessoais sensíveis de outros moradores; exibe apenas "Reservado").
  - Validação automática das regras do espaço + checkbox obrigatório de aceite do termo de uso (versionado/registrado).
  - Prevenção de conflito de horário (*double booking*) garantida no banco de dados.
- **RF-13 — Aprovação, Cancelamento e Vistoria:**
  - Síndico aprova ou recusa solicitações pendentes (com justificativa).
  - Morador pode cancelar dentro da janela permitida; síndico pode cancelar excepcionalmente com justificativa.
  - Zelador visualiza a agenda confirmada para apoio operacional e registro opcional de observações de vistoria.

### 4.5. Financeiro Básico (RF-14 a RF-16)

- **RF-14 — Disponibilização de Boletos (Individual e em Lote):**
  - Síndico cadastra boletos por competência (`YYYY-MM`) e unidade: valor, data de vencimento, linha digitável/código de barras, código Pix copia-e-cola (opcional) e PDF do boleto.
  - Suporte a **upload em lote** (ex.: múltiplos PDFs nomeados por bloco/unidade ou planilha CSV + PDFs) com tela de conferência antes de publicar para os moradores.
- **RF-15 — Controle Manual de Status de Pagamento:**
  - Síndico atualiza status de cada boleto: `pending`, `paid` (com data de pagamento), `overdue` (automático após vencimento se não pago) ou `canceled`.
  - Morador visualiza apenas os boletos da(s) sua(s) unidade(s), copia a linha digitável com 1 toque e baixa o PDF via URL assinada.
- **RF-16 — Prestação de Contas Mensal Transparente:**
  - Síndico cria o fechamento por competência (`YYYY-MM`), lança itens de **receitas** e **despesas** por categoria (água, energia, manutenção, folha, fundo de reserva etc.), informa saldo anterior/atual e anexa comprovantes (PDF/imagem) ou balancete consolidado.
  - Status do fechamento: `draft` (rascunho do síndico) e `published` (visível a todos os moradores do condomínio).

### 4.6. Notificações e PWA (RF-17 a RF-18)

- **RF-17 — Central de Notificações Multicanal:**
  - **In-app:** lista de notificações com contador de não lidas e link direto para o item.
  - **E-mail transacional (Resend):** convite/aprovação de cadastro, novo boleto disponível, comunicado urgente, atualização de reserva/ocorrência.
  - **Web Push (PWA):** opt-in do usuário para receber alertas no celular/desktop para comunicados urgentes, novos boletos e respostas em chamados.
- **RF-18 — Experiência PWA Instalável:**
  - Manifesto PWA, ícones, tela de instalação guiada no mobile e navegação por barra inferior (*bottom navigation*) para moradores.

### 4.7. Ordens de Serviço e Prestadores (RF-19 a RF-22)

- **RF-19 — Cadastro de Prestadores de Serviço:**
  - Síndico/Subsíndico mantém cadastro de prestadores por condomínio (`service_providers`: empresa/nome, contato, especialidade, telefone, e-mail, CPF/CNPJ opcional, status ativo/inativo), com `user_id` opcional preparado para o futuro Portal de Prestadores.
- **RF-20 — Abertura e Gestão de Ordens de Serviço (OS):**
  - Síndico, Subsíndico e Zelador abrem e acompanham OS com código único (`OS-YYYY-XXXX`), título, descrição, categoria/especialidade, local, prioridade (`low`, `medium`, `high`, `urgent`), previsão/custo final, fotos (antes e depois) e timeline de atualizações.
  - Ciclo de vida preparado para aceite: `open` → `offered` → `accepted` / `declined` → `scheduled` → `in_progress` → `completed` / `canceled`.
- **RF-21 — Disponibilização e Aceite de OS (Direcionada ou Aberta):**
  - Suporte a modo **direcionado** (1 prestador específico) ou **aberto por especialidade** (`work_order_offers`), registrando aceite/recusa, valor/data proposta e garantindo no banco que apenas 1 prestador aceite a mesma OS.
- **RF-22 — Mural de Transparência para Moradores (Opcional por OS):**
  - Flag opcional por OS (`is_public_to_residents`) que exibe aos moradores apenas título, resumo público, local, categoria e status via função anonimizada — **sem expor custos, ofertas nem dados do prestador**.

---

## 5. Requisitos Não Funcionais (RNF)

- **RNF-01 — Isolamento Multi-Tenant (Segurança Crítica):** Todas as tabelas de domínio devem possuir `condominium_id` e políticas **PostgreSQL Row Level Security (RLS)** ativas, impedindo qualquer leitura ou escrita entre condomínios ou entre unidades não autorizadas.
- **RNF-02 — Proteção de Arquivos Privados:** Boletos, comprovantes e fotos de ocorrências devem residir em **buckets privados** no Supabase Storage, servidos exclusivamente via **Signed URLs** de curta duração (ex.: 60–300 segundos) após validação de permissão.
- **RNF-03 — Conformidade LGPD:**
  - Registro de aceite dos Termos de Uso e Política de Privacidade com data/hora e versão.
  - Minimização de dados pessoais exibidos a outros moradores (ex.: calendário e mural público de manutenções anonimizados).
  - Possibilidade de revogação/desvinculação de morador mantendo o histórico contábil/operacional da unidade sem vazar dados futuros.
- **RNF-04 — Auditoria:** Registrar em `audit_logs` ações sensíveis: criação/suspensão de condomínio, aprovação/remoção de morador, mudança de papel, criação/edição/baixa de boletos, publicação de prestação de contas e cancelamento administrativo de reserva.
- **RNF-05 — Performance e Responsividade:**
  - Layout *mobile-first* confortável em telas a partir de 360px (moradores) e layout *desktop* otimizado para fluxos em massa (síndico/Superadmin).
  - Tempo de carregamento inicial (LCP) < 2,5s em 4G nas telas principais do morador.
- **RNF-06 — Integridade de Concorrência:** Impedir reservas simultâneas conflitantes no mesmo espaço via constraint/exclusão no banco de dados (não apenas validação no frontend).

---

## 6. Explicitamente Fora do MVP (Roadmap Futuro)

Para manter o MVP enxuto, validável e rápido de entregar, os itens abaixo ficam fora da v1:

- **Fase 2 (Tração & Retenção):**
  - Integração com **WhatsApp** para notificações de boletos e avisos urgentes.
  - **Financeiro integrado** com gateway de pagamentos (Asaas / Pagar.me) para emissão automática de boletos/Pix e conciliação.
  - **Checkout self-service** e cobrança recorrente automatizada do SaaS (Stripe / Asaas).
  - **Assembleias e enquetes digitais** (1 voto por unidade com auditoria).
- **Fase 3 (Expansão B2B & Mobile Nativo):**
  - Painel multi-condomínio para **Administradoras (B2B)** usando a camada `organizations` já prevista no banco.
  - **Apps nativos** (Android/iOS) nas lojas consumindo as mesmas APIs/Supabase.
  - **Módulo de Portaria** (encomendas, visitantes, QR Code e eventual integração de hardware).
  - Subdomínios customizados / *white-label* para grandes administradoras.

---

## 7. Critérios Globais de Aceite do MVP

O MVP será considerado pronto para piloto em condomínios reais quando:

1. Um Superadmin conseguir criar um condomínio, definir seu plano/limite de unidades e convidar o síndico inicial.
2. O síndico conseguir cadastrar blocos/unidades (manual e CSV), convidar moradores e aprovar solicitações pendentes.
3. Um usuário com vínculo em 2 condomínios conseguir alternar de contexto sem ver dados cruzados.
4. Todos os 4 módulos (Comunicação/Documentos, Ocorrências, Reservas, Financeiro Básico) funcionarem ponta a ponta no celular (PWA) e no desktop.
5. As notificações in-app, por e-mail (Resend) e Web Push estiverem operacionais nos eventos críticos.
6. Testes automatizados de **isolamento RLS** comprovarem que um morador/síndico do Condomínio A não lê nem altera dados ou arquivos do Condomínio B, e que um morador da Unidade 101 não acessa boletos nem ocorrências privadas da Unidade 102.
