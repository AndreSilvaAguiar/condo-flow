# Feature Spec — <Nome da Funcionalidade>

- **ID / Módulo:** `<modulo>`
- **Fase:** `MVP` | `Fase 2` | `Fase 3 (B2B)`
- **Status:** `Rascunho` | `Em Revisão` | `Aprovado`

---

## 1. Problema e Objetivo
Descreva a dor real de moradores, síndicos ou zeladores e o resultado esperado.

## 2. Escopo e Não-Escopo
### Incluído
- ...

### Explicitamente Fora de Escopo
- ...

## 3. Matriz de Permissões (RBAC)

| Ação | Morador (própria unidade) | Morador (outra unidade) | Zelador | Síndico / Subsíndico | Superadmin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Visualizar | | | | | |
| Criar | | | | | |
| Editar | | | | | |
| Excluir / Cancelar | | | | | |

## 4. Regras de Negócio e Casos de Borda
- **RN-01:** ...
- **Concorrência:** ...
- **Condomínio suspenso:** ...
- **Morador desvinculado:** ...
- **Multi-condomínio / Multi-unidade:** ...

## 5. UX (Mobile-first PWA vs Desktop)
- **Morador / Zelador (Mobile PWA):** ...
- **Síndico / Superadmin (Desktop):** ...

## 6. Privacidade (LGPD), Arquivos e Auditoria
- **Dados anonimizados para terceiros:** ...
- **Arquivos em bucket privado (Signed URL):** ...
- **Eventos gravados em `audit_logs`:** ...

## 7. Notificações

| Evento | In-App | E-mail (Resend) | Web Push | Destinatários |
| :--- | :---: | :---: | :---: | :--- |
| | Sim/Não | Sim/Não | Sim/Não | |

## 8. Critérios de Aceite (Given / When / Then)
1. **Cenário principal:** Dado que..., quando..., então...
2. **Isolamento de tenant/unidade:** Dado que um morador da Unidade 101..., quando tenta acessar recurso da Unidade 102 ou Condomínio B..., então o acesso é negado pelo RLS.
3. **Caso de borda:** Dado que..., quando..., então...
