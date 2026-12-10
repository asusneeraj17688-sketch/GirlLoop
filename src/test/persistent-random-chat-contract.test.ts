import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.unmock("@/server/supabase-admin");
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  endPersistentRandomChatSession,
  getPersistentActiveRandomChat,
  getPersistentRandomChatEventCursor,
  heartbeatPersistentRandomChat,
  joinPersistentRandomChat,
  leavePersistentRandomChatQueue,
  listPersistentRandomChatEventsAfter,
  nextPersistentRandomChat,
  sendPersistentRandomChatMessage,
} from "@/server/supabase-admin";

const USER_A = "10000000-0000-4000-8000-000000000001";
const USER_B = "10000000-0000-4000-8000-000000000002";
const SESSION_ID = "20000000-0000-4000-8000-000000000001";

const session = {
  id: SESSION_ID,
  userAId: USER_A,
  userBId: USER_B,
  status: "connected",
  startedAt: "2026-12-09T00:00:00.000Z",
  endedAt: null,
  endReason: null,
  messages: [],
};

function rpcClient(data: unknown, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("durable Random Chat Supabase contract", () => {
  it("uses the existing application-account UUID and maps the atomic join result", async () => {
    const { client, rpc } = rpcClient({ status: "matched", session });
    const result = await joinPersistentRandomChat(
      { userId: USER_A, preferredGender: "female", preferredAgeRange: "18-22" },
      client,
    );

    expect(rpc).toHaveBeenCalledWith("gl_random_chat_join", {
      p_app_user_id: USER_A,
      p_preferred_gender: "female",
      p_preferred_age_range: "18-22",
    });
    expect(result).toEqual({ status: "matched", session });
  });

  it("loads active sessions and queue heartbeats through their dedicated RPCs", async () => {
    const activeClient = rpcClient(session);
    expect(await getPersistentActiveRandomChat(USER_A, activeClient.client)).toEqual(session);
    expect(activeClient.rpc).toHaveBeenCalledWith("gl_random_chat_active", {
      p_app_user_id: USER_A,
    });

    const heartbeatClient = rpcClient({
      waiting: true,
      queueCount: 3,
      session: null,
    });
    expect(await heartbeatPersistentRandomChat(USER_A, heartbeatClient.client)).toEqual({
      waiting: true,
      queueCount: 3,
      session: null,
    });
    expect(heartbeatClient.rpc).toHaveBeenCalledWith("gl_random_chat_heartbeat", {
      p_app_user_id: USER_A,
    });
  });

  it("uses explicit leave, skip/next, message and end RPCs with the authenticated identity", async () => {
    const leave = rpcClient(true);
    await leavePersistentRandomChatQueue(USER_A, leave.client);
    expect(leave.rpc).toHaveBeenCalledWith("gl_random_chat_leave", {
      p_app_user_id: USER_A,
    });

    const next = rpcClient({
      status: "searching",
      session: null,
      chatSkipCount: 10,
      showPremiumPromo: true,
      skipMessage: null,
      skipDurationMs: 3200,
    });
    expect(
      await nextPersistentRandomChat(
        USER_A,
        SESSION_ID,
        { preferredGender: "female", preferredAgeRange: "any" },
        next.client,
      ),
    ).toMatchObject({
      status: "searching",
      chatSkipCount: 10,
      showPremiumPromo: true,
    });
    expect(next.rpc).toHaveBeenCalledWith("gl_random_chat_next", {
      p_app_user_id: USER_A,
      p_session_id: SESSION_ID,
      p_preferred_gender: "female",
      p_preferred_age_range: "any",
    });

    const message = {
      id: "30000000-0000-4000-8000-000000000001",
      sessionId: SESSION_ID,
      senderId: USER_A,
      body: "hello",
      createdAt: "2026-12-09T00:00:01.000Z",
    };
    const send = rpcClient(message);
    expect(await sendPersistentRandomChatMessage(USER_A, SESSION_ID, "hello", send.client)).toEqual(
      message,
    );
    expect(send.rpc).toHaveBeenCalledWith("gl_random_chat_send_message", {
      p_app_user_id: USER_A,
      p_session_id: SESSION_ID,
      p_body: "hello",
    });

    const end = rpcClient({ ok: true });
    await endPersistentRandomChatSession(USER_A, SESSION_ID, "disconnected", end.client);
    expect(end.rpc).toHaveBeenCalledWith("gl_random_chat_end", {
      p_app_user_id: USER_A,
      p_session_id: SESSION_ID,
      p_reason: "disconnected",
    });
  });

  it("rejects malformed IDs and translates the server-enforced free skip limit", async () => {
    const unused = rpcClient(null);
    await expect(
      joinPersistentRandomChat({ userId: "not-a-uuid" }, unused.client),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_ID" });

    const limited = rpcClient(null, { code: "P0001", message: "Free skip limit reached." });
    await expect(
      nextPersistentRandomChat(USER_A, SESSION_ID, {}, limited.client),
    ).rejects.toMatchObject({
      status: 429,
      code: "FREE_SKIP_LIMIT_REACHED",
    });
  });

  it("reads durable recipient-scoped event cursors and pages", async () => {
    const cursorQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: 41 }, error: null }),
    };
    for (const method of ["select", "eq", "order", "limit"] as const) {
      cursorQuery[method].mockReturnValue(cursorQuery);
    }
    const cursorClient = {
      from: vi.fn(() => cursorQuery),
    } as unknown as SupabaseClient;
    expect(await getPersistentRandomChatEventCursor(USER_A, cursorClient)).toBe(41);
    expect(cursorClient.from).toHaveBeenCalledWith("girlloop_random_chat_events");
    expect(cursorQuery.eq).toHaveBeenCalledWith("recipient_user_id", USER_A);

    const pageQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      gt: vi.fn(),
      order: vi.fn(),
      limit: vi.fn().mockResolvedValue({
        data: [{ id: 42, payload: { type: "random-chat:ended", sessionId: SESSION_ID } }],
        error: null,
      }),
    };
    for (const method of ["select", "eq", "gt", "order"] as const) {
      pageQuery[method].mockReturnValue(pageQuery);
    }
    const pageClient = { from: vi.fn(() => pageQuery) } as unknown as SupabaseClient;
    expect(await listPersistentRandomChatEventsAfter(USER_A, 41, 20, pageClient)).toEqual([
      { id: 42, payload: { type: "random-chat:ended", sessionId: SESSION_ID } },
    ]);
    expect(pageQuery.gt).toHaveBeenCalledWith("id", 41);
    expect(pageQuery.limit).toHaveBeenCalledWith(20);
  });

  it("declares service-only durable queue/session/message/event storage and atomic safety contracts", () => {
    const migration = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261209183720_durable_random_chat_engine.sql"),
      "utf8",
    );

    for (const table of [
      "girlloop_random_chat_queue",
      "girlloop_random_chat_sessions",
      "girlloop_random_chat_participants",
      "girlloop_random_chat_messages",
      "girlloop_random_chat_skip_exclusions",
      "girlloop_random_chat_skip_events",
      "girlloop_random_chat_events",
    ]) {
      expect(migration).toContain(`create table if not exists public.${table}`);
      expect(migration).toContain(`alter table public.${table} enable row level security`);
      expect(migration).toContain(`revoke all on public.${table} from public, anon, authenticated`);
    }

    expect(migration).toContain("references public.girlloop_app_accounts(app_user_id)");
    expect(migration).toContain("from public.girlloop_user_blocks b");
    expect(migration).toContain("ageVerificationSource");
    expect(migration).toContain("independent_provider");
    expect(migration).toContain("primary key");
    expect(migration).toContain("pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')");
    expect(migration).toContain("gl_random_chat_on_block");
    expect(migration).toContain("gl_random_chat_on_account_profile_update");
    expect(migration).toContain("create or replace function public.gl_user_block(");
    expect(migration).toContain(
      "perform pg_advisory_xact_lock(hashtext('girlloop_random_chat_v1')",
    );
    expect(migration).toContain("limit 200");
    expect(migration).toContain(
      "grant execute on function public.gl_random_chat_join(uuid,text,text) to service_role",
    );
    expect(migration).toContain(
      "grant execute on function public.gl_random_chat_next(uuid,uuid,text,text) to service_role",
    );
    expect(migration).not.toContain("auth.users");
  });
});
