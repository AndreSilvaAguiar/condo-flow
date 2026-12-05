---
name: condo-requirements-prd
description: >-
  Guides the creation and refinement of Product Requirements Documents (PRDs),
  feature specifications, user stories, business rules, and acceptance criteria
  for the multi-tenant condominium management SaaS. Use this skill whenever the
  user wants to specify a new module, refine MVP requirements, add a Phase 2/B2B
  capability, or break down a feature before writing code.
---

# Condominium SaaS Requirements & PRD Skill

Use this procedure before designing or implementing any new feature or module in this project. Never jump straight into code when requirements, permissions, or edge cases are still ambiguous.

## Reference Materials

- Master PRD: [docs/PRD.md](../../../docs/PRD.md)
- Technical Architecture: [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md)
- Feature Spec Template: [feature-spec-template.md](./resources/feature-spec-template.md)

## Workflow Steps

1. **Ground in Existing Scope**
   - Read `docs/PRD.md` to verify whether the request belongs to the MVP or is explicitly deferred (e.g., Portaria, WhatsApp, payment gateway, self-service billing, native apps, B2B administradoras).
   - If the request conflicts with MVP boundaries, flag the scope change explicitly and confirm priority with the user.

2. **Resolve Domain Dependencies First**
   Before drafting the spec, verify every domain axis below (ask concise, targeted questions only for what is undecided):
   - **Tenant & Context:** How does this behave when a user belongs to multiple condominiums or multiple units? Does it preserve compatibility with `organizations` (future B2B)?
   - **RBAC Matrix:** Define exact permissions for `superadmin`, `sindico`/`subsindico`, `zelador` (optional role), and `morador` (`proprietario`/`inquilino`).
   - **Privacy & LGPD:** What data must be hidden or anonymized from other residents (e.g., never expose unit/name in public maintenance boards or common area calendars)? Are uploaded files private (Signed URLs)?
   - **Lifecycle & Edge Cases:** What happens when a resident leaves a unit (`revoked`), a condominium is `suspended`, or two units act concurrently (e.g., double booking)?
   - **Notifications & Audit:** Which events trigger in-app notifications, Resend email, or Web Push? Which state changes must write to `audit_logs`?

3. **Draft the Specification**
   - Use [feature-spec-template.md](./resources/feature-spec-template.md) to write or update `docs/specs/<feature-slug>.md` (or update `docs/PRD.md` for core MVP changes).
   - Express functional requirements with stable IDs (`RF-XX`), concrete business rules, and testable Given/When/Then acceptance criteria.
   - Include an explicit **Out of Scope** section to prevent scope creep during implementation.

4. **Validate Completeness**
   Confirm the spec answers all 5 checks before marking it ready for development:
   - Every role in the RBAC matrix has explicit read/write/none rules.
   - Every private artifact (PDF, receipt, photo) specifies ownership and Signed URL access.
   - Mobile-first (morador/zelador PWA) and desktop (síndico/Superadmin) UX needs are clearly distinguished.
   - Concurrency, validation, and failure states are documented.
   - Acceptance criteria map directly to automated RLS/integration tests.
