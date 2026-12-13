import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.unmock("@/server/supabase-admin");

import { isPendingPremiumRequestDatabaseError } from "@/server/supabase-admin";

const migrationPath = resolve(
  process.cwd(),
  "supabase/migrations/20261212162047_post_m36_premium_pending_guard.sql",
);
const migrationSql = readFileSync(migrationPath, "utf8");

describe("persistent Premium pending-request guard", () => {
  it("maps the transactional pending-account conflict to the established 409 condition", () => {
    expect(
      isPendingPremiumRequestDatabaseError({
        code: "P0001",
        message: "A Premium payment request is already pending for this account.",
      }),
    ).toBe(true);
  });

  it("maps the partial unique-index race to the same pending-request condition", () => {
    expect(
      isPendingPremiumRequestDatabaseError({
        code: "23505",
        message:
          'duplicate key value violates unique constraint "girlloop_premium_utr_one_pending_per_user_idx"',
      }),
    ).toBe(true);
  });

  it("does not confuse a duplicate UTR with a pending-request conflict", () => {
    expect(
      isPendingPremiumRequestDatabaseError({
        code: "P0001",
        message: "This UTR / transaction reference has already been submitted.",
      }),
    ).toBe(false);
  });

  it("enforces one pending request per account at the database and RPC layers", () => {
    expect(migrationSql).toMatch(
      /create unique index if not exists girlloop_premium_utr_one_pending_per_user_idx[\s\S]*?on public\.girlloop_premium_utr_requests\s*\(app_user_id\)[\s\S]*?where status = 'pending'/i,
    );

    const accountLock = migrationSql.search(/where app_user_id = p_user_id\s+for update;/i);
    const pendingCheck = migrationSql.search(/and r.status = 'pending'/i);
    const insertRequest = migrationSql.search(/insert into public\.girlloop_premium_utr_requests/i);

    expect(accountLock).toBeGreaterThanOrEqual(0);
    expect(pendingCheck).toBeGreaterThan(accountLock);
    expect(insertRequest).toBeGreaterThan(pendingCheck);
    expect(migrationSql).toMatch(
      /errcode = 'P0001'[\s\S]*?Premium payment request is already pending/i,
    );
    expect(migrationSql).not.toMatch(/security\s+definer/i);
  });
});
