import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const authContextSource = readFileSync(
  resolve(process.cwd(), "src/context/AuthContext.tsx"),
  "utf8",
);

describe("canonical app authentication boundary", () => {
  it("uses the server-side app account API rather than parallel Supabase Auth credentials", () => {
    expect(authContextSource).toContain("/api/auth/signup");
    expect(authContextSource).toContain("/api/auth/login");
    expect(authContextSource).not.toMatch(/\.auth\s*\.\s*signUp\s*\(/);
    expect(authContextSource).not.toMatch(/\.auth\s*\.\s*signInWithPassword\s*\(/);
  });

  it("does not offer Supabase-only password recovery before credentials are bridged", () => {
    expect(authContextSource).not.toMatch(/\.auth\s*\.\s*resetPasswordForEmail\s*\(/);
    expect(authContextSource).not.toMatch(/\.auth\s*\.\s*updateUser\s*\(/);
  });
});
