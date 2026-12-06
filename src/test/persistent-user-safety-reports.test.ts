import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CallReport } from "@/lib/types";
import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

function createAccount(label: string) {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  return serverStore.signup({
    email: `${label}_${suffix}@example.com`,
    password: "LongTestPassword123!",
    username: `${label}${suffix}`,
    gender: "female",
    age: 24,
  });
}

function savedAccount(userId: string) {
  const snapshot = serverStore.getPersistentAccountSnapshot(userId);
  if (!snapshot) throw new Error("Account snapshot missing");
  const profile = snapshot.profileData;
  const expiresAt = serverStore.getSessionExpiry(
    Array.from(serverStore.sessions.keys()).find(
      (token) => serverStore.sessions.get(token)?.userId === userId,
    ) ?? "",
  );
  return {
    app_user_id: userId,
    email: typeof profile["email"] === "string" ? profile["email"] : null,
    username: String(profile["username"]),
    password_hash: snapshot.passwordHash,
    is_guest: Boolean(profile["isGuest"]),
    profile_data: profile,
    created_at: String(profile["createdAt"]),
    updated_at: new Date().toISOString(),
    expires_at: expiresAt ? new Date(expiresAt).toISOString() : new Date(Date.now() + 60_000).toISOString(),
  };
}

function enableStoredSession(account: ReturnType<typeof createAccount>) {
  const expiresAt = serverStore.getSessionExpiry(account.token);
  if (!expiresAt) throw new Error("Session expiry missing");
  const snapshot = savedAccount(account.user.id);
  vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
    app_user_id: account.user.id,
    expires_at: new Date(expiresAt).toISOString(),
    account: {
      app_user_id: snapshot.app_user_id,
      email: snapshot.email,
      username: snapshot.username,
      password_hash: snapshot.password_hash,
      is_guest: snapshot.is_guest,
      profile_data: snapshot.profile_data,
      created_at: snapshot.created_at,
      updated_at: snapshot.updated_at,
    },
  });
}

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const response = await handleApiRequest(
    new Request(`https://girlloop.example${path}`, {
      method: options.method ?? "GET",
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    }),
  );
  if (!response) throw new Error(`No API response for ${path}`);
  return { status: response.status, data: (await response.json()) as T };
}

function makeReport(input: Partial<CallReport> = {}): CallReport {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    source: "friend_call",
    reporterId: "00000000-0000-4000-8000-000000000001",
    reporterUsername: "Reporter",
    reportedUserId: "00000000-0000-4000-8000-000000000002",
    reportedUsername: "Reported",
    callId: null,
    callType: null,
    reason: "Harassment or bullying",
    details: "Test safety report",
    status: "open",
    adminNotes: "",
    createdAt: now,
    reviewedAt: null,
    ...input,
  };
}

describe("persistent user safety reports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.requirePersistentAuthConfiguration).mockImplementation(() => {});
    vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(secureAdmin.createPersistentUserReport).mockResolvedValue(makeReport());
    vi.mocked(secureAdmin.listPersistentUserReports).mockResolvedValue([]);
    vi.mocked(secureAdmin.reviewPersistentUserReport).mockResolvedValue(
      makeReport({ status: "action_taken", adminNotes: "Reviewed" }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  });

  it("stores member abuse reports through persistent storage during the production launch hold", async () => {
    const reporter = createAccount("Reporter");
    const target = createAccount("Reported");
    enableStoredSession(reporter);
    vi.stubEnv("NODE_ENV", "production");
    const report = makeReport({
      reporterId: reporter.user.id,
      reporterUsername: reporter.user.username,
      reportedUserId: target.user.id,
      source: "profile",
    });
    vi.mocked(secureAdmin.createPersistentUserReport).mockResolvedValue(report);

    const response = await apiJson<{ report: CallReport }>("/api/reports/call", {
      method: "POST",
      token: reporter.token,
      body: {
        source: "profile",
        reportedUserId: target.user.id,
        reason: "Harassment or bullying",
        details: "Repeated unwanted messages",
      },
    });

    expect(response.status).toBe(201);
    expect(response.data.report).toEqual(report);
    expect(secureAdmin.createPersistentUserReport).toHaveBeenCalledWith(
      expect.objectContaining({ id: reporter.user.id }),
      {
        source: "profile",
        reportedUserId: target.user.id,
        callId: null,
        callType: null,
        reason: "Harassment or bullying",
        details: "Repeated unwanted messages",
      },
    );
  });

  it("routes moderator review and safety actions through the persistent report RPC", async () => {
    const adminEmail = `safety_admin_${crypto.randomUUID().slice(0, 8)}@example.com`;
    vi.stubEnv("ADMIN_EMAILS", adminEmail);
    const admin = createAccount("SafetyAdmin");
    serverStore.claimAdmin(serverStore.requireUser(admin.token));
    enableStoredSession(admin);
    const report = makeReport({
      status: "action_taken",
      adminNotes: "Reviewed by moderator",
      reportedUserId: crypto.randomUUID(),
    });
    vi.mocked(secureAdmin.reviewPersistentUserReport).mockResolvedValue(report);

    const response = await apiJson<{ report: CallReport }>(
      `/api/admin/reports/${report.id}`,
      {
        method: "PATCH",
        token: admin.token,
        body: {
          status: "action_taken",
          adminNotes: "Reviewed by moderator",
          restrictCalls: true,
          restrictRandomVideo: true,
          banUser: true,
        },
      },
    );

    expect(response.status).toBe(200);
    expect(response.data.report).toEqual(report);
    expect(secureAdmin.reviewPersistentUserReport).toHaveBeenCalledWith(
      expect.objectContaining({
        admin: expect.objectContaining({ id: admin.user.id, role: "admin" }),
        reportId: report.id,
        status: "action_taken",
        adminNotes: "Reviewed by moderator",
        restrictCalls: true,
        restrictRandomVideo: true,
        banUser: true,
      }),
    );
  });
});
