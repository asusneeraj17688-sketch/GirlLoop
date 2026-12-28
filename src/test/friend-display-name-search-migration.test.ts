import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261228115514_friend_display_name_search.sql"),
  "utf8",
);

describe("backward-compatible display-name friend search migration", () => {
  it("adds an indexed optional display-name prefix without changing account rows", () => {
    expect(migrationSql).toMatch(/create index if not exists .*display_name_prefix_idx/i);
    expect(migrationSql).toContain("profile_data ->> 'displayName'");
    expect(migrationSql).not.toMatch(/alter table .*add column/i);
    expect(migrationSql).not.toMatch(/update public\.girlloop_app_accounts/i);
  });

  it("preserves case-insensitive same-age prefix search for username or display name", () => {
    expect(migrationSql).toContain("lower(account.username) like v_prefix || '%' escape E'\\\\'");
    expect(migrationSql).toContain(
      "lower(coalesce(account.profile_data ->> 'displayName', '')) like v_prefix || '%' escape E'\\\\'",
    );
    expect(migrationSql).toContain(
      "coalesce(account.profile_data ->> 'ageGroup', '') = v_viewer_age_group",
    );
    expect(migrationSql).toContain("account.is_guest = false");
  });

  it("keeps banned accounts, super admins and either-direction blocks excluded", () => {
    expect(migrationSql).toContain(
      "coalesce(account.profile_data ->> 'role', 'member') <> 'super_admin'",
    );
    expect(migrationSql).toContain("moderation.is_banned");
    expect(migrationSql).toContain("user_block.blocker_user_id = p_viewer_user_id");
    expect(migrationSql).toContain("user_block.blocker_user_id = account.app_user_id");
  });

  it("keeps the RPC service-role-only", () => {
    expect(migrationSql).toMatch(
      /revoke all on function public\.gl_search_friend_accounts\(uuid, text, integer, integer\)[\s\S]*?from public, anon, authenticated/i,
    );
    expect(migrationSql).toMatch(
      /grant execute on function public\.gl_search_friend_accounts\(uuid, text, integer, integer\)[\s\S]*?to service_role/i,
    );
    expect(migrationSql).not.toMatch(/security\s+definer/i);
  });
});
