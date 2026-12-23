import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migrationSql = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20261223180000_disable_stranger_chat_backend_access.sql",
  ),
  "utf8",
);
const executableSql = migrationSql.replace(/^--.*$/gm, "");

describe("stranger-chat database access remains disabled", () => {
  it("revokes backend and browser-role privileges from every stranger-chat table", () => {
    expect(executableSql).toMatch(/c\.relname like 'girlloop_random_chat_%'/i);
    expect(executableSql).toMatch(
      /revoke all privileges on table %s from public, anon, authenticated, service_role/i,
    );
  });

  it("revokes direct execution of every stranger-chat RPC and helper", () => {
    expect(executableSql).toMatch(/p\.proname like 'gl_random_chat_%'/i);
    expect(executableSql).toMatch(
      /revoke execute on function %s from public, anon, authenticated, service_role/i,
    );
  });

  it("preserves the database objects and existing Friends-only calling path", () => {
    expect(executableSql).not.toMatch(/drop\s+(table|function)/i);
    expect(executableSql).not.toContain("girlloop_call_sessions");
    expect(executableSql).not.toContain("girlloop_call_signals");
    expect(executableSql).not.toContain("gl_call_start");
  });
});
