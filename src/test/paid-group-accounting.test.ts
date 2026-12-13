import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationPath = resolve(
  process.cwd(),
  "supabase/migrations/20261213075441_paid_group_inr_accounting.sql",
);
const migrationSql = readFileSync(migrationPath, "utf8");

describe("persistent INR paid-Group accounting migration", () => {
  it("permits a bounded integer INR fee and keeps teen-age-space Groups free", () => {
    expect(migrationSql).toMatch(/entry_fee_inr between 0 and 50000/i);
    expect(migrationSql).toMatch(/age_space = 'adult' or entry_fee_inr = 0/i);
    expect(migrationSql).toMatch(/v_group\.age_space <> 'adult' or NEW\.age_space <> 'adult'/i);
  });

  it("requires independent adult age assurance before any paid membership debit", () => {
    expect(migrationSql).toMatch(/ageVerificationSource', ''\) <> 'independent_provider'/i);
    expect(migrationSql).toMatch(/ageVerifiedAt', ''\), ''\) = ''/i);
    expect(migrationSql).toMatch(/ageYears', ''\)::integer, 0\) not between 18 and 120/i);
    expect(migrationSql).toMatch(
      /Independent adult age assurance is required for paid Group entry/i,
    );
  });

  it("charges only when membership becomes active, excluding owners and pending requests", () => {
    expect(migrationSql).toMatch(
      /if NEW\.status <> 'active' or NEW\.role = 'owner' then[\s\S]*?return NEW;/i,
    );
    expect(migrationSql).toMatch(
      /if TG_OP = 'UPDATE' then[\s\S]*?if OLD\.status = 'active' then[\s\S]*?return NEW;/i,
    );
    expect(migrationSql).toMatch(
      /before insert or update of status on public\.girlloop_group_members/i,
    );
  });

  it("uses the existing INR Wallet and ledger in the same membership transaction", () => {
    expect(migrationSql).toContain("public.girlloop_wallet_accounts");
    expect(migrationSql).toContain("public.girlloop_wallet_ledger");
    expect(migrationSql).toMatch(
      /update public\.girlloop_wallet_accounts[\s\S]*?balance_inr = balance_inr - v_fee[\s\S]*?total_debited_inr = total_debited_inr \+ v_fee/i,
    );
    expect(migrationSql).toMatch(/'debit', 'group_entry_fee'[\s\S]*?v_fee, v_wallet\.balance_inr/i);
    expect(migrationSql).toMatch(/Insufficient Wallet balance for this Group entry fee/i);
  });

  it("uses a unique group-and-user key so retries and rejoining do not charge twice", () => {
    expect(migrationSql).toMatch(
      /v_idempotency_key := 'group-entry:' \|\| NEW\.group_id::text \|\| ':' \|\| NEW\.user_id::text/i,
    );
    expect(
      migrationSql.indexOf("where idempotency_key = v_idempotency_key"),
    ).toBeGreaterThanOrEqual(0);
    expect(migrationSql.indexOf("where idempotency_key = v_idempotency_key")).toBeLessThan(
      migrationSql.indexOf("update public.girlloop_wallet_accounts"),
    );
    expect(migrationSql).toMatch(
      /reason, request_id, actor_email, idempotency_key\)[\s\S]*?values/i,
    );
  });

  it("updates Admin group fees server-side and grants the RPC only to service_role", () => {
    expect(migrationSql).toMatch(
      /create function public\.gl_group_admin_update\([\s\S]*?p_entry_fee_inr integer/i,
    );
    expect(migrationSql).toMatch(/Teen-age-space Groups must remain free/i);
    expect(migrationSql).toMatch(
      /revoke execute on function public\.gl_group_admin_update\(uuid, uuid, integer, boolean, text\)[\s\S]*?from public, anon, authenticated/i,
    );
    expect(migrationSql).toMatch(
      /grant execute on function public\.gl_group_admin_update\(uuid, uuid, integer, boolean, text\)[\s\S]*?to service_role/i,
    );
    expect(migrationSql).not.toMatch(/security\s+definer/i);
  });

  it("does not implement a separate coin balance or INR conversion", () => {
    expect(migrationSql).not.toMatch(/coin_balance|coin_ledger|inr_to_coin|coin_conversion/i);
  });
});
