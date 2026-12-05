---
name: condo-qa-rls-security
description: >-
  Audits and tests multi-tenant isolation (Supabase RLS), unit-level privacy,
  Signed URL file access, LGPD anonymization, audit logging, and concurrency
  guards for the condominium SaaS. Use this skill after implementing any
  database migration, API route, Server Action, or module before considering a
  feature complete.
---

# Condominium QA, RLS & Security Verification Skill

Run this verification workflow whenever a migration, Server Action, Route Handler, or module is added or modified. Multi-tenant and unit-level data leaks are release blockers.

## Reference Materials

- Security & LGPD Checklist: [security-and-lgpd-checklist.md](./references/security-and-lgpd-checklist.md)
- Technical Architecture: [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md)

## Audit Procedure

1. **Static Schema & RLS Inspection**
   - Check every new or modified SQL file in `supabase/migrations/`:
     - Confirm `alter table ... enable row level security;` is present on every new table.
     - Confirm every table has explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies (or intentional read-only/append-only rules like `audit_logs`).
     - Confirm `condominium_id` is indexed and validated inside `WITH CHECK` on writes so users cannot insert rows into another tenant.
     - Confirm `is_condo_writable(condominium_id)` guards non-Superadmin writes.

2. **Cross-Tenant & Cross-Unit Test Matrix**
   Verify (via automated tests against seeded fixtures with **Condo A [Units 101, 102]** and **Condo B [Unit 201]**):
   - **Tenant Isolation:** Síndico A and Morador A101 receive 0 rows and get rejected on writes targeting Condo B.
   - **Unit Isolation:** Morador A101 cannot read/modify `bills`, private `tickets`, or `ticket_messages` belonging to Unit A102.
   - **Role Boundaries:**
     - `zelador` cannot read `bills` or `financial_reports`.
     - `morador` cannot read `financial_reports` with `status = 'draft'`, nor create `notices`, `documents`, or approve `unit_memberships`.
     - `revoked` or `pending` memberships lose access immediately.

3. **Storage, Anonymization & Audit Verification**
   - Walk through [security-and-lgpd-checklist.md](./references/security-and-lgpd-checklist.md).
   - Confirm no private file uses a public bucket URL; test that `/api/files/signed-url` rejects unauthorized unit/condo requests.
   - Confirm reservation calendar and public maintenance board responses contain zero PII (`user_id`, `full_name`, `email`, `phone`, `unit_id`) of other residents.
   - Confirm sensitive actions write an immutable entry to `audit_logs`.

4. **Report Findings Clearly**
   Summarize verification results as:
   - **Pass / Fail** per category (RLS Tenant, RLS Unit, Role Boundaries, Storage, LGPD/Anonymization, Concurrency, Audit).
   - List exact file paths and SQL/code remediations for any failed check before sign-off.
