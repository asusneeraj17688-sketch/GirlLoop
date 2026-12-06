import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const authContextSource = readFileSync(
  new URL("../context/AuthContext.tsx", import.meta.url),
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
