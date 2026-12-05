---
name: nextjs-supabase-condo-dev
description: >-
  Implements features, database migrations, Row Level Security (RLS) policies,
  Server Actions, Route Handlers, and PWA UI components for the Next.js App
  Router + Supabase condominium SaaS. Use this skill whenever writing schema
  migrations, backend logic, or frontend screens in this repository.
---

# Next.js + Supabase Condominium Development Skill

Follow these project-specific conventions when implementing any slice of the condominium management platform.

## Reference Materials

- Technical Architecture: [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md)
- Multi-Tenant & RLS Patterns: [rls-and-multi-tenant-patterns.md](./references/rls-and-multi-tenant-patterns.md)

## Implementation Procedure

1. **Check the Spec First**
   - Verify the target feature against `docs/PRD.md` and `docs/ARCHITECTURE.md` (or `docs/specs/<feature>.md`).
   - Confirm whether new tables, indexes, constraints, Storage prefixes, notifications, or audit logs are required.

2. **Database & RLS Migration First (`supabase/migrations/`)**
   - Every domain table MUST include `condominium_id uuid not null references public.condominiums(id)` and an index leading with `condominium_id`.
   - Enable RLS on every new table (`alter table ... enable row level security;`) in the same migration that creates it.
   - Define policies using the shared `SECURITY DEFINER` helpers (`is_superadmin()`, `has_condo_role(...)`, `is_condo_member(...)`, `is_unit_member(...)`) documented in [rls-and-multi-tenant-patterns.md](./references/rls-and-multi-tenant-patterns.md).
   - Enforce critical invariants at the database level (e.g., `EXCLUDE USING gist` for reservation overlap prevention, `UNIQUE` constraints for `(condominium_id, competence)` and `(notice_id, user_id)`).
   - Never expose private resident identifiers (`unit_id`, `created_by`, `requested_by`) in shared resident views; use dedicated SQL views/RPCs for anonymized calendars and the public maintenance board.

3. **Domain Module & Validation (`src/modules/<domain>/`)**
   - Put Zod input schemas, business rules, and Supabase queries in `src/modules/<domain>/`, keeping UI components thin and ready for future native mobile APIs.
   - Validate the active `condominium_id` and user role on the server on every mutation; reject write operations if the condominium status is `suspended` (except Superadmin actions).
   - Never use the Supabase `service_role` client in standard user requests. Reserve `admin.ts` strictly for controlled server tasks (e.g., Superadmin flows, cron jobs, or verified invitation acceptance).
   - Record sensitive mutations (membership approval/revocation, role change, bill creation/status change, financial report publish, admin reservation cancel, condo status change) in `audit_logs`.

4. **Private Files & Notifications**
   - Store PDFs, receipts, and ticket photos in private buckets prefixed by `{condominium_id}/...`.
   - Validate MIME type and file size on both client and server; serve downloads only via short-lived Signed URLs after verifying permission.
   - Dispatch notifications through `src/modules/notifications/` so in-app records, Resend emails, and Web Push subscriptions stay consistent and non-blocking.

5. **Responsive UI (Mobile-First PWA + Desktop Dashboard)**
   - Morador/Zelador flows: design for 360px+ touch targets, bottom navigation, concise cards, and 1-tap actions (e.g., copy `digitable_line`, confirm notice read).
   - Síndico/Superadmin flows: provide desktop-friendly tables, filters, and batch operations (CSV unit import, batch bill upload with preview/confirmation).
   - Preserve the active context switcher in the layout header for users with multiple condominiums or units.

6. **Verify Before Finishing**
   - Run typecheck, lint, and tests (`npm run typecheck`, `npm run lint`, `npm test` once initialized).
   - Confirm new SQL migrations apply cleanly and pass cross-tenant and cross-unit RLS checks using the `condo-qa-rls-security` skill.
