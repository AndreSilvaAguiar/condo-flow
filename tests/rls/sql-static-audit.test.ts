import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(process.cwd(), "supabase/migrations");

function readAllMigrations(): string {
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  return files.map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf8")).join("\n\n");
}

describe("Static SQL & RLS Security Audit (condo-qa-rls-security)", () => {
  const sql = readAllMigrations();

  it("enables Row Level Security on every public table created in migrations", () => {
    const tableMatches = Array.from(
      sql.matchAll(/create table if not exists public\.([a-z0-9_]+)/gi)
    ).map((m) => m[1]!);

    expect(tableMatches.length).toBeGreaterThanOrEqual(20);

    for (const table of tableMatches) {
      const rlsRegex = new RegExp(
        `alter table public\\.${table} enable row level security;`,
        "i"
      );
      expect(sql, `Tabela public.${table} deve ativar RLS`).toMatch(rlsRegex);
    }
  });

  it("enforces superadmin self-escalation guard trigger on profiles", () => {
    expect(sql).toContain("prevent_superadmin_self_escalation");
    expect(sql).toContain("trg_profiles_guard_superadmin");
  });

  it("enforces unit-holder-only access (proprietario/inquilino) on bills", () => {
    expect(sql).toContain("is_unit_holder(unit_id)");
    expect(sql).toMatch(/relationship in \('proprietario', 'inquilino'\)/i);
  });

  it("enforces database-level anti-double-booking constraint on reservations", () => {
    expect(sql).toContain("create extension if not exists btree_gist");
    expect(sql).toContain("reservations_no_overlap");
    expect(sql).toMatch(/exclude using gist/i);
  });

  it("defines private storage buckets (public = false) for all condo files", () => {
    expect(sql).toContain("'condo-documents'");
    expect(sql).toContain("'condo-notices'");
    expect(sql).toContain("'condo-tickets'");
    expect(sql).toContain("'condo-finance'");
    expect(sql).not.toMatch(/'condo-finance',\s*'condo-finance',\s*true/i);
  });

  it("keeps resident PII out of anonymized LGPD RPC functions", () => {
    const slotsMatch = sql.match(
      /create or replace function public\.get_public_reservation_slots[\s\S]*?\$\$;/i
    );
    expect(slotsMatch?.[0]).toBeTruthy();
    expect(slotsMatch?.[0]).not.toContain("unit_id");
    expect(slotsMatch?.[0]).not.toContain("requested_by");

    const boardMatch = sql.match(
      /create or replace function public\.get_public_maintenance_board[\s\S]*?\$\$;/i
    );
    expect(boardMatch?.[0]).toBeTruthy();
    expect(boardMatch?.[0]).not.toContain("unit_id");
    expect(boardMatch?.[0]).not.toContain("created_by");
  });
});
